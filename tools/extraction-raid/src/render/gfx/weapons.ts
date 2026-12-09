// WEAPON MODELS built in code, one look per rarity tier (0 common … 4 legendary):
//  • Axe: tapered wooden haft, wrapped grip, bearded steel head; rare+ back spike, epic double bit + runes,
//    legendary gold inlay + glowing edge.
//  • Arrow Thrower (item id 'bow'): crossbow-like stock + short recurve prod, revolving arrow drum, crank wheel.
//  • Stone Thrower: chunky handcrafted wooden body, open hopper full of stones, leather bindings, iron bands
//    and rivets, two-handed grips, a launch tube, and decorative WOODEN GEAR WHEELS underneath + a side lever
//    that move when it fires (separate parts so they can animate).
// Local space: grip at the origin. Axe: +Y up the handle; Arrow / Stone Thrower: +Z forward (muzzle).
import { Geo, type V3, shade } from './geo';
import { T } from './atlas';

export type WeaponId = 'axe' | 'bow' | 'stone_shooter' | 'hammer' | 'cleaver' | 'akr47' | 'arx4' | 'sr98';
/** v1.237.0: every firearm (item id = weapon model id) */
export const GUN_IDS: WeaponId[] = ['akr47', 'arx4', 'sr98'];
export interface WeaponParts { body: Geo; spin?: Geo; lever?: Geo }

const TIER = {
  wood: ['#b0825a', '#8a5a34', '#6a4226', '#4a2e1c', '#5a2016'],
  grip: ['#5a4030', '#3f6b3a', '#2f5f9a', '#5a2f8a', '#8a2020'],
  metal: ['#8f877c', '#9aa0a6', '#b4bfcb', '#a4a8c8', '#d8d0b8'],
  trim: ['#6e665c', '#7d8389', '#c9d2dc', '#c0c4e0', '#e0b040'],
  glow: ['#ffffff', '#7dff8a', '#6cb4ff', '#c78cff', '#ffcf5a'],
};

export function buildWeapon(id: WeaponId, tier: number): WeaponParts {
  tier = Math.max(0, Math.min(4, tier | 0));
  if (id === 'axe') return { body: axe(tier) };
  if (id === 'hammer') return { body: hammer(tier) };
  if (id === 'cleaver') return { body: cleaver(tier) };
  if (id === 'bow') return arrowThrower(tier);
  if (id === 'akr47') return akr47(tier);
  if (id === 'arx4') return arx4(tier);
  if (id === 'sr98') return sr98(tier);
  return thrower(tier);
}

// ---------------------------------------------------------------- AXE
function axe(t: number) {
  const g = new Geo(), wood = TIER.wood[t], grip = TIER.grip[t], metal = TIER.metal[t], trim = TIER.trim[t];
  g.box(0.042, 0.74, 0.038, { p: [0, 0.24, 0] }, { c: wood, t: T.WOOD, uv: [1, 3] }, { bev: 0.012, top: [0.85, 0.85] });
  g.box(0.05, 0.2, 0.046, { p: [0, -0.02, 0] }, { c: grip, t: T.WRAP, uv: [1, 2] }, { bev: 0.012 });
  g.box(0.056, 0.035, 0.05, { p: [0, -0.14, 0] }, { c: trim, t: T.METAL }, { bev: 0.012 }); // pommel cap
  if (t >= 1) g.box(0.052, 0.025, 0.048, { p: [0, 0.09, 0] }, { c: trim, t: T.METAL }, { bev: 0.008 });
  // head: socket + bearded blade (outline in z/y, thickness along x)
  const hy = 0.54;
  g.box(0.07, 0.13, 0.075, { p: [0, hy, -0.005] }, { c: shade(metal, 0.85), t: t ? T.METAL : T.RUST }, { bev: 0.015 });
  const blade: [number, number][] = [[0.03, 0.06], [0.12, 0.1], [0.2, 0.14], [0.235, 0.07], [0.24, -0.03], [0.22, -0.11], [0.17, -0.13], [0.11, -0.05], [0.03, -0.045]];
  g.extrude(blade, 0.022, { p: [0, hy, 0], r: [0, -Math.PI / 2, 0] }, { c: metal, t: t ? T.METAL : T.RUST }, { bev: 0.006 });
  // sharpened edge: lighter band along the front
  const edge: [number, number][] = [[0.2, 0.135], [0.232, 0.07], [0.238, -0.03], [0.218, -0.105], [0.198, -0.095], [0.214, -0.03], [0.208, 0.065], [0.182, 0.12]];
  g.extrude(edge, 0.026, { p: [0, hy, 0], r: [0, -Math.PI / 2, 0] }, { c: t >= 4 ? '#ffdf8a' : shade(metal, 1.25), t: t >= 4 ? T.GLOW : T.METAL }, { sharp: true });
  if (t >= 2) g.cyl(0.03, 0, 0.12, { p: [0, hy, -0.1], r: [-Math.PI / 2, 0, 0] }, { c: trim, t: T.METAL }, { sides: 6 }); // back spike
  if (t >= 3) {
    const back: [number, number][] = [[-0.03, 0.05], [-0.13, 0.11], [-0.16, 0.0], [-0.13, -0.1], [-0.03, -0.045]];
    g.extrude(back, 0.02, { p: [0, hy, 0], r: [0, -Math.PI / 2, 0] }, { c: metal, t: T.METAL }, { bev: 0.005 });
    for (const y of [0.0, 0.05, 0.1]) g.box(0.03, 0.012, 0.006, { p: [0.014, hy - 0.02 + y * 0.5, 0.12] }, { c: TIER.glow[t], t: T.GLOW }, { bev: 0.002 });
  }
  if (t >= 4) {
    g.box(0.074, 0.02, 0.08, { p: [0, hy + 0.07, -0.005] }, { c: '#e0b040', t: T.METAL }, { bev: 0.006 });
    g.ball(0.016, 0.016, 0.016, { p: [0.037, hy, 0.02] }, { c: '#ff6a3a', t: T.GLOW }, { seg: 6 });
  }
  return g;
}

