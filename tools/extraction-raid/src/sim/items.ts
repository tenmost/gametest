// Item registry. Pure data shared by world loot, inventory, future server and economy.
export type ItemShape = 'crate' | 'bow' | 'arrows' | 'axe' | 'box' | 'cyl' | 'gem' | 'shooter' | 'stones' | 'helm' | 'plate' | 'note' | 'hammer' | 'pick' | 'bolas' | 'rifle' | 'rounds';
export type Material = 'wood' | 'leather' | 'steel';
export type EquipSlot = 'primary' | 'secondary' | 'melee' | 'helmet' | 'armor' | 'backpack';

/**
 * Economy categories (future):
 *  - valuable: legacy items from old saves (never generated, not kept after extraction).
 *  - weapon / armor / helmet / backpack / ammo / medical: kept in permanent equipment storage.
 *  - provisions: food & water (kept; hunger/thirst not implemented yet).
 */
export type ItemCategory = 'weapon' | 'armor' | 'helmet' | 'backpack' | 'ammo' | 'medical' | 'provisions' | 'valuable' | 'key' | 'crate' | 'material' | 'tool' | 'throwable' | 'storage' | 'quest' | 'building';

export const CATEGORY_LABEL: Record<ItemCategory, string> = {
  weapon: 'Weapon', armor: 'Armour', helmet: 'Helmet', backpack: 'Backpack', ammo: 'Ammunition',
  medical: 'Medical', provisions: 'Provisions', valuable: 'Valuable', key: 'Key', crate: 'Reward crate', material: 'Material', tool: 'Permanent tool', throwable: 'Throwable', storage: 'Storage box', quest: 'Task item', building: 'Building material',
};

export interface ItemDef {
  id: string;
  name: string;
  short: string; // 2–4 letter label for inventory icons
  description: string;
  category: ItemCategory;
  maxStack: number;
  color: string;
  shape: ItemShape;
  equip?: EquipSlot[]; // which equipment slots accept it
  weapon?: 'axe' | 'bow' | 'shooter';
  /** Ranged weapons: which ammo item they use. */
  ammo?: string;
  /** Firearms (Dec 2026, AKR-47 test): magazine size, seconds to reload, full-auto (hold to fire). The rounds in the
   *  magazine live on the weapon's own stack (`ItemStack.mag`); the spare rounds are ammo items in the backpack. */
  gun?: { mag: number; reload: number; auto: boolean; /** v1.235.0: every round type it takes (first = default) */ ammos?: string[];
    /** v1.237.0: recoil per shot (x GUN.bloomPerShot), camera FOV when aiming, scope overlay when aiming */ kick?: number; zoom?: number; scope?: boolean };
  /** Armour material (wood / leather / steel). */
  material?: Material;
  /** Visual variant (v1.164.0): 'foreman' = The Foreman's exclusive look (dark steel, yellow markings). */
  look?: 'foreman' | 'drain' | 'frost';
  /** Only dropped by one named enemy (never in loot tables, boxes or reward crates). */
  exclusive?: string;
  /** Generated with random rarity + stats (weapons and armour of the current loot system). */
  equipment?: boolean;
  /** Old item kept only so existing saves still load. Never generated as loot, enemy drops or rewards. */
  legacy?: boolean;
  use?: 'bandage' | 'bolas' | 'repair';
  quick?: boolean; // can be assigned to the hotbar
  fixed?: boolean; // cannot be moved or dropped (starter backpack until backpack upgrades exist)
  /** v1.220.0 backpacks: how many backpack slots this bag gives. */
  bag?: number;
  // Kept for a possible later grid inventory with multi-cell items; Stage B uses 1 slot per item.
  w: number; h: number;
  rarity: Rarity;
  /** Armour: which hitbox zone it protects, damage reduction (0..1), durability and weight class. */
  armor?: { zone: 'head' | 'body'; protection: number; durability: number; cls: ArmorClass };
  /** Weapon tuning relative to the base bow/axe (damage multiplier, speed multiplier, extra melee reach). */
  stats?: { damage: number; speed: number; reach?: number };
}

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export type ArmorClass = 'light' | 'medium' | 'heavy';
export const RARITY_LABEL: Record<Rarity, string> = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };
export const RARITY_COLOR: Record<Rarity, string> = { common: '#a9b0b6', uncommon: '#5fbf6a', rare: '#4a90e2', epic: '#a96de0', legendary: '#f0a030' };
export const ARMOR_CLASS_LABEL: Record<ArmorClass, string> = { light: 'Light', medium: 'Medium', heavy: 'Heavy' };

const def = (d: Omit<ItemDef, 'w' | 'h' | 'rarity'> & Partial<Pick<ItemDef, 'w' | 'h' | 'rarity'>>): ItemDef =>
  ({ w: 1, h: 1, rarity: 'common', ...d });

