import asyncio,json,sys,random
sys.path.insert(0,'/home/claude/gametest/tools/thumbs'); from serve import route
from playwright.async_api import async_playwright
C=json.load(open(os.path.dirname(os.path.abspath(__file__))+'/sea.json'))
random.seed(4)
# 10x8 visible board: m miss, h hit, s ship part (own), 
G=[['']*10 for _ in range(7)]
for r,c in [(1,1),(0,6),(2,8),(4,0),(5,4),(6,7),(3,5),(1,4)]:G[r][c]='m'
for r,c in [(3,1),(3,2),(3,3)]:G[r][c]='h'
for r,c in [(5,7),(5,8)]:G[r][c]='h'
cells=''.join(f'<i class="{G[r][c]}">{"✕" if G[r][c]=="h" else ("•" if G[r][c]=="m" else "")}</i>' for r in range(7) for c in range(10))
burst='<polygon points="'+' '.join(f"{100+ (88 if i%2==0 else 46)*__import__('math').cos(i*3.14159/9)},{100+(88 if i%2==0 else 46)*__import__('math').sin(i*3.14159/9)}" for i in range(18))+'"/>'
html=f'''<!doctype html><html><head><meta charset="utf-8"><style>
body{{margin:0}}#t{{width:800px;height:500px;position:relative;overflow:hidden;font-family:'Arial Black',Impact,sans-serif;
background:linear-gradient(180deg,#ff8a4c 0%,#ffb35c 18%,#3d7fbf 40%,#0f4f86 62%,#082c55 100%)}}
.sun{{position:absolute;left:330px;top:40px;width:260px;height:260px;border-radius:50%;background:radial-gradient(circle,#fff3b0 0,#ffcf5a 38%,rgba(255,150,60,0) 70%)}}
.sea{{position:absolute;left:0;right:0;top:250px;bottom:0;background:linear-gradient(180deg,#1f6fb0,#0a3566);}}
.wave{{position:absolute;left:-20px;right:-20px;height:30px;background:radial-gradient(circle at 20px -6px,transparent 18px,#2b86c9 19px) 0 0/40px 30px repeat-x;opacity:.9}}
.board{{position:absolute;left:268px;top:292px;width:380px;display:grid;grid-template-columns:repeat(10,1fr);gap:4px;padding:10px;border-radius:14px;
background:rgba(8,30,60,.82);border:5px solid #f0c64a;box-shadow:0 18px 40px rgba(0,0,0,.55);transform:perspective(700px) rotateX(38deg) rotate(-3deg);transform-origin:50% 100%}}
.board i{{aspect-ratio:1;border-radius:5px;background:#16467a;display:flex;align-items:center;justify-content:center;font-style:normal;color:#fff;font-size:20px;font-weight:900}}
.board i.m{{background:#1d5a94;color:#cfe8ff}}
.board i.h{{background:#e8473a;box-shadow:0 0 14px #ff7a3a;color:#fff}}
.ship{{position:absolute;left:262px;top:96px;width:340px;height:193px;transform:rotate(-26deg);z-index:3}}
.burst{{position:absolute;left:478px;top:128px;width:150px;height:150px;z-index:4}}
.burst svg{{width:100%;height:100%}}
.smoke{{position:absolute;border-radius:50%;background:#3b3f4a;opacity:.85;z-index:2}}
.splash{{position:absolute;z-index:5;width:28px;height:70px;border-radius:50% 50% 10px 10px;background:linear-gradient(180deg,#fff,#9fd6ff)}}
.ball{{position:absolute;left:640px;top:40px;width:34px;height:34px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#888,#111);z-index:6}}
.trail{{position:absolute;left:660px;top:20px;width:150px;height:14px;border-radius:10px;background:linear-gradient(90deg,rgba(255,255,255,.8),transparent);transform:rotate(-28deg);transform-origin:0 50%;z-index:5}}
.rocco{{position:absolute;left:-36px;top:72px;width:320px;height:420px;filter:drop-shadow(0 12px 18px rgba(0,0,0,.55));z-index:7}}
.jack{{position:absolute;right:-40px;top:120px;width:260px;height:340px;filter:drop-shadow(0 10px 14px rgba(0,0,0,.55));z-index:7;transform:rotate(-6deg)}}
.rocco svg,.jack svg{{width:100%;height:100%}}
.sunk{{position:absolute;left:250px;top:8px;font-size:92px;line-height:1;color:#ffe14a;letter-spacing:2px;-webkit-text-stroke:5px #2a1206;paint-order:stroke fill;
text-shadow:0 7px 0 #c0391f,0 12px 18px rgba(0,0,0,.6);transform:rotate(-7deg);z-index:8}}
</style></head><body><div id="t">
<div class="sun"></div><div class="sea"></div>
<div class="wave" style="top:250px"></div>
<div class="board">{cells}</div>
<div class="smoke" style="left:540px;top:110px;width:70px;height:70px"></div><div class="smoke" style="left:575px;top:70px;width:56px;height:56px;opacity:.7"></div><div class="smoke" style="left:610px;top:40px;width:44px;height:44px;opacity:.5"></div>
<div class="ship"><svg viewBox="0 0 300 170">
 <rect x="150" y="18" width="34" height="56" rx="4" fill="#d9483b" stroke="#1d1a24" stroke-width="5"/><rect x="150" y="18" width="34" height="12" fill="#1d1a24"/>
 <rect x="90" y="48" width="120" height="40" rx="6" fill="#e9eef5" stroke="#1d1a24" stroke-width="5"/>
 <circle cx="115" cy="68" r="7" fill="#7fd3ff" stroke="#1d1a24" stroke-width="3"/><circle cx="145" cy="68" r="7" fill="#7fd3ff" stroke="#1d1a24" stroke-width="3"/><circle cx="175" cy="68" r="7" fill="#7fd3ff" stroke="#1d1a24" stroke-width="3"/>
 <path d="M10 86 L290 86 L250 140 L40 140 Z" fill="#4c5b72" stroke="#1d1a24" stroke-width="6" stroke-linejoin="round"/>
 <path d="M24 104 L276 104" stroke="#d9483b" stroke-width="10"/>
 <rect x="230" y="62" width="40" height="10" rx="4" fill="#3a4558" stroke="#1d1a24" stroke-width="4" transform="rotate(-10 250 67)"/>
</svg></div>
<div style="position:absolute;left:0;right:0;top:256px;height:120px;z-index:4;background:linear-gradient(180deg,rgba(31,111,176,.88),#165c9c 60%)"></div><div class="wave" style="top:236px;z-index:4;opacity:1;background:radial-gradient(circle at 20px -6px,transparent 18px,#1f6fb0 19px) 0 0/40px 30px repeat-x"></div>
<div class="burst"><svg viewBox="0 0 200 200"><g fill="#ffd23f" stroke="#1d1a24" stroke-width="5" stroke-linejoin="round">{burst}</g><circle cx="100" cy="100" r="34" fill="#ff7a2a"/><circle cx="100" cy="100" r="18" fill="#fff4b8"/></svg></div>
<div class="splash" style="left:500px;top:196px;transform:rotate(-12deg)"></div><div class="splash" style="left:560px;top:204px;transform:rotate(18deg);height:56px"></div>
<div class="trail"></div><div class="ball"></div>
<div class="rocco">{C['h']}</div>
<div class="jack">{C['s']}</div>
<div class="sunk">SUNK!</div>
</div></body></html>'''
open('/home/claude/gametest/sea-battle/_thumb.html','w').write(html)
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch();pg=await b.new_page(viewport={'width':800,'height':500})
    await pg.route('**/*',route);await pg.goto('http://jj.local/sea-battle/_thumb.html');await pg.wait_for_timeout(400)
    await pg.locator('#t').screenshot(path=os.path.dirname(os.path.abspath(__file__))+'/s.png');await b.close()
asyncio.run(main())
