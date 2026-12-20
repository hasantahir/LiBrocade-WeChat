// Copyright (C) 2026 Hasan T Abbas, Tang Shaoyan and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
const app = getApp();
const auth = require('../../engine/auth');
const storage = require('../../engine/storage');
const terms = require('../../engine/terms');
const guide = require('../../engine/guide');
const { PALETTES } = require('../../engine/palettes');
const { encodeRemixCode } = require('../../engine/remix-qr');

const ROLE_OPTIONS = [
  { id: 'artisan', nameZh: '非遗手工艺人', nameEn: 'Artisan Weaver' },
  { id: 'designer', nameZh: '纹样设计师', nameEn: 'Pattern Designer' },
  { id: 'enthusiast', nameZh: '纹样爱好者', nameEn: 'Enthusiast' },
  { id: 'enterprise', nameZh: '企业 / 机构', nameEn: 'Enterprise' }
];

// Mode 3 visibility options (aligned with Terms of Use Clause 3: private storage or public sharing, zero payments)
const MODE3_VISIBILITY_OPTIONS = [
  { id: 'private', nameZh: '私密保存', nameEn: 'Private Storage', descZh: '仅保存在本机，仅自己可见与编辑', descEn: 'Stored locally on-device, visible only to you' },
  { id: 'public_free', nameZh: '公开分享', nameEn: 'Public Sharing', descZh: '生成可溯源分享记录，免费开放交流（发布者自担合规责任）', descEn: 'Shareable open-source work with attribution (publisher bears compliance responsibility)' }
];

