// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/exporters.js — Zero-dependency, pure-JS vector & industrial textile exporters:
//   - Vector PDF 1.4 (.pdf) — crisp infinite-zoom Pinzi/Square stitch chart with colour legend
//   - Flat-Colour CAD SVG (.svg) — AI/CorelDRAW-ready grouped colour blocks (no gradients)
//   - 1-bit Monochrome TIFF (.tif) — Jacquard separation / film bitmap (300 DPI)
//   - 24-bit Uncompressed BMP (.bmp) — Jacquard / CAD意匠图 pixel bitmap
//   - Tajima DST (.dst) — Standard industrial embroidery machine stitch file

const ATTRIBUTION_ASCII = 'Li Brocade Studio (Hasan T Abbas & Guiying Fu) - AGPL-3.0-or-later OR Commercial';

function clampByte(v) {
  return v < 0 ? 0 : (v > 255 ? 255 : (v | 0));
}

function rgbToHex(rgb) {
  const r = clampByte(Math.round(((rgb && rgb[0]) || 0) * 255)).toString(16).padStart(2, '0');
  const g = clampByte(Math.round(((rgb && rgb[1]) || 0) * 255)).toString(16).padStart(2, '0');
  const b = clampByte(Math.round(((rgb && rgb[2]) || 0) * 255)).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`.toUpperCase();
}

function rgbToBytes(rgb) {
  return [
    clampByte(Math.round(((rgb && rgb[0]) || 0) * 255)),
    clampByte(Math.round(((rgb && rgb[1]) || 0) * 255)),
    clampByte(Math.round(((rgb && rgb[2]) || 0) * 255))
  ];
}

function sanitizeAscii(str, fallback = 'Li Brocade') {
  const cleaned = String(str || fallback).replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || fallback;
}

function pdfEscape(str) {
  return sanitizeAscii(str, '').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function asciiToBytes(str) {
  const n = str.length;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = str.charCodeAt(i) & 0x7F;
  return out;
}

/**
 * Resolve the effective colour index of cell (c, r) on the woven panel.
 */
function cellColorIndex(panel, c, r) {
  const idx = c * panel.nr + r;
  const ci = panel.grid[idx];
  if (ci > 0 && !panel.isGround[ci]) return ci;
  if (panel.warpDyed && panel.warpDyed[idx] > 0) return panel.warpDyed[idx];
  return (panel.gground && panel.gground[idx]) || 1;
}

/**
 * 1. Native Vector PDF 1.4 (.pdf)
 * Draws exact Pinzi / Square vector bricks + hairline grid + colour swatch legend.
 * Infinitely sharp at any zoom level — never blurs even on tiny stitch cells.
 */
function generatePdf(woven, opts = {}) {
  const { panel, warpAspect } = woven;
  const { nc, nr, colours, isGround, lattice } = panel;
  const pinzi = lattice === 'pinzi';
  const aspect = warpAspect || 0.9;
  const showGrid = opts.showGrid !== false;
  const title = sanitizeAscii(opts.title || 'Li Brocade Vector Chart', 'Li Brocade Vector Chart');

  // Choose A4 portrait or landscape to maximize chart size
  const clothRatio = ((nc + (pinzi ? 0.5 : 0)) * aspect) / Math.max(1, nr);
  const landscape = clothRatio > 1.05;
  const pageW = landscape ? 841.89 : 595.28;
  const pageH = landscape ? 595.28 : 841.89;
  const margin = 36;
  const headerH = 38;
  const footerH = 44;

  const availW = pageW - margin * 2;
  const availH = pageH - margin * 2 - headerH - footerH;
  const gridCols = nc + (pinzi ? 0.5 : 0);
  const cellH = Math.min(availH / Math.max(1, nr), availW / Math.max(1, gridCols * aspect));
  const cellW = cellH * aspect;
  const drawW = gridCols * cellW;
  const drawH = nr * cellH;
  const ox = margin + (availW - drawW) * 0.5;
  const oy = margin + footerH + (availH - drawH) * 0.5;

  const f = (v) => v.toFixed(2);
  const cmds = [];

  // White page backdrop
  cmds.push('1 1 1 rg');
  cmds.push(`0 0 ${f(pageW)} ${f(pageH)} re f`);

  // Header text (Helvetica)
  const latticeTag = pinzi ? 'Pinzi (Staggered)' : 'Square (Grid)';
  cmds.push('0.09 0.11 0.15 rg');
  cmds.push('BT /F1 13 Tf');
  cmds.push(`${f(margin)} ${f(pageH - margin - 12)} Td (${pdfEscape(title)}) Tj ET`);
  cmds.push('0.35 0.38 0.44 rg');
  cmds.push('BT /F1 8.5 Tf');
  cmds.push(`${f(margin)} ${f(pageH - margin - 26)} Td (${pdfEscape(`${nc} x ${nr} cells | ${latticeTag} | Vector PDF 1.4`)}) Tj ET`);

  // Ground backdrop rectangle
  const g1 = colours[1] || [0.12, 0.25, 0.4];
  cmds.push(`${g1[0].toFixed(3)} ${g1[1].toFixed(3)} ${g1[2].toFixed(3)} rg`);
  cmds.push(`${f(ox)} ${f(oy)} ${f(drawW)} ${f(drawH)} re f`);

  // Bucket cells by colour index to keep PDF compact and clean for Illustrator / CorelDRAW
  const byColor = {};
  const patternFrames = [];
  const counts = {};
  const gapX = Math.max(0.22, cellW * 0.085);
  const gapY = Math.max(0.22, cellH * 0.085);
  const brickW = Math.max(0.4, cellW - gapX * 2);
  const brickH = Math.max(0.4, cellH - gapY * 2);
  for (let r = 0; r < nr; r++) {
    const off = pinzi ? 0.5 * (r & 1) : 0;
    const y = oy + r * cellH;
    for (let c = 0; c < nc; c++) {
      const ci = cellColorIndex(panel, c, r);
      counts[ci] = (counts[ci] || 0) + 1;
      if (ci === 1) continue;
      if (!byColor[ci]) byColor[ci] = [];
      const x = ox + (c + off) * cellW;
      if (!isGround[ci]) {
        // Dark brick trough behind every pattern stitch guarantees crisp H/V black separation
        patternFrames.push(`${f(x)} ${f(y)} ${f(cellW)} ${f(cellH)} re`);
        byColor[ci].push(`${f(x + gapX)} ${f(y + gapY)} ${f(brickW)} ${f(brickH)} re`);
      } else {
        byColor[ci].push(`${f(x)} ${f(y)} ${f(cellW)} ${f(cellH)} re`);
      }
    }
  }

  const colorKeys = Object.keys(byColor).map(Number).sort((a, b) => a - b);
  const groundKeys = colorKeys.filter((ci) => !!isGround[ci]);
  const patternKeys = colorKeys.filter((ci) => !isGround[ci]);

  // 1) Ground yarn channels (e.g. dark pane ground / warp stripes)
  for (let k = 0; k < groundKeys.length; k++) {
    const ci = groundKeys[k];
    const col = colours[ci] || [0.12, 0.25, 0.4];
    cmds.push(`${col[0].toFixed(3)} ${col[1].toFixed(3)} ${col[2].toFixed(3)} rg`);
    const rects = byColor[ci];
    const CHUNK = 120;
    for (let i = 0; i < rects.length; i += CHUNK) {
      cmds.push(rects.slice(i, i + CHUNK).join(' ') + ' f');
    }
  }

  // 2) Full-cloth cell grid (horizontal weft lines + vertical brick/warp cell dividers)
  if (showGrid) {
    const lw = Math.max(0.32, Math.min(0.75, cellH * 0.13));
    cmds.push(`0.03 0.05 0.08 RG ${lw.toFixed(2)} w`);
    const hLines = [];
    for (let r = 0; r <= nr; r++) {
      const y = oy + r * cellH;
      hLines.push(`${f(ox)} ${f(y)} m ${f(ox + drawW)} ${f(y)} l`);
    }
    cmds.push(hLines.join(' ') + ' S');
    const vLines = [];
    if (pinzi) {
      for (let r = 0; r < nr; r++) {
        const y0 = oy + r * cellH;
        const y1 = y0 + cellH;
        const startC = (r & 1) === 1 ? 0.5 : 1;
        for (let cx = startC; cx < nc + 0.49; cx += 1) {
          const x = ox + cx * cellW;
          if (x > ox + 0.01 && x < ox + drawW - 0.01) {
            vLines.push(`${f(x)} ${f(y0)} m ${f(x)} ${f(y1)} l`);
          }
        }
      }
    } else {
      for (let c = 1; c < nc; c++) {
        const x = ox + c * cellW;
        vLines.push(`${f(x)} ${f(oy)} m ${f(x)} ${f(oy + drawH)} l`);
      }
    }
    const VCHUNK = 180;
    for (let i = 0; i < vLines.length; i += VCHUNK) {
      cmds.push(vLines.slice(i, i + VCHUNK).join(' ') + ' S');
    }
  }

  // 3) Crisp dark mortar frame under pattern bricks
  if (patternFrames.length > 0) {
    cmds.push('0.03 0.05 0.08 rg');
    const FCHUNK = 120;
    for (let i = 0; i < patternFrames.length; i += FCHUNK) {
      cmds.push(patternFrames.slice(i, i + FCHUNK).join(' ') + ' f');
    }
  }

  // 4) Inset pattern yarn bricks on top of dark separators
  for (let k = 0; k < patternKeys.length; k++) {
    const ci = patternKeys[k];
    const col = colours[ci] || [0.8, 0.7, 0.4];
    cmds.push(`${col[0].toFixed(3)} ${col[1].toFixed(3)} ${col[2].toFixed(3)} rg`);
    const rects = byColor[ci];
    const CHUNK = 120;
    for (let i = 0; i < rects.length; i += CHUNK) {
      cmds.push(rects.slice(i, i + CHUNK).join(' ') + ' f');
    }
  }

  // 5) Outer frame
  if (showGrid) {
    cmds.push(`0.06 0.08 0.12 RG 0.95 w ${f(ox)} ${f(oy)} ${f(drawW)} ${f(drawH)} re S`);
  }

  // Colour Legend Swatches in footer
  const usedCols = Object.keys(counts).map(Number).sort((a, b) => a - b);
  let lx = margin;
  const ly = margin + 18;
  for (let i = 0; i < usedCols.length; i++) {
    const ci = usedCols[i];
    const col = colours[ci] || [0.5, 0.5, 0.5];
    const hex = rgbToHex(col);
    const role = isGround[ci] ? 'G' : 'P';
    if (lx + 92 > pageW - margin) break;
    cmds.push(`${col[0].toFixed(3)} ${col[1].toFixed(3)} ${col[2].toFixed(3)} rg`);
    cmds.push(`${f(lx)} ${f(ly)} 10 10 re f`);
    cmds.push(`0.2 0.2 0.2 RG 0.4 w ${f(lx)} ${f(ly)} 10 10 re S`);
    cmds.push('0.15 0.18 0.22 rg');
    cmds.push(`BT /F1 7.5 Tf ${f(lx + 14)} ${f(ly + 2)} Td (${pdfEscape(`${role}${ci} ${hex}`)}) Tj ET`);
    lx += 88;
  }

  // Attribution footer line
  cmds.push('0.45 0.48 0.54 rg');
  cmds.push(`BT /F1 7 Tf ${f(margin)} ${f(margin + 3)} Td (${pdfEscape(ATTRIBUTION_ASCII)}) Tj ET`);

  const stream = cmds.join('\n') + '\n';
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(pageW)} ${f(pageH)}] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`,
    `6 0 obj\n<< /Title (${pdfEscape(title)}) /Creator (${pdfEscape('Li Brocade Studio')}) /Author (${pdfEscape(ATTRIBUTION_ASCII)}) >>\nendobj\n`
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += objects[i];
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R >>\n`;
  pdf += `startxref\n${xrefStart}\n%%EOF\n`;

  return asciiToBytes(pdf).buffer;
}

/**
 * 2. Flat-Colour CAD Vector SVG (.svg)
 * Clean flat color blocks grouped by yarn channel (no gradients) — ready for
 * CorelDRAW / Adobe Illustrator color-block selection and high-precision printing.
 */
function generateVectorChartSvg(woven, title = 'Li Brocade Vector Chart', opts = {}) {
  const { panel, warpAspect } = woven;
  const { nc, nr, colours, isGround, lattice } = panel;
  const pinzi = lattice === 'pinzi';
  const aspect = warpAspect || 0.9;
  const Py = 12;
  const Px = +(Py * aspect).toFixed(2);
  const gridW = (nc + (pinzi ? 0.5 : 0)) * Px;
  const gridH = nr * Py;
  const pad = 10;
  const svgW = Math.ceil(gridW + pad * 2);
  const svgH = Math.ceil(gridH + pad * 2);
  const showGrid = opts.showGrid !== false;

  // Inset pattern bricks by ~8.5% on each side over a crisp dark brick bed so every
  // stitch cell (including adjacent bright yellow/white bricks) stays razor-sharp in
  // both horizontal and vertical directions at any zoom level.
  const gx = showGrid ? +(Px * 0.085).toFixed(2) : 0;
  const gy = showGrid ? +(Py * 0.085).toFixed(2) : 0;
  const bw = +(Px - gx * 2).toFixed(2);
  const bh = +(Py - gy * 2).toFixed(2);

  const byColor = {};
  const patternFrames = [];
  for (let r = 0; r < nr; r++) {
    const off = pinzi ? 0.5 * (r & 1) : 0;
    const y = (nr - 1 - r) * Py;
    for (let c = 0; c < nc; c++) {
      const ci = cellColorIndex(panel, c, r);
      if (ci === 1) continue;
      if (!byColor[ci]) byColor[ci] = [];
      const x = (c + off) * Px;
      if (showGrid && !isGround[ci]) {
        patternFrames.push(`M${x.toFixed(1)},${y.toFixed(1)}h${Px.toFixed(1)}v${Py}h${(-Px).toFixed(1)}Z`);
        byColor[ci].push(`M${(x + gx).toFixed(2)},${(y + gy).toFixed(2)}h${bw}v${bh}h${(-bw).toFixed(2)}Z`);
      } else {
        byColor[ci].push(`M${x.toFixed(1)},${y.toFixed(1)}h${Px.toFixed(1)}v${Py}h${(-Px).toFixed(1)}Z`);
      }
    }
  }

  const xmlEsc = (s) => String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const out = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}" shape-rendering="crispEdges">`,
    `  <title>${xmlEsc(title)}</title>`,
    `  <desc>${xmlEsc(ATTRIBUTION_ASCII)} (CAD flat-colour vector chart, no gradients)</desc>`,
    `  <g transform="translate(${pad},${pad})">`,
    `    <rect id="ground-base" x="0" y="0" width="${gridW.toFixed(1)}" height="${gridH.toFixed(1)}" fill="${rgbToHex(colours[1])}"/>`
  ];

  const keys = Object.keys(byColor).map(Number).sort((a, b) => a - b);
  const groundKeys = keys.filter((ci) => !!isGround[ci]);
  const patternKeys = keys.filter((ci) => !isGround[ci]);

  // 1) Ground yarn channels first so grid lines stay visible across the entire cloth
  for (let i = 0; i < groundKeys.length; i++) {
    const ci = groundKeys[i];
    const hex = rgbToHex(colours[ci]);
    out.push(`    <g id="yarn-${ci}" data-color="${hex}" fill="${hex}">`);
    out.push(`      <path d="${byColor[ci].join('')}"/>`);
    out.push('    </g>');
  }

  // 2) Full-cloth horizontal + vertical cell grid lines
  if (showGrid) {
    const hPath = [];
    for (let r = 0; r <= nr; r++) {
      hPath.push(`M0,${(r * Py).toFixed(1)}H${gridW.toFixed(1)}`);
    }
    const vPath = [];
    if (pinzi) {
      for (let r = 0; r < nr; r++) {
        const yTop = (nr - 1 - r) * Py;
        const startC = (r & 1) === 1 ? 0.5 : 1;
        for (let cx = startC; cx < nc + 0.49; cx += 1) {
          const x = cx * Px;
          if (x > 0.05 && x < gridW - 0.05) {
            vPath.push(`M${x.toFixed(1)},${yTop.toFixed(1)}v${Py}`);
          }
        }
      }
    } else {
      for (let c = 1; c < nc; c++) {
        const x = c * Px;
        vPath.push(`M${x.toFixed(1)},0V${gridH.toFixed(1)}`);
      }
    }
    out.push('    <g id="grid-lines" fill="none">');
    out.push(`      <path id="weft-grid" d="${hPath.join('')}" stroke="#070B12" stroke-opacity="0.58" stroke-width="1.0"/>`);
    out.push(`      <path id="warp-grid" d="${vPath.join('')}" stroke="#070B12" stroke-opacity="0.58" stroke-width="1.0"/>`);
    out.push('    </g>');
    if (patternFrames.length > 0) {
      out.push(`    <g id="pattern-brick-separators" fill="#070B12">`);
      out.push(`      <path d="${patternFrames.join('')}"/>`);
      out.push('    </g>');
    }
  }

  // 3) Inset pattern yarn bricks on top of dark brick separators
  for (let i = 0; i < patternKeys.length; i++) {
    const ci = patternKeys[i];
    const hex = rgbToHex(colours[ci]);
    out.push(`    <g id="yarn-${ci}" data-color="${hex}" fill="${hex}">`);
    out.push(`      <path d="${byColor[ci].join('')}"/>`);
    out.push('    </g>');
  }

  if (showGrid) {
    out.push(`    <rect id="outer-frame" x="0" y="0" width="${gridW.toFixed(1)}" height="${gridH.toFixed(1)}" stroke="#070B12" stroke-opacity="0.85" stroke-width="1.4" fill="none"/>`);
  }

  out.push('  </g>', '</svg>');
  return out.join('\n') + '\n';
}

