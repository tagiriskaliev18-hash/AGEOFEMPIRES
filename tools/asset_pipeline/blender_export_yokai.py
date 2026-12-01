"""
Blender 5.3 Procedural Sculpting, Hand-Painted Sumi-e PBR Texturing,
Rigging & Multi-Clip Skeletal Animation Exporter for Japanese Mythological Yokai:
  - yokai_oni.glb      (Crimson Horned Oni with Tiger Skin, Sode Pauldron & Spiked Kanabo)
  - yokai_tengu.glb    (Winged Dai-Tengu Warrior with Layered Raven Wings, Armor & Ha-Uchiwa Fan)
  - yokai_kitsune.glb  (Sacred Kyubi-no-Kitsune Nine-Tailed Spirit Fox with Kumadori & Shrine Scarf)
  - yokai_kappa.glb    (River Kappa Turtle-Shell Spirit with Hexagonal Carapace, Beak & Glowing Sara Dish)

Each GLB contains:
  - Sculpted multi-profile organic meshes (NO primitive boxes/spheres)
  - Embedded 512x512 sumi-e painted PBR textures (Albedo + Sobel Tangent Normal + Roughness)
  - Full hierarchical Armature with smooth per-joint vertex weights
  - 5 expressive skeletal AnimationClips: Idle, Walk, Run, Attack, Death

Coordinate convention matching game/src/render/WorldRenderer.ts:
  - Blender -Y  -> Three.js +Z (forward)
  - Blender +Z  -> Three.js +Y (up)
  - Blender -X  -> Character Right, +X -> Character Left
  - Feet grounded cleanly at Z = 0.0
"""

import math
import os
import sys
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix, Euler

OUT_DIR = r"C:\Users\user\Desktop\ageofempires\AGEOFEMPIRES\game\public\assets\models"
PREVIEW_OUT = r"C:\Users\user\.gemini\antigravity\brain\cfd49e54-c8d1-47f6-9701-9a5e715ff77e\scratch\yokai_blender_preview.png"
FPS = 24


# ==============================================================================
# 1. PROCEDURAL SUMI-E PBR TEXTURE ENGINE (NUMPY -> BLENDER PACKED IMAGES)
# ==============================================================================

def _hash_noise(gx, gy, seed=0):
    n = np.sin(gx * 127.1 + gy * 311.7 + seed * 74.7) * 43758.5453123
    return n - np.floor(n)


def fbm2d(u, v, octaves=4, freq=6.0, seed=0):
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


def height_to_normal(h, strength=2.6):
    """Convert scalar heightfield (H, W) in [0, 1] into tangent-space RGB normal map."""
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nz = np.ones_like(h, dtype=np.float32)
    nx = -gx
    ny = -gy
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1)
    return np.clip(rgb, 0.0, 1.0).astype(np.float32)


import tempfile

_TMP_TEX_DIR = tempfile.mkdtemp(prefix="okami_yokai_tex_")


def _array_to_blender_image(name, rgb_or_gray, is_data=False):
    h, w = rgb_or_gray.shape[:2]
    if rgb_or_gray.ndim == 2:
        rgba = np.stack([rgb_or_gray, rgb_or_gray, rgb_or_gray, np.ones_like(rgb_or_gray)], axis=-1)
    elif rgb_or_gray.shape[2] == 3:
        rgba = np.concatenate([rgb_or_gray, np.ones((h, w, 1), dtype=np.float32)], axis=-1)
    else:
        rgba = rgb_or_gray
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False)
    if is_data:
        img.colorspace_settings.name = 'Non-Color'
    else:
        img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel())
    img.update()
    png_path = os.path.join(_TMP_TEX_DIR, f"{name}.png")
    img.filepath_raw = png_path
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img


