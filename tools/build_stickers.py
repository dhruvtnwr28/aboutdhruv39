"""
Draws the die-cut stickers into assets/stickers/.

Shaped stickers (not rectangles): the cut line follows the artwork, with a white
vinyl border, a soft contact shadow and a faint paper grain. Logo stickers come
from source/*.png (transparent background).

Run:  python3 tools/build_stickers.py
"""
import math, os
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'source')
OUT = os.path.join(ROOT, 'assets', 'stickers')
FONTS = os.path.join(ROOT, 'tools', 'fonts')
os.makedirs(OUT, exist_ok=True)

FLAT = os.path.join(ROOT, 'source', 'flat')
LUCKY = os.path.join(FONTS, 'LuckiestGuy-Regular.ttf')
HAND = os.path.join(FONTS, 'Mansalva-Regular.ttf')
INK = (24, 26, 34, 255)


def die_cut(rgba: Image.Image, border=16, out_size=512, name='x'):
    """White vinyl border + shadow around the opaque shape of `rgba`."""
    a = np.array(rgba)
    alpha = (a[:, :, 3] > 30).astype(np.uint8) * 255
    # drop specks
    n, lab, st, _ = cv2.connectedComponentsWithStats((alpha > 0).astype(np.uint8))
    if n > 2:
        big = st[1:, cv2.CC_STAT_AREA].max()
        for i in range(1, n):
            if st[i, cv2.CC_STAT_AREA] < big * 0.02:
                alpha[lab == i] = 0
                a[lab == i, 3] = 0
    ys, xs = np.where(alpha > 0)
    a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    alpha = alpha[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    pad = border + 14
    k = (out_size - 2 * pad) / max(a.shape[:2])
    a = cv2.resize(a, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    alpha = cv2.resize(alpha, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_AREA)
    H, W = a.shape[0] + 2 * pad, a.shape[1] + 2 * pad
    m = np.zeros((H, W), np.uint8); m[pad:pad + a.shape[0], pad:pad + a.shape[1]] = alpha
    # smooth outer cut line (rounded, like a real die)
    cut = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (border * 2 + 1, border * 2 + 1)))
    cut = cv2.GaussianBlur(cut, (0, 0), 3); cut = np.where(cut > 110, 255, 0).astype(np.uint8)
    cut = cv2.GaussianBlur(cut, (0, 0), 0.9)
    shadow = cv2.GaussianBlur(cut.astype(np.float32), (0, 0), 5)
    shadow = np.roll(shadow, 3, axis=0) * 0.32
    out = np.zeros((H, W, 4), np.float32)
    out[..., 3] = np.maximum(shadow, cut.astype(np.float32))
    wm = cut.astype(np.float32)[..., None] / 255
    paper = np.array([248, 246, 241], np.float32)
    out[..., :3] = paper * wm
    art = np.zeros((H, W, 4), np.float32); art[pad:pad + a.shape[0], pad:pad + a.shape[1]] = a
    am = art[..., 3:4] / 255
    out[..., :3] = out[..., :3] * (1 - am) + art[..., :3] * am
    # faint paper grain + a soft sheen across the vinyl
    rng = np.random.default_rng(7)
    grain = rng.normal(0, 5.5, (H, W, 1)).astype(np.float32)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    sheen = np.clip(1 - np.abs((xx / W + yy / H) - 0.62) * 3.2, 0, 1)[..., None] * 18
    out[..., :3] = np.clip(out[..., :3] + grain * wm + sheen * wm, 0, 255)
    img = Image.fromarray(out.astype(np.uint8), 'RGBA')
    img.save(os.path.join(OUT, f'{name}.png'))
    # flat print (no shadow, no fake sheen) for sticking onto the photo; lighting is added there
    flat = np.zeros((H, W, 4), np.float32)
    flat[..., :3] = paper * wm
    flat[..., :3] = flat[..., :3] * (1 - am) + art[..., :3] * am
    flat[..., :3] = np.clip(flat[..., :3] + grain * .4 * wm, 0, 255)
    flat[..., 3] = cut
    os.makedirs(FLAT, exist_ok=True)
    Image.fromarray(flat.astype(np.uint8), 'RGBA').save(os.path.join(FLAT, f'{name}.png'))
    return img.size[0] / img.size[1]


def canvas(w=700, h=700):
    return Image.new('RGBA', (w, h), (0, 0, 0, 0))


def text_shape(txt, font, size, fill, stroke, stroke_w, extrude=0, extrude_col=None, w=900, h=700):
    im = canvas(w, h); d = ImageDraw.Draw(im)
    f = ImageFont.truetype(font, size)
    bbox = d.textbbox((0, 0), txt, font=f, stroke_width=stroke_w)
    x = (w - (bbox[2] - bbox[0])) / 2 - bbox[0]; y = (h - (bbox[3] - bbox[1])) / 2 - bbox[1]
    for i in range(extrude, 0, -1):
        d.text((x + i, y + i), txt, font=f, fill=extrude_col, stroke_width=stroke_w, stroke_fill=extrude_col)
    d.text((x, y), txt, font=f, fill=fill, stroke_width=stroke_w, stroke_fill=stroke)
    return im