/**
 * 3. Uncompressed 24-bit Windows BMP (.bmp)
 * Exact 1 pixel = 1 stitch cell意匠图 (or upscaled integer factor) for Jacquard / CAD software.
 * Bottom-up BGR DIB with 4-byte row alignment.
 */
function generateBmp(woven, opts = {}) {
  const { panel } = woven;
  const { nc, nr, colours } = panel;
  const scale = Math.max(1, Math.min(8, (opts.scale | 0) || 1));
  const width = nc * scale;
  const height = nr * scale;
  const rowBytes = width * 3;
  const stride = (rowBytes + 3) & ~3;
  const pixelDataSize = stride * height;
  const fileSize = 54 + pixelDataSize;

  const buf = new ArrayBuffer(fileSize);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // BITMAPFILEHEADER (14 bytes)
  bytes[0] = 0x42; // 'B'
  bytes[1] = 0x4D; // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint32(6, 0, true);
  view.setUint32(10, 54, true);

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, 40, true);          // biSize
  view.setInt32(18, width, true);        // biWidth
  view.setInt32(22, height, true);       // biHeight (positive = bottom-up, row 0 at bottom)
  view.setUint16(26, 1, true);           // biPlanes
  view.setUint16(28, 24, true);          // biBitCount
  view.setUint32(30, 0, true);           // biCompression (BI_RGB)
  view.setUint32(34, pixelDataSize, true);
  view.setInt32(38, 11811, true);        // 300 DPI (~11811 px/m)
  view.setInt32(42, 11811, true);
  view.setUint32(46, 0, true);
  view.setUint32(50, 0, true);

  const palBytes = colours.map((c) => rgbToBytes(c));
  for (let r = 0; r < nr; r++) {
    for (let sy = 0; sy < scale; sy++) {
      const dstRow = r * scale + sy;
      const rowOffset = 54 + dstRow * stride;
      for (let c = 0; c < nc; c++) {
        const ci = cellColorIndex(panel, c, r);
        const rgb = palBytes[ci] || palBytes[1] || [0, 0, 0];
        for (let sx = 0; sx < scale; sx++) {
          const p = rowOffset + (c * scale + sx) * 3;
          bytes[p] = rgb[2];     // B
          bytes[p + 1] = rgb[1]; // G
          bytes[p + 2] = rgb[0]; // R
        }
      }
    }
  }
  return buf;
}

/**
 * 4. Standard 1-bit Monochrome TIFF 6.0 (.tif)
 * PhotometricInterpretation = 0 (WhiteIsZero): bit 1 = pattern float (black), bit 0 = ground (white).
 * 300 DPI, Little-Endian ('II' 42), MSB-first packed bitplane for Jacquard separation/punching.
 */
function generateTiff1Bit(woven, opts = {}) {
  const { panel } = woven;
  const { nc, nr, grid, isGround } = panel;
  const invert = !!opts.invert;
  const rowBytes = Math.ceil(nc / 8);
  const stripByteCount = rowBytes * nr;

  // Layout:
  //   0..7       : TIFF Header (8 bytes)
  //   8..159     : IFD (2 + 12*12 + 4 = 150 bytes) -> ends at 158, pad to 160
  //   160..175   : XResolution (8) + YResolution (8) RATIONALs
  //   176..end   : 1-bit packed image strip
  const NUM_TAGS = 12;
  const ifdOffset = 8;
  const xResOffset = 160;
  const yResOffset = 168;
  const stripOffset = 176;
  const totalSize = stripOffset + stripByteCount;

  const buf = new ArrayBuffer(totalSize);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // Header: Little-endian 'II', magic 42, first IFD at offset 8
  bytes[0] = 0x49; // 'I'
  bytes[1] = 0x49; // 'I'
  view.setUint16(2, 42, true);
  view.setUint32(4, ifdOffset, true);

  let pos = ifdOffset;
  view.setUint16(pos, NUM_TAGS, true);
  pos += 2;

  const writeTag = (tag, type, count, value) => {
    view.setUint16(pos, tag, true);
    view.setUint16(pos + 2, type, true);
    view.setUint32(pos + 4, count, true);
    if (type === 3 && count === 1) {
      view.setUint16(pos + 8, value, true);
      view.setUint16(pos + 10, 0, true);
    } else {
      view.setUint32(pos + 8, value, true);
    }
    pos += 12;
  };

  // Tags MUST be in ascending numeric order per TIFF 6.0 spec
  writeTag(256, 4, 1, nc);             // ImageWidth (LONG)
  writeTag(257, 4, 1, nr);             // ImageLength (LONG)
  writeTag(258, 3, 1, 1);              // BitsPerSample = 1 (SHORT)
  writeTag(259, 3, 1, 1);              // Compression = 1 (None)
  writeTag(262, 3, 1, invert ? 1 : 0); // PhotometricInterpretation (0=WhiteIsZero)
  writeTag(273, 4, 1, stripOffset);    // StripOffsets
  writeTag(277, 3, 1, 1);              // SamplesPerPixel = 1
  writeTag(278, 4, 1, nr);             // RowsPerStrip = nr
  writeTag(279, 4, 1, stripByteCount); // StripByteCounts
  writeTag(282, 5, 1, xResOffset);     // XResolution (RATIONAL)
  writeTag(283, 5, 1, yResOffset);     // YResolution (RATIONAL)
  writeTag(296, 3, 1, 2);              // ResolutionUnit = 2 (inch)

  // Next IFD offset = 0
  view.setUint32(pos, 0, true);

  // RATIONALs: 300 / 1 DPI
  view.setUint32(xResOffset, 300, true);
  view.setUint32(xResOffset + 4, 1, true);
  view.setUint32(yResOffset, 300, true);
  view.setUint32(yResOffset + 4, 1, true);

  // Pack 1-bit pixels top-to-bottom (r = nr - 1 down to 0 so image is right-side up)
  for (let y = 0; y < nr; y++) {
    const r = nr - 1 - y;
    const rowStart = stripOffset + y * rowBytes;
    for (let c = 0; c < nc; c++) {
      const ci = grid[c * nr + r];
      const isPattern = ci > 0 && !isGround[ci];
      if (isPattern) {
        bytes[rowStart + (c >> 3)] |= (0x80 >> (c & 7));
      }
    }
  }
  return buf;
}

