// Achievements (v1.228.0, Dainis: "pop a message like a log — you killed this boss the first, second, fifth time — with a
// share button for every single thing"). PURE: no DOM. The raid code reports facts the moment they happen
// (`achFact`), this file decides which achievements that unlocks and keeps the record in the profile (`Profile.ach`).
// Once-only achievements have a fixed id; repeatable milestones (boss kills, raids held, pieces built…) get one id per
// milestone (`boss:all:5`), so they can never unlock twice but every new milestone is a new achievement.

export interface Ach {
  id: string;
  icon: string;
  title: string;
  desc: string;
  /** the ready-made line for social sharing */
  share: string;
  /** a number for the share card ("10 boss kills") */
  stat?: string;
  /** unlocked at (ms) */
  t: number;
}
export interface AchState {
  /** id → unlocked at (ms): never unlocks twice */
  got: Record<string, number>;
  /** running counters for the repeatable milestones */
  n: Record<string, number>;
  /** newest first, max LOG_MAX: what the history window lists (and shares again) */
  log: Ach[];
  /** legendary items already counted (uids), so carrying the same one around never counts again */
  leg?: string[];
}
export const LOG_MAX = 150;
export const newAch = (): AchState => ({ got: {}, n: {}, log: [] });

/** milestones of the repeatable achievements */
export const MILES = [1, 2, 3, 5, 10, 25, 50, 100, 250, 500];
const PIECE_MILES = [10, 25, 50, 100, 250, 500, 1000];

export const PLACE_NAME: Record<string, string> = {
  megamart: 'Mega Mart', petrol: 'Petrol Station', garage: 'Repair Garage', military: 'Military Outpost',
  construction: 'Construction Site', depot1: 'Warehouse 1', depot2: 'Warehouse 2', heli: 'Helicopter Crash',
  park: 'Central Park', rec: 'Recreation Area',
};

export type AchFact =
  | { k: 'boss'; key: string; name: string; friends: boolean }
  /** a friend landed the killing blow while I was close by */
  | { k: 'bossHelp'; name: string }
  | { k: 'built'; kind: string }
  | { k: 'purge' }
  | { k: 'area'; id: string }
  | { k: 'dungeonIn'; id: string; name: string }
  | { k: 'dungeonClear'; id: string; name: string }
  | { k: 'legend'; uid: string; name: string }
  | { k: 'lock'; name: string }
  | { k: 'task'; title: string };


