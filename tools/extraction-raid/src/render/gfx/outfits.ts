// CHARACTER LOOKS: the body, the five outfits (player, scavenger, bandit, elite guard, boss) and the
// armour + helmet designs. Armour is drawn from the REAL equipped item: material (wood / leather / steel) +
// rarity tier (common → legendary adds straps, plates, trims, crests and glowing details).
import { Geo, type V3, mix, shade } from './geo';
import { T } from './atlas';
import type { BoneName } from './rig';
import { BONE, restLayout } from './rig';
import { heroBody, playerStyle, scavengerStyle, banditStyle, eliteStyle } from './toonBody';

export type ClassKey = 'player' | 'scavenger' | 'bandit' | 'elite' | 'boss' | 'brute';
export interface GearLook { material: 'wood' | 'leather' | 'steel'; tier: number; /** 'foreman' = The Foreman's exclusive look */ variant?: 'foreman' | 'drain' | 'frost' } // tier 0 common … 4 legendary
export interface Look {
  cls: ClassKey; seed: number;
  helmet: GearLook | null; armor: GearLook | null;
}
type At = (b: BoneName, o?: V3) => V3;

export const RARITY_ACCENT = ['#9aa0a6', '#4caf50', '#3d8bfd', '#a259ff', '#ffb020'];
const TIER_OF: Record<string, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };
export const tierOf = (r?: string) => TIER_OF[r ?? 'common'] ?? 0;

/** Body shape per class (width of shoulders/hips, bulk of limbs, height). */
export function buildOf(cls: ClassKey) {
  if (cls === 'boss' || cls === 'brute') return { width: 1.22, bulk: 1.25, height: 1 };
  if (cls === 'elite') return { width: 1.08, bulk: 1.08, height: 1 };
  if (cls === 'scavenger') return { width: 0.94, bulk: 0.92, height: 0.98 };
  return { width: 1, bulk: 1, height: 1 };
}

interface Palette {
  skin: string; hair: string; hairStyle: 'short' | 'buzz' | 'long' | 'bald' | 'mohawk' | 'tied';
  beard: 'none' | 'stubble' | 'full'; brow: string;
  shirt: string; shirtT: number; sleeves: 'long' | 'short';
  pants: string; pantsT: number; boots: string; gloves: string | null; belt: string;
}
const SKINS = ['#e8b796', '#d39b74', '#b97c56', '#8d5a3b', '#f1c9a8'];
const pick = <T>(a: T[], s: number) => a[Math.abs(Math.floor(s)) % a.length];

function palette(cls: ClassKey, seed: number): Palette {
  const skin = pick(SKINS, seed);
  switch (cls) {
    case 'scavenger': return {
      skin, hair: pick(['#3b2a1f', '#6b4a2b', '#2a2622', '#7a6a50'], seed >> 2), hairStyle: pick(['short', 'long', 'buzz', 'tied'] as const, seed >> 3), beard: pick(['stubble', 'full', 'none'] as const, seed >> 4), brow: '#2a2018',
      shirt: pick(['#8b7d63', '#7a6a52', '#6f7458', '#8a6f5a'], seed >> 1), shirtT: T.PATCH, sleeves: 'short',
      pants: pick(['#5b5446', '#4f4a40', '#625544'], seed >> 2), pantsT: T.PATCH, boots: '#4a3a2c', gloves: null, belt: '#a08a5c',
    };
    case 'bandit': return {
      skin, hair: pick(['#1e1a17', '#3a2a20', '#4a2c1c'], seed), hairStyle: pick(['short', 'mohawk', 'tied'] as const, seed >> 2), beard: pick(['none', 'stubble'] as const, seed >> 3), brow: '#1a1410',
      shirt: '#3b2e28', shirtT: T.LEATHER, sleeves: 'long', pants: '#2d2a2a', pantsT: T.CLOTH, boots: '#2a1f1a', gloves: '#2a201a', belt: '#1f1a16',
    };
    case 'elite': return {
      skin, hair: '#2a2622', hairStyle: 'buzz', beard: 'none', brow: '#221c16',
      shirt: '#2e3b55', shirtT: T.CLOTH, sleeves: 'long', pants: '#283246', pantsT: T.CLOTH, boots: '#22252c', gloves: '#1f232b', belt: '#3a3026',
    };
    case 'boss': case 'brute': return {
      skin: pick(['#c9906a', '#b97c56', '#d39b74'], seed), hair: '#1c1714', hairStyle: 'bald', beard: 'full', brow: '#18120e',
      shirt: '#4a2b24', shirtT: T.LEATHER, sleeves: 'short', pants: '#2c2420', pantsT: T.LEATHER, boots: '#231a15', gloves: '#2b1e17', belt: '#2b1e17',
    };
    default: return { // player: practical survivor kit
      skin, hair: '#5a3c26', hairStyle: 'short', beard: 'stubble', brow: '#3a2818',
      shirt: '#5d6b45', shirtT: T.CLOTH, sleeves: 'long', pants: '#7d6e55', pantsT: T.CLOTH, boots: '#4a3a2a', gloves: '#2e2b27', belt: '#3a2e22',
    };
  }
}

// ---------------------------------------------------------------- the body
/** Hair under a helmet (v1.192.3, Dainis: hair showed through the steel helmet). The box-shaped hair cap is wider at its
 *  corners than the round steel helmet, so: steel = no hair (the helmet hides the whole head), leather / wood = only a
 *  nape strip below the helmet, the named boss helmets keep the short buzz they were made for. */
