import asyncio,time
from rec import run
BOT='''(()=>{const F=window.__sea;
setInterval(()=>{const S=F.S;if(!S||S.over||F.busy||S.turn!==1)return;const b1=S.B[1],b2=S.B[2],i1=S.inv[1],i2=S.inv[2];S.B[1]=b2;S.B[2]=b1;S.inv[1]=i2;S.inv[2]=i1;F.setLevel(3);let a;try{a=F.aiAction()}finally{S.B[1]=b1;S.B[2]=b2;S.inv[1]=i1;S.inv[2]=i2;F.setLevel(1);}F.act(a);},350)})()'''
async def go(pg,t0):
  await pg.locator('text=Easy').first.click(); await pg.wait_for_timeout(400)
  await pg.locator('text=With power-ups').first.click(); await pg.wait_for_timeout(700)
  await pg.locator('text=Ready!').first.click(); m=time.time()-t0
  await pg.evaluate(BOT); await pg.wait_for_timeout(50000)
  return m
asyncio.run(run('sea-battle',go))
