// Local dev server (`node server.mjs` → http://localhost:8787).
// Serves the static app and proxies POST /generate to the image model, reading
// GEMINI_API_KEY from .env. The app is otherwise fully client-side; double-clicking
// index.html still works offline (only AI generation needs this server).
import http from 'node:http';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generatePattern } from './generate.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = +(process.env.PORT || 8787);

// OPENAI_API_KEY from the environment or a local .env (KEY=value lines)
let API_KEY = process.env.OPENAI_API_KEY || '';
try {
  const env = await fsp.readFile(path.join(__dirname, '.env'), 'utf8');
  const m = env.match(/^OPENAI_API_KEY=(.*)$/m);
  if (m && !API_KEY) API_KEY = m[1].trim();
} catch {}

const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/orbifold.js': ['orbifold.js', 'text/javascript; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
};

const readBody = req => new Promise((resolve, reject) => {
  let d = ''; req.on('data', c => { d += c; if (d.length > 30e6) reject(new Error('too large')); });
  req.on('end', () => resolve(d)); req.on('error', reject);
});

http.createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/generate') {
    try {
      const { image, mime, layout, strength } = JSON.parse(await readBody(req));
      const out = await generatePattern(image, mime || 'image/png', API_KEY, { layout, strength });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(out));
    } catch (e) {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: String(e.message || e) }));
    }
    return;
  }
  const hit = req.method === 'GET' && FILES[req.url];
  if (!hit) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': hit[1] });
  res.end(await fsp.readFile(path.join(__dirname, hit[0])));
}).listen(PORT, () => {
  console.log(`\n  Cutting Table  →  http://localhost:${PORT}`);
  console.log(`  AI generate: ${API_KEY ? 'ready' : 'no OPENAI_API_KEY (set it in .env)'}\n`);
});
