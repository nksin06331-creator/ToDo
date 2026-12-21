const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const { makeGas } = require('../gn/gas-mock');
const PAGE = 'file://' + ROOT + '/index.html', EXEC = 'https://script.google.com/macros/s/TEST123/exec';
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
const ld = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); /* この機械の時計の日付 */
const T = ld(new Date());
const now = T + 'T00:00:00'; /* 今日のいちばん早い時刻（夜中に流しても未来の時刻にならないように） */ const shots = process.argv[2] === 'shots';
(async () => {
  const b = await chromium.launch();
  for (const w of [1280, 390]) {
    const gas = makeGas('' + ROOT + '/apps-script/Code.gs'); gas.ctx.setup();
    const sh = gas.ss.getSheetByName('AIメモ');
    const row = (id, sl, au, kd, ti, bo, src, st) => [id, T, sl, au, kd, ti, bo, src, kd + '|' + id, st, now, now, false, ''];
    sh.rows.push(row('r1', '朝', 'Claude', '準備', '見本：今日の段取り', '今日やることを整理しました。\n\n## 提案\n- [タスク] 明日10時 見本センサーの点検 高\n- [予定] 12/28 14時 見本の打合せ\n\n## 在庫\n| 部品 | 数 | 置き場 |\n|---|---|---|\n| 見本ボルト | 12 | 棚A |\n| 見本ナット | 3 | 棚B |\n\n- [ ] 見本の資料を印刷\n- [x] 見本のメール確認\n\n手順書 https://docs.google.com/document/d/abc123/edit\nhttps://www.notion.so/sample-page', 'Googleカレンダー', '未確認'));
    for (let i = 2; i <= 9; i++) sh.rows.push(row('r' + i, i % 2 ? '朝' : '夕', 'Muse', '注意', '見本：お知らせ ' + i, '見本の内容 ' + i + '\n- 箇条書きの一つ目\n- 二つ目', 'Notion', '未確認'));
    const ctx = await b.newContext({ viewport: { width: w, height: 760 } });
    await ctx.route(EXEC, r => r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: gas.post(r.request().postData()) }));
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(PAGE + '#data'); await p.waitForTimeout(400);
    await p.fill('#sheetUrl', EXEC); await p.fill('#sheetKey', gas.props.KEY); await p.click('#sheetConnect'); await p.waitForTimeout(1200);
    await p.evaluate(() => GNSheet.syncNow()); await p.waitForTimeout(600);
    await p.evaluate(() => location.hash = 'ai'); await p.waitForTimeout(800);
    const P = w + ' ';
    ok(await p.locator('#aiList .ai-it').count() === 9, P + '9 items');
    const it1 = p.locator('.ai-it[data-aid="r1"]');
    ok(!(await it1.evaluate(e => e.classList.contains('is-open'))), P + 'collapsed by default');
    ok((await it1.locator('.sm').textContent()).includes('今日やることを整理'), P + 'summary line');
    if (w === 1280) ok((await it1.locator('.ai-ch').textContent()).includes('提案 2') && (await it1.locator('.ai-ch').textContent()).includes('表'), P + 'chips ' + await it1.locator('.ai-ch').textContent());
    const h0 = await it1.evaluate(e => e.offsetHeight);
    if (shots) await p.screenshot({ path: __dirname + '/shots/ai2-list-' + w + '.png' });
    await it1.locator('.ai-row').click(); await p.waitForTimeout(600);
    ok(await it1.evaluate(e => e.classList.contains('is-open')) && (await it1.evaluate(e => e.offsetHeight)) > h0 + 200, P + 'opens on click');
    ok(await it1.locator('table tbody tr').count() === 2 && (await it1.locator('th').first().textContent()) === '部品', P + 'table rendered');
    ok(await it1.locator('.rich-card').count() === 2 && (await it1.locator('.rich-card').first().textContent()).includes('手順書') && (await it1.locator('.rich-card').nth(1).textContent()).includes('Notion'), P + 'link cards');
    ok(await it1.locator('.rich-chk input').count() === 2 && await it1.locator('.rich-chk input').nth(1).isChecked(), P + 'checklist');
    ok(await it1.locator('.rich-prop').count() === 2, P + 'two proposals');
    ok((await it1.locator('.rich-prop').first().textContent()).includes('見本センサーの点検') && (await it1.locator('.rich-prop').first().textContent()).includes('高'), P + 'proposal parsed ' + (await it1.locator('.rich-prop').first().textContent()));
    if (shots) { await it1.scrollIntoViewIfNeeded(); await p.screenshot({ path: __dirname + '/shots/ai2-open-' + w + '.png', fullPage: false }); }
    // proposals
    const nT = await p.evaluate(() => GN.tasks().length), nE = await p.evaluate(() => GN.events ? GN.events().length : GN.calItems().length);
    await it1.locator('.rich-prop').first().locator('.pa').click(); await p.waitForTimeout(500);
    const t = await p.evaluate(() => GN.tasks().slice(-1)[0]);
    ok((await p.evaluate(() => GN.tasks().length)) === nT + 1 && t.text === '見本センサーの点検' && t.priority === '高' && !!t.due && !t.scheduled_at, P + 'task added (due only) ' + JSON.stringify([t.text, t.priority, t.scheduled_at]));
    ok((await it1.locator('.rich-prop').first().textContent()).includes('追加済み') && await it1.evaluate(e => e.classList.contains('is-open')), P + 'marked added, stays open');
    await it1.locator('.rich-prop').nth(1).locator('.pa').click(); await p.waitForTimeout(500);
    const ev = await p.evaluate(() => GN.calItems().filter(i => i.title === '見本の打合せ').map(i => i.date + ' ' + i.time));
    ok(ev.length === 1 && /-12-28 14:00/.test(ev[0]), P + 'event added ' + JSON.stringify(ev));
    // check persists locally
    await it1.locator('.rich-chk input').first().check(); await p.waitForTimeout(200);
    // confirm: no rerender, keeps scroll
    await p.evaluate(() => window.scrollTo(0, 400)); await p.waitForTimeout(300);
    const it5 = p.locator('.ai-it[data-aid="r5"]'); await it5.scrollIntoViewIfNeeded();
    const y0 = await p.evaluate(() => scrollY);
    await p.evaluate(() => { window.__mark = document.querySelector('.ai-it[data-aid="r5"]'); });
    await it5.locator('.ai-ok').click(); await p.waitForTimeout(900);
    ok(await p.evaluate(() => window.__mark.isConnected && window.__mark.querySelector('.ai-ok').classList.contains('is-on')), P + 'confirm in place (no rerender)');
    ok(Math.abs((await p.evaluate(() => scrollY)) - y0) < 4, P + 'scroll kept ' + y0 + ' -> ' + await p.evaluate(() => scrollY));
    ok((await it5.locator('.ai-ok').textContent()).includes('確認済み') || w < 768, P + 'label 確認済み');
    ok(await it1.evaluate(e => e.classList.contains('is-open')), P + 'other item stays open');
    await p.evaluate(() => GNSheet.syncNow()); await p.waitForTimeout(700);
    ok(sh.rows.find(r => r[0] === 'r5')[9] === '確認済み', P + 'status synced to sheet');
    ok(await it1.evaluate(e => e.isConnected ? e.classList.contains('is-open') : true) && await p.locator('.ai-it[data-aid="r1"].is-open').count() === 1, P + 'open kept after sync rerender');
    ok(await p.locator('.ai-it[data-aid="r1"] .rich-chk input').first().isChecked(), P + 'check kept after rerender');
    ok((await p.locator('.ai-it[data-aid="r1"] .rich-prop').first().textContent()).includes('追加済み'), P + 'added kept after rerender');
    // unconfirm
    await p.locator('.ai-it[data-aid="r5"] .ai-ok').click(); await p.waitForTimeout(400);
    ok(await p.locator('.ai-it[data-aid="r5"].is-new').count() === 1, P + 'unconfirm');
    // 未確認 filter: confirmed item leaves
    await p.click('#v-ai .u039-tab[data-f="new"]'); await p.waitForTimeout(500);
    const c0 = await p.locator('#aiList .ai-it').count();
    await p.locator('#aiList .ai-it .ai-ok').first().click(); await p.waitForTimeout(1000);
    ok(await p.locator('#aiList .ai-it').count() === c0 - 1, P + 'new filter: confirmed slides away ' + c0);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), P + 'no overflow');
    if (shots) await p.screenshot({ path: __dirname + '/shots/ai2-new-' + w + '.png' });
    ok(errs.length === 0, P + 'no errors ' + errs.join('|'));
    await ctx.close();
  }
  await b.close(); console.log(log.join('\n'));
})();
