"""Builds the joyjoy.gg GAME PAGES (v1.78.0, Dainis: "like y8.com — game in a frame, ads at the side, About and How to play
under the game, all on one page"). For every game: /<game>/index.html = page with the game in an iframe (/<game>/game.html),
title bar (full screen, share), side column (ad + more games), About / How to play / modes / extras / tips / FAQ under it,
JSON-LD (Breadcrumb + VideoGame + FAQPage). /<game>/about/ = redirect to /<game>/#how-to-play (old links keep working).
Edit the texts below and run from the repo root:  python3 tools/make_game_pages.py"""
import json, html, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from site_chrome import chrome, head_links
CHROME, SITE_LINKS = chrome(), head_links()
B = 'https://www.joyjoy.gg'
HEADLINE = open('tools/site_head.html').read().rstrip('\n')  # adsense meta + consent defaults + GTM + consent.js + theme.js + ad loader

GAMES = {
 'four-in-a-row': dict(
  name='Four in a Row', emoji='🔴🟡',
  title='Four in a Row — Free Connect 4 Game Online | joyjoy.gg',
  desc='Play Four in a Row free in your browser: drop your discs and connect four. Play the computer (easy, normal, hard), a friend on the same device or online. Learn the rules, power-ups and tips.',
  sub='FREE CONNECT-FOUR GAME ONLINE',
  genre=['Board game', 'Puzzle', 'Strategy'], modes=['SinglePlayer', 'MultiPlayer'],
  lead='Four in a Row is the classic “connect four” board game, made for your browser. Drop your coloured discs into the board and be the first to line up four — across, up and down or diagonally. Play against the computer on three levels, with a friend on the same device, or online against a friend or a random player. Funny anime characters cheer, worry and cry along with every move.',
  rules=['The board has <b>7 columns and 6 rows</b>. Pick a column and your disc drops to the lowest free square.',
         'Players take turns. You have <b>20 seconds</b> for each move — if time runs out, a random move is made for you.',
         '<b>Line up four of your discs</b> in a row — across, up and down or diagonally — to win.',
         'If the board fills up and nobody has four, the game is a draw. The other player starts the next game.'],
  keys='On a computer you can also use the arrow keys and Enter, or the number keys 1–7.',
  modes_cards=[('🤖 VS Computer', 'Three levels: Easy for little players, Normal for a fair fight and Hard for real thinkers.'),
               ('👥 2 players', 'Play with a friend or family member on the same phone, tablet or computer.'),
               ('🌍 Online', 'Send a friend a link, pick someone from the players list or find a random player.'),
               ('🎯 Classic or ⚡ power-ups', 'Before each game choose the classic rules or the version with power-ups.')],
  extra_title='Power-ups',
  extra_intro='In the power-up version each player starts with one random power and gets a new one every 4 turns (you can hold up to 3).',
  extra_cards=[('💣 Bomb', 'Lands on top of a column and clears the 3×3 squares around it. Discs above fall down.'),
               ('🪨 Stone', 'Drops a stone that belongs to nobody and blocks lines.'),
               ('⚡ Double', 'Drop two discs in a row.')],
  tips=['Take the middle column early — it is part of the most lines.',
        'Look for two ways to win at once: your rival can only block one.',
        'Before you drop a disc, check that you do not give your rival the square on top of it.',
        'Keep a bomb for when your rival is about to win.'],
  faq=[('Is Four in a Row free?', 'Yes. Four in a Row on joyjoy.gg is free to play, with no download and no account needed.'),
       ('Can I play Four in a Row online with a friend?', 'Yes. Open ONLINE, send your friend the invite link or pick them from the players list. You can also find a random player.'),
       ('Can two people play on one device?', 'Yes. Choose 2 PLAYERS and take turns on the same phone, tablet or computer.'),
       ('Is it the same as Connect 4?', 'It is the same classic idea — four in a row wins — with our own characters and optional power-ups.'),
       ('Does it work on phones?', 'Yes. It runs in the browser on phones, tablets and computers. Turn your phone sideways and tap once to play full screen.')]),
 'sea-battle': dict(
  name='Sea Battle', emoji='🚢',
  title='Sea Battle — Free Battleship Game Online | joyjoy.gg',
  desc='Play Sea Battle free in your browser: hide your ships and sink the enemy fleet. Play the computer (easy, normal, hard) or a friend online, with power-ups and a funny pirate crew.',
  sub='FREE BATTLESHIP-STYLE GAME ONLINE',
  genre=['Board game', 'Strategy'], modes=['SinglePlayer', 'MultiPlayer'],
  lead='Sea Battle is the classic battleship game for your browser. Hide your fleet on the sea, then take turns firing at your rival’s board. Find their ships, sink them one by one and be the first to send the whole enemy fleet to the bottom of the sea. Play against the computer or a friend online, with power-ups and a cartoon crew of captains, sailors and pirates.',
  rules=['Each player has a <b>10×10 sea</b> with squares from A1 to J10.',
         'Hide your <b>fleet of 10 ships</b>: one of 4 squares, two of 3, three of 2 and four of 1. Ships may not touch each other, not even at the corners. Drag a ship to move it and use ↻ to turn it.',
         'Take turns firing at a square on your rival’s sea. A <b>hit lets you shoot again</b>; a miss ends your turn.',
         'When a ship sinks, every square around it is marked, because no other ship can be there.',
         '<b>Sink all 10 enemy ships to win.</b> You have 20 seconds for each shot.'],
  keys='Type a square like B7 and press FIRE, tap a square twice on a phone, or aim with the arrow keys and fire with Enter on a computer.',
  modes_cards=[('🤖 VS Computer', 'Easy, Normal and Hard. The Hard admiral really hunts your ships!'),
               ('🌍 Online', 'Invite a friend with a link, pick someone from the players list or find a random player. Both hide their ships at the same time.'),
               ('🎯 Classic or ⚡ power-ups', 'Before each game choose the classic rules or the version with power-ups.')],
  extra_title='Power-ups',
  extra_intro='With power-ups on, each player starts with one and gets a new one every 3 turns (up to 3).',
  extra_cards=[('📡 Radar', 'Scans 3×3 squares and shows hidden ship parts. It does not end your turn.'),
               ('💥 Cross bomb', 'Hits 5 squares at once in a + shape.'),
               ('⚡ Extra shot', 'Gives you one more try — one miss is forgiven.')],
  tips=['After a hit, try the squares next to it to find which way the ship goes.',
        'While hunting, shoot every second square like a chessboard — every ship of 2 or more squares will be found.',
        'Spread your own ships out and use the edges — your rival will look in the middle first.',
        'Use the radar while you are still searching, and the bomb when you already have a hit.'],
  faq=[('Is Sea Battle free?', 'Yes. Sea Battle on joyjoy.gg is free, with no download and no account needed.'),
       ('Is it the same as Battleship?', 'It is the same classic idea — hide your ships and sink the enemy fleet — with our own crew and optional power-ups.'),
       ('Can I play Sea Battle online with friends?', 'Yes. Open ONLINE and send your friend the link, pick them from the players list or find a random player.'),
       ('Why can’t two people play on one device?', 'In Sea Battle your ships must stay hidden, so each player needs their own screen. Play a friend online instead.'),
       ('Does it work on phones?', 'Yes. It runs in the browser on phones, tablets and computers. On touch screens the first tap only aims, so big fingers don’t fire by mistake.')]),
 'dragon-blaze': dict(
  name='Dragon Blaze', emoji='🐉',
  title='Dragon Blaze — Free Dragon Battle Game Online | joyjoy.gg',
  desc='Play Dragon Blaze free in your browser: fly your little dragon, breathe fire, burn the bushes and be the last dragon standing before the lava closes in. Vs the computer, 4 dragons or a friend online.',
  sub='FREE FIRE-BREATHING ARENA GAME',
  genre=['Action', 'Arcade'], modes=['SinglePlayer', 'MultiPlayer'],
  lead='Dragon Blaze is a fast action game for your browser. Fly your little dragon around a maze of rocks and bushes, breathe fire in all four directions and burn your way to the other dragons. Bushes hide power-ups, and halfway through each round lava starts to close in from the edges. Be the last dragon standing to win the round!',
  rules=['Tap or click where your dragon should fly (on a computer you can also use the arrow keys).',
         'Press <b>FIRE</b> (or tap your dragon) to breathe fire in <b>all 4 directions</b>. You have 3 fires — they refill one by one.',
         'Fire burns bushes and stops at rocks. If a rival’s fire touches your dragon, you are out of the round.',
         'Press <b>SHIELD</b> to be safe from fire for 1 second. You can use it every 5 seconds — time it right!',
         'After 50 seconds <b>lava</b> closes in from the edges. Fly to the middle! The last dragon standing wins the round; <b>win 3 rounds</b> to win the game.'],
  keys='On a computer: arrow keys to fly, Space to breathe fire, Shift or Q/E for the shield.',
  modes_cards=[('🤖 VS Computer', 'One rival dragon on Easy, Normal or Hard.'),
               ('🐉 4 dragon battle', 'You against three computer dragons at once.'),
               ('🌍 Online', 'Play a friend with a link, pick someone from the players list or find a random player.')],
  extra_title='Power-ups',
  extra_intro='Burn bushes to find hidden power-ups.',
  extra_cards=[('🔥 Fire Orb', 'Your fire reaches one square further. Collect enough and it reaches right across the map!'),
               ('⚡ Swift Wings', 'Your dragon flies faster.')],
  tips=['Burn bushes early to find power-ups before your rivals.',
        'Never stop in a straight line with a rival who still has fire.',
        'Keep one fire for when a rival comes close, and the shield for when you can’t get away.',
        'Watch the glowing squares — that is where the lava comes next.'],
  faq=[('Is Dragon Blaze free?', 'Yes. Dragon Blaze on joyjoy.gg is free, with no download and no account needed.'),
       ('Can I play Dragon Blaze with friends?', 'Yes. Open ONLINE to play a friend, or try the 4 dragon battle against three computer dragons.'),
       ('Is it like Bomberman?', 'It is a maze battle too, but our dragons breathe fire instead of dropping bombs, and the lava makes every round end in a showdown.'),
       ('Does it work on phones?', 'Yes. Just tap where your dragon should fly. Turn your phone sideways and tap once to play full screen.')]),
}
GAMES['rps-rivals'] = dict(
  name='RPS Rivals', emoji='✊✋✌️',
  title='RPS Rivals — Free 3D Rock Paper Scissors Game Online | joyjoy.gg',
  desc='Play RPS Rivals free in your browser: 3D rock-paper-scissors duels with heroes and arenas. Battle the computer, challenge friends or climb the weekly leaderboard in ranked matches.',
  sub='FREE 3D ROCK · PAPER · SCISSORS GAME ONLINE',
  genre=['Casual', 'Strategy', 'Multiplayer'], modes=['SinglePlayer', 'MultiPlayer'],
  lead='RPS Rivals turns the classic hand game into a 3D battle. Pick a hero, choose an arena and play your card — then watch your hero fight for it. Duel the computer, challenge your friends or play ranked matches online against players from around the world. Win matches to earn crystals, level up your heroes and unlock new arenas.',
  rules=['<b>Find a match</b>, then pick a hero and one of your arenas and press READY.',
         '<b>Choose your card</b> — rock, paper or scissors — before the timer runs out. Rock beats scissors, scissors beat paper, paper beats rock. If you wait too long, a random card is played for you.',
         '<b>Win the round</b> and your rival loses a piece of health. Same card? It’s a tie.',
         '<b>Win two fights to win the match.</b> Each fight has three health segments.'],
  keys='On a computer you can click the cards or use the keys 1, 2, 3 (or R, P, S).',
  modes_cards=[('🏆 Ranked', 'The game finds you an opponent online. Ranked matches give crystals, rank and hero XP — log in to play.'),
               ('⚔️ Unranked', 'Play anyone online just for fun.'),
               ('✉️ Invite a friend', 'Challenge a friend to a 1 vs 1 duel.'),
               ('🤖 VS Computer', 'Practice against the computer and earn blue crystals with every match you finish.'),
               ('📅 Weekly leaderboard', 'Win ranked matches to climb the board. The top three each week win crystal prizes.')],
  extra_title='Heroes',
  extra_intro='Every hero shows rock, paper and scissors in their own magical way when the cards are revealed, and levels up as you play.',
  extra_cards=[('👹 Neon Oni Warlord', 'A cursed demon samurai with magenta neon magic.'),
               ('🦊 Gearfox', 'A clockwork inventor with brass gears and glowing blueprints.'),
               ('🌿 Verdant Guardian', 'A living forest spirit with roots, leaves and thorns.'),
               ('🪨 Stone Sentinel', 'An ancient stone golem who shakes the ground.'),
               ('❄️ Frostbound', 'A warrior of ancient ice and blizzards.'),
               ('🐸 Frog Ronin', 'A wandering frog samurai with fire magic.'),
               ('🪓 Ironclad Warlord', 'A Nordic iron warrior with runes and frost axes.'),
               ('🐰 Skyforge', 'A sky engineer with wind and lightning.'),
               ('🌌 Voidwalker', 'A cosmic wanderer with stars and black holes.')],
  extra2_title='Arenas',
  extra2_intro='Each arena has its own pick timer. Three are free for everyone; the others are unlocked with crystals.',
  extra2_cards=[('Orbital Temple', '10 seconds to pick. Free.'), ('Neon City', 'Only 6 seconds — think fast! Free.'),
                ('Frozen Temple', '8 seconds, with falling snow. Free.'), ('Lost Jungle', '8 seconds to pick.'),
                ('Volcanic Cavern', '7 seconds, with flying embers.'), ('Forgotten Graveyard', '10 seconds, in violet mist.')],
  tips=['Watch your rival’s last cards on the left — many players repeat their favourite.',
        'In fast arenas like Neon City, decide before the timer gets red.',
        'Log in: only then your crystals, hero levels and rank are saved.',
        'Do the daily tasks every day for extra crystals.'],
  faq=[('Is RPS Rivals free?', 'Yes. Arenas, avatars and card skins are unlocked with crystals you earn by playing.'),
       ('Do I need an account?', 'No. You can play straight away as a guest. A free account saves your crystals, wins, hero levels and unlocks, and lets you play ranked.'),
       ('How do I play with my friends?', 'Open ONLINE, press INVITE FRIEND and pick your friend. Friend matches are just for fun — rewards come from RANKED matches.'),
       ('Can I play on my phone?', 'Yes. RPS Rivals runs in the browser on computers, tablets and phones. Turn your phone sideways to play.'),
       ('What are crystals?', 'Blue crystals come from matches, daily tasks and login rewards. Pink crystals are rare: inviting friends, social tasks and events.')])

