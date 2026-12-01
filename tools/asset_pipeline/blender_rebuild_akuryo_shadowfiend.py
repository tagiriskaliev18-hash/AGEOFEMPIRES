"""Blender 5.3 Sculptor, 1024x1024 Comic-Ink PBR Texturer, Rigger & Animator
for the Shadow Fiend (Nevermore, Dota 2) x Japanese Akuryo Wraith:

  Output GLB: game/public/assets/models/demon_akuryo.glb
  Animations (NLA_TRACKS): Idle (48f), Walk (32f), Run (24f), Attack (28f), Death (32f)

Orientation (matches blender_build_demons_akuryo_gashadokuro.py & WorldRenderer.ts):
  Blender -Y = Forward (+Z in glTF/Three.js with export_yup=True)
  Blender +Z = Up      (+Y in glTF/Three.js)
  Blender +X = Left    (-X = Right)

Run via:
  "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --python tools\\asset_pipeline\\blender_rebuild_akuryo_shadowfiend.py
"""

from __future__ import annotations

import json
import math
import os
from pathlib import Path
import shutil
import struct
import tempfile

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
import numpy as np


REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = REPO_ROOT / "game" / "public" / "assets" / "models"
OUT_GLB = OUT_DIR / "demon_akuryo.glb"
SCRATCH_DIR = Path(
    r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch"
)
PREVIEW_FRONT = SCRATCH_DIR / "akuryo_shadowfiend_preview_front.png"
PREVIEW_SIDE = SCRATCH_DIR / "akuryo_shadowfiend_preview_side.png"
PREVIEW_ATTACK = SCRATCH_DIR / "akuryo_shadowfiend_preview_attack.png"
FPS = 24
TEX_SIZE = 1024

_TMP_TEX_DIR = tempfile.mkdtemp(prefix="akuryo_sf_tex_")


# ==============================================================================
# 1. MATH, EASING & 1024x1024 COMIC-INK PBR TEXTURE ENGINE
# ==============================================================================

def clamp01(x: float) -> float:
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def smoothstep(x: float) -> float:
    x = clamp01(x)
    return x * x * (3.0 - 2.0 * x)


def ease_out_cubic(x: float) -> float:
    x = clamp01(x)
    return 1.0 - (1.0 - x) ** 3


def ease_in_cubic(x: float) -> float:
    x = clamp01(x)
    return x ** 3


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
            t2 = t * t
            t3 = t2 * t
            pos = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            rad = 0.5 * (
                (2.0 * r1)
                + (-r0 + r2) * t
                + (2.0 * r0 - 5.0 * r1 + 4.0 * r2 - r3) * t2
                + (-r0 + 3.0 * r1 - 3.0 * r2 + r3) * t3
            )
            rad = max(0.0015, rad)
            out.append((pos, rad) if is_tuple else pos)
    return out


def _hash_noise(gx, gy, seed=0.0):
    n = np.sin(gx * 127.1 + gy * 311.7 + seed * 74.7) * 43758.5453123
    return n - np.floor(n)


def fbm2d(u, v, octaves=5, freq_u=6.0, freq_v=6.0, seed=0.0):
    acc = np.zeros_like(u, dtype=np.float32)
    amp = 0.5
    norm = 0.0
    fu = freq_u
    fv = freq_v
    for o in range(octaves):
        x = u * fu
        y = v * fv
        xi = np.floor(x)
        yi = np.floor(y)
        xf = x - xi
        yf = y - yi
        sx = xf * xf * (3.0 - 2.0 * xf)
        sy = yf * yf * (3.0 - 2.0 * yf)
        ix0 = np.mod(xi, fu)
        iy0 = np.mod(yi, fv)
        ix1 = np.mod(xi + 1.0, fu)
        iy1 = np.mod(yi + 1.0, fv)
        v00 = _hash_noise(ix0, iy0, seed + o * 17.3)
        v10 = _hash_noise(ix1, iy0, seed + o * 17.3)
        v01 = _hash_noise(ix0, iy1, seed + o * 17.3)
        v11 = _hash_noise(ix1, iy1, seed + o * 17.3)
        nx0 = v00 * (1.0 - sx) + v10 * sx
        nx1 = v01 * (1.0 - sx) + v11 * sx
        acc += (nx0 * (1.0 - sy) + nx1 * sy) * amp
        norm += amp
        amp *= 0.5
        fu *= 2.0
        fv *= 2.0
    return acc / max(norm, 1e-6)


def ridge_fbm2d(u, v, octaves=4, freq_u=6.0, freq_v=6.0, seed=0.0):
    acc = np.zeros_like(u, dtype=np.float32)
    amp = 0.5
    norm = 0.0
    fu = freq_u
    fv = freq_v
    for o in range(octaves):
        n = fbm2d(u, v, octaves=2, freq_u=fu, freq_v=fv, seed=seed + o * 29.1)
        r = 1.0 - np.abs(n * 2.0 - 1.0)
        acc += (r ** 2.6) * amp
        norm += amp
        amp *= 0.5
        fu *= 2.0
        fv *= 2.0
    return acc / max(norm, 1e-6)


def height_to_normal(h, strength=2.6):
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nz = np.ones_like(h, dtype=np.float32)
    nx = -gx
    ny = -gy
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


