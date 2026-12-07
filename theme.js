/* joyjoy.gg LIGHT THEME (v1.77.0, Dainis: "make a light version of the website too").
   Loaded in <head> of every public page. The dark look stays the default; the ☀️/🌙 button switches.
   Choice: localStorage "jj_theme" = "light" | "dark". html[data-jjtheme] is set before the page paints.
   The light colours are MADE AUTOMATICALLY from the page's own CSS (CSSOM): every rule that sets a colour gets an
   override `html[data-jjtheme="light"] <selector>{…}` with the colour turned light/dark by its job
   (backgrounds/borders → light, text → dark, bright accents kept or darkened for contrast, shadows softer).
   The made CSS is cached per page (localStorage "jj_lt:<path>") and put back at once on the next load (no dark flash),
   then rebuilt when the page's styles change. Opt-outs: a page can limit it with
   <html data-light-scope="#siteHdr,#siteFtr,body,html"> (only rules whose selector contains one of those),
   and any element that is or sits inside [data-light-keep] / class .jjKeep keeps its colours (v1.126.0: per element, not only per rule). */
(function(){
  var KEY='jj_theme', D=document, H=D.documentElement;
  var PATH=location.pathname.replace(/index\.html$/,''), CK='jj_lt:'+PATH, VER='8';
  function get(){try{return localStorage.getItem(KEY)==='light'?'light':'dark'}catch(e){return 'dark'}}
  function set(v){try{localStorage.setItem(KEY,v)}catch(e){}}
  var mode=get(); H.setAttribute('data-jjtheme',mode);
  var tag=null;
  function put(css){
    if(!tag){tag=D.createElement('style');tag.id='jjLight';}
    tag.textContent=css;
    if(!tag.parentNode)(D.head||H).appendChild(tag); else if(tag.nextSibling&&D.readyState!=='loading')tag.parentNode.appendChild(tag);
  }
  var BASE='html[data-jjtheme="light"]{color-scheme:light}';
  if(mode==='light'){try{var c=localStorage.getItem(CK);if(c&&c.indexOf('/*v'+VER+'*/')===0)put(c);else put(BASE+'html[data-jjtheme="light"],html[data-jjtheme="light"] body{background:#f6f3ec!important;color:#1d1b16!important}');}catch(e){}}

  /* ---------- colour maths ---------- */
  function hsl(r,g,b){r/=255;g/=255;b/=255;var mx=Math.max(r,g,b),mn=Math.min(r,g,b),h=0,s=0,l=(mx+mn)/2,d=mx-mn;
    if(d){s=l>.5?d/(2-mx-mn):d/(mx+mn);h=mx===r?(g-b)/d+(g<b?6:0):mx===g?(b-r)/d+2:(r-g)/d+4;h/=6;}return[h,s,l];}
  function rgb(h,s,l){if(!s){var v=Math.round(l*255);return[v,v,v];}
    function f(p,q,t){if(t<0)t+=1;if(t>1)t-=1;if(t<1/6)return p+(q-p)*6*t;if(t<1/2)return q;if(t<2/3)return p+(q-p)*(2/3-t)*6;return p;}
    var q=l<.5?l*(1+s):l+s-l*s,p=2*l-q;return[f(p,q,h+1/3),f(p,q,h),f(p,q,h-1/3)].map(function(x){return Math.round(x*255)});}
  function cl(x){return x<0?0:x>1?1:x}
  // role: b = background, o = border/outline, t = text, v = css variable, s = shadow
  function mapOne(r,g,b,a,role){
    var x=hsl(r,g,b),h=x[0],s=x[1],l=x[2],sat=s>.3&&l>.12&&l<.92;
    if(role==='s'){return [r,g,b,a*.45];}
    if(role==='b'&&l<.07&&a<.72)return [r,g,b,a*.75];
    if(role==='b'||role==='o'){
      if(!sat||l<.3){l=role==='b'?.975-l*.45:.9-l*.6;if(sat)s=Math.min(s,.5);}
    }else if(role==='t'){
      if(!sat){if(l>.45)l=(1-l)*.85;} else l=Math.min(l,.42);
    }else{ // variable: unknown job, judge by brightness
      if(!sat){l=l<.5?.975-l*.45:(1-l)*.85;} else if(l<.3){l=.9;s=Math.min(s,.5);} else if(l>.55)l=.45;
    }
    var o=rgb(h,s,cl(l));return[o[0],o[1],o[2],a];
  }
  var NAMED={white:[255,255,255],black:[0,0,0]};
  function fmt(c){return c[3]>=1?'rgb('+c[0]+', '+c[1]+', '+c[2]+')':'rgba('+c[0]+', '+c[1]+', '+c[2]+', '+(+c[3].toFixed(3))+')';}
  function mapVal(v,role){
    var n=0,out=v.replace(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)|#([0-9a-f]{3,8})\b|\b(white|black)\b/gi,function(m,r,g,b,a,hex,nm){
      var c;
      if(hex){var x=hex;if(x.length<5)x=x.split('').map(function(q){return q+q}).join('');if(x.length!==6&&x.length!==8)return m;
        c=[parseInt(x.substr(0,2),16),parseInt(x.substr(2,2),16),parseInt(x.substr(4,2),16),x.length===8?parseInt(x.substr(6,2),16)/255:1];}
      else if(nm){if(/url\(/i.test(v))return m;c=NAMED[nm.toLowerCase()].concat(1);}
      else{c=[+r,+g,+b,a==null?1:(/%$/.test(a)?parseFloat(a)/100:+a)];}
      n++;return fmt(mapOne(c[0],c[1],c[2],c[3],role));
    });
    return n?out:null;
  }
  var PROPS={'color':'t','-webkit-text-fill-color':'t','caret-color':'t','fill':'t','stroke':'o','text-decoration-color':'t',
    'background-color':'b','background-image':'b','border-top-color':'o','border-right-color':'o','border-bottom-color':'o',
    'border-left-color':'o','outline-color':'o','column-rule-color':'o','box-shadow':'s','text-shadow':'s'};
  function brightBg(st){ // a bright, saturated background (gold buttons, coral pills): keep that rule's dark text
    var bg=(st.getPropertyValue('background-color')||'')+' '+(st.getPropertyValue('background-image')||'');
    var m,re=/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?/g,hit=false;
    // a see-through tint (alpha < .6) is not a bright button: its text must still turn dark
    while((m=re.exec(bg))){var x=hsl(+m[1],+m[2],+m[3]);if(x[2]>.45&&x[1]>.35&&(m[4]==null||+m[4]>=.6))hit=true;}
    return hit;
  }
  var scope=(H.getAttribute('data-light-scope')||'').split(',').map(function(s){return s.trim()}).filter(Boolean);
  function prefix(sel){
    return sel.split(/,(?![^(]*\))/).map(function(s){s=s.trim();if(!s)return s;
      if(/^html\b/.test(s))return s.replace(/^html/,'html[data-jjtheme="light"]');
      if(/^:root\b/.test(s))return s.replace(/^:root/,'html[data-jjtheme="light"]');
      return 'html[data-jjtheme="light"] '+s;}).map(keepOut).join(',');
  }
  // v1.126.0 (Dainis: "when I switch the site to light, some things in the game turn light too"): the light
  // override never reaches an element that is (or is inside) [data-light-keep] / .jjKeep — e.g. the game frame + its bar.
  var KEEPN=':not([data-light-keep]):not([data-light-keep] *):not(.jjKeep):not(.jjKeep *)';
  function keepOut(s){if(!s)return s;var m=s.match(/::?(before|after|placeholder|selection|marker|backdrop|-webkit-[\w-]+)(\([^)]*\))?\s*$/i);
    return m?s.slice(0,m.index)+KEEPN+m[0]:s+KEEPN;}
  function walk(rules,out){
    for(var i=0;i<rules.length;i++){var r=rules[i];
      try{
        if(r.type===1){
          var sel=r.selectorText||'';if(!sel||/data-jjtheme|jjKeep|data-light-keep/.test(sel))continue;
          if(scope.length&&!scope.some(function(k){return sel.indexOf(k)>=0}))continue;
          var st=r.style,decl='',keepText=brightBg(st);
          for(var j=0;j<st.length;j++){var p=st[j],role=PROPS[p];
            if(!role&&p.indexOf('--')===0)role='v';
            if(!role)continue;
            var val=st.getPropertyValue(p);if(!val)continue;
            // bright button: keep its dark text, but re-declare it so the stronger light rules (a, .x a …) can't win over it
            if(role==='t'&&keepText){decl+=p+':'+val+(st.getPropertyPriority(p)?'!important':'')+';';continue;}
            var nv=mapVal(val,role);if(nv==null)continue;
            decl+=p+':'+nv+(st.getPropertyPriority(p)?'!important':'')+';';
          }
          ['background','border','border-top','border-right','border-bottom','border-left','outline'].forEach(function(sh){
            var v=st.getPropertyValue(sh);if(!v||v.indexOf('var(')<0)return;
            var nv=mapVal(v,sh==='background'?'b':'o');if(nv!=null)decl+=sh+':'+nv+(st.getPropertyPriority(sh)?'!important':'')+';';});
          if(decl)out.push(prefix(sel)+'{'+decl+'}');
        }else if(r.cssRules&&(r.type===4||r.type===12)){
          var inner=[];walk(r.cssRules,inner);
          if(inner.length)out.push((r.type===4?'@media '+r.media.mediaText:'@supports '+r.conditionText)+'{'+inner.join('')+'}');
        }
      }catch(e){}
    }
  }
  var keepCss='html[data-jjtheme="light"] .jjKeep,html[data-jjtheme="light"] [data-light-keep]{color-scheme:dark}';
  function build(){
    var out=[];
    for(var i=0;i<D.styleSheets.length;i++){var sh=D.styleSheets[i];
      if(sh.ownerNode===tag)continue;
      try{walk(sh.cssRules,out)}catch(e){/* other-site sheet (fonts): skip */}
    }
    var css='/*v'+VER+'*/'+BASE+keepCss+out.join('\n');
    try{localStorage.setItem(CK,css)}catch(e){try{localStorage.removeItem(CK)}catch(_){}}
    return css;
  }
  var tmr=0;
  function refresh(){if(H.getAttribute('data-jjtheme')!=='light')return;put(build());}
  function soon(){clearTimeout(tmr);tmr=setTimeout(refresh,250);}

  /* ---------- button ---------- */
  var ICON={light:'🌙',dark:'☀️'}; // shows what you switch TO
  function paint(){var b=D.getElementById('jjThemeBtn');if(!b)return;var m=H.getAttribute('data-jjtheme');
    b.textContent=ICON[m];b.title=m==='light'?'Dark mode':'Light mode';b.setAttribute('aria-label',b.title);
    var tc=D.querySelector('meta[name="theme-color"]');if(tc){if(!tc.dataset.dark)tc.dataset.dark=tc.content;tc.content=m==='light'?'#f6f3ec':tc.dataset.dark;}}
  function toggle(){var m=H.getAttribute('data-jjtheme')==='light'?'dark':'light';set(m);H.setAttribute('data-jjtheme',m);
    if(m==='light')put(build());paint();try{window.dispatchEvent(new CustomEvent('jj-theme',{detail:m}))}catch(e){}}
  var tries=0,btnCss=false;
  function addBtn(){
    if(D.getElementById('jjThemeBtn'))return;
    var b=D.createElement('button');b.type='button';b.id='jjThemeBtn';b.className='jjThemeBtn';b.onclick=toggle;
    var css=D.createElement('style');css.textContent='.jjThemeBtn{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;flex:0 0 36px;border-radius:50%;border:1px solid rgba(216,178,90,.55);background:rgba(20,22,30,.6);cursor:pointer;font-size:17px;line-height:1;padding:0;margin-left:6px;vertical-align:middle}'
      +'.jjThemeBtn:hover{border-color:#f0cf7e}html[data-jjtheme="light"] .jjThemeBtn{background:#fff;border-color:#c7962e}'
      +'@media (max-width:440px){#siteHdr .ssNav a{padding-left:5px!important;padding-right:5px!important}#siteHdr .jjThemeBtn{width:28px!important;height:28px!important;flex-basis:28px!important;margin-left:2px!important;font-size:13px!important}}'
      +'@media (max-width:400px){#siteHdr .ssNav a[href="/#top3"]{display:none}}'
      +'.jjThemeBtn.fix{position:fixed;right:12px;bottom:12px;z-index:2147482000;margin:0}';
    if(!btnCss){btnCss=true;(D.head||H).appendChild(css);}
    var slot=D.querySelector('[data-theme-slot]')||D.querySelector('#siteHdr .ssNav')||D.querySelector('header nav[aria-label="Main"]')||D.querySelector('header.top');
    if(slot){ if(slot.matches('header.top')){var p=slot.querySelector('.play');slot.insertBefore(b,p||null);} else if(slot.matches('.ssNav')){slot.parentNode.insertBefore(b,slot.nextSibling);b.style.flex='0 0 32px';b.style.width=b.style.height='32px';b.style.fontSize='15px';} else slot.appendChild(b);}
    else if((tries=(tries||0)+1)<20){setTimeout(addBtn,250);return;} // header made later by a script
    else{b.classList.add('fix');D.body.appendChild(b);}
    paint();
  }
  window.jjTheme={toggle:toggle,get:function(){return H.getAttribute('data-jjtheme')},refresh:refresh};
  function ready(){
    addBtn();
    if(mode==='light')refresh();
    // styles added later (some games add CSS from scripts) → rebuild
    try{new MutationObserver(function(ms){for(var i=0;i<ms.length;i++)for(var j=0;j<ms[i].addedNodes.length;j++){var n=ms[i].addedNodes[j];
      if(n!==tag&&(n.nodeName==='STYLE'||n.nodeName==='LINK')){soon();return;}}}).observe(D.head,{childList:true});}catch(e){}
    window.addEventListener('load',function(){if(H.getAttribute('data-jjtheme')==='light')soon();});
  }
  if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',ready);else ready();
})();
