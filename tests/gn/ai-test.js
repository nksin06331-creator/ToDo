const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const { makeGas } = require('./gas-mock');
const audit = fs.readFileSync(__dirname + '/../audit.js', 'utf8');
const PAGE = 'file://' + ROOT + '/index.html', EXEC = 'https://script.google.com/macros/s/TEST123/exec';
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
/* 見本の日付は、ブラウザと同じこの機械の時計の「今日」で作る（日本時間で作ると、夜中にずれて落ちる） */
const ld = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const T = ld(new Date());
const Y = ld(new Date(Date.now() - 86400e3));
const now = T + 'T00:00:00'; // 今日のいちばん早い時刻（夜中に流しても未来の時刻にならないように）
(async () => {
  const b = await chromium.launch();
  const gas = makeGas('' + ROOT + '/apps-script/Code.gs'); gas.ctx.setup();
  const sh = gas.ss.getSheetByName('AIメモ');
  ok(!!sh && sh.rows[0][1] === '日付' && sh.rows[0].length === 14, 'setup creates AIメモ sheet');
  const row = (id, d, sl, au, kd, ti, bo, src, key, st) => [id, d, sl, au, kd, ti, bo, src, key, st, now, now, false, ''];
  sh.rows.push(row('a1', T, '朝', 'Claude', '下準備', '見本：10時の打合せの資料', '前回の議事メモを確認しておく', 'Googleカレンダー', '下準備|cal|ev1', '未確認'));
  sh.rows.push(row('a2', T, '朝', 'Muse', '下準備', '見本：部品の入荷予定を確認', '', 'Notion', '下準備|notion|p1', '未確認'));
  sh.rows.push(row('a3', Y, '夕', 'Claude Duet', 'まとめ', '見本：昨日のまとめ', '完了 3 件、手待ち 1 件', 'スプレッドシート', 'まとめ|' + Y + '|夕', '確認済み'));
  sh.rows.push(row('a4', T, '朝', 'Claude Duet', 'AIの作業', '見本：週報の下書きを用意する', '', 'メモリー', 'work|weekly', '対応中'));
  for (const w of [1280, 390, 360]) {
    /* 前の幅で「確認した」にした分を戻す（幅ごとに同じ状態から始める） */
    sh.rows.forEach(r => { if (r[0] === 'a1' || r[0] === 'a2') r[9] = '未確認'; });
    const ctx = await b.newContext({ viewport: { width: w, height: 860 } });
    await ctx.route(EXEC, r => r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: gas.post(r.request().postData()) }));
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(PAGE + '#data'); await p.waitForTimeout(300);
    await p.fill('#sheetUrl', EXEC); await p.fill('#sheetKey', gas.props.KEY); await p.click('#sheetConnect'); await p.waitForTimeout(1200);
    await p.evaluate(() => GNSheet.syncNow()); await p.waitForTimeout(600);
    await p.evaluate(() => location.hash = 'today'); await p.waitForTimeout(400);
    const sum = await p.$$eval('#aiToday .ai-sum a', a => a.map(x => x.textContent));
    ok(sum.length === 2, w + ' today shows 2 unread ' + JSON.stringify(sum));
    await p.screenshot({ path: __dirname + '/shots/ai-today-' + w + '.png' });
    await p.evaluate(() => location.hash = 'ai'); await p.waitForTimeout(400);
    ok((await p.textContent('#todayText')).includes('未確認 2件'), w + ' head summary ' + await p.textContent('#todayText'));
    ok(await p.locator('#aiList .ai-it').count() === 3, w + ' list shows 3 (not work)');
    ok((await p.locator('#aiList .ai-slot').count()) && (await p.locator('#aiList .ai-slot').first().textContent()) === '朝イチ', w + ' slot label ' + (await p.textContent('#aiList')).slice(0, 200) + JSON.stringify(await p.evaluate(() => GN.ai().map(a => [a.date, a.slot, a.kind]))));
    await p.screenshot({ path: __dirname + '/shots/ai-' + w + '.png', fullPage: true });
    await p.evaluate(() => Promise.race([Promise.all(document.getAnimations().filter(x => { const t = x.effect && x.effect.getTiming && x.effect.getTiming(); return t && t.iterations !== Infinity; }).map(x => x.finished.catch(() => {}))), new Promise(r => setTimeout(r, 2000))])); await p.waitForTimeout(200);
    await p.evaluate(() => document.querySelectorAll('.u435').forEach(e => e.remove())); /* 消えていく途中の通知は測らない */
    const a = JSON.parse(await p.evaluate(audit));
    ok(!a.horizontalOverflow && !a.spacingOffGrid.length && !a.smallTapTargets.length && !a.clippedText.length, w + ' audit ' + JSON.stringify([a.spacingOffGrid, a.smallTapTargets, a.clippedText]));
    if (w === 1280) {
      await p.click('#aiList .ai-it.is-new .ai-ok >> nth=0'); await p.waitForTimeout(300);
      await p.evaluate(() => GNSheet.syncNow()); await p.waitForTimeout(600);
      const r1 = sh.rows.find(r => r[0] === 'a1');
      ok(r1[9] === '確認済み' && r1[11] > now, 'confirm syncs to sheet ' + r1[9] + ' ' + r1[11]);
      await p.click('.ai-tabs .u039-tab[data-f="new"]'); await p.waitForTimeout(900);
      ok(await p.locator('#aiList .ai-it').count() === 1, 'unread filter');
      await p.click('.ai-tabs .u039-tab[data-f="work"]'); await p.waitForTimeout(300);
      ok((await p.textContent('#aiList')).includes('対応中'), 'work tab shows AI task status');
      await p.screenshot({ path: __dirname + '/shots/ai-work-1280.png' });
      // AI edits a row in the sheet -> app updates
      sh.rows.find(r => r[0] === 'a4')[9] = '完了'; sh.rows.find(r => r[0] === 'a4')[11] = T + 'T23:59:00';
      await p.evaluate(() => GNSheet.syncNow()); await p.waitForTimeout(600);
      ok((await p.textContent('#aiList')).includes('完了'), 'sheet edit reaches app');
      await p.keyboard.press('Control+k'); await p.keyboard.type('部品の入荷'); await p.waitForTimeout(300);
      ok((await p.textContent('body')).includes('AIメモ'), 'palette finds AI memo');
    }
    ok(!errs.length, w + ' no errors ' + errs.join('|'));
    await ctx.close();
  }
  await b.close(); console.log(log.join('\n'));
})();
