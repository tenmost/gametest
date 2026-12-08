import { playIntro, wantIntro } from './ui/Intro';
import { inTerritory, buildRaidMap } from './sim/mapData';
import { LocalSession, type Session } from './net/Session';
import { GuestSession, HostSession, OnlineRoom, type GoMsg } from './net/Online';
import { Matchmaker } from './net/Matchmaker';
import { MatchUI } from './ui/MatchUI';
import { RAID } from './sim/config';
import { CloudSync, GUEST_KEY, LocalProfileService, accountKey, chooseProfile, peekProfile } from './meta/ProfileService';
import { type Account, getAccount } from './meta/account';
import type { Profile } from './meta/economy';
import { Lobby } from './ui/Lobby';
import { InputState } from './input/InputState';
import { KeyboardMouse } from './input/KeyboardMouse';
import { TouchControls } from './input/TouchControls';
import { Renderer } from './render/Renderer';
import { prewarmEnvTextures, resolveQuality } from './render/gfx/envTextures';
import { AdaptiveResolution } from './render/AdaptiveResolution';
import { Hud } from './ui/Hud';
import { Hotbar } from './ui/Hotbar';
import { DevTools } from './ui/DevTools';
import { Minimap } from './ui/Minimap';
import { ResultsScreen } from './ui/Results';
import type { Receipt } from './meta/economy';
import { WEAPON_SLOTS } from './sim/inventory';
import { ITEMS } from './sim/items';
import { InventoryUI } from './ui/InventoryUI';
import { lootCardHtml } from './ui/icons';
import { BANDAGE } from './sim/config';
import type { World, PlayerState } from './sim/World';
import { HudEditor } from './ui/HudEditor';
import { prewarmSky } from './render/surroundings/Surroundings';
import { applyHudLayout, sanitizeLayout } from './ui/hudLayout';
import { Sound } from './audio/Sound';
import { AudioDirector } from './audio/AudioDirector';
import { RaidTracker, areaAt, levelInfo } from './meta/tasks';
import { TaskToast } from './ui/TaskToast';
import { Friends } from './meta/friends';

declare const BABYLON: any;
declare const __EXT_V__: string;

/**
 * Auto update (v1.158.2): GitHub Pages lets browsers keep game.html for up to 10 minutes, so a page opened
 * right after a release could still run the old game. Ask version.json (never cached) for the newest
 * Extraction Raid release; if it is newer than this build, reload once with ?u=<version> (a fresh URL).
 * Only from the lobby — never in the middle of a raid.
 */
const BUILD_V = typeof __EXT_V__ !== 'undefined' ? __EXT_V__ : 'dev';
const vnum = (v: string) => v.split('.').map((x) => +x || 0).reduce((a, x) => a * 1000 + x, 0);
async function checkUpdate(canReload: () => boolean) {
  if (BUILD_V === 'dev' || !/^\d/.test(BUILD_V)) return;
  try {
    const j = await (await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })).json();
    const rel = (j.releases as { v: string; game?: string }[]).find((r) => r.game === 'extraction-raid');
    if (!rel || vnum(rel.v) <= vnum(BUILD_V) || !canReload()) return;
    const key = `ext_upd_${rel.v}`;
    if (sessionStorage.getItem(key)) return; // tried once already this session: don't loop
    sessionStorage.setItem(key, '1');
    const u = new URL(location.href); u.searchParams.set('u', rel.v);
    location.replace(u.toString());
  } catch { /* offline / blocked: keep playing this version */ }
}

