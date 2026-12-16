const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const seed = JSON.parse(fs.readFileSync(__dirname + '/../gn/sample.json', 'utf8'));
(async () => { const b = await chromium.launch();
  for (const [w, theme, motion] of [[1280, 'light', 'on'], [1280, 'dark', 'on'], [1280, 'light', 'off'], [1920, 'light', 'off']]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, reducedMotion: motion === 'off' ? 'reduce' : 'no-preference' });
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(([s, t]) => { if (!localStorage.getItem('x-seeded')) { localStorage.setItem('x-seeded', '1'); localStorage.setItem('gyomu-note.v1', JSON.stringify(s)); localStorage.setItem('gyomu-note.theme', t); } }, [seed, theme]);
    await p.goto('file://' + ROOT + '/index.html#notes'); await p.waitForTimeout(1500);
    const id = await p.evaluate(() => GN.notes()[0].id);
    await p.evaluate(id => GN.emit('gn:open', { kind: 'note', id, ids: [id] }), id); await p.waitForTimeout(800);
    const add = await p.$('.ph-add'); 
    if (!add) { console.log(w, theme, 'no photo area in note'); await ctx.close(); continue; }
    await add.scrollIntoViewIfNeeded();
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), add.click()]);
    await fc.setFiles([__dirname + '/../gn/ph0.jpg']); await p.waitForTimeout(1500);
    await p.click('.ph-th'); await p.waitForTimeout(1500);
    const r = await p.evaluate(() => { const d = document.querySelector('.u061-del'); const x = d.getBoundingClientRect(); const at = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); const cs = getComputedStyle(d); const ui = getComputedStyle(document.querySelector('.u061-ui')); return { rect: [x.left, x.top, x.width, x.height].map(Math.round), hit: at && (at.closest('.u061-del') ? 'del' : at.className + '|' + at.tagName), color: cs.color, bg: cs.backgroundColor, disp: cs.display, vis: cs.visibility, uiop: ui.opacity, ready: document.querySelector('.u061').className }; });
    console.log(w, theme, motion, JSON.stringify(r), errs.join('|'));
    await p.screenshot({ path: __dirname + '/shots/del-' + w + '-' + theme + '-' + motion + '.png' });
    await p.click('.u061-del'); await p.waitForTimeout(800);
    const dlg = await p.evaluate(() => { const d = document.querySelector('.u436:not([hidden])'); return d ? d.textContent.replace(/\s+/g, ' ').slice(0, 60) : null; });
    const cnt0 = await p.evaluate(id => GN.photos(id).length, id);
    if (dlg) { await p.waitForTimeout(1200); const okInfo = await p.evaluate(() => { const o = document.querySelector('.u436-ok'); const r = o.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [Math.round(r.left), Math.round(r.top), at && at.className]; }); console.log('  ok at', JSON.stringify(okInfo)); await p.click('.u436-ok'); await p.waitForTimeout(2200); }
    const cnt1 = await p.evaluate(id => GN.photos(id).length, id);
    console.log((dlg && cnt1 === cnt0 - 1 ? 'OK   ' : 'FAIL ') + w + ' ' + theme + ' ' + motion + ' delete removes the photo ' + cnt0 + '->' + cnt1);
    await ctx.close();
  }
  await b.close(); })();
