// Headless-browser render check for the testbed cards.
//
// Serves the repo root, loads testbed.html in headless Chromium, waits for the
// custom elements to render, asserts key content is present in their shadow
// DOM, and writes screenshots to screenshots/ for a visual eyeball.
//
//   npm run verify:render          # assert + screenshot
//   npm run verify:render -- --headed   # watch it run
//
// Requires a prior `npm run build` (loads dist/pauls-cards.js).

import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'screenshots');

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.map': 'application/json',
  '.svg': 'image/svg+xml',
};

function serve() {
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(req.url.split('?')[0]);
      const file = join(ROOT, path === '/' ? 'testbed.html' : path);
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

function assert(cond, msg) {
  if (!cond) {
    console.error(`  ✗ ${msg}`);
    process.exitCode = 1;
  } else {
    console.log(`  ✓ ${msg}`);
  }
}

const server = await serve();
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({ headless: !process.argv.includes('--headed') });
const page = await browser.newPage({ viewport: { width: 1400, height: 1600 } });
page.on('pageerror', (e) => console.error('  [pageerror]', e.message));

await page.goto(`${base}/testbed.html`, { waitUntil: 'load' });
await page.waitForFunction(() => customElements.get('paul-wind-card') !== undefined);
// Let the module scripts mount the cards and Lit flush a frame.
await page.waitForFunction(() => {
  const c = document.querySelector('#wind-grid paul-wind-card');
  return c?.shadowRoot?.querySelector('svg.compass');
});
await page.waitForTimeout(200);

console.log('\nWind card render checks:');

// A compass SVG with a needle exists in the first static example.
const first = await page.evaluate(() => {
  const c = document.querySelector('#wind-grid paul-wind-card');
  const sr = c.shadowRoot;
  return {
    hasCompass: !!sr.querySelector('svg.compass'),
    hasNeedle: !!sr.querySelector('.needle-main'),
    speed: sr.querySelector('.speed')?.textContent?.trim(),
    cardinal: sr.querySelector('.cardinal-text')?.textContent?.replace(/\s+/g, ' ').trim(),
  };
});
assert(first.hasCompass, 'compass SVG rendered');
assert(first.hasNeedle, 'direction needle rendered');
assert(first.speed === '12.4', `centre speed reads 12.4 (got "${first.speed}")`);
assert(/^SE · 135°$/.test(first.cardinal), `135° maps to "SE · 135°" (got "${first.cardinal}")`);

// The gust+averages example shows all three secondary readouts + an average needle.
const third = await page.evaluate(() => {
  const c = document.querySelectorAll('#wind-grid paul-wind-card')[2];
  const sr = c.shadowRoot;
  const stats = [...sr.querySelectorAll('.stat')].map((s) => ({
    label: s.querySelector('.stat-label')?.textContent?.trim(),
    value: s.querySelector('.stat-value')?.textContent?.trim(),
  }));
  return { stats, hasAvgNeedle: !!sr.querySelector('.needle-avg') };
});
assert(third.stats.length === 3, `3 secondary readouts (got ${third.stats.length})`);
assert(third.stats.some((s) => s.label === 'Gust'), 'gust readout present');
assert(third.stats.some((s) => s.label === 'Avg dir'), 'average direction readout present');
assert(third.hasAvgNeedle, 'average-direction needle rendered');

console.log('\nGauge card tap-action checks:');

// A default gauge is clickable (tap_action defaults to more-info).
const gauge = await page.evaluate(() => {
  const card = document.querySelector('#distinct-grid paul-gauge-card').shadowRoot.querySelector('ha-card');
  return { role: card.getAttribute('role'), tabindex: card.getAttribute('tabindex'), clickable: card.classList.contains('clickable') };
});
assert(gauge.role === 'button', 'clickable gauge exposes role=button');
assert(gauge.tabindex === '0', 'clickable gauge is keyboard-focusable (tabindex=0)');
assert(gauge.clickable, 'clickable gauge has .clickable class');

// Tapping fires HA's hass-more-info for the entity (opens the history graph in HA).
const moreInfoEntity = await page.evaluate(() => new Promise((resolve) => {
  const card = document.querySelector('#distinct-grid paul-gauge-card').shadowRoot.querySelector('ha-card');
  window.addEventListener('hass-more-info', (e) => resolve(e.detail?.entityId ?? null), { once: true });
  card.click();
  setTimeout(() => resolve('(no event)'), 100);
}));
assert(moreInfoEntity === 'sensor.static_0', `tap fires hass-more-info for the entity (got "${moreInfoEntity}")`);

console.log('\nGauge card invert checks:');

// invert flips the sign for display, level matching and colour.
const invertResults = await page.evaluate(async () => {
  const out = {};
  for (const [state, invert] of [['-1', true], ['1', true], ['0', true], ['-1', false]]) {
    const el = document.createElement('paul-gauge-card');
    el.setConfig({
      type: 'custom:paul-gauge-card', entity: 'sensor.inv', invert, decimals: 0,
      levels: [
        { min: -10, max: 0, icon: 'mdi:arrow-down', color: '#ff0000' },
        { min: 0, max: 10, icon: 'mdi:arrow-up', color: '#00ff00' },
      ],
    });
    el.hass = { states: { 'sensor.inv': { entity_id: 'sensor.inv', state, attributes: {} } } };
    document.body.appendChild(el);
    await el.updateComplete;
    const sr = el.shadowRoot;
    out[`${state}/${invert}`] = {
      value: sr.querySelector('.gauge-value').textContent.trim(),
      bg: sr.querySelector('ha-card').style.backgroundColor,
    };
    el.remove();
  }
  let error = null;
  try {
    document.createElement('paul-gauge-card').setConfig({ type: 'x', entity: 'sensor.inv', invert: 'yes', levels: [{ min: 0, max: 1, icon: 'mdi:a', color: '#000' }] });
  } catch (e) { error = e.message; }
  return { out, error };
});
const inv = invertResults.out;
assert(inv['-1/true'].value === '1', `invert: -1 shows as 1 (got "${inv['-1/true'].value}")`);
assert(inv['-1/true'].bg === 'rgb(0, 255, 0)', `invert: -1 matches the 0–10 level (got ${inv['-1/true'].bg})`);
assert(inv['1/true'].value === '-1', `invert: 1 shows as -1 (got "${inv['1/true'].value}")`);
assert(inv['1/true'].bg === 'rgb(255, 0, 0)', `invert: 1 matches the -10–0 level (got ${inv['1/true'].bg})`);
assert(inv['0/true'].value === '0', `invert: 0 shows as 0, not -0 (got "${inv['0/true'].value}")`);
assert(inv['-1/false'].value === '-1', `no invert: -1 shows as -1 (got "${inv['-1/false'].value}")`);
assert(/invert must be true or false/.test(invertResults.error ?? ''), `non-boolean invert is rejected (got "${invertResults.error}")`);

console.log('\nGauge card negative-value checks:');

// Levels can be negative or span zero; clamp_negative shows values below zero as 0.
const neg = await page.evaluate(async () => {
  const levels = [
    { min: 0.5, max: 100, icon: 'mdi:d', color: '#ff0000' },
    { min: -1000, max: -100, icon: 'mdi:a', color: '#0000ff' },
    { min: -0.5, max: 0.5, icon: 'mdi:c', color: '#000000' },
    { min: -100, max: -0.5, icon: 'mdi:b', color: '#00ffff' },
  ];
  const render = async (state, extra = {}) => {
    const el = document.createElement('paul-gauge-card');
    el.setConfig({ type: 'custom:paul-gauge-card', entity: 'sensor.neg', levels, ...extra });
    el.hass = { states: { 'sensor.neg': { entity_id: 'sensor.neg', state, attributes: {} } } };
    document.body.appendChild(el);
    await el.updateComplete;
    const sr = el.shadowRoot;
    const r = { value: sr.querySelector('.gauge-value').textContent.trim(), bg: sr.querySelector('ha-card').style.backgroundColor };
    el.remove();
    return r;
  };
  let error = null;
  try {
    document.createElement('paul-gauge-card').setConfig({ type: 'x', entity: 'sensor.neg', clamp_negative: 'yes', levels });
  } catch (e) { error = e.message; }
  return {
    deep: await render('-550'),
    mid: await render('-50.25'),
    gradient: await render('-50', { color_mode: 'gradient' }),
    tiny: await render('-0.001'),
    big: await render('-1500.5'),
    clamped: await render('-2', { clamp_negative: true }),
    positive: await render('50', { clamp_negative: true }),
    invertThenClamp: await render('7', { invert: true, clamp_negative: true }),
    error,
  };
});
assert(neg.deep.bg === 'rgb(0, 0, 255)' && neg.deep.value === '-550.00', `-550 matches the -1000…-100 level (got ${JSON.stringify(neg.deep)})`);
assert(neg.mid.bg === 'rgb(0, 255, 255)', `-50.25 matches the -100…-0.5 level (got ${neg.mid.bg})`);
assert(neg.gradient.bg === 'rgb(0, 127, 127)', `gradient works across negative levels (got ${neg.gradient.bg})`);
assert(neg.tiny.value === '0.00', `-0.001 shows as 0.00, not -0.00 (got "${neg.tiny.value}")`);
assert(neg.big.value === '-1.50k', `large negatives keep their sign with a suffix (got "${neg.big.value}")`);
assert(neg.clamped.value === '0.00' && neg.clamped.bg === 'rgb(0, 0, 0)', `clamp_negative: -2 shows as 0 with the zero level's colour (got ${JSON.stringify(neg.clamped)})`);
assert(neg.positive.value === '50.00', `clamp_negative leaves positives alone (got "${neg.positive.value}")`);
assert(neg.invertThenClamp.value === '0.00', `invert applies before clamp_negative: 7 → -7 → 0 (got "${neg.invertThenClamp.value}")`);
assert(/clamp_negative must be true or false/.test(neg.error ?? ''), `non-boolean clamp_negative is rejected (got "${neg.error}")`);

console.log('\nGauge card unit position checks:');

const units = await page.evaluate(async () => {
  const render = async (state, extra = {}) => {
    const el = document.createElement('paul-gauge-card');
    el.setConfig({ type: 'custom:paul-gauge-card', entity: 'sensor.cost', unit: '£',
      levels: [{ min: -10, max: 10, icon: 'mdi:cash', color: '#000' }], ...extra });
    el.hass = { states: { 'sensor.cost': { entity_id: 'sensor.cost', state, attributes: { unit_of_measurement: 'GBP' } } } };
    document.body.appendChild(el);
    await el.updateComplete;
    const v = el.shadowRoot.querySelector('.gauge-value');
    const r = { text: v.textContent.replace(/\s+/g, ''), first: v.firstElementChild?.className ?? null };
    el.remove();
    return r;
  };
  let error = null;
  try {
    document.createElement('paul-gauge-card').setConfig({ type: 'x', entity: 'sensor.cost', unit_position: 'left', levels: [{ min: 0, max: 1, icon: 'mdi:a', color: '#000' }] });
  } catch (e) { error = e.message; }
  return {
    after: await render('2.345'),
    before: await render('2.345', { unit_position: 'before' }),
    negative: await render('-1.2', { unit_position: 'before' }),
    hidden: await render('2.345', { unit_position: 'before', show_unit: false }),
    error,
  };
});
assert(units.after.text === '2.35£', `default puts the unit after (got "${units.after.text}")`);
assert(units.before.text === '£2.35' && units.before.first === 'unit unit--before', `unit_position: before gives "£2.35" (got ${JSON.stringify(units.before)})`);
assert(units.negative.text === '-£1.20', `negative with unit before gives "-£1.20" (got "${units.negative.text}")`);
assert(units.hidden.text === '2.35', `show_unit: false hides a leading unit too (got "${units.hidden.text}")`);
assert(/unit_position must be "before" or "after"/.test(units.error ?? ''), `invalid unit_position is rejected (got "${units.error}")`);

console.log('\nGauge card scale checks:');

// With scale, level min/max are % of it; an entity scale follows that entity's state.
const scaled = await page.evaluate(async () => {
  const levels = [
    { min: 0, max: 50, icon: 'mdi:low', color: '#00ff00' },
    { min: 50, max: 100, icon: 'mdi:mid', color: '#ffff00' },
    { min: 100, max: 200, icon: 'mdi:high', color: '#ff0000' },
  ];
  const st = (id, state) => ({ [id]: { entity_id: id, state: String(state), attributes: {} } });
  const el = document.createElement('paul-gauge-card');
  document.body.appendChild(el);
  const read = async (spend, scaleState, config = {}) => {
    el.setConfig({ type: 'custom:paul-gauge-card', entity: 'sensor.spend', scale: 'input_number.high', levels, ...config });
    el.hass = { states: { ...st('sensor.spend', spend), ...(scaleState === undefined ? {} : st('input_number.high', scaleState)) } };
    await el.updateComplete;
    const sr = el.shadowRoot;
    return { icon: sr.querySelector('.gauge-icon ha-icon').getAttribute('icon'), value: sr.querySelector('.gauge-value').textContent.trim() };
  };
  const r = {
    low: await read('2.99', '6'),
    mid: await read('3', '6'),
    high: await read('6.5', '6'),
    raised: await read('6.5', '7'),            // same spend, higher threshold → amber
    numeric: await read('3.6', undefined, { scale: 7 }),
    missing: await read('3', undefined),
    zero: await read('3', '0'),
    text: await read('3', 'unavailable'),
  };
  // Changing only the scale entity re-renders the card.
  el.setConfig({ type: 'custom:paul-gauge-card', entity: 'sensor.spend', scale: 'input_number.high', levels });
  el.hass = { states: { ...st('sensor.spend', '4'), ...st('input_number.high', '6') } };
  await el.updateComplete;
  el.hass = { states: { ...st('sensor.spend', '4'), ...st('input_number.high', '10') } };
  await el.updateComplete;
  r.rerender = el.shadowRoot.querySelector('.gauge-icon ha-icon').getAttribute('icon');
  el.remove();

  r.errors = [];
  for (const scale of [0, -5, 'not-an-entity', NaN]) {
    try {
      document.createElement('paul-gauge-card').setConfig({ type: 'x', entity: 'sensor.spend', scale, levels });
      r.errors.push(null);
    } catch (e) { r.errors.push(e.message); }
  }

  // Editor: the two Scale fields map back to one `scale` option.
  const editor = await customElements.get('paul-gauge-card').getConfigElement();
  const base = { type: 'custom:paul-gauge-card', entity: 'sensor.spend', levels };
  const emit = (config, value) => new Promise((resolve) => {
    editor.setConfig(config);
    editor.addEventListener('config-changed', (e) => resolve(e.detail.config), { once: true });
    editor._scaleChanged(new CustomEvent('value-changed', { detail: { value } }));
  });
  r.editor = {
    entity: (await emit(base, { scale_entity: 'input_number.high' })).scale,
    number: (await emit(base, { scale_value: 6 })).scale,
    both: (await emit(base, { scale_entity: 'input_number.high', scale_value: 6 })).scale,
    cleared: 'scale' in (await emit({ ...base, scale: 'input_number.high' }, { scale_entity: '' })),
  };
  return r;
});
assert(scaled.low.icon === 'mdi:low', `scale 6: £2.99 is below 50% → low (got ${scaled.low.icon})`);
assert(scaled.mid.icon === 'mdi:mid', `scale 6: £3 is 50% → medium (got ${scaled.mid.icon})`);
assert(scaled.high.icon === 'mdi:high', `scale 6: £6.50 is above 100% → high (got ${scaled.high.icon})`);
assert(scaled.raised.icon === 'mdi:mid', `raising the helper to 7 moves £6.50 to medium (got ${scaled.raised.icon})`);
assert(scaled.numeric.icon === 'mdi:mid', `a numeric scale works too: 3.6 of 7 → medium (got ${scaled.numeric.icon})`);
assert(scaled.missing.icon === 'mdi:help-circle-outline' && scaled.missing.value === '3.00', `missing scale entity: value shown, no level (got ${JSON.stringify(scaled.missing)})`);
assert(scaled.zero.icon === 'mdi:help-circle-outline', `scale entity at 0: no level (got ${scaled.zero.icon})`);
assert(scaled.text.icon === 'mdi:help-circle-outline', `unavailable scale entity: no level (got ${scaled.text.icon})`);
assert(scaled.rerender === 'mdi:low', `changing only the scale entity re-renders (got ${scaled.rerender})`);
assert(scaled.errors.every((e) => /scale must be a number above 0 or an entity ID/.test(e ?? '')), `invalid scales are rejected (got ${JSON.stringify(scaled.errors)})`);
assert(scaled.editor.entity === 'input_number.high', `editor: picking an entity sets scale to it (got ${scaled.editor.entity})`);
assert(scaled.editor.number === 6, `editor: a fixed number sets scale to it (got ${scaled.editor.number})`);
assert(scaled.editor.both === 'input_number.high', `editor: entity wins over the number (got ${scaled.editor.both})`);
assert(scaled.editor.cleared === false, 'editor: clearing both removes scale');

console.log('\nTheme-variable color checks:');

// Gradient mode mixes var(--…) colors using the current theme values.
const gradientMix = await page.evaluate(async () => {
  document.documentElement.style.setProperty('--vt-low', '#000000');
  document.documentElement.style.setProperty('--vt-high', 'rgb(200, 100, 0)');
  const el = document.createElement('paul-gauge-card');
  el.setConfig({
    type: 'custom:paul-gauge-card', entity: 'sensor.vt', color_mode: 'gradient',
    levels: [
      { min: 0, max: 10, icon: 'mdi:circle', color: 'var(--vt-low)' },
      { min: 10, max: 20, icon: 'mdi:circle', color: 'var(--vt-missing, var(--vt-high))' },
    ],
  });
  el.hass = { states: { 'sensor.vt': { entity_id: 'sensor.vt', state: '5', attributes: {} } } };
  document.body.appendChild(el);
  await el.updateComplete;
  const bg = el.shadowRoot.querySelector('ha-card').style.backgroundColor;
  el.remove();
  return bg;
});
assert(gradientMix === 'rgb(100, 50, 0)', `gradient resolves theme vars (got "${gradientMix}")`);

// The testbed theme switch recolors flow-card pipes and nodes via theme vars.
await page.selectOption('#theme-switch', 'ecovolt-light');
await page.waitForTimeout(100);
const flowColors = await page.evaluate(() => {
  const sr = document.getElementById('flow-full').shadowRoot;
  const inactive = sr.querySelector('.pipe--inactive');
  const activeNode = sr.querySelector('rect[fill^="var(--primary-color"]');
  return {
    inactive: inactive ? getComputedStyle(inactive).stroke : null,
    node: activeNode ? getComputedStyle(activeNode).fill : null,
  };
});
assert(flowColors.inactive === 'rgb(189, 189, 189)', `inactive pipe uses --disabled-text-color (got "${flowColors.inactive}")`);
assert(flowColors.node === 'rgb(0, 159, 23)', `active node uses --primary-color (got "${flowColors.node}")`);
await page.evaluate(() => window.scrollTo(0, 0));
await page.screenshot({ path: join(OUT, 'theme-ecovolt-light.png') });
await page.selectOption('#theme-switch', 'ecovolt-dark');
await page.waitForTimeout(100);
await page.screenshot({ path: join(OUT, 'theme-ecovolt-dark.png') });
await page.selectOption('#theme-switch', 'default');

console.log('\nLink card checks:');

await page.waitForFunction(() => document.querySelector('#link-grid paul-link-card')?.shadowRoot?.querySelector('.title'));
const links = await page.evaluate(() => [...document.querySelectorAll('#link-grid paul-link-card')].map((c) => {
  const card = c.shadowRoot.querySelector('ha-card');
  return {
    title: c.shadowRoot.querySelector('.title')?.textContent?.trim(),
    icon: c.shadowRoot.querySelector('.icon ha-icon')?.getAttribute('icon'),
    role: card.getAttribute('role'),
    arrow: !!c.shadowRoot.querySelector('.arrow'),
  };
}));
assert(links[0].title === 'Living room' && links[0].icon === 'mdi:sofa', `title and icon render (got ${JSON.stringify(links[0])})`);
assert(links[0].role === 'button' && links[0].arrow, 'navigate link is a button with an arrow');
assert(!links[3].arrow, 'show_arrow: false hides the arrow');
assert(links[4].role === null && !links[4].arrow, 'no tap_action → not clickable, no arrow');

// Tapping navigates in-app: navigate() pushes history and fires location-changed,
// which the testbed logs (then resets the URL so the page stays put).
const navigateBy = (index, activate) => page.evaluate(([i, how]) => {
  const log = document.getElementById('link-log');
  log.textContent = '';
  const card = document.querySelectorAll('#link-grid paul-link-card')[i].shadowRoot.querySelector('ha-card');
  if (how === 'click') card.click();
  else card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  return log.textContent;
}, [index, activate]);
const tapped = await navigateBy(0, 'click');
assert(tapped === 'Navigated to /lovelace/living-room', `tap navigates to navigation_path (got "${tapped}")`);
const keyed = await navigateBy(1, 'enter');
assert(keyed === 'Navigated to /dashboard-energy/0', `Enter key navigates (got "${keyed}")`);

const linkError = await page.evaluate(() => {
  try { document.createElement('paul-link-card').setConfig({ type: 'x' }); return null; } catch (e) { return e.message; }
});
assert(/must define a title/.test(linkError ?? ''), `missing title is rejected (got "${linkError}")`);


console.log('\nPager card checks:');

const overlayArrows = () => page.evaluate(() => {
  const o = document.querySelector('paul-pager-overlay');
  if (!o) return null;
  return [...o.shadowRoot.querySelectorAll('.arrow')].map((b) => b.getAttribute('aria-label'));
});
await page.click('#pager-toggle');
await page.waitForFunction(() => document.querySelector('paul-pager-overlay')?.shadowRoot?.querySelector('.arrow'));
assert(JSON.stringify(await overlayArrows()) === JSON.stringify(['Previous page', 'Next page']), 'middle page shows both arrows');
const arrowBox = await page.evaluate(() => {
  const r = document.querySelector('paul-pager-overlay').shadowRoot.querySelector('.right').getBoundingClientRect();
  return { right: r.right, width: r.width, height: r.height };
});
const vw = page.viewportSize().width;
assert(Math.round(arrowBox.right) === vw && arrowBox.width <= 32 && arrowBox.height > 600,
  `right arrow is a tall thin strip on the screen edge (got ${JSON.stringify(arrowBox)})`);
await page.screenshot({ path: join(OUT, 'pager-arrows.png') });

const pagerAction = (fn) => page.evaluate(async (fnSrc) => {
  const log = document.getElementById('pager-log');
  log.textContent = '';
  await new Function(`return (${fnSrc})()`)();
  return log.textContent;
}, fn.toString());
const clickedNext = await pagerAction(() => document.querySelector('paul-pager-overlay').shadowRoot.querySelector('.right').click());
assert(clickedNext === 'Navigated to /pager-3', `right arrow goes to the next page (got "${clickedNext}")`);
const clickedPrev = await pagerAction(() => document.querySelector('paul-pager-overlay').shadowRoot.querySelector('.left').click());
assert(clickedPrev === 'Navigated to /pager-1', `left arrow goes to the previous page (got "${clickedPrev}")`);

const swipe = (dx, targetSelector) => pagerAction(new Function(`
  const target = document.querySelector('${targetSelector}');
  const touch = (x) => new Touch({ identifier: 1, target, clientX: x, clientY: 400 });
  target.dispatchEvent(new TouchEvent('touchstart', { touches: [touch(600)], changedTouches: [touch(600)], bubbles: true, composed: true }));
  target.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [touch(600 + ${dx})], bubbles: true, composed: true }));
`));
assert(await swipe(-150, 'h1') === 'Navigated to /pager-3', 'swipe left goes to the next page');
assert(await swipe(150, 'h1') === 'Navigated to /pager-1', 'swipe right goes to the previous page');
assert(await swipe(-150, '#pager-slider') === '', 'swipe that starts on a slider is ignored');
assert(await swipe(-30, 'h1') === '', 'short swipe is ignored');

const ends = await page.evaluate(async () => {
  const card = document.querySelector('paul-pager-card');
  const result = {};
  for (const [name, pages] of Object.entries({ first: ['/testbed.html', '/b'], last: ['/a', '/testbed.html'] })) {
    card.setConfig({ type: 'custom:paul-pager-card', pages, offset_top: 0 });
    await card.updateComplete;
    result[name] = [...document.querySelector('paul-pager-overlay').shadowRoot.querySelectorAll('.arrow')].map((b) => b.getAttribute('aria-label'));
  }
  return result;
});
assert(JSON.stringify(ends.first) === '["Next page"]', `first page hides the left arrow (got ${JSON.stringify(ends.first)})`);
assert(JSON.stringify(ends.last) === '["Previous page"]', `last page hides the right arrow (got ${JSON.stringify(ends.last)})`);

const offPage = await page.evaluate(async () => {
  // popstate, not location-changed: the testbed's link logger resets the URL on that.
  history.replaceState(null, '', '/somewhere-else');
  window.dispatchEvent(new PopStateEvent('popstate'));
  const gone = !document.querySelector('paul-pager-overlay');
  history.replaceState(null, '', '/testbed.html');
  window.dispatchEvent(new PopStateEvent('popstate'));
  return gone;
});
assert(offPage, 'arrows hide when another view is on screen');

const leftWithSidebar = await page.evaluate(async () => {
  // Mimic HA's DOM: home-assistant > home-assistant-main > ha-sidebar, docked 56px wide.
  const ha = document.createElement('home-assistant');
  const main = document.createElement('home-assistant-main');
  ha.attachShadow({ mode: 'open' }).appendChild(main);
  const sidebar = document.createElement('ha-sidebar');
  sidebar.style.cssText = 'position: fixed; left: 0; top: 0; bottom: 0; width: 56px; display: block';
  main.attachShadow({ mode: 'open' }).appendChild(sidebar);
  document.body.appendChild(ha);
  window.dispatchEvent(new Event('resize'));
  await new Promise((r) => setTimeout(r, 100));
  const docked = document.querySelector('paul-pager-overlay').shadowRoot.querySelector('.left').getBoundingClientRect().left;
  sidebar.style.left = '-56px'; // hidden off-canvas
  window.dispatchEvent(new Event('resize'));
  await new Promise((r) => setTimeout(r, 100));
  const hidden = document.querySelector('paul-pager-overlay').shadowRoot.querySelector('.left').getBoundingClientRect().left;
  ha.remove();
  return { docked, hidden };
});
assert(leftWithSidebar.docked === 56 && leftWithSidebar.hidden === 0,
  `left arrow sits beside a docked sidebar, at the edge when it's hidden (got ${JSON.stringify(leftWithSidebar)})`);

await page.click('#pager-toggle');
assert(await overlayArrows() === null, 'removing the card removes the arrows');

const pagerError = await page.evaluate(() => {
  try { document.createElement('paul-pager-card').setConfig({ type: 'x' }); return null; } catch (e) { return e.message; }
});
assert(/Set pages, or previous/.test(pagerError ?? ''), `config without pages/previous/next is rejected (got "${pagerError}")`);


console.log('\nRedirect card checks:');

const redirectState = (p) => p.waitForFunction(() => document.querySelector('paul-redirect-card')?.decision)
  .then(() => p.evaluate(() => ({
    decision: document.querySelector('paul-redirect-card').decision,
    log: document.getElementById('redirect-log').textContent,
  })));
const landed = await redirectState(page);
assert(landed.decision === 'not-landing' && landed.log === 'No redirect.',
  `opened at /testbed.html: no redirect (got ${JSON.stringify(landed)})`);

const wide = await browser.newContext({ viewport: { width: 1400, height: 900 } });
const widePage = await wide.newPage();
await widePage.goto(`${base}/`, { waitUntil: 'load' });
const wideFirst = await redirectState(widePage);
assert(wideFirst.decision === 'redirect' && wideFirst.log === 'Navigated to /redirect-target',
  `opened at / on a wide screen: redirects (got ${JSON.stringify(wideFirst)})`);
const secondCard = await widePage.evaluate(() => new Promise((resolve) => {
  const card = document.createElement('paul-redirect-card');
  card.setConfig({ type: 'custom:paul-redirect-card', navigation_path: '/redirect-target' });
  document.body.appendChild(card);
  requestAnimationFrame(() => requestAnimationFrame(() => { resolve(card.decision); card.remove(); }));
}));
assert(secondCard === 'already-handled', `the dashboard shown again in the same page load: no redirect (got ${secondCard})`);
await widePage.goto(`${base}/testbed.html`, { waitUntil: 'load' });
await widePage.goto(`${base}/`, { waitUntil: 'load' });
const wideAgain = await redirectState(widePage);
assert(wideAgain.decision === 'redirect' && wideAgain.log === 'Navigated to /redirect-target',
  `address typed again in the same tab: redirects again (got ${JSON.stringify(wideAgain)})`);
await wide.close();

const narrow = await browser.newContext({ viewport: { width: 400, height: 900 } });
const narrowPage = await narrow.newPage();
await narrowPage.goto(`${base}/`, { waitUntil: 'load' });
const narrowFirst = await redirectState(narrowPage);
assert(narrowFirst.decision === 'narrow' && narrowFirst.log === 'No redirect.',
  `opened at / on a narrow screen: no redirect (got ${JSON.stringify(narrowFirst)})`);
await narrow.close();

const redirectErrors = await page.evaluate(() => [{ type: 'x' }, { type: 'x', navigation_path: 'dashboard-desktop' }, { type: 'x', navigation_path: '/d', media_query: '' }]
  .map((c) => { try { document.createElement('paul-redirect-card').setConfig(c); return null; } catch (e) { return e.message; } }));
assert(/navigation_path must be a path/.test(redirectErrors[0] ?? '') && /navigation_path must be a path/.test(redirectErrors[1] ?? '')
  && /media_query must be/.test(redirectErrors[2] ?? ''), `bad configs are rejected (got ${JSON.stringify(redirectErrors)})`);

console.log('\nCamera rotator card checks:');

const camState = () => page.evaluate(() => {
  const card = document.querySelector('paul-camera-rotator-card');
  const root = card.shadowRoot;
  const shown = [...root.querySelectorAll('.layer.shown')].pop();
  return {
    index: card.index,
    layers: root.querySelectorAll('.layer').length,
    dots: [...root.querySelectorAll('.dot')].map((d) => (d.disabled ? 'x' : d.classList.contains('current') ? 'o' : '-')).join(''),
    name: shown?.querySelector('.name')?.textContent,
  };
});
await page.evaluate(() => document.querySelector('#camera-host').scrollIntoView());
await page.waitForFunction(() => document.querySelector('paul-camera-rotator-card')?.shadowRoot?.querySelector('.layer.shown'));
const camStart = await camState();
assert(camStart.index === 0 && camStart.dots === 'ox--' && camStart.name === 'Gate',
  `starts on the first camera, the unavailable one's dot disabled (got ${JSON.stringify(camStart)})`);
await page.locator('#camera-host').screenshot({ path: join(OUT, 'camera-rotator.png') });
await page.waitForFunction(() => document.querySelector('paul-camera-rotator-card').index !== 0, null, { timeout: 5000 });
await page.waitForTimeout(1300);
const camNext = await camState();
assert(camNext.index === 2 && camNext.name === 'Stable yard' && camNext.layers === 1,
  `moves on after the interval, skipping the unavailable camera, with its YAML name, and drops the old picture (got ${JSON.stringify(camNext)})`);
const camJump = await page.evaluate(async () => {
  const card = document.querySelector('paul-camera-rotator-card');
  card.shadowRoot.querySelectorAll('.dot')[3].click();
  await new Promise((r) => setTimeout(r, 1300));
  return card.index;
});
assert(camJump === 3, `tapping a dot shows that camera (got ${camJump})`);
const camWrap = await page.evaluate(() => {
  const card = document.querySelector('paul-camera-rotator-card');
  card.step(1);
  return card.index;
});
assert(camWrap === 0, `wraps from the last camera to the first (got ${camWrap})`);
const camTap = await page.evaluate(async () => {
  await new Promise((r) => setTimeout(r, 1300));
  [...document.querySelector('paul-camera-rotator-card').shadowRoot.querySelectorAll('.layer.shown')].pop().click();
  return document.getElementById('camera-log').textContent;
});
assert(camTap === 'More-info for camera.gate', `tapping the picture opens the camera (got "${camTap}")`);
const camGone = await page.evaluate(async () => {
  const card = document.querySelector('paul-camera-rotator-card');
  const states = Object.fromEntries(Object.entries(window.cameraHass.states).map(([id, s]) =>
    [id, id === 'camera.drive' ? s : { ...s, state: 'unavailable' }]));
  card.hass = { states };
  await card.updateComplete;
  await new Promise((r) => setTimeout(r, 1300));
  const onlyDrive = card.index;
  card.hass = { states: Object.fromEntries(Object.entries(states).map(([id, s]) => [id, { ...s, state: 'unavailable' }])) };
  await card.updateComplete;
  const empty = card.shadowRoot.querySelector('.empty')?.textContent.replace(/\s+/g, ' ').trim();
  card.hass = window.cameraHass;
  return { onlyDrive, empty };
});
assert(camGone.onlyDrive === 3 && camGone.empty === 'Cameras unavailable',
  `moves off a camera that goes unavailable; says so when none are left (got ${JSON.stringify(camGone)})`);
const camErrors = await page.evaluate(() => [{ type: 'x' }, { type: 'x', entities: ['sensor.x'] }, { type: 'x', entities: ['camera.a'], interval: 1 }, { type: 'x', entities: ['camera.a'], aspect_ratio: 'wide' }]
  .map((c) => { try { document.createElement('paul-camera-rotator-card').setConfig(c); return null; } catch (e) { return e.message; } }));
assert(/must be a list of cameras/.test(camErrors[0] ?? '') && /is not a camera/.test(camErrors[1] ?? '')
  && /interval must be/.test(camErrors[2] ?? '') && /aspect_ratio must/.test(camErrors[3] ?? ''),
  `bad configs are rejected (got ${JSON.stringify(camErrors)})`);

console.log('\nToggle card checks:');

const toggles = () => page.evaluate(() => [...document.querySelectorAll('#toggle-grid paul-toggle-card')].map((c) => {
  const r = c.shadowRoot;
  const sw = r.querySelector('.switch');
  return {
    label: r.querySelector('.label').textContent.trim(),
    checked: sw.getAttribute('aria-checked'),
    disabled: sw.disabled,
    color: getComputedStyle(sw).backgroundColor,
    icon: r.querySelector('ha-icon').icon,
  };
}));
await page.evaluate(() => document.querySelector('#toggle-grid').scrollIntoView());
const t0 = await toggles();
assert(t0[0].label === 'Heating' && t0[0].checked === 'false' && t0[0].color === 'rgb(163, 25, 45)' && t0[0].icon === 'mdi:radiator',
  `off state: its label, red switch and icon (got ${JSON.stringify(t0[0])})`);
assert(t0[1].label === 'Cooling' && t0[1].checked === 'true' && t0[1].color === 'rgb(29, 95, 168)' && t0[1].icon === 'mdi:snowflake',
  `on state: its label, blue switch and icon (got ${JSON.stringify(t0[1])})`);
assert(t0[2].label === 'On' && t0[3].label === 'Unavailable' && t0[3].disabled,
  `defaults to On/Off; unavailable disables the switch (got ${JSON.stringify([t0[2], t0[3]])})`);
await page.locator('#toggle-grid').screenshot({ path: join(OUT, 'toggle-cards.png') });
const toggleTap = await page.evaluate(async () => {
  window.toggleCalls.length = 0;
  const card = document.querySelector('#toggle-grid paul-toggle-card');
  card.shadowRoot.querySelector('.switch').click();
  await card.updateComplete;
  const pending = card.shadowRoot.querySelector('.label').textContent.trim();
  await new Promise((r) => setTimeout(r, 500));
  return { calls: [...window.toggleCalls], pending, after: card.shadowRoot.querySelector('.label').textContent.trim(), log: document.getElementById('toggle-log').textContent };
});
assert(JSON.stringify(toggleTap.calls) === '["homeassistant.turn_on input_boolean.cooling_mode"]' && toggleTap.pending === 'Cooling' && toggleTap.after === 'Cooling',
  `tapping the switch turns it on, showing the new state at once (got ${JSON.stringify(toggleTap)})`);
const back = await page.evaluate(async () => {
  window.toggleCalls.length = 0;
  const card = document.querySelector('#toggle-grid paul-toggle-card');
  card.shadowRoot.querySelector('.switch').click();
  await new Promise((r) => setTimeout(r, 500));
  return { calls: [...window.toggleCalls], label: card.shadowRoot.querySelector('.label').textContent.trim() };
});
assert(JSON.stringify(back.calls) === '["homeassistant.turn_off input_boolean.cooling_mode"]' && back.label === 'Heating',
  `tapping again turns it off (got ${JSON.stringify(back)})`);
const otherTaps = await page.evaluate(() => {
  window.toggleCalls.length = 0;
  const cards = document.querySelectorAll('#toggle-grid paul-toggle-card');
  cards[3].shadowRoot.querySelector('.switch').click();
  cards[0].shadowRoot.querySelector('.name').click();
  return { calls: window.toggleCalls.length, log: document.getElementById('toggle-log').textContent };
});
assert(otherTaps.calls === 0 && otherTaps.log === 'More-info for input_boolean.cooling_mode',
  `unavailable switch does nothing; tapping the name opens more-info (got ${JSON.stringify(otherTaps)})`);
const toggleErrors = await page.evaluate(() => [{ type: 'x' }, { type: 'x', entity: 'nope' }, { type: 'x', entity: 'switch.a', on: 'blue' }]
  .map((c) => { try { document.createElement('paul-toggle-card').setConfig(c); return null; } catch (e) { return e.message; } }));
assert(/entity must be/.test(toggleErrors[0] ?? '') && /entity must be/.test(toggleErrors[1] ?? '') && /on must be a map/.test(toggleErrors[2] ?? ''),
  `bad configs are rejected (got ${JSON.stringify(toggleErrors)})`);

// --- Schedule card ---
console.log('\nSchedule card render checks:');
await page.waitForFunction(() => document.querySelector('#schedule-host paul-schedule-card')?.shadowRoot?.querySelector('.block'));
await page.evaluate(() => document.querySelector('#schedule-host').scrollIntoView());
const sc = () => document.querySelector('#schedule-host paul-schedule-card').shadowRoot;
const blocks = await page.evaluate(() => [...document.querySelector('#schedule-host paul-schedule-card').shadowRoot.querySelectorAll('.grid .block')]
  .map((b) => ({ label: b.getAttribute('aria-label'), text: b.textContent.trim(), left: b.style.left, width: b.style.width })));
assert(blocks.length === 4, `four enabled periods drawn as blocks (got ${blocks.length})`);
assert(blocks[0].label === 'Weekdays, 06:30 to 08:30, 22 °C' && blocks[0].text === '22°' && blocks[0].left.startsWith('27.08'),
  `first block's label, text and position (got ${JSON.stringify(blocks[0])})`);
assert(blocks[3].label === 'Weekend, 17:00 to 24:00, 21 °C', `an end of 23:59 reads as 24:00 (got ${blocks[3].label})`);
await page.locator('#schedule-host').screenshot({ path: join(OUT, 'schedule-card.png') });

const open = await page.evaluate(async () => {
  const card = document.querySelector('#schedule-host paul-schedule-card');
  const sr = card.shadowRoot;
  const before = card.getBoundingClientRect().height;
  sr.querySelector('.grid .block').click();
  await new Promise((r) => setTimeout(r, 50));
  return {
    head: sr.querySelector('dialog.popup .ehead span')?.textContent.trim(),
    values: [...sr.querySelectorAll('.svalue')].map((v) => v.textContent.trim()),
    modal: sr.querySelector('dialog.popup').open && sr.querySelector('dialog.popup').matches(':modal'),
    preview: sr.querySelectorAll('.preview .block').length, selected: sr.querySelectorAll('.preview .block.selected').length,
    sameHeight: Math.abs(card.getBoundingClientRect().height - before) < 1,
  };
});
assert(open.head === 'Weekdays · 06:30–08:30' && JSON.stringify(open.values) === '["06:30","08:30","22 °C"]' && open.modal,
  `tapping a block opens its editor in a popup (got ${JSON.stringify(open)})`);
assert(open.sameHeight && open.preview === 2 && open.selected === 1,
  `the card keeps its height; the popup previews the row with the period picked out (got ${JSON.stringify(open)})`);
await page.screenshot({ path: join(OUT, 'schedule-card-editing.png') });

const steps = await page.evaluate(async () => {
  window.scheduleCalls.length = 0;
  const sr = () => document.querySelector('#schedule-host paul-schedule-card').shadowRoot;
  const btn = (label) => sr().querySelector(`.sbtn[aria-label="${label}"]`);
  btn('Start down').click(); btn('Start down').click();   // two quick presses build on each other
  btn('Temperature up').click();
  await new Promise((r) => setTimeout(r, 400));
  return { calls: [...window.scheduleCalls], values: [...sr().querySelectorAll('.svalue')].map((v) => v.textContent.trim()) };
});
assert(JSON.stringify(steps.calls) === JSON.stringify([
  'input_datetime.set_datetime input_datetime.floor_heating_weekday_1_start 06:15:00',
  'input_datetime.set_datetime input_datetime.floor_heating_weekday_1_start 06:00:00',
  'input_number.set_value input_number.floor_heating_weekday_1_temperature 22.5',
]) && JSON.stringify(steps.values) === '["06:00","08:30","22.5 °C"]', `−/+ save straight away, quick presses add up (got ${JSON.stringify(steps)})`);

const clamp = await page.evaluate(async () => {
  window.scheduleCalls.length = 0;
  const sr = () => document.querySelector('#schedule-host paul-schedule-card').shadowRoot;
  sr().querySelectorAll('.grid .block')[1].click();             // weekdays 18:00–22:00
  await new Promise((r) => setTimeout(r, 50));
  const btn = (label) => sr().querySelector(`.sbtn[aria-label="${label}"]`);
  for (let i = 0; i < 20; i++) btn('End down').click();   // can't go below start + 15 min
  for (let i = 0; i < 60; i++) btn('Start down').click(); // can't overlap 06:00–08:30
  await new Promise((r) => setTimeout(r, 400));
  return [...sr().querySelectorAll('.svalue')].map((v) => v.textContent.trim());
});
assert(JSON.stringify(clamp.slice(0, 2)) === '["08:30","18:15"]', `start and end stop at the neighbour and one step apart (got ${JSON.stringify(clamp)})`);

const added = await page.evaluate(async () => {
  window.scheduleCalls.length = 0;
  const sr = () => document.querySelector('#schedule-host paul-schedule-card').shadowRoot;
  sr().querySelectorAll('.add')[0].click();
  await new Promise((r) => setTimeout(r, 400));
  return { calls: [...window.scheduleCalls], blocks: sr().querySelectorAll('.grid .block').length, head: sr().querySelector('.ehead span')?.textContent.trim() };
});
assert(added.blocks === 5 && added.head === 'Weekdays · 18:15–19:15'
  && added.calls.includes('homeassistant.turn_on input_boolean.floor_heating_weekday_3_on'),
  `+ adds an hour after the last period and opens it (got ${JSON.stringify(added)})`);

const deleted = await page.evaluate(async () => {
  window.scheduleCalls.length = 0;
  const sr = () => document.querySelector('#schedule-host paul-schedule-card').shadowRoot;
  sr().querySelector('.delete').click();
  await new Promise((r) => setTimeout(r, 400));
  return { calls: [...window.scheduleCalls], blocks: sr().querySelectorAll('.grid .block').length, editor: !!sr().querySelector('.editor'), open: sr().querySelector('dialog.popup').open };
});
assert(JSON.stringify(deleted.calls) === '["homeassistant.turn_off input_boolean.floor_heating_weekday_3_on"]' && deleted.blocks === 4 && !deleted.editor && !deleted.open,
  `Delete turns the period off and closes the popup (got ${JSON.stringify(deleted)})`);
const dismiss = await page.evaluate(async () => {
  const sr = document.querySelector('#schedule-host paul-schedule-card').shadowRoot;
  const dialog = sr.querySelector('dialog.popup');
  sr.querySelector('.grid .block').click();
  await new Promise((r) => setTimeout(r, 50));
  const opened = dialog.open;
  dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));   // a tap on the backdrop targets the dialog itself
  await new Promise((r) => setTimeout(r, 50));
  const afterBackdrop = dialog.open;
  sr.querySelector('.grid .block').click();
  await new Promise((r) => setTimeout(r, 50));
  sr.querySelector('.editor .ehead span').click();                    // a tap inside doesn't close it
  await new Promise((r) => setTimeout(r, 50));
  const afterInside = dialog.open;
  return { opened, afterBackdrop, afterInside };
});
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
const afterEscape = await page.evaluate(() => document.querySelector('#schedule-host paul-schedule-card').shadowRoot.querySelector('dialog.popup').open);
assert(dismiss.opened && !dismiss.afterBackdrop && dismiss.afterInside && !afterEscape,
  `a tap outside or Escape closes the popup; a tap inside doesn't (got ${JSON.stringify({ ...dismiss, afterEscape })})`);