// ---------------------------------------------------------------- HEAVY INDUSTRIAL HAMMER (The Foreman's, v1.164.0)
// Long copper-brown haft with two leather grip wraps, a blue-grey pommel; a heavy octagonal steel head across the
// haft (+Z / −Z striking faces) with a yellow hazard sleeve + black stripes, thick end caps, rings and bolts.
// Rarity: brighter steel, light trim rings (rare+), glowing stripe (epic+), gold rings + bolts (legendary).
export const HAMMER_HEAD_Y = 0.94;
function hammer(t: number) {
  const g = new Geo(), HY = HAMMER_HEAD_Y;
  const steel = ['#5c6168', '#62686f', '#6b727b', '#6c6f86', '#70747c'][t], cap = ['#7d8188', '#858a91', '#8f969e', '#8d90a8', '#9a9688'][t];
  const ring = t >= 4 ? '#e0b040' : t >= 2 ? TIER.trim[t] : '#43474d', yel = '#f2b21c', blk = '#26282b';
  const wrap = t >= 1 ? TIER.grip[t] : '#6a3e22';
  // haft + grips + pommel
  g.cyl(0.026, 0.03, 0.98, { p: [0, 0.32, 0] }, { c: '#9a5a32', t: T.WOOD, uv: [1, 3] }, { sides: 8 });
  g.cyl(0.036, 0.036, 0.28, { p: [0, -0.01, 0] }, { c: wrap, t: T.WRAP, uv: [1, 3] }, { sides: 8 });
  g.cyl(0.035, 0.035, 0.16, { p: [0, 0.44, 0] }, { c: shade(wrap, 0.9), t: T.WRAP, uv: [1, 2] }, { sides: 8 });
  for (const y of [-0.155, 0.135, 0.355, 0.525]) g.cyl(0.039, 0.039, 0.022, { p: [0, y, 0] }, { c: '#3b2a1e', t: T.LEATHER }, { sides: 8 });
  g.cyl(0.05, 0.044, 0.075, { p: [0, -0.205, 0] }, { c: '#5f6f80', t: T.METAL }, { sides: 8 });
  g.ball(0.042, 0.03, 0.042, { p: [0, -0.245, 0] }, { c: '#4e5c6a', t: T.METAL }, { seg: 8 });
  // collar + socket straps up into the head
  g.cyl(0.056, 0.046, 0.1, { p: [0, 0.77, 0] }, { c: steel, t: T.METAL }, { sides: 8 });
  for (const s of [-1, 1]) g.box(0.018, 0.16, 0.06, { p: [s * 0.045, 0.79, 0] }, { c: shade(steel, 0.85), t: T.RIVET }, { bev: 0.006 });
  // head core (octagon along Z), hazard sleeve, black stripes — big and chunky (K = head scale)
  const K = 1.32;
  g.cyl(0.112 * K, 0.112 * K, 0.34 * K, { p: [0, HY, 0], r: [Math.PI / 2, 0, 0] }, { c: steel, t: t ? T.METAL : T.RUST }, { sides: 8 });
  g.box(0.236 * K, 0.236 * K, 0.19 * K, { p: [0, HY, 0] }, { c: yel, t: T.PLAIN }, { bev: 0.03 * K });
  const sx0 = 0.118 * K + 0.0015;
  for (const sx of [-1, 1]) for (const z of [-0.055, 0, 0.055]) g.box(0.004, 0.034 * K, 0.1 * K, { p: [sx * sx0, HY, z * K], r: [0.75, 0, 0] }, { c: blk, t: T.PLAIN }, { bev: 0.001 });
  for (const z of [-0.055, 0, 0.055]) g.box(0.034 * K, 0.004, 0.1 * K, { p: [0, HY + sx0, z * K], r: [0, 0.75, 0] }, { c: blk, t: T.PLAIN }, { bev: 0.001 });
  if (t >= 3) for (const z of [-0.097, 0.097]) g.box(0.24 * K, 0.24 * K, 0.008, { p: [0, HY, z * K] }, { c: TIER.glow[t], t: T.GLOW }, { bev: 0.03 * K });
  // rings, thick end caps, striking faces, bolts
  for (const s of [-1, 1]) {
    g.cyl(0.126 * K, 0.126 * K, 0.028 * K, { p: [0, HY, s * 0.112 * K], r: [Math.PI / 2, 0, 0] }, { c: ring, t: T.METAL }, { sides: 8 });
    g.cyl(0.142 * K, 0.142 * K, 0.08 * K, { p: [0, HY, s * 0.17 * K], r: [Math.PI / 2, 0, 0] }, { c: cap, t: t ? T.METAL : T.RUST }, { sides: 8 });
    g.cyl(0.142 * K, 0.118 * K, 0.04 * K, { p: [0, HY, s * 0.23 * K], r: [s * Math.PI / 2, 0, 0] }, { c: shade(cap, 0.92), t: T.METAL }, { sides: 8 });
    for (let k = 0; k < 4; k++) { const a = Math.PI / 8 + (k * Math.PI) / 2;
      g.ball(0.017 * K, 0.017 * K, 0.017 * K, { p: [Math.cos(a) * 0.137 * K, HY + Math.sin(a) * 0.137 * K, s * 0.17 * K] }, { c: t >= 4 ? '#ffd36a' : '#3e4248', t: T.METAL }, { seg: 6 }); }
  }
  if (t >= 4) g.ball(0.022, 0.022, 0.012, { p: [sx0 + 0.004, HY + 0.09, 0], r: [0, Math.PI / 2, 0] }, { c: '#ff6a3a', t: T.GLOW }, { seg: 6 });
  return g;
}

// ---------------------------------------------------------------- THE BUTCHER'S CLEAVER (v1.175.0, boss-only)
// An oversized rectangular blade (thickness along X, height up Y, edge toward +Z), a pierced hole near the spine,
// a bolster and a riveted wooden handle; frost on the spine, a bright honed edge.
function cleaver(t: number) {
  const g = new Geo(), steel = ['#9aa3ab', '#a2abb3', '#b0bac4', '#a8acc6', '#c4bca4'][t], dark = '#5a6270', ice = '#d8f2ff';
  g.cyl(0.03, 0.034, 0.34, { p: [0, 0.1, 0] }, { c: '#6a4226', t: T.WOOD, uv: [1, 3] }, { sides: 8 }); // handle
  for (const y of [0.02, 0.16]) g.ball(0.012, 0.012, 0.012, { p: [0.032, y, 0] }, { c: '#c9ccd0', t: T.METAL }, { seg: 6 });
  g.ball(0.04, 0.03, 0.04, { p: [0, -0.08, 0] }, { c: dark, t: T.METAL }, { seg: 8 }); // butt cap
  g.cyl(0.042, 0.036, 0.05, { p: [0, 0.29, 0] }, { c: dark, t: T.METAL }, { sides: 8 }); // bolster
  // the blade: outline in z/y (spine at z −0.04, edge at z 0.3), slightly wider at the bottom like a real cleaver
  const blade: [number, number][] = [[-0.04, 0.3], [-0.045, 0.86], [0.0, 0.9], [0.3, 0.92], [0.33, 0.88], [0.31, 0.34], [0.26, 0.3]];
  g.extrude(blade, 0.024, { p: [0, 0, 0], r: [0, -Math.PI / 2, 0] }, { c: steel, t: T.METAL }, { bev: 0.006 });
  const edge: [number, number][] = [[0.27, 0.31], [0.31, 0.35], [0.33, 0.87], [0.31, 0.9], [0.295, 0.86], [0.285, 0.36]];
  g.extrude(edge, 0.028, { p: [0, 0, 0], r: [0, -Math.PI / 2, 0] }, { c: t >= 4 ? '#ffdf8a' : '#eef4fa', t: t >= 4 ? T.GLOW : T.METAL }, { sharp: true });
  g.cyl(0.028, 0.028, 0.032, { p: [0, 0.8, 0.02], r: [0, 0, Math.PI / 2] }, { c: '#1a1d22' }, { sides: 10 }); // the hole
  g.box(0.03, 0.56, 0.03, { p: [0, 0.6, -0.04] }, { c: ice, t: T.PLAIN }, { bev: 0.01 }); // frost along the spine
  for (const [y, L] of [[0.42, 0.06], [0.58, 0.045], [0.74, 0.07]] as [number, number][]) g.cyl(0.012, 0, L, { p: [0, y, -0.06], r: [Math.PI / 2, 0, 0] }, { c: ice, t: T.PLAIN }, { sides: 5 });
  return g;
}

// ---------------------------------------------------------------- ICE PICK (v1.175.0, permanent tool — not a weapon)
// Mountaineering ice axe: shaft up +Y with a cross-wrapped leather grip, a spike + carabiner ring at the bottom, a
// curved serrated pick toward +Z and a flat adze toward −Z at the top; a little frost.
export function icePick() {
  const g = new Geo(), steel = '#b8c2cc', dark = '#4f5864', lth = '#7a4a2a', ice = '#d8f2ff';
  g.box(0.03, 0.68, 0.042, { p: [0, 0.3, 0] }, { c: '#3f8fcf', t: T.METAL }, { bev: 0.01 }); // blue alloy shaft
  for (let k = 0; k < 7; k++) g.box(0.038, 0.03, 0.05, { p: [0, 0.02 + k * 0.045, 0], r: [0, 0, (k % 2 ? 1 : -1) * 0.35] }, { c: k % 2 ? lth : '#5a3420', t: T.LEATHER }, { bev: 0.008 }); // cross wrap
  g.cyl(0.024, 0, 0.1, { p: [0, -0.08, 0] }, { c: steel, t: T.METAL }, { sides: 6 }); // spike
  g.cyl(0.03, 0.03, 0.012, { p: [0, -0.03, 0.035], r: [0, Math.PI / 2, Math.PI / 2] }, { c: dark, t: T.METAL }, { sides: 12 }); // ring
  g.box(0.05, 0.09, 0.07, { p: [0, 0.66, 0] }, { c: dark, t: T.METAL }, { bev: 0.012 }); // head socket
  const pick: [number, number][] = [[0.02, 0.69], [0.12, 0.66], [0.22, 0.6], [0.3, 0.5], [0.31, 0.47], [0.24, 0.54], [0.13, 0.6], [0.02, 0.63]];
  g.extrude(pick, 0.02, { p: [0, 0, 0], r: [0, -Math.PI / 2, 0] }, { c: steel, t: T.METAL }, { bev: 0.004 });
  for (const [z, y] of [[0.12, 0.6], [0.17, 0.575], [0.22, 0.545]] as [number, number][]) g.cyl(0, 0.008, 0.02, { p: [0, y - 0.01, z] }, { c: steel, t: T.METAL }, { sides: 4 }); // teeth
  const adze: [number, number][] = [[-0.02, 0.69], [-0.14, 0.7], [-0.17, 0.66], [-0.15, 0.63], [-0.02, 0.63]];
  g.extrude(adze, 0.05, { p: [0, 0, 0], r: [0, -Math.PI / 2, 0] }, { c: steel, t: T.METAL }, { bev: 0.006 });
  g.box(0.06, 0.012, 0.1, { p: [0, 0.715, 0] }, { c: ice, t: T.PLAIN }, { bev: 0.004 }); // frost on top
  g.cyl(0.008, 0, 0.04, { p: [0, 0.6, 0.06] }, { c: ice, t: T.PLAIN }, { sides: 5 });
  return g;
}

