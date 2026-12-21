// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/renderer.js — Calibrated Matte Cotton Backstrap Loom Renderer (librocade v3.5/v3.6 parity).
// Features:
//   * Rounded matte cotton yarn grains (grain-shape=pill, grain-roundness=0.45) with 2-ply helical twist
//   * Measured hand=1 & material=cotton irregularity (float-end jitter, batten waves, ground mottle, dye lots)
//   * Tight per-grain underside shadows (zero blocky ground-tile relief boxes on pale cloths)
//   * Strict separation of look='woven' (natural ground gaps, zero dark grid lines) and look='chart'
//   * Warp-Jacquard vertical warp floats + dual-layer ground pinstripes (warp-layers=true)
//   * Countered-twining chevron heading cord (双色辫子边) & paired 2-ply classic / knotted / dense fringes
//   * Seamless warm rice-paper studio backdrop (#F2ECE2), explicit padTop/padBot/padX insets, opt-in scale-bar
//   * Unaliased artisan weaving drafts (upright numbers under rotate90, monochrome printable charts)

const { lum, hexToRgb, mixScalar, scaleRgb, rgbCss, hash } = require('./palettes');
const { rowOffset, scanLongFloats } = require('./pinzi');
const { drawSeal, SEAL_ASPECT } = require('./seal');
const { getFiberProfile, getGrainStamp, getTintedFiberTile, roundedPillPath } = require('./fibers');
const { drawQrBadge } = require('./remix-qr');

const MONO_SYMBOLS = ['■', '×', '•', '/', '▲', '+', '◆', '□'];

function addBucket(map, rgb, item) {
  const k = rgbCss(rgb);
  let arr = map.get(k);
  if (!arr) { arr = []; map.set(k, arr); }
  arr.push(item);
}

function flushRects(ctx, map) {
  for (const [color, rects] of map) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      ctx.rect(r[0], r[1], r[2], r[3]);
    }
    ctx.fill();
  }
}

function flushSegs(ctx, map, width, cap = 'butt', dash = null, phase = 0) {
  if (map.size === 0) return;
  ctx.lineWidth = width;
  ctx.lineCap = cap;
  if (dash) {
    ctx.setLineDash(dash);
    const per = dash[0] + dash[1];
    ctx.lineDashOffset = ((phase % per) + per) % per;
  } else {
    ctx.setLineDash([]);
  }
  for (const [color, segs] of map) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      ctx.moveTo(s[0], s[1]);
      ctx.lineTo(s[2], s[3]);
    }
    ctx.stroke();
  }
  if (dash) ctx.setLineDash([]);
}

/**
 * Smooth 2D value noise in [-1, 1] over block scale `block` for calibrated ground dye mottle
 * (Appendix A.3: +/-3% over 7-stitch blocks, SD ~1.4%).
 */
function smoothMottle(c, r, block, seed) {
  const gx = c / block;
  const gy = r / block;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const v00 = hash(x0, y0, seed) * 2 - 1;
  const v10 = hash(x0 + 1, y0, seed) * 2 - 1;
  const v01 = hash(x0, y0 + 1, seed) * 2 - 1;
  const v11 = hash(x0 + 1, y0 + 1, seed) * 2 - 1;
  const top = v00 + (v10 - v00) * ux;
  const bot = v01 + (v11 - v01) * ux;
  return top + (bot - top) * uy;
}

function sanitizeCanvasText(raw) {
  if (raw === undefined || raw === null) return '';
  const s = String(raw)
    .replace(/[\uFE00-\uFE0F\u200B\u200C\u200E\u200F\uFEFF]/g, '')
    .replace(/[\x00-\x1F\x7F]/g, '');
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0xD800 && code <= 0xDBFF) {
      const next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (next >= 0xDC00 && next <= 0xDFFF) {
        out += s[i] + s[i + 1];
        i++;
      }
    } else if (code >= 0xDC00 && code <= 0xDFFF) {
      // skip stray low surrogate
    } else {
      out += s[i];
    }
  }
  return out.trim();
}

function drawInlineSubdivisionFlag(ctx, code, x, y, w, h) {
  const r = Math.max(1.2, Math.min(w, h) * 0.12);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.clip();

  if (code === 'gbsct') {
    ctx.fillStyle = '#005EB8';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(1.6, h * 0.20);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.08, y - h * 0.08);
    ctx.lineTo(x + w * 1.08, y + h * 1.08);
    ctx.moveTo(x + w * 1.08, y - h * 0.08);
    ctx.lineTo(x - w * 0.08, y + h * 1.08);
    ctx.stroke();
  } else if (code === 'gbeng') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#CF142B';
    const bar = Math.max(1.6, h * 0.22);
    ctx.fillRect(x, y + (h - bar) / 2, w, bar);
    ctx.fillRect(x + (w - bar) / 2, y, bar, h);
  } else if (code === 'gbwls') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x, y, w, h * 0.5);
    ctx.fillStyle = '#00AB39';
    ctx.fillRect(x, y + h * 0.5, w, h * 0.5);
    ctx.fillStyle = '#D30731';
    ctx.beginPath();
    ctx.ellipse(x + w * 0.5, y + h * 0.52, w * 0.28, h * 0.24, -0.15, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.lineWidth = Math.max(0.6, h * 0.045);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

const SUBDIV_FLAGS = [
  { seq: '\uD83C\uDFF4\uDB40\uDC67\uDB40\uDC62\uDB40\uDC73\uDB40\uDC63\uDB40\uDC74\uDB40\uDC7F', code: 'gbsct' },
  { seq: '\uD83C\uDFF4\uDB40\uDC67\uDB40\uDC62\uDB40\uDC65\uDB40\uDC6E\uDB40\uDC67\uDB40\uDC7F', code: 'gbeng' },
  { seq: '\uD83C\uDFF4\uDB40\uDC67\uDB40\uDC62\uDB40\uDC77\uDB40\uDC6C\uDB40\uDC73\uDB40\uDC7F', code: 'gbwls' }
];

function tokenizeSubdivisionFlags(text) {
  const s = String(text || '');
  const tokens = [];
  let pos = 0;
  let hasFlag = false;
  while (pos < s.length) {
    let bestIdx = -1;
    let bestFlag = null;
    for (let i = 0; i < SUBDIV_FLAGS.length; i++) {
      const idx = s.indexOf(SUBDIV_FLAGS[i].seq, pos);
      if (idx >= 0 && (bestIdx < 0 || idx < bestIdx)) {
        bestIdx = idx;
        bestFlag = SUBDIV_FLAGS[i];
      }
    }
    if (bestIdx < 0) {
      tokens.push({ type: 'text', value: s.slice(pos) });
      break;
    }
    if (bestIdx > pos) tokens.push({ type: 'text', value: s.slice(pos, bestIdx) });
    tokens.push({ type: 'flag', code: bestFlag.code });
    hasFlag = true;
    pos = bestIdx + bestFlag.seq.length;
  }
  return { tokens, hasFlag };
}

function fillTextWithFlags(ctx, text, x, y, fontPx, maxWidth) {
  const { tokens, hasFlag } = tokenizeSubdivisionFlags(text);
  if (!hasFlag) {
    ctx.fillText(text, x, y, maxWidth);
    return;
  }

  const flagH = fontPx * 0.84;
  const flagW = flagH * 1.5;
  const pad = fontPx * 0.08;
  const widths = tokens.map((tok) => {
    if (tok.type === 'flag') return flagW + pad * 2;
    const m = ctx.measureText ? ctx.measureText(tok.value) : null;
    return (m && typeof m.width === 'number') ? m.width : tok.value.length * fontPx * 0.56;
  });
  const totalW = widths.reduce((a, b) => a + b, 0);
  const scaleX = (maxWidth && totalW > maxWidth && totalW > 0) ? (maxWidth / totalW) : 1;

  const align = ctx.textAlign || 'left';
  const baseline = ctx.textBaseline || 'alphabetic';
  let startX = x;
  if (align === 'center') startX = x - (totalW * scaleX) / 2;
  else if (align === 'right' || align === 'end') startX = x - totalW * scaleX;

  let flagY = y - flagH * 0.86;
  if (baseline === 'middle') flagY = y - flagH * 0.5;
  else if (baseline === 'top') flagY = y + fontPx * 0.08;
  else if (baseline === 'bottom') flagY = y - flagH;

  ctx.save();
  if (scaleX < 1) {
    ctx.translate(startX, 0);
    ctx.scale(scaleX, 1);
    startX = 0;
  }
  ctx.textAlign = 'left';
  let curX = startX;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'flag') {
      drawInlineSubdivisionFlag(ctx, tok.code, curX + pad, flagY, flagW, flagH);
    } else if (tok.value) {
      ctx.fillText(tok.value, curX, y);
    }
    curX += widths[i];
  }
  ctx.restore();
}

function roundedSquarePath(ctx, hs, r) {
  ctx.beginPath();
  ctx.moveTo(-hs + r, -hs);
  ctx.lineTo(hs - r, -hs);
  ctx.quadraticCurveTo(hs, -hs, hs, -hs + r);
  ctx.lineTo(hs, hs - r);
  ctx.quadraticCurveTo(hs, hs, hs - r, hs);
  ctx.lineTo(-hs + r, hs);
  ctx.quadraticCurveTo(-hs, hs, -hs, hs - r);
  ctx.lineTo(-hs, -hs + r);
  ctx.quadraticCurveTo(-hs, -hs, -hs + r, -hs);
  ctx.closePath();
}

function drawChineseSealStamp(ctx, cx, cy, size, _name, _isDarkBg) {
  return drawSeal(ctx, cx, cy, size);
}

function drawCustomSealStamp(ctx, cx, cy, size, sealText) {
  const raw = sanitizeCanvasText(sealText || '').trim();
  if (!raw) return;
  const chars = Array.from(raw).slice(0, 4);
  if (!chars.length) return;

  const hs = size * 0.5;
  const r = Math.max(2, size * 0.10);
  ctx.save();
  ctx.translate(cx, cy);

  roundedSquarePath(ctx, hs, r);
  ctx.fillStyle = '#B7282E';
  ctx.fill();

  const innerHs = hs * 0.88;
  roundedSquarePath(ctx, innerHs, Math.max(1.5, r * 0.7));
  ctx.strokeStyle = 'rgba(255, 248, 240, 0.72)';
  ctx.lineWidth = Math.max(1, size * 0.032);
  ctx.stroke();

  const sealFont = '"STKaiti", "Kaiti SC", "Songti SC", "PingFang SC", serif';
  ctx.fillStyle = '#FFF9F0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (chars.length === 1) {
    ctx.font = `700 ${Math.round(size * 0.56)}px ${sealFont}`;
    ctx.fillText(chars[0], 0, size * 0.02);
  } else if (chars.length === 2) {
    ctx.font = `700 ${Math.round(size * 0.36)}px ${sealFont}`;
    ctx.fillText(chars[0], 0, -size * 0.20);
    ctx.fillText(chars[1], 0, size * 0.22);
  } else {
    const isAscii = chars.every((ch) => ch.charCodeAt(0) < 128);
    const fs = Math.round(size * 0.31);
    ctx.font = `700 ${fs}px ${sealFont}`;
    const dx = size * 0.20;
    const dy = size * 0.20;
    const slots = isAscii
      ? [[-dx, -dy], [dx, -dy], [-dx, dy], [dx, dy]]
      : [[dx, -dy], [dx, dy], [-dx, -dy], [-dx, dy]];
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], slots[i][0], slots[i][1] + size * 0.015);
    }
  }
  ctx.restore();
}

/**
 * Seamless warm Xuan rice-paper studio backdrop (#F2ECE2) matching .studio-root
 * so the canvas has zero visible box border around the woven cloth.
 */
function drawBambooMatBackdrop(ctx, width, height) {
  ctx.fillStyle = '#F2ECE2';
  ctx.fillRect(0, 0, width, height);
}

function drawExportBackdrop(ctx, width, height, bgStyle = 'paper', clothGroundHex = '#164A6C') {
  const style = bgStyle || 'paper';
  if (style === 'bamboo') {
    ctx.fillStyle = '#F2ECE2';
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    const rad = ctx.createRadialGradient(
      width * 0.5, height * 0.46, Math.min(width, height) * 0.14,
      width * 0.5, height * 0.5, Math.max(width, height) * 0.72
    );
    rad.addColorStop(0, 'rgba(255, 253, 249, 0.55)');
    rad.addColorStop(1, 'rgba(92, 66, 44, 0.14)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
    return {
      isDark: false,
      borderCol: 'rgba(110, 86, 56, 0.35)',
      titleCol: '#241B12',
      subCol: '#5E4B35'
    };
  }
  if (style === 'charcoal') {
    const grad = ctx.createRadialGradient(width * 0.5, height * 0.4, 20, width * 0.5, height * 0.5, Math.max(width, height) * 0.75);
    grad.addColorStop(0, '#262D3B');
    grad.addColorStop(1, '#151922');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    return {
      isDark: true,
      borderCol: 'rgba(235, 224, 200, 0.26)',
      titleCol: '#F6F1E6',
      subCol: 'rgba(246, 241, 230, 0.68)'
    };
  }
  if (style === 'cloth') {
    const bgHex = clothGroundHex || '#164A6C';
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, width, height);
    const dark = lum(hexToRgb(bgHex)) < 0.52;
    return {
      isDark: dark,
      borderCol: dark ? 'rgba(255, 250, 240, 0.28)' : 'rgba(27, 38, 59, 0.24)',
      titleCol: dark ? '#F7F2E7' : '#1B263B',
      subCol: dark ? 'rgba(247, 242, 231, 0.72)' : '#5B6470'
    };
  }
  if (style === 'white') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    return {
      isDark: false,
      borderCol: '#E2DDD5',
      titleCol: '#161C26',
      subCol: '#6B7280'
    };
  }
  ctx.fillStyle = '#F7F3EC';
  ctx.fillRect(0, 0, width, height);
  return {
    isDark: false,
    borderCol: '#D5C7B2',
    titleCol: '#1B263B',
    subCol: '#7A6A58'
  };
}

/**
 * Draw countered-twining two-tone heading cord (双色辫子边, librocade v3.5 Section 2.11).
 */
