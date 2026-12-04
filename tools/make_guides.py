"""Builds the How-to-play guide pages /<game>/about/ for joyjoy.gg (v1.76.0 SEO).
Run from the repo root:  python3 tools/make_guides.py"""
import json, re, html

B = 'https://www.joyjoy.gg'
HEADLINE = open('rps-rivals/about/index.html').read().split('\n')[3]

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
 'moving-day': dict(
  name='Moving Day', emoji='🚚',
  title='Moving Day — Free Truck Packing Game Online | joyjoy.gg',
  desc='Play Moving Day free in your browser: start with a rented van, wrap everything, stack the truck like a real mover and grow into a big removal company. 20 jobs, 7 vans and lorries.',
  sub='FREE MOVING TRUCK PACKING GAME',
  genre=['Simulation', 'Puzzle', 'Strategy'], modes=['SinglePlayer'],
  lead='Moving Day is a packing and business game made with help from a real removal worker. You start with a rented van, bare hands and no money. Wrap the furniture, load the truck the way real movers do and beat the clock. Every job pays — buy better gear and bigger vans, from a small van all the way to an 18-tonne lorry, and grow into a big moving company.',
  rules=['Tap a thing in the house and it drops into the truck, like falling blocks. Plan where it lands!',
         '<b>Heavy things go low and near the cab</b>, light and fragile things on top. Too much weight on a fragile thing breaks it.',
         '<b>Wrap everything</b> that needs protection — blankets, covers, bubble wrap, boxes. Things left bare can get scratched or break on the drive.',
         'Stairs, lifts, narrow hallways and parking all matter. Hire helpers, rent a stair climber or a hoist when the job needs it.',
         'Finish before the clock runs out. You get paid for the job, minus breakages, fuel and rent — then spend it in the shop and the garage.'],
  keys='Your progress is saved in your browser, so you can come back and carry on.',
  modes_cards=[('📦 20 jobs', 'From a tiny flat to an office, a hotel penthouse, a move abroad and the big city museum finale.'),
               ('🚛 7 vehicles', 'From a rented van to an 18-tonne lorry. Hire a bigger one for a job, or buy your own.'),
               ('📅 Job of the day', 'After your first 3 jobs there is a new random job every day, sized for your van.')],
  extra_title='Real removal life',
  extra_intro='Moving Day is full of things real movers deal with every day.',
  extra_cards=[('🌧️ Rain', 'Things waiting outside on the pavement get wet if they aren’t wrapped.'),
               ('🏬 Storage jobs', 'Some things go into storage and are delivered hours later — later you can build your own warehouse.'),
               ('🔧 Breakdowns', 'Your own vans wear out. Service them in the garage or risk a breakdown on the road.'),
               ('🚧 Surprises', 'Traffic jams, broken lifts, forgotten boxes and traffic wardens with parking tickets.')],
  tips=['Load the heaviest things first, right behind the cab.',
        'Wrap before you load — it is faster than paying for breakages.',
        'Keep the bag the client needs first near the door.',
        'Buy a sack truck and blankets early — they pay for themselves.'],
  faq=[('Is Moving Day free?', 'Yes. Moving Day on joyjoy.gg is free, with no download and no account needed.'),
       ('Is my progress saved?', 'Yes, your money, vans and finished jobs are saved in your browser on this device.'),
       ('Is Moving Day realistic?', 'It was made with tips from an experienced removal worker: real loading rules, real protection, stairs, lifts, parking and helpers.'),
       ('Does it work on phones?', 'Yes. Moving Day is light and loads fast on phones, tablets and computers.')]),
}
ORDER = ['moving-day', 'dragon-blaze', 'sea-battle', 'four-in-a-row', 'rps-rivals']
NAMES = {'rps-rivals': 'RPS Rivals', **{k: v['name'] for k, v in GAMES.items()}}
BLURB = {'moving-day': 'Pack the truck like a real mover.', 'dragon-blaze': 'Breathe fire, be the last dragon.',
         'sea-battle': 'Hide your fleet, sink theirs.', 'four-in-a-row': 'Line up four before your rival.',
         'rps-rivals': '3D rock · paper · scissors duels.'}

def more_games(slug):
    cards = ''.join(f'<a class="card mg" href="/{k}/"><h3>{NAMES[k]}</h3><p>{BLURB[k]}</p></a>' for k in ORDER if k != slug)
    return f'<section id="more-games"><h2>More free games on joyjoy.gg</h2><div class="grid">{cards}</div><p><a href="/">See all games →</a></p></section>'

