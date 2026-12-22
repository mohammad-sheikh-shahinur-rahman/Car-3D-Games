# -*- coding: utf-8 -*-
"""Restyle the game images to a neon-night look (purple + cyan glow).
Keeps size, alpha and layout of every image. Originals are backed up first."""
import os, shutil, sys
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'app', 'src', 'main', 'assets', 'images')
BAK = os.path.join(ROOT, '.freebuff', 'images_orig_backup')
os.makedirs(BAK, exist_ok=True)
for f in os.listdir(SRC):
    b = os.path.join(BAK, f)
    if not os.path.exists(b):
        shutil.copy2(os.path.join(SRC, f), b)


def load(name):
    im = Image.open(os.path.join(BAK, name))
    has_alpha = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
    im = im.convert('RGBA')
    arr = np.asarray(im).astype(np.float32) / 255.0
    return arr[..., :3].copy(), arr[..., 3].copy(), has_alpha


def save(name, rgb, alpha=None, has_alpha=True, jpg_q=92):
    rgb8 = (np.clip(rgb, 0, 1) * 255.0 + 0.5).astype(np.uint8)
    out = os.path.join(SRC, name)
    if name.lower().endswith('.jpg') and not has_alpha:
        Image.fromarray(rgb8, 'RGB').save(out, quality=jpg_q, optimize=True)
    else:
        if alpha is None:
            alpha = np.ones(rgb.shape[:2], np.float32)
        a8 = (np.clip(alpha, 0, 1) * 255.0 + 0.5).astype(np.uint8)
        rgba = np.dstack([rgb8, a8])
        Image.fromarray(rgba, 'RGBA').save(out, optimize=True)


def rgb_to_hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(-1); mn = rgb.min(-1); d = mx - mn
    h = np.zeros_like(mx)
    m = d > 1e-8
    rmask = m & (mx == r); gmask = m & (mx == g) & ~rmask; bmask = m & ~rmask & ~gmask
    h[rmask] = ((g - b)[rmask] / d[rmask]) % 6
    h[gmask] = ((b - r)[gmask] / d[gmask]) + 2
    h[bmask] = ((r - g)[bmask] / d[bmask]) + 4
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0.0)
    return (h * 60.0) % 360.0, s, mx


def hsv_to_rgb(h, s, v):
    hh = (h % 360.0) / 60.0
    c = v * s
    x = c * (1 - np.abs(hh % 2 - 1))
    m0 = v - c
    i = np.floor(hh).astype(np.int32) % 6
    z = np.zeros_like(h)
    out = np.zeros(h.shape + (3,), np.float32)
    cols = [(c, x, z), (x, c, z), (z, c, x), (z, x, c), (x, z, c), (c, z, x)]
    for k in range(6):
        cond = (i == k)
        for ch in range(3):
            out[..., ch] = np.where(cond, cols[k][ch], out[..., ch])
    return out + m0[..., None]


# ---- hue maps -------------------------------------------------------------
WORLD_HUE = ([0, 10, 25, 50, 75, 95, 130, 160, 175, 200, 240, 260, 290, 330, 350],
             [338, 332, 325, 318, 300, 195, 186, 190, 230, 262, 276, 288, 300, 330, 342])
ROAD_HUE = ([0, 15, 35, 45, 55, 68, 82, 100, 160, 175, 200, 240, 285, 330, 360],
            [335, 325, 315, 250, 190, 190, 192, 186, 190, 230, 265, 278, 295, 328, 335])
UI_HUE = ([0, 60, 85, 100, 130, 165, 175, 185, 215, 235, 265, 300, 360],
          [0, 60, 95, 187, 188, 190, 192, 190, 195, 272, 290, 300, 360])
LOGO_HUE = ([0, 60, 85, 100, 140, 170, 185, 300, 360],
            [0, 60, 95, 188, 188, 190, 200, 300, 360])

