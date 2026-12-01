"""
Blender 5.3 High-Detail Museum-Grade Yokai Rebuilder (v2):
  1. yokai_kitsune.glb  (Nine-Tailed Spirit Fox Kitsune — ~12k-15k tris, 1024x1024 PBR)
  2. yokai_kappa.glb    (Armored River Demon Kappa   — ~12k-15k tris, 1024x1024 PBR)

Conventions (matching game/src/render/WorldRenderer.ts & blender_export_yokai.py):
  - Blender -Y -> Three.js +Z (forward)
  - Blender +Z -> Three.js +Y (up)
  - Blender -X -> Character Right, +X -> Character Left
  - Feet grounded cleanly at Z = 0.0
  - Exact Animation Clips: Idle, Walk, Run, Attack, Death (NLA tracks)
  - WebP texture compression (quality 88), export_yup=True
"""

import math
import os
import tempfile
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "game", "public", "assets", "models")

SCRATCH_DIR = r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch"
KITSUNE_PREVIEW_OUT = os.path.join(SCRATCH_DIR, "yokai_kitsune_v2_preview.png")
KAPPA_PREVIEW_OUT = os.path.join(SCRATCH_DIR, "yokai_kappa_v2_preview.png")

FPS = 24
TEX_SIZE = 1024
_TMP_TEX_DIR = tempfile.mkdtemp(prefix="yokai_v2_tex_")


# ==============================================================================
# 1. 1024x1024 HAND-PAINTED SUMI-E PBR TEXTURE ENGINE
# ==============================================================================

def _hash_noise(gx, gy, seed=0):
    n = np.sin(gx * 127.1 + gy * 311.7 + seed * 74.7) * 43758.5453123
    return n - np.floor(n)


def fbm2d(u, v, octaves=5, freq=6.0, seed=0):
    """Smooth tileable multi-octave value noise in [0, 1]."""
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


def height_to_normal_sobel(h, strength=3.0):
    """Sobel 3x3 tangent-space normal map from scalar heightfield (H, W) in [0, 1]."""
    tl = np.roll(np.roll(h, 1, axis=0), 1, axis=1)
    tc = np.roll(h, 1, axis=0)
    tr = np.roll(np.roll(h, 1, axis=0), -1, axis=1)
    ml = np.roll(h, 1, axis=1)
    mr = np.roll(h, -1, axis=1)
    bl = np.roll(np.roll(h, -1, axis=0), 1, axis=1)
    bc = np.roll(h, -1, axis=0)
    br = np.roll(np.roll(h, -1, axis=0), -1, axis=1)

    gx = ((tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl)) * (0.25 * strength)
    gy = ((bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr)) * (0.25 * strength)
    nx = -gx
    ny = -gy
    nz = np.ones_like(h, dtype=np.float32)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1)
    return np.clip(rgb, 0.0, 1.0).astype(np.float32)


def _array_to_blender_image(name, rgb_or_gray, is_data=False):
    h, w = rgb_or_gray.shape[:2]
    if rgb_or_gray.ndim == 2:
        rgba = np.stack([rgb_or_gray, rgb_or_gray, rgb_or_gray, np.ones_like(rgb_or_gray)], axis=-1)
    elif rgb_or_gray.shape[2] == 3:
        rgba = np.concatenate([rgb_or_gray, np.ones((h, w, 1), dtype=np.float32)], axis=-1)
    else:
        rgba = rgb_or_gray
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False)
    img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel())
    img.update()
    png_path = os.path.join(_TMP_TEX_DIR, f"{name}.png")
    img.filepath_raw = png_path
    img.file_format = "PNG"
    img.save()
    img.pack()
    return img


