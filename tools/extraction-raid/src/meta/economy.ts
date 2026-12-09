// Out-of-raid rules: profile, stash, loadout and raid settlement. (No shop or currency: progression = the gear you extract.)
// Every function is pure: (profile, request) → { ok, profile, ... }. The client applies them locally for now;
// later a server runs the same functions and the client only sends requests (server-authoritative).
import { ECONOMY } from '../sim/config';
import type { HudLayout } from '../ui/hudLayout';
import { EQUIP_SLOTS, type Inventory, newInventory, bagOf, bagSize } from '../sim/inventory';
/** v1.220.0 (Dainis): no stash any more — what you carry out stays in your backpack; the lobby is just Solo / Co-op. */
export const ECON = { noStash: true };
import { type EquipSlot, ITEMS, type ItemStack, newStack } from '../sim/items';
import { rollItem , upgradeInventory } from '../sim/itemGen';
import { RAID_AMMO } from '../sim/lootConfig';
import { addStack } from '../sim/inventory';
import { TOOLS, type ToolId } from '../sim/locks';
import { type RaidFacts, type TaskNews, type TaskState, PACK_START, STASH_START, applyLobby, applyRaid, claimable, failRaid, newTaskState, packSizeOf, questSpawns, stashSizeOf, taskById } from './tasks';
import { durabilityOf } from '../sim/armor';
import { crateSize, isCrate, rollCrate } from './crates';
import { boxAccepts, boxContents, boxEmpty, boxSlots, isBox, putInBoxes } from './boxes';

export interface Profile {
  version: 3;
  stash: (ItemStack | null)[];
  /** What the player takes into the next raid (equipment, backpack contents, hotbar). */
  loadout: Inventory;
  stats: { raids: number; extracted: number; died: number; mia: number };
  settings: { sensitivity: number; showFps: boolean; graphics?: 'auto' | 'low' | 'medium' | 'high'; /** Sound-effects volume 0–1 (default 0.8; everything except music). */ volume?: number; /** Music volume 0–1 (default 0.8). */ music?: number; /** Enemy voices (text-to-speech), default on. */ voices?: boolean; /** Custom touch HUD (positions, sizes, opacity); absent = default layout. */ hudLayout?: HudLayout };
  /** Raid currently in progress. While set, the loadout is "inside the raid" and can't be touched. */
  activeRaid: { id: string; startedAt: number } | null;
  /** When this copy was last saved (ms). Used to pick the newest copy between devices / the cloud. */
  savedAt?: number;
  /** Ids of raids already paid out (prevents double rewards). */
  settled: string[];
  /** One-time gifts already given to this profile (e.g. 'bandage1' = 3 bandages when bandages came in). */
  gifts?: string[];
  /** Story tasks: confirmed progress, completed / claimed tasks, stash slots earned (v1.158.0). */
  tasks: TaskState;
  /** Permanent unlocks (v1.175.0): 'ice_pick' = carried out of a raid once → a permanent utility tool. */
  unlocks?: string[];
  /** v1.228.0 achievements (meta/achievements.ts) */
  ach?: import('./achievements').AchState;
  /** v1.221.2 (Dainis: "I logged in and my base is gone"): your base on the main map — the build pieces (wire format,
   *  boxes keep what is in them; sleeping-mat owner 1 = you) + the purge meter. Kept between raids, whatever happens. */
  base?: { wire: unknown[]; meter: number; at: number };
  /** v1.219.0 permanent tools' wear (tool id → durability left). Never lost; repaired at a workbench in a raid. */
  toolDur?: Record<string, number>;
  /** Short summary of the last finished raid, shown on the Camp page (v1.170.5). */
  lastRaid?: { outcome: Outcome; at: number; time: number; extract: string | null; kept: number; lost: number };
}

export type Outcome = 'extracted' | 'dead' | 'mia' | 'abandoned';
export interface RaidReport { raidId: string; outcome: Outcome; inventory: Inventory; time: number; extract: string | null; /** Task facts (v1.158.0); used only when extracted. */ facts?: RaidFacts; /** v1.219.0 tool wear at the end (any outcome) */ tools?: Record<string, number> }
export interface Receipt {
  raidId: string; outcome: Outcome; time: number; extract: string | null;
  kept: ItemStack[]; // equipment + supplies kept (moved to stash or still equipped)
  lost: ItemStack[]; // everything lost on a failed raid
  overflow: ItemStack[]; // kept items that did not fit in the stash (left in the backpack)
  /** Task progress confirmed by this raid (extracted only). */
  tasks?: TaskNews;
  /** Permanent tools unlocked by this raid (v1.175.0); `already` = carried out again, nothing new. */
  unlocked?: { def: string; already: boolean }[];
}
/** Items that unlock for good when carried out of a raid (v1.175.0). */
export const PERMANENT_TOOLS = ['ice_pick'];

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

/**
 * Make a slot list `size` long without ever losing an item (v1.160.0): items in slots past the new end move into
 * free slots before it; if there is no room, the list stays longer (the extra slots go away once they are empty).
 */