GAMES['stunt-bike'] = dict(
  name='Stunt Bike', emoji='🏍️',
  title='Stunt Bike — Free Motorbike Game Online | joyjoy.gg',
  desc='Play Stunt Bike free in your browser: ride your motorbike over hills, ramps and canyons, do flips to save time and earn 3 stars on all 12 levels. No download.',
  sub='FREE MOTORBIKE STUNT GAME ONLINE',
  genre=['Racing', 'Driving', 'Arcade'], modes=['SinglePlayer'],
  lead='Stunt Bike is a fast motorbike game for your browser. Race your bike over rolling hills, launch off ramps, jump across canyons and land on two wheels. Tilt the bike in the air with gas and brake so you land on both wheels — every flip you finish takes a second off your time, so the best riders flip their way to three stars. Twelve levels, three bikes to unlock and no download — just press gas and go.',
  rules=['There are only <b>two buttons</b>: <b>GAS</b> and <b>BRAKE</b>.',
         'Hold <b>GAS</b> to ride. Ramps, hills and even small bumps throw you into the air when you are fast.',
         'In the air <b>GAS</b> tips the bike forward and <b>BRAKE</b> tips it back. Turn the bike so <b>both wheels</b> land on the ground — land on your head and you crash.',
         'Hold <b>BRAKE</b> on a big jump to do a <b>flip</b>, then turn back in time to land. Every flip you land takes <b>1 second</b> off your time.',
         'On the ground <b>BRAKE</b> slows you down. If your rider’s head hits the ground or you fall into a canyon, you start again from the last checkpoint.',
         'Reach the <b>finish line</b> fast to earn up to <b>3 stars</b>. Stars unlock new bikes.'],
  keys='On a computer: ↑, W or Space = gas, ↓ or S = brake (in the air: ↑ leans forward, ↓ leans back / flip), R = restart, Esc = pause. On phones and tablets: GAS on the right, BRAKE on the left (in the air they tip the bike forward and back).',
  modes_cards=[('🏁 12 levels', 'From easy first rides to big air, stair steps and the Grand Finale.'),
               ('⭐ 3 stars per level', 'Finish fast for stars — each level shows the time you need.'),
               ('🔄 Flips save time', 'Every full flip you land takes a second off the clock.'),
               ('📍 Checkpoints', 'Crash? You start again from the last flag, not from the beginning.')],
  extra_title='Bikes',
  extra_intro='Collect stars to unlock faster and bouncier bikes.',
  extra_cards=[('🔴 Dirt Rider', 'Your first bike — good at everything.'),
               ('🔵 Speed Demon', 'The fastest bike on the straights. Unlock with 15 stars.'),
               ('🟢 Big Wheels', 'Big wheels that roll over bumps and spin into easy flips. Unlock with 30 stars.')],
  tips=['Keep holding GAS — speed is what makes the big jumps.',
        'Flip only on BIG jumps. On small ones there isn’t time to go all the way round.',
        'Watch the ground where you will land and tilt the bike to match it — downhill landing = nose down.',
        'After a flip, tap GAS to stop the spin before you touch the ground.',
        'Downhills give you speed — don’t brake before a ramp.'],
  faq=[('Is Stunt Bike free?', 'Yes. Stunt Bike on joyjoy.gg is free, with no download and no account needed.'),
       ('Is my progress saved?', 'Yes, your stars, best times and bikes are saved in your browser on this device.'),
       ('How do I get 3 stars?', 'Finish faster than the 3-star time shown after each ride. Landing flips takes seconds off your time.'),
       ('Does it work on phones?', 'Yes. Turn your phone sideways and use the two big buttons: GAS on the right, BRAKE on the left.')])

