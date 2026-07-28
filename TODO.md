# TODO / parked ideas

## Edit the kaleidoscope (future, maybe)

The app is a **pattern editor**: it unfolds one irreducible unit (the
fundamental domain — CBGS call it the kaleidoscope) into a repeat. The natural
place for an AI image editor is **before** the unfold: edit the irreducible
unit itself (clean it up, extend motifs to the domain edges, restyle), then let
the engine do the repeating. The old AI layer instead healed seams *after*
tiling — removed 2026-07-23 (it only ever served Plain repeat, and the orbifold
engine made the other 16 signatures seamless without it).

Everything below is the hard-won code from that layer, kept so a future
version doesn't have to rediscover it.

### The tileability invariant (from the old refine loop)

The AI must never be able to break the repeat: offset the tile so the seams
meet in a centre cross (outer edges then wrap BY CONSTRUCTION), let the model
edit, then pin the outer ring back pixel-exact. Never offset the healed tile
back — that reintroduces the seam. Tone-drift correction is additive per
channel so linework is untouched.

```js
// Offset (wrap-around roll) by 50% in both axes; its own inverse for even N.
function offset(src, N) {
  const out = new Uint8ClampedArray(N * N * 4), half = N >> 1;
  for (let y = 0; y < N; y++) { const sy = (y + half) % N;
    for (let x = 0; x < N; x++) { const sx = (x + half) % N;
      const di = (y * N + x) * 4, si = (sy * N + sx) * 4;
      for (let c = 0; c < 4; c++) out[di + c] = src[si + c]; } }
  return out;
}
// Keep pre-AI offset image O at the edges, AI-healed H in the interior,
// feathered ring between → tileable no matter what the AI did.
function repin(O, H, N, marginFrac = 0.12) {
  const m = Math.max(1, Math.round(N * marginFrac));
  const smooth = t => t * t * (3 - 2 * t);
  const out = new Uint8ClampedArray(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dd = Math.min(x, y, N - 1 - x, N - 1 - y);
    const w = dd >= m ? 1 : smooth(dd / m), i = (y * N + x) * 4;
    for (let c = 0; c < 4; c++) out[i + c] = Math.round(O[i + c] * (1 - w) + H[i + c] * w);
  }
  return out;
}
// A generative edit always drifts global tone slightly; matching H's mean to
// O's on the outer ring removes the visible step repin would otherwise show
// on flat colour. Additive per channel — preserves linework contrast.
function toneMatchRing(H, O, N, ringFrac = 0.2) {
  const m = Math.round(N * ringFrac);
  const sO = [0, 0, 0], sH = [0, 0, 0]; let cnt = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (Math.min(x, y, N - 1 - x, N - 1 - y) >= m) continue;
    const i = (y * N + x) * 4;
    for (let c = 0; c < 3; c++) { sO[c] += O[i + c]; sH[c] += H[i + c]; }
    cnt++;
  }
  const d = [0, 1, 2].map(c => (sO[c] - sH[c]) / cnt);
  const out = new Uint8ClampedArray(H);
  for (let i = 0; i < H.length; i += 4) for (let c = 0; c < 3; c++) out[i + c] = H[i + c] + d[c];
  return out;
}
```

### The heal prompt (gemini-3-pro-image, 2K edit; fallback gemini-3.1-flash-lite-image)

Prompt as an EDIT (semantic inpainting), never a regeneration; name the seam
cross as the only flaw; forbid restyle/recolour/blur/white haze explicitly:

> Edit the provided image. It is a tileable textile pattern that has been
> offset so its ONLY flaw is a single vertical seam straight down the exact
> centre and a single horizontal seam straight across the exact middle, meeting
> at the centre — where motifs were sliced and no longer line up. Everywhere
> else already tiles perfectly.
> Change ONLY the pattern along those two central seam lines: redraw the
> motifs, lines, petals and colours so they connect continuously across the
> seam, as if it had never been cut. Keep every other part of the image EXACTLY
> as given — the same motifs, the same flat-print style, the same scale, the
> same colours and line weight, the same composition. Do not restyle, do not
> recolour, do not add new motifs, do not blur or feather, and do not touch the
> outer border or corners. Introduce no white, grey, haze or halo — continue
> the existing linework crisply. Return the full square image at the same
> dimensions.

### The QA prompt (gemini-3.5-flash, advisory only)

Ask for a comparable numeric score, not pass/fail (vision models are steadier
at ranking than at absolute judgement); deterministic edge-ratio math stays
the real gate:

> The attached image is one fabric-pattern tile repeated 2×2. Judge ONLY how
> seamless the repeat is: whether the tile-join seams are visible along the
> horizontal and vertical mid-lines where the four copies meet (also watch for
> bright/white streaks, blurry smears, or a hard line at those joins). Ignore
> whether the artwork is pretty — judge only seam visibility.
> Reply as strict JSON only: {"seamless":bool,"score":0-100,"issues":[short
> strings],"worst":"top|bottom|left|right|center|none"}.

### Deploy note

AI on the deployed site needed a Worker→Container proxy (sharp + @google/genai
don't run in an isolate): assets.run_worker_first for /refine + /health, a
Container class with sleepAfter, GEMINI_API_KEY as a Worker secret injected
into the container env, and a same-origin check on /refine. See git-less
history: worker/index.ts + Dockerfile as of 2026-07-22.

## Other parked ideas
- ~~Min-cut / jagged seam for Plain repeat on photos~~ — **done 2026-07-27**, it
  is the "Plain" repeat (`seamlessCell`).
- Cut-outs under any symmetry: **partly done 2026-07-27** — cut-outs are now a
  material, so any signature folds them. But it folds the COMPOSED SHEET, so a
  motif straddling the fundamental domain gets sliced. The proper version places
  sprites inside the domain and lets the signature replicate them.
- A better word than "kaleidoscope" for the irreducible unit, pending the
  user's coinage. ("orbifold" = the piece with its edges glued up; "fundamental
  domain" = the flat cut-out. The stage strip labels it plainly: "the piece".)
- Movable piece: let the user drag the fundamental domain WITHIN the crop to
  choose which part of the photo is irreducible (today prepDomain locks it to the
  crop centre). Offered alongside the piece→tile→print strip; strip shipped, this
  control deferred.