def make_pbr_material(name, albedo_rgb, height_map, rough_map, metallic=0.0, normal_strength=1.2,
                      emission_rgb=None, emission_strength=0.0, coat_weight=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs and coat_weight > 0.0:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
        bsdf.inputs["Coat Roughness"].default_value = 0.14
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")

    alb_img = _array_to_blender_image(f"{name}_alb", albedo_rgb, is_data=False)
    alb_node = nt.nodes.new("ShaderNodeTexImage")
    alb_node.image = alb_img
    nt.links.new(tex_coord.outputs["UV"], alb_node.inputs["Vector"])
    nt.links.new(alb_node.outputs["Color"], bsdf.inputs["Base Color"])

    rgh_img = _array_to_blender_image(f"{name}_rgh", rough_map, is_data=True)
    rgh_node = nt.nodes.new("ShaderNodeTexImage")
    rgh_node.image = rgh_img
    nt.links.new(tex_coord.outputs["UV"], rgh_node.inputs["Vector"])
    nt.links.new(rgh_node.outputs["Color"], bsdf.inputs["Roughness"])

    if height_map is not None and normal_strength > 0.0:
        nrm_rgb = height_to_normal_sobel(height_map, strength=3.4)
        nrm_img = _array_to_blender_image(f"{name}_nrm", nrm_rgb, is_data=True)
        nrm_tex = nt.nodes.new("ShaderNodeTexImage")
        nrm_tex.image = nrm_img
        nrm_map = nt.nodes.new("ShaderNodeNormalMap")
        nrm_map.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_coord.outputs["UV"], nrm_tex.inputs["Vector"])
        nt.links.new(nrm_tex.outputs["Color"], nrm_map.inputs["Color"])
        nt.links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

    if emission_rgb is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (emission_rgb[0], emission_rgb[1], emission_rgb[2], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    return mat


def make_emissive_material(name, color_rgb, strength=3.0, roughness=0.14):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (color_rgb[0], color_rgb[1], color_rgb[2], 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Emission Color"].default_value = (color_rgb[0], color_rgb[1], color_rgb[2], 1.0)
    bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def build_uv_grid(size=TEX_SIZE):
    lin = np.linspace(0.0, 1.0, size, endpoint=False, dtype=np.float32)
    u, v = np.meshgrid(lin, lin)
    return u, v


def generate_kitsune_materials():
    """1024x1024 hand-painted PBR material suite for Nine-Tailed Shrine Fox Kitsune."""
    u, v = build_uv_grid(TEX_SIZE)
    mats = {}

    # Fine directional fur brushwork + soft undercoat shading
    fur_fine = fbm2d(u * 10.0, v * 2.0, octaves=5, freq=18.0, seed=101)
    fur_clump = fbm2d(u * 4.0, v * 1.4, octaves=4, freq=9.0, seed=107)
    soft_grad = fbm2d(u, v, octaves=3, freq=4.0, seed=113)
    fur_h = fur_fine * 0.65 + fur_clump * 0.25 + soft_grad * 0.10

    # 1. Kitsune Body Fur (ivory-pearl + sweeping vermilion kumadori shoulder/flank flames + gold flecks)
    # In add_sculpted_tube along -Y, u=0.25 is dorsal spine (+Z), u=0.75 is belly (-Z), u=0/0.5 are flanks!
    flank_dist = np.minimum(np.abs(u - 0.0), np.minimum(np.abs(u - 1.0), np.abs(u - 0.5)))
    flame_wave = np.sin(v * math.pi * 5.0 + soft_grad * 2.5) * 0.06
    kum_flank = np.clip(1.0 - np.abs(flank_dist + flame_wave - 0.08) * 14.0, 0.0, 1.0) * np.clip(np.sin(v * math.pi), 0.0, 1.0)
    kum_band = np.clip((kum_flank - 0.42) * 3.5, 0.0, 1.0)
    ink_edge = np.clip((kum_flank - 0.28) * 5.0, 0.0, 1.0) * (1.0 - kum_band)
    base_r = 0.95 + 0.03 * soft_grad - 0.08 * fur_fine - 0.05 * fur_clump
    base_g = 0.91 + 0.03 * soft_grad - 0.08 * fur_fine - 0.06 * fur_clump
    base_b = 0.84 + 0.03 * soft_grad - 0.07 * fur_fine - 0.05 * fur_clump
    kr = base_r * (1.0 - kum_band) + (0.82 - 0.08 * fur_fine) * kum_band - 0.26 * ink_edge
    kg = base_g * (1.0 - kum_band) + (0.14 - 0.04 * fur_fine) * kum_band - 0.28 * ink_edge
    kb = base_b * (1.0 - kum_band) + (0.10 - 0.03 * fur_fine) * kum_band - 0.25 * ink_edge
    mats["kitsune_body"] = make_pbr_material(
        "Mat_KitsuneBodyFur",
        np.stack([kr, kg, kb], axis=-1),
        fur_h,
        np.clip(0.56 + 0.26 * fur_fine - 0.08 * kum_band, 0.38, 0.90),
        normal_strength=1.35,
    )

    # 2. Kitsune Face Fur (symmetrical Okami-style crimson kumadori eyeliner sweeps + forehead sacred crest!)
    # u=0.25 is TOP CENTER of head (+Z); u=0.0 and u=0.5 are LEFT/RIGHT sides; u=0.75 is chin (-Z)
    u_top_off = ((u - 0.25 + 0.5) % 1.0) - 0.5  # -0.5..0.5 where 0.0 = top center!
    u_abs = np.abs(u_top_off) * 2.0               # 0.0 = top center, 0.5 = side cheeks/eyes, 1.0 = chin
    # Sweeping calligraphy eyeliner wings curving up & back from eyes (v ~ 0.35..0.62, u_abs ~ 0.28..0.52)
    eye_arc_v = 0.56 - (u_abs - 0.26) * 0.55
    kum_eye = np.exp(-((u_abs - 0.34) / 0.14) ** 2 - ((v - eye_arc_v) / 0.048) ** 2)
    # Cheek brushstroke curl below eye
    cheek_arc_v = 0.42 - (u_abs - 0.44) * 0.40
    kum_cheek = np.exp(-((u_abs - 0.50) / 0.12) ** 2 - ((v - cheek_arc_v) / 0.036) ** 2)
    # Sacred forehead flame/diamond bindi on top center (u_abs ~ 0, v ~ 0.44)
    kum_forehead = np.exp(-(u_abs / 0.085) ** 2 - ((v - 0.44) / 0.11) ** 2)
    face_raw = np.maximum(kum_eye, np.maximum(kum_cheek * 0.9, kum_forehead))
    face_mark = np.clip((face_raw - 0.38) * 3.8, 0.0, 1.0)
    face_ink = np.clip((face_raw - 0.28) * 5.0, 0.0, 1.0) * (1.0 - face_mark) * 0.35
    fr = base_r * (1.0 - face_mark) + (0.84 - 0.07 * fur_fine) * face_mark - face_ink
    fg = base_g * (1.0 - face_mark) + (0.12 - 0.04 * fur_fine) * face_mark - face_ink
    fb = base_b * (1.0 - face_mark) + (0.09 - 0.03 * fur_fine) * face_mark - face_ink
    mats["kitsune_face"] = make_pbr_material(
        "Mat_KitsuneFaceFur",
        np.stack([fr, fg, fb], axis=-1),
        fur_h,
        np.clip(0.54 + 0.24 * fur_fine, 0.38, 0.86),
        normal_strength=1.3,
    )

    # 3. Kitsune Clean Ruff / Cream Fur (rich warm ivory with golden sheen)
    mats["kitsune_ruff"] = make_pbr_material(
        "Mat_KitsuneRuffFur",
        np.stack([
            np.clip(base_r + 0.02, 0.0, 1.0),
            np.clip(base_g + 0.01, 0.0, 1.0),
            np.clip(base_b - 0.01, 0.0, 1.0),
        ], axis=-1),
        fur_h,
        np.clip(0.58 + 0.24 * fur_fine, 0.42, 0.88),
        normal_strength=1.4,
    )

    # 4. Kitsune Celestial Tail Fur (pearl cream -> warm imperial gold -> vermilion flame -> dark sumi-e ink tip!)
    tf = fbm2d(u * 12.0, v * 2.2, octaves=5, freq=18.0, seed=127)
    flame_edge = np.sin(u * math.pi * 10.0) * 0.06 + (tf - 0.5) * 0.08
    v_eff = np.clip(v + flame_edge, 0.0, 1.0)
    gold_band = np.clip(np.sin(np.clip((v_eff - 0.25) / 0.55, 0.0, 1.0) * math.pi), 0.0, 1.0) * 0.72
    red_t = np.clip((v_eff - 0.58) / 0.26, 0.0, 1.0)
    ink_t = np.clip((v_eff - 0.84) / 0.14, 0.0, 1.0)
    ttr = 0.95 * (1.0 - red_t) + 0.84 * red_t - 0.09 * tf
    ttg = (0.91 - 0.16 * gold_band) * (1.0 - red_t) + 0.16 * red_t - 0.08 * tf
    ttb = (0.82 - 0.44 * gold_band) * (1.0 - red_t) + 0.10 * red_t - 0.06 * tf
    ttr = ttr * (1.0 - ink_t) + 0.07 * ink_t
    ttg = ttg * (1.0 - ink_t) + 0.06 * ink_t
    ttb = ttb * (1.0 - ink_t) + 0.08 * ink_t
    mats["kitsune_tail"] = make_pbr_material(
        "Mat_KitsuneTailFur",
        np.stack([ttr, ttg, ttb], axis=-1),
        tf * 0.85 + fur_clump * 0.15,
        np.clip(0.52 + 0.26 * tf - 0.08 * ink_t, 0.36, 0.86),
        normal_strength=1.45,
    )

    # 5. Kitsune Ink-Dipped Paws (pearl white top -> vermilion wrist band -> dark sumi-e ink paws)
    band_red = np.clip(1.0 - np.abs(v - 0.56) * 14.0, 0.0, 1.0)
    dark_paw = np.clip((v - 0.64) / 0.22, 0.0, 1.0)
    pr = base_r * (1.0 - band_red) + 0.78 * band_red
    pg = base_g * (1.0 - band_red) + 0.14 * band_red
    pb_c = base_b * (1.0 - band_red) + 0.10 * band_red
    pr = pr * (1.0 - dark_paw) + (0.08 + 0.04 * fur_fine) * dark_paw
    pg = pg * (1.0 - dark_paw) + (0.07 + 0.04 * fur_fine) * dark_paw
    pb_c = pb_c * (1.0 - dark_paw) + (0.09 + 0.04 * fur_fine) * dark_paw
    mats["kitsune_paw"] = make_pbr_material(
        "Mat_KitsunePawsInk",
        np.stack([pr, pg, pb_c], axis=-1),
        fur_h,
        np.clip(0.54 + 0.22 * fur_fine - 0.12 * dark_paw, 0.34, 0.84),
        normal_strength=1.25,
    )

    # 6. Inner Ear Velvety Crimson Fur
    mats["ear_inner"] = make_pbr_material(
        "Mat_KitsuneEarInner",
        np.stack([
            0.78 + 0.10 * soft_grad - 0.10 * fur_fine,
            0.22 + 0.08 * soft_grad - 0.06 * fur_fine,
            0.20 + 0.06 * soft_grad - 0.05 * fur_fine,
        ], axis=-1),
        fur_h,
        np.clip(0.68 + 0.20 * fur_fine, 0.50, 0.92),
        normal_strength=1.15,
    )

    # 7. Crimson-and-Gold Brocade Silk Temple Scarf
    weave = (np.sin(u * 180.0) * np.sin(v * 180.0)) * 0.5 + 0.5
    sn = fbm2d(u * 2.0, v * 3.0, octaves=4, freq=10.0, seed=131)
    edge_gold = ((u < 0.11) | (u > 0.89)).astype(np.float32)
    diamond = ((np.abs(np.sin(u * math.pi * 10.0) * np.sin(v * math.pi * 24.0)) > 0.78) & (u > 0.16) & (u < 0.84)).astype(np.float32) * 0.82
    g_mask = np.clip(edge_gold + diamond, 0.0, 1.0)
    sr = (0.72 + 0.14 * sn - 0.05 * weave) * (1.0 - g_mask) + (0.90 + 0.06 * sn) * g_mask
    sg = (0.09 + 0.05 * sn) * (1.0 - g_mask) + (0.68 + 0.06 * sn) * g_mask
    sb = (0.08 + 0.04 * sn) * (1.0 - g_mask) + (0.18 + 0.04 * sn) * g_mask
    mats["shrine_brocade"] = make_pbr_material(
        "Mat_ShrineBrocade",
        np.stack([sr, sg, sb], axis=-1),
        weave * 0.35 + g_mask * 0.40 + sn * 0.25,
        np.clip(0.40 + 0.22 * weave - 0.15 * g_mask, 0.20, 0.72),
        metallic=0.18,
        normal_strength=1.05,
    )

    # 8. Braided Crimson-and-Gold Shimenawa Collar Rope
    strand = np.sin((u * 12.0 + v * 20.0) * math.pi)
    is_gold_strand = np.clip((strand - 0.15) * 4.0, 0.0, 1.0)
    rope_h = np.abs(strand) * 0.7 + fbm2d(u * 6.0, v * 6.0, octaves=3, freq=14.0, seed=137) * 0.3
    rr = 0.68 * (1.0 - is_gold_strand) + 0.88 * is_gold_strand
    rg = 0.11 * (1.0 - is_gold_strand) + 0.68 * is_gold_strand
    rb = 0.09 * (1.0 - is_gold_strand) + 0.20 * is_gold_strand
    mats["shimenawa_red_gold"] = make_pbr_material(
        "Mat_ShimenawaRedGold",
        np.stack([rr, rg, rb], axis=-1),
        rope_h,
        np.clip(0.55 - 0.22 * is_gold_strand, 0.28, 0.78),
        metallic=0.25,
        normal_strength=1.65,
    )

    # 9. Hammered Brass Suzu Shrine Bell
    ham = fbm2d(u, v, octaves=5, freq=18.0, seed=149)
    mats["brass"] = make_pbr_material(
        "Mat_HammeredBrass",
        np.stack([0.88 + 0.08 * ham, 0.68 + 0.08 * ham, 0.24 + 0.06 * ham], axis=-1),
        ham,
        np.clip(0.20 + 0.22 * (1.0 - ham), 0.12, 0.46),
        metallic=0.92,
        normal_strength=1.1,
    )

    # 10. Carved Jade Magatama Jewel (luminous translucent emerald-jade)
    vein = fbm2d(u * 2.0, v * 2.0, octaves=5, freq=8.0, seed=151)
    mats["jade"] = make_pbr_material(
        "Mat_CarvedJade",
        np.stack([0.08 + 0.16 * vein, 0.64 + 0.24 * vein, 0.44 + 0.18 * vein], axis=-1),
        vein * 0.4,
        np.clip(0.14 + 0.14 * (1.0 - vein), 0.08, 0.32),
        normal_strength=0.65,
        emission_rgb=(0.14, 0.86, 0.60),
        emission_strength=0.65,
        coat_weight=0.85,
    )

    # 11. Crisp White-and-Crimson Shide Paper Charms
    p_tex = fbm2d(u, v, octaves=3, freq=14.0, seed=157)
    red_border = ((u < 0.13) | (u > 0.87)).astype(np.float32)
    spr = (0.96 - 0.04 * p_tex) * (1.0 - red_border) + 0.82 * red_border
    spg = (0.94 - 0.04 * p_tex) * (1.0 - red_border) + 0.12 * red_border
    spb = (0.90 - 0.04 * p_tex) * (1.0 - red_border) + 0.10 * red_border
    mats["shide_paper"] = make_pbr_material(
        "Mat_ShidePaper",
        np.stack([spr, spg, spb], axis=-1),
        p_tex * 0.45,
        np.clip(0.76 + 0.12 * p_tex, 0.64, 0.92),
        normal_strength=0.65,
    )

    # 12. Dark Ink (Nose, Eyeliner, Claws)
    mats["dark_ink"] = make_pbr_material(
        "Mat_DarkInk",
        np.stack([
            0.05 + 0.04 * soft_grad,
            0.04 + 0.03 * soft_grad,
            0.06 + 0.04 * soft_grad,
        ], axis=-1),
        soft_grad * 0.3,
        np.clip(0.24 + 0.18 * soft_grad, 0.14, 0.48),
        normal_strength=0.6,
    )

    # 13. Glowing Emissives (Amber Spirit Eyes & Gold-Cyan Kitsunebi Orbs)
    mats["eye_amber"] = make_emissive_material("Mat_EyeAmber", (1.0, 0.70, 0.08), strength=3.6, roughness=0.08)
    mats["kitsunebi_core"] = make_emissive_material("Mat_KitsunebiCore", (1.0, 0.92, 0.55), strength=3.8, roughness=0.10)
    mats["kitsunebi_aura"] = make_emissive_material("Mat_KitsunebiAura", (0.28, 0.92, 1.0), strength=2.6, roughness=0.14)

    return mats


def generate_kappa_materials():
    """1024x1024 hand-painted PBR material suite for Armored River Demon Kappa."""
    u, v = build_uv_grid(TEX_SIZE)
    mats = {}

    # 1. Reptilian-Amphibian Scaled Jade-Emerald Skin (warped organic diamond scales + moss mottle + wet sheen)
    warp_u = fbm2d(u, v, octaves=3, freq=6.0, seed=205) - 0.5
    warp_v = fbm2d(u, v, octaves=3, freq=6.0, seed=209) - 0.5
    su = (u + warp_u * 0.05) * 28.0
    sv = (v + warp_v * 0.05) * 24.0 + np.mod(np.floor(su), 2.0) * 0.5
    fx = (su - np.floor(su)) - 0.5
    fy = (sv - np.floor(sv)) - 0.5
    # Diamond/hexagonal overlapping reptilian scale profile
    d_scale = np.abs(fx) * 1.15 + np.abs(fy) * 0.95
    scale_dome = np.clip(1.0 - d_scale * 1.35, 0.0, 1.0) ** 0.65
    scale_groove = np.clip((d_scale - 0.52) * 5.0, 0.0, 1.0)
    mottle = fbm2d(u, v, octaves=5, freq=7.0, seed=211)
    fine_skin = fbm2d(u * 2.0, v * 2.0, octaves=4, freq=18.0, seed=223)
    spots = np.clip((mottle - 0.56) * 4.2, 0.0, 1.0)
    kr = 0.14 + 0.15 * mottle - 0.07 * spots + 0.05 * scale_dome - 0.06 * scale_groove + 0.02 * fine_skin
    kg = 0.40 + 0.22 * mottle - 0.14 * spots + 0.09 * scale_dome - 0.12 * scale_groove + 0.03 * fine_skin
    kb = 0.17 + 0.10 * mottle - 0.05 * spots + 0.04 * scale_dome - 0.06 * scale_groove + 0.02 * fine_skin
    mats["kappa_skin"] = make_pbr_material(
        "Mat_KappaScaledSkin",
        np.stack([kr, kg, kb], axis=-1),
        scale_dome * 0.55 + mottle * 0.30 + fine_skin * 0.15 - scale_groove * 0.25,
        np.clip(0.24 + 0.20 * (1.0 - scale_dome) + 0.12 * spots, 0.14, 0.52),
        normal_strength=1.40,
        coat_weight=0.35,
    )

    # 2. Ancient Tortoiseshell Carapace (concentric growth rings + moss patina + weathered dark-gold edge)
    dist_c = np.sqrt((u - 0.5) ** 2 + (v - 0.5) ** 2) * 2.0
    rings = np.sin(dist_c * 22.0 * math.pi) * 0.5 + 0.5
    shn = fbm2d(u, v, octaves=5, freq=10.0, seed=229)
    moss = np.clip((fbm2d(u * 1.4, v * 1.4, octaves=4, freq=8.0, seed=233) - 0.56) * 4.0, 0.0, 1.0)
    rim_gold = np.clip((dist_c - 0.78) * 4.2, 0.0, 1.0)
    shr = (0.24 + 0.14 * shn + 0.08 * rings) * (1.0 - 0.45 * moss) + 0.14 * moss + 0.32 * rim_gold
    shg = (0.20 + 0.12 * shn + 0.07 * rings) * (1.0 - 0.20 * moss) + 0.34 * moss + 0.24 * rim_gold
    shb = (0.10 + 0.06 * shn + 0.04 * rings) * (1.0 - 0.40 * moss) + 0.10 * moss + 0.08 * rim_gold
    mats["kappa_shell"] = make_pbr_material(
        "Mat_KappaCarapace",
        np.stack([shr, shg, shb], axis=-1),
        rings * 0.45 + shn * 0.38 - rim_gold * 0.35,
        np.clip(0.38 + 0.28 * moss + 0.15 * shn, 0.24, 0.84),
        normal_strength=1.70,
    )

    # 3. Ochre Segmented Plastron & Snapping Turtle Beak
    bseg = np.abs(np.sin(v * 7.0 * math.pi)) ** 0.45
    bn = fbm2d(u * 2.0, v, octaves=4, freq=10.0, seed=241)
    bbr = 0.72 + 0.12 * bn - 0.20 * (1.0 - bseg)
    bbg = 0.56 + 0.10 * bn - 0.16 * (1.0 - bseg)
    bbb = 0.26 + 0.06 * bn - 0.08 * (1.0 - bseg)
    mats["kappa_plastron"] = make_pbr_material(
        "Mat_KappaPlastron",
        np.stack([bbr, bbg, bbb], axis=-1),
        bseg * 0.58 + bn * 0.42,
        np.clip(0.46 + 0.22 * bn, 0.30, 0.76),
        normal_strength=1.35,
    )

    # 4. Golden-Jade Sara Dish Rim & Carapace Trim
    gn = fbm2d(u, v, octaves=4, freq=14.0, seed=251)
    mats["golden_jade"] = make_pbr_material(
        "Mat_KappaGoldenRim",
        np.stack([0.62 + 0.14 * gn, 0.58 + 0.12 * gn, 0.22 + 0.08 * gn], axis=-1),
        gn,
        np.clip(0.24 + 0.20 * (1.0 - gn), 0.14, 0.48),
        metallic=0.72,
        normal_strength=1.05,
    )

    # 5. Wet Ink-Black Hair Fringe
    hstr = fbm2d(u * 14.0, v * 1.5, octaves=4, freq=18.0, seed=257)
    mats["wet_hair"] = make_pbr_material(
        "Mat_KappaWetHair",
        np.stack([0.04 + 0.06 * hstr, 0.05 + 0.06 * hstr, 0.07 + 0.08 * hstr], axis=-1),
        hstr,
        np.clip(0.22 + 0.24 * (1.0 - hstr), 0.14, 0.52),
        normal_strength=1.40,
        coat_weight=0.45,
    )

    # 6. Braided Straw/Hemp Shimenawa Rope Harness
    twist = np.sin((u * 14.0 + v * 18.0) * math.pi) * 0.5 + 0.5
    fiber = fbm2d(u * 6.0, v * 6.0, octaves=3, freq=18.0, seed=263)
    mats["hemp_rope"] = make_pbr_material(
        "Mat_KappaHempRope",
        np.stack([
            0.56 + 0.16 * twist - 0.08 * fiber,
            0.44 + 0.14 * twist - 0.06 * fiber,
            0.24 + 0.09 * twist - 0.04 * fiber,
        ], axis=-1),
        twist * 0.72 + fiber * 0.28,
        np.clip(0.80 + 0.14 * (1.0 - twist), 0.68, 0.96),
        normal_strength=1.60,
    )

    # 7. Woven Reed & Lotus-Leaf Skirt / Bamboo Bracers
    reed = np.sin(u * 32.0 * math.pi) * 0.5 + 0.5
    rn = fbm2d(u * 2.0, v * 4.0, octaves=4, freq=12.0, seed=269)
    mats["reed_skirt"] = make_pbr_material(
        "Mat_KappaReedSkirt",
        np.stack([
            0.34 + 0.14 * reed + 0.08 * rn,
            0.46 + 0.14 * reed + 0.10 * rn,
            0.18 + 0.08 * reed + 0.04 * rn,
        ], axis=-1),
        reed * 0.62 + rn * 0.38,
        np.clip(0.66 + 0.20 * (1.0 - reed), 0.48, 0.90),
        normal_strength=1.40,
    )

    # 8. Dried Yellow-Paper Ofuda Wards (with inked calligraphy glyphs & crimson seal)
    pn = fbm2d(u, v, octaves=4, freq=12.0, seed=277)
    glyph_col = np.clip(1.0 - np.abs(u - 0.5) * 6.0, 0.0, 1.0)
    glyph_strokes = ((np.sin(v * 26.0 * math.pi + np.sin(u * 14.0 * math.pi)) > 0.35) & (glyph_col > 0.2) & (v > 0.18) & (v < 0.84)).astype(np.float32)
    seal_red = ((np.abs(u - 0.5) < 0.14) & (np.abs(v - 0.86) < 0.06)).astype(np.float32)
    or_ = (0.88 + 0.06 * pn) * (1.0 - glyph_strokes) * (1.0 - seal_red) + 0.08 * glyph_strokes + 0.78 * seal_red
    og_ = (0.76 + 0.06 * pn) * (1.0 - glyph_strokes) * (1.0 - seal_red) + 0.07 * glyph_strokes + 0.12 * seal_red
    ob_ = (0.34 + 0.06 * pn) * (1.0 - glyph_strokes) * (1.0 - seal_red) + 0.07 * glyph_strokes + 0.10 * seal_red
    mats["ofuda"] = make_pbr_material(
        "Mat_OfudaWard",
        np.stack([or_, og_, ob_], axis=-1),
        pn * 0.5,
        np.clip(0.76 + 0.14 * pn, 0.62, 0.92),
        normal_strength=0.75,
    )

    # 9. Bone Talisman & Claws (aged ivory bone)
    ridge = np.sin(v * 22.0 * math.pi) * 0.5 + 0.5
    grain = fbm2d(u * 5.0, v, octaves=4, freq=12.0, seed=281)
    tip_g = np.clip(v * 1.15, 0.0, 1.0)
    mats["bone_claw"] = make_pbr_material(
        "Mat_BoneClaw",
        np.stack([
            0.34 + 0.54 * tip_g + 0.06 * grain,
            0.29 + 0.51 * tip_g + 0.06 * grain,
            0.22 + 0.42 * tip_g + 0.04 * grain,
        ], axis=-1),
        ridge * 0.45 * (1.0 - tip_g * 0.5) + grain * 0.55,
        np.clip(0.56 - 0.24 * tip_g + 0.12 * grain, 0.24, 0.80),
        normal_strength=1.25,
    )

    # 10. River-Stone Prayer Beads
    st = fbm2d(u, v, octaves=4, freq=10.0, seed=293)
    mats["river_stone"] = make_pbr_material(
        "Mat_RiverStoneBeads",
        np.stack([0.14 + 0.10 * st, 0.20 + 0.12 * st, 0.22 + 0.12 * st], axis=-1),
        st,
        np.clip(0.28 + 0.22 * (1.0 - st), 0.18, 0.56),
        normal_strength=0.95,
    )

    # 11. Emissives: Glowing Aqua-Turquoise Sara Water + Fierce Amber Eyes
    mats["kappa_water"] = make_emissive_material("Mat_KappaWater", (0.14, 0.94, 0.88), strength=2.6, roughness=0.05)
    mats["eye_amber"] = make_emissive_material("Mat_EyeAmber", (1.0, 0.68, 0.08), strength=3.6, roughness=0.10)

    return mats


# ==============================================================================
# 2. SCULPTURAL BMESH BUILDER WITH WEIGHTED VERTEX-GROUP TRACKING
# ==============================================================================

class RiggedMeshBuilder:
    """Builds multi-material sculpted organic geometry with exact smooth per-bone vertex weights."""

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
        # Keep top 4 influences (glTF WebGL skinning limit) and normalize to 1.0
        items = [(k, float(w)) for k, w in weights_dict.items() if w > 1e-4]
        items.sort(key=lambda kv: kv[1], reverse=True)
        items = items[:4]
        total = sum(w for _, w in items)
        if total <= 1e-6:
            return
        for bname, w in items:
            d[self.vg_index(bname)] = w / total

    def add_loft(self, rings, mat, cap_start=True, cap_end=True, uv_u_scale=1.0, uv_v_scale=1.0):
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
            row0 = bm_rings[r_i]
            row1 = bm_rings[r_i + 1]
            for s_i in range(n_seg):
                s_next = (s_i + 1) % n_seg
                u0 = (s_i / n_seg) * uv_u_scale
                u1 = ((s_i + 1) / n_seg) * uv_u_scale
                try:
                    f = self.bm.faces.new((row0[s_i], row0[s_next], row1[s_next], row1[s_i]))
                    f.material_index = m_idx
                    f.smooth = True
                    for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                        loop[self.uv_layer].uv = uv
                except ValueError:
                    pass

        if cap_start and n_seg >= 3:
            center_p = sum((Vector(p) for p in rings[0][0]), Vector()) / n_seg
            cv = self.bm.verts.new(center_p)
            self.set_weights(cv, rings[0][1])
            row0 = bm_rings[0]
            for s_i in range(n_seg):
                s_next = (s_i + 1) % n_seg
                try:
                    f = self.bm.faces.new((cv, row0[s_next], row0[s_i]))
                    f.material_index = m_idx
                    f.smooth = True
                    for loop in f.loops:
                        loop[self.uv_layer].uv = (0.5, 0.05)
                except ValueError:
                    pass

        if cap_end and n_seg >= 3:
            center_p = sum((Vector(p) for p in rings[-1][0]), Vector()) / n_seg
            cv = self.bm.verts.new(center_p)
            self.set_weights(cv, rings[-1][1])
            row1 = bm_rings[-1]
            for s_i in range(n_seg):
                s_next = (s_i + 1) % n_seg
                try:
                    f = self.bm.faces.new((cv, row1[s_i], row1[s_next]))
                    f.material_index = m_idx
                    f.smooth = True
                    for loop in f.loops:
                        loop[self.uv_layer].uv = (0.5, 0.95)
                except ValueError:
                    pass

    def add_sculpted_tube(self, centers, radii_x, radii_y, weights_list, mat, n_seg=12,
                          profile_fn=None, cap_start=True, cap_end=True, uv_u_scale=1.0, uv_v_scale=1.0,
                          closed_loop=False):
        n = len(centers)
        rings = []
        prev_right = Vector((1.0, 0.0, 0.0))

        for i in range(n):
            c = Vector(centers[i])
            if closed_loop:
                p_prev = Vector(centers[(i - 1) % n])
                p_next = Vector(centers[(i + 1) % n])
                tang = (p_next - p_prev).normalized()
            elif i == 0:
                tang = (Vector(centers[1]) - c).normalized()
            elif i == n - 1:
                tang = (c - Vector(centers[n - 2])).normalized()
            else:
                tang = (Vector(centers[i + 1]) - Vector(centers[i - 1])).normalized()
            if tang.length < 1e-6:
                tang = Vector((0.0, 0.0, 1.0))

            up_ref = Vector((0.0, -1.0, 0.0)) if abs(tang.z) > 0.9 else Vector((0.0, 0.0, 1.0))
            right = tang.cross(up_ref)
            if right.length < 1e-5:
                right = prev_right
            else:
                right.normalize()
                if right.dot(prev_right) < 0:
                    right = -right
            fwd = right.cross(tang).normalized()
            prev_right = right

            rx = radii_x[i]
            ry = radii_y[i]
            u_frac = i / max(1, n - 1)
            pts = []
            for s in range(n_seg):
                th = (s / n_seg) * math.pi * 2.0
                scale_r = 1.0
                ox = 0.0
                oy = 0.0
                if profile_fn is not None:
                    scale_r, ox, oy = profile_fn(u_frac, th)
                lx = math.cos(th) * rx * scale_r + ox
                ly = math.sin(th) * ry * scale_r + oy
                pts.append(c + right * lx + fwd * ly)
            rings.append((pts, weights_list[i]))

        if closed_loop and rings:
            rings.append((list(rings[0][0]), rings[0][1]))
            cap_start = False
            cap_end = False

        self.add_loft(rings, mat, cap_start=cap_start, cap_end=cap_end,
                      uv_u_scale=uv_u_scale, uv_v_scale=uv_v_scale)

    def add_sculpted_ellipsoid(self, center, rx, ry, rz, weights, mat, n_seg=14, n_rings=9,
                               rot_euler=(0.0, 0.0, 0.0), deform_fn=None):
        rot_m = Euler(rot_euler, "XYZ").to_matrix()
        c = Vector(center)
        rings = []
        for r_i in range(1, n_rings):
            phi = (r_i / n_rings) * math.pi
            sp = math.sin(phi)
            cp = -math.cos(phi)
            u_frac = r_i / n_rings
            pts = []
            for s in range(n_seg):
                th = (s / n_seg) * math.pi * 2.0
                lx = math.cos(th) * sp * rx
                ly = math.sin(th) * sp * ry
                lz = cp * rz
                if deform_fn is not None:
                    lx, ly, lz = deform_fn(lx, ly, lz, u_frac, th)
                pts.append(c + rot_m @ Vector((lx, ly, lz)))
            rings.append((pts, weights))
        self.add_loft(rings, mat, cap_start=True, cap_end=True)

    def add_fur_tuft(self, pts, rad_start, flat_ratio, weights_base, weights_tip, mat, n_seg=6):
        """Sharp curved painterly fur/hair/ruff blade tapering cleanly to a fine tip."""
        n = len(pts)
        rxs, rys, wl = [], [], []
        for i in range(n):
            t = i / max(1, n - 1)
            swell = math.sin(min(1.0, t * 1.15) * math.pi * 0.72) * 0.35 + (1.0 - t) * 0.85
            r = max(0.003, rad_start * (swell * (1.0 - t ** 1.4) + 0.04))
            rxs.append(r)
            rys.append(r * flat_ratio)
            w = {}
            for k, v in weights_base.items():
                w[k] = w.get(k, 0.0) + v * (1.0 - t * 0.75)
            for k, v in weights_tip.items():
                w[k] = w.get(k, 0.0) + v * (t * 0.75)
            wl.append(w)
        self.add_sculpted_tube(pts, rxs, rys, wl, mat, n_seg=n_seg, cap_start=True, cap_end=True)

    def add_shide_paper(self, anchor, dir_down, face_normal, width, seg_len, weights_top, weights_bot, mat):
        """Crisp folded zigzag Japanese Shide lightning-paper charm with real thickness."""
        d = Vector(dir_down).normalized()
        nrm = Vector(face_normal).normalized()
        side = d.cross(nrm)
        if side.length < 1e-4:
            side = d.cross(Vector((1, 0, 0)))
        side.normalize()
        nrm = side.cross(d).normalized()
        p = Vector(anchor)

        # 5 zigzag paper folds
        zig_pts = [
            (0.0, 0.0, 0.65),
            (0.0, 1.0, 0.85),
            (0.8, 1.0, 0.85),
            (0.8, 2.0, 0.95),
            (-0.4, 2.0, 0.95),
            (-0.4, 3.1, 1.0),
            (0.7, 3.1, 1.0),
            (0.7, 4.1, 0.85),
        ]
        rings = []
        thick = 0.005
        for idx, (sx, dy, w_sc) in enumerate(zig_pts):
            t = idx / (len(zig_pts) - 1)
            cp = p + d * (dy * seg_len) + side * (sx * width * 0.55) + nrm * ((idx % 2) * 0.008)
            hw = width * 0.5 * w_sc
            wdict = {}
            for k, v in weights_top.items():
                wdict[k] = wdict.get(k, 0.0) + v * (1.0 - t)
            for k, v in weights_bot.items():
                wdict[k] = wdict.get(k, 0.0) + v * t
            pts = [
                cp - side * hw - nrm * thick,
                cp + side * hw - nrm * thick,
                cp + side * hw + nrm * thick,
                cp - side * hw + nrm * thick,
            ]
            rings.append((pts, wdict))
        self.add_loft(rings, mat, cap_start=True, cap_end=True)

    def add_ofuda_talisman(self, anchor, dir_down, face_normal, width, length, weights, mat):
        """Slightly fluttering rectangular paper Ofuda ward talisman."""
        d = Vector(dir_down).normalized()
        nrm = Vector(face_normal).normalized()
        side = d.cross(nrm)
        if side.length < 1e-4:
            side = d.cross(Vector((1, 0, 0)))
        side.normalize()
        nrm = side.cross(d).normalized()
        p0 = Vector(anchor)
        thick = 0.004
        rings = []
        for i in range(6):
            t = i / 5.0
            curl = math.sin(t * math.pi * 1.1) * 0.022
            cp = p0 + d * (t * length) + nrm * curl
            hw = width * 0.5 * (1.0 - 0.08 * t)
            pts = [
                cp - side * hw - nrm * thick,
                cp + side * hw - nrm * thick,
                cp + side * hw + nrm * thick,
                cp - side * hw + nrm * thick,
            ]
            rings.append((pts, weights))
        self.add_loft(rings, mat, cap_start=True, cap_end=True)

    def add_braided_ring(self, center, major_r, tilt_euler, tube_r, weights, mat, n_steps=28, n_strands=3):
        """Twisted multi-strand braided Shimenawa collar ring with sculptural rope silhouette."""
        rot_m = Euler(tilt_euler, "XYZ").to_matrix()
        c = Vector(center)
        for st in range(n_strands):
            phase0 = (st / n_strands) * math.pi * 2.0
            pts = []
            rads = []
            for i in range(n_steps):
                th = (i / n_steps) * math.pi * 2.0
                twist_a = th * 7.0 + phase0
                # Bulge gently thicker at front (-Y) like an authentic ceremonial Shimenawa
                swell = 1.0 + 0.35 * max(0.0, -math.sin(th))
                off_r = math.cos(twist_a) * tube_r * 0.55 * swell
                off_z = math.sin(twist_a) * tube_r * 0.55 * swell
                local_p = Vector((
                    math.cos(th) * (major_r + off_r),
                    math.sin(th) * (major_r * 1.08 + off_r),
                    off_z,
                ))
                pts.append(c + rot_m @ local_p)
                rads.append(tube_r * 0.52 * swell)
            self.add_sculpted_tube(
                pts, rads, rads, [weights] * n_steps, mat,
                n_seg=6, closed_loop=True, uv_u_scale=1.0, uv_v_scale=4.0,
            )

    def add_leaf_plate(self, root, dir_out, dir_side, length, width, arch, weights, mat):
        """Sculpted curved reed/lotus leaf blade for Kappa's waist skirt."""
        d = Vector(dir_out).normalized()
        s = Vector(dir_side).normalized()
        n = d.cross(s).normalized()
        p0 = Vector(root)
        rings = []
        for i in range(6):
            t = i / 5.0
            w = width * math.sin(max(0.08, min(0.96, 0.25 + t * 0.72)) * math.pi)
            thick = 0.008 * (1.0 - 0.5 * t)
            bend = math.sin(t * math.pi) * arch
            cp = p0 + d * (t * length) + n * bend
            pts = [
                cp - s * w * 0.5,
                cp + n * thick,
                cp + s * w * 0.5,
                cp - n * thick,
            ]
            rings.append((pts, weights))
        self.add_loft(rings, mat, cap_start=True, cap_end=True)

    def build_object(self, arm_obj):
        mesh = bpy.data.meshes.new(self.name)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(mesh)
        self.bm.free()

        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        for m in self.materials:
            obj.data.materials.append(m)
        for vg_name in self.vg_names:
            obj.vertex_groups.new(name=vg_name)

        obj.parent = arm_obj
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj
        return obj


# ==============================================================================
# 3. ARMATURE & MULTI-CLIP NLA ANIMATION ENGINE
# ==============================================================================

def create_armature(name, bone_specs):
    arm_data = bpy.data.armatures.new(name + "_Armature")
    arm_obj = bpy.data.objects.new(name + "_Rig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    ebones = {}
    for bname, pname, head, tail in bone_specs:
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        if pname and pname in ebones:
            eb.parent = ebones[pname]
        ebones[bname] = eb

    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
    return arm_obj


def set_world_rot(pb, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    """Apply exact world-space Euler XYZ rotation cleanly in bone-local pose space."""
    R = pb.bone.matrix_local.to_3x3()
    Mx = Matrix.Rotation(math.radians(rx_deg), 3, "X")
    My = Matrix.Rotation(math.radians(ry_deg), 3, "Y")
    Mz = Matrix.Rotation(math.radians(rz_deg), 3, "Z")
    M_w = Mz @ Mx @ My
    M_l = R.inverted() @ M_w @ R
    pb.rotation_euler = M_l.to_euler("XYZ")


def set_world_loc(pb, wx=0.0, wy=0.0, wz=0.0):
    R = pb.bone.matrix_local.to_3x3()
    pb.location = R.inverted() @ Vector((wx, wy, wz))


def bake_action_to_nla(arm_obj, clip_name, num_frames, pose_fn, loop=True):
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()

    action = bpy.data.actions.new(name=clip_name)
    arm_obj.animation_data.action = action
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")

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
            if pb.location.length > 1e-5 or pb.name in ("Root", "Pelvis") or pb.name.startswith("Orb"):
                pb.keyframe_insert(data_path="location", frame=f)

    reset_bones()
    bpy.ops.object.mode_set(mode="OBJECT")

    track = arm_obj.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, 0, action)
    strip.action_frame_start = 0
    strip.action_frame_end = num_frames
    arm_obj.animation_data.action = None
    return action


def export_yokai_glb(filename, arm_obj, mesh_obj):
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=88,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_nla_strips_merged_animation_name="",
        export_frame_step=1,
        export_force_sampling=True,
        export_def_bones=True,
        export_skins=True,
        export_all_influences=False,
    )

    # Stats printout for verification
    mesh = mesh_obj.data
    tris = sum(max(1, len(p.vertices) - 2) for p in mesh.polygons)
    verts = len(mesh.vertices)
    bones = len(arm_obj.data.bones)
    clips = [t.name for t in arm_obj.animation_data.nla_tracks]
    coords = [v.co for v in mesh.vertices]
    min_z = min(c.z for c in coords)
    max_z = max(c.z for c in coords)
    min_y = min(c.y for c in coords)
    max_y = max(c.y for c in coords)
    sz = os.path.getsize(out_path) / 1024.0
    print(
        f"[EXPORTED] {filename}: {sz:.1f} KB | verts={verts} tris={tris} bones={bones} "
        f"| height={max_z - min_z:.2f}m (Z {min_z:.3f}..{max_z:.2f}) length={max_y - min_y:.2f}m | clips={clips}"
    )
    return out_path


# ==============================================================================
# 4. MODEL A: HIGH-DETAIL KYUBI-NO-KITSUNE (Nine-Tailed Spirit Fox)
# ==============================================================================

def build_kitsune_v2():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = generate_kitsune_materials()

    # Skeleton (~45 bones: Root + Spine/Head/Ears + 4 two-bone legs + 2 Scarf + 2 Shide + 9*2 Tails + 5 Kitsunebi Orbs)
    bones = [
        ("Root", None, (0.0, 0.0, 0.0), (0.0, 0.0, 0.20)),
        ("Pelvis", "Root", (0.0, 0.34, 0.80), (0.0, 0.14, 0.83)),
        ("Spine1", "Pelvis", (0.0, 0.14, 0.83), (0.0, -0.18, 0.88)),
        ("Spine2", "Spine1", (0.0, -0.18, 0.88), (0.0, -0.48, 0.96)),
        ("Neck", "Spine2", (0.0, -0.48, 0.96), (0.0, -0.66, 1.24)),
        ("Head", "Neck", (0.0, -0.66, 1.24), (0.0, -1.04, 1.21)),
        ("EarL", "Head", (0.10, -0.66, 1.36), (0.17, -0.69, 1.62)),
        ("EarR", "Head", (-0.10, -0.66, 1.36), (-0.17, -0.69, 1.62)),
        # 4 articulated digitigrade fox legs
        ("FL_Upper", "Spine2", (0.15, -0.44, 0.84), (0.17, -0.40, 0.44)),
        ("FL_Lower", "FL_Upper", (0.17, -0.40, 0.44), (0.17, -0.47, 0.06)),
        ("FR_Upper", "Spine2", (-0.15, -0.44, 0.84), (-0.17, -0.40, 0.44)),
        ("FR_Lower", "FR_Upper", (-0.17, -0.40, 0.44), (-0.17, -0.47, 0.06)),
        ("BL_Upper", "Pelvis", (0.16, 0.34, 0.82), (0.18, 0.47, 0.44)),
        ("BL_Lower", "BL_Upper", (0.18, 0.47, 0.44), (0.17, 0.36, 0.06)),
        ("BR_Upper", "Pelvis", (-0.16, 0.34, 0.82), (-0.18, 0.47, 0.44)),
        ("BR_Lower", "BR_Upper", (-0.18, 0.47, 0.44), (-0.17, 0.36, 0.06)),
        # Flowing brocade silk scarf ribbons + front shide charm pendulum
        ("ScarfL", "Spine2", (0.20, -0.50, 0.98), (0.34, -0.22, 0.78)),
        ("ScarfR", "Spine2", (-0.20, -0.50, 0.98), (-0.34, -0.22, 0.78)),
        ("CharmFront", "Spine2", (0.0, -0.74, 0.94), (0.0, -0.78, 0.68)),
    ]

    # 9 Fanning Imperial Tails (each with Base + Tip bone — crown reaches ~2.1m!)
    tail_specs = []
    for i in range(9):
        u_t = (i - 4.0) / 4.0  # -1..1
        yaw = u_t * 1.15
        tier_lift = 0.14 if (i % 2 == 0) else -0.05
        elev = 0.56 - abs(u_t) * 0.18 + tier_lift
        b_dir = Vector((math.sin(yaw) * math.cos(elev), math.cos(yaw) * math.cos(elev), math.sin(elev))).normalized()
        t_dir = (b_dir + Vector((math.sin(yaw) * 0.12, 0.04, 0.36))).normalized()
        p0 = Vector((math.sin(yaw) * 0.11, 0.44, 0.84 + (1.0 - abs(u_t)) * 0.06))
        p1 = p0 + b_dir * 0.54
        p2 = p1 + t_dir * 0.60
        bones.append((f"Tail{i}_A", "Pelvis", tuple(p0), tuple(p1)))
        bones.append((f"Tail{i}_B", f"Tail{i}_A", tuple(p1), tuple(p2)))
        tail_specs.append((i, p0, p1, p2, u_t))

    # 5 Floating Kitsunebi Spirit Orbs orbiting delicately among the 9 tails!
    orb_rest_positions = [
        (-0.82, 0.62, 1.48),
        (-0.42, 0.74, 1.84),
        (0.00, 0.80, 1.96),
        (0.42, 0.74, 1.84),
        (0.82, 0.62, 1.48),
    ]
    for oi, opos in enumerate(orb_rest_positions):
        bones.append((f"Orb{oi}", "Pelvis", opos, (opos[0], opos[1], opos[2] + 0.18)))

    arm = create_armature("Yokai_Kitsune", bones)
    mb = RiggedMeshBuilder("Yokai_Kitsune_Mesh")

    # 1. SCULPTED VULPINE TORSO (arched neck base, deep muscular chest, narrow tucked waist, haunches)
    def body_prof(u_f, th):
        keel = 1.0 + 0.10 * max(0.0, -math.sin(th)) * math.sin(u_f * math.pi)
        return keel, 0.0, 0.0

    mb.add_sculpted_tube(
        centers=[
            (0.0, 0.46, 0.80),
            (0.0, 0.34, 0.82),
            (0.0, 0.18, 0.81),
            (0.0, 0.00, 0.82),
            (0.0, -0.18, 0.87),
            (0.0, -0.36, 0.92),
            (0.0, -0.52, 1.00),
            (0.0, -0.60, 1.11),
        ],
        radii_x=[0.155, 0.21, 0.185, 0.165, 0.195, 0.225, 0.205, 0.160],
        radii_y=[0.155, 0.22, 0.195, 0.180, 0.240, 0.275, 0.235, 0.170],
        weights_list=[
            {"Pelvis": 1.0},
            {"Pelvis": 0.82, "Spine1": 0.18},
            {"Pelvis": 0.35, "Spine1": 0.65},
            {"Spine1": 0.92, "Pelvis": 0.08},
            {"Spine1": 0.45, "Spine2": 0.55},
            {"Spine2": 0.90, "Spine1": 0.10},
            {"Spine2": 0.55, "Neck": 0.45},
            {"Neck": 0.85, "Spine2": 0.15},
        ],
        mat=mats["kitsune_body"],
        n_seg=22,
        profile_fn=body_prof,
        uv_u_scale=1.0,
        uv_v_scale=1.5,
    )

    # Muscular haunch caps & shoulder blades for richer anatomical volume
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        mb.add_sculpted_ellipsoid(
            (sgn * 0.14, 0.30, 0.80), 0.10, 0.16, 0.15,
            {"Pelvis": 0.8, "Spine1": 0.2}, mats["kitsune_body"], n_seg=12, n_rings=8,
            rot_euler=(0.15, 0.0, -sgn * 0.15),
        )
        mb.add_sculpted_ellipsoid(
            (sgn * 0.15, -0.40, 0.92), 0.095, 0.14, 0.15,
            {"Spine2": 0.85, "Neck": 0.15}, mats["kitsune_body"], n_seg=12, n_rings=8,
            rot_euler=(-0.22, 0.0, sgn * 0.15),
        )

    # 2. DEEP SCULPTED LAYERED RUFF MANE TUFTS (flared imperial collar framing the Shimenawa & Suzu bell!)
    for tier, (n_tufts, rad_ring, z_base, y_off, tuft_len, rad_t) in enumerate([
        (14, 0.185, 1.15, -0.57, 0.22, 0.056),
        (14, 0.225, 1.04, -0.53, 0.28, 0.064),
    ]):
        for i in range(n_tufts):
            ang = (i / n_tufts) * math.pi * 2.0 + tier * 0.20
            sx = math.sin(ang)
            sy = -math.cos(ang)
            # Leave clean center chest window (-35 deg .. +35 deg in front) so Shimenawa, Suzu bell & Jade Magatama shine!
            if sy < -0.78 and abs(sx) < 0.56:
                continue
            flare_x = 1.45 if sy < 0.1 else 1.0
            p0 = Vector((sx * rad_ring, y_off + sy * (rad_ring * 0.72), z_base - max(0.0, -sy) * 0.04))
            p1 = p0 + Vector((sx * 0.12 * flare_x, sy * 0.06, -tuft_len * 0.48))
            p2 = p1 + Vector((sx * 0.09 * flare_x, sy * 0.05, -tuft_len * 0.42))
            p3 = p2 + Vector((sx * 0.04 * flare_x, sy * 0.03, -tuft_len * 0.28))
            mb.add_fur_tuft(
                [tuple(p0), tuple(p1), tuple(p2), tuple(p3)],
                rad_t * (1.05 if sy < -0.1 else 0.85),
                0.55,
                {"Neck": 0.65, "Spine2": 0.35},
                {"Spine2": 0.90, "Neck": 0.10},
                mats["kitsune_ruff"],
                n_seg=6,
            )

    # 3. GRACEFUL NECK & SCULPTED ARISTOCRATIC VULPINE HEAD
    mb.add_sculpted_tube(
        [(0.0, -0.56, 1.06), (0.0, -0.63, 1.17), (0.0, -0.67, 1.28)],
        [0.16, 0.135, 0.125], [0.17, 0.145, 0.135],
        [{"Neck": 0.7, "Spine2": 0.3}, {"Neck": 0.85, "Head": 0.15}, {"Head": 0.85, "Neck": 0.15}],
        mats["kitsune_ruff"], n_seg=16,
    )

    # Sculpted fox head cranium -> brow & cheek flare -> sharp tapered snout
    def fox_head_prof(u_f, th):
        cheek = 1.0 + 0.16 * math.exp(-((u_f - 0.34) * 4.5) ** 2) * (math.cos(th) ** 2)
        brow = 1.0 + 0.08 * math.exp(-((u_f - 0.38) * 5.0) ** 2) * max(0.0, math.sin(th))
        jaw_flat = 1.0 - 0.14 * max(0.0, -math.sin(th)) * max(0.0, (u_f - 0.45))
        return cheek * brow * jaw_flat, 0.0, 0.0

    mb.add_sculpted_tube(
        [
            (0.0, -0.56, 1.30),
            (0.0, -0.67, 1.31),
            (0.0, -0.78, 1.29),
            (0.0, -0.90, 1.25),
            (0.0, -1.03, 1.225),
            (0.0, -1.14, 1.215),
        ],
        [0.125, 0.162, 0.148, 0.100, 0.056, 0.025],
        [0.125, 0.152, 0.132, 0.088, 0.050, 0.024],
        [{"Head": 1.0}] * 6,
        mats["kitsune_face"],
        n_seg=22,
        profile_fn=fox_head_prof,
    )
    # Dark ink nose pad + sculpted lower jaw ridge
    mb.add_sculpted_ellipsoid((0.0, -1.16, 1.218), 0.028, 0.024, 0.020, {"Head": 1.0}, mats["dark_ink"], n_seg=10, n_rings=6)
    mb.add_sculpted_tube(
        [(0.0, -0.94, 1.195), (0.0, -1.04, 1.192), (0.0, -1.11, 1.198)],
        [0.056, 0.036, 0.016], [0.024, 0.018, 0.012],
        [{"Head": 1.0}] * 3, mats["kitsune_ruff"], n_seg=10,
    )

    # Forehead flame/crown crest tuft + cheek whisker ruffs + fierce proud almond eyes + inner/outer ears
    mb.add_fur_tuft(
        [(0.0, -0.70, 1.40), (0.0, -0.62, 1.46), (0.0, -0.53, 1.48)],
        0.042, 0.50, {"Head": 1.0}, {"Head": 1.0}, mats["kitsune_tail"], n_seg=6,
    )

    for side, sgn in (("L", 1.0), ("R", -1.0)):
        eb = f"Ear{side}"
        # 3 layered cheek whisker-fur tufts per side
        for ti, (z_off, y_b, l_sc) in enumerate([(0.02, 0.0, 1.0), (-0.02, 0.02, 0.88), (-0.055, 0.03, 0.72)]):
            mb.add_fur_tuft(
                [
                    (sgn * 0.12, -0.74 + y_b, 1.25 + z_off),
                    (sgn * 0.23, -0.67 + y_b, 1.23 + z_off),
                    (sgn * 0.31, -0.57 + y_b, 1.20 + z_off),
                ],
                0.048 * l_sc, 0.45, {"Head": 1.0}, {"Head": 1.0}, mats["kitsune_ruff"], n_seg=6,
            )

        # Dark ink eyeliner sweep + fierce golden-amber almond spirit eye (cleanly seated on cheek slope!)
        mb.add_fur_tuft(
            [(sgn * 0.068, -0.905, 1.304), (sgn * 0.116, -0.840, 1.334), (sgn * 0.150, -0.775, 1.362)],
            0.022, 0.45, {"Head": 1.0}, {"Head": 1.0}, mats["dark_ink"], n_seg=6,
        )
        mb.add_sculpted_ellipsoid(
            (sgn * 0.096, -0.858, 1.315), 0.044, 0.028, 0.020,
            {"Head": 1.0}, mats["dark_ink"], n_seg=10, n_rings=6,
            rot_euler=(0.14, sgn * 0.26, -sgn * 0.50),
        )
        mb.add_sculpted_ellipsoid(
            (sgn * 0.100, -0.864, 1.316), 0.036, 0.025, 0.014,
            {"Head": 1.0}, mats["eye_amber"], n_seg=10, n_rings=6,
            rot_euler=(0.14, sgn * 0.26, -sgn * 0.50),
        )

        # Sleek Tall Pointed Fox Ear (~1.58-1.64m height): outer crimson/ink-tipped shell + crimson inner fur + inner tuft
        mb.add_sculpted_tube(
            [
                (sgn * 0.095, -0.66, 1.37),
                (sgn * 0.120, -0.67, 1.46),
                (sgn * 0.145, -0.68, 1.55),
                (sgn * 0.165, -0.692, 1.63),
            ],
            [0.082, 0.064, 0.035, 0.006],
            [0.044, 0.032, 0.018, 0.005],
            [{"Head": 0.4, eb: 0.6}, {eb: 1.0}, {eb: 1.0}, {eb: 1.0}],
            mats["kitsune_tail"], n_seg=12,
        )
        mb.add_sculpted_tube(
            [
                (sgn * 0.096, -0.684, 1.38),
                (sgn * 0.120, -0.692, 1.46),
                (sgn * 0.142, -0.698, 1.54),
            ],
            [0.050, 0.038, 0.016],
            [0.018, 0.014, 0.008],
            [{"Head": 0.35, eb: 0.65}, {eb: 1.0}, {eb: 1.0}],
            mats["ear_inner"], n_seg=10,
        )
        mb.add_fur_tuft(
            [(sgn * 0.09, -0.68, 1.39), (sgn * 0.13, -0.71, 1.45), (sgn * 0.15, -0.73, 1.49)],
            0.022, 0.55, {eb: 1.0}, {eb: 1.0}, mats["kitsune_ruff"], n_seg=5,
        )

    # 4. 4 SLENDER MUSCULAR LEGS WITH ELBOW/HOCK TUFTS & INK-DIPPED 3-TOED PAWS AT Z=0
    leg_defs = [
        ("FL", 1.0, [(0.15, -0.44, 0.85), (0.17, -0.42, 0.64), (0.17, -0.40, 0.44), (0.17, -0.44, 0.24), (0.17, -0.47, 0.055)], "Spine2", True),
        ("FR", -1.0, [(-0.15, -0.44, 0.85), (-0.17, -0.42, 0.64), (-0.17, -0.40, 0.44), (-0.17, -0.44, 0.24), (-0.17, -0.47, 0.055)], "Spine2", True),
        ("BL", 1.0, [(0.16, 0.34, 0.84), (0.19, 0.42, 0.64), (0.18, 0.47, 0.44), (0.17, 0.41, 0.23), (0.17, 0.36, 0.055)], "Pelvis", False),
        ("BR", -1.0, [(-0.16, 0.34, 0.84), (-0.19, 0.42, 0.64), (-0.18, 0.47, 0.44), (-0.17, 0.41, 0.23), (-0.17, 0.36, 0.055)], "Pelvis", False),
    ]
    for pref, sgn, pts, parent_b, is_front in leg_defs:
        ub, lb = f"{pref}_Upper", f"{pref}_Lower"
        mb.add_sculpted_tube(
            pts,
            [0.105, 0.082, 0.058, 0.046, 0.044],
            [0.125, 0.090, 0.062, 0.048, 0.048],
            [{parent_b: 0.4, ub: 0.6}, {ub: 1.0}, {ub: 0.5, lb: 0.5}, {lb: 1.0}, {lb: 1.0}],
            mats["kitsune_paw"], n_seg=12,
        )
        # Sculpted fur feathering tufts at elbow/hock (+Y)
        jt = pts[2]
        mb.add_fur_tuft(
            [(jt[0], jt[1] + 0.04, jt[2] + 0.04), (jt[0] + sgn * 0.02, jt[1] + 0.11, jt[2] - 0.02), (jt[0] + sgn * 0.03, jt[1] + 0.16, jt[2] - 0.11)],
            0.034, 0.55, {ub: 0.6, lb: 0.4}, {lb: 1.0}, mats["kitsune_ruff"], n_seg=6,
        )
        # Ink-dipped 3-toed sculpted paw resting cleanly on Z = 0.0
        px, py, _ = pts[-1]
        mb.add_sculpted_ellipsoid((px, py - 0.035, 0.036), 0.050, 0.072, 0.036, {lb: 1.0}, mats["dark_ink"], n_seg=10, n_rings=6)
        for t_off in (-0.026, 0.0, 0.026):
            mb.add_sculpted_ellipsoid(
                (px + t_off, py - 0.095, 0.024), 0.016, 0.028, 0.022,
                {lb: 1.0}, mats["dark_ink"], n_seg=6, n_rings=4,
            )

    # 5. SACRED SHRINE REGALIA: BRAIDED SHIMENAWA COLLAR, SUZU BELL, JADE MAGATAMA, 4 SHIDE, BROCADE SCARF
    # Twisted braided crimson-and-gold Shimenawa collar around neck/chest
    mb.add_braided_ring(
        center=(0.0, -0.58, 1.05),
        major_r=0.225,
        tilt_euler=(math.radians(38), 0.0, 0.0),
        tube_r=0.052,
        weights={"Spine2": 0.6, "Neck": 0.4},
        mat=mats["shimenawa_red_gold"],
        n_steps=30,
        n_strands=3,
    )
    # Brass collar clasp + Hammered Suzu Shrine Bell + Carved Jade Magatama Jewel!
    mb.add_sculpted_ellipsoid((0.0, -0.76, 0.92), 0.042, 0.038, 0.036, {"Spine2": 0.7, "Neck": 0.3}, mats["brass"], n_seg=10, n_rings=6)
    # Suzu Bell body + equator ridge + bottom chime collar
    mb.add_sculpted_ellipsoid((0.0, -0.79, 0.84), 0.068, 0.068, 0.072, {"Spine2": 0.6, "CharmFront": 0.4}, mats["brass"], n_seg=14, n_rings=9)
    mb.add_sculpted_tube(
        [(0.0, -0.79, 0.832), (0.0, -0.79, 0.848)], [0.074, 0.074], [0.074, 0.074],
        [{"Spine2": 0.6, "CharmFront": 0.4}] * 2, mats["brass"], n_seg=14,
    )
    # Carved Jade Magatama comma jewel hanging below/beside Suzu bell
    mag_pts = [
        (0.02, -0.81, 0.75),
        (0.055, -0.81, 0.72),
        (0.050, -0.80, 0.675),
        (0.015, -0.79, 0.655),
        (-0.020, -0.78, 0.675),
    ]
    mb.add_sculpted_tube(
        mag_pts,
        [0.024, 0.030, 0.026, 0.016, 0.008],
        [0.018, 0.022, 0.018, 0.012, 0.007],
        [{"CharmFront": 0.85, "Spine2": 0.15}] * 5,
        mats["jade"], n_seg=10,
    )

    # 4 Crisp Zigzag White-and-Crimson Shide Paper Charms hanging cleanly from collar!
    shide_specs = [
        ((0.14, -0.72, 0.93), (0.18, -0.15, -1.0), (0.3, -1.0, 0.0), {"CharmFront": 0.75, "Spine2": 0.25}),
        ((-0.14, -0.72, 0.93), (-0.18, -0.15, -1.0), (-0.3, -1.0, 0.0), {"CharmFront": 0.75, "Spine2": 0.25}),
        ((0.24, -0.56, 1.00), (0.28, 0.05, -1.0), (1.0, -0.2, 0.0), {"ScarfL": 0.55, "Spine2": 0.45}),
        ((-0.24, -0.56, 1.00), (-0.28, 0.05, -1.0), (-1.0, -0.2, 0.0), {"ScarfR": 0.55, "Spine2": 0.45}),
    ]
    for anch, d_dn, fnrm, w_s in shide_specs:
        mb.add_shide_paper(anch, d_dn, fnrm, width=0.075, seg_len=0.058, weights_top={"Spine2": 0.7, "Neck": 0.3}, weights_bot=w_s, mat=mats["shide_paper"])

    # Flowing Crimson-and-Gold Brocade Silk Temple Scarf Ribbons draping gracefully down beside her flanks!
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        sb = f"Scarf{side}"
        ribbon_pts = [
            (sgn * 0.16, -0.56, 1.04),
            (sgn * 0.25, -0.45, 0.92),
            (sgn * 0.30, -0.26, 0.78),
            (sgn * 0.32, -0.04, 0.66),
            (sgn * 0.30, 0.18, 0.58),
            (sgn * 0.26, 0.38, 0.52),
        ]
        mb.add_sculpted_tube(
            ribbon_pts,
            [0.068, 0.088, 0.102, 0.098, 0.078, 0.020],
            [0.014, 0.014, 0.013, 0.013, 0.011, 0.008],
            [{"Spine2": 0.65, sb: 0.35}, {"Spine2": 0.25, sb: 0.75}, {sb: 1.0}, {sb: 1.0}, {sb: 1.0}, {sb: 1.0}],
            mats["shrine_brocade"], n_seg=10,
        )
        # Golden tassel tip
        mb.add_sculpted_ellipsoid(ribbon_pts[-1], 0.026, 0.038, 0.020, {sb: 1.0}, mats["brass"], n_seg=8, n_rings=5)

    # 6. 9 LUSH INDIVIDUALLY SCULPTED SWEEPING FOX TAILS (smooth 9-ring S-curves up to Z ~2.1m!)
    def tail_prof(u_f, th):
        flute = 1.0 + 0.11 * math.sin(th * 6.0 + u_f * 3.0) * math.sin(u_f * math.pi)
        return flute, 0.0, 0.0

    for i, p0, p1, p2, u_t in tail_specs:
        ta, tb = f"Tail{i}_A", f"Tail{i}_B"
        out_vec = Vector((math.sin(u_t * 1.25) * 0.25, 0.14, 0.07))
        curl_tip = Vector((math.sin(u_t * 1.45) * 0.14, -0.14, 0.22))
        c_pts = [
            p0,
            p0.lerp(p1, 0.25) + Vector((0.0, 0.04, -0.04)),
            p0.lerp(p1, 0.52) + out_vec * 0.25,
            p0.lerp(p1, 0.78) + out_vec * 0.45,
            p1 + out_vec * 0.58,
            p1.lerp(p2, 0.28) + out_vec * 0.74,
            p1.lerp(p2, 0.56) + out_vec * 0.62 + curl_tip * 0.28,
            p1.lerp(p2, 0.82) + out_vec * 0.30 + curl_tip * 0.68,
            p2 + curl_tip,
        ]
        r_scale = 1.08 - abs(u_t) * 0.11
        rads = [0.062, 0.118, 0.158, 0.184, 0.195, 0.180, 0.142, 0.085, 0.014]
        rxs = [r * r_scale for r in rads]
        rys = [r * r_scale * 0.88 for r in rads]
        w_list = [
            {"Pelvis": 0.35, ta: 0.65},
            {ta: 0.90, "Pelvis": 0.10},
            {ta: 1.0},
            {ta: 0.80, tb: 0.20},
            {ta: 0.50, tb: 0.50},
            {ta: 0.25, tb: 0.75},
            {ta: 0.10, tb: 0.90},
            {tb: 1.0},
            {tb: 1.0},
        ]
        mb.add_sculpted_tube(
            [tuple(p) for p in c_pts], rxs, rys, w_list,
            mats["kitsune_tail"], n_seg=16, profile_fn=tail_prof, uv_u_scale=1.0, uv_v_scale=1.0,
        )
        # Wispy sculpted fur tufts sprouting from mid-tail curve for painterly Okami silhouette
        mid_p = c_pts[4]
        side_v = Vector((math.cos(u_t * 1.2) * (0.14 if i % 2 == 0 else -0.14), 0.10, 0.16))
        mb.add_fur_tuft(
            [tuple(mid_p), tuple(mid_p + side_v * 0.55), tuple(mid_p + side_v * 1.15)],
            0.056, 0.55, {ta: 0.5, tb: 0.5}, {tb: 1.0}, mats["kitsune_tail"], n_seg=6,
        )

    # 7. 5 LUMINOUS FLOATING KITSUNEBI SPIRIT ORBS (smooth glowing core + swirling teardrop flame tail!)
    for oi, opos in enumerate(orb_rest_positions):
        ob = f"Orb{oi}"
        ox, oy, oz = opos
        mb.add_sculpted_ellipsoid((ox, oy, oz), 0.064, 0.064, 0.072, {ob: 1.0}, mats["kitsunebi_core"], n_seg=14, n_rings=9)
        # Single graceful S-curved teardrop flame plume spiraling smoothly upward
        sw_dir = 1.0 if oi % 2 == 0 else -1.0
        flame_pts = [
            (ox, oy, oz - 0.02),
            (ox + sw_dir * 0.02, oy - 0.01, oz + 0.04),
            (ox + sw_dir * 0.045, oy + 0.02, oz + 0.11),
            (ox + sw_dir * 0.02, oy + 0.03, oz + 0.18),
            (ox - sw_dir * 0.025, oy + 0.01, oz + 0.25),
            (ox - sw_dir * 0.015, oy - 0.01, oz + 0.31),
        ]
        mb.add_sculpted_tube(
            flame_pts,
            [0.068, 0.074, 0.056, 0.034, 0.016, 0.004],
            [0.068, 0.074, 0.056, 0.034, 0.016, 0.004],
            [{ob: 1.0}] * 6,
            mats["kitsunebi_aura"], n_seg=10,
        )
        # Delicate thin spirit halo ring around orb
        halo_pts = [
            (ox + math.cos(hi / 18.0 * math.pi * 2.0) * 0.105,
             oy + math.sin(hi / 18.0 * math.pi * 2.0) * 0.078,
             oz + math.sin(hi / 18.0 * math.pi * 2.0) * 0.042 * sw_dir)
            for hi in range(18)
        ]
        mb.add_sculpted_tube(halo_pts, [0.0045] * 18, [0.0045] * 18, [{ob: 1.0}] * 18, mats["kitsunebi_core"], n_seg=6, closed_loop=True)

    mesh_obj = mb.build_object(arm)

    # ==========================================================================
    # 5 EXPRESSIVE ARTICULATED KITSUNE ANIMATIONS
    # ==========================================================================
    def animate_9_tails(pb, w, amp_a_deg, amp_b_deg, spread=1.0, lift_deg=0.0):
        for i in range(9):
            u_t = (i - 4.0) / 4.0
            ph = w + i * 0.65
            set_world_rot(
                pb[f"Tail{i}_A"],
                rx_deg=lift_deg + math.sin(ph) * amp_a_deg,
                ry_deg=u_t * 14.0 * (spread - 1.0) + math.cos(ph * 0.7) * amp_a_deg * 0.45,
                rz_deg=u_t * -20.0 * (spread - 1.0) + math.sin(ph + 0.5) * amp_a_deg * 0.75,
            )
            set_world_rot(
                pb[f"Tail{i}_B"],
                rx_deg=math.sin(ph - 0.85) * amp_b_deg,
                ry_deg=math.cos(ph - 0.70) * amp_b_deg * 0.5,
                rz_deg=math.sin(ph - 0.80) * amp_b_deg * 0.85,
            )

    def animate_orbs(pb, w, orbit_r=0.06, bob_z=0.08, surge_y=0.0):
        for oi in range(5):
            ph = w + oi * 1.25
            set_world_loc(
                pb[f"Orb{oi}"],
                wx=math.sin(ph) * orbit_r,
                wy=math.cos(ph) * orbit_r + surge_y,
                wz=math.sin(ph * 1.5) * bob_z,
            )
            set_world_rot(pb[f"Orb{oi}"], rz_deg=math.sin(ph) * 24.0)

    def kitsune_idle(pb, t):
        w = t * math.pi * 2.0
        br = math.sin(w)
        set_world_loc(pb["Pelvis"], 0.0, 0.0, br * 0.022)
        set_world_rot(pb["Spine1"], rx_deg=br * 2.5)
        set_world_rot(pb["Spine2"], rx_deg=-br * 2.5, rz_deg=math.sin(w * 0.5) * 3.0)
        set_world_rot(pb["Neck"], rx_deg=br * 3.0, rz_deg=math.sin(w) * 7.5)
        set_world_rot(pb["Head"], rx_deg=-3.0 - br * 2.5, ry_deg=math.sin(w * 0.5) * 4.5, rz_deg=math.sin(w - 0.4) * 9.0)
        # Alert fox ear flicks
        set_world_rot(pb["EarL"], rx_deg=max(0.0, math.sin(w * 3.0) - 0.72) * 28.0, ry_deg=4.0)
        set_world_rot(pb["EarR"], rx_deg=max(0.0, math.sin(w * 3.0 + 1.9) - 0.72) * 28.0, ry_deg=-4.0)
        set_world_rot(pb["ScarfL"], rx_deg=math.sin(w) * 8.0, ry_deg=math.cos(w) * 5.0)
        set_world_rot(pb["ScarfR"], rx_deg=math.sin(w + 1.1) * 8.0, ry_deg=-math.cos(w) * 5.0)
        set_world_rot(pb["CharmFront"], rx_deg=math.sin(w + 0.6) * 6.0)
        animate_9_tails(pb, w, amp_a_deg=11.0, amp_b_deg=18.0, spread=1.0, lift_deg=3.0)
        animate_orbs(pb, w, orbit_r=0.055, bob_z=0.07)

    def kitsune_walk(pb, t):
        w = t * math.pi * 2.0
        s = math.sin(w)
        c = math.cos(w)
        set_world_loc(pb["Pelvis"], 0.0, 0.0, abs(c) * 0.05 - 0.02)
        set_world_rot(pb["Spine1"], rx_deg=s * 4.5, rz_deg=s * 5.5)
        set_world_rot(pb["Spine2"], rx_deg=-s * 4.5, rz_deg=-s * 5.5)
        set_world_rot(pb["Neck"], rx_deg=4.0)
        set_world_rot(pb["Head"], rx_deg=-5.0, rz_deg=s * 4.5)
        # Diagonal fox trot
        set_world_rot(pb["FL_Upper"], rx_deg=s * 28.0)
        set_world_rot(pb["FL_Lower"], rx_deg=max(0.0, -c) * 34.0)
        set_world_rot(pb["BR_Upper"], rx_deg=s * 28.0)
        set_world_rot(pb["BR_Lower"], rx_deg=max(0.0, -c) * 32.0)
        set_world_rot(pb["FR_Upper"], rx_deg=-s * 28.0)
        set_world_rot(pb["FR_Lower"], rx_deg=max(0.0, c) * 34.0)
        set_world_rot(pb["BL_Upper"], rx_deg=-s * 28.0)
        set_world_rot(pb["BL_Lower"], rx_deg=max(0.0, c) * 32.0)
        set_world_rot(pb["ScarfL"], rx_deg=14.0 + s * 9.0, ry_deg=6.0)
        set_world_rot(pb["ScarfR"], rx_deg=14.0 - s * 9.0, ry_deg=-6.0)
        set_world_rot(pb["CharmFront"], rx_deg=12.0 + c * 8.0)
        animate_9_tails(pb, w, amp_a_deg=13.0, amp_b_deg=22.0, spread=1.0, lift_deg=-6.0)
        animate_orbs(pb, w, orbit_r=0.07, bob_z=0.06)

    def kitsune_run(pb, t):
        w = t * math.pi * 2.0
        s = math.sin(w)
        c = math.cos(w)
        set_world_loc(pb["Pelvis"], 0.0, 0.0, max(0.0, c) * 0.19 - 0.04)
        set_world_rot(pb["Pelvis"], rx_deg=-s * 12.0)
        set_world_rot(pb["Spine1"], rx_deg=s * 14.0)
        set_world_rot(pb["Spine2"], rx_deg=s * 12.0)
        set_world_rot(pb["Neck"], rx_deg=-10.0 - s * 9.0)
        set_world_rot(pb["Head"], rx_deg=-6.0)
        set_world_rot(pb["EarL"], rx_deg=-18.0)
        set_world_rot(pb["EarR"], rx_deg=-18.0)
        set_world_rot(pb["FL_Upper"], rx_deg=s * 46.0)
        set_world_rot(pb["FL_Lower"], rx_deg=max(0.0, -c) * 42.0)
        set_world_rot(pb["FR_Upper"], rx_deg=math.sin(w - 0.45) * 46.0)
        set_world_rot(pb["FR_Lower"], rx_deg=max(0.0, -math.cos(w - 0.45)) * 42.0)
        set_world_rot(pb["BL_Upper"], rx_deg=-s * 46.0)
        set_world_rot(pb["BL_Lower"], rx_deg=max(0.0, c) * 42.0)
        set_world_rot(pb["BR_Upper"], rx_deg=-math.sin(w - 0.45) * 46.0)
        set_world_rot(pb["BR_Lower"], rx_deg=max(0.0, math.cos(w - 0.45)) * 42.0)
        set_world_rot(pb["ScarfL"], rx_deg=34.0 + s * 12.0, ry_deg=10.0)
        set_world_rot(pb["ScarfR"], rx_deg=34.0 - s * 12.0, ry_deg=-10.0)
        set_world_rot(pb["CharmFront"], rx_deg=26.0 + s * 10.0)
        animate_9_tails(pb, w * 2.0, amp_a_deg=10.0, amp_b_deg=18.0, spread=0.82, lift_deg=-22.0)
        animate_orbs(pb, w * 1.5, orbit_r=0.09, bob_z=0.10, surge_y=0.14)

    def kitsune_attack(pb, t):
        w = t * math.pi * 2.0
        if t < 0.34:
            k = math.sin((t / 0.34) * math.pi * 0.5)
            set_world_loc(pb["Pelvis"], 0.0, 0.12 * k, -0.20 * k)
            set_world_rot(pb["Spine1"], rx_deg=14.0 * k)
            set_world_rot(pb["Neck"], rx_deg=12.0 * k)
            set_world_rot(pb["FL_Upper"], rx_deg=-30.0 * k)
            set_world_rot(pb["FL_Lower"], rx_deg=46.0 * k)
            set_world_rot(pb["FR_Upper"], rx_deg=-30.0 * k)
            set_world_rot(pb["FR_Lower"], rx_deg=46.0 * k)
            animate_9_tails(pb, w, amp_a_deg=9.0, amp_b_deg=15.0, spread=0.80, lift_deg=-12.0 * k)
            animate_orbs(pb, w, orbit_r=0.05, bob_z=0.05, surge_y=0.12 * k)
        elif t < 0.68:
            k = (t - 0.34) / 0.34
            e = math.sin(k * math.pi)
            # Majestic rear-up + wide 9-tail peacock flare + forward head lunge channeling foxfire!
            set_world_loc(pb["Pelvis"], 0.0, -0.18 * e, 0.24 * e)
            set_world_rot(pb["Pelvis"], rx_deg=-22.0 * e)
            set_world_rot(pb["Spine1"], rx_deg=-14.0 * e)
            set_world_rot(pb["Spine2"], rx_deg=-12.0 * e)
            set_world_rot(pb["Neck"], rx_deg=24.0 * e)
            set_world_rot(pb["Head"], rx_deg=12.0 * e)
            set_world_rot(pb["FL_Upper"], rx_deg=46.0 * e, ry_deg=12.0 * e)
            set_world_rot(pb["FR_Upper"], rx_deg=46.0 * e, ry_deg=-12.0 * e)
            set_world_rot(pb["BL_Upper"], rx_deg=-24.0 * e)
            set_world_rot(pb["BR_Upper"], rx_deg=-24.0 * e)
            set_world_rot(pb["ScarfL"], rx_deg=28.0 * e, ry_deg=18.0 * e)
            set_world_rot(pb["ScarfR"], rx_deg=28.0 * e, ry_deg=-18.0 * e)
            animate_9_tails(pb, w * 2.0, amp_a_deg=18.0, amp_b_deg=26.0, spread=1.90, lift_deg=24.0 * e)
            animate_orbs(pb, w * 2.0, orbit_r=0.14, bob_z=0.12, surge_y=-1.25 * e)
        else:
            k = (t - 0.68) / 0.32
            animate_9_tails(pb, w, amp_a_deg=12.0, amp_b_deg=20.0, spread=1.0 + 0.35 * (1.0 - k), lift_deg=4.0)
            animate_orbs(pb, w, orbit_r=0.06, bob_z=0.07, surge_y=-0.25 * (1.0 - k))

    def kitsune_death(pb, t):
        e = min(1.0, t * 1.15)
        e2 = e * e * (3.0 - 2.0 * e)
        set_world_loc(pb["Pelvis"], 0.0, 0.14 * e2, -0.60 * e2)
        set_world_rot(pb["Pelvis"], rx_deg=10.0 * e2, ry_deg=78.0 * e2, rz_deg=12.0 * e2)
        set_world_rot(pb["Spine1"], rx_deg=12.0 * e2, rz_deg=14.0 * e2)
        set_world_rot(pb["Neck"], rx_deg=18.0 * e2, rz_deg=18.0 * e2)
        set_world_rot(pb["FL_Upper"], rx_deg=36.0 * e2)
        set_world_rot(pb["FR_Upper"], rx_deg=24.0 * e2)
        set_world_rot(pb["BL_Upper"], rx_deg=-30.0 * e2)
        set_world_rot(pb["BR_Upper"], rx_deg=-20.0 * e2)
        for i in range(9):
            set_world_rot(pb[f"Tail{i}_A"], rx_deg=-36.0 * e2)
            set_world_rot(pb[f"Tail{i}_B"], rx_deg=-26.0 * e2)
        for oi in range(5):
            set_world_loc(pb[f"Orb{oi}"], wz=-0.85 * e2)

    bake_action_to_nla(arm, "Idle", 56, kitsune_idle, loop=True)
    bake_action_to_nla(arm, "Walk", 32, kitsune_walk, loop=True)
    bake_action_to_nla(arm, "Run", 20, kitsune_run, loop=True)
    bake_action_to_nla(arm, "Attack", 34, kitsune_attack, loop=True)
    bake_action_to_nla(arm, "Death", 36, kitsune_death, loop=False)

    glb_path = export_yokai_glb("yokai_kitsune.glb", arm, mesh_obj)
    return glb_path


# ==============================================================================
# 5. MODEL B: HIGH-DETAIL ARMORED RIVER DEMON KAPPA
# ==============================================================================

def build_kappa_v2():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = generate_kappa_materials()

    bones = [
        ("Root", None, (0.0, 0.0, 0.0), (0.0, 0.0, 0.20)),
        ("Pelvis", "Root", (0.0, 0.0, 0.62), (0.0, 0.0, 0.78)),
        ("Spine1", "Pelvis", (0.0, 0.0, 0.78), (0.0, -0.07, 1.16)),
        ("Neck", "Spine1", (0.0, -0.07, 1.16), (0.0, -0.11, 1.28)),
        ("Head", "Neck", (0.0, -0.11, 1.28), (0.0, -0.15, 1.56)),
        ("Jaw", "Head", (0.0, -0.21, 1.33), (0.0, -0.46, 1.28)),
        ("Tail", "Pelvis", (0.0, 0.22, 0.58), (0.0, 0.52, 0.48)),
        # Long sinewy clawed arms
        ("UpperArmL", "Spine1", (0.33, -0.05, 1.08), (0.50, -0.12, 0.76)),
        ("ForearmL", "UpperArmL", (0.50, -0.12, 0.76), (0.45, -0.37, 0.56)),
        ("HandL", "ForearmL", (0.45, -0.37, 0.56), (0.43, -0.52, 0.48)),
        ("UpperArmR", "Spine1", (-0.33, -0.05, 1.08), (-0.50, -0.12, 0.76)),
        ("ForearmR", "UpperArmR", (-0.50, -0.12, 0.76), (-0.45, -0.37, 0.56)),
        ("HandR", "ForearmR", (-0.45, -0.37, 0.56), (-0.43, -0.52, 0.48)),
        # Squat muscular frog-strong legs
        ("ThighL", "Pelvis", (0.21, 0.0, 0.60), (0.31, -0.09, 0.33)),
        ("ShinL", "ThighL", (0.31, -0.09, 0.33), (0.27, 0.01, 0.07)),
        ("ThighR", "Pelvis", (-0.21, 0.0, 0.60), (-0.31, -0.09, 0.33)),
        ("ShinR", "ThighR", (-0.31, -0.09, 0.33), (-0.27, 0.01, 0.07)),
        # Hanging Ofuda ward charm
        ("WardHip", "Pelvis", (0.28, -0.14, 0.68), (0.32, -0.16, 0.42)),
    ]

    arm = create_armature("Yokai_Kappa", bones)
    mb = RiggedMeshBuilder("Yokai_Kappa_Mesh")

    # 1. MUSCULAR HUNCHED AMPHIBIOUS TORSO + SEGMENTED OCHRE PLASTRON BELLY
    def torso_prof(u_f, th):
        trap = 1.0 + 0.14 * math.exp(-((u_f - 0.75) * 4.0) ** 2) * abs(math.cos(th))
        return trap, 0.0, 0.0

    mb.add_sculpted_tube(
        [(0.0, 0.04, 0.54), (0.0, 0.01, 0.74), (0.0, -0.03, 0.96), (0.0, -0.08, 1.18)],
        [0.29, 0.35, 0.36, 0.25], [0.23, 0.28, 0.27, 0.20],
        [{"Pelvis": 1.0}, {"Pelvis": 0.55, "Spine1": 0.45}, {"Spine1": 1.0}, {"Spine1": 0.72, "Neck": 0.28}],
        mats["kappa_skin"], n_seg=22, profile_fn=torso_prof,
    )
    # Segmented ochre plastron belly plate (-Y) with carved transverse ribs
    def plastron_deform(x, y, z, u_f, th):
        groove = 1.0 - 0.12 * math.exp(-((math.sin(u_f * math.pi * 5.0)) ** 2) * 14.0)
        if y > 0:
            y *= 0.25
        return x, y * groove, z

    mb.add_sculpted_ellipsoid(
        (0.0, -0.18, 0.86), 0.26, 0.14, 0.31,
        {"Spine1": 0.65, "Pelvis": 0.35}, mats["kappa_plastron"],
        n_seg=18, n_rings=14, deform_fn=plastron_deform,
    )

    # 2. INTRICATE SCULPTED HEXAGONAL TORTOISESHELL CARAPACE (+Y)
    def shell_deform(x, y, z, u_f, th):
        if y < 0:
            y *= 0.20
        return x, y, z

    mb.add_sculpted_ellipsoid(
        (0.0, 0.13, 0.91), 0.47, 0.33, 0.51,
        {"Spine1": 0.82, "Pelvis": 0.18}, mats["kappa_shell"],
        n_seg=24, n_rings=16, rot_euler=(-0.18, 0.0, 0.0), deform_fn=shell_deform,
    )
    # Continuous Sculpted Beveled Marginal Carapace Rim Collar (smoothly hugging shell perimeter!)
    n_rim = 28
    rim_pts = []
    for ri in range(n_rim):
        th = (ri / n_rim) * math.pi * 2.0
        cx = math.cos(th) * 0.465
        cy = 0.12 + math.sin(th) * 0.088
        cz = 0.91 + math.sin(th) * 0.505
        rim_pts.append((cx, cy, cz))
    mb.add_sculpted_tube(
        rim_pts, [0.044] * n_rim, [0.064] * n_rim,
        [{"Spine1": 0.82, "Pelvis": 0.18}] * n_rim,
        mats["golden_jade"], n_seg=10, closed_loop=True, uv_v_scale=6.0,
    )
    # Flush segmented marginal bevel border plates along rim
    for ri in range(16):
        th = (ri / 16.0) * math.pi * 2.0
        cx = math.cos(th) * 0.445
        cy = 0.155 + math.sin(th) * 0.085
        cz = 0.91 + math.sin(th) * 0.485
        mb.add_sculpted_ellipsoid(
            (cx, cy, cz), 0.056, 0.036, 0.072,
            {"Spine1": 0.82, "Pelvis": 0.18}, mats["kappa_plastron"],
            n_seg=10, n_rings=6, rot_euler=(0.0, -th, 0.0),
        )

    # 13 Multi-Tier Beveled Hexagonal Tortoise Scutes across the back!
    scute_layout = [
        (0.0, 0.42, 1.24, 0.165, 0.140),
        (0.0, 0.46, 1.00, 0.188, 0.155),
        (0.0, 0.44, 0.76, 0.175, 0.145),
        (0.0, 0.36, 0.56, 0.135, 0.115),
        (-0.24, 0.36, 1.15, 0.152, 0.130), (0.24, 0.36, 1.15, 0.152, 0.130),
        (-0.28, 0.38, 0.91, 0.168, 0.144), (0.28, 0.38, 0.91, 0.168, 0.144),
        (-0.24, 0.34, 0.68, 0.145, 0.130), (0.24, 0.34, 0.68, 0.145, 0.130),
        (-0.36, 0.25, 1.02, 0.112, 0.110), (0.36, 0.25, 1.02, 0.112, 0.110),
        (0.0, 0.31, 1.38, 0.120, 0.100),
    ]
    for sx, sy, sz, sr, sh in scute_layout:
        n_hex = 6
        norm_v = Vector((sx * 0.75, 1.0, (sz - 0.91) * 0.65)).normalized()
        ax_u = norm_v.cross(Vector((0.0, 0.0, 1.0)))
        if ax_u.length < 1e-4:
            ax_u = Vector((1.0, 0.0, 0.0))
        ax_u.normalize()
        ax_v = ax_u.cross(norm_v).normalized()
        c_p = Vector((sx, sy, sz))
        r_base, r_bev, r_mid, r_top = [], [], [], []
        for k in range(n_hex):
            a = (k / n_hex) * math.pi * 2.0 + math.pi / 6.0
            off = ax_u * (math.cos(a) * sr) + ax_v * (math.sin(a) * sh)
            r_base.append(c_p + off - norm_v * 0.025)
            r_bev.append(c_p + off * 0.90 + norm_v * 0.015)
            r_mid.append(c_p + off * 0.70 + norm_v * 0.036)
            r_top.append(c_p + off * 0.42 + norm_v * 0.056)
        mb.add_loft(
            [
                (r_base, {"Spine1": 0.85, "Pelvis": 0.15}),
                (r_bev, {"Spine1": 0.85, "Pelvis": 0.15}),
                (r_mid, {"Spine1": 0.85, "Pelvis": 0.15}),
                (r_top, {"Spine1": 0.85, "Pelvis": 0.15}),
            ],
            mats["kappa_shell"], cap_start=False, cap_end=True,
        )

    # Short reptilian dorsal-ridged tail
    mb.add_sculpted_tube(
        [(0.0, 0.22, 0.58), (0.0, 0.38, 0.52), (0.0, 0.52, 0.48), (0.0, 0.62, 0.47)],
        [0.088, 0.060, 0.032, 0.008], [0.088, 0.060, 0.032, 0.008],
        [{"Pelvis": 0.5, "Tail": 0.5}, {"Tail": 1.0}, {"Tail": 1.0}, {"Tail": 1.0}],
        mats["kappa_skin"], n_seg=12,
    )

    # 3. BRAIDED HEMP SHIMENAWA ROPE HARNESS, PRAYER BEADS, BONE TALISMAN, OFUDA WARDS, REED SKIRT
    # Diagonal X-harness ropes wrapping cleanly OVER the carapace scutes (+Y) & chest (-Y)
    for sgn in (-1.0, 1.0):
        rope_pts = [
            (sgn * 0.24, -0.25, 1.12),
            (0.0, -0.33, 0.94),
            (-sgn * 0.25, -0.22, 0.74),
            (-sgn * 0.42, 0.06, 0.72),
            (-sgn * 0.30, 0.45, 0.82),
            (0.0, 0.55, 0.98),
            (sgn * 0.28, 0.43, 1.12),
            (sgn * 0.32, 0.04, 1.16),
        ]
        mb.add_sculpted_tube(
            rope_pts, [0.030] * 8, [0.030] * 8,
            [{"Spine1": 0.8, "Pelvis": 0.2}] * 8,
            mats["hemp_rope"], n_seg=10, closed_loop=True, uv_v_scale=4.0,
        )
    # Waist Shimenawa belt rope + knotted front rope bow
    belt_pts = [
        (math.cos(i / 24.0 * math.pi * 2.0) * 0.35, -0.02 + math.sin(i / 24.0 * math.pi * 2.0) * 0.32, 0.67)
        for i in range(24)
    ]
    mb.add_sculpted_tube(
        belt_pts, [0.038] * 24, [0.038] * 24,
        [{"Pelvis": 0.8, "Spine1": 0.2}] * 24,
        mats["hemp_rope"], n_seg=10, closed_loop=True, uv_v_scale=5.0,
    )

    # River-stone prayer beads draped across upper chest
    for bi in range(9):
        u_b = (bi - 4.0) / 4.0
        bx = u_b * 0.24
        by = -0.32 + abs(u_b) * 0.12
        bz = 1.06 + (u_b ** 2) * 0.08
        mb.add_sculpted_ellipsoid(
            (bx, by, bz), 0.032, 0.030, 0.032,
            {"Spine1": 0.85, "Neck": 0.15}, mats["river_stone"], n_seg=10, n_rings=6,
        )
    # Carved Bone Talisman + braided hemp center knot at chest X-junction
    mb.add_sculpted_ellipsoid((0.0, -0.34, 0.94), 0.044, 0.036, 0.042, {"Spine1": 0.85, "Pelvis": 0.15}, mats["hemp_rope"], n_seg=10, n_rings=6)
    mb.add_sculpted_tube(
        [(0.0, -0.355, 1.03), (0.0, -0.37, 0.94), (0.0, -0.355, 0.87)],
        [0.026, 0.034, 0.008], [0.014, 0.016, 0.006],
        [{"Spine1": 0.85, "Neck": 0.15}] * 3, mats["bone_claw"], n_seg=10,
    )

    # 2 Crisp Dried Yellow-Paper Ofuda Wards (one on shoulder rope, one fluttering on hip!)
    mb.add_ofuda_talisman(
        (-0.24, -0.26, 1.06), (-0.06, -0.12, -1.0), (-0.3, -1.0, 0.0),
        width=0.072, length=0.19, weights={"Spine1": 0.9, "Neck": 0.1}, mat=mats["ofuda"],
    )
    mb.add_ofuda_talisman(
        (0.28, -0.14, 0.68), (0.10, -0.10, -1.0), (0.5, -0.9, 0.0),
        width=0.078, length=0.22, weights={"WardHip": 0.85, "Pelvis": 0.15}, mat=mats["ofuda"],
    )

    # Woven Reed & Lotus-Leaf Waist Skirt (10 layered blades flaring cleanly around pelvis!)
    for li in range(10):
        ang = (li / 10.0) * math.pi * 2.0 + 0.15
        if math.sin(ang) > 0.65:
            continue
        rx = math.cos(ang) * 0.31
        ry = -0.04 + math.sin(ang) * 0.27
        d_out = Vector((math.cos(ang) * 0.35, math.sin(ang) * 0.35, -1.0))
        d_side = Vector((-math.sin(ang), math.cos(ang), 0.0))
        mb.add_leaf_plate(
            (rx, ry, 0.66), d_out, d_side, length=0.24, width=0.14, arch=0.025,
            weights={"Pelvis": 0.9, "Spine1": 0.1}, mat=mats["reed_skirt"],
        )

    # 4. ICONIC DETAILED KAPPA HEAD (Brow Ridges, Ear Fins, Hooked Beak, Parted Wet Hair, Glowing Sara Dish)
    mb.add_sculpted_tube(
        [(0.0, -0.08, 1.16), (0.0, -0.11, 1.30)],
        [0.16, 0.14], [0.15, 0.14],
        [{"Neck": 1.0}] * 2, mats["kappa_skin"], n_seg=14,
    )

    def kappa_head_deform(x, y, z, u_f, th):
        if z > 0.11:
            r_top = math.sqrt(x * x + y * y)
            if r_top < 0.17:
                z = 0.095 + (r_top * 0.14)
            else:
                z = 0.11 + (z - 0.11) * 0.42
        if y < -0.05 and 0.015 < z < 0.10:
            y -= 0.052
        return x, y, z

    mb.add_sculpted_ellipsoid(
        (0.0, -0.14, 1.41), 0.235, 0.235, 0.195,
        {"Head": 1.0}, mats["kappa_skin"], n_seg=22, n_rings=14, deform_fn=kappa_head_deform,
    )

    # Hooked Ivory-Ochre Upper Snapping Turtle Beak + Articulated Lower Beak Jaw!
    mb.add_sculpted_tube(
        [(0.0, -0.29, 1.38), (0.0, -0.44, 1.365), (0.0, -0.53, 1.325), (0.0, -0.56, 1.295)],
        [0.135, 0.088, 0.036, 0.010], [0.076, 0.052, 0.028, 0.010],
        [{"Head": 1.0}] * 4, mats["kappa_plastron"], n_seg=14,
    )
    mb.add_sculpted_tube(
        [(0.0, -0.27, 1.315), (0.0, -0.41, 1.30), (0.0, -0.49, 1.308)],
        [0.110, 0.068, 0.016], [0.044, 0.032, 0.014],
        [{"Jaw": 1.0}] * 3, mats["kappa_plastron"], n_seg=12,
    )

    # Glaring glowing amber reptilian eyes with dark scaly socket rims + pointed goblin-fish ear fins!
    for sgn in (-1.0, 1.0):
        mb.add_sculpted_ellipsoid(
            (sgn * 0.106, -0.340, 1.445), 0.056, 0.034, 0.040,
            {"Head": 1.0}, mats["wet_hair"], n_seg=12, n_rings=7,
            rot_euler=(0.0, sgn * 0.22, -sgn * 0.24),
        )
        mb.add_sculpted_ellipsoid(
            (sgn * 0.108, -0.348, 1.445), 0.046, 0.030, 0.032,
            {"Head": 1.0}, mats["eye_amber"], n_seg=12, n_rings=7,
            rot_euler=(0.0, sgn * 0.22, -sgn * 0.24),
        )
        for f_ang, f_len in ((-0.2, 0.15), (0.08, 0.18), (0.36, 0.13)):
            mb.add_fur_tuft(
                [
                    (sgn * 0.21, -0.12, 1.41 + f_ang * 0.08),
                    (sgn * (0.21 + f_len * 0.55), -0.08, 1.43 + f_ang * 0.14),
                    (sgn * (0.21 + f_len), -0.03, 1.44 + f_ang * 0.20),
                ],
                0.026, 0.35, {"Head": 1.0}, {"Head": 1.0}, mats["kappa_skin"], n_seg=6,
            )

    # Recessed Luminous Aqua-Turquoise Water Dish (Sara) + Golden-Jade Crown Rim Ring!
    sara_rim_pts = [
        (math.cos(i / 24.0 * math.pi * 2.0) * 0.195, -0.14 + math.sin(i / 24.0 * math.pi * 2.0) * 0.185, 1.535)
        for i in range(24)
    ]
    mb.add_sculpted_tube(
        sara_rim_pts, [0.026] * 24, [0.032] * 24,
        [{"Head": 1.0}] * 24, mats["golden_jade"], n_seg=10, closed_loop=True,
    )
    mb.add_sculpted_ellipsoid(
        (0.0, -0.14, 1.536), 0.176, 0.166, 0.026,
        {"Head": 1.0}, mats["kappa_water"], n_seg=20, n_rings=8,
    )

    # Spiky Dark-Ink Wet Bowl-Cut Hair Fringe (short brow bangs above eyes + longer temple/neck locks!)
    n_hair = 24
    for hi in range(n_hair):
        ang = (hi / n_hair) * math.pi * 2.0
        sx = math.cos(ang)
        sy = math.sin(ang)
        if sy < -0.55:
            # Front brow bangs: short spiky fringe stopping cleanly above the eyes!
            drop = 0.038
            r_mid = 0.218
            r_tip = 0.235
            z_start = 1.525
        elif sy < 0.0:
            # Temple locks framing sides of face outside eyes
            drop = 0.14
            r_mid = 0.245
            r_tip = 0.268
            z_start = 1.52
        else:
            # Thick wet nape locks behind skull
            drop = 0.23
            r_mid = 0.250
            r_tip = 0.272
            z_start = 1.52
        mb.add_fur_tuft(
            [
                (sx * 0.185, -0.14 + sy * 0.178, z_start),
                (sx * r_mid, -0.14 + sy * (r_mid * 0.96), 1.50 - drop * 0.45),
                (sx * r_tip, -0.14 + sy * (r_tip * 0.96), 1.48 - drop),
            ],
            0.038, 0.45, {"Head": 1.0}, {"Head": 1.0}, mats["wet_hair"], n_seg=6,
        )

    # 5. LONG SINEWY ARMS, SCULPTED DELTOID SHOULDERS, BAMBOO BRACERS & 4-CLAWED WEBBED HANDS
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        ub, fb, hb = f"UpperArm{side}", f"Forearm{side}", f"Hand{side}"
        mb.add_sculpted_ellipsoid(
            (sgn * 0.28, -0.05, 1.06), 0.125, 0.115, 0.115,
            {ub: 0.55, "Spine1": 0.45}, mats["kappa_skin"], n_seg=12, n_rings=8,
        )
        pts = [
            (sgn * 0.26, -0.05, 1.06),
            (sgn * 0.36, -0.06, 1.02),
            (sgn * 0.45, -0.09, 0.90),
            (sgn * 0.50, -0.12, 0.76),
            (sgn * 0.48, -0.25, 0.65),
            (sgn * 0.45, -0.37, 0.56),
        ]
        mb.add_sculpted_tube(
            pts, [0.098, 0.105, 0.084, 0.078, 0.072, 0.064], [0.098, 0.105, 0.084, 0.078, 0.072, 0.064],
            [{"Spine1": 0.65, ub: 0.35}, {ub: 0.8, "Spine1": 0.2}, {ub: 1.0}, {ub: 0.5, fb: 0.5}, {fb: 1.0}, {fb: 0.6, hb: 0.4}],
            mats["kappa_skin"], n_seg=16,
        )
        # Banded Bamboo Wrist Bracer + raised rope tie ring
        mb.add_sculpted_tube(
            [(sgn * 0.47, -0.29, 0.62), (sgn * 0.455, -0.355, 0.57)],
            [0.084, 0.082], [0.084, 0.082],
            [{fb: 1.0}, {fb: 0.8, hb: 0.2}], mats["reed_skirt"], n_seg=14,
        )
        # Sculpted Palm + 4 Sharp Clawed Webbed Fingers!
        hx, hy, hz = pts[-1]
        mb.add_sculpted_ellipsoid((hx, hy - 0.035, hz - 0.015), 0.070, 0.076, 0.036, {hb: 1.0}, mats["kappa_skin"], n_seg=12, n_rings=7)
        finger_offsets = [(-0.055, -0.01), (-0.018, 0.01), (0.018, 0.01), (0.055, -0.01)]
        finger_tips = []
        for fx_off, fz_off in finger_offsets:
            p_base = (hx + fx_off * sgn, hy - 0.06, hz - 0.01 + fz_off)
            p_mid = (hx + fx_off * 1.35 * sgn, hy - 0.14, hz - 0.04 + fz_off)
            p_tip = (hx + fx_off * 1.50 * sgn, hy - 0.21, hz - 0.095 + fz_off)
            finger_tips.append((p_base, p_mid))
            mb.add_sculpted_tube(
                [p_base, p_mid], [0.020, 0.015], [0.018, 0.014],
                [{hb: 1.0}] * 2, mats["kappa_skin"], n_seg=8,
            )
            mb.add_sculpted_tube(
                [p_mid, p_tip], [0.015, 0.003], [0.015, 0.003],
                [{hb: 1.0}] * 2, mats["bone_claw"], n_seg=8,
            )
        for wi in range(len(finger_tips) - 1):
            b0, m0 = finger_tips[wi]
            b1, m1 = finger_tips[wi + 1]
            mb.add_loft(
                [
                    ([Vector(b0) + Vector((0, 0, 0.004)), Vector(b1) + Vector((0, 0, 0.004)),
                      Vector(b1) - Vector((0, 0, 0.004)), Vector(b0) - Vector((0, 0, 0.004))], {hb: 1.0}),
                    ([Vector(m0) * 0.85 + Vector(b0) * 0.15 + Vector((0, 0, 0.003)),
                      Vector(m1) * 0.85 + Vector(b1) * 0.15 + Vector((0, 0, 0.003)),
                      Vector(m1) * 0.85 + Vector(b1) * 0.15 - Vector((0, 0, 0.003)),
                      Vector(m0) * 0.85 + Vector(b0) * 0.15 - Vector((0, 0, 0.003))], {hb: 1.0}),
                ],
                mats["kappa_skin"], cap_start=True, cap_end=True,
            )

    # 6. FROG-STRONG LEGS, BAMBOO ANKLE BRACERS & WEBBED CLAWED FEET AT Z=0
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        tb, sb = f"Thigh{side}", f"Shin{side}"
        mb.add_sculpted_tube(
            [
                (sgn * 0.21, 0.0, 0.60),
                (sgn * 0.29, -0.06, 0.46),
                (sgn * 0.31, -0.09, 0.33),
                (sgn * 0.29, -0.03, 0.19),
                (sgn * 0.27, 0.01, 0.07),
            ],
            [0.140, 0.118, 0.098, 0.092, 0.074],
            [0.145, 0.122, 0.102, 0.095, 0.076],
            [{tb: 0.75, "Pelvis": 0.25}, {tb: 1.0}, {tb: 0.5, sb: 0.5}, {sb: 1.0}, {sb: 1.0}],
            mats["kappa_skin"], n_seg=16,
        )
        # Bamboo ankle band
        mb.add_sculpted_tube(
            [(sgn * 0.28, -0.01, 0.15), (sgn * 0.275, 0.005, 0.095)],
            [0.088, 0.084], [0.088, 0.084],
            [{sb: 1.0}] * 2, mats["reed_skirt"], n_seg=12,
        )
        # Wide webbed clawed foot resting cleanly at Z = 0.0
        fx, fy = sgn * 0.27, -0.06
        mb.add_sculpted_ellipsoid((fx, fy, 0.036), 0.115, 0.140, 0.036, {sb: 1.0}, mats["kappa_skin"], n_seg=12, n_rings=6)
        toe_pts = []
        for tx_off in (-0.075, 0.0, 0.075):
            tb_p = (fx + tx_off, fy - 0.10, 0.026)
            tm_p = (fx + tx_off * 1.25, fy - 0.19, 0.018)
            tt_p = (fx + tx_off * 1.35, fy - 0.245, 0.012)
            toe_pts.append((tb_p, tm_p))
            mb.add_sculpted_tube([tb_p, tm_p], [0.026, 0.018], [0.020, 0.015], [{sb: 1.0}] * 2, mats["kappa_skin"], n_seg=8)
            mb.add_sculpted_tube([tm_p, tt_p], [0.016, 0.004], [0.014, 0.004], [{sb: 1.0}] * 2, mats["bone_claw"], n_seg=8)
        for wi in range(2):
            b0, m0 = toe_pts[wi]
            b1, m1 = toe_pts[wi + 1]
            mb.add_loft(
                [
                    ([Vector(b0) + Vector((0, 0, 0.004)), Vector(b1) + Vector((0, 0, 0.004)),
                      Vector(b1) - Vector((0, 0, 0.004)), Vector(b0) - Vector((0, 0, 0.004))], {sb: 1.0}),
                    ([Vector(m0) + Vector((0, 0, 0.003)), Vector(m1) + Vector((0, 0, 0.003)),
                      Vector(m1) - Vector((0, 0, 0.003)), Vector(m0) - Vector((0, 0, 0.003))], {sb: 1.0}),
                ],
                mats["kappa_skin"], cap_start=True, cap_end=True,
            )

    mesh_obj = mb.build_object(arm)

    # ==========================================================================
    # 5 EXPRESSIVE ARTICULATED KAPPA ANIMATIONS
    # ==========================================================================
    def kappa_idle(pb, t):
        w = t * math.pi * 2.0
        bob = math.sin(w)
        set_world_loc(pb["Pelvis"], 0.0, 0.0, -0.05 + bob * 0.04)
        set_world_rot(pb["Spine1"], rx_deg=9.0 + bob * 3.0, rz_deg=math.sin(w * 0.5) * 4.5)
        set_world_rot(pb["Head"], rx_deg=-7.0 - bob * 3.0, rz_deg=math.sin(w - 0.6) * 14.0)
        set_world_rot(pb["Jaw"], rx_deg=max(0.0, math.sin(w * 2.0) - 0.52) * 38.0)
        set_world_rot(pb["Tail"], rx_deg=7.0, rz_deg=math.sin(w * 2.0) * 18.0)
        set_world_rot(pb["WardHip"], rx_deg=math.sin(w) * 8.0, ry_deg=math.cos(w) * 6.0)
        set_world_rot(pb["UpperArmL"], rx_deg=10.0 + bob * 7.0, ry_deg=12.0, rz_deg=12.0)
        set_world_rot(pb["ForearmL"], rx_deg=-24.0 - bob * 8.0, rz_deg=-10.0)
        set_world_rot(pb["HandL"], rx_deg=math.sin(w * 2.0) * 12.0)
        set_world_rot(pb["UpperArmR"], rx_deg=10.0 - bob * 7.0, ry_deg=-12.0, rz_deg=-12.0)
        set_world_rot(pb["ForearmR"], rx_deg=-24.0 + bob * 8.0, rz_deg=10.0)
        set_world_rot(pb["HandR"], rx_deg=math.cos(w * 2.0) * 12.0)
        set_world_rot(pb["ThighL"], rx_deg=-12.0 - bob * 6.0, rz_deg=10.0)
        set_world_rot(pb["ShinL"], rx_deg=20.0 + bob * 9.0)
        set_world_rot(pb["ThighR"], rx_deg=-12.0 - bob * 6.0, rz_deg=-10.0)
        set_world_rot(pb["ShinR"], rx_deg=20.0 + bob * 9.0)

    def kappa_walk(pb, t):
        w = t * math.pi * 2.0
        s = math.sin(w)
        c = math.cos(w)
        set_world_loc(pb["Pelvis"], s * 0.05, 0.0, abs(c) * 0.07 - 0.07)
        set_world_rot(pb["Pelvis"], rx_deg=8.0, ry_deg=s * 8.0, rz_deg=-s * 9.0)
        set_world_rot(pb["Spine1"], rx_deg=7.0, ry_deg=-s * 5.0, rz_deg=s * 10.0)
        set_world_rot(pb["Head"], rx_deg=-9.0, rz_deg=-s * 8.0)
        set_world_rot(pb["Tail"], rx_deg=6.0, rz_deg=-s * 24.0)
        set_world_rot(pb["WardHip"], rx_deg=12.0 + c * 9.0)
        set_world_rot(pb["ThighL"], rx_deg=s * 36.0 - 10.0, rz_deg=12.0)
        set_world_rot(pb["ShinL"], rx_deg=max(0.0, -c) * 42.0 + 16.0)
        set_world_rot(pb["ThighR"], rx_deg=-s * 36.0 - 10.0, rz_deg=-12.0)
        set_world_rot(pb["ShinR"], rx_deg=max(0.0, c) * 42.0 + 16.0)
        set_world_rot(pb["UpperArmL"], rx_deg=-s * 32.0, ry_deg=12.0, rz_deg=12.0)
        set_world_rot(pb["ForearmL"], rx_deg=-28.0, rz_deg=-8.0)
        set_world_rot(pb["UpperArmR"], rx_deg=s * 32.0, ry_deg=-12.0, rz_deg=-12.0)
        set_world_rot(pb["ForearmR"], rx_deg=-28.0, rz_deg=8.0)

    def kappa_run(pb, t):
        w = t * math.pi * 2.0
        s = math.sin(w)
        c = math.cos(w)
        set_world_loc(pb["Pelvis"], s * 0.07, 0.0, abs(c) * 0.13 - 0.11)
        set_world_rot(pb["Pelvis"], rx_deg=18.0, ry_deg=s * 9.0, rz_deg=-s * 12.0)
        set_world_rot(pb["Spine1"], rx_deg=14.0, rz_deg=s * 14.0)
        set_world_rot(pb["Head"], rx_deg=-20.0)
        set_world_rot(pb["Jaw"], rx_deg=16.0)
        set_world_rot(pb["WardHip"], rx_deg=26.0 + s * 10.0)
        set_world_rot(pb["ThighL"], rx_deg=s * 48.0 - 12.0, rz_deg=14.0)
        set_world_rot(pb["ShinL"], rx_deg=max(0.0, -c) * 52.0 + 20.0)
        set_world_rot(pb["ThighR"], rx_deg=-s * 48.0 - 12.0, rz_deg=-14.0)
        set_world_rot(pb["ShinR"], rx_deg=max(0.0, c) * 52.0 + 20.0)
        set_world_rot(pb["UpperArmL"], rx_deg=-s * 46.0 + 18.0, ry_deg=14.0, rz_deg=16.0)
        set_world_rot(pb["ForearmL"], rx_deg=-36.0)
        set_world_rot(pb["UpperArmR"], rx_deg=s * 46.0 + 18.0, ry_deg=-14.0, rz_deg=-16.0)
        set_world_rot(pb["ForearmR"], rx_deg=-36.0)

    def kappa_attack(pb, t):
        # Coiled amphibious ambush -> double cross-claw slash + snapping beak bite!
        if t < 0.28:
            k = math.sin((t / 0.28) * math.pi * 0.5)
            set_world_loc(pb["Pelvis"], 0.0, 0.10 * k, -0.17 * k)
            set_world_rot(pb["Spine1"], rx_deg=-8.0 * k, rz_deg=-20.0 * k)
            set_world_rot(pb["UpperArmR"], rx_deg=78.0 * k, ry_deg=-26.0 * k, rz_deg=-24.0 * k)
            set_world_rot(pb["UpperArmL"], rx_deg=46.0 * k, ry_deg=20.0 * k, rz_deg=20.0 * k)
            set_world_rot(pb["Jaw"], rx_deg=32.0 * k)
        elif t < 0.56:
            k = (t - 0.28) / 0.28
            e = k * k * (3.0 - 2.0 * k)
            set_world_loc(pb["Pelvis"], 0.0, 0.10 - 0.34 * e, -0.17 + 0.22 * math.sin(k * math.pi))
            set_world_rot(pb["Spine1"], rx_deg=-8.0 + 30.0 * e, rz_deg=-20.0 + 48.0 * e)
            set_world_rot(pb["UpperArmR"], rx_deg=78.0 - 130.0 * e, ry_deg=-26.0 + 52.0 * e, rz_deg=-24.0 + 48.0 * e)
            set_world_rot(pb["ForearmR"], rx_deg=-24.0, rz_deg=20.0 * e)
            set_world_rot(pb["HandR"], rx_deg=-22.0 * e)
            set_world_rot(pb["UpperArmL"], rx_deg=46.0 + 30.0 * e, ry_deg=20.0, rz_deg=20.0)
            set_world_rot(pb["Jaw"], rx_deg=32.0 - 24.0 * e)
        elif t < 0.80:
            k = (t - 0.56) / 0.24
            e = k * k * (3.0 - 2.0 * k)
            set_world_loc(pb["Pelvis"], 0.0, -0.24 + 0.12 * e, -0.09 * e)
            set_world_rot(pb["Spine1"], rx_deg=22.0, rz_deg=28.0 - 52.0 * e)
            set_world_rot(pb["UpperArmL"], rx_deg=76.0 - 125.0 * e, ry_deg=20.0 - 46.0 * e, rz_deg=20.0 - 44.0 * e)
            set_world_rot(pb["ForearmL"], rx_deg=-24.0, rz_deg=-20.0 * e)
            set_world_rot(pb["HandL"], rx_deg=-22.0 * e)
            set_world_rot(pb["UpperArmR"], rx_deg=-52.0 + 36.0 * e, ry_deg=20.0 * (1.0 - e))
            set_world_rot(pb["Jaw"], rx_deg=8.0 + 24.0 * math.sin(k * math.pi))
        else:
            k = (t - 0.80) / 0.20
            set_world_loc(pb["Pelvis"], 0.0, -0.12 * (1.0 - k), -0.09 * (1.0 - k))
            set_world_rot(pb["Spine1"], rx_deg=22.0 * (1.0 - k), rz_deg=-24.0 * (1.0 - k))
            set_world_rot(pb["UpperArmL"], rx_deg=-48.0 * (1.0 - k), ry_deg=12.0, rz_deg=12.0)
            set_world_rot(pb["UpperArmR"], rx_deg=-16.0 * (1.0 - k), ry_deg=-12.0, rz_deg=-12.0)

    def kappa_death(pb, t):
        e = min(1.0, t * 1.2)
        e2 = e * e * (3.0 - 2.0 * e)
        twitch = math.sin(t * 24.0) * max(0.0, 1.0 - t * 1.3) * 18.0
        set_world_loc(pb["Pelvis"], 0.0, 0.24 * e2, -0.40 * e2 + math.sin(min(1.0, t * 1.8) * math.pi) * 0.20)
        set_world_rot(pb["Pelvis"], rx_deg=-88.0 * e2, ry_deg=8.0 * e2, rz_deg=6.0 * e2)
        set_world_rot(pb["UpperArmL"], rx_deg=-36.0 * e2 + twitch, ry_deg=46.0 * e2, rz_deg=30.0 * e2)
        set_world_rot(pb["UpperArmR"], rx_deg=-36.0 * e2 - twitch, ry_deg=-46.0 * e2, rz_deg=-30.0 * e2)
        set_world_rot(pb["ThighL"], rx_deg=-42.0 * e2 - twitch, rz_deg=24.0 * e2)
        set_world_rot(pb["ThighR"], rx_deg=-42.0 * e2 + twitch, rz_deg=-24.0 * e2)
        set_world_rot(pb["Head"], rx_deg=-18.0 * e2, rz_deg=12.0 * e2)
        set_world_rot(pb["Jaw"], rx_deg=22.0 * e2)

    bake_action_to_nla(arm, "Idle", 52, kappa_idle, loop=True)
    bake_action_to_nla(arm, "Walk", 30, kappa_walk, loop=True)
    bake_action_to_nla(arm, "Run", 20, kappa_run, loop=True)
    bake_action_to_nla(arm, "Attack", 34, kappa_attack, loop=True)
    bake_action_to_nla(arm, "Death", 38, kappa_death, loop=False)

    glb_path = export_yokai_glb("yokai_kappa.glb", arm, mesh_obj)
    return glb_path


# ==============================================================================
# 6. HIGH-RES EEVEE STUDIO PREVIEW RENDERER (FRONT 3/4 + REAR 3/4)
# ==============================================================================

def render_single_preview(glb_path, out_png, cam_loc, cam_rot_deg, yaw_deg=28.0, clip_name="Idle", clip_frac=0.18):
    os.makedirs(os.path.dirname(out_png), exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = (
        "BLENDER_EEVEE"
        if "BLENDER_EEVEE" in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items
        else "BLENDER_EEVEE_NEXT"
    )
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 1024
    scene.render.filepath = out_png

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.14, 0.15, 0.20, 1.0)
        bg.inputs["Strength"].default_value = 0.78

    # Studio slate ground disc
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=3.5, depth=0.06, location=(0.0, 0.0, -0.03))
    ground = bpy.context.active_object
    gmat = bpy.data.materials.new("GroundMat")
    gmat.use_nodes = True
    gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.22, 0.21, 0.19, 1.0)
    gmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.85
    ground.data.materials.append(gmat)

    # Studio 3-point lighting
    sun = bpy.data.lights.new("KeySun", type="SUN")
    sun.energy = 3.1
    sun.color = (1.0, 0.94, 0.84)
    so = bpy.data.objects.new("KeySun", sun)
    so.rotation_euler = (math.radians(48), math.radians(12), math.radians(-26))
    scene.collection.objects.link(so)

    fill = bpy.data.lights.new("FillArea", type="AREA")
    fill.energy = 58.0
    fill.color = (0.76, 0.88, 1.0)
    fill.size = 3.2
    fo = bpy.data.objects.new("FillArea", fill)
    fo.location = (-2.6, -2.8, 1.8)
    fo.rotation_euler = (math.radians(76), 0, math.radians(-42))
    scene.collection.objects.link(fo)

    rim = bpy.data.lights.new("RimArea", type="AREA")
    rim.energy = 115.0
    rim.color = (1.0, 0.82, 0.56)
    rim.size = 2.6
    ro = bpy.data.objects.new("RimArea", rim)
    ro.location = (1.8, 2.8, 2.4)
    ro.rotation_euler = (math.radians(115), 0, math.radians(34))
    scene.collection.objects.link(ro)

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    added = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in added if o.parent is None]
    for r in roots:
        r.rotation_mode = "XYZ"
        r.rotation_euler.z = math.radians(yaw_deg)

    # Evaluate requested pose frame
    for o in added:
        if o.type == "ARMATURE" and o.animation_data:
            for tr in o.animation_data.nla_tracks:
                if tr.name == clip_name and len(tr.strips) > 0:
                    st = tr.strips[0]
                    scene.frame_set(int(st.action_frame_start + clip_frac * (st.action_frame_end - st.action_frame_start)))
                    break

    cdata = bpy.data.cameras.new("PreviewCam")
    cdata.lens = 42
    cobj = bpy.data.objects.new("PreviewCam", cdata)
    cobj.location = cam_loc
    cobj.rotation_euler = tuple(math.radians(a) for a in cam_rot_deg)
    scene.collection.objects.link(cobj)
    scene.camera = cobj

    bpy.ops.render.render(write_still=True)
    print(f"[PREVIEW] Rendered -> {out_png}")


def main():
    kitsune_glb = build_kitsune_v2()
    kappa_glb = build_kappa_v2()

    # Render front 3/4 previews (exact requested paths) + rear 3/4 previews for full inspection
    render_single_preview(
        kitsune_glb, KITSUNE_PREVIEW_OUT,
        cam_loc=(0.0, -3.95, 1.85), cam_rot_deg=(77, 0, 0), yaw_deg=34.0,
    )
    render_single_preview(
        kitsune_glb, KITSUNE_PREVIEW_OUT.replace(".png", "_back.png"),
        cam_loc=(0.0, 3.85, 1.78), cam_rot_deg=(77, 0, 180), yaw_deg=-26.0,
    )
    render_single_preview(
        kappa_glb, KAPPA_PREVIEW_OUT,
        cam_loc=(0.0, -3.05, 1.68), cam_rot_deg=(73, 0, 0), yaw_deg=26.0,
    )
    render_single_preview(
        kappa_glb, KAPPA_PREVIEW_OUT.replace(".png", "_back.png"),
        cam_loc=(0.0, 3.05, 1.48), cam_rot_deg=(77, 0, 180), yaw_deg=-26.0,
    )


if __name__ == "__main__":
    main()
