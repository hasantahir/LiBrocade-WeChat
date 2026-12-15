// Copyright (C) 2026 Hasan T Abbas, Tang Shaoyan and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// WeChat CloudBase Function: exchange one-time `code` from <button open-type="getPhoneNumber">
// for the user's WeChat-verified phone number (no SMS gateway or custom server needed).
//
// Prerequisites to enable:
//   1. Mini Program must be a verified non-personal entity (Enterprise / Organization / Studio).
//   2. Enable CloudBase in WeChat DevTools and deploy this folder ("上传并部署：云端安装依赖").
//   3. Set `FEATURE_FLAGS.enableWxPhoneQuickVerify = true` and `FEATURE_FLAGS.cloudEnvId` in engine/terms.js.

const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async (event) => {
  const code = event && event.code ? String(event.code).trim() : '';
  if (!code) {
    return { ok: false, errMsg: 'missing_code' };
  }
  try {
    const res = await cloud.openapi.phonenumber.getPhoneNumber({ code });
    const info = (res && res.phoneInfo) || {};
    const phone = info.purePhoneNumber || info.phoneNumber || '';
    if (!phone) {
      return { ok: false, errMsg: 'empty_phone' };
    }
    return {
      ok: true,
      phone,
      countryCode: info.countryCode || '86'
    };
  } catch (err) {
    return {
      ok: false,
      errMsg: (err && (err.errMsg || err.message)) || 'cloud_phone_exchange_failed'
    };
  }
};
