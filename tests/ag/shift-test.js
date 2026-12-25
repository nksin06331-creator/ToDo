/* 2026-12-22：夜勤と昼勤の区別。夜勤週は 8:30 までを前の日の勤務として数える（中身はすべて見本） */
const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const seed = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8'));
(async () => { const b = await chromium.launch(); const errs = [];
  for (const w of [1280, 390]) {
    const P = w + ' ';
    const s = JSON.parse(JSON.stringify(seed));
    s.tasks.forEach(t => { if (t.category !== '案件') t.done = true; });
    s.tasks.push({ id: 'sh1', text: '見本：22日が期日', category: 'タスク', priority: '中', scheduled_at: '', due: '2026-12-22', done: false, memo: '', created_at: '2026-12-20T09:00:00', completed_at: '' });
    s.tasks.push({ id: 'sh2', text: '見本：23日が期日', category: 'タスク', priority: '中', scheduled_at: '', due: '2026-12-23', done: false, memo: '', created_at: '2026-12-20T09:00:00', completed_at: '' });
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, timezoneId: 'Asia/Tokyo' });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.clock.install({ time: new Date('2026-12-23T02:00:00+09:00') });
    await p.addInitScript(v => { if (!sessionStorage.getItem('s')) { localStorage.setItem('gyomu-note.v1', v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', '1'); } }, JSON.stringify(s));
    await p.goto('file://' + ROOT + '/index.html#today'); await p.waitForTimeout(1500);
    // 区別しない（初期）：23日 2:00 は 23日
    ok(await p.evaluate(() => GN.ymd(gnBizNow()) === '2026-12-23' && GN.isOver(GN.find('sh1'))), P + 'off: 22nd is overdue at 2:00 on the 23rd');
    ok(!(await p.textContent('#todayText')).includes('夜勤中'), P + 'off: no 夜勤中 label');
    // 設定で区別する（12/14 の週＝昼勤なので 12/21 の週＝夜勤）
    await p.goto('file://' + ROOT + '/index.html#data'); await p.waitForTimeout(800);
    await p.locator('.sh-set .u039-tab[data-f="on"]').scrollIntoViewIfNeeded();
    await p.click('.sh-set .u039-tab[data-f="on"]'); await p.waitForTimeout(400);
    ok(await p.evaluate(() => GNShift.conf().on), P + 'setting turns on');
    ok(await p.isVisible('#shOpts') && (await p.inputValue('#shWeek')) === 'night', P + 'this week shows as 夜勤週');
    ok((await p.textContent('#shNow')).includes('12/22 の夜勤中'), P + 'status says 12/22 night shift');
    await p.goto('file://' + ROOT + '/index.html#today'); await p.waitForTimeout(800);
    ok(await p.evaluate(() => GN.ymd(gnBizNow()) === '2026-12-22' && !GN.isOver(GN.find('sh1')) && GN.days('2026-12-23') === 1), P + 'on: still the 22nd, 23rd is tomorrow');
    ok((await p.textContent('#todayText')).includes('22日') && (await p.textContent('#todayText')).includes('夜勤中'), P + 'header shows 22日・夜勤中');
    // 8:30 を過ぎたら 23 日
    await p.clock.setSystemTime(new Date('2026-12-23T08:31:00+09:00')); await p.clock.runFor(31000); await p.waitForTimeout(300);
    ok(await p.evaluate(() => GN.ymd(gnBizNow()) === '2026-12-23' && GN.isOver(GN.find('sh1'))), P + 'after 8:30 it is the 23rd');
    ok(!(await p.textContent('#todayText')).includes('夜勤中'), P + 'label gone after 8:30');
    // 昼勤週はずらさない
    await p.clock.setSystemTime(new Date('2026-12-30T02:00:00+09:00'));
    ok(await p.evaluate(() => GN.ymd(gnBizNow()) === '2026-12-30'), P + 'day week is not shifted');
    // 今週を昼勤に直す → 12/23 2:00 でもずらさない
    await p.clock.setSystemTime(new Date('2026-12-23T02:00:00+09:00'));
    await p.evaluate(() => { GNShift.set({ base: '2026-12-21', baseNight: false }); });
    ok(await p.evaluate(() => GN.ymd(gnBizNow()) === '2026-12-23'), P + 'week type can be changed');
    // 夜勤中の 0 時をまたいでも、毎日のチェックは外れない。8:30 で外れる
    await p.evaluate(() => GNShift.set({ base: '2026-12-14', baseNight: false, on: true }));
    await p.clock.setSystemTime(new Date('2026-12-22T23:00:00+09:00')); await p.evaluate(() => { GN.tick(); });
    await p.evaluate(() => { const d = GN.data(); if (!d.routines.length) d.routines.push({ id: 'r1', text: '見本：点検', checked: false, order: 0, updated_at: '' }); d.routines.forEach(r => { r.checked = true; r.updated_at = '2026-12-22T23:00:00'; }); GN.save && GN.save(); });
    await p.clock.setSystemTime(new Date('2026-12-23T00:30:00+09:00')); await p.evaluate(() => GN.tick());
    ok(await p.evaluate(() => GN.data().routines.every(r => r.checked)), P + 'checks stay after midnight during night shift');
    await p.clock.setSystemTime(new Date('2026-12-23T08:31:00+09:00')); await p.evaluate(() => GN.tick());
    ok(await p.evaluate(() => GN.data().routines.every(r => !r.checked)), P + 'checks reset after the shift ends');
    // 一日の流れ：夜勤中は 22 日の夜から 23 日の朝までを 1 本で出す
    await p.clock.setSystemTime(new Date('2026-12-23T02:00:00+09:00'));
    await p.evaluate(() => { GN.addEvent && 0; const d = GN.data(); d.calendar_events.push({ id: 'n1', title: '見本：夜の点検', start_at: '2026-12-22 23:00', details: '', created_at: '2026-12-20T09:00:00' }, { id: 'n2', title: '見本：明け方の引き継ぎ', start_at: '2026-12-23 05:00', details: '', created_at: '2026-12-20T09:00:00' }); GN.emit('gn:change'); });
    await p.goto('file://' + ROOT + '/index.html#today'); await p.waitForTimeout(900);
    const tl = await p.evaluate(() => { const b = document.getElementById('dayLine'); return { ev: [...b.querySelectorAll('.event')].map(e => e.textContent), ticks: [...b.querySelectorAll('.ticks span')].map(e => e.textContent), now: !!b.querySelector('.now') }; });
    ok(tl.ev.some(t => t.startsWith('23:00')) && tl.ev.some(t => t.startsWith('05:00')), P + 'night timeline shows both nights items ' + JSON.stringify(tl.ev));
    ok(tl.ticks.includes('23:00') && tl.ticks.includes('02:00') && tl.now, P + 'ticks run past midnight with a now line');
    await p.evaluate(() => GNShift.set({ on: false }));
    await ctx.close();
  }
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  await b.close(); console.log(log.join('\n'));
})();
