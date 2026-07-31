// UI smoke test: drive the real app in Chromium, load a fabric photo, exercise
// the Generate previews, the AI result path (with /generate stubbed — no key is
// spent) and the motif sets, and shout about console errors, overlapping
// controls, clipped panels or horizontal overflow.
//
//   node server.mjs &      (or let this script start one)
//   npm run test:ui        [screenshot-dir]
//
// Layout is checked at two heights: a roomy desktop and a short laptop, because
// the control pane is a fixed-height column and things fall off the bottom.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.dirname(fileURLToPath(import.meta.url));
const SHOT = process.argv[2] || path.join(REPO, 'shots');
// Own port by default: 8787 may belong to another project's dev server, and a
// stranger's app answering on it fails in confusing ways. PORT overrides.
const PORT = +(process.env.PORT || 8799);
const SITE = `http://localhost:${PORT}/`;

// bring up the dev server ourselves if ours is not already listening
let server = null;
const up = async () => fetch(SITE).then(r => r.text()).then(t => t.includes('id="workspace"')).catch(() => false);
if (!await up()) {
  server = spawn('node', [path.join(REPO, 'server.mjs')], { stdio: 'ignore', env: { ...process.env, PORT } });
  for (let i = 0; i < 40 && !await up(); i++) await new Promise(r => setTimeout(r, 150));
  if (!await up()) { console.error(`no Cutting Table on ${SITE} — is the port taken?`); process.exit(1); }
}
fs.mkdirSync(SHOT, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));

await page.goto(SITE);
await page.setInputFiles('#file', path.join(REPO, 'test_images', 'red_floral.png'));
await page.waitForFunction(() => !document.getElementById('frame').hidden);
await page.waitForTimeout(400);

const ok = [];
const bad = [];

// --- 1. the two axes: every repeat works on every material ----------------
const pick = async (name, value) => {
  await page.click(`input[name=${name}][value="${value}"] ~ canvas`).catch(async () => {
    await page.click(`label:has(input[name=${name}][value="${value}"])`);
  });
  await page.waitForTimeout(280);
};
// a tile is only valid if it WRAPS: the jump across the edge must not exceed the
// jumps the tile already makes inside itself
const wrapCheck = () => page.evaluate(() => {
  const m = document.getElementById('master');
  const w = m.width, h = m.height;
  const d = m.getContext('2d').getImageData(0, 0, w, h).data;
  const lum = i => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
  let wrap = 0, interior = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = lum((y * w + x) * 4);
    const jx = Math.abs(a - lum((y * w + (x + 1) % w) * 4));
    const jy = Math.abs(a - lum((((y + 1) % h) * w + x) * 4));
    if (x + 1 < w) { if (jx > interior) interior = jx; } else if (jx > wrap) wrap = jx;
    if (y + 1 < h) { if (jy > interior) interior = jy; } else if (jy > wrap) wrap = jy;
  }
  return { wrap: +wrap.toFixed(1), interior: +interior.toFixed(1),
           name: document.getElementById('resultName').textContent,
           tile: m.width + 'x' + m.height };
});
// Cut-outs need a crop tight onto the CLOTH: at the default 82% of a garment
// photo the lift correctly finds no motifs, and every cut-out tile here would be
// blank ground — which sails through a seam check and tests nothing. Same reason
// section 3 crops in.
const cropTo = pct => page.evaluate(v => {
  const el = document.getElementById('cropSize');
  el.value = v; el.dispatchEvent(new Event('input', { bubbles: true }));
}, String(pct));
for (const mat of ['photo', 'cutouts']) {
  await pick('material', mat);
  if (mat === 'cutouts') { await cropTo(34); await page.waitForTimeout(1800); }
  for (const rep of ['plain', 'drop', 'brick', '**', '442', '632']) {
    await pick('method', rep);
    const r = await wrapCheck();
    // a flat tile is not a seamless one — under a signature the cut-outs are laid
    // inside the core, and a bug there shows up as bare ground, not as a seam
    const blank = r.interior < 8;
    const seamless = !blank && r.wrap <= Math.max(r.interior * 1.1, 12);
    (seamless ? ok : bad).push(`${mat} × ${rep}: "${r.name}" ${r.tile} wrap ${r.wrap} vs interior ${r.interior} — ${blank ? 'BLANK TILE' : seamless ? 'seamless' : 'SEAM'}`);
  }
}
await pick('material', 'photo');
await pick('method', 'plain');
await cropTo(82);
await page.screenshot({ path: path.join(SHOT, 'axes.png') });

