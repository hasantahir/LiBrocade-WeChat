// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/cross-section.js — Scrollable 16-to-24-End Weft/Warp Cross-Section Strip (经纬截面剖视图).
// Adapted from ScotWeave Technical Weaver for Hainan Li backstrap looms:
//   * Shows vertical warp-end cross-sections (including custom warp stripes)
//   * Shows plain-weave ground tabby weft snaking over/under alternating warp ends
//   * Shows coloured supplementary pattern weft floating on the face (单面织), dipping at tie-downs (挑线)
//   * Shows discontinuous back-of-cloth carries (背面过线) cleanly beneath the warp plane

const { rgbToHex } = require('./palettes');

/**
 * Extract a scrollable 16-to-24-warp-end cross-section along weft pick `rowIdx`.
 *
 * @param {object} woven       Output of weavePanel()
 * @param {number} rowIdx      Weft pick index (0 .. nr - 1)
 * @param {number} startEnd    First warp end index in the viewport (0-based)
 * @param {number} windowEnds  Number of warp ends to display (16..24, default 20)
 */
function buildRowCrossSection(woven, rowIdx = 0, startEnd = 0, windowEnds = 20) {
  const panel = woven && woven.panel;
  if (!panel) {
    return {
      rowIdx: 0, nr: 0, totalEnds: 0, startEnd: 0, windowEnds: 20,
      rodId: 0, isOddPinzi: false, groundHex: '#203E60',
      ends: [], faceRuns: [], backRuns: [], tieCount: 0
    };
  }

  const { nc, nr, grid, gground, warpDyed, warpCol, colours, isGround, lattice } = panel;
  const b = Math.max(1, woven.stitch || 2);
  const r = Math.max(0, Math.min(nr - 1, Math.round(Number(rowIdx) || 0)));
  const totalEnds = nc * b;
  const win = Math.max(16, Math.min(24, Math.min(totalEnds, Math.round(Number(windowEnds) || 20))));
  const maxStart = Math.max(0, totalEnds - win);
  const sEnd = Math.max(0, Math.min(maxStart, Math.round(Number(startEnd) || 0)));
  const pinzi = lattice === 'pinzi';
  const isOddPinzi = pinzi && (r & 1) === 1;
  const shiftEnds = isOddPinzi ? Math.floor(b / 2) : 0;

  const groundHex = rgbToHex(colours[1] || [0.12, 0.24, 0.38]);
  const rodId = (woven.rodOfRow && woven.rodOfRow[r]) || 0;

  // Build quick lookup of face floats & back carries intersecting this row
  const rowFaceRuns = [];
  const rowBackRuns = [];
  const allRuns = Array.isArray(woven.runs) ? woven.runs : [];
  for (let i = 0; i < allRuns.length; i++) {
    if (allRuns[i].r === r) rowFaceRuns.push(allRuns[i]);
  }
  const allBack = Array.isArray(woven.backFloats) ? woven.backFloats : [];
  for (let i = 0; i < allBack.length; i++) {
    if (allBack[i].r === r) rowBackRuns.push(allBack[i]);
  }

  // Per-warp-end structural snapshot across [sEnd .. sEnd + win - 1]
  const ends = [];
  let tieCount = 0;

  for (let i = 0; i < win; i++) {
    const g = sEnd + i;
    const cRaw = Math.min(nc - 1, Math.floor(g / b));
    const idxRaw = cRaw * nr + r;
    const wCi = (warpDyed && warpDyed[idxRaw] > 0)
      ? warpDyed[idxRaw]
      : ((warpCol && warpCol[cRaw] > 0) ? warpCol[cRaw] : (gground[idxRaw] || 1));
    const warpHex = rgbToHex(colours[wCi] || colours[1]);

    // Map warp end to Pinzi-shifted brick column for pattern weft lookup
    const gShifted = g - shiftEnds;
    const cPat = gShifted >= 0 ? Math.floor(gShifted / b) : -1;
    let faceHex = '';
    let isFaceTie = false;
    let backHex = '';
    let isBackTie = false;

    if (cPat >= 0 && cPat < nc) {
      const pIdx = cPat * nr + r;
      const pCi = grid[pIdx];
      if (pCi > 0 && !isGround[pCi]) {
        faceHex = rgbToHex(colours[pCi]);
        const g0 = cPat * b + shiftEnds;
        if (pinzi) {
          // On Pinzi (品字格), each brick is an independent float bound at both of its ends:
          // between adjacent bricks of the same yarn the boundary warp end rises to bind them
          // (matching generateWif & checkTopology in pinzi.js), and outer brick ends dive behind
          // the adjacent ground warp ends on both sides.
          const nextSame = (cPat + 1 < nc) && grid[(cPat + 1) * nr + r] === pCi;
          if (nextSame && g === Math.min(totalEnds - 1, g0 + b - 1)) {
            isFaceTie = true;
            tieCount++;
          }
        } else if (woven.faceties && woven.faceties[pIdx]) {
          // Tie-down warp end inside square-grid float (matches renderer.js warp-end parity)
          const q = r * b + Math.floor(b / 2);
          const j = b === 1 ? 0 : ((q + g0) & 1);
          if (g === Math.min(totalEnds - 1, g0 + j)) {
            isFaceTie = true;
            tieCount++;
          }
        }
      }
      // Check back carries covering brick cPat
      for (let k = 0; k < rowBackRuns.length; k++) {
        const bf = rowBackRuns[k];
        if (cPat >= bf.a && cPat <= bf.b) {
          backHex = rgbToHex(colours[bf.ci] || colours[1]);
          if (woven.backties && woven.backties[pIdx]) {
            const g0 = cPat * b + shiftEnds;
            if (g === g0) isBackTie = true;
          }
          break;
        }
      }
    }

    ends.push({
      endIdx: g,
      col: cRaw,
      warpHex,
      groundOver: ((g + r) & 1) === 0,
      faceHex,
      isFaceTie,
      backHex,
      isBackTie
    });
  }

  // Coalesce contiguous face & back weft spans inside the window for smooth Bezier rendering
  const collectSpans = (keyHex, keyTie) => {
    const spans = [];
    let i = 0;
    while (i < ends.length) {
      const hex = ends[i][keyHex];
      if (!hex) { i++; continue; }
      const a = i;
      const ties = [];
      while (i < ends.length && ends[i][keyHex] === hex) {
        if (ends[i][keyTie]) ties.push(i);
        i++;
      }
      spans.push({ a, b: i - 1, hex, ties });
    }
    return spans;
  };

  const faceRuns = collectSpans('faceHex', 'isFaceTie');
  const backRuns = collectSpans('backHex', 'isBackTie');
  let brickEndTies = 0;
  if (pinzi) {
    // Each Pinzi brick span is also bound where it enters/exits into the ground warp at its two ends
    for (let s = 0; s < faceRuns.length; s++) {
      const sp = faceRuns[s];
      sp.endBindLeft = sp.a > 0 || sEnd > 0;
      sp.endBindRight = sp.b < ends.length - 1 || (sEnd + win) < totalEnds;
      if (sp.endBindLeft) brickEndTies++;
      if (sp.endBindRight) brickEndTies++;
    }
    tieCount += brickEndTies;
  }

  return {
    rowIdx: r,
    nr,
    totalEnds,
    startEnd: sEnd,
    windowEnds: win,
    rodId,
    isOddPinzi,
    lattice: lattice || 'pinzi',
    groundHex,
    ends,
    faceRuns,
    backRuns,
    tieCount,
    brickEndTies
  };
}

