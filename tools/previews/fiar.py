import asyncio,time
from rec import run
BOT='''(()=>{const F=window.__fiar;const sw=g=>{for(const r of g)for(let i=0;i<r.length;i++){if(r[i]===1)r[i]=2;else if(r[i]===2)r[i]=1;}};
setInterval(()=>{const S=F.S;if(!S||S.over||F.busy||S.turn!==1)return;sw(S.g);const i1=S.inv[1],i2=S.inv[2];S.inv[1]=i2;S.inv[2]=i1;let a;try{a=F.aiAction(3)}finally{sw(S.g);S.inv[1]=i1;S.inv[2]=i2;}F.act(a);},450)})()'''
async def go(pg,t0):
  await pg.locator('text=Easy').first.click(); await pg.wait_for_timeout(400)
  await pg.locator('text=With power-ups').first.click(); m=time.time()-t0
  await pg.evaluate(BOT); await pg.wait_for_timeout(30000)
  return m
asyncio.run(run('four-in-a-row',go))
