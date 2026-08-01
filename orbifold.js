// Orbifold unfolding engine (The Magic Theorem: Conway–Burgiel–Goodman-Strauss).
// A repeat pattern is fully described by its orbifold signature; the crop is the
// translational cell, the fundamental domain is a sub-region of it, and the tile
// is produced by folding every output pixel back into the domain and sampling.
//
// Two seam regimes fall out of the math:
//  - tier 'mirror'  : the domain is bounded by mirror lines, so the fold map is
//                     continuous — the tile is seamless BY CONSTRUCTION.
//  - tier 'ramp'    : boundaries are translations/rotations; opposite (or
//                     rotated) domain edges must agree, which we enforce with a
//                     smooth full-width Coons ramp before folding (the same
//                     low-frequency correction the old spreadSeam applied,
//                     generalised to rotation edge-pairings).
//
// Pure functions on RGBA arrays. THE single copy of the engine: index.html
// loads it as a classic script (so double-clicking index.html works offline),
// and Node tests import it through test/engine.mjs.

const RT3 = Math.sqrt(3);

// domain: polygon in cell coordinates ([0,1] × [0,aspect]) for the crop overlay.
const SIGNATURES = [
  { sig: 'o',     iuc: 'p1',   label: 'Plain repeat',            aspect: 1,   tier: 'ramp',
    domain: [[0, 0], [1, 0], [1, 1], [0, 1]] },
  { sig: '××',    iuc: 'pg',   label: 'Glide',                   aspect: 1,   tier: 'ramp',
    domain: [[0, 0], [0.5, 0], [0.5, 1], [0, 1]] },
  { sig: '**',    iuc: 'pm',   label: 'Book match',              aspect: 1,   tier: 'ramp',
    domain: [[0, 0], [0.5, 0], [0.5, 1], [0, 1]] },
  { sig: '*×',    iuc: 'cm',   label: 'Staggered mirror',        aspect: 1,   tier: 'ramp',
    domain: [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]] },
  { sig: '2222',  iuc: 'p2',   label: 'Half-turn',               aspect: 1,   tier: 'ramp',
    domain: [[0, 0], [1, 0], [1, 0.5], [0, 0.5]] },
  { sig: '22*',   iuc: 'pmg',  label: 'Mirrored half-turn',      aspect: 1,   tier: 'ramp',
    domain: [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]] },
  { sig: '22×',   iuc: 'pgg',  label: 'Staggered half-turn',     aspect: 1,   tier: 'ramp',
    domain: [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]] },
  { sig: '2*22',  iuc: 'cmm',  label: 'Staggered double mirror', aspect: 1,   tier: 'ramp',
    domain: [[0, 0], [0.25, 0], [0.25, 0.5], [0, 0.5]] },
  { sig: '442',   iuc: 'p4',   label: 'Quarter-turn',            aspect: 1,   tier: 'ramp',
    domain: [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]] },
  { sig: '4*2',   iuc: 'p4g',  label: 'Pinwheel',                aspect: 1,   tier: 'ramp',
    domain: [[0, 0], [0.5, 0], [0, 0.5]] },
  { sig: '333',   iuc: 'p3',   label: 'Third-turn',              aspect: RT3, tier: 'ramp',
    domain: [[0, RT3 / 6], [0.5, 0], [1, RT3 / 6], [0.5, RT3 / 3]] },
  { sig: '3*3',   iuc: 'p31m', label: 'Mirrored third-turn',     aspect: RT3, tier: 'ramp',
    domain: [[0, RT3 / 6], [0.5, RT3 / 6], [0.5, RT3 / 3], [0.25, 5 * RT3 / 12]] },
  { sig: '632',   iuc: 'p6',   label: 'Sixth-turn',              aspect: RT3, tier: 'ramp',
    domain: [[0, RT3 / 6], [0.5, 0], [0.5, RT3 / 3]] },
  { sig: '*2222', iuc: 'pmm',  label: 'Double mirror',           aspect: 1,   tier: 'mirror',
    domain: [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]] },
  { sig: '*442',  iuc: 'p4m',  label: 'Square kaleidoscope',     aspect: 1,   tier: 'mirror',
    domain: [[0, 0], [0.5, 0], [0.5, 0.5]] },
  { sig: '*333',  iuc: 'p3m1', label: 'Triangle kaleidoscope',   aspect: RT3, tier: 'mirror',
    domain: [[0, RT3 / 6], [0.5, 0], [0.5, RT3 / 3]] },
  { sig: '*632',  iuc: 'p6m',  label: 'Hex kaleidoscope',        aspect: RT3, tier: 'mirror',
    domain: [[0, 0], [0.5, 0], [0.5, RT3 / 6]] },
];
const bySig = Object.fromEntries(SIGNATURES.map(s => [s.sig, s]));
// Bounding box of each fundamental domain (cell coordinates). The sampled
// pixels come from the CENTRE of the crop — people frame the subject in the
// middle — while fold coordinates keep using the domain's own window.
for (const s of SIGNATURES) {
  const xs = s.domain.map(p => p[0]), ys = s.domain.map(p => p[1]);
  s.box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

// Distance from a cell-coordinate point to the domain boundary — positive
// inside, negative outside. Every domain is convex, so this is just the smallest
// signed distance to any edge line. Used to place cut-out sprites strictly
// INSIDE the domain, where the fold replicates them whole instead of slicing
// whatever straddled the boundary.
function domainClearance(poly, x, y) {
  let orient = 0;
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k], b = poly[(k + 1) % poly.length];
    orient += a[0] * b[1] - b[0] * a[1];
  }
  const o = orient > 0 ? 1 : -1;
  let best = Infinity;
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k], b = poly[(k + 1) % poly.length];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const len = Math.hypot(ex, ey) || 1e-9;
    const d = ((ex * (y - a[1]) - ey * (x - a[0])) * o) / len;
    if (d < best) best = d;
  }
  return best;
}

