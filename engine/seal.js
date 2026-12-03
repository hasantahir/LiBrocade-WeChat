// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/seal.js — The maker's seal 哈桑 (Hasan), the attribution mark of this program.
//
// A two-character name seal (姓名印) in squared seal script (缪篆): 哈 above 桑 in a
// vertical rectangle, read top to bottom. The glyphs are drawn here as strokes on a
// grid rather than taken from a font, so the seal looks the same on every phone
// (Chinese seal-script fonts are not installed on iOS or Android).
//   哈 = 口 + 合 (亼 roof, bar, 口)
//   桑 = 叒 (three 又) over 木
// Zhuwen (朱文, red strokes and frame) on light grounds; Baiwen (白文, strokes carved
// out of a red block) on dark grounds.

const SEAL_NAME = '哈桑';
const ATTRIBUTION_ZH = '织锦小工坊 · 印：哈桑 · © 2026 哈桑 (Hasan T Abbas)、符桂英 (Guiying Fu)';
const ATTRIBUTION_EN = 'Li Brocade Studio · seal: 哈桑 (Hasan) · © 2026 Hasan T Abbas and Guiying (Sarah) Fu';

// One character cell is 12 units wide and 10 high, y downwards. Each stroke is a
// polyline; `closed` strokes are boxes.
const GLYPHS = {
  哈: [
    { pts: [[0.7, 2.6], [3.5, 2.6], [3.5, 8.4], [0.7, 8.4]], closed: true },          // 口
    { pts: [[4.6, 4.4], [4.6, 3.3], [8.0, 0.7], [11.4, 3.3], [11.4, 4.4]] },          // 亼 roof
    { pts: [[6.0, 5.1], [10.0, 5.1]] },                                                // bar
    { pts: [[5.6, 6.6], [10.4, 6.6], [10.4, 9.4], [5.6, 9.4]], closed: true }         // 口
  ],
  桑: [
    { pts: [[0.6, 0.5], [5.0, 0.5], [1.5, 2.8]] }, { pts: [[1.7, 1.3], [5.2, 2.8]] },  // 又
    { pts: [[6.8, 0.5], [11.2, 0.5], [7.7, 2.8]] }, { pts: [[7.9, 1.3], [11.4, 2.8]] }, // 又
    { pts: [[3.7, 3.3], [8.1, 3.3], [4.6, 5.5]] }, { pts: [[4.8, 4.1], [8.3, 5.5]] },  // 又
    { pts: [[0.6, 6.7], [11.4, 6.7]] },                                                // 木: branch bar
    { pts: [[6.0, 5.9], [6.0, 9.9]] },                                                 // trunk
    { pts: [[6.0, 7.5], [2.0, 9.7]] }, { pts: [[6.0, 7.5], [10.0, 9.7]] }              // roots
  ]
};

const CELL_W = 12;
const CELL_H = 10;
const GAP = 1.1;          // between the two characters
const MARGIN = 1.3;       // between frame and characters
const STROKE = 0.86;      // stroke width in grid units
const OUTER_W = CELL_W + 2 * MARGIN;
const OUTER_H = 2 * CELL_H + GAP + 2 * MARGIN;
const CINNABAR = '#B5221C';
const IVORY = '#F7F1E5';

/** width / height of the seal */
const SEAL_ASPECT = OUTER_W / OUTER_H;

function hash01(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** strokes of the whole seal in grid units, origin at the top-left of the frame */
function sealStrokes() {
  const out = [];
  const chars = SEAL_NAME.split('');
  chars.forEach((ch, k) => {
    const dy = MARGIN + k * (CELL_H + GAP);
    for (const s of GLYPHS[ch]) {
      out.push({ closed: !!s.closed, pts: s.pts.map(([x, y]) => [x + MARGIN, y + dy]) });
    }
  });
  return out;
}

/**
 * Draw the seal centred at (cx, cy) with the given height in canvas units.
 * isDarkBg selects Baiwen (white strokes in a red block) for dark backdrops.
 */
function drawSeal(ctx, cx, cy, height, isDarkBg = false) {
  const u = height / OUTER_H;
  const w = OUTER_W * u;
  const h = OUTER_H * u;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.021); // pressed by hand, not quite square to the page
  ctx.translate(-w / 2, -h / 2);
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 2; // acute turns (又) are cut square instead of spiking
  ctx.lineCap = 'square';

  if (isDarkBg) {
    ctx.fillStyle = CINNABAR;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = IVORY;
  } else {
    ctx.fillStyle = 'rgba(181, 34, 28, 0.05)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = CINNABAR;
    ctx.lineWidth = 1.05 * u;
    ctx.strokeRect(0.525 * u, 0.525 * u, w - 1.05 * u, h - 1.05 * u);
  }

  ctx.lineWidth = STROKE * u;
  ctx.beginPath();
  for (const s of sealStrokes()) {
    s.pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * u, y * u) : ctx.lineTo(x * u, y * u)));
    if (s.closed) ctx.closePath();
  }
  ctx.stroke();

  // Seal paste does not take evenly: a few deterministic flecks of the ground show through
  ctx.fillStyle = isDarkBg ? 'rgba(28, 18, 16, 0.22)' : 'rgba(250, 246, 238, 0.8)';
  for (let i = 0; i < 18; i++) {
    const x = hash01(i, 3) * w;
    const y = hash01(i, 7) * h;
    const r = (0.12 + 0.18 * hash01(i, 11)) * u;
    ctx.fillRect(x - r / 2, y - r / 2, r, r);
  }
  ctx.restore();
  return { width: w, height: h };
}

/** the same seal as an SVG group, top-left corner at (x, y) */
function sealSvg(x, y, height, isDarkBg = false) {
  const u = height / OUTER_H;
  const w = OUTER_W * u;
  const h = OUTER_H * u;
  const fg = isDarkBg ? IVORY : CINNABAR;
  const parts = [`<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(-1.2 ${(w / 2).toFixed(1)} ${(h / 2).toFixed(1)})">`,
    `<title>${SEAL_NAME}</title>`];
  if (isDarkBg) parts.push(`<rect width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${CINNABAR}"/>`);
  else parts.push(`<rect x="${(0.525 * u).toFixed(1)}" y="${(0.525 * u).toFixed(1)}" width="${(w - 1.05 * u).toFixed(1)}" height="${(h - 1.05 * u).toFixed(1)}" fill="none" stroke="${CINNABAR}" stroke-width="${(1.05 * u).toFixed(2)}"/>`);
  const d = sealStrokes().map((s) => 'M' + s.pts.map(([px, py]) => `${(px * u).toFixed(2)} ${(py * u).toFixed(2)}`).join(' L') + (s.closed ? ' Z' : '')).join(' ');
  parts.push(`<path d="${d}" fill="none" stroke="${fg}" stroke-width="${(STROKE * u).toFixed(2)}" stroke-linejoin="miter" stroke-miterlimit="2" stroke-linecap="square"/>`);
  parts.push('</g>');
  return parts.join('');
}

module.exports = {
  SEAL_NAME,
  SEAL_ASPECT,
  ATTRIBUTION_ZH,
  ATTRIBUTION_EN,
  drawSeal,
  sealSvg
};
