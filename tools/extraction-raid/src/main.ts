import { startDomI18n, t as tr } from './i18n';
startDomI18n();
import { playIntro, wantIntro } from './ui/Intro';
import { inTerritory, buildRaidMap } from './sim/mapData';
import { LocalSession, type Session } from './net/Session';
import { GuestSession, HostSession, HOST_GRACE, MAX_ONLINE, OnlineRoom, newCode, cleanCode, type GoMsg } from './net/Online';
import { MatchUI } from './ui/MatchUI';
import { Party } from './net/Party';
import { PartyUI } from './ui/PartyUI';
import { PartyChat } from './ui/PartyChat';
import { SpectateBar } from './ui/SpectateBar';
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
import { ITEMS, rarityOf } from './sim/items';
import { InventoryUI } from './ui/InventoryUI';
import { lootCardHtml } from './ui/icons';
import { BANDAGE, BOLAS } from './sim/config';
import type { World, PlayerState } from './sim/World';
import { HudEditor } from './ui/HudEditor';
import { prewarmSky } from './render/surroundings/Surroundings';
import { applyHudLayout, sanitizeLayout } from './ui/hudLayout';
import { Sound } from './audio/Sound';
import { AudioDirector } from './audio/AudioDirector';
import { MemWorlds, Worlds, type WorldData, type WorldMe } from './meta/worlds';
import { RaidTracker, REWARD_VIEW, areaAt, levelInfo, questSpawns, type WeaponClass } from './meta/tasks';
import { ECON } from './meta/economy';
REWARD_VIEW.noStash = ECON.noStash; // v1.220.0
import { spotsAt } from './sim/areas';
import { TaskToast, TaskTracker } from './ui/TaskToast';
import { Achievements } from './ui/Achieve';
import type { AchFact } from './meta/achievements';
import { LOCK_PLACES, TOOL_NAME, TOOLS, MAT_TOOL, type LockPlace, type ToolId } from './sim/locks';
/** v1.219.0: the tool a material needs + its wear, for the build bar ('' = none needed). */
function toolLine(p: { perma?: string[]; tools?: Record<string, number> } | undefined, mat: string | undefined): string {
  const t = mat ? MAT_TOOL[mat] : null; if (!t || !p) return '';
  if (!p.perma?.includes(t)) return `needs a ${TOOL_NAME[t]}`;
  return `${TOOLS[t].name} ${Math.round(p.tools?.[t] ?? TOOLS[t].dur)}/${TOOLS[t].dur}`;
}
import { ClueCard } from './ui/ClueCard';
import { Friends } from './meta/friends';
import { SB_KEY, SB_URL } from './meta/account';
import { saveResume, clearResume } from './meta/ProfileService';
import { RaidLoading } from './ui/RaidLoading';
import { DIFF_COL, DUNGEONS, dungeonByClue } from './sim/dungeons';
import * as Inv from './sim/inventory';
import type { Inventory } from './sim/inventory';
import { FS_ICON, PAD_ICON, fsUseful, isFullscreen, onFullscreen, toggleFullscreen } from './ui/fullscreen';
import { StartScreen, loadImage } from './ui/StartScreen';
import { MainMenu } from './ui/MainMenu';
import { pausePreview, previewReady } from './render/Preview';
import { BuildBar } from './ui/BuildBar';
import { COST, MATS, PIECES, PIECE_NAME, REFUND, BUILD, buildTime, repairCost, costOf, isFurn, FURN, SALVAGE, cellX, cellZ } from './sim/building';
import { itemWord } from './sim/buildSystem';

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
  // v1.228.0 achievements: pop up the moment they happen, always on, each one shareable
  let achUrl = async () => GAME_URL;
  const ach = new Achievements({ name: () => acct.account?.name ?? '', url: () => achUrl() });
  ach.onOpen = () => { try { document.exitPointerLock?.(); } catch { /* ignore */ } };
  let achT = 0;
  const achieve = (f: AchFact) => { const got = profiles.achieve(f); if (got.length) ach.push(got); };
  let tracker: RaidTracker | null = null, trackT = 0, hotAt = -1;
  /** v1.219.0: a 'live' task step (accounts only, in a raid with a tracker). */
  const liveStep = (ev: string) => {
    if (!profiles.owner || !tracker) return;
    const news = profiles.live(ev);
    if (news.lines.length) { taskToast.push(news.lines); (tracker as any).state = profiles.get().tasks; trackT = 0; }
    for (const t of news.completed) achieve({ k: 'task', title: t });
  };
  let dgRun: DungeonRun | null = null; // server-timed dungeon run (logged in only)

  const profiles = new LocalProfileService({ key: acct.key, initial: acct.initial });
  ach.list = () => profiles.get().ach?.log ?? [];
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
  let baseWarn = 0;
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
    if (cmd === 'gear') profiles.devGive(['akr47', 'arx4', 'sr98', 'leather_armor', 'steel_armor', 'steel_helmet', 'box_armor', 'box_weapon', 'box_ammo', 'box_med', 'box_scrap']);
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
  // ---- Build hammer (Dec 2026): B / the 🔨 button; wheel or tap = piece, F = wood / metal, R = turn the ramp
  const buildBar = new BuildBar();
  buildBar.onPick = (i) => { input.build[0] = i; };
  buildBar.onMat = () => { input.build[1] = (input.build[1] + 1) % 3; };
  buildBar.onTurn = () => { input.build[2] = (input.build[2] + 1) & 3; };
  buildBar.onToggle = () => { if (session && me?.status === 'alive' && !world.map.dungeon) input.toggleHammer(); };
  // v1.210.0 base storage: E on a box opens it next to the backpack (instead of sending E to the raid)
  inv.boxSrc = (id) => {
    const pc = session ? world.build.pieces.get(id) : null;
    if (!pc || !pc.items) return null;
    const c = world.build.storageTop(pc);
    return { name: PIECE_NAME[pc.k], items: pc.items, accepts: (def) => world.build.accepts(pc, def), near: me.status === 'alive' && Math.hypot(c.x - me.pos.x, c.z - me.pos.z) < 3.6 };
  };
  inv.benchSrc = (id) => (session && me?.status === 'alive' && world.build.atBench(me, id) ? { near: true, have: (item) => world.build.matCount(me, item) } : null);
  { const use0 = input.pressUse.bind(input);
    input.pressUse = () => { const it = session && me?.status === 'alive' ? world.findInteractable(me) : null; if (it?.type === 'storage') { inv.openBox(it.id); return; } if (it?.type === 'bench') { inv.openBench(it.id); return; } use0(); }; }
  input.wheel = (dir) => { if (input.weapon === 3) input.build[0] = (input.build[0] + dir + PIECES.length) % PIECES.length; else input.toggleWeapon(dir); };

  // ---- Online (test): a room of friends; the host's browser runs the raid ----
  let netName = acct.account?.name ?? '';
  if (!netName) { try { netName = localStorage.getItem('ext_net_name') || ''; if (!netName) { netName = `Guest-${Math.floor(1000 + Math.random() * 9000)}`; localStorage.setItem('ext_net_name', netName); } } catch { netName = 'Guest'; } }
  const room = new OnlineRoom(netName);
  (window as any).__room = room;
  const syncRoom = () => { room.level = profiles.owner ? levelInfo(profiles.get().tasks).level : 1; room.acc = !!profiles.owner; };
  syncRoom();
  const mmUi = new MatchUI();
  lobby.mmHtml = () => mmUi.buttons();
  const mmPaint = () => { if (lobby.visible) lobby.refreshMM(); };
  setInterval(mmPaint, 500);
  // v1.203.0 (Dainis + spec "private co-op"): no public matchmaking. Online = your party only (friends, max 4).
  lobby.onOnline = () => {
    if (party.inParty && !party.isLeader) { lobby.toast(`${party.leaderName()} starts the raid for the party`, 3000); return; }
    if (party.inParty) { startPartyRaid(); return; }
    partyUi.show();
  };
  lobby.onCancelOnline = () => {};
  // ---- Party: invite friends (joyjoy.gg friends online, or a party code / link); the leader starts the raid ----
  const party = new Party(room);
  mmUi.party = party;
  party.mmState = () => ({ st: partyLaunch || (phase !== 'lobby' && room.host) ? 'host' : 'idle', code: room.connected && room.host && (partyLaunch || phase !== 'lobby') ? room.code : '' });
  party.onNote = (t) => { if (phase === 'lobby') lobby.toast(t, 3200); };
  // Member: follow the leader into its raid room (or out of it when the leader stops).
  party.onFollow = async (code) => {
    if (phase !== 'lobby' || bgHost || resuming || profiles.resume) return; // (getting back into a raid after a reload: that join wins)
    if (!code) { if (room.connected) await room.leave(); return; }
    if (room.connected && room.code === code) return;
    const err = await room.join(code, false);
    if (err && phase === 'lobby') lobby.toast(err, 3500);
  };
  // Friends list → party (only friends are shown in the camp list; names never travel in public presence).
  let friendNames: string[] = [], friendErr = '', profileMade = false;
  const loadFriends = async () => {
    if (!acct.account) { party.setFriends(null, []); return; }
    try {
      const fr = new Friends(acct.account.client, acct.account.name);
      if (!profileMade) { profileMade = true; await fr.ensureProfile(); } // v1.226.0: a joyjoy.gg name for the friend list
      const list = await fr.list();
      friendNames = list.filter((f) => f.status === 'accepted').map((f) => f.name); friendErr = '';
      party.setFriends(acct.account.name, friendNames);
    } catch (err) { friendErr = err instanceof Error ? err.message : ''; party.setFriends(acct.account.name, []); }
    if ((window as any).__menu?.visible) (window as any).__menu.paintFriends();
  };
  loadFriends(); setInterval(() => { if (phase === 'lobby') loadFriends(); }, 30000);
  // ?party=CODE invite link: join that party once the camp channel is up.
  const partyLink = cleanCode(qs.get('party') ?? '');
  if (partyLink.length === 5) {
    try { history.replaceState(null, '', location.pathname + location.search.replace(/[?&]party=[^&]*/, '').replace(/^&/, '?') + location.hash); } catch { /* ignore */ }
    const tryJoin = () => { if (party.connected) party.joinCode(partyLink); else setTimeout(tryJoin, 500); };
    setTimeout(tryJoin, 800);
  }
  // PARTY RAID = the leader opens a room, the members follow it, and once everyone is in, the host start runs.
  let partyLaunch = false;
  const startPartyRaid = async () => {
    if (partyLaunch || phase !== 'lobby' || !party.inParty || !party.isLeader) return;
    if (bgHost) { lobby.toast('Your friends are still in your last raid. Wait until they finish, or start an offline raid.', 4000); return; }
    partyLaunch = true; mmUi.error = '';
    const done = (msg = '') => { partyLaunch = false; mmUi.partyWait = ''; if (msg) { mmUi.error = msg; if (room.connected && phase === 'lobby') room.leave(); } mmPaint(); };
    try {
      if (room.connected) await room.leave();
      mmUi.partyWait = 'Opening the raid…'; mmPaint();
      const code = newCode();
      // v1.225.0: a friend already plays this world → go into THAT game instead of opening a second copy
      if (cur && worlds) { try { const lv = await worlds.live(cur.id, code); if (!lv.ok && lv.live) { done(); joinLive(lv.live); return; } } catch { /* offline: just host */ } }
      const err = await room.join(code, true);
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
      startHost([room.key, ...came]);
      done(phase === 'lobby' ? 'The raid could not start. Try again.' : '');
    } catch { done('The raid could not start. Try again.'); }
  };
  const partyUi = new PartyUI(party, () => phase === 'lobby');
  partyUi.onAccept = () => {};
  partyUi.account = !!acct.account;
  lobby.onParty = (act) => {
    if (act === 'party-leave') { party.leave(); if (room.connected && phase === 'lobby') room.leave(); mmPaint(); return; }
    if (act === 'party-raid') { startPartyRaid(); return; }
    if (!party.connected) party.connect();
    partyUi.show();
  };
  party.onUpdate = () => { partyUi.paint(); (window as any).__menu?.paintFriends(); };
  setInterval(() => {
    party.setStatus(phase !== 'lobby' ? 'raid' : partyLaunch || (party.inParty && !party.isLeader && party.mirror?.st === 'host') ? 'search' : 'camp');
    partyUi.paint();
  }, 500);
  party.connect();
  const partyChat = new PartyChat();
  // ---- Spectator (v1.203.0): dead in a party raid → watch the friends who are still alive ----
  const spectBar = new SpectateBar();
  let spect: { id: number } | null = null;
  const isOnline = () => session instanceof HostSession || session instanceof GuestSession;
  const teammates = () => world ? [...world.players.values()].filter((p) => p.id !== session?.localId && p.status === 'alive').map((p) => p.id).sort((a, b) => a - b) : [];
  const spectName = (id: number) => (session as any)?.names?.get(id) ?? `Player ${id}`;
  const spectStep = (dir: number) => {
    if (!spect) return;
    const ids = teammates();
    if (!ids.length) return;
    const i = ids.indexOf(spect.id);
    spect.id = ids[((i < 0 ? 0 : i + dir) % ids.length + ids.length) % ids.length];
    renderer?.setView(spect.id);
  };
  spectBar.onPrev = () => spectStep(-1);
  spectBar.onNext = () => spectStep(1);
  spectBar.onLeave = () => leaveSpectate();
  /** The raid is settled at once (gear lost, progress saved); the camera follows a living friend. */
  const startSpectate = () => {
    const ids = teammates();
    if (!ids.length) return false;
    finishRaid(); settledEarly = true;
    spect = { id: ids[0] };
    renderer?.setView(spect.id);
    if (inv.open) inv.toggle(false);
    touch.releaseAll(); touch.show(false); input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    spectBar.show(true);
    hud.message('You died — now watching your friends', 3);
    return true;
  };
  const leaveSpectate = () => {
    if (!spect) return;
    spect = null; spectBar.show(false); clearResume(); renderer?.setView(null);
    endRaid('dead');
  };
  let settledEarly = false, netWarnT = 0, resuming = false;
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
  type Mode = { host?: GoMsg; guest?: GoMsg; /** v1.203.0: back into a party raid after a reload */ resume?: boolean };
  // ---- Raid lifecycle (v1.161.0) ----
  // lobby → loading (ENTERING RAID screen; nothing runs) → play → ending → teardown → lobby.
  // A host whose friends are still in the raid keeps it running in the background (bgHost, no rendering).
  let phase: 'lobby' | 'loading' | 'play' | 'ending' = 'lobby';
  let bgHost: HostSession | null = null;
  /** v1.221.0: the main raid waits here while this player is in a dungeon (they come back out at its entrance). */
  let parked: { session: Session; dg: string } | null = null;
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
  /** The raid is over while the main raid was parked (died / lost in a dungeon): let the main raid go too. */
  const dropParked = () => {
    if (!parked) return;
    const ps = parked.session; parked = null;
    if (ps instanceof HostSession && ps.guestsInRaid() > 0) { bgHost?.dispose(); bgHost = ps; lobby.toast('Your friends are still in the raid: it keeps running for them until they finish.', 5000); }
    else ps.dispose();
  };
  /** v1.242.0: the party's dungeon keeps running in the host's game while friends are still down there. */
  let bgDg: HostSession | null = null;
  const keepOrDropDungeon = () => {
    if (session instanceof HostSession && session.world.map.dungeon && session.guestsInRaid() > 0) { bgDg?.dispose(); bgDg = session; return; }
    session?.dispose();
    if (session && session.world.map.dungeon && isOnline()) room.lanes.get('dg')?.close();
  };
  const tickBgDg = (dt: number) => {
    const h = bgDg!;
    h.update(dt, () => input.buildCmd(), () => {});
    for (const e of h.drainEvents()) void e;
    if (h.guestsInRaid() === 0) { h.dispose(); bgDg = null; room.lanes.get('dg')?.close(); if (!bgHost && phase === 'lobby') { room.setBusy(false); if (room.connected) room.leave(); } }
  };
  /** Tick the parked main raid (online: the host keeps simulating for friends; a guest keeps its link alive). */
  const tickParked = (dt: number) => {
    const ps = parked?.session;
    if (!ps || ps instanceof LocalSession) return; // offline: the district simply waits for you
    ps.away = true; // v1.243.0: I'm in the dungeon; if nobody is left up here the district waits
    ps.update(dt, () => input.buildCmd(), () => {});
    ps.drainEvents();
  };
  const teardown = () => {
    cur = null; curData = null; // v1.223.0: the next game picks its world again
    document.getElementById('deathPause')?.classList.remove('on'); // (no 'woke up' message after the raid)
    document.getElementById('scope')?.classList.remove('on');
    dropParked();
    partyChat.enable(false); room.onChat = null;
    spect = null; spectBar.show(false); clearResume();
    if (session instanceof HostSession && session.world.map.dungeon && session.guestsInRaid() > 0) { bgDg?.dispose(); bgDg = session; } // v1.242.0 friends still in the dungeon
    else if (session instanceof HostSession && session.guestsInRaid() > 0) {
      bgHost = session; // friends still playing: the simulation keeps running for them (no drawing)
      lobby.toast('Your friends are still in the raid: it keeps running for them until they finish.', 5000);
    } else session?.dispose();
    renderer?.dispose();
    renderer = null; session = null; audio = null; tracker = null; dgRun = null;
    sound.hush(); // wind + every raid sound stop at once
    taskToast.clear(); ach.clear(); taskTrack.set(null); clueCard.hide(); minimap.clear(); hud.setDungeon(null); hud.setExtract(null);
    if (inv.open) inv.toggle(false);
    touch.releaseAll(); touch.show(false); input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    playing = false; start.style.display = 'none';
    delete (window as any).__game;
    (world as any) = undefined; (me as any) = undefined;
    phase = 'lobby';
    if (!bgHost && !bgDg) { room.setBusy(false); if (room.connected) room.leave(); } // a match is one raid; search again for the next one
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
  const enterDungeon = async (id: string, party?: number[]) => {
    const d = DUNGEONS[id];
    if (!d || phase !== 'play' || !me) return;
    // v1.242.0 PARTY DUNGEON: online with friends, the host runs the dungeon for everyone who went in (a second game in the same room)
    const coop = isOnline() && (party?.length ?? 0) > 1;
    const lane = coop ? room.lane('dg') : null;
    const mainGo = session instanceof HostSession ? session.go : null;
    const goP = coop && !mainGo ? new Promise<GoMsg | null>((res) => { lane!.onRaid = (m) => { if (m.t === 'go' && m.seats?.[room.key]) res(m); }; setTimeout(() => res(null), 25000); }) : null;
    const my = ++gen;
    phase = 'loading'; km.enabled = false; touch.enabled = false;
    const kit: Inventory = JSON.parse(JSON.stringify(me.inv));
    Inv.remove(kit, d.clue, 1); // the note is used up by the transfer
    if (me.perma?.length) kit.perma = [...me.perma]; // permanent unlocks stay with you
    if (me.tools) (kit as any).tools = { ...me.tools }; // v1.219.0 tool wear
    if (profiles.owner) { const qs = questSpawns(profiles.get().tasks).filter((q) => q.where.includes(`dungeon:${id}`)); if (qs.length) kit.quests = qs; } // v1.196.0
    commitTasks();
    const hp = me.hp, tr = tracker;
    tr?.event(`enter:${id}`);
    if (inv.open) inv.toggle(false);
    touch.releaseAll(); touch.show(false); input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    loading.showDungeon(d.name, d.tagline, d.pic, d.diff, DIFF_COL[d.diff]);
    await frame();
    saveWorld();
    // v1.221.0: the district is parked (not thrown away): you come back out at this entrance when the dungeon is done
    parked = { session: session!, dg: id };
    spect = null; spectBar.show(false);
    renderer?.dispose(); renderer = null; session = null; audio = null; dgRun = null;
    sound.hush();
    taskToast.clear(); ach.clear(); taskTrack.set(null); clueCard.hide(); minimap.clear(); hud.setDungeon(null); hud.setExtract(null);
    delete (window as any).__game;
    phase = 'loading'; tracker = tr;
    const step = async (p: number, t: string) => { loading.set(p, t); await frame(); if (my !== gen) throw new Error('cancelled'); };
    try {
      await step(0.1, d.loadLines[0]);
      const map = d.buildMap();
      await step(0.2, d.loadLines[1]);
      if (coop && mainGo) {
        const seats: GoMsg['seats'] = {}, pl: Record<string, string> = {};
        for (const [k, st] of Object.entries(mainGo.seats)) if (party!.includes(st.id)) { seats[k] = { id: st.id, slot: 0, sd: 'south' }; pl[k] = room.key; }
        session = new HostSession(lane!, map, kit, { t: 'go', raid: `${mainGo.raid}:${id}`, seed: (Math.random() * 2 ** 31) | 0, dur: d.duration, host: room.key, seats, pl });
      } else if (coop) {
        await step(0.25, 'Waiting for the party leader…');
        const go = await goP!;
        if (!go) throw new Error('the dungeon did not start');
        (kit as any).hp = hp;
        session = new GuestSession(lane!, map, kit, go, true);
      } else session = new LocalSession(map, kit, 0, d.duration);
      await prepareWorld(step);
      if (session instanceof GuestSession) session.ready();
      partyChat.enable(coop); // a solo dungeon is one player only
      me.hp = hp; // same health as when you walked in
      raidOver = false; pendingResult = null; killer = null; taskToast.clear(); ach.clear(); taskTrack.set(null); trackT = 0;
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
    (window as any).__menu?.hide();
    const my = ++gen;
    phase = 'loading'; km.enabled = false; touch.enabled = false;
    let r: { ok: boolean; error?: string; kit?: Inventory; freeMelee?: boolean };
    if (mode.resume && profiles.resume && profiles.get().activeRaid?.id === profiles.resume.raidId) {
      // Back into the same raid after a reload: the loadout is already locked in; the host still has our bag.
      raidId = profiles.resume.raidId; profiles.resume = null;
      r = { ok: true, kit: undefined, freeMelee: false };
    } else {
      raidId = `raid-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
      r = profiles.startRaid(raidId); // locks the loadout into this raid (server-validated later)
      if (!r.ok) { phase = 'lobby'; lobby.show(r.error); if (mode.host || mode.guest) room.leave(); return false; }
      if (!profiles.owner) delete r.kit!.quests; // guests play no tasks: no courier items for them
    }
    // v1.223.0: what you carry comes from your place in the world (when you have one)
    let guestAt: WorldMe | null = null;
    if (mode.guest && !mode.resume) {
      cur = null; curData = null;
      const wid = mode.guest.wid;
      if (wid && worlds) {
        try { const j = await worlds.join(wid); cur = { id: j.id, name: j.name }; guestAt = j.me ?? null; }
        catch (err) { console.warn('could not join the saved world', err); }
      }
    }
    const entry = mode.guest ? guestAt : curData?.me ?? null;
    if (entry?.inv && r.kit && !mode.resume) {
      const k: any = { ...JSON.parse(JSON.stringify(entry.inv)), perma: r.kit.perma, quests: r.kit.quests };
      if (entry.tools) k.tools = { ...entry.tools };
      if (mode.guest) k.at = { x: entry.x, y: entry.y, z: entry.z, yaw: entry.yaw, hp: entry.hp };
      r.kit = k;
    }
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
        : mode.guest ? new GuestSession(room, map, r.kit ?? null, mode.guest, true)
        : new LocalSession(map, r.kit!);
      room.setBusy(!!(mode.host || mode.guest));
      await prepareWorld(step);
      const hadBase = !mode.guest && !mode.resume && loadWorld();
      if (mode.guest && guestAt) { me.hp = Math.max(1, Math.min(100, guestAt.hp ?? 100)); }
      if (hadBase) setTimeout(() => hud.message(cur ? `${cur.name}: everything is where you left it` : 'Your base is where you left it', 5), 1200);
      if (!mode.resume) handOutSupplies();
      if (!cur && !mode.guest) setTimeout(() => hud.message(worlds ? 'This world is not saved' : 'Not logged in: this world will not be saved', 5), 6500);
      raidOver = false; pendingResult = null; killer = null; settledEarly = false;
      setParty(mode.host ?? mode.guest ?? null);
      // Tasks: follow this raid (progress is only saved when you extract). Items you bring in never count as "found".
      const kit = r.kit ?? me.inv;
      tracker = !profiles.owner ? null : new RaidTracker(profiles.get().tasks, [...kit.backpack, ...Object.values(kit.equip)].filter((s) => s?.uid).map((s) => s!.uid!));
      // v1.219.0: places already opened / tools already made count for the building story at once
      for (const u of profiles.get().unlocks ?? []) if (u.startsWith('open:')) liveStep(u); else if (u === 'crowbar' || u === 'metal_cutter') liveStep(`made:${u}`);
      if (mode.guest) saveResume({ raidId, code: room.code, go: mode.guest });
      taskToast.clear(); ach.clear(); taskTrack.set(null); trackT = 0;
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
      if (mode.host) setTimeout(() => hud.message('You are the host: the raid runs on your device. Keep Fallscar open until your friends are out.', 6), 4500);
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

  // ---- v1.223.0 SAVED WORLDS (Dainis): a world = your base + where every player stands + what they carry, saved on the
  // server under a name (2 per player, deleted 7 days after the last save). Logged-in players only. Whoever opens a
  // co-op world hosts it; each player saves its own place + gear, the host also saves the base. Autosave every 20 s,
  // and Esc → Save & exit.
  const worlds: Worlds | null = acct.account ? new Worlds(acct.account.client)
    : /^(localhost|127\.)/.test(location.hostname) && qs.get('mockworlds') === '1' ? new MemWorlds() : null;
  /** the world being played (null = not saved: a guest, or the server is unreachable) */
  let cur: { id: string; name: string } | null = null;
  // ---- v1.225.0 ONE LIVE GAME PER WORLD (Dainis: "if I've played for an hour and my friend presses PLAY on our world, he
  // must come into MY game, not a copy"). The player running a world tells the server its room code every 15 s; a friend
  // who opens the same world joins that room and gets a seat in the running game (HostSession.addSeat).
  let liveWid: string | null = null;
  /** the host game of the live world (playing, parked while in a dungeon, or running on for friends after we left) */
  const liveHost = (): HostSession | null => (session instanceof HostSession ? session : null) ?? (parked?.session instanceof HostSession ? parked.session : null) ?? bgHost;
  const liveBeat = async () => {
    const h = liveHost();
    if (liveWid && worlds && h && room.connected && room.host) {
      const wid = liveWid;
      try { await worlds.live(wid, room.code); } catch { /* try again next time */ }
      // we left, friends still play in our game: keep their building saved
      if (h === bgHost && !h.world.map.dungeon) { try { await worlds.saveBase(wid, saveWire(h.world, h.localId), Math.round(h.world.purge.meter * 10) / 10); } catch { /* next time */ } }
    } else if (liveWid && phase === 'lobby' && !h) { const wid = liveWid; liveWid = null; worlds?.live(wid, null).catch(() => {}); }
  };
  setInterval(liveBeat, 15000);
  window.addEventListener('pagehide', () => { if (liveWid) worlds?.live(liveWid, null).catch(() => {}); });
  // Host: a friend came into our room while we play → a seat in this game
  setInterval(() => {
    const h = liveHost();
    if (!h || !room.connected || !room.host) return;
    for (const m of room.members) {
      if (m.key === room.key || h.hasSeat(m.key)) continue;
      if (h.addSeat(m.key)) { if (h === session) hud.message(`${m.name} joined the game`, 3.5); }
    }
  }, 1000);
  /** Join a friend's running game of this world. */
  let liveJoinT = 0;
  const joinLive = async (lv: { code: string; by: string }) => {
    if (phase !== 'lobby') return;
    if (party.inParty && !party.isLeader) party.leave();
    menu.note(`${lv.by} is playing this world right now — joining their game…`, 20000);
    const err = await room.join(lv.code, false);
    if (err) { menu.show('play'); menu.note(err, 6000); return; }
    clearTimeout(liveJoinT);
    liveJoinT = window.setTimeout(() => {
      if (phase === 'lobby' && room.connected && !room.host) { room.leave(); menu.show('play'); menu.note(`Could not get into ${lv.by}'s game. Try again.`, 6000); }
    }, 20000);
  };
  /** Play a world alone, but open to friends who are members (they can drop in). */
  const hostAlone = async () => {
    if (phase !== 'lobby' || !stopBgHost(true)) return;
    if (party.inParty && party.others().length) { menu.hide(); startPartyRaid(); return; }
    if (room.connected) await room.leave();
    const code = newCode();
    if (cur && worlds) { try { const lv = await worlds.live(cur.id, code); if (!lv.ok && lv.live) { joinLive(lv.live); return; } } catch { /* just host */ } }
    const err = await room.join(code, true);
    if (qs.has('livetest')) console.log('[live] host room', code, err);
    if (err) { if (phase === 'lobby') { menu.show('play'); menu.note(err, 6000); } return; }
    menu.hide();
    startHost([room.key], true);
  };
  /** what the server had when the world was opened (applied once the map is built) */
  let curData: { data: WorldData; me: WorldMe | null } | null = null;
  let homeT = 0, baseSaveT = 0, saving: Promise<void> | null = null, lastSaveErr = '';
  const myEntry = (): WorldMe | null => {
    if (!me || me.status !== 'alive' || !world || world.map.dungeon) return null;
    const inv1: any = JSON.parse(JSON.stringify(me.inv)); delete inv1.quests; delete inv1.perma; delete inv1.at;
    return { x: r2(me.pos.x), y: r2(me.pos.y), z: r2(me.pos.z), yaw: r2(me.yaw), hp: Math.max(1, Math.round(me.hp)), inv: inv1, ...(me.tools ? { tools: { ...me.tools } } : {}), at: Date.now() };
  };
  function r2(v: number) { return Math.round(v * 100) / 100; }
  /** Save the world now. `entry` = my place (undefined = take it from the game, null = I have none: start fresh). */
  /** the built world for saving (beds: my own = [1], everyone else's are not kept) */
  const saveWire = (w: World, me1: number) => w.build.wire().map((x: any[]) => { if (x.length > 14 && Array.isArray(x[14])) { x = [...x]; x[14] = (x[14] as number[]).includes(me1) ? [1] : []; } return x; });
  const saveWorld = (entry?: WorldMe | null): Promise<void> => {
    if (!worlds || !cur || !session) return Promise.resolve();
    const w = cur, e = entry === undefined ? myEntry() : entry;
    if (entry === undefined && !e && me?.status === 'alive') return Promise.resolve(); // in a dungeon: the main world waits
    let job: Promise<unknown>;
    if (session instanceof GuestSession) job = worlds.saveMe(w.id, e);
    else if (!world.map.dungeon) {
      job = worlds.save(w.id, saveWire(world, session.localId), Math.round(world.purge.meter * 10) / 10, e);
    } else return Promise.resolve();
    const p = (saving ?? Promise.resolve()).then(() => job).then(() => { lastSaveErr = ''; }, (err) => { lastSaveErr = err instanceof Error ? err.message : 'Could not save'; console.warn('world save failed', err); });
    saving = p.finally(() => { if (saving === p) saving = null; }) as Promise<void>;
    return p;
  };
  /** Build the opened world's base and put me where I was (else on my sleeping mat). */
  const loadWorld = () => {
    const c = curData; curData = null;
    if (!c || !session || session instanceof GuestSession) return false;
    const me1 = session.localId;
    try {
      if (c.data.wire?.length) world.build.applyWire((c.data.wire as any[]).map((x: any[]) => { if (x.length > 14 && Array.isArray(x[14])) { x = [...x]; x[14] = (x[14] as number[]).includes(1) ? [me1] : []; } return x; }) as any);
      world.purge.meter = Math.max(0, Math.min(99, +(c.data.meter ?? 0) || 0));
      placeMe(c.me);
      return world.build.pieces.size > 0 || !!c.me;
    } catch (err) { console.error('world load failed', err); return false; }
  };
  const placeMe = (e: WorldMe | null) => {
    if (e && Number.isFinite(e.x) && Number.isFinite(e.z)) {
      me.pos = { x: e.x, y: (e.y ?? 0) + 0.05, z: e.z }; me.prevPos = { ...me.pos }; me.yaw = e.yaw ?? me.yaw; input.yaw = me.yaw;
      me.hp = Math.max(1, Math.min(100, e.hp ?? 100));
      return;
    }
    const bed = world.build.bedOf(me.id);
    if (bed) { const t = world.build.storageTop(bed); me.pos = { x: t.x, y: t.y + 0.1, z: t.z }; me.prevPos = { ...me.pos }; }
  };
  /** Task rewards (old camp supplies) are put on the ground next to you. */
  const handOutSupplies = () => {
    if (!profiles.owner || !world || world.map.dungeon) return;
    const items = profiles.claimSupplies();
    for (const it of items) world.dropStackAt(it, me.pos);
    if (items.length) setTimeout(() => hud.message(`🎁 Your task rewards are on the ground next to you (${items.length})`, 6), 2500);
  };
  /** v1.224.0: count this life's task progress now (no camp / exits: progress is saved while you play) */
  const commitTasks = () => {
    if (!tracker || !profiles.owner || !me) return;
    const before = profiles.get().tasks;
    tracker.state = before ?? tracker.state;
    const r = tracker.commit(me.inv);
    if (JSON.stringify(r.state) === JSON.stringify(before)) return;
    profiles.setTasks(r.state);
    tracker.state = profiles.get().tasks ?? r.state;
    for (const t of r.news.completed) { hud.message(`✅ Task complete: ${t}`, 4); achieve({ k: 'task', title: t }); }
  };
  /** died and woke up on the mat: what happened before counts, then a new life starts ("in one life" goals) */
  const newLife = () => {
    if (!tracker) return;
    commitTasks();
    tracker = new RaidTracker(profiles.get().tasks, [...me.inv.backpack, ...Object.values(me.inv.equip)].filter((x) => x?.uid).map((x) => x!.uid!));
  };
  /** my place at the moment I pressed Save & exit (the status is 'extracted' after that) */
  let exitEntry: WorldMe | null | undefined;
  const finishRaid = () => {
    commitTasks();
    // v1.223.0: save the world one last time. Saved & exited = my place + gear stay; died for good / gave up = I start
    // fresh next time (the base stays).
    if (me?.status === 'extracted' && !world?.map.dungeon) saveWorld(exitEntry ?? null);
    else if (me && me.status !== 'extracted' && !world?.map.dungeon) saveWorld(null);
    exitEntry = undefined;
    // Settle exactly once through the profile service: keeps or loses gear.
    const outcome = me.status === 'extracted' ? 'extracted' : me.status === 'dead' ? 'dead' : me.deathCause === 'Left the raid' ? 'abandoned' : 'mia';
    const r = profiles.settleRaid({ raidId, outcome, inventory: me.inv, time: me.endedAt, extract: me.extractedAt, ...(me.tools ? { tools: { ...me.tools } } : {}) });
    pendingResult = r.receipt ?? null;
    if (pendingResult) (pendingResult as any).killer = me.status === 'dead' ? killer : null;
    syncRoom();
  };

  /** v1.221.0: out of a cleared dungeon: back into the parked district, standing at the dungeon's entrance. */
  const returnToMain = async () => {
    const dgId = world.map.dungeon!.id, d = DUNGEONS[dgId];
    phase = 'loading'; km.enabled = false; touch.enabled = false;
    if (inv.open) inv.toggle(false);
    touch.releaseAll(); touch.show(false); input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    const tr = tracker;
    tr?.event(`extract:${dgId}`); // Task #11 etc.: "come back out of the dungeon"
    if (tr) { tr.facts.hp = Math.round(me.hp); tr.facts.dg = { id: dgId, t: world.elapsed }; }
    const runP = dgRun ? dgRun.finish() : null; dgRun = null;
    const kit: Inventory = JSON.parse(JSON.stringify(me.inv)), hp = me.hp, tools = me.tools ? { ...me.tools } : undefined;
    loading.showDungeon(d?.name ?? 'Dungeon', 'Climbing back out…', d?.pic, d?.diff ?? '', DIFF_COL[d?.diff ?? ''] ?? '#f0a030');
    await frame();
    keepOrDropDungeon(); renderer?.dispose(); renderer = null; audio = null; sound.hush();
    taskToast.clear(); ach.clear(); taskTrack.set(null); clueCard.hide(); minimap.clear(); hud.setDungeon(null); hud.setExtract(null);
    const main = parked!; parked = null;
    session = main.session; tracker = tr;
    const my = ++gen;
    const step = async (p: number, t: string) => { loading.set(p, t); await frame(); if (my !== gen) throw new Error('cancelled'); };
    if (!session.returnFromDungeon(dgId, kit, hp, tools)) {
      // the district is gone (the host left while you were down there): you still get home with your loot
      world = session.world; me = world.players.get(session.localId)!;
      me.inv = kit; me.status = 'extracted'; me.extractedAt = d?.name ?? 'Dungeon'; me.endedAt = world.elapsed;
      finishRaid();
      const receipt = pendingResult;
      teardown(); loading.hide(); lobby.open('play'); lobby.show('The district raid ended while you were in the dungeon — you made it home with your loot.');
      if (receipt) results.show(receipt);
      return;
    }
    try {
      await prepareWorld(step);
      raidOver = false; killer = null; trackT = 0;
      partyChat.enable(isOnline());
      (window as any).__game = { world, session, input, me, profiles, renderer };
      await step(1, 'Ready');
      await loading.minTime(1500);
      if (my !== gen) return;
      await loading.ready();
      if (my !== gen) return;
      loading.hide();
      phase = 'play';
      begin(); touch.show(isTouch());
      hud.message('Back outside — with everything you found', 4);
      if (runP) runP.then((r) => {
        if (!r?.ok || !r.ms || phase !== 'play') return;
        const t = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
        hud.message(`⏱ ${d?.short ?? 'Dungeon'} time ${t(r.ms)}${r.prevBest && r.prevBest < r.ms ? ` (best ${t(r.prevBest)})` : ' — new best!'}${r.weekRank ? ` · #${r.weekRank} this week` : ''}`, 5);
      }).catch(() => {});
    } catch (err) {
      if (my !== gen) return;
      if (me && me.status === 'alive') { me.inv = kit; session?.leaveToCamp(); me.status = 'extracted'; me.extractedAt = 'Camp'; }
      if (session && me) finishRaid();
      teardown(); loading.hide();
      lobby.show('The district could not load again. Your world is saved — Continue Game puts you back in.');
      console.error(err);
    }
  };

  /** The raid is over for this player: stop it and go back to the lobby (with the results card on top). */
  const endRaid = async (outcome: string) => {
    if (outcome === 'extracted' && world.map.dungeon && parked) { returnToMain(); return; } // v1.221.0
    phase = 'ending';
    const wName = cur?.name ?? null; // (teardown forgets the world)
    if (inv.open) inv.toggle(false);
    touch.releaseAll(); touch.show(false); input.reset();
    if (document.pointerLockElement) document.exitPointerLock();
    if (outcome === 'extracted' && world.map.dungeon) tracker?.event(`extract:${world.map.dungeon.id}`); // Task #11
    if (outcome === 'extracted' && tracker) { // v1.196.0: how the raid ended (side tasks)
      const f = tracker.facts;
      f.hp = Math.round(me.hp);
      if (world.map.dungeon) f.dg = { id: world.map.dungeon.id, t: world.elapsed };
      else {
        const ex = world.map.extracts.find((x) => x.id === me.extractedAt);
        if (ex) { f.exit = ex.id; f.exitType = ex.type; tracker.event(`exitType:${ex.type}`); }
      }
    }
    const dgName = world.map.dungeon ? DUNGEONS[world.map.dungeon.id]?.name ?? 'Dungeon' : '';
    const runP = outcome === 'extracted' && world.map.dungeon && dgRun ? dgRun.finish() : null; // the server stops the clock
    dgRun = null;
    if (!settledEarly) finishRaid(); // (a spectator was settled when it died)
    settledEarly = false;
    audio = null; sound.hush();
    const receipt = pendingResult;
    if (outcome === 'extracted') {
      loading.showReturn();
      loading.set(0.15, wName ? `Saving ${wName}…` : 'Leaving the world…');
      teardown(); // the raid is gone the moment the return screen covers it
      await wait(500);
      loading.set(0.55, tracker || profiles.owner ? 'Confirming task progress…' : 'Saving your gear…');
      const [, , dg] = await Promise.all([acct.cloud?.waitIdle(5000), wait(900), runP ? Promise.race([runP, wait(5000).then(() => null)]) : null, saving ? Promise.race([saving, wait(8000)]) : null]);
      if (receipt && dg) (receipt as any).dgRun = { ...dg, name: dgName };
      loading.set(1, 'Done');
      await loading.minTime(1800);
      loading.hide();
      menu.show('main');
      menu.note(!wName ? (worlds ? 'Left the world (it was not saved).' : 'Left the world. Log in on joyjoy.gg to save worlds.') : lastSaveErr ? `⚠ Saving failed: ${lastSaveErr}` : `💾 ${wName} is saved — Continue Game puts you back on that spot.`, 7000);
      return; // (no results card: you simply saved)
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
    if (session && me.status === 'alive' && confirm(tr('Give up? You lose everything you carry.'))) { start.style.display = 'none'; playing = true; session.forfeit(); }
  });
  // v1.221.0: no exits any more — back to camp with your gear whenever you are out of a fight
  const campWhy = document.getElementById('campWhy')!;
  // v1.223.0 (Dainis: "camp doesn't exist — save the game and continue from that spot next time"): Save & exit
  document.getElementById('achRaid')!.addEventListener('click', (e) => { e.stopPropagation(); ach.openHist(); });
  document.getElementById('campRaid')!.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!session || me.status !== 'alive') return;
    const entry = myEntry();
    const why = session.leaveToCamp();
    campWhy.textContent = why ? tr(why.replace("can't leave", "can't save")) : '';
    if (!why) { exitEntry = entry; start.style.display = 'none'; playing = true; }
  });
  /** v1.243.0 (Dainis: "make sure no one is raided offline"): on the Paused screen or in a hidden tab I'm not playing. Before,
   *  the raid meter and the raiders went on behind 'Paused' and in a co-op world's hidden tab. Dungeons are timed: never paused. */
  const isAway = () => !!world && !world.map.dungeon && !raidOver && me?.status === 'alive' && (!playing || document.visibilityState === 'hidden');
  const pause = () => {
    if (raidOver) return;
    playing = false; input.reset();
    start.querySelector('h1')!.textContent = 'Paused';
    campWhy.textContent = '';
    (document.getElementById('campRaid') as HTMLElement).style.display = world?.map.dungeon ? 'none' : '';
    start.style.display = 'flex';
  };
  km.onLockLost = pause;
  document.addEventListener('pointerlockchange', () => {
    if (!mobile && playing && !inv.open && !raidOver && !km.locked() && km.lockSupported()) pause();
  });
  results.onContinue = () => results.hide();
  lobby.onEnterRaid = async () => {
    if (phase !== 'lobby' || !stopBgHost(true)) return;
    if (room.connected) await room.leave();
    await enterRaid();
  };
  // Host: START RAID in the room window. Seats: host = player 1, friends 2-6, all spawning on the same side.
  // Host: countdown over → everyone who made it into the room gets a seat. Host = player 1, the rest 2-6,
  // all spawning on the same side.
  /** v1.203.0: the leader starts the party raid. Everyone gets one side of the map (the side's 3 spawn points + a
   *  4th seat that spawns next to the leader but uses the same exits), host = player 1. */
  function startHost(taken: string[], alone = false) {
    if (phase !== 'lobby' || bgHost) return;
    const ms = room.members.filter((m) => m.key === room.key || (taken.includes(m.key) && !m.busy)).slice(0, MAX_ONLINE);
    if (!ms.some((m) => m.key === room.key)) ms.unshift({ key: room.key, name: room.name, host: true, busy: false });
    if (ms.length < (alone ? 1 : 2)) { room.leave(); mmUi.error = 'Your friends left. Try again.'; mmPaint(); return; }
    const map = buildRaidMap(), side: 'north' | 'south' = Math.random() < 0.5 ? 'north' : 'south';
    const keys = [room.key, ...ms.map((m) => m.key).filter((k) => k !== room.key)];
    const slots = [...map.spawns.filter((s) => s.side === side), ...map.spawns.filter((s) => s.side !== side)].map((s) => s.slot);
    const seats: GoMsg['seats'] = {}, pl: Record<string, string> = {};
    keys.forEach((k, i) => { seats[k] = { id: i + 1, slot: slots[i], sd: side }; pl[k] = room.key; });
    const go: GoMsg = { t: 'go', raid: Math.random().toString(36).slice(2, 10), seed: (Math.random() * 2 ** 31) | 0, dur: RAID.duration, host: room.key, seats, pl, ...(cur ? { wid: cur.id } : {}) };
    liveWid = cur?.id ?? null; // (the room code was already claimed on the server)
    enterRaid({ host: go });
  }
  function clickToPlay() {
    playing = false;
    start.querySelector('h1')!.textContent = 'The raid has started — click to play';
    start.style.display = 'flex';
  }
  // Guest: the host started → join in (a click is needed for mouse lock / full screen).
  room.onGo = (go) => {
    if (phase !== 'lobby' || bgHost) return; // already in a raid
    clearTimeout(liveJoinT); menu.hide();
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
  const leaveDg = () => { if (session instanceof GuestSession) session.leaveDungeon(); else world.leaveDungeon(me.id); }; // v1.242.0 a guest asks the host
  hud.onLeave = () => { if (session && playing && !raidOver && world?.clear) leaveDg(); };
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
    else if (e.code === 'KeyX' && !e.repeat && world?.clear) leaveDg();
    else if (e.code === 'KeyP' && !e.repeat) ach.shareLast();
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
      if (phase === 'play' && session instanceof HostSession) { session.away = isAway(); session.update(dt, () => input.buildCmd(), () => input.consumed()); } else if (bgHost) tickBg(dt);
      if (bgDg) tickBgDg(dt);
      if (parked) tickParked(dt);
    };
  } catch { /* no workers: the raid pauses while the host's tab is hidden */ }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') input.reset();
    else if (hostingFriends()) hud.message('Keep Fallscar open: your friends\' raid runs on your device', 4);
  });
  // v1.203.0 MOBILE / HOST LIFECYCLE: the host's device runs the raid for its friends, so (1) ask before the tab
  // closes or reloads, (2) keep the screen awake while a raid runs, (3) tell the host once at the start.
  const hostingFriends = () => (session instanceof HostSession && session.guestsInRaid() > 0) || (!!bgHost && bgHost.guestsInRaid() > 0);
  window.addEventListener('pagehide', () => { if (phase === 'play') saveWorld(); });
  window.addEventListener('beforeunload', (e) => {
    if (phase === 'play') saveWorld();
    if (hostingFriends() || (phase === 'play' && session && me?.status === 'alive')) { e.preventDefault(); (e as any).returnValue = ''; }
  });
  // v1.203.0 DEVELOPER NETWORK PANEL (?net=1, remembered; ?net=0 hides): link type, ping, traffic, snapshot rate.
  try { if (qs.get('net') === '1') localStorage.setItem('ext_net', '1'); if (qs.get('net') === '0') localStorage.removeItem('ext_net'); } catch { /* ignore */ }
  let netOn = false; try { netOn = localStorage.getItem('ext_net') === '1'; } catch { /* ignore */ }
  if (netOn) {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:90;font:600 11px/1.35 ui-monospace,monospace;color:#bfffb0;background:rgba(0,0,0,.72);padding:5px 8px;border-radius:6px;pointer-events:none;white-space:pre';
    document.body.appendChild(box);
    let l = { txB: 0, rxB: 0, txN: 0, rxN: 0, t: performance.now() };
    setInterval(() => {
      const st = room.stats, now = performance.now(), k = 1000 / Math.max(1, now - l.t);
      const role = session instanceof HostSession ? 'HOST' : session instanceof GuestSession ? 'GUEST' : bgHost ? 'HOST (bg)' : 'offline';
      box.textContent = `NET ${role} · ${st.path || '—'}\nping ${st.rtt ? Math.round(st.rtt) + ' ms' : '—'} · buffered ${(st.buf / 1024).toFixed(0)} KB\n↑ ${((st.txB - l.txB) * k / 1024).toFixed(1)} KB/s ${Math.round((st.txN - l.txN) * k)} msg/s\n↓ ${((st.rxB - l.rxB) * k / 1024).toFixed(1)} KB/s ${Math.round((st.rxN - l.rxN) * k)} msg/s`
        + (session instanceof GuestSession ? `\nhost silent ${Math.round(session.silentMs())} ms` : '');
      l = { txB: st.txB, rxB: st.rxB, txN: st.txN, rxN: st.rxN, t: now };
    }, 1000);
  }
  // Guest in a party raid: keep the "how to get back in" note fresh (a reload within 45 s rejoins the raid).
  setInterval(() => { if ((phase === 'play' || phase === 'ending') && session instanceof GuestSession && me?.status === 'alive' && raidId) saveResume({ raidId, code: room.code, go: session.go }); }, 3000);
  const resumeRaid = async () => {
    const h = profiles.resume;
    if (!h) return;
    resuming = true;
    try { await resumeIn(h); } finally { resuming = false; }
  };
  const resumeIn = async (h: NonNullable<typeof profiles.resume>) => {
    lobby.toast('Getting back into your raid…', 4000);
    const err = h.go?.seats?.[room.key] ? await room.join(h.code, false) : 'gone';
    if (err || phase !== 'lobby') { profiles.abandonOpen(); lobby.show('Could not get back into the raid: it counts as lost. Your tools and supplies are safe.'); return; }
    const ok = await enterRaid({ guest: h.go, resume: true });
    if (!ok && profiles.get().activeRaid) { profiles.abandonOpen(); lobby.show('Could not get back into the raid: it counts as lost. Your tools and supplies are safe.'); }
  };
  if (profiles.resume) { const go = () => (started ? resumeRaid() : setTimeout(go, 200)); setTimeout(go, 300); } // after TAP TO PLAY
  let wake: any = null;
  setInterval(async () => {
    const want = (phase === 'play' || !!bgHost) && document.visibilityState === 'visible';
    try {
      if (want && !wake && (navigator as any).wakeLock) { wake = await (navigator as any).wakeLock.request('screen'); wake.addEventListener?.('release', () => { wake = null; }); }
      else if (!want && wake) { const w = wake; wake = null; await w.release(); }
    } catch { wake = null; }
  }, 2000);
  start.style.display = 'none';
  // ---- v1.222.0 MAIN MENU → v1.223.0 the ONLY screen outside the game (the old camp page is never shown) ----
  /** open a saved world on the server, ready for enterRaid */
  let curLive: { code: string; by: string } | null = null, curMembers = 1, curCoop = false;
  const openWorld = async (id: string) => {
    if (!worlds) return 'Log in on joyjoy.gg to play saved worlds.';
    try { const g = await worlds.get(id); cur = { id: g.id, name: g.name }; curData = { data: g.data ?? {}, me: g.me ?? null }; curLive = g.live ?? null; curMembers = g.members ?? 1; curCoop = !!g.coop || curMembers > 1 || !!(g.data as any)?.coop; return null; }
    catch (err) { return err instanceof Error ? err.message : 'Could not open the world'; }
  };
  /** the old one-base save (before saved worlds) becomes your first world */
  const migrateOldBase = async (L: Awaited<ReturnType<Worlds['list']>>) => {
    const b = profiles.get().base;
    if (!worlds || L.worlds.length || !b?.wire?.length) return false;
    try { const c = await worlds.create('My base'); await worlds.save(c.id, b.wire, b.meter ?? 0, null); profiles.saveBase(null); return true; } catch { return false; }
  };
  const playSolo = async () => {
    if (party.inParty) { party.leave(); if (room.connected) await room.leave(); }
    try { localStorage.setItem('ext_mode', 'solo'); } catch { /* ignore */ }
    lobby.onEnterRaid();
  };
  const partyMode = (msg: string) => {
    try { localStorage.setItem('ext_mode', 'online'); } catch { /* ignore */ }
    if (!party.connected) party.connect();
    menu.show('main'); menu.note(msg, 9000);
    partyUi.show();
  };
  const menu = new MainMenu({
    listWorlds: async () => {
      if (!worlds) return null;
      let L = await worlds.list();
      if (await migrateOldBase(L)) L = await worlds.list();
      return L;
    },
    playWorld: async (id, friends) => {
      const err = await openWorld(id);
      if (err) { menu.show('play'); menu.note(err); return; }
      if (qs.has('livetest')) console.log('[live] open', JSON.stringify({ curLive, curMembers }));
      if (curLive) { menu.hide(); joinLive(curLive); return; } // v1.225.0: a friend plays it right now → into their game
      if (friends || curCoop || (worlds instanceof MemWorlds && qs.has('livetest'))) { hostAlone(); return; } // co-op world: friends can drop in (v1.226.0: no party / code)
      playSolo();
    },
    deleteWorld: async (id) => { try { await worlds?.remove(id); if (cur?.id === id) cur = null; return null; } catch (err) { return err instanceof Error ? err.message : 'Could not delete it'; } },
    newGame: async (mode, name) => {
      cur = null; curData = null;
      if (worlds) {
        try { const c = await worlds.create(name, mode === 'coop'); cur = { id: c.id, name: c.name }; curData = { data: {}, me: null }; }
        catch (err) { return err instanceof Error ? err.message : 'Could not make the world'; }
      }
      if (mode === 'solo') { menu.hide(); playSolo(); return null; }
      // v1.226.0: a co-op world is simply hosted; friends are invited from the world's window (Continue Game)
      if (worlds) { curLive = null; menu.hide(); hostAlone(); return null; }
      partyMode('Not logged in: give your friend your party code, then press ▶ START at the bottom.'); // guests have no friend list
      return null;
    },
    friends: () => ({ acc: !!acct.account, online: party.players.map((x) => ({ n: x.n, st: x.st })), all: friendNames, err: friendErr }),
    share: () => { shareGame(); },
    shareWorld: async (name) => {
      if (!worlds || !acct.account) { shareGame(); return null; }
      if (!coopDraft) { try { coopDraft = await worlds.create(name, true); } catch (err) { return err instanceof Error ? err.message : 'Could not make the world'; } }
      await shareGame(coopDraft);
      return null;
    },
    startCoop: async (name, invite) => {
      if (!worlds) { partyMode('Not logged in: give your friend your party code, then press ▶ START at the bottom.'); return null; }
      let w = coopDraft; coopDraft = null;
      if (!w) { try { w = await worlds.create(name, true); } catch (err) { return err instanceof Error ? err.message : 'Could not make the world'; } }
      const failed: string[] = [];
      for (const f of invite) { try { await worlds.invite(w.id, f); } catch { failed.push(f); } }
      cur = { id: w.id, name: w.name }; curData = { data: { coop: true } as any, me: null }; curLive = null; curCoop = true;
      menu.hide(); hostAlone();
      if (failed.length) setTimeout(() => menu.note(`Could not invite: ${failed.join(', ')}`, 6000), 500);
      return null;
    },
    inviteWorld: async (id, f) => { try { await worlds?.invite(id, f); return null; } catch (err) { return err instanceof Error ? err.message : 'Could not invite'; } },
    login: () => { const u = '/account/?tab=register'; try { (window.top ?? window).location.href = u; } catch { location.href = u; } },
    party: () => {
      if (!party.inParty) return null;
      const names = party.members.map((m) => m.n || 'Player');
      const leader = party.isLeader, more = party.others().length > 0;
      return { names, leader, canStart: leader && more && !partyLaunch,
        wait: partyLaunch ? (mmUi.partyWait || 'Starting…') : leader ? (!more ? 'invite friends to start' : cur ? `world: ${cur.name}` : 'new world') : `${party.leaderName()} starts the game` };
    },
    partyStart: () => { menu.hide(); startPartyRaid(); },
    partyOpen: () => { if (!party.connected) party.connect(); partyUi.show(); },
    partyLeave: () => { party.leave(); if (room.connected && phase === 'lobby') room.leave(); },
    settingsPane: (tab) => lobby.settingsPane(tab),
    settingsClick: (e) => lobby.settingsClick(e),
    settingsInput: (e) => lobby.settingsInput(e),
    settingsKey: (e) => lobby.settingsKey(e),
    achievements: () => ach.openHist(),
    openCamp: () => {},
  });
  // v1.223.0: the old camp page never shows — everything that used to open it opens the main menu (with the message)
  lobby.show = ((msg?: string) => { lobby.hide(); if (phase === 'lobby') { results.hide(); if (!menu.visible) menu.show('main'); if (msg) menu.note(msg, 7000); } }) as typeof lobby.show;
  lobby.toast = ((t: string, ms = 3200) => { if (phase === 'lobby') menu.note(t, ms); else hud.message(t, Math.max(2, ms / 1000)); }) as typeof lobby.toast;
  setInterval(() => { if (menu.visible) menu.paintBar(); }, 500);
  // ---- v1.226.0 FRIENDS WITHOUT CODES (Dainis: "share the game; whoever comes with my link is my friend; invite a
  // friend into a world from its window"). Share link = /fallscar/?f=<my code>; opening it (logged in) = friends at once.
  let myCode = '';
  let coopDraft: { id: string; name: string } | null = null; // the co-op world made when SHARE was pressed before START
  const GAME_URL = 'https://www.joyjoy.gg/fallscar/';
  achUrl = async () => { // v1.228.0: achievement shares carry my friend invite (opening it makes us friends)
    if (!acct.account) return GAME_URL;
    try { if (!myCode) myCode = await new Friends(acct.account.client, acct.account.name).inviteCode(); return `${GAME_URL}?f=${myCode}`; } catch { return GAME_URL; }
  };
  const shareGame = async (world?: { id: string; name: string }) => {
    let url = GAME_URL;
    if (acct.account) { try { if (!myCode) myCode = await new Friends(acct.account.client, acct.account.name).inviteCode(); url += `?f=${myCode}${world ? `&w=${world.id}` : ''}`; } catch { /* plain link */ } }
    const text = world ? `Come play Fallscar with me in my world “${world.name}”! We build a base together and survive the raids. Free in your browser:`
      : acct.account ? 'Come play Fallscar with me! Build a base and survive the raids together. Free in your browser:' : 'Play Fallscar — a free survival game on joyjoy.gg:';
    if (navigator.share) { try { await navigator.share({ title: 'Fallscar', text, url }); return; } catch (err) { if ((err as Error)?.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(`${text} ${url}`); menu.note(`Link copied! Paste it on Discord, WhatsApp, Facebook… ${url}`, 10000); }
    catch { window.prompt('Copy this link and send it to your friends:', url); }
  };
  const fLink = (qs.get('f') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
  const wLink = (qs.get('w') ?? '').toLowerCase();
  if (fLink.length === 7) {
    try {
      localStorage.setItem('ext_fcode', fLink);
      if (/^[0-9a-f-]{36}$/.test(wLink)) localStorage.setItem('ext_fworld', wLink); else localStorage.removeItem('ext_fworld');
      history.replaceState(null, '', location.pathname + location.search.replace(/[?&](f|w)=[^&]*/g, '').replace(/^&/, '?') + location.hash);
    } catch { /* ignore */ }
  }
  const useFriendLink = async () => {
    let c = ''; try { c = localStorage.getItem('ext_fcode') ?? ''; } catch { /* ignore */ }
    if (!c) return;
    if (acct.account) {
      try {
        const fr = new Friends(acct.account.client, acct.account.name);
        if (!profileMade) { profileMade = true; await fr.ensureProfile(); }
        let wid = ''; try { wid = localStorage.getItem('ext_fworld') ?? ''; } catch { /* ignore */ }
        const r = await fr.useInvite(c, wid || undefined);
        try { localStorage.removeItem('ext_fcode'); localStorage.removeItem('ext_fworld'); } catch { /* ignore */ }
        if (r.world) { const k = JSON.parse(localStorage.getItem('ext_known_w') ?? '[]'); k.push(r.world.id); localStorage.setItem('ext_known_w', JSON.stringify(k)); }
        if (r.name && r.world) menu.invitePop(`🎉 You and ${r.name} are friends now! Join their world “${r.world.name}”?`, r.world.id);
        else if (r.name) menu.invitePop(`🎉 You and ${r.name} are friends now! Make a co-op world and invite them — or wait, they can invite you into theirs.`);
        if (r.name) loadFriends();
      } catch (err) {
        const m = err instanceof Error ? err.message : '';
        if (/does not work/.test(m)) { try { localStorage.removeItem('ext_fcode'); } catch { /* ignore */ } }
        menu.note(m || 'Could not use the invite link', 8000);
      }
      return;
    }
    let n = '';
    try { const r = await fetch(`${SB_URL}/rest/v1/rpc/ext_invite_owner`, { method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: c }) }); if (r.ok) n = String((await r.json()) ?? ''); } catch { /* ignore */ }
    menu.invitePop(`${n || 'A friend'} invited you to Fallscar! Log in or make a free joyjoy.gg account — then come back and you two are friends.`, undefined, true);
  };
  setTimeout(useFriendLink, 1500);
  // A friend put me into one of their worlds → a pop-up in the menu (checked every 15 s while the menu is open)
  setInterval(async () => {
    if (!worlds || !acct.account || phase !== 'lobby' || !menu.visible) return;
    try {
      const L = await worlds.list();
      let known: string[] | null = null; try { known = JSON.parse(localStorage.getItem('ext_known_w') ?? 'null'); } catch { /* ignore */ }
      const k = new Set(known ?? []);
      for (const w of L.worlds) if (!k.has(w.id)) { k.add(w.id); if (known && !w.mine) menu.invitePop(`${w.invited_by || w.owner} invited you into the world “${w.name}”.${w.live ? ' They are playing right now!' : ''}`, w.id); }
      localStorage.setItem('ext_known_w', JSON.stringify([...k].slice(-60)));
    } catch { /* ignore */ }
  }, 15000);
  lobby.onMenu = (view) => { if (phase === 'lobby') { menu.show(); if (view === 'settings') menu.openSettings(); } };
  lobby.onPane = () => menu.refreshPane();
  (window as any).__menu = menu;
  lobby.show(acct.note ? acct.note : profiles.abandoned ? 'The game closed without Save & exit. Continue Game puts you back where it last autosaved (every 20 s).'
    : profiles.migrated ? 'Loot update: items now have random stats and rarities. Your stats were kept; old items were replaced with a fresh Common axe.' : undefined);
  if (!profiles.resume) menu.show(); // the game opens on the main menu (the camp lobby stays underneath)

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
    pausePreview(true);
    const d = document.createElement('div'); d.id = 'afk';
    d.innerHTML = `<div><b>💤 Still there?</b><p>You were away for a while, so the game is paused.</p><button type="button">▶ I'm back</button></div>`;
    const back = (e: Event) => { e.preventDefault(); e.stopPropagation(); afk = false; pausePreview(false); lastInput = performance.now(); d.remove(); };
    d.addEventListener('click', back);
    document.body.appendChild(d);
  };
  setInterval(() => { if (!afk && started && phase === 'lobby' && !bgHost && performance.now() - lastInput > AFK_MS) goAfk(); }, 5000);

  /** The host's old raid for friends still inside it (lobby open): simulate + send snapshots, nothing drawn or heard. */
  const tickBg = (dt: number) => {
    const h = bgHost!;
    h.away = true; // v1.243.0: only friends who are really there keep it going
    h.update(dt, () => input.buildCmd(), () => {}); // the host isn't in that raid any more: its input is ignored, taps aren't used up
    h.drainEvents();
    if (h.guestsInRaid() === 0) { h.dispose(); bgHost = null; if (!bgDg) { room.setBusy(false); if (room.connected) room.leave(); } }
  };
  // v1.221.1 (Dainis): a 3-second 'YOU DIED' screen before you wake up on your sleeping mat, so the death is clear
  const dpEl = document.getElementById('deathPause')!;
  let dpCause = '';
  const deathPause = (left: number) => {
    if (left > 0) {
      if (!dpEl.classList.contains('on')) { dpEl.classList.add('on'); (dpEl.querySelector('.dpC') as HTMLElement).textContent = dpCause ? tr(dpCause) : ''; }
      (dpEl.querySelector('i') as HTMLElement).textContent = String(Math.max(1, Math.ceil(left)));
    } else if (dpEl.classList.contains('on')) {
      dpEl.classList.remove('on'); dpCause = '';
      hud.message('You woke up on your sleeping mat', 3);
    }
  };
  let workMs = 0;
  engine.runRenderLoop(() => {
    const t0 = performance.now();
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    if (bgHost) tickBg(dt); // the host's old raid for friends
    if (bgDg) tickBgDg(dt); // v1.242.0 the party's dungeon
    if (parked) tickParked(dt); // v1.221.0: the district waits (online: keeps running) while you are in a dungeon
    sound.lobbyMusic(started && !afk && phase === 'lobby' && !document.getElementById('intro')); // v1.166.0: lobby music, fades out when a raid starts
    if (phase === 'lobby' || phase === 'loading') return; // nothing to simulate or draw
    if (!session || !renderer) return;
    if (phase === 'ending') { // the raid is over for this player: last picture, silent; a host keeps it running for friends
      if (session instanceof HostSession) { session.update(dt, () => input.buildCmd(), () => input.consumed()); session.drainEvents(); }
      renderer.scene.render(); return;
    }
    const down = (me.downT ?? 0) > 0; // v1.221.1 death pause before the sleeping-mat respawn
    const alive = me.status === 'alive' && !down;
    km.enabled = playing && alive;
    touch.enabled = playing && !inv.open && !hudEditor.open && alive;
    deathPause(down ? me.downT! : 0);
    // Keep the requested weapon slot in step with the server (e.g. after dropping the weapon in hand).
    if (input.weapon === 3 && (world.map.dungeon || !alive)) input.toggleHammer(); // no building in dungeons
    if (input.weapon !== 3 && !world.weaponIn(me, input.weapon)) input.weapon = me.active === 3 ? 2 : me.active;
    session!.away = isAway();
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
      if (e.type === 'enemyKilled' && e.boss && me.status === 'alive') { // v1.228.0
        const others = [...world.players.values()].some((p) => p.id !== me.id && p.status === 'alive');
        if (e.killer === session!.localId) achieve({ k: 'boss', key: e.tag ?? e.name, name: e.name, friends: others });
        else if (e.killer != null && world.players.has(e.killer)) {
          const en = world.ai.byId(e.enemy);
          if (!en || Math.hypot(en.pos.x - me.pos.x, en.pos.z - me.pos.z) < 45) achieve({ k: 'bossHelp', name: e.name });
        }
      }
      if (e.type === 'enemyKilled' && e.killer === session!.localId && tracker) {
        tracker.kill(e.kind ?? '', e.tag, { w: e.w as WeaponClass | undefined, head: e.head, dist: e.dist, tangled: e.tangled, patrol: e.patrol, pure: e.pure }); trackT = 0; }
      // v1.196.0: what the side tasks look at (damage taken, shots, bandages, bolas)
      if (tracker) {
        const me0 = session!.localId, f = tracker.facts;
        if (e.type === 'playerHit') tracker.hurt(e.damage);
        else if (e.type === 'hit' && e.victim === me0 && e.owner !== me0) tracker.hurt(e.damage);
        else if (e.type === 'hurt') tracker.hurt(e.damage);
        else if (e.type === 'healed') tracker.count('bandages');
        else if (e.type === 'tangled') f.tangled = true;
        else if (e.type === 'enemyTangled' && e.by === me0) tracker.count('tangles');
        else if (e.type === 'arrowFired' && e.owner === me0) tracker.shot();
        else if (e.type === 'pickup' && e.def === 'q_package' && hotAt < 0) hotAt = world.elapsed;
      }
      if (e.type === 'pickup') trackT = Math.min(trackT, 0.15);
      // v1.219.0 locked places, tools, building guide ('live' task steps count at once)
      { const mine = (e as any).player === session!.localId;
        if (e.type === 'lockOpened') { achieve({ k: 'lock', name: LOCK_PLACES[e.place as LockPlace]?.name ?? 'Locked place' }); profiles.addUnlock(`open:${e.place}`); liveStep(`open:${e.place}`); hud.message(`🔓 ${LOCK_PLACES[e.place as LockPlace]?.name ?? 'It'} is open — for good`, 3.5); }
        else if (e.type === 'toolMade' && mine) { profiles.addUnlock(e.tool); liveStep(`made:${e.tool}`); hud.message(`🛠 You made a ${TOOL_NAME[e.tool as ToolId] ?? e.tool}! It is yours for good — even if you die`, 4); }
        else if (e.type === 'toolRepaired' && mine) hud.message(`🔧 ${TOOL_NAME[e.tool as ToolId] ?? 'Tool'} repaired`, 2);
        else if (e.type === 'toolWorn' && mine) hud.message(`Your ${TOOL_NAME[e.tool as ToolId] ?? 'tool'} is worn out — repair it at a workbench`, 3);
        else if (e.type === 'built' && mine) { achieve({ k: 'built', kind: e.kind }); liveStep(`built:${e.kind}`); if (!isFurn(e.kind as any)) liveStep(`builtmat:${e.mat}`); }
        else if (e.type === 'pickup' && mine && ['planks', 'bricks', 'metal_sheet'].includes(e.def)) liveStep(`pickup:${e.def}`);
        else if (e.type === 'purgeHeld') { if (me.status === 'alive') achieve({ k: 'purge' }); liveStep('purge:held'); }
      }
      // Dungeons (v1.162.0)
      if (e.type === 'pickup' && e.player === session!.localId && dungeonByClue(e.def)) { const d = dungeonByClue(e.def)!; tracker?.event(`clue:${d.id}`); hud.message(`${ITEMS[e.def].name}: a hidden entrance is marked on your map`, 4.5); clueCard.show(d.id); continue; }
      if (e.type === 'dungeonStart' && e.player !== session!.localId) continue; // only the note carrier sees it
      if (e.type === 'dungeonStart') { achieve({ k: 'dungeonIn', id: e.dungeon, name: DUNGEONS[e.dungeon]?.name ?? 'Hidden Dungeon' }); tracker?.event(`entrance:${e.dungeon}`); trackT = 0; hud.message(`Hidden entrance found — entering the ${DUNGEONS[e.dungeon]?.name ?? 'dungeon'} (${DUNGEONS[e.dungeon]?.diff ?? 'Hard'})`, 3); continue; }
      if (e.type === 'dungeonCancel' && e.player !== session!.localId) continue;
      if (e.type === 'dungeonCancel') { hud.message(`Transfer cancelled: ${e.reason}`, 2); continue; }
      if (e.type === 'dungeonAlarm') { if (e.player === me.id) hud.message('They know you\'re here! Everyone is coming for you', 3); continue; }
      if (e.type === 'dungeonCleared') { const dgc = world.map.dungeon?.id ?? ''; if (me.status === 'alive') achieve({ k: 'dungeonClear', id: dgc, name: DUNGEONS[dgc]?.name ?? 'Hidden Dungeon' }); hud.message(`${DUNGEONS[world.map.dungeon?.id ?? '']?.short ?? 'Dungeon'} cleared! Grab the loot`, 2.5); continue; }
      if (e.type === 'dungeonEnter') { if (e.player === session!.localId) { enterDungeon(e.dungeon, e.party); return; } continue; }
      if (e.type === 'dungeonWait') { // v1.242.0: the party goes in together
        const nm = (id: number) => ((session as any).names?.get(id) ?? `Player ${id}`);
        const dn = DUNGEONS[e.dungeon]?.name ?? 'dungeon';
        if (e.waiting.includes(session!.localId)) hud.message(`${nm(e.player)} found the ${dn} entrance — go there so you all go in together`, 4);
        else if (e.waiting.length && e.player === session!.localId) hud.message(`Waiting for ${e.waiting.map(nm).join(', ')} to come to the entrance`, 3);
        else if (!e.waiting.length) hud.message(`Everyone is here — going into the ${dn}`, 2);
        continue;
      }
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
      else if (e.type === 'spawned') hud.message('Gather materials, build a base, survive. Esc → Save & exit keeps everything for next time', 5);
      else if (e.type === 'purge') hud.message(`🌙 LEVEL ${e.level} RAID! ${e.count} raiders are coming from all sides — defend your base!`, 5);
      else if (e.type === 'buildHit' && !e.fix && world.ai.byId(e.by) && performance.now() - baseWarn > 8000) { baseWarn = performance.now(); hud.message('⚠️ Enemies are smashing your base!', 2.5); }
      else if (e.type === 'buildHit' && e.by === session!.localId) hud.message(e.fix ? `Repaired: ${Math.ceil(e.hp)}/${e.max}` : e.hp > 0 ? `Hit it: ${Math.ceil(e.hp)}/${e.max}` : 'Smashed!', 0.8);
      else if (e.type === 'respawned' && e.player === session!.localId) { newLife(); }
      if (e.type === 'respawned' && e.player === session!.localId) { if (!world.deathSpots.has(e.player)) world.deathSpots.set(e.player, { x: e.x, z: e.z, exp: world.elapsed + 600 }); dpCause = e.cause; input.reset(); input.weapon = 2; if (inv.open) inv.toggle(false); }
      else if (e.type === 'salvaged' && e.player === session!.localId) hud.message(`+${e.qty} ${e.item === 'metal_sheet' ? 'metal sheets' : 'planks'} (${SALVAGE[e.kind]?.name ?? ''})`, 1.4);
      else if (e.type === 'bedSet' && e.player === session!.localId) hud.message('This is your sleeping mat now: you wake up here if you die', 2.5);
      else if (e.type === 'built') hud.message(`Built: ${PIECE_NAME[e.kind as keyof typeof PIECE_NAME] ?? e.kind} (${e.mat})`, 0.9);
      else if (e.type === 'buildGone' && Math.hypot(e.x - me.pos.x, e.z - me.pos.z) < 30) {
        renderer!.fx.stone(e.x, e.y, e.z, { x: 0, y: 2, z: 0 }, 1.4);
        hud.message(e.how === 'collapsed' ? `${PIECE_NAME[e.kind as keyof typeof PIECE_NAME] ?? 'A piece'} lost its support and came down` : e.how === 'broken' ? `${PIECE_NAME[e.kind as keyof typeof PIECE_NAME] ?? 'A piece'} was smashed` : `Took down: ${PIECE_NAME[e.kind as keyof typeof PIECE_NAME] ?? e.kind}`, 1.6);
      }
      else if (e.type === 'bulletHit') { if (Math.hypot(e.x - me.pos.x, e.z - me.pos.z) < 80) renderer!.fx.bullet(e.x, e.y, e.z); }
      else if (e.type === 'dryFire' && e.player === session!.localId) hud.message('Out of rounds', 1);
      else if (e.type === 'gunJam' && e.player === session!.localId) hud.message('Jammed! Repair your gun at a workbench', 1.6);
      else if (e.type === 'bossRage' || e.type === 'bossCall' || e.type === 'bossFocus') {
        const en = session!.world.ai.enemies.find((x) => x.id === e.enemy), me = session!.world.players.get(session!.localId);
        if (en && me && Math.hypot(en.pos.x - me.pos.x, en.pos.z - me.pos.z) < 60) {
          if (e.type === 'bossRage') hud.message(`${en.name} is ENRAGED!`, 2);
          else if (e.type === 'bossCall') hud.message(`${en.name} calls the guards!`, 2);
          else if (e.player === session!.localId) hud.message(`${en.name} is coming for YOU!`, 1.8);
        }
      }
      else if (e.type === 'gunReload' && e.player === session!.localId && !e.done) hud.message('Reloading…', 1);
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
        if (e.outcome === 'dead' && isOnline() && !world.map.dungeon && startSpectate()) continue;
        hud.message(e.outcome === 'extracted' ? (world.map.dungeon ? 'Dungeon done!' : 'Saved') : e.outcome === 'dead' ? 'You died' : me.deathCause === 'The host left the raid' ? 'The host left: the raid is over' : me.deathCause === 'Left the raid' ? 'You left the raid' : 'Raid time is up', 2.5);
        endRaid(e.outcome);
        return; // nothing more of this raid this frame
      }
    }

    if (session instanceof GuestSession) { // v1.203.0: connection trouble with the host
      const ms = session.silentMs();
      if (ms > 2500 && (netWarnT -= dt) <= 0) { netWarnT = 1; hud.message(`Connection to the host lost — waiting… (${Math.max(0, Math.ceil((HOST_GRACE - ms) / 1000))} s)`, 1.1); }
    }
    if (spect) { // spectator: the friend's view, the bar, the minimap — nothing else of our own HUD
      const ids = teammates();
      if (!ids.length || (session instanceof GuestSession && session.isHostGone)) { leaveSpectate(); return; }
      if (!ids.includes(spect.id)) { spect.id = ids[0]; renderer!.setView(spect.id); }
      const t = world.players.get(spect.id)!;
      audio?.update(world, spect.id, t.yaw, dt);
      renderer!.sync(alpha, t.yaw, t.pitch, dt, false);
      renderer!.scene.render();
      spectBar.set(spectName(spect.id), world.raidTimeLeft, ids.length > 1);
      hud.setHp(t.hp); // the friend's health
      hud.update(dt);
      return;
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
    const gun = world.gunOf(me);
    if (gun) { // v1.235.0: round type in the magazine + the other type you carry (R on a full magazine switches)
      const other = (gun.g.ammos ?? []).filter((a) => a !== gun.ammo).map((a) => world.count(me, a) ? ` · ${ITEMS[a].short} ${world.count(me, a)}` : '').join('');
      hud.setWeapon(ITEMS[gun.w.def].name, null, '', `${ITEMS[gun.ammo].short} ${gun.w.mag ?? 0} / ${world.count(me, gun.ammo)}${other}${(me.reloadT ?? -1) >= 0 ? ' · reloading' : ''}`);
    }
    else hud.setWeapon(wIt ? ITEMS[wIt.def].name : 'Unarmed', ammoDef ? world.count(me, ammoDef) : null, ammoDef === 'stones' ? 'Stones' : 'Arrows');
    document.getElementById('cross')?.classList.toggle('ads', !!gun && renderer!.aimAmount > .5); // v1.232.1: no crosshair over the red dot / iron sights
    document.getElementById('scope')?.classList.toggle('on', renderer!.scoped); // v1.237.0 SR-98 scope
    hud.setHp(me.hp);
    hud.setTimer(world.timed ? world.raidTimeLeft : null);
    if ((baseSaveT += dt) > 20) { baseSaveT = 0; commitTasks(); saveWorld(); } // v1.223.0 autosave (+ v1.224.0 task progress)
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
    const building = me.active === 3 && input.weapon === 3;
    touch.setAimAvailable(!!weapon && !building);
    touch.syncToggles();
    touch.setFireLabel(building ? (PIECES[input.build[0]]?.k === 'remove' ? 'REMOVE' : 'BUILD') : weapon === 'bow' || weapon === 'shooter' ? 'FIRE' : 'ATTACK');
    // build bar + the hammer's ghost
    {
      const canBuild = alive && !world.map.dungeon && !raidOver;
      let st = { ok: true, text: '' }, buildProg = 0;
      if (building) {
        const t = world.build.target(me, input.build), sp = PIECES[input.build[0]];
        renderer!.build?.setGhost(t, world.build.pieces);
        const prog = me.buildDur ? (me.buildT ?? 0) / me.buildDur : 0, hold = isTouch() ? 'hold BUILD' : 'hold click';
        if (t.salvage !== undefined) {
          const sv = world.build.salvage[t.salvage - 1], S = SALVAGE[sv.kind];
          st = t.ok ? { ok: true, text: `Pull apart: ${S.name} · ${S.give[1]} ${itemWord(S.give[0])} · ${sv.left} left · ${hold} (noisy!)` } : { ok: false, text: t.reason };
        } else if (t.repair !== undefined) {
          const pc = world.build.pieces.get(t.repair);
          st = pc ? { ok: t.ok, text: t.ok ? `Repair ${PIECE_NAME[pc.k]} · ${Math.ceil(pc.hp)}/${pc.max} · ${repairCost(pc.k)} ${itemWord(costOf(pc.k, pc.m)[0][0])} · ${hold}` : t.reason } : { ok: false, text: t.reason };
        } else if (sp.k === 'remove') {
          const pc = t.target !== undefined ? world.build.pieces.get(t.target) : null;
          st = pc ? { ok: true, text: `Take down ${PIECE_NAME[pc.k]}${isFurn(pc.k) ? '' : ` (${pc.m})`} · ${Math.ceil(pc.hp)}/${pc.max} · ${costOf(pc.k, pc.m).map(([it, n]) => `${Math.floor(n * REFUND * (pc.hp / pc.max))} ${itemWord(it)}`).join(' + ')} back · ${hold}` } : { ok: false, text: t.reason };
        } else {
          const mat = MATS[input.build[1]], k = sp.k as keyof typeof COST;
          st = t.ok ? { ok: true, text: `${sp.name} · ${costOf(k, mat.m).map(([it, n]) => `${n} ${itemWord(it)}`).join(' + ')} · ${hold} (${buildTime(k, mat.m).toFixed(1)} s)` } : { ok: false, text: t.reason || 'Aim at the ground in the build area' };
        }
        if (prog > 0) st = { ok: true, text: `${t.salvage !== undefined ? 'Pulling apart' : t.repair !== undefined ? 'Repairing' : sp.k === 'remove' ? 'Taking down' : 'Building'}… ${Math.round(Math.min(1, prog) * 100)}%` };
        buildProg = prog;
      } else renderer!.build?.setGhost(null);
      buildBar.update(building, canBuild && !inv.open && playing, input.build, MATS.map((m) => world.build.matCount(me, m.item)), st, buildProg, toolLine(me, MATS[input.build[1]]?.m));
    }
    { // v1.215.0 purge meter
      const pb = document.getElementById('purgeBar');
      if (pb) {
        const r = world.purge.rate(), on = !!session && !world.map.dungeon && r > 0 && playing && !raidOver;
        pb.classList.toggle('on', on);
        if (on) {
          const eta = (100 - world.purge.meter) / r, mm = Math.floor(eta / 60), ss = Math.floor(eta % 60);
          const left = world.purge.alive(), busy = left > 0;
          const put = (q: string, t: string) => { const el = pb.querySelector(q) as HTMLElement; if (el.dataset.v !== t) { el.dataset.v = t; el.textContent = t; } };
          put('.pgL', `Raid Lv ${world.purge.level()}`);
          put('.pgT', busy ? `⚔️ ${left}` : `${mm}:${String(ss).padStart(2, '0')}`);
          pb.classList.toggle('hot', busy || world.purge.meter > 85);
        }
      }
    }
    const it = alive ? world.findInteractable(me) : null;
    const cutHint = alive && me.tangled ? (me.cutT >= 0 ? null : 'Cut the bolas off (2 s)') : undefined;
    if (cutHint !== undefined) hud.setPrompt(cutHint ? `${isTouch() ? 'USE' : '[E]'} ${cutHint}` : null);
    else hud.setPrompt(it ? it.type === 'lock' ? `🔒 ${it.label}` : it.type === 'breakable' ? `${isTouch() ? 'ATTACK' : 'Click'} to hit · ${it.label}` : it.type === 'door' || it.type === 'storage' || it.type === 'bed' || it.type === 'bench' ? `${isTouch() ? 'USE' : '[E]'} ${it.label}` : `${isTouch() ? 'USE' : '[E]'} ${it.type === 'loot' ? 'Pick up' : 'Search'} ${it.label}` : null);
    const groundSt = it && it.type === 'loot' ? world.loot.find((l) => l.id === it.id)?.item : undefined;
    hud.setLootCard(groundSt && groundSt.stats ? lootCardHtml(groundSt, me.inv.equip) : null, groundSt?.uid ?? '');
    if (cutHint !== undefined) touch.setUse(cutHint);
    else touch.setUse(it && it.type !== 'breakable' && it.type !== 'lock' ? it.type === 'door' || it.type === 'storage' || it.type === 'bed' || it.type === 'bench' ? it.label : `${it.type === 'loot' ? 'Pick up' : 'Search'} ${it.label}` : null);
    const used = me.inv.backpack.filter(Boolean).length;
    hud.setCarried(isTouch() ? [] : [`TAB inventory (${used}/${me.inv.backpack.length}) · E interact · H bandage · B build`]);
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
      tracker.facts.hp = Math.round(me.hp); if (!session!.away) tracker.tick(dt);
      // v1.224.0: "bring it to your base" = standing near one of your foundations
      if (!world.map.dungeon && (homeT -= dt) <= 0) {
        homeT = 1;
        const home = [...world.build.pieces.values()].some((pc) => pc.k === 'found' && Math.hypot(cellX(pc.i) + BUILD.cell / 2 - me.pos.x, cellZ(pc.j) + BUILD.cell / 2 - me.pos.z) < 12);
        if (home) {
          tracker.event('home');
          if (hotAt >= 0 && me.inv.backpack.some((x) => x?.def === 'q_package')) tracker.facts.hot = Math.min(tracker.facts.hot ?? Infinity, world.elapsed - hotAt);
        }
      }
      if (tracker.visit(areaAt(world.map, me.pos.x, me.pos.z))) trackT = 0;
      for (const sp of spotsAt(world.map, me.pos)) if (tracker.event(sp)) trackT = 0;
      if ((trackT -= dt) <= 0) { trackT = 1; const tl = tracker.check(me.inv); taskToast.push(tl); if (tl.some((l) => l.endsWith(' ✓'))) commitTasks(); taskTrack.set(tracker.view(me.inv), document.getElementById('dgTrack')); }
    }
    if (me && me.status === 'alive' && (achT -= dt) <= 0) { // v1.228.0 places + legendary finds
      achT = 1;
      const A = profiles.get().ach;
      const area = world.map.dungeon ? null : areaAt(world.map, me.pos.x, me.pos.z);
      if (area && !A?.got[`area:${area}`]) achieve({ k: 'area', id: area });
      for (const it of [...me.inv.backpack, ...Object.values(me.inv.equip)]) if (it?.uid && rarityOf(it) === 'legendary' && !A?.leg?.includes(it.uid)) achieve({ k: 'legend', uid: it.uid, name: ITEMS[it.def]?.name ?? 'item' });
    }
    taskToast.update(dt); clueCard.update(dt); ach.update(dt);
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
  start.status('Getting the game ready…');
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
