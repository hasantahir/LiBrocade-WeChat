# Changelog — 织锦小工坊 · Li Brocade Studio (WeChat Mini Program)

All notable changes to the WeChat Mini Program (`librocade-mp`) are documented in this file.
Licensed under `AGPL-3.0-or-later OR LicenseRef-Commercial`.

---

## [3.16.0] (2026-12-22)

### Added
- **Variations (变化 · 换一批)** at the top of the 版式 sheet (`engine/variations.js`): four live thumbnails, the design as it is and three near it. A variation keeps the main motif, the colours, the cloth, the thread and every other choice; it changes the motif beside the main one (from the same group: animals, plants, ...), the side bands and how the colours are dealt out. A drawing of one's own stays where it is. A tap weaves it, 撤销 brings the design back, and the thumbnails follow when the colours or the thread change. They are drawn one at a time, only while the sheet is open.
- **Checks before weaving (织前检查)** on the spec sheet: whether the cloth holds together, the longest float, the number of different pattern rods and the most bobbin passes in a row, the last three beside a guide value. The guides (10 mm, 30 rods, 6 passes) are provisional, to be agreed with the weavers, and the page says so.
- **Row-by-row instructions (逐行织造说明)** on the spec sheet: counted in bricks or warp ends, from the left or the right, to copy or to send as a text file. They use the sheet's own allowances and yarn lengths. Read back by a test, they give every row of the cloth exactly.
- **Counted row in the draft:** with 逐纬 on, the row is shown as it is counted from the left (how many bricks of which yarn). 织前检查与说明 in the draft opens the spec sheet.

### Changed
- What the draft and the spec sheet called the longest float was the widest stretch of one colour, 15 bricks for a thread that is tied down at every brick. It is now called that (最宽同色段), and the longest float is given in mm.
- The spec sheet numbers the pattern yarns as the instructions do (花1, 花2, ...).
- Instructions: repeats are folded, `（地1 花2×1）×46`; yarns that the cloth does not use are no longer listed.

### Fixed
- **A drawing's colours changed in the exported draft and in the cloth** (reported by an artisan). The draft was drawn in the yarns of the cloth palette, not in the colours on the paper; and when colours had been picked, a yarn close to the navy ground (the navy itself) was dropped and the ones after it moved up a place: navy became red, gold green, green cream. The fifth colour was always lost. A drawing now keeps its five colours and their order in the draft, the preview and the cloth; the ground gives way instead (indigo, else black, else undyed cotton). The colours are saved with the drawing. A motif taken from a photo is woven in the photo's colours until a colour is picked.
- **品字格 symmetry:** on odd rows a stitch of a motif's filled body can fall on the joint between two bricks. The loom always took the right-hand brick, so a motif and its mirror image differed by a brick here and there. Same rule as librocade's `layout-budget=auto`; 174 of 180 test designs are the same in both, stitch for stitch, and the others differ inside the motif pane only.
- Colour thumbnails of a 品字格 cloth were squeezed to half their width.
- 换分隔 on a belt with a centre pattern turned the belt into a patch.
- When a text file cannot be saved, the whole text is copied, not its first 6000 characters.

### Removed
- The drawing code of the retired cloth formats (heritage loom, indigo, diamond and skirt, scarf, all-over): 32 KB. Designs saved with them open on the patch, as since 3.14. 324 designs were compared before and after; none changed. Main package: 1471 KB with the additions above (1486 before).

## [3.15.0] (2026-12-21)

### Changed (Hasan)
- **Balance between motifs and bands at every thread size** (`engine/composer.js`: `resolveLayoutBudget`): the border, chain rows and dividers are kept or left out so that the bands take about a quarter of the cloth on each side, and the motifs are sized to fill the pane.
- **Woven look** (`engine/renderer.js`, `engine/fibers.js`): rounded matte grains with ply twist, ground mottle, paired fringes, a close-up card under the patch, and drafts with row and column numbers.
- **Loom page:** 实织 | 织稿 switch, view strip, menu, and a tap on the cloth hides the controls. The app's own bands (hex crosses, bead chain, chevrons, flowers) are redrawn to the full band height.
- **Warp ikat** fills the pane with feathered diamonds; the built-in styles use the standard thread. Starter shapes on the drawing page grow with the grid. The old motif bitmaps are gone (thumbnails come from `engine/figures-data.js`).

### Fixed (review of these updates)
- **Speed:** each grain had its own colour, so each was filled on its own and most needed a new sprite. A redraw took 18 to 30 times as long as in 3.14 (phone view 488 ms instead of 27; print export 2.8 s, with 4905 temporary canvases). Tones now go in steps of 2 % (ground 1 %), and grains of one tone are drawn together: about 85 ms and 0.14 s in the same test, no new canvases on a repeated redraw. Sprites are baked at the screen's resolution, so close-ups are sharp on 2x screens.
- **Symmetry:** with left-right symmetry the two separators of a pair have the same width and distance from the axis, seeds are placed in mirrored pairs, and the motifs right of the middle mirror those on the left to the stitch. A separator that touches a motif becomes a small lozenge before it becomes single stitches. A separator no longer runs into a drawn motif.
- **Twined edge cord:** it lay on row 5, across the border, and across the bands at coarse thread. It now lies in the plain margin (on the belt, in the edge row).
- **Artisan spec sheet:** the patch was given as 12.6 x 33.6 cm and the belt as 100.8 cm long, so warp and yarn lengths were wrong (since 3.14, when bricks became twice as wide as tall). Sizes, ends and picks per cm and yarn lengths now follow the cloth.
- **LaTeX export:** 回纹, 水波 and 碎石 centres did not compile (librocade has no such fields; they are now written out as stitch shaders). The fifth drawing colour was lost. The rows, motif size, seed spacing, pane colour and yarn order that the app uses are written out, so that librocade weaves the same layout at every thread size. Compiled with LuaLaTeX for 31 designs.
- **Undo on the drawing page** brings back the grid (品字格 or 田字格) together with the drawing.
- The preview of the app's own bands shows them as they are woven.

## [3.14.0] (2026-12-20)

Brings the loom up to the LaTeX package (`librocade`, branch `artisan-feedback`).

