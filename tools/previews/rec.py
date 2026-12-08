import asyncio,sys,os,glob,shutil
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); from rroute import route
from playwright.async_api import async_playwright
W,H=800,500
async def run(g,act,secs_pre=0):
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome')
    d=f'/tmp/jjrec/v_{g}'; shutil.rmtree(d,ignore_errors=True)
    ctx=await b.new_context(viewport={'width':W,'height':H},record_video_dir=d,record_video_size={'width':W,'height':H})
    await ctx.add_init_script("try{localStorage.setItem('jj_consent','{\"v\":\"denied\"}')}catch(e){}")
    pg=await ctx.new_page(); await pg.route('**/*',route)
    import time; t0=time.time()
    await pg.goto(f'http://jj.local/{g}/game.html'); await pg.wait_for_timeout(1500)
    marks=await act(pg,t0)
    await ctx.close(); await b.close()
    v=glob.glob(d+'/*.webm')[0]; print(g,v,marks)
    return v,marks