def make_pbr_material(
    name,
    albedo_rgb,
    height_map,
    rough_map,
    metallic=0.0,
    normal_strength=1.1,
    emission_map=None,
    emission_rgb=None,
    emission_strength=0.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.55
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
        nrm_rgb = height_to_normal(height_map, strength=3.2)
        nrm_img = _array_to_blender_image(f"{name}_nrm", nrm_rgb, is_data=True)
        nrm_tex = nt.nodes.new("ShaderNodeTexImage")
        nrm_tex.image = nrm_img
        nrm_map = nt.nodes.new("ShaderNodeNormalMap")
        nrm_map.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex_coord.outputs["UV"], nrm_tex.inputs["Vector"])
        nt.links.new(nrm_tex.outputs["Color"], nrm_map.inputs["Color"])
        nt.links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

    if emission_map is not None and emission_strength > 0.0:
        em_img = _array_to_blender_image(f"{name}_em", emission_map, is_data=False)
        em_node = nt.nodes.new("ShaderNodeTexImage")
        em_node.image = em_img
        nt.links.new(tex_coord.outputs["UV"], em_node.inputs["Vector"])
        nt.links.new(em_node.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    elif emission_rgb is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (
            emission_rgb[0],
            emission_rgb[1],
            emission_rgb[2],
            1.0,
        )
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    return mat


def _uv_grid(size=TEX_SIZE):
    idx = np.linspace(0.0, 1.0, size, endpoint=False, dtype=np.float32)
    u, v = np.meshgrid(idx, idx)
    return u, v


def generate_shadowfiend_materials():
    """1024x1024 bold comic-ink PBR textures (all OPAQUE, high-contrast volcanic obsidian + hellfire)."""
    u, v = _uv_grid(TEX_SIZE)

    # 1. Volcanic Obsidian Skin (#120e18 charcoal base + ash-violet comic highlights + sharp cracked magma veins)
    rock = fbm2d(u, v, octaves=5, freq_u=7.0, freq_v=7.0, seed=13.0)
    striation = fbm2d(u, v, octaves=4, freq_u=16.0, freq_v=5.0, seed=29.0)
    crack_field = fbm2d(u, v, octaves=4, freq_u=5.0, freq_v=5.0, seed=47.0)
    crack_mask = np.exp(-((np.abs(crack_field - 0.5)) * 34.0) ** 2)
    crack_mask2 = np.exp(-((np.abs(fbm2d(u, v, octaves=3, freq_u=9.0, freq_v=9.0, seed=61.0) - 0.5)) * 42.0) ** 2)
    veins = np.clip(crack_mask * 0.85 + crack_mask2 * 0.55, 0.0, 1.0)
    ash_rim = np.clip((striation - 0.48) * 2.4, 0.0, 1.0) * (1.0 - veins * 0.6)

    skin_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    # Charcoal base (#120e18 -> ~0.071, 0.055, 0.094) + ash-violet comic contrast + ember vein warmth
    skin_rgb[..., 0] = 0.070 + 0.095 * ash_rim + 0.035 * rock + 0.42 * (veins ** 1.6)
    skin_rgb[..., 1] = 0.052 + 0.075 * ash_rim + 0.024 * rock + 0.09 * (veins ** 2.2)
    skin_rgb[..., 2] = 0.096 + 0.145 * ash_rim + 0.045 * rock + 0.07 * (veins ** 1.6)

    skin_em = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    skin_em[..., 0] = 0.92 * (veins ** 2.1)
    skin_em[..., 1] = 0.22 * (veins ** 2.8)
    skin_em[..., 2] = 0.14 * (veins ** 2.2)

    skin_h = 0.55 * rock + 0.35 * striation - 0.70 * veins
    skin_r = np.clip(0.52 + 0.34 * (1.0 - ash_rim) - 0.18 * veins, 0.28, 0.92)
    mat_skin = make_pbr_material(
        "SF_ObsidianSkin",
        skin_rgb,
        skin_h,
        skin_r,
        metallic=0.08,
        normal_strength=1.35,
        emission_map=skin_em,
        emission_strength=1.15,
    )

    # 2. Scorched Volcanic Horn / Pauldron / Rib Armor (faceted dark volcanic slate + crimson root heat + comic ridges)
    h_grain = fbm2d(u, v, octaves=5, freq_u=14.0, freq_v=4.0, seed=73.0)
    h_rings = np.sin(v * math.pi * 16.0 + h_grain * 3.0) * 0.5 + 0.5
    h_ridge = ridge_fbm2d(u, v, octaves=3, freq_u=8.0, freq_v=6.0, seed=89.0)
    root_heat = np.clip(1.0 - v / 0.28, 0.0, 1.0) ** 1.7
    tip_ash = np.clip((v - 0.55) / 0.45, 0.0, 1.0)

    horn_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    horn_rgb[..., 0] = 0.08 + 0.11 * h_rings + 0.10 * tip_ash + 0.44 * root_heat + 0.08 * h_ridge
    horn_rgb[..., 1] = 0.06 + 0.08 * h_rings + 0.08 * tip_ash + 0.08 * root_heat + 0.05 * h_ridge
    horn_rgb[..., 2] = 0.11 + 0.14 * h_rings + 0.14 * tip_ash + 0.12 * root_heat + 0.11 * h_ridge

    horn_em = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    horn_em[..., 0] = 0.85 * root_heat + 0.22 * (h_ridge ** 2.4)
    horn_em[..., 1] = 0.18 * root_heat + 0.03 * (h_ridge ** 2.4)
    horn_em[..., 2] = 0.26 * root_heat + 0.08 * (h_ridge ** 2.4)

    horn_h = 0.50 * h_rings + 0.35 * h_grain + 0.25 * h_ridge
    horn_r = np.clip(0.36 + 0.36 * (1.0 - h_rings) - 0.10 * tip_ash, 0.22, 0.86)
    mat_horn = make_pbr_material(
        "SF_VolcanicHorn",
        horn_rgb,
        horn_h,
        horn_r,
        metallic=0.14,
        normal_strength=1.40,
        emission_map=horn_em,
        emission_strength=1.10,
    )

    # 3. Blazing Molten Soul Furnace / Eyes / Maw Core (saturated fiery crimson-orange so AgX keeps it molten red, NOT peach!)
    plasma = fbm2d(u, v, octaves=5, freq_u=6.0, freq_v=6.0, seed=101.0)
    swirl = fbm2d(u, v, octaves=4, freq_u=11.0, freq_v=11.0, seed=117.0)
    hot = np.clip(plasma * 0.62 + swirl * 0.48, 0.0, 1.0)
    core_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    core_rgb[..., 0] = np.clip(0.75 + 0.25 * hot, 0.0, 1.0)
    core_rgb[..., 1] = np.clip(0.02 + 0.34 * (hot ** 2.2), 0.0, 1.0)
    core_rgb[..., 2] = np.clip(0.05 * (1.0 - hot) + 0.02 * hot, 0.0, 1.0)

    mat_core = make_pbr_material(
        "SF_HellfireCore",
        core_rgb,
        plasma,
        np.full_like(plasma, 0.22),
        metallic=0.0,
        normal_strength=0.55,
        emission_map=core_rgb,
        emission_strength=1.85,
    )

    # 4. Giant Razor Claws (dark obsidian base v=0 -> blazing molten crimson razor tips v=1)
    c_grain = fbm2d(u, v, octaves=4, freq_u=12.0, freq_v=5.0, seed=131.0)
    tip_glow = np.clip((v - 0.50) / 0.50, 0.0, 1.0) ** 1.45
    claw_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    claw_rgb[..., 0] = 0.09 + 0.05 * c_grain + 0.85 * tip_glow
    claw_rgb[..., 1] = 0.05 + 0.03 * c_grain + 0.14 * (tip_glow ** 2.0)
    claw_rgb[..., 2] = 0.10 + 0.05 * c_grain + 0.06 * tip_glow

    claw_em = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    claw_em[..., 0] = 0.95 * tip_glow
    claw_em[..., 1] = 0.16 * (tip_glow ** 2.1)
    claw_em[..., 2] = 0.06 * tip_glow

    mat_claw = make_pbr_material(
        "SF_RazorClaw",
        claw_rgb,
        c_grain,
        np.clip(0.30 + 0.28 * (1.0 - tip_glow), 0.18, 0.65),
        metallic=0.25,
        normal_strength=0.95,
        emission_map=claw_em,
        emission_strength=1.55,
    )

    # 5. Scorched Bone Fangs (sharp bone-ivory tips, blood-charred base for terrifying contrast in open maw)
    f_grain = fbm2d(u, v, octaves=3, freq_u=10.0, freq_v=6.0, seed=149.0)
    fang_tip = np.clip(v / 0.85, 0.0, 1.0) ** 0.75
    fang_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    fang_rgb[..., 0] = 0.24 + 0.68 * fang_tip + 0.06 * f_grain
    fang_rgb[..., 1] = 0.11 + 0.70 * fang_tip + 0.05 * f_grain
    fang_rgb[..., 2] = 0.12 + 0.60 * fang_tip + 0.04 * f_grain
    mat_fang = make_pbr_material(
        "SF_FangBone",
        fang_rgb,
        f_grain,
        np.clip(0.42 - 0.16 * fang_tip, 0.22, 0.60),
        metallic=0.02,
        normal_strength=0.70,
    )

    # 6. Smoky Ethereal Tail Tendrils (v=0 waist blends seamlessly with obsidian magma -> v=1 tips glow crimson-violet!)
    sm_streak = fbm2d(u, v, octaves=5, freq_u=14.0, freq_v=4.0, seed=163.0)
    sm_vein = np.exp(-((np.abs(fbm2d(u, v, octaves=3, freq_u=6.0, freq_v=6.0, seed=47.0) - 0.5)) * 32.0) ** 2) * np.clip(1.0 - v / 0.35, 0.0, 1.0)
    sm_tip = np.clip((v - 0.60) / 0.40, 0.0, 1.0) ** 1.55
    sm_mid = np.clip(np.sin(v * math.pi) * sm_streak, 0.0, 1.0) * 0.65
    smoke_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    smoke_rgb[..., 0] = 0.055 + 0.06 * sm_mid + 0.68 * sm_tip + 0.36 * sm_vein
    smoke_rgb[..., 1] = 0.038 + 0.03 * sm_mid + 0.07 * (sm_tip ** 1.8) + 0.07 * sm_vein
    smoke_rgb[..., 2] = 0.085 + 0.11 * sm_mid + 0.38 * sm_tip + 0.06 * sm_vein

    smoke_em = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    smoke_em[..., 0] = 0.74 * sm_tip + 0.08 * sm_mid + 0.72 * sm_vein
    smoke_em[..., 1] = 0.06 * (sm_tip ** 2.0) + 0.14 * sm_vein
    smoke_em[..., 2] = 0.40 * sm_tip + 0.10 * sm_mid + 0.10 * sm_vein

    mat_smoke = make_pbr_material(
        "SF_SmokeTendril",
        smoke_rgb,
        sm_streak,
        np.clip(0.68 - 0.24 * sm_tip, 0.34, 0.88),
        metallic=0.0,
        normal_strength=0.90,
        emission_map=smoke_em,
        emission_strength=1.35,
    )

    # 7. Orbiting Soul Shards (dark volcanic-violet edge -> rich fiery crimson-violet flame heart)
    sh_n = fbm2d(u, v, octaves=4, freq_u=8.0, freq_v=8.0, seed=181.0)
    sh_core = np.exp(-((v - 0.5) * 2.2) ** 2) * (0.55 + 0.45 * sh_n)
    shard_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    shard_rgb[..., 0] = np.clip(0.24 + 0.76 * sh_core, 0.0, 1.0)
    shard_rgb[..., 1] = np.clip(0.02 + 0.14 * (sh_core ** 2.0), 0.0, 1.0)
    shard_rgb[..., 2] = np.clip(0.28 + 0.24 * sh_core, 0.0, 1.0)
    mat_shard = make_pbr_material(
        "SF_SoulShard",
        shard_rgb,
        sh_n,
        np.full_like(sh_n, 0.24),
        metallic=0.0,
        normal_strength=0.50,
        emission_map=shard_rgb,
        emission_strength=1.75,
    )

    return {
        "skin": mat_skin,
        "horn": mat_horn,
        "core": mat_core,
        "claw": mat_claw,
        "fang": mat_fang,
        "smoke": mat_smoke,
        "shard": mat_shard,
    }


# ==============================================================================
# 2. RIGGED MESH BUILDER (SCULPTED LOFTING + FACETED SPIKES + VERTEX WEIGHTS)
# ==============================================================================

class RiggedMeshBuilder:
    def __init__(self, name="ShadowFiend_Mesh"):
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

    def vg_index(self, bname):
        if bname not in self.vg_map:
            self.vg_map[bname] = len(self.vg_names)
            self.vg_names.append(bname)
        return self.vg_map[bname]

    def set_weights(self, vert, wdict):
        total = sum(w for w in wdict.values() if w > 0.0)
        if total <= 0.0:
            return
        d = vert[self.deform_layer]
        for bname, w in wdict.items():
            if w > 0.0:
                d[self.vg_index(bname)] = w / total

    def add_loft(
        self,
        rings,
        mat,
        cap_start=True,
        cap_end=True,
        uv_u_scale=1.0,
        uv_v_scale=1.0,
        smooth=True,
    ):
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
                    f.smooth = smooth
                    for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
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
                    f.smooth = smooth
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
                    f.smooth = smooth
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
        n_seg=14,
        profile_fn=None,
        cap_start=True,
        cap_end=True,
        uv_u_scale=1.0,
        uv_v_scale=1.0,
        twist_fn=None,
        smooth=True,
    ):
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

            if i == 0:
                up_ref = Vector((0.0, -1.0, 0.0)) if abs(tang.z) > 0.9 else Vector((0.0, 0.0, 1.0))
                right = tang.cross(up_ref)
                if right.length < 1e-5:
                    right = prev_right
                else:
                    right.normalize()
            else:
                proj = prev_right - tang * prev_right.dot(tang)
                if proj.length < 1e-5:
                    right = prev_right
                else:
                    right = proj.normalized()
            fwd = right.cross(tang).normalized()
            prev_right = right

            u_frac = i / max(1, n - 1)
            if twist_fn is not None:
                ang = twist_fn(u_frac)
                ca, sa = math.cos(ang), math.sin(ang)
                r2 = right * ca + fwd * sa
                f2 = -right * sa + fwd * ca
                right, fwd = r2, f2

            rx = radii_x[i]
            ry = radii_y[i]
            pts = []
            for s in range(n_seg):
                th = (s / n_seg) * math.pi * 2.0
                scale_r, ox, oy = 1.0, 0.0, 0.0
                if profile_fn is not None:
                    scale_r, ox, oy = profile_fn(u_frac, th)
                lx = math.cos(th) * rx * scale_r + ox
                ly = math.sin(th) * ry * scale_r + oy
                pts.append(c + right * lx + fwd * ly)
            rings.append((pts, weights_list[i]))

        self.add_loft(
            rings,
            mat,
            cap_start=cap_start,
            cap_end=cap_end,
            uv_u_scale=uv_u_scale,
            uv_v_scale=uv_v_scale,
            smooth=smooth,
        )

    def add_sculpted_ellipsoid(
        self,
        center,
        rx,
        ry,
        rz,
        weights,
        mat,
        n_seg=18,
        n_rings=12,
        rot_euler=(0.0, 0.0, 0.0),
        deform_fn=None,
        smooth=True,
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
        self.add_loft(rings, mat, cap_start=True, cap_end=True, smooth=smooth)

    def add_blade_horn(
        self,
        ctrl_pts,
        weights,
        mat,
        samples_per_seg=4,
        ridge_aspect=0.58,
        twist_deg=0.0,
        smooth=False,
    ):
        """Swept faceted/diamond-cross-section volcanic obsidian horn or blade spike."""
        cr = catmull_rom(ctrl_pts, samples_per_seg=samples_per_seg)

        def blade_prof(u_f, th):
            # 6-sided diamond/kite ridge cross-section for razor edges
            ridge = 1.0 + 0.22 * (abs(math.cos(th)) ** 3.0) - 0.14 * (abs(math.sin(th)) ** 1.5)
            # Subtle serration notches along the trailing edge
            serr = 1.0 + 0.10 * math.sin(u_f * math.pi * 10.0) * max(0.0, math.cos(th)) * (1.0 - u_f)
            return max(0.25, ridge * serr), 0.0, 0.0

        self.add_sculpted_tube(
            centers=[p[0] for p in cr],
            radii_x=[p[1] for p in cr],
            radii_y=[p[1] * ridge_aspect for p in cr],
            weights_list=[weights for _ in cr],
            mat=mat,
            n_seg=6,
            profile_fn=blade_prof,
            twist_fn=(lambda uf: math.radians(twist_deg) * uf) if abs(twist_deg) > 1e-3 else None,
            smooth=smooth,
        )

    def add_crystal_shard(self, center, rx, ry, rz, weights, mat, rot_euler=(0.0, 0.0, 0.0)):
        """Sharp razor double-pointed soul-flame diamond shard (sleek crystal spear, never blobby)."""
        rot_m = Euler(rot_euler, "XYZ").to_matrix()
        c = Vector(center)
        rings = []
        levels = [
            (-rz, 0.002, 0.002),
            (-rz * 0.22, rx, ry),
            (rz * 0.20, rx * 0.65, ry * 0.60),
            (rz, 0.002, 0.002),
        ]
        n_seg = 4
        for lz, srx, sry in levels:
            pts = []
            for s in range(n_seg):
                th = (s / n_seg) * math.pi * 2.0 + math.pi * 0.25
                pts.append(c + rot_m @ Vector((math.cos(th) * srx, math.sin(th) * sry, lz)))
            rings.append((pts, weights))
        self.add_loft(rings, mat, cap_start=True, cap_end=True, smooth=False)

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
# 3. ARMATURE & NLA ANIMATION ENGINE (BLENDER 5.3 SAFE)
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


def set_world_scale(pb, sx=1.0, sy=1.0, sz=1.0):
    pb.scale = (sx, sy, sz)


def bake_action_to_nla(arm_obj, clip_name, num_frames, pose_fn, loop=True, step=1):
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
            pb.scale = (1.0, 1.0, 1.0)

    sample_frames = list(range(0, num_frames, max(1, step)))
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
            if pb.location.length > 1e-5 or pb.name in ("Root", "Spine_Low", "SoulOrbit"):
                pb.keyframe_insert(data_path="location", frame=f)
            if (Vector(pb.scale) - Vector((1.0, 1.0, 1.0))).length > 1e-4:
                pb.keyframe_insert(data_path="scale", frame=f)

    reset_bones()
    bpy.ops.object.mode_set(mode="OBJECT")

    track = arm_obj.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, 0, action)
    strip.action_frame_start = 0
    strip.action_frame_end = num_frames
    arm_obj.animation_data.action = None
    return action


