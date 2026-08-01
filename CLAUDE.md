# Cutting Table — seamless fabric tile maker

For the user's wife (Sanjana), a fashion designer; the user (Max) is the
mathematician. The UI must stay a **plain tool**: no math notation visible
(orbifold signatures live only in hover tooltips), no playful copy.

**ONE PATH, THREE NUMBERED STEPS.** Photo → crop → **redraw** → core → repeat →
file. There is exactly one material now: the model's redraw. Everything the app
makes is that redrawn cloth laid down by one choice of **repeat** (plain,
half-drop, brick, or one of the 16 orbifold signatures).

It was once TWO AXES — material × repeat, where material was the photograph /
cut-outs / a redraw. That was better than the three tabs before it, but it still
made the app about choosing a kind of ink before anything else, and it made the
redraw **actively confusing**: the left rail went on showing the crop box over
the ORIGINAL photograph while the result and all nineteen thumbnails came from
the redrawn cloth. Two pictures on screen, one no longer in use, nothing saying
which was which. Do not reintroduce a material axis. `design/00-direction.md` is
still the entry point for the taste behind all of it.

The two rail steps are the load-bearing part:
- **Step 1 · Your cloth** (`#clothBlock`) — a SQUARE crop over the photograph. It
  decides exactly one thing: what square goes to the model. Nothing else in the
  app reads it.
- **Step 2 · The core** (`#coreBlock`) — the core outlined over the **redrawn**
  cloth. It decides which part of that the fold is built from.

**An outline must always be drawn on the image it belongs to.** That is the whole
lesson; a crop box over a picture the result no longer comes from is the bug this
structure exists to prevent. Only one step is visible at a time. "Redraw again"
goes back to step 1 and "Back to the core" returns without spending a redraw —
neither is a one-way door.

**Step 3 (the repeat picker and the print size) is hidden until a redraw
exists.** Before that the centre says so (`#awaiting`, showing the crop itself)
rather than repeating the photograph and letting her think that is the result.

Consequences that are easy to undo by accident:
- `clothCanvas(W,H)` is the only way a repeat gets pixels and
  `arrangeTile(key,cellW)` is the only way a tile gets made — including the 19
  chip thumbnails, which run the real pipeline so the preview cannot drift from
  the result.
- **Nothing is generated with symmetry in the prompt.** The model draws flat
  clean art; rhythm is the repeat's job. `buildPrompt` still accepts a layout,
  unused, so it is one line to restore.
- **The model knows nothing about tiling.** It draws a flat square of cloth and
  stops; seamlessness is imposed here. Every redraw is kept in TWO versions —
  `raw` (what the model drew) and `cut` (`makeSeamless`, a min-cut so it wraps
  under translation) — and `clothFor(key)` picks between them **by tier**:
  - `mirror` tier (`*2222 *442 *333 *632`): the fold is continuous by
    construction and `prepDomain` conditions nothing, so a wrapping source buys
    nothing and the min-cut was pure cost — its stitch, folded and repeated.
    These get `raw`.
  - `ramp` tier and the lattice repeats: conditioning has to ramp identified
    edges into agreement, and a cell that already wraps starts far closer, so a
    smaller correction is spread. These get `cut`.
  Do not simplify this to fold-vs-lattice — that was tried, and it made the ramp
  tier worse by handing it art whose opposite edges disagree completely.
- The min-cut BLENDS across a narrow band around the seam rather than switching
  sources at one pixel; the band is clamped strictly inside the overlap so column
  0 stays purely the wrapped copy and column w−1 purely the original, which is
  what makes the wrap exact. A hard switch is fine on the synthetic textures
  quilting was invented for, but on the model's art it is a visible stitch.
- **The min-cut must never run on a photograph**: on draped cloth there is no
  low-difference path, so it cuts through shadow and leaves repeating vertical
  smears. That is the single strongest argument for the redraw being the only
  path.
- `o` (p1) is deliberately absent from the picker: "Plain" supersedes it.
- The save buttons ALWAYS download. Do not reintroduce `navigator.share` — desktop
  Safari and Chrome advertise `canShare` for files, so it turned the everyday
  case into a share sheet with no download in it.
