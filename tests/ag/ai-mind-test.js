/* AIメモ：頭の中（あいさつ・泡の地図・負荷の移り変わり）、会話の形、見落としのボタン、段取りとタスクのつなぎ（中身はすべて見本） */
const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const SHOT = process.argv[2] === 'shots';
const ld = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); /* この機械の時計の日付 */
const T = ld(new Date()), Y = ld(new Date(Date.now() - 86400e3));
const DAN = ['[手順] 今日', '1. 見本：会議資料の見直し を終わらせる', '2. 見本の書類を確かめる'].join('\n');
const mk = (id, date, author, kind, title, body, st, extra) => Object.assign({ id, date, slot: '朝', author, kind, title, body, source: author === 'Muse' ? 'Notion' : 'まとめ', dedup_key: kind + id, status: st || '未確認', created_at: date + 'T08:00:00', updated_at: date + 'T08:00:00' }, extra || {});
function seed() {
  const d = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8')); d.links = [];
  d.ai = [mk('dn1', T, 'Claude Duet', '段取り', '段取り：見本', DAN),
    mk('mo1', T, 'Claude', '見落とし', '発注書の期限が過ぎています', '見本：部品の発注書を作る の期限が過ぎています。'),
    mk('mo2', T, 'Muse', '見落とし', '見本の手続きが止まっています', '見本の手続きの返事を待っています。'),
    mk('mo3', T, 'Claude', '見落とし', '見本の打ち間違い', '見本の欄が空です。'),
    mk('sj1', Y, 'Claude Duet', '下準備', '見本の調べ物', '前の調査が使えます。', '確認済み', { reply: 'もっと短く' })];
  return JSON.stringify(d);
}
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const w of [1280, 390]) {
    const P = w + ' ';
    const p = await b.newPage({ viewport: { width: w, height: 900 } }); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(v => { if (!sessionStorage.getItem('s')) { localStorage.setItem('gyomu-note.v1', v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', '1'); } }, seed());
    await p.goto('file://' + ROOT + '/index.html#ai'); await p.waitForTimeout(1400);
    /* 頭の中 */
    ok(await p.$eval('#v-ai', e => e.firstElementChild && e.firstElementChild.id === 'aiMind'), P + 'mind section at the top');
    const hi = await p.$eval('#aiMind .am-hi', e => e.textContent);
    ok(/負荷 \d+（(多め|ふつう|余裕)）/.test(hi) && /抱えていること 7件/.test(hi), P + 'greeting with load and count ' + hi.slice(0, 60));
    ok(/新しいメモが 4件/.test(hi) && (await p.$$('#aiMind .am-who .ai-av')).length === 3, P + 'greeting shows new memos and three authors');
    const bubbles = await p.$$eval('#aiMind .am-b', es => es.map(e => ({ c: e.className, l: e.getAttribute('aria-label'), r: e.getBoundingClientRect() })));
    ok(bubbles.length === 7, P + 'one bubble per open task/project ' + bubbles.length);
    ok(bubbles.some(x => /is-doing/.test(x.c)) && bubbles.some(x => /is-pj/.test(x.c)) && bubbles.some(x => /is-wait/.test(x.c)), P + 'bubble kinds: doing, project, waiting');
    const overlap = bubbles.some((a, i) => bubbles.some((c, j) => j > i && Math.hypot(a.r.x + a.r.width / 2 - c.r.x - c.r.width / 2, a.r.y + a.r.height / 2 - c.r.y - c.r.height / 2) < (a.r.width + c.r.width) / 2 - 6));
    ok(!overlap, P + 'bubbles do not overlap');
    const mapR = await p.$eval('#aiMind .am-map', e => e.getBoundingClientRect());
    ok(bubbles.every(x => x.r.x >= mapR.x - 1 && x.r.right <= mapR.right + 1 && x.r.y >= mapR.y - 4 && x.r.bottom <= mapR.bottom + 4), P + 'bubbles stay inside the map');
    ok(await p.$eval('#aiMind .am-core', e => /負荷 \d+／10/.test(e.getAttribute('aria-label'))), P + 'load ring labelled');
    ok(await p.$$eval('#aiMind .am-spark .dt', es => es.length === 14), P + 'trend has 14 days');
    ok(await p.$eval('#aiMind .am-trend .am-big span', e => /この 1 週間/.test(e.textContent)), P + 'trend compares with the last week');
    await p.$eval('#aiMind .am-b.is-doing', e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
    await p.click('#aiMind .am-b.is-doing', { force: true }); await p.waitForTimeout(500);
    ok(await p.$eval('.u273', e => e.classList.contains('is-open')).catch(() => false), P + 'bubble opens the task');
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    /* 会話の形 */
    const msgs = await p.$$eval('#aiList .ai-msg', es => es.map(e => ({ who: e.dataset.who, av: e.querySelector(':scope > .ai-av').textContent, n: e.querySelector('.ai-msg-n').textContent })));
    ok(msgs.length === 4 && msgs.some(m => m.who === 'muse' && m.av === 'M') && msgs.some(m => m.who === 'claude' && m.av === 'C'), P + 'messages show who wrote them ' + JSON.stringify(msgs.map(m => m.av)));
    ok(await p.$eval('#aiList [data-aid="sj1"]', e => { const y = e.closest('.ai-msg').querySelector('.ai-you p'); return !!y && y.textContent === 'もっと短く'; }), P + 'your reply shows as a bubble');
    /* 段取りの手順とタスク */
    ok(await p.$$eval('[data-aid="dn1"] .rich-steps li', es => es.length === 2 && es[0].classList.contains('is-linked') && !es[1].classList.contains('is-linked') && !!es[0].querySelector('.ai-step-go')), P + 'step linked to the real task');
    await p.click('[data-aid="dn1"] .rich-steps li.is-linked label'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => GN.tasks().filter(t => t.text === '見本：会議資料の見直し')[0].done === true), P + 'checking the step completes the task');
    await p.click('.u435-un:has-text("元に戻す")'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => GN.tasks().filter(t => t.text === '見本：会議資料の見直し')[0].done === false), P + 'undo brings the task back');
    /* 見落としのボタン */
    ok(await p.$eval('[data-aid="mo1"] .ai-acts .ac-do', e => /タスクを開く/.test(e.textContent)) && await p.$eval('[data-aid="mo1"] > .ai-ok', e => getComputedStyle(e).display === 'none'), P + 'overlooked memo has actions linked to its task');
    await p.click('[data-aid="mo3"] .ac-no'); await p.waitForTimeout(700);
    ok(await p.evaluate(() => { const a = GN.ai().filter(x => x.id === 'mo3')[0]; return a.status === '確認済み' && a.reply === '不要だった'; }) && !(await p.$('#aiList [data-aid="mo3"]')), P + '不要 confirms, replies and removes');
    await p.click('[data-aid="mo2"] .ac-later'); await p.waitForTimeout(500);
    ok(await p.evaluate(() => GN.ai().filter(x => x.id === 'mo2')[0].reply === '後で') && !(await p.$('#aiList [data-aid="mo2"]')), P + '後で hides until tomorrow');
    await p.reload(); await p.waitForTimeout(1200);
    ok(!(await p.$('#aiList [data-aid="mo2"]')), P + '後で stays hidden after reload');
    await p.click('[data-aid="mo1"] .ac-do'); await p.waitForTimeout(600);
    ok(await p.$eval('.u273', e => e.classList.contains('is-open')).catch(() => false) && await p.evaluate(() => GN.ai().filter(x => x.id === 'mo1')[0].reply === '対応する'), P + '対応する opens the task and tells the AI');
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), P + 'no overflow');
    if (SHOT) {
      await p.evaluate(() => { localStorage.removeItem('gyomu-note.ai-local'); });
      await p.addInitScript(() => {}); await p.goto('file://' + ROOT + '/index.html#ai');
      await p.evaluate(v => { localStorage.setItem('gyomu-note.v1', v); }, seed()); await p.reload(); await p.waitForTimeout(1600);
      await p.screenshot({ path: __dirname + '/shots/ai-mind-' + w + '.png', fullPage: true });
    }
    await p.close();
  }
  ok(errs.length === 0, 'errors none ' + errs.join('|'));
  await b.close(); console.log(log.join('\n'));
})();
