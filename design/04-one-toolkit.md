# 04 — One toolkit: material × arrangement

_2026-07-27. Written in answer to: "interrogate generate vs symmetry vs scatter,
I don't like the strategy of separating them, I want a more unified toolkit."_

**Proof render: `proof5/matrix.png`** (rebuild with `node design/matrix.mjs`).
Every cell in it is a real tile from the real engine, repeated 2×2.

---

## 1. What the three tabs actually are

Decompose each one and the same three stages fall out of all of them:

| tab | material — what the ink is | arrangement — how it repeats | seam |
|---|---|---|---|
| **Symmetry** | the photo crop | one of the 17 signatures | none needed: folding is seamless by construction |
| **Motifs** | shapes cut off the ground | one of 5 lattice sets | none needed: the lattice wraps toroidally |
| **Generate** | an AI redraw of the cloth | *whatever the model happened to draw* — symmetry is only **evoked in the prompt** | min-cut |

So they are not three tools. They are **three diagonal entries of a matrix whose
two axes are both already implemented.** The tabs don't separate concerns; they
weld one choice of material to one choice of arrangement and hide the other
combinations.

This is also a drift from our own brief. `00-direction.md` already says the
symmetry group is "**one controller among several**", and lists the three pillars
as capabilities, not as modes. The tab bar quietly turned three capabilities into
three drawers.

## 2. The matrix, rendered

3 materials × 5 arrangements. **Five of fifteen cells are reachable today.**

```
                  plain      half-drop   book match  quarter-turn  hex rosette
  photograph        ·            ·        Symmetry    Symmetry     Symmetry
  cut-outs        Motifs   Motifs(sprite)     ·           ·            ·
  clean redraw   Generate       ·             ·           ·            ·
```

The ten gaps are not exotic. Three of them are already written down as separate
wishes in `TODO.md`, and they turn out to be the same wish:

- "Scatter under any symmetry" = **cut-outs × the symmetry columns**
- "Min-cut for Plain repeat on photos" = **photograph × plain**
- and the one nobody filed: **half-drop of the cloth itself.** Half-drop is the
  commonest repeat in textiles and the app cannot do it to a photograph at all —
  it exists only as a way of placing sprites.

## 3. The sharp one: the preview stops being a lie

Generate's layout chips preview through a *stand-in* signature (`LAYOUT_SIG`)
because generation owns its own arrangement — the model draws the rhythm freehand
and we have no way to show what it will do. Last week that forced a disclaimer
into the UI: _"the result will not look like this."_

Separate the axes and the disclaimer is not needed, because it stops being true:

```
  today:     crop → [model draws art AND rhythm]        → min-cut → tile
  proposed:  crop → [model draws flat art] → [fold it]  →           tile
                                              ↑
                              the same engine that drew the preview
```

Generation becomes a *treatment of the source*, not a mode. The preview becomes
the answer. And folding is at its best on exactly this material: flat, evenly-lit,
clean art has no drape or lighting discontinuity for a mirror line to expose —
compare row 3 with row 1 in the render.

Nothing is lost: "plain, seam healed" stays on the arrangement axis, and
**clean redraw × plain-healed is exactly today's Generate.**

## 4. The proposed shape

The workspace already separates source from method — the crop lives in the left
rail, outside the tabs. Push that one step further:

```
  ┌── LEFT: what the ink is ──┐  ┌── CENTRE ──┐  ┌── RIGHT: how it repeats ──┐
  │  photo → crop             │  │            │  │  plain (seam healed)      │
  │                           │  │  the live  │  │  half-drop / brick        │
  │  material:                │  │  result    │  │  the 17 signatures        │
  │   ( ) the photograph      │  │            │  │  [ set dials, if cut-outs]│
  │   ( ) cut-outs            │  │            │  └───────────────────────────┘
  │   ( ) a clean redraw  [Generate]          │  ┌── print size + save ──────┐
  └───────────────────────────┘  └────────────┘  └───────────────────────────┘
```

The tab bar disappears. Material belongs on the left because it is *about the
source*; the left rail already has the vertical slack for three chips. The
arrangement picker keeps the full right-hand column, so the thumbnails do not
shrink — see the picker invariant in `CLAUDE.md`.

This also fixes a cost/UX mismatch. Material is slow and committed (a redraw is
30–60s and spends the key); arrangement is instant and exploratory. Today they
are peers in one tab bar, which is why Generate feels like a different app.

## 5. Where it does NOT decompose cleanly — the honest part

1. **Sheets vs sprites.** Photograph and redraw are *sheets*; cut-outs are a *set
   of sprites*. Lattice sets need sprites; folds need a sheet. Resolvable by
   composing cut-outs to a sheet first (that is exactly what the render does),
   but it means the arrangement panel is not fully uniform: the set dials
   (across / size / turn / loose) only apply when the material is cut-outs.