await page.evaluate(() => document.querySelector('#schedule-narrow').scrollIntoView());
await page.locator('#schedule-narrow').screenshot({ path: join(OUT, 'schedule-card-narrow.png') });

const scheduleErrors = await page.evaluate(() => [
  { type: 'x' },
  { type: 'x', rows: [{ name: 'A', periods: [{ enabled: 'input_boolean.a', start: 'sensor.a', end: 'input_datetime.b' }] }] },
  { type: 'x', rows: [{ name: 'A', days: ['monday'], periods: [{ enabled: 'input_boolean.a', start: 'input_datetime.a', end: 'input_datetime.b' }] }] },
  { type: 'x', step_minutes: 7, rows: [{ name: 'A', periods: [{ enabled: 'input_boolean.a', start: 'input_datetime.a', end: 'input_datetime.b' }] }] },
].map((c) => { try { document.createElement('paul-schedule-card').setConfig(c); return null; } catch (e) { return e.message; } }));
assert(/rows must be a list/.test(scheduleErrors[0] ?? '') && /must be an input_datetime/.test(scheduleErrors[1] ?? '')
  && /isn't one of/.test(scheduleErrors[2] ?? '') && /step_minutes/.test(scheduleErrors[3] ?? ''),
  `bad configs are rejected (got ${JSON.stringify(scheduleErrors)})`);

