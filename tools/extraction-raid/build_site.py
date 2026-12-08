#!/usr/bin/env python3
"""Build the joyjoy.gg copy: <repo>/extraction-raid/game.html + game.js (FRAME MODE + guarded analytics like the other games)."""
import re, subprocess, sys, os
# Run from tools/extraction-raid:  python3 build_site.py [REPO] [VERSION]   (REPO defaults to the repo this folder is in)
os.chdir(os.path.dirname(os.path.abspath(__file__)))
REPO = sys.argv[1] if len(sys.argv) > 1 else os.path.abspath('../..')
VER = sys.argv[2] if len(sys.argv) > 2 else 'dev'
OUT = os.path.join(REPO, 'extraction-raid')
os.makedirs(OUT, exist_ok=True)
ESBUILD = os.environ.get('ESBUILD') or next((p for p in ['/opt/npm-tools/node_modules/.bin/esbuild', 'node_modules/.bin/esbuild'] if os.path.exists(p)), 'esbuild')
subprocess.run([ESBUILD, 'src/main.ts', '--bundle', '--minify', '--target=es2020',
                f'--outfile={OUT}/game.js', '--log-level=warning', f'--define:__EXT_V__="{VER}"'], check=True)
ref = open(os.path.join(REPO, 'stunt-bike/game.html')).read().split('\n')
frame = ref[1][len('<html lang="en">'):]            # FRAME MODE script + style
head = ref[3][len('<meta charset="UTF-8">'):]       # adsense meta, consent defaults, consent.js, guarded GTM/ads
assert 'FRAME MODE' in frame and 'GTM-WRR5P88G' in head
s = open('index.html').read()
s = s.replace('<html lang="en">', '<html lang="en">' + frame, 1)
s = s.replace('<meta charset="utf-8">', '<meta charset="utf-8">' + head + '\n<link rel="canonical" href="https://www.joyjoy.gg/extraction-raid/"><meta name="robots" content="noindex,follow">'
              '\n<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/svg+xml" href="/favicon.svg">', 1)
s = s.replace('<title>Extraction Raid</title>', '<title>Extraction Raid (test) — Play Online Free | joyjoy.gg</title>', 1)
s = s.replace('<script src="game.js"></script>', f'<script src="game.js?v={VER}"></script>', 1)
# Same PHONE SIDEWAYS = FULL SCREEN block as the other joyjoy.gg games (first tap on a sideways phone = full screen).
full = open(os.path.join(REPO, 'stunt-bike/game.html')).read()
blk = full[full.index('<!-- ================= PHONE SIDEWAYS = FULL SCREEN'):full.rindex('</body>')]
s = s.replace('</body>', blk + '</body>', 1)
open(os.path.join(OUT, 'game.html'), 'w').write(s)
print('built', OUT, VER)
