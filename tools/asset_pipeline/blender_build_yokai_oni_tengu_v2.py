"""
Blender 5.3 Museum-Grade Yokai Rebuilder v2 (Kunitsu-Gami x Okami Quality)
Rebuilds TWO richly detailed Japanese folklore Yokai Demon GLBs:
  1. game/public/assets/models/yokai_oni.glb   (Crimson Demon Oni Warlord, ~2.35m tall)
  2. game/public/assets/models/yokai_tengu.glb (Winged Dai-Tengu Storm Warrior, ~2.05m tall, ~2.6m wingspan)

Features:
  - Sculpted anatomical musculature via Voxel-Remeshed organic muscle masses (zero blobby primitives)
  - 1024x1024 painted sumi-e PBR textures (Albedo + Sobel Normal + Roughness + Emissive accents)
  - Layered Edo-period samurai armor (4-tier sode with crimson odoshi lacing, kote, suneate, kusazuri),
    draped tiger-pelt waist wrap & braided shimenawa rope, prayer beads (juzu) & golden skull medallions,
    colossal octagonal iron-studded kanabo with glowing ember cracks, 3-layer sculpted raven wings,
    yamabushi kimono/hakama, 6 fluffy yuigesa pom-poms, ofuda scrolls, tengu-geta, katana, 7-leaf Ha-Uchiwa fan
  - Exact coordinate convention: Blender -Y -> Three.js +Z forward, +Z up, feet at Z = 0
  - Exact 5 animation clips: Idle, Walk, Run, Attack, Death (NLA tracks, WebP quality 88)
"""

import math
import os
import sys
import tempfile
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix

WORKSPACE_DIR = r"c:\Users\tagir\OneDrive\Desktop\AOE-like strategy game"
OUT_DIR = os.path.join(WORKSPACE_DIR, "game", "public", "assets", "models")
SCRATCH_DIR = r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch"
ONI_PREVIEW_OUT = os.path.join(SCRATCH_DIR, "yokai_oni_v2_preview.png")
TENGU_PREVIEW_OUT = os.path.join(SCRATCH_DIR, "yokai_tengu_v2_preview.png")
FPS = 24


# ==============================================================================
# 1. MATH, EASING & SPLINE UTILITIES
# ==============================================================================

def clamp01(x):
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def smoothstep(x):
    x = clamp01(x)
    return x * x * (3.0 - 2.0 * x)


def smootherstep(x):
    x = clamp01(x)
    return x * x * x * (x * (x * 6.0 - 15.0) + 10.0)


def ease_out_cubic(x):
    x = clamp01(x)
    return 1.0 - (1.0 - x) ** 3


def ease_in_cubic(x):
    x = clamp01(x)
    return x ** 3


def asym_breath(t):
    t = t % 1.0
    if t < 0.38:
        return smootherstep(t / 0.38)
    if t < 0.48:
        return 1.0 - 0.04 * smoothstep((t - 0.38) / 0.10)
    if t < 0.92:
        return 0.96 * (1.0 - smootherstep((t - 0.48) / 0.44))
    return 0.0


def catmull_rom(points, samples_per_seg=4):
    if len(points) < 2:
        return points
    is_tuple = isinstance(points[0], tuple)
    pts = [Vector(p[0]) if is_tuple else Vector(p) for p in points]
    rads = [float(p[1]) if is_tuple else 1.0 for p in points]
    ext_p = [pts[0] + (pts[0] - pts[1])] + pts + [pts[-1] + (pts[-1] - pts[-2])]
    ext_r = [rads[0]] + rads + [rads[-1]]
    out = []
    n = len(pts) - 1
    for i in range(n):
        p0, p1, p2, p3 = ext_p[i], ext_p[i + 1], ext_p[i + 2], ext_p[i + 3]
        r0, r1, r2, r3 = ext_r[i], ext_r[i + 1], ext_r[i + 2], ext_r[i + 3]
        steps = samples_per_seg if i < n - 1 else samples_per_seg + 1
        for s in range(steps):
            t = s / float(samples_per_seg)
            t2, t3 = t * t, t * t * t
            pos = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            rad = max(
                0.0015,
                0.5 * (
                    (2.0 * r1)
                    + (-r0 + r2) * t
                    + (2.0 * r0 - 5.0 * r1 + 4.0 * r2 - r3) * t2
                    + (-r0 + 3.0 * r1 - 3.0 * r2 + r3) * t3
                ),
            )
            out.append((pos, rad) if is_tuple else pos)
    return out


# ==============================================================================
# 2. 1024x1024 PAINTED SUMI-E PBR TEXTURE ENGINE (SAFE PNG PACKING)
# ==============================================================================

def _hash_noise(gx, gy, seed=0):
    n = np.sin(gx * 127.1 + gy * 311.7 + seed * 74.7) * 43758.5453123
    return n - np.floor(n)


def fbm2d(u, v, octaves=4, freq=6.0, seed=0):
    acc = np.zeros_like(u, dtype=np.float32)
    amp = 0.5
    norm = 0.0
    f = freq
    for o in range(octaves):
        x = u * f
        y = v * f
        xi = np.floor(x)
        yi = np.floor(y)
        xf = x - xi
        yf = y - yi
        sx = xf * xf * (3.0 - 2.0 * xf)
        sy = yf * yf * (3.0 - 2.0 * yf)
        ix0 = np.mod(xi, f)
        iy0 = np.mod(yi, f)
        ix1 = np.mod(xi + 1.0, f)
        iy1 = np.mod(yi + 1.0, f)
        v00 = _hash_noise(ix0, iy0, seed + o * 17)
        v10 = _hash_noise(ix1, iy0, seed + o * 17)
        v01 = _hash_noise(ix0, iy1, seed + o * 17)
        v11 = _hash_noise(ix1, iy1, seed + o * 17)
        nx0 = v00 * (1.0 - sx) + v10 * sx
        nx1 = v01 * (1.0 - sx) + v11 * sx
        acc += (nx0 * (1.0 - sy) + nx1 * sy) * amp
        norm += amp
        amp *= 0.5
        f *= 2.0
    return acc / max(norm, 1e-6)


def height_to_normal(h, strength=3.2):
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nz = np.ones_like(h, dtype=np.float32)
    nx = -gx
    ny = -gy
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1)
    return np.clip(rgb, 0.0, 1.0).astype(np.float32)


def pack_image_safe(name, rgb_or_rgba, is_non_color=False):
    h, w = rgb_or_rgba.shape[:2]
    if rgb_or_rgba.shape[2] == 3:
        rgba = np.concatenate([rgb_or_rgba, np.ones((h, w, 1), dtype=np.float32)], axis=-1)
    else:
        rgba = rgb_or_rgba
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.file_format = 'PNG'
    if is_non_color:
        img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel())
    img.update()
    tmp_path = os.path.join(tempfile.gettempdir(), f"yokai_v2_{name}.png")
    img.filepath_raw = tmp_path
    img.save()
    bpy.data.images.remove(img)
    loaded = bpy.data.images.load(tmp_path)
    loaded.name = name
    if is_non_color:
        loaded.colorspace_settings.name = 'Non-Color'
    loaded.pack()
    try:
        os.remove(tmp_path)
    except OSError:
        pass
    return loaded


