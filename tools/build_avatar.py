"""
Builds the 2.5D cartoon avatar from source/portrait.png.

Outputs (assets/avatar/):
  avatar.webp    cartoon colour + cut-out alpha, original eyes replaced by blank eye whites
  data.png       R = depth (0 back .. 255 front), G = cloth (how much the wind moves it)
  avatar.json    image size, eye shapes (px), sticker anchor points (px)

Also builds die-cut stickers from source/*.png into assets/stickers/.

Run:  python3 tools/build_avatar.py
"""
import json, os
import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'source')
OUT = os.path.join(ROOT, 'assets', 'avatar')
STK = os.path.join(ROOT, 'assets', 'stickers')
os.makedirs(OUT, exist_ok=True); os.makedirs(STK, exist_ok=True)

WORK_W = 1536

# Hand-fitted features on the 1720 x 2400 portrait (pixels)
EYES = {
    'L': dict(c=(686, 812), w=83, up=30, lo=21, iris=(687, 808), r=35),
    'R': dict(c=(1028, 812), w=81, up=30, lo=22, iris=(1023, 808), r=35),
}
FACE = dict(head_c=(855, 900), head_r=(405, 590), nose=(850, 990), mouth=(850, 1140), chin=(855, 1420))
EYE_GROW = 1.14          # cartoon: bigger eyes


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def person_mask(img):
    """Key out the flat sage background."""
    lab = cv2.cvtColor(img[:, :, :3], cv2.COLOR_BGR2LAB).astype(np.float32)
    h, w = lab.shape[:2]
    samples = np.concatenate([lab[:160, :160].reshape(-1, 3), lab[:160, -160:].reshape(-1, 3),
                              lab[1100:1300, :90].reshape(-1, 3), lab[1100:1300, -90:].reshape(-1, 3)])
    mu = samples.mean(0)
    d = np.linalg.norm(lab - mu, axis=2)
    m = (d > 16).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lab_, st, _ = cv2.connectedComponentsWithStats(m)
    keep = 1 + np.argmax(st[1:, cv2.CC_STAT_AREA])
    m = (lab_ == keep).astype(np.uint8)
    # fill holes
    inv = 1 - m
    n, lab2, st2, _ = cv2.connectedComponentsWithStats(inv)
    for i in range(1, n):
        x, y, ww, hh, a = st2[i]
        if x > 0 and y > 0 and x + ww < w and y + hh < h:
            m[lab2 == i] = 1
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    soft = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.6)
    return np.clip((soft - 0.15) / 0.7, 0, 1)


def bulge(img, center, core, radius, s):
    """Magnify a disc around `center` by `s` (cartoon eyes)."""
    h, w = img.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    dx, dy = xx - center[0], yy - center[1]
    r = np.sqrt(dx * dx + dy * dy)
    k = 1 / s + (1 - 1 / s) * smoothstep(core, radius, r)
    mx = center[0] + dx * k
    my = center[1] + dy * k
    return cv2.remap(img, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


def cartoonize(bgr, mask):
    sm = bgr.copy()
    for _ in range(3):
        sm = cv2.bilateralFilter(sm, 9, 34, 9)
    lab = cv2.cvtColor(sm, cv2.COLOR_BGR2LAB).astype(np.float32)
    L = lab[:, :, 0]
    band = 14.0
    Lq = np.round(L / band) * band
    lab[:, :, 0] = L * 0.62 + Lq * 0.38                # soft cel bands
    lab[:, :, 1] = (lab[:, :, 1] - 128) * 1.14 + 128   # a bit more colour
    lab[:, :, 2] = (lab[:, :, 2] - 128) * 1.14 + 128
    out = cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)
    # ink lines from strong edges only
    g = cv2.cvtColor(sm, cv2.COLOR_BGR2GRAY)
    g = cv2.medianBlur(g, 5)
    edges = cv2.Canny(g, 48, 118)
    edges = cv2.dilate(edges, np.ones((2, 2), np.uint8))
    e = cv2.GaussianBlur(edges.astype(np.float32) / 255, (0, 0), 0.8) * 0.42
    ink = np.array([22, 18, 28], np.float32)
    out = out * (1 - e[..., None]) + ink * e[..., None]
    # silhouette outline
    m8 = (mask > 0.5).astype(np.uint8)
    inner = cv2.erode(m8, np.ones((7, 7), np.uint8))
    rim = cv2.GaussianBlur((m8 - inner).astype(np.float32), (0, 0), 1.2)
    out = out * (1 - rim[..., None] * 0.75) + np.array([18, 14, 20], np.float32) * rim[..., None] * 0.75
    return np.clip(out, 0, 255).astype(np.uint8)


