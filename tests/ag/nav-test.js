/* 2026-12-23：画面を切り替えても履歴が増えない（戻るボタンで前の画面に戻らない） */
const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const seed = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8'));
(async () => { const b = await chromium.launch(); const errs = [];
  for (const w of [1280, 390]) {
    const P = w + ' ';
    const p = await b.newPage({ viewport: { width: w, height: 900 } }); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(v => { if (!sessionStorage.getItem('s')) { localStorage.setItem('gyomu-note.v1', v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', '1'); } }, JSON.stringify(seed));
    await p.goto('file://' + ROOT + '/index.html#today'); await p.waitForTimeout(1200);
    const h0 = await p.evaluate(() => history.length);
    const nav = w > 767 ? '.u417 a[data-v="%"]' : '.u041 a[data-v="%"]';
    for (const v of ['tasks', 'projects', 'calendar']) { await p.click(nav.replace('%', v)); await p.waitForTimeout(400); }
    ok(await p.evaluate(() => location.hash) === '#calendar' && !(await p.isHidden('#v-calendar')), P + 'menu switches the view');
    ok(await p.evaluate(() => history.length) === h0, P + 'history does not grow (' + h0 + ')');
    await p.evaluate(() => GNGo('notes')); await p.waitForTimeout(300);
    ok(!(await p.isHidden('#v-notes')) && await p.evaluate(() => history.length) === h0, P + 'GNGo switches without history');
    await p.evaluate(() => { const t = GN.projects()[0]; GN.emit('gn:open', { kind: 'task', id: t.id }); }); await p.waitForTimeout(300);
    await p.evaluate(() => GNGo('project/' + encodeURIComponent(GN.projects()[0].id))); await p.waitForTimeout(400);
    ok(!(await p.isHidden('#v-project')) && await p.evaluate(() => history.length) === h0, P + 'project page opens without history');
    await p.close();
  }
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
  await b.close(); console.log(log.join('\n'));
})();
