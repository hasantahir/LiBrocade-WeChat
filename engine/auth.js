// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/auth.js — Local compliance login/registration state & traceable
// open-source / commercial IP license application store (backend-ready boundary).

const terms = require('./terms');

const KEY_PROFILE = 'librocade_user_profile_v1';
const KEY_LICENSES = 'librocade_license_reqs_v1';
const KEY_ACCOUNTS = 'librocade_local_accounts_v1';
const MAX_LICENSES = 20;
const MAX_ACCOUNTS = 12;

// Built-in developer test account for quick QA on Experience builds (works on fresh devices)
const DEV_TEST_ACCOUNT = Object.freeze({
  nickname: '唐劭岩（开发测试）',
  phone: '13800000000',
  email: 'dev@librocode.cn',
  password: 'librocode2026',
  role: 'artisan',
  region: '海南 · 测试环境',
  uid: 'LB-DEV01'
});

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

function isValidEmail(raw) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(raw || '').trim());
}

function isValidContact(raw) {
  const s = String(raw || '').trim();
  return isValidPhone(s) || isValidEmail(s);
}

function normalizeAccountKey(raw) {
  const s = String(raw || '').trim();
  if (isValidEmail(s)) return s.toLowerCase();
  const digits = s.replace(/\D/g, '');
  return digits.length >= 7 ? digits : s.toLowerCase();
}

function hashSecret(secret, salt = 'librocode-local-2026') {
  const str = `${salt}::${String(secret || '')}`;
  let h1 = 0x811C9DC5;
  let h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i * 31), 2246822519) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

let _pendingCode = null;
function requestVerifyCode(contact) {
  if (!isValidContact(contact)) return { ok: false, code: '', reason: 'invalid_contact' };
  const key = normalizeAccountKey(contact);
  const code = String(100000 + Math.floor(Math.random() * 900000));
  _pendingCode = { key, code, expiresAt: Date.now() + 5 * 60 * 1000 };
  return { ok: true, code, expiresInSec: 300, isLocalPreview: true };
}

function verifyCode(contact, inputCode) {
  const entered = String(inputCode || '').trim();
  if (!entered) return false;
  if (!_pendingCode) return false;
  if (Date.now() > _pendingCode.expiresAt) return false;
  return _pendingCode.key === normalizeAccountKey(contact) && _pendingCode.code === entered;
}

function loadAccounts() {
  const raw = safeGet(KEY_ACCOUNTS);
  return Array.isArray(raw) ? raw : [];
}

function saveAccounts(list) {
  safeSet(KEY_ACCOUNTS, Array.isArray(list) ? list.slice(0, MAX_ACCOUNTS) : []);
}

function registerAccount(input) {
  if (!input || !input.agreedPrivacy) return { ok: false, reason: 'terms_required' };
  const contact = String(input.contact || input.phone || '').trim();
  if (!isValidContact(contact)) return { ok: false, reason: 'invalid_contact' };
  const pwd = String(input.password || '');
  if (pwd.length < 6) return { ok: false, reason: 'weak_password' };
  if (input.confirmPassword !== undefined && pwd !== String(input.confirmPassword)) {
    return { ok: false, reason: 'password_mismatch' };
  }
  const key = normalizeAccountKey(contact);
  const nickname = String(input.nickname || '').trim()
    || (isValidEmail(contact) ? contact.split('@')[0] : `织友${key.slice(-4)}`);
  const role = input.role || 'artisan';
  const now = Date.now();
  const uid = `LB-${(now % 1000000).toString(36).toUpperCase().padStart(4, '0')}`;
  const accounts = loadAccounts().filter((a) => a && a.key !== key);
  accounts.unshift({
    key,
    contact,
    nickname: nickname.slice(0, 24),
    role,
    pwdHash: hashSecret(pwd, key),
    uid,
    createdAt: now
  });
  saveAccounts(accounts);
  const profile = saveProfile({
    nickname: nickname.slice(0, 24),
    phone: isValidPhone(contact) ? contact : '',
    contact,
    role,
    region: input.region || '',
    certType: input.certType || 'none',
    certImage: input.certImage || '',
    agreedPrivacy: true,
    uid
  });
  return { ok: true, profile };
}

