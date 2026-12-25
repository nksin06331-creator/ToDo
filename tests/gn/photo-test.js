const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const { makeGas } = require('./gas-mock');
const PAGE = 'file://' + ROOT + '/index.html', EXEC = 'https://script.google.com/macros/s/TEST123/exec';
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
const seed = JSON.stringify({ version: 1, tasks: [{ id: 't1', text: '見本：センサー交換', category: '案件', progress: '取り掛かり中' }, { id: 't2', text: '見本：棚の整理', category: 'タスク' }], notes: [{ id: 'n1', title: '見本：手順', type: 'text', body: '1. 電源を切る' }] });
const imgs = [0, 1, 2].map(i => __dirname + '/ph' + i + '.jpg');
(async () => {
  const b = await chromium.launch();
  const gas = makeGas('' + ROOT + '/apps-script/Code.gs'); gas.ctx.setup();
  async function dev(sd, w, connect = true) {
    const ctx = await b.newContext({ viewport: { width: w || 1280, height: 860 } });
    await ctx.route(EXEC, r => r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: gas.post(r.request().postData()) }));
    const p = await ctx.newPage(); p.on('pageerror', e => log.push('PAGEERROR ' + e.message));
    /* 準備は最初に 1 回だけ、空のページで入れる（再読み込みのたびに確かめる方法だと、入れ直して中身が戻ることがあった） */
    await p.goto(PAGE.replace(/index\.html$/, 'tests/ag/blank.html')); if (sd) await p.evaluate(v => localStorage.setItem('gyomu-note.v1', v), sd);
    await p.goto(PAGE + '#data'); await p.waitForTimeout(300);
    if (connect) { await p.fill('#sheetUrl', EXEC); await p.fill('#sheetKey', gas.props.KEY); await p.click('#sheetConnect'); await p.waitForTimeout(800); }
    return p;
  }
  const sync = async p => { await p.evaluate(() => GNSheet.syncNow()); await p.waitForTimeout(500); };
  const A = await dev(seed);
  await A.evaluate(() => location.hash = 'projects'); await A.waitForTimeout(300);
  await A.evaluate(() => GN.emit('gn:open', { kind: 'task', id: 't1', ids: ['t1'] })); await A.waitForTimeout(500);
  ok(await A.locator('.u273.is-open .ph-add').isVisible(), 'A: photo button in project panel');
  const [fc] = await Promise.all([A.waitForEvent('filechooser'), A.click('.u273.is-open .ph-add')]);
  await fc.setFiles(imgs.slice(0, 2)); await A.waitForTimeout(2500);
  const recs = await A.evaluate(() => GN.photos('t1'));
  ok(recs.length === 2 && recs.every(x => x.file_id), 'A: 2 photos uploaded ' + JSON.stringify(recs.map(x => x.file_id)));
  const files = Object.values(gas.drive).filter(f => f.data);
  ok(files.length === 2 && files.every(f => f.meta.parents[0] === gas.props.PHOTO_DIR), 'drive has 2 files in folder');
  const dims = await A.evaluate(async () => { const u = await GNPhoto.url(GN.photos('t1')[0]); const im = new Image(); im.src = u; await im.decode(); return [im.naturalWidth, im.naturalHeight]; });
  ok(dims[0] === 1600 && dims[1] === 1067, 'resized to 1600 ' + dims);
  ok(files[0].data.length < 400000, 'file size ' + files[0].data.length);
  await sync(A); await sync(A);
  const rows = gas.ss.getSheetByName('写真').rows.slice(1).filter(r => r[0]);
  ok(rows.length === 2 && rows[0][1] === 't1' && rows[0][2] === 'task' && rows[0][3], 'sheet rows ' + rows.length);
  ok(await A.locator('.u273.is-open .ph-th img').count() === 2, 'A: thumbnails shown');
  await A.screenshot({ path: __dirname + '/shots/ph-panel-1280.png' });
  // viewer
  await A.click('.u273.is-open .ph-th >> nth=0'); await A.waitForTimeout(800);
  ok(await A.locator('.u061.is-open img').count() === 1, 'viewer shows image');
  ok((await A.textContent('.u061-cap em')) === '1 / 2', 'viewer counter');
  await A.keyboard.press('ArrowRight'); await A.waitForTimeout(500);
  ok((await A.textContent('.u061-cap em')) === '2 / 2', 'arrow moves');
  await A.screenshot({ path: __dirname + '/shots/ph-viewer-1280.png' });
  ok(await A.locator('.u273.is-open').count() === 1, 'panel still open under viewer');
  await A.keyboard.press('Escape'); await A.waitForTimeout(800);
  ok(!(await A.evaluate(() => GNView.isOpen())) && await A.locator('.u273.is-open').count() === 1, 'Esc closes viewer only');
  // B gets photos
  const B = await dev(null, 390); await sync(B);
  await B.evaluate(() => { location.hash = 'projects'; }); await B.waitForTimeout(300);
  await B.evaluate(() => GN.emit('gn:open', { kind: 'task', id: 't1', ids: ['t1'] })); await B.waitForTimeout(1500);
  ok(await B.locator('.u273.is-open .ph-th img').count() === 2, 'B: downloads and shows 2 photos');
  await B.screenshot({ path: __dirname + '/shots/ph-panel-390.png', fullPage: false });
  // note photo from B
  await B.evaluate(() => { GN.emit('gn:close-panel'); location.hash = 'notes'; }); await B.waitForTimeout(400);
  await B.click('#v-notes .note-it >> nth=0').catch(() => {}); await B.waitForTimeout(300);
  const [fc2] = await Promise.all([B.waitForEvent('filechooser'), B.click('#noteEd .ph-add')]);
  await fc2.setFiles([imgs[2]]); await B.waitForTimeout(2000); await sync(B);
  await B.screenshot({ path: __dirname + '/shots/ph-note-390.png', fullPage: true });
  await sync(A); ok((await A.evaluate(() => GN.photos('n1').length)) === 1, 'A: receives note photo');
  // delete from viewer on A
  await A.evaluate(() => { GN.emit('gn:close-panel'); }); await A.waitForTimeout(300);
  await A.evaluate(() => GN.emit('gn:open', { kind: 'task', id: 't1', ids: ['t1'] })); await A.waitForTimeout(600);
  await A.click('.u273.is-open .ph-th >> nth=0'); await A.waitForTimeout(800);
  await A.click('.u061-del'); await A.waitForTimeout(500);
  await A.click('.u436 button:has-text("削除")').catch(e => log.push('no confirm ' + e.message)); await A.waitForTimeout(2000);
  ok((await A.evaluate(() => GN.photos('t1').length)) === 1, 'A: photo deleted');
  ok(await A.locator('.u273.is-open').count() === 1, 'panel stays open after photo delete');
  await sync(A);
  const trashed = Object.values(gas.drive).filter(f => f.data && f.trashed).length;
  ok(trashed === 1, 'drive file trashed ' + trashed);
  await sync(B); ok((await B.evaluate(() => GN.photos('t1').length)) === 1, 'B: delete propagates');
  // offline device (no sync)
  const C = await dev(seed, 1280, false);
  await C.evaluate(() => GN.emit('gn:open', { kind: 'task', id: 't2', ids: ['t2'] })); await C.waitForTimeout(500);
  const [fc3] = await Promise.all([C.waitForEvent('filechooser'), C.click('.u273.is-open .ph-add')]);
  await fc3.setFiles([imgs[0]]); await C.waitForTimeout(1500);
  const phTxt = await C.textContent('.u273.is-open .ph'); console.log('PHTXT', JSON.stringify(phTxt.slice(0,200))); ok(phTxt.includes('この端末だけ'), 'C: local-only label');
  await C.reload(); await C.waitForTimeout(500);
  await C.evaluate(() => GN.emit('gn:open', { kind: 'task', id: 't2', ids: ['t2'] })); await C.waitForTimeout(800);
  ok(await C.locator('.u273.is-open .ph-th img').count() === 1, 'C: kept after reload (IndexedDB)');
  // C connects later -> uploads
  await C.evaluate(() => { GN.emit('gn:close-panel'); location.hash = 'data'; }); await C.waitForTimeout(500);
  await C.fill('#sheetUrl', EXEC); await C.fill('#sheetKey', gas.props.KEY); await C.click('#sheetConnect'); await C.waitForTimeout(800);
  if (await C.locator('button:has-text("両方を合わせる")').count()) { await C.click('button:has-text("両方を合わせる")'); await C.waitForTimeout(800); }
  await sync(C); await C.waitForTimeout(1500); await sync(C);
  const dbg = await C.evaluate(() => ({ ph: GN.photos('t2'), ready: GNSheet.photosReady(), st: GNPhoto.status(GN.photos('t2')[0]||{}), dlg: document.body.innerText.match(/両方|スプレッドシートの内容|この端末の内容/g) }));
  ok(dbg.ph[0] && dbg.ph[0].file_id, 'C: uploads after connecting ' + JSON.stringify(dbg));
  await b.close(); console.log(log.join('\n'));
})();