export function fitSlots<T>(arr: (T | null)[], size: number): (T | null)[] {
  if (arr.length === size) return arr;
  const out: (T | null)[] = arr.slice(0, size);
  while (out.length < size) out.push(null);
  for (const it of arr.slice(size)) {
    if (!it) continue;
    const i = out.indexOf(null);
    if (i >= 0) out[i] = it; else out.push(it);
  }
  return out;
}
/** Stash + backpack sizes always follow the claimed task rewards (stash 20 → 50, backpack 10 → 20). */
export function fitProfile(p: Profile): Profile {
  if (!p.tasks) p.tasks = newTaskState();
  p.tasks.stashBonus = stashSizeOf(p.tasks) - STASH_START;
  if (Array.isArray(p.stash)) p.stash = fitSlots(p.stash, stashSizeOf(p.tasks));
  if (p.loadout && Array.isArray(p.loadout.backpack)) p.loadout.backpack = fitSlots(p.loadout.backpack, bagSize(p.loadout)); // v1.220.0: the bag you wear
  return p;
}

/** Remove fields of the old currency system from a saved profile (money, earnings stats). */
export function stripCurrency(p: any): Profile {
  if (!p || typeof p !== 'object') return p;
  const { money: _m, ...rest } = p;
  if (rest.stats) { const { earned: _e, bestRaid: _b, spent: _s, ...st } = rest.stats; rest.stats = st; }
  upgradeInventory(rest.loadout); upgradeInventory(rest.stash); // v1.240.0 bows / arrows → rifles / rounds
  // Bandages came back (v1.94.0): every existing profile gets 3 once, on the hotbar if a quick slot is free.
  const gifts: string[] = Array.isArray(rest.gifts) ? rest.gifts : [];
  if (!gifts.includes('bandage1') && Array.isArray(rest.stash)) {
    addToStash(rest.stash, 'bandage', 3);
    const q = rest.loadout?.quick;
    if (Array.isArray(q) && !q.includes('bandage')) { const i = q.indexOf(null); if (i >= 0) q[i] = 'bandage'; }
    rest.gifts = [...gifts, 'bandage1'];
  }
  // Tasks came in (v1.158.0): existing players keep the stash size they have; task rewards add on top.
  if (!rest.tasks || typeof rest.tasks !== 'object') rest.tasks = newTaskState();
  else rest.tasks = { ...newTaskState(), ...rest.tasks };
  // v1.160.0: stash and backpack sizes come from the story tasks (stash 20 → 50, backpack 10 → 20). Items are never lost.
  return fitProfile(rest as Profile);
}
const fail = (p: Profile, error: string) => ({ ok: false as const, profile: p, error });

export function newProfile(): Profile {
  const loadout = newInventory(bagOf('backpack_basic'));
  loadout.equip.melee = rollItem('axe', 'common'); // starter axe with its own Common stats
  loadout.equip.backpack = { def: 'backpack_basic', qty: 1 };
  const p: Profile = {
    version: 3, stash: Array(STASH_START).fill(null), loadout, tasks: newTaskState(),
    stats: { raids: 0, extracted: 0, died: 0, mia: 0 },
    settings: { sensitivity: 1, showFps: true, graphics: 'auto' }, activeRaid: null, settled: [], gifts: ['bandage1'],
  };
  p.loadout.quick[0] = 'bandage';
  for (const [def, qty] of ECONOMY.starterStash) { if (ECON.noStash) addStack(p.loadout, { def, qty }); else addToStash(p.stash, def, qty); }
  return p;
}

// ---- Stash helpers -------------------------------------------------------------------------
export function stashRoom(stash: (ItemStack | null)[], def: string) {
  const d = ITEMS[def];
  return stash.reduce((a, s) => a + (!s ? d.maxStack : s.def === def ? d.maxStack - s.qty : 0), 0);
}
/** Put an exact item instance (uid / stats / durability unchanged) into the first free stash slot. */
export function addInstanceToStash(stash: (ItemStack | null)[], st: ItemStack): number {
  const i = stash.findIndex((s) => !s);
  if (i < 0) return 0;
  stash[i] = st;
  return 1;
}
/** Adds as much as fits; returns the amount added. */
export function addToStash(stash: (ItemStack | null)[], def: string, qty: number, dur?: number): number {
  const d = ITEMS[def];
  let left = qty;
  for (const s of stash) if (left && s && s.def === def && s.qty < d.maxStack) { const k = Math.min(left, d.maxStack - s.qty); s.qty += k; left -= k; }
  for (let i = 0; i < stash.length && left > 0; i++) if (!stash[i]) {
    const k = Math.min(left, d.maxStack);
    stash[i] = newStack(def, k);
    if (dur !== undefined && stash[i]!.dur !== undefined) stash[i]!.dur = dur;
    left -= k;
  }
  return qty - left;
}
const hasWeapon = (inv: Inventory) => (['primary', 'secondary', 'melee'] as EquipSlot[]).some((s) => !!inv.equip[s]);