// ---------------------------------------------------------------- ARROW THROWER (fictional, handcrafted crossbow-ish)
// Wooden stock along +Z, a short recurve "prod" across the front with its string cocked back, an arrow groove on
// top and a REVOLVING DRUM of arrows above the stock (spin: turns one notch per shot, around Z) + a side crank
// wheel (lever: whirls when firing, around X). Same grips as the Stone Thrower (rear pistol grip + front peg).
function arrowThrower(t: number): WeaponParts {
  const g = new Geo(), wood = TIER.wood[t], dark = shade(wood, 0.7), strap = t === 0 ? '#5a4030' : TIER.grip[t];
  const iron = t >= 4 ? '#e0b040' : t >= 2 ? TIER.metal[t] : '#7a7066', ironT = t >= 2 ? T.METAL : T.RUST, trim = TIER.trim[t];
  // stock + butt + groove rail
  g.box(0.075, 0.085, 0.6, { p: [0, 0.075, 0.12] }, { c: wood, t: T.PLANK, uv: [1, 1] }, { bev: 0.02, top: [0.9, 0.9] });
  g.box(0.1, 0.15, 0.09, { p: [0, 0.055, -0.19], r: [0.12, 0, 0] }, { c: dark, t: T.WOOD }, { bev: 0.025 });
  g.box(0.03, 0.014, 0.5, { p: [0, 0.122, 0.17] }, { c: shade(dark, 0.8), t: T.WOOD }, { bev: 0.004 });
  for (const s of [-1, 1]) g.box(0.012, 0.02, 0.5, { p: [s * 0.022, 0.125, 0.17] }, { c: iron, t: ironT }, { bev: 0.004 }); // groove edges
  // front block + prod (recurve limbs across X, swept back, metal tips)
  g.box(0.11, 0.1, 0.07, { p: [0, 0.085, 0.44] }, { c: dark, t: T.WOOD }, { bev: 0.02 });
  const limb = (s: 1 | -1): V3[] => [[s * 0.04, 0.1, 0.44], [s * 0.13, 0.1, 0.43], [s * 0.22, 0.1, 0.395], [s * 0.29, 0.1, 0.35], [s * 0.325, 0.1, 0.335], [s * 0.345, 0.1, 0.35]];
  for (const s of [-1, 1] as const) {
    g.tube(limb(s), [0.024, 0.021, 0.017, 0.013, 0.011, 0.009], {}, { c: shade(wood, 1.12), t: T.WOOD, uv: [1, 2] });
    g.box(0.028, 0.028, 0.03, { p: [s * 0.335, 0.1, 0.34] }, { c: t >= 4 ? '#e0b040' : trim, t: T.METAL }, { bev: 0.006 });
    g.tube([[s * 0.33, 0.1, 0.335], [s * 0.15, 0.115, 0.17], [0, 0.125, 0.07]], [0.0045, 0.0045, 0.0045], {}, { c: '#e8e2d0', t: T.PLAIN }, { sides: 4 }); // cocked string
    g.box(0.016, 0.06, 0.02, { p: [s * 0.06, 0.1, 0.44] }, { c: strap, t: T.LEATHER }, { bev: 0.005 }); // limb lashing
    if (t >= 4) g.box(0.06, 0.012, 0.006, { p: [s * 0.2, 0.125, 0.395], r: [0, s * 0.35, 0] }, { c: TIER.glow[t], t: T.GLOW }, { bev: 0.002 });
  }
  g.box(0.05, 0.03, 0.03, { p: [0, 0.13, 0.065] }, { c: iron, t: ironT }, { bev: 0.006 }); // string catch
  // drum bracket (the drum itself spins) + front sight
  for (const z of [0.09, 0.27]) g.box(0.02, 0.07, 0.02, { p: [0, 0.155, z] }, { c: iron, t: ironT }, { bev: 0.005 });
  g.box(0.012, 0.035, 0.012, { p: [0, 0.155, 0.47] }, { c: iron, t: ironT }, { bev: 0.003 });
  // leather bindings, iron bands + rivets
  for (const z of [-0.08, 0.2]) g.box(0.085, 0.1, 0.026, { p: [0, 0.075, z] }, { c: strap, t: T.LEATHER }, { bev: 0.008 });
  for (const s of [-1, 1]) for (const z of [0.0, 0.36]) {
    g.box(0.01, 0.075, 0.05, { p: [s * 0.04, 0.075, z] }, { c: iron, t: ironT }, { bev: 0.003 });
    g.ball(0.008, 0.008, 0.008, { p: [s * 0.046, 0.075, z] }, { c: shade(iron, 1.2), t: T.METAL }, { seg: 5 });
  }
  // grips: rear pistol grip + trigger guard, front peg
  g.box(0.042, 0.14, 0.055, { p: [0, -0.05, -0.02], r: [-0.28, 0, 0] }, { c: dark, t: T.WRAP, uv: [1, 2] }, { bev: 0.014 });
  g.box(0.012, 0.012, 0.07, { p: [0, -0.02, 0.05] }, { c: iron, t: ironT }, { bev: 0.003 });
  g.cyl(0.021, 0.025, 0.12, { p: [0, -0.04, 0.27] }, { c: wood, t: T.WOOD }, { sides: 8 });
  g.ball(0.028, 0.02, 0.028, { p: [0, -0.105, 0.27] }, { c: iron, t: ironT }, { seg: 6 });
  g.box(0.03, 0.03, 0.03, { p: [0.05, 0.06, 0.02] }, { c: iron, t: ironT }, { bev: 0.006 }); // crank hub
  // rarity details
  if (t >= 1) g.box(0.012, 0.06, 0.05, { p: [-0.05, 0.06, -0.19] }, { c: TIER.grip[t], t: T.CLOTH }, { bev: 0.004 }); // painted badge
  if (t >= 3) for (const z of [0.12, 0.3]) g.box(0.082, 0.01, 0.03, { p: [0, 0.112, z] }, { c: '#c0c4e0', t: T.METAL }, { bev: 0.003 });
  if (t >= 4) g.ball(0.02, 0.02, 0.014, { p: [0, 0.09, 0.478] }, { c: '#ff6a3a', t: T.GLOW }, { seg: 6 });

  // ---- SPIN: revolving drum of 6 arrows (axis = Z through the origin)
  const spin = new Geo(), L = 0.16;
  spin.cyl(0.03, 0.03, L, { r: [Math.PI / 2, 0, 0] }, { c: shade(wood, 1.05), t: T.WOOD }, { sides: 8 });
  for (const z of [-L / 2, L / 2]) {
    spin.cyl(0.058, 0.058, 0.016, { p: [0, 0, z], r: [Math.PI / 2, 0, 0] }, { c: iron, t: ironT }, { sides: 12 });
    if (t >= 4) spin.cyl(0.06, 0.06, 0.006, { p: [0, 0, z + Math.sign(z) * 0.01], r: [Math.PI / 2, 0, 0] }, { c: '#ffcf5a', t: T.GLOW }, { sides: 12 });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, x = Math.cos(a) * 0.043, y = Math.sin(a) * 0.043;
    spin.cyl(0.006, 0.006, L + 0.06, { p: [x, y, 0.01], r: [Math.PI / 2, 0, 0] }, { c: '#d6b37a', t: T.WOOD }, { sides: 4 });
    spin.cyl(0.011, 0, 0.03, { p: [x, y, L / 2 + 0.055], r: [Math.PI / 2, 0, 0] }, { c: '#7d848b', t: T.METAL }, { sides: 4 });
    spin.box(0.004, 0.022, 0.03, { p: [x, y, -L / 2 - 0.025], r: [0, 0, a] }, { c: '#f1f1f1', t: T.PLAIN });
  }
  // ---- LEVER: side crank wheel with a handle (axis = X through the origin)
  const lever = new Geo();
  lever.cyl(0.045, 0.045, 0.014, { r: [0, 0, Math.PI / 2] }, { c: shade(wood, 1.08), t: T.WOOD }, { sides: 10 });
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; lever.box(0.016, 0.016, 0.016, { p: [0, Math.cos(a) * 0.05, Math.sin(a) * 0.05], r: [a, 0, 0] }, { c: dark, t: T.WOOD }, { bev: 0.004 }); }
  lever.box(0.01, 0.012, 0.06, { p: [0.012, 0, 0.03] }, { c: iron, t: ironT }, { bev: 0.003 });
  lever.cyl(0.009, 0.009, 0.035, { p: [0.03, 0, 0.058], r: [0, 0, Math.PI / 2] }, { c: dark, t: T.WOOD }, { sides: 6 });
  return { body: g, spin, lever };
}