def make_pbr_mat(name, alb_rgb, height_map, rough_map, metallic=0.0, normal_strength=1.2,
                 emissive_rgb=None, emission_strength=0.0, double_sided=False):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.42
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")

    t_alb = nt.nodes.new("ShaderNodeTexImage")
    t_alb.image = pack_image_safe(f"{name}_Alb", alb_rgb, is_non_color=False)
    nt.links.new(tex_coord.outputs["UV"], t_alb.inputs["Vector"])
    nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])

    t_rgh = nt.nodes.new("ShaderNodeTexImage")
    r_3 = np.stack([rough_map, rough_map, rough_map], axis=-1) if rough_map.ndim == 2 else rough_map
    t_rgh.image = pack_image_safe(f"{name}_Rgh", r_3, is_non_color=True)
    nt.links.new(tex_coord.outputs["UV"], t_rgh.inputs["Vector"])
    nt.links.new(t_rgh.outputs["Color"], bsdf.inputs["Roughness"])

    if height_map is not None and normal_strength > 0.0:
        nrm_rgb = height_to_normal(height_map, strength=3.6)
        t_nrm = nt.nodes.new("ShaderNodeTexImage")
        t_nrm.image = pack_image_safe(f"{name}_Nrm", nrm_rgb, is_non_color=True)
        n_map = nt.nodes.new("ShaderNodeNormalMap")
        n_map.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_coord.outputs["UV"], t_nrm.inputs["Vector"])
        nt.links.new(t_nrm.outputs["Color"], n_map.inputs["Color"])
        nt.links.new(n_map.outputs["Normal"], bsdf.inputs["Normal"])

    if emissive_rgb is not None and emission_strength > 0.0:
        if isinstance(emissive_rgb, np.ndarray):
            t_em = nt.nodes.new("ShaderNodeTexImage")
            t_em.image = pack_image_safe(f"{name}_Em", emissive_rgb, is_non_color=False)
            nt.links.new(tex_coord.outputs["UV"], t_em.inputs["Vector"])
            nt.links.new(t_em.outputs["Color"], bsdf.inputs["Emission Color"])
        else:
            bsdf.inputs["Emission Color"].default_value = (*emissive_rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    return mat


def make_solid_mat(name, rgba, rough=0.35, metal=0.0, emissive=None, em_str=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emissive and em_str > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
        bsdf.inputs["Emission Strength"].default_value = em_str
    return mat


def build_uv_grid(size=1024):
    lin = np.linspace(0.0, 1.0, size, endpoint=False, dtype=np.float32)
    u, v = np.meshgrid(lin, lin)
    return u, v


def generate_oni_materials():
    """1024x1024 Edo Crimson Oni PBR Materials."""
    u, v = build_uv_grid(1024)
    mats = {}

    # 1. Crimson-Vermilion Demon Skin + Sumi-e Muscle/Vein Shading + Crisp Symmetrical Chest Irezumi Tattoos
    n1 = fbm2d(u, v, octaves=5, freq=8.0, seed=11)
    n2 = fbm2d(u * 2.0, v * 1.5, octaves=4, freq=18.0, seed=23)
    vein_warp = fbm2d(u, v, octaves=4, freq=6.0, seed=29)
    veins = np.clip((1.0 - np.abs(np.sin((u * 14.0 + vein_warp * 2.5) * math.pi))) ** 12 * n2, 0.0, 1.0)

    # Clean symmetrical Edo wave/cloud Irezumi spirals on shoulders & outer pectorals (leaving sternum clean!)
    dx_chest = np.abs(u - 0.50)
    shoulder_band = np.exp(-((dx_chest - 0.115) / 0.065) ** 4) * np.exp(-((v - 0.67) / 0.075) ** 4)
    # Concentric swirling Edo wind/wave rings
    ang_w = np.arctan2(v - 0.67, dx_chest - 0.115)
    rad_w = np.sqrt(((dx_chest - 0.115) * 1.1) ** 2 + (v - 0.67) ** 2)
    spiral_line = np.exp(-((np.sin(rad_w * 95.0 + ang_w * 2.0) - 0.65) / 0.24) ** 2)
    border_ring = np.exp(-((rad_w - 0.062) / 0.008) ** 2)
    irezumi = np.clip(shoulder_band * np.maximum(spiral_line, border_ring) * 1.15, 0.0, 0.90)

    # Sumi-e battle scar across left pec
    scar = np.exp(-(((u - 0.55) * 2.4 + (v - 0.64) * 1.8) / 0.012) ** 2) * np.exp(-((u - 0.55) / 0.04) ** 2) * 0.45

    r = np.clip(0.58 + 0.18 * n1 - 0.08 * veins - 0.46 * irezumi + 0.16 * scar, 0.05, 0.92)
    g = np.clip(0.082 + 0.048 * n1 - 0.025 * veins - 0.045 * irezumi + 0.10 * scar, 0.02, 0.55)
    b = np.clip(0.068 + 0.036 * n2 - 0.02 * veins + 0.01 * irezumi + 0.09 * scar, 0.02, 0.45)
    oni_h = np.clip(n1 * 0.42 + n2 * 0.25 + veins * 0.30 - scar * 0.32, 0.0, 1.0)
    oni_r = np.clip(0.45 + 0.24 * (1.0 - n1) - 0.09 * veins + 0.14 * irezumi, 0.24, 0.80)
    mats["oni_skin"] = make_pbr_mat("Mat_OniSkin_V2", np.stack([r, g, b], axis=-1), oni_h, oni_r, normal_strength=1.2)

    # 2. Draped Tiger-Pelt Waist Wrap (Torakawa)
    fur = fbm2d(u * 4.0, v * 12.0, octaves=5, freq=14.0, seed=31)
    warp = fbm2d(u, v, octaves=4, freq=5.0, seed=37)
    stripe_w = np.sin((v * 8.5 + warp * 2.1 + np.sin(u * math.tau * 3.0) * 0.35) * math.tau)
    stripe = np.clip((stripe_w - 0.42) * 5.6, 0.0, 1.0)
    strand = fbm2d(u * 10.0, v * 2.5, octaves=3, freq=26.0, seed=41)
    tr = (0.78 + 0.15 * fur - 0.11 * strand) * (1.0 - stripe * 0.92) + 0.04 * stripe
    tg = (0.45 + 0.13 * fur - 0.08 * strand) * (1.0 - stripe * 0.92) + 0.03 * stripe
    tb = (0.11 + 0.06 * fur) * (1.0 - stripe * 0.88) + 0.03 * stripe
    mats["oni_tiger"] = make_pbr_mat(
        "Mat_OniTiger_V2", np.stack([tr, tg, tb], axis=-1),
        strand * 0.65 + fur * 0.35 - stripe * 0.10,
        np.clip(0.72 + 0.20 * strand, 0.56, 0.95), normal_strength=1.45,
    )

    # 3. Black-and-Gold Lacquered O-Yoroi Armor with Crimson Silk Lacing (Odoshi)
    plate_row = np.mod(v * 5.0, 1.0)
    lacing = ((np.mod(u * 20.0, 1.0) < 0.26) & (plate_row > 0.22) & (plate_row < 0.78)).astype(np.float32)
    gold_trim = ((plate_row > 0.86) | (plate_row < 0.06)).astype(np.float32)
    groove = ((plate_row >= 0.06) & (plate_row < 0.13)).astype(np.float32)
    wear = fbm2d(u, v, octaves=4, freq=12.0, seed=53)
    ar = (0.065 + 0.04 * wear) * (1.0 - lacing - gold_trim) + 0.74 * lacing + 0.86 * gold_trim
    ag = (0.055 + 0.03 * wear) * (1.0 - lacing - gold_trim) + 0.09 * lacing + 0.62 * gold_trim
    ab = (0.065 + 0.03 * wear) * (1.0 - lacing - gold_trim) + 0.06 * lacing + 0.14 * gold_trim
    ar *= (1.0 - 0.65 * groove); ag *= (1.0 - 0.65 * groove); ab *= (1.0 - 0.65 * groove)
    mats["lacquer_black_gold"] = make_pbr_mat(
        "Mat_OniLacquer_V2", np.stack([ar, ag, ab], axis=-1),
        (1.0 - groove) * 0.55 + lacing * 0.35 + gold_trim * 0.20 + wear * 0.10,
        np.clip(0.22 + 0.20 * wear + lacing * 0.50 - gold_trim * 0.08, 0.14, 0.82),
        metallic=0.34, normal_strength=1.45,
    )

    # 4. Hammered Blackened Iron (Kanabo & Kote)
    ham = fbm2d(u, v, octaves=5, freq=16.0, seed=61)
    scratch = fbm2d(u * 5.0, v * 2.0, octaves=3, freq=24.0, seed=67)
    ir = 0.13 + 0.14 * ham + 0.08 * scratch
    ig = 0.12 + 0.13 * ham + 0.07 * scratch
    ib = 0.14 + 0.14 * ham + 0.08 * scratch
    mats["kanabo_iron"] = make_pbr_mat(
        "Mat_KanaboIron_V2", np.stack([ir, ig, ib], axis=-1),
        ham * 0.65 + scratch * 0.35, np.clip(0.28 + 0.34 * (1.0 - ham), 0.16, 0.68),
        metallic=0.86, normal_strength=1.5,
    )

    # 5. Kanabo Ember Tip Iron (molten ember cracks near tip)
    rng = np.random.default_rng(77)
    px = rng.uniform(0.0, 1.0, 18).astype(np.float32)
    py = rng.uniform(0.0, 1.0, 18).astype(np.float32)
    dx = np.minimum(np.abs(u[:, :, None] - px[None, None, :]), 1.0 - np.abs(u[:, :, None] - px[None, None, :]))
    dy = np.minimum(np.abs(v[:, :, None] - py[None, None, :]), 1.0 - np.abs(v[:, :, None] - py[None, None, :]))
    dist_s = np.sort(np.sqrt(dx * dx + dy * dy) + 0.02 * np.sin(u[:, :, None] * 18.0 + v[:, :, None] * 14.0), axis=2)
    edge_d = dist_s[:, :, 1] - dist_s[:, :, 0]
    tip_heat = np.clip((v - 0.15) * 1.35, 0.0, 1.0)
    crack = np.exp(-(edge_d / 0.011) ** 2) * tip_heat
    core = np.exp(-(edge_d / 0.0045) ** 2) * tip_heat
    er = np.clip(ir + crack * 0.85 + core * 0.25, 0.0, 1.0)
    eg = np.clip(ig + crack * 0.22 + core * 0.45, 0.0, 1.0)
    eb = np.clip(ib + crack * 0.02 + core * 0.06, 0.0, 1.0)
    em_rgb = np.stack([np.clip(crack * 0.95 + core * 0.30, 0, 1), np.clip(crack * 0.24 + core * 0.50, 0, 1), np.clip(crack * 0.02, 0, 1)], axis=-1)
    mats["kanabo_ember"] = make_pbr_mat(
        "Mat_KanaboEmber_V2", np.stack([er, eg, eb], axis=-1),
        ham * 0.65 - crack * 0.55, np.clip(0.30 + 0.30 * (1.0 - ham), 0.18, 0.72),
        metallic=0.72, normal_strength=1.45, emissive_rgb=em_rgb, emission_strength=2.8,
    )

    # 6. Gnarled Ringed Ivory-Gold Horn & Tusks
    ridge = np.sin(v * 34.0 * math.pi) * 0.5 + 0.5
    grain = fbm2d(u * 8.0, v * 1.5, octaves=4, freq=14.0, seed=71)
    tip_t = np.clip(v ** 0.78, 0.0, 1.0)
    hr = 0.28 + 0.64 * tip_t + 0.06 * grain - 0.09 * ridge * (1.0 - tip_t * 0.55)
    hg = 0.20 + 0.58 * tip_t + 0.05 * grain - 0.08 * ridge * (1.0 - tip_t * 0.55)
    hb = 0.10 + 0.42 * tip_t + 0.04 * grain - 0.05 * ridge * (1.0 - tip_t * 0.55)
    mats["bone_horn"] = make_pbr_mat(
        "Mat_OniHorn_V2", np.stack([hr, hg, hb], axis=-1),
        ridge * 0.60 * (1.0 - tip_t * 0.45) + grain * 0.40,
        np.clip(0.58 - 0.28 * tip_t + 0.12 * grain, 0.22, 0.80), normal_strength=1.45,
    )

    # 7. Twisted Crimson-Gold Braided Shimenawa Rope Belt
    twist = np.sin((u * 18.0 + v * 18.0) * math.pi) * 0.5 + 0.5
    rope_tex = fbm2d(u * 6.0, v * 6.0, octaves=3, freq=22.0, seed=81)
    gold_strand = (np.sin((u * 18.0 - v * 18.0) * math.pi) > 0.68).astype(np.float32)
    rr = (0.58 + 0.16 * twist - 0.08 * rope_tex) * (1.0 - gold_strand) + 0.85 * gold_strand
    rg = (0.12 + 0.05 * twist - 0.04 * rope_tex) * (1.0 - gold_strand) + 0.66 * gold_strand
    rb = (0.10 + 0.04 * twist) * (1.0 - gold_strand) + 0.18 * gold_strand
    mats["shimenawa_rope"] = make_pbr_mat(
        "Mat_ShimenawaRope_V2", np.stack([rr, rg, rb], axis=-1),
        twist * 0.75 + rope_tex * 0.25, np.clip(0.76 + 0.14 * (1.0 - twist) - 0.35 * gold_strand, 0.30, 0.94),
        metallic=0.18, normal_strength=1.6,
    )

    # 8. Giant Dark Lacquered Wooden Prayer Beads (Juzu)
    wood_g = fbm2d(u * 10.0, v * 2.0, octaves=4, freq=14.0, seed=91)
    mats["juzu_wood"] = make_pbr_mat(
        "Mat_JuzuWood_V2",
        np.stack([0.16 + 0.12 * wood_g, 0.065 + 0.05 * wood_g, 0.035 + 0.03 * wood_g], axis=-1),
        wood_g, np.clip(0.26 + 0.20 * (1.0 - wood_g), 0.16, 0.52), normal_strength=1.1,
    )

    # 9. Gold, Sumi-Ink Hair, Crimson Cord, Eyes, Mouth, Claws
    gn = fbm2d(u, v, octaves=4, freq=14.0, seed=101)
    mats["gold"] = make_pbr_mat(
        "Mat_OniGold_V2", np.stack([0.88 + 0.08 * gn, 0.66 + 0.09 * gn, 0.19 + 0.05 * gn], axis=-1),
        gn, np.clip(0.20 + 0.15 * (1.0 - gn), 0.14, 0.40), metallic=0.90, normal_strength=0.9,
    )
    hstr = fbm2d(u * 16.0, v * 2.0, octaves=4, freq=22.0, seed=111)
    mats["sumi_hair"] = make_pbr_mat(
        "Mat_SumiHair_V2", np.stack([0.035 + 0.055 * hstr, 0.035 + 0.055 * hstr, 0.05 + 0.07 * hstr], axis=-1),
        hstr, np.clip(0.30 + 0.28 * (1.0 - hstr), 0.20, 0.64), normal_strength=1.4,
    )
    cn = fbm2d(u, v, octaves=4, freq=14.0, seed=121)
    mats["crimson_cord"] = make_pbr_mat(
        "Mat_CrimsonCord_V2", np.stack([0.76 + 0.12 * cn, 0.08 + 0.04 * cn, 0.06 + 0.03 * cn], axis=-1),
        cn, np.clip(0.55 + 0.22 * cn, 0.38, 0.80), normal_strength=1.0,
    )
    mats["eye_amber"] = make_solid_mat("Mat_OniEyeAmber_V2", (1.0, 0.74, 0.08, 1.0), rough=0.08, emissive=(1.0, 0.58, 0.04), em_str=3.8)
    mats["mouth_dark"] = make_solid_mat("Mat_OniMouth_V2", (0.10, 0.012, 0.012, 1.0), rough=0.55)
    mats["claw_horn"] = make_solid_mat("Mat_OniClaw_V2", (0.10, 0.06, 0.05, 1.0), rough=0.28, metal=0.15)
    return mats


def generate_tengu_materials():
    """1024x1024 Edo Dai-Tengu PBR Materials."""
    u, v = build_uv_grid(1024)
    mats = {}

    # 1. Iridescent Raven-Black & Deep Indigo-Blue Feather Texture + Fine Sobel Barb Normal Map
    quill = np.exp(-((u - 0.5) * 34.0) ** 2)
    barb_coord = np.abs(u - 0.5) * 90.0 + v * 110.0
    barbs = np.sin(barb_coord * math.pi) * 0.5 + 0.5
    fine_barbs = np.sin(barb_coord * math.pi * 2.5) * 0.5 + 0.5
    fnf = fbm2d(u * 2.0, v * 4.0, octaves=4, freq=12.0, seed=83)
    irid = np.clip(np.sin((v * 2.2 + fnf * 0.9) * math.pi), 0.0, 1.0)
    tip_sheen = np.clip((v - 0.65) * 2.5, 0.0, 1.0)
    fr = 0.035 + 0.025 * barbs + 0.12 * quill + 0.03 * tip_sheen
    fg = 0.045 + 0.030 * barbs + 0.13 * quill + 0.07 * irid + 0.04 * tip_sheen
    fb = 0.085 + 0.055 * barbs + 0.16 * quill + 0.21 * irid + 0.09 * tip_sheen
    mats["raven_feather"] = make_pbr_mat(
        "Mat_TenguRavenFeather_V2", np.stack([fr, fg, fb], axis=-1),
        barbs * 0.42 + fine_barbs * 0.20 + quill * 0.38,
        np.clip(0.30 + 0.22 * (1.0 - irid) + 0.08 * barbs, 0.18, 0.65),
        metallic=0.24, normal_strength=1.55, double_sided=True,
    )

    # 2. Yamabushi White Linen with Painted Fold Shadows & Subtle Gold Crest Trim
    weave = (np.sin(u * 260.0) * np.sin(v * 260.0)) * 0.5 + 0.5
    folds = fbm2d(u * 1.5, v * 0.8, octaves=4, freq=6.0, seed=97)
    lr = 0.86 + 0.08 * folds - 0.04 * weave
    lg = 0.82 + 0.08 * folds - 0.04 * weave
    lb = 0.74 + 0.07 * folds - 0.03 * weave
    mats["yamabushi_white"] = make_pbr_mat(
        "Mat_YamabushiWhite_V2", np.stack([lr, lg, lb], axis=-1),
        folds * 0.65 + weave * 0.35, np.clip(0.78 + 0.14 * weave, 0.65, 0.94), normal_strength=0.9,
    )

    # 3. Crimson Hakama & Yamabushi Silk (rich Edo vermilion-crimson weave + subtle gold hem border)
    cr_f = fbm2d(u * 2.0, v * 1.2, octaves=4, freq=8.0, seed=107)
    mats["yamabushi_crimson"] = make_pbr_mat(
        "Mat_YamabushiCrimson_V2",
        np.stack([0.62 + 0.12 * cr_f - 0.04 * weave, 0.065 + 0.035 * cr_f, 0.055 + 0.025 * cr_f], axis=-1),
        cr_f * 0.65 + weave * 0.35, np.clip(0.60 + 0.20 * weave, 0.46, 0.84), normal_strength=0.95,
    )

    # 4. Dark Lacquer Cuirass with Gold Trim & Crimson Odoshi
    plate_row = np.mod(v * 6.0, 1.0)
    lacing = ((np.mod(u * 20.0, 1.0) < 0.24) & (plate_row > 0.22) & (plate_row < 0.78)).astype(np.float32)
    gold_trim = (plate_row > 0.88).astype(np.float32)
    groove = (plate_row < 0.08).astype(np.float32)
    wear = fbm2d(u, v, octaves=4, freq=12.0, seed=55)
    ar = (0.060 + 0.035 * wear) * (1.0 - lacing - gold_trim) + 0.74 * lacing + 0.88 * gold_trim
    ag = (0.055 + 0.030 * wear) * (1.0 - lacing - gold_trim) + 0.10 * lacing + 0.65 * gold_trim
    ab = (0.070 + 0.035 * wear) * (1.0 - lacing - gold_trim) + 0.07 * lacing + 0.16 * gold_trim
    ar *= (1.0 - 0.6 * groove); ag *= (1.0 - 0.6 * groove); ab *= (1.0 - 0.6 * groove)
    mats["lacquer_dark"] = make_pbr_mat(
        "Mat_TenguLacquerDark_V2", np.stack([ar, ag, ab], axis=-1),
        (1.0 - groove) * 0.6 + lacing * 0.3 + gold_trim * 0.2,
        np.clip(0.20 + 0.20 * wear + lacing * 0.45, 0.14, 0.80), metallic=0.38, normal_strength=1.35,
    )

    # 4b. Clean Black Lacquer (for Tokin cap & Katana scabbard — no armor striping!)
    mats["lacquer_plain"] = make_pbr_mat(
        "Mat_TenguLacquerPlain_V2",
        np.stack([0.05 + 0.03 * wear, 0.045 + 0.025 * wear, 0.055 + 0.03 * wear], axis=-1),
        wear * 0.4, np.clip(0.18 + 0.12 * wear, 0.12, 0.36), metallic=0.25, normal_strength=0.6,
    )

    # 5. Fierce Crimson Tengu Skin
    mn = fbm2d(u, v, octaves=5, freq=10.0, seed=103)
    m2 = fbm2d(u * 2.0, v * 2.0, octaves=4, freq=18.0, seed=109)
    mats["tengu_skin"] = make_pbr_mat(
        "Mat_TenguSkin_V2",
        np.stack([0.66 + 0.15 * mn - 0.06 * m2, 0.095 + 0.045 * mn, 0.068 + 0.035 * mn], axis=-1),
        mn * 0.55 + m2 * 0.45, np.clip(0.28 + 0.18 * (1.0 - mn), 0.18, 0.50), normal_strength=0.95,
    )

    # 6. Ornate Crimson-and-Gold Ha-Uchiwa Fan Feather Leaf
    leaf_quill = np.exp(-((u - 0.5) * 24.0) ** 2)
    leaf_barbs = np.sin((np.abs(u - 0.5) * 60.0 + v * 80.0) * math.pi) * 0.5 + 0.5
    gold_edge = np.clip((v - 0.76) * 4.0, 0.0, 1.0)
    lfr = (0.72 + 0.10 * leaf_barbs) * (1.0 - gold_edge) + 0.88 * gold_edge + 0.12 * leaf_quill
    lfg = (0.10 + 0.03 * leaf_barbs) * (1.0 - gold_edge) + 0.68 * gold_edge + 0.10 * leaf_quill
    lfb = (0.08 + 0.03 * leaf_barbs) * (1.0 - gold_edge) + 0.18 * gold_edge + 0.06 * leaf_quill
    mats["fan_leaf"] = make_pbr_mat(
        "Mat_HaUchiwaLeaf_V2", np.stack([lfr, lfg, lfb], axis=-1),
        leaf_barbs * 0.55 + leaf_quill * 0.45, np.clip(0.40 + 0.16 * leaf_barbs - 0.20 * gold_edge, 0.20, 0.66),
        metallic=0.22, normal_strength=1.45, double_sided=True,
    )

    # 7. Yuigesa Fluffy Pom-Pom (creamy golden-ivory wool tufts)
    pom_n = fbm2d(u * 10.0, v * 10.0, octaves=4, freq=24.0, seed=133)
    mats["yuigesa_fluff"] = make_pbr_mat(
        "Mat_YuigesaFluff_V2",
        np.stack([0.92 - 0.12 * pom_n, 0.86 - 0.14 * pom_n, 0.70 - 0.14 * pom_n], axis=-1),
        pom_n, np.clip(0.84 + 0.12 * pom_n, 0.74, 0.96), normal_strength=1.6,
    )

    # 8. Ofuda Spirit Paper Scroll (aged washi paper + crimson cinnabar seal & vertical black kanji brushstrokes)
    kanji_col = (np.abs(u - 0.5) < 0.16)
    kanji_strokes = ((np.sin(v * 26.0 * math.pi) > 0.15) | (np.sin(u * 22.0 * math.pi) > 0.65)) & kanji_col & (v > 0.12) & (v < 0.66)
    red_seal = ((np.abs(u - 0.5) < 0.20) & (np.abs(v - 0.78) < 0.10))
    border = ((u < 0.08) | (u > 0.92) | (v < 0.04) | (v > 0.96))
    pn = fbm2d(u, v, octaves=3, freq=12.0, seed=141)
    or_ = (0.90 - 0.06 * pn) * (1.0 - kanji_strokes.astype(np.float32) * 0.88) * (1.0 - border.astype(np.float32) * 0.6)
    og_ = (0.85 - 0.06 * pn) * (1.0 - kanji_strokes.astype(np.float32) * 0.90) * (1.0 - red_seal.astype(np.float32) * 0.80) * (1.0 - border.astype(np.float32) * 0.6)
    ob_ = (0.72 - 0.05 * pn) * (1.0 - kanji_strokes.astype(np.float32) * 0.90) * (1.0 - red_seal.astype(np.float32) * 0.82) * (1.0 - border.astype(np.float32) * 0.6)
    or_ = np.where(red_seal, 0.82, or_)
    mats["ofuda_scroll"] = make_pbr_mat(
        "Mat_OfudaScroll_V2", np.stack([or_, og_, ob_], axis=-1), pn * 0.35,
        np.clip(0.84 + 0.10 * pn, 0.72, 0.96), normal_strength=0.5, double_sided=True,
    )

    # 9. Gold, Dark Hair, Lacquered Red Geta, Eyes, Mouth, Teeth
    gn = fbm2d(u, v, octaves=4, freq=14.0, seed=151)
    mats["gold"] = make_pbr_mat(
        "Mat_TenguGold_V2", np.stack([0.88 + 0.08 * gn, 0.66 + 0.09 * gn, 0.20 + 0.05 * gn], axis=-1),
        gn, np.clip(0.20 + 0.15 * (1.0 - gn), 0.14, 0.38), metallic=0.90, normal_strength=0.9,
    )
    hstr = fbm2d(u * 14.0, v * 2.0, octaves=4, freq=22.0, seed=161)
    mats["dark_hair"] = make_pbr_mat(
        "Mat_TenguHair_V2", np.stack([0.04 + 0.06 * hstr, 0.04 + 0.06 * hstr, 0.06 + 0.08 * hstr], axis=-1),
        hstr, np.clip(0.32 + 0.28 * (1.0 - hstr), 0.22, 0.65), normal_strength=1.35,
    )
    mats["lacquer_red"] = make_pbr_mat(
        "Mat_TenguLacquerRed_V2",
        np.stack([0.62 + 0.10 * gn, 0.07 + 0.04 * gn, 0.06 + 0.03 * gn], axis=-1),
        gn * 0.5, np.clip(0.22 + 0.16 * gn, 0.14, 0.42), metallic=0.22, normal_strength=0.8,
    )
    mats["eye_amber"] = make_solid_mat("Mat_TenguEyeAmber_V2", (1.0, 0.74, 0.08, 1.0), rough=0.08, emissive=(1.0, 0.62, 0.05), em_str=3.8)
    mats["mouth_dark"] = make_solid_mat("Mat_TenguMouth_V2", (0.14, 0.02, 0.02, 1.0), rough=0.55)
    mats["ivory_tooth"] = make_solid_mat("Mat_TenguTeeth_V2", (0.94, 0.90, 0.78, 1.0), rough=0.25)
    return mats


# ==============================================================================
# 3. VOXEL ANATOMY SCULPTOR & HIGH-DETAIL RIGGED MESH BUILDER
# ==============================================================================

def build_voxel_anatomy_mesh(name, parts, voxel_size=0.014, smooth_iters=7, decimate_ratio=0.08):
    bm = bmesh.new()
    for p in parts:
        kind = p.get("kind", "ellipsoid")
        if kind == "ellipsoid":
            c = Vector(p["pos"])
            r = p["r"]
            rot = p.get("rot", (0.0, 0.0, 0.0))
            m = Matrix.Translation(c) @ Euler(rot, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((r[0], r[1], r[2], 1.0))
            bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1.0, matrix=m)
        elif kind == "capsule":
            a = Vector(p["a"])
            b = Vector(p["b"])
            ra = float(p["ra"])
            rb = float(p.get("rb", ra))
            ab = b - a
            length = ab.length
            if length < 1e-4:
                continue
            mid = (a + b) * 0.5
            quat = Vector((0, 0, 1)).rotation_difference(ab.normalized())
            m_cyl = Matrix.Translation(mid) @ quat.to_matrix().to_4x4()
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=18, radius1=ra, radius2=rb, depth=length, matrix=m_cyl)
            bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=ra, matrix=Matrix.Translation(a))
            bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=rb, matrix=Matrix.Translation(b))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    raw = bpy.data.meshes.new(name + "_Raw")
    bm.to_mesh(raw)
    bm.free()

    obj = bpy.data.objects.new(name, raw)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    rem = obj.modifiers.new("VoxelRemesh", type='REMESH')
    rem.mode = 'VOXEL'
    rem.voxel_size = voxel_size
    rem.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=rem.name)

    if smooth_iters > 0:
        sm = obj.modifiers.new("Smooth", type='SMOOTH')
        sm.factor = 0.55
        sm.iterations = smooth_iters
        bpy.ops.object.modifier_apply(modifier=sm.name)

    if decimate_ratio < 0.99:
        dec = obj.modifiers.new("Decimate", type='DECIMATE')
        dec.ratio = decimate_ratio
        bpy.ops.object.modifier_apply(modifier=dec.name)

    for poly in obj.data.polygons:
        poly.use_smooth = True
    return obj