// --- Schedule card with a mode ---
console.log('\nSchedule card mode checks:');
await page.waitForFunction(() => document.querySelector('#schedule-mode paul-schedule-card')?.shadowRoot?.querySelector('.cog'));
await page.evaluate(() => document.querySelector('#schedule-mode').scrollIntoView());
const modeView = () => page.evaluate(() => {
  const sr = document.querySelector('#schedule-mode paul-schedule-card').shadowRoot;
  return {
    labels: [...sr.querySelectorAll('.grid .label')].map((l) => l.textContent.trim()),
    sun: [...sr.querySelectorAll('.block.sun')].map((b) => b.textContent.trim() || b.getAttribute('aria-label')),
    adds: sr.querySelectorAll('.add').length,
  };
});
const everyDay = await modeView();
assert(JSON.stringify(everyDay.labels) === '["Every day"]' && everyDay.adds === 1, `only the current mode's rows show (got ${JSON.stringify(everyDay)})`);
const noCog = await page.evaluate(() => !document.querySelector('#schedule-host paul-schedule-card').shadowRoot.querySelector('.cog'));
assert(noCog, 'a card without mode has no cog');
await page.locator('#schedule-mode').screenshot({ path: join(OUT, 'schedule-card-mode.png') });
const chooser = await page.evaluate(async () => {
  const sr = document.querySelector('#schedule-mode paul-schedule-card').shadowRoot;
  sr.querySelector('.cog').click();
  await new Promise((r) => setTimeout(r, 100));
  return { open: sr.querySelector('dialog.popup').open, options: [...sr.querySelectorAll('.option')].map((o) => `${o.textContent.trim()}${o.classList.contains('current') ? '*' : ''}`) };
});
assert(chooser.open && JSON.stringify(chooser.options) === '["Every day*","Weekdays and weekend","Dawn to dusk","Dusk to dawn"]',
  `the cog opens a chooser of the mode's options, the current one ticked (got ${JSON.stringify(chooser)})`);
