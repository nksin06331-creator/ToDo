/* 案件の見積もりレベル：追加の窓・詳細パネル・かんばんのドラッグ・泡の大きさ（中身はすべて見本） */
const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs = require('fs');
const log = []; const ok = (c, m) => log.push((c ? 'OK ' : 'FAIL ') + m);
const SHOT = process.argv[2] === 'shots';
function seed() { const d = JSON.parse(fs.readFileSync(__dirname + '/sample.json', 'utf8')); d.links = []; d.ai = []; return JSON.stringify(d); }
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const w of [1280, 390]) {
    const P = w + ' ', wide = w > 767;
    const p = await b.newPage({ viewport: { width: w, height: 900 } }); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(v => { if (!sessionStorage.getItem('s')) { localStorage.setItem('gyomu-note.v1', v); localStorage.setItem('gyomu-note.v2hint', '1'); sessionStorage.setItem('s', '1'); } }, seed());
    await p.goto('file://' + ROOT + '/index.html#projects'); await p.waitForTimeout(1000);
    /* 追加の窓 */
    await p.evaluate(() => GNAdd.open({ type: '案件' })); await p.waitForTimeout(400);
    ok(await p.$$eval('.aw-lv .gn-lvp button', es => es.length === 5), P + 'add window has 5 level buttons');
    ok(await p.$$eval('.aw-set label', ls => ls.some(l => l.textContent.startsWith('工事予定日'))), P + 'add window says 工事予定日');
    await p.fill('.aw-in', '見本：新しい改造'); await p.waitForTimeout(200);
    await p.$eval('.aw-lv .gn-lvp button[data-lv="4"]', e => e.click()); await p.waitForTimeout(100);
    ok(await p.$eval('.aw-lv .lv-nm', e => e.textContent === 'やや難しい') && await p.$$eval('.aw-lv .gn-lvp button.on', es => es.length === 4), P + 'picking 4 fills four and names it');
    await p.focus('.aw-lv .gn-lvp button[data-lv="4"]'); await p.keyboard.press('ArrowRight');
    ok(await p.$eval('.aw-lv .lv-nm', e => e.textContent === 'むずかしい'), P + 'arrow key moves the level');
    await p.$eval('.aw-go', e => e.click()); await p.waitForTimeout(400);
    const added = await p.evaluate(() => { const t = GN.projects().filter(x => /新しい改造/.test(x.text))[0]; return t ? t.level : 'none'; });
    ok(added === 5, P + 'added project keeps level 5 (' + added + ')');
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    /* 詳細パネル */
    const id = await p.evaluate(() => GN.projects().filter(x => x.text === '見本：センサー交換')[0].id);
    await p.evaluate(i => GN.emit('gn:open', { kind: 'task', id: i }), id); await p.waitForTimeout(500);
    ok(await p.$$eval('.u273 .gn-lvp button', es => es.length === 5) && await p.$eval('.u273 .lv-nm', e => e.textContent === '未入力'), P + 'detail panel shows level picker (unset)');
    await p.click('.u273 .gn-lvp button[data-lv="2"]'); await p.waitForTimeout(200);
    ok(await p.evaluate(i => GN.find(i).level === 2, id), P + 'detail panel sets level 2');
    await p.click('.u273 .gn-lvp button[data-lv="2"]'); await p.waitForTimeout(200);
    ok(await p.evaluate(i => !GN.find(i).level, id), P + 'pressing again clears the level');
    await p.click('.u273 .gn-lvp button[data-lv="3"]'); await p.waitForTimeout(200);
    await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    /* カードに点で出る */
    ok(await p.$eval('.u255-cd[data-id="' + id + '"] .gn-lv', e => e.querySelectorAll('i.on').length === 3).catch(() => false), P + 'card shows three dots');
    /* かんばんのドラッグ（PC だけ） */
    if (wide) {
      const card = await p.$('.u255-cd[data-id="' + id + '"]'); const r = await card.boundingBox();
      const prog0 = await p.evaluate(i => GN.find(i).progress, id);
      await p.mouse.move(r.x + 20, r.y + 10); await p.mouse.down(); await p.mouse.move(r.x + 40, r.y + 40, { steps: 4 }); await p.waitForTimeout(200);
      ok(await p.$eval('.u255-lvd', e => !e.hidden), P + 'level dock appears while dragging');
      ok(await p.$eval('.u255-lvd button[data-lv="3"]', e => e.classList.contains('is-cur')), P + 'dock marks the current level');
      const t5 = await (await p.$('.u255-lvd button[data-lv="5"]')).boundingBox();
      await p.mouse.move(t5.x + t5.width / 2, t5.y + t5.height / 2, { steps: 8 }); await p.waitForTimeout(150);
      ok(await p.$eval('.u255-lvd button[data-lv="5"]', e => e.classList.contains('is-drop')), P + 'hovering a level highlights it');
      if (SHOT) await p.screenshot({ path: __dirname + '/shots/lv-drag-' + w + '.png' });
      await p.mouse.up(); await p.waitForTimeout(600);
      ok(await p.evaluate(i => GN.find(i).level === 5, id), P + 'drop sets level 5');
      ok(await p.evaluate(([i, p0]) => GN.find(i).progress === p0, [id, prog0]), P + 'drop on level keeps progress');
      ok(await p.$eval('.u255-lvd', e => e.hidden), P + 'dock hides after drop');
      await p.click('.u435-un:has-text("元に戻す")'); await p.waitForTimeout(300);
      ok(await p.evaluate(i => GN.find(i).level === 3, id), P + 'undo restores level 3');
      /* ふつうの列の移動はそのまま */
      const c2 = await (await p.$('.u255-cd[data-id="' + id + '"]')).boundingBox(); const col = await (await p.$('.u255-col[data-c="1"]')).boundingBox();
      await p.mouse.move(c2.x + 20, c2.y + 10); await p.mouse.down(); await p.mouse.move(col.x + col.width / 2, col.y + 80, { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(600);
      ok(await p.evaluate(i => GN.find(i).progress === '取り掛かり中' && GN.find(i).level === 3, id), P + 'moving columns still changes progress only');
      /* 工事予定日：日付に落とす */
      const tmr = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return GN.ymd(d); });
      const grab = async () => { const r = await (await p.$('.u255-cd[data-id="' + id + '"]')).boundingBox(); await p.mouse.move(r.x + 20, r.y + 10); await p.mouse.down(); await p.mouse.move(r.x + 40, r.y + 40, { steps: 4 }); await p.waitForTimeout(150); };
      await grab();
      ok(await p.$eval('.u255-dd', e => !e.hidden && e.textContent.includes('工事予定日')), P + 'date dock appears while dragging a card');
      let tb = await (await p.$('.u255-dd button[data-k="' + tmr + '"]')).boundingBox();
      await p.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(600);
      ok(await p.evaluate(([i, k]) => GN.find(i).scheduled_at === k && GN.find(i).progress === '取り掛かり中', [id, tmr]), P + 'quick drop sets 工事予定日 to tomorrow (no time), keeps progress');
      ok(await p.$eval('.u435', e => e.textContent.includes('工事予定日')).catch(() => false), P + 'toast says 工事予定日');
      /* 少し止めると時刻のマス目、10:30 に落とす */
      await grab();
      tb = await (await p.$('.u255-dd button[data-k="' + tmr + '"]')).boundingBox();
      await p.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 6 }); await p.mouse.move(tb.x + tb.width / 2 + 2, tb.y + tb.height / 2, { steps: 2 }); await p.waitForTimeout(800);
      ok(await p.$eval('.dd-time', e => !e.hidden && e.textContent.includes('工事予定日（時間なし）')), P + 'dwelling shows the time grid');
      const s10 = await (await p.$('.dd-time .tg button[data-h="10"]')).boundingBox();
      await p.mouse.move(s10.x + s10.width * .75, s10.y + s10.height / 2, { steps: 10 }); await p.waitForTimeout(150);
      if (SHOT) await p.screenshot({ path: __dirname + '/shots/lv-time-' + w + '.png' });
      await p.mouse.up(); await p.waitForTimeout(600);
      ok(await p.evaluate(([i, k]) => GN.find(i).scheduled_at === k + ' 10:30', [id, tmr]), P + 'drop on 10 right half sets 10:30');
      ok(await p.$eval('.dd-time', e => e.hidden) && await p.$eval('.u255-dd', e => e.hidden), P + 'time grid and dock close after drop');
      ok(await p.$eval('.u255-cd[data-id="' + id + '"]', e => e.textContent.includes('工事')), P + 'card shows 工事 date');
      /* 外す */
      await grab();
      tb = await (await p.$('.u255-dd button[data-k=""]')).boundingBox();
      await p.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(600);
      ok(await p.evaluate(i => !GN.find(i).scheduled_at, id), P + 'drop on 外す clears 工事予定日');
      await p.click('.u435-un:has-text("元に戻す")'); await p.waitForTimeout(300);
      ok(await p.evaluate(([i, k]) => GN.find(i).scheduled_at === k + ' 10:30', [id, tmr]), P + 'undo brings it back');
    } else {
      await p.evaluate(i => GN.updateTask(i, { progress: '取り掛かり中' }), id);
    }
    /* 泡の大きさ：レベル × 進み具合。期限は関係ない */
    await p.evaluate(() => { const all = GN.projects(); all.forEach(t => { if (t.text === '見本：搬送コンベアの速度調整') GN.updateTask(t.id, { level: 1, due: '2000-01-01' }); }); });
    await p.goto('file://' + ROOT + '/index.html#ai'); await p.waitForTimeout(1400);
    const sizes = await p.$$eval('#aiMind .am-b', es => Object.fromEntries(es.map(e => [e.getAttribute('aria-label'), e.getBoundingClientRect().width])));
    const sz = n => Object.entries(sizes).filter(([k]) => k.includes(n))[0][1];
    ok(sz('センサー交換') > sz('搬送コンベア'), P + 'level 3 doing is larger than overdue level 1 (' + sz('センサー交換') + ' > ' + sz('搬送コンベア') + ')');
    ok(sz('搬送コンベア') > sz('工具の棚卸し') - 0.5, P + 'project level 1 doing is at least task size');
    ok(sz('部品待ちの改造') < sz('センサー交換'), P + 'waiting (×1.1) smaller than doing (×1.5) at same level');
    ok(await p.$eval('#aiMind .am-b[aria-label*="センサー交換"] .am-lv', e => e.querySelectorAll('i.on').length === 3), P + 'bubble shows level dots');
    /* 工事予定日が近いほど大きい */
    const before = sz('部品待ちの改造');
    await p.evaluate(() => { const t = GN.projects().filter(x => x.text === '見本：部品待ちの改造')[0]; GN.updateTask(t.id, { scheduled_at: GN.ymd(new Date()) }); });
    await p.waitForTimeout(900);
    const after = await p.$eval('#aiMind .am-b[aria-label*="部品待ちの改造"]', e => e.getBoundingClientRect().width);
    ok(after > before + 4, P + 'construction today makes the bubble larger (' + before + ' -> ' + after + ')');
    ok(await p.$eval('#aiMind .am-b[aria-label*="部品待ちの改造"] .am-tag', e => e.textContent === '工事 今日'), P + 'bubble tag says 工事 今日');
    await p.evaluate(() => { const t = GN.projects().filter(x => x.text === '見本：部品待ちの改造')[0]; const d = new Date(); d.setDate(d.getDate() + 30); GN.updateTask(t.id, { scheduled_at: GN.ymd(d) }); });
    await p.waitForTimeout(900);
    ok(await p.$('#aiMind .am-b[aria-label*="部品待ちの改造"] .am-tag') === null && Math.abs(await p.$eval('#aiMind .am-b[aria-label*="部品待ちの改造"]', e => e.getBoundingClientRect().width) - before) < 2, P + 'far construction date: normal size, no tag');
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), P + 'no overflow');
    if (SHOT) await p.screenshot({ path: __dirname + '/shots/lv-mind-' + w + '.png' });
    await p.close();
  }
  ok(errs.length === 0, 'errors none ' + errs.join('|'));
  await b.close(); console.log(log.join('\n'));
})();