export const ITEMS: Record<string, ItemDef> = {
  // id stays 'bow' so saved items keep working; it looks and handles like a small crossbow now.
  bow: def({ id: 'bow', name: 'Arrow Thrower', short: 'ATH', category: 'weapon', maxStack: 1, color: '#8b5a2b', shape: 'shooter',
    equip: ['primary', 'secondary'], weapon: 'bow', ammo: 'arrows', equipment: true, h: 3,
    description: 'Handmade crossbow with a revolving arrow drum. Tap to shoot. Hits harder than the Stone Shooter, a little slower between shots. Uses arrows.' }),
  stone_shooter: def({ id: 'stone_shooter', name: 'Stone Shooter', short: 'STN', category: 'weapon', maxStack: 1, color: '#9a6a3c', shape: 'shooter',
    equip: ['primary', 'secondary'], weapon: 'shooter', ammo: 'stones', equipment: true, h: 3,
    description: 'Handmade wooden launcher with a twisted-sinew band. Tap to shoot. Quicker between shots than the Arrow Thrower, slightly less punch. Uses stones.' }),
  axe: def({ id: 'axe', name: 'Axe', short: 'AXE', category: 'weapon', maxStack: 1, color: '#9aa3ab', shape: 'axe',
    equip: ['melee', 'primary', 'secondary'], weapon: 'axe', equipment: true, h: 3,
    description: 'Hatchet. Short-range swings, strongest to the head.' }),
  // ---- The Foreman's exclusive set (v1.164.0): only he carries it, only his body drops it.
  factory_hammer: def({ id: 'factory_hammer', name: 'Heavy Industrial Hammer', short: 'HMR', category: 'weapon', maxStack: 1, color: '#5c6168', shape: 'hammer',
    equip: ['melee', 'primary', 'secondary'], weapon: 'axe', equipment: true, h: 3, exclusive: 'foreman',
    description: 'The Foreman\'s two-handed hammer. Longer reach and much heavier hits than an axe, but slow to swing and slow to recover. Carried by The Foreman (always drops) and his brother The Drainkeeper (sometimes drops).' }),
  foreman_helmet: def({ id: 'foreman_helmet', name: "Foreman's Steel Helmet", short: 'FHL', category: 'helmet', maxStack: 1, color: '#575c63', shape: 'helm', material: 'steel', look: 'foreman', equip: ['helmet'], equipment: true, exclusive: 'foreman',
    description: 'Dark steel helmet with a yellow safety stripe. Same protection as a steel helmet. Only dropped by The Foreman.' }),
  foreman_armor: def({ id: 'foreman_armor', name: "Foreman's Steel Armour", short: 'FAR', category: 'armor', maxStack: 1, color: '#575c63', shape: 'plate', material: 'steel', look: 'foreman', equip: ['armor'], equipment: true, exclusive: 'foreman',
    description: 'Dark, rounded steel plates with yellow hazard markings and heavy bolts. Same protection as steel armour. Only dropped by The Foreman.' }),
  // ---- The Drainkeeper's set (v1.165.0): steel stats exactly, a different look; only his body drops it.
  drain_helmet: def({ id: 'drain_helmet', name: "Drainkeeper's Steel Helmet", short: 'DHL', category: 'helmet', maxStack: 1, color: '#4a524c', shape: 'helm', material: 'steel', look: 'drain', equip: ['helmet'], equipment: true, exclusive: 'drainkeeper',
    description: 'Weathered dark steel with a slit visor, green markings and rust. Same protection as a steel helmet. Only dropped by The Drainkeeper.' }),
  drain_armor: def({ id: 'drain_armor', name: "Drainkeeper's Steel Armour", short: 'DAR', category: 'armor', maxStack: 1, color: '#4a524c', shape: 'plate', material: 'steel', look: 'drain', equip: ['armor'], equipment: true, exclusive: 'drainkeeper',
    description: 'Rounded, rust-streaked steel plates with green markings, bolts and an olive hood. Same protection as steel armour. Only dropped by The Drainkeeper.' }),
  // ---- The Butcher's set (v1.175.0, Abandoned Freezer): steel stats exactly, a Viking-style winter look; only his body drops it.
  frost_helmet: def({ id: 'frost_helmet', name: "Butcher's Frost Steel Helmet", short: 'BHL', category: 'helmet', maxStack: 1, color: '#6f7d92', shape: 'helm', material: 'steel', look: 'frost', equip: ['helmet'], equipment: true, exclusive: 'frost_butcher',
    description: 'Heavy horned helmet of worn blue-grey steel, fur round the neck, fangs and frost on every edge. Same protection as a steel helmet. Only dropped by The Butcher in the Abandoned Freezer.' }),
  frost_armor: def({ id: 'frost_armor', name: "Butcher's Frost Steel Armour", short: 'BAR', category: 'armor', maxStack: 1, color: '#6f7d92', shape: 'plate', material: 'steel', look: 'frost', equip: ['armor'], equipment: true, exclusive: 'frost_butcher',
    description: 'Rounded blue-grey steel plates under a thick fur mantle, hung with animal fangs and bone, strapped with dark leather. Same protection as steel armour. Only dropped by The Butcher in the Abandoned Freezer.' }),
  // His cleaver is a BOSS-ONLY weapon (Dainis): he fights with it, it never drops, nothing else generates it.
  butcher_cleaver: def({ id: 'butcher_cleaver', name: "Butcher's Cleaver", short: 'CLV', category: 'weapon', maxStack: 1, color: '#9aa3ab', shape: 'axe',
    equip: ['melee', 'primary', 'secondary'], weapon: 'axe', equipment: true, h: 3, exclusive: 'frost_butcher',
    description: 'An oversized butcher\'s cleaver. Only The Butcher carries it.' }),
  // ---- Permanent tools (v1.175.0): carried OUT of a raid they unlock for good (profile.unlocks) instead of going to the stash.
  ice_pick: def({ id: 'ice_pick', name: 'Ice Pick', short: 'ICE', category: 'tool', maxStack: 1, color: '#9fd8ff', shape: 'pick', rarity: 'legendary',
    description: 'A mountaineering ice pick from the Abandoned Freezer. Bring it home to keep it for good: it takes a permanent tool slot and is never lost.' }),
  // ---- Firearms (Dec 2026, TEST): our own fictional rifle, AK-style look. Full-auto, 30-round magazine, R reloads.
  akr47: def({ id: 'akr47', name: 'AKR-47', short: 'AKR', category: 'weapon', maxStack: 1, color: '#7a4a2a', shape: 'rifle',
    equip: ['primary', 'secondary'], weapon: 'shooter', ammo: 'rounds_hp', equipment: true, h: 3, gun: { mag: 30, reload: 2.4, auto: true, ammos: ['rounds_hp', 'rounds_ap'] },
    description: 'Wood-and-steel assault rifle with a curved 30-round magazine. Hold to fire, R to reload. Kicks harder the longer you hold the trigger. Takes HP or AP rounds — press R with a full magazine to switch.' }),
  arx4: def({ id: 'arx4', name: 'ARX-4', short: 'ARX', category: 'weapon', maxStack: 1, color: '#6f7a52', shape: 'rifle',
    equip: ['primary', 'secondary'], weapon: 'shooter', ammo: 'rounds_hp', equipment: true, h: 3, gun: { mag: 30, reload: 2.1, auto: true, ammos: ['rounds_hp', 'rounds_ap'], kick: 0.75, zoom: 0.68 },
    description: 'Light carbine with a sliding stock. A little weaker than the AKR-47, but faster, steadier and more accurate. Takes HP or AP rounds — press R with a full magazine to switch.' }),
  sr98: def({ id: 'sr98', name: 'SR-98', short: 'SR', category: 'weapon', maxStack: 1, color: '#5a6448', shape: 'rifle',
    equip: ['primary', 'secondary'], weapon: 'shooter', ammo: 'rounds_hp', equipment: true, h: 3, gun: { mag: 5, reload: 3.2, auto: false, ammos: ['rounds_hp', 'rounds_ap'], kick: 9, zoom: 0.26, scope: true },
    description: 'Bolt-action sniper rifle with a scope. One heavy shot at a time, 5-round magazine. Aim to look through the scope. Takes HP or AP rounds — press R with a full magazine to switch.' }),
  rounds_hp: def({ id: 'rounds_hp', name: 'HP rounds', short: 'HP', category: 'ammo', maxStack: 90, color: '#c9a24a', shape: 'rounds',
    description: 'Hollow-point rifle rounds. Hit hard against flesh, but steel armour stops most of them.' }),
  rounds_ap: def({ id: 'rounds_ap', name: 'AP rounds', short: 'AP', category: 'ammo', maxStack: 90, color: '#c4473a', shape: 'rounds',
    description: 'Rare armour-piercing rifle rounds. A little weaker than HP rounds, but they punch through steel armour.' }),
  stones: def({ id: 'stones', name: 'Stones', short: 'STO', category: 'ammo', maxStack: 30, color: '#8d8d86', shape: 'stones',
    description: 'Smoothed river stones for the Stone Shooter.' }),
  // ---- Armour by material (wooden / leather / steel). Stats are rolled per item.
  wood_helmet: def({ id: 'wood_helmet', name: 'Wooden helmet', short: 'WHL', category: 'helmet', maxStack: 1, color: '#c08a4e', shape: 'helm', material: 'wood', equip: ['helmet'], equipment: true,
    description: 'Bucket helmet nailed from planks, with an eye slit. Cheap, decent against arrows.' }),
  leather_helmet: def({ id: 'leather_helmet', name: 'Leather helmet', short: 'LHL', category: 'helmet', maxStack: 1, color: '#7a4a2a', shape: 'helm', material: 'leather', equip: ['helmet'], equipment: true,
    description: 'Hardened leather hood, stitched and laced. Light, good against blades.' }),
  steel_helmet: def({ id: 'steel_helmet', name: 'Steel helmet', short: 'SHL', category: 'helmet', maxStack: 1, color: '#9aa1a8', shape: 'helm', material: 'steel', equip: ['helmet'], equipment: true,
    description: 'Riveted steel great-helm. Best protection, heavy.' }),
  wood_armor: def({ id: 'wood_armor', name: 'Wooden armour', short: 'WAR', category: 'armor', maxStack: 1, color: '#c08a4e', shape: 'plate', material: 'wood', equip: ['armor'], equipment: true,
    description: 'Planks strapped front and back with rope. Basic protection.' }),
  leather_armor: def({ id: 'leather_armor', name: 'Leather armour', short: 'LAR', category: 'armor', maxStack: 1, color: '#7a4a2a', shape: 'plate', material: 'leather', equip: ['armor'], equipment: true,
    description: 'Brown leather with reinforced, laced panels. Balanced protection and mobility.' }),
  steel_armor: def({ id: 'steel_armor', name: 'Steel armour', short: 'SAR', category: 'armor', maxStack: 1, color: '#8e959c', shape: 'plate', material: 'steel', equip: ['armor'], equipment: true,
    description: 'Heavy riveted steel plates. Highest protection, slows you down.' }),
  arrows: def({ id: 'arrows', name: 'Arrows', short: 'ARR', category: 'ammo', maxStack: 30, color: '#d6b37a', shape: 'arrows', h: 2,
    description: 'Ammunition for the bow. Arrows stuck in walls can be picked up again.' }),
  bandage: def({ id: 'bandage', name: 'Bandage', short: 'BND', category: 'medical', maxStack: 5, color: '#f4f4f4', shape: 'box', use: 'bandage', quick: true,
    description: 'Restores 25 HP after 3 seconds. Attacking or taking damage cancels it.' }),
  bolas: def({ id: 'bolas', name: 'Bolas', short: 'BOL', category: 'throwable', maxStack: 3, color: '#b08a55', shape: 'bolas', use: 'bolas', quick: true,
    description: 'Three stone weights on cords. Throw it from the hotbar: it does no damage but wraps round the legs. Enemies are slowed for a few seconds; a player stays slow until they press E and cut it off (2 s).' }),
  water: def({ id: 'water', name: 'Water bottle', short: 'H2O', category: 'provisions', maxStack: 1, color: '#3fa7ff', shape: 'cyl', h: 2, quick: true,
    description: 'Clean water. Thirst is not in the game yet.' }),
  food: def({ id: 'food', name: 'Canned food', short: 'CAN', category: 'provisions', maxStack: 3, color: '#ff8c42', shape: 'cyl', quick: true,
    description: 'Tinned beans. Hunger is not in the game yet.' }),
  watch: def({ id: 'watch', name: 'Gold watch', short: 'WCH', category: 'valuable', maxStack: 1, color: '#ffd23f', shape: 'gem', rarity: 'rare',
    description: 'Old valuable from an earlier version. It has no use and is not kept after a raid.' }),
  ring: def({ id: 'ring', name: 'Silver ring', short: 'RNG', category: 'valuable', maxStack: 3, color: '#d9e2ec', shape: 'gem', rarity: 'uncommon',
    description: 'Old valuable from an earlier version. It has no use and is not kept after a raid.' }),
  backpack_basic: def({ id: 'backpack_basic', name: 'Basic backpack', short: 'BAG', category: 'backpack', maxStack: 1, color: '#6b7a4a', shape: 'box',
    equip: ['backpack'], fixed: true, w: 3, h: 3,
    bag: 6, description: 'A small starter bag: 6 slots. Find bigger backpacks in raids — the biggest ones in the dungeons.' }),
  // v1.220.0 bigger backpacks you find (never fixed: swap them like any gear; a dropped one lies on the floor)
  backpack_hiking: def({ id: 'backpack_hiking', name: 'Hiking backpack', short: 'HIK', category: 'backpack', maxStack: 1, color: '#3f8fb5', shape: 'box',
    equip: ['backpack'], w: 3, h: 3, rarity: 'rare', bag: 12,
    description: 'A sturdy hiking pack: 12 slots. Found in crates around the district and in the dungeons.' }),
  backpack_military: def({ id: 'backpack_military', name: 'Military rucksack', short: 'RUC', category: 'backpack', maxStack: 1, color: '#5d6b3a', shape: 'box',
    equip: ['backpack'], w: 3, h: 3, rarity: 'epic', bag: 20,
    description: 'A big army rucksack: 20 slots. Only the dungeons hide these.' }),
  // ---- Armour (light / medium / heavy). Protection = share of damage absorbed while durability lasts.
  hardhat: def({ id: 'hardhat', name: 'Hard hat', short: 'HAT', category: 'helmet', maxStack: 1, color: '#f2b705', shape: 'box',
    equip: ['helmet'], w: 2, h: 2, armor: { zone: 'head', protection: 0.2, durability: 40, cls: 'light' },
    description: 'Builder\'s hard hat. Light head protection.' }),
  riot_helmet: def({ id: 'riot_helmet', name: 'Riot helmet', short: 'RIO', category: 'helmet', maxStack: 1, color: '#3d4f66', shape: 'box', rarity: 'uncommon',
    equip: ['helmet'], w: 2, h: 2, armor: { zone: 'head', protection: 0.35, durability: 70, cls: 'medium' },
    description: 'Police riot helmet with visor. Medium head protection.' }),
  ballistic_helmet: def({ id: 'ballistic_helmet', name: 'Ballistic helmet', short: 'BAL', category: 'helmet', maxStack: 1, color: '#4b5a3c', shape: 'box', rarity: 'rare',
    equip: ['helmet'], w: 2, h: 2, armor: { zone: 'head', protection: 0.5, durability: 110, cls: 'heavy' },
    description: 'Military helmet. Heavy head protection.' }),
  vest: def({ id: 'vest', name: 'Padded vest', short: 'VST', category: 'armor', maxStack: 1, color: '#5b6b4a', shape: 'box',
    equip: ['armor'], w: 2, h: 3, armor: { zone: 'body', protection: 0.25, durability: 60, cls: 'light' },
    description: 'Layered work vest. Light chest and back protection.' }),
  plate_carrier: def({ id: 'plate_carrier', name: 'Plate carrier', short: 'PLT', category: 'armor', maxStack: 1, color: '#47524a', shape: 'box', rarity: 'uncommon',
    equip: ['armor'], w: 2, h: 3, armor: { zone: 'body', protection: 0.4, durability: 110, cls: 'medium' },
    description: 'Carrier with steel plates. Medium chest and back protection.' }),
  heavy_plate: def({ id: 'heavy_plate', name: 'Heavy plate armour', short: 'HVY', category: 'armor', maxStack: 1, color: '#2f3530', shape: 'box', rarity: 'epic',
    equip: ['armor'], w: 3, h: 3, armor: { zone: 'body', protection: 0.55, durability: 180, cls: 'heavy' },
    description: 'Welded plate armour. Heavy chest and back protection; slows you down.' }),
  // ---- Better weapons
  machete: def({ id: 'machete', name: 'Machete', short: 'MCH', category: 'weapon', maxStack: 1, color: '#b8c0c8', shape: 'axe', rarity: 'uncommon',
    equip: ['melee', 'primary', 'secondary'], weapon: 'axe', stats: { damage: 0.9, speed: 1.35 },
    description: 'Long blade. Weaker hits than an axe but much faster swings.' }),
  sledgehammer: def({ id: 'sledgehammer', name: 'Sledgehammer', short: 'SLG', category: 'weapon', maxStack: 1, color: '#6e7478', shape: 'axe', rarity: 'rare',
    equip: ['melee', 'primary', 'secondary'], weapon: 'axe', stats: { damage: 1.8, speed: 0.6, reach: 0.3 },
    description: 'Huge damage and a little extra reach, but slow to swing.' }),
  hunting_bow: def({ id: 'hunting_bow', name: 'Hunting bow', short: 'HBW', category: 'weapon', maxStack: 1, color: '#6d4424', shape: 'bow', rarity: 'uncommon',
    equip: ['primary', 'secondary'], weapon: 'bow', stats: { damage: 1.2, speed: 1.1 },
    description: 'Stronger draw weight: more damage, slightly faster draw.' }),
  compound_bow: def({ id: 'compound_bow', name: 'Compound bow', short: 'CMP', category: 'weapon', maxStack: 1, color: '#2c2f33', shape: 'bow', rarity: 'epic',
    equip: ['primary', 'secondary'], weapon: 'bow', stats: { damage: 1.5, speed: 1.3 },
    description: 'Pulleys and cams: heavy hits, fast draw, flat arrows.' }),
  // ---- Legacy valuables (old saves only; no use)
  gpu: def({ id: 'gpu', name: 'Graphics card', short: 'GPU', category: 'valuable', maxStack: 1, color: '#26313a', shape: 'box', rarity: 'epic', w: 2,
    description: 'Old valuable from an earlier version. It has no use and is not kept after a raid.' }),
  gold_bar: def({ id: 'gold_bar', name: 'Gold bar', short: 'AU', category: 'valuable', maxStack: 1, color: '#f0c419', shape: 'box', rarity: 'legendary',
    description: 'Old valuable from an earlier version. It has no use and is not kept after a raid.' }),
  bunker_key: def({ id: 'bunker_key', name: 'Extraction key', short: 'KEY', category: 'key', maxStack: 1, color: '#e0b44a', shape: 'gem', rarity: 'rare',
    description: 'Opens the tunnel extraction at the end of the west road. Used up only when you extract successfully. Found in crates.' }),
  // Dungeon clues (v1.162.0): one per raid at most, kept only during the raid (not taken home), used up by the transfer.
  factory_note: def({ id: 'factory_note', name: 'Factory Access Note', short: 'NOTE', category: 'key', maxStack: 1, color: '#f1e6c8', shape: 'note', rarity: 'epic',
    description: 'A crumpled page with a hand-drawn map. Keep it in your backpack: the hidden factory entrance shows on your minimap.' }),
  sewer_note: def({ id: 'sewer_note', name: 'Sewer Access Note', short: 'NOTE', category: 'key', maxStack: 1, color: '#c9d2a8', shape: 'note', rarity: 'epic',
    description: 'A damp, dirty page with a drain map. Keep it in your backpack: the hidden sewer entrance shows on your minimap.' }),
  freezer_note: def({ id: 'freezer_note', name: 'Freezer Access Note', short: 'NOTE', category: 'key', maxStack: 1, color: '#e9eef2', shape: 'note', rarity: 'epic',
    description: 'An old frozen document stamped with a freezer sign. Keep it in your backpack: the hidden freezer entrance inside the Mega Mart shows on your minimap.' }),
  // Reward crates (v1.158.0, task rewards): opened from the lobby stash, never taken into a raid.
  crate_common: def({ id: 'crate_common', name: 'Common Equipment Crate', short: 'CRT', category: 'crate', maxStack: 10, color: '#7fa0b8', shape: 'crate', rarity: 'uncommon',
    description: 'Open it in your stash for 2 pieces of random equipment.' }),
  crate_rare: def({ id: 'crate_rare', name: 'Rare Equipment Crate', short: 'CRT', category: 'crate', maxStack: 10, color: '#4a90e2', shape: 'crate', rarity: 'rare',
    description: 'Open it in your stash for 2 pieces of Rare or better equipment.' }),
  crate_legendary: def({ id: 'crate_legendary', name: 'Legendary Equipment Crate', short: 'CRT', category: 'crate', maxStack: 10, color: '#f0a030', shape: 'crate', rarity: 'legendary',
    description: 'Open it in your stash: one guaranteed Legendary item plus one Epic item. Their stats are still random.' }),
  crate_weapon: def({ id: 'crate_weapon', name: 'Weapon Crate', short: 'CRT', category: 'crate', maxStack: 10, color: '#b9653a', shape: 'crate', rarity: 'rare',
    description: 'Open it in your stash for one random weapon (Uncommon or better).' }),
  crate_armor: def({ id: 'crate_armor', name: 'Armor Crate', short: 'CRT', category: 'crate', maxStack: 10, color: '#6d8a4a', shape: 'crate', rarity: 'rare',
    description: 'Open it in your stash for one body armour and one helmet (Uncommon or better).' }),
  // Storage boxes (v1.193.0, task rewards): one stash slot each, open it for 10 slots of one kind of item. Stash only.
  box_armor: def({ id: 'box_armor', name: 'Armour Box', short: 'BOX', category: 'storage', maxStack: 1, color: '#6d8a4a', shape: 'crate', rarity: 'uncommon',
    description: 'Takes one stash slot and holds 10 pieces of body armour and helmets. Open it in your stash.' }),
  box_weapon: def({ id: 'box_weapon', name: 'Weapon Box', short: 'BOX', category: 'storage', maxStack: 1, color: '#b9653a', shape: 'crate', rarity: 'uncommon',
    description: 'Takes one stash slot and holds 10 weapons. Open it in your stash.' }),
  box_ammo: def({ id: 'box_ammo', name: 'Ammo Box', short: 'BOX', category: 'storage', maxStack: 1, color: '#c9a24a', shape: 'crate', rarity: 'uncommon',
    description: 'Takes one stash slot and holds 10 stacks of rounds and bolas. Open it in your stash.' }),
  box_med: def({ id: 'box_med', name: 'Medical Box', short: 'BOX', category: 'storage', maxStack: 1, color: '#d9534f', shape: 'crate', rarity: 'uncommon',
    description: 'Takes one stash slot and holds 10 stacks of bandages. Open it in your stash.' }),
  box_scrap: def({ id: 'box_scrap', name: 'Scrap Box', short: 'BOX', category: 'storage', maxStack: 1, color: '#8a8f96', shape: 'crate', rarity: 'uncommon',
    description: 'Takes one stash slot and holds 10 stacks of scrap parts. The workbench uses the parts inside too.' }),
  // Dec 2026: building materials (the build hammer uses them). Only good in the raid they were found in.
  planks: def({ id: 'planks', name: 'Wood planks', short: 'PLK', category: 'building', maxStack: 60, color: '#c8915a', shape: 'box',
    description: 'Rough planks. Take out the build hammer (B) to make foundations, walls, floors, ramps and doors from them.' }),
  metal_sheet: def({ id: 'metal_sheet', name: 'Metal sheets', short: 'MTL', category: 'building', maxStack: 60, color: '#8fb3c9', shape: 'box',
    description: 'Steel sheets from the repair garage. Metal pieces are the strongest (about four times wood) but the slowest to build, and need a metal cutter.' }),
  bricks: def({ id: 'bricks', name: 'Bricks', short: 'BRK', category: 'building', maxStack: 60, color: '#d0654a', shape: 'box',
    description: 'Old red bricks from Warehouse 1. Brick pieces are about two and a half times as strong as wood and need a crowbar.' }),
  // v1.172.0: what you get when you scrap gear in the stash; spent at the camp workbench.
  scrap: def({ id: 'scrap', name: 'Scrap parts', short: 'SCR', category: 'material', maxStack: 99, color: '#b9b2a6', shape: 'box',
    description: 'Screws, plates and straps from scrapped gear. Spend them at a workbench for bandages, bolas and repairs.' }),
  // v1.196.0: courier task items — only placed in a raid while their task is active, not kept after the raid.
  q_receipt: def({ id: 'q_receipt', name: 'Till receipt roll', short: 'RCT', category: 'quest', maxStack: 1, color: '#efe6d0', shape: 'note', rarity: 'rare',
    description: 'A long till receipt from the Mega Mart. Someone wants to know what was bought on the last day.' }),
  q_logbook: def({ id: 'q_logbook', name: 'Station logbook', short: 'LOG', category: 'quest', maxStack: 1, color: '#6a4a2a', shape: 'note', rarity: 'rare',
    description: "The petrol station's logbook: who filled up before the crash." }),
  q_photo: def({ id: 'q_photo', name: 'Old photograph', short: 'PHO', category: 'quest', maxStack: 1, color: '#d8c9a6', shape: 'note', rarity: 'rare',
    description: 'A faded family photo found in the park.' }),
  q_plug: def({ id: 'q_plug', name: 'Spark plug', short: 'PLG', category: 'quest', maxStack: 5, color: '#c9ced4', shape: 'gem', rarity: 'rare',
    description: 'A spark plug from the Repair Garage. Bring three.' }),
  q_manifest: def({ id: 'q_manifest', name: 'Delivery manifest', short: 'MNF', category: 'quest', maxStack: 1, color: '#f1e6c8', shape: 'note', rarity: 'rare',
    description: 'The last delivery list of a warehouse.' }),
  q_blueprint: def({ id: 'q_blueprint', name: 'Blueprint tube', short: 'BPT', category: 'quest', maxStack: 1, color: '#3f6fb0', shape: 'cyl', rarity: 'rare',
    description: 'A tube of building plans from the Construction Site.' }),
  q_dogtag: def({ id: 'q_dogtag', name: 'Dog tag', short: 'TAG', category: 'quest', maxStack: 5, color: '#b8bec4', shape: 'gem', rarity: 'rare',
    description: "A soldier's dog tag from the Military Base. Bring three." }),
  q_crystal: def({ id: 'q_crystal', name: 'Alien crystal shard', short: 'CRY', category: 'quest', maxStack: 5, color: '#b46cff', shape: 'gem', rarity: 'rare',
    description: 'A glowing purple shard from the UFO crash. Handle with care.' }),
  q_usb: def({ id: 'q_usb', name: 'FBI USB stick', short: 'USB', category: 'quest', maxStack: 1, color: '#2a2f36', shape: 'box', rarity: 'rare',
    description: 'Evidence from the FBI camp at the UFO crash.' }),
  q_blackbox: def({ id: 'q_blackbox', name: 'Flight recorder', short: 'BOX', category: 'quest', maxStack: 1, color: '#f07a20', shape: 'box', rarity: 'rare',
    description: "The crashed helicopter's black box (it is orange)." }),
  q_package: def({ id: 'q_package', name: 'Sealed package', short: 'PKG', category: 'quest', maxStack: 1, color: '#c79b5a', shape: 'box', rarity: 'rare',
    description: 'A sealed package. It must be out of the raid within 6 minutes of picking it up.' }),
  q_fuse: def({ id: 'q_fuse', name: 'Old fuse', short: 'FUS', category: 'quest', maxStack: 1, color: '#d9b44a', shape: 'cyl', rarity: 'rare',
    description: 'A big industrial fuse from the Abandoned Factory.' }),
  q_valve: def({ id: 'q_valve', name: 'Valve wheel', short: 'VLV', category: 'quest', maxStack: 1, color: '#b23a2a', shape: 'gem', rarity: 'rare',
    description: 'A rusty valve wheel from the Abandoned Sewers.' }),
  q_meattag: def({ id: 'q_meattag', name: 'Meat tag', short: 'MTG', category: 'quest', maxStack: 1, color: '#e9eef2', shape: 'note', rarity: 'rare',
    description: 'A frozen meat tag from the Abandoned Freezer, with a strange number on it.' }),
  q_radio: def({ id: 'q_radio', name: 'Radio part', short: 'RAD', category: 'quest', maxStack: 5, color: '#5a7a5a', shape: 'box', rarity: 'rare',
    description: 'A part of an old army radio. Five of them could send a signal.' }),
  // v1.196.0: fixes worn armour, helmets and weapons in the stash (workbench, crates).
  repair_kit: def({ id: 'repair_kit', name: 'Repair kit', short: 'FIX', category: 'material', maxStack: 5, color: '#e07a2e', shape: 'box', rarity: 'rare', use: 'repair', quick: true,
    description: 'Tools, rivets and leather patches. One use: makes a worn armour piece, helmet or weapon as good as new. In a raid it fixes your most worn equipped piece. Rare — bosses carry one.' }),
  circuit: def({ id: 'circuit', name: 'Circuit board', short: 'PCB', category: 'valuable', maxStack: 1, color: '#2ecc71', shape: 'box', w: 2, rarity: 'uncommon',
    description: 'Old valuable from an earlier version. It has no use and is not kept after a raid.' }),
};