await page.screenshot({ path: join(OUT, 'schedule-card-mode-chooser.png') });
const pick = (name) => page.evaluate(async (name) => {
  window.modeCalls.length = 0;
  const sr = document.querySelector('#schedule-mode paul-schedule-card').shadowRoot;
  if (!sr.querySelector('dialog.popup').open) { sr.querySelector('.cog').click(); await new Promise((r) => setTimeout(r, 100)); }
  [...sr.querySelectorAll('.option')].find((o) => o.textContent.trim() === name).click();
  await new Promise((r) => setTimeout(r, 400));
  return { calls: [...window.modeCalls], open: sr.querySelector('dialog.popup').open };
}, name);
const toDay = await pick('Dawn to dusk');
const day = await modeView();
assert(JSON.stringify(toDay.calls) === '["input_select.select_option input_select.socket_plant_light_follows Dawn to dusk"]' && !toDay.open,
  `choosing calls input_select.select_option and closes (got ${JSON.stringify(toDay)})`);
assert(JSON.stringify(day.labels) === '["Dawn to dusk"]' && JSON.stringify(day.sun) === '["07:22–16:37"]' && day.adds === 0,
  `dawn to dusk is one read-only bar, no + (got ${JSON.stringify(day)})`);
await page.locator('#schedule-mode').screenshot({ path: join(OUT, 'schedule-card-mode-dawn.png') });
await pick('Dusk to dawn');
const night = await modeView();
assert(JSON.stringify(night.labels) === '["Dusk to dawn"]' && JSON.stringify(night.sun) === '["to 07:22","from 16:37"]' && night.adds === 0,
  `dusk to dawn is two read-only bars (got ${JSON.stringify(night)})`);
