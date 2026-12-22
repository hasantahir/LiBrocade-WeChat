// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// packages/artisan/calc.js — Backstrap Loom Technical Spec & Yarn Consumption Calculator.
// Pure on-device textile calculation factoring crimp (10–15%), waist-loom tie-on waste
// (30–50 cm), fringe tails, discontinuous weft carries/turns, and fiber linear density (tex).

const { rgbToHex } = require('../../engine/palettes');
const { getFiberProfile } = require('../../engine/fibers');
const { scanLongFloats, screenForLoom, checkTopology, generateBookletText, patternYarns } = require('../../engine/pinzi');

function round1(v) {
  return Math.round(v * 10) / 10;
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

/**
 * Compute full Hainan Li backstrap-loom technical specification & per-colour yarn requirements.
 *
 * @param {object} woven  Output of weavePanel()
 * @param {object} design Canonical design state (fiberProfile, gauge, fringeDir, format, palette, ...)
 * @returns {object} Complete workshop spec & yarn breakdown
 */
function calculateLoomSpec(woven, design = {}) {
  const panel = woven && woven.panel;
  if (!panel) {
    return {
      widthCm: 0, heightCm: 0, warpEnds: 0, weftPicks: 0, patternRows: 0,
      epiPer10Cm: 0, ppiPer10Cm: 0, epiInch: 0, ppiInch: 0,
      uniqueRods: 0, maxFloat: 0, flaggedFloats: 0, floatThreshold: 5,
      crimpPct: 12, loomWasteCm: 40, fringeCm: 8, tex: 85,
      fiber: getFiberProfile('handspun'),
      items: [], totalMeters: 0, totalGrams: 0
    };
  }

  const gauge = (design && design.gauge) || {};
  const crimpPct = Math.max(5, Math.min(25, Number(gauge.crimpPct !== undefined ? gauge.crimpPct : 12)));
  const loomWasteCm = Math.max(0, Math.min(120, Number(gauge.loomWasteCm !== undefined ? gauge.loomWasteCm : 40)));
  const hasFringe = (woven.fringeDir || design.fringeDir || 'vertical') !== 'none';
  const fringeCm = hasFringe
    ? Math.max(0, Math.min(30, Number(gauge.fringeCm !== undefined ? gauge.fringeCm : 8)))
    : 0;
  const floatThreshold = Math.max(1, Math.min(12, Number(gauge.maxFloatWarn !== undefined ? gauge.maxFloatWarn : 5)));

  const fiber = getFiberProfile(
    (design && design.fiberProfile) || woven.fiberProfile || panel.fiberProfile || 'handspun'
  );

  const b = woven.stitch || 2;
  // the stitch size is the height of a row in cm; a column is warpAspect times as wide
  // (a 品字 brick 2, a square stitch 1), as in app.getThreadSpec
  const ts = Math.max(0.03, Math.min(0.16, Number((woven.spec && woven.spec.stitchCm)
    || woven.threadSize || design.threadSize || 1 / 17.5)));
  const warpAspect = woven.warpAspect || (panel.lattice === 'pinzi' ? 2 : 1);
  const { nc, nr, colours, warpCol } = panel;

  const colCm = ts * warpAspect;
  const rowCm = ts;
  const widthCm = nc * colCm;
  const heightCm = nr * rowCm;

  const warpEnds = nc * b;
  const groundPicks = nr * b;
  const patternRows = (woven.screening && woven.screening.patternRows) || 0;
  const totalWeftPicks = groundPicks + patternRows;

  const epiPer10Cm = widthCm > 0 ? (warpEnds / widthCm) * 10 : 0;
  const ppiPer10Cm = heightCm > 0 ? (groundPicks / heightCm) * 10 : 0;
  const epiInch = epiPer10Cm * 0.254;
  const ppiInch = ppiPer10Cm * 0.254;

  // Linear density in tex (g per 1000 m): calibrated to 85 tex at 0.08 cm standard 2-ply cotton
  const tex = 85 * Math.pow(ts / 0.08, 2) * (fiber.densityFactor || 1.0);
  const crimpFactor = 1 + crimpPct / 100;
  const isHorizFringe = (woven.fringeDir || design.fringeDir) === 'horizontal';

  // Accumulate per-colour yarn lengths (in cm) split by Ground vs Pattern
  const groundMap = new Map();
  const patternMap = new Map();

  const addLen = (map, hex, cm, role) => {
    const key = String(hex || '#1E2A38').toUpperCase();
    let rec = map.get(key);
    if (!rec) {
      rec = { hex: key, cm: 0, role, ends: 0, floats: 0 };
      map.set(key, rec);
    }
    rec.cm += cm;
    return rec;
  };

  // 1. Ground warp ends (height + crimp + waist-loom head/tail waste + vertical fringe)
  const warpEndLenCm = heightCm * crimpFactor + loomWasteCm + (!isHorizFringe ? fringeCm * 2 : 0);
  for (let c = 0; c < nc; c++) {
    const ci = (warpCol && warpCol[c]) ? warpCol[c] : 1;
    const hex = rgbToHex(colours[ci] || colours[1]);
    const rec = addLen(groundMap, hex, warpEndLenCm * b, 'ground');
    rec.ends += b;
  }

  // 2. Ground weft tabby binder picks (width + crimp + selvedge turn + horizontal fringe)
  const groundHex = rgbToHex(colours[1] || [0.12, 0.24, 0.38]);
  const groundPickLenCm = widthCm * crimpFactor + 1.5 + (isHorizFringe ? fringeCm * 2 : 0);
  addLen(groundMap, groundHex, groundPickLenCm * groundPicks, 'ground');

  // 3. Supplementary pattern weft floats (face floats + tie dips + back carries + turns/cut ends)
  const runs = Array.isArray(woven.runs) ? woven.runs : [];
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    const hex = rgbToHex(colours[run.ci] || colours[1]);
    // warp-patterned floats (axis v) run along the warp, over rows a..b
    const faceLenCm = (run.b - run.a + 1) * (run.axis === 'v' ? rowCm : colCm) * crimpFactor;
    const tieDipCm = (run.ties ? run.ties.length : 0) * ts * 1.4;
    const rec = addLen(patternMap, hex, faceLenCm + tieDipCm, 'pattern');
    rec.floats += 1;
  }

  const backFloats = Array.isArray(woven.backFloats) ? woven.backFloats : [];
  for (let i = 0; i < backFloats.length; i++) {
    const bf = backFloats[i];
    const hex = rgbToHex(colours[bf.ci] || colours[1]);
    const carryCm = (bf.b - bf.a + 1) * colCm * (1 + (crimpPct * 0.5) / 100);
    addLen(patternMap, hex, carryCm, 'pattern');
  }

  const backPasses = Array.isArray(woven.backPasses) ? woven.backPasses : [];
  for (let i = 0; i < backPasses.length; i++) {
    const bp = backPasses[i];
    const hex = rgbToHex(colours[bp.ci] || colours[1]);
    // Edge turns link rows smoothly; cut ends require ~2.2 cm tuck allowance on each discontinuous end
    const turnCm = (bp.next ? rowCm * 1.6 : 2.2) + (bp.prev ? 0 : 2.2);
    addLen(patternMap, hex, turnCm, 'pattern');
  }

  const items = [];
  let groundIdx = 0;
  for (const rec of groundMap.values()) {
    const meters = rec.cm / 100;
    const grams = (meters * tex) / 1000;
    groundIdx += 1;
    items.push({
      role: 'ground',
      labelZh: groundIdx === 1 ? '地经/地纬主纱' : `织边地纱 ${groundIdx}`,
      labelEn: groundIdx === 1 ? 'Ground Warp & Weft' : `Selvedge Ground ${groundIdx}`,
      hex: rec.hex,
      meters: round1(meters),
      grams: round1(grams),
      ends: rec.ends
    });
  }

  // numbered as in the row-by-row instructions (花1, 花2, ...), and in that order
  const yarnNo = new Map(patternYarns(woven).map((y) => [y.hex, y.n]));
  const patList = Array.from(patternMap.values())
    .sort((a, b2) => (yarnNo.get(a.hex) || 99) - (yarnNo.get(b2.hex) || 99));
  for (let i = 0; i < patList.length; i++) {
    const rec = patList[i];
    const meters = rec.cm / 100;
    // Pattern weft yarns in Li brocade are often slightly plumper (~1.12x ground ply)
    const grams = (meters * tex * 1.12) / 1000;
    items.push({
      role: 'pattern',
      labelZh: `花纬 ${yarnNo.get(rec.hex) || i + 1}`,
      labelEn: `Pattern Weft ${yarnNo.get(rec.hex) || i + 1}`,
      hex: rec.hex,
      meters: round1(meters),
      grams: round1(grams),
      floats: rec.floats
    });
  }

  const totalMeters = round1(items.reduce((s, it) => s + it.meters, 0));
  const totalGrams = round1(items.reduce((s, it) => s + it.grams, 0));

  const floatReport = scanLongFloats(woven, floatThreshold);
  const uniqueRods = (woven.screening && woven.screening.sheds) || 0;

  return {
    widthCm: round1(widthCm),
    heightCm: round1(heightCm),
    nc,
    nr,
    stitch: b,
    threadSizeCm: Math.round(ts * 1000) / 1000,
    lattice: panel.lattice || 'pinzi',
    warpEnds,
    groundPicks,
    patternRows,
    weftPicks: totalWeftPicks,
    epiPer10Cm: round1(epiPer10Cm),
    ppiPer10Cm: round1(ppiPer10Cm),
    epiInch: round1(epiInch),
    ppiInch: round1(ppiInch),
    uniqueRods,
    // the widest stretch of one colour, in cells; the longest free thread, in mm
    maxFloat: floatReport.maxFloat,
    longestFloatMm: screenForLoom(woven).longestMm,
    maxUnboundFloat: floatReport.maxUnboundFloat,
    flaggedFloats: floatReport.flaggedCount,
    floatThreshold,
    crimpPct,
    loomWasteCm,
    fringeCm,
    tex: round1(tex),
    fiber,
    items,
    totalMeters,
    totalGrams
  };
}

