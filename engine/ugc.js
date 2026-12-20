// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/ugc.js — Member UGC submissions (Culture stories & Learn tutorials)
// with platform review workflow state (pending_review / approved / rejected).
// Persists locally until cloud backend & admin moderation console go live.

const KEY_UGC_SUBMISSIONS = 'librocade_ugc_submissions_v1';
const MAX_UGC = 30;
const _mem = {};

const UGC_STATUS_META = {
  pending_review: { zh: '待平台审核', en: 'Pending Review' },
  approved: { zh: '已通过展示', en: 'Approved' },
  rejected: { zh: '需修改重提', en: 'Needs Revision' }
};

function safeGet(key) {
  try {
    if (typeof wx !== 'undefined' && typeof wx.getStorageSync === 'function') {
      const val = wx.getStorageSync(key);
      if (val === '' || val === undefined || val === null) return null;
      return typeof val === 'string' ? JSON.parse(val) : val;
    }
  } catch (e) {}
  return _mem[key] !== undefined ? _mem[key] : null;
}

function safeSet(key, val) {
  try {
    if (typeof wx !== 'undefined' && typeof wx.setStorageSync === 'function') {
      wx.setStorageSync(key, JSON.stringify(val));
      return true;
    }
  } catch (e) {}
  _mem[key] = val;
  return true;
}

function loadUgcSubmissions(channel = 'all') {
  const raw = safeGet(KEY_UGC_SUBMISSIONS);
  const list = Array.isArray(raw) ? raw.filter((x) => x && x.id && x.title) : [];
  if (channel === 'culture' || channel === 'learn') {
    return list.filter((x) => x.channel === channel);
  }
  return list;
}

function submitUgcItem(input) {
  if (!input || !String(input.title || '').trim()) return null;
  const title = String(input.title).trim().slice(0, 48);
  const summary = String(input.summary || '').trim().slice(0, 320);
  if (!summary) return null;

  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = ((Date.now() ^ Math.floor(Math.random() * 0xFFFF)) & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');

  const record = {
    id: `UGC-${y}${m}${d}-${rand}`,
    channel: input.channel === 'learn' ? 'learn' : 'culture',
    title,
    category: String(input.category || (input.channel === 'learn' ? '织造技法' : '非遗图文')).trim().slice(0, 24),
    summary,
    imagePath: String(input.imagePath || '').trim().slice(0, 260),
    videoNote: String(input.videoNote || '').trim().slice(0, 120),
    author: String(input.author || '匿名会员').trim().slice(0, 24),
    status: 'pending_review',
    reviewNote: '',
    createdAt: `${y}-${m}-${d}`
  };

  const list = loadUgcSubmissions('all');
  list.unshift(record);
  safeSet(KEY_UGC_SUBMISSIONS, list.slice(0, MAX_UGC));
  return record;
}

function updateUgcStatus(id, status, reviewNote = '') {
  if (!id || !UGC_STATUS_META[status]) return null;
  const list = loadUgcSubmissions('all');
  let updated = null;
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) {
      list[i] = {
        ...list[i],
        status,
        reviewNote: String(reviewNote || '').trim().slice(0, 120)
      };
      updated = list[i];
      break;
    }
  }
  if (updated) safeSet(KEY_UGC_SUBMISSIONS, list);
  return updated;
}

function deleteUgcSubmission(id) {
  const list = loadUgcSubmissions('all');
  const next = list.filter((x) => x.id !== id);
  if (next.length === list.length) return false;
  safeSet(KEY_UGC_SUBMISSIONS, next);
  return true;
}

module.exports = {
  KEY_UGC_SUBMISSIONS,
  UGC_STATUS_META,
  loadUgcSubmissions,
  submitUgcItem,
  updateUgcStatus,
  deleteUgcSubmission
};
