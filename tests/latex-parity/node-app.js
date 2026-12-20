// Loads the mini program's app.js and engine in Node with a minimal wx stub.
const path = require('path');
const ROOT = process.env.MP || path.join(__dirname, '../..');
const store = {};
global.wx = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 3, statusBarHeight: 47 }),
  getSystemInfoSync: () => global.wx.getWindowInfo(),
  getDeviceInfo: () => ({ platform: 'ios' }), getAppBaseInfo: () => ({ SDKVersion: '3.6.0', language: 'zh_CN' }),
  getMenuButtonBoundingClientRect: () => ({ top: 51, left: 296, width: 87, height: 32, right: 383, bottom: 83 }),
  vibrateShort() {}, getStorageSync(k) { return store[k] || ''; }, setStorageSync(k, v) { store[k] = v; }, removeStorageSync(k) { delete store[k]; },
  getStorageInfoSync() { return { keys: Object.keys(store) }; }, cloud: { init() {} }, canIUse() { return false; }, onWindowResize() {},
  getLaunchOptionsSync() { return { query: {} }; }, setStorage() {}, getStorage() {}, showToast() {}, showModal() {}
};
let appCfg = null;
global.App = (c) => { appCfg = c; };
global.getApp = () => appCfg;
require(path.join(ROOT, 'app.js'));
try { appCfg.onLaunch({ query: {} }); } catch (e) { console.error('onLaunch', e.message); }
module.exports = { app: appCfg, ROOT, pinzi: require(path.join(ROOT, 'engine/pinzi.js')), renderer: require(path.join(ROOT, 'engine/renderer.js')) };
