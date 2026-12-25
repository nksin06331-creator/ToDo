const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const seed = JSON.parse(fs.readFileSync(__dirname + '/../gn/sample.json', 'utf8'));
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const shots = process.argv[2] === 'shots';
(async () => { const b = await chromium.launch();
  async function dev(w, opt) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.errs = errs;
    p.code = opt.code; p.calls = 0; p.blocked = !!opt.blocked;
    await ctx.route('https://api.open-meteo.com/**', r => { p.calls++; if (p.blocked) return r.abort(); r.fulfill({ contentType: 'application/json', body: JSON.stringify({ current: { weather_code: p.code, is_day: p.day === false ? 0 : 1, temperature_2m: 11.6 }, daily: { temperature_2m_max: [15.2], temperature_2m_min: [3.7] } }) }); });
    await ctx.route('https://geocoding-api.open-meteo.com/**', r => { if (p.blocked) return r.abort(); r.fulfill({ contentType: 'application/json', body: JSON.stringify({ results: [{ name: '見本市', latitude: 35.08, longitude: 137.15, admin1: '見本県', country: '日本' }, { name: '見本町', latitude: 34.1, longitude: 135.2, admin1: '別の県', country: '日本' }] }) }); });
    /* 準備は最初に 1 回だけ、空のページで入れる（毎回の読み込みで確かめる方法だと、再読み込みの瞬間に入れ直して設定が消えることがあった） */
    await p.goto('file://' + ROOT + '/tests/ag/blank.html');
    await p.evaluate(([s, o]) => { { localStorage.clear(); localStorage.setItem('x-seeded', '1'); localStorage.setItem('gyomu-note.v1', JSON.stringify(s)); localStorage.setItem('gyomu-note.motion', 'on'); if (o.theme) localStorage.setItem('gyomu-note.theme', o.theme); if (o.place) localStorage.setItem('gyomu-note.weather', JSON.stringify({ on: true, lat: 35.08, lon: 137.15, name: '見本市' })); } }, [seed, opt]);
    await p.goto('file://' + ROOT + '/index.html#today'); await p.waitForTimeout(1200);
    return p;
  }
  const st = p => p.evaluate(() => { const s = document.getElementById('wxSky'); const c = getComputedStyle(s); const r = s.getBoundingClientRect(); return { on: s.classList.contains('is-on'), k: s.getAttribute('data-wx'), op: +c.opacity, bg: c.backgroundImage.slice(0, 60), h: r.height, z: c.zIndex, pe: c.pointerEvents }; });
  // 1. no place → nothing, no fetch
  let p = await dev(1280, { code: 0 });
  let s = await st(p); ok(!s.on && p.calls === 0, 'no place: off and no request');
  await p.evaluate(() => location.hash = 'data'); await p.waitForTimeout(500);
  ok((await p.textContent('#wxNow')).includes('場所を選ぶと'), 'settings asks for place');
  await p.fill('#wxQ', '見本'); await p.click('#wxForm button[type=submit]'); await p.waitForTimeout(500);
  ok(await p.locator('#wxRes button').count() === 2, 'search shows 2 results');
  if (shots) await p.screenshot({ path: __dirname + '/shots/wx-set-1280.png', fullPage: false });
  await p.click('#wxRes button >> nth=0'); await p.waitForTimeout(1600);
  s = await st(p); ok(s.on && s.k === 'sun' && p.calls === 1, 'choose place: clear sky on ' + JSON.stringify(s));
  ok(s.h > 250 && s.h < 320 && s.z === '-1' && s.pe === 'none', 'sky covers top third behind content');
  ok((await p.textContent('#wxNow')).includes('晴れ') && (await p.textContent('#wxNow')).includes('12℃'), 'now line: ' + await p.textContent('#wxNow'));
  ok(await p.locator('#wxKey li.is-now').count() === 1, 'legend marks current');
  ok((await p.textContent('#wxNow')).includes('最高 15℃・最低 4℃'), 'now line has max/min');
  await p.evaluate(() => location.hash = 'today'); await p.waitForTimeout(600);
  ok(await p.isVisible('.top .wx-temp') && (await p.textContent('.top .wx-temp')) === '12℃', 'header temp shows 12℃');
  await p.hover('.top .wx-temp'); await p.waitForTimeout(700);
  const tt = await p.textContent('#bandTip'); ok(tt.includes('見本市') && tt.includes('晴れ') && tt.includes('15℃') && tt.includes('4℃'), 'temp tooltip: ' + tt.slice(0,80));
  if (shots) await p.screenshot({ path: __dirname + '/shots/wx-temp-1280.png', clip: { x: 220, y: 0, width: 1060, height: 200 } });
  await p.click('.top .wx-temp'); await p.waitForTimeout(800);
  ok(await p.evaluate(() => location.hash === '#data'), 'click temp goes to settings');
  const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('gyomu-note.weather')));
  ok(stored.name === '見本市' && stored.lat === 35.08, 'place saved locally');
  // reload uses cache (no new request)
  await p.reload(); await p.waitForTimeout(2500); await p.waitForFunction(() => document.getElementById('wxSky').classList.contains('is-on'), null, { timeout: 15000 }).catch(() => {});
  ok((await st(p)).on && p.calls === 1, 'reload uses cache');
  // off
  await p.evaluate(() => location.hash = 'data'); await p.waitForTimeout(400);
  await p.click('#viewBox .wx-set .u039-tab[data-f="off"]'); await p.waitForTimeout(300);
  ok(!(await st(p)).on, 'turn off hides sky');
  await p.reload(); await p.waitForTimeout(2500);
  ok(!(await st(p)).on, 'off persists');
  await p.evaluate(() => location.hash = 'data'); await p.waitForTimeout(400);
  await p.click('#viewBox .wx-set .u039-tab[data-f="on"]'); await p.waitForFunction(() => document.getElementById('wxSky').classList.contains('is-on'), null, { timeout: 15000 }).catch(() => {});
  ok((await st(p)).on, 'turn on again ' + await p.evaluate(() => localStorage.getItem('gyomu-note.weather') + ' ' + document.getElementById('wxSky').className + ' ' + document.querySelector('.wx-set .u039-tab[aria-selected=true]').dataset.f));
  ok(p.errs.length === 0, 'no errors ' + p.errs.join('|'));
  await p.context().close();
  // 2. each weather kind
  const codes = { 'sun/0': 0, 'sun/2': 2, 'cloud/3': 3, 'cloud/45': 45, 'rain/61': 61, 'rain/65': 65, 'snow/73': 73, 'rain/95': 95 };
  for (const theme of ['light', 'dark']) for (const [k, c] of Object.entries(codes)) {
    p = await dev(1280, { code: c, place: 1, theme });
    s = await st(p); ok(s.on && s.k === k.split('/')[0], theme + ' ' + k + ' -> ' + s.k);
    const strong = await p.evaluate(() => document.getElementById('wxSky').classList.contains('is-strong')); ok(strong === (c === 65 || c === 95), theme + ' ' + k + ' strong ' + strong);
    if (shots && (theme === 'light' && ['sun/0', 'cloud/3', 'rain/61', 'snow/73'].includes(k))) await p.screenshot({ path: __dirname + '/shots/wx-' + theme + '-' + k.replace('/', '') + '.png' });
    await p.context().close();
  }
  p = await dev(1280, { code: 0, place: 1 }); p.day = false; await p.evaluate(() => { localStorage.removeItem('gyomu-note.weather-last'); GNWeather.reload(); }); await p.waitForTimeout(600);
  ok((await st(p)).k === 'sun', 'night clear is still sun color');
  if (shots) await p.screenshot({ path: __dirname + '/shots/wx-light-clear-n.png' });
  await p.context().close();
  // 3. blocked network
  p = await dev(1280, { code: 0, place: 1, blocked: true });
  s = await st(p); ok(!s.on, 'blocked: no sky');
  await p.evaluate(() => location.hash = 'data'); await p.waitForTimeout(400);
  ok((await p.textContent('#wxNow')).includes('取れませんでした'), 'blocked message');
  ok(p.errs.length === 0, 'blocked no errors');
  await p.context().close();
  // 4. mobile
  for (const w of [390, 360]) { p = await dev(w, { code: 61, place: 1 });
    s = await st(p); ok(s.on && s.k === 'rain', w + ' rain on');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + ' no overflow');
    ok(await p.isVisible('.top .wx-temp'), w + ' temp visible');
    ok(await p.evaluate(() => { const t = document.querySelector('.top').getBoundingClientRect(); return t.height <= 80; }), w + ' header one row');
    if (shots) await p.screenshot({ path: __dirname + '/shots/wx-' + w + '.png' });
    await p.evaluate(() => location.hash = 'data'); await p.waitForTimeout(500);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + ' settings no overflow');
    if (shots) { await p.locator('.wx-set').scrollIntoViewIfNeeded(); await p.screenshot({ path: __dirname + '/shots/wx-set-' + w + '.png' }); }
    ok(p.errs.length === 0, w + ' no errors'); await p.context().close(); }
  await b.close(); console.log(log.join('\n'));
})();