function drawTwinedCord(ctx, clothW, clothH, Px, Py, tc) {
  if (!tc) return;
  const colA = tc.colA;
  const colB = tc.colB;
  const colADk = mixScalar(colA, 0, 0.24);
  const colBDk = mixScalar(colB, 0, 0.24);

  ctx.save();
  ctx.lineCap = 'round';

  if (tc.orientation === 'vertical') {
    const pitch = Math.max(2.0, Py * 1.25);
    const segW = Math.max(0.95, Px * 0.34);
    const halfOff = Math.max(0.9, Px * 0.24);
    const n = Math.ceil(clothH / pitch);

    for (const colIdx of [tc.colLeft, tc.colRight]) {
      const xc = (colIdx + 0.5) * Px;
      ctx.strokeStyle = 'rgba(10, 12, 16, 0.28)';
      ctx.lineWidth = segW * 2.4;
      ctx.beginPath();
      ctx.moveTo(xc + 0.08 * Px, 0);
      ctx.lineTo(xc + 0.08 * Px, clothH);
      ctx.stroke();

      for (let i = 0; i < n; i++) {
        const y0 = i * pitch;
        const y1 = Math.min(clothH, y0 + pitch * 0.78);
        const isA = (i & 1) === 0;
        const dk = rgbCss(isA ? colADk : colBDk);
        const lt = rgbCss(isA ? colA : colB);

        ctx.strokeStyle = dk;
        ctx.lineWidth = segW * 1.15;
        ctx.beginPath();
        ctx.moveTo(xc - halfOff, y0);
        ctx.lineTo(xc - 0.04 * Px, y1);
        ctx.stroke();
        ctx.strokeStyle = lt;
        ctx.lineWidth = segW * 0.78;
        ctx.beginPath();
        ctx.moveTo(xc - halfOff * 0.9, y0 + 0.08 * pitch);
        ctx.lineTo(xc - 0.06 * Px, y1 - 0.05 * pitch);
        ctx.stroke();

        ctx.strokeStyle = dk;
        ctx.lineWidth = segW * 1.15;
        ctx.beginPath();
        ctx.moveTo(xc + halfOff, y0);
        ctx.lineTo(xc + 0.04 * Px, y1);
        ctx.stroke();
        ctx.strokeStyle = lt;
        ctx.lineWidth = segW * 0.78;
        ctx.beginPath();
        ctx.moveTo(xc + halfOff * 0.9, y0 + 0.08 * pitch);
        ctx.lineTo(xc + 0.06 * Px, y1 - 0.05 * pitch);
        ctx.stroke();
      }
    }
  } else {
    const pitch = Math.max(2.0, Px * 0.92);
    const segW = Math.max(0.95, Py * 0.36);
    const halfOff = Math.max(0.9, Py * 0.28);
    const n = Math.ceil(clothW / pitch);

    for (const rCord of [tc.rowBottom, tc.rowTop]) {
      const yc = (rCord + 0.5) * Py;
      ctx.strokeStyle = 'rgba(10, 12, 16, 0.28)';
      ctx.lineWidth = segW * 2.4;
      ctx.beginPath();
      ctx.moveTo(0, yc - 0.10 * Py);
      ctx.lineTo(clothW, yc - 0.10 * Py);
      ctx.stroke();

      for (let i = 0; i < n; i++) {
        const x0 = i * pitch;
        const x1 = Math.min(clothW, x0 + pitch * 0.78);
        const isA = (i & 1) === 0;
        const dk = rgbCss(isA ? colADk : colBDk);
        const lt = rgbCss(isA ? colA : colB);

        ctx.strokeStyle = dk;
        ctx.lineWidth = segW * 1.15;
        ctx.beginPath();
        ctx.moveTo(x0, yc - halfOff);
        ctx.lineTo(x1, yc - 0.04 * Py);
        ctx.stroke();
        ctx.strokeStyle = lt;
        ctx.lineWidth = segW * 0.78;
        ctx.beginPath();
        ctx.moveTo(x0 + 0.08 * pitch, yc - halfOff * 0.9);
        ctx.lineTo(x1 - 0.05 * pitch, yc - 0.06 * Py);
        ctx.stroke();

        ctx.strokeStyle = dk;
        ctx.lineWidth = segW * 1.15;
        ctx.beginPath();
        ctx.moveTo(x0, yc + halfOff);
        ctx.lineTo(x1, yc + 0.04 * Py);
        ctx.stroke();
        ctx.strokeStyle = lt;
        ctx.lineWidth = segW * 0.78;
        ctx.beginPath();
        ctx.moveTo(x0 + 0.08 * pitch, yc + halfOff * 0.9);
        ctx.lineTo(x1 - 0.05 * pitch, yc + 0.06 * Py);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/**
 * Draw authentic hand-twisted multi-strand cotton fringes (paired 2-ply classic / knotted / dense).
 */
function drawTwistedFringe(ctx, params) {
  const {
    fringeDir, fringeStyle = 'classic', nc, nr, Px, Py, clothW, clothH, fringeSpan,
    warpCol, rowEdgeCol, colours, colTone, rowTone, seed, threadSize
  } = params;

  if (fringeDir === 'none') return;

  const ts = Math.max(0.05, Math.min(0.16, threadSize || 0.057));
  const gaugeNorm = (ts - 0.05) / 0.11;
  const isDense = fringeStyle === 'dense';
  const isKnotted = fringeStyle === 'knotted';

  ctx.save();
  ctx.lineCap = 'round';

  const drawSinglePlyCord = (x0, y0, cx1, cy1, cx2, cy2, x1, y1, cordW, baseCol) => {
    const dkCol = mixScalar(baseCol, 0, 0.32);
    const ltCol = mixScalar(baseCol, 1, 0.12);
    const plyOn = Math.max(0.9, cordW * 1.25);
    const plyOff = Math.max(0.8, cordW * 0.95);

    ctx.strokeStyle = 'rgba(18, 15, 10, 0.16)';
    ctx.lineWidth = cordW * 1.15;
    ctx.beginPath();
    ctx.moveTo(x0 + 0.7, y0 - 0.8);
    ctx.bezierCurveTo(cx1 + 0.8, cy1 - 0.9, cx2 + 0.9, cy2 - 1.0, x1 + 1.0, y1 - 1.1);
    ctx.stroke();

    ctx.strokeStyle = rgbCss(dkCol);
    ctx.lineWidth = cordW;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x1, y1);
    ctx.stroke();

    ctx.strokeStyle = rgbCss(ltCol);
    ctx.lineWidth = Math.max(0.45, cordW * 0.48);
    ctx.setLineDash([plyOn, plyOff]);
    ctx.beginPath();
    ctx.moveTo(x0 - 0.15, y0 + 0.15);
    ctx.bezierCurveTo(cx1 - 0.15, cy1 + 0.15, cx2 - 0.15, cy2 + 0.15, x1 - 0.15, y1 + 0.15);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  if (fringeDir === 'horizontal') {
    const fLen = fringeSpan * Px * 0.90;
    const step = isDense ? 1 : (isKnotted ? 4 : 3);
    const cordW = isDense
      ? Math.max(0.55, Py * 0.42)
      : Math.max(0.70, Py * step * (0.14 + 0.06 * gaugeNorm));

    for (let r = 1; r < nr - 1; r += step) {
      const ci = (rowEdgeCol && rowEdgeCol[r]) ? rowEdgeCol[r] : 1;
      const tone = (rowTone && rowTone[r]) ? rowTone[r] : 1;
      const baseCol = scaleRgb(colours[ci] || colours[1], tone);
      const yBase = (r + step * 0.45) * Py;

      for (const dir of [-1, 1]) {
        const x0 = dir < 0 ? 0 : clothW;
        const lock = hash(Math.floor(r / 4), dir < 0 ? 11 : 13, seed) - 0.5;
        const len = fLen * (0.76 + 0.26 * hash(r, dir < 0 ? 31 : 37, seed));
        const droop = -Py * (1.1 + 0.7 * gaugeNorm) + lock * Py * 2.2;

        if (isDense) {
          for (let layer = 0; layer < 2; layer++) {
            const dy = (layer - 0.5) * Py * 0.42;
            const dEnd = droop + (hash(r, 60 + layer, seed) - 0.5) * Py * 1.4;
            drawSinglePlyCord(
              x0, yBase + dy,
              x0 + dir * len * 0.35, yBase + dy + dEnd * 0.25,
              x0 + dir * len * 0.72, yBase + dy + dEnd * 0.75,
              x0 + dir * len, yBase + dy + dEnd,
              cordW, scaleRgb(baseCol, layer === 0 ? 0.90 : 1.04)
            );
          }
        } else if (isKnotted) {
          const kx = x0 + dir * len * 0.28;
          const ky = yBase + droop * 0.2;
          const spread = Py * 1.1;
          ctx.strokeStyle = rgbCss(mixScalar(baseCol, 0, 0.28));
          ctx.lineWidth = cordW;
          ctx.beginPath();
          ctx.moveTo(x0, yBase - spread);
          ctx.lineTo(kx, ky);
          ctx.moveTo(x0, yBase + spread);
          ctx.lineTo(kx, ky);
          ctx.stroke();
          ctx.fillStyle = rgbCss(mixScalar(baseCol, 0, 0.22));
          ctx.beginPath();
          ctx.arc(kx, ky, cordW * 1.2, 0, Math.PI * 2);
          ctx.fill();
          for (const sgn of [-1, 1]) {
            const splay = sgn * Py * 0.9 + (hash(r, sgn > 0 ? 71 : 73, seed) - 0.5) * Py * 0.9;
            drawSinglePlyCord(
              kx, ky,
              kx + dir * len * 0.24, ky + splay * 0.4,
              kx + dir * len * 0.50, ky + splay * 0.8 + droop * 0.5,
              x0 + dir * len, ky + splay + droop,
              cordW * 0.92, baseCol
            );
          }
        } else {
          for (const sgn of [-1, 1]) {
            const splay = sgn * Py * (0.45 + 0.35 * hash(r, sgn > 0 ? 41 : 43, seed));
            const tipY = droop + splay * 1.5 + (hash(r, sgn > 0 ? 53 : 59, seed) - 0.5) * Py * 1.2;
            drawSinglePlyCord(
              x0, yBase + sgn * cordW * 0.45,
              x0 + dir * len * 0.36, yBase + splay * 0.35,
              x0 + dir * len * 0.72, yBase + tipY * 0.72,
              x0 + dir * len * (0.94 + 0.08 * (sgn > 0 ? 1 : 0)), yBase + tipY,
              cordW, scaleRgb(baseCol, sgn > 0 ? 1.03 : 0.95)
            );
          }
        }
      }
    }
  } else {
    const fLen = fringeSpan * Py * 0.90;
    const step = isDense ? 1 : (isKnotted ? 4 : 3);
    const cordW = isDense
      ? Math.max(0.55, Px * 0.34)
      : Math.max(0.72, Px * step * (0.12 + 0.05 * gaugeNorm));

    for (let c = 1; c < nc - 1; c += step) {
      const ci = (warpCol && warpCol[c]) ? warpCol[c] : 1;
      const tone = (colTone && colTone[c]) ? colTone[c] : 1;
      const baseCol = scaleRgb(colours[ci] || colours[1], tone);
      const xBase = (c + step * 0.45) * Px;

      for (const dir of [-1, 1]) {
        const y0 = dir < 0 ? 0 : clothH;
        const lock = hash(Math.floor(c / 4), dir < 0 ? 11 : 13, seed) - 0.5;
        const len = fLen * (0.76 + 0.26 * hash(c, dir < 0 ? 31 : 37, seed));
        const sway = lock * Px * 1.4;

        if (isDense) {
          for (let layer = 0; layer < 2; layer++) {
            const dx = (layer - 0.5) * Px * 0.35;
            const sEnd = sway + (hash(c, 60 + layer, seed) - 0.5) * Px * 1.0;
            drawSinglePlyCord(
              xBase + dx, y0,
              xBase + dx + sEnd * 0.25, y0 + dir * len * 0.35,
              xBase + dx + sEnd * 0.72, y0 + dir * len * 0.72,
              xBase + dx + sEnd, y0 + dir * len,
              cordW, scaleRgb(baseCol, layer === 0 ? 0.90 : 1.04)
            );
          }
        } else if (isKnotted) {
          const kx = xBase + sway * 0.25;
          const ky = y0 + dir * len * 0.28;
          const spread = Px * 0.9;
          ctx.strokeStyle = rgbCss(mixScalar(baseCol, 0, 0.28));
          ctx.lineWidth = cordW;
          ctx.beginPath();
          ctx.moveTo(xBase - spread, y0);
          ctx.lineTo(kx, ky);
          ctx.moveTo(xBase + spread, y0);
          ctx.lineTo(kx, ky);
          ctx.stroke();
          ctx.fillStyle = rgbCss(mixScalar(baseCol, 0, 0.22));
          ctx.beginPath();
          ctx.arc(kx, ky, cordW * 1.25, 0, Math.PI * 2);
          ctx.fill();
          for (const sgn of [-1, 1]) {
            const splay = sgn * Px * 0.65 + (hash(c, sgn > 0 ? 71 : 73, seed) - 0.5) * Px * 0.65;
            drawSinglePlyCord(
              kx, ky,
              kx + splay * 0.35, ky + dir * len * 0.24,
              kx + splay * 0.8 + sway * 0.4, ky + dir * len * 0.52,
              kx + splay + sway, y0 + dir * len,
              cordW * 0.92, baseCol
            );
          }
        } else {
          for (const sgn of [-1, 1]) {
            const splay = sgn * Px * (0.34 + 0.26 * hash(c, sgn > 0 ? 41 : 43, seed));
            const tipX = sway + splay * 1.45 + (hash(c, sgn > 0 ? 53 : 59, seed) - 0.5) * Px * 0.9;
            drawSinglePlyCord(
              xBase + sgn * cordW * 0.45, y0,
              xBase + splay * 0.35, y0 + dir * len * 0.36,
              xBase + tipX * 0.72, y0 + dir * len * 0.72,
              xBase + tipX, y0 + dir * len * (0.94 + 0.08 * (sgn > 0 ? 1 : 0)),
              cordW, scaleRgb(baseCol, sgn > 0 ? 1.03 : 0.95)
            );
          }
        }
      }
    }
  }
  ctx.restore();
}

/** Round a brightness factor to 1/steps, so that nearly equal tones become one colour. */
function quantTone(f, steps) {
  return Math.round(f * steps) / steps;
}

/** Add one rounded grain to the current path (no beginPath: many grains share one fill). */
function addPillSubpath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  if (rad <= 0.4) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

// grains filled together in one path (a longer path is slower to rasterise)
const GRAINS_PER_FILL = 240;

/**
 * Small grains without visible twist (less than 4.5 px high), drawn as drawVectorPillGrain
 * draws them (dark rim, body, soft crown) but one fill per colour and layer instead of three
 * fills per grain.
 */
function drawPillGrainsBatched(ctx, grains, fiber, finish, roundFrac) {
  const byCol = new Map();
  for (let i = 0; i < grains.length; i++) {
    const g = grains[i];
    const k = rgbCss(g.base);
    let e = byCol.get(k);
    if (!e) { e = { base: g.base, css: k, list: [] }; byCol.set(k, e); }
    e.list.push(g);
  }
  const dkF = Math.min(0.42, (fiber.shadowDepth || 0.28) * 1.1);
  const ltF = finish === 'glossy' ? (0.12 + fiber.sheen * 0.7) : (0.06 + fiber.sheen * 0.5);
  const layer = (list, css, add) => {
    ctx.fillStyle = css;
    for (let a = 0; a < list.length; a += GRAINS_PER_FILL) {
      ctx.beginPath();
      const b = Math.min(list.length, a + GRAINS_PER_FILL);
      for (let i = a; i < b; i++) add(list[i]);
      ctx.fill();
    }
  };
  for (const e of byCol.values()) {
    layer(e.list, rgbCss(mixScalar(e.base, 0, dkF)), (g) => {
      addPillSubpath(ctx, g.x, g.y, g.w, g.h, Math.min(g.w * 0.5, g.h * 0.5, (g.vert ? g.w : g.h) * roundFrac));
    });
    layer(e.list, e.css, (g) => {
      const rad = Math.min(g.w * 0.5, g.h * 0.5, (g.vert ? g.w : g.h) * roundFrac);
      const rim = Math.min(g.h * 0.14, 1.3);
      addPillSubpath(ctx, g.x + rim * 0.4, g.y + rim * 0.9, Math.max(0.5, g.w - rim * 0.8), Math.max(0.5, g.h - rim * 1.15), Math.max(0, rad - rim * 0.4));
    });
    const crowned = e.list.filter((g) => g.h >= 3.2);
    if (crowned.length) {
      layer(crowned, rgbCss(mixScalar(e.base, 1, ltF)), (g) => {
        const rad = Math.min(g.w * 0.5, g.h * 0.5, (g.vert ? g.w : g.h) * roundFrac);
        const ch = g.h * (finish === 'glossy' ? 0.28 : 0.22);
        addPillSubpath(ctx, g.x + rad * 0.45, g.y + g.h * 0.62, Math.max(0.5, g.w - rad * 0.9), ch, ch * 0.45);
      });
    }
  }
}

function drawVectorPillGrain(ctx, x, y, w, h, rad, baseRgb, fiber, finish, isBack) {
  const baseCss = rgbCss(baseRgb);
  const dkCss = rgbCss(mixScalar(baseRgb, 0, Math.min(0.42, (fiber.shadowDepth || 0.28) * 1.1)));
  const ltCss = rgbCss(mixScalar(baseRgb, 1, finish === 'glossy' ? (0.12 + fiber.sheen * 0.7) : (0.06 + fiber.sheen * 0.5)));

  roundedPillPath(ctx, x, y, w, h, rad);
  ctx.fillStyle = dkCss;
  ctx.fill();

  const rim = Math.min(h * 0.14, 1.3);
  roundedPillPath(ctx, x + rim * 0.4, y + rim * 0.9, Math.max(0.5, w - rim * 0.8), Math.max(0.5, h - rim * 1.15), Math.max(0, rad - rim * 0.4));
  ctx.fillStyle = baseCss;
  ctx.fill();

  if (h >= 3.2) {
    const ch = h * (finish === 'glossy' ? 0.28 : 0.22);
    const cy = y + h * 0.62;
    roundedPillPath(ctx, x + rad * 0.45, cy, Math.max(0.5, w - rad * 0.9), ch, ch * 0.45);
    ctx.fillStyle = ltCss;
    ctx.fill();
  }

  if (h >= 4.5 && (fiber.twistAlpha || 0) > 0.01) {
    ctx.save();
    roundedPillPath(ctx, x, y, w, h, rad);
    ctx.clip();
    const pitch = Math.max(3.2, h * 1.26);
    const slant = h * 0.62 * (isBack ? -1 : 1);
    ctx.strokeStyle = `rgba(0, 0, 0, ${Math.min(0.28, (fiber.twistAlpha || 0.15) * 1.1).toFixed(2)})`;
    ctx.lineWidth = Math.max(0.6, h * 0.085);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    for (let gx = x - pitch; gx < x + w + pitch; gx += pitch) {
      ctx.moveTo(gx, y);
      ctx.lineTo(gx + slant, y + h);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawScaleBar(ctx, x, y, cmPx, isDark) {
  if (!(cmPx >= 8 && cmPx <= 420)) return;
  ctx.save();
  const col = isDark ? 'rgba(240, 234, 222, 0.72)' : 'rgba(38, 34, 28, 0.70)';
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.lineWidth = 1.0;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + cmPx, y);
  for (let mm = 0; mm <= 10; mm++) {
    const tx = x + (cmPx * mm) / 10;
    const th = (mm === 0 || mm === 10) ? 5.5 : (mm === 5 ? 4.0 : 2.6);
    ctx.moveTo(tx, y);
    ctx.lineTo(tx, y - th);
  }
  ctx.stroke();
  ctx.font = '600 9px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('1 cm', x + cmPx + 5, y - 2);
  ctx.restore();
}

/**
 * Render woven cloth with calibrated matte cotton grains and hand-woven micro-variation.
 */
function renderCloth(ctx, woven, width, height, opts = {}) {
  const mode = opts.mode || 'face';
  const look = opts.look === 'chart' ? 'chart' : 'woven';
  const zoomLevel = opts.zoomLevel || 'full';
  const revealRatio = opts.revealRatio !== undefined ? opts.revealRatio : 1;
  const panX = opts.panX || 0;
  const panY = opts.panY || 0;
  const userScale = opts.userScale || 1.0;

  const { panel, runs, backFloats, backPasses, colTone, rowTone, rowThreads, stitch, warpAspect } = woven;
  const { nc, nr, grid, gground, warpDyed, warpCol, warpUpperCol, warpLowerCol, rowEdgeCol, colours, isGround, lattice, seed, twinedCord } = panel;
  const isEmbroidery = (woven.technique || panel.technique) === 'embroidery';
  const isWarpJacquard = (woven.technique || panel.technique) === 'warp_jacquard';
  const pinzi = !isEmbroidery && !isWarpJacquard && lattice === 'pinzi';
  const b = stitch || 2;
  const isBack = mode === 'back';
  const ts = woven.threadSize || 0.057;
  const aspect = warpAspect || (pinzi ? 2.0 : (isEmbroidery ? 1.0 : 0.78));

  const effectiveFringeDir = opts.fringe === false
    ? 'none'
    : (opts.fringeDir || woven.fringeDir || panel.fringeDir || 'vertical');
  const showFringe = zoomLevel === 'full' && effectiveFringeDir !== 'none';
  const fringeStyle = opts.fringeStyle || 'classic';

  ctx.save();
  let backdropIsDark = false;
  if (opts.bgStyle === 'transparent' || opts.bgStyle === 'none') {
    // caller owns backdrop
  } else if (opts.bgStyle) {
    const theme = drawExportBackdrop(ctx, width, height, opts.bgStyle, opts.clothGroundHex);
    backdropIsDark = !!theme.isDark;
  } else if (opts.bgColor) {
    ctx.fillStyle = opts.bgColor;
    ctx.fillRect(0, 0, width, height);
    backdropIsDark = lum(hexToRgb(opts.bgColor)) < 0.5;
  } else {
    drawBambooMatBackdrop(ctx, width, height);
  }

  const fringeSpan = showFringe
    ? (effectiveFringeDir === 'horizontal'
        ? Math.max(4.5, nc * 0.065)
        : Math.max(4.5, nr * 0.062))
    : 0;
  const fringeCols = (showFringe && effectiveFringeDir === 'horizontal') ? fringeSpan : 0;
  const fringeRows = (showFringe && effectiveFringeDir === 'vertical') ? fringeSpan : 0;

  const isLandscape = width > height;
  const clothSpanW = (nc + fringeCols * 2) * aspect;
  const clothSpanH = nr + fringeRows * 2;
  const rotate90 = opts.rotate90 !== undefined
    ? !!opts.rotate90
    : (opts.autoRotateLandscape === true && isLandscape && clothSpanH > clothSpanW);

  const padX = opts.padX !== undefined ? opts.padX : (opts.pad !== undefined ? opts.pad : (zoomLevel === 'full' ? (isLandscape ? 14 : 4) : 0));
  const padTop = opts.padTop !== undefined ? opts.padTop : (opts.pad !== undefined ? opts.pad : (zoomLevel === 'full' ? (isLandscape ? 42 : 84) : 0));
  const padBot = opts.padBot !== undefined ? opts.padBot : (opts.pad !== undefined ? opts.pad : (zoomLevel === 'full' ? (isLandscape ? 54 : 92) : 0));
  const availW = Math.max(10, width - padX * 2);
  const availH = Math.max(10, height - padTop - padBot);

  let P;
  const gaugeFactor = ts / 0.057;
  if (zoomLevel === 'macro') {
    P = Math.max(10, Math.min(24, (Math.min(width, height) / (20 * Math.sqrt(aspect))) * Math.sqrt(gaugeFactor)));
  } else if (zoomLevel === 'hero') {
    const baseHeroP = Math.min(availW, availH) / (58 * Math.sqrt(aspect));
    P = Math.max(3.4, Math.min(13.0, baseHeroP * Math.sqrt(gaugeFactor)));
  } else if (rotate90) {
    P = Math.min(availW / clothSpanH, availH / clothSpanW);
  } else {
    P = Math.min(availW / clothSpanW, availH / clothSpanH);
  }
  P = Math.max(1.2, Math.min(28, P * userScale));

  const Px = P * aspect;
  const Py = P;
  const Tx = Px / b;
  const clothW = nc * Px;
  const clothH = nr * Py;

  const visClothTotalH = rotate90 ? (clothSpanW * P) : (clothSpanH * P);
  const freeVertSpace = availH - visClothTotalH;
  const canShowMacroInset = !!opts.showMacroInset
    && zoomLevel === 'full'
    && !isLandscape
    && !rotate90
    && revealRatio >= 0.999
    && Math.abs(userScale - 1) < 0.03
    && Math.abs(panX) < 2
    && Math.abs(panY) < 2
    && freeVertSpace >= 122;

  // Reserve vertical space for the Live Macro Loupe & Yarn Spec card when a horizontal patch
  // sits inside a tall portrait canvas, placing the cloth at a natural optical top-third position.
  const insetCardH = canShowMacroInset ? Math.min(168, Math.max(114, Math.round(freeVertSpace - 24))) : 0;
  const insetGap = canShowMacroInset ? 14 : 0;
  const blockH = visClothTotalH + insetGap + insetCardH;
  const blockTop = canShowMacroInset
    ? (padTop + Math.max(6, Math.round((availH - blockH) * 0.44)))
    : 0;

  const centerX = width / 2 + panX;
  let baseCenterY = zoomLevel === 'full' ? (padTop + availH / 2) : (height / 2);
  if (opts.centerYOverride !== undefined) {
    baseCenterY = opts.centerYOverride;
  } else if (canShowMacroInset) {
    baseCenterY = blockTop + visClothTotalH * 0.5;
  }
  const centerY = baseCenterY + panY;

  ctx.save();
  ctx.translate(centerX, centerY);
  if (rotate90) ctx.rotate(Math.PI / 2);
  ctx.scale(1, -1);
  ctx.translate(-clothW / 2, -clothH / 2);

  if (isBack) {
    ctx.translate(clothW, 0);
    ctx.scale(-1, 1);
  }

  if (zoomLevel === 'full' && opts.shadow !== false) {
    ctx.fillStyle = 'rgba(20, 16, 10, 0.06)';
    ctx.fillRect(5, -9, clothW, clothH);
    ctx.fillStyle = 'rgba(20, 16, 10, 0.11)';
    ctx.fillRect(2.5, -4.5, clothW, clothH);
    ctx.fillStyle = rgbCss(colours[1] || [0.1, 0.2, 0.25]);
    ctx.fillRect(0, 0, clothW, clothH);
  }

  const maxRow = nr;
  const isAnimating = revealRatio < 0.999;
  const revealX = isAnimating ? Math.max(0, Math.min(clothW, revealRatio * clothW)) : clothW;
  const isInteractive = !!opts.interactive;
  const isHighQuality = !!opts.highQuality;
  const detail = opts.detail !== undefined
    ? opts.detail
    : (isInteractive
      ? (P >= 2.0 ? 2 : 1)
      : (isHighQuality ? 3 : (P >= 4.2 ? 3 : (P >= 1.5 ? 2 : 1))));
  const yarns = look === 'woven' && detail >= 2;
  const fiber = getFiberProfile(opts.fiberProfile || woven.fiberProfile || (panel && panel.fiberProfile) || 'handspun');
  const materialPlain = (opts.material || woven.material) === 'plain';
  const hand = (look === 'chart' || materialPlain || isInteractive)
    ? 0
    : Math.max(0, Math.min(1, opts.hand !== undefined ? opts.hand : (woven.hand !== undefined ? woven.hand : 1)));

  let xMin, xMax, yMin, yMax;
  if (rotate90) {
    xMin = clothW / 2 - centerY - 28;
    xMax = clothW / 2 + (height - centerY) + 28;
    yMin = clothH / 2 - centerX - 28;
    yMax = clothH / 2 + (width - centerX) + 28;
  } else {
    xMin = clothW / 2 - centerX - 28;
    xMax = clothW / 2 + (width - centerX) + 28;
    yMin = clothH / 2 - (height - centerY) - 28;
    yMax = clothH / 2 + centerY + 28;
  }
  if (isBack) {
    const bxMin = clothW - xMax;
    const bxMax = clothW - xMin;
    xMin = bxMin;
    xMax = bxMax;
  }
  const visColLo = Math.max(0, Math.floor(xMin / Px));
  const visColHi = Math.min(nc - 1, Math.ceil(xMax / Px));
  const visRowLo = Math.max(0, Math.floor(yMin / Py));
  const visRowHi = Math.min(maxRow - 1, Math.ceil(yMax / Py));

  // 1. Hand-twisted cotton fringes
  if (showFringe) {
    drawTwistedFringe(ctx, {
      fringeDir: effectiveFringeDir,
      fringeStyle,
      nc, nr, Px, Py, clothW, clothH, fringeSpan,
      warpCol, rowEdgeCol, colours, colTone, rowTone, seed,
      threadSize: ts, stitch: b
    });
  }

  // 2. Authentic Warp-Faced Ground (parallel ground ribs + fine warp ends + 7-stitch cotton mottle)
  const gfill = new Map();
  const reppBody = new Map();
  const reppCrown = new Map();
  const microWarpTicks = [];
  const warpLayerTicks = new Map();
  const groundEnds = Math.max(2, Math.round(b * aspect));
  const endStep = Px / groundEnds;

  for (let r = visRowLo; r <= visRowHi; r++) {
    const rTone = (rowTone && rowTone[r]) ? rowTone[r] : 1;
    const battenWave = hand > 0 ? (1 + hand * 0.018 * Math.sin(r * 0.48 + (seed % 17))) : 1;
    const y = r * Py;
    const yc = (r + 0.5) * Py;
    let c = visColLo;
    while (c <= visColHi) {
      const idx = c * nr + r;
      const gi = (isWarpJacquard && isBack && warpUpperCol)
        ? warpUpperCol[c]
        : (warpDyed[idx] > 0 ? warpDyed[idx] : (gground[idx] || 1));
      let c1 = c + 1;
      const mottleBlock = Math.floor(c / 7);
      while (c1 <= visColHi) {
        const i2 = c1 * nr + r;
        const g2 = (isWarpJacquard && isBack && warpUpperCol)
          ? warpUpperCol[c1]
          : (warpDyed[i2] > 0 ? warpDyed[i2] : (gground[i2] || 1));
        if (g2 !== gi) break;
        if (hand > 0 && Math.floor(c1 / 7) !== mottleBlock) break;
        c1++;
      }
      const x = c * Px;
      const spanW = (c1 - c) * Px;
      const mottle = hand > 0 ? (1 + hand * 0.03 * smoothMottle((c + c1) * 0.5, r, 7, seed + 91)) : 1;
      const base = scaleRgb(colours[gi] || colours[1], quantTone(rTone * battenWave * mottle, 100));
      const valley = yarns ? mixScalar(base, 0, detail >= 3 ? 0.14 : 0.11) : base;
      addBucket(gfill, valley, [x - 0.15, y - 0.15, spanW + 0.3, Py + 0.3]);

      if (yarns) {
        const ridgeCol = mixScalar(base, 1, fiber.id === 'silk' ? 0.04 : 0.015);
        const crownCol = mixScalar(base, 1, 0.035 + 0.03 * lum(base) + fiber.sheen * 0.35);
        addBucket(reppBody, ridgeCol, [x, yc, x + spanW, yc]);
        addBucket(reppCrown, crownCol, [x, yc + 0.12 * Py, x + spanW, yc + 0.12 * Py]);

        if (detail >= 2 && endStep >= 1.6) {
          const phase = ((r & 1) === 1 ? 0.5 : 0) * endStep;
          const tickHalf = 0.36 * Py;
          for (let xt = x + phase; xt < x + spanW; xt += endStep) {
            microWarpTicks.push([xt, yc - tickHalf, xt, yc + tickHalf]);
          }
        }

        if (isWarpJacquard && opts.warpLayers !== false && warpUpperCol && warpLowerCol && endStep >= 1.4) {
          for (let cc = c; cc < c1; cc++) {
            const altCi = isBack ? warpLowerCol[cc] : warpUpperCol[cc];
            const altCol = mixScalar(colours[altCi] || base, base, 0.58);
            const wx0 = cc * Px;
            for (let ei = 1; ei < groundEnds; ei += 2) {
              const xt = wx0 + (ei + 0.5) * endStep;
              addBucket(warpLayerTicks, altCol, [xt, yc - 0.38 * Py, xt, yc + 0.38 * Py]);
            }
          }
        }
      }
      c = c1;
    }
  }

  flushRects(ctx, gfill);
  if (yarns) {
    flushSegs(ctx, reppBody, Math.max(0.75, 0.78 * Py), 'butt');
    flushSegs(ctx, reppCrown, Math.max(0.40, 0.22 * Py), 'butt');
    if (microWarpTicks.length > 0) {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.09)';
      ctx.lineWidth = Math.max(0.45, Math.min(1.1, endStep * 0.18));
      ctx.lineCap = 'butt';
      ctx.beginPath();
      for (let i = 0; i < microWarpTicks.length; i++) {
        const s = microWarpTicks[i];
        ctx.moveTo(s[0], s[1]);
        ctx.lineTo(s[2], s[3]);
      }
      ctx.stroke();
    }
    if (warpLayerTicks.size > 0) {
      flushSegs(ctx, warpLayerTicks, Math.max(0.55, endStep * 0.42), 'butt');
    }
  }

  // Clip woven pattern floats to left-to-right active weaving front [0 .. revealX]
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, revealX, clothH);
  ctx.clip();

  // 3. Discontinuous back-of-cloth weft turns
  if (isBack && !isEmbroidery && !isWarpJacquard) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.72;
    for (const p of backPasses) {
      if (p.r < visRowLo || p.r > visRowHi) continue;
      if (!p.next || p.next.r >= maxRow) continue;
      const q = p.next;
      if (Math.abs(q.r - p.r) > 2) continue;
      const hi = (p.r & 1) === 0;
      const offP = rowOffset(lattice, p.r);
      const offQ = rowOffset(lattice, q.r);
      const x0 = ((hi ? (p.b + 0.92) : (p.a + 0.08)) + offP) * Px;
      const y0 = (p.r + 0.5) * Py;
      const x3 = ((hi ? (q.b + 0.92) : (q.a + 0.08)) + offQ) * Px;
      const y3 = (q.r + 0.5) * Py;
      if (Math.abs(x3 - x0) > 3.2 * Px) continue;
      const col = mixScalar(colours[p.ci], 0, 0.28);
      ctx.strokeStyle = rgbCss(col);
      ctx.lineWidth = Math.max(0.7, 0.26 * Py);
      const bulge = (hi ? 0.22 : -0.22) * Px;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.bezierCurveTo(x0 + bulge, y0, x3 + bulge, y3, x3, y3);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. Calibrated Matte Cotton Pattern Grains (grain-shape=pill, grain-roundness=0.45)
  const activeRuns = (isBack && !isEmbroidery && !isWarpJacquard) ? backFloats : runs;
  const renderStyle = (opts.renderStyle === 'dot' || opts.renderStyle === 'vector') ? opts.renderStyle : 'stitch';
  const grainShape = opts.grainShape || (isWarpJacquard ? 'brick' : 'pill');
  const roundFrac = grainShape === 'brick'
    ? 0.08
    : (opts.grainRoundness !== undefined ? opts.grainRoundness : (fiber.roundness !== undefined ? fiber.roundness : 0.45));
  const finish = opts.yarnFinish || (fiber.matte === false ? 'glossy' : 'matte');
  const vividBoost = opts.vivid === true ? 1.08 : 1.0;

  const coverAlong = opts.grainCoverAlong || (isWarpJacquard ? 0.92 : (pinzi ? 0.84 : 0.86));
  const coverAcross = opts.grainCoverAcross || (isWarpJacquard ? 0.86 : (pinzi ? 0.86 : 0.88));
  const useChartBorders = look === 'chart' || opts.cellSeparators === true;

  const flatRects = new Map();
  const dotCircles = new Map();
  const chartBorders = new Map();
  const bind = new Map();
  const pillGrains = [];

  const boostVivid = (rgb) => {
    if (vividBoost === 1.0) return rgb;
    const lv = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    return [
      Math.max(0, Math.min(1, lv + (rgb[0] - lv) * vividBoost)),
      Math.max(0, Math.min(1, lv + (rgb[1] - lv) * vividBoost)),
      Math.max(0, Math.min(1, lv + (rgb[2] - lv) * vividBoost))
    ];
  };

  for (let i = 0; i < activeRuns.length; i++) {
    const run = activeRuns[i];
    const isVert = run.axis === 'v';

    if (isVert) {
      if (run.c < visColLo - 1 || run.c > visColHi + 1) continue;
      if (run.b < visRowLo - 1 || run.a > visRowHi + 1) continue;
    } else {
      if (run.r < visRowLo || run.r > visRowHi) continue;
      if (run.b < visColLo - 1 || run.a > visColHi + 1) continue;
      if (isAnimating && (run.a + (isEmbroidery ? 0 : rowOffset(lattice, run.r))) * Px > revealX + Px) continue;
    }

    const runCi = (isWarpJacquard && isBack && warpLowerCol)
      ? warpLowerCol[isVert ? run.c : run.a]
      : run.ci;
    const rRef = isVert ? run.a : run.r;
    const cRef = isVert ? run.c : run.a;

    const lotFactor = hand > 0 ? (1 + hand * 0.03 * (hash(runCi, Math.floor(rRef / 24), seed + 53) * 2 - 1)) : 1;
    const slubAmp = fiber.slubAmp !== undefined ? fiber.slubAmp : 0.04;
    const grainFactor = hand > 0 ? (1 + hand * slubAmp * (hash(cRef, rRef, seed + 17) * 2 - 1)) : 1;
    const rTone = (rowTone && rowTone[rRef]) ? rowTone[rRef] : 1;
    // Tones in steps of 2 % (below what the eye separates between neighbouring grains): grains
    // of one tone are filled together, and share one pre-baked sprite.
    const base = boostVivid(scaleRgb(colours[runCi] || colours[1], quantTone(rTone * lotFactor * grainFactor, 50)));

    if (renderStyle === 'dot') {
      const pureCol = boostVivid(colours[runCi]);
      const rad = Math.max(0.8, Math.min(Px, Py) * 0.38);
      if (isVert) {
        for (let sr = run.a; sr <= run.b; sr++) {
          addBucket(dotCircles, pureCol, [(run.c + 0.5) * Px, (sr + 0.5) * Py, rad]);
        }
      } else {
        const off = (isEmbroidery || isWarpJacquard) ? 0 : rowOffset(lattice, run.r);
        const yc = (run.r + 0.5) * Py;
        for (let sc = run.a; sc <= run.b; sc++) {
          addBucket(dotCircles, pureCol, [(sc + 0.5 + off) * Px, yc, rad]);
        }
      }
      continue;
    }

    if (look === 'chart' || renderStyle === 'vector' || !yarns) {
      const pureCol = (look === 'chart' || renderStyle === 'vector') ? boostVivid(colours[runCi]) : base;
      if (isVert) {
        const x0 = run.c * Px + 0.06 * Px;
        const y0 = run.a * Py + 0.06 * Py;
        const w = Math.max(0.6, Px * 0.88);
        const h = Math.max(0.6, (run.b - run.a + 1) * Py - 0.12 * Py);
        addBucket(flatRects, pureCol, [x0, y0, w, h]);
      } else {
        const off = (isEmbroidery || isWarpJacquard) ? 0 : rowOffset(lattice, run.r);
        const hh = Py * (look === 'chart' ? 0.94 : coverAcross);
        const ge = Px * (look === 'chart' ? 0.03 : (1 - coverAlong) * 0.5);
        const x0 = (run.a + off) * Px + ge;
        const w = Math.max(0.6, (run.b - run.a + 1) * Px - ge * 2);
        const yc = (run.r + 0.5) * Py;
        addBucket(flatRects, pureCol, [x0, yc - hh * 0.5, w, hh]);
        if (useChartBorders) {
          const gcol = colours[gground[run.a * nr + run.r] || 1];
          const sepCol = mixScalar(gcol, 0, 0.48);
          // Interior boundaries of multi-cell square runs
          for (let sc = run.a + 1; sc <= run.b; sc++) {
            const sxc = (sc + off) * Px;
            addBucket(chartBorders, sepCol, [sxc, yc - hh * 0.5, sxc, yc + hh * 0.5]);
          }
          // Boundary between adjacent Pinzi bricks (or adjacent runs of any yarn) on the same row
          if (run.b + 1 < nc) {
            const nextCi = panel.grid[(run.b + 1) * nr + run.r];
            if (nextCi > 0 && !panel.isGround[nextCi]) {
              const sxc = (run.b + 1 + off) * Px;
              addBucket(chartBorders, sepCol, [sxc, yc - hh * 0.5, sxc, yc + hh * 0.5]);
            }
          }
        }
      }
      continue;
    }

    const segs = [];
    const ties = isEmbroidery ? [] : (run.ties || []);
    let s0 = run.a;
    for (let ti = 0; ti < ties.length; ti++) {
      if (ties[ti] > s0) segs.push([s0, ties[ti] - 1]);
      s0 = ties[ti] + 1;
    }
    if (s0 <= run.b) segs.push([s0, run.b]);

    if (isVert) {
      for (let si = 0; si < segs.length; si++) {
        const [sa, sb] = segs[si];
        const spanH = (sb - sa + 1) * Py;
        const gapY = Py * (1 - coverAlong);
        const jB = hand * (hash(run.c, sa, seed + 3) - 0.5) * 0.084 * spanH;
        const jT = hand * (hash(run.c, sb, seed + 7) - 0.5) * 0.084 * spanH;
        const gw = Math.max(1.0, Px * coverAcross);
        const gh = Math.max(1.0, spanH - gapY + (jT - jB));
        const gx = (run.c + 0.5) * Px - gw * 0.5;
        const gy = sa * Py + gapY * 0.5 + jB;
        pillGrains.push({ x: gx, y: gy, w: gw, h: gh, base, vert: true });
      }
      for (let ti = 0; ti < ties.length; ti++) {
        const tr = ties[ti];
        const yc = (tr + 0.5) * Py;
        const bc = scaleRgb(colours[gground[run.c * nr + tr] || 1], colTone[run.c] || 1);
        addBucket(bind, bc, [run.c * Px + 0.1 * Px, yc, (run.c + 1) * Px - 0.1 * Px, yc]);
      }
      continue;
    }

    const off = isEmbroidery ? 0 : rowOffset(lattice, run.r);
    const nSub = (!isEmbroidery && rowThreads && rowThreads[run.r] > 1) ? rowThreads[run.r] : 1;
    const rowWave = hand > 0 ? (hand * 0.045 * Py * Math.sin(run.r * 0.65 + (cRef * 0.18))) : 0;

    for (let si = 0; si < segs.length; si++) {
      const [sa, sb] = segs[si];
      const lenCells = sb - sa + 1;
      const cellSpanW = lenCells * Px;
      const gapX = Px * (1 - coverAlong);
      const jL = hand * (hash(sa, run.r, seed + 3) - 0.5) * 0.084 * cellSpanW;
      const jR = hand * (hash(sb, run.r, seed + 7) - 0.5) * 0.084 * cellSpanW;
      const jH = hand * (hash(sa, run.r, seed + 13) - 0.5) * 0.065 * Py;
      const gx = (sa + off) * Px + gapX * 0.5 + jL;
      const gw = Math.max(1.0, cellSpanW - gapX + (jR - jL));
      const totalH = Math.max(1.0, Py * coverAcross + jH);
      const yCenter = (run.r + 0.5) * Py + rowWave;

      if (nSub === 1) {
        pillGrains.push({ x: gx, y: yCenter - totalH * 0.5, w: gw, h: totalH, base, vert: false });
      } else {
        const subH = (totalH * 0.94) / nSub;
        const yBottom = yCenter - totalH * 0.5;
        for (let st = 0; st < nSub; st++) {
          const stTone = 1 + (st - (nSub - 1) * 0.5) * 0.03;
          pillGrains.push({
            x: gx,
            y: yBottom + st * (totalH / nSub) + (totalH / nSub - subH) * 0.5,
            w: gw,
            h: subH,
            base: scaleRgb(base, quantTone(stTone, 50)),
            vert: false
          });
        }
      }
    }

    if (isEmbroidery) {
      const gcol = colours[gground[run.a * nr + run.r] || 1];
      const yc = (run.r + 0.5) * Py;
      for (let st = run.a + 3; st <= run.b; st += 3) {
        const xc = st * Px;
        addBucket(bind, mixScalar(gcol, 0, 0.25), [xc, yc - Py * 0.42, xc, yc + Py * 0.42]);
      }
    } else {
      const yc = (run.r + 0.5) * Py;
      for (let ti = 0; ti < ties.length; ti++) {
        const t = ties[ti];
        const shift = pinzi ? ((run.r & 1) * Math.floor(b / 2)) : 0;
        const g0 = t * b + shift;
        const q = run.r * b + Math.floor(b / 2);
        const j = b === 1 ? 0 : ((q + g0 + (isBack ? 1 : 0)) & 1);
        const xc = (Math.min(nc * b - 1, g0 + j) + 0.5) * Tx;
        const bc = scaleRgb(colours[gground[t * nr + run.r] || 1], colTone[t] || 1);
        addBucket(bind, bc, [xc, yc - Py * 0.44, xc, yc + Py * 0.44]);
      }
    }
  }

  flushRects(ctx, flatRects);
  if (dotCircles.size > 0) {
    for (const [color, list] of dotCircles.entries()) {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < list.length; i++) {
        const d = list[i];
        ctx.moveTo(d[0] + d[2], d[1]);
        ctx.arc(d[0], d[1], d[2], 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }
  if (chartBorders.size > 0) {
    flushSegs(ctx, chartBorders, Math.max(0.6, Px * 0.10), 'butt');
  }

  // Flush calibrated matte rounded cotton grains with tight, ground-adaptive per-grain shadows
  if (pillGrains.length > 0) {
    const isLightGround = lum(colours[1] || [0.1, 0.1, 0.1]) > 0.58;
    const shAlpha = isLightGround
      ? Math.min(0.20, (fiber.shadowDepth || 0.28) * 0.62)
      : Math.min(0.36, (fiber.shadowDepth || 0.28) * 1.00);
    const shDx = Math.max(0.4, Math.min(1.3, Py * 0.12));
    const shDy = Math.max(0.45, Math.min(1.5, Py * 0.15));
    ctx.fillStyle = `rgba(6, 5, 4, ${shAlpha.toFixed(2)})`;
    for (let a0 = 0; a0 < pillGrains.length; a0 += GRAINS_PER_FILL) {
      const b0 = Math.min(pillGrains.length, a0 + GRAINS_PER_FILL);
      ctx.beginPath();
      for (let i = a0; i < b0; i++) {
        const g = pillGrains[i];
        addPillSubpath(ctx, g.x + shDx, g.y - shDy, g.w, g.h, (g.vert ? g.w : g.h) * roundFrac);
      }
      ctx.fill();
    }

    const canDrawImg = typeof ctx.drawImage === 'function';
    const twistDir = opts.twist === 'Z' ? 'Z' : (isBack ? 'Z' : 'S');
    const stampOpts = { roundness: roundFrac, twist: twistDir, yarnFinish: finish };
    // sprites are baked in screen pixels (opts.pixelRatio), or they blur on a 2x screen
    const spriteScale = Math.max(1, Math.min(2, Number(opts.pixelRatio) || 1));
    const plain = [];
    ctx.save();
    ctx.scale(1, -1); // the cloth is drawn y-up, the sprites y-down
    for (let i = 0; i < pillGrains.length; i++) {
      const g = pillGrains[i];
      const stamp = (canDrawImg && !g.vert && g.w >= 3.2 && g.h >= 2.8)
        ? getGrainStamp(fiber.id, rgbCss(g.base), g.w * spriteScale, g.h * spriteScale, stampOpts)
        : null;
      if (stamp) ctx.drawImage(stamp, g.x, -(g.y + g.h), g.w, g.h);
      else plain.push(g);
    }
    ctx.restore();

    const small = [];
    for (let i = 0; i < plain.length; i++) {
      const g = plain[i];
      if (g.h < 4.5) { small.push(g); continue; }
      const rad = Math.min(g.w * 0.5, g.h * 0.5, (g.vert ? g.w : g.h) * roundFrac);
      drawVectorPillGrain(ctx, g.x, g.y, g.w, g.h, rad, g.base, fiber, finish, isBack);
    }
    if (small.length) drawPillGrainsBatched(ctx, small, fiber, finish, roundFrac);
  }

  if (bind.size > 0) {
    flushSegs(ctx, bind, Math.max(0.70, Math.min(Tx * 0.86, Px * 0.24)), 'butt');
  }

  // 4b. Direction-Aware Countered-Twining Heading Cord
  if (twinedCord && !isBack && revealRatio > 0.95 && effectiveFringeDir !== 'none') {
    const tc = {
      ...twinedCord,
      orientation: effectiveFringeDir === 'horizontal' ? 'vertical' : 'horizontal'
    };
    drawTwinedCord(ctx, clothW, clothH, Px, Py, tc);
  }

  ctx.restore(); // end cloth clip

  // 4c. Optional soft vertical drape folds
  const drapeFolds = Number(opts.drape) || 0;
  if (drapeFolds > 0 && revealRatio > 0.99) {
    const drapeDepth = Math.max(0.05, Math.min(0.45, opts.drapeDepth !== undefined ? opts.drapeDepth : 0.22));
    const grad = ctx.createLinearGradient(0, 0, clothW, 0);
    const steps = Math.max(8, Math.round(drapeFolds * 6));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const wave = Math.sin(t * drapeFolds * Math.PI * 2);
      if (wave >= 0) {
        grad.addColorStop(t, `rgba(255, 252, 245, ${(wave * drapeDepth * 0.28).toFixed(3)})`);
      } else {
        grad.addColorStop(t, `rgba(10, 8, 6, ${(-wave * drapeDepth).toFixed(3)})`);
      }
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, clothW, clothH);
  } else if (opts.lighting === true && revealRatio > 0.99) {
    const lightGrad = ctx.createLinearGradient(0, clothH, clothW, 0);
    lightGrad.addColorStop(0, 'rgba(255, 250, 240, 0.06)');
    lightGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.00)');
    lightGrad.addColorStop(1, 'rgba(18, 16, 12, 0.08)');
    ctx.fillStyle = lightGrad;
    ctx.fillRect(0, 0, clothW, clothH);
  }

  // 5. Left-to-Right Backstrap Loom Simulation (only during active weave animation)
  if (isAnimating && revealRatio > 0.005) {
    const unwovenW = Math.max(0, clothW - revealX);
    if (unwovenW > 1) {
      const baseBg = colours[1] || [0.12, 0.22, 0.34];
      ctx.fillStyle = rgbCss(mixScalar(baseBg, 0, 0.22));
      ctx.fillRect(revealX, 0, unwovenW, clothH);

      const warpStep = Math.max(1.5, Py * 0.9);
      ctx.strokeStyle = rgbCss(mixScalar(baseBg, 1, 0.14));
      ctx.lineWidth = Math.max(0.6, warpStep * 0.42);
      ctx.beginPath();
      for (let y = warpStep * 0.5; y < clothH; y += warpStep) {
        ctx.moveTo(revealX, y);
        ctx.lineTo(clothW, y);
      }
      ctx.stroke();

      const shedW = Math.min(unwovenW, Math.max(10, clothW * 0.065));
      const shedGrad = ctx.createLinearGradient(revealX, 0, revealX + shedW, 0);
      shedGrad.addColorStop(0, 'rgba(10, 8, 6, 0.34)');
      shedGrad.addColorStop(0.45, 'rgba(255, 244, 220, 0.12)');
      shedGrad.addColorStop(1, 'rgba(10, 8, 6, 0.00)');
      ctx.fillStyle = shedGrad;
      ctx.fillRect(revealX, 0, shedW, clothH);
    }

    const passes = 14;
    const rawPhase = (revealRatio * passes) % 2;
    const goingUp = rawPhase < 1;
    const tPass = goingUp ? rawPhase : (2 - rawPhase);
    const sy = tPass * clothH;
    const beatPulse = Math.pow(Math.abs(Math.sin(revealRatio * passes * Math.PI)), 6);
    const beaterX = revealX + (1 - beatPulse) * Math.max(4, clothW * 0.022);

    const activeWeftCol = colours[3] || colours[2] || [0.92, 0.84, 0.64];
    ctx.strokeStyle = rgbCss(activeWeftCol);
    ctx.lineWidth = Math.max(1.4, Py * 0.72);
    ctx.beginPath();
    ctx.moveTo(revealX, goingUp ? 0 : clothH);
    ctx.lineTo(revealX, sy);
    ctx.stroke();

    const beaterW = Math.max(4.5, clothW * 0.018);
    const padExtend = Math.max(8, clothH * 0.045);
    const woodGrad = ctx.createLinearGradient(beaterX - beaterW * 0.3, 0, beaterX + beaterW, 0);
    woodGrad.addColorStop(0, '#4E2A14');
    woodGrad.addColorStop(0.45, '#8B542B');
    woodGrad.addColorStop(1, '#3E1F0D');
    ctx.fillStyle = woodGrad;
    ctx.beginPath();
    ctx.moveTo(beaterX, -padExtend);
    ctx.lineTo(beaterX + beaterW * 0.9, -padExtend + 6);
    ctx.lineTo(beaterX + beaterW, clothH + padExtend - 6);
    ctx.lineTo(beaterX, clothH + padExtend);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(28, 14, 6, 0.65)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    const rodX = Math.min(clothW - 2, revealX + Math.max(12, clothW * 0.068));
    if (rodX < clothW - 3) {
      const rodW = Math.max(2.6, clothW * 0.009);
      ctx.fillStyle = '#D2A65B';
      ctx.fillRect(rodX, -padExtend * 0.75, rodW, clothH + padExtend * 1.5);
      ctx.strokeStyle = '#7A5422';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(rodX, -padExtend * 0.75, rodW, clothH + padExtend * 1.5);
    }

    const shX = revealX + Math.max(5, clothW * 0.028);
    const shHalfLen = Math.max(14, clothH * 0.065);
    const shHalfW = Math.max(3.6, clothW * 0.015);
    ctx.fillStyle = '#D99E38';
    ctx.strokeStyle = '#563412';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(shX, sy - shHalfLen);
    ctx.quadraticCurveTo(shX + shHalfW, sy, shX, sy + shHalfLen);
    ctx.quadraticCurveTo(shX - shHalfW, sy, shX, sy - shHalfLen);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = rgbCss(activeWeftCol);
    ctx.fillRect(shX - shHalfW * 0.35, sy - shHalfLen * 0.34, shHalfW * 0.7, shHalfLen * 0.68);
  }

  // 5b. Active Slot Highlight Overlay
  const cells = Array.isArray(panel.figureCells) ? panel.figureCells : [];
  if (opts.highlightSlot !== undefined && opts.highlightSlot >= 0 && cells.length > 0 && !isBack) {
    const target = cells.find((c) => c.slot === opts.highlightSlot);
    if (target) {
      const rx = target.c0 * Px;
      const ry = target.r0 * Py;
      const rw = (target.c1 - target.c0) * Px;
      const rh = (target.r1 - target.r0) * Py;
      ctx.save();
      ctx.strokeStyle = '#FFD166';
      ctx.lineWidth = Math.max(2, P * 0.7);
      ctx.setLineDash([Math.max(4, P * 1.4), Math.max(3, P)]);
      ctx.strokeRect(rx + 1, ry + 1, Math.max(4, rw - 2), Math.max(4, rh - 2));
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  ctx.restore(); // end cloth transform

  // 6. Optional 1 cm physical ruler bar (OFF by default; enable via opts.scaleBar === true)
  if (opts.scaleBar === true && zoomLevel === 'full' && opts.bgStyle !== 'none') {
    const cmPx = Py / ts;
    const visHalfW = rotate90 ? (clothH * 0.5) : (clothW * 0.5);
    const visHalfH = rotate90 ? (clothW * 0.5) : (clothH * 0.5);
    const fringeExtraY = (!rotate90 && fringeRows > 0) ? (fringeRows * Py) : 0;
    const barX = Math.max(8, centerX - visHalfW);
    const barY = Math.min(height - 8, centerY + visHalfH + fringeExtraY + 13);
    drawScaleBar(ctx, barX, barY, cmPx, backdropIsDark);
  }

  // 6b. Exhibition Live Macro Loupe & Yarn/Loom Strip (LaTeX \liviews parity on portrait full view)
  if (canShowMacroInset && insetCardH >= 110) {
    const zh = opts.zh !== false;
    const cardW = Math.min(width - 20, Math.max(240, clothW));
    const cardX = Math.round((width - cardW) / 2);
    const cardY = Math.round(blockTop + visClothTotalH + insetGap);
    const cardR = 14;

    ctx.save();
    // Subtle warm museum mat card
    roundedPillPath(ctx, cardX, cardY, cardW, insetCardH, cardR);
    ctx.fillStyle = 'rgba(255, 252, 246, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(34, 37, 42, 0.10)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Left: Live 3x Macro Weave Close-Up Window
    const padIn = 10;
    const loupeH = insetCardH - padIn * 2;
    const loupeW = Math.min(Math.round(cardW * 0.45), Math.round(loupeH * 1.28));
    const loupeX = cardX + padIn;
    const loupeY = cardY + padIn;

    ctx.save();
    roundedPillPath(ctx, loupeX, loupeY, loupeW, loupeH, 9);
    ctx.clip();
    ctx.translate(loupeX, loupeY);
    renderCloth(ctx, woven, loupeW, loupeH, {
      mode,
      pixelRatio: opts.pixelRatio,
      renderStyle: opts.renderStyle || 'stitch',
      zoomLevel: 'macro',
      userScale: 0.78,
      fringe: false,
      scaleBar: false,
      shadow: false,
      showMacroInset: false,
      autoRotateLandscape: false,
      bgStyle: 'transparent',
      pad: 0,
      interactive: isInteractive,
      highQuality: isHighQuality
    });
    ctx.restore();

    // Crisp hairline around macro loupe + tiny 3x badge
    roundedPillPath(ctx, loupeX, loupeY, loupeW, loupeH, 9);
    ctx.strokeStyle = 'rgba(34, 37, 42, 0.16)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    roundedPillPath(ctx, loupeX + 6, loupeY + 6, 30, 16, 8);
    ctx.fillStyle = 'rgba(24, 22, 18, 0.66)';
    ctx.fill();
    ctx.fillStyle = '#FAF6EE';
    ctx.font = '700 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('3×', loupeX + 21, loupeY + 14.5);

    // Right: Craft Specimen Metadata & Live Yarn Palette Swatches
    const infoX = loupeX + loupeW + 13;
    const infoW = Math.max(60, cardX + cardW - padIn - infoX);
    const textFont = '"PingFang SC", "Noto Sans SC", -apple-system, sans-serif';

    const isIkat = (woven.technique || panel.technique) === 'ikat';
    const techTitle = isBack
      ? (zh ? '织物背面 · 断纬浮线' : 'Back of Cloth · Carries')
      : (isEmbroidery
        ? (zh ? '双面绣 · 田字格' : 'Double-Face Embroidery')
        : (isWarpJacquard
          ? (zh ? '经线提花 · 双层重经' : 'Warp Pick-Up · Dual Warp')
          : (isIkat
            ? (zh ? '美孚经纱扎染 · 平纹' : 'Meifu Warp Ikat · Plain Weave')
            : (pinzi ? (zh ? '单面织 · 品字格凸纹' : 'Single-Face Pinzi Relief') : (zh ? '单面织 · 田字方格' : 'Square Grid Brocade')))));

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#24211E';
    ctx.font = `700 12px ${textFont}`;
    ctx.fillText(techTitle, infoX, loupeY + 2, infoW);

    const specW = (woven.spec && woven.spec.widthCm) ? woven.spec.widthCm : Number((nc * ts * aspect).toFixed(1));
    const specH = (woven.spec && woven.spec.heightCm) ? woven.spec.heightCm : Number((nr * ts).toFixed(1));
    const sc = woven.screening || {};
    const fibName = zh ? (fiber.nameZh || '手纺土棉') : (fiber.nameEn || 'Handspun Cotton');

    ctx.fillStyle = '#5C5750';
    ctx.font = `500 10.5px ${textFont}`;
    const line1 = `${specW} × ${specH} cm · ${nc}×${nr}`;
    const line2 = zh
      ? `${sc.sheds || 0} 挑花杆 · 最长浮线 ${sc.longest || 1} 针`
      : `${sc.sheds || 0} rods · max float ${sc.longest || 1} st`;
    const line3 = zh ? `纱线：${fibName}` : `Yarn: ${fibName}`;
    ctx.fillText(line1, infoX, loupeY + 23, infoW);
    ctx.fillText(line2, infoX, loupeY + 40, infoW);
    ctx.fillText(line3, infoX, loupeY + 57, infoW);

    // Collect distinct active cloth colours (ground first, then up to 5 pattern yarns)
    const swatchCols = [];
    const seenHex = new Set();
    const pushSwatch = (rgb) => {
      if (!rgb) return;
      const css = rgbCss(rgb);
      if (!seenHex.has(css)) { seenHex.add(css); swatchCols.push(css); }
    };
    pushSwatch(colours[1]);
    for (let ci = 2; ci < colours.length && swatchCols.length < 6; ci++) {
      if (!isGround[ci]) pushSwatch(colours[ci]);
    }

    const swY = loupeY + loupeH - 12;
    const swR = 7.5;
    for (let si = 0; si < swatchCols.length; si++) {
      const sx = infoX + swR + si * (swR * 2 + 6);
      if (sx + swR > cardX + cardW - padIn) break;
      ctx.fillStyle = swatchCols[si];
      ctx.beginPath();
      ctx.arc(sx, swY, swR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = si === 0 ? 'rgba(34, 37, 42, 0.42)' : 'rgba(34, 37, 42, 0.18)';
      ctx.lineWidth = si === 0 ? 1.4 : 0.9;
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();

  const toScreen = (cx, cy) => {
    const lx = isBack ? (clothW - cx) : cx;
    const ly = cy;
    const tx = lx - clothW / 2;
    const ty = -(ly - clothH / 2);
    if (rotate90) {
      return { x: centerX - ty, y: centerY + tx };
    }
    return { x: centerX + tx, y: centerY + ty };
  };
  const cellRects = cells.map((cell) => {
    const p1 = toScreen(cell.c0 * Px, cell.r0 * Py);
    const p2 = toScreen(cell.c1 * Px, cell.r1 * Py);
    const x = Math.min(p1.x, p2.x);
    const y = Math.min(p1.y, p2.y);
    return {
      slot: cell.slot,
      x,
      y,
      w: Math.abs(p2.x - p1.x),
      h: Math.abs(p2.y - p1.y)
    };
  });
  return { cellRects, baseCenterY: centerY - panY };
}

function renderDraft(ctx, woven, width, height, opts = {}) {
  const draftMode = opts.draftMode || 'pinzi';
  const guides = opts.guides !== undefined ? opts.guides : 10;
  const highlightPinzi = opts.highlightPinzi === true && draftMode === 'pinzi';
  const showRods = opts.showRods !== false;
  const showPegPlan = !!opts.showPegPlan;
  const showNumbers = opts.showNumbers !== false;
  const mono = !!opts.mono;
  const highlightRodId = Number(opts.highlightRodId) || 0;
  const rotate90 = !!opts.rotate90;
  const userScale = Math.max(0.5, Math.min(6.0, Number(opts.userScale) || 1));
  const panX = Number(opts.panX) || 0;
  const panY = Number(opts.panY) || 0;
  const topInset = Number(opts.topInset) || 0;
  const bottomInset = Number(opts.bottomInset) || 0;

  const { panel, faceties, rodOfRow } = woven;
  const { nc, nr, grid, colours, isGround, warpCol } = panel;
  const isStaggered = draftMode !== 'square';

  ctx.save();
  ctx.fillStyle = '#FCFBF8';
  ctx.fillRect(0, 0, width, height);

  let maxRod = 0;
  if (rodOfRow) {
    for (let r = 0; r < nr; r++) if (rodOfRow[r] > maxRod) maxRod = rodOfRow[r];
  }
  const canRenderPegMatrix = showPegPlan && maxRod > 0 && maxRod <= 32;
  const pegCols = canRenderPegMatrix ? Math.max(4, maxRod) : 0;
  const pegStripW = canRenderPegMatrix ? Math.min(128, Math.max(44, pegCols * 4.2 + 8)) : 0;
  const warpStripH = showPegPlan ? 16 : 0;

  const pad = 12;
  const boxW = Math.max(20, width - pad * 2);
  const boxH = Math.max(20, height - topInset - bottomInset - pad * 2);
  const cx = pad + boxW / 2;
  const cy = topInset + pad + boxH / 2;

  const localW = rotate90 ? boxH : boxW;
  const localH = rotate90 ? boxW : boxH;

  const leftMargin = showNumbers ? 20 : 4;
  const bottomMargin = showNumbers ? 16 : 4;
  const rightMargin = canRenderPegMatrix ? (pegStripW + 14) : (showRods ? 24 : 4);
  const topMargin = showPegPlan ? (warpStripH + 8) : 4;
  const availW = Math.max(10, localW - leftMargin - rightMargin);
  const availH = Math.max(10, localH - topMargin - bottomMargin);

  const brickAsp = Math.max(1, woven.brickAspect || woven.warpAspect || 2);
  const yFactor = isStaggered ? (1 / brickAsp) : 1.0;
  const cellW = Math.min(availW / nc, availH / (nr * yFactor));
  const cellH = cellW * yFactor;
  const chartW = nc * cellW;
  const chartH = nr * cellH;
  const ox = leftMargin + (availW - chartW) / 2;
  const oy = topMargin + (availH - chartH) / 2;

  const symOfCi = new Map();
  if (mono) {
    let idx = 0;
    for (let i = 1; i < colours.length; i++) {
      if (!isGround[i]) symOfCi.set(i, idx++);
    }
  }

  const fillUpright = (text, x, y, align = 'center', baseline = 'middle') => {
    ctx.save();
    ctx.translate(x, y);
    if (rotate90) ctx.rotate(-Math.PI / 2);
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.fillText(String(text), 0, 0);
    ctx.restore();
  };

  ctx.save();
  ctx.translate(cx + panX, cy + panY);
  if (userScale !== 1) ctx.scale(userScale, userScale);
  if (rotate90) ctx.rotate(Math.PI / 2);
  ctx.translate(-localW / 2, -localH / 2);

  if (showPegPlan && warpCol && warpCol.length === nc) {
    const wy = oy - warpStripH - 5;
    for (let c = 0; c < nc; c++) {
      const ci = warpCol[c] || 1;
      ctx.fillStyle = rgbCss(colours[ci] || colours[1]);
      ctx.fillRect(ox + c * cellW, wy, cellW + 0.3, warpStripH);
    }
    ctx.strokeStyle = '#1B263B';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(ox, wy, chartW, warpStripH);
  }

  ctx.save();
  ctx.translate(ox, oy + chartH);
  ctx.scale(1, -1);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, chartW, chartH);
  ctx.clip();

  if (!mono) {
    for (let r = 0; r < nr; r++) {
      const off = isStaggered ? 0.5 * (r & 1) : 0;
      for (let c = 0; c < nc; c++) {
        const ci = grid[c * nr + r];
        if (ci > 0 && !isGround[ci]) {
          ctx.fillStyle = rgbCss(colours[ci]);
          ctx.fillRect((c + off) * cellW, r * cellH, cellW + 0.3, cellH + 0.3);
        }
      }
    }
  } else {
    ctx.fillStyle = '#14181F';
    const symFontPx = Math.max(4, Math.min(cellW, cellH) * 0.78);
    ctx.font = `700 ${symFontPx}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < nr; r++) {
      const off = isStaggered ? 0.5 * (r & 1) : 0;
      for (let c = 0; c < nc; c++) {
        const ci = grid[c * nr + r];
        if (ci > 0 && !isGround[ci]) {
          const si = symOfCi.get(ci) || 0;
          const sym = MONO_SYMBOLS[si % MONO_SYMBOLS.length];
          ctx.save();
          ctx.translate((c + 0.5 + off) * cellW, (r + 0.5) * cellH);
          ctx.scale(1, -1);
          ctx.fillText(sym, 0, 0);
          ctx.restore();
        }
      }
    }
  }

  ctx.strokeStyle = 'rgba(27, 38, 59, 0.22)';
  ctx.lineWidth = 0.5 / userScale;
  ctx.beginPath();
  for (let r = 0; r <= nr; r++) {
    ctx.moveTo(0, r * cellH);
    ctx.lineTo(chartW, r * cellH);
  }
  if (isStaggered) {
    for (let r = 0; r < nr; r++) {
      const start = (r & 1) === 1 ? 0.5 : 1;
      for (let x = start; x < nc; x += 1) {
        ctx.moveTo(x * cellW, r * cellH);
        ctx.lineTo(x * cellW, (r + 1) * cellH);
      }
    }
  } else {
    for (let c = 0; c <= nc; c++) {
      ctx.moveTo(c * cellW, 0);
      ctx.lineTo(c * cellW, chartH);
    }
  }
  ctx.stroke();

  if (guides > 0) {
    if ((guides & 1) === 0 && guides >= 4) {
      const sub = guides / 2;
      ctx.strokeStyle = 'rgba(38, 66, 148, 0.24)';
      ctx.lineWidth = 0.7 / userScale;
      ctx.beginPath();
      for (let c = sub; c < nc; c += sub) {
        if (c % guides === 0) continue;
        ctx.moveTo(c * cellW, 0);
        ctx.lineTo(c * cellW, chartH);
      }
      for (let r = sub; r < nr; r += sub) {
        if (r % guides === 0) continue;
        ctx.moveTo(0, r * cellH);
        ctx.lineTo(chartW, r * cellH);
      }
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(38, 66, 148, 0.62)';
    ctx.lineWidth = 1.05 / userScale;
    ctx.beginPath();
    for (let c = guides; c < nc; c += guides) {
      ctx.moveTo(c * cellW, 0);
      ctx.lineTo(c * cellW, chartH);
    }
    for (let r = guides; r < nr; r += guides) {
      ctx.moveTo(0, r * cellH);
      ctx.lineTo(chartW, r * cellH);
    }
    ctx.stroke();
  }

  if (cellH * userScale >= 5.5 && opts.showFaceTies !== false && !isStaggered) {
    ctx.fillStyle = mono ? '#FFFFFF' : 'rgba(255, 255, 255, 0.88)';
    const dotR = Math.min(cellH * 0.20, cellW * 0.22);
    for (let r = 0; r < nr; r++) {
      for (let c = 0; c < nc; c++) {
        if (faceties[c * nr + r]) {
          ctx.beginPath();
          ctx.arc((c + 0.5) * cellW, (r + 0.5) * cellH, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  if (highlightPinzi && nc >= 12 && nr >= 10) {
    const midC = Math.floor(nc / 2);
    const rOdd = Math.floor(nr / 2) | 1;
    const rEven = rOdd + 1;
    const drawPin = (cBase, strokeCol) => {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(cBase * cellW, rEven * cellH, cellW, cellH);
      ctx.strokeRect((cBase - 0.5) * cellW, rOdd * cellH, cellW, cellH);
      ctx.strokeRect((cBase + 0.5) * cellW, rOdd * cellH, cellW, cellH);
    };
    drawPin(midC, '#D63826');
    if (midC + 2 < nc) drawPin(midC + 2, '#E68A1E');
  }

  if (opts.symmetryReport && Array.isArray(opts.symmetryReport.mirrorDiffs)) {
    const rep = opts.symmetryReport;
    if (rep.mirrorAxisCol) {
      const axX = (rep.mirrorAxisCol - 0.5) * cellW;
      ctx.strokeStyle = '#15803D';
      ctx.lineWidth = 1.4 / userScale;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(axX, 0);
      ctx.lineTo(axX, chartH);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = Math.max(1.2, 1.5 / userScale);
    for (let i = 0; i < rep.mirrorDiffs.length; i++) {
      const d = rep.mirrorDiffs[i];
      const rr = d.r - 1;
      const cc = d.c - 1;
      const off = isStaggered ? 0.5 * (rr & 1) : 0;
      ctx.strokeRect((cc + off) * cellW, rr * cellH, cellW, cellH);
    }
  }

  if (opts.centerAxis) {
    const midX = (nc / 2) * cellW;
    ctx.strokeStyle = 'rgba(183, 71, 58, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(midX, 0);
    ctx.lineTo(midX, chartH);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const floatThreshold = Number(opts.floatThreshold) || 0;
  if (floatThreshold > 0) {
    const report = opts.floatReport || scanLongFloats(woven, floatThreshold);
    const flagged = (report && Array.isArray(report.flaggedRuns)) ? report.flaggedRuns : [];
    if (flagged.length > 0) {
      ctx.save();
      for (let i = 0; i < flagged.length; i++) {
        const fr = flagged[i];
        const off = isStaggered ? 0.5 * (fr.r & 1) : 0;
        const rx = (fr.a + off) * cellW;
        const ry = fr.r * cellH;
        const rw = (fr.b - fr.a + 1) * cellW;
        ctx.fillStyle = fr.severe ? 'rgba(220, 38, 38, 0.28)' : 'rgba(245, 158, 11, 0.28)';
        ctx.fillRect(rx, ry, rw, cellH);
        ctx.strokeStyle = fr.severe ? '#DC2626' : '#D97706';
        ctx.lineWidth = Math.max(1.2, Math.min(2.2, cellH * 0.24));
        ctx.strokeRect(rx + 0.4, ry + 0.4, Math.max(1, rw - 0.8), Math.max(1, cellH - 0.8));
      }
      ctx.restore();
    }
  }

  if (highlightRodId > 0 && rodOfRow) {
    ctx.save();
    ctx.fillStyle = 'rgba(183, 71, 58, 0.20)';
    ctx.strokeStyle = '#B7473A';
    ctx.lineWidth = 1.4;
    for (let r = 0; r < nr; r++) {
      if (rodOfRow[r] === highlightRodId) {
        ctx.fillRect(0, r * cellH, chartW, cellH);
        ctx.strokeRect(0, r * cellH, chartW, cellH);
      }
    }
    ctx.restore();
  }

  const activeRow = opts.activeRow !== undefined ? Number(opts.activeRow) : -1;
  if (activeRow >= 0 && activeRow < nr) {
    ctx.fillStyle = 'rgba(252, 251, 248, 0.72)';
    if (activeRow > 0) ctx.fillRect(0, 0, chartW, activeRow * cellH);
    if (activeRow + 1 < nr) ctx.fillRect(0, (activeRow + 1) * cellH, chartW, (nr - activeRow - 1) * cellH);
    ctx.strokeStyle = '#B7473A';
    ctx.lineWidth = 2.0;
    ctx.strokeRect(0, activeRow * cellH, chartW, cellH);
  }

  ctx.restore();
  ctx.strokeStyle = '#1B263B';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(0, 0, chartW, chartH);
  ctx.restore();

  if (showNumbers && guides > 0) {
    const lblPx = Math.max(7, Math.min(10, Math.round(Math.min(cellW, cellH) * 1.4)));
    ctx.fillStyle = '#334155';
    ctx.font = `600 ${lblPx}px sans-serif`;
    for (let r = guides; r <= nr; r += guides) {
      const sy = oy + chartH - (r - 0.5) * cellH;
      fillUpright(r, ox - 9, sy, 'center', 'middle');
    }
    for (let c = guides; c <= nc; c += guides) {
      const sx = ox + (c - 0.5) * cellW;
      fillUpright(c, sx, oy + chartH + 8, 'center', 'middle');
    }
  }

  if (activeRow >= 0 && activeRow < nr) {
    const sy = oy + chartH - (activeRow + 0.5) * cellH;
    ctx.fillStyle = '#B7473A';
    ctx.beginPath();
    ctx.moveTo(Math.max(2, ox - 10), sy - 5);
    ctx.lineTo(Math.max(8, ox - 2), sy);
    ctx.lineTo(Math.max(2, ox - 10), sy + 5);
    ctx.closePath();
    ctx.fill();
  }

  if (canRenderPegMatrix && pegCols > 0) {
    const px0 = ox + chartW + 6;
    const pCellW = pegStripW / pegCols;
    ctx.save();
    ctx.fillStyle = '#F7F3EA';
    ctx.fillRect(px0, oy, pegStripW, chartH);

    ctx.strokeStyle = 'rgba(27, 38, 59, 0.16)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let k = 1; k < pegCols; k++) {
      const lx = px0 + k * pCellW;
      ctx.moveTo(lx, oy);
      ctx.lineTo(lx, oy + chartH);
    }
    ctx.stroke();

    if (highlightRodId > 0 && highlightRodId <= pegCols) {
      const hCol = highlightRodId - 1;
      ctx.fillStyle = 'rgba(183, 71, 58, 0.18)';
      ctx.fillRect(px0 + hCol * pCellW, oy, pCellW, chartH);
    }

    const dotR = Math.max(1.2, Math.min(2.6, Math.min(pCellW, cellH) * 0.36));
    for (let r = 0; r < nr; r++) {
      const rid = rodOfRow[r] || 0;
      if (rid <= 0 || rid > pegCols) continue;
      const colIdx = rid - 1;
      const dx = px0 + (colIdx + 0.5) * pCellW;
      const dy = oy + chartH - (r + 0.5) * cellH;
      const isHi = (activeRow >= 0 && r === activeRow) || (highlightRodId > 0 && rid === highlightRodId);
      ctx.fillStyle = isHi ? '#B7473A' : '#243447';
      ctx.beginPath();
      ctx.arc(dx, dy, isHi ? dotR * 1.25 : dotR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = '#1B263B';
    ctx.lineWidth = 0.9;
    ctx.strokeRect(px0, oy, pegStripW, chartH);

    ctx.fillStyle = '#556070';
    ctx.font = '600 8px sans-serif';
    fillUpright(`#${maxRod}`, px0 + pegStripW / 2, oy - 5, 'center', 'bottom');
    ctx.restore();
  } else if (showRods && cellH >= 5) {
    ctx.font = `${Math.max(7, Math.min(10, Math.floor(cellH * 0.85)))}px sans-serif`;
    for (let r = 0; r < nr; r++) {
      if (rodOfRow[r] > 0) {
        ctx.fillStyle = (activeRow >= 0 && r === activeRow) ? '#B7473A' : '#556070';
        const sy = oy + chartH - (r + 0.5) * cellH;
        fillUpright(rodOfRow[r], ox + chartW + 10, sy, 'center', 'middle');
      }
    }
  }
  ctx.restore();
  ctx.restore();
  return { ox, oy, chartW, chartH, cellW, cellH, nr, nc, cx, cy, panX, panY, userScale, rotate90, localW, localH };
}

function renderDraftCompare(ctx, wovenPinzi, wovenSkew, width, height, opts = {}) {
  const zh = opts.zh !== false;
  ctx.save();
  ctx.fillStyle = '#FCFBF8';
  ctx.fillRect(0, 0, width, height);

  const isLand = width > height;
  const topPad = isLand ? 50 : 108;
  const botPad = isLand ? 68 : 138;
  const availH = Math.max(120, height - topPad - botPad);
  const gap = 10;
  const halfW = Math.max(80, Math.floor((width - 24 - gap) / 2));
  const labelH = 26;
  const chartH = Math.max(80, availH - labelH - 36);

  const panels = [
    {
      x: 12,
      woven: wovenPinzi,
      mode: 'pinzi',
      title: zh ? '✓ 品字格 1-2-1（居中不歪）' : '✓ Pinzi 1-2-1 (Centered)',
      color: '#1C6B3F'
    },
    {
      x: 12 + halfW + gap,
      woven: wovenSkew,
      mode: 'skewed',
      title: zh ? '✕ 未对齐直搬（错行歪斜）' : '✕ Naive Shift (Leaning)',
      color: '#B7473A'
    }
  ];

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of panels) {
    ctx.fillStyle = p.color;
    ctx.font = `700 ${isLand ? 12 : 11}px sans-serif`;
    ctx.fillText(p.title, p.x + halfW / 2, topPad + labelH / 2, halfW - 4);

    ctx.save();
    ctx.translate(p.x, topPad + labelH);
    renderDraft(ctx, p.woven, halfW, chartH, {
      draftMode: p.mode,
      guides: 8,
      highlightPinzi: false,
      showRods: false,
      showNumbers: false,
      centerAxis: true,
      activeRow: opts.activeRow
    });
    ctx.restore();
  }

  ctx.fillStyle = '#4B5563';
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    zh ? '红虚线为对称轴：品字格在错位行自动展开为两针（1-2-1），竖干笔直不偏' : 'Red dashed axis: Pinzi widens stems to 2 bricks on offset rows so axes stay straight',
    width / 2,
    topPad + labelH + chartH + 18,
    width - 24
  );
  ctx.restore();
}

function renderActualSizeSwatch(ctx, woven, width, height, opts = {}) {
  const zh = opts.zh !== false;
  const closeUp = Math.max(1, Number(opts.closeUp) || 1);
  const windowCm = Math.max(2, Number(opts.windowCm) || 5);
  const ts = woven.threadSize || 0.057;

  ctx.save();
  ctx.fillStyle = '#FCFBF8';
  ctx.fillRect(0, 0, width, height);

  const margin = Math.round(Math.min(width, height) * 0.11);
  const topTitleH = Math.round(height * 0.07);
  const footH = Math.round(height * 0.11);
  const boxSize = Math.max(60, Math.min(width - margin * 2, height - topTitleH - footH - margin));
  const ox = Math.round((width - boxSize) / 2);
  const oy = topTitleH + Math.round((height - topTitleH - footH - boxSize) / 2);

  const shownCm = windowCm / closeUp;
  const pxPerCm = boxSize / shownCm;
  const targetP = pxPerCm * ts;
  const baseFullP = Math.min(
    boxSize / (woven.panel.nc * (woven.warpAspect || 2)),
    boxSize / woven.panel.nr
  );
  const scaleNeeded = Math.max(1, targetP / Math.max(0.5, baseFullP));

  ctx.fillStyle = '#1E242B';
  ctx.font = `700 ${Math.max(13, Math.round(width * 0.028))}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const hdr = closeUp > 1
    ? (zh ? `织面细节放大 ${closeUp}×（视窗 ${shownCm.toFixed(1)} × ${shownCm.toFixed(1)} cm）` : `Cloth Close-Up ${closeUp}x (${shownCm.toFixed(1)} x ${shownCm.toFixed(1)} cm)`)
    : (zh ? `1:1 实寸织样核对卡（${windowCm} × ${windowCm} cm）` : `1:1 Actual-Size Swatch (${windowCm} x ${windowCm} cm)`);
  ctx.fillText(hdr, width / 2, topTitleH * 0.55);

  ctx.save();
  ctx.beginPath();
  ctx.rect(ox, oy, boxSize, boxSize);
  ctx.clip();
  ctx.translate(ox, oy);
  renderCloth(ctx, woven, boxSize, boxSize, {
    mode: opts.mode || 'face',
    zoomLevel: 'full',
    userScale: scaleNeeded,
    fringe: false,
    scaleBar: false,
    shadow: false,
    highQuality: true,
    bgStyle: 'transparent',
    autoRotateLandscape: false,
    pad: 0
  });
  ctx.restore();

  ctx.strokeStyle = '#1E2A3A';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(ox, oy, boxSize, boxSize);

  const totalMm = Math.round(shownCm * 10);
  const mmPx = boxSize / Math.max(1, totalMm);
  ctx.strokeStyle = '#334155';
  ctx.fillStyle = '#334155';
  ctx.lineWidth = 0.9;
  ctx.font = `600 ${Math.max(8, Math.round(width * 0.015))}px sans-serif`;

  ctx.beginPath();
  for (let m = 0; m <= totalMm; m++) {
    const tick = (m % 10 === 0) ? 9 : (m % 5 === 0 ? 6 : 3.5);
    const bx = ox + m * mmPx;
    ctx.moveTo(bx, oy + boxSize);
    ctx.lineTo(bx, oy + boxSize + tick);
    const ly = oy + boxSize - m * mmPx;
    ctx.moveTo(ox, ly);
    ctx.lineTo(ox - tick, ly);
  }
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let cm = 0; cm <= Math.floor(shownCm); cm++) {
    ctx.fillText(`${cm}`, ox + cm * pxPerCm, oy + boxSize + 11);
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let cm = 0; cm <= Math.floor(shownCm); cm++) {
    ctx.fillText(`${cm}`, ox - 11, oy + boxSize - cm * pxPerCm);
  }

  if (closeUp === 1 && pxPerCm >= 12 && pxPerCm <= footH * 0.9) {
    const sqX = ox;
    const sqY = height - footH * 0.82;
    ctx.strokeStyle = '#1E2A3A';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(sqX, sqY, pxPerCm, pxPerCm);
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.max(9, Math.round(width * 0.016))}px sans-serif`;
    ctx.fillText(
      zh ? '1 cm 核对框（100% 打印后用直尺核验，可并排比对真棉线）' : '1 cm check square (verify 100% print scale beside real cotton yarn)',
      sqX + pxPerCm + 10,
      sqY + pxPerCm * 0.5
    );
  }
  ctx.restore();
}

function renderWallpaper(ctx, woven, width, height, paletteHex, bgStyle = 'cloth', opts = {}) {
  ctx.save();
  const theme = drawExportBackdrop(ctx, width, height, bgStyle || 'cloth', paletteHex || '#164A6C');
  ctx.save();
  ctx.translate(0, Math.round(height * 0.15));
  renderCloth(ctx, woven, width, Math.round(height * 0.70), {
    mode: 'face',
    zoomLevel: 'full',
    fringe: true,
    scaleBar: false,
    autoRotateLandscape: false,
    bgStyle: 'transparent',
    highQuality: !!opts.highQuality,
    pad: Math.round(width * 0.045)
  });
  ctx.restore();
  ctx.fillStyle = theme.subCol;
  ctx.font = `${Math.round(width * 0.028)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('织锦小工坊 · 海南黎锦品字格', width / 2, height - Math.round(height * 0.048));
  ctx.restore();
}

function renderPostcard(ctx, woven, width, height, blessingText, subtitle, bgStyle = 'paper', clothGroundHex = '#164A6C', opts = {}) {
  ctx.save();
  const theme = drawExportBackdrop(ctx, width, height, bgStyle || 'paper', clothGroundHex);
  const m = Math.round(width * 0.04);
  ctx.strokeStyle = theme.borderCol;
  ctx.lineWidth = Math.max(1.5, width * 0.0022);
  ctx.strokeRect(m, m, width - m * 2, height - m * 2);

  const titleStr = sanitizeCanvasText(blessingText);
  const subStr = sanitizeCanvasText(subtitle);
  const hasFooter = titleStr.length > 0 || subStr.length > 0;
  const clothBoxH = Math.round(height * (hasFooter ? 0.66 : 0.80));

  ctx.save();
  ctx.translate(m * 1.4, m * 1.2);
  renderCloth(ctx, woven, width - m * 2.8, clothBoxH, {
    mode: 'face',
    zoomLevel: 'full',
    fringe: true,
    scaleBar: opts.scaleBar === true,
    autoRotateLandscape: false,
    bgStyle: 'transparent',
    highQuality: !!opts.highQuality,
    pad: Math.max(6, Math.round(width * 0.01))
  });
  ctx.restore();

  const textFont = '"PingFang SC", "Noto Sans SC", "Hiragino Sans GB", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  if (hasFooter) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    if (titleStr.length > 0) {
      const visualLen = titleStr.replace(/\uD83C\uDFF4(?:\uDB40[\uDC20-\uDC7F])+/g, 'XX').length;
      const charFactor = visualLen > 16 ? 0.042 : (visualLen > 9 ? 0.054 : 0.068);
      const titlePx = Math.round(width * charFactor);
      ctx.fillStyle = theme.titleCol;
      ctx.font = `600 ${titlePx}px ${textFont}`;
      fillTextWithFlags(ctx, titleStr, width / 2, Math.round(height * 0.815), titlePx, width - m * 5.2);
    }

    if (subStr.length > 0) {
      const subPx = Math.round(width * 0.027);
      ctx.fillStyle = theme.subCol;
      ctx.font = `${subPx}px ${textFont}`;
      fillTextWithFlags(ctx, subStr, width / 2, Math.round(height * (titleStr.length > 0 ? 0.878 : 0.835)), subPx, width - m * 5.2);
    }
  }

  const remixCode = (opts && opts.showRemixQr && opts.remixCode) ? String(opts.remixCode).trim() : '';
  if (remixCode.length > 0) {
    const qrSize = Math.round(width * 0.105);
    const qrX = m * 1.4;
    const qrY = height - m * 1.5 - qrSize;
    drawQrBadge(ctx, qrX, qrY, qrSize, `https://librocade.app/r/${remixCode}`, '#1E2A38', '#FFFFFF');
    ctx.save();
    ctx.globalAlpha = 0.65;
    ctx.fillStyle = theme.subCol;
    ctx.font = `600 ${Math.max(8, Math.round(width * 0.0155))}px monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(remixCode, qrX + qrSize + Math.round(width * 0.016), height - m * 1.6);
    ctx.restore();
  }

  const sealText = sanitizeCanvasText((opts && opts.sealText) || '').trim();
  if (sealText.length > 0) {
    const sealSize = Math.round(width * 0.082);
    const sealX = width - m * 1.9 - sealSize * 0.5;
    const sealY = height - m * 2.1 - sealSize * 0.5;
    drawCustomSealStamp(ctx, sealX, sealY, sealSize, sealText);
  }

  if (!opts || opts.showColophon !== false) {
    const colPx = Math.max(9, Math.round(width * 0.017));
    ctx.save();
    ctx.globalAlpha = 0.48;
    ctx.fillStyle = theme.subCol;
    ctx.font = `${colPx}px ${textFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('织锦小工坊 · Li Brocade Studio', width / 2, height - m * 0.52);
    ctx.restore();
  }
  ctx.restore();
}

function renderShareCard(ctx, woven, width, height, opts = {}) {
  ctx.save();
  const bgStyle = opts.bgStyle || 'paper';
  const clothGroundHex = opts.clothGroundHex || '#164A6C';
  const theme = drawExportBackdrop(ctx, width, height, bgStyle, clothGroundHex);

  const m = Math.max(4, Math.round(width * 0.032));
  ctx.strokeStyle = theme.borderCol;
  ctx.lineWidth = Math.max(1, width * 0.0024);
  ctx.strokeRect(m, m, width - m * 2, height - m * 2);

  const footerH = Math.round(height * 0.21);
  const clothTop = m + Math.round(height * 0.025);
  const clothH = Math.max(20, height - m * 2 - footerH - Math.round(height * 0.02));
  const clothW = Math.max(20, width - m * 2.6);

  ctx.save();
  ctx.translate(m * 1.3, clothTop);
  renderCloth(ctx, woven, clothW, clothH, {
    mode: 'face',
    zoomLevel: 'full',
    fringe: true,
    scaleBar: false,
    autoRotateLandscape: false,
    bgStyle: 'transparent',
    highQuality: !!opts.highQuality,
    pad: Math.max(4, Math.round(width * 0.012))
  });
  ctx.restore();

  const divY = height - m - footerH;
  ctx.strokeStyle = theme.borderCol;
  ctx.lineWidth = Math.max(0.8, width * 0.0016);
  ctx.beginPath();
  ctx.moveTo(m * 1.8, divY);
  ctx.lineTo(width - m * 1.8, divY);
  ctx.stroke();

  const titleStr = sanitizeCanvasText(opts.title || '海南黎锦 · 织锦小工坊');
  const subStr = sanitizeCanvasText(opts.subtitle || '品字格 · 纯手工织造模拟');
  const textFont = '"PingFang SC", "Noto Sans SC", "Hiragino Sans GB", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  const maxTextW = Math.max(40, width - m * 3.8);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (titleStr) {
    const titlePx = Math.max(11, Math.round(height * 0.062));
    ctx.fillStyle = theme.titleCol;
    ctx.font = `700 ${titlePx}px ${textFont}`;
    fillTextWithFlags(ctx, titleStr, width / 2, divY + footerH * 0.38, titlePx, maxTextW);
  }
  if (subStr) {
    const subPx = Math.max(9, Math.round(height * 0.038));
    ctx.fillStyle = theme.subCol;
    ctx.font = `${subPx}px ${textFont}`;
    fillTextWithFlags(ctx, subStr, width / 2, divY + footerH * 0.72, subPx, maxTextW);
  }
  ctx.restore();
}

function renderArtisanChart(ctx, grid, width, height, opts = {}) {
  const { w: gw, h: gh, rows, nativePinzi } = grid;
  const pinzi = !!nativePinzi;
  const zh = opts.zh !== false;
  const mono = !!opts.mono;
  const rotate90 = !!opts.rotate90;
  const brickAspect = Math.max(1, Number(opts.brickAspect) || 2.0);
  const colors = opts.colors || ['#203E60', '#E8DFB8', '#C6834B', '#B7473A'];

  ctx.save();
  ctx.fillStyle = '#FCFBF8';
  ctx.fillRect(0, 0, width, height);

  const headerH = Math.round(height * 0.055);
  const footerH = Math.round(height * 0.055);
  const marginX = Math.round(width * 0.055);
  const marginY = Math.round(height * 0.032);

  const availW = Math.max(40, width - marginX * 2);
  const availH = Math.max(40, height - headerH - footerH - marginY * 2);
  const yRatio = pinzi ? (1 / brickAspect) : 1.0;

  const effWUnits = rotate90 ? (gh * yRatio) : gw;
  const effHUnits = rotate90 ? gw : (gh * yRatio);
  const cw = Math.min(availW / effWUnits, availH / effHUnits);
  const ch = cw * yRatio;
  const chartW = gw * cw;
  const chartH = gh * ch;
  const cx = width / 2;
  const cy = headerH + marginY + availH / 2;

  const textFont = '"PingFang SC", "Noto Sans SC", "Hiragino Sans GB", sans-serif';

  ctx.fillStyle = '#1E242B';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.max(18, Math.round(width * 0.022))}px ${textFont}`;
  const modeLabel = pinzi
    ? (zh ? `品字格 (1:${brickAspect})` : `Pinzi Brick (1:${brickAspect})`)
    : (zh ? '田字格图纸' : 'Square Counted Grid');
  const printTag = mono ? (zh ? ' · 黑白打印版' : ' · Mono Print') : '';
  const titleStr = opts.title || (zh
    ? `黎锦织造图纸 · ${gw}×${gh} 格 · ${modeLabel}${printTag}`
    : `Li Brocade Weaving Chart · ${gw}×${gh} · ${modeLabel}${printTag}`);
  ctx.fillText(titleStr, width / 2, headerH * 0.58, width - marginX);

  ctx.save();
  ctx.translate(cx, cy);
  if (rotate90) ctx.rotate(Math.PI / 2);
  const ox = -chartW / 2;
  const oy = -chartH / 2;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(ox, oy, chartW, chartH);

  const counts = [0, 0, 0, 0, 0, 0];
  const inset = Math.max(0.4, Math.min(1.5, cw * 0.05));
  if (!mono) {
    for (let s = 1; s <= 5; s++) {
      ctx.fillStyle = colors[s] || colors[1];
      ctx.beginPath();
      for (let r = 0; r < gh; r++) {
        const row = rows[r];
        if (!row) continue;
        const off = (pinzi && (r & 1) === 1) ? 0.5 : 0;
        const maxC = (pinzi && (r & 1) === 1) ? (gw - 1) : gw;
        const y = oy + (gh - 1 - r) * ch;
        for (let c = 0; c < maxC; c++) {
          if (row[c] === s) {
            counts[s]++;
            ctx.rect(ox + (c + off) * cw + inset, y + inset, Math.max(1, cw - inset * 2), Math.max(1, ch - inset * 2));
          }
        }
      }
      ctx.fill();
    }
  } else {
    ctx.fillStyle = '#111827';
    const symPx = Math.max(6, Math.round(Math.min(cw, ch) * 0.78));
    ctx.font = `700 ${symPx}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < gh; r++) {
      const row = rows[r];
      if (!row) continue;
      const off = (pinzi && (r & 1) === 1) ? 0.5 : 0;
      const maxC = (pinzi && (r & 1) === 1) ? (gw - 1) : gw;
      const y = oy + (gh - 1 - r + 0.5) * ch;
      for (let c = 0; c < maxC; c++) {
        const s = row[c];
        if (s >= 1 && s <= 5) {
          counts[s]++;
          const sym = MONO_SYMBOLS[(s - 1) % MONO_SYMBOLS.length];
          const sx = ox + (c + 0.5 + off) * cw;
          if (rotate90) {
            ctx.save();
            ctx.translate(sx, y);
            ctx.rotate(-Math.PI / 2);
            ctx.fillText(sym, 0, 0);
            ctx.restore();
          } else {
            ctx.fillText(sym, sx, y);
          }
        }
      }
    }
  }

  ctx.strokeStyle = mono ? '#9CA3AF' : '#D5DADF';
  ctx.lineWidth = Math.max(0.5, Math.min(1.2, cw * 0.05));
  ctx.beginPath();
  for (let r = 0; r <= gh; r++) {
    const y = oy + r * ch;
    ctx.moveTo(ox, y);
    ctx.lineTo(ox + chartW, y);
  }
  if (pinzi) {
    for (let r = 0; r < gh; r++) {
      const y0 = oy + (gh - 1 - r) * ch;
      const y1 = y0 + ch;
      const start = (r & 1) === 1 ? 0.5 : 1;
      for (let x = start; x < gw; x += 1) {
        const px = ox + x * cw;
        ctx.moveTo(px, y0);
        ctx.lineTo(px, y1);
      }
    }
  } else {
    for (let c = 0; c <= gw; c++) {
      const px = ox + c * cw;
      ctx.moveTo(px, oy);
      ctx.lineTo(px, oy + chartH);
    }
  }
  ctx.stroke();

  const majorStep = gw >= 40 ? 10 : 5;
  const subStep = gw >= 40 ? 5 : 0;
  if (subStep > 0) {
    ctx.strokeStyle = mono ? 'rgba(55, 65, 81, 0.45)' : 'rgba(38, 66, 148, 0.36)';
    ctx.lineWidth = Math.max(0.9, Math.min(1.8, cw * 0.08));
    ctx.beginPath();
    for (let r = subStep; r < gh; r += subStep) {
      if (r % majorStep === 0) continue;
      const y = oy + (gh - r) * ch;
      ctx.moveTo(ox, y);
      ctx.lineTo(ox + chartW, y);
    }
    for (let c = subStep; c < gw; c += subStep) {
      if (c % majorStep === 0) continue;
      const px = ox + c * cw;
      ctx.moveTo(px, oy);
      ctx.lineTo(px, oy + chartH);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = mono ? '#111827' : 'rgba(26, 54, 134, 0.72)';
  ctx.lineWidth = Math.max(1.3, Math.min(2.6, cw * 0.12));
  ctx.beginPath();
  for (let r = majorStep; r < gh; r += majorStep) {
    const y = oy + (gh - r) * ch;
    ctx.moveTo(ox, y);
    ctx.lineTo(ox + chartW, y);
  }
  for (let c = majorStep; c < gw; c += majorStep) {
    const px = ox + c * cw;
    ctx.moveTo(px, oy);
    ctx.lineTo(px, oy + chartH);
  }
  ctx.stroke();

  ctx.strokeStyle = '#1E2A3A';
  ctx.lineWidth = Math.max(2, width * 0.0012);
  ctx.strokeRect(ox, oy, chartW, chartH);

  const numFontPx = Math.max(11, Math.min(22, Math.round(cw * (majorStep === 10 ? 1.4 : 0.9))));
  ctx.font = `600 ${numFontPx}px ${textFont}`;
  ctx.fillStyle = '#3A4656';

  const drawNum = (val, x, y, align, base) => {
    ctx.save();
    ctx.translate(x, y);
    if (rotate90) ctx.rotate(-Math.PI / 2);
    ctx.textAlign = rotate90 ? 'center' : align;
    ctx.textBaseline = rotate90 ? 'middle' : base;
    ctx.fillText(String(val), 0, 0);
    ctx.restore();
  };

  for (let r = majorStep; r <= gh; r += majorStep) {
    const y = oy + (gh - r + 0.5) * ch;
    drawNum(r, ox - 12, y, 'right', 'middle');
    drawNum(r, ox + chartW + 12, y, 'left', 'middle');
  }
  for (let c = majorStep; c <= gw; c += majorStep) {
    const px = ox + (c - 0.5) * cw;
    drawNum(c, px, oy - 10, 'center', 'bottom');
    drawNum(c, px, oy + chartH + 10, 'center', 'top');
  }

  ctx.restore();

  const legY = height - footerH * 0.5;
  const swSize = Math.max(16, Math.round(width * 0.015));
  const legFont = Math.max(14, Math.round(width * 0.0135));
  ctx.font = `600 ${legFont}px ${textFont}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const items = [
    { col: colors[0], sym: '', label: zh ? '底布地经' : 'Ground' }
  ];
  for (let s = 1; s <= 5; s++) {
    if (s <= 3 || counts[s] > 0 || colors[s]) {
      items.push({
        col: colors[s] || colors[1],
        sym: mono ? MONO_SYMBOLS[(s - 1) % MONO_SYMBOLS.length] : '',
        label: zh ? `花纬${s}(${counts[s]})` : `Y${s}(${counts[s]})`
      });
    }
  }
  const itemGap = Math.round((width - marginX * 2) / Math.max(4, items.length));
  const startX = width / 2 - (items.length * itemGap) / 2 + swSize * 0.4;
  for (let i = 0; i < items.length; i++) {
    const ix = startX + i * itemGap;
    ctx.fillStyle = mono ? '#FFFFFF' : items[i].col;
    ctx.fillRect(ix, legY - swSize / 2, swSize, swSize);
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(ix, legY - swSize / 2, swSize, swSize);
    if (mono && items[i].sym) {
      ctx.fillStyle = '#111827';
      ctx.textAlign = 'center';
      ctx.fillText(items[i].sym, ix + swSize / 2, legY);
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = '#2A3340';
    ctx.fillText(items[i].label, ix + swSize + 8, legY);
  }

  ctx.restore();
}

module.exports = {
  sanitizeCanvasText,
  drawChineseSealStamp,
  drawCustomSealStamp,
  drawExportBackdrop,
  renderCloth,
  renderDraft,
  renderDraftCompare,
  renderActualSizeSwatch,
  renderArtisanChart,
  renderWallpaper,
  renderPostcard,
  renderShareCard
};
