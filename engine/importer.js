// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/importer.js — On-device 3-Part Li Brocade Photo Analyzer & Pinzi Motif Converter.
// Extracts & validates:
//   1. Photo quality (exposure, contrast, resolution, blank-frame check)
//   2. Colour scheme (ground + 3-4 distinct yarn colours + nearest traditional palette)
//   3. Border band pattern (analyzes top/bottom border strips -> matches built-in Li bands)
//   4. Central motif on the Pinzi (品字斜格) staggered brick lattice
// Runs 100% locally inside WeChat Mini Program (zero server upload).

const {
  PALETTES, hexToRgb, rgbToHex, lum, selectFigureThreads, clamp,
  findNearestPalette, setPhotoPalette
} = require('./palettes');

const BAND_NAMES = {
  crosses:      { zh: '交叉花', en: 'Crosses' },
  lattice:      { zh: '菱格网', en: 'Lattice' },
  zigzag:       { zh: '锯齿波', en: 'Zigzag' },
  diamondchain: { zh: '菱形链', en: 'Diamond Chain' },
  mountain:     { zh: '五指山', en: 'Mountain' },
  chevrons:     { zh: '人字纹', en: 'Chevrons' },
  road:         { zh: '回字路', en: 'Key Road' },
  flowers:      { zh: '小花带', en: 'Flowers' }
};

/**
 * Perceptual redmean RGB distance squared (normalized to [0..1]).
 * Unlike luma-weighted distance (0.30/0.59/0.11), this gives crimson, magenta,
 * indigo, blue, ochre, and emerald yarns balanced perceptual separation.
 */
function rgbDistSq(a, b) {
  const rMean = 0.5 * (a[0] + b[0]);
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return ((2 + rMean) * dr * dr + 4 * dg * dg + (3 - rMean) * db * db) / 9;
}

function rgbSat(c) {
  return Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);
}

function rgbHueDeg(c) {
  const r = c[0], g = c[1], b = c[2];
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  if (d < 0.04) return -1;
  let h = 0;
  if (mx === r) h = ((g - b) / d) % 6;
  else if (mx === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

function isSameYarnShade(a, b) {
  const dist = Math.sqrt(rgbDistSq(a, b));
  if (dist < 0.15) return true;
  const sa = rgbSat(a), sb = rgbSat(b);
  if (sa > 0.11 && sb > 0.11) {
    const ha = rgbHueDeg(a), hb = rgbHueDeg(b);
    if (ha >= 0 && hb >= 0) {
      let dh = Math.abs(ha - hb);
      if (dh > 180) dh = 360 - dh;
      if ((dh < 6 && Math.abs(lum(a) - lum(b)) < 0.34) || (dh < 14 && Math.abs(lum(a) - lum(b)) < 0.24)) return true;
    }
  }
  return false;
}

/**
 * Reject sunlit warp-rib highlights or shadowed valleys of the ground cloth itself
 * (e.g. light indigo/teal warp sheen on a dark indigo/teal cloth) so cloth texture
 * never steals a pattern yarn slot.
 */
function isGroundShade(candRgb, groundRgb) {
  const dist = Math.sqrt(rgbDistSq(candRgb, groundRgb));
  if (dist < 0.21) return true;
  const sc = rgbSat(candRgb);
  const sg = rgbSat(groundRgb);
  const lumDiff = Math.abs(lum(candRgb) - lum(groundRgb));
  if (sc > 0.07 && sg > 0.07) {
    const hc = rgbHueDeg(candRgb);
    const hg = rgbHueDeg(groundRgb);
    if (hc >= 0 && hg >= 0) {
      let dh = Math.abs(hc - hg);
      if (dh > 180) dh = 360 - dh;
      if (dh < 38 && lumDiff < 0.44) return true;
    }
  }
  // Neutral / low-saturation sheen on a dark-neutral ground cloth
  if (sc < 0.14 && sg < 0.22 && lumDiff < 0.36) return true;
  return false;
}

/**
 * Reject anti-aliased / shadowed transition pixels that lie nearly on the straight
 * RGB line segment between the cloth ground and an already-selected yarn colour
 * (e.g. cream-on-indigo edge blur #9F8D7F) so they never steal a yarn slot from a
 * genuinely distinct second yarn (e.g. terracotta #C06E4F).
 */
function isGroundYarnBlend(candRgb, groundRgb, yarnRgb) {
  const vx = yarnRgb[0] - groundRgb[0];
  const vy = yarnRgb[1] - groundRgb[1];
  const vz = yarnRgb[2] - groundRgb[2];
  const lenSq = vx * vx + vy * vy + vz * vz;
  if (lenSq < 1e-4) return false;
  const wx = candRgb[0] - groundRgb[0];
  const wy = candRgb[1] - groundRgb[1];
  const wz = candRgb[2] - groundRgb[2];
  const t = (wx * vx + wy * vy + wz * vz) / lenSq;
  if (t < 0.15 || t > 0.88) return false;
  const proj = [groundRgb[0] + t * vx, groundRgb[1] + t * vy, groundRgb[2] + t * vz];
  const perp = Math.sqrt(rgbDistSq(candRgb, proj));
  // A true linear blend between ground and yarn cannot be significantly more saturated than their interpolation
  const projSat = rgbSat(proj);
  const candSat = rgbSat(candRgb);
  return perp < 0.058 && candSat <= projSat + 0.06;
}

/**
 * 1. Check whether an uploaded/captured photo is reasonable enough to analyze.
 */
function analyzePhotoQuality(rgba, w, h, naturalW = 0, naturalH = 0) {
  let sumL = 0;
  let sumL2 = 0;
  let nonZeroAlpha = 0;
  let edgeSum = 0;
  let edgeCount = 0;
  const n = w * h;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = rgba[i + 3];
      if (a > 10) nonZeroAlpha++;
      const l = (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) / 255;
      sumL += l;
      sumL2 += l * l;
      if (x + 1 < w && y + 1 < h) {
        const ir = i + 4;
        const id = i + w * 4;
        const lr = (0.299 * rgba[ir] + 0.587 * rgba[ir + 1] + 0.114 * rgba[ir + 2]) / 255;
        const ld = (0.299 * rgba[id] + 0.587 * rgba[id + 1] + 0.114 * rgba[id + 2]) / 255;
        edgeSum += Math.abs(l - lr) + Math.abs(l - ld);
        edgeCount++;
      }
    }
  }

  const meanLum = n > 0 ? sumL / n : 0;
  const variance = n > 0 ? Math.max(0, sumL2 / n - meanLum * meanLum) : 0;
  const stdLum = Math.sqrt(variance);
  const edgeEnergy = edgeCount > 0 ? edgeSum / edgeCount : 0;

  const issuesZh = [];
  const issuesEn = [];
  let level = 'good';

  if (nonZeroAlpha < n * 0.1) {
    level = 'poor';
    issuesZh.push('图片像素为空或读取失败，请重新拍照或换一张图片');
    issuesEn.push('Image decoded empty — please retake or choose another photo');
  } else {
    if (naturalW > 0 && Math.min(naturalW, naturalH) < 120) {
      level = 'warn';
      issuesZh.push('图片分辨率偏低，识别细节可能不够清晰');
      issuesEn.push('Low image resolution — fine motif details may blur');
    }
    if (meanLum < 0.11) {
      level = 'poor';
      issuesZh.push('画面过暗，请移至明亮自然光下拍摄');
      issuesEn.push('Photo is too dark — shoot under bright, even daylight');
    } else if (meanLum > 0.94 && stdLum < 0.06) {
      level = 'poor';
      issuesZh.push('画面过曝发白，请避免强光直射或反光');
      issuesEn.push('Photo is overexposed — avoid glare and harsh light');
    } else if (stdLum < 0.042 && edgeEnergy < 0.028) {
      level = 'poor';
      issuesZh.push('画面几乎没有图案对比（可能是纯色墙面或失焦），请对准黎锦纹样拍摄');
      issuesEn.push('Very low contrast or blurry — frame a clear textile pattern');
    } else if (stdLum < 0.085) {
      level = 'warn';
      issuesZh.push('对比度偏柔和，可在下方微调“抠背景阈值”提升清晰度');
      issuesEn.push('Soft contrast — adjust Background Cutoff below if needed');
    }
  }

  return {
    ok: level !== 'poor',
    level,
    meanLum,
    stdLum,
    edgeEnergy,
    issuesZh,
    issuesEn
  };
}

