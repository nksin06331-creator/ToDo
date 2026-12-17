/* 依頼票の一覧から：見本の一覧でブックマークを動かし、まとめて案件にできるか。登録済みの印と、空いている所に入れるボタンも確かめる */
const { chromium } = require('playwright'); const path = require('path');
const ROOT = path.resolve(__dirname, '../..'), APP = 'file://' + ROOT + '/index.html';
const LIST = 'file://' + __dirname + '/irai-list.html', FORM = 'file://' + __dirname + '/irai-form.html';
const SHOTS = process.argv[2] === 'shots' ? __dirname + '/shots/' : null;
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
async function run(ctx, bm, page) { const pg = await ctx.newPage(); await pg.setViewportSize({ width: 1280, height: 800 }); await pg.goto(page);
  await pg.evaluate(() => { window.__o = null; window.open = u => { window.__o = u; }; });
  await pg.evaluate(c => { (0, eval)(c); }, decodeURIComponent(bm.slice(11))); const u = await pg.evaluate(() => window.__o); await pg.close(); return u; }
(async () => {
  const b = await chromium.launch();
  for (const w of [1280, 390]) {
    const P = w + ' ';
    const ctx = await b.newContext({ viewport: { width: w, height: 860 } });
    const app = await ctx.newPage(); const errs = []; app.on('pageerror', e => errs.push(e.message));
    await app.goto(APP); await app.waitForTimeout(500);
    await app.evaluate(() => GN.addTask('案件', { text: '見本の装置B　回路変更', line_code: '', memo: '' }));
    const bm = await app.evaluate(() => GNIrai.bookmarklet);
    const url = await run(ctx, bm, LIST);
    ok(url && url.includes('#irai-list='), P + 'list mode url');
    const d = JSON.parse(decodeURIComponent(url.split('#irai-list=')[1]));
    ok(d.rows.length === 3, P + 'three rows ' + d.rows.length);
    ok(d.rows[0].title.startsWith('見本の装置A') && d.rows[0].title.endsWith('長い名前の依頼') && d.rows[0].no === 'aaa1-0001' && d.rows[0].who === '見本 太郎' && d.rows[0].date === '2026-11-24' && d.rows[0].days === '23', P + 'row fields ' + JSON.stringify(d.rows[0]).slice(0, 140));
    ok(d.rows[0].url === 'https://example.com/doc/aaa1' && d.rows[2].url === '', P + 'https links only');
    await app.goto(url); await app.waitForTimeout(900);
    ok(await app.locator('#irList').isVisible(), P + 'list dialog');
    ok(await app.locator('#irLItems li').count() === 3 && await app.locator('#irLItems li.is-have').count() === 1, P + 'one registered');
    ok(!(await app.locator('#irLItems li.is-have input').isChecked()) && await app.locator('#irLItems li:not(.is-have) input:checked').count() === 2, P + 'new ones checked');
    ok((await app.locator('#irLGo').textContent()).includes('2 件'), P + 'button count');
    if (SHOTS) await app.screenshot({ path: SHOTS + 'irai-list-' + w + '.png' });
    await app.locator('#irLGo').click(); await app.waitForTimeout(500);
    const pj = await app.evaluate(() => GN.projects().map(t => ({ text: t.text, memo: t.memo })));
    const a = pj.find(t => t.text.startsWith('見本の装置A'));
    ok(pj.length === 3 && a && a.memo.includes('文書No aaa1-0001') && a.memo.includes('依頼票 https://example.com/doc/aaa1'), P + 'added two ' + pj.length);
    const url2 = await run(ctx, bm, LIST); await app.goto(url2); await app.waitForTimeout(900);
    ok(await app.locator('#irLItems li.is-have').count() === 3 && (await app.locator('#irLGo').isDisabled()), P + 'second time all registered');
    await app.keyboard.press('Escape'); await app.waitForTimeout(200);
    /* 一覧で入れた案件に、依頼票の画面から空いている所を足す */
    await app.evaluate(() => { const t = GN.projects().find(t => t.text.startsWith('見本の装置A')); GN.updateTask(t.id, { text: '見本ライン 見本機 履歴データ保存機能追加' }); });
    const url3 = await run(ctx, bm, FORM); await app.goto(url3); await app.waitForTimeout(900);
    ok(await app.locator('#irDup').isVisible() && await app.locator('#irFill').count() === 1, P + 'form finds listed project');
    await app.locator('#irFill').click(); await app.waitForTimeout(400);
    const t = await app.evaluate(() => GN.projects().find(t => t.text.startsWith('見本ライン')));
    ok(t.line_code === 'ABC123' && t.machine_number === 'XY0001' && t.due === '2027-01-31' && t.memo.includes('管理No 0009999') && t.memo.includes('文書No aaa1-0001'), P + 'filled empty fields');
    ok(await app.evaluate(() => GN.projects().length) === 3, P + 'no extra project');
    ok(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), P + 'no overflow');
    ok(errs.length === 0, P + 'errors none ' + errs.join('|'));
    await ctx.close();
  }
  await b.close(); console.log(log.join('\n'));
})();