# ---- gradient maps --------------------------------------------------------
NIGHT_GM = [(0.0, (0.015, 0.008, 0.055)), (0.18, (0.075, 0.030, 0.190)),
            (0.40, (0.240, 0.070, 0.420)), (0.60, (0.520, 0.130, 0.660)),
            (0.78, (0.930, 0.280, 0.720)), (0.92, (0.420, 0.880, 1.000)),
            (1.0, (0.930, 0.990, 1.000))]
LOGO_GM = [(0.0, (0.160, 0.020, 0.420)), (0.30, (0.380, 0.080, 0.850)),
           (0.55, (0.350, 0.300, 1.000)), (0.75, (0.000, 0.800, 1.000)),
           (0.92, (0.350, 0.950, 1.000)), (1.0, (0.920, 1.000, 1.000))]
FLARE_GM = [(0.0, (0.0, 0.0, 0.01)), (0.25, (0.05, 0.02, 0.12)),
            (0.50, (0.25, 0.06, 0.45)), (0.75, (0.85, 0.22, 0.75)),
            (0.90, (0.35, 0.85, 1.0)), (1.0, (0.95, 1.0, 1.0))]


def make_lut(stops, n=1024):
    xs = np.array([s[0] for s in stops], np.float32)
    cols = np.array([s[1] for s in stops], np.float32)
    t = np.linspace(0, 1, n, dtype=np.float32)
    lut = np.stack([np.interp(t, xs, cols[:, c]) for c in range(3)], -1)
    return lut


def gmap_image(lum, stops):
    lut = make_lut(stops)
    idx = np.clip((lum * (len(lut) - 1)).astype(np.int32), 0, len(lut) - 1)
    return lut[idx]


def blur_rgb(rgb, radius):
    img = Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB')
    return np.asarray(img.filter(ImageFilter.GaussianBlur(radius))).astype(np.float32) / 255.0


def ramp(x, lo, hi):
    return np.clip((x - lo) / (hi - lo), 0, 1)


def neon_grade(rgb, hue_map=None, sat_boost=1.35, gm=0.55, exposure=1.0, gamma=1.10,
               bloom=0.4, bloom_thresh=0.55, hue_strength=0.95, hue_sat_lo=0.12,
               hue_sat_hi=0.32, gmap=None, bloom_tint=None, preserve_white=False,
               sat_add=0.0, white_value=1.0):
    gmap = gmap or NIGHT_GM
    h, s, v = rgb_to_hsv(rgb)
    if hue_map is not None:
        xs, ys = hue_map
        tgt = np.interp(h, xs, ys)
        diff = ((tgt - h + 180.0) % 360.0) - 180.0
        w = ramp(s, hue_sat_lo, hue_sat_hi) * hue_strength
        h = (h + w * diff) % 360.0
        s = np.clip(s * sat_boost + sat_add * w, 0, 1)
    v = np.clip(v * white_value, 0, 1)
    rgb2 = hsv_to_rgb(h, s, v)
    rgb2 = np.clip(rgb2, 0, 1) ** gamma * exposure
    rgb2 = np.clip(rgb2, 0, 1)
    L = rgb2[..., 0] * 0.299 + rgb2[..., 1] * 0.587 + rgb2[..., 2] * 0.114
    out = rgb2 * (1 - gm) + gmap_image(L, gmap) * gm
    # indigo lift in the deepest shadows
    out = out + ((1 - L) ** 3)[..., None] * np.array([0.035, 0.010, 0.090], np.float32)
    if bloom > 0:
        hl = np.clip((L - bloom_thresh) / max(1e-3, 1 - bloom_thresh), 0, 1) ** 1.8
        src = out * hl[..., None]
        if bloom_tint is not None:
            src = src * np.array(bloom_tint, np.float32)
        rad = max(1.5, min(rgb.shape[0], rgb.shape[1]) * 0.015)
        glow = blur_rgb(src, rad) * (2.2 * bloom)
        glow = np.clip(glow, 0, 1)
        out = 1 - (1 - np.clip(out, 0, 1)) * (1 - glow)
    if preserve_white:
        mn = rgb.min(-1)
        white = (mn > 0.90) & (s < 0.10)
        out[white] = np.array([0.945, 0.925, 1.0], np.float32)
    return np.clip(out, 0, 1)


