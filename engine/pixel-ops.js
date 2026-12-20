// Copyright (C) 2026 Hasan T Abbas, Tang Shaoyan and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/pixel-ops.js — 8bit-Painter-grade pixel grid operations for Pinzi (staggered)
// and Square (Warp-Jacquard) weaving charts: flood fill, eyedropper, undo/redo history,
// and motif-to-editable-grid placement.

function rowWidth(N, r, pinzi) {
  return (pinzi && (r & 1) === 1) ? Math.max(1, N - 1) : N;
}

/**
 * Sample yarn colour index (0..5) at grid coordinate (r, c).
 * Returns -1 if out of bounds.
 */
function samplePixelColor(rows, N, r, c, pinzi) {
  if (!rows || r < 0 || r >= N) return -1;
  const maxC = rowWidth(N, r, pinzi);
  if (c < 0 || c >= maxC) return -1;
  return rows[r][c] || 0;
}

/**
 * Compute single connected-region flood fill on Pinzi (6-connected brick lattice)
 * or Square (4-connected orthogonal lattice), with optional L/R and T/B mirror seeds.
 * In Warp-Jacquard (Square) mode, pass fillVal = 1 (lift upper warp) or 0 (ground lower warp).
 * Returns number of modified cells.
 */
function floodFillGrid(rows, N, startR, startC, fillVal, opts = {}) {
  if (!rows || !N || startR < 0 || startR >= N) return 0;
  const pinzi = !!opts.pinzi;
  const mirrorLR = !!opts.mirrorLR;
  const mirrorTB = !!opts.mirrorTB;
  const effectiveFill = pinzi ? Math.max(0, Math.min(5, fillVal | 0)) : (fillVal > 0 ? 1 : 0);

  const startMaxC = rowWidth(N, startR, pinzi);
  if (startC < 0 || startC >= startMaxC) return 0;

  const seeds = [[startR, startC]];
  if (mirrorLR) {
    seeds.push([startR, startMaxC - 1 - startC]);
  }
  if (mirrorTB) {
    const mirrorMaxR = (pinzi && (N & 1) === 0) ? (N - 2) : (N - 1);
    const mr = mirrorMaxR - startR;
    if (mr >= 0 && mr < N) {
      const mMaxC = rowWidth(N, mr, pinzi);
      if (startC >= 0 && startC < mMaxC) seeds.push([mr, startC]);
      if (mirrorLR && (mMaxC - 1 - startC) >= 0 && (mMaxC - 1 - startC) < mMaxC) {
        seeds.push([mr, mMaxC - 1 - startC]);
      }
    }
  }

  let totalChanged = 0;

  for (let s = 0; s < seeds.length; s++) {
    const [sr, sc] = seeds[s];
    const sMaxC = rowWidth(N, sr, pinzi);
    if (sr < 0 || sr >= N || sc < 0 || sc >= sMaxC) continue;
    const rawTarget = rows[sr][sc] || 0;
    const targetVal = pinzi ? rawTarget : (rawTarget > 0 ? 1 : 0);
    if (targetVal === effectiveFill) continue;

    const visited = new Uint8Array(N * N);
    const queueR = [sr];
    const queueC = [sc];
    visited[sr * N + sc] = 1;
    let head = 0;

    while (head < queueR.length) {
      const r = queueR[head];
      const c = queueC[head];
      head++;

      rows[r][c] = effectiveFill;
      totalChanged++;

      const curMaxC = rowWidth(N, r, pinzi);
      const neighbors = [];
      if (c > 0) neighbors.push([r, c - 1]);
      if (c + 1 < curMaxC) neighbors.push([r, c + 1]);

      if (pinzi) {
        const isOdd = (r & 1) === 1;
        // Brick (r, c) spans [c + (isOdd ? 0.5 : 0), c + (isOdd ? 1.5 : 1)]
        // Adjacent rows touch bricks at c-1..c (from even) or c..c+1 (from odd)
        const dcs = isOdd ? [0, 1] : [-1, 0];
        if (r > 0) {
          const nMax = rowWidth(N, r - 1, true);
          for (let i = 0; i < dcs.length; i++) {
            const nc = c + dcs[i];
            if (nc >= 0 && nc < nMax) neighbors.push([r - 1, nc]);
          }
        }
        if (r + 1 < N) {
          const nMax = rowWidth(N, r + 1, true);
          for (let i = 0; i < dcs.length; i++) {
            const nc = c + dcs[i];
            if (nc >= 0 && nc < nMax) neighbors.push([r + 1, nc]);
          }
        }
      } else {
        if (r > 0) neighbors.push([r - 1, c]);
        if (r + 1 < N) neighbors.push([r + 1, c]);
      }

      for (let i = 0; i < neighbors.length; i++) {
        const nr = neighbors[i][0];
        const nc = neighbors[i][1];
        const idx = nr * N + nc;
        if (visited[idx]) continue;
        const nvRaw = rows[nr][nc] || 0;
        const nv = pinzi ? nvRaw : (nvRaw > 0 ? 1 : 0);
        if (nv !== targetVal) continue;
        visited[idx] = 1;
        queueR.push(nr);
        queueC.push(nc);
      }
    }
  }

  return totalChanged;
}

