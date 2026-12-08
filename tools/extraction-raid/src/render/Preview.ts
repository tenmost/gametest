// LOBBY 3D PREVIEW: your character with the helmet, armour and weapon you have equipped, on its own small
// canvas + engine (one for the whole page, moved into whichever lobby panel shows the figure). Rendered at
// ~30 fps only while the canvas is on screen; rebuilt only when the gear changes. Falls back to the SVG
// figure when WebGL / Babylon isn't there.
import { CharacterView } from './gfx/character';
import type { ItemStack } from '../sim/items';
declare const BABYLON: any;

interface Gear { helmet: ItemStack | null; armor: ItemStack | null; weapon: ItemStack | null }
const keyOf = (g: Gear) => [g.helmet, g.armor, g.weapon].map((s) => (s ? `${s.def}:${s.rarity ?? ''}:${s.uid ?? ''}` : '-')).join('|');

let P: { canvas: HTMLCanvasElement; engine: any; scene: any; cam: any; key: any; ch: CharacterView | null; gearKey: string; t: number; last: number; yaw: number; drag: number | null } | null = null;
let failed = false;

function init() {
  if (P || failed) return P;
  try {
    if (typeof BABYLON === 'undefined') throw new Error('no babylon');
    const canvas = document.createElement('canvas');
    canvas.className = 'lb-3d';
    const engine = new BABYLON.Engine(canvas, true, { preserveDrawingBuffer: false, stencil: false, antialias: true, powerPreference: 'low-power' });
    engine.setHardwareScalingLevel(1 / Math.min(2, window.devicePixelRatio || 1));
    const scene = new BABYLON.Scene(engine);
    scene.clearColor = new BABYLON.Color4(0, 0, 0, 0);
    const cam = new BABYLON.ArcRotateCamera('pc', Math.PI / 2, 1.42, 4.3, new BABYLON.Vector3(0, 0.98, 0), scene);
    cam.fov = 0.6; cam.minZ = 0.1;
    // Lit to match the lobby picture (sunny forest camp): warm dirt bounce from below, warm key from the
    // campfire side (screen right), a soft green-gold rim from the sunbeams behind.
    const hemi = new BABYLON.HemisphericLight('ph', new BABYLON.Vector3(0.1, 1, -0.2), scene);
    hemi.intensity = 0.72; hemi.diffuse = new BABYLON.Color3(1, 0.96, 0.86); hemi.groundColor = new BABYLON.Color3(0.52, 0.36, 0.24);
    const key = new BABYLON.DirectionalLight('pk', new BABYLON.Vector3(0.55, -0.55, -0.62), scene); key.intensity = 0.8; key.diffuse = new BABYLON.Color3(1, 0.8, 0.56);
    const rim = new BABYLON.DirectionalLight('pr', new BABYLON.Vector3(0.35, -0.3, 0.9), scene); rim.intensity = 0.55; rim.diffuse = new BABYLON.Color3(0.95, 1, 0.7); rim.specular = BABYLON.Color3.Black();
    // (the contact shadow, warm light pool and mist under the feet are drawn by the lobby's CSS: .lb-shade/.lb-glow/.lb-mist)
    P = { canvas, engine, scene, cam, key, ch: null, gearKey: '', t: 0, last: 0, yaw: 0.45, drag: null };
    // drag to turn the character
    canvas.addEventListener('pointerdown', (e) => { P!.drag = e.clientX; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (P!.drag !== null) { P!.yaw -= (e.clientX - P!.drag) * 0.012; P!.drag = e.clientX; } });
    const up = () => { P!.drag = null; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    engine.runRenderLoop(() => {
      if (!P || paused || !P.canvas.isConnected || P.canvas.clientWidth === 0) return;
      const now = performance.now();
      if (now - P.last < 32) return; // ~30 fps is plenty for a turntable
      const dt = Math.min(0.1, (now - (P.last || now)) / 1000); P.last = now;
      engine.resize();
      if (P.ch) {
        if (P.drag === null) P.yaw += dt * 0.25;
        P.ch.rig.root.rotation.y = P.yaw;
        P.ch.update(dt, { vx: 0, vz: 0, yaw: P.yaw, aimYaw: null, weapon: P.ch.weaponKind }, null);
      }
      scene.render();
    });
    return P;
  } catch {
    failed = true;
    return null;
  }
}

let paused = false;
/** v1.177.0: stop drawing the turntable while the player is away (AFK screen). */
export function pausePreview(on: boolean) { paused = on; }
/** v1.177.0: resolves when the lobby character's shaders are ready (the start screen waits for it). */
export async function previewReady() {
  if (!P) return;
  try { await P.scene.whenReadyAsync(); } catch { /* draw anyway */ }
}

/** Replace the SVG figure inside `host` with the 3D preview of this gear (keeps the SVG if 3D fails). */
export function mountPreview(host: Element | null, gear: Gear) {
  if (!host) return;
  const p = init();
  if (!p) return;
  const k = keyOf(gear);
  if (k !== p.gearKey) {
    p.gearKey = k;
    p.ch?.dispose();
    p.ch = new CharacterView(p.scene, { cls: 'player', seed: 1, helmet: gear.helmet, armor: gear.armor, weapon: gear.weapon }, p.key);
  }
  const svg = host.querySelector('svg.lb-fig');
  if (svg) svg.replaceWith(p.canvas); else host.prepend(p.canvas);
}
