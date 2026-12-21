// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/fibers.js — Calibrated Matte Cotton & Helical Ply Yarn Grain Cache (librocade v3.6 parity).
// Pre-bakes rounded matte yarn grains (grain-shape=pill) with cylindrical underside shading,
// longitudinal tuck-in darkening at binding ends, and 2-ply helical twist crevices
// (twist-style=ply, twist-angle=32 deg, ~5.5% ply modulation per Appendix A.3) onto offscreen
// Canvas 2D sprites (LRU-cached) so WeChat Android/iOS holds 60 FPS with authentic textile fidelity.

const FIBER_PROFILES = {
  handspun: {
    id: 'handspun',
    nameZh: '手纺土棉',
    nameEn: 'Handspun',
    descZh: '粗犷竹节肌理 · 哑光手纺棉',
    descEn: 'Handspun cotton · matte slub',
    slubAmp: 0.055,
    sheen: 0.04,
    shadowDepth: 0.30,
    rimDepth: 0.16,
    twistAlpha: 0.19,
    twistStep: 0.38,
    twistAngle: 32,
    plies: 2,
    plyMod: 0.055,
    roundness: 0.45,
    matte: true,
    densityFactor: 1.12
  },
  kapok: {
    id: 'kapok',
    nameZh: '黎族木棉',
    nameEn: 'Kapok',
    descZh: '蓬松柔绒 · 传统木棉混纺',
    descEn: 'Airy kapok-cotton · soft loft',
    slubAmp: 0.042,
    sheen: 0.07,
    shadowDepth: 0.25,
    rimDepth: 0.14,
    twistAlpha: 0.14,
    twistStep: 0.44,
    twistAngle: 26,
    plies: 2,
    plyMod: 0.045,
    roundness: 0.47,
    matte: true,
    densityFactor: 0.86
  },
  combed: {
    id: 'combed',
    nameZh: '精梳细棉',
    nameEn: 'Combed',
    descZh: '匀净齐整 · 清晰针脚轮廓',
    descEn: 'Combed cotton · crisp grain',
    slubAmp: 0.022,
    sheen: 0.08,
    shadowDepth: 0.27,
    rimDepth: 0.15,
    twistAlpha: 0.15,
    twistStep: 0.42,
    twistAngle: 34,
    plies: 2,
    plyMod: 0.040,
    roundness: 0.42,
    matte: true,
    densityFactor: 1.00
  },
  silk: {
    id: 'silk',
    nameZh: '桑蚕丝线',
    nameEn: 'Silk',
    descZh: '细捻微光 · 丝滑光泽',
    descEn: 'Fine spun silk · soft luster',
    slubAmp: 0.012,
    sheen: 0.20,
    shadowDepth: 0.22,
    rimDepth: 0.12,
    twistAlpha: 0.11,
    twistStep: 0.34,
    twistAngle: 24,
    plies: 2,
    plyMod: 0.032,
    roundness: 0.40,
    matte: false,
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
// sprites: about 7 tones of 5 to 7 yarns, in two or three sizes each
const MAX_GRAIN_CACHE = 320;

const baseTileCache = new Map();
const tintTileCache = new Map();
const grainStampCache = new Map();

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
 * Draw a rounded pill / cushion path (works on every WeChat Skia / CoreGraphics Canvas 2D).
 */
function roundedPillPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  if (rad <= 0.15) {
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

/**
 * Quantize sprite dimensions to small buckets so cache hit rates remain >95%
 * while preserving true aspect ratio across full, hero, and macro zoom levels.
 */
function quantizeDim(px, minPx, maxPx) {
  const clamped = Math.max(minPx, Math.min(maxPx, px));
  if (clamped <= 14) return Math.round(clamped);
  if (clamped <= 36) return Math.round(clamped / 2) * 2;
  return Math.round(clamped / 4) * 4;
}

/**
 * Bake one pre-shaded rounded yarn grain (horizontal float, lit from upper-left 135 deg)
 * matching librocade v3.5/v3.6:
 *   * Rounded capsule / cushion outline (grain-shape=pill, grain-roundness=0.45)
 *   * Matte cylindrical cross-section shading (soft underside shadow, no plastic white bar)
 *   * Longitudinal arch darkening at both ends where the float tucks under the warp
 *   * Helical multi-ply crevices (pitch = pi * dh / tan(theta), ~1.26*h at 32 deg, 2 plies)
 *     and alternating ply tone modulation (~5.5% measured on Hainan belt photographs)
 *
 * Returns an offscreen canvas ready for fast ctx.drawImage, or null if offscreen canvas
 * is unavailable (in which case renderer.js falls back to direct Canvas 2D vector grains).
 */
function getGrainStamp(fiberId, cssColor, wPx, hPx, opts = {}) {
  const prof = getFiberProfile(fiberId);
  const w = quantizeDim(wPx, 4, 160);
  const h = quantizeDim(hPx, 4, 56);
  const roundness = opts.roundness !== undefined ? opts.roundness : prof.roundness;
  const twist = opts.twist === 'Z' ? 'Z' : 'S';
  const plies = Math.max(2, Math.min(4, opts.plies || prof.plies || 2));
  const finish = opts.yarnFinish || (prof.matte ? 'matte' : 'glossy');
  const rKey = Math.round(roundness * 20);
  const key = `${prof.id}|${cssColor}|${w}x${h}|r${rKey}|${twist}${plies}|${finish}`;

  if (grainStampCache.has(key)) {
    const hit = grainStampCache.get(key);
    // Refresh LRU order
    grainStampCache.delete(key);
    grainStampCache.set(key, hit);
    return hit;
  }

  const canvas = makeOffscreen(w, h);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const rad = h * Math.max(0, Math.min(0.5, roundness));

  ctx.save();
  roundedPillPath(ctx, 0, 0, w, h, rad);
  ctx.clip();

  // 1. Base yarn colour (true palette colour, no cartoon saturation boost)
  ctx.fillStyle = cssColor;
  ctx.fillRect(0, 0, w, h);

  // 2. Helical ply bands & crevices (librocade v3.6 twist-style=ply)
  // On a horizontal float in canvas space (note: renderCloth flips Y via scale(1, -1),
  // so drawImage paints y=0 at top of float in cloth-up space; visual top is y=0 in sprite
  // when drawn unflipped, or handled by renderer's drawImage orientation).
  // Here y=0 is the lit upper crest (light from upper-left 135 deg) and y=h is the shaded underside.
  const angleRad = ((opts.twistAngle || prof.twistAngle || 32) * Math.PI) / 180;
  const tanA = Math.max(0.2, Math.tan(angleRad));
  // One full helix turn = pi * (0.5 * h) / tan(theta); each ply adds one crevice per turn
  const fullTurn = (Math.PI * 0.5 * h) / tanA;
  const pitch = Math.max(3.2, fullTurn / (plies * 0.5));
  const slant = h / tanA * 0.42;
  const dir = twist === 'S' ? 1 : -1;

  if (h >= 4.5 && prof.twistAlpha > 0.01) {
    const modAlpha = Math.max(0.02, Math.min(0.09, prof.plyMod || 0.055));
    const crevAlpha = Math.max(0.08, Math.min(0.32, prof.twistAlpha * 1.15));
    const crevW = Math.max(0.65, h * 0.085);

    // Alternate ply brightness bands (measured ~5.5% along a float)
    for (let x = -pitch * 2; x < w + pitch * 2; x += pitch) {
      const bandW = pitch * 0.5;
      ctx.fillStyle = `rgba(255, 252, 245, ${modAlpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + dir * slant, 0);
      ctx.lineTo(x + dir * slant + bandW, 0);
      ctx.lineTo(x + bandW, h);
      ctx.closePath();
      ctx.fill();
    }

    // S-curved helical ply crevices (steeper in the centre, curving along the yarn edges)
    ctx.strokeStyle = `rgba(0, 0, 0, ${crevAlpha.toFixed(3)})`;
    ctx.lineWidth = crevW;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    for (let x = -pitch * 2; x < w + pitch * 2; x += pitch) {
      const x0 = x;
      const x1 = x + dir * slant;
      ctx.moveTo(x0, h);
      ctx.bezierCurveTo(
        x0 + dir * slant * 0.16, h * 0.68,
        x0 + dir * slant * 0.84, h * 0.32,
        x1, 0
      );
    }
    ctx.stroke();

    // Subtle lit crest right beside each crevice towards the upper-left light
    if (h >= 7) {
      ctx.strokeStyle = `rgba(255, 252, 244, ${(modAlpha * 0.9).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.5, crevW * 0.75);
      ctx.beginPath();
      for (let x = -pitch * 2; x < w + pitch * 2; x += pitch) {
        const x0 = x + crevW * 1.15;
        const x1 = x0 + dir * slant;
        ctx.moveTo(x0, h * 0.82);
        ctx.bezierCurveTo(
          x0 + dir * slant * 0.18, h * 0.58,
          x0 + dir * slant * 0.78, h * 0.30,
          x1, h * 0.14
        );
      }
      ctx.stroke();
    }
  }

  // 3. Cylindrical cross-section shading (matte cotton vs silk luster)
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  if (finish === 'glossy') {
    vGrad.addColorStop(0.00, 'rgba(0, 0, 0, 0.14)');
    vGrad.addColorStop(0.24, `rgba(255, 253, 248, ${(0.12 + prof.sheen * 0.85).toFixed(3)})`);
    vGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.00)');
    vGrad.addColorStop(0.84, `rgba(0, 0, 0, ${(prof.shadowDepth * 0.75).toFixed(3)})`);
    vGrad.addColorStop(1.00, `rgba(0, 0, 0, ${(prof.shadowDepth * 1.25).toFixed(3)})`);
  } else {
    // Matte spun cotton: soft diffuse upper roll, NO specular ribbon, firm underside shadow
    vGrad.addColorStop(0.00, 'rgba(0, 0, 0, 0.10)');
    vGrad.addColorStop(0.22, `rgba(255, 252, 244, ${(0.07 + prof.sheen * 0.60).toFixed(3)})`);
    vGrad.addColorStop(0.56, 'rgba(255, 255, 255, 0.00)');
    vGrad.addColorStop(0.84, `rgba(0, 0, 0, ${(prof.shadowDepth * 0.72).toFixed(3)})`);
    vGrad.addColorStop(1.00, `rgba(0, 0, 0, ${(prof.shadowDepth * 1.18).toFixed(3)})`);
  }
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  // 4. Longitudinal arch tuck-in shading at both ends where the float enters the cloth
  const tuckFrac = Math.min(0.28, Math.max(0.10, (h * 0.45) / Math.max(1, w)));
  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0.00, 'rgba(0, 0, 0, 0.30)');
  hGrad.addColorStop(tuckFrac, 'rgba(0, 0, 0, 0.00)');
  hGrad.addColorStop(1.00 - tuckFrac, 'rgba(0, 0, 0, 0.00)');
  hGrad.addColorStop(1.00, 'rgba(0, 0, 0, 0.34)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);

  // 5. Subtle spun-filament micro-grain for close-up realism (replaces coarse 4x2 white specks)
  if (h >= 10 && prof.slubAmp >= 0.02) {
    ctx.strokeStyle = 'rgba(255, 252, 244, 0.055)';
    ctx.lineWidth = Math.max(0.5, h * 0.045);
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const fy = h * (0.24 + k * 0.24);
      const fx0 = ((k * 13 + 3) % Math.max(4, Math.floor(w * 0.45)));
      const fx1 = Math.min(w - 1, fx0 + w * (0.35 + (k % 2) * 0.2));
      ctx.moveTo(fx0, fy);
      ctx.lineTo(fx1, fy - 0.35);
    }
    ctx.stroke();
  }

  ctx.restore();

  if (grainStampCache.size >= MAX_GRAIN_CACHE) {
    const oldest = grainStampCache.keys().next().value;
    if (oldest !== undefined) grainStampCache.delete(oldest);
  }
  grainStampCache.set(key, canvas);
  return canvas;
}

/**
 * Legacy-compatible 32x16 grayscale fiber tile (upgraded with smooth matte shading
 * and helical ply crevices instead of blocky speckles).
 */
function getBaseFiberTile(fiberId) {
  const prof = getFiberProfile(fiberId);
  if (baseTileCache.has(prof.id)) return baseTileCache.get(prof.id);
  const canvas = makeOffscreen(TILE_W, TILE_H);
  if (!canvas) return null;

  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, TILE_W, TILE_H);

  const g = ctx.createLinearGradient(0, 0, 0, TILE_H);
  const topHighlight = Math.round(204 + prof.sheen * 120);
  const midTone = 192;
  const botShadow = Math.round(145 - prof.shadowDepth * 90);
  g.addColorStop(0.00, `rgb(${botShadow},${botShadow},${botShadow})`);
  g.addColorStop(0.24, `rgb(${midTone},${midTone},${midTone})`);
  g.addColorStop(0.64, `rgb(${Math.min(242, topHighlight)},${Math.min(242, topHighlight)},${Math.min(242, topHighlight)})`);
  g.addColorStop(0.88, `rgb(${midTone},${midTone},${midTone})`);
  g.addColorStop(1.00, `rgb(${botShadow},${botShadow},${botShadow})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, TILE_W, TILE_H);

  ctx.strokeStyle = `rgba(0, 0, 0, ${prof.twistAlpha.toFixed(2)})`;
  ctx.lineWidth = prof.id === 'handspun' ? 1.35 : 0.95;
  ctx.beginPath();
  const step = Math.max(5, Math.round(TILE_W * prof.twistStep * 0.45));
  for (let x = -TILE_H; x < TILE_W + TILE_H; x += step) {
    ctx.moveTo(x, TILE_H);
    ctx.bezierCurveTo(x + TILE_H * 0.12, TILE_H * 0.65, x + TILE_H * 0.48, TILE_H * 0.35, x + TILE_H * 0.60, 0);
  }
  ctx.stroke();

  baseTileCache.set(prof.id, canvas);
  return canvas;
}

/**
 * Legacy-compatible tinted fiber tile via source-atop compositing (LRU capped at 32).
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

function clearGrainStampCache() {
  grainStampCache.clear();
}

function clearFiberTintCache() {
  tintTileCache.clear();
  grainStampCache.clear();
}

module.exports = {
  FIBER_PROFILES,
  FIBER_LIST,
  FIBER_PROFILE_LIST: FIBER_LIST,
  roundedPillPath,
  getFiberProfile,
  getGrainStamp,
  getBaseFiberTile,
  getTintedFiberTile,
  clearGrainStampCache,
  clearFiberTintCache
};