/**
 * Snapshot-based Undo / Redo history manager for pixel grid editing.
 */
function createHistoryStack(maxLen = 24) {
  const undoStack = [];
  const redoStack = [];

  function cloneSnap(size, rows) {
    return {
      size,
      rows: rows.map((r) => new Uint8Array(r))
    };
  }

  return {
    push(size, rows) {
      if (!rows) return;
      undoStack.push(cloneSnap(size, rows));
      const cap = size > 100 ? Math.min(maxLen, 12) : maxLen;
      while (undoStack.length > cap) undoStack.shift();
      redoStack.length = 0;
    },
    undo(curSize, curRows) {
      if (!undoStack.length) return null;
      if (curRows) redoStack.push(cloneSnap(curSize, curRows));
      return undoStack.pop();
    },
    redo(curSize, curRows) {
      if (!redoStack.length) return null;
      if (curRows) undoStack.push(cloneSnap(curSize, curRows));
      return redoStack.pop();
    },
    canUndo() { return undoStack.length > 0; },
    canRedo() { return redoStack.length > 0; },
    clear() { undoStack.length = 0; redoStack.length = 0; }
  };
}

/**
 * Center a motif ({ w, h, rows }) onto an odd-dimension editable pixel grid (N x N),
 * preserving Pinzi even-row parity.
 */
function importMotifToGrid(motif, targetSize, pinzi) {
  if (!motif || !motif.rows || !motif.h || !motif.w) {
    const N = Math.max(11, Math.min(181, (targetSize || 21) | 1));
    return { size: N, rows: Array.from({ length: N }, () => new Uint8Array(N)) };
  }
  const maxDim = Math.max(motif.w, motif.h);
  let N = targetSize ? Math.max(11, Math.min(181, Math.round(targetSize))) : Math.max(15, Math.min(181, maxDim));
  if (N < maxDim) N = Math.min(181, maxDim);
  if ((N & 1) === 0) N = Math.min(181, N + 1);

  const rows = Array.from({ length: N }, () => new Uint8Array(N));
  const rOff = Math.max(0, Math.floor((N - motif.h) / 2)) & ~1;
  const cOff = Math.max(0, Math.floor((N - motif.w) / 2));

  for (let r = 0; r < motif.h && rOff + r < N; r++) {
    const dr = rOff + r;
    const maxC = rowWidth(N, dr, pinzi);
    for (let c = 0; c < motif.w && cOff + c < maxC; c++) {
      const v = motif.rows[r][c] || 0;
      rows[dr][cOff + c] = pinzi ? v : (v > 0 ? 1 : 0);
    }
  }
  return { size: N, rows };
}

/**
 * Convert an existing grid cleanly between Pinzi (staggered) and Square lattices
 * while preserving exact horizontal center alignment so symmetric motifs never lean.
 */
