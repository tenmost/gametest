#!/usr/bin/env python3
"""Make the arena card pictures: rps-rivals/assets/arenas/thumbs/<map>.jpg

The game shows these ready-made pictures on every arena card (ARENAS page, pre-battle, offline list).
They are rendered by the game itself (Scene3D.previewArena with every Meshy prop loaded), so they look
exactly like the arena. Run it again after changing an arena, then bump THUMB_V in rps-rivals/index.html
(next to ARENA_THUMBS) so browsers fetch the new pictures. A NEW arena: add its key to ARENA_THUMBS and run this.

  python3 tools/make_arena_thumbs.py                    # all arenas in ARENA_THUMBS
  python3 tools/make_arena_thumbs.py temple ice         # only some
  python3 tools/make_arena_thumbs.py --three /path/to/three.js   # a local three.js checkout (build/ + examples/jsm/) if the CDN is blocked

Needs playwright + Chrome/Chromium. The server (Supabase) is blocked — not needed.
"""
import asyncio, base64, os, re, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'rps-rivals', 'assets', 'arenas', 'thumbs')
PORT = 8799


def chrome():
    for c in ('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'):
        if os.path.exists(c):
            return c
    return None


async def main():
    from playwright.async_api import async_playwright
    args = sys.argv[1:]
    three = None
    if '--three' in args:
        i = args.index('--three'); three = args[i + 1]; del args[i:i + 2]
    html = open(os.path.join(ROOT, 'rps-rivals', 'index.html'), encoding='utf-8').read()
    m = re.search(r'ARENA_THUMBS=window\.SD_ARENA_THUMBS=\{([^}]*)\}', html)
    keys = re.findall(r'(\w+):1', m.group(1)) if m else []
    if args:
        keys = [k for k in keys if k in args]
    os.makedirs(OUT, exist_ok=True)
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', ROOT],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    try:
        async with async_playwright() as p:
            kw = {'args': ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']}
            if chrome():
                kw['executable_path'] = chrome()
            b = await p.chromium.launch(**kw)
            pg = await b.new_page(viewport={'width': 1600, 'height': 900})
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)[:200]))

            async def route(r):
                u = r.request.url
                if three and 'cdn.jsdelivr.net/npm/three@' in u:
                    rel = re.sub(r'^.*?three@[^/]+/', '', u).split('?')[0]
                    f = os.path.join(three, rel)
                    if os.path.exists(f):
                        return await r.fulfill(path=f, headers={'content-type': 'application/javascript', 'access-control-allow-origin': '*'})
                if 'supabase' in u:
                    return await r.abort()
                return await r.continue_()
            await pg.route('**/*', route)
            # ?q=2 = HIGH quality: the full (desktop) arena models
            await pg.goto(f'http://localhost:{PORT}/rps-rivals/?q=2&fill=0&xmas=0', wait_until='domcontentloaded')
            await pg.wait_for_function('window.Scene3D&&window.Scene3D.ready&&window.Scene3D.arenaPropsReady', timeout=120000)
            for k in keys:
                await pg.evaluate('k=>Scene3D.arenaPropsReady(k)', k)
                await pg.wait_for_timeout(2500)  # textures / glow maps finish uploading
                url = None
                for _ in range(40):  # the painted backdrop may still be loading
                    url = await pg.evaluate("k=>Scene3D.previewArena(k,{live:true,fresh:true,fight:true,w:768,h:432,q:.88})", k)
                    if url:
                        break
                    await pg.wait_for_timeout(500)
                if not url:
                    print('✗', k, 'could not render'); continue
                with open(os.path.join(OUT, k + '.jpg'), 'wb') as f:
                    f.write(base64.b64decode(url.split(',', 1)[1]))
                print('✓', k)
            if errs:
                print('page errors:', *errs, sep='\n  ')
            await b.close()
    finally:
        srv.kill()

asyncio.run(main())