// ---- Raid lifecycle ------------------------------------------------------------------------
/** Lock the loadout into a raid. Gives a free melee weapon if the player has no weapon at all. */
export function startRaid(prev: Profile, raidId: string, now = Date.now()) {
  if (prev.activeRaid) return fail(prev, 'A raid is already in progress');
  const p = clone(prev);
  if (!p.loadout.equip.backpack) p.loadout.equip.backpack = { def: 'backpack_basic', qty: 1 };
  let freeMelee = false;
  if (!hasWeapon(p.loadout)) { p.loadout.equip.melee = rollItem(ECONOMY.freeMelee, 'common'); freeMelee = true; }
  p.activeRaid = { id: raidId, startedAt: now };
  // Raid ammo: free for each ranged weapon you bring (ammo is not kept after the raid).
  const kit = clone(p.loadout);
  if (p.unlocks?.length) kit.perma = [...p.unlocks]; // permanent tools come along (not as items)
  // v1.219.0: the permanent tools' wear rides along too (a tool you have but never used = full)
  const tools: Record<string, number> = {};
  for (const t of Object.keys(TOOLS) as ToolId[]) if (p.unlocks?.includes(t)) tools[t] = p.toolDur?.[t] ?? TOOLS[t].dur;
  if (Object.keys(tools).length) (kit as any).tools = tools;
  const qs = questSpawns(p.tasks ?? newTaskState());
  if (qs.length) kit.quests = qs; // v1.196.0: courier items appear only while their task is active
  const ammo = new Set<string>();
  for (const s of ['primary', 'secondary'] as EquipSlot[]) { const w = kit.equip[s]; const a = w && !ITEMS[w.def].gun && !ITEMS[w.def].legacy && ITEMS[w.def].ammo; if (a) ammo.add(a); } // v1.240.0: rifles get no free rounds
  for (const a of ammo) addStack(kit, { def: a, qty: (RAID_AMMO as Record<string, number>)[a] ?? 20 });
  return { ok: true as const, profile: p, kit, freeMelee };
}

/**
 * Pay out a finished raid exactly once.
 * Extracted: equipment stays equipped, backpack equipment moves to the stash (ammo, keys and old valuables are dropped).
 * Failed (dead / MIA / abandoned): the whole loadout is lost; the stash is untouched.
 */
export function settleRaid(prev: Profile, r: RaidReport) {
  if (prev.settled.includes(r.raidId)) return fail(prev, 'Raid already settled');
  if (!prev.activeRaid || prev.activeRaid.id !== r.raidId) return fail(prev, 'Unknown raid');
  const p = clone(prev);
  const receipt: Receipt = { raidId: r.raidId, outcome: r.outcome, time: r.time, extract: r.extract, kept: [], lost: [], overflow: [] };
  if (r.outcome === 'extracted') {
    const inv = clone(r.inventory); delete inv.perma; delete inv.quests; delete (inv as any).tools;
    // 0. Permanent tools carried out unlock for good (never twice) — they don't go to the stash (v1.175.0)
    for (const def of PERMANENT_TOOLS) {
      if (![...inv.backpack, ...Object.values(inv.equip)].some((s) => s?.def === def)) continue;
      const have = (p.unlocks ??= []).includes(def);
      if (!have) p.unlocks.push(def);
      (receipt.unlocked ??= []).push({ def, already: have });
    }
    // 1. Drop raid-only items (ammo, keys, legacy valuables). Only current equipment is kept;
    // legacy items (old saves) are never handed out as raid rewards.
    const keep = (st: ItemStack | null) => (!st || !!ITEMS[st.def].fixed || (!ITEMS[st.def].legacy && ECONOMY.persistentCategories.includes(ITEMS[st.def].category))) ? st : null;
    inv.backpack = inv.backpack.map(keep);
    for (const s of EQUIP_SLOTS) inv.equip[s] = keep(inv.equip[s]);
    // 2. Equipment stays equipped; backpack contents go to the stash (what doesn't fit stays in the backpack).
    for (const s of EQUIP_SLOTS) { const st = inv.equip[s]; if (st && !ITEMS[st.def].fixed) receipt.kept.push({ ...st }); }
    // v1.220.0 NO STASH: what you carry out stays in your backpack for the next raid
    if (ECON.noStash) for (const st of inv.backpack) if (st) receipt.kept.push({ ...st });
    if (!ECON.noStash) inv.backpack = inv.backpack.map((st) => {
      if (!st) return null;
      // v1.193.0: a storage box that takes this kind of item gets it first, the rest goes to free stash slots
      const inBox = putInBoxes(p.stash, st);
      const rest = st.qty - inBox;
      const moved = inBox + (!rest ? 0 : st.uid ? addInstanceToStash(p.stash, st) : addToStash(p.stash, st.def, rest, st.dur));
      if (moved) receipt.kept.push(st.uid ? st : { def: st.def, qty: moved, ...(st.dur !== undefined ? { dur: st.dur } : {}) });
      if (moved === st.qty) return null;
      if (st.uid) { receipt.overflow.push(st); return st; } // a unique item stays whole in the backpack
      receipt.overflow.push({ def: st.def, qty: st.qty - moved });
      return { def: st.def, qty: st.qty - moved };
    });
    p.loadout = inv;
    p.stats.extracted++;
    // Task progress from this raid counts only now, after a successful extraction.
    if (r.facts) { const t = applyRaid(p.tasks ?? newTaskState(), r.facts, r.inventory); p.tasks = t.state; receipt.tasks = t.news; }
  } else {
    const lost = r.outcome === 'abandoned' ? prev.loadout : r.inventory; // abandoned: the loadout that went in
    for (const s of EQUIP_SLOTS) { const st = lost.equip[s]; if (st && !ITEMS[st.def].fixed) receipt.lost.push({ ...st }); }
    for (const st of lost.backpack) if (st) receipt.lost.push({ ...st });
    const quick = p.loadout.quick;
    p.loadout = newInventory(bagOf('backpack_basic'));
    p.loadout.equip.backpack = { def: 'backpack_basic', qty: 1 };
    p.loadout.quick = quick; // hotbar assignments are preferences, not items
    if (ECON.noStash) { addStack(p.loadout, { def: 'bandage', qty: 2 }); p.loadout.equip.melee = rollItem(ECONOMY.freeMelee, 'common'); } // v1.220.0: you start over with the axe, the starter bag and 2 bandages
    if (r.outcome === 'dead') p.stats.died++; else p.stats.mia++;
    p.tasks = failRaid(p.tasks ?? newTaskState()); // the extraction streak starts again
  }
  // v1.219.0: permanent tools keep their wear whatever happened (they are never lost)
  if (r.tools) p.toolDur = { ...(p.toolDur ?? {}), ...r.tools };
  p.stats.raids++;
  p.lastRaid = { outcome: r.outcome, at: Date.now(), time: Math.round(r.time), extract: r.extract, kept: receipt.kept.length, lost: receipt.lost.length };
  p.activeRaid = null;
  p.settled = [...p.settled, r.raidId].slice(-100);
  fitProfile(p);
  return { ok: true as const, profile: p, receipt };
}

