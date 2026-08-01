// UI smoke test: drives the real app in a real browser along the ONE path —
// photo → crop → redraw → core → repeat → file. /generate is stubbed with a
// local image so no API key is spent.
//
//   npm run test:ui        [screenshot-dir]
//
// It checks that every repeat wraps, that the two steps show the RIGHT image
// (the bug that started this: the rail went on showing the crop over the old
// photograph while the result came from the redraw), that moving the core
// changes the tile, and that nothing overlaps or clips at 1280×780.
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const REPO = path.dirname(fileURLToPath(import.meta.url));
const SHOT = process.argv[2] || path.join(REPO, 'shots');
const PORT = +(process.env.PORT || 8787);
const SITE = `http://localhost:${PORT}/`;
fs.mkdirSync(SHOT, { recursive: true });

// start our own server unless one is already up
let server = null;
const up = await fetch(SITE).then(() => true).catch(() => false);
if (!up) {
  server = spawn('node', [path.join(REPO, 'server.mjs')], { stdio: 'ignore' });
  for (let i = 0; i < 40; i++) {
    if (await fetch(SITE).then(() => true).catch(() => false)) break;
    await new Promise(r => setTimeout(r, 250));
  }
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 },
  permissions: ['clipboard-read', 'clipboard-write'] });
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));

const ok = [];
const bad = [];

// The model is answered locally with a real image: everything downstream —
// min-cut, results strip, selection, the core, every repeat — is exercised for
// real, without spending the key.
await page.route('**/generate', route => route.fulfill({
  status: 200, contentType: 'application/json',
  body: JSON.stringify({ b64: fs.readFileSync(path.join(REPO, 'test_images', 'flower.png')).toString('base64'), mime: 'image/png' }),
}));

await page.goto(SITE);

// --- 1. before a redraw there is nothing to repeat ------------------------
// The old app showed a repeat of the photograph here, which is exactly what
// made "which image am I looking at?" unanswerable. Now it says so instead.
await page.setInputFiles('#file', path.join(REPO, 'test_images', 'red_floral.png'));
await page.waitForFunction(() => !document.getElementById('clothBlock').hidden);
await page.waitForTimeout(300);
const gated = await page.evaluate(() => ({
  cloth: !document.getElementById('clothBlock').hidden,
  core: !document.getElementById('coreBlock').hidden,
  awaiting: !document.getElementById('awaiting').hidden,
  pane: !document.getElementById('controlPane').hidden,
  frame: !document.getElementById('frame').hidden,
}));
(gated.cloth && !gated.core && gated.awaiting && !gated.pane && !gated.frame ? ok : bad)
  .push(`step 1 only: cloth=${gated.cloth} core=${gated.core} awaiting=${gated.awaiting} repeatPane=${gated.pane}`);
await page.screenshot({ path: path.join(SHOT, 'step1-cloth.png') });

// --- 2. redraw → step 2 ---------------------------------------------------
await page.click('#genBtn');
await page.waitForSelector('#genResults .genthumb', { timeout: 15000 });
await page.waitForTimeout(400);
const after = await page.evaluate(() => ({
  cloth: !document.getElementById('clothBlock').hidden,
  core: !document.getElementById('coreBlock').hidden,
  pane: !document.getElementById('controlPane').hidden,
  thumbs: document.querySelectorAll('#genResults .genthumb').length,
  sel: document.querySelectorAll('#genResults .genthumb.sel').length,
  status: document.getElementById('genStatus').className,
  square: (m => m.width === m.height)(document.getElementById('master')),
}));
(!after.cloth && after.core && after.pane && after.sel === 1 && after.square && !after.status.includes('err') ? ok : bad)
  .push(`redraw → step 2: core=${after.core} repeatPane=${after.pane} thumbs=${after.thumbs} selected=${after.sel}`);

// The core canvas must be showing the REDRAW, not the photograph. The redraw
// stub is a different image, so comparing the two canvases' mean colour is
// enough to catch a regression to the old behaviour.
const showsRedraw = await page.evaluate(() => {
  const mean = cv => {
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4 * 97) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    return [r / n, g / n, b / n];
  };
  const a = mean(document.getElementById('coreCanvas'));
  const b = mean(document.getElementById('crop'));
  return { d: Math.round(Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) };
});
(showsRedraw.d > 12 ? ok : bad)
  .push(`step 2 shows the redraw, not the photo: colour distance ${showsRedraw.d}`);
await page.screenshot({ path: path.join(SHOT, 'step2-core.png') });

