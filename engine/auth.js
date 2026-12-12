// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/auth.js — Local compliance login/registration state & traceable
// open-source / commercial IP license application store (backend-ready boundary).

const terms = require('./terms');

const KEY_PROFILE = 'librocade_user_profile_v1';
const KEY_LICENSES = 'librocade_license_reqs_v1';
const MAX_LICENSES = 20;

const CERT_OPTIONS = [
  { id: 'none', nameZh: '暂不上传', nameEn: 'None' },
  { id: 'inheritor', nameZh: '非遗传承人证', nameEn: 'Inheritor Cert' },
  { id: 'skill', nameZh: '职业技能证', nameEn: 'Craft Skill Cert' },
  { id: 'teacher', nameZh: '教师资格证', nameEn: 'Teacher Cert' }
];

const FREE_CERT_TYPES = { inheritor: true, skill: true, teacher: true };

function normalizePhone(raw) {
  return String(raw || '').replace(/[^\d+\-\s]/g, '').trim().slice(0, 20);
}

function isValidPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function maskPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 7) return String(raw || '');
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}

function evaluateLicenseTier(profile) {
  const p = profile || {};
  const hasFreeCert = !!FREE_CERT_TYPES[p.certType];
  const isCommercialRole = p.role === 'designer' || p.role === 'enterprise';
  if (hasFreeCert || !isCommercialRole) {
    return {
      tier: 'free_open_source',
      hasFreeCert,
      badgeZh: hasFreeCert ? '免费开源组 · 资质已核验' : '免费开源组 (AGPLv3)',
      badgeEn: hasFreeCert ? 'Free Open-Source · Certified' : 'Free Open-Source (AGPLv3)',
      descZh: hasFreeCert
        ? '已登记非遗传承人 / 技能 / 教师资质，自动划入免费开源组（AGPLv3），永久免费使用。'
        : '个人学习与独立手工艺人手工织造永久免费（AGPLv3）。',
      descEn: hasFreeCert
        ? 'Certified inheritor / craft / teacher credential detected — auto-assigned to Free Open-Source tier (AGPLv3).'
        : 'Free under AGPLv3 for personal study and independent hand-weaving.'
    };
  }
  return {
    tier: 'commercial_recommended',
    hasFreeCert: false,
    badgeZh: '商业/工业授权组',
    badgeEn: 'Commercial Tier',
    descZh: '设计师与企业用户若用于品牌商用或工业提花量产，请提交商业授权申请（上传传承人/技能/教师证可自动划入免费开源组）。',
    descEn: 'Commercial studios & enterprises require a commercial license for mass production (or upload an eligible heritage/teacher cert for free tier).'
  };
}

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
  const certType = CERT_OPTIONS.some((c) => c.id === raw.certType) ? raw.certType : 'none';
  return {
    nickname: String(raw.nickname).slice(0, 24),
    phone: normalizePhone(raw.phone),
    role: raw.role || 'artisan', // 'artisan' | 'designer' | 'enthusiast' | 'enterprise'
    region: String(raw.region || '').slice(0, 24),
    certType,
    certImage: String(raw.certImage || '').slice(0, 260),
    isPublic: raw.isPublic !== undefined ? !!raw.isPublic : true,
    agreedPrivacy: !!raw.agreedPrivacy,
    termsVersion: String(raw.termsVersion || ''),
    termsAcceptedAt: Number(raw.termsAcceptedAt) || 0,
    registeredAt: raw.registeredAt || 0,
    uid: raw.uid || 'LB-LOCAL'
  };
}

function saveProfile(input) {
  if (!input || !input.nickname || !input.agreedPrivacy) return null;
  const nickname = String(input.nickname).trim().slice(0, 24);
  if (!nickname) return null;
  const now = Date.now();
  const certType = CERT_OPTIONS.some((c) => c.id === input.certType) ? input.certType : 'none';
  const profile = {
    nickname,
    phone: normalizePhone(input.phone),
    role: input.role || 'artisan',
    region: String(input.region || '').trim().slice(0, 24),
    certType,
    certImage: certType === 'none' ? '' : String(input.certImage || '').trim().slice(0, 260),
    isPublic: input.isPublic !== undefined ? !!input.isPublic : true,
    agreedPrivacy: true,
    termsVersion: terms.TERMS_VERSION,
    termsAcceptedAt: now,
    registeredAt: input.registeredAt || now,
    uid: input.uid || `LB-${(now % 1000000).toString(36).toUpperCase().padStart(4, '0')}`
  };
  safeSet(KEY_PROFILE, profile);
  terms.acceptTerms();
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
  CERT_OPTIONS,
  normalizePhone,
  isValidPhone,
  maskPhone,
  evaluateLicenseTier,
  loadProfile,
  saveProfile,
  logoutProfile,
  loadLicenseRequests,
  submitLicenseRequest,
  formatLicenseSummary
};
