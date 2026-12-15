#!/usr/bin/env python3
"""Stamp a fresh version onto every script and stylesheet URL in index.html.

Browsers cache GitHub Pages files for a while; a new version in the URL makes
them fetch the new code right after a deploy. Run before committing a change:
    python3 scripts/stamp.py
"""
import json
import pathlib
import re
import time

root = pathlib.Path(__file__).resolve().parent.parent
index = root / 'index.html'
version = time.strftime('%Y%m%d%H%M%S')
modules = sorted(p.name for p in (root / 'src').glob('*.js'))
imports = {f'./src/{m}': f'./src/{m}?v={version}' for m in modules}
importmap = '<script type="importmap">' + json.dumps({'imports': imports}, indent=6)[:-1] + '    }</script>'

html = index.read_text()
html = re.sub(r'<script type="importmap">.*?</script>', lambda _: importmap, html, flags=re.S)
if '<script type="importmap">' not in html:
    html = html.replace('    <link rel="stylesheet"', f'    {importmap}\n    <link rel="stylesheet"', 1)
html = re.sub(r'href="\./styles\.css(\?v=\d+)?"', f'href="./styles.css?v={version}"', html)
html = re.sub(r'src="\./src/app\.js(\?v=\d+)?"', f'src="./src/app.js?v={version}"', html)
index.write_text(html)
print('stamped', version)