// The repeat chips must be PAINTED the moment the pane appears. They used to be
// blank until something else invalidated the thumbnail key, because the forced
// redraw fired while the pane was still hidden and banked the key anyway.
const chips = await page.evaluate(() => {
  const out = { total: 0, blank: 0 };
  for (const cv of document.querySelectorAll('#sigrid canvas')) {
    if (!cv.offsetParent) continue;
    out.total++;
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let mn = 255, mx = 0;
    for (let i = 0; i < d.length; i += 4 * 31) { const l = d[i]; if (l < mn) mn = l; if (l > mx) mx = l; }
    if (mx - mn < 8) out.blank++;
  }
  return out;
});
(chips.total >= 19 && chips.blank === 0 ? ok : bad)
  .push(`repeat chips painted on arrival: ${chips.total - chips.blank}/${chips.total}`);

// --- 2b. the print size is honest on arrival ------------------------------
// The app used to ship a 20cm @ 300dpi default that a ~900px redraw could never
// meet, so it warned the moment you opened it. A default that always warns is
// not a default.
const sized = await page.evaluate(() => ({
  cm: +document.getElementById('cm').value,
  warned: !document.getElementById('exportWarn').hidden,
  line: document.getElementById('exportLine').textContent,
}));
(sized.cm > 0 && sized.cm < 20 && !sized.warned ? ok : bad)
  .push(`print size fitted to the redraw: ${sized.cm}cm, warning=${sized.warned}`);

// ...and raising it past what the pixels support must warn, with a number
await page.fill('#cm', '40');
await page.waitForTimeout(250);
const over = await page.evaluate(() => ({
  warned: !document.getElementById('exportWarn').hidden,
  text: document.getElementById('exportWarn').textContent,
}));
(over.warned && /enlarged [\d.]+×/.test(over.text) && /Crisp up to/.test(over.text) ? ok : bad)
  .push(`oversize warns with the numbers: ${JSON.stringify(over.text.slice(0, 76))}`);
await page.click('#fitSize');
await page.waitForTimeout(250);
const refit = await page.evaluate(() => ({
  cm: +document.getElementById('cm').value,
  warned: !document.getElementById('exportWarn').hidden,
}));
(!refit.warned && refit.cm < 40 ? ok : bad)
  .push(`"Fit to detail" clears it: ${refit.cm}cm, warning=${refit.warned}`);

// --- 3. every repeat wraps ------------------------------------------------
// a tile is only valid if it WRAPS: the jump across the edge must not exceed
// the jumps the tile already makes inside itself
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
const pickRepeat = async v => {
  await page.click(`#sigrid label:has(input[value="${v}"])`);
  await page.waitForTimeout(260);
};
for (const rep of ['plain', 'drop', 'brick', '**', '442', '*442', '632', '*632']) {
  await pickRepeat(rep);
  const r = await wrapCheck();
  const blank = r.interior < 8;
  const seamless = !blank && r.wrap <= Math.max(r.interior * 1.1, 12);
  (seamless ? ok : bad).push(`${rep}: "${r.name}" ${r.tile} wrap ${r.wrap} vs interior ${r.interior} — ${blank ? 'BLANK TILE' : seamless ? 'seamless' : 'SEAM'}`);
}

// --- 4. the core actually moves the print ---------------------------------
// A signature with slack in both axes, so dragging has somewhere to go.
await pickRepeat('*442');
const moved = await page.evaluate(async () => {
  const m = document.getElementById('master');
  const snap = () => {
    const d = m.getContext('2d').getImageData(0, 0, m.width, m.height).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4 * 89) s += d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7;
    return s;
  };
  const before = snap();
  const cv = document.getElementById('coreCanvas'), r = cv.getBoundingClientRect();
  const ev = (t, x, y) => cv.dispatchEvent(new MouseEvent(t, { clientX: x, clientY: y, bubbles: true }));
  ev('mousedown', r.left + r.width * 0.5, r.top + r.height * 0.5);
  window.dispatchEvent(new MouseEvent('mousemove', { clientX: r.left + r.width * 0.28, clientY: r.top + r.height * 0.26, bubbles: true }));
  window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  await new Promise(r2 => setTimeout(r2, 250));
  return { before, after: snap(), u: null };
});
(moved.before !== moved.after ? ok : bad)
  .push(`dragging the core changes the tile: ${moved.before !== moved.after}`);
const wrapAfterMove = await wrapCheck();
(wrapAfterMove.wrap <= Math.max(wrapAfterMove.interior * 1.1, 12) ? ok : bad)
  .push(`still seamless after moving the core: wrap ${wrapAfterMove.wrap} vs interior ${wrapAfterMove.interior}`);
