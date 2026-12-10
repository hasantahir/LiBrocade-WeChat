// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/symbol-recognizer.js — Pure on-device Li Brocade traditional symbol template matcher.
// Matches any extracted photo grid or hand-drawn chart motif against documented traditional
// Li motifs using normalized 16x16 smoothed silhouettes + IoU + axis projections (both normal & L/R mirrored).

const { MOTIF_TAXONOMY, FIGURE_META, getFigure, getMotifTaxonomy, getMotifCulture } = require('./motifs');

const NORM = 16;
let _templateBank = null;

function extractFeatures(grid) {
  if (!grid || !grid.rows || !grid.h || !grid.w) return null;
  const rows = grid.rows;
  const h = grid.h;
  const w = grid.w;

  let r0 = h, r1 = -1, c0 = w, c1 = -1;
  let totalFg = 0;
  for (let r = 0; r < h; r++) {
    const row = rows[r];
    if (!row) continue;
    const rw = Math.min(w, row.length);
    for (let c = 0; c < rw; c++) {
      if (row[c] > 0) {
        if (r < r0) r0 = r;
        if (r > r1) r1 = r;
        if (c < c0) c0 = c;
        if (c > c1) c1 = c;
        totalFg++;
      }
    }
  }
  if (totalFg < 4 || r1 < r0 || c1 < c0) return null;

  const bh = r1 - r0 + 1;
  const bw = c1 - c0 + 1;
  const aspect = bw / Math.max(1, bh);

  // Sample into NORM x NORM binary grid (using area coverage for crisp downsampling & upsampling)
  const bin = new Float32Array(NORM * NORM);
  for (let nr = 0; nr < NORM; nr++) {
    const sr0 = r0 + Math.floor((nr * bh) / NORM);
    const sr1 = Math.max(sr0, r0 + Math.floor(((nr + 1) * bh) / NORM) - 1);
    for (let nc = 0; nc < NORM; nc++) {
      const sc0 = c0 + Math.floor((nc * bw) / NORM);
      const sc1 = Math.max(sc0, c0 + Math.floor(((nc + 1) * bw) / NORM) - 1);
      let hits = 0;
      let cnt = 0;
      for (let sr = sr0; sr <= sr1 && sr < h; sr++) {
        const row = rows[sr];
        for (let sc = sc0; sc <= sc1 && sc < row.length; sc++) {
          if (row[sc] > 0) hits++;
          cnt++;
        }
      }
      bin[nr * NORM + nc] = (cnt > 0 && hits / cnt >= 0.35) ? 1 : 0;
    }
  }

  // 3x3 Gaussian-like blur to make template matching resilient to 1-2px photo shifts
  const smooth = new Float32Array(NORM * NORM);
  const smoothFlip = new Float32Array(NORM * NORM);
  const binFlip = new Float32Array(NORM * NORM);
  const rowProj = new Float32Array(NORM);
  const colProj = new Float32Array(NORM);
  const colProjFlip = new Float32Array(NORM);

  for (let r = 0; r < NORM; r++) {
    for (let c = 0; c < NORM; c++) {
      const v = bin[r * NORM + c];
      binFlip[r * NORM + (NORM - 1 - c)] = v;
      rowProj[r] += v / NORM;
      colProj[c] += v / NORM;
      colProjFlip[NORM - 1 - c] += v / NORM;

      let acc = 0;
      let wsum = 0;
      for (let dr = -1; dr <= 1; dr++) {
        const rr = r + dr;
        if (rr < 0 || rr >= NORM) continue;
        for (let dc = -1; dc <= 1; dc++) {
          const cc = c + dc;
          if (cc < 0 || cc >= NORM) continue;
          const wt = (dr === 0 && dc === 0) ? 4 : ((dr === 0 || dc === 0) ? 2 : 1);
          acc += bin[rr * NORM + cc] * wt;
          wsum += wt;
        }
      }
      const sv = wsum > 0 ? acc / wsum : 0;
      smooth[r * NORM + c] = sv;
      smoothFlip[r * NORM + (NORM - 1 - c)] = sv;
    }
  }

  const l2 = (arr) => {
    let s = 0;
    for (let i = 0; i < arr.length; i++) s += arr[i] * arr[i];
    return Math.sqrt(s) || 1e-6;
  };

  return {
    aspect,
    bin,
    binFlip,
    smooth,
    smoothFlip,
    smoothNorm: l2(smooth),
    rowProj,
    colProj,
    colProjFlip,
    rowNorm: l2(rowProj),
    colNorm: l2(colProj)
  };
}

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function binaryIou(a, b) {
  let inter = 0;
  let uni = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] > 0.5;
    const y = b[i] > 0.5;
    if (x && y) inter++;
    if (x || y) uni++;
  }
  return uni > 0 ? inter / uni : 0;
}