// ---- Stash / loadout management ------------------------------------------------------------
/** `bx` = slot `i` inside the storage box that sits in stash slot `b` (v1.193.0). */
export type LobbyRef = { kind: 'st'; i: number } | { kind: 'bp'; i: number } | { kind: 'eq'; slot: EquipSlot } | { kind: 'bx'; b: number; i: number };
export type LobbyAction =
  | { type: 'move'; from: LobbyRef; to: LobbyRef }
  | { type: 'equip'; from: LobbyRef }
  | { type: 'unequip'; from: LobbyRef }
  | { type: 'store'; from: LobbyRef } // backpack → stash
  | { type: 'pack'; from: LobbyRef } // stash → backpack
  | { type: 'assignQuick'; index: number; def: string | null }
  /** v1.171.0: throw an item away for good (stash or backpack; not equipped, not fixed). */
  | { type: 'discard'; from: LobbyRef }
  /** v1.171.0: throw away every Common-rarity weapon / armour piece lying in the stash. */
  | { type: 'discardCommon' }
  /** v1.199.0: tidy the stash — join stacks, then storage boxes, crates, weapons, armour, … best rarity first. */
  | { type: 'sortStash' }
  /** v1.172.0: break a weapon / armour piece into scrap parts (amount by rarity). */
  | { type: 'scrap'; from: LobbyRef }
  /** v1.172.0: scrap every Common weapon / armour piece in the stash at once. */
  | { type: 'scrapCommon' }
  /** v1.172.0: spend scrap parts at the workbench. */
  | { type: 'craft'; recipe: string }
  /** v1.196.0: use one repair kit on a worn armour piece / helmet / weapon (back to full durability). */
  | { type: 'repair'; from: LobbyRef }
  /** v1.193.0: put an item into a storage box (`box` = that box's stash slot, else the first box that takes it). */
  | { type: 'boxIn'; from: LobbyRef; box?: number };

const boxAt = (p: Profile, b: number) => { const x = Number.isInteger(b) ? p.stash[b] : null; return x && isBox(x.def) ? x : null; };
const valid = (p: Profile, r: LobbyRef) =>
  r.kind === 'st' ? Number.isInteger(r.i) && r.i >= 0 && r.i < p.stash.length
    : r.kind === 'bp' ? Number.isInteger(r.i) && r.i >= 0 && r.i < p.loadout.backpack.length
      : r.kind === 'bx' ? !!boxAt(p, r.b) && Number.isInteger(r.i) && r.i >= 0 && r.i < boxSlots(boxAt(p, r.b)!).length
        : EQUIP_SLOTS.includes(r.slot);
