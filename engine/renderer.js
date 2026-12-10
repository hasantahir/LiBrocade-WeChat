// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/renderer.js — Authentic Matte Spun-Cotton Backstrap Loom Renderer (v3.1).
// Features:
//   * Portrait & Landscape responsive framing
//   * Thread-size & direction-compliant twisted cotton fringes (vertical Top/Bot & horizontal Left/Right)
//   * Direction-aware two-tone twined heading cord (双色辫子边)
//   * Selectable Export Backdrops (Bamboo Mat, Rice Paper, Cloth Ground, Charcoal Studio, Pure White)
//   * Custom Postcard Title & Subtitle typography with automatic light/dark contrast

const { lum, hexToRgb, mixScalar, scaleRgb, rgbCss, hash } = require('./palettes');
const { rowOffset, scanLongFloats } = require('./pinzi');
const { drawSeal, SEAL_ASPECT } = require('./seal');
const { getFiberProfile, getTintedFiberTile } = require('./fibers');
const { drawQrBadge } = require('./remix-qr');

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
 * Sanitize user-entered text for Android/iOS Canvas 2D fillText():
 * Removes Variation Selectors (U+FE00-FE0F, which cause tofu boxes after emojis like 🏝️
 * on Android Skia Canvas 2D), stray zero-width marks, control chars, and lone UTF-16 surrogates.
 */
