"""Sticks the die-cut stickers onto the portrait as if they were really on his face.

Each sticker is laid over a hand-modelled height field of the face (forehead, brow ridge,
cheekbones, nose with its hump and tip), so it bends with the surface: it narrows as the
nose or cheek turns away from the camera and its centre rides the ridge of the nose.
Lighting comes from the photo itself (the skin brightness under the sticker), plus a vinyl
gloss from the surface normal, skin texture pressing through, and a hairline contact shadow.

Writes
  assets/photo/portrait.jpg                     the stickered portrait
  assets/photo/ids.png                          which sticker covers each pixel (for the glint)
  assets/photo/photo.json                       sticker centres and sizes, photo size
  source/compare.jpg                            before / after, side by side
"""
import json, os
import cv2
import numpy as np
from scipy.interpolate import griddata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'source')
OUT = os.path.join(ROOT, 'assets', 'photo')

# name: centre x, centre y, height along the skin (px on the 1720 x 2400 portrait), rotation (deg)
STICKERS = {
    'rust':      (858, 906, 112, -3),     # on the nose, over the bridge and hump
    'iiitd':     (622, 948, 94, -10),     # left cheekbone
    'cosylabs':  (1093, 950, 84, 9),      # right cheekbone
    'car':       (642, 624, 58, -8),      # forehead, left
    'oss':       (812, 620, 58, 10),      # forehead, centre
    'hi':        (1165, 884, 58, 8),      # right temple, turning away
    'braces':    (541, 872, 48, -8),      # left temple
    'freelance': (702, 1016, 54, 10),     # beside the left nostril
    'rocket':    (1012, 1010, 62, -18),   # beside the right nostril
}

FX0, FY0, FX1, FY1 = 380, 470, 1340, 1220      # face region we model


def gauss(x, m, s):
    return np.exp(-0.5 * ((x - m) / s) ** 2)


def height_field():
    ys, xs = np.mgrid[FY0:FY1, FX0:FX1].astype(np.float32)
    X, Y = (xs - 857) / 375, (ys - 930) / 620
    z = 320 * np.sqrt(np.clip(1 - X * X - Y * Y, .03, 1))
    # nose: ridge along the midline; height and width change down its length (hump ~885, tip ~1000)
    hN = np.interp(ys, [760, 800, 860, 885, 915, 975, 1005, 1035, 1062], [0, 22, 42, 51, 55, 84, 93, 62, 0])
    wN = np.interp(ys, [760, 860, 950, 1005, 1060], [24, 29, 40, 58, 60])
    z += hN * gauss(xs, 857, wN)
    # cheekbones, eye sockets, brow ridge
    for cx in (612, 1102):
        z += 28 * gauss(xs, cx, 85) * gauss(ys, 925, 85)
    for cx, cy in ((684, 806), (1026, 807)):
        z -= 22 * gauss(xs, cx, 70) * gauss(ys, cy, 45)
    z += 12 * gauss(ys, 705, 35) * gauss(xs, 857, 260)
    z = cv2.GaussianBlur(z.astype(np.float32), (0, 0), 2)
    zy, zx = np.gradient(z)
    return z, zx.astype(np.float32), zy.astype(np.float32)


def sample(img, x, y):
    return cv2.remap(img, (x - FX0).astype(np.float32).reshape(1, -1), (y - FY0).astype(np.float32).reshape(1, -1),
                     cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).reshape(x.shape)


def drape(cx, cy, offs, zx, zy, ds=.5):
    """Walks out from the centre along each offset, spending its length as arc length over the surface."""
    n = len(offs)
    L = np.hypot(offs[:, 0], offs[:, 1])
    d = np.where(L[:, None] > 1e-6, offs / np.maximum(L, 1e-6)[:, None], 0)
    pos = np.tile(np.array([cx, cy], np.float64), (n, 1))
    rem = L.copy()
    while (rem > 1e-6).any():
        step = np.minimum(ds, rem)
        g = sample(zx, pos[:, 0], pos[:, 1]) * d[:, 0] + sample(zy, pos[:, 0], pos[:, 1]) * d[:, 1]
        pos += d * (step / np.sqrt(1 + g * g))[:, None]
        rem -= step
    return pos


