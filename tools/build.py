#!/usr/bin/env python3
"""業務ノートを組み立てる。

src/base.html（画面とデータ）に、src/layer.html（操作の層）と src/motion.html（見て分かる動き）・src/soft.html（色と形と押したときの動き）・src/weather.html（天気の背景）・src/intake.html（依頼票から案件を取り込む）・src/aimind.html（AIメモの頭の中と会話の形）・src/link.html（案件へのつなぎ・打ち間違い・片付けの手伝い）・src/ask.html（AIへのお願い）を </body> の直前に差し込み、
2 つの場所に同じプログラムを書き出す。
  ・index.html     … いつもの URL（/ToDo/）
  ・v2/index.html  … 前の「動的版」の URL（/ToDo/v2/）。ホーム画面のアイコンがこちらを開くため、同じ中身を置く
src/ の中を直したら、このスクリプトを実行し直す。

    python3 tools/build.py
"""
import hashlib, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rd = lambda *p: open(os.path.join(ROOT, *p), encoding='utf-8').read()
base, layer, motion, soft, weather, intake, aimind = rd('src', 'base.html'), rd('src', 'layer.html'), rd('src', 'motion.html'), rd('src', 'soft.html'), rd('src', 'weather.html'), rd('src', 'intake.html'), rd('src', 'aimind.html') + '\n' + rd('src', 'link.html') + '\n' + rd('src', 'ask.html') + '\n' + rd('src', 'shift.html') + '\n' + rd('src', 'work.html') + '\n' + rd('src', 'shortcut.html')
NOTE = '<!DOCTYPE html>\n<!-- このファイルは tools/build.py で作っています。直接は直さず、src/ の中を直してください。 -->'
if '</body>' not in base:
    raise SystemExit('</body> が見つかりません')
app = base.replace('</body>', layer + '\n' + motion + '\n' + soft + '\n' + weather + '\n' + intake + '\n' + aimind + '\n</body>').replace('<!DOCTYPE html>', NOTE, 1)
# 版の印：中身が変わると変わる。開いたままの画面が、新しい版に気づくのに使う
build = hashlib.sha1(app.encode('utf-8')).hexdigest()[:12]
app = app.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="gn-build" content="' + build + '">', 1)
if build not in app:
    raise SystemExit('<meta charset="utf-8"> が見つかりません')
open(os.path.join(ROOT, 'index.html'), 'w', encoding='utf-8').write(app)

V2 = [('href="icons/', 'href="../icons/'), ("navigator.serviceWorker.register('sw.js')", "navigator.serviceWorker.register('../sw.js')")]
v2 = app
for a, b in V2:
    if a not in v2:
        raise SystemExit('見つかりません: ' + a)
    v2 = v2.replace(a, b)
open(os.path.join(ROOT, 'v2', 'index.html'), 'w', encoding='utf-8').write(v2)
print('index.html と v2/index.html を作りました（%d 文字）' % len(app))