export const lget = (p: Profile, r: LobbyRef) => (r.kind === 'st' ? p.stash[r.i] : r.kind === 'bp' ? p.loadout.backpack[r.i] : r.kind === 'bx' ? (boxAt(p, r.b)?.box?.[r.i] ?? null) : p.loadout.equip[r.slot]);
const lset = (p: Profile, r: LobbyRef, s: ItemStack | null) => { if (r.kind === 'st') p.stash[r.i] = s; else if (r.kind === 'bp') p.loadout.backpack[r.i] = s; else if (r.kind === 'bx') boxSlots(boxAt(p, r.b)!)[r.i] = s; else p.loadout.equip[r.slot] = s; };
const accepts = (p: Profile, r: LobbyRef, def: string) => (r.kind === 'eq' ? !!ITEMS[def].equip?.includes(r.slot) : r.kind === 'bx' ? boxAccepts(boxAt(p, r.b)!.def, def) : true);
export const refKeyL = (r: LobbyRef) => (r.kind === 'eq' ? `eq:${r.slot}` : r.kind === 'bx' ? `bx:${r.b}:${r.i}` : `${r.kind}:${r.i}`);

function moveL(p: Profile, from: LobbyRef, to: LobbyRef): boolean {
  if (!valid(p, from) || !valid(p, to) || refKeyL(from) === refKeyL(to)) return false;
  const a = lget(p, from), b = lget(p, to);
  if (!a || !accepts(p, to, a.def) || ITEMS[a.def].fixed || (b && ITEMS[b.def].fixed)) return false;
  // Reward crates and storage boxes live in the stash only (they are opened in the lobby, never carried into a raid).
  const stashOnly = (d: string) => isCrate(d) || isBox(d);
  if ((stashOnly(a.def) && to.kind !== 'st') || (b && stashOnly(b.def) && from.kind !== 'st')) return false;
  if (b && b.def === a.def && ITEMS[a.def].maxStack > 1 && !a.uid && !b.uid) {
    const k = Math.min(a.qty, ITEMS[a.def].maxStack - b.qty);
    if (k <= 0) return false;
    b.qty += k; a.qty -= k;
    if (!a.qty) lset(p, from, null);
    return true;
  }
  if (b && !accepts(p, from, b.def)) return false;
  lset(p, to, a); lset(p, from, b);
  return true;
}