function hairUnder(st: { hairStyle: string }, helmet: GearLook | null) {
  if (!helmet || st.hairStyle === 'bald') return;
  if (helmet.variant === 'foreman' || helmet.variant === 'drain' || helmet.variant === 'frost') st.hairStyle = 'buzz';
  else st.hairStyle = helmet.material === 'steel' ? 'bald' : 'nape';
}
export function paintCharacter(g: Geo, at: At, look: Look) {
  const P = palette(look.cls, look.seed), bulk = buildOf(look.cls).bulk, wide = buildOf(look.cls).width;
  if (look.cls === 'player') { // cartoon survivor body (toonBody.ts)
    const st = playerStyle(look.seed);
    if (look.armor) { st.vest = null; st.crossStrap = false; } // armour is worn instead of the vest
    hairUnder(st, look.helmet);
    heroBody(g, at, st, bulk, wide);
    if (look.armor) paintArmor(g, at, look.armor, look.cls);
    if (look.helmet) paintHelmet(g, at, look.helmet, look.cls);
    return;
  }
  if ((['scavenger', 'bandit', 'elite'] as ClassKey[]).includes(look.cls)) { // v1.154.0: cartoon body for the enemies too
    const st = look.cls === 'scavenger' ? scavengerStyle(look.seed) : look.cls === 'bandit' ? banditStyle(look.seed) : eliteStyle(look.seed);
    if (look.armor) { st.vest = null; st.crossStrap = false; }
    hairUnder(st, look.helmet);
    heroBody(g, at, st, bulk, wide);
    if (look.cls === 'bandit') { // red bandana over the lower face + knot at the back
      const h = { bone: BONE.head };
      g.box(0.235, 0.1, 0.09, { p: at('head', [0, 0.035, 0.1]) }, { c: '#c8302c', t: T.CLOTH, ...h }, { bev: 0.035, bot: [0.85, 1.15] });
      g.box(0.07, 0.08, 0.03, { p: at('head', [0, -0.025, 0.135]), r: [0.2, 0, 0] }, { c: '#a8282a', t: T.CLOTH, ...h }, { bev: 0.012, bot: [0.3, 1] });
    }
    if (look.armor) paintArmor(g, at, look.armor, look.cls);
    if (look.helmet) paintHelmet(g, at, look.helmet, look.cls);
    else if (look.cls === 'scavenger') headwear(g, at, look, P);
    return;
  }
  const b = (n: BoneName) => BONE[n];
  const big = look.cls === 'boss' || look.cls === 'brute';

  // ---- head
  const H = at('head');
  const hp = (o: V3): V3 => [H[0] + o[0], H[1] + o[1], H[2] + o[2]];
  const head = { bone: b('head') };
  g.box(0.24, 0.27, 0.25, { p: hp([0, 0.11, 0.01]) }, { c: P.skin, t: T.SKIN, ...head }, { bev: 0.07, bot: [0.86, 0.9] });
  // jaw / chin
  g.box(0.18, 0.06, 0.16, { p: hp([0, -0.02, 0.04]) }, { c: shade(P.skin, 0.96), t: T.SKIN, ...head }, { bev: 0.03 });
  // ears
  for (const s of [-1, 1]) g.box(0.035, 0.07, 0.05, { p: hp([s * 0.125, 0.1, 0]) }, { c: shade(P.skin, 0.93), t: T.SKIN, ...head }, { bev: 0.012 });
  // eyes, brows, nose, mouth
  const angry = look.cls === 'bandit' || big;
  for (const s of [-1, 1]) {
    g.box(0.052, 0.036, 0.012, { p: hp([s * 0.055, 0.125, 0.131]) }, { c: '#f4f1ea', ...head }, { bev: 0.006 });
    g.box(0.024, 0.032, 0.012, { p: hp([s * 0.05, 0.123, 0.137]) }, { c: '#2a2018', ...head }, { bev: 0.004 });
    g.box(0.06, 0.016, 0.02, { p: hp([s * 0.056, 0.158, 0.133]), r: [0, 0, s * (angry ? -0.32 : 0.08)] }, { c: P.brow, ...head }, { bev: 0.005 });
  }
  g.box(0.036, 0.055, 0.04, { p: hp([0, 0.085, 0.14]) }, { c: shade(P.skin, 0.95), t: T.SKIN, ...head }, { bev: 0.012, bot: [1.2, 1] });
  g.box(0.075, 0.014, 0.012, { p: hp([0, 0.035, 0.131]) }, { c: '#6b3a30', ...head }, { bev: 0.004 });
  // facial hair
  if (P.beard === 'full') g.box(0.21, 0.11, 0.07, { p: hp([0, 0.0, 0.1]) }, { c: P.hair, t: T.FUR, ...head }, { bev: 0.03, bot: [0.75, 0.8] });
  else if (P.beard === 'stubble') g.box(0.19, 0.06, 0.02, { p: hp([0, 0.005, 0.13]) }, { c: mix(P.skin, P.hair, 0.45), t: T.FUR, ...head }, { bev: 0.01 });
  // hair
  const hairT = { c: P.hair, t: T.FUR, ...head };
  if (P.hairStyle !== 'bald' && !look.helmet) { // no hair under a helmet (it poked through the steel one)
    const thick = P.hairStyle === 'buzz' ? 0.035 : 0.07;
    g.box(0.265, thick, 0.27, { p: hp([0, 0.245 + thick / 2 - 0.02, 0]) }, hairT, { bev: thick * 0.45 });
    g.box(0.265, 0.17, 0.06, { p: hp([0, 0.15, -0.115]) }, hairT, { bev: 0.02 });
    for (const s of [-1, 1]) g.box(0.04, 0.09, 0.2, { p: hp([s * 0.125, 0.19, -0.02]) }, hairT, { bev: 0.015 });
    if (P.hairStyle === 'mohawk') g.box(0.06, 0.12, 0.28, { p: hp([0, 0.3, -0.01]) }, hairT, { bev: 0.02, top: [0.6, 0.9] });
    if (P.hairStyle === 'long') g.box(0.24, 0.22, 0.07, { p: hp([0, 0.02, -0.12]) }, hairT, { bev: 0.025, bot: [0.8, 1] });
    if (P.hairStyle === 'tied') g.ball(0.05, 0.05, 0.06, { p: hp([0, 0.17, -0.16]) }, hairT, { seg: 6 });
  }
  // neck
  g.cyl(0.06 * bulk, 0.058 * bulk, 0.13, { p: at('neck', [0, 0.02, 0]) }, { c: shade(P.skin, 0.94), t: T.SKIN, bone: b('neck') }, { sides: 8, smooth: true });

  // ---- torso
  const shirt = { c: P.shirt, t: P.shirtT };
  g.box(0.44 * wide, 0.37, 0.25 * bulk, { p: at('chest', [0, 0.06, 0]) }, { ...shirt, bone: b('chest') }, { bev: 0.06, bot: [0.86, 0.9], top: [1.04, 1] });
  g.box(0.37 * wide, 0.2, 0.22 * bulk, { p: at('spine', [0, 0.05, 0]) }, { ...shirt, bone: b('spine') }, { bev: 0.05 });
  g.box(0.38 * wide, 0.2, 0.23 * bulk, { p: at('hips', [0, -0.03, 0]) }, { c: P.pants, t: P.pantsT, bone: b('hips') }, { bev: 0.05, bot: [0.95, 0.95] });
  g.box(0.395 * wide, 0.06, 0.245 * bulk, { p: at('hips', [0, 0.07, 0]) }, { c: P.belt, t: look.cls === 'scavenger' ? T.ROPE : T.LEATHER, bone: b('hips') }, { bev: 0.015 });
  if (look.cls !== 'scavenger') g.box(0.06, 0.05, 0.02, { p: at('hips', [0, 0.07, 0.125 * bulk]) }, { c: big ? '#d4a63a' : '#b8b2a4', t: T.METAL, bone: b('hips') }, { bev: 0.01 });
  // shirt collar
  g.box(0.2, 0.05, 0.16, { p: at('chest', [0, 0.25, 0]) }, { c: shade(P.shirt, 0.88), t: P.shirtT, bone: b('chest') }, { bev: 0.02 });

  // ---- arms
  for (const s of [-1, 1] as const) {
    const ua = (s < 0 ? 'uaL' : 'uaR') as BoneName, fa = (s < 0 ? 'faL' : 'faR') as BoneName, hand = (s < 0 ? 'handL' : 'handR') as BoneName;
    const sleeve = { c: P.shirt, t: P.shirtT };
    g.ball(0.088 * bulk, 0.085 * bulk, 0.088 * bulk, { p: at(ua) }, { ...sleeve, bone: b(ua) }, { seg: 8 });
    g.box(0.125 * bulk, 0.27, 0.125 * bulk, { p: at(ua, [0, -0.13, 0]) }, P.sleeves === 'long' || true ? { ...sleeve, bone: b(ua) } : { c: P.skin, t: T.SKIN, bone: b(ua) }, { bev: 0.035, bot: [0.86, 0.86] });
    g.ball(0.06 * bulk, 0.06 * bulk, 0.06 * bulk, { p: at(fa) }, P.sleeves === 'long' ? { ...sleeve, bone: b(fa) } : { c: P.skin, t: T.SKIN, bone: b(fa) }, { seg: 6 });
    const fore = P.sleeves === 'long' ? { ...sleeve, bone: b(fa) } : { c: P.skin, t: T.SKIN, bone: b(fa) };
    g.box(0.11 * bulk, 0.25, 0.11 * bulk, { p: at(fa, [0, -0.12, 0]) }, fore, { bev: 0.03, bot: [0.85, 0.85] });
    if (P.sleeves === 'short') g.box(0.135 * bulk, 0.07, 0.135 * bulk, { p: at(ua, [0, -0.25, 0]) }, { ...sleeve, bone: b(ua) }, { bev: 0.02 }); // rolled sleeve end
    const handC = P.gloves ? { c: P.gloves, t: T.LEATHER } : { c: P.skin, t: T.SKIN };
    g.box(0.1 * bulk, 0.095, 0.058 * bulk, { p: at(hand, [0, -0.045, 0]) }, { ...handC, bone: b(hand) }, { bev: 0.018 });
    g.box(0.095 * bulk, 0.05, 0.052 * bulk, { p: at(hand, [0, -0.105, 0.008]) }, { ...handC, bone: b(hand) }, { bev: 0.015 });
    g.box(0.034, 0.06, 0.036, { p: at(hand, [s * -0.042, -0.045, 0.04]), r: [0.3, 0, 0] }, { ...handC, bone: b(hand) }, { bev: 0.01 });
    if (P.gloves) g.box(0.115 * bulk, 0.04, 0.115 * bulk, { p: at(fa, [0, -0.235, 0]) }, { c: shade(P.gloves, 0.8), t: T.LEATHER, bone: b(fa) }, { bev: 0.012 }); // glove cuff
  }

  // ---- legs
  for (const s of [-1, 1] as const) {
    const th = (s < 0 ? 'thL' : 'thR') as BoneName, sh = (s < 0 ? 'shinL' : 'shinR') as BoneName, ft = (s < 0 ? 'footL' : 'footR') as BoneName;
    const pants = { c: P.pants, t: P.pantsT };
    g.box(0.175 * bulk, 0.43, 0.18 * bulk, { p: at(th, [0, -0.2, 0]) }, { ...pants, bone: b(th) }, { bev: 0.045, bot: [0.82, 0.85] });
    g.ball(0.075 * bulk, 0.075 * bulk, 0.078 * bulk, { p: at(sh) }, { ...pants, bone: b(sh) }, { seg: 6 });
    g.box(0.14 * bulk, 0.4, 0.145 * bulk, { p: at(sh, [0, -0.19, 0]) }, { ...pants, bone: b(sh) }, { bev: 0.035, bot: [0.86, 0.86] });
    g.box(0.158 * bulk, 0.21, 0.165 * bulk, { p: at(sh, [0, -0.31, 0]) }, { c: P.boots, t: T.LEATHER, bone: b(sh) }, { bev: 0.03 });
    g.box(0.15 * bulk, 0.1, 0.27 * bulk, { p: at(ft, [0, 0.0, 0.05]) }, { c: P.boots, t: T.LEATHER, bone: b(ft) }, { bev: 0.035, top: [0.92, 0.85] });
    g.box(0.158 * bulk, 0.028, 0.282 * bulk, { p: at(ft, [0, -0.037, 0.05]) }, { c: shade(P.boots, 0.55), t: T.RUST, bone: b(ft) }, { bev: 0.008 });

  }

  classExtras(g, at, look, P);
  if (look.armor) paintArmor(g, at, look.armor, look.cls);
  if (look.helmet) paintHelmet(g, at, look.helmet, look.cls);
  else headwear(g, at, look, P);
}

