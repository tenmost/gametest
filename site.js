/* joyjoy.gg SITE CHROME behaviour (v1.80.0): ☰ left menu (desktop: full ⇄ icons-only, saved in localStorage jj_side;
   ≤1100 px: drawer over the page), the active link, and the LOG IN / player-name pill read from the saved login
   (no Supabase client here — it only reads what the account page / games saved). Loaded in <head> on site pages only. */
(function () {
  var D = document, H = D.documentElement, LS = window.localStorage, KEY = 'jj_side';
  function get(k) { try { return LS.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { LS.setItem(k, v); } catch (e) {} }
  var wide = function () { return window.matchMedia('(min-width:1101px)').matches; };
  // before paint: desktop menu = full when saved 'open' (or nothing saved on a big screen), else icons only
  var s = get(KEY);
  if (s === 'mini' || (!s && window.innerWidth < 1500)) H.classList.add('jjMini');

  function toggle() {
    if (wide()) { var mini = H.classList.toggle('jjMini'); set(KEY, mini ? 'mini' : 'open'); }
    else H.classList.toggle('jjDrawer');
    var b = D.getElementById('jjBurger'); if (b) b.setAttribute('aria-expanded', wide() ? String(!H.classList.contains('jjMini')) : String(H.classList.contains('jjDrawer')));
  }
  function close() { H.classList.remove('jjDrawer'); }

  function me() {
    var box = D.getElementById('jjMe'); if (!box) return;
    var u = null;
    try {
      for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (/^sb-.*-auth-token$/.test(k)) { var j = JSON.parse(LS.getItem(k)); u = j && (j.user || (j.currentSession && j.currentSession.user)); if (j && j.refresh_token === undefined && !j.user) u = null; break; } }
    } catch (e) { u = null; }
    if (!u) return;
    var nm = (u.user_metadata && u.user_metadata.username) || (u.email || 'Player').split('@')[0];
    window.jjSetMe(nm);
  }
  window.jjSetMe = function (nm) {
    var box = D.getElementById('jjMe'); if (!box || !nm) return;
    var e = String(nm).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
    box.innerHTML = '<a class="jjWho" href="/account/" title="My account"><span class="jjAv">' + e.charAt(0).toUpperCase() + '</span><span class="jjNm">' + e + '</span></a>';
  };

  function ready() {
    D.body.classList.add('jjHasSide');
    var b = D.getElementById('jjBurger'); if (b) b.addEventListener('click', toggle);
    var sh = D.getElementById('jjShade'); if (sh) sh.addEventListener('click', close);
    D.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    // a link in the drawer that only changes the #hash still closes it
    var side = D.getElementById('jjSide'); if (side) side.addEventListener('click', function (e) { if (e.target.closest('a')) setTimeout(close, 60); });
    // active link: exact page, or the catalog category in the #hash
    var p = location.pathname.replace(/index\.html$/, ''), h = location.hash;
    function mark() {
      h = location.hash;
      D.querySelectorAll('#jjSide a, .jjNav a').forEach(function (a) {
        var u = new URL(a.href, location.href), on = u.pathname === p && (u.hash ? u.hash === h : (p !== '/' || !h || h === '#games' ? !/^#(racing|action|board|puzzle|simulation|online)$/.test(h) : false));
        if (a.closest('.jjNav')) on = u.pathname === p && !u.hash;
        a.classList.toggle('on', on);
      });
    }
    mark(); window.addEventListener('hashchange', mark);
    me();
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', ready); else ready();
})();
