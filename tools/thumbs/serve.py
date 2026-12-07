import os,mimetypes
ROOT='/home/claude/gametest'
async def route(r):
    u=r.request.url
    if not u.startswith('http://jj.local/'): return await r.abort()
    p=u.split('http://jj.local',1)[1].split('?')[0].split('#')[0]
    f=os.path.join(ROOT,p.lstrip('/'))
    if os.path.isdir(f): f=os.path.join(f,'index.html')
    if not os.path.exists(f): return await r.fulfill(status=404,body='')
    body=open(f,'rb').read()
    if f.endswith('dragon-blaze/game.html'): body=body.replace(b'window.__blaze = { ',b'window.__blaze = { drawTile, drawDragon, drawStream, drawLava, drawItem, ',1)
    if f.endswith('stunt-bike/game.html'): body=body.replace(b'window.__bike = { SB,',b'window.__bike = { drawBike, SB,',1)
    if f.endswith('sea-battle/game.html'): body=body.replace(b'"use strict";',b'"use strict";window.__cs=charSVG;',1)
    if f.endswith('four-in-a-row/game.html'): body=body.replace(b'"use strict";',b'"use strict";window.__cs=charSVG;',1)
    await r.fulfill(status=200,body=body,content_type=mimetypes.guess_type(f)[0] or 'text/html')
