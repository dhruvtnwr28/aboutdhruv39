# about dhruv

Personal site of **Dhruv Tanwar**: https://dhruvtnwr28.github.io/aboutdhruv39/

My portrait, with stickers on my face, looks at your cursor. Each sticker is a chapter.
As you scroll, the camera moves from one sticker to the next. The background goes soft,
the timeline lights up and a dotted line runs from each chapter to its sticker. At the end
the portrait slides out of frame as the project cards come in.

## How it works

- **Live eyes** (`tools/build_eyes.py`, drawn in `js/stage.js`).
  - The builder traces each eye's lids and fits the iris.
  - It paints the iris out of the white of the eye, then rebuilds the hidden part of the
    iris disc so it can move.
  - In the page, the iris is drawn at the gaze offset: the eyeball's rotation is
    sin(angle) x eyeball radius. The iris narrows a little as it turns sideways, is
    clipped by both lids and is shaded by the upper lid.
  - The upper lid follows the gaze up and down and closes for blinks.
  - Both eyes aim at the cursor from the point between them, through a fast damped spring.
    They track smoothly and never cross. Without a cursor, they look at you, or at the
    text being read.
- **Stickers on the skin** (`tools/build_photo.py`).
  - Each sticker is laid over a hand-made height map of the face: forehead, brow ridge,
    cheekbones, and the nose with its hump and tip. It bends with the surface.
  - It is lit by the photo's own light on the skin under it, with a vinyl gloss, skin
    texture showing through, and a hairline contact shadow.
  - `source/compare.jpg` is a before/after.
- **Page** (`js/main.js`).
  - Scroll position maps to a chapter, with a pause at each sticker.
  - The camera zooms, rolls and blurs the background toward each sticker.
  - The page has a frosted right rail, a dark scrim, a pinned horizontal works gallery
    and a film-grain overlay.

## Structure

```
index.html               page shell + import map
css/style.css            layout and type
js/content.js            all text, links and which sticker each chapter visits (edit this)
js/main.js               cursor -> eyes, scroll -> camera, timeline, leader line, works gallery
js/stage.js              WebGL: portrait, live eyes, sticker glint, camera, depth of field
js/grain.js              film-grain overlay
tools/build_stickers.py  die-cut stickers (R for Rust, git fork, HIRE ME case, rocket, ...)
tools/build_photo.py     sticks them onto the portrait (positions in STICKERS at the top)
tools/build_eyes.py      the eye rig (lid traces in EYES at the top)
tools/fonts/             Luckiest Guy (Apache 2.0) and Mansalva (OFL), used by the sticker builder
assets/photo/            portrait.jpg (stickered), ids.png, photo.json
assets/eyes/             eyes.png (sclera, iris, catchlight), eyes.json
assets/stickers/         sticker PNGs (works covers)
vendor/three/            three.js r187 (MIT)
```

## Rebuilding

Put the sources in `source/` (kept out of git): `portrait.png` (1720 x 2400), `iiitd.png`,
`cosylabs.png`, `car.png`.

```bash
pip install opencv-python numpy pillow scipy
python3 tools/build_stickers.py
python3 tools/build_photo.py
python3 tools/build_eyes.py
```

To move a sticker, change its entry in `STICKERS` in `build_photo.py`. Each entry is the
centre x and y, the height in px on the portrait, and a rotation in degrees. Keep stickers
out of the eye boxes. A new portrait needs its lids traced again in `EYES` in
`build_eyes.py`.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Every push to `main` publishes to GitHub Pages through `.github/workflows/deploy.yml`.

## Credits

- Layout ideas (frosted rail, scrim, hero frame, timeline, pinned works gallery) and the
  film-grain shader come from [sen-3d-resume](https://github.com/dayinji/sen-3d-resume)
  (MIT). The grain shader is adapted with attribution in `js/grain.js`.
