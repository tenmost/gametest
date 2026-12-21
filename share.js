/* joyjoy.gg share pop-ups (v1.230.0, Dainis: "every game needs a share button — something small pops out, you can share or close it").
   Loaded by every game.html: <script src="/share.js?v=1" defer></script>
   Use:  jjShare.pop({icon:'🏆', title:'You won!', desc:'…', stat:'3 – 1', text:'I just … Can you beat me?'})
         jjShare.open({...same})   (opens the share window at once, e.g. from a SHARE button on an end screen)
   Extra (v1.250.0): art = own square picture, tint = its colour, film = function(ctx, seconds, size) that draws the moving picture → a video to share, secs = how long.
   Never forced: the pop-up hides by itself after a few seconds and has a ✕. */
(function () {
  if (window.jjShare) return;
  var NAMES = {
    'four-in-a-row': 'Four in a Row', 'sea-battle': 'Sea Battle', 'dragon-blaze': 'Dragon Blaze', 'stunt-bike': 'Stunt Bike',
    'needle-drop': 'Needle Drop', 'hide-in-the-painting': 'Hide in the Painting', 'moon-ladder-race': 'Moon Ladder Race',
    'cherry-chase': 'Cherry Chase', 'fallscar': 'Fallscar', 'rps-rivals': 'RPS Rivals'
  };
  var slug = (location.pathname.split('/').filter(Boolean)[0] || '').toLowerCase();
  var G = { slug: slug, name: NAMES[slug] || 'joyjoy.gg', url: 'https://www.joyjoy.gg/' + (NAMES[slug] ? slug + '/' : '') };
  var CSS = ''
    + '#jjSp{position:fixed;left:50%;top:max(10px,env(safe-area-inset-top));z-index:99990;transform:translate(-50%,-130%);transition:transform .35s cubic-bezier(.2,1.3,.4,1),opacity .3s;opacity:0;'
    + 'display:flex;align-items:center;gap:10px;width:min(400px,94vw);padding:8px 8px 8px 9px;border-radius:14px;box-sizing:border-box;'
    + 'background:linear-gradient(#2c2142,#1a1330);border:2px solid #ffcf3a;color:#fff;font:600 13px/1.25 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 4px 0 rgba(0,0,0,.35),0 12px 28px rgba(0,0,0,.4);pointer-events:none}'
    + '#jjSp.on{transform:translate(-50%,0);opacity:1}'
    + '#jjSp .ji{flex:none;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;font-size:24px;background:radial-gradient(circle at 35% 30%,#fff0a8,#ffb43a 55%,#c9701a);border:2px solid #fff6cf}'
    + '#jjSp .jb{flex:1;min-width:0}#jjSp .jt{font:400 17px/1.1 "Lilita One",system-ui,sans-serif;letter-spacing:.01em}#jjSp .jd{color:#e8e0ff;font-size:12px;margin-top:2px}'
    + '#jjSp button{pointer-events:auto;border:0;cursor:pointer;font-family:inherit}'
    + '#jjSp .js{flex:none;align-self:stretch;border-radius:10px;padding:0 12px;background:linear-gradient(#ff6fae,#ff3d8b);color:#fff;font:400 15px "Lilita One",system-ui,sans-serif;box-shadow:0 3px 0 #a3104d}'
    + '#jjSp .jx{position:absolute;right:-8px;top:-9px;width:24px;height:24px;border-radius:50%;background:#1a1330;border:2px solid #ffcf3a;color:#ffcf3a;font:800 12px system-ui;line-height:1}'
    + '#jjSw{position:fixed;inset:0;z-index:99991;display:none;align-items:center;justify-content:center;background:rgba(8,5,20,.74);padding:10px;font:600 14px/1.3 system-ui,-apple-system,Segoe UI,sans-serif;color:#fff}'
    + '#jjSw.on{display:flex}'
    + '#jjSw .jw{width:min(540px,96vw);max-height:94vh;overflow:auto;background:linear-gradient(#2c2142,#1a1330);border:2px solid #ffcf3a;border-radius:16px;padding:12px;box-sizing:border-box}'
    + '#jjSw h3{margin:0 0 8px;display:flex;align-items:center;gap:8px;font:400 21px "Lilita One",system-ui,sans-serif;color:#ffcf3a}'
    + '#jjSw h3 button{margin-left:auto}'
    + '#jjSw img{display:block;width:100%;aspect-ratio:1;border-radius:10px;background:#120c22;object-fit:cover}'
    + '#jjSw video,#jjSw canvas{display:block;width:100%;aspect-ratio:1;border-radius:10px;background:#120c22}'
    + '#jjSw .jg>div{min-width:0}#jjSw .jbt{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}'
    + '#jjSw button,#jjSw a{border:1px solid #6d5aa8;border-radius:10px;padding:9px 12px;cursor:pointer;background:#3a2c5c;color:#fff;font:700 14px system-ui,sans-serif;text-decoration:none}'
    + '#jjSw .jm{flex:1 1 100%;background:linear-gradient(#ff6fae,#ff3d8b);border-color:#ffb3d3;font:400 18px "Lilita One",system-ui,sans-serif;padding:11px}'
    + '#jjSw .jn{margin-top:8px;font-size:12.5px;color:#d7cdf5;min-height:1.2em}'
    + '@media (max-height:560px) and (min-width:560px){#jjSw .jw{width:min(780px,96vw)}#jjSw .jg{display:grid;grid-template-columns:min(calc(100vh - 100px),330px) 1fr;gap:12px;align-items:start}#jjSw .jbt{margin-top:0}}';
  var st, pop, win, queue = [], cur = null, timer = 0, recent = {}, blobUrl = '', filmUrl = '', sh = null;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function init() {
    if (st) return;
    st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    pop = document.createElement('div'); pop.id = 'jjSp'; document.body.appendChild(pop);
    win = document.createElement('div'); win.id = 'jjSw'; document.body.appendChild(win);
    ['pointerdown', 'touchstart', 'mousedown'].forEach(function (ev) {
      pop.addEventListener(ev, function (e) { if (e.target.closest('button')) e.stopPropagation(); });
      win.addEventListener(ev, function (e) { e.stopPropagation(); });
    });
    pop.addEventListener('click', function (e) {
      e.stopPropagation();
      if (e.target.closest('.jx')) return hide();
      if (e.target.closest('.js') && cur) { var o = cur; hide(); open(o); }
    });
    win.addEventListener('click', function (e) { e.stopPropagation(); act(e); });
    win.addEventListener('keydown', function (e) { e.stopPropagation(); });
    addEventListener('keydown', function (e) { if (e.key === 'Escape' && win.classList.contains('on')) { e.stopPropagation(); e.preventDefault(); close(); } }, true);
  }
  function hide() { clearTimeout(timer); if (pop) pop.classList.remove('on'); cur = null; setTimeout(next, 450); }
  function next() {
    if (cur || !queue.length || (win && win.classList.contains('on'))) return;
    cur = queue.shift();
    pop.innerHTML = '<div class="ji">' + esc(cur.icon || '🏆') + '</div><div class="jb"><div class="jt">' + esc(cur.title) + '</div>' + (cur.desc ? '<div class="jd">' + esc(cur.desc) + '</div>' : '') + '</div><button class="js">📣 Share</button><button class="jx" aria-label="Close">✕</button>';
    requestAnimationFrame(function () { pop.classList.add('on'); });
    clearTimeout(timer); timer = setTimeout(hide, cur.ms || 6500);
  }
  /** small pop-up with a Share button; the same title is not shown again within 20 s */
  function popUp(o) {
    if (!o || !o.title) return;
    var k = o.title + '|' + (o.desc || ''), now = Date.now();
    if (recent[k] && now - recent[k] < 20000) return; recent[k] = now;
    init(); queue.push(o); next();
  }
  var imgs = {};
  function img(src) { return imgs[src] || (imgs[src] = new Promise(function (ok) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = src; })); }
  /** the square picture card: the game's own picture, its name, the medal, the moment */
  function card(o, raw) { /* raw = give the canvas back, without o.art (the still background of a film) */
    var W = 1080, c = document.createElement('canvas'); c.width = c.height = W;
    var g = c.getContext('2d'); if (!g) return Promise.resolve(null);
    var fonts = (document.fonts && document.fonts.load) ? document.fonts.load('80px "Lilita One"').catch(function () {}) : Promise.resolve();
    return Promise.all([img(o.pic || ('/' + G.slug + '/thumb.jpg')), fonts, o.art && !raw ? img(o.art) : null]).then(function (r) {
      var bg = r[0], F = function (s) { return s + 'px "Lilita One", system-ui, sans-serif'; };
      g.fillStyle = '#1a1330'; g.fillRect(0, 0, W, W);
      if (r[2] || raw) { /* own picture: calm background in its colour (o.tint) */ var bgg = g.createRadialGradient(W / 2, 410, 60, W / 2, 410, 800); bgg.addColorStop(0, o.tint || '#ffb43a'); bgg.addColorStop(.45, '#4a2470'); bgg.addColorStop(1, '#150b28'); g.fillStyle = bgg; g.fillRect(0, 0, W, W); }
      else if (bg) { var s = Math.max(W / bg.width, W / bg.height); g.drawImage(bg, (W - bg.width * s) / 2, (W - bg.height * s) / 2, bg.width * s, bg.height * s); }
      var gr = g.createLinearGradient(0, 0, 0, W); gr.addColorStop(0, 'rgba(14,8,30,.72)'); gr.addColorStop(.3, 'rgba(14,8,30,.25)'); gr.addColorStop(.58, 'rgba(14,8,30,.55)'); gr.addColorStop(1, 'rgba(14,8,30,.95)');
      g.fillStyle = gr; g.fillRect(0, 0, W, W);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      var fit = function (t, max, size) { var z = size; g.font = F(z); while (z > 26 && g.measureText(t).width > max) { z -= 3; g.font = F(z); } };
      var name = G.name.toUpperCase();
      fit(name, W - 120, 96); g.lineWidth = 14; g.strokeStyle = 'rgba(0,0,0,.65)'; g.strokeText(name, W / 2, 100); g.fillStyle = '#ffcf3a'; g.fillText(name, W / 2, 100);
      var art = r[2];
      var cy = 470, glow = g.createRadialGradient(W / 2, cy, 30, W / 2, cy, 240); glow.addColorStop(0, 'rgba(255,210,110,.55)'); glow.addColorStop(1, 'rgba(255,210,110,0)');
      g.fillStyle = glow; g.fillRect(0, cy - 250, W, 500);
      if (raw) { /* the film draws here */ }
      else if (art) g.drawImage(art, W / 2 - 250, 156, 500, 500); /* o.art = a square picture of what the player made, instead of the medal */
      else {
      var m = g.createRadialGradient(W / 2 - 40, cy - 45, 20, W / 2, cy, 130); m.addColorStop(0, '#fff0a8'); m.addColorStop(.55, '#ffb43a'); m.addColorStop(1, '#9c5614');
      g.beginPath(); g.arc(W / 2, cy, 122, 0, Math.PI * 2); g.fillStyle = m; g.fill(); g.lineWidth = 10; g.strokeStyle = '#fff6cf'; g.stroke();
      g.font = '128px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif'; g.fillStyle = '#fff'; g.fillText(o.icon || '🏆', W / 2, cy + 8);
      }
      fit(o.title, W - 110, 90); g.lineWidth = 12; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(o.title, W / 2, 700); g.fillStyle = '#fff'; g.fillText(o.title, W / 2, 700);
      if (o.desc) { g.font = '600 38px system-ui, sans-serif'; var d = o.desc; while (g.measureText(d).width > W - 130 && d.length > 8) d = d.slice(0, -2); if (d !== o.desc) d = d.trimEnd() + '…'; g.fillStyle = '#f1eaff'; g.fillText(d, W / 2, 780); }
      if (o.stat) { fit(o.stat, W - 160, 52); g.fillStyle = '#ffcf3a'; g.fillText(o.stat, W / 2, 852); }
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, W - 132, W, 132); g.fillStyle = '#ff3d8b'; g.fillRect(0, W - 132, W, 5);
      g.textAlign = 'left'; g.font = F(52); var x = 56;
      x = pixLogo(g, x, W - 62, 6);
      g.fillStyle = '#fff'; g.font = '700 30px system-ui, sans-serif'; if (NAMES[G.slug]) g.fillText('/' + G.slug, x + 6, W - 82);
      g.textAlign = 'center'; g.fillStyle = '#d7cdf5'; g.font = '800 26px system-ui, sans-serif'; g.fillText('FREE · PLAY IN YOUR BROWSER · NO DOWNLOAD', W / 2, W - 34);
      if (raw) return c;
      return new Promise(function (ok) { c.toBlob(function (b) { ok(b); }, 'image/png'); });
    }).catch(function () { return null; });
  }
  /** a short silent video of the card with o.film(ctx, seconds, size) moving in the middle (o.secs long); null where the browser can't record */
  function film(o, alive, live) {
    var type = '', T = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    try { if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return Promise.resolve(null); type = T.filter(function (x) { return MediaRecorder.isTypeSupported(x); })[0]; } catch (e) {}
    if (!type) return Promise.resolve(null);
    return card(o, true).then(function (base) {
      if (!base || !alive()) return null;
      var Z = 720, k = Z / 1080, c = document.createElement('canvas'), bg = document.createElement('canvas'); c.width = c.height = bg.width = bg.height = Z; bg.getContext('2d').drawImage(base, 0, 0, Z, Z);
      var g = c.getContext('2d'), secs = o.secs || 5;
      var paint = function (t) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.drawImage(bg, 0, 0); g.save(); g.translate(Z / 2 - 250 * k, 156 * k); o.film(g, t, 500 * k); g.restore(); };
      paint(0); live(c);
      return new Promise(function (ok) {
        var bits = [], rec, stream = c.captureStream(30), t0 = 0, done = false;
        var end = function (b) { if (done) return; done = true; stream.getTracks().forEach(function (q) { q.stop(); }); ok(b); };
        try { rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5000000 }); } catch (e) { return end(null); }
        rec.ondataavailable = function (e) { if (e.data && e.data.size) bits.push(e.data); };
        rec.onerror = function () { end(null); };
        rec.onstop = function () { end(bits.length && alive() ? new Blob(bits, { type: type.split(';')[0] }) : null); };
        var last = 0, t = 0, step = function (now) {
          if (!alive()) { try { rec.stop(); } catch (e) {} return end(null); }
          if (last) t += Math.min(.1, (now - last) / 1000); last = now; /* a hidden tab only pauses the film */
          try { paint(t); } catch (e) { try { rec.stop(); } catch (x) {} return end(null); }
          if (t < secs) requestAnimationFrame(step); else rec.stop();
        };
        rec.start(); requestAnimationFrame(step);
      });
    }).catch(function () { return null; });
  }
  function pixLogo(g, x, bottom, u) { /* joyjoy.gg pixel logo (same 7x7 glyphs as tools/make_logo_icons.py + the site header) */
    var G7 = { J: ['....XXX', '.....XX', '.....XX', '.....XX', 'XX...XX', 'XX...XX', '.XXXXX.'], O: ['..XXX..', '.XX.XX.', 'XX...XX', 'XX...XX', 'XX...XX', '.XX.XX.', '..XXX..'],
      Y: ['XX..XX.', 'XX..XX.', 'XX..XX.', '.XXXX..', '..XX...', '..XX...', '..XX...'], g: ['.......', '.XXXXXX', 'XX...XX', 'XX...XX', '.XXXXXX', '.....XX', '.XXXXX.'], '.': ['.......', '.......', '.......', '.......', '.......', 'XX.....', 'XX.....'] };
    function word(t, x0, s, col, sh) {
      [[sh, Math.max(1, Math.round(s * .5))], [col, 0]].forEach(function (L) {
        var cx = x0; g.fillStyle = L[0];
        for (var i = 0; i < t.length; i++) { var rows = G7[t[i]]; for (var y = 0; y < 7; y++) for (var k = 0; k < 7; k++) if (rows[y][k] === 'X') g.fillRect(cx + k * s + L[1], bottom - (7 - y) * s + L[1], s, s); cx += (t[i] === '.' ? 3 : 8) * s; }
      });
      var w = 0; for (var j = 0; j < t.length; j++) w += (t[j] === '.' ? 3 : 8) * s; return x0 + w;
    }
    var s2 = Math.max(2, Math.round(u * .6));
    var e = word('JOYJOY', x, u, '#ffd23f', '#e8405f');
    return word('.gg', e + u, s2, '#3fd2ff', '#2a2370');
  }
  function note(s) { var n = win && win.querySelector('.jn'); if (n) n.textContent = s; }
  /** the share window: picture card + every way to share */
  function open(o) {
    if (!o) return; init(); hide();
    var url = o.url || G.url, text = (o.text || ('I just played ' + G.name + ' on joyjoy.gg!')) + '\n🎮 Free in your browser — no download.';
    sh = { o: o, url: url, text: text, blob: null };
    var mine = sh, enc = encodeURIComponent;
    win.innerHTML = '<div class="jw"><h3>📣 Share<button data-a="x">✕</button></h3><div class="jg"><img alt=""><div><div class="jbt">'
      + ('share' in navigator ? '<button class="jm" data-a="native">📤 Share…</button>' : '')
      + '<a target="_blank" rel="noopener" style="background:#1877f2;border-color:#1877f2" href="https://www.facebook.com/sharer/sharer.php?u=' + enc(url) + '">Facebook</a>'
      + '<a target="_blank" rel="noopener" style="background:#25d366;border-color:#25d366" href="https://wa.me/?text=' + enc(text + ' ' + url) + '">WhatsApp</a>'
      + '<a target="_blank" rel="noopener" style="background:#111;border-color:#444" href="https://x.com/intent/post?text=' + enc(text) + '&url=' + enc(url) + '">X</a>'
      + '<button data-a="text">📋 Copy text</button><button data-a="link">🔗 Copy link</button><button data-a="save">💾 Save picture</button>' + (o.film ? '<button data-a="film" style="display:none">🎬 Save video</button>' : '')
      + '</div><div class="jn">For Discord and Instagram: save the picture or copy the text and post it there.</div></div></div></div>';
    win.classList.add('on');
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) {}
    if (o.film) { /* the moving version: seen at once while it is being filmed, then it can be shared as a video */
      note('🎬 Filming your animation…');
      film(o, function () { return sh === mine; }, function (c) { if (sh !== mine) return; var im = win.querySelector('img'); if (im) { im.style.display = 'none'; im.parentNode.insertBefore(c, im); } }).then(function (b) {
        if (sh !== mine) return;
        var c = win.querySelector('.jg>canvas'); 
        if (!b) { if (c) { c.remove(); if (blobUrl) win.querySelector('img').style.display = ''; } return note('Save the picture or copy the text and post it anywhere.'); }
        mine.film = b; if (filmUrl) URL.revokeObjectURL(filmUrl); filmUrl = URL.createObjectURL(b);
        var v = document.createElement('video'); v.muted = v.loop = v.autoplay = v.playsInline = true; v.setAttribute('playsinline', ''); v.src = filmUrl; if (c) c.replaceWith(v);
        var p = v.play(); if (p) p.catch(function () {});
        win.querySelector('[data-a="film"]').style.display = ''; var n = win.querySelector('[data-a="native"]'); if (n) n.textContent = '📤 Share video…';
        note('🎬 Video ready! Share it, or save it and post it on WhatsApp, Discord, TikTok…');
      });
    }
    card(o).then(function (b) {
      if (sh !== mine) return;
      mine.blob = b; if (blobUrl) URL.revokeObjectURL(blobUrl); blobUrl = b ? URL.createObjectURL(b) : '';
      var im = win.querySelector('img'); if (blobUrl) im.src = blobUrl; else im.style.display = 'none';
    });
    if (window.jjShareOpened) try { window.jjShareOpened(); } catch (e) {}
  }
  function close() { win.classList.remove('on'); sh = null; setTimeout(next, 300); if (window.jjShareClosed) try { window.jjShareClosed(); } catch (e) {} }
  function copy(t, ok) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { note(ok); }, function () { window.prompt('Copy this:', t); }); }
  function act(e) {
    var t = e.target;
    if (t === win || t.closest('[data-a="x"]')) return close();
    var a = t.closest('[data-a]'); if (!a || !sh) return;
    var k = a.getAttribute('data-a'), s = sh;
    if (k === 'native') {
      var data = { title: G.name, text: s.text, url: s.url };
      try {
        var v = s.film ? new File([s.film], G.slug + '-joyjoy.' + (/mp4/.test(s.film.type) ? 'mp4' : 'webm'), { type: s.film.type }) : null;
        var f = s.blob ? new File([s.blob], G.slug + '-joyjoy.png', { type: 'image/png' }) : null;
        if (v && navigator.canShare && navigator.canShare({ files: [v] })) data.files = [v];
        else if (f && navigator.canShare && navigator.canShare({ files: [f] })) data.files = [f];
      } catch (er) {}
      navigator.share(data).catch(function (er) { if (er && er.name !== 'AbortError') note('Sharing did not work here — copy the text or save the picture instead.'); });
    } else if (k === 'text') copy(s.text + ' ' + s.url, 'Text copied — paste it anywhere.');
    else if (k === 'link') copy(s.url, 'Link copied.');
    else if (k === 'film') {
      if (!s.film) return;
      var m = document.createElement('a'); m.href = filmUrl; m.download = G.slug + '-joyjoy.' + (/mp4/.test(s.film.type) ? 'mp4' : 'webm'); document.body.appendChild(m); m.click(); m.remove();
      note('Video saved — send it to your friends or post it anywhere you like.');
    } else if (k === 'save') {
      if (!blobUrl) return note('The picture is still being made — try again in a second.');
      var l = document.createElement('a'); l.href = blobUrl; l.download = G.slug + '-joyjoy.png'; document.body.appendChild(l); l.click(); l.remove();
      note('Picture saved — post it on Instagram, Discord or anywhere you like.');
    }
  }
  window.jjShare = { pop: popUp, open: open, game: G, card: card, get busy() { return !!(win && win.classList.contains('on')); } };
})();