/**
 * 2. Extract Ground Colour + 3 distinct Pattern Yarn Colours from the photo,
 *    and match to the nearest built-in heritage palette.
 */
function extractColorScheme(rgba, w, h) {
  const bins = new Map();
  const step = Math.max(1, Math.floor(Math.min(w, h) / 96));
  let totalInterior = 0;

  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      if (rgba[i + 3] < 80) continue;
      const r = rgba[i] / 255;
      const g = rgba[i + 1] / 255;
      const b = rgba[i + 2] / 255;
      // 16-level per-channel quantization (4096 bins)
      const qr = Math.min(15, Math.floor(r * 16));
      const qg = Math.min(15, Math.floor(g * 16));
      const qb = Math.min(15, Math.floor(b * 16));
      const key = (qr << 8) | (qg << 4) | qb;
      const isEdge = x < w * 0.14 || x > w * 0.86 || y < h * 0.14 || y > h * 0.86;
      const isInterior = x >= w * 0.06 && x <= w * 0.94 && y >= h * 0.08 && y <= h * 0.92;
      if (isInterior) totalInterior++;
      let bObj = bins.get(key);
      if (!bObj) {
        bObj = { sr: 0, sg: 0, sb: 0, cnt: 0, edgeCnt: 0, interiorCnt: 0 };
        bins.set(key, bObj);
      }
      bObj.sr += r;
      bObj.sg += g;
      bObj.sb += b;
      bObj.cnt++;
      if (isEdge) bObj.edgeCnt++;
      if (isInterior) bObj.interiorCnt++;
    }
  }

  const clusters = [];
  for (const bObj of bins.values()) {
    const rgb = [bObj.sr / bObj.cnt, bObj.sg / bObj.cnt, bObj.sb / bObj.cnt];
    clusters.push({
      rgb,
      cnt: bObj.cnt,
      interiorCnt: bObj.interiorCnt,
      edgeScore: bObj.cnt + bObj.edgeCnt * 1.4,
      sat: rgbSat(rgb)
    });
  }

  if (clusters.length === 0) {
    const fallback = PALETTES.cobalt;
    return {
      ground: fallback.ground,
      paneGround: fallback.paneGround,
      threads: fallback.threads.slice(0, 3),
      nearestPaletteId: fallback.id,
      nearestNameZh: fallback.nameZh,
      nearestNameEn: fallback.nameEn
    };
  }

  // Merge nearby bins into clean colour clusters (keep distinct hues & saturated vs muted yarns separate)
  clusters.sort((a, b) => b.cnt - a.cnt);
  const merged = [];
  for (const cl of clusters) {
    let found = null;
    for (const m of merged) {
      if (rgbDistSq(cl.rgb, m.rgb) < 0.0095 && Math.abs(cl.sat - m.sat) < 0.085) {
        const bothChromatic = cl.sat > 0.11 && m.sat > 0.11;
        if (!bothChromatic) { found = m; break; }
        const h1 = rgbHueDeg(cl.rgb), h2 = rgbHueDeg(m.rgb);
        let dh = (h1 >= 0 && h2 >= 0) ? Math.abs(h1 - h2) : 0;
        if (dh > 180) dh = 360 - dh;
        if (dh < 22) { found = m; break; }
      }
    }
    if (found) {
      const tot = found.cnt + cl.cnt;
      found.rgb = [
        (found.rgb[0] * found.cnt + cl.rgb[0] * cl.cnt) / tot,
        (found.rgb[1] * found.cnt + cl.rgb[1] * cl.cnt) / tot,
        (found.rgb[2] * found.cnt + cl.rgb[2] * cl.cnt) / tot
      ];
      found.cnt = tot;
      found.interiorCnt += cl.interiorCnt;
      found.edgeScore += cl.edgeScore;
      found.sat = rgbSat(found.rgb);
    } else if (merged.length < 48) {
      merged.push({ ...cl });
    }
  }

  // Ground colour: highest area + edge-weighted cluster, mildly favouring lower-saturation ground cloths
  merged.sort((a, b) => (b.edgeScore * (1.28 - 0.55 * b.sat)) - (a.edgeScore * (1.28 - 0.55 * a.sat)));
  const groundCluster = merged[0];
  const groundRgb = groundCluster.rgb;

  // Pattern threads: greedy farthest-point chromatic selection (k-means++ style)
  // Rejects ground highlights & extreme-corner paper scraps while finding subtle second yarns (terracotta, emerald)
  const minInterior = Math.max(5, Math.floor(totalInterior * 0.006));
  const threadRgbs = [];
  const candidates = merged.slice(1).map((m) => {
    const distFromGround = Math.sqrt(rgbDistSq(m.rgb, groundRgb));
    const baseScore = Math.sqrt(Math.max(1, m.interiorCnt)) * (0.45 + m.sat * 3.4) * distFromGround;
    return { ...m, distFromGround, baseScore };
  }).filter((m) =>
    m.interiorCnt >= minInterior &&
    !isGroundShade(m.rgb, groundRgb) &&
    m.distFromGround > 0.21 &&
    (m.sat > 0.12 || m.distFromGround > 0.30)
  );

  for (let slot = 0; slot < 3 && candidates.length > 0; slot++) {
    let bestCand = null;
    let bestScore = -1;
    for (const cand of candidates) {
      if (threadRgbs.some((t) => isSameYarnShade(t, cand.rgb) || isGroundYarnBlend(cand.rgb, groundRgb, t))) {
        continue;
      }
      let minDist = 1.0;
      if (threadRgbs.length > 0) {
        minDist = Infinity;
        for (const t of threadRgbs) {
          const d = Math.sqrt(rgbDistSq(cand.rgb, t));
          if (d < minDist) minDist = d;
        }
      }
      const chromaBoost = slot > 0 ? (0.4 + cand.sat * 3.2) : 1.0;
      const sc = cand.baseScore * minDist * chromaBoost;
      if (sc > bestScore) {
        bestScore = sc;
        bestCand = cand;
      }
    }
    if (!bestCand) break;
    threadRgbs.push(bestCand.rgb);
  }

  // Refine each detected yarn prototype from its pure interior core pixels (prevents dark cloth bleed from graying yarns)
  if (threadRgbs.length > 0) {
    const acc = threadRgbs.map(() => ({ r: 0, g: 0, b: 0, w: 0 }));
    for (let y = Math.floor(h * 0.06); y < Math.ceil(h * 0.94); y += step) {
      for (let x = Math.floor(w * 0.06); x < Math.ceil(w * 0.94); x += step) {
        const i = (y * w + x) * 4;
        if (rgba[i + 3] < 80) continue;
        const rgb = [rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255];
        const dBg = Math.sqrt(rgbDistSq(rgb, groundRgb));
        let bestK = -1, bestD = Infinity;
        for (let k = 0; k < threadRgbs.length; k++) {
          const d = Math.sqrt(rgbDistSq(rgb, threadRgbs[k]));
          if (d < bestD) { bestD = d; bestK = k; }
        }
        if (bestK >= 0 && bestD < dBg * 0.72 && bestD < 0.15) {
          const wt = (0.35 + rgbSat(rgb) * 3.5) * (0.45 + lum(rgb));
          acc[bestK].r += rgb[0] * wt;
          acc[bestK].g += rgb[1] * wt;
          acc[bestK].b += rgb[2] * wt;
          acc[bestK].w += wt;
        }
      }
    }
    for (let k = 0; k < threadRgbs.length; k++) {
      if (acc[k].w > 3) {
        threadRgbs[k] = [acc[k].r / acc[k].w, acc[k].g / acc[k].w, acc[k].b / acc[k].w];
      }
    }
    // Post-refinement deduplication so highlight/shadow of the same yarn never occupy 2 slots
    const dedup = [];
    for (const t of threadRgbs) {
      if (!dedup.some((u) => isSameYarnShade(u, t))) dedup.push(t);
    }
    threadRgbs.length = 0;
    for (const t of dedup) threadRgbs.push(t);
  }
  const detectedThreadRgbs = threadRgbs.slice();

  // Guarantee at least 3 usable high-contrast threads even on monochrome drawings
  const gLum = lum(groundRgb);
  const fallbackThreads = gLum > 0.55
    ? [[0.14, 0.24, 0.42], [0.72, 0.22, 0.20], [0.78, 0.55, 0.16]]
    : [[0.92, 0.87, 0.72], [0.82, 0.34, 0.26], [0.85, 0.64, 0.24]];

  for (const fb of fallbackThreads) {
    if (threadRgbs.length >= 3) break;
    if (!threadRgbs.some((t) => Math.sqrt(rgbDistSq(t, fb)) < 0.16)) {
      threadRgbs.push(fb);
    }
  }

  const nearest = findNearestPalette(groundRgb, threadRgbs);
  const groundHex = rgbToHex(groundRgb);
  const threadHexes = threadRgbs.map(rgbToHex);

  return {
    ground: groundHex,
    paneGround: groundHex,
    threads: threadHexes,
    groundRgb,
    threadRgbs,
    detectedThreadRgbs,
    nearestPaletteId: nearest.id,
    nearestNameZh: nearest.nameZh,
    nearestNameEn: nearest.nameEn
  };
}