// ---------------------------------------------------------------- STONE THROWER (fictional, handcrafted)
function thrower(t: number): WeaponParts {
  const g = new Geo(), wood = TIER.wood[t], dark = shade(wood, 0.72), strap = t === 0 ? '#5a4030' : TIER.grip[t];
  const iron = t >= 4 ? '#e0b040' : t >= 2 ? TIER.metal[t] : '#7a7066';
  const ironT = t >= 2 ? T.METAL : T.RUST;
  // chunky body (stock) along +Z
  g.box(0.13, 0.15, 0.52, { p: [0, 0.085, 0.12] }, { c: wood, t: T.PLANK, uv: [1, 1] }, { bev: 0.03 });
  g.box(0.15, 0.19, 0.07, { p: [0, 0.075, -0.16] }, { c: dark, t: T.WOOD }, { bev: 0.03 }); // butt block
  g.box(0.11, 0.05, 0.4, { p: [0, -0.005, 0.12] }, { c: dark, t: T.WOOD }, { bev: 0.015 }); // keel
  // launch tube at the front with iron bands
  g.cyl(0.058, 0.064, 0.2, { p: [0, 0.1, 0.46], r: [Math.PI / 2, 0, 0] }, { c: wood, t: T.WOOD }, { sides: 10 });
  g.cyl(0.03, 0.03, 0.205, { p: [0, 0.1, 0.46], r: [Math.PI / 2, 0, 0] }, { c: '#15110d' }, { sides: 8 }); // bore
  for (const z of [0.38, 0.555]) g.cyl(0.07, 0.07, 0.025, { p: [0, 0.1, z], r: [Math.PI / 2, 0, 0] }, { c: iron, t: ironT }, { sides: 10 });
  // open hopper on top, full of stones
  const hy = 0.2, hz = 0.1, hw = 0.12, hd = 0.17, hh = 0.09;
  for (const s of [-1, 1]) {
    g.box(0.016, hh, hd, { p: [s * hw / 2, hy, hz], r: [0, 0, s * 0.18] }, { c: wood, t: T.PLANK }, { bev: 0.005 });
    g.box(hw + 0.02, hh, 0.016, { p: [0, hy, hz + s * hd / 2], r: [s * -0.18, 0, 0] }, { c: wood, t: T.PLANK }, { bev: 0.005 });
  }
  for (const s of [-1, 1]) { // iron rim around the open top
    g.box(0.018, 0.018, hd + 0.04, { p: [s * (hw / 2 + 0.008), hy + hh / 2, hz] }, { c: iron, t: ironT }, { bev: 0.005 });
    g.box(hw + 0.05, 0.018, 0.018, { p: [0, hy + hh / 2, hz + s * (hd / 2 + 0.008)] }, { c: iron, t: ironT }, { bev: 0.005 });
  }
  const stones: V3[] = [[-0.03, hy + 0.03, hz - 0.04], [0.025, hy + 0.035, hz - 0.02], [-0.01, hy + 0.04, hz + 0.03], [0.03, hy + 0.03, hz + 0.05], [-0.035, hy + 0.035, hz + 0.055], [0.0, hy + 0.055, hz + 0.005]];
  stones.forEach((p, i) => g.ball(0.028 + (i % 3) * 0.004, 0.022 + (i % 2) * 0.005, 0.027, { p, r: [i, i * 2, 0] }, { c: ['#8d8d86', '#7a776f', '#9a958a'][i % 3], t: T.STONE }, { seg: 5, smooth: false }));
  // leather bindings around the body
  for (const z of [-0.07, 0.07, 0.26]) g.box(0.145, 0.165, 0.028, { p: [0, 0.085, z] }, { c: strap, t: T.LEATHER }, { bev: 0.01 });
  // iron corner plates + rivets
  for (const s of [-1, 1]) for (const z of [-0.1, 0.33]) {
    g.box(0.012, 0.13, 0.06, { p: [s * 0.068, 0.085, z] }, { c: iron, t: ironT }, { bev: 0.004 });
    for (const y of [0.04, 0.13]) g.ball(0.009, 0.009, 0.009, { p: [s * 0.075, y, z] }, { c: shade(iron, 1.2), t: T.METAL }, { seg: 5 });
  }
  // grips: rear pistol grip (right hand) + front peg (left hand)
  g.box(0.045, 0.14, 0.055, { p: [0, -0.05, -0.02], r: [-0.28, 0, 0] }, { c: dark, t: T.WRAP, uv: [1, 2] }, { bev: 0.014 });
  g.cyl(0.022, 0.026, 0.12, { p: [0, -0.06, 0.27] }, { c: wood, t: T.WOOD }, { sides: 8 });
  g.ball(0.03, 0.022, 0.03, { p: [0, -0.125, 0.27] }, { c: iron, t: ironT }, { seg: 6 });
  // axle housing for the gear wheels (the wheels themselves spin)
  g.box(0.15, 0.025, 0.025, { p: [0, -0.02, 0.06] }, { c: iron, t: ironT }, { bev: 0.006 });
  g.box(0.15, 0.025, 0.025, { p: [0, -0.02, 0.17] }, { c: iron, t: ironT }, { bev: 0.006 });
  // rarity details
  if (t >= 1) g.box(0.05, 0.09, 0.012, { p: [0, 0.09, -0.198] }, { c: TIER.grip[t], t: T.CLOTH }, { bev: 0.004 }); // painted badge
  if (t >= 3) for (const z of [0.0, 0.18]) g.box(0.134, 0.012, 0.05, { p: [0, 0.165, z] }, { c: '#c0c4e0', t: T.METAL }, { bev: 0.003 });
  if (t >= 4) {
    g.ball(0.022, 0.022, 0.014, { p: [0, hy, hz + hd / 2 + 0.02] }, { c: '#ff6a3a', t: T.GLOW }, { seg: 6 });
    for (const z of [0.38, 0.555]) g.cyl(0.072, 0.072, 0.01, { p: [0, 0.1, z + 0.016], r: [Math.PI / 2, 0, 0] }, { c: '#ffcf5a', t: T.GLOW }, { sides: 10 });
  }
  // ---- SPIN: two wooden gear wheels under the body (rotate around X when firing)
  const spin = new Geo();
  for (const z of [0.06, 0.17]) {
    spin.cyl(0.055, 0.055, 0.03, { p: [0, 0, z - 0.115], r: [0, 0, Math.PI / 2] }, { c: shade(wood, 1.08), t: T.WOOD }, { sides: 10 });
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; spin.box(0.032, 0.02, 0.022, { p: [0, Math.cos(a) * 0.062, z - 0.115 + Math.sin(a) * 0.062], r: [a, 0, 0] }, { c: dark, t: T.WOOD }, { bev: 0.005 }); }
    spin.cyl(0.016, 0.016, 0.034, { p: [0, 0, z - 0.115], r: [0, 0, Math.PI / 2] }, { c: iron, t: ironT }, { sides: 6 });
  }
  // ---- LEVER: side crank arm (snaps when firing)
  const lever = new Geo();
  lever.box(0.016, 0.11, 0.02, { p: [0, 0.045, 0] }, { c: iron, t: ironT }, { bev: 0.004 });
  lever.ball(0.02, 0.02, 0.02, { p: [0.01, 0.1, 0] }, { c: dark, t: T.WOOD }, { seg: 6 });
  return { body: g, spin, lever };
}
// ---------------------------------------------------------------- AKR-47 (Dec 2026, TEST — our own fictional rifle)
// AK-style silhouette in our cartoon look: dark steel receiver, warm wooden stock / pistol grip / handguard, a gas tube
// over the barrel, front sight post, and a CURVED magazine (the `lever` part, so it can drop out on a reload).
// Grip at the origin, +Z = muzzle, bore at y 0.075. Rarity = attachments: 1 sling, 2 + vertical foregrip,
// 3 + muzzle brake + top rail, 4 (legendary) + red-dot sight, gold trims and a glow strip.
export const AKR_SIGHT_Y = 0.178; // centre of the red dot (aimed pose lines this up with the eye)
export const AKR_IRON_Y = 0.15; // top of the iron sights (rarities without the red dot)
function akr47(t: number): WeaponParts {
  const g = new Geo(), wood = ['#b06a34', '#a85f2e', '#9a542a', '#7a3f26', '#8a3a1e'][t], dwood = shade(wood, 0.72);
  const steel = ['#4c5056', '#4a5058', '#465260', '#4a4a62', '#3c3c42'][t], dsteel = shade(steel, 0.7), hi = shade(steel, 1.35);
  const trim = t >= 4 ? '#e0b040' : TIER.trim[t], strap = TIER.grip[t];
  // receiver + dust cover + rear trunnion
  g.box(0.052, 0.085, 0.3, { p: [0, 0.07, 0.05] }, { c: steel, t: T.METAL }, { bev: 0.012 });
  g.box(0.047, 0.032, 0.27, { p: [0, 0.124, 0.04] }, { c: hi, t: T.METAL }, { bev: 0.014, top: [0.85, 0.95] });
  g.box(0.012, 0.014, 0.05, { p: [0.032, 0.09, 0.1] }, { c: dsteel, t: T.METAL }, { bev: 0.004 }); // charging handle
  g.box(0.006, 0.05, 0.08, { p: [0.029, 0.07, -0.02] }, { c: dsteel, t: T.METAL }, { bev: 0.002 }); // selector
  // pistol grip + trigger + guard
  g.box(0.042, 0.13, 0.055, { p: [0, -0.035, -0.02], r: [-0.32, 0, 0] }, { c: dwood, t: T.WOOD, uv: [1, 2] }, { bev: 0.014 });
  g.box(0.008, 0.035, 0.012, { p: [0, 0.005, 0.035], r: [0.25, 0, 0] }, { c: dsteel, t: T.METAL }, { bev: 0.003 });
  g.box(0.012, 0.01, 0.085, { p: [0, -0.012, 0.04] }, { c: dsteel, t: T.METAL }, { bev: 0.003 });
  // wooden stock (profile in z/y, grain runs along it) + rubber butt plate
  const stock: [number, number][] = [[-0.09, 0.115], [-0.26, 0.1], [-0.43, 0.088], [-0.44, -0.045], [-0.41, -0.06], [-0.24, 0.0], [-0.1, 0.03]];
  g.extrude(stock, 0.044, { p: [0, 0, 0], r: [0, -Math.PI / 2, 0] }, { c: wood, t: T.WOOD }, { bev: 0.01 });
  g.box(0.05, 0.145, 0.018, { p: [0, 0.022, -0.445], r: [0.08, 0, 0] }, { c: '#2a2a2c', t: T.LEATHER }, { bev: 0.006 });
  // handguard (lower + upper wood), gas tube, barrel, front sight, muzzle
  g.box(0.056, 0.05, 0.2, { p: [0, 0.058, 0.3] }, { c: wood, t: T.WOOD }, { bev: 0.016 });
  g.box(0.046, 0.03, 0.16, { p: [0, 0.112, 0.3] }, { c: wood, t: T.WOOD }, { bev: 0.012 });
  for (const z of [0.205, 0.398]) g.box(0.06, 0.07, 0.016, { p: [0, 0.075, z] }, { c: t >= 4 ? trim : dsteel, t: T.METAL }, { bev: 0.004 }); // retainers
  g.cyl(0.011, 0.011, 0.25, { p: [0, 0.13, 0.33], r: [Math.PI / 2, 0, 0] }, { c: steel, t: T.METAL }, { sides: 8 });
  g.cyl(0.012, 0.011, 0.34, { p: [0, 0.075, 0.55], r: [Math.PI / 2, 0, 0] }, { c: dsteel, t: T.METAL }, { sides: 8 });
  g.box(0.022, 0.04, 0.032, { p: [0, 0.098, 0.61] }, { c: steel, t: T.METAL }, { bev: 0.006 }); // front sight block
  g.box(0.005, 0.03, 0.005, { p: [0, 0.13, 0.615] }, { c: dsteel, t: T.METAL });
  g.box(0.032, 0.018, 0.04, { p: [0, 0.142, 0.19] }, { c: steel, t: T.METAL }, { bev: 0.005 }); // rear sight
  if (t >= 3) { // muzzle brake with ports + top rail with ribs
    g.cyl(0.021, 0.021, 0.075, { p: [0, 0.075, 0.74], r: [Math.PI / 2, 0, 0] }, { c: dsteel, t: T.METAL }, { sides: 8 });
    for (const z of [0.725, 0.755]) for (const s of [-1, 1]) g.box(0.006, 0.012, 0.014, { p: [s * 0.02, 0.075, z] }, { c: '#15161a' });
    g.box(0.03, 0.012, 0.2, { p: [0, 0.146, 0.03] }, { c: dsteel, t: T.METAL }, { bev: 0.003 });
    for (let k = 0; k < 7; k++) g.box(0.034, 0.006, 0.01, { p: [0, 0.153, -0.05 + k * 0.027] }, { c: steel, t: T.METAL }, { bev: 0.002 });
  } else g.cyl(0.016, 0.015, 0.05, { p: [0, 0.075, 0.735], r: [Math.PI / 2, 0, 0] }, { c: dsteel, t: T.METAL }, { sides: 8 });
  if (t >= 1) { // sling: swivels + a strap hanging under the gun
    for (const [y, z] of [[-0.05, -0.36], [0.03, 0.4]] as [number, number][]) g.box(0.01, 0.02, 0.02, { p: [-0.03, y, z] }, { c: dsteel, t: T.METAL }, { bev: 0.003 });
    g.tube([[-0.034, -0.05, -0.36], [-0.036, -0.13, -0.12], [-0.036, -0.12, 0.15], [-0.034, 0.03, 0.4]], [0.007, 0.007, 0.007, 0.007], {}, { c: strap, t: T.CLOTH }, { sides: 4 });
  }
  if (t >= 2) { // vertical foregrip
    g.cyl(0.019, 0.017, 0.095, { p: [0, -0.012, 0.32] }, { c: '#2c2d31', t: T.WRAP }, { sides: 8 });
    g.box(0.03, 0.012, 0.04, { p: [0, 0.03, 0.32] }, { c: dsteel, t: T.METAL }, { bev: 0.003 });
  }
  if (t >= 4) { // red dot sight on the rail, gold trims, a glowing strip on the handguard
    g.box(0.034, 0.016, 0.06, { p: [0, 0.16, 0.06] }, { c: '#26272b', t: T.METAL }, { bev: 0.004 });
    // an OPEN tube (ring of slats, so you look through it when aiming), gold rims, and the red dot floating in the middle
    for (let k = 0; k < 10; k++) { const an = (k / 10) * Math.PI * 2, R = 0.029;
      g.box(0.019, 0.006, 0.07, { p: [Math.cos(an) * R, AKR_SIGHT_Y + Math.sin(an) * R, 0.06], r: [0, 0, an + Math.PI / 2] }, { c: '#2c2d33', t: T.METAL }, { bev: 0.002 });
      for (const z of [0.024, 0.096]) g.box(0.02, 0.007, 0.008, { p: [Math.cos(an) * (R + 0.003), AKR_SIGHT_Y + Math.sin(an) * (R + 0.003), z], r: [0, 0, an + Math.PI / 2] }, { c: trim, t: T.METAL }, { bev: 0.002 }); }
    g.box(0.008, 0.026, 0.05, { p: [0, AKR_SIGHT_Y - 0.023, 0.06] }, { c: '#26272b', t: T.METAL }, { bev: 0.002 }); // mount under the tube
    g.ball(0.0035, 0.0035, 0.001, { p: [0, AKR_SIGHT_Y, 0.096] }, { c: '#ff2a2a', t: T.GLOW }, { seg: 6 });
    g.box(0.006, 0.006, 0.15, { p: [0.029, 0.06, 0.3] }, { c: TIER.glow[t], t: T.GLOW });
    g.box(0.054, 0.012, 0.03, { p: [0, 0.098, -0.4] }, { c: trim, t: T.METAL }, { bev: 0.004 });
  } else if (t >= 1) g.box(0.006, 0.02, 0.05, { p: [0.029, 0.06, 0.3] }, { c: TIER.grip[t], t: T.CLOTH }, { bev: 0.002 }); // painted badge
  // ---- LEVER = the curved magazine (pivot at its top, so a reload can drop it out)
  const lever = new Geo(), magC = ['#4a4038', '#4c3f34', '#3f4652', '#463d54', '#3a3530'][t];
  const mag: [number, number][] = [[-0.03, 0], [0.04, 0], [0.075, -0.09], [0.13, -0.19], [0.065, -0.225], [0.012, -0.12], [-0.02, -0.04]];
  lever.extrude(mag, 0.036, { p: [0, 0, 0], r: [0, -Math.PI / 2, 0] }, { c: magC, t: T.METAL }, { bev: 0.006 });
  for (const [z, y] of [[0.035, -0.07], [0.07, -0.14]] as [number, number][]) lever.box(0.038, 0.008, 0.05, { p: [0, y, z], r: [-0.55, 0, 0] }, { c: shade(magC, 1.25), t: T.METAL }, { bev: 0.002 }); // ribs
  lever.box(0.03, 0.006, 0.04, { p: [0, 0.004, 0.005] }, { c: '#c9a24a', t: T.METAL }, { bev: 0.002 }); // top round
  return { body: g, lever };
}
export const AKR_PIVOTS = { spin: [0, 0, 0] as V3, lever: [0, 0.032, 0.13] as V3, muzzle: [0, 0.075, 0.78] as V3 };

