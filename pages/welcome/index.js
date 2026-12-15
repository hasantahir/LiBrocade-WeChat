// Copyright (C) 2026 Hasan T Abbas, Tang Shaoyan and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// pages/welcome/index.js — Official LIBROCODE Cover Home, Terms of Use & Creator Auth Page.

const app = getApp();
const terms = require('../../engine/terms');
const auth = require('../../engine/auth');

const ROLE_OPTS = [
  { id: 'artisan', zh: '手工艺人 / 织娘', en: 'Artisan / Weaver' },
  { id: 'designer', zh: '设计师', en: 'Designer' },
  { id: 'enthusiast', zh: '织锦爱好者', en: 'Enthusiast' },
  { id: 'enterprise', zh: '工作室 / 企业', en: 'Studio / Enterprise' }
];

Page({
  data: {
    zh: true,
    navTop: 48,
    navRightPad: 100,
    isDesktop: false,
    brand: terms.BRAND,
    viewMode: 'cover', // 'cover' | 'terms' | 'auth'
    authMode: 'register', // 'login' | 'register'
    termsData: terms.TERMS_ZH,
    termsChecked: false,
    termsReturnMode: 'cover',
    afterTermsGoDraw: false,
    profile: null,
    gateReason: '',
    returnToCaller: false,
    roleOpts: ROLE_OPTS,

    // Register fields
    regNickname: '',
    regContact: '',
    regCode: '',
    regPassword: '',
    regConfirm: '',
    regRole: 'artisan',
    codeCooldown: 0,

    // Login fields
    loginContact: '',
    loginPassword: '',
    authAgreed: false,
    wxPhoneQuickEnabled: !!terms.FEATURE_FLAGS.enableWxPhoneQuickVerify,
    wxPhoneBusy: false,
    devQuickEnabled: !!terms.FEATURE_FLAGS.enableDevQuickLogin
  },

  _codeTimer: null,

  onLoad(query) {
    const q = query || {};
    const nav = app.computeNavMetrics();
    const zh = app.globalData.lang !== 'en';
    const profile = auth.loadProfile();
    let viewMode = 'cover';
    let authMode = 'register';
    let gateReason = '';
    let returnToCaller = false;

    if (q.mode === 'auth') {
      viewMode = 'auth';
      authMode = q.tab === 'login' ? 'login' : 'register';
      returnToCaller = q.return === '1';
      try {
        gateReason = q.reason ? decodeURIComponent(q.reason) : '';
      } catch (e) {
        gateReason = q.reason || '';
      }
      // If user already has local accounts saved, default to Login for convenience
      if (!q.tab && auth.loadAccounts().length > 0) {
        authMode = 'login';
      }
    } else if (q.mode === 'terms') {
      viewMode = 'terms';
    }

    const accounts = auth.loadAccounts();
    const lastContact = (accounts[0] && accounts[0].contact) || (profile && (profile.contact || profile.phone)) || '';

    this.setData({
      zh,
      navTop: nav.navTop,
      navRightPad: nav.navRightPad,
      isDesktop: !!nav.isDesktop,
      viewMode,
      authMode,
      termsData: terms.getTermsContent(zh),
      termsChecked: terms.hasAcceptedTerms(),
      profile,
      gateReason,
      returnToCaller,
      loginContact: lastContact
    });
  },

  onShow() {
    const nav = app.computeNavMetrics();
    const zh = app.globalData.lang !== 'en';
    this.setData({
      zh,
      navTop: nav.navTop,
      navRightPad: nav.navRightPad,
      isDesktop: !!nav.isDesktop,
      termsData: terms.getTermsContent(zh),
      profile: auth.loadProfile()
    });
  },

  onUnload() {
    if (this._codeTimer) {
      clearInterval(this._codeTimer);
      this._codeTimer = null;
    }
  },

  onResize(res) {
    const nav = app.computeNavMetrics(res);
    this.setData({
      navTop: nav.navTop,
      navRightPad: nav.navRightPad,
      isDesktop: !!nav.isDesktop
    });
  },

  onToggleLang() {
    app.haptic();
    app.toggleLang();
    const zh = app.globalData.lang !== 'en';
    this.setData({
      zh,
      termsData: terms.getTermsContent(zh)
    });
  },

  onTopBack() {
    app.haptic();
    if (this.data.viewMode === 'terms') {
      this.setData({
        viewMode: this.data.termsReturnMode || 'cover',
        afterTermsGoDraw: false
      });
      return;
    }
    if (this.data.viewMode === 'auth') {
      if (this.data.returnToCaller) {
        app.clearPendingAuthAction();
        wx.navigateBack({
          fail: () => wx.switchTab({ url: '/pages/create/index' })
        });
      } else {
        this.setData({ viewMode: 'cover' });
      }
    }
  },

  onEnterDrawing() {
    app.haptic('medium');
    if (!terms.hasAcceptedTerms()) {
      this.setData({
        viewMode: 'terms',
        termsChecked: false,
        termsReturnMode: 'cover',
        afterTermsGoDraw: true
      });
      return;
    }
    wx.switchTab({ url: '/pages/create/index' });
  },

  onOpenLogin() {
    app.haptic();
    this.setData({
      viewMode: 'auth',
      authMode: 'login',
      authAgreed: terms.hasAcceptedTerms()
    });
  },

  onOpenRegister() {
    app.haptic();
    this.setData({
      viewMode: 'auth',
      authMode: 'register',
      authAgreed: false
    });
  },

  onPeekTerms() {
    app.haptic();
    this.setData({
      viewMode: 'terms',
      termsReturnMode: 'cover',
      afterTermsGoDraw: false,
      termsChecked: terms.hasAcceptedTerms()
    });
  },

  onPeekTermsFromAuth() {
    app.haptic();
    this.setData({
      viewMode: 'terms',
      termsReturnMode: 'auth',
      afterTermsGoDraw: false,
      termsChecked: this.data.authAgreed || terms.hasAcceptedTerms()
    });
  },

  onToggleTermsCheck() {
    app.haptic();
    this.setData({ termsChecked: !this.data.termsChecked });
  },

  onConfirmTerms() {
    if (!this.data.termsChecked) {
      wx.showToast({
        title: this.data.zh ? '请先勾选同意使用须知' : 'Please tick the agreement box first',
        icon: 'none'
      });
      return;
    }
    app.haptic('medium');
    terms.acceptTerms();
    if (this.data.afterTermsGoDraw) {
      this.setData({ afterTermsGoDraw: false });
      wx.switchTab({ url: '/pages/create/index' });
      return;
    }
    const backMode = this.data.termsReturnMode || 'cover';
    this.setData({
      viewMode: backMode,
      authAgreed: backMode === 'auth' ? true : this.data.authAgreed
    });
  },

  onInputField(e) {
    const field = e.currentTarget.dataset.field;
    if (!field) return;
    this.setData({ [field]: e.detail.value });
  },

  onPickRole(e) {
    app.haptic();
    const role = e.currentTarget.dataset.role;
    if (role) this.setData({ regRole: role });
  },

  onToggleAuthAgree() {
    app.haptic();
    this.setData({ authAgreed: !this.data.authAgreed });
  },

  onSwitchToLogin() {
    app.haptic();
    this.setData({ authMode: 'login' });
  },

  onSwitchToRegister() {
    app.haptic();
    this.setData({ authMode: 'register' });
  },

  onGetVerifyCode() {
    if (this.data.codeCooldown > 0) return;
    const zh = this.data.zh;
    const contact = String(this.data.regContact || '').trim();
    if (!auth.isValidContact(contact)) {
      wx.showToast({
        title: zh ? '请先输入正确的手机号或邮箱' : 'Enter a valid phone or email first',
        icon: 'none'
      });
      return;
    }
    app.haptic();
    const res = auth.requestVerifyCode(contact);
    if (!res.ok) return;
    this.setData({ regCode: res.code, codeCooldown: 60 });
    wx.showToast({
      title: zh ? `本机验证码 ${res.code}（已自动填入）` : `Local code ${res.code} (auto-filled)`,
      icon: 'none',
      duration: 2400
    });
    if (this._codeTimer) clearInterval(this._codeTimer);
    this._codeTimer = setInterval(() => {
      const next = this.data.codeCooldown - 1;
      if (next <= 0) {
        clearInterval(this._codeTimer);
        this._codeTimer = null;
        this.setData({ codeCooldown: 0 });
      } else {
        this.setData({ codeCooldown: next });
      }
    }, 1000);
  },

  finishAuthSuccess(profile) {
    const zh = this.data.zh;
    this.setData({ profile });
    wx.showToast({
      title: zh ? `欢迎你，${profile.nickname}` : `Welcome, ${profile.nickname}`,
      icon: 'success',
      duration: 1200
    });
    setTimeout(() => {
      if (this.data.returnToCaller) {
        wx.navigateBack({
          success: () => {
            setTimeout(() => app.completePendingAuthAction(), 120);
          },
          fail: () => {
            app.completePendingAuthAction();
            wx.switchTab({ url: '/pages/create/index' });
          }
        });
      } else {
        wx.switchTab({ url: '/pages/create/index' });
      }
    }, 550);
  },

  onSubmitRegister() {
    const zh = this.data.zh;
    const contact = String(this.data.regContact || '').trim();
    const code = String(this.data.regCode || '').trim();
    const pwd = String(this.data.regPassword || '');
    const confirm = String(this.data.regConfirm || '');

    if (!auth.isValidContact(contact)) {
      wx.showToast({ title: zh ? '请输入有效的手机号或邮箱' : 'Enter a valid phone or email', icon: 'none' });
      return;
    }
    if (!code || !auth.verifyCode(contact, code)) {
      wx.showToast({ title: zh ? '请先点击「获取验证码」' : 'Please tap Get Code first', icon: 'none' });
      return;
    }
    if (pwd.length < 6) {
      wx.showToast({ title: zh ? '密码请至少设置 6 位' : 'Password must be at least 6 chars', icon: 'none' });
      return;
    }
    if (pwd !== confirm) {
      wx.showToast({ title: zh ? '两次输入的密码不一样' : 'Passwords do not match', icon: 'none' });
      return;
    }
    if (!this.data.authAgreed) {
      wx.showToast({ title: zh ? '请先勾选同意《使用须知与作者权责协议》' : 'Please agree to the Terms first', icon: 'none' });
      return;
    }
    app.haptic('medium');
    const res = auth.registerAccount({
      nickname: this.data.regNickname,
      contact,
      password: pwd,
      confirmPassword: confirm,
      role: this.data.regRole,
      agreedPrivacy: true
    });
    if (!res.ok || !res.profile) {
      wx.showToast({ title: zh ? '注册信息有误，请检查' : 'Registration failed', icon: 'none' });
      return;
    }
    this.finishAuthSuccess(res.profile);
  },

  onTapQuickPhoneNeedAgree() {
    app.haptic();
    wx.showToast({
      title: this.data.zh ? '请先勾选下方《使用须知与作者权责协议》' : 'Please tick the Terms box below first',
      icon: 'none'
    });
  },

  onWechatPhoneQuickVerify(e) {
    const zh = this.data.zh;
    if (this.data.wxPhoneBusy) return;
    const detail = (e && e.detail) || {};
    if (!detail.code) {
      const msg = String(detail.errMsg || '');
      if (msg.indexOf('deny') >= 0 || msg.indexOf('cancel') >= 0) {
        wx.showToast({ title: zh ? '你取消了手机号授权' : 'Phone authorization cancelled', icon: 'none' });
      } else {
        wx.showToast({
          title: zh ? '当前暂未开通微信快捷手机号权限，请用下方方式登记' : 'WeChat quick phone unavailable — use form below',
          icon: 'none',
          duration: 2400
        });
      }
      return;
    }
    if (!wx.cloud || typeof wx.cloud.callFunction !== 'function') {
      wx.showToast({ title: zh ? '请先在开发者工具开启微信云开发' : 'Enable WeChat CloudBase first', icon: 'none' });
      return;
    }
    this.setData({ wxPhoneBusy: true });
    wx.cloud.callFunction({
      name: 'getPhoneNumber',
      data: { code: detail.code },
      success: (res) => {
        this.setData({ wxPhoneBusy: false });
        const payload = (res && res.result) || {};
        if (!payload.ok || !payload.phone) {
          wx.showToast({ title: zh ? '手机号核验失败，请用下方方式登记' : 'Phone verification failed', icon: 'none' });
          return;
        }
        const loginRes = auth.completeWechatPhoneLogin({
          phone: payload.phone,
          nickname: this.data.regNickname,
          role: this.data.regRole,
          agreedPrivacy: true
        });
        if (loginRes.ok && loginRes.profile) {
          this.finishAuthSuccess(loginRes.profile);
        }
      },
      fail: () => {
        this.setData({ wxPhoneBusy: false });
        wx.showToast({ title: zh ? '云端核验暂未就绪，请用下方方式登记' : 'Cloud verify unavailable', icon: 'none' });
      }
    });
  },

  onQuickDevLogin() {
    if (!this.data.devQuickEnabled) return;
    app.haptic('medium');
    const res = auth.loginDeveloperAccount();
    if (res && res.ok && res.profile) {
      this.setData({ authAgreed: true });
      this.finishAuthSuccess(res.profile);
    }
  },

  onSubmitLogin() {
    const zh = this.data.zh;
    const contact = String(this.data.loginContact || '').trim();
    const pwd = String(this.data.loginPassword || '');
    if (!auth.isValidContact(contact)) {
      wx.showToast({ title: zh ? '请输入有效的手机号或邮箱' : 'Enter a valid phone or email', icon: 'none' });
      return;
    }
    if (!pwd) {
      wx.showToast({ title: zh ? '请输入密码' : 'Please enter password', icon: 'none' });
      return;
    }
    if (!this.data.authAgreed) {
      wx.showToast({ title: zh ? '请先勾选确认遵守《使用须知》' : 'Please confirm the Terms first', icon: 'none' });
      return;
    }
    app.haptic('medium');
    const res = auth.loginAccount({ contact, password: pwd });
    if (!res.ok) {
      const msgMap = {
        not_found: zh ? '本机还没注册过这个账号，先点下方「去注册」吧' : 'Account not found locally — tap Register below',
        wrong_password: zh ? '密码不对，请再试一次' : 'Incorrect password'
      };
      wx.showToast({ title: msgMap[res.reason] || (zh ? '登录失败' : 'Sign in failed'), icon: 'none', duration: 2200 });
      return;
    }
    this.finishAuthSuccess(res.profile);
  }
});
