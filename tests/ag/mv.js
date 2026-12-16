const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs=require('fs');
const log=[]; const ok=(c,m)=>log.push((c?'OK   ':'FAIL ')+m);
(async () => { const b = await chromium.launch(); const html = fs.readFileSync('' + ROOT + '/index.html','utf8');
 for (const forced of [false,true]) {
  const ctx = await b.newContext({ viewport:{width:1280,height:860}, reducedMotion:'reduce' }); const p = await ctx.newPage();
  let served = html;
  await ctx.route('https://example.test/ToDo/**', r => r.fulfill({ status:200, contentType:'text/html', body: served }));
  const seed = fs.readFileSync(__dirname + '/sample.json', 'utf8');
  await p.addInitScript(([k, v, f]) => { if(!sessionStorage.s){localStorage.setItem(k, v); if (f) localStorage.setItem('gyomu-note.motion','on'); sessionStorage.s=1;} }, ['gyomu-note.v1', seed, forced]);
  await p.goto('https://example.test/ToDo/#tasks'); await p.waitForTimeout(1500);
  const st = await p.evaluate(() => ({ rm: document.documentElement.classList.contains('gn-rm'), mv: document.documentElement.classList.contains('v2-move'),
     pill: getComputedStyle(document.querySelector('.u039-pill')).transitionDuration, pn: getComputedStyle(document.querySelector('.u273-pn')).transitionDuration }));
  ok(forced ? (!st.rm && st.mv && st.pill !== '0s' && st.pn !== '0s') : (st.rm && st.pill === '0s'), (forced?'forced':'os-reduce')+' motion state '+JSON.stringify(st));
  if (forced) {
    served = html.replace(/<meta name="gn-build" content="[^"]+">/, '<meta name="gn-build" content="zzzzzz">');
    await p.evaluate(() => GNCheckVersion()); await p.waitForTimeout(800);
    const t = await p.evaluate(() => [...document.querySelectorAll('.u435-t')].map(e => e.textContent));
    ok(t.some(x => x.includes('新しい版があります') && x.includes('読み直す')), 'new version toast ' + JSON.stringify(t));
    await p.click('.u435-un:has-text("読み直す")'); await p.waitForTimeout(1500);
    ok(await p.evaluate(() => document.querySelector('meta[name="gn-build"]').content) === 'zzzzzz', 'reload loads new version');
  } else {
    await p.evaluate(() => GNCheckVersion()); await p.waitForTimeout(800);
    ok(!(await p.evaluate(() => [...document.querySelectorAll('.u435-t')].some(e => e.textContent.includes('新しい版があります')))), 'no toast when same version');
  }
  await ctx.close(); }
 console.log(log.join('\n')); await b.close(); })();