function compareFeatures(q, t) {
  const cosNormal = dot(q.smooth, t.smooth) / (q.smoothNorm * t.smoothNorm);
  const cosFlip = dot(q.smoothFlip, t.smooth) / (q.smoothNorm * t.smoothNorm);
  const useFlip = cosFlip > cosNormal;
  const cos = Math.max(cosNormal, cosFlip);

  const iou = binaryIou(useFlip ? q.binFlip : q.bin, t.bin);
  const rowCos = dot(q.rowProj, t.rowProj) / (q.rowNorm * t.rowNorm);
  const colCos = dot(useFlip ? q.colProjFlip : q.colProj, t.colProj) / (q.colNorm * t.colNorm);
  const projSim = 0.5 * (rowCos + colCos);

  const ratio = Math.min(q.aspect, t.aspect) / Math.max(q.aspect, t.aspect, 0.01);
  return 0.48 * cos + 0.27 * iou + 0.15 * projSim + 0.10 * ratio;
}

function getTemplateBank() {
  if (_templateBank) return _templateBank;
  const bank = [];
  const seen = new Set();
  const trad = MOTIF_TAXONOMY[0];
  const ids = [];
  if (trad && Array.isArray(trad.subcategories)) {
    for (const sub of trad.subcategories) {
      for (const id of sub.figureIds) {
        if (!seen.has(id) && FIGURE_META[id]) {
          seen.add(id);
          ids.push(id);
        }
      }
    }
  }
  for (const id of ids) {
    const fig = getFigure(id);
    const feat = extractFeatures(fig);
    if (!feat) continue;
    const meta = FIGURE_META[id];
    const tax = getMotifTaxonomy(id);
    const culture = getMotifCulture(id);
    bank.push({
      id,
      nameZh: meta.nameZh,
      nameEn: meta.nameEn,
      primaryZh: tax.primaryZh,
      primaryEn: tax.primaryEn,
      subId: tax.subId,
      subZh: tax.subZh,
      subEn: tax.subEn,
      meaningZh: (culture && culture.meaningZh) || tax.labelZh,
      meaningEn: (culture && culture.meaningEn) || tax.labelEn,
      feat
    });
  }
  _templateBank = bank;
  return bank;
}

/**
 * Match an extracted or drawn motif grid against the documented traditional Li symbol library.
 * Returns Top-K matches sorted by descending confidence percentage (0..100).
 */
function recognizeTraditionalSymbol(grid, topK = 3) {
  const q = extractFeatures(grid);
  if (!q) return [];
  const bank = getTemplateBank();
  const scored = [];
  for (let i = 0; i < bank.length; i++) {
    const item = bank[i];
    const score = compareFeatures(q, item.feat);
    scored.push({
      id: item.id,
      nameZh: item.nameZh,
      nameEn: item.nameEn,
      score,
      scorePct: Math.max(1, Math.min(99, Math.round(score * 100))),
      primaryZh: item.primaryZh,
      primaryEn: item.primaryEn,
      subId: item.subId,
      subZh: item.subZh,
      subEn: item.subEn,
      meaningZh: item.meaningZh,
      meaningEn: item.meaningEn
    });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(1, topK));
}

module.exports = {
  recognizeTraditionalSymbol,
  extractFeatures
};
