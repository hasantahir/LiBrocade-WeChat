// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/loom.js: paths to stitches, as librocade's loom weaves them.
//
// A JavaScript port of the rasteriser in librocade.lua (version 3.6, function weave):
// the snapping that keeps figures symmetric about their axis, filled outlines sampled at
// stitch (brick) centres, strokes a whole number of stitches wide with mitred joins and
// dashes, and the half-brick offset of odd rows on the pinzi lattice (品字格). The same
// paths therefore give the same stitches here as in LaTeX; tools/latex-parity checks it.
//
// Coordinates are in stitches: x along the row (one unit = one stitch or brick), y up the
// cloth (one unit = one pick row), with the region's origin at (0, 0).

'use strict';

const EPS = 1e-6;

function rndAway(d) { return d >= 0 ? Math.floor(d + 0.5 + 1e-7) : -Math.floor(-d + 0.5 + 1e-7); }
function rndToward(d) { return d >= 0 ? Math.ceil(d - 0.5 - 1e-7) : -Math.ceil(-d - 0.5 - 1e-7); }
function mod2(r) { return ((r % 2) + 2) % 2; }

/**
 * Weave primitives into a region.
 * region: { nc, nr, lattice: 'pinzi' | 'square', put(c, r, prim) }
 * prims: [{ kind: 'fill' | 'stroke', subs: [{ pts: [[x, y], ...], closed, rect }],
 *           width (stitches, strokes), dash ([stitches]), phase (stitches),
 *           centre: [x, y] or null, axisb: bool, ground: bool }]
 */
