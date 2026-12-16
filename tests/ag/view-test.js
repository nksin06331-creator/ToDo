const ROOT = require('path').resolve(__dirname, '../..');
const { chromium, devices } = require('playwright'); const fs = require('fs');
const seed = JSON.parse(fs.readFileSync(__dirname + '/../gn/sample.json', 'utf8'));
(async () => { const b = await chromium.launch();
  for (const mode of ['pc', 'phone']) {
    const ctx = await b.newContext(mode === 'pc' ? { viewport: { width: 1280, height: 800 } } : { ...devices['iPhone 13'] });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(s => { if (!localStorage.getItem('x-seeded')) { localStorage.setItem('x-seeded', '1'); localStorage.setItem('gyomu-note.v1', JSON.stringify(s)); localStorage.setItem('gyomu-note.motion', 'on'); } }, seed);
    await p.goto('file://' + ROOT + '/index.html#tasks'); await p.waitForTimeout(1500);
    const id = await p.evaluate(() => GN.tasks().find(t => !t.done).id);
    await p.evaluate(id => GN.emit('gn:open', { kind: 'task', id, ids: [id] }), id); await p.waitForTimeout(700);
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('.u273.is-open .ph-add')]);
    await fc.setFiles([__dirname + '/../gn/ph0.jpg']); await p.waitForTimeout(1500);
    await p.click('.u273.is-open .ph-th'); await p.waitForTimeout(1200);
    const st = () => p.evaluate(() => { const r = document.querySelector('.u061'); const x = document.querySelector('.u061-x').getBoundingClientRect(); const at = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return { open: r.classList.contains('is-open'), ready: r.classList.contains('is-ready'), x: [Math.round(x.left), Math.round(x.top), Math.round(x.width)], hit: at ? at.className + '|' + at.tagName : null, panel: !!document.querySelector('.u273.is-open'), z61: getComputedStyle(r).zIndex, z273: getComputedStyle(document.querySelector('.u273')).zIndex }; });
    { const s = await st(); console.log((s.open ? 'OK   ' : 'FAIL ') + mode + ' photo opens'); }
    await p.screenshot({ path: __dirname + '/shots/view-' + mode + '.png' });
    await p.click('.u061-x', { timeout: 3000 }).catch(e => console.log(mode, 'x click failed', e.message.split('\n')[0]));
    await p.waitForTimeout(1000);
    { const s = await st(); console.log((!s.open && s.panel ? 'OK   ' : 'FAIL ') + mode + ' close button returns to panel'); }
    // back button closes only the photo
    await p.click('.u273.is-open .ph-th'); await p.waitForTimeout(1200);
    console.log(mode, 'reopened', (await st()).open);
    await p.goBack(); await p.waitForTimeout(1000);
    const s2 = await st(); console.log((!s2.open && s2.panel ? 'OK   ' : 'FAIL ') + mode + ' back closes only the photo');
    // X then back should not leave page twice
    await p.click('.u273.is-open .ph-th'); await p.waitForTimeout(1200); await p.click('.u061-x'); await p.waitForTimeout(1000);
    console.log(mode, 'after X2', (await st()).open, 'hash', await p.evaluate(() => location.hash), 'len', await p.evaluate(() => history.length));
    // swipe down closes
    await p.click('.u273.is-open .ph-th'); await p.waitForTimeout(1200);
    await p.mouse.move(640 * (mode === 'pc' ? 1 : 0.3), 300); await p.mouse.down(); await p.mouse.move(640 * (mode === 'pc' ? 1 : 0.3), 340, { steps: 4 }); await p.mouse.move(640 * (mode === 'pc' ? 1 : 0.3), 480, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(1000);
    console.log((!(await st()).open ? 'OK   ' : 'FAIL ') + mode + ' swipe down closes');
    if ((await st()).open) { await p.keyboard.press('Escape'); await p.waitForTimeout(1000); console.log(mode, 'after Esc', JSON.stringify(await st())); }
    console.log((!errs.length ? 'OK   ' : 'FAIL ') + mode + ' no errors ' + errs.join('|'));
    await ctx.close();
  }
  await b.close(); })();
