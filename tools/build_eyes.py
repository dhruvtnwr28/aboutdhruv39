"""Builds the live-eye rig from the portrait.

For each eye it fits the opening (upper/lower lid), the iris and the catchlight, then writes
  assets/eyes/eyes.png   atlas: sclera with the iris removed, completed iris discs, catchlights
  assets/eyes/eyes.json  geometry the shader needs (lid curves, iris centre/radius, atlas rects)
The page draws the iris on top of the sclera at the gaze offset, clips it with the lids,
shades it with the upper-lid shadow, and can lower the upper lid for blinks.
"""
import json, os, sys
import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'source', 'portrait.png')
OUT = os.path.join(ROOT, 'assets', 'eyes')
N = 64                      # lid curve samples per eye
SH_K, SH_W = 0.55, 4.5      # upper-lid shadow: 1 - K * exp(-d / W)

# hand-fitted on the 1720 x 2400 portrait (opening corners, upper/lower lid margins)
EYES = {
  'L': dict(guess=(684, 812, 34.4),
            upper=[(603, 829), (610, 822.5), (613, 817.5), (620, 811.5), (630, 805.5), (640, 799.5), (648, 795.5), (660, 791.5),
                   (675, 789.5), (690, 789), (705, 790), (715, 792), (720, 793.5), (730, 796.5), (740, 801.5), (750, 809.5),
                   (757, 817.5), (762, 823.5), (766, 828)],
            lower=[(603, 829), (615, 830.5), (630, 831.5), (650, 832.5), (680, 833), (710, 832.5), (730, 832), (750, 831),
                   (760, 829.5), (766, 828)]),
  'R': dict(guess=(1027.5, 813.75, 35),
            upper=[(944, 824), (948, 819.5), (955, 815.5), (962, 811.5), (970, 805.5), (980, 799.5), (985, 795.5), (992, 791),
                   (1005, 789.5), (1025, 789), (1045, 790), (1060, 795.5), (1070, 797.5), (1080, 802.5), (1090, 809.5),
                   (1100, 817.5), (1108, 823.5), (1112, 828)],
            lower=[(944, 824), (946, 827.5), (960, 830), (980, 831.5), (1000, 832.5), (1025, 833), (1060, 833), (1080, 832),
                   (1100, 830), (1112, 828)]),
}


def smooth_curve(v, sigma=2.2):
    """Lid margins are smooth: blur the traced polyline, keep its corners fixed."""
    pad = np.concatenate([2 * v[0] - v[1:8][::-1], v, 2 * v[-1] - v[-8:-1][::-1]])
    k = cv2.getGaussianKernel(int(sigma * 6) | 1, sigma)[:, 0]
    sm = np.convolve(pad, k, mode='same')[7:-7]
    sm[0], sm[-1] = v[0], v[-1]
    return sm


def samp(img, xs, ys, interp=cv2.INTER_LINEAR):
    return cv2.remap(img, np.asarray(xs, np.float32), np.asarray(ys, np.float32), interp, borderMode=cv2.BORDER_REPLICATE)


def fit_iris(lum, guess):
    gx, gy, _ = guess
    th = np.concatenate([np.radians(np.linspace(-55, 55, 45)), np.radians(np.linspace(125, 235, 45))])[None]
    best = None
    for cx in np.arange(gx - 6, gx + 6.01, .25):
        for cy in np.arange(gy - 8, gy + 8.01, .25):
            for r in np.arange(30, 40, .25):
                d = samp(lum, cx + (r + 2.5) * np.cos(th), cy + (r + 2.5) * np.sin(th))[0] - \
                    samp(lum, cx + (r - 2.5) * np.cos(th), cy + (r - 2.5) * np.sin(th))[0]
                s = d.mean()
                if best is None or s > best[0]:
                    best = (s, cx, cy, r)
    return best[1:]


def refine_upper(lum, xs, U, cx, r):
    """Move the upper margin down past the lashes wherever sclera is visible under them."""
    shift = np.full(len(xs), np.nan)
    for i, x in enumerate(xs):
        if abs(x - cx) < r + 3:
            continue
        col = samp(lum, np.full((1, 14), x), (U[i] - 2 + np.arange(14))[None])[0]
        bright = np.percentile(col, 90)
        dark = col[:4].min()
        if bright - dark < 25:
            continue
        thr = dark + .55 * (bright - dark)
        k = np.argmax(col > thr)
        shift[i] = max(0., (k - 2) - 1.0)          # keep a hair of lash overlap
    ok = ~np.isnan(shift)
    if ok.sum() < 4:
        return U
    # one smooth bow across the eye (no kinks where the iris columns start)
    t = np.linspace(0, 1, len(xs))
    A = np.stack([np.ones_like(t), t, t * t], 1)
    coef, *_ = np.linalg.lstsq(A[ok], shift[ok], rcond=None)
    sh = np.clip(A @ coef, 0, 6)
    sh *= np.clip(np.minimum(t, 1 - t) / .1, 0, 1) ** .7
    return U + sh


