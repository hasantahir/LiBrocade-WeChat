# 织锦小工坊 · Li Brocade Studio (WeChat Mini Program v3.4.2)

Native WeChat Mini Program powered by a zero-dependency JavaScript/Canvas 2D port of `librocade` v3.1.3 featuring **authentic Hainan Li brocade heritage cloths & 21 documented figures**, **100% symmetric Pinzi (`品字斜格`) & Square (`标准方格`) loom grids**, **Artisan 180×180 Downloadable Numbered Chart Designer (4-way mirror + 8× pinch-zoom + 2880px PNG)**, **Row-by-Row Weaver's Companion Draft**, **Panoramic On-Device Photo/Motif Recognition**, **60 FPS Pinch-to-Zoom**, **Visual Motif Thumbnails & Tap-on-Cloth Slot Picking**, **Elder/Artisan Care Mode (`大字关怀模式`)**, **Interruption-Safe On-Device Auto-Save**, and **Print-HD Watermark-Free Export**.

## Open in WeChat Developer Tools (微信开发者工具)

1. Clone this repository (or download it as a ZIP from GitHub).
2. Open **WeChat Developer Tools** → **Import Project (`导入项目`)** and select the repository folder.
   Your own AppID and local settings go into `project.private.config.json`, which DevTools creates and git ignores.
3. Use a Test Account (`touristappid`) for local preview, or bind your `wx...` AppID under **Details (`详情`) → Basic Information (`基本信息`)** to upload an Experience Version (`体验版`).
4. Zero `npm install`, zero build step, and **¥0/month** server cost.

## Highlights in v3.2

- **Multi-Format Cloths (`幅面`):** Switch between Standard Panel (`标准锦片`), Deep Multi-Register Wide Scarf (`宽幅围巾`), All-Over Pinzi Diamond Scarf (`满地菱格`), and Woven Belt (`织锦腰带`).
- **Thread Size & Resolution (`纱线粗细与分辨率`):** Continuous slider (`0.06 cm`–`0.16 cm`) + 4 presets (`超细丝线` / `标准织锦` / `中粗棉纱` / `特粗手纺`) dynamically scaling stitch grid density, warp ends per stitch, motif resampling, and rendered yarn diameter.
- **2-Finger Pinch-to-Zoom & Studio Realism:** Seamless pinch-to-zoom, 1-finger pan, double-tap reset, shaded cylindrical yarns, diagonal S-twist ply grooves, selvedge weft return loops, and soft studio daylight across the cloth.
- **6-Format Serverless Export:** Live preview thumbnail + HD PNG (Postcard / Wallpaper / Pinzi Draft), WIF 1.1 (`.wif`), Vector SVG (`.svg`), Counted Charts (`.txt` / `.csv`), JSON (`.json`), and LaTeX snippet.
- **91 Built-in Motifs & 28 Palettes:** Complete `librocade` v3.0 library (21 documented heritage figures, 7 new designs in Li style, and the kids, communications, computing and nano sets) + on-device photo/file import and native Pinzi touch doodle pad.

## License

Dual-licensed under **GNU AGPLv3 (`AGPL-3.0-or-later`)** and a **Commercial License** (see `NOTICE`, `LICENSE` and `COMMERCIAL-LICENSE.md`). 100% free for personal use, education, open-source projects, and independent artisans weaving and selling handmade physical textiles.

See `CHANGELOG.md` for full version history from v2.0 through v3.2.3.

## Checks, privacy and attribution

- `node tests/run.js` runs the engine checks with plain Node (no packages needed).
- `PRIVACY.md` lists what to declare in the privacy guide (用户隐私保护指引) before release.
- Visual exports (Postcard, Wallpaper, Share Card, Draft, SVG) are rendered clean with no watermark seal; text/data exports (`.wif`, `.json`, `.txt`, `.csv`, LaTeX, SVG `<desc>`) retain author attribution metadata.

## Related

- LaTeX package `librocade`, which this engine ports: https://github.com/hasantahir/LiBrocade
