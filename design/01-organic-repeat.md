# Pillar 1 — Organic seamless tile (flatten + min-cut)

**Goal:** a seamless tile that keeps the cloth's real, asymmetric line-work and
hides the join — "random squiggles that connect," no mirrors. This is the
headline "step out of the kaleidoscope."

**Status: prototyped and working.** Open `design/prototype.html`, drop a photo,
toggle Organic ↔ Kaleidoscope. Proof renders:
- `proof/organic.png` — Organic mode, tight crop: clean squiggles, the 3×3
  repeat connects with an invisible seam, no symmetry.
- `proof/kaleidoscope.png` — same crop, mirror fold: the "totem" artificiality
  she rejects.

## Why the old Plain repeat looked broken

Its edge fix (`conditionO`) forced the top edge to equal the bottom edge by
laying a **~60-level brightness ramp over the whole tile** (measured). On a
photographed garment — which always has a top→bottom drape shadow — that ramp is
a giant smear. It was fighting the *lighting*, not the pattern.

## Two moves

### A. Flatten the drape lighting (at the source)

Her inputs are photos of garments, not flat scans. Remove the low-frequency
lighting before doing anything else:

```
flat_pixel = source_pixel × (meanBrightness / blurredBrightness)   [clamped]
```

i.e. divide by a heavily-blurred copy of itself (homomorphic flatten). The drape
shadow and body highlight vanish; the print stays. This alone stops the banding
in *every* mode. Cheap, ~one blur pass.

```
  before (drape)         blurred illum.        after (flat)
  ▓▓▒▒░░  bright top      ▓▓▓▒▒▒░░░            ▒▒▒▒▒▒  even
  ▒▒░░▒▒                  ▒▒▒▒▒▒▒▒▒     ÷  =    ▒░▒░▒▒  print
  ░░▒▒▓▓  dark bottom     ░░░▒▒▒▓▓▓            ▒▒▒░▒▒  intact
```

### B. Tile by min-cut seam, not by symmetry

We have extra photo around the crop (it's a big image). Sample the crop **plus an
overlap margin**. To make the left edge meet the right edge, the overlap band
holds two candidates per pixel — the crop's own edge vs. the content just beyond
it. Find the **least-visible path** through that band (dynamic-programming
min-cut, Efros–Freeman image quilting) and cut along it. Same for top/bottom.

```
  overlap band          error surface           min-cut path
  │A│A│A│A│   vs        low ...... high         │A│A╲B│B│
  │ candidates │        per-pixel |A−B|         │A│A│╲B│B│   ← cut follows
  │B│B│B│B│             (dark = agree)          │A│A│A╲B│      the quiet path
```

Result: the interior is untouched (organic, asymmetric), and the only "repair"
is a thin irregular line the eye can't find. No tint, no mirror. This is also the
non-AI version of the old offset/repin idea parked in `TODO.md`.

## Where it lands in the app

New entry in the **Symmetry** list — but framed as the *natural* option, not a
group:

```
  SYMMETRY (rhythm)              NATURAL
  ┌─────────┬─────────┐         ┌───────────────────┐
  │ Plain   │ Glide   │         │  ● Organic         │  ← flatten + min-cut
  │ Book    │ Stagger │   +     │    (no symmetry,   │
  │ …17 all kept…     │         │     seam hidden)   │
  └─────────┴─────────┘         └───────────────────┘
  [x] flatten drape lighting  ← applies to ALL modes
```

The `flatten` toggle is global (helps every group). "Organic" is the mode that
uses min-cut instead of a fold.

## Open questions for you

- Flatten strength: fixed, or a slider? (Prototype uses a fixed, gentle amount.)
- Should `flatten` default ON for photographed sources? (I think yes.)
- Keep the old `conditionO` ramp for Plain repeat at all, or retire it in favour
  of Organic? (I lean: Plain repeat *becomes* Organic under the hood.)