def make_pbr_material(name, albedo_rgb, height_map, rough_map, metallic=0.0, normal_strength=1.1,
                      emission_rgb=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = metallic
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")

    # Albedo image
    alb_img = _array_to_blender_image(f"{name}_alb", albedo_rgb, is_data=False)
    alb_node = nt.nodes.new("ShaderNodeTexImage")
    alb_node.image = alb_img
    nt.links.new(tex_coord.outputs["UV"], alb_node.inputs["Vector"])
    nt.links.new(alb_node.outputs["Color"], bsdf.inputs["Base Color"])

    # Roughness image
    rgh_img = _array_to_blender_image(f"{name}_rgh", rough_map, is_data=True)
    rgh_node = nt.nodes.new("ShaderNodeTexImage")
    rgh_node.image = rgh_img
    nt.links.new(tex_coord.outputs["UV"], rgh_node.inputs["Vector"])
    nt.links.new(rgh_node.outputs["Color"], bsdf.inputs["Roughness"])

    # Tangent Normal map from height
    if height_map is not None and normal_strength > 0.0:
        nrm_rgb = height_to_normal(height_map, strength=3.2)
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


def make_emissive_material(name, color_rgb, strength=2.6, roughness=0.22):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (color_rgb[0], color_rgb[1], color_rgb[2], 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Emission Color"].default_value = (color_rgb[0], color_rgb[1], color_rgb[2], 1.0)
    bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def build_uv_grid(size=512):
    lin = np.linspace(0.0, 1.0, size, endpoint=False, dtype=np.float32)
    u, v = np.meshgrid(lin, lin)
    return u, v


def generate_materials():
    """Generate rich hand-painted sumi-e / ukiyo-e PBR material library (512x512)."""
    u, v = build_uv_grid(512)
    mats = {}

    # 1. Oni Crimson Demon Skin (sumi-e muscle ink shading + battle scars + pores)
    n1 = fbm2d(u, v, octaves=5, freq=6.0, seed=11)
    n2 = fbm2d(u * 2.0, v * 0.8, octaves=4, freq=12.0, seed=23)
    ink_lines = np.clip((np.sin((u * 18.0 + n1 * 4.5) * math.pi) ** 14) * n2, 0.0, 1.0)
    swirl = np.clip(np.sin((u * 8.0 + v * 6.0 + n1 * 3.8) * math.pi) * 0.5 + 0.5, 0.0, 1.0)
    tattoo = ((swirl > 0.86) & (v > 0.35) & (v < 0.72)).astype(np.float32) * 0.42
    base_r = 0.56 + 0.24 * n1 - 0.16 * ink_lines - 0.26 * tattoo
    base_g = 0.11 + 0.09 * n1 - 0.05 * ink_lines - 0.06 * tattoo
    base_b = 0.09 + 0.06 * n2 - 0.04 * ink_lines - 0.04 * tattoo
    oni_alb = np.stack([base_r, base_g, base_b], axis=-1)
    oni_h = n1 * 0.55 + n2 * 0.35 - ink_lines * 0.28
    oni_r = np.clip(0.42 + 0.28 * (1.0 - n1) + tattoo * 0.25, 0.28, 0.85)
    mats["oni_skin"] = make_pbr_material("Mat_OniSkin", oni_alb, oni_h, oni_r, normal_strength=1.2)

    # 2. Oni Tiger Skin (warm burnt ochre fur + crisp ink black tiger stripes)
    fn = fbm2d(u * 3.0, v * 12.0, octaves=4, freq=8.0, seed=31)
    warp = fbm2d(u, v, octaves=4, freq=5.0, seed=37)
    stripe_wave = np.sin((v * 9.0 + warp * 1.9 + np.sin(u * math.pi * 4.0) * 0.4) * math.pi * 2.0)
    stripe = np.clip((stripe_wave - 0.46) * 5.2, 0.0, 1.0)
    fur_strand = fbm2d(u * 6.0, v * 2.0, octaves=3, freq=18.0, seed=41)
    tr = (0.76 + 0.16 * fn - 0.10 * fur_strand) * (1.0 - stripe * 0.90) + 0.05 * stripe
    tg = (0.44 + 0.14 * fn - 0.08 * fur_strand) * (1.0 - stripe * 0.92) + 0.04 * stripe
    tb = (0.11 + 0.06 * fn) * (1.0 - stripe * 0.88) + 0.03 * stripe
    tiger_alb = np.stack([tr, tg, tb], axis=-1)
    tiger_h = fur_strand * 0.7 + fn * 0.3 - stripe * 0.12
    tiger_r = np.clip(0.76 + 0.18 * fur_strand, 0.62, 0.96)
    mats["oni_tiger"] = make_pbr_material("Mat_OniTiger", tiger_alb, tiger_h, tiger_r, normal_strength=1.35)

    # 3. Samurai Lacquer Armor (black & vermilion Kozane plates + gold lacing Odoshi)
    plate_row = np.mod(v * 8.0, 1.0)
    lacing = ((np.mod(u * 24.0, 1.0) < 0.24) & (plate_row > 0.22) & (plate_row < 0.78)).astype(np.float32)
    gold_trim = (plate_row > 0.86).astype(np.float32)
    groove = (plate_row < 0.09).astype(np.float32)
    wear = fbm2d(u, v, octaves=4, freq=10.0, seed=53)
    ar = (0.10 + 0.05 * wear) * (1.0 - lacing - gold_trim) + 0.68 * lacing + 0.78 * gold_trim
    ag = (0.08 + 0.04 * wear) * (1.0 - lacing - gold_trim) + 0.13 * lacing + 0.56 * gold_trim
    ab = (0.09 + 0.04 * wear) * (1.0 - lacing - gold_trim) + 0.08 * lacing + 0.16 * gold_trim
    ar *= (1.0 - 0.65 * groove)
    ag *= (1.0 - 0.65 * groove)
    ab *= (1.0 - 0.65 * groove)
    arm_alb = np.stack([ar, ag, ab], axis=-1)
    arm_h = (1.0 - groove) * 0.6 + lacing * 0.35 + gold_trim * 0.15 + wear * 0.1
    arm_r = np.clip(0.26 + 0.22 * wear + lacing * 0.45 - gold_trim * 0.10, 0.16, 0.85)
    mats["lacquer_black"] = make_pbr_material("Mat_LacquerBlack", arm_alb, arm_h, arm_r, metallic=0.22, normal_strength=1.4)

    # 3b. Vermilion Samurai Lacquer Armor (for Dai-Tengu)
    vr = (0.58 + 0.12 * wear) * (1.0 - lacing - gold_trim) + 0.12 * lacing + 0.82 * gold_trim
    vg = (0.10 + 0.05 * wear) * (1.0 - lacing - gold_trim) + 0.09 * lacing + 0.60 * gold_trim
    vb = (0.07 + 0.03 * wear) * (1.0 - lacing - gold_trim) + 0.09 * lacing + 0.16 * gold_trim
    vr *= (1.0 - 0.6 * groove); vg *= (1.0 - 0.6 * groove); vb *= (1.0 - 0.6 * groove)
    mats["lacquer_red"] = make_pbr_material("Mat_LacquerRed", np.stack([vr, vg, vb], axis=-1), arm_h, arm_r,
                                            metallic=0.20, normal_strength=1.4)

    # 4. Hammered Iron Kanabo (forged dark steel + worn metallic edges + subtle rust)
    ham = fbm2d(u, v, octaves=5, freq=14.0, seed=61)
    scratch = fbm2d(u * 4.0, v * 1.5, octaves=3, freq=20.0, seed=67)
    ir = 0.17 + 0.16 * ham + 0.09 * scratch
    ig = 0.16 + 0.14 * ham + 0.08 * scratch
    ib = 0.18 + 0.14 * ham + 0.09 * scratch
    mats["kanabo_iron"] = make_pbr_material("Mat_KanaboIron", np.stack([ir, ig, ib], axis=-1),
                                            ham * 0.65 + scratch * 0.35,
                                            np.clip(0.32 + 0.34 * (1.0 - ham), 0.18, 0.72),
                                            metallic=0.82, normal_strength=1.45)

    # 5. Aged Ivory Horn / Tusk / Bone (dark ridged base -> ivory polished tip along v)
    ridge = np.sin(v * 26.0 * math.pi) * 0.5 + 0.5
    grain = fbm2d(u * 6.0, v, octaves=4, freq=12.0, seed=71)
    tip_grad = np.clip(v * 1.15, 0.0, 1.0)
    hr = 0.24 + 0.62 * tip_grad + 0.08 * grain - 0.08 * ridge * (1.0 - tip_grad)
    hg = 0.19 + 0.58 * tip_grad + 0.07 * grain - 0.07 * ridge * (1.0 - tip_grad)
    hb = 0.14 + 0.47 * tip_grad + 0.05 * grain - 0.05 * ridge * (1.0 - tip_grad)
    mats["bone_horn"] = make_pbr_material("Mat_BoneHorn", np.stack([hr, hg, hb], axis=-1),
                                          ridge * 0.55 * (1.0 - tip_grad * 0.6) + grain * 0.45,
                                          np.clip(0.62 - 0.28 * tip_grad + 0.12 * grain, 0.25, 0.85),
                                          normal_strength=1.3)

    # 6. Raven Wing Feather (iridescent ink-black barbs + central quill rachis + subtle teal/crimson sheen)
    quill = np.exp(-((u - 0.5) * 26.0) ** 2)
    barb_angle = np.abs(u - 0.5) * 34.0 + v * 48.0
    barbs = np.sin(barb_angle * math.pi) * 0.5 + 0.5
    fnf = fbm2d(u * 2.0, v * 4.0, octaves=4, freq=10.0, seed=83)
    irid = np.clip(np.sin((v * 2.5 + fnf * 0.8) * math.pi), 0.0, 1.0)
    tip_hi = np.clip((v - 0.72) * 3.5, 0.0, 1.0)
    fr = 0.05 + 0.05 * barbs + 0.16 * quill + 0.08 * tip_hi
    fg = 0.06 + 0.06 * barbs + 0.16 * quill + 0.09 * irid * (1.0 - tip_hi) + 0.06 * tip_hi
    fb = 0.09 + 0.09 * barbs + 0.18 * quill + 0.16 * irid
    mats["tengu_feather"] = make_pbr_material("Mat_TenguFeather", np.stack([fr, fg, fb], axis=-1),
                                              barbs * 0.55 + quill * 0.45,
                                              np.clip(0.36 + 0.24 * (1.0 - irid) + 0.12 * barbs, 0.22, 0.74),
                                              metallic=0.14, normal_strength=1.6)

    # 6b. Fan Feather (ivory-tipped raven wing fan Ha-Uchiwa)
    fan_white = np.clip((v - 0.42) * 2.2, 0.0, 1.0)
    ffr = fr * (1.0 - fan_white) + (0.86 - 0.08 * barbs) * fan_white
    ffg = fg * (1.0 - fan_white) + (0.82 - 0.08 * barbs) * fan_white
    ffb = fb * (1.0 - fan_white) + (0.74 - 0.07 * barbs) * fan_white
    mats["fan_feather"] = make_pbr_material("Mat_FanFeather", np.stack([ffr, ffg, ffb], axis=-1),
                                            barbs * 0.6 + quill * 0.4,
                                            np.clip(0.55 + 0.2 * barbs, 0.35, 0.82),
                                            normal_strength=1.5)

    # 7. Yamabushi Washi-Linen Kimono (woven cream-ivory cloth + sumi-e fold shadows)
    weave = (np.sin(u * 140.0) * np.sin(v * 140.0)) * 0.5 + 0.5
    folds = fbm2d(u * 1.5, v * 0.8, octaves=4, freq=5.0, seed=97)
    lr = 0.80 + 0.10 * folds - 0.06 * weave
    lg = 0.75 + 0.10 * folds - 0.06 * weave
    lb = 0.64 + 0.09 * folds - 0.05 * weave
    mats["tengu_linen"] = make_pbr_material("Mat_TenguLinen", np.stack([lr, lg, lb], axis=-1),
                                            folds * 0.65 + weave * 0.35,
                                            np.clip(0.78 + 0.15 * weave, 0.68, 0.95),
                                            normal_strength=0.9)

    # 8. Carved Lacquered Red Tengu Mask
    mn = fbm2d(u, v, octaves=4, freq=8.0, seed=103)
    mr = 0.68 + 0.14 * mn
    mg = 0.10 + 0.06 * mn
    mb = 0.07 + 0.04 * mn
    mats["tengu_mask"] = make_pbr_material("Mat_TenguMask", np.stack([mr, mg, mb], axis=-1),
                                           mn * 0.6,
                                           np.clip(0.24 + 0.18 * (1.0 - mn), 0.16, 0.48),
                                           normal_strength=0.85)

    # 9. Kitsune Pearl-White Silky Fur with Crimson Kumadori Shrine Markings (for head/face!)
    kf = fbm2d(u * 4.0, v * 1.5, octaves=5, freq=14.0, seed=113)
    ksoft = fbm2d(u, v, octaves=3, freq=5.0, seed=119)
    kum_wave = np.sin((u * 6.0 + np.sin(v * 5.0 * math.pi) * 0.4) * math.pi)
    kum = ((np.abs(kum_wave) > 0.92) & (v > 0.58) & (v < 0.82)).astype(np.float32) * 0.85
    kfr = (0.91 + 0.07 * ksoft - 0.08 * kf) * (1.0 - kum) + 0.76 * kum
    kfg = (0.87 + 0.06 * ksoft - 0.08 * kf) * (1.0 - kum) + 0.12 * kum
    kfb = (0.79 + 0.06 * ksoft - 0.07 * kf) * (1.0 - kum) + 0.09 * kum
    mats["kitsune_fur"] = make_pbr_material("Mat_KitsuneFur", np.stack([kfr, kfg, kfb], axis=-1),
                                            kf * 0.75 + ksoft * 0.25,
                                            np.clip(0.58 + 0.24 * kf, 0.42, 0.88),
                                            normal_strength=1.15)
    # 9b. Clean Pearl-White Silky Fur (for slender legs & body without red stripes)
    mats["kitsune_fur_clean"] = make_pbr_material(
        "Mat_KitsuneFurClean",
        np.stack([0.92 + 0.06 * ksoft - 0.07 * kf, 0.88 + 0.06 * ksoft - 0.07 * kf, 0.81 + 0.05 * ksoft - 0.06 * kf], axis=-1),
        kf * 0.75 + ksoft * 0.25,
        np.clip(0.58 + 0.24 * kf, 0.42, 0.88),
        normal_strength=1.1,
    )

    # 10. Kitsune Celestial Tail Fur (pearl cream -> warm gold -> vermilion crimson tip along v!)
    tf = fbm2d(u * 8.0, v * 2.0, octaves=4, freq=16.0, seed=127)
    tip_t = np.clip((v - 0.55) / 0.45, 0.0, 1.0)
    mid_gold = np.clip(np.sin(v * math.pi) * 0.65, 0.0, 1.0)
    ttr = 0.93 * (1.0 - tip_t) + 0.85 * tip_t - 0.08 * tf
    ttg = (0.89 - 0.08 * mid_gold) * (1.0 - tip_t) + 0.16 * tip_t - 0.08 * tf
    ttb = (0.80 - 0.24 * mid_gold) * (1.0 - tip_t) + 0.10 * tip_t - 0.06 * tf
    mats["kitsune_tail"] = make_pbr_material("Mat_KitsuneTail", np.stack([ttr, ttg, ttb], axis=-1),
                                             tf * 0.85,
                                             np.clip(0.54 + 0.26 * tf, 0.40, 0.85),
                                             normal_strength=1.25)

    # 11. Kitsune Vermilion Shrine Silk Scarf
    sn = fbm2d(u * 2.0, v * 2.0, octaves=4, freq=10.0, seed=131)
    edge_gold = ((u < 0.08) | (u > 0.92)).astype(np.float32)
    sr = (0.76 + 0.12 * sn) * (1.0 - edge_gold) + 0.88 * edge_gold
    sg = (0.10 + 0.05 * sn) * (1.0 - edge_gold) + 0.66 * edge_gold
    sb = (0.08 + 0.04 * sn) * (1.0 - edge_gold) + 0.18 * edge_gold
    mats["shrine_silk"] = make_pbr_material("Mat_ShrineSilk", np.stack([sr, sg, sb], axis=-1),
                                            sn * 0.5,
                                            np.clip(0.45 + 0.2 * sn, 0.30, 0.72),
                                            normal_strength=0.8)

    # 12. Kappa River Amphibian Scaled Jade Skin (wet sheen + darker mossy spots + fine scales)
    scale_x = np.sin(u * 42.0 * math.pi)
    scale_y = np.sin(v * 42.0 * math.pi + np.sin(u * 21.0 * math.pi))
    scales = np.clip((scale_x * scale_y) * 0.5 + 0.5, 0.0, 1.0)
    mottle = fbm2d(u, v, octaves=5, freq=7.0, seed=139)
    spots = (mottle > 0.64).astype(np.float32)
    kr = 0.18 + 0.14 * mottle - 0.06 * spots + 0.04 * scales
    kg = 0.44 + 0.18 * mottle - 0.11 * spots + 0.06 * scales
    kb = 0.22 + 0.10 * mottle - 0.05 * spots + 0.03 * scales
    mats["kappa_skin"] = make_pbr_material("Mat_KappaSkin", np.stack([kr, kg, kb], axis=-1),
                                           scales * 0.55 + mottle * 0.45,
                                           np.clip(0.28 + 0.22 * (1.0 - scales) + 0.10 * spots, 0.18, 0.56),
                                           normal_strength=1.45)

    # 13. Kappa Hexagonal Tortoise Carapace Shell (concentric growth rings + dark mossy grooves)
    dist_c = np.sqrt((u - 0.5) ** 2 + (v - 0.5) ** 2) * 2.0
    rings = np.sin(dist_c * 24.0 * math.pi) * 0.5 + 0.5
    shn = fbm2d(u, v, octaves=4, freq=10.0, seed=149)
    rim_dark = np.clip((dist_c - 0.72) * 3.0, 0.0, 1.0)
    shr = (0.26 + 0.14 * shn + 0.07 * rings) * (1.0 - 0.55 * rim_dark)
    shg = (0.31 + 0.14 * shn + 0.07 * rings) * (1.0 - 0.50 * rim_dark)
    shb = (0.14 + 0.07 * shn + 0.04 * rings) * (1.0 - 0.50 * rim_dark)
    mats["kappa_shell"] = make_pbr_material("Mat_KappaShell", np.stack([shr, shg, shb], axis=-1),
                                            rings * 0.45 + shn * 0.35 - rim_dark * 0.55,
                                            np.clip(0.46 + 0.25 * rim_dark + 0.12 * shn, 0.30, 0.86),
                                            normal_strength=1.65)

    # 14. Kappa Ochre Plastron Belly & Beak
    bseg = np.abs(np.sin(v * 7.0 * math.pi))
    bn = fbm2d(u, v, octaves=4, freq=9.0, seed=157)
    bbr = 0.68 + 0.12 * bn - 0.14 * (1.0 - bseg)
    bbg = 0.54 + 0.10 * bn - 0.12 * (1.0 - bseg)
    bbb = 0.24 + 0.06 * bn - 0.06 * (1.0 - bseg)
    mats["kappa_belly"] = make_pbr_material("Mat_KappaBelly", np.stack([bbr, bbg, bbb], axis=-1),
                                            bseg * 0.55 + bn * 0.45,
                                            np.clip(0.52 + 0.2 * bn, 0.34, 0.78),
                                            normal_strength=1.2)

    # 15. Dark Wet / Wild Hair (ink black with silky specular strands)
    hstr = fbm2d(u * 12.0, v * 1.5, octaves=4, freq=18.0, seed=163)
    hrr = 0.05 + 0.07 * hstr
    hrg = 0.05 + 0.07 * hstr
    hrb = 0.07 + 0.09 * hstr
    mats["dark_hair"] = make_pbr_material("Mat_DarkHair", np.stack([hrr, hrg, hrb], axis=-1),
                                          hstr,
                                          np.clip(0.32 + 0.30 * (1.0 - hstr), 0.22, 0.68),
                                          normal_strength=1.35)

    # 16. Antique Samurai Gold & Braided Rope
    gn = fbm2d(u, v, octaves=4, freq=12.0, seed=173)
    mats["gold"] = make_pbr_material("Mat_Gold",
                                     np.stack([0.84 + 0.10 * gn, 0.64 + 0.10 * gn, 0.20 + 0.06 * gn], axis=-1),
                                     gn, np.clip(0.24 + 0.20 * (1.0 - gn), 0.15, 0.45),
                                     metallic=0.88, normal_strength=0.9)

    rope_twist = np.sin((u * 16.0 + v * 16.0) * math.pi) * 0.5 + 0.5
    mats["rope"] = make_pbr_material("Mat_Rope",
                                     np.stack([0.52 + 0.16 * rope_twist, 0.42 + 0.13 * rope_twist, 0.25 + 0.08 * rope_twist], axis=-1),
                                     rope_twist, np.clip(0.82 + 0.12 * (1.0 - rope_twist), 0.7, 0.96),
                                     normal_strength=1.55)

    # 17. Glowing Emissives (Amber Eyes, Kappa Water Sara, Kitsunebi Blue-Gold)
    mats["eye_amber"] = make_emissive_material("Mat_EyeAmber", (1.0, 0.68, 0.08), strength=3.4, roughness=0.12)
    mats["kappa_water"] = make_emissive_material("Mat_KappaWater", (0.18, 0.92, 0.86), strength=2.2, roughness=0.06)
    mats["white_hair"] = make_pbr_material("Mat_WhiteHair",
                                           np.stack([0.88 + 0.08 * hstr, 0.87 + 0.08 * hstr, 0.85 + 0.07 * hstr], axis=-1),
                                           hstr, np.clip(0.55 + 0.2 * hstr, 0.4, 0.85), normal_strength=1.1)

    return mats


# ==============================================================================
# 2. SCULPTURAL BMESH BUILDER WITH WEIGHTED VERTEX-GROUP TRACKING
# ==============================================================================

class RiggedMeshBuilder:
    """Builds multi-material sculpted geometry with exact smooth per-bone vertex weights."""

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

    def add_loft(self, rings, mat, cap_start=True, cap_end=True, uv_u_scale=1.0, uv_v_scale=1.0):
        """
        rings: list of tuples (points: list[Vector], weights: dict[str, float])
        All rings must share the same ring vertex count >= 3.
        Produces smooth-shaded sculpted surface with clean cylindrical UVs & bone weights.
        """
        m_idx = self.mat_index(mat)
        n_rings = len(rings)
        n_seg = len(rings[0][0])
        bm_rings = []

        for r_i, (pts, wdict) in enumerate(rings):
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
                    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
                    for loop, uv in zip(f.loops, uvs):
                        loop[self.uv_layer].uv = uv
                except ValueError:
                    pass

        if cap_start and n_seg >= 3:
            center_p = sum(rings[0][0], Vector()) / n_seg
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
            center_p = sum(rings[-1][0], Vector()) / n_seg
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
                          profile_fn=None, cap_start=True, cap_end=True, uv_u_scale=1.0, uv_v_scale=1.0):
        """
        Build an organic loft along a 3D spine curve `centers` with local Frenet frames.
        `profile_fn(u_frac, theta) -> (scale_r, dx_local, dy_local)` adds anatomical sculpting!
        """
        n = len(centers)
        rings = []
        prev_right = Vector((1.0, 0.0, 0.0))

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

            # Construct consistent local frame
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
                lx = (math.cos(th) * rx * scale_r + ox)
                ly = (math.sin(th) * ry * scale_r + oy)
                pts.append(c + right * lx + fwd * ly)
            rings.append((pts, weights_list[i]))

        self.add_loft(rings, mat, cap_start=cap_start, cap_end=cap_end,
                      uv_u_scale=uv_u_scale, uv_v_scale=uv_v_scale)

    def add_sculpted_ellipsoid(self, center, rx, ry, rz, weights, mat, n_seg=14, n_rings=9,
                               rot_euler=(0.0, 0.0, 0.0), deform_fn=None):
        """Sculpted organic ellipsoid with optional anatomical deformation function."""
        rot_m = Euler(rot_euler, 'XYZ').to_matrix()
        c = Vector(center)
        rings = []
        for r_i in range(1, n_rings):
            phi = (r_i / n_rings) * math.pi  # 0 (bottom) to pi (top)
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

    def add_curved_feather(self, root_pos, direction, width_axis, length, width, arch, weights_base, weights_tip, mat):
        """Solid closed sculpted feather blade (diamond cross-section) with clean 0..1 UVs & manifold normals!"""
        d = Vector(direction).normalized()
        w_ax = Vector(width_axis)
        w_ax = (w_ax - d * w_ax.dot(d))
        if w_ax.length < 1e-4:
            w_ax = d.cross(Vector((0, 0, 1)))
            if w_ax.length < 1e-4:
                w_ax = d.cross(Vector((1, 0, 0)))
        w_ax.normalize()
        n_ax = d.cross(w_ax).normalized()
        p0 = Vector(root_pos)

        steps = 6
        rings = []
        for i in range(steps + 1):
            t = i / steps
            w_prof = math.sin(math.pow(max(0.02, min(0.99, t)), 0.68) * math.pi) * width * (1.0 - 0.14 * t)
            if i == 0:
                w_prof = width * 0.22
            elif i == steps:
                w_prof = width * 0.03
            bend = math.sin(t * math.pi) * arch + (t * t) * arch * 0.40
            thick = max(0.005, 0.016 * (1.0 - 0.65 * t))
            center = p0 + d * (t * length) + n_ax * bend

            wdict = {}
            for k, v in weights_base.items():
                wdict[k] = wdict.get(k, 0.0) + v * (1.0 - t * 0.65)
            for k, v in weights_tip.items():
                wdict[k] = wdict.get(k, 0.0) + v * (t * 0.65)

            # Closed 4-point diamond feather cross-section (manifold, zero z-fighting!)
            pts = [
                center - w_ax * w_prof,
                center + n_ax * thick,
                center + w_ax * w_prof,
                center - n_ax * (thick * 0.8),
            ]
            rings.append((pts, wdict))
        self.add_loft(rings, mat, cap_start=True, cap_end=True, uv_u_scale=1.0, uv_v_scale=1.0)

    def add_armor_plate(self, center, width, height, depth, curve, rot_euler, weights, mat):
        """Beveled curved Japanese Kozane/Sode armor plate."""
        rot_m = Euler(rot_euler, 'XYZ').to_matrix()
        c = Vector(center)
        rings = []
        for iz in range(4):
            fz = (iz / 3.0) - 0.5
            z = fz * height
            # Slight downward flare
            w_cur = width * (1.0 + 0.08 * (0.5 - fz))
            pts = []
            # 8-point beveled curved slab cross-section
            coords = [
                (-0.5, -0.5), (0.0, -0.5 - curve), (0.5, -0.5),
                (0.5, 0.5), (0.0, 0.5 - curve), (-0.5, 0.5),
            ]
            for cx, cy in coords:
                p_loc = Vector((cx * w_cur, cy * depth, z))
                pts.append(c + rot_m @ p_loc)
            rings.append((pts, weights))
        self.add_loft(rings, mat, cap_start=True, cap_end=True)

    def add_hair_lock(self, pts, rad_start, weights_base, weights_tip, mat):
        """Tapered curved sculptural hair/mane/fur strand (NOT spheres!)."""
        n = len(pts)
        rxs = []
        rys = []
        wl = []
        for i in range(n):
            t = i / max(1, n - 1)
            r = rad_start * ((1.0 - t) ** 0.72 + 0.05)
            rxs.append(r)
            rys.append(r * 0.62)
            w = {}
            for k, v in weights_base.items():
                w[k] = w.get(k, 0.0) + v * (1.0 - t * 0.7)
            for k, v in weights_tip.items():
                w[k] = w.get(k, 0.0) + v * (t * 0.7)
            wl.append(w)
        self.add_sculpted_tube(pts, rxs, rys, wl, mat, n_seg=6, cap_start=True, cap_end=True)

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
        mod = obj.modifiers.new(name="Armature", type='ARMATURE')
        mod.object = arm_obj
        return obj


# ==============================================================================
# 3. ARMATURE + MULTI-CLIP NLA ANIMATION ENGINE (BLENDER 5.3 COMPATIBLE)
# ==============================================================================

def create_armature(name, bone_specs):
    """
    bone_specs: list of (bone_name, parent_name_or_None, head_xyz, tail_xyz)
    """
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
    """
    Apply an exact world-space rotation (degrees) cleanly in bone-local pose space.
    Order is Mz @ Mx @ My so `ry_deg` ALWAYS abducts a hanging arm cleanly outward
    before `rx_deg` swings it forward/upward and `rz_deg` twists horizontally!
    """
    R = pb.bone.matrix_local.to_3x3()
    Mx = Matrix.Rotation(math.radians(rx_deg), 3, 'X')
    My = Matrix.Rotation(math.radians(ry_deg), 3, 'Y')
    Mz = Matrix.Rotation(math.radians(rz_deg), 3, 'Z')
    M_w = Mz @ Mx @ My
    M_l = R.inverted() @ M_w @ R
    pb.rotation_euler = M_l.to_euler('XYZ')


def set_world_loc(pb, wx=0.0, wy=0.0, wz=0.0):
    """Apply an exact world-space translation (wx, wy, wz) cleanly in bone-local pose space."""
    R = pb.bone.matrix_local.to_3x3()
    pb.location = R.inverted() @ Vector((wx, wy, wz))


def bake_action_to_nla(arm_obj, clip_name, num_frames, pose_fn, loop=True):
    """
    Samples `pose_fn(pose_bones, phase_0_to_1)` across `num_frames`, inserts clean
    XYZ rotation + root location keyframes, and pushes the Action onto its own NLA track.
    """
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()

    action = bpy.data.actions.new(name=clip_name)
    arm_obj.animation_data.action = action
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')

    # Reset all pose bones before sampling
    def reset_bones():
        for pb in arm_obj.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)

    # Sample every 2 frames + exact start/end for silky smooth & compact glTF tracks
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

    # Push action to dedicated NLA track named exactly `clip_name`
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, 0, action)
    strip.action_frame_start = 0
    strip.action_frame_end = num_frames
    arm_obj.animation_data.action = None
    return action


def export_yokai_glb(filename, arm_obj, mesh_obj):
    bpy.ops.object.select_all(action='DESELECT')
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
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
    sz = os.path.getsize(out_path) / 1024.0
    print(f"[EXPORTED] {filename}: {sz:.1f} KB")
    return out_path


# ==============================================================================
# 4. YOKAI 1: ONI (鬼 · Crimson Horned Demon Warrior with Tiger Skin & Kanabo)
# ==============================================================================

