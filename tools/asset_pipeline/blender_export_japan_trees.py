"""Standalone Blender 5.3 exporter for 4 Okami / Ukiyo-e / Kyoto Zen-garden Japanese trees.

Overwrites:
  1. game/public/assets/models/tree_sakura.glb  (Weeping/Gnarled Japanese Cherry Blossom)
  2. game/public/assets/models/tree_maple.glb   (Layered Kyoto Autumn Momiji Maple)
  3. game/public/assets/models/tree_pine.glb    (Niwaki Kuromatsu Cloud-Pruned Black Pine)
  4. game/public/assets/models/tree_bamboo.glb  (Arashiyama Segmented Bamboo Grove)

Run via:
  "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --python-exit-code 1 --python "c:\\Users\\tagir\\OneDrive\\Desktop\\AOE-like strategy game\\tools\\asset_pipeline\\blender_export_japan_trees.py"
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import random
import struct

import bmesh
import bpy
from mathutils import Euler, Vector
import numpy as np


REPO_ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = REPO_ROOT / "game" / "public" / "assets" / "models"


# ---------------------------------------------------------------------------
# Color & Noise Helpers (NumPy vectorized for fast 1024x1024 / 512x512 painting)
# ---------------------------------------------------------------------------

def _hex_rgba(hex_str: str, alpha: float = 1.0) -> np.ndarray:
    s = hex_str.lstrip("#")
    r = int(s[0:2], 16) / 255.0
    g = int(s[2:4], 16) / 255.0
    b = int(s[4:6], 16) / 255.0
    return np.array([r, g, b, alpha], dtype=np.float32)


def _fbm_2d(h: int, w: int, octaves: list[tuple[int, float]], seed: int = 42, tile_x: bool = True, tile_y: bool = False) -> np.ndarray:
    """Fast vectorized tileable 2D value-noise FBM in [0, 1]."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    weight_sum = 0.0
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / float(w)
    v = yy / float(h)

    for freq, amp in octaves:
        grid = rng.random((freq, freq), dtype=np.float32)
        gx = u * freq
        gy = v * freq
        x0 = np.floor(gx).astype(np.int32)
        y0 = np.floor(gy).astype(np.int32)
        fx = gx - x0
        fy = gy - y0
        sx = fx * fx * (3.0 - 2.0 * fx)
        sy = fy * fy * (3.0 - 2.0 * fy)

        if tile_x:
            x0m = x0 % freq
            x1m = (x0 + 1) % freq
        else:
            x0m = np.clip(x0, 0, freq - 1)
            x1m = np.clip(x0 + 1, 0, freq - 1)
        if tile_y:
            y0m = y0 % freq
            y1m = (y0 + 1) % freq
        else:
            y0m = np.clip(y0, 0, freq - 1)
            y1m = np.clip(y0 + 1, 0, freq - 1)

        n00 = grid[y0m, x0m]
        n10 = grid[y0m, x1m]
        n01 = grid[y1m, x0m]
        n11 = grid[y1m, x1m]
        nx0 = n00 * (1.0 - sx) + n10 * sx
        nx1 = n01 * (1.0 - sx) + n11 * sx
        acc += (nx0 * (1.0 - sy) + nx1 * sy) * amp
        weight_sum += amp

    return np.clip(acc / max(weight_sum, 1e-6), 0.0, 1.0)


def _blend_over(canvas: np.ndarray, patch_rgba: np.ndarray, y0: int, x0: int, wrap: bool = True):
    """Alpha-composite a small RGBA patch onto canvas (wrapping optionally)."""
    H, W, _ = canvas.shape
    ph, pw, _ = patch_rgba.shape
    if wrap:
        ys = (np.arange(ph) + y0) % H
        xs = (np.arange(pw) + x0) % W
        sub = canvas[np.ix_(ys, xs)]
        a = patch_rgba[..., 3:4]
        out_a = a + sub[..., 3:4] * (1.0 - a)
        out_rgb = patch_rgba[..., :3] * a + sub[..., :3] * (1.0 - a)
        canvas[np.ix_(ys, xs, np.arange(3))] = out_rgb
        canvas[np.ix_(ys, xs, [3])] = np.clip(out_a, 0.0, 1.0)
    else:
        ys_full = np.arange(ph) + y0
        xs_full = np.arange(pw) + x0
        vy = (ys_full >= 0) & (ys_full < H)
        vx = (xs_full >= 0) & (xs_full < W)
        if not np.any(vy) or not np.any(vx):
            return
        ys = ys_full[vy]
        xs = xs_full[vx]
        p_sub = patch_rgba[np.ix_(vy, vx)]
        sub = canvas[np.ix_(ys, xs)]
        a = p_sub[..., 3:4]
        out_a = a + sub[..., 3:4] * (1.0 - a)
        out_rgb = p_sub[..., :3] * a + sub[..., :3] * (1.0 - a)
        canvas[np.ix_(ys, xs, np.arange(3))] = out_rgb
        canvas[np.ix_(ys, xs, [3])] = np.clip(out_a, 0.0, 1.0)


def _make_blender_image(name: str, rgba_srgb: np.ndarray) -> bpy.types.Image:
    """Create and pack a Blender sRGB image from an (H, W, 4) float32 top-down array."""
    h, w, _ = rgba_srgb.shape
    flipped = np.flipud(rgba_srgb)
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = "sRGB"
    img.pixels.foreach_set(np.clip(flipped, 0.0, 1.0).ravel())
    img.pack()
    return img


# ---------------------------------------------------------------------------
# Procedural Painterly Textures (1024x1024 Canopy/Leaves, 512x512 Bark/Culms)
# ---------------------------------------------------------------------------