def export_demon_glb(out_path: Path, arm_obj, mesh_obj) -> Path:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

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
    return out_path


# ==============================================================================
# 4. SHADOW FIEND (NEVERMORE) x AKURYO WRAITH SCULPT & RIG
# ==============================================================================

def build_akuryo_shadowfiend(mats):
    # Exact required hierarchical bone roster:
    # Root, Tail_1..3, Spine_Low, Spine_Mid, Chest, Neck, Head, Jaw,
    # Shoulder_L/R, UpperArm_L/R, Forearm_L/R, Hand_L/R, SoulOrbit
    bones = [
        ("Root", None, (0.0, 0.0, 0.0), (0.0, 0.0, 0.25)),
        ("Spine_Low", "Root", (0.0, 0.02, 1.04), (0.0, 0.00, 1.28)),
        ("Tail_1", "Spine_Low", (0.0, 0.04, 1.04), (0.0, 0.22, 0.72)),
        ("Tail_2", "Tail_1", (0.0, 0.22, 0.72), (0.0, 0.36, 0.36)),
        ("Tail_3", "Tail_2", (0.0, 0.36, 0.36), (0.0, 0.48, 0.05)),
        ("Spine_Mid", "Spine_Low", (0.0, 0.00, 1.28), (0.0, -0.04, 1.52)),
        ("Chest", "Spine_Mid", (0.0, -0.04, 1.52), (0.0, -0.10, 1.82)),
        ("Neck", "Chest", (0.0, -0.10, 1.82), (0.0, -0.16, 1.92)),
        ("Head", "Neck", (0.0, -0.16, 1.92), (0.0, -0.24, 2.12)),
        ("Jaw", "Head", (0.0, -0.18, 1.89), (0.0, -0.32, 1.83)),
        ("Shoulder_L", "Chest", (0.20, -0.04, 1.74), (0.44, -0.03, 1.80)),
        ("UpperArm_L", "Shoulder_L", (0.44, -0.03, 1.72), (0.64, 0.02, 1.36)),
        ("Forearm_L", "UpperArm_L", (0.64, 0.02, 1.36), (0.58, -0.28, 1.12)),
        ("Hand_L", "Forearm_L", (0.58, -0.28, 1.12), (0.56, -0.44, 0.96)),
        ("Shoulder_R", "Chest", (-0.20, -0.04, 1.74), (-0.44, -0.03, 1.80)),
        ("UpperArm_R", "Shoulder_R", (-0.44, -0.03, 1.72), (-0.64, 0.02, 1.36)),
        ("Forearm_R", "UpperArm_R", (-0.64, 0.02, 1.36), (-0.58, -0.28, 1.12)),
        ("Hand_R", "Forearm_R", (-0.58, -0.28, 1.12), (-0.56, -0.44, 0.96)),
        ("SoulOrbit", "Chest", (0.0, 0.04, 1.64), (0.0, 0.24, 1.64)),
    ]
    arm = create_armature("Demon_Akuryo_ShadowFiend", bones)
    mb = RiggedMeshBuilder("Demon_Akuryo_Mesh")

    # ------------------------------------------------------------------
    # 1. TAPERING VOLCANIC-SHADOW VORTEX TAIL (Z=1.14m waist -> Z=0.05m tip, NO LEGS!)
    # ------------------------------------------------------------------
    tail_ctrl = [
        (Vector((0.00, 0.03, 1.14)), 0.125),
        (Vector((0.00, 0.05, 0.98)), 0.150),
        (Vector((0.00, 0.14, 0.78)), 0.136),
        (Vector((0.01, 0.25, 0.56)), 0.112),
        (Vector((-0.02, 0.36, 0.34)), 0.082),
        (Vector((0.02, 0.44, 0.16)), 0.044),
        (Vector((0.00, 0.50, 0.05)), 0.010),
    ]
    tail_cr = catmull_rom(tail_ctrl, samples_per_seg=4)
    tail_w = []
    for i in range(len(tail_cr)):
        uf = i / max(1, len(tail_cr) - 1)
        if uf < 0.34:
            k = uf / 0.34
            tail_w.append({"Spine_Low": 1.0 - k * 0.60, "Tail_1": k * 0.60})
        elif uf < 0.68:
            k = (uf - 0.34) / 0.34
            tail_w.append({"Tail_1": 1.0 - k * 0.65, "Tail_2": k * 0.65})
        else:
            k = (uf - 0.68) / 0.32
            tail_w.append({"Tail_2": 1.0 - k * 0.65, "Tail_3": k * 0.65})

    def tail_vortex_prof(uf, th):
        flute = 0.20 * math.sin(th * 5.0 - uf * 8.0) * min(1.0, uf * 2.2)
        keel = 0.14 * max(0.0, math.sin(th))
        return max(0.35, 1.0 + flute + keel), 0.0, 0.0

    mb.add_sculpted_tube(
        centers=[p[0] for p in tail_cr],
        radii_x=[p[1] for p in tail_cr],
        radii_y=[p[1] * 0.88 for p in tail_cr],
        weights_list=tail_w,
        mat=mats["smoke"],
        n_seg=16,
        profile_fn=tail_vortex_prof,
        cap_start=True,
        cap_end=True,
    )

    # Jagged Volcanic Obsidian Waist Tassets / Skirt-Fangs bridging torso & smoke vortex seamlessly!
    for wi in range(6):
        ang = (wi / 6.0) * math.pi * 2.0 + 0.35
        ca, sa = math.cos(ang), math.sin(ang)
        mb.add_blade_horn(
            [
                (Vector((ca * 0.13, sa * 0.10 + 0.02, 1.15)), 0.052),
                (Vector((ca * 0.18, sa * 0.14 + 0.04, 1.01)), 0.040),
                (Vector((ca * 0.22, sa * 0.18 + 0.08, 0.84)), 0.006),
            ],
            {"Spine_Low": 0.75, "Tail_1": 0.25},
            mats["horn"],
            samples_per_seg=3,
            ridge_aspect=0.45,
            smooth=False,
        )

    # 5 Smooth Sweeping Helical Obsidian-Smoke Tendrils spiraling organically around the tail
    tendril_specs = [
        (15.0, 0.98, 0.12, 0.26, 0.22, 0.046),
        (88.0, 0.92, 0.08, 0.29, 0.26, 0.050),
        (162.0, 0.95, 0.14, 0.27, 0.22, 0.044),
        (235.0, 0.88, 0.09, 0.29, 0.25, 0.048),
        (308.0, 0.98, 0.16, 0.25, 0.19, 0.042),
    ]
    for ang_d, z_top, z_bot, r_mid, r_tip, thick in tendril_specs:
        a0 = math.radians(ang_d)
        ctrl = []
        for st in range(5):
            f = st / 4.0
            ang_s = a0 + f * 1.55
            rr = 0.09 * (1.0 - f) + r_mid * math.sin(f * math.pi * 0.85) + r_tip * (f ** 1.3) * 0.45
            y_back = 0.05 + 0.36 * (f ** 1.2)
            zz = z_top * (1.0 - f) + z_bot * f
            rad = thick * (0.35 + 0.65 * math.sin(clamp01(f * 0.95) * math.pi))
            if st == 4:
                rad = 0.004
            ctrl.append((Vector((math.cos(ang_s) * rr, math.sin(ang_s) * rr + y_back, zz)), rad))
        t_pts = catmull_rom(ctrl, samples_per_seg=5)
        tw = []
        for k_i in range(len(t_pts)):
            kf = k_i / max(1, len(t_pts) - 1)
            if kf < 0.36:
                tw.append({"Tail_1": 0.75, "Spine_Low": 0.25})
            elif kf < 0.72:
                tw.append({"Tail_2": 0.75, "Tail_1": 0.25})
            else:
                tw.append({"Tail_3": 0.85, "Tail_2": 0.15})
        mb.add_sculpted_tube(
            [p[0] for p in t_pts],
            [p[1] for p in t_pts],
            [p[1] * 0.28 for p in t_pts],
            tw,
            mats["smoke"],
            n_seg=10,
            twist_fn=lambda uf: uf * 0.9,
            smooth=True,
        )

    # Trailing Razor Soul-Ember Shards swirling around the base
    base_shards = [
        ((0.36, -0.06, 0.36), 0.024, 0.018, 0.085, (0.35, 0.2, 0.5), {"Tail_2": 0.7, "Tail_3": 0.3}),
        ((-0.38, 0.06, 0.44), 0.026, 0.020, 0.095, (-0.25, -0.4, 0.2), {"Tail_2": 0.8, "Tail_1": 0.2}),
        ((0.26, 0.42, 0.22), 0.022, 0.016, 0.080, (0.5, -0.2, 1.1), {"Tail_3": 0.9, "Tail_2": 0.1}),
        ((-0.24, 0.44, 0.18), 0.020, 0.015, 0.075, (-0.4, 0.3, 0.8), {"Tail_3": 0.9, "Tail_2": 0.1}),
        ((0.46, 0.24, 0.62), 0.024, 0.018, 0.085, (0.2, 0.5, -0.4), {"Tail_1": 0.8, "Tail_2": 0.2}),
    ]
    for pos, rx, ry, rz, rot_e, w_d in base_shards:
        mb.add_crystal_shard(pos, rx, ry, rz, w_d, mats["shard"], rot_euler=rot_e)

    # ------------------------------------------------------------------
    # 2. BROAD MUSCULAR HUNCHED DEMONIC TORSO (V-TAPER + OPEN SOUL FURNACE)
    # ------------------------------------------------------------------
    torso_spine = [
        (0.00, 0.04, 1.02),   # pinched waist
        (0.00, 0.02, 1.16),   # lower obliques
        (0.00, -0.01, 1.32),  # mid abdomen
        (0.00, -0.04, 1.50),  # ribcage chest
        (0.00, -0.08, 1.68),  # broad upper pecs / lats
        (0.00, -0.11, 1.81),  # hunched trapezius
        (0.00, -0.15, 1.91),  # neck root
    ]
    torso_rx = [0.145, 0.175, 0.225, 0.315, 0.410, 0.320, 0.135]
    torso_ry = [0.115, 0.135, 0.165, 0.215, 0.245, 0.205, 0.125]
    torso_w = [
        {"Spine_Low": 0.85, "Tail_1": 0.15},
        {"Spine_Low": 0.85, "Spine_Mid": 0.15},
        {"Spine_Low": 0.25, "Spine_Mid": 0.75},
        {"Spine_Mid": 0.45, "Chest": 0.55},
        {"Chest": 0.90, "Neck": 0.10},
        {"Chest": 0.70, "Neck": 0.30},
        {"Neck": 0.80, "Head": 0.20},
    ]

    def sf_torso_prof(uf, th):
        # note in add_sculpted_tube: right = +X, fwd = -Y when tangent ~ +Z? Let's compute:
        # tang=(0,0,1), up_ref=(0,-1,0) -> right = (0,0,1)x(0,-1,0) = (1,0,0), fwd = (1,0,0)x(0,0,1) = (0,-1,0)
        # So sin(th) > 0 is -Y (FRONT of torso!), sin(th) < 0 is +Y (BACK of torso!)
        front = max(0.0, math.sin(th))
        back = max(0.0, -math.sin(th))
        sides = abs(math.cos(th))

        # Deep concave chest cavity for the blazing Soul Furnace (uf in 0.34..0.76)
        cavity_z = math.exp(-((uf - 0.56) / 0.20) ** 2)
        cavity_x = math.exp(-((math.cos(th)) / 0.44) ** 2)
        furnace_indent = -0.52 * front * cavity_z * cavity_x

        # Thick muscular pectoral / lat framing ridges around the furnace
        pec_ridge = 0.22 * front * math.exp(-((abs(math.cos(th)) - 0.62) / 0.20) ** 2) * math.exp(-((uf - 0.68) / 0.18) ** 2)
        lat_flare = 0.20 * (sides ** 1.4) * math.exp(-((uf - 0.68) / 0.20) ** 2)
        hunch_trap = 0.28 * back * math.exp(-((uf - 0.76) / 0.20) ** 2)
        spine_ridge = 0.14 * back * math.exp(-((math.cos(th)) / 0.20) ** 2)

        return max(0.28, 1.0 + furnace_indent + pec_ridge + lat_flare + hunch_trap + spine_ridge), 0.0, 0.0

    mb.add_sculpted_tube(
        centers=torso_spine,
        radii_x=torso_rx,
        radii_y=torso_ry,
        weights_list=torso_w,
        mat=mats["skin"],
        n_seg=22,
        profile_fn=sf_torso_prof,
        cap_start=True,
        cap_end=True,
    )

    # BLAZING MOLTEN SOUL FURNACE CORE INSIDE THE CHEST CAVITY!
    def furnace_deform(lx, ly, lz, u_f, th):
        facet = 1.0 + 0.14 * math.sin(th * 5.0 + lz * 20.0)
        return lx * facet, ly * facet, lz

    mb.add_sculpted_ellipsoid(
        center=(0.0, -0.155, 1.50),
        rx=0.145,
        ry=0.105,
        rz=0.185,
        weights={"Chest": 0.75, "Spine_Mid": 0.25},
        mat=mats["core"],
        n_seg=12,
        n_rings=8,
        deform_fn=furnace_deform,
        smooth=False,
    )
    # Inner jagged hellfire flame tongues bursting slightly inside chest pit
    for f_i, (fx, fz, f_rot) in enumerate([
        (-0.04, 1.56, (0.2, 0.3, 0.2)),
        (0.05, 1.48, (-0.1, -0.3, -0.3)),
        (0.00, 1.40, (0.3, 0.1, 0.5)),
    ]):
        mb.add_crystal_shard(
            (fx, -0.21, fz),
            0.036,
            0.032,
            0.095,
            {"Chest": 0.75, "Spine_Mid": 0.25},
            mats["core"],
            rot_euler=f_rot,
        )

    # SPLIT CHARRED RIBCAGE PLATES WRAPPING OVER THE BLAZING SOUL FURNACE! (4 pairs L/R)
    rib_specs = [
        # (z_root, z_tip, x_root, x_mid, x_tip, y_root, y_tip, rad_root)
        (1.66, 1.62, 0.28, 0.24, 0.045, -0.08, -0.265, 0.036),
        (1.55, 1.51, 0.26, 0.22, 0.040, -0.06, -0.260, 0.033),
        (1.44, 1.40, 0.23, 0.19, 0.048, -0.04, -0.245, 0.030),
        (1.33, 1.30, 0.19, 0.16, 0.060, -0.02, -0.220, 0.026),
    ]
    for r_idx, (zr, zt, xr, xm, xt, yr, yt, rr) in enumerate(rib_specs):
        rw = {"Chest": 0.85, "Spine_Mid": 0.15} if r_idx < 2 else {"Chest": 0.45, "Spine_Mid": 0.55}
        for sgn in (-1.0, 1.0):
            rib_pts = [
                (Vector((sgn * (xr * 0.75), yr + 0.05, zr)), rr * 0.85),
                (Vector((sgn * xr, yr - 0.04, zr)), rr),
                (Vector((sgn * xm, (yr + yt) * 0.5 - 0.05, (zr + zt) * 0.5)), rr * 0.88),
                (Vector((sgn * (xt + 0.04), yt - 0.015, zt + 0.01)), rr * 0.55),
                (Vector((sgn * xt, yt + 0.02, zt - 0.01)), 0.006),
            ]
            mb.add_blade_horn(rib_pts, rw, mats["horn"], samples_per_seg=3, ridge_aspect=0.65, smooth=False)

    # JAGGED DORSAL SPINE SPIKES DOWN THE HUNCHED BACK (+Y)
    spine_spikes = [
        (1.80, -0.02, 0.22, 0.22, 0.052, {"Chest": 0.9, "Neck": 0.1}),
        (1.66, 0.03, 0.24, 0.23, 0.050, {"Chest": 0.9, "Spine_Mid": 0.1}),
        (1.50, 0.06, 0.21, 0.20, 0.044, {"Spine_Mid": 0.8, "Chest": 0.2}),
        (1.34, 0.09, 0.18, 0.16, 0.038, {"Spine_Mid": 0.7, "Spine_Low": 0.3}),
        (1.18, 0.11, 0.15, 0.13, 0.032, {"Spine_Low": 0.8, "Tail_1": 0.2}),
    ]
    for sz, sy, reach_y, reach_z, srad, sw in spine_spikes:
        sp_pts = [
            (Vector((0.0, sy, sz)), srad),
            (Vector((0.0, sy + reach_y * 0.55, sz + reach_z * 0.45)), srad * 0.62),
            (Vector((0.0, sy + reach_y, sz + reach_z)), 0.005),
        ]
        mb.add_blade_horn(sp_pts, sw, mats["horn"], samples_per_seg=2, ridge_aspect=0.52, smooth=False)

    # Twin Back Scapula Wing-Spikes (gives awesome menacing back silhouette in RTS view!)
    for sgn in (-1.0, 1.0):
        mb.add_blade_horn(
            [
                (Vector((sgn * 0.18, 0.04, 1.66)), 0.048),
                (Vector((sgn * 0.26, 0.18, 1.76)), 0.032),
                (Vector((sgn * 0.30, 0.32, 1.88)), 0.006),
            ],
            {"Chest": 0.9, "Shoulder_" + ("L" if sgn > 0 else "R"): 0.1},
            mats["horn"],
            samples_per_seg=2,
            ridge_aspect=0.50,
            smooth=False,
        )

    # ------------------------------------------------------------------
    # 3. ICONIC HUGE JAGGED CURVED OBSIDIAN SHOULDER PAULDRONS / SPIKES
    # ------------------------------------------------------------------
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        b_sh = f"Shoulder_{side}"
        b_arm = f"UpperArm_{side}"
        sh_w = {b_sh: 0.85, "Chest": 0.15}

        # Heavy volcanic obsidian shoulder armor cap
        def pauldron_deform(lx, ly, lz, u_f, th):
            ridge = 1.0 + 0.18 * math.cos(th * 4.0)
            flare = 1.0 + 0.25 * max(0.0, lz / 0.14)
            return lx * ridge * flare, ly * ridge, lz

        mb.add_sculpted_ellipsoid(
            center=(sgn * 0.38, -0.03, 1.78),
            rx=0.20,
            ry=0.17,
            rz=0.14,
            weights=sh_w,
            mat=mats["horn"],
            n_seg=10,
            n_rings=6,
            rot_euler=(0.0, math.radians(-sgn * 18.0), 0.0),
            deform_fn=pauldron_deform,
            smooth=False,
        )

        # Glowing volcanic fissure plate nestled on shoulder
        mb.add_crystal_shard(
            (sgn * 0.39, -0.06, 1.79),
            0.075,
            0.065,
            0.085,
            sh_w,
            mats["core"],
            rot_euler=(0.2, math.radians(-sgn * 25.0), 0.0),
        )

        # TIER 1: MASSIVE SWEPT-UPWARD CURVED SHOULDER BLADE-HORN (Z up to 2.24m!)
        main_horn_pts = [
            (Vector((sgn * 0.34, -0.02, 1.74)), 0.105),
            (Vector((sgn * 0.52, 0.01, 1.88)), 0.082),
            (Vector((sgn * 0.64, 0.07, 2.06)), 0.052),
            (Vector((sgn * 0.68, 0.16, 2.24)), 0.008),
        ]
        mb.add_blade_horn(main_horn_pts, sh_w, mats["horn"], samples_per_seg=4, ridge_aspect=0.58, twist_deg=sgn * 16.0, smooth=False)

        # TIER 2: HUGE OUTER SWEEPING VOLCANIC SPIKE
        outer_horn_pts = [
            (Vector((sgn * 0.42, -0.01, 1.71)), 0.082),
            (Vector((sgn * 0.62, 0.04, 1.80)), 0.062),
            (Vector((sgn * 0.78, 0.13, 1.94)), 0.035),
            (Vector((sgn * 0.85, 0.22, 2.05)), 0.006),
        ]
        mb.add_blade_horn(outer_horn_pts, sh_w, mats["horn"], samples_per_seg=3, ridge_aspect=0.55, smooth=False)

        # TIER 3: FIERCE INNER COLLAR RAZOR SPIKE framing the skull
        inner_horn_pts = [
            (Vector((sgn * 0.25, -0.06, 1.81)), 0.062),
            (Vector((sgn * 0.31, -0.10, 1.95)), 0.042),
            (Vector((sgn * 0.37, -0.14, 2.09)), 0.006),
        ]
        mb.add_blade_horn(inner_horn_pts, sh_w, mats["horn"], samples_per_seg=3, ridge_aspect=0.55, smooth=False)

        # TIER 4: REAR SHOULDER BLADE FIN
        rear_horn_pts = [
            (Vector((sgn * 0.34, 0.06, 1.76)), 0.065),
            (Vector((sgn * 0.46, 0.20, 1.88)), 0.040),
            (Vector((sgn * 0.54, 0.34, 2.00)), 0.006),
        ]
        mb.add_blade_horn(rear_horn_pts, sh_w, mats["horn"], samples_per_seg=3, ridge_aspect=0.52, smooth=False)

    # ------------------------------------------------------------------
    # 4. TERRIFYING DEMON SKULL-HEAD (4 HORNS, BLAZING EYES, FANGED JAW)
    # ------------------------------------------------------------------
    def skull_deform(lx, ly, lz, u_f, th):
        is_front = max(0.0, -ly / 0.16)
        # Elongated predatory snout ridge jutting forward (-Y) in mid-lower face
        if lz < 0.04 and ly < 0.0:
            snout = math.exp(-((lx) / 0.075) ** 2) * is_front
            ly -= 0.055 * snout
        # Deep sunken angry V-brow ridges overhanging the eyes
        brow = math.exp(-((lz - 0.045) / 0.032) ** 2) * is_front * (1.0 - 0.4 * abs(lx / 0.12))
        ly -= 0.042 * brow
        # Deep sunken eye sockets right under the brow
        eye_l = math.exp(-(((abs(lx) - 0.058) / 0.030) ** 2 + ((lz - 0.008) / 0.024) ** 2))
        ly += 0.048 * eye_l * is_front
        # Sharp sunken hollow cheeks & zygomatic bone ridge
        cheek_hollow = math.exp(-(((abs(lx) - 0.070) / 0.028) ** 2 + ((lz + 0.045) / 0.035) ** 2))
        lx *= (1.0 - 0.16 * cheek_hollow * is_front)
        # Tapered gaunt back cranium
        if ly > 0.02:
            lx *= 0.88
            ly *= 1.18
        # Narrow upper-jaw muzzle rim
        if lz < -0.05:
            lx *= 0.78
        return lx, ly, lz

    mb.add_sculpted_ellipsoid(
        center=(0.0, -0.21, 2.01),
        rx=0.142,
        ry=0.175,
        rz=0.155,
        weights={"Head": 0.94, "Neck": 0.06},
        mat=mats["skin"],
        n_seg=20,
        n_rings=14,
        rot_euler=(math.radians(14.0), 0.0, 0.0),
        deform_fn=skull_deform,
        smooth=True,
    )

    # Angular Obsidian Brow Crest / Crown Ridge
    for sgn in (-1.0, 1.0):
        brow_pts = [
            (Vector((0.0, -0.392, 2.022)), 0.026),
            (Vector((sgn * 0.068, -0.374, 2.060)), 0.030),
            (Vector((sgn * 0.120, -0.290, 2.078)), 0.024),
            (Vector((sgn * 0.130, -0.195, 2.062)), 0.011),
        ]
        mb.add_blade_horn(brow_pts, {"Head": 1.0}, mats["horn"], samples_per_seg=3, ridge_aspect=0.70, smooth=False)

    # 4 DRAMATIC SWEPT-BACK CURVED JAGGED OBSIDIAN HORNS (Tips reach Z=2.35m!)
    for sgn in (-1.0, 1.0):
        # Outer Massive Sweeping Horns (Z tip = 2.35m)
        outer_head_horn = [
            (Vector((sgn * 0.100, -0.20, 2.07)), 0.055),
            (Vector((sgn * 0.195, -0.12, 2.16)), 0.040),
            (Vector((sgn * 0.280, 0.02, 2.26)), 0.025),
            (Vector((sgn * 0.315, 0.16, 2.35)), 0.005),
        ]
        mb.add_blade_horn(outer_head_horn, {"Head": 1.0}, mats["horn"], samples_per_seg=4, ridge_aspect=0.62, twist_deg=sgn * 20.0, smooth=False)

        # Inner Fierce Brow Horns
        inner_head_horn = [
            (Vector((sgn * 0.054, -0.32, 2.07)), 0.036),
            (Vector((sgn * 0.088, -0.26, 2.16)), 0.025),
            (Vector((sgn * 0.118, -0.14, 2.24)), 0.014),
            (Vector((sgn * 0.132, -0.02, 2.28)), 0.004),
        ]
        mb.add_blade_horn(inner_head_horn, {"Head": 1.0}, mats["horn"], samples_per_seg=3, ridge_aspect=0.58, smooth=False)

    # BLAZING MOLTEN PREDATORY EYES (fiercely slanted right under the angry brow crest!)
    for sgn in (-1.0, 1.0):
        mb.add_sculpted_ellipsoid(
            center=(sgn * 0.056, -0.376, 2.012),
            rx=0.034,
            ry=0.026,
            rz=0.015,
            weights={"Head": 1.0},
            mat=mats["core"],
            n_seg=10,
            n_rings=6,
            rot_euler=(math.radians(6.0), math.radians(-sgn * 24.0), math.radians(sgn * 18.0)),
            smooth=False,
        )

    # WIDE OPEN FANGED DEMONIC JAW (articulated 'Jaw' bone) + HELLFIRE THROAT GLOW
    jaw_pts = [
        (Vector((-0.098, -0.175, 1.905)), 0.030),
        (Vector((-0.084, -0.270, 1.842)), 0.028),
        (Vector((-0.044, -0.355, 1.805)), 0.026),
        (Vector((0.000, -0.376, 1.796)), 0.027),
        (Vector((0.044, -0.355, 1.805)), 0.026),
        (Vector((0.084, -0.270, 1.842)), 0.028),
        (Vector((0.098, -0.175, 1.905)), 0.030),
    ]
    mb.add_sculpted_tube(
        [p[0] for p in jaw_pts],
        [p[1] for p in jaw_pts],
        [p[1] * 0.85 for p in jaw_pts],
        [{"Jaw": 0.90, "Head": 0.10} for _ in jaw_pts],
        mats["skin"],
        n_seg=8,
        cap_start=True,
        cap_end=True,
        smooth=False,
    )
    # Sharp demonic chin spike!
    mb.add_blade_horn(
        [
            (Vector((0.0, -0.36, 1.795)), 0.025),
            (Vector((0.0, -0.40, 1.745)), 0.015),
            (Vector((0.0, -0.42, 1.695)), 0.003),
        ],
        {"Jaw": 1.0},
        mats["horn"],
        samples_per_seg=2,
        smooth=False,
    )

    # Blazing Crimson Hellfire Throat Glow tucked DEEP inside the dark fanged maw
    mb.add_sculpted_ellipsoid(
        center=(0.0, -0.245, 1.892),
        rx=0.042,
        ry=0.046,
        rz=0.032,
        weights={"Head": 0.65, "Jaw": 0.35},
        mat=mats["core"],
        n_seg=10,
        n_rings=6,
        smooth=False,
    )

    # RAZOR-SHARP BONE FANGS (Upper maxilla + Lower Jaw)
    upper_fangs = [
        (-0.054, -0.335, 1.922, 0.014, 0.056, -0.008),  # huge L/R canine tusks
        (0.054, -0.335, 1.922, 0.014, 0.056, 0.008),
        (-0.029, -0.362, 1.920, 0.010, 0.038, -0.003),
        (0.029, -0.362, 1.920, 0.010, 0.038, 0.003),
        (-0.010, -0.370, 1.918, 0.009, 0.032, 0.0),
        (0.010, -0.370, 1.918, 0.009, 0.032, 0.0),
    ]
    for fx, fy, fz, fr, fl, fout in upper_fangs:
        mb.add_sculpted_tube(
            [Vector((fx, fy, fz)), Vector((fx + fout, fy - 0.008, fz - fl * 0.5)), Vector((fx + fout * 0.5, fy - 0.004, fz - fl))],
            [fr, fr * 0.55, 0.0015],
            [fr * 0.85, fr * 0.45, 0.0015],
            [{"Head": 1.0}] * 3,
            mats["fang"],
            n_seg=6,
            smooth=False,
        )

    lower_fangs = [
        (-0.046, -0.340, 1.810, 0.013, 0.050, -0.005),
        (0.046, -0.340, 1.810, 0.013, 0.050, 0.005),
        (-0.018, -0.366, 1.805, 0.009, 0.034, 0.0),
        (0.018, -0.366, 1.805, 0.009, 0.034, 0.0),
    ]
    for fx, fy, fz, fr, fl, fout in lower_fangs:
        mb.add_sculpted_tube(
            [Vector((fx, fy, fz)), Vector((fx + fout, fy - 0.006, fz + fl * 0.5)), Vector((fx + fout * 0.4, fy - 0.002, fz + fl))],
            [fr, fr * 0.55, 0.0015],
            [fr * 0.85, fr * 0.45, 0.0015],
            [{"Jaw": 1.0}] * 3,
            mats["fang"],
            n_seg=6,
            smooth=False,
        )

    # ------------------------------------------------------------------
    # 5. LONG MUSCULAR PREDATORY ARMS & GIANT 0.35m RAZOR CLAWS
    # ------------------------------------------------------------------
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        b_sh = f"Shoulder_{side}"
        b_arm = f"UpperArm_{side}"
        b_fore = f"Forearm_{side}"
        b_hand = f"Hand_{side}"

        # Continuous seamless loft: Shoulder -> Bicep -> Elbow -> Forearm -> Wrist -> Broad Armored Palm!
        arm_raw = [
            (Vector((sgn * 0.38, -0.03, 1.74)), 0.112),   # powerful deltoid socket
            (Vector((sgn * 0.52, -0.01, 1.56)), 0.090),   # thick muscular bicep/tricep
            (Vector((sgn * 0.65, 0.02, 1.36)), 0.080),    # armored elbow
            (Vector((sgn * 0.62, -0.12, 1.24)), 0.082),   # thick muscular forearm
            (Vector((sgn * 0.58, -0.28, 1.12)), 0.062),   # wrist (Hand_L pivot!)
            (Vector((sgn * 0.565, -0.355, 1.055)), 0.084),# broad armored palm
            (Vector((sgn * 0.555, -0.415, 0.995)), 0.068),# knuckle ridge
        ]
        arm_cr = catmull_rom(arm_raw, samples_per_seg=3)
        # 7 control pts -> 6 segments * 3 + 1 = 19 rings; wrist (index 4) is at ring 12 (frac = 12/18 = 0.667)
        arm_w = []
        for idx in range(len(arm_cr)):
            frac = idx / max(1, len(arm_cr) - 1)
            if frac < 0.14:
                arm_w.append({b_sh: 0.40, b_arm: 0.60})
            elif frac < 0.32:
                arm_w.append({b_arm: 0.90, b_fore: 0.10})
            elif frac < 0.58:
                k = clamp01((frac - 0.32) / 0.26)
                arm_w.append({b_arm: max(0.0, 0.45 * (1.0 - k)), b_fore: 0.55 + 0.45 * k})
            elif frac < 0.72:
                k = clamp01((frac - 0.58) / 0.14)
                arm_w.append({b_fore: 1.0 - k, b_hand: k})
            else:
                arm_w.append({b_hand: 1.0})

        def sf_arm_prof(u_f, th):
            sinew = 0.12 * math.cos(th * 4.0)
            palm_flat = -0.34 * smoothstep((u_f - 0.70) / 0.25) * (math.sin(th) ** 2)
            return max(0.35, 1.0 + sinew + palm_flat), 0.0, 0.0

        mb.add_sculpted_tube(
            [p[0] for p in arm_cr],
            [p[1] for p in arm_cr],
            [p[1] * 0.88 for p in arm_cr],
            arm_w,
            mats["skin"],
            n_seg=12,
            profile_fn=sf_arm_prof,
        )

        # Jagged Elbow Bone Spur (huge swept-back volcanic spike off the elbow!)
        mb.add_blade_horn(
            [
                (Vector((sgn * 0.63, 0.02, 1.36)), 0.052),
                (Vector((sgn * 0.72, 0.16, 1.45)), 0.032),
                (Vector((sgn * 0.78, 0.30, 1.56)), 0.005),
            ],
            {b_arm: 0.55, b_fore: 0.45},
            mats["horn"],
            samples_per_seg=2,
            ridge_aspect=0.52,
            smooth=False,
        )

        # Twin Forearm Bone Spurs jutting along the outer forearm
        for sp_t, (px, py, pz, ox, oy, oz) in enumerate([
            (0.62, -0.10, 1.24, 0.15, 0.13, 0.10),
            (0.60, -0.21, 1.17, 0.12, 0.11, 0.08),
        ]):
            mb.add_blade_horn(
                [
                    (Vector((sgn * px, py, pz)), 0.034 - sp_t * 0.006),
                    (Vector((sgn * (px + ox * 0.55), py + oy * 0.55, pz + oz * 0.55)), 0.022),
                    (Vector((sgn * (px + ox), py + oy, pz + oz)), 0.004),
                ],
                {b_fore: 1.0},
                mats["horn"],
                samples_per_seg=2,
                ridge_aspect=0.55,
                smooth=False,
            )

        # OVERSIZED 4-FINGERED ARTICULATED RAZOR CLAWS (~0.35m long with glowing crimson tips!)
        # Rooted cleanly INSIDE the palm mesh so zero gap ever appears!
        claw_specs = [
            (-0.044, -0.02, 0.012, -0.06, -0.15, -0.15, 0.022),  # inner thumb-claw
            (-0.026, -0.04, -0.005, -0.03, -0.23, -0.23, 0.025), # index claw
            (0.000, -0.05, -0.010, 0.00, -0.26, -0.25, 0.027),   # middle claw (~0.36m)
            (0.028, -0.04, -0.005, 0.03, -0.23, -0.23, 0.024),   # ring claw
            (0.050, -0.02, 0.005, 0.06, -0.18, -0.20, 0.021),    # outer pinky claw
        ]
        palm_base = Vector((sgn * 0.56, -0.39, 1.01))
        for kx, ky, kz, spx, fy, cz, crad in claw_specs:
            k_pos = palm_base + Vector((sgn * kx, ky, kz))
            j1 = k_pos + Vector((sgn * spx * 0.7, fy * 0.55, cz * 0.34))
            j2 = k_pos + Vector((sgn * spx * 0.9, fy * 0.95, cz * 0.74))
            tip = k_pos + Vector((sgn * spx * 0.3, fy * 0.88, cz * 1.18))
            c_pts = catmull_rom(
                [(k_pos, crad), (j1, crad * 0.78), (j2, crad * 0.48), (tip, 0.002)],
                samples_per_seg=3,
            )
            mb.add_sculpted_tube(
                [p[0] for p in c_pts],
                [p[1] for p in c_pts],
                [p[1] * 0.65 for p in c_pts],
                [{b_hand: 1.0} for _ in c_pts],
                mats["claw"],
                n_seg=6,
                smooth=False,
            )

    # ------------------------------------------------------------------
    # 6. FLOATING ORBITING SOUL SHARDS (4 razor-sharp glowing crimson-violet flame crystals)
    # ------------------------------------------------------------------
    orbit_shards = [
        ((0.74, 0.32, 1.88), 0.028, 0.022, 0.115, (0.35, -0.25, 0.6)),
        ((-0.76, 0.28, 1.94), 0.030, 0.024, 0.125, (-0.30, 0.40, -0.4)),
        ((0.46, 0.58, 1.56), 0.024, 0.018, 0.095, (0.50, 0.20, 1.1)),
        ((-0.42, 0.60, 1.62), 0.025, 0.020, 0.100, (-0.45, -0.20, 0.2)),
    ]
    for pos, rx, ry, rz, rot_e in orbit_shards:
        mb.add_crystal_shard(pos, rx, ry, rz, {"SoulOrbit": 1.0}, mats["shard"], rot_euler=rot_e)

    mesh_obj = mb.build_object(arm)

    # ==================================================================
    # 5. DOTA-2 SHADOW FIEND NLA ANIMATIONS (EXACT CLIP NAMES & FRAMES)
    # ==================================================================

    # 1) Idle (48 frames, looping): menacing hover bob, ribcage breathing, jaw snarl, wide-armed sway, tail whip
    def sf_idle(pb, t):
        ph = t * math.pi * 2.0
        s = math.sin(ph)
        c = math.cos(ph)
        s2 = math.sin(ph * 2.0)

        # Hover float-bob + subtle side drift
        set_world_loc(pb["Spine_Low"], 0.035 * s, 0.02 * c, 0.065 * s2)
        set_world_rot(pb["Spine_Low"], 4.0 + 3.5 * c, 4.0 * s, 3.0 * math.sin(ph + 0.4))

        # Chest heaves menacingly as furnace breathes
        breathe = 0.5 + 0.5 * math.sin(ph * 2.0 - 0.5)
        set_world_rot(pb["Spine_Mid"], -3.0 + 4.0 * breathe, 0.0, -3.5 * s)
        set_world_rot(pb["Chest"], 5.0 - 5.5 * breathe, -3.5 * s, 4.0 * c)
        sc_chest = 1.0 + 0.045 * breathe
        set_world_scale(pb["Chest"], sc_chest, 1.0 + 0.03 * breathe, 1.0)

        # Head scanning wickedly + jaw snarling open/closed
        set_world_rot(pb["Neck"], -4.0 + 2.5 * s2, 0.0, 5.0 * s)
        set_world_rot(pb["Head"], -6.0 + 4.0 * math.cos(ph * 2.0), 5.0 * s, 11.0 * s)
        set_world_rot(pb["Jaw"], 8.0 + 12.0 * (0.5 + 0.5 * math.sin(ph * 2.0 - 0.3)), 0.0, 0.0)

        # Wide cocky Shadow Fiend predatory arm hover (Ry(-sgn) flares arms WIDE OUTWARD!)
        for side, sgn in (("L", 1.0), ("R", -1.0)):
            lag = 0.0 if side == "L" else 0.7
            set_world_rot(pb[f"Shoulder_{side}"], 2.0 * math.sin(ph + lag), sgn * (-6.0 - 4.0 * breathe), sgn * 4.0 * c)
            set_world_rot(pb[f"UpperArm_{side}"], -10.0 + 7.0 * math.sin(ph - 0.6 + lag), sgn * (-16.0 - 6.0 * math.cos(ph + lag)), sgn * 6.0 * s)
            set_world_rot(pb[f"Forearm_{side}"], -12.0 + 8.0 * math.sin(ph - 1.1 + lag), sgn * (-6.0), sgn * (6.0 + 5.0 * math.cos(ph + lag)))
            set_world_rot(pb[f"Hand_{side}"], -8.0 + 12.0 * math.sin(ph * 2.0 - 1.5 + lag), sgn * 5.0 * s, 0.0)

        # Serpentine lower smoke-tail whipping gently
        for ti in (1, 2, 3):
            t_ph = ph - ti * 0.85
            amp = 1.0 + 0.35 * (ti - 1)
            set_world_rot(pb[f"Tail_{ti}"], 7.0 * amp * math.sin(t_ph), 9.0 * amp * math.cos(t_ph), 8.0 * amp * math.sin(t_ph + 0.5))

        # Orbiting soul shards
        set_world_loc(pb["SoulOrbit"], 0.0, 0.0, 0.04 * s2)
        set_world_rot(pb["SoulOrbit"], 6.0 * s, 5.0 * c, 360.0 * t)

    # 2) Walk (32 frames, looping): ICONIC DOTA 2 SHADOW FIEND SWAGGER GLIDE!
    def sf_walk(pb, t):
        ph = t * math.pi * 2.0
        s = math.sin(ph)
        c = math.cos(ph)
        s2 = math.sin(ph * 2.0)

        # Arrogant Nevermore swagger: leans back on chest-swell, surges forward, broad-shouldered roll!
        set_world_loc(pb["Spine_Low"], 0.07 * s, -0.04 + 0.04 * c, 0.04 + 0.06 * abs(s))
        set_world_rot(pb["Spine_Low"], 8.0 - 6.0 * c, 8.0 * s, -14.0 * s)
        set_world_rot(pb["Spine_Mid"], -8.0 + 4.0 * c, -4.0 * s, 10.0 * s)
        set_world_rot(pb["Chest"], -10.0 + 5.0 * s2, -6.0 * s, 18.0 * s)  # cocky broad-shouldered chest twist!

        # Head bobs with wicked arrogance, jaw snarling
        set_world_rot(pb["Neck"], 5.0, 0.0, -8.0 * s)
        set_world_rot(pb["Head"], 8.0 + 6.0 * math.cos(ph * 2.0), -6.0 * s, -12.0 * s)
        set_world_rot(pb["Jaw"], 10.0 + 7.0 * abs(s2), 0.0, 0.0)

        # Elbows bent & FLARED WIDE (Ry=-26 on L, +26 on R), clawed arms swinging in big swagger arcs!
        set_world_rot(pb["Shoulder_L"], -6.0 * s, -12.0, -14.0 * s)
        set_world_rot(pb["UpperArm_L"], -14.0 + 36.0 * s, -26.0 - 8.0 * c, -14.0 * s)
        set_world_rot(pb["Forearm_L"], -24.0 + 16.0 * math.sin(ph - 0.5), -8.0, 14.0)
        set_world_rot(pb["Hand_L"], -14.0 + 18.0 * math.cos(ph - 0.8), -8.0, 0.0)

        set_world_rot(pb["Shoulder_R"], 6.0 * s, 12.0, -14.0 * s)
        set_world_rot(pb["UpperArm_R"], -14.0 - 36.0 * s, 26.0 + 8.0 * c, -14.0 * s)
        set_world_rot(pb["Forearm_R"], -24.0 - 16.0 * math.sin(ph - 0.5), 8.0, -14.0)
        set_world_rot(pb["Hand_R"], -14.0 - 18.0 * math.cos(ph - 0.8), 8.0, 0.0)

        # Spectral tail streaming backward & whipping behind swagger
        set_world_rot(pb["Tail_1"], -18.0 + 6.0 * s2, 8.0 * c, 10.0 * s)
        set_world_rot(pb["Tail_2"], -14.0 + 10.0 * math.sin(ph - 0.8), 12.0 * math.cos(ph - 0.8), 12.0 * math.sin(ph - 0.8))
        set_world_rot(pb["Tail_3"], -10.0 + 14.0 * math.sin(ph - 1.5), 16.0 * math.cos(ph - 1.5), 14.0 * math.sin(ph - 1.5))

        set_world_rot(pb["SoulOrbit"], 8.0 * s, 8.0 * c, 360.0 * t)

    # 3) Run (24 frames, looping): AGGRESSIVE PREDATORY GLIDE!
    def sf_run(pb, t):
        ph = t * math.pi * 2.0
        s = math.sin(ph)
        c = math.cos(ph)
        s2 = math.sin(ph * 2.0)

        # Hunched low forward lunge-glide at high speed toward -Y
        set_world_loc(pb["Spine_Low"], 0.05 * s, -0.14, 0.02 + 0.05 * s2)
        set_world_rot(pb["Spine_Low"], 24.0 + 4.0 * s, 6.0 * s, -8.0 * c)
        set_world_rot(pb["Spine_Mid"], 10.0 + 3.0 * c, 0.0, 8.0 * s)
        set_world_rot(pb["Chest"], 8.0 + 4.0 * s2, -4.0 * s, 10.0 * c)

        # Head locked forward glaring at prey, jaw wide open snarling
        set_world_rot(pb["Neck"], -14.0, 0.0, 0.0)
        set_world_rot(pb["Head"], -22.0 + 4.0 * c, -5.0 * s, -6.0 * c)
        set_world_rot(pb["Jaw"], 20.0 + 6.0 * s2, 0.0, 0.0)

        # Arms swept wide & clawed forward ready to seize a soul (Rx(-58) forward, Ry(-30) wide outward!)
        set_world_rot(pb["Shoulder_L"], -10.0, -14.0, -14.0 + 6.0 * s)
        set_world_rot(pb["UpperArm_L"], -58.0 + 14.0 * s, -30.0 - 6.0 * c, 10.0)
        set_world_rot(pb["Forearm_L"], -20.0 + 10.0 * math.cos(ph - 0.4), -8.0, 12.0)
        set_world_rot(pb["Hand_L"], 10.0 + 14.0 * s2, -8.0, 0.0)

        set_world_rot(pb["Shoulder_R"], -10.0, 14.0, 14.0 + 6.0 * s)
        set_world_rot(pb["UpperArm_R"], -58.0 - 14.0 * s, 30.0 + 6.0 * c, -10.0)
        set_world_rot(pb["Forearm_R"], -20.0 - 10.0 * math.cos(ph - 0.4), 8.0, -12.0)
        set_world_rot(pb["Hand_R"], 10.0 - 14.0 * s2, 8.0, 0.0)

        # Jagged tail whipping fast behind in slipstream
        set_world_rot(pb["Tail_1"], -32.0 + 8.0 * s, 10.0 * c, 8.0 * s)
        set_world_rot(pb["Tail_2"], -20.0 + 14.0 * math.sin(ph - 0.7), 16.0 * math.cos(ph - 0.7), 14.0 * math.sin(ph - 0.7))
        set_world_rot(pb["Tail_3"], -14.0 + 18.0 * math.sin(ph - 1.4), 20.0 * math.cos(ph - 1.4), 16.0 * math.sin(ph - 1.4))

        set_world_rot(pb["SoulOrbit"], 14.0 * s, 10.0 * c, 720.0 * t)

    # 4) Attack (28 frames): SHADOWRAZE / REQUIEM SOUL-RIP CAST!
    def sf_attack(pb, t):
        if t < 0.34:
            # Phase 1: Dramatic rear-back! Arms flung WIDE & HIGH SKYWARD (Rx(-105), Ry(-46)), roaring!
            k = smoothstep(t / 0.34)
            set_world_loc(pb["Spine_Low"], 0.0, 0.14 * k, 0.18 * k)
            set_world_rot(pb["Spine_Low"], -16.0 * k, 0.0, 0.0)
            set_world_rot(pb["Spine_Mid"], -12.0 * k, 0.0, 0.0)
            set_world_rot(pb["Chest"], -16.0 * k, 0.0, 0.0)
            set_world_scale(pb["Chest"], 1.0 + 0.10 * k, 1.0 + 0.08 * k, 1.0)
            set_world_rot(pb["Neck"], -10.0 * k, 0.0, 0.0)
            set_world_rot(pb["Head"], -24.0 * k, 0.0, 0.0)
            set_world_rot(pb["Jaw"], 34.0 * k, 0.0, 0.0)

            for side, sgn in (("L", 1.0), ("R", -1.0)):
                set_world_rot(pb[f"Shoulder_{side}"], -12.0 * k, sgn * (-28.0 * k), sgn * (18.0 * k))
                set_world_rot(pb[f"UpperArm_{side}"], -108.0 * k, sgn * (-46.0 * k), sgn * (16.0 * k))
                set_world_rot(pb[f"Forearm_{side}"], -22.0 * k, sgn * (-12.0 * k), sgn * (14.0 * k))
                set_world_rot(pb[f"Hand_{side}"], 20.0 * k, 0.0, 0.0)

            set_world_rot(pb["Tail_1"], 18.0 * k, 0.0, 0.0)
            set_world_rot(pb["Tail_2"], 16.0 * k, 0.0, 0.0)
            set_world_rot(pb["SoulOrbit"], 0.0, 0.0, 120.0 * k)
            set_world_scale(pb["SoulOrbit"], 1.0 + 0.25 * k, 1.0 + 0.25 * k, 1.0 + 0.25 * k)

        elif t < 0.62:
            # Phase 2: Violent forward slam/sweep Shadowraze strike!
            k = ease_out_cubic((t - 0.34) / 0.28)
            set_world_loc(pb["Spine_Low"], 0.0, 0.14 - 0.44 * k, 0.18 - 0.24 * k)
            set_world_rot(pb["Spine_Low"], -16.0 + 48.0 * k, 0.0, 0.0)
            set_world_rot(pb["Spine_Mid"], -12.0 + 28.0 * k, 0.0, 0.0)
            set_world_rot(pb["Chest"], -16.0 + 30.0 * k, 0.0, 0.0)
            set_world_scale(pb["Chest"], 1.10 - 0.10 * k, 1.08 - 0.08 * k, 1.0)
            set_world_rot(pb["Neck"], -10.0 + 4.0 * k, 0.0, 0.0)
            set_world_rot(pb["Head"], -24.0 + 20.0 * k, 0.0, 0.0)
            set_world_rot(pb["Jaw"], 34.0 - 10.0 * k, 0.0, 0.0)

            for side, sgn in (("L", 1.0), ("R", -1.0)):
                set_world_rot(pb[f"Shoulder_{side}"], -12.0 + 26.0 * k, sgn * (-28.0 + 20.0 * k), sgn * (18.0 - 44.0 * k))
                set_world_rot(pb[f"UpperArm_{side}"], -108.0 + 44.0 * k, sgn * (-46.0 + 36.0 * k), sgn * (16.0 - 38.0 * k))
                set_world_rot(pb[f"Forearm_{side}"], -22.0 - 22.0 * k, sgn * (-12.0 + 18.0 * k), sgn * (14.0 - 34.0 * k))
                set_world_rot(pb[f"Hand_{side}"], 20.0 - 38.0 * k, 0.0, 0.0)

            set_world_rot(pb["Tail_1"], 18.0 - 48.0 * k, 0.0, 0.0)
            set_world_rot(pb["Tail_2"], 16.0 - 38.0 * k, 0.0, 0.0)
            set_world_rot(pb["SoulOrbit"], -18.0 * k, 0.0, 120.0 + 240.0 * k)
            set_world_scale(pb["SoulOrbit"], 1.25 - 0.25 * k, 1.25 - 0.25 * k, 1.25 - 0.25 * k)

        else:
            # Phase 3: Recoil & recover back to menacing hover
            k = smoothstep((t - 0.62) / 0.38)
            ik = 1.0 - k
            set_world_loc(pb["Spine_Low"], 0.0, -0.30 * ik, -0.06 * ik)
            set_world_rot(pb["Spine_Low"], 32.0 * ik, 0.0, 0.0)
            set_world_rot(pb["Spine_Mid"], 16.0 * ik, 0.0, 0.0)
            set_world_rot(pb["Chest"], 14.0 * ik, 0.0, 0.0)
            set_world_rot(pb["Neck"], -6.0 * ik, 0.0, 0.0)
            set_world_rot(pb["Head"], -4.0 * ik, 0.0, 0.0)
            set_world_rot(pb["Jaw"], 24.0 * ik, 0.0, 0.0)

            for side, sgn in (("L", 1.0), ("R", -1.0)):
                set_world_rot(pb[f"Shoulder_{side}"], 14.0 * ik, sgn * (-8.0 * ik), sgn * (-26.0 * ik))
                set_world_rot(pb[f"UpperArm_{side}"], -64.0 * ik, sgn * (-10.0 * ik), sgn * (-22.0 * ik))
                set_world_rot(pb[f"Forearm_{side}"], -44.0 * ik, sgn * (6.0 * ik), sgn * (-20.0 * ik))
                set_world_rot(pb[f"Hand_{side}"], -18.0 * ik, 0.0, 0.0)

            set_world_rot(pb["Tail_1"], -30.0 * ik, 0.0, 0.0)
            set_world_rot(pb["Tail_2"], -22.0 * ik, 0.0, 0.0)
            set_world_rot(pb["SoulOrbit"], -18.0 * ik, 0.0, 360.0)

    # 5) Death (32 frames, non-looping): REQUIEM COLLAPSE! Clutches chest -> arches back -> crumples into ground
    def sf_death(pb, t):
        if t < 0.35:
            # Phase 1: Clutches blazing chest as soul destabilizes
            k = smoothstep(t / 0.35)
            set_world_loc(pb["Spine_Low"], 0.0, 0.0, 0.05 * math.sin(k * math.pi))
            set_world_rot(pb["Spine_Low"], 16.0 * k, 0.0, 0.0)
            set_world_rot(pb["Chest"], 16.0 * k, 0.0, 0.0)
            set_world_rot(pb["Head"], 14.0 * k, 0.0, 0.0)
            set_world_rot(pb["Jaw"], 26.0 * k, 0.0, 0.0)

            for side, sgn in (("L", 1.0), ("R", -1.0)):
                set_world_rot(pb[f"Shoulder_{side}"], -12.0 * k, 0.0, sgn * (-22.0 * k))
                set_world_rot(pb[f"UpperArm_{side}"], -58.0 * k, sgn * (20.0 * k), sgn * (-24.0 * k))
                set_world_rot(pb[f"Forearm_{side}"], -56.0 * k, sgn * (16.0 * k), sgn * (-34.0 * k))
                set_world_rot(pb[f"Hand_{side}"], -24.0 * k, 0.0, 0.0)

            set_world_rot(pb["SoulOrbit"], 0.0, 0.0, 120.0 * k)

        elif t < 0.58:
            # Phase 2: Violent backward Requiem arch as souls erupt outward!
            k = ease_out_cubic((t - 0.35) / 0.23)
            set_world_loc(pb["Spine_Low"], 0.0, 0.14 * k, 0.12 * math.sin(k * math.pi) - 0.12 * k)
            set_world_rot(pb["Spine_Low"], 16.0 - 52.0 * k, 0.0, 12.0 * k)
            set_world_rot(pb["Chest"], 16.0 - 44.0 * k, 0.0, 0.0)
            set_world_rot(pb["Head"], 14.0 - 48.0 * k, 0.0, 0.0)
            set_world_rot(pb["Jaw"], 26.0 + 14.0 * k, 0.0, 0.0)

            for side, sgn in (("L", 1.0), ("R", -1.0)):
                set_world_rot(pb[f"Shoulder_{side}"], -12.0 + 4.0 * k, sgn * (-26.0 * k), sgn * (-22.0 + 40.0 * k))
                set_world_rot(pb[f"UpperArm_{side}"], -58.0 - 46.0 * k, sgn * (20.0 - 66.0 * k), sgn * (-24.0 + 38.0 * k))
                set_world_rot(pb[f"Forearm_{side}"], -56.0 + 42.0 * k, sgn * (16.0 - 24.0 * k), sgn * (-34.0 + 46.0 * k))

            set_world_rot(pb["Tail_1"], 24.0 * k, 0.0, 0.0)
            set_world_rot(pb["SoulOrbit"], 0.0, 0.0, 120.0 + 240.0 * k)
            set_world_scale(pb["SoulOrbit"], 1.0 + 0.50 * k, 1.0 + 0.50 * k, 1.0 + 0.50 * k)

        else:
            # Phase 3: Crumples into the ground
            k = ease_in_cubic((t - 0.58) / 0.42)
            set_world_loc(pb["Spine_Low"], 0.04 * k, 0.14 + 0.12 * k, -0.12 - 0.82 * k)
            set_world_rot(pb["Spine_Low"], -36.0 - 48.0 * k, 14.0 * k, 12.0 + 12.0 * k)
            set_world_rot(pb["Spine_Mid"], 18.0 * k, 0.0, 0.0)
            set_world_rot(pb["Chest"], -28.0 + 48.0 * k, 0.0, 0.0)
            set_world_rot(pb["Head"], -34.0 + 52.0 * k, 18.0 * k, -14.0 * k)
            set_world_rot(pb["Jaw"], 40.0 - 24.0 * k, 0.0, 0.0)

            for side, sgn in (("L", 1.0), ("R", -1.0)):
                set_world_rot(pb[f"Shoulder_{side}"], -8.0 * (1.0 - k), sgn * (-26.0 * (1.0 - k)), sgn * (18.0 * (1.0 - k)))
                set_world_rot(pb[f"UpperArm_{side}"], -104.0 + 60.0 * k, sgn * (-46.0 + 16.0 * k), sgn * (14.0 - 14.0 * k))
                set_world_rot(pb[f"Forearm_{side}"], -14.0 - 24.0 * k, sgn * (-8.0), sgn * (12.0))

            set_world_rot(pb["Tail_1"], 24.0 + 46.0 * k, 0.0, 0.0)
            set_world_rot(pb["Tail_2"], 26.0 * k, 0.0, 0.0)
            set_world_loc(pb["SoulOrbit"], 0.0, 0.0, -0.60 * k)
            sc = max(0.05, 1.50 * (1.0 - 0.90 * k))
            set_world_scale(pb["SoulOrbit"], sc, sc, sc)

    bake_action_to_nla(arm, "Idle", 48, sf_idle, loop=True, step=1)
    bake_action_to_nla(arm, "Walk", 32, sf_walk, loop=True, step=1)
    bake_action_to_nla(arm, "Run", 24, sf_run, loop=True, step=1)
    bake_action_to_nla(arm, "Attack", 28, sf_attack, loop=True, step=1)
    bake_action_to_nla(arm, "Death", 32, sf_death, loop=False, step=1)

    return arm, mesh_obj