GAMES['fallscar'] = dict(
  name='Fallscar', emoji='🏹',
  title='Fallscar — 3D Survival Raid Game Online | joyjoy.gg',
  desc='Fallscar is a 3D first-person survival game in your browser: scavenge an abandoned district, build and defend a base, fight with axes, bows and stone shooters and clear hidden dungeons.',
  sub='3D FIRST-PERSON SURVIVAL GAME',
  genre=['Action', 'Survival', 'Shooter'], modes=['SinglePlayer', 'MultiPlayer'], family=False,
  lead='Fallscar is a 3D first-person survival game that runs right in your browser. Drop into an abandoned shopping district, cross the car park to the big supermarket warehouse, smash open crates and barrels, fight bandits, elite guards and a boss with home-made weapons — an axe, a bow and a wooden stone shooter — build a base and hold it against raiders. There is no clock and there are no exits: go back to camp whenever you are out of a fight and you keep what you carry; if you fall without a sleeping mat, you lose it.',
  rules=['Press <b>Start raid</b> at the bottom of the lobby menu to go alone, or switch to <b>Online</b> and invite up to 3 friends into your party (party code, invite link or your joyjoy.gg friends). The party leader starts the raid for everyone. You go in with what you carried out last time — always at least an axe and a small 6-slot bag; bigger backpacks are found in raids (the biggest in the hidden dungeons).',
         'You spawn at the edge of the <b>build area</b> in the north of the district. There is <b>no time limit</b> and there are <b>no exits</b>: stay out as long as you like.',
         'Smash <b>breakable crates and barrels</b> (<b>yellow</b> ones take 2 hits, <b>red</b> ones 3 hits) for building materials and supplies. Weapons and armour come from the bosses and the <b>hidden dungeons</b>: find a note that marks an entrance, clear the dungeon, and you come back out at its entrance with everything you found.',
         '<b>Build</b>: you start with some wood planks, more lie next to the spawns and on the road by Warehouse 2, and you can hold the hammer on abandoned cars, trucks and pallets to pull planks and scrap off them (loudly). The story then walks you through it step by step: a foundation, walls, a door, a workbench, a bed — and three <b>break-ins</b>. The boarded-up petrol station shop (any hammer) hides more planks and The Scrap King; its notes teach you to make a <b>crowbar</b>, which opens the chained gate of Warehouse 1, where the <b>bricks</b> and The Mason are; his plans give you a <b>metal cutter</b> for the welded gates of the repair garage, the only place with <b>metal sheets</b>. A place you broke into stays open for good. The crowbar and metal cutter are yours forever — even if you die — but they wear down and are repaired at your workbench, and you need them to build with bricks and metal. Take out the <b>build hammer</b> (B, or the 🔨 button) and <b>hold</b> it on a spot in the build area — foundations, walls, doorways, windows, doors, floors and ramps go up after a few seconds of hammering, in wood, stronger brick or the strongest (and slowest) metal. You cannot start new pieces while you are fighting, but holding the hammer on a damaged piece repairs it. Build a <b>workbench</b> in your base: press E at it to repair worn gear and make arrows, stones, bolas and repair kits, and you can add storage: a material box (the hammer builds from it), a weapon box, an armour cabinet and an ammo box — press E to open one next to your backpack. Build a <b>sleeping mat</b> too: die on the main map and you wake up on it, while your things stay where you fell for 10 minutes. Defend it with <b>spike traps</b> that slow and hurt enemies, <b>barricades</b>, and a <b>sentry</b> that shoots on its own once the story teaches you how to build one. Watch the <b>raid timer</b> next to your health: the bigger your base and the more you store, the higher the raid level (1 to 6) and the more and tougher raiders come for your boxes. Raids only happen while somebody is playing — they smash their way in, and if a box is upstairs they knock out the ground floor until it all falls. Everything has to stand on a foundation: knock out a wall and whatever stood on it comes down too.',
         'To go home, pause (Esc) and press <b>Back to camp</b> while you are out of a fight. Everything you carry goes home with you.',
         'If you die without a sleeping mat (or give up), the gear you carried is <b>lost</b>. Your tools, recipes and reward supplies are always safe. The main map is full of building materials; weapons and armour come from the hidden dungeons and the bosses.'],
  keys='On a computer: WASD move, mouse look, left mouse attack, right mouse aim, E pick up / search / open doors, TAB inventory, Shift sprint, Ctrl or C crouch, Space jump, 1–3 weapons, B build hammer (mouse wheel = piece, F = wood / metal / brick, R = turn a ramp, hold left mouse = build or repair), Esc pause. On phones and tablets: joystick on the left, swipe to look, ATTACK / DRAW and AIM buttons on the right, the bag button opens the inventory. Pause (Esc) to go back to camp.',
  modes_cards=[('🎒 Raid', 'No clock, no exits: scavenge the abandoned district, build, fight, and go back to camp when you are safe.'),
               ('👥 Co-op with friends', 'Play together with up to 3 friends: share your party code or invite link, and the leader starts the raid. You fight the enemies together — you can not hurt each other. If you fall, you watch your friends until they get out. There are no random players.'),
               ('🏠 Camp', 'A simple camp: pick Solo or Online, see what you carry, take task rewards from your supplies. There is no shop and no stash — all gear is found in raids.'),
               ('🔨 Build', 'Build a base from wood, brick or metal in the build area — foundations, walls, doors, floors, ramps, traps and a sentry. Break into three guarded places to unlock bricks and metal, with tools you keep forever.'),
               ('🎛️ Your controls', 'On phones and tablets you can move, resize and fade every button and the minimap (Settings → Customize controls).'),
               ('🕳️ Hidden dungeons', 'A factory, the sewers and a freezer, each behind a hidden entrance. Clear one and you climb back out where you went in.')],
  extra_title='Gear & rarity',
  extra_intro='Every weapon and armour piece is unique: its stats are rolled when it is found, and better rarities roll better stats.',
  extra_cards=[('⚪ Common · 🟢 Uncommon', 'Most of what you find. Solid starter gear.'),
               ('🔵 Rare · 🟣 Epic', 'Better stats and extra bonuses such as critical hits or armour piercing.'),
               ('🟠 Legendary', 'Very rare. The warehouse boss and his chamber give the best chances.'),
               ('🛡️ Armour', 'Wooden, leather and steel helmets and body armour. Armour wears down and breaks; steel is strong but heavy.')],
  extra2_title='Enemies',
  extra2_intro='Enemies fight with the weapon they really carry — and drop it when they fall.',
  extra2_cards=[('Scavengers', 'Pick through the UFO crash site at the petrol station. Weak alone, dangerous in a group.'),
                ('Bandits', 'Guard the locked storage area of the warehouse. Dangerous and good shots. (Enemies outside the warehouse are switched off while the district is being rebuilt.)'),
                ('Elite guards', 'Protect the boss inside his sealed chamber. Quick to react, accurate and well armoured.'),
                ('The boss', 'Never leaves his chamber at the back of the central warehouse. To reach him you climb the broken stairs, drop into the locked storage area and find the container passage. You can also run past him up the container ramp. Watch for his slam and charge.')],
  tips=['Ranged enemies hold their distance — break line of sight and close in behind cover.',
        'Compare gear before you equip it: green numbers are better than what you wear, red ones are worse.',
        'Your legs are never armoured, but armour does protect your head and body.',
        'Get away from enemies before you head back to camp — you cannot leave in the middle of a fight.',
        'The warehouse back door is one-way: once you drop into the storage area, the only way out is through the boss chamber and up the container ramp.'],
  faq=[('Is Fallscar free?', 'Yes, it is free to play in your browser with no download.'),
       ('Is my progress saved?', 'Yes. Logged in to joyjoy.gg, your profile is linked to your account. As a guest it is saved in this browser; when you log in later it moves into your account.'),
       ('Can I play with friends?', 'Yes: start a New Game, pick Co-op and invite up to 3 of your joyjoy.gg friends — or share an invite link: whoever opens it becomes your friend. They can join your world while you play. It is co-op only: you can not hurt each other, and there are no random players.'),
       ('Can I share my achievements?', 'Yes. Achievements pop up the moment you earn them — your first base, every boss you beat, a raid you held off — each with a Share button and a picture card. Open 🏆 Achievements in the menu to share old ones.'),
       ('Does it work on phones?', 'Yes. Turn your phone sideways: a joystick on the left moves you and buttons on the right attack, aim and open the inventory. You can rearrange, resize and fade all buttons and the minimap in Settings → Customize controls.')])

