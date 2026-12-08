import { startDomI18n, t as tr } from './i18n';
startDomI18n();
import { playIntro, wantIntro } from './ui/Intro';
import { inTerritory, buildRaidMap } from './sim/mapData';
import { LocalSession, type Session } from './net/Session';
import { GuestSession, HostSession, MAX_ONLINE, OnlineRoom, newCode, type GoMsg } from './net/Online';
import { Matchmaker } from './net/Matchmaker';
import { MatchUI } from './ui/MatchUI';
import { Party } from './net/Party';
import { PartyUI } from './ui/PartyUI';
import { PartyChat } from './ui/PartyChat';
import { RAID } from './sim/config';
import { CloudSync, GUEST_KEY, LocalProfileService, accountKey, chooseProfile, peekProfile } from './meta/ProfileService';
import { type Account, getAccount } from './meta/account';
import { DungeonRun, type DgId } from './meta/dungeonBoard';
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
import { BANDAGE, BOLAS } from './sim/config';
import type { World, PlayerState } from './sim/World';
import { HudEditor } from './ui/HudEditor';
import { prewarmSky } from './render/surroundings/Surroundings';
import { applyHudLayout, sanitizeLayout } from './ui/hudLayout';
import { Sound } from './audio/Sound';
import { AudioDirector } from './audio/AudioDirector';
import { RaidTracker, areaAt, levelInfo, questSpawns, type WeaponClass } from './meta/tasks';
import { spotsAt } from './sim/areas';
import { TaskToast, TaskTracker } from './ui/TaskToast';
import { ClueCard } from './ui/ClueCard';
import { Friends } from './meta/friends';
import { RaidLoading } from './ui/RaidLoading';
import { DIFF_COL, DUNGEONS, dungeonByClue } from './sim/dungeons';
import * as Inv from './sim/inventory';
import type { Inventory } from './sim/inventory';
import { FS_ICON, PAD_ICON, fsUseful, isFullscreen, onFullscreen, toggleFullscreen } from './ui/fullscreen';
import { StartScreen, loadImage } from './ui/StartScreen';
import { pausePreview, previewReady } from './render/Preview';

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
async function newerVersion(): Promise<string | null> {
  if (BUILD_V === 'dev' || !/^\d/.test(BUILD_V)) return null;
  try {
    const j = await (await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })).json();
    const rel = (j.releases as { v: string; game?: string }[]).find((r) => r.game === 'extraction-raid');
    return rel && vnum(rel.v) > vnum(BUILD_V) ? rel.v : null;
  } catch { return null; } // offline / blocked: keep playing this version
}
function reloadTo(v: string) {
  const key = `ext_upd_${v}`;
  if (sessionStorage.getItem(key)) return false; // tried once already this session: don't loop
  sessionStorage.setItem(key, '1');
  const u = new URL(location.href); u.searchParams.set('u', v);
  location.replace(u.toString());
  return true;
}
/** v1.177.0 (Dainis: "it showed me the loading screen a couple of times while I sat in the lobby"): only the
 *  START screen reloads by itself. Later a new version shows a banner with a RELOAD button instead, and only
 *  reloads alone while the tab is hidden (nobody is looking). */
