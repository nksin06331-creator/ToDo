const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const audit = fs.readFileSync(__dirname + '/../audit.js', 'utf8');
(async () => {
  const b = await chromium.launch();
  for (const w of [1280, 390, 360]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 860 }, hasTouch: w < 800, isMobile: w < 800 });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(v => { if (!sessionStorage.getItem('s')) { localStorage.setItem('gyomu-note.v1', v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', 1); } }, fs.readFileSync(__dirname + '/sample.json', 'utf8'));
    await p.goto('file://' + ROOT + '/v2/index.html'); await p.waitForTimeout(500);
    const bad = [];
    for (const v of ['today', 'tasks', 'projects', 'calendar', 'notes', 'ai', 'links', 'history', 'data']) {
      await p.evaluate(v => location.hash = v, v); await p.waitForTimeout(350);
      const r = JSON.parse(await p.evaluate(audit));
      if (r.horizontalOverflow || r.spacingOffGrid.length || r.clippedText.length || r.smallTapTargets.length) bad.push(v + ' ' + JSON.stringify({ o: r.horizontalOverflow, sp: r.spacingOffGrid, small: r.smallTapTargets, clip: r.clippedText }));
      if (v === 'today') await p.screenshot({ path: __dirname + '/shots/v2-today-' + w + '.png' });
    }
    if (w < 800) {
      await p.tap('.u041-tab[data-v="more"]'); await p.waitForTimeout(300);
      await p.tap('.u041-more a:has-text("操作の一覧")'); await p.waitForTimeout(300);
      console.log(w, 'help via more:', await p.isVisible('#v2Help'));
      await p.screenshot({ path: __dirname + '/shots/v2-help-' + w + '.png' });
    }
    console.log(w, 'errors', errs.length, errs.join('|'));
    console.log(w, bad.length ? bad.join('\n') : 'audit clean');
    await ctx.close();
  }
  await b.close();
})();
