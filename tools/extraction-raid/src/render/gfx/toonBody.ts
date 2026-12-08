// CARTOON BODY (Dec 2026, Dainis's character sheet: "Player (Survivor)"): rounder, chunkier, friendlier body for the
// same 19-bone rig — capsule limbs (smooth cylinders + ball joints), big hands and boots, a cartoon face with
// real eyes (white, iris, pupil, highlight), and layered clothes (shirt, vest, scarf, straps, belt, pouches,
// knee pads, laced boots). One reusable builder driven by a STYLE: the player first, the other classes later.
// Same rig + bone names, so every animation, hitbox and armour slot is unchanged.
import { Geo, type V3, shade, mix } from './geo';
import { T } from './atlas';
import { BONE, type BoneName } from './rig';

type At = (b: BoneName, o?: V3) => V3;

export interface BodyStyle {
  skin: string; hair: string; hairStyle: 'messy' | 'short' | 'buzz' | 'bald' | 'nape';
  beard: 'none' | 'stubble' | 'full'; brow: string; eye: string;
  shirt: string; sleeves: 'rolled' | 'long';
  vest: string | null; vestTrim: string;
  scarf: string | null;
  pants: string; kneePad: string | null; patch: string | null;
  boots: string; sole: string; lace: string;
  gloves: string | null; fingerless: boolean;
  leather: string; buckle: string;
  pouches: number; crossStrap: boolean;
  /** Body proportions on top of the class build. */
  hand: number; foot: number; arm: number; leg: number;
}

/** "Player (Survivor)": cream shirt with rolled sleeves, navy vest, red scarf, brown leather straps + belt, dark
 *  brown cargo pants with knee pads, laced brown boots, fingerless gloves. */
export function playerStyle(seed: number): BodyStyle {
  const SK = ['#f0c29c', '#dca37a', '#c58a5e', '#9a6440', '#f6d2b2'];
  return {
    skin: SK[Math.abs(seed) % SK.length], hair: '#7a4a24', hairStyle: 'messy', beard: 'stubble', brow: '#4a2c18', eye: '#3a7ab8',
    shirt: '#f6e4b8', sleeves: 'rolled',
    vest: '#2aa58f', vestTrim: '#17705f',
    scarf: '#d8392b',
    pants: '#3f74c4', kneePad: '#f08a2a', patch: '#f2c230',
    boots: '#c4743a', sole: '#4a3426', lace: '#f0e2c0',
    gloves: '#4a4440', fingerless: true,
    leather: '#b8692e', buckle: '#f0c040',
    pouches: 3, crossStrap: true,
    hand: 1.18, foot: 1.15, arm: 1.08, leg: 1.06,
  };
}

const pk = <T>(a: T[], s: number) => a[Math.abs(Math.floor(s)) % a.length];
const SKIN_T = ['#f0c29c', '#dca37a', '#c58a5e', '#9a6440', '#f6d2b2'];
/** v1.154.0 (Dainis: "replace the PMC NPCs"): the enemies get the same cartoon body as the player, each class its own
 *  colours. Scavenger = patched, mismatched scrounger clothes (no vest straps, a rag scarf). */