function convertGridLattice(rows, N, fromPinzi, toPinzi) {
  if (!rows || !N || fromPinzi === toPinzi) {
    return rows ? rows.map((r) => new Uint8Array(r)) : Array.from({ length: N }, () => new Uint8Array(N));
  }
  // Colours are carried across unchanged: the grid is how the drawing is woven, not
  // what it shows (as in librocade, where lattice=square and lattice=pinzi weave the
  // same chart colours). Where two cells meet in one, the lower colour number wins,
  // which does not depend on left or right, so symmetric drawings stay symmetric.
  const pick = (a, b) => (a > 0 && b > 0 ? Math.min(a, b) : (a || b));
  const out = Array.from({ length: N }, () => new Uint8Array(N));
  for (let r = 0; r < N; r++) {
    const isOdd = (r & 1) === 1;
    if (!isOdd) {
      // Even rows align 1:1 between Pinzi and Square
      for (let c = 0; c < N; c++) out[r][c] = rows[r][c] || 0;
    } else if (fromPinzi && !toPinzi) {
      // Pinzi odd row brick k spans [k+0.5, k+1.5) -> Square cell c overlaps Pinzi bricks c-1 and c
      for (let c = 0; c < N; c++) {
        const a = (c - 1 >= 0 && c - 1 < N - 1) ? (rows[r][c - 1] || 0) : 0;
        const b = (c >= 0 && c < N - 1) ? (rows[r][c] || 0) : 0;
        // Centre-preserving rule: cell c is taken if both flanking bricks are, or if one is
        // on a thin one-brick stem (its other neighbour empty)
        let v = 0;
        if (a > 0 && b > 0) v = pick(a, b);
        else if (a > 0 && (c - 2 < 0 || !rows[r][c - 2])) v = a;
        else if (b > 0 && (c + 1 >= N - 1 || !rows[r][c + 1])) v = b;
        out[r][c] = v;
      }
    } else {
      // Square odd row cell c -> Pinzi brick k spanning [k+0.5, k+1.5) overlaps Square cells k and k+1
      for (let k = 0; k < N - 1; k++) out[r][k] = pick(rows[r][k] || 0, rows[r][k + 1] || 0);
    }
  }
  return out;
}

/** A short fingerprint of a drawing, to tell whether it changed since a grid switch. */
function gridSignature(rows) {
  let h = 2166136261 >>> 0;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      h ^= row[c] + 31 * c + 7919 * r;
      h = Math.imul(h, 16777619) >>> 0;
    }
  }
  return h + ':' + rows.length;
}

/**
 * Create a clean, crisp, 100% axially symmetric traditional Li diamond starter motif
 * centered on an N x N grid (works identically on Pinzi and Square lattices).
 */
function createCleanDiamondStarter(N, pinzi) {
  const size = Math.max(11, Math.min(181, N | 1));
  const rows = Array.from({ length: size }, () => new Uint8Array(size));
  const mid = Math.floor(size / 2);
  const rad = Math.min(6, Math.max(4, Math.floor(size * 0.28)));
  for (let r = mid - rad; r <= mid + rad; r++) {
    const dy = Math.abs(r - mid);
    const halfSpan = rad - dy;
    const isOddPinzi = pinzi && (r & 1) === 1;
    if (isOddPinzi) {
      // Pinzi odd row has (size - 1) bricks (0..size-2); mirror pair sums to (size - 2) = 2*mid - 1
      const cLo = mid - halfSpan;
      const cHi = mid + halfSpan - 1;
      if (cLo >= 0 && cLo < size - 1) rows[r][cLo] = 2;
      if (cHi >= 0 && cHi < size - 1) rows[r][cHi] = 2;
      if (halfSpan >= 2) {
        const iLo = mid - (halfSpan - 2);
        const iHi = mid + (halfSpan - 2) - 1;
        if (iLo >= 0 && iLo < size - 1) rows[r][iLo] = 1;
        if (iHi >= 0 && iHi < size - 1) rows[r][iHi] = 1;
      }
    } else {
      const cLo = mid - halfSpan;
      const cHi = mid + halfSpan;
      if (cLo >= 0 && cLo < size) rows[r][cLo] = pinzi ? 2 : 1;
      if (cHi >= 0 && cHi < size) rows[r][cHi] = pinzi ? 2 : 1;
      if (halfSpan >= 2) {
        const iLo = mid - (halfSpan - 2);
        const iHi = mid + (halfSpan - 2);
        if (iLo >= 0 && iLo < size) rows[r][iLo] = 1;
        if (iHi >= 0 && iHi < size) rows[r][iHi] = 1;
      }
      if (dy === 0) rows[r][mid] = pinzi ? 3 : 1;
    }
  }
  return rows;
}

