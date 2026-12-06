// WEAPON MODELS built in code, one look per rarity tier (0 common … 4 legendary):
//  • Axe: tapered wooden haft, wrapped grip, bearded steel head; rare+ back spike, epic double bit + runes,
//    legendary gold inlay + glowing edge.
//  • Bow: recurve limbs, leather grip, nocks; epic horn layers, legendary gold tips + glowing runes.
//  • Stone Thrower: chunky handcrafted wooden body, open hopper full of stones, leather bindings, iron bands
//    and rivets, two-handed grips, a launch tube, and decorative WOODEN GEAR WHEELS underneath + a side lever
//    that move when it fires (separate parts so they can animate).
// Local space: grip at the origin. Axe/bow: +Y up the handle / bow; Stone Thrower: +Z forward (muzzle).
import { Geo, type V3, shade } from './geo';
import { T } from './atlas';

export type WeaponId = 'axe' | 'bow' | 'stone_shooter';
export interface WeaponParts { body: Geo; spin?: Geo; lever?: Geo; string?: { top: V3; bottom: V3; nock: V3 } }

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
  if (id === 'bow') return bow(tier);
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

// ---------------------------------------------------------------- BOW
function bow(t: number): WeaponParts {
  const g = new Geo(), wood = TIER.wood[t], grip = TIER.grip[t], trim = TIER.trim[t];
  // recurve limb profile (y up, z = toward the target is +Z; limbs bend back toward the archer (−Z) then recurve)
  const limb = (s: 1 | -1): V3[] => [[0, s * 0.07, 0.0], [0, s * 0.2, -0.04], [0, s * 0.33, -0.075], [0, s * 0.45, -0.07], [0, s * 0.53, -0.03], [0, s * 0.57, 0.02]];
  const radii = [0.024, 0.021, 0.017, 0.013, 0.01, 0.008];
  for (const s of [-1, 1] as const) {
    g.tube(limb(s), radii, {}, { c: wood, t: T.WOOD, uv: [1, 2] });
    if (t >= 3) g.tube(limb(s).map((p) => [0, p[1] * 0.98, p[2] + 0.012] as V3).slice(0, 4), [0.012, 0.012, 0.01, 0.008], {}, { c: '#e8dcc0', t: T.PLAIN }); // horn belly
    if (t >= 1) g.box(0.026, 0.03, 0.026, { p: [0, s * 0.565, 0.018] }, { c: t >= 4 ? '#e0b040' : trim, t: T.METAL }, { bev: 0.006 }); // nock
    if (t >= 4) g.box(0.012, 0.05, 0.006, { p: [0.016, s * 0.3, -0.07] }, { c: TIER.glow[t], t: T.GLOW }, { bev: 0.002 });
  }
  g.box(0.046, 0.17, 0.05, { p: [0, 0, 0] }, { c: grip, t: T.WRAP, uv: [1, 2] }, { bev: 0.014 });
  g.box(0.02, 0.02, 0.035, { p: [0.02, 0.07, 0.02] }, { c: trim, t: T.METAL }, { bev: 0.005 }); // arrow rest
  if (t >= 2) for (const y of [-0.09, 0.09]) g.cyl(0.03, 0.03, 0.018, { p: [0, y, 0] }, { c: trim, t: T.METAL }, { sides: 8 });
  return { body: g, string: { top: [0, 0.57, 0.02], bottom: [0, -0.57, 0.02], nock: [0, 0, 0.02] } };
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
/** Where the animated parts sit on the Stone Thrower body. */
export const THROWER_PIVOTS = { spin: [0, -0.06, 0.115] as V3, lever: [0.085, 0.09, 0.0] as V3, muzzle: [0, 0.1, 0.57] as V3 };

/** Merge parts into one geometry (held by NPCs / loot: no moving parts needed). */
export function weaponSolid(id: WeaponId, tier: number): Geo {
  const p = buildWeapon(id, tier), g = new Geo();
  g.merge(p.body);
  if (p.spin) { const s = new Geo(); s.merge(p.spin); offset(s, THROWER_PIVOTS.spin); g.merge(s); }
  if (p.lever) { const s = new Geo(); s.merge(p.lever); offset(s, THROWER_PIVOTS.lever); g.merge(s); }
  if (p.string) g.box(0.006, 1.14, 0.006, { p: [0, 0, 0.02] }, { c: '#e8e2d0', t: T.PLAIN }, { bev: 0.002 });
  return g;
}
function offset(g: Geo, o: V3) { for (let i = 0; i < g.pos.length; i += 3) { g.pos[i] += o[0]; g.pos[i + 1] += o[1]; g.pos[i + 2] += o[2]; } }
