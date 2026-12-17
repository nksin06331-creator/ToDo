/* ドラッグで日時を決める：日付の上で少し止めると時刻の受け皿が出て、そこに落とすと予定の日時が入るか */
const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const pad = n => String(n).padStart(2, '0'); const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const SHOT = process.argv[2] === 'shots';
function seed() { const d = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8')); d.links = []; d.ai = []; return JSON.stringify(d); }
async function grab(p) {
  const row = await p.$('#v-tasks .u014-row[data-tid]'); const tid = await row.getAttribute('data-tid');
  await row.hover(); const rb = await row.boundingBox();
  await p.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2); await p.mouse.down(); await p.mouse.move(rb.x + rb.width / 2 + 20, rb.y + 30, { steps: 5 }); await p.waitForTimeout(300);
  return tid;
}
async function hoverOn(p, sel, fx, wait) {
  const t = await p.$(sel); const b = await t.boundingBox(); const x = b.x + b.width * fx, y = b.y + b.height / 2;
  await p.mouse.move(x, y, { steps: 8 });
  for (let i = 0; i < Math.ceil(wait / 100); i++) { await p.mouse.move(x + (i % 2), y); await p.waitForTimeout(100); }
}
(async () => { const b = await chromium.launch(); const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(([k, v]) => { if (!sessionStorage.getItem('s')) { localStorage.setItem(k, v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', '1'); } }, ['gyomu-note.v1', seed()]);
  await p.goto('file://' + ROOT + '/index.html#tasks'); await p.waitForTimeout(1200);
  const tom = day(1), sel = '.dd-dock button[data-k="' + tom + '"]';
  /* 1. 明日の上で止める → 受け皿 → 9:30 に落とす */
  let tid = await grab(p);
  await hoverOn(p, sel, .5, 900);
  ok(await p.$eval('.dd-time', e => !e.hidden), 'popup shows after dwell');
  if (SHOT) await p.screenshot({ path: __dirname + '/shots/dd-time-1280.png' });
  await hoverOn(p, '.dd-time .tg button[data-h="9"]', .8, 300);
  ok(await p.$eval('.dd-time .tg button[data-h="9"]', e => e.textContent) === '9:30', 'right half shows :30');
  await p.mouse.up(); await p.waitForTimeout(500);
  let t = await p.evaluate(id => GN.find(id), tid);
  ok(t.scheduled_at === tom + ' 09:30', 'scheduled_at set ' + t.scheduled_at);
  ok(/予定を.*9:30/.test(await p.$eval('.u435', e => e.textContent).catch(() => '')), 'toast');
  ok(await p.$eval('.dd-time', e => e.hidden) && await p.$eval('.dd-dock', e => e.hidden), 'popup and dock hidden');
  /* 2. 左半分で :00 */
  await p.goto('file://' + ROOT + '/index.html#tasks'); await p.waitForTimeout(900);
  tid = await grab(p); await hoverOn(p, sel, .5, 900); await hoverOn(p, '.dd-time .tg button[data-h="14"]', .2, 300);
  await p.mouse.up(); await p.waitForTimeout(500);
  t = await p.evaluate(id => GN.find(id), tid);
  ok(t.scheduled_at === tom + ' 14:00', 'left half :00 ' + t.scheduled_at);
  /* 3. 時間なし */
  await p.goto('file://' + ROOT + '/index.html#tasks'); await p.waitForTimeout(900);
  tid = await grab(p); await hoverOn(p, sel, .5, 900); await hoverOn(p, '.dd-time [data-notime]', .5, 200);
  await p.mouse.up(); await p.waitForTimeout(500);
  t = await p.evaluate(id => GN.find(id), tid);
  ok(t.scheduled_at === tom, 'no time ' + t.scheduled_at);
  /* 4. この日を期限に */
  await p.goto('file://' + ROOT + '/index.html#tasks'); await p.waitForTimeout(900);
  tid = await grab(p); const before = await p.evaluate(id => GN.find(id).scheduled_at, tid);
  await hoverOn(p, sel, .5, 900); await hoverOn(p, '.dd-time [data-due]', .5, 200);
  await p.mouse.up(); await p.waitForTimeout(500);
  t = await p.evaluate(id => GN.find(id), tid);
  ok(t.due === tom && t.scheduled_at === before, 'due button ' + t.due);
  /* 5. 止めずにすぐ落とすと、前と同じで期限になる */
  await p.goto('file://' + ROOT + '/index.html#tasks'); await p.waitForTimeout(900);
  tid = await grab(p); const s2 = await p.evaluate(id => GN.find(id).scheduled_at, tid);
  const tb = await (await p.$(sel)).boundingBox(); await p.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 8 }); await p.waitForTimeout(100);
  ok(await p.$eval('.dd-time', e => e.hidden), 'no popup without dwell');
  await p.mouse.up(); await p.waitForTimeout(500);
  t = await p.evaluate(id => GN.find(id), tid);
  ok(t.due === tom && t.scheduled_at === s2, 'quick drop sets due like before');
  /* 6. 受け皿を出したあと、何もない所へ離れると閉じる */
  await p.goto('file://' + ROOT + '/index.html#tasks'); await p.waitForTimeout(900);
  await grab(p); await hoverOn(p, sel, .5, 900);
  await p.mouse.move(640, 700, { steps: 10 }); for (let i = 0; i < 8; i++) { await p.mouse.move(640 + (i % 2), 700); await p.waitForTimeout(100); }
  ok(await p.$eval('.dd-time', e => e.hidden), 'popup closes when leaving');
  await p.mouse.up(); await p.waitForTimeout(300);
  ok(errs.length === 0, 'errors none ' + errs.join('|'));
  await b.close(); console.log(log.join('\n'));
})();