// ---------------------------------------------------------------- ARX-4 (v1.237.0 — our own fictional carbine)
// M4-style silhouette in the cartoon look: flat-top receiver in dark polymer + steel, sand/olive furniture, sliding
// tube stock, round vented handguard, a carry handle with the rear sight, front sight post, near-straight magazine.
// Grip at the origin, +Z = muzzle, bore at y 0.075. Rarity: 1 sling, 2 + vertical foregrip, 3 + long flash hider +
// handguard rails, 4 (legendary) holographic sight (open frame + floating red ring) instead of the carry handle,
// gold trims, glow strip.
export const ARX_SIGHT_Y = 0.19; // holo reticle (legendary)
export const ARX_IRON_Y = 0.162; // top of the carry-handle aperture
function arx4(t: number): WeaponParts {
  const g = new Geo(), furn = ['#8c7a5a', '#6f7a52', '#4f5a68', '#5a4f6a', '#3a3536'][t], dfurn = shade(furn, 0.72);
  const poly = '#2f3236', steel = ['#55595f', '#50565e', '#4a5664', '#4e4e66', '#40404a'][t], dsteel = shade(steel, 0.68), hi = shade(steel, 1.3);
  const trim = t >= 4 ? '#e0b040' : TIER.trim[t], strap = TIER.grip[t];
  // lower + upper receiver
  g.box(0.05, 0.06, 0.26, { p: [0, 0.05, 0.04] }, { c: poly, t: T.METAL }, { bev: 0.012 });
  g.box(0.052, 0.05, 0.3, { p: [0, 0.1, 0.06] }, { c: steel, t: T.METAL }, { bev: 0.012 });
  g.box(0.03, 0.01, 0.28, { p: [0, 0.13, 0.06] }, { c: dsteel, t: T.METAL }, { bev: 0.003 }); // flat-top rail
  for (let k = 0; k < 9; k++) g.box(0.034, 0.005, 0.009, { p: [0, 0.137, -0.06 + k * 0.03] }, { c: hi, t: T.METAL }, { bev: 0.002 });
  g.box(0.018, 0.016, 0.03, { p: [0.03, 0.105, -0.07] }, { c: dsteel, t: T.METAL }, { bev: 0.004 }); // charging handle
  g.box(0.012, 0.022, 0.03, { p: [0.03, 0.07, 0.15] }, { c: dsteel, t: T.METAL }, { bev: 0.003 }); // forward assist
  g.box(0.006, 0.03, 0.05, { p: [-0.028, 0.06, -0.02] }, { c: trim, t: T.METAL }, { bev: 0.002 }); // selector
  // pistol grip + trigger + guard
  g.box(0.04, 0.12, 0.05, { p: [0, -0.04, -0.03], r: [-0.3, 0, 0] }, { c: furn, t: T.WRAP, uv: [1, 2] }, { bev: 0.014 });
  g.box(0.008, 0.032, 0.012, { p: [0, 0.0, 0.03], r: [0.25, 0, 0] }, { c: dsteel, t: T.METAL }, { bev: 0.003 });
  g.box(0.012, 0.01, 0.08, { p: [0, -0.016, 0.035] }, { c: poly, t: T.METAL }, { bev: 0.003 });
  // buffer tube + sliding stock + butt pad
  g.cyl(0.018, 0.018, 0.2, { p: [0, 0.095, -0.2], r: [Math.PI / 2, 0, 0] }, { c: dsteel, t: T.METAL }, { sides: 10 });
  const stock: [number, number][] = [[-0.21, 0.125], [-0.36, 0.122], [-0.37, -0.03], [-0.33, -0.035], [-0.28, 0.04], [-0.21, 0.07]];
  g.extrude(stock, 0.046, { p: [0, 0, 0], r: [0, -Math.PI / 2, 0] }, { c: furn, t: T.WRAP }, { bev: 0.01 });
  g.box(0.05, 0.16, 0.018, { p: [0, 0.045, -0.375] }, { c: '#26262a', t: T.LEATHER }, { bev: 0.006 });
  // round handguard with vents, barrel, gas block + front sight post
  g.cyl(0.033, 0.033, 0.25, { p: [0, 0.088, 0.34], r: [Math.PI / 2, 0, 0] }, { c: furn, t: T.WRAP }, { sides: 10 });
  for (let k = 0; k < 6; k++) for (const sd of [-1, 1]) g.box(0.006, 0.01, 0.02, { p: [sd * 0.031, 0.1, 0.245 + k * 0.038] }, { c: dfurn });
  g.box(0.074, 0.018, 0.018, { p: [0, 0.088, 0.21] }, { c: dsteel, t: T.METAL }, { bev: 0.004 }); // delta ring
  g.cyl(0.011, 0.011, 0.32, { p: [0, 0.088, 0.6], r: [Math.PI / 2, 0, 0] }, { c: dsteel, t: T.METAL }, { sides: 8 });
  g.box(0.026, 0.026, 0.028, { p: [0, 0.1, 0.5] }, { c: steel, t: T.METAL }, { bev: 0.005 });
  const post: [number, number][] = [[-0.018, 0], [0.018, 0], [0.004, 0.05], [-0.004, 0.05]];
  g.extrude(post, 0.012, { p: [0, 0.11, 0.5] }, { c: steel, t: T.METAL }, { bev: 0.003 });
  if (t >= 3) { // long flash hider with slots + rails on the handguard
    g.cyl(0.016, 0.016, 0.08, { p: [0, 0.088, 0.79], r: [Math.PI / 2, 0, 0] }, { c: dsteel, t: T.METAL }, { sides: 8 });
    for (const sd of [-1, 1]) g.box(0.004, 0.012, 0.05, { p: [sd * 0.016, 0.088, 0.795] }, { c: '#15161a' });
    for (const sd of [-1, 1]) g.box(0.012, 0.018, 0.2, { p: [sd * 0.036, 0.088, 0.34] }, { c: dsteel, t: T.METAL }, { bev: 0.003 });
  } else g.cyl(0.014, 0.013, 0.04, { p: [0, 0.088, 0.775], r: [Math.PI / 2, 0, 0] }, { c: dsteel, t: T.METAL }, { sides: 8 });
  if (t >= 1) { // sling
    for (const [y, z] of [[0.05, -0.33], [0.06, 0.45]] as [number, number][]) g.box(0.01, 0.02, 0.02, { p: [-0.032, y, z] }, { c: dsteel, t: T.METAL }, { bev: 0.003 });
    g.tube([[-0.036, 0.05, -0.33], [-0.038, -0.1, -0.1], [-0.038, -0.08, 0.2], [-0.036, 0.06, 0.45]], [0.007, 0.007, 0.007, 0.007], {}, { c: strap, t: T.CLOTH }, { sides: 4 });
  }
  if (t >= 2) { // vertical foregrip
    g.cyl(0.018, 0.016, 0.09, { p: [0, 0.01, 0.36] }, { c: poly, t: T.WRAP }, { sides: 8 });
    g.box(0.028, 0.012, 0.04, { p: [0, 0.052, 0.36] }, { c: dsteel, t: T.METAL }, { bev: 0.003 });
  }
  if (t >= 4) { // holographic sight: a body on the rail, an OPEN frame you look through, a glowing ring + dot
    g.box(0.04, 0.02, 0.07, { p: [0, 0.15, 0.03] }, { c: '#26272b', t: T.METAL }, { bev: 0.005 });
    for (const sd of [-1, 1]) g.box(0.006, 0.05, 0.05, { p: [sd * 0.022, 0.18, 0.04] }, { c: '#2c2d33', t: T.METAL }, { bev: 0.002 });
    g.box(0.05, 0.006, 0.05, { p: [0, 0.208, 0.04] }, { c: '#2c2d33', t: T.METAL }, { bev: 0.002 });
    g.box(0.052, 0.008, 0.012, { p: [0, 0.21, 0.065] }, { c: trim, t: T.METAL }, { bev: 0.002 });
    for (let k = 0; k < 8; k++) { const an = (k / 8) * Math.PI * 2; g.box(0.0035, 0.0035, 0.001, { p: [Math.cos(an) * 0.007, ARX_SIGHT_Y + Math.sin(an) * 0.007, 0.06] }, { c: '#ff3a3a', t: T.GLOW }); }
    g.ball(0.0025, 0.0025, 0.001, { p: [0, ARX_SIGHT_Y, 0.06] }, { c: '#ff2a2a', t: T.GLOW }, { seg: 6 });
    g.box(0.006, 0.006, 0.14, { p: [0.034, 0.088, 0.34] }, { c: TIER.glow[t], t: T.GLOW });
    g.box(0.05, 0.012, 0.03, { p: [0, 0.13, -0.37] }, { c: trim, t: T.METAL }, { bev: 0.004 });
  } else { // carry handle with the rear sight aperture
    for (const z of [-0.02, 0.12]) g.box(0.022, 0.03, 0.02, { p: [0, 0.148, z] }, { c: steel, t: T.METAL }, { bev: 0.004 });
    g.box(0.026, 0.014, 0.17, { p: [0, 0.168, 0.05] }, { c: steel, t: T.METAL }, { bev: 0.005 });
    g.box(0.02, 0.02, 0.02, { p: [0, 0.165, -0.03] }, { c: dsteel, t: T.METAL }, { bev: 0.004 });
    if (t >= 1) g.box(0.006, 0.018, 0.05, { p: [0.034, 0.088, 0.34] }, { c: TIER.grip[t], t: T.CLOTH }, { bev: 0.002 });
  }
  // ---- LEVER = the magazine (slight curve), pivot at its top
  const lever = new Geo(), magC = ['#3a3a3e', '#3c4038', '#363c46', '#3c3646', '#2e2a28'][t];
  const mag: [number, number][] = [[-0.028, 0], [0.032, 0], [0.045, -0.1], [0.06, -0.19], [0.0, -0.2], [-0.012, -0.1]];
  lever.extrude(mag, 0.032, { p: [0, 0, 0], r: [0, -Math.PI / 2, 0] }, { c: magC, t: T.METAL }, { bev: 0.005 });
  lever.box(0.034, 0.012, 0.064, { p: [0, -0.197, 0.03], r: [-0.15, 0, 0] }, { c: shade(magC, 1.3), t: T.METAL }, { bev: 0.003 });
  lever.box(0.026, 0.006, 0.036, { p: [0, 0.004, 0.003] }, { c: '#c9a24a', t: T.METAL }, { bev: 0.002 });
  return { body: g, lever };
}
export const ARX_PIVOTS = { spin: [0, 0, 0] as V3, lever: [0, 0.03, 0.115] as V3, muzzle: [0, 0.088, 0.82] as V3 };

