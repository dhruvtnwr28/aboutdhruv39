# Your avatar goes here

Save your 3D head as `models/avatar.glb` and the site uses it automatically
instead of the placeholder head.

- Format: glTF binary (`.glb`), facing +Z (towards the camera), head upright.
- Keep it under ~5 MB; compress textures to 1024–2048 px.
- Name the face mesh `Head` (or anything containing head / face / skin) so the
  stickers are projected onto the right mesh.
- Sticker positions are set in `js/content.js` as `[yaw, pitch]` angles from the
  centre of the face, so they adapt to any head shape.
