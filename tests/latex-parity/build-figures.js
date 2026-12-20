// Builds engine/figures-data.js from librocade's own export of its figures (export JSON
// written by tools/latex-parity/export.lua through figs.tex): every figure's outlines in
// figure units, per lattice, with the line widths that follow the line weight marked as
// such; figures drawn by a shader (stitch by stitch in Lua) are kept as stitches per unit.
// Usage: node build-figures.js figs.json ../../engine/figures-data.js
const fs = require('fs');
const path = require('path');
const { weavePrims } = require(path.join(__dirname, '../../engine/loom.js'));

const data = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const PAL = ['C0392B', '1E8449', '2E4053', '7D3C98', 'B9770E', '117A65'].map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
const roleOf = (rgb, offset) => {
  if (rgb[0] > 0.99 && rgb[1] > 0.99 && rgb[2] > 0.99) return -1; // the pane ground: a hole in the motif
  let best = -1, bd = 1e9;
  PAL.forEach((c, i) => { const d = Math.abs(c[0] - rgb[0]) + Math.abs(c[1] - rgb[1]) + Math.abs(c[2] - rgb[2]); if (d < bd) { bd = d; best = i; } });
  if (bd > 0.02) throw new Error('unknown colour ' + rgb);
  return ((best - offset) % 6 + 6) % 6;
};
// Coordinates in figure units, cleaned of the loom's sub-point rounding: a value within
// 3e-5 of a multiple of 1/120 (halves, thirds, quarters, fifths, sixths, eighths, tenths,
// twelfths) is that multiple; others keep five decimals.
// The tests of \\LiStitchFill are pgfmath expressions in \\sx and \\sy; they become
// JavaScript functions of (x, y) here (the mini program may not evaluate code at run time).
const TESTS = [];
function testIndex(src) {
  let js = src.replace(/\\sx\s*/g, 'x').replace(/\\sy\s*/g, 'y')
    .replace(/\babs\(/g, 'Math.abs(').replace(/\band\(/g, 'AND(').replace(/\bor\(/g, 'OR(').replace(/\bnot\(/g, '!(').replace(/\^/g, '**').trim();
  if (!/^[-+*\/<>=!&|().,0-9 a-zA-Z]*$/.test(js)) throw new Error('unexpected test ' + src);
  let i = TESTS.indexOf(js);
  if (i < 0) { TESTS.push(js); i = TESTS.length - 1; }
  return i;
}
const q4 = (v) => {
  const k = Math.round(v * 120);
  if (Math.abs(v * 120 - k) < 3.6e-3) return Number((k / 120).toFixed(6));
  return Math.round(v * 1e5) / 1e5;
};
const autoWidthCm = (u, P) => { const n = Math.max(1, Math.round(0.6 * u)); return n > 1 ? n * P : 1.6 / 72.27 * 2.54; };

const byFig = {};
for (const e of data) {
  const [fig, lat, us] = e.label.split('|');
  const u = Number(us);
  (byFig[fig] = byFig[fig] || {})[lat] = (byFig[fig][lat] || {});
  byFig[fig][lat][u] = e;
}

function normalise(e, u) {
  const unit = Number(e.meta.unit);
  const figx = Number(e.meta.figx);
  const offset = Number(e.meta.offset);
  const out = [];
  for (const p of e.prims) {
    if (p.kind === 'stitchfill') {
      out.push({ k: 'sf', b: p.box.map((v) => Math.round(q4(v) * 120 * 10) / 10), t: testIndex(p.test), A: roleOf(p.rgbA, offset), B: p.rgbB ? roleOf(p.rgbB, offset) : null });
      continue;
    }
    if (p.sf) continue;
    if (!p.centre || (p.kind !== 'fill' && p.kind !== 'stroke')) continue;
    const [cx, cy] = p.centre;
    const q = { k: p.kind === 'fill' ? 'f' : 's', r: roleOf(p.rgb, offset) };
    if (p.kind === 'stroke') {
      const aw = autoWidthCm(u, e.P);
      if (Math.abs(p.width - aw) < 1e-4) q.w = 'a';
      else q.w = q4(p.width);
      if (p.dash) { q.d = p.dash.map(q4); q.ph = q4(p.phase || 0); }
    }
    q.s = p.subs.map((s) => {
      const xy = s.pts.map((pt) => [q4((pt[0] - cx) * figx / unit), q4((pt[1] - cy) / unit)]);
      const o = {};
      // an axis-aligned rectangle (four corners, closed) is kept as its corners
      const T = (v) => Math.round(v * 120 * 10) / 10; // 1/120ths of a unit, to a tenth
      if (s.closed && xy.length === 4 && xy[0][1] === xy[1][1] && xy[1][0] === xy[2][0] && xy[2][1] === xy[3][1] && xy[3][0] === xy[0][0]) {
        o.b = [T(xy[0][0]), T(xy[0][1]), T(xy[2][0]), T(xy[2][1])];
      } else if (s.closed && xy.length === 4 && xy[0][0] === xy[1][0] && xy[1][1] === xy[2][1] && xy[2][0] === xy[3][0] && xy[3][1] === xy[0][1]) {
        o.b = [T(xy[0][0]), T(xy[0][1]), T(xy[2][0]), T(xy[2][1])];
        o.v = 1; // drawn going up first
      } else {
        o.p = [];
        for (const v of xy) o.p.push(T(v[0]), T(v[1]));
        if (s.closed) o.c = 1;
      }
      if (s.rect) o.x = 1;
      return o;
    });
    out.push(q);
  }
  return out;
}
const same = (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 0.25; // (1/120ths of a unit)
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false;
    return true;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
    if (ka.join() !== kb.join()) return false;
    for (const k of ka) if (!same(a[k], b[k])) return false;
    return true;
  }
  return a === b;
};

// Instantiate normalised outlines as the app will, and weave them.
// Ties at half stitches: librocade's own coordinates carry rounding of a few millionths
// of a stitch (TikZ's points and centimetres), which decides ties one way or the other;
// the app breaks every tie towards the figure's axis instead (offsets shrunk by 3e-6), so
// that symmetric figures stay symmetric. This matches the loom at most ties.
const SHRINK = Number(process.env.SHRINK || '0.999997');
const AND = (a, b) => a && b;
const OR = (a, b) => a || b;
let TESTFN = [];
function expandStitchFills(prims, u, figx, axisb) {
  const out = [];
  for (const q of prims) {
    if (q.k !== 'sf') { out.push(q); continue; }
    const su = 1 / u;
    const sux = su * figx;
    const sh = axisb ? 0.5 : 0;
    const [x0, x1, y0, y1] = q.b.map((v) => v / 120);
    const ia = Math.ceil(x0 / sux - sh - 0.01), ib = Math.floor(x1 / sux - sh + 0.01);
    const ja = Math.ceil(y0 / su - 0.01), jb = Math.floor(y1 / su + 0.01);
    const range = (a, b) => { const r = []; if (a <= b) for (let v = a; v <= b; v++) r.push(v); else for (let v = a; v >= b; v--) r.push(v); return r; };
    for (const i of range(ia, ib)) {
      for (const j of range(ja, jb)) {
        const sx = (i + sh) * sux;
        const sy = j * su;
        if (!TESTFN[q.t](sx, sy)) continue;
        const par = Math.abs(((i < 0 && sh > 0) ? -i - 1 : i) + j) % 2;
        const role = par === 0 ? q.A : q.B;
        if (role === null || role === undefined) continue;
        out.push({ k: 'f', r: role, s: [{ b: [(sx - 0.42 * sux) * 120, (sy - 0.42 * su) * 120, (sx + 0.42 * sux) * 120, (sy + 0.42 * su) * 120], x: 1 }] });
      }
    }
  }
  return out;
}
function instantiate(prims0, u, lattice, cx, cy, flip, Pcm) {
  const figx = lattice === 'pinzi' ? 2 : 1;
  const k = SHRINK;
  const lwn = Math.max(1, Math.round(0.6 * u));
  const prims = expandStitchFills(prims0, u, figx, lwn % 2 === 0);
  return prims.map((q) => ({
    kind: q.k === 'f' ? 'fill' : 'stroke',
    role: q.r,
    ground: q.r < 0,
    width: q.k === 's' ? (q.w === 'a' ? lwn : q.w / Pcm) : undefined,
    dash: q.d ? q.d.map((v) => v / Pcm) : null,
    phase: q.ph ? q.ph / Pcm : 0,
    centre: [cx, cy],
    axisb: lwn % 2 === 0,
    subs: q.s.map((s) => {
      const pts = [];
      const P = (x, y) => pts.push([cx + flip * x / 120 * u / figx * k, cy + y / 120 * u * k]);
      if (s.b) {
        const [x0, y0, x1, y1] = s.b;
        if (s.v) { P(x0, y0); P(x0, y1); P(x1, y1); P(x1, y0); } else { P(x0, y0); P(x1, y0); P(x1, y1); P(x0, y1); }
      } else {
        for (let i = 0; i < s.p.length; i += 2) P(s.p[i], s.p[i + 1]);
      }
      return { pts, closed: !!s.c || !!s.b, rect: !!s.x };
    })
  }));
}

// normalise everything first so that every test is known, then make the test functions
const GEOS = {};
for (const fig of Object.keys(byFig)) {
  GEOS[fig] = {};
  for (const lat of ['square', 'pinzi']) {
    GEOS[fig][lat] = {};
    for (let u = 1; u <= 6; u++) if (byFig[fig][lat][u]) GEOS[fig][lat][u] = normalise(byFig[fig][lat][u], u);
  }
}
TESTFN = TESTS.map((js) => eval('(x, y) => (' + js + ')'));
const FIG = {};
let checked = 0, identical = 0, diffStitches = 0, total = 0;
const report = [];
for (const fig of Object.keys(byFig)) {
  const entry = {};
  for (const lat of ['square', 'pinzi']) {
    const tiles = byFig[fig][lat];
    const geos = {};
    for (let u = 1; u <= 6; u++) geos[u] = GEOS[fig][lat][u];
    const pathCount = geos[3].length;
    // a shader figure (no outlines, or outlines that do not give its stitches): stitches per unit
    let unitFree = pathCount > 0 && [1, 2, 4, 5, 6].every((u) => same(geos[u], geos[3]));
    const perUnit = {};
    if (!unitFree && pathCount > 0) for (let u = 1; u <= 6; u++) perUnit[u] = geos[u];
    // check: weave the outlines as the app will and compare with the loom's stitches
    let rasterOnly = pathCount === 0;
    if (!rasterOnly) {
      for (let u = 1; u <= 6; u++) {
        const e = tiles[u];
        const geo = unitFree ? geos[3] : perUnit[u];
        const cx = (e.prims.find((p) => p.centre).centre[0] - e.x0) / e.P;
        const cy = (e.prims.find((p) => p.centre).centre[1] - e.y0) / e.P;
        const grid = new Map();
        weavePrims({ nc: e.nc, nr: e.nr, lattice: lat, put: (c, r, prim) => grid.set(c * e.nr + r, prim) },
          instantiate(geo, u, lat, Math.floor(cx) + 0.5, Math.floor(cy) + 0.5, 1, e.P));
        const theirs = new Map();
        const offset = Number(e.meta.offset);
        for (const [c, r, ci] of e.cells) theirs.set(c * e.nr + r, roleOf(e.colours[ci - 1], offset));
        let d = 0;
        const all = new Set([...grid.keys(), ...theirs.keys()]);
        for (const i of all) {
          const g = grid.get(i);
          const mine = g && !g.ground ? g.role : undefined;
          if (mine !== theirs.get(i)) d++;
        }
        checked++; total += theirs.size; diffStitches += d;
        if (d === 0) identical++; else report.push(`${fig} ${lat} u=${u}: ${d} of ${theirs.size}`);
      }
    }
    if (rasterOnly) {
      // keep the loom's stitches, relative to the figure's centre stitch
      const ras = {};
      for (let u = 1; u <= 3; u++) {
        const e = tiles[u];
        const offset = Number(e.meta.offset);
        const ccx = Math.floor((e.x1 - e.x0) / e.P / 2);
        const ccy = Math.floor((e.y1 - e.y0) / e.P / 2);
        // runs along each row: row, first column, length, colour (about the centre stitch)
        const cells = e.cells.map(([c, r, ci]) => [c - ccx, r - ccy, roleOf(e.colours[ci - 1], offset)])
          .sort((a, b) => (a[1] - b[1]) || (a[0] - b[0]));
        const runs = [];
        for (const [c, r, k] of cells) {
          const n = runs.length;
          if (n && runs[n - 4] === r && runs[n - 1] === k && runs[n - 3] + runs[n - 2] === c) runs[n - 2]++;
          else runs.push(r, c, 1, k);
        }
        ras[u] = runs;
      }
      entry[lat] = { ras };
    } else {
      entry[lat] = unitFree ? { geo: geos[3] } : { units: perUnit };
    }
  }
  if (same(entry.square, entry.pinzi) && entry.square.geo) FIG[fig] = { geo: entry.square.geo };
  else FIG[fig] = entry;
}
console.log(`outlines checked: ${checked} (figure x lattice x unit), ${identical} identical to the loom; ${diffStitches} differing stitches of ${total}`);
for (const r of report.slice(0, 40)) console.log('  ' + r);
const header = `// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/figures-data.js: librocade's figures as its loom draws them (generated; do not edit).
// Written by tests/latex-parity/build-figures.js from librocade ${process.argv[4] || '3.6'}: the outlines of
// every figure in figure units (x across, y up, about the figure's axis), per lattice when
// they differ: k (f fill, s stroke), r (colour: 0 = first figure colour, 1, 2, ...; -1 the
// pane ground), w (stroke width: a = the line weight, else cm), s (subpaths: p points or
// b the corners of an upright rectangle, in 1/120ths of a unit; c closed, x drawn as a
// rectangle); sf (\\LiStitchFill: box b in 1/120ths, test t, colours A and B). 
// Figures drawn stitch by stitch in librocade keep their stitches
// per unit (ras: runs of row, first column, length, colour about the centre stitch).
`;
const fnSrc = 'const AND = (a, b) => a && b;\nconst OR = (a, b) => a || b;\n// the tests of the stitch fills, in figure units (\\\\LiStitchFill)\nconst TESTS = [\n' +
  TESTS.map((js) => '  (x, y) => (' + js + ')').join(',\n') + '\n];\n';
fs.writeFileSync(process.argv[3], header + fnSrc + 'const FIGURES = ' + JSON.stringify(FIG) + ';\nmodule.exports = { FIGURES, TESTS };\n');
console.log('wrote', process.argv[3], fs.statSync(process.argv[3]).size, 'bytes');
