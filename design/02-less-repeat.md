# Pillar 2 — "Less repeat": bigger + deviated tile

**Goal:** answer "Less repeat?" and "introduce randomness … and still connect."
Because **only the one tile prints**, the sole way to reduce apparent repetition
is to make that single seamless tile **larger and internally varied**.

The organic tile (Pillar 1) already removes symmetry. But one tile still repeats
at its own period. Two levers push the period out and break the regularity —
both baked into ONE seamless unit.

## Lever 1 — Tile size (period)

A simple control: how many "cells" of source compose the printed tile.

```
  1× cell            2×2 cells               3×3 cells
  ┌────┐             ┌────┬────┐             ┌────┬────┬────┐
  │ A  │             │ A  │ B  │             │ A │ B │ C │
  └────┘             ├────┼────┤             ├───┼───┼───┤
  period = small     │ C  │ D  │             │ D │ E │ F │  period = large
  repeats often      └────┴────┘             ├───┼───┼───┤
                     each cell a DIFFERENT   │ G │ H │ I │
                     draw from her photo     └───┴───┴───┘
```

Each sub-cell samples a *different* patch of her fabric, min-cut stitched to its
neighbours (same machinery as Pillar 1, applied on an internal grid) and the
whole big tile still wraps. Bigger tile → the eye wanders much farther before it
recognises the repeat. Trade-off: max-res export gets heavier (fine — see the
resolution note below).

## Lever 2 — The "hand" / looseness slider (conscious deviation)

Your phrase: *deviate from the base structure of a symmetry group.* Keep the group
as the skeleton, then perturb each repeated instance so none is identical.

```
  hand = 0 (exact group)        hand = high (deviated)
  ◆ ◆ ◆ ◆                       ◆  ◇   ◆                 · position jitter
  ◆ ◆ ◆ ◆    ───────────▶        ◆   ◇  ◆      per        · micro-rotation
  ◆ ◆ ◆ ◆                       ◇  ◆    ◆      instance:  · occasional flip
  ◆ ◆ ◆ ◆                        ◆  ◆  ◇                  · tonal shimmer
  the machine-stamp she hates   reads hand-placed, still on the lattice's rhythm
```

Crucially the deviation is **deterministic within the tile and wraps at its
edges**, so the big tile stays seamless. A **Reroll** button (already in the
prototype) redraws with a new seed — rapid manual iteration, no AI needed.

```
  ┌─ controls ─────────────────────────┐
  │ base   [ Organic ▾ / any group ]    │
  │ size   1× ▁▂▃▄▅ 3×   (period)       │
  │ hand   exact ▁▂▃▄▅ loose            │
  │ [ Reroll ]                          │
  └─────────────────────────────────────┘
```

At `hand = 0` you get today's exact behaviour (the controller you want to keep).
Turn it up and the same symmetry loosens into something that reads organic.

## Interaction with the print constraint

- The **big deviated tile is the ONE TILE** that exports at max resolution.
- The preview's "repeat" view just confirms it connects — it is not the product.
- Resolution note: a 3×3 organic tile at 300 DPI is large; the export already
  builds off-screen, so this is a memory/time budget question, not a design one.
  We can cap the internal grid or offer "draft vs full-res".

## Open questions for you

- Is "size" better expressed as a period in **cm** (designer-native) rather than
  an abstract 1×–3×?
- Should `hand` perturb **content** (jitter/rotate patches) or also **colour**
  (tonal shimmer), or keep colour faithful to the original?
- Does she want the deviation *automatic* (one good result + reroll) or
  *hand-tunable* (separate jitter/rotation/flip sliders)? You said she'll want
  both full control and rapid iteration — likely: one slider + reroll now,
  expose the sub-knobs behind an "advanced" fold later.
