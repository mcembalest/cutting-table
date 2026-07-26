// Offline verification of the orbifold unfolding engine (no AI, no network).
import assert from 'node:assert';
import engine from './engine.mjs';
const { RT3, SIGNATURES, FOLDS, unfold, prepDomain, sampleSeg } = engine;

let pass = 0;
const ok = (name, cond) => { assert.ok(cond, name); console.log('  ✓', name); pass++; };

// Smooth, deliberately non-symmetric RGBA source: continuity and symmetry of
// the unfolded tiles must come from the engine, never from the input.
function smoothSource(w, h) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h, i = (y * w + x) * 4;
    d[i]     = 128 + 90 * Math.sin(6.283 * (1.3 * u + 0.4 * v));
    d[i + 1] = 128 + 90 * Math.sin(6.283 * (0.7 * u - 1.1 * v) + 1);
    d[i + 2] = 128 + 90 * Math.sin(6.283 * (0.5 * u + 0.9 * v) + 2);
    d[i + 3] = 255;
  }
  return d;
}
const lum = (t, i) => 0.3 * t[i] + 0.59 * t[i + 1] + 0.11 * t[i + 2];

// Seam ratio for a w×h tile: wrap-boundary transition vs mean interior transition.
function seamRatio(t, w, h) {
  let ih = 0, iv = 0, sh = 0, sv = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 1; x < w; x++) ih += Math.abs(lum(t, (y * w + x) * 4) - lum(t, (y * w + x - 1) * 4));
    sh += Math.abs(lum(t, (y * w) * 4) - lum(t, (y * w + w - 1) * 4));
  }
  for (let x = 0; x < w; x++) {
    for (let y = 1; y < h; y++) iv += Math.abs(lum(t, (y * w + x) * 4) - lum(t, ((y - 1) * w + x) * 4));
    sv += Math.abs(lum(t, x * 4) - lum(t, ((h - 1) * w + x) * 4));
  }
  ih /= h * (w - 1); iv /= w * (h - 1); sh /= h; sv /= w;
  return { h: sh / ih, v: sv / iv };
}

// Largest luminance steps between neighbours: interior steps and (separately)
// the wrap-around steps a tiled repeat would create.
function jumpStats(t, w, h) {
  let interior = 0, wrap = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = lum(t, (y * w + x) * 4);
    const jx = Math.abs(a - lum(t, (y * w + (x + 1) % w) * 4));
    const jy = Math.abs(a - lum(t, (((y + 1) % h) * w + x) * 4));
    if (x + 1 < w) interior = Math.max(interior, jx); else wrap = Math.max(wrap, jx);
    if (y + 1 < h) interior = Math.max(interior, jy); else wrap = Math.max(wrap, jy);
  }
  return { interior, wrap };
}

const SW = 128;
const src = smoothSource(SW, SW);
const srcHex = smoothSource(SW, Math.round(SW * RT3));

