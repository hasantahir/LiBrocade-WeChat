// Weaves the paths that librocade's loom captured (export JSON) with engine/loom.js and
// compares the stitches with those the loom wove. Usage: node check-raster.js export.json
const fs = require('fs');
const path = require('path');
const { weavePrims } = require(path.join(__dirname, '../../engine/loom.js'));

const data = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
let tiles = 0, bad = 0, cellsAll = 0, cellsDiff = 0;
for (const e of data) {
  const P = e.P;
  const key = (rgb) => rgb.slice(0, 3).map((v) => v.toFixed(4)).join(',');
  const groundKeys = new Set(e.colours.filter((c) => c[3] === 1).map(key));
  const prims = e.prims.filter((p) => p.kind === 'fill' || p.kind === 'stroke').map((p) => ({
    kind: p.kind,
    rgb: p.rgb,
    ground: groundKeys.has(key(p.rgb)),
    width: p.width !== undefined && p.width !== null ? p.width / P : undefined,
    dash: p.dash ? p.dash.map((v) => v / P) : null,
    phase: p.phase ? p.phase / P : 0,
    centre: p.centre ? [(p.centre[0] - e.x0) / P, (p.centre[1] - e.y0) / P] : null,
    axisb: !!p.axisb,
    subs: p.subs.map((s) => ({ closed: !!s.closed, rect: !!s.rect, pts: s.pts.map((q) => [(q[0] - e.x0) / P, (q[1] - e.y0) / P]) }))
  }));
  const grid = new Map();
  weavePrims({ nc: e.nc, nr: e.nr, lattice: e.lattice, put: (c, r, prim) => grid.set(c * e.nr + r, prim) }, prims);
  const mine = new Map();
  for (const [i, prim] of grid) if (!prim.ground) mine.set(i, key(prim.rgb));
  const theirs = new Map();
  for (const [c, r, ci] of e.cells) theirs.set(c * e.nr + r, key(e.colours[ci - 1]));
  let diff = 0;
  const all = new Set([...mine.keys(), ...theirs.keys()]);
  for (const i of all) if (mine.get(i) !== theirs.get(i)) diff++;
  tiles++; cellsAll += theirs.size; cellsDiff += diff;
  if (diff) { bad++; if (bad <= 15) console.log('differs', e.label, diff, 'of', theirs.size); }
}
console.log(`${tiles} tiles, ${tiles - bad} identical; ${cellsDiff} differing stitches of ${cellsAll}`);
