// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/fibers.js — Pre-Baked Yarn Fiber Sprite Cache & Physical Fiber Profiles.
// Generates 4 grayscale-plus-highlight stitch texture tiles once on an offscreen Canvas 2D
// and caches tinted source-atop variants per active yarn colour (LRU capped at 32) so
// Brocade Mode holds 60 FPS on mid-range Android without per-frame procedural noise.

const FIBER_PROFILES = {
  handspun: {
    id: 'handspun',
    nameZh: '手纺土棉',
    nameEn: 'Handspun',
    descZh: '粗犷竹节肌理 · 哑光棉感',
    descEn: 'Slub cotton · rustic matte',
    slubAmp: 0.085,
    sheen: 0.08,
    shadowDepth: 0.30,
    twistAlpha: 0.17,
    twistStep: 0.38,
    // Relative tex multiplier vs standard 2-ply cotton (for yarn weight calculator)
    densityFactor: 1.12
  },
  kapok: {
    id: 'kapok',
    nameZh: '黎族木棉',
    nameEn: 'Kapok',
    descZh: '蓬松微光泽 · 传统木棉混纺',
    descEn: 'Airy kapok-cotton · soft glow',
    slubAmp: 0.055,
    sheen: 0.14,
    shadowDepth: 0.25,
    twistAlpha: 0.12,
    twistStep: 0.44,
    densityFactor: 0.86
  },
  combed: {
    id: 'combed',
    nameZh: '精梳细棉',
    nameEn: 'Combed',
    descZh: '匀净齐整 · 清晰针脚轮廓',
    descEn: 'Smooth uniform cotton · crisp',
    slubAmp: 0.025,
    sheen: 0.12,
    shadowDepth: 0.27,
    twistAlpha: 0.13,
    twistStep: 0.42,
    densityFactor: 1.00
  },
  silk: {
    id: 'silk',
    nameZh: '桑蚕丝线',
    nameEn: 'Silk',
    descZh: '高光细捻 · 丝滑光泽',
    descEn: 'Lustrous fine silk · high sheen',
    slubAmp: 0.015,
    sheen: 0.26,
    shadowDepth: 0.22,
    twistAlpha: 0.10,
    twistStep: 0.34,
    densityFactor: 0.78
  }
};

const FIBER_LIST = [
  FIBER_PROFILES.handspun,
  FIBER_PROFILES.kapok,
  FIBER_PROFILES.combed,
  FIBER_PROFILES.silk
];

const TILE_W = 32;
const TILE_H = 16;
const MAX_TINT_CACHE = 32;

const baseTileCache = new Map();
const tintTileCache = new Map();

function getFiberProfile(id) {
  return FIBER_PROFILES[id] || FIBER_PROFILES.handspun;
}

function makeOffscreen(w, h) {
  if (typeof wx !== 'undefined' && typeof wx.createOffscreenCanvas === 'function') {
    try {
      return wx.createOffscreenCanvas({ type: '2d', width: w, height: h });
    } catch (e) {}
  }
  return null;
}

/**
 * Bake one 32x16 grayscale-plus-highlight stitch sprite tile once per fiber profile.
 * Alpha encodes cylindrical yarn coverage; luminance encodes highlight/twist/slub relief.
 */
function getBaseFiberTile(fiberId) {
  const prof = getFiberProfile(fiberId);
  if (baseTileCache.has(prof.id)) return baseTileCache.get(prof.id);
  const canvas = makeOffscreen(TILE_W, TILE_H);
  if (!canvas) return null;

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, TILE_W, TILE_H);

  // Cylindrical vertical cross-section gradient (bottom shadow -> mid body -> crown sheen -> soft top)
  const g = ctx.createLinearGradient(0, 0, 0, TILE_H);
  const topHighlight = Math.round(212 + prof.sheen * 165);
  const midTone = 192;
  const botShadow = Math.round(145 - prof.shadowDepth * 95);
  g.addColorStop(0.00, `rgb(${botShadow},${botShadow},${botShadow})`);
  g.addColorStop(0.24, `rgb(${midTone},${midTone},${midTone})`);
  g.addColorStop(0.62, `rgb(${Math.min(255, topHighlight)},${Math.min(255, topHighlight)},${Math.min(255, topHighlight)})`);
  g.addColorStop(0.88, `rgb(${midTone},${midTone},${midTone})`);
  g.addColorStop(1.00, `rgb(${botShadow},${botShadow},${botShadow})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, TILE_W, TILE_H);

  // Pre-baked diagonal S-twist ply grooves
  ctx.strokeStyle = `rgba(0, 0, 0, ${prof.twistAlpha.toFixed(2)})`;
  ctx.lineWidth = prof.id === 'handspun' ? 1.5 : 1.0;
  ctx.beginPath();
  const step = Math.max(4, Math.round(TILE_W * prof.twistStep * 0.45));
  for (let x = -TILE_H; x < TILE_W + TILE_H; x += step) {
    ctx.moveTo(x, TILE_H);
    ctx.lineTo(x + TILE_H * 0.55, 0);
  }
  ctx.stroke();

  // Handspun/kapok organic slub flecks baked once (zero runtime noise cost!)
  if (prof.slubAmp >= 0.04) {
    ctx.fillStyle = prof.id === 'kapok' ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.10)';
    for (let i = 0; i < 6; i++) {
      const sx = (i * 11 + 3) % (TILE_W - 4);
      const sy = (i * 5 + 4) % (TILE_H - 4);
      ctx.fillRect(sx, sy, 4, 2);
    }
  }
  // Silk crisp specular ribbon along the upper crown
  if (prof.id === 'silk') {
    ctx.fillStyle = 'rgba(255,255,255,0.24)';
    ctx.fillRect(0, Math.round(TILE_H * 0.54), TILE_W, 2);
  }

  baseTileCache.set(prof.id, canvas);
  return canvas;
}

/**
 * Tint a cached fiber tile via source-atop compositing (cached LRU up to 32 entries).
 * Returns an offscreen canvas ready for fast ctx.drawImage / pattern fill, or null in headless Node.
 */
function getTintedFiberTile(fiberId, cssColor) {
  const prof = getFiberProfile(fiberId);
  const key = `${prof.id}|${cssColor}`;
  if (tintTileCache.has(key)) return tintTileCache.get(key);

  const base = getBaseFiberTile(prof.id);
  if (!base) return null;
  const tile = makeOffscreen(TILE_W, TILE_H);
  if (!tile) return null;

  const ctx = tile.getContext('2d');
  ctx.clearRect(0, 0, TILE_W, TILE_H);
  ctx.drawImage(base, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = cssColor;
  ctx.globalAlpha = 0.72;
  ctx.fillRect(0, 0, TILE_W, TILE_H);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1.0;

  if (tintTileCache.size >= MAX_TINT_CACHE) {
    const oldest = tintTileCache.keys().next().value;
    if (oldest !== undefined) tintTileCache.delete(oldest);
  }
  tintTileCache.set(key, tile);
  return tile;
}

function clearFiberTintCache() {
  tintTileCache.clear();
}

module.exports = {
  FIBER_PROFILES,
  FIBER_LIST,
  FIBER_PROFILE_LIST: FIBER_LIST,
  getFiberProfile,
  getBaseFiberTile,
  getTintedFiberTile,
  clearFiberTintCache
};
