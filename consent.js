/* joyjoy.gg COOKIE BAR (v1.75.0, Dainis: "just an Accept button").
   Loaded right after the Consent Mode defaults in every public page's <head> (synchronous, tiny),
   so a saved choice is applied before GTM / Analytics / AdSense send anything.
   ACCEPT = analytics_storage + ad_storage + ad_user_data granted. ad_personalization stays DENIED (kids play here).
   NO THANKS = all denied. Choice saved in localStorage "jj_consent" (granted|denied, with a date).
   The bar shows only to visitors in Europe (time zone Europe/* etc.), where the defaults start denied;
   window.jjConsent.open() shows it again (Cookie settings button on /privacy/). */
(function(){
  var KEY='jj_consent';
  function g(){(window.dataLayer=window.dataLayer||[]).push(arguments);}
  function apply(v){
    var s=v==='granted'?'granted':'denied';
    g('consent','update',{analytics_storage:s,ad_storage:s,ad_user_data:s,ad_personalization:'denied'});
  }
  function read(){try{var o=JSON.parse(localStorage.getItem(KEY)||'null');return o&&o.v?o.v:null;}catch(e){return null;}}
  function save(v){try{localStorage.setItem(KEY,JSON.stringify({v:v,t:Date.now()}));}catch(e){}}
  var saved=read();
  if(saved)apply(saved);

  function inEurope(){
    try{
      var tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';
      return /^Europe\//.test(tz)||/^(Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe)|Arctic\/Longyearbyen|Asia\/(Nicosia|Famagusta))$/.test(tz);
    }catch(e){return true;}
  }

  var bar=null;
  function close(){if(bar){bar.remove();bar=null;}}
  function choose(v){save(v);apply(v);close();}
  function show(){
    if(bar||!document.body)return;
    var css=document.createElement('style');
    css.textContent='#jjCk{position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:2147483000;width:min(560px,calc(100% - 20px));box-sizing:border-box;'
      +'display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 14px;border-radius:14px;background:#15131c;color:#f3efe6;'
      +'border:2px solid #d9b45a;box-shadow:0 8px 30px rgba(0,0,0,.55);font:14px/1.35 Inter,system-ui,sans-serif}'
      +'#jjCk p{margin:0;flex:1 1 240px}#jjCk a{color:#5fd3c4}'
      +'#jjCk .b{display:flex;gap:8px;flex:0 0 auto;margin-left:auto}'
      +'#jjCk button{font:700 14px Inter,system-ui,sans-serif;border-radius:10px;padding:9px 16px;cursor:pointer;border:2px solid #d9b45a}'
      +'#jjCk .y{background:linear-gradient(#f4c95d,#d99a2b);color:#1b1306}#jjCk .n{background:transparent;color:#f3efe6;border-color:#6b6377}'
      +'@media (max-height:420px){#jjCk{bottom:6px;padding:8px 10px;font-size:12px}#jjCk button{padding:6px 12px;font-size:12px}}';
    bar=document.createElement('div');bar.id='jjCk';bar.setAttribute('role','dialog');bar.setAttribute('aria-label','Cookies');
    bar.innerHTML='<p>🍪 We use cookies to count visits and show non-personalised ads that keep joyjoy.gg free. <a href="/privacy/">More</a></p>'
      +'<div class="b"><button type="button" class="n">No thanks</button><button type="button" class="y">Accept</button></div>';
    bar.appendChild(css);
    bar.querySelector('.y').onclick=function(){choose('granted');};
    bar.querySelector('.n').onclick=function(){choose('denied');};
    document.body.appendChild(bar);
  }
  window.jjConsent={open:show,get:read};
  var framed=false;try{framed=window.top!==window.self}catch(e){framed=true}
  if(!saved&&inEurope()&&!framed){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',show);else show();
  }
})();
