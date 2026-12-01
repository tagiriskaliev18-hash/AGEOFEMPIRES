"""
Blender 5.3 Procedural Sculpting, 1024x1024 Hand-Painted Edo PBR Texturing,
Rigging & Multi-Clip Skeletal Animation Exporter for Demon Barracks Units:

  1. game/public/assets/models/demon_jorogumo.glb
     Cursed Spider-Demoness (Jorogumo / 絡新婦) — 2-Form Morphing + Eat Corpses
     - 3 named skinned meshes on the SAME Armature:
         * Jorogumo_Body        (always visible: pale porcelain Noh-beauty upper body,
                                 wine-crimson off-shoulder kimono, black obi, upswept
                                 sumi coiffure + red band & tasseled kanzashi hairpins)
         * Jorogumo_MaidenSkirt (maiden form: flowing wine-crimson kimono skirt to Z=0
                                 + sculpted wooden Japanese shamisen lute)
         * Jorogumo_SpiderParts (mutated form: segmented glossy obsidian spider abdomen,
                                 2 giant towering dorsal scythe-legs + 6 grounded walking
                                 razor spider legs, + 4 extra dark-crimson spider eyes)
     - 7 NLA Animation Clips: Idle, Walk, Run, Transform, Attack, Eat, Death

  2. game/public/assets/models/demon_suuiba.glb
     Blood-Magic Backline Predator Demon (Suuiba / 吸牙)
     - Tall lean (~2.35m) hyper-athletic flayed crimson sinew & wet blood-sheen
       demon with bone-crested sternum, spiky ossified knee guards, gnarled
       4-clawed predator hands, twin towering crimson-obsidian elbow blade-spines,
       gaunt horned crimson demon skull with wild silver-white hair, and
       tattered tan-hemp loincloth + 4 hanging rope talismans.
     - 6 NLA Animation Clips: Idle, Walk, Run, Leap, Attack, Death

Run via:
  "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --python-exit-code 1 --python "c:\\Users\\tagir\\OneDrive\\Desktop\\AOE-like strategy game\\tools\\asset_pipeline\\blender_build_demons_jorogumo_wanyudo.py"
"""

from __future__ import annotations

import json
import math
import os
from pathlib import Path
import struct
import tempfile

import bmesh
import bpy
from mathutils import Euler, Matrix, Quaternion, Vector
import numpy as np


REPO_ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = REPO_ROOT / "game" / "public" / "assets" / "models"
SCRATCH_DIR = Path(r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch")
PREVIEW_JOROGUMO = SCRATCH_DIR / "demon_jorogumo_preview.png"
PREVIEW_JOROGUMO_ACTION = SCRATCH_DIR / "demon_jorogumo_action_preview.png"
PREVIEW_SUUIBA = SCRATCH_DIR / "demon_suuiba_preview.png"

FPS = 24
TEX_SIZE = 1024
TMP_TEX_DIR = Path(tempfile.mkdtemp(prefix="edo_demons_tex_"))


# ==============================================================================
# 1. EASING & PROCEDURAL 1024x1024 EDO PBR TEXTURE ENGINE
# ==============================================================================

def clamp01(x: float) -> float:
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def smoothstep(x: float) -> float:
    x = clamp01(x)
    return x * x * (3.0 - 2.0 * x)


def smootherstep(x: float) -> float:
    x = clamp01(x)
    return x * x * x * (x * (x * 6.0 - 15.0) + 10.0)


def _hash_noise(gx, gy, seed=0.0):
    n = np.sin(gx * 127.1 + gy * 311.7 + seed * 74.7) * 43758.5453123
    return n - np.floor(n)


def fbm2d(u, v, octaves=4, freq=6.0, seed=0.0):
    """Smooth tileable multi-octave value noise in [0, 1]."""
    acc = np.zeros_like(u, dtype=np.float32)
    amp = 0.5
    norm = 0.0
    f = float(freq)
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
        v00 = _hash_noise(ix0, iy0, seed + o * 17.0)
        v10 = _hash_noise(ix1, iy0, seed + o * 17.0)
        v01 = _hash_noise(ix0, iy1, seed + o * 17.0)
        v11 = _hash_noise(ix1, iy1, seed + o * 17.0)
        nx0 = v00 * (1.0 - sx) + v10 * sx
        nx1 = v01 * (1.0 - sx) + v11 * sx
        acc += (nx0 * (1.0 - sy) + nx1 * sy) * amp
        norm += amp
        amp *= 0.5
        f *= 2.0
    return acc / max(norm, 1e-6)


def height_to_normal(h: np.ndarray, strength: float = 2.8) -> np.ndarray:
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nz = np.ones_like(h, dtype=np.float32)
    nx = -gx
    ny = -gy
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1)
    return np.clip(rgb, 0.0, 1.0).astype(np.float32)


def _array_to_blender_image(name: str, rgb_or_gray: np.ndarray, is_data: bool = False):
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
    png_path = TMP_TEX_DIR / f"{name}.png"
    img.filepath_raw = str(png_path)
    img.file_format = "PNG"
    img.save()
    img.pack()
    return img