/**
 * 3. Analyze upper & lower border strips (top 22% and bottom 22%) to identify
 *    the closest traditional Li brocade border band pattern.
 */
function detectBorderBand(rgba, w, h, groundRgb) {
  const stripH = Math.max(8, Math.floor(h * 0.22));
  const strips = [
    { y0: 0, y1: stripH },
    { y0: h - stripH, y1: h }
  ];

  let fgCount = 0;
  let totalCount = 0;
  let hTransitions = 0;
  let vTransitions = 0;
  let diagTransitions = 0;
  const colProfile = new Float32Array(w);

  const isFgAt = (x, y) => {
    const i = (y * w + x) * 4;
    if (rgba[i + 3] < 80) return 0;
    const rgb = [rgba[i] / 255, rgba[i + 1] / 255, rgba[i + 2] / 255];
    return Math.sqrt(rgbDistSq(rgb, groundRgb)) > 0.20 ? 1 : 0;
  };

  for (const st of strips) {
    for (let y = st.y0; y < st.y1; y++) {
      for (let x = 0; x < w; x++) {
        const cur = isFgAt(x, y);
        fgCount += cur;
        totalCount++;
        colProfile[x] += cur;
        if (x + 1 < w && cur !== isFgAt(x + 1, y)) hTransitions++;
        if (y + 1 < st.y1 && cur !== isFgAt(x, y + 1)) vTransitions++;
        if (x + 1 < w && y + 1 < st.y1 && cur !== isFgAt(x + 1, y + 1)) diagTransitions++;
      }
    }
  }

  const density = totalCount > 0 ? fgCount / totalCount : 0;
  const detected = density >= 0.06 && density <= 0.85;

  // Estimate dominant horizontal repeat period via normalized autocorrelation
  let meanP = 0;
  for (let x = 0; x < w; x++) meanP += colProfile[x];
  meanP /= Math.max(1, w);
  let bestLag = 8;
  let bestCorr = -1;
  const maxLag = Math.min(Math.floor(w * 0.35), 26);
  for (let lag = 4; lag <= maxLag; lag++) {
    let num = 0, d1 = 0, d2 = 0;
    for (let x = 0; x < w - lag; x++) {
      const a = colProfile[x] - meanP;
      const b = colProfile[x + lag] - meanP;
      num += a * b;
      d1 += a * a;
      d2 += b * b;
    }
    const corr = (d1 > 1e-6 && d2 > 1e-6) ? num / Math.sqrt(d1 * d2) : 0;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  // Classify border geometry into one of the 8 built-in Li bands
  let bandId = 'crosses';
  if (!detected) {
    bandId = 'crosses';
  } else {
    const hvRatio = hTransitions / Math.max(1, vTransitions);
    const diagRatio = diagTransitions / Math.max(1, (hTransitions + vTransitions) * 0.5);
    if (density > 0.44 && bestLag >= 11) bandId = 'diamondchain';
    else if (diagRatio > 1.08 && hvRatio > 1.15) bandId = 'zigzag';
    else if (diagRatio > 1.04 && density > 0.28) bandId = 'lattice';
    else if (hvRatio < 0.78) bandId = 'road';
    else if (bestLag >= 13 && density > 0.22) bandId = 'mountain';
    else if (bestLag <= 7 && density > 0.24) bandId = 'chevrons';
    else if (density < 0.18) bandId = 'flowers';
    else bandId = 'crosses';
  }

  const meta = BAND_NAMES[bandId] || BAND_NAMES.crosses;
  return {
    bandId,
    nameZh: meta.zh,
    nameEn: meta.en,
    detected,
    density,
    periodPx: bestLag,
    reasonZh: detected
      ? `已在上下边缘检测到花带节奏，自动匹配为「${meta.zh}」（可随时切换）`
      : `照片未包含明显边缘花带，默认搭配「${meta.zh}」（可点选其他花带）`,
    reasonEn: detected
      ? `Border rhythm detected along edges — matched to "${meta.en}" (tap to change)`
      : `No strong border band found in frame — suggested "${meta.en}" (tap to change)`
  };
}

/**
 * Crop either the central middle-pane region ('brocade' swatch mode) or full square ('motif' mode).
 */
function cropRgbaRegion(rgba, w, h, cropMode = 'motif') {
  if (cropMode !== 'brocade') {
    return { data: rgba, width: w, height: h };
  }
  // Extract central 60% vertical x 70% horizontal window so border bands don't bleed into the motif
  const y0 = Math.floor(h * 0.20);
  const y1 = Math.ceil(h * 0.80);
  const x0 = Math.floor(w * 0.15);
  const x1 = Math.ceil(w * 0.85);
  const cw = Math.max(8, x1 - x0);
  const ch = Math.max(8, y1 - y0);
  const out = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const si = ((y0 + y) * w + (x0 + x)) * 4;
      const di = (y * cw + x) * 4;
      out[di] = rgba[si];
      out[di + 1] = rgba[si + 1];
      out[di + 2] = rgba[si + 2];
      out[di + 3] = rgba[si + 3];
    }
  }
  return { data: out, width: cw, height: ch };
}