def fill_eyes(img, eyes):
    """Paint blank eye whites inside each eye opening (the shader draws moving irises)."""
    h, w = img.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    for e in eyes.values():
        cx, cy = e['c']; ew = e['w'] + 3
        x = (xx - cx) / ew
        inside_x = np.abs(x) < 1
        up = cy - (e['up'] + 3) * (1 - x * x)
        lo = cy + (e['lo'] + 3) * (1 - x * x)
        m = inside_x & (yy > up) & (yy < lo)
        # sclera: warm white, shadowed under the upper lid and toward the corners
        t = np.clip((yy - up) / np.maximum(lo - up, 1), 0, 1)
        shade = 0.66 + 0.34 * smoothstep(0.0, 0.6, t)
        shade *= 1 - 0.22 * np.abs(x) ** 2
        base = np.array([196, 208, 224], np.float32)   # BGR, warm off-white
        col = base[None, None, :] * shade[..., None]
        m3 = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 1.0)[..., None]
        img[:] = (img * (1 - m3) + col * m3).astype(np.uint8)
    return img


def depth_map(mask, f):
    h, w = mask.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    S = f
    # body: inflate the silhouette
    m8 = (mask > 0.5).astype(np.uint8)
    dist = cv2.distanceTransform(m8, cv2.DIST_L2, 5)
    body = np.sqrt(np.clip(dist / (220 * S), 0, 1)) * 0.42
    # head: an ellipsoid
    hx, hy = FACE['head_c'][0] * S, FACE['head_c'][1] * S
    rx, ry = FACE['head_r'][0] * S, FACE['head_r'][1] * S
    q = 1 - ((xx - hx) / rx) ** 2 - ((yy - hy) / ry) ** 2
    head = np.sqrt(np.clip(q, 0, 1)) * 0.62 + 0.3
    head *= smoothstep(-0.02, 0.12, q)
    def smax(a, b, k=0.09):   # smooth maximum: no crease where head meets body
        h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
        return a * (1 - h) + b * h + k * h * (1 - h)
    d = smax(body, head * (q > -0.05))
    # neck
    nx = FACE['head_c'][0] * S
    neck = (1 - ((xx - nx) / (165 * S)) ** 2)
    neck = np.sqrt(np.clip(neck, 0, 1)) * 0.5 * smoothstep(1380 * S, 1460 * S, yy) * (1 - smoothstep(1600 * S, 1700 * S, yy))
    d = smax(d, neck)

    def g(cx, cy, sx, sy, a):
        return a * np.exp(-(((xx - cx * S) / (sx * S)) ** 2 + ((yy - cy * S) / (sy * S)) ** 2))
    d += g(*FACE['nose'], 55, 70, 0.13) + g(850, 900, 35, 120, 0.05)          # nose + bridge
    d += g(650, 1010, 120, 90, 0.04) + g(1060, 1010, 120, 90, 0.04)            # cheeks
    d += g(*FACE['mouth'], 120, 45, 0.035) + g(855, 1320, 150, 110, 0.04)     # lips, chin
    d -= g(686, 812, 90, 55, 0.05) + g(1028, 812, 90, 55, 0.05)               # eye sockets
    d += g(855, 700, 330, 40, 0.025)                                          # brow ridge
    d *= mask
    d = cv2.GaussianBlur(d, (0, 0), 11 * S + 1)
    d = d / d.max()
    # cloth: everything below the collar that is not skin
    hsv = cv2.cvtColor(np.zeros((1, 1, 3), np.uint8), cv2.COLOR_BGR2HSV)
    cloth = smoothstep(1470 * S, 1700 * S, yy) * (0.35 + 0.65 * smoothstep(1600 * S, 2350 * S, yy))
    cloth *= mask
    return d, cloth