// ---------------------------------------------------------------- SR-98 (v1.237.0 — our own fictional bolt-action rifle)
// Long wooden (olive on higher tiers) stock with a cheek rest, steel receiver with a bolt handle on the right, long
// thin barrel, a scope on every tier (bigger on better ones), a small box magazine. Aiming uses a scope overlay.
// Rarity: 1 sling, 2 + folded bipod, 3 + suppressor, 4 (legendary) big gold-ringed scope, gold trims, glow strip.
function sr98(t: number): WeaponParts {
  const g = new Geo(), wood = ['#a86a38', '#8a5a34', '#5a6448', '#4a4a5a', '#3a2a22'][t], dwood = shade(wood, 0.72);
  const steel = ['#50545a', '#4c525a', '#465060', '#4a4a60', '#3a3a40'][t], dsteel = shade(steel, 0.68), hi = shade(steel, 1.3);
  const trim = t >= 4 ? '#e0b040' : TIER.trim[t], strap = TIER.grip[t];
  // stock: one long profile (fore-end → pistol grip → cheek rest → butt), grain along it
  const prof: [number, number][] = [[0.46, 0.075], [0.46, 0.035], [0.1, 0.03], [0.03, -0.02], [-0.02, -0.12], [-0.08, -0.1], [-0.07, 0.0],
    [-0.22, 0.02], [-0.5, -0.03], [-0.52, -0.05], [-0.53, 0.11], [-0.4, 0.13], [-0.18, 0.14], [-0.1, 0.11], [0.02, 0.09]];
  g.extrude(prof, 0.05, { p: [0, 0, 0], r: [0, -Math.PI / 2, 0] }, { c: wood, t: T.WOOD }, { bev: 0.012 });
  g.box(0.054, 0.16, 0.02, { p: [0, 0.03, -0.535], r: [0.05, 0, 0] }, { c: '#26262a', t: T.LEATHER }, { bev: 0.006 }); // butt pad
  g.box(0.052, 0.04, 0.1, { p: [0, 0.135, -0.3] }, { c: dwood, t: T.WOOD }, { bev: 0.012 }); // cheek rest
  // receiver + bolt
  g.cyl(0.024, 0.024, 0.26, { p: [0, 0.098, 0.08], r: [Math.PI / 2, 0, 0] }, { c: steel, t: T.METAL }, { sides: 10 });
  g.box(0.012, 0.012, 0.05, { p: [0.034, 0.1, -0.02], r: [0, 0, -0.5] }, { c: hi, t: T.METAL }, { bev: 0.004 }); // bolt handle
  g.ball(0.013, 0.013, 0.013, { p: [0.058, 0.085, -0.02] }, { c: hi, t: T.METAL }, { seg: 6 });
  g.box(0.008, 0.03, 0.012, { p: [0, 0.0, 0.04], r: [0.25, 0, 0] }, { c: dsteel, t: T.METAL }, { bev: 0.003 }); // trigger
  g.box(0.012, 0.01, 0.08, { p: [0, -0.014, 0.045] }, { c: dsteel, t: T.METAL }, { bev: 0.003 });
  // long barrel
  g.cyl(0.013, 0.01, 0.62, { p: [0, 0.098, 0.52], r: [Math.PI / 2, 0, 0] }, { c: dsteel, t: T.METAL }, { sides: 8 });
  if (t >= 3) g.cyl(0.024, 0.024, 0.16, { p: [0, 0.098, 0.9], r: [Math.PI / 2, 0, 0] }, { c: '#25262a', t: T.METAL }, { sides: 10 }); // suppressor
  else g.cyl(0.017, 0.016, 0.04, { p: [0, 0.098, 0.84], r: [Math.PI / 2, 0, 0] }, { c: dsteel, t: T.METAL }, { sides: 8 });
  // scope: rings + tube + lenses
  const big = t >= 4, sr = big ? 0.026 : 0.02, sy = 0.165;
  for (const z of [0.02, 0.16]) g.box(0.022, 0.05, 0.02, { p: [0, 0.135, z] }, { c: dsteel, t: T.METAL }, { bev: 0.004 });
  g.cyl(sr, sr, 0.3, { p: [0, sy, 0.09], r: [Math.PI / 2, 0, 0] }, { c: '#2a2b30', t: T.METAL }, { sides: 12 });
  g.cyl(sr * 1.35, sr, 0.06, { p: [0, sy, 0.27], r: [Math.PI / 2, 0, 0] }, { c: '#2a2b30', t: T.METAL }, { sides: 12 });
  g.cyl(sr * 1.15, sr, 0.05, { p: [0, sy, -0.08], r: [Math.PI / 2, 0, 0] }, { c: '#2a2b30', t: T.METAL }, { sides: 12 });
  g.cyl(0.012, 0.012, 0.025, { p: [0, sy + sr + 0.008, 0.09] }, { c: dsteel, t: T.METAL }, { sides: 8 }); // turret
  g.cyl(0.012, 0.012, 0.025, { p: [sr + 0.008, sy, 0.09], r: [0, 0, Math.PI / 2] }, { c: dsteel, t: T.METAL }, { sides: 8 });
  g.ball(sr * 1.2, sr * 1.2, 0.002, { p: [0, sy, 0.3] }, { c: '#4a8ad0', t: T.GLOW }, { seg: 8 }); // front lens
  if (big) for (const z of [0.0, 0.19]) g.cyl(sr * 1.12, sr * 1.12, 0.016, { p: [0, sy, z], r: [Math.PI / 2, 0, 0] }, { c: trim, t: T.METAL }, { sides: 12 }); // gold bands round the tube
  if (t >= 1) { // sling
    for (const [y, z] of [[-0.03, -0.42], [0.03, 0.38]] as [number, number][]) g.box(0.01, 0.02, 0.02, { p: [-0.033, y, z] }, { c: dsteel, t: T.METAL }, { bev: 0.003 });
    g.tube([[-0.036, -0.03, -0.42], [-0.038, -0.16, -0.1], [-0.038, -0.12, 0.2], [-0.036, 0.03, 0.38]], [0.007, 0.007, 0.007, 0.007], {}, { c: strap, t: T.CLOTH }, { sides: 4 });
  }
  if (t >= 2) for (const sd of [-1, 1]) { // folded bipod legs under the fore-end
    g.box(0.012, 0.012, 0.2, { p: [sd * 0.016, 0.02, 0.48], r: [0.04, 0, 0] }, { c: dsteel, t: T.METAL }, { bev: 0.003 });
    g.box(0.016, 0.016, 0.02, { p: [sd * 0.016, 0.02, 0.58] }, { c: '#26262a', t: T.LEATHER }, { bev: 0.004 });
  }
  if (t >= 4) { g.box(0.006, 0.006, 0.22, { p: [0.027, 0.06, 0.26] }, { c: TIER.glow[t], t: T.GLOW }); g.box(0.056, 0.012, 0.03, { p: [0, 0.08, -0.47] }, { c: trim, t: T.METAL }, { bev: 0.004 }); }
  else if (t >= 1) g.box(0.006, 0.018, 0.06, { p: [0.027, 0.06, 0.26] }, { c: TIER.grip[t], t: T.CLOTH }, { bev: 0.002 });
  // ---- LEVER = small 5-round box magazine (pivot at its top)
  const lever = new Geo(), magC = ['#3a3a3e', '#3c4038', '#363c46', '#3c3646', '#2e2a28'][t];
  lever.box(0.036, 0.07, 0.07, { p: [0, -0.035, 0] }, { c: magC, t: T.METAL }, { bev: 0.006 });
  lever.box(0.038, 0.01, 0.074, { p: [0, -0.072, 0] }, { c: shade(magC, 1.3), t: T.METAL }, { bev: 0.003 });
  return { body: g, lever };
}
export const SR_PIVOTS = { spin: [0, 0, 0] as V3, lever: [0, 0.035, 0.1] as V3, muzzle: [0, 0.098, 0.99] as V3 };
export const SR_SIGHT_Y = 0.165;