// ---------- folds: cell point → fundamental-domain point (in place) ----------
// Each fold is invariant under the signature's full symmetry group, so the
// sampled tile carries that symmetry exactly and wraps under both lattice
// translations.

// Iterative wall-reflection fold for the kaleidoscopic triangle groups: reflect
// across any violated wall of the fundamental triangle until inside. Standard
// affine-reflection-group folding; terminates, and the lattice pre-reduction
// keeps the iteration count small.
function makeReflFold(walls) {
  return p => {
    p[0] -= Math.floor(p[0]);
    p[1] -= RT3 * Math.floor(p[1] / RT3);
    for (let it = 0; it < 96; it++) {
      let done = true;
      for (const w of walls) {
        const d = (p[0] - w.ax) * w.nx + (p[1] - w.ay) * w.ny;
        if (d < -1e-9) { p[0] -= 2 * d * w.nx; p[1] -= 2 * d * w.ny; done = false; }
      }
      if (done) return;
    }
  };
}

// Parity-tracked variant for the index-2 rotation subgroups of the triangle
// groups (p6, p3, p31m): fold with the parent group's walls, counting the
// reflections whose generator is NOT in the subgroup (pars[k]=1). If the total
// word is odd, one final reflection across `dbl` lands the point in the doubled
// half of the fundamental domain — the composite map is then in the subgroup.
function makeParityFold(walls, pars, dbl) {
  return p => {
    p[0] -= Math.floor(p[0]);
    p[1] -= RT3 * Math.floor(p[1] / RT3);
    let par = 0;
    for (let it = 0; it < 96; it++) {
      let done = true;
      for (let k = 0; k < walls.length; k++) {
        const w = walls[k];
        const d = (p[0] - w.ax) * w.nx + (p[1] - w.ay) * w.ny;
        if (d < -1e-9) { p[0] -= 2 * d * w.nx; p[1] -= 2 * d * w.ny; par ^= pars[k]; done = false; }
      }
      if (done) break;
    }
    if (par) {
      const d = (p[0] - dbl.ax) * dbl.nx + (p[1] - dbl.ay) * dbl.ny;
      p[0] -= 2 * d * dbl.nx; p[1] -= 2 * d * dbl.ny;
    }
  };
}

// Alcove walls. W632S is the (2,3,6) alcove shifted to share the *3 corner
// A=(0,√3/6) with the (3,3,3) alcove W333, so the p6/p31m/p3 domains all sit
// inside the cell with no negative coordinates.
const W632S = [
  { ax: 0,   ay: RT3 / 6, nx: 0,   ny: 1 },
  { ax: 0.5, ay: 0,       nx: -1,  ny: 0 },
  { ax: 0,   ay: RT3 / 6, nx: 0.5, ny: -RT3 / 2 },
];
const W333 = [
  { ax: 0,   ay: RT3 / 6, nx: 0.5, ny: RT3 / 2 },
  { ax: 0.5, ay: 0,       nx: -1,  ny: 0 },
  { ax: 0,   ay: RT3 / 6, nx: 0.5, ny: -RT3 / 2 },
];

