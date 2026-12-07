import asyncio,os,sys
D=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,D); from serve import route
from playwright.async_api import async_playwright
OUT='/home/claude/gametest/stunt-bike/_thumb.html'
html='''<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}#t{width:800px;height:500px;position:relative;overflow:hidden;font-family:'Arial Black',Impact,sans-serif}
canvas{position:absolute;left:0;top:0}
.flip{position:absolute;left:34px;top:22px;font-size:100px;line-height:1;color:#ffe14a;-webkit-text-stroke:6px #2a1206;paint-order:stroke fill;text-shadow:0 7px 0 #e8473a,0 12px 18px rgba(0,0,0,.5);transform:rotate(-8deg)}
iframe{display:none}</style></head><body><div id="t"><canvas id="c" width="800" height="500"></canvas><div class="flip">FLIP!</div></div>
<iframe id="g" src="/stunt-bike/game.html"></iframe>
<script>
window.go=function(){
const W=window.frames[0].__bike, SB=W.SB, c=document.getElementById('c').getContext('2d');
// sky
let g=c.createLinearGradient(0,0,0,500);g.addColorStop(0,'#ff7a4a');g.addColorStop(.55,'#ffd39a');g.addColorStop(1,'#ffe8c0');c.fillStyle=g;c.fillRect(0,0,800,500);
// sun + rays
c.save();c.translate(560,250);for(let i=0;i<24;i++){c.rotate(Math.PI/12);c.fillStyle=i%2?'rgba(255,255,255,.10)':'rgba(255,230,150,.18)';c.beginPath();c.moveTo(0,0);c.lineTo(900,-70);c.lineTo(900,70);c.fill();}c.restore();
g=c.createRadialGradient(560,250,10,560,250,140);g.addColorStop(0,'#fff6c8');g.addColorStop(.5,'#ffd25a');g.addColorStop(1,'rgba(255,170,80,0)');c.fillStyle=g;c.beginPath();c.arc(560,250,140,0,7);c.fill();
function hills(base,amp,col,seed){c.fillStyle=col;c.beginPath();c.moveTo(0,500);for(let x=0;x<=820;x+=20){const w=x/150;c.lineTo(x,base-amp*(Math.sin(w+seed)*.6+Math.sin(w*2.3+seed*2)*.3));}c.lineTo(800,500);c.fill();}
hills(330,40,'rgba(139,191,90,.55)',1);hills(370,30,'rgba(106,148,64,.8)',4);
// ground: ramp left, canyon gap, landing right
function dirt(path){c.beginPath();path();const dg=c.createLinearGradient(0,330,0,520);dg.addColorStop(0,'#8a5a34');dg.addColorStop(1,'#4a2e1a');c.fillStyle=dg;c.fill();}
const L=[[0,420],[150,420],[250,350]], R=[[600,390],[800,410]];
dirt(()=>{c.moveTo(0,520);L.forEach(p=>c.lineTo(p[0],p[1]));c.lineTo(250,520);});
dirt(()=>{c.moveTo(600,520);R.forEach(p=>c.lineTo(p[0],p[1]));c.lineTo(800,520);});
function grass(pts){c.lineJoin='round';c.lineCap='round';c.beginPath();pts.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.strokeStyle='#3f8f3a';c.lineWidth=12;c.stroke();c.strokeStyle='#6fd25a';c.lineWidth=5;c.stroke();}
grass(L);grass(R);
// canyon depth
g=c.createLinearGradient(0,380,0,500);g.addColorStop(0,'#3a2414');g.addColorStop(1,'#120a05');c.fillStyle=g;c.beginPath();c.moveTo(250,350);c.lineTo(250,520);c.lineTo(600,520);c.lineTo(600,390);c.lineTo(560,470);c.lineTo(300,470);c.closePath();c.fill();
// finish flag far right
c.fillStyle='#eee';c.fillRect(720,250,6,150);for(let i=0;i<6;i++)for(let j=0;j<3;j++){c.fillStyle=(i+j)%2?'#111':'#fff';c.fillRect(726+i*9,250+j*9,9,9);}
// flip arc (dashed) + afterimages
c.save();c.setLineDash([14,12]);c.lineWidth=7;c.strokeStyle='rgba(255,255,255,.85)';c.beginPath();c.arc(460,230,160,Math.PI*.95,Math.PI*2.1);c.stroke();c.restore();
// arrow head
c.fillStyle='#fff';c.beginPath();const ax=460+160*Math.cos(Math.PI*2.1),ay=230+160*Math.sin(Math.PI*2.1);c.moveTo(ax+14,ay-6);c.lineTo(ax-8,ay-18);c.lineTo(ax-4,ay+12);c.fill();
const B=SB.BIKES[0],r=B.r,WB=66;
function bike(x,y,ang,s,alpha){const P=[{x:-WB/2,y:0},{x:WB/2,y:0},{x:-WB/2+WB*.46,y:-30},{x:-WB/2+WB*.36,y:-62}];c.save();c.globalAlpha=alpha;c.translate(x,y);c.rotate(ang);c.scale(s,s);W.drawBike(c,P,B,[ang,ang],false);c.restore();}
bike(320,268,-0.6,2.5,.22);
// motion lines
c.strokeStyle='rgba(255,255,255,.7)';c.lineWidth=5;c.lineCap='round';[[330,140,270,120],[320,175,250,165],[340,108,290,80]].forEach(l=>{c.beginPath();c.moveTo(l[0],l[1]);c.lineTo(l[2],l[3]);c.stroke();});
bike(485,215,-2.3,3.2,1);
// dust at ramp lip
for(let i=0;i<14;i++){c.fillStyle='rgba(201,162,122,'+(0.35+Math.random()*.3)+')';c.beginPath();c.arc(230+Math.random()*50,330+Math.random()*30,8+Math.random()*12,0,7);c.fill();}
};
</script></body></html>'''
open(OUT,'w').write(html)
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch();pg=await b.new_page(viewport={'width':800,'height':500})
    await pg.route('**/*',route);await pg.goto('http://jj.local/stunt-bike/_thumb.html');await pg.wait_for_timeout(1500)
    await pg.evaluate('go()');await pg.wait_for_timeout(200)
    await pg.locator('#t').screenshot(path=D+'/b.png');await b.close()
asyncio.run(main())
