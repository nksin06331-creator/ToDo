const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const { makeGas } = require('./gas-mock');
const PAGE = 'file://' + ROOT + '/index.html', EXEC = 'https://script.google.com/macros/s/TEST123/exec';
const log = []; const ok = (c, m) => log.push((c ? 'OK   ' : 'FAIL ') + m);
const seed = JSON.stringify({ version: 1, tasks: [{ id: 't1', text: '見本タスク', category: 'タスク' }], links: [{ id: 'l1', title: '見本リンク', url: 'https://example.com', group: 'G' }] });
(async () => {
  const b = await chromium.launch();
  async function dev(gas, sd) {
    const ctx = await b.newContext(); await ctx.route(EXEC, r => r.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: gas.post(r.request().postData()) }));
    const p = await ctx.newPage(); p.on('pageerror', e => log.push('PAGEERROR ' + e.message));
    await p.addInitScript(v => { if (!sessionStorage.getItem('s')) { if (v) localStorage.setItem('gyomu-note.v1', v); sessionStorage.setItem('s', 1); } }, sd);
    await p.goto(PAGE + '#data'); await p.waitForTimeout(300);
    await p.fill('#sheetUrl', EXEC); await p.fill('#sheetKey', gas.props.KEY); await p.click('#sheetConnect'); await p.waitForTimeout(800);
    return p;
  }
  const sync = async p => { await p.evaluate(() => GNSheet.syncNow()); await p.waitForTimeout(400); };
  const links = p => p.evaluate(() => GN.links().map(l => l.title));
  // old server
  const old = makeGas(__dirname + '/old-Code.gs'); old.ctx.setup();
  const O = await dev(old, seed); await sync(O); await sync(O);
  ok(JSON.stringify(await links(O)) === '["見本リンク"]', 'old server: local link kept');
  ok((await O.evaluate(() => GNSheet.info())).state === 'ok', 'old server: sync ok');
  ok(!old.ss.getSheetByName('リンク'), 'old server: no links sheet');
  // new server
  const gas = makeGas('' + ROOT + '/apps-script/Code.gs'); gas.ctx.setup();
  ok(!!gas.ss.getSheetByName('リンク'), 'new: links sheet created by setup');
  const A = await dev(gas, seed); await sync(A); await sync(A);
  const rows = gas.ss.getSheetByName('リンク').rows.slice(1).filter(r => r[0]);
  ok(rows.length === 1 && rows[0][1] === '見本リンク' && rows[0][2] === 'https://example.com', 'new: link row written ' + JSON.stringify(rows));
  ok(!(await A.evaluate(() => GNSheet.info())).dirty, 'new: A clean after sync');
  const B = await dev(gas, null); await sync(B);
  ok(JSON.stringify(await links(B)) === '["見本リンク"]', 'new: B receives link');
  await B.evaluate(() => GN.addLink({ title: 'B のリンク', url: 'https://example.org' })); await sync(B); await sync(A);
  ok((await links(A)).includes('B のリンク'), 'new: A receives B link');
  await A.evaluate(() => GN.removeLink('l1')); await sync(A); await sync(B);
  ok(JSON.stringify(await links(B)) === '["B のリンク"]', 'new: delete propagates ' + JSON.stringify(await links(B)));
  // upgrade: O moves from old to new server with existing link -> link sent
  await b.close(); console.log(log.join('\n'));
})();
