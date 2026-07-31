# Cutting Table — seamless fabric tile maker

For the user's wife (Sanjana), a fashion designer; the user (Max) is the
mathematician. The UI must stay a **plain tool**: no math notation visible
(orbifold signatures live only in hover tooltips), no playful copy. Workflow: drop
photo → drag crop → choose what it is **made from** → pick a **repeat** by
thumbnail → Save PNG/JPEG at cm + DPI → print.

**The app is TWO AXES, not three modes.** Everything it makes is one choice of
**material** (what the ink is: the photograph / cut-outs / a model redraw) and one
choice of **repeat** (how it is laid down: plain, half-drop, brick, or one of the
16 orbifold signatures). They were once welded into three tabs — Generate,
Symmetry, Motifs — which made ten of fifteen combinations unreachable, including
half-drop of a photograph, the commonest repeat in textiles. Read
`design/04-one-toolkit.md` before changing this; `00-direction.md` is still the
entry point for the taste behind it.

Consequences that are easy to undo by accident:
- Every repeat must work on every material. `materialCanvas(W,H)` is the only way
  a repeat gets pixels, and `arrangeTile(key,cellW)` is the only way a tile gets
  made — including the 19 chip thumbnails, which run the real pipeline so the
  preview cannot drift from the result.
- **Nothing is generated with symmetry in the prompt any more.** The model draws
  flat clean art; rhythm is the repeat axis's job. That is what removed the old
  "the result will not look like this" disclaimer — the preview is now true.
  `buildPrompt` still accepts a layout, unused, so it is one line to restore.
- `o` (p1) is deliberately absent from the picker: min-cut "Plain" supersedes it
  in every case (see the comment in `buildSigGrid`).

Setup chrome gets out of the way once it has done its job: the drop box
(`#imgBlock`) hides the moment a photo loads and hands its whole block to the
crop, with "Change photo" in the crop header and a window-level drop handler
(guarded by `defaultPrevented`) taking over. The crop canvas is focusable and
takes arrow-key nudges — dragging cannot land a repeat on a motif exactly.

The desktop UI is a persistent three-part workspace: source/crop **and material**
on the left, the live repeated result in the centre, the repeat picker on the
right. The source must remain visible and draggable beside the result so the
result updates in place; do not turn crop into a separate setup step, do not put
the two axes into tabs again, and do not return to one long scrolling rail.

## Layout — every file exists exactly once, read only what you need
- `index.html` — markup only; loads the three files below as classic scripts
  (so double-clicking index.html works offline).
- `orbifold.js` — the pattern engine: all 17 wallpaper groups as orbifold
  signatures; per-pixel fold into the fundamental domain + exact edge
  conditioning. Pure functions on RGBA arrays, no DOM. Heavy math comments are
  load-bearing derivations — keep them.
- `app.js` — UI, built on the two axes above. `materialCanvas` → `arrangeTile`
  → master tile → hero/export; `seamlessCell` is where the min-cut earns its
  keep (folding makes its own seamlessness, a lattice repeat does not), and
  `twoUp` builds half-drop/brick as two cells so they still bake down to ONE
  file for the printer.
  Cut-outs are a MATERIAL, not a mode: `latticeCells` (straight / half-drop /
  brick / diamond / stripe) decides how sprites sit inside the cell, hands
  motifs out in order, and offers ONE `loose` dial from an exact set to a tossed
  one. Nothing is randomly thrown; Shuffle only re-rolls what `loose` made
  variable and is disabled at 0. The composed sheet wraps toroidally at any
  W×H, which is exactly what lets the repeat axis then fold it.
- `style.css`
- `generate.mjs` — shared, runtime-agnostic (fetch + FormData + File): calls
  **OpenAI gpt-image-2** via `/v1/images/edits` (multipart, `image[]` as File) to
  redraw the fabric as a clean flat faithful print. The app always sends
  `layout:'allover'` now — symmetry belongs to the repeat axis, not the prompt.
  `buildPrompt(layout,strength)` keeps its layout clauses unused, on purpose.
  `quality:'low'` is the measured default — same output as medium on this task
  and ~3x faster (62s → 18-26s); the benchmark table and reasoning live in the
  header comment there, the render in `design/proof5/models.png`. `strength` is
  live again as a faithful↔tidier lever (it was dead once layout stopped being
  used). gpt-image-2 rejects `input_fidelity`. Prompt pattern learned from
  `~/Desktop/repos/fit-studio/worker/openai.ts`.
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
- `npm run test:a11y` — measures every visible string in all three material panels at two
  window heights (size + contrast against what is actually behind it) and exits
  non-zero on any failure, then writes `see-normal/blurred/lowcontrast.png` via
  Chrome's vision-deficiency emulation. LOOK at the blurred one after any type
  or colour change — it is the fastest way to find what has quietly become
  unreadable.
- `npm run test:ui` — drives the real app in Playwright (starts its own server
  if none is up): every material × repeat combination checked for wrap, motif
  sets and their seams, export, and the redraw path with `/generate` stubbed so
  no key is spent. It also fails on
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
- **The core** is this project's word for the irreducible unit (the fundamental
  domain). Engine comments may say "fundamental domain" — correct there —
  but everything user-facing says core.
- The core sits at the CENTRE of the crop box by default (people frame the
  subject in the middle), and `prepDomain(…, anchor)` moves it: `{u,v}` is its
  position as a fraction of the SLACK in each axis, so the same anchor means the
  same thing for every signature and survives switching between them. Dragging
  inside the core's outline moves the core, anywhere else moves the crop, and the
  arrow keys nudge whichever was last taken hold of. **The crop overlay must
  always match prepDomain** — `coreSlack` × `core.{u,v}` in `drawDomainOverlay`
  reproduces `coreOrigin`, and `drawCutoutsInCore` mirrors it a third time; all
  three have to move together.
- Cut-outs are the one material whose parts are DISCRETE, so a fold can slice one
  in half. Under a signature `drawCutoutsInCore` lays the sprites strictly INSIDE
  the core and lets the symmetry replicate them whole; lattice repeats have no
  core and keep the toroidal sheet. Do not go back to folding the composed sheet.
  `materialCanvas(W,H,forKey)` takes the repeat it is destined for because the
  19 chip thumbnails each ask for a DIFFERENT one.
- Cut-outs must be MOTIFS, not the garment. `extractMotifs` rejects components
  that are too small to print, larger than a third of the crop, or spanning >85%
  of it — a photo of a dress on a pale background otherwise keys out as one blob
  and the "print" becomes repeated dress silhouettes. When nothing survives, say
  so in the centre rather than showing a bare ground.
- Every cut-out shares ONE scale factor (`maxDim` in `drawCutouts`). Scaling each
  shape to fill its own cell normalised them all to one size, so the smallest was
  upscaled hardest — that was the "cheap, low-res" look — and the print lost the
  size relationships the cloth has. `npm run test:ui` fails a blank tile now, so
  over-aggressive rejection cannot pass silently.
- The source rail widens (taking from the CENTRE, whose hero is height-limited)
  whenever a material brings settings with it — `.bench:has(#cutoutSettings…)`.
  Without it the crop was squeezed to an unusable strip at 1280×780 and the set
  captions clipped. The repeat picker keeps the full right-hand column in every
  case; that is the point of putting material on the left.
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