// ---------------------------------------------------------------- class details
function classExtras(g: Geo, at: At, look: Look, P: Palette) {
  const bn = (n: BoneName) => BONE[n];
  const bulk = buildOf(look.cls).bulk, wide = buildOf(look.cls).width;
  switch (look.cls) {
    case 'player': {
      // tactical belt pouches + small backpack + chest strap
      for (const x of [-0.12, 0.12]) g.box(0.07, 0.08, 0.05, { p: at('hips', [x, 0.04, 0.13]) }, { c: '#4a4638', t: T.CLOTH, bone: bn('hips') }, { bev: 0.015 });
      if (!look.armor) {
        g.box(0.28, 0.32, 0.13, { p: at('chest', [0, 0.03, -0.18]) }, { c: '#6b5a3a', t: T.LEATHER, bone: bn('chest') }, { bev: 0.04 });
        g.box(0.22, 0.1, 0.05, { p: at('chest', [0, -0.08, -0.26]) }, { c: '#5a4a30', t: T.LEATHER, bone: bn('chest') }, { bev: 0.02 });
        for (const x of [-0.11, 0.11]) g.box(0.04, 0.38, 0.02, { p: at('chest', [x, 0.06, 0.125]) }, { c: '#3a3226', t: T.LEATHER, bone: bn('chest') }, { bev: 0.008 });
      }
      break;
    }
    case 'scavenger': {
      // forearm bandage wraps, rope across chest, patched sack bag
      for (const fa of ['faL', 'faR'] as BoneName[]) g.box(0.105 * bulk, 0.12, 0.105 * bulk, { p: at(fa, [0, -0.15, 0]) }, { c: '#cdbb99', t: T.WRAP, bone: bn(fa) }, { bev: 0.025 });
      if (!look.armor) {
        g.box(0.05, 0.5, 0.03, { p: at('chest', [0.02, 0.0, 0.12]), r: [0, 0, 0.75] }, { c: '#a08a5c', t: T.ROPE, bone: bn('chest') }, { bev: 0.012 });
        g.box(0.2, 0.22, 0.1, { p: at('hips', [-0.2 * wide, -0.02, -0.04]) }, { c: '#9a8560', t: T.PATCH, bone: bn('hips') }, { bev: 0.04 });
      }
      break;
    }
    case 'bandit': {
      // red bandana over the lower face + knot, bracers, knife on the belt, spiked shoulder pad
      g.box(0.25, 0.12, 0.08, { p: at('head', [0, 0.03, 0.105]) }, { c: '#b3282d', t: T.CLOTH, bone: bn('head') }, { bev: 0.03, bot: [0.85, 1.2] });
      g.box(0.08, 0.09, 0.03, { p: at('head', [0, -0.03, 0.135]), r: [0.2, 0, 0] }, { c: '#9a2226', t: T.CLOTH, bone: bn('head') }, { bev: 0.012, bot: [0.3, 1] });
      g.box(0.05, 0.06, 0.05, { p: at('head', [0, 0.06, -0.14]) }, { c: '#9a2226', t: T.CLOTH, bone: bn('head') }, { bev: 0.015 });
      for (const fa of ['faL', 'faR'] as BoneName[]) {
        g.box(0.115 * bulk, 0.13, 0.115 * bulk, { p: at(fa, [0, -0.14, 0]) }, { c: '#5a3e2e', t: T.LEATHER, bone: bn(fa) }, { bev: 0.025 });
        for (const y of [-0.1, -0.17]) g.cyl(0.012, 0, 0.04, { p: at(fa, [0, y, 0.065]), r: [Math.PI / 2, 0, 0] }, { c: '#b8b2a4', t: T.METAL, bone: bn(fa) }, { sides: 5 });
      }
      g.box(0.03, 0.2, 0.05, { p: at('hips', [0.19, -0.04, 0.05]), r: [0, 0, 0.15] }, { c: '#3a2a20', t: T.LEATHER, bone: bn('hips') }, { bev: 0.01 });
      if (!look.armor) {
        g.box(0.2, 0.08, 0.2, { p: at('uaL', [-0.02, 0.06, 0]), r: [0, 0, 0.35] }, { c: '#4a3428', t: T.LEATHER, bone: bn('uaL') }, { bev: 0.03 });
        for (const z of [-0.05, 0.05]) g.cyl(0.025, 0, 0.09, { p: at('uaL', [-0.06, 0.13, z]), r: [0, 0, 0.35] }, { c: '#c8c2b4', t: T.METAL, bone: bn('uaL') }, { sides: 6 });
        g.box(0.06, 0.55, 0.03, { p: at('chest', [-0.02, 0.0, 0.125]), r: [0, 0, -0.7] }, { c: '#22190f', t: T.LEATHER, bone: bn('chest') }, { bev: 0.01 });
      }
      break;
    }
    case 'elite': {
      // webbing, pouches, gold armband, armoured boot caps
      g.box(0.08, 0.04, 0.12, { p: at('uaL', [0, -0.07, 0]) }, { c: '#c9a227', t: T.CLOTH, bone: bn('uaL') }, { bev: 0.01, top: [1.25, 1.1] });
      for (const ft of ['footL', 'footR'] as BoneName[]) g.box(0.14 * bulk, 0.06, 0.12, { p: at(ft, [0, 0.02, 0.13]) }, { c: '#7c838b', t: T.RUST, bone: bn(ft) }, { bev: 0.02 });
      for (const sh of ['shinL', 'shinR'] as BoneName[]) g.box(0.13, 0.18, 0.05, { p: at(sh, [0, -0.12, 0.07]) }, { c: '#6c737b', t: T.RIVET, bone: bn(sh) }, { bev: 0.02 });
      for (const x of [-0.1, 0, 0.1]) g.box(0.07, 0.08, 0.05, { p: at('hips', [x * wide, 0.03, 0.135]) }, { c: '#3d4a3a', t: T.CLOTH, bone: bn('hips') }, { bev: 0.015 });
      break;
    }
    case 'boss': case 'brute': {
      // fur mantle, red sash, skull emblem, iron knuckles (The Foreman's own armour replaces the mantle + sash)
      if (look.armor?.variant === 'foreman' || look.armor?.variant === 'drain' || look.armor?.variant === 'frost') { for (const h of ['handL', 'handR'] as BoneName[]) g.box(0.1 * bulk, 0.035, 0.06 * bulk, { p: at(h, [0, -0.085, 0.01]) }, { c: look.armor.variant === 'drain' ? '#4a524c' : look.armor.variant === 'frost' ? '#6f7d92' : '#575c63', t: T.METAL, bone: bn(h) }, { bev: 0.01 }); break; }
      g.box(0.6 * wide, 0.17, 0.4 * bulk, { p: at('chest', [0, 0.2, -0.01]) }, { c: '#4a3a2a', t: T.FUR, bone: bn('chest') }, { bev: 0.075, top: [0.8, 0.85] });
      for (const s of [-1, 1]) g.ball(0.13, 0.11, 0.17, { p: at('chest', [s * 0.27 * wide, 0.17, -0.01]) }, { c: '#4a3a2a', t: T.FUR, bone: bn('chest') }, { seg: 8 });
      g.box(0.4 * wide, 0.08, 0.25 * bulk, { p: at('spine', [0, -0.02, 0.01]), r: [0, 0, 0.12] }, { c: '#8e2420', t: T.CLOTH, bone: bn('spine') }, { bev: 0.025 });
      g.box(0.1, 0.22, 0.04, { p: at('hips', [0.12, -0.12, 0.12]), r: [0, 0, 0.12] }, { c: '#8e2420', t: T.CLOTH, bone: bn('hips') }, { bev: 0.015, bot: [0.7, 1] });
      for (const h of ['handL', 'handR'] as BoneName[]) g.box(0.1 * bulk, 0.035, 0.06 * bulk, { p: at(h, [0, -0.085, 0.01]) }, { c: '#6f757c', t: T.RUST, bone: bn(h) }, { bev: 0.01 });
      break;
    }
  }
}

/** What a character wears on the head when it has no helmet item. */
function headwear(g: Geo, at: At, look: Look, P: Palette) {
  const h = { bone: BONE.head };
  if (look.cls === 'scavenger') {
    const kind = Math.abs(look.seed >> 5) % 3;
    if (kind === 0) { // knitted beanie
      g.box(0.27, 0.12, 0.275, { p: at('head', [0, 0.25, -0.005]) }, { c: '#6b4f3a', t: T.CLOTH, ...h }, { bev: 0.045, top: [0.85, 0.85] });
      g.box(0.275, 0.04, 0.28, { p: at('head', [0, 0.2, -0.005]) }, { c: '#5a4230', t: T.CLOTH, ...h }, { bev: 0.015 });
    } else if (kind === 1) { // head rag
      g.box(0.27, 0.08, 0.275, { p: at('head', [0, 0.23, -0.005]) }, { c: '#8a7a5a', t: T.PATCH, ...h }, { bev: 0.03 });
      g.box(0.04, 0.12, 0.03, { p: at('head', [0.05, 0.13, -0.15]), r: [0.3, 0, 0.3] }, { c: '#8a7a5a', t: T.PATCH, ...h }, { bev: 0.01 });
    }
  } else if (look.cls === 'bandit') {
    g.box(0.27, 0.045, 0.275, { p: at('head', [0, 0.2, -0.005]) }, { c: '#7c1e22', t: T.CLOTH, ...h }, { bev: 0.015 });
  } else if (look.cls === 'player') {
    g.box(0.27, 0.035, 0.275, { p: at('head', [0, 0.215, -0.005]) }, { c: '#3a3a30', t: T.CLOTH, ...h }, { bev: 0.012 }); // headband
  }
  void P;
}