function weavePrims(region, prims) {
  const { nc, nr } = region;
  const pinzi = region.lattice === 'pinzi';
  const roff = (r) => (pinzi ? 0.5 * mod2(r) : 0);
  let curPrim = null;
  const put = (c, r) => {
    if (c >= 0 && c < nc && r >= 0 && r < nr) region.put(c, r, curPrim);
  };

  function snap(u, off, ref, rule, aoff) {
    if (ref !== null && ref !== undefined) {
      const ur = ref;
      if (aoff !== null && aoff !== undefined && aoff !== off) {
        const ua = Math.floor(ur - aoff + 0.5 + 1e-7) + aoff;
        return ua + rule(2 * (u - ur)) / 2;
      }
      const urs = Math.floor(ur - off + 0.5 + 1e-7) + off;
      return urs + rule(u - ur);
    }
    return Math.floor(u - off + 0.5 + 1e-7) + off;
  }

  function onCentres(s) {
    for (const q of s.pts) {
      const ux = q[0] - 0.5;
      const uy = q[1] - 0.5;
      if (Math.abs(ux - Math.floor(ux + 0.5)) > 1e-4 || Math.abs(uy - Math.floor(uy + 0.5)) > 1e-4) return false;
    }
    return true;
  }

  function snapped(prim, off, isfill) {
    const out = [];
    for (const s of prim.subs) {
      let rx = null;
      let ry = null;
      let rule = null;
      if (prim.centre) {
        rx = prim.centre[0];
        ry = prim.centre[1];
        rule = isfill ? rndToward : rndAway;
      } else if ((isfill || s.closed) && !onCentres(s)) {
        let lx = Infinity, hx = -Infinity, ly = Infinity, hy = -Infinity;
        for (const q of s.pts) {
          lx = Math.min(lx, q[0]); hx = Math.max(hx, q[0]); ly = Math.min(ly, q[1]); hy = Math.max(hy, q[1]);
        }
        rx = (lx + hx) / 2;
        ry = (ly + hy) / 2;
        rule = isfill ? rndToward : rndAway;
      }
      const aoff = (prim.centre && prim.axisb) ? 0 : null;
      const pts = [];
      for (const q of s.pts) {
        const x = snap(q[0], off, rx, rule, aoff);
        const y = snap(q[1], off, ry, rule, null);
        const last = pts[pts.length - 1];
        if (!last || last[0] !== x || last[1] !== y) pts.push([x, y]);
      }
      const n = pts.length;
      if (s.closed && n > 2 && pts[0][0] === pts[n - 1][0] && pts[0][1] === pts[n - 1][1]) pts.pop();
      out.push({ pts, closed: !!s.closed });
    }
    return out;
  }

  // nearest stitch boundary, ties towards ref
  function boundary(u, ref) {
    const f = Math.floor(u);
    if (Math.abs(u - f - 0.5) < 1e-6) return (ref < u) ? f : f + 1;
    return Math.floor(u + 0.5);
  }

  function fill(prim) {
    const rest = [];
    for (const s of prim.subs) {
      if (s.rect && !prim.centre) {
        let lx = Infinity, hx = -Infinity, ly = Infinity, hy = -Infinity;
        for (const q of s.pts) {
          lx = Math.min(lx, q[0]); hx = Math.max(hx, q[0]); ly = Math.min(ly, q[1]); hy = Math.max(hy, q[1]);
        }
        const cx = (lx + hx) / 2;
        const cy = (ly + hy) / 2;
        let r0 = boundary(ly, cy);
        let r1 = boundary(hy, cy);
        if (r1 <= r0) { r0 = Math.floor(cy); r1 = r0 + 1; }
        if (pinzi && !prim.ground) {
          for (let rr = Math.max(0, r0); rr <= Math.min(nr, r1) - 1; rr++) {
            const off = roff(rr);
            let a = boundary(lx - off, cx - off);
            let b = boundary(hx - off, cx - off);
            if (b <= a) { a = Math.floor(cx - off); b = a + 1; }
            for (let cc = Math.max(0, a); cc <= Math.min(nc, b) - 1; cc++) put(cc, rr);
          }
        } else {
          let a = boundary(lx, cx);
          let b = boundary(hx, cx);
          if (b <= a) { a = Math.floor(cx); b = a + 1; }
          for (let cc = Math.max(0, a); cc <= Math.min(nc, b) - 1; cc++) {
            for (let rr = Math.max(0, r0); rr <= Math.min(nr, r1) - 1; rr++) put(cc, rr);
          }
        }
      } else {
        rest.push(s);
      }
    }
    if (rest.length === 0) return;
    const subs = snapped({ subs: rest, centre: prim.centre, axisb: prim.axisb }, 0.5, true);
    let lo = Infinity, hi = -Infinity, ylo = Infinity, yhi = -Infinity;
    let npts = 0;
    for (const s of subs) {
      for (const q of s.pts) {
        lo = Math.min(lo, q[0]); hi = Math.max(hi, q[0]);
        ylo = Math.min(ylo, q[1]); yhi = Math.max(yhi, q[1]);
        npts++;
      }
    }
    // The brick at x on a row with the offset off. On the joint between two bricks, in a
    // motif: the one nearer the axis of the motif, or, on this axis, nearer the middle of
    // the cloth, so that a motif and its mirror image take mirrored bricks.
    const axu = pinzi && prim.centre
      ? (prim.axisb ? Math.floor(prim.centre[0] + 0.5 + 1e-7) : Math.floor(prim.centre[0] + 1e-7) + 0.5) : null;
    const brick = (x, off) => {
      const u = x - off;
      const f = Math.floor(u + 0.5);
      if (axu !== null && Math.abs(u - f) < 1e-3) {
        return (x > axu + 1e-3 || (x > axu - 1e-3 && axu > nc / 2 + 1e-3)) ? f - 1 : f;
      }
      return Math.floor(u);
    };
    if (npts === 1) {
      const q = (subs[0].pts[0]) || subs[subs.length - 1].pts[0];
      const rr = Math.floor(q[1]);
      put(brick(q[0], roff(rr)), rr);
      return;
    }
    if (pinzi) {
      for (let r = Math.max(0, Math.floor(ylo)); r <= Math.min(nr - 1, Math.ceil(yhi)); r++) {
        const yc = r + 0.5;
        const off = roff(r);
        const hit = new Set();
        for (const ys of [yc - 1e-3, yc + 1e-3]) {
          const xs = [];
          for (const s of subs) {
            const pts = s.pts;
            const n = pts.length;
            if (n >= 2) {
              for (let i = 0; i < n; i++) {
                const a = pts[i];
                const b = pts[(i + 1) % n];
                if ((a[1] <= ys && b[1] > ys) || (b[1] <= ys && a[1] > ys)) {
                  xs.push(a[0] + (ys - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
                }
              }
            }
          }
          xs.sort((p, q) => p - q);
          for (let k = 0; k + 1 < xs.length; k += 2) {
            const ca = Math.max(0, Math.ceil(xs[k] - 0.5 - off - 2e-3));
            const cb = Math.min(nc - 1, Math.floor(xs[k + 1] - 0.5 - off + 2e-3));
            for (let c = ca; c <= cb; c++) hit.add(c);
          }
        }
        if (ylo === yhi) {
          // the bricks whose centres lie between the two ends, or the one at the middle
          let ca = Math.ceil(lo - off - 0.5 - 1e-3);
          let cb = Math.floor(hi - off - 0.5 + 1e-3);
          if (cb < ca) { ca = brick((lo + hi) / 2, off); cb = ca; }
          for (let c = Math.max(0, ca); c <= Math.min(nc - 1, cb); c++) hit.add(c);
        }
        for (const c of hit) put(c, r);
      }
      return;
    }
    for (let c = Math.max(0, Math.floor(lo)); c <= Math.min(nc - 1, Math.ceil(hi)); c++) {
      const xc = c + 0.5;
      const hit = new Set();
      for (const xs of [xc - 1e-3, xc + 1e-3]) {
        const ys = [];
        for (const s of subs) {
          const pts = s.pts;
          const n = pts.length;
          if (n >= 2) {
            for (let i = 0; i < n; i++) {
              const a = pts[i];
              const b = pts[(i + 1) % n];
              if ((a[0] <= xs && b[0] > xs) || (b[0] <= xs && a[0] > xs)) {
                ys.push(a[1] + (xs - a[0]) * (b[1] - a[1]) / (b[0] - a[0]));
              }
            }
          }
        }
        ys.sort((p, q) => p - q);
        for (let k = 0; k + 1 < ys.length; k += 2) {
          for (let r = Math.max(0, Math.ceil(ys[k] - 0.5 - 2e-3)); r <= Math.min(nr - 1, Math.floor(ys[k + 1] - 0.5 + 2e-3)); r++) hit.add(r);
        }
      }
      if (lo === hi) {
        for (let r = Math.max(0, Math.floor(ylo)); r <= Math.min(nr - 1, Math.floor(yhi)); r++) hit.add(r);
      }
      for (const r of hit) put(c, r);
    }
  }

  // One straight piece of a stroke, half-width h, butt ends.
  function piece(Pt, Q, h, openEnd, incl) {
    const dx = Q[0] - Pt[0];
    const dy = Q[1] - Pt[1];
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < EPS) {
      if (h <= 0.5) {
        const rr = Math.floor(Pt[1]);
        const xx = Pt[0] - roff(rr);
        put(Math.floor(xx), rr);
        // a dot on a stitch boundary of a symmetric figure: both stitches
        if (incl && Math.abs(xx - Math.floor(xx + 0.5)) < 1e-6) put(Math.floor(xx + 0.5) - 1, rr);
      }
      return;
    }
    const ux = dx / len;
    const uy = dy / len;
    const tmax = openEnd ? (len - 0.5) : (len + EPS);
    // on pinzi, a vertical stroke along an even-row centre / odd-row seam keeps both
    // paired odd-row bricks (a straight 1-2-1 trunk)
    const tol = (incl || (pinzi && h <= 0.5 + EPS && Math.abs(uy) > 0.9)) ? (h + 1e-4) : (h - EPS);
    const c0 = Math.max(0, Math.floor(Math.min(Pt[0], Q[0]) - h - 2));
    const c1 = Math.min(nc - 1, Math.ceil(Math.max(Pt[0], Q[0]) + h + 1));
    const r0 = Math.max(0, Math.floor(Math.min(Pt[1], Q[1]) - h - 1));
    const r1 = Math.min(nr - 1, Math.ceil(Math.max(Pt[1], Q[1]) + h + 1));
    for (let r = r0; r <= r1; r++) {
      const vy = r + 0.5 - Pt[1];
      const off = roff(r);
      for (let c = c0; c <= c1; c++) {
        const vx = c + 0.5 + off - Pt[0];
        const t = vx * ux + vy * uy;
        if (t >= -EPS && t <= tmax && Math.abs(vx * uy - vy * ux) < tol) put(c, r);
      }
    }
  }

  // Mitre join at V between unit directions d1 and d2.
  function join(V, d1, d2, h) {
    const s = Math.abs(d1[0] * d2[1] - d1[1] * d2[0]);
    if (s < 0.05) return;
    const R = Math.min(2 * h / s + 1, 12 * h + 2);
    for (let r = Math.max(0, Math.floor(V[1] - R)); r <= Math.min(nr - 1, Math.ceil(V[1] + R)); r++) {
      const vy = r + 0.5 - V[1];
      const off = roff(r);
      for (let c = Math.max(0, Math.floor(V[0] - R - 1)); c <= Math.min(nc - 1, Math.ceil(V[0] + R)); c++) {
        const vx = c + 0.5 + off - V[0];
        if (Math.abs(vx * d1[1] - vy * d1[0]) < h - EPS && Math.abs(vx * d2[1] - vy * d2[0]) < h - EPS) put(c, r);
      }
    }
  }

  function stroke(prim) {
    const n = Math.max(1, Math.floor(prim.width + 0.5));
    const h = n / 2;
    const odd = (n % 2 === 1);
    const subs = snapped(prim, odd ? 0.5 : 0, false);
    const incl = !!(odd && prim.centre && prim.axisb);

    let dash = null;
    if (prim.dash && prim.dash.length > 0) {
      dash = prim.dash.map((v) => Math.max(1, Math.floor(v + 0.5)));
      if (dash.length % 2 === 1) dash = dash.concat(dash);
      dash.period = dash.reduce((a, b) => a + b, 0);
      dash.phase = Math.floor((prim.phase || 0) + 0.5);
    }
    const onAt = (s) => {
      const q = ((s + dash.phase) % dash.period + dash.period) % dash.period;
      let acc = 0;
      for (let i = 0; i < dash.length; i += 2) {
        if (q >= acc - EPS && q < acc + dash[i] - EPS) return true;
        acc += dash[i] + dash[i + 1];
      }
      return false;
    };

    for (const sub of subs) {
      const pts = sub.pts;
      const np = pts.length;
      if (np === 1) {
        piece(pts[0], pts[0], h, false, incl);
      } else if (np >= 2) {
        const segs = [];
        for (let i = 0; i < np - 1; i++) segs.push({ A: pts[i], B: pts[i + 1] });
        if (sub.closed && np >= 3) segs.push({ A: pts[np - 1], B: pts[0] });
        let s0 = 0;
        for (const sg of segs) {
          const dx = sg.B[0] - sg.A[0];
          const dy = sg.B[1] - sg.A[1];
          const len = Math.sqrt(dx * dx + dy * dy);
          sg.s0 = s0;
          if (len > EPS) {
            sg.dir = [dx / len, dy / len];
            if (dash) {
              const ux = dx / len;
              const uy = dy / len;
              const k0 = Math.floor((s0 + dash.phase) / dash.period) - 1;
              const k1 = Math.floor((s0 + len + dash.phase) / dash.period) + 1;
              for (let k = k0; k <= k1; k++) {
                let acc = k * dash.period - dash.phase;
                for (let i = 0; i < dash.length; i += 2) {
                  const a = Math.max(acc, s0);
                  const b = Math.min(acc + dash[i], s0 + len);
                  if (b > a + EPS) {
                    piece([sg.A[0] + ux * (a - s0), sg.A[1] + uy * (a - s0)],
                      [sg.A[0] + ux * (b - s0), sg.A[1] + uy * (b - s0)], h, odd, incl);
                  }
                  acc += dash[i] + dash[i + 1];
                }
              }
            } else {
              piece(sg.A, sg.B, h, false, incl);
            }
          }
          s0 += len;
        }
        const m = segs.length;
        for (let i = 0; i < m; i++) {
          let j = i + 1;
          if (j >= m) {
            if (sub.closed) j = 0; else break;
          }
          const a = segs[i];
          const b = segs[j];
          if (a.dir && b.dir && (!dash || onAt(b.s0))) join(a.B, a.dir, b.dir, h);
        }
      }
    }
  }

  for (const prim of prims) {
    curPrim = prim;
    if (prim.kind === 'fill') fill(prim);
    else if (prim.kind === 'stroke') stroke(prim);
  }
}

module.exports = { weavePrims, rndAway, rndToward };
