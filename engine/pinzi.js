// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/pinzi.js — Pinzi (品字格 / 品字斜格) Backstrap Loom Engine (librocade v3.5/v3.6 parity).
// Implements:
//   * Square blueprint -> Pinzi staggered brick mapping (1-2-1 品 centered symmetry)
//   * Full multi-band Li brocade panel composition & LaTeX 3.6 layout engine
//   * Independent Pinzi brick floats (brick-aspect=2.0 / 1.55), Square horizontal bound floats,
//     and vertical Warp-Jacquard floats (float-direction=vertical)
//   * Row-folded top-bottom & left-right symmetric binding points for pattern-rod reuse
//   * Pinzi-aware symmetry checker (\lisymmetry), loom screening (bookletlimits),
//     doubly-periodic topological cohesion checker (\litopology), and weaving booklet generator
//   * Compact WIF 1.1 export, pill-grain matte SVG export, rotated counted charts,
//     librocade-recipe v1 JSON, and \DeclareLiChartFigure LaTeX snippets

const {
  PALETTES, mod, hash, makeRng, hexToRgb, rgbToHex, mixScalar, scaleRgb, selectFigureThreads, getPaletteBrushHexes, applyYarnSlotOrder
} = require('./palettes');
const { getFigure } = require('./motifs');
const {
  composeLatexLayout, LIBROCADE_BANDS, clothStitches, exactStitchCm, resolveLayoutBudget, layoutSide,
  librocadeUnit, figureUnit
} = require('./composer');
const { ATTRIBUTION_EN, SEAL_NAME, SEAL_ASPECT, sealSvg } = require('./seal');

/**
 * Row horizontal offset in stitch units: 0 on square grid, +0.5 on odd rows of Pinzi.
 */
function rowOffset(lattice, r) {
  return lattice === 'pinzi' ? 0.5 * (r & 1) : 0;
}

/**
 * Place a square blueprint motif onto a panel grid at centre (cx, cy).
 * Under `lattice === 'pinzi'` the drawing sits on the even-row bricks and each brick of
 * the offset rows takes the colour of any cell beneath it (the 1-2-1 rule of librocade),
 * so stems become 1-2-1 (品) bricks and every shape stays centred instead of leaning.
 */
function stampMotif(grid, nc, nr, motif, cx, cy, slotMap, opts = {}) {
  const { w, h, rows } = motif;
  const lattice = opts.lattice || 'pinzi';
  const flipX = !!opts.flipX;
  const skewTest = !!opts.skewTest;
  const halfH = Math.floor(h / 2);

  // For nativePinzi motifs, snap rBase to an even row so motif parity matches cloth parity 1:1
  let rBase = Math.floor(cy) - halfH;
  if (motif.nativePinzi && (rBase & 1) === 1) rBase -= 1;

  for (let mr = 0; mr < h; mr++) {
    const r = rBase + mr;
    if (r < 0 || r >= nr) continue;
    const srcRow = rows[mr];

    if (motif.nativePinzi && lattice === 'pinzi' && !skewTest) {
      const cStart = Math.floor(cx) - Math.floor(w / 2);
      const maxC = (mr & 1) === 1 ? (w - 1) : w;
      for (let mc = 0; mc < maxC; mc++) {
        const srcC = flipX ? (maxC - 1 - mc) : mc;
        const s = srcRow[srcC];
        if (s > 0) {
          const c = cStart + mc;
          if (c >= 0 && c < nc) grid[c * nr + r] = slotMap[(s - 1) % slotMap.length];
        }
      }
      continue;
    }

    if (lattice !== 'pinzi' || skewTest) {
      const cStart = Math.floor(cx) - Math.floor(w / 2);
      if (motif.nativePinzi && !skewTest && (mr & 1) === 1) {
        const midSq = (w - 1) / 2;
        for (let mc = 0; mc < w; mc++) {
          const m = flipX ? (w - 1 - mc) : mc;
          const vL = (m > 0) ? srcRow[m - 1] : 0;
          const vR = (m < w - 1) ? srcRow[m] : 0;
          let s = 0;
          if (vL > 0 && vR > 0) {
            s = Math.min(vL, vR);
          } else if (vR > 0 && m < midSq && (m === 0 || srcRow[m - 1] === 0) && (m + 1 >= w - 1 || srcRow[m + 1] === 0)) {
            s = vR;
          } else if (vL > 0 && m > midSq && (m - 1 === 0 || srcRow[m - 2] === 0) && (m >= w - 1 || srcRow[m] === 0)) {
            s = vL;
          }
          if (s > 0) {
            const c = cStart + mc;
            if (c >= 0 && c < nc) grid[c * nr + r] = slotMap[(s - 1) % slotMap.length];
          }
        }
      } else {
        for (let mc = 0; mc < w; mc++) {
          const s = srcRow[flipX ? (w - 1 - mc) : mc];
          if (s > 0) {
            const c = cStart + mc;
            if (c >= 0 && c < nc) grid[c * nr + r] = slotMap[(s - 1) % slotMap.length];
          }
        }
      }
    } else {
      const off = (r & 1) === 1 ? 0.5 : 0;
      const x0 = Math.floor(cx) - Math.floor(w / 2);
      const cA = Math.floor(x0 - off);
      const cB = Math.ceil(x0 + w - off) - 1;
      for (let c = Math.max(0, cA); c <= Math.min(nc - 1, cB); c++) {
        const bl = c + off;
        const m0 = Math.max(0, Math.floor(bl - x0 + 1e-9));
        const m1 = Math.min(w - 1, Math.ceil(bl + 1 - x0 - 1e-9) - 1);
        let s = 0;
        for (let m = m0; m <= m1; m++) {
          const v = srcRow[flipX ? (w - 1 - m) : m];
          if (v > 0 && (s === 0 || v < s)) s = v;
        }
        if (s > 0) grid[c * nr + r] = slotMap[(s - 1) % slotMap.length];
      }
    }
  }
}

/**
 * Symmetry-preserving motif resampler for variable thread gauges / resolutions.
 */
function resampleMotif(motif, factor) {
  if (!factor || Math.abs(factor - 1.0) < 0.06) return motif;
  let w = Math.max(9, Math.round(motif.w * factor));
  if ((w & 1) === 0) w += (factor >= 1 ? 1 : -1);
  const h = Math.max(9, Math.round(motif.h * factor));

  const symRound = (v) => (v >= 0 ? Math.floor(v + 0.5) : -Math.floor(-v + 0.5));

  if (motif.nativePinzi) {
    const rows = Array.from({ length: h }, () => new Uint8Array(w));
    const srcMidX = motif.w / 2;
    const dstMidX = w / 2;
    const scaleX = w / motif.w;
    for (let r = 0; r < h; r++) {
      const sr = Math.min(motif.h - 1, Math.floor(((r + 0.5) / h) * motif.h));
      const soff = 0.5 * (sr & 1);
      const doff = 0.5 * (r & 1);
      const maxC = (r & 1) === 1 ? (w - 1) : w;
      const smax = (sr & 1) === 1 ? (motif.w - 1) : motif.w;
      const srcCenterIdx = (smax - 1) / 2;
      for (let c = 0; c < maxC; c++) {
        const dx = (c + 0.5 + doff) - dstMidX;
        const srcX = srcMidX + dx / scaleX;
        const scSym = (dx < 0)
          ? Math.max(0, Math.min(smax - 1, Math.floor(srcX - soff + 1e-9)))
          : (dx > 0
            ? Math.max(0, Math.min(smax - 1, (smax - 1) - Math.floor((motif.w - srcX) - soff + 1e-9)))
            : Math.floor(srcCenterIdx));
        rows[r][c] = motif.rows[sr][scSym];
      }
    }
    return { w, h, rows, nativePinzi: true };
  }

  const rows = [];
  const halfNew = (w - 1) / 2;
  const halfOld = (motif.w - 1) / 2;
  for (let r = 0; r < h; r++) {
    const sr = Math.min(motif.h - 1, Math.floor(((r + 0.5) / h) * motif.h));
    const srcRow = motif.rows[sr];
    const row = new Uint8Array(w);
    for (let c = 0; c < w; c++) {
      const dx = (c - halfNew) / factor;
      const sc = Math.max(0, Math.min(motif.w - 1, Math.round(halfOld + symRound(dx))));
      row[c] = srcRow[sc];
    }
    rows.push(row);
  }
  return { w, h, rows };
}

/**
 * Wrap a continuous value into [-p/2, +p/2), preserving exact mirror symmetry.
 */
function wrapSym(val, p) {
  const m = ((val % p) + p) % p;
  return m >= p * 0.5 ? m - p : m;
}

/**
 * Draw one decorative side band (full 15 rows tall by default, half=7, matching LaTeX's
 * 16-row band slot) aligned cleanly to the active lattice (Pinzi 1-2-1 or Square).
 * Pass half=4 only for narrow 9-row strip previews.
 */
function drawBand(grid, nc, nr, bandId, yMid, colStart, colEnd, threadSlots, offset, mirrorLR, lattice = 'pinzi', half = 7) {
  if (bandId === 'wave') bandId = 'zigzag';
  const pinzi = lattice === 'pinzi';
  const yCenter = pinzi ? (yMid & ~1) : yMid;
  const pick = (k) => threadSlots[mod(offset + k, threadSlots.length)];
  const put = (c, r, ci) => {
    if (c >= colStart && c < colEnd && r >= 0 && r < nr) grid[c * nr + r] = ci;
  };
  const cAxis = Math.floor((colStart + colEnd) / 2);
  const full = half >= 6;

  for (let dr = -half; dr <= half; dr++) {
    const r = yCenter + dr;
    const ay = Math.abs(dr);
    const xOff = pinzi ? 0.5 * (r & 1) : 0;
    for (let c = colStart; c < colEnd; c++) {
      const xReal = c + xOff;
      const rx = mirrorLR ? Math.abs(xReal - cAxis) : (xReal - colStart);
      if (bandId === 'crosses') {
        const p = full ? (pinzi ? 10 : 16) : (pinzi ? 6 : 10);
        const u = wrapSym(rx, p);
        const au = Math.abs(u);
        const d = pinzi ? (Math.round(2 * au) + ay) : (au + ay);
        const tileIdx = Math.floor((rx + p * 0.5) / p);
        if (full) {
          const uBay = Math.abs(wrapSym(rx + p * 0.5, p));
          const dBay = pinzi ? (Math.round(2 * uBay) + ay) : (uBay + ay);
          if (ay === 7 && au <= (pinzi ? 3 : 5)) put(c, r, pick(0));
          else if ((ay === 6 || ay === 7) && uBay <= (pinzi ? 1 : 2)) put(c, r, pick(3));
          else if (d === (pinzi ? 10 : 11) && ay <= 6) put(c, r, pick(0));
          else if (ay <= 4 && (pinzi ? Math.abs(Math.round(2 * au) - ay) <= 1 : Math.abs(au - ay) <= 1)) {
            put(c, r, d <= 1 ? pick(3) : pick(1 + (tileIdx & 1)));
          } else if (dBay <= 2) {
            put(c, r, dBay === 0 ? pick(3) : pick(2));
          }
        } else {
          if (ay === 4 && au <= (pinzi ? 2 : 3)) put(c, r, pick(0));
          else if (d === (pinzi ? 6 : 7) && ay <= 3) put(c, r, pick(0));
          else if (ay <= 2 && (pinzi ? Math.round(2 * au) === ay : au === ay)) put(c, r, pick(1 + (tileIdx & 1)));
        }
      } else if (bandId === 'lattice') {
        const p = full ? (pinzi ? 10 : 16) : (pinzi ? 6 : 10);
        const u = wrapSym(rx, p);
        const d = pinzi ? (Math.round(2 * Math.abs(u)) + ay) : (Math.abs(u) + ay);
        const u2 = wrapSym(rx + p * 0.5, p);
        const d2 = pinzi ? (Math.round(2 * Math.abs(u2)) + (half - ay)) : (Math.abs(u2) + (half - ay));
        const tileIdx = Math.floor((rx + p * 0.5) / p);
        const rOut = full ? (pinzi ? 6 : 7) : 4;
        if (d === rOut || (full && d === rOut - 1)) put(c, r, pick(0));
        else if (d <= (full ? 3 : 2)) put(c, r, d === 0 ? pick(2) : pick(1 + (tileIdx & 1)));
        else if (d2 <= (full ? 3 : 2)) put(c, r, pick(3));
      } else if (bandId === 'road') {
        const cx = Math.floor(rx);
        if (dr === -half) put(c, r, pick(0));
        else {
          const p = full ? 14 : 10;
          const u = mod(cx, p);
          const col = pick(1 + (Math.floor(cx / p) & 1));
          const inSpiral = full
            ? ((u === 1 && dr >= -6 && dr <= 7) ||
               (dr === 7 && u >= 1 && u <= 12) ||
               (u === 12 && dr >= -5 && dr <= 7) ||
               (dr === -5 && u >= 3 && u <= 12) ||
               (u === 3 && dr >= -5 && dr <= 5) ||
               (dr === 5 && u >= 3 && u <= 10) ||
               (u === 10 && dr >= -3 && dr <= 5) ||
               (dr === -3 && u >= 5 && u <= 10) ||
               (u === 5 && dr >= -3 && dr <= 3) ||
               (dr === 3 && u >= 5 && u <= 8) ||
               (u === 8 && dr >= -1 && dr <= 3) ||
               (dr === -1 && u >= 7 && u <= 8))
            : ((u === 1 && dr >= -3 && dr <= 4) ||
               (dr === 4 && u >= 1 && u <= 8) ||
               (u === 8 && dr >= -2 && dr <= 4) ||
               (dr === -2 && u >= 3 && u <= 8) ||
               (u === 3 && dr >= -2 && dr <= 2) ||
               (dr === 2 && u >= 3 && u <= 6) ||
               (u === 6 && dr >= 0 && dr <= 2) ||
               (dr === 0 && u >= 5 && u <= 6));
          if (inSpiral) put(c, r, col);
        }
      } else if (bandId === 'zigzag') {
        const p = full ? (pinzi ? 10 : 14) : (pinzi ? 6 : 8);
        const u = Math.abs(wrapSym(rx, p));
        const tri = full
          ? (pinzi ? (Math.round(2 * u) - 5) : (Math.round(u) - 3))
          : (pinzi ? (Math.round(2 * u) - 3) : (u - 2));
        const wave = dr - tri;
        if (full) {
          const uBay = Math.abs(wrapSym(rx + p * 0.5, p));
          if (wave === 3 || wave === 4) put(c, r, pick(0));
          else if (wave === 0 || wave === 1) put(c, r, pick(1));
          else if (wave === -3 || wave === -2) put(c, r, pick(2));
          else if (ay >= 5 && (u < 1.1 || uBay < 1.1)) put(c, r, pick(3));
        } else {
          if (wave === 2 || (pinzi && wave === 3)) put(c, r, pick(0));
          else if (wave === 0 || (pinzi && wave === 1)) put(c, r, pick(1));
          else if (wave === -2 || (pinzi && wave === -1)) put(c, r, pick(2));
          else if (ay === 4 && u < 0.01) put(c, r, pick(3));
        }
      } else if (bandId === 'mountain') {
        const p = full ? (pinzi ? 10 : 16) : (pinzi ? 8 : 12);
        const u1 = Math.abs(wrapSym(rx, p));
        const h1 = half - (pinzi ? Math.round(2 * u1) : u1);
        if (dr === h1 && dr >= -half) put(c, r, pick(0));
        else if (dr === h1 - 2 && dr >= -half) put(c, r, pick(1));
        else if (dr <= h1 - 4 && dr >= -half) put(c, r, pick(2));
        const u2 = Math.abs(wrapSym(rx + p * 0.5, p));
        const h2 = -half + (pinzi ? Math.round(2 * u2) : u2);
        if (dr === h2 && dr <= half) put(c, r, pick(0));
        else if (dr === h2 + 2 && dr <= half) put(c, r, pick(1));
        else if (dr >= h2 + 4 && dr <= half) put(c, r, pick(3));
      } else if (bandId === 'chevrons') {
        const p = full ? (pinzi ? 8 : 14) : (pinzi ? 6 : 10);
        const u = Math.abs(wrapSym(rx, p));
        const step = pinzi ? Math.round(2 * u) : u;
        if (full) {
          for (let k = 0; k < 3; k++) {
            const base = (4 * k - 6) + (3 - Math.min(6, step));
            if (dr === base || dr === base + 1) put(c, r, pick(k));
          }
          if (ay === 7 && (Math.round(rx) & 1) === 0) put(c, r, pick(3));
        } else {
          for (let k = 0; k < 3; k++) {
            if (dr === (3 * k - 4) + (2 - Math.min(4, step))) put(c, r, pick(k));
          }
        }
      } else if (bandId === 'flowers') {
        const p = full ? (pinzi ? 8 : 12) : (pinzi ? 6 : 8);
        const u = Math.abs(wrapSym(rx, p));
        const tileIdx = Math.floor((rx + p * 0.5) / p);
        const d = pinzi ? (Math.round(2 * u) + ay) : (u + ay);
        if (full) {
          const uBay = Math.abs(wrapSym(rx + p * 0.5, p));
          if (ay === 7 && (Math.round(rx) & 1) === 0) put(c, r, pick(2));
          else if (ay === 6 && uBay < 0.8) put(c, r, pick(3));
          else if (d === 0) put(c, r, pick(2));
          else if (d === 2 || d === 4 || (ay <= 1 && u <= (pinzi ? 2 : 3)) || (u <= 0.6 && ay <= 4)) {
            if (d <= 5) put(c, r, pick(tileIdx & 1));
          } else if (ay === 0 && uBay <= (pinzi ? 0.6 : 1)) {
            put(c, r, pick(3));
          }
        } else {
          if (ay === 4 && (Math.round(rx) & 1) === 0) put(c, r, pick(2));
          else if (d === 0) put(c, r, pick(2));
          else if (d === 2 || (ay === 0 && u <= 2) || (u <= 0.5 && ay <= 2)) {
            put(c, r, pick(tileIdx & 1));
          }
        }
      } else {
        const p = full ? (pinzi ? 10 : 14) : (pinzi ? 6 : 8);
        const u = Math.abs(wrapSym(rx, p));
        const d = pinzi ? (Math.round(2 * u) + ay) : (u + ay);
        const tileIdx = Math.floor((rx + p * 0.5) / p);
        if (full) {
          const uBay = Math.abs(wrapSym(rx + p * 0.5, p));
          const dBay = pinzi ? (Math.round(2 * uBay) + (7 - ay)) : (uBay + (7 - ay));
          if (ay === 7 && (Math.round(rx) & 1) === 0) put(c, r, pick(2));
          else if (d === 6 || d === 5) put(c, r, pick(tileIdx & 1));
          else if (d === 2 || d === 3) put(c, r, pick(3));
          else if (d === 0) put(c, r, pick(2));
          else if (dBay <= 3 && ay >= 4) put(c, r, pick((tileIdx + 1) & 1));
        } else {
          if (d === (pinzi ? 4 : 3)) put(c, r, pick(tileIdx & 1));
          else if (d <= (pinzi ? 2 : 1)) put(c, r, d === 0 ? pick(2) : pick(3));
          else if (ay === 4 && (Math.round(rx) & 1) === 0) put(c, r, pick(2));
        }
      }
    }
  }
}

function drawBraidBorder(grid, nc, nr, r0, colStart, colEnd, cA, cB) {
  for (let dr = 0; dr < 2; dr++) {
    const r = r0 + dr;
    if (r < 0 || r >= nr) continue;
    for (let c = colStart; c < colEnd; c++) {
      const m = mod(c + dr, 2);
      grid[c * nr + r] = m === 0 ? cA : cB;
    }
  }
}

function drawBeadRow(grid, nc, nr, r, cLo, cHi, cA, cB, period = 2) {
  if (r < 0 || r >= nr) return;
  for (let c = cLo; c < cHi; c++) {
    if (mod(c - cLo, period) === 0) grid[c * nr + r] = cA;
    else if (cB > 0) grid[c * nr + r] = cB;
  }
}

function drawSolidRow(grid, nc, nr, r, cLo, cHi, ci) {
  if (r < 0 || r >= nr) return;
  for (let c = cLo; c < cHi; c++) grid[c * nr + r] = ci;
}

function applyMultiStripeSelvedge(warpCol, warpDyed, nc, nr, selSlots, widthCols) {
  const sw = Math.min(widthCols, selSlots.length);
  for (let k = 0; k < sw; k++) {
    const ci = selSlots[k];
    const cL = k;
    const cR = nc - 1 - k;
    warpCol[cL] = ci;
    warpCol[cR] = ci;
    for (let r = 0; r < nr; r++) {
      warpDyed[cL * nr + r] = ci;
      warpDyed[cR * nr + r] = ci;
    }
  }
  return sw + 1;
}

function drawOpenDiamondBand(grid, nc, nr, rMid, halfH, cLo, cHi, cMain, cDot, lattice = 'pinzi') {
  const pinzi = lattice === 'pinzi';
  const rCenter = pinzi ? (rMid & ~1) : rMid;
  const hh = pinzi ? Math.max(4, halfH & ~1) : Math.max(4, halfH);
  const period = pinzi ? Math.max(6, hh + 2) : Math.max(8, hh * 2);
  const cAxis = Math.floor((cLo + cHi) / 2);

  for (let dr = -hh; dr <= hh; dr++) {
    const r = rCenter + dr;
    if (r < 0 || r >= nr) continue;
    const ay = Math.abs(dr);
    const xOff = pinzi ? 0.5 * (r & 1) : 0;
    for (let c = cLo; c < cHi; c++) {
      const u = Math.abs(wrapSym((c + xOff) - cAxis, period));
      if (pinzi) {
        const d = Math.round(2 * u) + ay;
        if (d === hh || d === hh - 2) grid[c * nr + r] = cMain;
        else if (d === 0) grid[c * nr + r] = cDot;
        else if (d === 2 && hh >= 8) grid[c * nr + r] = cMain;
      } else {
        const hp = Math.floor(period / 2);
        const d = Math.round(u) + ay;
        if (d === hp || d === hp - 1) grid[c * nr + r] = cMain;
        else if (d === 0 || (ay === 0 && Math.round(u) === hp)) grid[c * nr + r] = cDot;
        else if (d === 2 && hh >= 6) grid[c * nr + r] = cMain;
      }
    }
  }
}

