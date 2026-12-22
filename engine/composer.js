// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/composer.js: a panel (标准锦片) or a belt (腰带) composed as librocade composes it.
//
// This follows librocade 3.6 (LaTeX, branch artisan-feedback): the cloth has a size in
// centimetres and the thread size (librocade's stitch size) sets how many stitches it has;
// rows are counted from each long edge as a weaver counts them (border, chain rows, side
// band, dividers) and the central pane takes the rows that remain; the figures are drawn
// from librocade's own outlines (engine/figures-data.js) at a whole number of stitches a
// unit, chosen from the cell and the pane, with lines about 0.6 of a unit, and fitted to
// their cells so that nothing touches (figure-fit); bands and rows outside the pane are
// centred on the middle stitch (band-alignment=centre), so the cloth is an odd number of
// stitches wide. Everything is woven by engine/loom.js, the port of librocade's loom.
//
// Coordinates are in stitches: x from the left edge of the cloth, y from its bottom edge.

'use strict';

const { weavePrims } = require('./loom');
const { FIGURES, TESTS } = require('./figures-data');

// Ties at half stitches are broken towards a figure's axis (see tests/latex-parity).
const TIE = 0.999997;
const PT_CM = 1.6 / 72.27 * 2.54; // librocade's thin line (1.6pt) in cm

/** Physical sizes librocade uses: the panel default and the belt of the loom photograph. */
const CLOTHS = {
  panel: { widthCm: 12, heightCm: 8, layout: 'panel' },
  belt: { widthCm: 4, heightCm: 24, layout: 'belt' }
};
/** librocade's grid presets (stitches per cm) as stitch sizes in cm. */
const GRIDS = {
  fine: 1 / 24,
  standard: 1 / 17.5,
  coarse: 1 / 12
};

function gray(rgb) {
  return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
}

// ---------------------------------------------------------------------------
// Drawing primitives (librocade's \LiLozenge, \LiTriangle, \li@onestitch, rows)
// ---------------------------------------------------------------------------
function lozenge(cx, cy, hw, slope = 1) {
  return [{ pts: [[cx, cy + slope * hw], [cx + hw, cy], [cx, cy - slope * hw], [cx - hw, cy]], closed: true }];
}
function triangle(ax, ay, hw, dir, slope = 1) {
  return [{ pts: [[ax, ay], [ax + hw, ay + dir * slope * hw], [ax - hw, ay + dir * slope * hw]], closed: true }];
}
function rectSub(x0, y0, x1, y1) {
  return { pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], closed: true, rect: true };
}

/**
 * A canvas of prims woven into the panel grid. Each prim carries `col` (a colour
 * index of the panel). Centre: the axis librocade snaps symmetric shapes about (the
 * last figure's axis, as \li@loom@centre stays set), or null.
 */
function makePainter(panel) {
  const { nc, nr, grid, isGround } = panel;
  const region = {
    nc, nr, lattice: panel.lattice,
    put(c, r, prim) { grid[c * nr + r] = prim.col; }
  };
  let centre = null;
  let axisb = false;
  const P = {
    setCentre(c, b) { centre = c; axisb = !!b; },
    fill(subs, col) {
      weavePrims(region, [{ kind: 'fill', subs, col, ground: !!isGround[col], centre, axisb }]);
    },
    stroke(subs, col, width = 1, dash = null, phase = 0) {
      weavePrims(region, [{ kind: 'stroke', subs, col, width, dash, phase, centre, axisb }]);
    },
    line(pts, col, width = 1, dash = null, phase = 0) {
      P.stroke([{ pts, closed: false }], col, width, dash, phase);
    },
    onestitch(x, y, col) {
      P.fill([rectSub(x - 0.5, y - 0.5, x + 0.5, y + 0.5)], col);
    },
    weave(prims) { weavePrims(region, prims); }
  };
  return P;
}

// ---------------------------------------------------------------------------
// Figures
// ---------------------------------------------------------------------------
const AND = (a, b) => a && b; // eslint-disable-line no-unused-vars

/** The outlines of a figure as drawn on a lattice: { geo } or { ras } (stitches per unit). */
function figureSource(id, lattice) {
  const f = FIGURES[id];
  if (!f) return null;
  if (f.geo) return { geo: f.geo };
  return f[lattice] || f.square;
}

function hasFigure(id) {
  return !!FIGURES[id];
}

function expandStitchFills(prims, u, figx, axisb) {
  const out = [];
  for (const q of prims) {
    if (q.k !== 'sf') { out.push(q); continue; }
    const su = 1 / u;
    const sux = su * figx;
    const sh = axisb ? 0.5 : 0;
    const [x0, x1, y0, y1] = q.b.map((v) => v / 120); // stored in 1/120ths of a unit
    const ia = Math.ceil(x0 / sux - sh - 0.01);
    const ib = Math.floor(x1 / sux - sh + 0.01);
    const ja = Math.ceil(y0 / su - 0.01);
    const jb = Math.floor(y1 / su + 0.01);
    const range = (a, b) => {
      const r = [];
      if (a <= b) for (let v = a; v <= b; v++) r.push(v); else for (let v = a; v >= b; v--) r.push(v);
      return r;
    };
    const test = TESTS[q.t];
    for (const i of range(ia, ib)) {
      for (const j of range(ja, jb)) {
        const sx = (i + sh) * sux;
        const sy = j * su;
        if (!test(sx, sy)) continue;
        const par = Math.abs(((i < 0 && sh > 0) ? -i - 1 : i) + j) % 2;
        const role = par === 0 ? q.A : q.B;
        if (role === null || role === undefined) continue;
        out.push({ k: 'f', r: role, s: [{ b: [(sx - 0.42 * sux) * 120, (sy - 0.42 * su) * 120, (sx + 0.42 * sux) * 120, (sy + 0.42 * su) * 120], x: 1 }] });
      }
    }
  }
  return out;
}

/**
 * The prims of figure `id` with its axis at (cx, cy) (stitches), unit u and line weight w
 * (stitches), flip = 1 or -1 (facing left), on the lattice; colours: role -> colour index.
 * stcCm: the stitch size, for lines given in centimetres.
 */
function figurePrims(id, lattice, u, w, cx, cy, flip, colourOf, stcCm) {
  const src = figureSource(id, lattice);
  if (!src) return [];
  const figx = lattice === 'pinzi' ? 2 : 1;
  const axisb = w % 2 === 0;
  if (src.ras) {
    // drawn stitch by stitch in librocade (a shader): its stitches at the nearest unit
    const units = Object.keys(src.ras).map(Number).sort((a, b) => a - b);
    let uu = units[0];
    for (const v of units) if (v <= u) uu = v;
    const runs = src.ras[uu];
    const c0 = Math.floor(cx);
    const r0 = Math.floor(cy);
    return [{ kind: 'cells', runs, c0, r0, flip, colourOf }];
  }
  const geo = expandStitchFills(src.geo, u, figx, axisb);
  const k = TIE;
  return geo.map((q) => ({
    kind: q.k === 'f' ? 'fill' : 'stroke',
    col: colourOf(q.r),
    ground: q.r < 0,
    width: q.k === 's' ? (q.w === 'a' ? w : Math.max(1e-6, q.w / stcCm)) : undefined,
    dash: q.d ? q.d.map((v) => v / stcCm) : null,
    phase: q.ph ? q.ph / stcCm : 0,
    centre: [cx, cy],
    axisb,
    subs: q.s.map((s) => {
      const pts = [];
      // outlines are stored in 1/120ths of a figure unit
      const add = (x, y) => pts.push([cx + flip * x / 120 * u / figx * k, cy + y / 120 * u * k]);
      if (s.b) {
        const [x0, y0, x1, y1] = s.b;
        if (s.v) { add(x0, y0); add(x0, y1); add(x1, y1); add(x1, y0); } else { add(x0, y0); add(x1, y0); add(x1, y1); add(x0, y1); }
      } else {
        for (let i = 0; i < s.p.length; i += 2) add(s.p[i], s.p[i + 1]);
      }
      return { pts, closed: !!s.c || !!s.b, rect: !!s.x };
    })
  }));
}

