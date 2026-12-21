/* ドラッグで期日を決める（2026-12-22〜）：タスクは期日だけなので、日付の上で止めても時刻のマス目は出ず、落とした日が期日になる */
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
  /* 1. 明日の上で止めても時刻のマス目は出ない → 落とすと期日が明日 */
  let tid = await grab(p);
  await hoverOn(p, sel, .5, 900);
  ok(await p.$eval('.dd-time', e => e.hidden), 'no time grid for tasks');
  if (SHOT) await p.screenshot({ path: __dirname + '/shots/dd-time-1280.png' });
  await p.mouse.up(); await p.waitForTimeout(500);
  let t = await p.evaluate(id => GN.find(id), tid);
  ok(t.due === tom && !t.scheduled_at, 'drop sets due ' + JSON.stringify([t.due, t.scheduled_at]));
  /* 2. 来週月曜にすぐ落としても期日 */
  tid = await grab(p);
  const k2 = await p.$$eval('.dd-dock button[data-k]', a => a.map(x => x.dataset.k).filter(Boolean)).then(a => a[a.length - 1]);
  await hoverOn(p, '.dd-dock button[data-k="' + k2 + '"]', .5, 100);
  await p.mouse.up(); await p.waitForTimeout(500);
  t = await p.evaluate(id => GN.find(id), tid);
  ok(t.due === k2 && !t.scheduled_at, 'quick drop sets due ' + JSON.stringify([t.due, k2]));
  ok(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
  await b.close(); console.log(log.join('\n'));
})();