def build_oni(mats):
    bones = [
        ("Root", None, (0, 0, 0), (0, 0, 0.25)),
        ("Pelvis", "Root", (0, 0, 1.08), (0, 0, 1.28)),
        ("Spine1", "Pelvis", (0, 0, 1.28), (0, -0.02, 1.62)),
        ("Spine2", "Spine1", (0, -0.02, 1.62), (0, -0.06, 2.02)),
        ("Neck", "Spine2", (0, -0.06, 2.02), (0, -0.10, 2.18)),
        ("Head", "Neck", (0, -0.10, 2.18), (0, -0.14, 2.58)),
        ("Jaw", "Head", (0, -0.16, 2.24), (0, -0.34, 2.18)),
        # Left arm (+X)
        ("ShoulderL", "Spine2", (0.28, -0.04, 1.94), (0.58, -0.02, 1.94)),
        ("UpperArmL", "ShoulderL", (0.58, -0.02, 1.94), (0.72, -0.04, 1.46)),
        ("ForearmL", "UpperArmL", (0.72, -0.04, 1.46), (0.74, -0.18, 1.04)),
        # Right arm (-X, holds massive spiked Kanabo!)
        ("ShoulderR", "Spine2", (-0.28, -0.04, 1.94), (-0.58, -0.02, 1.94)),
        ("UpperArmR", "ShoulderR", (-0.58, -0.02, 1.94), (-0.72, -0.06, 1.46)),
        ("ForearmR", "UpperArmR", (-0.72, -0.06, 1.46), (-0.66, -0.26, 1.10)),
        ("Weapon", "ForearmR", (-0.66, -0.26, 1.10), (-0.66, -0.95, 1.65)),
        # Legs
        ("ThighL", "Pelvis", (0.25, 0.0, 1.06), (0.31, -0.04, 0.56)),
        ("ShinL", "ThighL", (0.31, -0.04, 0.56), (0.32, 0.02, 0.10)),
        ("FootL", "ShinL", (0.32, 0.02, 0.10), (0.32, -0.24, 0.04)),
        ("ThighR", "Pelvis", (-0.25, 0.0, 1.06), (-0.31, -0.04, 0.56)),
        ("ShinR", "ThighR", (-0.31, -0.04, 0.56), (-0.32, 0.02, 0.10)),
        ("FootR", "ShinR", (-0.32, 0.02, 0.10), (-0.32, -0.24, 0.04)),
    ]
    arm = create_armature("Yokai_Oni", bones)
    mb = RiggedMeshBuilder("Yokai_Oni_Mesh")

    # Muscular sculpted torso (broad V-taper, deep chest pecs, pinched waist, heavy trapezius)
    def oni_torso_prof(u, th):
        # Front is -Y (sin(th) < 0 in our tube frame -> sculpt chest & abs!)
        pectoral = math.exp(-((u - 0.72) / 0.18) ** 2) * max(0.0, -math.sin(th)) * (0.18 + 0.10 * abs(math.cos(th)))
        lats = math.exp(-((u - 0.76) / 0.22) ** 2) * abs(math.cos(th)) * 0.14
        spine_groove = -0.07 * math.exp(-((th - math.pi * 0.5) / 0.35) ** 2)
        abs_bumps = math.exp(-((u - 0.38) / 0.22) ** 2) * max(0.0, -math.sin(th)) * (0.06 * abs(math.sin(u * 26.0)))
        return 1.0 + pectoral + lats + spine_groove + abs_bumps, 0.0, 0.0

    mb.add_sculpted_tube(
        centers=[(0, 0.02, 1.04), (0, 0.01, 1.24), (0, -0.01, 1.48), (0, -0.03, 1.72), (0, -0.05, 1.94), (0, -0.07, 2.08)],
        radii_x=[0.39, 0.37, 0.42, 0.51, 0.46, 0.26],
        radii_y=[0.27, 0.26, 0.29, 0.35, 0.31, 0.20],
        weights_list=[
            {"Pelvis": 1.0},
            {"Pelvis": 0.6, "Spine1": 0.4},
            {"Spine1": 0.85, "Spine2": 0.15},
            {"Spine1": 0.25, "Spine2": 0.75},
            {"Spine2": 0.9, "Neck": 0.1},
            {"Spine2": 0.35, "Neck": 0.65},
        ],
        mat=mats["oni_skin"], n_seg=16, profile_fn=oni_torso_prof, uv_u_scale=1.5, uv_v_scale=1.4,
    )
    # Sculpted rounded deltoid shoulder caps so shoulders look powerfully muscular, never blocky
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        mb.add_sculpted_ellipsoid(
            center=(sgn * 0.50, -0.03, 1.90), rx=0.24, ry=0.22, rz=0.21,
            weights={"Spine2": 0.45, f"Shoulder{side}": 0.35, f"UpperArm{side}": 0.20},
            mat=mats["oni_skin"], n_seg=12, n_rings=8,
        )

    # Tiger-skin loincloth skirt (flared pleated tiger pelt wrap) + braided Shimenawa rope belt
    def skirt_prof(u, th):
        pleat = 0.07 * math.sin(th * 6.0) * (1.0 - u)
        return 1.0 + pleat, 0.0, 0.0
    mb.add_sculpted_tube(
        centers=[(0, 0.01, 0.74), (0, 0.01, 0.94), (0, 0.01, 1.14), (0, 0.01, 1.25)],
        radii_x=[0.49, 0.45, 0.43, 0.40],
        radii_y=[0.35, 0.33, 0.31, 0.29],
        weights_list=[
            {"Pelvis": 0.5, "ThighL": 0.25, "ThighR": 0.25},
            {"Pelvis": 0.85, "ThighL": 0.075, "ThighR": 0.075},
            {"Pelvis": 0.9, "Spine1": 0.1},
            {"Pelvis": 0.5, "Spine1": 0.5},
        ],
        mat=mats["oni_tiger"], n_seg=16, profile_fn=skirt_prof, cap_start=False, cap_end=False,
        uv_u_scale=2.0, uv_v_scale=1.0,
    )

    # Diagonal tiger-skin sash across chest (matching reference portrait!)
    sash_pts = []
    sash_w = []
    for i in range(9):
        t = i / 8.0
        ang = -0.3 + t * math.pi * 1.15
        x = 0.44 - t * 0.80
        y = -0.34 * math.cos(t * math.pi - math.pi * 0.5) - 0.05
        z = 1.98 - t * 0.76
        sash_pts.append((x, y - 0.14 if 0.15 < t < 0.85 else y, z))
        sash_w.append({"Spine2": 1.0 - t, "Spine1": t * 0.7, "Pelvis": t * 0.3})
    mb.add_sculpted_tube(sash_pts, [0.13] * 9, [0.05] * 9, sash_w, mats["oni_tiger"], n_seg=8)

    # Heavy braided Shimenawa waist rope + hanging front knot cords
    rope_pts = []
    for s in range(17):
        th = (s / 16.0) * math.pi * 2.0
        rope_pts.append((math.cos(th) * 0.44, math.sin(th) * 0.33 + 0.01, 1.18 + 0.02 * math.sin(th * 2.0)))
    mb.add_sculpted_tube(rope_pts, [0.058] * 17, [0.058] * 17, [{"Pelvis": 0.8, "Spine1": 0.2}] * 17,
                         mats["rope"], n_seg=8, cap_start=False, cap_end=False, uv_v_scale=4.0)
    for sx in (-0.08, 0.08):
        mb.add_sculpted_tube(
            [(sx * 0.6, -0.34, 1.16), (sx * 1.1, -0.38, 0.96), (sx * 1.4, -0.36, 0.78)],
            [0.045, 0.04, 0.03], [0.045, 0.04, 0.03],
            [{"Pelvis": 1.0}] * 3, mats["rope"], n_seg=7,
        )

    # Iconic Samurai Layered Sode Pauldron on Left Shoulder (+X, matching portrait!)
    for p_i in range(5):
        pz = 2.04 - p_i * 0.095
        px = 0.60 + p_i * 0.038
        mb.add_armor_plate(
            center=(px, -0.02, pz), width=0.38 - p_i * 0.015, height=0.105, depth=0.05,
            curve=0.35, rot_euler=(0.0, -0.32, math.pi * 0.5),
            weights={"ShoulderL": max(0.2, 1.0 - p_i * 0.2), "UpperArmL": min(0.8, p_i * 0.2)},
            mat=mats["lacquer_black"],
        )

    # Thick bull neck & sculpted fierce demon head (high cheekbones, brow ridge, wide jaw)
    mb.add_sculpted_tube(
        [(0, -0.07, 1.98), (0, -0.10, 2.12), (0, -0.12, 2.24)],
        [0.24, 0.20, 0.19], [0.22, 0.19, 0.19],
        [{"Spine2": 0.4, "Neck": 0.6}, {"Neck": 0.8, "Head": 0.2}, {"Head": 1.0}],
        mats["oni_skin"], n_seg=12,
    )

    def oni_head_deform(x, y, z, u, th):
        # Pronounced brow ridge & cheekbones facing -Y
        if y < -0.05:
            if 0.03 < z < 0.14:
                y -= 0.055 * (1.0 - min(1.0, abs(x) / 0.22))
            if -0.05 < z < 0.05 and abs(x) > 0.08:
                x *= 1.14
                y -= 0.03
        # Broad skull cranium
        if z > 0.08:
            x *= 1.06
        return x, y, z

    mb.add_sculpted_ellipsoid(
        center=(0, -0.15, 2.38), rx=0.22, ry=0.24, rz=0.24,
        weights={"Head": 1.0}, mat=mats["oni_skin"], n_seg=16, n_rings=10, deform_fn=oni_head_deform,
    )
    # Articulated Lower Jaw + Pair of Prominent Ivory Demon Tusks
    mb.add_sculpted_ellipsoid(
        center=(0, -0.22, 2.21), rx=0.17, ry=0.17, rz=0.095,
        weights={"Jaw": 0.85, "Head": 0.15}, mat=mats["oni_skin"], n_seg=12, n_rings=6,
    )
    for sx in (-1.0, 1.0):
        # Lower upward-curving tusks
        mb.add_sculpted_tube(
            [(sx * 0.09, -0.35, 2.22), (sx * 0.105, -0.39, 2.29), (sx * 0.095, -0.40, 2.36)],
            [0.026, 0.017, 0.005], [0.026, 0.017, 0.005],
            [{"Jaw": 0.9, "Head": 0.1}] * 3, mats["bone_horn"], n_seg=7,
        )
        # Glowing fierce amber eyes set deep under furrowed ink-black brows
        mb.add_sculpted_ellipsoid(
            center=(sx * 0.09, -0.355, 2.385), rx=0.048, ry=0.030, rz=0.028,
            weights={"Head": 1.0}, mat=mats["eye_amber"], n_seg=8, n_rings=5,
            rot_euler=(0.0, 0.0, -sx * 0.28),
        )
        mb.add_hair_lock(
            [(sx * 0.02, -0.37, 2.40), (sx * 0.10, -0.37, 2.435), (sx * 0.18, -0.31, 2.45)],
            0.032, {"Head": 1.0}, {"Head": 1.0}, mats["dark_hair"],
        )
        # Massive sweeping grooved ivory horns!
        mb.add_sculpted_tube(
            [
                (sx * 0.12, -0.23, 2.54),
                (sx * 0.20, -0.28, 2.68),
                (sx * 0.25, -0.27, 2.84),
                (sx * 0.24, -0.21, 2.98),
                (sx * 0.20, -0.15, 3.07),
            ],
            [0.068, 0.054, 0.040, 0.024, 0.006],
            [0.068, 0.054, 0.040, 0.024, 0.006],
            [{"Head": 1.0}] * 5, mats["bone_horn"], n_seg=10, uv_v_scale=1.0,
        )

    # Wild sweeping sumi-e black demon mane (14 sculpted tapered hair locks + chin beard!)
    for i in range(14):
        ang = -0.7 + (i / 13.0) * 1.4
        sx = math.sin(ang)
        z_start = 2.52 - abs(sx) * 0.14
        x0 = sx * 0.20
        y0 = -0.10 + abs(sx) * 0.10 + (0.08 if i % 2 == 0 else 0.0)
        pts = [
            (x0, y0, z_start),
            (x0 * 1.35, y0 + 0.18, z_start + 0.08 - (i % 3) * 0.04),
            (x0 * 1.65, y0 + 0.36, z_start - 0.12 - (i % 2) * 0.08),
            (x0 * 1.85, y0 + 0.52, z_start - 0.34 - (i % 3) * 0.07),
        ]
        mb.add_hair_lock(pts, 0.072, {"Head": 0.9, "Neck": 0.1}, {"Head": 0.55, "Spine2": 0.45}, mats["dark_hair"])
    # Fierce demon beard locks on jaw
    for sx in (-0.10, -0.04, 0.04, 0.10):
        mb.add_hair_lock(
            [(sx, -0.31, 2.18), (sx * 1.15, -0.34, 2.06), (sx * 1.0, -0.30, 1.95)],
            0.036, {"Jaw": 1.0}, {"Jaw": 0.8, "Neck": 0.2}, mats["dark_hair"],
        )

    # Massive muscular arms + armored gauntlets (Kote) + clawed fists
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        u_b = f"UpperArm{side}"
        f_b = f"Forearm{side}"
        s_b = f"Shoulder{side}"
        if side == "L":
            arm_pts = [(0.52, -0.02, 1.94), (0.64, -0.03, 1.72), (0.71, -0.04, 1.48),
                       (0.73, -0.11, 1.24), (0.74, -0.18, 1.04), (0.72, -0.22, 0.92)]
        else:
            arm_pts = [(-0.52, -0.02, 1.94), (-0.64, -0.04, 1.72), (-0.72, -0.06, 1.48),
                       (-0.70, -0.16, 1.26), (-0.66, -0.26, 1.10), (-0.64, -0.32, 1.02)]
        mb.add_sculpted_tube(
            arm_pts,
            [0.21, 0.185, 0.155, 0.155, 0.125, 0.115],
            [0.20, 0.185, 0.150, 0.150, 0.120, 0.125],
            [
                {s_b: 0.5, u_b: 0.5},
                {u_b: 1.0},
                {u_b: 0.5, f_b: 0.5},
                {f_b: 1.0},
                {f_b: 1.0},
                {f_b: 1.0},
            ],
            mats["oni_skin"], n_seg=12,
        )
        # Iron forearm bracer ring
        mb.add_sculpted_tube(
            [arm_pts[3], arm_pts[4]], [0.165, 0.145], [0.165, 0.145],
            [{f_b: 1.0}] * 2, mats["lacquer_black"], n_seg=10,
        )

    # Massive Iron-Studded Kanabo War Club (attached cleanly to Weapon bone!)
    w_start = Vector((-0.66, -0.10, 0.94))
    w_dir = Vector((0.02, -0.78, 0.62)).normalized()
    w_side = Vector((1.0, 0.0, 0.0))
    w_up = w_dir.cross(w_side).normalized()
    k_pts = [w_start + w_dir * d for d in (-0.25, 0.0, 0.35, 0.80, 1.25, 1.65, 1.88)]
    mb.add_sculpted_tube(
        k_pts,
        [0.055, 0.052, 0.062, 0.095, 0.132, 0.155, 0.115],
        [0.055, 0.052, 0.062, 0.095, 0.132, 0.155, 0.115],
        [{"Weapon": 1.0}] * 7, mats["kanabo_iron"], n_seg=8,
    )
    # Rope-wrapped grip + gilded collar bands + 24 forged iron spikes!
    mb.add_sculpted_tube(
        [w_start + w_dir * -0.18, w_start + w_dir * 0.28], [0.062, 0.066], [0.062, 0.066],
        [{"Weapon": 1.0}] * 2, mats["rope"], n_seg=8,
    )
    for band_d, band_r in [(0.34, 0.072), (1.68, 0.162)]:
        mb.add_sculpted_tube(
            [w_start + w_dir * (band_d - 0.04), w_start + w_dir * (band_d + 0.04)],
            [band_r, band_r], [band_r, band_r], [{"Weapon": 1.0}] * 2, mats["gold"], n_seg=8,
        )
    for ring_i in range(6):
        dist_along = 0.62 + ring_i * 0.20
        r_body = 0.082 + ring_i * 0.014
        base_c = w_start + w_dir * dist_along
        for sp_i in range(4):
            ang = (sp_i / 4.0) * math.pi * 2.0 + (ring_i % 2) * (math.pi / 4.0)
            rad_dir = w_side * math.cos(ang) + w_up * math.sin(ang)
            mb.add_sculpted_tube(
                [base_c + rad_dir * (r_body * 0.85), base_c + rad_dir * (r_body + 0.075)],
                [0.032, 0.008], [0.032, 0.008], [{"Weapon": 1.0}] * 2, mats["gold"], n_seg=5,
            )

    # Thick muscular Oni legs + lacquer shin greaves + straw sandals
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        th_b = f"Thigh{side}"
        sh_b = f"Shin{side}"
        ft_b = f"Foot{side}"
        leg_pts = [
            (sgn * 0.25, 0.0, 1.04),
            (sgn * 0.29, -0.02, 0.80),
            (sgn * 0.31, -0.04, 0.56),
            (sgn * 0.32, 0.0, 0.32),
            (sgn * 0.32, 0.02, 0.10),
        ]
        mb.add_sculpted_tube(
            leg_pts,
            [0.21, 0.19, 0.155, 0.15, 0.11],
            [0.21, 0.19, 0.16, 0.15, 0.115],
            [{th_b: 0.7, "Pelvis": 0.3}, {th_b: 1.0}, {th_b: 0.5, sh_b: 0.5}, {sh_b: 1.0}, {sh_b: 0.6, ft_b: 0.4}],
            mats["oni_skin"], n_seg=11,
        )
        # Shin armor greave
        mb.add_sculpted_tube(
            [(sgn * 0.315, -0.01, 0.48), (sgn * 0.32, 0.01, 0.16)],
            [0.165, 0.132], [0.165, 0.132], [{sh_b: 1.0}] * 2, mats["lacquer_black"], n_seg=10,
        )
        # Grounded foot + sandal sole at Z = 0.0
        mb.add_sculpted_tube(
            [(sgn * 0.32, 0.11, 0.07), (sgn * 0.32, -0.05, 0.07), (sgn * 0.32, -0.25, 0.06)],
            [0.105, 0.125, 0.115], [0.068, 0.072, 0.058], [{ft_b: 1.0}] * 3, mats["oni_skin"], n_seg=9,
        )
        mb.add_sculpted_tube(
            [(sgn * 0.32, 0.13, 0.022), (sgn * 0.32, -0.27, 0.022)],
            [0.13, 0.135], [0.022, 0.022], [{ft_b: 1.0}] * 2, mats["rope"], n_seg=8,
        )

    mesh_obj = mb.build_object(arm)

    # --- 6 ANATOMICALLY GROUNDED, HEAVY SKELETAL ANIMATIONS FOR ONI & ONIJUTSU (WORLD-SPACE BIOMECHANICS) ---
    # World coordinates: front = -Y, back = +Y, up = +Z, left = +X, right = -X
    # +rx leans upright torso FORWARD (-Y); -rx raises hanging arm FORWARD & UP (-Y -> +Z)!
    # +ry moves hanging right arm OUTWARD to the right (-X); -rz twists front toward RIGHT (-X)!
    def oni_idle(pb, t):
        w = t * math.pi * 2.0
        b = math.sin(w)
        set_world_loc(pb["Pelvis"], 0.0, 0.0, -0.04 + b * 0.022)
        set_world_rot(pb["Spine1"], 5 + b * 2.0, 0, -4 + math.sin(w * 0.5) * 2.5)
        set_world_rot(pb["Spine2"], 5 + b * 2.5, 0, -4)
        set_world_rot(pb["Head"], -6 - b * 2.5, 0, math.sin(w - 0.5) * 9)
        set_world_rot(pb["Jaw"], max(0.0, math.sin(w * 2.0)) * 11, 0, 0)
        # Combat-ready Kanabo stance: right arm cleanly outside torso, club held forward-up
        set_world_rot(pb["UpperArmR"], -22 - b * 3, 18, -4)
        set_world_rot(pb["ForearmR"], -22 - b * 3, 0, 4)
        set_world_rot(pb["Weapon"], 10 + math.sin(w - 0.4) * 5, 0, 0)
        set_world_rot(pb["UpperArmL"], -18 + b * 3, -22, 4)
        set_world_rot(pb["ForearmL"], -26 + math.sin(w * 2.0) * 5, 0, -4)
        set_world_rot(pb["ThighL"], -10, -4, 5)
        set_world_rot(pb["ShinL"], 18, 0, 0)
        set_world_rot(pb["ThighR"], 8, 4, -5)
        set_world_rot(pb["ShinR"], 14, 0, 0)

    def oni_walk(pb, t):
        w = t * math.pi * 2.0
        s = math.sin(w)
        c = math.cos(w)
        set_world_loc(pb["Pelvis"], s * 0.04, 0.0, abs(c) * 0.06 - 0.06)
        set_world_rot(pb["Pelvis"], 5, s * 3, -s * 7)
        set_world_rot(pb["Spine1"], 7, -s * 2, s * 8)
        set_world_rot(pb["Spine2"], 6, -s * 2, s * 7)
        set_world_rot(pb["Head"], -8, 0, -s * 5)
        set_world_rot(pb["ThighL"], -s * 30, -3, 4)
        set_world_rot(pb["ShinL"], max(0.0, c) * 38 + 10, 0, 0)
        set_world_rot(pb["FootL"], s * 14, 0, 0)
        set_world_rot(pb["ThighR"], s * 30, 3, -4)
        set_world_rot(pb["ShinR"], max(0.0, -c) * 38 + 10, 0, 0)
        set_world_rot(pb["FootR"], -s * 14, 0, 0)
        set_world_rot(pb["UpperArmL"], s * 28 - 14, -22, 4)
        set_world_rot(pb["ForearmL"], -24 - max(0.0, -s) * 14, 0, -4)
        set_world_rot(pb["UpperArmR"], -s * 16 - 24, 20, -4)
        set_world_rot(pb["ForearmR"], -24, 0, 4)
        set_world_rot(pb["Weapon"], 12 + c * 6, 0, 0)

    def oni_run(pb, t):
        w = t * math.pi * 2.0
        s = math.sin(w)
        c = math.cos(w)
        set_world_loc(pb["Pelvis"], s * 0.06, -0.04, abs(c) * 0.11 - 0.10)
        set_world_rot(pb["Pelvis"], 14, s * 4, -s * 10)
        set_world_rot(pb["Spine1"], 14, 0, s * 11)
        set_world_rot(pb["Spine2"], 10, 0, s * 9)
        set_world_rot(pb["Head"], -18, 0, -s * 6)
        set_world_rot(pb["Jaw"], 16, 0, 0)
        set_world_rot(pb["ThighL"], -s * 44 - 8, -4, 5)
        set_world_rot(pb["ShinL"], max(0.0, c) * 52 + 16, 0, 0)
        set_world_rot(pb["ThighR"], s * 44 - 8, 4, -5)
        set_world_rot(pb["ShinR"], max(0.0, -c) * 52 + 16, 0, 0)
        set_world_rot(pb["UpperArmL"], s * 38 - 22, -24, 6)
        set_world_rot(pb["ForearmL"], -36, 0, -6)
        # Club raised cleanly forward-right ready to crush!
        set_world_rot(pb["UpperArmR"], -42 - s * 12, 24, -6)
        set_world_rot(pb["ForearmR"], -28, 0, 6)
        set_world_rot(pb["Weapon"], 4 + c * 8, 0, 0)

    def oni_attack(pb, t):
        """
        Heavy Overhead Kanabo Ground-Smash (100% anatomically grounded, clear silhouette!):
          0.00..0.40: Coiled anticipation — torso arches back & twists right, right arm lifts
                      Kanabo HIGH above right shoulder (clear of head/horns), left arm counter-balances.
          0.40..0.56: Explosive forward-downward whip — torso slams forward straight along -Y,
                      driving Kanabo straight down into the ground in front of Oni!
          0.56..0.72: Impact hold — heavy mass absorbed in deep knee bend & low planted club.
          0.72..1.00: Grounded heave recovery back to combat stance (matches t=0 seamlessly).
        """
        def lerp(a, b, k):
            return a + (b - a) * k

        # (pz, py, sp1x, sp1z, sp2x, sp2z, hx, jx,
        #  uaRx, uaRy, uaRz, faRx, wx, wy, wz, uaLx, uaLy, faLx,
        #  thLx, shLx, thRx, shRx)
        p_ready  = (-0.04,  0.00,   5,  -4,   5,  -4,  -6,  0,  -22, 18,  -4, -22,  10,  0,  0, -18, -22, -26, -10, 18,   8, 14)
        p_windup = (-0.08,  0.06,  -8, -16,  -8, -14,  12, 24, -124, 34, -10, -14,  58,  0,  0, -48, -28, -20, -20, 30,  14, 20)
        p_impact = (-0.20, -0.15,  20,   6,  18,   6, -24, 14,  -54, 14,  -6,  -8,  72,  0,  0,  32, -26, -18, -36, 48,  26, 36)
        p_hold   = (-0.22, -0.16,  22,   7,  20,   7, -26,  8,  -50, 12,  -5,  -6,  76,  0,  0,  36, -28, -16, -38, 50,  28, 38)

        if t < 0.40:
            k = math.sin((t / 0.40) * math.pi * 0.5)
            cur = [lerp(a, b, k) for a, b in zip(p_ready, p_windup)]
        elif t < 0.56:
            u = (t - 0.40) / 0.16
            k = u * u * (3.0 - 2.0 * u)
            k = k * 0.35 + (u ** 2.4) * 0.65
            cur = [lerp(a, b, k) for a, b in zip(p_windup, p_impact)]
        elif t < 0.72:
            u = (t - 0.56) / 0.16
            cur = [lerp(a, b, u) for a, b in zip(p_impact, p_hold)]
        else:
            u = (t - 0.72) / 0.28
            k = u * u * (3.0 - 2.0 * u)
            cur = [lerp(a, b, k) for a, b in zip(p_hold, p_ready)]

        (pz, py, sp1x, sp1z, sp2x, sp2z, hx, jx,
         uaRx, uaRy, uaRz, faRx, wx, wy, wz, uaLx, uaLy, faLx,
         thLx, shLx, thRx, shRx) = cur

        set_world_loc(pb["Pelvis"], 0.0, py, pz)
        set_world_rot(pb["Spine1"], sp1x, 0, sp1z)
        set_world_rot(pb["Spine2"], sp2x, 0, sp2z)
        set_world_rot(pb["Head"], hx, 0, -(sp1z + sp2z) * 0.75)
        set_world_rot(pb["Jaw"], jx, 0, 0)
        set_world_rot(pb["UpperArmR"], uaRx, uaRy, uaRz)
        set_world_rot(pb["ForearmR"], faRx, 0, 4)
        set_world_rot(pb["Weapon"], wx, wy, wz)
        set_world_rot(pb["UpperArmL"], uaLx, uaLy, 4)
        set_world_rot(pb["ForearmL"], faLx, 0, -4)
        set_world_rot(pb["ThighL"], thLx, -4, 5)
        set_world_rot(pb["ShinL"], shLx, 0, 0)
        set_world_rot(pb["ThighR"], thRx, 4, -5)
        set_world_rot(pb["ShinR"], shRx, 0, 0)

    def oni_attack2(pb, t):
        """
        Heavy Horizontal Kanabo Sweep Cleave (wide right-to-left crushing arc across the front!):
          0.00..0.38: Windup wide to the right (-X) with twisted torso & cocked horizontal club.
          0.38..0.58: Sweeping horizontal right-to-left smash across front (-Y -> +X)!
          0.58..0.72: Follow-through settle.
          0.72..1.00: Smooth return to combat stance.
        """
        def lerp(a, b, k):
            return a + (b - a) * k

        p_ready  = (-0.04,  0.00,  5,  -4,  5,  -4,  -6,  0, -22, 18,  -4, -22, 10,   0,   0, -18, -22, -26, -10, 18,  8, 14)
        p_wind   = (-0.08,  0.04,  6, -24,  6, -22,  -4, 22, -46, 58, -24, -18, 44,  10, -26, -38, -26, -24, -18, 26, 12, 20)
        p_sweep  = (-0.14, -0.10, 14,  22, 12,  20, -14, 14, -76, 12,  26, -16, 58, -10,  28,  38, -30, -20, -28, 38, 22, 30)
        p_follow = (-0.12, -0.08, 12,  25, 10,  22, -12,  6, -70, 10,  30, -18, 62, -12,  32,  42, -30, -18, -26, 36, 20, 28)

        if t < 0.38:
            k = math.sin((t / 0.38) * math.pi * 0.5)
            cur = [lerp(a, b, k) for a, b in zip(p_ready, p_wind)]
        elif t < 0.58:
            u = (t - 0.38) / 0.20
            k = u * u * (3.0 - 2.0 * u)
            k = k * 0.35 + (u ** 2.1) * 0.65
            cur = [lerp(a, b, k) for a, b in zip(p_wind, p_sweep)]
        elif t < 0.72:
            u = (t - 0.58) / 0.14
            cur = [lerp(a, b, u) for a, b in zip(p_sweep, p_follow)]
        else:
            u = (t - 0.72) / 0.28
            k = u * u * (3.0 - 2.0 * u)
            cur = [lerp(a, b, k) for a, b in zip(p_follow, p_ready)]

        (pz, py, sp1x, sp1z, sp2x, sp2z, hx, jx,
         uaRx, uaRy, uaRz, faRx, wx, wy, wz, uaLx, uaLy, faLx,
         thLx, shLx, thRx, shRx) = cur

        set_world_loc(pb["Pelvis"], 0.0, py, pz)
        set_world_rot(pb["Spine1"], sp1x, 0, sp1z)
        set_world_rot(pb["Spine2"], sp2x, 0, sp2z)
        set_world_rot(pb["Head"], hx, 0, -(sp1z + sp2z) * 0.75)
        set_world_rot(pb["Jaw"], jx, 0, 0)
        set_world_rot(pb["UpperArmR"], uaRx, uaRy, uaRz)
        set_world_rot(pb["ForearmR"], faRx, 0, 6)
        set_world_rot(pb["Weapon"], wx, wy, wz)
        set_world_rot(pb["UpperArmL"], uaLx, uaLy, 4)
        set_world_rot(pb["ForearmL"], faLx, 0, -4)
        set_world_rot(pb["ThighL"], thLx, -4, 5)
        set_world_rot(pb["ShinL"], shLx, 0, 0)
        set_world_rot(pb["ThighR"], thRx, 4, -5)
        set_world_rot(pb["ShinR"], shRx, 0, 0)

    def oni_death(pb, t):
        e = min(1.0, t * 1.15)
        e2 = e * e * (3.0 - 2.0 * e)
        set_world_loc(pb["Pelvis"], 0.0, 0.42 * e2, -0.84 * e2)
        set_world_rot(pb["Pelvis"], -82 * e2, 10 * e2, 12 * e2)
        set_world_rot(pb["Spine1"], -14 * e2, 0, 0)
        set_world_rot(pb["Head"], -24 * e2, 14 * e2, 12 * e2)
        set_world_rot(pb["Jaw"], 24 * e2, 0, 0)
        set_world_rot(pb["UpperArmL"], -20 * e2, -48 * e2, 34 * e2)
        set_world_rot(pb["UpperArmR"], -14 * e2, 54 * e2, -32 * e2)
        set_world_rot(pb["Weapon"], 36 * e2, 18 * e2, 0)
        set_world_rot(pb["ThighL"], 20 * e2, 0, 12 * e2)
        set_world_rot(pb["ShinL"], 34 * e2, 0, 0)
        set_world_rot(pb["ThighR"], 10 * e2, 0, -10 * e2)

    bake_action_to_nla(arm, "Idle", 56, oni_idle, loop=True)
    bake_action_to_nla(arm, "Walk", 32, oni_walk, loop=True)
    bake_action_to_nla(arm, "Run", 22, oni_run, loop=True)
    bake_action_to_nla(arm, "Attack", 36, oni_attack, loop=True)
    bake_action_to_nla(arm, "Attack2", 36, oni_attack2, loop=True)
    bake_action_to_nla(arm, "Death", 38, oni_death, loop=False)
    return arm, mesh_obj