/** Weave figure prims into a region (cells prims included). */
function weaveFigure(region, prims) {
  const paths = [];
  for (const p of prims) {
    if (p.kind === 'cells') {
      const { runs, c0, r0, flip, colourOf } = p;
      for (let i = 0; i < runs.length; i += 4) {
        const r = r0 + runs[i];
        for (let d = 0; d < runs[i + 2]; d++) {
          const dc = runs[i + 1] + d;
          const c = flip < 0 ? c0 - dc : c0 + dc;
          if (c >= 0 && c < region.nc && r >= 0 && r < region.nr) region.put(c, r, { col: colourOf(runs[i + 3]) });
        }
      }
    } else {
      paths.push(p);
    }
  }
  if (paths.length) weavePrims(region, paths);
}

// ---------------------------------------------------------------------------
// The panel
// ---------------------------------------------------------------------------
/**
 * Rows from one long edge (\li@layoutside): border, outer chain, band (centre row),
 * inner chain, dividers; -1 where an element is absent.
 */
function layoutSide(o, hasBand, hasCompanion = false) {
  let r = 2;
  const s = { border: -1, chainOuter: -1, band: -1, companionBand: -1, chainInner: -1, divider: -1 };
  if (o.border !== 'none') { s.border = r; r += 6; }
  if (o.chainRows === 'both') { s.chainOuter = r + 2; r += 6; }
  if (hasBand) { s.band = r + 7; r += 16; }
  if (hasCompanion) { s.companionBand = r + 4; r += 10; }
  if (o.chainRows !== 'none') { s.chainInner = r + 2; r += 6; }
  if (o.dividers) { s.divider = r; r += 4; }
  s.used = r;
  return s;
}

/**
 * Counted Tier Budget (layoutBudget='auto'), as librocade's layout-budget=auto (librocade.sty,
 * \li@resolvebudget; keep the two alike, tests/librocade-budget.tex holds the values). The
 * LaTeX export writes out the rows chosen here, so that it also compiles with a librocade
 * that does not have the option yet:
 * Keeps every band, border, chain row, and divider 1:1 counted on the stitch lattice
 * (zero non-integer scaling distortion of 45-degree diagonals), while choosing whole
 * counted border tiers so borders stay near ~44-52% of cloth height across fine (24/cm)
 * through chunky (10/cm) threads and never starve the central motif field.
 */
function resolveLayoutBudget(o, nr, hasLowerBand, hasUpperBand) {
  const eff = {
    border: o.border || 'dotted',
    chainRows: o.chainRows || 'inner',
    dividers: o.dividers !== false,
    paneEdge: o.paneEdge || 'teeth',
    companionBand: false
  };
  if (o.layoutBudget === 'fixed') return eff;

  const hasAnyBand = hasLowerBand || hasUpperBand;
  const sideMax = () => Math.max(
    layoutSide(eff, hasLowerBand, eff.companionBand).used,
    layoutSide(eff, hasUpperBand, eff.companionBand).used
  );

  // Fine-thread enrichment (nr >= 188, e.g. 0.042 cm / 24 stitches/cm):
  // add a single inner/outer chain tier only if needed, keeping sidebands sleek.
  if (nr >= 188 && hasAnyBand) {
    if (2 * sideMax() < 0.32 * nr) {
      if (eff.chainRows === 'none') eff.chainRows = 'inner';
    }
  }

  // Keep balanced multi-tier sidebands (~26% per side: at standard 0.057 cm / nr=140,
  // 34 <= 36 preserves border + wave band + inner diamond chain + divider, leaving 72 rows for the pane).
  const maxSide = Math.max(14, Math.floor(Math.min(0.26 * nr, (nr - 44) / 2)));
  if (sideMax() > maxSide && eff.companionBand) eff.companionBand = false;
  if (sideMax() > maxSide && eff.chainRows === 'both') eff.chainRows = 'inner';
  if (sideMax() > maxSide && eff.chainRows === 'inner') eff.chainRows = 'none';
  if (sideMax() > maxSide && eff.border !== 'none') eff.border = 'none';
  if (sideMax() > maxSide && eff.dividers) eff.dividers = false;

  const paneRows = nr - 2 * sideMax();
  if (paneRows < 42) eff.paneEdge = 'none';
  return eff;
}

/**
 * librocade's rule for the motif unit before the figure scale, not rounded: about 0.15 cm,
 * less if the cells are narrow or the pane low.
 */
function librocadeUnit(panerows, edgerows, cellW, figx, stcCm) {
  const maxunit = Math.max(0.5, (panerows - 2 * edgerows - 2) / 15.4);
  return Math.min(0.15 * Math.min(1, cellW * stcCm * figx / 2.8) / stcCm, maxunit);
}

/**
 * The motif unit in stitches. 'fixed': librocade's rule. 'auto': the motifs fill about 70 to
 * 85 % of the pane at every thread size (the figure fit keeps wide motifs clear).
 */
function figureUnit(budget, panerows, edgerows, cellW, figx, stcCm, scale = 1) {
  const raw = budget === 'fixed'
    ? librocadeUnit(panerows, edgerows, cellW, figx, stcCm)
    : Math.min(Math.max(0.5, (panerows - 2 * edgerows - 2) / 15.0), (cellW * 0.92) / (13.0 / figx));
  return Math.max(1, Math.round(scale * raw));
}

/**
 * Size of the cloth in stitches (\li@layout): columns of bricks (pinzi) or stitches,
 * an odd number so that a stitch lies on the axis (band-alignment=centre).
 */
/**
 * librocade's grids (coarse 12, standard 17.5, fine 24 stitches a cm) are stored in the
 * design to a thousandth of a cm; read such a size back as the exact grid, so that the
 * cloth has the stitches that grid=<name> gives in LaTeX.
 */
const GRID_PER_CM = { coarse: 12, standard: 17.5, fine: 24 };
function exactStitchCm(stcCm) {
  const v = Number(stcCm);
  for (const g of Object.keys(GRID_PER_CM)) {
    const exact = 1 / GRID_PER_CM[g];
    if (Math.abs(v - Math.round(exact * 1000) / 1000) < 0.0006) return exact;
  }
  return v;
}

function clothStitches(widthCm, heightCm, stcCm, lattice) {
  stcCm = exactStitchCm(stcCm);
  const aspect = lattice === 'pinzi' ? 2 : 1;
  let nc = Math.max(20, Math.round(widthCm / (stcCm * aspect)));
  if (nc % 2 === 0) nc += 1;
  const nr = Math.max(20, Math.round(heightCm / stcCm));
  return { nc, nr, aspect };
}

/**
 * Compose the rows and the pane of a panel (or the column of a belt) into `panel`
 * (nc, nr, lattice, grid, gground, isGround, warpCol), with colour indices:
 *   ground, centre: the cloth ground and the pane ground;
 *   threads: every thread (\LiPickColour), figThreads: those that show on the pane
 *   ground (\LiPickFigureColour).
 * opts: layout, stcCm, xs (selvedge stitches), border, chainRows, dividers, paneEdge,
 *   separator, lowerBand, upperBand, symmetryLR, symmetryTB, figures (sequence),
 *   nCells, figureScale, seeds, rng, beltSeparator, drawPane (callback for other pane
 *   modes: (paneLo, paneHi) rows), extraBand (callback for bands the app adds).
 * Returns the layout: rows of every element, the pane, and the fit of the figures.
 */