function drawSerratedZigzagBand(grid, nc, nr, rMid, halfH, cLo, cHi, cA, cB, cC, lattice = 'pinzi') {
  const pinzi = lattice === 'pinzi';
  const rCenter = pinzi ? (rMid & ~1) : rMid;
  const hh = Math.max(3, halfH);
  const period = pinzi ? Math.max(6, (hh & ~1) + 2) : Math.max(8, hh * 2);
  const hp = period * 0.5;
  const cAxis = Math.floor((cLo + cHi) / 2);
  for (let dr = -hh; dr <= hh; dr++) {
    const r = rCenter + dr;
    if (r < 0 || r >= nr) continue;
    const xOff = pinzi ? 0.5 * (r & 1) : 0;
    for (let c = cLo; c < cHi; c++) {
      const u = Math.abs(wrapSym((c + xOff) - cAxis, period));
      const tri = pinzi ? (Math.round(2 * u) - Math.round(hp)) : (Math.round(u) - Math.floor(hp / 2));
      const wave = dr - tri;
      if (wave === 0 || wave === 1) grid[c * nr + r] = cA;
      else if (wave === 2 || wave === -1) grid[c * nr + r] = cB;
      else if (wave === -2 || wave === 3) grid[c * nr + r] = cC;
    }
  }
}

function drawKeyFretBand(grid, nc, nr, rMid, halfH, cLo, cHi, cLine, cFill) {
  const h = halfH * 2 + 1;
  const p = Math.max(8, h + 1);
  for (let dr = -halfH; dr <= halfH; dr++) {
    const r = rMid + dr;
    if (r < 0 || r >= nr) continue;
    const y = dr + halfH;
    for (let c = cLo; c < cHi; c++) {
      const x = mod(c - cLo, p);
      const top = y === h - 1 && x < p - 1;
      const bot = y === 0 && x > 0;
      const leftWall = x === 0 && y > 0;
      const innerRight = x === p - 2 && y >= 2 && y < h - 1;
      const innerBar = y === Math.floor(h / 2) && x >= 2 && x <= p - 2;
      const innerHook = x === 2 && y >= 2 && y <= Math.floor(h / 2);
      if (top || bot || leftWall || innerRight || innerBar || innerHook) {
        grid[c * nr + r] = cLine;
      } else if (cFill > 0 && y > 0 && y < h - 1 && x > 0 && x < p - 1) {
        if (((x + y) & 1) === 0 && (y === 1 || y === h - 2)) grid[c * nr + r] = cFill;
      }
    }
  }
}

function drawMiniFigureBand(grid, nc, nr, rMid, cLo, cHi, colorList) {
  const period = 9;
  const glyph = [
    '..1.1..',
    '.11111.',
    '..111..',
    '1.111.1',
    '.11111.',
    '..111..',
    '.1.1.1.',
    '1..1..1',
    '.11.11.'
  ];
  const gh = glyph.length;
  const gw = glyph[0].length;
  const rBase = rMid - Math.floor(gh / 2);
  let idx = 0;
  for (let x0 = cLo + 1; x0 + gw < cHi; x0 += period, idx++) {
    const ci = colorList[idx % colorList.length];
    for (let mr = 0; mr < gh; mr++) {
      const r = rBase + mr;
      if (r < 0 || r >= nr) continue;
      const rowStr = glyph[gh - 1 - mr];
      for (let mc = 0; mc < gw; mc++) {
        if (rowStr[mc] === '1') grid[(x0 + mc) * nr + r] = ci;
      }
    }
  }
}

function drawMountainWaveRegister(grid, nc, nr, rLo, rHi, cLo, cHi, cCream, cRed, cOchre, cGreen) {
  const h = rHi - rLo;
  const w = cHi - cLo;
  const waveW = Math.min(20, Math.floor(w * 0.17));
  const cMid = Math.floor((cLo + cHi) / 2);

  for (let r = rLo; r <= rHi; r++) {
    const ph = Math.abs(mod(r - rLo, 10) - 5) - 2;
    for (let k = 0; k < 4; k++) {
      const col = k === 0 ? cCream : (k === 1 ? cOchre : (k === 2 ? cRed : cCream));
      const xL = cLo + 2 + k * 4 + ph;
      const xR = cHi - 3 - k * 4 - ph;
      if (xL >= cLo && xL < cLo + waveW) {
        grid[xL * nr + r] = col;
        if (xL + 1 < cLo + waveW) grid[(xL + 1) * nr + r] = col;
      }
      if (xR > cHi - waveW && xR < cHi) {
        grid[xR * nr + r] = col;
        if (xR - 1 > cHi - waveW) grid[(xR - 1) * nr + r] = col;
      }
    }
  }

  const mLo = cLo + waveW + 2;
  const mHi = cHi - waveW - 2;
  const halfSpan = Math.floor((mHi - mLo) / 2);
  for (let r = rLo; r <= rHi; r++) {
    const t = (r - rLo) / Math.max(1, h);
    const roofHalf = Math.round(halfSpan * (1.0 - t * 0.58));
    for (let c = mLo; c <= mHi; c++) {
      const dx = Math.abs(c - cMid);
      if (dx <= roofHalf) {
        if (dx >= roofHalf - 2 || r >= rHi - 1) {
          grid[c * nr + r] = cRed;
        } else if (dx <= 3 + Math.round((1 - t) * 5) && dx >= Math.max(0, Math.round((1 - t) * 5) - 2)) {
          grid[c * nr + r] = cRed;
        } else if (t > 0.35) {
          const rib = mod(dx + (r - rLo), 6);
          grid[c * nr + r] = rib <= 2 ? cCream : cOchre;
        } else {
          const arch = Math.abs(mod(dx, 14) - 7) + (r - rLo);
          grid[c * nr + r] = arch <= 9 ? cRed : cCream;
        }
      } else if (cGreen > 0 && r > rLo + 2) {
        const sx = Math.abs(c - (c < cMid ? mLo + 4 : mHi - 4));
        const sy = Math.abs(r - (rHi - 5));
        if ((sx === 0 && sy <= 2) || (sy === 0 && sx <= 2)) grid[c * nr + r] = cCream;
      }
    }
  }
}

function composeHeritageDiamond(grid, nc, nr, cLo, cHi, rLo, rHi, figSlots, bandSlots, lattice = 'pinzi') {
  const pinzi = lattice === 'pinzi';
  const cOchre = figSlots[0];
  const cRose = figSlots[1 % figSlots.length];
  const cSand = figSlots[2 % figSlots.length];
  const sideW = 14;
  const fLo = cLo + sideW + 1;
  const fHi = cHi - sideW - 1;

  const drawSideBorder = (xStart) => {
    const cx = xStart + Math.floor(sideW / 2);
    const period = 12;
    const rBase = pinzi ? (rLo & ~1) : rLo;
    for (let r = rLo; r <= rHi; r++) {
      grid[xStart * nr + r] = cOchre;
      grid[(xStart + sideW - 1) * nr + r] = cOchre;
      const cellIdx = Math.floor((r - rBase) / period);
      const ly = wrapSym(r - rBase - period * 0.5, period);
      const starCol = (cellIdx & 1) === 0 ? cRose : cOchre;
      const eyeCol = (cellIdx & 1) === 0 ? cOchre : cRose;
      const xOff = pinzi ? 0.5 * (r & 1) : 0;
      for (let x = xStart + 1; x < xStart + sideW - 1; x++) {
        const ax = Math.abs((x + xOff) - cx);
        const ay = Math.abs(ly);
        const d1 = pinzi ? (Math.round(2 * ax) + ay) : (Math.round(ax) + ay);
        if (pinzi) {
          if (d1 === 6) grid[x * nr + r] = cOchre;
          else if (d1 === 0) grid[x * nr + r] = eyeCol;
          else if (d1 <= 4 && (d1 === 2 || ax <= 0.5 || ay === 0)) grid[x * nr + r] = starCol;
        } else {
          if (d1 === 5) grid[x * nr + r] = cOchre;
          else if (d1 <= 1) grid[x * nr + r] = eyeCol;
          else if (d1 <= 4 && (ax === 0 || ay === 0 || ax === ay)) grid[x * nr + r] = starCol;
        }
      }
    }
  };
  drawSideBorder(cLo);
  drawSideBorder(cHi - sideW);

  const pX = pinzi ? 32 : 64;
  const pY = 64;
  const cMid = Math.floor((fLo + fHi) / 2);
  const rMid = pinzi ? (Math.floor((rLo + rHi) / 2) & ~1) : Math.floor((rLo + rHi) / 2);

  for (let r = rLo; r <= rHi; r++) {
    const y = r - rMid;
    const xOff = pinzi ? 0.5 * (r & 1) : 0;
    for (let c = fLo; c < fHi; c++) {
      const x = (c + xOff) - cMid;
      const u1 = wrapSym(x, pX);
      const v1 = wrapSym(y, pY);
      const d1 = pinzi ? (Math.round(2 * Math.abs(u1)) + Math.abs(v1)) : (Math.abs(Math.round(u1)) + Math.abs(v1));

      const u2 = wrapSym(x + pX * 0.5, pX);
      const v2 = wrapSym(y + pY * 0.5, pY);
      const d2 = pinzi ? (Math.round(2 * Math.abs(u2)) + Math.abs(v2)) : (Math.abs(Math.round(u2)) + Math.abs(v2));

      const use1 = d1 <= d2;
      const u = use1 ? u1 : u2;
      const v = use1 ? v1 : v2;
      const d = use1 ? d1 : d2;
      const ax = Math.abs(u);
      const ay = Math.abs(v);

      if (pinzi) {
        if (d === 32 || d === 30) {
          grid[c * nr + r] = cOchre;
        } else if (d === 26 || d === 24 || d === 22) {
          grid[c * nr + r] = (d === 24) ? cSand : cOchre;
        } else if (d === 18) {
          grid[c * nr + r] = cOchre;
        } else if (d === 16) {
          if (mod(Math.round(2 * ax) + ay, 4) === 0) grid[c * nr + r] = cSand;
        } else if (d === 12) {
          grid[c * nr + r] = cOchre;
        } else if (d < 12) {
          if (use1) {
            if (d === 8) grid[c * nr + r] = cSand;
            else if (d === 4) grid[c * nr + r] = cOchre;
            else if (d === 0) grid[c * nr + r] = cSand;
          } else {
            const qx = Math.abs(wrapSym(u, 4));
            const qy = Math.abs(wrapSym(v, 8));
            const qd = Math.round(2 * qx) + qy;
            if (qd === 4) grid[c * nr + r] = cOchre;
            else if (qd === 0) grid[c * nr + r] = cSand;
          }
        }
      } else {
        if (d === 31 || d === 30) {
          grid[c * nr + r] = cOchre;
        } else if (d === 27 || d === 25 || d === 23) {
          grid[c * nr + r] = (d === 25) ? cSand : cOchre;
        } else if (d === 20 || d === 19) {
          const tooth = mod(Math.round(ax) - ay, 6);
          if (d === 20 || tooth < 3) grid[c * nr + r] = cOchre;
        } else if (d === 17) {
          const hook = mod(Math.round(ax) + ay * 2, 5);
          if (hook !== 0) grid[c * nr + r] = cSand;
        } else if (d === 14 || d === 13) {
          grid[c * nr + r] = cOchre;
        } else if (d < 13) {
          if (use1) {
            if (d === 9 || d === 5) grid[c * nr + r] = d === 9 ? cSand : cOchre;
            else if (d <= 1) grid[c * nr + r] = cSand;
          } else {
            const qx = Math.abs(wrapSym(u, 6));
            const qy = Math.abs(wrapSym(v, 6));
            const qd = Math.round(qx) + qy;
            if (qd === 2 || qd === 0) grid[c * nr + r] = qd === 0 ? cSand : cOchre;
          }
        }
      }
    }
  }
}

/**
 * Build a complete Li brocade cloth panel from user UI state.
 */