/**
 * Balanced-ternary encoder for a single Tajima DST stitch step (dx, dy in [-121..121]).
 * flag: 'stitch' (0x03) | 'jump' (0x83) | 'color' (0xC3) | 'end' (0xF3)
 */
function encodeDstRecord(dx, dy, flag = 'stitch') {
  let b0 = 0;
  let b1 = 0;
  let b2 = 0x03;
  if (flag === 'jump') b2 = 0x83;
  else if (flag === 'color') return [0x00, 0x00, 0xC3];
  else if (flag === 'end') return [0x00, 0x00, 0xF3];

  let x = Math.max(-121, Math.min(121, Math.round(dx)));
  let y = Math.max(-121, Math.min(121, Math.round(dy)));

  if (x >= 41)  { b2 |= 0x04; x -= 81; }
  if (x <= -41) { b2 |= 0x08; x += 81; }
  if (x >= 14)  { b1 |= 0x04; x -= 27; }
  if (x <= -14) { b1 |= 0x08; x += 27; }
  if (x >= 5)   { b0 |= 0x04; x -= 9; }
  if (x <= -5)  { b0 |= 0x08; x += 9; }
  if (x >= 2)   { b1 |= 0x01; x -= 3; }
  if (x <= -2)  { b1 |= 0x02; x += 3; }
  if (x >= 1)   { b0 |= 0x01; x -= 1; }
  if (x <= -1)  { b0 |= 0x02; x += 1; }

  if (y >= 41)  { b2 |= 0x20; y -= 81; }
  if (y <= -41) { b2 |= 0x10; y += 81; }
  if (y >= 14)  { b1 |= 0x20; y -= 27; }
  if (y <= -14) { b1 |= 0x10; y += 27; }
  if (y >= 5)   { b0 |= 0x20; y -= 9; }
  if (y <= -5)  { b0 |= 0x10; y += 9; }
  if (y >= 2)   { b1 |= 0x80; y -= 3; }
  if (y <= -2)  { b1 |= 0x40; y += 3; }
  if (y >= 1)   { b0 |= 0x80; y -= 1; }
  if (y <= -1)  { b0 |= 0x40; y += 1; }

  return [b0, b1, b2];
}

/**
 * Decode a 3-byte Tajima DST record back to (dx, dy, flag) — useful for verification.
 */
function decodeDstRecord(b0, b1, b2) {
  let dx = 0;
  let dy = 0;
  if (b0 & 0x01) dx += 1;
  if (b0 & 0x02) dx -= 1;
  if (b0 & 0x04) dx += 9;
  if (b0 & 0x08) dx -= 9;
  if (b1 & 0x01) dx += 3;
  if (b1 & 0x02) dx -= 3;
  if (b1 & 0x04) dx += 27;
  if (b1 & 0x08) dx -= 27;
  if (b2 & 0x04) dx += 81;
  if (b2 & 0x08) dx -= 81;

  if (b0 & 0x80) dy += 1;
  if (b0 & 0x40) dy -= 1;
  if (b0 & 0x20) dy += 9;
  if (b0 & 0x10) dy -= 9;
  if (b1 & 0x80) dy += 3;
  if (b1 & 0x40) dy -= 3;
  if (b1 & 0x20) dy += 27;
  if (b1 & 0x10) dy -= 27;
  if (b2 & 0x20) dy += 81;
  if (b2 & 0x10) dy -= 81;

  let flag = 'stitch';
  if (b2 === 0xF3) flag = 'end';
  else if ((b2 & 0xC3) === 0xC3) flag = 'color';
  else if (b2 & 0x80) flag = 'jump';
  return { dx, dy, flag };
}

/**
 * 5. Standard Tajima Embroidery File (.dst)
 * 512-byte ASCII header + colour-grouped serpentine satin/running stitch records.
 * Default pitch: 15 units = 1.5 mm per stitch cell (typical Li brocade density).
 */
function generateDst(woven, title = 'LIBROCADE', opts = {}) {
  const { panel, runs } = woven;
  const { nc, nr, lattice } = panel;
  const pinzi = lattice === 'pinzi';
  const stepX = Math.max(5, Math.min(40, Math.round(opts.stepUnits || 15))); // 0.1 mm units
  const stepY = stepX;

  // Group pattern runs by colour index
  const runsByColor = {};
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    if (!runsByColor[run.ci]) runsByColor[run.ci] = [];
    runsByColor[run.ci].push(run);
  }
  const colorIds = Object.keys(runsByColor).map(Number).sort((a, b) => a - b);

  // Center coordinates around (0, 0) in 0.1 mm units
  const halfW = (nc * stepX) * 0.5;
  const halfH = (nr * stepY) * 0.5;
  const toX = (c, r) => Math.round((c + (pinzi ? 0.5 * (r & 1) : 0)) * stepX - halfW);
  const toY = (r) => Math.round(r * stepY - halfH);

  const records = [];
  let curX = 0;
  let curY = 0;
  let minX = 0, maxX = 0, minY = 0, maxY = 0;

  const moveTo = (tx, ty, isJump) => {
    let remX = tx - curX;
    let remY = ty - curY;
    if (remX === 0 && remY === 0 && isJump) return;
    while (Math.abs(remX) > 121 || Math.abs(remY) > 121) {
      const sx = Math.max(-121, Math.min(121, remX));
      const sy = Math.max(-121, Math.min(121, remY));
      records.push(encodeDstRecord(sx, sy, 'jump'));
      curX += sx;
      curY += sy;
      remX -= sx;
      remY -= sy;
      if (curX < minX) minX = curX;
      if (curX > maxX) maxX = curX;
      if (curY < minY) minY = curY;
      if (curY > maxY) maxY = curY;
    }
    records.push(encodeDstRecord(remX, remY, isJump ? 'jump' : 'stitch'));
    curX += remX;
    curY += remY;
    if (curX < minX) minX = curX;
    if (curX > maxX) maxX = curX;
    if (curY < minY) minY = curY;
    if (curY > maxY) maxY = curY;
  };

  let colorChanges = 0;
  for (let ciIdx = 0; ciIdx < colorIds.length; ciIdx++) {
    if (ciIdx > 0) {
      records.push(encodeDstRecord(0, 0, 'color'));
      colorChanges++;
    }
    const list = runsByColor[colorIds[ciIdx]].slice().sort((a, b) => (a.r - b.r) || (a.a - b.a));
    for (let i = 0; i < list.length; i++) {
      const run = list[i];
      const forward = (run.r & 1) === 0;
      const startC = forward ? run.a : run.b + 1;
      const endC = forward ? run.b + 1 : run.a;
      const sx = toX(startC, run.r);
      const sy = toY(run.r);
      const ex = toX(endC, run.r);

      // Jump to start of run if far from current needle position
      const dist = Math.hypot(sx - curX, sy - curY);
      if (dist > stepX * 2.5) {
        moveTo(sx, sy, true);
        moveTo(sx, sy, false); // lock stitch
      } else {
        moveTo(sx, sy, false);
      }

      // Stitch along the float (break long floats at intermediate stitch points)
      const cols = Math.max(1, run.b - run.a + 1);
      const segs = Math.max(1, Math.ceil((cols * stepX) / 35)); // <= 3.5 mm max embroidery stitch
      for (let s = 1; s <= segs; s++) {
        const px = Math.round(sx + ((ex - sx) * s) / segs);
        moveTo(px, sy, false);
      }
    }
  }

  // End-of-file record
  records.push(encodeDstRecord(0, 0, 'end'));

  // Build 512-byte Tajima header
  const label = sanitizeAscii(title, 'LIBROCADE').slice(0, 16).padEnd(16, ' ');
  const padNum = (v, n) => String(Math.max(0, Math.round(v))).slice(0, n).padStart(n, ' ');
  const headerLines = [
    `LA:${label}`,
    `ST:${padNum(records.length, 7)}`,
    `CO:${padNum(colorChanges, 3)}`,
    `+X:${padNum(Math.max(0, maxX), 5)}`,
    `-X:${padNum(Math.max(0, -minX), 5)}`,
    `+Y:${padNum(Math.max(0, maxY), 5)}`,
    `-Y:${padNum(Math.max(0, -minY), 5)}`,
    'AX:+    0',
    'AY:+    0',
    'MX:+    0',
    'MY:+    0',
    'PD:******'
  ].join('\r') + '\r\x1A';

  const buf = new ArrayBuffer(512 + records.length * 3);
  const bytes = new Uint8Array(buf);
  bytes.fill(0x20, 0, 512);
  for (let i = 0; i < headerLines.length && i < 512; i++) {
    bytes[i] = headerLines.charCodeAt(i) & 0x7F;
  }
  let offset = 512;
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    bytes[offset++] = rec[0];
    bytes[offset++] = rec[1];
    bytes[offset++] = rec[2];
  }
  return buf;
}

/**
 * Shared canonical embroidery stitch plan (0.1 mm units, grouped by colour channel).
 * Used by EXP, PES, JEF, and VP3 so every machine format shares identical stitch geometry.
 */
function buildEmbroideryPlan(woven, opts = {}) {
  const { panel, runs } = woven;
  const { nc, nr, lattice, colours } = panel;
  const pinzi = lattice === 'pinzi';
  const stepX = Math.max(5, Math.min(40, Math.round(opts.stepUnits || 15)));
  const stepY = stepX;

  const runsByColor = {};
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    if (!runsByColor[run.ci]) runsByColor[run.ci] = [];
    runsByColor[run.ci].push(run);
  }
  const colorIds = Object.keys(runsByColor).map(Number).sort((a, b) => a - b);
  const colorRgbs = colorIds.map((ci) => rgbToBytes(colours[ci] || [0.8, 0.7, 0.4]));

  const halfW = (nc * stepX) * 0.5;
  const halfH = (nr * stepY) * 0.5;
  const toX = (c, r) => Math.round((c + (pinzi ? 0.5 * (r & 1) : 0)) * stepX - halfW);
  const toY = (r) => Math.round(r * stepY - halfH);

  const blocks = [];
  let minX = 0, maxX = 0, minY = 0, maxY = 0;
  let curX = 0, curY = 0;

  for (let ciIdx = 0; ciIdx < colorIds.length; ciIdx++) {
    const ops = [];
    const list = runsByColor[colorIds[ciIdx]].slice().sort((a, b) => (a.r - b.r) || (a.a - b.a));
    for (let i = 0; i < list.length; i++) {
      const run = list[i];
      const forward = (run.r & 1) === 0;
      const startC = forward ? run.a : run.b + 1;
      const endC = forward ? run.b + 1 : run.a;
      const sx = toX(startC, run.r);
      const sy = toY(run.r);
      const ex = toX(endC, run.r);

      const pushStep = (tx, ty, jump) => {
        ops.push({ x: tx, y: ty, dx: tx - curX, dy: ty - curY, jump });
        curX = tx;
        curY = ty;
        if (curX < minX) minX = curX;
        if (curX > maxX) maxX = curX;
        if (curY < minY) minY = curY;
        if (curY > maxY) maxY = curY;
      };

      const dist = Math.hypot(sx - curX, sy - curY);
      if (dist > stepX * 2.5) {
        pushStep(sx, sy, true);
        pushStep(sx, sy, false);
      } else {
        pushStep(sx, sy, false);
      }

      const cols = Math.max(1, run.b - run.a + 1);
      const segs = Math.max(1, Math.ceil((cols * stepX) / 35));
      for (let s = 1; s <= segs; s++) {
        const px = Math.round(sx + ((ex - sx) * s) / segs);
        pushStep(px, sy, false);
      }
    }
    blocks.push({ colorIndex: colorIds[ciIdx], rgb: colorRgbs[ciIdx], ops });
  }

  return { blocks, colorRgbs, minX, maxX, minY, maxY };
}

