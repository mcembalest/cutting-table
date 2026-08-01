# Direction — what the app is becoming

_A working design brief, written from the designer's (wife's) reactions. Read this
first, then `01`, `02`, `03`. There is a live prototype at `design/prototype.html`
— open it and drop a fabric photo to feel the difference for yourself._

## Her feedback, in her words

> "Less kaleidoscope." · "Can we introduce more asymmetry?" · "Like the original
> pattern." · "Less repeat?" · "Generate random **clean lines** like this…"
> "In the image it all just looked like random squiggles" *(said positively)* ·
> "This is too kaleidoscope and too much sensory overload." · "I wonder if we can
> step out of the kaleidoscope transformation a bit … introduce randomness and
> asymmetry more, and still have the repeating blocks connect."

Read together, this is **one** taste, not four requests:

> She is allergic to **visible artificiality** — exact periodicity, perfect
> mirrors, hard tile edges, mandala overload. She wants the print to read like
> the **continuous, organic line-work of the original cloth**, made to tile
> without ever *looking* tiled.

See `proof/her-plain-repeat.png` and `proof/her-mirror-repeat.png` — the two she
rejected. In both, the eye instantly catches the grid rhythm.

## The reframe

The 17 symmetry groups are **excellent controllers** — they set rhythm, density,
direction. We keep them all, as-is. But they are *order-imposers*: every one
stamps mirror/rotation structure onto organic cloth. That's the "kaleidoscope"
she's cooling on.

**So the symmetry group is the _skeleton_. The app's missing job is the _flesh_:
flatten the source, deviate from the skeleton, hide the seams — so the result
reads hand-designed, not machine-stamped.**

```
   TODAY                          WHERE WE'RE GOING
   symmetry group = the product   symmetry group = one controller among several
   exact repeat, hard seam        organic seamless tile, invisible seam
   photo-of-a-garment tiles       lighting flattened → clean print tiles
   the grid is obvious            larger, varied tile → the eye doesn't find it
```

## THE PARAMOUNT CONSTRAINT (drives every decision below)

**What actually prints is ONE TILE, at maximum resolution.** (Sometimes she also
wants the repeated sheet, but the tile is the deliverable.)

Consequence that reshapes the whole design:

- "Less repeat" can **never** mean "arrange the grid cleverly" — the printer only
  ever receives the single tile and steps-and-repeats it themselves.
- "Less repeat" therefore means: **make the one tile bigger and more internally
  varied**, so the eye travels farther before it meets the period.
- Every technique — organic seam, deviation, scatter — must bake down into
  **one seamless, max-resolution tile**. That is the non-negotiable output.

```
  ┌──────────── ONE TILE (what prints) ────────────┐
  │  bigger + internally varied  ⇒  "less repeat"   │
  │  seamless on all four edges   ⇒  "still connects"│
  │  no imposed mirrors           ⇒  "less kaleidoscope"
  └─────────────────────────────────────────────────┘
              │ printer steps-and-repeats │
              ▼
         the bolt of fabric
```

## The three pillars (each its own blueprint)

1. **Organic seamless tile** — `01-organic-repeat.md`. Flatten the drape lighting,
   then make the crop tile via a min-cut seam instead of symmetry. Already
   prototyped: `proof/organic.png` vs `proof/kaleidoscope.png`.
2. **Less-repeat: bigger + deviated tile** — `02-less-repeat.md`. Grow the tile and
   let content vary across it (the "hand" / looseness control), all inside one
   seamless unit.
3. **Scatter, reimagined** — `03-scatter-v2.md`. The fully non-directional route:
   lift the real motifs off the drape, toss them off-grid, on a ground from her
   own cloth.

AI editing ("nano banana") slots in later as "edit the piece before it unfolds"
— see the roadmap at the end of `03`. We nail the non-AI patterns first.

---

**2026-07-27 — read `04-one-toolkit.md` next.** The three pillars above shipped as
three *tabs* (Generate / Symmetry / Motifs), which is a drift from "one controller
among several": each tab welds one material to one arrangement, and ten of the
fifteen combinations became unreachable. `04` interrogates the split and proposes
the two-axis model, with a proof render at `proof5/matrix.png`.
