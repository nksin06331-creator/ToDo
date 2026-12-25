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
  const conf = path.join(dir, 'shortcuts.json'), startup = path.join(dir, 'Startup'); fs.mkdirSync(startup);
  fs.writeFileSync(conf, JSON.stringify({ key: 'testkey123', port, origins: ['null'], shortcuts: [
    { id: 'hello', name: '見本：集計', kind: 'python', path: script, args: [marker, 'A1'], group: '自作プログラム', memo: '見本のプログラム' },
    { id: 'gone', name: '見本：消えたプログラム', kind: 'python', path: path.join(dir, 'nothing.py'), group: '自作プログラム' },
    { id: 'docs', name: '見本：共有フォルダー', kind: 'folder', path: dir, group: 'フォルダー' }] }));
  let hp = spawn('python3', [ROOT + '/helper/gyomu_helper.pyw'], { env: Object.assign({}, process.env, { GYOMU_HELPER_CONF: conf, GYOMU_HELPER_STARTUP: startup }), stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { const r = await fetch('http://127.0.0.1:' + port + '/ping'); if (r.ok) break; } catch (e) {} await wait(150); }
  // 手伝い役そのもの：合言葉が違えば断る・決めていないページからは断る
  let r = await fetch('http://127.0.0.1:' + port + '/list', { headers: { 'X-GN-Key': 'wrong', Origin: 'null' } }); ok(r.status === 401, 'helper refuses wrong key');
  r = await fetch('http://127.0.0.1:' + port + '/list', { headers: { 'X-GN-Key': 'testkey123', Origin: 'https://evil.example' } }); ok(r.status === 403, 'helper refuses other sites');
  r = await fetch('http://127.0.0.1:' + port + '/run', { method: 'POST', headers: { 'X-GN-Key': 'testkey123', Origin: 'null', 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'rm -rf /' }) });
  ok(r.status === 404, 'helper runs only registered ids');
  r = await fetch('http://127.0.0.1:' + port + '/add', { method: 'POST', headers: { 'X-GN-Key': 'wrong', Origin: 'null', 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'x', kind: 'python', path: '/bin/sh' }) });
  ok(r.status === 401, 'helper refuses add without key');
  r = await fetch('http://127.0.0.1:' + port + '/add', { method: 'POST', headers: { 'X-GN-Key': 'testkey123', Origin: 'null', 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'x', kind: 'shell', path: '/bin/sh' }) });
  ok((await r.json()).ok === false, 'helper refuses unknown kind');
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
    ok(await p.locator('.sc-card').count() === 4, P + 'lists 3 shortcuts + config ' + await p.locator('.sc-card').count());
    ok(await p.locator('.sc-card.is-miss').count() === 1, P + 'missing file marked');
    ok(await p.textContent('.sc-card[data-id="hello"] .sc-verb') === '実行' && await p.textContent('.sc-card[data-id="docs"] .sc-verb') === '開く', P + 'verb pill per kind');
    const icw = await p.evaluate(() => document.querySelector('.sc-card .sc-ic').getBoundingClientRect().width); ok(icw >= 44, P + 'big icon ' + icw);
    // メニュー：開いて Esc で閉じる
    await p.click('.sc-card[data-id="hello"] .sc-more'); ok(await p.isVisible('.sc-menu'), P + 'menu opens');
    await p.keyboard.press('Escape'); ok(!(await p.isVisible('.sc-menu')), P + 'menu closes on Esc');
    // PC 起動時に自動で動かす
    await p.click('#scAuto .sc-sw'); await p.waitForTimeout(700);
    const sf = path.join(startup, 'gyomu_helper_start.pyw');
    ok(fs.existsSync(sf) && fs.readFileSync(sf, 'utf8').includes('gyomu_helper.pyw') && await p.getAttribute('#scAuto .sc-sw', 'aria-checked') === 'true', P + 'autostart on writes startup file');
    await p.click('#scAuto .sc-sw'); await p.waitForTimeout(700);
    ok(!fs.existsSync(sf) && await p.getAttribute('#scAuto .sc-sw', 'aria-checked') === 'false', P + 'autostart off removes it');
    // 動かす
    if (fs.existsSync(marker)) fs.unlinkSync(marker);
    await p.click('.sc-card[data-id="hello"] .go');
    for (let i = 0; i < 30 && !fs.existsSync(marker); i++) await wait(150);
    ok(fs.existsSync(marker) && fs.readFileSync(marker, 'utf8') === 'ok:A1', P + 'python program really ran with args');
    await p.waitForTimeout(500);
    ok((await p.textContent('.sc-card[data-id="hello"]')).includes('最後に実行'), P + 'last run shown');
    await p.click('.sc-card[data-id="gone"] .go'); await p.waitForTimeout(700);
    ok((await p.textContent('.sc-card[data-id="gone"]')).includes('失敗'), P + 'failure shown');
    // 画面から追加 → shortcuts.json に書かれる → 動かせる
    const m2 = path.join(dir, 'ran2-' + w + '.txt');
    await p.click('#scNew'); await p.waitForTimeout(300);
    ok(await p.isVisible('#scAdd'), P + 'add form opens');
    if (shots) await p.screenshot({ path: __dirname + '/shots/sc-add-' + w + '.png', fullPage: true });
    await p.fill('#scName', '見本：追加したプログラム'); await p.fill('#scGroup', '自作プログラム');
    await p.fill('#scPath', '"' + script + '"'); await p.fill('#scArgs', m2 + ' B2');
    await p.click('#scAdd button[type=submit]'); await p.waitForTimeout(1200);
    let saved = JSON.parse(fs.readFileSync(conf, 'utf8')).shortcuts.find(x => x.name === '見本：追加したプログラム');
    ok(saved && saved.path === script && saved.kind === 'python' && saved.args.join(' ') === m2 + ' B2', P + 'add writes shortcuts.json ' + JSON.stringify(saved));
    ok(!(await p.isVisible('#scAdd')) && await p.locator('.sc-card').count() === 5, P + 'new card listed');
    await p.click('.sc-card[data-id="' + saved.id + '"] .go');
    for (let i = 0; i < 30 && !fs.existsSync(m2); i++) await wait(150);
    ok(fs.existsSync(m2) && fs.readFileSync(m2, 'utf8') === 'ok:B2', P + 'added program runs');
    // 直す（種類をフォルダーに）
    await p.click('.sc-card[data-id="' + saved.id + '"] .sc-more'); await p.click('.sc-menu button:has-text("直す")'); await p.waitForTimeout(300);
    ok(await p.inputValue('#scName') === '見本：追加したプログラム', P + 'edit form prefilled');
    await p.click('.sc-kinds button[data-k="folder"]'); await p.fill('#scName', '見本：作業フォルダー'); await p.fill('#scPath', dir);
    ok(!(await p.isVisible('#scArgs')), P + 'folder hides args');
    await p.click('#scAdd button[type=submit]'); await p.waitForTimeout(1200);
    saved = JSON.parse(fs.readFileSync(conf, 'utf8')).shortcuts.find(x => x.id === saved.id);
    ok(saved && saved.kind === 'folder' && saved.name === '見本：作業フォルダー' && saved.path === dir, P + 'edit saved');
    // 入れ忘れ
    await p.click('#scNew'); await p.click('#scAdd button[type=submit]'); await p.waitForTimeout(300);
    ok(await p.isVisible('#scAdd'), P + 'empty name stays open');
    await p.click('#scAdd .acts .btn:not(.btn-main)'); await p.waitForTimeout(200);
    // 削除（確かめてから）
    await p.click('.sc-card[data-id="' + saved.id + '"] .sc-more'); await p.click('.sc-menu .is-del'); await p.waitForTimeout(200);
    ok(await p.isVisible('.sc-ask'), P + 'delete asks first');
    await p.click('.sc-ask .yes'); await p.waitForTimeout(1200);
    ok(!JSON.parse(fs.readFileSync(conf, 'utf8')).shortcuts.some(x => x.id === saved.id) && await p.locator('.sc-card').count() === 4, P + 'delete removes from shortcuts.json');
    // 検索
    await p.fill('#scQ', '集計'); await p.waitForTimeout(200);
    ok(await p.locator('.sc-card').count() === 1, P + 'search filters');
    await p.fill('#scQ', ''); await p.waitForTimeout(200);
    if (shots) await p.screenshot({ path: __dirname + '/shots/sc-' + w + '.png', fullPage: true });
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), P + 'no horizontal overflow');
    if (w === 390) {
      hp.kill(); await wait(500);
      await p.evaluate(() => GNShortcut.connect(true)); await p.waitForTimeout(800);
      ok(await p.evaluate(() => GNShortcut.state()) === 'off', P + 'notices helper stopped');
      hp = spawn('python3', [ROOT + '/helper/gyomu_helper.pyw'], { env: Object.assign({}, process.env, { GYOMU_HELPER_CONF: conf, GYOMU_HELPER_STARTUP: startup }), stdio: 'ignore' });
      await p.waitForFunction(() => GNShortcut.state() === 'on', null, { timeout: 25000 }).catch(() => {});
      ok(await p.evaluate(() => GNShortcut.state()) === 'on', P + 'reconnects by itself after helper restarts');
    }
    // 手伝い役の無い端末：前の一覧を出し、押すとパスをコピー
    await p.evaluate(port => { localStorage.setItem('gyomu-note.helper', JSON.stringify({ key: 'testkey123', port: port + 1 })); }, port);
    await p.reload(); await p.waitForTimeout(800);
    await p.waitForFunction(() => GNShortcut.state() === 'off', null, { timeout: 8000 }).catch(() => {});
    ok(await p.evaluate(() => GNShortcut.state()) === 'off' && await p.locator('.sc-card').count() === 4, P + 'offline keeps cached list');
    ok(errs.length === 0, P + 'no page errors ' + errs.slice(0, 2).join(' | '));
    await ctx.close();
  }
  await b.close(); hp.kill(); console.log(log.join('\n'));
})();