def rust_r():
    im = text_shape('R', LUCKY, 560, (226, 86, 44, 255), INK, 16, extrude=14, extrude_col=(120, 38, 18, 255))
    d = ImageDraw.Draw(im)
    # a little cog-tooth crown so it reads as Rust, not just a letter
    cx, cy, r = 450, 350, 300
    return im


def oss_fork():
    im = canvas(640, 700); d = ImageDraw.Draw(im)
    navy, orange = (30, 42, 68, 255), (247, 159, 0, 255)
    pts = {'a': (190, 130), 'b': (190, 560), 'c': (450, 230)}
    d.line([pts['a'], pts['b']], fill=navy, width=58)
    # curved branch from c down into the trunk
    curve = [(450 - 0, 230 + t * 2.2) for t in range(0, 60)]
    path = []
    for i in range(41):
        t = i / 40
        x = (1 - t) ** 2 * 450 + 2 * (1 - t) * t * 450 + t * t * 190
        y = (1 - t) ** 2 * 230 + 2 * (1 - t) * t * 420 + t * t * 430
        path.append((x, y))
    d.line(path, fill=navy, width=58, joint='curve')
    for k, (x, y) in pts.items():
        d.ellipse((x - 74, y - 74, x + 74, y + 74), fill=navy)
        d.ellipse((x - 50, y - 50, x + 50, y + 50), fill=orange)
    return im


def briefcase():
    im = canvas(760, 640); d = ImageDraw.Draw(im)
    brown, dark, gold = (156, 91, 46, 255), (74, 40, 18, 255), (240, 190, 60, 255)
    d.rounded_rectangle((250, 70, 510, 190), radius=40, outline=dark, width=34)
    d.rounded_rectangle((60, 150, 700, 590), radius=60, fill=brown, outline=dark, width=22)
    d.line([(70, 300), (690, 300)], fill=dark, width=14)
    d.rounded_rectangle((345, 270, 415, 340), radius=12, fill=gold, outline=dark, width=10)
    f = ImageFont.truetype(LUCKY, 118)
    d.text((380, 460), 'HIRE ME', font=f, fill=(255, 244, 222, 255), anchor='mm', stroke_width=8, stroke_fill=dark)
    return im


def rocket():
    im = canvas(500, 900); d = ImageDraw.Draw(im)
    navy, white, red, blue = (28, 32, 48, 255), (246, 241, 232, 255), (240, 72, 72, 255), (77, 171, 247, 255)
    # flame
    d.polygon([(190, 700), (250, 880), (310, 700)], fill=(255, 146, 43, 255), outline=navy, width=10)
    d.polygon([(215, 700), (250, 800), (285, 700)], fill=(255, 212, 59, 255))
    # fins
    d.polygon([(130, 520), (60, 720), (175, 690)], fill=red, outline=navy, width=14)
    d.polygon([(370, 520), (440, 720), (325, 690)], fill=red, outline=navy, width=14)
    # body
    body = [(250, 40), (340, 170), (370, 380), (350, 600), (320, 710), (180, 710), (150, 600), (130, 380), (160, 170)]
    d.polygon(body, fill=white, outline=navy, width=16)
    d.polygon([(250, 40), (340, 170), (160, 170)], fill=red, outline=navy, width=14)
    d.ellipse((185, 290, 315, 420), fill=blue, outline=navy, width=16)
    d.ellipse((215, 315, 255, 355), fill=(220, 240, 255, 255))
    return im.rotate(-32, expand=True, resample=Image.BICUBIC)


def bubble():
    im = canvas(820, 640); d = ImageDraw.Draw(im)
    yellow, ink = (255, 212, 59, 255), INK
    d.polygon([(170, 430), (110, 600), (320, 460)], fill=ink)
    d.rounded_rectangle((40, 40, 780, 480), radius=170, fill=ink)
    d.polygon([(190, 420), (140, 560), (310, 440)], fill=yellow)
    d.rounded_rectangle((60, 60, 760, 460), radius=150, fill=yellow)
    f = ImageFont.truetype(HAND, 260)
    d.text((410, 245), 'say hi!', font=f, fill=ink, anchor='mm')
    return im


def braces():
    return text_shape('{ }', LUCKY, 420, (55, 178, 77, 255), INK, 14, extrude=10, extrude_col=(18, 80, 34, 255), w=1100)


def logo(name):
    im = Image.open(os.path.join(SRC, f'{name}.png')).convert('RGBA')
    return im


def main():
    aspects = {}
    for name, fn, border in [
        ('rust', rust_r, 18), ('oss', oss_fork, 20), ('freelance', briefcase, 18),
        ('rocket', rocket, 18), ('hi', bubble, 16), ('braces', braces, 16),
        ('iiitd', lambda: logo('iiitd'), 16), ('cosylabs', lambda: logo('cosylabs'), 16), ('car', lambda: logo('car'), 14),
    ]:
        aspects[name] = round(die_cut(fn(), border=border, name=name), 4)
    print(aspects)


if __name__ == '__main__':
    main()