/**
 * The checks before weaving, for the spec sheet: whether the cloth holds together
 * (checkTopology) and the three figures of screenForLoom beside their guide values.
 * Each check: { id, level: 'ok' | 'high', labelZh, labelEn, valueZh, valueEn, noteZh, noteEn }.
 */
function weavingChecks(woven) {
  const loom = screenForLoom(woven);
  const lim = loom.limits;
  const top = checkTopology(woven);
  const over = (code) => loom.warnings.some((w) => w.code === code);
  const guide = (id, labelZh, labelEn, value, max, unitZh, unitEn, code) => ({
    id, labelZh, labelEn,
    level: over(code) ? 'high' : 'ok',
    valueZh: `${value} ${unitZh}`, valueEn: `${value}${unitEn ? ` ${unitEn}` : ''}`,
    noteZh: `参考 ≤ ${max} ${unitZh}`, noteEn: `guide ≤ ${max}${unitEn ? ` ${unitEn}` : ''}`
  });
  const checks = [
    {
      id: 'hangs', labelZh: '布面结成一体', labelEn: 'Holds together', level: top.hangs ? 'ok' : 'high',
      valueZh: top.hangs ? '是' : `否，${top.lifted} 根线`, valueEn: top.hangs ? 'Yes' : `No, ${top.lifted} threads`,
      noteZh: top.hangs ? '没有可整层脱开的线' : '未与整块布相连',
      noteEn: top.hangs ? 'no layer can lift off' : 'not tied into the cloth'
    },
    guide('float', '最长浮线', 'Longest float', loom.longestMm, lim.maxFloatMm, '毫米', 'mm', 'long_float'),
    guide('rods', '不同的挑花杆', 'Different pattern rods', loom.rods, lim.maxRods, '根', '', 'many_rods'),
    guide('passes', '一行最多换梭', 'Bobbin passes in one row', loom.passes, lim.maxPasses, '次', '', 'busy_pick')
  ];
  return { checks, busy: over('many_rods') || over('busy_pick') };
}

/**
 * The row-by-row weaving instructions as text, with the allowances and the yarn lengths
 * of the spec sheet. opts: zh, counts ('cells' | 'ends'), countFrom ('left' | 'right').
 */
function weavingInstructions(woven, spec, opts = {}) {
  const metres = new Map((spec.items || []).filter((it) => it.role === 'pattern').map((it) => [it.hex, it.meters]));
  return generateBookletText(woven, {
    zh: opts.zh !== false,
    counts: opts.counts,
    countFrom: opts.countFrom,
    takeUp: spec.crimpPct,
    loomWaste: spec.loomWasteCm,
    fringe: woven.fringeDir === 'horizontal' ? 0 : spec.fringeCm,
    yarnMeters: (hex) => (metres.has(hex) ? metres.get(hex) : '–')
  });
}

module.exports = { calculateLoomSpec, weavingChecks, weavingInstructions };
