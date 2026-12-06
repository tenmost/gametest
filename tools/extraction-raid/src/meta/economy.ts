// Out-of-raid rules: profile, stash, loadout, raid settlement and shop.
// Every function is pure: (profile, request) → { ok, profile, ... }. The client applies them locally for now;
// later a server runs the same functions and the client only sends requests (server-authoritative).
import { ECONOMY, SHOP } from '../sim/config';
import { EQUIP_SLOTS, type Inventory, newInventory } from '../sim/inventory';
import { type EquipSlot, ITEMS, type ItemStack, isGeneratable, newStack } from '../sim/items';
import { rollItem } from '../sim/itemGen';
import { RAID_AMMO } from '../sim/lootConfig';
import { addStack } from '../sim/inventory';

export interface Profile {
  version: 3;
  money: number;
  stash: (ItemStack | null)[];
  /** What the player takes into the next raid (equipment, backpack contents, hotbar). */
  loadout: Inventory;
  stats: { raids: number; extracted: number; died: number; mia: number; earned: number; bestRaid: number; spent: number };
  settings: { sensitivity: number; showFps: boolean; graphics?: 'auto' | 'low' | 'medium' | 'high' };
  /** Raid currently in progress. While set, the loadout is "inside the raid" and can't be touched. */
  activeRaid: { id: string; startedAt: number } | null;
  /** When this copy was last saved (ms). Used to pick the newest copy between devices / the cloud. */
  savedAt?: number;
  /** Ids of raids already paid out (prevents double rewards). */
  settled: string[];
}

export type Outcome = 'extracted' | 'dead' | 'mia' | 'abandoned';
export interface RaidReport { raidId: string; outcome: Outcome; inventory: Inventory; time: number; extract: string | null }
export interface Receipt {
  raidId: string; outcome: Outcome; time: number; extract: string | null;
  sold: { def: string; qty: number; total: number }[]; // valuables converted to money
  earnings: number;
  kept: ItemStack[]; // equipment + supplies kept (moved to stash or still equipped)
  lost: ItemStack[]; // everything lost on a failed raid
  overflow: ItemStack[]; // kept items that did not fit in the stash (left in the backpack)
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const fail = (p: Profile, error: string) => ({ ok: false as const, profile: p, error });

export function newProfile(): Profile {
  const loadout = newInventory();
  loadout.equip.melee = rollItem('axe', 'common'); // starter axe with its own Common stats
  loadout.equip.backpack = { def: 'backpack_basic', qty: 1 };
  const p: Profile = {
    version: 3, money: ECONOMY.startingMoney, stash: Array(ECONOMY.stashSize).fill(null), loadout,
    stats: { raids: 0, extracted: 0, died: 0, mia: 0, earned: 0, bestRaid: 0, spent: 0 },
    settings: { sensitivity: 1, showFps: true, graphics: 'auto' }, activeRaid: null, settled: [],
  };
  for (const [def, qty] of ECONOMY.starterStash) addToStash(p.stash, def, qty);
  return p;
}

// ---- Stash helpers -------------------------------------------------------------------------
export function stashRoom(stash: (ItemStack | null)[], def: string) {
  const d = ITEMS[def];
  return stash.reduce((a, s) => a + (!s ? d.maxStack : s.def === def ? d.maxStack - s.qty : 0), 0);
}
/** Adds as much as fits; returns the amount added. */
/** Put an exact item instance (uid / stats / durability unchanged) into the first free stash slot. */
export function addInstanceToStash(stash: (ItemStack | null)[], st: ItemStack): number {
  const i = stash.findIndex((s) => !s);
  if (i < 0) return 0;
  stash[i] = st;
  return 1;
}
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
  const ammo = new Set<string>();
  for (const s of ['primary', 'secondary'] as EquipSlot[]) { const w = kit.equip[s]; const a = w && ITEMS[w.def].ammo; if (a) ammo.add(a); }
  for (const a of ammo) addStack(kit, { def: a, qty: (RAID_AMMO as Record<string, number>)[a] ?? 20 });
  return { ok: true as const, profile: p, kit, freeMelee };
}