def apply_cylindrical_anatomical_uvs(mesh, max_z=2.30):
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data
    verts = mesh.vertices
    for poly in mesh.polygons:
        us, vs = [], []
        for li in poly.loop_indices:
            co = verts[mesh.loops[li].vertex_index].co
            us.append(0.5 + math.atan2(co.x, -co.y) / math.tau)
            vs.append(clamp01(co.z / max_z))
        if max(us) - min(us) > 0.5:
            us = [u + 1.0 if u < 0.5 else u for u in us]
        for li, u, v in zip(poly.loop_indices, us, vs):
            uv_layer[li].uv = (u, v)


def apply_box_uvs(mesh, scale=0.85):
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data
    verts = mesh.vertices
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            co = verts[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                uv_layer[li].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                uv_layer[li].uv = (co.y * scale, co.z * scale)
            else:
                uv_layer[li].uv = (co.x * scale, co.z * scale)


def assign_capsule_weights_gated(mesh_obj, arm_obj, bone_segments, gate_fn=None, smooth_passes=2):
    for bname, _, _, _ in bone_segments:
        if bname not in mesh_obj.vertex_groups:
            mesh_obj.vertex_groups.new(name=bname)
    vg_idx = {vg.name: vg.index for vg in mesh_obj.vertex_groups}
    segs = [(bname, vg_idx[bname], Vector(h), Vector(t), float(r)) for (bname, h, t, r) in bone_segments]

    verts = mesh_obj.data.vertices
    n_verts = len(verts)
    raw_weights = [{} for _ in range(n_verts)]

    for vi, v in enumerate(verts):
        p = v.co
        scored = []
        for bname, idx, a, b, rad in segs:
            if gate_fn is not None and not gate_fn(p, bname):
                continue
            ab = b - a
            ab_l2 = ab.length_squared
            t = max(0.0, min(1.0, (p - a).dot(ab) / ab_l2)) if ab_l2 > 1e-6 else 0.0
            proj = a + ab * t
            d = (p - proj).length / max(0.04, rad)
            w = 1.0 / (d ** 3.8 + 0.012)
            scored.append((w, idx))
        if not scored:
            scored = [(1.0, segs[0][1])]
        scored.sort(reverse=True)
        top = scored[:3]
        tot = sum(w for w, _ in top)
        raw_weights[vi] = {idx: w / tot for w, idx in top if w / tot > 0.02}

    if smooth_passes > 0:
        adj = [set() for _ in range(n_verts)]
        for e in mesh_obj.data.edges:
            adj[e.vertices[0]].add(e.vertices[1])
            adj[e.vertices[1]].add(e.vertices[0])
        for _ in range(smooth_passes):
            nxt = [{} for _ in range(n_verts)]
            for vi in range(n_verts):
                acc = {k: v * 0.55 for k, v in raw_weights[vi].items()}
                nbrs = adj[vi]
                if nbrs:
                    share = 0.45 / len(nbrs)
                    for nb in nbrs:
                        for k, w in raw_weights[nb].items():
                            acc[k] = acc.get(k, 0.0) + w * share
                top = sorted(acc.items(), key=lambda kv: -kv[1])[:3]
                tot = sum(w for _, w in top) or 1.0
                nxt[vi] = {k: w / tot for k, w in top if w / tot > 0.02}
            raw_weights = nxt

    for vi, wdict in enumerate(raw_weights):
        for idx, w in wdict.items():
            mesh_obj.vertex_groups[idx].add([vi], w, 'REPLACE')

    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new("Armature", type='ARMATURE')
    mod.object = arm_obj


class DetailMeshBuilder:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")
        self.deform_layer = self.bm.verts.layers.deform.new()
        self.materials = []
        self.mat_map = {}
        self.vg_names = []
        self.vg_map = {}

    def mat_index(self, mat):
        if mat.name not in self.mat_map:
            self.mat_map[mat.name] = len(self.materials)
            self.materials.append(mat)
        return self.mat_map[mat.name]

    def vg_index(self, bone_name):
        if bone_name not in self.vg_map:
            self.vg_map[bone_name] = len(self.vg_names)
            self.vg_names.append(bone_name)
        return self.vg_map[bone_name]

    def set_weights(self, vert, weights_dict):
        d = vert[self.deform_layer]
        total = sum(w for w in weights_dict.values() if w > 1e-4)
        if total <= 1e-6:
            return
        for bname, w in weights_dict.items():
            if w > 1e-4:
                d[self.vg_index(bname)] = w / total

    def add_loft(self, rings, mat, cap_start=True, cap_end=True, uv_u_scale=1.0, uv_v_scale=1.0, flat=False):
        m_idx = self.mat_index(mat)
        n_rings = len(rings)
        n_seg = len(rings[0][0])
        bm_rings = []
        for pts, wdict in rings:
            row = []
            for p in pts:
                v = self.bm.verts.new(p)
                self.set_weights(v, wdict)
                row.append(v)
            bm_rings.append(row)

        for r_i in range(n_rings - 1):
            v0 = (r_i / max(1, n_rings - 1)) * uv_v_scale
            v1 = ((r_i + 1) / max(1, n_rings - 1)) * uv_v_scale
            row0, row1 = bm_rings[r_i], bm_rings[r_i + 1]
            for s_i in range(n_seg):
                s_next = (s_i + 1) % n_seg
                u0 = (s_i / n_seg) * uv_u_scale
                u1 = ((s_i + 1) / n_seg) * uv_u_scale
                try:
                    f = self.bm.faces.new((row0[s_i], row0[s_next], row1[s_next], row1[s_i]))
                    f.material_index = m_idx
                    f.smooth = not flat
                    for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                        loop[self.uv_layer].uv = uv
                except ValueError:
                    pass

        if cap_start and n_seg >= 3:
            cp = sum(rings[0][0], Vector()) / n_seg
            cv = self.bm.verts.new(cp)
            self.set_weights(cv, rings[0][1])
            row0 = bm_rings[0]
            for s_i in range(n_seg):
                s_next = (s_i + 1) % n_seg
                try:
                    f = self.bm.faces.new((cv, row0[s_next], row0[s_i]))
                    f.material_index = m_idx
                    f.smooth = not flat
                    for loop in f.loops:
                        loop[self.uv_layer].uv = (0.5, 0.05)
                except ValueError:
                    pass

        if cap_end and n_seg >= 3:
            cp = sum(rings[-1][0], Vector()) / n_seg
            cv = self.bm.verts.new(cp)
            self.set_weights(cv, rings[-1][1])
            row1 = bm_rings[-1]
            for s_i in range(n_seg):
                s_next = (s_i + 1) % n_seg
                try:
                    f = self.bm.faces.new((cv, row1[s_i], row1[s_next]))
                    f.material_index = m_idx
                    f.smooth = not flat
                    for loop in f.loops:
                        loop[self.uv_layer].uv = (0.5, 0.95)
                except ValueError:
                    pass

    def add_tube(self, centers, radii_x, radii_y, weights_list, mat, n_seg=10,
                 profile_fn=None, cap_start=True, cap_end=True, uv_u_scale=1.0, uv_v_scale=1.0,
                 flat=False, phase_offset=0.0):
        n = len(centers)
        rings = []
        prev_right = None
        for i in range(n):
            c = Vector(centers[i])
            if i == 0:
                tang = (Vector(centers[1]) - c).normalized()
            elif i == n - 1:
                tang = (c - Vector(centers[n - 2])).normalized()
            else:
                tang = (Vector(centers[i + 1]) - Vector(centers[i - 1])).normalized()
            if tang.length < 1e-6:
                tang = Vector((0.0, 0.0, 1.0))

            if prev_right is None:
                up_ref = Vector((0.0, -1.0, 0.0)) if abs(tang.z) > 0.9 else Vector((0.0, 0.0, 1.0))
                right = tang.cross(up_ref).normalized()
            else:
                right = prev_right - tang * prev_right.dot(tang)
                if right.length < 1e-5:
                    up_ref = Vector((0.0, -1.0, 0.0)) if abs(tang.z) > 0.9 else Vector((0.0, 0.0, 1.0))
                    right = tang.cross(up_ref).normalized()
                else:
                    right.normalize()
            fwd = right.cross(tang).normalized()
            prev_right = right

            rx, ry = radii_x[i], radii_y[i]
            u_frac = i / max(1, n - 1)
            pts = []
            for s in range(n_seg):
                th = (s / n_seg) * math.tau + phase_offset
                sr, ox, oy = (1.0, 0.0, 0.0) if profile_fn is None else profile_fn(u_frac, th)
                pts.append(c + right * (math.cos(th) * rx * sr + ox) + fwd * (math.sin(th) * ry * sr + oy))
            rings.append((pts, weights_list[i]))
        self.add_loft(rings, mat, cap_start=cap_start, cap_end=cap_end,
                      uv_u_scale=uv_u_scale, uv_v_scale=uv_v_scale, flat=flat)

    def add_spline_tube(self, ctrl_pts_r, weights_start, weights_end, mat, n_seg=8,
                        samples=2, ridged=False, squash=(1.0, 1.0), cap_start=True, cap_end=True,
                        uv_v_scale=1.0):
        dense = catmull_rom(ctrl_pts_r, samples_per_seg=samples) if len(ctrl_pts_r) >= 3 else ctrl_pts_r
        n = len(dense)
        centers = [p for p, _ in dense]
        rxs, rys, wl = [], [], []
        for i, (_, rad) in enumerate(dense):
            t = i / max(1, n - 1)
            rib = 1.0 + (0.085 * math.sin(i * 1.9) * (1.0 - t * 0.65) if (ridged and 0 < i < n - 2) else 0.0)
            rxs.append(rad * rib * squash[0])
            rys.append(rad * rib * squash[1])
            w = {}
            for k, v in weights_start.items():
                w[k] = w.get(k, 0.0) + v * (1.0 - t)
            for k, v in weights_end.items():
                w[k] = w.get(k, 0.0) + v * t
            wl.append(w)
        self.add_tube(centers, rxs, rys, wl, mat, n_seg=n_seg, cap_start=cap_start, cap_end=cap_end, uv_v_scale=uv_v_scale)

    def add_ellipsoid(self, center, rx, ry, rz, weights, mat, n_seg=10, n_rings=6, rot_euler=(0.0, 0.0, 0.0), deform_fn=None):
        rot_m = Euler(rot_euler, 'XYZ').to_matrix()
        c = Vector(center)
        rings = []
        for r_i in range(1, n_rings):
            phi = (r_i / n_rings) * math.pi
            sp, cp = math.sin(phi), -math.cos(phi)
            u_frac = r_i / n_rings
            pts = []
            for s in range(n_seg):
                th = (s / n_seg) * math.tau
                lx, ly, lz = math.cos(th) * sp * rx, math.sin(th) * sp * ry, cp * rz
                if deform_fn is not None:
                    lx, ly, lz = deform_fn(lx, ly, lz, u_frac, th)
                pts.append(c + rot_m @ Vector((lx, ly, lz)))
            rings.append((pts, weights))
        self.add_loft(rings, mat, cap_start=True, cap_end=True)

    def add_armor_plate(self, center, width, height, depth, curve, rot_euler, weights, mat, segs_x=5, segs_z=2):
        rot_m = Euler(rot_euler, 'XYZ').to_matrix()
        c = Vector(center)
        rings = []
        for iz in range(segs_z + 1):
            fz = (iz / segs_z) - 0.5
            z = fz * height
            w_cur = width * (1.0 + 0.09 * (0.5 - fz))
            pts = []
            for ix in range(segs_x + 1):
                fx = (ix / segs_x) - 0.5
                cy = -curve * (1.0 - (2.0 * fx) ** 2) * 0.28 - depth * 0.5
                pts.append(c + rot_m @ Vector((fx * w_cur, cy, z)))
            for ix in range(segs_x, -1, -1):
                fx = (ix / segs_x) - 0.5
                cy = -curve * (1.0 - (2.0 * fx) ** 2) * 0.28 + depth * 0.5
                pts.append(c + rot_m @ Vector((fx * w_cur, cy, z)))
            rings.append((pts, weights))
        self.add_loft(rings, mat, cap_start=True, cap_end=True)

    def add_wrapped_shell(self, center_xy, z_bot, z_top, rx_bot, ry_bot, rx_top, ry_top,
                          ang_start, ang_end, thick, mat, weights_bot, weights_top,
                          segs_u=16, segs_v=5, fold_amp=0.0, fold_freq=0.0, uv_u_scale=1.0, uv_v_scale=1.0):
        cx, cy = center_xy
        m_idx = self.mat_index(mat)
        grid_o, grid_i = [], []
        for iv in range(segs_v + 1):
            tv = iv / segs_v
            z = z_bot + (z_top - z_bot) * tv
            rx = rx_bot + (rx_top - rx_bot) * tv
            ry = ry_bot + (ry_top - ry_bot) * tv
            swell = 1.0 + 0.03 * math.sin(tv * math.pi)
            wdict = {}
            for k, v in weights_bot.items():
                wdict[k] = wdict.get(k, 0.0) + v * (1.0 - tv)
            for k, v in weights_top.items():
                wdict[k] = wdict.get(k, 0.0) + v * tv
            ro, ri = [], []
            for iu in range(segs_u + 1):
                tu = iu / segs_u
                ang = ang_start + (ang_end - ang_start) * tu
                f_wave = math.sin(tu * math.tau * fold_freq + tv * 1.1) * fold_amp * (1.0 - 0.45 * tv) if fold_amp > 0 else 0.0
                sx, cy_dir = math.sin(ang), -math.cos(ang)
                vo = self.bm.verts.new(Vector((cx + sx * (rx * swell + thick * 0.5 + f_wave), cy + cy_dir * (ry * swell + thick * 0.5 + f_wave), z)))
                vi = self.bm.verts.new(Vector((cx + sx * max(0.01, rx * swell - thick * 0.5 + f_wave), cy + cy_dir * max(0.01, ry * swell - thick * 0.5 + f_wave), z)))
                self.set_weights(vo, wdict)
                self.set_weights(vi, wdict)
                ro.append(vo)
                ri.append(vi)
            grid_o.append(ro)
            grid_i.append(ri)

        def quad(a, b, c, d, u0, v0, u1, v1):
            try:
                f = self.bm.faces.new((a, b, c, d))
                f.material_index = m_idx
                f.smooth = True
                for lp, uvc in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                    lp[self.uv_layer].uv = uvc
            except ValueError:
                pass

        for iv in range(segs_v):
            v0, v1 = (iv / segs_v) * uv_v_scale, ((iv + 1) / segs_v) * uv_v_scale
            for iu in range(segs_u):
                u0, u1 = (iu / segs_u) * uv_u_scale, ((iu + 1) / segs_u) * uv_u_scale
                quad(grid_o[iv][iu], grid_o[iv][iu + 1], grid_o[iv + 1][iu + 1], grid_o[iv + 1][iu], u0, v0, u1, v1)
                quad(grid_i[iv][iu + 1], grid_i[iv][iu], grid_i[iv + 1][iu], grid_i[iv + 1][iu + 1], u0, v0, u1, v1)
        for iu in range(segs_u):
            quad(grid_i[0][iu], grid_i[0][iu + 1], grid_o[0][iu + 1], grid_o[0][iu], 0, 0, 1, 0.1)
            quad(grid_o[segs_v][iu], grid_o[segs_v][iu + 1], grid_i[segs_v][iu + 1], grid_i[segs_v][iu], 0, 0, 1, 0.1)
        if abs((ang_end - ang_start) - math.tau) > 0.05:
            for iv in range(segs_v):
                quad(grid_i[iv][0], grid_o[iv][0], grid_o[iv + 1][0], grid_i[iv + 1][0], 0, 0, 0.1, 1)
                quad(grid_o[iv][segs_u], grid_i[iv][segs_u], grid_i[iv + 1][segs_u], grid_o[iv + 1][segs_u], 0, 0, 0.1, 1)

    def add_ofuda_strip(self, top_center, width, height, rot_euler, weights, mat):
        """Crisp thin curved washi paper talisman scroll with exact 0..1 UVs so kanji & seal read sharply."""
        rot_m = Euler(rot_euler, 'XYZ').to_matrix()
        c = Vector(top_center)
        m_idx = self.mat_index(mat)
        rows = 5
        grid = []
        for ir in range(rows + 1):
            t = ir / rows
            z = -t * height
            y_bow = -math.sin(t * math.pi) * 0.018
            v_l = self.bm.verts.new(c + rot_m @ Vector((-width * 0.5, y_bow, z)))
            v_r = self.bm.verts.new(c + rot_m @ Vector((width * 0.5, y_bow, z)))
            self.set_weights(v_l, weights)
            self.set_weights(v_r, weights)
            grid.append((v_l, v_r))
        for ir in range(rows):
            v0, v1 = 1.0 - (ir / rows), 1.0 - ((ir + 1) / rows)
            try:
                f = self.bm.faces.new((grid[ir][0], grid[ir][1], grid[ir + 1][1], grid[ir + 1][0]))
                f.material_index = m_idx
                f.smooth = True
                for lp, uv in zip(f.loops, [(0.0, v0), (1.0, v0), (1.0, v1), (0.0, v1)]):
                    lp[self.uv_layer].uv = uv
            except ValueError:
                pass

    def add_curved_feather(self, root_pos, direction, width_axis, length, width, arch, weights_base, weights_tip, mat, scalloped=False):
        d = Vector(direction).normalized()
        w_ax = Vector(width_axis)
        w_ax = w_ax - d * w_ax.dot(d)
        if w_ax.length < 1e-4:
            w_ax = d.cross(Vector((0, 0, 1)))
            if w_ax.length < 1e-4:
                w_ax = d.cross(Vector((1, 0, 0)))
        w_ax.normalize()
        n_ax = d.cross(w_ax).normalized()
        p0 = Vector(root_pos)
        steps = 5
        rings = []
        for i in range(steps + 1):
            t = i / steps
            w_prof = math.sin(math.pow(max(0.02, min(0.99, t)), 0.65) * math.pi) * width * (1.0 - 0.10 * t)
            if scalloped and t > 0.72:
                w_prof *= 0.88 + 0.18 * math.sin((t - 0.72) / 0.28 * math.pi)
            if i == 0:
                w_prof = width * 0.24
            elif i == steps:
                w_prof = width * 0.04
            bend = math.sin(t * math.pi) * arch + (t * t) * arch * 0.35
            thick = max(0.003, 0.012 * (1.0 - 0.62 * t))
            c = p0 + d * (t * length) + n_ax * bend
            wdict = {}
            for k, v in weights_base.items():
                wdict[k] = wdict.get(k, 0.0) + v * (1.0 - t * 0.65)
            for k, v in weights_tip.items():
                wdict[k] = wdict.get(k, 0.0) + v * (t * 0.65)
            pts = [
                c - w_ax * w_prof,
                c + n_ax * thick,
                c + w_ax * w_prof,
                c - n_ax * (thick * 0.7),
            ]
            rings.append((pts, wdict))
        self.add_loft(rings, mat, cap_start=True, cap_end=True, uv_u_scale=1.0, uv_v_scale=1.0)

    def add_sculpted_skull_medallion(self, center, normal_dir, size, bone_weights, mat_gold, mat_dark):
        n = Vector(normal_dir).normalized()
        rot_q = Vector((0, -1, 0)).rotation_difference(n)
        rot_e = rot_q.to_euler('XYZ')
        c = Vector(center)
        self.add_ellipsoid(c + rot_q @ Vector((0, 0, size * 0.14)), size * 0.50, size * 0.45, size * 0.50,
                           bone_weights, mat_gold, n_seg=8, n_rings=5, rot_euler=rot_e)
        self.add_ellipsoid(c + rot_q @ Vector((0, -size * 0.15, -size * 0.24)), size * 0.32, size * 0.28, size * 0.22,
                           bone_weights, mat_gold, n_seg=7, n_rings=4, rot_euler=rot_e)
        for sx in (-1.0, 1.0):
            self.add_ellipsoid(c + rot_q @ Vector((sx * size * 0.18, -size * 0.40, size * 0.06)),
                               size * 0.12, size * 0.08, size * 0.12, bone_weights, mat_dark, n_seg=6, n_rings=3, rot_euler=rot_e)

    def add_clawed_hand_digits(self, palm_edge, palm_dir, palm_side, finger_spread, scale, weights_dict, mat_skin, mat_claw, grip=False):
        fd = Vector(palm_dir).normalized()
        sd = Vector(palm_side).normalized()
        up = fd.cross(sd).normalized()
        w0 = Vector(palm_edge)
        for fi in range(4):
            off = (fi - 1.5) * finger_spread * scale
            base = w0 + sd * off
            if grip:
                p1 = base + fd * (0.042 * scale) - up * (0.015 * scale)
                p2 = p1 + fd * (0.018 * scale) - up * (0.042 * scale)
                p3 = p2 - fd * (0.024 * scale) - up * (0.024 * scale)
            else:
                splay = (fi - 1.5) * 0.014 * scale
                p1 = base + fd * (0.044 * scale) + sd * splay - up * (0.010 * scale)
                p2 = p1 + fd * (0.036 * scale) + sd * (splay * 0.5) - up * (0.026 * scale)
                p3 = p2 + fd * (0.022 * scale) - up * (0.032 * scale)
            self.add_spline_tube([(base, 0.020 * scale), (p1, 0.015 * scale), (p2, 0.012 * scale)],
                                 weights_dict, weights_dict, mat_skin, n_seg=6, samples=1)
            self.add_spline_tube([(p2, 0.010 * scale), (p3, 0.002 * scale)],
                                 weights_dict, weights_dict, mat_claw, n_seg=5, samples=1)
        t0 = w0 - fd * (0.025 * scale) + sd * (2.0 * finger_spread * scale)
        t1 = t0 + fd * (0.040 * scale) + sd * (0.024 * scale) - up * (0.018 * scale)
        t2 = t1 + fd * (0.022 * scale) - up * (0.028 * scale)
        self.add_spline_tube([(t0, 0.022 * scale), (t1, 0.015 * scale)], weights_dict, weights_dict, mat_skin, n_seg=6, samples=1)
        self.add_spline_tube([(t1, 0.012 * scale), (t2, 0.002 * scale)], weights_dict, weights_dict, mat_claw, n_seg=5, samples=1)

    def build_object(self, arm_obj):
        mesh = bpy.data.meshes.new(self.name)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(mesh)
        self.bm.free()

        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        for m in self.materials:
            obj.data.materials.append(m)
        for vgn in self.vg_names:
            obj.vertex_groups.new(name=vgn)
        obj.parent = arm_obj
        mod = obj.modifiers.new("Armature", type='ARMATURE')
        mod.object = arm_obj
        return obj


# ==============================================================================
# 4. ARMATURE & BLENDER 5.3 NLA ANIMATION ENGINE
# ==============================================================================

def create_armature(name, bone_specs):
    arm_data = bpy.data.armatures.new(name + "_Armature")
    arm_obj = bpy.data.objects.new(name + "_Rig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')
    ebones = {}
    for bname, pname, head, tail in bone_specs:
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        if pname and pname in ebones:
            eb.parent = ebones[pname]
        ebones[bname] = eb
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'XYZ'
    return arm_obj


def set_world_rot(pb, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    R = pb.bone.matrix_local.to_3x3()
    Mx = Matrix.Rotation(math.radians(rx_deg), 3, 'X')
    My = Matrix.Rotation(math.radians(ry_deg), 3, 'Y')
    Mz = Matrix.Rotation(math.radians(rz_deg), 3, 'Z')
    M_w = Mz @ Mx @ My
    M_l = R.inverted() @ M_w @ R
    pb.rotation_euler = M_l.to_euler('XYZ')


def set_world_loc(pb, wx=0.0, wy=0.0, wz=0.0):
    R = pb.bone.matrix_local.to_3x3()
    pb.location = R.inverted() @ Vector((wx, wy, wz))


def bake_action_to_nla(arm_obj, clip_name, num_frames, pose_fn, loop=True):
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    action = bpy.data.actions.new(name=clip_name)
    action.use_fake_user = True
    arm_obj.animation_data.action = action
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')

    def reset_bones():
        for pb in arm_obj.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)

    sample_frames = list(range(0, num_frames, 2))
    if sample_frames[-1] != num_frames:
        sample_frames.append(num_frames)

    for f in sample_frames:
        phase = (f / num_frames) if num_frames > 0 else 0.0
        if loop and f == num_frames:
            phase = 0.0
        reset_bones()
        pose_fn(arm_obj.pose.bones, phase)
        for pb in arm_obj.pose.bones:
            pb.keyframe_insert(data_path="rotation_euler", frame=f)
            if pb.location.length > 1e-5 or pb.name in ("Root", "Pelvis"):
                pb.keyframe_insert(data_path="location", frame=f)

    reset_bones()
    bpy.ops.object.mode_set(mode='OBJECT')

    track = arm_obj.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, 0, action)
    strip.action_frame_start = 0
    strip.action_frame_end = num_frames
    arm_obj.animation_data.action = None
    return action


def export_glb(out_path, arm_obj, mesh_objs):
    bpy.ops.object.select_all(action='DESELECT')
    arm_obj.select_set(True)
    for m in mesh_objs:
        m.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=88,
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_nla_strips=True,
        export_nla_strips_merged_animation_name='',
        export_frame_step=1,
        export_force_sampling=True,
        export_def_bones=True,
        export_skins=True,
        export_all_influences=False,
    )
    sz_kb = os.path.getsize(out_path) / 1024.0
    print(f"[EXPORTED] {os.path.basename(out_path)}: {sz_kb:.1f} KB")
    return out_path


