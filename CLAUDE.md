# Cutting Table — seamless fabric tile maker

For the user's wife (Sanjana), a fashion designer; the user (Max) is the
mathematician. The UI must stay a **plain tool**: no math notation visible
(orbifold signatures live only in hover tooltips), no playful copy. Workflow: drop
photo → drag crop → **Generate a clean seamless print (AI)** OR pick a repeat by
thumbnail → Save PNG/JPEG at cm + DPI → print.

Primary path is now AI generation: the model redraws the fabric flat/clean/faithful
(no drape, shadow, or garment), then a client-side min-cut makes the tile exactly
seamless — so nothing photographic is ever forced to tile (that corrupts). The 17
orbifold symmetry groups remain as a secondary "controller". See the design brief
and proofs in `design/` (00-direction.md is the entry point).

Setup chrome gets out of the way once it has done its job: the drop box
(`#imgBlock`) hides the moment a photo loads and hands its whole block to the
crop, with "Change photo" in the crop header and a window-level drop handler
(guarded by `defaultPrevented`) taking over. The crop canvas is focusable and
takes arrow-key nudges — dragging cannot land a repeat on a motif exactly.

The desktop UI is a persistent three-part workspace: source/crop on the left,
the live repeated result in the centre, and one contextual method panel on the
right. The source must remain visible and draggable beside the result so
procedural modes update in place; do not turn crop into a separate setup step or
return to one long scrolling control rail.

## Layout — every file exists exactly once, read only what you need
- `index.html` — markup only; loads the three files below as classic scripts
  (so double-clicking index.html works offline).
- `orbifold.js` — the pattern engine: all 17 wallpaper groups as orbifold
  signatures; per-pixel fold into the fundamental domain + exact edge
  conditioning. Pure functions on RGBA arrays, no DOM. Heavy math comments are
  load-bearing derivations — keep them.
- `app.js` — UI: crop box + domain overlay, signature picker/thumbnails, AI
  generate (Layout chips + amount dial → POST /generate → client min-cut →
  seamless tile → results strip to pick from), preview, export.
  Two things there are deliberate: each Generate layout previews INSTANTLY
  through a stand-in orbifold signature (`LAYOUT_SIG`: allover→o, damask→**,
  hexagon→632, triangle→333) so the rhythm can be judged before a 30–60s
  generation — it is a stand-in, not a prediction of the model's output; and
  Motifs (formerly Scatter) places every instance on a chosen lattice
  (`latticeCells`: straight / half-drop / brick / diamond / stripe), hands
  motifs out in order, and offers ONE `loose` dial from an exact set to a
  tossed one. Nothing is randomly thrown; Shuffle only re-rolls what `loose`
  made variable and is disabled at 0.
- `style.css`
- `generate.mjs` — shared, runtime-agnostic (fetch + FormData + File): calls
  **OpenAI gpt-image-2** via `/v1/images/edits` (multipart, `image[]` as File) to
  redraw the fabric as a clean flat faithful print. `buildPrompt(layout,strength)`
  EVOKES symmetry in words (all-over/damask/hexagon→rosette/triangle) — never
  pixel-forced — with a strength lead + a forbid-visible-geometry guard. gpt-image-2
  rejects `input_fidelity`. Prompt pattern learned from `~/Desktop/repos/fit-studio/worker/openai.ts`.
- `server.mjs` — local dev server: serves the app + POST /generate (reads
  OPENAI_API_KEY from `.env`). App is otherwise client-side; file:// still works
  offline (only AI generation needs a server).
- `worker.mjs` — Cloudflare Worker: serves ASSETS + POST /generate (uses the
  OPENAI_API_KEY secret).
- `wrangler.jsonc` — Worker + static-assets deploy to Cloudflare.
- `ui-smoke.mjs` — Playwright UI smoke test (see `npm run test:ui`). Chrome
  automation for this project goes through Playwright, not the browser
  extension.
- `a11y-audit.mjs` — legibility guard (see `npm run test:a11y`).
- `design/` — design brief + prototypes + proof renders (00-direction.md first).
- `TODO.md` — parked ideas + code snippets preserved from the removed AI layer.
- `public/` — GENERATED (`npm run build:site` copies the four site files).
  Never read or edit anything in it.

