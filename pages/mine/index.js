// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
const app = getApp();
const auth = require('../../engine/auth');
const storage = require('../../engine/storage');
const { encodeRemixCode } = require('../../engine/remix-qr');

const ROLE_OPTIONS = [
  { id: 'artisan', nameZh: '非遗手工艺人', nameEn: 'Artisan Weaver' },
  { id: 'designer', nameZh: '纹样设计师', nameEn: 'Pattern Designer' },
  { id: 'enthusiast', nameZh: '文化爱好者', nameEn: 'Enthusiast' },
  { id: 'enterprise', nameZh: '企业 / 机构', nameEn: 'Enterprise' }
];

Page({
  data: {
    zh: true,
    navTop: 48,
    navHeight: 32,
    profile: null,
    roleOptions: ROLE_OPTIONS,
    roleLabel: '',
    recentDesigns: [],
    motifUnits: [],
    licenseRequests: [],

    // Login / Registration compliance modal
    showAuthModal: false,
    authNickname: '',
    authRole: 'artisan',
    authRegion: '',
    authAgreed: false,

    // Open-source & Commercial IP License Request modal
    showLicenseModal: false,
    licUsageType: 'commercial', // 'commercial' | 'public_welfare'
    licOrgName: '',
    licContact: '',
    licWorkTitle: '',
    licRemixCode: '',
    licPurpose: ''
  },

  onShow() {
    const nav = app.computeNavMetrics();
    this.setData({
      zh: app.globalData.lang === 'zh',
      navTop: nav.navTop,
      navHeight: nav.navHeight
    });
    this.refreshState();
  },

  refreshState() {
    const zh = app.globalData.lang === 'zh';
    const profile = auth.loadProfile();
    const roleObj = profile ? (ROLE_OPTIONS.find((r) => r.id === profile.role) || ROLE_OPTIONS[0]) : null;
    this.setData({
      zh,
      profile,
      roleLabel: roleObj ? (zh ? roleObj.nameZh : roleObj.nameEn) : '',
      recentDesigns: storage.loadRecentDesigns(),
      motifUnits: storage.loadMotifUnits(),
      licenseRequests: auth.loadLicenseRequests()
    });
  },

  onToggleLang() {
    app.haptic();
    app.toggleLang();
    this.refreshState();
  },

  // --- Compliance Login / Registration ---
  onOpenAuth() {
    app.haptic();
    const p = this.data.profile;
    this.setData({
      showAuthModal: true,
      authNickname: p ? p.nickname : '',
      authRole: p ? p.role : 'artisan',
      authRegion: p ? p.region : '',
      authAgreed: p ? !!p.agreedPrivacy : false
    });
  },

  onCloseAuth() {
    this.setData({ showAuthModal: false });
  },

  onAuthNicknameInput(e) {
    this.setData({ authNickname: String((e && e.detail && e.detail.value) || '').slice(0, 24) });
  },

  onAuthRegionInput(e) {
    this.setData({ authRegion: String((e && e.detail && e.detail.value) || '').slice(0, 24) });
  },

  onPickAuthRole(e) {
    app.haptic();
    this.setData({ authRole: e.currentTarget.dataset.role });
  },

  onToggleAuthAgree() {
    app.haptic();
    this.setData({ authAgreed: !this.data.authAgreed });
  },

  onSubmitAuth() {
    app.haptic();
    const zh = this.data.zh;
    if (!this.data.authAgreed) {
      wx.showToast({ title: zh ? '请先阅读并同意隐私指引与协议' : 'Please agree to Privacy Policy first', icon: 'none' });
      return;
    }
    const name = String(this.data.authNickname || '').trim();
    if (!name) {
      wx.showToast({ title: zh ? '请填写创作者昵称或署名' : 'Please enter your creator name', icon: 'none' });
      return;
    }
    auth.saveProfile({
      nickname: name,
      role: this.data.authRole,
      region: this.data.authRegion,
      agreedPrivacy: true
    });
    this.setData({ showAuthModal: false });
    this.refreshState();
    wx.showToast({ title: zh ? '注册信息已保存' : 'Profile saved', icon: 'success' });
  },

  onLogout() {
    app.haptic();
    auth.logoutProfile();
    this.refreshState();
    wx.showToast({ title: this.data.zh ? '已退出登录' : 'Signed out', icon: 'none' });
  },

  // --- Open-Source & Commercial IP Traceable License Request ---
  onOpenLicense(e) {
    app.haptic();
    const usage = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.usage) || 'commercial';
    const meta = app.getShareMeta();
    let remixCode = '';
    try { remixCode = encodeRemixCode(app.globalData.design); } catch (err) {}
    const p = this.data.profile;
    this.setData({
      showLicenseModal: true,
      licUsageType: usage,
      licOrgName: p ? p.nickname : '',
      licContact: '',
      licWorkTitle: this.data.zh ? meta.formatZh : meta.formatEn,
      licRemixCode: remixCode,
      licPurpose: ''
    });
  },

  onCloseLicense() {
    this.setData({ showLicenseModal: false });
  },

  onPickLicUsage(e) {
    app.haptic();
    this.setData({ licUsageType: e.currentTarget.dataset.usage });
  },

  onLicOrgInput(e) { this.setData({ licOrgName: String((e && e.detail && e.detail.value) || '').slice(0, 48) }); },
  onLicContactInput(e) { this.setData({ licContact: String((e && e.detail && e.detail.value) || '').slice(0, 48) }); },
  onLicPurposeInput(e) { this.setData({ licPurpose: String((e && e.detail && e.detail.value) || '').slice(0, 160) }); },

  onSubmitLicense() {
    app.haptic();
    const zh = this.data.zh;
    if (!String(this.data.licOrgName || '').trim() || !String(this.data.licContact || '').trim()) {
      wx.showToast({ title: zh ? '请填写申请主体与联系方式' : 'Please fill applicant & contact', icon: 'none' });
      return;
    }
    const p = this.data.profile;
    const rec = auth.submitLicenseRequest({
      usageType: this.data.licUsageType,
      orgName: this.data.licOrgName,
      contact: this.data.licContact,
      workTitle: this.data.licWorkTitle,
      creator: p ? p.nickname : '',
      remixCode: this.data.licRemixCode,
      purpose: this.data.licPurpose
    });
    this.setData({ showLicenseModal: false });
    this.refreshState();
    if (rec) {
      const summary = auth.formatLicenseSummary(rec, zh);
      wx.setClipboardData({
        data: summary,
        success: () => wx.showToast({ title: zh ? `申请单 ${rec.id} 已生成并复制` : `Request ${rec.id} copied`, icon: 'success' })
      });
    }
  },

  onCopyLicenseRecord(e) {
    app.haptic();
    const id = e.currentTarget.dataset.id;
    const rec = this.data.licenseRequests.find((x) => x.id === id);
    if (!rec) return;
    wx.setClipboardData({
      data: auth.formatLicenseSummary(rec, this.data.zh),
      success: () => wx.showToast({ title: this.data.zh ? '授权溯源单已复制' : 'License voucher copied', icon: 'success' })
    });
  },

  onOpenRecentDesign(e) {
    app.haptic();
    const idx = Number(e.currentTarget.dataset.idx);
    const item = this.data.recentDesigns[idx];
    if (!item || !item.design) return;
    app.globalData.design = { ...app.globalData.design, ...item.design };
    app.ensureFigureSequence(app.globalData.design);
    app.schedulePersist();
    wx.switchTab({ url: '/pages/studio/index' });
  },

  onOpenMotifUnit(e) {
    app.haptic();
    const id = e.currentTarget.dataset.id;
    const u = this.data.motifUnits.find((x) => x.id === id);
    if (!u) return;
    app.globalData.customMotif = u;
    app.globalData.design.centreMode = 'figures';
    app.globalData.design.figure = 'custom';
    app.globalData.design.figureSequence = ['custom', 'custom', 'custom'];
    app.schedulePersist();
    wx.switchTab({ url: '/pages/studio/index' });
  },

  onNoop() {}
});
