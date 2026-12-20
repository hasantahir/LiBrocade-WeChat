// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// packages/artisan/spec-renderer.js — A4 Printable Artisan Spec Sheet PNG Renderer (1654x2339).

const { renderCloth, sanitizeCanvasText } = require('../../engine/renderer');

/**
 * Render an A4-proportioned workshop Technical Spec Sheet PNG with:
 *   - Title, heritage format, palette & yarn fiber profile header
 *   - High-clarity cloth preview
 *   - Loom setup metrics (Finished cm x cm, Warp ends, Weft picks, EPI/PPI, Pattern rods, Max float)
 *   - Backstrap loom allowance assumptions (Crimp %, Loom waste cm, Fringe cm)
 *   - Per-colour Yarn Consumption Table (Colour swatch, Role, Meters, Grams + Totals)
 */
function renderSpecSheet(ctx, woven, design, spec, width = 1654, height = 2339, opts = {}) {
  const zh = opts.zh !== false;
  const s = width / 1654; // scale factor if rendered at smaller preview resolution
  const font = '"PingFang SC", "Noto Sans SC", "Hiragino Sans GB", sans-serif';

  ctx.save();
  // Clean warm archival workshop paper background
  ctx.fillStyle = '#FCFBF8';
  ctx.fillRect(0, 0, width, height);

  const mx = Math.round(88 * s);
  const my = Math.round(76 * s);
  const contentW = width - mx * 2;

  // Outer archival border
  ctx.strokeStyle = '#D8CEBC';
  ctx.lineWidth = Math.max(1.5, 2.5 * s);
  ctx.strokeRect(Math.round(44 * s), Math.round(44 * s), width - Math.round(88 * s), height - Math.round(88 * s));

  // Header band
  const titleText = sanitizeCanvasText(
    opts.title || (zh ? '黎锦织造工艺单 · 用纱估算表' : 'Li Brocade Loom Specification & Yarn Sheet')
  );
  const subText = sanitizeCanvasText(
    opts.subtitle || (zh
      ? `${spec.fiber.nameZh} · ${spec.lattice === 'pinzi' ? '品字斜格' : '标准方格'} · 线径 ${spec.threadSizeCm} cm`
      : `${spec.fiber.nameEn} · ${spec.lattice === 'pinzi' ? 'Pinzi Lattice' : 'Square Grid'} · Gauge ${spec.threadSizeCm} cm`)
  );

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#1E2A38';
  ctx.font = `700 ${Math.round(44 * s)}px ${font}`;
  ctx.fillText(titleText, mx, my);

  ctx.fillStyle = '#6A5B4B';
  ctx.font = `${Math.round(26 * s)}px ${font}`;
  ctx.fillText(subText, mx, my + Math.round(58 * s));

  // Right date/stamp tag
  ctx.textAlign = 'right';
  ctx.fillStyle = '#9C4235';
  ctx.font = `600 ${Math.round(24 * s)}px ${font}`;
  ctx.fillText(zh ? '织锦小工坊 · 技术工艺单' : 'Li Brocade Studio · Workshop Spec', width - mx, my + Math.round(12 * s));

  // Divider
  let curY = my + Math.round(108 * s);
  ctx.strokeStyle = '#B7473A';
  ctx.lineWidth = Math.max(1.5, 3 * s);
  ctx.beginPath();
  ctx.moveTo(mx, curY);
  ctx.lineTo(width - mx, curY);
  ctx.stroke();

  // Cloth visual preview card
  curY += Math.round(28 * s);
  const previewH = Math.round(620 * s);
  ctx.fillStyle = '#F3ECE0';
  ctx.fillRect(mx, curY, contentW, previewH);
  ctx.strokeStyle = '#DFD5C4';
  ctx.lineWidth = Math.max(1, 2 * s);
  ctx.strokeRect(mx, curY, contentW, previewH);

  ctx.save();
  ctx.translate(mx + Math.round(24 * s), curY + Math.round(20 * s));
  renderCloth(ctx, woven, contentW - Math.round(48 * s), previewH - Math.round(40 * s), {
    mode: 'face',
    zoomLevel: 'full',
    fringe: true,
    autoRotateLandscape: false,
    bgStyle: 'transparent',
    highQuality: true,
    fiberProfile: spec.fiber.id,
    pad: Math.round(14 * s)
  });
  ctx.restore();

  // Key Loom Specifications Grid (2 rows x 3 cols)
  curY += previewH + Math.round(34 * s);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#1E2A38';
  ctx.font = `700 ${Math.round(30 * s)}px ${font}`;
  ctx.fillText(zh ? '一、上机工艺参数' : '1. Loom Setup Parameters', mx, curY);
  curY += Math.round(46 * s);

  const metrics = [
    {
      k: zh ? '成布尺寸 (宽×高)' : 'Finished Size (W×H)',
      v: `${spec.widthCm} × ${spec.heightCm} cm`
    },
    {
      k: zh ? '总经纱 / 总纬密' : 'Warp Ends / Ground Picks',
      v: zh ? `${spec.warpEnds} 根 / ${spec.groundPicks} 梭` : `${spec.warpEnds} ends / ${spec.groundPicks} picks`
    },
    {
      k: zh ? '经纬密度 (每10cm / EPI)' : 'Density (per 10cm / EPI)',
      v: `${spec.epiPer10Cm}×${spec.ppiPer10Cm} (${spec.epiInch} EPI)`
    },
    {
      k: zh ? '挑花杆数 (唯一提综)' : 'Unique Pattern Rods',
      v: zh ? `${spec.uniqueRods} 根 · 花纬 ${spec.patternRows} 行` : `${spec.uniqueRods} rods · ${spec.patternRows} pat. rows`
    },
    {
      k: zh ? '最长花纬浮线' : 'Longest Pattern Float',
      v: zh
        ? `${spec.maxFloat} 针 (>${spec.floatThreshold} 针共 ${spec.flaggedFloats} 处)`
        : `${spec.maxFloat} st (${spec.flaggedFloats} > ${spec.floatThreshold})`
    },
    {
      k: zh ? '纱线材质与支数估算' : 'Fiber & Linear Density',
      v: `${zh ? spec.fiber.nameZh : spec.fiber.nameEn} · ~${spec.tex} tex`
    }
  ];

  const colGap = Math.round(22 * s);
  const boxW = Math.floor((contentW - colGap * 2) / 3);
  const boxH = Math.round(112 * s);
  for (let i = 0; i < metrics.length; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const bx = mx + col * (boxW + colGap);
    const by = curY + row * (boxH + Math.round(18 * s));
    ctx.fillStyle = '#F7F3EA';
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeStyle = '#E2D8C7';
    ctx.lineWidth = Math.max(1, 1.5 * s);
    ctx.strokeRect(bx, by, boxW, boxH);

    ctx.fillStyle = '#7A6C5D';
    ctx.font = `${Math.round(22 * s)}px ${font}`;
    ctx.fillText(metrics[i].k, bx + Math.round(20 * s), by + Math.round(18 * s));

    ctx.fillStyle = '#1E2A38';
    ctx.font = `700 ${Math.round(27 * s)}px ${font}`;
    ctx.fillText(metrics[i].v, bx + Math.round(20 * s), by + Math.round(56 * s), boxW - Math.round(36 * s));
  }

  curY += boxH * 2 + Math.round(48 * s);

  // Backstrap Loom Allowance Strip
  const allowText = zh
    ? `踞腰织机工艺损耗基准：织缩率 ${spec.crimpPct}%  ·  机头机尾绑扎损耗 ${spec.loomWasteCm} cm/根  ·  流苏预留 ${spec.fringeCm} cm×2`
    : `Backstrap Loom Allowances: Crimp ${spec.crimpPct}%  ·  Head/Tail Waste ${spec.loomWasteCm} cm/end  ·  Fringe ${spec.fringeCm} cm × 2`;
  ctx.fillStyle = '#EFE7D8';
  ctx.fillRect(mx, curY, contentW, Math.round(54 * s));
  ctx.fillStyle = '#5B4938';
  ctx.font = `600 ${Math.round(22 * s)}px ${font}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(allowText, mx + Math.round(20 * s), curY + Math.round(27 * s), contentW - Math.round(40 * s));

  // Section 2: Per-Colour Yarn Consumption Table
  curY += Math.round(82 * s);
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#1E2A38';
  ctx.font = `700 ${Math.round(30 * s)}px ${font}`;
  ctx.fillText(zh ? '二、分色用纱估算清单' : '2. Yarn Consumption by Colour', mx, curY);
  curY += Math.round(48 * s);

  // Table header
  const rowH = Math.round(62 * s);
  ctx.fillStyle = '#243447';
  ctx.fillRect(mx, curY, contentW, rowH);
  ctx.fillStyle = '#FCFBF8';
  ctx.font = `600 ${Math.round(23 * s)}px ${font}`;
  ctx.textBaseline = 'middle';
  const cSwatch = mx + Math.round(26 * s);
  const cRole = mx + Math.round(120 * s);
  const cHex = mx + Math.round(540 * s);
  const cMeters = mx + Math.round(980 * s);
  const cGrams = mx + Math.round(1380 * s);

  ctx.textAlign = 'left';
  ctx.fillText(zh ? '色标' : 'Yarn', cSwatch, curY + rowH / 2);
  ctx.fillText(zh ? '纱线用途' : 'Role', cRole, curY + rowH / 2);
  ctx.fillText(zh ? '色号' : 'Hex', cHex, curY + rowH / 2);
  ctx.textAlign = 'right';
  ctx.fillText(zh ? '估算长度 (米)' : 'Length (m)', cMeters, curY + rowH / 2);
  ctx.fillText(zh ? '估算重量 (克)' : 'Weight (g)', cGrams, curY + rowH / 2);
  curY += rowH;

  const maxRows = Math.min(11, spec.items.length);
  for (let i = 0; i < maxRows; i++) {
    const it = spec.items[i];
    ctx.fillStyle = (i & 1) === 0 ? '#FFFFFF' : '#F8F4EC';
    ctx.fillRect(mx, curY, contentW, rowH);
    ctx.strokeStyle = '#E6DEC9';
    ctx.lineWidth = Math.max(0.8, 1.2 * s);
    ctx.beginPath();
    ctx.moveTo(mx, curY + rowH);
    ctx.lineTo(mx + contentW, curY + rowH);
    ctx.stroke();

    // Swatch square
    const sw = Math.round(34 * s);
    ctx.fillStyle = it.hex;
    ctx.fillRect(cSwatch, curY + (rowH - sw) / 2, sw, sw);
    ctx.strokeStyle = '#6E665C';
    ctx.lineWidth = Math.max(1, 1.4 * s);
    ctx.strokeRect(cSwatch, curY + (rowH - sw) / 2, sw, sw);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1E2A38';
    ctx.font = `600 ${Math.round(24 * s)}px ${font}`;
    ctx.fillText(zh ? it.labelZh : it.labelEn, cRole, curY + rowH / 2);

    ctx.fillStyle = '#6A5B4B';
    ctx.font = `${Math.round(22 * s)}px monospace`;
    ctx.fillText(it.hex, cHex, curY + rowH / 2);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#1E2A38';
    ctx.font = `600 ${Math.round(25 * s)}px ${font}`;
    ctx.fillText(`${it.meters.toFixed(1)} m`, cMeters, curY + rowH / 2);
    ctx.fillText(`${it.grams.toFixed(1)} g`, cGrams, curY + rowH / 2);
    curY += rowH;
  }

  // Total summary row
  ctx.fillStyle = '#EFE6D5';
  ctx.fillRect(mx, curY, contentW, rowH);
  ctx.strokeStyle = '#B7473A';
  ctx.lineWidth = Math.max(1.2, 2 * s);
  ctx.beginPath();
  ctx.moveTo(mx, curY);
  ctx.lineTo(mx + contentW, curY);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#9C2F24';
  ctx.font = `700 ${Math.round(26 * s)}px ${font}`;
  ctx.fillText(zh ? `总计 (${spec.items.length} 色纱线)` : `Total (${spec.items.length} yarns)`, cRole, curY + rowH / 2);

  ctx.textAlign = 'right';
  ctx.fillText(`${spec.totalMeters.toFixed(1)} m`, cMeters, curY + rowH / 2);
  ctx.fillText(`${spec.totalGrams.toFixed(1)} g`, cGrams, curY + rowH / 2);

  // Footer colophon
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8B7D6B';
  ctx.font = `${Math.round(20 * s)}px ${font}`;
  ctx.fillText(
    zh
      ? '织锦小工坊 · 海南黎族传统纺染织绣技艺 · 本机离线计算（实际备纱建议另加 10% 冗余）'
      : 'Li Brocade Studio · Hainan Li Backstrap Loom · Computed 100% On-Device (+10% safety buffer recommended)',
    width / 2,
    height - Math.round(78 * s)
  );
  ctx.restore();
}

module.exports = {
  renderSpecSheet
};