function composePanel(state, customMotif) {
  const pal = PALETTES[state.palette] || PALETTES.hainan_indigo || PALETTES.cobalt;
  const technique = state.technique === 'embroidery'
    ? 'embroidery'
    : (state.technique === 'warp_jacquard'
      ? 'warp_jacquard'
      : (state.technique === 'ikat' || state.centreMode === 'ikat' ? 'ikat' : 'brocade'));
  const lattice = (technique === 'embroidery' || technique === 'warp_jacquard') ? 'square' : (state.lattice || 'pinzi');
  const seed = state.seed || 21;
  const rng = makeRng(seed);
  const figureCells = [];
  let layoutInfo = null;
  const gray3 = (rgb) => 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];

  const groundRgb = hexToRgb(pal.ground);
  const paneRgb = hexToRgb(pal.paneGround || pal.ground);
  const orderedThreads = applyYarnSlotOrder(pal.threads, state.yarnSlotOrder);
  const threadRgbs = orderedThreads.map(hexToRgb);
  const figThreads = selectFigureThreads(paneRgb, threadRgbs);

  const colours = [[0, 0, 0], groundRgb, paneRgb];
  const isGround = new Uint8Array(64);
  const colourSlotMap = new Int8Array(64).fill(-1);
  isGround[1] = 1;
  isGround[2] = 1;
  colourSlotMap[0] = 0;
  colourSlotMap[1] = 0;
  colourSlotMap[2] = 1;

  const pushCol = (rgb, role = -1) => {
    colours.push(rgb);
    const idx = colours.length - 1;
    if (idx < colourSlotMap.length) colourSlotMap[idx] = role;
    return idx;
  };

  const bandSlots = threadRgbs.map((rgb, i) => pushCol(rgb, 2 + (i % 5)));
  const figSlots = figThreads.map((rgb, i) => pushCol(rgb, 2 + (i % 5)));
  const customBrushHexes = applyYarnSlotOrder(getPaletteBrushHexes(pal).slice(1), state.yarnSlotOrder);
  const customSlots = customBrushHexes.map((hx, i) => pushCol(hexToRgb(hx), 2 + (i % 5)));

  const selHexes = Array.isArray(pal.selvedge) && pal.selvedge.length >= 3
    ? pal.selvedge
    : [pal.ground, orderedThreads[1] || orderedThreads[0], orderedThreads[0], pal.ground];
  const selSlots = selHexes.map((hx, i) => {
    const isGrd = hx.toUpperCase() === pal.ground.toUpperCase();
    return pushCol(hexToRgb(hx), isGrd ? 0 : (2 + (i % 5)));
  });

  const cordHexes = Array.isArray(pal.cord) && pal.cord.length >= 2
    ? pal.cord
    : [pal.threads[1] || pal.threads[0], pal.threads[0]];
  const cordRgbA = hexToRgb(cordHexes[0]);
  const cordRgbB = hexToRgb(cordHexes[1]);

  const format = state.format || 'heritage_loom';
  const weaveDir = state.weaveDir === 'vertical'
    ? 'vertical'
    : (state.weaveDir === 'horizontal' ? 'horizontal' : (format === 'belt' ? 'vertical' : 'horizontal'));
  const nc = state.nc || 156;
  const nr = state.nr || 104;
  const total = nc * nr;
  const grid = new Int16Array(total);
  const gground = new Int16Array(total);
  const warpDyed = new Int16Array(total);
  const warpCol = new Int16Array(nc).fill(1);

  const headingRows = format === 'belt' ? 3 : 5;
  const rLo = headingRows + 2;
  const rHi = nr - headingRows - 3;

  for (let c = 0; c < nc; c++) {
    for (let r = 0; r < nr; r++) {
      grid[c * nr + r] = 1;
      gground[c * nr + r] = 1;
    }
  }

  let cLo;
  if (Array.isArray(state.warpStripeSeq) && state.warpStripeSeq.length > 0) {
    const stripeSlots = [1].concat(customSlots);
    cLo = applyCustomWarpStripes(
      warpCol, warpDyed, nc, nr, stripeSlots,
      state.warpStripeSeq,
      state.warpStripeMode === 'full' ? 'full' : 'selvedge'
    );
  } else if (format === 'panel' || format === 'belt') {
    cLo = Math.min(5, Math.floor(nc / 4));
  } else {
    const selW = (format === 'heritage_diamond' || (weaveDir === 'vertical' && nc <= 76))
      ? 3
      : Math.min(6, selSlots.length);
    cLo = applyMultiStripeSelvedge(warpCol, warpDyed, nc, nr, selSlots, selW);
  }
  const cHi = nc - cLo;

  const figOffset = state.palette === 'photo' ? 0 : Math.floor(rng() * figSlots.length);
  const fCol = (k) => figSlots[mod(figOffset + k, figSlots.length)];
  const bCol = (k) => bandSlots[mod(k, bandSlots.length)];

  const stampFitted = (figId, cx, cy, maxW, maxH, slots, flipX = false) => {
    let m = (figId === 'custom' && customMotif) ? customMotif : getFigure(figId);
    const sc = Math.min(maxW / Math.max(8, m.w), maxH / Math.max(8, m.h));
    const exactCustom = figId === 'custom' && state.customFitMode !== 'stretch';
    if (exactCustom) {
      if (m.w > maxW || m.h > maxH) {
        m = resampleMotif(m, sc);
      }
    } else if (!(figId === 'custom' && Math.abs(sc - 1.0) < 0.14)) {
      m = resampleMotif(m, sc);
    }
    stampMotif(grid, nc, nr, m, cx, cy, slots, {
      lattice, flipX, skewTest: state.skewTest
    });
  };

  if (format === 'heritage_loom') {
    const cAmber = bCol(0);
    const cPink = bCol(1);
    const cIvory = bCol(2);
    const cMid = Math.floor((cLo + cHi) / 2);
    const spanW = cHi - cLo;
    const midY = Math.floor((rLo + rHi) / 2);

    for (let c = cLo; c < cHi; c++) {
      for (let r = rLo; r <= rHi; r++) { gground[c * nr + r] = 2; grid[c * nr + r] = 2; }
    }

    const usableH = rHi - rLo;
    const hCenter = Math.round(usableH * 0.21);
    const hLat = Math.round(usableH * 0.14);
    const hBird = Math.round(usableH * 0.14);
    const hTree = Math.max(10, Math.floor((usableH - hCenter - 2 * hLat - 2 * hBird) / 2));

    const rDeerLo = midY - Math.floor(hCenter / 2);
    const rDeerHi = rDeerLo + hCenter;

    drawBeadRow(grid, nc, nr, rDeerLo, cLo, cHi, cAmber, 0, 2);
    drawBeadRow(grid, nc, nr, rDeerHi, cLo, cHi, cAmber, 0, 2);
    const deerSlots = [cAmber, cIvory, cPink, cAmber];
    const deerFig = (state.figure && state.figure !== 'coconut') ? state.figure : 'deer';
    stampFitted(deerFig, Math.round(cLo + spanW * 0.27), midY, spanW * 0.40, hCenter - 3, deerSlots, false);
    stampFitted(deerFig, Math.round(cLo + spanW * 0.73), midY, spanW * 0.40, hCenter - 3, deerSlots, true);
    figureCells.push(
      { slot: 0, c0: cLo, c1: cMid, r0: rDeerLo, r1: rDeerHi },
      { slot: 1, c0: cMid, c1: cHi, r0: rDeerLo, r1: rDeerHi }
    );
    for (let rr = rDeerLo + 3; rr <= rDeerHi - 3; rr += 3) grid[cMid * nr + rr] = cAmber;

    for (const dir of [-1, 1]) {
      const latMid = dir < 0 ? (rDeerLo - Math.floor(hLat / 2) - 1) : (rDeerHi + Math.floor(hLat / 2) + 1);
      const latEdge = dir < 0 ? (rDeerLo - hLat - 2) : (rDeerHi + hLat + 2);
      drawOpenDiamondBand(grid, nc, nr, latMid, Math.max(4, Math.floor(hLat / 2) - 2), cLo + 1, cHi - 1, cPink, cIvory, lattice);
      drawBeadRow(grid, nc, nr, latEdge, cLo, cHi, cAmber, 0, 2);

      const birdMid = dir < 0 ? (latEdge - Math.floor(hBird / 2) - 1) : (latEdge + Math.floor(hBird / 2) + 1);
      const birdEdge = dir < 0 ? (latEdge - hBird - 2) : (latEdge + hBird + 2);
      const birdSlots = [cAmber, cPink, cIvory, cAmber];
      stampFitted('bird', Math.round(cLo + spanW * 0.24), birdMid, spanW * 0.28, hBird - 3, birdSlots, false);
      stampFitted('sapling', cMid, birdMid, spanW * 0.22, hBird - 3, birdSlots, false);
      stampFitted('bird', Math.round(cLo + spanW * 0.76), birdMid, spanW * 0.28, hBird - 3, birdSlots, true);
      drawBeadRow(grid, nc, nr, birdEdge, cLo, cHi, cAmber, 0, 2);

      const treeMid = dir < 0 ? Math.max(rLo + Math.floor(hTree / 2), birdEdge - Math.floor(hTree / 2) - 1)
                               : Math.min(rHi - Math.floor(hTree / 2), birdEdge + Math.floor(hTree / 2) + 1);
      const treeSlots = [cPink, cAmber, cIvory, cPink];
      for (let k = 0; k < 4; k++) {
        const tx = Math.round(cLo + spanW * ((k + 0.5) / 4));
        stampFitted('sapling', tx, treeMid, spanW * 0.22, hTree - 2, treeSlots, (k & 1) === 1);
      }
    }
    drawBeadRow(grid, nc, nr, rLo, cLo, cHi, cIvory, cAmber, 2);
    drawBeadRow(grid, nc, nr, rHi, cLo, cHi, cIvory, cAmber, 2);

  } else if (format === 'heritage_indigo') {
    const cCream = bCol(0);
    const cRed = bCol(1);
    const cOchre = bCol(2);
    const cGreen = bCol(3);
    const cMid = Math.floor((cLo + cHi) / 2);
    const spanW = cHi - cLo;
    const usableH = rHi - rLo;

    for (let c = cLo; c < cHi; c++) {
      for (let r = rLo; r <= rHi; r++) { gground[c * nr + r] = 2; grid[c * nr + r] = 2; }
    }

    const y1 = rLo + Math.round(usableH * 0.11);
    const y2 = y1 + Math.round(usableH * 0.29);
    const y3 = y2 + Math.round(usableH * 0.13);
    const y4 = y3 + Math.round(usableH * 0.29);

    drawBeadRow(grid, nc, nr, rLo, cLo, cHi, cCream, 0, 2);
    const yBandMid = Math.floor((rLo + y1) / 2);
    if (state.band && state.band !== 'zigzag') {
      drawBand(grid, nc, nr, state.band, yBandMid, cLo, cHi, [cCream, cRed, cOchre, cGreen], 0, !!state.symmetryLR, lattice);
    } else {
      drawSerratedZigzagBand(grid, nc, nr, yBandMid, Math.max(3, Math.floor((y1 - rLo) / 2) - 2), cLo, cHi, cCream, cRed, cOchre, lattice);
    }
    drawBeadRow(grid, nc, nr, y1, cLo, cHi, cCream, 0, 2);

    const rBirdMid = Math.floor((y1 + y2) / 2);
    const hBirdReg = y2 - y1 - 4;
    const archW = Math.round(spanW * 0.30);
    for (let r = y1 + 2; r <= y2 - 2; r++) {
      const zig = (r & 1) === 0 ? 0 : 1;
      const xL = cMid - Math.floor(archW / 2) + zig;
      const xR = cMid + Math.floor(archW / 2) - zig;
      grid[xL * nr + r] = cCream;
      grid[(xL + 1) * nr + r] = cGreen;
      grid[xR * nr + r] = cCream;
      grid[(xR - 1) * nr + r] = cGreen;
    }
    for (let c = cMid - Math.floor(archW / 2) + 2; c <= cMid + Math.floor(archW / 2) - 2; c++) {
      grid[c * nr + (y2 - 2 - (c & 1))] = cCream;
    }
    const seqH = Array.isArray(state.figureSequence) && state.figureSequence.length >= 3
      ? state.figureSequence
      : ['bird', state.figure || 'deer', 'bird'];
    const leftFig = seqH[0] === 'bird' ? 'peacock' : (seqH[0] || 'peacock');
    const midFig = seqH[1] || state.figure || 'deer';
    const rightFig = seqH[2] === 'bird' ? 'peacock' : (seqH[2] || 'peacock');
    stampFitted(midFig, cMid, rBirdMid, archW - 8, hBirdReg - 4, [cCream, cRed, cOchre, cCream], false);
    stampFitted(leftFig, Math.round(cLo + spanW * 0.18), rBirdMid, spanW * 0.30, hBirdReg, [cRed, cCream, cGreen, cOchre], false);
    stampFitted(rightFig, Math.round(cLo + spanW * 0.82), rBirdMid, spanW * 0.30, hBirdReg, [cRed, cCream, cGreen, cOchre], !!state.symmetryLR);
    figureCells.push(
      { slot: 0, c0: cLo, c1: cMid - Math.floor(archW / 2), r0: y1, r1: y2 },
      { slot: 1, c0: cMid - Math.floor(archW / 2), c1: cMid + Math.floor(archW / 2), r0: y1, r1: y2 },
      { slot: 2, c0: cMid + Math.floor(archW / 2), c1: cHi, r0: y1, r1: y2 }
    );
    drawBeadRow(grid, nc, nr, y2, cLo, cHi, cCream, 0, 2);

    drawOpenDiamondBand(grid, nc, nr, Math.floor((y2 + y3) / 2), Math.max(4, Math.floor((y3 - y2) / 2) - 2), cLo, cHi, cCream, cOchre, lattice);
    drawBeadRow(grid, nc, nr, y3, cLo, cHi, cCream, 0, 2);

    drawMountainWaveRegister(grid, nc, nr, y3 + 2, y4 - 2, cLo, cHi, cCream, cRed, cOchre, cGreen);
    drawBeadRow(grid, nc, nr, y4, cLo, cHi, cCream, 0, 2);

    const yKeyHi = Math.min(rHi - 4, y4 + Math.max(9, Math.round(usableH * 0.10)));
    drawKeyFretBand(grid, nc, nr, Math.floor((y4 + yKeyHi) / 2), Math.max(3, Math.floor((yKeyHi - y4) / 2) - 1), cLo, cHi, cRed, cCream);
    drawBeadRow(grid, nc, nr, yKeyHi, cLo, cHi, cCream, 0, 2);
    if (rHi - yKeyHi >= 7) {
      drawMiniFigureBand(grid, nc, nr, Math.floor((yKeyHi + rHi) / 2), cLo, cHi, [cCream, cOchre, cRed]);
    }

  } else if (format === 'heritage_diamond') {
    for (let c = cLo; c < cHi; c++) {
      for (let r = rLo; r <= rHi; r++) { gground[c * nr + r] = 2; grid[c * nr + r] = 2; }
    }
    composeHeritageDiamond(grid, nc, nr, cLo, cHi, rLo, rHi, figSlots, bandSlots, lattice);

  } else if (format === 'heritage_skirt') {
    const spanW = cHi - cLo;
    const usableH = rHi - rLo;
    for (let c = cLo; c < cHi; c++) {
      for (let r = rLo; r <= rHi; r++) { gground[c * nr + r] = 2; grid[c * nr + r] = 2; }
    }

    const cCyan = bCol(0), cMag = bCol(1), cLime = bCol(2), cGold = bCol(3), cRed = bCol(4);
    const festCols = [cCyan, cMag, cLime, cGold, cRed];

    const drawPinStripeDivider = (rStart) => {
      drawSolidRow(grid, nc, nr, rStart,     cLo, cHi, cRed);
      drawSolidRow(grid, nc, nr, rStart + 2, cLo, cHi, cGold);
      drawSolidRow(grid, nc, nr, rStart + 4, cLo, cHi, cCyan);
      drawSolidRow(grid, nc, nr, rStart + 6, cLo, cHi, cRed);
    };

    const yBotMini = rLo + 8;
    const yReg1Lo = yBotMini + 11;
    const yReg1Hi = yReg1Lo + Math.round(usableH * 0.28);
    const yMidMini = yReg1Hi + 11;
    const yReg2Lo = yMidMini + 11;
    const yReg2Hi = Math.min(rHi - 14, yReg2Lo + Math.round(usableH * 0.28));

    drawPinStripeDivider(rLo);
    drawMiniFigureBand(grid, nc, nr, yBotMini + 3, cLo, cHi, festCols);
    drawPinStripeDivider(yReg1Lo - 7);

    const r1Mid = Math.floor((yReg1Lo + yReg1Hi) / 2);
    const r1H = yReg1Hi - yReg1Lo - 2;
    const seq1 = ['peacock', 'hill', 'ancestors', 'peacock', 'sapling'];
    for (let k = 0; k < seq1.length; k++) {
      const cx = Math.round(cLo + spanW * ((k + 0.5) / seq1.length));
      const sCols = [festCols[k % 5], festCols[(k + 2) % 5], festCols[(k + 3) % 5], festCols[(k + 1) % 5]];
      stampFitted(seq1[k], cx, r1Mid, spanW * 0.19, r1H, sCols, (k & 1) === 1);
    }

    drawPinStripeDivider(yReg1Hi + 1);
    drawMiniFigureBand(grid, nc, nr, yMidMini + 2, cLo, cHi, festCols.slice().reverse());
    drawPinStripeDivider(yReg2Lo - 7);

    const r2Mid = Math.floor((yReg2Lo + yReg2Hi) / 2);
    const r2H = yReg2Hi - yReg2Lo - 2;
    const userFig = state.figure || 'deer';
    const seq2 = ['hill', 'bird', userFig, 'bird', 'banyan'];
    for (let k = 0; k < seq2.length; k++) {
      const cx = Math.round(cLo + spanW * ((k + 0.5) / seq2.length));
      const sCols = [festCols[(k + 1) % 5], festCols[(k + 3) % 5], festCols[(k + 4) % 5], festCols[k % 5]];
      stampFitted(seq2[k], cx, r2Mid, spanW * 0.19, r2H, sCols, k >= 3);
      figureCells.push({
        slot: k,
        c0: Math.round(cLo + spanW * (k / seq2.length)),
        c1: Math.round(cLo + spanW * ((k + 1) / seq2.length)),
        r0: yReg2Lo,
        r1: yReg2Hi
      });
    }

    drawPinStripeDivider(yReg2Hi + 1);
    if (rHi - (yReg2Hi + 9) >= 5) {
      drawMiniFigureBand(grid, nc, nr, Math.min(rHi - 4, yReg2Hi + 12), cLo, cHi, festCols);
    }

  } else {
    const useLatex = format === 'panel' || format === 'belt';
    let paneLo;
    let paneHi;
    const legacyCentre = () => {
      const pinziPane = lattice === 'pinzi';
      const paneMidY = pinziPane ? (Math.floor((paneLo + paneHi) / 2) & ~1) : Math.floor((paneLo + paneHi) / 2);
      const paneMidC = Math.floor(nc / 2);
      const centreMode = state.centreMode || (format === 'allover' ? 'diamonds' : (state.ikat ? 'ikat' : 'figures'));
      const fieldDensity = state.fieldDensity || 'medium';
      const seedColOff = mod(seed, 3);

      if (centreMode === 'diamonds') {
        const pX = pinziPane
          ? (fieldDensity === 'dense' ? 10 : (fieldDensity === 'sparse' ? 16 : 12))
          : (fieldDensity === 'dense' ? 14 : (fieldDensity === 'sparse' ? 24 : 18));
        const pY = pinziPane ? (pX * 2) : pX;
        const rOut = pinziPane ? (pX - 2) : (Math.floor(pX / 2) - 1);
        const rMid = pinziPane ? Math.max(4, pX - 6) : Math.max(3, Math.floor(pX / 2) - 3);
        for (let r = paneLo + 2; r <= paneHi - 2; r++) {
          const y = r - paneMidY;
          const xOff = pinziPane ? 0.5 * (r & 1) : 0;
          for (let c = cLo; c < cHi; c++) {
            const x = (c + xOff) - paneMidC;
            const ux = Math.abs(wrapSym(x, pX));
            const uy = Math.abs(wrapSym(y, pY));
            const d1 = pinziPane ? (Math.round(2 * ux) + uy) : (Math.round(ux) + uy);
            const vx = Math.abs(wrapSym(x + pX * 0.5, pX));
            const vy = Math.abs(wrapSym(y + pY * 0.5, pY));
            const d2 = pinziPane ? (Math.round(2 * vx) + vy) : (Math.round(vx) + vy);
            if (d1 === rOut || d2 === rOut) grid[c * nr + r] = fCol(0);
            else if (d1 === rMid || d2 === rMid) grid[c * nr + r] = fCol(1);
            else if (d1 === 2 || d2 === 2) grid[c * nr + r] = fCol(0);
            else if (d1 === 0 || d2 === 0) grid[c * nr + r] = fCol(2);
          }
        }
      } else if (centreMode === 'medallions') {
        const pX = pinziPane
          ? (fieldDensity === 'dense' ? 12 : (fieldDensity === 'sparse' ? 18 : 16))
          : (fieldDensity === 'dense' ? 20 : (fieldDensity === 'sparse' ? 32 : 26));
        const pY = pinziPane ? (pX * 2) : pX;
        const rad = pinziPane ? (pX - 2) : (Math.floor(pX / 2) - 1);
        for (let r = paneLo + 2; r <= paneHi - 2; r++) {
          const y = r - paneMidY;
          const xOff = pinziPane ? 0.5 * (r & 1) : 0;
          for (let c = cLo; c < cHi; c++) {
            const x = (c + xOff) - paneMidC;
            const lx = Math.abs(wrapSym(x, pX));
            const ly = Math.abs(wrapSym(y, pY));
            const d1 = pinziPane ? (Math.round(2 * lx) + ly) : (Math.round(lx) + ly);
            const d8 = Math.max(pinziPane ? Math.round(2 * lx) : Math.round(lx), ly);
            const oct = Math.max(d8, Math.floor((d1 * 2) / 3));
            const tileAlt = (Math.floor((x + pX * 0.5) / pX) + Math.floor((y + pY * 0.5) / pY)) & 1;
            if (pinziPane) {
              if (d1 === rad) grid[c * nr + r] = fCol(0);
              else if (d1 === rad - 4) grid[c * nr + r] = fCol(tileAlt ? 1 : 2);
              else if (d1 === Math.max(4, (Math.floor(rad * 0.5) & ~1))) grid[c * nr + r] = fCol(tileAlt ? 2 : 1);
              else if (lx <= 0.5 && ly <= rad - 6 && (ly & 1) === 0) grid[c * nr + r] = fCol(0);
              else if (ly === 0 && lx <= (rad - 6) * 0.5) grid[c * nr + r] = fCol(0);
              else if (d1 <= 2) grid[c * nr + r] = d1 === 0 ? fCol(2) : fCol(0);
            } else {
              if (oct === rad) grid[c * nr + r] = fCol(0);
              else if (oct === rad - 2) grid[c * nr + r] = fCol(tileAlt ? 1 : 2);
              else if (d1 === Math.floor(rad * 0.58)) grid[c * nr + r] = fCol(tileAlt ? 2 : 1);
              else if (lx === 0 && ly <= rad - 3 && (ly & 1) === 0) grid[c * nr + r] = fCol(0);
              else if (ly === 0 && lx <= rad - 3 && (lx & 1) === 0) grid[c * nr + r] = fCol(0);
              else if (d1 <= 2) grid[c * nr + r] = d1 === 0 ? fCol(2) : fCol(0);
            }
          }
        }
      } else if (centreMode === 'key') {
        const p = fieldDensity === 'dense' ? 10 : (fieldDensity === 'sparse' ? 16 : 12);
        const hp = Math.floor(p / 2);
        for (let r = paneLo + 2; r <= paneHi - 2; r++) {
          const y = r - paneMidY;
          for (let c = cLo; c < cHi; c++) {
            const x = c - Math.floor(nc / 2);
            const tx = Math.floor((x + hp) / p);
            const ty = Math.floor((y + hp) / p);
            let u = mod(x + hp, p);
            let v = mod(y + hp, p);
            if ((tx & 1) === 1) u = p - 1 - u;
            if ((ty & 1) === 1) v = p - 1 - v;
            const ring = Math.min(u, v, p - 1 - u, p - 1 - v);
            const col = fCol((tx + ty) & 1);
            const isWall = (ring & 1) === 0;
            const gateOut = (ring === 0 && u === 0 && v === 1);
            const gateIn = (ring === 2 && u === p - 3 && v === 2);
            const bridge = (ring === 1 && u === 1 && v === 2) || (ring === 3 && u === p - 4 && v === 3);
            if ((isWall && !gateOut && !gateIn) || bridge) {
              grid[c * nr + r] = ring === Math.floor((p - 1) / 2) ? fCol(2) : col;
            }
          }
        }
      } else if (centreMode === 'waves') {
        const pX = fieldDensity === 'dense' ? 12 : (fieldDensity === 'sparse' ? 20 : 16);
        const hpX = Math.floor(pX / 2);
        const amp = fieldDensity === 'dense' ? 3 : (fieldDensity === 'sparse' ? 6 : 4);
        const periodY = amp * 2 + 2;
        for (let r = paneLo + 2; r <= paneHi - 2; r++) {
          const y = r - paneMidY;
          for (let c = cLo; c < cHi; c++) {
            const x = c - Math.floor(nc / 2);
            const tri = Math.abs(mod(x + hpX, pX) - hpX) - Math.floor(hpX / 2);
            const waveY = Math.round((tri * amp) / Math.max(1, Math.floor(hpX / 2)));
            const band = mod(y - waveY, periodY);
            if (band === 0) grid[c * nr + r] = fCol(0);
            else if (band === 2) grid[c * nr + r] = fCol(1);
            else if (band === 4) grid[c * nr + r] = fCol(2);
            else if (band === 6 && periodY >= 8) grid[c * nr + r] = fCol(0);
          }
        }
      } else if (centreMode === 'stones') {
        const step = fieldDensity === 'dense' ? 11 : (fieldDensity === 'sparse' ? 18 : 14);
        const sites = [];
        for (let gx = Math.floor(cLo / step) - 1; gx <= Math.ceil(cHi / step) + 1; gx++) {
          for (let gy = Math.floor(paneLo / step) - 1; gy <= Math.ceil(paneHi / step) + 1; gy++) {
            sites.push({
              x: (gx + 0.18 + 0.64 * hash(gx, gy, seed + 11)) * step,
              y: (gy + 0.18 + 0.64 * hash(gx, gy, seed + 29)) * step,
              ci: fCol(Math.floor(hash(gx, gy, seed + 47) * figSlots.length))
            });
          }
        }
        const outlineCol = fCol(0);
        for (let r = paneLo + 2; r <= paneHi - 2; r++) {
          for (let c = cLo; c < cHi; c++) {
            const cx = state.symmetryLR ? Math.min(c, nc - 1 - c) : c;
            let d1 = 1e9, d2 = 1e9, best = null;
            for (let i = 0; i < sites.length; i++) {
              const s = sites[i];
              const d = Math.abs(cx - s.x) + Math.abs(r - s.y) * 1.15;
              if (d < d1) { d2 = d1; d1 = d; best = s; }
              else if (d < d2) d2 = d;
            }
            if (d2 - d1 <= 1.25) grid[c * nr + r] = outlineCol;
            else if (d1 <= 2.2) grid[c * nr + r] = best ? best.ci : outlineCol;
            else if (Math.floor(d1) % 3 === 0 && best) grid[c * nr + r] = best.ci;
          }
        }
      } else if (centreMode === 'crosses') {
        const pX = pinziPane
          ? (fieldDensity === 'dense' ? 10 : (fieldDensity === 'sparse' ? 14 : 12))
          : (fieldDensity === 'dense' ? 18 : (fieldDensity === 'sparse' ? 26 : 22));
        const pY = fieldDensity === 'dense' ? 12 : (fieldDensity === 'sparse' ? 16 : 14);
        for (let r = paneLo + 2; r <= paneHi - 2; r++) {
          const y = r - paneMidY;
          const xOff = pinziPane ? 0.5 * (r & 1) : 0;
          for (let c = cLo; c < cHi; c++) {
            const x = (c + xOff) - paneMidC;
            const u = Math.abs(wrapSym(x, pX));
            const v = Math.abs(wrapSym(y, pY));
            const d = pinziPane ? (Math.round(2 * u) + v) : (Math.round(u) + v);
            if (pinziPane) {
              if (d === 6 || d === 4) grid[c * nr + r] = d === 6 ? fCol(0) : fCol(1);
              else if (d === 0) grid[c * nr + r] = fCol(2);
              else {
                const aw = Math.abs(wrapSym(x + pX * 0.5, pX));
                const az = Math.abs(wrapSym(y + pY * 0.5, pY));
                const dw = Math.round(2 * aw) + az;
                if (az <= 4 && Math.abs(Math.round(2 * aw) - az) === 0) grid[c * nr + r] = fCol(1);
                else if (dw === 6) grid[c * nr + r] = fCol(2);
              }
            } else {
              if (d === 6 || d === 3) grid[c * nr + r] = fCol(0);
              else if (d <= 1) grid[c * nr + r] = fCol(2);
              else {
                const aw = Math.abs(wrapSym(x + pX * 0.5, pX));
                const az = Math.abs(wrapSym(y + pY * 0.5, pY));
                if (Math.max(aw, az) <= 4 && Math.abs(aw - az) <= 1) grid[c * nr + r] = fCol(1);
                else if (Math.round(aw) + az === 6) grid[c * nr + r] = fCol(2);
              }
            }
          }
        }
      } else if (centreMode === 'stripes') {
        const period = fieldDensity === 'dense' ? 28 : (fieldDensity === 'sparse' ? 42 : 36);
        const scale36 = 36 / period;
        for (let c = cLo; c < cHi; c++) {
          const c36 = Math.floor(mod(c + seed, period) * scale36);
          for (let r = paneLo + 2; r <= paneHi - 2; r++) {
            let ci = 0;
            if (c36 <= 1) ci = fCol(0);
            else if (c36 === 3) ci = fCol(1);
            else if (c36 >= 6 && c36 <= 12) {
              const frac = (r / 12) - Math.floor(r / 12);
              const t = 4 * Math.abs(frac - 0.5) - 1;
              if (c36 === 9 + Math.round(3 * t)) ci = fCol(2);
              else if (c36 === 6 || c36 === 12) ci = fCol(3);
            } else if (c36 === 15) ci = fCol(3);
            else if (c36 >= 18 && c36 <= 19) ci = fCol(0);
            else if (c36 >= 22 && c36 <= 28) {
              const e = Math.abs(c36 - 25) + Math.abs(mod(r + 4, 8) - 4);
              if (e === 3) ci = fCol(1);
              else if (e === 0) ci = fCol(0);
            } else if (c36 === 31) ci = fCol(1);
            else if (c36 >= 33 && c36 <= 34) ci = (r & 1) === 0 ? fCol(2) : fCol(0);
            if (ci > 0) warpDyed[c * nr + r] = ci;
          }
        }
      } else if (centreMode === 'ikat') {
        // Authentic multi-register Meifu Warp Ikat (美孚黎经纱扎染):
        // Crisp interlocking inner diamond-chain framing rows + gracefully proportioned
        // concentric feathered hero diamonds (±1 warp-bundle slip) + cleanly separated
        // diagonal bay diamonds + pointed symmetric resist stars in the dark pockets.
        const paneH = Math.max(16, paneHi - paneLo + 1);
        const paneW = Math.max(16, cHi - cLo);
        const nF = figSlots.length;
        const symLR = !!state.symmetryLR;

        // 1. Crisp interlocking inner framing diamond-chain rows (dense & medium when paneH >= 50)
        const hasInnerTrim = (fieldDensity !== 'sparse') && (paneH >= 50);
        const halfT = hasInnerTrim ? (fieldDensity === 'dense' ? 3 : 2) : 0;
        const trimBandH = hasInnerTrim ? (halfT * 2 + 1) : 0;
        if (hasInnerTrim) {
          const rBotTrim = paneLo + halfT + 1;
          const rTopTrim = paneHi - halfT - 1;
          const pChain = pinziPane ? (halfT * 2) : (halfT * 2 + 2);
          const cScale = pinziPane ? 1.25 : 1.0;
          for (const rCenter of [rBotTrim, rTopTrim]) {
            for (let dr = -halfT; dr <= halfT; dr++) {
              const r = rCenter + dr;
              if (r <= paneLo || r >= paneHi) continue;
              const ay = Math.abs(dr);
              for (let c = cLo; c < cHi; c++) {
                const x = c - paneMidC;
                const u = Math.abs(wrapSym(x, pChain));
                const d = u * cScale + ay;
                const tile = Math.floor((Math.abs(x) + pChain * 0.5) / pChain);
                if (d <= halfT + 0.15) {
                  let si = 0;
                  if (d >= halfT - 0.85) si = 0; // crisp ivory diamond lattice
                  else if (d <= 0.65) si = (tile & 1) === 0 ? 0 : Math.min(2, nF - 1);
                  else si = 1 + (tile % Math.max(1, Math.min(3, nF - 1)));
                  warpDyed[c * nr + r] = figSlots[mod(si, nF)];
                }
              }
            }
          }
        }

        // 2. Main multi-register feathered ikat diamond field
        const ikLo = paneLo + (hasInnerTrim ? (trimBandH + 2) : 1);
        const ikHi = paneHi - (hasInnerTrim ? (trimBandH + 2) : 1);
        const ikH = Math.max(20, ikHi - ikLo + 1);
        const ikMidY = Math.floor((ikLo + ikHi) / 2);

        const nVert = Math.max(1, Math.round(ikH / (fieldDensity === 'dense' ? 54 : 66)));
        const pY = ikH / nVert;
        const halfY = pY * 0.5;

        const mult4 = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v / 4) * 4));
        const pX = fieldDensity === 'dense'
          ? (pinziPane ? mult4(paneW * 0.48, 28, 48) : mult4(paneW * 0.48, 56, 92))
          : (fieldDensity === 'sparse'
            ? (pinziPane ? mult4(paneW * 0.62, 36, 60) : mult4(paneW * 0.62, 68, 112))
            : (pinziPane ? mult4(paneW * 0.54, 32, 52) : mult4(paneW * 0.54, 60, 100)));
        const bundleSize = fieldDensity === 'dense'
          ? (pinziPane ? 2 : 4)
          : (fieldDensity === 'sparse' ? (pinziPane ? 4 : 6) : (pinziPane ? 3 : 5));

        const xScale = pinziPane ? 1.12 : 0.56;
        const rHero = Math.round(Math.max(11, Math.min(halfY - 2.0, (pX * 0.5) * xScale - 1.2)));
        const secYOff = Math.round(Math.min(halfY - 6.5, Math.max(7.5, rHero * 0.66)));
        const maxSecNoTouch = ((pX * 0.5) * xScale + secYOff) - rHero - 2.4;
        const maxSecEdge = (halfY - secYOff) - 2.0;
        const rSec = Math.round(Math.max(5, Math.min(maxSecNoTouch, maxSecEdge, rHero * (fieldDensity === 'dense' ? 0.46 : 0.38))));
        const starYOff = Math.round(Math.min(halfY - 3.5, secYOff + 2.0));

        // Build concentric colour order using active palette's distinct figure threads
        const c1 = Math.min(1, nF - 1);
        const c2 = Math.min(2, nF - 1);
        const c3 = Math.min(3, nF - 1);
        const c4 = nF > 4 ? 4 : c2;
        const heroCycleA = [c1, c4, c2, c3];
        const heroCycleB = [c1, c2, c3, c4];
        const secCycle = [c1, c2, c3];

        for (let c = cLo; c < cHi; c++) {
          const x = c - paneMidC;
          const cKey = symLR ? Math.abs(x) : c;
          const bundleId = Math.floor(cKey / bundleSize);
          const hB = hash(bundleId, 7, seed);
          // Subtle authentic Meifu ±1 pick warp-bundle feathering
          const slip = hB < 0.34 ? -1 : (hB > 0.66 ? 1 : 0);

          const u1 = wrapSym(x, pX);
          const u2 = wrapSym(x + pX * 0.5, pX);
          const uQ = wrapSym(x + pX * 0.25, pX * 0.5);
          const tileX1 = symLR ? Math.floor((Math.abs(x) + pX * 0.5) / pX) : Math.floor((x + pX * 0.5) / pX);
          const tileX2 = symLR ? Math.floor((Math.abs(x) + pX) / pX) : Math.floor((x + pX) / pX);

          for (let r = ikLo; r <= ikHi; r++) {
            const yClean = r - ikMidY;
            const ySlip = Math.max(-halfY + 1, Math.min(halfY - 1, wrapSym(yClean, pY) + slip));
            const av = Math.abs(ySlip);
            const avClean = Math.abs(wrapSym(yClean, pY));

            const d1 = Math.abs(u1) * xScale + av;
            const d2 = Math.abs(u2) * xScale + Math.abs(av - secYOff);

            let slotIdx = -1;
            if (d1 <= rHero + 0.1) {
              if (d1 >= rHero - 1.75 || d1 <= 2.3) {
                slotIdx = 0; // uniform crisp ivory resist outline & bright diamond eye
              } else {
                const t = (d1 - 2.3) / Math.max(1, (rHero - 1.75) - 2.3);
                const bandIdx = Math.min(3, Math.floor(t * 4));
                slotIdx = ((Math.abs(tileX1) & 1) === 0 ? heroCycleA : heroCycleB)[bandIdx];
              }
            } else if (rSec >= 5 && d2 <= rSec + 0.1) {
              if (d2 >= rSec - 1.55 || d2 <= 1.5) {
                slotIdx = 0;
              } else {
                const t = (d2 - 1.5) / Math.max(1, (rSec - 1.55) - 1.5);
                const bandIdx = Math.min(2, Math.floor(t * 3));
                slotIdx = secCycle[bandIdx];
              }
            } else if (fieldDensity !== 'sparse') {
              // Crisp unslipped 4-way micro-diamond stars centred cleanly on integer columns (uQ = 0)
              const dStar = Math.abs(uQ) * (pinziPane ? 1.35 : 0.72) + Math.abs(avClean - starYOff);
              if (d1 > rHero + 2.0 && d2 > rSec + 2.0) {
                const rStar = fieldDensity === 'dense' ? 3.2 : 2.2;
                if (dStar <= rStar) {
                  slotIdx = (dStar <= 0.6 || dStar > rStar - 1.1) ? 0 : (((Math.abs(tileX2) & 1) === 0) ? c1 : c2);
                }
              }
            }

            if (slotIdx >= 0) {
              warpDyed[c * nr + r] = figSlots[mod(slotIdx, nF)];
            }
          }
        }
      } else {
        const rawSeq = Array.isArray(state.figureSequence) && state.figureSequence.length > 0
          ? state.figureSequence
          : [state.figure || 'coconut'];
        const isHeroCustom = state.customLayout === 'hero' && (rawSeq[0] === 'custom' || state.figure === 'custom') && customMotif;
        const nCells = isHeroCustom ? 1 : (format === 'belt' ? 5 : (format === 'scarf' ? 4 : 3));
        const paneH = Math.max(16, paneHi - paneLo - 4);
        const slotSet = [fCol(0), fCol(1), fCol(2), fCol(3)];
        const slotSetAlt = [fCol(1), fCol(2), fCol(3), fCol(0)];
        const availW = cHi - cLo;
        const cellW = availW / nCells;
        const sepMode = state.separator || 'diamonds';
        const sepCol = fCol(2), sepCol2 = fCol(0);

        if (weaveDir === 'vertical' && !isHeroCustom) {
          const availH = Math.max(18, paneHi - paneLo - 4);
          const cellH = availH / nCells;
          const centerCol = Math.floor((cLo + cHi - 1) / 2);
          const fillW = Math.max(12, (cHi - cLo) * 0.88);
          const fillH = Math.max(12, cellH * 0.82);

          for (let k = 0; k < nCells; k++) {
            const figId = rawSeq[k % rawSeq.length] || 'coconut';
            const slotR0 = Math.round(paneLo + 2 + cellH * k);
            const slotR1 = Math.round(paneLo + 2 + cellH * (k + 1));
            const cyRaw = Math.round((slotR0 + slotR1) / 2);
            const cy = pinziPane ? (cyRaw & ~1) : cyRaw;
            const useAlt = (k & 1) === 1;
            const useSlots = (figId === 'custom' && customMotif) ? customSlots : (useAlt ? slotSetAlt : slotSet);
            stampFitted(figId, centerCol, cy, fillW, fillH, useSlots, false);
            figureCells.push({
              slot: k,
              c0: cLo + 1,
              c1: cHi - 1,
              r0: slotR0,
              r1: slotR1
            });

            if (k < nCells - 1 && sepMode !== 'none') {
              const syRaw = Math.round(paneLo + 2 + cellH * (k + 1));
              const sy = Math.max(paneLo + 2, Math.min(paneHi - 2, pinziPane ? (syRaw & ~1) : syRaw));
              if (sepMode === 'stripes') {
                for (let cc = cLo + 1; cc < cHi - 1; cc++) {
                  if (sy - 1 > paneLo + 1) grid[cc * nr + (sy - 1)] = sepCol;
                  grid[cc * nr + sy] = (cc & 1) === 0 ? sepCol2 : sepCol;
                  if (sy + 1 < paneHi - 1) grid[cc * nr + (sy + 1)] = sepCol;
                }
              } else {
                drawBeadRow(grid, nc, nr, sy, cLo + 1, cHi - 1, sepCol, sepCol2, 2);
                for (let cc = cLo + 3; cc < cHi - 3; cc += 6) {
                  if (sy - 1 > paneLo + 1) grid[cc * nr + (sy - 1)] = sepCol2;
                  if (sy + 1 < paneHi - 1) grid[cc * nr + (sy + 1)] = sepCol2;
                }
              }
            }
          }
        } else {
          const mirrorSum = cLo + cHi - 1;
          for (let k = 0; k < nCells; k++) {
            const figId = rawSeq[k % rawSeq.length] || 'coconut';
            let cx;
            if ((nCells & 1) === 1 && k === Math.floor(nCells / 2)) {
              cx = Math.floor(mirrorSum / 2);
            } else if (k < nCells / 2) {
              cx = Math.round(cLo + cellW * (k + 0.5) - 0.5);
            } else {
              const mirrorK = nCells - 1 - k;
              const mirrorCx = Math.round(cLo + cellW * (mirrorK + 0.5) - 0.5);
              cx = mirrorSum - mirrorCx;
            }
            const isRightHalf = !isHeroCustom && k >= Math.floor((nCells + 1) / 2);
            const useAlt = (k & 1) === 1;
            const fillW = isHeroCustom ? cellW * 0.96 : cellW * 0.88;
            const fillH = isHeroCustom ? paneH * 0.95 : paneH * 0.92;
            const useSlots = (figId === 'custom' && customMotif) ? customSlots : (useAlt ? slotSetAlt : slotSet);
            stampFitted(figId, cx, paneMidY, fillW, fillH, useSlots, !!(state.symmetryLR && isRightHalf));
            figureCells.push({
              slot: k,
              c0: Math.round(cLo + cellW * k),
              c1: Math.round(cLo + cellW * (k + 1)),
              r0: paneLo + 2,
              r1: paneHi - 2
            });

            if (k < nCells - 1 && sepMode !== 'none') {
              const sepMid = (nCells - 2) / 2;
              let sx;
              if (k < sepMid) {
                sx = Math.round(cLo + cellW * (k + 1) - 0.5);
              } else if (k === sepMid) {
                sx = Math.floor(mirrorSum / 2);
              } else {
                const mirrorSepK = (nCells - 2) - k;
                const mirrorSx = Math.round(cLo + cellW * (mirrorSepK + 1) - 0.5);
                sx = mirrorSum - mirrorSx;
              }
              if (sepMode === 'stripes') {
                for (let rr = paneLo + 2; rr <= paneHi - 2; rr++) grid[sx * nr + rr] = (rr & 1) === 0 ? sepCol : sepCol2;
              } else {
                for (const dy of [-9, 0, 9]) {
                  const rr = paneMidY + dy;
                  if (rr > paneLo + 2 && rr < paneHi - 2) {
                    grid[sx * nr + rr] = sepCol;
                    if (sx - 1 >= cLo) grid[(sx - 1) * nr + rr] = sepCol2;
                    if (sx + 1 < cHi) grid[(sx + 1) * nr + rr] = sepCol2;
                    if (rr - 1 > paneLo + 1) grid[sx * nr + (rr - 1)] = sepCol2;
                    if (rr + 1 < paneHi - 1) grid[sx * nr + (rr + 1)] = sepCol2;
                  }
                }
              }
            }
          }
        }

        if (state.paneSeeds) {
          const spX = 9, spY = 7;
          for (let rowIdx = 0, r = paneLo + 4; r <= paneHi - 4; r += spY, rowIdx++) {
            const seedCol = fCol(rowIdx);
            const startC = cLo + 3 + ((rowIdx & 1) ? Math.floor(spX / 2) : 0);
            for (let c = startC; c <= cHi - 4; c += spX) {
              let free = true;
              for (let dc = -2; dc <= 2 && free; dc++) {
                for (let dr = -2; dr <= 2; dr++) {
                  const cc = c + dc, rr = r + dr;
                  if (cc < cLo || cc >= cHi || rr <= paneLo + 1 || rr >= paneHi - 1) { free = false; break; }
                  const existing = grid[cc * nr + rr];
                  if (existing > 0 && !isGround[existing]) { free = false; break; }
                }
              }
              if (free) {
                grid[c * nr + r] = seedCol;
                grid[(c - 1) * nr + r] = seedCol;
                grid[(c + 1) * nr + r] = seedCol;
                grid[c * nr + (r - 1)] = seedCol;
                grid[c * nr + (r + 1)] = seedCol;
              }
            }
          }
        }
      }
    };
    if (useLatex) {
      const seqIn = Array.isArray(state.figureSequence) && state.figureSequence.length > 0
        ? state.figureSequence : [state.figure || 'deer'];
      const centreModeL = state.centreMode || (state.ikat ? 'ikat' : 'figures');
      const usesCustom = seqIn.indexOf('custom') >= 0 && customMotif;
      const heroCustom = usesCustom && state.customLayout === 'hero';
      const paneGray = gray3(paneRgb);
      let figIdx = bandSlots.filter((ci) => Math.abs(gray3(colours[ci]) - paneGray) > 0.25);
      if (figIdx.length < 2) figIdx = bandSlots.slice();
      const cols = { ground: 1, centre: 2, threads: bandSlots, figThreads: figIdx };
      const panelObj = { nc, nr, lattice, grid, gground, isGround, warpCol, warpDyed };
      const bandIn = state.band || 'wave';
      const densityL = state.fieldDensity === 'dense' ? 'rich' : (state.fieldDensity || 'medium');
      const info = composeLatexLayout(panelObj, cols, {
        layout: format === 'belt' ? 'belt' : 'panel',
        layoutBudget: state.layoutBudget || 'auto',
        stcCm: state.threadSize || 0.057,
        xs: cLo,
        border: state.border || 'dotted',
        chainRows: state.chainRows || (densityL === 'rich' ? 'both' : (densityL === 'sparse' ? 'none' : 'inner')),
        dividers: state.dividers !== false,
        paneEdge: state.paneEdge || (densityL === 'sparse' ? 'none' : 'teeth'),
        density: densityL,
        separator: state.separator || 'diamonds',
        beltSeparator: state.beltSeparator || 'triple',
        lowerBand: bandIn,
        upperBand: state.symmetryTB ? bandIn : (state.upperBand || bandIn),
        symmetryLR: !!state.symmetryLR,
        symmetryTB: !!state.symmetryTB,
        figures: heroCustom ? ['custom'] : seqIn,
        nCells: heroCustom ? 1 : (state.nCells || (format === 'belt' ? 0 : Math.max(1, Math.min(6, seqIn.length > 1 ? seqIn.length : 4)))),
        figureScale: state.figureScale || 1,
        seeds: centreModeL === 'figures' && (!!state.paneSeeds || densityL === 'rich'),
        rng,
        extraBand: (name, yMid, off) => drawBand(grid, nc, nr, name, yMid, cLo, cHi, bandSlots, off, !!state.symmetryLR, lattice, 7),
        customSize: usesCustom ? { w: customMotif.w, h: customMotif.h } : null,
        stampCustom: (cx, cy, flip, maxW, maxH) => stampFitted('custom', Math.floor(cx), Math.floor(cy), maxW, maxH, customSlots, flip < 0),
        drawPane: centreModeL !== 'figures' ? (lo, hi) => { paneLo = lo; paneHi = hi; legacyCentre(); } : null
      });
      layoutInfo = info;
      if (info.cells) {
        const edge = info.edgeRows || 1;
        info.cells.forEach((c, k) => figureCells.push(info.layout === 'belt'
          ? { slot: k, c0: cLo, c1: nc - cLo - 1, r0: Math.round(c.y - info.pitch / 2), r1: Math.round(c.y + info.pitch / 2) - 1 }
          : {
            slot: k, c0: Math.round(c.x - info.cellWidth / 2), c1: Math.round(c.x + info.cellWidth / 2) - 1,
            r0: info.paneLo + edge, r1: info.paneHi - edge
          }));
      }
    } else {
      let borderMargin;
      if (format === 'allover') borderMargin = rLo + 3;
      else if (format === 'belt') borderMargin = rLo + 4;
      else if (format === 'scarf') borderMargin = rLo + Math.max(20, Math.min(30, Math.round((rHi - rLo) * 0.28)));
      else borderMargin = rLo + Math.max(13, Math.min(20, Math.round((rHi - rLo) * 0.22)));

      paneLo = borderMargin;
      paneHi = nr - borderMargin - 1;

      for (let c = cLo; c < cHi; c++) {
        for (let r = paneLo; r <= paneHi; r++) {
          grid[c * nr + r] = 2;
          gground[c * nr + r] = 2;
        }
      }

      const bandOff = Math.floor(rng() * bandSlots.length);
      const bandName = state.band || 'crosses';
      const altBands = ['lattice', 'zigzag', 'road', 'crosses', 'diamondchain', 'mountain', 'chevrons', 'flowers'];
      const secondBand = altBands[mod(bandOff + 2, altBands.length)];

      drawBeadRow(grid, nc, nr, rLo, cLo, cHi, bandSlots[bandOff % bandSlots.length], 0, 2);
      drawBeadRow(grid, nc, nr, rHi, cLo, cHi, bandSlots[bandOff % bandSlots.length], 0, 2);

      if (format === 'scarf') {
        const bSpan = paneLo - rLo;
        const b1 = rLo + Math.max(6, Math.round(bSpan * 0.30));
        const b2 = rLo + Math.max(15, Math.round(bSpan * 0.72));
        drawBand(grid, nc, nr, bandName, b1, cLo, cHi, bandSlots, bandOff, state.symmetryLR, lattice);
        drawBeadRow(grid, nc, nr, Math.floor((b1 + b2) / 2), cLo, cHi, figSlots[0], 0, 2);
        drawBand(grid, nc, nr, secondBand, b2, cLo, cHi, bandSlots, bandOff + 1, state.symmetryLR, lattice);

        const top1 = state.symmetryTB ? bandName : altBands[mod(bandOff + 3, altBands.length)];
        const top2 = state.symmetryTB ? secondBand : altBands[mod(bandOff + 4, altBands.length)];
        drawBand(grid, nc, nr, top1, nr - 1 - b1, cLo, cHi, bandSlots, bandOff, state.symmetryLR, lattice);
        drawBeadRow(grid, nc, nr, nr - 1 - Math.floor((b1 + b2) / 2), cLo, cHi, figSlots[0], 0, 2);
        drawBand(grid, nc, nr, top2, nr - 1 - b2, cLo, cHi, bandSlots, bandOff + 1, state.symmetryLR, lattice);
      } else if (format === 'panel') {
        const lowBandY = Math.floor((rLo + 1 + paneLo) / 2);
        const hiBandY = nr - 1 - lowBandY;
        drawBand(grid, nc, nr, bandName, lowBandY, cLo, cHi, bandSlots, bandOff, state.symmetryLR, lattice);
        drawBand(grid, nc, nr, state.symmetryTB ? bandName : secondBand, hiBandY, cLo, cHi, bandSlots,
          state.symmetryTB ? bandOff : bandOff + 1, state.symmetryLR, lattice);
      }

      drawBeadRow(grid, nc, nr, paneLo, cLo, cHi, figSlots[0], figSlots[1 % figSlots.length], 2);
      drawBeadRow(grid, nc, nr, paneHi, cLo, cHi, figSlots[0], figSlots[1 % figSlots.length], 2);

      legacyCentre();
    }
  }

  let warpUpperCol = null;
  let warpLowerCol = null;
  let warpJacquardPreset = null;
  if (technique === 'warp_jacquard') {
    const presetId = state.warpJacquardPreset || 'festival_dual';
    const preset = WARP_JACQUARD_PRESETS.find((p) => p.id === presetId) || WARP_JACQUARD_PRESETS[0];
    warpJacquardPreset = preset.id;
    warpUpperCol = new Int16Array(nc);
    warpLowerCol = new Int16Array(nc);

    const upperCache = {};
    const lowerCache = {};
    const getUpperIdx = (hex) => {
      const k = String(hex).toUpperCase();
      if (upperCache[k]) return upperCache[k];
      const idx = pushCol(hexToRgb(k), 2);
      isGround[idx] = 0;
      upperCache[k] = idx;
      return idx;
    };
    const getLowerIdx = (hex) => {
      const k = String(hex).toUpperCase();
      if (lowerCache[k]) return lowerCache[k];
      const idx = pushCol(hexToRgb(k), 0);
      isGround[idx] = 1;
      lowerCache[k] = idx;
      return idx;
    };

    const halfSpan = Math.ceil(nc / 2);
    const totalWeight = preset.zones.reduce((acc, z) => acc + z.weight, 0);
    for (let c = 0; c < halfSpan; c++) {
      const frac = c / Math.max(1, halfSpan);
      let acc = 0;
      let zone = preset.zones[preset.zones.length - 1];
      for (let zi = 0; zi < preset.zones.length; zi++) {
        acc += preset.zones[zi].weight / totalWeight;
        if (frac < acc) { zone = preset.zones[zi]; break; }
      }
      const upIdx = getUpperIdx(zone.upper);
      const loIdx = getLowerIdx(zone.lower);
      warpUpperCol[c] = upIdx;
      warpLowerCol[c] = loIdx;
      const mc = nc - 1 - c;
      warpUpperCol[mc] = upIdx;
      warpLowerCol[mc] = loIdx;
    }

    for (let c = 0; c < nc; c++) {
      const upIdx = warpUpperCol[c];
      const loIdx = warpLowerCol[c];
      warpCol[c] = loIdx;
      for (let r = 0; r < nr; r++) {
        const idx = c * nr + r;
        const cur = grid[idx];
        const isPat = (cur > 0 && !isGround[cur]) || warpDyed[idx] > 0;
        gground[idx] = loIdx;
        warpDyed[idx] = 0;
        grid[idx] = isPat ? upIdx : loIdx;
      }
    }
  }

  const rowEdgeCol = new Int16Array(nr).fill(1);
  for (let r = 0; r < nr; r++) {
    let picked = 1;
    const cSampleA = Math.min(nc - 1, cLo + 2);
    const cSampleB = Math.max(0, cHi - 3);
    const vA = grid[cSampleA * nr + r];
    const vB = grid[cSampleB * nr + r];
    if (vA > 0 && !isGround[vA] && vA === vB) {
      picked = vA;
    } else if (warpDyed[cSampleA * nr + r] > 0) {
      picked = warpDyed[cSampleA * nr + r];
    } else {
      picked = gground[cSampleA * nr + r] || 1;
    }
    rowEdgeCol[r] = picked;
  }

  const resolvedFringeDir = state.fringeDir || (
    format === 'heritage_skirt' ? 'horizontal' : (format === 'belt' ? (weaveDir === 'horizontal' ? 'horizontal' : 'vertical') : 'vertical')
  );

  return {
    nc, nr, grid, gground, warpDyed, warpCol, warpUpperCol, warpLowerCol, warpJacquardPreset, rowEdgeCol, colours, isGround, colourSlotMap,
    lattice, technique, weaveDir, format, symmetryTB: !!state.symmetryTB, symmetryLR: !!state.symmetryLR,
    figureCells, paletteId: pal.id, paneLo: rLo, paneHi: rHi, seed,
    layout: layoutInfo,
    fiberProfile: state.fiberProfile || 'handspun',
    yarnSlotOrder: Array.isArray(state.yarnSlotOrder) ? state.yarnSlotOrder.slice() : [0, 1, 2, 3, 4],
    headingRows,
    fringeDir: resolvedFringeDir,
    twinedCord: {
      orientation: resolvedFringeDir === 'horizontal' ? 'vertical' : 'horizontal',
      // on the patch in the two plain rows outside the border, on the belt in the edge row
      // (before the first chain row): the cord never crosses the pattern
      rowBottom: format === 'panel' ? 0.5 : (format === 'belt' ? 0 : headingRows),
      rowTop: format === 'panel' ? nr - 1.5 : (format === 'belt' ? nr - 1 : nr - headingRows - 1),
      colLeft: Math.max(2, cLo - 1),
      colRight: Math.min(nc - 3, cHi),
      colA: cordRgbA,
      colB: cordRgbB
    }
  };
}