def main():
    os.makedirs(OUT, exist_ok=True)
    photo = cv2.imread(os.path.join(SRC, 'portrait.png'))
    H, W = photo.shape[:2]
    out = photo.astype(np.float32)
    lab = cv2.cvtColor(photo, cv2.COLOR_BGR2LAB)
    Lum = lab[..., 0].astype(np.float32)
    Lb = cv2.GaussianBlur(Lum, (0, 0), 6)
    Ls = cv2.GaussianBlur(Lum, (0, 0), 1.2)
    face = np.zeros_like(Lum, bool); face[FY0:FY1, FX0:FX1] = True
    skin = face & (Lum > 70)
    L_lit = np.percentile(Lb[skin], 94)
    z, zx, zy = height_field()
    nrm = np.dstack([-zx, -zy, np.ones_like(zx)]); nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    Ld = np.array([-.15, -.5, 1.0]); Ld /= np.linalg.norm(Ld)
    Hh = Ld + np.array([0, 0, 1.0]); Hh /= np.linalg.norm(Hh)
    ndh = np.clip((nrm @ Hh), 0, 1)
    spec_full = np.zeros_like(Lum)
    spec_full[FY0:FY1, FX0:FX1] = .34 * ndh ** 70 + .09 * ndh ** 14

    ids = np.zeros((H, W), np.uint8)
    meta = []
    rng = np.random.default_rng(3)
    shadow_acc = np.zeros((H, W), np.float32)
    layers = []
    for idx, (name, (cx, cy, hpx, rot)) in enumerate(STICKERS.items()):
        st = cv2.imread(os.path.join(SRC, 'flat', f'{name}.png'), cv2.IMREAD_UNCHANGED).astype(np.float32)
        sh, sw = st.shape[:2]
        # content height (alpha extent) is what we size by
        ys_a = np.nonzero(st[..., 3].max(1) > 0)[0]
        content_h = ys_a.max() - ys_a.min() + 1
        s = hpx / content_h
        tw, th = max(8, int(round(sw * s * 1.6))), max(8, int(round(sh * s * 1.6)))
        small = cv2.resize(st, (tw, th), interpolation=cv2.INTER_AREA)
        G = 41
        gu, gv = np.meshgrid(np.linspace(0, sw, G), np.linspace(0, sh, G))
        loc = np.stack([(gu - sw / 2) * s, (gv - sh / 2) * s], -1).reshape(-1, 2)
        a = np.radians(rot)
        R = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
        offs = loc @ R.T
        pos = drape(cx, cy, offs, zx, zy)
        x0, y0 = int(np.floor(pos[:, 0].min())) - 2, int(np.floor(pos[:, 1].min())) - 2
        x1, y1 = int(np.ceil(pos[:, 0].max())) + 3, int(np.ceil(pos[:, 1].max())) + 3
        gy, gx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        src = np.stack([gu.ravel() / sw * tw, gv.ravel() / sh * th], -1)
        uv = griddata(pos, src, (gx + .5, gy + .5), method='linear')
        mx = np.nan_to_num(uv[..., 0], nan=-10).astype(np.float32)
        my = np.nan_to_num(uv[..., 1], nan=-10).astype(np.float32)
        warped = cv2.remap(small, mx - .5, my - .5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
        A = warped[..., 3] / 255.
        col = warped[..., :3]

        # ---- light it like the skin under it
        roi = (slice(y0, y1), slice(x0, x1))
        f = np.clip(Lb[roi] / L_lit, .22, 1.12) ** .75
        bump = np.clip((Lum[roi] - Ls[roi]) / L_lit * .25, -.05, .05) + \
               np.clip((Ls[roi] - Lb[roi]) / L_lit * .35, -.07, .07)
        tint = np.array([.93, .97, 1.0])             # BGR: warm light
        lit = col * f[..., None] * tint[None, None] * (1 + bump[..., None])
        spec = spec_full[roi] * np.clip(Lb[roi] / L_lit, .3, 1.1)
        lit = lit + spec[..., None] * 255
        lit += rng.normal(0, 2.2, lit.shape[:2])[..., None]
        layers.append((roi, lit, A))
        sha = np.zeros_like(A); sha[1:] = A[:-1]                       # light from above: shadow falls a px low
        shadow_acc[roi] = np.maximum(shadow_acc[roi], cv2.GaussianBlur(sha.astype(np.float32), (0, 0), 1.6))
        ids[roi][A > .5] = idx + 1
        ys_, xs_ = np.nonzero(A > .5)
        rad = float(np.sqrt(((xs_ + x0 - cx) ** 2 + (ys_ + y0 - cy) ** 2)).max())
        meta.append(dict(name=name, x=cx, y=cy, r=round(rad, 1), box=[x0, y0, x1 - x0, y1 - y0]))
        print(f'{name:10s} box {x1 - x0}x{y1 - y0}  r={rad:.0f}')

    # contact shadow on the skin, then the stickers on top
    out *= (1 - .2 * shadow_acc)[..., None]
    for roi, lit, A in layers:
        out[roi] = out[roi] * (1 - A[..., None]) + lit * A[..., None]
    out = np.clip(out, 0, 255).astype(np.uint8)

    cv2.imwrite(os.path.join(OUT, 'portrait.jpg'), out, [cv2.IMWRITE_JPEG_QUALITY, 89, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])
    cv2.imwrite(os.path.join(OUT, 'ids.png'), ids * 20)
    bg = photo[40:200, 40:200].reshape(-1, 3).mean(0)
    shirt = np.median(photo[H - 120:H, W // 5: 4 * W // 5].reshape(-1, 3), 0)
    json.dump(dict(size=[W, H], background='#%02x%02x%02x' % (int(bg[2]), int(bg[1]), int(bg[0])),
                   shirt='#%02x%02x%02x' % (int(shirt[2]), int(shirt[1]), int(shirt[0])), stickers=meta),
              open(os.path.join(OUT, 'photo.json'), 'w'), indent=1)

    # before / after
    crop = (slice(430, 1330), slice(380, 1340))
    a, b = photo[crop].copy(), out[crop].copy()
    for im, label in ((a, 'without stickers'), (b, 'with stickers')):
        cv2.putText(im, label, (24, 52), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (255, 255, 255), 2, cv2.LINE_AA)
    cv2.imwrite(os.path.join(SRC, 'compare.jpg'), np.hstack([a, np.full((a.shape[0], 12, 3), 255, np.uint8), b]),
                [cv2.IMWRITE_JPEG_QUALITY, 92])


if __name__ == '__main__':
    main()