function boot(acct: { account: Account | null; initial: Profile | null; key: string; cloud: CloudSync | null; note?: string }) {
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  // Touch UI only for touch-first devices (phones/tablets). Hybrids switch automatically on first touch / mouse use.
  const mobile = matchMedia('(hover: none) and (pointer: coarse)').matches;
  document.body.classList.toggle('touch', mobile);

  // ---- Session-wide objects (survive between raids) ----
  const engine = Renderer.createEngine(canvas, mobile);
  const res = new AdaptiveResolution(engine, mobile);
  const input = new InputState();
  const km = new KeyboardMouse(input, canvas);
  const touch = new TouchControls(input);
  touch.show(mobile);
  const hud = new Hud();
  const results = new ResultsScreen();
  const minimap = new Minimap(document.getElementById('minimap')!);
  const taskToast = new TaskToast();
  let tracker: RaidTracker | null = null, trackT = 0;

  const profiles = new LocalProfileService({ key: acct.key, initial: acct.initial });
  if (acct.account) {
    profiles.owner = { name: acct.account.name, cloud: !!acct.cloud?.available };
    if (acct.cloud) {
      const cloud = acct.cloud;
      cloud.svc = profiles;
      profiles.onSave = (_p, important) => cloud.schedule(important);
      cloud.onRemote = () => { applyHud(); if (lobby.visible) lobby.render(); };
      cloud.schedule(true);
      const flush = () => { if (document.visibilityState === 'hidden') cloud.push(); };
      document.addEventListener('visibilitychange', flush);
      window.addEventListener('pagehide', () => cloud.push());
    }
  }
  const friends = acct.account ? new Friends(acct.account.client, acct.account.name) : null;
  if (friends) results.addFriend = async (n) => (await friends.request(n)) === 'accepted' ? '✓ You are friends now' : '✓ Friend request sent';
  const lobby = new Lobby(profiles, friends);
  (window as any).__ui = { lobby, results, profiles }; // test hook
  const gfxQ = new URLSearchParams(location.search).get('gfx'); // testing: ?gfx=low|medium|high
  const quality = () => resolveQuality(gfxQ ?? profiles.get().settings.graphics, mobile);
  // Sound (v1.126.0): all synthesised; the audio context starts on the first click / key / touch.
  const sound = new Sound();
  (window as any).__sound = sound;
  for (const ev of ['pointerdown', 'keydown', 'touchstart'] as const) window.addEventListener(ev, () => sound.unlock(), { capture: true, passive: true });
  let audio: AudioDirector | null = null;
  const applySettings = () => {
    const st = profiles.get().settings;
    sound.setVolume(st.volume ?? 0.8); sound.voicesOn = st.voices !== false;
    input.sens = st.sensitivity;
    document.getElementById('fps')!.style.display = st.showFps ? '' : 'none';
    prewarmEnvTextures(quality()); // paint the warehouse + surroundings textures in idle time while the player is in the lobby
    prewarmSky(quality());
  };
  // Custom touch HUD (positions / sizes / opacity) from the profile; edited in Settings or from the inventory.
  const hudEditor = new HudEditor(touch);
  const applyHud = () => applyHudLayout(sanitizeLayout(profiles.get().settings.hudLayout), touch);
  applyHud();
  const editHud = (after: () => void) => {
    hudEditor.show(sanitizeLayout(profiles.get().settings.hudLayout), (saved) => {
      if (saved) {
        const st = { ...profiles.get().settings };
        if (Object.keys(saved).length) st.hudLayout = saved; else delete st.hudLayout;
        profiles.saveSettings(st);
      }
      applyHud();
      after();
    });
  };
  applySettings();
  lobby.onSettings = applySettings;
  lobby.onCustomizeHud = () => editHud(() => lobby.render());
  lobby.onIntro = () => { playIntro({ volume: profiles.get().settings.volume ?? 0.8 }); };

  // ---- Raid-scoped objects (replaced on every new raid) ----
  let session: (Session & { names?: Map<number, string> }) | null = null, world!: World, me!: PlayerState, renderer: Renderer | null = null;
  let killer: { name: string; lv: number; acc: boolean; me: boolean } | null = null;
  let raidOver = false, resultShownIn = -1, pendingResult: Receipt | null = null, raidId = '';

  const count = (def: string) => world.count(me, def);
  const selectWeapon = (i: number) => { if (world.weaponIn(me, i)) input.weapon = i; };
  const inv = new InventoryUI(() => me, (a) => !!session?.inventoryAction(a), count, selectWeapon);
  // Developer tools only for testers: open the game once with ?dev=1 (remembered on this device), ?dev=0 hides them again.
  const qs = new URLSearchParams(location.search);
  try { if (qs.get('dev') === '1') localStorage.setItem('ext_dev', '1'); if (qs.get('dev') === '0') localStorage.removeItem('ext_dev'); } catch { /* ignore */ }
  let devOn = false; try { devOn = localStorage.getItem('ext_dev') === '1' || /^(localhost|127\.|file)/.test(location.hostname || 'file'); } catch { /* ignore */ }
  const dev = devOn ? new DevTools(() => (session ? world : null), 1) : null;
  if (dev) dev.onLobbyCmd = (cmd) => {
    if (cmd === 'reset') profiles.reset();
    if (cmd === 'gear') profiles.devGive(['bow', 'stone_shooter', 'leather_armor', 'steel_armor', 'steel_helmet']);
    if (lobby.visible) lobby.render();
  };
  if (devOn) (window as any).__dev = { gear: (defs: string[]) => { profiles.devGive(defs); if (lobby.visible) lobby.render(); }, hud: () => hudEditor }; // test hooks
  input.cycleWeapon = (dir) => {
    for (let k = 1; k <= WEAPON_SLOTS.length; k++) {
      const i = (((input.weapon + dir * k) % WEAPON_SLOTS.length) + WEAPON_SLOTS.length) % WEAPON_SLOTS.length;
      if (world.weaponIn(me, i)) { input.weapon = i; return; }
    }
  };
  input.useQuick = (i) => session?.inventoryAction({ type: 'useQuick', index: i });
  // Persistent gameplay hotbar: 1-3 weapons, 4-7 consumables. Tap/click on touch or when the cursor is free.
  const hudBar = new Hotbar(document.body, 'hud-bar', (i) => (i < WEAPON_SLOTS.length ? selectWeapon(i) : input.useQuick(i - WEAPON_SLOTS.length)));
  const isTouch = () => document.body.classList.contains('touch');

  // ---- Online (test): a room of friends; the host's browser runs the raid ----
  let netName = acct.account?.name ?? '';
  if (!netName) { try { netName = localStorage.getItem('ext_net_name') || ''; if (!netName) { netName = `Guest-${Math.floor(1000 + Math.random() * 9000)}`; localStorage.setItem('ext_net_name', netName); } } catch { netName = 'Guest'; } }
  const room = new OnlineRoom(netName);
  const syncRoom = () => { room.level = profiles.owner ? levelInfo(profiles.get().tasks).level : 1; room.acc = !!profiles.owner; };
  syncRoom();
  const mm = new Matchmaker(room);
  const mmUi = new MatchUI(mm);
  lobby.mmHtml = () => mmUi.buttons();
  const mmPaint = () => { if (lobby.visible) lobby.refreshMM(); mmUi.paint(lobby.visible && !session); };
  mm.onUpdate = mmPaint;
  setInterval(mmPaint, 250); // search timer / countdown
  lobby.onOnline = () => { mm.start(); };
  lobby.onCancelOnline = () => { mm.stop(); };
  type Mode = { host?: GoMsg; guest?: GoMsg };

  const startRaid = (mode: Mode = {}) => {
    renderer?.dispose();
    session?.dispose();
    raidId = `raid-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    const r = profiles.startRaid(raidId); // locks the loadout into this raid (server-validated later)
    if (!r.ok) { lobby.show(r.error); return false; }
    // Offline: random free spawn of the six. Online: the host's seats.
    session = mode.host ? new HostSession(room, buildRaidMap(), r.kit!, mode.host)
      : mode.guest ? new GuestSession(room, buildRaidMap(), r.kit!, mode.guest)
      : new LocalSession(buildRaidMap(), r.kit!);
    room.setBusy(!!(mode.host || mode.guest));
    world = session.world;
    me = world.players.get(session.localId)!;
    const names = session.names;
    renderer = new Renderer(engine, world, session.localId, quality(), (id) => names?.get(id) ?? 'Player');
    audio = new AudioDirector(sound, world.map); audio.voices = profiles.get().settings.voices !== false;
    input.reset(); input.yaw = me.yaw; input.pitch = 0; input.weapon = me.active; input.crouch = false;
    touch.releaseAll(); touch.show(isTouch());
    minimap.setWorld(world, me);
    results.hide(); lobby.hide(); mmUi.paint(false);
    raidOver = false; resultShownIn = -1; pendingResult = null; killer = null;
    // Tasks: follow this raid (progress is only saved when you extract). Items you bring in never count as "found".
    const kit = r.kit!;
    tracker = !profiles.owner ? null : new RaidTracker(profiles.get().tasks, [...kit.backpack, ...Object.values(kit.equip)].filter((s) => s?.uid).map((s) => s!.uid!));
    taskToast.clear(); trackT = 0;
    if (r.freeMelee) setTimeout(() => hud.message('No weapon in your loadout: you get a free axe for this raid', 4), 50);
    (window as any).__game = { world, session, input, me, profiles, renderer }; // debug hook for testing
    return true;
  };

  const finishRaid = () => {
    // Settle exactly once through the profile service: keeps or loses gear.
    const outcome = me.status === 'extracted' ? 'extracted' : me.status === 'dead' ? 'dead' : me.deathCause === 'Left the raid' ? 'abandoned' : 'mia';
    const r = profiles.settleRaid({ raidId, outcome, inventory: me.inv, time: me.endedAt, extract: me.extractedAt, facts: tracker?.facts });
    pendingResult = r.receipt ?? null;
    if (pendingResult) (pendingResult as any).killer = me.status === 'dead' ? killer : null;
    syncRoom();
    resultShownIn = 1.2; // short pause so the moment registers
  };

  const backToLobby = () => {
    if (session instanceof HostSession && session.guestsInRaid() > 0
      && !confirm('Your friends are still in the raid. It runs in your game: if you leave now, the raid ends for them and they lose what they carry. Leave anyway?')) return;
    results.hide();
    session?.dispose();
    renderer?.dispose(); renderer = null; session = null; audio = null; sound.hush(); tracker = null; taskToast.clear();
    room.setBusy(false);
    if (room.connected) room.leave(); // a match is one raid; search again for the next one
    if (inv.open) inv.toggle(false);
    touch.show(false);
    lobby.show();
  };

  // Start / resume overlay (needed for pointer lock and fullscreen, which require a tap/click).
  const start = document.getElementById('start')!;
  let playing = false;
  const begin = () => {
    playing = true; start.style.display = 'none';
    if (mobile) {
      const de: any = document.documentElement;
      try { const p = de.requestFullscreen?.({ navigationUI: 'hide' }); p?.then?.(() => (screen.orientation as any)?.lock?.('landscape').catch(() => {})).catch(() => {}); } catch {}
    } else km.requestLock();
  };
  start.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('#leaveRaid')) return; begin(); });
  document.getElementById('leaveRaid')!.addEventListener('click', (e) => {
    e.stopPropagation();
    if (session && me.status === 'alive') { start.style.display = 'none'; playing = true; session.forfeit(); }
  });
  const pause = () => {
    if (raidOver) return;
    playing = false; input.reset();
    start.querySelector('h1')!.textContent = 'Paused';
    start.style.display = 'flex';
  };
  km.onLockLost = pause;
  document.addEventListener('pointerlockchange', () => {
    if (!mobile && playing && !inv.open && !raidOver && !km.locked() && km.lockSupported()) pause();
  });
  results.onContinue = backToLobby;
  lobby.onEnterRaid = async () => { if (mm.active) await mm.stop(); if (room.connected) await room.leave(); if (startRaid()) begin(); };
  // Host: START RAID in the room window. Seats: host = player 1, friends 2-4, all spawning on the same side.
  // Host: countdown over → everyone who made it into the room gets a seat. Host = player 1, the rest 2-4,
  // all spawning on the same side.
  mm.onStartHost = (taken) => {
    if (session) return;
    const ms = room.members.filter((m) => m.key === room.key || (taken.includes(m.key) && !m.busy)).slice(0, 4);
    if (ms.length < 2) { room.leave(); mm.error = 'The other players left. Search again.'; mmPaint(); return; }
    const map = buildRaidMap(), side = Math.random() < 0.5 ? 'north' : 'south';
    const slots = [...map.spawns.filter((s) => s.side === side), ...map.spawns.filter((s) => s.side !== side)].map((s) => s.slot);
    const seats: GoMsg['seats'] = {};
    const order = [room.key, ...ms.map((m) => m.key).filter((k) => k !== room.key)];
    order.forEach((k, i) => { seats[k] = { id: i + 1, slot: slots[i] }; });
    const go: GoMsg = { t: 'go', raid: Math.random().toString(36).slice(2, 10), seed: (Math.random() * 2 ** 31) | 0, dur: RAID.duration, host: room.key, seats };
    if (!startRaid({ host: go })) return;
    clickToPlay(); // started by the timer: mouse lock / full screen need a click
  };
  function clickToPlay() {
    playing = false;
    start.querySelector('h1')!.textContent = 'The raid has started — click to play';
    start.style.display = 'flex';
  }
  // Guest: the host started → join in (a click is needed for mouse lock / full screen).
  room.onGo = (go) => {
    if (session) return; // already in a raid
    mm.stop(false);
    if (!startRaid({ guest: go })) return;
    clickToPlay();
  };

  // Inventory: raid keeps running. PC frees the cursor; touch hides the game buttons.
  let closedByEsc = false;
  inv.onToggle = (open) => {
    input.fire = false; input.aim = false;
    hudBar.el.style.visibility = open ? 'hidden' : 'visible';
    km.uiOpen = open;
    if (open) {
      touch.releaseAll(); touch.show(false);
      if (document.pointerLockElement) document.exitPointerLock();
    } else {
      touch.show(isTouch() && !raidOver);
      if (!isTouch() && playing && !raidOver) { if (closedByEsc) pause(); else km.requestLock(); }
    }
    closedByEsc = false;
  };
  touch.onBag = () => inv.toggle(true);
  inv.onCustomize = () => {
    touch.releaseAll(); touch.show(false); input.reset();
    editHud(() => touch.show(isTouch() && !raidOver && !inv.open));
  };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Backquote') { dev?.key(e.code); return; }
    if (!session || !playing || raidOver) return;
    if (e.code === 'Tab' || e.code === 'KeyI') { e.preventDefault(); if (!e.repeat) inv.toggle(); }
    else if (e.code === 'Escape' && inv.open) { closedByEsc = true; inv.toggle(false); }
    else if (e.code === 'KeyH' && !e.repeat) session.inventoryAction({ type: 'quickHeal' });
    else if (!e.repeat) dev?.key(e.code); // developer-only shortcuts
  });
  // Adapt controls to the input actually being used: touch shows joystick/buttons, mouse/keyboard hides them.
  const setTouchMode = (on: boolean) => {
    if (on === isTouch()) return;
    document.body.classList.toggle('touch', on);
    touch.show(on && !inv.open && !raidOver);
    if (!on) touch.releaseAll();
  };
  window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') setTouchMode(true); }, true);
  // Pointer events report the real device ('mouse' vs 'touch'); compatibility mouse events after a tap are ignored.
  window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && Math.abs(e.movementX) + Math.abs(e.movementY) > 2) setTouchMode(false); });
  window.addEventListener('keydown', (e) => { if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) setTouchMode(false); });
  document.getElementById('bagBtn')!.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (session && playing && !raidOver) inv.toggle(); });

  ['gesturestart', 'gesturechange', 'dblclick'].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault(), { passive: false } as any));

  // The host's game runs the raid for everyone: when its tab is in the background the browser stops drawing
  // frames, so a small worker timer keeps the simulation going (≈20 ticks a second).
  try {
    const wk = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' })));
    let last = performance.now();
    wk.onmessage = () => {
      const now = performance.now(), dt = Math.min(0.25, (now - last) / 1000); last = now;
      if (document.visibilityState === 'hidden' && session instanceof HostSession) session.update(dt, () => input.buildCmd(), () => input.consumed());
    };
  } catch { /* no workers: the raid pauses while the host's tab is hidden */ }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') input.reset(); });
  start.style.display = 'none';
  lobby.show(acct.note ? acct.note : profiles.abandoned ? 'Your last raid was still running when the game closed. It counts as lost; your stash is safe.'
    : profiles.migrated ? 'Loot update: items now have random stats and rarities. Your stats were kept; old items were replaced with a fresh Common axe.' : undefined);

  // Newer version online? Reload from the lobby (at start and every 3 minutes while the lobby is open).
  const upd = () => checkUpdate(() => !session && lobby.visible);
  upd(); setInterval(upd, 180000);

  let workMs = 0;
  engine.runRenderLoop(() => {
    const t0 = performance.now();
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    if (!session || !renderer) return; // in the lobby: nothing to simulate or draw
    const alive = me.status === 'alive';
    km.enabled = playing && alive;
    touch.enabled = playing && !inv.open && !hudEditor.open && alive;
    // Keep the requested weapon slot in step with the server (e.g. after dropping the weapon in hand).
    if (!world.weaponIn(me, input.weapon)) input.weapon = me.active;
    const alpha = session!.update(dt, () => input.buildCmd(), () => input.consumed());

    for (const e of session!.drainEvents()) {
      if ('player' in e && e.player !== session!.localId) continue; // only this player's events
      audio?.event(e, session!.localId, world);
      if (e.type === 'hit' && e.owner === session!.localId) {
        hud.hitMarker(e.zone === 'head');
        renderer!.flashTarget(e.victim);
        const en = world.ai.byId(e.victim);
        const arm = e.absorbed ? ` (armour -${e.absorbed})` : '';
        const critTxt = (e as { crit?: boolean }).crit ? 'CRIT ' : '';
        if (!en) hud.message(e.killed ? `Target down! (${e.zone}, -${e.damage})` : `${critTxt}Hit ${e.zone} -${e.damage}`, e.killed ? 2 : 0.9);
        else if (!e.killed) hud.message(`${critTxt}${en.name}: ${e.zone} -${e.damage}${arm}`, 0.9);
      } else if (e.type === 'respawn') hud.message('Target respawned');
      if (e.type === 'enemyKilled' && e.killer === session!.localId && tracker) { tracker.kill(e.kind ?? '', e.tag); trackT = 0; }
      if (e.type === 'pickup') trackT = Math.min(trackT, 0.15);
      if (e.type === 'playerKilled') {
        const nm = (id: number) => id === session!.localId ? 'You' : ((session as any).names?.get(id) ?? `Player ${id}`);
        const lv = (id: number) => (session as any).info?.get(id)?.lv ?? 1;
        if (e.victim === session!.localId) killer = { name: nm(e.killer), lv: lv(e.killer), acc: !!(session as any).info?.get(e.killer)?.acc, me: false };
        hud.message(`☠ ${nm(e.killer)} [Lv ${lv(e.killer)}] eliminated ${nm(e.victim)}`, 3);
      } else
      if (e.type === 'enemyKilled') hud.message(e.boss ? `${e.name} defeated! Search the body` : `Killed ${e.name}`, e.boss ? 3.5 : 1.6);
      else if (e.type === 'enemyStunned') { const en = world.ai.byId(e.enemy); if (en && Math.hypot(en.pos.x - me.pos.x, en.pos.z - me.pos.z) < 30) hud.message(`${en.name} is stunned: hit it now!`, 1.6); }
      else if (e.type === 'playerHit') {
        const rel = e.from ? Math.atan2(e.from.x - me.pos.x, e.from.z - me.pos.z) - input.yaw : null;
        hud.hurt(e.damage, rel);
        if (e.broke) hud.message(`Your ${ITEMS[e.broke].name.toLowerCase()} broke`, 1.8);
      }
      else if (e.type === 'pickup') hud.message(`Picked up ${ITEMS[e.def].name}${e.qty > 1 ? ` ×${e.qty}` : ''}`, 1.0);
      else if (e.type === 'breakableHit' && e.hits < e.max) hud.message(`Crack! ${e.max - e.hits} more hit${e.max - e.hits > 1 ? 's' : ''}`, 0.9);
      else if (e.type === 'breakableBroken') hud.message(e.count ? `Smashed it open: ${e.count} item${e.count > 1 ? 's' : ''} fell out` : 'Smashed it open: empty', 1.4);
      else if (e.type === 'containerOpened') hud.message(e.count ? `Found ${e.count} item${e.count > 1 ? 's' : ''}` : 'Empty', 1.0);
      else if (e.type === 'spawned') {
        const sp = world.map.spawns[e.slot], exits = world.allowedExtracts(me).map((x) => x.id).join(' / ');
        hud.message(`Spawned ${sp.name} (${sp.side}) · your exits: ${exits}`, 4);
      }
      else if (e.type === 'dropped') hud.message(`Dropped ${ITEMS[e.def].name}${e.qty > 1 ? ` ×${e.qty}` : ''}`, 1.0);
      else if (e.type === 'invFail') hud.message(e.reason, 1.6);
      else if (e.type === 'useStarted') hud.message('Bandaging…', 1.0);
      else if (e.type === 'useCancelled') hud.message(`Bandage cancelled: ${e.reason}`, 1.6);
      else if (e.type === 'healed') hud.message(`+${e.amount} HP`, 1.2);
      else if (e.type === 'hurt') hud.message(`DEV: -${e.damage} HP`, 0.8);
      // extractStarted: the countdown panel itself is the feedback.
      else if (e.type === 'extractCancelled') hud.message(`Extraction ${e.extract} cancelled: ${e.reason}`, 2);
      else if (e.type === 'extractBlocked') hud.message(`Extraction ${e.extract} ${e.reason}`, 2.2);
      else if (e.type === 'raidEnded') {
        if (raidOver) continue;
        raidOver = true;
        hud.message(e.outcome === 'extracted' ? 'Extracted!' : e.outcome === 'dead' ? 'You died' : me.deathCause === 'The host left the raid' ? 'The host left: the raid is over' : me.deathCause === 'Left the raid' ? 'You left the raid' : 'Raid time is up', 2.5);
        if (inv.open) inv.toggle(false);
        touch.releaseAll(); touch.show(false); input.reset();
        finishRaid();
      }
    }
    if (resultShownIn > 0 && (resultShownIn -= dt) <= 0 && pendingResult) {
      if (document.pointerLockElement) document.exitPointerLock();
      results.show(pendingResult);
    }

    audio?.update(world, session!.localId, input.yaw, dt);
    const zoom = renderer!.sync(alpha, input.yaw, input.pitch, dt, input.aim && !inv.open);
    input.lookScale = zoom;
    renderer!.scene.render();
    workMs += (performance.now() - t0 - workMs) * 0.05; // smoothed work time per frame

    res.update(dt);
    hud.stats(res.fps || engine.getFps(), res.percent(), engine.webGLVersion, workMs);
    const weapon = world.activeWeapon(me);
    const ammoDef = world.ammoFor(me);
    const wIt = world.weaponItem(me);
    hud.setWeapon(wIt ? ITEMS[wIt.def].name : 'Unarmed', ammoDef ? world.count(me, ammoDef) : null, ammoDef === 'stones' ? 'Stones' : 'Arrows');
    hud.setHp(me.hp);
    hud.setTimer(world.raidTimeLeft);
    const chips: [string, string][] = [];
    if (me.useT >= 0) chips.push(['heal', `Bandaging ${(BANDAGE.duration - me.useT).toFixed(1)}s`]);
    if (me.crouch) chips.push(['', 'Crouched']);
    if (touch.sprintLocked) chips.push(['sprint', 'Sprint lock']);
    else if (input.sprint && Math.hypot(me.vel.x, me.vel.z) > 5) chips.push(['sprint', 'Sprinting']);
    if (input.aim && weapon) chips.push(['', 'Aiming']);
    if (world.count(me, 'bunker_key')) chips.push(['key', 'Bunker key']);
    hud.setStatus(chips);
    touch.setReload(world.canReload(me));
    touch.setAimAvailable(!!weapon);
    touch.syncToggles();
    touch.setFireLabel(weapon === 'bow' || weapon === 'shooter' ? 'FIRE' : 'ATTACK');
    const it = alive ? world.findInteractable(me) : null;
    hud.setPrompt(it ? it.type === 'breakable' ? `${isTouch() ? 'ATTACK' : 'Click'} to hit · ${it.label}` : `${isTouch() ? 'USE' : '[E]'} ${it.type === 'loot' ? 'Pick up' : 'Search'} ${it.label}` : null);
    const groundSt = it && it.type === 'loot' ? world.loot.find((l) => l.id === it.id)?.item : undefined;
    hud.setLootCard(groundSt && groundSt.stats ? lootCardHtml(groundSt, me.inv.equip) : null, groundSt?.uid ?? '');
    touch.setUse(it && it.type !== 'breakable' ? `${it.type === 'loot' ? 'Pick up' : 'Search'} ${it.label}` : null);
    const used = me.inv.backpack.filter(Boolean).length;
    hud.setCarried(isTouch() ? [] : [`TAB inventory (${used}/${me.inv.backpack.length}) · E interact · H bandage`]);
    hudBar.update(me, count);
    hudBar.el.style.visibility = inv.open || raidOver ? 'hidden' : 'visible';
    hud.setDraw(me.useT >= 0 ? me.useT / BANDAGE.duration : me.draw);
    inv.update();
    // Extraction progress (own zone only).
    const ex = me.extracting ? world.extractInfo(me, world.map.extracts.find((x) => x.id === me.extracting!.id)!) : null;
    // Boss health bar: nearest living boss that is fighting you or very close.
    let boss: { name: string; hp: number; max: number } | null = null, bd = 40;
    for (const en of world.ai.enemies) {
      if (!en.type.boss || en.state === 'dead') continue;
      const d = Math.hypot(en.pos.x - me.pos.x, en.pos.z - me.pos.z);
      // Close by only counts inside his own area (the walls hide him; no bar through the chamber walls).
      const near = d < 18 && (!en.territory || inTerritory(en.territory, me.pos));
      if ((en.engaged || near) && d < bd) { bd = d; boss = { name: en.name, hp: en.hp, max: en.maxHp }; }
    }
    hud.setBoss(boss);
    hud.setExtract(ex ? { id: ex.point.id, progress: ex.progress, remaining: ex.remaining } : null);
    minimap.update(dt);
    hud.update(dt);
    // Task objectives reached in this raid (provisional until extraction).
    if (tracker && alive) {
      if (tracker.visit(areaAt(world.map, me.pos.x, me.pos.z))) trackT = 0;
      if ((trackT -= dt) <= 0) { trackT = 1; taskToast.push(tracker.check(me.inv)); }
    }
    taskToast.update(dt);
  });
  window.addEventListener('resize', () => engine.resize());
  document.getElementById('loading')?.remove();
}

/** Find the joyjoy.gg login and the newest copy of the player's profile before the lobby opens. */
async function prepareProfile() {
  const msg = (t: string) => { const l = document.getElementById('loading'); if (l) l.textContent = t; };
  msg('Checking your joyjoy.gg account…');
  const account = await getAccount();
  if (!account) return { account: null, initial: null, key: GUEST_KEY, cloud: null };
  const key = accountKey(account.uid);
  const local = peekProfile(key);
  const cloud = new CloudSync(account.client, null as any);
  msg(`Loading ${account.name}'s profile…`);
  const remote = await cloud.fetch();
  const ok = remote !== 'missing' && remote !== 'error';
  const pick = chooseProfile(local, ok ? remote.data : null, ok && remote.data ? null : peekProfile(GUEST_KEY));
  const initial = pick.profile;
  let note: string | undefined;
  if (pick.adoptedGuest) {
    note = `Welcome ${account.name}! Your progress on this device is now saved to your joyjoy.gg account.`;
    try { localStorage.removeItem(GUEST_KEY); } catch { /* ignore */ }
  }
  return { account, initial, key, cloud: remote === 'missing' ? null : cloud, note };
}

function waitForBabylon(tries = 0) {
  if (typeof BABYLON !== 'undefined') { prepareProfile().then(boot, () => boot({ account: null, initial: null, key: GUEST_KEY, cloud: null })); return; }
  if (tries > 200) { document.getElementById('loading')!.textContent = 'Could not load Babylon.js. Check your connection and reload.'; return; }
  setTimeout(() => waitForBabylon(tries + 1), 50);
}
// v1.157.0: story intro on the first launch (plays while the account + profile load behind it)
if (wantIntro()) playIntro();
waitForBabylon();