function buildWarpJacquardColumnHexes(nc, presetId) {
  const preset = WARP_JACQUARD_PRESETS.find((p) => p.id === presetId) || WARP_JACQUARD_PRESETS[0];
  const upperHex = new Array(nc);
  const lowerHex = new Array(nc);
  const halfSpan = Math.ceil(nc / 2);
  const totalWeight = preset.zones.reduce((acc, z) => acc + z.weight, 0);
  for (let c = 0; c < halfSpan; c++) {
    const frac = c / Math.max(1, halfSpan);
    let acc = 0;
    let zone = preset.zones[preset.zones.length - 1];
    for (let zi = 0; zi < preset.zones.length; zi++) {
      acc += preset.zones[zi].weight / totalWeight;
      if (frac < acc) { zone = preset.zones[zi]; break; }
    }
    upperHex[c] = zone.upper;
    lowerHex[c] = zone.lower;
    const mc = nc - 1 - c;
    upperHex[mc] = zone.upper;
    lowerHex[mc] = zone.lower;
  }
  return { preset, upperHex, lowerHex };
}

function composeSingleMotif(motif, paletteId, opts = {}) {
  const pal = PALETTES[paletteId] || PALETTES.cobalt;
  const technique = opts.technique === 'warp_jacquard' ? 'warp_jacquard' : 'brocade';
  const lattice = technique === 'warp_jacquard' ? 'square' : (opts.lattice || 'pinzi');
  const brushHexes = getPaletteBrushHexes(pal);
  const paneRgb = hexToRgb(brushHexes[0]);
  const figThreads = applyYarnSlotOrder(brushHexes.slice(1), opts.yarnSlotOrder).map(hexToRgb);

  const colours = [[0, 0, 0], paneRgb];
  const isGround = new Uint8Array(64);
  isGround[1] = 1;
  const figSlots = [];
  for (let i = 0; i < figThreads.length; i++) {
    colours.push(figThreads[i]);
    figSlots.push(colours.length - 1);
  }

  const pad = opts.pad !== undefined ? opts.pad : 2;
  const nc = motif.w + pad * 2;
  const nr = motif.h + pad * 2;
  const grid = new Int16Array(nc * nr).fill(1);
  const gground = new Int16Array(nc * nr).fill(1);
  const warpDyed = new Int16Array(nc * nr);
  const warpCol = new Int16Array(nc).fill(1);

  stampMotif(grid, nc, nr, motif, Math.floor(nc / 2), Math.floor(nr / 2), figSlots, {
    lattice, flipX: false, skewTest: !!opts.skewTest
  });

  let warpUpperCol = null;
  let warpLowerCol = null;
  let warpJacquardPreset = null;
  if (technique === 'warp_jacquard') {
    const map = buildWarpJacquardColumnHexes(nc, opts.warpJacquardPreset || 'festival_dual');
    warpJacquardPreset = map.preset.id;
    warpUpperCol = new Int16Array(nc);
    warpLowerCol = new Int16Array(nc);
    const upCache = {};
    const loCache = {};
    const getUp = (hex) => {
      const k = String(hex).toUpperCase();
      if (upCache[k]) return upCache[k];
      colours.push(hexToRgb(k));
      const idx = colours.length - 1;
      isGround[idx] = 0;
      upCache[k] = idx;
      return idx;
    };
    const getLo = (hex) => {
      const k = String(hex).toUpperCase();
      if (loCache[k]) return loCache[k];
      colours.push(hexToRgb(k));
      const idx = colours.length - 1;
      isGround[idx] = 1;
      loCache[k] = idx;
      return idx;
    };
    for (let c = 0; c < nc; c++) {
      const upIdx = getUp(map.upperHex[c]);
      const loIdx = getLo(map.lowerHex[c]);
      warpUpperCol[c] = upIdx;
      warpLowerCol[c] = loIdx;
      warpCol[c] = loIdx;
      for (let r = 0; r < nr; r++) {
        const idx = c * nr + r;
        const cur = grid[idx];
        const isPat = cur > 0 && !isGround[cur];
        gground[idx] = loIdx;
        grid[idx] = isPat ? upIdx : loIdx;
      }
    }
  }

  return {
    nc, nr, grid, gground, warpDyed, warpCol, warpUpperCol, warpLowerCol, warpJacquardPreset, colours, isGround,
    lattice, technique, format: 'single', paletteId: pal.id, paneLo: 0, paneHi: nr - 1, seed: opts.seed || 21
  };
}