# ==============================================================================
# 5. GLB INSPECTION & STUDIO EEVEE VERIFICATION PREVIEW RENDERER
# ==============================================================================

def inspect_glb_metrics(glb_path: Path):
    data = glb_path.read_bytes()
    magic, _ver, _len = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, f"Invalid GLB magic in {glb_path}"
    offset = 12
    gltf = None
    while offset < len(data):
        clen, ctype = struct.unpack_from("<II", data, offset)
        if ctype == 0x4E4F534A:
            gltf = json.loads(data[offset + 8: offset + 8 + clen].decode("utf-8"))
            break
        offset += 8 + clen
    assert gltf is not None

    tris = 0
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            if "indices" in prim:
                tris += gltf["accessors"][prim["indices"]]["count"] // 3
            else:
                tris += gltf["accessors"][prim["attributes"]["POSITION"]]["count"] // 3
    skins = gltf.get("skins", [])
    bones = len(skins[0].get("joints", [])) if skins else 0
    clips = [a.get("name", "") for a in gltf.get("animations", [])]
    alpha_modes = [m.get("alphaMode", "OPAQUE") for m in gltf.get("materials", [])]
    imgs = [im.get("mimeType", "?") for im in gltf.get("images", [])]
    kb = glb_path.stat().st_size / 1024.0
    print(
        f"[GLB VERIFIED] {glb_path.name}: {kb:.1f} KB | tris={tris} | bones={bones} | "
        f"clips={clips} | alphaModes={set(alpha_modes)} | images={len(imgs)} ({set(imgs)})"
    )
    return {"kb": kb, "tris": tris, "bones": bones, "clips": clips, "alphaModes": list(set(alpha_modes))}