/** Apply one fact. Returns the new state and the achievements it unlocked (in show order). */
export function achFact(prev: AchState | undefined, f: AchFact, now = Date.now()): { state: AchState; got: Ach[] } {
  const s: AchState = prev ? { got: { ...prev.got }, n: { ...prev.n }, log: prev.log.slice(), leg: prev.leg?.slice() } : newAch();
  const got: Ach[] = [];
  const give = (a: Omit<Ach, 't'>) => {
    if (s.got[a.id]) return;
    s.got[a.id] = now;
    const full = { ...a, t: now };
    got.push(full);
    s.log.unshift(full);
  };
  const bump = (key: string, by = 1) => { const b = s.n[key] ?? 0; s.n[key] = b + by; return [b, b + by] as const; };
  const crossed = (key: string, miles: number[], by = 1) => { const [a, b] = bump(key, by); return miles.filter((m) => m > a && m <= b); };

  switch (f.k) {
    case 'boss': {
      for (const m of crossed('boss', MILES)) give(m === 1
        ? { id: 'boss:all:1', icon: '💀', title: 'First Boss Down', desc: `You defeated ${f.name}. The first of many.`, share: 'I just defeated my first boss in Fallscar! Can you survive?', stat: '1 boss kill' }
        : { id: `boss:all:${m}`, icon: '🏆', title: `Boss Hunter ×${m}`, desc: `${m} boss kills in total.`, share: `${m} boss kills and counting in Fallscar. Think you can beat me?`, stat: `${m} boss kills` });
      for (const m of crossed(`boss:${f.key}`, MILES)) if (m > 1 || s.n.boss! > 1) give({
        id: `boss:${f.key}:${m}`, icon: '⚔️', title: m === 1 ? `${f.name} Defeated` : `${f.name} ×${m}`,
        desc: m === 1 ? `You defeated ${f.name} for the first time.` : `That's ${m} times you have beaten ${f.name}.`,
        share: m === 1 ? `I just took down ${f.name} in Fallscar! Who's next?` : `I've beaten ${f.name} ${m} times in Fallscar. Think you can do it once?`,
        stat: `${m}× ${f.name}`,
      });
      if (f.friends) teamBoss(f.name);
      break;
    }
    case 'bossHelp': teamBoss(f.name); break;
    case 'built': {
      if (f.kind === 'found') give({ id: 'base:first', icon: '🏠', title: 'Home Sweet Home', desc: 'You laid the first foundation of your base.', share: 'My first survival base is officially built in Fallscar. The apocalypse isn\'t stopping me!' });
      if (f.kind === 'bench') give({ id: 'base:bench', icon: '🔨', title: 'Workshop Open', desc: 'You built a workbench.', share: 'My workshop is up and running in Fallscar. Time to make some tools!' });
      if (f.kind === 'bed') give({ id: 'base:bed', icon: '🛏️', title: 'A Place to Sleep', desc: 'You built a sleeping mat — you wake up here if you fall.', share: 'Built a safe place to sleep in Fallscar. If I fall, I come right back!' });
      if (f.kind === 'sentry') give({ id: 'base:sentry', icon: '🏹', title: 'Watchful Guard', desc: 'You built your first sentry.', share: 'My base has its own sentry now in Fallscar. Raiders, come and try!' });
      for (const m of crossed('pieces', PIECE_MILES)) give({ id: `base:pieces:${m}`, icon: '🧱', title: `Builder ×${m}`, desc: `${m} base pieces built.`, share: `${m} base pieces built in Fallscar. My fortress keeps growing!`, stat: `${m} pieces built` });
      break;
    }
    case 'purge':
      for (const m of crossed('purge', MILES)) give(m === 1
        ? { id: 'purge:1', icon: '🛡️', title: 'Survived the First Raid', desc: 'Raiders attacked your base and you held them off.', share: 'Raiders attacked my base in Fallscar — and I held the line!', stat: '1 raid defended' }
        : { id: `purge:${m}`, icon: '🛡️', title: `Base Defender ×${m}`, desc: `You defended your base ${m} times.`, share: `${m} raids defended in Fallscar. My base still stands!`, stat: `${m} raids defended` });
      break;
    case 'area': {
      const nm = PLACE_NAME[f.id]; if (!nm) break;
      if (s.got[`area:${f.id}`]) break;
      give({ id: `area:${f.id}`, icon: '🧭', title: `Discovered: ${nm}`, desc: `You found the ${nm}.`, share: `I just explored the ${nm} in Fallscar. What's hiding in there…?` });
      const all = Object.keys(PLACE_NAME).every((k) => s.got[`area:${k}`]);
      if (all) give({ id: 'area:all', icon: '🗺️', title: 'Explorer', desc: 'You have been to every place on the map.', share: 'I have explored the whole Fallscar map. Nowhere left to hide!' });
      break;
    }
    case 'dungeonIn':
      give({ id: `dg:in:${f.id}`, icon: '🚪', title: `Discovered: ${f.name}`, desc: `You found the hidden entrance to the ${f.name}.`, share: `I found a hidden dungeon in Fallscar: the ${f.name}. Dare to follow?` });
      break;
    case 'dungeonClear': {
      give({ id: `dg:clear:${f.id}`, icon: '🗝️', title: `${f.name} Cleared`, desc: `You cleared the ${f.name}.`, share: `I just cleared the ${f.name} in Fallscar! Can you survive it?` });
      for (const m of crossed('dungeons', MILES)) if (m > 1) give({ id: `dg:all:${m}`, icon: '🗝️', title: `Dungeon Crawler ×${m}`, desc: `${m} hidden dungeons cleared.`, share: `${m} dungeons cleared in Fallscar. Who's brave enough to join me?`, stat: `${m} dungeons cleared` });
      break;
    }
    case 'legend': {
      const seen = (s.leg ??= []);
      if (seen.includes(f.uid)) break;
      seen.push(f.uid); if (seen.length > 200) seen.splice(0, seen.length - 200);
      for (const m of crossed('legend', MILES)) give(m === 1
        ? { id: 'legend:1', icon: '🌟', title: 'Legendary Find', desc: `You found a Legendary ${f.name}.`, share: `I just found a LEGENDARY ${f.name} in Fallscar! Jealous?`, stat: 'Legendary' }
        : { id: `legend:${m}`, icon: '🌟', title: `Legend Collector ×${m}`, desc: `${m} legendary items found.`, share: `${m} legendary items found in Fallscar. Think you can top that?`, stat: `${m} legendaries` });
      break;
    }
    case 'lock':
      give({ id: `lock:${f.name}`, icon: '🔓', title: `Broke In: ${f.name}`, desc: `You broke into the ${f.name}. It stays open for good.`, share: `I just broke into the ${f.name} in Fallscar. Nothing stays locked forever!` });
      break;
    case 'task': {
      if (s.got[`task:${f.title}`]) break;
      const [, b] = bump('tasks');
      give({ id: `task:${f.title}`, icon: '✅', title: 'Task Complete', desc: f.title, share: `Another mission completed in Fallscar: “${f.title}”. The fight for survival continues!`, stat: `${b} tasks done` });
      break;
    }
  }
  if (s.log.length > LOG_MAX) s.log.length = LOG_MAX;
  return { state: s, got };

  function teamBoss(name: string) {
    for (const m of crossed('bossTeam', MILES)) give(m === 1
      ? { id: 'team:1', icon: '🤝', title: 'Stronger Together', desc: `You and your friends defeated ${name}.`, share: 'My friends and I just took down a boss together in Fallscar. Join our crew!' }
      : { id: `team:${m}`, icon: '🤝', title: `Squad Goals ×${m}`, desc: `${m} bosses defeated with friends.`, share: `${m} bosses down with my crew in Fallscar. Want in?`, stat: `${m} team boss kills` });
  }
}
