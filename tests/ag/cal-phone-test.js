/* スマホのカレンダー：Google の予定は名前ごと強調し、業務は日を押すまで点だけ（中身はすべて見本） */
const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const seed = fs.readFileSync(__dirname + '/sample.json', 'utf8');
const shots = process.argv[2] === 'shots';
(async () => { const b = await chromium.launch(); const errs = [];
  for (const w of [390, 360, 1280]) {
    const P = w + ' ';
    const p = await b.newPage({ viewport: { width: w, height: 900 } }); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(v => { if (!sessionStorage.getItem('s')) { localStorage.setItem('gyomu-note.v1', v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', '1'); } }, seed);
    await p.goto('file://' + ROOT + '/index.html#calendar'); await p.waitForTimeout(1500);
    const day = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 2); return GN.ymd(d); });
    const past = await p.evaluate(() => { const d = new Date(); return GN.ymd(new Date(d.getFullYear(), d.getMonth(), 1)); });
    await p.evaluate(([day]) => GN.setGcal([
      { title: '見本：家族の食事会', all_day: false, start: day + ' 18:00', end: day + ' 20:00', location: '', cal: '見本カレンダー' },
      { title: '見本：歯医者', all_day: true, start: day, end: day, location: '', cal: '' }]), [day]);
    await p.evaluate(([day]) => { const e = GN.addEvent(day + ' 10:00'); GN.updateEvent(e.id, { title: '見本：業務の打合せ' }); }, [day]);
    await p.waitForTimeout(600);
    const cell = '.cal-d[data-k="' + day + '"]';
    if (w < 768) {
      const gc = await p.$$eval(cell + ' .gc', a => a.map(e => [e.textContent, getComputedStyle(e).display, e.getBoundingClientRect().height]));
      ok(gc.length === 2 && gc.every(g => g[1] !== 'none' && g[2] > 10), P + 'gcal titles shown in cell ' + JSON.stringify(gc));
      ok(await p.$eval(cell, e => !/業務の打合せ/.test(e.innerText)), P + 'work item hidden in cell');
      ok(await p.$eval(cell + ' .dots i', e => e.className === 'src-event'), P + 'work item shown as a dot only');
      const gl = await p.$$eval('#calGList .cal-gr .tt', a => a.map(e => e.textContent));
      ok(gl.includes('見本：家族の食事会') && gl.includes('見本：歯医者') && !gl.some(t => /打合せ/.test(t)), P + 'gcal list without selecting a day ' + JSON.stringify(gl));
      ok(await p.$eval('#calGList', e => getComputedStyle(e).display !== 'none'), P + 'gcal list visible on phone');
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), P + 'no horizontal overflow');
      await p.click('#calGList .cal-gr'); await p.waitForTimeout(500);
      ok(await p.evaluate(d => /打合せ/.test(document.getElementById('calItems').innerText), day), P + 'tapping a gcal row opens that day with work items');
      ok(await p.$eval('#calSelTitle', e => e.closest('.sec').classList.contains('is-pop') && getComputedStyle(e.closest('.sec')).position === 'fixed'), P + 'day details pop up');
      await p.click('.cal-pop-bg', { position: { x: 10, y: 10 } }); await p.waitForTimeout(300);
      ok(await p.$eval('#calSelTitle', e => !e.closest('.sec').classList.contains('is-pop')), P + 'tap outside closes popup');
      await p.click('.cal-d[data-k="' + day + '"]'); await p.waitForTimeout(700);
      ok(await p.$eval('#calSelTitle', e => { const s = e.closest('.sec'), r = s.getBoundingClientRect(); return s.classList.contains('is-pop') && r.top >= 0 && r.bottom <= innerHeight; }) && /打合せ/.test(await p.textContent('#calItems')), P + 'tapping a day pops its details in view');
      if (shots) await p.screenshot({ path: '/tmp/claude-0/s/673097029226/scratchpad/shots/calpop-' + w + '.png' });
      await p.keyboard.press('Escape'); await p.waitForTimeout(200);
      ok(await p.$eval('#calSelTitle', e => !e.closest('.sec').classList.contains('is-pop')), P + 'Esc closes popup');
      if (shots) await p.screenshot({ path: '/tmp/claude-0/s/673097029226/scratchpad/shots/calphone-' + w + '.png', fullPage: true });
    } else {
      ok(await p.$eval('#calGList', e => getComputedStyle(e).display === 'none'), P + 'gcal list hidden on PC');
      ok(await p.$$eval(cell + ' .gcs', a => a.every(e => getComputedStyle(e).display === 'none')), P + 'phone gcal chips hidden on PC');
      ok(await p.$eval(cell, e => /業務の打合せ/.test(e.innerText) && /家族の食事会/.test(e.innerText)), P + 'PC cell still shows all items');
    }
    await p.close();
  }
  ok(!errs.length, 'no page errors ' + errs.slice(0, 2).join(' | '));
  await b.close(); console.log(log.join('\n'));
})();