function isTie(c, r, L, pattern) {
  if (pattern === 'none') return false;
  const period = L + 1;
  if (pattern === 'tabby') return ((c + r) & 1) === 0;
  if (pattern === 'satin') {
    const step = (period & 1) === 1 ? 2 : 3;
    return (c + r * step) % period === 0;
  }
  return (c + r) % period === 0;
}

/**
 * Symmetric palindrome binding points along one float (cells a..b of row r).
 * Mirrors left-to-right about the float's centre (tie-symmetry=mirror).
 */
function symmetricTies(a, b, r, maxFloat, pattern) {
  if (!(maxFloat > 0) || b - a + 1 <= maxFloat) return [];
  const s = a + b;
  const left = [];
  let seg = a;
  for (let t = a + 1; 2 * t <= s; t++) {
    const u = (Math.abs(2 * t - s) + 1) >> 1;
    const nat = t - seg >= 2 && isTie(u, r, maxFloat, pattern);
    if (nat || t - seg >= maxFloat) {
      left.push(t);
      seg = t + 1;
    }
  }
  const tl = left.length ? left[left.length - 1] : a - 1;
  const gap = (s - tl) - tl - 1;
  const mid = [];
  if (gap > maxFloat) {
    if ((s & 1) === 0) {
      mid.push(s / 2);
    } else {
      let best = 0, bestLen = Infinity;
      for (let k = Math.max(1, a + 1 - tl); 2 * k <= gap; k++) {
        const len = Math.max(k - 1, gap - 2 * k);
        if (len < bestLen) { best = k; bestLen = len; }
      }
      if (best) mid.push(tl + best, s - tl - best);
    }
  }
  const out = new Set(left);
  for (const t of mid) out.add(t);
  for (const t of left) out.add(s - t);
  return Array.from(out).sort((x, y) => x - y);
}

/**
 * Weave a composed grid into floats, binding points, back-of-cloth carries/turns,
 * pattern rods, and weavability screening metrics (librocade v3.4-v3.6 parity).
 *
 * Key v3.4+ loom physics:
 *   * On Pinzi (品字格), every brick is an independent pattern float bound at both ends
 *     (longest=1 stitch, brick-aspect=2.0 default or 1.55 for skirt cloths).
 *   * On Square backstrap brocade, warp-aspect=0.78, horizontal floats bound by twill.
 *   * On Warp Jacquard (经线提花), floats run vertically along the warp (axis='v').
 *   * Under top-bottom symmetry, row indices fold so mirrored picks reuse the same pattern rods.
 */
function weavePanel(panel, userOpts = {}) {
  const technique = userOpts.technique || panel.technique || 'brocade';
  const isEmbroidery = technique === 'embroidery';
  const isWarpJacquard = technique === 'warp_jacquard';
  const isPinzi = !isEmbroidery && !isWarpJacquard && panel.lattice === 'pinzi';
  const maxFloat = (isEmbroidery || isWarpJacquard) ? 3 : (userOpts.maxFloat !== undefined ? userOpts.maxFloat : 3);
  const tiePattern = (isEmbroidery || isWarpJacquard) ? 'none' : (userOpts.tiePattern || 'twill');
  const backCarry = isEmbroidery ? 0 : (userOpts.backCarry !== undefined ? userOpts.backCarry : 12);
  const stitch = userOpts.stitch || 2;
  const symmetryTB = userOpts.symmetryTB !== undefined ? !!userOpts.symmetryTB : !!panel.symmetryTB;

  // Match librocade v3.4/v3.5 physical aspect ratios:
  //   * pinzi: brick-aspect=2.0 (1.55 for skirt cloths per Appendix A.3)
  //   * square backstrap brocade / warp patterning: warp-aspect=0.78
  //   * double-face embroidery: warp-aspect=1.0
  const brickAspect = userOpts.brickAspect || (panel.format === 'heritage_skirt' ? 1.55 : 2.0);
  const warpAspect = userOpts.warpAspect || (
    isEmbroidery ? 1.0 : (isPinzi ? brickAspect : 0.78)
  );

  const { nc, nr, grid, isGround } = panel;
  const runs = [];
  const faceties = new Uint8Array(nc * nr);
  const backFloats = [];
  const backPasses = [];
  const backties = new Uint8Array(nc * nr);

  const sheds = new Map();
  const rodOfRow = new Int16Array(nr);
  let patternRows = 0;
  let maxColours = 0;
  let maxPasses = 0;
  let longest = 0;
  let totalTies = 0;
  let longestCarried = 0;

  // Fold row index under top-bottom symmetry so mirrored picks share binding positions & rods
  const tieRow = (r) => (symmetryTB ? Math.min(r, nr - 1 - r) : r);

  // 1a. For Warp Jacquard (经线提花), extract vertical supplementary-warp floats along columns
  if (isWarpJacquard) {
    for (let c = 0; c < nc; c++) {
      let r = 0;
      while (r < nr) {
        const ci = grid[c * nr + r];
        if (ci > 0 && !isGround[ci]) {
          const ra = r;
          while (r + 1 < nr && grid[c * nr + (r + 1)] === ci) r++;
          const ties = symmetricTies(ra, r, c, maxFloat, tiePattern);
          for (const t of ties) faceties[c * nr + t] = 1;
          totalTies += ties.length;
          let prev = ra - 1;
          for (const t of ties) { longest = Math.max(longest, t - prev - 1); prev = t; }
          longest = Math.max(longest, r - prev);
          runs.push({ axis: 'v', c, r: ra, a: ra, b: r, ci, ties });
        }
        r++;
      }
    }
  }

  // 1b. Row-wise pass: horizontal floats (for brocade/pinzi/embroidery), back carries, and pattern rods
  for (let r = 0; r < nr; r++) {
    let c = 0;
    const rowColors = new Set();
    let hasPattern = false;
    const tr = tieRow(r);

    while (c < nc) {
      const ci = grid[c * nr + r];
      if (ci > 0 && !isGround[ci]) {
        hasPattern = true;
        rowColors.add(ci);
        if (!isWarpJacquard) {
          if (isPinzi) {
            // LaTeX v3.4 Section 4.3: every pinzi brick is an independent float bound at both ends
            longest = Math.max(longest, 1);
            runs.push({ axis: 'h', r, a: c, b: c, ci, ties: [] });
          } else {
            const a = c;
            while (c + 1 < nc && grid[(c + 1) * nr + r] === ci) c++;
            const ties = symmetricTies(a, c, tr, maxFloat, tiePattern);
            for (const t of ties) faceties[t * nr + r] = 1;
            totalTies += ties.length;
            let prev = a - 1;
            for (const t of ties) { longest = Math.max(longest, t - prev - 1); prev = t; }
            longest = Math.max(longest, c - prev);
            runs.push({ axis: 'h', r, a, b: c, ci, ties });
          }
        }
      }
      c++;
    }

    // 2. Back-of-cloth discontinuous passes & carries per colour in row r
    let rowPasses = 0;
    if (!isWarpJacquard) {
      for (const ci of rowColors) {
        const spans = [];
        let k = 0;
        while (k < nc) {
          if (grid[k * nr + r] === ci) {
            const sa = k;
            while (k + 1 < nc && grid[(k + 1) * nr + r] === ci) k++;
            spans.push({ a: sa, b: k });
          }
          k++;
        }
        let curPass = null;
        for (let i = 0; i < spans.length; i++) {
          const sp = spans[i];
          if (!curPass) {
            curPass = { r, a: sp.a, b: sp.b, ci, prev: false, next: false };
            rowPasses++;
          } else if (sp.a - curPass.b - 1 <= backCarry) {
            const ba = curPass.b + 1;
            const bb = sp.a - 1;
            const gapLen = bb - ba + 1;
            if (gapLen > longestCarried) longestCarried = gapLen;
            if (bb >= ba) {
              const bties = isPinzi ? [] : symmetricTies(ba, bb, tr, maxFloat, tiePattern);
              for (const t of bties) backties[t * nr + r] = 1;
              backFloats.push({ axis: 'h', r, a: ba, b: bb, ci, ties: bties });
            }
            curPass.b = sp.b;
          } else {
            backPasses.push(curPass);
            curPass = { r, a: sp.a, b: sp.b, ci, prev: false, next: false };
            rowPasses++;
          }
        }
        if (curPass) backPasses.push(curPass);
      }
    } else if (hasPattern) {
      rowPasses = 1;
    }

    if (hasPattern) {
      patternRows++;
      if (rowColors.size > maxColours) maxColours = rowColors.size;
      if (rowPasses > maxPasses) maxPasses = rowPasses;
      let mask = '';
      for (let cc = 0; cc < nc; cc++) {
        const idx = cc * nr + r;
        const ci = grid[idx];
        if (ci > 0 && !isGround[ci]) mask += faceties[idx] ? '2' : '1';
        else mask += backties[idx] ? '3' : '0';
      }
      if (!sheds.has(mask)) sheds.set(mask, sheds.size + 1);
      rodOfRow[r] = sheds.get(mask);
    }
  }

  // Link discontinuous weft turns between adjacent rows of same colour
  let turns = 0;
  let cutends = 0;
  const byRow = new Map();
  for (const p of backPasses) {
    if (!byRow.has(p.r)) byRow.set(p.r, []);
    byRow.get(p.r).push(p);
  }
  for (const p of backPasses) {
    const nextList = byRow.get(p.r + 1);
    const hi = (p.r & 1) === 0;
    const edgeP = hi ? p.b : p.a;
    if (nextList) {
      for (const q of nextList) {
        if (q.ci !== p.ci || q.prev) continue;
        const edgeQ = hi ? q.b : q.a;
        if (Math.abs(edgeP - edgeQ) <= backCarry) {
          p.next = q;
          q.prev = true;
          turns++;
          break;
        }
      }
    }
    if (!p.next) cutends++;
    if (!p.prev) cutends++;
  }

  // Per-column & per-row subtle hand-dyed tone variation (calibrated cotton mottle & batten)
  const colTone = new Float32Array(nc);
  const rowTone = new Float32Array(nr);
  for (let c = 0; c < nc; c++) {
    colTone[c] = 1 + (hash(c, 1, panel.seed) - 0.5) * 0.028;
  }
  for (let r = 0; r < nr; r++) {
    rowTone[r] = 1 + (hash(r, 2, panel.seed) - 0.5) * 0.024;
  }

  // Optional grid-threads per pick row (1 | 2 | 3 | '1-3' matching LaTeX v3.3 Section 2.14)
  const gridThreadsOpt = userOpts.gridThreads || 1;
  const rowThreads = new Uint8Array(nr);
  for (let r = 0; r < nr; r++) {
    if (rodOfRow[r] === 0) {
      rowThreads[r] = 1;
    } else if (gridThreadsOpt === '1-3' || gridThreadsOpt === 'mixed' || gridThreadsOpt === 'auto') {
      const h = hash(r, 71, panel.seed);
      rowThreads[r] = h < 0.20 ? 1 : (h < 0.62 ? 2 : 3);
    } else {
      rowThreads[r] = Math.max(1, Math.min(3, Math.round(Number(gridThreadsOpt) || 1)));
    }
  }

  const screening = {
    ends: nc * stitch,
    picks: nr * stitch,
    rows: nr,
    patternRows,
    sheds: sheds.size,
    colours: maxColours,
    passes: maxPasses,
    floats: runs.length,
    ties: totalTies,
    longest,
    carried: longestCarried,
    backFloats: backFloats.length,
    turns,
    cutends
  };

  return {
    panel,
    technique,
    runs,
    faceties,
    backFloats: (isEmbroidery || isWarpJacquard) ? [] : backFloats,
    backPasses: (isEmbroidery || isWarpJacquard) ? [] : backPasses,
    backties,
    rodOfRow,
    rowThreads,
    colTone,
    rowTone,
    screening,
    stitch,
    brickAspect,
    warpAspect,
    maxFloat,
    tiePattern,
    fiberProfile: userOpts.fiberProfile || panel.fiberProfile || 'handspun',
    threadSize: userOpts.threadSize || 0.057,
    fringeDir: userOpts.fringeDir || panel.fringeDir || 'vertical',
    hand: userOpts.hand !== undefined ? userOpts.hand : (userOpts.material === 'plain' ? 0 : 1),
    material: userOpts.material || 'cotton'
  };
}

/**
 * Diagnostic Float Checker (read-only linear scan — never mutates stitch contours).
 * Scans contiguous same-colour pattern blocks on `panel.grid` as well as unbound float
 * segments in `woven.runs` so artisans can see both wide pattern spans and unbound floats.
 */
function scanLongFloats(woven, threshold = 5) {
  const th = Math.max(1, Math.round(Number(threshold) || 5));
  const runs = (woven && Array.isArray(woven.runs)) ? woven.runs : [];
  const panel = woven && woven.panel;
  let maxRawSpan = 0;
  let maxUnboundFloat = 0;
  const flaggedRuns = [];

  // Compute longest unbound float segment from woven.runs
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    let prev = run.a - 1;
    const ties = run.ties || [];
    let runMaxSeg = 0;
    for (let k = 0; k < ties.length; k++) {
      const segLen = ties[k] - prev - 1;
      if (segLen > runMaxSeg) runMaxSeg = segLen;
      prev = ties[k];
    }
    const tailLen = run.b - prev;
    if (tailLen > runMaxSeg) runMaxSeg = tailLen;
    if (runMaxSeg > maxUnboundFloat) maxUnboundFloat = runMaxSeg;
  }

  // Scan contiguous raw horizontal runs from panel.grid (consistent on both square & pinzi)
  if (panel && panel.grid) {
    const { nc, nr, grid, isGround } = panel;
    const isPinzi = panel.lattice === 'pinzi';
    for (let r = 0; r < nr; r++) {
      let c = 0;
      while (c < nc) {
        const ci = grid[c * nr + r];
        if (ci > 0 && !isGround[ci]) {
          const a = c;
          while (c + 1 < nc && grid[(c + 1) * nr + r] === ci) c++;
          const rawLen = c - a + 1;
          if (rawLen > maxRawSpan) maxRawSpan = rawLen;
          if (rawLen > th) {
            flaggedRuns.push({
              r,
              a,
              b: c,
              len: rawLen,
              unboundLen: isPinzi ? 1 : Math.min(rawLen, woven.maxFloat || rawLen),
              ci,
              severe: rawLen >= th + 3
            });
          }
        }
        c++;
      }
    }
  } else {
    for (let i = 0; i < runs.length; i++) {
      const run = runs[i];
      const rawLen = run.b - run.a + 1;
      if (rawLen > maxRawSpan) maxRawSpan = rawLen;
      if (rawLen > th) {
        flaggedRuns.push({
          r: run.r,
          a: run.a,
          b: run.b,
          len: rawLen,
          unboundLen: rawLen,
          ci: run.ci,
          severe: rawLen >= th + 3
        });
      }
    }
  }

  return {
    threshold: th,
    maxFloat: maxRawSpan,
    maxUnboundFloat,
    flaggedCount: flaggedRuns.length,
    flaggedRuns
  };
}

/**
 * Pinzi-aware symmetry check matching LaTeX \lisymmetry (Section 2.19 & 4.10).
 * Tests mirror (left-right), flip (top-bottom), and point (180-deg half-turn) symmetries.
 * On brick paper (pinzi), odd rows shift +0.5 brick right, so their mirror axis lies half a
 * brick left of even rows; single-cell finger slips are returned with 1-based row/col coords.
 */
