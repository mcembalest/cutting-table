// Shared server-side pattern generator. Runtime-agnostic (fetch + FormData + File,
// all global in Node 20+ and Cloudflare Workers), so the same code runs under
// server.mjs (dev) and worker.mjs (Cloudflare).
//
// Uses OpenAI gpt-image-2 via /v1/images/edits (img2img): send the fabric photo
// and ask the model to REDRAW the print flat, clean, faithful, tileable. The client
// then makes it exactly-enough seamless with a min-cut (see app.js), so nothing
// photographic is ever forced to tile.
//
// gpt-image-2 notes (from ~/Desktop/repos/fit-studio/worker/openai.ts):
//   * endpoint is /v1/images/edits, multipart FormData, image[] as File(s).
//   * gpt-image-2 REJECTS `input_fidelity` (that param is gpt-image-1.x only).
//   * `quality` (low|medium|high) is the biggest speed lever. Response: data[0].b64_json.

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

// Compose the prompt from a layout (evoked, never forced) and a 0–100 strength.
// all-over ignores strength (there is no structure to dial). For the others the
// strength word moves from a barely-there hint to a confident structure.
export function buildPrompt(layout = 'allover', strength = 30) {
  const L = LAYOUTS[layout] || LAYOUTS.allover;
  if (L === LAYOUTS.allover) return `${BASE} ${L.clause} Output only the flat pattern.`;
  const s = Math.max(0, Math.min(100, +strength || 0));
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
  form.set('quality', 'medium');   // biggest speed lever; 'high' is much slower (>2min)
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
