/* AIメモ：返事を読んだ AI の印（中身はすべて見本） */
const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const ld = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); /* この機械の時計の日付 */
const T = ld(new Date()), Y = ld(new Date(Date.now() - 2 * 86400e3));
const mk = (id, extra) => Object.assign({ id, date: T, slot: '朝', author: 'Claude', kind: '見落とし', title: '見本 ' + id, body: '見本の本文です。', source: 'まとめ', dedup_key: id, status: '確認済み', created_at: T + 'T08:00:00', updated_at: T + 'T08:00:00' }, extra);
function seed() { const d = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8')); d.links = [];
  d.ai = [
    mk('r1', { reply: 'もっとくわしく', reply_at: Y + 'T09:00', reply_read: { 'Claude': Y + 'T21:50', 'Claude Duet': Y + 'T22:17' } }),
    mk('r2', { reply: '役に立った', reply_at: T + 'T10:00', reply_read: { 'Claude': T + 'T08:20' } }),
    mk('r3', { reply: '不要だった', reply_at: T + 'T10:00' }),
    mk('r4', {})];
  return JSON.stringify(d); }
(async () => { const b = await chromium.launch(); const errs = [];
  for (const w of [1280, 390]) {
    const P = w + ' ';
    const p = await b.newPage({ viewport: { width: w, height: 900 } }); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(v => { if (!sessionStorage.getItem('s')) { localStorage.setItem('gyomu-note.v1', v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', '1'); } }, seed());
    await p.goto('file://' + ROOT + '/index.html#ai'); await p.waitForTimeout(1200);
    const tag = id => p.$eval('[data-aid="' + id + '"] .ai-rep', e => e.textContent + (e.classList.contains('is-read') ? '|read' : '')).catch(() => '');
    ok(await tag('r1') === '既読：Claude、Duet|read', P + 'read by two AIs ' + await tag('r1'));
    ok(await tag('r2') === '返事済み', P + 'read before the reply does not count ' + await tag('r2'));
    ok(await tag('r3') === '返事済み', P + 'unread reply ' + await tag('r3'));
    ok(await tag('r4') === '', P + 'no reply no tag');
    await p.click('[data-aid="r1"] .ai-row'); await p.waitForTimeout(400);
    ok(await p.$eval('[data-aid="r1"] .ai-re-r', e => !e.hidden && /読んだ AI：Claude（\d+\/\d+ 21:50）、Claude Duet（\d+\/\d+ 22:17）/.test(e.textContent)), P + 'detail line names who and when');
    await p.click('[data-aid="r3"] .ai-row'); await p.waitForTimeout(400);
    ok(await p.$eval('[data-aid="r3"] .ai-re-r', e => e.hidden), P + 'no read line when unread');
    await p.click('[data-aid="r1"] .ai-re-q button:nth-child(1)'); await p.waitForTimeout(400);
    ok(await tag('r1') === '返事済み', P + 'new reply resets the read mark ' + await tag('r1'));
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), P + 'no overflow');
    await p.close();
  }
  ok(errs.length === 0, 'errors none ' + errs.join('|'));
  await b.close(); console.log(log.join('\n'));
})();
