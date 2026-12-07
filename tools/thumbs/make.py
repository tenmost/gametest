import asyncio,json,sys
sys.path.insert(0,'/home/claude/gametest/tools/thumbs'); from serve import route
from playwright.async_api import async_playwright
C=json.load(open(os.path.dirname(os.path.abspath(__file__))+'/chars.json'))
# board 7x6, row0 top. 1 red(coral) 2 gold. winning red diagonal
B=[[0,0,0,0,0,0,0],
   [0,0,0,0,0,0,0],
   [0,0,0,1,2,0,0],
   [0,0,1,2,2,0,0],
   [0,1,2,1,1,2,0],
   [1,2,2,1,2,1,2]]
WIN={(5,0),(4,1),(3,2),(2,3)}
cells=''
for r in range(6):
  for c in range(7):
    v=B[r][c];cls='e' if v==0 else ('r' if v==1 else 'g')
    if (r,c) in WIN: cls+=' w'
    cells+=f'<i class="{cls}"></i>'
html=f'''<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{{font-family:L;src:local('Lilita One')}}
body{{margin:0}}#t{{width:800px;height:500px;position:relative;overflow:hidden;
background:radial-gradient(circle at 58% 48%,#4a3a9a 0%,#24206a 38%,#0e1030 78%);font-family:'Arial Black',Impact,sans-serif}}
.rays{{position:absolute;left:58%;top:48%;width:1600px;height:1600px;margin:-800px 0 0 -800px;
background:repeating-conic-gradient(from 0deg,rgba(255,214,90,.16) 0 7deg,transparent 7deg 18deg);
-webkit-mask:radial-gradient(circle,#000 0,#000 30%,transparent 62%)}}
.board{{position:absolute;left:300px;top:118px;width:380px;padding:14px;border-radius:22px;
background:linear-gradient(180deg,#2c3f6a,#1b2847);border:6px solid #f0c64a;box-shadow:0 0 0 4px #7a5a10,0 22px 50px rgba(0,0,0,.6),0 0 60px rgba(255,200,80,.35);
display:grid;grid-template-columns:repeat(7,1fr);gap:8px;transform:rotate(-4deg)}}
.board i{{aspect-ratio:1;border-radius:50%;display:block;background:#0a0f1e;box-shadow:inset 0 4px 6px rgba(0,0,0,.7)}}
.board i.r{{background:radial-gradient(circle at 35% 30%,#ffe0d8,#ff6b5b 52%,#9a2a1e);box-shadow:inset 0 -3px 0 rgba(0,0,0,.25)}}
.board i.g{{background:radial-gradient(circle at 35% 30%,#fff3c0,#f2c23a 52%,#8a6418);box-shadow:inset 0 -3px 0 rgba(0,0,0,.25)}}
.board i.w{{box-shadow:0 0 0 4px #fff,0 0 22px 8px #ffd54a,0 0 40px 14px rgba(255,110,90,.8);position:relative;z-index:2}}
.line{{position:absolute;height:12px;border-radius:8px;background:linear-gradient(90deg,#fff8,#fff,#fff8);
box-shadow:0 0 18px 6px #ffd54a;transform-origin:0 50%;z-index:3}}
.drop{{position:absolute;left:560px;top:8px;width:50px;height:50px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff3c0,#f2c23a 52%,#8a6418);
box-shadow:0 0 16px rgba(255,210,80,.8);z-index:4}}
.streak{{position:absolute;left:574px;top:-30px;width:22px;height:46px;border-radius:12px;background:linear-gradient(180deg,transparent,rgba(255,220,120,.7));z-index:3}}
.hana{{position:absolute;left:-28px;top:40px;width:330px;height:430px;filter:drop-shadow(0 12px 18px rgba(0,0,0,.55));z-index:6}}
.sora{{position:absolute;right:-60px;top:150px;width:230px;height:300px;filter:drop-shadow(0 10px 14px rgba(0,0,0,.55));z-index:5;transform:rotate(8deg)}}
.hana svg,.sora svg{{width:100%;height:100%}}
.win{{position:absolute;left:236px;top:6px;font-size:96px;line-height:1;color:#ffe14a;letter-spacing:2px;
-webkit-text-stroke:5px #2a1206;paint-order:stroke fill;text-shadow:0 7px 0 #b8381f,0 12px 18px rgba(0,0,0,.6);transform:rotate(-8deg);z-index:7}}
.spark{{position:absolute;color:#fff6c0;font-size:34px;z-index:7;text-shadow:0 0 10px #ffd54a}}
.sweat{{position:absolute;right:120px;top:150px;width:22px;height:30px;background:#7fd3ff;border-radius:50% 50% 50% 50%/60% 60% 40% 40%;z-index:6;border:3px solid #123}}
</style></head><body><div id="t">
<div class="rays"></div>
<div class="board">{cells}</div>
<div class="line"></div>
<div class="streak"></div><div class="drop"></div>
<div class="hana">{C['h']}</div>
<div class="sora">{C['s']}</div>
<div class="win">WIN!</div>
<div class="spark" style="left:610px;top:300px">✦</div><div class="spark" style="left:300px;top:150px;font-size:26px">✦</div><div class="spark" style="left:520px;top:120px;font-size:22px">✦</div>
</div><script>
const t=document.getElementById('t').getBoundingClientRect(),w=[...document.querySelectorAll('.board i.w')].map(e=>e.getBoundingClientRect());
const c=r=>[r.left+r.width/2-t.left,r.top+r.height/2-t.top];
let [a,b]=[c(w[0]),c(w[w.length-1])];const dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy),ux=dx/L,uy=dy/L;
a=[a[0]-ux*34,a[1]-uy*34];const ln=document.querySelector('.line');ln.style.left=a[0]+'px';ln.style.top=(a[1]-6)+'px';ln.style.width=(L+68)+'px';ln.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
const col=[...document.querySelectorAll('.board i')][4].getBoundingClientRect(),cc=c(col);
const d=document.querySelector('.drop'),st=document.querySelector('.streak');d.style.left=(cc[0]-25)+'px';d.style.top=(cc[1]-92)+'px';st.style.left=(cc[0]-11)+'px';st.style.top=(cc[1]-150)+'px';
</script></body></html>'''
open('/home/claude/gametest/four-in-a-row/_thumb.html','w').write(html)
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch();pg=await b.new_page(viewport={'width':800,'height':500},device_scale_factor=1)
    await pg.route('**/*',route);await pg.goto('http://jj.local/four-in-a-row/_thumb.html');await pg.wait_for_timeout(400)
    await pg.locator('#t').screenshot(path=os.path.dirname(os.path.abspath(__file__))+'/t.png');await b.close()
asyncio.run(main())
