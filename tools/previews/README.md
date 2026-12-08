Catalog HOVER PREVIEWS (v1.186.0): a short muted gameplay clip `/<game>/preview.mp4` plays over the catalog card when the mouse is on it.
Clips are REAL gameplay recorded from the game itself with Playwright (Chrome) — a bot plays, nothing is faked.

1. `python3 <game>.py` — opens `<game>/game.html` from disk (rroute.py, no server), starts a match and lets a bot play, records `/tmp/jjrec/v_<game>/*.webm` (800×500):
   needle.py (Endless, bot aims at the 100 hole) · bike.py 6 (level 7 Big Air, stunt_bot.js pilot + one back-flip) · fiar.py (Easy CPU, power-ups, our side = the game's own hard AI) ·
   sea.py (Easy CPU, power-ups, our side = the game's own hard AI) · blaze.py (4 dragon battle, our dragon = the game's own hard CPU)
2. Look at frames, pick the best 6–6.5 s (a win / SUNK / FLIP / PERFECT in it).
3. `./enc.sh <game> <start s> <length s> [crop w:h:x:y]` → `/tmp/jjrec/out/<game>.mp4` (480×300 H.264, no sound, ~70–125 KB). Used: needle-drop 6 6 · stunt-bike 3.6 6 · four-in-a-row 4.2 6.5 720:450:40:25 · sea-battle 26.8 6.5 680:425:60:30 · dragon-blaze 24.5 6.5 680:425:50:58
4. Copy to `<game>/preview.mp4`, give the catalog card's `.pic` `data-prev="/<game>/preview.mp4?v=N"`; bump ?v= when remade.
Not done: RPS Rivals (Three.js) and Fallscar (Babylon.js) load their 3D engine from jsDelivr, which this recording setup can't reach — they need a screen recording.