def make_pbr_material(
    name: str,
    albedo_rgb: np.ndarray,
    height_map: np.ndarray | None,
    rough_map: np.ndarray,
    metallic: float = 0.0,
    normal_strength: float = 1.2,
    emission_rgb: np.ndarray | tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = metallic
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
        nrm_rgb = height_to_normal(height_map, strength=3.0)
        nrm_img = _array_to_blender_image(f"{name}_nrm", nrm_rgb, is_data=True)
        nrm_tex = nt.nodes.new("ShaderNodeTexImage")
        nrm_tex.image = nrm_img
        nrm_map = nt.nodes.new("ShaderNodeNormalMap")
        nrm_map.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_coord.outputs["UV"], nrm_tex.inputs["Vector"])
        nt.links.new(nrm_tex.outputs["Color"], nrm_map.inputs["Color"])
        nt.links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

    if emission_strength > 0.0:
        if isinstance(emission_rgb, np.ndarray):
            em_img = _array_to_blender_image(f"{name}_em", emission_rgb, is_data=False)
            em_node = nt.nodes.new("ShaderNodeTexImage")
            em_node.image = em_img
            nt.links.new(tex_coord.outputs["UV"], em_node.inputs["Vector"])
            nt.links.new(em_node.outputs["Color"], bsdf.inputs["Emission Color"])
        elif emission_rgb is not None:
            bsdf.inputs["Emission Color"].default_value = (emission_rgb[0], emission_rgb[1], emission_rgb[2], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    return mat


def build_uv_grid(size: int = TEX_SIZE):
    lin = np.linspace(0.0, 1.0, size, endpoint=False, dtype=np.float32)
    u, v = np.meshgrid(lin, lin)
    return u, v


def generate_jorogumo_materials() -> dict[str, bpy.types.Material]:
    """Generate 1024x1024 Edo silk, porcelain, chitin & shamisen PBR materials."""
    u, v = build_uv_grid(TEX_SIZE)
    mats: dict[str, bpy.types.Material] = {}

    # 1. Pale Porcelain Yokai Skin (cool alabaster with subtle blush & sumi pores)
    n_skin = fbm2d(u, v, octaves=4, freq=8.0, seed=1.3)
    skin_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    skin_rgb[..., 0] = 0.87 + 0.05 * n_skin
    skin_rgb[..., 1] = 0.84 + 0.04 * n_skin
    skin_rgb[..., 2] = 0.83 + 0.05 * n_skin
    skin_rgh = 0.40 + 0.08 * n_skin
    mats["porcelain"] = make_pbr_material("Joro_Porcelain", skin_rgb, n_skin * 0.08, skin_rgh, normal_strength=0.45)

    # 2. Wine-Crimson Edo Brocade Silk (rich deep wine-crimson + subtle woven gold spider-chrysanthemum motif)
    silk_weave = (np.sin(u * 260.0) * np.cos(v * 260.0)) * 0.5 + 0.5
    silk_fold = fbm2d(u, v * 0.4, octaves=4, freq=6.0, seed=2.7)
    # Subtle Edo brocade seigaiha / diamond web pattern
    gx = (u * 8.0) % 1.0 - 0.5
    gy = (v * 8.0) % 1.0 - 0.5
    rad = np.sqrt(gx * gx + gy * gy)
    ang = np.arctan2(gy, gx)
    petal = np.clip(np.cos(ang * 8.0) * 0.5 + 0.5, 0.0, 1.0) * np.exp(-((rad - 0.24) ** 2) / 0.0045)
    web_ring = np.exp(-((rad - 0.40) ** 2) / 0.0012) * 0.55
    brocade = np.clip(petal + web_ring, 0.0, 1.0)

    kimono_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    kimono_rgb[..., 0] = 0.34 + 0.14 * silk_fold + 0.42 * brocade
    kimono_rgb[..., 1] = 0.035 + 0.025 * silk_fold + 0.26 * brocade
    kimono_rgb[..., 2] = 0.055 + 0.03 * silk_fold + 0.08 * brocade
    kimono_rgb *= (0.86 + 0.14 * silk_weave)[..., None]
    kimono_h = silk_weave * 0.28 + brocade * 0.52 + silk_fold * 0.20
    kimono_rgh = 0.48 - 0.18 * brocade + 0.10 * (1.0 - silk_weave)
    mats["kimono"] = make_pbr_material("Joro_Kimono_Crimson", kimono_rgb, kimono_h, kimono_rgh, normal_strength=1.15)

    # 3. Charcoal-Obsidian Obi & Kimono Collar Trim (deep ink-black satin with gold geometric thread)
    obi_n = fbm2d(u, v, octaves=4, freq=10.0, seed=3.4)
    obi_rib = np.sin(v * 180.0) * 0.5 + 0.5
    border = np.clip(1.0 - np.abs(v - 0.12) * 28.0, 0.0, 1.0) + np.clip(1.0 - np.abs(v - 0.88) * 28.0, 0.0, 1.0)
    border = np.clip(border, 0.0, 1.0)
    obi_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    obi_rgb[..., 0] = 0.045 + 0.03 * obi_n + 0.65 * border
    obi_rgb[..., 1] = 0.038 + 0.02 * obi_n + 0.46 * border
    obi_rgb[..., 2] = 0.048 + 0.025 * obi_n + 0.12 * border
    obi_rgh = 0.34 + 0.14 * obi_rib - 0.12 * border
    mats["obi"] = make_pbr_material("Joro_Obi_Black", obi_rgb, obi_rib * 0.35 + border * 0.4, obi_rgh, normal_strength=1.0)

    # 4. Sumi-Ink Jet-Black Hair (vertical strand striations)
    hair_str = np.sin(u * 380.0 + fbm2d(u, v, octaves=3, freq=8.0, seed=4.1) * 5.5) * 0.5 + 0.5
    hair_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    hair_rgb[..., 0] = 0.022 + 0.025 * hair_str
    hair_rgb[..., 1] = 0.022 + 0.024 * hair_str
    hair_rgb[..., 2] = 0.030 + 0.030 * hair_str
    hair_rgh = 0.26 + 0.14 * (1.0 - hair_str)
    mats["hair"] = make_pbr_material("Joro_Hair_Sumi", hair_rgb, hair_str * 0.6, hair_rgh, normal_strength=1.35)

    # 5. Glossy Obsidian-Crimson Spider Chitin (mirror-dark armor with Edo gold-vermilion hourglass/chrysanthemum markings)
    ch_n = fbm2d(u, v, octaves=5, freq=8.0, seed=5.5)
    plate_band = np.sin(v * math.pi * 10.0) * 0.5 + 0.5
    # Crimson-gold Edo woodblock hourglass/kamon accent down dorsal center (u near 0.25/0.75 or 0.5)
    du = np.minimum(np.abs(u - 0.5), 1.0 - np.abs(u - 0.5))
    hg = np.exp(-(du * du) / (0.0018 + 0.008 * ((v - 0.5) ** 2))) * np.exp(-((v - 0.5) ** 2) / 0.08)
    rim_red = np.clip((1.0 - plate_band) * 1.4 - 0.5, 0.0, 1.0)
    ch_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    ch_rgb[..., 0] = 0.038 + 0.04 * ch_n + 0.56 * hg + 0.14 * rim_red
    ch_rgb[..., 1] = 0.028 + 0.02 * ch_n + 0.08 * hg + 0.02 * rim_red
    ch_rgb[..., 2] = 0.042 + 0.03 * ch_n + 0.04 * hg + 0.03 * rim_red
    ch_h = plate_band * 0.55 + ch_n * 0.35 + hg * 0.25
    ch_rgh = 0.16 + 0.14 * ch_n - 0.04 * plate_band
    mats["chitin"] = make_pbr_material("Joro_Spider_Chitin", ch_rgb, ch_h, ch_rgh, metallic=0.18, normal_strength=1.45)

    # 6. Crimson Silk Hairband & Lacquer Kanzashi Tassels
    mats["crimson_tassel"] = make_pbr_material(
        "Joro_Crimson_Tassel",
        np.broadcast_to(np.array([0.66, 0.04, 0.07], dtype=np.float32), (TEX_SIZE, TEX_SIZE, 3)).copy(),
        silk_weave * 0.25,
        np.full((TEX_SIZE, TEX_SIZE), 0.38, dtype=np.float32),
        normal_strength=0.6,
    )

    # 7. Burnished Gold Kanzashi & Trim
    g_n = fbm2d(u, v, octaves=4, freq=12.0, seed=6.8)
    gold_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    gold_rgb[..., 0] = 0.80 + 0.15 * g_n
    gold_rgb[..., 1] = 0.58 + 0.14 * g_n
    gold_rgb[..., 2] = 0.16 + 0.08 * g_n
    mats["gold"] = make_pbr_material("Joro_Kanzashi_Gold", gold_rgb, g_n * 0.3, 0.22 + 0.10 * g_n, metallic=0.86, normal_strength=0.9)

    # 8. Shamisen Rosewood & Parchment Drum Skin
    wood_g = np.sin(v * 90.0 + fbm2d(u, v, octaves=3, freq=6.0, seed=7.2) * 4.0) * 0.5 + 0.5
    swood_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    swood_rgb[..., 0] = 0.22 + 0.12 * wood_g
    swood_rgb[..., 1] = 0.11 + 0.06 * wood_g
    swood_rgb[..., 2] = 0.06 + 0.03 * wood_g
    mats["shamisen_wood"] = make_pbr_material("Joro_Shamisen_Wood", swood_rgb, wood_g * 0.4, 0.34 + 0.12 * wood_g, normal_strength=0.9)

    parch_n = fbm2d(u, v, octaves=4, freq=14.0, seed=8.1)
    parch_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    parch_rgb[..., 0] = 0.78 + 0.08 * parch_n
    parch_rgb[..., 1] = 0.72 + 0.07 * parch_n
    parch_rgb[..., 2] = 0.62 + 0.06 * parch_n
    mats["shamisen_skin"] = make_pbr_material("Joro_Shamisen_Skin", parch_rgb, parch_n * 0.2, 0.58 + 0.12 * parch_n, normal_strength=0.5)

    # 9. Blood-Red Lips & Piercing Demoness Eyes + Extra Spider Eyes
    mats["lips"] = make_pbr_material(
        "Joro_Blood_Lips",
        np.broadcast_to(np.array([0.48, 0.025, 0.04], dtype=np.float32), (TEX_SIZE, TEX_SIZE, 3)).copy(),
        None,
        np.full((TEX_SIZE, TEX_SIZE), 0.22, dtype=np.float32),
        normal_strength=0.0,
    )
    mats["eye_crimson"] = make_pbr_material(
        "Joro_Eye_Crimson",
        np.broadcast_to(np.array([0.85, 0.04, 0.05], dtype=np.float32), (TEX_SIZE, TEX_SIZE, 3)).copy(),
        None,
        np.full((TEX_SIZE, TEX_SIZE), 0.12, dtype=np.float32),
        emission_rgb=(0.95, 0.07, 0.06),
        emission_strength=1.8,
        normal_strength=0.0,
    )
    mats["spider_eye"] = make_pbr_material(
        "Joro_Spider_Eye",
        np.broadcast_to(np.array([0.28, 0.015, 0.025], dtype=np.float32), (TEX_SIZE, TEX_SIZE, 3)).copy(),
        None,
        np.full((TEX_SIZE, TEX_SIZE), 0.08, dtype=np.float32),
        emission_rgb=(0.55, 0.02, 0.03),
        emission_strength=1.1,
        normal_strength=0.0,
    )
    mats["spinneret_violet"] = make_pbr_material(
        "Joro_Spinneret_Violet",
        np.broadcast_to(np.array([0.52, 0.26, 0.85], dtype=np.float32), (TEX_SIZE, TEX_SIZE, 3)).copy(),
        None,
        np.full((TEX_SIZE, TEX_SIZE), 0.20, dtype=np.float32),
        emission_rgb=(0.68, 0.36, 1.0),
        emission_strength=2.0,
        normal_strength=0.0,
    )
    return mats


def generate_suuiba_materials() -> dict[str, bpy.types.Material]:
    """Generate 1024x1024 striated flayed crimson sinew, wet blood-sheen, dark ossified bone, silver hair & tattered hemp PBR materials."""
    u, v = build_uv_grid(TEX_SIZE)
    mats: dict[str, bpy.types.Material] = {}

    # 1. Striated Flayed Crimson Muscle Sinew & Wet Blood-Sheen (organic diagonal muscle fascia, zero stripes!)
    turb = fbm2d(u, v, octaves=5, freq=10.0, seed=21.1)
    fine_fiber = np.sin(u * 160.0 + v * 110.0 + turb * 11.0) * 0.5 + 0.5
    bundle = fbm2d(u * 2.5, v * 1.2, octaves=4, freq=7.0, seed=21.8)
    blood_pool = np.clip((fbm2d(u * 1.6, v * 1.6, octaves=4, freq=6.0, seed=22.4) - 0.50) * 2.4, 0.0, 1.0)

    sinew_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    sinew_rgb[..., 0] = 0.24 + 0.16 * bundle + 0.06 * fine_fiber + 0.14 * blood_pool
    sinew_rgb[..., 1] = 0.024 + 0.028 * bundle + 0.010 * fine_fiber + 0.012 * blood_pool
    sinew_rgb[..., 2] = 0.022 + 0.020 * bundle + 0.008 * fine_fiber + 0.014 * blood_pool
    sinew_h = fine_fiber * 0.35 + bundle * 0.45 + turb * 0.20
    sinew_rgh = 0.32 - 0.16 * blood_pool - 0.05 * fine_fiber
    mats["sinew"] = make_pbr_material("Suuiba_Flayed_Sinew", sinew_rgb, sinew_h, sinew_rgh, metallic=0.04, normal_strength=1.35)

    # 2. Dark Ossified Crimson-Obsidian Bone (sternum crest, knee guards, horns, elbow blade-spines, claws)
    bone_n = fbm2d(u, v, octaves=4, freq=10.0, seed=23.7)
    ridge = np.sin(v * math.pi * 16.0 + bone_n * 2.5) * 0.5 + 0.5
    # Deep ruby-obsidian base with subtle crimson blood-edge sheen along blade tip (v -> 1)
    edge_blood = np.clip((v - 0.55) * 2.1, 0.0, 1.0)
    bone_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    bone_rgb[..., 0] = 0.16 + 0.14 * bone_n + 0.24 * edge_blood + 0.06 * ridge
    bone_rgb[..., 1] = 0.035 + 0.03 * bone_n + 0.02 * ridge
    bone_rgb[..., 2] = 0.035 + 0.03 * bone_n + 0.025 * ridge
    bone_h = ridge * 0.5 + bone_n * 0.4
    bone_rgh = 0.24 + 0.14 * (1.0 - ridge) - 0.08 * edge_blood
    mats["crimson_bone"] = make_pbr_material("Suuiba_Crimson_Bone", bone_rgb, bone_h, bone_rgh, metallic=0.26, normal_strength=1.45)

    # 3. Wind-Swept Silver-White Wild Hair (fine crisp strands with dark smoky roots)
    hair_str = np.sin(u * 340.0 + fbm2d(u, v, octaves=3, freq=9.0, seed=24.3) * 6.0) * 0.5 + 0.5
    root_dark = np.clip(v * 2.2, 0.25, 1.0)
    shair_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    val = (0.58 + 0.26 * hair_str) * root_dark
    shair_rgb[..., 0] = val * 0.96
    shair_rgb[..., 1] = val * 0.97
    shair_rgb[..., 2] = val * 1.02
    mats["silver_hair"] = make_pbr_material("Suuiba_Silver_Hair", shair_rgb, hair_str * 0.65, 0.42 + 0.16 * (1.0 - hair_str), normal_strength=1.3)

    # 4. Weathered Tattered Tan-Hemp Cloth & Twisted Rope Cords (fine woven linen, zero grid squares!)
    weave_u = np.sin(u * 460.0) * 0.5 + 0.5
    weave_v = np.sin(v * 460.0) * 0.5 + 0.5
    burlap = (weave_u * 0.5 + weave_v * 0.5)
    grime = fbm2d(u, v, octaves=5, freq=8.0, seed=25.9)
    cloth_fold = np.sin(u * 26.0 + grime * 3.0) * 0.5 + 0.5
    hem_stain = np.clip((v - 0.72) * 3.2, 0.0, 1.0)
    hemp_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    hemp_rgb[..., 0] = (0.34 + 0.06 * burlap + 0.10 * grime + 0.06 * cloth_fold) * (1.0 - 0.42 * hem_stain) + 0.12 * hem_stain
    hemp_rgb[..., 1] = (0.27 + 0.05 * burlap + 0.08 * grime + 0.05 * cloth_fold) * (1.0 - 0.52 * hem_stain)
    hemp_rgb[..., 2] = (0.19 + 0.03 * burlap + 0.06 * grime + 0.04 * cloth_fold) * (1.0 - 0.58 * hem_stain)
    mats["hemp"] = make_pbr_material("Suuiba_Tattered_Hemp", hemp_rgb, burlap * 0.45 + grime * 0.35 + cloth_fold * 0.20, 0.78 + 0.14 * grime, normal_strength=1.35)

    # 5. Dark Iron-Bone Talisman Weights
    ir_n = fbm2d(u, v, octaves=4, freq=12.0, seed=26.5)
    ir_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    ir_rgb[..., 0] = 0.075 + 0.055 * ir_n
    ir_rgb[..., 1] = 0.070 + 0.050 * ir_n
    ir_rgb[..., 2] = 0.078 + 0.055 * ir_n
    mats["iron_talisman"] = make_pbr_material("Suuiba_Iron_Talisman", ir_rgb, ir_n * 0.6, 0.38 + 0.16 * (1.0 - ir_n), metallic=0.84, normal_strength=1.3)

    # 6. Deep-Set Glaring Crimson-Amber Demon Eyes + Pale Bone Fangs
    mats["eye_glare"] = make_pbr_material(
        "Suuiba_Eye_Glare",
        np.broadcast_to(np.array([1.0, 0.34, 0.06], dtype=np.float32), (TEX_SIZE, TEX_SIZE, 3)).copy(),
        None,
        np.full((TEX_SIZE, TEX_SIZE), 0.10, dtype=np.float32),
        emission_rgb=(1.0, 0.30, 0.04),
        emission_strength=2.6,
        normal_strength=0.0,
    )
    fang_n = fbm2d(u, v, octaves=3, freq=10.0, seed=27.2)
    fang_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    fang_rgb[..., 0] = 0.72 + 0.14 * fang_n
    fang_rgb[..., 1] = 0.60 + 0.12 * fang_n
    fang_rgb[..., 2] = 0.48 + 0.10 * fang_n
    mats["fang_bone"] = make_pbr_material("Suuiba_Fang_Bone", fang_rgb, fang_n * 0.3, 0.36 + 0.14 * fang_n, normal_strength=0.8)
    return mats


# ==============================================================================
# 2. SCULPTURAL RIGGED BMESH BUILDER (MULTI-MESH SHARED ARMATURE)
# ==============================================================================

class RiggedMeshBuilder:
    """Builds multi-material sculpted geometry with exact smooth per-bone vertex weights."""

    def __init__(self, name: str):
        self.name = name
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")
        self.deform_layer = self.bm.verts.layers.deform.new()
        self.materials: list[bpy.types.Material] = []
        self.mat_map: dict[str, int] = {}
        self.vg_names: list[str] = []
        self.vg_map: dict[str, int] = {}

    def mat_index(self, mat: bpy.types.Material) -> int:
        if mat.name not in self.mat_map:
            self.mat_map[mat.name] = len(self.materials)
            self.materials.append(mat)
        return self.mat_map[mat.name]

    def vg_index(self, bone_name: str) -> int:
        if bone_name not in self.vg_map:
            self.vg_map[bone_name] = len(self.vg_names)
            self.vg_names.append(bone_name)
        return self.vg_map[bone_name]

    def set_weights(self, vert, weights_dict: dict[str, float]):
        d = vert[self.deform_layer]
        total = sum(w for w in weights_dict.values() if w > 1e-4)
        if total <= 1e-6:
            return
        for bname, w in weights_dict.items():
            if w > 1e-4:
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
                    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
                    for loop, uv in zip(f.loops, uvs):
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

    def add_sculpted_tube(
        self,
        centers,
        radii_x,
        radii_y,
        weights_list,
        mat,
        n_seg=10,
        profile_fn=None,
        cap_start=True,
        cap_end=True,
        uv_u_scale=1.0,
        uv_v_scale=1.0,
        closed_loop=False,
    ):
        n = len(centers)
        rings = []
        prev_right = Vector((1.0, 0.0, 0.0))

        for i in range(n):
            c = Vector(centers[i])
            if closed_loop:
                tang = (Vector(centers[(i + 1) % n]) - Vector(centers[(i - 1) % n])).normalized()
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
                scale_r, ox, oy = (1.0, 0.0, 0.0) if profile_fn is None else profile_fn(u_frac, th)
                lx = math.cos(th) * rx * scale_r + ox
                ly = math.sin(th) * ry * scale_r + oy
                pts.append(c + right * lx + fwd * ly)
            rings.append((pts, weights_list[i]))

        if closed_loop:
            rings.append((list(rings[0][0]), rings[0][1]))
            cap_start = False
            cap_end = False

        self.add_loft(rings, mat, cap_start=cap_start, cap_end=cap_end, uv_u_scale=uv_u_scale, uv_v_scale=uv_v_scale)

    def add_sculpted_ellipsoid(
        self,
        center,
        rx,
        ry,
        rz,
        weights,
        mat,
        n_seg=14,
        n_rings=9,
        rot_euler=(0.0, 0.0, 0.0),
        deform_fn=None,
    ):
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

    def add_beveled_slab(self, center, sx, sy, sz, rot_euler, weights, mat):
        """Crisp 8-vertex chamfered/beveled box with clean UVs (for shamisen body, bronze plates, ofuda)."""
        m_idx = self.mat_index(mat)
        rot_m = Euler(rot_euler, "XYZ").to_matrix()
        c = Vector(center)
        hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
        corners = [
            Vector((-hx, -hy, -hz)), Vector((hx, -hy, -hz)),
            Vector((hx, hy, -hz)), Vector((-hx, hy, -hz)),
            Vector((-hx, -hy, hz)), Vector((hx, -hy, hz)),
            Vector((hx, hy, hz)), Vector((-hx, hy, hz)),
        ]
        verts = []
        for p in corners:
            v = self.bm.verts.new(c + rot_m @ p)
            self.set_weights(v, weights)
            verts.append(v)
        faces_idx = [
            (0, 3, 2, 1), (4, 5, 6, 7),
            (0, 1, 5, 4), (1, 2, 6, 5),
            (2, 3, 7, 6), (3, 0, 4, 7),
        ]
        for fi in faces_idx:
            f = self.bm.faces.new([verts[i] for i in fi])
            f.material_index = m_idx
            f.smooth = False
            for loop, uv in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
                loop[self.uv_layer].uv = uv

    def add_curved_flame(self, base_pos, tangent_dir, radial_dir, length, width, curl_amp, weights, mat):
        """Sculpted sinuous Edo woodblock curling flame blade (diamond profile, sharp tip, zero primitive cones)."""
        t_ax = Vector(tangent_dir).normalized()
        r_ax = Vector(radial_dir)
        r_ax = (r_ax - t_ax * r_ax.dot(t_ax))
        if r_ax.length < 1e-4:
            r_ax = t_ax.cross(Vector((1, 0, 0)))
        r_ax.normalize()
        b_ax = t_ax.cross(r_ax).normalized()
        p0 = Vector(base_pos)

        steps = 7
        rings = []
        for i in range(steps + 1):
            u = i / steps
            # Sinuous Fudo Myo-o S-curl
            curl = math.sin(u * math.pi * 1.45) * curl_amp + (u ** 2.1) * curl_amp * 0.45
            side_w = width * math.sin(max(0.03, min(0.99, u)) ** 0.58 * math.pi) * (1.0 - 0.15 * u)
            if i == 0:
                side_w = width * 0.42
            elif i == steps:
                side_w = width * 0.03
            thick = side_w * 0.42
            center = p0 + r_ax * (u * length) + t_ax * curl
            pts = [
                center - b_ax * side_w,
                center + t_ax * thick,
                center + b_ax * side_w,
                center - t_ax * thick,
            ]
            rings.append((pts, weights))
        self.add_loft(rings, mat, cap_start=True, cap_end=True, uv_u_scale=1.0, uv_v_scale=1.0)

    def build_object(self, arm_obj, all_bone_names: list[str] | None = None):
        mesh = bpy.data.meshes.new(self.name)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(mesh)
        self.bm.free()

        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        for m in self.materials:
            obj.data.materials.append(m)

        # Preserve exact shared vertex group table across multi-part meshes if provided
        names_to_add = list(all_bone_names) if all_bone_names else list(self.vg_names)
        for vg_name in self.vg_names:
            if vg_name not in names_to_add:
                names_to_add.append(vg_name)
        # Keep index order matching self.vg_names for existing deform indices!
        for vg_name in self.vg_names:
            obj.vertex_groups.new(name=vg_name)
        for vg_name in names_to_add:
            if vg_name not in self.vg_map:
                obj.vertex_groups.new(name=vg_name)

        obj.parent = arm_obj
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj
        return obj


# ==============================================================================
# 3. ARMATURE & NLA ANIMATION ENGINE
# ==============================================================================

def create_armature(name: str, bone_specs):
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
        eb.roll = 0.0
        eb.use_deform = True
        if pname and pname in ebones:
            eb.parent = ebones[pname]
        ebones[bname] = eb

    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
    return arm_obj


def set_world_rot(pb, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    R = pb.bone.matrix_local.to_3x3()
    Mx = Matrix.Rotation(math.radians(rx_deg), 3, "X")
    My = Matrix.Rotation(math.radians(ry_deg), 3, "Y")
    Mz = Matrix.Rotation(math.radians(rz_deg), 3, "Z")
    M_w = Mz @ Mx @ My
    M_l = R.inverted() @ M_w @ R
    pb.rotation_euler = M_l.to_euler("XYZ")


def set_world_axis_angle(pb, axis_world: Vector, angle_rad: float):
    """Apply arbitrary continuous angle (including >180 deg) around a world axis without Euler wrapping."""
    R = pb.bone.matrix_local.to_3x3()
    axis_local = (R.inverted() @ axis_world.normalized()).normalized()
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = Quaternion(axis_local, angle_rad)


def set_world_loc(pb, wx=0.0, wy=0.0, wz=0.0):
    R = pb.bone.matrix_local.to_3x3()
    pb.location = R.inverted() @ Vector((wx, wy, wz))


def bake_action_to_nla(arm_obj, clip_name: str, num_frames: int, pose_fn, loop: bool = True, raw_phase_at_end: bool = False):
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()

    action = bpy.data.actions.new(name=clip_name)
    action.use_fake_user = True
    arm_obj.animation_data.action = action
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")

    def reset_bones():
        for pb in arm_obj.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)

    sample_frames = list(range(0, num_frames, 2))
    if sample_frames[-1] != num_frames:
        sample_frames.append(num_frames)

    for f in sample_frames:
        phase = (f / num_frames) if num_frames > 0 else 0.0
        if loop and f == num_frames and not raw_phase_at_end:
            phase = 0.0
        reset_bones()
        pose_fn(arm_obj.pose.bones, phase)
        for pb in arm_obj.pose.bones:
            if pb.rotation_mode == "QUATERNION":
                pb.keyframe_insert(data_path="rotation_quaternion", frame=f)
            else:
                pb.keyframe_insert(data_path="rotation_euler", frame=f)
            if pb.location.length > 1e-5 or pb.name in ("Root", "Pelvis", "HubHead"):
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


# ==============================================================================
# 4. MODEL 1: DEMON JOROGUMO (絡新婦) — 3 MESH GROUPS + 7 CLIPS
# ==============================================================================

def build_jorogumo():
    mats = generate_jorogumo_materials()

    # Grounding geometry reference:
    # Pelvis / waist hub: Z = 0.92m
    # Upper woman torso: Z = 0.92m -> 1.85m (crown + hairpins ~1.96m)
    # Maiden skirt: Z = 0.94m -> 0.00m (grounded cleanly!)
    # Towering spider scythe-legs: erupt behind shoulders -> arch up to Z ~2.28m!
    # 6 lower walking spider legs: span ~2.35m (X +/- 1.17m), tips cleanly at Z = 0.00m!
    bones = [
        ("Root", None, (0, 0, 0), (0, 0, 0.25)),
        ("Pelvis", "Root", (0, 0.02, 0.92), (0, 0.02, 1.04)),
        # Upper Demoness Torso & Head
        ("Spine", "Pelvis", (0, 0.01, 0.96), (0, 0.00, 1.24)),
        ("Chest", "Spine", (0, 0.00, 1.24), (0, -0.02, 1.48)),
        ("Neck", "Chest", (0, -0.02, 1.48), (0, -0.04, 1.60)),
        ("Head", "Neck", (0, -0.04, 1.60), (0, -0.05, 1.86)),
        # Arms (+X = Left, -X = Right)
        ("ShoulderL", "Chest", (0.08, 0.00, 1.42), (0.18, 0.00, 1.40)),
        ("UpperArmL", "ShoulderL", (0.18, 0.00, 1.40), (0.28, -0.04, 1.16)),
        ("ForearmL", "UpperArmL", (0.28, -0.04, 1.16), (0.20, -0.22, 1.26)),
        ("HandL", "ForearmL", (0.20, -0.22, 1.26), (0.18, -0.32, 1.32)),
        ("ShoulderR", "Chest", (-0.08, 0.00, 1.42), (-0.18, 0.00, 1.40)),
        ("UpperArmR", "ShoulderR", (-0.18, 0.00, 1.40), (-0.28, -0.05, 1.15)),
        ("ForearmR", "UpperArmR", (-0.28, -0.05, 1.15), (-0.14, -0.24, 1.06)),
        ("HandR", "ForearmR", (-0.14, -0.24, 1.06), (-0.05, -0.30, 1.04)),
        # Flowing Skirt Tail (for MaidenSkirt sway)
        ("SkirtFront", "Pelvis", (0, -0.08, 0.88), (0, -0.14, 0.25)),
        ("SkirtBack", "Pelvis", (0, 0.12, 0.88), (0, 0.24, 0.22)),
        # Spider Abdomen (in SpiderParts)
        ("Abdomen1", "Pelvis", (0, 0.14, 0.90), (0, 0.56, 1.08)),
        ("Abdomen2", "Abdomen1", (0, 0.56, 1.08), (0, 1.04, 1.18)),
        # 2 Giant Towering Dorsal Scythe-Legs (erupt behind shoulders!)
        ("SpLeg_TopL", "Chest", (0.16, 0.14, 1.34), (0.58, 0.28, 1.98)),
        ("SpLeg_TopL_Mid", "SpLeg_TopL", (0.58, 0.28, 1.98), (0.22, -0.02, 2.34)),
        ("SpLeg_TopL_Low", "SpLeg_TopL_Mid", (0.22, -0.02, 2.34), (-0.16, -0.44, 1.88)),
        ("SpLeg_TopR", "Chest", (-0.16, 0.14, 1.34), (-0.54, 0.24, 1.92)),
        ("SpLeg_TopR_Mid", "SpLeg_TopR", (-0.54, 0.24, 1.92), (-0.14, -0.06, 2.28)),
        ("SpLeg_TopR_Low", "SpLeg_TopR_Mid", (-0.14, -0.06, 2.28), (0.24, -0.46, 1.80)),
    ]

    # 6 Grounded Walking / Impaling Spider Legs (SpLeg_L1..3, SpLeg_R1..3)
    # Each leg arches HIGH upward from Pelvis (0.86) to knee apex (~1.15-1.26), then drops to Z = 0.0!
    leg_layouts = [
        ("SpLeg_L1", (0.14, -0.04, 0.86), (0.52, -0.42, 1.24), (0.84, -0.68, 0.72), (0.94, -0.78, 0.00)),
        ("SpLeg_L2", (0.18, 0.10, 0.84),  (0.68, 0.04, 1.22),  (1.06, 0.02, 0.66),  (1.17, 0.02, 0.00)),
        ("SpLeg_L3", (0.16, 0.24, 0.82),  (0.56, 0.56, 1.18),  (0.90, 0.82, 0.62),  (0.98, 0.94, 0.00)),
        ("SpLeg_R1", (-0.14, -0.04, 0.86), (-0.52, -0.42, 1.24), (-0.84, -0.68, 0.72), (-0.94, -0.78, 0.00)),
        ("SpLeg_R2", (-0.18, 0.10, 0.84),  (-0.68, 0.04, 1.22),  (-1.06, 0.02, 0.66),  (-1.17, 0.02, 0.00)),
        ("SpLeg_R3", (-0.16, 0.24, 0.82),  (-0.56, 0.56, 1.18),  (-0.90, 0.82, 0.62),  (-0.98, 0.94, 0.00)),
    ]
    for lname, hip, knee, shin, tip in leg_layouts:
        bones.append((lname, "Pelvis", hip, knee))
        bones.append((f"{lname}_Mid", lname, knee, shin))
        bones.append((f"{lname}_Low", f"{lname}_Mid", shin, tip))

    arm = create_armature("Jorogumo", bones)
    all_bone_names = [b[0] for b in bones]

    # ------------------------------------------------------------------
    # MESH 1: Jorogumo_Body (Always Visible Upper Demoness)
    # ------------------------------------------------------------------
    mb = RiggedMeshBuilder("Jorogumo_Body")

    # Torso & Off-Shoulder Kimono Bodice (from waist Z=0.86 up to collarbone Z=1.50)
    torso_rings = []
    torso_spec = [
        (0.84, 0.135, 0.105, {"Pelvis": 0.8, "Spine": 0.2}, mats["obi"]),
        (0.94, 0.118, 0.095, {"Pelvis": 0.3, "Spine": 0.7}, mats["obi"]),
        (1.06, 0.112, 0.092, {"Spine": 0.75, "Chest": 0.25}, mats["obi"]),
        (1.16, 0.138, 0.112, {"Spine": 0.25, "Chest": 0.75}, mats["kimono"]),
        (1.28, 0.162, 0.125, {"Chest": 1.0}, mats["kimono"]),
        (1.38, 0.175, 0.118, {"Chest": 0.92, "Neck": 0.08}, mats["kimono"]),
    ]
    # Build obi waist sash separately from kimono chest so material separation is sharp
    obi_rings = []
    for z, rx, ry, w, _ in torso_spec[:3]:
        pts = []
        for s in range(24):
            th = (s / 24) * math.pi * 2.0
            pts.append(Vector((math.cos(th) * rx, math.sin(th) * ry, z)))
        obi_rings.append((pts, w))
    mb.add_loft(obi_rings, mats["obi"], cap_start=True, cap_end=False)

    kim_rings = []
    for z, rx, ry, w, _ in torso_spec[2:]:
        pts = []
        for s in range(24):
            th = (s / 24) * math.pi * 2.0
            # V-neck plunge on front (-Y, sin(th) < 0)
            y_scale = 1.0
            z_off = 0.0
            if z > 1.32 and math.sin(th) < -0.25:
                z_off = -0.085 * (-math.sin(th))
            # Sculpted bust fullness
            bust = 0.025 * max(0.0, -math.sin(th)) * math.exp(-((z - 1.30) ** 2) / 0.004)
            pts.append(Vector((math.cos(th) * rx, math.sin(th) * (ry + bust) * y_scale, z + z_off)))
        kim_rings.append((pts, w))
    mb.add_loft(kim_rings, mats["kimono"], cap_start=False, cap_end=True)

    # Off-shoulder charcoal-black folded kimono collar lapel (V-shape framing pale decolletage)
    for side in (-1.0, 1.0):
        collar_pts = [
            Vector((0.00, -0.105, 1.27)),
            Vector((side * 0.09, -0.115, 1.34)),
            Vector((side * 0.17, -0.06, 1.41)),
            Vector((side * 0.16, 0.05, 1.43)),
            Vector((side * 0.07, 0.105, 1.44)),
            Vector((0.00, 0.11, 1.44)),
        ]
        mb.add_sculpted_tube(
            collar_pts,
            [0.022] * len(collar_pts),
            [0.015] * len(collar_pts),
            [{"Chest": 1.0}] * len(collar_pts),
            mats["obi"],
            n_seg=8,
        )

    # Ornate Back Obi Bow (matching traditional Edo silhouette)
    mb.add_sculpted_ellipsoid((0.0, 0.135, 1.02), 0.145, 0.055, 0.075, {"Pelvis": 0.4, "Spine": 0.6}, mats["obi"], n_seg=16, n_rings=8)
    mb.add_sculpted_ellipsoid((0.0, 0.155, 1.02), 0.045, 0.040, 0.045, {"Pelvis": 0.4, "Spine": 0.6}, mats["obi"], n_seg=10, n_rings=6)

    # Bare Pale Porcelain Upper Chest / Collarbones & Graceful Slender Neck
    neck_pts = [
        Vector((0.0, -0.03, 1.36)),
        Vector((0.0, -0.025, 1.43)),
        Vector((0.0, -0.032, 1.48)),
        Vector((0.0, -0.042, 1.54)),
        Vector((0.0, -0.048, 1.61)),
    ]
    mb.add_sculpted_tube(
        neck_pts,
        [0.125, 0.085, 0.042, 0.038, 0.042],
        [0.075, 0.056, 0.040, 0.036, 0.040],
        [{"Chest": 0.9, "Neck": 0.1}, {"Chest": 0.55, "Neck": 0.45}, {"Neck": 0.85, "Chest": 0.15}, {"Neck": 0.65, "Head": 0.35}, {"Head": 1.0}],
        mats["porcelain"],
        n_seg=16,
    )

    # Refined Pale Porcelain Noh-Beauty Head (high cheekbones, delicate nose, sharp chin)
    def face_deform(lx, ly, lz, u_frac, th):
        if ly < 0:  # Front face (-Y)
            if u_frac < 0.30:  # Tapered delicate chin
                t = (0.30 - u_frac) / 0.30
                lx *= (1.0 - 0.38 * t)
                ly *= (1.0 - 0.18 * t)
            if 0.35 < u_frac < 0.60 and abs(lx) > 0.03:
                ly -= 0.014
            if 0.32 < u_frac < 0.62 and abs(math.cos(th)) < 0.25:
                ly -= 0.026 * math.sin(((u_frac - 0.32) / 0.30) * math.pi * 0.7)
        return lx, ly, lz

    mb.add_sculpted_ellipsoid(
        (0.0, -0.052, 1.685),
        0.088, 0.104, 0.118,
        {"Head": 1.0},
        mats["porcelain"],
        n_seg=22, n_rings=15,
        deform_fn=face_deform,
    )

    # Piercing Glowing Crimson Demoness Eyes (pushed forward cleanly so they pop!) + Dark Lash Brows + Blood-Red Lips
    for side in (-1.0, 1.0):
        mb.add_sculpted_ellipsoid(
            (side * 0.034, -0.154, 1.694),
            0.018, 0.012, 0.012,
            {"Head": 1.0},
            mats["eye_crimson"],
            n_seg=10, n_rings=6,
            rot_euler=(0.0, side * -0.15, side * 0.22),
        )
        mb.add_sculpted_tube(
            [
                Vector((side * 0.014, -0.158, 1.704)),
                Vector((side * 0.036, -0.157, 1.710)),
                Vector((side * 0.057, -0.142, 1.706)),
            ],
            [0.004, 0.0055, 0.003],
            [0.004, 0.0055, 0.003],
            [{"Head": 1.0}] * 3,
            mats["hair"],
            n_seg=6,
        )
        mb.add_sculpted_tube(
            [
                Vector((side * 0.014, -0.156, 1.724)),
                Vector((side * 0.038, -0.151, 1.732)),
                Vector((side * 0.058, -0.134, 1.726)),
            ],
            [0.003, 0.0035, 0.002],
            [0.003, 0.0035, 0.002],
            [{"Head": 1.0}] * 3,
            mats["hair"],
            n_seg=6,
        )
    mb.add_sculpted_ellipsoid((0.0, -0.158, 1.635), 0.022, 0.009, 0.009, {"Head": 1.0}, mats["lips"], n_seg=10, n_rings=6)

    # Upswept Jet-Black Edo Coiffure (side puffs, high crown bun, crimson hairband, hairpins + red tassels, cascading locks!)
    mb.add_sculpted_ellipsoid((0.0, -0.025, 1.735), 0.100, 0.106, 0.106, {"Head": 1.0}, mats["hair"], n_seg=20, n_rings=10)
    for side in (-1.0, 1.0):
        mb.add_sculpted_ellipsoid((side * 0.088, -0.038, 1.745), 0.052, 0.068, 0.062, {"Head": 1.0}, mats["hair"], n_seg=14, n_rings=8)
    mb.add_sculpted_ellipsoid((0.0, 0.015, 1.865), 0.078, 0.072, 0.068, {"Head": 1.0}, mats["hair"], n_seg=18, n_rings=9)
    # Deep crimson fabric hairband across top front (exact match to reference art!)
    mb.add_sculpted_tube(
        [
            Vector((-0.075, -0.055, 1.80)),
            Vector((-0.040, -0.085, 1.84)),
            Vector((0.000, -0.095, 1.855)),
            Vector((0.040, -0.085, 1.84)),
            Vector((0.075, -0.055, 1.80)),
        ],
        [0.016, 0.020, 0.022, 0.020, 0.016],
        [0.010, 0.012, 0.012, 0.012, 0.010],
        [{"Head": 1.0}] * 5,
        mats["crimson_tassel"],
        n_seg=8,
    )
    # Long diagonal kanzashi hairpins + ornate gold floral rosettes + hanging red tassels!
    for pin_p0, pin_p1, tx_side in [
        (Vector((-0.14, -0.01, 1.74)), Vector((0.15, 0.03, 1.84)), 1.0),
        (Vector((0.14, -0.02, 1.73)), Vector((-0.15, 0.04, 1.85)), -1.0),
    ]:
        mb.add_sculpted_tube([pin_p0, pin_p1], [0.005, 0.004], [0.005, 0.004], [{"Head": 1.0}] * 2, mats["gold"], n_seg=8)
        mb.add_sculpted_ellipsoid(pin_p1, 0.016, 0.016, 0.012, {"Head": 1.0}, mats["gold"], n_seg=10, n_rings=5)
        mb.add_sculpted_ellipsoid(pin_p1 + Vector((0.0, -0.008, 0.0)), 0.009, 0.009, 0.009, {"Head": 1.0}, mats["crimson_tassel"], n_seg=8, n_rings=4)
        t_top = pin_p1
        mb.add_sculpted_tube(
            [t_top, t_top + Vector((tx_side * 0.01, 0.01, -0.05)), t_top + Vector((tx_side * 0.015, 0.015, -0.10)), t_top + Vector((tx_side * 0.02, 0.02, -0.15))],
            [0.006, 0.011, 0.010, 0.006],
            [0.006, 0.011, 0.010, 0.006],
            [{"Head": 1.0}, {"Head": 0.9, "Neck": 0.1}, {"Head": 0.85, "Neck": 0.15}, {"Head": 0.8, "Neck": 0.2}],
            mats["crimson_tassel"],
            n_seg=8,
        )
    # 9 Lush Cascading jet-black locks draping down her neck, shoulders & back
    for lock_pts in [
        [Vector((-0.07, -0.05, 1.72)), Vector((-0.08, -0.08, 1.58)), Vector((-0.07, -0.09, 1.44)), Vector((-0.09, -0.08, 1.33))],
        [Vector((0.07, -0.05, 1.72)), Vector((0.08, -0.08, 1.58)), Vector((0.08, -0.08, 1.43)), Vector((0.10, -0.06, 1.32))],
        [Vector((-0.09, -0.02, 1.72)), Vector((-0.11, -0.02, 1.56)), Vector((-0.12, 0.01, 1.40)), Vector((-0.13, 0.03, 1.24))],
        [Vector((0.09, -0.02, 1.72)), Vector((0.11, -0.02, 1.56)), Vector((0.12, 0.01, 1.40)), Vector((0.13, 0.03, 1.24))],
        [Vector((-0.05, 0.04, 1.74)), Vector((-0.09, 0.07, 1.56)), Vector((-0.11, 0.10, 1.36)), Vector((-0.12, 0.12, 1.16))],
        [Vector((0.05, 0.04, 1.74)), Vector((0.09, 0.07, 1.56)), Vector((0.11, 0.10, 1.36)), Vector((0.12, 0.12, 1.16))],
        [Vector((-0.02, 0.05, 1.75)), Vector((-0.03, 0.09, 1.54)), Vector((-0.04, 0.12, 1.32)), Vector((-0.04, 0.14, 1.12))],
        [Vector((0.02, 0.05, 1.75)), Vector((0.03, 0.09, 1.54)), Vector((0.04, 0.12, 1.32)), Vector((0.04, 0.14, 1.12))],
        [Vector((0.00, 0.05, 1.75)), Vector((0.00, 0.10, 1.54)), Vector((0.01, 0.13, 1.30)), Vector((0.00, 0.15, 1.10))],
    ]:
        mb.add_sculpted_tube(
            lock_pts,
            [0.026, 0.022, 0.016, 0.005],
            [0.018, 0.015, 0.011, 0.004],
            [{"Head": 1.0}, {"Head": 0.7, "Neck": 0.3}, {"Neck": 0.5, "Chest": 0.5}, {"Chest": 1.0}],
            mats["hair"],
            n_seg=8,
        )

    # Pale Porcelain Bare Shoulders, Arms, Billowing Furisode Sleeves & Slender Hands
    arm_specs = [
        ("L", 1.0, Vector((0.16, 0.00, 1.40)), Vector((0.28, -0.04, 1.16)), Vector((0.20, -0.22, 1.26)), Vector((0.18, -0.32, 1.32))),
        ("R", -1.0, Vector((-0.16, 0.00, 1.40)), Vector((-0.28, -0.05, 1.15)), Vector((-0.14, -0.24, 1.06)), Vector((-0.05, -0.30, 1.04))),
    ]
    for side_tag, sx, sh_p, elb_p, wri_p, hand_p in arm_specs:
        # Tuck pale shoulder cleanly under kimono collar/sleeve edge
        mb.add_sculpted_ellipsoid(sh_p + Vector((0.0, 0.0, -0.015)), 0.040, 0.038, 0.038, {f"Shoulder{side_tag}": 0.6, f"UpperArm{side_tag}": 0.4}, mats["porcelain"], n_seg=12, n_rings=8)
        sleeve_pts = [
            sh_p + Vector((sx * 0.02, 0.01, -0.02)),
            sh_p.lerp(elb_p, 0.35) + Vector((sx * 0.02, 0.02, -0.04)),
            sh_p.lerp(elb_p, 0.70) + Vector((sx * 0.02, 0.025, -0.06)),
            elb_p + Vector((sx * 0.01, 0.03, -0.08)),
            elb_p.lerp(wri_p, 0.35) + Vector((0.0, 0.02, -0.07)),
            elb_p.lerp(wri_p, 0.70) + Vector((0.0, 0.015, -0.04)),
            wri_p + Vector((0.0, 0.02, -0.01)),
        ]
        mb.add_sculpted_tube(
            sleeve_pts,
            [0.058, 0.075, 0.095, 0.118, 0.102, 0.078, 0.055],
            [0.062, 0.082, 0.108, 0.138, 0.118, 0.088, 0.058],
            [
                {f"UpperArm{side_tag}": 0.85, "Chest": 0.15},
                {f"UpperArm{side_tag}": 0.90, "Chest": 0.10},
                {f"UpperArm{side_tag}": 0.80, f"Forearm{side_tag}": 0.20},
                {f"UpperArm{side_tag}": 0.45, f"Forearm{side_tag}": 0.55},
                {f"Forearm{side_tag}": 0.75, f"UpperArm{side_tag}": 0.25},
                {f"Forearm{side_tag}": 0.90, f"Hand{side_tag}": 0.10},
                {f"Forearm{side_tag}": 0.85, f"Hand{side_tag}": 0.15},
            ],
            mats["kimono"],
            n_seg=14,
        )
        mb.add_sculpted_tube(
            [elb_p, elb_p.lerp(wri_p, 0.5), wri_p],
            [0.036, 0.030, 0.024],
            [0.034, 0.028, 0.022],
            [{f"UpperArm{side_tag}": 0.3, f"Forearm{side_tag}": 0.7}, {f"Forearm{side_tag}": 1.0}, {f"Forearm{side_tag}": 0.7, f"Hand{side_tag}": 0.3}],
            mats["porcelain"],
            n_seg=10,
        )
        palm_c = wri_p.lerp(hand_p, 0.45)
        mb.add_sculpted_ellipsoid(palm_c, 0.026, 0.018, 0.034, {f"Hand{side_tag}": 1.0}, mats["porcelain"], n_seg=10, n_rings=6)
        f_dir = (hand_p - wri_p).normalized()
        for fi in range(4):
            off_lat = (fi - 1.5) * 0.013
            f0 = hand_p + Vector((off_lat * sx * 0.5, 0.0, off_lat * 0.6))
            f1 = f0 + f_dir * 0.035 + Vector((0.0, -0.012, -0.008))
            f2 = f1 + f_dir * 0.026 + Vector((0.0, -0.006, -0.014))
            mb.add_sculpted_tube([f0, f1, f2], [0.006, 0.005, 0.002], [0.006, 0.005, 0.002], [{f"Hand{side_tag}": 1.0}] * 3, mats["porcelain"], n_seg=6)

    body_obj = mb.build_object(arm, all_bone_names)

    # ------------------------------------------------------------------
    # MESH 2: Jorogumo_MaidenSkirt (Kimono Skirt to Z=0 + Wooden Shamisen)
    # ------------------------------------------------------------------
    ms = RiggedMeshBuilder("Jorogumo_MaidenSkirt")

    # Flowing wine-crimson kimono skirt draping smoothly from waist (Z=0.90) down to Z=0.00!
    skirt_specs = [
        (0.90, 0.130, 0.105, 0.00, {"Pelvis": 1.0}),
        (0.80, 0.175, 0.145, 0.015, {"Pelvis": 0.75, "SkirtFront": 0.15, "SkirtBack": 0.10}),
        (0.68, 0.228, 0.192, 0.032, {"Pelvis": 0.45, "SkirtFront": 0.30, "SkirtBack": 0.25}),
        (0.56, 0.275, 0.235, 0.050, {"Pelvis": 0.25, "SkirtFront": 0.40, "SkirtBack": 0.35}),
        (0.44, 0.322, 0.275, 0.068, {"SkirtFront": 0.48, "SkirtBack": 0.52}),
        (0.32, 0.365, 0.310, 0.085, {"SkirtFront": 0.50, "SkirtBack": 0.50}),
        (0.20, 0.412, 0.345, 0.105, {"SkirtFront": 0.48, "SkirtBack": 0.52}),
        (0.10, 0.452, 0.378, 0.125, {"SkirtFront": 0.48, "SkirtBack": 0.52}),
        (0.00, 0.488, 0.408, 0.145, {"SkirtFront": 0.48, "SkirtBack": 0.52}),
    ]
    skirt_rings = []
    for z, rx, ry, back_trail, w in skirt_specs:
        pts = []
        for s in range(28):
            th = (s / 28) * math.pi * 2.0
            pleat = 1.0 + 0.048 * math.sin(th * 7.0 + z * 3.2)
            y_shift = back_trail * (0.4 + 0.6 * max(0.0, math.sin(th)))
            pts.append(Vector((math.cos(th) * rx * pleat, math.sin(th) * ry * pleat + y_shift, z)))
        skirt_rings.append((pts, w))
    ms.add_loft(skirt_rings, mats["kimono"], cap_start=True, cap_end=True, uv_u_scale=2.0, uv_v_scale=1.5)

    # Sculpted Wooden Japanese Shamisen held gracefully across her torso!
    sham_dir = (Vector((0.24, -0.21, 1.48)) - Vector((-0.11, -0.21, 1.00))).normalized()
    sham_rot = (0.12, math.radians(-36.0), 0.0)
    do_center = Vector((-0.09, -0.22, 1.02))
    ms.add_beveled_slab(do_center, 0.21, 0.075, 0.23, sham_rot, {"Chest": 0.4, "Spine": 0.6}, mats["shamisen_wood"])
    ms.add_beveled_slab(do_center + Vector((0.0, -0.036, 0.0)), 0.175, 0.012, 0.195, sham_rot, {"Chest": 0.4, "Spine": 0.6}, mats["shamisen_skin"])
    # Bridge (koma) + tailpiece (neo)
    ms.add_beveled_slab(do_center + Vector((-0.01, -0.045, -0.04)), 0.055, 0.012, 0.014, sham_rot, {"Spine": 0.6, "Chest": 0.4}, mats["shamisen_skin"])
    ms.add_beveled_slab(do_center - sham_dir * 0.10 + Vector((0.0, -0.040, 0.0)), 0.042, 0.015, 0.032, sham_rot, {"Spine": 0.6, "Chest": 0.4}, mats["crimson_tassel"])
    sao_pts = [
        do_center + sham_dir * 0.10,
        do_center + sham_dir * 0.28,
        do_center + sham_dir * 0.46,
        do_center + sham_dir * 0.62,
        do_center + sham_dir * 0.72 + Vector((0.04, 0.04, 0.05)),
    ]
    ms.add_sculpted_tube(
        sao_pts,
        [0.019, 0.017, 0.016, 0.015, 0.022],
        [0.014, 0.013, 0.013, 0.012, 0.018],
        [{"Chest": 0.7, "Spine": 0.3}, {"Chest": 0.9, "Spine": 0.1}, {"Chest": 1.0}, {"Chest": 1.0}, {"Chest": 1.0}],
        mats["shamisen_wood"],
        n_seg=10,
    )
    for pi in range(3):
        peg_base = sao_pts[3].lerp(sao_pts[4], 0.35 + pi * 0.28)
        ms.add_sculpted_tube(
            [peg_base, peg_base + Vector((-0.045, -0.025, 0.015))],
            [0.006, 0.003],
            [0.006, 0.003],
            [{"Chest": 1.0}, {"Chest": 1.0}],
            mats["shamisen_skin"],
            n_seg=6,
        )
        str_off = Vector(((pi - 1) * 0.008, -0.044, 0.0))
        ms.add_sculpted_tube(
            [do_center + str_off - sham_dir * 0.06, sao_pts[3] + str_off * 0.65],
            [0.0022, 0.0022],
            [0.0022, 0.0022],
            [{"Spine": 0.6, "Chest": 0.4}, {"Chest": 1.0}],
            mats["gold"],
            n_seg=5,
        )

    skirt_obj = ms.build_object(arm, all_bone_names)

    # ------------------------------------------------------------------
    # MESH 3: Jorogumo_SpiderParts (Abdomen + 8 Razor Legs + 4 Extra Eyes)
    # ------------------------------------------------------------------
    sp = RiggedMeshBuilder("Jorogumo_SpiderParts")

    # 4 Extra Dark-Crimson Spider Eyes on forehead above her eyebrows (exact match to artwork!)
    for side in (-1.0, 1.0):
        sp.add_sculpted_ellipsoid((side * 0.024, -0.148, 1.738), 0.008, 0.007, 0.010, {"Head": 1.0}, mats["spider_eye"], n_seg=10, n_rings=6)
        sp.add_sculpted_ellipsoid((side * 0.044, -0.140, 1.754), 0.006, 0.006, 0.008, {"Head": 1.0}, mats["spider_eye"], n_seg=10, n_rings=6)

    # Armored Cephalothorax Waist Hub (bridges waist under obi seamlessly into abdomen & 6 leg sockets)
    sp.add_sculpted_ellipsoid((0.0, 0.07, 0.85), 0.19, 0.22, 0.14, {"Pelvis": 1.0}, mats["chitin"], n_seg=20, n_rings=10)

    # Massive Glossy Segmented Obsidian Spider Abdomen erupting behind waist (+Y)
    abd_pts = [
        (0.0, 0.18, 0.88, 0.16, 0.14, {"Pelvis": 0.7, "Abdomen1": 0.3}),
        (0.0, 0.25, 0.92, 0.22, 0.19, {"Pelvis": 0.45, "Abdomen1": 0.55}),
        (0.0, 0.33, 0.97, 0.29, 0.25, {"Pelvis": 0.2, "Abdomen1": 0.8}),
        (0.0, 0.41, 1.02, 0.33, 0.29, {"Abdomen1": 0.95, "Abdomen2": 0.05}),
        (0.0, 0.50, 1.06, 0.37, 0.32, {"Abdomen1": 0.8, "Abdomen2": 0.2}),
        (0.0, 0.60, 1.10, 0.39, 0.33, {"Abdomen1": 0.55, "Abdomen2": 0.45}),
        (0.0, 0.70, 1.13, 0.38, 0.32, {"Abdomen1": 0.35, "Abdomen2": 0.65}),
        (0.0, 0.80, 1.15, 0.35, 0.30, {"Abdomen2": 1.0}),
        (0.0, 0.90, 1.15, 0.30, 0.25, {"Abdomen2": 1.0}),
        (0.0, 0.99, 1.14, 0.23, 0.19, {"Abdomen2": 1.0}),
        (0.0, 1.06, 1.13, 0.16, 0.14, {"Abdomen2": 1.0}),
        (0.0, 1.11, 1.12, 0.10, 0.09, {"Abdomen2": 1.0}),
    ]
    abd_rings = []
    for idx, (cx, cy, cz, rx, rz, w) in enumerate(abd_pts):
        ridge = 1.06 if idx % 2 == 1 else 0.95
        pts = []
        for s in range(24):
            th = (s / 24) * math.pi * 2.0
            pts.append(Vector((cx + math.cos(th) * rx * ridge, cy, cz + math.sin(th) * rz * ridge)))
        abd_rings.append((pts, w))
    sp.add_loft(abd_rings, mats["chitin"], cap_start=True, cap_end=True, uv_u_scale=1.5, uv_v_scale=1.5)

    # Dorsal Armor Ridge Spines along the spider abdomen
    for sy, sz, bw in [(0.38, 1.24, {"Abdomen1": 0.9, "Abdomen2": 0.1}), (0.56, 1.38, {"Abdomen1": 0.5, "Abdomen2": 0.5}), (0.76, 1.41, {"Abdomen2": 1.0})]:
        sp.add_sculpted_tube([Vector((0, sy, sz - 0.06)), Vector((0, sy + 0.04, sz + 0.04)), Vector((0, sy + 0.12, sz + 0.09))], [0.032, 0.024, 0.004], [0.018, 0.014, 0.003], [bw] * 3, mats["chitin"], n_seg=8)

    # Glowing Pale-Violet Cursed Silk Spinneret Tip + Radial Spinneret Prongs
    sp.add_sculpted_ellipsoid((0.0, 1.15, 1.11), 0.065, 0.065, 0.055, {"Abdomen2": 1.0}, mats["spinneret_violet"], n_seg=14, n_rings=8)
    for k in range(6):
        ang = (k / 6.0) * math.pi * 2.0 + 0.3
        p_a = Vector((math.cos(ang) * 0.04, 1.13, 1.11 + math.sin(ang) * 0.04))
        p_b = Vector((math.cos(ang) * 0.09, 1.24, 1.11 + math.sin(ang) * 0.09))
        sp.add_sculpted_tube([p_a, p_b], [0.018, 0.004], [0.018, 0.004], [{"Abdomen2": 1.0}] * 2, mats["chitin"], n_seg=8)

    # Helper to sculpt one razor-sharp articulated 3-segment spider leg
    def add_spider_leg(b_up: str, b_mid: str, b_low: str, hip: Vector, knee: Vector, shin: Vector, tip: Vector, scale_w: float = 1.0, dorsal_blade: bool = False):
        # Segment 1 (Femur: hip -> knee, 5 rings for smooth musculature/carapace curve)
        f_pts = [hip, hip.lerp(knee, 0.25), hip.lerp(knee, 0.50), hip.lerp(knee, 0.78), knee]
        sp.add_sculpted_tube(
            f_pts,
            [0.054 * scale_w, 0.048 * scale_w, 0.044 * scale_w, 0.040 * scale_w, 0.036 * scale_w],
            [0.060 * scale_w, 0.054 * scale_w, 0.050 * scale_w, 0.044 * scale_w, 0.038 * scale_w],
            [{"Pelvis": 0.4, b_up: 0.6}, {"Pelvis": 0.1, b_up: 0.9}, {b_up: 1.0}, {b_up: 0.85, b_mid: 0.15}, {b_up: 0.65, b_mid: 0.35}],
            mats["chitin"],
            n_seg=10,
        )
        # Joint band at knee
        sp.add_sculpted_ellipsoid(knee, 0.044 * scale_w, 0.044 * scale_w, 0.044 * scale_w, {b_up: 0.5, b_mid: 0.5}, mats["obi"], n_seg=12, n_rings=6)
        # Segment 2 (Tibia: knee -> shin, 5 rings)
        t_pts = [knee, knee.lerp(shin, 0.25), knee.lerp(shin, 0.50), knee.lerp(shin, 0.78), shin]
        sp.add_sculpted_tube(
            t_pts,
            [0.038 * scale_w, 0.035 * scale_w, 0.032 * scale_w, 0.028 * scale_w, 0.024 * scale_w],
            [0.044 * scale_w, 0.040 * scale_w, 0.036 * scale_w, 0.031 * scale_w, 0.026 * scale_w],
            [{b_up: 0.3, b_mid: 0.7}, {b_up: 0.1, b_mid: 0.9}, {b_mid: 1.0}, {b_mid: 0.85, b_low: 0.15}, {b_mid: 0.6, b_low: 0.4}],
            mats["chitin"],
            n_seg=10,
        )
        # Joint band at shin
        sp.add_sculpted_ellipsoid(shin, 0.030 * scale_w, 0.030 * scale_w, 0.030 * scale_w, {b_mid: 0.5, b_low: 0.5}, mats["obi"], n_seg=10, n_rings=6)
        # Segment 3 (Tarsus Razor Scythe Claw: shin -> tip, 5 rings)
        c_pts = [shin, shin.lerp(tip, 0.25), shin.lerp(tip, 0.52), shin.lerp(tip, 0.80), tip]
        sp.add_sculpted_tube(
            c_pts,
            [0.025 * scale_w, 0.023 * scale_w, 0.019 * scale_w, 0.011 * scale_w, 0.003],
            [0.030 * scale_w, 0.027 * scale_w, 0.024 * scale_w, 0.015 * scale_w, 0.003],
            [{b_mid: 0.25, b_low: 0.75}, {b_low: 1.0}, {b_low: 1.0}, {b_low: 1.0}, {b_low: 1.0}],
            mats["chitin"],
            n_seg=10,
        )
        # Sharp chitin spurs at knee apex & mid-tibia for menacing silhouette
        spur_tip = knee + (knee - hip).normalized() * (0.10 * scale_w) + Vector((0, 0, 0.055))
        sp.add_sculpted_tube([knee, knee.lerp(spur_tip, 0.5), spur_tip], [0.020 * scale_w, 0.012 * scale_w, 0.003], [0.020 * scale_w, 0.012 * scale_w, 0.003], [{b_up: 0.5, b_mid: 0.5}, {b_mid: 1.0}, {b_mid: 1.0}], mats["chitin"], n_seg=6)
        t_mid = knee.lerp(shin, 0.55)
        sp.add_sculpted_tube([t_mid, t_mid + (t_mid - knee).normalized() * 0.06 + Vector((0, 0.03, 0.03))], [0.014 * scale_w, 0.002], [0.014 * scale_w, 0.002], [{b_mid: 1.0}] * 2, mats["chitin"], n_seg=6)
        if dorsal_blade:
            mid_blade = shin.lerp(tip, 0.35) + Vector((0.0, 0.04, 0.05))
            sp.add_sculpted_tube([shin, mid_blade, shin.lerp(tip, 0.70), tip], [0.022, 0.032, 0.018, 0.003], [0.012, 0.016, 0.010, 0.003], [{b_low: 1.0}] * 4, mats["chitin"], n_seg=8)

    # Add the 6 Grounded Spider Legs
    for lname, hip, knee, shin, tip in leg_layouts:
        add_spider_leg(lname, f"{lname}_Mid", f"{lname}_Low", Vector(hip), Vector(knee), Vector(shin), Vector(tip), scale_w=1.0)

    # Add the 2 Giant Towering Dorsal Scythe-Legs arching high over her head/shoulders!
    add_spider_leg(
        "SpLeg_TopL", "SpLeg_TopL_Mid", "SpLeg_TopL_Low",
        Vector((0.16, 0.14, 1.34)), Vector((0.58, 0.28, 1.98)), Vector((0.22, -0.02, 2.34)), Vector((-0.16, -0.44, 1.88)),
        scale_w=1.18, dorsal_blade=True,
    )
    add_spider_leg(
        "SpLeg_TopR", "SpLeg_TopR_Mid", "SpLeg_TopR_Low",
        Vector((-0.16, 0.14, 1.34)), Vector((-0.54, 0.24, 1.92)), Vector((-0.14, -0.06, 2.28)), Vector((0.24, -0.46, 1.80)),
        scale_w=1.12, dorsal_blade=True,
    )

    spider_obj = sp.build_object(arm, all_bone_names)

    # ------------------------------------------------------------------
    # 7 EXPRESSIVE SKELETAL ANIMATIONS
    # ------------------------------------------------------------------
    def joro_idle(pb, t):
        s = math.sin(t * math.pi * 2.0)
        c = math.cos(t * math.pi * 2.0)
        set_world_loc(pb["Pelvis"], 0.0, 0.0, 0.018 * s)
        set_world_rot(pb["Spine"], 2.0 * s, 0.0, 3.0 * c)
        set_world_rot(pb["Chest"], 2.5 * c, 0.0, -2.5 * s)
        set_world_rot(pb["Head"], 3.0 * s - 2.0, 4.0 * c, 6.0 * s)
        # Arms gently poised near shamisen / subtle seductive sway
        set_world_rot(pb["UpperArmL"], 4.0 * s, 0.0, 0.0)
        set_world_rot(pb["ForearmL"], -5.0 * c, 0.0, 3.0 * s)
        set_world_rot(pb["UpperArmR"], -3.0 * s, 0.0, 0.0)
        set_world_rot(pb["ForearmR"], 4.0 * c, 0.0, -3.0 * s)
        # Abdomen gentle pulse
        set_world_rot(pb["Abdomen1"], 3.5 * s, 0.0, 2.0 * c)
        set_world_rot(pb["Abdomen2"], 4.0 * c, 0.0, -2.0 * s)
        # Towering scythe-legs breathing menace
        set_world_rot(pb["SpLeg_TopL"], 4.0 * s, -3.0 * c, 0.0)
        set_world_rot(pb["SpLeg_TopL_Mid"], -5.0 * s, 0.0, 0.0)
        set_world_rot(pb["SpLeg_TopR"], -4.0 * s, 3.0 * c, 0.0)
        set_world_rot(pb["SpLeg_TopR_Mid"], 5.0 * s, 0.0, 0.0)

    def joro_walk(pb, t):
        # Smooth tripod arachnid gait (A: L1, R2, L3 | B: R1, L2, R3) + graceful upper body glide
        ph = t * math.pi * 2.0
        s = math.sin(ph)
        c = math.cos(ph)
        set_world_loc(pb["Pelvis"], 0.0, 0.0, 0.03 * abs(s))
        set_world_rot(pb["Pelvis"], 2.0, 2.5 * s, 3.5 * c)
        set_world_rot(pb["Spine"], 3.0, 0.0, -4.0 * c)
        set_world_rot(pb["Head"], -3.0, 0.0, 4.0 * s)
        set_world_rot(pb["SkirtFront"], -6.0 * abs(s) - 3.0, 0.0, 3.0 * s)
        set_world_rot(pb["SkirtBack"], 8.0 * abs(c) + 4.0, 0.0, -3.0 * s)
        set_world_rot(pb["UpperArmL"], 6.0 * s, 0.0, 0.0)
        set_world_rot(pb["UpperArmR"], -6.0 * s, 0.0, 0.0)
        set_world_rot(pb["Abdomen1"], 4.0 * s, 0.0, -4.0 * c)
        set_world_rot(pb["SpLeg_TopL"], 6.0 * s, 0.0, 4.0 * c)
        set_world_rot(pb["SpLeg_TopR"], -6.0 * s, 0.0, -4.0 * c)

        tripod_a = [("SpLeg_L1", 1.0), ("SpLeg_R2", -1.0), ("SpLeg_L3", 1.0)]
        tripod_b = [("SpLeg_R1", -1.0), ("SpLeg_L2", 1.0), ("SpLeg_R3", -1.0)]
        for leg, side_sign in tripod_a:
            lift = max(0.0, math.sin(ph))
            swing = math.cos(ph)
            set_world_rot(pb[leg], -16.0 * lift, side_sign * 8.0 * lift, -14.0 * swing * side_sign)
            set_world_rot(pb[f"{leg}_Mid"], 22.0 * lift, 0.0, 0.0)
        for leg, side_sign in tripod_b:
            lift = max(0.0, math.sin(ph + math.pi))
            swing = math.cos(ph + math.pi)
            set_world_rot(pb[leg], -16.0 * lift, side_sign * 8.0 * lift, -14.0 * swing * side_sign)
            set_world_rot(pb[f"{leg}_Mid"], 22.0 * lift, 0.0, 0.0)

    def joro_run(pb, t):
        # Aggressive fast arachnid gallop leaning forward!
        ph = t * math.pi * 2.0
        s = math.sin(ph)
        c = math.cos(ph)
        set_world_loc(pb["Pelvis"], 0.0, -0.04, 0.05 * abs(s))
        set_world_rot(pb["Pelvis"], 10.0, 4.0 * s, 5.0 * c)
        set_world_rot(pb["Spine"], 14.0, 0.0, -5.0 * c)
        set_world_rot(pb["Chest"], 8.0, 0.0, 0.0)
        set_world_rot(pb["Head"], -18.0, 0.0, 4.0 * s)
        # Arms swept back like claws during spider rush
        set_world_rot(pb["UpperArmL"], -28.0 + 14.0 * s, 22.0, 15.0)
        set_world_rot(pb["ForearmL"], -18.0, 0.0, 0.0)
        set_world_rot(pb["UpperArmR"], -28.0 - 14.0 * s, -22.0, -15.0)
        set_world_rot(pb["ForearmR"], -18.0, 0.0, 0.0)
        # Towering scythes angled menacingly forward
        set_world_rot(pb["SpLeg_TopL"], 18.0 + 10.0 * s, 0.0, 0.0)
        set_world_rot(pb["SpLeg_TopL_Mid"], 12.0 * c, 0.0, 0.0)
        set_world_rot(pb["SpLeg_TopR"], 18.0 - 10.0 * s, 0.0, 0.0)
        set_world_rot(pb["SpLeg_TopR_Mid"], -12.0 * c, 0.0, 0.0)
        set_world_rot(pb["Abdomen1"], 8.0 * s, 0.0, -6.0 * c)

        for leg, side_sign, phase_off in [
            ("SpLeg_L1", 1.0, 0.0), ("SpLeg_R2", -1.0, 0.0), ("SpLeg_L3", 1.0, 0.0),
            ("SpLeg_R1", -1.0, math.pi), ("SpLeg_L2", 1.0, math.pi), ("SpLeg_R3", -1.0, math.pi),
        ]:
            lift = max(0.0, math.sin(ph + phase_off))
            swing = math.cos(ph + phase_off)
            set_world_rot(pb[leg], -26.0 * lift, side_sign * 14.0 * lift, -24.0 * swing * side_sign)
            set_world_rot(pb[f"{leg}_Mid"], 34.0 * lift, 0.0, 0.0)

    def joro_transform(pb, t):
        # Dramatic 0.75s metamorphosis: crouch -> violent upward burst -> throw head back & burst all 8 legs high!
        if t < 0.30:
            k = smootherstep(t / 0.30)
            set_world_loc(pb["Pelvis"], 0.0, 0.0, -0.14 * k)
            set_world_rot(pb["Spine"], 20.0 * k, 0.0, 0.0)
            set_world_rot(pb["Head"], 18.0 * k, 0.0, 0.0)
            set_world_rot(pb["UpperArmL"], 25.0 * k, -18.0 * k, 0.0)
            set_world_rot(pb["UpperArmR"], 25.0 * k, 18.0 * k, 0.0)
            for leg, ss in [("SpLeg_L1", 1), ("SpLeg_L2", 1), ("SpLeg_L3", 1), ("SpLeg_R1", -1), ("SpLeg_R2", -1), ("SpLeg_R3", -1)]:
                set_world_rot(pb[leg], 0.0, -18.0 * k * ss, 0.0)
        else:
            k = smootherstep((t - 0.30) / 0.70)
            arch = math.sin(min(1.0, k * 1.15) * math.pi * 0.65)
            set_world_loc(pb["Pelvis"], 0.0, 0.0, -0.14 * (1.0 - k) + 0.16 * arch)
            set_world_rot(pb["Spine"], 20.0 * (1.0 - k) - 22.0 * arch, 0.0, 0.0)
            set_world_rot(pb["Chest"], -16.0 * arch, 0.0, 0.0)
            set_world_rot(pb["Head"], -36.0 * arch, 0.0, 0.0)
            set_world_rot(pb["UpperArmL"], -15.0 * arch, 52.0 * arch, 26.0 * arch)
            set_world_rot(pb["ForearmL"], -35.0 * arch, 0.0, 0.0)
            set_world_rot(pb["UpperArmR"], -15.0 * arch, -52.0 * arch, -26.0 * arch)
            set_world_rot(pb["ForearmR"], -35.0 * arch, 0.0, 0.0)
            # Towering scythes flare dramatically upward & outward!
            set_world_rot(pb["SpLeg_TopL"], -28.0 * arch, 26.0 * arch, -18.0 * arch)
            set_world_rot(pb["SpLeg_TopL_Mid"], -24.0 * arch, 0.0, 0.0)
            set_world_rot(pb["SpLeg_TopR"], -28.0 * arch, -26.0 * arch, 18.0 * arch)
            set_world_rot(pb["SpLeg_TopR_Mid"], -24.0 * arch, 0.0, 0.0)
            set_world_rot(pb["Abdomen1"], -18.0 * arch, 0.0, 0.0)
            set_world_rot(pb["SpLeg_L1"], -38.0 * arch, 18.0 * arch, 12.0 * arch)
            set_world_rot(pb["SpLeg_R1"], -38.0 * arch, -18.0 * arch, -12.0 * arch)

    def joro_attack(pb, t):
        # Vicious multi-impale skewer strike: rear up on back legs -> violently thrust towering scythes & front legs forward!
        if t < 0.30:
            k = smootherstep(t / 0.30)
            set_world_loc(pb["Pelvis"], 0.0, 0.12 * k, 0.14 * k)
            set_world_rot(pb["Pelvis"], -18.0 * k, 0.0, 0.0)
            set_world_rot(pb["Spine"], -16.0 * k, 0.0, 0.0)
            set_world_rot(pb["Head"], -12.0 * k, 0.0, 0.0)
            set_world_rot(pb["SpLeg_TopL"], -32.0 * k, 18.0 * k, 0.0)
            set_world_rot(pb["SpLeg_TopL_Mid"], -22.0 * k, 0.0, 0.0)
            set_world_rot(pb["SpLeg_TopR"], -32.0 * k, -18.0 * k, 0.0)
            set_world_rot(pb["SpLeg_TopR_Mid"], -22.0 * k, 0.0, 0.0)
            set_world_rot(pb["SpLeg_L1"], -42.0 * k, 15.0 * k, 15.0 * k)
            set_world_rot(pb["SpLeg_R1"], -42.0 * k, -15.0 * k, -15.0 * k)
            set_world_rot(pb["UpperArmL"], 35.0 * k, 30.0 * k, 0.0)
            set_world_rot(pb["UpperArmR"], 35.0 * k, -30.0 * k, 0.0)
        elif t < 0.65:
            k = smootherstep((t - 0.30) / 0.35)
            # Violent multi-impale forward thrust!
            set_world_loc(pb["Pelvis"], 0.0, 0.12 - 0.36 * k, 0.14 * (1.0 - k))
            set_world_rot(pb["Pelvis"], -18.0 + 34.0 * k, 0.0, 0.0)
            set_world_rot(pb["Spine"], -16.0 + 34.0 * k, 0.0, 0.0)
            set_world_rot(pb["Head"], -12.0 + 10.0 * k, 0.0, 0.0)
            # Towering scythes flare outward & slam forward like twin impaling spears!
            set_world_rot(pb["SpLeg_TopL"], -32.0 + 78.0 * k, 18.0 + 20.0 * k, -16.0 * k)
            set_world_rot(pb["SpLeg_TopL_Mid"], -22.0 + 18.0 * k, 0.0, 0.0)
            set_world_rot(pb["SpLeg_TopL_Low"], 14.0 * k, 0.0, 0.0)
            set_world_rot(pb["SpLeg_TopR"], -32.0 + 74.0 * k, -18.0 - 20.0 * k, 16.0 * k)
            set_world_rot(pb["SpLeg_TopR_Mid"], -22.0 + 16.0 * k, 0.0, 0.0)
            set_world_rot(pb["SpLeg_TopR_Low"], 14.0 * k, 0.0, 0.0)
            # Front walking legs stab forward too
            set_world_rot(pb["SpLeg_L1"], -42.0 + 68.0 * k, 15.0 - 25.0 * k, 15.0 - 38.0 * k)
            set_world_rot(pb["SpLeg_L1_Mid"], 40.0 * k, 0.0, 0.0)
            set_world_rot(pb["SpLeg_R1"], -42.0 + 68.0 * k, -15.0 + 25.0 * k, -15.0 + 38.0 * k)
            set_world_rot(pb["SpLeg_R1_Mid"], 40.0 * k, 0.0, 0.0)
            set_world_rot(pb["UpperArmL"], 35.0 - 80.0 * k, 30.0, 0.0)
            set_world_rot(pb["UpperArmR"], 35.0 - 80.0 * k, -30.0, 0.0)
        else:
            k = smootherstep((t - 0.65) / 0.35)
            inv = 1.0 - k
            set_world_loc(pb["Pelvis"], 0.0, -0.24 * inv, 0.0)
            set_world_rot(pb["Pelvis"], 16.0 * inv, 0.0, 0.0)
            set_world_rot(pb["Spine"], 18.0 * inv, 0.0, 0.0)
            set_world_rot(pb["SpLeg_TopL"], 40.0 * inv, 32.0 * inv, 22.0 * inv)
            set_world_rot(pb["SpLeg_TopL_Mid"], 26.0 * inv, 0.0, 0.0)
            set_world_rot(pb["SpLeg_TopL_Low"], 38.0 * inv, 0.0, 0.0)
            set_world_rot(pb["SpLeg_TopR"], 36.0 * inv, -32.0 * inv, -22.0 * inv)
            set_world_rot(pb["SpLeg_TopR_Mid"], 22.0 * inv, 0.0, 0.0)
            set_world_rot(pb["SpLeg_TopR_Low"], 36.0 * inv, 0.0, 0.0)
            set_world_rot(pb["SpLeg_L1"], 26.0 * inv, -10.0 * inv, -23.0 * inv)
            set_world_rot(pb["SpLeg_L1_Mid"], 40.0 * inv, 0.0, 0.0)
            set_world_rot(pb["SpLeg_R1"], 26.0 * inv, 10.0 * inv, 23.0 * inv)
            set_world_rot(pb["SpLeg_R1_Mid"], 40.0 * inv, 0.0, 0.0)
            set_world_rot(pb["UpperArmL"], -45.0 * inv, 30.0 * inv, 0.0)
            set_world_rot(pb["UpperArmR"], -45.0 * inv, -30.0 * inv, 0.0)

    def joro_eat(pb, t):
        # Dedicated 1.2s looping corpse-devouring animation:
        # Crouches low over fallen prey, front spider legs hook/cradle victim inward,
        # torso & head jerk hungrily down twice per cycle tearing flesh!
        ph = t * math.pi * 2.0
        bite = (math.sin(ph * 2.0) * 0.5 + 0.5) ** 1.6
        sway = math.sin(ph)
        # Drop pelvis smoothly & pitch torso forward over ground prey without clipping floor!
        set_world_loc(pb["Pelvis"], 0.0, -0.10, -0.22 - 0.04 * bite)
        set_world_rot(pb["Pelvis"], 18.0 + 6.0 * bite, 0.0, 4.0 * sway)
        set_world_rot(pb["Spine"], 28.0 + 12.0 * bite, 0.0, -5.0 * sway)
        set_world_rot(pb["Chest"], 18.0 + 8.0 * bite, 0.0, 4.0 * sway)
        set_world_rot(pb["Head"], 14.0 + 14.0 * bite, 0.0, 8.0 * sway)
        # Clawed hands & arms reach down & pull inward over prey
        set_world_rot(pb["UpperArmL"], -42.0 - 12.0 * bite, 22.0, -16.0)
        set_world_rot(pb["ForearmL"], -28.0 + 10.0 * bite, 0.0, 0.0)
        set_world_rot(pb["UpperArmR"], -42.0 - 12.0 * bite, -22.0, 16.0)
        set_world_rot(pb["ForearmR"], -28.0 + 10.0 * bite, 0.0, 0.0)
        # Towering scythes hunch forward menacingly framing the feast
        set_world_rot(pb["SpLeg_TopL"], 24.0 + 10.0 * bite, 14.0, -14.0)
        set_world_rot(pb["SpLeg_TopL_Mid"], 22.0 + 8.0 * bite, 0.0, 0.0)
        set_world_rot(pb["SpLeg_TopR"], 24.0 + 10.0 * bite, -14.0, 14.0)
        set_world_rot(pb["SpLeg_TopR_Mid"], 22.0 + 8.0 * bite, 0.0, 0.0)
        # Front walking legs hook/cradle prey inward toward chest
        set_world_rot(pb["SpLeg_L1"], 12.0, -10.0, -28.0 - 12.0 * bite)
        set_world_rot(pb["SpLeg_L1_Mid"], 36.0, 0.0, 0.0)
        set_world_rot(pb["SpLeg_L1_Low"], 28.0, 0.0, 0.0)
        set_world_rot(pb["SpLeg_R1"], 12.0, 10.0, 28.0 + 12.0 * bite)
        set_world_rot(pb["SpLeg_R1_Mid"], 36.0, 0.0, 0.0)
        set_world_rot(pb["SpLeg_R1_Low"], 28.0, 0.0, 0.0)
        # Middle/rear legs splay low to ground supporting crouched crouch
        for leg, ss in [("SpLeg_L2", 1.0), ("SpLeg_L3", 1.0), ("SpLeg_R2", -1.0), ("SpLeg_R3", -1.0)]:
            set_world_rot(pb[leg], 0.0, -18.0 * ss, 0.0)
            set_world_rot(pb[f"{leg}_Mid"], 20.0, 0.0, 0.0)
        set_world_rot(pb["Abdomen1"], -14.0 + 5.0 * bite, 0.0, 4.0 * sway)

    def joro_death(pb, t):
        e = smootherstep(min(1.0, t * 1.15))
        twitch = math.sin(t * 20.0) * max(0.0, 1.0 - t * 1.4) * 8.0
        set_world_loc(pb["Pelvis"], 0.0, 0.12 * e, -0.58 * e)
        set_world_rot(pb["Pelvis"], 38.0 * e, 8.0 * e, 0.0)
        set_world_rot(pb["Spine"], 42.0 * e, 0.0, 10.0 * e)
        set_world_rot(pb["Head"], 28.0 * e, 18.0 * e, 0.0)
        set_world_rot(pb["UpperArmL"], -40.0 * e, 36.0 * e, 0.0)
        set_world_rot(pb["UpperArmR"], -40.0 * e, -36.0 * e, 0.0)
        set_world_rot(pb["Abdomen1"], -26.0 * e, 0.0, 0.0)
        set_world_rot(pb["SpLeg_TopL"], 62.0 * e, -20.0 * e, 0.0)
        set_world_rot(pb["SpLeg_TopL_Mid"], 55.0 * e, 0.0, 0.0)
        set_world_rot(pb["SpLeg_TopR"], 62.0 * e, 20.0 * e, 0.0)
        set_world_rot(pb["SpLeg_TopR_Mid"], 55.0 * e, 0.0, 0.0)
        # Curl all 6 walking legs sharply inward/underneath!
        for leg, ss in [("SpLeg_L1", 1), ("SpLeg_L2", 1), ("SpLeg_L3", 1), ("SpLeg_R1", -1), ("SpLeg_R2", -1), ("SpLeg_R3", -1)]:
            set_world_rot(pb[leg], 28.0 * e + twitch, -52.0 * e * ss, 0.0)
            set_world_rot(pb[f"{leg}_Mid"], 76.0 * e, 0.0, 0.0)
            set_world_rot(pb[f"{leg}_Low"], 45.0 * e, 0.0, 0.0)

    bake_action_to_nla(arm, "Idle", 56, joro_idle, loop=True)
    bake_action_to_nla(arm, "Walk", 32, joro_walk, loop=True)
    bake_action_to_nla(arm, "Run", 20, joro_run, loop=True)
    bake_action_to_nla(arm, "Transform", 18, joro_transform, loop=False)
    bake_action_to_nla(arm, "Attack", 17, joro_attack, loop=True)
    bake_action_to_nla(arm, "Eat", 29, joro_eat, loop=True)
    bake_action_to_nla(arm, "Death", 36, joro_death, loop=False)

    return arm, [body_obj, skirt_obj, spider_obj]


# ==============================================================================
# 5. MODEL 2: DEMON SUUIBA (吸牙) — BLOOD-MAGIC FLAYED PREDATOR DEMON
# ==============================================================================

def build_suuiba():
    mats = generate_suuiba_materials()

    # Grounding & Scale: ~2.35m tall (horns reach Z=2.40m), clawed feet cleanly at Z=0.00, facing -Y forward!
    bones = [
        ("Root", None, (0, 0, 0), (0, 0, 0.25)),
        ("Pelvis", "Root", (0, 0.00, 1.12), (0, 0.00, 1.24)),
        ("Spine", "Pelvis", (0, 0.00, 1.20), (0, -0.02, 1.48)),
        ("Chest", "Spine", (0, -0.02, 1.48), (0, -0.04, 1.78)),
        ("Neck", "Chest", (0, -0.04, 1.78), (0, -0.07, 1.89)),
        ("Head", "Neck", (0, -0.07, 1.89), (0, -0.08, 2.14)),
        ("Jaw", "Head", (0, -0.10, 1.92), (0, -0.20, 1.87)),
        # Arms (+X = Left, -X = Right) + Twin Towering Elbow Blade-Spines
        ("ShoulderL", "Chest", (0.14, -0.02, 1.72), (0.28, 0.00, 1.69)),
        ("UpperArmL", "ShoulderL", (0.28, 0.00, 1.69), (0.38, 0.03, 1.34)),
        ("ForearmL", "UpperArmL", (0.38, 0.03, 1.34), (0.42, -0.06, 0.96)),
        ("HandL", "ForearmL", (0.42, -0.06, 0.96), (0.43, -0.10, 0.78)),
        ("BladeL", "ForearmL", (0.39, 0.06, 1.34), (0.48, 0.14, 2.24)),
        ("ShoulderR", "Chest", (-0.14, -0.02, 1.72), (-0.28, 0.00, 1.69)),
        ("UpperArmR", "ShoulderR", (-0.28, 0.00, 1.69), (-0.38, 0.03, 1.34)),
        ("ForearmR", "UpperArmR", (-0.38, 0.03, 1.34), (-0.42, -0.06, 0.96)),
        ("HandR", "ForearmR", (-0.42, -0.06, 0.96), (-0.43, -0.10, 0.78)),
        ("BladeR", "ForearmR", (-0.39, 0.06, 1.34), (-0.48, 0.14, 2.24)),
        # Legs
        ("ThighL", "Pelvis", (0.13, 0.00, 1.10), (0.20, -0.02, 0.62)),
        ("ShinL", "ThighL", (0.20, -0.02, 0.62), (0.23, 0.04, 0.10)),
        ("FootL", "ShinL", (0.23, 0.04, 0.10), (0.27, -0.16, 0.02)),
        ("ThighR", "Pelvis", (-0.13, 0.00, 1.10), (-0.20, -0.02, 0.62)),
        ("ShinR", "ThighR", (-0.20, -0.02, 0.62), (-0.23, 0.04, 0.10)),
        ("FootR", "ShinR", (-0.23, 0.04, 0.10), (-0.27, -0.16, 0.02)),
        # Tattered Hemp Loincloth & Weighted Rope Talismans
        ("LoinclothF", "Pelvis", (0.00, -0.13, 1.10), (0.00, -0.15, 0.46)),
        ("LoinclothB", "Pelvis", (0.00, 0.13, 1.10), (0.00, 0.16, 0.48)),
        ("RopeL1", "Pelvis", (0.12, -0.14, 1.12), (0.14, -0.16, 0.34)),
        ("RopeL2", "Pelvis", (0.20, -0.12, 1.12), (0.22, -0.14, 0.68)),
        ("RopeR1", "Pelvis", (-0.12, -0.14, 1.12), (-0.14, -0.16, 0.34)),
        ("RopeR2", "Pelvis", (-0.20, -0.12, 1.12), (-0.22, -0.14, 0.68)),
        # Wild Silver Hair Locks
        ("HairL", "Head", (0.09, -0.04, 1.98), (0.26, 0.05, 1.64)),
        ("HairR", "Head", (-0.09, -0.04, 1.98), (-0.26, 0.05, 1.64)),
        ("HairB", "Head", (0.00, 0.04, 1.98), (0.00, 0.16, 1.58)),
    ]
    arm = create_armature("Suuiba", bones)
    mb = RiggedMeshBuilder("Suuiba_Mesh")

    # 1. Tall Lean Flayed Crimson Muscular Torso & Ribcage (10 rings x 28 segs)
    torso_pts = [
        (1.10, 0.155, 0.115, 0.00, {"Pelvis": 1.0}),
        (1.15, 0.145, 0.106, -0.005, {"Pelvis": 0.70, "Spine": 0.30}),
        (1.21, 0.140, 0.102, -0.010, {"Pelvis": 0.40, "Spine": 0.60}),
        (1.27, 0.146, 0.106, -0.013, {"Spine": 0.90, "Chest": 0.10}),
        (1.34, 0.158, 0.114, -0.018, {"Spine": 0.70, "Chest": 0.30}),
        (1.42, 0.188, 0.125, -0.024, {"Spine": 0.35, "Chest": 0.65}),
        (1.50, 0.222, 0.138, -0.030, {"Chest": 0.90, "Spine": 0.10}),
        (1.58, 0.248, 0.146, -0.036, {"Chest": 1.0}),
        (1.67, 0.258, 0.142, -0.040, {"Chest": 0.92, "Neck": 0.08}),
        (1.77, 0.170, 0.108, -0.045, {"Chest": 0.65, "Neck": 0.35}),
    ]
    t_rings = []
    for z, rx, ry, yc, w in torso_pts:
        pts = []
        for s in range(28):
            th = (s / 28) * math.pi * 2.0
            rib_wave = 1.0 + 0.055 * math.sin(th * 4.0)
            pec_bulge = 0.026 * max(0.0, -math.sin(th)) * math.exp(-((z - 1.60) ** 2) / 0.006)
            lat_flare = 0.024 * abs(math.cos(th)) * math.exp(-((z - 1.58) ** 2) / 0.008)
            pts.append(Vector((math.cos(th) * (rx + lat_flare) * rib_wave, yc + math.sin(th) * (ry + pec_bulge), z)))
        t_rings.append((pts, w))
    mb.add_loft(t_rings, mats["sinew"], cap_start=True, cap_end=True, uv_u_scale=1.5, uv_v_scale=1.5)

    # Exposed Flayed Pectoral Muscle Swirls, Serratus Rib Bundles & Trapezius Ridges
    for side in (-1.0, 1.0):
        mb.add_sculpted_tube(
            [
                Vector((side * 0.02, -0.145, 1.67)),
                Vector((side * 0.09, -0.150, 1.64)),
                Vector((side * 0.16, -0.140, 1.62)),
                Vector((side * 0.23, -0.095, 1.65)),
                Vector((side * 0.28, -0.020, 1.68)),
            ],
            [0.034, 0.046, 0.048, 0.042, 0.032],
            [0.022, 0.028, 0.030, 0.026, 0.024],
            [{"Chest": 1.0}, {"Chest": 1.0}, {"Chest": 1.0}, {"Chest": 0.7, f"Shoulder{'L' if side > 0 else 'R'}": 0.3}, {f"Shoulder{'L' if side > 0 else 'R'}": 1.0}],
            mats["sinew"],
            n_seg=12,
        )
        # 3 Lateral Serratus / Flayed Rib Tendon Strips per side
        for rz in (1.36, 1.44, 1.52):
            rw = {"Spine": 0.8, "Chest": 0.2} if rz < 1.42 else {"Chest": 0.85, "Spine": 0.15}
            mb.add_sculpted_tube(
                [
                    Vector((side * 0.08, 0.10, rz + 0.02)),
                    Vector((side * 0.18, 0.04, rz)),
                    Vector((side * 0.19, -0.05, rz - 0.02)),
                    Vector((side * 0.09, -0.12, rz - 0.03)),
                ],
                [0.018, 0.022, 0.020, 0.014],
                [0.012, 0.015, 0.014, 0.010],
                [rw] * 4,
                mats["sinew"],
                n_seg=8,
            )

    # Sinister Inverted-Triangle Ossified Crimson-Bone Sternum Crest (center chest/solar plexus, matching artwork!)
    stern_pts = [
        (0.00, -0.125, 1.52, 0.086, 0.024, {"Chest": 0.8, "Spine": 0.2}),
        (0.00, -0.135, 1.46, 0.092, 0.028, {"Chest": 0.6, "Spine": 0.4}),
        (0.00, -0.140, 1.40, 0.072, 0.028, {"Chest": 0.3, "Spine": 0.7}),
        (0.00, -0.132, 1.32, 0.045, 0.022, {"Spine": 1.0}),
        (0.00, -0.118, 1.22, 0.010, 0.012, {"Spine": 0.8, "Pelvis": 0.2}),
    ]
    s_rings = []
    for cx, cy, cz, sx, sy, w in stern_pts:
        pts = [
            Vector((cx - sx, cy, cz)), Vector((cx - sx * 0.4, cy - sy, cz)),
            Vector((cx, cy - sy * 1.15, cz)), Vector((cx + sx * 0.4, cy - sy, cz)),
            Vector((cx + sx, cy, cz)), Vector((cx, cy + sy * 0.5, cz)),
        ]
        s_rings.append((pts, w))
    mb.add_loft(s_rings, mats["crimson_bone"], cap_start=True, cap_end=True)

    # Dorsal Ossified Vertebrae Spines down the back
    for vz in [1.24, 1.32, 1.40, 1.48, 1.56, 1.64, 1.72, 1.78]:
        w_v = {"Spine": 1.0} if vz < 1.45 else {"Chest": 1.0}
        mb.add_sculpted_tube([Vector((0, 0.10, vz)), Vector((0, 0.14, vz + 0.008)), Vector((0, 0.175, vz + 0.018))], [0.022, 0.014, 0.003], [0.016, 0.010, 0.003], [w_v] * 3, mats["crimson_bone"], n_seg=8)

    # Sinewy Muscular Neck
    mb.add_sculpted_tube(
        [Vector((0, -0.04, 1.76)), Vector((0, -0.048, 1.80)), Vector((0, -0.056, 1.85)), Vector((0, -0.070, 1.91))],
        [0.074, 0.066, 0.062, 0.060],
        [0.070, 0.062, 0.060, 0.062],
        [{"Chest": 0.4, "Neck": 0.6}, {"Neck": 0.85, "Chest": 0.15}, {"Neck": 1.0}, {"Neck": 0.3, "Head": 0.7}],
        mats["sinew"],
        n_seg=16,
    )

    # 2. Gaunt Horned Crimson Demon Skull + Glaring Eyes + Exposed Fangs + Wild Silver Hair
    def skull_deform(lx, ly, lz, u_frac, th):
        if ly < 0:  # Gaunt hollowed demon skull face
            if 0.25 < u_frac < 0.50 and abs(lx) > 0.032:
                ly += 0.018
            if 0.54 < u_frac < 0.74:
                ly -= 0.026
            if 0.38 < u_frac < 0.58 and abs(math.cos(th)) < 0.22:
                ly -= 0.016
        return lx, ly, lz

    mb.add_sculpted_ellipsoid((0.0, -0.085, 1.99), 0.092, 0.114, 0.132, {"Head": 1.0}, mats["sinew"], n_seg=26, n_rings=18, deform_fn=skull_deform)
    # Brow crest armor & cheekbones
    for side in (-1.0, 1.0):
        mb.add_sculpted_tube(
            [Vector((side * 0.015, -0.20, 2.01)), Vector((side * 0.058, -0.185, 2.03)), Vector((side * 0.086, -0.13, 2.01))],
            [0.016, 0.020, 0.014], [0.014, 0.018, 0.012], [{"Head": 1.0}] * 3, mats["crimson_bone"], n_seg=8,
        )
        # Glaring Deep-Set Crimson-Amber Eyes
        mb.add_sculpted_ellipsoid((side * 0.036, -0.185, 1.995), 0.015, 0.012, 0.010, {"Head": 1.0}, mats["eye_glare"], n_seg=10, n_rings=6, rot_euler=(0, 0, side * 0.25))
        # Twin Tall Narrow Crimson-Obsidian Horns rising cleanly from brow (signature silhouette!)
        mb.add_sculpted_tube(
            [
                Vector((side * 0.048, -0.155, 2.07)),
                Vector((side * 0.058, -0.150, 2.13)),
                Vector((side * 0.068, -0.145, 2.19)),
                Vector((side * 0.080, -0.135, 2.26)),
                Vector((side * 0.092, -0.122, 2.33)),
                Vector((side * 0.106, -0.115, 2.40)),
            ],
            [0.024, 0.021, 0.018, 0.014, 0.009, 0.003],
            [0.026, 0.023, 0.019, 0.015, 0.010, 0.003],
            [{"Head": 1.0}] * 6,
            mats["crimson_bone"],
            n_seg=12,
        )

    # Articulated Skull Jaw + Exposed Grinning Fangs/Tusks
    mb.add_sculpted_ellipsoid((0.0, -0.135, 1.885), 0.056, 0.068, 0.042, {"Jaw": 1.0}, mats["sinew"], n_seg=16, n_rings=9)
    for ti in (-2, -1, 0, 1, 2):
        tx = ti * 0.018
        flen = 0.028 if abs(ti) == 2 else 0.018
        mb.add_sculpted_tube([Vector((tx, -0.192, 1.93)), Vector((tx, -0.195, 1.93 - flen))], [0.006, 0.0015], [0.006, 0.0015], [{"Head": 1.0}] * 2, mats["fang_bone"], n_seg=6)
        mb.add_sculpted_tube([Vector((tx, -0.188, 1.89)), Vector((tx, -0.192, 1.89 + flen * 0.9))], [0.006, 0.0015], [0.006, 0.0015], [{"Jaw": 1.0}] * 2, mats["fang_bone"], n_seg=6)

    # 17 Long Wind-Swept Silver-White Wild Hair strands draping organically over skull & shoulders!
    hair_strands = [
        ("HairL", [(0.06, -0.05, 2.06), (0.11, -0.04, 1.98), (0.14, -0.02, 1.86), (0.17, 0.02, 1.72), (0.21, 0.06, 1.56)]),
        ("HairL", [(0.07, -0.01, 2.06), (0.12, 0.02, 1.97), (0.16, 0.06, 1.84), (0.20, 0.10, 1.68), (0.24, 0.14, 1.52)]),
        ("HairL", [(0.06, -0.08, 2.01), (0.09, -0.09, 1.92), (0.11, -0.07, 1.80), (0.13, -0.05, 1.67), (0.16, -0.02, 1.54)]),
        ("HairL", [(0.08, 0.02, 2.03), (0.14, 0.06, 1.94), (0.20, 0.11, 1.82), (0.27, 0.14, 1.71), (0.34, 0.17, 1.61)]),
        ("HairL", [(0.05, -0.04, 2.04), (0.11, 0.00, 1.94), (0.17, 0.05, 1.80), (0.23, 0.09, 1.66), (0.29, 0.12, 1.54)]),
        ("HairL", [(0.07, 0.04, 2.00), (0.14, 0.09, 1.89), (0.21, 0.14, 1.76), (0.28, 0.18, 1.63), (0.35, 0.21, 1.52)]),
        ("HairR", [(-0.06, -0.05, 2.06), (-0.11, -0.04, 1.98), (-0.14, -0.02, 1.86), (-0.17, 0.02, 1.72), (-0.21, 0.06, 1.56)]),
        ("HairR", [(-0.07, -0.01, 2.06), (-0.12, 0.02, 1.97), (-0.16, 0.06, 1.84), (-0.20, 0.10, 1.68), (-0.24, 0.14, 1.52)]),
        ("HairR", [(-0.06, -0.08, 2.01), (-0.09, -0.09, 1.92), (-0.11, -0.07, 1.80), (-0.13, -0.05, 1.67), (-0.16, -0.02, 1.54)]),
        ("HairR", [(-0.08, 0.02, 2.03), (-0.14, 0.06, 1.94), (-0.20, 0.11, 1.82), (-0.27, 0.14, 1.71), (-0.34, 0.17, 1.61)]),
        ("HairR", [(-0.05, -0.04, 2.04), (-0.11, 0.00, 1.94), (-0.17, 0.05, 1.80), (-0.23, 0.09, 1.66), (-0.29, 0.12, 1.54)]),
        ("HairR", [(-0.07, 0.04, 2.00), (-0.14, 0.09, 1.89), (-0.21, 0.14, 1.76), (-0.28, 0.18, 1.63), (-0.35, 0.21, 1.52)]),
        ("HairB", [(0.00, 0.02, 2.06), (0.00, 0.07, 1.97), (0.00, 0.12, 1.85), (0.00, 0.17, 1.69), (0.00, 0.22, 1.52)]),
        ("HairB", [(0.04, 0.01, 2.05), (0.06, 0.06, 1.95), (0.08, 0.11, 1.82), (0.09, 0.16, 1.66), (0.10, 0.20, 1.48)]),
        ("HairB", [(-0.04, 0.01, 2.05), (-0.06, 0.06, 1.95), (-0.08, 0.11, 1.82), (-0.09, 0.16, 1.66), (-0.10, 0.20, 1.48)]),
        ("HairB", [(0.06, 0.03, 2.02), (0.10, 0.09, 1.90), (0.14, 0.14, 1.76), (0.17, 0.18, 1.62), (0.20, 0.22, 1.46)]),
        ("HairB", [(-0.06, 0.03, 2.02), (-0.10, 0.09, 1.90), (-0.14, 0.14, 1.76), (-0.17, 0.18, 1.62), (-0.20, 0.22, 1.46)]),
    ]
    for h_bone, h_pts in hair_strands:
        mb.add_sculpted_tube(
            [Vector(p) for p in h_pts],
            [0.022, 0.020, 0.016, 0.010, 0.002],
            [0.012, 0.011, 0.008, 0.005, 0.002],
            [{"Head": 0.9, h_bone: 0.1}, {"Head": 0.6, h_bone: 0.4}, {"Head": 0.25, h_bone: 0.75}, {h_bone: 1.0}, {h_bone: 1.0}],
            mats["silver_hair"],
            n_seg=10,
        )

    # 3. Long Muscular Arms + 4-Clawed Predator Hands + Twin Towering Elbow Blade-Spines!
    for side_tag, sx in [("L", 1.0), ("R", -1.0)]:
        sh_p = Vector((sx * 0.24, 0.00, 1.66))
        elb_p = Vector((sx * 0.38, 0.03, 1.34))
        wri_p = Vector((sx * 0.42, -0.06, 0.94))
        hand_p = Vector((sx * 0.425, -0.08, 0.89))

        mb.add_sculpted_ellipsoid(sh_p, 0.066, 0.066, 0.058, {f"Shoulder{side_tag}": 0.55, f"UpperArm{side_tag}": 0.45}, mats["sinew"], n_seg=18, n_rings=10, rot_euler=(0.0, sx * 0.32, 0.0))
        mb.add_sculpted_tube([sh_p + Vector((sx * 0.05, 0.02, -0.06)), sh_p + Vector((sx * 0.10, 0.04, -0.09)), sh_p + Vector((sx * 0.16, 0.06, -0.12))], [0.018, 0.011, 0.003], [0.018, 0.011, 0.003], [{f"UpperArm{side_tag}": 1.0}] * 3, mats["crimson_bone"], n_seg=8)

        ua_pts = [sh_p.lerp(elb_p, f) for f in (0.0, 0.16, 0.33, 0.50, 0.67, 0.84, 1.0)]
        mb.add_sculpted_tube(
            ua_pts,
            [0.068, 0.066, 0.062, 0.058, 0.054, 0.051, 0.050],
            [0.072, 0.070, 0.066, 0.062, 0.057, 0.054, 0.052],
            [{f"UpperArm{side_tag}": 1.0}, {f"UpperArm{side_tag}": 1.0}, {f"UpperArm{side_tag}": 1.0}, {f"UpperArm{side_tag}": 1.0}, {f"UpperArm{side_tag}": 0.85, f"Forearm{side_tag}": 0.15}, {f"UpperArm{side_tag}": 0.65, f"Forearm{side_tag}": 0.35}, {f"UpperArm{side_tag}": 0.45, f"Forearm{side_tag}": 0.55}],
            mats["sinew"],
            n_seg=16,
        )
        fa_pts = [elb_p.lerp(wri_p, f) for f in (0.0, 0.16, 0.33, 0.50, 0.67, 0.84, 1.0)]
        mb.add_sculpted_tube(
            fa_pts,
            [0.052, 0.056, 0.052, 0.046, 0.040, 0.036, 0.034],
            [0.056, 0.060, 0.056, 0.048, 0.042, 0.038, 0.036],
            [{f"Forearm{side_tag}": 0.6, f"UpperArm{side_tag}": 0.4}, {f"Forearm{side_tag}": 0.9, f"UpperArm{side_tag}": 0.1}, {f"Forearm{side_tag}": 1.0}, {f"Forearm{side_tag}": 1.0}, {f"Forearm{side_tag}": 0.9, f"Hand{side_tag}": 0.1}, {f"Forearm{side_tag}": 0.75, f"Hand{side_tag}": 0.25}, {f"Forearm{side_tag}": 0.50, f"Hand{side_tag}": 0.50}],
            mats["sinew"],
            n_seg=16,
        )

        # SIGNATURE SILHOUETTE: Twin Towering Crimson-Obsidian Elbow Blade-Spines (8 rings x 12 segs!)
        blade_pts = [
            elb_p + Vector((sx * 0.01, 0.04, -0.10)),
            elb_p + Vector((sx * 0.02, 0.045, -0.01)),
            elb_p + Vector((sx * 0.03, 0.05, 0.09)),
            elb_p + Vector((sx * 0.05, 0.06, 0.24)),
            elb_p + Vector((sx * 0.07, 0.07, 0.42)),
            elb_p + Vector((sx * 0.09, 0.09, 0.60)),
            elb_p + Vector((sx * 0.09, 0.12, 0.78)),
            elb_p + Vector((sx * 0.08, 0.14, 0.94)),
        ]
        mb.add_sculpted_tube(
            blade_pts,
            [0.022, 0.026, 0.028, 0.025, 0.021, 0.016, 0.010, 0.002],
            [0.048, 0.052, 0.055, 0.048, 0.040, 0.030, 0.018, 0.003],
            [{f"Forearm{side_tag}": 0.5, f"Blade{side_tag}": 0.5}] + [{f"Blade{side_tag}": 1.0}] * 7,
            mats["crimson_bone"],
            n_seg=12,
        )

        # Large Gnarled 4-Clawed Blood-Drenched Predator Hand (seamless wrist overlap!)
        mb.add_sculpted_ellipsoid(hand_p, 0.038, 0.044, 0.065, {f"Hand{side_tag}": 0.85, f"Forearm{side_tag}": 0.15}, mats["sinew"], n_seg=14, n_rings=8)
        for fi, f_off in enumerate([(-0.022, 0.0), (0.000, -0.012), (0.022, 0.0)]):
            c0 = hand_p + Vector((sx * 0.005, f_off[0] - 0.015, -0.048))
            c1 = c0 + Vector((-sx * 0.010, f_off[1] - 0.018, -0.036))
            c2 = c1 + Vector((-sx * 0.018, -0.016, -0.034))
            c3 = c2 + Vector((-sx * 0.026, -0.014, -0.028))
            mb.add_sculpted_tube([c0, c1, c2, c3], [0.010, 0.008, 0.005, 0.002], [0.010, 0.008, 0.005, 0.002], [{f"Hand{side_tag}": 1.0}] * 4, mats["crimson_bone"], n_seg=8)
        t0 = hand_p + Vector((-sx * 0.025, -0.032, -0.018))
        t1 = t0 + Vector((-sx * 0.018, -0.018, -0.026))
        t2 = t1 + Vector((-sx * 0.014, -0.014, -0.024))
        t3 = t2 + Vector((-sx * 0.008, -0.008, -0.020))
        mb.add_sculpted_tube([t0, t1, t2, t3], [0.011, 0.008, 0.005, 0.002], [0.011, 0.008, 0.005, 0.002], [{f"Hand{side_tag}": 1.0}] * 4, mats["crimson_bone"], n_seg=8)

    # 4. Muscular Flayed Legs + Spiky Ossified Knee Guards + Clawed Feet (Z = 0.00!)
    for side_tag, sx in [("L", 1.0), ("R", -1.0)]:
        hip = Vector((sx * 0.13, 0.00, 1.10))
        knee = Vector((sx * 0.20, -0.02, 0.62))
        ankle = Vector((sx * 0.23, 0.04, 0.10))
        th_pts = [hip.lerp(knee, f) for f in (0.0, 0.16, 0.33, 0.50, 0.67, 0.84, 1.0)]
        mb.add_sculpted_tube(
            th_pts,
            [0.098, 0.105, 0.106, 0.098, 0.086, 0.072, 0.062],
            [0.105, 0.110, 0.112, 0.102, 0.090, 0.074, 0.064],
            [{"Pelvis": 0.4, f"Thigh{side_tag}": 0.6}, {f"Thigh{side_tag}": 0.9, "Pelvis": 0.1}, {f"Thigh{side_tag}": 1.0}, {f"Thigh{side_tag}": 1.0}, {f"Thigh{side_tag}": 0.9, f"Shin{side_tag}": 0.1}, {f"Thigh{side_tag}": 0.75, f"Shin{side_tag}": 0.25}, {f"Thigh{side_tag}": 0.5, f"Shin{side_tag}": 0.5}],
            mats["sinew"],
            n_seg=18,
        )
        # Spiky Ossified Knee Guard Skull-Plate + 3 Outer Bone Spikes
        mb.add_sculpted_ellipsoid(knee + Vector((0, -0.055, 0.01)), 0.062, 0.046, 0.074, {f"Thigh{side_tag}": 0.5, f"Shin{side_tag}": 0.5}, mats["crimson_bone"], n_seg=16, n_rings=10)
        for sp_z, sp_y in [(0.05, -0.01), (0.00, -0.02), (-0.04, 0.01)]:
            sp_base = knee + Vector((sx * 0.05, sp_y, sp_z))
            mb.add_sculpted_tube([sp_base, sp_base + Vector((sx * 0.05, 0.01, 0.03)), sp_base + Vector((sx * 0.09, 0.02, 0.06))], [0.018, 0.011, 0.002], [0.018, 0.011, 0.002], [{f"Thigh{side_tag}": 0.5, f"Shin{side_tag}": 0.5}] * 3, mats["crimson_bone"], n_seg=8)

        sh_pts = [knee.lerp(ankle, f) for f in (0.0, 0.16, 0.33, 0.50, 0.67, 0.84, 1.0)]
        mb.add_sculpted_tube(
            sh_pts,
            [0.062, 0.065, 0.062, 0.054, 0.045, 0.038, 0.034],
            [0.068, 0.072, 0.068, 0.058, 0.048, 0.040, 0.038],
            [{f"Shin{side_tag}": 0.6, f"Thigh{side_tag}": 0.4}, {f"Shin{side_tag}": 0.9, f"Thigh{side_tag}": 0.1}, {f"Shin{side_tag}": 1.0}, {f"Shin{side_tag}": 1.0}, {f"Shin{side_tag}": 0.9, f"Foot{side_tag}": 0.1}, {f"Shin{side_tag}": 0.75, f"Foot{side_tag}": 0.25}, {f"Shin{side_tag}": 0.5, f"Foot{side_tag}": 0.5}],
            mats["sinew"],
            n_seg=16,
        )
        heel = Vector((sx * 0.23, 0.06, 0.045))
        ball = Vector((sx * 0.26, -0.09, 0.032))
        mb.add_sculpted_tube([heel, heel.lerp(ball, 0.33), heel.lerp(ball, 0.67), ball], [0.038, 0.045, 0.050, 0.052], [0.042, 0.039, 0.033, 0.028], [{f"Foot{side_tag}": 1.0}] * 4, mats["sinew"], n_seg=12)
        for ti, tx_off in enumerate([-0.038, -0.012, 0.014, 0.038]):
            t0 = ball + Vector((tx_off, -0.02, 0.00))
            t1 = ball + Vector((tx_off * 1.15, -0.06, -0.008))
            t2 = ball + Vector((tx_off * 1.25, -0.10, -0.018))
            t3 = ball + Vector((tx_off * 1.35, -0.145, -0.030))
            mb.add_sculpted_tube([t0, t1, t2, t3], [0.014, 0.012, 0.008, 0.003], [0.012, 0.010, 0.007, 0.003], [{f"Foot{side_tag}": 1.0}] * 4, mats["crimson_bone"], n_seg=8)

    # 5. Tattered Tan-Hemp Loincloth & 4 Hanging Knotted Rope Talismans!
    sash_pts = []
    for s in range(32):
        th = (s / 32) * math.pi * 2.0
        fold = 1.0 + 0.08 * math.sin(th * 6.0)
        sash_pts.append(Vector((math.cos(th) * 0.185 * fold, math.sin(th) * 0.135 * fold, 1.12 + 0.025 * math.cos(th * 2.0))))
    mb.add_sculpted_tube(sash_pts, [0.052] * 32, [0.065] * 32, [{"Pelvis": 1.0}] * 32, mats["hemp"], n_seg=14, closed_loop=True, uv_u_scale=1.0, uv_v_scale=4.0)
    mb.add_sculpted_ellipsoid((0.0, -0.155, 1.13), 0.075, 0.058, 0.068, {"Pelvis": 1.0}, mats["hemp"], n_seg=16, n_rings=9)

    for panel_bone, y_base, y_tip, z_bot in [("LoinclothF", -0.145, -0.165, 0.44), ("LoinclothB", 0.145, 0.175, 0.48)]:
        p_rings = []
        z_steps = [1.12, 1.02, 0.92, 0.82, 0.72, 0.62, 0.52, z_bot]
        for ri, fz in enumerate(z_steps):
            frac = ri / (len(z_steps) - 1)
            hw = 0.11 + 0.036 * math.sin(frac * math.pi * 0.75)
            cy = y_base + (y_tip - y_base) * frac
            w_p = {"Pelvis": 1.0 - frac * 0.8, panel_bone: frac * 0.8} if frac < 0.5 else {"Pelvis": 0.2 * (1.0 - frac), panel_bone: 0.8 + 0.2 * frac}
            pts = []
            for s in range(14):
                u_s = (s / 13.0) * 2.0 - 1.0
                jag = -0.055 * abs(math.sin(u_s * math.pi * 3.0)) if ri == len(z_steps) - 1 else 0.0
                pts.append(Vector((u_s * hw, cy + 0.016 * math.cos(u_s * math.pi * 2.0), fz + jag)))
            for s in range(13, -1, -1):
                u_s = (s / 13.0) * 2.0 - 1.0
                jag = -0.055 * abs(math.sin(u_s * math.pi * 3.0)) if ri == len(z_steps) - 1 else 0.0
                pts.append(Vector((u_s * hw, cy + 0.016 * math.cos(u_s * math.pi * 2.0) + (0.014 if y_base < 0 else -0.014), fz + jag)))
            p_rings.append((pts, w_p))
        mb.add_loft(p_rings, mats["hemp"], cap_start=True, cap_end=True)

    rope_specs = [
        ("RopeL1", 0.12, -0.155, 0.34),
        ("RopeL2", 0.20, -0.130, 0.68),
        ("RopeR1", -0.12, -0.155, 0.34),
        ("RopeR2", -0.20, -0.130, 0.68),
    ]
    for r_bone, rx, ry, rz_bot in rope_specs:
        r_pts = [
            Vector((rx, ry, 1.12)),
            Vector((rx * 1.02, ry - 0.010, 1.12 * 0.80 + rz_bot * 0.20)),
            Vector((rx * 1.05, ry - 0.016, 1.12 * 0.60 + rz_bot * 0.40)),
            Vector((rx * 1.08, ry - 0.020, 1.12 * 0.35 + rz_bot * 0.65)),
            Vector((rx * 1.10, ry - 0.015, rz_bot)),
        ]
        mb.add_sculpted_tube(r_pts, [0.014, 0.013, 0.012, 0.012, 0.011], [0.014, 0.013, 0.012, 0.012, 0.011], [{"Pelvis": 0.7, r_bone: 0.3}, {"Pelvis": 0.4, r_bone: 0.6}, {r_bone: 1.0}, {r_bone: 1.0}, {r_bone: 1.0}], mats["hemp"], n_seg=10)
        for kz in [0.96, 0.80, 0.62]:
            if kz > rz_bot + 0.06:
                mb.add_sculpted_ellipsoid((rx * 1.04, ry - 0.015, kz), 0.019, 0.019, 0.016, {r_bone: 1.0}, mats["hemp"], n_seg=10, n_rings=6)
        tip_c = Vector((rx * 1.10, ry - 0.015, rz_bot))
        mb.add_sculpted_tube(
            [tip_c + Vector((0, 0, 0.03)), tip_c, tip_c - Vector((0, 0, 0.04)), tip_c - Vector((0, 0, 0.09)), tip_c - Vector((0, 0, 0.14))],
            [0.022, 0.028, 0.024, 0.012, 0.002],
            [0.022, 0.028, 0.024, 0.012, 0.002],
            [{r_bone: 1.0}] * 5,
            mats["iron_talisman"],
            n_seg=10,
        )

    mesh_obj = mb.build_object(arm)

    # ------------------------------------------------------------------
    # 6 EXPRESSIVE SKELETAL ANIMATIONS
    # ------------------------------------------------------------------
    def suuiba_idle(pb, t):
        ph = t * math.pi * 2.0
        s = math.sin(ph)
        c = math.cos(ph)
        # Tense crouched predator breathing
        set_world_loc(pb["Pelvis"], 0.0, 0.0, -0.05 + 0.025 * s)
        set_world_rot(pb["Pelvis"], 6.0, 0.0, 3.0 * c)
        set_world_rot(pb["Spine"], 8.0 + 3.0 * s, 0.0, -3.0 * c)
        set_world_rot(pb["Chest"], 6.0 + 4.0 * s, 0.0, 0.0)
        set_world_rot(pb["Head"], -10.0 - 3.0 * s, 4.0 * c, 6.0 * s)
        set_world_rot(pb["Jaw"], 8.0 + 6.0 * (0.5 + 0.5 * s), 0.0, 0.0)
        set_world_rot(pb["ThighL"], -14.0, 5.0, 0.0)
        set_world_rot(pb["ShinL"], 18.0, 0.0, 0.0)
        set_world_rot(pb["FootL"], -4.0, 0.0, 0.0)
        set_world_rot(pb["ThighR"], -14.0, -5.0, 0.0)
        set_world_rot(pb["ShinR"], 18.0, 0.0, 0.0)
        set_world_rot(pb["FootR"], -4.0, 0.0, 0.0)
        set_world_rot(pb["UpperArmL"], 10.0 + 4.0 * s, 10.0, 0.0)
        set_world_rot(pb["ForearmL"], -18.0 - 4.0 * c, 0.0, 0.0)
        set_world_rot(pb["UpperArmR"], 10.0 + 4.0 * s, -10.0, 0.0)
        set_world_rot(pb["ForearmR"], -18.0 - 4.0 * c, 0.0, 0.0)
        set_world_rot(pb["HairL"], 4.0 * s, 5.0 * c, 0.0)
        set_world_rot(pb["HairR"], -4.0 * s, -5.0 * c, 0.0)
        set_world_rot(pb["HairB"], 5.0 * c, 0.0, 0.0)
        set_world_rot(pb["RopeL1"], 4.0 * s, 3.0 * c, 0.0)
        set_world_rot(pb["RopeR1"], -4.0 * s, -3.0 * c, 0.0)

    def suuiba_walk(pb, t):
        ph = t * math.pi * 2.0
        s = math.sin(ph)
        c = math.cos(ph)
        set_world_loc(pb["Pelvis"], 0.0, 0.0, -0.06 + 0.035 * abs(s))
        set_world_rot(pb["Pelvis"], 8.0, 3.0 * s, 6.0 * c)
        set_world_rot(pb["Spine"], 10.0, 0.0, -8.0 * c)
        set_world_rot(pb["Chest"], 6.0, 0.0, 6.0 * s)
        set_world_rot(pb["Head"], -14.0, 0.0, -4.0 * s)
        set_world_rot(pb["ThighL"], -28.0 * s - 12.0, 4.0, 0.0)
        set_world_rot(pb["ShinL"], 24.0 + 18.0 * max(0.0, -c), 0.0, 0.0)
        set_world_rot(pb["FootL"], -10.0 * s, 0.0, 0.0)
        set_world_rot(pb["ThighR"], 28.0 * s - 12.0, -4.0, 0.0)
        set_world_rot(pb["ShinR"], 24.0 + 18.0 * max(0.0, c), 0.0, 0.0)
        set_world_rot(pb["FootR"], 10.0 * s, 0.0, 0.0)
        set_world_rot(pb["UpperArmL"], 22.0 * s + 6.0, 12.0, 0.0)
        set_world_rot(pb["ForearmL"], -22.0, 0.0, 0.0)
        set_world_rot(pb["UpperArmR"], -22.0 * s + 6.0, -12.0, 0.0)
        set_world_rot(pb["ForearmR"], -22.0, 0.0, 0.0)
        set_world_rot(pb["LoinclothF"], -12.0 + 8.0 * s, 0.0, 0.0)
        set_world_rot(pb["LoinclothB"], 14.0 + 8.0 * c, 0.0, 0.0)
        set_world_rot(pb["RopeL1"], -10.0 + 10.0 * s, 0.0, 0.0)
        set_world_rot(pb["RopeR1"], -10.0 - 10.0 * s, 0.0, 0.0)

    def suuiba_run(pb, t):
        # Ultra-fast leaning feral blood-predator sprint!
        ph = t * math.pi * 2.0
        s = math.sin(ph)
        c = math.cos(ph)
        set_world_loc(pb["Pelvis"], 0.0, -0.06, -0.10 + 0.07 * abs(s))
        set_world_rot(pb["Pelvis"], 18.0, 4.0 * s, 8.0 * c)
        set_world_rot(pb["Spine"], 20.0, 0.0, -10.0 * c)
        set_world_rot(pb["Chest"], 12.0, 0.0, 8.0 * s)
        set_world_rot(pb["Head"], -32.0, 0.0, 0.0)
        set_world_rot(pb["Jaw"], 20.0, 0.0, 0.0)
        set_world_rot(pb["ThighL"], -48.0 * s - 16.0, 4.0, 0.0)
        set_world_rot(pb["ShinL"], 30.0 + 34.0 * max(0.0, -c), 0.0, 0.0)
        set_world_rot(pb["ThighR"], 48.0 * s - 16.0, -4.0, 0.0)
        set_world_rot(pb["ShinR"], 30.0 + 34.0 * max(0.0, c), 0.0, 0.0)
        # Arms & twin elbow blades swept aggressively backward!
        set_world_rot(pb["UpperArmL"], -36.0 + 28.0 * s, 18.0, 12.0)
        set_world_rot(pb["ForearmL"], -34.0, 0.0, 0.0)
        set_world_rot(pb["UpperArmR"], -36.0 - 28.0 * s, -18.0, -12.0)
        set_world_rot(pb["ForearmR"], -34.0, 0.0, 0.0)
        set_world_rot(pb["HairL"], 18.0 + 8.0 * s, 14.0, 0.0)
        set_world_rot(pb["HairR"], 18.0 - 8.0 * s, -14.0, 0.0)
        set_world_rot(pb["HairB"], 28.0 + 10.0 * c, 0.0, 0.0)
        set_world_rot(pb["LoinclothF"], -26.0 + 10.0 * s, 0.0, 0.0)
        set_world_rot(pb["RopeL1"], -28.0 + 12.0 * s, 0.0, 0.0)
        set_world_rot(pb["RopeR1"], -28.0 - 12.0 * s, 0.0, 0.0)

    def suuiba_leap(pb, t):
        # Dramatic coiled spring-launch & airborne pouncing dive with claws & elbow-blades swept forward!
        if t < 0.28:
            k = smootherstep(t / 0.28)
            set_world_loc(pb["Pelvis"], 0.0, 0.12 * k, -0.34 * k)
            set_world_rot(pb["Pelvis"], 24.0 * k, 0.0, 0.0)
            set_world_rot(pb["Spine"], 24.0 * k, 0.0, 0.0)
            set_world_rot(pb["Head"], -28.0 * k, 0.0, 0.0)
            set_world_rot(pb["ThighL"], -58.0 * k, 8.0 * k, 0.0)
            set_world_rot(pb["ShinL"], 82.0 * k, 0.0, 0.0)
            set_world_rot(pb["ThighR"], -58.0 * k, -8.0 * k, 0.0)
            set_world_rot(pb["ShinR"], 82.0 * k, 0.0, 0.0)
            set_world_rot(pb["UpperArmL"], -45.0 * k, 24.0 * k, 0.0)
            set_world_rot(pb["UpperArmR"], -45.0 * k, -24.0 * k, 0.0)
        elif t < 0.72:
            k = (t - 0.28) / 0.44
            arc = math.sin(k * math.pi)
            set_world_loc(pb["Pelvis"], 0.0, 0.12 - 0.44 * k, -0.34 * (1.0 - k) + 0.68 * arc)
            set_world_rot(pb["Pelvis"], 24.0 + 18.0 * arc, 0.0, 0.0)
            set_world_rot(pb["Spine"], 24.0 - 10.0 * k, 0.0, 0.0)
            set_world_rot(pb["Head"], -28.0, 0.0, 0.0)
            set_world_rot(pb["Jaw"], 34.0 * arc, 0.0, 0.0)
            # Legs trail streamlined behind in mid-air
            set_world_rot(pb["ThighL"], -58.0 + 82.0 * k, 0.0, 0.0)
            set_world_rot(pb["ShinL"], 82.0 - 52.0 * k, 0.0, 0.0)
            set_world_rot(pb["ThighR"], -58.0 + 82.0 * k, 0.0, 0.0)
            set_world_rot(pb["ShinR"], 82.0 - 52.0 * k, 0.0, 0.0)
            # Claws & towering elbow blades thrust forward to skewer prey!
            set_world_rot(pb["UpperArmL"], -45.0 + 125.0 * k, 28.0, -18.0 * k)
            set_world_rot(pb["ForearmL"], -55.0 * k, 0.0, 0.0)
            set_world_rot(pb["BladeL"], 24.0 * k, 0.0, 0.0)
            set_world_rot(pb["UpperArmR"], -45.0 + 125.0 * k, -28.0, 18.0 * k)
            set_world_rot(pb["ForearmR"], -55.0 * k, 0.0, 0.0)
            set_world_rot(pb["BladeR"], 24.0 * k, 0.0, 0.0)
            set_world_rot(pb["HairB"], 36.0 * arc, 0.0, 0.0)
        else:
            k = smootherstep((t - 0.72) / 0.28)
            inv = 1.0 - k
            set_world_loc(pb["Pelvis"], 0.0, -0.32 * inv, -0.18 * math.sin(k * math.pi))
            set_world_rot(pb["Pelvis"], 24.0 * inv, 0.0, 0.0)
            set_world_rot(pb["Spine"], 14.0 * inv, 0.0, 0.0)
            set_world_rot(pb["ThighL"], 24.0 * inv - 22.0 * math.sin(k * math.pi), 0.0, 0.0)
            set_world_rot(pb["ShinL"], 30.0 * inv + 30.0 * math.sin(k * math.pi), 0.0, 0.0)
            set_world_rot(pb["ThighR"], 24.0 * inv - 22.0 * math.sin(k * math.pi), 0.0, 0.0)
            set_world_rot(pb["ShinR"], 30.0 * inv + 30.0 * math.sin(k * math.pi), 0.0, 0.0)
            set_world_rot(pb["UpperArmL"], 80.0 * inv, 28.0 * inv, -18.0 * inv)
            set_world_rot(pb["ForearmL"], -55.0 * inv, 0.0, 0.0)
            set_world_rot(pb["UpperArmR"], 80.0 * inv, -28.0 * inv, 18.0 * inv)
            set_world_rot(pb["ForearmR"], -55.0 * inv, 0.0, 0.0)

    def suuiba_attack(pb, t):
        # Explosive wide double-clawed blood-magic AoE sweeping X-cleave!
        if t < 0.28:
            k = smootherstep(t / 0.28)
            set_world_loc(pb["Pelvis"], 0.0, 0.08 * k, -0.12 * k)
            set_world_rot(pb["Spine"], -14.0 * k, 0.0, 0.0)
            set_world_rot(pb["Head"], -10.0 * k, 0.0, 0.0)
            set_world_rot(pb["Jaw"], 28.0 * k, 0.0, 0.0)
            set_world_rot(pb["UpperArmL"], 40.0 * k, 62.0 * k, -22.0 * k)
            set_world_rot(pb["ForearmL"], -28.0 * k, 0.0, 0.0)
            set_world_rot(pb["UpperArmR"], 40.0 * k, -62.0 * k, 22.0 * k)
            set_world_rot(pb["ForearmR"], -28.0 * k, 0.0, 0.0)
        elif t < 0.62:
            k = smootherstep((t - 0.28) / 0.34)
            set_world_loc(pb["Pelvis"], 0.0, 0.08 - 0.28 * k, -0.12 + 0.06 * k)
            set_world_rot(pb["Spine"], -14.0 + 38.0 * k, 0.0, 0.0)
            set_world_rot(pb["Chest"], 14.0 * k, 0.0, 0.0)
            set_world_rot(pb["Head"], -18.0, 0.0, 0.0)
            set_world_rot(pb["Jaw"], 34.0, 0.0, 0.0)
            # Violent wide sweeping forward cross-slash with claws & elbow blades!
            set_world_rot(pb["UpperArmL"], 40.0 + 48.0 * k, 62.0 - 92.0 * k, -22.0 + 64.0 * k)
            set_world_rot(pb["ForearmL"], -28.0 - 25.0 * k, 0.0, 0.0)
            set_world_rot(pb["UpperArmR"], 40.0 + 48.0 * k, -62.0 + 92.0 * k, 22.0 - 64.0 * k)
            set_world_rot(pb["ForearmR"], -28.0 - 25.0 * k, 0.0, 0.0)
        else:
            k = smootherstep((t - 0.62) / 0.38)
            inv = 1.0 - k
            set_world_loc(pb["Pelvis"], 0.0, -0.20 * inv, -0.06 * inv)
            set_world_rot(pb["Spine"], 24.0 * inv, 0.0, 0.0)
            set_world_rot(pb["Chest"], 14.0 * inv, 0.0, 0.0)
            set_world_rot(pb["Jaw"], 34.0 * inv, 0.0, 0.0)
            set_world_rot(pb["UpperArmL"], 88.0 * inv, -30.0 * inv, 42.0 * inv)
            set_world_rot(pb["ForearmL"], -53.0 * inv, 0.0, 0.0)
            set_world_rot(pb["UpperArmR"], 88.0 * inv, 30.0 * inv, -42.0 * inv)
            set_world_rot(pb["ForearmR"], -53.0 * inv, 0.0, 0.0)

    def suuiba_death(pb, t):
        if t < 0.30:
            k = smootherstep(t / 0.30)
            set_world_loc(pb["Pelvis"], 0.0, 0.10 * k, -0.14 * k)
            set_world_rot(pb["Spine"], -22.0 * k, 0.0, 12.0 * k)
            set_world_rot(pb["Head"], -25.0 * k, 0.0, 0.0)
            set_world_rot(pb["Jaw"], 30.0 * k, 0.0, 0.0)
            set_world_rot(pb["UpperArmL"], 25.0 * k, 32.0 * k, 0.0)
            set_world_rot(pb["UpperArmR"], 25.0 * k, -32.0 * k, 0.0)
        else:
            k = smootherstep((t - 0.30) / 0.70)
            set_world_loc(pb["Pelvis"], 0.0, 0.10 + 0.18 * k, -0.14 - 0.84 * k)
            set_world_rot(pb["Pelvis"], 78.0 * k, 18.0 * k, 0.0)
            set_world_rot(pb["Spine"], -22.0 + 36.0 * k, 0.0, 12.0 * (1.0 - k))
            set_world_rot(pb["ThighL"], -35.0 * k, 15.0 * k, 0.0)
            set_world_rot(pb["ShinL"], 45.0 * k, 0.0, 0.0)
            set_world_rot(pb["ThighR"], -25.0 * k, -15.0 * k, 0.0)
            set_world_rot(pb["ShinR"], 35.0 * k, 0.0, 0.0)
            set_world_rot(pb["UpperArmL"], 25.0 + 45.0 * k, 32.0, 0.0)
            set_world_rot(pb["UpperArmR"], 25.0 + 45.0 * k, -32.0, 0.0)
            set_world_rot(pb["Jaw"], 30.0, 0.0, 0.0)

    bake_action_to_nla(arm, "Idle", 56, suuiba_idle, loop=True)
    bake_action_to_nla(arm, "Walk", 32, suuiba_walk, loop=True)
    bake_action_to_nla(arm, "Run", 20, suuiba_run, loop=True)
    bake_action_to_nla(arm, "Leap", 26, suuiba_leap, loop=False)
    bake_action_to_nla(arm, "Attack", 24, suuiba_attack, loop=True)
    bake_action_to_nla(arm, "Death", 34, suuiba_death, loop=False)

    return arm, [mesh_obj]


# ==============================================================================
# 6. GLB EXPORT (WEBP 88%, Y-UP, NLA STRIPS, OPAQUE) & STRUCTURAL VERIFICATION
# ==============================================================================

def post_patch_glb_opaque(glb_path: Path):
    raw = glb_path.read_bytes()
    magic, version, _ = struct.unpack_from("<III", raw, 0)
    assert magic == 0x46546C67
    json_len, json_type = struct.unpack_from("<II", raw, 12)
    assert json_type == 0x4E4F534A
    json_start = 20
    json_end = json_start + json_len
    gltf = json.loads(raw[json_start:json_end].decode("utf-8"))

    for mat in gltf.get("materials", []):
        mat["alphaMode"] = "OPAQUE"
        mat.pop("alphaCutoff", None)

    rest = raw[json_end:]
    new_json = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    new_json += b" " * ((4 - len(new_json) % 4) % 4)
    new_total = 12 + 8 + len(new_json) + len(rest)
    with open(glb_path, "wb") as f:
        f.write(struct.pack("<III", magic, version, new_total))
        f.write(struct.pack("<II", len(new_json), 0x4E4F534A))
        f.write(new_json)
        f.write(rest)


def export_rigged_glb(out_path: Path, arm_obj, mesh_objs: list[bpy.types.Object]):
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    for m in mesh_objs:
        m.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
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
        export_def_bones=False,
        export_skins=True,
        export_all_influences=False,
    )
    post_patch_glb_opaque(out_path)


