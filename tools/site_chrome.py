#!/usr/bin/env python3
"""joyjoy.gg SITE CHROME (v1.80.0): ONE header + y8-style left menu for every site page.

  python3 tools/site_chrome.py      → rewrites the block between <!--JJ-CHROME--> and <!--/JJ-CHROME--> in
                                      index.html, about/, privacy/, account/ (make_game_pages.py uses chrome() too)

Add a new game to GAMES_MENU (and its categories) here, then run this AND tools/make_game_pages.py.
The CSS is /site.css, the behaviour /site.js — both linked by head_links()."""
import re, os

GAMES_MENU = [  # (slug, icon, name, new? — True = NEW pill, 'TEST' = TEST pill)
    ('cherry-chase', '🍒', 'Cherry Chase', 'TEST'),
    ('moon-ladder-race', '🌙', 'Moon Ladder Race', 'TEST'),
    ('hide-in-the-painting', '🙈', 'Hide in the Painting', 'TEST'),
    ('needle-drop', '🪡', 'Needle Drop', 'TEST'),
    ('fallscar', '🏹', 'Fallscar', 'TEST'),
    ('stunt-bike', '🏍️', 'Stunt Bike', True),
    ('dragon-blaze', '🐉', 'Dragon Blaze', False),
    ('sea-battle', '🚢', 'Sea Battle', False),
    ('four-in-a-row', '🔴', 'Four in a Row', False),
    ('rps-rivals', '✊', 'RPS Rivals', False),
]
CATS = [  # (hash, icon, name, games) — the catalog filters its grid by #hash
    ('racing', '🏍️', 'Racing', ['stunt-bike']),
    ('action', '🔥', 'Action', ['cherry-chase', 'needle-drop', 'fallscar', 'dragon-blaze', 'stunt-bike']),
    ('board', '🎲', 'Board games', ['four-in-a-row', 'sea-battle']),
    ('puzzle', '🧩', 'Puzzle & strategy', ['moon-ladder-race', 'hide-in-the-painting', 'four-in-a-row', 'sea-battle', 'rps-rivals']),
    ('online', '👥', 'Play online', ['moon-ladder-race', 'hide-in-the-painting', 'dragon-blaze', 'sea-battle', 'four-in-a-row', 'rps-rivals']),
]

VER = '3'


def head_links():
    return (f'<link rel="stylesheet" href="/site.css?v={VER}"><script src="/site.js?v={VER}"></script>'
            '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap">')


def chrome():
    a = lambda href, icon, text, extra='': f'<a href="{href}" title="{text}"><i aria-hidden="true">{icon}</i><span>{text}</span>{extra}</a>'
    side = [a('/', '🏠', 'Home'), a('/#games', '🎮', 'All games'), '<div class="jjH">Categories</div>']
    side += [a(f'/#{h}', i, n) for h, i, n, _ in CATS]
    side.append('<div class="jjH">Games</div>')
    side += [a(f'/{s}/', i, n, (f'<b class="jjNew">{new if isinstance(new, str) else "NEW"}</b>' if new else '')) for s, i, n, new in GAMES_MENU]
    side.append('<div class="jjH">joyjoy.gg</div>')
    side += [a('/account/', '👤', 'My account'), a('/about/', 'ℹ️', 'About us'), a('/privacy/', '🔒', 'Privacy')]
    return ('<!--JJ-CHROME-->\n'
            '<header class="jjHdr"><div class="jjBar">'
            '<button class="jjBurger" id="jjBurger" type="button" aria-label="Menu" aria-controls="jjSide" aria-expanded="false"><span></span><span></span><span></span></button>'
            '<a class="jjLogo jjKeep" href="/" aria-label="joyjoy.gg home"><b>JOYJOY<i>.gg</i></b>'
            '<small>ENJOY GOOD GAMES</small></a>'
            '<nav class="jjNav" aria-label="Main"><a href="/">Games</a><a href="/about/">About</a></nav>'
            '<span class="jjTheme" data-theme-slot></span><span class="jjSp"></span>'
            '<span class="jjMe" id="jjMe"><a class="jjLogin" href="/account/">LOG IN</a></span>'
            '</div></header>\n'
            '<aside class="jjSide" id="jjSide" aria-label="Site menu"><nav>' + ''.join(side) + '</nav></aside><div class="jjShade" id="jjShade"></div>\n'
            '<!--/JJ-CHROME-->')


PAGES = ['index.html', 'about/index.html', 'privacy/index.html', 'account/index.html']


def apply(path):
    s = open(path, encoding='utf-8').read()
    if '<!--JJ-CHROME-->' in s:
        s = re.sub(r'<!--JJ-CHROME-->.*?<!--/JJ-CHROME-->', lambda m: chrome(), s, flags=re.S)
    else:  # first time: replace the old <header>…</header>
        s, n = re.subn(r'<header[^>]*>.*?</header>', lambda m: chrome(), s, count=1, flags=re.S)
        assert n == 1, path
    if '/site.css' not in s:
        s = s.replace('</head>', head_links() + '\n</head>', 1)
    else:
        s = re.sub(r'<link rel="stylesheet" href="/site\.css\?v=\w+"><script src="/site\.js\?v=\w+"></script>(<link rel="stylesheet" href="https://fonts\.googleapis\.com/css2\?family=Press\+Start\+2P&display=swap">)?', lambda m: head_links(), s)
    if '<!--JJ-CATS-->' in s:
        s = re.sub(r'<!--JJ-CATS-->.*?<!--/JJ-CATS-->', lambda m: cats_block(), s, flags=re.S)
    open(path, 'w', encoding='utf-8').write(s)


def cats_block():
    import json
    chips = ''.join(f'<a href="#{h}" data-cat="{h}">{i} {n}</a>' for h, i, n, _ in CATS)
    m = json.dumps({h: [n, g] for h, i, n, g in CATS})
    return ('<!--JJ-CATS--><nav class="cats" aria-label="Game types"><a href="#games" data-cat="">🎮 All games</a>' + chips + '</nav>'
            '<script>/* catalog category filter (made by tools/site_chrome.py): #racing etc. shows only those games */'
            '(function(){var C=' + m + ';function run(){var h=location.hash.slice(1),c=C[h],g=document.getElementById("games");if(!g)return;'
            'g.querySelectorAll(".grid>a").forEach(function(a){var s=a.getAttribute("href").replace(/\\//g,"");a.style.display=!c||c[1].indexOf(s)>=0?"":"none";});'
            'var t=document.getElementById("gamesTitle");if(t)t.textContent=c?c[0].toUpperCase()+" GAMES":"ALL GAMES";'
            'document.querySelectorAll(".cats a").forEach(function(a){a.classList.toggle("on",(a.dataset.cat||"")===(c?h:""));});'
            'if(c)g.scrollIntoView({block:"start"});}'
            'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",run);else run();window.addEventListener("hashchange",run);})();</script><!--/JJ-CATS-->')


if __name__ == '__main__':
    os.chdir(os.path.join(os.path.dirname(__file__), '..'))
    for p in PAGES:
        apply(p)
        print('✓', p)