await pick('Weekdays and weekend');
const split = await modeView();
assert(JSON.stringify(split.labels) === '["Weekdays","Weekend"]' && split.adds === 2, `weekdays and weekend show two rows (got ${JSON.stringify(split)})`);
await page.evaluate(() => document.querySelector('#schedule-mode-narrow').scrollIntoView());
await page.locator('#schedule-mode-narrow').screenshot({ path: join(OUT, 'schedule-card-mode-narrow.png') });
await pick('Dawn to dusk');
const modeErrors = await page.evaluate(() => [
  { type: 'x', mode: 'input_boolean.a', rows: [{ name: 'A', sun: 'day' }] },
  { type: 'x', rows: [{ name: 'A', sun: 'noon' }] },
  { type: 'x', rows: [{ name: 'A', sun: 'day', periods: [] }] },
  { type: 'x', rows: [{ name: 'A' }] },
].map((c) => { try { document.createElement('paul-schedule-card').setConfig(c); return null; } catch (e) { return e.message; } }));
assert(/mode must be an input_select/.test(modeErrors[0] ?? '') && /day or night/.test(modeErrors[1] ?? '')
  && /sun row has no periods/.test(modeErrors[2] ?? '') && /needs a list of periods/.test(modeErrors[3] ?? ''),
  `bad mode and sun configs are rejected (got ${JSON.stringify(modeErrors)})`);

