const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright');
const fs = require('fs');
const URL = 'file://' + ROOT + '/v2/index.html';
const OUT = __dirname + '/shots/';
fs.mkdirSync(OUT, { recursive: true });
const sample = fs.readFileSync(__dirname + '/sample.json', 'utf8');
const audit = fs.readFileSync(__dirname + '/../audit.js', 'utf8');
const T = new Date('2026-12-14T10:00:00');
const log = [];
const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
(async () => {
  const b = await chromium.launch();
  async function mk(w, h, seed) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    await p.clock.install({ time: T });
    p.on('pageerror', e => log.push('PAGEERROR ' + w + ': ' + e.message));
    if (seed !== undefined) await p.addInitScript(([k, v]) => { if (!sessionStorage.getItem('seeded')) { if (v) localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); } }, ['gyomu-note.v1', seed]);
    await p.goto(URL); await p.waitForTimeout(600);
    return { ctx, p };
  }
  // 1280 all views
  for (const [w, h] of [[1280, 860], [390, 844], [360, 740]]) {
    const { ctx, p } = await mk(w, h, sample);
    for (const v of ['today', 'tasks', 'projects', 'calendar', 'notes', 'history', 'data']) {
      await p.evaluate(v => location.hash = v, v); await p.waitForTimeout(500);
      await p.screenshot({ path: OUT + `${v}-${w}.png`, fullPage: true });
      const of = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      ok(!of, `${w} ${v} no horizontal overflow`);
      if (w === 390) fs.writeFileSync(OUT + `audit-${v}.json`, await p.evaluate(audit));
    }
    await ctx.close();
  }
  // interactions at 1280
  const { ctx, p } = await mk(1280, 860, sample);
  const d = () => p.evaluate(() => JSON.parse(localStorage.getItem('gyomu-note.v1')));
  let data = await d();
  ok(!('attendance_login' in data) && !('attendance_records' in data), 'attendance data stripped');
  ok(data.routines.every(r => !r.checked), 'routines reset on new day (roll)');
  ok(data.last_reset === '2026-12-14_0830', 'last_reset key = ' + data.last_reset);
  ok(JSON.stringify(data.daily_history['2026-12-13']) === '{"completed":2,"total":3}', 'history for prev day ' + JSON.stringify(data.daily_history));
  // check a routine
  await p.locator('#routineBox .u014-ck').first().click(); await p.waitForTimeout(700);
  data = await d(); ok(data.routines[0].checked, 'routine checked');
  // advance clock to 22:01 → reset
  await p.clock.fastForward('12:01:00'); await p.waitForTimeout(500);
  data = await d(); ok(!data.routines[0].checked && data.last_reset === '2026-12-14_2200', '22:00 reset: ' + data.last_reset);
  ok(data.daily_history['2026-12-14'] && data.daily_history['2026-12-14'].completed === 1, '22:00 history recorded ' + JSON.stringify(data.daily_history['2026-12-14']));
  await ctx.close();

  const s2 = await mk(1280, 860, sample); const q = s2.p;
  const d2 = () => q.evaluate(() => JSON.parse(localStorage.getItem('gyomu-note.v1')));
  // today list contains only undone タスク, sorted: t1(12/12) first
  const firstToday = await q.locator('#todayList .u014-t').first().textContent();
  ok(firstToday.includes('発注書'), 'today first = overdue task: ' + firstToday);
  ok(await q.locator('#todayList .u014-row').count() === 4, 'today list count 4 = ' + await q.locator('#todayList .u014-row').count());
  // quick add
  await q.fill('#quickText', 'クイック追加テスト'); await q.press('#quickText', 'Enter'); await q.waitForTimeout(300);
  let dd = await d2(); let qa = dd.tasks.find(t => t.text === 'クイック追加テスト');
  ok(qa && qa.due === '2026-12-14' && qa.priority === '中' && qa.category === 'タスク', 'quick add');
  // complete t2 via checkbox and undo
  await q.locator('#todayList .u014-row', { hasText: '会議資料' }).locator('.u014-ck').click(); await q.waitForTimeout(700);
  dd = await d2(); ok(dd.tasks.find(t => t.id === 't2').done && dd.tasks.find(t => t.id === 't2').completed_at, 'complete t2');
  await q.locator('.u435-un:visible').last().click(); await q.waitForTimeout(300);
  dd = await d2(); ok(!dd.tasks.find(t => t.id === 't2').done, 'undo complete t2');
  // open task panel and edit priority + schedule
  await q.locator('#todayList .u014-main', { hasText: '会議資料' }).click(); await q.waitForTimeout(600);
  await q.screenshot({ path: OUT + 'panel-task-1280.png' });
  await q.selectOption('.u273-pg [data-k="priority"]', '高');
  await q.evaluate(([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, ['.u273-pg [data-k="sd"]', '2026-12-15']); await q.evaluate(([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, ['.u273-pg [data-k="st"]', '09:30']); await q.waitForTimeout(200);
  await q.fill('.u273-pg [data-k="memo"]', 'jk テスト'); 
  await q.waitForTimeout(800); dd = await d2(); let t2 = dd.tasks.find(t => t.id === 't2');
  ok(t2.priority === '高' && t2.scheduled_at === '2026-12-15 09:30' && t2.memo === 'jk テスト', 'panel edit task: ' + t2.priority + ' ' + t2.scheduled_at);
  ok(await q.locator('.u273.is-open').count() === 1, 'panel still open after typing jk');
  await q.keyboard.press('Escape'); await q.waitForTimeout(500);
  // projects: drag p2 to 完了 column
  await q.evaluate(() => location.hash = 'projects'); await q.waitForTimeout(400);
  const card = q.locator('.u255-cd[data-id="p2"]'), col = q.locator('.u255-col[data-c="3"]');
  const cb = await card.boundingBox(), tb = await col.boundingBox();
  await q.mouse.move(cb.x + 20, cb.y + 20); await q.mouse.down(); await q.mouse.move(cb.x + 40, cb.y + 30, { steps: 3 });
  await q.mouse.move(tb.x + 40, tb.y + 60, { steps: 10 }); await q.mouse.up(); await q.waitForTimeout(600);
  dd = await d2(); let p2 = dd.tasks.find(t => t.id === 'p2');
  ok(p2.progress === '完了' && p2.done && p2.progress_before_done === '取り掛かり前', 'drag p2 to 完了: ' + p2.progress);
  await q.screenshot({ path: OUT + 'projects-drag-1280.png' });
  // history: uncheck p2 restores progress
  await q.evaluate(() => location.hash = 'history'); await q.waitForTimeout(400);
  await q.locator('#histList .u014-row', { hasText: 'センサー交換' }).locator('.u014-ck').click(); await q.waitForTimeout(700);
  dd = await d2(); p2 = dd.tasks.find(t => t.id === 'p2');
  ok(!p2.done && p2.progress === '取り掛かり前', 'history uncheck restores progress: ' + p2.progress);
  // projects: keyboard move p1 right → 手待ち中
  await q.evaluate(() => location.hash = 'projects'); await q.waitForTimeout(400);
  await q.locator('.u255-cd[data-id="p1"]').focus(); await q.keyboard.press('ArrowRight'); await q.waitForTimeout(300);
  dd = await d2(); ok(dd.tasks.find(t => t.id === 'p1').progress === '手待ち中', 'keyboard move p1');
  // open project panel, edit line code
  await q.locator('.u255-cd[data-id="p1"]').click(); await q.waitForTimeout(600);
  await q.screenshot({ path: OUT + 'panel-project-1280.png' });
  await q.fill('.u273-pg [data-k="machine_number"]', 'M-999'); await q.selectOption('.u273-pg [data-k="progress"]', '取り掛かり中'); await q.waitForTimeout(200);
  await q.waitForTimeout(500); dd = await d2(); let p1 = dd.tasks.find(t => t.id === 'p1');
  ok(p1.machine_number === 'M-999' && p1.progress === '取り掛かり中', 'project panel edit');
  await q.keyboard.press('Escape'); await q.waitForTimeout(400);
  // search projects
  await q.fill('#projQ', 'm-205'); await q.waitForTimeout(200);
  ok(await q.locator('.u255-cd:visible').count() === 1, 'project search by machine number');
  await q.fill('#projQ', '');
  // new project, empty, close → removed
  await q.locator('#viewActs .btn-main').click(); await q.waitForTimeout(500);
  ok(await q.$eval('#addWin .u039-tab[aria-selected="true"]', e => e.textContent) === '案件', 'plus on projects opens add window as 案件');
  await q.keyboard.press('Escape'); await q.waitForTimeout(400);
  dd = await d2(); ok(dd.tasks.filter(t => t.category === '案件').length === 4, 'closing add window adds nothing');
  // tasks filter
  await q.evaluate(() => location.hash = 'tasks'); await q.waitForTimeout(400);
  await q.locator('.u039-tab[data-f="over"]').click(); await q.waitForTimeout(300);
  ok(await q.locator('#taskList .u014-row').count() === 1, 'filter overdue = 1');
  await q.screenshot({ path: OUT + 'tasks-over-1280.png' });
  await q.locator('.u039-tab[data-f="none"]').click(); await q.waitForTimeout(300);
  ok(await q.locator('#taskList .u014-row').count() === 1, 'filter none = 1');
  // calendar: select 15th shows p1 schedule & t2 schedule
  await q.evaluate(() => location.hash = 'calendar'); await q.waitForTimeout(400);
  await q.locator('.cal-d[data-k="2026-12-15"]').click(); await q.waitForTimeout(200);
  const items = await q.locator('#calItems .cal-it').allTextContents();
  ok(items.length === 2, 'calendar 12/15 items: ' + items.join(' | '));
  await q.locator('#calAdd').click(); await q.waitForTimeout(500);
  await q.keyboard.type('テスト予定'); await q.evaluate(([s, v]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, ['.aw-set [data-k="time"]', '08:00']); await q.focus('.aw-in'); await q.keyboard.press('Enter'); await q.waitForTimeout(300);
  await q.keyboard.press('Escape'); await q.waitForTimeout(400);
  dd = await d2(); ok(dd.calendar_events.some(e => e.title === 'テスト予定' && e.start_at === '2026-12-15 08:00'), 'add calendar event');
  ok((await q.locator('#calItems .cal-it').first().textContent()).includes('テスト予定'), 'event sorted first by time');
  await q.screenshot({ path: OUT + 'calendar-sel-1280.png' });
  await q.locator('#calNext').click(); await q.waitForTimeout(200);
  ok((await q.textContent('#calMonth')) === '2027年1月', 'next month');
  // notes
  await q.evaluate(() => location.hash = 'notes'); await q.waitForTimeout(400);
  await q.locator('.note-it', { hasText: '持ち物' }).click(); await q.waitForTimeout(300);
  await q.fill('.u014-add input', 'ヘルメット'); await q.press('.u014-add input', 'Enter'); await q.waitForTimeout(300);
  dd = await d2(); ok(dd.notes.find(n => n.id === 'n2').items.length === 3, 'checklist item added');
  ok(await q.evaluate(() => document.activeElement.closest('.u014-add') !== null), 'focus kept in add input');
  await q.locator('#viewActs .btn-main').click(); await q.waitForTimeout(300);
  await q.keyboard.type('新しいノート'); await q.locator('#noteEd textarea').fill('本文です'); await q.waitForTimeout(200);
  await q.waitForTimeout(500); dd = await d2(); ok(dd.notes.some(n => n.title === '新しいノート' && n.body === '本文です' && n.type === 'text'), 'new text note');
  await q.locator('[data-a="pin"]').click(); await q.waitForTimeout(200);
  ok((await q.getAttribute('[data-a="pin"]', 'aria-pressed')) === 'true', 'pin toggles');
  await q.screenshot({ path: OUT + 'notes-edit-1280.png' });
  // delete a note via dialog
  await q.locator('[data-a="del"]').click(); await q.waitForTimeout(400);
  await q.screenshot({ path: OUT + 'delete-dialog-1280.png' });
  await q.locator('.u436-ok').click(); await q.waitForTimeout(1900);
  dd = await d2(); ok(!dd.notes.some(n => n.title === '新しいノート'), 'note deleted');
  // export json
  await q.evaluate(() => location.hash = 'data'); await q.waitForTimeout(300);
  const [dl] = await Promise.all([q.waitForEvent('download'), q.click('#exportJson')]);
  const exp = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  ok(exp.tasks.length && exp.routines.length === 3 && !exp.attendance_login, 'export json ok, name ' + dl.suggestedFilename());
  // import bad then good (old taskboard format)
  await q.setInputFiles('.u032-file', __dirname + '/../bad.json'); await q.waitForTimeout(1200);
  ok(await q.locator('.u032-row.fail').count() === 1, 'bad import fails: ' + await q.locator('.u032-row small').first().textContent());
  fs.writeFileSync(__dirname + '/old.json', JSON.stringify({ format: 'taskboard', version: 1, tasks: [{ id: 'a', title: '旧ボードの見本', status: 'doing', due: '2026-12-20', tag: '設備', memo: 'メモ', created: '2026-12-01' }] }));
  await q.setInputFiles('.u032-file', __dirname + '/old.json'); await q.waitForTimeout(1200);
  { const hb = await q.$('#holdBox .u003-btn'); const bb = await hb.boundingBox(); await q.mouse.move(bb.x + 20, bb.y + 20); await q.mouse.down(); await q.waitForTimeout(1600); await q.mouse.up(); await q.waitForTimeout(400); }
  dd = await d2(); ok(dd.tasks.length === 1 && dd.tasks[0].memo.includes('タグ：設備'), 'import old taskboard format');
  await q.screenshot({ path: OUT + 'data-import-1280.png' });
  await s2.ctx.close();

  // migration from taskboard.v1 + empty state
  const ctx3 = await b.newContext({ viewport: { width: 1280, height: 860 } }); const r = await ctx3.newPage();
  r.on('pageerror', e => log.push('PAGEERROR mig: ' + e.message));
  await r.addInitScript(() => { if (!sessionStorage.getItem('s')) { localStorage.setItem('taskboard.v1', JSON.stringify({ format: 'taskboard', version: 1, tasks: [{ id: 'x', title: '移行テスト', status: 'done', due: '', tag: '', memo: '', created: '2026-12-01' }] })); sessionStorage.setItem('s', 1); } });
  await r.goto(URL); await r.waitForTimeout(500);
  const m = await r.evaluate(() => JSON.parse(localStorage.getItem('gyomu-note.v1')));
  ok(m && m.tasks[0].text === '移行テスト' && m.tasks[0].done, 'migrate taskboard.v1');
  await ctx3.close();
  const ctx4 = await b.newContext({ viewport: { width: 1280, height: 860 } }); const e4 = await ctx4.newPage();
  e4.on('pageerror', e => log.push('PAGEERROR empty: ' + e.message));
  await e4.goto(URL); await e4.waitForTimeout(500);
  await e4.screenshot({ path: OUT + 'empty-1280.png' });
  ok(await e4.locator('.u440').count() === 1, 'empty state shown');
  await e4.locator('.u440-go').click(); await e4.waitForTimeout(1400);
  ok(await e4.evaluate(() => !document.getElementById('addWin').hidden), 'empty state opens add window');
  await ctx4.close();
  await b.close();
  console.log(log.join('\n'));
})();
