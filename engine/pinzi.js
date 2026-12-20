// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/pinzi.js — Pinzi (品字斜格) Backstrap Loom Engine for WeChat Mini Program.
// Implements:
//   * Square blueprint -> Pinzi staggered brick mapping (1-2-1 品 centered symmetry)
//   * Full multi-band Li brocade panel composition (braid borders, side bands, chains,
//     pane teeth, figures or flush bundle-correlated warp ikat, selvedge stripes, fringe)
//   * Horizontal float merging with staggered twill/satin/tabby binding points
//   * Back-of-cloth carries, tie-downs, discontinuous weft edge turns, and cut ends
//   * Weavability screening + WIF 1.1 export + LaTeX snippet generator

const {
  PALETTES, mod, hash, makeRng, hexToRgb, rgbToHex, mixScalar, scaleRgb, selectFigureThreads, getPaletteBrushHexes, applyYarnSlotOrder
} = require('./palettes');
const { getFigure } = require('./motifs');
const { composeLatexLayout, LIBROCADE_BANDS } = require('./composer');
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
 * the offset rows takes the colour of any cell beneath it (the 1-2-1 rule of librocade
 * v2.9), so stems become 1-2-1 (品) bricks and every shape stays centred instead of
 * leaning half a brick on alternate rows.
 */