// ---------------------------------------------------------------- HELMETS (material × tier)
export function paintHelmet(g: Geo, at: At, gear: GearLook, cls: ClassKey) {
  const h = { bone: BONE.head }, t = gear.tier, acc = RARITY_ACCENT[t];
  const c = (o: V3): V3 => at('head', [o[0], o[1] + 0.11, o[2]]); // helmet centre ≈ head centre
  const gold = '#d4a63a', trim = t >= 4 ? gold : t >= 2 ? '#c7ccd2' : '#7a6a58';
  if (gear.variant === 'foreman') { // The Foreman's helmet (v1.164.0): rounded dark dome, yellow stripe, brim, bolts
    const dk = t >= 3 ? '#62676f' : '#575c63';
    g.ball(0.178, 0.22, 0.19, { p: c([0, 0.045, -0.01]) }, { c: dk, t: T.METAL, ...h }, { seg: 12, half: true, smooth: true });
    g.ball(0.045, 0.232, 0.197, { p: c([0, 0.045, -0.01]) }, { c: '#f2b21c', t: T.PLAIN, ...h }, { seg: 12, half: true, smooth: true }); // stripe
    g.cyl(0.215, 0.205, 0.04, { p: c([0, 0.04, -0.005]) }, { c: '#6c7178', t: T.METAL, ...h }, { sides: 14 }); // brim
    g.box(0.3, 0.09, 0.05, { p: c([0, -0.02, -0.17]), r: [-0.35, 0, 0] }, { c: dk, t: T.METAL, ...h }, { bev: 0.02 }); // neck guard
    for (const s of [-1, 1]) for (const a of [0.55, 1.05]) g.ball(0.019, 0.019, 0.019, { p: c([s * Math.sin(a) * 0.176, 0.045 + Math.cos(a) * 0.216, 0.03]) }, { c: t >= 4 ? gold : '#3f4349', t: T.METAL, ...h }, { seg: 6 });
    if (t >= 3) g.cyl(0.21, 0.207, 0.012, { p: c([0, 0.065, -0.005]) }, { c: t >= 4 ? gold : acc, t: T.METAL, ...h }, { sides: 14 });
    if (t >= 4) g.box(0.06, 0.04, 0.02, { p: c([0, 0.18, 0.15]), r: [-0.7, 0, 0] }, { c: '#ffb020', t: T.GLOW, ...h }, { bev: 0.008 }); // lamp
    return;
  }
  if (gear.variant === 'frost') { // The Butcher's Frost Steel Helmet (v1.175.0): heavy Viking helm — blue-grey dome, T face plate, big horns, fur, fangs, frost
    const st = t >= 3 ? '#7f8ea4' : '#6f7d92', dk = '#4a5566', fur = '#b9b2c6', bone = '#efe3c4', ice = '#cdeeff', bolt = t >= 4 ? gold : '#3a4250';
    g.ball(0.185, 0.215, 0.2, { p: c([0, 0.035, -0.005]) }, { c: st, t: T.METAL, ...h }, { seg: 12, half: true, smooth: true }); // dome
    g.box(0.05, 0.2, 0.36, { p: c([0, 0.14, 0]) }, { c: dk, t: T.METAL, ...h }, { bev: 0.018, top: [0.6, 0.7] }); // crest band front→back
    g.cyl(0.2, 0.198, 0.05, { p: c([0, 0.035, -0.005]) }, { c: dk, t: T.METAL, ...h }, { sides: 14 }); // brow band
    g.box(0.3, 0.22, 0.08, { p: c([0, -0.07, 0.16]), r: [0.06, 0, 0] }, { c: st, t: T.METAL, ...h }, { bev: 0.045, bot: [0.8, 1] }); // face plate
    for (const s of [-1, 1]) g.box(0.085, 0.032, 0.02, { p: c([s * 0.062, -0.025, 0.205]) }, { c: '#0b0d12', ...h }, { bev: 0.006 }); // eye slits (T)
    g.box(0.034, 0.13, 0.03, { p: c([0, -0.07, 0.205]) }, { c: shade(st, 1.15), t: T.METAL, ...h }, { bev: 0.01 }); // nasal bar
    g.box(0.016, 0.08, 0.012, { p: c([0, -0.12, 0.212]) }, { c: '#0b0d12', ...h }, { bev: 0.004 }); // breathing slit
    for (const s of [-1, 1]) for (const y of [0.0, -0.13]) g.ball(0.018, 0.018, 0.014, { p: c([s * 0.125, y, 0.2]) }, { c: bolt, t: T.METAL, ...h }, { seg: 6 });
    // big curved horns (bone) out of the sides, tips up and forward
    for (const s of [-1, 1]) g.tube([c([s * 0.17, 0.1, 0]), c([s * 0.29, 0.14, 0.01]), c([s * 0.37, 0.26, 0.03]), c([s * 0.37, 0.4, 0.07]), c([s * 0.32, 0.5, 0.11])], [0.055, 0.047, 0.036, 0.022, 0.004], {}, { c: bone, t: T.PLAIN, ...h }, { sides: 8 });
    for (const s of [-1, 1]) g.cyl(0.062, 0.062, 0.045, { p: c([s * 0.175, 0.1, 0]), r: [0, 0, s * Math.PI / 2] }, { c: dk, t: T.METAL, ...h }, { sides: 10 }); // horn sockets
    // little spikes along the crest
    for (const z of [-0.1, 0, 0.1]) g.cyl(0.022, 0, 0.06, { p: c([0, 0.255 - Math.abs(z) * 0.4, z]) }, { c: t >= 4 ? gold : '#c8b88a', t: T.METAL, ...h }, { sides: 6 });
    // thick fur round the neck + two fangs hanging at the jaw
    g.ball(0.24, 0.1, 0.24, { p: c([0, -0.2, -0.02]) }, { c: fur, t: T.FUR, ...h }, { seg: 10 });
    for (const s of [-1, 1]) g.cyl(0, 0.022, 0.12, { p: c([s * 0.11, -0.25, 0.17]), r: [0.15, 0, -s * 0.15] }, { c: bone, t: T.PLAIN, ...h }, { sides: 6 });
    // frost on the edges + tiny icicles under the brow band
    g.cyl(0.203, 0.2, 0.012, { p: c([0, 0.062, -0.005]) }, { c: ice, t: T.PLAIN, ...h }, { sides: 14, caps: false });
    for (const [x, z] of [[-0.14, 0.13], [0.15, 0.12], [-0.19, -0.04], [0.19, -0.06], [0.05, -0.19]] as [number, number][]) g.cyl(0, 0.012, 0.05, { p: c([x, -0.005, z]) }, { c: ice, t: T.PLAIN, ...h }, { sides: 5 });
    if (t >= 3) g.cyl(0.204, 0.202, 0.014, { p: c([0, 0.01, -0.005]) }, { c: t >= 4 ? gold : acc, t: T.METAL, ...h }, { sides: 14, caps: false });
    if (t >= 4) for (const s of [-1, 1]) g.box(0.07, 0.02, 0.01, { p: c([s * 0.062, -0.025, 0.214]) }, { c: '#8fe8ff', t: T.GLOW, ...h }, { bev: 0.004 });
    return;
  }
  if (gear.variant === 'drain') { // The Drainkeeper's helmet (v1.165.0): weathered dark dome, slit visor, olive hood, rust, green marks
    const dk = t >= 3 ? '#57605a' : '#4a524c', grn = '#7fae4a', olive = '#5f6a3a', rust = '#9a5a32';
    g.box(0.36, 0.26, 0.3, { p: c([0, -0.07, -0.08]) }, { c: olive, t: T.CLOTH, ...h }, { bev: 0.1, bot: [1.1, 1.15] }); // hood draped behind
    g.ball(0.172, 0.215, 0.188, { p: c([0, 0.04, -0.005]) }, { c: dk, t: T.METAL, ...h }, { seg: 12, half: true, smooth: true });
    g.box(0.3, 0.14, 0.07, { p: c([0, -0.005, 0.15]), r: [0.08, 0, 0] }, { c: shade(dk, 1.08), t: T.METAL, ...h }, { bev: 0.035 }); // visor plate
    g.box(0.21, 0.022, 0.02, { p: c([0, 0.02, 0.188]) }, { c: '#0c0e0c', ...h }, { bev: 0.006 }); // eye slit
    g.box(0.04, 0.12, 0.015, { p: c([0, -0.03, 0.19]) }, { c: '#0c0e0c', ...h }, { bev: 0.005 }); // breathing slit
    g.ball(0.032, 0.21, 0.192, { p: c([0.07, 0.04, -0.005]) }, { c: grn, t: T.PLAIN, ...h }, { seg: 12, half: true, smooth: true }); // green marking stripe
    for (const [x, y, z, r] of [[-0.1, 0.13, 0.1, 0.035], [0.12, 0.02, 0.13, 0.03], [-0.15, 0.04, -0.03, 0.03]] as [number, number, number, number][])
      g.ball(r, r * 0.6, r, { p: c([x, y, z]) }, { c: rust, t: T.RUST, ...h }, { seg: 6 }); // rust spots
    for (const s of [-1, 1]) g.ball(0.02, 0.02, 0.02, { p: c([s * 0.135, 0.0, 0.17]) }, { c: t >= 4 ? gold : '#3a3f3a', t: T.METAL, ...h }, { seg: 6 }); // visor bolts
    if (t >= 3) g.cyl(0.18, 0.176, 0.014, { p: c([0, 0.05, -0.005]) }, { c: t >= 4 ? gold : acc, t: T.METAL, ...h }, { sides: 14 });
    if (t >= 4) g.box(0.2, 0.012, 0.012, { p: c([0, 0.02, 0.196]) }, { c: '#9cff6a', t: T.GLOW, ...h }, { bev: 0.004 }); // glowing slit
    return;
  }
  if (gear.material === 'wood') {
    // crate helmet: plank box with an eye slit (like a wooden crate worn on the head)
    const wood = t >= 3 ? '#8a5a32' : t >= 1 ? '#b07a44' : '#c08a4e';
    g.box(0.33, 0.33, 0.33, { p: c([0, 0.03, 0]) }, { c: wood, t: T.PLANK, ...h }, { bev: 0.025 });
    g.box(0.2, 0.035, 0.02, { p: c([0, 0.025, 0.168]) }, { c: '#14100c', ...h }, { bev: 0.006 }); // eye slit
    if (t >= 1) for (const y of [-0.1, 0.16]) g.box(0.345, 0.035, 0.345, { p: c([0, y, 0]) }, { c: '#a08a5c', t: T.ROPE, ...h }, { bev: 0.01 });
    if (t >= 2) for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(0.06, 0.34, 0.06, { p: c([sx * 0.155, 0.03, sz * 0.155]) }, { c: trim, t: T.RUST, ...h }, { bev: 0.012 });
    if (t >= 3) {
      g.box(0.05, 0.2, 0.03, { p: c([0, -0.06, 0.178]) }, { c: shade(wood, 0.8), t: T.WOOD, ...h }, { bev: 0.01 }); // nose plank
      g.box(0.34, 0.04, 0.02, { p: c([0, 0.12, 0.17]) }, { c: acc, t: T.CLOTH, ...h }, { bev: 0.008 }); // painted stripe
    }
    if (t >= 4) {
      g.box(0.21, 0.028, 0.012, { p: c([0, 0.025, 0.176]) }, { c: '#ffcf5a', t: T.GLOW, ...h }, { bev: 0.004 }); // glowing slit
      for (const s of [-1, 1]) g.tube([c([s * 0.15, 0.17, 0]), c([s * 0.24, 0.27, 0]), c([s * 0.27, 0.4, -0.03])], [0.04, 0.03, 0.006], {}, { c: '#e8dcc0', t: T.PLAIN, ...h });
    }
  } else if (gear.material === 'leather') {
    // aviator cap with ear flaps; goggles; higher tiers add metal rim, cheek guards, face guard, plume
    const lc = t >= 3 ? '#4a2e1c' : '#7a4a2a';
    g.box(0.29, 0.17, 0.3, { p: c([0, 0.1, -0.01]) }, { c: lc, t: T.LEATHER, ...h }, { bev: 0.07, bot: [1, 1] });
    for (const s of [-1, 1]) g.box(0.03, 0.16, 0.13, { p: c([s * 0.145, -0.02, 0]) }, { c: lc, t: T.LEATHER, ...h }, { bev: 0.012, bot: [1, 0.8] });
    // goggles on the forehead
    g.box(0.26, 0.035, 0.03, { p: c([0, 0.09, 0.15]) }, { c: '#2a2420', t: T.LEATHER, ...h }, { bev: 0.008 });
    for (const s of [-1, 1]) {
      g.cyl(0.04, 0.04, 0.03, { p: c([s * 0.06, 0.09, 0.165]), r: [Math.PI / 2, 0, 0] }, { c: t >= 4 ? gold : '#8a8f96', t: T.METAL, ...h }, { sides: 10 });
      g.cyl(0.03, 0.03, 0.01, { p: c([s * 0.06, 0.09, 0.182]), r: [Math.PI / 2, 0, 0] }, { c: t >= 3 ? acc : '#5c86a8', t: t >= 4 ? T.GLOW : T.PLAIN, ...h }, { sides: 10 });
    }
    if (t >= 1) g.box(0.3, 0.025, 0.305, { p: c([0, 0.03, -0.01]) }, { c: shade(lc, 0.75), t: T.LEATHER, ...h }, { bev: 0.008 });
    if (t >= 2) {
      g.box(0.3, 0.03, 0.31, { p: c([0, 0.005, -0.01]) }, { c: trim, t: T.METAL, ...h }, { bev: 0.008 }); // metal rim
      for (const s of [-1, 1]) g.box(0.04, 0.12, 0.1, { p: c([s * 0.15, -0.07, 0.07]) }, { c: '#8a8f96', t: T.RIVET, ...h }, { bev: 0.015 });
    }
    if (t >= 3) g.box(0.2, 0.09, 0.05, { p: c([0, -0.1, 0.14]) }, { c: '#3a2416', t: T.LEATHER, ...h }, { bev: 0.02, bot: [0.7, 1] }); // face guard
    if (t >= 4) g.tube([c([0.06, 0.18, -0.05]), c([0.12, 0.3, -0.12]), c([0.1, 0.42, -0.24])], [0.03, 0.035, 0.005], {}, { c: '#e0602a', t: T.FUR, ...h });
  } else {
    // steel bucket helm with a visor slit; higher tiers: rivets, nasal ridge, cheek plates, plume, gold trim + horns
    const steel = t >= 3 ? '#9aa3ad' : '#868d94';
    g.cyl(0.165, 0.155, 0.32, { p: c([0, 0.04, 0]) }, { c: steel, t: t >= 1 ? T.RIVET : T.METAL, ...h }, { sides: 10 });
    g.cyl(0.155, 0.12, 0.06, { p: c([0, 0.23, 0]) }, { c: steel, t: T.METAL, ...h }, { sides: 10 });
    g.box(0.22, 0.03, 0.04, { p: c([0, 0.03, 0.15]) }, { c: '#0e0e10', ...h }, { bev: 0.006 }); // visor slit
    for (const x of [-0.05, 0, 0.05]) g.box(0.012, 0.05, 0.03, { p: c([x, -0.06, 0.155]) }, { c: '#0e0e10', ...h }, { bev: 0.003 }); // breaths
    if (t >= 1) g.cyl(0.17, 0.17, 0.03, { p: c([0, -0.1, 0]) }, { c: trim, t: T.METAL, ...h }, { sides: 10 });
    if (t >= 2) g.box(0.03, 0.3, 0.33, { p: c([0, 0.13, 0]) }, { c: trim, t: T.METAL, ...h }, { bev: 0.01, top: [1, 0.6] }); // crest ridge
    if (t >= 3) {
      g.tube([c([0, 0.27, 0.05]), c([0, 0.36, -0.05]), c([0, 0.34, -0.22]), c([0, 0.22, -0.3])], [0.03, 0.05, 0.045, 0.01], {}, { c: acc, t: T.FUR, ...h }); // plume
    }
    if (t >= 4 || cls === 'boss' || cls === 'brute') {
      for (const s of [-1, 1]) g.tube([c([s * 0.15, 0.12, 0]), c([s * 0.27, 0.18, 0.02]), c([s * 0.33, 0.33, 0.04]), c([s * 0.3, 0.46, 0.06])], [0.05, 0.04, 0.025, 0.005], {}, { c: t >= 4 ? '#f0e2b8' : '#d8ccb0', t: T.PLAIN, ...h });
    }
    if (t >= 4) {
      g.cyl(0.172, 0.172, 0.02, { p: c([0, 0.19, 0]) }, { c: gold, t: T.METAL, ...h }, { sides: 10 });
      g.box(0.215, 0.022, 0.012, { p: c([0, 0.03, 0.17]) }, { c: '#ffb020', t: T.GLOW, ...h }, { bev: 0.004 });
    }
  }
}

