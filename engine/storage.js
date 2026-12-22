// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/storage.js — On-device interruption recovery, recent works/motifs,
// doodle draft persistence, and compact URL-safe custom-motif sharing codec.

const KEY_STUDIO = 'librocade_studio_v1';
const KEY_RECENTS = 'librocade_recents_v1';
const KEY_RECENT_MOTIFS = 'librocade_recent_motifs_v1';
const KEY_DOODLE = 'librocade_doodle_v1';
const KEY_FLAGS = 'librocade_flags_v1';
const KEY_MOTIF_UNITS = 'librocade_motif_units_v1';
const KEY_ARCHIVE_WORKS = 'librocade_archive_works_v1';

const MAX_RECENTS = 6;
const MAX_RECENT_MOTIFS = 8;
const MAX_MOTIF_UNITS = 12;
const MAX_ARCHIVE_WORKS = 24;

const VISIBILITY_OPTIONS = [
  { id: 'private', nameZh: '私密存档', nameEn: 'Private', descZh: '仅自己可见与编辑', descEn: 'Visible only to you' },
  { id: 'public_free', nameZh: '公益公开', nameEn: 'Public Free', descZh: '公开展示，遵循 AGPLv3 免费溯源共享', descEn: 'Public showcase, free under AGPLv3 attribution' },
  { id: 'public_paid', nameZh: '付费公开', nameEn: 'Public Paid', descZh: '公开预览，支持按标价申请商业/织造授权', descEn: 'Public preview with listed commercial license fee' }
];
const B64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function safeGet(key) {
  try {
    if (typeof wx !== 'undefined' && typeof wx.getStorageSync === 'function') {
      const val = wx.getStorageSync(key);
      if (val === '' || val === undefined || val === null) return null;
      return typeof val === 'string' ? JSON.parse(val) : val;
    }
  } catch (e) {}
  return null;
}

const MAX_GRID_DIM = 181;

function safeSet(key, value) {
  try {
    if (typeof wx !== 'undefined' && typeof wx.setStorageSync === 'function') {
      const json = JSON.stringify(value);
      if (json.length > 256 * 1024) return false;
      wx.setStorageSync(key, json);
      return true;
    }
  } catch (e) {}
  return false;
}

function encodeRowRle(row) {
  const n = row.length;
  let hasFg = false;
  for (let i = 0; i < n; i++) {
    if (row[i] > 0) { hasFg = true; break; }
  }
  if (!hasFg) return '';
  const parts = [];
  let i = 0;
  while (i < n) {
    const v = Math.max(0, Math.min(5, row[i] || 0));
    let j = i + 1;
    while (j < n && Math.max(0, Math.min(5, row[j] || 0)) === v) j++;
    parts.push(`${v}:${j - i}`);
    i = j;
  }
  return parts.join(',');
}

function decodeRowRle(raw, width) {
  const arr = new Uint8Array(width);
  if (!raw) return arr;
  if (typeof raw === 'string') {
    if (raw.indexOf(':') >= 0) {
      let col = 0;
      const parts = raw.split(',');
      for (let i = 0; i < parts.length && col < width; i++) {
        const sep = parts[i].indexOf(':');
        if (sep < 0) continue;
        const v = Math.max(0, Math.min(5, parseInt(parts[i].slice(0, sep), 10) || 0));
        const cnt = Math.max(0, parseInt(parts[i].slice(sep + 1), 10) || 0);
        const end = Math.min(width, col + cnt);
        if (v > 0) {
          for (let c = col; c < end; c++) arr[c] = v;
        }
        col = end;
      }
      return arr;
    }
    for (let c = 0; c < width && c < raw.length; c++) {
      const v = raw.charCodeAt(c) - 48;
      arr[c] = Math.max(0, Math.min(5, isNaN(v) ? 0 : v));
    }
    return arr;
  }
  for (let c = 0; c < width && c < raw.length; c++) {
    const v = Number(raw[c]);
    arr[c] = Math.max(0, Math.min(5, isNaN(v) ? 0 : v));
  }
  return arr;
}

function serializeMotif(motif) {
  if (!motif || !Array.isArray(motif.rows) || !motif.w || !motif.h) return null;
  if (motif.w > MAX_GRID_DIM || motif.h > MAX_GRID_DIM) return null;
  return {
    w: motif.w,
    h: motif.h,
    nativePinzi: !!motif.nativePinzi,
    nameZh: motif.nameZh || '我的纹样',
    nameEn: motif.nameEn || 'My Motif',
    creator: motif.creator ? String(motif.creator).slice(0, 24) : '',
    primaryCat: motif.primaryCat || 'innovative',
    subCat: motif.subCat || 'innovative_original',
    rle: true,
    rows: motif.rows.map((r) => encodeRowRle(r))
  };
}