GAMES['needle-drop'] = dict(
  name='Needle Drop', emoji='🪡',
  title='Needle Drop (test) — Timing Game Online | joyjoy.gg',
  desc='Needle Drop is a quick timing game in your browser: a needle swings on a thread, tap at the right moment and drop it into a hole. The smaller the hole, the more points. Test version.',
  sub='ONE-TAP TIMING GAME · TEST VERSION',
  genre=['Arcade', 'Casual', 'Skill'], modes=['SinglePlayer'],
  lead='Needle Drop is a one-tap timing game. A needle hangs on a red thread and swings from side to side. Tap at just the right moment: the thread snaps and the needle flies off with the speed it had, then falls. Get its point into one of the holes below — the smaller the hole, the more points, and the very middle of a hole counts double. <b>The story:</b> Nibbles the moth ate the giant blanket that kept Button Town warm, and you are the last magic needle. Every hit knits a piece back. It gets faster and wilder as you go: the needle slides along a rail, the holes start to move and the wind blows. This is an early <b>test version</b> — things will change.',
  rules=['Tap anywhere (or press <b>Space</b>) to <b>drop the needle</b>. You can drop it once per needle.',
         'The needle keeps the speed of its swing, so it flies in an arc — let go a little <b>before</b> it is above the hole.',
         'Holes give <b>10</b>, <b>25</b>, <b>50</b> or <b>100</b> points — the smaller the hole, the more points. The very middle is <b>PERFECT</b> and counts double.',
         'Hits in a row build a <b>combo</b>: ×2, ×3, up to ×5.',
         'Points are stitches: the better you hit, the more gets <b>knitted</b>. Reach the 3-star goal and the picture is whole. Score even more and it turns ✨ <b>golden</b> (moths can\'t bite gold), then 👑 <b>comes alive</b>. Hit only one colour and it is all knitted in that colour; every needle in the 100 hole makes it <b>solid gold</b>!',
         'If the needle clips the edge of a hole it bounces — and can still fall into another hole.'],
  keys='Tap or click anywhere, or press Space / Enter / ↓ to drop the needle. Esc goes back to the menu.',
  modes_cards=[('🗺️ 100 levels', 'Play level by level on a map. Every level knits a surprise picture, wins up to 3 stars and unlocks the next one.'),
               ('🧸 Boss levels', 'Every 10th level you sew up a torn soft toy: a bear, a bunny, a panda… Fewer needles, a higher goal. More points give it a golden cape and a crown.'),
               ('🧣 Endless', 'Knit the longest scarf you can until you miss three times. It keeps getting harder, and the wool gets fancier: patterns, golden thread, rainbow.'),
               ('🧶 My Blanket', 'Every level is a patch of one big blanket. Come back for 3 stars to finish the half-knitted ones.'),
               ('🎯 Perfect ×2', 'Hit the very middle of a hole for double points.'),
               ('🔥 Combo', 'Hits in a row multiply your points, up to ×5.')],
  extra_title='It gets harder',
  extra_intro='The further you go on the level map, the more starts moving.',
  extra_cards=[('↔️ Faster swing', 'The needle swings faster and wider.'),
               ('🛤️ Moving rail', 'Granny\'s basket slides along a rail, and the needle with it.'),
               ('🕳️ Moving holes', 'The holes slide from side to side — the 100 hole moves on its own.'),
               ('🚩 Wind', 'Wind pushes the falling needle. Watch the flag.')],
  tips=['Watch where the needle lands and adjust your timing a little each time.',
        'Dropping at the bottom of the swing sends the needle furthest.',
        'Dropping at the very end of a swing makes it fall almost straight down.',
        'The big 10 hole is safe — go for it when your combo is high.'],
  faq=[('Is Needle Drop free?', 'Yes, it is free in your browser with no download.'),
       ('Is my progress saved?', 'Yes, your levels, stars and best scores are saved in your browser on this device.'),
       ('Why does it say test version?', 'The game is new and still being built. Levels, points and the look can change.'),
       ('Does it work on phones?', 'Yes — one tap anywhere on the screen. It works held upright or sideways.')])