def page(slug, g):
    url = f'{B}/{slug}/about/'; play = f'/{slug}/'
    ld = [{"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "joyjoy.gg", "item": B + "/"},
            {"@type": "ListItem", "position": 2, "name": g['name'], "item": B + play},
            {"@type": "ListItem", "position": 3, "name": "How to play", "item": url}]},
          {"@context": "https://schema.org", "@type": "VideoGame", "name": g['name'], "url": B + play, "image": B + "/og-image.jpg",
           "description": g['desc'], "genre": g['genre'], "gamePlatform": ["Web browser", "PC", "Mobile"], "applicationCategory": "Game",
           "operatingSystem": "Any (web browser)", "playMode": g['modes'], "inLanguage": "en", "isAccessibleForFree": True, "isFamilyFriendly": True,
           "offers": {"@type": "Offer", "price": "0", "priceCurrency": "EUR"}, "publisher": {"@type": "Organization", "name": "joyjoy", "url": B + "/"}},
          {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
            {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in g['faq']]}]
    e = html.escape
    cards = lambda L: ''.join(f'<div class="card"><h3>{t}</h3><p>{d}</p></div>' for t, d in L)
    return f'''<!doctype html>
<html lang="en">
<head>
{HEADLINE}
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(g['title'])}</title>
<meta name="description" content="{e(g['desc'])}">
<link rel="canonical" href="{url}">
<meta name="robots" content="index,follow,max-image-preview:large">
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/site.webmanifest">
<meta property="og:type" content="website"><meta property="og:site_name" content="joyjoy"><meta property="og:url" content="{url}">
<meta property="og:title" content="{e(g['name'])} — how to play | joyjoy.gg">
<meta property="og:description" content="{e(g['desc'])}">
<meta property="og:image" content="{B}/og-image.jpg?v=3"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="{B}/og-image.jpg?v=3">
<meta name="theme-color" content="#121418">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Lilita+One&family=Poppins:wght@400;600;800&display=swap" rel="stylesheet">
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False, separators=(',', ':'))}</script>
<link rel="stylesheet" href="/guide.css?v=1">
</head>
<body>
<div class="wrap">
<header class="top">
  <a class="brand" href="/" aria-label="joyjoy.gg home"><span class="a">JOY</span><span class="b">JOY</span><span class="c">.GG</span></a>
  <a class="play" href="{play}">▶ PLAY NOW</a>
</header>
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">joyjoy.gg</a> › <a href="{play}">{g['name']}</a> › How to play</nav>
<main>
<div class="hero">
  <div class="emo" aria-hidden="true">{g['emoji']}</div>
  <h1>{g['name']}<small>{g['sub']}</small></h1>
  <p class="lead">{g['lead']}</p>
  <a class="play big" href="{play}">▶ PLAY {g['name'].upper()} FREE</a>
</div>
<section id="how-to-play">
  <h2>How to play</h2>
  <ol>{''.join(f'<li>{r}</li>' for r in g['rules'])}</ol>
  <p>{g['keys']}</p>
</section>
<section id="modes">
  <h2>Game modes</h2>
  <div class="grid">{cards(g['modes_cards'])}</div>
</section>
<section id="extras">
  <h2>{g['extra_title']}</h2>
  <p>{g['extra_intro']}</p>
  <div class="grid">{cards(g['extra_cards'])}</div>
</section>
<section id="tips">
  <h2>Tips to win</h2>
  <ul>{''.join(f'<li>{t}</li>' for t in g['tips'])}</ul>
</section>
<section id="faq">
  <h2>FAQ</h2>
  {''.join(f'<details{" open" if i==0 else ""}><summary>{q}</summary><p>{a}</p></details>' for i,(q,a) in enumerate(g['faq']))}
</section>
<div class="cta"><a class="play big" href="{play}">▶ PLAY NOW</a></div>
{more_games(slug)}
</main>
<footer>
  <a class="brand" href="/" style="font-size:22px"><span class="a">JOY</span><span class="b">JOY</span><span class="c">.GG</span></a><br>
  Enjoy Good Games · © 2026 joyjoy.gg · <a href="/">All games</a> · <a href="/about/">About</a> · <a href="/privacy/">Privacy</a>
</footer>
</div>
</body>
</html>
'''

import os
for slug, g in GAMES.items():
    os.makedirs(f'{slug}/about', exist_ok=True)
    open(f'{slug}/about/index.html', 'w').write(page(slug, g))
    print('wrote', slug)
# the RPS guide gets the same More games block
p = 'rps-rivals/about/index.html'; s = open(p).read()
s = re.sub(r'<section id="more-games">.*?</section>\n?', '', s, flags=re.S)
s = s.replace('</main>', more_games('rps-rivals') + '\n</main>', 1)
if '/guide.css' not in s:
    s = s.replace('</style>', '.mg{text-decoration:none;color:inherit;display:block}.mg:hover{border-color:var(--gd)}</style>', 1)
open(p, 'w').write(s)