const FOLDS = {
  'o': p => p,
  // glide (x+½, 1−y): odd columns are flipped copies of the domain strip
  '××': p => { if (p[0] >= 0.5) { p[0] -= 0.5; p[1] = 1 - p[1]; } },
  '**': p => { if (p[0] >= 0.5) p[0] = 1 - p[0]; },
  // cm = mirror strip + centring translation (½,½)
  '*×': p => {
    if (p[1] >= 0.5) { p[0] = (p[0] + 0.5) % 1; p[1] -= 0.5; }
    if (p[0] >= 0.5) p[0] = 1 - p[0];
  },
  '2222': p => { if (p[1] >= 0.5) { p[0] = 1 - p[0]; p[1] = 1 - p[1]; } },
  // pmg: mirrors x=0,½ + half-turn about (¼,½)
  '22*': p => {
    if (p[0] >= 0.5) p[0] = 1 - p[0];
    if (p[1] >= 0.5) { p[0] = 0.5 - p[0]; p[1] = 1 - p[1]; }
  },
  // pgg: glide axes x=¼,¾ and y=¼,¾; quadrants map by glides / half-turn
  '22×': p => {
    const x = p[0], y = p[1];
    if (x >= 0.5 && y < 0.5)      { p[0] = x - 0.5; p[1] = 0.5 - y; }
    else if (x < 0.5 && y >= 0.5) { p[0] = 0.5 - x; p[1] = y - 0.5; }
    else if (x >= 0.5 && y >= 0.5){ p[0] = 1 - x;   p[1] = 1 - y; }
  },
  // cmm: mirror box [0,½]² + half-turn about (¼,¼)
  '2*22': p => {
    if (p[0] >= 0.5) p[0] = 1 - p[0];
    if (p[1] >= 0.5) p[1] = 1 - p[1];
    if (p[0] > 0.25) { p[0] = 0.5 - p[0]; p[1] = 0.5 - p[1]; }
  },
  '442': p => {
    const x = p[0], y = p[1];
    if (x >= 0.5 && y < 0.5)      { p[0] = y;     p[1] = 1 - x; }   // −90° about centre
    else if (x < 0.5 && y >= 0.5) { p[0] = 1 - y; p[1] = x; }       // +90°
    else if (x >= 0.5 && y >= 0.5){ p[0] = 1 - x; p[1] = 1 - y; }   // 180°
  },
  // p4g: quarter-turn fold, then the diagonal mirror x+y=½
  '4*2': p => {
    FOLDS['442'](p);
    if (p[0] + p[1] > 0.5) { const t = p[0]; p[0] = 0.5 - p[1]; p[1] = 0.5 - t; }
  },
  '*2222': p => {
    if (p[0] >= 0.5) p[0] = 1 - p[0];
    if (p[1] >= 0.5) p[1] = 1 - p[1];
  },
  '*442': p => {
    if (p[0] >= 0.5) p[0] = 1 - p[0];
    if (p[1] >= 0.5) p[1] = 1 - p[1];
    if (p[1] > p[0]) { const t = p[0]; p[0] = p[1]; p[1] = t; }
  },
  // 30-60-90 alcove of the (2,3,6) triangle group: corners *6 at (0,0),
  // *2 at (½,0), *3 at (½,√3/6).
  '*632': makeReflFold([
    { ax: 0,   ay: 0, nx: 0,    ny: 1 },
    { ax: 0.5, ay: 0, nx: -1,   ny: 0 },
    { ax: 0,   ay: 0, nx: 0.5,  ny: -RT3 / 2 },
  ]),
  // Equilateral alcove of the (3,3,3) triangle group: corners *3 at
  // (0,√3/6), (½,0), (½,√3/3).
  '*333': makeReflFold(W333),
  // p6: even words of the shifted (2,3,6) group; domain = alcove doubled
  // across y=√3/6 → triangle (0,√3/6),(½,0),(½,√3/3).
  '632': makeParityFold(W632S, [1, 1, 1], W632S[0]),
  // p3: even words of (3,3,3); domain = alcove doubled across x=½ → rhombus.
  '333': makeParityFold(W333, [1, 1, 1], W333[1]),
  // p31m: keep the y=√3/6 mirror class of the shifted (2,3,6) group; domain =
  // alcove doubled across the 30° wall → kite.
  '3*3': makeParityFold(W632S, [0, 1, 1], W632S[2]),
};