GAMES['hide-in-the-painting'] = dict(
  name='Hide in the Painting', emoji='🙈',
  title='Hide in the Painting (test) — Hide and Seek Game Online | joyjoy.gg',
  desc='Hide in the Painting is a hide-and-seek game in a cartoon painting: turn into a lamp, a cat or a teapot and hide. Your friend has 10 taps to find you. Play vs the computer or online. Test version.',
  sub='HIDE AND SEEK IN A PAINTING · TEST VERSION',
  genre=['Puzzle', 'Casual', 'Party'], modes=['SinglePlayer', 'MultiPlayer'],
  lead='Hide in the Painting is hide-and-seek inside a cartoon painting. One player <b>hides</b>: pick one of the things in the picture — a lamp, a sleepy cat, a teapot, a teddy — choose its colour and put it anywhere on a shelf, a windowsill or the floor. The other player <b>seeks</b> and has up to <b>10 taps</b> to find it — but every wrong tap costs a point. But hidden things can\'t stay perfectly still: every few seconds they <b>breathe</b> — a tiny squish that gives them away! Take turns, 3 hides each, and the best hider and seeker wins. This is an early <b>test version</b> — things will change.',
  rules=['The hider picks an object and a colour, taps where to stand, then presses <b>HIDE HERE</b> (25 seconds). With <b>✋ Move</b> the hider can also move up to 3 other things in the painting, so nobody can learn a painting by heart.',
         'The seeker has <b>25 seconds</b> and up to <b>10 taps</b>. Watch closely: the hidden one <b>breathes</b> — it squishes a tiny bit differently from everything else. Things in the painting overlap, and the hider can tuck <b>behind</b> other things — only the part you can see counts as a tap.',
         'The first 3 wrong taps give a clue: <b>🔥 hot</b> (very close), <b>🙂 warm</b> or <b>❄️ cold</b> (far away).',
         'Found on the 1st tap = <b>+5</b> for the seeker; every wrong tap takes 1 off and gives the hider +1 (up to 5).',
         'Not found = <b>+5</b> more for the hider. The hider can <b>WIGGLE</b> for +1 more each time (up to 3) — but other things wiggle at the same moment, so watch closely!'],
  keys='Tap or click the painting. Hiding: tap an object and a colour at the bottom, tap the painting to move, ✋ Move to shift other things, then HIDE HERE.',
  modes_cards=[('🤖 Vs computer', 'Easy, Normal or Hard. The Hard computer notices breaths fast and uses every clue.'),
               ('🌍 Online', 'Play a friend with a link, invite someone from the list, or get a random player.'),
               ('🙈 3 hides each', 'Six rounds: you hide three times and seek three times.'),
               ('😜 Wiggle', 'Hiders can wiggle for bonus points — risky!')],
  extra_title='Three paintings',
  extra_intro='Every round picks one of the paintings and fills it with different things.',
  extra_cards=[('🛋️ Cozy Living Room', 'Bookshelf, window, side table — lamps, cats, clocks, globes and teddies.'),
               ('🍳 Busy Kitchen', 'Counter, shelves and floor full of kettles, teapots, jars and toasters.'),
               ('🧸 Toy Attic', 'Shelves of toys, a big blue chest — ducks, robots, drums and boots.')],
  tips=['Hide next to lots of the same thing, in the same colour.',
        'As the seeker, look at the whole painting at once and wait for something to breathe before you tap.',
        'Use the clues: after a 🔥 HOT tap, the hider is very close to it.',
        'Wiggle only when the seeker has already used two taps far away.',
        'Move a few things around before you hide — the painting won\'t look the way the seeker remembers.'],
  faq=[('Is Hide in the Painting free?', 'Yes, it is free in your browser with no download.'),
       ('Can I play with a friend?', 'Yes — press Play online and send your friend the link, or invite a player from the list. No account needed.'),
       ('Why does it say test version?', 'The game is new and still being built. Paintings, points and the look can change.'),
       ('Does it work on phones?', 'Yes. Turn your phone sideways for the biggest painting.')])

GAMES['moon-ladder-race'] = dict(
  name='Moon Ladder Race', emoji='🌙',
  title='Moon Ladder Race — Maths Race to the Moon Online | joyjoy.gg',
  desc='Moon Ladder Race is a maths race: answer each question to climb your ladder from the grass to the Moon. Right answer = one step up, wrong = one step down. Race a real player online or play solo.',
  sub='MATHS RACE TO THE MOON',
  genre=['Educational', 'Puzzle', 'Casual'], modes=['SinglePlayer', 'MultiPlayer'],
  lead='Moon Ladder Race is a race up a very, very tall ladder — all the way to the <b>Moon</b>. Every maths question you get <b>right</b> moves your climber <b>one step up</b>; every wrong answer moves you <b>one step down</b> (never below the grass). On the way you climb past rooftops and treetops, city buildings and skyscrapers, mountains, through the clouds, above them, into space — and onto the Moon. Race a real player online — you both get exactly the same questions, but each of you answers at your own speed — or play solo and beat your best time.',
  rules=['Type the answer on the number pad and press <b>✓</b>. There are no choices to pick from — you work out every answer yourself.',
         'Right answer = <b>one step up</b>. Wrong answer = <b>one step down</b>, and the right answer is shown for a moment. You can never go below the ground.',
         'The questions get harder as the race goes on: small sums first, then bigger numbers, times tables, sharing (division with whole-number answers), and finally mixed questions.',
         'It takes <b>30 steps</b> to reach the Moon. Online, the first player there wins. In Solo, try to get there as fast as you can.'],
  keys='Tap the number pad, or use the number keys, Backspace and Enter on a keyboard.',
  modes_cards=[('🌍 Find Online Player', 'A real player, 1 vs 1. Same questions, same order — the fastest climber wins.'),
               ('🚀 Solo', 'Just you and the ladder. Beat your best time to the Moon.'),
               ('🔗 Race a friend', 'While you look for a player, send the link to a friend to race them.'),
               ('🧮 Your own answers', 'No multiple choice — type every answer on the big number pad.')],
  extra_title='The way up',
  extra_intro='The higher you climb, the more the world below you changes. Each climber has their own camera, so you really feel the height.',
  extra_cards=[('🏡 Ground and rooftops', 'Grass, houses and trees — then you look down on the roofs and treetops.'),
               ('🏙️ City and skyscrapers', 'Colourful city buildings, then tall glass towers with blinking antennas.'),
               ('⛰️ Mountains and clouds', 'Snowy mountains far away, then you climb right through the clouds.'),
               ('🌌 Above it all', 'Above the clouds, the deep blue upper atmosphere, the curve of the Earth, the stars of space — and the Moon.')],
  tips=['A wrong answer costs a step, so take one extra second to check before you press ✓.',
        'Times tables come after about 12 questions — practise them and you will fly up the middle of the ladder.',
        'For sharing questions like 56 ÷ 7, think: what times 7 makes 56?',
        'Keep an eye on the middle bar: it shows how high both climbers are.'],
  faq=[('Is Moon Ladder Race free?', 'Yes, it is free in your browser with no download and no account.'),
       ('Can the other player see my questions?', 'No. You both get the same questions in the same order, but you only see your own screen. You can see how high the other climber is.'),
       ('Who checks the answers online?', 'Our server makes the questions and checks every answer, so nobody can cheat their way up the ladder.'),
       ('Does it work on phones?', 'Yes — it is made for phones held upright, and works on tablets and computers too.'),
       ('Can I share how high I got?', 'Yes. The first time you climb above the skyscrapers or the clouds, and when you reach the Moon or win a race, a small pop-up offers a picture to share with your friends. Just close it if you don\'t want to.')])

