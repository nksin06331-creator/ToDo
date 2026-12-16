const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const s = fs.readFileSync(__dirname + '/sample3.json', 'utf8');
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
(async () => { const b = await chromium.launch();
  for (const [w, h] of [[1280, 860], [390, 844]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.clock.install({ time: new Date('2026-12-14T10:00:00') });
  await p.addInitScript(s => { if (!sessionStorage.getItem('x')) { localStorage.setItem('gyomu-note.v1', s); sessionStorage.setItem('x', 1); } }, s);
  await p.goto('file://' + ROOT + '/index.html'); await p.waitForTimeout(400);
  if (w > 767) await p.keyboard.press('Control+k'); else await p.click('#findBtn');
  ok(await p.isVisible('.u046'), w + ' palette opens');
  await p.keyboard.type('コンベア'); await p.waitForTimeout(100);
  ok((await p.textContent('.u046-op[aria-selected="true"]')).includes('搬送コンベア'), w + ' finds project');
  await p.screenshot({ path: __dirname + '/shots/find-' + w + '.png' });
  await p.keyboard.press('Enter'); await p.waitForTimeout(600);
  ok(location => true, ''); ok((await p.evaluate(() => location.hash)) === '#projects', w + ' moved to projects');
  ok(await p.evaluate(() => document.querySelector('.u273').classList.contains('is-open')), w + ' detail opened');
  await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  await p.click('#findBtn'); await p.keyboard.type('ノート'); await p.waitForTimeout(100);
  const names = await p.$$eval('.u046-op', e => e.map(x => x.textContent));
  ok(names.some(n => n.includes('新しいノート')) && names.some(n => n === 'ノート'), w + ' commands listed ' + names.slice(0,5));
  await p.keyboard.press('Escape'); ok(!(await p.isVisible('.u046')), w + ' esc closes');
  if (w > 767) {
    await p.evaluate(() => { location.hash = 'tasks'; }); await p.waitForTimeout(300);
    await p.keyboard.press('/'); ok(await p.evaluate(() => document.activeElement.id) === 'taskQ', 'slash focuses search');
    await p.keyboard.press('Escape'); await p.evaluate(() => document.activeElement.blur());
    await p.keyboard.press('n'); await p.waitForTimeout(500);
    ok(await p.evaluate(() => !document.getElementById('addWin').hidden), 'N opens add window');
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await p.click('#findBtn'); await p.keyboard.type('zzzz'); ok((await p.textContent('.u046-list')).includes('見つかりませんでした'), 'empty message');
    await p.keyboard.press('Escape');
  }
  ok(!errs.length, w + ' no errors ' + errs.join('|')); await p.close(); }
  await b.close(); console.log(log.join('\n')); })();