/** Pre-update items: definitions stay for save compatibility, but nothing generates them any more. */
export const LEGACY_ITEMS = ['water', 'food', 'watch', 'ring', 'gold_bar', 'gpu', 'circuit',
  'hardhat', 'riot_helmet', 'ballistic_helmet', 'vest', 'plate_carrier', 'heavy_plate',
  'machete', 'sledgehammer', 'hunting_bow', 'compound_bow',
  'bow', 'stone_shooter', 'arrows', 'stones']; // v1.240.0: replaced by rifles + rounds (old saves are converted in stripCurrency)
for (const id of LEGACY_ITEMS) ITEMS[id].legacy = true;
/** True if this item may be created by loot, enemies or raid rewards. */
export const isGeneratable = (def: string) => !!ITEMS[def] && !ITEMS[def].legacy;

/**
 * One stack/item. Equipment items are unique instances: uid + rolled rarity + stats, plus current durability.
 * Ammo stacks only use def + qty.
 */
export interface ItemStack {
  def: string; qty: number;
  dur?: number; // current durability (max is stats.durability)
  uid?: string;
  rarity?: Rarity;
  stats?: Record<string, number>;
  /** Firearms: rounds loaded in the magazine (Dec 2026). */
  mag?: number;
  /** v1.235.0: round type in the magazine (default = the gun's first ammo) */
  magAmmo?: string;
  /** Came out of a reward crate: never counts for "find it in a raid" task objectives. */
  crate?: boolean;
  /** Storage box contents (v1.193.0): a box takes one stash slot and holds this many slots of one kind of item. */
  box?: (ItemStack | null)[];
}
export const rarityOf = (st: ItemStack): Rarity => st.rarity ?? ITEMS[st.def].rarity;
export type { Inventory } from './inventory';
/** New stack with full durability for armour. */
export function newStack(def: string, qty = 1): ItemStack {
  const a = ITEMS[def].armor;
  return a ? { def, qty, dur: a.durability } : { def, qty };
}

/** [item, weight, minQty, maxQty] */
export const LOOT_TABLE: [string, number, number, number][] = [
  ['arrows', 22, 4, 10],
  ['bandage', 14, 1, 2],
  ['water', 12, 1, 1],
  ['food', 12, 1, 2],
  ['watch', 6, 1, 1],
  ['ring', 6, 1, 2],
  ['circuit', 8, 1, 1],
  ['bow', 5, 1, 1],
  ['axe', 3, 1, 1],
];