// 1) hex folds respect the lattice and land in their own domain
const inPoly = (p, poly, eps = 1e-6) => {
  const n = poly.length;
  let orient = 0;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % n];
    orient += ax * by - bx * ay;
  }
  orient = Math.sign(orient);
  for (let i = 0; i < n; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % n];
    if (((bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax)) * orient < -eps) return false;
  }
  return true;
};
{
  for (const name of ['*632', '*333', '632', '333', '3*3']) {
    const fold = FOLDS[name];
    let latticeOk = true;
    for (let k = 0; k < 500; k++) {
      const x = Math.random() * 2 - 0.5, y = Math.random() * 2 * RT3 - 0.5;
      const a = [x, y], b = [x + 1, y], c = [x + 0.5, y + RT3 / 2];
      fold(a); fold(b); fold(c);
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6) latticeOk = false;
      if (Math.hypot(a[0] - c[0], a[1] - c[1]) > 1e-6) latticeOk = false;
    }
    ok(`${name} fold is invariant under both lattice translations`, latticeOk);
    const dom = SIGNATURES.find(s => s.sig === name).domain;
    let inside = true;
    for (let k = 0; k < 500; k++) {
      const p = [Math.random() * 2 - 0.5, Math.random() * 2 * RT3 - 0.5];
      fold(p);
      if (!inPoly(p, dom)) inside = false;
    }
    ok(`${name} fold lands inside its fundamental domain`, inside);
  }
  // the rotation subgroups: fold must also be invariant under their gyrations
  const rot = (p, c, deg) => {
    const r = deg * Math.PI / 180, dx = p[0] - c[0], dy = p[1] - c[1];
    return [c[0] + dx * Math.cos(r) - dy * Math.sin(r), c[1] + dx * Math.sin(r) + dy * Math.cos(r)];
  };
  const gyr = [
    ['632', p => rot(p, [0, RT3 / 6], 60)],
    ['333', p => rot(p, [0.5, 0], 120)],
    ['3*3', p => rot(p, [0.5, RT3 / 3], 120)],
    ['3*3', p => [p[0], RT3 / 3 - p[1]]],          // the kept mirror y=√3/6
  ];
  for (const [name, g] of gyr) {
    const fold = FOLDS[name];
    let good = true;
    for (let k = 0; k < 500; k++) {
      const p = [Math.random() * 2 - 0.5, Math.random() * 2 * RT3 - 0.5];
      const a = [p[0], p[1]], b = g(p);
      fold(a); fold(b);
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6) good = false;
    }
    ok(`${name} fold is invariant under its point symmetry`, good);
  }
}

// 2) every signature unfolds to a tile that wraps under translation and has no
//    interior cut: folding is an isometry and the source is smooth, so no
//    neighbour step (wrap steps included) may greatly exceed the source's own
//    steps at the corresponding sampling scale (~2 source px per tile px).
{
  const srcJump = jumpStats(src, SW, SW).interior; // source itself doesn't wrap
  for (const s of SIGNATURES) {
    const S = s.aspect === 1 ? src : srcHex;
    const sh = s.aspect === 1 ? SW : Math.round(SW * RT3);
    const t = unfold(S, SW, sh, s.sig, 64);
    const j = jumpStats(t.data, t.width, t.height);
    const r = seamRatio(t.data, t.width, t.height);
    ok(`${s.sig} (${s.iuc}) wraps with no cuts  (steps: interior ${j.interior.toFixed(0)}, wrap ${j.wrap.toFixed(0)}; seam h ${r.h.toFixed(2)} · v ${r.v.toFixed(2)})`,
       j.wrap <= Math.max(j.interior * 1.25, 8) && j.interior < srcJump * 2.5 + 10);
  }
}

// 3) exact symmetries of the unfolded tiles (byte tolerance 1)
{
  const near = (a, b) => Math.abs(a - b) <= 1;
  const sym = (name, W, map) => {
    const t = unfold(src, SW, SW, name, W).data;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const [mx, my] = map(x, y);
      for (let c = 0; c < 3; c++) {
        if (!near(t[(y * W + x) * 4 + c], t[(my * W + mx) * 4 + c])) return false;
      }
    }
    return true;
  };
  const W = 64, HF = W / 2;
  ok('** tile mirrors across x=½',        sym('**', W, (x, y) => [W - 1 - x, y]));
  ok('2222 tile is half-turn symmetric',  sym('2222', W, (x, y) => [W - 1 - x, W - 1 - y]));
  ok('442 tile is quarter-turn symmetric', sym('442', W, (x, y) => [y, W - 1 - x]));
  ok('*2222 tile mirrors both ways',      sym('*2222', W, (x, y) => [W - 1 - x, y])
                                       && sym('*2222', W, (x, y) => [x, W - 1 - y]));
  ok('*442 tile mirrors across the diagonal', sym('*442', W, (x, y) => [y, x]));
  ok('×× tile is glide symmetric',        sym('××', W, (x, y) => [(x + HF) % W, W - 1 - y]));
  ok('*× tile mirrors and is centred',    sym('*×', W, (x, y) => [W - 1 - x, y])
                                       && sym('*×', W, (x, y) => [(x + HF) % W, (y + HF) % W]));
  ok('22* tile mirrors and half-turns',   sym('22*', W, (x, y) => [W - 1 - x, y])
                                       && sym('22*', W, (x, y) => [(HF - 1 - x + W) % W, W - 1 - y]));
  ok('22× tile glides both ways',         sym('22×', W, (x, y) => [(x + HF) % W, (HF - 1 - y + W) % W])
                                       && sym('22×', W, (x, y) => [W - 1 - x, W - 1 - y]));
  ok('2*22 tile mirrors both ways and is centred',
     sym('2*22', W, (x, y) => [W - 1 - x, y])
  && sym('2*22', W, (x, y) => [x, W - 1 - y])
  && sym('2*22', W, (x, y) => [(x + HF) % W, (y + HF) % W]));
  ok('4*2 tile quarter-turns and mirrors on the diagonal',
     sym('4*2', W, (x, y) => [y, W - 1 - x])
  && sym('4*2', W, (x, y) => [(HF - 1 - y + W) % W, (HF - 1 - x + W) % W]));
}