GAMES['cherry-chase'] = dict(
  name='Cherry Chase', emoji='🍒',
  title='Cherry Chase (test) — Bees vs Humans 3D Game | joyjoy.gg',
  desc='Cherry Chase is a 3D hunt in a sunny garden: three small cherries are hidden anywhere — even in boxes — and nobody knows where. Gardeners search and listen for tiny bees; bees fly and smell. Bring home the most cherries to win. Test version.',
  sub='BEES VS HUMANS · 3D GARDEN HUNT · TEST VERSION',
  genre=['Action', 'Casual'], modes=['SinglePlayer'],
  lead='Cherry Chase is a race between two very different teams. <b>2 gardeners</b> walk and jump, have 4 hearts each (they slowly heal) and swat bees with a fly swatter. <b>4 tiny bees</b> fly fast, sting, and you see the garden through their own eyes — but one swat knocks a bee out. <b>Three small cherries</b> are hidden somewhere in the garden, and <b>nobody knows where</b>: in a tree, a bush, the grass, a bucket, a box… Find them and carry them home — the humans to their picnic basket, the bees to their hive. The team that brings home the <b>most cherries</b> wins. Pick your side; computer players fill every other seat. This is an early <b>test version</b>.',
  rules=['Three small cherries are hidden in different places — anywhere in the garden, even inside boxes, buckets and flower pots. Nobody is told where.',
         '<b>Humans</b> have to search with their eyes — a cherry is small, so walk up and look in. Cherries up in a tree are too high: <b>swat the trunk</b> to shake them down.',
         'Bees are tiny and hard to see. <b>Yellow sound waves</b> at the edge of the screen show humans where the buzzing comes from — red when a bee dives at you.',
         '<b>Bees</b> fly fast and see from their own eyes. They find cherries by smell: <b>pink smell clouds</b> at the screen edge point the way, and the SMELL bar gets hotter the closer you are.',
         'Grab a cherry by touching it and carry it home. A carrier is slower and glows. Knock out the carrier and the cherry drops — anyone can grab it.',
         'The first team to bring home 2 of the 3 cherries wins. If the 4 minutes run out, the team with more cherries wins.'],
  keys='WASD to move, mouse to look, click to swat or sting. Humans: Space jump, right-click or E bug spray. Bees fly where they look; Space up, Shift down. Esc pauses. On phones: one thumb on the joystick (the camera follows), the other on the big buttons; drag the screen to look around.',
  modes_cards=[('🧑‍🌾 Play as a human', 'Two gardeners with 4 hearts that slowly heal. Search everywhere, listen for bees, swat and spray them, run the cherries to the basket.'),
               ('🐝 Play as a bee', 'Four tiny, fast bees. Follow the smell, dash-sting the humans, fly the cherries to the hive.'),
               ('🤖 Computer players', 'Every other seat is a computer player — Easy, Normal or Hard.'),
               ('🍒 Three hidden cherries', 'New hiding places every game. The team with more cherries wins.')],
  extra_title='The garden',
  extra_intro='A sunny back garden full of hiding places — and places to hide from bees.',
  extra_cards=[('🌳 Trees', 'Bees can fly into the leaves. Humans have to swat the trunk to shake a cherry down.'),
               ('📦 Boxes, buckets and pots', 'Cherries can be inside. Humans must walk up and look in; bees fly right inside.'),
               ('🏚️ Shed and greenhouse', 'Small doors: humans walk in, bees fly low through the door.'),
               ('🧺 Basket and 🍯 hive', 'Each team\'s home. Bring the cherries inside the glowing ring.')],
  tips=['Humans: when the yellow waves turn red, a bee is diving at you — turn and swat!',
        'Humans: jump while you swat to reach a bee that flies just above you.',
        'Bees: follow the strongest pink cloud — it gets brighter as you get closer.',
        'Bees: sting a human four times and they drop their cherry.'],
  faq=[('Is Cherry Chase free?', 'Yes, it is free in your browser with no download and no account.'),
       ('Can I play with friends?', 'Not yet — this test version is you against computer players. Online play may come later.'),
       ('Does it work on phones?', 'Yes. There is a joystick and big buttons.'),
       ('Why does it say test version?', 'The game is new and still being built. Rules, balance and the look can still change.')])

ORDER = ['cherry-chase', 'moon-ladder-race', 'hide-in-the-painting', 'needle-drop', 'fallscar', 'stunt-bike', 'dragon-blaze', 'sea-battle', 'four-in-a-row', 'rps-rivals']
NAMES = {'rps-rivals': 'RPS Rivals', **{k: v['name'] for k, v in GAMES.items()}}
BLURB = {'cherry-chase': 'Bees vs humans hunt 3 hidden cherries. Test version.', 'moon-ladder-race': 'Answer maths questions, climb to the Moon.', 'hide-in-the-painting': 'Hide in a painting — 10 taps to find you. Test version.', 'needle-drop': 'Drop the needle into the smallest hole. Test version.', 'fallscar': 'Build a base, loot, fight and survive.', 'stunt-bike': 'Jump, flip and beat the clock.', 'dragon-blaze': 'Breathe fire, be the last dragon.',
         'sea-battle': 'Hide your fleet, sink theirs.', 'four-in-a-row': 'Line up four before your rival.',
         'rps-rivals': '3D rock · paper · scissors duels.'}


# ---------------------------------------------------------------- ADS
# AdSense display ad units for the game pages. Create two "Display ads" units in AdSense (Ads → By ad unit → Display ads,
# "Responsive"), paste their data-ad-slot numbers here and re-run. Empty = no ad box (the page still works).
AD_CLIENT = 'ca-pub-1739201069289779'
AD_SLOTS = {'side': '', 'bottom': ''}

LOGO = {'fallscar': '/fallscar/logo-s.webp?v=3'}  # game logos shown at the top of About (v1.177.2)
OG = {'rps-rivals': '/rps-rivals/og-image.jpg', 'fallscar': '/fallscar/og-image.jpg?v=2',
      'hide-in-the-painting': '/hide-in-the-painting/og-image.jpg?v=2',
      'moon-ladder-race': '/moon-ladder-race/og-image.jpg?v=1',
      'cherry-chase': '/cherry-chase/og-image.jpg?v=2',
      'needle-drop': '/needle-drop/og-image.jpg?v=3',
      **{g: f'/{g}/og-image.jpg?v=1' for g in ['four-in-a-row','sea-battle','dragon-blaze']},
      'stunt-bike': '/stunt-bike/og-image.jpg?v=2'}
