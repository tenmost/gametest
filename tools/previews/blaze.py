import asyncio,time
from rec import run
async def go(pg,t0):
  await pg.locator('text=4 dragon battle').first.click(); await pg.wait_for_timeout(600)
  
  m=time.time()-t0
  await pg.evaluate("()=>{const t=setInterval(()=>{const G=window.__blaze.G;if(G&&G.dr&&G.dr[0]&&!G.dr[0].cpu){G.dr[0].cpu={lvl:3,t:0};}},100)}")
  await pg.wait_for_timeout(40000)
  return m
asyncio.run(run('dragon-blaze',go))
