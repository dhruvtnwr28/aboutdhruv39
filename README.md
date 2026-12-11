# about dhruv

Personal site of **Dhruv Tanwar**: https://dhruvtnwr28.github.io/aboutdhruv39/

The avatar is real footage of a rendered head turning, played back frame by frame.
Move the cursor and he looks toward it. Every sticker on his face is a chapter. As you
scroll, the camera drifts from one sticker to the next, the background goes soft, the
timeline lights up and a dotted line runs from each chapter to its sticker. At the end he
glances at the incoming project cards and slides out of frame.

## How it works

- **Frames.** `tools/build_frames.py` crops the source video to the head, upscales each
  frame 2x (OpenCV FSRCNN, Lanczos fallback), sharpens it and packs 73 poses into WebP
  strips (960 px for desktop, 540 px for phones).
- **Stickers that stay on the face.** Each sticker is a 9x9 mesh. Dense optical flow (DIS)
  carries every mesh point from the front-facing frame to every other pose, refined with
  a homography. The points follow the nose hump, cheek and beard. A per-point visibility
  value fades a sticker as it turns past the silhouette.
- **Stage** (`js/stage.js`). A single WebGL pass cross-fades the two nearest frames, so
  the head turns smoothly at any speed. A 2D camera (focus, zoom, roll) adds radial
  depth of field. Stickers are shaded by the skin underneath them.
- **Page** (`js/main.js`).
  - The cursor maps to a head pose through a critically damped spring.
  - Scroll position maps to a chapter index with a dwell at each sticker.
  - The page has a frosted right rail, a dark scrim, a pinned horizontal works gallery
    and a film-grain overlay.

## Structure

```
index.html              page shell + import map
css/style.css           layout and type
js/content.js           all text, links and which sticker/pose each chapter uses (edit this)
js/main.js              cursor + scroll choreography, timeline, leader line, works gallery
js/stage.js             WebGL stage: frames, tracked sticker meshes, camera, depth of field
js/grain.js             film-grain overlay
tools/build_stickers.py die-cut stickers (R for Rust, git fork, HIRE ME case, rocket, ...)
tools/build_frames.py   frames, sticker tracking and visibility
tools/fonts/            Luckiest Guy (Apache 2.0) and Mansalva (OFL), used by the sticker builder
assets/avatar/          strips, track.bin, vis.bin, avatar.json
assets/stickers/        sticker PNGs
vendor/three/           three.js r187 (MIT)
```

## Rebuilding

Put the sources in `source/` (kept out of git): `avatar.mp4`, `iiitd.png`, `cosylabs.png`,
`car.png`. For the 2x upscale, download `FSRCNN_x2.pb` from
[Saafke/FSRCNN_Tensorflow](https://github.com/Saafke/FSRCNN_Tensorflow/tree/master/models)
into `tools/models/`. Without it, the script falls back to Lanczos.

```bash
pip install opencv-contrib-python numpy pillow    # ffmpeg must be on PATH
python3 tools/build_stickers.py
python3 tools/build_frames.py              # add --preview for a tracking check image
```

To move a sticker, change its entry in `STICKERS` at the top of `build_frames.py`. Each
entry is the centre x and y and the height in px on the 720 x 720 front-facing frame,
plus a rotation in degrees. Then rebuild.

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
- The cursor-to-frame scrubbing follows the cursor-hero technique.