export function lobbyAction(prev: Profile, a: LobbyAction) {
  if (prev.activeRaid) return fail(prev, 'Your gear is in a raid');
  const p = clone(prev);
  let ok = false, error = '';
  switch (a.type) {
    case 'move': ok = moveL(p, a.from, a.to); break;
    case 'equip': {
      const st = valid(p, a.from) ? lget(p, a.from) : null;
      const slots = st && ITEMS[st.def].equip;
      if (!st || !slots || a.from.kind === 'eq') { error = 'Cannot be equipped'; break; }
      const target = slots.find((s) => !p.loadout.equip[s]) ?? slots[0];
      ok = moveL(p, a.from, { kind: 'eq', slot: target });
      break;
    }
    case 'unequip': {
      if (a.from.kind !== 'eq') break;
      const i = p.stash.findIndex((s) => !s);
      if (i < 0) { error = 'Stash is full'; break; }
      ok = moveL(p, a.from, { kind: 'st', i });
      break;
    }
    case 'store': case 'pack': {
      const st = valid(p, a.from) ? lget(p, a.from) : null;
      if (!st || ITEMS[st.def].fixed) break;
      if (a.type === 'pack' && isCrate(st.def)) { error = 'Crates stay in your stash: open them here'; break; }
      if (a.type === 'pack' && isBox(st.def)) { error = 'Storage boxes stay in your stash'; break; }
      if (a.type === 'store' && a.from.kind === 'st') break;
      const target = a.type === 'store' ? p.stash : p.loadout.backpack;
      const d = ITEMS[st.def];
      // Merge into stacks first, then an empty slot.
      for (const s of target) if (st.qty && s && s !== st && s.def === st.def && s.qty < d.maxStack) { const k = Math.min(st.qty, d.maxStack - s.qty); s.qty += k; st.qty -= k; }
      if (st.qty) {
        const i = target.findIndex((s) => !s);
        if (i < 0) { error = a.type === 'store' ? 'Stash is full' : 'Backpack is full'; ok = st.qty !== lget(prev, a.from)!.qty; break; }
        target[i] = { ...st };
      }
      lset(p, a.from, null);
      ok = true;
      break;
    }
    case 'discard': {
      const st = valid(p, a.from) ? lget(p, a.from) : null;
      if (!st || a.from.kind === 'eq' || ITEMS[st.def].fixed) { error = 'Cannot throw this away'; break; }
      if (isBox(st.def) && !boxEmpty(st)) { error = 'Empty the box first'; break; }
      lset(p, a.from, null);
      if (!p.stash.some((x) => x?.def === st.def) && !boxContents(p.stash).some((x) => x?.def === st.def) && !p.loadout.backpack.some((x) => x?.def === st.def)) p.loadout.quick = p.loadout.quick.map((d) => (d === st.def ? null : d));
      ok = true; break;
    }
    case 'sortStash': {
      p.stash = sortedStash(p.stash);
      ok = true; break;
    }
    case 'discardCommon': {
      let n = 0;
      p.stash = p.stash.map((x) => { if (x && isCommonGear(x)) { n++; return null; } return x; });
      if (!n) { error = 'No Common weapons or armour in your stash'; break; }
      ok = true; break;
    }
    case 'scrap': {
      const st = valid(p, a.from) ? lget(p, a.from) : null;
      if (!st || a.from.kind === 'eq' || !canScrap(st)) { error = 'Only weapons and armour can be scrapped'; break; }
      lset(p, a.from, null);
      const n = scrapValue(st);
      if (stashAdd(p.stash, 'scrap', n) < n) { error = 'No room in the stash for the parts'; break; }
      p.tasks = applyLobby(p.tasks ?? newTaskState(), 'scrap', n);
      ok = true; break;
    }
    case 'scrapCommon': {
      let n = 0, parts = 0;
      p.stash = p.stash.map((x) => { if (x && isCommonGear(x)) { n++; parts += scrapValue(x); return null; } return x; });
      if (!n) { error = 'No Common weapons or armour in your stash'; break; }
      if (stashAdd(p.stash, 'scrap', parts) < parts) { error = 'No room in the stash for the parts'; break; }
      p.tasks = applyLobby(p.tasks ?? newTaskState(), 'scrap', parts);
      ok = true; break;
    }
    case 'craft': {
      const r = RECIPES.find((x) => x.id === a.recipe);
      if (!r) break;
      if (scrapCount(p) < r.cost) { error = `You need ${r.cost} scrap parts`; break; }
      takeScrap(p, r.cost); // parts first: an emptied slot can take the new item
      if (stashAdd(p.stash, r.out, r.qty) < r.qty) { error = 'Stash is full'; break; }
      p.tasks = applyLobby(p.tasks ?? newTaskState(), 'craft', 1);
      ok = true; break;
    }
    case 'repair': {
      const st = valid(p, a.from) ? lget(p, a.from) : null;
      const d = st ? durabilityOf(st) : null;
      if (!st || !d) { error = 'Only armour, helmets and weapons can be repaired'; break; }
      if ((st.dur ?? d.max) >= d.max) { error = 'It is not worn'; break; }
      if (!takeItem(p, 'repair_kit', 1)) { error = 'You need a repair kit'; break; }
      st.dur = d.max;
      ok = true; break;
    }
    case 'boxIn': {
      const st = valid(p, a.from) ? lget(p, a.from) : null;
      if (!st || a.from.kind === 'eq' || a.from.kind === 'bx' || ITEMS[st.def].fixed) break;
      if (a.box !== undefined && (!boxAt(p, a.box) || !boxAccepts(boxAt(p, a.box)!.def, st.def))) { error = 'That box does not take this item'; break; }
      if (!p.stash.some((x) => x && boxAccepts(x.def, st.def))) { error = 'No storage box for this item'; break; }
      const k = putInBoxes(p.stash, st, a.box);
      if (!k) { error = 'The box is full'; break; }
      st.qty -= k;
      if (!st.qty) lset(p, a.from, null);
      ok = true; break;
    }
    case 'assignQuick': {
      if (!Number.isInteger(a.index) || a.index < 0 || a.index >= p.loadout.quick.length) break;
      if (a.def !== null && !ITEMS[a.def]?.quick) { error = 'Only consumables go on the hotbar'; break; }
      if (a.def) p.loadout.quick = p.loadout.quick.map((d) => (d === a.def ? null : d));
      p.loadout.quick[a.index] = a.def; ok = true;
      break;
    }
  }
  if (!ok) return fail(prev, error || 'Not allowed');
  // Partial "store" keeps whatever moved; total item count never changes.
  return { ok: true as const, profile: fitProfile(p) };
}

// ---- Scrapping + workbench (v1.172.0) ----
/** Scrap parts per rarity. Exclusive boss gear counts by its rarity too. */
export const SCRAP_VALUE: Record<string, number> = { common: 1, uncommon: 2, rare: 4, epic: 7, legendary: 12 };
export const canScrap = (x: ItemStack) => !!ITEMS[x.def].equip && !ITEMS[x.def].fixed && ITEMS[x.def].category !== 'backpack';
export const scrapValue = (x: ItemStack) => SCRAP_VALUE[x.rarity ?? ITEMS[x.def].rarity] ?? 1;
/** Workbench recipes: scrap parts → supplies for the next raid. */
const SORT_CATS = ['storage', 'crate', 'weapon', 'armor', 'helmet', 'backpack', 'material', 'medical', 'throwable', 'ammo', 'tool', 'key', 'quest', 'provisions', 'valuable'];
const RAR_ORDER = ['legendary', 'epic', 'rare', 'uncommon', 'common'];
/** v1.199.0: the stash sorted (same length, empty slots at the end): stackables joined into full stacks first. */
export function sortedStash(stash: (ItemStack | null)[]): (ItemStack | null)[] {
  const items: ItemStack[] = [];
  const pile = new Map<string, number>();
  for (const st of stash) {
    if (!st) continue;
    const d = ITEMS[st.def];
    if (!st.uid && !st.box && !st.stats && d && d.maxStack > 1) pile.set(st.def + (st.crate ? '#c' : ''), (pile.get(st.def + (st.crate ? '#c' : '')) ?? 0) + st.qty);
    else items.push(st);
  }
  for (const [key, total] of pile) {
    const def = key.replace('#c', ''), max = ITEMS[def].maxStack;
    for (let left = total; left > 0; left -= max) items.push({ def, qty: Math.min(max, left), ...(key.endsWith('#c') ? { crate: true } : {}) });
  }
  const cat = (s: ItemStack) => { const i = SORT_CATS.indexOf(ITEMS[s.def]?.category ?? ''); return i < 0 ? 99 : i; };
  const rar = (s: ItemStack) => { const i = RAR_ORDER.indexOf(s.rarity ?? ITEMS[s.def]?.rarity ?? 'common'); return i < 0 ? 9 : i; };
  items.sort((a, b) => cat(a) - cat(b) || rar(a) - rar(b) || ITEMS[a.def].name.localeCompare(ITEMS[b.def].name) || b.qty - a.qty);
  return [...items, ...Array(Math.max(0, stash.length - items.length)).fill(null)];
}