/**
 * Pay out a finished raid exactly once.
 * Extracted: valuables are sold, equipment stays equipped, backpack supplies move to the stash.
 * Failed (dead / MIA / abandoned): the whole loadout is lost; the stash is untouched.
 */
export function settleRaid(prev: Profile, r: RaidReport) {
  if (prev.settled.includes(r.raidId)) return fail(prev, 'Raid already settled');
  if (!prev.activeRaid || prev.activeRaid.id !== r.raidId) return fail(prev, 'Unknown raid');
  const p = clone(prev);
  const receipt: Receipt = { raidId: r.raidId, outcome: r.outcome, time: r.time, extract: r.extract, sold: [], earnings: 0, kept: [], lost: [], overflow: [] };
  if (r.outcome === 'extracted') {
    const inv = clone(r.inventory);
    // 1. Sell valuables (only when money rewards are enabled) and drop raid-only items (ammo, keys…).
    // Only current equipment is kept; legacy items (old saves) are never handed out as raid rewards.
    const keep = (st: ItemStack | null) => !st || !!ITEMS[st.def].fixed || (!ITEMS[st.def].legacy && ECONOMY.persistentCategories.includes(ITEMS[st.def].category));
    const sell = (st: ItemStack | null) => {
      if (st && ITEMS[st.def].sellOnExtract && !ECONOMY.moneyRewards) return null;
      if (!st || !ITEMS[st.def].sellOnExtract) return keep(st) ? st : null;
      const line = receipt.sold.find((x) => x.def === st.def);
      const total = ITEMS[st.def].value * st.qty;
      if (line) { line.qty += st.qty; line.total += total; } else receipt.sold.push({ def: st.def, qty: st.qty, total });
      receipt.earnings += total;
      return null;
    };
    inv.backpack = inv.backpack.map(sell);
    for (const s of EQUIP_SLOTS) inv.equip[s] = sell(inv.equip[s]);
    // 2. Equipment stays equipped; backpack contents go to the stash (what doesn't fit stays in the backpack).
    for (const s of EQUIP_SLOTS) { const st = inv.equip[s]; if (st && !ITEMS[st.def].fixed) receipt.kept.push({ ...st }); }
    inv.backpack = inv.backpack.map((st) => {
      if (!st) return null;
      const moved = st.uid ? addInstanceToStash(p.stash, st) : addToStash(p.stash, st.def, st.qty, st.dur);
      if (moved) receipt.kept.push(st.uid ? st : { def: st.def, qty: moved, ...(st.dur !== undefined ? { dur: st.dur } : {}) });
      if (moved === st.qty) return null;
      if (st.uid) { receipt.overflow.push(st); return st; } // a unique item stays whole in the backpack
      receipt.overflow.push({ def: st.def, qty: st.qty - moved });
      return { def: st.def, qty: st.qty - moved };
    });
    p.loadout = inv;
    p.money += receipt.earnings;
    p.stats.extracted++;
    p.stats.earned += receipt.earnings;
    p.stats.bestRaid = Math.max(p.stats.bestRaid, receipt.earnings);
  } else {
    const lost = r.outcome === 'abandoned' ? prev.loadout : r.inventory; // abandoned: the loadout that went in
    for (const s of EQUIP_SLOTS) { const st = lost.equip[s]; if (st && !ITEMS[st.def].fixed) receipt.lost.push({ ...st }); }
    for (const st of lost.backpack) if (st) receipt.lost.push({ ...st });
    const quick = p.loadout.quick;
    p.loadout = newInventory();
    p.loadout.equip.backpack = { def: 'backpack_basic', qty: 1 };
    p.loadout.quick = quick; // hotbar assignments are preferences, not items
    if (r.outcome === 'dead') p.stats.died++; else p.stats.mia++;
  }
  p.stats.raids++;
  p.activeRaid = null;
  p.settled = [...p.settled, r.raidId].slice(-100);
  return { ok: true as const, profile: p, receipt };
}