// 4) ramp conditioning makes the identified domain edges agree exactly
{
  const eps = 1e-3;
  const near = (D, i, j) => Math.abs(D[i] - D[j]) < eps && Math.abs(D[i + 1] - D[j + 1]) < eps && Math.abs(D[i + 2] - D[j + 2]) < eps;
  {
    const { D, dw, dh } = prepDomain(src, SW, SW, SIGNATURES.find(s => s.sig === 'o'));
    let good = true;
    for (let y = 0; y < dh; y++) if (!near(D, (y * dw) * 4, (y * dw + dw - 1) * 4)) good = false;
    for (let x = 0; x < dw; x++) if (!near(D, x * 4, ((dh - 1) * dw + x) * 4)) good = false;
    ok('o: opposite edges meet exactly after conditioning', good);
  }
  {
    const { D, dw, dh } = prepDomain(src, SW, SW, SIGNATURES.find(s => s.sig === '2222'));
    let good = true;
    for (let x = 0; x < dw; x++) {
      if (!near(D, x * 4, (dw - 1 - x) * 4)) good = false;                                   // top palindromic
      if (!near(D, ((dh - 1) * dw + x) * 4, ((dh - 1) * dw + dw - 1 - x) * 4)) good = false; // bottom palindromic
    }
    for (let y = 0; y < dh; y++) if (!near(D, (y * dw) * 4, (y * dw + dw - 1) * 4)) good = false;
    ok('2222: rotation-identified edges agree exactly', good);
  }
  {
    const { D, dw, dh } = prepDomain(src, SW, SW, SIGNATURES.find(s => s.sig === '442'));
    let good = true;
    for (let t = 0; t < dw; t++) {
      if (!near(D, (t * dw) * 4, t * 4)) good = false;                                       // left ↔ top
      if (!near(D, (t * dw + dw - 1) * 4, ((dh - 1) * dw + t) * 4)) good = false;            // right ↔ bottom
    }
    ok('442: quarter-turn-identified edges agree exactly', good);
  }
  {
    const { D, dw, dh } = prepDomain(src, SW, SW, SIGNATURES.find(s => s.sig === '××'));
    let good = true;
    for (let x = 0; x < dw; x++) if (!near(D, x * 4, ((dh - 1) * dw + x) * 4)) good = false;               // top == bottom
    for (let y = 0; y < dh; y++) if (!near(D, (y * dw + dw - 1) * 4, ((dh - 1 - y) * dw) * 4)) good = false; // right == reversed left
    ok('××: glide-identified edges agree exactly', good);
  }
  {
    const { D, dw, dh } = prepDomain(src, SW, SW, SIGNATURES.find(s => s.sig === '*×'));
    let good = true;
    for (let x = 0; x < dw; x++) if (!near(D, ((dh - 1) * dw + x) * 4, (dw - 1 - x) * 4)) good = false;    // bottom == reversed top
    ok('*×: centring-identified rows agree exactly', good);
  }
  {
    const { D, dw, dh } = prepDomain(src, SW, SW, SIGNATURES.find(s => s.sig === '22*'));
    let good = true;
    for (let x = 0; x < dw; x++) {
      if (!near(D, x * 4, (dw - 1 - x) * 4)) good = false;
      if (!near(D, ((dh - 1) * dw + x) * 4, ((dh - 1) * dw + dw - 1 - x) * 4)) good = false;
    }
    ok('22*: half-turn rows are palindromic exactly', good);
  }
  {
    const { D, dw, dh } = prepDomain(src, SW, SW, SIGNATURES.find(s => s.sig === '22×'));
    let good = true;
    for (let y = 0; y < dh; y++) if (!near(D, (y * dw + dw - 1) * 4, ((dh - 1 - y) * dw) * 4)) good = false; // right == reversed left
    for (let x = 0; x < dw; x++) if (!near(D, ((dh - 1) * dw + x) * 4, (dw - 1 - x) * 4)) good = false;      // bottom == reversed top
    ok('22×: glide-identified edges agree exactly', good);
  }
  {
    const { D, dw, dh } = prepDomain(src, SW, SW, SIGNATURES.find(s => s.sig === '2*22'));
    let good = true;
    for (let y = 0; y < dh; y++) if (!near(D, (y * dw + dw - 1) * 4, ((dh - 1 - y) * dw + dw - 1) * 4)) good = false;
    ok('2*22: right edge is palindromic exactly', good);
  }
  {
    const { D, dw, dh } = prepDomain(src, SW, SW, SIGNATURES.find(s => s.sig === '4*2'));
    let good = true;
    for (let t = 0; t < dw; t++) if (!near(D, (t * dw) * 4, t * 4)) good = false;            // left ↔ top
    ok('4*2: quarter-turn-identified edges agree exactly', good);
  }
  // hex rotation groups: verify the oblique identified edges agree after
  // conditioning (bilinear re-sampling, so a small tolerance)
  {
    const SH = Math.round(SW * RT3);
    const segsEq = (a, b, tol = 2) => {
      for (let i = 0; i < a.length; i++) if ((i & 3) !== 3 && Math.abs(a[i] - b[i]) > tol) return false;
      return true;
    };
    const A = [0, RT3 / 6];
    {
      const { D, dw, dh, rect } = prepDomain(srcHex, SW, SH, SIGNATURES.find(s => s.sig === '632'));
      const n = 200, B = [0.5, 0], C = [0.5, RT3 / 3];
      const ab = sampleSeg(D, dw, dh, rect, A, B, n), ac = sampleSeg(D, dw, dh, rect, A, C, n);
      const bc = sampleSeg(D, dw, dh, rect, B, C, n);
      let pal = true;
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++)
        if (Math.abs(bc[i * 4 + c] - bc[(n - 1 - i) * 4 + c]) > 2) pal = false;
      ok('632: rotation-identified oblique edges agree after conditioning', segsEq(ab, ac) && pal);
    }
    {
      const { D, dw, dh, rect } = prepDomain(srcHex, SW, SH, SIGNATURES.find(s => s.sig === '333'));
      const n = 200, B = [0.5, 0], E = [1, RT3 / 6], C = [0.5, RT3 / 3];
      ok('333: both rotation-identified edge pairs agree after conditioning',
         segsEq(sampleSeg(D, dw, dh, rect, A, B, n), sampleSeg(D, dw, dh, rect, E, B, n))
      && segsEq(sampleSeg(D, dw, dh, rect, A, C, n), sampleSeg(D, dw, dh, rect, E, C, n)));
    }
    {
      const { D, dw, dh, rect } = prepDomain(srcHex, SW, SH, SIGNATURES.find(s => s.sig === '3*3'));
      const n = 200, B = [0.5, RT3 / 6], C = [0.5, RT3 / 3], Dv = [0.25, 5 * RT3 / 12];
      ok('3*3: rotation-identified kite edges agree after conditioning',
         segsEq(sampleSeg(D, dw, dh, rect, C, B, n), sampleSeg(D, dw, dh, rect, C, Dv, n)));
    }
  }
}

console.log(`\n${pass} checks passed.`);