function completeWechatPhoneLogin(input) {
  if (!input || !input.agreedPrivacy) return { ok: false, reason: 'terms_required' };
  const phone = normalizePhone(input.phone);
  if (!isValidPhone(phone)) return { ok: false, reason: 'invalid_phone' };
  const key = normalizeAccountKey(phone);
  const existing = loadAccounts().find((a) => a && a.key === key);
  const nickname = String(input.nickname || (existing && existing.nickname) || `织友${key.slice(-4)}`).trim().slice(0, 24);
  const role = input.role || (existing && existing.role) || 'artisan';
  const profile = saveProfile({
    nickname,
    phone,
    contact: phone,
    role,
    agreedPrivacy: true,
    uid: (existing && existing.uid) || undefined,
    registeredAt: (existing && existing.createdAt) || Date.now()
  });
  return { ok: true, profile };
}

function loginDeveloperAccount() {
  const profile = saveProfile({
    nickname: DEV_TEST_ACCOUNT.nickname,
    phone: DEV_TEST_ACCOUNT.phone,
    contact: DEV_TEST_ACCOUNT.phone,
    role: DEV_TEST_ACCOUNT.role,
    region: DEV_TEST_ACCOUNT.region,
    agreedPrivacy: true,
    uid: DEV_TEST_ACCOUNT.uid
  });
  return { ok: true, profile };
}

function loginAccount(input) {
  if (!input) return { ok: false, reason: 'empty' };
  const contact = String(input.contact || input.phone || '').trim();
  const pwd = String(input.password || '');
  if (!isValidContact(contact)) return { ok: false, reason: 'invalid_contact' };
  if (!pwd) return { ok: false, reason: 'empty_password' };
  const key = normalizeAccountKey(contact);
  if (
    terms.FEATURE_FLAGS.enableDevQuickLogin &&
    (key === normalizeAccountKey(DEV_TEST_ACCOUNT.phone) || key === normalizeAccountKey(DEV_TEST_ACCOUNT.email))
  ) {
    if (pwd !== DEV_TEST_ACCOUNT.password) return { ok: false, reason: 'wrong_password' };
    return loginDeveloperAccount();
  }
  const accounts = loadAccounts();
  const found = accounts.find((a) => a && a.key === key);
  if (!found) return { ok: false, reason: 'not_found' };
  if (found.pwdHash !== hashSecret(pwd, key)) return { ok: false, reason: 'wrong_password' };
  const profile = saveProfile({
    nickname: found.nickname,
    phone: isValidPhone(found.contact) ? found.contact : '',
    contact: found.contact,
    role: found.role || 'artisan',
    agreedPrivacy: true,
    uid: found.uid,
    registeredAt: found.createdAt
  });
  return { ok: true, profile };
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
    contact: String(raw.contact || raw.phone || '').slice(0, 48),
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
    contact: String(input.contact || input.phone || '').trim().slice(0, 48),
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
  KEY_ACCOUNTS,
  CERT_OPTIONS,
  normalizePhone,
  isValidPhone,
  isValidEmail,
  isValidContact,
  normalizeAccountKey,
  hashSecret,
  requestVerifyCode,
  verifyCode,
  loadAccounts,
  DEV_TEST_ACCOUNT,
  registerAccount,
  loginAccount,
  loginDeveloperAccount,
  completeWechatPhoneLogin,
  maskPhone,
  evaluateLicenseTier,
  loadProfile,
  saveProfile,
  logoutProfile,
  loadLicenseRequests,
  submitLicenseRequest,
  formatLicenseSummary
};