def verify_glb(glb_path: Path, expected_nodes: list[str], expected_clips: list[str], tri_range: tuple[int, int]):
    data = glb_path.read_bytes()
    magic, version, _ = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and version == 2
    offset = 12
    gltf = None
    bin_c = b""
    while offset < len(data):
        clen, ctype = struct.unpack_from("<II", data, offset)
        cdata = data[offset + 8: offset + 8 + clen]
        if ctype == 0x4E4F534A:
            gltf = json.loads(cdata.decode("utf-8"))
        elif ctype == 0x004E4942:
            bin_c = cdata
        offset += 8 + clen

    assert gltf is not None
    tris = sum(
        gltf["accessors"][p["indices"]]["count"] // 3
        for m in gltf.get("meshes", [])
        for p in m.get("primitives", [])
        if "indices" in p
    )
    node_names = [n.get("name", "") for n in gltf.get("nodes", [])]
    for en in expected_nodes:
        assert en in node_names, f"Missing expected node {en} in {glb_path.name}! Found: {node_names}"

    clip_names = [a.get("name", "") for a in gltf.get("animations", [])]
    for ec in expected_clips:
        assert ec in clip_names, f"Missing expected clip {ec} in {glb_path.name}! Found: {clip_names}"

    skins = gltf.get("skins", [])
    joint_count = len(skins[0]["joints"]) if skins else 0

    for m in gltf.get("meshes", []):
        for p in m.get("primitives", []):
            assert "TEXCOORD_0" in p.get("attributes", {}), f"Mesh {m.get('name')} missing TEXCOORD_0!"
    for mat in gltf.get("materials", []):
        assert mat.get("alphaMode") == "OPAQUE", f"Material {mat.get('name')} alphaMode != OPAQUE"

    imgs = gltf.get("images", [])
    webp_count = sum(1 for im in imgs if im.get("mimeType") == "image/webp")
    assert webp_count == len(imgs) and webp_count > 0, f"Expected all WebP images, got {webp_count}/{len(imgs)}"

    # Check Y-up bounds
    min_y = min_x = min_z = float("inf")
    max_y = max_x = max_z = float("-inf")
    for m in gltf.get("meshes", []):
        for p in m.get("primitives", []):
            acc = gltf["accessors"][p["attributes"]["POSITION"]]
            min_x = min(min_x, acc["min"][0])
            min_y = min(min_y, acc["min"][1])
            min_z = min(min_z, acc["min"][2])
            max_x = max(max_x, acc["max"][0])
            max_y = max(max_y, acc["max"][1])
            max_z = max(max_z, acc["max"][2])

    sz_kb = glb_path.stat().st_size / 1024.0
    print(
        f"[VERIFIED] {glb_path.name}: {sz_kb:.1f} KB | tris={tris} | bones={joint_count} | "
        f"clips={clip_names} | meshes={expected_nodes} | webp={webp_count} | "
        f"bounds_Y_up=({max_x - min_x:.2f}, {max_y - min_y:.2f}, {max_z - min_z:.2f})m | minY={min_y:.4f}"
    )
    assert tri_range[0] <= tris <= tri_range[1], f"{glb_path.name} tris={tris} outside {tri_range}!"
    return {"kb": sz_kb, "tris": tris, "bones": joint_count, "clips": clip_names, "minY": min_y, "ext": (max_x - min_x, max_y - min_y, max_z - min_z)}


