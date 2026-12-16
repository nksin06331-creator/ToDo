const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright');
const { makeGas } = require('./gas-mock');
const PAGE = 'file://' + ROOT + '/index.html';
const EXEC = 'https://script.google.com/macros/s/GCAL/exec';
const gas = makeGas('' + ROOT + '/apps-script/Code.gs'); gas.ctx.setup(); const KEY = gas.props.KEY;
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
(async () => {
  gas.setGcal([
    { title: '定例会議', s: new Date(2026, 11, 15, 10, 0), e: new Date(2026, 11, 15, 11, 0) },
    { title: '出張', all: true, s: new Date(2026, 11, 16), e: new Date(2026, 11, 19) },
    { title: '休み', all: true, s: new Date(2026, 11, 24), e: new Date(2026, 11, 25) }
  ]);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Tokyo' });
  let open = [];
  await ctx.route(/script\.google\.com/, r => r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: gas.post(r.request().postData()) }));
  await ctx.route(/calendar\.google\.com/, r => { open.push(r.request().url()); r.fulfill({ status: 200, body: 'cal' }); });
  const p = await ctx.newPage(); p.on('pageerror', e => log.push('PAGEERROR ' + e.message));
  await p.clock.install({ time: new Date('2026-12-14T10:00:00+09:00') });
  await p.goto(PAGE + '#data');
  await p.fill('#sheetUrl', EXEC); await p.fill('#sheetKey', KEY); await p.click('#sheetConnect'); await p.waitForTimeout(800);
  ok((await p.textContent('#gcalNote')).includes('予定 3 件'), 'note shows gcal count');
  const items = await p.evaluate(() => GN.calItems().filter(i => i.kind === 'gcal').map(i => i.date + ' ' + i.time + ' ' + i.title));
  ok(JSON.stringify(items) === JSON.stringify(['2026-12-15 10:00 定例会議', '2026-12-16  出張', '2026-12-17  出張', '2026-12-18  出張', '2026-12-24  休み']), 'gcal items expand: ' + JSON.stringify(items));
  ok(!(await p.evaluate(() => JSON.stringify(JSON.parse(GN.snapshot())))).includes('定例会議'), 'gcal not stored in data/export');
  ok(!gas.sheets.some(s => JSON.stringify(s.rows).includes('定例会議')), 'gcal not written to sheet');
  await p.evaluate(() => location.hash = 'calendar'); await p.waitForTimeout(300);
  await p.locator('.cal-d[data-k="2026-12-16"]').click(); await p.waitForTimeout(200);
  ok((await p.textContent('#calItems')).includes('出張') && (await p.textContent('#calItems')).includes('Google カレンダー'), 'day list shows gcal item');
  await p.screenshot({ path: __dirname + '/shots/gcal-1280.png' });
  const [pop] = await Promise.all([ctx.waitForEvent('page'), p.locator('#calItems .cal-it').first().click()]);
  await pop.waitForLoadState().catch(() => {});
  ok(pop.url().includes('calendar.google.com/calendar/r/day/2026/12/16'), 'click opens Google Calendar day: ' + pop.url());
  await pop.close();
  // shared calendar (another account) is read too; unselected calendar is not
  gas.setGcalExtra([{ id: 'k1', title: 'キキの予定', s: new Date(2026, 11, 19, 10, 0), e: new Date(2026, 11, 19, 11, 0) }]);
  await p.evaluate(() => GNSheet.syncNow()); await p.waitForTimeout(500);
  const all2 = await p.evaluate(() => GN.calItems().filter(i => i.kind === 'gcal').map(i => i.date + ' ' + i.time + ' ' + i.title + ' ' + i.cal));
  ok(all2.includes('2026-12-19 10:00 キキの予定 friend@example.com'), 'shared calendar event shown: ' + JSON.stringify(all2));
  ok(!all2.some(x => x.includes('出さない予定')), 'unselected calendar not shown');
  await p.evaluate(() => location.hash = 'calendar'); await p.waitForTimeout(300);
  await p.locator('.cal-d[data-k="2026-12-19"]').click(); await p.waitForTimeout(300);
  await p.hover('#calItems .cal-it'); await p.waitForTimeout(700);
  const tt = await p.textContent('#bandTip'); ok(tt.includes('friend') && !tt.includes('@'), 'tooltip shows calendar name without address: ' + tt.slice(0, 80));
  await p.mouse.move(5, 5); await p.waitForTimeout(300);
  // failure keeps sync working
  gas.setGcal([], true);
  await p.evaluate(() => GN.addTask('タスク', { text: '同期は続く' })); await p.evaluate(() => GNSheet.syncNow()); await p.waitForTimeout(300);
  ok((await p.evaluate(() => GNSheet.info().state)) === 'ok' && gas.sheets[0].rows.some(r => r[2] === '同期は続く'), 'sync works even if calendar read fails');
  await p.evaluate(() => location.hash = 'data'); await p.waitForTimeout(200);
  ok((await p.textContent('#gcalNote')).includes('読めませんでした'), 'note explains calendar failure');
  ok((await p.evaluate(() => GN.gcalCount())) === 4, 'last good calendar kept on failure');
  await p.setViewportSize({ width: 390, height: 844 }); await p.evaluate(() => location.hash = 'calendar'); await p.waitForTimeout(300);
  ok(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), '390 no overflow');
  await p.screenshot({ path: __dirname + '/shots/gcal-390.png', fullPage: true });
  await p.evaluate(() => location.hash = 'data'); await p.waitForTimeout(200);
  await p.getByRole('button', { name: '接続をやめる' }).click(); await p.waitForTimeout(200);
  ok((await p.evaluate(() => GN.gcalCount())) === 0, 'disconnect clears calendar');
  await b.close(); console.log(log.join('\n'));
})();