# ==============================================================================
# 5. YOKAI 2: DAI-TENGU (大天狗 · Winged Mountain Spirit with Raven Wings & Fan)
# ==============================================================================

def build_tengu(mats):
    bones = [
        ("Root", None, (0, 0, 0), (0, 0, 0.25)),
        ("Pelvis", "Root", (0, 0, 1.15), (0, 0, 1.35)),
        ("Spine1", "Pelvis", (0, 0, 1.35), (0, 0, 1.66)),
        ("Spine2", "Spine1", (0, 0, 1.66), (0, -0.02, 1.98)),
        ("Neck", "Spine2", (0, -0.02, 1.98), (0, -0.03, 2.10)),
        ("Head", "Neck", (0, -0.03, 2.10), (0, -0.06, 2.42)),
        # 3-joint articulated raven wings!
        ("WingL1", "Spine2", (0.18, 0.14, 1.88), (0.68, 0.28, 2.14)),
        ("WingL2", "WingL1", (0.68, 0.28, 2.14), (1.28, 0.24, 2.34)),
        ("WingL3", "WingL2", (1.28, 0.24, 2.34), (1.76, 0.18, 2.18)),
        ("WingR1", "Spine2", (-0.18, 0.14, 1.88), (-0.68, 0.28, 2.14)),
        ("WingR2", "WingR1", (-0.68, 0.28, 2.14), (-1.28, 0.24, 2.34)),
        ("WingR3", "WingR2", (-1.28, 0.24, 2.34), (-1.76, 0.18, 2.18)),
        # Arms + Feathered Wind Fan (Ha-Uchiwa)
        ("UpperArmL", "Spine2", (0.36, -0.02, 1.88), (0.50, -0.08, 1.48)),
        ("ForearmL", "UpperArmL", (0.50, -0.08, 1.48), (0.46, -0.26, 1.20)),
        ("UpperArmR", "Spine2", (-0.36, -0.02, 1.88), (-0.50, -0.08, 1.48)),
        ("ForearmR", "UpperArmR", (-0.50, -0.08, 1.48), (-0.42, -0.34, 1.32)),
        ("Fan", "ForearmR", (-0.42, -0.34, 1.32), (-0.34, -0.78, 1.62)),
        # Legs with tall Tengu-Geta
        ("ThighL", "Pelvis", (0.16, 0.0, 1.12), (0.19, -0.06, 0.68)),
        ("ShinL", "ThighL", (0.19, -0.06, 0.68), (0.19, 0.04, 0.24)),
        ("ThighR", "Pelvis", (-0.16, 0.0, 1.12), (-0.19, -0.06, 0.68)),
        ("ShinR", "ThighR", (-0.19, -0.06, 0.68), (-0.19, 0.04, 0.24)),
    ]
    arm = create_armature("Yokai_Tengu", bones)
    mb = RiggedMeshBuilder("Yokai_Tengu_Mesh")

    # Yamabushi billowing hakama trousers & white linen kimono
    def robe_prof(u, th):
        return 1.0 + 0.07 * math.sin(th * 7.0) * (1.0 - u * 0.6), 0.0, 0.0
    mb.add_sculpted_tube(
        [(0, 0.02, 0.62), (0, 0.01, 0.92), (0, 0.0, 1.24), (0, -0.01, 1.56), (0, -0.02, 1.94)],
        [0.42, 0.36, 0.29, 0.34, 0.35],
        [0.32, 0.28, 0.23, 0.25, 0.24],
        [
            {"Pelvis": 0.4, "ThighL": 0.3, "ThighR": 0.3},
            {"Pelvis": 0.7, "ThighL": 0.15, "ThighR": 0.15},
            {"Pelvis": 0.7, "Spine1": 0.3},
            {"Spine1": 0.6, "Spine2": 0.4},
            {"Spine2": 1.0},
        ],
        mats["tengu_linen"], n_seg=16, profile_fn=robe_prof, cap_start=False,
    )

    # Vermilion Lacquered Yamabushi Cuirass (Do) + Kusazuri Skirt Plates + Golden Sash
    mb.add_sculpted_tube(
        [(0, 0.0, 1.32), (0, -0.01, 1.60), (0, -0.02, 1.88), (0, -0.02, 1.96)],
        [0.32, 0.36, 0.38, 0.26], [0.24, 0.27, 0.27, 0.20],
        [{"Spine1": 0.7, "Pelvis": 0.3}, {"Spine1": 0.5, "Spine2": 0.5}, {"Spine2": 1.0}, {"Spine2": 0.8, "Neck": 0.2}],
        mats["lacquer_red"], n_seg=14,
    )
    # 4 Hanging Lacquered Kusazuri Tassets
    for ang_deg, w_b in [(0, {"Pelvis": 1.0}), (90, {"Pelvis": 0.6, "ThighL": 0.4}),
                         (180, {"Pelvis": 1.0}), (270, {"Pelvis": 0.6, "ThighR": 0.4})]:
        ang = math.radians(ang_deg)
        cx = math.sin(ang) * 0.32
        cy = -math.cos(ang) * 0.25
        for tier in range(3):
            mb.add_armor_plate(
                center=(cx * (1.0 + tier * 0.08), cy * (1.0 + tier * 0.08), 1.24 - tier * 0.115),
                width=0.34, height=0.11, depth=0.04, curve=0.25,
                rot_euler=(0.14, 0.0, ang), weights=w_b, mat=mats["lacquer_red"],
            )
    # Golden knotted waist cord & shoulder sashes
    rope_pts = [(math.cos(s / 16.0 * math.pi * 2) * 0.35, math.sin(s / 16.0 * math.pi * 2) * 0.27, 1.32) for s in range(17)]
    mb.add_sculpted_tube(rope_pts, [0.04] * 17, [0.04] * 17, [{"Pelvis": 0.6, "Spine1": 0.4}] * 17,
                         mats["gold"], n_seg=7, cap_start=False, cap_end=False)

    # Layered Vermilion Sode Pauldrons on both shoulders (clear outside white kimono sleeves!)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        ub = f"UpperArm{side}"
        for p_i in range(4):
            mb.add_armor_plate(
                center=(sgn * (0.48 + p_i * 0.038), -0.02, 1.94 - p_i * 0.084),
                width=0.34, height=0.095, depth=0.045, curve=0.34,
                rot_euler=(0.0, -sgn * 0.34, sgn * math.pi * 0.5),
                weights={"Spine2": max(0.25, 1.0 - p_i * 0.25), ub: min(0.75, p_i * 0.25)},
                mat=mats["lacquer_red"],
            )

    # Iconic Carved Crimson Tengu Mask Head + Long Nose + White Brows/Mustache + Black Tokin Cap!
    mb.add_sculpted_tube(
        [(0, -0.02, 1.96), (0, -0.03, 2.12)], [0.12, 0.11], [0.12, 0.11],
        [{"Neck": 1.0}] * 2, mats["tengu_mask"], n_seg=10,
    )
    mb.add_sculpted_ellipsoid(
        center=(0, -0.06, 2.26), rx=0.175, ry=0.195, rz=0.20,
        weights={"Head": 1.0}, mat=mats["tengu_mask"], n_seg=16, n_rings=10,
    )
    # Iconic long sculpted Tengu nose pointing boldly forward (-Y)
    mb.add_sculpted_tube(
        [(0, -0.22, 2.24), (0, -0.34, 2.23), (0, -0.46, 2.21), (0, -0.52, 2.20)],
        [0.052, 0.040, 0.036, 0.024], [0.056, 0.042, 0.038, 0.026],
        [{"Head": 1.0}] * 4, mats["tengu_mask"], n_seg=10,
    )
    # Glowing eyes + Fierce sweeping white eyebrows & mustache
    for sx in (-1.0, 1.0):
        mb.add_sculpted_ellipsoid(
            center=(sx * 0.072, -0.225, 2.295), rx=0.034, ry=0.022, rz=0.022,
            weights={"Head": 1.0}, mat=mats["eye_amber"], n_seg=8, n_rings=5,
        )
        # Furrowed white brow
        mb.add_hair_lock(
            [(sx * 0.02, -0.24, 2.31), (sx * 0.09, -0.25, 2.35), (sx * 0.16, -0.20, 2.37)],
            0.028, {"Head": 1.0}, {"Head": 1.0}, mats["white_hair"],
        )
        # Sweeping white mustache
        mb.add_hair_lock(
            [(sx * 0.02, -0.24, 2.18), (sx * 0.10, -0.25, 2.16), (sx * 0.17, -0.20, 2.13)],
            0.024, {"Head": 1.0}, {"Head": 1.0}, mats["white_hair"],
        )
    # Black octagonal Tokin pillbox cap perched on forehead + streaming raven hair locks
    mb.add_sculpted_tube(
        [(0, -0.14, 2.41), (0, -0.15, 2.52), (0, -0.15, 2.55)],
        [0.085, 0.092, 0.075], [0.085, 0.092, 0.075], [{"Head": 1.0}] * 3, mats["lacquer_black"], n_seg=8,
    )
    for i in range(10):
        ang = -0.75 + (i / 9.0) * 1.5
        sx = math.sin(ang)
        mb.add_hair_lock(
            [(sx * 0.16, -0.02 + abs(sx) * 0.06, 2.34),
             (sx * 0.24, 0.16, 2.36 - (i % 3) * 0.04),
             (sx * 0.30, 0.34, 2.24 - (i % 2) * 0.08)],
            0.048, {"Head": 1.0}, {"Head": 0.7, "Spine2": 0.3}, mats["dark_hair"],
        )

    # Billowing white linen arms + lacquered cuffs
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        ub = f"UpperArm{side}"
        fb = f"Forearm{side}"
        pts = [
            (sgn * 0.36, -0.02, 1.86),
            (sgn * 0.46, -0.06, 1.66),
            (sgn * 0.50, -0.08, 1.48),
            (sgn * (0.48 if side == "L" else 0.45), -0.20, 1.36),
            (sgn * (0.46 if side == "L" else 0.42), -0.30 if side == "L" else -0.34, 1.22 if side == "L" else 1.32),
        ]
        mb.add_sculpted_tube(
            pts, [0.125, 0.14, 0.15, 0.11, 0.078], [0.125, 0.15, 0.16, 0.11, 0.078],
            [{ub: 0.7, "Spine2": 0.3}, {ub: 1.0}, {ub: 0.5, fb: 0.5}, {fb: 1.0}, {fb: 1.0}],
            mats["tengu_linen"], n_seg=10,
        )
        # Black/gold wrist guard & hand
        mb.add_sculpted_tube(
            [pts[3], pts[4]], [0.095, 0.082], [0.095, 0.082], [{fb: 1.0}] * 2, mats["lacquer_black"], n_seg=9,
        )
        mb.add_sculpted_ellipsoid(pts[4], 0.065, 0.075, 0.06, {fb: 1.0}, mats["tengu_mask"], n_seg=8, n_rings=6)

    # Iconic Ha-Uchiwa Feathered Wind Fan in Right Hand (9 layered sculpted feathers facing forward!)
    fan_base = Vector((-0.42, -0.34, 1.32))
    fan_fwd = Vector((-0.38, -0.62, 0.68)).normalized()
    fan_side = Vector((0.84, -0.45, 0.24)).normalized()
    mb.add_sculpted_tube(
        [fan_base - fan_fwd * 0.20, fan_base + fan_fwd * 0.28],
        [0.030, 0.040], [0.030, 0.040], [{"Fan": 1.0}] * 2, mats["gold"], n_seg=7,
    )
    fan_hub = fan_base + fan_fwd * 0.24
    for f_i in range(9):
        u_f = (f_i / 8.0) * 2.0 - 1.0
        ang = u_f * 0.96
        fdir = (fan_fwd * math.cos(ang) + fan_side * math.sin(ang)).normalized()
        w_ax = (fan_side * math.cos(ang) - fan_fwd * math.sin(ang)).normalized()
        flen = 0.56 - abs(u_f) * 0.14
        mb.add_curved_feather(fan_hub, fdir, w_ax, flen, 0.105, 0.035,
                              {"Fan": 1.0}, {"Fan": 1.0}, mats["fan_feather"])

    # MAGNIFICENT 3-JOINT ARTICULATED RAVEN WINGS (25 overlapping sculpted feathers per wing = 50 feathers!)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        w1, w2, w3 = f"Wing{side}1", f"Wing{side}2", f"Wing{side}3"
        # Muscular feathered wing leading-edge arm
        arm_pts = [
            (sgn * 0.18, 0.14, 1.88),
            (sgn * 0.68, 0.28, 2.14),
            (sgn * 1.28, 0.24, 2.34),
            (sgn * 1.72, 0.18, 2.20),
        ]
        mb.add_sculpted_tube(
            arm_pts, [0.13, 0.115, 0.088, 0.042], [0.10, 0.085, 0.065, 0.030],
            [{w1: 0.85, "Spine2": 0.15}, {w1: 0.45, w2: 0.55}, {w2: 0.45, w3: 0.55}, {w3: 1.0}],
            mats["tengu_feather"], n_seg=9,
        )
        # Primary & secondary flight feathers (15 wide overlapping blades forming a solid majestic raven wing!)
        for f_i in range(15):
            t = f_i / 14.0
            if t < 0.35:
                u_s = t / 0.35
                root = Vector(arm_pts[0]).lerp(Vector(arm_pts[1]), u_s)
                wb, wt = {w1: 1.0}, {w1: 0.7, w2: 0.3}
            elif t < 0.72:
                u_s = (t - 0.35) / 0.37
                root = Vector(arm_pts[1]).lerp(Vector(arm_pts[2]), u_s)
                wb, wt = {w2: 1.0}, {w2: 0.65, w3: 0.35}
            else:
                u_s = (t - 0.72) / 0.28
                root = Vector(arm_pts[2]).lerp(Vector(arm_pts[3]), u_s)
                wb, wt = {w3: 1.0}, {w3: 1.0}

            spread_x = sgn * (0.14 + 0.86 * t)
            spread_y = 0.26 - 0.12 * t
            spread_z = -0.92 + 1.02 * (t ** 1.15)
            fdir = Vector((spread_x, spread_y, spread_z)).normalized()
            # Symmetric wing plane: feather width lies in the wing span plane (facing camera front/back!)
            wing_normal = Vector((-sgn * 0.16, 0.96, 0.22)).normalized()
            w_ax = fdir.cross(wing_normal).normalized()
            flen = 0.86 + 0.52 * math.sin(t * math.pi * 0.85)
            fwidth = 0.185 - 0.045 * t
            mb.add_curved_feather(root, fdir, w_ax, flen, fwidth, 0.085, wb, wt, mats["tengu_feather"])

        # Upper covert feathers (10 broad layered shoulder feathers for lush raven silhouette!)
        for c_i in range(10):
            t = c_i / 9.0
            root = Vector(arm_pts[0]).lerp(Vector(arm_pts[2]), t * 0.94) + Vector((0, 0.03, 0.04))
            wb = {w1: max(0.0, 1.0 - t * 1.4), w2: min(1.0, t * 1.4)}
            fdir = Vector((sgn * (0.24 + 0.70 * t), 0.34, -0.66 + 0.62 * t)).normalized()
            wing_normal = Vector((-sgn * 0.16, 0.96, 0.22)).normalized()
            w_ax = fdir.cross(wing_normal).normalized()
            mb.add_curved_feather(root, fdir, w_ax, 0.52 + 0.18 * t, 0.165, 0.06, wb, wb, mats["tengu_feather"])

    # Legs + Shin wraps + iconic Tall Single-Tooth Red Tengu-Geta sandals!
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        tb, sb = f"Thigh{side}", f"Shin{side}"
        mb.add_sculpted_tube(
            [(sgn * 0.16, 0.0, 1.12), (sgn * 0.19, -0.06, 0.68), (sgn * 0.19, 0.02, 0.28)],
            [0.145, 0.105, 0.075], [0.145, 0.105, 0.075],
            [{tb: 1.0}, {tb: 0.5, sb: 0.5}, {sb: 1.0}], mats["lacquer_black"], n_seg=9,
        )
        # Tall Tengu-Geta wooden platform + single tall tooth grounded cleanly at Z=0
        mb.add_armor_plate((sgn * 0.19, -0.04, 0.21), 0.14, 0.045, 0.30, 0.0, (0, 0, 0), {sb: 1.0}, mats["lacquer_red"])
        mb.add_armor_plate((sgn * 0.19, -0.02, 0.095), 0.13, 0.19, 0.055, 0.0, (0, 0, 0), {sb: 1.0}, mats["lacquer_red"])

    mesh_obj = mb.build_object(arm)

    # --- 5 EXPRESSIVE SKELETAL ANIMATIONS FOR DAI-TENGU ---
    def tengu_idle(pb, t):
        w = t * math.pi * 2.0
        hover = math.sin(w)
        pb["Pelvis"].location = (0, 0, 0.26 + hover * 0.12)
        pb["Spine1"].rotation_euler = (0.06 + hover * 0.04, 0, 0)
        pb["Spine2"].rotation_euler = (0.04, 0, math.sin(w * 0.5) * 0.05)
        pb["Head"].rotation_euler = (-0.06 - hover * 0.05, 0, math.sin(w - 0.5) * 0.22)
        # Realistic 3-joint bird wing wave (outer joints lag behind inner shoulder!)
        w1 = math.sin(w) * 0.38
        w2 = math.sin(w - 0.75) * 0.44
        w3 = math.sin(w - 1.45) * 0.42
        pb["WingL1"].rotation_euler = (0.12, -w1, -0.18 + w1 * 0.35)
        pb["WingL2"].rotation_euler = (0.0, -w2, 0.12 + w2 * 0.25)
        pb["WingL3"].rotation_euler = (0.0, -w3, 0.10)
        pb["WingR1"].rotation_euler = (0.12, w1, 0.18 - w1 * 0.35)
        pb["WingR2"].rotation_euler = (0.0, w2, -0.12 - w2 * 0.25)
        pb["WingR3"].rotation_euler = (0.0, w3, -0.10)
        # Fan gracefully swaying + legs tucked elegantly in midair
        pb["UpperArmR"].rotation_euler = (0.32 + math.sin(w) * 0.10, -0.15, -0.12)
        pb["ForearmR"].rotation_euler = (-0.52, 0, 0.18)
        pb["Fan"].rotation_euler = (math.sin(w * 2.0) * 0.22, math.cos(w) * 0.24, 0)
        pb["UpperArmL"].rotation_euler = (0.12, 0.18, 0.15)
        pb["ForearmL"].rotation_euler = (-0.45, 0, -0.15)
        pb["ThighL"].rotation_euler = (-0.24 + hover * 0.08, 0, 0.08)
        pb["ShinL"].rotation_euler = (0.48 - hover * 0.08, 0, 0)
        pb["ThighR"].rotation_euler = (-0.12 - hover * 0.06, 0, -0.08)
        pb["ShinR"].rotation_euler = (0.28 + hover * 0.06, 0, 0)

    def tengu_walk(pb, t):
        w = t * math.pi * 2.0
        flap = math.sin(w)
        pb["Pelvis"].location = (0, 0, 0.36 + flap * 0.14)
        pb["Pelvis"].rotation_euler = (0.24, 0, math.sin(w) * 0.06)
        pb["Head"].rotation_euler = (-0.22, 0, 0)
        w1 = math.sin(w) * 0.56
        w2 = math.sin(w - 0.7) * 0.58
        w3 = math.sin(w - 1.4) * 0.52
        pb["WingL1"].rotation_euler = (0.22, -w1, -0.25 + w1 * 0.4)
        pb["WingL2"].rotation_euler = (0, -w2, 0.16)
        pb["WingL3"].rotation_euler = (0, -w3, 0.15)
        pb["WingR1"].rotation_euler = (0.22, w1, 0.25 - w1 * 0.4)
        pb["WingR2"].rotation_euler = (0, w2, -0.16)
        pb["WingR3"].rotation_euler = (0, w3, -0.15)
        pb["UpperArmR"].rotation_euler = (0.35, -0.22, -0.18)
        pb["ForearmR"].rotation_euler = (-0.45, 0, 0.22)
        pb["Fan"].rotation_euler = (0.15 + flap * 0.2, 0, 0)
        pb["ThighL"].rotation_euler = (-0.42, 0, 0.08)
        pb["ShinL"].rotation_euler = (0.72, 0, 0)
        pb["ThighR"].rotation_euler = (-0.28, 0, -0.08)
        pb["ShinR"].rotation_euler = (0.55, 0, 0)

    def tengu_run(pb, t):
        w = t * math.pi * 2.0
        flap = math.sin(w)
        pb["Pelvis"].location = (0, 0, 0.48 + flap * 0.18)
        pb["Pelvis"].rotation_euler = (0.48, 0, 0)
        pb["Spine2"].rotation_euler = (0.14, 0, 0)
        pb["Head"].rotation_euler = (-0.46, 0, 0)
        w1 = math.sin(w) * 0.75
        w2 = math.sin(w - 0.65) * 0.72
        w3 = math.sin(w - 1.3) * 0.65
        pb["WingL1"].rotation_euler = (0.32, -w1, -0.35 + w1 * 0.45)
        pb["WingL2"].rotation_euler = (0, -w2, 0.20)
        pb["WingL3"].rotation_euler = (0, -w3, 0.18)
        pb["WingR1"].rotation_euler = (0.32, w1, 0.35 - w1 * 0.45)
        pb["WingR2"].rotation_euler = (0, w2, -0.20)
        pb["WingR3"].rotation_euler = (0, w3, -0.18)
        pb["UpperArmR"].rotation_euler = (0.65, -0.35, -0.25)
        pb["Fan"].rotation_euler = (-0.30, 0.20, 0)
        pb["ThighL"].rotation_euler = (-0.55, 0, 0.08)
        pb["ShinL"].rotation_euler = (0.95, 0, 0)
        pb["ThighR"].rotation_euler = (-0.45, 0, -0.08)
        pb["ShinR"].rotation_euler = (0.85, 0, 0)

    def tengu_attack(pb, t):
        # Rise with full dramatic wing spread -> unleashing tempest fan slash!
        if t < 0.42:
            k = math.sin((t / 0.42) * math.pi * 0.5)
            pb["Pelvis"].location = (0, 0.08 * k, 0.26 + 0.36 * k)
            pb["Spine1"].rotation_euler = (-0.22 * k, 0, -0.35 * k)
            pb["Spine2"].rotation_euler = (-0.18 * k, 0, -0.35 * k)
            pb["WingL1"].rotation_euler = (-0.15 * k, 0.68 * k, -0.45 * k)
            pb["WingL2"].rotation_euler = (0, 0.42 * k, 0)
            pb["WingR1"].rotation_euler = (-0.15 * k, -0.68 * k, 0.45 * k)
            pb["WingR2"].rotation_euler = (0, -0.42 * k, 0)
            pb["UpperArmR"].rotation_euler = (1.65 * k, -0.45 * k, -0.35 * k)
            pb["ForearmR"].rotation_euler = (-0.45 * k, 0, 0)
            pb["Fan"].rotation_euler = (-0.55 * k, -0.30 * k, 0)
        elif t < 0.68:
            k = (t - 0.42) / 0.26
            e = k * k * (3.0 - 2.0 * k)
            pb["Pelvis"].location = (0, 0.08 - 0.24 * e, 0.62 - 0.28 * e)
            pb["Spine1"].rotation_euler = (-0.22 + 0.52 * e, 0, -0.35 + 0.90 * e)
            pb["Spine2"].rotation_euler = (-0.18 + 0.48 * e, 0, -0.35 + 0.85 * e)
            pb["WingL1"].rotation_euler = (-0.15 + 0.48 * e, 0.68 - 1.38 * e, -0.45 + 0.88 * e)
            pb["WingL2"].rotation_euler = (0, 0.42 - 0.92 * e, 0.25 * e)
            pb["WingR1"].rotation_euler = (-0.15 + 0.48 * e, -0.68 + 1.38 * e, 0.45 - 0.88 * e)
            pb["WingR2"].rotation_euler = (0, -0.42 + 0.92 * e, -0.25 * e)
            pb["UpperArmR"].rotation_euler = (1.65 - 2.55 * e, -0.45 + 0.95 * e, -0.35 + 0.85 * e)
            pb["ForearmR"].rotation_euler = (-0.45 + 0.30 * e, 0, 0.25 * e)
            pb["Fan"].rotation_euler = (-0.55 + 1.45 * e, -0.30 + 0.65 * e, 0)
        else:
            k = (t - 0.68) / 0.32
            e = 1.0 - (1.0 - k) ** 2
            pb["Pelvis"].location = (0, -0.16 * (1.0 - e), 0.34 * (1.0 - e) + 0.26 * e)
            pb["Spine1"].rotation_euler = (0.30 * (1.0 - e), 0, 0.55 * (1.0 - e))
            pb["Spine2"].rotation_euler = (0.30 * (1.0 - e), 0, 0.50 * (1.0 - e))
            pb["WingL1"].rotation_euler = (0.33 * (1.0 - e), -0.70 * (1.0 - e), 0.43 * (1.0 - e))
            pb["WingR1"].rotation_euler = (0.33 * (1.0 - e), 0.70 * (1.0 - e), -0.43 * (1.0 - e))
            pb["UpperArmR"].rotation_euler = (-0.90 * (1.0 - e) + 0.32 * e, 0.50 * (1.0 - e), 0.50 * (1.0 - e))
            pb["Fan"].rotation_euler = (0.90 * (1.0 - e), 0.35 * (1.0 - e), 0)

    def tengu_death(pb, t):
        e = min(1.0, t * 1.15)
        e2 = e * e * (3.0 - 2.0 * e)
        pb["Pelvis"].location = (0, 0.35 * e2, 0.26 * (1.0 - e2) - 0.92 * e2)
        pb["Pelvis"].rotation_euler = (1.42 * e2, 0.28 * e2, 0.45 * e2)
        pb["WingL1"].rotation_euler = (0.65 * e2, -0.95 * e2, 0.65 * e2)
        pb["WingL2"].rotation_euler = (0, -0.65 * e2, 0.55 * e2)
        pb["WingR1"].rotation_euler = (0.55 * e2, 0.85 * e2, -0.55 * e2)
        pb["WingR2"].rotation_euler = (0, 0.75 * e2, -0.50 * e2)
        pb["UpperArmR"].rotation_euler = (-0.45 * e2, -0.65 * e2, 0)
        pb["Head"].rotation_euler = (0.45 * e2, 0.35 * e2, 0)

    bake_action_to_nla(arm, "Idle", 52, tengu_idle, loop=True)
    bake_action_to_nla(arm, "Walk", 32, tengu_walk, loop=True)
    bake_action_to_nla(arm, "Run", 22, tengu_run, loop=True)
    bake_action_to_nla(arm, "Attack", 34, tengu_attack, loop=True)
    bake_action_to_nla(arm, "Death", 38, tengu_death, loop=False)
    return arm, mesh_obj