function nearestPaletteIndex(rgb, palette) {
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const p = palette[i];
    const dr = rgb[0] - p[0], dg = rgb[1] - p[1], db = rgb[2] - p[2];
    const d = dr * dr + dg * dg + db * db;
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return best;
}

// Representative Brother PEC palette (index 1..15, 1-based in PEC)
const PEC_PALETTE = [
  [26, 10, 148], [15, 117, 255], [0, 147, 76], [186, 189, 254], [236, 0, 0],
  [228, 153, 90], [204, 72, 171], [253, 196, 250], [221, 132, 50], [154, 147, 236],
  [207, 104, 41], [64, 134, 26], [219, 23, 151], [237, 23, 31], [0, 0, 0],
  [255, 255, 255], [240, 240, 50], [176, 128, 72], [20, 62, 110], [240, 226, 196]
];

// Representative Janome JEF thread colours (id, r, g, b)
const JEF_PALETTE = [
  [1, 0, 0, 0], [2, 255, 255, 255], [3, 240, 226, 196], [10, 212, 68, 56],
  [12, 26, 58, 108], [14, 227, 169, 60], [16, 46, 125, 82], [22, 168, 92, 48],
  [28, 88, 182, 214], [34, 154, 62, 116]
];

/**
 * 6. Melco / Bernina EXP Embroidery Format (.exp)
 */
function generateExp(woven, opts = {}) {
  const plan = buildEmbroideryPlan(woven, opts);
  const out = [];
  const emitMove = (dx, dy, jump) => {
    let rx = dx, ry = dy;
    while (Math.abs(rx) > 127 || Math.abs(ry) > 127) {
      const sx = Math.max(-127, Math.min(127, rx));
      const sy = Math.max(-127, Math.min(127, ry));
      out.push(0x80, 0x04, sx & 0xFF, sy & 0xFF);
      rx -= sx;
      ry -= sy;
    }
    if (jump) {
      out.push(0x80, 0x04, rx & 0xFF, ry & 0xFF);
    } else {
      out.push(rx & 0xFF, ry & 0xFF);
    }
  };

  for (let b = 0; b < plan.blocks.length; b++) {
    if (b > 0) out.push(0x80, 0x01, 0x00, 0x00); // Color change
    const ops = plan.blocks[b].ops;
    for (let i = 0; i < ops.length; i++) {
      emitMove(ops[i].dx, ops[i].dy, ops[i].jump);
    }
  }
  out.push(0x80, 0x10); // End of design
  return new Uint8Array(out).buffer;
}

/**
 * 7. Brother PES (#PES0001 + embedded PEC stitch section) Embroidery Format (.pes)
 */
function generatePes(woven, title = 'LIBROCADE', opts = {}) {
  const plan = buildEmbroideryPlan(woven, opts);
  const numColors = Math.max(1, plan.blocks.length);

  // Encode PEC stitch stream (Y inverted in PEC: dyPec = -dy)
  const stitches = [];
  const encodePecVal = (val, isJump) => {
    if (!isJump && val >= -63 && val <= 63) {
      stitches.push(val & 0x7F);
    } else {
      const clamped = Math.max(-2047, Math.min(2047, val));
      const v12 = clamped & 0x0FFF;
      const hi = (isJump ? 0x90 : 0x80) | ((v12 >> 8) & 0x0F);
      stitches.push(hi, v12 & 0xFF);
    }
  };

  let colorToggle = 0;
  for (let b = 0; b < plan.blocks.length; b++) {
    if (b > 0) {
      stitches.push(0xFE, 0xB0, colorToggle ? 0x01 : 0x02);
      colorToggle ^= 1;
    }
    const ops = plan.blocks[b].ops;
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i];
      let rx = op.dx, ry = -op.dy;
      while (Math.abs(rx) > 2047 || Math.abs(ry) > 2047) {
        const sx = Math.max(-2047, Math.min(2047, rx));
        const sy = Math.max(-2047, Math.min(2047, ry));
        encodePecVal(sx, true);
        encodePecVal(sy, true);
        rx -= sx;
        ry -= sy;
      }
      encodePecVal(rx, op.jump);
      encodePecVal(ry, op.jump);
    }
  }
  stitches.push(0xFF); // PEC end marker

  // Minimal valid #PES0001 header (46 bytes) pointing to PEC at offset 46
  const pesHeaderLen = 46;
  const pecHeaderLen = 512;
  const pecGraphicHeaderLen = 20;
  const thumbLen = 228 * (numColors + 1); // 48x38 1-bit thumbnail per block (6*38 = 228B)
  const totalSize = pesHeaderLen + pecHeaderLen + pecGraphicHeaderLen + stitches.length + thumbLen;

  const buf = new ArrayBuffer(totalSize);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // #PES0001 header
  const sig = '#PES0001';
  for (let i = 0; i < 8; i++) bytes[i] = sig.charCodeAt(i);
  view.setUint32(8, pesHeaderLen, true); // PEC section offset
  view.setUint16(12, 1, true);           // Hoop 100x100
  view.setUint16(14, 1, true);           // Use existing design area

  // 512-byte PEC header
  bytes.fill(0x20, pesHeaderLen, pesHeaderLen + pecHeaderLen);
  const label = `LA:${sanitizeAscii(title, 'LIBROCADE').slice(0, 16).padEnd(16, ' ')}\r`;
  for (let i = 0; i < label.length; i++) bytes[pesHeaderLen + i] = label.charCodeAt(i);
  bytes[pesHeaderLen + 48] = Math.max(0, numColors - 1);
  for (let i = 0; i < numColors && i < 463; i++) {
    const idx = nearestPaletteIndex(plan.blocks[i].rgb, PEC_PALETTE) + 1;
    bytes[pesHeaderLen + 49 + i] = idx;
  }

  // 20-byte PEC graphic header
  const gh = pesHeaderLen + pecHeaderLen;
  bytes[gh] = 0x00;
  bytes[gh + 1] = 0x00;
  const stitchBlockSize = stitches.length + 18;
  bytes[gh + 2] = stitchBlockSize & 0xFF;
  bytes[gh + 3] = (stitchBlockSize >> 8) & 0xFF;
  bytes[gh + 4] = (stitchBlockSize >> 16) & 0xFF;
  bytes[gh + 5] = 0x31;
  bytes[gh + 6] = 0xFF;
  bytes[gh + 7] = 0xF0;
  const designW = Math.max(1, Math.min(65535, Math.round(plan.maxX - plan.minX)));
  const designH = Math.max(1, Math.min(65535, Math.round(plan.maxY - plan.minY)));
  view.setUint16(gh + 8, designW, true);
  view.setUint16(gh + 10, designH, true);
  view.setUint16(gh + 12, 0x01E0, true);
  view.setUint16(gh + 14, 0x01B0, true);
  view.setUint16(gh + 16, 0x9000 | ((0x0F00 & (designW >> 1)) >> 8), true);
  view.setUint16(gh + 18, 0x9000 | ((0x0F00 & (designH >> 1)) >> 8), true);

  // Copy PEC stitch records
  const stOffset = gh + pecGraphicHeaderLen;
  for (let i = 0; i < stitches.length; i++) bytes[stOffset + i] = stitches[i];
  return buf;
}

/**
 * 8. Janome JEF Embroidery Format (.jef)
 */
function generateJef(woven, opts = {}) {
  const plan = buildEmbroideryPlan(woven, opts);
  const numColors = Math.max(1, plan.blocks.length);

  // Encode JEF 2-byte stitch commands
  const st = [];
  let pointCount = 0;
  const emitJef = (dx, dy, jump) => {
    let rx = dx, ry = dy;
    while (Math.abs(rx) > 127 || Math.abs(ry) > 127) {
      const sx = Math.max(-127, Math.min(127, rx));
      const sy = Math.max(-127, Math.min(127, ry));
      st.push(0x80, 0x02, sx & 0xFF, sy & 0xFF);
      pointCount += 2;
      rx -= sx;
      ry -= sy;
    }
    if (jump) {
      st.push(0x80, 0x02, rx & 0xFF, ry & 0xFF);
      pointCount += 2;
    } else {
      st.push(rx & 0xFF, ry & 0xFF);
      pointCount += 1;
    }
  };

  for (let b = 0; b < plan.blocks.length; b++) {
    if (b > 0) {
      st.push(0x80, 0x01); // Color change
      pointCount += 1;
    }
    const ops = plan.blocks[b].ops;
    for (let i = 0; i < ops.length; i++) {
      emitJef(ops[i].dx, ops[i].dy, ops[i].jump);
    }
  }
  st.push(0x80, 0x10); // End
  pointCount += 1;

  const stitchOffset = 116 + numColors * 8;
  const buf = new ArrayBuffer(stitchOffset + st.length);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  view.setUint32(0, stitchOffset, true);
  view.setUint32(4, 0x0A, true); // Flags
  const dateStr = '20261208120000';
  for (let i = 0; i < 14; i++) bytes[8 + i] = dateStr.charCodeAt(i);
  bytes[22] = 0x00;
  bytes[23] = 0x00;
  view.setUint32(24, numColors, true);
  view.setUint32(28, pointCount, true);

  const wMm = (plan.maxX - plan.minX) / 10;
  const hMm = (plan.maxY - plan.minY) / 10;
  const hoop = (wMm <= 110 && hMm <= 110) ? 0 : ((wMm <= 140 && hMm <= 200) ? 2 : 4);
  view.setUint32(32, hoop, true);

  const extL = Math.max(0, Math.round(-plan.minX));
  const extT = Math.max(0, Math.round(plan.maxY));
  const extR = Math.max(0, Math.round(plan.maxX));
  const extB = Math.max(0, Math.round(-plan.minY));
  // Design extents & 4 hoop-margin quads
  for (let q = 0; q < 5; q++) {
    const base = 36 + q * 16;
    view.setInt32(base, extL, true);
    view.setInt32(base + 4, extT, true);
    view.setInt32(base + 8, extR, true);
    view.setInt32(base + 12, extB, true);
  }

  // Thread colour table + thread type table (0x0D)
  const jefRgbList = JEF_PALETTE.map((p) => [p[1], p[2], p[3]]);
  for (let i = 0; i < numColors; i++) {
    const rgb = plan.blocks[i] ? plan.blocks[i].rgb : [0, 0, 0];
    const palIdx = nearestPaletteIndex(rgb, jefRgbList);
    view.setInt32(116 + i * 4, JEF_PALETTE[palIdx][0], true);
    view.setInt32(116 + numColors * 4 + i * 4, 0x0D, true);
  }

  for (let i = 0; i < st.length; i++) bytes[stitchOffset + i] = st[i];
  return buf;
}

