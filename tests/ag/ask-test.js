/* AIへのお願い：頼む・AI の答えを出す・確認待ちに答える・取り消す（中身はすべて見本） */
const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const SHOT = process.argv[2] === 'shots';
const seed = fs.readFileSync(__dirname + '/sample.json', 'utf8');
(async () => { const b = await chromium.launch(); const errs = [];
  for (const w of [1280, 390]) {
    const P = w + ' ';
    const p = await b.newPage({ viewport: { width: w, height: 900 } }); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(v => { if (!sessionStorage.getItem('s')) { localStorage.setItem('gyomu-note.v1', v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', '1'); } }, seed);
    await p.goto('file://' + ROOT + '/index.html#ai'); await p.waitForTimeout(1200);
    ok(await p.$eval('.ask-row .gp-btn', e => e.textContent === '急ぎでない') && await p.$eval('.ask-row input[type="date"]', e => e.classList.contains('gp-src')), P + 'due uses the app date picker, not the browser one');
    ok(await p.$eval('#v-ai', e => e.firstElementChild.id === 'aiMind' && e.children[1].classList.contains('ask')), P + 'ask box right under the mind map');
    ok(await p.$eval('.ask-go', e => e.disabled), P + 'send disabled when empty');
    await p.click('.ask-to button[data-to="Muse"]');
    await p.fill('.ask-f textarea', '見本：12/28 14時から見本の予定をカレンダーに入れて\n場所は見本の会議室');
    await p.click('.ask-go'); await p.waitForTimeout(500);
    const a = await p.evaluate(() => GN.asks()[0]);
    ok(a && a.kind === 'お願い' && a.author === '本人' && a.to === 'Muse' && a.status === '未着手' && /見本の会議室/.test(a.body) && a.title.indexOf('\n') < 0, P + 'request stored ' + JSON.stringify(a && [a.kind, a.to, a.status]));
    ok(await p.evaluate(() => GN.ai().every(x => x.kind !== 'お願い')), P + 'request not in memo list');
    ok(await p.$eval('.ask-it .ask-st', e => e.textContent === '未着手') && await p.$eval('.ask-it .w', e => /Muse/.test(e.textContent)), P + 'request shows status and target');
    ok(await p.evaluate(() => localStorage.getItem('gyomu-note.ask-to') === 'Muse'), P + 'target remembered');
    await p.evaluate(id => { GN.updateAi(id, { status: '確認待ち', answer: '見本：どのカレンダーに入れますか？\n[数字] 候補 2件', answered_by: 'Muse', answered_at: GN.nowIso(), updated_at: GN.nowIso() }); }, a.id); await p.waitForTimeout(800);
    ok(await p.$eval('.ask-it .ask-ans', e => /Muse から|Museから/.test(e.textContent) && !!e.querySelector('.rich-num')), P + 'answer rendered rich');
    await p.fill('.ask-rep input', '見本のカレンダーで'); await p.click('.ask-rep button'); await p.waitForTimeout(900);
    const a2 = await p.evaluate(id => GN.asks().find(x => x.id === id), a.id);
    ok(a2.status === '未着手' && a2.reply === '見本のカレンダーで' && !!a2.reply_at, P + 'reply sends back to AI');
    if (SHOT) await p.screenshot({ path: __dirname + '/shots/ask-' + w + '.png' });
    await p.click('.ask-it .ask-acts button'); await p.waitForTimeout(900);
    ok(await p.evaluate(id => GN.asks().find(x => x.id === id).status === '取り消し', a.id), P + 'cancel');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), P + 'no overflow');
    await p.close();
  }
  ok(errs.length === 0, 'errors none ' + errs.join('|'));
  await b.close(); console.log(log.join('\n'));
})();