await page.click('#centreCore');
await page.waitForTimeout(200);

// --- 4b. the crop still drags -------------------------------------------
// Both rail canvases share one `draggable`, so this covers the other half of it.
// crop.cx is read back off the settings dump rather than poked at directly.
const cropCx = async () => {
  await page.click('#copySettings');
  await page.waitForTimeout(180);
  return JSON.parse(await page.evaluate(() => navigator.clipboard.readText())).crop.cx;
};
await page.click('#redrawAgain');
await page.waitForTimeout(250);
const cxBefore = await cropCx();
await page.evaluate(async () => {
  const cv = document.getElementById('crop'), r = cv.getBoundingClientRect();
  cv.dispatchEvent(new MouseEvent('mousedown',
    { clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.5, bubbles: true }));
  window.dispatchEvent(new MouseEvent('mousemove',
    { clientX: r.left + r.width * 0.28, clientY: r.top + r.height * 0.5, bubbles: true }));
  window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  await new Promise(z => setTimeout(z, 200));
});
const cxAfter = await cropCx();
(cxAfter < cxBefore - 5 ? ok : bad)
  .push(`crop drags left: cx ${cxBefore} → ${cxAfter}`);
await page.evaluate(() => document.querySelector('#genResults .genthumb').click());
await page.waitForTimeout(250);

// --- 5. overlap + overflow ------------------------------------------------
async function geometry(tag) {
  const r = await page.evaluate(() => {
    const sel = '#clothBlock, #coreBlock, #methodBlock, #sizeBlock, .bolt-head, .boltbar, .stages, .frame';
    const els = [...document.querySelectorAll(sel)].filter(e => e.offsetParent);
    const boxes = els.map(e => ({ id: e.id || e.className, b: e.getBoundingClientRect() }));
    const clashes = [];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].b, b = boxes[j].b;
      const ov = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
                 Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      if (ov > 400) clashes.push(`${boxes[i].id} ∩ ${boxes[j].id}`);
    }
    // a panel that needs a scrollbar has lost the argument: take space from the
    // centre column instead
    const clipped = [...document.querySelectorAll('.rail, .control-pane, .source-pane')]
      .filter(e => e.offsetParent && e.scrollHeight > e.clientHeight + 2)
      .map(e => e.id || e.className);
    return { overflow: document.documentElement.scrollWidth > window.innerWidth + 2, clashes, clipped };
  });
  if (r.overflow) bad.push(`${tag} PAGE OVERFLOWS`);
  r.clashes.forEach(c => bad.push(`${tag} OVERLAP ${c}`));
  r.clipped.forEach(c => bad.push(`${tag} CLIPPED ${c}`));
  if (!r.overflow && !r.clashes.length && !r.clipped.length) ok.push(`${tag}: no overlap, no overflow`);
}
for (const vp of [{ width: 1440, height: 900 }, { width: 1280, height: 780 }]) {
  await page.setViewportSize(vp);
  await page.waitForTimeout(350);
  await geometry(`step 2 ${vp.width}x${vp.height}`);
  await page.click('#redrawAgain');
  await page.waitForTimeout(300);
  await geometry(`step 1 ${vp.width}x${vp.height}`);
  await page.evaluate(() => document.querySelector('#genResults .genthumb').click());
  await page.waitForTimeout(300);
}
await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(SHOT, 'result.png') });

// --- 6. "Redraw again" goes back to step 1 without losing the redraw ------
await page.click('#redrawAgain');
await page.waitForTimeout(250);
const back = await page.evaluate(() => ({
  cloth: !document.getElementById('clothBlock').hidden,
  pane: !document.getElementById('controlPane').hidden,   // the result is still there
}));
(back.cloth && back.pane ? ok : bad)
  .push(`"Redraw again" returns to step 1 and keeps the result: cloth=${back.cloth} result=${back.pane}`);
await page.evaluate(() => document.querySelector('#genResults .genthumb').click());
await page.waitForTimeout(250);

// --- 7. settings dump -----------------------------------------------------
await page.click('#copySettings');
await page.waitForTimeout(300);
const dump = await page.evaluate(() => navigator.clipboard.readText());
try {
  const j = JSON.parse(dump);
  const good = j.redraw && j.redraw.have && j.repeat && j.quality && 'undersample' in j.quality;
  (good ? ok : bad).push(`copy settings: repeat=${j.repeat.key} undersample=${j.quality.undersample}`);
} catch (e) { bad.push('copy settings: not valid JSON — ' + e.message); }

// --- 8. export still downloads --------------------------------------------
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
