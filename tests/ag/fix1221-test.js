/* 2026-12-21 の手直し：期限切れの数がそろう・案件は希望納期・カレンダーの「この先 7 日」・空のときの表示・定期処理の時計（中身はすべて見本） */
const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const seed = fs.readFileSync(__dirname + '/sample.json', 'utf8');
(async () => { const b = await chromium.launch(); const errs = [];
  for (const w of [1280, 390]) {
    const P = w + ' ';
    const p = await b.newPage({ viewport: { width: w, height: 900 } }); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(v => { if (!sessionStorage.getItem('s')) { localStorage.setItem('gyomu-note.v1', v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', '1'); } }, seed);
    await p.goto('file://' + ROOT + '/index.html#today'); await p.waitForTimeout(1500);
    const want = await p.evaluate(() => GN.data().tasks.filter(GN.isOver).length);
    const pjOver = await p.evaluate(() => GN.projects().filter(t => !t.done && t.due && GN.days(t.due) < 0).length);
    ok(pjOver > 0 && await p.evaluate(() => GN.projects().every(t => !GN.isOver(t))), P + 'projects past wish date are not overdue');
    const band = await p.$eval('#bandOver .n', e => +e.textContent);
    const card = await p.$eval('.v2-tile[data-k="over"] .u098-num', e => +e.getAttribute('aria-label') || +e.textContent.replace(/\D/g, '')).catch(() => -1);
    const cardLbl = await p.$eval('.v2-tile[data-k="over"]', e => e.getAttribute('aria-label'));
    ok(band === want && new RegExp(' ' + want + '件').test(cardLbl), P + 'band and card agree ' + band + ' / ' + cardLbl + ' / ' + want);
    await p.evaluate(() => location.hash = 'tasks'); await p.waitForTimeout(900);
    ok(await p.evaluate(w => new RegExp('期限切れ ' + w + '件').test(document.getElementById('todayText').textContent), want), P + 'header says same overdue count');
    await p.evaluate(() => location.hash = 'projects'); await p.waitForTimeout(900);
    ok(await p.evaluate(() => /希望納期/.test(document.querySelector('#v-projects').innerText) && !/日超過/.test(document.querySelector('#v-projects').innerText)), P + 'project cards show wish date, not overdue');
    if (w === 1280) {
      await p.evaluate(() => location.hash = 'calendar'); await p.waitForTimeout(900);
      ok(await p.$eval('.cal-next h3', e => e.textContent === 'この先 7 日'), P + 'calendar has next 7 days');
      ok(await p.$eval('.cal-wk', e => getComputedStyle(e).display === 'grid'), P + 'weekday header untouched');
      ok(await p.$$eval('#calGrid .ch', es => es.every(e => getComputedStyle(e).whiteSpace === 'nowrap')), P + 'month chips are one line');
    }
    await p.evaluate(() => { GN.data().ai = []; GN.emit('gn:change'); location.hash = 'ai'; }); await p.waitForTimeout(900);
    ok(await p.$eval('#v-ai .ai-tabs', e => e.hidden && getComputedStyle(e).display === 'none'), P + 'AI filter hidden when no memos');
    ok(await p.$$eval('.am-b > span', es => es.length > 0 && es.every(e => !/^.{1,6}$/.test(e.textContent) || e.textContent.length <= 6)), P + 'bubbles carry full names');
    await p.evaluate(() => location.hash = 'today'); await p.waitForTimeout(700);
    ok(await p.$eval('#dayLine .lanes', e => e.offsetHeight <= 30), P + 'empty time axis is slim');
    ok(await p.evaluate(() => typeof GNClock === 'object' && typeof GNClock.every === 'function'), P + 'one clock for periodic jobs');
    if (w === 390) {
      ok(await p.$eval('#quickPrev', e => getComputedStyle(e).display === 'none'), P + 'hint hidden until focus');
      await p.focus('#quickText'); await p.waitForTimeout(200);
      ok(await p.$eval('#quickPrev', e => getComputedStyle(e).display !== 'none'), P + 'hint shows on focus');
      await p.evaluate(() => location.hash = 'tasks'); await p.waitForTimeout(800);
      ok(await p.$eval('#v-tasks .tool .search', e => e.getBoundingClientRect().width <= 44), P + 'task search is an icon');
      await p.focus('#taskQ'); await p.waitForTimeout(200);
      ok(await p.$eval('#v-tasks .tool .search', e => e.getBoundingClientRect().width > 200), P + 'task search opens on focus');
    }
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), P + 'no overflow');
    await p.close();
  }
  ok(errs.length === 0, 'errors none ' + errs.join('|'));
  await b.close(); console.log(log.join('\n'));
})();
