import asyncio
from playwright.async_api import async_playwright
import re
src=open('/home/claude/gametest/hide-in-the-painting/game.html').read()
art=src[src.index('/* ================= ART'):src.index('/* ================= HIDE IN THE PAINTING — game')]
html='''<html><head><link href="https://fonts.googleapis.com/css2?family=Lilita+One&display=swap" rel="stylesheet"><style>body{margin:0}#t{width:800px;height:500px;overflow:hidden;position:relative}
.w{position:absolute;font:400 92px/1 'Lilita One','Arial Black',Impact,sans-serif;color:#ffe14a;-webkit-text-stroke:7px #2b1d14;paint-order:stroke fill;text-shadow:0 7px 0 #e8473a,0 12px 18px rgba(0,0,0,.45)}</style></head>
<body><div id=t><svg id=s width=800 height=500 viewBox="0 0 800 500"></svg><div class="w" style="left:26px;top:18px;transform:rotate(-7deg)">FIND ME!</div></div><script>'''+art+'''
function seeded(s){return ()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}
const sc=SCENES[0];
const g=(p,extra="")=>`<g transform="translate(${p.x} ${p.y}) scale(${p.flip?-p.sc:p.sc} ${p.sc})">${PROPS[p.k].draw(p.c)}${extra}</g>`;
const Y=940, props=[{k:"plant",c:2,x:560},{k:"books",c:1,x:648},{k:"cat",c:0,x:745,flip:true},{k:"clock",c:1,x:850},
  {k:"cup",c:2,x:1080},{k:"cat",c:0,x:1160,flip:true},{k:"lamp",c:1,x:1250},{k:"cat",c:0,x:1345},{k:"teddy",c:0,x:1430}].map(p=>Object.assign({y:Y,sc:1.25,flip:false},p));
const top2=[{k:"cat",c:0,x:1220,y:640,sc:1,flip:true},{k:"vase",c:1,x:1300,y:640,sc:1},{k:"cat",c:0,x:1400,y:640,sc:1}];
const hid={k:"cat",c:0,x:1000,y:Y,sc:1.25,flip:false};
const big=PROPS.cat; const eyes=`<g transform="translate(0 ${big.fy}) scale(1.75) translate(0 ${-big.fy})">${eyesSVG(big).replace('class="eyes"','')}</g>`;
const X=(x,y)=>`<path d="M${x-20} ${y-20} L${x+20} ${y+20} M${x+20} ${y-20} L${x-20} ${y+20}" stroke="#ff4d4d" stroke-width="12" stroke-linecap="round"/>`;
document.getElementById('s').innerHTML=`${PAINT_DEFS}<g transform="translate(-520 -495)"><g>${sc.bg()}</g>${top2.map(p=>g(p)).join("")}${props.map(p=>g(p)).join("")}${g(hid,eyes)}</g>
 ${X(225,390)}
 <g font-family="Lilita One" font-size="46" fill="#ff6b4a" stroke="#2b1d14" stroke-width="8" paint-order="stroke"><text x="120" y="300" transform="rotate(-8 120 300)">🔥 HOT!</text></g>
 <g transform="translate(480 372)"><g stroke="#fff6a0" stroke-width="8" stroke-linecap="round"><path d="M-128 -40 l-26 -8 M-118 -96 l-20 -20 M-60 -134 l-8 -26"/></g><path d="M66 66 L180 180" stroke="#2b1d14" stroke-width="40" stroke-linecap="round"/><path d="M68 68 L176 176" stroke="#a8743c" stroke-width="24" stroke-linecap="round"/>
 <circle r="88" fill="none" stroke="#2b1d14" stroke-width="18"/><circle r="88" fill="none" stroke="#ffd35e" stroke-width="8"/><path d="M-56 -36 Q-46 -64 -18 -74" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" opacity=".75"/></g>
 <rect x="6" y="6" width="788" height="488" rx="14" fill="none" stroke="#b07a1f" stroke-width="12"/><rect x="14" y="14" width="772" height="472" rx="10" fill="none" stroke="#f6d26b" stroke-width="5"/>`;
</script></body></html>'''
open('/tmp/thumb.html','w').write(html)
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome');pg=await b.new_page(viewport={'width':800,'height':500})
    pg.on('pageerror',lambda e:print('ERR',e))
    await pg.goto('file:///tmp/thumb.html');await pg.wait_for_timeout(1500)
    await pg.locator('#t').screenshot(path='/tmp/hide-thumb.png');await b.close()
asyncio.run(main())