def die_cut(path, out, size=560, border=22, white_bg=True):
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if im.shape[2] == 3:
        im = cv2.cvtColor(im, cv2.COLOR_BGR2BGRA)
    bgr = im[:, :, :3].astype(np.int32)
    if (im[:, :, 3] < 10).mean() > 0.05:
        # the image already has a transparent background
        alpha = np.where(im[:, :, 3] > 40, 255, 0).astype(np.uint8)
        alpha = cv2.morphologyEx(alpha, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
        return _finish_die_cut(im, alpha, out, size, border)
    # otherwise flood the near-white background from the borders
    near_white = (bgr.min(axis=2) > 236).astype(np.uint8)
    h, w = near_white.shape
    ff = near_white.copy()
    mask = np.zeros((h + 2, w + 2), np.uint8)
    for (x, y) in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if ff[y, x]:
            cv2.floodFill(ff, mask, (x, y), 2)
    alpha = (ff != 2).astype(np.uint8) * 255
    alpha = cv2.morphologyEx(alpha, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    return _finish_die_cut(im, alpha, out, size, border)


def _finish_die_cut(im, alpha, out, size, border):
    # drop specks (e.g. a generator watermark in a corner): keep only sizeable pieces
    n, lab, st, _ = cv2.connectedComponentsWithStats((alpha > 0).astype(np.uint8))
    if n > 2:
        big = st[1:, cv2.CC_STAT_AREA].max()
        for i in range(1, n):
            if st[i, cv2.CC_STAT_AREA] < big * 0.02:
                alpha[lab == i] = 0
    ys, xs = np.where(alpha > 0)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    pad = 10
    im = im[max(0, y0 - pad):y1 + pad, max(0, x0 - pad):x1 + pad].copy()
    alpha = alpha[max(0, y0 - pad):y1 + pad, max(0, x0 - pad):x1 + pad]
    k = (size - 2 * (border + 18)) / max(im.shape[:2])
    im = cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    alpha = cv2.resize(alpha, (im.shape[1], im.shape[0]), interpolation=cv2.INTER_AREA)
    H, W = im.shape[0] + 2 * (border + 18), im.shape[1] + 2 * (border + 18)
    canvas = np.zeros((H, W, 4), np.float32)
    oy = ox = border + 18
    a = np.zeros((H, W), np.uint8); a[oy:oy + im.shape[0], ox:ox + im.shape[1]] = alpha
    outline = cv2.dilate(a, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (border * 2 + 1, border * 2 + 1)))
    outline = cv2.GaussianBlur(outline, (0, 0), 1.2)
    shadow = cv2.GaussianBlur(outline.astype(np.float32), (0, 0), 7)
    shadow = np.roll(shadow, 5, axis=0) * 0.35
    canvas[..., 3] = np.maximum(shadow, outline.astype(np.float32))
    canvas[..., :3] = 0
    wm = outline.astype(np.float32)[..., None] / 255
    canvas[..., :3] = canvas[..., :3] * (1 - wm) + 255 * wm
    art = np.zeros((H, W, 3), np.float32); art[oy:oy + im.shape[0], ox:ox + im.shape[1]] = im[:, :, :3]
    am = a.astype(np.float32)[..., None] / 255
    canvas[..., :3] = canvas[..., :3] * (1 - am) + art * am
    cv2.imwrite(out, np.clip(canvas, 0, 255).astype(np.uint8))
    return W / H


def main():
    src = cv2.imread(os.path.join(SRC, 'portrait.png'), cv2.IMREAD_UNCHANGED)
    H0, W0 = src.shape[:2]
    # remove the generator's sparkle mark (bottom right, on the jacket)
    wm = np.zeros((H0, W0), np.uint8); cv2.circle(wm, (1512, 2232), 34, 255, -1)
    src[:, :, :3] = cv2.inpaint(np.ascontiguousarray(src[:, :, :3]), wm, 9, cv2.INPAINT_TELEA)
    mask0 = person_mask(src)
    f = WORK_W / W0
    W, H = WORK_W, int(round(H0 * f))
    bgr = cv2.resize(src[:, :, :3], (W, H), interpolation=cv2.INTER_AREA)
    mask = cv2.resize(mask0, (W, H), interpolation=cv2.INTER_AREA)

    eyes = {}
    for k, e in EYES.items():
        cx, cy = e['c'][0] * f, e['c'][1] * f
        bgr = bulge(bgr, (cx, cy), 70 * f * EYE_GROW, 150 * f, EYE_GROW)
        g = EYE_GROW * f
        eyes[k] = dict(c=[cx, cy], w=e['w'] * g, up=e['up'] * g, lo=e['lo'] * g,
                       iris=[cx + (e['iris'][0] - e['c'][0]) * g, cy + (e['iris'][1] - e['c'][1]) * g], r=e['r'] * g)

    toon = cartoonize(bgr, mask)
    toon = fill_eyes(toon, eyes)
    depth, cloth = depth_map(mask, f)

    rgba = np.dstack([toon, (mask * 255).astype(np.uint8)])
    cv2.imwrite(os.path.join(OUT, 'avatar.webp'), rgba, [cv2.IMWRITE_WEBP_QUALITY, 92])
    data = np.dstack([np.zeros_like(depth), cloth, depth])  # BGR order -> R = depth, G = cloth
    cv2.imwrite(os.path.join(OUT, 'data.png'), np.clip(data * 255, 0, 255).astype(np.uint8))

    # sticker anchors on the portrait (px, in output space)
    anchors = {
        'school':   (1095, 950), 'research': (610, 955), 'oss': (850, 628),
        'freelance': (1075, 1215), 'projects': (630, 1215), 'skills': (850, 1545),
        'contact':  (470, 1860), 'car': (1235, 1720),
    }
    meta = dict(width=W, height=H, eyes=eyes, anchors={k: [x * f, y * f] for k, (x, y) in anchors.items()})
    json.dump(meta, open(os.path.join(OUT, 'avatar.json'), 'w'), indent=1)

    aspects = {}
    for name in ['iiitd', 'cosylabs', 'car']:
        aspects[name] = die_cut(os.path.join(SRC, f'{name}.png'), os.path.join(STK, f'{name}.png'))
    print('avatar', W, H, 'stickers', aspects)


if __name__ == '__main__':
    main()