### Changed
- **Two cloths of known size:** the patch (标准锦片, 12 × 8 cm) and the belt (织锦腰带, 4 × 24 cm, woven lengthwise from the bottom up), as librocade's default cloth and `layout=belt`. The heritage formats, the scarf and the all-over cloth are gone from the picker; designs saved with them open on the patch (`app.js`: `knownFormat`). The weave-direction choice is gone: a belt is always woven lengthwise.
- **Thread size is librocade's stitch size:** 0.040 to 0.100 cm, with librocade's grids as presets: fine (24 a cm), standard (17.5, the default) and coarse (12). The cloth keeps its size in cm; columns = width / (stitch × brick aspect), an odd number, and rows = height / stitch, as in LaTeX. A 品字 brick is twice as wide as tall (`warpAspect` 2) in the preview, the draft, the booklet and the exports.
- **Motifs, bands and layout as LaTeX weaves them** (`engine/composer.js`, `engine/loom.js`, `engine/figures-data.js`): the 91 figures are drawn from their librocade geometry by a port of librocade's loom rasteriser, at the unit librocade chooses for the cloth (so a finer thread gives larger, more detailed motifs), with the figure fit of 3.6, mirrored halves, figure colours, separators (diamonds, arrows, stripes, none) and density. The rows follow librocade's layout: margin, dotted or dashed border, chain rows, the five bands (wave, lattice, road, mountain, frogs), dividers, pane edge teeth and seeds; the selvedge is librocade's warp stripes. Belts follow `layout=belt` (unit, number of figures, separators). Checked against LuaLaTeX: the loom gives the same stitches as LaTeX on all 1056 path figure tiles (91 figures, both lattices, units 1 to 6) when given the same geometry; on whole cloths (patch at the standard grid, belt, square patch at the coarse grid) they agree on 88 to 95 % of the pattern stitches; the rest are one-stitch differences along slanted edges, where a coordinate lies half-way between two stitches and TeX's own rounding (pt to cm) decides it. Colours chosen at random differ, as the app does not reproduce TeX's random numbers.
- The bands list puts librocade's five first; the app's own bands (hex crosses, bead chain, chevrons, flowers) stay. The earlier "zigzag" band is librocade's wave.
- **LaTeX export** writes the `\librocade` call for the same cloth with librocade's own keys (`width`/`height` or `layout=belt`, `grid` or `stitch size`, `lattice`, `technique`, bands, `figure sequence`, `density`, `separator`); palettes that librocade lacks are declared with `\DeclareLiPalette`. The earlier export used keys that librocade does not have (`dialect`, `structure`). Tested with LuaLaTeX.
- Remix codes encode the new thread sizes and the frogs band; codes shared before still read.
- **Computers:** the app no longer declares `"resizable"`, so WeChat on a Mac or Windows PC shows it in a phone-sized window and scales the whole page when the window is enlarged. With `"resizable": true` every rpx size grew with the window and each page was a magnified phone page. Only Mac and Windows count as desktops; an iPad saves to the album and uses the camera.

### Fixed
- **Drawing keeps its colours when the grid changes** (`pages/create`, `engine/pixel-ops.js`): switching between 品字格 and 田字格 turned the drawing into one colour. The square grid now keeps the colours; warp patterning (经线提花, one colour on a two-layer warp) is a separate choice. Switching back restores the drawing exactly.
- **Thread size now changes the motifs and the side bands**, which were fixed bitmaps before.
- The weaving booklet's cloth size uses the brick aspect of the lattice.
- The JSON record gives the cloth's size in cm and its format.

## [Unreleased]

### Fixed
- **Symmetric designs now stay symmetric once woven (`engine/pinzi.js`):** binding points were chosen by scanning each float from left to right with a twill counted by column, so two floats that mirror each other got different binding points. A motif drawn symmetrically on the grid therefore looked lopsided in the preview and in every export, although the grid itself was symmetric. The new `symmetricTies()` lays out the binding points of every float, face and back, as a palindrome about the centre of the float, and measures the tie pattern from that centre, so a twill opens out as a chevron (人字). Floats still never exceed `maxFloat`, and no binding point falls on an end cell. Measured on the star, frog and human figures: 55 → 0, 15 → 0 and 3 → 0 binding points without a mirror partner.
- Binding is slightly denser than before (the star has 80 binding points instead of 55), since both halves of a float are bound alike.