async function checkUpdate(canReload: () => boolean) {
  const v = await newerVersion();
  if (!v || !canReload()) return;
  if (document.hidden) { reloadTo(v); return; }
  let bar = document.getElementById('updBar');
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'updBar';
    bar.innerHTML = `<span>🆕 A new version of the game is ready</span><button type="button">↻ Reload</button><button type="button" class="x" aria-label="Later">✕</button>`;
    bar.querySelector('button')!.addEventListener('click', () => { sessionStorage.removeItem(`ext_upd_${v}`); reloadTo(v); });
    bar.querySelector('.x')!.addEventListener('click', () => bar!.remove());
    document.body.appendChild(bar);
  }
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
  const taskTrack = new TaskTracker();
  const clueCard = new ClueCard();
  let tracker: RaidTracker | null = null, trackT = 0, hotAt = -1;
  let dgRun: DungeonRun | null = null; // server-timed dungeon run (logged in only)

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
    sound.setVolume(st.volume ?? 0.8); sound.setMusicVolume(st.music ?? 0.8); sound.voicesOn = st.voices !== false;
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
  lobby.onIntro = () => { playIntro({ volume: profiles.get().settings.music ?? 0.8 }); };

  // ---- Raid-scoped objects (replaced on every new raid) ----
  let session: (Session & { names?: Map<number, string> }) | null = null, world!: World, me!: PlayerState, renderer: Renderer | null = null;
  let killer: { name: string; lv: number; acc: boolean; me: boolean } | null = null;
  let raidOver = false, pendingResult: Receipt | null = null, raidId = '';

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
    if (cmd === 'gear') profiles.devGive(['bow', 'stone_shooter', 'leather_armor', 'steel_armor', 'steel_helmet', 'box_armor', 'box_weapon', 'box_ammo', 'box_med', 'box_scrap']);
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
  const mmPaint = () => { if (lobby.visible) lobby.refreshMM(); mmUi.paint(lobby.visible && phase === 'lobby'); };
  mm.onUpdate = mmPaint;
  setInterval(mmPaint, 250); // search timer / countdown
  lobby.onOnline = () => { if (party.inParty && !party.isLeader) { lobby.toast(`${party.leaderName()} starts the raid for the party`, 3000); return; } if (bgHost) { lobby.toast('Your friends are still in your last raid. Wait until they finish, or start an offline raid.', 4000); return; } mm.start(); };
  lobby.onCancelOnline = () => { mm.stop(); };
  // ---- Party (v1.200.0): invite friends or random players in the camp; the leader searches for everyone ----
  const party = new Party(room);
  mmUi.party = party;
  mm.party = () => party.others();
  party.mmState = () => ({ st: partyLaunch ? 'host' : mm.state, since: mm.since, left: mm.left, n: mm.members.length, low: mm.low, code: room.connected && (mm.state === 'host' || mm.state === 'match' || mm.launching || partyLaunch || phase !== 'lobby') ? room.code : '' });
  // v1.201.0: while the raid is starting / running the members must stay in the room — before, the leader sent
  // code '' the moment the countdown ended (search stopped), the members left the room and never got the start.
  party.onNote = (t) => { if (phase === 'lobby') lobby.toast(t, 3200); };
  // Member: follow the leader into its raid room (or out of it when the search goes back / stops).
  party.onFollow = async (code) => {
    if (phase !== 'lobby' || bgHost) return;
    if (!code) { if (room.connected) await room.leave(); return; }
    if (room.connected && room.code === code) return;
    if (mm.active) await mm.stop();
    const err = await room.join(code, false);
    if (err && phase === 'lobby') lobby.toast(err, 3500);
  };
  // v1.201.0 (Dainis): PARTY RAID = the leader starts a raid with only the party, no matchmaking. The leader opens a
  // room, the members follow it (party mirror code), and once everyone is in, the normal host start runs.
  let partyLaunch = false;
  const startPartyRaid = async () => {
    if (partyLaunch || phase !== 'lobby' || !party.inParty || !party.isLeader) return;
    if (bgHost) { lobby.toast('Your friends are still in your last raid. Wait until they finish, or start an offline raid.', 4000); return; }
    partyLaunch = true; mm.error = '';
    const done = (msg = '') => { partyLaunch = false; mmUi.partyWait = ''; if (msg) { mm.error = msg; if (room.connected && phase === 'lobby') room.leave(); } mmPaint(); };
    try {
      if (mm.active) await mm.stop();
      if (room.connected) await room.leave();
      mmUi.partyWait = 'Opening the raid…'; mmPaint();
      const err = await room.join(newCode(), true);
      if (err) { done(err); return; }
      const others = party.others(), t0 = Date.now();
      while (Date.now() - t0 < 15000) {
        if (phase !== 'lobby' || !party.inParty) { done(); return; }
        const here = new Set(room.members.map((m) => m.key));
        const n = others.filter((k) => here.has(k)).length;
        mmUi.partyWait = `Waiting for your party ${n + 1}/${others.length + 1}`; mmPaint();
        if (n === others.length) break;
        await new Promise((r) => setTimeout(r, 400));
      }
      const here = new Set(room.members.map((m) => m.key)), came = others.filter((k) => here.has(k));
      if (!came.length) { done('Your party could not join. Try again.'); return; }
      const keys = [room.key, ...came];
      mm.onStartHost(keys, [keys]);
      done(phase === 'lobby' ? 'The raid could not start. Try again.' : '');
    } catch { done('The raid could not start. Try again.'); }
  };
  const partyUi = new PartyUI(party, () => phase === 'lobby' && lobby.visible);
  partyUi.onAccept = () => { if (mm.active) mm.stop(); };
  lobby.onParty = (act) => {
    if (act === 'party-leave') { party.leave(); if (room.connected && phase === 'lobby') room.leave(); mmPaint(); return; }
    if (act === 'party-raid') { startPartyRaid(); return; }
    if (!party.connected) party.connect();
    partyUi.show();
  };
  party.onUpdate = () => { partyUi.paint(); };
  setInterval(() => {
    party.setStatus(phase !== 'lobby' ? 'raid' : mm.active || (party.inParty && !party.isLeader && party.mirror && party.mirror.st !== 'idle') ? 'search' : 'camp');
    partyUi.paint();
  }, 500);
  party.connect();
  const partyChat = new PartyChat();
  /** v1.200.0: who is in my party in this raid (only they show on my minimap and get my quick-chat lines). */
  const setParty = (go: GoMsg | null) => {
    const ids = new Set<number>();
    if (go?.pl && session) {
      const lead = go.pl[room.key];
      for (const [k, st] of Object.entries(go.seats)) if (k !== room.key && lead && go.pl[k] === lead) ids.add(st.id);
    }
    minimap.party = ids;
    partyChat.enable(ids.size > 0);
    room.onChat = ids.size ? (m) => {
      const id = Math.round(+m.id);
      if (!ids.has(id) || phase !== 'play') return;
      partyChat.show((session as any)?.names?.get(id) ?? 'Party', Math.round(+m.i));
      if (Number.isFinite(+m.x) && Number.isFinite(+m.z)) minimap.ping(+m.x, +m.z);
    } : null;
    partyChat.onSend = (i) => {
      if (!session || phase !== 'play') return;
      room.send({ t: 'pc', id: session.localId, i, x: Math.round(me.pos.x * 10) / 10, z: Math.round(me.pos.z * 10) / 10 });
      partyChat.show(room.name, i);
      minimap.ping(me.pos.x, me.pos.z);
    };
  };
  type Mode = { host?: GoMsg; guest?: GoMsg };
  // ---- Raid lifecycle (v1.161.0) ----
  // lobby → loading (ENTERING RAID screen; nothing runs) → play → ending → teardown → lobby.
  // A host whose friends are still in the raid keeps it running in the background (bgHost, no rendering).
  let phase: 'lobby' | 'loading' | 'play' | 'ending' = 'lobby';
  let bgHost: HostSession | null = null;
  let gen = 0;
  const loading = new RaidLoading();
  const frame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

  /** The host left its old raid for good: end it for the friends still inside. */
  const stopBgHost = (ask: boolean) => {
    if (!bgHost) return true;
    if (ask && bgHost.guestsInRaid() > 0 && !confirm(tr('Your friends are still in your last raid. It runs in your game: if you start a new one, that raid ends for them and they lose what they carry. Continue?'))) return false;
    bgHost.dispose(); bgHost = null;
    room.setBusy(false);
    if (room.connected) room.leave();
    return true;
  };

  /** Throw the finished (or failed) raid away completely. Keeps shared caches (textures, sounds, engine). */
  const teardown = () => {
    partyChat.enable(false); room.onChat = null;
    if (session instanceof HostSession && session.guestsInRaid() > 0) {
      bgHost = session; // friends still playing: the simulation keeps running for them (no drawing)
      lobby.toast('Your friends are still in the raid: it keeps running for them until they finish.', 5000);
    } else session?.dispose();
    renderer?.dispose();
    renderer = null; session = null; audio = null; tracker = null; dgRun = null;
    sound.hush(); // wind + every raid sound stop at once
    taskToast.clear(); taskTrack.set(null); clueCard.hide(); minimap.clear(); hud.setDungeon(null); hud.setExtract(null);
    if (inv.open) inv.toggle(false);
    touch.releaseAll(); touch.show(false); input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    playing = false; start.style.display = 'none';
    delete (window as any).__game;
    (world as any) = undefined; (me as any) = undefined;
    phase = 'lobby';
    if (!bgHost) { room.setBusy(false); if (room.connected) room.leave(); } // a match is one raid; search again for the next one
  };

  /** Build everything for the session's world before anyone can play it: 3D scene, shaders, sounds, minimap. */
  const prepareWorld = async (step: (p: number, t: string) => Promise<void>) => {
    world = session!.world;
    me = world.players.get(session!.localId)!;
    const names = session!.names;
    await step(0.32, 'Building the world…');
    renderer = new Renderer(engine, world, session!.localId, quality(), (id) => names?.get(id) ?? 'Player');
    await step(0.5, 'Preparing textures and lights…');
    await Promise.race([renderer.scene.whenReadyAsync(), wait(9000)]);
    // Draw a few frames looking all round so every shader is compiled before the raid starts (no freeze, no pop-in).
    for (let i = 0; i < 4; i++) {
      await step(0.6 + i * 0.06, 'Compiling shaders…');
      renderer.sync(0, me.yaw + (i * Math.PI) / 2, 0, 1 / 60);
      renderer.scene.render();
    }
    await step(0.86, 'Loading sounds…');
    await sound.ready(3000);
    audio = new AudioDirector(sound, world.map); audio.voices = profiles.get().settings.voices !== false;
    input.reset(); input.yaw = me.yaw; input.pitch = 0; input.weapon = me.active; input.crouch = false;
    touch.releaseAll(); touch.show(false);
    minimap.setWorld(world, me);
  };

  /**
   * Dungeon transfer (v1.162.0): the player walked into a hidden entrance with its clue. The main raid is closed for
   * this player (a host with friends keeps it running for them), the dungeon is built behind its own loading screen and
   * the player arrives with the same health and everything they carry (the clue is used up). Same raid in the profile:
   * nothing is settled until the dungeon ends; task progress follows along and still needs an extraction.
   */
  const enterDungeon = async (id: string) => {
    const d = DUNGEONS[id];
    if (!d || phase !== 'play' || !me) return;
    const my = ++gen;
    phase = 'loading'; km.enabled = false; touch.enabled = false;
    const kit: Inventory = JSON.parse(JSON.stringify(me.inv));
    Inv.remove(kit, d.clue, 1); // the note is used up by the transfer
    if (me.perma?.length) kit.perma = [...me.perma]; // permanent unlocks stay with you
    if (profiles.owner) { const qs = questSpawns(profiles.get().tasks).filter((q) => q.where.includes(`dungeon:${id}`)); if (qs.length) kit.quests = qs; } // v1.196.0
    if (tracker) { tracker.facts.time = world.elapsed; tracker.facts.left = world.raidTimeLeft; }
    const hp = me.hp, tr = tracker;
    tr?.event(`enter:${id}`);
    if (inv.open) inv.toggle(false);
    touch.releaseAll(); touch.show(false); input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    loading.showDungeon(d.name, d.tagline, d.pic, d.diff, DIFF_COL[d.diff]);
    await frame();
    teardown(); // the district is gone for this player (sounds, AI, timers, scene, network)
    phase = 'loading'; tracker = tr;
    const step = async (p: number, t: string) => { loading.set(p, t); await frame(); if (my !== gen) throw new Error('cancelled'); };
    try {
      await step(0.1, d.loadLines[0]);
      const map = d.buildMap();
      await step(0.2, d.loadLines[1]);
      session = new LocalSession(map, kit, 0, d.duration);
      await prepareWorld(step);
      partyChat.enable(false); // a dungeon is one player only
      me.hp = hp; // same health as when you walked in
      raidOver = false; pendingResult = null; killer = null; taskToast.clear(); taskTrack.set(null); trackT = 0;
      (window as any).__game = { world, session, input, me, profiles, renderer };
      await step(1, 'Ready');
      await loading.minTime();
      if (my !== gen) return;
      await loading.ready();
      if (my !== gen) return;
      loading.hide();
      phase = 'play';
      dgRun = acct.account ? new DungeonRun(acct.account.client, id as DgId) : null; // the server's clock starts now
      begin(); touch.show(isTouch());
      hud.message(`${d.name}: eliminate every ${d.foes} and ${d.boss}`, 4);
    } catch (err) {
      if (my !== gen) return;
      if (me && me.status === 'alive') session?.forfeit();
      if (session && me) finishRaid();
      teardown(); loading.hide();
      lobby.show(`The ${d.name} could not load. The raid counts as lost.`);
      console.error(err);
    }
  };

  const enterRaid = async (mode: Mode = {}) => {
    if (phase !== 'lobby') return false;
    if (!stopBgHost(!mode.host && !mode.guest)) return false;
    const my = ++gen;
    phase = 'loading'; km.enabled = false; touch.enabled = false;
    raidId = `raid-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    const r = profiles.startRaid(raidId); // locks the loadout into this raid (server-validated later)
    if (!r.ok) { phase = 'lobby'; lobby.show(r.error); if (mode.host || mode.guest) room.leave(); return false; }
    if (!profiles.owner) delete r.kit!.quests; // guests play no tasks: no courier items for them
    hotAt = -1;
    results.hide(); mmUi.paint(false);
    loading.show(); lobby.hide();
    const step = async (p: number, t: string) => { loading.set(p, t); await frame(); if (my !== gen) throw new Error('cancelled'); };
    try {
      await step(0.05, 'Packing your gear…');
      await step(0.12, 'Building the map…');
      const map = buildRaidMap();
      await step(0.2, 'Spawning enemies and loot…');
      session = mode.host ? new HostSession(room, map, r.kit!, mode.host)
        : mode.guest ? new GuestSession(room, map, r.kit!, mode.guest, true)
        : new LocalSession(map, r.kit!);
      room.setBusy(!!(mode.host || mode.guest));
      await prepareWorld(step);
      raidOver = false; pendingResult = null; killer = null;
      setParty(mode.host ?? mode.guest ?? null);
      // Tasks: follow this raid (progress is only saved when you extract). Items you bring in never count as "found".
      const kit = r.kit!;
      tracker = !profiles.owner ? null : new RaidTracker(profiles.get().tasks, [...kit.backpack, ...Object.values(kit.equip)].filter((s) => s?.uid).map((s) => s!.uid!));
      taskToast.clear(); taskTrack.set(null); trackT = 0;
      (window as any).__game = { world, session, input, me, profiles, renderer }; // debug hook for testing
      // Online: everyone starts together.
      if (session instanceof HostSession) {
        const hs = session, t0 = performance.now();
        let last = t0;
        while (!hs.allJoined() && performance.now() - t0 < 25000) {
          const now = performance.now(); hs.waitTick((now - last) / 1000); last = now;
          await step(0.92, 'Waiting for the other players to load…');
          await wait(100);
        }
      } else if (session instanceof GuestSession) {
        const gs = session, t0 = performance.now();
        gs.ready();
        let last = t0;
        while (!gs.isJoined && !gs.isHostGone && performance.now() - t0 < 25000) {
          const now = performance.now();
          gs.update((now - last) / 1000, () => input.buildCmd(), () => input.consumed()); last = now;
          gs.drainEvents();
          await step(0.92, 'Syncing with the host…');
          await wait(100);
        }
        if (gs.isHostGone || !gs.isJoined) throw new Error('The host could not start the raid. Search again.');
      }
      await step(1, 'Ready');
      await loading.minTime();
      if (my !== gen) return false;
      if (!mode.host && !mode.guest) await loading.ready(); // the click/tap also unlocks mouse lock + full screen
      if (my !== gen) return false;
      loading.hide();
      phase = 'play';
      if (r.freeMelee) setTimeout(() => hud.message('No weapon in your loadout: you get a free axe for this raid', 4), 50);
      if (mode.host || mode.guest) clickToPlay(); // everyone has loaded: the raid runs now; a click gives mouse lock / full screen
      else { begin(); touch.show(isTouch()); }
      return true;
    } catch (err) {
      if (my !== gen) return false;
      const msg = err instanceof Error && err.message !== 'cancelled' ? err.message : '';
      if (me && me.status === 'alive') session?.forfeit(); // never leave a half-started raid open
      if (session && me) finishRaid();
      teardown(); loading.hide();
      lobby.show(msg || 'The raid could not start. Please try again.');
      console.error(err);
      return false;
    }
  };

  const finishRaid = () => {
    // Settle exactly once through the profile service: keeps or loses gear.
    const outcome = me.status === 'extracted' ? 'extracted' : me.status === 'dead' ? 'dead' : me.deathCause === 'Left the raid' ? 'abandoned' : 'mia';
    const r = profiles.settleRaid({ raidId, outcome, inventory: me.inv, time: me.endedAt, extract: me.extractedAt, facts: tracker?.facts });
    pendingResult = r.receipt ?? null;
    if (pendingResult) (pendingResult as any).killer = me.status === 'dead' ? killer : null;
    syncRoom();
  };

  /** The raid is over for this player: stop it and go back to the lobby (with the results card on top). */
  const endRaid = async (outcome: string) => {
    phase = 'ending';
    if (inv.open) inv.toggle(false);
    touch.releaseAll(); touch.show(false); input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    if (outcome === 'extracted' && world.map.dungeon) tracker?.event(`extract:${world.map.dungeon.id}`); // Task #11
    if (outcome === 'extracted' && tracker) { // v1.196.0: how the raid ended (side tasks)
      const f = tracker.facts;
      f.hp = Math.round(me.hp);
      if (world.map.dungeon) f.dg = { id: world.map.dungeon.id, t: world.elapsed };
      else {
        f.time = world.elapsed; f.left = world.raidTimeLeft;
        const ex = world.map.extracts.find((x) => x.id === me.extractedAt);
        if (ex) { f.exit = ex.id; f.exitType = ex.type; tracker.event(`exitType:${ex.type}`); }
      }
      if (hotAt >= 0) f.hot = (world.map.dungeon ? Infinity : world.elapsed - hotAt);
    }
    const dgName = world.map.dungeon ? DUNGEONS[world.map.dungeon.id]?.name ?? 'Dungeon' : '';
    const runP = outcome === 'extracted' && world.map.dungeon && dgRun ? dgRun.finish() : null; // the server stops the clock
    dgRun = null;
    finishRaid();
    audio = null; sound.hush();
    const receipt = pendingResult;
    if (outcome === 'extracted') {
      loading.showReturn();
      loading.set(0.15, 'Saving your loot…');
      teardown(); // the raid is gone the moment the return screen covers it
      await wait(500);
      loading.set(0.55, tracker || profiles.owner ? 'Confirming task progress…' : 'Putting your gear in the stash…');
      const [, , dg] = await Promise.all([acct.cloud?.waitIdle(5000), wait(900), runP ? Promise.race([runP, wait(5000).then(() => null)]) : null]);
      if (receipt && dg) (receipt as any).dgRun = { ...dg, name: dgName };
      loading.set(1, 'Done');
      await loading.minTime(1800);
      lobby.open('stash'); lobby.show();
      loading.hide();
    } else {
      await wait(1300); // short pause so the moment registers (the frozen raid stays on screen, silent)
      teardown();
      lobby.show();
    }
    if (receipt) results.show(receipt);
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
  results.onContinue = () => results.hide();
  lobby.onEnterRaid = async () => {
    if (phase !== 'lobby' || !stopBgHost(true)) return;
    if (mm.active) await mm.stop(); if (room.connected) await room.leave();
    await enterRaid();
  };
  // Host: START RAID in the room window. Seats: host = player 1, friends 2-6, all spawning on the same side.
  // Host: countdown over → everyone who made it into the room gets a seat. Host = player 1, the rest 2-6,
  // all spawning on the same side.
  mm.onStartHost = (taken, units) => {
    if (phase !== 'lobby' || bgHost) return;
    const ms = room.members.filter((m) => m.key === room.key || (taken.includes(m.key) && !m.busy)).slice(0, MAX_ONLINE);
    if (ms.length < 2) { room.leave(); mm.error = 'The other players left. Search again.'; mmPaint(); return; }
    const map = buildRaidMap(), side = Math.random() < 0.5 ? 'north' : 'south';
    // v1.200.0: each party gets one side of the map together (my party on side A, the others where they fit).
    const here = new Set(ms.map((m) => m.key));
    const groups = (units.length ? units : [[room.key]]).map((u) => u.filter((k) => here.has(k))).filter((u) => u.length);
    for (const k of here) if (!groups.some((u) => u.includes(k))) groups.push([k]);
    const sideA = map.spawns.filter((s) => s.side === side).map((s) => s.slot), sideB = map.spawns.filter((s) => s.side !== side).map((s) => s.slot);
    const seats: GoMsg['seats'] = {}, pl: Record<string, string> = {};
    let id = 1;
    const place = (u: string[]) => {
      const pool = u[0] === room.key ? sideA : sideB.length >= u.length ? sideB : sideA.length >= u.length ? sideA : sideB.length ? sideB : sideA;
      for (const k of u) { const slot = pool.shift() ?? sideA.shift() ?? sideB.shift(); if (slot === undefined) continue; seats[k] = { id: id++, slot }; pl[k] = u[0]; }
    };
    place(groups.find((u) => u[0] === room.key) ?? [room.key]);
    for (const u of groups.filter((u) => u[0] !== room.key).sort((a, b) => b.length - a.length)) place(u);
    const go: GoMsg = { t: 'go', raid: Math.random().toString(36).slice(2, 10), seed: (Math.random() * 2 ** 31) | 0, dur: RAID.duration, host: room.key, seats, pl };
    enterRaid({ host: go });
  };
  function clickToPlay() {
    playing = false;
    start.querySelector('h1')!.textContent = 'The raid has started — click to play';
    start.style.display = 'flex';
  }
  // Guest: the host started → join in (a click is needed for mouse lock / full screen).
  room.onGo = (go) => {
    if (phase !== 'lobby' || bgHost) return; // already in a raid
    mm.stop(false);
    enterRaid({ guest: go });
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
  hud.onLeave = () => { if (session && playing && !raidOver && world?.clear) world.leaveDungeon(me.id); };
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
    else if (e.code === 'KeyX' && !e.repeat && world?.clear) world.leaveDungeon(me.id);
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
  // v1.177.0: ⛶ full screen + 🎮 button layout, always on the touch HUD (pointerup = counts as a tap for full screen)
  {
    const fsB = document.getElementById('fsBtn')!, padB = document.getElementById('padBtn')!;
    const paint = () => { fsB.innerHTML = FS_ICON(isFullscreen()); fsB.classList.toggle('hide', !fsUseful()); };
    padB.innerHTML = PAD_ICON; paint(); onFullscreen(paint);
    for (const b of [fsB, padB]) b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
    fsB.addEventListener('pointerup', (e) => { e.preventDefault(); e.stopPropagation(); toggleFullscreen((m) => hud.message(m, 7)); });
    padB.addEventListener('pointerup', (e) => { e.preventDefault(); e.stopPropagation(); if (session && playing && !raidOver && !hudEditor.open) { if (inv.open) inv.toggle(false); inv.onCustomize(); } });
  }
  document.getElementById('bagBtn')!.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (session && playing && !raidOver) inv.toggle(); });

  ['gesturestart', 'gesturechange', 'dblclick'].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault(), { passive: false } as any));

  // The host's game runs the raid for everyone: when its tab is in the background the browser stops drawing
  // frames, so a small worker timer keeps the simulation going (≈20 ticks a second).
  try {
    const wk = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' })));
    let last = performance.now();
    wk.onmessage = () => {
      const now = performance.now(), dt = Math.min(0.25, (now - last) / 1000); last = now;
      if (document.visibilityState !== 'hidden') return;
      if (phase === 'play' && session instanceof HostSession) session.update(dt, () => input.buildCmd(), () => input.consumed());
      else if (bgHost) tickBg(dt);
    };
  } catch { /* no workers: the raid pauses while the host's tab is hidden */ }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') input.reset(); });
  start.style.display = 'none';
  lobby.show(acct.note ? acct.note : profiles.abandoned ? 'Your last raid was still running when the game closed. It counts as lost; your stash is safe.'
    : profiles.migrated ? 'Loot update: items now have random stats and rarities. Your stats were kept; old items were replaced with a fresh Common axe.' : undefined);

  // Newer version online? Reload from the lobby (at start and every 3 minutes while the lobby is open).
  const upd = () => checkUpdate(() => phase === 'lobby' && !bgHost && lobby.visible);
  setInterval(upd, 180000); // (the first check runs on the start screen, before the player has done anything)
  document.addEventListener('visibilitychange', () => { if (document.hidden) upd(); });

  // v1.177.0 AWAY FROM THE CAMP (Dainis): after AFK_MS with no input in the lobby, stop any match search, stop
  // drawing the 3D character, fade the music and show "Still there?". A tap brings everything back.
  let lastInput = performance.now();
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const) window.addEventListener(ev, () => { lastInput = performance.now(); }, { capture: true, passive: true });
  const goAfk = () => {
    afk = true;
    if (mm.active) mm.stop();
    pausePreview(true);
    const d = document.createElement('div'); d.id = 'afk';
    d.innerHTML = `<div><b>💤 Still there?</b><p>You were away for a while, so the camp is paused${mm.error ? '' : ' and nobody is searching for a match'}.</p><button type="button">▶ I'm back</button></div>`;
    const back = (e: Event) => { e.preventDefault(); e.stopPropagation(); afk = false; pausePreview(false); lastInput = performance.now(); d.remove(); };
    d.addEventListener('click', back);
    document.body.appendChild(d);
  };
  setInterval(() => { if (!afk && started && phase === 'lobby' && !bgHost && performance.now() - lastInput > AFK_MS) goAfk(); }, 5000);

  /** The host's old raid for friends still inside it (lobby open): simulate + send snapshots, nothing drawn or heard. */
  const tickBg = (dt: number) => {
    const h = bgHost!;
    h.update(dt, () => input.buildCmd(), () => {}); // the host isn't in that raid any more: its input is ignored, taps aren't used up
    h.drainEvents();
    if (h.guestsInRaid() === 0) { h.dispose(); bgHost = null; room.setBusy(false); if (room.connected) room.leave(); }
  };
  let workMs = 0;
  engine.runRenderLoop(() => {
    const t0 = performance.now();
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    if (bgHost) tickBg(dt); // the host's old raid for friends (also while the host is in a dungeon)
    sound.lobbyMusic(started && !afk && phase === 'lobby' && !document.getElementById('intro')); // v1.166.0: lobby music, fades out when a raid starts
    if (phase === 'lobby' || phase === 'loading') return; // nothing to simulate or draw
    if (!session || !renderer) return;
    if (phase === 'ending') { // the raid is over for this player: last picture, silent; a host keeps it running for friends
      if (session instanceof HostSession) { session.update(dt, () => input.buildCmd(), () => input.consumed()); session.drainEvents(); }
      renderer.scene.render(); return;
    }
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
      if (e.type === 'enemyKilled' && e.killer === session!.localId && tracker) {
        tracker.kill(e.kind ?? '', e.tag, { w: e.w as WeaponClass | undefined, head: e.head, dist: e.dist, tangled: e.tangled, patrol: e.patrol, pure: e.pure }); trackT = 0; }
      // v1.196.0: what the side tasks look at (damage taken, shots, bandages, bolas)
      if (tracker) {
        const me0 = session!.localId, f = tracker.facts;
        if (e.type === 'playerHit') f.damage = (f.damage ?? 0) + e.damage;
        else if (e.type === 'hit' && e.victim === me0 && e.owner !== me0) f.damage = (f.damage ?? 0) + e.damage;
        else if (e.type === 'hurt') f.damage = (f.damage ?? 0) + e.damage;
        else if (e.type === 'healed') tracker.count('bandages');
        else if (e.type === 'tangled') f.tangled = true;
        else if (e.type === 'enemyTangled' && e.by === me0) tracker.count('tangles');
        else if (e.type === 'arrowFired' && e.owner === me0) f.shots = (f.shots ?? 0) + 1;
        else if (e.type === 'pickup' && e.def === 'q_package' && hotAt < 0) hotAt = world.elapsed;
      }
      if (e.type === 'pickup') trackT = Math.min(trackT, 0.15);
      // Dungeons (v1.162.0)
      if (e.type === 'pickup' && e.player === session!.localId && dungeonByClue(e.def)) { const d = dungeonByClue(e.def)!; tracker?.event(`clue:${d.id}`); hud.message(`${ITEMS[e.def].name}: a hidden entrance is marked on your map`, 4.5); clueCard.show(d.id); continue; }
      if (e.type === 'dungeonStart' && e.player !== session!.localId) continue; // only the note carrier sees it
      if (e.type === 'dungeonStart') { tracker?.event(`entrance:${e.dungeon}`); trackT = 0; hud.message(`Hidden entrance found — entering the ${DUNGEONS[e.dungeon]?.name ?? 'dungeon'} (${DUNGEONS[e.dungeon]?.diff ?? 'Hard'})`, 3); continue; }
      if (e.type === 'dungeonCancel' && e.player !== session!.localId) continue;
      if (e.type === 'dungeonCancel') { hud.message(`Transfer cancelled: ${e.reason}`, 2); continue; }
      if (e.type === 'dungeonAlarm') { if (e.player === me.id) hud.message('They know you\'re here! Everyone is coming for you', 3); continue; }
      if (e.type === 'dungeonCleared') { hud.message(`${DUNGEONS[world.map.dungeon?.id ?? '']?.short ?? 'Dungeon'} cleared! Grab the loot`, 2.5); continue; }
      if (e.type === 'dungeonEnter') { if (e.player === session!.localId) { enterDungeon(e.dungeon); return; } continue; }
      if (e.type === 'playerKilled') {
        const nm = (id: number) => id === session!.localId ? 'You' : ((session as any).names?.get(id) ?? `Player ${id}`);
        const lv = (id: number) => (session as any).info?.get(id)?.lv ?? 1;
        if (e.victim === session!.localId) killer = { name: nm(e.killer), lv: lv(e.killer), acc: !!(session as any).info?.get(e.killer)?.acc, me: false };
        hud.message(`☠ ${nm(e.killer)} [Lv ${lv(e.killer)}] eliminated ${nm(e.victim)}`, 3);
      } else
      if (e.type === 'enemyKilled') hud.message(e.boss ? `${e.name} defeated! Search the body` : `Killed ${e.name}`, e.boss ? 3.5 : 1.6);
      else if (e.type === 'enemyTangled' && e.by === session!.localId) { const en = world.ai.byId(e.enemy); if (en) hud.message(`${en.name} is tangled: slowed for ${Math.round(e.time)} s`, 1.8); }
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
      else if (e.type === 'spawned' && world.map.dungeon) { /* the dungeon's own message is shown after loading */ }
      else if (e.type === 'spawned') {
        const sp = world.map.spawns[e.slot], exits = world.allowedExtracts(me).map((x) => x.id).join(' / ');
        hud.message(`Spawned ${sp.name} (${sp.side}) · your exits: ${exits}`, 4);
      }
      else if (e.type === 'dropped') hud.message(`Dropped ${ITEMS[e.def].name}${e.qty > 1 ? ` ×${e.qty}` : ''}`, 1.0);
      else if (e.type === 'invFail') hud.message(e.reason, 1.6);
      else if (e.type === 'useStarted') hud.message(e.def === 'bolas' ? 'Cutting the bolas off…' : 'Bandaging…', 1.0);
      else if (e.type === 'tangled') { hud.message(`Tangled in a bolas! ${isTouch() ? 'Tap USE' : 'Press E'} to cut it off`, 3); hud.hurt(8, null); }
      else if (e.type === 'untangled') hud.message('Cut free!', 1.4);
      else if (e.type === 'useCancelled') hud.message(`Bandage cancelled: ${e.reason}`, 1.6);
      else if (e.type === 'healed') hud.message(`+${e.amount} HP`, 1.2);
      else if (e.type === 'repaired') hud.message(`🔧 ${ITEMS[e.def]?.name ?? 'Gear'} repaired`, 2);
      else if (e.type === 'hurt') hud.message(`DEV: -${e.damage} HP`, 0.8);
      // extractStarted: the countdown panel itself is the feedback.
      else if (e.type === 'extractCancelled') hud.message(`Extraction ${e.extract} cancelled: ${e.reason}`, 2);
      else if (e.type === 'extractBlocked') hud.message(`Extraction ${e.extract} ${e.reason}`, 2.2);
      else if (e.type === 'raidEnded') {
        if (raidOver) continue;
        raidOver = true;
        hud.message(e.outcome === 'extracted' ? 'Extracted!' : e.outcome === 'dead' ? 'You died' : me.deathCause === 'The host left the raid' ? 'The host left: the raid is over' : me.deathCause === 'Left the raid' ? 'You left the raid' : 'Raid time is up', 2.5);
        endRaid(e.outcome);
        return; // nothing more of this raid this frame
      }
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
    if (me.tangled) chips.push(['tangle', me.cutT >= 0 ? `Cutting free ${(BOLAS.cutTime - me.cutT).toFixed(1)}s` : 'Tangled: slowed']);
    if (me.crouch) chips.push(['', 'Crouched']);
    if (touch.sprintLocked) chips.push(['sprint', 'Sprint lock']);
    else if (input.sprint && Math.hypot(me.vel.x, me.vel.z) > 5) chips.push(['sprint', 'Sprinting']);
    if (input.aim && weapon) chips.push(['', 'Aiming']);
    if (world.count(me, 'bunker_key')) chips.push(['key', 'Extraction key']);
    hud.setStatus(chips);
    touch.setReload(world.canReload(me));
    touch.setAimAvailable(!!weapon);
    touch.syncToggles();
    touch.setFireLabel(weapon === 'bow' || weapon === 'shooter' ? 'FIRE' : 'ATTACK');
    const it = alive ? world.findInteractable(me) : null;
    const cutHint = alive && me.tangled ? (me.cutT >= 0 ? null : 'Cut the bolas off (2 s)') : undefined;
    if (cutHint !== undefined) hud.setPrompt(cutHint ? `${isTouch() ? 'USE' : '[E]'} ${cutHint}` : null);
    else hud.setPrompt(it ? it.type === 'breakable' ? `${isTouch() ? 'ATTACK' : 'Click'} to hit · ${it.label}` : `${isTouch() ? 'USE' : '[E]'} ${it.type === 'loot' ? 'Pick up' : 'Search'} ${it.label}` : null);
    const groundSt = it && it.type === 'loot' ? world.loot.find((l) => l.id === it.id)?.item : undefined;
    hud.setLootCard(groundSt && groundSt.stats ? lootCardHtml(groundSt, me.inv.equip) : null, groundSt?.uid ?? '');
    if (cutHint !== undefined) touch.setUse(cutHint);
    else touch.setUse(it && it.type !== 'breakable' ? `${it.type === 'loot' ? 'Pick up' : 'Search'} ${it.label}` : null);
    const used = me.inv.backpack.filter(Boolean).length;
    hud.setCarried(isTouch() ? [] : [`TAB inventory (${used}/${me.inv.backpack.length}) · E interact · H bandage`]);
    hudBar.update(me, count);
    hudBar.el.style.visibility = inv.open || raidOver ? 'hidden' : 'visible';
    hud.setDraw(me.cutT >= 0 ? me.cutT / BOLAS.cutTime : me.useT >= 0 ? me.useT / BANDAGE.duration : me.draw);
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
    const pd = me.portal ? DUNGEONS[me.portal.id] : null; // hidden dungeon entrance countdown (v1.162.0)
    hud.setExtract(pd && me.portal ? { id: pd.id, progress: me.portal.t / pd.transfer, remaining: Math.max(0, pd.transfer - me.portal.t), title: `Entering the ${pd.name}`, hint: 'Stay in the area' }
      : ex ? { id: ex.point.id, progress: ex.progress, remaining: ex.remaining } : null);
    const tally = world.dungeonTally();
    { const dd = DUNGEONS[world.map.dungeon?.id ?? ''];
      hud.touchMode = isTouch();
      hud.setDungeon(tally ? { ...tally, name: dd?.name, short: dd?.short, foes: dd?.foes, clearT: world.clear ? world.clear.t : null } : null); }
    minimap.update(dt);
    hud.update(dt);
    // Task objectives reached in this raid (provisional until extraction).
    if (tracker && alive) {
      if (tracker.visit(areaAt(world.map, me.pos.x, me.pos.z))) trackT = 0;
      for (const sp of spotsAt(world.map, me.pos)) if (tracker.event(sp)) trackT = 0;
      if ((trackT -= dt) <= 0) { trackT = 1; taskToast.push(tracker.check(me.inv)); taskTrack.set(tracker.view(me.inv), document.getElementById('dgTrack')); }
    }
    taskToast.update(dt); clueCard.update(dt);
  });
  window.addEventListener('resize', () => engine.resize());
  document.getElementById('loading')?.remove();
  bootDone(sound);
}