def paint_sakura_bark(size: int = 512) -> bpy.types.Image:
    n_grain = _fbm_2d(size, size, [(6, 0.45), (18, 0.35), (48, 0.20)], seed=101, tile_x=True, tile_y=False)
    yy, _ = np.mgrid[0:size, 0:size].astype(np.float32)
    v_bottom = 1.0 - (yy / size)  # 0 at base, 1 at crown
    streak = _fbm_2d(size, size, [(14, 0.6), (40, 0.4)], seed=102, tile_x=True, tile_y=False)

    c_dark = _hex_rgba("#27191d")
    c_mid = _hex_rgba("#3e2b2f")
    c_warm = _hex_rgba("#614348")
    c_lenticel = _hex_rgba("#a88287")
    c_ink = _hex_rgba("#160d10")
    c_moss = _hex_rgba("#4e6d39")

    t = np.clip(n_grain * 0.62 + streak * 0.38, 0.0, 1.0)[..., None]
    col = c_dark * (1.0 - t) + c_mid * t
    hi = np.clip((t - 0.54) * 2.5, 0.0, 1.0)
    col = col * (1.0 - hi) + c_warm * hi

    # Horizontal pale cherry-bark lenticel dashes
    rng = random.Random(103)
    for _ in range(125):
        cy = rng.randint(18, size - 22)
        cx = rng.randint(0, size - 1)
        lw = rng.randint(28, 72)
        lh = rng.randint(3, 5)
        py, px = np.mgrid[0:lh * 2 + 2, 0:lw].astype(np.float32)
        dy = (py - (lh + 0.5)) / max(lh * 0.55, 1.0)
        dx = (px - lw * 0.5) / (lw * 0.5)
        mask = np.clip(1.0 - (dx * dx + dy * dy), 0.0, 1.0)
        ink_mask = np.clip(1.0 - (dx * dx + ((dy - 0.75) * 1.4) ** 2), 0.0, 1.0) * 0.74
        patch = np.zeros((py.shape[0], lw, 4), dtype=np.float32)
        patch[..., :3] = c_lenticel[:3]
        patch[..., 3] = mask * 0.85
        ink_patch = np.zeros_like(patch)
        ink_patch[..., :3] = c_ink[:3]
        ink_patch[..., 3] = ink_mask
        _blend_over(col, ink_patch, cy - lh, cx - lw // 2, wrap=True)
        _blend_over(col, patch, cy - lh, cx - lw // 2, wrap=True)

    # Mossy collar strictly at bottom root zone (V < 0.14)
    moss_mask = np.clip((0.14 - v_bottom + (n_grain - 0.5) * 0.06) / 0.08, 0.0, 1.0)[..., None] * 0.85
    col = col * (1.0 - moss_mask) + c_moss * moss_mask
    col[..., 3] = 1.0
    return _make_blender_image("Sakura_Bark_Tex", col)


def paint_maple_bark(size: int = 512) -> bpy.types.Image:
    n1 = _fbm_2d(size, size, [(8, 0.4), (24, 0.35), (64, 0.25)], seed=201, tile_x=True, tile_y=False)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    rib = 0.5 + 0.5 * np.sin((xx / size) * 2.0 * math.pi * 22.0 + n1 * 4.5)
    c_dark = _hex_rgba("#2b221f")
    c_mid = _hex_rgba("#4a3e38")
    c_lichen = _hex_rgba("#7c7166")
    c_moss = _hex_rgba("#506c3b")

    t = np.clip(n1 * 0.65 + rib * 0.35, 0.0, 1.0)[..., None]
    col = c_dark * (1.0 - t) + c_mid * t
    lic = np.clip((n1 - 0.60) * 3.0, 0.0, 1.0)[..., None] * 0.55
    col = col * (1.0 - lic) + c_lichen * lic

    v_bottom = 1.0 - (yy / size)
    moss_mask = np.clip((0.13 - v_bottom + (n1 - 0.5) * 0.06) / 0.08, 0.0, 1.0)[..., None] * 0.80
    col = col * (1.0 - moss_mask) + c_moss * moss_mask
    col[..., 3] = 1.0
    return _make_blender_image("Maple_Bark_Tex", col)


def paint_pine_bark(size: int = 512) -> bpy.types.Image:
    n1 = _fbm_2d(size, size, [(6, 0.5), (16, 0.3), (40, 0.2)], seed=301, tile_x=True, tile_y=False)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)

    rng = np.random.default_rng(302)
    pts_x = rng.random(46, dtype=np.float32) * size
    pts_y = rng.random(46, dtype=np.float32) * size
    pts_tone = rng.uniform(0.35, 1.0, 46).astype(np.float32)

    u = xx[..., None]
    v = yy[..., None]
    dx = np.abs(u - pts_x[None, None, :])
    dx = np.minimum(dx, size - dx) * 1.45
    dy = np.abs(v - pts_y[None, None, :])
    dy = np.minimum(dy, size - dy) * 0.68
    dist = np.sqrt(dx * dx + dy * dy) + (n1[..., None] - 0.5) * 14.0

    order = np.argpartition(dist, 2, axis=2)
    d1 = np.take_along_axis(dist, order[..., :1], axis=2)[..., 0]
    d2 = np.take_along_axis(dist, order[..., 1:2], axis=2)[..., 0]
    edge = np.clip((d2 - d1) / 8.0, 0.0, 1.0)
    plate_tone = pts_tone[order[..., 0]]

    c_fissure = _hex_rgba("#18100c")
    c_mid = _hex_rgba("#3c2c23")
    c_sienna = _hex_rgba("#6a4632")
    c_moss = _hex_rgba("#486536")

    plate_col = c_mid * (1.0 - plate_tone[..., None]) + c_sienna * plate_tone[..., None]
    plate_col = np.clip(plate_col * (0.88 + 0.24 * n1)[..., None], 0.0, 1.0)
    fissure_t = np.clip(edge, 0.0, 1.0)[..., None]
    col = c_fissure * (1.0 - fissure_t) + plate_col * fissure_t

    v_bottom = 1.0 - (yy / size)
    moss_mask = np.clip((0.13 - v_bottom + (n1 - 0.5) * 0.06) / 0.08, 0.0, 1.0)[..., None] * 0.78
    col = col * (1.0 - moss_mask) + c_moss * moss_mask
    col[..., 3] = 1.0
    return _make_blender_image("Pine_Bark_Tex", col)


def paint_bamboo_culm(size: int = 512) -> bpy.types.Image:
    """Single internode tile (V=0.04..0.96) + mossy ground patch in bottom-right corner? No, separate clean internode + V<0.02?"""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    u = xx / size
    v = 1.0 - (yy / size)

    n1 = _fbm_2d(size, size, [(8, 0.5), (24, 0.3), (64, 0.2)], seed=401, tile_x=True, tile_y=True)
    fibers = 0.5 + 0.5 * np.sin(u * 2.0 * math.pi * 42.0 + n1 * 1.5)

    c_jade_hi = _hex_rgba("#7ad462")
    c_jade_mid = _hex_rgba("#4a9f45")
    c_jade_deep = _hex_rgba("#317633")
    c_bloom = _hex_rgba("#bde3b6")
    c_cream = _hex_rgba("#ece7b5")
    c_ink = _hex_rgba("#183016")

    vt = np.clip(v, 0.0, 1.0)[..., None]
    col = c_jade_mid * (1.0 - vt * 0.45) + c_jade_hi * (vt * 0.45)
    fib_dark = (1.0 - fibers)[..., None] * 0.14
    col = col * (1.0 - fib_dark) + c_jade_deep * fib_dark

    bloom_mask = np.exp(-((v - 0.87) / 0.045) ** 2)[..., None] * 0.55
    col = col * (1.0 - bloom_mask) + c_bloom * bloom_mask

    ring_top = np.exp(-((v - 0.96) / 0.020) ** 2)
    ring_bot = np.exp(-((v - 0.022) / 0.018) ** 2)
    ring_mask = np.clip(ring_top + ring_bot, 0.0, 1.0)[..., None]
    col = col * (1.0 - ring_mask) + c_cream * ring_mask

    ink_top = np.exp(-((v - 0.988) / 0.009) ** 2)
    ink_mid = np.exp(-((v - 0.932) / 0.008) ** 2) * 0.65
    ink_bot = np.exp(-((v - 0.046) / 0.008) ** 2) * 0.70
    ink_mask = np.clip(ink_top + ink_mid + ink_bot, 0.0, 1.0)[..., None] * 0.88
    col = col * (1.0 - ink_mask) + c_ink * ink_mask
    col[..., 3] = 1.0
    return _make_blender_image("Bamboo_Culm_Tex", col)


def _stamp_sakura_blossom(radius: float, col_petal: np.ndarray, col_tip: np.ndarray, col_ink: np.ndarray, col_stamen: np.ndarray, rot: float) -> np.ndarray:
    sz = int(math.ceil(radius * 2.5)) | 1
    half = sz // 2
    py, px = np.mgrid[-half:half + 1, -half:half + 1].astype(np.float32)
    r = np.sqrt(px * px + py * py) / radius
    ang = np.arctan2(py, px) + rot

    p_ang = ((ang * 5.0 / (2.0 * math.pi)) % 1.0) * 2.0 - 1.0
    notch = 0.22 * np.exp(-(p_ang / 0.22) ** 2)
    petal_env = np.cos(p_ang * math.pi * 0.48)
    max_r = np.clip(0.30 + 0.76 * np.power(np.maximum(petal_env, 0.0), 0.55) - notch, 0.15, 1.05)

    aa = 1.8 / radius
    fill = np.clip((max_r - r) / aa + 0.5, 0.0, 1.0)
    outline = np.clip((max_r + aa * 1.5 - r) / aa + 0.5, 0.0, 1.0)

    patch = np.zeros((sz, sz, 4), dtype=np.float32)
    rt = np.clip(r / np.maximum(max_r, 0.1), 0.0, 1.0)[..., None]
    petal_rgb = col_petal[:3] * (1.0 - rt * 0.72) + col_tip[:3] * (rt * 0.72)

    crease = np.exp(-(p_ang / 0.10) ** 2) * np.clip(1.0 - r * 1.4, 0.0, 1.0) * 0.30
    petal_rgb = petal_rgb * (1.0 - crease[..., None]) + col_ink[:3] * crease[..., None]

    ink_ring = np.clip(outline - fill * 0.84, 0.0, 1.0)[..., None]
    rgb = petal_rgb * (1.0 - ink_ring) + col_ink[:3] * ink_ring

    center_rose = np.exp(-(r / 0.22) ** 2)[..., None] * 0.58
    rgb = rgb * (1.0 - center_rose) + col_ink[:3] * 0.65 * center_rose
    stamen_ring = np.exp(-((r - 0.17) / 0.068) ** 2) * (0.5 + 0.5 * np.cos(ang * 10.0))
    stamen_dot = np.clip(stamen_ring * 1.5, 0.0, 1.0)[..., None]
    rgb = rgb * (1.0 - stamen_dot) + col_stamen[:3] * stamen_dot

    patch[..., :3] = rgb
    patch[..., 3] = outline
    return patch


def paint_sakura_canopy(size: int = 1024) -> tuple[bpy.types.Image, bpy.types.Image]:
    n1 = _fbm_2d(size, size, [(5, 0.45), (14, 0.35), (36, 0.20)], seed=501, tile_x=True, tile_y=True)
    yy, _ = np.mgrid[0:size, 0:size].astype(np.float32)
    v_bottom = 1.0 - (yy / size)

    # Richer Japanese ukiyo-e sakura depth: plum-rose shadows -> luscious sakura pink -> luminous sunlit ivory tips
    c_shadow = _hex_rgba("#b8396e")
    c_mid = _hex_rgba("#ff97c2")
    c_ivory = _hex_rgba("#fff7fa")
    c_ink = _hex_rgba("#6b1b40")
    c_gold = _hex_rgba("#ffdc5c")

    grad = np.clip(v_bottom * 0.62 + n1 * 0.48 - 0.08, 0.0, 1.0)[..., None]
    canvas = (
        c_shadow * np.clip(1.0 - grad * 1.45, 0.0, 1.0)
        + c_mid * (1.0 - np.abs(grad - 0.5) * 1.4).clip(0.0, 1.0)
        + c_ivory * np.clip((grad - 0.44) * 1.85, 0.0, 1.0)
    )
    canvas = np.clip(canvas, 0.0, 1.0)
    canvas[..., 3] = 1.0

    rng = random.Random(502)
    # Stamp 220 layered 5-petal notched cherry blossoms across multiple scales for organic floral richness
    for _ in range(220):
        cx = rng.randint(0, size - 1)
        cy = rng.randint(0, size - 1)
        rad = rng.uniform(28.0, 62.0)
        rot = rng.uniform(0.0, math.tau)
        tone = rng.random()
        if tone < 0.28:
            cp, ct = _hex_rgba("#d44b82"), _hex_rgba("#ffbad7")
        elif tone < 0.72:
            cp, ct = _hex_rgba("#ff8fbe"), _hex_rgba("#fff0f6")
        else:
            cp, ct = _hex_rgba("#ffc4dc"), _hex_rgba("#ffffff")
        patch = _stamp_sakura_blossom(rad, cp, ct, c_ink, c_gold, rot)
        _blend_over(canvas, patch, cy - patch.shape[0] // 2, cx - patch.shape[1] // 2, wrap=True)

    canvas[..., 3] = 1.0
    img_opaque = _make_blender_image("Sakura_Canopy_Tex", canvas)

    # 1024x1024 dual-band alpha-mask atlas:
    #   Top half (y = 0..512 -> UV V = 0.50..1.00): 4 airy feathery blossom-sprig clusters for outer canopy edges
    #   Bottom half (y = 512..1024 -> UV V = 0.00..0.50): 4 flowing weeping shidare-zakura blossom garlands
    msz = 1024
    half = msz // 2
    mask_canvas = np.zeros((msz, msz, 4), dtype=np.float32)
    c_twig = _hex_rgba("#3d1f29")

    # Band A (Top half in image = V in 0.50..1.00): 4 feathery cherry-blossom sprig silhouette clusters
    for s_idx in range(4):
        tile_x0 = s_idx * (msz // 4)
        xc = tile_x0 + (msz // 8)
        yc = half // 2
        # Delicate forked dark cherry twigs radiating outward inside the cluster
        for t_ang, t_len in ((-0.75, 92), (0.0, 108), (0.72, 90), (-0.35, 76), (0.38, 78)):
            for step in range(t_len):
                tx = int(xc + math.sin(t_ang) * step)
                ty = int(yc + 75 - math.cos(t_ang) * step * 1.15)
                if 4 <= ty < half - 4 and tile_x0 + 4 <= tx < tile_x0 + (msz // 4) - 4:
                    mask_canvas[ty - 2:ty + 2, tx - 2:tx + 2] = c_twig
        # 26 overlapping 5-petal cherry blossoms forming an airy scalloped cloud sprig
        for b in range(26):
            ang = rng.uniform(0.0, math.tau)
            dist = (rng.random() ** 0.58) * 86.0
            bx = int(xc + math.cos(ang) * dist)
            by = int(yc + math.sin(ang) * dist * 0.88)
            rad = rng.uniform(22.0, 38.0) * (1.12 - 0.32 * (dist / 88.0))
            tone = rng.random()
            if tone < 0.25:
                cp, ct = _hex_rgba("#e05e92"), _hex_rgba("#ffcce0")
            elif tone < 0.72:
                cp, ct = _hex_rgba("#ff98c4"), _hex_rgba("#fff4f9")
            else:
                cp, ct = _hex_rgba("#ffc8de"), _hex_rgba("#ffffff")
            patch = _stamp_sakura_blossom(rad, cp, ct, c_ink, c_gold, rng.uniform(0, math.tau))
            # Clip cleanly within top half so UVs never bleed across band boundary
            px0 = max(tile_x0 + 2, min(tile_x0 + (msz // 4) - patch.shape[1] - 2, bx - patch.shape[1] // 2))
            py0 = max(4, min(half - patch.shape[0] - 4, by - patch.shape[0] // 2))
            _blend_over(mask_canvas, patch, py0, px0, wrap=False)

    # Band B (Bottom half in image = V in 0.00..0.50): 4 cascading weeping shidare-zakura garlands
    for s_idx in range(4):
        tile_x0 = s_idx * (msz // 4)
        x_center = tile_x0 + (msz // 8)
        for y in range(half + 16, msz - 24):
            vy = (y - half) / float(half)
            sway_x = int(x_center + math.sin(vy * 7.5 + s_idx * 1.5) * 18.0)
            mask_canvas[y, max(tile_x0 + 2, sway_x - 3):min(tile_x0 + (msz // 4) - 2, sway_x + 4)] = c_twig

        n_blossoms = 24
        for b in range(n_blossoms):
            frac = b / float(n_blossoms - 1)
            by = int(half + 32 + frac * (half - 72))
            bx = int(
                x_center
                + math.sin(frac * 7.5 + s_idx * 1.5) * 18.0
                + rng.uniform(-38.0, 38.0) * (1.05 - frac * 0.52)
            )
            rad = rng.uniform(22.0, 36.0) * (1.12 - frac * 0.40)
            cp = _hex_rgba("#ff94c0") if rng.random() < 0.6 else _hex_rgba("#ffc8df")
            ct = _hex_rgba("#fff7fb")
            patch = _stamp_sakura_blossom(rad, cp, ct, c_ink, c_gold, rng.uniform(0, math.tau))
            px0 = max(tile_x0 + 2, min(tile_x0 + (msz // 4) - patch.shape[1] - 2, bx - patch.shape[1] // 2))
            py0 = max(half + 4, min(msz - patch.shape[0] - 4, by - patch.shape[0] // 2))
            _blend_over(mask_canvas, patch, py0, px0, wrap=False)

    img_mask = _make_blender_image("Sakura_Petals_Mask_Tex", mask_canvas)
    return img_opaque, img_mask


def _stamp_maple_leaf(radius: float, col_base: np.ndarray, col_tip: np.ndarray, col_ink: np.ndarray, rot: float) -> np.ndarray:
    sz = int(math.ceil(radius * 2.5)) | 1
    half = sz // 2
    py, px = np.mgrid[-half:half + 1, -half:half + 1].astype(np.float32)
    r = np.sqrt(px * px + py * py) / radius
    ang = np.arctan2(py, px) + rot

    lobe_angles = [-2.05, -1.35, -0.68, 0.0, 0.68, 1.35, 2.05]
    lobe_lengths = [0.48, 0.72, 0.90, 1.00, 0.90, 0.72, 0.48]
    lobe_widths = [0.22, 0.21, 0.20, 0.20, 0.20, 0.21, 0.22]

    max_r = np.full_like(r, 0.14)
    vein_acc = np.zeros_like(r)
    for la, ll, lw in zip(lobe_angles, lobe_lengths, lobe_widths):
        da = np.abs((ang - la + math.pi) % math.tau - math.pi)
        t_ang = np.clip(1.0 - da / lw, 0.0, 1.0)
        serr = 1.0 + 0.08 * np.sin(r * 18.0)
        lobe_r = ll * (t_ang ** 1.35) * serr
        max_r = np.maximum(max_r, lobe_r)
        vein = np.exp(-(da / 0.032) ** 2) * np.clip(1.0 - r / (ll + 0.05), 0.0, 1.0)
        vein_acc = np.maximum(vein_acc, vein)

    da_stem = np.abs((ang - math.pi + math.pi) % math.tau - math.pi)
    stem_mask = (da_stem < 0.08) & (r < 0.55)
    max_r = np.where(stem_mask, np.maximum(max_r, 0.55), max_r)

    aa = 1.8 / radius
    fill = np.clip((max_r - r) / aa + 0.5, 0.0, 1.0)
    outline = np.clip((max_r + aa * 1.5 - r) / aa + 0.5, 0.0, 1.0)

    rt = np.clip(r * 1.05, 0.0, 1.0)[..., None]
    leaf_rgb = col_base[:3] * (1.0 - rt * 0.75) + col_tip[:3] * (rt * 0.75)

    ink_ring = np.clip(outline - fill * 0.84, 0.0, 1.0)[..., None]
    rgb = leaf_rgb * (1.0 - ink_ring) + col_ink[:3] * ink_ring
    vein_w = (vein_acc * fill * 0.44)[..., None]
    rgb = rgb * (1.0 - vein_w) + col_ink[:3] * vein_w

    patch = np.zeros((sz, sz, 4), dtype=np.float32)
    patch[..., :3] = rgb
    patch[..., 3] = outline
    return patch


def paint_maple_canopy(size: int = 1024) -> tuple[bpy.types.Image, bpy.types.Image]:
    n1 = _fbm_2d(size, size, [(5, 0.45), (16, 0.35), (42, 0.20)], seed=601, tile_x=True, tile_y=True)
    yy, _ = np.mgrid[0:size, 0:size].astype(np.float32)
    v_bottom = 1.0 - (yy / size)

    c_ruby = _hex_rgba("#7c121d")
    c_vermilion = _hex_rgba("#e62c22")
    c_amber = _hex_rgba("#ffad33")
    c_ink = _hex_rgba("#38080c")

    grad = np.clip(v_bottom * 0.58 + n1 * 0.52 - 0.08, 0.0, 1.0)[..., None]
    canvas = (
        c_ruby * np.clip(1.0 - grad * 1.5, 0.0, 1.0)
        + c_vermilion * (1.0 - np.abs(grad - 0.48) * 1.5).clip(0.0, 1.0)
        + c_amber * np.clip((grad - 0.46) * 1.85, 0.0, 1.0)
    )
    canvas = np.clip(canvas, 0.0, 1.0)
    canvas[..., 3] = 1.0

    rng = random.Random(602)
    palettes = [
        (_hex_rgba("#8e141f"), _hex_rgba("#e63022")),
        (_hex_rgba("#cc221c"), _hex_rgba("#ff8828")),
        (_hex_rgba("#e84220"), _hex_rgba("#ffbd3a")),
    ]
    for _ in range(155):
        cx = rng.randint(0, size - 1)
        cy = rng.randint(0, size - 1)
        rad = rng.uniform(42.0, 74.0)  # Bold unmistakable 7-pointed momiji leaves
        rot = rng.uniform(0.0, math.tau)
        cb, ct = rng.choice(palettes)
        patch = _stamp_maple_leaf(rad, cb, ct, c_ink, rot)
        _blend_over(canvas, patch, cy - patch.shape[0] // 2, cx - patch.shape[1] // 2, wrap=True)

    canvas[..., 3] = 1.0
    img_opaque = _make_blender_image("Maple_Canopy_Tex", canvas)

    # 512x512 RGBA mask: 2x2 large crisp momiji fan sprays + fallen ground leaves
    msz = 512
    mask_canvas = np.zeros((msz, msz, 4), dtype=np.float32)
    for qy in range(2):
        for qx in range(2):
            cx0 = int((qx + 0.5) * msz / 2.0)
            cy0 = int((qy + 0.5) * msz / 2.0)
            for j in range(9):
                ang = (j - 4) * 0.42 + rng.uniform(-0.15, 0.15)
                dist = rng.uniform(16.0, 58.0)
                lx = int(cx0 + math.cos(ang) * dist)
                ly = int(cy0 + math.sin(ang) * dist)
                cb, ct = rng.choice(palettes)
                patch = _stamp_maple_leaf(rng.uniform(34.0, 50.0), cb, ct, c_ink, ang + rng.uniform(-0.35, 0.35))
                _blend_over(mask_canvas, patch, ly - patch.shape[0] // 2, lx - patch.shape[1] // 2, wrap=False)

    img_mask = _make_blender_image("Maple_Leaves_Mask_Tex", mask_canvas)
    return img_opaque, img_mask


def _stamp_pine_tuft(radius: float, col_base: np.ndarray, col_tip: np.ndarray, col_ink: np.ndarray, rot: float, fan_arc: float = math.tau) -> np.ndarray:
    sz = int(math.ceil(radius * 2.4)) | 1
    half = sz // 2
    py, px = np.mgrid[-half:half + 1, -half:half + 1].astype(np.float32)
    r = np.sqrt(px * px + py * py) / radius
    ang = np.arctan2(py, px) + rot
    ang = (ang + math.pi) % math.tau - math.pi

    n_needles = 18 if fan_arc > 4.0 else 13
    needle_mask = np.zeros_like(r)
    ink_mask = np.zeros_like(r)

    if fan_arc >= math.tau - 0.1:
        angles = np.linspace(-math.pi, math.pi, n_needles, endpoint=False)
    else:
        angles = np.linspace(-fan_arc * 0.5, fan_arc * 0.5, n_needles)

    for idx, na in enumerate(angles):
        da = np.abs((ang - na + math.pi) % math.tau - math.pi)
        n_len = 0.78 + 0.22 * math.sin(idx * 2.7)
        w_n = 0.090 * (1.0 - 0.52 * np.clip(r / n_len, 0.0, 1.0))
        in_len = np.clip((n_len - r) * 14.0, 0.0, 1.0)
        fill = np.clip((w_n - da) * 28.0, 0.0, 1.0) * in_len
        out = np.clip((w_n + 0.048 - da) * 24.0, 0.0, 1.0) * np.clip((n_len + 0.04 - r) * 14.0, 0.0, 1.0)
        needle_mask = np.maximum(needle_mask, fill)
        ink_mask = np.maximum(ink_mask, out)

    bud = np.clip((0.18 - r) * 18.0, 0.0, 1.0)
    col_bud = _hex_rgba("#5a3b28")

    rt = np.clip(r, 0.0, 1.0)[..., None]
    rgb = col_base[:3] * (1.0 - rt * 0.85) + col_tip[:3] * (rt * 0.85)
    ring = np.clip(ink_mask - needle_mask * 0.88, 0.0, 1.0)[..., None]
    rgb = rgb * (1.0 - ring) + col_ink[:3] * ring
    bud_w = bud[..., None]
    rgb = rgb * (1.0 - bud_w) + col_bud[:3] * bud_w

    patch = np.zeros((sz, sz, 4), dtype=np.float32)
    patch[..., :3] = rgb
    patch[..., 3] = np.clip(np.maximum(ink_mask, bud), 0.0, 1.0)
    return patch


def paint_pine_canopy(size: int = 1024) -> tuple[bpy.types.Image, bpy.types.Image]:
    n1 = _fbm_2d(size, size, [(6, 0.45), (18, 0.35), (48, 0.20)], seed=701, tile_x=True, tile_y=True)
    yy, _ = np.mgrid[0:size, 0:size].astype(np.float32)
    v_bottom = 1.0 - (yy / size)

    c_indigo = _hex_rgba("#123324")
    c_emerald = _hex_rgba("#245e3a")
    c_jade = _hex_rgba("#5da856")
    c_ink = _hex_rgba("#091a12")

    grad = np.clip(v_bottom * 0.58 + n1 * 0.48 - 0.08, 0.0, 1.0)[..., None]
    canvas = (
        c_indigo * np.clip(1.0 - grad * 1.5, 0.0, 1.0)
        + c_emerald * (1.0 - np.abs(grad - 0.46) * 1.5).clip(0.0, 1.0)
        + c_jade * np.clip((grad - 0.45) * 1.85, 0.0, 1.0)
    )
    canvas = np.clip(canvas, 0.0, 1.0)
    canvas[..., 3] = 1.0

    rng = random.Random(702)
    palettes = [
        (_hex_rgba("#18452c"), _hex_rgba("#448f48")),
        (_hex_rgba("#245e3a"), _hex_rgba("#64b258")),
        (_hex_rgba("#2e7242"), _hex_rgba("#7cc462")),
    ]
    for _ in range(175):
        cx = rng.randint(0, size - 1)
        cy = rng.randint(0, size - 1)
        rad = rng.uniform(42.0, 72.0)
        cb, ct = rng.choice(palettes)
        patch = _stamp_pine_tuft(rad, cb, ct, c_ink, rng.uniform(0, math.tau), fan_arc=math.tau)
        _blend_over(canvas, patch, cy - patch.shape[0] // 2, cx - patch.shape[1] // 2, wrap=True)

    canvas[..., 3] = 1.0
    img_opaque = _make_blender_image("Pine_Canopy_Tex", canvas)

    # 512x512 RGBA fan-shaped pine needle sprays anchored at bottom edge of 2x2 quadrants
    msz = 512
    mask_canvas = np.zeros((msz, msz, 4), dtype=np.float32)
    for row in range(2):
        for col_i in range(2):
            cx0 = int((col_i + 0.5) * msz / 2.0)
            cy0 = int((row + 0.82) * msz / 2.0)
            for sub in range(3):
                ox = cx0 + (sub - 1) * 34
                oy = cy0 - abs(sub - 1) * 10
                cb, ct = rng.choice(palettes)
                patch = _stamp_pine_tuft(rng.uniform(90.0, 112.0), cb, ct, c_ink, math.pi * 0.5 + (sub - 1) * 0.25, fan_arc=2.1)
                _blend_over(mask_canvas, patch, oy - patch.shape[0] // 2, ox - patch.shape[1] // 2, wrap=False)

    img_mask = _make_blender_image("Pine_Tufts_Mask_Tex", mask_canvas)
    return img_opaque, img_mask


def _stamp_bamboo_blade(length: float, width: float, angle: float, curve: float, col_base: np.ndarray, col_tip: np.ndarray, col_ink: np.ndarray) -> np.ndarray:
    sz = int(math.ceil(length * 2.2)) | 1
    half = sz // 2
    py, px = np.mgrid[-half:half + 1, -half:half + 1].astype(np.float32)
    ca, sa = math.cos(-angle), math.sin(-angle)
    lx = px * ca - py * sa
    ly = px * sa + py * ca

    u = lx / length
    offset_y = curve * (u * u) * length
    dy = ly - offset_y

    in_u = (u >= 0.0) & (u <= 1.0)
    u_c = np.clip(u, 0.0, 1.0)
    half_w = width * np.sin(np.power(u_c, 0.65) * math.pi) * (1.0 - 0.15 * u_c)
    half_w = np.where(in_u, half_w, -1.0)

    aa = 1.4
    fill = np.clip((half_w - np.abs(dy)) / aa + 0.5, 0.0, 1.0) * np.clip(u * 20.0, 0.0, 1.0) * np.clip((1.0 - u) * 24.0, 0.0, 1.0)
    outline = np.clip((half_w + 1.6 - np.abs(dy)) / aa + 0.5, 0.0, 1.0) * np.clip((u + 0.02) * 20.0, 0.0, 1.0) * np.clip((1.02 - u) * 24.0, 0.0, 1.0)

    ut = u_c[..., None]
    rgb = col_base[:3] * (1.0 - ut * 0.72) + col_tip[:3] * (ut * 0.72)

    midrib = np.exp(-(np.abs(dy) / 1.1) ** 2) * fill * 0.55
    ring = np.clip(outline - fill * 0.85, 0.0, 1.0)
    ink_w = np.clip(np.maximum(midrib, ring), 0.0, 1.0)[..., None]
    rgb = rgb * (1.0 - ink_w) + col_ink[:3] * ink_w

    patch = np.zeros((sz, sz, 4), dtype=np.float32)
    patch[..., :3] = rgb
    patch[..., 3] = outline
    return patch


def paint_bamboo_leaves(size: int = 1024) -> bpy.types.Image:
    """Paint 1024x1024 RGBA sumi-e bamboo leaf sprays fanning left-to-right (U=0 twig base -> U=1 leaf tips) in 2x2 quadrants."""
    canvas = np.zeros((size, size, 4), dtype=np.float32)
    c_ink = _hex_rgba("#163419")
    c_twig = _hex_rgba("#3c7234")
    rng = random.Random(801)

    palettes = [
        (_hex_rgba("#2c7736"), _hex_rgba("#82de5c")),
        (_hex_rgba("#35883e"), _hex_rgba("#92e664")),
        (_hex_rgba("#1f5e2c"), _hex_rgba("#60c04e")),
    ]

    half = size // 2
    for qy in range(2):
        for qx in range(2):
            x_min = qx * half
            y_min = qy * half
            origin_x = x_min + 34
            origin_y = y_min + half // 2

            # 3 graceful fanning twigs radiating from left stem origin across the quadrant
            twig_specs = [
                (-0.46, 220),
                (0.02, 265),
                (0.48, 220),
            ]
            for t_ang, t_len in twig_specs:
                steps = 45
                for s in range(steps):
                    frac = s / float(steps - 1)
                    tx = int(origin_x + math.cos(t_ang) * (frac * t_len))
                    ty = int(origin_y + math.sin(t_ang) * (frac * t_len) + frac * frac * 14.0)
                    canvas[max(y_min + 4, ty - 2):min(y_min + half - 4, ty + 2), max(x_min + 4, tx - 2):min(x_min + half - 4, tx + 2)] = c_twig

                for node_f in (0.32, 0.64, 0.94):
                    nx = int(origin_x + math.cos(t_ang) * (node_f * t_len))
                    ny = int(origin_y + math.sin(t_ang) * (node_f * t_len) + node_f * node_f * 14.0)
                    for leaf_i in range(5):
                        fan_off = (leaf_i - 2) * 0.30 + rng.uniform(-0.08, 0.08)
                        b_ang = t_ang + fan_off
                        b_len = rng.uniform(115.0, 165.0) * (1.05 - 0.14 * abs(leaf_i - 2))
                        b_wid = rng.uniform(15.0, 22.0)
                        b_curv = rng.uniform(0.06, 0.16) * (1.0 if math.sin(b_ang) >= 0 else -1.0)
                        cb, ct = rng.choice(palettes)
                        patch = _stamp_bamboo_blade(b_len, b_wid, b_ang, b_curv, cb, ct, c_ink)
                        # Clamp inside quadrant bounds so adjacent quadrants stay clean!
                        py0 = ny - patch.shape[0] // 2
                        px0 = nx - patch.shape[1] // 2
                        sub_canvas = canvas[y_min:y_min + half, x_min:x_min + half]
                        _blend_over(sub_canvas, patch, py0 - y_min, px0 - x_min, wrap=False)

    return _make_blender_image("Bamboo_Leaves_Mask_Tex", canvas)


# ---------------------------------------------------------------------------
# Material Builders
# ---------------------------------------------------------------------------

def make_tree_material(
    name: str,
    image: bpy.types.Image,
    roughness: float = 0.78,
    alpha_mask: bool = False,
    use_vertex_color: bool = False,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (420, 0)

    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (120, 0)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.22
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex = nodes.new("ShaderNodeTexImage")
    tex.location = (-360, 80)
    tex.image = image

    if use_vertex_color:
        vcol = nodes.new("ShaderNodeVertexColor")
        vcol.location = (-360, -180)
        vcol.layer_name = "Color"
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.location = (-100, 40)
        mix.inputs["Factor"].default_value = 1.0
        links.new(tex.outputs["Color"], mix.inputs["A"])
        links.new(vcol.outputs["Color"], mix.inputs["B"])
        links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    else:
        links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if alpha_mask:
        links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        mat.blend_method = "CLIP" if hasattr(mat, "blend_method") else mat.blend_method
        if hasattr(mat, "alpha_threshold"):
            mat.alpha_threshold = 0.4
        mat.use_backface_culling = False
    else:
        mat.use_backface_culling = True

    return mat


# ---------------------------------------------------------------------------
# Mesh Geometry Sculpting Helpers
# ---------------------------------------------------------------------------

def _ensure_uv(bm: bmesh.types.BMesh):
    return bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")


def _ensure_vcol(bm: bmesh.types.BMesh):
    return bm.loops.layers.color.get("Color") or bm.loops.layers.color.new("Color")


def _catmull_rom_chain(points: list[tuple[Vector, float]], subdivisions_per_seg: int = 2) -> list[tuple[Vector, float]]:
    if len(points) < 3 or subdivisions_per_seg <= 1:
        return points
    pts = [points[0]] + list(points) + [points[-1]]
    out: list[tuple[Vector, float]] = []
    for i in range(1, len(pts) - 2):
        p0, r0 = pts[i - 1]
        p1, r1 = pts[i]
        p2, r2 = pts[i + 1]
        p3, r3 = pts[i + 2]
        for s in range(subdivisions_per_seg):
            t = s / float(subdivisions_per_seg)
            t2 = t * t
            t3 = t2 * t
            pos = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            rad = r1 * (1.0 - t) + r2 * t
            out.append((pos, rad))
    out.append(points[-1])
    return out


def add_spline_tube(
    bm: bmesh.types.BMesh,
    ctrl_points: list[tuple[Vector, float]],
    sides: int = 7,
    subdiv: int = 2,
    u_tiles: float = 1.0,
    v_range: tuple[float, float] = (0.24, 0.96),
    cap_end: bool = True,
    cap_start: bool = False,
    twist_rad: float = 0.0,
):
    """Append an organic tapered spline tube with normalized UVMap in v_range (prevents bark moss wrap!)."""
    uv_layer = _ensure_uv(bm)
    chain = _catmull_rom_chain(ctrl_points, subdiv)
    n = len(chain)
    rings: list[list[bmesh.types.BMVert]] = []
    arc_lens = [0.0]
    for i in range(1, n):
        arc_lens.append(arc_lens[-1] + (chain[i][0] - chain[i - 1][0]).length)
    total_len = max(arc_lens[-1], 1e-4)

    p0, _ = chain[0]
    p1, _ = chain[1]
    tangent = (p1 - p0).normalized()
    ref = Vector((1.0, 0.0, 0.0)) if abs(tangent.x) < 0.85 else Vector((0.0, 1.0, 0.0))
    normal = tangent.cross(ref).normalized()
    binormal = tangent.cross(normal).normalized()

    v_coords: list[float] = []
    va, vb = v_range
    for idx, (pos, rad) in enumerate(chain):
        if idx > 0:
            new_t = (chain[min(idx + 1, n - 1)][0] - chain[max(idx - 1, 0)][0]).normalized()
            rot_q = tangent.rotation_difference(new_t)
            normal = (rot_q @ normal).normalized()
            binormal = new_t.cross(normal).normalized()
            tangent = new_t
        frac = arc_lens[idx] / total_len
        v_coords.append(va + (vb - va) * frac)

        ring: list[bmesh.types.BMVert] = []
        t_frac = idx / float(max(n - 1, 1))
        for s in range(sides):
            ang = (s / float(sides)) * math.tau + twist_rad * t_frac
            offset = (normal * math.cos(ang) + binormal * math.sin(ang)) * rad
            ring.append(bm.verts.new(pos + offset))
        rings.append(ring)

    for i in range(n - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        v0 = v_coords[i]
        v1 = v_coords[i + 1]
        for s in range(sides):
            s_next = (s + 1) % sides
            u0 = (s / float(sides)) * u_tiles
            u1 = ((s + 1) / float(sides)) * u_tiles
            try:
                f = bm.faces.new((r0[s], r0[s_next], r1[s_next], r1[s]))
                f.smooth = True
                for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                    loop[uv_layer].uv = uv
            except ValueError:
                pass

    if cap_start and len(rings[0]) >= 3:
        try:
            f = bm.faces.new(list(reversed(rings[0])))
            f.smooth = True
            for loop in f.loops:
                loop[uv_layer].uv = (0.5, v_coords[0])
        except ValueError:
            pass

    if cap_end and len(rings[-1]) >= 3:
        try:
            f = bm.faces.new(rings[-1])
            f.smooth = True
            for loop in f.loops:
                loop[uv_layer].uv = (0.5, v_coords[-1])
        except ValueError:
            pass


def add_cloud_cushion(
    bm: bmesh.types.BMesh,
    center: Vector,
    radii: Vector,
    segments: int = 10,
    lobe_freq: int = 5,
    lobe_amp: float = 0.14,
    flat_bottom: float = 0.0,
    tilt_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
    seed: int = 1,
    top_tint: tuple[float, float, float] = (1.00, 0.98, 1.00),
    bot_tint: tuple[float, float, float] = (0.74, 0.56, 0.66),
    normal_clusters: list[tuple[bmesh.types.BMVert, Vector]] | None = None,
):
    """Add a silky, rounded organic cloud pillow (3 sculpted latitude rings + flush rounded dome, pinch-free dome UVs)."""
    uv_layer = _ensure_uv(bm)
    vcol_layer = _ensure_vcol(bm)
    rng = random.Random(seed)
    phase = rng.uniform(0.0, math.tau)
    rot_m = Euler(tilt_euler, "XYZ").to_matrix()

    # Latitude angles carefully chosen for broad rounded dome top (zero pointy pyramid!)
    lat_phis = [-0.58, 0.04, 0.82]

    def _deform_dir(theta: float, phi: float) -> tuple[Vector, Vector]:
        c_phi = math.cos(phi)
        s_phi = math.sin(phi)
        if flat_bottom > 0.0 and s_phi < 0.0:
            s_phi = s_phi * (1.0 - flat_bottom)
        scallop = 1.0 + lobe_amp * math.sin(lobe_freq * theta + phase) * (c_phi ** 0.75)
        scallop += (lobe_amp * 0.40) * math.cos((lobe_freq + 2) * theta - phase * 0.7) * (c_phi ** 0.85)
        local = Vector((
            math.cos(theta) * c_phi * radii.x * scallop,
            math.sin(theta) * c_phi * radii.y * scallop,
            s_phi * radii.z * (1.0 + 0.04 * math.cos(lobe_freq * theta + phase)),
        ))
        return center + (rot_m @ local), local

    local_map: dict[bmesh.types.BMVert, tuple[Vector, float, float]] = {}

    def _make_vert(theta: float, phi: float) -> bmesh.types.BMVert:
        wpos, lpos = _deform_dir(theta, phi)
        v = bm.verts.new(wpos)
        local_map[v] = (lpos, theta, phi)
        if normal_clusters is not None:
            normal_clusters.append((v, center.copy()))
        return v

    v_bot = _make_vert(0.0, -math.pi * 0.5)
    v_top = _make_vert(0.0, math.pi * 0.5)

    lat_rings: list[list[bmesh.types.BMVert]] = []
    for phi in lat_phis:
        ring_verts = [_make_vert((s_i / float(segments)) * math.tau, phi) for s_i in range(segments)]
        lat_rings.append(ring_verts)

    def _vcol_for_vert(v: bmesh.types.BMVert) -> tuple[float, float, float, float]:
        min_z = -radii.z * (1.0 - flat_bottom)
        span_z = max(radii.z * (2.0 - flat_bottom), 0.1)
        h_frac = float(np.clip((local_map[v][0].z - min_z) / span_z, 0.0, 1.0))
        return (
            bot_tint[0] * (1.0 - h_frac) + top_tint[0] * h_frac,
            bot_tint[1] * (1.0 - h_frac) + top_tint[1] * h_frac,
            bot_tint[2] * (1.0 - h_frac) + top_tint[2] * h_frac,
            1.0,
        )

    uv_off_u = rng.uniform(0.0, 1.0)
    uv_off_v = rng.uniform(0.0, 1.0)

    def _dome_uv(v: bmesh.types.BMVert, fallback_theta: float = 0.0) -> tuple[float, float]:
        _, theta, phi = local_map[v]
        if phi <= -math.pi * 0.49:
            th = fallback_theta
            rho = 0.48
        else:
            th = theta
            rho = 0.46 * ((math.pi * 0.5 - phi) / math.pi)
        u = 0.5 + rho * math.cos(th) + uv_off_u
        vv = 0.5 + rho * math.sin(th) + uv_off_v
        return (u, vv)

    # Bottom cap
    first_ring = lat_rings[0]
    for s_i in range(segments):
        s_next = (s_i + 1) % segments
        f = bm.faces.new((v_bot, first_ring[s_next], first_ring[s_i]))
        f.smooth = True
        mid_th = ((s_i + 0.5) / float(segments)) * math.tau
        for loop in f.loops:
            loop[uv_layer].uv = _dome_uv(loop.vert, fallback_theta=mid_th)
            loop[vcol_layer] = _vcol_for_vert(loop.vert)

    # Middle bands
    for r_i in range(len(lat_rings) - 1):
        r0 = lat_rings[r_i]
        r1 = lat_rings[r_i + 1]
        for s_i in range(segments):
            s_next = (s_i + 1) % segments
            f = bm.faces.new((r0[s_i], r0[s_next], r1[s_next], r1[s_i]))
            f.smooth = True
            for loop in f.loops:
                loop[uv_layer].uv = _dome_uv(loop.vert)
                loop[vcol_layer] = _vcol_for_vert(loop.vert)

    # Top rounded dome cap
    last_ring = lat_rings[-1]
    for s_i in range(segments):
        s_next = (s_i + 1) % segments
        f = bm.faces.new((last_ring[s_i], last_ring[s_next], v_top))
        f.smooth = True
        for loop in f.loops:
            loop[uv_layer].uv = _dome_uv(loop.vert)
            loop[vcol_layer] = _vcol_for_vert(loop.vert)


def finalize_mesh_object(
    name: str,
    bm: bmesh.types.BMesh,
    material: bpy.types.Material,
    normal_clusters: list[tuple[bmesh.types.BMVert, Vector]] | None = None,
    blend_weight: float = 0.62,
) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)

    cluster_centers: list[Vector] | None = None
    if normal_clusters is not None:
        bm.verts.ensure_lookup_table()
        bm.verts.index_update()
        cluster_centers = [Vector((0.0, 0.0, 0.0))] * len(bm.verts)
        for v, c in normal_clusters:
            cluster_centers[v.index] = c

    bm.to_mesh(mesh)
    bm.free()

    mesh.materials.append(material)
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()

    if cluster_centers is not None and len(mesh.vertices) > 0:
        blended_normals = []
        for idx, vert in enumerate(mesh.vertices):
            g_n = vert.normal
            out_dir = vert.co - cluster_centers[idx]
            if out_dir.length > 1e-4:
                out_dir.normalize()
                n = g_n * (1.0 - blend_weight) + out_dir * blend_weight
                if n.length > 1e-4:
                    n.normalize()
                else:
                    n = out_dir
            else:
                n = g_n
            blended_normals.append((n.x, n.y, n.z))
        mesh.normals_split_custom_set_from_vertices(blended_normals)

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def ground_scene_to_z0(objs: list[bpy.types.Object]):
    min_z = float("inf")
    for obj in objs:
        for v in obj.data.vertices:
            wz = (obj.matrix_world @ v.co).z
            if wz < min_z:
                min_z = wz
    if math.isfinite(min_z) and abs(min_z) > 1e-6:
        for obj in objs:
            obj.location.z -= min_z
        bpy.context.view_layer.update()


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


# ---------------------------------------------------------------------------
# Tree 1: Sakura (桜) — Iconic Weeping/Gnarled Japanese Cherry Blossom
# ---------------------------------------------------------------------------

def build_tree_sakura() -> Path:
    reset_scene()
    img_bark = paint_sakura_bark(512)
    img_canopy, img_mask = paint_sakura_canopy(1024)

    mat_bark = make_tree_material("Mat_Sakura_Bark", img_bark, roughness=0.80, alpha_mask=False)
    mat_canopy = make_tree_material("Mat_Sakura_Canopy_Cloud", img_canopy, roughness=0.70, alpha_mask=False, use_vertex_color=True)
    mat_petals = make_tree_material("Mat_Sakura_Petals_Mask", img_mask, roughness=0.66, alpha_mask=True, use_vertex_color=False)

    bm_trunk = bmesh.new()
    # Sculptural Japanese bonsai-like twisted ancient cherry trunk (10-sided smooth wood!)
    trunk_pts = [
        (Vector((0.00, 0.00, 0.00)), 0.36),
        (Vector((-0.16, 0.08, 0.68)), 0.28),
        (Vector((-0.30, -0.04, 1.44)), 0.23),
        (Vector((-0.06, -0.12, 2.22)), 0.19),
        (Vector((0.24, 0.05, 2.98)), 0.145),
        (Vector((0.36, 0.14, 3.74)), 0.105),
        (Vector((0.26, 0.10, 4.42)), 0.065),
    ]
    add_spline_tube(bm_trunk, trunk_pts, sides=10, subdiv=2, u_tiles=1.5, v_range=(0.00, 0.96), cap_end=True, cap_start=True, twist_rad=0.58)

    # 6 flared mossy nebari buttress roots deeply anchored into the earth (no perched spider legs!)
    nebari_specs = [
        (0.20, 1.08, 0.16),
        (1.25, 0.96, 0.15),
        (2.35, 1.12, 0.155),
        (3.45, 0.98, 0.145),
        (4.55, 0.92, 0.14),
        (5.50, 1.00, 0.15),
    ]
    for ang, reach, r0 in nebari_specs:
        ca, sa = math.cos(ang), math.sin(ang)
        pts = [
            (Vector((ca * 0.14, sa * 0.14, 0.42)), r0),
            (Vector((ca * reach * 0.52, sa * reach * 0.52, 0.08)), r0 * 0.65),
            (Vector((ca * reach, sa * reach, -0.06)), 0.045),
        ]
        add_spline_tube(bm_trunk, pts, sides=6, subdiv=2, u_tiles=1.0, v_range=(0.24, 0.02), cap_end=True, cap_start=False)

    # 6 sweeping asymmetrical arching Japanese cherry limbs + double forked secondary twigs visible under the canopy!
    bough_specs = [
        (Vector((-0.08, -0.08, 2.08)), Vector((-1.15, -0.36, 2.74)), Vector((-2.12, -0.52, 2.58)), Vector((-2.62, -0.78, 2.38)), 0.135),
        (Vector((0.16, 0.02, 2.66)), Vector((1.24, -0.44, 3.28)), Vector((2.24, -0.68, 3.06)), Vector((2.68, -0.46, 2.86)), 0.125),
        (Vector((-0.06, 0.04, 2.42)), Vector((-0.68, 1.15, 3.16)), Vector((-1.32, 1.94, 3.04)), Vector((-1.68, 2.26, 2.84)), 0.115),
        (Vector((0.24, 0.08, 3.08)), Vector((0.88, 1.16, 3.82)), Vector((1.56, 1.78, 3.74)), Vector((1.92, 2.08, 3.58)), 0.105),
        (Vector((0.28, 0.08, 3.45)), Vector((0.16, -0.72, 4.32)), Vector((0.22, -1.24, 4.78)), Vector((0.36, -1.56, 4.96)), 0.095),
        (Vector((0.30, 0.12, 3.82)), Vector((-0.42, 0.52, 4.66)), Vector((-0.92, 0.88, 5.02)), Vector((-1.26, 1.06, 5.18)), 0.085),
    ]
    for p_s, p_m, p_e, p_t, r_s in bough_specs:
        add_spline_tube(bm_trunk, [(p_s, r_s), (p_m, r_s * 0.66), (p_e, r_s * 0.36), (p_t, 0.022)], sides=6, subdiv=2, u_tiles=1.0, v_range=(0.28, 0.96), cap_end=True)
        fork_dir = (p_t - p_e).normalized()
        perp = fork_dir.cross(Vector((0.0, 0.0, 1.0)))
        perp = perp.normalized() if perp.length > 0.05 else Vector((1.0, 0.0, 0.0))
        # Twin graceful forked sub-twigs branching left & right
        p_f1 = p_e + fork_dir * 0.42 + perp * 0.46 + Vector((0.0, 0.0, 0.24))
        p_f2 = p_m + fork_dir * 0.48 - perp * 0.54 + Vector((0.0, 0.0, 0.34))
        add_spline_tube(bm_trunk, [(p_e, r_s * 0.28), ((p_e + p_f1) * 0.5, 0.032), (p_f1, 0.015)], sides=5, subdiv=1, u_tiles=1.0, v_range=(0.35, 0.95), cap_end=True)
        add_spline_tube(bm_trunk, [(p_m, r_s * 0.34), ((p_m + p_f2) * 0.5, 0.036), (p_f2, 0.016)], sides=5, subdiv=1, u_tiles=1.0, v_range=(0.35, 0.95), cap_end=True)

    obj_trunk = finalize_mesh_object("Sakura_Trunk", bm_trunk, mat_bark)

    # 2. Inner volumetric sakura blossom core clusters (compact, soft-shaded interior volume so ZERO polygonal shells protrude!)
    bm_canopy = bmesh.new()
    normal_clusters: list[tuple[bmesh.types.BMVert, Vector]] = []
    sakura_clouds = [
        # Upper crown tier
        (Vector((0.26, -0.06, 5.42)), Vector((1.28, 1.15, 0.56)), (0.04, -0.05, 0.2), 11),
        (Vector((-0.68, 0.44, 5.14)), Vector((1.12, 1.02, 0.50)), (-0.06, 0.07, 1.1), 12),
        (Vector((0.92, 0.54, 4.82)), Vector((1.04, 0.94, 0.46)), (0.05, 0.04, 2.3), 13),
        # Mid spreading cloud tier
        (Vector((1.78, -0.44, 3.86)), Vector((1.12, 0.98, 0.46)), (0.04, -0.09, 0.7), 14),
        (Vector((2.46, -0.62, 3.24)), Vector((0.92, 0.82, 0.40)), (-0.03, -0.10, 1.8), 15),
        (Vector((1.58, 1.52, 4.08)), Vector((1.02, 0.92, 0.44)), (0.07, 0.05, 2.9), 16),
        (Vector((-1.38, -0.28, 3.90)), Vector((1.12, 0.98, 0.46)), (-0.05, 0.08, 0.4), 17),
        (Vector((-2.28, -0.62, 2.98)), Vector((0.96, 0.84, 0.40)), (0.04, 0.11, 2.1), 18),
        (Vector((-1.46, 1.66, 3.50)), Vector((1.02, 0.92, 0.42)), (-0.07, 0.05, 3.4), 19),
        # Lower poetic sweeping cloud accents
        (Vector((0.24, -1.42, 4.36)), Vector((1.04, 0.92, 0.44)), (-0.08, -0.04, 1.2), 20),
        (Vector((0.72, 1.28, 4.52)), Vector((0.92, 0.84, 0.42)), (0.07, -0.04, 4.1), 22),
        (Vector((-0.92, -1.12, 3.52)), Vector((0.84, 0.78, 0.38)), (-0.06, 0.05, 5.2), 23),
        (Vector((1.92, 0.82, 3.46)), Vector((0.84, 0.76, 0.38)), (0.05, -0.07, 0.9), 24),
        (Vector((-1.92, 0.72, 3.30)), Vector((0.82, 0.76, 0.36)), (-0.04, 0.08, 2.7), 25),
    ]
    for c_pos, c_rad, c_tilt, c_seed in sakura_clouds:
        # Compact inner core (62% of cloud radius) completely veiled by lush 5-petal foliage sprigs!
        add_cloud_cushion(
            bm_canopy,
            center=c_pos,
            radii=c_rad * 0.62,
            segments=12,
            lobe_freq=5,
            lobe_amp=0.14,
            flat_bottom=0.28,
            tilt_euler=c_tilt,
            seed=c_seed,
            top_tint=(0.98, 0.88, 0.94),
            bot_tint=(0.64, 0.38, 0.54),
            normal_clusters=normal_clusters,
        )

    obj_canopy = finalize_mesh_object("Sakura_Blossom_Canopy", bm_canopy, mat_canopy, normal_clusters=normal_clusters, blend_weight=0.72)

    # 3. 140 Painterly Overlapping 5-Petal Cherry-Blossom Sprig Foliage Cards (Ghost of Tsushima / Okami technique!)
    #    Completely wraps every tier in feathery scalloped cherry blooms with spherical radial lighting normals!
    bm_sprigs = bmesh.new()
    uv_s = _ensure_uv(bm_sprigs)
    sprig_normals: list[tuple[bmesh.types.BMVert, Vector]] = []
    rng_s = random.Random(777)
    for c_idx, (c_pos, c_rad, _, _) in enumerate(sakura_clouds):
        # 10 richly distributed sprigs per cloud cluster (top dome, rim ring, and soft underside)
        for k in range(10):
            if k < 6:
                ang = k * (math.tau / 6.0) + c_idx * 0.57 + rng_s.uniform(-0.24, 0.24)
                elev = rng_s.uniform(0.08, 0.52)
                r_frac = rng_s.uniform(0.66, 0.96)
            elif k < 9:
                ang = (k - 6) * (math.tau / 3.0) + c_idx * 1.13 + rng_s.uniform(-0.3, 0.3)
                elev = rng_s.uniform(0.55, 0.92)
                r_frac = rng_s.uniform(0.42, 0.74)
            else:
                ang = c_idx * 0.9 + rng_s.uniform(0.0, math.tau)
                elev = rng_s.uniform(-0.22, 0.05)
                r_frac = rng_s.uniform(0.54, 0.80)

            dir_xy = Vector((math.cos(ang), math.sin(ang), 0.0))
            out = Vector((dir_xy.x * math.cos(elev), dir_xy.y * math.cos(elev), math.sin(elev))).normalized()
            card_c = Vector((
                c_pos.x + out.x * c_rad.x * r_frac,
                c_pos.y + out.y * c_rad.y * r_frac,
                c_pos.z + out.z * c_rad.z * (r_frac * 0.95),
            ))
            ref_up = Vector((0.0, 0.0, 1.0)) if abs(out.z) < 0.92 else Vector((1.0, 0.0, 0.0))
            side = out.cross(ref_up).normalized()
            up_v = side.cross(out).normalized()
            # Random in-plane twist so no two cherry sprigs look tiled
            twist = rng_s.uniform(0.0, math.tau)
            ct, st = math.cos(twist), math.sin(twist)
            ax_u = side * ct + up_v * st
            ax_v = -side * st + up_v * ct

            sz_w = rng_s.uniform(0.62, 0.94)
            sz_h = rng_s.uniform(0.58, 0.88)
            # Gently curved 3D blossom sprig (slightly domed outward for lush fullness from every camera angle!)
            p_bl = card_c - ax_u * sz_w - ax_v * sz_h - out * 0.08
            p_br = card_c + ax_u * sz_w - ax_v * sz_h - out * 0.08
            p_tr = card_c + ax_u * sz_w + ax_v * sz_h + out * 0.14
            p_tl = card_c - ax_u * sz_w + ax_v * sz_h + out * 0.14
            verts = [bm_sprigs.verts.new(p) for p in (p_bl, p_br, p_tr, p_tl)]
            for v in verts:
                sprig_normals.append((v, c_pos))
            f = bm_sprigs.faces.new(verts)
            f.smooth = True
            u_tile = ((c_idx + k) % 4) / 4.0
            for loop, uv in zip(
                f.loops,
                [(u_tile + 0.01, 0.51), (u_tile + 0.24, 0.51), (u_tile + 0.24, 0.99), (u_tile + 0.01, 0.99)],
            ):
                loop[uv_s].uv = uv

    obj_sprigs = finalize_mesh_object(
        "Sakura_Blossom_Sprigs",
        bm_sprigs,
        mat_petals,
        normal_clusters=sprig_normals,
        blend_weight=0.82,
    )

    # 4. 12 lush crossed weeping shidare-zakura blossom garlands drooping gracefully beneath the boughs
    bm_weep = bmesh.new()
    uv_w = _ensure_uv(bm_weep)
    weep_anchors = [
        (Vector((-2.42, -0.68, 2.82)), 1.48, 0.58, 0),
        (Vector((-1.58, -0.28, 3.54)), 1.32, 0.54, 1),
        (Vector((-1.62, 1.84, 3.22)), 1.40, 0.56, 2),
        (Vector((1.96, -0.48, 3.48)), 1.46, 0.58, 3),
        (Vector((2.58, -0.66, 2.94)), 1.24, 0.52, 0),
        (Vector((1.74, 1.66, 3.74)), 1.34, 0.54, 1),
        (Vector((0.28, -1.52, 3.88)), 1.28, 0.52, 2),
        (Vector((-0.98, -1.24, 3.24)), 1.18, 0.48, 3),
        (Vector((2.06, 0.88, 3.22)), 1.18, 0.50, 0),
        (Vector((-2.06, 0.78, 3.04)), 1.22, 0.50, 1),
        (Vector((0.76, 1.42, 4.02)), 1.14, 0.48, 2),
        (Vector((-0.72, 0.56, 4.62)), 1.08, 0.46, 3),
    ]
    for anchor, drop_len, width, s_idx in weep_anchors:
        u0 = s_idx / 4.0 + 0.01
        u1 = (s_idx + 1) / 4.0 - 0.01
        out_dir = Vector((anchor.x, anchor.y, 0.0))
        out_dir = out_dir.normalized() if out_dir.length > 0.1 else Vector((1.0, 0.0, 0.0))
        side_dir = out_dir.cross(Vector((0.0, 0.0, 1.0))).normalized()
        for axis in (side_dir, (side_dir * 0.4 + out_dir * 0.9).normalized()):
            r_vec = axis * (width * 0.5)
            p0 = anchor
            p1 = anchor + out_dir * 0.12 + Vector((0.0, 0.0, -drop_len * 0.50))
            p2 = anchor + out_dir * 0.18 + Vector((0.0, 0.0, -drop_len))
            v0l, v0r = bm_weep.verts.new(p0 - r_vec), bm_weep.verts.new(p0 + r_vec)
            v1l, v1r = bm_weep.verts.new(p1 - r_vec * 0.88), bm_weep.verts.new(p1 + r_vec * 0.88)
            v2l, v2r = bm_weep.verts.new(p2 - r_vec * 0.65), bm_weep.verts.new(p2 + r_vec * 0.65)
            f1 = bm_weep.faces.new((v0l, v0r, v1r, v1l))
            f2 = bm_weep.faces.new((v1l, v1r, v2r, v2l))
            # Lower band of Sakura_Petals_Mask_Tex: V = 0.02..0.48
            for f, va, vb in ((f1, 0.48, 0.25), (f2, 0.25, 0.02)):
                f.smooth = True
                for loop, uv in zip(f.loops, [(u0, va), (u1, va), (u1, vb), (u0, vb)]):
                    loop[uv_w].uv = uv

    obj_weep = finalize_mesh_object("Sakura_Weeping_Blossoms", bm_weep, mat_petals)

    # 5. Artistic ring of 16 fallen cherry blossom petals carpeting the mossy roots (Z = 0.025)
    bm_petals = bmesh.new()
    uv_p = _ensure_uv(bm_petals)
    rng_p = random.Random(555)
    for k in range(16):
        ang = k * (math.tau / 16.0) + rng_p.uniform(-0.22, 0.22)
        dist = rng_p.uniform(0.55, 1.95)
        c = Vector((math.cos(ang) * dist, math.sin(ang) * dist, 0.025))
        sz = rng_p.uniform(0.24, 0.38)
        rot = rng_p.uniform(0.0, math.tau)
        vx = Vector((math.cos(rot), math.sin(rot), 0.0)) * sz
        vy = Vector((-math.sin(rot), math.cos(rot), 0.0)) * sz
        va, vb, vc, vd = [bm_petals.verts.new(p) for p in (c - vx - vy, c + vx - vy, c + vx + vy, c - vx + vy)]
        f = bm_petals.faces.new((va, vb, vc, vd))
        u_tile = (k % 4) / 4.0
        for loop, uv in zip(
            f.loops,
            [(u_tile + 0.02, 0.56), (u_tile + 0.23, 0.56), (u_tile + 0.23, 0.94), (u_tile + 0.02, 0.94)],
        ):
            loop[uv_p].uv = uv

    obj_petals = finalize_mesh_object("Sakura_Ground_Petals", bm_petals, mat_petals)

    all_objs = [obj_trunk, obj_canopy, obj_sprigs, obj_weep, obj_petals]
    ground_scene_to_z0(all_objs)

    out_path = MODELS_DIR / "tree_sakura.glb"
    _export_tree_glb(
        out_path,
        opaque_mats={"Mat_Sakura_Bark", "Mat_Sakura_Canopy_Cloud"},
        mask_mats={"Mat_Sakura_Petals_Mask"},
    )
    return out_path


# ---------------------------------------------------------------------------
# Tree 2: Maple (紅葉) — Japanese Autumn Momiji Maple
# ---------------------------------------------------------------------------

def build_tree_maple() -> Path:
    reset_scene()
    img_bark = paint_maple_bark(512)
    img_canopy, img_mask = paint_maple_canopy(1024)

    mat_bark = make_tree_material("Mat_Maple_Bark", img_bark, roughness=0.82, alpha_mask=False)
    mat_canopy = make_tree_material("Mat_Maple_Canopy_Cloud", img_canopy, roughness=0.72, alpha_mask=False, use_vertex_color=True)
    mat_leaves = make_tree_material("Mat_Maple_Leaves_Mask", img_mask, roughness=0.70, alpha_mask=True, use_vertex_color=False)

    bm_trunk = bmesh.new()
    main_stem = [
        (Vector((0.00, 0.00, 0.00)), 0.24),
        (Vector((0.12, 0.05, 0.68)), 0.18),
        (Vector((0.24, -0.06, 1.48)), 0.14),
        (Vector((0.08, -0.10, 2.32)), 0.11),
        (Vector((-0.10, 0.04, 3.15)), 0.08),
    ]
    add_spline_tube(bm_trunk, main_stem, sides=6, subdiv=2, u_tiles=1.5, v_range=(0.00, 0.96), cap_end=True, cap_start=True)

    sec_stem = [
        (Vector((0.05, 0.02, 0.42)), 0.14),
        (Vector((-0.24, 0.14, 1.08)), 0.11),
        (Vector((-0.54, 0.22, 1.78)), 0.085),
        (Vector((-0.76, 0.16, 2.42)), 0.06),
    ]
    add_spline_tube(bm_trunk, sec_stem, sides=5, subdiv=2, u_tiles=1.2, v_range=(0.24, 0.96), cap_end=True)

    for ang, reach, r0 in [(0.3, 0.72, 0.10), (1.9, 0.68, 0.09), (3.5, 0.76, 0.10), (5.0, 0.65, 0.09)]:
        ca, sa = math.cos(ang), math.sin(ang)
        add_spline_tube(
            bm_trunk,
            [(Vector((ca * 0.12, sa * 0.12, 0.34)), r0), (Vector((ca * reach * 0.55, sa * reach * 0.55, 0.10)), r0 * 0.55), (Vector((ca * reach, sa * reach, 0.0)), 0.022)],
            sides=4, subdiv=1, u_tiles=1.0, v_range=(0.20, 0.02), cap_end=True,
        )

    maple_boughs = [
        (Vector((0.20, -0.05, 1.75)), Vector((0.96, -0.32, 2.18)), Vector((1.65, -0.46, 2.25)), 0.085),
        (Vector((-0.58, 0.20, 2.02)), Vector((-1.22, 0.38, 2.38)), Vector((-1.78, 0.48, 2.42)), 0.080),
        (Vector((0.10, -0.08, 2.38)), Vector((0.64, 0.86, 2.95)), Vector((1.22, 1.36, 3.05)), 0.082),
        (Vector((0.02, -0.04, 2.65)), Vector((-0.52, -0.82, 3.35)), Vector((-1.15, -1.24, 3.48)), 0.078),
        (Vector((-0.08, 0.02, 3.05)), Vector((0.16, 0.12, 3.85)), Vector((0.32, -0.14, 4.35)), 0.068),
    ]
    for ps, pm, pe, rs in maple_boughs:
        add_spline_tube(bm_trunk, [(ps, rs), (pm, rs * 0.62), (pe, 0.02)], sides=4, subdiv=2, u_tiles=1.0, v_range=(0.28, 0.96), cap_end=True)

    obj_trunk = finalize_mesh_object("Maple_Trunk", bm_trunk, mat_bark)

    # 2. 10 layered flat-bottomed Zen autumn momiji foliage fans/clouds
    bm_canopy = bmesh.new()
    normal_clusters: list[tuple[bmesh.types.BMVert, Vector]] = []
    maple_fans = [
        (Vector((1.56, -0.44, 2.48)), Vector((1.12, 1.00, 0.42)), (0.04, -0.05, 0.3), 101),
        (Vector((-1.72, 0.44, 2.65)), Vector((1.08, 0.98, 0.40)), (-0.03, 0.05, 1.4), 102),
        (Vector((1.12, 1.24, 3.28)), Vector((1.18, 1.08, 0.46)), (0.04, 0.04, 2.2), 103),
        (Vector((-1.08, -1.16, 3.65)), Vector((1.18, 1.06, 0.46)), (-0.05, 0.04, 0.9), 104),
        (Vector((0.78, -1.08, 3.32)), Vector((1.06, 0.96, 0.42)), (-0.04, -0.04, 3.1), 105),
        (Vector((-0.82, 1.08, 3.52)), Vector((1.04, 0.94, 0.42)), (0.04, 0.05, 4.2), 106),
        (Vector((0.38, 0.22, 4.32)), Vector((1.24, 1.12, 0.50)), (0.03, -0.03, 1.7), 107),
        (Vector((-0.50, -0.20, 4.55)), Vector((1.16, 1.06, 0.48)), (-0.03, 0.03, 2.8), 108),
        (Vector((0.16, -0.32, 4.98)), Vector((1.04, 0.96, 0.44)), (-0.02, -0.03, 0.5), 109),
        (Vector((-0.12, 0.16, 5.26)), Vector((0.88, 0.80, 0.38)), (0.02, 0.02, 3.9), 110),
    ]
    for c_pos, c_rad, c_tilt, c_seed in maple_fans:
        add_cloud_cushion(
            bm_canopy,
            center=c_pos,
            radii=c_rad,
            segments=10,
            lobe_freq=7,
            lobe_amp=0.16,
            flat_bottom=0.62,
            tilt_euler=c_tilt,
            seed=c_seed,
            top_tint=(1.00, 0.96, 0.86),
            bot_tint=(0.66, 0.36, 0.38),
            normal_clusters=normal_clusters,
        )

    obj_canopy = finalize_mesh_object("Maple_Foliage_Canopy", bm_canopy, mat_canopy, normal_clusters=normal_clusters, blend_weight=0.62)

    # 3. Protruding momiji leaf-fan rim accents tucked solidly into tier edges + 6 fallen ground leaves
    bm_sprays = bmesh.new()
    uv_s = _ensure_uv(bm_sprays)
    rng_m = random.Random(666)
    for idx, (c_pos, c_rad, _, _) in enumerate(maple_fans[:8]):
        ang = idx * 0.85 + rng_m.uniform(-0.2, 0.2)
        # Anchor 40% INSIDE the cushion rim so it emerges seamlessly (never floating!)
        anchor_p = c_pos + Vector((math.cos(ang) * c_rad.x * 0.62, math.sin(ang) * c_rad.y * 0.62, 0.04))
        out = Vector((math.cos(ang), math.sin(ang), 0.16)).normalized()
        side = out.cross(Vector((0.0, 0.0, 1.0))).normalized()
        w = 0.72
        l = 0.78
        p0 = anchor_p - side * (w * 0.5)
        p1 = anchor_p + side * (w * 0.5)
        p2 = anchor_p + out * l + side * (w * 0.5) + Vector((0, 0, -0.06))
        p3 = anchor_p + out * l - side * (w * 0.5) + Vector((0, 0, -0.06))
        va, vb, vc, vd = [bm_sprays.verts.new(p) for p in (p0, p1, p2, p3)]
        f = bm_sprays.faces.new((va, vb, vc, vd))
        f.smooth = True
        qx = (idx % 2) * 0.5
        qy = ((idx // 2) % 2) * 0.5
        for loop, uv in zip(f.loops, [(qx, qy), (qx + 0.5, qy), (qx + 0.5, qy + 0.5), (qx, qy + 0.5)]):
            loop[uv_s].uv = uv

    for k in range(6):
        ang = k * (math.tau / 6.0) + rng_m.uniform(-0.2, 0.2)
        dist = rng_m.uniform(0.50, 1.25)
        c = Vector((math.cos(ang) * dist, math.sin(ang) * dist, 0.025))
        sz = rng_m.uniform(0.24, 0.32)
        rot = rng_m.uniform(0.0, math.tau)
        vx = Vector((math.cos(rot), math.sin(rot), 0.0)) * sz
        vy = Vector((-math.sin(rot), math.cos(rot), 0.0)) * sz
        va, vb, vc, vd = [bm_sprays.verts.new(p) for p in (c - vx - vy, c + vx - vy, c + vx + vy, c - vx + vy)]
        f = bm_sprays.faces.new((va, vb, vc, vd))
        qx = (k % 2) * 0.5
        qy = 0.5
        for loop, uv in zip(f.loops, [(qx, qy), (qx + 0.5, qy), (qx + 0.5, qy + 0.5), (qx, qy + 0.5)]):
            loop[uv_s].uv = uv

    obj_sprays = finalize_mesh_object("Maple_Leaf_Sprays", bm_sprays, mat_leaves)

    all_objs = [obj_trunk, obj_canopy, obj_sprays]
    ground_scene_to_z0(all_objs)

    out_path = MODELS_DIR / "tree_maple.glb"
    _export_tree_glb(
        out_path,
        opaque_mats={"Mat_Maple_Bark", "Mat_Maple_Canopy_Cloud"},
        mask_mats={"Mat_Maple_Leaves_Mask"},
    )
    return out_path


# ---------------------------------------------------------------------------
# Tree 3: Pine (黒松) — Niwaki Kuromatsu Cloud-Pruned Japanese Black Pine
# ---------------------------------------------------------------------------

def build_tree_pine() -> Path:
    reset_scene()
    img_bark = paint_pine_bark(512)
    img_canopy, img_mask = paint_pine_canopy(1024)

    mat_bark = make_tree_material("Mat_Pine_Bark", img_bark, roughness=0.86, alpha_mask=False)
    mat_canopy = make_tree_material("Mat_Pine_Canopy_Cloud", img_canopy, roughness=0.76, alpha_mask=False, use_vertex_color=True)
    mat_tufts = make_tree_material("Mat_Pine_Tufts_Mask", img_mask, roughness=0.72, alpha_mask=True, use_vertex_color=False)

    bm_trunk = bmesh.new()
    pine_trunk = [
        (Vector((0.00, 0.00, 0.00)), 0.34),
        (Vector((0.32, 0.12, 0.95)), 0.27),
        (Vector((0.52, -0.08, 1.95)), 0.23),
        (Vector((-0.18, -0.15, 3.05)), 0.19),
        (Vector((-0.42, 0.10, 4.10)), 0.15),
        (Vector((-0.08, 0.18, 5.15)), 0.11),
        (Vector((0.20, 0.06, 5.95)), 0.07),
    ]
    add_spline_tube(bm_trunk, pine_trunk, sides=6, subdiv=2, u_tiles=1.5, v_range=(0.00, 0.96), cap_end=True, cap_start=True, twist_rad=0.55)

    for ang, reach, r0 in [(0.15, 1.05, 0.16), (1.35, 0.95, 0.14), (2.60, 1.10, 0.15), (3.95, 0.96, 0.14), (5.15, 0.92, 0.13)]:
        ca, sa = math.cos(ang), math.sin(ang)
        add_spline_tube(
            bm_trunk,
            [
                (Vector((ca * 0.18, sa * 0.18, 0.48)), r0),
                (Vector((ca * reach * 0.55 + sa * 0.14, sa * reach * 0.55 - ca * 0.14, 0.16)), r0 * 0.62),
                (Vector((ca * reach, sa * reach, 0.0)), 0.032),
            ],
            sides=4, subdiv=1, u_tiles=1.0, v_range=(0.20, 0.02), cap_end=True,
        )

    pine_limbs = [
        (Vector((0.46, -0.06, 2.05)), Vector((1.25, -0.38, 2.28)), Vector((1.82, -0.56, 2.52)), 0.135),
        (Vector((-0.12, -0.14, 2.95)), Vector((-1.12, -0.48, 3.08)), Vector((-1.78, -0.62, 3.35)), 0.120),
        (Vector((-0.34, 0.06, 3.72)), Vector((-1.02, 1.02, 3.88)), Vector((-1.52, 1.48, 4.12)), 0.105),
        (Vector((-0.24, 0.14, 4.45)), Vector((0.74, 0.92, 4.68)), Vector((1.35, 1.24, 4.92)), 0.095),
        (Vector((0.08, 0.12, 5.22)), Vector((0.78, -0.36, 5.45)), Vector((1.28, -0.52, 5.65)), 0.080),
    ]
    for ps, pm, pe, rs in pine_limbs:
        add_spline_tube(bm_trunk, [(ps, rs), (pm, rs * 0.65), (pe, rs * 0.35)], sides=4, subdiv=2, u_tiles=1.0, v_range=(0.28, 0.96), cap_end=True)

    obj_trunk = finalize_mesh_object("Pine_Trunk", bm_trunk, mat_bark)

    # 2. 8 sculptural Niwaki tamamono horizontal cloud-pads
    bm_canopy = bmesh.new()
    normal_clusters: list[tuple[bmesh.types.BMVert, Vector]] = []
    pine_pads = [
        (Vector((1.80, -0.56, 2.82)), Vector((1.10, 0.98, 0.44)), (0.02, -0.03, 0.4), 201),
        (Vector((-1.76, -0.60, 3.62)), Vector((1.08, 0.96, 0.42)), (-0.03, 0.04, 1.5), 202),
        (Vector((-1.50, 1.45, 4.38)), Vector((1.04, 0.94, 0.42)), (0.04, 0.03, 2.7), 203),
        (Vector((1.32, 1.22, 5.18)), Vector((1.00, 0.90, 0.40)), (0.03, -0.02, 3.8), 204),
        (Vector((1.24, -0.50, 5.82)), Vector((0.94, 0.84, 0.38)), (-0.02, -0.03, 5.0), 205),
        (Vector((-0.58, 0.18, 5.42)), Vector((1.02, 0.92, 0.42)), (0.02, 0.04, 0.9), 206),
        (Vector((0.24, 0.06, 6.22)), Vector((1.20, 1.08, 0.48)), (0.01, -0.02, 2.1), 207),
        (Vector((-0.15, -0.12, 6.48)), Vector((0.88, 0.80, 0.36)), (-0.02, 0.02, 4.4), 208),
    ]
    for c_pos, c_rad, c_tilt, c_seed in pine_pads:
        add_cloud_cushion(
            bm_canopy,
            center=c_pos,
            radii=c_rad,
            segments=10,
            lobe_freq=6,
            lobe_amp=0.14,
            flat_bottom=0.68,
            tilt_euler=c_tilt,
            seed=c_seed,
            top_tint=(1.00, 1.00, 0.92),
            bot_tint=(0.56, 0.66, 0.68),
            normal_clusters=normal_clusters,
        )

    obj_canopy = finalize_mesh_object("Pine_Needle_Canopy", bm_canopy, mat_canopy, normal_clusters=normal_clusters, blend_weight=0.62)

    # 3. Crisp radiating pine-needle starburst crests anchored solidly into pad surfaces (never floating!)
    bm_tufts = bmesh.new()
    uv_t = _ensure_uv(bm_tufts)
    rng_t = random.Random(777)
    for idx, (c_pos, c_rad, _, _) in enumerate(pine_pads):
        for sub in range(2):
            ang = idx * 1.35 + sub * math.pi + rng_t.uniform(-0.25, 0.25)
            # Anchor inside top edge of pad so needles spike directly out of the cloud pad
            base_p = c_pos + Vector((math.cos(ang) * c_rad.x * 0.48, math.sin(ang) * c_rad.y * 0.48, c_rad.z * 0.16))
            out = Vector((math.cos(ang), math.sin(ang), 0.42)).normalized()
            side = Vector((-math.sin(ang), math.cos(ang), 0.0)).normalized()
            w = 0.78
            h = 0.62
            p0 = base_p - side * (w * 0.5)
            p1 = base_p + side * (w * 0.5)
            p2 = base_p + out * h + side * (w * 0.5)
            p3 = base_p + out * h - side * (w * 0.5)
            va, vb, vc, vd = [bm_tufts.verts.new(p) for p in (p0, p1, p2, p3)]
            f = bm_tufts.faces.new((va, vb, vc, vd))
            f.smooth = True
            col_i = (idx + sub) % 2
            row_i = ((idx + sub) // 2) % 2
            u0, u1 = col_i * 0.5, (col_i + 1) * 0.5
            v0, v1 = row_i * 0.5, (row_i + 1) * 0.5
            for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                loop[uv_t].uv = uv

    obj_tufts = finalize_mesh_object("Pine_Needle_Tufts", bm_tufts, mat_tufts)

    all_objs = [obj_trunk, obj_canopy, obj_tufts]
    ground_scene_to_z0(all_objs)

    out_path = MODELS_DIR / "tree_pine.glb"
    _export_tree_glb(
        out_path,
        opaque_mats={"Mat_Pine_Bark", "Mat_Pine_Canopy_Cloud"},
        mask_mats={"Mat_Pine_Tufts_Mask"},
    )
    return out_path


# ---------------------------------------------------------------------------
# Tree 4: Bamboo (竹林) — Kyoto Arashiyama Bamboo Grove
# ---------------------------------------------------------------------------

def _add_segmented_bamboo_culm(
    bm: bmesh.types.BMesh,
    base_pos: Vector,
    lean_dir: Vector,
    height: float,
    base_radius: float,
    internode_len: float = 0.84,
    sides: int = 4,
    culm_tint: tuple[float, float, float] = (1.0, 1.0, 1.0),
) -> list[tuple[Vector, Vector]]:
    uv_layer = _ensure_uv(bm)
    vcol_layer = _ensure_vcol(bm)
    n_seg = max(5, int(round(height / internode_len)))

    def _eval_spine(z_frac: float) -> tuple[Vector, Vector, float]:
        z = z_frac * height
        curve = (z_frac ** 1.60) * (0.16 + height * 0.032)
        pos = base_pos + lean_dir * curve + Vector((0.0, 0.0, z))
        dz = 0.02
        zf2 = min(1.0, z_frac + dz)
        c2 = (zf2 ** 1.60) * (0.16 + height * 0.032)
        p2 = base_pos + lean_dir * c2 + Vector((0.0, 0.0, zf2 * height))
        tang = (p2 - pos).normalized() if (p2 - pos).length > 1e-5 else Vector((0.0, 0.0, 1.0))
        rad = base_radius * (1.0 - 0.42 * (z_frac ** 1.25))
        return pos, tang, rad

    def _make_ring(pos: Vector, tang: Vector, rad: float) -> list[bmesh.types.BMVert]:
        ref = Vector((1.0, 0.0, 0.0)) if abs(tang.x) < 0.85 else Vector((0.0, 1.0, 0.0))
        nrm = tang.cross(ref).normalized()
        bnm = tang.cross(nrm).normalized()
        verts = []
        for s in range(sides):
            ang = (s / float(sides)) * math.tau + 0.35
            verts.append(bm.verts.new(pos + (nrm * math.cos(ang) + bnm * math.sin(ang)) * rad))
        return verts

    def _bridge_rings(r0: list[bmesh.types.BMVert], r1: list[bmesh.types.BMVert], v0: float, v1: float):
        for s in range(sides):
            sn = (s + 1) % sides
            u0 = s / float(sides)
            u1 = (s + 1) / float(sides)
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            f.smooth = True
            for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                loop[uv_layer].uv = uv
                loop[vcol_layer] = (culm_tint[0], culm_tint[1], culm_tint[2], 1.0)

    node_anchors: list[tuple[Vector, Vector]] = []
    p0, t0, r_start = _eval_spine(0.0)
    prev_ring = _make_ring(p0, t0, r_start)

    for seg_i in range(n_seg):
        zf_top = (seg_i + 1) / float(n_seg)

        if seg_i < n_seg - 1:
            zf_ridge = zf_top - (0.032 / height)
            p_ridge, t_ridge, r_ridge = _eval_spine(zf_ridge)
            ring_ridge = _make_ring(p_ridge, t_ridge, r_ridge * 1.24)
            _bridge_rings(prev_ring, ring_ridge, 0.04, 0.94)

            p_next, t_next, r_next = _eval_spine(zf_top)
            ring_next = _make_ring(p_next, t_next, r_next * 0.98)
            _bridge_rings(ring_ridge, ring_next, 0.94, 1.00)

            prev_ring = ring_next
            if zf_top >= 0.56:
                node_anchors.append((p_next, t_next))
        else:
            p_end, t_end, r_end = _eval_spine(1.0)
            ring_end = _make_ring(p_end, t_end, max(r_end * 0.45, 0.012))
            _bridge_rings(prev_ring, ring_end, 0.04, 0.88)
            node_anchors.append((p_end, t_end))

    return node_anchors


def build_tree_bamboo() -> Path:
    reset_scene()
    img_culm = paint_bamboo_culm(512)
    img_leaves = paint_bamboo_leaves(1024)

    mat_culm = make_tree_material("Mat_Bamboo_Culm", img_culm, roughness=0.52, alpha_mask=False, use_vertex_color=True)
    mat_leaves = make_tree_material("Mat_Bamboo_Leaves_Mask", img_leaves, roughness=0.68, alpha_mask=True, use_vertex_color=False)

    bm_culms = bmesh.new()
    uv_c = _ensure_uv(bm_culms)
    vc_c = _ensure_vcol(bm_culms)

    # Organic scalloped mossy earth hummock hugging the culm clump (not a big flat octagon!)
    mound_segs = 10
    m_top = bm_culms.verts.new(Vector((0.0, 0.0, 0.22)))
    m_mid = []
    m_bot = []
    for s in range(mound_segs):
        ang = s * math.tau / mound_segs
        lobe = 1.0 + 0.14 * math.sin(ang * 3.0 + 0.6)
        m_mid.append(bm_culms.verts.new(Vector((math.cos(ang) * 0.44 * lobe, math.sin(ang) * 0.44 * lobe, 0.13))))
        m_bot.append(bm_culms.verts.new(Vector((math.cos(ang) * 0.68 * lobe, math.sin(ang) * 0.68 * lobe, 0.00))))
    moss_top = (0.46, 0.62, 0.36, 1.0)
    moss_edge = (0.28, 0.38, 0.22, 1.0)
    for s in range(mound_segs):
        sn = (s + 1) % mound_segs
        f1 = bm_culms.faces.new((m_mid[s], m_mid[sn], m_top))
        f2 = bm_culms.faces.new((m_bot[s], m_bot[sn], m_mid[sn], m_mid[s]))
        f1.smooth = True
        f2.smooth = True
        for loop in f1.loops:
            loop[uv_c].uv = (0.5, 0.45)
            loop[vc_c] = moss_top
        for loop in f2.loops:
            loop[uv_c].uv = (0.5, 0.45)
            loop[vc_c] = moss_top if loop.vert.co.z > 0.05 else moss_edge

    # 10 gracefully curving slender bamboo culms (4.6m to 7.4m, base diameters 0.06m-0.11m)
    rng_b = random.Random(888)
    culm_specs = [
        (0.00, 0.04, 7.40, 0.054, 0.45, (1.00, 1.00, 0.96)),
        (-0.22, 0.16, 6.95, 0.050, 2.35, (0.94, 1.00, 0.94)),
        (0.26, -0.12, 6.80, 0.048, -0.55, (1.00, 0.99, 0.94)),
        (-0.15, -0.24, 6.45, 0.046, -2.10, (0.88, 0.98, 0.92)),
        (0.16, 0.26, 6.20, 0.045, 1.15, (0.96, 1.00, 0.94)),
        (0.40, 0.08, 5.85, 0.042, 0.18, (0.95, 1.00, 0.92)),
        (-0.42, -0.04, 5.55, 0.040, 3.05, (0.90, 0.96, 0.90)),
        (0.08, -0.40, 5.25, 0.038, -1.45, (0.98, 1.00, 0.94)),
        (-0.30, 0.34, 4.95, 0.035, 2.05, (0.86, 0.96, 0.88)),
        (0.35, -0.32, 4.60, 0.032, -0.78, (0.96, 1.00, 0.92)),
    ]

    all_node_anchors: list[tuple[Vector, Vector]] = []
    for cx, cy, h, rad, lang, tint in culm_specs:
        lean = Vector((math.cos(lang), math.sin(lang), 0.0))
        anchors = _add_segmented_bamboo_culm(
            bm_culms,
            base_pos=Vector((cx, cy, 0.08)),
            lean_dir=lean,
            height=h - 0.08,
            base_radius=rad,
            internode_len=0.78,
            sides=4,
            culm_tint=tint,
        )
        all_node_anchors.extend(anchors)

    obj_culms = finalize_mesh_object("Bamboo_Culms", bm_culms, mat_culm)

    # 2. Lush feathery bamboo leaf sprays fanning left-to-right from each upper node
    bm_leaves = bmesh.new()
    uv_l = _ensure_uv(bm_leaves)
    for idx, (n_pos, _) in enumerate(all_node_anchors):
        n_sprays = 2
        base_az = idx * 2.15 + rng_b.uniform(-0.3, 0.3)
        for s_i in range(n_sprays):
            az = base_az + s_i * math.pi + rng_b.uniform(-0.4, 0.4)
            out = Vector((math.cos(az), math.sin(az), 0.0))
            side = Vector((-math.sin(az), math.cos(az), 0.0))
            spray_len = rng_b.uniform(0.76, 1.06)
            spray_wid = rng_b.uniform(0.68, 0.92)
            # Gentle upward rise at base then graceful downward weep at tip
            p0 = n_pos + out * 0.01
            p1 = n_pos + out * (spray_len * 0.50) + Vector((0.0, 0.0, 0.14))
            p2 = n_pos + out * spray_len + Vector((0.0, 0.0, -0.24))

            tilt_z = side * (spray_wid * 0.5) + Vector((0.0, 0.0, -0.06))
            v0l = bm_leaves.verts.new(p0 - side * (spray_wid * 0.36))
            v0r = bm_leaves.verts.new(p0 + side * (spray_wid * 0.36))
            v1l = bm_leaves.verts.new(p1 - tilt_z)
            v1r = bm_leaves.verts.new(p1 + tilt_z)
            v2l = bm_leaves.verts.new(p2 - tilt_z * 0.92)
            v2r = bm_leaves.verts.new(p2 + tilt_z * 0.92)

            f1 = bm_leaves.faces.new((v0l, v0r, v1r, v1l))
            f2 = bm_leaves.faces.new((v1l, v1r, v2r, v2l))

            # Map U along spray length (u_a -> u_b) and V across spray width (v_a..v_b)!
            q_i = (idx + s_i) % 4
            u_base = (q_i % 2) * 0.5
            v_base = (q_i // 2) * 0.5
            ua, um, ub = u_base + 0.02, u_base + 0.25, u_base + 0.49
            va, vb = v_base + 0.02, v_base + 0.48

            for loop, uv in zip(f1.loops, [(ua, va), (ua, vb), (um, vb), (um, va)]):
                loop[uv_l].uv = uv
            for loop, uv in zip(f2.loops, [(um, va), (um, vb), (ub, vb), (ub, va)]):
                loop[uv_l].uv = uv
            f1.smooth = True
            f2.smooth = True

    obj_leaves = finalize_mesh_object("Bamboo_Leaves_Canopy", bm_leaves, mat_leaves)

    all_objs = [obj_culms, obj_leaves]
    ground_scene_to_z0(all_objs)

    out_path = MODELS_DIR / "tree_bamboo.glb"
    _export_tree_glb(
        out_path,
        opaque_mats={"Mat_Bamboo_Culm"},
        mask_mats={"Mat_Bamboo_Leaves_Mask"},
    )
    return out_path


# ---------------------------------------------------------------------------
# GLB Export + Exact Material Patching
# ---------------------------------------------------------------------------

def _export_tree_glb(out_path: Path, opaque_mats: set[str], mask_mats: set[str]):
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_keep_originals=False,
        export_image_format="WEBP",
        export_image_quality=88,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_animations=False,
    )

    raw = out_path.read_bytes()
    magic, version, _ = struct.unpack_from("<III", raw, 0)
    assert magic == 0x46546C67, f"Invalid GLB magic in {out_path}"
    json_len, json_type = struct.unpack_from("<II", raw, 12)
    assert json_type == 0x4E4F534A, f"Invalid JSON chunk in {out_path}"
    json_start = 20
    json_end = json_start + json_len
    gltf = json.loads(raw[json_start:json_end].decode("utf-8"))

    for mat in gltf.get("materials", []):
        mname = mat.get("name", "")
        if mname in mask_mats:
            mat["alphaMode"] = "MASK"
            mat["alphaCutoff"] = 0.4
            mat["doubleSided"] = True
        elif mname in opaque_mats:
            mat["alphaMode"] = "OPAQUE"
            mat.pop("alphaCutoff", None)

    rest = raw[json_end:]
    new_json = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    new_json += b" " * ((4 - len(new_json) % 4) % 4)
    new_total = 12 + 8 + len(new_json) + len(rest)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", magic, version, new_total))
        f.write(struct.pack("<II", len(new_json), 0x4E4F534A))
        f.write(new_json)
        f.write(rest)

    print(f"EXPORTED {out_path.name} ({out_path.stat().st_size / 1024:.1f} KB)")


def main():
    build_tree_sakura()
    build_tree_maple()
    build_tree_pine()
    build_tree_bamboo()


if __name__ == "__main__":
    main()
