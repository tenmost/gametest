import asyncio,os,sys
D=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,D); from serve import route
from playwright.async_api import async_playwright
OUT=os.path.join(D,'../../dragon-blaze/_thumb.html')
html='''<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}#t{width:800px;height:500px;position:relative;overflow:hidden;font-family:'Arial Black',Impact,sans-serif}
canvas{position:absolute;left:0;top:0}
.w{position:absolute;right:26px;top:14px;font-size:96px;line-height:1;color:#ffe14a;-webkit-text-stroke:6px #2a1206;paint-order:stroke fill;text-shadow:0 7px 0 #e8473a,0 12px 18px rgba(0,0,0,.5);transform:rotate(6deg)}
iframe{display:none}</style></head><body><div id="t"><canvas id="c" width="800" height="500"></canvas><div class="w">BURN!</div></div>
<iframe src="/dragon-blaze/game.html"></iframe>
<script>
window.go=function(){
const B=window.frames[0].__blaze, c=document.getElementById('c').getContext('2d');
const s=84, ox=-30, oy=-40;
// board: 0 grass,1 rock,2 bush,3 lava
const M=["1111111111","1000200302","1010101013","1002000233","1010101213","1000020033","1111111111"];
c.save();c.translate(ox,oy);
for(let r=0;r<M.length;r++)for(let k=0;k<10;k++){const t=+M[r][k];B.drawTile(c,r,k,t===3?0:t,s);if(t===3)B.drawLava(c,r,k,s);}
B.drawItem(c,5,4,'range',s);
c.restore();
// dark vignette
let g=c.createRadialGradient(400,260,150,400,260,520);g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'rgba(30,8,0,.55)');c.fillStyle=g;c.fillRect(0,0,800,500);
// fire stream red -> teal
const y=262;
c.save();c.shadowColor='#ff7a1a';c.shadowBlur=40;B.drawStream(c,260,610,y,150);c.restore();
// hit burst
g=c.createRadialGradient(610,y,0,610,y,130);g.addColorStop(0,'#fff');g.addColorStop(.3,'#fff1a8');g.addColorStop(.6,'rgba(255,140,30,.85)');g.addColorStop(1,'rgba(255,60,10,0)');c.fillStyle=g;c.beginPath();c.arc(610,y,130,0,7);c.fill();
// sparks
for(let i=0;i<46;i++){const a=Math.random()*7,d=60+Math.random()*170;c.fillStyle=['#ffe27a','#ff8a2a','#fff'][i%3];c.beginPath();c.arc(610+Math.cos(a)*d,y+Math.sin(a)*d*.8,3+Math.random()*6,0,7);c.fill();}
// burning bush smoke puffs top

// dragons
B.drawDragon(c,700,y+40,190,{body:"#35d6b5",dark:"#178a73",belly:"#e2fff4",wing:"#8ff0dc",horn:"#fff6d8"},{face:-1,ko:true,t:.4});
B.drawDragon(c,150,y+30,300,{body:"#ff6b5b",dark:"#b8392c",belly:"#ffd9a8",wing:"#ffa07a",horn:"#fff1c9"},{face:1,blow:1,bdir:[0,1],t:.3});
};
</script></body></html>'''
open(OUT,'w').write(html)
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch();pg=await b.new_page(viewport={'width':800,'height':500})
    await pg.route('**/*',route);await pg.goto('http://jj.local/dragon-blaze/_thumb.html');await pg.wait_for_timeout(1500)
    await pg.evaluate('go()');await pg.wait_for_timeout(200)
    await pg.locator('#t').screenshot(path=D+'/b.png');await b.close()
asyncio.run(main())
