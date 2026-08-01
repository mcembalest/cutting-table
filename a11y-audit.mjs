// Legibility audit: measure every piece of visible text as rendered — size and
// contrast against what is actually behind it — and shoot the app through
// Chrome's blurred-vision and reduced-contrast emulation so it can be judged by
// eye, not by intention.
//
//   node a11y-audit.mjs [screenshot-dir]
//
// Thresholds are WCAG AA: 4.5:1 for body text, 3:1 for large text (≥24px, or
// ≥18.66px bold). Text under 12px is flagged regardless — passing contrast at
// 9px is still unreadable across a room or with tired eyes.
import { chromium } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPO = path.dirname(fileURLToPath(import.meta.url));
const SHOT = process.argv[2] || path.join(REPO, 'shots');
const PORT = +(process.env.PORT || 8787);
fs.mkdirSync(SHOT, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`http://localhost:${PORT}/`);
// The model is stubbed locally so step 2 exists to be measured, without
// spending the key.
await page.route('**/generate', route => route.fulfill({
  status: 200, contentType: 'application/json',
  body: JSON.stringify({ b64: fs.readFileSync(path.join(REPO, 'test_images', 'flower.png')).toString('base64'), mime: 'image/png' }),
}));
await page.setInputFiles('#file', path.join(REPO, 'test_images', 'red_floral.png'));
await page.waitForFunction(() => !document.getElementById('clothBlock').hidden);
await page.waitForTimeout(400);
await page.click('#genBtn');
await page.waitForSelector('#genResults .genthumb', { timeout: 15000 });
await page.waitForTimeout(400);

const MEASURE = () => {
  const srgb = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const lum = ([r, g, b]) => 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);
  const parse = s => { const m = s.match(/[\d.]+/g); return m ? m.slice(0, 4).map(Number) : null; };
  const over = (fg, bg) => {                      // flatten a translucent colour
    const a = fg[3] === undefined ? 1 : fg[3];
    return [0, 1, 2].map(i => fg[i] * a + bg[i] * (1 - a));
  };
  const bgOf = el => {
    for (let n = el; n; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c && (c[3] === undefined || c[3] > 0.95)) return c.slice(0, 3);
    }
    return [255, 255, 255];
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!el.offsetParent && el.tagName !== 'BODY') continue;
    // only elements that render their own text
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const size = parseFloat(cs.fontSize), weight = +cs.fontWeight || 400;
    const bg = bgOf(el);
    const fg = over(parse(cs.color), bg);
    const cr = ratio(fg, bg) * (parseFloat(cs.opacity) < 1 ? 1 : 1);
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const need = large ? 3 : 4.5;
    out.push({
      text: el.textContent.trim().slice(0, 28),
      where: el.id ? '#' + el.id : (el.className || el.tagName).toString().split(' ')[0],
      size: +size.toFixed(1), weight, contrast: +cr.toFixed(2), need,
      opacity: +cs.opacity,
      failsContrast: cr < need, tooSmall: size < 12,
    });
  }
  return out;
};

// both steps of the one path, at a roomy and a cramped height — the compact
// overrides that kick in on short screens are exactly where small type hides
const setStep = async v => {
  const btn = v === 'cloth' ? '#redrawAgain' : '#backToCore';
  if (await page.isVisible(btn)) { await page.click(btn); await page.waitForTimeout(350); }
};
const rows = [];
for (const vp of [{ width: 1440, height: 900 }, { width: 1280, height: 780 }]) {
  await page.setViewportSize(vp);
  for (const view of ['core', 'cloth']) {
    await setStep(view);
    for (const r of await page.evaluate(MEASURE)) rows.push({ ...r, view, vp: `${vp.width}×${vp.height}` });
  }
}
await page.setViewportSize({ width: 1440, height: 900 });
await setStep('core');
const bad = rows.filter(r => r.failsContrast || r.tooSmall);
const seen = new Set();
const uniq = bad.filter(r => { const k = r.view + r.where + r.size + r.contrast; if (seen.has(k)) return false; seen.add(k); return true; });
uniq.sort((a, b) => a.contrast - b.contrast || a.size - b.size);

console.log(`\n  ${rows.length} text elements measured, ${bad.length} flagged (${uniq.length} distinct)\n`);
console.log('  contrast  size  weight  panel     where                    text');
for (const r of uniq) {
  const flag = [r.failsContrast ? `LOW (<${r.need})` : '', r.tooSmall ? 'SMALL' : ''].filter(Boolean).join(' + ');
  console.log(`  ${String(r.contrast).padStart(7)}  ${String(r.size).padStart(4)}  ${String(r.weight).padStart(6)}  ${r.view.padEnd(8)}  ${r.where.padEnd(22)}  ${JSON.stringify(r.text).padEnd(28)} ${flag}`);
}

// --- shoot it the way it is actually seen ---------------------------------
const cdp = await page.context().newCDPSession(page);
for (const [name, type] of [['normal', 'none'], ['blurred', 'blurredVision'], ['lowcontrast', 'reducedContrast']]) {
  await cdp.send('Emulation.setEmulatedVisionDeficiency', { type });
  await page.screenshot({ path: path.join(SHOT, `see-${name}.png`) });
}
await cdp.send('Emulation.setEmulatedVisionDeficiency', { type: 'none' });
await browser.close();
console.log(`\n  screenshots → ${SHOT}/see-*.png\n`);
process.exit(uniq.length ? 1 : 0);
