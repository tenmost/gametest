// Enemy voice lines (v1.126.0, Dainis): short barks by situation and enemy class, spoken with the browser's
// text-to-speech (no recorded files) + a WebAudio effect per class. Kid-friendly: no swearing, no gore.
import type { EnemyKind } from '../sim/ai/enemyConfig';

export type VoiceCat = 'suspect' | 'spot' | 'again' | 'taunt' | 'search' | 'lost' | 'hurt';

/** How each class sounds: speech pitch / rate (Web Speech, 0–2 / 0.1–10) and the effect layered on top. */
export const VOICE_STYLE: Record<EnemyKind, { pitch: number; rate: number; fx: 'nervous' | 'rough' | 'radio' | 'growl' | 'boom'; range: number }> = {
  scavenger: { pitch: 1.45, rate: 1.18, fx: 'nervous', range: 30 }, // slightly higher, nervous
  bandit: { pitch: 0.72, rate: 1.05, fx: 'rough', range: 32 }, // rougher, aggressive
  elite: { pitch: 0.95, rate: 1.1, fx: 'radio', range: 34 }, // confident, military radio
  miniboss: { pitch: 0.35, rate: 0.92, fx: 'growl', range: 42 }, // deeper, a bit distorted
  boss: { pitch: 0.1, rate: 0.82, fx: 'boom', range: 48 }, // very deep, powerful
};

export const LINES: Record<EnemyKind, Record<VoiceCat, string[]>> = {
  scavenger: {
    suspect: ["H-hey, who's there?", 'Did you hear that?', 'Something moved over there...', "Hello? I-I'm armed!"],
    spot: ['Stay back! Stay back!', "I got company!", 'Hostile spotted! Oh no, oh no...', "That's my loot, get away!"],
    again: ["There you are! Don't come closer!", 'I see you again!'],
    taunt: ["Just leave me alone!", "I'm not scared of you!", "You picked the wrong guy... I hope."],
    search: ['Where did he go?', "Come out... please don't come out.", "I know you're around here..."],
    lost: ['Phew... must have been the wind.', 'Okay... okay. Gone.', "I'm getting out of here next time."],
    hurt: ['Ow! Ow!', 'Hey, that hurt!', 'Not fair!'],
  },
  bandit: {
    suspect: ["Hey! Who's there?", 'Somebody sneaking around?', 'I heard something...'],
    spot: ['Hostile spotted!', 'Get out of my territory!', "I got company!", 'You picked the wrong fight!'],
    again: ['There you are!', "Found you!", "Can't hide from me!"],
    taunt: ["You're not getting out alive!", 'Is that all you got?', 'Come on, fight me!', "This turf is mine!"],
    search: ['Where did he go?', "Come out and fight!", "I know you're here!"],
    lost: ['Coward ran off.', 'Next time, rat.', 'Back to my post.'],
    hurt: ['Lucky shot!', "You'll pay for that!", 'Argh!'],
  },
  elite: {
    suspect: ['Movement. Checking it out.', 'Possible contact. Moving in.', 'Hold. I heard something.'],
    spot: ['Contact! Hostile spotted!', 'Intruder in the sector!', 'Target acquired. Engaging.'],
    again: ['Target reacquired!', 'Eyes on target!'],
    taunt: ["You're not getting out alive.", 'Surrender is not an option.', 'Pinning the target. Close in!'],
    search: ['Target lost. Sweeping the area.', 'Where did he go? Check the corners.', 'Stay sharp. He is close.'],
    lost: ['Area clear. Returning to post.', 'All clear. Holding position.'],
    hurt: ["I'm hit!", 'Taking fire!'],
  },
  miniboss: {
    suspect: ["Who's messing in my garage?", 'I hear you creeping...'],
    spot: ['You picked the wrong garage!', 'Fresh parts for my workshop!', 'Get out of my territory!'],
    again: ['Back for more?', 'There you are, little wrench!'],
    taunt: ["You're not getting out alive!", "I'll take you apart, bolt by bolt!", 'Nobody leaves my garage!'],
    search: ["Where did you go? Come out!", "I'll find you, little mouse."],
    lost: ['Hmph. Back to work.'],
    hurt: ['Is that all?', 'You scratched my paint!'],
  },
  boss: {
    suspect: ['Who dares enter my hall?', 'I smell a visitor...'],
    spot: ['You picked the wrong fight!', 'Welcome to my hall... forever.', 'Nobody escapes the Butcher!'],
    again: ['There you are!', 'I see you!'],
    taunt: ["You're not getting out alive!", 'Run, little one, run!', 'This hall is mine!'],
    search: ['Where did you go? Come back!', 'Hiding will not save you!'],
    lost: ['Coward.'],
    hurt: ['Ha! That tickles!', 'You will regret that!'],
  },
};