def render_preview(
    glb_path: Path,
    out_png: Path,
    cam_loc,
    target_loc,
    yaw_deg=24.0,
    clip_name=None,
    frame=0,
):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = (
        "BLENDER_EEVEE"
        if "BLENDER_EEVEE" in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items
        else "BLENDER_EEVEE_NEXT"
    )
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 1100

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.18, 0.14, 0.22, 1.0)
        bg.inputs[1].default_value = 0.75

    bpy.ops.mesh.primitive_plane_add(size=18, location=(0.0, 0.0, 0.0))
    ground = bpy.context.active_object
    gmat = bpy.data.materials.new("GroundMat")
    gmat.use_nodes = True
    gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.20, 0.17, 0.22, 1.0)
    gmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.85
    ground.data.materials.append(gmat)

    for name, loc, rot_deg, energy, col in [
        ("KeySun", (4.0, -6.0, 7.0), (48.0, 0.0, 28.0), 3.6, (1.0, 0.94, 0.88)),
        ("FillSun", (-5.0, -5.0, 4.0), (62.0, 0.0, -40.0), 1.6, (0.72, 0.80, 1.0)),
        ("RimSun", (0.0, 6.0, 5.0), (-42.0, 0.0, 0.0), 3.2, (1.0, 0.26, 0.34)),
    ]:
        ldata = bpy.data.lights.new(name, type="SUN")
        ldata.energy = energy
        ldata.color = col
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = loc
        lobj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lobj)

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    added = [o for o in bpy.data.objects if o not in before]
    for r in added:
        if r.parent is None:
            r.rotation_mode = "XYZ"
            r.rotation_euler.z = math.radians(yaw_deg)

    if clip_name is not None:
        arm = next((o for o in added if o.type == "ARMATURE"), None)
        activated = None
        target_frame = frame
        if arm and arm.animation_data:
            act = next((a for a in bpy.data.actions if a.name == clip_name), None)
            if act is None:
                act = next((a for a in bpy.data.actions if clip_name in a.name), None)
            if act is not None:
                arm.animation_data.use_nla = False
                arm.animation_data.action = act
                if hasattr(arm.animation_data, "action_slot") and len(act.slots) > 0:
                    arm.animation_data.action_slot = act.slots[0]
                f_start = int(round(act.frame_range[0]))
                target_frame = f_start + frame
                activated = f"Action:{act.name}"
        scene.frame_set(target_frame)
        bpy.context.view_layer.update()
        print(f"[PREVIEW POSE] {glb_path.name} clip={clip_name} frame={frame} -> {activated}")

    cdata = bpy.data.cameras.new("PreviewCam")
    cdata.lens = 42.0
    cobj = bpy.data.objects.new("PreviewCam", cdata)
    cobj.location = cam_loc
    cobj.rotation_euler = (Vector(target_loc) - Vector(cam_loc)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cobj)
    scene.camera = cobj

    out_png.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(out_png)
    bpy.ops.render.render(write_still=True)
    print(f"[PREVIEW] Rendered -> {out_png}")


