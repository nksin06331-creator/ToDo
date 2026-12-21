const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const audit = fs.readFileSync(__dirname + '/../audit.js', 'utf8');
const PAGE = 'file://' + ROOT + '/v2/index.html';
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
const pad = n => String(n).padStart(2, '0'); const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const T = day(0), TM = day(1);
function seed() {
  const d = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8'));
  d.tasks = d.tasks.map((t, i) => t.category === 'タスク' ? Object.assign(t, { scheduled_at: i < 2 ? T + ' 10:00' : day(3), due: '', done: false }) : t);
  return JSON.stringify(d);
}
async function mk(b, w, opts = {}) {
  const ctx = await b.newContext(Object.assign({ viewport: { width: w, height: 860 } }, opts));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(([k, v]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(k, v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('seeded', '1'); } }, ['gyomu-note.v1', seed()]);
  await p.goto(PAGE + '#tasks'); await p.waitForTimeout(500);
  return { ctx, p, errs };
}
const task = (p, id) => p.evaluate(id => GN.find(id), id);
(async () => {
  const b = await chromium.launch();
  process.on('unhandledRejection', e => { console.log(log.join('\n')); console.log('ERR', e.message.split('\n')[0]); process.exit(1); });
  /* ---- PC ---- */
  { const { ctx, p, errs } = await mk(b, 1280);
    const ids = await p.$$eval('#v-tasks li[data-tid]', l => l.map(x => x.dataset.tid));
    ok(ids.length >= 4, 'rows have data-tid ' + ids.length);
    await p.keyboard.press('j'); await p.waitForTimeout(150);
    const kf = await p.$eval('li.v2-kf', l => l.dataset.tid).catch(() => null);
    ok(kf === ids[0], 'j focuses first row');
    await p.keyboard.press('1'); await p.waitForTimeout(200);
    ok((await task(p, kf)).priority === '高', '1 sets priority high');
    await p.keyboard.press('3'); await p.waitForTimeout(200);
    ok((await task(p, kf)).priority === '低', '3 sets priority low');
    await p.keyboard.press('Control+z'); await p.waitForTimeout(300);
    ok((await task(p, kf)).priority === '高', 'Ctrl+Z undoes');
    await p.keyboard.press('Control+Shift+z'); await p.waitForTimeout(300);
    ok((await task(p, kf)).priority === '低', 'Ctrl+Shift+Z redoes');
    const cur = await p.$eval('li.v2-kf', l => l.dataset.tid);
    await p.keyboard.press('t'); await p.waitForTimeout(300);
    ok((await task(p, cur)).due === TM.slice(0, 10), 't moves to tomorrow ' + (await task(p, cur)).due);
    await p.screenshot({ path: __dirname + '/shots/v2-kb-1280.png' });
    // selection
    await p.evaluate(() => { document.activeElement.blur(); });
    const r = await p.$$('#v-tasks li[data-tid] .u014-main');
    await r[0].click({ modifiers: ['Control'] }); await r[2].click({ modifiers: ['Shift'] }); await p.waitForTimeout(500);
    const nsel = await p.$$eval('li.v2-sel', l => l.length);
    ok(nsel === 3, 'ctrl+shift click selects range ' + nsel);
    ok(await p.isVisible('#v2Dock') && (await p.textContent('#v2Dock .count')) === '3件', 'dock shows 3件');
    await p.screenshot({ path: __dirname + '/shots/v2-sel-1280.png' });
    const selIds = await p.$$eval('li.v2-sel', l => l.map(x => x.dataset.tid));
    await p.click('#v2Dock [data-a="week"]'); await p.waitForTimeout(400);
    const wk = await Promise.all(selIds.map(id => task(p, id)));
    ok(wk.every(t => t.category === '案件' ? t.scheduled_at.slice(0, 10) > T : t.due > T), 'dock week moves all ' + wk.map(t => t.due).join(','));
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    ok(!(await p.isVisible('#v2Dock')), 'Esc clears selection');
    // context menu
    const r2 = await p.$$('#v-tasks li[data-tid]');
    const tid = await r2[1].getAttribute('data-tid');
    await r2[1].click({ button: 'right' }); await p.waitForTimeout(400);
    ok(await p.$eval('#v2Menu', m => m.classList.contains('is-open')), 'right click opens menu');
    await p.screenshot({ path: __dirname + '/shots/v2-menu-1280.png' });
    await p.click('#v2Menu .u038-has'); await p.waitForTimeout(500);
    await p.screenshot({ path: __dirname + '/shots/v2-menu-sub-1280.png' });
    await p.click('#v2Menu [data-v="中"]'); await p.waitForTimeout(300);
    ok((await task(p, tid)).priority === '中' && !(await p.$eval('#v2Menu', m => m.classList.contains('is-open'))), 'submenu sets priority 中');
    // keyboard menu
    await p.focus('#v-tasks li[data-tid] .u014-main'); await p.keyboard.press('Shift+F10'); await p.waitForTimeout(300);
    const foc = await p.evaluate(() => document.activeElement.closest('#v2Menu') !== null);
    ok(foc, 'Shift+F10 opens menu with focus');
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    ok(await p.evaluate(() => !!document.activeElement.closest('li[data-tid]')), 'Esc returns focus to row');
    // delete asks
    await p.keyboard.press('Delete'); await p.waitForTimeout(300);
    ok(await p.isVisible('.u436'), 'Delete asks to confirm');
    await p.keyboard.press('Escape'); await p.waitForTimeout(600);
    ok(!(await p.isVisible('.u436')), 'Esc closes delete dialog ' + await p.$eval('.u436', e => e.outerHTML.slice(0, 120)));
    // help
    await p.evaluate(() => document.activeElement.blur());
    await p.keyboard.press('?'); await p.waitForTimeout(200);
    ok(await p.isVisible('#v2Help'), '? opens help');
    await p.screenshot({ path: __dirname + '/shots/v2-help-1280.png' });
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    ok(!(await p.isVisible('#v2Help')), 'Esc closes help');
    // celebrate: complete all today tasks
    await p.click('.u417 a[href="#today"]'); await p.waitForTimeout(600);
    ok(await p.isVisible('#v-today'), 'nav with view transition works');
    await p.evaluate(T => { GN.data().calendar_events.filter(e => (e.start_at || '').slice(0, 10) === T).forEach(e => { e.done = true; }); const ts = GN.tasks().filter(t => !t.done && t.category !== '案件').slice(0, 2); ts.forEach(t => GN.updateTask(t.id, { due: T })); }, T);
    await p.waitForTimeout(300);
    const open = await p.evaluate(() => GN.tasks().filter(t => !t.done && t.category !== '案件' && t.due && t.due <= new Date().toLocaleDateString('sv')).map(t => t.id));
    await p.evaluate(ids => GNV2.act('done', ids.slice(0, -1)), open); await p.waitForTimeout(300);
    ok(!(await p.isVisible('#v2Win')), 'no celebration before last ' + JSON.stringify(open) + ' vis ' + JSON.stringify(await p.$$eval('#v-today li[data-tid]', l => l.map(x => x.dataset.tid))));
    await p.evaluate(id => { const li = [...document.querySelectorAll('li[data-tid]')].find(l => l.dataset.tid === id && l.offsetParent); li.querySelector('.u014-in').click(); }, open[open.length - 1]);
    await p.waitForTimeout(1300);
    ok(await p.$eval('#v2Win', w => !w.hidden && w.classList.contains('done')), 'celebration shows when all today done');
    await p.screenshot({ path: __dirname + '/shots/v2-win-1280.png' });
    await p.waitForTimeout(3500);
    ok(await p.$eval('#v2Win', w => w.hidden), 'celebration hides');
    ok(errs.length === 0, '1280 no errors ' + errs.join('|'));
    await ctx.close(); }
  /* ---- スマホ ---- */
  for (const w of [390, 360]) {
    const { ctx, p, errs } = await mk(b, w, { hasTouch: true, isMobile: true });
    const cdp = await ctx.newCDPSession(p);
    const touch = async (pts, wait = 16) => { for (let i = 0; i < pts.length; i++) { const [x, y] = pts[i]; await cdp.send('Input.dispatchTouchEvent', { type: i === 0 ? 'touchStart' : 'touchMove', touchPoints: [{ x, y }] }); await p.waitForTimeout(wait); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
    const rowBox = async i => { const els = await p.$$('#v-tasks li[data-tid]'); return { id: await els[i].getAttribute('data-tid'), bb: await els[i].boundingBox() }; };
    let { id, bb } = await rowBox(0);
    const y = bb.y + bb.height / 2, x0 = bb.x + 40, steps = n => Array.from({ length: n }, (_, k) => k);
    await touch(steps(12).map(k => [x0 + k * 22, y])); await p.waitForTimeout(500);
    ok((await task(p, id)).done === true, w + ' swipe right completes');
    await p.waitForTimeout(400);
    ({ id, bb } = await rowBox(0));
    await touch(steps(12).map(k => [bb.x + bb.width - 30 - k * 22, bb.y + bb.height / 2])); await p.waitForTimeout(500);
    ok((await task(p, id)).due === TM.slice(0, 10), w + ' swipe left moves to tomorrow');
    ({ id, bb } = await rowBox(1));
    await touch(steps(3).map(k => [bb.x + 60 + k * 3, bb.y + bb.height / 2]), 15); 
    ok((await task(p, id)).done === false, w + ' small move does nothing');
    await p.waitForTimeout(400); ok(await p.isVisible('.u273.is-open'), w + ' tap opens detail'); await p.evaluate(() => GN.emit('gn:close-panel')); await p.waitForTimeout(500);
    // mid-swipe screenshot
    ({ id, bb } = await rowBox(1));
    for (let k = 0; k < 8; k++) { await cdp.send('Input.dispatchTouchEvent', { type: k ? 'touchMove' : 'touchStart', touchPoints: [{ x: bb.x + 40 + k * 20, y: bb.y + bb.height / 2 }] }); await p.waitForTimeout(16); }
    await p.screenshot({ path: __dirname + '/shots/v2-swipe-' + w + '.png' });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: bb.x + 60, y: bb.y + bb.height / 2 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(600);
    ok((await task(p, id)).done === false, w + ' swipe released early snaps back');
    // long press
    ({ id, bb } = await rowBox(2));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: bb.x + 80, y: bb.y + bb.height / 2 }] });
    await p.waitForTimeout(650);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(400);
    ok(await p.$eval('#v2Menu', m => m.classList.contains('is-open')), w + ' long press opens menu');
    ok(!(await p.isVisible('.u273.is-open')), w + ' long press does not open detail');
    await p.screenshot({ path: __dirname + '/shots/v2-menu-' + w + '.png' });
    await p.tap('#v2Menu [data-a="select"]'); await p.waitForTimeout(500);
    ({ bb } = await rowBox(3)); await p.touchscreen.tap(bb.x + 120, bb.y + bb.height / 2); await p.waitForTimeout(500);
    ok((await p.textContent('#v2Dock .count')) === '2件', w + ' tap adds to selection when selecting');
    await p.screenshot({ path: __dirname + '/shots/v2-dock-' + w + '.png' });
    const dbb = await p.$eval('#v2Dock .dock', e => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.bottom]; });
    const tb = await p.$eval('.u041', e => e.getBoundingClientRect().top);
    const bub = await p.$eval('.u041', e => { const r = [...e.querySelectorAll('*')].map(x => x.getBoundingClientRect().top).filter(t => t > 600); return Math.min(...r); }); ok(dbb[0] >= 0 && dbb[1] <= w && dbb[2] <= bub, w + ' dock fits above tab bar ' + dbb.join(',') + ' tab ' + tb);
    await p.tap('#v2Dock [data-a="clear"]'); await p.waitForTimeout(400);
    // pull to refresh (not connected)
    await p.evaluate(() => window.scrollTo(0, 0));
    await touch(steps(14).map(k => [w / 2, 40 + k * 18]), 20); await p.waitForTimeout(500);
    const toast = await p.$$eval('.u435 *', l => l.map(x => x.textContent).join('|'));
    ok(/未接続/.test(toast), w + ' pull shows not-connected toast');
    await p.waitForTimeout(300);
    const r = JSON.parse(await p.evaluate(audit));
    ok(!r.horizontalOverflow && !r.spacingOffGrid.length && !r.clippedText.length, w + ' audit ' + JSON.stringify({ o: r.horizontalOverflow, sp: r.spacingOffGrid, small: r.smallTapTargets, clip: r.clippedText, fs: r.fontSizes, fw: r.fontWeights }));
    await p.screenshot({ path: __dirname + '/shots/v2-tasks-' + w + '.png' });
    ok(errs.length === 0, w + ' no errors ' + errs.join('|'));
    await ctx.close();
  }
  await b.close(); console.log(log.join('\n'));
})();