function checkSymmetry(gridObj, opts = {}) {
  const byShape = opts.mode === 'shape';
  let nc, nr, pinzi, cellVal;

  if (gridObj && gridObj.grid && gridObj.nc && gridObj.nr) {
    // Whole woven panel object
    nc = gridObj.nc;
    nr = gridObj.nr;
    pinzi = opts.lattice ? opts.lattice === 'pinzi' : gridObj.lattice === 'pinzi';
    const isGround = gridObj.isGround || [];
    cellVal = (c, r) => {
      if (r < 0 || r >= nr || c < 0 || c >= nc) return 0;
      const v = gridObj.grid[c * nr + r] || 0;
      if (v <= 0 || isGround[v]) return 0;
      return byShape ? 1 : v;
    };
  } else {
    // Chart motif object { w, h, rows, nativePinzi }
    nc = gridObj.w;
    nr = gridObj.h;
    pinzi = opts.lattice ? opts.lattice === 'pinzi' : !!gridObj.nativePinzi;
    cellVal = (c, r) => {
      if (r < 0 || r >= nr || c < 0 || c >= nc) return 0;
      const v = (gridObj.rows[r] && gridObj.rows[r][c]) || 0;
      return byShape ? (v > 0 ? 1 : 0) : v;
    };
  }

  const testMirror = (m) => {
    const diffs = [];
    for (let r = 0; r < nr; r++) {
      const sum = (pinzi && (r & 1) === 1) ? (m - 1) : m;
      const maxC = (pinzi && (r & 1) === 1) ? (nc - 1) : nc;
      for (let c = 0; c < maxC; c++) {
        const mc = sum - c;
        if (cellVal(c, r) !== cellVal(mc, r)) diffs.push({ r: r + 1, c: c + 1 });
      }
    }
    return diffs;
  };

  let bestM = nc - 1;
  let bestMirror = null;
  for (let m = Math.max(0, nc - 3); m <= nc + 1; m++) {
    const d = testMirror(m);
    if (!bestMirror || d.length < bestMirror.length) {
      bestMirror = d;
      bestM = m;
    }
  }

  // Top-bottom reflection (preserving row parity on pinzi)
  const flipDiffs = [];
  for (let r = 0; r < nr; r++) {
    const mr = nr - 1 - r;
    const maxC = (pinzi && (r & 1) === 1) ? (nc - 1) : nc;
    for (let c = 0; c < maxC; c++) {
      if (cellVal(c, r) !== cellVal(c, mr)) flipDiffs.push({ r: r + 1, c: c + 1 });
    }
  }

  // 180-degree half-turn
  const pointDiffs = [];
  for (let r = 0; r < nr; r++) {
    const mr = nr - 1 - r;
    const sum = (pinzi && (r & 1) === 1) ? (bestM - 1) : bestM;
    const maxC = (pinzi && (r & 1) === 1) ? (nc - 1) : nc;
    for (let c = 0; c < maxC; c++) {
      const mc = sum - c;
      if (cellVal(c, r) !== cellVal(mc, mr)) pointDiffs.push({ r: r + 1, c: c + 1 });
    }
  }

  return {
    mirror: bestMirror.length === 0,
    mirrorAxisCol: bestM / 2 + 1,
    mirrorDiffCount: bestMirror.length,
    mirrorDiffs: bestMirror,
    flip: flipDiffs.length === 0,
    flipDiffCount: flipDiffs.length,
    point: pointDiffs.length === 0,
    pointDiffCount: pointDiffs.length
  };
}

/**
 * Workshop screening against LaTeX v3.5 bookletlimits (Section 2.19).
 * Flags practical hand-weaving risks: floats > 10 mm, > 30 pattern rods, > 6 bobbin passes/pick.
 */
function screenForLoom(woven, limits = {}) {
  const maxFloatMm = limits.maxFloatMm !== undefined ? limits.maxFloatMm : 10;
  const maxRods = limits.maxRods !== undefined ? limits.maxRods : 30;
  const maxPasses = limits.maxPasses !== undefined ? limits.maxPasses : 6;

  const s = (woven && woven.screening) || {};
  const stitchMm = (woven && woven.threadSize ? woven.threadSize : 0.057) * 10;
  const aspect = (woven && woven.warpAspect) || 1;
  const longestMm = Number(((s.longest || 1) * stitchMm * aspect).toFixed(2));
  const warnings = [];

  if (longestMm > maxFloatMm) {
    warnings.push({
      code: 'long_float',
      value: longestMm,
      limit: maxFloatMm,
      msgZh: `最长浮线 ${longestMm} mm 超过 ${maxFloatMm} mm（易勾丝）`,
      msgEn: `Longest float ${longestMm} mm exceeds ${maxFloatMm} mm (snag risk)`
    });
  }
  if ((s.sheds || 0) > maxRods) {
    warnings.push({
      code: 'many_rods',
      value: s.sheds,
      limit: maxRods,
      msgZh: `独立挑花杆 ${s.sheds} 根超过 ${maxRods} 根（建议增强对称复用）`,
      msgEn: `${s.sheds} distinct pattern rods exceed ${maxRods} (consider symmetric reuse)`
    });
  }
  if ((s.passes || 0) > maxPasses) {
    warnings.push({
      code: 'busy_pick',
      value: s.passes,
      limit: maxPasses,
      msgZh: `单行最多 ${s.passes} 次换梭超过 ${maxPasses} 次`,
      msgEn: `Busiest pick requires ${s.passes} bobbin passes (limit ${maxPasses})`
    });
  }

  return {
    longestMm,
    rods: s.sheds || 0,
    passes: s.passes || 0,
    colours: s.colours || 0,
    warnings,
    pass: warnings.length === 0
  };
}

/**
 * Port of LaTeX v3.4 \litopology (Section 5.7):
 * Checks whether the woven cloth physically hangs together via two-pass strong connectivity
 * on the warp/weft crossing digraph, and computes interlacing % and longest face floats.
 */
function checkTopology(woven) {
  const { panel, faceties, backties, stitch } = woven;
  const { nc, nr, grid, isGround, lattice } = panel;
  const b = stitch || 2;
  const ends = nc * b;
  const hb = Math.floor(b / 2);
  const pinzi = lattice === 'pinzi';

  // Build compact lift matrix: array of Uint8Array (1 = warp over weft, 0 = weft over warp)
  const picks = [];
  for (let r = 0; r < nr; r++) {
    for (let i = 0; i < b; i++) {
      const q = r * b + i;
      const row = new Uint8Array(ends);
      for (let g = 0; g < ends; g++) row[g] = (((g + q) & 1) === 0) ? 1 : 0;
      picks.push({ lift: row, isPattern: false });

      if (i === hb) {
        const rowYarns = [];
        for (let c = 0; c < nc; c++) {
          const ci = grid[c * nr + r];
          if (ci > 0 && !isGround[ci] && rowYarns.indexOf(ci) < 0) rowYarns.push(ci);
        }
        const shift = (pinzi && (r & 1) === 1) ? hb : 0;
        for (const ci of rowYarns) {
          const prow = new Uint8Array(ends);
          for (let g = 0; g < ends; g++) {
            const gs = g - shift;
            const c = Math.floor(gs / b);
            const j = gs - c * b;
            let up = 1;
            if (c >= 0 && c < nc) {
              const onface = grid[c * nr + r] === ci;
              const g0 = c * b + shift;
              const jb = b === 1 ? 0 : ((q + g0) & 1);
              const jd = b === 1 ? 0 : (1 - jb);
              if (onface) {
                if (pinzi) {
                  // Bind at brick boundary when adjacent brick shares colour
                  const nextSame = (c + 1 < nc) && grid[(c + 1) * nr + r] === ci;
                  up = (nextSame && j === b - 1) ? 1 : 0;
                } else {
                  up = (faceties[c * nr + r] && j === jb) ? 1 : 0;
                }
              } else {
                up = (backties[c * nr + r] && j === jd) ? 0 : 1;
              }
            }
            prow[g] = up;
          }
          picks.push({ lift: prow, isPattern: true });
        }
      }
    }
  }

  const nPicks = picks.length;
  const totalNodes = ends + nPicks;
  if (ends === 0 || nPicks === 0) {
    return { ends: 0, picks: 0, crossings: 0, hangs: true, lifted: 0, interlacing: 0, weftfloat: 0, warpfloat: 0 };
  }

  // BFS from warp end 0 along forward arrows (warp->pick if W=1, pick->warp if W=0)
  // and along reverse arrows (warp->pick if W=0, pick->warp if W=1).
  const bfs = (reverse) => {
    const vis = new Uint8Array(totalNodes);
    const queue = new Int32Array(totalNodes);
    let head = 0, tail = 0;
    vis[0] = 1;
    queue[tail++] = 0;
    while (head < tail) {
      const u = queue[head++];
      if (u < ends) {
        const want = reverse ? 0 : 1;
        for (let p = 0; p < nPicks; p++) {
          const v = ends + p;
          if (!vis[v] && picks[p].lift[u] === want) {
            vis[v] = 1;
            queue[tail++] = v;
          }
        }
      } else {
        const p = u - ends;
        const lift = picks[p].lift;
        const want = reverse ? 1 : 0;
        for (let g = 0; g < ends; g++) {
          if (!vis[g] && lift[g] === want) {
            vis[g] = 1;
            queue[tail++] = g;
          }
        }
      }
    }
    return tail;
  };

  const reachFwd = bfs(false);
  const reachRev = bfs(true);
  const hangs = (reachFwd === totalNodes && reachRev === totalNodes);
  const lifted = hangs ? 0 : Math.max(totalNodes - reachFwd, totalNodes - reachRev);

  // Compute interlacing ratio & longest face floats
  let changes = 0;
  let pairs = 0;
  let weftFloat = 0;
  for (let p = 0; p < nPicks; p++) {
    const lift = picks[p].lift;
    let run = 0;
    for (let g = 0; g < ends; g++) {
      if (g > 0) {
        pairs++;
        if (lift[g] !== lift[g - 1]) changes++;
      }
      if (lift[g] === 0) {
        run++;
        if (run > weftFloat) weftFloat = run;
      } else {
        run = 0;
      }
    }
  }
  let warpFloat = 0;
  for (let g = 0; g < ends; g++) {
    let run = 0;
    for (let p = 0; p < nPicks; p++) {
      const cur = picks[p].lift[g];
      if (p > 0) {
        pairs++;
        if (cur !== picks[p - 1].lift[g]) changes++;
      }
      if (cur === 1) {
        run++;
        if (run > warpFloat) warpFloat = run;
      } else {
        run = 0;
      }
    }
  }

  return {
    ends,
    picks: nPicks,
    crossings: ends * nPicks,
    hangs,
    lifted,
    interlacing: pairs > 0 ? Number(((changes / pairs) * 100).toFixed(1)) : 0,
    weftfloat: weftFloat,
    warpfloat: warpFloat
  };
}

/**
 * Generate a WIF 1.1 weaving file with compact shaft threading (default),
 * Pinzi odd-row warp-end shift & brick-boundary ties, warp colours, and physical spacing.
 * Accepts either `(woven, titleString)` or `(woven, optsObj)` for backward compatibility.
 */
function generateWif(woven, titleOrOpts = 'librocade pinzi cloth') {
  const opts = (typeof titleOrOpts === 'string') ? { title: titleOrOpts } : (titleOrOpts || {});
  const title = opts.title || 'librocade pinzi cloth';
  const author = opts.author || 'Li Brocade Studio, (c) 2026 Hasan T Abbas and Guiying (Sarah) Fu';
  const compactThreading = opts.threading !== 'straight';

  const { panel, faceties, backties, stitch, warpAspect, threadSize, rowThreads } = woven;
  const { nc, nr, grid, warpCol, colours, isGround, lattice } = panel;
  const b = stitch || 2;
  const ends = nc * b;
  const hb = Math.floor(b / 2);
  const pinzi = lattice === 'pinzi';
  const tsCm = threadSize || 0.057;
  const weftSpacing = (tsCm / b).toFixed(4);
  const warpSpacing = ((tsCm * (warpAspect || 1)) / b).toFixed(4);

  const pal = [];
  const palIdx = new Map();
  const regColor = (rgb) => {
    const key = `${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)}`;
    if (!palIdx.has(key)) { pal.push(key); palIdx.set(key, pal.length); }
    return palIdx.get(key);
  };

  const groundIdx = regColor(colours[1]);
  const weftIdx = regColor([colours[1][0] * 0.85, colours[1][1] * 0.85, colours[1][2] * 0.85]);

  // Register per-end warp colours (preserving selvedge & warp stripes)
  const warpColors = new Int32Array(ends);
  let hasMultiWarpColors = false;
  for (let c = 0; c < nc; c++) {
    const ci = (warpCol && warpCol[c]) ? warpCol[c] : 1;
    const wi = regColor(colours[ci] || colours[1]);
    if (wi !== groundIdx) hasMultiWarpColors = true;
    for (let j = 0; j < b; j++) warpColors[c * b + j] = wi;
  }

  const picks = [];
  let patternPicks = 0;
  let hasMultiThickness = false;
  for (let r = 0; r < nr; r++) {
    for (let i = 0; i < b; i++) {
      const q = r * b + i;
      const mask = new Uint8Array(ends);
      for (let g = 0; g < ends; g++) mask[g] = (((g + q) & 1) === 0) ? 1 : 0;
      picks.push({ mask, color: weftIdx, thickness: 1 });

      if (i === hb) {
        const rowYarns = [];
        for (let c = 0; c < nc; c++) {
          const ci = grid[c * nr + r];
          if (ci > 0 && !isGround[ci] && rowYarns.indexOf(ci) < 0) rowYarns.push(ci);
        }
        const shift = (pinzi && (r & 1) === 1) ? hb : 0;
        const rThick = (rowThreads && rowThreads[r]) ? rowThreads[r] : 1;
        if (rThick > 1) hasMultiThickness = true;
        for (const ci of rowYarns) {
          const yc = regColor(colours[ci]);
          const pmask = new Uint8Array(ends);
          for (let g = 0; g < ends; g++) {
            const gs = g - shift;
            const c = Math.floor(gs / b);
            const j = gs - c * b;
            let up = 1;
            if (c >= 0 && c < nc) {
              const cellCi = grid[c * nr + r];
              const onface = cellCi === ci;
              const g0 = c * b + shift;
              const jb = b === 1 ? 0 : ((q + g0) & 1);
              const jd = b === 1 ? 0 : (1 - jb);
              if (onface) {
                if (pinzi) {
                  // Symmetric brick boundary binding when adjacent brick has same yarn
                  const nextSame = (c + 1 < nc) && grid[(c + 1) * nr + r] === ci;
                  up = (nextSame && j === b - 1) ? 1 : 0;
                } else {
                  up = (faceties[c * nr + r] && j === jb) ? 1 : 0;
                }
              } else {
                up = (backties[c * nr + r] && j === jd) ? 0 : 1;
              }
            }
            pmask[g] = up;
          }
          picks.push({ mask: pmask, color: yc, thickness: rThick });
          patternPicks++;
        }
      }
    }
  }

  // Compact threading: group warp ends sharing identical lift sequences onto one shaft
  const shaftOfEnd = new Int32Array(ends);
  let nShafts = ends;
  if (compactThreading) {
    const colKeyMap = new Map();
    const nPicks = picks.length;
    for (let g = 0; g < ends; g++) {
      let sig = '';
      for (let p = 0; p < nPicks; p++) sig += picks[p].mask[g] ? '1' : '0';
      if (!colKeyMap.has(sig)) colKeyMap.set(sig, colKeyMap.size + 1);
      shaftOfEnd[g] = colKeyMap.get(sig);
    }
    nShafts = colKeyMap.size;
  } else {
    for (let g = 0; g < ends; g++) shaftOfEnd[g] = g + 1;
  }

  // Build per-pick shaft lift lists
  const liftLines = [];
  for (let p = 0; p < picks.length; p++) {
    const mask = picks[p].mask;
    const liftedShafts = new Set();
    for (let g = 0; g < ends; g++) {
      if (mask[g]) liftedShafts.add(shaftOfEnd[g]);
    }
    const sorted = Array.from(liftedShafts).sort((a, b2) => a - b2);
    liftLines.push(`${p + 1}=${sorted.join(',')}`);
  }

  const contents = [
    'TEXT=true',
    'NOTES=true',
    'WEAVING=true',
    'WARP=true',
    'WEFT=true',
    'COLOR PALETTE=true',
    'COLOR TABLE=true',
    'THREADING=true',
    'LIFTPLAN=true',
    'WEFT COLORS=true'
  ];
  if (hasMultiWarpColors) contents.push('WARP COLORS=true');
  if (hasMultiThickness) contents.push('WEFT THICKNESS=true');

  const out = [
    '[WIF]',
    'Version=1.1',
    'Date=April 20, 1997',
    'Developers=wif@mhsoft.com',
    'Source Program=librocade-mp',
    'Source Version=3.5',
    '',
    '[CONTENTS]',
    ...contents,
    '',
    '[TEXT]',
    `Title=${title}`,
    `Author=${author}`,
    '',
    '[NOTES]',
    `1=Generated by Li Brocade Studio (librocade v3.5 parity), ${nc}x${nr} stitches.`,
    pinzi
      ? `2=Lattice: pinzi (brick-aspect=${(warpAspect || 2).toFixed(2)}; odd rows shifted by ${hb} warp end; independent brick ties).`
      : `2=Lattice: square (warp-aspect=${(warpAspect || 0.78).toFixed(2)}).`,
    `3=${patternPicks} supplementary pattern picks interleaved with warp-faced plain weave; ${nShafts} ${compactThreading ? 'compact' : 'straight'} shafts.`,
    '',
    '[WEAVING]',
    `Shafts=${nShafts}`,
    `Treadles=${nShafts}`,
    'Rising Shed=true',
    '',
    '[WARP]',
    `Threads=${ends}`,
    `Color=${groundIdx}`,
    'Units=Centimeters',
    `Spacing=${warpSpacing}`,
    '',
    '[WEFT]',
    `Threads=${picks.length}`,
    `Color=${weftIdx}`,
    'Units=Centimeters',
    `Spacing=${weftSpacing}`,
    '',
    '[COLOR PALETTE]',
    `Entries=${pal.length}`,
    'Range=0,255',
    '',
    '[COLOR TABLE]',
    ...pal.map((c, idx) => `${idx + 1}=${c}`),
    '',
    '[THREADING]',
    ...Array.from({ length: ends }, (_, g) => `${g + 1}=${shaftOfEnd[g]}`),
    '',
    '[LIFTPLAN]',
    ...liftLines,
    '',
    '[WEFT COLORS]',
    ...picks.map((p, idx) => `${idx + 1}=${p.color}`)
  ];

  if (hasMultiWarpColors) {
    out.push('', '[WARP COLORS]', ...Array.from({ length: ends }, (_, g) => `${g + 1}=${warpColors[g]}`));
  }
  if (hasMultiThickness) {
    out.push('', '[WEFT THICKNESS]', ...picks.map((p, idx) => `${idx + 1}=${p.thickness}`));
  }
  return out.join('\r\n') + '\r\n';
}

const LATEX_PALETTES = ['traditional', 'indigo', 'madder', 'earth', 'sea', 'ink', 'navy', 'pcb', 'olive',
  'cotton', 'cobalt', 'jade', 'gilt', 'peacock', 'ember', 'orchid', 'neon', 'porcelain', 'vermilion',
  'terracotta', 'hainan-indigo', 'hainan-ochre', 'hainan-forest', 'hainan-festival', 'hainan-neon'];

// Centre fields of the app that librocade does not have, written out as stitch shaders
// (\DeclareLiShader): x, y, i, j are stitches from the middle of the pane.
const LATEX_FIELDS = {
  key: (d) => {
    const p = d === 'rich' ? 10 : (d === 'sparse' ? 16 : 12);
    return [
      `  local p, hp = ${p}, ${Math.floor(p / 2)}`,
      '  local tx, ty = floor((i + hp) / p), floor((j + hp) / p)',
      '  local u, v = mod(i + hp, p), mod(j + hp, p)',
      '  if mod(tx, 2) == 1 then u = p - 1 - u end',
      '  if mod(ty, 2) == 1 then v = p - 1 - v end',
      '  local ring = min(u, v, p - 1 - u, p - 1 - v)',
      '  local wall = mod(ring, 2) == 0',
      '  if ring == 0 and u == 0 and v == 1 then wall = false end',
      '  if ring == 2 and u == p - 3 and v == 2 then wall = false end',
      '  if ring == 1 and u == 1 and v == 2 then wall = true end',
      '  if ring == 3 and u == p - 4 and v == 3 then wall = true end',
      '  if not wall then return 0 end',
      '  if ring == floor((p - 1) / 2) then return 3 end',
      '  return 1 + mod(tx + ty, 2)'
    ];
  },
  waves: (d) => {
    const px = d === 'rich' ? 12 : (d === 'sparse' ? 20 : 16);
    const amp = d === 'rich' ? 3 : (d === 'sparse' ? 6 : 4);
    const h = Math.floor(px / 2);
    const q = Math.max(1, Math.floor(h / 2));
    const per = 2 * amp + 2;
    return [
      `  local w = floor((abs(mod(i + ${h}, ${px}) - ${h}) - ${q}) * ${amp} / ${q} + 0.5)`,
      `  local b = mod(j - w, ${per})`,
      '  if b == 0 then return 1 end',
      '  if b == 2 then return 2 end',
      '  if b == 4 then return 3 end',
      ...(per >= 8 ? ['  if b == 6 then return 1 end'] : []),
      '  return 0'
    ];
  },
  stones: (d, symLR) => {
    const step = d === 'rich' ? 11 : (d === 'sparse' ? 18 : 14);
    return [
      `  local d1, d2, id = voronoi(${symLR ? 'abs(x)' : 'x'}, y, ${step}, "l1", P.seed)`,
      '  if d2 - d1 <= 1.25 then return 1 end',
      '  if d1 <= 2.2 or mod(floor(d1), 3) == 0 then return 1 + mod(id, P.n) end',
      '  return 0'
    ];
  }
};

