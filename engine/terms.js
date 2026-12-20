// Copyright (C) 2026 Hasan T Abbas, Tang Shaoyan and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/terms.js — Mode 3 compliance configuration, brand metadata, and
// verbatim bilingual Terms of Use (使用须知 / Terms of Use).

const KEY_TERMS_ACCEPTED = 'haidaotianshu_terms_accepted_v1';
const TERMS_VERSION = '2026.12-mode3';

const FEATURE_FLAGS = Object.freeze({
  mode: 3, // Mode 3: Pure Pattern Drawing & Design Tool (no public culture/video/payments/UGC)
  enableCulture: false,
  enableLearn: false,
  enablePayment: false,
  enableUgc: false,
  // Flip to true after completing non-personal WeChat entity verification + deploying cloudfunctions/getPhoneNumber
  enableWxPhoneQuickVerify: false,
  cloudEnvId: '',
  // Internal testing convenience: flip to false before public WeChat App Store submission
  enableDevQuickLogin: true
});

const BRAND = Object.freeze({
  nameZh: '海岛天书',
  nameEn: 'LIBROCODE',
  subZh: '织锦绘图工具',
  subEn: 'Brocade Drawing Tool',
  taglineZh: '传承 · 创作 · 分享',
  taglineEn: 'Heritage · Create · Share'
});

// Verbatim bilingual Terms of Use approved by the team (RequestDialogs_04.docx)
const TERMS_ZH = Object.freeze({
  title: '使用须知',
  items: Object.freeze([
    '一、禁止利用本工具绘制、传播宗教迷信、邪教符号，禁止制作煽动民族矛盾、破坏民族团结、违反法律法规及公序良俗的内容。',
    '二、创作者应当保证内容为原创，严禁抄袭、盗用、未经许可使用他人受著作权保护的成果。',
    '三、作品权限自主选择，可隐私保存，也可公开分享；发布内容须合规，发布者对公开信息自行承担相应责任。',
    '四、本工具仅限纹样绘制，不对创作内容合规性做背书；平台提供免费工具，供交流互动。工具支持开源授权获取代码进行优化，使用时必须标注原作者，注明引用内容来源。'
  ]),
  checkbox: '已阅读并同意以上须知',
  confirmBtn: '同意并继续使用'
});

const TERMS_EN = Object.freeze({
  title: 'Terms of Use',
  items: Object.freeze([
    '1. Do not use this tool to draw or spread superstitious or cult symbols. Do not create content that incites ethnic conflict, undermines ethnic unity, or violates laws, regulations and public order and good morals.',
    '2. Creators shall ensure their works are original. Plagiarism, theft, and unauthorized use of others’ copyrighted works are strictly prohibited.',
    '3. Creators may choose the access rights of their works: private storage or public sharing. All published content must comply with relevant rules. Publishers shall bear corresponding liabilities for their public content.',
    '4. This tool is only for pattern drawing and does not endorse the compliance of any created content. The platform provides this free tool for communication and interaction. The code is available under an open-source license for modification. The original author and source of referenced content must be credited when using it.'
  ]),
  checkbox: 'I have read and agree to the above terms of use',
  confirmBtn: 'Agree & Continue'
});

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

function getTermsRecord() {
  const raw = safeGet(KEY_TERMS_ACCEPTED);
  if (!raw || typeof raw !== 'object') return null;
  if (!raw.accepted) return null;
  return {
    accepted: true,
    version: String(raw.version || ''),
    acceptedAt: Number(raw.acceptedAt) || 0
  };
}

function hasAcceptedTerms() {
  const rec = getTermsRecord();
  return !!(rec && rec.accepted && rec.version === TERMS_VERSION);
}

function acceptTerms() {
  const rec = {
    accepted: true,
    version: TERMS_VERSION,
    acceptedAt: Date.now()
  };
  safeSet(KEY_TERMS_ACCEPTED, rec);
  return rec;
}

function clearTermsAcceptance() {
  safeSet(KEY_TERMS_ACCEPTED, '');
}

function getTermsContent(zh) {
  return zh ? TERMS_ZH : TERMS_EN;
}

module.exports = {
  TERMS_VERSION,
  FEATURE_FLAGS,
  BRAND,
  TERMS_ZH,
  TERMS_EN,
  getTermsRecord,
  hasAcceptedTerms,
  acceptTerms,
  clearTermsAcceptance,
  getTermsContent
};