// --- 2. overlap + overflow across all three panels ------------------------
async function geometry(tag) {
  const r = await page.evaluate(() => {
    const out = { overflow: document.documentElement.scrollWidth > window.innerWidth, clashes: [], clipped: [] };
    // every visible .field: does the label's text box run into the next control?
    for (const f of document.querySelectorAll('.field')) {
      if (!f.offsetParent) continue;
      const kids = [...f.children].filter(k => k.offsetParent);
      for (let i = 0; i + 1 < kids.length; i++) {
        const a = kids[i].getBoundingClientRect(), b = kids[i + 1].getBoundingClientRect();
        const sameRow = a.top < b.bottom - 1 && b.top < a.bottom - 1;   // grid rows are not overlaps
        if (sameRow && a.right > b.left + 0.5) out.clashes.push(`${f.id || f.className}: <${kids[i].tagName.toLowerCase()}>"${kids[i].textContent.trim().slice(0, 12)}" overruns next by ${(a.right - b.left).toFixed(1)}px`);
      }
      // a fixed-width label whose text is wider than its box paints over its neighbour
      const lab = f.querySelector('label');
      if (lab && lab.scrollWidth > lab.clientWidth + 1) out.clipped.push(`${f.id || f.className}: label "${lab.textContent.trim()}" ${lab.scrollWidth}>${lab.clientWidth}`);
    }
    // A method panel must fit its box: everything visible, no scrolling. (The
    // motif strip is allowed its own bounded scroll — it holds an unknown
    // number of lifted shapes — so it is measured out of the panel's total.)
    for (const b of document.querySelectorAll('#methodBlock, #materialBlock')) {
      if (b.hidden) continue;
      const strip = b.querySelector('.motifstrip');
      const slack = strip ? Math.max(0, strip.scrollHeight - strip.clientHeight) : 0;
      if (b.scrollHeight - slack > b.clientHeight + 2)
        out.clipped.push(`${b.id}: needs ${b.scrollHeight - slack}px, has ${b.clientHeight}px`);
    }
    // thumbnails big enough to read a pattern from
    for (const [sel, min] of [['#sigrid canvas', 1800], ['#layoutRow canvas', 6000]]) {
      const c = document.querySelector(sel); if (!c || !c.offsetParent) continue;   // hidden panel
      const r = c.getBoundingClientRect(), area = Math.round(r.width * r.height);
      if (area < min) out.clipped.push(`${sel} thumbnail only ${Math.round(r.width)}×${Math.round(r.height)} (${area}px², want ${min})`);
    }
    return out;
  });
  if (r.overflow) bad.push(`${tag}: page scrolls horizontally`);
  r.clashes.forEach(c => bad.push(`${tag} OVERLAP ${c}`));
  r.clipped.forEach(c => bad.push(`${tag} CLIPPED ${c}`));
  if (!r.overflow && !r.clashes.length && !r.clipped.length) ok.push(`${tag}: no overlap, no overflow`);
}
await geometry('generate 1440x900');

// --- 3. motif sets --------------------------------------------------------
// crop onto the cloth: at the default 82% of a garment photo the lift correctly
// finds no MOTIFS (only the dress outline), so this section would test a blank
await page.evaluate(() => {
  const el = document.getElementById('cropSize');
  el.value = '34'; el.dispatchEvent(new Event('input', { bubbles: true }));
});
await pick('material', 'cutouts');
await page.waitForTimeout(1800);   // motif extraction is debounced
const strip = await page.evaluate(() => document.getElementById('materialHead').textContent);
ok.push('shapes: ' + strip);

const sets = ['grid', 'drop', 'brick', 'diamond', 'stripe'];
for (const s of sets) {
  await page.click(`#slayoutRow label:has(input[value="${s}"])`);
  await page.waitForTimeout(220);
  const r = await page.evaluate(() => {
    // Seam check: the wrap-around steps must not exceed the steps the tile
    // already takes inside itself (a motif edge is a legitimate 100-point jump,
    // so the baseline has to be the whole tile, not one sampled column).
    const m = document.getElementById('master');
    const w = m.width, h = m.height;
    const d = m.getContext('2d').getImageData(0, 0, w, h).data;
    const lum = i => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    let wrap = 0, interior = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = lum((y * w + x) * 4);
      const jx = Math.abs(a - lum((y * w + (x + 1) % w) * 4));
      const jy = Math.abs(a - lum((((y + 1) % h) * w + x) * 4));
      if (x + 1 < w) { if (jx > interior) interior = jx; } else if (jx > wrap) wrap = jx;
      if (y + 1 < h) { if (jy > interior) interior = jy; } else if (jy > wrap) wrap = jy;
    }
    return { wrap: +wrap.toFixed(1), interior: +interior.toFixed(1) };
  });
  // interior === 0 means a flat tile — nothing was drawn, and "no seam" on an
  // empty image is not a pass
  const blank = r.interior < 8;
  const seamless = !blank && r.wrap <= Math.max(r.interior * 1.1, 12);
  (seamless ? ok : bad).push(`set ${s}: wrap jump ${r.wrap} vs interior ${r.interior} — ${blank ? 'BLANK TILE' : seamless ? 'seamless' : 'SEAM'}`);
}
await page.screenshot({ path: path.join(SHOT, 'motifs.png') });

