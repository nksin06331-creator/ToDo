# -*- coding: utf-8 -*-
"""
業務ノートの手伝い役（ショートカット集用）

業務ノート（ブラウザ）から頼まれて、自分の PC で次のことをする小さなプログラムです。
  ・登録した Python のプログラムや、ほかのプログラム・ファイルを開く
  ・登録したフォルダーをエクスプローラーで開く

安全のための決まり
  ・受け付けるのは、この PC の中からの頼みだけ（127.0.0.1）。外のネットからは届かない
  ・動かすのは、設定ファイル shortcuts.json に書いたものだけ。業務ノートからは「何番を動かして」としか頼めない
  ・合言葉（shortcuts.json の "key"）が合わない頼みは断る
  ・決めたサイト（"origins"）以外のページからの頼みは断る
  ・業務ノートの画面から追加・削除したときも、書き込むのはこの shortcuts.json だけ

使い方は README の「ショートカット集」を見てください。Python の標準の部品だけで動きます（追加のインストールは不要）。
"""
import json
import os
import secrets
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

VERSION = 3  # 2：画面から追加・削除　3：PC を起動したときに自動で動かす
HERE = os.path.dirname(os.path.abspath(__file__))
CONF = os.environ.get('GYOMU_HELPER_CONF') or os.path.join(HERE, 'shortcuts.json')
LOG = os.path.join(os.path.dirname(CONF), 'gyomu_helper.log')

SAMPLE = {
    "key": "",
    "port": 8765,
    "origins": ["https://nksin06331-creator.github.io"],
    "python": "",
    "shortcuts": [
        {"id": "docs", "name": "ドキュメント", "kind": "folder", "path": "~/Documents", "group": "フォルダー"},
        {"id": "hello", "name": "見本：Python のプログラム", "kind": "python", "path": "C:/work/tools/hello.py", "args": [], "cwd": "", "group": "自作プログラム", "memo": "path を自分のプログラムの場所に書き換えて使う"}
    ]
}


def log(msg):
    try:
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(time.strftime('%Y-%m-%d %H:%M:%S') + ' ' + msg + '\n')
    except OSError:
        pass


def load():
    """設定を読む。無ければ見本を作り、合言葉を新しく作って書き込む"""
    if not os.path.exists(CONF):
        c = json.loads(json.dumps(SAMPLE))
        c['key'] = secrets.token_hex(12)
        with open(CONF, 'w', encoding='utf-8') as f:
            json.dump(c, f, ensure_ascii=False, indent=2)
        return c
    with open(CONF, encoding='utf-8') as f:
        c = json.load(f)
    if not c.get('key'):
        c['key'] = secrets.token_hex(12)
        with open(CONF, 'w', encoding='utf-8') as f:
            json.dump(c, f, ensure_ascii=False, indent=2)
    return c


def save(c):
    """設定を書き戻す（途中で止まっても壊れないよう、別のファイルに書いてから置き換える）"""
    tmp = CONF + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(c, f, ensure_ascii=False, indent=2)
    os.replace(tmp, CONF)


KINDS = ('python', 'folder', 'file', 'program')