/** The rows of a chart, top row first, with at most four symbols (librocade has a to d). */
function chartForLatex(motif, brushHexes) {
  const used = [];
  for (const row of motif.rows) {
    for (let c = 0; c < motif.w; c++) {
      const v = row[c] || 0;
      if (v > 0 && used.indexOf(v) < 0) used.push(v);
    }
  }
  used.sort((x, y) => x - y);
  const hexOf = (v) => brushHexes[(v - 1) % brushHexes.length] || '#000000';
  // a fifth colour is woven with the most similar of the others
  const same = new Map();
  while (used.length > 4) {
    let best = null;
    for (let i = 0; i < used.length; i++) {
      for (let j = i + 1; j < used.length; j++) {
        const x = hexToRgb(hexOf(used[i])), y = hexToRgb(hexOf(used[j]));
        const d = (x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2;
        if (!best || d < best.d) best = { d, keep: used[i], drop: used[j] };
      }
    }
    same.set(best.drop, best.keep);
    used.splice(used.indexOf(best.drop), 1);
  }
  const syms = 'abcd';
  const symOf = (v) => {
    if (!v) return '.';
    while (same.has(v)) v = same.get(v);
    return syms[used.indexOf(v)];
  };
  const rows = [];
  for (let r = motif.h - 1; r >= 0; r--) {
    let line = '';
    for (let c = 0; c < motif.w; c++) line += symOf(motif.rows[r][c] || 0);
    rows.push(line);
  }
  const colours = {};
  used.forEach((v, k) => { colours[syms[k]] = hexOf(v).replace('#', '').toUpperCase(); });
  return { rows, colours, merged: same.size > 0 };
}

/**
 * The \librocade call that weaves the same cloth in LuaLaTeX (v3.5/v3.6): size, thread,
 * lattice, bands and motifs, and the rows and motif size that the app chose for this thread
 * size (librocade itself keeps every row at every thread size). Custom motifs are written as
 * \DeclareLiChartFigure.
 */
function generateLatex(state, customMotif) {
  const fmt = state.format === 'belt' ? 'belt' : 'panel';
  const sym = state.symmetryLR && state.symmetryTB
    ? 'both'
    : (state.symmetryLR ? 'left-right' : (state.symmetryTB ? 'top-bottom' : 'none'));
  const ts = Number(state.threadSize) || 1 / 17.5;
  const grids = { fine: 1 / 24, standard: 1 / 17.5, coarse: 1 / 12 };
  const gridName = Object.keys(grids).find((g) => Math.abs(ts - Math.round(grids[g] * 1000) / 1000) < 0.0006);
  const cm = state.centreMode || (state.ikat ? 'ikat' : 'figures');
  const tech = state.technique === 'embroidery'
    ? 'embroidery'
    : (state.technique === 'warp_jacquard' ? 'warp patterning' : (state.lattice !== 'square' ? 'single-face' : 'brocade'));
  const density = state.fieldDensity === 'dense' ? 'rich' : (state.fieldDensity || 'medium');
  const lattice = (tech === 'embroidery' || tech === 'warp patterning' || state.lattice === 'square') ? 'square' : 'pinzi';
  const hex = (h) => String(h).replace('#', '').toUpperCase();

  let pre = '';
  let palKey = String(state.palette || 'hainan_indigo').replace(/_/g, '-');
  const pal = PALETTES[state.palette] || PALETTES.hainan_indigo;
  const order = Array.isArray(state.yarnSlotOrder) ? state.yarnSlotOrder : [];
  const swapped = order.some((v, i) => v !== i);
  if (LATEX_PALETTES.indexOf(palKey) < 0 || swapped) {
    const threads = swapped ? applyYarnSlotOrder(pal.threads, order) : pal.threads;
    pre += `\\DeclareLiPalette{app}{${hex(pal.ground)}}{${threads.map(hex).join(',')}}\n`;
    palKey = 'app';
  }

  const latexBand = (b) => {
    if (b === 'none') return 'none';
    const id = b === 'zigzag' ? 'wave' : (b || 'wave');
    return LIBROCADE_BANDS.indexOf(id) >= 0 ? id : null;
  };
  const band = latexBand(state.band);
  const upper = state.symmetryTB ? band : (latexBand(state.upperBand || state.band));

  // librocade gives a dark palette a near-black pane (40 % of the ground); the app's palettes
  // may set the pane themselves
  const groundRgb = hexToRgb(pal.ground);
  const paneRgb = hexToRgb(pal.paneGround || pal.ground);
  const gray = 0.3 * groundRgb[0] + 0.59 * groundRgb[1] + 0.11 * groundRgb[2];
  const autoRgb = gray < 0.5 ? groundRgb.map((v) => v * 0.4) : groundRgb;
  const ownPane = autoRgb.some((v, k) => Math.abs(v - paneRgb[k]) > 0.02);
  if (ownPane) pre += `\\definecolor{appcentre}{HTML}{${hex(pal.paneGround || pal.ground)}}\n`;

  const parts = [];
  if (fmt === 'belt') parts.push('layout=belt');
  else parts.push('width=12cm', 'height=8cm');
  parts.push(gridName ? `grid=${gridName}` : `stitch size=${ts.toFixed(3)}cm`);
  parts.push(`lattice=${lattice}`);
  if (tech !== 'brocade') parts.push(`technique=${tech}`);
  parts.push('material=cotton', 'grain-shape=pill');
  parts.push(`palette=${palKey}`);
  if (ownPane) parts.push('centre ground=appcentre');
  parts.push(`seed=${state.seed || 21}`, `symmetry=${sym}`);
  if (state.symmetryTB) parts.push('top-bottom=structural');
  if (state.fringeDir === 'none') parts.push('fringe=none');

  const seqIn = Array.isArray(state.figureSequence) && state.figureSequence.length > 0
    ? state.figureSequence
    : [state.figure || 'deer'];
  const usesCustom = !!customMotif && (seqIn.indexOf('custom') >= 0 || state.figure === 'custom');
  let seq = usesCustom && state.customLayout === 'hero'
    ? ['custom']
    : (usesCustom && seqIn.indexOf('custom') < 0 ? ['custom'] : seqIn);

  if (fmt === 'panel') {
    // one motif alone is repeated in four cells, as the app does
    if (seq.length === 1 && !(usesCustom && state.customLayout === 'hero')) {
      seq = new Array(state.nCells || 4).fill(seq[0]);
    }
    if (density !== 'medium') parts.push(`density=${density}`);
    // the rows that the app keeps at this thread size
    const wanted = {
      layoutBudget: state.layoutBudget || 'auto',
      border: state.border || 'dotted',
      chainRows: state.chainRows || (density === 'rich' ? 'both' : (density === 'sparse' ? 'none' : 'inner')),
      dividers: state.dividers !== false,
      paneEdge: state.paneEdge || (density === 'sparse' ? 'none' : 'teeth')
    };
    const stc = exactStitchCm(ts);
    const { nc, nr } = clothStitches(12, 8, ts, lattice);
    const hasLow = state.band !== 'none';
    const hasHigh = (state.symmetryTB ? state.band : (state.upperBand || state.band)) !== 'none';
    const eff = resolveLayoutBudget(wanted, nr, hasLow, hasHigh);
    if (cm !== 'figures') eff.paneEdge = 'none';
    const own = { sparse: ['none', 'none'], medium: ['inner', 'teeth'], rich: ['both', 'teeth'] }[density] || ['inner', 'teeth'];
    if (eff.border !== 'dotted') parts.push(`border=${eff.border}`);
    if (eff.chainRows !== own[0]) parts.push(`chain rows=${eff.chainRows}`);
    if (!eff.dividers) parts.push('dividers=false');
    if (eff.paneEdge !== own[1]) parts.push(`pane edge=${eff.paneEdge}`);
    if (band) parts.push(`lower band=${band}`);
    if (upper) parts.push(`upper band=${upper}`);

    if (cm === 'figures') {
      const paneRows = nr - layoutSide(eff, hasLow).used - layoutSide(eff, hasHigh).used;
      const edgeRows = eff.paneEdge !== 'none' ? 5 : 1;
      const figx = lattice === 'pinzi' ? 2 : 1;
      const cellW = (nc - 2 * Math.min(5, Math.floor(nc / 4))) / seq.length;
      const u = figureUnit(wanted.layoutBudget, paneRows, edgeRows, cellW, figx, stc, state.figureScale || 1);
      const raw = librocadeUnit(paneRows, edgeRows, cellW, figx, stc);
      parts.push(`figure sequence={${seq.join(', ')}}`);
      // librocade rounds (figure scale x its own unit) to stitches: this gives the app's unit
      if (Math.max(1, Math.round(raw)) !== u) parts.push(`figure scale=${(u / raw).toFixed(3)}`);
      if (state.paneSeeds || density === 'rich') {
        if (density !== 'rich') parts.push('pane seeds=true');
        parts.push(`seed spacing=${Math.max(10, 2 * Math.round(1.7 * u))}`);
      }
      if (state.separator && state.separator !== 'diamonds') parts.push(`separator=${state.separator}`);
    }
  } else {
    if (state.border && state.border !== 'dotted') parts.push(`border=${state.border}`);
    if (state.beltSeparator && state.beltSeparator !== 'triple') parts.push(`belt separator=${state.beltSeparator}`);
    if (cm === 'figures') {
      parts.push(`figure sequence={${seq.join(', ')}}`);
      if (state.figureScale && state.figureScale !== 1) parts.push(`figure scale=${state.figureScale}`);
    }
  }

  if (cm === 'medallions') {
    parts.push('centre=medallions');
  } else if (LATEX_FIELDS[cm]) {
    pre += `\\DeclareLiShader{field:app${cm}}{\n${LATEX_FIELDS[cm](density, !!state.symmetryLR).join('\n')}\n}\n`;
    parts.push('centre=field', `field=field:app${cm}`);
  } else if (cm !== 'figures') {
    parts.push('centre=field', `field=${cm}`);
  }

  let code = `% ${ATTRIBUTION_EN}\n% The same cloth as in the mini program, for librocade 3.5 or later.\n`;
  if (state.band && !band) {
    code += `% The app's "${state.band}" band is not one of librocade's; its bands are wave, lattice,\n% road, mountain and frogs.\n`;
  }
  code += pre;
  if (usesCustom && cm === 'figures') {
    const brush = applyYarnSlotOrder(getPaletteBrushHexes(pal).slice(1), state.yarnSlotOrder);
    const chart = chartForLatex(customMotif, brush);
    if (chart.merged) {
      code += '% A chart in librocade has four colours: the two most alike of the five are one here.\n';
    }
    const cols = Object.keys(chart.colours).map((k) => `${k}=${chart.colours[k]}`).join(', ');
    code += `\\DeclareLiChartFigure[lattice=${customMotif.nativePinzi ? 'pinzi' : 'square'}, category=original, colours={${cols}}]{custom}{\n  ${chart.rows.join(',\n  ')}\n}\n`;
  }

  // the % keeps the line end out of the first option (librocade reads a leading space into
  // the first key's name)
  code += `\\librocade[%\n  ${parts.join(',\n  ')}\n]`;
  return code;
}

/**
 * Generate a lossless librocade-recipe v1 JSON file (Section 6.5 & 6.6)
 * directly importable into LuaLaTeX via \liimport{...} or \librocade[recipe=...].
 */
function generateRecipeJson(state, customMotif, meta = {}) {
  const pal = PALETTES[state.palette] || PALETTES.hainan_indigo || PALETTES.cobalt;
  const palName = `mp-${String(pal.id || 'custom').replace(/_/g, '-')}`;
  const lattice = state.lattice === 'square' ? 'square' : 'pinzi';
  const recipe = {
    format: 'librocade-recipe',
    format_version: 1,
    librocade: '3.5.0',
    title: meta.title || 'Li Brocade Studio Design',
    palettes: {
      [palName]: {
        ground: pal.ground,
        threads: pal.threads.slice()
      }
    },
    charts: {},
    options: {
      palette: palName,
      lattice,
      layout: state.format === 'belt' ? 'belt' : 'panel',
      width: `${meta.widthCm || (state.format === 'belt' ? 4 : 12)}cm`,
      height: `${meta.heightCm || (state.format === 'belt' ? 24 : 8)}cm`,
      'stitch-size': `${(Number(state.threadSize) || 0.057).toFixed(3)}cm`,
      seed: state.seed || 21,
      symmetry: state.symmetryLR && state.symmetryTB
        ? 'both'
        : (state.symmetryLR ? 'left-right' : (state.symmetryTB ? 'top-bottom' : 'none'))
    }
  };

  if (customMotif && Array.isArray(customMotif.rows)) {
    const chart = chartForLatex(customMotif, applyYarnSlotOrder(getPaletteBrushHexes(pal).slice(1), state.yarnSlotOrder));
    const chartId = String(meta.chartId || 'custom-motif').replace(/[^a-zA-Z0-9-]/g, '-');
    recipe.charts[chartId] = {
      lattice: customMotif.nativePinzi ? 'pinzi' : 'square',
      category: meta.category || 'original',
      creator: meta.creator || 'Artisan',
      colours: chart.colours,
      rows: chart.rows
    };
    recipe.options['figure-sequence'] = [chartId];
  } else if (Array.isArray(state.figureSequence) && state.figureSequence.length > 0) {
    recipe.options['figure-sequence'] = state.figureSequence.slice();
  }

  return JSON.stringify(recipe, null, 2) + '\n';
}

/**
 * Generate a standalone vector SVG of the woven cloth (librocade v3.5 pill-grain matte parity):
 *   * Rounded cotton grains (grain-shape=pill, grain-roundness=0.45) — zero dark cell-grid lines
 *   * Subtle hand=1 end/height irregularity & bobbin dye-lot modulation
 *   * Fine warp-faced ground ends with subtle mottle & directional relief shadows
 *   * Optional 1 cm physical scale bar
 */
function generateSvg(woven, title = 'Li Brocade Pinzi Cloth', opts = {}) {
  const { panel, runs, colTone, rowTone, stitch, warpAspect, threadSize } = woven;
  const { nc, nr, gground, warpDyed, colours, lattice } = panel;
  const isWarpJacquard = (woven.technique || panel.technique) === 'warp_jacquard';
  const pinzi = !isWarpJacquard && lattice === 'pinzi';
  const b = stitch || 2;
  const Py = opts.scale || 12;
  const Px = Py * (warpAspect || (pinzi ? 2 : 0.78));
  const W = nc * Px;
  const H = nr * Py;
  const pad = opts.padding !== undefined ? opts.padding : 10;
  const showScaleBar = opts.scaleBar === true;
  const scaleBarH = showScaleBar ? 22 : 0;
  const svgW = Math.round(W + pad * 2);
  const svgH = Math.round(H + pad * 2 + scaleBarH);
  const hand = opts.hand !== undefined ? opts.hand : (woven.hand !== undefined ? woven.hand : 1);
  const roundFrac = opts.grainRoundness !== undefined ? opts.grainRoundness : 0.45;
  const coverAlong = isWarpJacquard ? 0.92 : (pinzi ? 0.84 : 0.86);
  const coverAcross = isWarpJacquard ? 0.86 : (pinzi ? 0.86 : 0.88);

  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">`,
    `  <title>${String(title).replace(/[<>&"]/g, '')}</title>`,
    `  <desc>${ATTRIBUTION_EN.replace(/[<>&"]/g, '')} (librocade 3.5 matte cotton pill-grains)</desc>`,
    '  <defs>',
    `    <clipPath id="c"><rect x="0" y="0" width="${W.toFixed(1)}" height="${H.toFixed(1)}"/></clipPath>`,
    '    <linearGradient id="gm" x1="0" y1="0" x2="0" y2="1">',
    '      <stop offset="0%" stop-color="#000" stop-opacity="0.28"/>',
    '      <stop offset="22%" stop-color="#000" stop-opacity="0.06"/>',
    '      <stop offset="68%" stop-color="#fff" stop-opacity="0.09"/>',
    '      <stop offset="100%" stop-color="#000" stop-opacity="0.14"/>',
    '    </linearGradient>',
    '  </defs>',
    `  <g transform="translate(${pad},${(pad + H).toFixed(1)}) scale(1,-1)">`,
    `    <rect x="0" y="0" width="${W.toFixed(1)}" height="${H.toFixed(1)}" fill="${rgbToHex(colours[1])}"/>`
  ];

  // Ground columns (warp-faced ground with subtle colTone)
  for (let c = 0; c < nc; c++) {
    const x = c * Px;
    let r = 0;
    while (r < nr) {
      const idx = c * nr + r;
      const gi = warpDyed[idx] > 0 ? warpDyed[idx] : (gground[idx] || 1);
      let r1 = r + 1;
      while (r1 < nr) {
        const i2 = c * nr + r1;
        const g2 = warpDyed[i2] > 0 ? warpDyed[i2] : (gground[i2] || 1);
        if (g2 !== gi) break;
        r1++;
      }
      if (gi !== 1 || Math.abs(colTone[c] - 1) > 0.005) {
        const col = scaleRgb(colours[gi], colTone[c]);
        out.push(`    <rect x="${x.toFixed(1)}" y="${(r * Py).toFixed(1)}" width="${(Px + 0.15).toFixed(1)}" height="${((r1 - r) * Py + 0.15).toFixed(1)}" fill="${rgbToHex(col)}"/>`);
      }
      r = r1;
    }
  }

  // Fine warp-end micro-lines (ground-ends=auto) + gentle horizontal beat lines
  const groundEnds = Math.max(2, Math.round(b * (warpAspect || 1)));
  const endStep = Px / groundEnds;
  const warpLines = [];
  for (let gx = endStep; gx < W; gx += endStep) {
    warpLines.push(`M${gx.toFixed(1)},0V${H.toFixed(1)}`);
  }
  out.push(`    <path d="${warpLines.join('')}" stroke="rgba(0,0,0,0.09)" stroke-width="${Math.max(0.5, endStep * 0.14).toFixed(1)}" stroke-linecap="butt" fill="none"/>`);

  const beatLines = [];
  for (let r = 1; r < nr; r++) {
    beatLines.push(`M0,${(r * Py).toFixed(1)}H${W.toFixed(1)}`);
  }
  out.push(`    <path d="${beatLines.join('')}" stroke="rgba(0,0,0,0.12)" stroke-width="${(Py * 0.12).toFixed(1)}" stroke-linecap="butt" fill="none"/>`);

  // Pattern floats as rounded matte cotton grains (split at tie-downs on square lattice)
  out.push('    <g clip-path="url(#c)">');
  const shadowRects = [];
  const grainElems = [];

  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    const lotTone = 1 + (hash(run.ci, Math.floor((run.r || 0) / 24), panel.seed + 53) - 0.5) * 0.06;
    const grainTone = 1 + (hash(run.a, run.r || run.c || 0, panel.seed + 19) - 0.5) * 0.055;
    const base = scaleRgb(colours[run.ci], (rowTone[run.r || 0] || 1) * lotTone * grainTone);
    const hex = rgbToHex(base);

    if (run.axis === 'v') {
      // Vertical supplementary-warp grain
      const segs = [];
      let s0 = run.a;
      const ties = run.ties || [];
      for (let ti = 0; ti < ties.length; ti++) {
        if (ties[ti] > s0) segs.push([s0, ties[ti] - 1]);
        s0 = ties[ti] + 1;
      }
      if (s0 <= run.b) segs.push([s0, run.b]);

      for (const [sa, sb] of segs) {
        const gw = Px * coverAcross;
        const gh = (sb - sa + 1) * Py * coverAlong;
        const gx = (run.c + 0.5) * Px - gw * 0.5;
        const gy = (sa + (sb - sa + 1) * 0.5) * Py - gh * 0.5;
        const rx = Math.min(gw * 0.5, gw * roundFrac);
        shadowRects.push(`      <rect x="${(gx + 1.0).toFixed(1)}" y="${(gy - 1.1).toFixed(1)}" width="${gw.toFixed(1)}" height="${gh.toFixed(1)}" rx="${rx.toFixed(1)}" fill="rgba(0,0,0,0.28)"/>`);
        grainElems.push(`      <rect x="${gx.toFixed(1)}" y="${gy.toFixed(1)}" width="${gw.toFixed(1)}" height="${gh.toFixed(1)}" rx="${rx.toFixed(1)}" fill="${hex}"/>`);
        grainElems.push(`      <rect x="${gx.toFixed(1)}" y="${gy.toFixed(1)}" width="${gw.toFixed(1)}" height="${gh.toFixed(1)}" rx="${rx.toFixed(1)}" fill="url(#gm)"/>`);
      }
      continue;
    }

    const off = pinzi ? 0.5 * (run.r & 1) : 0;
    const segs = [];
    let s0 = run.a;
    const ties = run.ties || [];
    for (let ti = 0; ti < ties.length; ti++) {
      if (ties[ti] > s0) segs.push([s0, ties[ti] - 1]);
      s0 = ties[ti] + 1;
    }
    if (s0 <= run.b) segs.push([s0, run.b]);

    for (const [sa, sb] of segs) {
      const lenCells = sb - sa + 1;
      const cellSpanW = lenCells * Px;
      const gapW = Px * (1 - coverAlong);
      const jitterL = hand * (hash(sa, run.r, panel.seed + 3) - 0.5) * 0.084 * cellSpanW;
      const jitterR = hand * (hash(sb, run.r, panel.seed + 7) - 0.5) * 0.084 * cellSpanW;
      const jitterH = hand * (hash(sa, run.r, panel.seed + 13) - 0.5) * 0.07 * Py;
      const gx = (sa + off) * Px + gapW * 0.5 + jitterL;
      const gw = Math.max(1.2, cellSpanW - gapW + (jitterR - jitterL));
      const gh = Math.max(1.2, Py * coverAcross + jitterH);
      const gy = (run.r + 0.5) * Py - gh * 0.5;
      const rad = Math.min(gw * 0.5, gh * roundFrac);

      shadowRects.push(`      <rect x="${(gx + 0.9).toFixed(1)}" y="${(gy - 1.1).toFixed(1)}" width="${gw.toFixed(1)}" height="${gh.toFixed(1)}" rx="${rad.toFixed(1)}" fill="rgba(0,0,0,0.30)"/>`);
      grainElems.push(`      <rect x="${gx.toFixed(1)}" y="${gy.toFixed(1)}" width="${gw.toFixed(1)}" height="${gh.toFixed(1)}" rx="${rad.toFixed(1)}" fill="${hex}"/>`);
      grainElems.push(`      <rect x="${gx.toFixed(1)}" y="${gy.toFixed(1)}" width="${gw.toFixed(1)}" height="${gh.toFixed(1)}" rx="${rad.toFixed(1)}" fill="url(#gm)"/>`);
    }
  }

  out.push(...shadowRects, ...grainElems, '    </g>', '  </g>');

  if (showScaleBar) {
    const cmPx = Py / (threadSize || 0.057);
    const barX = pad;
    const barY = pad + H + 14;
    const tickParts = [`M${barX},${barY}H${(barX + cmPx).toFixed(1)}`];
    for (let mm = 0; mm <= 10; mm++) {
      const tx = (barX + (cmPx * mm) / 10).toFixed(1);
      const th = (mm === 0 || mm === 10) ? 6 : (mm === 5 ? 4.5 : 3);
      tickParts.push(`M${tx},${barY}V${(barY - th).toFixed(1)}`);
    }
    out.push(`  <path d="${tickParts.join('')}" stroke="#333" stroke-width="0.9" fill="none"/>`);
    out.push(`  <text x="${(barX + cmPx + 5).toFixed(1)}" y="${(barY + 1).toFixed(1)}" font-family="sans-serif" font-size="9" fill="#333">1 cm</text>`);
  }

  out.push('</svg>');
  return out.join('\n') + '\n';
}

/**
 * Generate a counted stitch chart (.txt ASCII with legend & rods, or .csv numeric matrix).
 * Supports opts.rotate = 0 | 90 | 180 | 270 matching LaTeX \lichart[rotate=90].
 */