/** Where the animated parts sit on the body. Stone Thrower: gear wheels spin around X; Arrow Thrower: the drum
 *  turns around Z (one notch per shot), the crank wheel around X. */
export const THROWER_PIVOTS = { spin: [0, -0.06, 0.115] as V3, lever: [0.085, 0.09, 0.0] as V3, muzzle: [0, 0.1, 0.57] as V3 };
export const ARROW_PIVOTS = { spin: [0, 0.205, 0.18] as V3, lever: [0.065, 0.06, 0.02] as V3, muzzle: [0, 0.125, 0.5] as V3 };
export const PIVOTS: Partial<Record<WeaponId, { spin: V3; lever: V3; muzzle: V3 }>> = { stone_shooter: THROWER_PIVOTS, bow: ARROW_PIVOTS, akr47: AKR_PIVOTS, arx4: ARX_PIVOTS, sr98: SR_PIVOTS };
/** v1.237.0: where the sights sit (aim pose lines this up with the eye): [iron / normal, legendary optic]. */
export const GUN_SIGHT: Partial<Record<WeaponId, [number, number]>> = { akr47: [AKR_IRON_Y, AKR_SIGHT_Y], arx4: [ARX_IRON_Y, ARX_SIGHT_Y], sr98: [SR_SIGHT_Y, SR_SIGHT_Y] };

