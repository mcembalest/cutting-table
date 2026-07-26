// Cloudflare Worker: serves the static app (ASSETS) and handles POST /generate,
// using the OPENAI_API_KEY secret (`wrangler secret put OPENAI_API_KEY`).
import { generatePattern } from './generate.mjs';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'POST' && url.pathname === '/generate') {
      try {
        const { image, mime, layout, strength } = await req.json();
        const out = await generatePattern(image, mime || 'image/png', env.OPENAI_API_KEY, { layout, strength });
        return Response.json(out);
      } catch (e) {
        return new Response(JSON.stringify({ error: String(e.message || e) }),
          { status: 500, headers: { 'content-type': 'application/json' } });
      }
    }
    return env.ASSETS.fetch(req);
  },
};