MINW = {'rps-rivals': 900}
NOINDEX = {'cherry-chase', 'needle-drop', 'hide-in-the-painting'}  # test builds: playable and listed on the site, but kept out of Google + the sitemap  # games that need at least this many px on a computer: the frame is SCALED down below it
ICON = {'cherry-chase': '🍒', 'moon-ladder-race': '🌙', 'hide-in-the-painting': '🙈', 'needle-drop': '🪡', 'fallscar': '🏹', 'stunt-bike': '🏍️', 'dragon-blaze': '🐉', 'sea-battle': '🚢', 'four-in-a-row': '🔴', 'rps-rivals': '✊'}
GENRE_LINE = {'cherry-chase': 'Action · 3D · bees vs humans · test version', 'moon-ladder-race': 'Maths · race · online', 'hide-in-the-painting': 'Puzzle · hide and seek · online · test version', 'needle-drop': 'Arcade · one-tap timing · test version', 'fallscar': 'Action · 3D survival · co-op', 'stunt-bike': 'Racing · stunts · single player', 'dragon-blaze': 'Action · arena battle · online',
              'sea-battle': 'Board game · strategy · online', 'four-in-a-row': 'Board game · puzzle · online',
              'rps-rivals': 'Strategy · 3D duels · ranked online'}

CSS = r'''*{box-sizing:border-box}
html,body{margin:0;background:#0b0c10;color:#f2f0ea;font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif}
body{min-height:100vh;background:radial-gradient(ellipse at 50% 0%,#1f2a40 0%,#12161f 45%,#0b0c10 100%) fixed}
a{color:#d8b25a}a:hover{color:#f0cf7e}
header.site{border-bottom:1px solid #2e2a20;background:rgba(11,12,16,.85)}
.hdr{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;padding:10px clamp(12px,2vw,24px);max-width:1560px;margin:0 auto}
.logo{text-decoration:none;display:flex;flex-direction:column;line-height:1}
.logo b{font-family:'Lilita One',sans-serif;font-weight:400;font-size:28px;letter-spacing:.02em}
.logo small{font-size:9px;font-weight:800;letter-spacing:.32em;margin-top:4px}
.y{color:#f5c542}.p{color:#ff6fa8}.t{color:#3fd0c0}
nav.main{display:flex;flex-wrap:wrap;align-items:center;gap:4px}
nav.main a{padding:9px 13px;border-radius:10px;color:#c9c3b2;text-decoration:none;font-weight:700;font-size:14px}
nav.main a:hover{background:#1b1e27;color:#f2f0ea}
.gp{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:20px;max-width:1560px;margin:0 auto;padding:16px clamp(10px,2vw,24px) 40px;align-items:start}
.frameBox{position:relative;width:100%;aspect-ratio:16/9;max-height:calc(100vh - 150px);min-height:420px;background:#000;border:1px solid #2e2a20;border-bottom:0;border-radius:16px 16px 0 0;overflow:hidden}
.frameBox iframe{position:absolute;inset:0;width:100%;height:100%;border:0;display:block;color-scheme:normal}
.frameBox:fullscreen{border:0;border-radius:0;max-height:none}
.gbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 16px;padding:12px 16px;background:#13161d;color:#f2f0ea;border:1px solid #2e2a20;border-radius:0 0 16px 16px}
.gbar h1{margin:0;font-family:'Lilita One',sans-serif;font-weight:400;font-size:26px;line-height:1.1}
.gbar .genre{display:block;font-size:13px;color:#a8a294;font-weight:700;margin-top:3px}
.gbar .acts{display:flex;gap:8px;flex-wrap:wrap}
.gbtn{display:inline-flex;align-items:center;gap:7px;min-height:40px;padding:0 15px;border-radius:999px;border:1px solid #5a4f34;background:#1b1e27;color:#f2f0ea;font:700 14px Inter,system-ui,sans-serif;cursor:pointer;text-decoration:none}
.gbtn:hover{border-color:#d8b25a;color:#f2f0ea}
.gbtn.gold{background:linear-gradient(180deg,#f0cf7e,#c7962e);color:#1a1408;border:0}
.adBox{margin:18px 0;text-align:center}.adBox small{display:block;font-size:10px;letter-spacing:.14em;color:#6f6a60;margin-bottom:4px}
.side .adBox{margin-top:0}
.info{margin-top:24px;padding:4px clamp(14px,2.5vw,28px) 20px;background:#11141b;border:1px solid #23262f;border-radius:16px;line-height:1.65;color:#d9d4c6}
.info h2{font-family:'Lilita One',sans-serif;font-weight:400;font-size:26px;color:#f0cf7e;margin:26px 0 10px}
.info h2:first-child{margin-top:22px}
.info .glogo{display:block;width:min(360px,80%);height:auto;margin:22px auto 0}
.info .sub{font-weight:800;letter-spacing:.12em;font-size:12px;color:#3fd0c0;margin:-4px 0 10px}
.info ol,.info ul{padding-left:22px}.info li{margin:6px 0}
.info .grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(230px,1fr))}
.info .card{background:#181c25;border:1px solid #2c313b;border-radius:14px;padding:13px 15px}
.info .card h3{margin:0 0 4px;font-size:16px;color:#f2f0ea}.info .card p{margin:0;font-size:14px;color:#b9b4a6}
.info details{background:#181c25;border:1px solid #2c313b;border-radius:12px;padding:11px 15px;margin:9px 0}
.info summary{cursor:pointer;font-weight:800;color:#f2f0ea}.info details p{margin:8px 0 0;color:#b9b4a6}
.side h2{font-family:'Lilita One',sans-serif;font-weight:400;font-size:22px;margin:4px 0 12px;color:#f0cf7e}
.mg{display:flex;align-items:center;gap:12px;padding:10px 12px;margin-bottom:10px;border-radius:14px;background:#13161d;border:1px solid #262a33;text-decoration:none;color:#f2f0ea}
.mg:hover{border-color:#d8b25a;color:#f2f0ea}.mg .e{font-size:26px;width:44px;text-align:center;flex:0 0 44px}
.mg b{display:block;font-size:15px}.mg span{display:block;font-size:12.5px;color:#a8a294}
.allg{display:block;text-align:center;font-weight:700;margin-top:6px}
footer.site{border-top:1px solid #2e2a20;color:#a8a294;font-size:13px}
.ftr{display:flex;flex-wrap:wrap;gap:10px 18px;justify-content:space-between;align-items:center;padding:20px clamp(12px,2vw,24px);max-width:1560px;margin:0 auto}
.ftr nav a{color:#c9c3b2;text-decoration:none;font-weight:700;margin-left:14px}
@media (max-width:1100px){.gp{grid-template-columns:minmax(0,1fr)}.side{order:2}}
@media (pointer:coarse),(max-width:760px){
 .gp{padding:0 0 30px;gap:14px}
 .frameBox{aspect-ratio:auto;height:100svh;max-height:none;min-height:0;border-radius:0;border-left:0;border-right:0}
 .gbar{border-radius:0;border-left:0;border-right:0}
 .info,.side{margin-left:10px;margin-right:10px}
}
'''

SCRIPT = r'''<script>
(function(){
  var box=document.getElementById('frameBox'),f=document.createElement('iframe');
  f.id='gameFrame';f.title=box.getAttribute('data-title');f.setAttribute('allow','fullscreen; autoplay; clipboard-write; web-share; gamepad');
  f.setAttribute('allowfullscreen','');f.src='game.html'+location.search+location.hash;box.appendChild(f);
  var MINW=+box.getAttribute('data-minw')||0;
  function fit(){var w=box.clientWidth,h=box.clientHeight,fine=matchMedia('(pointer:fine)').matches&&!document.fullscreenElement;
    if(MINW&&fine&&w<MINW){var k=w/MINW;f.style.width=MINW+'px';f.style.height=(h/k)+'px';f.style.transform='scale('+k+')';f.style.transformOrigin='0 0';}
    else{f.style.width=f.style.height=f.style.transform='';}}
  fit();addEventListener('resize',fit);document.addEventListener('fullscreenchange',function(){setTimeout(fit,50)});
  f.addEventListener('load',function(){try{if(matchMedia('(pointer:fine)').matches)f.contentWindow.focus()}catch(e){}});
  try{if(matchMedia('(pointer:coarse) and (orientation:landscape)').matches)setTimeout(function(){box.scrollIntoView({block:'start'})},300)}catch(e){}
  var fs=document.getElementById('gFs');
  if(!(box.requestFullscreen||box.webkitRequestFullscreen))fs.style.display='none';
  fs.onclick=function(){var r=box.requestFullscreen||box.webkitRequestFullscreen;try{r.call(box)}catch(e){}};
  document.getElementById('gShare').onclick=function(){var u=location.origin+location.pathname,t=document.title;
    if(navigator.share){navigator.share({title:t,url:u}).catch(function(){});return}
    try{navigator.clipboard.writeText(u);this.textContent='✓ Link copied'}catch(e){prompt('Copy this link',u)}};
})();
</script>'''