# ==============================================================================
# 7. STUDIO EEVEE PREVIEW RENDERING
# ==============================================================================

def _setup_studio_scene(res_x=1400, res_y=850, bg_col=(0.14, 0.13, 0.16, 1.0)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items else "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = bg_col
        bg.inputs["Strength"].default_value = 0.85

    bpy.ops.mesh.primitive_plane_add(size=20.0, location=(0, 0, -0.002))
    g_obj = bpy.context.active_object
    g_mat = bpy.data.materials.new("StudioGround")
    g_mat.use_nodes = True
    g_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.16, 0.15, 0.18, 1.0)
    g_mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.88
    g_obj.data.materials.append(g_mat)

    for name, rot_deg, energy, col in [
        ("KeySun", (44, 0, 32), 3.4, (1.0, 0.94, 0.86)),
        ("FillSun", (58, 0, -110), 1.4, (0.72, 0.82, 1.0)),
        ("RimSun", (36, 0, 172), 2.2, (1.0, 0.68, 0.56)),
    ]:
        ld = bpy.data.lights.new(name, type="SUN")
        ld.energy = energy
        ld.color = col
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)
    return scene


def _eval_import_pose(glb_path: Path, xpos: float, rot_z_deg: float, clip_name: str, frame_idx: int, hide_names=()):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    added = [o for o in bpy.data.objects if o not in before]
    arm = next((o for o in added if o.type == "ARMATURE"), None)
    roots = [o for o in added if o.parent is None]
    for r in roots:
        r.location.x = xpos
        r.rotation_euler.z = math.radians(rot_z_deg)
    for o in added:
        if any(hn in o.name for hn in hide_names):
            o.hide_render = True
            o.hide_viewport = True
    if arm and arm.animation_data:
        for tr in arm.animation_data.nla_tracks:
            tr.mute = True
        for tr in arm.animation_data.nla_tracks:
            for st in tr.strips:
                if st.action and (st.action.name == clip_name or st.action.name.startswith(clip_name + ".")):
                    arm.animation_data.action = st.action
                    if hasattr(arm.animation_data, "action_slot") and st.action.slots:
                        arm.animation_data.action_slot = st.action.slots[0]
        bpy.context.scene.frame_set(frame_idx)
        bpy.context.view_layer.update()
        deps = bpy.context.evaluated_depsgraph_get()
        for child in list(added):
            if child.type == "MESH" and not child.hide_render and child.parent == arm:
                ev = child.evaluated_get(deps)
                mc = bpy.data.meshes.new_from_object(ev)
                oc = bpy.data.objects.new(f"Freeze_{child.name}_{clip_name}", mc)
                oc.matrix_world = child.matrix_world.copy()
                bpy.context.scene.collection.objects.link(oc)
        for o in added:
            bpy.data.objects.remove(o, do_unlink=True)