- Thumbnail caching records its key ONLY after something was actually painted
  (`drawThumbs` returns whether it drew). Banking the key unconditionally left
  all 19 chips blank on the first redraw, because the forced redraw fires while
  the repeat pane is still hidden. `npm run test:ui` now fails on a blank chip.
- **The print size is fitted to the redraw when the first one lands**, and left
  alone once she has set it herself (`sizeTouched`). The model returns 1024px and
  the min-cut takes its overlap out of that, so ~7cm at 300dpi is the honest
  ceiling — the old 20cm default could never be met and the app warned every time
  it was opened. `maxCrispCm` is the one source of truth for the warning, the
  "Fit to detail" button and `quality.maxCrispCm`. Note that a half-drop tile is
  two cells across (`cellsAcross`) and so may be twice as wide.
- Magnification is the SAME for every repeat — `exportPx / (srcPx × cellsAcross)`.
  A fold's domain is smaller but it is shown across proportionally fewer output
  pixels, so folds are NOT softer than plain; do not "fix" that non-problem.
- `clothCanvas` TILES the square redraw into a non-square cell rather than
  stretching it. The six hexagonal signatures want a cell √3 taller than it is
  wide, and stretching made every motif 1.73× taller — a distortion of the
  artwork, not just a resampling. Tiling has to use `genTile` even where the tier
  rule prefers raw, because only that one wraps.
- **Copy settings** (`currentSettings`) dumps every value behind the current
  image as JSON, so a saved PNG can be matched to what made it. `quality
  .undersample` is the number to read first when a print comes back soft.

Setup chrome gets out of the way once it has done its job: the drop box
(`#imgBlock`) hides the moment a photo loads and hands its block to step 1, with
"Change photo" in the step-1 header and a window-level drop handler (guarded by
`defaultPrevented`) taking over. Both rail canvases are focusable and take
arrow-key nudges — dragging cannot land a repeat exactly.

The desktop UI is a persistent three-part workspace: the current step on the
left, the live repeated result in the centre, the repeat picker on the right. Do
not return to one long scrolling rail.

## Layout — every file exists exactly once, read only what you need
- `index.html` — markup only; loads the three files below as classic scripts
  (so double-clicking index.html works offline).
- `orbifold.js` — the pattern engine: all 17 wallpaper groups as orbifold
  signatures; per-pixel fold into the fundamental domain + exact edge
  conditioning. Pure functions on RGBA arrays, no DOM. Heavy math comments are
  load-bearing derivations — keep them.
- `app.js` — UI, built on the one path above. `clothCanvas` → `arrangeTile` →
  master tile → hero/export; `twoUp` builds half-drop/brick as two cells so they
  still bake down to ONE file for the printer. `makeSeamless`/`organic` is the
  min-cut, and it runs in exactly one place: on the model's output as it
  arrives.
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
- `npm run test:a11y` — measures every visible string in both rail steps at two
  window heights (size + contrast against what is actually behind it) and exits
  non-zero on any failure, then writes `see-normal/blurred/lowcontrast.png` via
  Chrome's vision-deficiency emulation. LOOK at the blurred one after any type
  or colour change — it is the fastest way to find what has quietly become
  unreadable.
- `npm run test:ui` — drives the real app in Playwright along the whole path with
  `/generate` stubbed so no key is spent: step 3 gated before a redraw, every
  repeat checked for wrap, **that step 2's canvas shows the redraw and not the
  photograph**, that dragging the core changes the tile and leaves it seamless,
  both step buttons, the settings dump, and the export download. It also fails on
  overlapping controls and panels clipped at 1280×780 — run it after any
  index.html/style.css change, since the rail and the control pane are
  fixed-height columns and new rows silently fall off the bottom.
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
- Both rail steps are flex columns whose canvas takes the leftover height, so a
  direct-child button must be `flex:none` or it eats the picture. The repeat
  picker keeps the full right-hand column in every case.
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