/**
 * 9. Pfaff / Husqvarna Viking VP3 Embroidery Format (.vp3)
 */
function generateVp3(woven, title = 'LiBrocade', opts = {}) {
  const plan = buildEmbroideryPlan(woven, opts);
  const chunks = [];
  const pushBytes = (arr) => chunks.push(new Uint8Array(arr));
  const pushU16BE = (v) => pushBytes([(v >> 8) & 0xFF, v & 0xFF]);
  const pushI32BE = (v) => pushBytes([(v >> 24) & 0xFF, (v >> 16) & 0xFF, (v >> 8) & 0xFF, v & 0xFF]);
  const pushUtf16BE = (str) => {
    const s = sanitizeAscii(str, 'LiBrocade');
    pushU16BE(s.length * 2);
    const b = [];
    for (let i = 0; i < s.length; i++) { b.push(0x00, s.charCodeAt(i) & 0x7F); }
    pushBytes(b);
  };
  const pushUtf8Len = (str) => {
    const s = sanitizeAscii(str, '');
    pushU16BE(s.length);
    const b = [];
    for (let i = 0; i < s.length; i++) b.push(s.charCodeAt(i) & 0x7F);
    pushBytes(b);
  };

  // %vsm% magic + software tag
  pushBytes([0x25, 0x76, 0x73, 0x6D, 0x25, 0x00]); // "%vsm%\0"
  pushUtf16BE('Li Brocade Studio');
  pushBytes([0x00, 0x02, 0x00]); // Design tag

  // Build colour-block payloads
  const colorBlocksBytes = [];
  for (let b = 0; b < plan.blocks.length; b++) {
    const blk = plan.blocks[b];
    const st = [];
    for (let i = 0; i < blk.ops.length; i++) {
      const op = blk.ops[i];
      const dx = op.dx, dy = -op.dy;
      if (op.jump || Math.abs(dx) > 127 || Math.abs(dy) > 127) {
        st.push(0x80, 0x01, (dx >> 8) & 0xFF, dx & 0xFF, (dy >> 8) & 0xFF, dy & 0xFF);
      } else {
        st.push(dx & 0xFF, dy & 0xFF);
      }
    }
    st.push(0x80, 0x03); // End of colour block

    const blkParts = [];
    const bp = (arr) => blkParts.push(new Uint8Array(arr));
    bp([0x00, 0x05, 0x00]);
    const colorName = `Yarn ${b + 1}`;
    bp([0x01, 0x00, blk.rgb[0], blk.rgb[1], blk.rgb[2], 0x00, 0x00, 0x05]);
    bp([(colorName.length >> 8) & 0xFF, colorName.length & 0xFF]);
    bp(Array.from(colorName).map((ch) => ch.charCodeAt(0)));
    bp([0x00, 0x01, 0x00]); // Stitch block marker
    bp([(st.length >> 24) & 0xFF, (st.length >> 16) & 0xFF, (st.length >> 8) & 0xFF, st.length & 0xFF]);
    bp(st);

    let blkLen = 0;
    for (const p of blkParts) blkLen += p.length;
    const merged = new Uint8Array(blkLen);
    let o = 0;
    for (const p of blkParts) { merged.set(p, o); o += p.length; }
    colorBlocksBytes.push(merged);
  }

  let bodyLen = 0;
  for (const cb of colorBlocksBytes) bodyLen += cb.length;

  // Design bounds in 0.001 mm (100 * 0.1 mm units)
  pushI32BE(bodyLen + 36);
  pushUtf16BE(title);
  pushI32BE(Math.round(plan.maxX * 100));
  pushI32BE(Math.round(plan.minX * 100));
  pushI32BE(Math.round(plan.maxY * 100));
  pushI32BE(Math.round(plan.minY * 100));
  pushUtf8Len(ATTRIBUTION_ASCII.slice(0, 48));
  pushU16BE(plan.blocks.length);

  for (const cb of colorBlocksBytes) chunks.push(cb);

  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) { out.set(c, offset); offset += c.length; }
  return out.buffer;
}

/**
 * 10. Electronic Jacquard Punch Card (.ep)
 * 32-byte header ('EPJC', hooks=nc, picks=nr, lattice, colours) + packed 1-bit lift matrix per pick.
 */
function generateEp(woven, title = 'LiBrocade') {
  const { panel } = woven;
  const { nc, nr, grid, isGround, lattice, colours } = panel;
  const rowBytes = Math.ceil(nc / 8);
  const headerLen = 32;
  const buf = new ArrayBuffer(headerLen + rowBytes * nr);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // Magic 'EPJC' + metadata
  bytes[0] = 0x45; bytes[1] = 0x50; bytes[2] = 0x4A; bytes[3] = 0x43;
  view.setUint16(4, 1, true);                      // version
  view.setUint16(6, nc, true);                     // hooks (warp columns)
  view.setUint16(8, nr, true);                     // picks (weft rows)
  view.setUint16(10, rowBytes, true);              // bytes per pick
  bytes[12] = lattice === 'pinzi' ? 1 : 0;         // lattice flag
  bytes[13] = Math.min(255, colours.length);
  const tag = sanitizeAscii(title, 'LiBrocade').slice(0, 16);
  for (let i = 0; i < tag.length; i++) bytes[16 + i] = tag.charCodeAt(i);

  for (let r = 0; r < nr; r++) {
    const rowStart = headerLen + r * rowBytes;
    for (let c = 0; c < nc; c++) {
      const ci = grid[c * nr + r];
      if (ci > 0 && !isGround[ci]) {
        bytes[rowStart + (c >> 3)] |= (0x80 >> (c & 7));
      }
    }
  }
  return buf;
}

/**
 * 11. Structured Weave Interchange (.wea)
 * Human- and CAD-readable weave specification with palette hex table and row-by-row pick matrix.
 */
function generateWea(woven, title = 'LiBrocade') {
  const { panel } = woven;
  const { nc, nr, colours, isGround, lattice } = panel;
  const lines = [
    '; ' + ATTRIBUTION_ASCII,
    '[WEA_HEADER]',
    `TITLE=${sanitizeAscii(title, 'LiBrocade')}`,
    `WARP_ENDS=${nc}`,
    `WEFT_PICKS=${nr}`,
    `LATTICE=${lattice === 'pinzi' ? 'PINZI' : 'SQUARE'}`,
    `COLORS=${colours.length - 1}`,
    '',
    '[PALETTE]'
  ];
  for (let i = 1; i < colours.length; i++) {
    lines.push(`${i}=${rgbToHex(colours[i])},${isGround[i] ? 'GROUND' : 'PATTERN'}`);
  }
  lines.push('', '[WEAVE_MATRIX]');
  for (let r = 0; r < nr; r++) {
    let rowStr = '';
    for (let c = 0; c < nc; c++) {
      rowStr += String(cellColorIndex(panel, c, r));
    }
    lines.push(`${r + 1}=${rowStr}`);
  }
  return lines.join('\n') + '\n';
}

/**
 * 12. Jacquard Card Binary (.s01)
 * 64-byte header ('S01 ', hooks, picks, weft colour selectors) + packed per-pick lift bitplane.
 */
function generateS01(woven, title = 'LiBrocade') {
  const { panel } = woven;
  const { nc, nr, grid, isGround, lattice } = panel;
  const rowBytes = Math.ceil(nc / 8);
  const headerLen = 64;
  const buf = new ArrayBuffer(headerLen + nr * (1 + rowBytes));
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  bytes[0] = 0x53; bytes[1] = 0x30; bytes[2] = 0x31; bytes[3] = 0x20; // 'S01 '
  view.setUint32(4, nc, true);
  view.setUint32(8, nr, true);
  view.setUint32(12, rowBytes, true);
  view.setUint16(16, lattice === 'pinzi' ? 1 : 0, true);
  const tag = sanitizeAscii(title, 'LiBrocade').slice(0, 32);
  for (let i = 0; i < tag.length; i++) bytes[24 + i] = tag.charCodeAt(i);

  let pos = headerLen;
  for (let r = 0; r < nr; r++) {
    let domColor = 1;
    const rowStart = pos + 1;
    for (let c = 0; c < nc; c++) {
      const ci = grid[c * nr + r];
      if (ci > 0 && !isGround[ci]) {
        domColor = ci;
        bytes[rowStart + (c >> 3)] |= (0x80 >> (c & 7));
      }
    }
    bytes[pos] = domColor & 0xFF; // weft selector byte
    pos += 1 + rowBytes;
  }
  return buf;
}

/**
 * 13. Jacquard CAD Raw Matrix (.dat)
 * 32-byte binary header ('JDAT', width=nc, height=nr, colorCount) + RGB palette + 1-byte/cell matrix.
 */
function generateDat(woven, title = 'LiBrocade') {
  const { panel } = woven;
  const { nc, nr, colours, lattice } = panel;
  const colorCount = Math.min(255, colours.length);
  const headerLen = 32;
  const palLen = colorCount * 3;
  const dataLen = nc * nr;
  const buf = new ArrayBuffer(headerLen + palLen + dataLen);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  bytes[0] = 0x4A; bytes[1] = 0x44; bytes[2] = 0x41; bytes[3] = 0x54; // 'JDAT'
  view.setUint16(4, 1, true);
  view.setUint16(6, nc, true);
  view.setUint16(8, nr, true);
  view.setUint16(10, colorCount, true);
  bytes[12] = lattice === 'pinzi' ? 1 : 0;
  const tag = sanitizeAscii(title, 'LiBrocade').slice(0, 16);
  for (let i = 0; i < tag.length; i++) bytes[16 + i] = tag.charCodeAt(i);

  let pos = headerLen;
  for (let i = 0; i < colorCount; i++) {
    const rgb = rgbToBytes(colours[i] || [0, 0, 0]);
    bytes[pos++] = rgb[0];
    bytes[pos++] = rgb[1];
    bytes[pos++] = rgb[2];
  }
  for (let r = 0; r < nr; r++) {
    for (let c = 0; c < nc; c++) {
      bytes[pos++] = cellColorIndex(panel, c, r) & 0xFF;
    }
  }
  return buf;
}

/**
 * Internal helper: assemble a multi-page PDF 1.4 binary ArrayBuffer from page descriptors
 * `{ width, height, stream }`. Supports mixed Portrait & Landscape A4 pages in one booklet.
 */