export function scavengerStyle(seed: number): BodyStyle {
  return {
    skin: pk(SKIN_T, seed), hair: pk(['#5a3a22', '#2e2620', '#8a6a40', '#a0522d'], seed >> 2), hairStyle: pk(['messy', 'short', 'buzz', 'messy'] as const, seed >> 3),
    beard: pk(['stubble', 'full', 'none'] as const, seed >> 4), brow: '#3a2818', eye: pk(['#5a8a3a', '#3a6ab0', '#6a4a2a'], seed >> 5),
    shirt: pk(['#e0b24a', '#8fb35a', '#d98a4a', '#7ab0c8'], seed >> 1), sleeves: 'rolled',
    vest: pk([null, '#8a6a4a', null, '#6a8a5a'], seed >> 6), vestTrim: '#5a4430',
    scarf: pk(['#5aa04a', '#c87a3a', null, '#3a8ab0'], seed >> 7),
    pants: pk(['#8a7a68', '#6a6458', '#7a5a48'], seed >> 2), kneePad: null, patch: pk(['#e0503a', '#3aa0d0', '#f0c040'], seed >> 3),
    boots: '#8a5a34', sole: '#3a2a20', lace: '#e8d8b8', gloves: null, fingerless: false,
    leather: '#9a6a3a', buckle: '#c8b080', pouches: 1, crossStrap: false,
    hand: 1.16, foot: 1.12, arm: 1.06, leg: 1.04,
  };
}
/** Bandit: dark leather, purple-black jeans, red scarf (the face bandana is added by outfits.ts), fingerless gloves. */
export function banditStyle(seed: number): BodyStyle {
  return {
    skin: pk(SKIN_T, seed), hair: pk(['#1e1a17', '#3a2a20', '#4a2c1c'], seed), hairStyle: pk(['short', 'buzz', 'messy'] as const, seed >> 2),
    beard: pk(['none', 'stubble'] as const, seed >> 3), brow: '#1a1410', eye: '#6a3a2a',
    shirt: pk(['#d8d0c0', '#a83a34', '#3a3a44'], seed >> 1), sleeves: 'long',
    vest: '#3a2c28', vestTrim: '#a8322c',
    scarf: '#c8302c',
    pants: '#3e3450', kneePad: null, patch: null,
    boots: '#2e2420', sole: '#1a1410', lace: '#7a6a5a', gloves: '#2a201a', fingerless: true,
    leather: '#5a3a28', buckle: '#c8c0b0', pouches: 2, crossStrap: true,
    hand: 1.16, foot: 1.12, arm: 1.08, leg: 1.05,
  };
}
/** Elite guard: smart navy uniform, steel-blue vest with gold trim, knee pads, full gloves. */
export function eliteStyle(seed: number): BodyStyle {
  return {
    skin: pk(SKIN_T, seed), hair: '#2a2622', hairStyle: 'buzz', beard: 'none', brow: '#221c16', eye: '#3a5a8a',
    shirt: '#3e5f96', sleeves: 'long',
    vest: '#2c3e62', vestTrim: '#d4a63a',
    scarf: null,
    pants: '#2e4068', kneePad: '#6a7c96', patch: '#d4a63a',
    boots: '#22252c', sole: '#141619', lace: '#6a7080', gloves: '#1f232b', fingerless: false,
    leather: '#3a3026', buckle: '#d4a63a', pouches: 4, crossStrap: false,
    hand: 1.14, foot: 1.12, arm: 1.06, leg: 1.04,
  };
}

