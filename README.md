# about dhruv

Personal site of **Dhruv Tanwar**. A 3D avatar wears stickers; each sticker is a
chapter of my story. Scroll, and the camera flies from sticker to sticker.

## Structure

```
index.html              page shell + import map
css/style.css           layout and type
js/content.js           all text, links, sticker placement and the works list (edit this)
js/main.js              scroll-driven camera, chapters, works section
js/avatar.js            2.5D avatar: depth-displaced portrait, eyes that follow the cursor,
                        blinking, jacket in the wind, stickers that ride the surface
js/stickers.js          draws the text stickers
tools/build_avatar.py   builds the avatar layers and the die-cut logo stickers
assets/avatar/          avatar.webp (cartoon cut-out), data.png (depth + wind), avatar.json
assets/stickers/        die-cut sticker PNGs
vendor/three/           three.js r187 (MIT), only the files used
```

## Rebuilding the avatar

Put the source images in `source/` (kept out of git): `portrait.png`, `iiitd.png`,
`cosylabs.png`, `car.png`. Then:

```bash
pip install opencv-python numpy
python3 tools/build_avatar.py
```

The eye shapes and face points are fitted to this portrait at the top of the script;
a new portrait needs those numbers adjusted.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Deploy

Every push to `main` publishes to GitHub Pages through
`.github/workflows/deploy.yml` (no build step).

## Next steps

- [ ] Degree and years in `js/content.js`
- [ ] More stickers and chapters
