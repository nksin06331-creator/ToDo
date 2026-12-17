/* 依頼票の貼り付け：HTML の形・文字だけの形・追加の窓への貼り付けから、案件の窓に入るか（見本はすべて架空） */
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const ROOT = path.resolve(__dirname, '../..'), APP = 'file://' + ROOT + '/index.html';
const SHOTS = process.argv[2] === 'shots' ? __dirname + '/shots/' : null;
const HTML = fs.readFileSync(__dirname + '/irai-form.html', 'utf8');
/* 文字だけの形：入力欄の中身が抜けたコピー（前にもらった貼り付けと同じ並び方の見本） */
const TEXT_EMPTY = ['製作・工事依頼票', '承認中', '管理No： 0007777', '依頼名 ： *', '', '　　■依頼理由', '*', '', '　　■ラインコード　　　：', '*', '', '　　■機番　　　　　　　：', '*', '', '　　■希望納期', '*', '　　■依頼内容', '　　※図面や詳細資料は添付ファイルに保存願います', '*', '', '見本の依頼内容 1 行目', '見本の依頼内容 2 行目', '', '　　■効果', '*'].join('\n');
/* 文字だけの形：入力欄の中身も入っていたとき */
const TEXT_FULL = ['管理No： 0006666', '依頼名 ： *見本の装置 回路変更', '　　■依頼理由', '*', '見本の理由', '　　■ラインコード　　　：', '*', 'LN0001', '　　■機番　　　　　　　：', '*', 'MC0001', '　　■希望納期', '*', '2027/02/10', '　　■依頼内容', '*', '見本の内容', '　　■受付番号　　　　　　：', 'Z9X0001', '　　■備考　　　　　 　　　：', '製作工事依頼一覧№99-0456'].join('\n');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
async function paste(p, sel, html, text) {
  await p.evaluate(([sel, html, text]) => { const t = document.querySelector(sel); t.focus(); const dt = new DataTransfer(); if (html) dt.setData('text/html', html); if (text) dt.setData('text/plain', text); t.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, [sel, html, text]);
  await p.waitForTimeout(400);
}
(async () => {
  const b = await chromium.launch();
  for (const w of [1280, 390]) {
    const P = w + ' ';
    const p = await b.newPage({ viewport: { width: w, height: 860 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(APP + '#projects'); await p.waitForTimeout(700);
    const v = n => p.locator(`#irForm [name="${n}"]`).inputValue();
    const btn = p.locator('#viewActs .ir-btn');
    ok(await btn.count() === 1, P + 'button on projects');
    await btn.click(); await p.waitForTimeout(300);
    ok(await p.locator('#irWin').isVisible() && await p.evaluate(() => document.activeElement.id) === 'irPaste', P + 'opens with paste zone focused');
    /* 1. HTML の形（入力欄の中身つき） */
    await paste(p, '#irPaste', HTML, 'ignored');
    ok(await v('text') === '見本ライン 見本機 履歴データ保存機能追加' && await v('line_code') === 'ABC123' && await v('machine_number') === 'XY0001' && await v('due') === '2027-01-31' && await v('kanri') === '0009999', P + 'html paste fills fields');
    ok((await p.locator('#irGot').textContent()).includes('読み取れたもの') && !(await p.locator('#irGot').textContent()).includes('読めなかった'), P + 'report all read');
    if (SHOTS) await p.screenshot({ path: SHOTS + 'irai-paste-' + w + '.png' });
    /* 2. 文字だけ（中身が抜けている） */
    await paste(p, '#irPaste', '', TEXT_EMPTY);
    ok(await v('kanri') === '0007777' && await v('text') === '' && await v('line_code') === '', P + 'empty text: kanri only');
    ok((await p.locator('#irGot').textContent()).includes('読めなかったもの') && await p.locator('#irGot.is-bad').count() === 1, P + 'empty text: tells what is missing');
    await p.locator('#irForm [name="withBody"]').check();
    ok((await v('memo')).includes('見本の依頼内容 1 行目') && (await v('memo')).includes('2 行目') && !(await v('memo')).includes('※'), P + 'empty text: body read');
    /* 3. 文字だけ（中身が入っている） */
    await paste(p, '#irPaste', '', TEXT_FULL);
    ok(await v('text') === '見本の装置 回路変更' && await v('line_code') === 'LN0001' && await v('machine_number') === 'MC0001' && await v('due') === '2027-02-10' && await v('kanri') === '0006666', P + 'full text fills fields');
    await p.locator('#irGo').click(); await p.waitForTimeout(400);
    ok(await p.evaluate(() => GN.projects().some(t => t.text === '見本の装置 回路変更' && t.line_code === 'LN0001')), P + 'added');
    ok(await p.evaluate(() => GN.projects().some(t => t.text === '見本の装置 回路変更' && t.request_no === '99-0456' && t.accept_no === 'Z9X0001')), P + 'request_no from 備考, accept_no from 受付番号');
    /* 番号で重複を見張る */
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    await p.evaluate(() => GNIrai.open({})); await p.waitForTimeout(200);
    await paste(p, '#irPaste', '', TEXT_FULL);
    ok(await p.locator('#irDup').isVisible() && (await p.locator('#irDup').textContent()).includes('依頼No. 99-0456'), P + 'dup by request_no');
    await p.locator('#irForm [name="request_no"]').fill('99-9999'); await p.locator('#irForm [name="request_no"]').dispatchEvent('input'); await p.waitForTimeout(100);
    ok(await p.locator('#irDup').isVisible() && (await p.locator('#irDup').textContent()).includes('受付番号 Z9X0001'), P + 'dup by accept_no');
    await p.locator('#irForm [name="accept_no"]').fill('Z9X9999'); await p.locator('#irForm [name="accept_no"]').dispatchEvent('input'); await p.waitForTimeout(100);
    ok(!(await p.locator('#irDup').isVisible()), P + 'different numbers: not a dup even with same name');
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    const dupToast = await p.evaluate(async () => {
      const a = GN.projects().find(t => t.request_no === '99-0456');
      const b = GN.addTask('案件', { text: '見本の別の依頼', request_no: '' });
      const msgs = []; document.addEventListener('gn:toast', e => msgs.push(e.detail && e.detail.msg));
      GN.emit('gn:open', { kind: 'task', id: b.id, ids: [] }); await new Promise(r => setTimeout(r, 500));
      const inp = document.querySelector('[data-k="request_no"]'); inp.value = '99-0456'; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); inp.blur();
      await new Promise(r => setTimeout(r, 1200));
      return msgs.concat([...document.querySelectorAll('.u435-toast,[class*="toast"]')].map(e => e.textContent)).join('|');
    });
    ok(dupToast.includes('でも使われています'), P + 'detail panel warns on same request_no');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    /* 4. 追加の窓に貼り付けても、依頼票ならこちらに回す */
    await p.evaluate(() => GNAdd.open({ type: '案件' })); await p.waitForTimeout(300);
    await paste(p, '#addWin .aw-in', HTML, TEXT_EMPTY);
    await p.waitForTimeout(300);
    ok(await p.locator('#irWin').isVisible() && !(await p.evaluate(() => GNAdd.isOpen())) && await v('line_code') === 'ABC123', P + 'paste in add window goes to dialog');
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    /* 5. 普通の文の貼り付けは、追加の窓のまま */
    await p.evaluate(() => GNAdd.open({ type: 'タスク' })); await p.waitForTimeout(300);
    await paste(p, '#addWin .aw-in', '', '明日 部品を頼む');
    ok(await p.evaluate(() => GNAdd.isOpen()) && !(await p.locator('#irWin').isVisible()), P + 'normal paste untouched');
    await p.evaluate(() => GNAdd.close()); await p.waitForTimeout(250);
    /* 6. 貼り付けた HTML の中のプログラムは動かさない */
    await p.evaluate(() => GNIrai.open({})); await p.waitForTimeout(300);
    await paste(p, '#irPaste', '<img src=x onerror="window.__bad=1"><script>window.__bad=2</script>' + HTML, '');
    ok(!(await p.evaluate(() => window.__bad)), P + 'no script runs');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), P + 'no overflow');
    ok(errs.length === 0, P + 'errors none ' + errs.join('|'));
    await p.close();
  }
  await b.close(); console.log(log.join('\n'));
})();