function deserializeMotif(raw) {
  if (!raw || !Array.isArray(raw.rows) || !raw.w || !raw.h) return null;
  const w = Math.max(1, Math.min(MAX_GRID_DIM, parseInt(raw.w, 10) || 0));
  const h = Math.max(1, Math.min(MAX_GRID_DIM, parseInt(raw.h, 10) || 0));
  if (raw.rows.length !== h) return null;
  const rows = raw.rows.map((r) => decodeRowRle(r, w));
  return {
    w,
    h,
    nativePinzi: !!raw.nativePinzi,
    nameZh: raw.nameZh || '我的纹样',
    nameEn: raw.nameEn || 'My Motif',
    creator: raw.creator ? String(raw.creator).slice(0, 24) : '',
    primaryCat: raw.primaryCat || 'innovative',
    subCat: raw.subCat || 'innovative_original',
    rows
  };
}

/**
 * Encode a small custom motif (up to 21x21, 2 bits/cell) into a compact URL-safe token
 * so hand-drawn Pinzi doodles survive WeChat chat card sharing intact.
 * Format: "<w>x<h><p|s>_<6-bit-packed-base64url>" (e.g. 13x13 -> 64 chars).
 */
function encodeCustomMotif(motif) {
  if (!motif || !Array.isArray(motif.rows) || !motif.w || !motif.h) return '';
  const w = motif.w;
  const h = motif.h;
  if (w < 3 || h < 3 || w > 21 || h > 21 || motif.rows.length !== h) return '';
  const total = w * h;
  let out = `${w}x${h}${motif.nativePinzi ? 'p' : 's'}_`;
  let idx = 0;
  let nonZero = 0;
  while (idx < total) {
    let bits = 0;
    for (let k = 0; k < 3; k++) {
      let v = 0;
      if (idx < total) {
        const r = Math.floor(idx / w);
        const c = idx % w;
        v = (motif.rows[r] && motif.rows[r][c]) ? (motif.rows[r][c] & 3) : 0;
        if (v > 0) nonZero++;
      }
      bits = (bits << 2) | v;
      idx++;
    }
    out += B64URL[bits];
  }
  if (nonZero === 0) return '';
  return out;
}

/**
 * Decode a compact URL-safe custom motif token created by encodeCustomMotif().
 */
function decodeCustomMotif(token) {
  if (!token || typeof token !== 'string') return null;
  const m = /^(\d{1,2})x(\d{1,2})([ps])_([A-Za-z0-9\-_]+)$/.exec(token.trim());
  if (!m) return null;
  const w = parseInt(m[1], 10);
  const h = parseInt(m[2], 10);
  const nativePinzi = m[3] === 'p';
  const payload = m[4];
  if (w < 3 || h < 3 || w > 21 || h > 21) return null;
  const total = w * h;
  const expectedLen = Math.ceil(total / 3);
  if (payload.length !== expectedLen) return null;

  const rows = Array.from({ length: h }, () => new Uint8Array(w));
  let idx = 0;
  for (let i = 0; i < payload.length; i++) {
    const bits = B64URL.indexOf(payload[i]);
    if (bits < 0) return null;
    const vals = [(bits >> 4) & 3, (bits >> 2) & 3, bits & 3];
    for (let k = 0; k < 3 && idx < total; k++, idx++) {
      rows[Math.floor(idx / w)][idx % w] = vals[k];
    }
  }
  return {
    w,
    h,
    nativePinzi,
    rows,
    nameZh: '好友手绘纹',
    nameEn: 'Shared Doodle'
  };
}

function saveStudioState(state) {
  if (!state || !state.design) return false;
  const payload = {
    v: 1,
    savedAt: Date.now(),
    lang: state.lang === 'en' ? 'en' : 'zh',
    careMode: state.careMode === undefined ? null : state.careMode,
    design: { ...state.design },
    customMotif: serializeMotif(state.customMotif),
    photoPalette: state.photoPalette || null,
    postcard: state.postcard || null,
    viewMode: state.viewMode || 'face',
    zoomLevel: state.zoomLevel || 'full'
  };
  return safeSet(KEY_STUDIO, payload);
}

function loadStudioState() {
  const raw = safeGet(KEY_STUDIO);
  if (!raw || raw.v !== 1 || !raw.design) return null;
  return {
    savedAt: raw.savedAt || 0,
    lang: raw.lang === 'en' ? 'en' : (raw.lang === 'zh' ? 'zh' : null),
    careMode: typeof raw.careMode === 'boolean' ? raw.careMode : null,
    design: raw.design,
    customMotif: deserializeMotif(raw.customMotif),
    photoPalette: raw.photoPalette || null,
    postcard: raw.postcard || null,
    viewMode: raw.viewMode || 'face',
    zoomLevel: raw.zoomLevel || 'full'
  };
}