// ---------------------------------------------------------------- BODY ARMOUR (material × tier)
export function paintArmor(g: Geo, at: At, gear: GearLook, cls: ClassKey) {
  const t = gear.tier, acc = RARITY_ACCENT[t], bn = (n: BoneName) => BONE[n];
  const wide = buildOf(cls).width, bulk = buildOf(cls).bulk, gold = '#d4a63a';
  const C = (o: V3) => at('chest', o), Sp = (o: V3) => at('spine', o);
  const pauldron = (fn: (s: 1 | -1, ua: BoneName) => void) => { for (const s of [-1, 1] as const) fn(s, s < 0 ? 'uaL' : 'uaR'); };
  if (gear.variant === 'foreman') { // The Foreman's armour (v1.164.0): rounded dark plates, yellow hazard markings, heavy bolts
    const dk = t >= 3 ? '#62676f' : '#575c63', lt = '#6d727a', yel = '#f2b21c', blk = '#26282b', bolt = t >= 4 ? gold : '#3f4349';
    const fz = 0.152 * bulk;
    g.box(0.5 * wide, 0.38, 0.3 * bulk, { p: C([0, 0.055, 0.005]) }, { c: dk, t: T.METAL, bone: bn('chest') }, { bev: 0.09, bot: [0.9, 0.92] });
    g.box(0.4 * wide, 0.1, 0.05, { p: C([0, 0.16, fz]) }, { c: lt, t: T.METAL, bone: bn('chest') }, { bev: 0.025 }); // upper plate
    g.box(0.27 * wide, 0.1, 0.03, { p: C([0, 0.01, fz + 0.005]) }, { c: yel, t: T.PLAIN, bone: bn('chest') }, { bev: 0.012 }); // hazard panel
    for (const x of [-0.08, 0, 0.08]) g.box(0.03, 0.12, 0.004, { p: C([x * wide, 0.01, fz + 0.022]), r: [0, 0, 0.7] }, { c: blk, t: T.PLAIN, bone: bn('chest') }, { bev: 0.001 });
    for (const s of [-1, 1]) {
      g.box(0.035, 0.26, 0.03, { p: C([s * 0.215 * wide, 0.04, fz - 0.03]) }, { c: yel, t: T.PLAIN, bone: bn('chest') }, { bev: 0.01 }); // yellow edge
      for (const y of [0.17, -0.1]) g.ball(0.022, 0.022, 0.015, { p: C([s * 0.16 * wide, y, fz + 0.02]) }, { c: bolt, t: T.METAL, bone: bn('chest') }, { seg: 6 });
    }
    g.cyl(0.135, 0.12, 0.09, { p: C([0, 0.25, 0]) }, { c: lt, t: T.METAL, bone: bn('chest') }, { sides: 10 }); // gorget
    for (const [i, y] of [0.07, -0.02].entries()) g.box((0.38 - i * 0.02) * wide, 0.09, 0.255 * bulk, { p: Sp([0, y, 0.005]) }, { c: shade(dk, 0.95 - i * 0.06), t: T.METAL, bone: bn('spine') }, { bev: 0.03 });
    g.box(0.42 * wide, 0.06, 0.27 * bulk, { p: at('hips', [0, 0.06, 0]) }, { c: '#5a3a22', t: T.LEATHER, bone: bn('hips') }, { bev: 0.015 }); // belt
    g.box(0.08, 0.07, 0.02, { p: at('hips', [0, 0.06, 0.14 * bulk]) }, { c: '#8a8f96', t: T.METAL, bone: bn('hips') }, { bev: 0.01 }); // buckle
    for (const s of [-1, 1]) g.box(0.16, 0.17, 0.045, { p: at('hips', [s * 0.1 * wide, -0.09, 0.13 * bulk]), r: [0.12, 0, s * 0.08] }, { c: dk, t: T.METAL, bone: bn('hips') }, { bev: 0.03 });
    pauldron((s, ua) => {
      g.ball(0.135 * bulk, 0.12, 0.145 * bulk, { p: at(ua, [s * 0.03, 0.03, 0]) }, { c: dk, t: T.METAL, bone: bn(ua) }, { seg: 10, half: true, smooth: true });
      g.cyl(0.14 * bulk, 0.14 * bulk, 0.04, { p: at(ua, [s * 0.03, 0.045, 0]) }, { c: yel, t: T.PLAIN, bone: bn(ua) }, { sides: 12, caps: false }); // yellow rim band
      for (const z of [-0.05, 0.05]) g.ball(0.022, 0.022, 0.022, { p: at(ua, [s * 0.05, 0.13, z]) }, { c: bolt, t: T.METAL, bone: bn(ua) }, { seg: 6 });
    });
    for (const fa of ['faL', 'faR'] as BoneName[]) {
      g.box(0.13 * bulk, 0.16, 0.13 * bulk, { p: at(fa, [0, -0.14, 0]) }, { c: dk, t: T.METAL, bone: bn(fa) }, { bev: 0.035 }); // bracers
      g.box(0.136 * bulk, 0.03, 0.136 * bulk, { p: at(fa, [0, -0.09, 0]) }, { c: yel, t: T.PLAIN, bone: bn(fa) }, { bev: 0.01 });
    }
    if (t >= 3) g.box(0.3 * wide, 0.02, 0.06, { p: C([0, 0.215, fz - 0.005]) }, { c: t >= 4 ? gold : acc, t: T.METAL, bone: bn('chest') }, { bev: 0.006 });
    if (t >= 4) g.box(0.05, 0.05, 0.012, { p: C([0, 0.16, fz + 0.03]), r: [0, 0, Math.PI / 4] }, { c: '#ffb020', t: T.GLOW, bone: bn('chest') }, { bev: 0.004 });
    return;
  }
  if (gear.variant === 'frost') { // The Butcher's Frost Steel Armour (v1.175.0): blue-grey plates under a thick fur mantle, fangs + bone, leather straps, frost
    const st = t >= 3 ? '#7f8ea4' : '#6f7d92', dk = '#4c586a', fur = '#b9b2c6', furD = '#8f879e', bone = '#efe3c4', lth = '#4a3020', ice = '#cdeeff', bolt = t >= 4 ? gold : '#3a4250';
    const fz = 0.155 * bulk;
    g.box(0.5 * wide, 0.38, 0.3 * bulk, { p: C([0, 0.05, 0.005]) }, { c: st, t: T.METAL, bone: bn('chest') }, { bev: 0.1, bot: [0.9, 0.92] }); // breastplate
    for (const [i, y] of [0.12, -0.02].entries()) g.box((0.42 - i * 0.04) * wide, 0.11, 0.05, { p: C([0, y, fz]) }, { c: i ? dk : shade(st, 1.06), t: T.METAL, bone: bn('chest') }, { bev: 0.035 }); // rounded plates
    for (const s of [-1, 1]) for (const y of [0.15, -0.02]) g.ball(0.02, 0.02, 0.014, { p: C([s * 0.17 * wide, y, fz + 0.025]) }, { c: bolt, t: T.METAL, bone: bn('chest') }, { seg: 6 });
    // crossing dark leather straps with an iron ring in the middle
    for (const s of [-1, 1]) g.box(0.05, 0.46, 0.02, { p: C([0, 0.04, fz + 0.035]), r: [0, 0, s * 0.62] }, { c: lth, t: T.LEATHER, bone: bn('chest') }, { bev: 0.008 });
    g.cyl(0.04, 0.04, 0.02, { p: C([0, 0.04, fz + 0.05]), r: [Math.PI / 2, 0, 0] }, { c: '#8a8f96', t: T.METAL, bone: bn('chest') }, { sides: 10 });
    // the fur mantle round the shoulders + neck (lumpy), fangs hanging from it
    g.box(0.66 * wide, 0.18, 0.44 * bulk, { p: C([0, 0.22, -0.01]) }, { c: fur, t: T.FUR, bone: bn('chest') }, { bev: 0.08, top: [0.78, 0.82] });
    for (const s of [-1, 1]) for (const [x, y, k] of [[0.3, 0.2, 0.15], [0.18, 0.26, 0.12]] as [number, number, number][]) g.ball(k, k * 0.8, k * 1.1, { p: C([s * x * wide, y, -0.01]) }, { c: s > 0 ? fur : furD, t: T.FUR, bone: bn('chest') }, { seg: 8 });
    for (let k = 0; k < 7; k++) { const u = (k - 3) / 3, x = u * 0.2 * wide, L = 0.1 + (1 - Math.abs(u)) * 0.06;
      g.cyl(0, 0.022 + (1 - Math.abs(u)) * 0.008, L, { p: C([x, 0.14 - L / 2 + Math.abs(u) * 0.02, fz + 0.06]), r: [0.12, 0, -u * 0.25] }, { c: bone, t: T.PLAIN, bone: bn('chest') }, { sides: 6 }); } // fang necklace
    // back plates, belt with ring buckle, hanging plates + a worn cloth apron
    for (const [i, y] of [0.07, -0.02].entries()) g.box((0.4 - i * 0.02) * wide, 0.09, 0.26 * bulk, { p: Sp([0, y, 0.005]) }, { c: shade(st, 0.95 - i * 0.06), t: T.METAL, bone: bn('spine') }, { bev: 0.03 });
    g.box(0.44 * wide, 0.07, 0.28 * bulk, { p: at('hips', [0, 0.06, 0]) }, { c: lth, t: T.LEATHER, bone: bn('hips') }, { bev: 0.018 }); // belt
    g.cyl(0.045, 0.045, 0.022, { p: at('hips', [0, 0.06, 0.145 * bulk]), r: [Math.PI / 2, 0, 0] }, { c: '#9aa0a6', t: T.METAL, bone: bn('hips') }, { sides: 10 }); // ring buckle
    for (const x of [-0.13, 0.13]) g.cyl(0, 0.018, 0.09, { p: at('hips', [x * wide, -0.01, 0.15 * bulk]), r: [0.1, 0, 0] }, { c: bone, t: T.PLAIN, bone: bn('hips') }, { sides: 6 }); // belt fangs
    g.box(0.2 * wide, 0.3, 0.03, { p: at('hips', [0, -0.13, 0.15 * bulk]), r: [0.08, 0, 0] }, { c: '#cfc6b4', t: T.CLOTH, bone: bn('hips') }, { bev: 0.012, bot: [0.85, 1] }); // apron
    for (const s of [-1, 1]) g.box(0.15, 0.2, 0.045, { p: at('hips', [s * 0.14 * wide, -0.1, 0.12 * bulk]), r: [0.12, 0, s * 0.12] }, { c: dk, t: T.METAL, bone: bn('hips') }, { bev: 0.03 });
    // pauldrons: rounded steel with fur under, a spike and frost rim
    pauldron((s, ua) => {
      g.ball(0.15 * bulk, 0.1, 0.16 * bulk, { p: at(ua, [s * 0.02, -0.01, 0]) }, { c: furD, t: T.FUR, bone: bn(ua) }, { seg: 8 });
      g.ball(0.145 * bulk, 0.13, 0.155 * bulk, { p: at(ua, [s * 0.035, 0.035, 0]) }, { c: st, t: T.METAL, bone: bn(ua) }, { seg: 10, half: true, smooth: true });
      g.cyl(0.15 * bulk, 0.15 * bulk, 0.022, { p: at(ua, [s * 0.035, 0.04, 0]) }, { c: ice, t: T.PLAIN, bone: bn(ua) }, { sides: 12, caps: false }); // frosty rim
      g.cyl(0.035, 0, 0.11, { p: at(ua, [s * 0.07, 0.16, 0]), r: [0, 0, -s * 0.3] }, { c: t >= 4 ? gold : '#c8b88a', t: T.METAL, bone: bn(ua) }, { sides: 6 });
      for (const z of [-0.06, 0.06]) g.cyl(0, 0.01, 0.045, { p: at(ua, [s * 0.09, 0.01, z]) }, { c: ice, t: T.PLAIN, bone: bn(ua) }, { sides: 5 }); // icicles
    });
    for (const fa of ['faL', 'faR'] as BoneName[]) {
      g.box(0.135 * bulk, 0.16, 0.135 * bulk, { p: at(fa, [0, -0.14, 0]) }, { c: st, t: T.METAL, bone: bn(fa) }, { bev: 0.035 }); // bracers
      for (const y of [-0.08, -0.2]) g.box(0.142 * bulk, 0.026, 0.142 * bulk, { p: at(fa, [0, y, 0]) }, { c: lth, t: T.LEATHER, bone: bn(fa) }, { bev: 0.01 });
    }
    for (const sh of ['shinL', 'shinR'] as BoneName[]) g.ball(0.11 * bulk, 0.07, 0.11 * bulk, { p: at(sh, [0, -0.22, 0]) }, { c: fur, t: T.FUR, bone: bn(sh) }, { seg: 8 }); // fur boot tops
    if (t >= 3) g.box(0.36 * wide, 0.02, 0.06, { p: C([0, 0.18, fz - 0.005]) }, { c: t >= 4 ? gold : acc, t: T.METAL, bone: bn('chest') }, { bev: 0.006 });
    if (t >= 4) g.box(0.05, 0.05, 0.012, { p: C([0, -0.02, fz + 0.06]), r: [0, 0, Math.PI / 4] }, { c: '#8fe8ff', t: T.GLOW, bone: bn('chest') }, { bev: 0.004 });
    return;
  }
  if (gear.variant === 'drain') { // The Drainkeeper's armour (v1.165.0): weathered rounded plates, rust, green markings, olive scarf, crossed tools
    const dk = t >= 3 ? '#57605a' : '#4a524c', lt = '#5f6862', grn = '#7fae4a', olive = '#5f6a3a', rust = '#9a5a32', bolt = t >= 4 ? gold : '#3a3f3a';
    const fz = 0.152 * bulk;
    g.box(0.5 * wide, 0.38, 0.3 * bulk, { p: C([0, 0.055, 0.005]) }, { c: dk, t: T.METAL, bone: bn('chest') }, { bev: 0.1, bot: [0.9, 0.92] });
    g.box(0.36 * wide, 0.14, 0.05, { p: C([0, 0.12, fz]) }, { c: lt, t: T.METAL, bone: bn('chest') }, { bev: 0.035 }); // breast plate
    // crossed tools: a wrench and a pipe key on the breast plate
    for (const s of [-1, 1]) {
      g.box(0.025, 0.2, 0.012, { p: C([0, 0.1, fz + 0.03]), r: [0, 0, s * 0.72] }, { c: '#c9ccc4', t: T.METAL, bone: bn('chest') }, { bev: 0.004 });
      g.box(0.05, 0.035, 0.012, { p: C([s * 0.07, 0.17, fz + 0.032]), r: [0, 0, s * 0.72] }, { c: '#c9ccc4', t: T.METAL, bone: bn('chest') }, { bev: 0.004 });
    }
    for (const s of [-1, 1]) {
      g.box(0.04, 0.24, 0.025, { p: C([s * 0.2 * wide, -0.02, fz - 0.02]) }, { c: grn, t: T.PLAIN, bone: bn('chest') }, { bev: 0.01 }); // green marking
      for (const y of [0.18, -0.1]) g.ball(0.02, 0.02, 0.014, { p: C([s * 0.15 * wide, y, fz + 0.022]) }, { c: bolt, t: T.METAL, bone: bn('chest') }, { seg: 6 });
    }
    for (const [x, y, r] of [[-0.12, -0.05, 0.04], [0.14, 0.02, 0.03], [0.05, -0.12, 0.035]] as [number, number, number][])
      g.ball(r, r * 0.7, 0.012, { p: C([x * wide, y, fz + 0.004]) }, { c: rust, t: T.RUST, bone: bn('chest') }, { seg: 6 }); // rust
    g.cyl(0.16, 0.15, 0.1, { p: C([0, 0.25, 0]) }, { c: olive, t: T.CLOTH, bone: bn('chest') }, { sides: 12 }); // scarf round the neck
    g.box(0.08, 0.2, 0.03, { p: C([0.08, 0.12, fz + 0.04]), r: [0.1, 0, -0.15] }, { c: olive, t: T.CLOTH, bone: bn('chest') }, { bev: 0.015, bot: [0.7, 1] }); // scarf tail
    for (const [i, y] of [0.07, -0.02].entries()) g.box((0.38 - i * 0.02) * wide, 0.09, 0.255 * bulk, { p: Sp([0, y, 0.005]) }, { c: shade(dk, 0.95 - i * 0.06), t: T.METAL, bone: bn('spine') }, { bev: 0.03 });
    g.box(0.42 * wide, 0.06, 0.27 * bulk, { p: at('hips', [0, 0.06, 0]) }, { c: '#4a3420', t: T.LEATHER, bone: bn('hips') }, { bev: 0.015 }); // belt
    for (const s of [-1, 1]) g.box(0.16, 0.17, 0.045, { p: at('hips', [s * 0.1 * wide, -0.09, 0.13 * bulk]), r: [0.12, 0, s * 0.08] }, { c: dk, t: T.METAL, bone: bn('hips') }, { bev: 0.03 });
    pauldron((s, ua) => {
      g.ball(0.135 * bulk, 0.12, 0.145 * bulk, { p: at(ua, [s * 0.03, 0.03, 0]) }, { c: dk, t: T.METAL, bone: bn(ua) }, { seg: 10, half: true, smooth: true });
      g.cyl(0.14 * bulk, 0.14 * bulk, 0.035, { p: at(ua, [s * 0.03, 0.045, 0]) }, { c: grn, t: T.PLAIN, bone: bn(ua) }, { sides: 12, caps: false }); // green rim band
      g.ball(0.04, 0.03, 0.03, { p: at(ua, [s * 0.08, 0.1, 0.06]) }, { c: rust, t: T.RUST, bone: bn(ua) }, { seg: 6 });
      for (const z of [-0.05, 0.05]) g.ball(0.022, 0.022, 0.022, { p: at(ua, [s * 0.05, 0.13, z]) }, { c: bolt, t: T.METAL, bone: bn(ua) }, { seg: 6 });
    });
    for (const fa of ['faL', 'faR'] as BoneName[]) {
      g.box(0.13 * bulk, 0.16, 0.13 * bulk, { p: at(fa, [0, -0.14, 0]) }, { c: dk, t: T.METAL, bone: bn(fa) }, { bev: 0.035 }); // bracers
      g.box(0.136 * bulk, 0.026, 0.136 * bulk, { p: at(fa, [0, -0.09, 0]) }, { c: grn, t: T.PLAIN, bone: bn(fa) }, { bev: 0.01 });
    }
    if (t >= 3) g.box(0.3 * wide, 0.02, 0.06, { p: C([0, 0.215, fz - 0.005]) }, { c: t >= 4 ? gold : acc, t: T.METAL, bone: bn('chest') }, { bev: 0.006 });
    if (t >= 4) g.box(0.05, 0.05, 0.012, { p: C([0, 0.02, fz + 0.03]), r: [0, 0, Math.PI / 4] }, { c: '#9cff6a', t: T.GLOW, bone: bn('chest') }, { bev: 0.004 });
    return;
  }
  if (gear.material === 'wood') {
    const wood = t >= 3 ? '#8a5a32' : t >= 1 ? '#b07a44' : '#c08a4e';
    // front + back plank panels tied with rope
    g.box(0.47 * wide, 0.38, 0.06, { p: C([0, 0.05, 0.15 * bulk]) }, { c: wood, t: T.PLANK, bone: bn('chest') }, { bev: 0.015 });
    g.box(0.47 * wide, 0.38, 0.06, { p: C([0, 0.05, -0.15 * bulk]) }, { c: wood, t: T.PLANK, bone: bn('chest') }, { bev: 0.015 });
    for (const s of [-1, 1]) g.box(0.05, 0.05, 0.32 * bulk, { p: C([s * 0.13, 0.25, 0]) }, { c: '#a08a5c', t: T.ROPE, bone: bn('chest') }, { bev: 0.012 });
    g.box(0.4 * wide, 0.16, 0.05, { p: Sp([0, 0.03, 0.125 * bulk]) }, { c: shade(wood, 0.92), t: T.PLANK, bone: bn('spine') }, { bev: 0.012 });
    if (t >= 1) g.box(0.36 * wide, 0.05, 0.25 * bulk, { p: Sp([0, -0.06, 0]) }, { c: '#a08a5c', t: T.ROPE, bone: bn('spine') }, { bev: 0.012 });
    if (t >= 2) for (const y of [-0.07, 0.15]) g.box(0.46 * wide, 0.035, 0.07, { p: C([0, y, 0.15 * bulk]) }, { c: t >= 4 ? gold : '#7a7f86', t: T.RUST, bone: bn('chest') }, { bev: 0.008 });
    if (t >= 3) pauldron((s, ua) => g.box(0.15, 0.06, 0.18, { p: at(ua, [s * 0.02, 0.07, 0]), r: [0, 0, s * 0.35] }, { c: wood, t: T.PLANK, bone: bn(ua) }, { bev: 0.015 }));
    if (t >= 3) g.box(0.12, 0.12, 0.012, { p: C([0, 0.06, 0.175 * bulk]), r: [0, 0, Math.PI / 4] }, { c: acc, t: T.CLOTH, bone: bn('chest') }, { bev: 0.004 });
    if (t >= 4) g.box(0.06, 0.06, 0.012, { p: C([0, 0.06, 0.182 * bulk]), r: [0, 0, Math.PI / 4] }, { c: '#ffcf5a', t: T.GLOW, bone: bn('chest') }, { bev: 0.004 });
  } else if (gear.material === 'leather') {
    const lc = t >= 3 ? '#4a2e1c' : t >= 1 ? '#6a4026' : '#7a4a2a';
    g.box(0.47 * wide, 0.38, 0.285 * bulk, { p: C([0, 0.05, 0]) }, { c: lc, t: T.LEATHER, bone: bn('chest') }, { bev: 0.06, bot: [0.9, 0.92] });
    g.box(0.36 * wide, 0.2, 0.235 * bulk, { p: Sp([0, 0.04, 0]) }, { c: shade(lc, 0.92), t: T.LEATHER, bone: bn('spine') }, { bev: 0.05 });
    // crossing straps + buckles
    for (const s of [-1, 1]) g.box(0.04, 0.5, 0.02, { p: C([0, 0.04, 0.15 * bulk]), r: [0, 0, s * 0.62] }, { c: '#2e2016', t: T.LEATHER, bone: bn('chest') }, { bev: 0.006 });
    g.box(0.05, 0.05, 0.02, { p: C([0, 0.04, 0.16 * bulk]) }, { c: t >= 4 ? gold : '#b8b2a4', t: T.METAL, bone: bn('chest') }, { bev: 0.008 });
    for (const x of [-0.12, 0.12]) g.box(0.08, 0.09, 0.05, { p: at('hips', [x * wide, 0.04, 0.14 * bulk]) }, { c: shade(lc, 1.1), t: T.LEATHER, bone: bn('hips') }, { bev: 0.018 }); // pouches
    if (t >= 1) for (const y of [-0.05, 0.12]) g.box(0.06, 0.03, 0.02, { p: C([-0.14 * wide, y, 0.14 * bulk]) }, { c: '#b8b2a4', t: T.METAL, bone: bn('chest') }, { bev: 0.006 });
    if (t >= 2) pauldron((s, ua) => {
      g.box(0.17, 0.07, 0.19, { p: at(ua, [s * 0.025, 0.06, 0]), r: [0, 0, s * 0.4] }, { c: lc, t: T.LEATHER, bone: bn(ua) }, { bev: 0.025 });
      g.box(0.15, 0.05, 0.17, { p: at(ua, [s * 0.045, 0.015, 0]), r: [0, 0, s * 0.55] }, { c: shade(lc, 0.85), t: T.LEATHER, bone: bn(ua) }, { bev: 0.02 });
    });
    if (t >= 3) {
      for (const fa of ['faL', 'faR'] as BoneName[]) g.box(0.12 * bulk, 0.15, 0.12 * bulk, { p: at(fa, [0, -0.14, 0]) }, { c: lc, t: T.LEATHER, bone: bn(fa) }, { bev: 0.025 });
      g.box(0.3, 0.07, 0.24, { p: C([0, 0.24, 0]) }, { c: acc, t: T.CLOTH, bone: bn('chest') }, { bev: 0.025 }); // scarf / collar
    }
    if (t >= 4) {
      g.box(0.5 * wide, 0.11, 0.33 * bulk, { p: C([0, 0.22, -0.01]) }, { c: '#7a5a3c', t: T.FUR, bone: bn('chest') }, { bev: 0.05 });
      for (const x of [-0.12, 0.12]) g.box(0.03, 0.03, 0.02, { p: at('hips', [x * wide, 0.06, 0.17 * bulk]) }, { c: gold, t: T.METAL, bone: bn('hips') }, { bev: 0.006 });
    }
  } else {
    const steel = t >= 3 ? '#a3acb6' : '#8a9198';
    // breastplate (front + back), gorget, abdomen lames, tassets
    g.box(0.48 * wide, 0.37, 0.295 * bulk, { p: C([0, 0.06, 0.005]) }, { c: steel, t: T.RIVET, bone: bn('chest') }, { bev: 0.07, bot: [0.88, 0.9] });
    g.box(0.06, 0.3, 0.04, { p: C([0, 0.07, 0.158 * bulk]) }, { c: shade(steel, 1.08), t: T.METAL, bone: bn('chest') }, { bev: 0.015, top: [0.6, 1] }); // centre ridge
    g.cyl(0.13, 0.115, 0.09, { p: C([0, 0.25, 0]) }, { c: shade(steel, 0.92), t: T.METAL, bone: bn('chest') }, { sides: 10 }); // gorget
    for (const [i, y] of [0.07, -0.02].entries()) g.box((0.37 - i * 0.02) * wide, 0.09, 0.25 * bulk, { p: Sp([0, y, 0.005]) }, { c: shade(steel, 0.95 - i * 0.05), t: T.METAL, bone: bn('spine') }, { bev: 0.025 });
    for (const s of [-1, 1]) g.box(0.16, 0.18, 0.04, { p: at('hips', [s * 0.1 * wide, -0.08, 0.13 * bulk]), r: [0.12, 0, s * 0.08] }, { c: steel, t: T.RIVET, bone: bn('hips') }, { bev: 0.015 });
    if (t >= 1) g.box(0.03, 0.03, 0.02, { p: C([0, -0.08, 0.165 * bulk]) }, { c: '#e0e0d8', t: T.METAL, bone: bn('chest') }, { bev: 0.006 });
    if (t >= 2) pauldron((s, ua) => {
      g.ball(0.12 * bulk, 0.09, 0.13 * bulk, { p: at(ua, [s * 0.03, 0.04, 0]) }, { c: steel, t: T.METAL, bone: bn(ua) }, { seg: 8, half: true });
      g.box(0.16, 0.04, 0.2, { p: at(ua, [s * 0.05, -0.04, 0]), r: [0, 0, s * 0.5] }, { c: shade(steel, 0.9), t: T.METAL, bone: bn(ua) }, { bev: 0.015 });
    });
    if (t >= 3) {
      g.box(0.4 * wide, 0.18, 0.25 * bulk, { p: at('hips', [0, -0.15, 0]) }, { c: '#7a8088', t: T.CHAIN, bone: bn('hips') }, { bev: 0.03, bot: [1.08, 1.05] }); // mail skirt
      g.box(0.1, 0.1, 0.015, { p: C([0, 0.05, 0.16 * bulk]), r: [0, 0, Math.PI / 4] }, { c: acc, t: T.CLOTH, bone: bn('chest') }, { bev: 0.004 });
      for (const fa of ['faL', 'faR'] as BoneName[]) g.box(0.12 * bulk, 0.16, 0.12 * bulk, { p: at(fa, [0, -0.14, 0]) }, { c: steel, t: T.METAL, bone: bn(fa) }, { bev: 0.03 });
    }
    if (t >= 4) {
      g.box(0.46 * wide, 0.03, 0.29 * bulk, { p: C([0, 0.23, 0.005]) }, { c: gold, t: T.METAL, bone: bn('chest') }, { bev: 0.008 });
      g.box(0.46 * wide, 0.03, 0.29 * bulk, { p: C([0, -0.11, 0.005]) }, { c: gold, t: T.METAL, bone: bn('chest') }, { bev: 0.008 });
      g.box(0.06, 0.06, 0.015, { p: C([0, 0.05, 0.168 * bulk]), r: [0, 0, Math.PI / 4] }, { c: '#ffb020', t: T.GLOW, bone: bn('chest') }, { bev: 0.004 });
    }
    if (cls === 'boss' || cls === 'brute') { // skull emblem
      g.box(0.1, 0.09, 0.03, { p: C([0, 0.08, 0.17 * bulk]) }, { c: '#e8dcc0', t: T.PLAIN, bone: bn('chest') }, { bev: 0.025 });
      for (const s of [-1, 1]) g.box(0.026, 0.024, 0.01, { p: C([s * 0.025, 0.09, 0.187 * bulk]) }, { c: '#1a1410', bone: bn('chest') }, { bev: 0.004 });
      pauldron((s, ua) => { for (const z of [-0.05, 0.05]) g.cyl(0.03, 0, 0.12, { p: at(ua, [s * 0.06, 0.13, z]), r: [0, 0, -s * 0.25] }, { c: '#c8c2b4', t: T.METAL, bone: bn(ua) }, { sides: 6 }); });
    }
  }
}

/** A helmet or a body armour on its own (loot on the ground, shop/stash previews), centred on the origin.
 *  Uses the same painter as the characters, so the loot looks exactly like what you will wear. */
export function gearSolid(kind: 'helmet' | 'armor', gear: GearLook): Geo {
  const g = new Geo(), rest = restLayout(buildOf('player'));
  const anchor = rest.world[kind === 'helmet' ? 'head' : 'chest'];
  const at: At = (b, o = [0, 0, 0]) => { const w = rest.world[b]; return [w[0] - anchor[0] + o[0], w[1] - anchor[1] + o[1], w[2] - anchor[2] + o[2]]; };
  if (kind === 'helmet') paintHelmet(g, at, gear, 'player'); else paintArmor(g, at, gear, 'player');
  return g;
}
