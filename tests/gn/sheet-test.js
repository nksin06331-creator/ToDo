const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright');
const fs = require('fs');
const { makeGas } = require('./gas-mock');
const PAGE = 'file://' + ROOT + '/index.html';
const EXEC = 'https://script.google.com/macros/s/TEST123/exec';
const sample = fs.readFileSync(__dirname + '/sample.json', 'utf8');
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
const gas = makeGas('' + ROOT + '/apps-script/Code.gs');
gas.ctx.setup();
const KEY = gas.props.KEY;
ok(/^[0-9a-f]{32}$/.test(KEY) && gas.logs.some(l => l.includes(KEY)), 'setup creates key and logs it');
ok(!gas.ss.getSheetByName('シート1') && gas.sheets.length === 8, 'setup creates 8 sheets and drops シート1');
let delay = 0, calls = 0;
async function route(ctx) {
  await ctx.route(EXEC, async r => {
    calls++;
    const body = r.request().postData();
    if (delay) await new Promise(f => setTimeout(f, delay));
    await r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }, body: gas.post(body) });
  });
}
const sheet = n => gas.ss.getSheetByName(n);
const rowsOf = n => sheet(n).rows.slice(1);
(async () => {
  const b = await chromium.launch();
  async function mk(seed, time, extra) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } });
    await route(ctx);
    const p = await ctx.newPage();
    if (time) await p.clock.install({ time: new Date(time) });
    p.on('pageerror', e => log.push('PAGEERROR ' + e.message));
    await p.addInitScript(([k, v, x]) => {
      if (sessionStorage.getItem('seeded')) return;
      if (v) localStorage.setItem(k, v);
      if (x) Object.keys(x).forEach(key => localStorage.setItem(key, x[key]));
      sessionStorage.setItem('seeded', '1');
    }, ['gyomu-note.v1', seed, extra]);
    await p.goto(PAGE + '#data'); await p.waitForTimeout(400);
    return { ctx, p };
  }
  const st = p => p.evaluate(() => GNSheet.info());
  const sync = async p => { await p.evaluate(() => GNSheet.syncNow()); await p.waitForTimeout(150); };
  const D = p => p.evaluate(() => JSON.parse(GN.snapshot()));

  // A: sample data, connect
  const A = await mk(sample);
  ok(await A.p.locator('#sheetForm').isVisible(), 'form shown when not connected');
  ok(await A.p.locator('#syncBtn').isHidden(), 'header pill hidden when not connected');
  await A.p.fill('#sheetUrl', 'https://example.com/x'); await A.p.fill('#sheetKey', 'abc'); await A.p.click('#sheetConnect'); await A.p.waitForTimeout(200);
  ok((await A.p.textContent('#sheetSt')).includes('URL の形が違います'), 'bad URL rejected');
  await A.p.fill('#sheetUrl', EXEC); await A.p.fill('#sheetKey', 'wrong'); await A.p.click('#sheetConnect'); await A.p.waitForTimeout(400);
  ok((await A.p.textContent('#sheetSt')).includes('合言葉が違います'), 'wrong key message');
  ok(!(await st(A.p)).on, 'not connected after wrong key');
  await A.p.fill('#sheetKey', KEY); await A.p.click('#sheetConnect'); await A.p.waitForTimeout(800);
  let s = await st(A.p);
  ok(s.on && s.state === 'ok' && !s.dirty, 'A connected and synced: ' + JSON.stringify(s));
  ok(await A.p.locator('#sheetForm').isHidden(), 'form hidden after connect');
  ok((await A.p.textContent('#syncBtn')).includes('同期済み'), 'header pill says 同期済み');
  ok((await A.p.inputValue('#sheetKey')) === '', 'key field cleared after connect');
  let dA = await D(A.p);
  ok(rowsOf('タスク').length === dA.tasks.length && rowsOf('毎日のチェック').length === dA.routines.length && rowsOf('ノート').length === dA.notes.length && rowsOf('予定').length === dA.calendar_events.length, 'all items pushed to sheets');
  const dump = JSON.stringify(gas.sheets.map(x => x.rows));
  ok(!/attendance|password|パスワード/i.test(dump) && !dump.includes(JSON.parse(sample).attendance_login.password || 'zzzz'), 'no attendance data in sheet');
  ok(sheet('タスク').rows[0].join(',').startsWith('id,種類,名前,優先度,予定,期限,完了'), 'Japanese headers');
  const ckNote = dA.notes.find(n => n.type === 'checklist');
  if (ckNote) { const r = rowsOf('ノート').find(r => r[0] === ckNote.id); ok(r && r[9].includes('"items"'), 'checklist items stored in その他 column'); }

  // B: empty browser, connect → pulls
  const B = await mk('');
  await B.p.fill('#sheetUrl', EXEC); await B.p.fill('#sheetKey', KEY); await B.p.click('#sheetConnect'); await B.p.waitForTimeout(800);
  let dB = await D(B.p);
  ok(dB.tasks.length === dA.tasks.length && dB.notes.length === dA.notes.length && dB.routines.length === dA.routines.length, 'B pulled everything');
  const strip = d => JSON.stringify(d.tasks.map(t => [t.id, t.text, t.category, t.priority, t.scheduled_at, t.due, t.done, t.progress || '', t.line_code || '', t.machine_number || '', t.request_no || '', t.memo, t.order]).sort());
  ok(strip(dA) === strip(dB), 'B task fields equal A');
  ok(JSON.stringify((await D(B.p)).notes.find(n => n.id === ckNote.id).items) === JSON.stringify(ckNote.items), 'checklist items survive round trip');
  s = await st(B.p); ok(s.on && !s.dirty, 'B not dirty after pull');
  // second sync is a no-op: no changes sent
  await sync(A.p); s = await st(A.p); ok(!s.dirty, 'A still clean after idle sync');

  // edits on different items merge
  const t0 = dA.tasks[0].id, t1 = dA.tasks[1].id, t2 = dA.tasks[2].id, t3 = dA.tasks[3].id;
  await A.p.evaluate(id => GN.updateTask(id, { text: 'Aで変更' }), t0);
  await B.p.evaluate(id => GN.updateTask(id, { text: 'Bで変更' }), t1);
  ok((await st(A.p)).dirty, 'A dirty after edit');
  await sync(A.p); await sync(B.p); await sync(A.p);
  dA = await D(A.p); dB = await D(B.p);
  ok(dA.tasks.find(t => t.id === t1).text === 'Bで変更' && dB.tasks.find(t => t.id === t0).text === 'Aで変更', 'edits on different items merged both ways');
  // same item: newer wins
  await A.p.evaluate(id => GN.updateTask(id, { text: '古い方' }), t2);
  await sync(A.p);
  await new Promise(f => setTimeout(f, 1100));
  await B.p.evaluate(id => GN.updateTask(id, { text: '新しい方' }), t2);
  await sync(B.p); await sync(A.p);
  ok((await D(A.p)).tasks.find(t => t.id === t2).text === '新しい方', 'same item: newer edit wins');
  // auto sync after edit (3s debounce)
  await B.p.evaluate(id => GN.updateTask(id, { memo: '自動で送る' }), t2);
  await B.p.waitForTimeout(3600);
  ok(rowsOf('タスク').find(r => r[0] === t2)[11] === '自動で送る', 'edit auto-sent after a few seconds');
  // deletion
  await A.p.evaluate(id => GN.removeTask(id), t3);
  await sync(A.p);
  ok(rowsOf('タスク').find(r => r[0] === t3)[16] === true, 'delete marks 削除 in sheet');
  await sync(B.p);
  ok(!(await D(B.p)).tasks.some(t => t.id === t3), 'deletion reached B');
  await sync(A.p); ok(!(await D(A.p)).tasks.some(t => t.id === t3) && !(await st(A.p)).dirty, 'A stays clean after delete');
  // manual sheet edit via onEdit
  const sh = sheet('タスク'), ri = sh.rows.findIndex(r => r[0] === t0);
  sh.rows[ri][2] = 'シートで直接変更';
  gas.ctx.onEdit({ range: sh.getRange(ri + 1, 3) });
  ok(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(sh.rows[ri][15]), 'onEdit stamps 更新');
  sh.rows.push(['', 'タスク', 'シートで追加', '高', '', '2026-12-20', false]);
  gas.ctx.onEdit({ range: sh.getRange(sh.rows.length, 1, 1, 7) });
  ok(sh.rows[sh.rows.length - 1][0].length === 12, 'onEdit gives a new row an id');
  await sync(B.p);
  dB = await D(B.p);
  ok(dB.tasks.find(t => t.id === t0).text === 'シートで直接変更', 'manual sheet edit reached the app');
  const added = dB.tasks.find(t => t.text === 'シートで追加');
  ok(added && added.priority === '高' && added.due === '2026-12-20' && added.category === 'タスク', 'row added in sheet shows as task');
  ok(!(await st(B.p)).dirty, 'B clean after manual edits (normalize does not cause pushes)');
  // in-flight edit is kept
  delay = 1200;
  const pr = A.p.evaluate(() => GNSheet.syncNow());
  await A.p.waitForTimeout(300);
  await A.p.evaluate(id => GN.updateTask(id, { text: '送信中に変更' }), t1);
  await pr; await A.p.waitForTimeout(1500);
  delay = 0;
  ok((await D(A.p)).tasks.find(t => t.id === t1).text === '送信中に変更', 'edit made during a request is kept locally');
  await sync(A.p); await A.p.waitForTimeout(300);
  ok(rowsOf('タスク').find(r => r[0] === t1)[2] === '送信中に変更', 'and is sent on the next sync');
  // routines / notes / events / history
  const r0 = dA.routines[0].id;
  await A.p.evaluate(id => GN.updateRoutine(id, { checked: true }), r0);
  const n0 = await A.p.evaluate(() => GN.addNote('text').id);
  await A.p.evaluate(id => GN.updateNote(id, { title: '同期ノート' }), n0);
  const e0 = await A.p.evaluate(() => GN.addEvent('2026-12-24').id);
  await A.p.evaluate(id => GN.updateEvent(id, { title: '同期予定' }), e0);
  await A.p.evaluate(() => { GN.data().daily_history['2026-12-01'] = { completed: 2, total: 3 }; GN.save(); });
  await sync(A.p); await sync(B.p);
  dB = await D(B.p);
  ok(dB.routines.find(r => r.id === r0).checked === true, 'routine check synced');
  ok(dB.notes.some(n => n.title === '同期ノート') && dB.calendar_events.some(e => e.title === '同期予定'), 'note and event synced');
  ok(dB.daily_history['2026-12-01'] && dB.daily_history['2026-12-01'].completed === 2, 'history synced');
  await A.ctx.close(); await B.ctx.close();

  // cross-device reset: X checks at 08:45, Y (stale since yesterday) opens at 09:00
  const today = '2026-12-14';
  const X = await mk('', today + 'T08:40:00');
  await X.p.fill('#sheetUrl', EXEC); await X.p.fill('#sheetKey', KEY); await X.p.click('#sheetConnect'); await X.p.waitForTimeout(800);
  await X.p.clock.setFixedTime(new Date(today + 'T08:45:00'));
  await X.p.evaluate(id => GN.updateRoutine(id, { checked: true }), r0);
  await sync(X.p);
  const stale = JSON.parse(sample); stale.last_open_date = '2026-12-13'; stale.last_reset = '2026-12-13_2200';
  stale.routines.forEach(r => { r.checked = r.id === r0; });
  const Y = await mk(JSON.stringify(stale), today + 'T09:00:00', { 'gyomu-note.sheet': JSON.stringify({ url: EXEC, key: KEY, on: true }), 'gyomu-note.sheet-base': '{}' });
  await Y.p.waitForTimeout(800);
  // Y has stale base = {} (as if new). Choose path is not shown because cfg.on already set; it merges.
  let dY = await D(Y.p);
  ok(dY.routines.find(r => r.id === r0).checked === true, 'check made on another PC after 08:30 survives a later reset');
  const other = dY.routines.find(r => r.id !== r0);
  ok(other && other.checked === false, 'other routines are reset');
  await X.ctx.close(); await Y.ctx.close();

  // choice when both sides have data
  const own = JSON.parse(sample); own.tasks = [{ id: 'ownonly00001', text: 'このPCだけのタスク', category: 'タスク' }]; own.notes = []; own.routines = []; own.calendar_events = [];
  const C = await mk(JSON.stringify(own));
  await C.p.fill('#sheetUrl', EXEC); await C.p.fill('#sheetKey', KEY); await C.p.click('#sheetConnect'); await C.p.waitForTimeout(800);
  ok((await st(C.p)).state === 'choose' && (await C.p.textContent('#sheetSt')).includes('別のデータ'), 'choice shown when both have data');
  ok((await C.p.textContent('#syncBtn')).includes('確認が必要'), 'header pill asks for a choice');
  await C.p.screenshot({ path: __dirname + '/shots/sheet-choose.png' });
  await C.p.getByRole('button', { name: '両方を合わせる' }).click(); await C.p.waitForTimeout(800);
  let dC = await D(C.p);
  ok(dC.tasks.some(t => t.id === 'ownonly00001') && dC.tasks.some(t => t.id === t0), 'merge keeps both sides');
  ok(rowsOf('タスク').some(r => r[0] === 'ownonly00001'), 'merged local task reached sheet');
  // disconnect
  await C.p.getByRole('button', { name: '接続をやめる' }).click(); await C.p.waitForTimeout(300);
  ok(!(await st(C.p)).on && await C.p.locator('#sheetForm').isVisible() && await C.p.evaluate(() => !localStorage.getItem('gyomu-note.sheet')), 'disconnect clears settings and shows form');
  ok((await D(C.p)).tasks.length === dC.tasks.length, 'data kept after disconnect');
  await C.ctx.close();
  // "use sheet" choice and "replace with this browser" choice
  const E = await mk(JSON.stringify(own));
  await E.p.fill('#sheetUrl', EXEC); await E.p.fill('#sheetKey', KEY); await E.p.click('#sheetConnect'); await E.p.waitForTimeout(800);
  await E.p.getByRole('button', { name: 'スプレッドシートのデータを使う' }).click(); await E.p.waitForTimeout(800);
  const liveRows = rowsOf('タスク').filter(r => r[16] !== true).length;
  ok((await D(E.p)).tasks.length === liveRows, 'use-sheet takes the sheet as is');
  await E.ctx.close();
  const solo = JSON.parse(sample); solo.tasks = [{ id: 'solo00000001', text: 'これだけ残す', category: 'タスク' }];
  const F = await mk(JSON.stringify(solo));
  await F.p.fill('#sheetUrl', EXEC); await F.p.fill('#sheetKey', KEY); await F.p.click('#sheetConnect'); await F.p.waitForTimeout(800);
  await F.p.getByRole('button', { name: 'このブラウザのデータに置き換える' }).click(); await F.p.waitForTimeout(800);
  const live = rowsOf('タスク').filter(r => r[16] !== true);
  ok(live.length === 1 && live[0][0] === 'solo00000001', 'replace leaves only this browser\'s tasks live in sheet');
  ok((await D(F.p)).tasks.length === 1 && !(await st(F.p)).dirty, 'F clean after replace');
  // network error
  await F.ctx.unroute(EXEC); await F.ctx.route(EXEC, r => r.abort());
  await F.p.evaluate(id => GN.updateTask(id, { text: 'オフライン中' }), 'solo00000001');
  await sync(F.p); await F.p.waitForTimeout(200);
  ok((await st(F.p)).state === 'error' && (await F.p.textContent('#syncBtn')).includes('同期できません'), 'network error shown');
  await F.p.screenshot({ path: __dirname + '/shots/sheet-error.png' });
  await F.ctx.unroute(EXEC); await route(F.ctx);
  await sync(F.p); await F.p.waitForTimeout(200);
  ok((await st(F.p)).state === 'ok' && rowsOf('タスク').find(r => r[0] === 'solo00000001')[2] === 'オフライン中', 'recovers and sends after error');
  // html response (access not 全員)
  await F.ctx.unroute(EXEC); await F.ctx.route(EXEC, r => r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: '<html>Sign in</html>' }));
  await sync(F.p); await F.p.waitForTimeout(200);
  ok((await F.p.textContent('#sheetSt')).includes('全員'), 'html response explains access setting');
  await F.ctx.unroute(EXEC); await route(F.ctx); await sync(F.p);
  await F.p.screenshot({ path: __dirname + '/shots/sheet-on.png' });
  for (const w of [390, 360]) {
    await F.p.setViewportSize({ width: w, height: 800 }); await F.p.waitForTimeout(300);
    ok(!(await F.p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), w + ' no overflow when connected');
    await F.p.screenshot({ path: __dirname + `/shots/sheet-on-${w}.png` });
  }
  await F.ctx.close();
  const G = await mk('');
  await G.p.setViewportSize({ width: 390, height: 844 }); await G.p.waitForTimeout(300);
  ok(!(await G.p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), '390 no overflow with form');
  await G.p.screenshot({ path: __dirname + '/shots/sheet-form-390.png', fullPage: true });
  await G.p.setViewportSize({ width: 1280, height: 860 }); await G.p.waitForTimeout(300);
  await G.p.screenshot({ path: __dirname + '/shots/sheet-form-1280.png' });
  await G.ctx.close();
  await b.close();
  console.log(log.join('\n'));
  console.log('calls', calls, 'fails', log.filter(l => !l.startsWith('OK')).length);
})();
