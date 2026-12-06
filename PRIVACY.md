# 用户隐私保护指引 · Privacy guide

织锦小工坊 · Li Brocade Studio 的所有计算都在用户手机上完成：没有服务器，不上传照片或文件，不需要登录，也不收集身份信息。下表是在微信公众平台填写《用户隐私保护指引》时需要声明的内容（设置 → 服务内容声明 → 用户隐私保护指引）。

All of Li Brocade Studio runs on the user's phone: there is no server, photos and files are never uploaded, there is no sign-in, and no identity information is collected. The table lists what to declare in the privacy guide on mp.weixin.qq.com (Settings, Service content statement, User privacy protection guide).

## 需要声明的信息 · Items to declare

| 信息类型（平台选项） | 接口 · API | 用途（可直接填写） |
|---|---|---|
| 选中的照片或视频信息 | `wx.chooseMedia`（拍照或相册；旧版基础库回退 `wx.chooseImage`） | 用于在本机从你拍摄或选择的照片中提取纹样、花带和配色，照片不会上传。 |
| 摄像头（平台为拍照列出此项时） | `wx.chooseMedia`，`sourceType: ['camera']` | 用于拍摄黎锦实物照片以提取纹样，照片只在本机处理。 |
| 选中的文件 | `wx.chooseMessageFile` | 用于读取你从微信聊天中选择的织稿文件（TXT、CSV、WIF、JSON），在本机生成纹样，文件不会上传。 |
| 相册（仅写入）权限 | `wx.saveImageToPhotosAlbum` | 用于把你生成的明信片、壁纸或品字织稿图片保存到手机相册。 |
| 剪切板 | `wx.setClipboardData` | 用于复制 LaTeX 代码或织稿文本，方便你粘贴使用。 |
| 发送文件到聊天（平台列出时） | `wx.shareFileMessage` | 用于把你导出的织稿文件（WIF、SVG、TXT、CSV、JSON）发送到你选择的微信聊天。 |

The two rows marked "when listed" depend on the options the platform shows for the APIs found in the uploaded version; WeChat lists the required items itself. If no matching option appears for `wx.shareFileMessage`, mention it in the supplementary description instead.

## 其他填写项 · Other fields

- 信息保存 · Storage: 照片和导入文件只在当前使用过程中于本机内存处理，不上传服务器；用户的织锦草稿参数、界面语言和最近使用的纹样仅保存在本机小程序缓存（`wx.setStorageSync`）用于断点续织，不上传，不收集身份信息。
- 信息共享 · Sharing: 不向任何第三方共享或转让，不公开披露。
- 联系方式 · Contact: （填写项目联系邮箱 · fill in the project contact e-mail）

## 用户同意 · Consent

自 2023 年 10 月起，调用上述接口前用户须同意隐私保护指引；未同意时接口返回含 `privacy` 的错误。本程序在这种情况下会提示用户先同意指引（`app.explainPermissionFailure`），被拒绝的相册等权限会引导用户到设置中开启。

Since October 2023, users must agree to the privacy guide before these APIs work; otherwise they fail with an error that mentions `privacy`. The program then explains what is needed (`app.explainPermissionFailure`) and, for a refused album permission, offers to open Settings.