function assembleMultiPagePdf(pages, title = 'LIBROCODE Weaving Booklet') {
  const f = (v) => v.toFixed(2);
  const objects = [];
  // Obj 1: Catalog, Obj 2: Pages, Obj 3: Helvetica Regular, Obj 4: Helvetica Bold
  const kidRefs = [];
  const baseObj = 5;
  for (let i = 0; i < pages.length; i++) {
    kidRefs.push(`${baseObj + i * 2} 0 R`);
  }
  const infoObjNum = baseObj + pages.length * 2;
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${kidRefs.join(' ')}] /Count ${pages.length} >>\nendobj\n`);
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');

  for (let i = 0; i < pages.length; i++) {
    const pg = pages[i];
    const pageObj = baseObj + i * 2;
    const contentObj = pageObj + 1;
    const stream = pg.stream || '';
    objects.push(
      `${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(pg.width)} ${f(pg.height)}] `
      + `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`
    );
    objects.push(`${contentObj} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`);
  }
  objects.push(
    `${infoObjNum} 0 obj\n<< /Title (${pdfEscape(title)}) /Creator (${pdfEscape('LIBROCODE Studio')}) `
    + `/Author (${pdfEscape(ATTRIBUTION_ASCII)}) >>\nendobj\n`
  );

  const chunks = [];
  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  chunks.push(header);
  let bytePos = header.length;
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(bytePos);
    chunks.push(objects[i]);
    bytePos += objects[i].length;
  }
  const xrefPos = bytePos;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${infoObjNum} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  chunks.push(xref, trailer);

  const full = chunks.join('');
  const out = new Uint8Array(full.length);
  for (let i = 0; i < full.length; i++) out[i] = full.charCodeAt(i) & 0xFF;
  return out.buffer;
}

/**
 * Draw one crisp monochrome vector print symbol inside rect (x, y, w, h) for B&W Booklet printing.
 * idx 0..6 -> Solid Box, X-Box, Filled Dot, Half-Box, Triangle, Plus-Box, Diamond.
 */
function pdfMonoSymbolCmds(idx, x, y, w, h) {
  const f = (v) => v.toFixed(2);
  const pad = Math.min(w, h) * 0.18;
  const ix = x + pad, iy = y + pad, iw = Math.max(0.6, w - pad * 2), ih = Math.max(0.6, h - pad * 2);
  const cx = x + w * 0.5, cy = y + h * 0.5;
  const sym = idx % 7;
  const lw = Math.max(0.45, Math.min(0.95, Math.min(w, h) * 0.14)).toFixed(2);
  if (sym === 0) {
    // Solid dark square
    return `0.10 0.10 0.10 rg ${f(ix)} ${f(iy)} ${f(iw)} ${f(ih)} re f`;
  }
  if (sym === 1) {
    // Crossed box (X)
    return `0.08 0.08 0.08 RG ${lw} w ${f(ix)} ${f(iy)} m ${f(ix + iw)} ${f(iy + ih)} l ${f(ix + iw)} ${f(iy)} m ${f(ix)} ${f(iy + ih)} l S`;
  }
  if (sym === 2) {
    // Filled circle / dot (8-gon approximation)
    const rx = iw * 0.42, ry = ih * 0.42;
    const pts = [];
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      pts.push(`${f(cx + Math.cos(ang) * rx)} ${f(cy + Math.sin(ang) * ry)} ${k === 0 ? 'm' : 'l'}`);
    }
    return `0.08 0.08 0.08 rg ${pts.join(' ')} h f`;
  }
  if (sym === 3) {
    // Left-half filled box
    return `0.10 0.10 0.10 rg ${f(ix)} ${f(iy)} ${f(iw * 0.52)} ${f(ih)} re f 0.10 0.10 0.10 RG ${lw} w ${f(ix)} ${f(iy)} ${f(iw)} ${f(ih)} re S`;
  }
  if (sym === 4) {
    // Solid upward triangle
    return `0.08 0.08 0.08 rg ${f(cx)} ${f(iy + ih)} m ${f(ix)} ${f(iy)} l ${f(ix + iw)} ${f(iy)} l h f`;
  }
  if (sym === 5) {
    // Plus inside box
    return `0.08 0.08 0.08 RG ${lw} w ${f(cx)} ${f(iy)} m ${f(cx)} ${f(iy + ih)} l ${f(ix)} ${f(cy)} m ${f(ix + iw)} ${f(cy)} l S`;
  }
  // Diamond outline + center
  return `0.08 0.08 0.08 RG ${lw} w ${f(cx)} ${f(iy + ih)} m ${f(ix + iw)} ${f(cy)} l ${f(cx)} ${f(iy)} l ${f(ix)} ${f(cy)} l h S`;
}

/**
 * 14. Artisan Weaving Booklet PDF (.pdf) — Hasan's librocade-booklet-guide.pdf spec!
 * Produces a complete multi-page printable handbook for backstrap loom weavers:
 *   Page 1: "Before You Weave" dimensions, warp ends, colour legend & estimated yarn lengths
 *   Pages 2..K: Quarter-turned (90 deg) visual chart where each column is 1 weft pass
 *               (Column 1 on left = weaver's start end; blue 10x10 counting lines; auto-paginated)
 *   Final Pages: Column-by-column counted run-length checklist with tick-off checkboxes [ ]
 *                (merges consecutive ground-only passes & cross-references repeating sheds/rods).
 * Set `opts.monochrome = true` for the Black-and-White Symbol Edition (zero color ink required!).
 */
function generateWeavingBookletPdf(woven, opts = {}) {
  const { panel, rodOfRow, threadSize } = woven;
  const { nc, nr, colours, isGround, lattice } = panel;
  const pinzi = lattice === 'pinzi';
  const mono = !!opts.monochrome;
  const ts = Number(threadSize) || 1 / 17.5; // cm per stitch height (librocade's stitch size)
  const brickWcm = ts * (woven.warpAspect || (pinzi ? 2 : 1)); // a pinzi brick is twice as wide as high
  const brickHcm = ts;
  const widthCm = (nc * brickWcm).toFixed(1);
  const lengthCm = (nr * brickHcm).toFixed(1);
  const warpEnds = pinzi ? nc * 2 : nc;
  const spacingMm = ((nc * brickWcm * 10) / Math.max(1, warpEnds)).toFixed(2);
  const title = sanitizeAscii(
    opts.title || (mono ? 'LIBROCODE Weaving Booklet (B&W Symbols)' : 'LIBROCODE Weaving Booklet (Color)'),
    'LIBROCODE Weaving Booklet'
  );
  const f = (v) => v.toFixed(2);

  // Collect pattern yarn palette & brick counts
  const brickCounts = {};
  let groundBricks = 0;
  for (let r = 0; r < nr; r++) {
    for (let c = 0; c < nc; c++) {
      const ci = cellColorIndex(panel, c, r);
      if (isGround[ci]) groundBricks++;
      else brickCounts[ci] = (brickCounts[ci] || 0) + 1;
    }
  }
  const patternIds = Object.keys(brickCounts).map(Number).sort((a, b) => (brickCounts[b] || 0) - (brickCounts[a] || 0));
  const yarnNumOf = {};
  patternIds.forEach((ci, i) => { yarnNumOf[ci] = i + 1; }); // 1-based yarn number for weaver

  const pages = [];
  const A4_PW = 595.28, A4_PH = 841.89; // Portrait
  const A4_LW = 841.89, A4_LH = 595.28; // Landscape

  // =========================================================================
  // PAGE 1: "BEFORE YOU WEAVE" PREPARATION & YARN GUIDE (A4 Portrait)
  // =========================================================================
  {
    const m = 42;
    const cmds = [];
    cmds.push('1 1 1 rg 0 0 595.28 841.89 re f');
    // Header bar
    cmds.push(mono ? '0.12 0.12 0.12 rg' : '0.35 0.20 0.12 rg');
    cmds.push(`0 ${f(A4_PH - 72)} ${f(A4_PW)} 72 re f`);
    cmds.push('1 1 1 rg');
    cmds.push(`BT /F2 16 Tf ${f(m)} ${f(A4_PH - 36)} Td (${pdfEscape(title)}) Tj ET`);
    cmds.push(`BT /F1 9.5 Tf ${f(m)} ${f(A4_PH - 56)} Td (${pdfEscape(mono ? 'Black & White Symbol Edition - Prints crisply on any B&W printer' : 'Full-Color Artisan Edition - Quarter-Turned Chart & Pass Checklist')}) Tj ET`);

    let y = A4_PH - 106;
    cmds.push('0.12 0.12 0.14 rg');
    cmds.push(`BT /F2 12 Tf ${f(m)} ${f(y)} Td (1. Before You Weave - Cloth & Loom Setup) Tj ET`);
    y -= 10;
    cmds.push(`0.75 0.72 0.68 RG 0.8 w ${f(m)} ${f(y)} m ${f(A4_PW - m)} ${f(y)} l S`);
    y -= 20;

    const specs = [
      `Cloth Size: ${nc} bricks wide x ${nr} weft passes long (approx. ${widthCm} x ${lengthCm} cm)`,
      `Grid Structure: ${pinzi ? 'Pinzi Brick Lattice (even passes shifted half a brick down)' : 'Square Lattice (Warp Pick-Up / General Grid)'}`,
      `Warp Setup: ${warpEnds} warp ends (${pinzi ? '2 ends per brick' : '1 end per cell'}, approx. ${spacingMm} mm apart)`,
      `Ground Yarn: ${rgbToHex(colours[1] || [0.12, 0.2, 0.32])}  (${groundBricks} ground cells)`
    ];
    cmds.push('0.18 0.18 0.20 rg');
    for (let i = 0; i < specs.length; i++) {
      cmds.push(`BT /F1 9.5 Tf ${f(m)} ${f(y)} Td (${pdfEscape(specs[i])}) Tj ET`);
      y -= 16;
    }

    y -= 14;
    cmds.push('0.12 0.12 0.14 rg');
    cmds.push(`BT /F2 12 Tf ${f(m)} ${f(y)} Td (2. Yarn Key & Estimated Face Yarn Length) Tj ET`);
    y -= 10;
    cmds.push(`0.75 0.72 0.68 RG 0.8 w ${f(m)} ${f(y)} m ${f(A4_PW - m)} ${f(y)} l S`);
    y -= 22;

    // Table header
    cmds.push('0.94 0.92 0.89 rg');
    cmds.push(`${f(m)} ${f(y - 5)} ${f(A4_PW - m * 2)} 18 re f`);
    cmds.push('0.20 0.18 0.16 rg');
    cmds.push(`BT /F2 9 Tf ${f(m + 6)} ${f(y)} Td (Key) Tj ET`);
    cmds.push(`BT /F2 9 Tf ${f(m + 58)} ${f(y)} Td (Color Hex) Tj ET`);
    cmds.push(`BT /F2 9 Tf ${f(m + 150)} ${f(y)} Td (Pattern Bricks) Tj ET`);
    cmds.push(`BT /F2 9 Tf ${f(m + 255)} ${f(y)} Td (Est. Face Yarn) Tj ET`);
    cmds.push(`BT /F2 9 Tf ${f(m + 370)} ${f(y)} Td (Notes) Tj ET`);
    y -= 24;

    const symLabels = ['Solid Box', 'X-Cross', 'Dot', 'Half Box', 'Triangle', 'Plus', 'Diamond'];
    for (let i = 0; i < patternIds.length && y > 170; i++) {
      const ci = patternIds[i];
      const num = yarnNumOf[ci];
      const col = colours[ci] || [0.6, 0.2, 0.2];
      const cnt = brickCounts[ci] || 0;
      const faceCm = Math.max(1, Math.round(cnt * brickWcm));
      const boxY = y - 3;
      if (mono) {
        cmds.push(`1 1 1 rg ${f(m + 6)} ${f(boxY)} 13 13 re f`);
        cmds.push(`0.15 0.15 0.15 RG 0.6 w ${f(m + 6)} ${f(boxY)} 13 13 re S`);
        cmds.push(pdfMonoSymbolCmds(num - 1, m + 6, boxY, 13, 13));
      } else {
        cmds.push(`${col[0].toFixed(3)} ${col[1].toFixed(3)} ${col[2].toFixed(3)} rg ${f(m + 6)} ${f(boxY)} 13 13 re f`);
        cmds.push(`0.15 0.15 0.15 RG 0.6 w ${f(m + 6)} ${f(boxY)} 13 13 re S`);
      }
      cmds.push('0.14 0.14 0.16 rg');
      cmds.push(`BT /F2 9 Tf ${f(m + 24)} ${f(y)} Td ([${num}]) Tj ET`);
      cmds.push(`BT /F1 9 Tf ${f(m + 58)} ${f(y)} Td (${pdfEscape(rgbToHex(col))}) Tj ET`);
      cmds.push(`BT /F1 9 Tf ${f(m + 150)} ${f(y)} Td (${cnt} bricks) Tj ET`);
      cmds.push(`BT /F1 9 Tf ${f(m + 255)} ${f(y)} Td (~${faceCm} cm) Tj ET`);
      cmds.push(`BT /F1 8.5 Tf ${f(m + 370)} ${f(y)} Td (${pdfEscape(mono ? symLabels[(num - 1) % 7] : 'Add extra for turns & ends')}) Tj ET`);
      y -= 20;
    }

    // Reading Guide Box at bottom
    const boxTop = Math.min(y - 16, 170);
    cmds.push('0.96 0.95 0.93 rg');
    cmds.push(`${f(m)} ${f(58)} ${f(A4_PW - m * 2)} ${f(Math.max(82, boxTop - 58))} re f`);
    cmds.push(`0.76 0.72 0.66 RG 0.7 w ${f(m)} ${f(58)} ${f(A4_PW - m * 2)} ${f(Math.max(82, boxTop - 58))} re S`);
    let gy = Math.max(122, boxTop - 18);
    cmds.push('0.20 0.16 0.14 rg');
    cmds.push(`BT /F2 9.5 Tf ${f(m + 12)} ${f(gy)} Td (How to Read This Booklet at the Loom) Tj ET`);
    gy -= 15;
    const tips = [
      '- Next pages show the pattern turned 90 degrees so each COLUMN is 1 pass of the weft.',
      '- Start at Pass 1 on the far left and work rightward; blue lines mark every 10 passes and 10 bricks.',
      '- The final pages give a tick-off Pass Checklist: count bricks from top to bottom and tick [ ] as you weave.'
    ];
    cmds.push('0.28 0.25 0.22 rg');
    for (let i = 0; i < tips.length; i++) {
      cmds.push(`BT /F1 8.5 Tf ${f(m + 12)} ${f(gy)} Td (${pdfEscape(tips[i])}) Tj ET`);
      gy -= 14;
    }
    cmds.push('0.45 0.45 0.48 rg');
    cmds.push(`BT /F1 7.5 Tf ${f(m)} 32 Td (${pdfEscape(ATTRIBUTION_ASCII)}) Tj ET`);

    pages.push({ width: A4_PW, height: A4_PH, stream: cmds.join('\n') + '\n' });
  }

  // =========================================================================
  // PAGES 2..K: QUARTER-TURNED WEAVING CHART (A4 Landscape, 1 column = 1 pass)
  // =========================================================================
  const PASSES_PER_PAGE = 90;
  const chartPages = Math.max(1, Math.ceil(nr / PASSES_PER_PAGE));
  for (let pIdx = 0; pIdx < chartPages; pIdx++) {
    const rStart = pIdx * PASSES_PER_PAGE;
    const rEnd = Math.min(nr, rStart + PASSES_PER_PAGE); // exclusive
    const colCount = rEnd - rStart; // horizontal columns on page = weft passes
    const rowCount = nc;            // vertical rows on page = cloth width bricks

    const m = 34;
    const headerH = 34;
    const footerH = 26;
    const rulerPad = 22;
    const availW = A4_LW - m * 2 - rulerPad;
    const availH = A4_LH - m * 2 - headerH - footerH - rulerPad;

    // Each column is 1 pass (width = cellW), each brick vertically has height = cellH
    // Match authentic Pinzi brick proportions when quarter-turned (brick taller vertically than pass width)
    const brickTallRatio = pinzi ? 1.35 : 1.0;
    const cellW = Math.min(availW / Math.max(1, colCount), availH / Math.max(1, (rowCount + (pinzi ? 0.5 : 0)) * brickTallRatio));
    const cellH = cellW * brickTallRatio;
    const drawW = colCount * cellW;
    const drawH = (rowCount + (pinzi ? 0.5 : 0)) * cellH;
    const ox = m + rulerPad + (availW - drawW) * 0.5;
    const oy = m + footerH + (availH - drawH) * 0.5;

    const cmds = [];
    cmds.push('1 1 1 rg 0 0 841.89 595.28 re f');
    cmds.push('0.14 0.14 0.16 rg');
    const subTitle = `Quarter-Turned Chart (Page ${pIdx + 1} of ${chartPages}: Passes ${rStart + 1} to ${rEnd}) - Column 1 on left = start end`;
    cmds.push(`BT /F2 11 Tf ${f(m)} ${f(A4_LH - m - 10)} Td (${pdfEscape(title)}) Tj ET`);
    cmds.push(`BT /F1 8.5 Tf ${f(m)} ${f(A4_LH - m - 23)} Td (${pdfEscape(subTitle)}) Tj ET`);

    // Cream paper fill inside chart frame
    cmds.push(mono ? '1 1 1 rg' : '0.985 0.975 0.955 rg');
    cmds.push(`${f(ox)} ${f(oy)} ${f(drawW)} ${f(drawH)} re f`);

    // Paint pattern bricks (colored or monochrome symbols)
    if (mono) {
      for (let r = rStart; r < rEnd; r++) {
        const colIdx = r - rStart;
        const x = ox + colIdx * cellW;
        const yShift = (pinzi && (r & 1) === 1) ? 0.5 : 0;
        for (let c = 0; c < nc; c++) {
          const ci = cellColorIndex(panel, c, r);
          if (isGround[ci]) continue;
          const y = oy + (c + yShift) * cellH;
          const symIdx = (yarnNumOf[ci] || 1) - 1;
          cmds.push(pdfMonoSymbolCmds(symIdx, x, y, cellW, cellH));
        }
      }
    } else {
      const byCol = {};
      for (let r = rStart; r < rEnd; r++) {
        const colIdx = r - rStart;
        const x = ox + colIdx * cellW;
        const yShift = (pinzi && (r & 1) === 1) ? 0.5 : 0;
        for (let c = 0; c < nc; c++) {
          const ci = cellColorIndex(panel, c, r);
          if (isGround[ci]) continue;
          const y = oy + (c + yShift) * cellH;
          if (!byCol[ci]) byCol[ci] = [];
          byCol[ci].push(`${f(x)} ${f(y)} ${f(cellW)} ${f(cellH)} re`);
        }
      }
      const keys = Object.keys(byCol);
      for (let k = 0; k < keys.length; k++) {
        const ci = Number(keys[k]);
        const rgb = colours[ci] || [0.5, 0.2, 0.2];
        cmds.push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg`);
        const arr = byCol[ci];
        for (let i = 0; i < arr.length; i += 140) {
          cmds.push(arr.slice(i, i + 140).join(' ') + ' f');
        }
      }
    }

    // Fine brick grid lines
    const fineLw = Math.max(0.22, Math.min(0.45, cellW * 0.08));
    cmds.push(`0.62 0.60 0.58 RG ${fineLw.toFixed(2)} w`);
    const vLines = [];
    for (let k = 0; k <= colCount; k++) {
      const x = ox + k * cellW;
      vLines.push(`${f(x)} ${f(oy)} m ${f(x)} ${f(oy + drawH)} l`);
    }
    cmds.push(vLines.join(' ') + ' S');
    const hLines = [];
    if (pinzi) {
      for (let r = rStart; r < rEnd; r++) {
        const colIdx = r - rStart;
        const x0 = ox + colIdx * cellW;
        const x1 = x0 + cellW;
        const yOff = (r & 1) === 1 ? 0.5 : 0;
        for (let c = 0; c <= nc; c++) {
          const y = oy + (c + yOff) * cellH;
          if (y >= oy - 0.01 && y <= oy + drawH + 0.01) {
            hLines.push(`${f(x0)} ${f(y)} m ${f(x1)} ${f(y)} l`);
          }
        }
      }
    } else {
      for (let c = 0; c <= nc; c++) {
        const y = oy + c * cellH;
        hLines.push(`${f(ox)} ${f(y)} m ${f(ox + drawW)} ${f(y)} l`);
      }
    }
    for (let i = 0; i < hLines.length; i += 180) {
      cmds.push(hLines.slice(i, i + 180).join(' ') + ' S');
    }

    // Hasan's Blue 10x10 Counting Lines + Pass / Brick Numbers!
    cmds.push('0.14 0.34 0.72 RG 0.85 w');
    const blueLines = [];
    const labels = [];
    for (let r = rStart; r <= rEnd; r++) {
      if (r === rStart || r === rEnd || r % 10 === 0) {
        const x = ox + (r - rStart) * cellW;
        blueLines.push(`${f(x)} ${f(oy)} m ${f(x)} ${f(oy + drawH)} l`);
        if (r > rStart || r === 0) {
          labels.push(`BT /F1 7 Tf ${f(x - 4)} ${f(oy + drawH + 5)} Td (${r === 0 ? 1 : r}) Tj ET`);
          labels.push(`BT /F1 7 Tf ${f(x - 4)} ${f(oy - 10)} Td (${r === 0 ? 1 : r}) Tj ET`);
        }
      }
    }
    for (let c = 0; c <= nc; c += 10) {
      const y = oy + c * cellH;
      blueLines.push(`${f(ox)} ${f(y)} m ${f(ox + drawW)} ${f(y)} l`);
      labels.push(`BT /F1 7 Tf ${f(ox - 16)} ${f(y - 2)} Td (${c}) Tj ET`);
    }
    cmds.push(blueLines.join(' ') + ' S');
    cmds.push(`0.12 0.14 0.18 RG 1.0 w ${f(ox)} ${f(oy)} ${f(drawW)} ${f(drawH)} re S`);
    cmds.push('0.14 0.28 0.56 rg');
    cmds.push(labels.join('\n'));
    cmds.push('0.45 0.45 0.48 rg');
    cmds.push(`BT /F1 7 Tf ${f(m)} ${f(m - 8)} Td (${pdfEscape(ATTRIBUTION_ASCII)}) Tj ET`);

    pages.push({ width: A4_LW, height: A4_LH, stream: cmds.join('\n') + '\n' });
  }

  // =========================================================================
  // FINAL PAGES: COLUMN-BY-COLUMN RUN-LENGTH CHECKLIST (A4 Portrait)
  // =========================================================================
  {
    const rowsData = [];
    const seenPassSig = new Map();
    let r = 0;
    while (r < nr) {
      // Build run-length segments from top brick (nc-1) down to 0
      const segs = [];
      let hasPat = false;
      for (let c = nc - 1; c >= 0; c--) {
        const ci = cellColorIndex(panel, c, r);
        const tok = isGround[ci] ? 0 : (yarnNumOf[ci] || 1);
        if (tok > 0) hasPat = true;
        if (segs.length > 0 && segs[segs.length - 1].tok === tok) {
          segs[segs.length - 1].len++;
        } else {
          segs.push({ tok, len: 1, ci });
        }
      }
      if (!hasPat) {
        let r2 = r;
        while (r2 + 1 < nr) {
          let nextPat = false;
          for (let c = 0; c < nc; c++) {
            if (!isGround[cellColorIndex(panel, c, r2 + 1)]) { nextPat = true; break; }
          }
          if (nextPat) break;
          r2++;
        }
        const label = r === r2 ? `Pass ${r + 1}` : `Passes ${r + 1}-${r2 + 1}`;
        rowsData.push({ kind: 'ground', label, text: 'ground only (plain weave)' });
        r = r2 + 1;
      } else {
        const sig = segs.map((s) => `${s.tok}:${s.len}`).join(',');
        const rod = (rodOfRow && rodOfRow[r] > 0) ? rodOfRow[r] : 0;
        const shiftNote = (pinzi && (r & 1) === 1) ? 'half-brick down' : '';
        if (seenPassSig.has(sig)) {
          const prevPass = seenPassSig.get(sig);
          const extra = [shiftNote, rod ? `rod ${rod}` : ''].filter(Boolean).join('; ');
          rowsData.push({
            kind: 'repeat',
            label: `Pass ${r + 1}`,
            text: `same as Pass ${prevPass}${extra ? ` (${extra})` : ''}`
          });
        } else {
          seenPassSig.set(sig, r + 1);
          const extra = [shiftNote, rod ? `rod ${rod}` : ''].filter(Boolean).join('; ');
          rowsData.push({
            kind: 'runs',
            label: `Pass ${r + 1}`,
            segs,
            extra
          });
        }
        r++;
      }
    }

    const LINES_PER_PAGE = 44;
    const totalCheckPages = Math.max(1, Math.ceil(rowsData.length / LINES_PER_PAGE));
    for (let cp = 0; cp < totalCheckPages; cp++) {
      const m = 38;
      const cmds = [];
      cmds.push('1 1 1 rg 0 0 595.28 841.89 re f');
      cmds.push('0.14 0.14 0.16 rg');
      cmds.push(`BT /F2 11.5 Tf ${f(m)} ${f(A4_PH - 38)} Td (${pdfEscape(`Pass-by-Pass Checklist (${cp + 1}/${totalCheckPages})`)}) Tj ET`);
      cmds.push(`BT /F1 8 Tf ${f(m)} ${f(A4_PH - 52)} Td (Count from top brick to bottom brick. Tick the box as you finish each weft pass.) Tj ET`);
      cmds.push(`0.75 0.72 0.68 RG 0.7 w ${f(m)} ${f(A4_PH - 58)} m ${f(A4_PW - m)} ${f(A4_PH - 58)} l S`);

      let y = A4_PH - 76;
      const slice = rowsData.slice(cp * LINES_PER_PAGE, (cp + 1) * LINES_PER_PAGE);
      for (let i = 0; i < slice.length; i++) {
        const item = slice[i];
        // Crisp tick-off checkbox [ ]
        cmds.push(`0.22 0.22 0.24 RG 0.65 w ${f(m)} ${f(y - 1)} 8.5 8.5 re S`);
        cmds.push('0.12 0.12 0.14 rg');
        cmds.push(`BT /F2 8.5 Tf ${f(m + 14)} ${f(y)} Td (${pdfEscape(item.label)}) Tj ET`);

        if (item.kind === 'ground' || item.kind === 'repeat') {
          cmds.push(item.kind === 'ground' ? '0.45 0.45 0.48 rg' : '0.22 0.34 0.56 rg');
          cmds.push(`BT /F1 8.2 Tf ${f(m + 84)} ${f(y)} Td (${pdfEscape(item.text)}) Tj ET`);
        } else {
          let rx = m + 84;
          const maxRx = A4_PW - m - 96;
          for (let sIdx = 0; sIdx < item.segs.length; sIdx++) {
            const sg = item.segs[sIdx];
            if (rx > maxRx) {
              cmds.push('0.45 0.45 0.48 rg');
              cmds.push(`BT /F1 7.5 Tf ${f(rx)} ${f(y)} Td (...) Tj ET`);
              rx += 14;
              break;
            }
            if (sg.tok === 0) {
              cmds.push(`0.93 0.92 0.90 rg ${f(rx)} ${f(y - 1.5)} 10 9.5 re f`);
              cmds.push(`0.55 0.53 0.50 RG 0.4 w ${f(rx)} ${f(y - 1.5)} 10 9.5 re S`);
              cmds.push('0.30 0.30 0.32 rg');
              cmds.push(`BT /F1 7 Tf ${f(rx + 2.8)} ${f(y + 0.5)} Td (g) Tj ET`);
            } else if (mono) {
              cmds.push(`1 1 1 rg ${f(rx)} ${f(y - 1.5)} 10 9.5 re f`);
              cmds.push(`0.18 0.18 0.18 RG 0.5 w ${f(rx)} ${f(y - 1.5)} 10 9.5 re S`);
              cmds.push(pdfMonoSymbolCmds(sg.tok - 1, rx, y - 1.5, 10, 9.5));
            } else {
              const rgb = colours[sg.ci] || [0.6, 0.2, 0.2];
              cmds.push(`${rgb[0].toFixed(3)} ${rgb[1].toFixed(3)} ${rgb[2].toFixed(3)} rg ${f(rx)} ${f(y - 1.5)} 10 9.5 re f`);
              cmds.push(`0.18 0.18 0.18 RG 0.4 w ${f(rx)} ${f(y - 1.5)} 10 9.5 re S`);
            }
            cmds.push('0.14 0.14 0.16 rg');
            const numTxt = String(sg.len);
            cmds.push(`BT /F1 8 Tf ${f(rx + 12)} ${f(y)} Td (${numTxt}) Tj ET`);
            rx += 16 + numTxt.length * 5.2;
          }
          if (item.extra) {
            cmds.push('0.42 0.40 0.38 rg');
            cmds.push(`BT /F1 7.2 Tf ${f(Math.min(rx + 4, A4_PW - m - 90))} ${f(y + 0.2)} Td (${pdfEscape(`(${item.extra})`)}) Tj ET`);
          }
        }
        y -= 16.5;
      }
      cmds.push('0.45 0.45 0.48 rg');
      cmds.push(`BT /F1 7 Tf ${f(m)} 26 Td (${pdfEscape(ATTRIBUTION_ASCII)}) Tj ET`);
      pages.push({ width: A4_PW, height: A4_PH, stream: cmds.join('\n') + '\n' });
    }
  }

  return assembleMultiPagePdf(pages, title);
}

