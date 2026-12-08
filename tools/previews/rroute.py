import sys,os; sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','thumbs'))
import serve, os, mimetypes
ROOT=serve.ROOT
PATCH={'needle-drop/game.html':[(b'window.__needle = { G,',b'window.__needle = { pivotX, pivotVX, get PY(){return PY}, get L(){return L}, NL, G_ACC, get GY(){return GY}, G,')]}
async def route(r):
  u=r.request.url
  if not u.startswith('http://jj.local/'): return await r.abort()
  p=u.split('http://jj.local',1)[1].split('?')[0].split('#')[0]
  f=os.path.join(ROOT,p.lstrip('/'))
  if os.path.isdir(f): f=os.path.join(f,'index.html')
  for k,v in PATCH.items():
    if f.endswith(k):
      body=open(f,'rb').read()
      for a,b in v:
        assert a in body,(k,a); body=body.replace(a,b,1)
      return await r.fulfill(status=200,body=body,content_type='text/html')
  return await serve.route(r)