/**
 * Evaluate a motif grid for gentle, everyday-friendly weave feedback.
 */
function evaluateMotifWeavability(grid) {
  let bricks = 0;
  let maxColorsRow = 0;
  let maxIsolated = 0;
  const pinzi = !!grid.nativePinzi;

  for (let r = 0; r < grid.h; r++) {
    const row = grid.rows[r];
    const seen = new Set();
    const maxC = (pinzi && (r & 1) === 1) ? (grid.w - 1) : grid.w;
    for (let c = 0; c < maxC; c++) {
      const v = row[c];
      if (v > 0) {
        bricks++;
        seen.add(v);
        let n = 0;
        if (c > 0 && row[c - 1] > 0) n++;
        if (c + 1 < maxC && row[c + 1] > 0) n++;
        if (pinzi) {
          const d = (r & 1) === 1 ? 1 : -1;
          for (const rr of [r - 1, r + 1]) {
            if (rr >= 0 && rr < grid.h) {
              if (grid.rows[rr][c] > 0) n++;
              if (c + d >= 0 && c + d < grid.w && grid.rows[rr][c + d] > 0) n++;
            }
          }
        } else {
          if (r > 0 && grid.rows[r - 1][c] > 0) n++;
          if (r + 1 < grid.h && grid.rows[r + 1][c] > 0) n++;
        }
        if (n === 0) maxIsolated++;
      }
    }
    if (seen.size > maxColorsRow) maxColorsRow = seen.size;
  }

  let level = 'good';
  let labelZh = '很好织 · 品字对齐';
  let labelEn = 'Pinzi Ready';
  if (bricks < 6) {
    level = 'warn';
    labelZh = '画面偏空 · 可调低抠背景阈值';
    labelEn = 'Very sparse — lower cutoff';
  } else if (maxIsolated > Math.max(8, Math.round(bricks * 0.045)) || maxColorsRow > 5) {
    level = 'hint';
    labelZh = '细节偏碎 · 建议开启智能降噪';
    labelEn = 'Busy dots — try Despeckle';
  }

  return { bricks, maxColorsRow, maxIsolated, level, labelZh, labelEn };
}

function despeckleGrid(grid) {
  const { w, h, rows } = grid;
  const pinzi = !!grid.nativePinzi;
  const out = rows.map((r) => new Uint8Array(r));
  for (let r = 0; r < h; r++) {
    const maxC = (pinzi && (r & 1) === 1) ? (w - 1) : w;
    for (let c = 0; c < maxC; c++) {
      if (rows[r][c] === 0) continue;
      let neighbors = 0;
      if (pinzi) {
        if (c > 0 && rows[r][c - 1] > 0) neighbors++;
        if (c + 1 < maxC && rows[r][c + 1] > 0) neighbors++;
        const d = (r & 1) === 1 ? 1 : -1;
        for (const rr of [r - 1, r + 1]) {
          if (rr >= 0 && rr < h) {
            if (rows[rr][c] > 0) neighbors++;
            if (c + d >= 0 && c + d < w && rows[rr][c + d] > 0) neighbors++;
          }
        }
      } else {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const rr = r + dr, cc = c + dc;
            if (rr >= 0 && rr < h && cc >= 0 && cc < w && rows[rr][cc] > 0) neighbors++;
          }
        }
      }
      if (neighbors === 0) out[r][c] = 0;
    }
  }
  return { w, h, rows: out, nativePinzi: pinzi };
}

function countCellNeighbors(rows, w, h, r, c, pinzi) {
  const maxC = (pinzi && (r & 1) === 1) ? (w - 1) : w;
  let n = 0;
  if (c > 0 && rows[r][c - 1] > 0) n++;
  if (c + 1 < maxC && rows[r][c + 1] > 0) n++;
  if (pinzi) {
    const d = (r & 1) === 1 ? 1 : -1;
    for (const rr of [r - 1, r + 1]) {
      if (rr >= 0 && rr < h) {
        if (rows[rr][c] > 0) n++;
        if (c + d >= 0 && c + d < w && rows[rr][c + d] > 0) n++;
      }
    }
  } else {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < h && cc >= 0 && cc < w && rows[rr][cc] > 0) n++;
      }
    }
  }
  return n;
}

/**
 * Measure inherent bilateral (L/R) and vertical (T/B) symmetry of an extracted motif grid.
 * Returns { lrScore, tbScore, suggested: 'quad' | 'lr' | 'none' }.
 */
function detectInherentSymmetry(grid) {
  if (!grid || !Array.isArray(grid.rows) || grid.w < 5 || grid.h < 5) {
    return { lrScore: 0, tbScore: 0, suggested: 'none' };
  }
  const { w, h, rows } = grid;
  const pinzi = !!grid.nativePinzi;
  let lrInter = 0, lrUnion = 0;
  let tbInter = 0, tbUnion = 0;

  for (let r = 0; r < h; r++) {
    const maxC = (pinzi && (r & 1) === 1) ? (w - 1) : w;
    for (let c = 0; c < Math.floor(maxC / 2); c++) {
      const a = rows[r][c] > 0;
      const b = rows[r][maxC - 1 - c] > 0;
      if (a || b) {
        lrUnion++;
        if (a && b) lrInter++;
      }
    }
  }

  const maxR = (pinzi && (h & 1) === 0) ? (h - 2) : (h - 1);
  for (let r = 0; r < Math.floor((maxR + 1) / 2); r++) {
    const mr = maxR - r;
    const maxC = (pinzi && (r & 1) === 1) ? (w - 1) : w;
    for (let c = 0; c < maxC; c++) {
      const a = rows[r][c] > 0;
      const b = rows[mr][c] > 0;
      if (a || b) {
        tbUnion++;
        if (a && b) tbInter++;
      }
    }
  }

  // Dice similarity (2*inter / (inter + union)) is intuitive: 1.0 = exact symmetry
  const lrScore = lrUnion > 6 ? (2 * lrInter) / (lrInter + lrUnion) : 0;
  const tbScore = tbUnion > 6 ? (2 * tbInter) / (tbInter + tbUnion) : 0;
  let suggested = 'none';
  if (lrScore >= 0.72 && tbScore >= 0.72) suggested = 'quad';
  else if (lrScore >= 0.64) suggested = 'lr';
  return { lrScore, tbScore, suggested };
}

/**
 * Consensus left-right symmetrization: heals single-side lighting/shadow dropouts
 * by keeping bricks present on both halves OR solidly connected (>= 2 neighbours) on one side,
 * while discarding isolated 1-brick dust.
 */
function mirrorGridX(grid) {
  const { w, h, rows } = grid;
  const pinzi = !!grid.nativePinzi;
  const out = rows.map((r) => new Uint8Array(r));
  for (let r = 0; r < h; r++) {
    const maxC = (pinzi && (r & 1) === 1) ? (w - 1) : w;
    const half = Math.floor(maxC / 2);
    for (let c = 0; c < half; c++) {
      const mc = maxC - 1 - c;
      const vl = rows[r][c];
      const vr = rows[r][mc];
      let val = 0;
      if (vl > 0 && vr > 0) {
        val = vl;
      } else if (vl > 0) {
        val = countCellNeighbors(rows, w, h, r, c, pinzi) >= 2 ? vl : 0;
      } else if (vr > 0) {
        val = countCellNeighbors(rows, w, h, r, mc, pinzi) >= 2 ? vr : 0;
      }
      out[r][c] = val;
      out[r][mc] = val;
    }
    if (pinzi && (r & 1) === 1) out[r][w - 1] = 0;
  }
  return { w, h, rows: out, nativePinzi: pinzi };
}

