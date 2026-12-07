Catalog thumbnails (YouTube-style, 800×500 JPG next to each game: `<game>/thumb.jpg`).
1. `python3 get.py` / `getsea.py` — opens the game from disk (serve.py, no server) and saves the game's own character SVGs (charSVG with an emotion) to JSON.
2. `python3 make.py` / `makesea.py` — builds the scene page in the game folder (`_thumb.html`), screenshots `#t` to PNG.
3. Convert to JPG (quality ~86), delete `_thumb.html`, point the catalog card's `.pic` at `/<game>/thumb.jpg?v=N`.
Rule: exaggerated but TRUE — only things that are really in the game.