export const RECIPES = [
  { id: 'bandage', out: 'bandage', qty: 1, cost: 3, label: 'Bandage' },
  { id: 'bolas', out: 'bolas', qty: 1, cost: 4, label: 'Bolas' }, // v1.181.0
  { id: 'repair_kit', out: 'repair_kit', qty: 1, cost: 60, label: 'Repair kit' }, // v1.199.0 (Dainis): very expensive on purpose (was 6)
];
export const scrapCount = (p: Profile) => [...p.stash, ...boxContents(p.stash), ...p.loadout.backpack].reduce((n, x) => n + (x?.def === 'scrap' ? x.qty : 0), 0);
/** Add items to the stash, putting them in a storage box that takes them first (v1.193.0). Returns the amount added. */
export function stashAdd(stash: (ItemStack | null)[], def: string, qty: number) {
  const inBox = putInBoxes(stash, { def, qty });
  return inBox + (qty > inBox ? addToStash(stash, def, qty - inBox) : 0);
}
/** Count / take any stackable item from the stash, its boxes and the backpack (repair kits). */
export const itemCount = (p: Profile, def: string) => [...p.stash, ...boxContents(p.stash), ...p.loadout.backpack].reduce((n, x) => n + (x?.def === def ? x.qty : 0), 0);
function takeItem(p: Profile, def: string, n: number) {
  if (itemCount(p, def) < n) return false;
  const boxes = p.stash.filter((b) => b && isBox(b.def) && b.box).map((b) => b!.box!);
  for (const arr of [p.stash, ...boxes, p.loadout.backpack]) for (let i = 0; i < arr.length && n > 0; i++) {
    const x = arr[i]; if (x?.def !== def) continue;
    const k = Math.min(n, x.qty); x.qty -= k; n -= k; if (!x.qty) arr[i] = null;
  }
  return true;
}
function takeScrap(p: Profile, n: number) {
  const boxes = p.stash.filter((b) => b && isBox(b.def) && b.box).map((b) => b!.box!);
  for (const arr of [p.stash, ...boxes, p.loadout.backpack]) for (let i = 0; i < arr.length && n > 0; i++) {
    const x = arr[i]; if (x?.def !== 'scrap') continue;
    const k = Math.min(n, x.qty); x.qty -= k; n -= k; if (!x.qty) arr[i] = null;
  }
}

/** A generated Common weapon / armour piece (the bulk 'throw away all Common' button only takes these). */
export const isCommonGear = (x: ItemStack) => !!x.uid && (x.rarity ?? ITEMS[x.def].rarity) === 'common' && !!ITEMS[x.def].equip;
/** How many items sit beyond the stash's real size (old saves kept them when the stash shrank). */
export const stashOver = (p: Profile) => Math.max(0, p.stash.filter(Boolean).length - stashSizeOf(p.tasks ?? newTaskState()));

// ---- Tasks + reward crates (v1.158.0) ---------------------------------------------------------
const freeSlots = (stash: (ItemStack | null)[]) => stash.filter((s) => !s).length;

/** Claim a completed task's reward: stash slots first (permanent), then crates. Refused (nothing lost) if they don't fit. */
export function claimTask(prev: Profile, id: string) {
  if (prev.activeRaid) return fail(prev, 'Your gear is in a raid');
  const t = taskById(id);
  if (!t || !claimable(prev.tasks).some((x) => x.id === id)) return fail(prev, 'Nothing to claim');
  const p = clone(prev);
  p.tasks.claimed = [...p.tasks.claimed, id];
  for (const r of t.reward.recipes ?? []) if (!(p.unlocks ??= []).includes(`recipe:${r}`)) p.unlocks.push(`recipe:${r}`); // v1.219.0
  fitProfile(p); // new stash / backpack slots open first
  for (const c of t.reward.crates ?? []) {
    if (!addToStash(p.stash, c, 1)) {
      if (!ECON.noStash) return fail(prev, `Make room in your stash first: the ${ITEMS[c].name} needs a free slot`);
      p.stash.push(newStack(c, 1)); // v1.220.0: the supplies list just grows
    }
  }
  return { ok: true as const, profile: p };
}
/** v1.220.0: no Claim buttons any more — every finished task pays out by itself (recipes, crates → supplies). */
export function autoClaim(prev: Profile): Profile {
  if (prev.activeRaid) return prev;
  let p = prev;
  for (let guard = 0; guard < 50; guard++) {
    const c = claimable(p.tasks ?? newTaskState())[0];
    if (!c) break;
    const r = claimTask(p, c.id);
    if (!r.ok) break;
    p = r.profile;
  }
  return p;
}
/** v1.220.0 SUPPLIES (what used to be the stash): take one thing into your backpack. A reward crate opens straight
 *  into the backpack; refused (kept) when it doesn't fit. */