function sanitizeCanvasText(raw) {
  if (raw === undefined || raw === null) return '';
  let s = String(raw)
    .replace(/[\uFE00-\uFE0F\u200B\u200C\u200E\u200F\uFEFF]/g, '')
    .replace(/[\x00-\x1F\x7F]/g, '');
  // Strip any unpaired UTF-16 surrogate code units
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

/**
 * Draw crisp vector subdivision flags inline on Canvas 2D, because WeChat Android/iOS
 * Canvas 2D fillText() does not shape Unicode Tag-Sequence flags (🏴󠁧󠁢󠁳󠁣󠁴󠁿, 🏴󠁧󠁢󠁥󠁮󠁧󠁿, 🏴󠁧󠁢󠁷󠁬󠁳󠁿)
 * and otherwise falls back to a bare black flag 🏴.
 */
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
    // Scotland (Saltire): blue #005EB8 field with white diagonal cross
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
    // England (St George's Cross): white field with crimson cross
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#CF142B';
    const bar = Math.max(1.6, h * 0.22);
    ctx.fillRect(x, y + (h - bar) / 2, w, bar);
    ctx.fillRect(x + (w - bar) / 2, y, bar, h);
  } else if (code === 'gbwls') {
    // Wales: white over green with red heraldic dragon silhouette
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

  // Subtle crisp border around the flag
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

/**
 * Drop-in Canvas 2D fillText replacement that renders Unicode subdivision flags
 * (🏴󠁧󠁢󠁳󠁣󠁴󠁿 Scotland, 🏴󠁧󠁢󠁥󠁮󠁧󠁿 England, 🏴󠁧󠁢󠁷󠁬󠁳󠁿 Wales) as crisp vector flags inline.
 */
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

/**
 * Draw a rounded square path centered at (0, 0) with half-size hs and corner radius r.
 */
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

/**
 * The maker's seal 哈桑 (see engine/seal.js), the attribution mark of this program:
 * a square 白文 impression `size` units across. The name and backdrop arguments are
 * kept for compatibility only; the carved characters show whatever lies beneath.
 */
function drawChineseSealStamp(ctx, cx, cy, size, _name, _isDarkBg) {
  return drawSeal(ctx, cx, cy, size);
}

/**
 * Draw an optional user-editable carved vermilion signature seal (1–4 chars)
 * on postcards. Drawn ONLY when the user explicitly enters or selects a sealText.
 */
function drawCustomSealStamp(ctx, cx, cy, size, sealText) {
  const raw = sanitizeCanvasText(sealText || '').trim();
  if (!raw) return;
  const chars = Array.from(raw).slice(0, 4);
  if (!chars.length) return;

  const hs = size * 0.5;
  const r = Math.max(2, size * 0.10);
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle carved cinnabar red fill + crisp inner white hairline frame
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
    // Classic 2x2 chop layout (right-to-left vertical for CJK, left-to-right for ASCII)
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
 * Draw a woven Hainan bamboo mat (竹席) twill backdrop.
 */
function drawBambooMatBackdrop(ctx, width, height) {
  ctx.fillStyle = '#DCD1BE';
  ctx.fillRect(0, 0, width, height);

  const step = Math.max(10, Math.round(Math.min(width, height) / 34));
  ctx.save();
  ctx.strokeStyle = 'rgba(130, 108, 76, 0.14)';
  ctx.lineWidth = Math.max(1, step * 0.08);
  ctx.beginPath();
  for (let x = -height; x < width + height; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x + height * 0.45, height);
  }
  for (let y = 0; y < height + width; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y - width * 0.45);
  }
  ctx.stroke();

  const rad = ctx.createRadialGradient(
    width * 0.5, height * 0.48, Math.min(width, height) * 0.15,
    width * 0.5, height * 0.5, Math.max(width, height) * 0.72
  );
  rad.addColorStop(0, 'rgba(255, 250, 240, 0.24)');
  rad.addColorStop(1, 'rgba(72, 56, 36, 0.18)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

/**
 * Draw any selectable export backdrop and return adaptive ink/border styling.
 * bgStyle: 'bamboo' | 'paper' | 'cloth' | 'charcoal' | 'white'
 */
function drawExportBackdrop(ctx, width, height, bgStyle = 'paper', clothGroundHex = '#164A6C') {
  const style = bgStyle || 'paper';
  if (style === 'bamboo') {
    drawBambooMatBackdrop(ctx, width, height);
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
  // Default: 'paper' (Warm Xuan Rice Paper)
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
 * Draw the signature two-tone twined heading cord (双色辫子边) either horizontally
 * (top/bottom edges for vertical warps) or vertically (left/right edges for horizontal warps).
 */
function drawTwinedCord(ctx, clothW, clothH, Px, Py, tc) {
  if (!tc) return;
  const colA = tc.colA;
  const colB = tc.colB;
  const colADk = mixScalar(colA, 0, 0.18);
  const colBDk = mixScalar(colB, 0, 0.18);

  ctx.save();
  ctx.lineCap = 'round';

  if (tc.orientation === 'vertical') {
    // Vertical twined cord along left & right heading edges
    const pitch = Math.max(2.2, Py * 1.45);
    const segW = Math.max(1.2, Px * 0.68);
    const n = Math.ceil(clothH / pitch);
    for (const colIdx of [tc.colLeft, tc.colRight]) {
      const xc = (colIdx + 0.5) * Px;
      ctx.strokeStyle = 'rgba(10, 14, 20, 0.32)';
      ctx.lineWidth = segW * 1.35;
      ctx.beginPath();
      ctx.moveTo(xc - 0.14 * Px, 0);
      ctx.lineTo(xc - 0.14 * Px, clothH);
      ctx.stroke();

      for (let i = 0; i < n; i++) {
        const y0 = i * pitch;
        const y1 = Math.min(clothH, y0 + pitch * 0.85);
        const isA = (i & 1) === 0;
        ctx.strokeStyle = rgbCss(isA ? colADk : colBDk);
        ctx.lineWidth = segW;
        ctx.beginPath();
        ctx.moveTo(xc - 0.30 * Px, y0);
        ctx.lineTo(xc + 0.30 * Px, y1);
        ctx.stroke();

        ctx.strokeStyle = rgbCss(isA ? colA : colB);
        ctx.lineWidth = segW * 0.72;
        ctx.beginPath();
        ctx.moveTo(xc - 0.22 * Px, y0 + 0.1 * pitch);
        ctx.lineTo(xc + 0.26 * Px, y1 - 0.05 * pitch);
        ctx.stroke();
      }
    }
  } else {
    // Horizontal twined cord along bottom & top heading edges
    const pitch = Math.max(2.2, Px * 1.45);
    const segW = Math.max(1.2, Py * 0.62);
    const n = Math.ceil(clothW / pitch);
    for (const rCord of [tc.rowBottom, tc.rowTop]) {
      const yc = (rCord + 0.5) * Py;
      ctx.strokeStyle = 'rgba(10, 14, 20, 0.34)';
      ctx.lineWidth = segW * 1.35;
      ctx.beginPath();
      ctx.moveTo(0, yc - 0.14 * Py);
      ctx.lineTo(clothW, yc - 0.14 * Py);
      ctx.stroke();

      for (let i = 0; i < n; i++) {
        const x0 = i * pitch;
        const x1 = Math.min(clothW, x0 + pitch * 0.85);
        const isA = (i & 1) === 0;
        ctx.strokeStyle = rgbCss(isA ? colADk : colBDk);
        ctx.lineWidth = segW;
        ctx.beginPath();
        ctx.moveTo(x0, yc - 0.30 * Py);
        ctx.lineTo(x1, yc + 0.30 * Py);
        ctx.stroke();

        ctx.strokeStyle = rgbCss(isA ? colA : colB);
        ctx.lineWidth = segW * 0.72;
        ctx.beginPath();
        ctx.moveTo(x0 + 0.1 * pitch, yc - 0.22 * Py);
        ctx.lineTo(x1 - 0.05 * pitch, yc + 0.26 * Py);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

/**
 * Draw authentic hand-twisted multi-strand cotton fringes complying strictly with:
 *   1. Thread Size (0.06 cm fine silk -> slender, dense tassels & tight twist pitch;
 *                   0.16 cm chunky handspun -> thicker, fewer rope tassels & coarse twist pitch)
 *   2. Direction ('vertical' = Top & Bottom along warp columns using warpCol[];
 *                 'horizontal' = Left & Right along rows using rowEdgeCol[])
 */
function drawTwistedFringe(ctx, params) {
  const {
    fringeDir, nc, nr, Px, Py, clothW, clothH, fringeSpan,
    warpCol, rowEdgeCol, colours, colTone, rowTone, seed, threadSize, stitch
  } = params;

  if (fringeDir === 'none') return;

  const ts = Math.max(0.06, Math.min(0.16, threadSize || 0.08));
  const gaugeNorm = (ts - 0.06) / 0.10; // 0.0 at 0.06cm .. 1.0 at 0.16cm
  const b = stitch || 2;

  // Each twisted tassel bundles ~3 stitches of yarn; because nc/nr scales inversely with threadSize,
  // finer thread (high nc) automatically produces finer, more numerous tassels, and thicker thread
  // (low nc) automatically produces bolder, sparser rope tassels!
  const groupStep = b >= 3 ? 3 : (b === 1 ? 3 : 3);
  const widthFillRatio = 0.34 + 0.22 * gaugeNorm; // 0.34 (delicate silk) -> 0.56 (chunky handspun)

  ctx.save();
  ctx.lineCap = 'round';

  if (fringeDir === 'horizontal') {
    const fLen = fringeSpan * Px * 0.92;
    const tasselW = Math.max(0.95, Py * groupStep * widthFillRatio);
    const twistOn = Math.max(1.2, tasselW * 1.15);
    const twistOff = Math.max(1.0, tasselW * 0.85);

    for (let r = 1; r < nr - 1; r += groupStep) {
      const ci = (rowEdgeCol && rowEdgeCol[r]) ? rowEdgeCol[r] : 1;
      const tone = (rowTone && rowTone[r]) ? rowTone[r] : 1;
      const baseCol = scaleRgb(colours[ci] || colours[1], tone);
      const dkCol = mixScalar(baseCol, 0, 0.30);
      const ltCol = mixScalar(baseCol, 1, 0.13);
      const yBase = (r + groupStep * 0.42) * Py;

      for (const dir of [-1, 1]) {
        const x0 = dir < 0 ? 0 : clothW;
        const len = fLen * (0.72 + 0.30 * hash(r, dir < 0 ? 31 : 37, seed));
        // Exit strictly perpendicular along horizontal thread direction first, then gentle organic drape
        const drape1 = (hash(r, dir < 0 ? 41 : 43, seed) - 0.5) * Py * (2.0 + 1.4 * gaugeNorm);
        const drape2 = drape1 - Py * (1.2 + 0.8 * gaugeNorm) + (hash(r, dir < 0 ? 53 : 59, seed) - 0.5) * Py * 2.2;

        // Soft contact shadow on backdrop
        ctx.strokeStyle = 'rgba(20, 16, 10, 0.20)';
        ctx.lineWidth = tasselW * 1.12;
        ctx.beginPath();
        ctx.moveTo(x0, yBase - 1.1);
        ctx.bezierCurveTo(
          x0 + dir * len * 0.36, yBase + drape1 * 0.35 - 1.2,
          x0 + dir * len * 0.72, yBase + drape1 - 1.4,
          x0 + dir * len,        yBase + drape2 - 1.5
        );
        ctx.stroke();

        // Core twisted yarn cord
        ctx.strokeStyle = rgbCss(dkCol);
        ctx.lineWidth = tasselW;
        ctx.beginPath();
        ctx.moveTo(x0, yBase);
        ctx.bezierCurveTo(
          x0 + dir * len * 0.36, yBase + drape1 * 0.35,
          x0 + dir * len * 0.72, yBase + drape1,
          x0 + dir * len,        yBase + drape2
        );
        ctx.stroke();

        // 2-ply cotton twist highlight scaled to thread size
        ctx.strokeStyle = rgbCss(ltCol);
        ctx.lineWidth = Math.max(0.55, tasselW * 0.52);
        ctx.setLineDash([twistOn, twistOff]);
        ctx.beginPath();
        ctx.moveTo(x0, yBase + 0.25);
        ctx.bezierCurveTo(
          x0 + dir * len * 0.36, yBase + drape1 * 0.35 + 0.25,
          x0 + dir * len * 0.72, yBase + drape1 + 0.25,
          x0 + dir * len,        yBase + drape2 + 0.25
        );
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  } else {
    // Vertical Top & Bottom fringes along warp thread columns
    const fLen = fringeSpan * Py * 0.92;
    const tasselW = Math.max(0.95, Px * groupStep * widthFillRatio);
    const twistOn = Math.max(1.2, tasselW * 1.15);
    const twistOff = Math.max(1.0, tasselW * 0.85);

    for (let c = 1; c < nc - 1; c += groupStep) {
      const ci = (warpCol && warpCol[c]) ? warpCol[c] : 1;
      const tone = (colTone && colTone[c]) ? colTone[c] : 1;
      const baseCol = scaleRgb(colours[ci] || colours[1], tone);
      const dkCol = mixScalar(baseCol, 0, 0.30);
      const ltCol = mixScalar(baseCol, 1, 0.13);
      const xBase = (c + groupStep * 0.42) * Px;

      for (const dir of [-1, 1]) {
        const y0 = dir < 0 ? 0 : clothH;
        const len = fLen * (0.72 + 0.30 * hash(c, dir < 0 ? 31 : 37, seed));
        // Exit perpendicular along vertical warp direction before natural sway
        const sway1 = (hash(c, dir < 0 ? 41 : 43, seed) - 0.5) * Px * (2.0 + 1.4 * gaugeNorm);
        const sway2 = sway1 + (hash(c, dir < 0 ? 53 : 59, seed) - 0.5) * Px * 2.6;

        ctx.strokeStyle = 'rgba(20, 16, 10, 0.20)';
        ctx.lineWidth = tasselW * 1.12;
        ctx.beginPath();
        ctx.moveTo(xBase + 1.1, y0 - dir * 0.4);
        ctx.bezierCurveTo(
          xBase + sway1 * 0.35 + 1.2, y0 + dir * len * 0.36,
          xBase + sway1 + 1.4,        y0 + dir * len * 0.72,
          xBase + sway2 + 1.5,        y0 + dir * len
        );
        ctx.stroke();

        ctx.strokeStyle = rgbCss(dkCol);
        ctx.lineWidth = tasselW;
        ctx.beginPath();
        ctx.moveTo(xBase, y0);
        ctx.bezierCurveTo(
          xBase + sway1 * 0.35, y0 + dir * len * 0.36,
          xBase + sway1,        y0 + dir * len * 0.72,
          xBase + sway2,        y0 + dir * len
        );
        ctx.stroke();

        ctx.strokeStyle = rgbCss(ltCol);
        ctx.lineWidth = Math.max(0.55, tasselW * 0.52);
        ctx.setLineDash([twistOn, twistOff]);
        ctx.beginPath();
        ctx.moveTo(xBase - 0.25, y0);
        ctx.bezierCurveTo(
          xBase + sway1 * 0.35 - 0.25, y0 + dir * len * 0.36,
          xBase + sway1 - 0.25,        y0 + dir * len * 0.72,
          xBase + sway2 - 0.25,        y0 + dir * len
        );
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }
  ctx.restore();
}

/**
 * Render woven cloth with authentic matte spun-cotton threads.
 * opts.bgStyle: 'bamboo' | 'paper' | 'cloth' | 'charcoal' | 'white' | 'transparent'
 */
function renderCloth(ctx, woven, width, height, opts = {}) {
  const mode = opts.mode || 'face';
  const zoomLevel = opts.zoomLevel || 'full';
  const revealRatio = opts.revealRatio !== undefined ? opts.revealRatio : 1;
  const panX = opts.panX || 0;
  const panY = opts.panY || 0;
  const userScale = opts.userScale || 1.0;

  const { panel, runs, backFloats, backPasses, colTone, rowTone, stitch, warpAspect } = woven;
  const { nc, nr, gground, warpDyed, warpCol, warpUpperCol, warpLowerCol, rowEdgeCol, colours, lattice, seed, twinedCord } = panel;
  const isEmbroidery = (woven.technique || panel.technique) === 'embroidery';
  const isWarpJacquard = (woven.technique || panel.technique) === 'warp_jacquard';
  const pinzi = !isEmbroidery && !isWarpJacquard && lattice === 'pinzi';
  const b = stitch || 2;
  const isBack = mode === 'back';
  const ts = woven.threadSize || 0.08;

  const effectiveFringeDir = opts.fringe === false
    ? 'none'
    : (opts.fringeDir || woven.fringeDir || panel.fringeDir || 'vertical');
  const showFringe = zoomLevel === 'full' && effectiveFringeDir !== 'none';

  // Backdrop (skip if caller already painted an export backdrop)
  ctx.save();
  if (opts.bgStyle === 'transparent') {
    // caller owns backdrop
  } else if (opts.bgStyle) {
    drawExportBackdrop(ctx, width, height, opts.bgStyle, opts.clothGroundHex);
  } else if (opts.bgColor) {
    ctx.fillStyle = opts.bgColor;
    ctx.fillRect(0, 0, width, height);
  } else {
    drawBambooMatBackdrop(ctx, width, height);
  }

  // Fringe span proportional to physical cloth dimension (consistent across all thread sizes)
  const fringeSpan = showFringe
    ? (effectiveFringeDir === 'horizontal'
        ? Math.max(5.5, nc * 0.072)
        : Math.max(5.5, nr * 0.068))
    : 0;
  const fringeCols = (showFringe && effectiveFringeDir === 'horizontal') ? fringeSpan : 0;
  const fringeRows = (showFringe && effectiveFringeDir === 'vertical') ? fringeSpan : 0;

  const isLandscape = width > height;
  const clothSpanW = (nc + fringeCols * 2) * warpAspect;
  const clothSpanH = nr + fringeRows * 2;
  // In landscape mode, automatically rotate tall cloths 90 deg so the long axis fills the wide viewport!
  const rotate90 = opts.rotate90 !== undefined
    ? !!opts.rotate90
    : (opts.autoRotateLandscape !== false && isLandscape && clothSpanH > clothSpanW);

  const padX = opts.pad !== undefined ? opts.pad : (zoomLevel === 'full' ? (isLandscape ? 16 : 12) : 0);
  const padTop = opts.pad !== undefined ? opts.pad : (zoomLevel === 'full' ? (isLandscape ? 42 : 88) : 0);
  const padBot = opts.pad !== undefined ? opts.pad : (zoomLevel === 'full' ? (isLandscape ? 54 : 96) : 0);
  const availW = Math.max(10, width - padX * 2);
  const availH = Math.max(10, height - padTop - padBot);

  let P;
  const gaugeFactor = ts / 0.08;
  if (zoomLevel === 'macro') {
    P = Math.max(11, Math.min(22, (Math.min(width, height) / 22) * Math.sqrt(gaugeFactor)));
  } else if (zoomLevel === 'hero') {
    const baseHeroP = Math.min(availW, availH) / (64 * warpAspect);
    P = Math.max(3.6, Math.min(12.5, baseHeroP * gaugeFactor));
  } else if (rotate90) {
    // Rotated 90 deg: cloth height spans availW and cloth width spans availH!
    P = Math.min(availW / clothSpanH, availH / clothSpanW);
  } else {
    P = Math.min(availW / clothSpanW, availH / clothSpanH);
  }
  P = Math.max(1.4, Math.min(28, P * userScale));

  const Px = P * warpAspect;
  const Py = P;
  const Tx = Px / b;
  const Ty = Py / b;
  const clothW = nc * Px;
  const clothH = nr * Py;

  const centerX = width / 2 + panX;
  const centerY = (zoomLevel === 'full' ? (padTop + availH / 2) : (height / 2)) + panY;

  ctx.save();
  ctx.translate(centerX, centerY);
  if (rotate90) {
    ctx.rotate(Math.PI / 2);
  }
  ctx.scale(1, -1);
  ctx.translate(-clothW / 2, -clothH / 2);

  if (isBack) {
    ctx.translate(clothW, 0);
    ctx.scale(-1, 1);
  }

  // Fast layered cloth contact shadow (avoids slow Skia GPU shadowBlur stalls on Android)
  if (zoomLevel === 'full') {
    ctx.fillStyle = 'rgba(22, 18, 12, 0.08)';
    ctx.fillRect(6, -10, clothW, clothH);
    ctx.fillStyle = 'rgba(22, 18, 12, 0.14)';
    ctx.fillRect(3, -5, clothW, clothH);
    ctx.fillStyle = rgbCss(colours[1] || [0.1, 0.2, 0.25]);
    ctx.fillRect(0, 0, clothW, clothH);
  }

  const maxRow = nr;
  const isAnimating = revealRatio < 0.999;
  const revealX = isAnimating ? Math.max(0, Math.min(clothW, revealRatio * clothW)) : clothW;
  const isInteractive = !!opts.interactive;
  const isHighQuality = !!opts.highQuality;
  const detail = isInteractive
    ? (P >= 2.2 ? 2 : 1)
    : (isHighQuality ? (P >= 2.6 ? 3 : 2) : (P >= 5.2 ? 3 : (P >= 1.8 ? 2 : 1)));
  const yarns = detail >= 2;
  const fiber = getFiberProfile(opts.fiberProfile || woven.fiberProfile || (panel && panel.fiberProfile) || 'handspun');

  // Exact viewport culling bounds in cloth coordinates (handles both 0 deg and 90 deg rotation!)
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

  // 1. Thread-size & direction-compliant twisted cotton fringes
  if (showFringe) {
    drawTwistedFringe(ctx, {
      fringeDir: effectiveFringeDir,
      nc, nr, Px, Py, clothW, clothH, fringeSpan,
      warpCol, rowEdgeCol, colours, colTone, rowTone, seed,
      threadSize: ts, stitch: b
    });
  }

  // 2. Authentic Warp-Faced Repp Plain-Weave Ground (经面纬棱)
  // In real Hainan Li backstrap brocade, tightly packed warp ends arch sharply over each
  // beaten horizontal weft pick, producing prominent HORIZONTAL repp ridges parallel to the
  // coloured pattern weft floats (with subtle micro warp-end grain visible at macro zoom).
  const gfill = new Map();
  const reppBody = new Map();
  const reppCrown = new Map();
  const microWarpTicks = [];

  for (let r = visRowLo; r <= visRowHi; r++) {
    const rTone = rowTone[r] || 1;
    const y = r * Py;
    const yc = (r + 0.5) * Py;
    let c = visColLo;
    while (c <= visColHi) {
      const idx = c * nr + r;
      const gi = (isWarpJacquard && isBack && warpUpperCol)
        ? warpUpperCol[c]
        : (warpDyed[idx] > 0 ? warpDyed[idx] : (gground[idx] || 1));
      let c1 = c + 1;
      while (c1 <= visColHi) {
        const i2 = c1 * nr + r;
        const g2 = (isWarpJacquard && isBack && warpUpperCol)
          ? warpUpperCol[c1]
          : (warpDyed[i2] > 0 ? warpDyed[i2] : (gground[i2] || 1));
        if (g2 !== gi) break;
        c1++;
      }
      const x = c * Px;
      const spanW = (c1 - c) * Px;
      const base = scaleRgb(colours[gi], rTone);
      const valley = yarns ? mixScalar(base, 0, detail >= 3 ? 0.28 : 0.22) : base;
      addBucket(gfill, valley, [x - 0.15, y - 0.15, spanW + 0.3, Py + 0.3]);

      if (yarns) {
        const ridgeCol = mixScalar(base, 1, fiber.id === 'silk' ? 0.05 : 0.02);
        const crownBoost = fiber.sheen * 0.55;
        const crownCol = mixScalar(base, 1, (detail >= 3 ? (0.06 + 0.05 * lum(base)) : (0.05 + 0.04 * lum(base))) + crownBoost);
        addBucket(reppBody, ridgeCol, [x, yc, x + spanW, yc]);
        addBucket(reppCrown, crownCol, [x, yc + 0.14 * Py, x + spanW, yc + 0.14 * Py]);
        if (detail >= 3) {
          // Subtle micro warp-end interlacement ticks along the horizontal ridge (never overpowering the horizontal rib!)
          const stepX = Math.max(Tx, Px * 0.5);
          const phase = ((r & 1) === 1 ? 0.5 : 0) * stepX;
          for (let xt = x + phase; xt < x + spanW; xt += stepX) {
            microWarpTicks.push([xt, yc - 0.34 * Py, xt, yc + 0.34 * Py]);
          }
        }
      }
      c = c1;
    }
  }

  flushRects(ctx, gfill);
  if (yarns) {
    // Horizontal weft-wise repp ridges parallel to the pattern floats
    flushSegs(ctx, reppBody, Math.max(0.75, 0.72 * Py), 'butt');
    flushSegs(ctx, reppCrown, Math.max(0.45, 0.26 * Py), 'butt');
    if (detail >= 3 && microWarpTicks.length > 0) {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.10)';
      ctx.lineWidth = Math.max(0.45, Tx * 0.16);
      ctx.lineCap = 'butt';
      ctx.beginPath();
      for (let i = 0; i < microWarpTicks.length; i++) {
        const s = microWarpTicks[i];
        ctx.moveTo(s[0], s[1]);
        ctx.lineTo(s[2], s[3]);
      }
      ctx.stroke();
    }
  }

  // Clip woven pattern floats to left-to-right active weaving front [0 .. revealX]
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, revealX, clothH);
  ctx.clip();

  // 3. Discontinuous back-of-cloth weft turns (neat tucked returns; omitted on double-face embroidery & warp jacquard)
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
      // Skip long horizontal jumps so stray flying arcs never clutter the back view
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

  // 4. Matte Spun-Cotton Pattern Floats — strictly aligned to horizontal repp rows
  // On Warp Jacquard back face, lower warp shows where upper warp floated on front (阴阳互补双面)
  const activeRuns = (isBack && !isEmbroidery && !isWarpJacquard) ? backFloats : runs;
  const renderStyle = (opts.renderStyle === 'dot' || opts.renderStyle === 'vector') ? opts.renderStyle : 'stitch';
  const hh = (isEmbroidery ? 0.86 : 0.84) * Py;
  const ge = (isEmbroidery ? 0.06 : 0.055) * Px;
  const useCellSeparators = opts.cellSeparators !== false && !isInteractive && P >= 2.2;
  const vividBoost = opts.vivid === false ? 1.0 : 1.10;
  const yshadow = new Map();
  const yrim = new Map();
  const ybody = new Map();
  const ycrown = new Map();
  const ytwist = new Map();
  const cellSep = new Map();
  const bind = new Map();
  const flatRects = new Map();
  const dotCircles = new Map();
  const spriteFloats = (!isInteractive && detail >= 3 && P >= 5.2 && !isEmbroidery) ? [] : null;
  const slubAmp = fiber.slubAmp !== undefined ? fiber.slubAmp : 0.03;
  const fiberSheen = Math.min(0.30, (isEmbroidery ? Math.max(0.16, fiber.sheen) : fiber.sheen) + 0.04);
  const fiberShadow = Math.min(0.46, (fiber.shadowDepth !== undefined ? fiber.shadowDepth : 0.30) + 0.08);
  const fiberRim = isEmbroidery ? Math.min(0.14, fiber.rimDepth) : (fiber.rimDepth !== undefined ? fiber.rimDepth : 0.18);
  const fiberTwistAlpha = fiber.twistAlpha !== undefined ? fiber.twistAlpha : 0.15;

  const boostVivid = (rgb) => {
    if (vividBoost === 1.0) return rgb;
    const lum = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    return [
      Math.max(0, Math.min(1, lum + (rgb[0] - lum) * vividBoost)),
      Math.max(0, Math.min(1, lum + (rgb[1] - lum) * vividBoost)),
      Math.max(0, Math.min(1, lum + (rgb[2] - lum) * vividBoost))
    ];
  };

  for (let i = 0; i < activeRuns.length; i++) {
    const run = activeRuns[i];
    if (run.r < visRowLo || run.r > visRowHi) continue;
    if (run.b < visColLo - 1 || run.a > visColHi + 1) continue;
    if (isAnimating && (run.a + (isEmbroidery ? 0 : rowOffset(lattice, run.r))) * Px > revealX + Px) continue;

    const slub = (1 - slubAmp) + (slubAmp * 2) * hash(run.a, run.r, seed + 17);
    const runCi = (isWarpJacquard && isBack && warpLowerCol) ? warpLowerCol[run.a] : run.ci;
    const base = boostVivid(scaleRgb(colours[runCi], rowTone[run.r] * slub));
    const off = (isEmbroidery || isWarpJacquard) ? 0 : rowOffset(lattice, run.r);
    const len = run.b - run.a + 1;
    const x0 = (run.a + off) * Px + ge;
    const x1 = (run.a + off + len) * Px - ge;
    const w = Math.max(0.6, x1 - x0);
    // Exact grid-row centreline (keeps every yarn strictly aligned with grid rows & columns)
    const yc = (run.r + 0.5) * Py;

    if (renderStyle === 'dot') {
      const pureCol = boostVivid(colours[runCi]);
      const rad = Math.max(0.8, Math.min(Px, Py) * 0.38);
      for (let sc = run.a; sc <= run.b; sc++) {
        addBucket(dotCircles, pureCol, [(sc + 0.5 + off) * Px, yc, rad]);
      }
      continue;
    }

    if (renderStyle === 'vector' || !yarns) {
      const pureCol = renderStyle === 'vector' ? boostVivid(colours[runCi]) : base;
      addBucket(flatRects, pureCol, [x0, yc - hh * 0.5, w, hh]);
      if (renderStyle === 'vector' && useCellSeparators && len > 1) {
        const gcolV = colours[gground[run.a * nr + run.r] || 1];
        const sepColV = mixScalar(gcolV, 0, 0.45);
        for (let sc = run.a + 1; sc <= run.b; sc++) {
          const sxc = (sc + off) * Px;
          addBucket(cellSep, sepColV, [sxc, yc - hh * 0.5, sxc, yc + hh * 0.5]);
        }
      }
      continue;
    }

    const gcol = colours[gground[run.a * nr + run.r] || 1];
    addBucket(yshadow, mixScalar(gcol, 0, fiberShadow), [x0, yc - 0.06 * hh, x1, yc - 0.06 * hh]);
    if (!isInteractive && (isHighQuality ? P >= 2.4 : P >= 3.4)) {
      addBucket(yrim, mixScalar(base, 0, fiberRim), [x0, yc, x1, yc]);
      addBucket(ybody, base, [x0, yc, x1, yc]);
      addBucket(ycrown, mixScalar(base, 1, fiberSheen), [x0, yc + 0.12 * hh, x1, yc + 0.12 * hh]);
    } else {
      addBucket(ybody, base, [x0, yc, x1, yc]);
    }
    if (spriteFloats && w >= 6 && hh >= 3.2) {
      spriteFloats.push({ x0, yc, w, color: rgbCss(colours[run.ci]) });
    }

    if (isEmbroidery) {
      // Counted double-face embroidery needle-entry splits every 3 stitches (embroidery stitch=3)
      for (let st = run.a + 3; st <= run.b; st += 3) {
        const xc = st * Px;
        addBucket(bind, mixScalar(gcol, 0, 0.28), [xc, yc - hh * 0.45, xc, yc + hh * 0.45]);
      }
    } else {
      if (detail >= 3 && fiberTwistAlpha > 0.01) {
        const k = isBack ? 0.46 : -0.46;
        // Inset shear bounds so S-twist grooves stay 100% inside [x0, x1] (zero protruding ticks!)
        const twistInset = Math.abs(k) * 0.32 * hh;
        if (w > twistInset * 2 + 1.2) {
          addBucket(ytwist, mixScalar(base, 0, fiberTwistAlpha), [
            (x0 + twistInset) - k * yc, yc,
            (x1 - twistInset) - k * yc, yc
          ]);
        }
      }

      // Crisp dark warp-trough line separating every adjacent stitch brick (e.g. between two yellow cells)
      if (useCellSeparators && len > 1) {
        const sepCol = mixScalar(gcol, 0, 0.50);
        for (let sc = run.a + 1; sc <= run.b; sc++) {
          const sxc = (sc + off) * Px;
          addBucket(cellSep, sepCol, [sxc, yc - hh * 0.45, sxc, yc + hh * 0.45]);
        }
      }

      for (let ti = 0; ti < run.ties.length; ti++) {
        const t = run.ties[ti];
        const shift = pinzi ? ((run.r & 1) * Math.floor(b / 2)) : 0;
        const g0 = t * b + shift;
        const q = run.r * b + Math.floor(b / 2);
        const j = b === 1 ? 0 : ((q + g0 + (isBack ? 1 : 0)) & 1);
        const xc = (Math.min(nc * b - 1, g0 + j) + 0.5) * Tx;
        const bc = scaleRgb(colours[gground[t * nr + run.r] || 1], colTone[t]);
        addBucket(bind, bc, [xc, yc - hh * 0.46, xc, yc + hh * 0.46]);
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
  if (renderStyle === 'vector' && cellSep.size > 0) {
    flushSegs(ctx, cellSep, Math.max(0.6, Px * 0.12), 'butt');
  }
  if (yarns && renderStyle === 'stitch') {
    flushSegs(ctx, yshadow, hh * 0.90, 'butt');
    if (yrim.size > 0) flushSegs(ctx, yrim, hh * 0.88, 'butt');
    flushSegs(ctx, ybody, yrim.size > 0 ? hh * 0.72 : hh * 0.84, 'butt');
    // Pre-baked offscreen fiber sprite overlay at Macro / Print-HD zoom (graceful no-op if unavailable)
    if (spriteFloats && spriteFloats.length > 0 && spriteFloats.length <= 2400 && typeof ctx.drawImage === 'function') {
      ctx.save();
      ctx.globalAlpha = fiber.id === 'silk' ? 0.34 : 0.28;
      for (let i = 0; i < spriteFloats.length; i++) {
        const sf = spriteFloats[i];
        const tile = getTintedFiberTile(fiber.id, sf.color);
        if (tile) {
          ctx.drawImage(tile, sf.x0, sf.yc - hh * 0.38, sf.w, hh * 0.76);
        }
      }
      ctx.restore();
    }
    if (ycrown.size > 0) flushSegs(ctx, ycrown, hh * (fiber.id === 'silk' ? 0.36 : 0.28), 'butt');
    if (ytwist.size > 0) {
      const k = isBack ? 0.46 : -0.46;
      const tStep = fiber.twistStep || 0.42;
      ctx.save();
      ctx.transform(1, 0, k, 1, 0, 0);
      flushSegs(ctx, ytwist, 0.56 * hh, 'butt', [0.09 * hh, tStep * hh], 0);
      ctx.restore();
    }
    if (cellSep.size > 0) flushSegs(ctx, cellSep, Math.max(0.65, Px * 0.14), 'butt');
    flushSegs(ctx, bind, Math.max(0.75, 0.86 * Tx), 'butt');
  }

  // 4b. Direction-Aware Two-Tone Twined Heading Cord
  if (twinedCord && !isBack && revealRatio > 0.95 && effectiveFringeDir !== 'none') {
    const tc = {
      ...twinedCord,
      orientation: effectiveFringeDir === 'horizontal' ? 'vertical' : 'horizontal'
    };
    drawTwinedCord(ctx, clothW, clothH, Px, Py, tc);
  }

  ctx.restore(); // end cloth clip

  // 4c. Optional daylight gradient across woven cloth (OFF by default per chart-fidelity spec)
  if (opts.lighting === true && revealRatio > 0.99) {
    const lightGrad = ctx.createLinearGradient(0, clothH, clothW, 0);
    lightGrad.addColorStop(0, 'rgba(255, 250, 240, 0.06)');
    lightGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.00)');
    lightGrad.addColorStop(1, 'rgba(18, 16, 12, 0.08)');
    ctx.fillStyle = lightGrad;
    ctx.fillRect(0, 0, clothW, clothH);
  }

  // 5. Left-to-Right Backstrap Loom Simulation (bare unwoven warps, shed opening, sword beater, heddle rod & sweeping shuttle)
  if (isAnimating && revealRatio > 0.005) {
    const unwovenW = Math.max(0, clothW - revealX);
    if (unwovenW > 1) {
      // Mask right side with taut bare unwoven warp threads stretched toward the loom beam
      const baseBg = colours[1] || [0.12, 0.22, 0.34];
      ctx.fillStyle = rgbCss(mixScalar(baseBg, 0, 0.22));
      ctx.fillRect(revealX, 0, unwovenW, clothH);

      // Taut horizontal warp threads running across the unwoven span
      const warpStep = Math.max(1.5, Py * 0.9);
      ctx.strokeStyle = rgbCss(mixScalar(baseBg, 1, 0.14));
      ctx.lineWidth = Math.max(0.6, warpStep * 0.42);
      ctx.beginPath();
      for (let y = warpStep * 0.5; y < clothH; y += warpStep) {
        ctx.moveTo(revealX, y);
        ctx.lineTo(clothW, y);
      }
      ctx.stroke();

      // Open shed shadow & lifted warp highlight right ahead of the fell line (梭口)
      const shedW = Math.min(unwovenW, Math.max(10, clothW * 0.065));
      const shedGrad = ctx.createLinearGradient(revealX, 0, revealX + shedW, 0);
      shedGrad.addColorStop(0, 'rgba(10, 8, 6, 0.34)');
      shedGrad.addColorStop(0.45, 'rgba(255, 244, 220, 0.12)');
      shedGrad.addColorStop(1, 'rgba(10, 8, 6, 0.00)');
      ctx.fillStyle = shedGrad;
      ctx.fillRect(revealX, 0, shedW, clothH);
    }

    // Oscillating pick phase (many shuttle passes as the fell advances left -> right)
    const passes = 14;
    const rawPhase = (revealRatio * passes) % 2;
    const goingUp = rawPhase < 1;
    const tPass = goingUp ? rawPhase : (2 - rawPhase); // 0..1 smooth shuttle sweep along shed
    const sy = tPass * clothH;
    // Sword beater packs leftward at the turn of each pass (beat pulse)
    const beatPulse = Math.pow(Math.abs(Math.sin(revealRatio * passes * Math.PI)), 6);
    const beaterX = revealX + (1 - beatPulse) * Math.max(4, clothW * 0.022);

    // Trailing coloured pattern weft yarn fed by the sweeping shuttle into the fell line
    const activeWeftCol = colours[3] || colours[2] || [0.92, 0.84, 0.64];
    ctx.strokeStyle = rgbCss(activeWeftCol);
    ctx.lineWidth = Math.max(1.4, Py * 0.72);
    ctx.beginPath();
    ctx.moveTo(revealX, goingUp ? 0 : clothH);
    ctx.lineTo(revealX, sy);
    ctx.stroke();

    // Wooden Sword Beater / Batten (打纬木刀) running vertically along the weaving front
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

    // Thin Bamboo Pattern Heddle Rod (挑花竹竿) sitting ahead of the open shed
    const rodX = Math.min(clothW - 2, revealX + Math.max(12, clothW * 0.068));
    if (rodX < clothW - 3) {
      const rodW = Math.max(2.6, clothW * 0.009);
      ctx.fillStyle = '#D2A65B';
      ctx.fillRect(rodX, -padExtend * 0.75, rodW, clothH + padExtend * 1.5);
      ctx.strokeStyle = '#7A5422';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(rodX, -padExtend * 0.75, rodW, clothH + padExtend * 1.5);
    }

    // Sweeping Bamboo Shuttle (竹梭) gliding vertically along the shed opening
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

    // Coloured yarn bobbin wound inside the bamboo shuttle
    ctx.fillStyle = rgbCss(activeWeftCol);
    ctx.fillRect(shX - shHalfW * 0.35, sy - shHalfLen * 0.34, shHalfW * 0.7, shHalfLen * 0.68);
  }

  // 5b. Active Slot Highlight Overlay (for direct Tap-on-Cloth Slot Picking)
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

  ctx.restore();
  ctx.restore();

  // Compute screen-space bounding boxes of selectable figure cells for tap-on-cloth hit testing
  const toScreen = (cx, cy) => {
    let lx = isBack ? (clothW - cx) : cx;
    let ly = cy;
    // Transform order: translate(centerX, centerY) -> [rotate(PI/2)] -> scale(1, -1) -> translate(-clothW/2, -clothH/2)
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

/**
 * Render the weaver's draft (Pinzi staggered brick paper, Square blueprint, or Naive Skew).
 */
function renderDraft(ctx, woven, width, height, opts = {}) {
  const draftMode = opts.draftMode || 'pinzi';
  const guides = opts.guides || 8;
  const highlightPinzi = opts.highlightPinzi !== false && draftMode === 'pinzi';
  const showRods = opts.showRods !== false;
  const showPegPlan = !!opts.showPegPlan;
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

  // Determine unique bamboo rod count for the right lifting-plan matrix when showPegPlan is on
  let maxRod = 0;
  if (showPegPlan && rodOfRow) {
    for (let r = 0; r < nr; r++) if (rodOfRow[r] > maxRod) maxRod = rodOfRow[r];
  }
  const pegCols = showPegPlan ? Math.max(4, Math.min(20, maxRod || 4)) : 0;
  const pegStripW = showPegPlan ? Math.min(92, Math.max(44, pegCols * 5 + 10)) : 0;
  const warpStripH = showPegPlan ? 16 : 0;

  // Screen safe area box, then optionally rotate 90° clockwise (matching renderCloth!) + apply user zoom/pan
  const pad = 12;
  const boxW = Math.max(20, width - pad * 2);
  const boxH = Math.max(20, height - topInset - bottomInset - pad * 2);
  const cx = pad + boxW / 2;
  const cy = topInset + pad + boxH / 2;

  const localW = rotate90 ? boxH : boxW;
  const localH = rotate90 ? boxW : boxH;

  const rightMargin = showPegPlan ? (pegStripW + 14) : (showRods ? 22 : 4);
  const topMargin = showPegPlan ? (warpStripH + 8) : 0;
  const availW = Math.max(10, localW - rightMargin);
  const availH = Math.max(10, localH - topMargin);

  const yFactor = isStaggered ? 0.66 : 1.0;
  const cellW = Math.min(availW / nc, availH / (nr * yFactor));
  const cellH = cellW * yFactor;
  const chartW = nc * cellW;
  const chartH = nr * cellH;
  const ox = (availW - chartW) / 2;
  const oy = topMargin + (availH - chartH) / 2;

  ctx.save();
  ctx.translate(cx + panX, cy + panY);
  if (userScale !== 1) ctx.scale(userScale, userScale);
  if (rotate90) ctx.rotate(Math.PI / 2);
  ctx.translate(-localW / 2, -localH / 2);

  // Zone A (Top): Warp-End Colour & Selvedge Stripe Strip (经纱排列)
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
    ctx.strokeStyle = 'rgba(38, 66, 148, 0.55)';
    ctx.lineWidth = 1.0 / userScale;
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

  // Only show crisp front-face tie-down dots when zoomed large enough to read cleanly;
  // never draw back-of-cloth `backties` in empty ground cells (prevents phantom black motifs!).
  if (cellH * userScale >= 5.5 && opts.showFaceTies !== false) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    const dotR = Math.min(cellH * 0.20, cellW * 0.22);
    for (let r = 0; r < nr; r++) {
      const off = isStaggered ? 0.5 * (r & 1) : 0;
      for (let c = 0; c < nc; c++) {
        const idx = c * nr + r;
        if (faceties[idx]) {
          ctx.beginPath();
          ctx.arc((c + 0.5 + off) * cellW, (r + 0.5) * cellH, dotR, 0, Math.PI * 2);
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
      ctx.strokeRect((cBase) * cellW, rEven * cellH, cellW, cellH);
      ctx.strokeRect((cBase - 0.5) * cellW, rOdd * cellH, cellW, cellH);
      ctx.strokeRect((cBase + 0.5) * cellW, rOdd * cellH, cellW, cellH);
    };
    drawPin(midC, '#D63826');
    if (midC + 2 < nc) drawPin(midC + 2, '#E68A1E');
  }

  // Optional vertical symmetry axis guide (used in Pinzi vs Skew educational comparison)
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

  // Diagnostic Float Checker overlay (Loom Mode ONLY — read-only amber/red highlight, zero auto-binding)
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

  // Highlight all weft rows lifted by the selected Bamboo Pick-Up Rod (挑花杆联动高亮)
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

  // Row-by-Row Weaver's Companion highlight (dims non-active rows so active weft pick stands out)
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

  // Zone C (Right): Visual Bamboo Pick-Up Rod Lifting Matrix (挑花杆提综矩阵 / Peg Plan)
  if (showPegPlan && pegCols > 0) {
    const px0 = ox + chartW + 6;
    const pCellW = pegStripW / pegCols;
    ctx.save();
    ctx.fillStyle = '#F7F3EA';
    ctx.fillRect(px0, oy, pegStripW, chartH);

    // Subtle vertical rod column rails
    ctx.strokeStyle = 'rgba(27, 38, 59, 0.16)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let k = 1; k < pegCols; k++) {
      const lx = px0 + k * pCellW;
      ctx.moveTo(lx, oy);
      ctx.lineTo(lx, oy + chartH);
    }
    ctx.stroke();

    // Active rod column highlight band
    if (highlightRodId > 0) {
      const hCol = (highlightRodId - 1) % pegCols;
      ctx.fillStyle = 'rgba(183, 71, 58, 0.18)';
      ctx.fillRect(px0 + hCol * pCellW, oy, pCellW, chartH);
    }

    // Plot bamboo rod lift dots for each weft pick
    const dotR = Math.max(1.2, Math.min(2.8, Math.min(pCellW, cellH) * 0.36));
    for (let r = 0; r < nr; r++) {
      const rid = rodOfRow[r] || 0;
      if (rid <= 0) continue;
      const colIdx = (rid - 1) % pegCols;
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

    // Top mini label above peg matrix
    ctx.fillStyle = '#556070';
    ctx.font = '600 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`#${maxRod}`, px0 + pegStripW / 2, oy - 3);
    ctx.restore();
  } else if (showRods && cellH >= 6) {
    ctx.font = `${Math.max(8, Math.min(11, Math.floor(cellH * 0.85)))}px sans-serif`;
    ctx.textBaseline = 'middle';
    for (let r = 0; r < nr; r++) {
      if (rodOfRow[r] > 0) {
        ctx.fillStyle = (activeRow >= 0 && r === activeRow) ? '#B7473A' : '#556070';
        const sy = oy + chartH - (r + 0.5) * cellH;
        ctx.fillText(String(rodOfRow[r]), ox + chartW + 4, sy);
      }
    }
  }
  ctx.restore();
  ctx.restore();
  return { ox, oy, chartW, chartH, cellW, cellH, nr, nc, cx, cy, panX, panY, userScale, rotate90, localW, localH };
}

/**
 * Interactive side-by-side comparison: Pinzi 1-2-1 (不歪) vs Naive Shift (歪斜),
 * making the core Pinzi symmetry rule legible at a glance.
 */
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
      title: zh ? '✓ 品字斜格 1-2-1（居中不歪）' : '✓ Pinzi 1-2-1 (Centered)',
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
      centerAxis: true,
      activeRow: opts.activeRow
    });
    ctx.restore();
  }

  ctx.fillStyle = '#4B5563';
  ctx.font = `${isLand ? 11 : 11}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(
    zh ? '红虚线为对称轴：品字格在错位行自动展开为两针（1-2-1），竖干笔直不偏' : 'Red dashed axis: Pinzi widens stems to 2 bricks on offset rows so axes stay straight',
    width / 2,
    topPad + labelH + chartH + 18,
    width - 24
  );
  ctx.restore();
}

/**
 * Render HD phone wallpaper with user-selectable export background.
 */
function renderWallpaper(ctx, woven, width, height, paletteHex, bgStyle = 'cloth', opts = {}) {
  ctx.save();
  const theme = drawExportBackdrop(ctx, width, height, bgStyle || 'cloth', paletteHex || '#164A6C');
  ctx.save();
  ctx.translate(0, Math.round(height * 0.15));
  renderCloth(ctx, woven, width, Math.round(height * 0.70), {
    mode: 'face',
    zoomLevel: 'full',
    fringe: true,
    autoRotateLandscape: false,
    bgStyle: 'transparent',
    highQuality: !!opts.highQuality,
    pad: Math.round(width * 0.045)
  });
  ctx.restore();
  ctx.fillStyle = theme.subCol;
  ctx.font = `${Math.round(width * 0.028)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('织锦小工坊 · 海南黎锦品字斜格', width / 2, height - Math.round(height * 0.048));
  ctx.restore();
}

/**
 * Render HD Gift Postcard with custom user text, custom subtitle, and selectable export background.
 */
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

  // Optional Scannable Remix QR Badge (lower-left corner, opt-in via opts.showRemixQr)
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

  // Optional user-editable Weaver Signature Seal (only stamped when opts.sealText is non-empty)
  const sealText = sanitizeCanvasText((opts && opts.sealText) || '').trim();
  if (sealText.length > 0) {
    const sealSize = Math.round(width * 0.082);
    const sealX = width - m * 1.9 - sealSize * 0.5;
    const sealY = height - m * 2.1 - sealSize * 0.5;
    drawCustomSealStamp(ctx, sealX, sealY, sealSize, sealText);
  }

  // Subtle low-contrast studio colophon along bottom margin (non-intrusive heritage attribution)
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

/**
 * Render a bespoke 5:4 WeChat Chat Share Card (e.g. 750x600 or 500x400).
 * Keeps UI chrome completely off the card and presents the live woven cloth
 * with a clean exhibition footer and the maker's seal.
 */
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
    autoRotateLandscape: false,
    bgStyle: 'transparent',
    highQuality: !!opts.highQuality,
    pad: Math.max(4, Math.round(width * 0.012))
  });
  ctx.restore();

  // Subtle divider above footer band
  const divY = height - m - footerH;
  ctx.strokeStyle = theme.borderCol;
  ctx.lineWidth = Math.max(0.8, width * 0.0016);
  ctx.beginPath();
  ctx.moveTo(m * 1.8, divY);
  ctx.lineTo(width - m * 1.8, divY);
  ctx.stroke();

  const titleStr = sanitizeCanvasText(opts.title || '海南黎锦 · 织锦小工坊');
  const subStr = sanitizeCanvasText(opts.subtitle || '品字斜格 · 纯手工织造模拟');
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

/**
 * Render an Ultra-HD printable, numbered artisan weaving chart (up to 180x180 cells)
 * directly from the Chart Designer grid — supports both Square graph paper (标准方格)
 * and staggered Pinzi brick paper (品字斜格), with 5/10-cell major guide lines,
 * row/column numbering on all 4 margins, and a yarn swatch legend (zero watermark).
 */
function renderArtisanChart(ctx, grid, width, height, opts = {}) {
  const { w: gw, h: gh, rows, nativePinzi } = grid;
  const pinzi = !!nativePinzi;
  const zh = opts.zh !== false;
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
  const yRatio = pinzi ? 0.82 : 1.0;
  const cw = Math.min(availW / gw, availH / (gh * yRatio));
  const ch = cw * yRatio;
  const chartW = gw * cw;
  const chartH = gh * ch;
  const ox = (width - chartW) / 2;
  const oy = headerH + marginY + (availH - chartH) / 2;

  const textFont = '"PingFang SC", "Noto Sans SC", "Hiragino Sans GB", sans-serif';

  // Header title & grid spec
  ctx.fillStyle = '#1E242B';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.max(18, Math.round(width * 0.022))}px ${textFont}`;
  const modeLabel = pinzi
    ? (zh ? '品字斜格 (1-2-1)' : 'Pinzi Staggered (1-2-1)')
    : (zh ? '标准方格图纸' : 'Square Counted Grid');
  const titleStr = opts.title || (zh
    ? `黎锦织造图纸 · ${gw}×${gh} 格 · ${modeLabel}`
    : `Li Brocade Weaving Chart · ${gw}×${gh} · ${modeLabel}`);
  ctx.fillText(titleStr, width / 2, headerH * 0.58, width - marginX);

  // Subtle chart paper backdrop
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(ox, oy, chartW, chartH);

  // Count stitches & fill painted cells (batch by yarn color 1..5 for speed even on 180x180!)
  const counts = [0, 0, 0, 0, 0, 0];
  const inset = Math.max(0.4, Math.min(1.6, cw * 0.06));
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

  // Fine 1-cell grid lines
  ctx.strokeStyle = '#D5DADF';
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

  // Medium 5-cell & bold 10-cell counting guides
  const majorStep = gw >= 60 ? 10 : 5;
  const subStep = gw >= 60 ? 5 : 0;
  if (subStep > 0) {
    ctx.strokeStyle = 'rgba(72, 92, 114, 0.34)';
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

  ctx.strokeStyle = 'rgba(30, 48, 72, 0.62)';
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

  // Crisp outer frame
  ctx.strokeStyle = '#1E2A3A';
  ctx.lineWidth = Math.max(2, width * 0.0012);
  ctx.strokeRect(ox, oy, chartW, chartH);

  // Margin row & column numbers (counting bottom-to-top 1..gh, left-to-right 1..gw)
  const numFontPx = Math.max(11, Math.min(24, Math.round(cw * (majorStep === 10 ? 1.5 : 0.9))));
  ctx.font = `600 ${numFontPx}px ${textFont}`;
  ctx.fillStyle = '#3A4656';

  ctx.textBaseline = 'middle';
  for (let r = majorStep; r <= gh; r += majorStep) {
    const y = oy + (gh - r + 0.5) * ch;
    ctx.textAlign = 'right';
    ctx.fillText(String(r), ox - 8, y);
    ctx.textAlign = 'left';
    ctx.fillText(String(r), ox + chartW + 8, y);
  }
  ctx.textAlign = 'center';
  for (let c = majorStep; c <= gw; c += majorStep) {
    const px = ox + (c - 0.5) * cw;
    ctx.textBaseline = 'bottom';
    ctx.fillText(String(c), px, oy - 6);
    ctx.textBaseline = 'top';
    ctx.fillText(String(c), px, oy + chartH + 6);
  }

  // Bottom yarn legend with stitch counts
  const legY = height - footerH * 0.5;
  const swSize = Math.max(16, Math.round(width * 0.015));
  const legFont = Math.max(14, Math.round(width * 0.0135));
  ctx.font = `600 ${legFont}px ${textFont}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const items = [
    { col: colors[0], label: zh ? '底布地经' : 'Ground' }
  ];
  for (let s = 1; s <= 5; s++) {
    if (s <= 3 || counts[s] > 0 || colors[s]) {
      items.push({
        col: colors[s] || colors[1],
        label: zh ? `花纬${s}(${counts[s]})` : `Y${s}(${counts[s]})`
      });
    }
  }
  const itemGap = Math.round((width - marginX * 2) / Math.max(4, items.length));
  const startX = width / 2 - (items.length * itemGap) / 2 + swSize * 0.4;
  for (let i = 0; i < items.length; i++) {
    const ix = startX + i * itemGap;
    ctx.fillStyle = items[i].col;
    ctx.fillRect(ix, legY - swSize / 2, swSize, swSize);
    ctx.strokeStyle = '#88929E';
    ctx.lineWidth = 1;
    ctx.strokeRect(ix, legY - swSize / 2, swSize, swSize);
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
  renderArtisanChart,
  renderWallpaper,
  renderPostcard,
  renderShareCard
};
