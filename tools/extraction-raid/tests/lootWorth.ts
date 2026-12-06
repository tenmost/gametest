// Test-only loot quality score (the game has no prices any more): the old base values, so the
// "better loot in harder places" tests keep measuring the same thing.
const W: Record<string, number> = { bow: 300, stone_shooter: 300, axe: 80, stones: 3, wood_helmet: 120, leather_helmet: 180, steel_helmet: 400, wood_armor: 160, leather_armor: 260, steel_armor: 600, arrows: 6, bandage: 40, water: 25, food: 30, watch: 250, ring: 150, backpack_basic: 60, hardhat: 150, riot_helmet: 420, ballistic_helmet: 950, vest: 300, plate_carrier: 750, heavy_plate: 1600, machete: 260, sledgehammer: 700, hunting_bow: 700, compound_bow: 1800, gpu: 800, gold_bar: 1500, bunker_key: 200, circuit: 120 };
export const worth = (def: string) => W[def] ?? 0;