function stampMotif(grid, nc, nr, motif, cx, cy, slotMap, opts = {}) {
  const { w, h, rows } = motif;
  const lattice = opts.lattice || 'pinzi';
  const flipX = !!opts.flipX;
  const skewTest = !!opts.skewTest; // if true, demonstrates naive unaligned shift
  const halfH = Math.floor(h / 2);

  // For nativePinzi motifs, snap rBase to an even row so motif parity matches cloth parity 1:1
  let rBase = Math.floor(cy) - halfH;
  if (motif.nativePinzi && (rBase & 1) === 1) rBase -= 1;

  for (let mr = 0; mr < h; mr++) {
    const r = rBase + mr;
    if (r < 0 || r >= nr) continue;
    const srcRow = rows[mr];

    if (motif.nativePinzi && lattice === 'pinzi' && !skewTest) {
      // Native Pinzi motif: copy bricks directly with exact row-parity mirror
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
      // Direct column copy (on pinzi with skewTest=true, odd rows visibly lean!)
      const cStart = Math.floor(cx) - Math.floor(w / 2);
      if (motif.nativePinzi && !skewTest && (mr & 1) === 1) {
        // Symmetric inverse 1-2-1 mapping from Pinzi odd-row bricks [0..w-2] onto Square cells [0..w-1]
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
      // Pinzi (品字斜格): carry the square blueprint onto this row's bricks by the
      // 1-2-1 rule of librocade v2.9. Brick c of row r spans [c + off, c + off + 1),
      // off = 0 on even rows and 0.5 on odd rows. A brick takes the pattern colour if
      // any blueprint cell under it has one, so on the offset rows a run of n cells
      // becomes n + 1 bricks, widened by half a brick on each side: a 1-cell stem
      // becomes 1, 2, 1, 2 bricks and bars and filled shapes stay centred (不歪).
      // Where two pattern colours share a brick the lower motif slot wins, which is
      // independent of drawing order and keeps mirrored motifs mirrored.
      // Blueprint cells sit exactly on the even-row bricks (for odd and even motif
      // widths alike), so even rows copy the draft as drawn and only the offset rows
      // are widened.
      const off = (r & 1) === 1 ? 0.5 : 0;
      const x0 = Math.floor(cx) - Math.floor(w / 2); // left edge of blueprint cell 0
      const cA = Math.floor(x0 - off);
      const cB = Math.ceil(x0 + w - off) - 1;
      for (let c = Math.max(0, cA); c <= Math.min(nc - 1, cB); c++) {
        const bl = c + off;                       // left edge of this brick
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
 * Keeps odd width so central vertical stems stay aligned on the Pinzi axis.
 */
function resampleMotif(motif, factor) {
  if (!factor || Math.abs(factor - 1.0) < 0.06) return motif;
  // Ensure odd width so center column aligns cleanly on Pinzi even-row brick center
  let w = Math.max(9, Math.round(motif.w * factor));
  if ((w & 1) === 0) w += (factor >= 1 ? 1 : -1);
  const h = Math.max(9, Math.round(motif.h * factor));

  // Symmetric half-away-from-zero rounding so mirror-partner offsets dx and -dx
  // always map to exact mirror-partner source columns (JS Math.round(-0.5)===0 is asymmetric!).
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
        const scDelta = (srcX - 0.5 - soff) - srcCenterIdx;
        const sc = Math.max(0, Math.min(smax - 1, Math.round(srcCenterIdx + symRound(scDelta * 2) / 2)));
        // Exact mirror pairing for symmetric tie-breaking on half-integer center indices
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
/**
 * Wrap a continuous value into [-p/2, +p/2), preserving exact mirror symmetry
 * for both even-row integer brick centres and odd-row half-integer Pinzi centres.
 */
function wrapSym(val, p) {
  const m = ((val % p) + p) % p;
  return m >= p * 0.5 ? m - p : m;
}

/**
 * Draw one decorative side band (height 9 rows, centred on yMid) aligned cleanly
 * to the active lattice (Pinzi 1-2-1 or Square) with zero half-brick skew.
 */
function drawBand(grid, nc, nr, bandId, yMid, colStart, colEnd, threadSlots, offset, mirrorLR, lattice = 'pinzi') {
  if (bandId === 'wave') bandId = 'zigzag'; // librocade's name for the earlier zigzag
  const half = 4;
  const pinzi = lattice === 'pinzi';
  const yCenter = pinzi ? (yMid & ~1) : yMid;
  const pick = (k) => threadSlots[mod(offset + k, threadSlots.length)];
  const put = (c, r, ci) => {
    if (c >= colStart && c < colEnd && r >= 0 && r < nr) grid[c * nr + r] = ci;
  };
  const cAxis = Math.floor((colStart + colEnd) / 2);

  for (let dr = -half; dr <= half; dr++) {
    const r = yCenter + dr;
    const ay = Math.abs(dr);
    const xOff = pinzi ? 0.5 * (r & 1) : 0;
    for (let c = colStart; c < colEnd; c++) {
      const xReal = c + xOff;
      const rx = mirrorLR ? Math.abs(xReal - cAxis) : (xReal - colStart);
      if (bandId === 'crosses') {
        const p = pinzi ? 6 : 10;
        const u = wrapSym(rx, p);
        const au = Math.abs(u);
        const d = pinzi ? (Math.round(2 * au) + ay) : (au + ay);
        const tileIdx = Math.floor((rx + p * 0.5) / p);
        if (ay === 4 && au <= (pinzi ? 2 : 3)) put(c, r, pick(0));
        else if (d === (pinzi ? 6 : 7) && ay <= 3) put(c, r, pick(0));
        else if (ay <= 2 && (pinzi ? Math.round(2 * au) === ay : au === ay)) put(c, r, pick(1 + (tileIdx & 1)));
      } else if (bandId === 'lattice') {
        const p = pinzi ? 6 : 10;
        const u = wrapSym(rx, p);
        const d = pinzi ? (Math.round(2 * Math.abs(u)) + ay) : (Math.abs(u) + ay);
        const u2 = wrapSym(rx + p * 0.5, p);
        const d2 = pinzi ? (Math.round(2 * Math.abs(u2)) + (4 - ay)) : (Math.abs(u2) + (4 - ay));
        const tileIdx = Math.floor((rx + p * 0.5) / p);
        if (d === 4) put(c, r, pick(0));
        else if (d <= 2) put(c, r, d === 0 ? pick(2) : pick(1 + (tileIdx & 1)));
        else if (d2 <= 2) put(c, r, pick(3));
      } else if (bandId === 'road') {
        const cx = Math.floor(rx);
        if (dr === -4) put(c, r, pick(0));
        else {
          const p = 10;
          const u = mod(cx, p);
          const col = pick(1 + (Math.floor(cx / p) & 1));
          const inSpiral =
            (u === 1 && dr >= -3 && dr <= 4) ||
            (dr === 4 && u >= 1 && u <= 8) ||
            (u === 8 && dr >= -2 && dr <= 4) ||
            (dr === -2 && u >= 3 && u <= 8) ||
            (u === 3 && dr >= -2 && dr <= 2) ||
            (dr === 2 && u >= 3 && u <= 6) ||
            (u === 6 && dr >= 0 && dr <= 2) ||
            (dr === 0 && u >= 5 && u <= 6);
          if (inSpiral) put(c, r, col);
        }
      } else if (bandId === 'zigzag') {
        const p = pinzi ? 6 : 8;
        const u = Math.abs(wrapSym(rx, p)); // 0..p/2
        const tri = pinzi ? (Math.round(2 * u) - 3) : (u - 2); // -3..+3 or -2..+2
        const wave = dr - tri;
        if (wave === 2 || (pinzi && wave === 3)) put(c, r, pick(0));
        else if (wave === 0 || (pinzi && wave === 1)) put(c, r, pick(1));
        else if (wave === -2 || (pinzi && wave === -1)) put(c, r, pick(2));
        else if (ay === 4 && u < 0.01) put(c, r, pick(3));
      } else if (bandId === 'mountain') {
        const p = pinzi ? 8 : 12;
        const u1 = Math.abs(wrapSym(rx, p));
        const h1 = 4 - (pinzi ? Math.round(2 * u1) : u1);
        if (dr === h1 && dr >= -4) put(c, r, pick(0));
        else if (dr === h1 - 2 && dr >= -4) put(c, r, pick(1));
        else if (dr <= h1 - 4 && dr >= -4) put(c, r, pick(2));
        const u2 = Math.abs(wrapSym(rx + p * 0.5, p));
        const h2 = -4 + (pinzi ? Math.round(2 * u2) : u2);
        if (dr === h2 && dr <= 4) put(c, r, pick(0));
        else if (dr === h2 + 2 && dr <= 4) put(c, r, pick(1));
        else if (dr >= h2 + 4 && dr <= 4) put(c, r, pick(3));
      } else if (bandId === 'chevrons') {
        const p = pinzi ? 6 : 10;
        const u = Math.abs(wrapSym(rx, p));
        const step = pinzi ? Math.round(2 * u) : u;
        for (let k = 0; k < 3; k++) {
          if (dr === (3 * k - 4) + (2 - Math.min(4, step))) put(c, r, pick(k));
        }
      } else if (bandId === 'flowers') {
        const p = pinzi ? 6 : 8;
        const u = Math.abs(wrapSym(rx, p));
        const tileIdx = Math.floor((rx + p * 0.5) / p);
        const d = pinzi ? (Math.round(2 * u) + ay) : (u + ay);
        if (ay === 4 && (Math.round(rx) & 1) === 0) put(c, r, pick(2));
        else if (d === 0) put(c, r, pick(2));
        else if (d === 2 || (ay === 0 && u <= 2) || (u <= 0.5 && ay <= 2)) {
          put(c, r, pick(tileIdx & 1));
        }
      } else {
        // diamondchain
        const p = pinzi ? 6 : 8;
        const u = Math.abs(wrapSym(rx, p));
        const d = pinzi ? (Math.round(2 * u) + ay) : (u + ay);
        const tileIdx = Math.floor((rx + p * 0.5) / p);
        if (d === (pinzi ? 4 : 3)) put(c, r, pick(tileIdx & 1));
        else if (d <= (pinzi ? 2 : 1)) put(c, r, d === 0 ? pick(2) : pick(3));
        else if (ay === 4 && (Math.round(rx) & 1) === 0) put(c, r, pick(2));
      }
    }
  }
}

/**
 * Draw braided heading cord (border=braid) along 2 rows starting at r0.
 */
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

/**
 * Draw a crisp 1-row alternating bead divider line (珠粒行), a signature of real Li brocade.
 */
function drawBeadRow(grid, nc, nr, r, cLo, cHi, cA, cB, period = 2) {
  if (r < 0 || r >= nr) return;
  for (let c = cLo; c < cHi; c++) {
    if (mod(c - cLo, period) === 0) grid[c * nr + r] = cA;
    else if (cB > 0) grid[c * nr + r] = cB;
  }
}

/**
 * Draw a solid 1-row coloured accent thread (used in warp-striped skirt bands & dividers).
 */
function drawSolidRow(grid, nc, nr, r, cLo, cHi, ci) {
  if (r < 0 || r >= nr) return;
  for (let c = cLo; c < cHi; c++) grid[c * nr + r] = ci;
}

/**
 * Apply authentic multi-stripe warp selvedges (left & right borders) using the palette's
 * selvedge yarn sequence — matching Photos 15, 17, 18 instead of coarse checkerboards.
 */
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

/**
 * Draw a classic Li brocade open diamond-X lattice band (Photo 17 / 鸟鹿多层锦 style).
 * Uses exact Pinzi 1-2-1 lattice distance (2*|u| + |dy|) so every diamond is 100%
 * left-right and top-bottom mirror-symmetric with zero half-brick lean.
 */
function drawOpenDiamondBand(grid, nc, nr, rMid, halfH, cLo, cHi, cMain, cDot, lattice = 'pinzi') {
  const pinzi = lattice === 'pinzi';
  const rCenter = pinzi ? (rMid & ~1) : rMid;
  const hh = pinzi ? Math.max(4, halfH & ~1) : Math.max(4, halfH);
  // Pinzi half-brick diagonal reaches |u| = hh/2 at ay = 0, so period = hh gives tangent symmetric diamonds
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
        const d = Math.round(2 * u) + ay; // ALWAYS even on Pinzi!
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

/**
 * Draw a classic serrated multi-colour zigzag chevron band (Photo 15 lower band).
 */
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

/**
 * Draw a continuous square running-key fret band (回纹带, Photo 15 upper band).
 */
function drawKeyFretBand(grid, nc, nr, rMid, halfH, cLo, cHi, cLine, cFill) {
  const h = halfH * 2 + 1;
  const p = Math.max(8, h + 1);
  for (let dr = -halfH; dr <= halfH; dr++) {
    const r = rMid + dr;
    if (r < 0 || r >= nr) continue;
    const y = dr + halfH; // 0..h-1
    for (let c = cLo; c < cHi; c++) {
      const x = mod(c - cLo, p);
      // Classic interlocking T / meander key fret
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

/**
 * Draw repeating miniature human-frog ritual figures across a narrow band (Photo 18 filler bands).
 */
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

/**
 * Draw a wide stepped Wuzhi mountain / ancestor-house roof register flanked by vertical waves (Photo 15).
 */
function drawMountainWaveRegister(grid, nc, nr, rLo, rHi, cLo, cHi, cCream, cRed, cOchre, cGreen) {
  const h = rHi - rLo;
  const w = cHi - cLo;
  const waveW = Math.min(20, Math.floor(w * 0.17));
  const cMid = Math.floor((cLo + cHi) / 2);

  // Left & Right vertical undulating water-wave columns
  for (let r = rLo; r <= rHi; r++) {
    const ph = Math.abs(mod(r - rLo, 10) - 5) - 2; // -2..+3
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

  // Central stepped mountain / house roof pyramid
  const mLo = cLo + waveW + 2;
  const mHi = cHi - waveW - 2;
  const halfSpan = Math.floor((mHi - mLo) / 2);
  for (let r = rLo; r <= rHi; r++) {
    const t = (r - rLo) / Math.max(1, h); // 0 at bottom, 1 at top
    const roofHalf = Math.round(halfSpan * (1.0 - t * 0.58));
    for (let c = mLo; c <= mHi; c++) {
      const dx = Math.abs(c - cMid);
      if (dx <= roofHalf) {
        if (dx >= roofHalf - 2 || r >= rHi - 1) {
          grid[c * nr + r] = cRed; // stepped red roof outline
        } else if (dx <= 3 + Math.round((1 - t) * 5) && dx >= Math.max(0, Math.round((1 - t) * 5) - 2)) {
          grid[c * nr + r] = cRed; // central ancestor figure arch
        } else if (t > 0.35) {
          // Cream stepped interior chevron ribs
          const rib = mod(dx + (r - rLo), 6);
          grid[c * nr + r] = rib <= 2 ? cCream : cOchre;
        } else {
          // Terracotta base arches
          const arch = Math.abs(mod(dx, 14) - 7) + (r - rLo);
          grid[c * nr + r] = arch <= 9 ? cRed : cCream;
        }
      } else if (cGreen > 0 && r > rLo + 2) {
        // Dark green upper sky corners with small cream cross stars
        const sx = Math.abs(c - (c < cMid ? mLo + 4 : mHi - 4));
        const sy = Math.abs(r - (rHi - 5));
        if ((sx === 0 && sy <= 2) || (sy === 0 && sx <= 2)) grid[c * nr + r] = cCream;
      }
    }
  }
}

/**
 * Draw Photo 16 style: High-density interlocking indigo & golden-ochre concentric stepped diamonds
 * filled with symmetric nested diamond lattices, serrated sawtooth borders, and vertical
 * 8-pointed red-and-gold star-flower side borders — 100% lattice-aligned (zero half-brick gaps!).
 */
function composeHeritageDiamond(grid, nc, nr, cLo, cHi, rLo, rHi, figSlots, bandSlots, lattice = 'pinzi') {
  const pinzi = lattice === 'pinzi';
  const cOchre = figSlots[0];
  const cRose = figSlots[1 % figSlots.length];
  const cSand = figSlots[2 % figSlots.length];
  const sideW = 14;
  const fLo = cLo + sideW + 1;
  const fHi = cHi - sideW - 1;

  // 1. Vertical side borders: framed symmetric star-flowers (alternating rose-red & golden-ochre)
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

  // 2. Central edge-to-edge dense concentric stepped diamonds (100% Pinzi/Square symmetric!)
  const pX = pinzi ? 32 : 64;
  const pY = 64;
  const cMid = Math.floor((fLo + fHi) / 2);
  const rMid = pinzi ? (Math.floor((rLo + rHi) / 2) & ~1) : Math.floor((rLo + rHi) / 2);

  for (let r = rLo; r <= rHi; r++) {
    const y = r - rMid;
    const xOff = pinzi ? 0.5 * (r & 1) : 0;
    for (let c = fLo; c < fHi; c++) {
      const x = (c + xOff) - cMid;
      // Primary & checkerboard-offset diamond cells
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
        // On Pinzi, d = 2*|u| + |v| is ALWAYS EVEN (0,2,4,...,32) -> every ring is unbroken & 100% symmetric!
        if (d === 32 || d === 30) {
          grid[c * nr + r] = cOchre;
        } else if (d === 26 || d === 24 || d === 22) {
          grid[c * nr + r] = (d === 24) ? cSand : cOchre;
        } else if (d === 18) {
          grid[c * nr + r] = cOchre;
        } else if (d === 16) {
          // Symmetric sawtooth crenellation hooks
          if (mod(Math.round(2 * ax) + ay, 4) === 0) grid[c * nr + r] = cSand;
        } else if (d === 12) {
          grid[c * nr + r] = cOchre;
        } else if (d < 12) {
          if (use1) {
            // Nested symmetric concentric diamond core (resembling authentic Li brocade Photo 7!)
            if (d === 8) grid[c * nr + r] = cSand;
            else if (d === 4) grid[c * nr + r] = cOchre;
            else if (d === 0) grid[c * nr + r] = cSand;
          } else {
            // Symmetric 5-diamond / 9-diamond lattice cluster inside alternate diamonds
            const qx = Math.abs(wrapSym(u, 4));
            const qy = Math.abs(wrapSym(v, 8));
            const qd = Math.round(2 * qx) + qy;
            if (qd === 4) grid[c * nr + r] = cOchre;
            else if (qd === 0) grid[c * nr + r] = cSand;
          }
        }
      } else {
        // Exact Square-grid version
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
 * Supports 4 museum-grade Hainan heritage cloth architectures + 4 customizable formats.
 */
function composePanel(state, customMotif) {
  const pal = PALETTES[state.palette] || PALETTES.hainan_indigo || PALETTES.cobalt;
  const technique = state.technique === 'embroidery'
    ? 'embroidery'
    : (state.technique === 'warp_jacquard'
      ? 'warp_jacquard'
      : (state.technique === 'ikat' || state.centreMode === 'ikat' ? 'ikat' : 'brocade'));
  // 经线提花（双层重经）与双面绣固定使用田字方格图纸；单面织（纬线显花）默认使用品字斜格图纸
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

  // Colour table (1-based): 1 = ground, 2 = paneGround, 3.. = threads, plus selvedge & cord colours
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
  // 5-colour custom doodle/chart slot table matching the 5-colour Draw Palette 1-to-1
  const customBrushHexes = applyYarnSlotOrder(getPaletteBrushHexes(pal).slice(1), state.yarnSlotOrder);
  const customSlots = customBrushHexes.map((hx, i) => pushCol(hexToRgb(hx), 2 + (i % 5)));

  // Authentic multi-stripe selvedge colour slots
  const selHexes = Array.isArray(pal.selvedge) && pal.selvedge.length >= 3
    ? pal.selvedge
    : [pal.ground, orderedThreads[1] || orderedThreads[0], orderedThreads[0], pal.ground];
  const selSlots = selHexes.map((hx, i) => {
    const isGrd = hx.toUpperCase() === pal.ground.toUpperCase();
    return pushCol(hexToRgb(hx), isGrd ? 0 : (2 + (i % 5)));
  });

  // Twined heading cord pair (e.g. red & ivory, Photo 15 & 17)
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

  // Plain-weave heading hem at bottom & top (just like real hand-loomed Li cloths)
  const headingRows = format === 'belt' ? 3 : 5;
  const rLo = headingRows + 2;
  const rHi = nr - headingRows - 3;

  // Fill base warp ground
  for (let c = 0; c < nc; c++) {
    for (let r = 0; r < nr; r++) {
      grid[c * nr + r] = 1;
      gground[c * nr + r] = 1;
    }
  }

  // Apply multi-stripe woven selvedges (or user's custom Warp-Stripe Sequence Builder recipe!)
  let cLo;
  if (Array.isArray(state.warpStripeSeq) && state.warpStripeSeq.length > 0) {
    const stripeSlots = [1].concat(customSlots); // 0 = ground, 1..5 = 5 active yarn channels
    cLo = applyCustomWarpStripes(
      warpCol, warpDyed, nc, nr, stripeSlots,
      state.warpStripeSeq,
      state.warpStripeMode === 'full' ? 'full' : 'selvedge'
    );
  } else if (format === 'panel' || format === 'belt') {
    // selvedge=stripes in librocade: five stitches at each edge (woven by the composer)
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
      // Preserve artisan's hand-drawn stitches 1:1 (never inflate/distort strokes!).
      // Only shrink proportionally if the motif physically overflows the available cloth span.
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

  // ====================================================================
  // HERITAGE ARCHITECTURE 1: Photo 17 — Forest Loom Symmetric Registers
  // ====================================================================
  if (format === 'heritage_loom') {
    const cAmber = bCol(0);
    const cPink = bCol(1);
    const cIvory = bCol(2);
    const cMid = Math.floor((cLo + cHi) / 2);
    const spanW = cHi - cLo;
    const midY = Math.floor((rLo + rHi) / 2);

    // Subtle ground tone inside cloth body
    for (let c = cLo; c < cHi; c++) {
      for (let r = rLo; r <= rHi; r++) { gground[c * nr + r] = 2; grid[c * nr + r] = 2; }
    }

    // Divide total height symmetrically into 7 stacked registers!
    const usableH = rHi - rLo;
    const hCenter = Math.round(usableH * 0.21); // Confronting amber deer
    const hLat = Math.round(usableH * 0.14);    // Coral-pink diamond-X lattice
    const hBird = Math.round(usableH * 0.14);   // Amber confronting birds
    const hTree = Math.max(10, Math.floor((usableH - hCenter - 2 * hLat - 2 * hBird) / 2));

    const rDeerLo = midY - Math.floor(hCenter / 2);
    const rDeerHi = rDeerLo + hCenter;

    // 1. Center register: Two confronting amber deer (Photo 17 middle!)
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
    // Small vertical bead separator between the two confronting deer
    for (let rr = rDeerLo + 3; rr <= rDeerHi - 3; rr += 3) grid[cMid * nr + rr] = cAmber;

    // 2. Above & below deer: Coral-pink open diamond-X lattice bands
    for (const dir of [-1, 1]) {
      const latMid = dir < 0 ? (rDeerLo - Math.floor(hLat / 2) - 1) : (rDeerHi + Math.floor(hLat / 2) + 1);
      const latEdge = dir < 0 ? (rDeerLo - hLat - 2) : (rDeerHi + hLat + 2);
      drawOpenDiamondBand(grid, nc, nr, latMid, Math.max(4, Math.floor(hLat / 2) - 2), cLo + 1, cHi - 1, cPink, cIvory, lattice);
      drawBeadRow(grid, nc, nr, latEdge, cLo, cHi, cAmber, 0, 2);

      // 3. Amber confronting birds register
      const birdMid = dir < 0 ? (latEdge - Math.floor(hBird / 2) - 1) : (latEdge + Math.floor(hBird / 2) + 1);
      const birdEdge = dir < 0 ? (latEdge - hBird - 2) : (latEdge + hBird + 2);
      const birdSlots = [cAmber, cPink, cIvory, cAmber];
      stampFitted('bird', Math.round(cLo + spanW * 0.24), birdMid, spanW * 0.28, hBird - 3, birdSlots, false);
      stampFitted('sapling', cMid, birdMid, spanW * 0.22, hBird - 3, birdSlots, false);
      stampFitted('bird', Math.round(cLo + spanW * 0.76), birdMid, spanW * 0.28, hBird - 3, birdSlots, true);
      drawBeadRow(grid, nc, nr, birdEdge, cLo, cHi, cAmber, 0, 2);

      // 4. Outer coral-pink flowering trees / banyan register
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

  // ====================================================================
  // HERITAGE ARCHITECTURE 2: Photo 15 — Indigo Narrative Multi-Register
  // ====================================================================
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

    // Divide vertically from bottom to top like Photo 15:
    // Band 1: Serrated Zigzag (11%)
    // Reg 2: Confronting Red Birds flanking Framed White Deer (28%)
    // Band 3: Diamond-Eye Lattice Band (13%)
    // Reg 4: Wide Stepped Mountain/House Roof + Side Water Waves (28%)
    // Band 5: Running Key Fret Band (10%) + Mini Figures Top (10%)
    const y1 = rLo + Math.round(usableH * 0.11);
    const y2 = y1 + Math.round(usableH * 0.29);
    const y3 = y2 + Math.round(usableH * 0.13);
    const y4 = y3 + Math.round(usableH * 0.29);

    // 1. Lower border band (defaults to Photo 15 serrated zigzag; honors user's band selection!)
    drawBeadRow(grid, nc, nr, rLo, cLo, cHi, cCream, 0, 2);
    const yBandMid = Math.floor((rLo + y1) / 2);
    if (state.band && state.band !== 'zigzag') {
      drawBand(grid, nc, nr, state.band, yBandMid, cLo, cHi, [cCream, cRed, cOchre, cGreen], 0, !!state.symmetryLR, lattice);
    } else {
      drawSerratedZigzagBand(grid, nc, nr, yBandMid, Math.max(3, Math.floor((y1 - rLo) / 2) - 2), cLo, cHi, cCream, cRed, cOchre, lattice);
    }
    drawBeadRow(grid, nc, nr, y1, cLo, cHi, cCream, 0, 2);

    // 2. Confronting birds flanking framed deer (honors figureSequence slots!)
    const rBirdMid = Math.floor((y1 + y2) / 2);
    const hBirdReg = y2 - y1 - 4;
    const archW = Math.round(spanW * 0.30);
    // Serrated cream/green arch frame around the central motif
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

    // 3. Diamond-eye lattice band
    drawOpenDiamondBand(grid, nc, nr, Math.floor((y2 + y3) / 2), Math.max(4, Math.floor((y3 - y2) / 2) - 2), cLo, cHi, cCream, cOchre, lattice);
    drawBeadRow(grid, nc, nr, y3, cLo, cHi, cCream, 0, 2);

    // 4. Stepped mountain & house roof register flanked by vertical water waves
    drawMountainWaveRegister(grid, nc, nr, y3 + 2, y4 - 2, cLo, cHi, cCream, cRed, cOchre, cGreen);
    drawBeadRow(grid, nc, nr, y4, cLo, cHi, cCream, 0, 2);

    // 5. Running key fret band + upper miniature ritual row
    const yKeyHi = Math.min(rHi - 4, y4 + Math.max(9, Math.round(usableH * 0.10)));
    drawKeyFretBand(grid, nc, nr, Math.floor((y4 + yKeyHi) / 2), Math.max(3, Math.floor((yKeyHi - y4) / 2) - 1), cLo, cHi, cRed, cCream);
    drawBeadRow(grid, nc, nr, yKeyHi, cLo, cHi, cCream, 0, 2);
    if (rHi - yKeyHi >= 7) {
      drawMiniFigureBand(grid, nc, nr, Math.floor((yKeyHi + rHi) / 2), cLo, cHi, [cCream, cOchre, cRed]);
    }

  // ====================================================================
  // HERITAGE ARCHITECTURE 3: Photo 16 — Edge-to-Edge Indigo & Ochre Diamond
  // ====================================================================
  } else if (format === 'heritage_diamond') {
    for (let c = cLo; c < cHi; c++) {
      for (let r = rLo; r <= rHi; r++) { gground[c * nr + r] = 2; grid[c * nr + r] = 2; }
    }
    composeHeritageDiamond(grid, nc, nr, cLo, cHi, rLo, rHi, figSlots, bandSlots, lattice);

  // ====================================================================
  // HERITAGE ARCHITECTURE 4: Photo 18 — Black-Ground Multi-Stripe Festival Skirt
  // ====================================================================
  } else if (format === 'heritage_skirt') {
    const spanW = cHi - cLo;
    const usableH = rHi - rLo;
    for (let c = cLo; c < cHi; c++) {
      for (let r = rLo; r <= rHi; r++) { gground[c * nr + r] = 2; grid[c * nr + r] = 2; }
    }

    const cCyan = bCol(0), cMag = bCol(1), cLime = bCol(2), cGold = bCol(3), cRed = bCol(4);
    const festCols = [cCyan, cMag, cLime, cGold, cRed];

    // Helper: multi-colour horizontal warp-striped divider band (Photo 18 signature!)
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

    // Bottom pin-stripes + miniature cycling figure band
    drawPinStripeDivider(rLo);
    drawMiniFigureBand(grid, nc, nr, yBotMini + 3, cLo, cHi, festCols);
    drawPinStripeDivider(yReg1Lo - 7);

    // Lower Narrative Procession Register (Peacocks, Stilt House, Dancers, Trees)
    const r1Mid = Math.floor((yReg1Lo + yReg1Hi) / 2);
    const r1H = yReg1Hi - yReg1Lo - 2;
    const seq1 = ['peacock', 'hill', 'ancestors', 'peacock', 'sapling'];
    for (let k = 0; k < seq1.length; k++) {
      const cx = Math.round(cLo + spanW * ((k + 0.5) / seq1.length));
      const sCols = [festCols[k % 5], festCols[(k + 2) % 5], festCols[(k + 3) % 5], festCols[(k + 1) % 5]];
      stampFitted(seq1[k], cx, r1Mid, spanW * 0.19, r1H, sCols, (k & 1) === 1);
    }

    // Middle pin-stripes + miniature cycling figure band
    drawPinStripeDivider(yReg1Hi + 1);
    drawMiniFigureBand(grid, nc, nr, yMidMini + 2, cLo, cHi, festCols.slice().reverse());
    drawPinStripeDivider(yReg2Lo - 7);

    // Upper Narrative Procession Register (Houses, Birds, Deer, Trees)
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

    // Top pin-stripes + miniature figure band
    drawPinStripeDivider(yReg2Hi + 1);
    if (rHi - (yReg2Hi + 9) >= 5) {
      drawMiniFigureBand(grid, nc, nr, Math.min(rHi - 4, yReg2Hi + 12), cLo, cHi, festCols);
    }

  // ====================================================================
  // CUSTOMIZABLE FORMATS: panel | scarf | allover | belt
  // (upgraded with authentic heading hems, bead lines & multi-stripe selvedges!)
  // ====================================================================
  } else {
    // 标准锦片 (patch) and 腰带 (belt): composed as librocade 3.6 composes a panel or a belt
    // (engine/composer.js); other formats keep the earlier rows below.
    const useLatex = format === 'panel' || format === 'belt';
    let paneLo;
    let paneHi;
    // the centre modes other than librocade's figures, drawn between paneLo and paneHi
    const legacyCentre = () => {
      const pinziPane = lattice === 'pinzi';
      const paneMidY = pinziPane ? (Math.floor((paneLo + paneHi) / 2) & ~1) : Math.floor((paneLo + paneHi) / 2);
      const paneMidC = Math.floor(nc / 2);
      const centreMode = state.centreMode || (format === 'allover' ? 'diamonds' : (state.ikat ? 'ikat' : 'figures'));
      const fieldDensity = state.fieldDensity || 'medium';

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
        // Heritage field:crosses (librocadelibraryheritage.code.tex) — 100% lattice-aligned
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
        // Heritage warp-dyed field:stripes (librocadelibraryheritage.code.tex)
        // 36-end repeating warp stripes with picked-up zigzags and small lozenges.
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
        const bundleSize = fieldDensity === 'dense' ? 4 : (fieldDensity === 'sparse' ? 7 : 5);
        const pX = fieldDensity === 'dense' ? 18 : (fieldDensity === 'sparse' ? 32 : 24);
        const hpX = Math.floor(pX / 2);
        const maxD = fieldDensity === 'dense' ? 10 : (fieldDensity === 'sparse' ? 18 : 14);
        for (let c = cLo; c < cHi; c++) {
          const bundleId = Math.floor(c / bundleSize);
          const bSlip = (hash(bundleId, 7, seed) < 0.32 ? -1 : (hash(bundleId, 7, seed) > 0.68 ? 1 : 0));
          const localSlip = (hash(c, 13, seed) < 0.16 ? -1 : (hash(c, 13, seed) > 0.84 ? 1 : 0));
          const slip = Math.max(-1, Math.min(1, bSlip + localSlip));
          for (let r = paneLo + 2; r <= paneHi - 2; r++) {
            const y = (r - paneMidY) + slip;
            const x = c - Math.floor(nc / 2);
            const u = mod(x + hpX, pX) - hpX;
            const d = Math.abs(u) + Math.abs(y);
            if (d <= maxD) {
              const ring = Math.floor(d / 3);
              warpDyed[c * nr + r] = figSlots[mod(ring + Math.floor((x + hpX) / pX), figSlots.length)];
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
          // Authentic narrow-belt vertical loom layout (纵向从下往上织 · 经线沿长边 · 纹样竖排正立):
          // Stack motifs bottom-to-top upright along the warp with horizontal weft separators!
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

            // Horizontal divider band between consecutive stacked motifs (like real narrow Li belts!)
            if (k < nCells - 1 && sepMode !== 'none') {
              const syRaw = Math.round(paneLo + 2 + cellH * (k + 1));
              const sy = Math.max(paneLo + 2, Math.min(paneHi - 2, pinziPane ? (syRaw & ~1) : syRaw));
              if (sepMode === 'stripes') {
                // Crisp 3-row horizontal stripe bar (blue / white / blue style from hand-loomed belts)
                for (let cc = cLo + 1; cc < cHi - 1; cc++) {
                  if (sy - 1 > paneLo + 1) grid[cc * nr + (sy - 1)] = sepCol;
                  grid[cc * nr + sy] = (cc & 1) === 0 ? sepCol2 : sepCol;
                  if (sy + 1 < paneHi - 1) grid[cc * nr + (sy + 1)] = sepCol;
                }
              } else {
                // Crisp horizontal diamond/bead divider across the narrow belt width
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
      // threads that show on the pane ground (librocade's figure colours)
      const paneGray = gray3(paneRgb);
      let figIdx = bandSlots.filter((ci) => Math.abs(gray3(colours[ci]) - paneGray) > 0.25);
      if (figIdx.length < 2) figIdx = bandSlots.slice();
      const cols = { ground: 1, centre: 2, threads: bandSlots, figThreads: figIdx };
      const panelObj = { nc, nr, lattice, grid, gground, isGround, warpCol, warpDyed };
      const bandIn = state.band || 'wave';
      // the app's density "dense" is librocade's "rich"
      const densityL = state.fieldDensity === 'dense' ? 'rich' : (state.fieldDensity || 'medium');
      const info = composeLatexLayout(panelObj, cols, {
        layout: format === 'belt' ? 'belt' : 'panel',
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
        seeds: !!state.paneSeeds || densityL === 'rich',
        rng,
        // the app's own bands (not in librocade) keep their drawing, centred on the band row
        extraBand: (name, yMid, off) => drawBand(grid, nc, nr, name, yMid, cLo, cHi, bandSlots, off, !!state.symmetryLR, lattice),
        // a chart drawn in the app is woven stitch for stitch, as librocade weaves a chart
        stampCustom: (cx, cy, flip, maxW, maxH) => stampFitted('custom', Math.floor(cx), Math.floor(cy), maxW, maxH, customSlots, flip < 0),
        drawPane: centreModeL !== 'figures' ? (lo, hi) => { paneLo = lo; paneHi = hi; legacyCentre(); } : null
      });
      layoutInfo = info;
      if (info.cells) {
        // the room of each motif: its cell, inside the pane's edge rows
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

      // Crisp bead borders framing the bands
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

      // Crisp bead rows framing the central pane
      drawBeadRow(grid, nc, nr, paneLo, cLo, cHi, figSlots[0], figSlots[1 % figSlots.length], 2);
      drawBeadRow(grid, nc, nr, paneHi, cLo, cHi, figSlots[0], figSlots[1 % figSlots.length], 2);

      // Central pane: 7 middle-pane modes (100% lattice-aligned on both Pinzi & Square!)
      legacyCentre();
    }
  }

  // If technique === 'warp_jacquard' (经线提花 · 双层经线 · 田字格):
  // Upper & lower warp layers are pre-wound in fixed vertical colour bands BEFORE weaving.
  // Once wound, every column's pattern colour is strictly locked to its pre-wound upper warp
  // and its ground colour to its lower warp (forming yin-yang complementary double-face weave).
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

    // Build symmetric left-to-right dual-layer warp column assignments across 0..nc-1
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

    // Lock every cell in column c to (warpUpperCol[c] if pattern, else warpLowerCol[c])
    for (let c = 0; c < nc; c++) {
      const upIdx = warpUpperCol[c];
      const loIdx = warpLowerCol[c];
      warpCol[c] = loIdx;
      for (let r = 0; r < nr; r++) {
        const idx = c * nr + r;
        const cur = grid[idx];
        const isPat = cur > 0 && !isGround[cur];
        gground[idx] = loIdx;
        warpDyed[idx] = 0;
        grid[idx] = isPat ? upIdx : loIdx;
      }
    }
  }

  // Compute per-row edge yarn colour so horizontal fringes (e.g. Festival Skirt / Belt)
  // inherit the exact horizontal stripe/ground yarn colour exiting each row!
  const rowEdgeCol = new Int16Array(nr).fill(1);
  for (let r = 0; r < nr; r++) {
    let picked = 1;
    // Sample interior stripe rows first (e.g. crimson/gold/cyan warp pin-stripes on Festival Skirt)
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
    lattice, technique, weaveDir, figureCells, paletteId: pal.id, paneLo: rLo, paneHi: rHi, seed,
    layout: layoutInfo,
    fiberProfile: state.fiberProfile || 'handspun',
    yarnSlotOrder: Array.isArray(state.yarnSlotOrder) ? state.yarnSlotOrder.slice() : [0, 1, 2, 3, 4],
    headingRows,
    fringeDir: resolvedFringeDir,
    twinedCord: {
      orientation: resolvedFringeDir === 'horizontal' ? 'vertical' : 'horizontal',
      rowBottom: headingRows,
      rowTop: nr - headingRows - 1,
      colLeft: Math.max(2, cLo - 1),
      colRight: Math.min(nc - 3, cHi),
      colA: cordRgbA,
      colB: cordRgbB
    }
  };
}

/**
 * Build symmetric left-to-right dual-layer warp hex assignments (upper = pick-up pattern, lower = ground)
 * for any column width `nc` and Warp-Jacquard preset ID.
 */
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

/**
 * Build a single-motif tile (used for Create Motif preview and 3-way Pinzi comparison).
 */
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
    lattice, technique, paletteId: pal.id, paneLo: 0, paneHi: nr - 1, seed: opts.seed || 21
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
 * Binding points of one float, cells a..b of row r, laid out as a palindrome:
 * the left half is chosen, then reflected about the centre of the float. Two
 * floats that mirror each other in a symmetric motif therefore get mirrored
 * binding points, so a design that is symmetric on the grid stays symmetric
 * once woven, in the preview and in every export. The tie pattern is measured
 * from the centre of the float, so a twill opens out as a chevron (人字).
 * No float is left longer than maxFloat, and no binding point falls on an end
 * cell of the float.
 */
function symmetricTies(a, b, r, maxFloat, pattern) {
  if (!(maxFloat > 0) || b - a + 1 <= maxFloat) return [];
  const s = a + b; // cell t mirrors to s - t
  const left = [];
  let seg = a;
  for (let t = a + 1; 2 * t <= s; t++) {
    const u = (Math.abs(2 * t - s) + 1) >> 1; // distance from the centre
    const nat = t - seg >= 2 && isTie(u, r, maxFloat, pattern);
    if (nat || t - seg >= maxFloat) {
      left.push(t);
      seg = t + 1;
    }
  }
  // The float that crosses the centre, between the last left tie and its mirror
  const tl = left.length ? left[left.length - 1] : a - 1;
  const gap = (s - tl) - tl - 1;
  const mid = [];
  if (gap > maxFloat) {
    if ((s & 1) === 0) {
      mid.push(s / 2); // odd float: bind the centre cell
    } else {
      // even float: two binding points placed symmetrically, k cells in from each side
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
 * Weave a composed grid into horizontal floats, binding points, back-of-cloth
 * carries/turns, and weavability screening metrics.
 */
function weavePanel(panel, userOpts = {}) {
  const technique = userOpts.technique || panel.technique || 'brocade';
  const isEmbroidery = technique === 'embroidery';
  const isWarpJacquard = technique === 'warp_jacquard';
  const maxFloat = (isEmbroidery || isWarpJacquard) ? 3 : (userOpts.maxFloat !== undefined ? userOpts.maxFloat : 3);
  const tiePattern = (isEmbroidery || isWarpJacquard) ? 'none' : (userOpts.tiePattern || 'twill');
  const backCarry = isEmbroidery ? 0 : (userOpts.backCarry !== undefined ? userOpts.backCarry : 10);
  const stitch = userOpts.stitch || 2;
  const warpAspect = userOpts.warpAspect || (isEmbroidery ? 1.0 : (panel.lattice === 'pinzi' ? 0.94 : 0.96));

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

  // 1. Face floats + twill binding points
  for (let r = 0; r < nr; r++) {
    let c = 0;
    const rowColors = new Set();
    let hasPattern = false;
    while (c < nc) {
      const ci = grid[c * nr + r];
      if (ci > 0 && !isGround[ci]) {
        hasPattern = true;
        rowColors.add(ci);
        const a = c;
        while (c + 1 < nc && grid[(c + 1) * nr + r] === ci) c++;
        const ties = symmetricTies(a, c, r, maxFloat, tiePattern);
        for (const t of ties) faceties[t * nr + r] = 1;
        totalTies += ties.length;
        let prev = a - 1;
        for (const t of ties) { longest = Math.max(longest, t - prev - 1); prev = t; }
        longest = Math.max(longest, c - prev);
        runs.push({ r, a, b: c, ci, ties });
      }
      c++;
    }

    // 2. Back-of-cloth discontinuous passes & carries per colour in row r
    let rowPasses = 0;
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
          // Back float bridging the gap
          const ba = curPass.b + 1;
          const bb = sp.a - 1;
          if (bb >= ba) {
            const bties = symmetricTies(ba, bb, r, maxFloat, tiePattern);
            for (const t of bties) backties[t * nr + r] = 1;
            backFloats.push({ r, a: ba, b: bb, ci, ties: bties });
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

  // Per-column & per-row subtle hand-dyed tone variation
  const colTone = new Float32Array(nc);
  const rowTone = new Float32Array(nr);
  for (let c = 0; c < nc; c++) {
    colTone[c] = 1 + (Math.floor(hash(c, 1, panel.seed) * 5) - 2) * 0.012;
  }
  for (let r = 0; r < nr; r++) {
    rowTone[r] = 1 + (Math.floor(hash(r, 2, panel.seed) * 5) - 2) * 0.012;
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
    colTone,
    rowTone,
    screening,
    stitch,
    warpAspect,
    maxFloat,
    tiePattern,
    fiberProfile: userOpts.fiberProfile || panel.fiberProfile || 'handspun',
    threadSize: userOpts.threadSize || 0.08,
    fringeDir: userOpts.fringeDir || panel.fringeDir || 'vertical'
  };
}

/**
 * Diagnostic Float Checker (read-only linear scan — never mutates stitch contours).
 * Scans every contiguous pattern weft run (and unbound float sub-segments) in `woven.runs`
 * and reports spans exceeding `threshold` stitches (e.g., 3 / 5 / 7) for Loom Draft overlay.
 */
function scanLongFloats(woven, threshold = 5) {
  const th = Math.max(1, Math.round(Number(threshold) || 5));
  const runs = (woven && Array.isArray(woven.runs)) ? woven.runs : [];
  let maxRawSpan = 0;
  let maxUnboundFloat = 0;
  const flaggedRuns = [];

  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    const rawLen = run.b - run.a + 1;
    if (rawLen > maxRawSpan) maxRawSpan = rawLen;

    // Also compute longest unbound sub-segment between tie-downs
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

    // In Loom Draft diagnostic mode, highlight contiguous raw pattern runs exceeding threshold
    // so artisans can see where supplementary weft floats span > 3 / 5 / 7 stitches and require tie-downs.
    if (rawLen > th) {
      flaggedRuns.push({
        r: run.r,
        a: run.a,
        b: run.b,
        len: rawLen,
        unboundLen: runMaxSeg,
        ci: run.ci,
        severe: rawLen >= th + 3
      });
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
 * Generate a WIF 1.1 weaving file with Pinzi odd-row warp-end shift.
 */
function generateWif(woven, title = 'librocade pinzi cloth') {
  const { panel, faceties, backties, stitch } = woven;
  const { nc, nr, grid, colours, isGround, lattice } = panel;
  const b = stitch || 2;
  const ends = nc * b;
  const hb = Math.floor(b / 2);
  const pinzi = lattice === 'pinzi';

  const pal = [];
  const palIdx = new Map();
  const regColor = (rgb) => {
    const key = `${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)}`;
    if (!palIdx.has(key)) { pal.push(key); palIdx.set(key, pal.length); }
    return palIdx.get(key);
  };

  const groundIdx = regColor(colours[1]);
  const weftIdx = regColor([colours[1][0] * 0.85, colours[1][1] * 0.85, colours[1][2] * 0.85]);

  const picks = [];
  let patternPicks = 0;
  for (let r = 0; r < nr; r++) {
    for (let i = 0; i < b; i++) {
      const q = r * b + i;
      const lifted = [];
      for (let g = 0; g < ends; g++) if (((g + q) & 1) === 0) lifted.push(g + 1);
      picks.push({ lifted, color: weftIdx });

      if (i === hb) {
        const rowYarns = [];
        for (let c = 0; c < nc; c++) {
          const ci = grid[c * nr + r];
          if (ci > 0 && !isGround[ci] && rowYarns.indexOf(ci) < 0) rowYarns.push(ci);
        }
        const shift = (pinzi && (r & 1) === 1) ? hb : 0;
        for (const ci of rowYarns) {
          const yc = regColor(colours[ci]);
          const plift = [];
          for (let g = 0; g < ends; g++) {
            const gs = g - shift;
            const c = Math.floor(gs / b);
            const j = gs - c * b;
            let up = true;
            if (c >= 0 && c < nc) {
              const cellCi = grid[c * nr + r];
              const onface = cellCi === ci;
              const g0 = c * b + shift;
              const jb = b === 1 ? 0 : ((q + g0) & 1);
              const jd = b === 1 ? 0 : (1 - jb);
              if (onface) up = !!(faceties[c * nr + r] && j === jb);
              else up = !(backties[c * nr + r] && j === jd);
            }
            if (up) plift.push(g + 1);
          }
          picks.push({ lifted: plift, color: yc });
          patternPicks++;
        }
      }
    }
  }

  const out = [
    '[WIF]',
    'Version=1.1',
    'Date=April 20, 1997',
    'Developers=wif@mhsoft.com',
    'Source Program=librocade-mp',
    'Source Version=2.9',
    '',
    '[CONTENTS]',
    'TEXT=true',
    'NOTES=true',
    'WEAVING=true',
    'WARP=true',
    'WEFT=true',
    'COLOR PALETTE=true',
    'COLOR TABLE=true',
    'THREADING=true',
    'LIFTPLAN=true',
    'WEFT COLORS=true',
    '',
    '[TEXT]',
    `Title=${title}`,
    'Author=Li Brocade Studio, (c) 2026 Hasan T Abbas and Guiying (Sarah) Fu',
    '',
    '[NOTES]',
    `1=Generated by Li Brocade Studio (librocade v2.9), ${nc}x${nr} stitches.`,
    pinzi
      ? `2=Lattice: pinzi (staggered bricks; odd pattern rows shifted by ${hb} warp end).`
      : '2=Lattice: square.',
    `3=${patternPicks} supplementary pattern picks interleaved with warp-faced plain weave.`,
    '',
    '[WEAVING]',
    `Shafts=${ends}`,
    `Treadles=${ends}`,
    'Rising Shed=true',
    '',
    '[WARP]',
    `Threads=${ends}`,
    `Color=${groundIdx}`,
    'Units=Centimeters',
    'Spacing=0.0500',
    '',
    '[WEFT]',
    `Threads=${picks.length}`,
    `Color=${weftIdx}`,
    'Units=Centimeters',
    'Spacing=0.0500',
    '',
    '[COLOR PALETTE]',
    `Entries=${pal.length}`,
    'Range=0,255',
    '',
    '[COLOR TABLE]',
    ...pal.map((c, idx) => `${idx + 1}=${c}`),
    '',
    '[THREADING]',
    ...Array.from({ length: ends }, (_, g) => `${g + 1}=${g + 1}`),
    '',
    '[LIFTPLAN]',
    ...picks.map((p, idx) => `${idx + 1}=${p.lifted.join(',')}`),
    '',
    '[WEFT COLORS]',
    ...picks.map((p, idx) => `${idx + 1}=${p.color}`)
  ];
  return out.join('\r\n') + '\r\n';
}

/**
 * Generate a copy-pasteable LaTeX snippet compliant with desktop librocade v3.1.3.
 */
// librocade's own palettes and bands (artisan-feedback); anything else is written out in full
const LATEX_PALETTES = ['traditional', 'indigo', 'madder', 'earth', 'sea', 'ink', 'navy', 'pcb', 'olive',
  'cotton', 'cobalt', 'jade', 'gilt', 'peacock', 'ember', 'orchid', 'neon', 'porcelain', 'vermilion',
  'terracotta', 'hainan-indigo', 'hainan-ochre', 'hainan-forest', 'hainan-festival', 'hainan-neon'];

/**
 * The \librocade call that weaves the same cloth as the app: the same size (12 x 8 cm patch
 * or layout=belt), stitch size, lattice, bands, figures and options.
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
    : (state.technique === 'warp_jacquard' ? 'warp patterning' : 'brocade');
  const density = state.fieldDensity === 'dense' ? 'rich' : (state.fieldDensity || 'medium');

  let pre = '';
  let palKey = String(state.palette || 'hainan_indigo').replace(/_/g, '-');
  const pal = PALETTES[state.palette];
  if (LATEX_PALETTES.indexOf(palKey) < 0 && pal) {
    const hex = (h) => String(h).replace('#', '').toUpperCase();
    pre += `\\DeclareLiPalette{app}{${hex(pal.ground)}}{${pal.threads.map(hex).join(',')}}\n`;
    palKey = 'app';
  }

  const latexBand = (b) => {
    const id = b === 'zigzag' ? 'wave' : (b || 'wave');
    return ['wave', 'lattice', 'road', 'mountain', 'frogs'].indexOf(id) >= 0 ? id : null;
  };
  const band = latexBand(state.band);
  const upper = state.symmetryTB ? band : (latexBand(state.upperBand || state.band));

  const parts = [];
  if (fmt === 'belt') parts.push('layout=belt');
  else parts.push('width=12cm', 'height=8cm');
  parts.push(gridName ? `grid=${gridName}` : `stitch size=${ts.toFixed(3)}cm`);
  parts.push(`lattice=${state.lattice === 'square' ? 'square' : 'pinzi'}`);
  if (tech !== 'brocade') parts.push(`technique=${tech}`);
  parts.push(`palette=${palKey}`, `seed=${state.seed || 21}`, `symmetry=${sym}`);
  if (state.symmetryTB) parts.push('top-bottom=structural');
  if (state.border && state.border !== 'dotted') parts.push(`border=${state.border}`);
  if (state.fringeDir === 'none') parts.push('fringe=none');
  if (fmt === 'panel') {
    if (density !== 'medium') parts.push(`density=${density}`);
    if (state.dividers === false) parts.push('dividers=false');
    if (band) parts.push(`lower band=${band}`);
    if (upper && upper !== band) parts.push(`upper band=${upper}`);
    else if (band) parts.push(`upper band=${band}`);
  } else if (state.beltSeparator && state.beltSeparator !== 'triple') {
    parts.push(`belt separator=${state.beltSeparator}`);
  }

  if (cm === 'figures') {
    const seq = state.figure === 'custom' && customMotif
      ? ['custom']
      : (Array.isArray(state.figureSequence) && state.figureSequence.length > 0
        ? state.figureSequence
        : [state.figure || 'deer', state.figure || 'deer', state.figure || 'deer']);
    parts.push(`figure sequence={${seq.join(', ')}}`);
    if (state.paneSeeds && density !== 'rich') parts.push('pane seeds=true');
    if (state.separator && state.separator !== 'diamonds') parts.push(`separator=${state.separator}`);
    if (state.figureScale && state.figureScale !== 1) parts.push(`figure scale=${state.figureScale}`);
  } else if (cm === 'medallions') {
    parts.push('centre=medallions');
  } else {
    parts.push('centre=field', `field=${cm}`);
  }

  let code = `% ${ATTRIBUTION_EN}\n% The same cloth as in the mini program, for librocade 3.5 or later.\n`;
  if (state.band && !band) {
    code += `% The app's "${state.band}" band is not one of librocade's; its bands are wave, lattice,\n% road, mountain and frogs.\n`;
  }
  code += pre;
  if (state.figure === 'custom' && customMotif) {
    // Emit a compact TikZ \DeclareLiFigure for the user's custom motif
    const lines = ['\\DeclareLiFigure{custom}{%'];
    const cx = (customMotif.w - 1) / 2;
    const cy = (customMotif.h - 1) / 2;
    const scale = 13 / Math.max(customMotif.w, customMotif.h);
    const colCmd = ['', '\\fA', '\\fB', '\\fC'];
    lines.push('  \\LiUseThirdColour');
    for (let r = 0; r < customMotif.h; r++) {
      for (let c = 0; c < customMotif.w; c++) {
        const s = customMotif.rows[r][c];
        if (s > 0) {
          const x = ((c - cx) * scale).toFixed(2);
          const y = ((cy - r) * scale).toFixed(2);
          const d = (scale * 0.48).toFixed(2);
          lines.push(`  \\fill[${colCmd[s] || '\\fA'}] (${x}-${d},${y}-${d}) rectangle (${x}+${d},${y}+${d});`);
        }
      }
    }
    lines.push('}\n');
    code += lines.join('\n');
  }

  // the % keeps the line end out of the first option (librocade reads a leading space into
  // the first key's name)
  code += `\\librocade[%\n  ${parts.join(',\n  ')}\n]`;
  return code;
}


/**
 * Generate a standalone vector SVG of the woven cloth (v3.1.3 matte spun-cotton parity).
 */
function generateSvg(woven, title = 'Li Brocade Pinzi Cloth') {
  const { panel, runs, colTone, rowTone, stitch, warpAspect } = woven;
  const { nc, nr, gground, warpDyed, colours, lattice } = panel;
  const pinzi = lattice === 'pinzi';
  const b = stitch || 2;
  const Py = 12;
  const Px = 12 * warpAspect;
  const Tx = Px / b;
  const W = nc * Px;
  const H = nr * Py;
  const pad = 8;
  const svgW = Math.round(W + pad * 2);
  const svgH = Math.round(H + pad * 2);

  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}">`,
    `  <title>${String(title).replace(/[<>&"]/g, '')}</title>`,
    `  <desc>${ATTRIBUTION_EN.replace(/[<>&"]/g, '')} (librocade 3.1.3 matte)</desc>`,
    `  <defs><clipPath id="c"><rect x="0" y="0" width="${W.toFixed(1)}" height="${H.toFixed(1)}"/></clipPath></defs>`,
    `  <g transform="translate(${pad},${(pad + H).toFixed(1)}) scale(1,-1)">`,
    `    <rect x="0" y="0" width="${W.toFixed(1)}" height="${H.toFixed(1)}" fill="${rgbToHex(colours[1])}"/>`
  ];

  // Ground columns (compact vertical spans)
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
      if (gi !== 1) {
        const col = scaleRgb(colours[gi], colTone[c]);
        out.push(`    <rect x="${x.toFixed(1)}" y="${(r * Py).toFixed(1)}" width="${(Px + 0.1).toFixed(1)}" height="${((r1 - r) * Py + 0.1).toFixed(1)}" fill="${rgbToHex(col)}"/>`);
      }
      r = r1;
    }
  }

  // Horizontal warp-faced repp ridge grooves (经面纬棱) running parallel to pattern weft floats
  const ribGroove = [];
  for (let r = 0; r <= nr; r++) {
    ribGroove.push(`M0,${(r * Py).toFixed(1)}H${W.toFixed(1)}`);
  }
  out.push(`    <path d="${ribGroove.join('')}" stroke="rgba(0,0,0,0.22)" stroke-width="${(Py * 0.22).toFixed(1)}" fill="none"/>`);

  // Pattern floats — v3.1.3 matte spun-cotton (butt caps, 0.84*Py, quantized slub, diffuse crown)
  out.push('    <g clip-path="url(#c)">');
  const hh = 0.84 * Py;
  const tuck = 0.04 * Py;
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    const slubIdx = Math.floor(hash(run.a, run.r, panel.seed) * 3);
    const slub = slubIdx === 0 ? 0.98 : (slubIdx === 2 ? 1.02 : 1.00);
    const base = scaleRgb(colours[run.ci], rowTone[run.r] * slub);
    const dk = mixScalar(base, 0, 0.20);
    const crown = mixScalar(base, 1, 0.11);
    const off = pinzi ? 0.5 * (run.r & 1) : 0;
    const x0 = (run.a + off) * Px + tuck;
    const x1 = Math.max(x0 + 0.8, (run.b + 1 + off) * Px - tuck);
    const yc = (run.r + 0.5) * Py;
    out.push(`      <line x1="${x0.toFixed(1)}" y1="${(yc - 0.12 * hh).toFixed(1)}" x2="${x1.toFixed(1)}" y2="${(yc - 0.12 * hh).toFixed(1)}" stroke="${rgbToHex(dk)}" stroke-width="${(hh * 0.84).toFixed(1)}" stroke-linecap="butt"/>`);
    out.push(`      <line x1="${x0.toFixed(1)}" y1="${yc.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${yc.toFixed(1)}" stroke="${rgbToHex(base)}" stroke-width="${(hh * 0.78).toFixed(1)}" stroke-linecap="butt"/>`);
    out.push(`      <line x1="${x0.toFixed(1)}" y1="${(yc + 0.18 * hh).toFixed(1)}" x2="${x1.toFixed(1)}" y2="${(yc + 0.18 * hh).toFixed(1)}" stroke="${rgbToHex(crown)}" stroke-width="${(hh * 0.24).toFixed(1)}" stroke-linecap="butt"/>`);
    // Crisp dark vertical brick separators between every adjacent cell in a multi-cell run
    if (run.b > run.a) {
      const sepCol = mixScalar(colours[gground[run.a * nr + run.r] || 1], 0, 0.55);
      const sepHex = rgbToHex(sepCol);
      const sepW = Math.max(1.1, Px * 0.13).toFixed(1);
      for (let sc = run.a + 1; sc <= run.b; sc++) {
        const sxc = ((sc + off) * Px).toFixed(1);
        out.push(`      <line x1="${sxc}" y1="${(yc - 0.45 * hh).toFixed(1)}" x2="${sxc}" y2="${(yc + 0.45 * hh).toFixed(1)}" stroke="${sepHex}" stroke-width="${sepW}" stroke-linecap="butt"/>`);
      }
    }
    for (let ti = 0; ti < run.ties.length; ti++) {
      const t = run.ties[ti];
      const shift = pinzi ? ((run.r & 1) * Math.floor(b / 2)) : 0;
      const xc = (Math.min(nc * b - 1, t * b + shift) + 0.5) * Tx;
      const bc = colours[gground[t * nr + run.r] || 1];
      out.push(`      <line x1="${xc.toFixed(1)}" y1="${(yc - 0.44 * hh).toFixed(1)}" x2="${xc.toFixed(1)}" y2="${(yc + 0.44 * hh).toFixed(1)}" stroke="${rgbToHex(bc)}" stroke-width="${(0.86 * Tx).toFixed(1)}" stroke-linecap="butt"/>`);
    }
  }
  out.push('    </g>', '  </g>');
  out.push('</svg>');
  return out.join('\n') + '\n';
}

/**
 * Generate a counted stitch chart (.txt ASCII with legend & rods, or .csv numeric matrix).
 */
function generateChart(woven, format = 'txt') {
  const { panel, rodOfRow } = woven;
  const { nc, nr, grid, colours, isGround, lattice } = panel;
  const yarnIdx = new Map();
  const yarnHex = [];
  for (let i = 1; i < colours.length; i++) {
    if (!isGround[i]) {
      const hex = rgbToHex(colours[i]);
      if (!yarnIdx.has(hex)) { yarnHex.push(hex); yarnIdx.set(hex, yarnHex.length); }
    }
  }
  const syms = '123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lines = [];
  if (format === 'csv') {
    lines.push(`# librocade 3.1.3,${nc}x${nr},lattice=${lattice}`);
    lines.push(`# ${ATTRIBUTION_EN}`);
    for (let r = nr - 1; r >= 0; r--) {
      const row = [];
      for (let c = 0; c < nc; c++) {
        const ci = grid[c * nr + r];
        row.push((ci > 0 && !isGround[ci]) ? yarnIdx.get(rgbToHex(colours[ci])) : 0);
      }
      lines.push(row.join(','));
    }
  } else {
    lines.push(`# librocade 3.1.3 counted stitch chart (${nc} cols x ${nr} rows, lattice=${lattice})`);
    lines.push(`# ${ATTRIBUTION_EN}`);
    lines.push(`# . = ground (${rgbToHex(colours[1])})`);
    yarnHex.forEach((h, i) => lines.push(`# ${syms[i] || '*'} = yarn ${i + 1} (${h})`));
    if (lattice === 'pinzi') lines.push('# Pinzi lattice: odd rows (from bottom row 0) shift right by 0.5 stitch.');
    for (let r = nr - 1; r >= 0; r--) {
      let s = '';
      for (let c = 0; c < nc; c++) {
        const ci = grid[c * nr + r];
        if (ci > 0 && !isGround[ci]) {
          const yi = yarnIdx.get(rgbToHex(colours[ci])) - 1;
          s += syms[yi] || '*';
        } else s += '.';
      }
      if (rodOfRow[r] > 0) s += `  # rod ${rodOfRow[r]}`;
      lines.push(s);
    }
  }
  return lines.join('\n') + '\n';
}

/**
 * Generate a structured JSON textile record (v3.0 parity).
 */
function generateJson(woven, title = 'Li Brocade Pinzi Cloth') {
  const { panel, rodOfRow, screening, stitch, warpAspect, threadSize } = woven;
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
  for (let r = 0; r < nr; r++) {
    rods.push(rodOfRow[r] || 0);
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
    version: '3.3.0',
    attribution: ATTRIBUTION_EN,
    seal: SEAL_NAME,
    title,
    technique: woven.technique || 'brocade',
    w: nc,
    h: nr,
    stitch,
    thread_size_cm: threadSize || 0.08,
    width_cm: woven.spec ? woven.spec.widthCm : undefined,
    height_cm: woven.spec ? woven.spec.heightCm : undefined,
    format: woven.spec ? woven.spec.format : undefined,
    lattice,
    warp_aspect: warpAspect,
    palette: { ground: rgbToHex(colours[1]), threads },
    rows,
    rods,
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
    // librocade's band as \liband draws it: 17 rows, the band about the middle
    composeLatexLayout({ nc, nr, lattice: 'pinzi', grid, gground, isGround, warpCol, warpDyed },
      { ground: 1, centre: 1, threads: bandSlots, figThreads: bandSlots },
      { layout: 'band', band: bandId, bandY: 8.5, bandOff: 0, xs: 0, rng: makeRng(seed) });
  } else {
    drawBraidBorder(grid, nc, nr, 0, 1, nc - 1, bandSlots[0], bandSlots[1 % bandSlots.length]);
    drawBand(grid, nc, nr, bandId || 'crosses', 8, 1, nc - 1, bandSlots, 0, true);
    drawBraidBorder(grid, nc, nr, nr - 3, 1, nc - 1, bandSlots[0], bandSlots[1 % bandSlots.length]);
  }
  return {
    nc, nr, grid, gground, warpDyed, warpCol, colours, isGround,
    lattice: 'pinzi', paletteId: pal.id, paneLo: 0, paneHi: nr - 1, seed
  };
}

/**
 * Authentic Hainan Li Warp-Stripe Presets (经纱彩条预设) for custom selvedges & striped skirts (彩条筒裙).
 * colorIdx: 0 = ground warp, 1..5 = active 5 yarn channels.
 */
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

/**
 * Apply a user-built Warp-Stripe Sequence (`[{ colorIdx, ends }]`) to warpCol[] and warpDyed[].
 * - mode === 'selvedge': weaves the stripe sequence symmetrically along left & right selvedges.
 * - mode === 'full': mirrors the tiled stripe sequence across the entire cloth warp width
 *   (authentic Hainan Li warp-faced striped skirts 彩条筒裙) while keeping pattern motifs crisp on top.
 */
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

  // Symmetric selvedge stripes capped at 20% of cloth width so centre patterns always fit
  const maxSel = Math.max(4, Math.min(expanded.length, Math.floor(nc * 0.20)));
  for (let i = 0; i < maxSel; i++) {
    const ci = expanded[i];
    paintCol(i, ci);
    paintCol(nc - 1 - i, ci);
  }
  return maxSel;
}

/**
 * Deduplicate every pattern weft pick into reusable Bamboo Pick-Up Rods (挑花杆清单 / Peg Plan).
 * Identical pattern lift masks share a single bamboo rod so artisans know the exact minimum
 * number of pick-up rods required on a Hainan waist loom and which rows each rod lifts.
 */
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

/**
 * Authentic Hainan Li Dual-Layer Warp-Faced Pick-Up Presets (经线提花 · 上/下双层经线整经预设).
 * Each zone defines a fixed (upper, lower) warp colour pair wound on the loom from outer selvedge to centre.
 * Once wound, column colours are locked: picking up upper warp reveals `upper` on front (`lower` on back).
 */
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
  generateWif,
  generateSvg,
  generateChart,
  generateJson,
  generateLatex
};
