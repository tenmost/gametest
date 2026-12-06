import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { Btn } from '../src/sim/protocol';
const map = buildRaidMap(); let fails = 0, total = 0, seq = 0;
for (const { pos: lp } of map.lootPoints) {
  const w = new World(map, 1); w.containers.length = 0; w.loot.length = 0; w.loot.push({ id: 1, def: 'bandage', qty: 1, pos: { ...lp } });
  const p = w.addPlayer(9);
  // stand 1.1m away on the open side (shelf ledges: outward in x; others: try 4 directions)
  let picked = false;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (picked) break;
    w.loot.length = 0; w.loot.push({ id: 1, def: 'bandage', qty: 1, pos: { ...lp } }); p.inv.backpack.fill(null);
    p.pos = { x: lp.x + dx * 1.1, y: 0, z: lp.z + dz * 1.1 }; p.vel = { x: 0, y: 0, z: 0 };
    const yaw = Math.atan2(lp.x - p.pos.x, lp.z - p.pos.z);
    for (let i = 0; i < 20; i++) w.step(SIM_DT, new Map([[9, { seq: ++seq, moveX: 0, moveZ: 0, yaw, pitch: 0, buttons: 0, weapon: 0 }]]));
    if (Math.hypot(p.pos.x - (lp.x + dx * 1.1), p.pos.z - (lp.z + dz * 1.1)) > 0.05) continue; // blocked spot
    const e = w.eyePos(p); const pitch = -Math.atan2(lp.y - e.y, Math.hypot(lp.x - e.x, lp.z - e.z));
    w.step(SIM_DT, new Map([[9, { seq: ++seq, moveX: 0, moveZ: 0, yaw, pitch, buttons: Btn.Interact, weapon: 0 }]]));
    picked = w.count(p, 'bandage') === 1;
  }
  total++; if (!picked) { fails++; console.log('unreachable', lp); }
}
console.log(`${total - fails}/${total} loot points reachable`);
