/* 携帯：かんばんのカードを長押しすると、難しさと工事予定日を押して選べる（中身はすべて見本） */
const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const SHOT = process.argv[2] === 'shots';
function seed() { const d = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8')); d.links = []; d.ai = []; return JSON.stringify(d); }
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const w of [390, 360]) {
    const P = w + ' ';
    const ctx = await b.newContext({ viewport: { width: w, height: 844 }, hasTouch: true, isMobile: true });
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(v => { if (!sessionStorage.getItem('s')) { localStorage.setItem('gyomu-note.v1', v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', '1'); } }, seed());
    await p.goto('file://' + ROOT + '/index.html#projects'); await p.waitForTimeout(1000);
    const cdp = await ctx.newCDPSession(p);
    const hold = async (sel, ms) => {
      await p.$eval(sel, e => e.scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
      const r = await (await p.$(sel)).boundingBox(); const x = r.x + 30, y = r.y + 20;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      await p.waitForTimeout(ms);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(300);
    };
    const id = 'p2', card = '.u255-cd[data-id="' + id + '"]';
    await p.$eval('.u255-col[data-c="0"]', e => e.scrollIntoView()).catch(() => {});
    /* 短く押すと今までどおり開く */
    await p.tap(card); await p.waitForTimeout(600);
    ok(await p.$eval('.u273', e => e.classList.contains('is-open')) || /^#project\//.test(await p.evaluate(() => location.hash)), P + 'short tap opens the project (' + await p.evaluate(() => location.hash) + ')');
    if (await p.evaluate(() => /^#project\//.test(location.hash))) { await p.goto('file://' + ROOT + '/index.html#projects'); await p.waitForTimeout(800); }
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    /* 長押しで受け皿 */
    await hold(card, 700);
    ok(await p.$eval('.u255-tapov', e => !e.hidden) && await p.$eval('.u255-lvd', e => !e.hidden && e.classList.contains('is-tap')) && await p.$eval('.u255-dd', e => !e.hidden), P + 'long press shows both docks');
    ok(await p.$eval('.u273', e => !e.classList.contains('is-open')), P + 'long press does not open the panel');
    ok(await p.evaluate(() => { const r = document.querySelector('.u255-lvd').getBoundingClientRect(), q = document.querySelector('.u255-dd').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && q.left >= 0 && q.right <= innerWidth; }), P + 'docks fit the screen');
    if (SHOT) await p.screenshot({ path: __dirname + '/shots/lv-tap-' + w + '.png' });
    await p.tap('.u255-lvd button[data-lv="4"]'); await p.waitForTimeout(400);
    ok(await p.evaluate(i => GN.find(i).level === 4, id), P + 'tap sets level 4');
    ok(await p.$eval('.u255-tapov', e => e.hidden) && await p.$eval('.u255-lvd', e => e.hidden), P + 'menu closes after choosing');
    /* 工事予定日：日付 → 時刻 */
    await hold(card, 700);
    const tmr = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return GN.ymd(d); });
    await p.tap('.u255-dd button[data-k="' + tmr + '"]'); await p.waitForTimeout(400);
    ok(await p.$eval('.dd-time', e => !e.hidden), P + 'tapping a date shows the time grid');
    if (SHOT) await p.screenshot({ path: __dirname + '/shots/lv-tap-time-' + w + '.png' });
    await p.tap('.dd-time .tg button[data-h="9"]'); await p.waitForTimeout(400);
    ok(await p.evaluate(([i, k]) => /^\d{4}-\d\d-\d\d 09:(00|30)$/.test(GN.find(i).scheduled_at) && GN.find(i).scheduled_at.startsWith(k), [id, tmr]), P + 'tapping 9 sets 工事予定日 with time');
    ok(await p.$eval('.dd-time', e => e.hidden) && await p.$eval('.u255-tapov', e => e.hidden), P + 'all closed after time');
    /* 外で閉じる */
    await hold(card, 700); await p.tap('.u255-tapov', { position: { x: 20, y: 400 } }).catch(async () => { await p.$eval('.u255-tapov', e => e.click()); }); await p.waitForTimeout(300);
    ok(await p.$eval('.u255-tapov', e => e.hidden) && await p.$eval('.u255-lvd', e => e.hidden), P + 'tap outside closes');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), P + 'no overflow');
    await ctx.close();
  }
  ok(errs.length === 0, 'errors none ' + errs.join('|'));
  await b.close(); console.log(log.join('\n'));
})();