// ---------- edge conditioning (tier 'ramp') ----------
// Smooth full-width/height corrections that make identified domain edges agree
// exactly, so the fold glues continuously. Float32 throughout to keep the
// identifications exact until final rounding.

// Vertical ramp driving row 0 and row h−1 each to a target row (w×4 floats).
function rampRows(D, w, h, topTarget, botTarget) {
  for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    const dT = topTarget[x * 4 + c] - D[x * 4 + c];
    const dB = botTarget[x * 4 + c] - D[((h - 1) * w + x) * 4 + c];
    for (let y = 0; y < h; y++) {
      const e = y / (h - 1);
      D[(y * w + x) * 4 + c] += dT * (1 - e) + dB * e;
    }
  }
}
function rampCols(D, w, h, leftTarget, rightTarget) {
  for (let y = 0; y < h; y++) for (let c = 0; c < 3; c++) {
    const dL = leftTarget[y * 4 + c] - D[(y * w) * 4 + c];
    const dR = rightTarget[y * 4 + c] - D[(y * w + w - 1) * 4 + c];
    for (let x = 0; x < w; x++) {
      const e = x / (w - 1);
      D[(y * w + x) * 4 + c] += dL * (1 - e) + dR * e;
    }
  }
}
const getRow = (D, w, y) => { const r = new Float32Array(w * 4); for (let i = 0; i < w * 4; i++) r[i] = D[y * w * 4 + i]; return r; };
const getCol = (D, w, h, x) => { const r = new Float32Array(h * 4); for (let y = 0; y < h; y++) for (let c = 0; c < 4; c++) r[y * 4 + c] = D[(y * w + x) * 4 + c]; return r; };
const avg = (a, b) => { const r = new Float32Array(a.length); for (let i = 0; i < a.length; i++) r[i] = (a[i] + b[i]) / 2; return r; };
const sub = (a, b) => { const r = new Float32Array(a.length); for (let i = 0; i < a.length; i++) r[i] = a[i] - b[i]; return r; };
const reversed = a => { const n = a.length / 4, r = new Float32Array(a.length); for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) r[i * 4 + c] = a[(n - 1 - i) * 4 + c]; return r; };

// ---------- oblique-edge conditioning (hex rotation groups) ----------
// The p6/p3/p31m domains have slanted cut edges identified by 60°/120° turns;
// the row/column ramps above can't express that. Instead: sample the identified
// edges, average them into shared targets, and spread each edge's correction
// over the polygon with Wachspress-style edge weights — 1 on the owning edge,
// 0 on every other edge, smooth inside, so each edge lands exactly on its
// target and (with corner-consistent deltas) the field is continuous.

// n bilinear samples along the cell-coordinate segment P1→P2 of the domain
// image D (rect = D's cell-coordinate window).
function sampleSeg(D, dw, dh, rect, P1, P2, n) {
  const out = new Float32Array(n * 4), tmp = new Float32Array(4);
  const [rx0, ry0, rx1, ry1] = rect;
  const kx = dw / (rx1 - rx0), ky = dh / (ry1 - ry0);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const cx = P1[0] + (P2[0] - P1[0]) * t, cy = P1[1] + (P2[1] - P1[1]) * t;
    bilinear(D, dw, dh, (cx - rx0) * kx - 0.5, (cy - ry0) * ky - 0.5, tmp, 0);
    out[i * 4] = tmp[0]; out[i * 4 + 1] = tmp[1]; out[i * 4 + 2] = tmp[2]; out[i * 4 + 3] = tmp[3];
  }
  return out;
}