// --- Wind history card ---
console.log('\nWind history card render checks:');
await page.waitForFunction(() => document.querySelector('#windh-host paul-wind-history-card')?.shadowRoot?.querySelector('.chart.direction svg'));
await page.evaluate(() => document.querySelector('#windh-host').scrollIntoView());
await page.waitForTimeout(300);
const wh = await page.evaluate(() => {
  const sr = document.querySelector('#windh-host paul-wind-history-card').shadowRoot;
  const call = window.windHistoryCalls[0];
  return {
    call: { type: call.type, ids: call.entity_ids, minimal: call.minimal_response, hours: Math.round((Date.parse(call.end_time) - Date.parse(call.start_time)) / 3600e3) },
    gustPath: (sr.querySelector('path.gust-area')?.getAttribute('d') ?? '').length,
    speedPath: (sr.querySelector('path.speed-line')?.getAttribute('d') ?? '').length,
    maxPin: sr.querySelector('.pin.max text')?.textContent.trim(),
    latestPin: sr.querySelector('.pin.latest text')?.textContent.trim(),
    avg: sr.querySelector('.avglabel')?.textContent.trim(),
    dirLabels: [...sr.querySelectorAll('.chart.direction .ylabel')].map((t) => t.textContent.trim()),
    dots: sr.querySelectorAll('.chart.direction circle.dot').length,
    times: [...sr.querySelectorAll('.chart.speed .tlabel')].map((t) => t.textContent.trim()),
    legend: [...sr.querySelectorAll('.chart.speed .key')].map((k) => k.textContent.trim()),
    width: Math.round(sr.querySelector('.chart.speed svg').getBoundingClientRect().width),
    host: Math.round(document.querySelector('#windh-host').getBoundingClientRect().width),
  };
});
assert(wh.call.type === 'history/history_during_period' && wh.call.ids.length === 3 && wh.call.minimal && wh.call.hours === 24,
  `it asks HA for 24 hours of minimal history for the three sensors (got ${JSON.stringify(wh.call)})`);
assert(wh.gustPath > 100 && wh.speedPath > 100, `gusts are an area and speed a line (got ${JSON.stringify({ g: wh.gustPath, s: wh.speedPath })})`);
assert(wh.maxPin === '5.7' && /^\d+\.\d$/.test(wh.latestPin ?? '') && /^average \d+\.\d$/.test(wh.avg ?? ''),
  `the strongest gust is pinned, with the latest and the dashed average (got ${JSON.stringify({ max: wh.maxPin, latest: wh.latestPin, avg: wh.avg })})`);
assert(JSON.stringify(wh.dirLabels) === '["N","E","S","W","N"]' && wh.dots > 200 && wh.dots < 288,
  `direction is dots on N–E–S–W–N, calm left out (got ${JSON.stringify({ labels: wh.dirLabels, dots: wh.dots })})`);
assert(wh.times.length >= 4 && wh.times.every((t) => /^\d\d:00$/.test(t)) && JSON.stringify(wh.legend) === '["Wind speed","Gust"]',
  `times on whole hours and a legend (got ${JSON.stringify({ times: wh.times, legend: wh.legend })})`);
assert(Math.abs(wh.width - (wh.host - 16)) <= 2, `the charts fill the card's width (got ${wh.width} in ${wh.host})`);
const readout = await page.evaluate(async () => {
  const sr = document.querySelector('#windh-host paul-wind-history-card').shadowRoot;
  const svgEl = sr.querySelector('.chart.speed svg');
  const r = svgEl.getBoundingClientRect();
  svgEl.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width / 2, clientY: r.top + 60, bubbles: true }));
  await new Promise((res) => setTimeout(res, 100));
  return { speed: sr.querySelector('.chart.speed .readout').textContent.trim(), dir: sr.querySelector('.chart.direction .readout').textContent.trim(), cursor: sr.querySelectorAll('line.cursor').length };
});
assert(/^\d\d:\d\d · speed \d+\.\d, gust \d+\.\d m\/s$/.test(readout.speed) && /^\d\d:\d\d · (calm|[NESW]{1,2} \(\d+°\))$/.test(readout.dir) && readout.cursor === 2,
  `hovering shows that time's values on both charts (got ${JSON.stringify(readout)})`);
await page.locator('#windh-host').screenshot({ path: join(OUT, 'wind-history-card.png') });
await page.evaluate(() => document.querySelector('#windh-narrow').scrollIntoView());
await page.waitForTimeout(200);
await page.locator('#windh-narrow').screenshot({ path: join(OUT, 'wind-history-card-narrow.png') });
const fill = await page.evaluate(() => {
  const card = document.querySelector('#windh-fill paul-wind-history-card');
  const sr = card.shadowRoot;
  return { fillAttr: card.hasAttribute('fill'), card: Math.round(sr.querySelector('ha-card').getBoundingClientRect().height),
    speed: Number(sr.querySelector('.chart.speed svg').getAttribute('height')), dir: Number(sr.querySelector('.chart.direction svg').getAttribute('height')),
    fixed: Number(document.querySelector('#windh-host paul-wind-history-card').shadowRoot.querySelector('.chart.speed svg').getAttribute('height')) };
});
assert(fill.fillAttr && fill.card === 560 && fill.speed > 170 && fill.dir > 150 && fill.speed + fill.dir + 18 + 36 + 10 <= 560 && fill.speed + fill.dir + 18 + 36 + 10 >= 550 && fill.fixed === 170,
  `with grid rows the charts fill the cell; without, they keep their size (got ${JSON.stringify(fill)})`);
