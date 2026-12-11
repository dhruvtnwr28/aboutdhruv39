"""
Turns source/avatar.mp4 into the scroll/cursor avatar.

1. crops every frame to the character (720 x 720 at the source's 1280 x 720)
2. sharpens a 2x super-resolution pass (OpenCV FSRCNN; falls back to Lanczos)
3. packs the frames used by the site into WebP strips, desktop + mobile sizes
4. tracks every sticker across all of those frames with dense optical flow
   (DIS), starting from the front-facing reference frame, so each sticker is a
   9 x 9 mesh that follows the face as the head turns - cheeks, nose and all

Outputs assets/avatar/: strip_d_XX.webp, strip_m_XX.webp, track.bin, avatar.json

Run:  python3 tools/build_frames.py [--preview]
"""
import json, os, subprocess, sys, tempfile
import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'source')
OUT = os.path.join(ROOT, 'assets', 'avatar')
STK = os.path.join(ROOT, 'assets', 'stickers')
os.makedirs(OUT, exist_ok=True)

CROP_X = 280            # crop x0 on the 1280 x 720 source
CROP = 720              # crop size
REF = 114               # front-facing frame the stickers are placed on
FIRST, LAST, STEP = 44, 188, 2   # frames shipped to the site
PER_STRIP = 8
SIZES = {'d': 960, 'm': 540}
GRID = 8                # sticker mesh is (GRID+1)^2 points

# Sticker placement on the reference frame, in crop pixels.
#   name: (centre x, centre y, width, rotation in degrees)
STICKERS = {
    'iiitd':     (246, 250, 100, -9),
    'cosylabs':  (466, 252, 108, 8),
    'rust':      (356, 236, 50, -3),     # on the nose
    'oss':       (420, 116, 44, 10),
    'car':       (300, 116, 66, -6),
    'freelance': (262, 326, 64, 12),
    'rocket':    (478, 330, 54, -16),
    'hi':        (356, 432, 80, -5),
    'braces':    (448, 398, 46, 8),
}


def extract(video, tmp):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video, '-an', '-vsync', '0', os.path.join(tmp, 'f_%03d.png')], check=True)
    n = len([f for f in os.listdir(tmp) if f.endswith('.png')])
    return [os.path.join(tmp, f'f_{i + 1:03d}.png') for i in range(n)]


def load_crop(path):
    f = cv2.imread(path)
    return f[:, CROP_X:CROP_X + CROP]


def superres():
    model = os.path.join(ROOT, 'tools', 'models', 'FSRCNN_x2.pb')
    if hasattr(cv2, 'dnn_superres') and os.path.exists(model):
        sr = cv2.dnn_superres.DnnSuperResImpl_create(); sr.readModel(model); sr.setModel('fsrcnn', 2)
        return lambda im: sr.upsample(im)
    return lambda im: cv2.resize(im, None, fx=2, fy=2, interpolation=cv2.INTER_LANCZOS4)


def sharpen(im, amount=0.35, sigma=1.4):
    blur = cv2.GaussianBlur(im, (0, 0), sigma)
    return cv2.addWeighted(im, 1 + amount, blur, -amount, 0)


def sticker_grid(name, aspect):
    cx, cy, w, rot = STICKERS[name]
    h = w / aspect
    u = np.linspace(-0.5, 0.5, GRID + 1)
    gx, gy = np.meshgrid(u * w, u * h)
    r = np.radians(rot)
    x = cx + gx * np.cos(r) - gy * np.sin(r)
    y = cy + gx * np.sin(r) + gy * np.cos(r)
    return np.stack([x.ravel(), y.ravel()], 1).astype(np.float32)


