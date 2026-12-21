const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
const pad = n => String(n).padStart(2, '0'); const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const SHOT = process.argv[2] === 'shots';
function seed() { const d = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8')); let k = 0;
  d.tasks = d.tasks.map(t => { if (t.category === 'タスク') { k++; Object.assign(t, { due: k === 1 ? day(-2) : k <= 3 ? day(1) : '', scheduled_at: '', done: false }); } else Object.assign(t, { scheduled_at: '' }); return t; });
  /* タスクは期日だけになったので、時間軸の重なりは予定で作る */
  d.calendar_events = [{ id: 'e1', title: '見本：打ち合わせ', start_at: day(0) + ' 13:00', details: '見本：会議室A' }, { id: 'e2', title: '見本：朝の確認', start_at: day(0) + ' 10:00', details: '' }, { id: 'e3', title: '見本：電話', start_at: day(0) + ' 10:15', details: '' }, { id: 'e4', title: '見本：片付け', start_at: day(0) + ' 15:30', details: '' }];
  d.links = []; d.ai = [];
  return JSON.stringify(d); }
(async () => { const b = await chromium.launch(); const errs = [];
  for (const page of ['index.html', 'v2/index.html']) {
    const P = page.startsWith('v2') ? 'v2 ' : 'v1 ';
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(P + e.message));
    await p.addInitScript(([k, v]) => { if (!sessionStorage.getItem('s')) { localStorage.setItem(k, v); localStorage.setItem('gyomu-note.theme', 'light'); localStorage.setItem('gyomu-note.v2hint', '1'); localStorage.setItem('gyomu-note.motion-hint', '1'); sessionStorage.setItem('s', '1'); } }, ['gyomu-note.v1', seed()]);
    await p.goto('file://' + ROOT + '/' + page + '#today'); await p.waitForTimeout(1500);
    // B timeline
    const tl = await p.evaluate(() => { const r = document.getElementById('dayLine'); return { ev: r.querySelectorAll('.event').length, ov: r.querySelectorAll('.overlap').length, now: !!r.querySelector('.now'), ovText: (r.querySelector('.tl-ov') || {}).textContent || '', w: r.querySelector('.timeline').offsetWidth }; });
    ok(tl.ev === 4 && tl.ov >= 1 && /重なり/.test(tl.ovText), P + 'B timeline items/overlap ' + JSON.stringify(tl));
    if (SHOT) await p.screenshot({ path: __dirname + '/shots/' + P.trim() + '-today-light.png' });
    await p.click('#dayLine .event.src-event'); await p.waitForTimeout(700);
    ok(await p.$eval('.u273.is-open', () => true).catch(() => false), P + 'B click event opens panel');
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    // A theme
    await p.click('#themeBtn'); await p.waitForTimeout(300);
    const th = await p.evaluate(() => ({ t: document.documentElement.dataset.theme, bg: getComputedStyle(document.documentElement).backgroundColor, fg: getComputedStyle(document.body).color, box: getComputedStyle(document.querySelector('.main')).backgroundColor, lab: document.getElementById('themeBtn').getAttribute('aria-label') }));
    ok(th.t === 'dark' && th.bg === 'rgb(14, 14, 14)' && th.fg === 'rgb(237, 237, 237)' && th.box === 'rgb(24, 24, 24)' && /明るい/.test(th.lab), P + 'A dark theme ' + JSON.stringify(th));
    if (SHOT) await p.screenshot({ path: __dirname + '/shots/' + P.trim() + '-today-dark.png' });
    ok(await p.evaluate(() => localStorage.getItem('gyomu-note.theme')) === 'dark', P + 'A theme saved');
    // C drag a task row to the dock "明日"
    await p.goto('file://' + ROOT + '/' + page + '#tasks'); await p.waitForTimeout(900);
    const row = await p.$('#v-tasks .u014-row[data-tid]'); const tid = await row.getAttribute('data-tid');
    const before = await p.evaluate(id => GN.find(id).due, tid);
    await row.hover(); const rb = await row.boundingBox();
    await p.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2); await p.mouse.down(); await p.mouse.move(rb.x + rb.width / 2 + 20, rb.y + 30, { steps: 5 }); await p.waitForTimeout(300);
    const dockOn = await p.$eval('.dd-dock', e => !e.hidden);
    if (SHOT && dockOn) await p.screenshot({ path: __dirname + '/shots/' + P.trim() + '-drag-dock.png' });
    const tgt = await p.$('.dd-dock button[data-k="' + (await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return GN.ymd(d); })) + '"]');
    if (tgt) { const tb = await tgt.boundingBox(); await p.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 8 }); await p.waitForTimeout(100); }
    await p.mouse.up(); await p.waitForTimeout(500);
    const after = await p.evaluate(id => GN.find(id).due, tid), tom = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return GN.ymd(d); });
    ok(dockOn && after === tom && before !== tom, P + 'C drag to dock sets due ' + JSON.stringify({ dockOn, before, after }));
    ok(/期限を/.test(await p.$eval('.u435', e => e.textContent).catch(() => '')), P + 'C toast after drop');
    ok(await p.$eval('.dd-dock', e => e.hidden), P + 'C dock hidden after drop');
    // D density + zoom
    await p.goto('file://' + ROOT + '/' + page + '#data'); await p.waitForTimeout(800);
    await p.click('#viewBox [data-f="dense"]'); await p.click('#viewBox [data-f="lg"]'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => document.documentElement.classList.contains('dense') && document.documentElement.classList.contains('zoom-lg') && localStorage.getItem('gyomu-note.density') === 'dense'), P + 'D dense + zoom on');
    if (SHOT) await p.screenshot({ path: __dirname + '/shots/' + P.trim() + '-data-dark.png', fullPage: false });
    await p.goto('file://' + ROOT + '/' + page + '#tasks'); await p.waitForTimeout(800);
    const rh = await p.$eval('#v-tasks .u014-row[data-tid]', e => getComputedStyle(e).minHeight);
    ok(rh === '40px' && await p.evaluate(() => document.documentElement.classList.contains('dense') && getComputedStyle(document.querySelector('.content')).zoom === '1.12'), P + 'D dense persists, row min-h ' + rh);
    if (SHOT) await p.screenshot({ path: __dirname + '/shots/' + P.trim() + '-tasks-dense-dark.png' });
    await p.goto('file://' + ROOT + '/' + page + '#data'); await p.waitForTimeout(600);
    await p.click('#viewBox [data-f="normal"]'); await p.click('#viewBox [data-f="md"]'); await p.click('#viewBox [data-f="light"]'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => !document.documentElement.classList.contains('dense') && !/zoom/.test(document.documentElement.className) && document.documentElement.dataset.theme === 'light'), P + 'D/A settings back to normal');
    // E project page
    const pid = await p.evaluate(() => GN.projects()[0].id);
    await p.goto('file://' + ROOT + '/' + page + '#project/' + pid); await p.waitForTimeout(900);
    const pp = await p.evaluate(() => ({ vis: !document.getElementById('v-project').hidden, h: document.querySelector('#ppHead h2').textContent, prog: document.querySelectorAll('.pp-prog button').length, title: document.getElementById('viewTitle').textContent, nav: (document.querySelector('.u417-it[aria-current="page"]') || {}).textContent }));
    ok(pp.vis && pp.h && pp.prog === 4 && /案件/.test(pp.title) && /案件/.test(pp.nav || ''), P + 'E project page ' + JSON.stringify(pp));
    await p.click('.pp-prog button:has-text("手待ち中")'); await p.waitForTimeout(300);
    ok(await p.evaluate(id => GN.find(id).progress, pid) === '手待ち中' && /手待ち中/.test(await p.$eval('#ppLog .lg-tl', e => e.textContent)), P + 'E progress + log');
    await p.fill('#ppLog .lg-add input', '見本：部品が入荷'); await p.press('#ppLog .lg-add input', 'Enter'); await p.waitForTimeout(300);
    ok(/部品が入荷/.test(await p.$eval('#ppLog .lg-tl', e => e.textContent)), P + 'E log add');
    await p.fill('#ppTasks .u014-add input', '見本：関連の作業'); await p.press('#ppTasks .u014-add input', 'Enter'); await p.waitForTimeout(300);
    ok(await p.$$eval('#ppTasks .u014-row', a => a.length) === 1 && await p.evaluate(id => GN.data().tasks.some(t => t.project_id === id && t.text === '見本：関連の作業'), pid), P + 'E related task add');
    await p.fill('#ppMemo textarea', '見本：メモ'); await p.waitForTimeout(600);
    ok(await p.evaluate(id => GN.find(id).memo, pid) === '見本：メモ' && await p.evaluate(() => document.activeElement.tagName) === 'TEXTAREA', P + 'E memo saves, keeps focus');
    ok(await p.$('#ppPhotos .ph') !== null, P + 'E photos mounted');
    if (SHOT) await p.screenshot({ path: __dirname + '/shots/' + P.trim() + '-project.png', fullPage: true });
    // F palette actions with a task selected
    await p.goto('file://' + ROOT + '/' + page + '#tasks'); await p.waitForTimeout(800);
    const r2 = await p.$('#v-tasks .u014-row[data-tid] .u014-main'); const id2 = await p.$eval('#v-tasks .u014-row[data-tid]', e => e.dataset.tid);
    await r2.focus(); await p.keyboard.press('Control+k'); await p.waitForTimeout(400);
    const grp = await p.$$eval('.u046-g', a => a.map(x => x.textContent));
    ok(grp.some(g => /選んでいるもの/.test(g)) && grp.includes('操作'), P + 'F groups ' + JSON.stringify(grp.slice(0, 4)));
    await p.keyboard.type('来週'); await p.waitForTimeout(200);
    if (SHOT) await p.screenshot({ path: __dirname + '/shots/' + P.trim() + '-palette.png' });
    await p.keyboard.press('Enter'); await p.waitForTimeout(400);
    const nm = await p.evaluate(() => { const t = new Date(), d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + ((8 - t.getDay()) % 7 || 7)); return GN.ymd(d); });
    ok(await p.evaluate(id => GN.find(id).due, id2) === nm, P + 'F 来週月曜 action ran');
    await p.keyboard.press('Control+k'); await p.waitForTimeout(300); await p.keyboard.type('黒い画面'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark', P + 'F theme action');
    await p.keyboard.press('Control+k'); await p.waitForTimeout(300); await p.keyboard.type('明るい'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    // panel select project
    await p.click('#v-tasks .u014-row[data-tid="' + id2 + '"] .u014-main'); await p.waitForTimeout(700);
    const opts = await p.$$eval('.u273 [data-k="project_id"] option', a => a.length);
    await p.selectOption('.u273 [data-k="project_id"]', pid); await p.waitForTimeout(200);
    ok((console.log(opts), opts >= 2) && await p.evaluate(([id, pid]) => GN.find(id).project_id === pid, [id2, pid]), P + 'E panel project select');
    // G
    ok(await p.$('.u417-mk svg.gn-mark') !== null, P + 'G brand mark');
    await ctx.close();
    // mobile
    const m = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); const q = await m.newPage(); q.on('pageerror', e => errs.push(P + 'm ' + e.message));
    await q.addInitScript(([k, v]) => { if (!sessionStorage.getItem('s')) { localStorage.setItem(k, v); localStorage.setItem('gyomu-note.theme', 'dark'); localStorage.setItem('gyomu-note.v2hint', '1'); localStorage.setItem('gyomu-note.motion-hint', '1'); sessionStorage.setItem('s', '1'); } }, ['gyomu-note.v1', seed()]);
    await q.goto('file://' + ROOT + '/' + page + '#today'); await q.waitForTimeout(1500);
    const mo = await q.evaluate(() => ({ ov: document.documentElement.scrollWidth > innerWidth + 1, sc: document.querySelector('#dayLine .tl-sc').scrollWidth > document.querySelector('#dayLine .tl-sc').clientWidth }));
    ok(!mo.ov && mo.sc, P + 'mobile timeline scrolls, no page overflow ' + JSON.stringify(mo));
    if (SHOT) { await q.screenshot({ path: __dirname + '/shots/' + P.trim() + '-m-today-dark.png' }); await q.goto('file://' + ROOT + '/' + page + '#project/' + pid); await q.waitForTimeout(900); await q.screenshot({ path: __dirname + '/shots/' + P.trim() + '-m-project-dark.png', fullPage: true }); }
    await m.close();
  }
  console.log(log.join('\n')); console.log('errors', errs.length, errs.slice(0, 5)); await b.close();
})();