await page.evaluate(() => document.querySelector('#windh-fill').scrollIntoView());
await page.waitForTimeout(200);
await page.locator('#windh-fill').screenshot({ path: join(OUT, 'wind-history-card-fill.png') });
const whErr = await page.evaluate(() => document.querySelector('#windh-error paul-wind-history-card').shadowRoot.querySelector('.msg')?.textContent.trim());
assert(/Couldn't load the wind history: history unavailable/.test(whErr ?? ''), `a failed history load says so (got ${JSON.stringify(whErr)})`);
const whErrors = await page.evaluate(() => [
  { type: 'x' },
  { type: 'x', speed_entity: 'not an entity' },
  { type: 'x', speed_entity: 'sensor.a', hours: 0 },
].map((c) => { try { document.createElement('paul-wind-history-card').setConfig(c); return null; } catch (e) { return e.message; } }));
assert(/at least one of/.test(whErrors[0] ?? '') && /must be an entity ID/.test(whErrors[1] ?? '') && /hours must be/.test(whErrors[2] ?? ''),
  `bad configs are rejected (got ${JSON.stringify(whErrors)})`);

// --- Pet card and treatment card ---
console.log('\nPet and treatment card render checks:');
await page.waitForFunction(() => document.querySelector('#treatment-host paul-treatment-card')?.shadowRoot?.querySelector('.row'));
await page.evaluate(() => document.querySelector('#pet-grid').scrollIntoView());
const feeds = () => page.evaluate(() => [...document.querySelectorAll('#pet-grid paul-pet-card')].map((c) =>
  [...c.shadowRoot.querySelectorAll('.feed')].map((f) => ({ cls: f.className.replace('feed ', ''), text: f.textContent.replace(/\s+/g, ' ').trim() }))));
const f0 = await feeds();
const hm = await page.evaluate(() => { const d = new Date(); d.setHours(7, 32); return `${String(d.getHours()).padStart(2, '0')}:32`; });
assert(f0[0][0].cls === 'done' && f0[0][0].text === `AM Frances ${hm}`, `fed today shows the first name and time (got ${JSON.stringify(f0[0][0])})`);
assert(f0[0][1].cls === 'waiting' && f0[0][1].text === 'PM Not fed by 23:59', `fed yesterday counts as not fed today (got ${JSON.stringify(f0[0][1])})`);
assert(f0[1][0].cls === 'late' && f0[1][0].text === 'AM Not fed due 00:00', `not fed after late_after is late (got ${JSON.stringify(f0[1][0])})`);
assert(f0[2].length === 3 && f0[2].every((f) => f.cls === 'unavailable'), `missing helpers are disabled (got ${JSON.stringify(f0[2])})`);
await page.locator('#pet-grid').screenshot({ path: join(OUT, 'pet-cards.png') });

const feedTap = await page.evaluate(async () => {
  window.careCalls.length = 0;
  const card = document.querySelectorAll('#pet-grid paul-pet-card')[1];
  card.shadowRoot.querySelector('.feed.late').click();
  await card.updateComplete;
  const shown = card.shadowRoot.querySelector('.feed').className;
  await new Promise((r) => setTimeout(r, 400));
  const v = JSON.parse(window.careStates['input_text.pet_pepper_am'].state);
  return { calls: window.careCalls.length, shown, by: v.by, today: new Date(v.at).toDateString() === new Date().toDateString(), prev: 'prev' in v,
    text: card.shadowRoot.querySelector('.feed').textContent.replace(/\s+/g, ' ').trim(), dialog: card.shadowRoot.querySelector('dialog.popup').open };
});
assert(feedTap.calls === 1 && feedTap.shown === 'feed done' && feedTap.by === 'Paul Loy' && feedTap.today && !feedTap.prev && !feedTap.dialog
  && feedTap.text.startsWith('AM Paul '), `one tap records the logged-in person (via person.user_id) at once (got ${JSON.stringify(feedTap)})`);

const feedUndo = await page.evaluate(async () => {
  window.careCalls.length = 0;
  const sr = document.querySelector('#pet-grid paul-pet-card').shadowRoot;
  sr.querySelector('.feed.done').click();
  await new Promise((r) => setTimeout(r, 50));
  const dialog = sr.querySelector('dialog.popup');
  const opened = { open: dialog.open, modal: dialog.matches(':modal'), head: sr.querySelector('.phead span').textContent.trim(),
    facts: [...sr.querySelectorAll('.facts > *')].map((e) => e.textContent.trim()).join(' '), calls: window.careCalls.length };
  sr.querySelector('.action.undo').click();
  await new Promise((r) => setTimeout(r, 400));
  const v = JSON.parse(window.careStates['input_text.pet_biscuit_am'].state);
  return { opened, after: dialog.open, by: v.by, prev: 'prev' in v, cls: sr.querySelector('.feed').className };
});
assert(feedUndo.opened.open && feedUndo.opened.modal && feedUndo.opened.head === 'Biscuit · AM' && feedUndo.opened.calls === 0
  && /^Fed by Frances Loy At Today \d\d:32$/.test(feedUndo.opened.facts), `tapping a fed feed shows who and when, without recording (got ${JSON.stringify(feedUndo.opened)})`);
await page.evaluate(() => document.querySelector('#pet-grid paul-pet-card').shadowRoot.querySelector('.feed.done')?.click());
assert(!feedUndo.after && feedUndo.by === 'Paul Loy' && !feedUndo.prev && feedUndo.cls !== 'feed done',
  `Undo puts back the record before (yesterday's) and closes the pop-up (got ${JSON.stringify(feedUndo)})`);

await page.evaluate(() => document.querySelector('#treatment-host').scrollIntoView());
const rows = await page.evaluate(() => [...document.querySelector('#treatment-host paul-treatment-card').shadowRoot.querySelectorAll('.row')]
  .map((r) => ({ cls: r.className.replace('row ', ''), name: r.querySelector('.name').textContent, last: r.querySelector('.last').textContent, chip: r.querySelector('.chip').textContent })));
assert(rows[0].cls === 'ok' && /^Paul · \d+ \w{3}/.test(rows[0].last) && /^Due in \d+ days$/.test(rows[0].chip), `a month after 20 days ago is ok (got ${JSON.stringify(rows[0])})`);
assert(rows[1].cls === 'soon' && rows[1].chip === 'Due in 2 days', `6 months after 2 days short of 6 months ago is due soon (got ${JSON.stringify(rows[1])})`);
assert(rows[2].cls === 'due' && rows[2].chip === '4 days overdue', `overdue counts the days (got ${JSON.stringify(rows[2])})`);
assert(rows[3].cls === 'due' && rows[3].chip === 'Not recorded' && rows[3].last === 'Every 6 months', `never given is due (got ${JSON.stringify(rows[3])})`);
await page.locator('#treatment-host').screenshot({ path: join(OUT, 'treatment-card.png') });

const given = await page.evaluate(async () => {
  window.careCalls.length = 0;
  const sr = document.querySelector('#treatment-host paul-treatment-card').shadowRoot;
  sr.querySelectorAll('.row')[2].click();
  await new Promise((r) => setTimeout(r, 50));
  const facts = [...sr.querySelectorAll('.facts > *')].map((e) => e.textContent.trim()).join(' ');
  const actions = [...sr.querySelectorAll('.action')].map((a) => a.textContent.trim());
  const calls = window.careCalls.length;
  return { facts, actions, calls };
});
await page.screenshot({ path: join(OUT, 'treatment-card-popup.png') });
const given2 = await page.evaluate(async () => {
  const sr = document.querySelector('#treatment-host paul-treatment-card').shadowRoot;
  sr.querySelector('.action.primary').click();
  await new Promise((r) => setTimeout(r, 400));
  const v = JSON.parse(window.careStates['input_text.pet_pepper_flea'].state);
  const row = sr.querySelectorAll('.row')[2];
  return { by: v.by, prevBy: v.prev?.by, chip: row.querySelector('.chip').textContent, open: sr.querySelector('dialog.popup').open };
});
assert(/^Last given .*, Frances Loy How often Every month Next due \d+ \w{3} \(4 days overdue\)$/.test(given.facts) && given.calls === 0
  && JSON.stringify(given.actions) === '["Given now","Undo last"]', `a row's pop-up shows last given, how often and next due (got ${JSON.stringify(given)})`);
assert(given2.by === 'Paul Loy' && given2.prevBy === 'Frances Loy' && /^Due in (2[89]|3[01]) days$/.test(given2.chip) && !given2.open,
  `Given now records it, keeps the one before, and moves the due date on a month (got ${JSON.stringify(given2)})`);
const undoLast = await page.evaluate(async () => {
  const sr = document.querySelector('#treatment-host paul-treatment-card').shadowRoot;
  sr.querySelectorAll('.row')[2].click();
  await new Promise((r) => setTimeout(r, 50));
  sr.querySelector('.action.undo').click();
  await new Promise((r) => setTimeout(r, 400));
  return sr.querySelectorAll('.row')[2].querySelector('.chip').textContent;
});
assert(undoLast === '4 days overdue', `Undo last brings back the previous record (got ${undoLast})`);
await page.evaluate(() => document.querySelector('#treatment-narrow').scrollIntoView());
await page.locator('#treatment-narrow').screenshot({ path: join(OUT, 'treatment-card-narrow.png') });

const careErrors = await page.evaluate(() => [
  ['paul-pet-card', { type: 'x', feeds: [{ name: 'AM', entity: 'input_text.a' }] }],
  ['paul-pet-card', { type: 'x', name: 'A', feeds: [{ name: 'AM', entity: 'sensor.a' }] }],
  ['paul-pet-card', { type: 'x', name: 'A', feeds: [{ name: 'AM', entity: 'input_text.a', late_after: '25:00' }] }],
  ['paul-treatment-card', { type: 'x', treatments: [{ name: 'Flea', entity: 'input_text.a' }] }],
  ['paul-treatment-card', { type: 'x', treatments: [{ name: 'Flea', entity: 'input_text.a', every_months: 1, every_days: 30 }] }],
].map(([tag, c]) => { try { document.createElement(tag).setConfig(c); return null; } catch (e) { return e.message; } }));
assert(/name is required/.test(careErrors[0] ?? '') && /input_text entity/.test(careErrors[1] ?? '') && /late_after/.test(careErrors[2] ?? '')
  && /every_months or every_days/.test(careErrors[3] ?? '') && /not both/.test(careErrors[4] ?? ''), `bad configs are rejected (got ${JSON.stringify(careErrors)})`);

// Pop-up card: a row that opens a dialog of other cards in sections.
console.log('\npaul-popup-card');
await page.waitForFunction(() => document.querySelector('#popup-host paul-popup-card')?.shadowRoot?.querySelector('ha-card .name'));
const popupRow = await page.evaluate(() => {
  const sr = document.querySelector('#popup-host paul-popup-card').shadowRoot;
  return { name: sr.querySelector('.name')?.textContent.trim(), open: sr.querySelector('dialog.popup').open, cells: sr.querySelectorAll('.cell').length };
});
assert(popupRow.name === 'Details' && !popupRow.open && popupRow.cells === 0, `shows the row, closed, with no cards made yet (got ${JSON.stringify(popupRow)})`);
await page.evaluate(() => document.querySelector('#popup-host').scrollIntoView());
await page.locator('#popup-host').screenshot({ path: join(OUT, 'popup-card.png') });
await page.evaluate(() => document.querySelector('#popup-host paul-popup-card').shadowRoot.querySelector('ha-card').click());
await page.waitForFunction(() => document.querySelector('#popup-host paul-popup-card').shadowRoot.querySelectorAll('.cell').length === 5);
await page.waitForTimeout(300);
const popupOpen = await page.evaluate(() => {
  const sr = document.querySelector('#popup-host paul-popup-card').shadowRoot;
  const cells = [...sr.querySelectorAll('.cell')];
  const gauge = cells[0].querySelector('paul-gauge-card');
  return {
    open: sr.querySelector('dialog.popup').open,
    title: sr.querySelector('.title')?.textContent.trim(),
    sections: sr.querySelectorAll('.section').length,
    columns: getComputedStyle(sr.querySelector('.body')).gridTemplateColumns.split(' ').length,
    gaugeSpan: cells[0].style.gridColumn, gaugeHeight: cells[0].style.height,
    gaugeHass: !!gauge?.hass, gaugeText: gauge?.shadowRoot?.textContent.includes('20.5'),
    placeholder: cells[2].textContent.trim(),
  };
});
assert(popupOpen.open && popupOpen.title === 'Floor heating', `tapping the row opens the pop-up with its title (got ${JSON.stringify(popupOpen)})`);
assert(popupOpen.sections === 2 && popupOpen.columns === 2, `two sections side by side on a wide screen (got ${popupOpen.sections} sections, ${popupOpen.columns} columns)`);
assert(/span 6/.test(popupOpen.gaugeSpan) && popupOpen.gaugeHeight === '184px', `grid_options size a card: 6 columns, 3 rows = 184px (got ${popupOpen.gaugeSpan}, ${popupOpen.gaugeHeight})`);
assert(popupOpen.gaugeHass && popupOpen.gaugeText, 'child cards get hass and render (gauge shows 20.5)');
assert(/tile card \(needs Home Assistant\)/.test(popupOpen.placeholder), `built-in cards show a placeholder outside HA (got ${popupOpen.placeholder})`);
await page.screenshot({ path: join(OUT, 'popup-card-open.png') });
await page.keyboard.press('Escape');
await page.waitForTimeout(100);
const popupEsc = await page.evaluate(() => document.querySelector('#popup-host paul-popup-card').shadowRoot.querySelector('dialog.popup').open);
assert(!popupEsc, 'Escape closes it');
// Phone width: the whole screen, one column.
await page.setViewportSize({ width: 390, height: 844 });
await page.evaluate(() => document.querySelector('#popup-host paul-popup-card').shadowRoot.querySelector('ha-card').click());
await page.waitForTimeout(300);
const popupPhone = await page.evaluate(() => {
  const sr = document.querySelector('#popup-host paul-popup-card').shadowRoot;
  const r = sr.querySelector('dialog.popup').getBoundingClientRect();
  const close = sr.querySelector('button.close').getBoundingClientRect();
  return { w: Math.round(r.width), h: Math.round(r.height), columns: getComputedStyle(sr.querySelector('.body')).gridTemplateColumns.split(' ').length,
    closeVisible: close.top >= 0 && close.right <= innerWidth && close.width > 0,
    // Headless Chromium has no notch (the insets are 0), so check the rule is there.
    safeArea: sr.adoptedStyleSheets.some((ss) => [...ss.cssRules].some((r) => r.cssText.includes('safe-area-inset-top'))) };
});
assert(popupPhone.w === 390 && popupPhone.h === 844 && popupPhone.columns === 1, `on a phone it fills the screen in one column (got ${JSON.stringify(popupPhone)})`);
assert(popupPhone.closeVisible && popupPhone.safeArea, `on a phone the ✕ is on screen and the pop-up is padded by the safe area (got ${JSON.stringify(popupPhone)})`);
await page.screenshot({ path: join(OUT, 'popup-card-phone.png') });
await page.evaluate(() => document.querySelector('#popup-host paul-popup-card').shadowRoot.querySelector('button.close').click());
await page.waitForTimeout(100);
const popupClosed = await page.evaluate(() => document.querySelector('#popup-host paul-popup-card').shadowRoot.querySelector('dialog.popup').open);
assert(!popupClosed, 'the close button closes it');
await page.setViewportSize({ width: 1400, height: 1600 });
const popupErrors = await page.evaluate(() => [
  { type: 'x', cards: [{ type: 'tile' }] },
  { type: 'x', name: 'D' },
  { type: 'x', name: 'D', cards: [{ type: 'tile' }], sections: [{ cards: [{ type: 'tile' }] }] },
  { type: 'x', name: 'D', sections: [{ cards: [{ entity: 'a.b' }] }] },
].map((c) => { try { document.createElement('paul-popup-card').setConfig(c); return null; } catch (e) { return e.message; } }));
assert(/name is required/.test(popupErrors[0] ?? '') && /non-empty list/.test(popupErrors[1] ?? '') && /not both/.test(popupErrors[2] ?? '') && /needs a type/.test(popupErrors[3] ?? ''),
  `bad configs are rejected (got ${JSON.stringify(popupErrors)})`);

// Control card
console.log('\nControl card');
const ctl = (cell) => `#${cell} paul-control-card`;
const ctlInfo = await page.evaluate(() => {
  const sr = (id) => document.querySelector(`#${id} paul-control-card`).shadowRoot;
  const t = (id, q) => sr(id).querySelector(q)?.textContent.replace(/\s+/g, ' ').trim();
  return {
    count: document.querySelectorAll('#control-grid paul-control-card').length,
    frontMode: t('control-front-large', '.mode'), frontText: t('control-front-large', '.status .text') ?? null,
    frontOn: sr('control-front-large').querySelector('.switch').classList.contains('on'),
    chargerOverride: !!sr('control-charger-large').querySelector('.override'),
    chargerPill: [t('control-charger-large', '.device-status'), sr('control-charger-large').querySelector('.device-status')?.className],
    chargerCompactChips: sr('control-charger-compact').querySelectorAll('.chip').length,
    okValue: t('control-charger-ok-large', '.value'), okPill: sr('control-charger-ok-large').querySelector('.device-status')?.className,
    floorStatus: t('control-floor-boost-compact', '.status .text'),
    floorLeft: t('control-floor-boost-large', '.boost-btn'),
    rows: [document.querySelector('#control-front-large paul-control-card').getGridOptions().rows, document.querySelector('#control-front-compact paul-control-card').getGridOptions().rows],
  };
});
assert(ctlInfo.count === 12, `12 control cards render (6 devices, large and compact) (got ${ctlInfo.count})`);
assert(/Manual/.test(ctlInfo.frontMode ?? '') && ctlInfo.frontText === null && ctlInfo.frontOn, `Manual badge, no repeated status, switch on (got ${JSON.stringify(ctlInfo)})`);
assert(ctlInfo.chargerOverride && ctlInfo.chargerPill[0] === 'Suspended EV' && /warn/.test(ctlInfo.chargerPill[1]) && ctlInfo.chargerCompactChips === 0,
  `overriding charger: strip, amber "Suspended EV", no chips in compact (got ${JSON.stringify(ctlInfo)})`);
assert(ctlInfo.okValue === '7.1 kW' && /good/.test(ctlInfo.okPill ?? ''), `7120 W reads 7.1 kW; Charging is green (got ${JSON.stringify(ctlInfo)})`);
assert(/21\.6°C ↑ 23\.0° · Boost/.test(ctlInfo.floorStatus ?? '') && /Boosting \d+ min left/.test(ctlInfo.floorLeft ?? ''), `heating status and boost time left (got ${JSON.stringify(ctlInfo)})`);
assert(ctlInfo.rows[0] === 3 && ctlInfo.rows[1] === 2, `large is 3 rows, compact 2 (got ${ctlInfo.rows})`);

const ctlLog = () => page.evaluate(() => document.getElementById('control-log').textContent);
await page.locator(ctl('control-front-large')).locator('button.switch').click();
const afterToggle = await page.evaluate(() => document.querySelector('#control-front-large paul-control-card').shadowRoot.querySelector('.switch').classList.contains('on'));
assert(/switch\.turn_off switch\.front_sockets/.test(await ctlLog()) && !afterToggle, `the switch turns it off and shows it at once (got ${await ctlLog()})`);
await page.locator(ctl('control-charger-large')).locator('button.resume').click();
await page.waitForTimeout(400);
const resumed = await page.evaluate(() => !document.querySelector('#control-charger-large paul-control-card').shadowRoot.querySelector('.override'));
assert(/switch\.turn_off switch\.car_charger/.test(await ctlLog()) && resumed, `Resume schedule sets it to what the schedule wants, ending the override (got ${await ctlLog()})`);
await page.locator(ctl('control-floor-large')).locator('button.boost-btn').click();
await page.waitForTimeout(400);
const boosting = await page.evaluate(() => !!document.querySelector('#control-floor-large paul-control-card').shadowRoot.querySelector('.boost.running'));
assert(/timer\.start timer\.floor_boost/.test(await ctlLog()) && boosting, `Boost starts the timer (got ${await ctlLog()})`);
await page.locator(ctl('control-floor-large')).locator('button[aria-label="Raise boost temperature"]').click();
assert(/input_number\.set_value input_number\.floor_boost_target 23\.5/.test(await ctlLog()), `+ raises the boost temperature a step (got ${await ctlLog()})`);

await page.locator(ctl('control-plant-large')).locator('button[aria-label="Settings"]').click();
await page.waitForTimeout(1200);
const settings = await page.evaluate(() => {
  const popup = document.querySelector('#control-plant-large paul-control-card').shadowRoot.querySelector('paul-popup-card.settings').shadowRoot;
  const sched = popup.querySelector('paul-schedule-card');
  return { open: popup.querySelector('dialog').open, title: popup.querySelector('.title').textContent, select: sched?.shadowRoot.querySelector('.mode-select select')?.value, cog: !!sched?.shadowRoot.querySelector('button.cog') };
});
assert(settings.open && settings.title === 'Plant light · Settings' && settings.select === 'Dawn to dusk' && !settings.cog, `⚙ opens the settings, with the schedule's kind as a drop-down (got ${JSON.stringify(settings)})`);
await page.screenshot({ path: join(OUT, 'control-card-settings.png') });
await page.evaluate(() => {
  const sel = document.querySelector('#control-plant-large paul-control-card').shadowRoot.querySelector('paul-popup-card.settings').shadowRoot
    .querySelector('paul-schedule-card').shadowRoot.querySelector('.mode-select select');
  sel.value = 'Every day'; sel.dispatchEvent(new Event('change'));
});
assert(/input_select\.select_option input_select\.socket_plant_light_follows Every day/.test(await ctlLog()), `choosing in the drop-down calls select_option (got ${await ctlLog()})`);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.locator(ctl('control-floor-large')).locator('button[aria-label="Details"]').click();
await page.waitForTimeout(800);
const details = await page.evaluate(() => {
  const popup = document.querySelector('#control-floor-large paul-control-card').shadowRoot.querySelector('paul-popup-card.details').shadowRoot;
  return { open: popup.querySelector('dialog').open, title: popup.querySelector('.title').textContent, sections: popup.querySelectorAll('.section').length };
});
assert(details.open && details.title === 'Floor heating · Details' && details.sections === 2, `(i) opens the details (got ${JSON.stringify(details)})`);
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
const ctlErrors = await page.evaluate(() => [{ type: 'x' }, { type: 'x', name: 'A' }, { type: 'x', name: 'A', entity: 'switch.a', layout: 'huge' }]
  .map((c) => { try { document.createElement('paul-control-card').setConfig(c); return null; } catch (e) { return e.message; } }));
assert(/name is required/.test(ctlErrors[0] ?? '') && /give an entity/.test(ctlErrors[1] ?? '') && /layout/.test(ctlErrors[2] ?? ''), `bad configs are rejected (got ${JSON.stringify(ctlErrors)})`);
await page.evaluate(() => document.querySelector('#control-grid').scrollIntoView());
await page.waitForTimeout(200);
await page.locator('#control-grid').screenshot({ path: join(OUT, 'control-card.png') });

// Screenshots
await page.evaluate(() => document.querySelector('#wind-grid').scrollIntoView());
await page.locator('#wind-grid').screenshot({ path: join(OUT, 'wind-static.png') });
await page.locator('#wind-live').screenshot({ path: join(OUT, 'wind-interactive.png') });
await page.evaluate(() => document.querySelector('#link-grid').scrollIntoView());
await page.locator('#link-grid').screenshot({ path: join(OUT, 'link-cards.png') });
console.log(`\nScreenshots written to ${OUT}/`);

await browser.close();
server.close();

if (process.exitCode) {
  console.error('\nRender verification FAILED.');
} else {
  console.log('\nRender verification passed.');
}