/**
 * 4-way (L/R + T/B) consensus symmetrization for diamonds, stars & medallions,
 * strictly preserving Pinzi even/odd row parity.
 */
function mirrorGridQuad(grid) {
  const lr = mirrorGridX(grid);
  const { w, h, rows } = lr;
  const pinzi = !!lr.nativePinzi;
  const out = rows.map((r) => new Uint8Array(r));
  const maxR = (pinzi && (h & 1) === 0) ? (h - 2) : (h - 1);
  for (let r = 0; r < Math.floor((maxR + 1) / 2); r++) {
    const mr = maxR - r;
    const maxC = (pinzi && (r & 1) === 1) ? (w - 1) : w;
    for (let c = 0; c < maxC; c++) {
      const vt = rows[r][c];
      const vb = rows[mr][c];
      let val = 0;
      if (vt > 0 && vb > 0) {
        val = vt;
      } else if (vt > 0) {
        val = countCellNeighbors(rows, w, h, r, c, pinzi) >= 2 ? vt : 0;
      } else if (vb > 0) {
        val = countCellNeighbors(rows, w, h, mr, c, pinzi) >= 2 ? vb : 0;
      }
      out[r][c] = val;
      out[mr][c] = val;
    }
  }
  return { w, h, rows: out, nativePinzi: pinzi };
}

/**
 * Strip empty outer rows/columns from a motif or doodle grid so weaving into
 * fabric never leaves excessive blank margins, while preserving Pinzi row parity.
 */
function trimMotifGrid(grid, pad = 0) {
  if (!grid || !Array.isArray(grid.rows) || !grid.w || !grid.h) return grid;
  const { w, h, rows } = grid;
  const pinzi = !!grid.nativePinzi;
  let rLo = h, rHi = -1, xLo = w + 1, xHi = -1;

  for (let r = 0; r < h; r++) {
    const row = rows[r];
    const isOdd = pinzi && (r & 1) === 1;
    const maxC = isOdd ? (w - 1) : w;
    const off = isOdd ? 0.5 : 0;
    for (let c = 0; c < maxC; c++) {
      if (row[c] > 0) {
        if (r < rLo) rLo = r;
        if (r > rHi) rHi = r;
        if (c + off < xLo) xLo = c + off;
        if (c + off + 1 > xHi) xHi = c + off + 1;
      }
    }
  }
  if (rHi < rLo || xHi <= xLo) return grid; // completely blank

  rLo = Math.max(0, rLo - pad);
  rHi = Math.min(h - 1, rHi + pad);
  let cLo = Math.max(0, Math.floor(xLo) - pad);
  let cHiExcl = Math.min(w, Math.ceil(xHi) + pad);
  // Keep even starting row so Pinzi odd/even brick offsets remain identical
  if (pinzi && (rLo & 1) === 1 && rLo > 0) rLo -= 1;

  const newH = rHi - rLo + 1;
  const newW = Math.max(1, cHiExcl - cLo);

  const outRows = [];
  for (let r = 0; r < newH; r++) {
    const src = rows[rLo + r];
    const dst = new Uint8Array(newW);
    const isOdd = pinzi && (r & 1) === 1;
    const maxCopy = isOdd ? Math.min(newW - 1, w - 1 - cLo) : Math.min(newW, w - cLo);
    for (let c = 0; c < maxCopy; c++) {
      dst[c] = src[cLo + c];
    }
    outRows.push(dst);
  }
  return { w: newW, h: newH, rows: outRows, nativePinzi: pinzi };
}

/**
 * Robust perimeter background estimator (takes median RGB across border pixels).
 */
function estimateBorderBackground(rgba, w, h) {
  const rs = [], gs = [], bs = [];
  const stepX = Math.max(1, Math.floor(w / 24));
  const stepY = Math.max(1, Math.floor(h / 24));
  const pushPx = (x, y) => {
    const i = (y * w + x) * 4;
    if (rgba[i + 3] > 60) {
      rs.push(rgba[i] / 255);
      gs.push(rgba[i + 1] / 255);
      bs.push(rgba[i + 2] / 255);
    }
  };
  for (let x = 0; x < w; x += stepX) { pushPx(x, 0); pushPx(x, h - 1); }
  for (let y = 0; y < h; y += stepY) { pushPx(0, y); pushPx(w - 1, y); }
  if (rs.length === 0) return { rgb: [1, 1, 1], ok: false };
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = Math.floor(rs.length / 2);
  return { rgb: [rs[mid], gs[mid], bs[mid]], ok: true };
}

/**
 * 1D Otsu threshold on normalized [0..1] foreground distance values.
 */
function computeOtsuThreshold(dists) {
  const hist = new Uint32Array(64);
  let total = 0;
  for (let i = 0; i < dists.length; i++) {
    const v = dists[i];
    if (v >= 0) {
      hist[Math.min(63, Math.floor(v * 63))]++;
      total++;
    }
  }
  if (total < 16) return 0.22;
  let sumAll = 0;
  for (let i = 0; i < 64; i++) sumAll += i * hist[i];
  let sumB = 0, wB = 0, bestVar = -1, bestT = 14;
  for (let t = 4; t < 56; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > bestVar) {
      bestVar = between;
      bestT = t;
    }
  }
  return clamp((bestT + 0.5) / 63, 0.12, 0.55);
}

/**
 * Locate tight foreground bounding box inside a binary foreground mask,
 * ignoring sparse edge dust AND stripping solid horizontal framing stripes /
 * beaded border bars touching the very top or bottom of a cropped textile frieze.
 */