def render_jorogumo_previews(glb_path: Path):
    # Preview 1: Disguised Maiden (Left) vs Mutated Spider Form (Right)
    scene = _setup_studio_scene(1440, 820)
    _eval_import_pose(glb_path, -1.05, 22.0, "Idle", 12, hide_names=("Jorogumo_SpiderParts",))
    _eval_import_pose(glb_path, 1.05, 28.0, "Idle", 12, hide_names=("Jorogumo_MaidenSkirt",))

    cd = bpy.data.cameras.new("Cam")
    cd.lens = 42.0
    co = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(co)
    co.location = (0.0, -5.8, 1.75)
    co.rotation_euler = (Vector((0.0, 0.15, 1.05)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = co
    scene.render.filepath = str(PREVIEW_JOROGUMO)
    bpy.ops.render.render(write_still=True)
    print(f"[PREVIEW] Rendered Jorogumo Maiden vs Spider -> {PREVIEW_JOROGUMO}")

    # Preview 2: Multi-Impale Attack Apex (Left) vs Corpse-Devouring Eat (Right)
    scene = _setup_studio_scene(1440, 820)
    _eval_import_pose(glb_path, -1.25, 36.0, "Attack", 11, hide_names=("Jorogumo_MaidenSkirt",))
    _eval_import_pose(glb_path, 1.25, 38.0, "Eat", 14, hide_names=("Jorogumo_MaidenSkirt",))

    cd2 = bpy.data.cameras.new("Cam2")
    cd2.lens = 40.0
    co2 = bpy.data.objects.new("Cam2", cd2)
    scene.collection.objects.link(co2)
    co2.location = (0.0, -6.2, 1.70)
    co2.rotation_euler = (Vector((0.0, 0.10, 0.95)) - co2.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = co2
    scene.render.filepath = str(PREVIEW_JOROGUMO_ACTION)
    bpy.ops.render.render(write_still=True)
    print(f"[PREVIEW] Rendered Jorogumo Attack & Eat -> {PREVIEW_JOROGUMO_ACTION}")


def render_suuiba_preview(glb_path: Path):
    scene = _setup_studio_scene(1440, 820, bg_col=(0.09, 0.08, 0.11, 1.0))
    # Front 3/4 Menacing Idle Stance (Left) & Airborne Leap / Pounce (Right)
    _eval_import_pose(glb_path, -1.05, 22.0, "Idle", 14)
    _eval_import_pose(glb_path, 1.05, -28.0, "Leap", 13)

    cd = bpy.data.cameras.new("Cam")
    cd.lens = 42.0
    co = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(co)
    co.location = (0.0, -5.9, 1.75)
    co.rotation_euler = (Vector((0.0, 0.08, 1.22)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = co
    scene.render.filepath = str(PREVIEW_SUUIBA)
    bpy.ops.render.render(write_still=True)
    print(f"[PREVIEW] Rendered Suuiba -> {PREVIEW_SUUIBA}")


def main():
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Build & Export Jorogumo
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    j_arm, j_meshes = build_jorogumo()
    j_path = MODELS_DIR / "demon_jorogumo.glb"
    export_rigged_glb(j_path, j_arm, j_meshes)
    verify_glb(
        j_path,
        ["Jorogumo_Body", "Jorogumo_MaidenSkirt", "Jorogumo_SpiderParts"],
        ["Idle", "Walk", "Run", "Transform", "Attack", "Eat", "Death"],
        (11000, 17000),
    )

    # 2. Build & Export Suuiba
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    s_arm, s_meshes = build_suuiba()
    s_path = MODELS_DIR / "demon_suuiba.glb"
    export_rigged_glb(s_path, s_arm, s_meshes)
    verify_glb(
        s_path,
        ["Suuiba_Mesh"],
        ["Idle", "Walk", "Run", "Leap", "Attack", "Death"],
        (11000, 17000),
    )

    # 3. Render EEVEE Visual Inspection Previews
    render_jorogumo_previews(j_path)
    render_suuiba_preview(s_path)
    print("DEMON MODELS BUILD & VERIFICATION COMPLETE!")


if __name__ == "__main__":
    main()
