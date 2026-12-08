import asyncio,time
from rec import run
BOT='''(()=>{const N=window.__needle;const {G,drop,pivotX,pivotVX,NL,G_ACC}=N;function f(){const PY=N.PY,L=N.L,GY=N.GY;try{if(G.play&&G.state==="swing"){const th=G.amp*Math.sin(G.ph),thd=G.amp*Math.cos(G.ph)*2*Math.PI/G.swingT;const px=pivotX(),pvx=pivotVX(),r=L+NL;
const x0=px+r*Math.sin(th),y0=PY+r*Math.cos(th),vx=pvx+r*Math.cos(th)*thd,vy=-r*Math.sin(th)*thd;
const a=G_ACC/2,b=vy,c=y0-GY;const t=(-b+Math.sqrt(b*b-4*a*c))/(2*a);const lx=x0+vx*t+(G.wind||0)*t*t/2;
let best=null;for(const h of G.holes){if(!best||h.p>best.p)best=h;}
const tgt=window.__tg||best; if(Math.abs(lx-tgt.x)<tgt.w*0.18 && G.stT>0.5){drop();window.__tg=null;if(Math.random()<.35)window.__tg=G.holes[Math.floor(Math.random()*G.holes.length)];}}}catch(e){console.log(e)}requestAnimationFrame(f)}f()})()'''
async def needle(pg,t0):
  await pg.click('#bL'); m=time.time()-t0
  await pg.evaluate(BOT)
  await pg.wait_for_timeout(16000)
  return m
asyncio.run(run('needle-drop',needle))
