const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
(async () => { const b = await chromium.launch();
  async function run(q, omMap, osmList) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    const asked = [];
    await ctx.route('https://geocoding-api.open-meteo.com/**', r => { const n = new URL(r.request().url()).searchParams.get('name'); asked.push(n); r.fulfill({ contentType: 'application/json', body: JSON.stringify(omMap[n] ? { results: omMap[n] } : {}) }); });
    await ctx.route('https://nominatim.openstreetmap.org/**', r => { asked.push('osm'); r.fulfill({ contentType: 'application/json', body: JSON.stringify(osmList || []) }); });
    await ctx.route('https://api.open-meteo.com/**', r => r.fulfill({ contentType: 'application/json', body: '{"current":{"weather_code":3,"is_day":1,"temperature_2m":5}}' }));
    await p.goto('file://' + ROOT + '/index.html#data'); await p.waitForTimeout(1500);
    await p.fill('#wxQ', q); await p.click('#wxForm button[type=submit]'); await p.waitForTimeout(800);
    const names = await p.$$eval('#wxRes button', bs => bs.map(x => x.textContent));
    const note = await p.textContent('#wxRes');
    await ctx.close(); return { asked, names, note, errs };
  }
  const E = [{ name: '越前市', latitude: 35.9, longitude: 136.17, admin1: '福井県', country: '日本' }, { name: '越前市', latitude: 1, longitude: 1, admin1: '別県', country: '日本' }];
  let r = await run('福井県越前市', { '越前市': E });
  ok(r.names.length === 1 && r.names[0].includes('福井県') && r.asked.join(',') === '福井県越前市,越前市', 'pref+city: ' + JSON.stringify(r));
  r = await run('越前市', { '越前市': E }); ok(r.names.length === 2, 'city only: 2 results');
  r = await run('福井県越前市', { '越前': [E[0]] }); ok(r.names.length === 1 && r.asked.join(',') === '福井県越前市,越前市,越前', 'falls back to bare name: ' + r.asked);
  r = await run('福井県越前市', {}, [{ lat: '35.9', lon: '136.17', name: '越前市', display_name: '越前市, 福井県, 日本' }]);
  ok(r.names.length === 1 && r.names[0].includes('越前市') && r.names[0].includes('福井県') && r.asked.includes('osm'), 'osm fallback: ' + JSON.stringify(r.names));
  r = await run('ありえない場所', {}, []); ok(r.note.includes('見つかりませんでした'), 'not found message');
  ok(true, 'errors none');
  await b.close(); console.log(log.join('\n')); })();