export function takeSupply(prev: Profile, i: number, rng?: { next(): number }) {
  if (prev.activeRaid) return fail(prev, 'Your gear is in a raid');
  const st = prev.stash[i];
  if (!Number.isInteger(i) || !st) return fail(prev, 'Nothing there');
  const p = clone(prev);
  const free = () => p.loadout.backpack.filter((x) => !x).length;
  if (isCrate(st.def)) {
    const n = crateSize(st.def);
    if (free() < n) return fail(prev, `Make room in your backpack first: this crate holds ${n} item${n > 1 ? 's' : ''}`);
    const c = p.stash[i]!; c.qty -= 1; if (!c.qty) p.stash[i] = null;
    const items = rollCrate(st.def, rng);
    for (const it of items) addStack(p.loadout, it);
    return { ok: true as const, profile: p, items };
  }
  if (isBox(st.def)) { // old storage box: tip its contents out
    const inside = (st.box ?? []).filter(Boolean) as ItemStack[];
    if (free() < inside.length) return fail(prev, `Make room in your backpack first (${inside.length} items inside)`);
    for (const it of inside) addStack(p.loadout, it);
    p.stash[i] = null;
    return { ok: true as const, profile: p, items: inside };
  }
  // a bigger bag than the one you wear goes straight on (your things re-pack into it)
  if (ITEMS[st.def].category === 'backpack' && bagOf(st.def) > bagSize(p.loadout)) {
    const old = p.loadout.equip.backpack;
    p.loadout.equip.backpack = { ...st, qty: 1 };
    p.loadout.backpack = fitSlots(p.loadout.backpack, bagSize(p.loadout));
    if (old && !ITEMS[old.def].fixed) p.stash[i] = old; else p.stash[i] = null;
    return { ok: true as const, profile: p, items: [st] };
  }
  // v1.221.2 (Dainis: "the lobby shows my gear but in the game it isn't there"): weapons + armour from your supplies go
  // straight ON you (an empty matching slot first, else it swaps with what you wear — that goes back to your supplies)
  const slots = (ITEMS[st.def].equip ?? []).filter((x) => x !== 'backpack') as (keyof typeof p.loadout.equip)[];
  if (st.uid && slots.length) {
    const slot = slots.find((x) => !p.loadout.equip[x]) ?? slots[0];
    const old = p.loadout.equip[slot];
    p.loadout.equip[slot] = { ...st, qty: 1 };
    p.stash[i] = old && !ITEMS[old.def].fixed ? old : null;
    return { ok: true as const, profile: p, items: [st] };
  }
  const moved = st.uid ? (free() ? addStack(p.loadout, st) : 0) : addStack(p.loadout, { ...st });
  if (!moved) return fail(prev, 'Your backpack is full');
  if (moved >= st.qty) p.stash[i] = null; else p.stash[i] = { ...st, qty: st.qty - moved };
  return { ok: true as const, profile: p, items: [st] };
}

/** Open one reward crate from a stash slot. Refused (crate kept) if the items would not fit. */
export function openCrate(prev: Profile, i: number, rng?: { next(): number }) {
  if (prev.activeRaid) return fail(prev, 'Your gear is in a raid');
  const st = prev.stash[i];
  if (!Number.isInteger(i) || !st || !isCrate(st.def)) return fail(prev, 'That is not a crate');
  const n = crateSize(st.def), room = freeSlots(prev.stash) + (st.qty === 1 ? 1 : 0);
  if (room < n) return fail(prev, `Make room in your stash first: this crate holds ${n} item${n > 1 ? 's' : ''} (${room} free slot${room === 1 ? '' : 's'})`);
  const p = clone(prev);
  const c = p.stash[i]!;
  c.qty -= 1;
  if (!c.qty) p.stash[i] = null;
  const items = rollCrate(st.def, rng);
  for (const it of items) addInstanceToStash(p.stash, it);
  return { ok: true as const, profile: fitProfile(p), items };
}

/** Total units of every item the player owns (stash + loadout). Used by tests to prove nothing is duplicated. */
export function ownedUnits(p: Profile) {
  const out: Record<string, number> = {};
  const add = (s: ItemStack | null) => { if (s) out[s.def] = (out[s.def] ?? 0) + s.qty; };
  p.stash.forEach(add); boxContents(p.stash).forEach(add); p.loadout.backpack.forEach(add); EQUIP_SLOTS.forEach((s) => add(p.loadout.equip[s]));
  return out;
}