def bilinear(flow, pts):
    mx = pts[:, 0].reshape(1, -1).astype(np.float32); my = pts[:, 1].reshape(1, -1).astype(np.float32)
    fx = cv2.remap(flow[..., 0], mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[0]
    fy = cv2.remap(flow[..., 1], mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)[0]
    return np.stack([fx, fy], 1)


def flows(grays):
    """Dense flow between neighbouring frames, computed once."""
    dis = cv2.DISOpticalFlow_create(2)   # 2 = PRESET_FINE
    fw, bw = {}, {}
    for f in range(FIRST - 2, LAST + 2):
        fw[f] = dis.calc(grays[f], grays[f + 1], None)
        bw[f + 1] = dis.calc(grays[f + 1], grays[f], None)
    return fw, bw


def track(fl, start_pts):
    """Chain the flow outwards from REF; returns {frame: pts}."""
    fw, bw = fl
    out = {REF: start_pts.copy()}
    pts = start_pts.copy()
    for f in range(REF, LAST + 2):
        pts = pts + bilinear(fw[f], pts); out[f + 1] = pts.copy()
    pts = start_pts.copy()
    for f in range(REF, FIRST - 2, -1):
        pts = pts + bilinear(bw[f], pts); out[f - 1] = pts.copy()
    return out


def person_mask(crop, bg_bgr):
    lab = cv2.cvtColor(crop, cv2.COLOR_BGR2LAB).astype(np.float32)
    ref = cv2.cvtColor(np.uint8([[bg_bgr]]), cv2.COLOR_BGR2LAB).astype(np.float32)[0, 0]
    d = np.linalg.norm(lab - ref, axis=2)
    m = (d > 14).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    # stickers fade a little before they reach the silhouette
    m = cv2.erode(m, np.ones((9, 9), np.uint8))
    return cv2.GaussianBlur(m.astype(np.float32), (0, 0), 6)


def refine(ref_pts, raw, mask):
    """Robust fit: a homography through the reliable points keeps the sticker rigid where the
    flow is noisy (jaw line, hair), a share of the raw flow keeps it bending over the face."""
    H, inl = cv2.findHomography(ref_pts, raw, cv2.RANSAC, 2.5)
    if H is None:
        return raw, np.ones(len(raw), np.float32)
    proj = cv2.perspectiveTransform(ref_pts[None], H)[0]
    inl = inl.ravel().astype(bool)
    pts = np.where(inl[:, None], 0.65 * proj + 0.35 * raw, proj)
    # visibility: on the face, and not squashed (turning away from camera)
    g = GRID + 1
    P = pts.reshape(g, g, 2); R = ref_pts.reshape(g, g, 2)
    def cell_area(Q):
        u = Q[1:, :-1] - Q[:-1, :-1]; w = Q[:-1, 1:] - Q[:-1, :-1]
        return np.abs(u[..., 0] * w[..., 1] - u[..., 1] * w[..., 0])
    ratio = cell_area(P) / np.maximum(cell_area(R), 1e-3)
    rv = np.ones((g, g), np.float32)
    rv[:-1, :-1] = np.minimum(rv[:-1, :-1], np.clip((ratio - 0.25) / 0.35, 0, 1))
    rv[1:, 1:] = np.minimum(rv[1:, 1:], np.clip((ratio - 0.25) / 0.35, 0, 1))
    on = cv2.remap(mask, pts[:, 0].reshape(1, -1).astype(np.float32), pts[:, 1].reshape(1, -1).astype(np.float32),
                   cv2.INTER_LINEAR, borderValue=0)[0]
    vis = np.clip(on, 0, 1) * rv.ravel()
    return pts.astype(np.float32), vis.astype(np.float32)


def main():
    preview = '--preview' in sys.argv
    aspects = {}
    from PIL import Image
    for n in STICKERS:
        im = Image.open(os.path.join(STK, f'{n}.png')); aspects[n] = im.size[0] / im.size[1]

    with tempfile.TemporaryDirectory() as tmp:
        paths = extract(os.path.join(SRC, 'avatar.mp4'), tmp)
        need = range(FIRST - 2, LAST + 3)
        crops = {i: load_crop(paths[i]) for i in need}
        grays = {i: cv2.cvtColor(c, cv2.COLOR_BGR2GRAY) for i, c in crops.items()}

        # --- tracking ---
        fl = flows(grays)
        c0 = crops[REF]
        bgc = np.concatenate([c0[:60, :60].reshape(-1, 3), c0[:60, -60:].reshape(-1, 3)]).mean(0)
        masks = {i: person_mask(crops[i], bgc) for i in need}
        tracks, vis = {}, {}
        for n in STICKERS:
            ref_pts = sticker_grid(n, aspects[n])
            raw = track(fl, ref_pts)
            tracks[n], vis[n] = {}, {}
            for f, p in raw.items():
                tracks[n][f], vis[n][f] = refine(ref_pts, p, masks[f]) if f != REF else (p, np.ones(len(p), np.float32))

        # --- frames ---
        frames = list(range(FIRST, LAST + 1, STEP))
        up = superres()
        strips = {k: [] for k in SIZES}
        for i in frames:
            big = sharpen(up(crops[i]))
            for k, s in SIZES.items():
                strips[k].append(cv2.resize(big, (s, s), interpolation=cv2.INTER_AREA))
        for k, s in SIZES.items():
            for j in range(0, len(frames), PER_STRIP):
                row = strips[k][j:j + PER_STRIP]
                strip = np.hstack(row + [np.zeros_like(row[0])] * (PER_STRIP - len(row)))
                cv2.imwrite(os.path.join(OUT, f'strip_{k}_{j // PER_STRIP:02d}.webp'), strip,
                            [cv2.IMWRITE_WEBP_QUALITY, 82 if k == 'd' else 78])

        # --- track.bin: uint16 normalised positions, [sticker][frame][point][xy] ---
        names = list(STICKERS)
        P = (GRID + 1) ** 2
        arr = np.zeros((len(names), len(frames), P, 2), np.float32)
        for a, n in enumerate(names):
            for b, f in enumerate(frames):
                arr[a, b] = tracks[n][f] / CROP
        q = np.clip(np.round(arr * 65535), 0, 65535).astype('<u2')
        q.tofile(os.path.join(OUT, 'track.bin'))
        v = np.zeros((len(names), len(frames), P), np.uint8)
        for a, n in enumerate(names):
            for b, f in enumerate(frames):
                v[a, b] = np.round(vis[n][f] * 255)
        v.tofile(os.path.join(OUT, 'vis.bin'))

        # background colour for the page, sampled from the corners
        c = crops[REF]
        bg = np.concatenate([c[:60, :60].reshape(-1, 3), c[:60, -60:].reshape(-1, 3)]).mean(0)
        meta = dict(frames=frames, ref=REF, perStrip=PER_STRIP, sizes=SIZES, strips=(len(frames) + PER_STRIP - 1) // PER_STRIP,
                    grid=GRID, stickers=[dict(name=n, aspect=round(aspects[n], 4)) for n in names],
                    background='#%02x%02x%02x' % (int(bg[2]), int(bg[1]), int(bg[0])))
        json.dump(meta, open(os.path.join(OUT, 'avatar.json'), 'w'), indent=1)
        print('frames', len(frames), 'strips', meta['strips'], 'bg', meta['background'])

        if preview:
            render_previews(crops, tracks, vis, aspects)


def render_previews(crops, tracks, vis, aspects):
    """Bake the stickers onto a few frames (piecewise-affine, with skin shading) to check the tracking."""
    shots = [44, 76, 114, 150, 186]
    tiles = []
    for f in shots:
        base = crops[f].astype(np.float32)
        L = cv2.cvtColor(crops[f], cv2.COLOR_BGR2GRAY).astype(np.float32)
        shade = np.clip(L / (cv2.GaussianBlur(L, (0, 0), 9) + 1), 0.7, 1.3)[..., None]
        out = base.copy()
        for n in STICKERS:
            tex = cv2.imread(os.path.join(STK, f'{n}.png'), cv2.IMREAD_UNCHANGED).astype(np.float32)
            th, tw = tex.shape[:2]
            g = GRID + 1
            src = np.stack(np.meshgrid(np.linspace(0, tw - 1, g), np.linspace(0, th - 1, g)), -1).reshape(-1, 2).astype(np.float32)
            dst = tracks[n][f]
            acc = np.zeros_like(out); accA = np.zeros(out.shape[:2], np.float32)
            for yy in range(GRID):
                for xx in range(GRID):
                    i0 = yy * g + xx
                    for tri in ((i0, i0 + 1, i0 + g), (i0 + 1, i0 + g + 1, i0 + g)):
                        M = cv2.getAffineTransform(src[list(tri)], dst[list(tri)])
                        warped = cv2.warpAffine(tex, M, (CROP, CROP), flags=cv2.INTER_LINEAR)
                        mask = np.zeros((CROP, CROP), np.float32)
                        cv2.fillConvexPoly(mask, np.round(dst[list(tri)] * 16).astype(np.int32), float(np.mean(vis[n][f][list(tri)])), cv2.LINE_AA, 4)
                        acc += warped[..., :3] * mask[..., None]; accA += warped[..., 3] * mask / 255
            accA = np.clip(accA, 0, 1)[..., None]
            col = acc / np.maximum(accA, 1e-3)
            out = out * (1 - accA) + (col * shade) * accA
        tiles.append(np.clip(out, 0, 255).astype(np.uint8)[60:560, 120:620])
    cv2.imwrite('/tmp/sticker_track_preview.png', np.hstack(tiles))


if __name__ == '__main__':
    main()
