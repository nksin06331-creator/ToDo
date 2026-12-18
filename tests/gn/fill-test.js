const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const s = fs.readFileSync(__dirname + '/sample2.json', 'utf8'); const audit = fs.readFileSync(__dirname + '/../audit.js', 'utf8');
const gc = JSON.stringify([{title:'サンプル外部予定',all_day:false,start:'2026-12-16 10:00',end:'2026-12-16 11:00',location:''}].concat(Array.from({length:8},(_, i)=>({title:'サンプル'+i,all_day:false,start:'2026-12-15 0'+(i+1)+':00',end:'',location:''}))));
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
(async () => {
  const b = await chromium.launch();
  for (const [w, h] of [[1280, 860], [390, 844], [360, 740]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }); const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.clock.install({ time: new Date('2026-12-14T10:00:00') });
    await p.addInitScript(([s, g]) => { if (!sessionStorage.getItem('x')) { localStorage.setItem('gyomu-note.v1', s); localStorage.setItem('gyomu-note.gcal', g); sessionStorage.setItem('x', 1); } }, [s, gc]);
    await p.goto('file://' + ROOT + '/index.html'); await p.waitForTimeout(500);
    const n = await p.$$eval('#upList .cal-it', e => e.length);
    ok(n === (w > 767 ? 10 : 5), w + ' upcoming count (' + n + ')');
    ok((await p.textContent('#upList .up-more')).match(/ほか [16] 件/), w + ' more link');
    const pj = await p.$$eval('#pjList .pj-it b', e => e.map(x => x.textContent));
    ok(pj[0] === '見本：部品待ちの改造' && pj.length === 2, w + ' projects order');
    await p.click('#pjList .pj-it .bd b'); await p.waitForTimeout(400);
    ok(await p.evaluate(() => !!document.querySelector('.u273-kind') && document.querySelector('.u273-kind').offsetParent !== null), w + ' project opens detail');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.evaluate(() => { window.__o = []; window.open = u => { window.__o.push(u); return null; }; });
    await p.click('#upList .cal-it.src-gcal');
    ok((await p.evaluate(() => window.__o[0] || '')).includes('calendar.google.com/calendar/r/day/2026/12/15'), w + ' gcal opens google calendar');
    await p.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
    const r = JSON.parse(await p.evaluate(audit));
    ok(!r.horizontalOverflow && !r.smallTapTargets.length && !r.spacingOffGrid.length && !r.clippedText.length, w + ' audit today ' + JSON.stringify([r.smallTapTargets, r.spacingOffGrid, r.clippedText]));
    await p.evaluate(() => { location.hash = 'calendar'; }); await p.waitForTimeout(300);
    if (w === 1280) { const c = await p.$$eval('.cal-d[data-k="2026-12-15"] .ch', e => e.length); const m = await p.textContent('.cal-d[data-k="2026-12-15"] .mr'); ok(c === 4 && m.includes('ほか5件'), 'calendar cell shows 4 + more (' + c + ',' + m + ')'); }
    await p.evaluate(() => { location.hash = 'notes'; }); await p.waitForTimeout(300);
    ok((await p.textContent('.note-it small')).includes('1. 電源を切る'), w + ' note preview line');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + ' notes no overflow');
    if (w === 390) { await p.evaluate(() => { location.hash = 'today'; }); await p.waitForTimeout(300); await p.screenshot({ path: __dirname + '/shots/fill-390.png', fullPage: true }); }
    ok(!errs.length, w + ' no errors ' + errs.join('|')); await ctx.close();
  }
  await b.close(); console.log(log.join('\n'));
})();
