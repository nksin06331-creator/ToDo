#!/usr/bin/env python3
"""動的版（v2/index.html）を作る。

index.html（元の版）をもとに、v2/src/layer.html（操作の層）と v2/src/motion.html（見て分かる動き）を </body> の直前に差し込み、
ファイルの場所を v2/ から見た場所に直す。元の版を直したら、このスクリプトを実行し直す。

    python3 tools/build_v2.py
"""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
layer = open(os.path.join(ROOT, 'v2', 'src', 'layer.html'), encoding='utf-8').read()
motion = open(os.path.join(ROOT, 'v2', 'src', 'motion.html'), encoding='utf-8').read()

REPLACE = [
    ('<title>業務ノート</title>', '<title>業務ノート（動的版）</title>'),
    ('href="icons/', 'href="../icons/'),
    ("navigator.serviceWorker.register('sw.js')", "navigator.serviceWorker.register('../sw.js')"),
    ('<h2>動的版（試験中）</h2></div>\n        <p>スワイプ・右クリック・キー操作・まとめて操作を足した版です。データは同じものを使います。</p>\n        <div class="btns"><a class="btn" href="v2/">動的版を開く</a></div>',
     '<h2>元の版</h2></div>\n        <p>いま開いているのは動的版です。元の版も同じデータで使えます。</p>\n        <div class="btns"><a class="btn" href="../">元の版を開く</a></div>'),
    ("dataset.title + '｜業務ノート';", "dataset.title + '｜業務ノート（動的版）';"),
    ('</body>', layer + '\n' + motion + '\n</body>'),
]
out = src
for a, b in REPLACE:
    if a not in out:
        raise SystemExit('見つかりません: ' + a)
    out = out.replace(a, b)
out = out.replace('<!DOCTYPE html>', '<!DOCTYPE html>\n<!-- このファイルは tools/build_v2.py で作っています。直接は直さず、index.html か v2/src/ の中を直してください。 -->', 1)
open(os.path.join(ROOT, 'v2', 'index.html'), 'w', encoding='utf-8').write(out)
print('v2/index.html を作りました（%d 文字）' % len(out))
