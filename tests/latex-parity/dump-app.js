// Composes a cloth with the app's engine and writes its pattern stitches (JSON), for
// comparison with librocade's (compare.py). Usage: node dump-app.js '<design json>' out.json
const path = require('path');
const fs = require('fs');
const { app } = require(path.join(__dirname, 'node-app.js'));
const d = app.globalData.design;
Object.assign(d, JSON.parse(process.argv[2]));
app._wovenCache = null;
const w = app.buildCurrentWoven();
const p = w.panel;
const cells = [];
for (let c = 0; c < p.nc; c++) for (let r = 0; r < p.nr; r++) {
  const v = p.grid[c * p.nr + r];
  if (v > 0 && !p.isGround[v]) cells.push([c, r, v]);
}
fs.writeFileSync(process.argv[3], JSON.stringify({ nc: p.nc, nr: p.nr, lattice: p.lattice, cells, colours: p.colours, layout: p.layout ? { unit: p.layout.unit, paneLo: p.layout.paneLo, paneHi: p.layout.paneHi } : null }));
console.log('app', p.nc, 'x', p.nr, cells.length, 'pattern stitches');
