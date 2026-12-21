const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const s = fs.readFileSync(__dirname + '/sample3.json', 'utf8');
const audit = fs.readFileSync(__dirname + '/../audit.js', 'utf8');
(async () => { const b = await chromium.launch(); const errs = []; const r = [];
  const ok = (c, m) => r.push((c ? 'OK   ' : 'FAIL ') + m);
  for (const [w, h] of [[1280, 860], [390, 844], [360, 740]]) {
    const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', e => errs.push(w + ' ' + e.message));
    await p.clock.install({ time: new Date('2026-12-14T10:00:00') });
    await p.addInitScript(s => { if (!sessionStorage.getItem('x')) { localStorage.setItem('gyomu-note.v1', s); sessionStorage.setItem('x', 1); } }, s);
    await p.goto('file://' + ROOT + '/index.html'); await p.waitForTimeout(500);
    ok((await p.textContent('#quickPrev')).includes('例：'), w + ' hint shown');
    await p.fill('#quickText', '明日10時 見本：センサー確認 高');
    const pv = await p.textContent('#quickPrev'); ok(pv.includes('期限 12/15（火）') && pv.includes('優先度 高') && pv.includes('「見本：センサー確認」'), w + ' preview ' + pv);
    await p.screenshot({ path: __dirname + '/shots/qa-today-' + w + '.png' });
    await p.press('#quickText', 'Enter'); await p.waitForTimeout(300);
    let t = await p.evaluate(() => GN.tasks().find(t => t.text === '見本：センサー確認'));
    ok(t && !t.scheduled_at && t.priority === '高' && t.due === '2026-12-15', w + ' task saved ' + JSON.stringify(t && [t.scheduled_at, t.due, t.priority]));
    ok((await p.inputValue('#quickText')) === '', w + ' input cleared');
    await p.fill('#quickText', '見本：メール確認'); const pv2 = await p.textContent('#quickPrev'); ok(pv2.includes('期限 今日'), w + ' today default ' + pv2);
    await p.press('#quickText', 'Enter'); await p.waitForTimeout(200);
    t = await p.evaluate(() => GN.tasks().find(t => t.text === '見本：メール確認')); ok(t && t.due === '2026-12-14', w + ' default due today');
    await p.locator('.u435 button:has-text("元に戻す")').last().click().catch(() => {}); await p.waitForTimeout(300);
    ok(!(await p.evaluate(() => GN.tasks().some(t => t.text === '見本：メール確認'))), w + ' undo removes');
    await p.evaluate(() => location.hash = 'tasks'); await p.waitForTimeout(300);
    await p.fill('#quickText2', '案件 見本：コンベア調整 金曜まで'); await p.press('#quickText2', 'Enter'); await p.waitForTimeout(300);
    t = await p.evaluate(() => GN.projects().find(t => t.text === '見本：コンベア調整'));
    ok(t && t.category === '案件' && t.due === '2026-12-18' && t.progress === '取り掛かり前', w + ' project via tasks view ' + JSON.stringify(t));
    await p.fill('#quickText2', '見本：棚の整理'); await p.press('#quickText2', 'Enter'); await p.waitForTimeout(200);
    t = await p.evaluate(() => GN.tasks().find(t => t.text === '見本：棚の整理')); ok(t && !t.due && !t.scheduled_at, w + ' tasks view no default date');
    await p.fill('#quickText2', '3時 見本：会議'); ok(await p.evaluate(() => /15:00$/.test((GNParse.parse('3時 見本：会議', {}).scheduled_at) || '')), w + ' 3時 -> 15:00');
    await p.screenshot({ path: __dirname + '/shots/qa-tasks-' + w + '.png' });
    if (w < 768) { await p.evaluate(() => document.querySelectorAll('.u435 .u435-t').forEach(e => e.remove())); const a = JSON.parse(await p.evaluate(audit)); ok(!a.horizontalOverflow && !a.spacingOffGrid.length && !a.smallTapTargets.length, w + ' audit ' + JSON.stringify([a.horizontalOverflow, a.spacingOffGrid, a.smallTapTargets, a.clippedText])); }
    await p.close();
  }
  ok(!errs.length, 'no page errors ' + errs.join('|'));
  console.log(r.join('\n')); await b.close(); })();
