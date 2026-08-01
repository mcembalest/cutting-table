// Shared server-side pattern generator. Runtime-agnostic (fetch + FormData + File,
// all global in Node 20+ and Cloudflare Workers), so the same code runs under
// server.mjs (dev) and worker.mjs (Cloudflare).
//
// Uses OpenAI gpt-image-2 via /v1/images/edits (img2img): send the fabric photo
// and ask the model to REDRAW the print flat, clean, faithful, tileable. The client
// then makes it exactly-enough seamless with a min-cut (see app.js), so nothing
// photographic is ever forced to tile.
//
// Model/quality benchmarked here on 2026-07-27, same crop, same prompt, n=2-3
// (render: design/proof5/models.png, rerun: .exp pattern in that render's notes):
//
//   model          quality  fidelity  time      image tokens
//   gpt-image-2    medium   n/a       62.3-62.4s  2912     ← was the default
//   gpt-image-2    low      n/a       18.0-25.7s  1352     ← now the default
//   gpt-image-1.5  medium   high      19.9-20.4s  5793
//   gpt-image-1.5  low      high      17.7s       4931
//   gpt-image-1.5  medium   —         15.8s       1648
//   gpt-image-1-mini  —     high      rejects input_fidelity outright
//
//   * gpt-image-2 at `low` is indistinguishable from `medium` on this task across
//     three samples, runs ~3x faster and costs less than half the image tokens.
//     Medium's 62s is remarkably consistent, so it is the model's character, not
//     load. This is the single biggest win available and it is free.
//   * gpt-image-1.5 (+input_fidelity:high, which gpt-image-2 rejects) is just as
//     fast and produces a FLATTER, cleaner sheet — but it reinterprets: the
//     source's large torn silhouettes came back as small generic cherry blossom.
//     Wrong for a tool whose promise is "it clearly reads as the same fabric",
//     but worth revisiting as an explicit "redraw it cleaner" option.
//   * endpoint is /v1/images/edits, multipart FormData, image[] as File(s).
//   * gpt-image-2 REJECTS `input_fidelity` (that param is gpt-image-1.x only).
//   * `quality` is the biggest speed lever. Response: data[0].b64_json.

export const GEN_MODEL = 'gpt-image-2';
const ENDPOINT = 'https://api.openai.com/v1/images/edits';

// The always-on core: redraw the fabric flat, clean, faithful — no drape, no blur.
const BASE = `Recreate the PRINTED PATTERN from this fabric photo as a clean, flat, faithful, seamless textile print. Preserve the motifs, colours and line quality so it clearly reads as the same fabric. Remove everything that is not the print itself — fabric drape, folds, wrinkles, shadows, highlights, collars, seams, buttons, labels, text and background — and render it flat as if printed on a sheet. Crisp clean edges, high resolution, no blur, no photographic noise.`;

// Symmetry is a scaffold Sanjana wants sometimes and never wants FORCED — forcing
// it reads cheap. So we never pixel-fold; we only EVOKE the layout in words and let
// the model draw it by hand. `name` is the intensity word, `clause` the description.
// (Findings from design/report.html: hexagon→rosette is the strongest structured
// look; damask is elegant on florals; triangle is the weakest, kept because she
// named it. All must forbid visible geometry or they look kaleidoscopic.)
const LAYOUTS = {
  allover:  { name: 'all-over',  clause: 'Arrange it as a balanced all-over pattern with even coverage and no obvious grid, axis, or repeat.' },
  damask:   { name: 'damask',    clause: 'Arrange the motifs as an elegant damask — a mirrored, book-matched vertical axis within a graceful ogee framework, the way traditional damask cloth is drawn.' },
  hexagon:  { name: 'rosette',   clause: 'Gather the motifs into soft six-fold rosettes that radiate like hand-drawn medallions and flow together into an all-over field.' },
  triangle: { name: 'three-fold', clause: 'Give the motifs a loose three-fold turn around soft triangular centres, flowing into an all-over field.' },
};
const GUARD = 'Keep it organic and hand-drawn — no hard geometric lines, no visible triangles or hexagons, no tiling grid, nothing mechanical or kaleidoscopic.';

// How far the model may depart from the photograph. This is what the `amount`
// dial means now that rhythm belongs to the repeat axis — without it the dial
// was dead, because the all-over branch never read `strength`.
const FIDELITY = s => s <= 33
  ? 'Stay as close as you can to the exact motifs in the photo: the same shapes, the same proportions, the same spacing, the same colours. Redraw them cleanly — do not reinterpret them or substitute different flowers.'
  : s >= 67
    ? 'Tidy the design as you redraw it: regularise the motif shapes and even out the spacing into a well-drawn version of the same print, keeping its character, scale and colours.'
    : 'Redraw the motifs cleanly and evenly, keeping their shapes, scale and colours clearly recognisable as the same print.';

// Compose the prompt from a layout (evoked, never forced) and a 0–100 strength.
// all-over ignores strength (there is no structure to dial). For the others the
// strength word moves from a barely-there hint to a confident structure.
export function buildPrompt(layout = 'allover', strength = 30) {
  const L = LAYOUTS[layout] || LAYOUTS.allover;
  const s = Math.max(0, Math.min(100, +strength || 0));
  if (L === LAYOUTS.allover) return `${BASE} ${FIDELITY(s)} ${L.clause} Output only the flat pattern.`;
  const lead = s <= 33
    ? `Let a gentle, understated ${L.name} rhythm underlie the print, which should still read mostly as a natural all-over.`
    : s >= 67
      ? `Build the print on a clear, confident ${L.name} structure.`
      : `Give the print a clear but relaxed ${L.name} structure.`;
  return `${BASE} ${lead} ${L.clause} ${GUARD} Output only the flat pattern.`;
}

// imageB64: base64 (no data: prefix). opts: { layout, strength, model }.
// Returns { b64, mime } of the generated PNG.
export async function generatePattern(imageB64, mime, apiKey, opts = {}) {
  if (!apiKey) throw new Error('missing API key');
  const { layout = 'allover', strength = 30, model = GEN_MODEL } = opts;
  const PROMPT = buildPrompt(layout, strength);
  const bin = atob(imageB64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

  const form = new FormData();
  form.set('model', model);
  form.set('size', '1024x1024');
  form.set('quality', 'low');      // measured: same result as medium, ~3x faster (see notes above)
  form.set('n', '1');
  form.set('prompt', PROMPT);
  form.append('image[]', new File([bytes], 'source.png', { type: mime || 'image/png' }));

  const res = await fetch(ENDPOINT, { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: form });
  const j = await res.json();
  if (!res.ok || j.error) throw new Error(j.error?.message || ('OpenAI HTTP ' + res.status));
  const b64 = j.data?.[0]?.b64_json;
  if (!b64) throw new Error('model returned no image');
  return { b64, mime: 'image/png' };
}