# ==============================================================================
# 5. MODEL 1: EDO CRIMSON ONI WARLORD (yokai_oni.glb, ~2.35m tall, ~13.5k tris)
# ==============================================================================

def build_oni_v2():
    mats = generate_oni_materials()

    bones = [
        ("Root", None, (0, 0, 0), (0, 0, 0.20)),
        ("Pelvis", "Root", (0, 0, 0.96), (0, 0, 1.14)),
        ("Spine1", "Pelvis", (0, 0, 1.14), (0, -0.02, 1.42)),
        ("Spine2", "Spine1", (0, -0.02, 1.42), (0, -0.04, 1.76)),
        ("Neck", "Spine2", (0, -0.04, 1.76), (0, -0.06, 1.92)),
        ("Head", "Neck", (0, -0.06, 1.92), (0, -0.10, 2.23)),
        ("Jaw", "Head", (0, -0.14, 1.96), (0, -0.31, 1.91)),
        # Left arm (+X)
        ("ShoulderL", "Spine2", (0.19, -0.03, 1.72), (0.40, -0.02, 1.72)),
        ("UpperArmL", "ShoulderL", (0.40, -0.02, 1.72), (0.58, -0.03, 1.36)),
        ("ForearmL", "UpperArmL", (0.58, -0.03, 1.36), (0.64, -0.12, 1.02)),
        ("HandL", "ForearmL", (0.64, -0.12, 1.02), (0.65, -0.16, 0.88)),
        # Right arm (-X, holds Colossal Iron-Studded Kanabo!)
        ("ShoulderR", "Spine2", (-0.19, -0.03, 1.72), (-0.40, -0.02, 1.72)),
        ("UpperArmR", "ShoulderR", (-0.40, -0.02, 1.72), (-0.58, -0.03, 1.36)),
        ("ForearmR", "UpperArmR", (-0.58, -0.03, 1.36), (-0.62, -0.17, 1.04)),
        ("HandR", "ForearmR", (-0.62, -0.17, 1.04), (-0.63, -0.22, 0.92)),
        ("Weapon", "HandR", (-0.63, -0.18, 0.96), (-0.63, -0.88, 1.56)),
        # Legs
        ("ThighL", "Pelvis", (0.20, 0.0, 0.94), (0.26, -0.03, 0.52)),
        ("ShinL", "ThighL", (0.26, -0.03, 0.52), (0.27, 0.02, 0.10)),
        ("FootL", "ShinL", (0.27, 0.02, 0.10), (0.27, -0.22, 0.04)),
        ("ThighR", "Pelvis", (-0.20, 0.0, 0.94), (-0.26, -0.03, 0.52)),
        ("ShinR", "ThighR", (-0.26, -0.03, 0.52), (-0.27, 0.02, 0.10)),
        ("FootR", "ShinR", (-0.27, 0.02, 0.10), (-0.27, -0.22, 0.04)),
    ]
    arm = create_armature("Yokai_Oni", bones)

    # --- A. VOXEL-REMESHED SCULPTED MUSCULAR ANATOMY (~6,500 tris) ---
    parts = [
        # Pelvis & Glutes
        {"kind": "ellipsoid", "pos": (0.0, 0.02, 0.96), "r": (0.29, 0.21, 0.17)},
        {"kind": "ellipsoid", "pos": (0.13, 0.09, 0.92), "r": (0.15, 0.15, 0.15)},
        {"kind": "ellipsoid", "pos": (-0.13, 0.09, 0.92), "r": (0.15, 0.15, 0.15)},
        # Ribcage & Abdominal Core (V-taper, separated 6-pack abs, obliques)
        {"kind": "capsule", "a": (0.0, 0.01, 1.06), "b": (0.0, -0.02, 1.42), "ra": 0.23, "rb": 0.28},
        {"kind": "capsule", "a": (0.0, -0.02, 1.42), "b": (0.0, -0.04, 1.70), "ra": 0.30, "rb": 0.34},
        # 6-pack abs
        {"kind": "ellipsoid", "pos": (0.075, -0.21, 1.38), "r": (0.072, 0.068, 0.06)},
        {"kind": "ellipsoid", "pos": (-0.075, -0.21, 1.38), "r": (0.072, 0.068, 0.06)},
        {"kind": "ellipsoid", "pos": (0.070, -0.21, 1.26), "r": (0.068, 0.062, 0.056)},
        {"kind": "ellipsoid", "pos": (-0.070, -0.21, 1.26), "r": (0.068, 0.062, 0.056)},
        {"kind": "ellipsoid", "pos": (0.065, -0.19, 1.14), "r": (0.064, 0.058, 0.054)},
        {"kind": "ellipsoid", "pos": (-0.065, -0.19, 1.14), "r": (0.064, 0.058, 0.054)},
        {"kind": "ellipsoid", "pos": (0.23, -0.07, 1.26), "r": (0.085, 0.11, 0.14)},
        {"kind": "ellipsoid", "pos": (-0.23, -0.07, 1.26), "r": (0.085, 0.11, 0.14)},
        # Broad Pectorals & Lats & Trapezius
        {"kind": "ellipsoid", "pos": (0.16, -0.20, 1.59), "r": (0.17, 0.13, 0.13), "rot": (0.0, 0.10, -0.15)},
        {"kind": "ellipsoid", "pos": (-0.16, -0.20, 1.59), "r": (0.17, 0.13, 0.13), "rot": (0.0, -0.10, 0.15)},
        {"kind": "ellipsoid", "pos": (0.25, 0.07, 1.59), "r": (0.18, 0.15, 0.21), "rot": (0.0, -0.22, 0.0)},
        {"kind": "ellipsoid", "pos": (-0.25, 0.07, 1.59), "r": (0.18, 0.15, 0.21), "rot": (0.0, 0.22, 0.0)},
        {"kind": "capsule", "a": (0.18, -0.02, 1.72), "b": (0.05, -0.03, 1.85), "ra": 0.105, "rb": 0.085},
        {"kind": "capsule", "a": (-0.18, -0.02, 1.72), "b": (-0.05, -0.03, 1.85), "ra": 0.105, "rb": 0.085},
        # Clear Bull Neck (defined hollow above collarbones so head & jaw jut proudly forward!)
        {"kind": "capsule", "a": (0.0, -0.01, 1.72), "b": (0.0, -0.04, 1.98), "ra": 0.125, "rb": 0.110},
        {"kind": "capsule", "a": (0.055, -0.07, 1.74), "b": (0.07, -0.05, 1.97), "ra": 0.036, "rb": 0.032},
        {"kind": "capsule", "a": (-0.055, -0.07, 1.74), "b": (-0.07, -0.05, 1.97), "ra": 0.036, "rb": 0.032},
        # Fierce Oni Skull, Brow Ridge, Cheekbones, Nose & Upper Snarl (shifted forward for strong jawline!)
        {"kind": "ellipsoid", "pos": (0.0, -0.115, 2.11), "r": (0.165, 0.185, 0.175)},
        {"kind": "ellipsoid", "pos": (0.075, -0.265, 2.16), "r": (0.074, 0.058, 0.038), "rot": (0.0, 0.24, -0.18)},
        {"kind": "ellipsoid", "pos": (-0.075, -0.265, 2.16), "r": (0.074, 0.058, 0.038), "rot": (0.0, -0.24, 0.18)},
        {"kind": "ellipsoid", "pos": (0.115, -0.23, 2.05), "r": (0.064, 0.060, 0.052)},
        {"kind": "ellipsoid", "pos": (-0.115, -0.23, 2.05), "r": (0.064, 0.060, 0.052)},
        {"kind": "capsule", "a": (0.0, -0.29, 2.14), "b": (0.0, -0.33, 2.06), "ra": 0.028, "rb": 0.038},
        {"kind": "ellipsoid", "pos": (0.030, -0.315, 2.055), "r": (0.024, 0.024, 0.020)},
        {"kind": "ellipsoid", "pos": (-0.030, -0.315, 2.055), "r": (0.024, 0.024, 0.020)},
        {"kind": "ellipsoid", "pos": (0.0, -0.29, 1.995), "r": (0.088, 0.052, 0.025)},
        # Pointed Demon Ears
        {"kind": "capsule", "a": (0.155, -0.105, 2.07), "b": (0.245, -0.045, 2.19), "ra": 0.034, "rb": 0.010},
        {"kind": "capsule", "a": (-0.155, -0.105, 2.07), "b": (-0.245, -0.045, 2.19), "ra": 0.034, "rb": 0.010},
    ]

    for sgn, fx, fz in ((1.0, 0.64, 1.02), (-1.0, -0.62, 1.04)):
        fy = -0.12 if sgn > 0 else -0.17
        parts.extend([
            {"kind": "ellipsoid", "pos": (sgn * 0.40, -0.03, 1.71), "r": (0.15, 0.15, 0.15)},
            {"kind": "ellipsoid", "pos": (sgn * 0.45, -0.08, 1.67), "r": (0.105, 0.105, 0.135)},
            {"kind": "capsule", "a": (sgn * 0.42, -0.02, 1.68), "b": (sgn * 0.58, -0.03, 1.36), "ra": 0.130, "rb": 0.110},
            {"kind": "ellipsoid", "pos": (sgn * 0.50, -0.07, 1.51), "r": (0.080, 0.090, 0.135)},
            {"kind": "ellipsoid", "pos": (sgn * 0.51, 0.04, 1.53), "r": (0.080, 0.085, 0.135)},
            {"kind": "capsule", "a": (sgn * 0.58, -0.03, 1.36), "b": (sgn * abs(fx), fy, fz), "ra": 0.118, "rb": 0.078},
            {"kind": "ellipsoid", "pos": (sgn * 0.61, -0.07, 1.24), "r": (0.100, 0.100, 0.125)},
            # Anatomically flattened broad palm ending right where knuckles attach!
            {"kind": "ellipsoid", "pos": (sgn * (abs(fx) + 0.005), fy - 0.03, fz - 0.055), "r": (0.042, 0.076, 0.068)},
        ])

    for sgn in (1.0, -1.0):
        parts.extend([
            {"kind": "capsule", "a": (sgn * 0.20, 0.0, 0.94), "b": (sgn * 0.26, -0.03, 0.52), "ra": 0.175, "rb": 0.132},
            {"kind": "ellipsoid", "pos": (sgn * 0.24, -0.065, 0.74), "r": (0.118, 0.128, 0.18)},
            {"kind": "ellipsoid", "pos": (sgn * 0.27, -0.04, 0.52), "r": (0.110, 0.115, 0.085)},
            {"kind": "capsule", "a": (sgn * 0.26, -0.03, 0.52), "b": (sgn * 0.27, 0.02, 0.10), "ra": 0.124, "rb": 0.084},
            {"kind": "ellipsoid", "pos": (sgn * 0.27, 0.065, 0.38), "r": (0.100, 0.112, 0.14)},
            {"kind": "capsule", "a": (sgn * 0.27, 0.07, 0.052), "b": (sgn * 0.27, -0.17, 0.048), "ra": 0.078, "rb": 0.096},
        ])

    body_obj = build_voxel_anatomy_mesh("Yokai_Oni_Body", parts, voxel_size=0.015, smooth_iters=7, decimate_ratio=0.074)
    for v in body_obj.data.vertices:
        if v.co.z < 0.0:
            v.co.z = 0.0
    apply_cylindrical_anatomical_uvs(body_obj.data, max_z=2.28)
    body_obj.data.materials.append(mats["oni_skin"])

    bone_segs = [
        ("Pelvis", (0, 0, 0.92), (0, 0, 1.12), 0.25),
        ("Spine1", (0, 0, 1.12), (0, -0.02, 1.42), 0.27),
        ("Spine2", (0, -0.02, 1.42), (0, -0.04, 1.76), 0.28),
        ("Neck", (0, -0.04, 1.76), (0, -0.06, 1.92), 0.13),
        ("Head", (0, -0.06, 1.92), (0, -0.10, 2.23), 0.22),
        ("ShoulderL", (0.19, -0.03, 1.72), (0.40, -0.02, 1.72), 0.14),
        ("UpperArmL", (0.40, -0.02, 1.72), (0.58, -0.03, 1.36), 0.13),
        ("ForearmL", (0.58, -0.03, 1.36), (0.64, -0.12, 1.02), 0.11),
        ("HandL", (0.64, -0.12, 1.02), (0.65, -0.16, 0.88), 0.09),
        ("ShoulderR", (-0.19, -0.03, 1.72), (-0.40, -0.02, 1.72), 0.14),
        ("UpperArmR", (-0.40, -0.02, 1.72), (-0.58, -0.03, 1.36), 0.13),
        ("ForearmR", (-0.58, -0.03, 1.36), (-0.62, -0.17, 1.04), 0.11),
        ("HandR", (-0.62, -0.17, 1.04), (-0.63, -0.22, 0.90), 0.09),
        ("ThighL", (0.20, 0.0, 0.94), (0.26, -0.03, 0.52), 0.17),
        ("ShinL", (0.26, -0.03, 0.52), (0.27, 0.02, 0.10), 0.13),
        ("FootL", (0.27, 0.02, 0.10), (0.27, -0.22, 0.04), 0.11),
        ("ThighR", (-0.20, 0.0, 0.94), (-0.26, -0.03, 0.52), 0.17),
        ("ShinR", (-0.26, -0.03, 0.52), (-0.27, 0.02, 0.10), 0.13),
        ("FootR", (-0.27, 0.02, 0.10), (-0.27, -0.22, 0.04), 0.11),
    ]

    def oni_gate(co, bn):
        if bn in ("ShoulderL", "UpperArmL", "ForearmL", "HandL") and co.x < 0.27:
            return False
        if bn in ("ShoulderR", "UpperArmR", "ForearmR", "HandR") and co.x > -0.27:
            return False
        if bn in ("ThighL", "ShinL", "FootL") and co.x < 0.02:
            return False
        if bn in ("ThighR", "ShinR", "FootR") and co.x > -0.02:
            return False
        if bn in ("Spine1", "Spine2", "Pelvis") and abs(co.x) > 0.40:
            return False
        return True

    assign_capsule_weights_gated(body_obj, arm, bone_segs, gate_fn=oni_gate, smooth_passes=2)

    # --- B. HIGH-DETAIL REGALIA, FACE, ARMOR, JUZU + SKULLS, KANABO (~7,000 tris) ---
    mb = DetailMeshBuilder("Yokai_Oni_Details")

    # 1. Articulated Lower Jaw + Throat Cavity + Fangs + Curled Ivory Tusks (aligned to forward skull)
    mb.add_ellipsoid((0, -0.215, 1.93), 0.132, 0.140, 0.062, {"Jaw": 0.90, "Head": 0.10}, mats["oni_skin"], n_seg=12, n_rings=6)
    mb.add_ellipsoid((0, -0.235, 1.97), 0.082, 0.085, 0.032, {"Jaw": 0.5, "Head": 0.5}, mats["mouth_dark"], n_seg=8, n_rings=4)
    for sx in (-1.0, 1.0):
        mb.add_spline_tube(
            [((sx * 0.072, -0.310, 1.95), 0.020), ((sx * 0.092, -0.360, 2.015), 0.013), ((sx * 0.082, -0.370, 2.085), 0.004)],
            {"Jaw": 0.92, "Head": 0.08}, {"Jaw": 0.92, "Head": 0.08}, mats["bone_horn"], n_seg=7, samples=1,
        )
        mb.add_spline_tube(
            [((sx * 0.052, -0.310, 1.995), 0.012), ((sx * 0.055, -0.327, 1.958), 0.003)],
            {"Head": 1.0}, {"Head": 1.0}, mats["bone_horn"], n_seg=5, samples=1,
        )
        mb.add_ellipsoid(
            (sx * 0.068, -0.283, 2.115), 0.032, 0.020, 0.020,
            {"Head": 1.0}, mats["eye_amber"], n_seg=8, n_rings=5, rot_euler=(0.0, 0.0, -sx * 0.25),
        )
        mb.add_spline_tube(
            [((sx * 0.02, -0.303, 2.135), 0.024), ((sx * 0.082, -0.309, 2.168), 0.020), ((sx * 0.15, -0.265, 2.188), 0.007)],
            {"Head": 1.0}, {"Head": 1.0}, mats["sumi_hair"], n_seg=6, samples=1,
        )
        ear_c = Vector((sx * 0.19, -0.085, 2.03))
        ear_pts = [((ear_c + Vector((sx * 0.010, math.cos(ei / 12.0 * math.tau) * 0.030, math.sin(ei / 12.0 * math.tau) * 0.030 - 0.026))), 0.0055) for ei in range(13)]
        mb.add_spline_tube(ear_pts, {"Head": 1.0}, {"Head": 1.0}, mats["gold"], n_seg=5, samples=1, cap_start=False, cap_end=False)

        # Twin Gnarled Ringed Ivory-Gold Horns (sweeping outward & upward cleanly to Z ~ 2.43m)
        mb.add_spline_tube(
            [
                ((sx * 0.098, -0.205, 2.20), 0.052),
                ((sx * 0.185, -0.235, 2.29), 0.040),
                ((sx * 0.245, -0.205, 2.37), 0.028),
                ((sx * 0.235, -0.145, 2.42), 0.016),
                ((sx * 0.195, -0.095, 2.45), 0.004),
            ],
            {"Head": 1.0}, {"Head": 1.0}, mats["bone_horn"], n_seg=9, samples=2, ridged=True,
        )

    # Wild Flowing Multi-Lock Sumi-Ink Hair (framing crown, sides, & flowing back) + Fierce Chin Beard
    for i in range(18):
        ang = -1.05 + (i / 17.0) * 2.10
        sx = math.sin(ang)
        z0 = 2.21 - abs(sx) * 0.10
        x0 = sx * 0.16
        y0 = -0.085 + abs(sx) * 0.07 + (0.04 if i % 2 == 0 else 0.0)
        pts = [
            ((x0, y0, z0), 0.052),
            ((x0 * 1.42, y0 + 0.14, z0 + 0.06 - (i % 3) * 0.03), 0.040),
            ((x0 * 1.78, y0 + 0.30, z0 - 0.10 - (i % 2) * 0.06), 0.025),
            ((x0 * 1.98, y0 + 0.44, z0 - 0.30 - (i % 3) * 0.05), 0.004),
        ]
        mb.add_spline_tube(pts, {"Head": 0.9, "Neck": 0.1}, {"Head": 0.5, "Spine2": 0.5}, mats["sumi_hair"], n_seg=6, samples=2, squash=(1.1, 0.65))
    for bi in range(5):
        bx = -0.075 + (bi / 4.0) * 0.15
        mb.add_spline_tube(
            [((bx, -0.275, 1.90), 0.024), ((bx * 1.15, -0.305, 1.80), 0.015), ((bx * 1.05, -0.275, 1.71), 0.003)],
            {"Jaw": 1.0}, {"Jaw": 0.85, "Neck": 0.15}, mats["sumi_hair"], n_seg=5, samples=1,
        )

    # 2. Seamless 4-Clawed Hands & Clawed Feet grounded at Z = 0.0
    mb.add_clawed_hand_digits(
        (0.64, -0.15, 0.95), (0.0, -0.28, -0.96), (0.18, 0.98, 0.0),
        finger_spread=0.032, scale=1.0, weights_dict={"HandL": 1.0},
        mat_skin=mats["oni_skin"], mat_claw=mats["claw_horn"], grip=False,
    )
    mb.add_clawed_hand_digits(
        (-0.62, -0.20, 0.98), (0.0, -0.75, 0.65), (0.0, -0.65, -0.75),
        finger_spread=0.030, scale=1.0, weights_dict={"HandR": 1.0},
        mat_skin=mats["oni_skin"], mat_claw=mats["claw_horn"], grip=True,
    )
    for sgn in (1.0, -1.0):
        fb = f"Foot{'L' if sgn > 0 else 'R'}"
        for ti in range(4):
            tx = sgn * 0.27 + (ti - 1.5) * 0.040
            t_base = Vector((tx, -0.17, 0.042))
            t_mid = Vector((tx, -0.23, 0.032))
            t_tip = Vector((tx, -0.275, 0.014))
            mb.add_spline_tube([(t_base, 0.022), (t_mid, 0.018)], {fb: 1.0}, {fb: 1.0}, mats["oni_skin"], n_seg=6, samples=1)
            mb.add_spline_tube([(t_mid, 0.015), (t_tip, 0.003)], {fb: 1.0}, {fb: 1.0}, mats["claw_horn"], n_seg=5, samples=1)

    # 3. 4-Tiered Black-and-Gold Lacquered O-Yoroi Shoulder Sode Armor (Left Shoulder) + Crimson Odoshi Lacing
    for p_i in range(4):
        pz = 1.80 - p_i * 0.090
        px = 0.46 + p_i * 0.034
        wb = {"ShoulderL": max(0.25, 1.0 - p_i * 0.25), "UpperArmL": min(0.75, p_i * 0.25)}
        mb.add_armor_plate(
            center=(px, -0.02, pz), width=0.35 - p_i * 0.015, height=0.094, depth=0.036,
            curve=0.30, rot_euler=(0.0, -0.44, math.pi * 0.5),
            weights=wb, mat=mats["lacquer_black_gold"],
        )
        if p_i < 3:
            for ly in (-0.10, 0.0, 0.10):
                mb.add_spline_tube(
                    [((px + 0.02, ly - 0.02, pz - 0.032), 0.009), ((px + 0.045, ly - 0.02, pz - 0.074), 0.009)],
                    wb, wb, mats["crimson_cord"], n_seg=5, samples=1,
                )

    # Iron-Banded Arm Bracers (Kote) hugging forearms tightly + Armored Shin Greaves (Suneate)
    for side, sgn, fx, fy, fz in (("L", 1.0, 0.63, -0.11, 1.04), ("R", -1.0, -0.61, -0.16, 1.06)):
        fb = f"Forearm{side}"
        sb = f"Shin{side}"
        # Contoured wrapped Kote sleeve + outer lacquer plate
        mb.add_wrapped_shell(
            center_xy=(sgn * (abs(fx) - 0.02), fy + 0.04), z_bot=fz + 0.02, z_top=fz + 0.28,
            rx_bot=0.088, ry_bot=0.088, rx_top=0.108, ry_top=0.108,
            ang_start=0.0, ang_end=math.tau, thick=0.016, mat=mats["kanabo_iron"],
            weights_bot={fb: 1.0}, weights_top={fb: 1.0}, segs_u=12, segs_v=3,
        )
        mb.add_armor_plate(
            center=(sgn * (abs(fx) + 0.045), fy + 0.04, fz + 0.15), width=0.17, height=0.25, depth=0.024,
            curve=0.20, rot_euler=(0.16, 0.0, sgn * math.pi * 0.5), weights={fb: 1.0}, mat=mats["lacquer_black_gold"],
        )
        for sp_ang in (-0.42, 0.0, 0.42):
            sx_o = sgn * 0.265 + math.sin(sp_ang) * 0.105
            sy_o = -0.01 - math.cos(sp_ang) * 0.105
            mb.add_armor_plate(
                center=(sx_o, sy_o, 0.29), width=0.072, height=0.31, depth=0.022,
                curve=0.08, rot_euler=(0.0, 0.0, -sp_ang), weights={sb: 1.0}, mat=mats["lacquer_black_gold"],
            )
        for sz_strap in (0.17, 0.39):
            st_pts = [((Vector((sgn * 0.265 + math.cos(ri / 12.0 * math.tau) * 0.118, -0.01 + math.sin(ri / 12.0 * math.tau) * 0.118, sz_strap)), 0.010)) for ri in range(13)]
            mb.add_spline_tube(st_pts, {sb: 1.0}, {sb: 1.0}, mats["crimson_cord"], n_seg=5, samples=1, cap_start=False, cap_end=False)

    # 4. Sculpted Draped Tiger-Pelt Waist Wrap + Braided Shimenawa Rope + Hanging Kusazuri Hip Plates
    mb.add_wrapped_shell(
        center_xy=(0.0, 0.01), z_bot=0.63, z_top=1.08,
        rx_bot=0.43, ry_bot=0.31, rx_top=0.32, ry_top=0.24,
        ang_start=0.0, ang_end=math.tau, thick=0.030, mat=mats["oni_tiger"],
        weights_bot={"Pelvis": 0.55, "ThighL": 0.225, "ThighR": 0.225},
        weights_top={"Pelvis": 0.85, "Spine1": 0.15},
        segs_u=22, segs_v=6, fold_amp=0.028, fold_freq=7.0, uv_u_scale=2.0, uv_v_scale=1.0,
    )
    rope_ring = [((Vector((math.cos(s / 22.0 * math.tau) * 0.35, math.sin(s / 22.0 * math.tau) * 0.26 + 0.01, 1.06 + 0.015 * math.sin(s / 22.0 * math.tau * 2.0))), 0.045)) for s in range(23)]
    mb.add_spline_tube(rope_ring, {"Pelvis": 0.8, "Spine1": 0.2}, {"Pelvis": 0.8, "Spine1": 0.2}, mats["shimenawa_rope"], n_seg=7, samples=1, cap_start=False, cap_end=False, uv_v_scale=4.0)
    for sx in (-1.0, 1.0):
        mb.add_ellipsoid((sx * 0.062, -0.27, 1.06), 0.068, 0.048, 0.052, {"Pelvis": 1.0}, mats["shimenawa_rope"], n_seg=8, n_rings=5, rot_euler=(0, 0, sx * 0.35))
        mb.add_spline_tube(
            [((sx * 0.04, -0.27, 1.03), 0.036), ((sx * 0.09, -0.31, 0.86), 0.030), ((sx * 0.12, -0.33, 0.69), 0.015)],
            {"Pelvis": 1.0}, {"Pelvis": 1.0}, mats["shimenawa_rope"], n_seg=6, samples=1, uv_v_scale=2.0,
        )
    for ang_deg, w_b in [(32, {"Pelvis": 0.65, "ThighL": 0.35}), (-32, {"Pelvis": 0.65, "ThighR": 0.35}),
                         (95, {"Pelvis": 0.55, "ThighL": 0.45}), (-95, {"Pelvis": 0.55, "ThighR": 0.45})]:
        ang = math.radians(ang_deg)
        for tier in range(3):
            r_scale = 1.0 + tier * 0.085
            cx = math.sin(ang) * 0.34 * r_scale
            cy = -math.cos(ang) * 0.26 * r_scale + 0.01
            mb.add_armor_plate(
                center=(cx, cy, 0.98 - tier * 0.10), width=0.25, height=0.094, depth=0.028,
                curve=0.20, rot_euler=(0.14, 0.0, ang), weights=w_b, mat=mats["lacquer_black_gold"],
            )

    # 5. Heavy Necklace of Giant Wooden Prayer Beads (Juzu) & 3 Golden Skull Medallions DRAPED VISIBLY OUTSIDE COLLARBONE & PECS!
    n_beads = 20
    for bi in range(n_beads):
        u_b = bi / float(n_beads)
        th = u_b * math.tau
        front_cos = math.cos(th)
        bx = math.sin(th) * (0.24 if front_cos > 0 else 0.19)
        by = -front_cos * (0.315 if front_cos > 0 else 0.17) - 0.055
        front_drop = max(0.0, front_cos) * 0.28
        bz = 1.86 - front_drop + 0.02 * math.cos(th * 2.0)
        b_pos = Vector((bx, by, bz))
        wb = {"Spine2": 0.85, "Neck": 0.15} if front_drop < 0.10 else {"Spine2": 1.0}
        if bi in (0, 2, 18):
            mb.add_sculpted_skull_medallion(b_pos, Vector((bx * 0.5, -1.0, -0.15)).normalized(), 0.088, wb, mats["gold"], mats["mouth_dark"])
        else:
            mb.add_ellipsoid(b_pos, 0.044, 0.044, 0.044, wb, mats["juzu_wood"], n_seg=8, n_rings=5)

    # 6. Colossal Iron-Studded Kanabo War Club
    w_start = Vector((-0.63, -0.13, 0.90))
    w_dir = Vector((0.02, -0.76, 0.65)).normalized()
    w_side = Vector((1.0, 0.0, 0.0))
    w_up = w_dir.cross(w_side).normalized()
    k_shaft = [w_start + w_dir * d for d in (-0.26, 0.0, 0.34, 0.68, 0.98)]
    mb.add_tube(k_shaft, [0.050, 0.046, 0.056, 0.084, 0.112], [0.050, 0.046, 0.056, 0.084, 0.112],
                [{"Weapon": 1.0}] * 5, mats["kanabo_iron"], n_seg=8, flat=True)
    k_head = [w_start + w_dir * d for d in (0.96, 1.24, 1.52, 1.72, 1.82)]
    mb.add_tube(k_head, [0.110, 0.134, 0.148, 0.118, 0.060], [0.110, 0.134, 0.148, 0.118, 0.060],
                [{"Weapon": 1.0}] * 5, mats["kanabo_ember"], n_seg=8, flat=True)
    mb.add_tube([w_start + w_dir * -0.20, w_start + w_dir * 0.22], [0.056, 0.060], [0.056, 0.060],
                [{"Weapon": 1.0}] * 2, mats["shimenawa_rope"], n_seg=8, uv_v_scale=3.0)
    pom_c = w_start - w_dir * 0.30
    pom_ring = [((pom_c + w_side * math.cos(a) * 0.048 + w_dir * math.sin(a) * 0.048), 0.013) for a in [i / 12.0 * math.tau for i in range(13)]]
    mb.add_spline_tube(pom_ring, {"Weapon": 1.0}, {"Weapon": 1.0}, mats["kanabo_iron"], n_seg=5, samples=1, cap_start=False, cap_end=False)
    for bd, br in [(0.26, 0.066), (0.97, 0.120), (1.56, 0.154)]:
        mb.add_tube([w_start + w_dir * (bd - 0.036), w_start + w_dir * (bd + 0.036)],
                    [br, br], [br, br], [{"Weapon": 1.0}] * 2, mats["gold"], n_seg=8, flat=True)
    for ring_i in range(8):
        dist_along = 0.52 + ring_i * 0.15
        r_body = 0.068 + ring_i * 0.010
        base_c = w_start + w_dir * dist_along
        for sp_i in range(4):
            ang = (sp_i / 4.0) * math.tau + (ring_i % 2) * (math.pi / 4.0)
            rad_dir = w_side * math.cos(ang) + w_up * math.sin(ang)
            mb.add_tube(
                [base_c + rad_dir * (r_body * 0.85), base_c + rad_dir * (r_body + 0.052)],
                [0.022, 0.005], [0.022, 0.005], [{"Weapon": 1.0}] * 2, mats["kanabo_iron"], n_seg=5, flat=True,
            )

    details_obj = mb.build_object(arm)

    # --- C. 5 EXPRESSIVE ARTICULATED ANIMATIONS (Idle, Walk, Run, Attack, Death) ---
    def oni_idle(pb, t):
        w = t * math.tau
        b = asym_breath(t)
        glare = math.sin(w * 0.5)
        set_world_loc(pb["Pelvis"], 0.0, 0.0, -0.04 + b * 0.024)
        set_world_rot(pb["Spine1"], 4 + b * 2.5, 0, -4 + glare * 3.0)
        set_world_rot(pb["Spine2"], 5 + b * 3.0, 0, -4)
        set_world_rot(pb["Head"], -6 - b * 2.5, glare * 4.0, 7 + glare * 5.0)
        set_world_rot(pb["Jaw"], 6 + b * 8.0, 0, 0)
        set_world_rot(pb["UpperArmL"], -14 + b * 4.0, -14, 6)
        set_world_rot(pb["ForearmL"], -28 - b * 4.0, 0, -8)
        set_world_rot(pb["UpperArmR"], -18 + b * 4.0, 14, -4)
        set_world_rot(pb["ForearmR"], -24 + b * 3.0, 0, 6)
        set_world_rot(pb["Weapon"], 8 + b * 4.0, 0, 0)
        set_world_rot(pb["ThighL"], -8, -4, 4)
        set_world_rot(pb["ShinL"], 14, 0, 0)
        set_world_rot(pb["FootL"], -6, 0, 0)
        set_world_rot(pb["ThighR"], 8, 4, -4)
        set_world_rot(pb["ShinR"], 10, 0, 0)
        set_world_rot(pb["FootR"], -18, 0, 0)

    def oni_walk(pb, t):
        w = t * math.tau
        s, c = math.sin(w), math.cos(w)
        bob = abs(s) * 0.065
        set_world_loc(pb["Pelvis"], 0.0, 0.0, -0.09 + bob)
        set_world_rot(pb["Pelvis"], 4, s * 4, s * 7)
        set_world_rot(pb["Spine1"], 8, 0, -s * 8)
        set_world_rot(pb["Spine2"], 6, 0, -s * 8)
        set_world_rot(pb["Head"], -10, 0, s * 6)
        set_world_rot(pb["Jaw"], 8 + max(0.0, c) * 6, 0, 0)
        set_world_rot(pb["ThighL"], s * 32 - 4, 0, 4)
        set_world_rot(pb["ShinL"], max(0.0, -c) * 44 + 8, 0, 0)
        set_world_rot(pb["FootL"], -s * 16 - 4, 0, 0)
        set_world_rot(pb["ThighR"], -s * 32 - 4, 0, -4)
        set_world_rot(pb["ShinR"], max(0.0, c) * 44 + 8, 0, 0)
        set_world_rot(pb["FootR"], s * 16 - 4, 0, 0)
        set_world_rot(pb["UpperArmL"], -s * 24 - 12, -16, 4)
        set_world_rot(pb["ForearmL"], -30, 0, -6)
        set_world_rot(pb["UpperArmR"], s * 18 - 18, 18, -4)
        set_world_rot(pb["ForearmR"], -24, 0, 6)
        set_world_rot(pb["Weapon"], 6 + c * 8, 0, 0)

    def oni_run(pb, t):
        w = t * math.tau
        s, c = math.sin(w), math.cos(w)
        bob = abs(s) * 0.11
        set_world_loc(pb["Pelvis"], 0.0, -0.08, -0.14 + bob)
        set_world_rot(pb["Pelvis"], 12, s * 6, s * 11)
        set_world_rot(pb["Spine1"], 14, 0, -s * 12)
        set_world_rot(pb["Spine2"], 12, 0, -s * 10)
        set_world_rot(pb["Head"], -22, 0, s * 8)
        set_world_rot(pb["Jaw"], 14 + max(0.0, s) * 8, 0, 0)
        set_world_rot(pb["ThighL"], s * 48 - 10, 0, 4)
        set_world_rot(pb["ShinL"], max(0.0, -c) * 62 + 12, 0, 0)
        set_world_rot(pb["ThighR"], -s * 48 - 10, 0, -4)
        set_world_rot(pb["ShinR"], max(0.0, c) * 62 + 12, 0, 0)
        set_world_rot(pb["UpperArmL"], -s * 38 - 18, -18, 6)
        set_world_rot(pb["ForearmL"], -42, 0, -6)
        set_world_rot(pb["UpperArmR"], -48 - s * 14, 22, -6)
        set_world_rot(pb["ForearmR"], -32, 0, 6)
        set_world_rot(pb["Weapon"], 12 + c * 10, 0, 0)

    def oni_attack(pb, t):
        def lerp(a, b, k):
            return a + (b - a) * k
        p_ready  = (-0.04,  0.00,   5,  -4,   5,  -4,  -6,  6, -18, 14, -4, -24,  8, -14, -14, -28, -8, 14,  8, 10)
        p_wind   = (-0.08,  0.06, -12, -16, -10, -14,  14, 26, -128, 32, -8, -16, 54, -46, -24, -22, -18, 28, 14, 18)
        p_impact = (-0.20, -0.14,  22,   6,  20,   6, -22, 16,  -52, 12, -6, -10, 74,  30, -24, -18, -34, 46, 24, 34)
        p_hold   = (-0.22, -0.15,  24,   8,  20,   8, -24,  8,  -48, 10, -5,  -8, 78,  34, -26, -16, -36, 48, 26, 36)
        if t < 0.32:
            cur = [lerp(a, b, smootherstep(t / 0.32)) for a, b in zip(p_ready, p_wind)]
        elif t < 0.46:
            u = (t - 0.32) / 0.14
            k = ease_in_cubic(u) * 0.45 + smootherstep(u) * 0.55
            cur = [lerp(a, b, k) for a, b in zip(p_wind, p_impact)]
        elif t < 0.66:
            cur = [lerp(a, b, smoothstep((t - 0.46) / 0.20)) for a, b in zip(p_impact, p_hold)]
        else:
            cur = [lerp(a, b, smootherstep((t - 0.66) / 0.34)) for a, b in zip(p_hold, p_ready)]

        (pz, py, sp1x, sp1z, sp2x, sp2z, hx, jx,
         uaRx, uaRy, uaRz, faRx, wx, uaLx, uaLy, faLx, thLx, shLx, thRx, shRx) = cur
        set_world_loc(pb["Pelvis"], 0.0, py, pz)
        set_world_rot(pb["Spine1"], sp1x, 0, sp1z)
        set_world_rot(pb["Spine2"], sp2x, 0, sp2z)
        set_world_rot(pb["Head"], hx, 0, -(sp1z + sp2z) * 0.7)
        set_world_rot(pb["Jaw"], jx, 0, 0)
        set_world_rot(pb["UpperArmR"], uaRx, uaRy, uaRz)
        set_world_rot(pb["ForearmR"], faRx, 0, 4)
        set_world_rot(pb["Weapon"], wx, 0, 0)
        set_world_rot(pb["UpperArmL"], uaLx, uaLy, 4)
        set_world_rot(pb["ForearmL"], faLx, 0, -4)
        set_world_rot(pb["ThighL"], thLx, -4, 4)
        set_world_rot(pb["ShinL"], shLx, 0, 0)
        set_world_rot(pb["ThighR"], thRx, 4, -4)
        set_world_rot(pb["ShinR"], shRx, 0, 0)

    def oni_death(pb, t):
        if t < 0.30:
            k = ease_out_cubic(t / 0.30)
            set_world_loc(pb["Pelvis"], 0.0, 0.06 * k, -0.08 * k)
            set_world_rot(pb["Pelvis"], -14 * k, 0, 8 * k)
            set_world_rot(pb["Spine1"], -14 * k, 0, 6 * k)
            set_world_rot(pb["Head"], -18 * k, 0, 0)
            set_world_rot(pb["Jaw"], 28 * k, 0, 0)
            set_world_rot(pb["UpperArmL"], -22 * k, -34 * k, 18 * k)
            set_world_rot(pb["UpperArmR"], -18 * k, 36 * k, -18 * k)
        else:
            u = (t - 0.30) / 0.70
            drop = ease_in_cubic(min(1.0, u / 0.75))
            bounce = math.sin(max(0.0, u - 0.75) / 0.25 * math.pi) * 0.06
            set_world_loc(pb["Pelvis"], 0.0, 0.06 + 0.34 * drop, -0.08 - 0.72 * drop + bounce)
            set_world_rot(pb["Pelvis"], -14 - 68 * drop, 12 * drop, 8 + 10 * drop)
            set_world_rot(pb["Spine1"], -14 - 10 * drop, 0, 6)
            set_world_rot(pb["Head"], -18 - 10 * drop, 14 * drop, 12 * drop)
            set_world_rot(pb["Jaw"], 28, 0, 0)
            set_world_rot(pb["UpperArmL"], -22 - 12 * drop, -34 - 20 * drop, 18 + 18 * drop)
            set_world_rot(pb["UpperArmR"], -18 - 10 * drop, 36 + 22 * drop, -18 - 16 * drop)
            set_world_rot(pb["Weapon"], 36 * drop, 16 * drop, 0)
            set_world_rot(pb["ThighL"], 24 * drop, 0, 12 * drop)
            set_world_rot(pb["ShinL"], 36 * drop, 0, 0)
            set_world_rot(pb["ThighR"], 14 * drop, 0, -10 * drop)

    bake_action_to_nla(arm, "Idle", 54, oni_idle, loop=True)
    bake_action_to_nla(arm, "Walk", 32, oni_walk, loop=True)
    bake_action_to_nla(arm, "Run", 22, oni_run, loop=True)
    bake_action_to_nla(arm, "Attack", 34, oni_attack, loop=True)
    bake_action_to_nla(arm, "Death", 38, oni_death, loop=False)

    return arm, [body_obj, details_obj]