function findForegroundBounds(fgMask, w, h, stripEdgeBars = true) {
  const rowCnt = new Uint32Array(h);
  const colCnt = new Uint32Array(w);
  let totalFg = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (fgMask[y * w + x]) {
        rowCnt[y]++;
        colCnt[x]++;
        totalFg++;
      }
    }
  }
  if (totalFg < 6) return { x0: 0, y0: 0, x1: w, y1: h };

  const minRowPx = Math.max(1, Math.floor(w * 0.008));
  const minColPx = Math.max(1, Math.floor(h * 0.008));
  let y0 = 0, y1 = h - 1, x0 = 0, x1 = w - 1;
  while (y0 < h - 1 && rowCnt[y0] < minRowPx) y0++;
  while (y1 > y0 && rowCnt[y1] < minRowPx) y1--;
  while (x0 < w - 1 && colCnt[x0] < minColPx) x0++;
  while (x1 > x0 && colCnt[x1] < minColPx) x1--;

  // Strip solid full-width framing bars / beaded border strips touching the top or bottom edge
  if (stripEdgeBars && (y1 - y0) >= 24) {
    const spanH = y1 - y0 + 1;
    const maxTopStrip = Math.floor(spanH * 0.16);
    const maxBotStrip = Math.floor(spanH * 0.24);

    // Check top edge for a solid horizontal border bar (>= 62% width) followed by a ground trough
    let topBarEnd = -1;
    for (let dy = 0; dy < maxTopStrip; dy++) {
      if (rowCnt[y0 + dy] / w >= 0.62) topBarEnd = y0 + dy;
      else if (topBarEnd >= 0) break;
    }
    if (topBarEnd >= y0) {
      let trough = -1;
      for (let y = topBarEnd + 1; y <= Math.min(y1 - 12, y0 + maxTopStrip + 4); y++) {
        if (rowCnt[y] / w <= 0.44) { trough = y; break; }
      }
      if (trough > y0) y0 = trough;
    }

    // Check bottom edge for a solid horizontal border bar / beaded edge followed by a ground trough
    let botBarStart = -1;
    for (let dy = 0; dy < maxBotStrip; dy++) {
      if (rowCnt[y1 - dy] / w >= 0.62) botBarStart = y1 - dy;
      else if (botBarStart >= 0) break;
    }
    if (botBarStart >= 0 && botBarStart <= y1) {
      let trough = -1;
      for (let y = botBarStart - 1; y >= Math.max(y0 + 12, y1 - maxBotStrip - 4); y--) {
        if (rowCnt[y] / w <= 0.44) { trough = y; break; }
      }
      if (trough >= y0 + 10) y1 = trough;
    }
    // Check left & right outer edges for thin white paper / crop border strips (<= 4% width)
    const spanW = x1 - x0 + 1;
    const maxSideStrip = Math.max(2, Math.floor(spanW * 0.04));
    let leftBarEnd = -1;
    for (let dx = 0; dx < maxSideStrip; dx++) {
      if (colCnt[x0 + dx] / h >= 0.55) leftBarEnd = x0 + dx;
      else if (leftBarEnd >= 0) break;
    }
    if (leftBarEnd >= x0) {
      let trough = -1;
      for (let x = leftBarEnd + 1; x <= Math.min(x1 - 12, x0 + maxSideStrip + 3); x++) {
        if (colCnt[x] / h <= 0.35) { trough = x; break; }
      }
      if (trough > x0) x0 = trough;
    }
    let rightBarStart = -1;
    for (let dx = 0; dx < maxSideStrip; dx++) {
      if (colCnt[x1 - dx] / h >= 0.55) rightBarStart = x1 - dx;
      else if (rightBarStart >= 0) break;
    }
    if (rightBarStart >= 0 && rightBarStart <= x1) {
      let trough = -1;
      for (let x = rightBarStart - 1; x >= Math.max(x0 + 12, x1 - maxSideStrip - 3); x--) {
        if (colCnt[x] / h <= 0.35) { trough = x; break; }
      }
      if (trough >= x0 + 10) x1 = trough;
    }
  }

  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  if (bw < 4 || bh < 4) return { x0: 0, y0: 0, x1: w, y1: h };

  const padX = Math.max(1, Math.round(bw * 0.015));
  const padY = Math.max(1, Math.round(bh * 0.015));
  return {
    x0: Math.max(0, x0 - padX),
    y0: Math.max(0, y0 - padY),
    x1: Math.min(w, x1 + 1 + padX),
    y1: Math.min(h, y1 + 1 + padY)
  };
}

/**
 * Convert an RGBA image into a clean Pinzi / Square brocade motif grid.
 * Uses perceptual redmean color distance + direct nearest-yarn prototype classification
 * against the image's extracted ground and yarn colours, tight foreground & edge-bar
 * auto-trim, full panoramic aspect-aware Pinzi sizing (up to 89 wide so wide friezes
 * never collapse to 11 rows), and center-weighted anti-blobbing brick voting.
 */
