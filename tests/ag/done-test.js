/* 2026-12-22：タスクは期日だけ・予定に完了の丸・今日が全部済んだら演出（中身はすべて見本） */
const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const seed = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8'));
const ld = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
(async () => { const b = await chromium.launch(); const errs = [];
  for (const w of [1280, 390]) {
    const P = w + ' ';
    const s = JSON.parse(JSON.stringify(seed));
    s.tasks.forEach(t => { if (t.category !== '案件') t.done = true; });
    s.tasks.push({ id: 'zz1', text: '見本：予定日だけのタスク', category: 'タスク', priority: '中', scheduled_at: ld(2) + ' 10:00', due: '', done: false, memo: '', created_at: ld(-1) + 'T09:00:00', completed_at: '' });
    s.tasks.push({ id: 'zz2', text: '見本：今日が期日のタスク', category: 'タスク', priority: '中', scheduled_at: '', due: ld(0), done: false, memo: '', created_at: ld(-1) + 'T09:00:00', completed_at: '' });
    s.calendar_events = (s.calendar_events || []).filter(e => !e.start_at || e.start_at.slice(0, 10) !== ld(0));
    s.calendar_events.push({ id: 'ev9', title: '見本：今日の打合せ', start_at: ld(0) + ' 15:00', details: '', created_at: ld(-1) + 'T09:00:00' });
    const p = await b.newPage({ viewport: { width: w, height: 900 } }); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(v => { if (!sessionStorage.getItem('s')) { localStorage.setItem('gyomu-note.v1', v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', '1'); } }, JSON.stringify(s));
    await p.goto('file://' + ROOT + '/index.html#calendar'); await p.waitForTimeout(1500);
    ok(await p.evaluate(d => { const t = GN.find('zz1'); return !t.scheduled_at && t.due === d; }, ld(2)), P + 'task schedule moved to due');
    ok(await p.evaluate(() => { const t = GN.addTask('タスク', { text: 'x', scheduled_at: '2030-01-02 09:00' }); const r = !t.scheduled_at && t.due === '2030-01-02'; GN.removeTask(t.id); return r; }), P + 'new task keeps due only');
    ok(await p.evaluate(() => { const t = GN.projects()[0]; GN.updateTask(t.id, { scheduled_at: '2030-01-03 09:00' }); return GN.find(t.id).scheduled_at === '2030-01-03 09:00'; }), P + 'project keeps 工事予定日');
    // calendar: done circle on event
    await p.evaluate(d => { const k = d; document.querySelector('.cal-d[data-k="' + k + '"]').click(); }, ld(0)); await p.waitForTimeout(600);
    const row = '#calItems .cal-row:has(.cal-it[data-tip="event"])';
    ok(await p.locator(row).count() >= 1, P + 'event row has a done circle');
    // finish the last task first, then the event → celebrate
    await p.evaluate(() => GN.toggleTask('zz2', true)); await p.waitForTimeout(300);
    ok(await p.$eval('#v2Win', e => e.hidden || !e.classList.contains('done')), P + 'no celebration while the event is open');
    await p.evaluate(() => { const w = document.getElementById('v2Win'); w.hidden = true; w.classList.remove('done'); });
    await p.click(row + ' .cal-ck'); await p.waitForTimeout(700);
    ok(await p.evaluate(() => !!GN.data().calendar_events.find(e => e.id === 'ev9').done), P + 'event marked done');
    ok(await p.$eval('#v2Win', e => !e.hidden && e.classList.contains('done')), P + 'celebration when everything today is done');
    ok(await p.$eval('#calItems .cal-row:has(.cal-it[data-tip="event"])', e => e.classList.contains('is-done')), P + 'event row shows done');
    // detail panels
    await p.evaluate(() => location.hash = 'tasks'); await p.waitForTimeout(500);
    await p.evaluate(() => document.dispatchEvent(new CustomEvent('gn:open', { detail: { kind: 'task', id: 'zz1' } }))); await p.waitForTimeout(600);
    ok(await p.$$eval('.u273 [data-k="sd"]', a => a.length === 0) && await p.$$eval('.u273 [data-k="due"]', a => a.length > 0), P + 'task panel has due only');
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await p.evaluate(() => GNAdd && GNAdd.open && GNAdd.open({ type: 'タスク' })); await p.waitForTimeout(500);
    ok(await p.$$eval('#addWin [data-k="sdate"]', a => a.length === 0) && await p.$$eval('#addWin [data-k="due"]', a => a.length === 1), P + 'add window: task has due only');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.close();
  }
  ok(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
  await b.close(); console.log(log.join('\n'));
})();
