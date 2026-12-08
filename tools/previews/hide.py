import asyncio,time
from rec import run
async def go(pg,t0):
  await pg.add_style_tag(content="#res{display:none!important}"); await pg.evaluate("__hide.startCpu(2)"); m=time.time()-t0
  # wait for the computer to hide → seek
  for i in range(60):
    await pg.wait_for_timeout(200)
    if await pg.evaluate("__hide.G.phase")=='seek': break
  # tap a wrong prop close to the hider (to show a HOT/WARM clue), then wait for a blink and tap the hider
  await pg.wait_for_timeout(2600)
  await pg.evaluate("""(()=>{const H=__hide,G=H.G,b=H.propBox(G.hid);let best=null,bd=1e9;G.props.forEach((p,i)=>{const q=H.propBox(p);const d=Math.hypot(q.cx-b.cx,q.cy-b.cy);if(d>120&&d<bd){bd=d;best=i}});H.seekTap(String(best))})()""")
  for i in range(80):
    await pg.wait_for_timeout(100)
    if await pg.evaluate("!!document.querySelector('.pr.blink')"): break
  await pg.wait_for_timeout(250)
  await pg.evaluate("__hide.seekTap('h')")
  await pg.wait_for_timeout(3000)
  return m
asyncio.run(run('hide-in-the-painting',go))
