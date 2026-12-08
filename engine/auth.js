// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/auth.js — Local compliance login/registration state & traceable
// open-source / commercial IP license application store (backend-ready boundary).

const KEY_PROFILE = 'librocade_user_profile_v1';
const KEY_LICENSES = 'librocade_license_reqs_v1';
const MAX_LICENSES = 20;

const _mem = {};

function safeGet(key) {
  try {
    if (typeof wx !== 'undefined' && typeof wx.getStorageSync === 'function') {
      const v = wx.getStorageSync(key);
      if (v === '' || v === undefined || v === null) return null;
      return v;
    }
  } catch (e) {}
  return _mem[key] !== undefined ? _mem[key] : null;
}

function safeSet(key, val) {
  try {
    if (typeof wx !== 'undefined' && typeof wx.setStorageSync === 'function') {
      wx.setStorageSync(key, val);
      return true;
    }
  } catch (e) {}
  _mem[key] = val;
  return true;
}

function loadProfile() {
  const raw = safeGet(KEY_PROFILE);
  if (!raw || typeof raw !== 'object' || !raw.nickname) return null;
  return {
    nickname: String(raw.nickname).slice(0, 24),
    role: raw.role || 'artisan', // 'artisan' | 'designer' | 'enthusiast' | 'enterprise'
    region: String(raw.region || '').slice(0, 24),
    agreedPrivacy: !!raw.agreedPrivacy,
    registeredAt: raw.registeredAt || 0,
    uid: raw.uid || 'LB-LOCAL'
  };
}

function saveProfile(input) {
  if (!input || !input.nickname || !input.agreedPrivacy) return null;
  const nickname = String(input.nickname).trim().slice(0, 24);
  if (!nickname) return null;
  const now = Date.now();
  const profile = {
    nickname,
    role: input.role || 'artisan',
    region: String(input.region || '').trim().slice(0, 24),
    agreedPrivacy: true,
    registeredAt: input.registeredAt || now,
    uid: input.uid || `LB-${(now % 1000000).toString(36).toUpperCase().padStart(4, '0')}`
  };
  safeSet(KEY_PROFILE, profile);
  return profile;
}

function logoutProfile() {
  safeSet(KEY_PROFILE, null);
  return true;
}

function loadLicenseRequests() {
  const raw = safeGet(KEY_LICENSES);
  return Array.isArray(raw) ? raw : [];
}

function submitLicenseRequest(input) {
  if (!input || !input.orgName || !input.contact) return null;
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = ((Date.now() ^ Math.floor(Math.random() * 0xFFFF)) & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
  const record = {
    id: `LIC-${y}${m}${d}-${rand}`,
    usageType: input.usageType === 'commercial' ? 'commercial' : 'public_welfare',
    orgName: String(input.orgName).trim().slice(0, 48),
    contact: String(input.contact).trim().slice(0, 48),
    workTitle: String(input.workTitle || '黎锦纹样作品').trim().slice(0, 48),
    creator: String(input.creator || '').trim().slice(0, 24),
    remixCode: String(input.remixCode || '').trim().slice(0, 40),
    purpose: String(input.purpose || '').trim().slice(0, 160),
    status: 'pending_review',
    createdAt: `${y}-${m}-${d}`
  };
  const list = loadLicenseRequests();
  list.unshift(record);
  safeSet(KEY_LICENSES, list.slice(0, MAX_LICENSES));
  return record;
}

function formatLicenseSummary(rec, zh = true) {
  if (!rec) return '';
  const typeLabel = rec.usageType === 'commercial'
    ? (zh ? '工业量产 / 商业授权' : 'Commercial / Industrial License')
    : (zh ? '公益 / 教育 / 非遗保护溯源备案' : 'Public Welfare / Heritage Attribution');
  return [
    zh ? `【织锦小工坊 · 知识产权授权申请单】` : `[Li Brocade Studio - IP License Request]`,
    `${zh ? '申请编号' : 'Ref ID'}: ${rec.id}`,
    `${zh ? '授权类型' : 'Type'}: ${typeLabel}`,
    `${zh ? '申请主体' : 'Applicant'}: ${rec.orgName}`,
    `${zh ? '联系方式' : 'Contact'}: ${rec.contact}`,
    `${zh ? '关联作品' : 'Work'}: ${rec.workTitle}${rec.creator ? '（署名：' + rec.creator + '）' : ''}`,
    rec.remixCode ? `${zh ? '溯源续织码' : 'Trace Code'}: ${rec.remixCode}` : '',
    rec.purpose ? `${zh ? '用途说明' : 'Purpose'}: ${rec.purpose}` : '',
    `${zh ? '提交日期' : 'Date'}: ${rec.createdAt}`
  ].filter(Boolean).join('\n');
}

module.exports = {
  KEY_PROFILE,
  KEY_LICENSES,
  loadProfile,
  saveProfile,
  logoutProfile,
  loadLicenseRequests,
  submitLicenseRequest,
  formatLicenseSummary
};