def polar_fill(img, valid, cx, cy, R):
    """Completes a disc by copying rotated sectors of itself into the gaps."""
    A, Rn = 360, int(np.ceil(R)) + 1
    th = np.radians(np.arange(A))
    rr = np.arange(Rn, dtype=np.float32)
    X = (cx + rr[:, None] * np.cos(th)[None]).astype(np.float32)
    Y = (cy + rr[:, None] * np.sin(th)[None]).astype(np.float32)
    P = cv2.remap(img, X, Y, cv2.INTER_LINEAR)
    V = cv2.remap(valid.astype(np.float32), X, Y, cv2.INTER_LINEAR) > .99
    out, have = P.copy(), V.copy()
    for s in (80, -80, 100, -100, 60, -60, 120, -120, 180, 40, -40, 140, -140, 20, -20, 160, -160):
        Ps, Vs = np.roll(P, s, axis=1), np.roll(V, s, axis=1)
        take = (~have) & Vs
        out[take] = Ps[take]
        have |= take
    # last resort: angular mean per radius
    for i in range(Rn):
        if (~have[i]).any() and have[i].any():
            out[i, ~have[i]] = out[i, have[i]].mean(0)
    # feather the seams with a light angular blur where we copied
    sm = cv2.GaussianBlur(out, (5, 1), 0)
    seam = cv2.dilate((~V).astype(np.uint8), np.ones((1, 7))) & cv2.dilate(V.astype(np.uint8), np.ones((1, 7)))
    out[seam > 0] = sm[seam > 0]
    # back to cartesian
    S = 2 * Rn + 2
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    dx, dy = xx - S / 2 + .5, yy - S / 2 + .5
    rad = np.sqrt(dx * dx + dy * dy)
    ang = (np.degrees(np.arctan2(dy, dx)) % 360).astype(np.float32)
    disc = cv2.remap(out, ang, np.minimum(rad, Rn - 1.001).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    return disc, rad


def push_pull(img, w, levels=7):
    """Smooth hole filling: average the known pixels down a pyramid, then fill back up."""
    pyr = [(img * w[..., None], w)]
    for _ in range(levels):
        a, b = pyr[-1]
        if min(b.shape) < 4:
            break
        pyr.append((cv2.pyrDown(a), cv2.pyrDown(b)))
    a, b = pyr[-1]
    cur = a / np.maximum(b, 1e-6)[..., None]
    for a, b in reversed(pyr[:-1]):
        up = cv2.resize(cur, (b.shape[1], b.shape[0]), interpolation=cv2.INTER_LINEAR)
        known = a / np.maximum(b, 1e-6)[..., None]
        t = np.clip(b * 2.2, 0, 1)[..., None]          # trust each level as far as it has data
        cur = known * t + up * (1 - t)
    return cur


def lid_shade(d):
    return 1 - SH_K * np.exp(-np.maximum(d, 0) / SH_W)


def fill_sclera(box, keep, U, Lo, xs, bx0, by0):
    """Fills the holes (iris, catchlight, lash band) from the sclera beside them.
    Works in rows normalised between the lids, on de-shaded colour, then puts the lid shadow back."""
    H, W = box.shape[:2]
    f = box.astype(np.float32)
    gy, gx = np.mgrid[0:H, 0:W].astype(np.float32)
    px = np.arange(W, dtype=np.float32) + bx0 + .5
    Ux = np.interp(px, xs, U).astype(np.float32)
    Lx = np.interp(px, xs, Lo).astype(np.float32)
    hx = np.maximum(Lx - Ux, 1.0)
    d = (gy + by0 + .5) - Ux[None]
    S = lid_shade(d)[..., None]
    g = f / S
    V0, V1, NV = -0.6, 1.15, 70
    vv = np.linspace(V0, V1, NV, dtype=np.float32)
    mapx = np.repeat(np.arange(W, dtype=np.float32)[None], NV, 0)
    mapy = (Ux[None] - by0 - .5 + vv[:, None] * hx[None]).astype(np.float32)
    R = cv2.remap(g, mapx, mapy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    K = cv2.remap(keep.astype(np.float32), mapx, mapy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT) > .99
    sq = 3
    Rs = cv2.resize(R, (max(4, W // sq), NV), interpolation=cv2.INTER_AREA)
    Ks = (cv2.resize(K.astype(np.float32), (max(4, W // sq), NV), interpolation=cv2.INTER_AREA) > .999).astype(np.float32)
    fill = cv2.resize(push_pull(Rs, Ks), (W, NV), interpolation=cv2.INTER_CUBIC)
    # inside each row, bridge a hole linearly between the sclera on its two sides (no seams at either edge)
    Rsm = cv2.GaussianBlur(R, (0, 0), sigmaX=1.2, sigmaY=1.5)
    for row in range(NV):
        k = K[row]
        idx = np.flatnonzero(k)
        if len(idx) < 2:
            continue
        gaps = np.flatnonzero(np.diff(idx) > 1)
        for g in gaps:
            a, b = idx[g], idx[g + 1]
            la = Rsm[row, max(a - 2, idx[0]):a + 1][k[max(a - 2, idx[0]):a + 1]].mean(0)
            rb = Rsm[row, b:b + 3][k[b:b + 3]].mean(0)
            tt = np.linspace(0, 1, b - a + 1)[1:-1, None]
            fill[row, a + 1:b] = la * (1 - tt) + rb * tt
    fill = cv2.GaussianBlur(fill, (0, 0), sigmaX=.8, sigmaY=1.6)
    Rf = np.where(K[..., None], R, fill)
    vrow = (((gy + by0 + .5) - Ux[None]) / hx[None] - V0) / (V1 - V0) * (NV - 1)
    res = cv2.remap(Rf, gx, vrow.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE) * S
    # feather a few px into the real sclera so the seam never shows when the iris moves away
    dist = cv2.distanceTransform(keep.astype(np.uint8), cv2.DIST_L2, 3)
    wk = np.clip((dist - .5) / 4, 0, 1)[..., None]
    res = f * wk + res * (1 - wk)
    hp = f - cv2.GaussianBlur(f, (0, 0), 1.5)
    sd = hp[keep].std(0) if keep.sum() > 50 else np.full(3, 3.)
    rng = np.random.default_rng(7)
    noise = cv2.GaussianBlur(rng.normal(0, 1, (H, W)).astype(np.float32), (0, 0), .6)
    noise /= noise.std()
    res = res + (~keep)[..., None] * noise[..., None] * sd[None, None] * .9
    return np.clip(res, 0, 255).astype(np.uint8)


def main():
    os.makedirs(OUT, exist_ok=True)
    im = cv2.imread(SRC)
    lab = cv2.cvtColor(im, cv2.COLOR_BGR2LAB)
    lum = cv2.GaussianBlur(lab[..., 0].astype(np.float32), (0, 0), .8)
    eyes, tiles = {}, {}
    for k, e in EYES.items():
        cx, cy, r = fit_iris(lum, e['guess'])
        up, lo = np.array(e['upper'], float), np.array(e['lower'], float)
        x0, x1 = up[0, 0], up[-1, 0]
        xs = np.linspace(x0, x1, N)
        U = smooth_curve(np.interp(xs, up[:, 0], up[:, 1]))
        Lo = smooth_curve(np.interp(xs, lo[:, 0], lo[:, 1]))
        U = np.minimum(U, Lo)

        # eye box (photo px): room above for the lid skin we stretch when blinking
        bx0, bx1 = int(np.floor(x0)) - 6, int(np.ceil(x1)) + 6
        by0, by1 = int(np.floor(U.min())) - 30, int(np.ceil(Lo.max())) + 8
        box = im[by0:by1, bx0:bx1]
        H, W = box.shape[:2]
        gy, gx = np.mgrid[0:H, 0:W].astype(np.float32)
        px, py = gx + bx0 + .5, gy + by0 + .5
        Ux = np.interp(px, xs, U, left=np.nan, right=np.nan)
        Lx = np.interp(px, xs, Lo, left=np.nan, right=np.nan)
        inside = (py > Ux) & (py < Lx)
        d_up = py - Ux
        rr = np.sqrt((px - cx) ** 2 + (py - cy) ** 2)
        # catchlight: bright blob on the cornea
        L = lab[by0:by1, bx0:bx1, 0].astype(np.float32)
        catch = inside & (rr < r * .85) & (py < cy + 4) & (L > 120)
        nlab, labels, stats, _ = cv2.connectedComponentsWithStats(catch.astype(np.uint8))
        catch = np.isin(labels, [i for i in range(1, nlab) if stats[i, cv2.CC_STAT_AREA] >= 2])
        catch_d = cv2.dilate(catch.astype(np.uint8), np.ones((5, 5))) > 0
        ys_c, xs_c = np.nonzero(catch)
        ccx, ccy = xs_c.mean() + bx0 + .5, ys_c.mean() + by0 + .5

        # ---- sclera: everything inside the opening except the iris and catchlight; lashes above get sclera too
        keep = inside & (rr > r + 2.5) & ~catch_d & (d_up > 1.5)
        sclera = fill_sclera(box, keep, U, Lo, xs, bx0, by0)
        orig_ok = inside & (rr > r + 2.5) & ~catch_d & (d_up <= 1.5)
        sclera[orig_ok] = box[orig_ok]

        # ---- iris: de-shade, drop the lid-shadowed top, the catchlight and the margins; complete the disc
        shade = lid_shade(d_up)
        valid = inside & (d_up > 3) & (py < Lx - 1.2) & ~catch_d & (rr < r + 3)
        clean = box.astype(np.float32) / np.maximum(shade, .3)[..., None]
        Rdisc = r + 4
        disc, rad = polar_fill(np.clip(clean, 0, 255).astype(np.float32), valid, cx - bx0 - .5, cy - by0 - .5, Rdisc)
        alpha = np.clip((r + 1.2 - rad) / 2.4, 0, 1)               # soft limbus
        iris = np.dstack([np.clip(disc, 0, 255), alpha * 255]).astype(np.uint8)

        # ---- catchlight sprite (premultiplied-ish: we keep its own lift over the iris)
        cpad = 6
        cy0, cy1 = ys_c.min() - cpad, ys_c.max() + cpad + 1
        cx0, cx1 = xs_c.min() - cpad, xs_c.max() + cpad + 1
        cbox = box[cy0:cy1, cx0:cx1].astype(np.float32)
        under = disc  # iris colour under it after fill
        ucx, ucy = disc.shape[1] / 2 - (cx - bx0 - .5), disc.shape[0] / 2 - (cy - by0 - .5)
        under_crop = cv2.remap(disc, (np.arange(cx0, cx1)[None].repeat(cy1 - cy0, 0) + ucx).astype(np.float32),
                               (np.arange(cy0, cy1)[:, None].repeat(cx1 - cx0, 1) + ucy).astype(np.float32), cv2.INTER_LINEAR)
        lift = np.clip((cbox - under_crop).mean(-1), 0, 255)
        ca = np.clip(lift / max(lift.max(), 1), 0, 1)
        ca = cv2.GaussianBlur(ca, (0, 0), .5)
        ccol = np.clip(np.where(ca[..., None] > .05, cbox, 255), 0, 255)
        catch_sprite = np.dstack([ccol, ca * 255]).astype(np.uint8)

        tiles[k] = dict(sclera=sclera, iris=iris, catch=catch_sprite)
        eyes[k] = dict(box=[bx0, by0, W, H], x0=float(x0), x1=float(x1),
                       upper=[round(float(v), 3) for v in U], lower=[round(float(v), 3) for v in Lo],
                       iris=[float(cx), float(cy), float(r)], catch=[float(ccx), float(ccy)],
                       catchSize=[int(cx1 - cx0), int(cy1 - cy0)], catchBox=[int(cx0 + bx0), int(cy0 + by0)])
        print(k, 'iris', round(cx, 2), round(cy, 2), round(r, 2), 'box', eyes[k]['box'], 'catch', round(ccx, 1), round(ccy, 1))

    # ---- atlas
    pieces = []
    for k in ('L', 'R'):
        for name in ('sclera', 'iris', 'catch'):
            t = tiles[k][name]
            if t.shape[2] == 3:
                t = np.dstack([t, np.full(t.shape[:2], 255, np.uint8)])
            pieces.append((k, name, t))
    AW = 512
    x = y = rowh = 0
    atlas = np.zeros((512, AW, 4), np.uint8)
    for k, name, t in pieces:
        h, w = t.shape[:2]
        if x + w + 2 > AW:
            x, y, rowh = 0, y + rowh + 2, 0
        atlas[y:y + h, x:x + w] = t
        eyes[k][name + 'Rect'] = [x, y, w, h]
        x += w + 2
        rowh = max(rowh, h)
    AH = 1 << int(np.ceil(np.log2(y + rowh + 1)))
    atlas = atlas[:AH]
    cv2.imwrite(os.path.join(OUT, 'eyes.png'), atlas)
    json.dump(dict(atlas=[AW, AH], shade=[SH_K, SH_W], n=N, eyes=eyes), open(os.path.join(OUT, 'eyes.json'), 'w'))
    print('atlas', AW, AH)


if __name__ == '__main__':
    main()