# ==============================================================================
# 6. YOKAI 3: KYUBI-NO-KITSUNE (九尾の狐 · Sacred Nine-Tailed Spirit Fox!)
# ==============================================================================

def build_kitsune(mats):
    # Elegant fox skeleton + 9 TWO-JOINT tails (total 37 bones - silky smooth & WebGL safe!)
    bones = [
        ("Root", None, (0, 0, 0), (0, 0, 0.2)),
        ("Pelvis", "Root", (0, 0.34, 0.86), (0, 0.14, 0.88)),
        ("Spine1", "Pelvis", (0, 0.14, 0.88), (0, -0.18, 0.92)),
        ("Spine2", "Spine1", (0, -0.18, 0.92), (0, -0.50, 0.98)),
        ("Neck", "Spine2", (0, -0.50, 0.98), (0, -0.66, 1.24)),
        ("Head", "Neck", (0, -0.66, 1.24), (0, -1.02, 1.22)),
        ("EarL", "Head", (0.11, -0.68, 1.38), (0.18, -0.70, 1.66)),
        ("EarR", "Head", (-0.11, -0.68, 1.38), (-0.18, -0.70, 1.66)),
        # 4 graceful articulated fox legs (Front Left/Right, Back Left/Right)
        ("FL_Upper", "Spine2", (0.16, -0.44, 0.86), (0.18, -0.40, 0.46)),
        ("FL_Lower", "FL_Upper", (0.18, -0.40, 0.46), (0.18, -0.48, 0.06)),
        ("FR_Upper", "Spine2", (-0.16, -0.44, 0.86), (-0.18, -0.40, 0.46)),
        ("FR_Lower", "FR_Upper", (-0.18, -0.40, 0.46), (-0.18, -0.48, 0.06)),
        ("BL_Upper", "Pelvis", (0.18, 0.36, 0.86), (0.20, 0.48, 0.46)),
        ("BL_Lower", "BL_Upper", (0.20, 0.48, 0.46), (0.19, 0.38, 0.06)),
        ("BR_Upper", "Pelvis", (-0.18, 0.36, 0.86), (-0.20, 0.48, 0.46)),
        ("BR_Lower", "BR_Upper", (-0.20, 0.48, 0.46), (-0.19, 0.38, 0.06)),
        # Hanging Shrine Scarf Ribbon ends
        ("ScarfL", "Spine2", (0.14, -0.60, 0.96), (0.24, -0.72, 0.62)),
        ("ScarfR", "Spine2", (-0.14, -0.60, 0.96), (-0.24, -0.72, 0.62)),
    ]

    # 9 Fanning Celestial Tails (each with Base + Tip bone!)
    tail_specs = []
    for i in range(9):
        u_t = (i - 4.0) / 4.0  # -1..1
        yaw = u_t * 1.18
        elev = 0.62 - abs(u_t) * 0.24 + (0.16 if i % 2 == 0 else -0.05)
        b_dir = Vector((math.sin(yaw) * math.cos(elev), math.cos(yaw) * math.cos(elev), math.sin(elev))).normalized()
        t_dir = (b_dir + Vector((math.sin(yaw) * 0.15, 0.18, 0.42))).normalized()
        p0 = Vector((math.sin(yaw) * 0.12, 0.46, 0.90 + (1.0 - abs(u_t)) * 0.08))
        p1 = p0 + b_dir * 0.62
        p2 = p1 + t_dir * 0.68
        bones.append((f"Tail{i}_A", "Pelvis", tuple(p0), tuple(p1)))
        bones.append((f"Tail{i}_B", f"Tail{i}_A", tuple(p1), tuple(p2)))
        tail_specs.append((i, p0, p1, p2, u_t))

    arm = create_armature("Yokai_Kitsune", bones)
    mb = RiggedMeshBuilder("Yokai_Kitsune_Mesh")

    # Sleek sculpted fox body (deep chest, lithe tucked waist, arched athletic hindquarters)
    mb.add_sculpted_tube(
        centers=[(0, 0.50, 0.86), (0, 0.30, 0.88), (0, 0.04, 0.86), (0, -0.24, 0.91), (0, -0.52, 0.98), (0, -0.62, 1.08)],
        radii_x=[0.18, 0.24, 0.19, 0.23, 0.26, 0.20],
        radii_y=[0.18, 0.25, 0.21, 0.27, 0.30, 0.22],
        weights_list=[
            {"Pelvis": 1.0},
            {"Pelvis": 0.75, "Spine1": 0.25},
            {"Spine1": 1.0},
            {"Spine1": 0.4, "Spine2": 0.6},
            {"Spine2": 0.9, "Neck": 0.1},
            {"Spine2": 0.4, "Neck": 0.6},
        ],
        mat=mats["kitsune_fur"], n_seg=14, uv_u_scale=1.5, uv_v_scale=1.5,
    )

    # Lush Fluffy Chest Mane / Neck Ruff (12 sculpted fur tufts around neck & chest!)
    for i in range(12):
        ang = (i / 12.0) * math.pi * 2.0
        sx = math.sin(ang)
        sy = -math.cos(ang)
        p0 = Vector((sx * 0.17, -0.54 + sy * 0.14, 1.12 - max(0.0, -sy) * 0.06))
        p1 = p0 + Vector((sx * 0.12, sy * 0.12, -0.14))
        p2 = p1 + Vector((sx * 0.06, sy * 0.08, -0.18))
        mb.add_hair_lock([tuple(p0), tuple(p1), tuple(p2)], 0.068,
                         {"Neck": 0.6, "Spine2": 0.4}, {"Spine2": 1.0}, mats["kitsune_fur"])

    # Ceremonial Vermilion Shrine Scarf + Flowing Ribbons + Golden Suzu Bell!
    scarf_pts = [(math.cos(s / 14.0 * math.pi * 2) * 0.24, -0.56 + math.sin(s / 14.0 * math.pi * 2) * 0.22,
                  1.06 + math.sin(s / 14.0 * math.pi * 2) * 0.08) for s in range(15)]
    mb.add_sculpted_tube(scarf_pts, [0.055] * 15, [0.055] * 15,
                         [{"Spine2": 0.55, "Neck": 0.45}] * 15, mats["shrine_silk"], n_seg=8, cap_start=False, cap_end=False)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        sb = f"Scarf{side}"
        mb.add_sculpted_tube(
            [(sgn * 0.12, -0.68, 0.96), (sgn * 0.21, -0.76, 0.78), (sgn * 0.27, -0.72, 0.58)],
            [0.068, 0.082, 0.025], [0.018, 0.016, 0.012],
            [{"Spine2": 0.5, sb: 0.5}, {sb: 1.0}, {sb: 1.0}], mats["shrine_silk"], n_seg=6,
        )
    # Golden Shrine Bell (Suzu) on chest
    mb.add_sculpted_ellipsoid((0, -0.79, 0.94), 0.065, 0.065, 0.068, {"Spine2": 0.7, "Neck": 0.3}, mats["gold"], n_seg=10, n_rings=7)

    # Graceful Neck & Sculpted Aristocratic Fox Head (pointed muzzle, cheek fur ruffs, glowing eyes, crimson kumadori)
    mb.add_sculpted_tube(
        [(0, -0.55, 1.04), (0, -0.64, 1.18), (0, -0.68, 1.28)],
        [0.18, 0.15, 0.14], [0.18, 0.15, 0.14],
        [{"Neck": 0.7, "Spine2": 0.3}, {"Neck": 0.8, "Head": 0.2}, {"Head": 1.0}],
        mats["kitsune_fur"], n_seg=12,
    )
    # Sculpted fox cranium -> tapering sharp snout -> black nose
    mb.add_sculpted_tube(
        [(0, -0.56, 1.30), (0, -0.70, 1.29), (0, -0.86, 1.25), (0, -1.00, 1.22), (0, -1.09, 1.21)],
        [0.14, 0.185, 0.125, 0.068, 0.032],
        [0.14, 0.165, 0.105, 0.062, 0.030],
        [{"Head": 1.0}] * 5, mats["kitsune_fur"], n_seg=14,
    )
    mb.add_sculpted_ellipsoid((0, -1.11, 1.215), 0.032, 0.028, 0.024, {"Head": 1.0}, mats["dark_hair"], n_seg=8, n_rings=5)

    # Fox cheek fur ruffs + glowing slanted amber eyes + tall articulated pointed ears!
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        eb = f"Ear{side}"
        # Cheek whisker-fur tufts
        mb.add_hair_lock(
            [(sgn * 0.14, -0.74, 1.23), (sgn * 0.25, -0.68, 1.20), (sgn * 0.31, -0.58, 1.16)],
            0.055, {"Head": 1.0}, {"Head": 1.0}, mats["kitsune_fur"],
        )
        # Sharp slanted golden spirit eye
        mb.add_sculpted_ellipsoid(
            (sgn * 0.095, -0.84, 1.30), 0.036, 0.024, 0.020,
            {"Head": 1.0}, mats["eye_amber"], n_seg=8, n_rings=5, rot_euler=(0.0, sgn * 0.22, -sgn * 0.35),
        )
        # Tall pointed fox ear (outer crimson-tipped shell + inner white fluff)
        mb.add_sculpted_tube(
            [(sgn * 0.11, -0.68, 1.38), (sgn * 0.15, -0.69, 1.52), (sgn * 0.18, -0.70, 1.66), (sgn * 0.19, -0.71, 1.74)],
            [0.088, 0.072, 0.042, 0.008], [0.048, 0.038, 0.022, 0.006],
            [{"Head": 0.4, eb: 0.6}, {eb: 1.0}, {eb: 1.0}, {eb: 1.0}],
            mats["kitsune_tail"], n_seg=8,
        )

    # 4 Slender Athletic Fox Legs with crimson-tipped paws grounded at Z = 0.0!
    leg_defs = [
        ("FL", 1.0, [(0.16, -0.44, 0.88), (0.18, -0.42, 0.66), (0.18, -0.40, 0.46), (0.18, -0.44, 0.24), (0.18, -0.48, 0.06)], "Spine2"),
        ("FR", -1.0, [(-0.16, -0.44, 0.88), (-0.18, -0.42, 0.66), (-0.18, -0.40, 0.46), (-0.18, -0.44, 0.24), (-0.18, -0.48, 0.06)], "Spine2"),
        ("BL", 1.0, [(0.18, 0.36, 0.88), (0.20, 0.44, 0.66), (0.20, 0.48, 0.46), (0.19, 0.43, 0.24), (0.19, 0.38, 0.06)], "Pelvis"),
        ("BR", -1.0, [(-0.18, 0.36, 0.88), (-0.20, 0.44, 0.66), (-0.20, 0.48, 0.46), (-0.19, 0.43, 0.24), (-0.19, 0.38, 0.06)], "Pelvis"),
    ]
    for pref, sgn, pts, parent_b in leg_defs:
        ub, lb = f"{pref}_Upper", f"{pref}_Lower"
        mb.add_sculpted_tube(
            pts, [0.115, 0.092, 0.068, 0.056, 0.052], [0.135, 0.098, 0.072, 0.058, 0.055],
            [{parent_b: 0.4, ub: 0.6}, {ub: 1.0}, {ub: 0.5, lb: 0.5}, {lb: 1.0}, {lb: 1.0}],
            mats["kitsune_fur_clean"], n_seg=9,
        )
        # Paw resting cleanly at Z=0
        px, py, _ = pts[-1]
        mb.add_sculpted_ellipsoid((px, py - 0.04, 0.042), 0.056, 0.082, 0.042, {lb: 1.0}, mats["shrine_silk"], n_seg=8, n_rings=5)

    # 9 LUSH MULTI-SEGMENT PLUMED CELESTIAL TAILS (S-curved voluminous plush fox plumes!)
    def tail_prof(u, th):
        return 1.0 + 0.10 * math.sin(th * 6.0 + u * 2.5) * math.sin(u * math.pi), 0.0, 0.0

    for i, p0, p1, p2, u_t in tail_specs:
        ta, tb = f"Tail{i}_A", f"Tail{i}_B"
        # Flowing S-curve curling gracefully outward like painterly brush plumes!
        out_vec = Vector((math.sin(u_t * 1.25) * 0.28, 0.14, 0.08))
        curl_tip = Vector((math.sin(u_t * 1.6) * 0.16, -0.18, 0.24))
        c_pts = [
            p0,
            p0.lerp(p1, 0.34) + Vector((0, 0.06, -0.06)),
            p0.lerp(p1, 0.72) + out_vec * 0.45,
            p1 + out_vec * 0.60,
            p1.lerp(p2, 0.38) + out_vec * 0.85,
            p1.lerp(p2, 0.76) + out_vec * 0.45 + curl_tip * 0.55,
            p2 + curl_tip,
        ]
        r_scale = 1.12 - abs(u_t) * 0.14
        rads = [0.065, 0.135, 0.188, 0.205, 0.175, 0.105, 0.018]
        rxs = [r * r_scale for r in rads]
        rys = [r * r_scale * 0.90 for r in rads]
        w_list = [
            {"Pelvis": 0.4, ta: 0.6},
            {ta: 1.0},
            {ta: 0.85, tb: 0.15},
            {ta: 0.45, tb: 0.55},
            {ta: 0.15, tb: 0.85},
            {tb: 1.0},
            {tb: 1.0},
        ]
        mb.add_sculpted_tube(
            [tuple(p) for p in c_pts], rxs, rys, w_list,
            mats["kitsune_tail"], n_seg=12, profile_fn=tail_prof, uv_u_scale=1.0, uv_v_scale=1.0,
        )

    mesh_obj = mb.build_object(arm)

    # --- 5 EXPRESSIVE SKELETAL ANIMATIONS FOR KYUBI-NO-KITSUNE ---
    def animate_9_tails(pb, w, amp_a, amp_b, spread_mult=1.0, lift=0.0):
        for i in range(9):
            u_t = (i - 4.0) / 4.0
            phase = w + i * 0.68
            pb[f"Tail{i}_A"].rotation_euler = (
                lift + math.sin(phase) * amp_a,
                u_t * 0.18 * (spread_mult - 1.0) + math.cos(phase * 0.7) * amp_a * 0.5,
                math.sin(phase + 0.5) * amp_a * 0.8,
            )
            pb[f"Tail{i}_B"].rotation_euler = (
                math.sin(phase - 0.9) * amp_b,
                math.cos(phase - 0.7) * amp_b * 0.6,
                math.sin(phase - 0.8) * amp_b * 0.9,
            )

    def kitsune_idle(pb, t):
        w = t * math.pi * 2.0
        breath = math.sin(w)
        pb["Pelvis"].location = (0, 0, breath * 0.025)
        pb["Spine1"].rotation_euler = (breath * 0.04, 0, 0)
        pb["Spine2"].rotation_euler = (-breath * 0.04, 0, math.sin(w * 0.5) * 0.05)
        pb["Neck"].rotation_euler = (breath * 0.05, 0, math.sin(w) * 0.16)
        pb["Head"].rotation_euler = (-0.05 - breath * 0.04, math.sin(w * 0.5) * 0.08, math.sin(w - 0.4) * 0.18)
        # Cute alert fox ear flicks!
        flick = max(0.0, math.sin(w * 3.0) - 0.75) * 1.4
        pb["EarL"].rotation_euler = (flick, 0.10, 0)
        pb["EarR"].rotation_euler = (max(0.0, math.sin(w * 3.0 + 1.8) - 0.75) * 1.4, -0.10, 0)
        pb["ScarfL"].rotation_euler = (math.sin(w) * 0.22, 0, 0.15)
        pb["ScarfR"].rotation_euler = (math.sin(w + 1.1) * 0.22, 0, -0.15)
        animate_9_tails(pb, w, amp_a=0.22, amp_b=0.34, spread_mult=1.0, lift=0.05)

    def kitsune_walk(pb, t):
        w = t * math.pi * 2.0
        s = math.sin(w)
        c = math.cos(w)
        pb["Pelvis"].location = (0, 0, abs(c) * 0.06 - 0.02)
        pb["Spine1"].rotation_euler = (s * 0.08, 0, s * 0.10)
        pb["Spine2"].rotation_euler = (-s * 0.08, 0, -s * 0.10)
        pb["Head"].rotation_euler = (-0.06, 0, s * 0.08)
        # Diagonal fox trot (FL+BR paired, FR+BL paired)
        pb["FL_Upper"].rotation_euler = (s * 0.55, 0, 0)
        pb["FL_Lower"].rotation_euler = (max(0.0, -c) * 0.68, 0, 0)
        pb["BR_Upper"].rotation_euler = (s * 0.55, 0, 0)
        pb["BR_Lower"].rotation_euler = (max(0.0, -c) * 0.65, 0, 0)
        pb["FR_Upper"].rotation_euler = (-s * 0.55, 0, 0)
        pb["FR_Lower"].rotation_euler = (max(0.0, c) * 0.68, 0, 0)
        pb["BL_Upper"].rotation_euler = (-s * 0.55, 0, 0)
        pb["BL_Lower"].rotation_euler = (max(0.0, c) * 0.65, 0, 0)
        pb["ScarfL"].rotation_euler = (0.35 + s * 0.20, 0, 0.15)
        pb["ScarfR"].rotation_euler = (0.35 - s * 0.20, 0, -0.15)
        animate_9_tails(pb, w, amp_a=0.25, amp_b=0.40, spread_mult=1.0, lift=-0.10)

    def kitsune_run(pb, t):
        w = t * math.pi * 2.0
        s = math.sin(w)
        c = math.cos(w)
        # Lithe bounding fox gallop (spine flexes & extends!)
        pb["Pelvis"].location = (0, 0, max(0.0, c) * 0.22 - 0.04)
        pb["Pelvis"].rotation_euler = (-s * 0.22, 0, 0)
        pb["Spine1"].rotation_euler = (s * 0.28, 0, 0)
        pb["Spine2"].rotation_euler = (s * 0.22, 0, 0)
        pb["Neck"].rotation_euler = (-0.18 - s * 0.18, 0, 0)
        pb["Head"].rotation_euler = (-0.10, 0, 0)
        pb["FL_Upper"].rotation_euler = (s * 0.92, 0, 0)
        pb["FL_Lower"].rotation_euler = (max(0.0, -c) * 0.85, 0, 0)
        pb["FR_Upper"].rotation_euler = (math.sin(w - 0.45) * 0.92, 0, 0)
        pb["FR_Lower"].rotation_euler = (max(0.0, -math.cos(w - 0.45)) * 0.85, 0, 0)
        pb["BL_Upper"].rotation_euler = (-s * 0.92, 0, 0)
        pb["BL_Lower"].rotation_euler = (max(0.0, c) * 0.85, 0, 0)
        pb["BR_Upper"].rotation_euler = (-math.sin(w - 0.45) * 0.92, 0, 0)
        pb["BR_Lower"].rotation_euler = (max(0.0, math.cos(w - 0.45)) * 0.85, 0, 0)
        pb["ScarfL"].rotation_euler = (0.78 + s * 0.25, 0, 0.18)
        pb["ScarfR"].rotation_euler = (0.78 - s * 0.25, 0, -0.18)
        animate_9_tails(pb, w * 2.0, amp_a=0.18, amp_b=0.35, spread_mult=0.85, lift=-0.38)

    def kitsune_attack(pb, t):
        # Coiled spirit crouch -> majestic rear-up & 9-tail blazing fan burst!
        w = t * math.pi * 2.0
        if t < 0.35:
            k = math.sin((t / 0.35) * math.pi * 0.5)
            pb["Pelvis"].location = (0, 0.12 * k, -0.22 * k)
            pb["Spine1"].rotation_euler = (0.24 * k, 0, 0)
            pb["Neck"].rotation_euler = (0.20 * k, 0, 0)
            pb["FL_Upper"].rotation_euler = (-0.55 * k, 0, 0)
            pb["FL_Lower"].rotation_euler = (0.85 * k, 0, 0)
            pb["FR_Upper"].rotation_euler = (-0.55 * k, 0, 0)
            pb["FR_Lower"].rotation_euler = (0.85 * k, 0, 0)
            animate_9_tails(pb, w, amp_a=0.18, amp_b=0.28, spread_mult=0.8, lift=-0.20 * k)
        elif t < 0.68:
            k = (t - 0.35) / 0.33
            e = math.sin(k * math.pi)
            pb["Pelvis"].location = (0, -0.18 * e, 0.28 * e)
            pb["Pelvis"].rotation_euler = (-0.42 * e, 0, 0)
            pb["Spine1"].rotation_euler = (-0.28 * e, 0, 0)
            pb["Spine2"].rotation_euler = (-0.25 * e, 0, 0)
            pb["Neck"].rotation_euler = (0.35 * e, 0, 0)
            pb["Head"].rotation_euler = (0.18 * e, 0, 0)
            pb["FL_Upper"].rotation_euler = (0.85 * e, 0, 0.25 * e)
            pb["FR_Upper"].rotation_euler = (0.85 * e, 0, -0.25 * e)
            pb["BL_Upper"].rotation_euler = (-0.45 * e, 0, 0)
            pb["BR_Upper"].rotation_euler = (-0.45 * e, 0, 0)
            animate_9_tails(pb, w * 2.0, amp_a=0.35, amp_b=0.52, spread_mult=1.85, lift=0.45 * e)
        else:
            k = (t - 0.68) / 0.32
            animate_9_tails(pb, w, amp_a=0.24, amp_b=0.36, spread_mult=1.0 + 0.3 * (1.0 - k), lift=0.05)

    def kitsune_death(pb, t):
        e = min(1.0, t * 1.15)
        e2 = e * e * (3.0 - 2.0 * e)
        pb["Pelvis"].location = (0, 0.15 * e2, -0.66 * e2)
        pb["Pelvis"].rotation_euler = (0.18 * e2, 1.38 * e2, 0.20 * e2)
        pb["Spine1"].rotation_euler = (0.22 * e2, 0, 0.25 * e2)
        pb["Neck"].rotation_euler = (0.35 * e2, 0, 0.35 * e2)
        pb["FL_Upper"].rotation_euler = (0.65 * e2, 0, 0)
        pb["FR_Upper"].rotation_euler = (0.45 * e2, 0, 0)
        pb["BL_Upper"].rotation_euler = (-0.55 * e2, 0, 0)
        pb["BR_Upper"].rotation_euler = (-0.35 * e2, 0, 0)
        for i in range(9):
            pb[f"Tail{i}_A"].rotation_euler = (-0.65 * e2, 0, 0)
            pb[f"Tail{i}_B"].rotation_euler = (-0.45 * e2, 0, 0)

    bake_action_to_nla(arm, "Idle", 56, kitsune_idle, loop=True)
    bake_action_to_nla(arm, "Walk", 32, kitsune_walk, loop=True)
    bake_action_to_nla(arm, "Run", 20, kitsune_run, loop=True)
    bake_action_to_nla(arm, "Attack", 34, kitsune_attack, loop=True)
    bake_action_to_nla(arm, "Death", 36, kitsune_death, loop=False)
    return arm, mesh_obj