function rgbaToMotif(rgba, imgW, imgH, opts = {}) {
  const targetMinor = clamp(opts.gridSize || 29, 13, 55);
  const lattice = opts.lattice || 'pinzi';
  const pinzi = lattice === 'pinzi';
  const numColors = clamp(opts.numColors || 2, 1, 3);
  const cutoff = opts.cutoff !== undefined ? opts.cutoff : 0.32;
  const autoBg = opts.autoBg !== false;
  const autoTrim = opts.autoTrim !== false;
  const preserveAspect = opts.preserveAspect !== false;
  const invert = !!opts.invert;
  const despeckle = opts.despeckle !== false;
  const mirrorX = !!opts.mirrorX;

  // Always analyze the actual cropped region's colour clusters if prototypes weren't supplied
  const localScheme = (!opts.knownGroundRgb || !opts.knownThreadRgbs)
    ? extractColorScheme(rgba, imgW, imgH)
    : null;
  const borderBg = estimateBorderBackground(rgba, imgW, imgH);
  const bg = opts.knownGroundRgb || (localScheme && localScheme.groundRgb) || borderBg.rgb;
  const rawProtos = opts.knownThreadRgbs || (localScheme && localScheme.detectedThreadRgbs) || [];
  const fgProtos = rawProtos.slice(0, numColors);
  const useProtos = autoBg && fgProtos.length > 0;

  // 1. Per-pixel foreground classification & yarn-slot assignment (1..numColors, 0=ground)
  const nPx = imgW * imgH;
  const fgMask = new Uint8Array(nPx);
  const pxSlot = new Uint8Array(nPx);

  if (useProtos) {
    // Slider 0.10..0.75 (0.32 neutral): higher cutoff requires closer match to yarn & further from ground
    const bgFloor = clamp(0.14 + (cutoff - 0.32) * 0.36, 0.06, 0.38);
    const fgBias = clamp(1.04 + (cutoff - 0.32) * 1.20, 0.60, 1.65);

    for (let i = 0; i < nPx; i++) {
      const p = i * 4;
      if (rgba[p + 3] < 60) continue;
      const rgb = [rgba[p] / 255, rgba[p + 1] / 255, rgba[p + 2] / 255];
      const dBg = Math.sqrt(rgbDistSq(rgb, bg));
      let bestK = 0;
      let bestD = Infinity;
      for (let k = 0; k < fgProtos.length; k++) {
        const d = Math.sqrt(rgbDistSq(rgb, fgProtos[k]));
        if (d < bestD) { bestD = d; bestK = k; }
      }
      let isFg = dBg >= bgFloor && (bestD * fgBias < dBg);
      if (invert) isFg = !isFg;
      if (isFg) {
        fgMask[i] = 1;
        pxSlot[i] = numColors === 1 ? 1 : (bestK + 1);
      }
    }
  } else {
    // Fallback for monochrome / manual-luminance mode
    const dists = new Float32Array(nPx);
    for (let i = 0; i < nPx; i++) {
      const p = i * 4;
      if (rgba[p + 3] < 60) { dists[i] = -1; continue; }
      const rgb = [rgba[p] / 255, rgba[p + 1] / 255, rgba[p + 2] / 255];
      dists[i] = autoBg ? Math.sqrt(rgbDistSq(rgb, bg)) : (1 - lum(rgb));
    }
    const otsu = computeOtsuThreshold(dists);
    const pxThresh = clamp(otsu + (cutoff - 0.32) * 0.65, 0.08, 0.65);
    for (let i = 0; i < nPx; i++) {
      if (dists[i] < 0) continue;
      let isFg = dists[i] > pxThresh;
      if (invert) isFg = !isFg;
      if (isFg) {
        fgMask[i] = 1;
        pxSlot[i] = 1;
      }
    }
  }

  // 2. Tight foreground auto-crop (and edge border bar stripping for woven friezes)
  const bounds = autoTrim
    ? findForegroundBounds(fgMask, imgW, imgH, useProtos)
    : { x0: 0, y0: 0, x1: imgW, y1: imgH };
  const bw = Math.max(4, bounds.x1 - bounds.x0);
  const bh = Math.max(4, bounds.y1 - bounds.y0);

  // Measure overall foreground density inside bounds (sparse line-art vs dense woven cloth)
  let fgInBounds = 0;
  for (let y = bounds.y0; y < bounds.y1; y++) {
    for (let x = bounds.x0; x < bounds.x1; x++) {
      if (fgMask[y * imgW + x]) fgInBounds++;
    }
  }
  const fgDensity = fgInBounds / Math.max(1, bw * bh);

  // 3. Panoramic aspect-aware stitch grid: preserve minor-axis detail (never crush wide friezes to 11 rows!)
  let gridW = targetMinor;
  let gridH = targetMinor;
  if (preserveAspect) {
    const aspect = bw / bh;
    if (aspect > 1.12) {
      const clampedAsp = Math.min(aspect, 3.8);
      gridW = Math.min(89, Math.round(targetMinor * clampedAsp));
      gridH = Math.max(15, Math.min(55, Math.round(gridW / clampedAsp)));
    } else if (aspect < 0.89) {
      const clampedAsp = Math.max(aspect, 0.30);
      gridH = Math.min(75, Math.round(targetMinor / clampedAsp));
      gridW = Math.max(15, Math.min(55, Math.round(gridH * clampedAsp)));
    }
  }
  if ((gridW & 1) === 0) gridW = Math.min(89, gridW + 1);
  if ((gridH & 1) === 0) gridH = Math.min(75, gridH + 1);

  // Center-weighted anti-blobbing coverage threshold:
  // Sparse ink drawings (<16% fg) keep thin strokes; woven brocades (~25-65% fg) keep feather gaps crisp!
  const baseCov = fgDensity < 0.16 ? 0.24 : 0.44;
  const minCoverage = clamp(baseCov + (cutoff - 0.32) * 0.55, 0.14, 0.72);
  const rows = [];

  for (let r = 0; r < gridH; r++) {
    const off = pinzi ? 0.5 * (r & 1) : 0;
    const maxC = (pinzi && (r & 1) === 1) ? (gridW - 1) : gridW;
    const fy0 = bounds.y0 + ((gridH - 1 - r) / gridH) * bh;
    const fy1 = bounds.y0 + ((gridH - r) / gridH) * bh;
    const y0 = Math.max(bounds.y0, Math.floor(fy0));
    const y1 = Math.min(bounds.y1, Math.max(y0 + 1, Math.ceil(fy1)));
    const cy = 0.5 * (fy0 + fy1);
    const halfH = Math.max(0.5, 0.5 * (fy1 - fy0));
    const row = new Uint8Array(gridW);

    for (let c = 0; c < maxC; c++) {
      const fx0 = bounds.x0 + ((c + off) / gridW) * bw;
      const fx1 = bounds.x0 + ((c + 1 + off) / gridW) * bw;
      const x0 = Math.max(bounds.x0, Math.floor(fx0));
      const x1 = Math.min(bounds.x1, Math.max(x0 + 1, Math.ceil(fx1)));
      const cx = 0.5 * (fx0 + fx1);
      const halfW = Math.max(0.5, 0.5 * (fx1 - fx0));

      let fgWt = 0, totWt = 0;
      const slotVotes = [0, 0, 0, 0];
      for (let y = y0; y < y1; y++) {
        const dy = Math.abs((y + 0.5) - cy) / halfH;
        const wy = Math.max(0.25, 1.45 - 0.95 * dy);
        for (let x = x0; x < x1; x++) {
          const dx = Math.abs((x + 0.5) - cx) / halfW;
          const wt = wy * Math.max(0.25, 1.45 - 0.95 * dx);
          const idx = y * imgW + x;
          totWt += wt;
          if (fgMask[idx]) {
            fgWt += wt;
            slotVotes[pxSlot[idx] || 1] += wt;
          }
        }
      }

      if (totWt > 0 && (fgWt / totWt) >= minCoverage) {
        if (numColors === 1) {
          row[c] = 1;
        } else {
          let bestS = 1, bestV = -1;
          for (let s = 1; s <= numColors; s++) {
            if (slotVotes[s] > bestV) { bestV = slotVotes[s]; bestS = s; }
          }
          row[c] = bestS;
        }
      }
    }
    rows.push(row);
  }

  let grid = { w: gridW, h: gridH, rows, nativePinzi: pinzi };
  const detectedSymmetry = detectInherentSymmetry(grid);
  const symMode = opts.symmetryMode || (mirrorX ? 'lr' : 'none');
  if (symMode === 'quad') grid = mirrorGridQuad(grid);
  else if (symMode === 'lr') grid = mirrorGridX(grid);
  if (despeckle) grid = despeckleGrid(grid);

  return {
    ...grid,
    trimRect: bounds,
    detectedSymmetry,
    stats: evaluateMotifWeavability(grid)
  };
}

/**
 * Full 3-Part Brocade Photo Analyzer:
 * extracts Colour Scheme + Border Band + Central Pinzi Motif in one pass.
 */
function analyzeTextilePhoto(rgba, w, h, opts = {}) {
  const colorScheme = extractColorScheme(rgba, w, h);
  setPhotoPalette(colorScheme);
  const borderBand = detectBorderBand(rgba, w, h, colorScheme.groundRgb);
  const cropMode = opts.cropMode || (borderBand.detected ? 'brocade' : 'motif');
  const cropped = cropRgbaRegion(rgba, w, h, cropMode);
  const activePalId = opts.usePhotoColors === false
    ? (opts.palette || colorScheme.nearestPaletteId)
    : 'photo';

  const motif = rgbaToMotif(cropped.data, cropped.width, cropped.height, {
    ...opts,
    palette: activePalId,
    knownGroundRgb: colorScheme.groundRgb,
    knownThreadRgbs: colorScheme.detectedThreadRgbs
  });

  return {
    colorScheme,
    borderBand,
    cropMode,
    croppedRgba: cropped,
    motif
  };
}

