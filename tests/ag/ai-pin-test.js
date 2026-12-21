/* AIメモ：頭の中の地図と今日の段取りを上に固定する（中身はすべて見本） */
const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const SHOT = process.argv[2] === 'shots';
const ld = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); /* この機械の時計の日付（日本時間で作ると夜中にずれる） */
const T = ld(new Date()), Y = ld(new Date(Date.now() - 86400e3));
const HEAD = ['抱えていることが多めです。', '[数字] 抱えていること 12件', '[数字] 期限が2日以内 2件 悪', '[進捗] 頭の負荷 6/10', '[グラフ:棒] 分野ごと', '仕事 8件', '生活 3件', 'その他 1件',
  '## 忘れていそう', '- 見本の装置：取り掛かり前のまま 30 日', '[詳細] 抱えていること一覧', '- 仕事：見本の回路修正', '- 生活：見本の手続き'].join('\n');
const DAN = ['明日は期限が 2 件です。', '[手順] 今日の残り', '1. 見本の確認', '2. 見本の書類', '', '[手順] 明日', '1. 見本のバックアップ', '2. 見本の作業', '', '[数字] 今週の完了 5件', '[数字] 残りのタスク 4件'].join('\n');
const mk = (id, date, kind, title, body, st) => ({ id, date, slot: '朝', author: 'Claude', kind, title, body, source: 'まとめ', dedup_key: kind, status: st || '未確認', created_at: date + 'T08:00:00', updated_at: date + 'T08:00:00' });
function seed() { const d = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8')); d.links = [];
  d.ai = [mk('hd1', T, '頭の中', '頭の中：12件・負荷6（ふつう）', HEAD), mk('hd0', Y, '頭の中', '古い頭の中', '古い'), mk('dn1', T, '段取り', '段取り：見本の確認と書類', DAN),
    mk('mo1', T, '見落とし', '見本の案件：期限が過ぎている', '見本の案件の期限が過ぎています。'), mk('sj1', Y, '下準備', '見本の提出：前の調査が土台に', '前の調査が使えます。', '確認済み')];
  return JSON.stringify(d); }
(async () => { const b = await chromium.launch(); const errs = [];
  for (const w of [1280, 390]) {
    const P = w + ' ';
    const p = await b.newPage({ viewport: { width: w, height: 900 } }); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(v => { if (!sessionStorage.getItem('s')) { localStorage.setItem('gyomu-note.v1', v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', '1'); } }, seed());
    await p.goto('file://' + ROOT + '/index.html#ai'); await p.waitForTimeout(1200);
    const pins = await p.$$eval('#aiList .ai-pins .ai-it', es => es.map(e => ({ id: e.dataset.aid, open: e.classList.contains('is-open') })));
    ok(pins.length === 2 && pins[0].id === 'hd1' && pins[1].id === 'dn1', P + 'two pins, newest 頭の中 first ' + JSON.stringify(pins));
    ok(pins.every(x => x.open), P + 'pins open from the start');
    ok(await p.$eval('#aiList', e => e.firstElementChild.classList.contains('ai-pins-h')), P + 'pins are at the top');
    ok(await p.$$eval('#aiList .ai-day .ai-it', es => es.map(e => e.dataset.aid)).then(a => a.includes('hd0') && a.includes('mo1') && !a.includes('hd1') && !a.includes('dn1')), P + 'older 頭の中 stays in list, pins not repeated');
    ok(await p.$eval('[data-aid="hd1"] .rich', e => !!e.querySelector('.rich-num') && !!e.querySelector('.rich-gr') && /頭の負荷/.test(e.textContent)), P + 'map renders numbers, meter, graph');
    ok(await p.$eval('[data-aid="hd1"] .rich', e => e.querySelectorAll('.rich-num').length === 2 && !!e.querySelector('.rich-num.is-bad') && !/\[数字\]/.test(e.textContent)), P + 'number card with digits in its name');
    ok(await p.$eval('[data-aid="dn1"] .rich-nums', e => getComputedStyle(e).gridTemplateColumns.split(' ').length >= 2), P + 'number cards side by side');
    ok(await p.$eval('[data-aid="dn1"] .rich', e => /今日の残り/.test(e.textContent) && /明日/.test(e.textContent)), P + 'two step lists render');
    if (SHOT) await p.screenshot({ path: __dirname + '/shots/ai-pin-' + w + '.png', fullPage: true });
    await p.click('[data-aid="hd1"] .ai-row'); await p.waitForTimeout(300);
    ok(await p.$eval('[data-aid="hd1"]', e => !e.classList.contains('is-open')), P + 'pin can be closed');
    await p.goto('file://' + ROOT + '/index.html#today'); await p.waitForTimeout(1000);
    const first = await p.$$eval('#aiToday .ai-sum a .kd', es => es.map(e => e.textContent));
    ok(first[0] === '頭の中' && first[1] === '段取り', P + 'today view lists pins first ' + first.join(','));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), P + 'no overflow');
    await p.close();
  }
  ok(errs.length === 0, 'errors none ' + errs.join('|'));
  await b.close(); console.log(log.join('\n'));
})();
