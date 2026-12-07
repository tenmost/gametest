"""Needle Drop catalog picture: the game's own drawing, staged at the moment the needle drops into the 100-point hole."""
import asyncio,os,sys
D=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,D); from serve import route
from playwright.async_api import async_playwright
JS='''()=>{
 window.requestAnimationFrame=()=>0;
 const N=__needle,G=N.G; N.start('ten'); 
 const a=document.getElementById('app'); a.style.width='1400px'; a.style.height='875px'; document.querySelectorAll('#menu,#hud,#combo,#tap,#jjCk,#fsPill').forEach(e=>e.style.display='none');
 return true }'''
JS2='''()=>{
 const N=__needle,G=N.G, GY=N.GY;
 G.railA=170; G.rph=-0.9; G.amp=.8; G.ph=0; G.lv=4; G.wind=0;
 const W=innerWidth/N.S; const xs=[.14,.33,.53,.7,.87];
 const pts=[25,10,100,50,25];
 G.holes=pts.map((p,i)=>({p,w:{10:104,25:70,50:44,100:26}[p],c:{10:"#3ee6c5",25:"#4aa3ff",50:"#c27bff",100:"#ffc93c"}[p],x:W*xs[i],bx:W*xs[i],ph:i,glow:p===100?1:0}));
 const h=G.holes[2];
 G.state='fall'; G.thread={x:W*.5-140,y:250,t:.12};
 const tr=[];for(let i=0;i<14;i++){const k=i/13; tr.push({x:h.x-150+150*k-30*(1-k)*(1-k), y:GY-230+230*Math.pow(k,1.6)});}
 G.needle={x:h.x,y:GY-8,vx:0,vy:600,a:1.42,av:0,bounces:0,trail:tr,into:null,stuck:0};
 G.parts=[];const cols=[h.c,'#ffffff','#fff2a8'];for(let i=0;i<34;i++){const a=-Math.PI*Math.random(),v=75+Math.random()*130;G.parts.push({x:h.x+Math.cos(a)*v*.9,y:GY+Math.sin(a)*v*.8,vx:0,vy:0,life:1,t:Math.random()*.4,c:cols[i%3],s:2+Math.random()*4});}
 G.pops=[{x:h.x+70,y:GY-75,txt:'+200',c:'#ffc93c',k:1.25,t:.25}];
 G.shake=0; G.slow=1; G.needle.trail=[]; N.draw(); N.drawNeedle(h.x+2, GY-4, 1.36, 2.1); const a=document.getElementById('app'); a.style.left=(420-h.x*N.S)+'px'; a.style.top=(418-GY*N.S)+'px'; a.style.right='auto'; a.style.bottom='auto'; return true }'''
HTML='''<div id="thW" style="position:fixed;left:22px;top:14px;z-index:99;font:400 92px/1 'Lilita One','Arial Black',Impact,sans-serif;color:#ffe14a;-webkit-text-stroke:6px #2a1206;paint-order:stroke fill;text-shadow:0 7px 0 #e8473a,0 12px 18px rgba(0,0,0,.5);transform:rotate(-6deg)">PERFECT!</div>'''
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch();pg=await b.new_page(viewport={'width':800,'height':500},device_scale_factor=2)
    await pg.route('**/*',route);await pg.goto('http://jj.local/needle-drop/game.html');await pg.wait_for_timeout(1500)
    await pg.evaluate(JS);await pg.wait_for_timeout(400);await pg.evaluate(JS2)
    await pg.evaluate("h=>document.body.insertAdjacentHTML('beforeend',h)",HTML)
    await pg.wait_for_timeout(100);await pg.screenshot(path=D+'/b.png');await b.close()
asyncio.run(main())
