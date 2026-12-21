const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright');
const { makeGas } = require('../gn/gas-mock');
const PAGE = 'file://' + ROOT + '/index.html', EXEC = 'https://script.google.com/macros/s/TEST123/exec';
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
const ld = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); /* この機械の時計の日付 */
const J = d => ld(new Date(Date.now() - d * 86400e3));
const T = J(0), now = T + 'T00:00:00'; /* 今日のいちばん早い時刻 */ const shots = process.argv[2] === 'shots';
// AIメモ：提案を直して追加・見送る、AIへの返事、古い確認済みを畳む
(async () => {
  const b = await chromium.launch();
  for (const w of [1280, 390]) {
    const gas = makeGas(ROOT + '/apps-script/Code.gs'); gas.ctx.setup();
    const sh = gas.ss.getSheetByName('AIメモ');
    const row = (id, d, sl, kd, ti, bo, st) => [id, d, sl, 'Claude', kd, ti, bo, 'Notion', kd + '|' + id, st, now, now, false, ''];
    sh.rows.push(row('r1', T, '朝', '準備', '見本：提案', '提案です。\n- [タスク] 明日10時 見本の点検 高\n- [予定] 12/28 14時 見本の打合せ\n- [タスク] 見本の片付け', '未確認'));
    sh.rows.push(row('r2', J(2), '夕', 'メモ', '見本：最近の確認済み', '最近', '確認済み'));
    sh.rows.push(row('o1', J(9), '朝', 'メモ', '見本：古い確認済み1', '古い', '確認済み'));
    sh.rows.push(row('o2', J(12), '夕', 'メモ', '見本：古い確認済み2', '古い', '確認済み'));
    sh.rows.push(row('o3', J(10), '朝', '注意', '見本：古い未確認', '古いけど未確認', '未確認'));
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } });
    await ctx.route(EXEC, r => r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: gas.post(r.request().postData()) }));
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(PAGE + '#data'); await p.waitForTimeout(400);
    await p.fill('#sheetUrl', EXEC); await p.fill('#sheetKey', gas.props.KEY); await p.click('#sheetConnect'); await p.waitForTimeout(1200);
    await p.evaluate(() => GNSheet.syncNow()); await p.waitForTimeout(600);
    await p.waitForFunction(() => GN.ai().length === 5, null, { timeout: 15000 }).catch(() => {});
    await p.evaluate(() => location.hash = 'ai'); await p.waitForTimeout(800);
    const P = w + ' ';
    // 6 過去を畳む
    const ids = await p.$$eval('#aiList > .ai-day .ai-it', es => es.map(e => e.dataset.aid));
    ok(ids.includes('r1') && ids.includes('r2') && ids.includes('o3') && !ids.includes('o1') && !ids.includes('o2'), P + 'old confirmed folded ' + ids);
    ok((await p.textContent('.ai-past')).includes('2件'), P + 'past button count ' + await p.textContent('.ai-past'));
    await p.click('.ai-past'); await p.waitForTimeout(400);
    ok(await p.locator('.ai-past-box .ai-it').count() === 2 && await p.getAttribute('.ai-past', 'aria-expanded') === 'true', P + 'past opens');
    await p.click('.ai-past'); await p.waitForTimeout(300);
    ok(await p.locator('.ai-past-box').isHidden(), P + 'past closes');
    await p.click('#v-ai .u039-tab[data-f="new"]'); await p.waitForTimeout(500);
    ok(await p.locator('.ai-past').count() === 0 && await p.locator('.ai-it[data-aid="o3"]').count() === 1, P + 'unread tab: no fold, old unread shown');
    await p.click('#v-ai .u039-tab[data-f="all"]'); await p.waitForTimeout(500);
    // 2 提案を直して追加
    const it1 = p.locator('.ai-it[data-aid="r1"]');
    await it1.locator('.ai-row').click(); await p.waitForTimeout(600);
    const pr0 = it1.locator('.rich-prop').nth(0);
    ok(await pr0.locator('.pe').count() === 1 && await pr0.locator('.ps').count() === 1 && await pr0.locator('.pa').count() === 1, P + 'edit/skip/add buttons');
    await pr0.locator('.pe').click(); await p.waitForTimeout(300);
    ok(await pr0.locator('.pf').count() === 1 && (await pr0.locator('.pe-t').inputValue()) === '見本の点検' && (await pr0.locator('.pe-p').inputValue()) === '高', P + 'edit form prefilled');
    const d0 = await pr0.locator('.pe-d').inputValue(); const d2 = J(-3);
    await pr0.locator('.pe-t').fill('見本の点検（直した）');
    await pr0.locator('.pe-d').evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, d2);
    await pr0.locator('.pe-p').selectOption('低'); await p.waitForTimeout(200);
    ok((await pr0.locator('.pt b').textContent()) === '見本の点検（直した）' && (await pr0.locator('.pt small').textContent()).includes('優先度 低'), P + 'label follows edits ' + await pr0.locator('.pt').textContent());
    if (shots) { await pr0.scrollIntoViewIfNeeded(); await p.screenshot({ path: __dirname + '/shots/ai3-edit-' + w + '.png' }); }
    await pr0.locator('.pa').click(); await p.waitForTimeout(500);
    const t = await p.evaluate(() => GN.tasks().slice(-1)[0]);
    ok(t.text === '見本の点検（直した）' && t.priority === '低' && t.due === d2 && !t.scheduled_at, P + 'edited task added (due only) ' + JSON.stringify([t.text, t.priority, t.scheduled_at, d0]));
    ok(await pr0.evaluate(e => e.classList.contains('is-done')) && (await pr0.textContent()).includes('追加済み'), P + 'marked added');
    // 9 見送る
    const pr1 = it1.locator('.rich-prop').nth(1);
    await pr1.locator('.ps').click(); await p.waitForTimeout(400);
    ok(await pr1.evaluate(e => e.classList.contains('is-skip')) && (await pr1.textContent()).includes('見送りました'), P + 'skip marked');
    ok(!(await p.evaluate(() => GN.calItems().some(i => i.title === '見本の打合せ'))), P + 'skip adds nothing');
    // 8 返事
    await it1.locator('.ai-re-q button', { hasText: 'もっと短く' }).click(); await p.waitForTimeout(300);
    ok((await it1.locator('.ai-re-s b').textContent()) === 'もっと短く' && await it1.locator('.ai-rep').count() === 1, P + 'quick reply saved');
    await it1.locator('.ai-re-f input').fill('見本：明日に回して'); await it1.locator('.ai-re-f button').click(); await p.waitForTimeout(300);
    ok((await it1.locator('.ai-re-s b').textContent()) === '見本：明日に回して', P + 'free reply saved');
    if (shots) { await it1.locator('.ai-re').scrollIntoViewIfNeeded(); await p.screenshot({ path: __dirname + '/shots/ai3-reply-' + w + '.png' }); }
    // 同期：シートの「その他」に入る
    await p.evaluate(() => GNSheet.syncNow()); await p.waitForTimeout(800);
    const extra = JSON.parse(sh.rows.find(r => r[0] === 'r1')[13] || '{}');
    ok(extra.reply === '見本：明日に回して' && extra.reply_at, P + 'reply synced ' + JSON.stringify(extra.reply));
    ok(extra.proposals && extra.proposals.p0.result === '追加' && /名前/.test(extra.proposals.p0.changed) && /日付/.test(extra.proposals.p0.changed) && extra.proposals.p1.result === '見送り', P + 'proposal results synced ' + JSON.stringify(extra.proposals));
    // 描き直し後も残る
    const it1b = p.locator('.ai-it[data-aid="r1"]');
    ok((await it1b.locator('.rich-prop').nth(1).textContent()).includes('見送りました') && (await it1b.locator('.ai-re-s b').textContent()) === '見本：明日に回して', P + 'kept after rerender');
    // ほかの端末：結果が届く
    const ctx2 = await b.newContext({ viewport: { width: w, height: 800 } });
    await ctx2.route(EXEC, r => r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: gas.post(r.request().postData()) }));
    const q = await ctx2.newPage(); await q.goto(PAGE + '#data'); await q.waitForTimeout(400);
    await q.fill('#sheetUrl', EXEC); await q.fill('#sheetKey', gas.props.KEY); await q.click('#sheetConnect'); await q.waitForTimeout(1200);
    await q.evaluate(() => location.hash = 'ai'); await q.waitForTimeout(600);
    await q.locator('.ai-it[data-aid="r1"] .ai-row').click(); await q.waitForTimeout(500);
    ok((await q.locator('.ai-it[data-aid="r1"] .rich-prop').nth(0).textContent()).includes('追加済み') && (await q.locator('.ai-it[data-aid="r1"] .rich-prop').nth(1).textContent()).includes('見送りました'), P + 'other device sees results');
    await ctx2.close();
    // 見送りの取り消し
    const pr2 = p.locator('.ai-it[data-aid="r1"] .rich-prop').nth(2);
    await pr2.locator('.ps').click(); await p.waitForTimeout(300);
    await p.locator('.u435-un').last().click().catch(e => console.log('undo click', e.message.split('\n')[0])); await p.waitForTimeout(400);
    ok(!(await pr2.evaluate(e => e.classList.contains('is-skip'))) && await pr2.locator('.pa').count() === 1, P + 'skip undo');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), P + 'no overflow');
    ok(errs.length === 0, P + 'no errors ' + errs.join('|'));
    await ctx.close();
  }
  await b.close(); console.log(log.join('\n'));
})();
