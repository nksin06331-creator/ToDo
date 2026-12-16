const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const audit = fs.readFileSync(__dirname + '/../audit.js', 'utf8');
const PAGE = 'file://' + ROOT + '/v2/index.html';
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
const pad = n => String(n).padStart(2, '0'); const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
function seed() {
  const d = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8'));
  let k = 0;
  d.tasks = d.tasks.map(t => { if (t.category === 'タスク') { k++; Object.assign(t, { scheduled_at: k <= 3 ? day(0) + ' 10:00' : day(3), due: k === 4 ? day(-2) : '', done: false }); if (k === 5) Object.assign(t, { done: true, completed_at: day(0) + 'T09:00:00' }); } return t; });
  return JSON.stringify(d);
}
async function mk(b, w, opts = {}) {
  const ctx = await b.newContext(Object.assign({ viewport: { width: w, height: 860 } }, opts));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(([k, v]) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem(k, v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('seeded', '1'); } }, ['gyomu-note.v1', seed()]);
  await p.goto(PAGE + '#today'); await p.waitForTimeout(150);
  return { ctx, p, errs };
}
const nums = p => p.$$eval('.v2-tile', ts => ts.map(t => t.dataset.k + '=' + (t.querySelector('.u098-num').dataset.shown)));
(async () => {
  const b = await chromium.launch(); const OUT = __dirname + '/shots/';
  { const { ctx, p, errs } = await mk(b, 1280);
    await p.screenshot({ path: OUT + 'm-enter-1280.png' });
    const anims = await p.evaluate(() => document.getAnimations().length);
    ok(anims > 5, 'entrance animations running ' + anims);
    await p.waitForTimeout(1600);
    await p.screenshot({ path: OUT + 'm-today-1280.png' });
    const n = await nums(p); ok(n.join() === 'today=4,over=1,wait=' + n[2].split('=')[1] + ',week=1', 'stat numbers ' + n.join());
    const exp = await p.evaluate(() => { const td = new Date(); const y = td.getFullYear()+'-'+String(td.getMonth()+1).padStart(2,'0')+'-'+String(td.getDate()).padStart(2,'0'); return GN.projects().filter(t => !t.done && t.progress === '手待ち中').length; });
    ok(n[2] === 'wait=' + exp, 'wait count matches ' + exp);
    const tr = await p.$eval('.v2-tile[data-k="today"] .u098-col', c => getComputedStyle(c).transform);
    ok(/matrix/.test(tr) && tr !== 'none', 'digit column translated ' + tr);
    const title = await p.$eval('#viewTitle', h => [h.querySelectorAll('.u216-w').length, h.getAttribute('aria-label')]);
    ok(title[0] >= 2 && title[1].length === title[0], 'title split ' + title);
    /* digit changes on done */
    await p.evaluate(() => { const t = GN.tasks().find(t => !t.done && (t.scheduled_at||'').slice(0,10) <= new Date().toISOString().slice(0,10)); GN.toggleTask(t.id, true); });
    await p.waitForTimeout(300);
    const n2 = await nums(p); ok(n2[0] === 'today=3' && n2[3] === 'week=2', 'roll after done ' + n2.join());
    /* glow */
    const main = await p.$('#v-today .main'); const bb = await main.boundingBox();
    await p.mouse.move(bb.x + 50, bb.y + 30); await p.waitForTimeout(50); await p.mouse.move(bb.x + 80, bb.y + 40); await p.waitForTimeout(500);
    const g = await p.$eval('#v-today .main', m => [m.classList.contains('v2-glow'), m.style.getPropertyValue('--cx'), +m.style.getPropertyValue('--o')]);
    ok(g[0] && g[1] === '80.0px' && g[2] > 0.5, 'glow follows mouse ' + g);
    await p.screenshot({ path: OUT + 'm-glow-1280.png', clip: { x: bb.x - 20, y: bb.y - 20, width: 600, height: 240 } });
    /* tilt */
    const tile = await p.$('.v2-tile[data-k="over"]'); const tb = await tile.boundingBox();
    await p.mouse.move(tb.x + tb.width * 0.9, tb.y + tb.height * 0.1); await p.waitForTimeout(40); await p.mouse.move(tb.x + tb.width * 0.95, tb.y + tb.height * 0.1); await p.waitForTimeout(200);
    const tl = await p.$eval('.v2-tile[data-k="over"]', t => [t.classList.contains('is-live'), t.style.getPropertyValue('--ry'), t.style.getPropertyValue('--rx')]);
    ok(tl[0] && parseFloat(tl[1]) > 4 && parseFloat(tl[2]) > 3, 'tile tilts ' + tl);
    await p.screenshot({ path: OUT + 'm-tilt-1280.png', clip: { x: tb.x - 300, y: tb.y - 40, width: 700, height: 180 } });
    await p.mouse.move(5, 800); await p.waitForTimeout(700);
    const tl2 = await p.$eval('.v2-tile[data-k="over"]', t => t.style.getPropertyValue('--ry'));
    ok(tl2 === '0deg', 'tilt resets');
    /* brand wave */
    const lb = await p.$('.u417-lb'); const lbb = await lb.boundingBox();
    await p.mouse.move(lbb.x + 10, lbb.y + 10); await p.mouse.move(lbb.x + 20, lbb.y + 10); await p.waitForTimeout(250);
    const ys = await p.$$eval('.u417-lb .u205-l', ls => ls.map(l => parseFloat(l.style.getPropertyValue('--y') || 0)));
    ok(Math.min(...ys) < -3, 'brand letters lift ' + ys.map(v => v.toFixed(1)));
    ok(await p.$eval('.u417-lb', l => l.getAttribute('aria-label')) === '業務ノート', 'brand label');
    /* view switch -> enter on tasks */
    await p.evaluate(() => location.hash = 'tasks'); await p.waitForTimeout(80);
    const a2 = await p.evaluate(() => document.getAnimations().length); ok(a2 > 5, 'tasks entrance ' + a2);
    await p.waitForTimeout(1400);
    const t2 = await p.$eval('#viewTitle', h => h.getAttribute('aria-label')); ok(t2 === 'タスク', 'title on tasks ' + t2);
    /* hover glider */
    const rows = await p.$$('#v-tasks .u014-list > li.u014-row'); 
    if (rows.length > 2) { const r1 = await rows[1].boundingBox(); await p.mouse.move(r1.x + 200, r1.y + 10); await p.waitForTimeout(450);
      const hv = await p.evaluate(() => { const h = document.querySelector('.v2-hov'); return h && [h.classList.contains('on'), h.style.getPropertyValue('--y')]; });
      ok(hv && hv[0], 'hover glider on ' + hv);
      const r2 = await rows[2].boundingBox(); await p.mouse.move(r2.x + 200, r2.y + 10); await p.waitForTimeout(450);
      const hv2 = await p.evaluate(() => document.querySelector('.v2-hov').style.getPropertyValue('--y'));
      ok(hv2 !== hv[1], 'glider moves ' + hv[1] + '→' + hv2);
      await p.screenshot({ path: OUT + 'm-tasks-1280.png' }); }
    /* scroll header */
    await p.setViewportSize({ width: 1280, height: 500 });
    await p.evaluate(() => location.hash = 'notes'); await p.waitForTimeout(1200);
    const sh = await p.evaluate(() => document.documentElement.scrollHeight > innerHeight + 200);
    if (sh) {
      await p.mouse.move(700, 300); await p.mouse.wheel(0, 300); await p.waitForTimeout(500);
      const c1 = await p.$eval('.top', t => [t.classList.contains('is-solid'), t.classList.contains('is-hide')]);
      ok(c1[0] && c1[1], 'header solid+hidden on scroll down ' + c1);
      await p.mouse.wheel(0, -60); await p.waitForTimeout(500);
      const c2 = await p.$eval('.top', t => [t.classList.contains('is-solid'), t.classList.contains('is-hide'), t.getBoundingClientRect().top]);
      ok(c2[0] && !c2[1] && Math.abs(c2[2]) < 2, 'header back on scroll up ' + c2);
      await p.screenshot({ path: OUT + 'm-header-1280.png' });
    } else ok(true, 'page too short for scroll test (skipped)');
    ok(errs.length === 0, 'no page errors ' + errs.join('|'));
    await ctx.close(); }
  /* reduced motion */
  { const { ctx, p, errs } = await mk(b, 1280, { reducedMotion: 'reduce' });
    const a = await p.evaluate(() => document.getAnimations().filter(x => x.playState === 'running').length);
    ok(a === 0, 'reduced motion: no running animations ' + a);
    await p.mouse.move(400, 300); await p.mouse.move(420, 310); await p.waitForTimeout(200);
    ok(await p.$('.v2-glow') === null, 'reduced motion: no glow');
    ok((await nums(p))[0] === 'today=4', 'reduced motion: numbers shown');
    ok(errs.length === 0, 'rm no errors ' + errs.join('|')); await ctx.close(); }
  /* phones */
  for (const w of [390, 360]) {
    const { ctx, p, errs } = await mk(b, w, { hasTouch: true, isMobile: true });
    await p.waitForTimeout(1600);
    await p.screenshot({ path: OUT + 'm-today-' + w + '.png' });
    for (const v of ['today', 'tasks', 'projects', 'calendar', 'notes', 'ai', 'links', 'history', 'data']) {
      await p.evaluate(v => location.hash = v, v); await p.waitForTimeout(900);
      const ov = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
      if (ov) ok(false, w + ' overflow on ' + v);
    }
    ok(true, w + ' overflow checked');
    await p.evaluate(() => location.hash = 'today'); await p.waitForTimeout(1500);
    const r = JSON.parse(await p.evaluate(audit));
    ok(!r.horizontalOverflow && r.spacingOffGrid.length === 0, w + ' audit ' + JSON.stringify({ off: r.spacingOffGrid, fs: r.fontSizes, tap: r.smallTapTargets.slice(0,5), clip: r.clippedText }));
    ok(await p.$('.v2-glow') === null, w + ' no glow on touch');
    ok(errs.length === 0, w + ' no errors ' + errs.join('|'));
    await ctx.close(); }
  await b.close(); console.log(log.join('\n'));
})();