/** Paint the body + clothes. `bulk`/`wide` = class build (rig proportions). */
export function heroBody(g: Geo, at: At, S: BodyStyle, bulk: number, wide: number) {
  const b = (n: BoneName) => ({ bone: BONE[n] });
  const skin = { c: S.skin, t: T.SKIN };
  const shirt = { c: S.shirt, t: T.CLOTH };
  const pants = { c: S.pants, t: T.CLOTH };
  const leath = { c: S.leather, t: T.LEATHER };
  const metal = (c: string) => ({ c, t: T.METAL });

  // ================================================================ HEAD
  const H = at('head'), hp = (o: V3): V3 => [H[0] + o[0], H[1] + o[1], H[2] + o[2]], hb = b('head');
  // skull: rounded box, a little wider at the cheeks, square cartoon jaw
  g.box(0.25, 0.25, 0.25, { p: hp([0, 0.13, 0]) }, { ...skin, ...hb, dark: 0.05 }, { bev: 0.085, bot: [0.95, 0.95] });
  g.box(0.215, 0.1, 0.2, { p: hp([0, 0.025, 0.012]) }, { ...skin, ...hb, dark: 0.05 }, { bev: 0.045, bot: [0.82, 0.85] });
  for (const s of [-1, 1]) g.ball(0.028, 0.045, 0.03, { p: hp([s * 0.128, 0.11, -0.005]) }, { c: shade(S.skin, 0.92), t: T.SKIN, ...hb }, { seg: 6 });
  // nose (ball), cheeks
  g.ball(0.03, 0.034, 0.032, { p: hp([0, 0.085, 0.13]) }, { c: shade(S.skin, 1.02), t: T.SKIN, ...hb }, { seg: 8 });
  for (const s of [-1, 1]) g.ball(0.03, 0.02, 0.012, { p: hp([s * 0.075, 0.075, 0.118]) }, { c: mix(S.skin, '#e86a5a', 0.14), ...hb }, { seg: 6 });
  // eyes: white, coloured iris, pupil, highlight; thick brows set in a determined look
  for (const s of [-1, 1]) {
    g.ball(0.032, 0.034, 0.012, { p: hp([s * 0.054, 0.132, 0.122]) }, { c: '#fbf8f0', ...hb, dark: 0 }, { seg: 8 });
    g.ball(0.02, 0.023, 0.008, { p: hp([s * 0.052, 0.13, 0.131]) }, { c: S.eye, ...hb, dark: 0 }, { seg: 8 });
    g.ball(0.011, 0.012, 0.006, { p: hp([s * 0.052, 0.13, 0.137]) }, { c: '#17120e', ...hb, dark: 0 }, { seg: 6 });
    g.ball(0.005, 0.005, 0.004, { p: hp([s * 0.047, 0.137, 0.141]) }, { c: '#ffffff', ...hb, dark: 0 }, { seg: 4 });
    g.box(0.07, 0.022, 0.026, { p: hp([s * 0.056, 0.172, 0.123]), r: [0, 0, s * 0.2] }, { c: S.brow, t: T.FUR, ...hb }, { bev: 0.009 });
  }
  // mouth: a confident half smile
  const lip = { c: '#7a3a2e', ...hb, dark: 0 };
  g.box(0.05, 0.014, 0.012, { p: hp([0.004, 0.04, 0.128]) }, lip, { bev: 0.005 });
  g.box(0.024, 0.013, 0.012, { p: hp([-0.029, 0.045, 0.127]), r: [0, 0, -0.45] }, lip, { bev: 0.005 });
  g.box(0.03, 0.013, 0.012, { p: hp([0.04, 0.049, 0.127]), r: [0, 0, 0.55] }, lip, { bev: 0.005 });
  // beard
  if (S.beard === 'stubble') {
    g.box(0.222, 0.075, 0.206, { p: hp([0, 0.012, 0.012]) }, { c: mix(S.skin, S.hair, 0.35), t: T.FUR, ...hb, dark: 0.05 }, { bev: 0.045, bot: [0.8, 0.84] });
  } else if (S.beard === 'full') g.box(0.21, 0.12, 0.16, { p: hp([0, 0.0, 0.07]) }, { c: S.hair, t: T.FUR, ...hb }, { bev: 0.045, bot: [0.7, 0.8] });
  // hair: a messy cap with a few chunky locks falling forward
  if (S.hairStyle === 'nape') { // under a helmet (v1.192.3): only a short strip at the back of the neck, nothing that could poke through
    g.box(0.2, 0.1, 0.05, { p: hp([0, 0.13, -0.1]) }, { c: S.hair, t: T.FUR, ...hb }, { bev: 0.02 });
  } else if (S.hairStyle !== 'bald') {
    const hair = { c: S.hair, t: T.FUR, ...hb };
    const th = S.hairStyle === 'buzz' ? 0.03 : 0.065;
    g.box(0.268, th, 0.27, { p: hp([0, 0.255 + th / 2 - 0.03, -0.005]) }, hair, { bev: th * 0.45 });
    g.box(0.268, 0.16, 0.08, { p: hp([0, 0.17, -0.105]) }, hair, { bev: 0.035 });
    for (const s of [-1, 1]) g.box(0.03, 0.08, 0.17, { p: hp([s * 0.128, 0.2, -0.03]) }, hair, { bev: 0.012 });
    if (S.hairStyle === 'messy') {
      const locks: [number, number, number, number][] = [[-0.08, 0.27, 0.07, 0.35], [-0.02, 0.29, 0.09, -0.2], [0.05, 0.28, 0.08, 0.25], [0.1, 0.26, 0.04, -0.4], [-0.1, 0.27, -0.05, 0.5], [0.08, 0.28, -0.07, -0.5]];
      for (const [x, y, z, rz] of locks) g.box(0.08, 0.06, 0.1, { p: hp([x, y, z]), r: [0.35, 0, rz] }, hair, { bev: 0.025, top: [0.5, 0.6] });
      g.box(0.12, 0.05, 0.06, { p: hp([0.02, 0.245, 0.11]), r: [0.6, 0, -0.25] }, hair, { bev: 0.02, top: [0.6, 0.6] }); // fringe
    }
  }
  // neck
  g.cyl(0.062 * bulk, 0.058 * bulk, 0.14, { p: at('neck', [0, 0.02, 0]) }, { c: shade(S.skin, 0.94), t: T.SKIN, ...b('neck') }, { sides: 10, smooth: true });

  // ================================================================ TORSO
  const cb = b('chest'), sb = b('spine'), hpb = b('hips');
  // chest: a rounded, broad-shouldered shirt torso; tapers to the waist
  g.box(0.46 * wide, 0.36, 0.26 * bulk, { p: at('chest', [0, 0.06, 0]) }, { ...shirt, ...cb }, { bev: 0.09, bot: [0.84, 0.9], top: [1.03, 1] });
  g.box(0.37 * wide, 0.2, 0.225 * bulk, { p: at('spine', [0, 0.05, 0]) }, { ...shirt, ...sb }, { bev: 0.07 });
  // collar points + button line
  for (const s of [-1, 1]) g.box(0.07, 0.05, 0.02, { p: at('chest', [s * 0.045, 0.2, 0.12 * bulk]), r: [0.25, 0, s * 0.5] }, { c: shade(S.shirt, 0.92), t: T.CLOTH, ...cb }, { bev: 0.008 });
  for (const y of [0.13, 0.05, -0.03]) g.box(0.016, 0.016, 0.01, { p: at('chest', [0, y, 0.13 * bulk]) }, { c: '#8a6a40', ...cb }, { bev: 0.005 });
  // vest: two front panels (open in the middle), the back panel, pockets with flaps, piping
  if (S.vest) {
    const vest = { c: S.vest, t: T.CLOTH }, trim = { c: S.vestTrim, t: T.CLOTH };
    for (const s of [-1, 1]) {
      g.box(0.17 * wide, 0.33, 0.03, { p: at('chest', [s * 0.12 * wide, 0.04, 0.128 * bulk]) }, { ...vest, ...cb }, { bev: 0.012, bot: [0.95, 1] });
      g.box(0.025, 0.33, 0.034, { p: at('chest', [s * 0.04 * wide, 0.04, 0.13 * bulk]) }, { ...trim, ...cb }, { bev: 0.008 });
      g.box(0.11, 0.1, 0.25 * bulk, { p: at('chest', [s * 0.2 * wide, 0.12, 0]) }, { ...vest, ...cb }, { bev: 0.035 }); // shoulder yoke
      // pocket + flap + snap
      g.box(0.085, 0.075, 0.016, { p: at('chest', [s * 0.12 * wide, -0.03, 0.148 * bulk]) }, { c: shade(S.vest, 0.92), t: T.CLOTH, ...cb }, { bev: 0.006 });
      g.box(0.09, 0.03, 0.02, { p: at('chest', [s * 0.12 * wide, 0.01, 0.15 * bulk]) }, { ...trim, ...cb }, { bev: 0.006 });
      g.box(0.014, 0.014, 0.008, { p: at('chest', [s * 0.12 * wide, 0.002, 0.162 * bulk]) }, { ...metal(S.buckle), ...cb }, { bev: 0.004 });
    }
    g.box(0.44 * wide, 0.33, 0.03, { p: at('chest', [0, 0.04, -0.128 * bulk]) }, { ...vest, ...cb }, { bev: 0.012 });
    g.box(0.35 * wide, 0.13, 0.215 * bulk + 0.03, { p: at('spine', [0, 0.08, 0]) }, { ...vest, ...sb }, { bev: 0.05 }); // vest bottom over the waist
  }
  // red scarf / bandana round the neck with a knot and a hanging tip
  if (S.scarf) {
    const sc = { c: S.scarf, t: T.CLOTH, ...cb };
    g.cyl(0.11, 0.1, 0.08, { p: at('chest', [0, 0.24, 0.01]) }, sc, { sides: 10, smooth: true });
    g.box(0.12, 0.1, 0.05, { p: at('chest', [-0.02, 0.17, 0.12 * bulk]), r: [0.15, 0, 0.2] }, sc, { bev: 0.02, bot: [0.4, 1] });
    g.box(0.05, 0.05, 0.04, { p: at('chest', [-0.05, 0.22, 0.11 * bulk]) }, { c: shade(S.scarf, 0.85), t: T.CLOTH, ...cb }, { bev: 0.015 });
  }
  // cross strap (shoulder to hip) with a buckle, and a small back bag strap
  if (S.crossStrap) {
    g.box(0.05, 0.6, 0.018, { p: at('chest', [0.0, -0.01, 0.15 * bulk]), r: [0, 0, 0.62] }, { ...leath, ...cb }, { bev: 0.007 });
    g.box(0.05, 0.56, 0.018, { p: at('chest', [0.01, -0.02, -0.15 * bulk]), r: [0, 0, -0.62] }, { ...leath, ...cb }, { bev: 0.007 });
    g.box(0.045, 0.04, 0.012, { p: at('chest', [-0.054, 0.07, 0.163 * bulk]), r: [0, 0, 0.62] }, { ...metal(S.buckle), ...cb }, { bev: 0.006 });
  }
  // ================================================================ HIPS: trousers, big belt, buckle, pouches
  g.box(0.39 * wide, 0.2, 0.235 * bulk, { p: at('hips', [0, -0.03, 0]) }, { ...pants, ...hpb }, { bev: 0.07, bot: [0.95, 0.95] });
  g.box(0.41 * wide, 0.065, 0.255 * bulk, { p: at('hips', [0, 0.07, 0]) }, { ...leath, ...hpb }, { bev: 0.02 });
  g.box(0.075, 0.06, 0.024, { p: at('hips', [0, 0.07, 0.13 * bulk]) }, { ...metal(S.buckle), ...hpb }, { bev: 0.012 });
  g.box(0.04, 0.028, 0.026, { p: at('hips', [0, 0.07, 0.132 * bulk]) }, { c: S.leather, ...hpb }, { bev: 0.006 });
  const pouchX = [-0.15, 0.15, -0.21].slice(0, S.pouches);
  for (const x of pouchX) {
    const side = Math.abs(x) > 0.18;
    const p: V3 = side ? [x * wide, 0.02, 0.02] : [x * wide, 0.03, 0.135 * bulk];
    g.box(side ? 0.06 : 0.085, 0.1, side ? 0.11 : 0.06, { p: at('hips', p) }, { c: shade(S.leather, 1.08), t: T.LEATHER, ...hpb }, { bev: 0.02 });
    g.box(side ? 0.065 : 0.09, 0.035, side ? 0.115 : 0.065, { p: at('hips', [p[0], p[1] + 0.045, p[2]]) }, { c: shade(S.leather, 0.85), t: T.LEATHER, ...hpb }, { bev: 0.01 });
  }

  // ================================================================ ARMS: capsule upper/fore arms, big hands
  for (const s of [-1, 1] as const) {
    const ua = (s < 0 ? 'uaL' : 'uaR') as BoneName, fa = (s < 0 ? 'faL' : 'faR') as BoneName, hand = (s < 0 ? 'handL' : 'handR') as BoneName;
    const A = S.arm * bulk;
    // shoulder ball + upper arm (shirt sleeve, rolled up above the elbow)
    g.ball(0.095 * A, 0.09 * A, 0.095 * A, { p: at(ua, [s * 0.005, -0.005, 0]) }, { ...shirt, ...b(ua) }, { seg: 10 });
    g.cyl(0.072 * A, 0.085 * A, 0.2, { p: at(ua, [0, -0.1, 0]) }, { ...shirt, ...b(ua) }, { sides: 10, smooth: true });
    const rolled = S.sleeves === 'rolled';
    if (rolled) {
      g.cyl(0.083 * A, 0.083 * A, 0.05, { p: at(ua, [0, -0.205, 0]) }, { c: shade(S.shirt, 0.9), t: T.CLOTH, ...b(ua) }, { sides: 10, smooth: true });
      g.cyl(0.06 * A, 0.066 * A, 0.07, { p: at(ua, [0, -0.255, 0]) }, { ...skin, ...b(ua) }, { sides: 10, smooth: true });
    } else g.cyl(0.066 * A, 0.072 * A, 0.07, { p: at(ua, [0, -0.255, 0]) }, { ...shirt, ...b(ua) }, { sides: 10, smooth: true });
    // elbow + forearm
    g.ball(0.064 * A, 0.064 * A, 0.064 * A, { p: at(fa) }, rolled ? { ...skin, ...b(fa) } : { ...shirt, ...b(fa) }, { seg: 8 });
    g.cyl(0.055 * A, 0.066 * A, 0.22, { p: at(fa, [0, -0.11, 0]) }, rolled ? { ...skin, ...b(fa) } : { ...shirt, ...b(fa) }, { sides: 10, smooth: true });
    // glove cuff / wrist wrap
    if (S.gloves) g.cyl(0.064 * A, 0.062 * A, 0.06, { p: at(fa, [0, -0.215, 0]) }, { c: shade(S.gloves, 0.9), t: T.LEATHER, ...b(fa) }, { sides: 10, smooth: true });
    // hand: palm block + finger block (+ bare finger tips for fingerless gloves) + thumb
    const HK = S.hand, glove = S.gloves ? { c: S.gloves, t: T.LEATHER } : skin;
    g.box(0.1 * HK, 0.09 * HK, 0.065 * HK, { p: at(hand, [0, -0.04, 0]) }, { ...glove, ...b(hand) }, { bev: 0.025 });
    g.box(0.096 * HK, 0.035 * HK, 0.06 * HK, { p: at(hand, [0, -0.093 * HK, 0.006]) }, { ...glove, ...b(hand) }, { bev: 0.012 });
    g.box(0.092 * HK, 0.04 * HK, 0.055 * HK, { p: at(hand, [0, -0.128 * HK, 0.01]) }, S.fingerless ? { ...skin, ...b(hand) } : { ...glove, ...b(hand) }, { bev: 0.016, bot: [0.9, 0.9] });
    g.box(0.034 * HK, 0.06 * HK, 0.038 * HK, { p: at(hand, [s * -0.045 * HK, -0.05, 0.04]), r: [0.35, 0, s * 0.2] }, { ...glove, ...b(hand) }, { bev: 0.012 });
    if (S.gloves) g.box(0.104 * HK, 0.02, 0.07 * HK, { p: at(hand, [0, -0.012, 0]) }, { c: shade(S.gloves, 0.7), t: T.LEATHER, ...b(hand) }, { bev: 0.006 }); // strap
  }

  // ================================================================ LEGS: capsule thighs/shins, knee pads, boots
  for (const s of [-1, 1] as const) {
    const th = (s < 0 ? 'thL' : 'thR') as BoneName, sh = (s < 0 ? 'shinL' : 'shinR') as BoneName, ft = (s < 0 ? 'footL' : 'footR') as BoneName;
    const L = S.leg * bulk, F = S.foot;
    g.ball(0.105 * L, 0.08, 0.11 * L, { p: at(th, [0, -0.02, 0]) }, { ...pants, ...b(th) }, { seg: 10 });
    g.cyl(0.085 * L, 0.105 * L, 0.42, { p: at(th, [0, -0.21, 0]) }, { ...pants, ...b(th) }, { sides: 10, smooth: true });
    // cargo pocket on the outer thigh + seam
    g.box(0.03, 0.13, 0.11, { p: at(th, [s * 0.095 * L, -0.24, 0.005]) }, { c: shade(S.pants, 0.86), t: T.CLOTH, ...b(th) }, { bev: 0.012 });
    g.box(0.035, 0.035, 0.115, { p: at(th, [s * 0.098 * L, -0.18, 0.005]) }, { c: shade(S.pants, 0.75), t: T.CLOTH, ...b(th) }, { bev: 0.01 });
    if (S.patch && s > 0) g.box(0.08, 0.08, 0.02, { p: at(th, [0.01, -0.3, 0.093 * L]), r: [0, 0, 0.18] }, { c: S.patch, t: T.PATCH, ...b(th) }, { bev: 0.008 });
    // knee + shin
    g.ball(0.085 * L, 0.08, 0.088 * L, { p: at(sh, [0, 0.005, 0]) }, { ...pants, ...b(sh) }, { seg: 10 });
    g.cyl(0.08 * L, 0.085 * L, 0.26, { p: at(sh, [0, -0.13, 0]) }, { ...pants, ...b(sh) }, { sides: 10, smooth: true });
    if (S.kneePad) {
      g.box(0.13 * L, 0.13, 0.04, { p: at(sh, [0, 0.0, 0.07 * L]) }, { c: S.kneePad, t: T.LEATHER, ...b(sh) }, { bev: 0.03 });
      g.box(0.15 * L, 0.025, 0.12 * L, { p: at(sh, [0, -0.065, 0.03]) }, { c: shade(S.leather, 0.7), t: T.LEATHER, ...b(sh) }, { bev: 0.008 }); // pad strap
    }
    // boot: chunky shaft with a folded cuff, laces, big toe cap and thick sole
    g.cyl(0.095 * F, 0.1 * F, 0.2, { p: at(sh, [0, -0.31, 0]) }, { c: S.boots, t: T.LEATHER, ...b(sh) }, { sides: 10, smooth: true });
    g.cyl(0.103 * F, 0.103 * F, 0.04, { p: at(sh, [0, -0.205, 0]) }, { c: shade(S.boots, 0.82), t: T.LEATHER, ...b(sh) }, { sides: 10, smooth: true });
    for (const y of [-0.26, -0.31, -0.36]) g.box(0.06, 0.014, 0.016, { p: at(sh, [0, y, 0.095 * F]) }, { c: S.lace, ...b(sh) }, { bev: 0.004 });
    g.box(0.16 * F, 0.1, 0.27 * F, { p: at(ft, [0, 0.005, 0.055]) }, { c: S.boots, t: T.LEATHER, ...b(ft) }, { bev: 0.04, top: [0.9, 0.82] });
    g.ball(0.08 * F, 0.055, 0.07 * F, { p: at(ft, [0, -0.005, 0.17 * F]) }, { c: shade(S.boots, 1.06), t: T.LEATHER, ...b(ft) }, { seg: 8, half: true }); // toe cap
    g.box(0.17 * F, 0.035, 0.3 * F, { p: at(ft, [0, -0.045, 0.06]) }, { c: S.sole, t: T.RUST, ...b(ft) }, { bev: 0.012 });
    g.box(0.06, 0.012, 0.09, { p: at(ft, [0, 0.058, 0.07]) }, { c: S.lace, ...b(ft) }, { bev: 0.004 });
  }
}