// Apply per-edge corrections deltas[k] (param from poly[k] to poly[k+1]; null =
// no correction) across the convex polygon. Pixels outside the polygon (the
// unused corners of the bounding rect) clamp to the nearest edge's correction,
// which keeps the bilinear taps at the boundary consistent.
function conditionPoly(D, dw, dh, rect, poly, deltas) {
  const n = poly.length, [rx0, ry0, rx1, ry1] = rect;
  const ex = [], ey = [], el2 = [], C = [];
  let orient = 0;
  for (let k = 0; k < n; k++) {
    const a = poly[k], b = poly[(k + 1) % n];
    ex[k] = b[0] - a[0]; ey[k] = b[1] - a[1]; el2[k] = ex[k] * ex[k] + ey[k] * ey[k];
    orient += a[0] * b[1] - b[0] * a[1];
  }
  orient = orient > 0 ? 1 : -1;
  for (let k = 0; k < n; k++) {
    const pm = poly[(k - 1 + n) % n], pk = poly[k], pp = poly[(k + 1) % n];
    C[k] = ((pk[0] - pm[0]) * (pp[1] - pk[1]) - (pk[1] - pm[1]) * (pp[0] - pk[0])) * orient;
  }
  const EPS = 1e-9, B = new Array(n), w = new Array(n), lam = new Array(n), tp = new Array(n);
  for (let py = 0; py < dh; py++) {
    const cy = ry0 + (py + 0.5) / dh * (ry1 - ry0);
    for (let px = 0; px < dw; px++) {
      const cx = rx0 + (px + 0.5) / dw * (rx1 - rx0);
      for (let k = 0; k < n; k++) {
        const a = poly[k];
        const bb = (ex[k] * (cy - a[1]) - ey[k] * (cx - a[0])) * orient;
        B[k] = bb > EPS ? bb : EPS;
        const t = (ex[k] * (cx - a[0]) + ey[k] * (cy - a[1])) / el2[k];
        tp[k] = t < 0 ? 0 : t > 1 ? 1 : t;
      }
      for (let k = 0; k < n; k++) w[k] = C[k] / (B[(k - 1 + n) % n] * B[k]);
      let s = 0;
      for (let k = 0; k < n; k++) { lam[k] = w[k] * w[(k + 1) % n]; s += lam[k]; }
      const i = (py * dw + px) * 4;
      for (let k = 0; k < n; k++) {
        const dk = deltas[k]; if (!dk) continue;
        const f = lam[k] / s; if (f < 1e-6) continue;
        const m = dk.length / 4 - 1, ft = tp[k] * m;
        const i0 = Math.floor(ft), i1 = i0 + 1 > m ? m : i0 + 1, fr = ft - i0;
        for (let c = 0; c < 3; c++) D[i + c] += f * (dk[i0 * 4 + c] * (1 - fr) + dk[i1 * 4 + c] * fr);
      }
    }
  }
}