# ==============================================================================
# 6. MODEL 2: WINGED DAI-TENGU STORM WARRIOR (yokai_tengu.glb, ~2.05m, ~2.6m span)
# ==============================================================================

def build_tengu_v2():
    mats = generate_tengu_materials()

    bones = [
        ("Root", None, (0, 0, 0), (0, 0, 0.20)),
        ("Pelvis", "Root", (0, 0, 1.00), (0, 0, 1.16)),
        ("Spine1", "Pelvis", (0, 0, 1.16), (0, 0, 1.42)),
        ("Spine2", "Spine1", (0, 0, 1.42), (0, -0.02, 1.70)),
        ("Neck", "Spine2", (0, -0.02, 1.70), (0, -0.03, 1.80)),
        ("Head", "Neck", (0, -0.03, 1.80), (0, -0.05, 2.04)),
        # 3-joint Raven Wings sized so total wingspan is ~2.60m (+-1.30m)!
        ("Wing_L1", "Spine2", (0.12, 0.12, 1.60), (0.36, 0.19, 1.75)),
        ("Wing_L2", "Wing_L1", (0.36, 0.19, 1.75), (0.62, 0.17, 1.82)),
        ("Wing_L3", "Wing_L2", (0.62, 0.17, 1.82), (0.86, 0.12, 1.73)),
        ("Wing_R1", "Spine2", (-0.12, 0.12, 1.60), (-0.36, 0.19, 1.75)),
        ("Wing_R2", "Wing_R1", (-0.36, 0.19, 1.75), (-0.62, 0.17, 1.82)),
        ("Wing_R3", "Wing_R2", (-0.62, 0.17, 1.82), (-0.86, 0.12, 1.73)),
        # Arms + Ha-Uchiwa Feather War Fan
        ("UpperArmL", "Spine2", (0.24, -0.02, 1.62), (0.39, -0.04, 1.30)),
        ("ForearmL", "UpperArmL", (0.39, -0.04, 1.30), (0.40, -0.20, 1.06)),
        ("HandL", "ForearmL", (0.40, -0.20, 1.06), (0.40, -0.25, 0.94)),
        ("UpperArmR", "Spine2", (-0.24, -0.02, 1.62), (-0.39, -0.04, 1.30)),
        ("ForearmR", "UpperArmR", (-0.39, -0.04, 1.30), (-0.38, -0.24, 1.10)),
        ("HandR", "ForearmR", (-0.38, -0.24, 1.10), (-0.36, -0.29, 1.02)),
        ("Fan", "HandR", (-0.36, -0.29, 1.02), (-0.32, -0.68, 1.34)),
        # Legs + Tengu-Geta Sandals
        ("ThighL", "Pelvis", (0.14, 0.0, 0.98), (0.16, -0.04, 0.58)),
        ("ShinL", "ThighL", (0.16, -0.04, 0.58), (0.16, 0.01, 0.22)),
        ("FootL", "ShinL", (0.16, 0.01, 0.22), (0.16, -0.16, 0.04)),
        ("ThighR", "Pelvis", (-0.14, 0.0, 0.98), (-0.16, -0.04, 0.58)),
        ("ShinR", "ThighR", (-0.16, -0.04, 0.58), (-0.16, 0.01, 0.22)),
        ("FootR", "ShinR", (-0.16, 0.01, 0.22), (-0.16, -0.16, 0.04)),
    ]
    arm = create_armature("Yokai_Tengu", bones)

    # --- A. VOXEL-REMESHED CRIMSON TENGU HEAD & FOREARM/HAND ANATOMY (~2,400 tris) ---
    head_parts = [
        {"kind": "capsule", "a": (0.0, -0.02, 1.68), "b": (0.0, -0.04, 1.85), "ra": 0.088, "rb": 0.082},
        {"kind": "ellipsoid", "pos": (0.0, -0.05, 1.91), "r": (0.120, 0.140, 0.140)},
        {"kind": "ellipsoid", "pos": (0.052, -0.172, 1.95), "r": (0.056, 0.040, 0.026), "rot": (0.0, 0.24, -0.15)},
        {"kind": "ellipsoid", "pos": (-0.052, -0.172, 1.95), "r": (0.056, 0.040, 0.026), "rot": (0.0, -0.24, 0.15)},
        {"kind": "ellipsoid", "pos": (0.082, -0.145, 1.875), "r": (0.048, 0.050, 0.042)},
        {"kind": "ellipsoid", "pos": (-0.082, -0.145, 1.875), "r": (0.048, 0.050, 0.042)},
        {"kind": "ellipsoid", "pos": (0.0, -0.135, 1.805), "r": (0.068, 0.064, 0.048)},
        # Bold Long Proud Tengu Nose!
        {"kind": "capsule", "a": (0.0, -0.165, 1.925), "b": (0.0, -0.345, 1.905), "ra": 0.040, "rb": 0.025},
        {"kind": "ellipsoid", "pos": (0.0, -0.360, 1.900), "r": (0.028, 0.030, 0.026)},
        # Pointed Tengu Ears
        {"kind": "capsule", "a": (0.110, -0.04, 1.895), "b": (0.180, 0.0, 1.995), "ra": 0.026, "rb": 0.008},
        {"kind": "capsule", "a": (-0.110, -0.04, 1.895), "b": (-0.180, 0.0, 1.995), "ra": 0.026, "rb": 0.008},
        # Muscular Crimson Forearms & Palms
        {"kind": "capsule", "a": (0.39, -0.04, 1.30), "b": (0.40, -0.20, 1.06), "ra": 0.058, "rb": 0.045},
        {"kind": "ellipsoid", "pos": (0.40, -0.235, 0.995), "r": (0.032, 0.050, 0.046)},
        {"kind": "capsule", "a": (-0.39, -0.04, 1.30), "b": (-0.38, -0.24, 1.10), "ra": 0.058, "rb": 0.045},
        {"kind": "ellipsoid", "pos": (-0.37, -0.275, 1.045), "r": (0.032, 0.050, 0.046)},
    ]
    skin_obj = build_voxel_anatomy_mesh("Yokai_Tengu_Skin", head_parts, voxel_size=0.011, smooth_iters=7, decimate_ratio=0.11)
    apply_box_uvs(skin_obj.data, scale=1.2)
    skin_obj.data.materials.append(mats["tengu_skin"])

    skin_segs = [
        ("Neck", (0, -0.02, 1.68), (0, -0.03, 1.81), 0.11),
        ("Head", (0, -0.03, 1.81), (0, -0.06, 2.02), 0.22),
        ("ForearmL", (0.39, -0.04, 1.30), (0.40, -0.20, 1.06), 0.08),
        ("HandL", (0.40, -0.20, 1.06), (0.40, -0.25, 0.94), 0.08),
        ("ForearmR", (-0.39, -0.04, 1.30), (-0.38, -0.24, 1.10), 0.08),
        ("HandR", (-0.38, -0.24, 1.10), (-0.36, -0.29, 1.02), 0.08),
    ]
    def tengu_skin_gate(co, bn):
        if co.z > 1.64 and bn not in ("Neck", "Head"):
            return False
        if co.z <= 1.64 and bn in ("Neck", "Head"):
            return False
        if bn in ("ForearmL", "HandL") and co.x < 0.0:
            return False
        if bn in ("ForearmR", "HandR") and co.x > 0.0:
            return False
        return True
    assign_capsule_weights_gated(skin_obj, arm, skin_segs, gate_fn=tengu_skin_gate, smooth_passes=1)

    # --- B. HIGH-DETAIL YAMABUSHI GARMENTS, ARMOR, 3-LAYER WINGS, FAN, KATANA (~10,000 tris) ---
    mb = DetailMeshBuilder("Yokai_Tengu_Details")

    # 1. Head Details: Glowing Eyes, Dramatic Eyebrows, Mustache, Full Raven Hair, Hexagonal Tokin Cap + Crimson Cord
    for sx in (-1.0, 1.0):
        mb.add_ellipsoid((sx * 0.048, -0.170, 1.928), 0.023, 0.015, 0.014, {"Head": 1.0}, mats["eye_amber"], n_seg=8, n_rings=4, rot_euler=(0, 0, -sx * 0.22))
        mb.add_spline_tube(
            [((sx * 0.015, -0.190, 1.945), 0.020), ((sx * 0.068, -0.194, 1.975), 0.018), ((sx * 0.130, -0.150, 1.995), 0.004)],
            {"Head": 1.0}, {"Head": 1.0}, mats["dark_hair"], n_seg=6, samples=1,
        )
        mb.add_spline_tube(
            [((sx * 0.016, -0.190, 1.856), 0.016), ((sx * 0.072, -0.193, 1.842), 0.013), ((sx * 0.130, -0.150, 1.812), 0.003)],
            {"Head": 1.0}, {"Head": 1.0}, mats["dark_hair"], n_seg=6, samples=1,
        )
    mb.add_ellipsoid((0, -0.180, 1.835), 0.040, 0.020, 0.013, {"Head": 1.0}, mats["mouth_dark"], n_seg=8, n_rings=4)
    for sx in (-1.0, 1.0):
        mb.add_spline_tube([((sx * 0.022, -0.190, 1.842), 0.007), ((sx * 0.022, -0.193, 1.825), 0.002)],
                           {"Head": 1.0}, {"Head": 1.0}, mats["ivory_tooth"], n_seg=5, samples=1)

    # Small Black-and-Gold Hexagonal Tokin Pillbox Cap (crisp plain lacquer + gold rim + crimson headband cord)
    mb.add_tube(
        [(0, -0.115, 1.995), (0, -0.125, 2.055), (0, -0.125, 2.068)],
        [0.056, 0.062, 0.050], [0.056, 0.062, 0.050],
        [{"Head": 1.0}] * 3, mats["lacquer_plain"], n_seg=6, flat=True,
    )
    mb.add_tube([(0, -0.115, 1.992), (0, -0.118, 2.008)], [0.060, 0.060], [0.060, 0.060], [{"Head": 1.0}] * 2, mats["gold"], n_seg=6, flat=True)
    cord_pts = [((Vector((math.sin(ci / 16.0 * math.tau) * 0.124, -0.052 - math.cos(ci / 16.0 * math.tau) * 0.144, 1.978))), 0.011) for ci in range(17)]
    mb.add_spline_tube(cord_pts, {"Head": 1.0}, {"Head": 1.0}, mats["yamabushi_crimson"], n_seg=5, samples=1, cap_start=False, cap_end=False)

    # Full Lush Symmetrical Mane of Swept Dark Raven Hair framing both sides & back of head
    for hi in range(22):
        ang = -1.35 + (hi / 21.0) * 2.70
        sx = math.sin(ang)
        mb.add_spline_tube(
            [
                ((sx * 0.115, -0.02 + abs(sx) * 0.03, 1.96), 0.038),
                ((sx * 0.180, 0.10, 1.96 - (hi % 3) * 0.03), 0.028),
                ((sx * 0.235, 0.24, 1.79 - (hi % 2) * 0.05), 0.005),
            ],
            {"Head": 0.9, "Neck": 0.1}, {"Head": 0.6, "Spine2": 0.4}, mats["dark_hair"], n_seg=6, samples=2,
        )

    # 2. Yamabushi White Kimono (tapered inward at shoulders so zero barrel collar!)
    mb.add_wrapped_shell(
        center_xy=(0.0, -0.01), z_bot=1.12, z_top=1.63,
        rx_bot=0.22, ry_bot=0.17, rx_top=0.175, ry_top=0.145,
        ang_start=0.0, ang_end=math.tau, thick=0.018, mat=mats["yamabushi_white"],
        weights_bot={"Pelvis": 0.5, "Spine1": 0.5}, weights_top={"Spine2": 1.0},
        segs_u=20, segs_v=6, fold_amp=0.012, fold_freq=8.0,
    )
    # Crossed V-Shaped Crimson & Gold Kimono Lapel Collar (Eri) framing neck smoothly
    for sx in (-1.0, 1.0):
        mb.add_spline_tube(
            [((sx * 0.095, -0.03, 1.70), 0.024), ((sx * 0.068, -0.14, 1.62), 0.022), ((0.0, -0.18, 1.49), 0.020)],
            {"Spine2": 1.0}, {"Spine2": 0.7, "Spine1": 0.3}, mats["yamabushi_crimson"], n_seg=6, samples=1, squash=(1.2, 0.50),
        )
    # Tailored Sloped White Kimono Sleeves (hugging shoulders cleanly without bulging outward!)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        ub, fb = f"UpperArm{side}", f"Forearm{side}"
        mb.add_tube(
            [(sgn * 0.20, -0.02, 1.63), (sgn * 0.30, -0.03, 1.48), (sgn * 0.38, -0.04, 1.32)],
            [0.082, 0.098, 0.110], [0.082, 0.110, 0.120],
            [{ub: 0.65, "Spine2": 0.35}, {ub: 1.0}, {ub: 0.65, fb: 0.35}],
            mats["yamabushi_white"], n_seg=12, profile_fn=lambda u, th: (1.0 + 0.06 * math.sin(th * 5.0), 0.0, 0.0),
        )
        fx = 0.395 if sgn > 0 else -0.385
        fy = -0.12 if sgn > 0 else -0.14
        mb.add_armor_plate(
            center=(fx + sgn * 0.038, fy, 1.18), width=0.105, height=0.19, depth=0.016,
            curve=0.18, rot_euler=(0.35, 0.0, sgn * math.pi * 0.5), weights={fb: 1.0}, mat=mats["lacquer_dark"],
        )
    mb.add_clawed_hand_digits((0.40, -0.24, 0.99), (0.0, -0.35, -0.94), (1.0, 0.0, 0.0), 0.022, 0.74, {"HandL": 1.0}, mats["tengu_skin"], mats["lacquer_plain"], grip=False)
    mb.add_clawed_hand_digits((-0.37, -0.28, 1.04), (0.0, -0.7, 0.7), (-1.0, 0.0, 0.0), 0.022, 0.74, {"HandR": 1.0}, mats["tengu_skin"], mats["lacquer_plain"], grip=True)

    # Baggy Pleated Crimson Hakama Trousers (Seamless waist skirt + 2 wide pleated trouser legs -> tapered shin ties!)
    mb.add_wrapped_shell(
        center_xy=(0.0, -0.01), z_bot=0.92, z_top=1.16,
        rx_bot=0.28, ry_bot=0.215, rx_top=0.23, ry_top=0.18,
        ang_start=0.0, ang_end=math.tau, thick=0.020, mat=mats["yamabushi_crimson"],
        weights_bot={"Pelvis": 0.6, "ThighL": 0.2, "ThighR": 0.2}, weights_top={"Pelvis": 0.9, "Spine1": 0.1},
        segs_u=20, segs_v=4, fold_amp=0.015, fold_freq=8.0,
    )
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        tb, sb, fb = f"Thigh{side}", f"Shin{side}", f"Foot{side}"
        mb.add_wrapped_shell(
            center_xy=(sgn * 0.135, -0.01), z_bot=0.42, z_top=1.02,
            rx_bot=0.110, ry_bot=0.115, rx_top=0.165, ry_top=0.175,
            ang_start=0.0, ang_end=math.tau, thick=0.020, mat=mats["yamabushi_crimson"],
            weights_bot={sb: 0.75, tb: 0.25}, weights_top={"Pelvis": 0.45, tb: 0.55},
            segs_u=14, segs_v=5, fold_amp=0.020, fold_freq=6.0, uv_u_scale=1.5,
        )
        mb.add_tube(
            [(sgn * 0.155, -0.01, 0.44), (sgn * 0.16, 0.01, 0.22)],
            [0.082, 0.058], [0.082, 0.058], [{sb: 0.55, tb: 0.45}, {sb: 1.0}],
            mats["yamabushi_white"], n_seg=10,
        )
        # High Single-Tooth Wooden Tengu-Geta Sandals grounded flush at Z = 0.0 (Tabi seated cleanly inside strap!)
        mb.add_ellipsoid((sgn * 0.16, -0.075, 0.200), 0.058, 0.115, 0.030, {fb: 1.0}, mats["yamabushi_white"], n_seg=10, n_rings=5)
        mb.add_spline_tube([((sgn * 0.16 - 0.050, -0.055, 0.195), 0.010), ((sgn * 0.16, -0.135, 0.225), 0.010), ((sgn * 0.16 + 0.050, -0.055, 0.195), 0.010)],
                           {fb: 1.0}, {fb: 1.0}, mats["yamabushi_crimson"], n_seg=5, samples=1)
        mb.add_armor_plate((sgn * 0.16, -0.08, 0.172), 0.122, 0.036, 0.25, 0.0, (math.pi * 0.5, 0, 0), {fb: 1.0}, mats["lacquer_red"], segs_x=2, segs_z=2)
        mb.add_armor_plate((sgn * 0.16, -0.05, 0.080), 0.112, 0.160, 0.042, 0.0, (0, 0, 0), {fb: 1.0}, mats["lacquer_red"], segs_x=2, segs_z=2)

    # 3. Dark-Lacquer Chest Cuirass with Gold Mon Crest + 6 Fluffy Ceremonial Yuigesa Pom-Poms!
    mb.add_wrapped_shell(
        center_xy=(0.0, -0.015), z_bot=1.20, z_top=1.64,
        rx_bot=0.228, ry_bot=0.178, rx_top=0.258, ry_top=0.192,
        ang_start=-math.pi * 0.70, ang_end=math.pi * 0.70, thick=0.022, mat=mats["lacquer_dark"],
        weights_bot={"Spine1": 0.75, "Pelvis": 0.25}, weights_top={"Spine2": 1.0},
        segs_u=16, segs_v=5,
    )
    mb.add_ellipsoid((0.0, -0.205, 1.47), 0.058, 0.016, 0.058, {"Spine2": 1.0}, mats["gold"], n_seg=10, n_rings=5)
    mb.add_ellipsoid((0.0, -0.213, 1.47), 0.030, 0.014, 0.030, {"Spine2": 1.0}, mats["yamabushi_crimson"], n_seg=8, n_rings=4)

    # 6 Fluffy Ceremonial Yuigesa Pom-Poms (3 Left, 3 Right — sculpted spiky wool rosettes!)
    for sx in (-1.0, 1.0):
        mb.add_spline_tube(
            [((sx * 0.13, -0.13, 1.68), 0.020), ((sx * 0.14, -0.198, 1.48), 0.020), ((sx * 0.13, -0.19, 1.24), 0.020)],
            {"Spine2": 1.0}, {"Spine1": 1.0}, mats["yamabushi_crimson"], n_seg=6, samples=1,
        )
        for pi, pz in enumerate((1.61, 1.46, 1.31)):
            wb = {"Spine2": 1.0} if pi < 2 else {"Spine1": 0.8, "Spine2": 0.2}
            c_pom = Vector((sx * 0.145, -0.212, pz))
            mb.add_ellipsoid(
                c_pom, 0.048, 0.040, 0.048, wb, mats["yuigesa_fluff"], n_seg=12, n_rings=7,
                deform_fn=lambda lx, ly, lz, u, th: (
                    lx * (1.0 + 0.26 * abs(math.sin(th * 5.0) * math.cos(u * 10.0))),
                    ly * (1.0 + 0.16 * abs(math.cos(th * 6.0))),
                    lz * (1.0 + 0.26 * abs(math.cos(u * 10.0) * math.sin(th * 4.0))),
                ),
            )
            mb.add_ellipsoid(c_pom + Vector((0, -0.022, 0)), 0.016, 0.015, 0.016, wb, mats["yamabushi_crimson"], n_seg=6, n_rings=4)

    # Crimson Waist Obi Sash + 3 Crisp Washi Ofuda Spirit Paper Scrolls hanging completely clear of hakama pleats!
    obi_pts = [((Vector((math.sin(i / 20.0 * math.tau) * 0.242, -math.cos(i / 20.0 * math.tau) * 0.192 - 0.01, 1.14)), 0.044)) for i in range(21)]
    mb.add_spline_tube(obi_pts, {"Pelvis": 0.65, "Spine1": 0.35}, {"Pelvis": 0.65, "Spine1": 0.35}, mats["yamabushi_crimson"], n_seg=8, samples=1, cap_start=False, cap_end=False, squash=(0.75, 1.3))
    for oi, (ox, oy, oz_rot) in enumerate([(-0.075, -0.242, -0.14), (0.01, -0.248, 0.04), (0.095, -0.238, 0.18)]):
        mb.add_ofuda_strip((ox, oy, 1.12), 0.054, 0.22, (-0.16, oz_rot, 0.0), {"Pelvis": 0.85, "Spine1": 0.15}, mats["ofuda_scroll"])

    # 4. Lacquered Sheathed Katana Sword cleanly at Left Hip (clear of chest cuirass!)
    kat_base = Vector((0.255, -0.02, 1.06))
    kat_dir = Vector((0.08, 0.84, -0.54)).normalized()
    kat_pts = [((kat_base + kat_dir * d + Vector((0, 0, 0.025 * (d ** 2))), 0.018 - 0.003 * d)) for d in (-0.22, 0.0, 0.30, 0.62, 0.86)]
    mb.add_spline_tube(kat_pts, {"Pelvis": 0.85, "Spine1": 0.15}, {"Pelvis": 0.85, "Spine1": 0.15}, mats["lacquer_plain"], n_seg=8, samples=2, squash=(0.65, 1.15))
    tsuba_p = kat_base - kat_dir * 0.22
    mb.add_ellipsoid(tsuba_p, 0.038, 0.010, 0.038, {"Pelvis": 1.0}, mats["gold"], n_seg=8, n_rings=4, rot_euler=kat_dir.to_track_quat('Y', 'Z').to_euler())
    mb.add_spline_tube([((tsuba_p, 0.017)), ((tsuba_p - kat_dir * 0.22, 0.015))], {"Pelvis": 1.0}, {"Pelvis": 1.0}, mats["yamabushi_crimson"], n_seg=7, samples=1, squash=(0.7, 1.1))
    mb.add_ellipsoid(kat_base + kat_dir * 0.87, 0.016, 0.022, 0.020, {"Pelvis": 1.0}, mats["gold"], n_seg=7, n_rings=4)

    # 5. Ornate Sculpted 7-Leaf Crimson-and-Gold Ha-Uchiwa Feather War Fan in Right Hand (`Fan`)
    fan_base = Vector((-0.36, -0.29, 1.02))
    fan_fwd = Vector((-0.24, -0.72, 0.65)).normalized()
    fan_side = Vector((0.92, -0.24, 0.16)).normalized()
    mb.add_tube([fan_base - fan_fwd * 0.16, fan_base + fan_fwd * 0.22], [0.018, 0.024], [0.018, 0.024], [{"Fan": 1.0}] * 2, mats["gold"], n_seg=8)
    pom = fan_base - fan_fwd * 0.17
    mb.add_spline_tube([((pom, 0.012)), ((pom + Vector((0, -0.02, -0.09)), 0.022)), ((pom + Vector((0, -0.03, -0.18)), 0.005))],
                       {"Fan": 1.0}, {"Fan": 1.0}, mats["yamabushi_crimson"], n_seg=6, samples=1)
    fan_hub = fan_base + fan_fwd * 0.20
    mb.add_ellipsoid(fan_hub, 0.050, 0.022, 0.050, {"Fan": 1.0}, mats["gold"], n_seg=9, n_rings=4)
    for fi in range(7):
        u_f = (fi / 6.0) * 2.0 - 1.0
        ang = u_f * 0.86
        fdir = (fan_fwd * math.cos(ang) + fan_side * math.sin(ang)).normalized()
        wax = (fan_side * math.cos(ang) - fan_fwd * math.sin(ang)).normalized()
        flen = 0.40 - abs(u_f) * 0.09
        mb.add_curved_feather(fan_hub, fdir, wax, flen, 0.088, 0.022, {"Fan": 1.0}, {"Fan": 1.0}, mats["fan_leaf"], scalloped=True)

    # 6. MAGNIFICENT 3-LAYER SCULPTED RAVEN WINGS (Total Wingspan ~2.60m, +-1.30m!)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        w1, w2, w3 = f"Wing_{side}1", f"Wing_{side}2", f"Wing_{side}3"
        arm_pts = [
            Vector((sgn * 0.12, 0.12, 1.60)),
            Vector((sgn * 0.36, 0.19, 1.75)),
            Vector((sgn * 0.62, 0.17, 1.82)),
            Vector((sgn * 0.86, 0.12, 1.73)),
        ]
        mb.add_tube(
            arm_pts, [0.052, 0.046, 0.034, 0.016], [0.040, 0.034, 0.026, 0.012],
            [{w1: 0.85, "Spine2": 0.15}, {w1: 0.45, w2: 0.55}, {w2: 0.45, w3: 0.55}, {w3: 1.0}],
            mats["raven_feather"], n_seg=8,
        )
        wing_normal = Vector((-sgn * 0.14, 0.96, 0.22)).normalized()

        # Layer 1 & 2: 14 Overlapping Primary & Secondary Flight Feathers (reaching +-1.30m span!)
        for f_i in range(14):
            t = f_i / 13.0
            if t < 0.34:
                root = arm_pts[0].lerp(arm_pts[1], t / 0.34)
                wb, wt = {w1: 1.0}, {w1: 0.7, w2: 0.3}
            elif t < 0.70:
                root = arm_pts[1].lerp(arm_pts[2], (t - 0.34) / 0.36)
                wb, wt = {w2: 1.0}, {w2: 0.65, w3: 0.35}
            else:
                root = arm_pts[2].lerp(arm_pts[3], (t - 0.70) / 0.30)
                wb, wt = {w3: 1.0}, {w3: 1.0}
            fdir = Vector((sgn * (0.08 + 0.68 * t), 0.16 - 0.08 * t, -0.94 + 0.96 * (t ** 1.15))).normalized()
            wax = fdir.cross(wing_normal).normalized()
            flen = 0.50 + 0.19 * math.sin(t * math.pi * 0.88)
            if t > 0.82:
                flen *= 0.70
            mb.add_curved_feather(root, fdir, wax, flen, 0.110 - 0.020 * t, 0.040, wb, wt, mats["raven_feather"])

        # Layer 2b: 11 Median Covert Feathers
        for c_i in range(11):
            t = c_i / 10.0
            root = arm_pts[0].lerp(arm_pts[2], t * 0.96) + Vector((0, 0.020, 0.015))
            wb = {w1: max(0.0, 1.0 - t * 1.4), w2: min(1.0, t * 1.4)}
            fdir = Vector((sgn * (0.14 + 0.60 * t), 0.24, -0.76 + 0.64 * t)).normalized()
            wax = fdir.cross(wing_normal).normalized()
            mb.add_curved_feather(root, fdir, wax, 0.36 + 0.10 * t, 0.105, 0.034, wb, wb, mats["raven_feather"])

        # Layer 3: 9 Lesser Shoulder Covert Feathers
        for s_i in range(9):
            t = s_i / 8.0
            root = arm_pts[0].lerp(arm_pts[2], t * 0.88) + Vector((0, 0.036, 0.028))
            wb = {w1: max(0.0, 1.0 - t * 1.3), w2: min(1.0, t * 1.3)}
            fdir = Vector((sgn * (0.18 + 0.52 * t), 0.28, -0.60 + 0.48 * t)).normalized()
            wax = fdir.cross(wing_normal).normalized()
            mb.add_curved_feather(root, fdir, wax, 0.21 + 0.06 * t, 0.095, 0.024, wb, wb, mats["raven_feather"])

    details_obj = mb.build_object(arm)

    # --- C. 5 EXPRESSIVE ARTICULATED ANIMATIONS (Idle, Walk, Run, Attack, Death) ---
    def tengu_idle(pb, t):
        w = t * math.tau
        b = asym_breath(t)
        sweep = math.sin(w)
        set_world_loc(pb["Pelvis"], 0.0, 0.0, -0.02 + b * 0.016)
        set_world_rot(pb["Spine1"], 3 + b * 2, 0, sweep * 3)
        set_world_rot(pb["Spine2"], 4 + b * 2, 0, sweep * 3)
        set_world_rot(pb["Head"], -5 - b * 2, 0, math.sin(w * 0.5) * 10)
        w1 = sweep * 12
        w2 = math.sin(w - 0.65) * 14
        w3 = math.sin(w - 1.25) * 12
        pb["Wing_L1"].rotation_euler = (math.radians(8), math.radians(-w1), math.radians(-10 + w1 * 0.3))
        pb["Wing_L2"].rotation_euler = (0, math.radians(-w2), math.radians(6))
        pb["Wing_L3"].rotation_euler = (0, math.radians(-w3), math.radians(5))
        pb["Wing_R1"].rotation_euler = (math.radians(8), math.radians(w1), math.radians(10 - w1 * 0.3))
        pb["Wing_R2"].rotation_euler = (0, math.radians(w2), math.radians(-6))
        pb["Wing_R3"].rotation_euler = (0, math.radians(w3), math.radians(-5))
        set_world_rot(pb["UpperArmR"], -18 + b * 4, 10, -6)
        set_world_rot(pb["ForearmR"], -28, 0, 10)
        set_world_rot(pb["Fan"], math.sin(w * 2) * 10, math.cos(w) * 12, 0)
        set_world_rot(pb["UpperArmL"], -6, -12, 8)
        set_world_rot(pb["ForearmL"], -24, 0, -8)
        set_world_rot(pb["ThighL"], -5, 0, 3)
        set_world_rot(pb["ShinL"], 9, 0, 0)
        set_world_rot(pb["FootL"], -4, 0, 0)
        set_world_rot(pb["ThighR"], 5, 0, -3)
        set_world_rot(pb["ShinR"], 7, 0, 0)
        set_world_rot(pb["FootR"], -12, 0, 0)

    def tengu_walk(pb, t):
        w = t * math.tau
        s, c = math.sin(w), math.cos(w)
        bob = abs(s) * 0.055
        set_world_loc(pb["Pelvis"], 0.0, 0.0, -0.05 + bob)
        set_world_rot(pb["Pelvis"], 5, s * 4, s * 6)
        set_world_rot(pb["Spine1"], 6, 0, -s * 6)
        set_world_rot(pb["Head"], -8, 0, s * 4)
        w1 = s * 22
        w2 = math.sin(w - 0.6) * 22
        pb["Wing_L1"].rotation_euler = (math.radians(14), math.radians(-w1), math.radians(-14 + w1 * 0.35))
        pb["Wing_L2"].rotation_euler = (0, math.radians(-w2), math.radians(8))
        pb["Wing_R1"].rotation_euler = (math.radians(14), math.radians(w1), math.radians(14 - w1 * 0.35))
        pb["Wing_R2"].rotation_euler = (0, math.radians(w2), math.radians(-8))
        set_world_rot(pb["ThighL"], s * 30 - 4, 0, 3)
        set_world_rot(pb["ShinL"], max(0.0, -c) * 40 + 6, 0, 0)
        set_world_rot(pb["ThighR"], -s * 30 - 4, 0, -3)
        set_world_rot(pb["ShinR"], max(0.0, c) * 40 + 6, 0, 0)
        set_world_rot(pb["UpperArmL"], -s * 22 - 8, -14, 6)
        set_world_rot(pb["ForearmL"], -28, 0, -6)
        set_world_rot(pb["UpperArmR"], s * 16 - 20, 14, -8)
        set_world_rot(pb["ForearmR"], -24, 0, 8)
        set_world_rot(pb["Fan"], 8 + c * 10, 0, 0)

    def tengu_run(pb, t):
        w = t * math.tau
        s = math.sin(w)
        set_world_loc(pb["Pelvis"], 0.0, -0.05, 0.24 + s * 0.12)
        set_world_rot(pb["Pelvis"], 24, 0, s * 4)
        set_world_rot(pb["Spine2"], 10, 0, 0)
        set_world_rot(pb["Head"], -28, 0, 0)
        w1 = s * 34
        w2 = math.sin(w - 0.55) * 32
        w3 = math.sin(w - 1.1) * 28
        pb["Wing_L1"].rotation_euler = (math.radians(18), math.radians(-w1), math.radians(-22 + w1 * 0.4))
        pb["Wing_L2"].rotation_euler = (0, math.radians(-w2), math.radians(12))
        pb["Wing_L3"].rotation_euler = (0, math.radians(-w3), math.radians(10))
        pb["Wing_R1"].rotation_euler = (math.radians(18), math.radians(w1), math.radians(22 - w1 * 0.4))
        pb["Wing_R2"].rotation_euler = (0, math.radians(w2), math.radians(-12))
        pb["Wing_R3"].rotation_euler = (0, math.radians(w3), math.radians(-10))
        set_world_rot(pb["UpperArmR"], -36, 18, -10)
        set_world_rot(pb["Fan"], -16, 12, 0)
        set_world_rot(pb["UpperArmL"], 24, -18, 12)
        set_world_rot(pb["ThighL"], -32, 0, 4)
        set_world_rot(pb["ShinL"], 54, 0, 0)
        set_world_rot(pb["ThighR"], -24, 0, -4)
        set_world_rot(pb["ShinR"], 46, 0, 0)

    def tengu_attack(pb, t):
        if t < 0.30:
            k = smootherstep(t / 0.30)
            set_world_loc(pb["Pelvis"], 0.0, 0.06 * k, 0.16 * k)
            set_world_rot(pb["Spine1"], -12 * k, 0, -20 * k)
            set_world_rot(pb["Spine2"], -10 * k, 0, -22 * k)
            pb["Wing_L1"].rotation_euler = (math.radians(-10 * k), math.radians(38 * k), math.radians(-24 * k))
            pb["Wing_L2"].rotation_euler = (0, math.radians(24 * k), 0)
            pb["Wing_R1"].rotation_euler = (math.radians(-10 * k), math.radians(-38 * k), math.radians(24 * k))
            pb["Wing_R2"].rotation_euler = (0, math.radians(-24 * k), 0)
            set_world_rot(pb["UpperArmR"], -18 - 88 * k, 28 * k, -16 * k)
            set_world_rot(pb["ForearmR"], -28 - 10 * k, 0, 10)
            set_world_rot(pb["Fan"], -30 * k, -16 * k, 0)
            set_world_rot(pb["UpperArmL"], -10 - 24 * k, -22 * k, 8)
            set_world_rot(pb["ThighL"], -16 * k, 0, 4)
            set_world_rot(pb["ShinL"], 28 * k, 0, 0)
        elif t < 0.50:
            u = (t - 0.30) / 0.20
            e = smootherstep(u) * 0.5 + ease_in_cubic(u) * 0.5
            set_world_loc(pb["Pelvis"], 0.0, 0.06 - 0.18 * e, 0.16 - 0.14 * e)
            set_world_rot(pb["Spine1"], -12 + 30 * e, 0, -20 + 50 * e)
            set_world_rot(pb["Spine2"], -10 + 28 * e, 0, -22 + 52 * e)
            pb["Wing_L1"].rotation_euler = (math.radians(-10 + 28 * e), math.radians(38 - 76 * e), math.radians(-24 + 46 * e))
            pb["Wing_L2"].rotation_euler = (0, math.radians(24 - 50 * e), math.radians(14 * e))
            pb["Wing_R1"].rotation_euler = (math.radians(-10 + 28 * e), math.radians(-38 + 76 * e), math.radians(24 - 46 * e))
            pb["Wing_R2"].rotation_euler = (0, math.radians(-24 + 50 * e), math.radians(-14 * e))
            set_world_rot(pb["UpperArmR"], -106 + 130 * e, 28 - 44 * e, -16 + 44 * e)
            set_world_rot(pb["ForearmR"], -38 + 20 * e, 0, 10 + 14 * e)
            set_world_rot(pb["Fan"], -30 + 82 * e, -16 + 38 * e, 0)
            set_world_rot(pb["UpperArmL"], -34 + 58 * e, -22, 8)
        else:
            inv = 1.0 - smootherstep((t - 0.50) / 0.50)
            set_world_loc(pb["Pelvis"], 0.0, -0.12 * inv, 0.02 * inv - 0.02 * (1 - inv))
            set_world_rot(pb["Spine1"], 18 * inv + 3 * (1 - inv), 0, 30 * inv)
            set_world_rot(pb["Spine2"], 18 * inv + 4 * (1 - inv), 0, 30 * inv)
            pb["Wing_L1"].rotation_euler = (math.radians(18 * inv + 8 * (1 - inv)), math.radians(-38 * inv), math.radians(22 * inv - 10 * (1 - inv)))
            pb["Wing_L2"].rotation_euler = (0, math.radians(-26 * inv), math.radians(14 * inv + 6 * (1 - inv)))
            pb["Wing_R1"].rotation_euler = (math.radians(18 * inv + 8 * (1 - inv)), math.radians(38 * inv), math.radians(-22 * inv + 10 * (1 - inv)))
            pb["Wing_R2"].rotation_euler = (0, math.radians(26 * inv), math.radians(-14 * inv - 6 * (1 - inv)))
            set_world_rot(pb["UpperArmR"], 24 * inv - 18 * (1 - inv), -16 * inv + 10 * (1 - inv), 28 * inv - 6 * (1 - inv))
            set_world_rot(pb["ForearmR"], -18 * inv - 28 * (1 - inv), 0, 10)
            set_world_rot(pb["Fan"], 52 * inv, 22 * inv, 0)
            set_world_rot(pb["UpperArmL"], 24 * inv - 6 * (1 - inv), -12, 8)

    def tengu_death(pb, t):
        e = smootherstep(min(1.0, t * 1.15))
        set_world_loc(pb["Pelvis"], 0.0, 0.28 * e, -0.78 * e)
        set_world_rot(pb["Pelvis"], 78 * e, 14 * e, 24 * e)
        set_world_rot(pb["Head"], 24 * e, 18 * e, 0)
        pb["Wing_L1"].rotation_euler = (math.radians(36 * e), math.radians(-52 * e), math.radians(36 * e))
        pb["Wing_L2"].rotation_euler = (0, math.radians(-36 * e), math.radians(30 * e))
        pb["Wing_R1"].rotation_euler = (math.radians(32 * e), math.radians(48 * e), math.radians(-32 * e))
        pb["Wing_R2"].rotation_euler = (0, math.radians(40 * e), math.radians(-28 * e))
        set_world_rot(pb["UpperArmR"], 24 * e, 36 * e, 0)
        set_world_rot(pb["UpperArmL"], 20 * e, -34 * e, 0)
        set_world_rot(pb["ThighL"], -20 * e, 0, 10 * e)
        set_world_rot(pb["ThighR"], -12 * e, 0, -10 * e)

    bake_action_to_nla(arm, "Idle", 52, tengu_idle, loop=True)
    bake_action_to_nla(arm, "Walk", 32, tengu_walk, loop=True)
    bake_action_to_nla(arm, "Run", 22, tengu_run, loop=True)
    bake_action_to_nla(arm, "Attack", 34, tengu_attack, loop=True)
    bake_action_to_nla(arm, "Death", 38, tengu_death, loop=False)

    return arm, [skin_obj, details_obj]


