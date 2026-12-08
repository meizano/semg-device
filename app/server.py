#!/usr/bin/env python3
"""Local server for the XIAO sEMG test page (standard library only).

- Serves the app files from this folder (HTML, CSS, JS, lang/*.json, settings.json).
- Saves settings to settings.json through POST /api/settings. Only known keys are kept;
  invalid values fall back to the defaults.
- Listens on 127.0.0.1 only.

Usage:  python server.py [port]        (default 8765)
Open:   http://localhost:8765/
"""
import json
import os
import sys
import tempfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

APP_DIR = os.path.dirname(os.path.abspath(__file__))
SETTINGS_PATH = os.path.join(APP_DIR, 'settings.json')
MAX_BODY = 32 * 1024
LANGS = {'en', 'id', 'ms'}
VIEWS = {'amp', 'raw'}
HID_MAX = 12
MAX_GESTURES = 40

DEFAULT_GESTURES = [
    {'name': 'Telunjuk Atas', 'hid': 1}, {'name': 'Telunjuk Tengah', 'hid': 2}, {'name': 'Telunjuk Bawah', 'hid': 3},
    {'name': 'Middle Atas', 'hid': 4}, {'name': 'Middle Tengah', 'hid': 5}, {'name': 'Middle Bawah', 'hid': 6},
    {'name': 'Manis Atas', 'hid': 7}, {'name': 'Manis Tengah', 'hid': 8}, {'name': 'Manis Bawah', 'hid': 9},
    {'name': 'Kelingking Atas', 'hid': 10}, {'name': 'Kelingking Tengah', 'hid': 11}, {'name': 'Kelingking Bawah', 'hid': 12},
]
DEFAULTS = {
    'language': 'en',
    'defaultChannels': 'auto',
    'defaultView': 'amp',
    'defaultLabel': 'rest',
    'gestures': DEFAULT_GESTURES,
}
CH_MODES = {'auto', 'none', 'all'}


def clean_channels(v):
    if not isinstance(v, str):
        return None
    s = v.strip()
    if s == '' or s in CH_MODES:
        return s
    parts = s.split(',')
    if all(p.isdigit() and 1 <= int(p) <= 6 for p in parts):
        return ','.join(str(n) for n in sorted({int(p) for p in parts}))
    return None


def clean_gestures(v):
    if not isinstance(v, list):
        return None
    out, seen = [], set()
    for g in v[:MAX_GESTURES]:
        if not isinstance(g, dict):
            continue
        name = g.get('name')
        if not isinstance(name, str):
            continue
        name = name.strip()[:60]
        if not name or name.lower() in seen:
            continue
        seen.add(name.lower())
        hid = g.get('hid')
        if not (isinstance(hid, int) and not isinstance(hid, bool) and 1 <= hid <= HID_MAX):
            hid = None
        out.append({'name': name, 'hid': hid})
    # a key number belongs to one gesture only
    used = set()
    for g in out:
        if g['hid'] is not None:
            if g['hid'] in used:
                g['hid'] = None
            used.add(g['hid'])
    return out


def clean_settings(data):
    """Only known keys are kept; invalid values are replaced by the defaults."""
    out = {k: (list(v) if isinstance(v, list) else v) for k, v in DEFAULTS.items()}
    if not isinstance(data, dict):
        return out
    if data.get('language') in LANGS:
        out['language'] = data['language']
    ch = clean_channels(data.get('defaultChannels'))
    if ch is not None:
        out['defaultChannels'] = ch
    if data.get('defaultView') in VIEWS:
        out['defaultView'] = data['defaultView']
    label = data.get('defaultLabel')
    if isinstance(label, str) and label.strip():
        out['defaultLabel'] = label.strip()[:60]
    gestures = clean_gestures(data.get('gestures'))
    if gestures is not None:
        out['gestures'] = gestures
    return out


def write_atomic(path, obj):
    """Write to a temporary file, then replace, so settings.json is never half-written."""
    fd, tmp = tempfile.mkstemp(dir=APP_DIR, prefix='.settings-', suffix='.tmp')
    with os.fdopen(fd, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
        f.write('\n')
    os.replace(tmp, path)


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        '.js': 'application/javascript; charset=utf-8',
        '.mjs': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=APP_DIR, **kwargs)

    def end_headers(self):
        # The page is edited while it runs: never serve stale JS, CSS or language files
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_POST(self):
        if self.path.split('?', 1)[0] != '/api/settings':
            self.send_error(404)
            return
        origin = self.headers.get('Origin')
        if origin and not origin.startswith(('http://localhost:', 'http://127.0.0.1:')):
            self.send_error(403, 'origin not allowed')
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            length = -1
        if length <= 0:
            self.send_error(400, 'empty body')
            return
        if length > MAX_BODY:
            self.send_error(413, 'body too large')
            return
        try:
            data = json.loads(self.rfile.read(length).decode('utf-8'))
        except (ValueError, UnicodeDecodeError):
            self.send_error(400, 'invalid JSON')
            return
        settings = clean_settings(data)
        try:
            write_atomic(SETTINGS_PATH, settings)
        except OSError as e:
            self.send_error(500, f'cannot write settings.json: {e}')
            return
        body = json.dumps({'ok': True, 'settings': settings}).encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    httpd = ThreadingHTTPServer(('127.0.0.1', port), Handler)
    print(f'Serving on http://127.0.0.1:{port}/  (open http://localhost:{port}/)')
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == '__main__':
    main()