# ==============================================================================
# 7. YOKAI 4: KAPPA (河童 · River Turtle-Shell Spirit with Hex Carapace & Sara)
# ==============================================================================

def build_kappa(mats):
    bones = [
        ("Root", None, (0, 0, 0), (0, 0, 0.2)),
        ("Pelvis", "Root", (0, 0, 0.64), (0, 0, 0.80)),
        ("Spine1", "Pelvis", (0, 0, 0.80), (0, -0.06, 1.18)),
        ("Neck", "Spine1", (0, -0.06, 1.18), (0, -0.10, 1.30)),
        ("Head", "Neck", (0, -0.10, 1.30), (0, -0.14, 1.62)),
        ("Jaw", "Head", (0, -0.20, 1.36), (0, -0.44, 1.31)),
        ("Tail", "Pelvis", (0, 0.22, 0.60), (0, 0.54, 0.50)),
        # Long clawed amphibian arms
        ("UpperArmL", "Spine1", (0.34, -0.04, 1.10), (0.50, -0.10, 0.78)),
        ("ForearmL", "UpperArmL", (0.50, -0.10, 0.78), (0.46, -0.34, 0.58)),
        ("UpperArmR", "Spine1", (-0.34, -0.04, 1.10), (-0.50, -0.10, 0.78)),
        ("ForearmR", "UpperArmR", (-0.50, -0.10, 0.78), (-0.46, -0.34, 0.58)),
        # Squat webbed amphibian legs
        ("ThighL", "Pelvis", (0.22, 0.0, 0.62), (0.32, -0.08, 0.34)),
        ("ShinL", "ThighL", (0.32, -0.08, 0.34), (0.28, 0.02, 0.08)),
        ("ThighR", "Pelvis", (-0.22, 0.0, 0.62), (-0.32, -0.08, 0.34)),
        ("ShinR", "ThighR", (-0.32, -0.08, 0.34), (-0.28, 0.02, 0.08)),
    ]
    arm = create_armature("Yokai_Kappa", bones)
    mb = RiggedMeshBuilder("Yokai_Kappa_Mesh")

    # Stocky hunched amphibian torso + Ochre segmented plastron belly
    mb.add_sculpted_tube(
        [(0, 0.04, 0.56), (0, 0.01, 0.76), (0, -0.03, 0.98), (0, -0.07, 1.20)],
        [0.30, 0.36, 0.37, 0.26], [0.24, 0.29, 0.28, 0.21],
        [{"Pelvis": 1.0}, {"Pelvis": 0.6, "Spine1": 0.4}, {"Spine1": 1.0}, {"Spine1": 0.75, "Neck": 0.25}],
        mats["kappa_skin"], n_seg=14,
    )
    # Plastron belly plate facing -Y
    mb.add_sculpted_ellipsoid(
        (0, -0.18, 0.88), 0.27, 0.14, 0.32,
        {"Spine1": 0.65, "Pelvis": 0.35}, mats["kappa_belly"], n_seg=12, n_rings=8,
    )

    # SCULPTED TURTLE CARAPACE SHELL ON BACK (+Y) WITH 13 RAISED HEXAGONAL SCUTES!
    # Main domed rimmed carapace base
    def shell_deform(x, y, z, u, th):
        if y < 0:
            y *= 0.22  # Flat inner side hugging the back
        return x, y, z
    mb.add_sculpted_ellipsoid(
        (0, 0.14, 0.92), 0.48, 0.34, 0.52,
        {"Spine1": 0.82, "Pelvis": 0.18}, mats["kappa_shell"], n_seg=16, n_rings=10,
        rot_euler=(-0.18, 0, 0), deform_fn=shell_deform,
    )
    # Flared carved outer carapace rim ring
    rim_pts = []
    for s in range(19):
        th = (s / 18.0) * math.pi * 2.0
        rim_pts.append((math.cos(th) * 0.49, 0.15 + math.sin(th) * 0.08, 0.92 + math.sin(th) * 0.52))
    mb.add_sculpted_tube(rim_pts, [0.055] * 19, [0.072] * 19,
                         [{"Spine1": 0.82, "Pelvis": 0.18}] * 19, mats["kappa_belly"], n_seg=7, cap_start=False, cap_end=False)
    # 13 Individual raised beveled hexagonal tortoise scutes across back!
    scute_layout = [
        (0.0, 0.44, 1.24, 0.16, 0.14),
        (0.0, 0.47, 1.00, 0.18, 0.15),
        (0.0, 0.45, 0.76, 0.17, 0.14),
        (0.0, 0.37, 0.56, 0.13, 0.11),
        (-0.24, 0.37, 1.15, 0.15, 0.13), (0.24, 0.37, 1.15, 0.15, 0.13),
        (-0.28, 0.39, 0.92, 0.16, 0.14), (0.28, 0.39, 0.92, 0.16, 0.14),
        (-0.24, 0.35, 0.69, 0.14, 0.13), (0.24, 0.35, 0.69, 0.14, 0.13),
    ]
    for sx, sy, sz, sr, sh in scute_layout:
        n_hex = 6
        base_r = []
        top_r = []
        norm_v = Vector((sx * 0.7, 1.0, (sz - 0.92) * 0.6)).normalized()
        ax_u = norm_v.cross(Vector((0, 0, 1)))
        if ax_u.length < 1e-4:
            ax_u = Vector((1, 0, 0))
        ax_u.normalize()
        ax_v = ax_u.cross(norm_v).normalized()
        c_p = Vector((sx, sy, sz))
        for k in range(n_hex):
            a = (k / n_hex) * math.pi * 2.0 + math.pi / 6.0
            off = ax_u * (math.cos(a) * sr) + ax_v * (math.sin(a) * sh)
            base_r.append(c_p + off - norm_v * 0.03)
            top_r.append(c_p + off * 0.64 + norm_v * 0.048)
        mb.add_loft([(base_r, {"Spine1": 0.85, "Pelvis": 0.15}), (top_r, {"Spine1": 0.85, "Pelvis": 0.15})],
                    mats["kappa_shell"], cap_start=False, cap_end=True)

    # Short reptilian tail
    mb.add_sculpted_tube(
        [(0, 0.22, 0.60), (0, 0.40, 0.54), (0, 0.56, 0.51)],
        [0.085, 0.055, 0.014], [0.085, 0.055, 0.014],
        [{"Pelvis": 0.5, "Tail": 0.5}, {"Tail": 1.0}, {"Tail": 1.0}], mats["kappa_skin"], n_seg=7,
    )

    # Fierce Reptilian Head + Heavy Brow + Hooked Turtle Beak + Wet Hair Bob + Glowing Water Sara Dish!
    mb.add_sculpted_tube(
        [(0, -0.07, 1.18), (0, -0.10, 1.32)], [0.16, 0.14], [0.15, 0.14],
        [{"Neck": 1.0}] * 2, mats["kappa_skin"], n_seg=10,
    )
    def kappa_head_deform(x, y, z, u, th):
        # Flattened saucer crown on top for the water dish + fierce brow ridge!
        if z > 0.12:
            z = 0.12 + (z - 0.12) * 0.35
        if y < -0.05 and 0.02 < z < 0.11:
            y -= 0.045
        return x, y, z
    mb.add_sculpted_ellipsoid(
        (0, -0.14, 1.44), 0.24, 0.24, 0.20, {"Head": 1.0},
        mats["kappa_skin"], n_seg=16, n_rings=10, deform_fn=kappa_head_deform,
    )
    # Hooked Ochre Upper Turtle Beak + Articulated Lower Beak Jaw!
    mb.add_sculpted_tube(
        [(0, -0.30, 1.40), (0, -0.45, 1.385), (0, -0.55, 1.335)],
        [0.135, 0.092, 0.025], [0.078, 0.056, 0.022],
        [{"Head": 1.0}] * 3, mats["kappa_belly"], n_seg=8,
    )
    mb.add_sculpted_tube(
        [(0, -0.28, 1.335), (0, -0.42, 1.32), (0, -0.49, 1.325)],
        [0.11, 0.072, 0.020], [0.046, 0.036, 0.018],
        [{"Jaw": 1.0}] * 3, mats["kappa_belly"], n_seg=8,
    )
    # Large fierce amber reptilian eyes
    for sx in (-1.0, 1.0):
        mb.add_sculpted_ellipsoid(
            (sx * 0.11, -0.345, 1.475), 0.052, 0.036, 0.036,
            {"Head": 1.0}, mats["eye_amber"], n_seg=9, n_rings=6,
        )
    # Glowing Turquoise Water Dish (Sara) prominently visible on crown + wet dark hair ring!
    mb.add_sculpted_tube(
        [(0, -0.13, 1.56), (0, -0.13, 1.635)], [0.20, 0.19], [0.19, 0.18],
        [{"Head": 1.0}] * 2, mats["kappa_water"], n_seg=14,
    )
    for i in range(16):
        ang = (i / 16.0) * math.pi * 2.0
        sx = math.cos(ang)
        sy = math.sin(ang)
        is_front = sy < -0.3
        drop = 0.08 if is_front else 0.22
        mb.add_hair_lock(
            [(sx * 0.17, -0.13 + sy * 0.17, 1.60),
             (sx * 0.24, -0.13 + sy * 0.23, 1.54 - drop * 0.4),
             (sx * 0.27, -0.13 + sy * 0.26, 1.48 - drop)],
            0.048, {"Head": 1.0}, {"Head": 1.0}, mats["dark_hair"],
        )

    # Long sinewy arms with 3 sharp ivory claws on each hand!
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        ub, fb = f"UpperArm{side}", f"Forearm{side}"
        pts = [
            (sgn * 0.34, -0.04, 1.10),
            (sgn * 0.44, -0.08, 0.94),
            (sgn * 0.50, -0.10, 0.78),
            (sgn * 0.49, -0.22, 0.67),
            (sgn * 0.46, -0.34, 0.58),
        ]
        mb.add_sculpted_tube(
            pts, [0.105, 0.085, 0.078, 0.075, 0.082], [0.105, 0.085, 0.078, 0.075, 0.085],
            [{ub: 0.75, "Spine1": 0.25}, {ub: 1.0}, {ub: 0.5, fb: 0.5}, {fb: 1.0}, {fb: 1.0}],
            mats["kappa_skin"], n_seg=10,
        )
        # 3 Curved Razor Claws on each webbed hand!
        hx, hy, hz = pts[-1]
        for c_i, c_off in enumerate((-0.045, 0.0, 0.045)):
            mb.add_sculpted_tube(
                [(hx + c_off, hy - 0.04, hz), (hx + c_off * 1.25, hy - 0.13, hz - 0.03),
                 (hx + c_off * 1.35, hy - 0.19, hz - 0.08)],
                [0.022, 0.015, 0.004], [0.022, 0.015, 0.004], [{fb: 1.0}] * 3, mats["bone_horn"], n_seg=6,
            )

    # Squat sturdy webbed amphibian legs grounded at Z = 0.0
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        tb, sb = f"Thigh{side}", f"Shin{side}"
        mb.add_sculpted_tube(
            [(sgn * 0.22, 0.0, 0.62), (sgn * 0.30, -0.06, 0.48), (sgn * 0.32, -0.08, 0.34),
             (sgn * 0.30, -0.02, 0.20), (sgn * 0.28, 0.02, 0.08)],
            [0.14, 0.12, 0.105, 0.095, 0.082], [0.14, 0.12, 0.105, 0.095, 0.082],
            [{tb: 0.75, "Pelvis": 0.25}, {tb: 1.0}, {tb: 0.5, sb: 0.5}, {sb: 1.0}, {sb: 1.0}],
            mats["kappa_skin"], n_seg=10,
        )
        # Wide webbed amphibian foot with 3 toes resting cleanly at Z=0
        mb.add_sculpted_ellipsoid((sgn * 0.28, -0.08, 0.042), 0.135, 0.165, 0.042, {sb: 1.0}, mats["kappa_skin"], n_seg=9, n_rings=5)

    mesh_obj = mb.build_object(arm)

    # --- 5 EXPRESSIVE SKELETAL ANIMATIONS FOR KAPPA ---
    def kappa_idle(pb, t):
        w = t * math.pi * 2.0
        bob = math.sin(w)
        pb["Pelvis"].location = (0, 0, -0.06 + bob * 0.045)
        pb["Spine1"].rotation_euler = (0.14 + bob * 0.05, 0, math.sin(w * 0.5) * 0.08)
        pb["Head"].rotation_euler = (-0.12 - bob * 0.05, 0, math.sin(w - 0.6) * 0.28)
        # Snappy beak clack twice per cycle!
        snap = max(0.0, math.sin(w * 2.0) - 0.55) * 0.9
        pb["Jaw"].rotation_euler = (snap, 0, 0)
        pb["Tail"].rotation_euler = (0.12, 0, math.sin(w * 2.0) * 0.35)
        pb["UpperArmL"].rotation_euler = (0.15 + bob * 0.12, 0.18, 0.20)
        pb["ForearmL"].rotation_euler = (-0.45 - bob * 0.15, 0, -0.18)
        pb["UpperArmR"].rotation_euler = (0.15 - bob * 0.12, -0.18, -0.20)
        pb["ForearmR"].rotation_euler = (-0.45 + bob * 0.15, 0, 0.18)
        pb["ThighL"].rotation_euler = (-0.20 - bob * 0.12, 0, 0.18)
        pb["ShinL"].rotation_euler = (0.36 + bob * 0.18, 0, 0)
        pb["ThighR"].rotation_euler = (-0.20 - bob * 0.12, 0, -0.18)
        pb["ShinR"].rotation_euler = (0.36 + bob * 0.18, 0, 0)

    def kappa_walk(pb, t):
        w = t * math.pi * 2.0
        s = math.sin(w)
        c = math.cos(w)
        pb["Pelvis"].location = (s * 0.06, 0, abs(c) * 0.08 - 0.08)
        pb["Pelvis"].rotation_euler = (0.14, s * 0.14, -s * 0.16)
        pb["Spine1"].rotation_euler = (0.12, -s * 0.08, s * 0.18)
        pb["Head"].rotation_euler = (-0.16, 0, -s * 0.14)
        pb["Tail"].rotation_euler = (0.1, 0, -s * 0.45)
        pb["ThighL"].rotation_euler = (s * 0.65 - 0.18, 0, 0.22)
        pb["ShinL"].rotation_euler = (max(0.0, -c) * 0.75 + 0.28, 0, 0)
        pb["ThighR"].rotation_euler = (-s * 0.65 - 0.18, 0, -0.22)
        pb["ShinR"].rotation_euler = (max(0.0, c) * 0.75 + 0.28, 0, 0)
        pb["UpperArmL"].rotation_euler = (-s * 0.58, 0.18, 0.22)
        pb["ForearmL"].rotation_euler = (-0.52, 0, -0.15)
        pb["UpperArmR"].rotation_euler = (s * 0.58, -0.18, -0.22)
        pb["ForearmR"].rotation_euler = (-0.52, 0, 0.15)

    def kappa_run(pb, t):
        w = t * math.pi * 2.0
        s = math.sin(w)
        c = math.cos(w)
        pb["Pelvis"].location = (s * 0.08, 0, abs(c) * 0.14 - 0.12)
        pb["Pelvis"].rotation_euler = (0.32, s * 0.16, -s * 0.22)
        pb["Spine1"].rotation_euler = (0.24, 0, s * 0.24)
        pb["Head"].rotation_euler = (-0.36, 0, 0)
        pb["Jaw"].rotation_euler = (0.28, 0, 0)
        pb["ThighL"].rotation_euler = (s * 0.88 - 0.22, 0, 0.24)
        pb["ShinL"].rotation_euler = (max(0.0, -c) * 0.95 + 0.35, 0, 0)
        pb["ThighR"].rotation_euler = (-s * 0.88 - 0.22, 0, -0.24)
        pb["ShinR"].rotation_euler = (max(0.0, c) * 0.95 + 0.35, 0, 0)
        pb["UpperArmL"].rotation_euler = (-s * 0.85 + 0.30, 0.22, 0.28)
        pb["ForearmL"].rotation_euler = (-0.65, 0, 0)
        pb["UpperArmR"].rotation_euler = (s * 0.85 + 0.30, -0.22, -0.28)
        pb["ForearmR"].rotation_euler = (-0.65, 0, 0)

    def kappa_attack(pb, t):
        # Agile lunge + ferocious double cross-claw slash & snapping bite!
        if t < 0.28:
            k = math.sin((t / 0.28) * math.pi * 0.5)
            pb["Pelvis"].location = (0, 0.10 * k, -0.18 * k)
            pb["Spine1"].rotation_euler = (-0.15 * k, 0, -0.35 * k)
            pb["UpperArmR"].rotation_euler = (1.45 * k, -0.45 * k, -0.45 * k)
            pb["UpperArmL"].rotation_euler = (0.85 * k, 0.35 * k, 0.35 * k)
            pb["Jaw"].rotation_euler = (0.55 * k, 0, 0)
        elif t < 0.56:
            k = (t - 0.28) / 0.28
            e = k * k * (3.0 - 2.0 * k)
            pb["Pelvis"].location = (0, 0.10 - 0.34 * e, -0.18 + 0.24 * math.sin(k * math.pi))
            pb["Spine1"].rotation_euler = (-0.15 + 0.55 * e, 0, -0.35 + 0.85 * e)
            pb["UpperArmR"].rotation_euler = (1.45 - 2.35 * e, -0.45 + 0.95 * e, -0.45 + 0.90 * e)
            pb["ForearmR"].rotation_euler = (-0.45, 0, 0.35 * e)
            pb["UpperArmL"].rotation_euler = (0.85 + 0.55 * e, 0.35, 0.35)
            pb["Jaw"].rotation_euler = (0.55 - 0.45 * e, 0, 0)
        elif t < 0.80:
            k = (t - 0.56) / 0.24
            e = k * k * (3.0 - 2.0 * k)
            pb["Pelvis"].location = (0, -0.24 + 0.12 * e, -0.10 * e)
            pb["Spine1"].rotation_euler = (0.40, 0, 0.50 - 0.95 * e)
            pb["UpperArmL"].rotation_euler = (1.40 - 2.25 * e, 0.35 - 0.85 * e, 0.35 - 0.80 * e)
            pb["ForearmL"].rotation_euler = (-0.45, 0, -0.35 * e)
            pb["UpperArmR"].rotation_euler = (-0.90 + 0.65 * e, 0.35 * (1.0 - e), 0)
            pb["Jaw"].rotation_euler = (0.10 + 0.35 * math.sin(k * math.pi), 0, 0)
        else:
            k = (t - 0.80) / 0.20
            pb["Pelvis"].location = (0, -0.12 * (1.0 - k), -0.10 * (1.0 - k))
            pb["Spine1"].rotation_euler = (0.40 * (1.0 - k), 0, -0.45 * (1.0 - k))
            pb["UpperArmL"].rotation_euler = (-0.85 * (1.0 - k), 0.18, 0.20)
            pb["UpperArmR"].rotation_euler = (-0.25 * (1.0 - k), -0.18, -0.20)

    def kappa_death(pb, t):
        # Iconic flip onto its turtle shell with waving limbs before going limp!
        e = min(1.0, t * 1.2)
        e2 = e * e * (3.0 - 2.0 * e)
        twitch = math.sin(t * 24.0) * max(0.0, 1.0 - t * 1.3) * 0.35
        pb["Pelvis"].location = (0, 0.25 * e2, -0.42 * e2 + math.sin(min(1.0, t * 1.8) * math.pi) * 0.22)
        pb["Pelvis"].rotation_euler = (-1.58 * e2, 0.15 * e2, 0.12 * e2)
        pb["UpperArmL"].rotation_euler = (-0.65 * e2 + twitch, 0.85 * e2, 0.55 * e2)
        pb["UpperArmR"].rotation_euler = (-0.65 * e2 - twitch, -0.85 * e2, -0.55 * e2)
        pb["ThighL"].rotation_euler = (-0.75 * e2 - twitch, 0, 0.45 * e2)
        pb["ThighR"].rotation_euler = (-0.75 * e2 + twitch, 0, -0.45 * e2)
        pb["Head"].rotation_euler = (-0.35 * e2, 0, 0.25 * e2)
        pb["Jaw"].rotation_euler = (0.38 * e2, 0, 0)

    bake_action_to_nla(arm, "Idle", 52, kappa_idle, loop=True)
    bake_action_to_nla(arm, "Walk", 30, kappa_walk, loop=True)
    bake_action_to_nla(arm, "Run", 20, kappa_run, loop=True)
    bake_action_to_nla(arm, "Attack", 34, kappa_attack, loop=True)
    bake_action_to_nla(arm, "Death", 38, kappa_death, loop=False)
    return arm, mesh_obj


