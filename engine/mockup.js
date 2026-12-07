// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/mockup.js — Soft Product Mockup Renderer (文创实物场景预览) for Postcard Export.
// 100% Canvas 2D, zero dependencies: Scarf Drape | Walnut Wall Frame | Woven Cushion Pillow.

const { renderCloth, drawExportBackdrop, drawCustomSealStamp, sanitizeCanvasText } = require('./renderer');
const { drawQrBadge } = require('./remix-qr');

const MOCKUP_SCENES = [
  { id: 'frame',  nameZh: '胡桃木画框', nameEn: 'Wall Frame', icon: '🖼️' },
  { id: 'scarf',  nameZh: '丝棉围巾',   nameEn: 'Draped Scarf', icon: '🧣' },
  { id: 'pillow', nameZh: '民族抱枕',   nameEn: 'Cushion', icon: '🛋️' }
];

function roundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.4, h * 0.4);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * Render the user's live woven brocade mounted inside a museum-grade cultural product mockup.
 */
function renderProductMockup(ctx, woven, width, height, scene = 'frame', opts = {}) {
  const sc = scene === 'scarf' || scene === 'pillow' ? scene : 'frame';
  const bgStyle = opts.bgStyle || 'paper';
  const clothGroundHex = opts.clothGroundHex || '#164A6C';
  const highQuality = !!opts.highQuality;

  ctx.save();
  const theme = drawExportBackdrop(ctx, width, height, bgStyle, clothGroundHex);

  const stageTop = Math.round(height * 0.06);
  const stageH = Math.round(height * 0.72);
  const stageW = Math.round(width * 0.86);
  const stageX = Math.round((width - stageW) / 2);

  if (sc === 'frame') {
    // 1. Museum Walnut Wood Shadow-Box Wall Hanging
    const fw = Math.round(stageW * 0.92);
    const fh = Math.round(stageH * 0.90);
    const fx = Math.round((width - fw) / 2);
    const fy = stageTop + Math.round((stageH - fh) / 2);
    const rim = Math.max(10, Math.round(fw * 0.055));
    const matPad = Math.max(14, Math.round(fw * 0.08));

    // Soft wall drop shadow
    ctx.fillStyle = 'rgba(26, 18, 10, 0.22)';
    roundedRect(ctx, fx + rim * 0.45, fy + rim * 0.55, fw, fh, Math.round(rim * 0.2));
    ctx.fill();

    // Rich walnut wood frame outer gradient
    const woodGrad = ctx.createLinearGradient(fx, fy, fx + fw, fy + fh);
    woodGrad.addColorStop(0, '#5B3A24');
    woodGrad.addColorStop(0.45, '#3E2516');
    woodGrad.addColorStop(1, '#2B180D');
    ctx.fillStyle = woodGrad;
    ctx.fillRect(fx, fy, fw, fh);

    // Subtle wood grain highlight bevel
    ctx.strokeStyle = 'rgba(235, 206, 168, 0.22)';
    ctx.lineWidth = Math.max(1, rim * 0.08);
    ctx.strokeRect(fx + rim * 0.16, fy + rim * 0.16, fw - rim * 0.32, fh - rim * 0.32);

    // Warm archival cotton mat board
    const mx = fx + rim;
    const my = fy + rim;
    const mw = fw - rim * 2;
    const mh = fh - rim * 2;
    ctx.fillStyle = '#F7F1E5';
    ctx.fillRect(mx, my, mw, mh);

    // Inner mat recess bevel
    const ix = mx + matPad;
    const iy = my + matPad;
    const iw = mw - matPad * 2;
    const ih = mh - matPad * 2;
    ctx.fillStyle = '#EAE0CE';
    ctx.fillRect(ix - 3, iy - 3, iw + 6, ih + 6);
    ctx.fillStyle = '#E2D7C3';
    ctx.fillRect(ix, iy, iw, ih);

    // Mount live woven cloth cleanly inside the mat aperture
    ctx.save();
    ctx.beginPath();
    ctx.rect(ix, iy, iw, ih);
    ctx.clip();
    ctx.translate(ix, iy);
    renderCloth(ctx, woven, iw, ih, {
      mode: 'face',
      zoomLevel: 'full',
      fringe: true,
      autoRotateLandscape: false,
      bgStyle: 'transparent',
      highQuality,
      pad: Math.max(6, Math.round(iw * 0.04))
    });
    ctx.restore();

    // Crisp recessed shadow over top & left edges of the mounted cloth
    const topSh = ctx.createLinearGradient(ix, iy, ix, iy + Math.max(8, ih * 0.04));
    topSh.addColorStop(0, 'rgba(24, 16, 8, 0.24)');
    topSh.addColorStop(1, 'rgba(24, 16, 8, 0)');
    ctx.fillStyle = topSh;
    ctx.fillRect(ix, iy, iw, Math.max(8, ih * 0.04));

    ctx.strokeStyle = 'rgba(92, 72, 48, 0.42)';
    ctx.lineWidth = Math.max(1, width * 0.002);
    ctx.strokeRect(ix, iy, iw, ih);

  } else if (sc === 'scarf') {
    // 2. Soft Folded Handwoven Scarf Drape
    const sw = Math.round(stageW * 0.54);
    const sh = Math.round(stageH * 0.90);
    const sx = Math.round((width - sw) / 2);
    const sy = stageTop + Math.round((stageH - sh) / 2);

    ctx.save();
    // Subtle organic studio tilt (-4 deg)
    ctx.translate(width / 2, sy + sh / 2);
    ctx.rotate(-0.065);
    ctx.translate(-sw / 2, -sh / 2);

    // Soft linen contact shadow
    ctx.fillStyle = 'rgba(30, 22, 14, 0.20)';
    roundedRect(ctx, sw * 0.04, sh * 0.025, sw, sh, Math.round(sw * 0.04));
    ctx.fill();

    // Scarf body clipped to slightly rounded drape silhouette
    ctx.save();
    roundedRect(ctx, 0, 0, sw, sh, Math.round(sw * 0.035));
    ctx.clip();
    renderCloth(ctx, woven, sw, sh, {
      mode: 'face',
      zoomLevel: 'hero',
      fringe: true,
      autoRotateLandscape: false,
      bgStyle: 'transparent',
      highQuality,
      pad: 0
    });

    // Organic vertical fabric drape folds (soft light/shadow sine ripples)
    const foldGrad = ctx.createLinearGradient(0, 0, sw, 0);
    foldGrad.addColorStop(0.00, 'rgba(18, 12, 8, 0.26)');
    foldGrad.addColorStop(0.16, 'rgba(255, 250, 240, 0.14)');
    foldGrad.addColorStop(0.34, 'rgba(18, 12, 8, 0.16)');
    foldGrad.addColorStop(0.55, 'rgba(255, 250, 240, 0.18)');
    foldGrad.addColorStop(0.76, 'rgba(18, 12, 8, 0.20)');
    foldGrad.addColorStop(0.90, 'rgba(255, 250, 240, 0.10)');
    foldGrad.addColorStop(1.00, 'rgba(18, 12, 8, 0.28)');
    ctx.fillStyle = foldGrad;
    ctx.fillRect(0, 0, sw, sh);

    // Delicate top & bottom hand-stitched hem lines
    ctx.strokeStyle = 'rgba(255, 248, 232, 0.38)';
    ctx.lineWidth = Math.max(1, sw * 0.004);
    ctx.setLineDash([Math.max(4, sw * 0.02), Math.max(3, sw * 0.015)]);
    ctx.beginPath();
    ctx.moveTo(4, Math.round(sh * 0.03));
    ctx.lineTo(sw - 4, Math.round(sh * 0.03));
    ctx.moveTo(4, Math.round(sh * 0.97));
    ctx.lineTo(sw - 4, Math.round(sh * 0.97));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    ctx.restore();

  } else {
    // 3. Soft Curved Ethnic Brocade Cushion Throw (抱枕)
    const pw = Math.round(Math.min(stageW * 0.88, stageH * 0.84));
    const ph = Math.round(pw * 0.92);
    const px = Math.round((width - pw) / 2);
    const py = stageTop + Math.round((stageH - ph) / 2);
    const rad = Math.round(pw * 0.10);

    // Pillow plump curved outline path (slightly puffed sides!)
    const cushionPath = (ox, oy) => {
      const puff = Math.round(pw * 0.03);
      ctx.beginPath();
      ctx.moveTo(ox + rad, oy);
      ctx.quadraticCurveTo(ox + pw * 0.5, oy - puff, ox + pw - rad, oy);
      ctx.quadraticCurveTo(ox + pw, oy, ox + pw, oy + rad);
      ctx.quadraticCurveTo(ox + pw + puff, oy + ph * 0.5, ox + pw, oy + ph - rad);
      ctx.quadraticCurveTo(ox + pw, oy + ph, ox + pw - rad, oy + ph);
      ctx.quadraticCurveTo(ox + pw * 0.5, oy + ph + puff, ox + rad, oy + ph);
      ctx.quadraticCurveTo(ox, oy + ph, ox, oy + ph - rad);
      ctx.quadraticCurveTo(ox - puff, oy + ph * 0.5, ox, oy + rad);
      ctx.quadraticCurveTo(ox, oy, ox + rad, oy);
      ctx.closePath();
    };

    // Soft sofa shadow under cushion
    ctx.fillStyle = 'rgba(24, 16, 10, 0.24)';
    cushionPath(px + pw * 0.025, py + ph * 0.045);
    ctx.fill();

    // Cushion brocade face
    ctx.save();
    cushionPath(px, py);
    ctx.clip();
    ctx.translate(px, py);
    renderCloth(ctx, woven, pw, ph, {
      mode: 'face',
      zoomLevel: 'hero',
      fringe: false,
      autoRotateLandscape: false,
      bgStyle: 'transparent',
      highQuality,
      pad: 0
    });

    // Soft 3D pillow radial puff lighting (bright center, gentle shaded edges)
    const puffGrad = ctx.createRadialGradient(
      pw * 0.44, ph * 0.38, pw * 0.08,
      pw * 0.50, ph * 0.50, pw * 0.68
    );
    puffGrad.addColorStop(0.0, 'rgba(255, 252, 244, 0.20)');
    puffGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.00)');
    puffGrad.addColorStop(0.84, 'rgba(16, 12, 8, 0.22)');
    puffGrad.addColorStop(1.0, 'rgba(10, 8, 6, 0.42)');
    ctx.fillStyle = puffGrad;
    ctx.fillRect(-pw * 0.08, -ph * 0.08, pw * 1.16, ph * 1.16);
    ctx.restore();

    // Stitched corded edge piping
    ctx.strokeStyle = 'rgba(232, 220, 198, 0.58)';
    ctx.lineWidth = Math.max(2, pw * 0.012);
    cushionPath(px, py);
    ctx.stroke();
  }

  // Footer Title, Subtitle, Optional Signature Seal & Optional Remix QR Badge
  const m = Math.round(width * 0.045);
  const textFont = '"PingFang SC", "Noto Sans SC", "Hiragino Sans GB", sans-serif';
  const titleStr = sanitizeCanvasText(opts.title || '');
  const subStr = sanitizeCanvasText(opts.subtitle || '');

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  if (titleStr) {
    const titlePx = Math.round(width * 0.048);
    ctx.fillStyle = theme.titleCol;
    ctx.font = `700 ${titlePx}px ${textFont}`;
    ctx.fillText(titleStr, width / 2, Math.round(height * 0.845), width - m * 5.2);
  }
  if (subStr) {
    const subPx = Math.round(width * 0.025);
    ctx.fillStyle = theme.subCol;
    ctx.font = `${subPx}px ${textFont}`;
    ctx.fillText(subStr, width / 2, Math.round(height * 0.892), width - m * 5.2);
  }

  // Optional Remix QR Badge (lower-left corner)
  const remixCode = opts.showRemixQr && opts.remixCode ? String(opts.remixCode) : '';
  if (remixCode) {
    const qrSize = Math.round(width * 0.115);
    const qrX = m * 1.2;
    const qrY = height - m * 1.4 - qrSize;
    drawQrBadge(ctx, qrX, qrY, qrSize, `https://librocade.app/r/${remixCode}`, '#1E2A38', '#FFFFFF');
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = theme.subCol;
    ctx.globalAlpha = 0.72;
    ctx.font = `600 ${Math.max(8, Math.round(width * 0.016))}px monospace`;
    ctx.fillText(remixCode, qrX + qrSize + Math.round(width * 0.018), height - m * 1.5);
    ctx.restore();
  }

  // Optional Weaver Signature Seal (lower-right corner)
  const sealText = sanitizeCanvasText(opts.sealText || '').trim();
  if (sealText) {
    const sealSize = Math.round(width * 0.082);
    drawCustomSealStamp(ctx, width - m * 1.6 - sealSize * 0.5, height - m * 1.7 - sealSize * 0.5, sealSize, sealText);
  }

  // Subtle studio colophon
  ctx.save();
  ctx.globalAlpha = 0.46;
  ctx.fillStyle = theme.subCol;
  ctx.font = `${Math.max(9, Math.round(width * 0.017))}px ${textFont}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('织锦小工坊 · Li Brocade Studio', width / 2, height - m * 0.52);
  ctx.restore();

  ctx.restore();
}

module.exports = {
  MOCKUP_SCENES,
  renderProductMockup
};
