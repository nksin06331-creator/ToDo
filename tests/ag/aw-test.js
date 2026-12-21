const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
const SHOT = process.argv[2] === 'shots';
(async () => { const b = await chromium.launch(); const errs = [];
  for (const page of ['index.html', 'v2/index.html']) {
    const P = page.startsWith('v2') ? 'v2 ' : 'v1 ';
    for (const [w, h, theme] of [[1280, 860, 'light'], [390, 844, 'dark']]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 800, isMobile: w < 800 }); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(P + e.message));
      const seed = fs.readFileSync(__dirname + '/sample.json', 'utf8');
      await p.addInitScript(([k, v, th]) => { if (!sessionStorage.getItem('s')) { localStorage.setItem(k, v); localStorage.setItem('gyomu-note.theme', th); localStorage.setItem('gyomu-note.v2hint', '1'); localStorage.setItem('gyomu-note.motion-hint', '1'); sessionStorage.setItem('s', '1'); } }, ['gyomu-note.v1', seed, theme]);
      await p.goto('file://' + ROOT + '/' + page + '#tasks'); await p.waitForTimeout(1200);
      const W = P + w + ' ';
      await p.click('#viewActs .btn-main'); await p.waitForTimeout(500);
      ok(await p.$eval('#addWin', e => !e.hidden) && await p.evaluate(() => document.activeElement.classList.contains('aw-in')), W + 'window opens, input focused');
      const n0 = await p.evaluate(() => GN.data().tasks.length);
      await p.keyboard.type('明日10時 センサー確認 高'); await p.waitForTimeout(200);
      const chips = await p.$$eval('.aw-chip', a => a.map(x => x.textContent));
      ok(chips[0] === 'タスク' && chips.some(c => /期限 /.test(c)) && chips.includes('優先度 高'), W + 'chips ' + JSON.stringify(chips));
      if (SHOT) await p.screenshot({ path: __dirname + '/shots/aw-' + P.trim() + '-' + w + '.png' });
      await p.keyboard.press('Enter'); await p.waitForTimeout(300);
      const t = await p.evaluate(() => GN.data().tasks.slice(-1)[0]);
      const tom = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return GN.ymd(d); });
      ok(await p.evaluate(() => GN.data().tasks.length) === n0 + 1 && t.text === 'センサー確認' && t.priority === '高' && t.due === tom && !t.scheduled_at, W + 'task added (due only) ' + JSON.stringify([t.text, t.priority, t.scheduled_at]));
      ok(await p.$eval('.aw-in', e => e.value) === '' && await p.$$eval('.aw-done li', a => a.length) === 1 && !(await p.$eval('#addWin', e => e.hidden)), W + 'stays open, cleared, done list');
      await p.keyboard.type('予定 明日14時 打ち合わせ'); await p.waitForTimeout(200);
      ok(await p.$eval('#addWin .u039-tab[aria-selected="true"]', e => e.textContent) === '予定', W + 'auto type 予定');
      await p.keyboard.press('Enter'); await p.waitForTimeout(300);
      const ev = await p.evaluate(() => GN.data().calendar_events.slice(-1)[0]);
      ok(ev.title === '打ち合わせ' && ev.start_at === tom + ' 14:00', W + 'event added ' + JSON.stringify(ev));
      await p.keyboard.type('案件 L-01 M-101 R-0009 コンベア調整 金曜まで'); await p.waitForTimeout(200);
      ok(await p.$eval('#addWin .u039-tab[aria-selected="true"]', e => e.textContent) === '案件', W + 'auto type 案件');
      await p.keyboard.press('Enter'); await p.waitForTimeout(300);
      const pj = await p.evaluate(() => GN.data().tasks.slice(-1)[0]);
      ok(pj.category === '案件' && pj.text === 'コンベア調整' && pj.line_code === 'L-01' && pj.machine_number === 'M-101' && pj.request_no === 'R-0009' && !!pj.due, W + 'project fields ' + JSON.stringify([pj.text, pj.line_code, pj.machine_number, pj.request_no, pj.due]));
      // manual override of a field
      await p.keyboard.type('見本：報告 明日'); await p.waitForTimeout(150);
      await p.fill('.aw-set [data-k="priority"]', '').catch(() => {}); await p.selectOption('.aw-set [data-k="priority"]', '低'); await p.dispatchEvent('.aw-set [data-k="priority"]', 'input');
      await p.focus('.aw-in'); await p.keyboard.type(' 高'); await p.waitForTimeout(150);
      ok(await p.$eval('.aw-set [data-k="priority"]', e => e.value) === '低', W + 'touched field not overwritten');
      await p.keyboard.press('Shift+Enter'); await p.waitForTimeout(900);
      ok(await p.$eval('#addWin', e => e.hidden) && await p.$eval('.u273.is-open', () => true).catch(() => false), W + 'Shift+Enter opens panel');
      await p.keyboard.press('Escape'); await p.waitForTimeout(500);
      // N key / Esc
      await p.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
      await p.evaluate(() => GN.emit('gn:new')); await p.waitForTimeout(400);
      ok(await p.$eval('#addWin', e => !e.hidden), W + 'gn:new opens');
      await p.keyboard.press('Escape'); await p.waitForTimeout(400);
      ok(await p.$eval('#addWin', e => e.hidden), W + 'Esc closes');
      // timeline click
      if (w > 800) {
        await p.goto('file://' + ROOT + '/' + page + '#today'); await p.waitForTimeout(900);
        const lb = await p.$('#dayLine .lanes'); const r = await lb.boundingBox();
        await p.mouse.click(r.x + r.width - 6, r.y + r.height - 4); await p.waitForTimeout(400);
        ok(await p.$eval('#addWin', e => !e.hidden) && await p.$eval('#addWin .u039-tab[aria-selected="true"]', e => e.textContent) === '予定' && /\d\d:\d\d/.test(await p.$eval('.aw-set [data-k="time"]', e => e.value)), W + 'timeline click opens 予定 with time');
        await p.keyboard.press('Escape'); await p.waitForTimeout(300);
        await p.goto('file://' + ROOT + '/' + page + '#calendar'); await p.waitForTimeout(900);
        const cd = await p.$('.cal-d[data-k]:not(.is-out)') || await p.$('.cal-d[data-k]'); const k = await cd.getAttribute('data-k'); await cd.dblclick(); await p.waitForTimeout(400);
        ok(await p.$eval('.aw-set [data-k="date"]', e => e.value) === k, W + 'calendar dblclick opens with date');
        await p.keyboard.press('Escape'); await p.waitForTimeout(300);
        // typing cost with IME-like events
        await p.goto('file://' + ROOT + '/' + page + '#tasks'); await p.waitForTimeout(900);
        await p.click('#v-tasks .u014-row[data-tid] .u014-main'); await p.waitForTimeout(700);
        const cost = await p.evaluate(() => { const i = document.querySelector('.u273 [data-k="text"]'); const t = performance.now(); for (let k = 0; k < 20; k++) { i.value += 'a'; i.dispatchEvent(new Event('input', { bubbles: true })); } return (performance.now() - t) / 20; });
        ok(cost < 1, W + 'panel keystroke cost ms ' + cost.toFixed(2));
      } else {
        const ov = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        ok(!ov, W + 'no overflow');
      }
      await ctx.close();
    }
  }
  console.log(log.join('\n')); console.log('errors', errs.length, errs.slice(0, 5)); await b.close();
})();