function designFingerprint(d) {
  if (!d) return '';
  const seq = Array.isArray(d.figureSequence) ? d.figureSequence.join(',') : (d.figure || '');
  return [d.format, d.palette, d.centreMode, seq, d.band, d.threadSize, d.seed].join('|');
}

function saveRecentDesign(entry) {
  if (!entry || !entry.design) return [];
  const list = loadRecentDesigns();
  const fp = designFingerprint(entry.design);
  const filtered = list.filter((item) => designFingerprint(item.design) !== fp);
  const next = [{
    id: `r_${Date.now()}`,
    savedAt: Date.now(),
    titleZh: entry.titleZh || '我的黎锦',
    titleEn: entry.titleEn || 'My Brocade',
    swatchBg: entry.swatchBg || '#2C5A80',
    swatchFg: entry.swatchFg || '#E8DFB8',
    design: { ...entry.design }
  }, ...filtered].slice(0, MAX_RECENTS);
  safeSet(KEY_RECENTS, next);
  return next;
}

function loadRecentDesigns() {
  const raw = safeGet(KEY_RECENTS);
  if (!Array.isArray(raw)) return [];
  return raw.filter((item) => item && item.design && typeof item.design === 'object').slice(0, MAX_RECENTS);
}

function pushRecentMotif(motifId) {
  if (!motifId || motifId === 'custom') return loadRecentMotifs();
  const list = loadRecentMotifs().filter((id) => id !== motifId);
  const next = [motifId, ...list].slice(0, MAX_RECENT_MOTIFS);
  safeSet(KEY_RECENT_MOTIFS, next);
  return next;
}

function loadRecentMotifs() {
  const raw = safeGet(KEY_RECENT_MOTIFS);
  if (!Array.isArray(raw)) return [];
  return raw.filter((id) => typeof id === 'string' && id.length > 0).slice(0, MAX_RECENT_MOTIFS);
}

function saveDoodleDraft(draft) {
  if (!draft || !Array.isArray(draft.rows)) return false;
  return safeSet(KEY_DOODLE, {
    v: 1,
    savedAt: Date.now(),
    size: draft.size || draft.rows.length,
    pinzi: draft.pinzi !== false,
    mirror: draft.mirror !== false,
    mirrorTB: !!draft.mirrorTB,
    brush: Number(draft.brush) || 1,
    colors: Array.isArray(draft.colors) ? draft.colors.slice(0, 6) : null,
    photoColors: !!draft.photoColors,
    activeTab: draft.activeTab === 'doodle' ? 'doodle' : 'upload',
    rle: true,
    rows: draft.rows.map((r) => encodeRowRle(r))
  });
}