// loose dial + shuffle
await page.fill('#looseS', '0');
const rerollOff = await page.isDisabled('#reroll');
ok.push('shuffle disabled at loose=0: ' + rerollOff);
await page.evaluate(() => {
  const el = document.getElementById('looseS');
  el.value = '70'; el.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(200);
ok.push('shuffle enabled at loose=70: ' + !(await page.isDisabled('#reroll')));
await page.click('#reroll');
await page.waitForTimeout(200);
await geometry('cutouts 1440x900');

// --- 4. every material, at a roomy and a cramped laptop height -------------
for (const vp of [{ width: 1440, height: 900 }, { width: 1280, height: 780 }]) {
  await page.setViewportSize(vp);
  for (const mat of ['photo', 'redraw', 'cutouts']) {
    await pick('material', mat);
    await page.waitForTimeout(mat === 'cutouts' ? 900 : 320);
    await geometry(`${mat} ${vp.width}x${vp.height}`);
  }
}
await page.screenshot({ path: path.join(SHOT, 'cutouts-small.png') });

// --- 5. the AI path, with the model stubbed out ---------------------------
// /generate is answered locally with a real photo, so this exercises everything
// downstream of the model — min-cut, results strip, selection, square tile —
// without spending the API key.
await page.setViewportSize({ width: 1440, height: 900 });
await pick('material', 'photo');
await page.route('**/generate', route => route.fulfill({
  status: 200, contentType: 'application/json',
  body: JSON.stringify({ b64: fs.readFileSync(path.join(REPO, 'test_images', 'flower.png')).toString('base64'), mime: 'image/png' }),
}));
await pick('material', 'redraw');
await page.click('#genBtn');
await page.waitForSelector('#genResults .genthumb', { timeout: 15000 });
const gen = await page.evaluate(() => {
  const m = document.getElementById('master');
  return {
    mat: document.querySelector('input[name=material]:checked').value,
    square: m.width === m.height,
    thumbs: document.querySelectorAll('#genResults .genthumb').length,
    sel: document.querySelectorAll('#genResults .genthumb.sel').length,
    status: document.getElementById('genStatus').className,
  };
});
(gen.mat === 'redraw' && gen.square && gen.sel === 1 && !gen.status.includes('err') ? ok : bad)
  .push(`redraw (stubbed): material=${gen.mat} square=${gen.square} thumbs=${gen.thumbs} selected=${gen.sel}`);
// the whole point of the split: the redraw must fold like any other material
for (const rep of ['drop', '**', '632']) {
  await pick('method', rep);
  const r = await wrapCheck();
  const seamless = r.wrap <= Math.max(r.interior * 1.1, 12);
  (seamless ? ok : bad).push(`redraw × ${rep}: ${r.tile} wrap ${r.wrap} vs interior ${r.interior} — ${seamless ? 'seamless' : 'SEAM'}`);
}
await geometry('redraw result 1440x900');
await page.screenshot({ path: path.join(SHOT, 'redraw-result.png') });

// --- 6. export still works ------------------------------------------------
const dl = await Promise.all([
  page.waitForEvent('download'),
  page.click('#dlTilePng'),
]).then(([d]) => d.suggestedFilename()).catch(e => 'FAILED: ' + e.message);
(String(dl).startsWith('FAILED') ? bad : ok).push('export tile PNG: ' + dl);

await browser.close();
if (server) server.kill();
console.log('--- ok ---');
ok.forEach(o => console.log('  ✓ ' + o));
if (errors.length) { console.log('--- js errors ---'); errors.forEach(e => console.log('  ! ' + e)); }
if (bad.length) { console.log('--- problems ---'); bad.forEach(b => console.log('  ✗ ' + b)); }
console.log(bad.length || errors.length ? '\nFAIL' : '\nPASS');
process.exit(bad.length || errors.length ? 1 : 0);
