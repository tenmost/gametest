// BroadcastChannel mock of the supabase-js realtime bits the game uses.
export function createClient() {
  return {
    channel(name, opts) {
      const key = opts?.config?.presence?.key ?? Math.random().toString(36).slice(2);
      const bc = new BroadcastChannel('mock-' + name);
      const handlers = []; let mine = null; const others = new Map(); let alive = true;
      const fire = (type, ev, payload) => handlers.filter(h => h.type === type && h.ev === ev).forEach(h => h.cb(payload));
      const state = () => { const s = {}; if (mine) s[key] = [mine]; for (const [k, v] of others) s[k] = [v.m]; return s; };
      bc.onmessage = (e) => {
        const d = e.data; if (!alive) return;
        if (d.k === 'b') fire('broadcast', d.event, { payload: d.payload });
        else if (d.k === 'p') { const had = others.has(d.key); others.set(d.key, { m: d.m, at: Date.now() }); if ((!had || d.hi) && mine) bc.postMessage({ k: 'p', key, m: mine }); fire('presence', 'sync', {}); }
        else if (d.k === 'u') { if (others.delete(d.key)) { fire('presence', 'leave', { key: d.key }); fire('presence', 'sync', {}); } }
      };
      const ch = {
        on(type, f, cb) { handlers.push({ type, ev: f.event, cb }); return ch; },
        subscribe(cb) { setTimeout(() => cb('SUBSCRIBED'), 50); return ch; },
        async track(m) { const hi = !mine; mine = m; bc.postMessage({ k: 'p', key, m, hi }); fire('presence', 'sync', {}); return 'ok'; }, // hi = just joined: like the real server, everyone's presence comes back
        async untrack() { mine = null; bc.postMessage({ k: 'u', key }); },
        presenceState: state,
        send(msg) { bc.postMessage({ k: 'b', event: msg.event, payload: JSON.parse(JSON.stringify(msg.payload)) }); window.__sent = (window.__sent || 0) + 1; window.__bytes = (window.__bytes || 0) + JSON.stringify(msg.payload).length; return Promise.resolve('ok'); },
        _close() { alive = false; bc.postMessage({ k: 'u', key }); bc.close(); },
      };
      return ch;
    },
    async removeChannel(ch) { ch._close(); },
  };
}
