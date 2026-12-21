const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const { makeGas } = require('../gn/gas-mock');
const PAGE = 'file://' + ROOT + '/index.html', EXEC = 'https://script.google.com/macros/s/TEST123/exec';
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
const ld = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); /* この機械の時計の日付（日本時間で作ると夜中にずれる） */
const T = ld(new Date()), now = T + 'T00:00:00'; const shots = process.argv[2] === 'shots';
const IMG = fs.readFileSync(__dirname + '/ph-small.txt', 'utf8').trim();
const far = ld(new Date(Date.now() + 3 * 86400e3));
// AIメモ：グラフ・進捗・数字・期限・手順・注意・流れ図・詳細・写真
const BODY = [
  '今週のまとめです。',
  '[数字] 期限切れ 3件 前日比 -2件 良',
  '[数字] 完了 12件 先週比 +4件 良',
  '[グラフ:棒] 今週の完了',
  '月 3', '火 5', '水 2件', '木 4', '金 6',
  '[グラフ:線] 停止時間（分）',
  '月 30', '火 12', '水 45', '木 8',
  '[進捗] 見本の段取り替え 7/10',
  '[進捗] 見本の棚卸し 100%',
  '[期限] 見本の提出 ' + far + ' 17:00',
  '> 注意：見本の機械は止めてから作業',
  '> 重要：見本の部品は今日中に発注',
  '受付 → 点検 → [修理] → 報告',
  '[手順] 見本の交換手順',
  '1. 電源を切る', '2. カバーを外す', '3. 部品を替える',
  '[詳細] くわしい説明',
  '見本の長い説明です。',
  '- 箇条書きもそのまま',
  '',
  '[写真] 見本の写真',
  IMG,
].join('\n');
(async () => {
  const b = await chromium.launch();
  for (const w of [1280, 390, 360]) {
    const gas = makeGas(ROOT + '/apps-script/Code.gs'); gas.ctx.setup();
    gas.ss.getSheetByName('AIメモ').rows.push(['g1', T, '朝', 'Muse', '準備', '見本：今週のまとめ', BODY, 'Notion', 'x|g1', '未確認', now, now, false, '']);
    const ctx = await b.newContext({ viewport: { width: w, height: 800 } });
    await ctx.route(EXEC, r => r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: gas.post(r.request().postData()) }));
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(PAGE + '#data'); await p.waitForTimeout(400);
    await p.fill('#sheetUrl', EXEC); await p.fill('#sheetKey', gas.props.KEY); await p.click('#sheetConnect'); await p.waitForTimeout(1200);
    await p.waitForFunction(() => GN.ai().length === 1, null, { timeout: 15000 }).catch(() => {});
    await p.evaluate(() => location.hash = 'ai'); await p.waitForTimeout(800);
    const P = w + ' ', it = p.locator('.ai-it[data-aid="g1"]');
    ok((await it.locator('.sm').textContent()).includes('今週のまとめです'), P + 'summary skips image');
    if (w === 1280) ok(/グラフ/.test(await it.locator('.ai-ch').textContent()) && /写真 1/.test(await it.locator('.ai-ch').textContent()), P + 'chips ' + await it.locator('.ai-ch').textContent());
    await it.locator('.ai-row').click(); await p.waitForTimeout(1500);
    ok(await it.locator('.rich-num').count() === 2 && (await it.locator('.rich-num b span').first().textContent()) === '3' && (await it.locator('.rich-num b').first().evaluate(e => parseFloat(getComputedStyle(e.querySelector('span')).fontSize))) >= 28, P + 'number cards');
    ok((await it.locator('.rich-num span.dn.good').count()) === 1 && (await it.locator('.rich-num span.up.good').count()) === 1, P + 'delta arrows');
    ok(await it.locator('.rich-gr').count() === 2 && await it.locator('.rich-gr .bar').count() === 5 && await it.locator('.rich-gr polyline.ln').count() === 1, P + 'graphs');
    ok((await it.locator('.rich-gr').first().getAttribute('aria-label')).includes('水 2件'), P + 'graph label with unit');
    ok(await p.evaluate(() => { const d = document.createElement('div'); d.innerHTML = GNRich.render('[グラフ:棒] t\n月 1\n火 2\n[期限] 提出 12/18 13:45', {}); return d.querySelectorAll('.bar').length === 2 && d.querySelectorAll('.rich-cd').length === 1; }), P + 'graph stops at next marker');
    ok(await it.locator('.rich-pg').count() === 2 && (await it.locator('.rich-pg').first().getAttribute('aria-valuenow')) === '70' && await it.locator('.rich-pg.is-full').count() === 1, P + 'progress');
    ok(/^あと 2日|^あと 3日/.test(await it.locator('.rich-cd strong').textContent()), P + 'countdown ' + await it.locator('.rich-cd strong').textContent());
    ok(await it.locator('.rich-call.is-warn').count() === 1 && await it.locator('.rich-call.is-alert').count() === 1, P + 'callouts');
    ok(await it.locator('.rich-flow span').count() === 4 && (await it.locator('.rich-flow .is-now').textContent()) === '修理' && await it.locator('.rich-flow .is-past').count() === 2, P + 'flow');
    ok(await it.locator('.rich-steps li').count() === 3, P + 'steps');
    await it.locator('.rich-steps label').nth(0).click(); await p.waitForTimeout(200);
    ok(await it.locator('.rich-steps input').nth(0).isChecked(), P + 'step check');
    ok(!(await it.locator('.rich-det').evaluate(e => e.open)) && await it.locator('.rich-det li').count() === 1, P + 'details closed with list');
    await it.locator('.rich-det summary').click(); await p.waitForTimeout(200);
    ok(await it.locator('.rich-det').evaluate(e => e.open), P + 'details opens');
    await it.locator('.rich-ph img').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
    ok(await it.locator('.rich-ph img').evaluate(e => e.complete && e.naturalWidth === 480), P + 'photo loads');
    ok(await it.locator('.rich-ph figcaption').textContent() === '見本の写真', P + 'photo caption');
    await it.locator('.rich-ph img').click(); await p.waitForTimeout(200);
    ok(await it.locator('.rich-ph.is-big').count() === 1, P + 'photo zoom');
    if (shots) { await it.locator('.ai-row').scrollIntoViewIfNeeded(); await p.screenshot({ path: __dirname + '/shots/ai4-' + w + '.png', fullPage: true }); }
    // 吹き出しに画像の文字が出ない
    const tip = await p.evaluate(() => { const el = document.querySelector('.ai-it[data-aid="g1"] .ai-row'); return GNTip && GNTip.content ? GNTip.content(el) : ''; }).catch(() => '');
    ok(!/base64/.test(tip), P + 'tooltip has no image text');
    // 再読み込みで手順の済みが残る
    await p.reload(); await p.waitForTimeout(1200); await p.evaluate(() => location.hash = 'ai'); await p.waitForTimeout(600);
    await p.locator('.ai-it[data-aid="g1"] .ai-row').click(); await p.waitForTimeout(600);
    ok(await p.locator('.ai-it[data-aid="g1"] .rich-steps input').nth(0).isChecked(), P + 'step kept after reload');
    // 危ない画像は出さない
    const bad = await p.evaluate(() => GNRich.render('[写真] x\ndata:image/svg+xml;base64,PHN2Zz4=') + GNRich.render('[写真] y javascript:alert(1)'));
    ok(!/<img/.test(bad), P + 'unsafe image rejected');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), P + 'no overflow');
    ok(errs.length === 0, P + 'no errors ' + errs.join('|'));
    await ctx.close();
  }
  await b.close(); console.log(log.join('\n'));
})();