/**
 * Render the 16-to-24-end Weft/Warp Cross-Section Strip onto a Canvas 2D context.
 */
function renderCrossSection(ctx, section, width, height, opts = {}) {
  const zh = opts.zh !== false;
  ctx.save();
  ctx.fillStyle = '#FCFBF8';
  ctx.fillRect(0, 0, width, height);

  if (!section || !section.ends || section.ends.length === 0) {
    ctx.restore();
    return;
  }

  const { ends, faceRuns, backRuns, groundHex, startEnd, isOddPinzi } = section;
  const n = ends.length;
  const padL = 36;
  const padR = 12;
  const padTop = 18;
  const padBot = 22;
  const plotW = Math.max(40, width - padL - padR);
  const plotH = Math.max(40, height - padTop - padBot);

  const stepX = plotW / n;
  const midY = padTop + plotH * 0.50;
  const warpRx = Math.max(2.6, Math.min(7.5, stepX * 0.30));
  const warpRy = Math.max(3.2, Math.min(9.5, plotH * 0.14));
  const faceY = midY - warpRy * 2.15;
  const backY = midY + warpRy * 2.15;
  const tabbyAmp = warpRy * 1.18;

  const endX = (i) => padL + (i + 0.5) * stepX;

  // Subtle architectural zone bands & labels
  ctx.fillStyle = 'rgba(183, 71, 58, 0.045)';
  ctx.fillRect(padL, padTop, plotW, midY - warpRy - padTop);
  ctx.fillStyle = 'rgba(30, 42, 56, 0.04)';
  ctx.fillRect(padL, midY + warpRy, plotW, padTop + plotH - (midY + warpRy));

  ctx.font = '600 9px sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#9C2F24';
  ctx.fillText(zh ? '正面' : 'Face', padL - 5, faceY);
  ctx.fillStyle = '#526071';
  ctx.fillText(zh ? '经纱' : 'Warp', padL - 5, midY);
  ctx.fillStyle = '#6B7280';
  ctx.fillText(zh ? '背面' : 'Back', padL - 5, backY);

  // Top subtle legend / Pinzi odd-row note
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#6A5B4B';
  ctx.font = '600 9px sans-serif';
  const hdr = zh
    ? `经纱 #${startEnd + 1}–#${startEnd + n}${isOddPinzi ? ' · 品字奇行半针错位' : ''}`
    : `Warps #${startEnd + 1}–#${startEnd + n}${isOddPinzi ? ' · Pinzi ½-shift' : ''}`;
  ctx.fillText(hdr, padL, 3);

  // 1. Plain-weave ground tabby weft (weaving over/under alternating warp ends)
  ctx.save();
  ctx.strokeStyle = groundHex;
  ctx.lineWidth = Math.max(1.8, Math.min(3.2, warpRy * 0.42));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = endX(i);
    const y = midY + (ends[i].groundOver ? -tabbyAmp : tabbyAmp);
    if (i === 0) {
      ctx.moveTo(padL, midY);
      ctx.lineTo(x, y);
    } else {
      const px = endX(i - 1);
      const py = midY + (ends[i - 1].groundOver ? -tabbyAmp : tabbyAmp);
      const mx = (px + x) * 0.5;
      ctx.bezierCurveTo(mx, py, mx, y, x, y);
    }
  }
  ctx.lineTo(padL + plotW, midY);
  ctx.stroke();
  ctx.restore();

  // 2. Discontinuous Back-of-Cloth Carries (背面过线)
  const weftLW = Math.max(2.6, Math.min(5.0, warpRy * 0.62));
  for (let s = 0; s < backRuns.length; s++) {
    const sp = backRuns[s];
    const tieSet = new Set(sp.ties || []);
    ctx.save();
    ctx.strokeStyle = sp.hex;
    ctx.lineWidth = weftLW * 0.86;
    ctx.lineCap = 'round';
    ctx.setLineDash([4, 2]);
    ctx.beginPath();
    for (let i = sp.a; i <= sp.b; i++) {
      const x = endX(i);
      const y = tieSet.has(i) ? (midY - warpRy * 1.15) : backY;
      if (i === sp.a) ctx.moveTo(x - stepX * 0.36, y);
      else {
        const px = endX(i - 1);
        const py = tieSet.has(i - 1) ? (midY - warpRy * 1.15) : backY;
        const mx = (px + x) * 0.5;
        ctx.bezierCurveTo(mx, py, mx, y, x, y);
      }
      if (i === sp.b) ctx.lineTo(x + stepX * 0.36, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 3. Vertical Warp End Cross-Sections (elliptical yarn discs)
  for (let i = 0; i < n; i++) {
    const e = ends[i];
    const x = endX(i);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, midY, warpRx, warpRy, 0, 0, Math.PI * 2);
    ctx.fillStyle = e.warpHex;
    ctx.fill();
    ctx.strokeStyle = e.isFaceTie ? '#D97706' : 'rgba(20, 26, 36, 0.42)';
    ctx.lineWidth = e.isFaceTie ? 1.8 : 0.9;
    ctx.stroke();

    // Subtle spun highlight on warp core
    ctx.beginPath();
    ctx.ellipse(x - warpRx * 0.22, midY - warpRy * 0.25, warpRx * 0.32, warpRy * 0.28, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.fill();
    ctx.restore();
  }

  // 4. Supplementary Pattern Weft on Top Face (正面花纬 + 挑线固结下压)
  for (let s = 0; s < faceRuns.length; s++) {
    const sp = faceRuns[s];
    const tieSet = new Set(sp.ties || []);
    ctx.save();
    // Dark outline halo for high contrast on warm paper
    const tracePath = () => {
      ctx.beginPath();
      for (let i = sp.a; i <= sp.b; i++) {
        const x = endX(i);
        const y = tieSet.has(i) ? (midY + warpRy * 1.28) : faceY;
        if (i === sp.a) {
          ctx.moveTo(x - stepX * 0.42, midY);
          ctx.quadraticCurveTo(x - stepX * 0.28, y, x, y);
        } else {
          const px = endX(i - 1);
          const py = tieSet.has(i - 1) ? (midY + warpRy * 1.28) : faceY;
          const mx = (px + x) * 0.5;
          ctx.bezierCurveTo(mx, py, mx, y, x, y);
        }
        if (i === sp.b) {
          ctx.quadraticCurveTo(x + stepX * 0.28, y, x + stepX * 0.42, midY);
        }
      }
    };

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    tracePath();
    ctx.strokeStyle = 'rgba(20, 24, 32, 0.42)';
    ctx.lineWidth = weftLW + 1.6;
    ctx.stroke();

    tracePath();
    ctx.strokeStyle = sp.hex;
    ctx.lineWidth = weftLW;
    ctx.stroke();

    // Highlight every face tie-down lock point (挑线固结点) & Pinzi brick-end binding points
    const dotR = Math.max(2.2, weftLW * 0.55);
    const drawBindDot = (tx, ty, rScale = 1) => {
      ctx.fillStyle = '#D97706';
      ctx.beginPath();
      ctx.arc(tx, ty, dotR * rScale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    };
    for (const ti of tieSet) {
      drawBindDot(endX(ti), midY + warpRy * 1.28, 1);
    }
    if (section.lattice === 'pinzi') {
      if (sp.endBindLeft) drawBindDot(endX(sp.a) - stepX * 0.42, midY, 0.85);
      if (sp.endBindRight) drawBindDot(endX(sp.b) + stepX * 0.42, midY, 0.85);
    }
    ctx.restore();
  }

  // 5. Bottom Warp-End Index Ruler
  ctx.fillStyle = '#7A6C5D';
  ctx.font = '500 8px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  const labelStep = n > 20 ? 4 : 2;
  for (let i = 0; i < n; i += labelStep) {
    ctx.fillText(String(startEnd + i + 1), endX(i), height - 3);
  }
  ctx.restore();
}

module.exports = {
  buildRowCrossSection,
  renderCrossSection
};
