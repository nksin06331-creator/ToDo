"""<style> の中の決め打ちの色を、テーマで切り替わる変数に置き換える（何度実行しても同じ結果）。"""
import re, sys
MAP = {
  '#111111':'--k0', '#000':'--k0',
  '#333333':'--k1', '#4A4A4A':'--k2', '#6E6E6E':'--k3', '#8A8A8A':'--k4',
  '#C8C8C8':'--k5', '#D4D4D4':'--k6', '#DDDDDD':'--k7', '#E0E0E0':'--k8',
  '#EBEBEB':'--k9', '#F4F4F4':'--k10', '#FAFAFA':'--k11', '#FFFFFF':'--kw', '#fff':'--kw',
  'rgba(255,255,255,.7)':'--kw70',
}
PAL = ':root{--k0:#111111;--k1:#333333;--k2:#4A4A4A;--k3:#6E6E6E;--k4:#8A8A8A;--k5:#C8C8C8;--k6:#D4D4D4;--k7:#DDDDDD;--k8:#E0E0E0;--k9:#EBEBEB;--k10:#F4F4F4;--k11:#FAFAFA;--kw:#FFFFFF;--kw70:rgba(255,255,255,.7)}'
pat = re.compile(r'(rgba\(255,255,255,\.7\)|#[0-9A-Fa-f]{6}(?![0-9A-Fa-f])|#fff(?![0-9A-Fa-f])|#000(?![0-9A-Fa-f]))')
def conv(css):
    def f(m):
        v = m.group(1); key = v if v in MAP else v.upper()
        if key in MAP: return 'var(%s)' % MAP[key]
        return v
    return pat.sub(f, css)
for p in sys.argv[1:]:
    s = open(p, encoding='utf-8').read()
    def blk(m):
        body = m.group(1)
        if body.lstrip().startswith('/* THEME-PALETTE */'): return m.group(0)
        return '<style>' + conv(body) + '</style>'
    s2 = re.sub(r'<style>(.*?)</style>', blk, s, flags=re.S)
    open(p, 'w', encoding='utf-8').write(s2)
    print(p, sum(1 for _ in pat.finditer(re.sub(r'<style>/\* THEME-PALETTE.*?</style>','',''.join(re.findall(r'<style>.*?</style>', s2, re.S)), flags=re.S))), 'left')