2. **Cut-outs get sliced by mirror lines.** Row 2, book-match column: motifs that
   straddle the fundamental domain boundary are cut in half. The right fix is to
   place sprites *inside the domain* and let the signature replicate them, which
   is more work than folding the composed sheet.
3. **Aspect coupling.** Hex signatures need a √3-tall cell; the generator needs a
   square. Under the split, the redraw produces a flat *sheet* and the arrangement
   samples whatever cell shape it needs from it. Fine for synthetic art — but it
   means the redraw must be generated larger than one cell.
4. **Panel budget.** Three material chips on the left is ~110px of a column that
   currently has letterbox slack, so this looks affordable — but it must be
   measured at 1280×780 before committing (`npm run test:ui`).

## 6. Found while rendering: the quarter-turn cross-fade

The `442` column shows a plaid ghost in **all three** materials — horizontal and
vertical bands from the ramp-tier edge conditioning. On photographic texture it
hides in the noise; on flat cut-out ground it is unmistakable (row 2, cyan
banding). This matters more, not less, if we start folding clean AI art. Not part
of the unification work, but it is a real defect and this is where it was found.

## 7. What this does not settle

Whether the 17 signatures should also be renamed/regrouped for a designer, which
is a separate open question. And the ordering of the work: the cheapest first
step is **photograph × plain-healed** and **half-drop**, which need no new UI
concepts and no model calls.

---

## 8. Shipped, 2026-07-27

The two axes are live. The tab bar is gone: material sits under the crop in the
source rail, the repeat picker owns the right-hand column.

- **Repeat** = plain (min-cut) / half-drop / brick / 16 signatures. `o` (p1) was
  dropped — min-cut Plain supersedes it in every case.
- **Material** = the photograph / cut-outs / a redraw. Cut-out sets and dials
  moved here, where they belong: they decide how sprites sit *inside* the cell.
- `arrangeTile()` builds every tile, including all 19 chip thumbnails, so a
  preview cannot drift from the result. The generation prompt no longer evokes
  symmetry, and the "the result will not look like this" disclaimer is gone.
- `npm run test:ui` now checks **every material × repeat pair wraps** (12 pairs
  plus three on the stubbed redraw), not just the diagonal.

Still open from §5: cut-outs are folded as a composed *sheet*, so a motif
straddling the fundamental domain is sliced. And the redraw path has only been
verified against a stubbed response — it has not yet been run against real
gpt-image-2 output.

## 9. Model benchmark + cut-out quality, 2026-07-27

**`design/proof5/models.png`** — same crop, same prompt, timed, n=2–3.

| model | quality | fidelity | time | image tokens |
|---|---|---|---|---|
| gpt-image-2 | medium | — | 62.3–62.4s | 2912 |
| **gpt-image-2** | **low** | — | **18.0–25.7s** | **1352** |
| gpt-image-1.5 | medium | high | 19.9–20.4s | 5793 |
| gpt-image-1.5 | low | high | 17.7s | 4931 |
| gpt-image-1.5 | medium | — | 15.8s | 1648 |
| gpt-image-1-mini | — | high | rejects `input_fidelity` | — |

`gpt-image-2` at **low** is indistinguishable from medium here across three
samples, ~3× faster and less than half the tokens. Medium's 62s repeated to
within 0.1s, so it is the model's character, not load. Now the default.

`gpt-image-1.5` (+`input_fidelity:high`, which gpt-image-2 rejects — the fit-studio
finding) is equally fast and gives a **flatter, cleaner sheet**, but reinterprets:
the source's large torn silhouettes came back as small generic cherry blossom.
Wrong as a default for a tool that promises "it clearly reads as the same fabric",
but it is the obvious basis for an explicit "redraw it cleaner" option later.

Also fixed here: the `amount` dial had been dead since the unification (the
all-over branch of `buildPrompt` never read `strength`). It is now a
faithful ↔ tidier lever.

### Cut-outs printed cheap for three separate reasons

1. **They were often not motifs at all.** A garment photo keys out as one blob —
   the dress — so the "print" was repeated dress silhouettes. Components larger
   than a third of the crop, or spanning >85% of it, are now rejected.
2. **Every shape was scaled to fill its own cell**, normalising them all to one
   size, which upscaled the smallest hardest and threw away the size
   relationships of the real cloth. All shapes now share one scale factor.
3. **The alpha edge was a wide colour-distance ramp**, so each shape wore a
   translucent skirt of its ORIGINAL ground — a halo once composited onto a new
   one. The ramp is narrower and edge pixels are now colour-decontaminated
   (`C = (C − (1−a)·ground) / a`).
