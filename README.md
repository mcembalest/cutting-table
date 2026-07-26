# Cutting Table — seamless fabric tile maker

Turn a photo/scan of artwork into a **seamless, tileable pattern** ready for
fabric printing. Fully client-side: drop a photo, crop, pick a repeat, export a
PNG/JPEG at cm + DPI, upload to your print service. Nothing is uploaded anywhere.

Open `index.html` directly (keep it next to `style.css`, `orbifold.js`,
`app.js`), or `node server.mjs` → http://localhost:8787.

## The repeat system

Built on **orbifold signatures** (Conway–Burgiel–Goodman-Strauss, *The Magic
Theorem*): the crop is one translational cell, a signature says how the
fundamental domain unfolds to fill it, and every plane symmetry type is one of
the 17 signatures — all of them in the picker, each with a live thumbnail. The
engine is `orbifold.js` (pure math, one copy, fully tested offline; the UI shows
only plain names — the notation lives in hover tooltips).

- Mirror-bounded signatures (`*2222` pmm, `*442` p4m, `*333` p3m1, `*632` p6m)
  are **seamless by construction** — the domain is walled by mirror lines.
  Hexagonal ones produce a 1 : √3 tile (the export line shows both dimensions).
- The rectangular-lattice signatures (`o` p1, `××` pg, `**` pm, `*×` cm,
  `2222` p2, `22*` pmg, `22×` pgg, `2*22` cmm, `442` p4, `4*2` p4g) get their
  glide/rotation/translation-identified domain edges matched exactly by smooth
  full-width Coons ramps.
- The hexagonal rotation signatures (`333` p3, `3*3` p31m, `632` p6) fold via a
  parity-tracked reflection walk; their oblique identified edges are conditioned
  with Wachspress edge-weighted ramps. These give the most organic look —
  swirling 3- and 6-fold rosettes without mirror symmetry.

**Scatter** — lifts each motif off the background (colour keying + connected
components), then tosses them across a fresh ground in a tossed or half-drop
layout, drawn wrap-around so the repeat is seamless by construction.

## Generate (AI)

The primary path. Instead of tiling a photograph (which corrupts it), the app
asks an image model to **redraw the fabric as a clean, flat, faithful print** —
no drape, shadow, collar, or blur — then makes that clean art exactly seamless
with a client-side min-cut. Faithful to the original, crisp at any size.

- `generate.mjs` — shared call to OpenAI **gpt-image-2** (`/v1/images/edits`).
- `server.mjs` proxies `POST /generate` locally (key from `.env`); `worker.mjs`
  does the same on Cloudflare (key from the `OPENAI_API_KEY` secret).
- The 17 orbifold symmetry groups remain as a secondary procedural option.

Design brief, prototypes, and before/after proofs live in `design/`
(start with `design/00-direction.md`).

## Dev

```bash
npm install
npm test          # engine invariants: folds, symmetries, seamlessness — no network
node server.mjs   # http://localhost:8787 (AI generate reads .env)
npm run deploy    # build:site + wrangler deploy (Worker + static assets)
```

First-time prod setup so `/generate` works on the deployed site:
`wrangler secret put OPENAI_API_KEY`.