function composeLatexLayout(panel, cols, opts) {
  opts = { ...opts, stcCm: exactStitchCm(opts.stcCm) };
  const { nc, nr } = panel;
  const rng = opts.rng || Math.random;
  const randInt = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const nT = cols.threads.length;
  const nF = cols.figThreads.length;
  const pick = (k) => cols.threads[((k % nT) + nT) % nT];
  const pickFig = (k) => cols.figThreads[((k % nF) + nF) % nF];
  const fold = (i, last) => Math.max(0, Math.min(i, last - i)); // \li@fold (band-alignment=centre)
  const P = makePainter(panel);
  const xs = opts.xs;
  const info = { layout: opts.layout };

  // \li@stitchrow, centred: both halves run out from the middle stitch
  const stitchRow = (y, col, on, off, phase) => {
    const xa = Math.floor(nc / 2);
    const xb = Math.ceil(nc / 2);
    P.line([[xa, y], [nc, y]], col, 1, [on, off], phase);
    const per = on + off;
    const psi = ((((on - Math.ceil(nc / 2) - phase) % per) + per) % per + per) % per;
    P.line([[0, y], [xb, y]], col, 1, [on, off], psi);
  };
  // \li@periodsat
  const periodsAt = (unitCol, parity) => {
    let lastPeriod = Math.max(0, Math.ceil(((nc - 1) / 2 - unitCol) / 7 - 0.001));
    if (parity === 1 && lastPeriod % 2 === 0) lastPeriod += 1;
    if (parity === 2 && lastPeriod % 2 === 1) lastPeriod += 1;
    const pShift = Math.floor((nc - 1 - 2 * unitCol) / 2) - 7 * lastPeriod;
    return { first: -1, last: lastPeriod, lastB: lastPeriod + 1, lastC: lastPeriod + 1, pShift };
  };
  const range = (a, b) => { const r = []; for (let v = a; v <= b; v++) r.push(v); return r; };

  // the five bands of librocade, drawn about their centre row y (stitches), mirrored
  // vertically when reflect (top-bottom symmetry)
  const BANDS = {
    wave(y, off, R) {
      const p = periodsAt(7, 0);
      for (const layer of [0, 1, 2]) {
        const strand = pick(off + layer);
        const yRow = y + R * (2 * layer - 6);
        const yPeak = yRow + R * 7;
        const pts = [[14 * p.first + p.pShift + 0.5, yRow]];
        for (const i of range(p.first, p.lastC)) {
          pts.push([14 * i + p.pShift + 7.5, yPeak], [14 * i + p.pShift + 14.5, yRow]);
        }
        P.line(pts, strand);
      }
      for (const i of range(p.first, p.lastB)) {
        const kP = fold(i, p.last);
        const kT = fold(i, p.lastB);
        P.fill(lozenge(14 * i + p.pShift + 7.5, y - 3 * R, 2), pick(off + kP));
        P.fill(lozenge(14 * i + p.pShift + 0.5, y + 2 * R, 2), pick(off + kT + 2));
      }
    },
    lattice(y, off, R) {
      const p = periodsAt(7, 0);
      for (const i of range(p.first, p.lastB)) {
        const kP = fold(i, p.last);
        const kT = fold(i, p.lastB);
        const cA = pick(off + kP), cB = pick(off + kP + 2), cC = pick(off + kT + 3);
        const xPeak = 14 * i + p.pShift + 7.5;
        const xTrough = 14 * i + p.pShift + 0.5;
        P.stroke(lozenge(xPeak, y, 6), cA);
        P.fill(lozenge(xPeak, y, 3), cB);
        P.onestitch(xPeak, y, cA);
        P.fill(triangle(xTrough, y + 2 * R, 4, R), cC);
        P.fill(triangle(xTrough, y - 2 * R, 4, -R), cC);
      }
    },
    road(y, off, R) {
      const road = pick(off);
      const p = periodsAt(6, 1);
      P.line([[0.5, y - 6 * R], [nc - 0.5, y - 6 * R]], road);
      for (const i of range(p.first, p.lastC)) {
        const k = fold(i, p.last);
        const spiral = pick(off + 1 + (k % 2));
        const flip = i > k ? -1 : 1;
        const x0 = 14 * i + p.pShift + (i > k ? 12.5 : 0.5);
        const S = [[0, -6], [0, 6], [12, 6], [12, -4], [2, -4], [2, 4], [10, 4], [10, -2], [4, -2], [4, 2], [8, 2], [8, 0], [6, 0]];
        P.line(S.map(([a, b]) => [x0 + flip * a, y + R * b]), spiral);
      }
    },
    mountain(y, off, R) {
      const p = periodsAt(6, 0);
      const lastm = Math.max(0, p.last - 1);
      for (const i of range(-1, p.lastC)) {
        const k = fold(Math.max(0, i), p.last);
        const kH = fold(Math.max(0, i), lastm);
        const ox = 14 * i + p.pShift + 6.5;
        for (const [sgn, xc] of [[1, 0], [-1, 7]]) {
          const kk = sgn === 1 ? k : kH;
          const cA = pick(off + kk), cB = pick(off + kk + 1), cC = pick(off + kk + 2);
          const s = sgn * R;
          P.line([[ox + xc - 6, y - 6 * s], [ox + xc, y], [ox + xc + 6, y - 6 * s]], cA);
          P.line([[ox + xc - 4, y - 6 * s], [ox + xc, y - 2 * s], [ox + xc + 4, y - 6 * s]], cB);
          P.fill([{ pts: [[ox + xc - 2, y - 6 * s], [ox + xc, y - 4 * s], [ox + xc + 2, y - 6 * s]], closed: true }], cC);
        }
      }
    },
    frogs(y, off, R) {
      const p = periodsAt(6, 2);
      for (const i of range(p.first, p.lastC)) {
        const k = fold(i, p.last);
        const cA = pick(off + k), cB = pick(off + k + 2);
        const yu = (1 - 2 * (((i + 2) % 2 + 2) % 2)) * R;
        const ox = 14 * i + p.pShift + 6.5;
        const T = (a, b) => [ox + a, y + yu * b];
        P.fill([{ pts: [T(0, 2), T(2, 0), T(0, -2), T(-2, 0)], closed: true }], cA);
        P.fill([{ pts: [T(0, 5), T(1, 4), T(0, 3), T(-1, 4)], closed: true }], cA);
        const a0 = T(-0.5, -0.5), a1 = T(0.5, 0.5);
        P.fill([{ pts: [[a0[0], Math.min(a0[1], a1[1])], [a1[0], Math.min(a0[1], a1[1])], [a1[0], Math.max(a0[1], a1[1])], [a0[0], Math.max(a0[1], a1[1])]], closed: true, rect: true }], cB);
        for (const side of [-1, 1]) {
          P.line([T(2 * side, 1), T(4 * side, 3), T(4 * side, 5)], cA);
          P.line([T(3 * side, 6), T(4 * side, 5), T(5 * side, 6)], cA);
          P.line([T(2 * side, -1), T(5 * side, -4), T(3 * side, -6), T(2 * side, -6)], cA);
        }
      }
    }
  };
  info.bandNames = Object.keys(BANDS);

  const drawBand = (name, yCentre, reflect, off) => {
    const R = reflect ? -1 : 1;
    if (BANDS[name]) BANDS[name](yCentre, off, R);
    else if (opts.extraBand) opts.extraBand(name, Math.floor(yCentre), off);
  };

  // \li@chainrow: diamonds five stitches across with an eye, every eight stitches
  const chainRow = (y, off) => {
    const dot = pick(off + 3);
    const lastLink = Math.max(0, Math.ceil(((nc - 1) / 2 - 4) / 4 - 0.001));
    const cshift = Math.floor((nc - 9) / 2) - 4 * lastLink;
    P.onestitch(8 * -1 + cshift + 0.5, y, dot);
    for (const i of range(-1, lastLink + 1)) {
      const k = fold(i, lastLink);
      const x = 8 * i + cshift + 4.5;
      P.fill(lozenge(x, y, 2), pick(off + k));
      P.onestitch(x, y, dot);
      P.onestitch(x + 4, y, dot);
    }
  };

  // Crisp 9-row counted companion frieze (used at fine thread under layoutBudget='auto')
  const companionBand = (y, off) => {
    const cA = pick(off);
    const cB = pick(off + 1);
    const cC = pick(off + 2);
    const period = 10;
    const halfP = 5;
    const lastK = Math.max(0, Math.ceil(((nc - 1) / 2 - halfP) / halfP - 0.001));
    const shift = Math.floor((nc - 1 - 2 * halfP) / 2) - halfP * lastK;
    for (const i of range(-1, lastK + 2)) {
      const k = fold(Math.max(0, i), lastK);
      const x = period * i + shift + halfP + 0.5;
      P.stroke(lozenge(x, y, 4), pick(off + (k % 2)));
      P.fill(lozenge(x, y, 2), k % 2 === 0 ? cB : cA);
      P.onestitch(x, y, cC);
      P.onestitch(x + halfP, y + 3, cC);
      P.onestitch(x + halfP, y - 3, cC);
    }
  };

  // a band on its own (\liband: a strip 17 rows tall, the band about row 8.5)
  if (opts.layout === 'band') {
    drawBand(opts.band || 'wave', opts.bandY !== undefined ? opts.bandY : nr / 2, false, opts.bandOff || 0);
    return { layout: 'band' };
  }
  if (opts.layout === 'belt') return composeBelt();

  // ---------------- panel ----------------
  const lowerBand = opts.lowerBand || 'wave';
  const upperBand = opts.upperBand || lowerBand;
  const eff = resolveLayoutBudget(opts, nr, lowerBand !== 'none', upperBand !== 'none');
  const low = layoutSide(eff, lowerBand !== 'none', eff.companionBand);
  const high = layoutSide(eff, upperBand !== 'none', eff.companionBand);
  const yRow = (r) => r + 0.5;
  const paneLow = low.used;
  const paneHigh = nr - 1 - high.used;
  const paneRows = paneHigh - paneLow + 1;
  info.paneLo = paneLow;
  info.paneHi = paneHigh;
  info.paneRows = paneRows;
  info.budget = eff;

  // the pane ground (the whole width; the selvedges are woven over it)
  if (paneRows > 0) {
    for (let c = 0; c < nc; c++) {
      for (let r = paneLow; r <= paneHigh; r++) {
        panel.grid[c * nr + r] = cols.centre;
        panel.gground[c * nr + r] = cols.centre;
      }
    }
  }

  const tb = !!opts.symmetryTB;
  // border
  if (eff.border !== 'none') {
    // \li@border: three rows two apart from its lowest row r0; the draws are kept so
    // that with top-bottom symmetry the upper border is the lower one reflected
    const draws = () => {
      const off = randInt(0, 3);
      return { off, dashes: [0, 1, 2].map(() => [randInt(2, 4), randInt(1, 2)]) };
    };
    const borderAt = (r0, d, reflect) => {
      for (const j of [0, 1, 2]) {
        const strand = pick(d.off + j);
        const strandB = pick(d.off + j + 2);
        const y = yRow(reflect ? r0 + 4 - 2 * j : r0 + 2 * j);
        if (eff.border === 'dashed') {
          stitchRow(y, strand, d.dashes[j][0], d.dashes[j][1], 0);
        } else if (j === 1) {
          stitchRow(y, strand, 2, 2, 0);
          stitchRow(y, strandB, 2, 2, 2);
        } else {
          stitchRow(y, strand, 1, 1, j / 2);
        }
      }
    };
    const dLow = draws();
    borderAt(low.border, dLow, false);
    borderAt(nr - 1 - (high.border + 4), tb ? dLow : draws(), tb);
  }
  // dividers
  if (eff.dividers) {
    const off = randInt(0, 3);
    for (const j of [0, 1]) {
      const cA = pick(off + j), cB = pick(off + j + 1);
      const yLow = yRow(low.divider + 2 * j);
      const yHigh = yRow(nr - 1 - (high.divider + 2) + 2 * (1 - j));
      for (const y of [yLow, yHigh]) {
        if (eff.border === 'dashed') stitchRow(y, cA, 2, 1, 0);
        else { stitchRow(y, cA, 1, 1, j); stitchRow(y, cB, 1, 1, 1 - j); }
      }
    }
  }
  // bands
  const bandOff = randInt(0, 3);
  if (lowerBand !== 'none') drawBand(lowerBand, yRow(low.band), false, bandOff);
  if (upperBand !== 'none') drawBand(tb ? lowerBand : upperBand, yRow(nr - 1 - high.band), tb, tb ? bandOff : randInt(0, 3));
  if (eff.companionBand && low.companionBand >= 0 && high.companionBand >= 0) {
    const compOff = (bandOff + 1) % 4;
    companionBand(yRow(low.companionBand), compOff);
    companionBand(yRow(nr - 1 - high.companionBand), tb ? compOff : (compOff + 2) % 4);
  }
  info.bandRows = [low.band, nr - 1 - high.band].filter((r) => r >= 0 && r < nr);
  // chain rows (snap upper chain to even row on Pinzi so top & bottom diamonds match cleanly)
  if (eff.chainRows !== 'none') {
    const snapChainRow = (r) => ((panel.lattice === 'pinzi' && (r & 1) === 1) ? (r - 1) : r);
    const off = randInt(0, 3);
    chainRow(yRow(low.chainInner), off);
    chainRow(yRow(snapChainRow(nr - 1 - high.chainInner)), tb ? off : randInt(0, 3));
    if (eff.chainRows === 'both') {
      const off2 = randInt(0, 3);
      chainRow(yRow(low.chainOuter), off2);
      chainRow(yRow(snapChainRow(nr - 1 - high.chainOuter)), tb ? off2 : randInt(0, 3));
    }
  }

  // the pane
  if (paneRows > 11) {
    const yPaneLow = paneLow;
    const yPaneHigh = paneHigh + 1;
    const yCentre = (yPaneLow + yPaneHigh) / 2;
    if (opts.drawPane) {
      opts.drawPane(paneLow, paneHigh);
    } else {
      figurePane(yPaneLow, yPaneHigh, yCentre, paneRows, eff.paneEdge);
      if (eff.paneEdge !== 'none') paneEdgeRow(yPaneLow, yPaneHigh);
      if (opts.seeds) seedLattice(paneLow, paneHigh, info.unit || 3);
    }
  } else {
    info.noPane = true;
  }
  selvedgeStripes();
  return info;

  // ---------------------------------------------------------------------------
  function figurePane(yPaneLow, yPaneHigh, yCentre, panerows, effectivePaneEdge) {
    const seq = (opts.figures && opts.figures.length) ? opts.figures : ['deer'];
    const nFig = opts.nCells || seq.length;
    const figx = panel.lattice === 'pinzi' ? 2 : 1;
    const stcCm = opts.stcCm;
    const cellW = (nc - 2 * xs) / nFig; // stitches
    const activeEdge = effectivePaneEdge !== undefined ? effectivePaneEdge : opts.paneEdge;
    const edgerows = activeEdge !== 'none' ? 5 : 1;
    const scale = opts.figureScale || 1;
    const u0 = figureUnit(opts.layoutBudget || 'auto', panerows, edgerows, cellW, figx, stcCm, scale);
    const last = nFig - 1;
    const offset = randInt(0, 9);
    const mirror = !!opts.symmetryLR;
    const foldPane = (i) => (mirror ? Math.max(0, Math.min(i, last - i)) : i);
    const cells = [];
    for (let i = 0; i <= last; i++) {
      const k = foldPane(i);
      const name = seq[i % seq.length];
      cells.push({
        i, k, name,
        // Lines an even number of stitches wide cannot lie centred on a column: the loom puts
        // the axis of such a motif on the column edge to its right. The mirrored motifs right
        // of the middle take the edge to their left, so that the halves of the cloth match.
        x: xs + (i + 0.5) * cellW - (mirror && i > last - i ? 1e-4 : 0),
        flip: i > k ? -1 : 1,
        colourOf: (role) => (role < 0 ? cols.centre : pickFig(offset + 2 * k + role))
      });
    }
    const sepCol = pickFig(offset + 3);
    const sepColB = pickFig(offset + 4);
    const sepColC = pickFig(offset + 5);
    const sepReach = Math.max(0, panerows / 2 - 7);
    const sepXs = [];
    for (let i = 1; i <= last; i++) sepXs.push(xs + i * cellW - (mirror && 2 * i > nFig ? 1e-4 : 0));

    // separators (\li@separator), sized proportionally to motif unit u0
    const fixedMode = opts.layoutBudget === 'fixed';
    const sepR0 = fixedMode ? 1 : Math.max(1, Math.min(3, Math.round(u0 * 0.42)));
    // a separator that touches a motif is woven narrower before it is left out
    const sepLevels = (opts.separator || 'diamonds') === 'diamonds' && sepR0 > 1 ? [0, 1, 2] : [0, 2];
    const sparseStep = fixedMode ? 8 : Math.max(7, Math.round(2.6 * u0));
    const colStep = fixedMode ? 6 : Math.max(6, Math.round(2.1 * u0));
    const halfStep = Math.max(3, Math.round(colStep / 2));
    const arrowW = fixedMode ? 2 : Math.max(2, Math.round(0.75 * u0));
    const arrowLineW = fixedMode ? 1 : Math.max(1, Math.round(u0 * 0.35));

    // level 0: sized by the motif unit; 1: librocade's own small lozenges; 2: single stitches
    const drawSep = (Pn, x, level = 0) => {
      const style = opts.separator || 'diamonds';
      if (style === 'none') return;
      const sepR = level === 1 ? 1 : sepR0;
      if (level >= 2) {
        // Slim 1-stitch vertical bead & micro-diamond fallback so motifs remain framed even on tight panels
        // (on the odd rows of a pinzi cloth a stitch on the middle of a column lies between two
        // bricks: it takes the outer one of the two on both sides of the axis)
        const sx = Math.floor(x) + 0.5 - (opts.symmetryLR && x < nc / 2 - 0.1 ? 1e-3 : 0);
        const step = Math.max(4, Math.round(1.6 * u0));
        const nSteps = Math.floor(sepReach / step);
        for (let j = 0; j <= nSteps; j++) {
          const dy = step * j;
          const col = (j & 1) === 0 ? sepCol : sepColB;
          Pn.onestitch(sx, yCentre + dy, col);
          if (dy > 0) Pn.onestitch(sx, yCentre - dy, col);
        }
        return;
      }
      if (style === 'diamonds' && opts.density === 'sparse') {
        for (const dy of [-sparseStep, 0, sparseStep]) Pn.fill(lozenge(x, yCentre + dy, sepR), sepCol);
      } else if (style === 'diamonds' || style === 'arrows') {
        if (style === 'diamonds' || opts.density !== 'sparse') {
          const gap = style === 'arrows' ? Math.max(9, Math.round(3 * u0)) : 0;
          const nSteps = Math.floor(sepReach / colStep);
          for (let j = 0; j <= nSteps; j++) {
            const dy = colStep * j;
            if (dy >= gap - 0.001) {
              Pn.fill(lozenge(x, yCentre + dy, sepR), sepCol);
              Pn.fill(lozenge(x, yCentre - dy, sepR), sepCol);
            }
            if (dy + halfStep <= sepReach && dy + halfStep >= gap) {
              if (sepR >= 2) {
                Pn.fill(lozenge(x, yCentre + dy + halfStep, 1), sepColB);
                Pn.fill(lozenge(x, yCentre - dy - halfStep, 1), sepColB);
              } else {
                Pn.onestitch(x, yCentre + dy + halfStep, sepColB);
                Pn.onestitch(x, yCentre - dy - halfStep, sepColB);
              }
            }
          }
        }
        if (style === 'arrows') {
          for (const dx of [-Math.ceil(arrowW * 0.5), Math.ceil(arrowW * 0.8)]) {
            Pn.line([[x + dx - arrowW, yCentre + arrowW], [x + dx, yCentre], [x + dx - arrowW, yCentre - arrowW]], sepCol, arrowLineW);
          }
        }
      } else if (style === 'stripes') {
        const sx = Math.floor(x) + 0.5;
        for (const [dx, ph, sc] of [[-2, 0, sepCol], [0, 1, sepColB], [2, 0, sepColC]]) {
          Pn.line([[sx + dx, yPaneLow + 0.5], [sx + dx, yPaneHigh - 0.5]], sc, 1, [1, 1], ph);
        }
      }
    };

    // ---- the fit (librocade figure-fit, version 3.6) ----
    const fit = fitFigures(cells, sepXs, drawSep, u0, yPaneLow, yPaneHigh, yCentre, activeEdge, sepLevels);

    // figures
    const region = { nc, nr, lattice: panel.lattice, put(c, r, prim) { panel.grid[c * nr + r] = prim.col; } };
    let lastCentre = null;
    for (const cell of cells) {
      const K = fit.keys[cell.name];
      if (!hasFigure(cell.name)) {
        // a chart drawn in the app: woven stitch for stitch in its cell
        if (cell.name === 'custom' && opts.stampCustom) {
          opts.stampCustom(cell.x, yCentre, cell.flip, Math.max(8, cellW * 0.96), Math.max(8, panerows - 2 * edgerows - 2));
        }
        continue;
      }
      if (!K) continue;
      const cx = cell.x + cell.flip * 0 + (cell.sg || 0) * K.dx;
      const cy = yCentre + K.dy;
      weaveFigure(region, figurePrims(cell.name, panel.lattice, K.u, K.w, cx, cy, cell.flip, cell.colourOf, stcCm));
      lastCentre = [cx, cy, K.w % 2 === 0];
    }
    // separators (no axis: each figure's axis is local to its own drawing)
    void lastCentre;
    sepXs.forEach((x, j) => {
      const s = fit.seps[j];
      if (s && s.on === false) return;
      const a = seq[j % seq.length], b = seq[(j + 1) % seq.length];
      if (a === 'blank' && b === 'blank') return;
      drawSep(P, s ? s.x : x, s ? s.level : 0);
    });
    info.unit = u0;
    info.fit = fit;
    info.cells = cells.map((c) => ({ x: c.x, name: c.name }));
    info.cellWidth = cellW;
    info.edgeRows = edgerows;
  }

  function fitFigures(cells, sepXs, drawSep, u0, yPaneLow, yPaneHigh, yCentre, activeEdge, sepLevels = [0, 2]) {
    const keys = {};
    const F = {
      c0: Math.floor(xs + 1e-6), c1: Math.floor(nc - xs - 1e-6),
      r0: Math.floor(yPaneLow + 1e-6), r1: Math.floor(yPaneHigh - 1e-6),
      cells, seps: [], want: [], round: 0, stuck: {}, edge: []
    };
    F.axis = (F.c0 + F.c1) / 2;
    F.xaxis = nc / 2;
    F.lo = F.r0 + 1; F.hi = F.r1 - 1;
    F.elo = F.lo; F.ehi = F.hi;
    const auto = true;
    const wauto = (u) => Math.max(1, Math.floor(0.6 * u + 0.5));
    for (const c of cells) {
      c.sg = Math.abs(c.x - F.xaxis) > 1e-6 ? (c.x < F.xaxis ? 1 : -1) : 0;
      if (!keys[c.name]) keys[c.name] = { u: u0, w: wauto(u0), dy: 0, centred: false, dx: 0 };
    }
    sepXs.forEach((x, j) => { F.seps[j] = { x, on: true, level: 0, shift: 0 }; });
    function hasAnyFigure() { return cells.some((c) => hasFigure(c.name)); }
    // scratch rasters: the stitches a motif, separator or the edge rows would take
    const measure = (draw) => {
      const set = [];
      const scratch = { nc, nr, lattice: panel.lattice, put(c, r) { set.push(c * nr + r); } };
      draw(scratch);
      return set;
    };
    const measureCell = (ci) => {
      const c = cells[ci];
      const K = keys[c.name];
      if (!hasFigure(c.name)) {
        c.ras = [];
        // a drawn motif is woven stitch for stitch about the middle of its cell
        if (c.name === 'custom' && opts.customSize) {
          const a = Math.floor(c.x) - Math.floor(opts.customSize.w / 2);
          const b = Math.floor(yCentre) - Math.floor(opts.customSize.h / 2);
          c.ext = [a, a + opts.customSize.w - 1, b, b + opts.customSize.h - 1];
        }
        return;
      }
      const prims = figurePrims(c.name, panel.lattice, K.u, K.w, c.x + c.sg * K.dx, yCentre + K.dy, c.flip, (r) => (r < 0 ? -1 : 1), opts.stcCm);
      c.ras = measure((scratch) => {
        weaveFigure({ ...scratch, put(cc, r, prim) { if (prim.col !== -1) scratch.put(cc, r); } }, prims);
      });
    };
    const measureSep = (j) => {
      const s = F.seps[j];
      s.ras = measure((scratch) => {
        const painter = {
          fill(subs) { weavePrims(scratch, [{ kind: 'fill', subs, centre: null }]); },
          stroke(subs, col, width = 1, dash = null, phase = 0) { weavePrims(scratch, [{ kind: 'stroke', subs, width, dash, phase, centre: null }]); },
          line(pts, col, width = 1, dash = null, phase = 0) { this.stroke([{ pts, closed: false }], col, width, dash, phase); },
          onestitch(x, y) { this.fill([rectSub(x - 0.5, y - 0.5, x + 0.5, y + 0.5)]); }
        };
        drawSep(painter, s.x, s.level);
      });
    };
    if ((activeEdge !== undefined ? activeEdge : opts.paneEdge) !== 'none') {
      F.edge = measure((scratch) => paneEdgeRow(yPaneLow, yPaneHigh, scratch));
      const rc = Math.floor(yCentre);
      for (const i of F.edge) {
        const r = i % nr;
        if (r < rc) F.elo = Math.max(F.elo, r + 2); else F.ehi = Math.min(F.ehi, r - 2);
      }
    }
    const fitcolumns = (set) => {
      let a = Infinity, b = -Infinity;
      for (const i of set || []) { const c = Math.floor(i / nr); if (c < a) a = c; if (c > b) b = c; }
      return [a, b];
    };
    const evaluate = () => {
      const own = new Map();
      F.seps.forEach((s, j) => { if (s.on && s.ras) for (const i of s.ras) own.set(i, -(j + 1)); });
      for (const i of F.edge) own.set(i, 0);
      const cellof = new Map();
      cells.forEach((c, ci) => { if (c.ras) for (const i of c.ras) cellof.set(i, ci); });
      const bad = new Map();
      cells.forEach((c, ci) => {
        if (!c.ras || !hasFigure(c.name)) return;
        let b = null;
        const mark = (kind, v) => {
          b = b || { vert: false, side: false, seps: new Set(), figs: new Set() };
          if (kind === 'vert') b.vert = true;
          else if (kind === 'side') b.side = true;
          else if (kind === 'sep') b.seps.add(v);
          else b.figs.add(v);
        };
        const e = [Infinity, -Infinity, Infinity, -Infinity];
        for (const i of c.ras) {
          const cc = Math.floor(i / nr), r = i % nr;
          if (cc < e[0]) e[0] = cc;
          if (cc > e[1]) e[1] = cc;
          if (r < e[2]) e[2] = r;
          if (r > e[3]) e[3] = r;
          if (cc <= F.c0 || cc >= F.c1) mark('side');
          if (r < F.lo || r > F.hi) mark('vert');
          for (let dc = -1; dc <= 1; dc++) {
            for (let dr = -1; dr <= 1; dr++) {
              const j = (cc + dc) * nr + r + dr;
              const o = own.get(j);
              if (o !== undefined) { if (o === 0) mark('vert'); else mark('sep', -o - 1); }
              const q = cellof.get(j);
              if (q !== undefined && q !== ci) mark('fig', q);
            }
          }
        }
        c.ext = e;
        if (b) bad.set(ci, b);
      });
      return bad;
    };
    // first measurement
    cells.forEach((c, ci) => measureCell(ci));
    F.seps.forEach((s, j) => measureSep(j));
    // a separator that would run into a drawn motif is woven narrower, then left out
    const clearDrawn = () => {
      F.seps.forEach((s, j) => {
        for (const c of [cells[j], cells[j + 1]]) {
          if (!c || c.name !== 'custom' || !c.ext) continue;
          while (s.on) {
            const [a, b] = fitcolumns(s.ras);
            if (b < c.ext[0] - 1 || a > c.ext[1] + 1) break;
            const nextLevel = sepLevels[sepLevels.indexOf(s.level) + 1];
            if (nextLevel === undefined) { s.on = false; break; }
            s.level = nextLevel;
            measureSep(j);
          }
        }
      });
    };
    // With left-right symmetry a separator is woven like its mirror partner: the same width
    // and the same distance from the axis, also when only one of the two had to give way (a
    // deer in the middle turns its antlers to one side).
    const mirrorSeps = () => {
      if (!opts.symmetryLR) return;
      const clearAt = (j) => {
        const [a, b] = fitcolumns(F.seps[j].ras);
        const Lc = cells[j], Rc = cells[j + 1];
        return (!Lc || !Lc.ext || a > Lc.ext[1] + 1) && (!Rc || !Rc.ext || b < Rc.ext[0] - 1);
      };
      const n = F.seps.length;
      for (let j = 0; j < Math.floor(n / 2); j++) {
        const q = n - 1 - j;
        const a = F.seps[j], b = F.seps[q];
        a.on = b.on = a.on && b.on;
        if (!a.on) continue;
        a.level = b.level = Math.max(a.level, b.level);
        const xa = a.x, xb = b.x;
        measureSep(j); measureSep(q);
        const before = [clearAt(j), clearAt(q)];
        b.x = nc - xa - 1e-4; measureSep(q);
        if (clearAt(q) || !before[1]) continue;
        b.x = xb; measureSep(q);
        a.x = nc - xb - 1e-4; measureSep(j);
        if (clearAt(j) || !before[0]) continue;
        a.x = xa; measureSep(j);
      }
    };
    if (opts.figureFit === false || !hasAnyFigure()) {
      clearDrawn();
      mirrorSeps();
      return { keys, seps: F.seps };
    }
    const thinnable = (k) => auto && keys[k].w > 1;
    let phase = 'fix';
    let trial = null;
    let basebad = null;
    let queue = [];
    for (let round = 1; round <= 80; round++) {
      const bad = evaluate();
      if (phase === 'grow') {
        if (trial) {
          let ok = true;
          for (const ci of bad.keys()) {
            if (!basebad.has(ci) || cells[ci].name === trial.key) { ok = false; break; }
          }
          if (ok) {
            queue.push(trial.key);
          } else {
            const K = keys[trial.key];
            K.u = trial.u; K.w = trial.w;
            for (const ci of trial.cells) { cells[ci].ras = trial.ras[ci]; cells[ci].ext = trial.ext[ci]; }
          }
          trial = null;
        }
        let next = null;
        while (queue.length && !next) {
          const k = queue.shift();
          const K = keys[k];
          let nu = null, nw = null;
          if (auto && K.w < wauto(K.u)) { nu = K.u; nw = K.w + 1; } else if (K.u < u0) { nu = K.u + 1; nw = auto ? 1 : K.w; }
          if (nu !== null) {
            trial = { key: k, u: K.u, w: K.w, cells: [], ras: {}, ext: {} };
            cells.forEach((c, ci) => {
              if (c.name === k) { trial.cells.push(ci); trial.ras[ci] = c.ras; trial.ext[ci] = c.ext; }
            });
            K.u = nu; K.w = nw;
            next = k;
          }
        }
        if (!next) break;
        trial.cells.forEach((ci) => measureCell(ci));
        continue;
      }
      // what each motif needs: 2 a stitch less of line weight, 3 a unit less
      const need = {};
      const ask = (k, lvl) => { need[k] = Math.max(need[k] || 0, lvl); };
      let changed = false;
      const remeasure = new Set();
      const handled = new Set();
      for (const [ci, b] of bad) {
        const k = cells[ci].name;
        const K = keys[k];
        if (b.vert && remeasure.has(k)) {
          // moved for another cell of the same motif
        } else if (b.vert) {
          const e = cells[ci].ext;
          const below = e[2] - F.elo, above = F.ehi - e[3];
          let dy = 0;
          if (!K.centred) {
            const d = (above - below) / 2;
            dy = d >= 0 ? Math.floor(d) : -Math.floor(-d);
          }
          if (dy !== 0 && below + dy >= 0 && above - dy >= 0) {
            if (!K.centred) { K.dy = dy; K.centred = true; changed = true; remeasure.add(k); }
          } else if (thinnable(k)) ask(k, 2);
          else ask(k, 3);
        }
        if (b.side && !remeasure.has(k)) {
          const e = cells[ci].ext, sg = cells[ci].sg;
          let d = 0, room = false;
          if (sg > 0 && e[0] <= F.c0) d = F.c0 + 1 - e[0];
          else if (sg < 0 && e[1] >= F.c1) d = e[1] - F.c1 + 1;
          if (d > 0) {
            if (sg > 0) {
              let R = F.c1;
              const sp = F.seps[ci], nx = cells[ci + 1];
              if (sp && sp.on && sp.ras) R = Math.min(R, fitcolumns(sp.ras)[0]);
              if (nx && nx.ext) R = Math.min(R, nx.ext[0]);
              room = e[1] + d <= R - 2;
            } else {
              let L = F.c0;
              const sp = F.seps[ci - 1], pv = cells[ci - 1];
              if (sp && sp.on && sp.ras) L = Math.max(L, fitcolumns(sp.ras)[1]);
              if (pv && pv.ext) L = Math.max(L, pv.ext[1]);
              room = e[0] - d >= L + 2;
            }
          }
          if (room) { K.dx += d; changed = true; remeasure.add(k); } else ask(k, thinnable(k) ? 2 : 3);
        }
        for (const j of b.seps) {
          if (handled.has(j)) continue;
          handled.add(j);
          const s = F.seps[j];
          const Lc = cells[j], Rc = cells[j + 1];
          let L, R;
          if (Lc && Lc.ext) L = Lc.ext[1];
          else if (F.seps[j - 1] && F.seps[j - 1].on) L = fitcolumns(F.seps[j - 1].ras)[1];
          else L = F.c0;
          if (Rc && Rc.ext) R = Rc.ext[0];
          else if (F.seps[j + 1] && F.seps[j + 1].on) R = fitcolumns(F.seps[j + 1].ras)[0];
          else R = F.c1;
          const [sl, sr] = fitcolumns(s.ras);
          const ws = sr - sl + 1;
          const free = R - L - 1;
          let moved = false;
          if (ws + 2 <= free) {
            let t = (R + L + 1 - ws) / 2;
            if (t !== Math.floor(t)) t = ((sl + sr) / 2 < F.axis) ? Math.ceil(t) : Math.floor(t);
            const d = t - sl;
            if (d !== 0 && Math.abs(s.shift + d) <= 64) {
              s.x += d; s.shift += d; changed = true; moved = true; remeasure.add('sep' + j);
            }
          }
          if (!moved) {
            const touching = [];
            const bl = bad.get(j), br = bad.get(j + 1);
            if (Lc && bl && bl.seps.has(j)) touching.push(Lc.name);
            if (Rc && br && br.seps.has(j)) touching.push(Rc.name);
            let thinned = false;
            for (const k2 of touching) if (thinnable(k2)) { ask(k2, 2); thinned = true; }
            if (!thinned) {
              const clear = !((bl && bl.figs.has(j + 1)) || (br && br.figs.has(j)));
              if (clear) {
                const nextLevel = sepLevels[sepLevels.indexOf(s.level) + 1];
                if (nextLevel !== undefined) { s.level = nextLevel; changed = true; remeasure.add('sep' + j); }
                else { s.on = false; changed = true; }
              }
            }
          }
        }
        for (const q of b.figs) {
          const k2 = cells[q].name;
          if (k2 === k) { ask(k, thinnable(k) ? 2 : 3); continue; }
          const A = keys[k], B = keys[k2];
          let big = k;
          if (F.stuck[k] || (!F.stuck[k2] && (B.u > A.u || (B.u === A.u && B.w > A.w)))) big = k2;
          ask(big, thinnable(big) ? 2 : 3);
        }
      }
      if (changed) { for (const k in need) delete need[k]; }
      for (const k of Object.keys(need)) {
        const K = keys[k];
        const lvl = need[k];
        if (remeasure.has(k)) continue;
        if (lvl === 2 && auto && K.w > 1) { K.w -= 1; changed = true; remeasure.add(k); }
        else if (K.u > 1) {
          K.u -= 1;
          K.w = Math.min(K.w, wauto(K.u));
          K.dy = 0; K.centred = false; K.dx = 0;
          changed = true; remeasure.add(k);
        } else if (auto && K.w > 1) { K.w = 1; changed = true; remeasure.add(k); }
        else F.stuck[k] = true;
      }
      if (!changed) {
        phase = 'grow';
        basebad = new Set(bad.keys());
        queue = [];
        const seen = new Set();
        for (const c of cells) {
          const K = keys[c.name];
          if (K && !seen.has(c.name) && (K.u < u0 || (auto && K.w < wauto(K.u)))) { seen.add(c.name); queue.push(c.name); }
        }
        if (!queue.length) break;
        // first trial
        let next = null;
        while (queue.length && !next) {
          const k = queue.shift();
          const K = keys[k];
          let nu = null, nw = null;
          if (auto && K.w < wauto(K.u)) { nu = K.u; nw = K.w + 1; } else if (K.u < u0) { nu = K.u + 1; nw = auto ? 1 : K.w; }
          if (nu !== null) {
            trial = { key: k, u: K.u, w: K.w, cells: [], ras: {}, ext: {} };
            cells.forEach((c, ci) => { if (c.name === k) { trial.cells.push(ci); trial.ras[ci] = c.ras; trial.ext[ci] = c.ext; } });
            K.u = nu; K.w = nw;
            next = k;
          }
        }
        if (!next) break;
        trial.cells.forEach((ci) => measureCell(ci));
        continue;
      }
      cells.forEach((c, ci) => { if (remeasure.has(c.name)) measureCell(ci); });
      F.seps.forEach((s, j) => { if (remeasure.has('sep' + j) && s.on) measureSep(j); });
    }
    clearDrawn();
    mirrorSeps();
    const least = Math.min(u0, ...Object.values(keys).map((K) => K.u));
    return { keys, seps: F.seps, u0, least, stuck: Object.keys(F.stuck) };
  }

  // \li@paneedgerow: single stitches inside each long edge of the pane with stepped teeth
  function paneEdgeRow(yPaneLow, yPaneHigh, scratch) {
    const Pn = scratch ? {
      line(pts) { weavePrims(scratch, [{ kind: 'stroke', subs: [{ pts, closed: false }], width: 1, centre: null }]); },
      fill(subs) { weavePrims(scratch, [{ kind: 'fill', subs, centre: null }]); }
    } : P;
    const lastTooth = Math.max(0, Math.ceil(((nc - 1) / 2 - 9) / 6 - 0.001));
    const tshift = Math.floor((nc - 19) / 2) - 6 * lastTooth;
    const offset = scratch ? 0 : randInt(0, 9);
    const edgeCol = pickFig(offset);
    const yLowEdge = yPaneLow + 1.5;
    const yHighEdge = yPaneHigh - 1.5;
    Pn.line([[0, yLowEdge], [nc, yLowEdge]], edgeCol);
    Pn.line([[0, yHighEdge], [nc, yHighEdge]], edgeCol);
    for (const i of range(-1, lastTooth + 1)) {
      const k = fold(i, lastTooth);
      const tc = pickFig(offset + 1 + (k % 2));
      const x = 12 * i + tshift + 9.5;
      Pn.fill(triangle(x, yLowEdge + 3, 3, -1), tc);
      Pn.fill(triangle(x, yHighEdge - 3, 3, 1), tc);
    }
  }

  // the seed lattice (pane seeds, density=rich): quiet crosses scaled by motif unit u0
  function seedLattice(paneLo, paneHi, u0 = 3) {
    const fixedMode = opts.layoutBudget === 'fixed';
    const u = Math.max(1, u0 || 3);
    const k = 1;
    // Tight, balanced spacing and a clean 2-3 stitch halo so quiet crosses fill open ground evenly
    // (an even spacing, so that the offset rows are placed evenly about the axis)
    const sp = fixedMode ? 16 : Math.max(10, 2 * Math.round(1.7 * u));
    const margin = fixedMode ? 2 : Math.max(2, Math.min(3, Math.round(0.75 * u)));
    const reach = k + margin;
    const half = sp / 2;
    // rows of seeds: on a pinzi cloth on even rows only, where bricks lie centred on the axis
    const pinziSeeds = panel.lattice === 'pinzi';
    const rowStep = pinziSeeds ? half + (half & 1) : half;
    const g = cols.centre;
    const c0 = xs, c1 = nc - xs - 1, r0 = paneLo, r1 = paneHi;
    const axis = (nc - 1) / 2;
    const nSeedCols = fixedMode ? nF : Math.min(3, cols.seedThreads ? cols.seedThreads.length : nF);
    let row = 0;
    const pts = [];
    const roomForSeed = (c, r) => {
      for (let cc = c - reach; cc <= c + reach; cc++) {
        if (cc < 0 || cc >= nc) return false;
        for (let rr = r - reach; rr <= r + reach; rr++) {
          if (panel.grid[cc * nr + rr] !== g) return false;
        }
      }
      return true;
    };
    // Centre the vertical seed rows symmetrically about the middle of the pane
    const rSpan = (r1 - reach) - (r0 + reach);
    let rStart = rSpan >= 0 ? (r0 + reach + Math.floor((rSpan % rowStep) / 2)) : (r0 + reach);
    if (pinziSeeds && (rStart & 1) === 1) rStart += 1;
    for (let r = rStart; r <= r1 - reach; r += rowStep) {
      let start = c0 + reach + ((row % 2 === 1) ? half : 0);
      if (axis === Math.floor(axis)) {
        const a = axis + ((row % 2 === 1) ? half : 0);
        start = c0 + reach + ((((a - (c0 + reach)) % sp) + sp) % sp);
      }
      for (let c = start; c <= c1 - reach; c += sp) {
        // with left-right symmetry a seed needs room on both sides of the axis
        const free = roomForSeed(c, r) && (!opts.symmetryLR || roomForSeed(nc - 1 - c, r));
        if (free) pts.push([c, r, row % Math.max(1, nSeedCols)]);
      }
      row++;
    }
    const pinzi = panel.lattice === 'pinzi';
    for (const [c, r, kk] of pts) {
      const col = cols.seedThreads ? cols.seedThreads[kk % cols.seedThreads.length] : pickFig(kk);
      const d = (r % 2 === 1) ? 1 : -1;
      const cells = pinzi
        ? [[c, r], [c - 1, r], [c + 1, r], [c, r - 1], [c + d, r - 1], [c, r + 1], [c + d, r + 1]]
        : [[c, r], [c - 1, r], [c + 1, r], [c, r - 1], [c, r + 1]];
      for (const [cc, rr] of cells) if (cc >= 0 && cc < nc && rr >= 0 && rr < nr) panel.grid[cc * nr + rr] = col;
    }
  }

  // \li@selvedgestripes (selvedge=stripes, librocade's default): five stitches of ground at
  // each edge, with two warp stripes: a solid one (column 1) and one whose ends alternate
  // two colours pick by pick (column 3)
  function selvedgeStripes() {
    if (!xs) return;
    const off = randInt(0, 3);
    const cA = pick(off), cB = pick(off + 1), cC = pick(off + 2);
    for (let c = 0; c < Math.min(xs, nc); c++) {
      for (const cc of (c === nc - 1 - c ? [c] : [c, nc - 1 - c])) {
        for (let r = 0; r < nr; r++) {
          panel.grid[cc * nr + r] = cols.ground;
          panel.gground[cc * nr + r] = cols.ground;
        }
        if (c === 1) {
          panel.warpCol[cc] = cA;
          for (let r = 0; r < nr; r++) panel.warpDyed[cc * nr + r] = cA;
        } else if (c === 3) {
          panel.warpCol[cc] = cB;
          for (let r = 0; r < nr; r++) panel.warpDyed[cc * nr + r] = (r % 2 === 0) ? cB : cC;
        }
      }
    }
  }

  // ---------------- belt (\li@belt@draw, \li@beltcolumn) ----------------
  function composeBelt() {
    const figx = panel.lattice === 'pinzi' ? 2 : 1;
    const stcCm = opts.stcCm;
    const seq = (opts.figures && opts.figures.length) ? opts.figures : ['deer'];
    // the belt is one ground
    for (let i = 0; i < nc * nr; i++) { panel.grid[i] = cols.centre; panel.gground[i] = cols.centre; }
    const bw = nc - 2 * xs;
    const scale = opts.figureScale || 1;
    const u = Math.max(1, Math.round(scale * (bw - 2) * figx / 15.4));
    const sepStyle = opts.beltSeparator || 'triple';
    const bsrows = { triple: 12, dashes: 3, zigzag: 6, dots: 3, none: 0 }[sepStyle];
    const bend = opts.chainRows !== 'none' ? 8 : 2;
    const blo = bend;
    const bhi = nr - bend;
    if (opts.drawPane) {
      opts.drawPane(blo, bhi - 1);
      if (opts.chainRows !== 'none') {
        const off = randInt(0, 3);
        chainRow(3.5, off);
        chainRow(nr - 3.5, off);
      }
      selvedgeStripes();
      return {
        layout: 'belt', unit: u, nFigures: 0, figureRows: [], pitch: 0,
        cells: [], cellWidth: bw, paneLo: blo, paneHi: bhi - 1, edgeRows: 0
      };
    }
    const bslot = 15.4 * u + (bsrows + 2);
    const nFigures = Math.max(1, Math.floor((bhi - blo + (bsrows + 2)) / bslot));
    const pitch = (bhi - blo) / nFigures;
    const cx = nc / 2;
    const offset = randInt(0, 9);
    const region = { nc, nr, lattice: panel.lattice, put(c, r, prim) { panel.grid[c * nr + r] = prim.col; } };
    const w = Math.max(1, Math.round(0.6 * u));
    const rows = [];
    for (let i = 0; i < nFigures; i++) {
      const name = seq[i % seq.length];
      const colourOf = (role) => (role < 0 ? cols.centre : pickFig(offset + 2 * i + role));
      const cy = blo + (i + 0.5) * pitch;
      rows.push(cy);
      if (hasFigure(name)) weaveFigure(region, figurePrims(name, panel.lattice, u, w, cx, cy, 1, colourOf, stcCm));
    }
    const sepCol = pickFig(offset + 3);
    const sepColB = pickFig(offset + 4);
    if (nFigures > 1 && sepStyle !== 'none') {
      // \li@beltseparator, clipped between the selvedges (a stitch inside them)
      // (librocade clips the separator a stitch inside the selvedges, but its loom
      // weaves whole paths; the selvedges, woven last, cover the ends)
      for (let i = 1; i < nFigures; i++) {
        const y = blo + i * pitch;
        const zig = (yy, col) => {
          const zdx = 4 / figx;
          const zn = Math.ceil(nc / zdx);
          const pts = [[0, yy - 2]];
          for (let j = 1; j <= zn; j++) pts.push([j * zdx, yy + (2 * (j % 2) - 1) * 2]);
          P.line(pts, col);
        };
        if (sepStyle === 'triple') { stitchRow(y - 5, sepCol, 1, 1, 0); zig(y, sepColB); stitchRow(y + 5, sepCol, 1, 1, 0); }
        else if (sepStyle === 'dashes') stitchRow(y, sepCol, 1, 1, 0);
        else if (sepStyle === 'zigzag') zig(y, sepColB);
        else if (sepStyle === 'dots') for (const dx of [-1, 0, 1]) P.onestitch(nc / 2 + dx * 3, y, sepCol);
      }
    }
    if (opts.chainRows !== 'none') {
      const off = randInt(0, 3);
      chainRow(3.5, off);
      chainRow(nr - 3.5, off);
    }
    selvedgeStripes();
    return {
      layout: 'belt', unit: u, nFigures, figureRows: rows, pitch,
      cells: rows.map((y, i) => ({ x: cx, y, name: seq[i % seq.length] })), cellWidth: bw, paneLo: blo, paneHi: bhi - 1, edgeRows: 0
    };
  }
}

/** librocade's five bands, woven by composeLatexLayout. */
const LIBROCADE_BANDS = ['wave', 'lattice', 'road', 'mountain', 'frogs'];

module.exports = {
  LIBROCADE_BANDS,
  exactStitchCm,
  librocadeUnit,
  figureUnit,
  GRID_PER_CM,
  CLOTHS,
  GRIDS,
  clothStitches,
  composeLatexLayout,
  figurePrims,
  weaveFigure,
  hasFigure,
  layoutSide,
  resolveLayoutBudget,
  gray
};