# ==============================================================================
# 8. STUDIO PREVIEW RENDERER (VERIFY ALL 4 YOKAI UP-CLOSE BEFORE GAME IMPORT)
# ==============================================================================

def render_lineup_preview(exported_paths):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items else 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 640
    scene.render.film_transparent = False

    # Warm parchment studio background
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.78, 0.72, 0.62, 1.0)
        bg.inputs["Strength"].default_value = 0.75

    # Ground plane
    bpy.ops.mesh.primitive_plane_add(size=24, location=(0, 0, 0))
    ground = bpy.context.active_object
    gmat = bpy.data.materials.new("GroundMat")
    gmat.use_nodes = True
    gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.48, 0.45, 0.38, 1.0)
    gmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.88
    ground.data.materials.append(gmat)

    # Studio 3-point lighting
    for name, loc, rot, energy, col in [
        ("KeySun", (4, -6, 7), (math.radians(52), 0, math.radians(28)), 3.2, (1.0, 0.94, 0.84)),
        ("FillLight", (-5, -5, 4), (math.radians(60), 0, math.radians(-40)), 1.3, (0.75, 0.86, 1.0)),
        ("RimLight", (0, 6, 5), (math.radians(-45), 0, 0), 2.4, (1.0, 0.82, 0.62)),
    ]:
        ldata = bpy.data.lights.new(name, type='SUN')
        ldata.energy = energy
        ldata.color = col
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = loc
        lobj.rotation_euler = rot
        scene.collection.objects.link(lobj)

    # Import all 4 exported GLBs side by side in dynamic three-quarter pose!
    xs = [-4.6, -1.5, 1.8, 4.6]
    for path, xpos in zip(exported_paths, xs):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        added = [o for o in bpy.data.objects if o not in before]
        roots = [o for o in added if o.parent is None]
        for r in roots:
            r.location.x = xpos
            r.rotation_euler.z = math.radians(24)

    # Camera framing all 4 yokai cleanly from front 3/4
    cdata = bpy.data.cameras.new("PreviewCam")
    cdata.lens = 38
    cobj = bpy.data.objects.new("PreviewCam", cdata)
    cobj.location = (0.0, -12.6, 2.55)
    cobj.rotation_euler = (math.radians(84), 0, 0)
    scene.collection.objects.link(cobj)
    scene.camera = cobj

    scene.render.filepath = PREVIEW_OUT
    bpy.ops.render.render(write_still=True)
    print(f"[PREVIEW] Rendered 4-yokai front lineup -> {PREVIEW_OUT}")

    # Second render from rear 3/4 to inspect Kappa turtle shell, Tengu wings & Kitsune 9 tails!
    cobj.location = (0.0, 12.6, 2.85)
    cobj.rotation_euler = (math.radians(82), 0, math.radians(180))
    back_out = PREVIEW_OUT.replace(".png", "_back.png")
    scene.render.filepath = back_out
    bpy.ops.render.render(write_still=True)
    print(f"[PREVIEW] Rendered 4-yokai rear lineup -> {back_out}")