### Added
- **Extended Vector & Industrial Textile Exporters (`engine/exporters.js`, `pages/studio/`):**
  - Added pure-JS zero-dependency encoders for **20 professional formats**: Native Vector **PDF 1.4**, Flat-Colour **CAD SVG**, **1-bit 300 DPI TIFF**, **24-bit BMP**, Jacquard **EP / WEA / S01 / DAT**, and Embroidery **DST / PES / EXP / JEF / VP3** (plus **WIF / SVG / JPG / TXT / CSV / JSON / LaTeX**).
  - Added **Stitch / Dot Matrix / Vector** 3-view preview modes, crisp dark cell-to-cell separators, flat vivid default (daylight gradient OFF by default), `＋`/`－` precision zoom (`0.5×–6.0×`), reusable **Motif Unit Library** (`engine/storage.js`), **2-Level Motif Taxonomy** (`传统纹样` 6 subcategories + `创新纹样`), **Creator Attribution**, and built-in **Tool Usage Tutorial**.
  - Added **4-Tab Platform Architecture** (`文化介绍` / `织锦学习` / `符号及创作` / `我的`), full bilingual EN/ZH parity (including `wx.setTabBarItem` sync across all 4 tabs), compliance **Filing & Team Credits Footer** (`Hasan T Abbas`, `唐劭岩（Tang Shaoyan）`, `符桂英`, `王芳`, `杨美娇`), and `Dialogs/` packaging exclusion.
  - Added **Warp Jacquard (经线提花 · 双层经线 · 田字格)** across Studio and the 180-cell Chart Designer (`WARP_JACQUARD_PRESETS`, `buildWarpJacquardColumnHexes`, column-locked dual-layer rendering, binary warp pick-up tool, and yin-yang complementary back face), plus cleaned up single-face weft brocade back-pass rendering (`engine/renderer.js`).
  - Added **On-Device Traditional Symbol Recognizer** (`engine/symbol-recognizer.js`) matching photographed or hand-drawn motifs against documented traditional Li symbols with Top-3 confidence scores, cultural meaning, and 1-tap standard motif apply.
  - Upgraded **Creator Registration** (`engine/auth.js`, `pages/mine/`) with phone validation, certificate type & photo upload (`非遗传承人证 / 职业技能证 / 教师资格证`), profile visibility toggle, and automatic **Free Open-Source (AGPLv3) vs Commercial Tier** assignment.
  - Added **3-Tier Work Archive & Publication Settings** (`engine/storage.js`: `private / public_free / public_paid` with CNY license fee & purchasable license preview card) and **Member UGC Submission + Platform Review Queue** (`engine/ugc.js` on `pages/culture/`, `pages/learn/`, and `pages/mine/`).
  - Added `devtools`-only Canvas 2D safe-area workaround & haptic shake guard so WeChat DevTools 2.x simulators debug cleanly (zero impact on real devices).
  - Added project task roadmap (`ROADMAP.md`).
  - Removed the confusing **Back / Face** toggle button from the Studio canvas (weaving back carries vary by artisan technique) and fixed **Draft (`织稿`)** parity & interactivity: removed phantom black `backties` blobs from empty ground cells, always render the full active cloth 1:1 in Draft mode, and wired full **90° Rotation (`↻ 旋转`)**, **Zoom (`＋ / －`)**, and pinch/pan support into `renderDraft()` (`engine/renderer.js`, `pages/studio/`).
  - **True Vertical Narrow-Belt Weaving & User-Selectable Grid/Weave Direction (`app.js`, `engine/pinzi.js`, `pages/studio/`):** upgraded `织锦腰带` (`belt`) to weave bottom-to-top along vertical warps by default (`weaveDir: 'auto' → 'vertical'`, upright vertically stacked motif registers with horizontal bead dividers & vertical top/bottom fringes, matching real Hainan Li backstrap narrow-belt weaving), and added a 3-way **`格子与织造方向` (`自动 / 横向织锦 / 纵向织带`)** selector in Craft Tab 1 so artisans can switch lattice/weave orientation on any format.
  - **Studio Top-Bar Capsule Overlap Fix (`pages/studio/index.wxss`):** tightened `.top-bar`, `.nav-pill`, `.icon-pill`, and `.export-pill` flex sizing so `导出` never overlaps WeChat's right capsule (`••• ○`) on narrow screens even when Undo (`↩`) is active.
  - **macOS / Laptop Desktop WeChat Deep Adaptation (`app.js`, `app.wxss`, all 5 pages + `packages/artisan/spec`):**
    - Separated compact Mac windows (`isDesktop`, e.g. 414×736) from wide MacBook / laptop screens (`isWideDesktop`, `>= 760px`) and prevented wide laptops from colliding with short-phone `.is-landscape` rules or auto-rotating vertical belts sideways.
    - Built a true **Split-Pane Laptop CAD Workspace** in `pages/studio/` (floating right-hand 396px Glass Inspector sidebar while the live brocade canvas stays visible & interactive on the left, persistent bottom dock tab switching, live `wx.onWindowResize` redraws, `cursor: grab/pointer` + hover feedback, and 1-click `⟲ 复位` view reset).
    - Built a **2-Column Laptop Chart Designer** in `pages/create/` (480×480px 1:1 square Pinzi/Square drawing pad on the left, live cloth/draft previews & export actions on the right, plus true 340×340px square calibration on compact 414px Mac windows).
    - Added **`wx.saveFileToDisk`** native macOS Finder / Windows Explorer Save dialog support (`app.saveFileSmart()` & `app.saveImageSmart()`) across all 20 CAD/PDF/SVG/WIF/PNG/JPG/A4-Spec exports, `wx.openDocument` PDF fallback, `app.pickImageSmart()` (`camera` → Mac Finder), and suppressed desktop-unsupported `wx.vibrateShort`.
- `tests/run.js`: expanded to **101 automated checks** (all passing; main package ~997 KB).

---

## [3.7.0] (2026-12-07)

### Added — Textile CAD Stage 3: Mobile Charting & Organic Reach
- **Motif Stamp Library for the `181×181` Chart Designer (`engine/motifs.js`, `pages/create/`):**
  - Added a dedicated **`🔖 印章 / 🔖 Stamp`** mode beside Brush & Eraser in Pinzi Draw with **10 reusable Hainan Li geometric & heritage stamps** (`回纹菱`, `水波纹`, `八角星`, `斜十字`, `叠山纹`, `坡鹿`, `孔雀`, `青蛙`, `大力神`, `椰树`).
  - Supports **`1× / 2×` scale**, **1-tap `铺满一行` (Tile Row)** horizontal band fill, automatic `L/R` & `T/B` symmetry mirroring, active yarn channel colour mapping, Pinzi even-row parity alignment, and full Undo history.
- **Soft Product Mockups on Postcard Export (`engine/mockup.js`, `pages/studio/`):**
  - Added **`文创实物` (`Mockup`)** directly inside the Export sheet with 3 zero-dependency Canvas 2D scenes: **🖼️ 胡桃木画框 (Museum Wall Frame)**, **🧣 丝棉围巾 (Draped Scarf with vertical fold shading)**, and **🛋️ 民族抱枕 (Curved Brocade Cushion)** — rendered live in the Export preview and exported at Print-HD `2400×3000`.
- **32-Char Remix Code & Pure-JS Scannable QR Badge (`engine/remix-qr.js`, `engine/renderer.js`, `app.js`, `pages/studio/`):**
  - Added `encodeRemixCode()` / `decodeRemixCode()` packing canonical Studio state (format, palette, fiber, yarn-slot permutation, lattice, warp stripes, figures, seed, symmetry) into a human-typeable **27-char checksummed Base36 code (`LB3-XXXX-XXXX-XXXX-XXXX-XXXX`)**.
  - Added a pure-JS **ISO/IEC 18004 Version 3-L (`29×29`) QR code generator** (`makeQrMatrix`, `drawQrBadge`) stamped optionally (`📱 附续织二维码`) onto Postcards & Product Mockups, paired with 1-tap **`🔑 复制续织码`** in Export and **`🔑 输入好友 32 位续织码`** in the Style sheet (plus `?remix=` share-link decoding in `app.js`).
- **Tests (`tests/run.js`):** Expanded to **75 automated checks** verifying all 3 stages end-to-end while keeping the main package compact (~710 KB, well under 1.5 MB).

---

## [3.6.0] (2026-12-07)

### Added — Textile CAD Stage 2: Waist-Loom Mechanics + Pinzi Draw Eraser Tool
- **Explicit Eraser Tool in Pinzi Draw (`pages/create/`):**
  - Added a dedicated **`🧽 橡皮 / 🧽 Erase`** toggle pill beside the 5 yarn colours with an active **`1×1 / 3×3`** brush-size switcher, symmetry-aware erasing (`L/R` & `T/B`), undo history, and a dashed terracotta canvas highlight (`doodle-canvas-erasing`) so Eraser mode is unmistakable at a glance.
- **Bamboo Pick-Up Rod Deduplication & 4-Zone Loom Peg Plan (`engine/pinzi.js`, `engine/renderer.js`, `pages/studio/`):**
  - Added `extractPatternRodPlan(woven)` deduplicating identical weft-pick sheds into minimum reusable bamboo pick-up rods (`挑花杆清单`), displaying unique rod count and reuse percentage strictly inside Loom Mode (`织稿 → 杆单`).
  - Upgraded `renderDraft()` with an optional 4-zone loom layout (`showPegPlan`): **Top Warp-Colour Strip (`经纱排列`)**, main counted Pinzi/Square draft, and **Right Bamboo Rod Lifting Matrix (`挑花杆提综矩阵`)** with 1-tap rod row highlighting (`highlightRodId`).