/** Find the joyjoy.gg login and the newest copy of the player's profile before the lobby opens. */
async function prepareProfile() {
  const msg = (t: string) => { const l = document.getElementById('loading'); if (l) l.textContent = t; start.status(t); };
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
  if (tries > 200) { document.getElementById('loading')!.textContent = 'Could not load Babylon.js. Check your connection and reload.'; start.status('Could not load the 3D engine. Check your connection and reload.'); return; }
  setTimeout(() => waitForBabylon(tries + 1), 50);
}
// v1.177.0 START SCREEN: nothing opens until the account, lobby picture, lobby music and 3D character are ready;
// then TAP TO PLAY starts the music in that same tap and opens the lobby (the story intro first on the first launch).
const start = new StartScreen();
let started = false, afk = false;
const AFK_MS = (+(new URLSearchParams(location.search).get('afk') ?? '') || 600) * 1000; // 10 min (?afk=<seconds> for tests)
let bootDone: (s: Sound) => void = () => {};
const booted = new Promise<Sound>((r) => { bootDone = r; });
start.track('picture', loadImage(Math.min(innerWidth, innerHeight * 16 / 9) <= 1000 || innerHeight <= 560 ? 'lobby-bg-s.jpg' : 'lobby-bg.jpg'));
start.track('update', newerVersion().then((v) => { if (v && reloadTo(v)) start.status('Updating to the newest version…'); }));
start.track('camp', booted.then(async (s) => {
  start.status('Getting the camp ready…');
  await start.track('music', s.musicReady, 2);
  await previewReady();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); // the lobby has been drawn once
}), 3).then(() => start.ready());
start.onTap = () => {
  started = true;
  const s = (window as any).__sound as Sound | undefined;
  if (wantIntro()) { s?.primeMusic(); playIntro(); } // the music starts when the intro ends
  else { s?.unlock(); s?.lobbyMusic(true); }
};
{ const q = new URLSearchParams(location.search).get('start'); if (q === '0' || (navigator.webdriver && q !== '1')) start.skip(); }
waitForBabylon();