// ---- Shop ----------------------------------------------------------------------------------
export function purchase(prev: Profile, offerId: string) {
  const offer = SHOP.find((o) => o.id === offerId);
  if (!offer) return fail(prev, 'Unknown item');
  if (!isGeneratable(offer.item)) return fail(prev, 'Item no longer sold');
  if (prev.activeRaid) return fail(prev, 'Not during a raid');
  if (prev.money < offer.price) return fail(prev, 'Not enough money');
  if (stashRoom(prev.stash, offer.item) < offer.qty) return fail(prev, 'Stash is full');
  const p = clone(prev);
  p.money -= offer.price;
  p.stats.spent += offer.price;
  if (ITEMS[offer.item].equipment) addInstanceToStash(p.stash, rollItem(offer.item, 'common'));
  else addToStash(p.stash, offer.item, offer.qty);
  return { ok: true as const, profile: p };
}

// ---- Stash / loadout management ------------------------------------------------------------
export type LobbyRef = { kind: 'st'; i: number } | { kind: 'bp'; i: number } | { kind: 'eq'; slot: EquipSlot };
export type LobbyAction =
  | { type: 'move'; from: LobbyRef; to: LobbyRef }
  | { type: 'equip'; from: LobbyRef }
  | { type: 'unequip'; from: LobbyRef }
  | { type: 'store'; from: LobbyRef } // backpack → stash
  | { type: 'pack'; from: LobbyRef } // stash → backpack
  | { type: 'assignQuick'; index: number; def: string | null };

const valid = (p: Profile, r: LobbyRef) =>
  r.kind === 'st' ? Number.isInteger(r.i) && r.i >= 0 && r.i < p.stash.length
    : r.kind === 'bp' ? Number.isInteger(r.i) && r.i >= 0 && r.i < p.loadout.backpack.length
      : EQUIP_SLOTS.includes(r.slot);
export const lget = (p: Profile, r: LobbyRef) => (r.kind === 'st' ? p.stash[r.i] : r.kind === 'bp' ? p.loadout.backpack[r.i] : p.loadout.equip[r.slot]);
const lset = (p: Profile, r: LobbyRef, s: ItemStack | null) => { if (r.kind === 'st') p.stash[r.i] = s; else if (r.kind === 'bp') p.loadout.backpack[r.i] = s; else p.loadout.equip[r.slot] = s; };
const accepts = (r: LobbyRef, def: string) => r.kind !== 'eq' || !!ITEMS[def].equip?.includes(r.slot);
export const refKeyL = (r: LobbyRef) => (r.kind === 'eq' ? `eq:${r.slot}` : `${r.kind}:${r.i}`);

function moveL(p: Profile, from: LobbyRef, to: LobbyRef): boolean {
  if (!valid(p, from) || !valid(p, to) || refKeyL(from) === refKeyL(to)) return false;
  const a = lget(p, from), b = lget(p, to);
  if (!a || !accepts(to, a.def) || ITEMS[a.def].fixed || (b && ITEMS[b.def].fixed)) return false;
  if (b && b.def === a.def && ITEMS[a.def].maxStack > 1) {
    const k = Math.min(a.qty, ITEMS[a.def].maxStack - b.qty);
    if (k <= 0) return false;
    b.qty += k; a.qty -= k;
    if (!a.qty) lset(p, from, null);
    return true;
  }
  if (b && !accepts(from, b.def)) return false;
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
  return { ok: true as const, profile: p };
}

/** Total units of every item the player owns (stash + loadout). Used by tests to prove nothing is duplicated. */
export function ownedUnits(p: Profile) {
  const out: Record<string, number> = {};
  const add = (s: ItemStack | null) => { if (s) out[s.def] = (out[s.def] ?? 0) + s.qty; };
  p.stash.forEach(add); p.loadout.backpack.forEach(add); EQUIP_SLOTS.forEach((s) => add(p.loadout.equip[s]));
  return out;
}