/** Merge parts into one geometry (held by NPCs / loot: no moving parts needed). */
export function weaponSolid(id: WeaponId, tier: number): Geo {
  const p = buildWeapon(id, tier), g = new Geo();
  g.merge(p.body);
  const pv = PIVOTS[id];
  if (p.spin && pv) { const s = new Geo(); s.merge(p.spin); offset(s, pv.spin); g.merge(s); }
  if (p.lever && pv) { const s = new Geo(); s.merge(p.lever); offset(s, pv.lever); g.merge(s); }
  return g;
}
function offset(g: Geo, o: V3) { for (let i = 0; i < g.pos.length; i += 3) { g.pos[i] += o[0]; g.pos[i + 1] += o[1]; g.pos[i + 2] += o[2]; } }

/** BUILD HAMMER (Dec 2026): a cheerful claw hammer — orange-painted wooden handle with a teal grip wrap, a chunky
 *  steel head (round striking face on one side, split claw on the other). Grip at the origin, +Y up the handle. */
export function buildHammerGeo() {
  const g = new Geo(), steel = '#c3cfda', dark = '#56616c';
  g.box(0.045, 0.62, 0.036, { p: [0, 0.24, 0] }, { c: '#e08a3a', t: T.WOOD, uv: [1, 3] }, { bev: 0.014, top: [0.9, 0.9] });
  g.box(0.055, 0.2, 0.046, { p: [0, 0.0, 0] }, { c: '#2fa7a0', t: T.WRAP, uv: [1, 2] }, { bev: 0.014 });
  g.box(0.06, 0.03, 0.05, { p: [0, -0.115, 0] }, { c: '#1f6f6a', t: T.LEATHER }, { bev: 0.01 });
  // head: one chunky block across the top of the handle, a round striking face at +Z, a wedge claw at -Z
  g.box(0.085, 0.085, 0.2, { p: [0, 0.6, 0.02] }, { c: steel, t: T.METAL }, { bev: 0.02 });
  g.cyl(0.05, 0.05, 0.05, { p: [0, 0.6, 0.145], r: [Math.PI / 2, 0, 0] }, { c: '#e8eef4', t: T.METAL }, { sides: 12 });
  g.box(0.07, 0.05, 0.13, { p: [0, 0.585, -0.13], r: [-0.35, 0, 0] }, { c: dark, t: T.METAL }, { bev: 0.012 });
  g.box(0.075, 0.03, 0.06, { p: [0, 0.545, 0.02] }, { c: '#e08a3a', t: T.WOOD }, { bev: 0.008 }); // wedge of the handle showing under the head
  return g;
}
