const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright');
const fs = require('fs');
const d = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8'));
d.notes[0].body = Array.from({length: 80}, (_, i) => (i+1) + '. 見本の行').join('\n');
const sample = JSON.stringify(d);
const gc = JSON.stringify([{title:'サンプル外部予定',all_day:false,start:'2026-12-16 10:00',end:'2026-12-16 11:00',location:''}]);
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
(async () => {
  const b = await chromium.launch();
  for (const [w,h] of [[1280,860],[390,844],[360,740]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.clock.install({ time: new Date('2026-12-14T10:00:00') });
    await p.addInitScript(([s, g]) => { if (!sessionStorage.getItem('x')) { localStorage.setItem('gyomu-note.v1', s); localStorage.setItem('gyomu-note.gcal', g); sessionStorage.setItem('x', 1); } }, [sample, gc]);
    await p.goto('file://' + ROOT + '/index.html#calendar'); await p.waitForTimeout(500);
    const bg = sel => p.evaluate(s => { const e = document.querySelector(s); return e && getComputedStyle(e).backgroundColor; }, sel);
    if (w === 1280) {
      ok(await bg('.cal-d .ch.src-gcal') === 'rgb(211, 249, 216)', 'gcal chip green by default');
      ok(await bg('.cal-d .ch.src-task') === 'rgb(255, 255, 255)', 'task chip white by default');
      await p.click('#colorSet .u044-q'); await p.waitForTimeout(700);
      await p.click('[aria-label="タスクの色"] [aria-label="青"]');
      ok(await bg('.cal-d .ch.src-task') === 'rgb(208, 235, 255)', 'task chip turns blue');
      await p.keyboard.press('ArrowRight');
      ok(await bg('.cal-d .ch.src-task') === 'rgb(255, 243, 191)', 'arrow key moves to yellow');
      await p.reload(); await p.waitForTimeout(400);
      ok(await bg('.cal-d .ch.src-task') === 'rgb(255, 243, 191)', 'color kept after reload');
      await p.click('#colorSet .u044-q'); await p.waitForTimeout(700);
      await p.click('#colorReset');
      ok(await bg('.cal-d .ch.src-task') === 'rgb(255, 255, 255)', 'reset to defaults');
      await p.click('.cal-d[data-k="2026-12-16"]');
      ok(await bg('.cal-it.src-gcal') === 'rgb(211, 249, 216)', 'day list item colored');
    }
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + ' calendar no overflow');
    await p.evaluate(() => { location.hash = 'notes'; }); await p.waitForTimeout(300);
    await p.click('.note-it'); await p.waitForTimeout(300);
    const t = await p.evaluate(() => { const ta = document.querySelector('#noteEd textarea'); return { h: ta.clientHeight, sh: ta.scrollHeight }; });
    ok(t.sh <= t.h + 2 && t.h > 1500, w + ' long note fully visible (' + t.h + 'px)');
    await p.focus('#noteEd textarea'); await p.keyboard.press('End'); await p.keyboard.press('Control+End'); await p.keyboard.type('\n追加行');
    const t2 = await p.evaluate(() => { const ta = document.querySelector('#noteEd textarea'); return ta.scrollHeight <= ta.clientHeight + 2; });
    ok(t2, w + ' grows while typing');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), w + ' notes no overflow');
    if (w === 390) { await p.evaluate(() => { location.hash = 'calendar'; }); await p.waitForTimeout(300); await p.screenshot({ path: __dirname + '/shots/color-390.png', fullPage: true }); }
    ok(!errs.length, w + ' no page errors ' + errs.join('|'));
    await ctx.close();
  }
  await b.close(); console.log(log.join('\n'));
})();