function loadDoodleDraft() {
  const raw = safeGet(KEY_DOODLE);
  if (!raw || raw.v !== 1 || !Array.isArray(raw.rows) || raw.rows.length < 5) return null;
  const size = Math.max(5, Math.min(MAX_GRID_DIM, parseInt(raw.size, 10) || raw.rows.length));
  if (raw.rows.length !== size) return null;
  const rows = raw.rows.map((r) => decodeRowRle(r, size));
  return {
    savedAt: raw.savedAt || 0,
    size,
    pinzi: raw.pinzi !== false,
    mirror: raw.mirror !== false,
    mirrorTB: !!raw.mirrorTB,
    brush: Math.max(0, Math.min(5, Number(raw.brush) || 1)),
    colors: Array.isArray(raw.colors) && raw.colors.length === 6
      && raw.colors.every((c) => /^#[0-9a-f]{6}$/i.test(c)) ? raw.colors : null,
    photoColors: !!raw.photoColors,
    activeTab: raw.activeTab === 'doodle' ? 'doodle' : 'upload',
    rows
  };
}

function saveMotifUnit(motif) {
  const ser = serializeMotif(motif);
  if (!ser) return null;
  const sig = `${ser.w}x${ser.h}:${ser.rows.join('|')}`;
  const rawList = safeGet(KEY_MOTIF_UNITS);
  const existing = Array.isArray(rawList) ? rawList : [];
  const filtered = existing.filter((u) => u && `${u.w}x${u.h}:${(u.rows || []).join('|')}` !== sig);
  const id = (motif && motif.id) || `unit_${Date.now()}`;
  const entry = { ...ser, id, savedAt: Date.now() };
  filtered.unshift(entry);
  safeSet(KEY_MOTIF_UNITS, filtered.slice(0, MAX_MOTIF_UNITS));
  return entry;
}

function loadMotifUnits() {
  const rawList = safeGet(KEY_MOTIF_UNITS);
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (let i = 0; i < rawList.length; i++) {
    const raw = rawList[i];
    const m = deserializeMotif(raw);
    if (m) out.push({ ...m, id: raw.id || `unit_${i}`, savedAt: raw.savedAt || 0 });
  }
  return out;
}

function deleteMotifUnit(id) {
  const rawList = safeGet(KEY_MOTIF_UNITS);
  if (!Array.isArray(rawList)) return false;
  return safeSet(KEY_MOTIF_UNITS, rawList.filter((u) => u && u.id !== id));
}

function getFlag(name, fallback = false) {
  const flags = safeGet(KEY_FLAGS);
  if (!flags || typeof flags !== 'object' || !(name in flags)) return fallback;
  return flags[name];
}

function setFlag(name, value) {
  const flags = safeGet(KEY_FLAGS) || {};
  flags[name] = value;
  return safeSet(KEY_FLAGS, flags);
}

function normalizeVisibility(v) {
  if (v === 'public_free' || v === 'public_paid') return v;
  return 'private';
}

function loadArchiveWorks(filterVisibility = 'all') {
  const raw = safeGet(KEY_ARCHIVE_WORKS);
  const list = Array.isArray(raw) ? raw.filter((w) => w && w.id && w.design) : [];
  if (filterVisibility === 'private' || filterVisibility === 'public_free' || filterVisibility === 'public_paid') {
    return list.filter((w) => normalizeVisibility(w.visibility) === filterVisibility);
  }
  return list;
}

function saveArchiveWork(input) {
  if (!input || !input.design || typeof input.design !== 'object') return null;
  const vis = normalizeVisibility(input.visibility);
  const rawPrice = Number(input.priceCny);
  const priceCny = vis === 'public_paid' && isFinite(rawPrice) && rawPrice > 0
    ? Math.min(99999, Math.round(rawPrice * 100) / 100)
    : 0;
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const list = loadArchiveWorks('all');
  const id = input.id || `WK-${y}${m}${d}-${((Date.now() ^ Math.floor(Math.random() * 0xFFFF)) & 0xFFFF).toString(16).toUpperCase().padStart(4, '0')}`;
  const entry = {
    id,
    titleZh: String(input.titleZh || '我的黎锦存档').trim().slice(0, 36),
    titleEn: String(input.titleEn || 'Archived Brocade').trim().slice(0, 48),
    visibility: vis,
    priceCny,
    licenseNote: String(input.licenseNote || '').trim().slice(0, 120),
    creator: String(input.creator || '').trim().slice(0, 24),
    remixCode: String(input.remixCode || '').trim().slice(0, 40),
    swatchBg: input.swatchBg || '#164A6C',
    swatchFg: input.swatchFg || '#E8DFB8',
    design: { ...input.design },
    savedAt: Date.now(),
    dateStr: `${y}-${m}-${d}`
  };
  const filtered = list.filter((w) => w.id !== id);
  filtered.unshift(entry);
  safeSet(KEY_ARCHIVE_WORKS, filtered.slice(0, MAX_ARCHIVE_WORKS));
  return entry;
}

function updateArchiveWorkVisibility(id, visibility, priceCny = 0, licenseNote = '') {
  const list = loadArchiveWorks('all');
  const vis = normalizeVisibility(visibility);
  const rawPrice = Number(priceCny);
  const cleanPrice = vis === 'public_paid' && isFinite(rawPrice) && rawPrice > 0
    ? Math.min(99999, Math.round(rawPrice * 100) / 100)
    : 0;
  let updated = null;
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) {
      list[i] = {
        ...list[i],
        visibility: vis,
        priceCny: cleanPrice,
        licenseNote: licenseNote !== undefined ? String(licenseNote || '').trim().slice(0, 120) : list[i].licenseNote
      };
      updated = list[i];
      break;
    }
  }
  if (updated) safeSet(KEY_ARCHIVE_WORKS, list);
  return updated;
}

function deleteArchiveWork(id) {
  const list = loadArchiveWorks('all');
  const next = list.filter((w) => w.id !== id);
  if (next.length === list.length) return false;
  safeSet(KEY_ARCHIVE_WORKS, next);
  return true;
}

module.exports = {
  KEY_STUDIO,
  KEY_RECENTS,
  KEY_RECENT_MOTIFS,
  KEY_DOODLE,
  KEY_FLAGS,
  KEY_MOTIF_UNITS,
  KEY_ARCHIVE_WORKS,
  VISIBILITY_OPTIONS,
  serializeMotif,
  deserializeMotif,
  encodeCustomMotif,
  decodeCustomMotif,
  saveStudioState,
  loadStudioState,
  saveRecentDesign,
  loadRecentDesigns,
  pushRecentMotif,
  loadRecentMotifs,
  saveDoodleDraft,
  loadDoodleDraft,
  saveMotifUnit,
  loadMotifUnits,
  deleteMotifUnit,
  loadArchiveWorks,
  saveArchiveWork,
  updateArchiveWorkVisibility,
  deleteArchiveWork,
  getFlag,
  setFlag
};
