# about dhruv

Personal site of **Dhruv Tanwar**. A 3D avatar wears stickers; each sticker is a
chapter of my story. Scroll, and the camera flies from sticker to sticker.

## Structure

```
index.html            page shell + import map
css/style.css         layout and type
js/content.js         all text, links and sticker definitions (edit this)
js/main.js            scene, lighting, decals, scroll-driven camera
js/head.js            loads models/avatar.glb, or builds a placeholder head
js/stickers.js        draws the die-cut stickers
models/               put avatar.glb here
assets/stickers/      real sticker images (logos)
vendor/three/         three.js r187 (MIT), only the files used
```

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Deploy

Every push to `main` publishes to GitHub Pages through
`.github/workflows/deploy.yml` (no build step).

## Next steps

- [ ] Replace the placeholder head with my avatar (`models/avatar.glb`)
- [ ] College name, degree and years in `js/content.js`
- [ ] College logo sticker in `assets/stickers/`
- [ ] More stickers and chapters
