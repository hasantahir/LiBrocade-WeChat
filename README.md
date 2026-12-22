# 织锦小工坊 · Li Brocade Studio (WeChat Mini Program v3.16.0)

Native WeChat Mini Program powered by a zero-dependency JavaScript/Canvas 2D port of `librocade` (3.5, artisan-feedback) featuring **authentic Hainan Li brocade heritage cloths & 21 documented figures**, **100% symmetric Pinzi (`品字斜格`) & Square (`标准方格`) loom grids**, **Artisan 180×180 Downloadable Numbered Chart Designer (4-way mirror + 8× pinch-zoom + 2880px PNG)**, **Row-by-Row Weaver's Companion Draft**, **Panoramic On-Device Photo/Motif Recognition**, **60 FPS Pinch-to-Zoom**, **Visual Motif Thumbnails & Tap-on-Cloth Slot Picking**, **Elder/Artisan Care Mode (`大字关怀模式`)**, **Interruption-Safe On-Device Auto-Save**, and **Print-HD Watermark-Free Export**.

## Open in WeChat Developer Tools (微信开发者工具)

1. Clone this repository (or download it as a ZIP from GitHub).
2. Open **WeChat Developer Tools** → **Import Project (`导入项目`)** and select the repository folder.
   Your own AppID and local settings go into `project.private.config.json`, which DevTools creates and git ignores.
3. Use a Test Account (`touristappid`) for local preview, or bind your `wx...` AppID under **Details (`详情`) → Basic Information (`基本信息`)** to upload an Experience Version (`体验版`).
4. Zero `npm install`, zero build step, and **¥0/month** server cost.

## Highlights in v3.16

- **Variations (`变化 · 换一批`):** four live thumbnails near the current design, with the same main motif and colours.
- **Before you weave (`织前检查`):** the spec sheet says whether the cloth holds together and gives the longest float, the pattern rods and the bobbin passes beside provisional guide values.
- **Row-by-row instructions (`逐行织造说明`):** every row counted in bricks or warp ends, to copy or send; the draft shows the current row the same way.
- **Two cloths of known size (`幅面`):** the patch (`标准锦片`, 12 × 8 cm) and the belt (`织锦腰带`, 4 × 24 cm, woven lengthwise from the bottom up), the two sizes of `librocade` (its default cloth and `layout=belt`). Designs saved with the earlier formats open on the patch.
- **Thread size as in librocade (`纱线粗细`):** the stitch size from 0.040 to 0.100 cm, with librocade's three grids as presets: fine (24 stitches a cm), standard (17.5) and coarse (12). The cloth keeps its size; a finer thread gives it more stitches, and the motifs, bands and borders are woven again at the new size.
- **Motifs and bands woven as librocade weaves them (`engine/composer.js`, `engine/loom.js`):** the 91 figures are drawn from their librocade geometry (`engine/figures-data.js`) by a port of librocade's loom, at the unit librocade chooses for the cloth, with its figure fit, the five bands (wave, lattice, road, mountain, frogs), borders, chain rows, dividers, separators, selvedge stripes and belt layout.
- **LaTeX export:** writes the `\librocade` call that weaves the same cloth (size, grid, lattice, bands, figures).
- **Drawing keeps its colours** when the grid changes between 品字格 and 田字格; the warp-patterned (`经线提花`) technique is a separate choice.
- **Computers:** WeChat on a Mac or Windows PC shows the app in a phone-sized window and scales it as a whole when the window is enlarged.

## License

Dual-licensed under **GNU AGPLv3 (`AGPL-3.0-or-later`)** and a **Commercial License** (see `NOTICE`, `LICENSE` and `COMMERCIAL-LICENSE.md`). 100% free for personal use, education, open-source projects, and independent artisans weaving and selling handmade physical textiles.

See `CHANGELOG.md` for the full version history.

## Checks, privacy and attribution

- `node tests/run.js` runs the engine checks with plain Node (no packages needed).
- `tests/latex-parity/` holds the tools that export the figures from librocade (LuaLaTeX) into `engine/figures-data.js` and compare the app's loom with LaTeX's, stitch by stitch.
- `PRIVACY.md` lists what to declare in the privacy guide (用户隐私保护指引) before release.
- Visual exports (Postcard, Wallpaper, Share Card, Draft, SVG) are rendered clean with no watermark seal; text/data exports (`.wif`, `.json`, `.txt`, `.csv`, LaTeX, SVG `<desc>`) retain author attribution metadata.

## Related

- LaTeX package `librocade`, which this engine ports: https://github.com/hasantahir/LiBrocade