def main():
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # Backup previous demon_akuryo.glb into scratch if present
    if OUT_GLB.exists():
        backup_path = SCRATCH_DIR / "demon_akuryo_backup.glb"
        if not backup_path.exists():
            shutil.copy2(OUT_GLB, backup_path)
            print(f"[BACKUP] Saved existing GLB -> {backup_path}")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    mats = generate_shadowfiend_materials()
    arm, mesh_obj = build_akuryo_shadowfiend(mats)
    export_demon_glb(OUT_GLB, arm, mesh_obj)
    stats = inspect_glb_metrics(OUT_GLB)

    # 3 high-res EEVEE verification previews: Front 3/4 (Idle), Side Profile (Run Glide), Back/Attack 3/4 (Shadowraze)
    render_preview(
        OUT_GLB,
        PREVIEW_FRONT,
        cam_loc=(0.0, -4.35, 1.48),
        target_loc=(0.0, 0.0, 1.24),
        yaw_deg=24.0,
        clip_name="Idle",
        frame=10,
    )
    render_preview(
        OUT_GLB,
        PREVIEW_SIDE,
        cam_loc=(0.0, -4.85, 1.44),
        target_loc=(0.0, 0.06, 1.20),
        yaw_deg=86.0,
        clip_name="Run",
        frame=6,
    )
    render_preview(
        OUT_GLB,
        PREVIEW_ATTACK,
        cam_loc=(0.0, -5.15, 1.58),
        target_loc=(0.0, -0.04, 1.28),
        yaw_deg=140.0,
        clip_name="Attack",
        frame=9,
    )

    print("SUMMARY:", json.dumps(stats))


if __name__ == "__main__":
    main()
