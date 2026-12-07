import os
import asyncio,json
from playwright.async_api import async_playwright
import sys; sys.path.insert(0,'/home/claude/gametest/tools/thumbs'); from serve import route
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await b.new_page()
        await pg.route('**/*', route)
        await pg.goto('http://jj.local/four-in-a-row/game.html'); await pg.wait_for_timeout(800)
        r=await pg.evaluate("""()=>({h:__cs('hana','victory',false),s:__cs('sora','shocked',false),emos:Object.keys(typeof EMO!=='undefined'?EMO:{})})""")
        json.dump(r,open(os.path.dirname(os.path.abspath(__file__))+'/chars.json','w'));print(len(r['h']),len(r['s']),r['h'][:200])
        await b.close()
asyncio.run(main())