/**
 * Compute cell coordinate offsets for classic pixel brush & eraser sizes (1, 2, 3, 5).
 */
function getStampOffsets(size) {
  const s = Number(size) || 1;
  if (s <= 1) return [[0, 0]];
  if (s === 2) return [[0, 0], [0, 1], [-1, 0], [-1, 1]];
  const rad = s >= 5 ? 2 : 1;
  const out = [];
  for (let dr = -rad; dr <= rad; dr++) {
    for (let dc = -rad; dc <= rad; dc++) {
      out.push([dr, dc]);
    }
  }
  return out;
}

/**
 * Symmetry diagnostic for hand-drawn Pinzi / Square motif grids (inspired by librocade-loom-paper.pdf p.1).
 * Checks Left-Right mirror, Top-Bottom mirror, and 180-degree half-turn symmetry and returns
 * exact offending cell coordinates so the artisan can inspect or auto-fix them in 1 tap.
 */
function analyzeGridSymmetry(rows, N, pinzi) {
  const lrDiff = [];
  const tbDiff = [];
  const rotDiff = [];
  let filledCount = 0;

  const maxR = (pinzi && (N & 1) === 0) ? (N - 2) : (N - 1);
  for (let r = 0; r < N; r++) {
    const w = rowWidth(N, r, pinzi);
    const row = rows[r];
    const rFlip = maxR - r;
    const canTb = rFlip >= 0 && rFlip < N && rowWidth(N, rFlip, pinzi) === w;
    for (let c = 0; c < w; c++) {
      const v = row[c] || 0;
      if (v > 0) filledCount++;
      const cFlip = w - 1 - c;
      if (c < cFlip && v !== (row[cFlip] || 0)) {
        lrDiff.push({ r, c }, { r, c: cFlip });
      }
      if (canTb && r < rFlip && v !== (rows[rFlip][c] || 0)) {
        tbDiff.push({ r, c }, { r: rFlip, c });
      }
      if (canTb && (r < rFlip || (r === rFlip && c < cFlip)) && v !== (rows[rFlip][cFlip] || 0)) {
        rotDiff.push({ r, c }, { r: rFlip, c: cFlip });
      }
    }
  }

  return {
    filledCount,
    isLR: filledCount > 0 && lrDiff.length === 0,
    isTB: filledCount > 0 && tbDiff.length === 0,
    isHalfTurn: filledCount > 0 && rotDiff.length === 0,
    lrDiffPairs: Math.round(lrDiff.length / 2),
    tbDiffPairs: Math.round(tbDiff.length / 2),
    rotDiffPairs: Math.round(rotDiff.length / 2),
    lrDiffCells: lrDiff,
    tbDiffCells: tbDiff,
    rotDiffCells: rotDiff
  };
}

/**
 * Copy the left half of the grid cleanly onto the right half to heal Left-Right asymmetries.
 */
function fixGridLeftRightSymmetry(rows, N, pinzi) {
  let fixed = 0;
  for (let r = 0; r < N; r++) {
    const w = rowWidth(N, r, pinzi);
    const row = rows[r];
    for (let c = 0; c < Math.floor(w / 2); c++) {
      const m = w - 1 - c;
      if (row[c] !== row[m]) {
        row[m] = row[c];
        fixed++;
      }
    }
  }
  return fixed;
}

module.exports = {
  rowWidth,
  samplePixelColor,
  floodFillGrid,
  createHistoryStack,
  importMotifToGrid,
  convertGridLattice,
  gridSignature,
  createCleanDiamondStarter,
  getStampOffsets,
  analyzeGridSymmetry,
  fixGridLeftRightSymmetry
};
