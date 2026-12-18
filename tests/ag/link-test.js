/* 案件につなぐ候補・ラインコードの打ち間違い・済んだタスクの片付け（中身はすべて見本） */
const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const SHOT = process.argv[2] === 'shots';
function seed() {
  const d = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8')); d.links = []; d.ai = [];
  const set = (id, o) => Object.assign(d.tasks.find(t => t.id === id), o);
  set('p1', { line_code: 'ASW400', machine_number: 'MC3111' });
  set('p2', { line_code: 'CAW301', machine_number: 'CO4011' });
  set('p3', { line_code: 'ASW400', machine_number: 'ZM3948　CL3331' });
  set('p4', { line_code: 'ASW400' });
  d.tasks.push({ id: 'p5', text: '見本：加圧履歴の保存機能追加', category: '案件', priority: '中', scheduled_at: '', due: '', done: false, progress: '取り掛かり前', line_code: 'AWS400', machine_number: 'BA9999', request_no: '', created_at: '2026-12-10T09:00:00', completed_at: '', memo: '' });
  d.tasks.push({ id: 't6', text: 'CL3331 の配線を確認する', category: 'タスク', priority: '中', scheduled_at: '', due: '', done: false, created_at: '2026-12-10T09:00:00', completed_at: '', memo: '' });
  d.tasks.push({ id: 't7', text: 'ASW400 回路のバックアップ', category: 'タスク', priority: '中', scheduled_at: '', due: '', done: false, created_at: '2026-12-10T09:00:00', completed_at: '', memo: '' });
  d.tasks.push({ id: 't8', text: '見本：加圧履歴の保存機能追加 の依頼ナンバーを聞く', category: 'タスク', priority: '中', scheduled_at: '', due: '', done: false, created_at: '2026-12-10T09:00:00', completed_at: '', memo: '' });
  return JSON.stringify(d);
}
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const w of [1280, 390]) {
    const P = w + ' ';
    const p = await b.newPage({ viewport: { width: w, height: 900 } }); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(v => { if (!sessionStorage.getItem('s')) { localStorage.setItem('gyomu-note.v1', v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', '1'); } }, seed());
    await p.goto('file://' + ROOT + '/index.html#tasks'); await p.waitForTimeout(1000);
    /* 候補の計算 */
    const s6 = await p.evaluate(() => GNLink.suggest(GN.find('t6')).map(c => c.p.id + ':' + c.why));
    ok(s6.length === 1 && s6[0].startsWith('p3:機番'), P + 'machine number gives one strong match ' + s6);
    const s7 = await p.evaluate(() => GNLink.suggest(GN.find('t7')).map(c => c.p.id));
    ok(s7.length === 2 && s7.includes('p1') && s7.includes('p3') && !s7.includes('p4'), P + 'line code alone gives open projects on that line ' + s7);
    const s8 = await p.evaluate(() => GNLink.suggest(GN.find('t8')).map(c => c.p.id + ':' + c.why));
    ok(s8.length === 1 && s8[0] === 'p5:案件の名前', P + 'project name match ' + s8);
    ok((await p.evaluate(() => GNLink.suggest(GN.find('t1')).length)) === 0, P + 'no hint gives no suggestion');
    /* タスクの画面の知らせ */
    ok(await p.$eval('#v-tasks .gn-bar', e => !e.hidden && e.textContent.includes('3')), P + 'tasks banner counts 3');
    await p.click('#v-tasks .gn-bar .btn'); await p.waitForTimeout(200);
    ok(await p.$$eval('#v-tasks .gn-bl > li', l => l.length === 3), P + 'banner list opens');
    if (SHOT) await p.screenshot({ path: __dirname + '/shots/link-bar-' + w + '.png' });
    await p.click('#v-tasks .gn-bl > li:has-text("配線を確認") .gn-sug-b'); await p.waitForTimeout(500);
    ok(await p.evaluate(() => GN.find('t6').project_id === 'p3'), P + 'banner links t6 to p3');
    await p.click('#v-tasks .gn-bl > li:has-text("バックアップ") .skip'); await p.waitForTimeout(400);
    ok(await p.$eval('#v-tasks .gn-bar', e => e.textContent.includes('1 件') || e.querySelector('b').textContent === '1'), P + 'skip removes it from the list');
    /* 詳細パネルの候補 */
    await p.evaluate(() => GN.emit('gn:open', { kind: 'task', id: 't8' })); await p.waitForTimeout(500);
    ok(await p.$eval('.u273.is-open .gn-sug', e => !e.hidden && e.textContent.includes('この案件では')), P + 'panel shows suggestion');
    await p.click('.u273.is-open .gn-sug .gn-sug-b'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => GN.find('t8').project_id === 'p5') && await p.$eval('.u273.is-open [data-k="project_id"]', e => e.value === 'p5') && await p.$eval('.u273.is-open .gn-sug', e => e.hidden), P + 'panel link sets select and hides');
    await p.click('.u435-un:has-text("元に戻す")'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => !GN.find('t8').project_id), P + 'undo unlinks');
    await p.evaluate(() => GN.updateTask('t8', { project_id: 'p5' }));
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    /* 打ち間違い：案件の詳細パネル */
    await p.evaluate(() => GN.emit('gn:open', { kind: 'task', id: 'p5' })); await p.waitForTimeout(500);
    ok(await p.$eval('.u273.is-open .gn-typo', e => !e.hidden && e.textContent.includes('ASW400')), P + 'panel warns AWS400 -> ASW400');
    if (SHOT) await p.screenshot({ path: __dirname + '/shots/link-typo-' + w + '.png' });
    /* 依頼No. が入ったら、聞くタスクを片付けるか聞く */
    await p.fill('.u273.is-open [data-k="request_no"]', 'R-0099'); await p.press('.u273.is-open [data-k="request_no"]', 'Tab'); await p.waitForTimeout(900);
    ok(await p.$eval('.u435', e => e.textContent.includes('済みましたか')), P + 'asks to finish the ask-number task');
    await p.click('.u435-un:has-text("完了にする")'); await p.waitForTimeout(400);
    ok(await p.evaluate(() => GN.find('t8').done === true), P + 'ask task completed');
    await p.click('.u273.is-open .gn-typo button'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => GN.find('p5').line_code === 'ASW400') && await p.$eval('.u273.is-open .gn-typo', e => e.hidden), P + 'fix button corrects line code');
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    /* 案件の画面の知らせ */
    await p.evaluate(() => GN.updateTask('p2', { line_code: 'CAW310' })); await p.evaluate(() => GN.addTask('案件', { text: '見本：別の案件', line_code: 'CAW301' }));
    await p.goto('file://' + ROOT + '/index.html#projects'); await p.waitForTimeout(900);
    ok(await p.$eval('#v-projects .gn-bar', e => !e.hidden && e.textContent.includes('打ち間違い')), P + 'projects banner shows typo');
    /* 案件が完了したら残ったタスクを聞く */
    await p.evaluate(() => GN.updateTask('p3', { progress: '完了' })); await p.waitForTimeout(900);
    ok(await p.$eval('.u435', e => e.textContent.includes('残っています')), P + 'project done asks about remaining tasks');
    await p.click('.u435-un:has-text("まとめて完了")'); await p.waitForTimeout(400);
    ok(await p.evaluate(() => GN.find('t6').done === true), P + 'remaining tasks completed');
    /* 追加したあとに聞く */
    await p.evaluate(() => GNAdd.open({ type: 'タスク' })); await p.waitForTimeout(400);
    await p.fill('.aw-in', 'MC3111 の動作確認'); await p.$eval('.aw-go', e => e.click()); await p.waitForTimeout(900);
    ok(await p.$$eval('.u435', es => es.some(e => e.textContent.includes('のタスクですか'))), P + 'after add asks to link');
    await p.click('.u435-un:has-text("つなぐ")'); await p.waitForTimeout(300);
    ok(await p.evaluate(() => GN.tasks().some(t => t.text.includes('MC3111') && t.project_id === 'p1')), P + 'after add links');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), P + 'no overflow');
    await p.close();
  }
  ok(errs.length === 0, 'errors none ' + errs.join('|'));
  await b.close(); console.log(log.join('\n'));
})();