def neon_logo(rgb):
    h, s, v = rgb_to_hsv(rgb)
    xs, ys = LOGO_HUE
    tgt = np.interp(h, xs, ys)
    diff = ((tgt - h + 180.0) % 360.0) - 180.0
    w = ramp(s, 0.08, 0.28) * 0.97
    h = (h + w * diff) % 360.0
    s = np.clip(s * 1.20 + 0.12 * w, 0, 1)
    v = np.clip(v * 1.10, 0, 1)
    rgb2 = hsv_to_rgb(h, s, v)
    L = rgb2[..., 0] * 0.299 + rgb2[..., 1] * 0.587 + rgb2[..., 2] * 0.114
    out = rgb2 * 0.28 + gmap_image(np.clip(L * 1.08, 0, 1), LOGO_GM) * 0.72
    hl = np.clip((L - 0.30) / 0.70, 0, 1) ** 1.5
    src = out * hl[..., None]
    glow = blur_rgb(src, max(1.5, rgb.shape[1] * 0.012)) * 1.6
    glow = np.clip(glow, 0, 1) * np.array([0.75, 0.95, 1.0], np.float32)
    out = 1 - (1 - np.clip(out, 0, 1)) * (1 - glow)
    return np.clip(out, 0, 1)


# ---- per-file restyle -----------------------------------------------------
def restyle_all():
    # 1) in-world / photo assets
    world_cfg = {
        'Cars.png':        dict(gm=0.46, exposure=1.00, gamma=1.05, bloom=0.50, bloom_thresh=0.55, sat_boost=1.45),
        'SceneryA.png':    dict(gm=0.45, exposure=1.00, gamma=1.02, bloom=0.45, bloom_thresh=0.55, sat_boost=1.40),
        'SceneryB.png':    dict(gm=0.45, exposure=1.00, gamma=1.02, bloom=0.45, bloom_thresh=0.55, sat_boost=1.40),
        'SceneryC.png':    dict(gm=0.45, exposure=1.00, gamma=1.02, bloom=0.45, bloom_thresh=0.55, sat_boost=1.40),
        'SceneryD.png':    dict(gm=0.45, exposure=1.00, gamma=1.02, bloom=0.45, bloom_thresh=0.55, sat_boost=1.40),
        'HorizonA.jpg':    dict(gm=0.66, exposure=0.92, gamma=1.15, bloom=0.35, bloom_thresh=0.50, sat_boost=1.35),
        'HorizonB.jpg':    dict(gm=0.66, exposure=0.92, gamma=1.15, bloom=0.35, bloom_thresh=0.50, sat_boost=1.35),
        'HorizonC.jpg':    dict(gm=0.66, exposure=0.92, gamma=1.15, bloom=0.35, bloom_thresh=0.50, sat_boost=1.35),
        'HorizonD.jpg':    dict(gm=0.66, exposure=0.92, gamma=1.15, bloom=0.35, bloom_thresh=0.50, sat_boost=1.35),
        'SceneBgA.png':    dict(gm=0.55, exposure=0.94, gamma=1.12, bloom=0.55, bloom_thresh=0.50, sat_boost=1.40),
        'SceneBgB.png':    dict(gm=0.62, exposure=0.94, gamma=1.15, bloom=0.35, bloom_thresh=0.55, sat_boost=1.35),
        'SceneBgC.jpg':    dict(gm=0.55, exposure=0.94, gamma=1.12, bloom=0.55, bloom_thresh=0.50, sat_boost=1.40),
        'SceneFgHorizontal.png': dict(gm=0.55, exposure=0.94, gamma=1.12, bloom=0.40, bloom_thresh=0.55, preserve_white=True),
        'SceneFgVertical.png':   dict(gm=0.55, exposure=0.94, gamma=1.12, bloom=0.40, bloom_thresh=0.55, preserve_white=True),
        '__PreloaderBg.png': dict(gm=0.60, exposure=0.94, gamma=1.12, bloom=0.50, bloom_thresh=0.50, sat_boost=1.40),
        'InstructionsA.png': dict(gm=0.55, exposure=0.94, gamma=1.10, bloom=0.35, bloom_thresh=0.55, sat_boost=1.35),
        'InstructionsB.png': dict(gm=0.55, exposure=0.94, gamma=1.10, bloom=0.35, bloom_thresh=0.55, sat_boost=1.35),
        'LocationPreview.png': dict(gm=0.62, exposure=0.92, gamma=1.14, bloom=0.30, bloom_thresh=0.55, sat_boost=1.35),
    }
    for name, cfg in world_cfg.items():
        rgb, a, has_a = load(name)
        out = neon_grade(rgb, hue_map=WORLD_HUE, **cfg)
        save(name, out, a if has_a else None, has_a)
        print('done', name)

    # 2) track textures
    for name in ('RoadsA.png', 'RoadsB.png', 'RoadsC.png', 'RoadsD.png'):
        rgb, a, has_a = load(name)
        out = neon_grade(rgb, hue_map=ROAD_HUE, gm=0.62, exposure=0.90, gamma=1.16,
                         bloom=0.25, bloom_thresh=0.58, sat_boost=1.55)
        save(name, out, a, has_a)
        print('done', name)

    # 3) HUD + buttons
    rgb, a, has_a = load('HudProgress.png')
    out = neon_grade(rgb, hue_map=UI_HUE, gm=0.34, exposure=1.0, gamma=1.0,
                     bloom=0.30, bloom_thresh=0.60, sat_boost=1.40)
    save('HudProgress.png', out, a, has_a)
    print('done HudProgress.png')

    rgb, a, has_a = load('Buttons.png')
    out = neon_grade(rgb, hue_map=UI_HUE, gm=0.44, exposure=1.10, gamma=0.95,
                     bloom=0.75, bloom_thresh=0.45, sat_boost=1.75, sat_add=0.20, hue_sat_lo=0.08, hue_sat_hi=0.24, hue_strength=1.0)
    save('Buttons.png', out, a, has_a)
    print('done Buttons.png')

    # 4) neon logos
    for name in ('Logo.png', '__PreloaderFg.png'):
        rgb, a, has_a = load(name)
        out = neon_logo(rgb)
        save(name, out, a, has_a)
        print('done', name)

    # 5) lens flares
    rgb, a, has_a = load('LensFlares.jpg')
    out = neon_grade(rgb, hue_map=UI_HUE, gm=0.90, gmap=FLARE_GM, exposure=1.05, gamma=0.95,
                     bloom=0.35, bloom_thresh=0.55, sat_boost=1.3, hue_strength=0.8)
    save('LensFlares.jpg', out, None, False)
    print('done LensFlares.jpg')

    # 6) tint-only overlays / tiny bits
    def tint(name, mul, keep_alpha=True):
        rgb, a, has_a = load(name)
        save(name, np.clip(rgb * np.array(mul, np.float32), 0, 1), a, has_a)
        print('tinted', name)

    tint('Hud.png', (0.72, 0.62, 1.00))
    tint('Streaks.png', (0.70, 0.92, 1.00))
    tint('LogoShine.png', (0.78, 0.95, 1.00))
    tint('Title.png', (0.20, 0.88, 1.00))

    rgb, a, has_a = load('Vignette.png')
    out = np.zeros_like(rgb) + np.array([0.045, 0.020, 0.140], np.float32) * np.clip(rgb.max(-1, keepdims=True) * 0 + 1, 0, 1)
    save('Vignette.png', out, a, has_a)
    print('tinted Vignette.png')


if __name__ == '__main__':
    restyle_all()
    print('ALL DONE')
