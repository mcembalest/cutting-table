# Pillar 3 — Scatter, reimagined

> **2026-07-26 — direction reversed on placement.** Max: "scatter always feels
> so random, if we are doing segmentation could we please do it in a more
> controlled manner". The blue-noise / Poisson-disk plan below is therefore
> **not** what shipped. Placement is now a lattice she picks — straight,
> half-drop, brick, diamond, stripe — with motifs handed out in order, and a
> single `loose` dial that walks the set from exact (0) to tossed (100).
> Randomness is now an ingredient she doses, not the default. Everything else
> on this page still holds: lift quality (hole-filling landed), toroidal
> wrapping, per-instance variation (now driven by `loose`), and one seamless
> max-res tile as the deliverable.

**Goal:** the fully non-directional route. Where Pillars 1–2 keep the cloth's
continuous line-work, Scatter lifts the actual **motifs** off the drape and
re-composes them freely — the most asymmetric option, and a natural fit for
runway photos where the "print" is only part of the frame.

Today's Scatter works but reads crude: flat ground, grid-ish placement, one
size. The seasoned version:

## What good tossed prints do (the wisdom)

```
  crude (today)              reimagined
  ● ● ● ●                    ●    ◗   ●        · blue-noise placement
  ● ● ● ●    ──────────▶      ◗  ●   ◗         · vary scale / rotation / tone
  ● ● ● ●                   ●   ◗  ●    ◗       · ground SAMPLED from her cloth
  flat colour ground        ●     ◗  ●         · optional layering / depth
  even grid, same size      big wrapped tile   · large period, seamless
```

- **Lift** — improve motif extraction (the current colour-key + connected
  components is a decent base; add edge feathering, hole filling, and let her
  include/exclude motifs — partly there already).
- **Placement** — Poisson-disk / blue-noise so nothing lines up, with density as
  a control; wrap every motif toroidally so the tile stays seamless.
- **Variation** — per-instance scale, rotation, and gentle tonal shift so the
  same motif never looks copy-pasted.
- **Ground** — instead of a flat colour, sample a quiet region of *her own*
  fabric as the ground, so it belongs to the cloth ("like the original").
- **Scale to the tile** — draw onto one large seamless tile (the print unit).

## Where it fits the constraint

Same as everything: Scatter's output is **one seamless max-res tile**. Its whole
job is to make the repeat unfindable by construction (random placement, wrapped),
so it's the extreme end of the "less repeat" spectrum.

## Roadmap & where AI ("nano banana") returns

```
  now ──────────────────────────────────────────────▶ later
  P1 Organic tile     P2 bigger+deviated    P3 Scatter v2     AI edit
  (flatten+min-cut)   (size + hand)         (lift+toss)       the piece
  ✓ prototyped        design ready          design ready      deferred
```

**AI slots in as "edit the piece before it unfolds"** — she selects the tile,
asks for a change ("more orange", "thin the lines", "remove that fold"), the model
edits the *single tile*, and the seamless machinery re-tiles it. That preserves
everything above (still one seamless tile) and gives her the rapid, expressive
iteration you flagged with nano banana. We build it once she loves the non-AI
patterns — per your call, it can wait.

## Open questions for you

- Is Scatter a **peer** of the symmetry/organic modes, or a distinct "tab"?
- For the ground: flat colour, sampled-from-cloth, or *both* (default sampled)?
- How much manual control over individual motifs does she want vs. "shuffle till
  it's nice"?
