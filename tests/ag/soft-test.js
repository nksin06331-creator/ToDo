const ROOT = require('path').resolve(__dirname, '../..');
const { chromium } = require('playwright'); const fs=require('fs');
const log=[]; const ok=(c,m)=>log.push((c?'OK   ':'FAIL ')+m);
const lum = c => { const m = c.match(/[\d.]+/g).map(Number).slice(0,3).map(v => { v/=255; return v<=.03928? v/12.92 : Math.pow((v+.055)/1.055,2.4); }); return .2126*m[0]+.7152*m[1]+.0722*m[2]; };
const cr = (a,b) => { const x=lum(a), y=lum(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); };
(async () => { const b = await chromium.launch(); const seed = fs.readFileSync(__dirname + '/sample.json', 'utf8');
 for (const [rm, th] of [['no-preference','light'],['no-preference','dark'],['reduce','light']]) {
  const ctx = await b.newContext({ viewport:{width:1280,height:860}, reducedMotion: rm }); const p = await ctx.newPage(); const errs=[]; p.on('pageerror', e=>errs.push(e.message));
  await p.addInitScript(([k, v, th]) => { if(!sessionStorage.s){localStorage.setItem(k, v); localStorage.setItem('gyomu-note.theme', th); sessionStorage.s=1;} }, ['gyomu-note.v1', seed, th]);
  await p.goto('file://' + ROOT + '/index.html#today'); await p.waitForTimeout(1200);
  const T = rm + ' ' + th + ' ';
  await p.evaluate(() => location.hash = 'projects'); await p.waitForTimeout(60);
  const c1 = await p.evaluate(() => document.querySelector('#v-projects').className);
  ok(rm === 'reduce' ? !/gn-slide/.test(c1) : /gn-slide-r/.test(c1), T + 'slide right going forward ' + c1);
  await p.waitForTimeout(600);
  await p.evaluate(() => location.hash = 'tasks'); await p.waitForTimeout(60);
  const c2 = await p.evaluate(() => document.querySelector('#v-tasks').className);
  ok(rm === 'reduce' ? !/gn-slide/.test(c2) : /gn-slide-l/.test(c2), T + 'slide left going back ' + c2);
  await p.waitForTimeout(700);
  // contrast of colored text/buttons
  const pairs = await p.evaluate(() => { const g = (sel, bgSel) => { const e = document.querySelector(sel); if (!e) return null; const cs = getComputedStyle(e); let bg = cs.backgroundColor; let x = e; while ((bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') && x.parentElement) { x = x.parentElement; bg = getComputedStyle(x).backgroundColor; } return [sel, cs.color, bg]; };
     return [g('#viewActs .btn-main'), g('#v-tasks .pri[data-p="高"]'), g('#v-tasks .u014-meta .is-over')].filter(Boolean); });
  for (const [s, fg, bg] of pairs) { const r = cr(fg, bg); ok(r >= 4.5, T + 'contrast ' + s + ' ' + r.toFixed(2)); }
  // press scale
  if (rm !== 'reduce') { const btn = await p.$('#viewActs .btn-main'); const bb = await btn.boundingBox(); await p.mouse.move(bb.x+bb.width/2, bb.y+bb.height/2); await p.mouse.down(); await p.waitForTimeout(150);
    const tf = await btn.evaluate(e => getComputedStyle(e).transform); await p.mouse.up(); ok(tf !== 'none', T + 'button sinks when pressed ' + tf); await p.keyboard.press('Escape'); }
  ok(errs.length === 0, T + 'no errors ' + errs.join('|'));
  await ctx.close(); }
 console.log(log.join('\n')); await b.close(); })();
