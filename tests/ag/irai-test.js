/* 依頼票から案件を取り込む：見本の依頼票でブックマークを動かし、業務ノートで案件に追加できるか */
const { chromium } = require('playwright'); const path = require('path');
const ROOT = path.resolve(__dirname, '../..'), APP = 'file://' + ROOT + '/index.html', FORM = 'file://' + __dirname + '/irai-form.html';
const SHOTS = process.argv[2] === 'shots' ? __dirname + '/shots/' : null;
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
(async () => {
  const b = await chromium.launch();
  for (const w of [1280, 390]) {
    const P = w + ' ';
    const ctx = await b.newContext({ viewport: { width: w, height: 860 } });
    const app = await ctx.newPage(); const errs = []; app.on('pageerror', e => errs.push(e.message));
    await app.goto(APP + '#data'); await app.waitForTimeout(600);
    const bm = await app.evaluate(() => GNIrai.bookmarklet);
    ok(bm.startsWith('javascript:') && !/[#\s]/.test(bm.slice(11)), P + 'bookmarklet is encoded');
    ok(await app.locator('.ir-box a.ir-bm').count() === 1, P + 'install link shown');
    const form = await ctx.newPage();
    await form.goto(FORM);
    await form.evaluate(() => { window.__opened = null; window.open = (u) => { window.__opened = u; }; });
    await form.evaluate(code => { (0, eval)(code); }, decodeURIComponent(bm.slice(11)));
    const url = await form.evaluate(() => window.__opened);
    ok(url && url.startsWith(APP + '#irai='), P + 'opens app with data');
    const d = JSON.parse(decodeURIComponent(url.split('#irai=')[1]));
    ok(d.name === '見本ライン 見本機 履歴データ保存機能追加' && d.line === 'ABC123' && d.machine === 'XY0001' && d.due === '2027/01/31' && d.kanri === '0009999' && d.req === '', P + 'reads fields ' + JSON.stringify(d).slice(0, 160));
    ok(d.reason.startsWith('見本の理由です') && d.body.includes('CSV で保存'), P + 'reads reason and body (skips ※ note)');
    await form.close();
    /* 枠（iframe）の中と、部品の中に隠れた部分（shadow root）にある依頼票も読めるか。新しいタブが止められたときは、このタブで開くか聞く */
    const fr = await ctx.newPage();
    await fr.setContent('<div id="h"></div><iframe id="f" style="width:900px;height:400px"></iframe>');
    await fr.evaluate(() => {
      const d = document.getElementById('f').contentDocument; d.open(); d.write('<body><div id="x"></div></body>'); d.close();
      const host = d.getElementById('x'), sr = host.attachShadow({ mode: 'open' });
      sr.innerHTML = '<div>管理No： 0008888</div><table><tr><td>依頼名 ：</td><td><input value="枠の中の見本"></td></tr><tr><td>■機番　：</td><td><input value="ZZ0002"></td></tr></table>';
      window.__opened = null; window.open = u => { window.__opened = u; return {}; };
    });
    await fr.evaluate(code => { (0, eval)(code); }, decodeURIComponent(bm.slice(11)));
    const furl = await fr.evaluate(() => window.__opened) || '';
    const fd = furl.includes('#irai=') ? JSON.parse(decodeURIComponent(furl.split('#irai=')[1])) : {};
    ok(fd.name === '枠の中の見本' && fd.machine === 'ZZ0002' && fd.kanri === '0008888', P + 'reads iframe + shadow root');
    await fr.evaluate(() => { window.__asked = ''; window.open = () => null; window.confirm = m => { window.__asked = m; return false; }; });
    await fr.evaluate(code => { (0, eval)(code); }, decodeURIComponent(bm.slice(11)));
    ok((await fr.evaluate(() => window.__asked)).includes('ポップアップ'), P + 'asks to open in same tab when popup blocked');
    await fr.close();
    await app.goto(url); await app.waitForTimeout(900);
    ok(await app.locator('#irWin').isVisible(), P + 'dialog opens');
    ok(!(await app.evaluate(() => location.hash)).includes('irai'), P + 'data removed from address');
    const v = n => app.locator(`#irForm [name="${n}"]`).inputValue();
    ok(await v('text') === d.name && await v('line_code') === 'ABC123' && await v('machine_number') === 'XY0001' && await v('due') === '2027-01-31' && await v('kanri') === '0009999', P + 'fields filled');
    ok((await v('memo')).includes('管理No 0009999') && !(await v('memo')).includes('CSV'), P + 'memo without body by default');
    await app.locator('#irForm [name="withBody"]').check();
    ok((await v('memo')).includes('CSV で保存'), P + 'body added when checked');
    await app.locator('#irForm [name="withBody"]').uncheck();
    if (SHOTS) await app.screenshot({ path: SHOTS + 'irai-' + w + '.png' });
    await app.locator('#irGo').click(); await app.waitForTimeout(500);
    const pj = await app.evaluate(() => GN.projects().filter(t => t.text.startsWith('見本ライン')));
    ok(pj.length === 1 && pj[0].line_code === 'ABC123' && pj[0].machine_number === 'XY0001' && pj[0].due === '2027-01-31' && pj[0].progress === '取り掛かり前' && pj[0].memo.includes('管理No 0009999'), P + 'project added');
    ok(!(await app.locator('#irWin').isVisible()), P + 'dialog closed');
    await app.evaluate(u => { location.hash = u.split('#')[1]; }, url); await app.waitForTimeout(800);
    ok(await app.locator('#irDup').isVisible(), P + 'duplicate warning');
    await app.keyboard.press('Escape'); await app.waitForTimeout(200);
    ok(!(await app.locator('#irWin').isVisible()), P + 'esc closes');
    ok(await app.evaluate(() => GN.projects().filter(t => t.text.startsWith('見本ライン')).length) === 1, P + 'no second add');
    ok(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), P + 'no overflow');
    await app.goto(APP + '#irai=%7Bbroken'); await app.waitForTimeout(700);
    ok(!(await app.locator('#irWin').isVisible()), P + 'broken data ignored');
    ok(errs.length === 0, P + 'errors none ' + errs.join('|'));
    await ctx.close();
  }
  await b.close(); console.log(log.join('\n'));
})();