def render_oni_attack_storyboard(oni_glb):
    """Render 5 key phases of reworked Oni Kanabo Attacks (Ready, Overhead Windup, Ground Smash, Sweep Windup, Sweep Cleave)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items else 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 620
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.76, 0.72, 0.65, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.85

    bpy.ops.object.light_add(type='SUN', location=(5, -7, 9))
    bpy.context.active_object.data.energy = 3.0
    bpy.context.active_object.rotation_euler = (0.7, 0.1, 0.4)

    # Clean reference ground plane so feet & club-ground distance are crystal clear
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    g_mat = bpy.data.materials.new("GroundRef")
    g_mat.use_nodes = True
    g_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.55, 0.51, 0.44, 1.0)
    g_mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.92
    bpy.context.active_object.data.materials.append(g_mat)

    specs = [
        (-7.2, "Attack", 0),    # 1. Combat Ready
        (-3.6, "Attack", 14),   # 2. Overhead Windup Apex
        ( 0.0, "Attack", 20),   # 3. Overhead Ground Smash
        ( 3.6, "Attack2", 14),  # 4. Horizontal Sweep Windup
        ( 7.2, "Attack2", 21),  # 5. Horizontal Sweep Cleave
    ]
    for xpos, clip_name, fr in specs:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=oni_glb)
        added = [o for o in bpy.data.objects if o not in before]
        for o in added:
            if o.parent is None:
                o.location.x = xpos
                o.rotation_euler.z = math.radians(38)
            if o.type == 'ARMATURE' and o.animation_data:
                for tr in o.animation_data.nla_tracks:
                    for st in tr.strips:
                        if st.action and (st.action.name == clip_name or st.action.name.startswith(clip_name + ".")):
                            o.animation_data.action = st.action
                for tr in list(o.animation_data.nla_tracks):
                    o.animation_data.nla_tracks.remove(tr)
                bpy.context.scene.frame_set(fr)
                bpy.context.view_layer.update()
                deps = bpy.context.evaluated_depsgraph_get()
                for child in list(added):
                    if child.type == 'MESH' and 'Yokai' in child.name:
                        ev = child.evaluated_get(deps)
                        m_copy = bpy.data.meshes.new_from_object(ev)
                        o_copy = bpy.data.objects.new(f"Freeze_{clip_name}_{fr}", m_copy)
                        o_copy.matrix_world = child.matrix_world.copy()
                        scene.collection.objects.link(o_copy)
        for o in added:
            bpy.data.objects.remove(o, do_unlink=True)

    bpy.ops.object.camera_add(location=(0.0, -21.5, 4.4))
    cam = bpy.context.active_object
    cam.data.lens = 40
    cam.rotation_euler = (math.radians(80), 0, 0)
    scene.camera = cam

    out_png = r"C:\Users\user\.gemini\antigravity\brain\cfd49e54-c8d1-47f6-9701-9a5e715ff77e\scratch\oni_attack_storyboard.png"
    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    print(f"[STORYBOARD] Rendered 5-phase Oni Kanabo Attack -> {out_png}")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(PREVIEW_OUT), exist_ok=True)
    oni_only = "--oni-only" in sys.argv
    exported = []

    builders = [("yokai_oni.glb", build_oni)] if oni_only else [
        ("yokai_oni.glb", build_oni),
        ("yokai_tengu.glb", build_tengu),
        ("yokai_kitsune.glb", build_kitsune),
        ("yokai_kappa.glb", build_kappa),
    ]

    for filename, builder in builders:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.render.fps = FPS
        mats = generate_materials()
        arm, mesh = builder(mats)
        p = export_yokai_glb(filename, arm, mesh)
        exported.append(p)

    render_oni_attack_storyboard(exported[0])
    if not oni_only and len(exported) == 4:
        render_lineup_preview(exported)
    print("YOKAI EXPORT COMPLETE!")


if __name__ == "__main__":
    main()
