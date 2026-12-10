// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
const app = getApp();
const auth = require('../../engine/auth');
const storage = require('../../engine/storage');
const ugc = require('../../engine/ugc');
const { PALETTES } = require('../../engine/palettes');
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
    certOptions: auth.CERT_OPTIONS,
    roleLabel: '',
    certLabel: '',
    maskedPhone: '',
    tierInfo: null,
    recentDesigns: [],
    motifUnits: [],
    licenseRequests: [],

    // 3-tier Work Archive (Private / Public Free / Public Paid)
    visibilityOptions: storage.VISIBILITY_OPTIONS,
    archiveFilter: 'all', // 'all' | 'private' | 'public_free' | 'public_paid'
    archiveWorks: [],
    archiveTotalCount: 0,
    showArchiveModal: false,
    archEditId: '',
    archTitle: '',
    archVisibility: 'private',
    archPrice: '',
    archLicenseNote: '',

    // Member UGC Submissions queue (Culture & Learn)
    ugcSubmissions: [],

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
      navHeight: nav.navHeight
    });
    this.refreshState();
  },

  refreshState() {
    const zh = app.globalData.lang === 'zh';
    const profile = auth.loadProfile();
    const roleObj = profile ? (ROLE_OPTIONS.find((r) => r.id === profile.role) || ROLE_OPTIONS[0]) : null;
    const certObj = profile ? (auth.CERT_OPTIONS.find((c) => c.id === profile.certType) || auth.CERT_OPTIONS[0]) : null;
    const tierInfo = profile ? auth.evaluateLicenseTier(profile) : null;
    this.setData({
      zh,
      profile,
      roleLabel: roleObj ? (zh ? roleObj.nameZh : roleObj.nameEn) : '',
      certLabel: (certObj && certObj.id !== 'none') ? (zh ? certObj.nameZh : certObj.nameEn) : '',
      maskedPhone: (profile && profile.phone) ? auth.maskPhone(profile.phone) : '',
      tierInfo,
      recentDesigns: storage.loadRecentDesigns(),
      motifUnits: storage.loadMotifUnits(),
      licenseRequests: auth.loadLicenseRequests(),
      archiveTotalCount: storage.loadArchiveWorks('all').length,
      archiveWorks: storage.loadArchiveWorks(this.data.archiveFilter || 'all'),
      ugcSubmissions: ugc.loadUgcSubmissions('all')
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
    const handlePath = (p) => {
      if (!p) return;
      this.setData({ authCertImage: p });
      wx.showToast({ title: zh ? '证件照已附入（本机存储）' : 'Certificate attached locally', icon: 'none' });
    };
    if (wx.chooseMedia) {
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        sizeType: ['compressed'],
        success: (res) => handlePath(res.tempFiles && res.tempFiles[0] && res.tempFiles[0].tempFilePath),
        fail: (err) => {
          if (err && err.errMsg && err.errMsg.indexOf('cancel') >= 0) return;
          if (wx.chooseImage) {
            wx.chooseImage({
              count: 1,
              sizeType: ['compressed'],
              success: (r2) => handlePath(r2.tempFilePaths && r2.tempFilePaths[0])
            });
          }
        }
      });
    } else if (wx.chooseImage) {
      wx.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        success: (r2) => handlePath(r2.tempFilePaths && r2.tempFilePaths[0])
      });
    }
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
      wx.showToast({ title: zh ? '请先阅读并同意隐私指引与协议' : 'Please agree to Privacy Policy first', icon: 'none' });
      return;
    }
    const name = String(this.data.authNickname || '').trim();
    if (!name) {
      wx.showToast({ title: zh ? '请填写创作者昵称或署名' : 'Please enter your creator name', icon: 'none' });
      return;
    }
    const phone = auth.normalizePhone(this.data.authPhone);
    if (!auth.isValidPhone(phone)) {
      wx.showToast({ title: zh ? '请填写有效手机号（用于身份核验）' : 'Please enter a valid phone number', icon: 'none' });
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
      title: zh ? `已归入：${tier.badgeZh}` : `Saved · ${tier.badgeEn}`,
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

  // --- 3-Tier Work Archive (Private / Public Free / Public Paid) ---
  onFilterArchive(e) {
    app.haptic();
    const f = e.currentTarget.dataset.filter || 'all';
    this.setData({
      archiveFilter: f,
      archiveWorks: storage.loadArchiveWorks(f)
    });
  },

  onOpenArchiveCurrent() {
    app.haptic();
    const meta = app.getShareMeta();
    this.setData({
      showArchiveModal: true,
      archEditId: '',
      archTitle: this.data.zh ? `${meta.formatZh} · ${meta.figureZh}` : `${meta.formatEn} · ${meta.figureEn}`,
      archVisibility: 'private',
      archPrice: '',
      archLicenseNote: ''
    });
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
      archVisibility: w.visibility || 'private',
      archPrice: w.priceCny > 0 ? String(w.priceCny) : '',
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
    this.setData({ archVisibility: e.currentTarget.dataset.vis || 'private' });
  },

  onArchPriceInput(e) {
    this.setData({ archPrice: String((e && e.detail && e.detail.value) || '').replace(/[^\d.]/g, '').slice(0, 8) });
  },

  onArchNoteInput(e) {
    this.setData({ archLicenseNote: String((e && e.detail && e.detail.value) || '').slice(0, 120) });
  },

  onSubmitArchiveWork() {
    app.haptic('medium');
    const zh = this.data.zh;
    const title = String(this.data.archTitle || '').trim();
    if (!title) {
      wx.showToast({ title: zh ? '请填写作品标题' : 'Please enter a title', icon: 'none' });
      return;
    }
    const vis = this.data.archVisibility || 'private';
    const price = Number(this.data.archPrice);
    if (vis === 'public_paid' && (!isFinite(price) || price <= 0)) {
      wx.showToast({ title: zh ? '付费公开作品请填写大于 0 的参考授权价' : 'Enter a valid license price (> 0)', icon: 'none' });
      return;
    }
    if (this.data.archEditId) {
      storage.updateArchiveWorkVisibility(this.data.archEditId, vis, price, this.data.archLicenseNote);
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
        priceCny: price,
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
    wx.showToast({ title: zh ? '作品存档与公开权限已更新' : 'Archive & visibility saved', icon: 'success' });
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

  onPreviewPaidLicense(e) {
    app.haptic();
    const id = e.currentTarget.dataset.id;
    const w = this.data.archiveWorks.find((x) => x.id === id);
    if (!w) return;
    const zh = this.data.zh;
    const cardText = [
      zh ? '【织锦小工坊 · 付费公开作品授权预览】' : '[Li Brocade Studio · Paid License Preview]',
      `${zh ? '作品名称' : 'Work'}: ${w.titleZh}`,
      `${zh ? '创作者' : 'Creator'}: ${w.creator || (zh ? '未署名' : 'Anonymous')}`,
      `${zh ? '参考授权价' : 'License Fee'}: ¥${w.priceCny}`,
      w.licenseNote ? `${zh ? '授权说明' : 'Terms'}: ${w.licenseNote}` : '',
      w.remixCode ? `${zh ? '作品溯源码' : 'Trace Code'}: ${w.remixCode}` : '',
      zh ? '（微信支付下单功能将在企业主体备案完成后正式开通）' : '(WeChat Pay checkout launches upon entity registration)'
    ].filter(Boolean).join('\n');
    wx.showModal({
      title: zh ? `可购授权预览 · ¥${w.priceCny}` : `Paid License Preview · ¥${w.priceCny}`,
      content: cardText,
      confirmText: zh ? '复制授权信息' : 'Copy Details',
      cancelText: zh ? '关闭' : 'Close',
      success: (res) => {
        if (res.confirm) {
          wx.setClipboardData({
            data: cardText,
            success: () => wx.showToast({ title: zh ? '授权信息已复制' : 'Copied', icon: 'success' })
          });
        }
      }
    });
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

  onDeleteUgcSubmission(e) {
    app.haptic();
    const id = e.currentTarget.dataset.id;
    const zh = this.data.zh;
    wx.showModal({
      title: zh ? '撤回投稿' : 'Withdraw Submission',
      content: zh ? '确定撤回这条内容投稿吗？' : 'Withdraw this submission?',
      success: (res) => {
        if (res.confirm) {
          ugc.deleteUgcSubmission(id);
          this.refreshState();
        }
      }
    });
  },

  onNoop() {}
});
