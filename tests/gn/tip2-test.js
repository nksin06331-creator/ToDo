const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
const pad = n => String(n).padStart(2, '0'); const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
function seed() { const d = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8')); let k = 0;
  d.tasks = d.tasks.map(t => { if (t.category === 'タスク') { k++; Object.assign(t, { due: k === 1 ? day(-2) : k <= 3 ? day(1) : '', scheduled_at: k === 5 ? day(1) + ' 10:00' : '', done: false, memo: k === 1 ? '見本：メモの1行目\n2行目' : '' }); } return t; });
  d.calendar_events = [{ id: 'e1', title: '見本：打ち合わせ', start_at: day(1) + ' 14:00', details: '見本：会議室A' }];
  d.links = [{ id: 'l1', title: '見本：社内サイト', url: 'https://example.com/a', group: '見本', order: 0 }];
  d.ai = [{ id: 'a1', date: day(0), slot: '朝', author: 'Claude', kind: 'メモ', title: '見本：AIのメモ', body: '見本：本文です', source: '予定表', status: '未確認' }];
  return JSON.stringify(d); }
async function hover(p, sel, wait = 700) { const el = await p.$(sel); if (!el) return 'NOTFOUND ' + sel; await el.evaluate(e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(500); const b = await el.boundingBox();
  await p.mouse.move(5, 5); await p.waitForTimeout(400); await p.mouse.move(b.x + Math.min(40, b.width / 2), b.y + b.height / 2); await p.waitForTimeout(60); await p.mouse.move(b.x + Math.min(42, b.width / 2), b.y + b.height / 2); await p.waitForTimeout(wait);
  return p.$eval('#bandTip', t => t.classList.contains('is-on') ? t.innerText.replace(/\n/g, ' / ') : ''); }
const safe = s => s || '';
(async () => { const b = await chromium.launch();
  for (const page of ['index.html', 'v2/index.html']) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 860 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(([k, v]) => { if (!sessionStorage.getItem('s')) { localStorage.setItem(k, v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', '1'); } }, ['gyomu-note.v1', seed()]);
    const go = async h => { await p.evaluate(h => location.hash = h, h); await p.waitForTimeout(1300); };
    await p.goto('file://' + ROOT + '/' + page + '#today'); await p.waitForTimeout(1500);
    const P = page + ' ';
    await p.screenshot({ path: __dirname + '/shots/tip-task-' + page.replace('/', '-') + '.png' });
    t = await hover(p, '.pj-it'); ok(/案件/.test(t) && /進捗/.test(t), P + 'project item: ' + t); 
    t = await hover(p, '.band-days .day[data-k="' + day(1) + '"]'); ok(/打ち合わせ/.test(t), P + 'band day: ' + t.slice(0, 60));
    t = await hover(p, '#syncBtn, .top .acts button[aria-label]', 900); ok(t.length > 1, P + 'icon button label: ' + t); 
    if (page.startsWith('v2')) { t = await hover(p, '.v2-tile[data-k="over"]'); ok(/期限切れ 1 件/.test(t), P + 'stat tile: ' + t); }
    await go('tasks'); t = await hover(p, '#v-tasks li[data-tip="task"]'); ok(/種類/.test(t), P + 'tasks row: ' + t.slice(0, 60));
    t = await hover(p, '#v-tasks li[data-tip="task"]:not(.x)'); 
    await go('projects'); t = await hover(p, '.u255-cd'); ok(/案件/.test(t), P + 'kanban card: ' + t.slice(0, 60));
    await go('calendar'); t = await hover(p, '.cal-d[data-k="' + day(1) + '"]'); ok(/打ち合わせ/.test(t), P + 'cal day: ' + t.slice(0, 50));
    await p.click('.cal-d[data-k="' + day(1) + '"]'); await p.waitForTimeout(400);
    t = await hover(p, '#calItems .cal-it[data-tip="event"]'); ok(/会議室A/.test(t), P + 'cal event: ' + t);
    await go('notes'); t = await hover(p, '.note-it'); ok(/種類/.test(t), P + 'note: ' + t.slice(0, 60));
    await go('links'); t = await hover(p, '.lk'); ok(/example.com/.test(t), P + 'link: ' + t);
    await go('ai'); t = await hover(p, '.ai-row'); ok(/本文です/.test(t), P + 'ai: ' + t);
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200); await p.mouse.move(640, 5); await p.waitForTimeout(400); ok(!(await p.$eval('#bandTip', t => t.classList.contains('is-on'))), P + 'hides');
    ok(errs.length === 0, P + 'no errors ' + errs.join('|')); await ctx.close();
  }
  await b.close(); console.log(log.join('\n')); })();