# ==============================================================================
# 7. EEVEE STUDIO PREVIEW RENDERER & GLB VERIFIER
# ==============================================================================

def render_preview_and_verify(glb_path, preview_png, cam_dist=3.9, target_z=1.18):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb_path)

    tris = 0
    min_z, max_z = 999.0, -999.0
    min_x, max_x = 999.0, -999.0
    for o in bpy.data.objects:
        if o.type == 'MESH' and o.name != 'Icosphere':
            tris += len(o.data.loop_triangles)
            for v in o.data.vertices:
                w = o.matrix_world @ v.co
                min_z, max_z = min(min_z, w.z), max(max_z, w.z)
                min_x, max_x = min(min_x, w.x), max(max_x, w.x)

    arm = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
    bones = len(arm.data.bones) if arm else 0
    acts = sorted(a.name for a in bpy.data.actions)
    sz_kb = os.path.getsize(glb_path) / 1024.0
    print(f"[VERIFY] {os.path.basename(glb_path)}: tris={tris}, bones={bones}, actions={acts}, "
          f"height={max_z - min_z:.2f}m (z={min_z:.2f}..{max_z:.2f}), span_x={max_x - min_x:.2f}m, size={sz_kb:.1f} KB")

    if arm and arm.animation_data:
        for tr in arm.animation_data.nla_tracks:
            tr.mute = True
        idle_act = next((a for a in bpy.data.actions if a.name == 'Idle' or a.name.startswith('Idle.')), None)
        if idle_act:
            arm.animation_data.action = idle_act
            if hasattr(arm.animation_data, "action_slot") and idle_act.slots:
                arm.animation_data.action_slot = idle_act.slots[0]
            bpy.context.scene.frame_set(10)
            bpy.context.view_layer.update()

    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items else 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = 1100
    scene.render.resolution_y = 1000
    try:
        scene.view_settings.view_transform = 'Standard'
    except Exception:
        pass

    world = bpy.data.worlds.new("Studio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.14, 0.13, 0.15, 1.0)
        bg.inputs[1].default_value = 0.85

    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=2.5, depth=0.04, location=(0, 0, -0.02))
    gnd = bpy.context.active_object
    gm = bpy.data.materials.new("Gnd")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.20, 0.18, 0.16, 1.0)
    gm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.88
    gnd.data.materials.append(gm)

    key = bpy.data.lights.new("Key", type='SUN')
    key.energy = 3.8
    key.color = (1.0, 0.94, 0.86)
    ko = bpy.data.objects.new("Key", key)
    scene.collection.objects.link(ko)
    ko.rotation_euler = (math.radians(46), math.radians(14), math.radians(-32))

    fill = bpy.data.lights.new("Fill", type='AREA')
    fill.energy = 240.0
    fill.color = (0.76, 0.86, 1.0)
    fill.size = 4.0
    fo = bpy.data.objects.new("Fill", fill)
    scene.collection.objects.link(fo)
    fo.location = (-2.8, -3.4, 2.0)
    fo.rotation_euler = (Vector((0, 0, target_z)) - fo.location).to_track_quat('-Z', 'Y').to_euler()

    rim = bpy.data.lights.new("Rim", type='AREA')
    rim.energy = 360.0
    rim.color = (1.0, 0.62, 0.30)
    rim.size = 3.5
    ro = bpy.data.objects.new("Rim", rim)
    scene.collection.objects.link(ro)
    ro.location = (2.4, 2.8, 2.7)
    ro.rotation_euler = (Vector((0, 0, target_z)) - ro.location).to_track_quat('-Z', 'Y').to_euler()

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 42.0
    cam_o = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam_o)
    cam_o.location = (cam_dist * 0.45, -cam_dist, target_z + 0.35)
    cam_o.rotation_euler = (Vector((0, 0, target_z)) - cam_o.location).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam_o

    os.makedirs(os.path.dirname(preview_png), exist_ok=True)
    scene.render.filepath = preview_png
    bpy.ops.render.render(write_still=True)
    print(f"[PREVIEW] Rendered -> {preview_png}")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(SCRATCH_DIR, exist_ok=True)
    only = None
    if "--oni" in sys.argv:
        only = "oni"
    elif "--tengu" in sys.argv:
        only = "tengu"

    if only in (None, "oni"):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = FPS
        arm, meshes = build_oni_v2()
        oni_path = export_glb(os.path.join(OUT_DIR, "yokai_oni.glb"), arm, meshes)
        render_preview_and_verify(oni_path, ONI_PREVIEW_OUT, cam_dist=3.9, target_z=1.22)

    if only in (None, "tengu"):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = FPS
        arm, meshes = build_tengu_v2()
        tengu_path = export_glb(os.path.join(OUT_DIR, "yokai_tengu.glb"), arm, meshes)
        render_preview_and_verify(tengu_path, TENGU_PREVIEW_OUT, cam_dist=3.9, target_z=1.12)

    print("V2 YOKAI ONI & TENGU BUILD COMPLETE!")


if __name__ == "__main__":
    main()