// o (p1): opposite edges must match under translation. Rows first, then
// columns — after the row pass the top and bottom rows are equal, so the column
// pass applies identical corrections there and all four corners stay coherent.
function conditionO(D, w, h) {
  const t = getRow(D, w, 0), b = getRow(D, w, h - 1), eTB = avg(t, b);
  rampRows(D, w, h, eTB, eTB);
  const l = getCol(D, w, h, 0), r = getCol(D, w, h, w - 1), eLR = avg(l, r);
  rampCols(D, w, h, eLR, eLR);
}
// ** (pm): x = 0 and x = ½ are mirrors; only the vertical wrap needs a ramp.
function conditionPM(D, w, h) {
  const t = getRow(D, w, 0), b = getRow(D, w, h - 1), eTB = avg(t, b);
  rampRows(D, w, h, eTB, eTB);
}
// 2222 (p2): domain = top half-cell. Its top and bottom edges each meet a
// half-turned copy of themselves (→ palindromic), the side edges meet under
// translation. Palindromize first: that equalises the row ends, which is
// exactly the corner-consistency the later column ramp needs.
function condition2222(D, w, h) {
  const t = getRow(D, w, 0), b = getRow(D, w, h - 1);
  rampRows(D, w, h, avg(t, reversed(t)), avg(b, reversed(b)));
  const l = getCol(D, w, h, 0), r = getCol(D, w, h, w - 1), eLR = avg(l, r);
  rampCols(D, w, h, eLR, eLR);
}
// Coons-patch correction: drive all four edges to their targets at once. Exact
// whenever the deltas of adjacent edges agree at the shared corners — which the
// symmetry pairings below guarantee.
function coons(D, w, h, dL, dR, dT, dB) {
  for (let y = 0; y < h; y++) {
    const e = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const k = x / (w - 1), i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const corner =
          (1 - k) * (1 - e) * dL[c] + k * (1 - e) * dR[c] +
          (1 - k) * e * dL[(h - 1) * 4 + c] + k * e * dR[(h - 1) * 4 + c];
        D[i + c] += (1 - k) * dL[y * 4 + c] + k * dR[y * 4 + c]
                  + (1 - e) * dT[x * 4 + c] + e * dB[x * 4 + c] - corner;
      }
    }
  }
}
// 442 (p4): domain = quarter-cell (square). Quarter-turns identify the left
// edge with the top edge, and the right edge with the bottom edge.
function condition442(D, w, h) {
  const L = getCol(D, w, h, 0), T = getRow(D, w, 0);
  const R = getCol(D, w, h, w - 1), B = getRow(D, w, h - 1);
  const E1 = avg(L, T), E2 = avg(R, B);
  const dL = new Float32Array(h * 4), dR = new Float32Array(h * 4);
  const dT = new Float32Array(w * 4), dB = new Float32Array(w * 4);
  for (let i = 0; i < h * 4; i++) { dL[i] = E1[i] - L[i]; dR[i] = E2[i] - R[i]; }
  for (let i = 0; i < w * 4; i++) { dT[i] = E1[i] - T[i]; dB[i] = E2[i] - B[i]; }
  coons(D, w, h, dL, dR, dT, dB);
}
// ×× (pg): domain = left half-cell. Vertical wrap is a translation (top=bottom);
// the glide identifies the right edge with the REVERSED left edge. Rows first —
// equal top/bottom rows make the column deltas match at the corners.
function conditionPG(D, w, h) {
  const t = getRow(D, w, 0), b = getRow(D, w, h - 1), eTB = avg(t, b);
  rampRows(D, w, h, eTB, eTB);
  const L = getCol(D, w, h, 0), R = getCol(D, w, h, w - 1);
  const E = avg(L, reversed(R));
  rampCols(D, w, h, E, reversed(E));
}
// *× (cm): x=0 and x=½ are mirrors; the centring translation identifies the
// bottom row with the REVERSED top row (and vice versa).
function conditionCM(D, w, h) {
  const t = getRow(D, w, 0), b = getRow(D, w, h - 1);
  const E = avg(t, reversed(b));
  rampRows(D, w, h, E, reversed(E));
}
// 22* (pmg): x=0 and x=½ are mirrors; half-turns on y=0 and y=½ make the top
// and bottom rows each palindromic.
function conditionPMG(D, w, h) {
  const t = getRow(D, w, 0), b = getRow(D, w, h - 1);
  rampRows(D, w, h, avg(t, reversed(t)), avg(b, reversed(b)));
}
// 22× (pgg): the two glides identify left↔reversed right and top↔reversed
// bottom; the corner deltas agree, so one Coons patch lands all four exactly.
function conditionPGG(D, w, h) {
  const L = getCol(D, w, h, 0), R = getCol(D, w, h, w - 1);
  const T = getRow(D, w, 0), B = getRow(D, w, h - 1);
  const E1 = avg(L, reversed(R)), E2 = avg(T, reversed(B));
  const rE1 = reversed(E1), rE2 = reversed(E2);
  const dL = new Float32Array(h * 4), dR = new Float32Array(h * 4);
  const dT = new Float32Array(w * 4), dB = new Float32Array(w * 4);
  for (let i = 0; i < h * 4; i++) { dL[i] = E1[i] - L[i]; dR[i] = rE1[i] - R[i]; }
  for (let i = 0; i < w * 4; i++) { dT[i] = E2[i] - T[i]; dB[i] = rE2[i] - B[i]; }
  coons(D, w, h, dL, dR, dT, dB);
}
// 2*22 (cmm): three domain edges are mirrors; the half-turn about (¼,¼) makes
// the right edge palindromic.
function conditionCMM(D, w, h) {
  const L = getCol(D, w, h, 0), R = getCol(D, w, h, w - 1);
  rampCols(D, w, h, L, avg(R, reversed(R)));
}
// 4*2 (p4g): quarter-turns identify the left edge with the top edge; the
// hypotenuse is a mirror. The two constrained edges meet at a zero-delta
// corner, so a plain cross-ramp is exact.
function conditionP4G(D, w, h) {
  const L = getCol(D, w, h, 0), T = getRow(D, w, 0);
  const E = avg(L, T);
  for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    const dT = E[x * 4 + c] - D[x * 4 + c];
    for (let y = 0; y < h; y++) D[(y * w + x) * 4 + c] += dT * (1 - y / (h - 1));
  }
  for (let y = 0; y < h; y++) for (let c = 0; c < 3; c++) {
    const dL = E[y * 4 + c] - D[(y * w) * 4 + c];
    for (let x = 0; x < w; x++) D[(y * w + x) * 4 + c] += dL * (1 - x / (w - 1));
  }
}

