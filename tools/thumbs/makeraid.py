import asyncio,os,sys
D=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,D); from serve import route
from playwright.async_api import async_playwright
OUT=os.path.join(D,'../../extraction-raid/_thumb.html')
OL='#2a1608'
def plank(x,y,r,w=86,h=20):
  return f'<g transform="translate({x} {y}) rotate({r})"><rect x="{-w/2}" y="{-h/2}" width="{w}" height="{h}" rx="4" fill="#d9483a" stroke="{OL}" stroke-width="4"/><rect x="{-w/2+5}" y="{-h/2+3}" width="{w-10}" height="4" rx="2" fill="#ff8a6a"/><circle cx="{-w/2+9}" cy="0" r="3.5" fill="#3a3a44"/><circle cx="{w/2-9}" cy="0" r="3.5" fill="#3a3a44"/></g>'
def beam(cx,cy,col,r=95):
  return f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="url(#g{col})"/>'
svg=f'''<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
<defs>
 <radialGradient id="gO"><stop offset="0" stop-color="#fff6c8"/><stop offset=".35" stop-color="#ffb52e" stop-opacity=".9"/><stop offset="1" stop-color="#ff7a00" stop-opacity="0"/></radialGradient>
 <radialGradient id="gP"><stop offset="0" stop-color="#f3e2ff"/><stop offset=".35" stop-color="#b96bff" stop-opacity=".85"/><stop offset="1" stop-color="#7a2dff" stop-opacity="0"/></radialGradient>
 <radialGradient id="gB"><stop offset="0" stop-color="#e6f6ff"/><stop offset=".35" stop-color="#4aa8ff" stop-opacity=".85"/><stop offset="1" stop-color="#1a6bff" stop-opacity="0"/></radialGradient>
 <radialGradient id="gW"><stop offset="0" stop-color="#fff"/><stop offset=".3" stop-color="#ffe9a8"/><stop offset=".7" stop-color="#ff9a3a" stop-opacity=".6"/><stop offset="1" stop-color="#ff6a00" stop-opacity="0"/></radialGradient>
 <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef2f6"/><stop offset="1" stop-color="#8b97a6"/></linearGradient>
</defs>
<!-- rays from crate -->
<g transform="translate(450 330)" opacity=".28">{''.join(f'<path d="M0 0 L{700*__import__("math").cos(a/9)} {700*__import__("math").sin(a/9)} L{700*__import__("math").cos(a/9+.13)} {700*__import__("math").sin(a/9+.13)}Z" fill="#fff3b0"/>' for a in range(0,57,3))}</g>
<circle cx="450" cy="330" r="190" fill="url(#gW)"/>
<!-- crate bottom (broken) -->
<g transform="translate(450 392)">
 <ellipse cx="0" cy="40" rx="120" ry="20" fill="rgba(40,20,5,.45)"/>
 <path d="M-95 -30 L-95 36 L95 36 L95 -30 L70 -48 L40 -18 L10 -44 L-20 -14 L-50 -46 L-75 -20Z" fill="#d9483a" stroke="{OL}" stroke-width="5" stroke-linejoin="round"/>
 <rect x="-95" y="8" width="190" height="8" fill="#a8302a"/><path d="M-77 -20 L77 30 M-77 30 L77 -20" stroke="#a8302a" stroke-width="9"/><path d="M-77 -20 L77 30 M-77 30 L77 -20" stroke="#2a1608" stroke-width="2" opacity=".5"/><rect x="-99" y="-30" width="22" height="70" rx="4" fill="#3d3d48" stroke="{OL}" stroke-width="4"/><rect x="77" y="-30" width="22" height="70" rx="4" fill="#3d3d48" stroke="{OL}" stroke-width="4"/>
</g>
{plank(300,250,-35)}{plank(610,230,28)}{plank(250,370,15,70)}{plank(660,350,-20,74)}{plank(360,150,60,64)}{plank(560,140,-55,60)}
<!-- loot: steel helmet (purple epic) -->
{beam(330,205,'P',90)}
<g transform="translate(330 210) rotate(-14)"><path d="M-48 18 Q-50 -42 0 -46 Q50 -42 48 18 Z" fill="url(#steel)" stroke="{OL}" stroke-width="5"/><rect x="-56" y="12" width="112" height="16" rx="7" fill="#7f8a99" stroke="{OL}" stroke-width="5"/><path d="M-6 -45 L-6 12 M6 -45 L6 12" stroke="#5c6675" stroke-width="5"/><circle cx="-34" cy="20" r="3.5" fill="#3a3a44"/><circle cx="34" cy="20" r="3.5" fill="#3a3a44"/><path d="M-30 -30 Q-20 -40 -6 -40" stroke="#fff" stroke-width="5" fill="none" opacity=".8"/></g>
<!-- loot: axe (blue) -->
{beam(585,215,'B',85)}
<g transform="translate(585 222) rotate(32)"><rect x="-8" y="-62" width="16" height="128" rx="6" fill="#a8743f" stroke="{OL}" stroke-width="5"/><rect x="-9" y="36" width="18" height="24" rx="5" fill="#5a3a22" stroke="{OL}" stroke-width="4"/><path d="M6 -62 Q50 -66 56 -26 Q38 -30 6 -22 Z" fill="url(#steel)" stroke="{OL}" stroke-width="5" stroke-linejoin="round"/><path d="M50 -58 Q58 -42 54 -28" stroke="#fff" stroke-width="4" fill="none"/></g>
<!-- loot: Arrow Thrower (legendary orange) -->
{beam(455,250,'O',130)}
<g transform="translate(455 262) rotate(-8)">
 <rect x="-96" y="-12" width="150" height="24" rx="8" fill="#9a6232" stroke="{OL}" stroke-width="5"/>
 <rect x="-100" y="-8" width="40" height="40" rx="8" fill="#7a4a24" stroke="{OL}" stroke-width="5" transform="rotate(14 -80 0)"/>
 <path d="M30 -78 Q62 0 30 78" fill="none" stroke="#5a3a22" stroke-width="12" stroke-linecap="round"/><path d="M30 -78 Q62 0 30 78" fill="none" stroke="{OL}" stroke-width="3" opacity=".4"/>
 <path d="M30 -78 L-30 0 L30 78" fill="none" stroke="#f3ead2" stroke-width="3"/>
 <circle cx="-18" cy="-2" r="26" fill="url(#steel)" stroke="{OL}" stroke-width="5"/>
 {''.join(f'<circle cx="{-18+16*__import__("math").cos(a)}" cy="{-2+16*__import__("math").sin(a)}" r="5" fill="#d9483a" stroke="{OL}" stroke-width="2"/>' for a in [i*1.047 for i in range(6)])}
 <circle cx="-18" cy="-2" r="6" fill="#ffc83a" stroke="{OL}" stroke-width="3"/>
 <path d="M-40 -16 L92 -16" stroke="#6a4a2a" stroke-width="5"/><path d="M78 -26 L100 -16 L78 -6Z" fill="url(#steel)" stroke="{OL}" stroke-width="3"/>
</g>
<!-- arrows + sparkles -->
{''.join(f'<path d="M{x} {y} l6 14 l14 6 l-14 6 l-6 14 l-6 -14 l-14 -6 l14 -6z" fill="#fff6c8"/>' for x,y in [(260,120),(640,110),(700,280),(210,300),(470,90),(540,330),(380,310)])}
</svg>'''
html=f'''<!doctype html><html><head><meta charset="utf-8"><style>body{{margin:0}}#t{{width:800px;height:500px;position:relative;overflow:hidden;font-family:'Arial Black',Impact,sans-serif;background:url(/extraction-raid/lobby-bg.jpg) 45% 100%/auto 560px}}
#t::before{{content:"";position:absolute;inset:0;background:radial-gradient(ellipse at 56% 62%,rgba(0,0,0,0) 30%,rgba(10,6,0,.5) 100%)}}
svg{{position:absolute;left:0;top:0}}
.w{{position:absolute;left:28px;top:16px;font-size:100px;line-height:1;color:#ffe14a;-webkit-text-stroke:6px #2a1206;paint-order:stroke fill;text-shadow:0 7px 0 #e8473a,0 12px 18px rgba(0,0,0,.5);transform:rotate(-7deg)}}
.st{{position:absolute;right:22px;bottom:24px;font-size:34px;color:#fff;background:linear-gradient(#ffb52e,#ff7a00);border:5px solid #2a1206;border-radius:14px;padding:4px 16px;transform:rotate(-6deg);box-shadow:0 6px 0 #2a1206;-webkit-text-stroke:2px #2a1206;paint-order:stroke fill}}
</style></head><body><div id="t">{svg}<div class="w">LOOT!</div><div class="st">LEGENDARY</div></div></body></html>'''
open(OUT,'w').write(html)
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch();pg=await b.new_page(viewport={'width':800,'height':500})
    await pg.route('**/*',route);await pg.goto('http://jj.local/extraction-raid/_thumb.html');await pg.wait_for_timeout(800)
    await pg.locator('#t').screenshot(path=D+'/b.png');await b.close()
asyncio.run(main())