def ad(slot_key):
    slot = AD_SLOTS.get(slot_key)
    if not slot: return ''
    return (f'<div class="adBox"><small>ADVERTISEMENT</small><ins class="adsbygoogle" style="display:block" data-ad-client="{AD_CLIENT}" '
            f'data-ad-slot="{slot}" data-ad-format="auto" data-full-width-responsive="true"></ins>'
            '<script>(window.adsbygoogle=window.adsbygoogle||[]).push({});</script></div>')

# v1.177.0: a game that should open full screen from the phone's home screen gets its own manifest
APPMETA = {'fallscar': '<link rel="manifest" href="/fallscar/app.webmanifest"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><meta name="apple-mobile-web-app-title" content="Fallscar">'}

def page(slug, g):
    url = f'{B}/{slug}/'; og = B + OG.get(slug, '/og-image.jpg?v=4'); e = html.escape
    ld = [{"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "joyjoy.gg", "item": B + "/"},
            {"@type": "ListItem", "position": 2, "name": g['name'], "item": url}]},
          {"@context": "https://schema.org", "@type": "VideoGame", "name": g['name'], "url": url, "image": og,
           "description": g['desc'], "genre": g['genre'], "gamePlatform": ["Web browser", "PC", "Mobile"], "applicationCategory": "Game",
           "operatingSystem": "Any (web browser)", "playMode": g['modes'], "inLanguage": "en", "isAccessibleForFree": True, "isFamilyFriendly": g.get('family', True),
           "offers": {"@type": "Offer", "price": "0", "priceCurrency": "EUR"}, "publisher": {"@type": "Organization", "name": "joyjoy", "url": B + "/"}},
          {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in g['faq']]}]
    cards = lambda L: ''.join(f'<div class="card"><h3>{t}</h3><p>{d}</p></div>' for t, d in L)
    extra2 = ''
    if g.get('extra2_title'):
        extra2 = f'<h2 id="{g["extra2_title"].lower()}">{g["extra2_title"]}</h2><p>{g["extra2_intro"]}</p><div class="grid">{cards(g["extra2_cards"])}</div>'
    more = ''.join(f'<a class="mg" href="/{k}/"><span class="e" aria-hidden="true">{ICON[k]}</span><span><b>{NAMES[k]}</b><span>{BLURB[k]}</span></span></a>'
                   for k in ORDER if k != slug)
    return f'''<!doctype html>
<html lang="en">
<head>
{HEADLINE}
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{e(g['title'])}</title>
<meta name="description" content="{e(g['desc'])}">
<link rel="canonical" href="{url}">
<meta name="robots" content="{'noindex,follow' if slug in NOINDEX else 'index,follow,max-image-preview:large'}">
<link rel="icon" href="/favicon.ico?v=2" sizes="48x48"><link rel="icon" type="image/svg+xml" href="/favicon.svg?v=2"><link rel="apple-touch-icon" href="/apple-touch-icon.png?v=2">{APPMETA.get(slug, '<link rel="manifest" href="/site.webmanifest">')}
<meta name="theme-color" content="#0b0c10">
<meta property="og:type" content="website"><meta property="og:site_name" content="joyjoy"><meta property="og:url" content="{url}">
<meta property="og:title" content="{e(g['name'])} — play free on joyjoy.gg"><meta property="og:description" content="{e(g['desc'])}">
<meta property="og:image" content="{og}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="{og}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Lilita+One&family=Inter:wght@400;600;800&display=swap" rel="stylesheet">
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False, separators=(',', ':'))}</script>
<style>{CSS}</style>
{SITE_LINKS}
</head>
<body>
{CHROME}
<main class="gp">
  <div class="gmain">
    <div class="frameBox" id="frameBox" data-light-keep data-title="{e(g['name'])}" data-minw="{MINW.get(slug, 0)}"><noscript><iframe src="game.html" title="{e(g['name'])}" allowfullscreen style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe></noscript></div>
    <div class="gbar" data-light-keep>
      <div><h1>{g['name']}</h1><span class="genre">{GENRE_LINE[slug]} · free, no download</span></div>
      <div class="acts"><button class="gbtn" id="gFs" type="button">⛶ Full screen</button><button class="gbtn" id="gShare" type="button">🔗 Share</button><a class="gbtn" href="#how-to-play">❓ How to play</a></div>
    </div>
    {ad('bottom')}
    <article class="info">
      {f'<img class="glogo" src="{LOGO[slug]}" alt="{e(g["name"])} logo" width="480" height="236">' if slug in LOGO else ''}<h2 id="about">About {g['name']}</h2>
      <p class="sub">{g['sub']}</p>
      <p>{g['lead']}</p>
      <h2 id="how-to-play">How to play</h2>
      <ol>{''.join(f'<li>{r}</li>' for r in g['rules'])}</ol>
      <p>{g['keys']}</p>
      <h2 id="modes">Game modes</h2>
      <div class="grid">{cards(g['modes_cards'])}</div>
      <h2 id="extras">{g['extra_title']}</h2>
      <p>{g['extra_intro']}</p>
      <div class="grid">{cards(g['extra_cards'])}</div>
      {extra2}
      <h2 id="tips">Tips to win</h2>
      <ul>{''.join(f'<li>{t}</li>' for t in g['tips'])}</ul>
      <h2 id="faq">FAQ</h2>
      {''.join(f'<details{" open" if i == 0 else ""}><summary>{q}</summary><p>{a}</p></details>' for i, (q, a) in enumerate(g['faq']))}
    </article>
  </div>
  <aside class="side">
    {ad('side')}
    <h2>More games</h2>
    {more}
    <a class="allg" href="/">See all games →</a>
  </aside>
</main>
<footer class="site"><div class="ftr"><span>© joyjoy.gg · Enjoy Good Games</span><nav aria-label="Footer"><a href="/">All games</a><a href="/about/">About</a><a href="/privacy/">Privacy</a></nav></div></footer>
{SCRIPT}
</body>
</html>
'''

def redirect(slug, g):
    url = f'{B}/{slug}/'
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{html.escape(g['name'])} — how to play | joyjoy.gg</title>
<link rel="canonical" href="{url}"><meta name="robots" content="noindex,follow">
<meta http-equiv="refresh" content="0;url=/{slug}/#how-to-play">
<script>location.replace('/{slug}/#how-to-play')</script></head>
<body><p>How to play {html.escape(g['name'])} is now on the game page: <a href="/{slug}/#how-to-play">/{slug}/</a></p></body></html>
'''

if __name__ == '__main__':
    import os
    for slug in ORDER:
        g = GAMES[slug]
        open(f'{slug}/index.html', 'w').write(page(slug, g))
        os.makedirs(f'{slug}/about', exist_ok=True)
        open(f'{slug}/about/index.html', 'w').write(redirect(slug, g))
        print('wrote', slug)