/**
 * 15. Printable Blank A4 Landscape Brick Paper / Square Paper PDF (.pdf)
 * Matches Hasan's librocade-loom-paper.pdf p.18: 60x40 staggered Pinzi bricks
 * (or 60x40 Square cells) with crisp blue 10x10 counting guides for hand sketching.
 */
function generateBlankPaperPdf(opts = {}) {
  const pinzi = opts.lattice !== 'square';
  const cols = Math.max(20, Math.min(80, Math.round(Number(opts.cols) || 60)));
  const rows = Math.max(20, Math.min(60, Math.round(Number(opts.rows) || 40)));
  const pageW = 841.89, pageH = 595.28; // A4 Landscape
  const m = 36;
  const headerH = 34;
  const footerH = 26;
  const rulerPad = 20;
  const availW = pageW - m * 2 - rulerPad;
  const availH = pageH - m * 2 - headerH - footerH - rulerPad;
  const aspect = pinzi ? 0.56 : 1.0; // Pinzi brick height / width ratio (classic flat brick paper!)
  const cellW = Math.min(availW / (cols + (pinzi ? 0.5 : 0)), availH / (rows * aspect));
  const cellH = cellW * aspect;
  const drawW = (cols + (pinzi ? 0.5 : 0)) * cellW;
  const drawH = rows * cellH;
  const ox = m + rulerPad + (availW - drawW) * 0.5;
  const oy = m + footerH + (availH - drawH) * 0.5;
  const f = (v) => v.toFixed(2);
  const title = pinzi
    ? `LIBROCODE Blank Pinzi Brick Paper (${cols} x ${rows} bricks, A4 Landscape)`
    : `LIBROCODE Blank Square Grid Paper (${cols} x ${rows} cells, A4 Landscape)`;

  const cmds = [];
  cmds.push('1 1 1 rg 0 0 841.89 595.28 re f');
  cmds.push('0.14 0.14 0.16 rg');
  cmds.push(`BT /F2 11.5 Tf ${f(m)} ${f(pageH - m - 10)} Td (${pdfEscape(title)}) Tj ET`);
  cmds.push(`BT /F1 8.5 Tf ${f(m)} ${f(pageH - m - 23)} Td (Row 1 at bottom = weaver start end. Blue lines mark every 10 cells for easy counting.) Tj ET`);

  // Fine gray brick/square grid
  cmds.push('0.70 0.68 0.65 RG 0.40 w');
  const hLines = [];
  for (let r = 0; r <= rows; r++) {
    const y = oy + r * cellH;
    hLines.push(`${f(ox)} ${f(y)} m ${f(ox + drawW)} ${f(y)} l`);
  }
  cmds.push(hLines.join(' ') + ' S');

  const vLines = [];
  if (pinzi) {
    for (let r = 0; r < rows; r++) {
      const y0 = oy + r * cellH;
      const y1 = y0 + cellH;
      const startC = (r & 1) === 1 ? 0.5 : 1;
      for (let cx = startC; cx < cols + 0.49; cx += 1) {
        const x = ox + cx * cellW;
        if (x > ox + 0.05 && x < ox + drawW - 0.05) {
          vLines.push(`${f(x)} ${f(y0)} m ${f(x)} ${f(y1)} l`);
        }
      }
    }
  } else {
    for (let c = 1; c < cols; c++) {
      const x = ox + c * cellW;
      vLines.push(`${f(x)} ${f(oy)} m ${f(x)} ${f(oy + drawH)} l`);
    }
  }
  for (let i = 0; i < vLines.length; i += 180) {
    cmds.push(vLines.slice(i, i + 180).join(' ') + ' S');
  }

  // Blue 10x10 counting guide lines + axis numbers
  cmds.push('0.14 0.36 0.74 RG 0.90 w');
  const blues = [];
  const nums = [];
  for (let c = 0; c <= cols; c += 10) {
    const x = ox + c * cellW;
    blues.push(`${f(x)} ${f(oy)} m ${f(x)} ${f(oy + drawH)} l`);
    nums.push(`BT /F1 7.5 Tf ${f(x - 4)} ${f(oy - 11)} Td (${c}) Tj ET`);
  }
  for (let r = 0; r <= rows; r += 10) {
    const y = oy + r * cellH;
    blues.push(`${f(ox)} ${f(y)} m ${f(ox + drawW)} ${f(y)} l`);
    nums.push(`BT /F1 7.5 Tf ${f(ox - 16)} ${f(y - 2.5)} Td (${r}) Tj ET`);
  }
  cmds.push(blues.join(' ') + ' S');
  cmds.push(`0.14 0.14 0.16 RG 1.1 w ${f(ox)} ${f(oy)} ${f(drawW)} ${f(drawH)} re S`);
  cmds.push('0.14 0.30 0.62 rg');
  cmds.push(nums.join('\n'));
  cmds.push('0.45 0.45 0.48 rg');
  cmds.push(`BT /F1 7.5 Tf ${f(m)} ${f(m - 10)} Td (${pdfEscape(ATTRIBUTION_ASCII)}) Tj ET`);

  return assembleMultiPagePdf([{ width: pageW, height: pageH, stream: cmds.join('\n') + '\n' }], title);
}

module.exports = {
  generatePdf,
  generateWeavingBookletPdf,
  generateBlankPaperPdf,
  generateVectorChartSvg,
  generateBmp,
  generateTiff1Bit,
  generateDst,
  generateExp,
  generatePes,
  generateJef,
  generateVp3,
  generateEp,
  generateWea,
  generateS01,
  generateDat,
  encodeDstRecord,
  decodeDstRecord
};