function generateChart(woven, format = 'txt', opts = {}) {
  const { panel, rodOfRow, rowThreads } = woven;
  const { nc, nr, grid, colours, isGround, lattice } = panel;
  const rotate = [0, 90, 180, 270].includes(Number(opts.rotate)) ? Number(opts.rotate) : 0;

  const yarnIdx = new Map();
  const yarnHex = [];
  for (let i = 1; i < colours.length; i++) {
    if (!isGround[i]) {
      const hex = rgbToHex(colours[i]);
      if (!yarnIdx.has(hex)) { yarnHex.push(hex); yarnIdx.set(hex, yarnHex.length); }
    }
  }

  const getVal = (c, r) => {
    const ci = grid[c * nr + r];
    return (ci > 0 && !isGround[ci]) ? yarnIdx.get(rgbToHex(colours[ci])) : 0;
  };

  const syms = '123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lines = [];

  // Build rotated 2D matrix of stitch values (display order: top line to bottom line)
  const matrix = [];
  const metaRows = [];
  if (rotate === 90) {
    // Turned 90 deg left: each column is one weft pass (pick 1 on left); lines are columns from top (left edge)
    for (let c = 0; c < nc; c++) {
      const row = [];
      for (let r = 0; r < nr; r++) row.push(getVal(c, r));
      matrix.push(row);
      metaRows.push('');
    }
  } else if (rotate === 180) {
    for (let r = 0; r < nr; r++) {
      const row = [];
      for (let c = nc - 1; c >= 0; c--) row.push(getVal(c, r));
      matrix.push(row);
      const th = (rowThreads && rowThreads[r] > 1) ? ` x${rowThreads[r]}` : '';
      metaRows.push(rodOfRow[r] > 0 ? `  # pick ${r + 1}, rod ${rodOfRow[r]}${th}` : '');
    }
  } else if (rotate === 270) {
    for (let c = nc - 1; c >= 0; c--) {
      const row = [];
      for (let r = nr - 1; r >= 0; r--) row.push(getVal(c, r));
      matrix.push(row);
      metaRows.push('');
    }
  } else {
    for (let r = nr - 1; r >= 0; r--) {
      const row = [];
      for (let c = 0; c < nc; c++) row.push(getVal(c, r));
      matrix.push(row);
      const th = (rowThreads && rowThreads[r] > 1) ? ` x${rowThreads[r]}` : '';
      metaRows.push(rodOfRow[r] > 0 ? `  # pick ${r + 1}, rod ${rodOfRow[r]}${th}` : '');
    }
  }

  if (format === 'csv') {
    lines.push(`# librocade 3.5,${nc}x${nr},lattice=${lattice},rotate=${rotate}`);
    lines.push(`# ${ATTRIBUTION_EN}`);
    for (let i = 0; i < matrix.length; i++) lines.push(matrix[i].join(','));
  } else {
    lines.push(`# librocade 3.5 counted stitch chart (${nc} cols x ${nr} rows, lattice=${lattice}, rotate=${rotate})`);
    lines.push(`# ${ATTRIBUTION_EN}`);
    lines.push(`# . = ground (${rgbToHex(colours[1])})`);
    yarnHex.forEach((h, i) => lines.push(`# ${syms[i] || '*'} = yarn ${i + 1} (${h})`));
    if (lattice === 'pinzi') {
      lines.push(rotate === 90
        ? '# Pinzi lattice (turned 90 deg): column 1 is pick 1 at weaver end; even columns (0-based odd picks) shift half a brick down.'
        : '# Pinzi lattice: odd rows (from bottom row 0) shift right by 0.5 brick.');
    }
    for (let i = 0; i < matrix.length; i++) {
      let s = '';
      for (let j = 0; j < matrix[i].length; j++) {
        const v = matrix[i][j];
        s += v > 0 ? (syms[v - 1] || '*') : '.';
      }
      lines.push(s + metaRows[i]);
    }
  }
  return lines.join('\n') + '\n';
}

/**
 * Generate pass-by-pass counted weaving booklet instructions matching LaTeX \libooklet (Section 2.19):
 * Includes "Before You Weave" loom allowances (take-up, draw-in, loom-waste, yarn-allowance),
 * collapses consecutive ground-only passes, flags repeated passes, half-brick shifts,
 * multi-thread picks (x2/x3), and pattern rod numbers.
 */
function generateBookletText(woven, opts = {}) {
  const zh = opts.zh !== false;
  const countInEnds = opts.counts === 'ends';
  const countFromRight = opts.countFrom === 'right' || opts.countFrom === 'bottom';
  const takeUpPct = opts.takeUp !== undefined ? opts.takeUp : 10;
  const drawInPct = opts.drawIn !== undefined ? opts.drawIn : 8;
  const loomWasteCm = opts.loomWaste !== undefined ? opts.loomWaste : 30;
  const yarnAllowance = opts.yarnAllowance !== undefined ? opts.yarnAllowance : 1.5;

  const { panel, rodOfRow, rowThreads, screening, stitch, warpAspect, threadSize } = woven;
  const { nc, nr, grid, colours, isGround, lattice } = panel;
  const b = stitch || 2;
  const tsCm = threadSize || 0.057;
  const widthCm = nc * tsCm * (warpAspect || 1);
  const heightCm = nr * tsCm;
  const onLoomW = widthCm * (1 + drawInPct / 100);
  const onLoomL = heightCm * (1 + takeUpPct / 100);
  const warpToWindCm = onLoomL + loomWasteCm;

  const yarnIdx = new Map();
  const yarnHex = [];
  const yarnCells = [];
  for (let i = 1; i < colours.length; i++) {
    if (!isGround[i]) {
      const hex = rgbToHex(colours[i]);
      if (!yarnIdx.has(hex)) {
        yarnHex.push(hex);
        yarnCells.push(0);
        yarnIdx.set(hex, yarnHex.length);
      }
    }
  }

  for (let r = 0; r < nr; r++) {
    for (let c = 0; c < nc; c++) {
      const ci = grid[c * nr + r];
      if (ci > 0 && !isGround[ci]) {
        const yi = yarnIdx.get(rgbToHex(colours[ci])) - 1;
        if (yi >= 0) yarnCells[yi]++;
      }
    }
  }

  const lines = [];
  lines.push(zh ? '=== 黎锦织造手册（织前准备）===' : '=== Li Brocade Weaving Booklet (Before You Weave) ===');
  lines.push(zh
    ? `成品尺寸：${widthCm.toFixed(1)} × ${heightCm.toFixed(1)} cm（${nc} 格 × ${nr} 纬行，${lattice === 'pinzi' ? '品字格' : '田字格'}）`
    : `Finished cloth: ${widthCm.toFixed(1)} x ${heightCm.toFixed(1)} cm (${nc} cols x ${nr} picks, lattice=${lattice})`);
  lines.push(zh
    ? `上机整经：经纱 ${screening.ends} 根，上机幅宽 ${onLoomW.toFixed(1)} cm（含缩幅 ${drawInPct}%），整经长度 ${warpToWindCm.toFixed(1)} cm（含织缩 ${takeUpPct}% + 机头损耗 ${loomWasteCm} cm）`
    : `Warp setup: ${screening.ends} ends, width on loom ${onLoomW.toFixed(1)} cm (${drawInPct}% draw-in), warp to wind ${warpToWindCm.toFixed(1)} cm (${takeUpPct}% take-up + ${loomWasteCm} cm loom waste)`);
  lines.push(zh
    ? `挑花信息：花纬 ${screening.patternRows} 行，独立挑花杆 ${screening.sheds} 根，单行最多 ${screening.colours} 色 / ${screening.passes} 次换梭`
    : `Pattern summary: ${screening.patternRows} pattern picks, ${screening.sheds} distinct rods, max ${screening.colours} yarns / ${screening.passes} bobbin passes per pick`);

  lines.push('');
  lines.push(zh ? '【花纬用线估算】' : '[Pattern Yarns]');
  const cellLenM = (tsCm * (warpAspect || 1)) / 100;
  yarnHex.forEach((hx, idx) => {
    const faceM = yarnCells[idx] * cellLenM;
    const prepM = faceM * yarnAllowance;
    lines.push(zh
      ? `  花纬${idx + 1} (${hx})：${yarnCells[idx]} 格，布面约 ${faceM.toFixed(2)} m，建议备线 ${prepM.toFixed(2)} m（×${yarnAllowance}）`
      : `  Yarn ${idx + 1} (${hx}): ${yarnCells[idx]} cells, ~${faceM.toFixed(2)} m on face, prepare ~${prepM.toFixed(2)} m (x${yarnAllowance})`);
  });

  const screen = screenForLoom(woven);
  if (!screen.pass) {
    lines.push('');
    lines.push(zh ? '【织造提示】' : '[Checks Before Weaving]');
    for (const w of screen.warnings) lines.push(`  ! ${zh ? w.msgZh : w.msgEn}`);
  }

  lines.push('');
  lines.push(zh
    ? `【逐行织造口诀】（从织者近端第 1 行起，按${countInEnds ? '经纱根数' : '格数'}，自${countFromRight ? '右向左' : '左向右'}计）`
    : `[Counted Passes] (Pick 1 at weaver end, counted in ${countInEnds ? 'warp ends' : 'cells'} from ${countFromRight ? 'right' : 'left'})`);

  const seenPass = new Map();
  let groundStart = -1;
  const flushGround = (endRow) => {
    if (groundStart < 0) return;
    if (groundStart === endRow) {
      lines.push(zh ? `[ ] 第 ${groundStart + 1} 行：纯素地平纹` : `[ ] Pick ${groundStart + 1}: plain ground`);
    } else {
      lines.push(zh ? `[ ] 第 ${groundStart + 1}–${endRow + 1} 行：纯素地平纹（共 ${endRow - groundStart + 1} 行）` : `[ ] Picks ${groundStart + 1}-${endRow + 1}: plain ground (${endRow - groundStart + 1} picks)`);
    }
    groundStart = -1;
  };

  for (let r = 0; r < nr; r++) {
    const runs = [];
    let cur = -1, cnt = 0, anyPat = false;
    for (let step = 0; step < nc; step++) {
      const c = countFromRight ? (nc - 1 - step) : step;
      const ci = grid[c * nr + r];
      const y = (ci > 0 && !isGround[ci]) ? yarnIdx.get(rgbToHex(colours[ci])) : 0;
      if (y > 0) anyPat = true;
      if (y === cur) cnt++;
      else {
        if (cur >= 0) runs.push([cur, cnt]);
        cur = y; cnt = 1;
      }
    }
    if (cur >= 0) runs.push([cur, cnt]);

    if (!anyPat) {
      if (groundStart < 0) groundStart = r;
      continue;
    }
    flushGround(r - 1);

    const mult = countInEnds ? b : 1;
    const body = runs.map(([y, n]) => (y === 0 ? (zh ? `地${n * mult}` : `G${n * mult}`) : (zh ? `花${y}×${n * mult}` : `Y${y}:${n * mult}`))).join(' ');
    const notes = [];
    if (lattice === 'pinzi' && (r & 1) === 1) notes.push(zh ? '错半格' : 'shift +1/2');
    if (rowThreads && rowThreads[r] > 1) notes.push(`x${rowThreads[r]}`);
    if (rodOfRow[r] > 0) notes.push(zh ? `杆#${rodOfRow[r]}` : `rod ${rodOfRow[r]}`);

    const key = `${body}|${lattice === 'pinzi' ? (r & 1) : 0}`;
    if (seenPass.has(key)) {
      const prevPick = seenPass.get(key);
      lines.push(zh
        ? `[ ] 第 ${r + 1} 行：同第 ${prevPick} 行（${notes.join('，')}）`
        : `[ ] Pick ${r + 1}: repeat pick ${prevPick} (${notes.join(', ')})`);
    } else {
      seenPass.set(key, r + 1);
      lines.push(`[ ] ${zh ? `第 ${r + 1} 行` : `Pick ${r + 1}`}: ${body}${notes.length ? `  (${notes.join(', ')})` : ''}`);
    }
  }
  flushGround(nr - 1);
  return lines.join('\n') + '\n';
}

/**
 * Generate a structured JSON textile record (v3.5 parity).
 */
function generateJson(woven, title = 'Li Brocade Pinzi Cloth') {
  const { panel, rodOfRow, rowThreads, screening, stitch, warpAspect, brickAspect, threadSize } = woven;
  const { nc, nr, grid, colours, isGround, lattice } = panel;
  const yarnIdx = new Map();
  const threads = [];
  for (let i = 1; i < colours.length; i++) {
    if (!isGround[i]) {
      const hex = rgbToHex(colours[i]);
      if (!yarnIdx.has(hex)) { threads.push(hex); yarnIdx.set(hex, threads.length); }
    }
  }
  const rows = [];
  const rods = [];
  const row_threads = [];
  for (let r = 0; r < nr; r++) {
    rods.push(rodOfRow[r] || 0);
    row_threads.push((rowThreads && rowThreads[r]) ? rowThreads[r] : 1);
    const runs = [];
    let cur = null, cnt = 0, any = false;
    for (let c = 0; c < nc; c++) {
      const ci = grid[c * nr + r];
      const s = (ci > 0 && !isGround[ci]) ? yarnIdx.get(rgbToHex(colours[ci])) : 0;
      if (s > 0) any = true;
      if (s === cur) cnt++;
      else {
        if (cur !== null) runs.push(`${cur}:${cnt}`);
        cur = s; cnt = 1;
      }
    }
    if (cur !== null) runs.push(`${cur}:${cnt}`);
    rows.push(any ? runs.join(',') : '');
  }
  return JSON.stringify({
    generator: 'librocade-mp',
    version: '3.5.0',
    attribution: ATTRIBUTION_EN,
    seal: SEAL_NAME,
    title,
    technique: woven.technique || 'brocade',
    w: nc,
    h: nr,
    stitch,
    thread_size_cm: threadSize || 0.057,
    width_cm: woven.spec ? woven.spec.widthCm : Number((nc * (threadSize || 0.057) * (warpAspect || 1)).toFixed(2)),
    height_cm: woven.spec ? woven.spec.heightCm : Number((nr * (threadSize || 0.057)).toFixed(2)),
    format: woven.spec ? woven.spec.format : panel.format,
    lattice,
    brick_aspect: brickAspect || 2.0,
    warp_aspect: warpAspect,
    ground_direction: 'parallel',
    palette: { ground: rgbToHex(colours[1]), threads },
    rows,
    rods,
    row_threads,
    screening
  }, null, 2) + '\n';
}

/**
 * Build a compact standalone border-band strip for live confirmation preview.
 */
function composeBandPreview(bandId, paletteId, seed = 21) {
  const pal = PALETTES[paletteId] || PALETTES.cobalt;
  const groundRgb = hexToRgb(pal.ground);
  const threadRgbs = pal.threads.map(hexToRgb);
  const colours = [[0, 0, 0], groundRgb];
  const isGround = new Uint8Array(threadRgbs.length + 3);
  isGround[1] = 1;
  const bandSlots = [];
  for (let i = 0; i < threadRgbs.length; i++) {
    colours.push(threadRgbs[i]);
    bandSlots.push(colours.length - 1);
  }
  const nc = 53;
  const nr = 17;
  const grid = new Int16Array(nc * nr).fill(1);
  const gground = new Int16Array(nc * nr).fill(1);
  const warpDyed = new Int16Array(nc * nr);
  const warpCol = new Int16Array(nc).fill(1);
  if (LIBROCADE_BANDS.indexOf(bandId) >= 0) {
    composeLatexLayout({ nc, nr, lattice: 'pinzi', grid, gground, isGround, warpCol, warpDyed },
      { ground: 1, centre: 1, threads: bandSlots, figThreads: bandSlots },
      { layout: 'band', band: bandId, bandY: 8.5, bandOff: 0, xs: 0, rng: makeRng(seed) });
  } else {
    drawBand(grid, nc, nr, bandId || 'crosses', 8, 1, nc - 1, bandSlots, 0, true, 'pinzi');
  }
  return {
    nc, nr, grid, gground, warpDyed, warpCol, colours, isGround,
    lattice: 'pinzi', format: 'band', paletteId: pal.id, paneLo: 0, paneHi: nr - 1, seed
  };
}

const WARP_STRIPE_PRESETS = [
  {
    id: 'default',
    nameZh: '默认素边',
    nameEn: 'Default',
    mode: 'selvedge',
    seq: []
  },
  {
    id: 'li_red_gold',
    nameZh: '红金织边',
    nameEn: 'Crimson Edge',
    mode: 'selvedge',
    seq: [
      { colorIdx: 0, ends: 2 },
      { colorIdx: 2, ends: 2 },
      { colorIdx: 1, ends: 1 },
      { colorIdx: 2, ends: 2 },
      { colorIdx: 3, ends: 1 }
    ]
  },
  {
    id: 'li_skirt',
    nameZh: '五彩筒裙',
    nameEn: 'Li Skirt',
    mode: 'full',
    seq: [
      { colorIdx: 0, ends: 6 },
      { colorIdx: 2, ends: 2 },
      { colorIdx: 3, ends: 1 },
      { colorIdx: 1, ends: 1 },
      { colorIdx: 2, ends: 2 }
    ]
  },
  {
    id: 'indigo_pin',
    nameZh: '靛白细条',
    nameEn: 'Indigo Pin',
    mode: 'full',
    seq: [
      { colorIdx: 0, ends: 4 },
      { colorIdx: 1, ends: 1 },
      { colorIdx: 0, ends: 2 },
      { colorIdx: 3, ends: 1 }
    ]
  }
];

function applyCustomWarpStripes(warpCol, warpDyed, nc, nr, stripeSlots, seq, mode = 'selvedge') {
  const expanded = [];
  for (let i = 0; i < seq.length; i++) {
    const item = seq[i];
    if (!item || !item.ends) continue;
    const cIdx = Math.max(0, Math.min(stripeSlots.length - 1, Math.round(Number(item.colorIdx) || 0)));
    const ci = stripeSlots[cIdx] || 1;
    const count = Math.max(1, Math.min(12, Math.round(Number(item.ends))));
    for (let k = 0; k < count; k++) expanded.push(ci);
  }
  if (!expanded.length) return 4;

  const paintCol = (c, ci) => {
    if (c < 0 || c >= nc) return;
    warpCol[c] = ci;
    if (ci !== 1) {
      for (let r = 0; r < nr; r++) warpDyed[c * nr + r] = ci;
    }
  };

  if (mode === 'full') {
    const half = Math.ceil(nc / 2);
    for (let c = 0; c < half; c++) {
      const ci = expanded[c % expanded.length];
      paintCol(c, ci);
      paintCol(nc - 1 - c, ci);
    }
    return Math.min(6, Math.max(3, Math.floor(nc * 0.04)));
  }

  const maxSel = Math.max(4, Math.min(expanded.length, Math.floor(nc * 0.20)));
  for (let i = 0; i < maxSel; i++) {
    const ci = expanded[i];
    paintCol(i, ci);
    paintCol(nc - 1 - i, ci);
  }
  return maxSel;
}

function extractPatternRodPlan(woven) {
  const panel = woven && woven.panel;
  if (!panel) {
    return { uniqueRods: 0, totalPatternPicks: 0, reusePct: 0, rods: [], rodOfRow: new Int16Array(0) };
  }
  const { nc, nr, grid, colours, isGround } = panel;
  const rodOfRow = woven.rodOfRow || new Int16Array(nr);
  const byRod = new Map();
  let totalPatternPicks = 0;

  for (let r = 0; r < nr; r++) {
    const rid = rodOfRow[r] || 0;
    if (rid <= 0) continue;
    totalPatternPicks++;
    let rec = byRod.get(rid);
    if (!rec) {
      let lifts = 0;
      const colorSet = new Set();
      for (let c = 0; c < nc; c++) {
        const ci = grid[c * nr + r];
        if (ci > 0 && !isGround[ci]) {
          lifts++;
          colorSet.add(rgbToHex(colours[ci]));
        }
      }
      rec = {
        rodId: rid,
        count: 0,
        rows: [],
        lifts,
        colors: Array.from(colorSet).slice(0, 4)
      };
      byRod.set(rid, rec);
    }
    rec.count++;
    rec.rows.push(r);
  }

  const rods = Array.from(byRod.values()).sort((a, b) => a.rodId - b.rodId);
  const uniqueRods = rods.length;
  const reusePct = totalPatternPicks > 0
    ? Math.max(0, Math.round((1 - uniqueRods / totalPatternPicks) * 100))
    : 0;

  return {
    uniqueRods,
    totalPatternPicks,
    reusePct,
    rods,
    rodOfRow
  };
}

const WARP_JACQUARD_PRESETS = [
  {
    id: 'festival_dual',
    nameZh: '五彩双层经',
    nameEn: 'Festival Dual-Warp',
    descZh: '红黑织边 + 绿/橘、玫红/天蓝、天蓝/朱红三段双层经条',
    zones: [
      { weight: 0.06, upper: '#F2C94C', lower: '#D4322A' },
      { weight: 0.03, upper: '#F2C94C', lower: '#161A22' },
      { weight: 0.27, upper: '#46C92B', lower: '#DF4C26' },
      { weight: 0.05, upper: '#F2C94C', lower: '#161A22' },
      { weight: 0.27, upper: '#E02E7C', lower: '#2E88D4' },
      { weight: 0.05, upper: '#F2C94C', lower: '#161A22' },
      { weight: 0.27, upper: '#2E88D4', lower: '#D4322A' }
    ]
  },
  {
    id: 'classic_red_black',
    nameZh: '传统红黑经',
    nameEn: 'Classic Crimson-Gold',
    descZh: '外侧明黄/玄黑经条 + 中心象牙白/朱红双层经',
    zones: [
      { weight: 0.06, upper: '#E8B838', lower: '#B7382C' },
      { weight: 0.34, upper: '#E8B838', lower: '#181C24' },
      { weight: 0.04, upper: '#EFE5C8', lower: '#181C24' },
      { weight: 0.56, upper: '#EFE5C8', lower: '#B7382C' }
    ]
  },
  {
    id: 'indigo_ivory',
    nameZh: '靛蓝银白经',
    nameEn: 'Indigo-Ivory Warp',
    descZh: '朱红织边 + 全幅银白上层经 / 靛蓝下层经（正反阴阳互补）',
    zones: [
      { weight: 0.06, upper: '#E8B838', lower: '#B7382C' },
      { weight: 0.04, upper: '#EFE5C8', lower: '#161A22' },
      { weight: 0.90, upper: '#EFE5C8', lower: '#164A6C' }
    ]
  }
];

module.exports = {
  WARP_STRIPE_PRESETS,
  WARP_JACQUARD_PRESETS,
  buildWarpJacquardColumnHexes,
  rowOffset,
  applyCustomWarpStripes,
  extractPatternRodPlan,
  composeBandPreview,
  composePanel,
  composeSingleMotif,
  weavePanel,
  scanLongFloats,
  symmetricTies,
  checkSymmetry,
  screenForLoom,
  checkTopology,
  generateWif,
  generateSvg,
  generateChart,
  generateBookletText,
  generateJson,
  generateRecipeJson,
  generateLatex
};