- **Scrollable 16-to-24-End Weft/Warp Cross-Section Strip (`engine/cross-section.js`, `pages/studio/`):**
  - Added `buildRowCrossSection()` and `renderCrossSection()` inside Loom Mode (`织稿 → 剖面`), showing vertical warp-end cross-sections, plain-weave ground tabby interlacement, top-face supplementary pattern weft floats (`单面织`), amber tie-down lock points (`挑线固结`), discontinuous back carries (`背面过线`), and Pinzi odd-row half-brick stagger.
  - Tap any row directly on the Draft canvas or step `▲ / ▼` & scroll `◀ / ▶` across warp ends in real time.
- **Warp-Stripe Sequence Builder (`app.js`, `engine/pinzi.js`, `pages/studio/`):**
  - Added a dedicated **`经纱彩条` (Warp Stripes)** tab inside the existing `配色` (Yarn) drawer with 4 authentic Hainan Li presets (`默认素边`, `红金织边`, `五彩筒裙`, `靛白细条`), tap-to-add/cycle/remove counted warp-end recipes (`1 / 2 / 4 / 6 根`), and **`仅左右织边` (Selvedges) / `满幅经纱彩条` (Full Skirt)** modes — automatically syncing with live cloth weaving, Draft top warp strip, vertical fringes, and Stage 1's Backstrap-Loom Yarn Calculator.
- **Tests (`tests/run.js`):** Expanded to **71 automated checks**; main package remains compact at **695 KB** (well under 1.5 MB).

---

## [3.5.0] (2026-12-07)

