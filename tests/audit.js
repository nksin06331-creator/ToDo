(() => {
  const vw = innerWidth, out = {};
  out.horizontalOverflow = document.documentElement.scrollWidth > vw + 1;
  const cs = e => getComputedStyle(e);
  const visible = e => { const r = e.getBoundingClientRect(), s = cs(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && +s.opacity !== 0; };
  const ownText = e => [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
  const els = [...document.querySelectorAll('body *')].filter(visible);
  const textEls = els.filter(e => ownText(e));
  const tally = (arr, f) => { const m = {}; arr.forEach(e => { const k = f(e); if (k != null) m[k] = (m[k] || 0) + 1; }); return m; };
  out.fontFamilies = tally(textEls, e => cs(e).fontFamily);
  out.fontsLoaded = [...document.fonts].map(f => `${f.family} ${f.weight}: ${f.status}`).filter((v,i,a)=>a.indexOf(v)===i).slice(0,6);
  out.fontSizes = tally(textEls, e => cs(e).fontSize);
  out.fontWeights = tally(textEls, e => cs(e).fontWeight);
  out.radii = tally(els, e => { const r = cs(e).borderRadius; return r === '0px' ? null : r; });
  out.shadows = tally(els, e => { const s = cs(e).boxShadow; return s === 'none' ? null : s; });
  const spacing = {};
  els.forEach(e => { const s = cs(e); ['paddingTop','paddingRight','paddingBottom','paddingLeft','marginTop','marginBottom','rowGap','columnGap'].forEach(p => { const v = parseFloat(s[p]); if (v > 0) spacing[v] = (spacing[v] || 0) + 1; }); });
  out.spacingOffGrid = Object.keys(spacing).filter(v => v % 4 !== 0);
  const interactive = els.filter(e => e.matches('a,button,summary,input,select,textarea,[role="button"],[tabindex]:not([tabindex="-1"])'));
  out.smallTapTargets = interactive.filter(e => { const r = e.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).map(e => { const r = e.getBoundingClientRect(); return `${e.tagName.toLowerCase()} ${Math.round(r.width)}x${Math.round(r.height)} "${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 15)}"`; }).slice(0, 20);
  out.clippedText = textEls.filter(e => e.scrollWidth > e.clientWidth + 1 && cs(e).overflowX !== 'visible').map(e => ownText(e).slice(0, 20)).slice(0, 10);
  const css = [...document.styleSheets].map(ss => { try { return [...ss.cssRules].map(r => r.cssText).join(''); } catch (_) { return ''; } }).join('');
  out.hasReducedMotionCSS = css.includes('prefers-reduced-motion');
  out.hasFocusVisibleCSS = css.includes('focus-visible');
  out.tells = {
    uppercaseText: textEls.filter(e => cs(e).textTransform === 'uppercase').length,
    monospaceText: textEls.filter(e => /mono|courier|consolas|menlo/i.test(cs(e).fontFamily)).length,
    arrowInControls: interactive.filter(e => /→|›|»/.test(e.textContent)).length,
    middleDotMeta: textEls.filter(e => /\s·\s/.test(ownText(e))).length,
    emojiText: textEls.filter(e => /\p{Extended_Pictographic}/u.test(ownText(e))).length,
    distinctShadows: Object.keys(out.shadows).length
  };
  return JSON.stringify(out, null, 1);
})();
