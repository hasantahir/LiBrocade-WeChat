# Changelog — 织锦小工坊 · Li Brocade Studio (WeChat Mini Program)

All notable changes to the WeChat Mini Program (`librocade-mp`) are documented in this file.
Licensed under `AGPL-3.0-or-later OR LicenseRef-Commercial`.

---

## [Unreleased]

### Repository
- Published as a git repository. `LICENSE` now holds the verbatim GNU AGPL v3 text, as the previous placeholder asked before publication; the copyright and dual-licence statement moved to `NOTICE`.
- Added `.gitignore` (keeps `project.private.config.json`, where DevTools stores each developer's own AppID, out of the repository).
- README: instructions for opening a cloned repository, and a link to the LaTeX package.

---

## [3.2.1] (2026-12-02)

### Added
- `CHANGELOG.md`.

---

## [3.2.0] — 2026-12-02

### Added
- **Smart Landscape Auto-Rotation:** Tall cloths (`Indigo Narrative`, `Meander Diamond`, `Forest Loom`, `All-Over`) automatically rotate 90° in landscape orientation so the long axis fills the wide viewport, with exact rotated viewport culling for smooth panning and pinch-zooming.
- **Manual Rotate Control (`↻ 旋转 / Rotate`):** Added a floating canvas toggle to rotate any design 90° on demand in either orientation; device rotation resets to smart auto-orientation.
- **Chinese Red Artist Signature Stamp (`HT Abbas`):** Replaced the orange `黎锦` square on exported postcards with a carved cinnabar-vermilion (`#B5221C`) Chinese signature chop (`H T` / `ABBAS`) with hand-pressed tilt and stone-paste (`印泥`) micro-grain. Automatically switches between Zhuwen (`朱文印`) on light backdrops and Baiwen (`白文印`) on dark backdrops, with an editable stamp name field in the Export sheet.

### Fixed
- **Landscape UI Scaling:** Replaced `rpx` measurements with physical `px` rules under `.is-landscape` across `pages/studio/index.wxss` and `pages/create/index.wxss`, preventing oversized icons, docks, and sheets on wide landscape screens (where `1rpx = windowWidth / 750`).
- **Missing-Glyph Box (`☒`) in Custom Postcard Text:** Added `sanitizeCanvasText()` to strip Unicode Variation Selectors (`U+FE00`–`U+FE0F`), zero-width marks, and unpaired UTF-16 surrogates before Canvas 2D `fillText()`, switched to an emoji-safe font stack, and raised input `maxlength` to 48.

---

## [3.1.0] — 2026-12-02

### Added
- **Portrait & Landscape Rotation Support:** Enabled `"pageOrientation": "auto"` and `"resizable": true` in `app.json` and page configs, with `onResize()` handlers recalculating WeChat capsule metrics and Canvas 2D DPR buffers.
- **Custom Postcard Typography:** Added free-text Title/Greeting and Subtitle inputs (plus a 1-tap `清空文字` option for text-free art prints) alongside the 4 blessing presets, with live thumbnail updates.
- **Selectable Export Backgrounds:** Added 5 backdrop presets for Postcard and Wallpaper exports (`竹席 Bamboo`, `宣纸 Paper`, `锦底 Cloth`, `玄墨 Charcoal`, `素白 White`) with automatic light/dark text contrast.
- **Thread-Size & Direction-Compliant Fringes:** Fringe cord thickness, tassel count, and 2-ply cotton twist pitch now scale directly with `threadSize` (`0.06–0.16 cm`). Added a `流苏方向` (Fringe Direction) control (`自动跟随 / ↕ 上下 / ↔ 左右 / 无`) and direction-aware twined heading cords; horizontal fringes (`Festival Skirt`, `Belt`) inherit exact row edge colours (`rowEdgeCol[]`).

---

## [3.0.1] — 2026-12-02

### Fixed
- Restored `DOODLE_TEMPLATES` and `SAMPLE_TXT_CHART` in `engine/motifs.js`, resolving a startup `ReferenceError` that blocked module registration in WeChat Developer Tools.

---

## [3.0.0] — 2026-12-02 — Matte Hand-Woven Edition

### Changed
- **Authentic Matte Spun-Cotton Loom Renderer (`engine/renderer.js`):** Replaced glossy rounded-capsule floats and dark ground voids with tightly packed matte cotton threads (`0.94 × Py`), subtle hand-tension micro-waver, cotton slub variation, dense warp-faced plain-weave ground ribs, and tighter authentic warp tie-downs (`maxFloat = 2–4`).
- **Loom Edge Architecture:** Added multi-stripe woven warp selvedges, plain-weave heading hems, diagonal two-tone twined heading cords (`双色辫子边`), hand-twisted multi-strand cotton tassels, and a woven Hainan bamboo mat (`竹席`) studio backdrop.

### Added
- **4 Authentic Hainan Heritage Cloth Architectures & Photo-Sampled Dye Palettes:**
  - `heritage_indigo` / `hainan_indigo` (蓝底鸟鹿山峰锦)
  - `heritage_diamond` / `hainan_ochre` (靛蓝姜黄回纹大菱锦)
  - `heritage_loom` / `hainan_forest` (墨绿对称鸟鹿花树锦)
  - `heritage_skirt` / `hainan_festival` (黑底五彩彩条筒裙锦)

---

## [2.5.0] — 2026-12-02

### Added
- **Guided Camera & Album Capture (`pages/create/`):** Added a Pre-Capture Instructions Sheet explaining what to photograph (① Central Motif, ② Border Band, ③ Colour Scheme) and what happens locally on-device.
- **Photo Quality Gate (`analyzePhotoQuality`):** Detects empty/corrupt decodes, dark/overexposed frames, low resolution (`< 120 px`), and blurry/low-contrast images before processing.
- **3-Part Brocade Extraction & Mandatory Confirmation Flow:** Extracts Motif (Pinzi lattice), Border Band (live strip preview + 8-band selector), and Colour Scheme (`photo` dynamic palette, nearest heritage palette, or current palette), requiring explicit `3 / 3` confirmation before modifying the cloth. Added a built-in `黎锦实物样` (Brocade Swatch) test sample.

### Fixed
- Replaced unreliable `wx.createOffscreenCanvas()` decoding with `wx.getImageInfo()` + hidden DOM Canvas 2D (`#photoDecodeCanvas`), added `wx.chooseImage` fallback, and cached preview Canvas 2D contexts (`withCachedCanvas`) to eliminate flicker.

---

## [2.4.0] — 2026-12-02

### Added
- **7 Middle-Pane Modes (`中心织面 / Centre`):** Added `Medallions` (八角团纹), `Diamonds` (满地菱格), `Running Key` (吉祥回纹), `Waves` (水波折纹), `Voronoi Stones` (碎石锦纹), and `Warp Ikat` (经纱扎染) alongside `Motifs` (纹样列), with Open/Balanced/Dense density control and seed randomization.
- **Multi-Motif Sequences:** Added a slot editor (`全部统一`, `1..N`) and 1-tap `🔀 混搭 (Mix)` presets for combining different motifs across middle-pane cells.
- **Ground Seeds & Dividers:** Added `✦ 地纹小花` (quincunx ground seeds) and `分隔样式` (`菱形 / 经条 / 无`) controls in the Craft sheet, synced to LaTeX export.

---

## [2.3.0] — 2026-12-02

### Added
- **4 Cloth Formats (`幅面规格`):** `Standard Panel` (`标准锦片`), `Wide Scarf` (`宽幅围巾`), `All-Over Diamonds` (`满地菱格`), and `Woven Belt` (`织锦腰带`).
- **2-Finger Pinch-to-Zoom & Double-Tap Reset** on the main Studio canvas, plus selvedge weft return loops and raking studio light.
- **Full 6-Format Serverless Export Suite:** Added live export thumbnail preview and native on-device generators for `.svg`, `.txt`, `.csv`, and `.json` alongside HD `.png`, `.wif` (WIF 1.1), and LaTeX snippets.
- **Liquid Glass Styling for Create Page:** Overhauled `pages/create/index.wxss` with frosted cards and removed unused legacy tabBar icons.

---

## [2.2.0] — 2026-12-02

### Added
- **Thread Size & Stitch Resolution Control (`0.06 cm`–`0.16 cm`):** Continuous slider + 4 tactile presets (`超细丝线`, `标准织锦`, `中粗棉纱`, `特粗手纺`) dynamically scaling stitch grid density (`nc × nr`), warp ends per stitch, parity-safe Pinzi motif resampling (`resampleMotif`), and rendered yarn diameter. Added live top-left gauge/resolution badge.

---

## [2.1.0] — 2026-12-02

### Fixed
- Resolved frozen canvas and unresponsive floating controls in WeChat Developer Tools by removing unsupported `.top-bar > view` WXSS child combinators and `pointer-events: none`, switching UI controls to `catchtap`, and scheduling repaints via `canvas.requestAnimationFrame()` with explicit `setTransform()` + `clearRect()`.

---

## [2.0.0] — 2026-12-02

### Changed
- **2026 Liquid Glass UI Redesign:** Replaced the 4-tab bar layout with a full-bleed Canvas 2D stage (`navigationStyle: "custom"`), iOS/Android WeChat capsule alignment, `@supports (backdrop-filter)` frosted glass with opaque-translucent Android fallback, 4-icon floating dock (`Style`, `Motif`, `Yarn`, `Craft`), and unified Export sheet.
- **Licensing Update:** Adopted dual license `GNU AGPLv3 + Commercial License` (`AGPL-3.0-or-later OR LicenseRef-Commercial`) with explicit permanent free access for independent hand-weavers selling handmade textiles.