def startup_dir():
    """Windows の「スタートアップ」フォルダー（ここに置いたものは、PC にサインインしたときに動く）"""
    d = os.environ.get('GYOMU_HELPER_STARTUP')  # テスト用
    if d:
        return d
    if sys.platform.startswith('win') and os.environ.get('APPDATA'):
        return os.path.join(os.environ['APPDATA'], 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')
    return None


def startup_file():
    d = startup_dir()
    return os.path.join(d, 'gyomu_helper_start.pyw') if d else None


def autostart_on():
    f = startup_file()
    return bool(f and os.path.exists(f))


def set_autostart(on):
    f = startup_file()
    if not f:
        raise OSError('この PC では自動で動かす設定ができません（Windows だけ）')
    if on:
        me = os.path.abspath(__file__)
        with open(f, 'w', encoding='utf-8') as w:
            w.write('# 業務ノートの手伝い役を、PC を起動したときに動かす（業務ノートの「ショートカット集」で作りました。消すと自動では動かなくなります）\n'
                    'import runpy\nrunpy.run_path(%r, run_name="__main__")\n' % me)
    elif os.path.exists(f):
        os.remove(f)


def clean(req, old=None):
    """業務ノートから届いた中身を確かめて、登録する形にする"""
    name = str(req.get('name') or '').strip()[:60]
    path = str(req.get('path') or '').strip().strip('"')[:400]
    kind = str(req.get('kind') or '')
    if not name:
        raise ValueError('名前を入れてください')
    if not path:
        raise ValueError('場所を入れてください')
    if kind not in KINDS:
        raise ValueError('種類が正しくありません')
    sc = dict(old or {})
    sc.update({'name': name, 'kind': kind, 'path': path,
               'group': str(req.get('group') or '').strip()[:40], 'memo': str(req.get('memo') or '').strip()[:120]})
    args = req.get('args') or []
    if isinstance(args, str):
        args = [a for a in args.split(' ') if a]
    sc['args'] = [str(a)[:200] for a in args][:20]
    sc['hidden'] = bool(req.get('hidden'))
    return sc


def expand(p):
    return os.path.normpath(os.path.expandvars(os.path.expanduser(p))) if p else p


def open_path(p):
    """フォルダーやファイルを、PC の決まったアプリで開く"""
    if sys.platform.startswith('win'):
        os.startfile(p)  # noqa: エクスプローラー・関連付けられたアプリで開く
    elif sys.platform == 'darwin':
        subprocess.Popen(['open', p])
    else:
        subprocess.Popen(['xdg-open', p], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def run(sc, c):
    kind = sc.get('kind', 'file')
    path = expand(sc.get('path', ''))
    if kind == 'builtin':
        if sc.get('id') == '_config':
            open_path(CONF)
            return '設定ファイルを開きました'
        raise ValueError('知らない組み込みのショートカットです')
    if not path or not os.path.exists(path):
        raise FileNotFoundError('見つかりません：' + (path or '（path が空）'))
    if kind == 'folder':
        if not os.path.isdir(path):
            raise NotADirectoryError('フォルダーではありません：' + path)
        open_path(path)
        return 'フォルダーを開きました'
    if kind == 'python':
        py = expand(c.get('python') or '') or sys.executable
        if py.lower().endswith('pythonw.exe') and not sc.get('hidden'):
            alt = py[:-len('pythonw.exe')] + 'python.exe'
            if os.path.exists(alt):
                py = alt  # 画面に結果を出すプログラムのために、黒い窓ありで動かす
        args = [py, path] + [str(a) for a in sc.get('args', [])]
        cwd = expand(sc.get('cwd') or '') or os.path.dirname(path)
        flags = 0
        if sys.platform.startswith('win'):
            flags = subprocess.CREATE_NO_WINDOW if sc.get('hidden') else subprocess.CREATE_NEW_CONSOLE
        p = subprocess.Popen(args, cwd=cwd, creationflags=flags) if flags else subprocess.Popen(args, cwd=cwd)
        return 'プログラムを動かしました（番号 %d）' % p.pid
    # program / file：そのファイルを開く（.exe・.bat・.xlsx など）
    if sc.get('args'):
        p = subprocess.Popen([path] + [str(a) for a in sc['args']], cwd=os.path.dirname(path))
        return '開きました（番号 %d）' % p.pid
    open_path(path)
    return '開きました'


class H(BaseHTTPRequestHandler):
    server_version = 'GyomuHelper/%d' % VERSION

    def log_message(self, *a):
        pass

    def _origin_ok(self, c):
        o = self.headers.get('Origin')
        if o is None:
            return None
        return o if o in c.get('origins', []) else False

    def _send(self, code, obj, c=None):
        body = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        o = self._origin_ok(c or {})
        if o:
            self.send_header('Access-Control-Allow-Origin', o)
            self.send_header('Vary', 'Origin')
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        c = load()
        o = self._origin_ok(c)
        self.send_response(204 if o else 403)
        if o:
            self.send_header('Access-Control-Allow-Origin', o)
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-GN-Key')
            self.send_header('Access-Control-Allow-Private-Network', 'true')
            self.send_header('Access-Control-Max-Age', '600')
            self.send_header('Vary', 'Origin')
        self.end_headers()

    def _check(self):
        try:
            c = load()
        except Exception as e:  # 設定ファイルの書き間違い
            self._send(500, {'ok': False, 'error': 'config', 'msg': '設定ファイルを読めません：%s' % e})
            return None
        if self._origin_ok(c) is False:
            self._send(403, {'ok': False, 'error': 'origin', 'msg': 'このページからの頼みは受け付けません'}, c)
            return None
        if self.headers.get('X-GN-Key', '') != c.get('key'):
            self._send(401, {'ok': False, 'error': 'key', 'msg': '合言葉が違います'}, c)
            return None
        return c

    def do_GET(self):
        if self.path.split('?')[0] == '/ping':
            c = load()
            if self._origin_ok(c) is False:
                return self._send(403, {'ok': False, 'error': 'origin'}, c)
            return self._send(200, {'ok': True, 'app': 'gyomu-helper', 'version': VERSION}, c)
        if self.path.split('?')[0] != '/list':
            return self._send(404, {'ok': False, 'error': 'not found'})
        c = self._check()
        if not c:
            return
        out = []
        for sc in c.get('shortcuts', []):
            path = expand(sc.get('path', ''))
            out.append({'id': str(sc.get('id', '')), 'name': sc.get('name') or sc.get('id'), 'kind': sc.get('kind', 'file'), 'group': sc.get('group', ''),
                        'memo': sc.get('memo', ''), 'path': path, 'raw': sc.get('path', ''), 'args': sc.get('args', []), 'hidden': bool(sc.get('hidden')),
                        'exists': bool(path) and os.path.exists(path)})
        out.append({'id': '_config', 'name': '設定ファイル（shortcuts.json）を開く', 'kind': 'builtin', 'group': '手伝い役', 'memo': '書き換えたら、業務ノートで「読み直す」を押す', 'path': CONF, 'exists': True})
        self._send(200, {'ok': True, 'version': VERSION, 'shortcuts': out, 'autostart': autostart_on(), 'can_autostart': bool(startup_dir())}, c)

    def do_POST(self):
        route = self.path.split('?')[0]
        if route not in ('/run', '/add', '/delete', '/autostart'):
            return self._send(404, {'ok': False, 'error': 'not found'})
        c = self._check()
        if not c:
            return
        try:
            n = int(self.headers.get('Content-Length') or 0)
            req = json.loads(self.rfile.read(min(n, 8192)).decode('utf-8') or '{}')
        except Exception:
            return self._send(400, {'ok': False, 'error': 'bad request'}, c)
        if route == '/add':
            return self._add(c, req)
        if route == '/delete':
            return self._delete(c, req)
        if route == '/autostart':
            try:
                set_autostart(bool(req.get('on')))
            except OSError as e:
                return self._send(200, {'ok': False, 'error': 'autostart', 'msg': str(e)}, c)
            log('autostart %s' % bool(req.get('on')))
            return self._send(200, {'ok': True, 'autostart': autostart_on(), 'msg': '自動で動かします' if req.get('on') else '自動では動かしません'}, c)
        sid = str(req.get('id', ''))
        sc = {'id': '_config', 'kind': 'builtin'} if sid == '_config' else next((s for s in c.get('shortcuts', []) if str(s.get('id')) == sid), None)
        if not sc:
            return self._send(404, {'ok': False, 'error': 'unknown', 'msg': '登録されていないショートカットです'}, c)
        try:
            msg = run(sc, c)
            log('run %s ok' % sid)
            self._send(200, {'ok': True, 'msg': msg}, c)
        except Exception as e:
            log('run %s error %s' % (sid, e))
            self._send(200, {'ok': False, 'error': 'run', 'msg': str(e)}, c)


    def _add(self, c, req):
        """追加（id があれば書き換え）"""
        lst = c.setdefault('shortcuts', [])
        sid = str(req.get('id') or '')
        old = next((s for s in lst if str(s.get('id')) == sid), None) if sid else None
        try:
            sc = clean(req, old)
        except ValueError as e:
            return self._send(200, {'ok': False, 'error': 'input', 'msg': str(e)}, c)
        if old:
            old.clear()
            old.update(sc)
            old['id'] = sid
        else:
            used = {str(s.get('id')) for s in lst}
            sid = 's' + time.strftime('%y%m%d%H%M%S')
            while sid in used:
                sid += 'x'
            sc['id'] = sid
            lst.append(sc)
        save(c)
        log('add %s' % sid)
        path = expand(sc['path'])
        self._send(200, {'ok': True, 'id': sid, 'exists': os.path.exists(path),
                         'msg': '登録しました' + ('' if os.path.exists(path) else '（この場所は今は見つかりません）')}, c)

    def _delete(self, c, req):
        sid = str(req.get('id') or '')
        lst = c.get('shortcuts', [])
        keep = [s for s in lst if str(s.get('id')) != sid]
        if len(keep) == len(lst):
            return self._send(404, {'ok': False, 'error': 'unknown', 'msg': '登録されていないショートカットです'}, c)
        c['shortcuts'] = keep
        save(c)
        log('delete %s' % sid)
        self._send(200, {'ok': True, 'msg': '削除しました'}, c)


def main():
    c = load()
    port = int(os.environ.get('GYOMU_HELPER_PORT') or c.get('port') or 8765)
    try:
        srv = ThreadingHTTPServer(('127.0.0.1', port), H)
    except OSError as e:
        log('start failed %s' % e)  # もう動いている（2 つ目は起動しない）
        return
    log('start port %d' % port)
    srv.serve_forever()


if __name__ == '__main__':
    main()