Page({
  data: {
    zh: true,
    navTop: 48,
    navHeight: 32,
    navRightPad: 100,
    isDesktop: false,
    isWideDesktop: false,
    isMac: false,
    profile: null,
    roleOptions: ROLE_OPTIONS,
    certOptions: auth.CERT_OPTIONS,
    roleLabel: '',
    certLabel: '',
    maskedPhone: '',
    tierInfo: null,
    recentDesigns: [],
    motifUnits: [],
    licenseRequests: [],

    // Mode 3 Work Archive (Private / Public Sharing)
    visibilityOptions: MODE3_VISIBILITY_OPTIONS,
    archiveFilter: 'all', // 'all' | 'private' | 'public_free'
    archiveWorks: [],
    archiveTotalCount: 0,
    showArchiveModal: false,
    archEditId: '',
    archTitle: '',
    archVisibility: 'private',
    archLicenseNote: '',

    // Terms of Use viewer modal & verbatim bilingual content
    showTermsModal: false,
    termsData: terms.TERMS_ZH,
    termsAccepted: false,
    showMineGuide: false,
    mineGuideData: guide.getMineGuide(true),

    // Login / Registration compliance modal
    showAuthModal: false,
    authNickname: '',
    authPhone: '',
    authRole: 'artisan',
    authRegion: '',
    authCertType: 'none',
    authCertImage: '',
    authIsPublic: true,
    authPreviewTier: null,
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
    app.syncTabBarLang();
    const nav = app.computeNavMetrics();
    this.setData({
      zh: app.globalData.lang === 'zh',
      navTop: nav.navTop,
      navHeight: nav.navHeight,
      navRightPad: nav.navRightPad,
      isDesktop: nav.isDesktop,
      isWideDesktop: nav.isWideDesktop,
      isMac: nav.isMac
    });
    this.refreshState();
    if (app.globalData.pendingOpenAuth) {
      app.globalData.pendingOpenAuth = false;
      this.onOpenAuth();
    }
    if (app.globalData.justSavedWorkTitle) {
      const savedTitle = app.globalData.justSavedWorkTitle;
      app.globalData.justSavedWorkTitle = '';
      wx.showToast({
        title: this.data.zh ? `已收进作品小仓库：${savedTitle.slice(0, 10)}` : 'Saved to your gallery!',
        icon: 'success',
        duration: 2000
      });
    }
  },

  onDismissMineGuide() {
    app.haptic();
    guide.markGuideSeen('mine');
    this.setData({ showMineGuide: false });
  },

  onResize(res) {
    const nav = app.computeNavMetrics(res);
    this.setData({
      navTop: nav.navTop,
      navHeight: nav.navHeight,
      navRightPad: nav.navRightPad,
      isDesktop: nav.isDesktop,
      isWideDesktop: nav.isWideDesktop,
      isMac: nav.isMac
    });
  },

  refreshState() {
    const zh = app.globalData.lang === 'zh';
    const profile = auth.loadProfile();
    const roleObj = profile ? (ROLE_OPTIONS.find((r) => r.id === profile.role) || ROLE_OPTIONS[0]) : null;
    const certObj = profile ? (auth.CERT_OPTIONS.find((c) => c.id === profile.certType) || auth.CERT_OPTIONS[0]) : null;
    const tierInfo = profile ? auth.evaluateLicenseTier(profile) : null;
    const allWorks = storage.loadArchiveWorks('all').map((w) => ({
      ...w,
      visibility: w.visibility === 'public_paid' ? 'public_free' : (w.visibility || 'private')
    }));
    const filter = this.data.archiveFilter || 'all';
    const filteredWorks = filter === 'all' ? allWorks : allWorks.filter((w) => w.visibility === filter);
    this.setData({
      zh,
      profile,
      roleLabel: roleObj ? (zh ? roleObj.nameZh : roleObj.nameEn) : '',
      certLabel: (certObj && certObj.id !== 'none') ? (zh ? certObj.nameZh : certObj.nameEn) : '',
      maskedPhone: (profile && profile.phone) ? auth.maskPhone(profile.phone) : '',
      tierInfo,
      termsData: terms.getTermsContent(zh),
      termsAccepted: terms.hasAcceptedTerms(),
      showMineGuide: !guide.hasSeenGuide('mine'),
      mineGuideData: guide.getMineGuide(zh),
      recentDesigns: storage.loadRecentDesigns(),
      motifUnits: storage.loadMotifUnits(),
      licenseRequests: auth.loadLicenseRequests(),
      archiveTotalCount: allWorks.length,
      archiveWorks: filteredWorks
    });
  },

  onToggleLang() {
    app.haptic();
    app.toggleLang();
    this.refreshState();
  },

  // --- Verbatim Bilingual Terms of Use Viewer ---
  onOpenCoverHome() {
    app.haptic();
    wx.reLaunch({ url: '/pages/welcome/index' });
  },

  onOpenTerms() {
    app.haptic();
    this.setData({
      showTermsModal: true,
      termsData: terms.getTermsContent(this.data.zh)
    });
  },

  onCloseTerms() {
    this.setData({ showTermsModal: false });
  },

  onAcceptTermsFromViewer() {
    app.haptic('medium');
    terms.acceptTerms();
    this.setData({ showTermsModal: false, termsAccepted: true });
    wx.showToast({ title: this.data.zh ? '已确认《使用须知》' : 'Terms of Use confirmed', icon: 'success' });
  },

  // --- Compliance Login / Registration ---
  onOpenAuth() {
    app.haptic();
    const p = this.data.profile;
    const authRole = p ? p.role : 'artisan';
    const authCertType = p ? (p.certType || 'none') : 'none';
    this.setData({
      showAuthModal: true,
      authNickname: p ? p.nickname : '',
      authPhone: p ? (p.phone || '') : '',
      authRole,
      authRegion: p ? p.region : '',
      authCertType,
      authCertImage: p ? (p.certImage || '') : '',
      authIsPublic: p ? !!p.isPublic : true,
      authPreviewTier: auth.evaluateLicenseTier({ role: authRole, certType: authCertType }),
      authAgreed: p ? !!p.agreedPrivacy : false
    });
  },

  onCloseAuth() {
    this.setData({ showAuthModal: false });
  },

  onAuthNicknameInput(e) {
    this.setData({ authNickname: String((e && e.detail && e.detail.value) || '').slice(0, 24) });
  },

  onAuthPhoneInput(e) {
    this.setData({ authPhone: auth.normalizePhone(e && e.detail && e.detail.value) });
  },

  onAuthRegionInput(e) {
    this.setData({ authRegion: String((e && e.detail && e.detail.value) || '').slice(0, 24) });
  },

  onPickAuthRole(e) {
    app.haptic();
    const authRole = e.currentTarget.dataset.role;
    this.setData({
      authRole,
      authPreviewTier: auth.evaluateLicenseTier({ role: authRole, certType: this.data.authCertType })
    });
  },

  onPickAuthCertType(e) {
    app.haptic();
    const authCertType = e.currentTarget.dataset.cert || 'none';
    this.setData({
      authCertType,
      authCertImage: authCertType === 'none' ? '' : this.data.authCertImage,
      authPreviewTier: auth.evaluateLicenseTier({ role: this.data.authRole, certType: authCertType })
    });
  },

  onUploadCertPhoto() {
    app.haptic();
    const zh = this.data.zh;
    app.pickImageSmart('any', (p) => {
      if (!p) return;
      this.setData({ authCertImage: p });
      wx.showToast({ title: zh ? '证件照已附入（本机存储）' : 'Certificate attached locally', icon: 'none' });
    });
  },

  onRemoveCertPhoto() {
    app.haptic();
    this.setData({ authCertImage: '' });
  },

  onToggleAuthPublic() {
    app.haptic();
    this.setData({ authIsPublic: !this.data.authIsPublic });
  },

  onToggleAuthAgree() {
    app.haptic();
    this.setData({ authAgreed: !this.data.authAgreed });
  },

  onSubmitAuth() {
    app.haptic();
    const zh = this.data.zh;
    if (!this.data.authAgreed) {
      wx.showToast({ title: zh ? '请先勾选同意《使用须知》' : 'Please agree to the Terms of Use first', icon: 'none' });
      return;
    }
    const name = String(this.data.authNickname || '').trim();
    if (!name) {
      wx.showToast({ title: zh ? '请填写创作者昵称或署名' : 'Please enter your creator name', icon: 'none' });
      return;
    }
    const phone = auth.normalizePhone(this.data.authPhone);
    if (!auth.isValidPhone(phone)) {
      wx.showToast({ title: zh ? '请填写有效手机号（用于合规登记）' : 'Please enter a valid phone number', icon: 'none' });
      return;
    }
    const saved = auth.saveProfile({
      nickname: name,
      phone,
      role: this.data.authRole,
      region: this.data.authRegion,
      certType: this.data.authCertType,
      certImage: this.data.authCertImage,
      isPublic: this.data.authIsPublic,
      agreedPrivacy: true
    });
    const tier = auth.evaluateLicenseTier(saved);
    this.setData({ showAuthModal: false });
    this.refreshState();
    wx.showToast({
      title: zh ? `登记完成 · ${tier.badgeZh}` : `Saved · ${tier.badgeEn}`,
      icon: 'none',
      duration: 2000
    });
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
      licContact: p && p.phone ? p.phone : '',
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
        success: () => wx.showToast({ title: zh ? `溯源单 ${rec.id} 已生成并复制` : `Voucher ${rec.id} copied`, icon: 'success' })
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

  // --- Mode 3 Work Archive (Private Storage / Public Sharing) ---
  onFilterArchive(e) {
    app.haptic();
    const f = e.currentTarget.dataset.filter || 'all';
    this.setData({ archiveFilter: f }, () => this.refreshState());
  },

  onOpenArchiveCurrent() {
    app.haptic();
    const openModal = () => {
      const meta = app.getShareMeta();
      this.setData({
        showArchiveModal: true,
        archEditId: '',
        archTitle: this.data.zh ? `${meta.formatZh} · ${meta.motifSummaryZh}` : `${meta.formatEn} · ${meta.motifSummaryEn}`,
        archVisibility: 'private',
        archLicenseNote: ''
      });
    };
    app.guideRegistrationIfNeeded(this.data.zh, this.data.zh ? '存档作品' : 'archiving', openModal);
  },

  onEditArchiveWork(e) {
    app.haptic();
    const id = e.currentTarget.dataset.id;
    const w = this.data.archiveWorks.find((x) => x.id === id);
    if (!w) return;
    this.setData({
      showArchiveModal: true,
      archEditId: w.id,
      archTitle: this.data.zh ? w.titleZh : w.titleEn,
      archVisibility: w.visibility === 'public_free' ? 'public_free' : 'private',
      archLicenseNote: w.licenseNote || ''
    });
  },

  onCloseArchiveModal() {
    this.setData({ showArchiveModal: false });
  },

  onArchTitleInput(e) {
    this.setData({ archTitle: String((e && e.detail && e.detail.value) || '').slice(0, 36) });
  },

  onPickArchVisibility(e) {
    app.haptic();
    const v = e.currentTarget.dataset.vis === 'public_free' ? 'public_free' : 'private';
    this.setData({ archVisibility: v });
  },

  onArchNoteInput(e) {
    this.setData({ archLicenseNote: String((e && e.detail && e.detail.value) || '').slice(0, 120) });
  },

  onSubmitArchiveWork() {
    app.haptic('medium');
    const zh = this.data.zh;
    const title = String(this.data.archTitle || '').trim();
    if (!title) {
      wx.showToast({ title: zh ? '请填写作品名称' : 'Please enter a title', icon: 'none' });
      return;
    }
    const vis = this.data.archVisibility === 'public_free' ? 'public_free' : 'private';
    if (this.data.archEditId) {
      storage.updateArchiveWorkVisibility(this.data.archEditId, vis, 0, this.data.archLicenseNote);
    } else {
      const d = app.globalData.design;
      const pal = PALETTES[d.palette] || PALETTES.hainan_indigo || PALETTES.cobalt;
      let remixCode = '';
      try { remixCode = encodeRemixCode(d); } catch (err) {}
      const p = this.data.profile;
      storage.saveArchiveWork({
        titleZh: title,
        titleEn: title,
        visibility: vis,
        priceCny: 0,
        licenseNote: this.data.archLicenseNote,
        creator: p ? p.nickname : '',
        remixCode,
        swatchBg: pal.ground,
        swatchFg: (pal.threads && pal.threads[0]) || '#E8DFB8',
        design: { ...d }
      });
    }
    this.setData({ showArchiveModal: false });
    this.refreshState();
    wx.showToast({ title: zh ? '作品存档已保存' : 'Work archived', icon: 'success' });
  },

  onOpenArchiveWork(e) {
    app.haptic();
    const id = e.currentTarget.dataset.id;
    const w = this.data.archiveWorks.find((x) => x.id === id);
    if (!w || !w.design) return;
    app.globalData.design = { ...app.globalData.design, ...w.design };
    app.ensureFigureSequence(app.globalData.design);
    app.schedulePersist();
    wx.switchTab({ url: '/pages/studio/index' });
  },

  onDeleteArchiveWork(e) {
    app.haptic();
    const id = e.currentTarget.dataset.id;
    const zh = this.data.zh;
    wx.showModal({
      title: zh ? '删除存档作品' : 'Delete Archived Work',
      content: zh ? '确定删除该条作品存档吗？' : 'Remove this archived work?',
      success: (res) => {
        if (res.confirm) {
          storage.deleteArchiveWork(id);
          this.refreshState();
        }
      }
    });
  },

  onNoop() {}
});