// Extract a sub-rect of an RGBA image as Float32.
function extract(src, sw, x0, y0, w, h) {
  const D = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const si = ((y0 + y) * sw + (x0 + x)) * 4, di = (y * w + x) * 4;
    D[di] = src[si]; D[di + 1] = src[si + 1]; D[di + 2] = src[si + 2]; D[di + 3] = src[si + 3];
  }
  return D;
}

// p6: domain triangle A(0,√3/6) B(½,0) C(½,√3/3). The 6-fold at A identifies
// edge A→B with A→C; the 2-fold at (½,√3/6) makes edge B→C palindromic.
function cond632(D, dw, dh, rect) {
  const Av = [0, RT3 / 6], Bv = [0.5, 0], Cv = [0.5, RT3 / 3];
  const n = 2 * Math.max(dw, dh);
  const vAB = sampleSeg(D, dw, dh, rect, Av, Bv, n);
  const vBC = sampleSeg(D, dw, dh, rect, Bv, Cv, n);
  const vAC = reversed(sampleSeg(D, dw, dh, rect, Cv, Av, n));
  const E1 = avg(vAB, vAC), E2 = avg(vBC, reversed(vBC));
  conditionPoly(D, dw, dh, rect, [Av, Bv, Cv],
    [sub(E1, vAB), sub(E2, vBC), reversed(sub(E1, vAC))]);
}
// p3: domain rhombus A(0,√3/6) B(½,0) E(1,√3/6) C(½,√3/3). The 3-fold at B
// identifies A→B with E→B; the 3-fold at C identifies A→C with E→C.
function cond333(D, dw, dh, rect) {
  const Av = [0, RT3 / 6], Bv = [0.5, 0], Ev = [1, RT3 / 6], Cv = [0.5, RT3 / 3];
  const n = 2 * Math.max(dw, dh);
  const vAB = sampleSeg(D, dw, dh, rect, Av, Bv, n);
  const vEB = reversed(sampleSeg(D, dw, dh, rect, Bv, Ev, n));
  const vEC = sampleSeg(D, dw, dh, rect, Ev, Cv, n);
  const vAC = reversed(sampleSeg(D, dw, dh, rect, Cv, Av, n));
  const E1 = avg(vAB, vEB), E2 = avg(vAC, vEC);
  conditionPoly(D, dw, dh, rect, [Av, Bv, Ev, Cv],
    [sub(E1, vAB), reversed(sub(E1, vEB)), sub(E2, vEC), reversed(sub(E2, vAC))]);
}
// p31m: domain kite A(0,√3/6) B(½,√3/6) C(½,√3/3) D(¼,5√3/12). Edges A→B and
// D→A lie on mirrors; the 3-fold at C identifies C→B with C→D. The mirror
// edges get deltas interpolated to the shared-corner values so the correction
// field stays continuous.
function cond3s3(D, dw, dh, rect) {
  const Av = [0, RT3 / 6], Bv = [0.5, RT3 / 6], Cv = [0.5, RT3 / 3], Dv = [0.25, 5 * RT3 / 12];
  const n = 2 * Math.max(dw, dh);
  const vCB = reversed(sampleSeg(D, dw, dh, rect, Bv, Cv, n));
  const vCD = sampleSeg(D, dw, dh, rect, Cv, Dv, n);
  const E = avg(vCB, vCD);
  const d1 = reversed(sub(E, vCB)), d2 = sub(E, vCD);
  const d0 = new Float32Array(n * 4), d3 = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    for (let c = 0; c < 4; c++) {
      d0[i * 4 + c] = t * d1[c];                          // 0 at A → Δ(B)
      d3[i * 4 + c] = (1 - t) * d2[(n - 1) * 4 + c];      // Δ(D) → 0 at A
    }
  }
  conditionPoly(D, dw, dh, rect, [Av, Bv, Cv, Dv], [d0, d1, d2, d3]);
}

// Where the domain's bounding box sits inside the crop, as a fraction of the
// slack in each axis: 0 = flush left/top, 0.5 = centred, 1 = flush right/bottom.
// Centred is the default because people frame the subject in the middle; the UI
// lets her drag it off centre to choose which part of the photo is irreducible.
// Expressed as a fraction of the slack rather than in pixels so the same anchor
// means the same thing for every signature, whose domains differ in size.
const CORE_CENTRE = { u: 0.5, v: 0.5 };
// Top-left pixel of the extraction window for a domain of dw×dh in a sw×sh crop.
function coreOrigin(sw, sh, dw, dh, anchor) {
  const a = anchor || CORE_CENTRE;
  const cl = (t, m) => (t < 0 ? 0 : t > m ? m : t);
  return [cl(Math.round((sw - dw) * a.u), sw - dw),
          cl(Math.round((sh - dh) * a.v), sh - dh)];
}