### Added — Textile CAD Stage 1: Yarn Materiality, Dialect Colorways, Diagnostic Float Checker & Artisan Spec Subpackage
- **Canonical State Schema & Subpackage Split (`app.json`, `app.js`):**
  - Persisted `fiberProfile`, `yarnSlotOrder` (`[0,1,2,3,4]`), `gauge` (`crimpPct`, `loomWasteCm`, `fringeCm`, `maxFloatWarn`), and optional postcard `sealText` locally via `wx.setStorageSync`.
  - Registered lazy-loaded WeChat subpackage `packages/artisan` (`packages/artisan/spec/index`), keeping the main package at **652 KB** (well under WeChat's 2 MB limit).
  - Capped live Studio canvas DPR at `2` (`Math.min(2, pixelRatio)`) to maintain locked 60 FPS on mid-range Android devices while keeping Print-HD PNG exports sharp.
- **Pre-Baked Yarn Fiber Profiles (`engine/fibers.js`, `engine/renderer.js`, `pages/studio/`):**
  - Added 4 authentic Hainan fiber material profiles (**手纺土棉 Handspun Cotton**, **黎族木棉 Kapok**, **精梳细棉 Combed Cotton**, **桑蚕丝线 Mulberry Silk**) with pre-baked `32×16` offscreen sprite caching (`source-atop` LRU-32 tint cache) and fiber-specific slub, sheen, twist pitch, and linear density factors, controlled via a compact material pill strip inside the existing `配色` (Yarn) drawer.
- **5 Hainan Li Dialect Colorways & O(1) Yarn Slot Swapping (`engine/palettes.js`, `engine/thumb.js`, `engine/pinzi.js`, `pages/studio/`):**
  - Added `DIALECT_COLORWAYS` (Ha 哈 / Qi 杞 / Run 润 / Sai 赛 / Meifu 美孚) with live `renderColorwayThumb()` indexed PNG mini-previews of the user's active pattern (zero extra `<canvas>` allocations).
  - Added O(1) `applyYarnSlotOrder()` yarn channel permutation (`🔄 换纱序` rotate + tap-two-swatches-to-swap + reset) without mutating stitch geometry.
- **Read-Only Diagnostic Float Checker (`engine/pinzi.js`, `engine/renderer.js`, `pages/studio/`):**
  - Added `scanLongFloats(woven, threshold)` and a compact Loom Mode (`织稿`) status pill cycling `关 / >5 / >3 / >7` to highlight over-long floats in amber/red on the Draft grid without auto-binding or altering `通经断纬` contours.
- **Artisan Spec Sheet, Backstrap-Loom Yarn Calculator & Tap-to-Edit Postcard Seal (`packages/artisan/`, `engine/renderer.js`, `pages/studio/`):**
  - Added `packages/artisan/calc.js` and `packages/artisan/spec-renderer.js` computing finished `cm × cm`, warp ends, ground/pattern picks, EPI/PPI, unique pattern rods, and per-colour meters & grams (factoring configurable crimp `10–15%`, waist-loom tie-on waste `30–50 cm`, fringe, back carries/turns, and fiber `tex`), with A4 `1654×2339` PNG export and 1-tap `.wif` sharing via `wx.shareFileMessage`.
  - Added optional tap-to-edit weaver signature seal (`无印章 | 黎锦 | 自定义 1–4 字`, default empty so postcards remain watermark-free) plus a subtle studio colophon on Postcard exports.
- **Tests (`tests/run.js`):** Expanded to **67 automated checks** verifying all Stage 1 capabilities, WXML handler parity across Studio & `packages/artisan/spec`, and main-package size budget (`< 1.5 MB`).

---

## [3.4.3] (2026-12-07)

### Fixed — Subdivision Flag Emoji Rendering (`🏴󠁧󠁢󠁳󠁣󠁴󠁿`, `🏴󠁧󠁢󠁥󠁮󠁧󠁿`, `🏴󠁧󠁢󠁷󠁬󠁳󠁿`) on Exported Postcards & Share Cards
- **Inline vector subdivision flags (`engine/renderer.js`):** Added `fillTextWithFlags()` and `drawInlineSubdivisionFlag()` so Unicode tag-sequence subdivision flags (such as the Scottish Saltire `🏴󠁧󠁢󠁳󠁣󠁴󠁿` in `"with ❤️ from 🏴󠁧󠁢󠁳󠁣󠁴󠁿"`, plus `🏴󠁧󠁢󠁥󠁮󠁧󠁿` and `🏴󠁧󠁢󠁷󠁬󠁳󠁿`) render as crisp rounded-corner vector flags inline on Canvas 2D exports instead of falling back to a bare black flag `🏴` on Android/iOS Skia.
- **Input length headroom (`pages/studio/index.wxml`):** Raised custom postcard title & subtitle `maxlength` from `48` to `80` so multi-codepoint emoji sequences never truncate mid-tag.
- **Tests (`tests/run.js`):** Expanded to **59 automated checks** verifying inline vector Saltire rendering on Postcard exports.

---

## [3.4.2] (2026-12-07)

### Fixed — Authentic Horizontal Repp Ground Ridges Parallel to Pattern Weft Floats (`经面纬棱`)
- **Textile-accurate ground weave orientation (`engine/renderer.js`, `engine/pinzi.js`):**
  - Replaced perpendicular vertical ground `warpRib` stripes with **horizontal warp-faced plain-weave repp ridges (`经面纬棱`)** running **parallel** to the supplementary pattern weft floats (matching physical Hainan Li backstrap brocades, where tightly packed vertical warp ends arch sharply over each firmly beaten horizontal weft pick to produce prominent horizontal ridges with crisp dark weft-to-weft troughs).
  - Preserved 100% of warp-dyed ikat (`美孚扎染`), warp stripes (`field:stripes`), and multi-stripe vertical selvedges by scanning horizontal runs per row, added subtle micro warp-end interlacement grain at macro zoom (`detail >= 3`), and tuned float thickness (`0.84 * Py`) so consecutive pattern rows sit cleanly on their matching horizontal ridges.
  - Added matching horizontal repp grooves to vector SVG exports (`generateSvg()`).
- **Tests (`tests/run.js`):** Expanded to **58 automated checks** verifying horizontal repp ridge orientation (`horizGround > 80 && vertGround === 0`).

---

## [3.4.1] (2026-12-07)

### Added & Fixed — 5-Colour Draw Palette, Centered Mirror Axis, Glitch-Free Pinch/Pan, Aligned Yarns, Left-to-Right Loom Animation & Inherent Photo Symmetry
- **5-Colour Draw Palette (`pages/create/`, `engine/palettes.js`, `engine/pinzi.js`, `engine/storage.js`, `engine/renderer.js`):**
  - Expanded the Pinzi/Square Chart Designer from 3 to **5 distinct yarn colours** (`getPaletteBrushHexes`, values `1..5` + eraser `0`), preserved end-to-end across RLE local persistence, live previews, Studio cloth weaving (`customSlots`), and printable numbered PNG chart legends.
- **Exact Dead-Center Mirror Axis (`pages/create/index.js`, `pages/create/index.wxml`):**
  - Switched chart presets to odd dimensions (`21`, `41`, `61`, `91`, `121`, **`181` cells**) and aligned the vertical & horizontal dashed gold symmetry axes to the exact mathematical reflection coordinates `(mirrorAxisX, mirrorAxisY)`, hiding each axis cleanly when its mirror toggle is off.
- **Glitch-Free 2-Finger Pinch (Zoom In & Out) & 1-Finger Drag Pan (`pages/studio/index.js`):**
  - Replaced cropped viewport snapshots with an **uncropped full-cloth (`1.0×`, transparent backdrop) offscreen bitmap cache (`ensureFullClothCache`)** so zooming out from `3×` to `0.6×` or dragging with 1 finger never reveals clipped edges or blank voids, while keeping 2-finger pinch strictly for zooming in/out and 1-finger drag strictly for panning.
- **Grid-Aligned Thread & Yarn Rendering (`engine/renderer.js`):**
  - Removed random vertical yarn `waver` jitter, centered float body/rim/shadow symmetrically on the exact row centerline `(run.r + 0.5) * Py`, and inset diagonal S-twist shear bounds (`twistInset`) so twist grooves never protrude past cell boundaries.
- **Left-to-Right Backstrap Loom Animation (`engine/renderer.js`, `pages/studio/index.js`):**
  - Rebuilt `▶ 织一遍` (`onWeaveAnimate`) to weave authentically from **left to right** across taut bare unwoven warp threads, simulating the open shed (`梭口`), pulsing rosewood sword beater (`打纬木刀`), bamboo pattern heddle rod (`挑花竹竿`), and vertically sweeping bamboo shuttle (`竹梭`) trailing active pattern weft.
- **Inherent Symmetry Detection & 1-Tap Override on Photo Upload (`engine/importer.js`, `pages/create/`):**
  - Added `detectInherentSymmetry()` plus consensus `mirrorGridX()` and `mirrorGridQuad()` (healing single-side lighting dropouts while discarding isolated 1-brick dust), automatically suggesting L/R or 4-way symmetry on photo upload and exposing 1-tap `原图 / 左右对称 / 四向对称` controls directly on Card 1.
- **Tests (`tests/run.js`):** Expanded to **57 automated checks** verifying all 6 upgrades.

---

## [3.4.0] (2026-12-07)

### Added & Fixed — Artisan Weaver Feedback (Exact Diamond Symmetry, Realistic Warp-Faced Ground & 180-Cell Downloadable Chart Designer)
- **Eliminated half-brick diamond asymmetry across all procedural bands & fields (`engine/pinzi.js`):**
  - Added `wrapSym()` and lattice-aligned coordinates (`xReal = c + rowOffset(lattice, r)`) with exact Pinzi half-step Manhattan metric (`2*|u| + |dy|`) across `drawOpenDiamondBand` (`鸟鹿多层锦` diamond band), `composeHeritageDiamond` (`满地回纹锦`), all 8 `drawBand` borders, `drawSerratedZigzagBand`, and central `diamonds`, `medallions`, and `crosses` fields.
  - Every diamond, nested lozenge, star-flower border, and chevron is now **100% left-right & top-bottom mirror-symmetric** (`asymRows = 0`) on both Pinzi (`品字斜格`) and Square (`标准方格`) lattices with zero half-brick lean or stray half-cell gaps.
- **Authentic warp-faced ground rendering (`engine/renderer.js`):**
  - Replaced the loud high-contrast macro checkerboard ground with **continuous parallel warp ribs and subtle matte plain-weave undulation** matching real single-face Hainan Li brocade textiles.
- **Artisan 180-Cell Downloadable Chart Designer (`pages/create/`, `engine/renderer.js`, `engine/storage.js`):**
  - Expanded the Chart Designer grid up to **`180×180` cells** (`21`, `41`, `61`, `91`, `121`, `180` presets + `±10` stepper), with **viewport-culled 60 FPS rendering**, **`1×–8×` Zoom + 2-finger pinch/pan directly on the grid**, **5-cell & 10-cell bold graph-paper counting guides**, and **4-way symmetry (`↔ 左右` + `↕ 上下` mirror)**.
  - Fixed grid-mode alignment: switching between **`品字格 (Pinzi)`** and **`标准方格 (Square)`** now faithfully preserves the chosen lattice in live previews AND when weaving into the Studio cloth (never forcing Pinzi onto Square drawings).
  - Added **1-tap `📥 下载高清图纸 (Save Chart PNG)`** powered by `renderArtisanChart()` (up to **`2880×3100 px`**, numbered row/column margins every 5/10 cells, yarn stitch-count legend, zero watermark) so weavers can download and weave directly from their chart.
  - Upgraded `engine/storage.js` with Run-Length Encoding (`encodeRowRle` / `decodeRowRle`) so `180×180` drafts persist compactly across WeChat interruptions.
- **Tests (`tests/run.js`):** Expanded to **54 automated checks** including mathematical zero-asymmetry proofs on both Pinzi & Square lattices and a `180×180` RLE persistence + `2880×3100` chart render check.

---

## [3.3.4] (2026-12-06)

### Improved — Panoramic Brocade Recognition Accuracy, 60 FPS Pinch-to-Zoom & Print-HD PNG Exports
- **High-accuracy panoramic motif & color recognition (`engine/importer.js`, `engine/pinzi.js`, `pages/create/`):**
  - Increased aspect-preserving photo decode resolution from `180 px` to **`360 px`** so fine woven stitches and diagonal feather gaps survive before grid sampling.
  - Upgraded `rgbaToMotif()` to scale panoramic friezes up to **`89` stitches wide** while preserving vertical row density (default `29` rows, Fine-Tune up to `51` rows) instead of crushing 3:1 wide bird friezes down to `29×11` blocks.
  - Replaced `24%` dilating cell coverage with **center-weighted tent voting (`44%` threshold on woven cloths, `24%` on sparse ink drawings)** so diagonal feathers, geometric triangles, and tree branches retain crisp open indigo gaps.
  - Added `isGroundShade()` (rejects sunlit indigo/teal warp-rib highlights), `isGroundYarnBlend()` (rejects anti-aliased edge transitions), greedy farthest-point yarn selection, and interior pixel thresholds (`>= 0.6%` interior area, ignoring tiny white paper corner scraps).
  - Fixed `composePanel()` to set `figOffset = 0` for `palette === 'photo'` (no seed-based scrambling of extracted yarn slots), preserve exact 1:1 stitches when custom motifs match the pane, disable artificial `paneSeeds` dots on photo hero imports, and auto-match fine `0.07–0.08 cm` loom gauge for wide extracted friezes.
- **60 FPS Pinch-to-Zoom & Pan (`pages/studio/index.js`, `engine/renderer.js`):**
  - Snapshots the crisp rendered cloth into an offscreen bitmap (`wx.createOffscreenCanvas`) and GPU-blits it via `ctx.drawImage()` during active 2-finger focal-point pinch (`0.55×–4.0×`) and 1-finger pan (< 1.5 ms/frame), snapping immediately back to full-detail vector yarns 75 ms after fingers lift (with an `interactive: true` fast vector fallback).
- **Print/Retina Ultra-HD PNG Export (`pages/studio/index.js`, `engine/renderer.js`, `engine/pinzi.js`):**
  - Upgraded PNG export resolution by **4× pixel area**: Postcard **`2400×3000`**, Pinzi Draft **`2400×1920`**, Wallpaper **`1620×3510`**, Share Card **`2000×1600`** with `quality: 1` and `highQuality: true` forcing full cylindrical yarn shading, S-twist ply grooves, and warp beads.
  - Removed the red watermark seal stamp from Postcard, Wallpaper, Share Card, Pinzi Draft, and SVG visual exports (centering the Share Card caption cleanly across the footer).
- **Tests (`tests/run.js`):** Expanded to 52 automated checks covering panoramic 3.2:1 feather-gap recognition, fast interactive gesture rendering, and 2400×3000 HD export.

---

## [3.3.3] (2026-12-06)

### Fixed — Vivid Two-Color Motif Recognition on Dark Cloth (e.g. Magenta & Green on Indigo/Black)
- **Perceptual color distance & direct yarn-prototype classification (`engine/importer.js`):**
  - Replaced luminance-weighted RGB distance (`0.30 / 0.59 / 0.11`), which heavily penalized magenta, crimson, and deep blue yarns against dark cloth and let 1D Otsu wipe out entire magenta figures, with perceptual redmean RGB distance (`((2+r̄)ΔR² + 4ΔG² + (3-r̄)ΔB²)/9`).
  - Added same-hue yarn shade merging (`isSameYarnShade`) and a tighter ground-separation floor in `extractColorScheme()`, returning `detectedThreadRgbs` so dark cloth texture does not steal a 3rd yarn slot.
  - Upgraded `rgbaToMotif()` to classify pixels directly against the extracted ground + yarn color prototypes (with slider-adjustable `cutoff` sensitivity) and assign each Pinzi brick cell by dominant yarn vote.
- **Preserved saturated low-luma-contrast yarns in woven previews (`engine/palettes.js`):**
  - Updated `selectFigureThreads()` to accept threads with either luminance contrast (`> 0.20`) or chromatic RGB contrast (`> 0.24`), preventing vivid magenta/crimson yarns on dark indigo cloth from being dropped in `Pinzi Woven` and Studio previews.
- **Auto-matched detected yarn count (`pages/create/index.js`):**
  - Automatically sets `numColors` (`1..3`) from `extractedScheme.detectedThreadRgbs.length` on photo ingest and passes `knownThreadRgbs` directly to `rgbaToMotif()`.
- **Tests (`tests/run.js`):** Expanded to 50 automated checks including a regression test for a 2-color magenta & emerald green motif on dark indigo-navy cloth.

---

## [3.3.2] (2026-12-06)

### Fixed — Real-Device Artisan Feedback (Touch Speed, Photo Recognition, Large Doodle Pad & Zero Dead Controls)
- **Touchscreen responsiveness (eliminated multi-second lag on Android/iOS WeChat):**
  - Stopped re-sending 25 KB+ of base64 motif PNG thumbnails in `setData` on unrelated taps (`pages/studio/index.js`); thumbnails and palette lists now sync lazily only when their sheet is open and cache key changes.
  - Stopped running background `600×480` `wx.canvasToTempFilePath` PNG encoding 280 ms after every design tap; share cards now encode on Export open or after 2.2 s of idle with no sheet open.
  - Removed slow GPU `ctx.shadowBlur` in `engine/renderer.js` (replaced with fast 2-layer alpha shadow rects) and streamlined full-cloth float stroke passes when `P < 3.4`.
  - Split Pinzi Doodle touch updates into instant 1 ms `#doodlePadCanvas` painting on `touchmove` with throttled preview weaving on `touchend`.
- **Accurate photo & motif recognition (`engine/importer.js`, `pages/create/`):**
  - Replaced destructive center square cropping with aspect-ratio-preserving decoding (up to `180×180`, with white matte behind transparent PNGs).
  - Replaced diluting cell averaging with perimeter-median background estimation, adaptive Otsu thresholding, automatic tight foreground bounding-box auto-trim (`autoTrim`), natural rectangular aspect ratio preservation (up to `41` stitches), and foreground-coverage cell sampling so thin dark-on-white drawings and woven cloth photos extract cleanly.
  - Defaulted `mirrorX` to `false` on uploaded photos, drew the dashed detected motif box on `#srcPreviewCanvas`, and fixed the 90° sideways preview bug by passing `autoRotateLandscape: false`.
- **Large, unrestricted Pinzi Doodle Pad & zero wasted blank space:**
  - Upgraded the Pinzi Doodle Pad from fixed `13×13` to default `21×21` with presets (`15`, `21`, `31`, `41`, `51`) plus `− / +` sizing up to `61×61` (preserving existing drawing centered), a taller `680 rpx` canvas, and `1× / 2× / 3×` Zoom + `画笔 / 移动` pan controls.
  - Added `trimMotifGrid()` to strip empty outer margins before weaving (preserving Pinzi row parity) and added `单幅居中大纹 (Hero)` vs `三连重复 (3-Slot Row)` cloth layout (`customLayout: 'hero'`) so custom doodles and uploaded motifs fill the cloth richly without blank borders.
- **Zero dead controls & cleaner ethnic craft focus:**
  - Removed the 3-way dialect craft selector (`踞腰织锦 / 美孚扎染 / 白沙润双面绣`) from `工艺` UI per artisan feedback (retaining `经纱扎染` as a visual middle-pane mode and keeping all Hainan heritage cloths, 21 documented figures, cultural provenance notes, heritage `crosses`/`stripes` fields, matte cotton threads, twined cords, and fringes intact).
  - Made `heritage_indigo` respond directly to `上下花带` and `figureSequence`, and ensured every Band, Symmetry, Pane Seeds, and Divider button immediately updates the visible cloth.
- **Tests (`tests/run.js`):** Expanded to 49 automated checks including a wide black-on-white motif recognition test, `51×51` doodle persistence + hero auto-trim test, and zero-dead-control verification.

---

## [3.3.1] (2026-12-06)

### Fixed
- **Top-bar overflow on real phones:** Fixed WeChat `style: "v2"` `<button>` default minimum width (`width: auto; min-width: 0;` in `app.wxss`), bounded `.top-bar` strictly via `right: {{navRightPad}}px` with physical `px` sizing and `white-space: nowrap`, and moved the 1-tap `转发` button off the top bar so `织锦小工坊` and `导出` never wrap or collide with WeChat's `··· ◎` capsule.

### Added — Cultural Completeness, `librocade` v3.1.3 Parity & Craft Utility
- **1-Tap Pinzi Doodle Discovery:** Added a prominent `✏️ 品字手绘 (Pinzi Draw)` floating pill (with `📷 拍照` and WeChat-green `转发`) directly on the Studio canvas opening `/pages/create/index?tab=doodle`, and split the Centre sheet banner into side-by-side `✏️ 品字斜格手绘` and `📷 拍照 / 织稿导入` buttons.
- **Visual Motif Thumbnails (`engine/thumb.js`):** Zero-dependency synchronous indexed PNG encoder generating cached 28×28 brocade silhouettes in the active palette for every motif card in `中心织面`.
- **Tap-on-Cloth Slot Picking:** `renderCloth()` returns screen-space `cellRects` and highlights the selected slot; tap any motif cell on the cloth while `中心织面` is open (or long-press a cell from the main view) to switch directly to that slot.
- **Row-by-Row Weaver's Companion & Pinzi-vs-Skew Compare (`织稿` View):** Added `逐纬 (Step)` mode with `◀ / ▶` pick navigation, dimmed non-active rows, active rod/lift readout, and a `对照 (Compare)` split view contrasting Pinzi 1-2-1 (`居中不歪`) against naive shift (`错行歪斜`).
- **Run Double-Face Embroidery (`白沙润黎双面绣`) & 5-Dialect Craft Switcher:** Added 3-way UNESCO technique selector (`踞腰织锦·哈杞赛` / `经纱扎染·美孚` / `双面绣·白沙润`) with identical counted stitches on face and back (`warpAspect = 1.0`, `lattice = 'square'`), plus a curated `白沙润黎双面绣` style card.
- **Missing Heritage Fields (`field:crosses` & `field:stripes`):** Ported both heritage shaders (`菱格十字`, `经条暗纹`) from `librocadelibraryheritage.code.tex`.
- **Provenance & Cultural Context Badges:** Added `传世参考 / 当代新创 / 趣味实验 / 自创纹样` badges and concise bilingual cultural notes in `中心织面`, plus plain-language weavability screening badges (`适合手工踞腰织造 / 中等复杂花本 / 高复杂度花本`) with non-certification framing.
- **Elder / Artisan Care Mode (`大字关怀模式`):** Auto-detects WeChat `fontSizeScaleFactor >= 1.15` and adds a persisted 1-tap large-text / high-contrast toggle across Studio and Create pages.
- **`librocade` v3.1.3 Export Parity (No Caustics):** Updated `generateLatex()` (`yarn-finish=matte`, `border=twined`, `selvedge=hainan`, `fringe-direction`, `top-bottom=structural`, `dialect=run`, `field=field:...`, hyphenated `hainan-*` palettes), upgraded `generateSvg()` to v3.1 matte spun-cotton (`stroke-linecap="butt"`, quantized slub), and stamped `3.1.3` across exports.
- **Tests (`tests/run.js`):** Expanded from 37 to 45 automated checks.

---

## [3.3.0] (2026-12-06)

### Improved — WeChat Mini Program Usability (5 Principles)
- **Task isolation over app cloning:**
  - Segmented the overloaded `工艺 (Craft)` sheet into two flat views (`形制与纱线` and `织机与花带`) and the `导出 (Export)` sheet into `分享卡片与高清图` vs `专业织稿文件 (6)` so casual WeChat sharing and professional WIF/SVG/LaTeX exports never crowd each other.
  - Streamlined the photo/file import flow (`pages/create`) from a 10-tap, 3-checkbox wall down to a 3-tap flow with a first-time-only capture guide, single-glance 3-element review, native `wx.showActionSheet` retake menu, and a thumb-reachable sticky `✨ 织入黎锦` bar.
  - Added 1-tap `↩ 撤销 (Undo)` in both the main Studio (15 steps) and the Pinzi Doodle Pad (20 steps).
- **Design for constant interruption (`engine/storage.js`):**
  - Automatically persists active cloth design, language, custom motif, photo palette, postcard settings, view/zoom state, and in-progress Pinzi doodle strokes locally on-device (`wx.setStorageSync`) on edits, `App.onHide`, and `Page.onHide`/`onUnload`.
  - Added a `最近作品 · 一键续织` (Recent Works, up to 6) strip in the Style sheet and a `🕘 最近` (Recent Motifs, up to 8) quick category in the Centre sheet.
  - Opening a friend's shared brocade card preserves the user's own unfinished draft and surfaces a 1-tap `回到我的草稿` (My Draft) recovery button.
  - Fixed `pendingStudioMode` so returning from Photo/Doodle always reveals the newly woven cloth face.
- **Zero-typing defaults via native WeChat APIs:**
  - Replaced upfront postcard text inputs with 8 one-tap blessings (including `无字纯图`) and 5 one-tap subtitle styles (including auto-formatted today's date), keeping custom text inputs tucked behind `✏️ 自定义文字`.
  - Added native `wx.showShareImageMenu` (`发高清图 / 收藏`) and `wx.previewImage` (tap thumbnail to inspect full-res) alongside album saving, plus automatic WeChat UI language detection (`wx.getAppBaseInfo`) on first launch.
- **Delayed authorization & perceived speed:**
  - Added a pure-CSS woven-cloth skeleton shimmer on Studio startup that cross-fades cleanly on first paint.
  - Replaced all blocking full-screen `wx.showLoading` spinners with localized in-button and inline analyzing indicators, and throttled heavy cloth re-weaves while dragging the thread-size slider for responsive 60fps feedback.
- **Native visual consistency & first-class shareable states:**
  - Added `renderShareCard()` (`engine/renderer.js`) to pre-render a chrome-free **5:4 WeChat Chat Share Card** with the live woven cloth, dynamic bilingual caption, and `哈桑` maker's seal, plus a live `微信卡片` preview in the Export sheet and 1-tap `转发` in the top bar.
  - Added `onShareTimeline()` (WeChat Moments), dynamic contextual `onShareAppMessage()` titles, and compact URL-safe custom-doodle encoding (`cmotif`, 64 chars for a 13×13 Pinzi doodle) so hand-drawn motifs survive chat sharing intact.
  - Harmonized WeChat Green (`#07C160`) share actions and tactile `hover-class` feedback across controls.
- **Tests (`tests/run.js`):** expanded from 27 to 37 automated checks covering storage round-trips, recent works/motifs, doodle persistence, URL-safe custom motif codec, draft preservation on shared launch, 5:4 share card rendering, and zero blocking `wx.showLoading` verification.

---

## [3.2.3] (2026-12-03)

### Changed
- **Maker's seal 哈桑, recut as a seal impression:** the seal is now a square two-character name seal (姓名印) in relief-negative style (白文), read right to left. The characters are the small seal script (小篆) forms of Chongxi Seal Script (崇羲篆體, © Academia Sinica), fitted to the stone as a carver would (印化): each fills its column, the 口 of 哈 stands the height of 合, and every stroke is widened by the knife with a slightly uneven edge. The impression has worn edges, a few chips, paper grain where the paste did not take, flecks of paste in the strokes and uneven paste density, and is pressed at a slight angle.
- The characters are cut out of the impression rather than painted, so they show whatever lies beneath (paper, bamboo mat, cloth colour or charcoal), as a real seal does. `drawSeal(ctx, cx, cy, size)` no longer takes a backdrop argument; older calls with one still work.
- The carved outlines are stored in `engine/seal.js`, so the seal looks the same on every phone; it is drawn with `moveTo`, `lineTo` and one nonzero fill, which WeChat's Canvas 2D supports everywhere.
- Placement: the postcard seal sits in the lower right corner inside the frame, as a corner seal (压角印) on a painting; wallpaper, chart and SVG seals keep their places at the new square size.

### Added
- `NOTICE` credits Chongxi Seal Script for the two seal characters.
- `tests/run.js`: a check that the seal is cut in 白文 (27 checks in all).

---

## [3.2.2] (2026-12-03)

### Fixed
- **Pinzi mapping (不歪):** square drafts are now carried onto the bricks by the 1-2-1 rule of librocade v2.9 for every shape, not only for single-cell stems. Even rows copy the drawing; each brick of the offset rows takes the colour of any cell beneath it, so a run of n cells becomes n + 1 bricks centred on the same line. Bars, bodies and filled shapes no longer shift by half a brick on alternate rows (a three-cell bar had row centres 4.5, 5, 4.5, 5; now 4.5 throughout). Where two pattern colours share a brick the lower motif slot wins, so mirrored motifs stay mirrored.
- **Thread size on the pinzi lattice:** a brick is now always two warp ends, so the half-brick shift of alternate rows is exactly one warp end at every thread size. Before, 0.06 cm used 3 ends and 0.16 cm used 1, giving shifts of 1.5 and 0.5 ends and tie-downs out of line with their floats. Thread size now changes only the number of bricks; the square lattice keeps 1 to 3 ends per stitch.
- **Odd row counts:** every format and thread size now has an odd number of rows, so rows mirrored top to bottom (上下对称) lie on the same offset, as librocade expects.

### Changed
- **Smooth pan and pinch:** `app.buildCurrentWoven()` keeps the woven cloth until the design, the custom motif or the palette changes, so pan, pinch, rotation and the shuttle animation no longer recompose and reweave the cloth on every frame; the studio sends `setData` only when the cloth changes.
- **Provenance:** 传统黎锦 (Li Heritage) now holds the 21 figures traced to documented Li brocade references. The coconut palm and the six new compositions (pine, spiral frog, twin diamond, sun, moon, roads) move to a new category, 新创纹样 (New Designs). The four heritage cloths in 风格 (Style) are labelled as recomposed from photographs.
- **Maker's seal 哈桑:** the postcard seal now reads 哈桑 in squared seal script (缪篆), drawn as strokes (`engine/seal.js`) so it looks the same on every phone: Zhuwen (朱文) on light backdrops, Baiwen (白文) on dark ones. It is the program's attribution mark and is no longer editable; the subtitle field carries the user's own signature. Postcards, wallpapers and exported charts carry the seal; SVG, WIF, JSON, TXT and CSV charts and the LaTeX snippet carry the attribution.

### Added
- `PRIVACY.md`: the items and purpose texts to declare in the privacy guide (用户隐私保护指引).
- `app.explainPermissionFailure()`: privacy and permission failures of photo, file, album and clipboard calls are explained to the user instead of failing silently.
- `tests/run.js`: 26 engine checks that run with plain Node (`node tests/run.js`); the folder is left out of the uploaded package.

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
