/* 2026-12-25：ショートカット集。本物の手伝い役（helper/gyomu_helper.pyw）を動かし、業務ノートから頼んで Python のプログラムが本当に動くかを確かめる */
const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs'); const os = require('os'); const path = require('path'); const { spawn } = require('child_process');
const seed = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8'));
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const shots = process.argv[2] === 'shots';
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gnsc-')), port = 18765 + Math.floor(Math.random() * 500);
  const marker = path.join(dir, 'ran.txt'), script = path.join(dir, 'hello.py');
  fs.writeFileSync(script, "import sys\nopen(sys.argv[1], 'w').write('ok:' + sys.argv[2])\n");
  const conf = path.join(dir, 'shortcuts.json');
  fs.writeFileSync(conf, JSON.stringify({ key: 'testkey123', port, origins: ['null'], shortcuts: [
    { id: 'hello', name: '見本：集計', kind: 'python', path: script, args: [marker, 'A1'], group: '自作プログラム', memo: '見本のプログラム' },
    { id: 'gone', name: '見本：消えたプログラム', kind: 'python', path: path.join(dir, 'nothing.py'), group: '自作プログラム' },
    { id: 'docs', name: '見本：共有フォルダー', kind: 'folder', path: dir, group: 'フォルダー' }] }));
  const hp = spawn('python3', [ROOT + '/helper/gyomu_helper.pyw'], { env: Object.assign({}, process.env, { GYOMU_HELPER_CONF: conf }), stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { const r = await fetch('http://127.0.0.1:' + port + '/ping'); if (r.ok) break; } catch (e) {} await wait(150); }
  // 手伝い役そのもの：合言葉が違えば断る・決めていないページからは断る
  let r = await fetch('http://127.0.0.1:' + port + '/list', { headers: { 'X-GN-Key': 'wrong', Origin: 'null' } }); ok(r.status === 401, 'helper refuses wrong key');
  r = await fetch('http://127.0.0.1:' + port + '/list', { headers: { 'X-GN-Key': 'testkey123', Origin: 'https://evil.example' } }); ok(r.status === 403, 'helper refuses other sites');
  r = await fetch('http://127.0.0.1:' + port + '/run', { method: 'POST', headers: { 'X-GN-Key': 'testkey123', Origin: 'null', 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'rm -rf /' }) });
  ok(r.status === 404, 'helper runs only registered ids');
  const b = await chromium.launch();
  for (const w of [1280, 390]) {
    const P = w + ' ';
    const ctx = await b.newContext({ viewport: { width: w, height: 860 } }); const p = await ctx.newPage();
    const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('file://' + ROOT + '/tests/ag/blank.html');
    await p.evaluate(v => { localStorage.clear(); localStorage.setItem('gyomu-note.v1', v); localStorage.setItem('gyomu-note.v2hint', '1'); }, JSON.stringify(seed));
    await p.goto('file://' + ROOT + '/index.html#sc'); await p.waitForTimeout(800);
    ok(await p.isVisible('#v-sc') && await p.isVisible('#scForm'), P + 'setup shown first');
    if (shots && w === 1280) await p.screenshot({ path: __dirname + '/shots/sc-setup-1280.png' });
    await p.fill('#scKey', 'testkey123'); await p.fill('#scPort', String(port)); await p.click('#scForm button[type=submit]');
    await p.waitForFunction(() => window.GNShortcut && GNShortcut.state() === 'on', null, { timeout: 8000 }).catch(() => {});
    ok(await p.evaluate(() => GNShortcut.state()) === 'on', P + 'connects to helper');
    ok(await p.locator('.sc-it').count() === 4, P + 'lists 3 shortcuts + config ' + await p.locator('.sc-it').count());
    ok(await p.locator('.sc-it.is-miss').count() === 1, P + 'missing file marked');
    // 動かす
    if (fs.existsSync(marker)) fs.unlinkSync(marker);
    await p.click('.sc-it[data-id="hello"] .go');
    for (let i = 0; i < 30 && !fs.existsSync(marker); i++) await wait(150);
    ok(fs.existsSync(marker) && fs.readFileSync(marker, 'utf8') === 'ok:A1', P + 'python program really ran with args');
    await p.waitForTimeout(500);
    ok((await p.textContent('.sc-it[data-id="hello"]')).includes('最後に動かした'), P + 'last run shown');
    await p.click('.sc-it[data-id="gone"] .go'); await p.waitForTimeout(700);
    ok((await p.textContent('.sc-it[data-id="gone"]')).includes('失敗'), P + 'failure shown');
    // 検索
    await p.fill('#scQ', '集計'); await p.waitForTimeout(200);
    ok(await p.locator('.sc-it').count() === 1, P + 'search filters');
    await p.fill('#scQ', ''); await p.waitForTimeout(200);
    if (shots) await p.screenshot({ path: __dirname + '/shots/sc-' + w + '.png', fullPage: true });
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), P + 'no horizontal overflow');
    // 手伝い役の無い端末：前の一覧を出し、押すとパスをコピー
    await p.evaluate(port => { localStorage.setItem('gyomu-note.helper', JSON.stringify({ key: 'testkey123', port: port + 1 })); }, port);
    await p.reload(); await p.waitForTimeout(800);
    await p.waitForFunction(() => GNShortcut.state() === 'off', null, { timeout: 8000 }).catch(() => {});
    ok(await p.evaluate(() => GNShortcut.state()) === 'off' && await p.locator('.sc-it').count() === 4, P + 'offline keeps cached list');
    ok(errs.length === 0, P + 'no page errors ' + errs.slice(0, 2).join(' | '));
    await ctx.close();
  }
  await b.close(); hp.kill(); console.log(log.join('\n'));
})();