// Prepare the sampled image for a signature: cut the domain's bounding box out
// of the crop at `anchor` (centre by default) and apply the signature's edge
// conditioning. rect is the fold-coordinate window the extracted pixels stand in
// for — it follows the domain's own window, NOT where the pixels came from, so
// moving the anchor changes which part of the photo is irreducible without
// disturbing the fold.
function prepDomain(src, sw, sh, sig, anchor) {
  const A = sig.aspect, [bx0, by0, bx1, by1] = sig.box;
  const dw = Math.max(2, Math.round((bx1 - bx0) * sw));
  const dh = Math.max(2, Math.round((by1 - by0) / A * sh));
  const [ox, oy] = coreOrigin(sw, sh, dw, dh, anchor);
  const D = extract(src, sw, ox, oy, dw, dh);
  const rect = [bx0, by0, bx0 + dw / sw, by0 + dh / sh * A];
  switch (sig.sig) {
    case 'o':    conditionO(D, dw, dh); break;
    case '**':   conditionPM(D, dw, dh); break;
    case '2222': condition2222(D, dw, dh); break;
    case '442':  condition442(D, dw, dh); break;
    case '××':   conditionPG(D, dw, dh); break;
    case '*×':   conditionCM(D, dw, dh); break;
    case '22*':  conditionPMG(D, dw, dh); break;
    case '22×':  conditionPGG(D, dw, dh); break;
    case '2*22': conditionCMM(D, dw, dh); break;
    case '4*2':  conditionP4G(D, dw, dh); break;
    case '632':  cond632(D, dw, dh, rect); break;
    case '333':  cond333(D, dw, dh, rect); break;
    case '3*3':  cond3s3(D, dw, dh, rect); break;
    // mirror tier: the fold is continuous — nothing to condition
  }
  return { D, dw, dh, rect };
}

function bilinear(D, dw, dh, x, y, out, o) {
  x = x < 0 ? 0 : x > dw - 1 ? dw - 1 : x;
  y = y < 0 ? 0 : y > dh - 1 ? dh - 1 : y;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const x1 = x0 + 1 > dw - 1 ? dw - 1 : x0 + 1, y1 = y0 + 1 > dh - 1 ? dh - 1 : y0 + 1;
  const fx = x - x0, fy = y - y0;
  const i00 = (y0 * dw + x0) * 4, i10 = (y0 * dw + x1) * 4;
  const i01 = (y1 * dw + x0) * 4, i11 = (y1 * dw + x1) * 4;
  for (let c = 0; c < 4; c++) {
    const top = D[i00 + c] * (1 - fx) + D[i10 + c] * fx;
    const bot = D[i01 + c] * (1 - fx) + D[i11 + c] * fx;
    out[o + c] = top * (1 - fy) + bot * fy;
  }
}

// Unfold `src` (RGBA sw×sh, the crop = one translational cell, aspect sh/sw
// should match the signature's) into one repeat tile of width outW.
// Returns { data, width, height } — height is outW·aspect (√3-taller for the
// hexagonal groups).
function unfold(src, sw, sh, sigName, outW, anchor) {
  const sig = bySig[sigName];
  if (!sig) throw new Error('unknown signature: ' + sigName);
  const A = sig.aspect;
  const W = outW, H = Math.round(outW * A);
  const { D, dw, dh, rect } = prepDomain(src, sw, sh, sig, anchor);
  const [rx0, ry0, rx1, ry1] = rect;
  const kx = dw / (rx1 - rx0), ky = dh / (ry1 - ry0);
  const fold = FOLDS[sig.sig];
  const out = new Uint8ClampedArray(W * H * 4);
  const p = [0, 0];
  for (let j = 0; j < H; j++) {
    const v = (j + 0.5) / H * A;
    for (let i = 0; i < W; i++) {
      p[0] = (i + 0.5) / W; p[1] = v;
      fold(p);
      bilinear(D, dw, dh, (p[0] - rx0) * kx - 0.5, (p[1] - ry0) * ky - 0.5,
               out, (j * W + i) * 4);
    }
  }
  return { data: out, width: W, height: H };
}