## Commands
- `npm test` — engine invariants, no network. Run after any orbifold.js change.
  Tests import orbifold.js through `test_images/engine.mjs`.
- `npm run test:a11y` — measures every visible string in all three panels at two
  window heights (size + contrast against what is actually behind it) and exits
  non-zero on any failure, then writes `see-normal/blurred/lowcontrast.png` via
  Chrome's vision-deficiency emulation. LOOK at the blurred one after any type
  or colour change — it is the fastest way to find what has quietly become
  unreadable.
- `npm run test:ui` — drives the real app in Playwright (starts its own server
  if none is up): layout previews, motif sets and their seams, export, and the
  AI path with `/generate` stubbed so no key is spent. It also fails on
  overlapping controls and panels clipped at 1280×780 — run it after any
  index.html/style.css change, since the control pane is a fixed-height column
  and new rows silently fall off the bottom.
- `node server.mjs` → http://localhost:8787 (AI generate reads `.env`)
- `npm run deploy` — build:site + wrangler deploy (user runs this themselves).
  First-time only: `wrangler secret put OPENAI_API_KEY` so /generate works in prod.

## Legibility (non-negotiable)
Sanjana reads this at a cutting table, not a monitor. **No text below 12px, and
every string at WCAG AA (4.5:1) against what is actually behind it** — the old
9.5–11px letterspaced uppercase mono at 2.25:1 disappeared entirely under
blurred-vision emulation. Words are set in the sans, sentence case; mono is for
NUMBERS only. Selected state must survive blur (filled indigo caption bar, not a
1px ring), and hit targets must be real (the slider track was once 3px tall).
When a panel no longer fits, spacing gives — never type size.

## Invariants
- Every exported tile must wrap seamlessly under translation; the test suite
  gates this (absolute wrap-vs-interior jump checks, exact symmetry checks).
- Hex-lattice signatures (aspect √3) produce non-square tiles; all preview and
  export code handles W×H masters.
- Fundamental domains sample from the CENTRE of the crop box (people frame the
  subject in the middle); the crop overlay must always match prepDomain.
- The thumbnails are the interface — she picks a repeat by eye, not by name, so
  the pickers FILL their panel: the grid takes the leftover height and each
  chip's canvas is absolutely positioned over the whole cell, with the caption
  as an opaque bar ON the image (a caption *under* the image made a chip whose
  name wrapped to two lines shorter than its neighbours). Never go back to
  fixed chip heights, and never solve a cramped panel with a scrollbar — take
  the space from the centre column instead, whose hero canvas is height-limited
  and has width to spare. `npm run test:ui` fails if a panel needs scrolling or
  a thumbnail drops below a legible area.
- A chip thumbnail shows the pattern TILED across the chip at the chip's own
  aspect (`thumbInto`, `THUMB_ACROSS`), never one tile cover-fitted. The cells
  are ~2.4:1 and the tiles are square-or-taller, so cover-fitting cropped away
  the joins — the only thing that distinguishes many of the 17 from each other.
  The canvas is sized from `getBoundingClientRect` × dpr, so thumbnails are
  stale when the *view or window* changes, not just the crop: that is why
  `thumbKeyNow()` includes both and `setControlView` forces `ensureThumbs(true)`.

## Access
The deployed Worker is guarded by Cloudflare Access (one-time PIN to an
allow-listed email), set on the Worker's **Domains** tab by switching the Worker
URL from **Public** to **Restricted**. Nothing in this repo implements it: the
app calls `fetch('/generate')` on the same origin, so the Access cookie is
carried automatically and no code change is needed.

The point is `/generate`, which spends the Gemini key. An unprotected URL is an
open door to that key for anyone who finds it — including the **Preview** URL
(`*-<name>.macembalest.workers.dev`), which runs the same Worker and must be set
to Restricted separately.

**Renaming the Worker changes its hostname**, and an Access application is bound
to a hostname. Change `name` in `wrangler.jsonc` and redeploy *before* setting
up Access, or the application will point at a URL that no longer exists and has
to be redone.