function parseMotifFile(text, filename = 'motif.txt', maxSize = 21) {
  const lower = (filename || '').toLowerCase();

  if (lower.endsWith('.json') || text.trim().startsWith('{')) {
    try {
      const obj = JSON.parse(text);
      const src = obj.rows ? obj : (obj.figures ? Object.values(obj.figures)[0] : null);
      if (src && Array.isArray(src.rows)) {
        const w = src.w || 15;
        const h = src.h || src.rows.length;
        const rows = src.rows.map((line) => {
          const arr = new Uint8Array(w);
          if (typeof line === 'string' && line.includes(':')) {
            let col = 0;
            for (const part of line.split(',')) {
              const [s, cnt] = part.split(':').map(Number);
              if (!isNaN(s) && !isNaN(cnt)) {
                for (let k = 0; k < cnt && col < w; k++, col++) arr[col] = s;
              }
            }
          } else if (Array.isArray(line)) {
            for (let c = 0; c < Math.min(w, line.length); c++) arr[c] = Number(line[c]) || 0;
          }
          return arr;
        });
        const grid = { w, h, rows, nativePinzi: !!src.nativePinzi };
        return { ...grid, stats: evaluateMotifWeavability(grid), sourceType: 'json' };
      }
    } catch (e) {}
  }

  if (lower.endsWith('.wif') || text.includes('[WIF]')) {
    const sections = {};
    let cur = null;
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith(';')) continue;
      if (line.startsWith('[') && line.endsWith(']')) {
        cur = line.slice(1, -1).toUpperCase();
        sections[cur] = {};
      } else if (cur && line.includes('=')) {
        const eq = line.indexOf('=');
        sections[cur][line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
      }
    }
    const threading = sections.THREADING || {};
    const liftplan = sections.LIFTPLAN || {};
    const weftColors = sections['WEFT COLORS'] || {};
    const defaultWeft = (sections.WEFT && sections.WEFT.Color) || '1';
    const nEnds = Math.min(maxSize * 2, Number((sections.WARP && sections.WARP.Threads) || 32));
    const nPicks = Number((sections.WEFT && sections.WEFT.Threads) || 0);

    const patternRows = [];
    const colMap = new Map();
    let nextSlot = 1;
    for (let p = 1; p <= nPicks && patternRows.length < maxSize; p++) {
      const wc = weftColors[String(p)] || defaultWeft;
      if (wc === defaultWeft) continue;
      if (!colMap.has(wc)) colMap.set(wc, Math.min(3, nextSlot++));
      const slot = colMap.get(wc);
      const lifted = new Set((liftplan[String(p)] || '').split(',').map((s) => s.trim()).filter(Boolean));
      const row = new Uint8Array(Math.ceil(nEnds / 2));
      for (let c = 0; c < row.length; c++) {
        const g1 = String(c * 2 + 1);
        const s1 = threading[g1];
        if (s1 && !lifted.has(s1)) row[c] = slot;
      }
      patternRows.push(row);
    }
    if (patternRows.length > 0) {
      const w = Math.min(maxSize, patternRows[0].length);
      const h = patternRows.length;
      const rows = patternRows.map((r) => r.slice(0, w));
      const grid = { w, h, rows, nativePinzi: false };
      return { ...grid, stats: evaluateMotifWeavability(grid), sourceType: 'wif' };
    }
  }

  const lines = text.split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'));

  const parsed = lines.map((line) => {
    const tokens = line.includes(',')
      ? line.split(',').map((t) => t.trim())
      : line.replace(/\s+/g, '').split('');
    return tokens.map((ch) => {
      if (ch === '1' || ch === '#' || ch === 'X' || ch === 'x') return 1;
      if (ch === '2' || ch === '*' || ch === 'O' || ch === 'o') return 2;
      if (ch === '3' || ch === '+' || ch === '@') return 3;
      const num = Number(ch);
      if (!isNaN(num) && num >= 1 && num <= 3) return num;
      return 0;
    });
  }).slice(0, maxSize);

  const h = Math.max(1, parsed.length);
  const w = Math.min(maxSize, Math.max(1, ...parsed.map((r) => r.length)));
  const rows = [];
  for (let r = 0; r < h; r++) {
    const src = parsed[h - 1 - r];
    const row = new Uint8Array(w);
    for (let c = 0; c < Math.min(w, src.length); c++) row[c] = src[c];
    rows.push(row);
  }
  const grid = { w, h, rows, nativePinzi: false };
  return { ...grid, stats: evaluateMotifWeavability(grid), sourceType: 'txt' };
}

/**
 * Built-in sample bitmaps, including 'swatch' (full Li brocade swatch with top/bottom
 * border bands + central diamond motif + indigo/red/gold colour scheme).
 */
function generateSampleBitmap(sampleId, size = 96) {
  const data = new Uint8ClampedArray(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      let r = 246, g = 242, b = 234;

      if (sampleId === 'swatch') {
        // Traditional indigo Li brocade swatch with top/bottom zigzag/diamond bands + centre motif
        r = 32; g = 62; b = 96; // indigo ground
        const inBand = y < size * 0.21 || y > size * 0.79;
        const onRule = Math.abs(y - size * 0.21) < 2 || Math.abs(y - size * 0.79) < 2;
        if (onRule) {
          r = 236; g = 216; b = 152; // cream framing thread
        } else if (inBand) {
          const by = y < size * 0.5 ? (y - size * 0.105) : (y - size * 0.895);
          const u = ((x % 14) - 7);
          const d = Math.abs(u) + Math.abs(by);
          if (Math.abs(d - 5) <= 1.3) { r = 212; g = 68; b = 56; }
          else if (d < 2.6) { r = 238; g = 200; b = 96; }
        } else {
          // Central lotus/kapok diamond motif
          const nx = (x - cx) / (size * 0.26);
          const ny = (y - cy) / (size * 0.24);
          const md = Math.abs(nx) + Math.abs(ny);
          if (md < 0.28) { r = 242; g = 198; b = 78; }
          else if (md < 0.62 && md > 0.42) { r = 216; g = 68; b = 56; }
          else if (md < 0.92 && md > 0.76) { r = 238; g = 224; b = 178; }
          else if (Math.abs(nx) < 0.10 && Math.abs(ny) < 0.92) { r = 238; g = 224; b = 178; }
          else if (Math.abs(ny) < 0.10 && Math.abs(nx) < 0.92) { r = 238; g = 224; b = 178; }
        }
      } else {
        const nx = (x - cx) / (size * 0.44);
        const ny = (y - cy) / (size * 0.44);
        if (sampleId === 'kapok') {
          const ang = Math.atan2(ny + 0.08, nx);
          const rad = Math.hypot(nx, ny + 0.08);
          const petal = 0.56 + 0.34 * Math.cos(5 * ang - Math.PI / 2);
          if (rad < 0.22) { r = 232; g = 180; b = 36; }
          else if (rad < petal && ny < 0.62) { r = 204; g = 46; b = 42; }
          else if (Math.abs(nx) < 0.09 && ny >= 0.45 && ny < 0.96) { r = 62; g = 128; b = 78; }
        } else if (sampleId === 'gecko') {
          const body = (nx * nx) / 0.035 + ((ny + 0.05) * (ny + 0.05)) / 0.22 < 1;
          const head = (nx * nx) / 0.04 + ((ny + 0.62) * (ny + 0.62)) / 0.045 < 1;
          const tail = Math.abs(nx - 0.14 * Math.sin((ny - 0.35) * 6)) < 0.06 && ny > 0.32 && ny < 0.95;
          const fArm = Math.abs(Math.abs(nx) - (0.18 + Math.max(0, -ny - 0.15) * 0.9)) < 0.075 && ny > -0.58 && ny < -0.12;
          const bLeg = Math.abs(Math.abs(nx) - (0.18 + Math.max(0, ny - 0.15) * 0.85)) < 0.075 && ny > 0.10 && ny < 0.52;
          if (body || head || tail || fArm || bLeg) { r = 32; g = 42; b = 64; }
          if (Math.hypot(nx, ny + 0.05) < 0.10) { r = 218; g = 148; b = 40; }
        } else {
          const ax = Math.abs(nx);
          const upperWing = Math.hypot((ax - 0.44) * 1.1, (ny + 0.28) * 1.1) < 0.44;
          const lowerWing = Math.hypot((ax - 0.34) * 1.2, (ny - 0.34) * 1.2) < 0.34;
          const torso = ax < 0.08 && ny > -0.55 && ny < 0.58;
          const ant = Math.abs(ax - (0.08 + Math.max(0, -ny - 0.48) * 0.6)) < 0.045 && ny < -0.45 && ny > -0.88;
          if (upperWing || lowerWing) {
            r = 186; g = 58; b = 62;
            if (Math.hypot(ax - 0.46, ny + 0.28) < 0.15) { r = 238; g = 196; b = 78; }
          }
          if (torso || ant) { r = 38; g = 88; b = 112; }
        }
      }

      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}

module.exports = {
  analyzePhotoQuality,
  extractColorScheme,
  detectBorderBand,
  cropRgbaRegion,
  analyzeTextilePhoto,
  rgbaToMotif,
  trimMotifGrid,
  parseMotifFile,
  generateSampleBitmap,
  evaluateMotifWeavability,
  despeckleGrid,
  detectInherentSymmetry,
  mirrorGridX,
  mirrorGridQuad
};
