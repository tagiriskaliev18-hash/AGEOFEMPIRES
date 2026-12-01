"""Blender 5.3 Sculptor, 1024x1024 Hand-Painted Edo PBR Texturer, Rigger & Animator
for the Demon Barracks (demon_barracks) unit roster:

  1. game/public/assets/models/demon_akuryo.glb
     Evil Possessing Spirit (Akuryo / 悪霊)
  2. game/public/assets/models/demon_ondeko.glb
     The Dancing Soul-Draining Demon (Ondeko / 鬼太鼓)

Run via:
  "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --python "c:\\Users\\tagir\\OneDrive\\Desktop\\AOE-like strategy game\\tools\\asset_pipeline\\blender_build_demons_akuryo_gashadokuro.py"
"""

from __future__ import annotations

import json
import math
import os
from pathlib import Path
import struct
import sys
import tempfile

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
import numpy as np


REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = REPO_ROOT / "game" / "public" / "assets" / "models"
SCRATCH_DIR = Path(
    r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch"
)
PREVIEW_AKURYO = SCRATCH_DIR / "demon_akuryo_preview.png"
PREVIEW_ONDEKO = SCRATCH_DIR / "demon_ondeko_preview.png"
FPS = 24
TEX_SIZE = 1024

_TMP_TEX_DIR = tempfile.mkdtemp(prefix="edo_demons_tex_")


# ==============================================================================
# 1. EASING & PROCEDURAL 1024x1024 EDO BRUSHWORK PBR TEXTURE ENGINE
# ==============================================================================

def clamp01(x: float) -> float:
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def smoothstep(x: float) -> float:
    x = clamp01(x)
    return x * x * (3.0 - 2.0 * x)


def ease_out_cubic(x: float) -> float:
    x = clamp01(x)
    return 1.0 - (1.0 - x) ** 3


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
            rad = max(0.002, rad)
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


def generate_akuryo_materials():
    """1024x1024 Edo Sumi-e brushwork PBR materials for Akuryo (faithful to pale-ivory/slate/dried-crimson palette)."""
    u, v = _uv_grid(TEX_SIZE)

    # 1. Pale Bleached Skull-Mask (smooth weathered ivory-ash bone with subtle soot shading, NOT busy marble!)
    grain = fbm2d(u, v, octaves=5, freq_u=6.0, freq_v=6.0, seed=11.0)
    brush_v = fbm2d(u, v, octaves=4, freq_u=18.0, freq_v=4.0, seed=19.0)
    fine_crack = np.exp(-((np.abs(fbm2d(u, v, octaves=3, freq_u=7.0, freq_v=7.0, seed=31.0) - 0.5)) * 55.0) ** 2) * 0.35
    wash = np.clip(0.32 * (1.0 - v) + 0.22 * grain + 0.14 * brush_v, 0.0, 1.0)
    mask_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    mask_rgb[..., 0] = 0.72 - 0.24 * wash - 0.16 * fine_crack
    mask_rgb[..., 1] = 0.70 - 0.25 * wash - 0.17 * fine_crack
    mask_rgb[..., 2] = 0.74 - 0.22 * wash - 0.15 * fine_crack
    mask_h = 0.60 * grain + 0.25 * brush_v - 0.35 * fine_crack
    mask_r = np.clip(0.68 + 0.20 * grain, 0.50, 0.92)
    mat_mask = make_pbr_material("Akuryo_Mask", mask_rgb, mask_h, mask_r, metallic=0.0, normal_strength=0.9)

    # 2. Bruised Crimson & Cool Ash-Slate Spectral Flesh (seamless, NO v-wrap seam!)
    flesh_n = fbm2d(u, v, octaves=5, freq_u=6.0, freq_v=8.0, seed=41.0)
    sinew = fbm2d(u, v, octaves=4, freq_u=8.0, freq_v=22.0, seed=53.0)
    ribs = np.sin(v * math.pi * 10.0 + flesh_n * 2.2) * 0.5 + 0.5
    bruise = np.clip(flesh_n * 1.25 - 0.12, 0.0, 1.0)
    c_crim = np.array([0.30, 0.06, 0.09], dtype=np.float32)
    c_slate = np.array([0.43, 0.44, 0.52], dtype=np.float32)
    c_char = np.array([0.07, 0.05, 0.07], dtype=np.float32)
    flesh_rgb = c_crim[None, None, :] * (1.0 - bruise[..., None]) + c_slate[None, None, :] * bruise[..., None]
    flesh_rgb = flesh_rgb * (0.58 + 0.42 * sinew[..., None]) + c_char[None, None, :] * (1.0 - ribs[..., None]) * 0.28
    # Smoothly darken only near the bottom tattered tips (v < 0.25), keep top clean!
    fade_bot = np.clip(0.30 + smoothstep_arr(v / 0.28) * 0.70, 0.25, 1.0)[..., None] if False else np.clip(0.32 + np.minimum(1.0, v / 0.30) * 0.68, 0.30, 1.0)[..., None]
    flesh_rgb *= fade_bot
    flesh_h = 0.45 * sinew + 0.35 * ribs + 0.20 * flesh_n
    flesh_r = np.clip(0.64 + 0.26 * (1.0 - sinew), 0.48, 0.94)
    mat_flesh = make_pbr_material("Akuryo_Flesh", flesh_rgb, flesh_h, flesh_r, metallic=0.0, normal_strength=1.25)

    # 3. Deep Obsidian Sumi-Ink & Dried-Crimson Calligraphy Smoke Tail / Puddle
    ink_streak = fbm2d(u, v, octaves=5, freq_u=16.0, freq_v=4.0, seed=71.0)
    ink_mottle = fbm2d(u, v, octaves=4, freq_u=7.0, freq_v=7.0, seed=83.0)
    blood_edge = np.clip((np.sin(u * math.pi * 6.0 + ink_mottle * 3.5) * 0.5 + 0.5) ** 2.8, 0.0, 1.0)
    ink_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    ink_rgb[..., 0] = 0.018 + 0.12 * blood_edge * (0.35 + 0.65 * ink_streak) + 0.025 * (1.0 - ink_streak)
    ink_rgb[..., 1] = 0.014 + 0.016 * blood_edge + 0.025 * (1.0 - ink_streak)
    ink_rgb[..., 2] = 0.020 + 0.024 * blood_edge + 0.032 * (1.0 - ink_streak)
    ink_h = 0.60 * ink_streak + 0.40 * ink_mottle
    ink_r = np.clip(0.64 + 0.26 * ink_mottle - 0.08 * blood_edge, 0.50, 0.94)
    mat_ink = make_pbr_material("Akuryo_Ink", ink_rgb, ink_h, ink_r, metallic=0.0, normal_strength=0.85)

    # 4. Crimson-Black Claw / Dark Skeletal Finger
    claw_n = fbm2d(u, v, octaves=4, freq_u=10.0, freq_v=5.0, seed=97.0)
    claw_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    claw_rgb[..., 0] = 0.14 + 0.14 * (1.0 - v) + 0.04 * claw_n
    claw_rgb[..., 1] = 0.03 + 0.02 * claw_n
    claw_rgb[..., 2] = 0.04 + 0.03 * claw_n
    mat_claw = make_pbr_material("Akuryo_Claw", claw_rgb, claw_n, np.full_like(claw_n, 0.52), metallic=0.04, normal_strength=0.9)

    # 5. Glowing Abyssal Crimson-Black Eye
    dx = (u - 0.5) * 2.0
    dy = (v - 0.5) * 2.0
    dist = np.sqrt(dx * dx * 1.4 + dy * dy)
    iris = np.exp(-(dist * 2.6) ** 2)
    pupil = np.exp(-(np.abs(dx) * 8.5) ** 2) * np.exp(-(dy * 2.2) ** 2)
    eye_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    eye_rgb[..., 0] = 0.16 + 0.84 * iris * (1.0 - 0.78 * pupil)
    eye_rgb[..., 1] = 0.01 + 0.12 * iris * (1.0 - 0.9 * pupil)
    eye_rgb[..., 2] = 0.02 + 0.08 * iris * (1.0 - 0.9 * pupil)
    mat_eye = make_pbr_material(
        "Akuryo_Eye",
        eye_rgb,
        None,
        np.full_like(u, 0.12),
        metallic=0.0,
        normal_strength=0.0,
        emission_map=eye_rgb,
        emission_strength=4.2,
    )

    return {
        "mask": mat_mask,
        "flesh": mat_flesh,
        "ink": mat_ink,
        "claw": mat_claw,
        "eye": mat_eye,
    }


def generate_ondeko_materials():
    """1024x1024 Hand-Painted Kabuki Demon PBR materials for Ondeko."""
    u, v = _uv_grid(TEX_SIZE)

    # 1. Dark Slate-Indigo Muscular Skin with Rich Crimson Ritual Paint / Blood Splatters
    skin_n = fbm2d(u, v, octaves=5, freq_u=7.0, freq_v=7.0, seed=201.0)
    pore = fbm2d(u, v, octaves=3, freq_u=22.0, freq_v=22.0, seed=211.0)
    splat_n = fbm2d(u, v, octaves=4, freq_u=6.0, freq_v=6.0, seed=223.0)
    splat = np.clip((splat_n - 0.56) * 6.0, 0.0, 1.0)
    skin_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    skin_rgb[..., 0] = (0.12 + 0.06 * skin_n) * (1.0 - splat) + 0.64 * splat
    skin_rgb[..., 1] = (0.14 + 0.07 * skin_n) * (1.0 - splat) + 0.06 * splat
    skin_rgb[..., 2] = (0.20 + 0.08 * skin_n) * (1.0 - splat) + 0.08 * splat
    skin_h = 0.55 * skin_n + 0.25 * pore + 0.20 * splat
    skin_r = np.clip(0.52 + 0.22 * skin_n - 0.18 * splat, 0.28, 0.80)
    mat_skin = make_pbr_material("Ondeko_Skin", skin_rgb, skin_h, skin_r, metallic=0.0, normal_strength=1.2)

    # 2. Fierce Crimson Kabuki Demon Face (vermilion-scarlet + dark charcoal kabuki kumadori shadow crevices)
    face_n = fbm2d(u, v, octaves=5, freq_u=9.0, freq_v=9.0, seed=233.0)
    kumadori = np.clip((np.sin(u * math.pi * 8.0 + face_n * 2.5) * 0.5 + 0.5) ** 3.0, 0.0, 1.0) * 0.28
    face_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    face_rgb[..., 0] = (0.64 + 0.20 * face_n) * (1.0 - kumadori)
    face_rgb[..., 1] = (0.07 + 0.05 * face_n) * (1.0 - kumadori)
    face_rgb[..., 2] = (0.09 + 0.04 * face_n) * (1.0 - kumadori)
    mat_face = make_pbr_material("Ondeko_Face", face_rgb, face_n, np.clip(0.42 + 0.22 * face_n, 0.28, 0.74), metallic=0.0, normal_strength=1.2)

    # 3. Massive Ribbed Obsidian-Black Curved Horns
    horn_rings = np.sin(v * math.pi * 24.0) * 0.5 + 0.5
    horn_n = fbm2d(u, v, octaves=4, freq_u=14.0, freq_v=6.0, seed=241.0)
    horn_h = 0.55 * horn_rings + 0.45 * horn_n
    horn_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    horn_rgb[..., 0] = 0.07 + 0.08 * horn_rings + 0.04 * horn_n
    horn_rgb[..., 1] = 0.07 + 0.08 * horn_rings + 0.04 * horn_n
    horn_rgb[..., 2] = 0.09 + 0.09 * horn_rings + 0.05 * horn_n
    mat_horn = make_pbr_material("Ondeko_Horn", horn_rgb, horn_h, np.clip(0.32 + 0.26 * (1.0 - horn_rings), 0.22, 0.68), metallic=0.08, normal_strength=1.45)

    # 4. Wild Fiery Crimson-Red Renjishi Kabuki Hair Mane (rich crimson with bright sakura-white inner streak highlights)
    strand = fbm2d(u, v, octaves=5, freq_u=28.0, freq_v=4.0, seed=251.0)
    streak = np.clip((strand - 0.64) * 4.2, 0.0, 1.0)
    hair_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    hair_rgb[..., 0] = 0.72 + 0.24 * streak
    hair_rgb[..., 1] = 0.05 + 0.44 * streak * 0.65
    hair_rgb[..., 2] = 0.06 + 0.42 * streak * 0.65
    mat_hair = make_pbr_material("Ondeko_Hair", hair_rgb, strand, np.clip(0.45 + 0.25 * (1.0 - strand), 0.30, 0.80), metallic=0.0, normal_strength=1.3)

    # 5. Ceremonial Dark-Crimson Hakama & Wrist Bands (clean vertical pleated fabric, ZERO moire checkerboard!)
    pleat_v = np.sin(u * math.pi * 24.0) * 0.5 + 0.5
    hak_n = fbm2d(u, v, octaves=4, freq_u=8.0, freq_v=12.0, seed=263.0)
    hak_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    hak_rgb[..., 0] = 0.44 + 0.16 * hak_n + 0.08 * pleat_v
    hak_rgb[..., 1] = 0.04 + 0.03 * hak_n + 0.015 * pleat_v
    hak_rgb[..., 2] = 0.055 + 0.03 * hak_n + 0.02 * pleat_v
    mat_hakama = make_pbr_material("Ondeko_Hakama", hak_rgb, 0.55 * pleat_v + 0.45 * hak_n, np.clip(0.70 + 0.16 * hak_n, 0.52, 0.92), metallic=0.0, normal_strength=1.15)

    # 6. Layered Ivory-and-Crimson Blood-Splattered Obi Waist Sash
    obi_n = fbm2d(u, v, octaves=4, freq_u=9.0, freq_v=9.0, seed=271.0)
    blood_sp = np.clip((fbm2d(u, v, octaves=4, freq_u=8.0, freq_v=14.0, seed=281.0) - 0.52) * 5.2, 0.0, 1.0)
    obi_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    obi_rgb[..., 0] = 0.80 * (1.0 - blood_sp) + 0.64 * blood_sp - 0.08 * obi_n
    obi_rgb[..., 1] = 0.70 * (1.0 - blood_sp) + 0.07 * blood_sp - 0.08 * obi_n
    obi_rgb[..., 2] = 0.56 * (1.0 - blood_sp) + 0.08 * blood_sp - 0.06 * obi_n
    mat_obi = make_pbr_material("Ondeko_Obi", obi_rgb, 0.4 * pleat_v + 0.6 * obi_n, np.full_like(obi_n, 0.74), metallic=0.0, normal_strength=1.0)

    # 7. Obsidian Black Sash Ribbons, Kabuki Kumadori & Ivory Fangs + Glowing Golden Eyes
    black_n = fbm2d(u, v, octaves=4, freq_u=10.0, freq_v=10.0, seed=293.0)
    mat_black = make_pbr_material("Ondeko_Black", np.full((*u.shape, 3), 0.055, dtype=np.float32) + 0.025 * black_n[..., None], black_n, np.full_like(black_n, 0.62), metallic=0.04, normal_strength=0.85)

    ivory_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    ivory_rgb[..., 0] = 0.92 - 0.08 * black_n
    ivory_rgb[..., 1] = 0.86 - 0.10 * black_n
    ivory_rgb[..., 2] = 0.72 - 0.12 * black_n
    mat_fang = make_pbr_material("Ondeko_Fang", ivory_rgb, black_n, np.full_like(black_n, 0.34), metallic=0.0, normal_strength=0.6)

    mat_eye = make_pbr_material(
        "Ondeko_GoldEye",
        np.broadcast_to(np.array([1.0, 0.78, 0.12], dtype=np.float32), (TEX_SIZE, TEX_SIZE, 3)).copy(),
        None,
        np.full_like(u, 0.10),
        metallic=0.0,
        normal_strength=0.0,
        emission_rgb=(1.0, 0.74, 0.10),
        emission_strength=4.5,
    )

    # 8. Mitsudomoe (3-Comma Mon Crest) Medallion Texture + Gold Trim
    cx = (u - 0.5) * 2.0
    cy = (v - 0.5) * 2.0
    rad = np.sqrt(cx * cx + cy * cy)
    ang = np.arctan2(cy, cx)
    rim = ((rad > 0.78) & (rad < 0.98)).astype(np.float32)
    tomoe = np.zeros_like(rad, dtype=np.float32)
    for k in range(3):
        a0 = k * (2.0 * math.pi / 3.0)
        hx, hy = 0.36 * math.cos(a0), 0.36 * math.sin(a0)
        head_d = np.sqrt((cx - hx) ** 2 + (cy - hy) ** 2)
        head = np.clip((0.20 - head_d) * 18.0, 0.0, 1.0)
        da = np.mod(ang - a0 + math.pi * 2.0, math.pi * 2.0)
        arc_mask = ((da > 0.0) & (da < 1.65)).astype(np.float32)
        target_r = 0.36 + 0.18 * (da / 1.65)
        tail_w = 0.16 * (1.0 - da / 1.70)
        tail = np.clip((tail_w - np.abs(rad - target_r)) * 18.0, 0.0, 1.0) * arc_mask
        tomoe = np.maximum(tomoe, np.maximum(head, tail))

    gold_mask = np.maximum(rim, tomoe)
    mon_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    mon_rgb[..., 0] = 0.44 * (1.0 - gold_mask) + 0.94 * gold_mask
    mon_rgb[..., 1] = 0.04 * (1.0 - gold_mask) + 0.68 * gold_mask
    mon_rgb[..., 2] = 0.06 * (1.0 - gold_mask) + 0.16 * gold_mask
    mon_em = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    mon_em[..., 0] = 0.85 * tomoe
    mon_em[..., 1] = 0.42 * tomoe
    mon_em[..., 2] = 0.08 * tomoe
    mat_mon = make_pbr_material(
        "Ondeko_Mitsudomoe",
        mon_rgb,
        gold_mask * 0.8 + 0.2 * black_n,
        np.clip(0.28 - 0.10 * gold_mask, 0.15, 0.50),
        metallic=0.72,
        normal_strength=1.4,
        emission_map=mon_em,
        emission_strength=1.4,
    )

    gold_n = fbm2d(u, v, octaves=4, freq_u=10.0, freq_v=10.0, seed=307.0)
    gold_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    gold_rgb[..., 0] = 0.88 + 0.10 * gold_n
    gold_rgb[..., 1] = 0.64 + 0.12 * gold_n
    gold_rgb[..., 2] = 0.16 + 0.08 * gold_n
    mat_gold = make_pbr_material("Ondeko_Gold", gold_rgb, gold_n * 0.4, np.full_like(gold_n, 0.24), metallic=0.88, normal_strength=0.9)

    return {
        "skin": mat_skin,
        "face": mat_face,
        "horn": mat_horn,
        "hair": mat_hair,
        "hakama": mat_hakama,
        "obi": mat_obi,
        "black": mat_black,
        "fang": mat_fang,
        "eye": mat_eye,
        "mon": mat_mon,
        "gold": mat_gold,
    }


# ==============================================================================
# 2. SCULPTURAL BMESH BUILDER WITH PER-BONE SMOOTH SKINNING
# ==============================================================================

class RiggedMeshBuilder:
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

            # Parallel-transport frame: NEVER flips when tang.z crosses 0.9!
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

        self.add_loft(rings, mat, cap_start=cap_start, cap_end=cap_end, uv_u_scale=uv_u_scale, uv_v_scale=uv_v_scale)

    def add_sculpted_ellipsoid(
        self, center, rx, ry, rz, weights, mat, n_seg=18, n_rings=12, rot_euler=(0.0, 0.0, 0.0), deform_fn=None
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

    def add_ribbon_strip(self, spline_pts, half_widths, thicks, weights_list, mat, n_seg=8, twist_fn=None):
        self.add_sculpted_tube(
            spline_pts,
            half_widths,
            thicks,
            weights_list,
            mat,
            n_seg=n_seg,
            cap_start=True,
            cap_end=True,
            uv_u_scale=1.0,
            uv_v_scale=1.0,
            twist_fn=twist_fn,
        )

    def add_mitsudomoe_medallion(self, center, normal_dir, radius, weights, mat_mon, mat_gold):
        m_mon = self.mat_index(mat_mon)
        c = Vector(center)
        n = Vector(normal_dir).normalized()
        up = Vector((0.0, 0.0, 1.0)) if abs(n.z) < 0.92 else Vector((0.0, -1.0, 0.0))
        u_ax = up.cross(n).normalized()
        v_ax = n.cross(u_ax).normalized()
        thick = radius * 0.14

        n_seg = 24
        for side_sgn in (1.0, -1.0):
            vc = self.bm.verts.new(c + n * (side_sgn * thick * 0.5))
            self.set_weights(vc, weights)
            ring = []
            for s in range(n_seg):
                th = (s / n_seg) * math.pi * 2.0
                p = c + u_ax * (math.cos(th) * radius) + v_ax * (math.sin(th) * radius) + n * (side_sgn * thick * 0.5)
                v = self.bm.verts.new(p)
                self.set_weights(v, weights)
                ring.append((v, 0.5 + 0.49 * math.cos(th), 0.5 + 0.49 * math.sin(th)))
            for s in range(n_seg):
                s_next = (s + 1) % n_seg
                v0, u0, v_0 = ring[s]
                v1, u1, v_1 = ring[s_next]
                tri = (vc, v0, v1) if side_sgn > 0 else (vc, v1, v0)
                f = self.bm.faces.new(tri)
                f.material_index = m_mon
                f.smooth = True
                uvs = [(0.5, 0.5), (u0, v_0), (u1, v_1)] if side_sgn > 0 else [(0.5, 0.5), (u1, v_1), (u0, v_0)]
                for lp, uv in zip(f.loops, uvs):
                    lp[self.uv_layer].uv = uv

        rim_pts = []
        for s in range(n_seg + 1):
            th = (s / n_seg) * math.pi * 2.0
            rim_pts.append(c + u_ax * (math.cos(th) * radius * 0.96) + v_ax * (math.sin(th) * radius * 0.96))
        self.add_sculpted_tube(
            rim_pts,
            [radius * 0.08] * len(rim_pts),
            [radius * 0.08] * len(rim_pts),
            [weights] * len(rim_pts),
            mat_gold,
            n_seg=8,
            cap_start=False,
            cap_end=False,
        )

        for k in range(3):
            a0 = k * (2.0 * math.pi / 3.0)
            comma_pts = []
            comma_rads = []
            for st in range(7):
                f = st / 6.0
                ang = a0 + f * 1.45
                rr = radius * (0.32 + 0.22 * f)
                rad_c = radius * (0.14 * (1.0 - f * 0.80))
                comma_pts.append(c + u_ax * (math.cos(ang) * rr) + v_ax * (math.sin(ang) * rr) + n * (thick * 0.52))
                comma_rads.append(max(0.004, rad_c))
            self.add_sculpted_tube(
                comma_pts,
                comma_rads,
                [r * 0.45 for r in comma_rads],
                [weights] * len(comma_pts),
                mat_gold,
                n_seg=6,
            )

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


def bake_action_to_nla(arm_obj, clip_name, num_frames, pose_fn, loop=True, step=2):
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
            if pb.location.length > 1e-5 or pb.name in ("Root", "Torso", "Pelvis", "Puddle", "MonRing"):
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


def export_demon_glb(filename: str, arm_obj, mesh_obj) -> Path:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    out_path = OUT_DIR / filename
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
# 4. MODEL 1: DEMON AKURYO (Evil Possessing Spirit / 悪霊)
# ==============================================================================

def build_akuryo(mats):
    bones = [
        ("Root", None, (0.0, 0.0, 0.0), (0.0, 0.0, 0.25)),
        ("Puddle", "Root", (0.0, 0.0, 0.02), (0.0, -0.25, 0.02)),
        ("Torso", "Root", (0.0, 0.04, 1.24), (0.0, -0.02, 1.56)),
        ("Chest", "Torso", (0.0, -0.02, 1.56), (0.0, -0.08, 1.86)),
        ("Neck", "Chest", (0.0, -0.08, 1.86), (0.0, -0.15, 1.94)),
        ("Head", "Neck", (0.0, -0.15, 1.94), (0.0, -0.22, 2.14)),
        ("Arm_L", "Chest", (0.28, -0.03, 1.78), (0.42, -0.02, 1.38)),
        ("Forearm_L", "Arm_L", (0.42, -0.02, 1.38), (0.37, -0.14, 0.96)),
        ("Hand_L", "Forearm_L", (0.37, -0.14, 0.96), (0.35, -0.18, 0.68)),
        ("Arm_R", "Chest", (-0.28, -0.03, 1.78), (-0.43, -0.02, 1.36)),
        ("Forearm_R", "Arm_R", (-0.43, -0.02, 1.36), (-0.37, -0.14, 0.94)),
        ("Hand_R", "Forearm_R", (-0.37, -0.14, 0.94), (-0.35, -0.18, 0.66)),
        ("Tail1", "Chest", (0.16, 0.08, 1.84), (0.72, 0.14, 1.74)),
        ("Tail2", "Tail1", (0.72, 0.14, 1.74), (1.18, 0.16, 1.36)),
        ("Tail3", "Tail2", (1.18, 0.16, 1.36), (1.28, 0.14, 0.84)),
        ("Tail4", "Tail3", (1.28, 0.14, 0.84), (1.02, 0.10, 0.42)),
        ("Tail5", "Tail4", (1.02, 0.10, 0.42), (0.56, 0.06, 0.14)),
        ("Tail6", "Tail5", (0.56, 0.06, 0.14), (0.04, 0.02, 0.04)),
    ]
    arm = create_armature("Demon_Akuryo", bones)
    mb = RiggedMeshBuilder("Demon_Akuryo_Mesh")

    # 1. GAUNT GNARLED SINEWY RIB-TORSO (emaciated pinched waist, deep sunken sternum, jagged tattered lower edge!)
    def torso_prof(u, th):
        front = max(0.0, math.sin(th))
        back = max(0.0, -math.sin(th))
        rib_ridges = math.exp(-((u - 0.56) / 0.25) ** 2) * front * (0.14 * abs(math.sin(u * 26.0)))
        sternum_hollow = -0.22 * math.exp(-((math.cos(th)) / 0.34) ** 2) * front * math.exp(-((u - 0.56) / 0.28) ** 2)
        hunched_spine = 0.20 * back * math.exp(-((u - 0.72) / 0.22) ** 2)
        # Jagged ragged waist tatters seamlessly sculpted into lower torso!
        shred_flare = (1.0 - smoothstep(u / 0.32)) * (0.35 * math.sin(th * 7.0 + 0.4) - 0.18)
        scapula = 0.16 * (abs(math.cos(th)) ** 1.3) * math.exp(-((u - 0.76) / 0.16) ** 2)
        return max(0.25, 1.0 + rib_ridges + sternum_hollow + hunched_spine + shred_flare + scapula), 0.0, 0.0

    torso_spine = [
        (0.00, 0.05, 1.06),
        (0.00, 0.04, 1.18),
        (0.00, 0.02, 1.34),
        (0.00, -0.01, 1.50),
        (0.00, -0.04, 1.66),
        (0.00, -0.06, 1.80),
        (0.00, -0.10, 1.92),
        (0.00, -0.15, 1.99),
    ]
    mb.add_sculpted_tube(
        centers=torso_spine,
        radii_x=[0.05, 0.15, 0.17, 0.24, 0.30, 0.33, 0.24, 0.12],
        radii_y=[0.04, 0.10, 0.13, 0.18, 0.22, 0.23, 0.17, 0.11],
        weights_list=[
            {"Torso": 1.0},
            {"Torso": 0.95, "Chest": 0.05},
            {"Torso": 0.70, "Chest": 0.30},
            {"Torso": 0.30, "Chest": 0.70},
            {"Chest": 0.90, "Neck": 0.10},
            {"Chest": 0.85, "Neck": 0.15},
            {"Chest": 0.35, "Neck": 0.65},
            {"Neck": 0.60, "Head": 0.40},
        ],
        mat=mats["flesh"],
        n_seg=28,
        profile_fn=torso_prof,
        cap_start=True,
        cap_end=True,
        uv_u_scale=1.0,
        uv_v_scale=0.92,
    )

    # Organic tapering ragged waist shreds emerging from INSIDE the pinched ribcage!
    for wi in range(10):
        ang = (wi / 10.0) * math.pi * 2.0 + 0.15
        sx = math.cos(ang) * 0.13
        sy = math.sin(ang) * 0.09 + 0.02
        sz = 1.26 + 0.04 * math.sin(wi * 1.9)
        length = 0.22 + 0.18 * ((wi * 37) % 10) / 10.0
        flare_x = 0.08 * math.cos(ang)
        flare_y = 0.08 * math.sin(ang) + 0.04
        pts = catmull_rom(
            [
                (Vector((sx * 0.6, sy * 0.6, sz + 0.08)), 0.012),  # anchored cleanly inside torso!
                (Vector((sx, sy, sz)), 0.036),
                (Vector((sx + flare_x * 0.6, sy + flare_y * 0.5, sz - length * 0.5)), 0.022),
                (Vector((sx + flare_x, sy + flare_y, sz - length)), 0.003),
            ],
            samples_per_seg=4,
        )
        mb.add_ribbon_strip(
            [p[0] for p in pts],
            [p[1] for p in pts],
            [p[1] * 0.32 for p in pts],
            [{"Torso": 1.0} for _ in pts],
            mats["flesh"] if wi % 2 == 0 else mats["ink"],
            n_seg=8,
        )

    # Organic curved smoky flame-wisps rising smoothly off the Right shoulder (-X side, matching concept art!)
    for si in range(7):
        dx = -0.24 - si * 0.026
        dy = 0.01 + 0.025 * (si % 3)
        h_reach = 0.24 + 0.06 * ((si * 7) % 4)
        pts = catmull_rom(
            [
                (Vector((dx + 0.07, dy, 1.70 - si * 0.02)), 0.018),
                (Vector((dx, dy + 0.01, 1.78 - si * 0.01)), 0.042),
                (Vector((dx - 0.08, dy + 0.04, 1.78 + h_reach * 0.55)), 0.028),
                (Vector((dx - 0.04 - 0.05 * (si % 2), dy + 0.09, 1.78 + h_reach)), 0.003),
            ],
            samples_per_seg=5,
        )
        mb.add_ribbon_strip(
            [p[0] for p in pts],
            [p[1] for p in pts],
            [p[1] * 0.30 for p in pts],
            [{"Chest": 0.75, "Arm_R": 0.25} for _ in pts],
            mats["ink"] if si % 2 == 0 else mats["flesh"],
            n_seg=8,
        )

    # 2. PALE BLEACHED SKULL-MASK HEAD WITH DEEP SHADOW CLEFT, CRIMSON EYE & SEAMLESS FANGS
    def mask_deform(lx, ly, lz, u_frac, th):
        is_front = max(0.0, -ly / 0.14)
        # Deep sharp central vertical cleft
        cleft = math.exp(-((lx) / 0.022) ** 2) * is_front * math.exp(-((lz - 0.01) / 0.14) ** 2)
        ly += 0.068 * cleft
        # Cheek/brow ridges framing the slit
        ridge = math.exp(-((abs(lx) - 0.042) / 0.026) ** 2) * is_front * 0.028
        ly -= ridge
        if lz < -0.02:
            taper = clamp01((-lz - 0.02) / 0.16)
            lx *= (1.0 - 0.44 * taper)
            ly *= (1.0 - 0.28 * taper)
        if ly > 0.0:
            ly *= 1.15
        return lx, ly, lz

    mb.add_sculpted_ellipsoid(
        center=(0.0, -0.18, 2.02),
        rx=0.125,
        ry=0.145,
        rz=0.185,
        weights={"Head": 0.92, "Neck": 0.08},
        mat=mats["mask"],
        n_seg=28,
        n_rings=20,
        rot_euler=(math.radians(16), 0.0, 0.0),
        deform_fn=mask_deform,
    )

    # Twin downward mask-fangs rooted seamlessly inside the lower jaw cheeks!
    for sgn in (-1.0, 1.0):
        fang_pts = catmull_rom(
            [
                (Vector((sgn * 0.050, -0.22, 1.98)), 0.026),
                (Vector((sgn * 0.044, -0.26, 1.90)), 0.018),
                (Vector((sgn * 0.040, -0.27, 1.82)), 0.011),
                (Vector((sgn * 0.036, -0.25, 1.72)), 0.002),
            ],
            samples_per_seg=4,
        )
        mb.add_sculpted_tube(
            [p[0] for p in fang_pts],
            [p[1] for p in fang_pts],
            [p[1] * 0.80 for p in fang_pts],
            [{"Head": 1.0} for _ in fang_pts],
            mats["mask"],
            n_seg=10,
        )

    # Glowing crimson-black eye nested deeply inside the vertical cleft
    mb.add_sculpted_ellipsoid(
        center=(0.0, -0.265, 2.01),
        rx=0.018,
        ry=0.022,
        rz=0.028,
        weights={"Head": 1.0},
        mat=mats["eye"],
        n_seg=14,
        n_rings=10,
    )

    # 3. TWO LONG GAUNT HANGING SKELETAL-CLAWED ARMS (seamless wrist->palm->4 hooked claws!)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        b_arm = f"Arm_{side}"
        b_fore = f"Forearm_{side}"
        b_hand = f"Hand_{side}"

        # Continuous loft from shoulder -> crooked elbow -> wrist -> tapered palm!
        arm_raw = [
            (Vector((sgn * 0.25, -0.03, 1.79)), 0.088),
            (Vector((sgn * 0.37, -0.02, 1.59)), 0.058),
            (Vector((sgn * 0.44, -0.01, 1.38)), 0.055),  # crooked gaunt elbow
            (Vector((sgn * 0.40, -0.08, 1.18)), 0.046),
            (Vector((sgn * 0.37, -0.14, 0.96)), 0.038),  # wrist
            (Vector((sgn * 0.36, -0.15, 0.87)), 0.050),  # skeletal palm flare!
            (Vector((sgn * 0.36, -0.15, 0.82)), 0.036),
        ]
        arm_cr = catmull_rom(arm_raw, samples_per_seg=4)
        arm_w = []
        for idx in range(len(arm_cr)):
            frac = idx / max(1, len(arm_cr) - 1)
            if frac < 0.38:
                arm_w.append({b_arm: 1.0 - frac * 0.5, b_fore: frac * 0.5})
            elif frac < 0.72:
                arm_w.append({b_arm: max(0.0, 0.5 - (frac - 0.38)), b_fore: 0.88})
            else:
                arm_w.append({b_fore: max(0.0, 1.0 - (frac - 0.72) * 3.2), b_hand: min(1.0, (frac - 0.72) * 3.2)})

        def arm_prof(u_f, th):
            elbow_spike = 0.24 * math.exp(-((u_f - 0.36) / 0.10) ** 2) * max(0.0, math.cos(th * 2.0))
            sinew = 0.10 * math.sin(th * 4.0)
            palm_flat = -0.25 * smoothstep((u_f - 0.78) / 0.22) * (math.sin(th) ** 2)
            return max(0.35, 1.0 + elbow_spike + sinew + palm_flat), 0.0, 0.0

        mb.add_sculpted_tube(
            [p[0] for p in arm_cr],
            [p[1] for p in arm_cr],
            [p[1] * 0.85 for p in arm_cr],
            arm_w,
            mats["flesh"],
            n_seg=14,
            profile_fn=arm_prof,
        )

        # Jagged ink-smoke fins trailing smoothly off elbow & forearm
        for fi, (fz, flen, fout) in enumerate([(1.38, 0.24, 0.14), (1.16, 0.20, 0.10)]):
            wisp_pts = catmull_rom(
                [
                    (Vector((sgn * 0.40, 0.00, fz + 0.04)), 0.014),
                    (Vector((sgn * 0.44, 0.02, fz)), 0.032),
                    (Vector((sgn * (0.45 + fout * 0.7), 0.09, fz - flen * 0.45)), 0.022),
                    (Vector((sgn * (0.42 + fout), 0.16, fz - flen)), 0.003),
                ],
                samples_per_seg=4,
            )
            mb.add_ribbon_strip(
                [p[0] for p in wisp_pts],
                [p[1] for p in wisp_pts],
                [p[1] * 0.30 for p in wisp_pts],
                [{b_arm if fi == 0 else b_fore: 1.0} for _ in wisp_pts],
                mats["ink"],
                n_seg=8,
            )

        # 4 spindly, hooked dark crimson-black skeletal claws rooted into the palm!
        finger_offsets = [
            (-0.036, -0.022, 0.23, -0.022),
            (-0.012, -0.028, 0.29, -0.008),
            (0.014, -0.024, 0.30, 0.010),
            (0.038, -0.012, 0.26, 0.024),
        ]
        for fx_off, fy_off, flen, spread in finger_offsets:
            knuckle = Vector((sgn * (0.36 + fx_off), -0.15 + fy_off, 0.84))
            mid_j = knuckle + Vector((sgn * spread * 1.5, -0.045, -flen * 0.46))
            tip_j = knuckle + Vector((sgn * spread * 0.4, 0.022, -flen))
            f_pts = catmull_rom([(knuckle, 0.014), (mid_j, 0.010), (tip_j, 0.002)], samples_per_seg=5)
            mb.add_sculpted_tube(
                [p[0] for p in f_pts],
                [p[1] for p in f_pts],
                [p[1] * 0.82 for p in f_pts],
                [{b_hand: 1.0} for _ in f_pts],
                mats["claw"],
                n_seg=8,
            )

    # 4. MASSIVE SWEEPING CALLIGRAPHY SMOKE-TAIL C-ARC -> SWIRLING INK SHADOW PUDDLE
    # Smooth, kink-free sweeping ribbons (~1.6m C-arc)
    tail_ctrl = [
        (Vector((0.12, 0.05, 1.83)), 0.13),
        (Vector((0.54, 0.12, 1.81)), 0.16),
        (Vector((0.98, 0.16, 1.62)), 0.17),
        (Vector((1.30, 0.16, 1.24)), 0.16),
        (Vector((1.34, 0.14, 0.84)), 0.15),
        (Vector((1.12, 0.11, 0.48)), 0.14),
        (Vector((0.72, 0.07, 0.22)), 0.13),
        (Vector((0.30, 0.04, 0.07)), 0.12),
        (Vector((0.02, 0.01, 0.02)), 0.10),
    ]
    tail_cr = catmull_rom(tail_ctrl, samples_per_seg=8)
    n_t = len(tail_cr)
    tail_bones = ["Tail1", "Tail2", "Tail3", "Tail4", "Tail5", "Tail6"]
    tail_w = []
    for idx in range(n_t):
        u_t = idx / max(1, n_t - 1)
        pos_b = u_t * (len(tail_bones) - 1)
        i0 = int(math.floor(pos_b))
        i1 = min(len(tail_bones) - 1, i0 + 1)
        f = pos_b - i0
        if idx < 6:
            tail_w.append({"Chest": max(0.0, 0.6 - idx * 0.1), "Tail1": 0.4 + idx * 0.1})
        elif i0 == i1:
            tail_w.append({tail_bones[i0]: 0.75, "Puddle": 0.25})
        else:
            tail_w.append({tail_bones[i0]: 1.0 - f, tail_bones[i1]: f})

    mb.add_ribbon_strip(
        [p[0] for p in tail_cr],
        [p[1] for p in tail_cr],
        [p[1] * 0.24 for p in tail_cr],
        tail_w,
        mats["ink"],
        n_seg=14,
        twist_fn=lambda uf: uf * 0.55,
    )

    ribbon_specs = [
        (0.14, 0.04, 0.046, 0.12, 0.86, 0.35),
        (-0.10, -0.04, 0.038, 0.16, 0.90, -0.35),
        (0.20, -0.03, 0.030, 0.22, 0.78, 0.45),
        (-0.06, 0.08, 0.034, 0.36, 0.96, -0.25),
    ]
    for r_out, r_fwd, r_thick, u_start, u_end, tw in ribbon_specs:
        sub_pts = []
        sub_w = []
        for idx in range(n_t):
            u_t = idx / max(1, n_t - 1)
            if u_t < u_start or u_t > u_end:
                continue
            local_u = (u_t - u_start) / max(0.05, u_end - u_start)
            arch = math.sin(local_u * math.pi)
            p_base = tail_cr[idx][0]
            offset = Vector((r_out * arch, r_fwd * arch, 0.03 * arch))
            rad = r_thick * (0.20 + 0.80 * arch)
            sub_pts.append((p_base + offset, rad))
            sub_w.append(tail_w[idx])
        if len(sub_pts) >= 4:
            mb.add_ribbon_strip(
                [p[0] for p in sub_pts],
                [p[1] for p in sub_pts],
                [p[1] * 0.22 for p in sub_pts],
                sub_w,
                mats["ink"],
                n_seg=10,
                twist_fn=lambda uf, tw=tw: uf * tw,
            )

    # 5. SWIRLING DARK INK-AND-BLOOD SHADOW PUDDLE AT Z = 0.0..0.03 (smooth organic ink pool!)
    n_p_seg = 48
    puddle_rings = []
    radii_p = [0.06, 0.18, 0.34, 0.52, 0.70, 0.86]
    heights_p = [0.026, 0.024, 0.018, 0.011, 0.006, 0.002]
    for ri, (prad, pz) in enumerate(zip(radii_p, heights_p)):
        pts = []
        for si in range(n_p_seg):
            th = (si / n_p_seg) * math.pi * 2.0
            lobe = 1.0 + 0.09 * math.sin(th * 3.0 + ri * 0.35) + 0.06 * math.cos(th * 7.0 - ri * 0.25)
            rx_p = prad * lobe * 1.18
            ry_p = prad * lobe * 0.88
            pts.append(Vector((math.cos(th) * rx_p + 0.04, math.sin(th) * ry_p, pz)))
        puddle_rings.append((pts, {"Puddle": 1.0}))
    mb.add_loft(puddle_rings, mats["ink"], cap_start=True, cap_end=True, uv_u_scale=1.0, uv_v_scale=0.90)

    mesh_obj = mb.build_object(arm)

    def akuryo_idle(pb, t):
        ph = t * math.pi * 2.0
        s = math.sin(ph)
        s2 = math.sin(ph * 2.0)
        c2 = math.cos(ph * 2.0)
        # Weightless figure-8 levitation above grounded liquid-ink puddle
        set_world_loc(pb["Torso"], 0.10 * s, 0.04 * math.cos(ph), 0.05 + 0.10 * s2)
        set_world_rot(pb["Torso"], 5.0 + 4.0 * c2, 7.0 * s, 5.0 * math.sin(ph + 0.5))

        ph_c = ph - 0.55
        set_world_rot(pb["Chest"], 3.0 + 3.5 * math.sin(ph_c * 2.0), -4.5 * math.sin(ph_c), 4.0 * math.cos(ph_c))

        # Eerie Japanese kaidan head tilt: slow hold + sudden creepy twitch-tilt (+20 deg -> -16 deg)
        if t < 0.22:
            u = smoothstep(t / 0.22)
            h_roll, h_yaw, h_pitch = 20.0 * u, -11.0 * u, 6.0 * u
        elif t < 0.42:
            env = math.sin(((t - 0.22) / 0.20) * math.pi)
            h_roll = 20.0 + 0.7 * env * math.sin(ph * 6.0)
            h_yaw = -11.0
            h_pitch = 6.0
        elif t < 0.50:
            u = smoothstep((t - 0.42) / 0.08)
            h_roll = 20.0 - 36.0 * u
            h_yaw = -11.0 + 23.0 * u
            h_pitch = 6.0 - 14.0 * u
        elif t < 0.78:
            env = math.sin(((t - 0.50) / 0.28) * math.pi)
            h_roll = -16.0 - 0.7 * env * math.sin(ph * 6.0)
            h_yaw = 12.0
            h_pitch = -8.0
        else:
            u = smoothstep((t - 0.78) / 0.22)
            ik = 1.0 - u
            h_roll, h_yaw, h_pitch = -16.0 * ik, 12.0 * ik, -8.0 * ik

        set_world_rot(pb["Neck"], -2.0 + 0.25 * h_pitch, 0.22 * h_roll, 0.25 * h_yaw)
        set_world_rot(pb["Head"], -4.0 + h_pitch - 3.0 * s2, h_roll, h_yaw)

        # Weightless drifting skeletal arms lagging behind torso float + eerie claw curling
        ph_arm = ph - 0.85
        ph_fore = ph - 1.35
        ph_hand = ph - 1.85
        set_world_rot(pb["Arm_L"], -14.0 + 11.0 * math.sin(ph_arm), -11.0 - 5.0 * math.cos(ph_arm), 6.0 * math.sin(ph_arm * 2.0))
        set_world_rot(pb["Forearm_L"], -22.0 + 12.0 * math.sin(ph_fore), -4.0 * math.sin(ph_fore), 8.0 * math.cos(ph_fore))
        set_world_rot(pb["Hand_L"], -14.0 + 20.0 * math.sin(ph_hand * 2.0), 8.0 * math.sin(ph_hand), 10.0 * math.cos(ph_hand))

        set_world_rot(pb["Arm_R"], -16.0 + 11.0 * math.sin(ph_arm + 0.55), 12.0 + 5.0 * math.cos(ph_arm + 0.55), -6.0 * math.sin((ph_arm + 0.55) * 2.0))
        set_world_rot(pb["Forearm_R"], -20.0 + 12.0 * math.sin(ph_fore + 0.55), 4.0 * math.sin(ph_fore + 0.55), -8.0 * math.cos(ph_fore + 0.55))
        set_world_rot(pb["Hand_R"], -14.0 + 20.0 * math.sin((ph_hand + 0.55) * 2.0), -8.0 * math.sin(ph_hand + 0.55), -10.0 * math.cos(ph_hand + 0.55))

        # Fluid ink-in-water traveling wave rippling down the calligraphy smoke tail
        for ti in range(1, 7):
            t_ph = ph - ti * 0.65
            amp = max(0.28, 1.0 - 0.14 * (ti - 1))
            set_world_rot(
                pb[f"Tail{ti}"],
                7.5 * amp * math.sin(t_ph) + 2.0 * amp * math.sin(2.0 * t_ph),
                8.5 * amp * math.cos(t_ph),
                6.5 * amp * math.sin(t_ph + 0.7),
            )

        # Grounded shadow pool at Z = 0 gently swirling and breathing like liquid ink
        set_world_loc(pb["Puddle"], 0.0, 0.0, 0.0)
        set_world_rot(pb["Puddle"], 0.0, 0.0, 14.0 * s + 5.0 * s2)
        set_world_scale(pb["Puddle"], 1.0 + 0.07 * math.sin(ph * 2.0 - 0.4), 1.0 + 0.07 * math.cos(ph * 2.0 - 0.4), 1.0)

    def akuryo_walk(pb, t):
        ph = t * math.pi * 2.0
        s = math.sin(ph)
        c = math.cos(ph)
        s2 = math.sin(ph * 2.0)
        # Weightless phantom glide (~24 deg forward pitch toward -Y, zero heavy footsteps)
        set_world_loc(pb["Torso"], 0.06 * s, -0.08, 0.06 + 0.05 * s2)
        set_world_rot(pb["Torso"], 15.0 + 3.0 * s, 5.0 * s, 6.0 * c)
        set_world_rot(pb["Chest"], 9.0 + 2.5 * math.cos(ph - 0.4), -3.5 * math.sin(ph - 0.4), -4.0 * math.cos(ph - 0.4))
        set_world_rot(pb["Neck"], -8.0, 2.0 * s, 0.0)
        set_world_rot(pb["Head"], -14.0 + 3.0 * c, 7.0 * math.sin(ph + 0.4), -5.0 * c)

        # Gaunt arms trail hauntingly back and downward in the slipstream
        set_world_rot(pb["Arm_L"], 10.0 + 7.0 * math.sin(ph - 0.5), -11.0 - 4.0 * c, 6.0 + 4.0 * s)
        set_world_rot(pb["Forearm_L"], 12.0 + 6.0 * math.cos(ph - 0.9), 0.0, 5.0 * math.sin(ph - 0.9))
        set_world_rot(pb["Hand_L"], 14.0 + 10.0 * math.sin(ph - 1.3), 4.0 * c, 0.0)

        set_world_rot(pb["Arm_R"], 10.0 + 7.0 * math.sin(ph + 0.2), 11.0 + 4.0 * c, -6.0 - 4.0 * s)
        set_world_rot(pb["Forearm_R"], 12.0 + 6.0 * math.cos(ph - 0.2), 0.0, -5.0 * math.sin(ph - 0.9))
        set_world_rot(pb["Hand_R"], 14.0 + 10.0 * math.sin(ph - 0.6), -4.0 * c, 0.0)

        # Tail streams backward in sweeping calligraphy S-ribbon
        set_world_rot(pb["Tail1"], -6.0 + 4.0 * s, 4.0 * c, 14.0 + 5.0 * s)
        for ti in range(2, 7):
            t_ph = ph - ti * 0.75
            amp = max(0.25, 1.0 - 0.18 * (ti - 2))
            set_world_rot(pb[f"Tail{ti}"], 6.5 * amp * math.sin(t_ph), 6.0 * amp * math.cos(t_ph), 5.0 * amp * math.sin(t_ph + 0.5))

        set_world_loc(pb["Puddle"], 0.02 * s, 0.10, 0.0)
        set_world_rot(pb["Puddle"], 0.0, 0.0, 10.0 * s)
        set_world_scale(pb["Puddle"], 0.94 + 0.05 * s2, 1.12 + 0.05 * math.cos(ph * 2.0), 1.0)

    def akuryo_run(pb, t):
        ph = t * math.pi * 2.0
        s = math.sin(ph)
        c = math.cos(ph)
        s2 = math.sin(ph * 2.0)
        # Predatory fast phantom glide (~36 deg forward pitch toward -Y, arms reaching wickedly forward)
        set_world_loc(pb["Torso"], 0.07 * s, -0.16, 0.06 + 0.05 * s2)
        set_world_rot(pb["Torso"], 22.0 + 3.5 * s, 7.0 * s, 6.0 * c)
        set_world_rot(pb["Chest"], 14.0 + 2.5 * math.cos(ph - 0.35), -5.0 * math.sin(ph - 0.35), -5.0 * math.cos(ph - 0.35))
        set_world_rot(pb["Neck"], -10.0, 3.0 * s, 0.0)
        set_world_rot(pb["Head"], -22.0 + 3.0 * c, -7.0 * s, -4.0 * c)

        # Skeletal claws reach wickedly forward (-Y) like a ghost lunging to possess its victim
        set_world_rot(pb["Arm_L"], -102.0 + 9.0 * math.sin(ph - 0.3), -14.0 - 4.0 * c, -8.0)
        set_world_rot(pb["Forearm_L"], -14.0 + 7.0 * math.cos(ph - 0.7), 0.0, 5.0 * s)
        set_world_rot(pb["Hand_L"], 18.0 + 12.0 * s2, 5.0 * c, 0.0)

        set_world_rot(pb["Arm_R"], -102.0 + 9.0 * math.sin(ph + 0.5), 14.0 + 4.0 * c, 8.0)
        set_world_rot(pb["Forearm_R"], -14.0 + 7.0 * math.cos(ph + 0.1), 0.0, -5.0 * s)
        set_world_rot(pb["Hand_R"], 18.0 - 12.0 * s2, -5.0 * c, 0.0)

        # Streaming calligraphy S-ribbon tail without self-folding or sharp bottom hook
        set_world_rot(pb["Tail1"], -10.0 + 4.0 * s, 5.0 * c, 18.0 + 6.0 * s)
        for ti in range(2, 7):
            t_ph = ph - ti * 0.85
            amp = max(0.22, 1.0 - 0.19 * (ti - 2))
            set_world_rot(pb[f"Tail{ti}"], 7.0 * amp * math.sin(t_ph), 6.5 * amp * math.cos(t_ph), 5.5 * amp * math.sin(t_ph))

        set_world_loc(pb["Puddle"], 0.0, 0.18, 0.0)
        set_world_rot(pb["Puddle"], 0.0, 0.0, 12.0 * s)
        set_world_scale(pb["Puddle"], 0.88, 1.22 + 0.06 * s2, 1.0)

    def akuryo_attack(pb, t):
        # Terrifying possession lunge: coil back -> explosive forward grasp -> eerie float recoil
        if t < 0.30:
            k = smoothstep(t / 0.30)
            set_world_loc(pb["Torso"], 0.0, 0.18 * k, 0.12 * k)
            set_world_rot(pb["Torso"], -16.0 * k, 6.0 * k, -12.0 * k)
            set_world_rot(pb["Chest"], -12.0 * k, 4.0 * k, -10.0 * k)
            set_world_rot(pb["Neck"], 8.0 * k, 0.0, 0.0)
            set_world_rot(pb["Head"], 14.0 * k, 18.0 * k, 8.0 * k)
            set_world_rot(pb["Arm_L"], 24.0 * k, -38.0 * k, 16.0 * k)
            set_world_rot(pb["Forearm_L"], -42.0 * k, 0.0, 0.0)
            set_world_rot(pb["Hand_L"], -18.0 * k, 0.0, 0.0)
            set_world_rot(pb["Arm_R"], 24.0 * k, 38.0 * k, -16.0 * k)
            set_world_rot(pb["Forearm_R"], -42.0 * k, 0.0, 0.0)
            set_world_rot(pb["Hand_R"], -18.0 * k, 0.0, 0.0)
            set_world_rot(pb["Tail1"], -10.0 * k, -10.0 * k, -12.0 * k)
            set_world_rot(pb["Tail2"], -8.0 * k, -8.0 * k, -8.0 * k)
            set_world_loc(pb["Puddle"], 0.0, 0.10 * k, 0.0)
            set_world_scale(pb["Puddle"], 1.0 - 0.08 * k, 1.0 - 0.08 * k, 1.0)
        elif t < 0.52:
            k = ease_out_cubic((t - 0.30) / 0.22)
            set_world_loc(pb["Torso"], 0.0, 0.18 - 0.72 * k, 0.12 - 0.08 * k)
            set_world_rot(pb["Torso"], -16.0 + 42.0 * k, 6.0 * (1.0 - k), -12.0 + 12.0 * k)
            set_world_rot(pb["Chest"], -12.0 + 28.0 * k, 4.0 * (1.0 - k), -10.0 + 10.0 * k)
            set_world_rot(pb["Neck"], 8.0 - 20.0 * k, 0.0, 0.0)
            set_world_rot(pb["Head"], 14.0 - 48.0 * k, 18.0 * (1.0 - k), 8.0 * (1.0 - k))
            set_world_rot(pb["Arm_L"], 24.0 - 150.0 * k, -38.0 + 26.0 * k, 16.0 - 26.0 * k)
            set_world_rot(pb["Forearm_L"], -42.0 + 36.0 * k, 0.0, 0.0)
            set_world_rot(pb["Hand_L"], -18.0 + 44.0 * k, 0.0, 0.0)
            set_world_rot(pb["Arm_R"], 24.0 - 150.0 * k, 38.0 - 26.0 * k, -16.0 + 26.0 * k)
            set_world_rot(pb["Forearm_R"], -42.0 + 36.0 * k, 0.0, 0.0)
            set_world_rot(pb["Hand_R"], -18.0 + 44.0 * k, 0.0, 0.0)
            set_world_rot(pb["Tail1"], -10.0 + 22.0 * k, -10.0 + 20.0 * k, -12.0 + 38.0 * k)
            set_world_rot(pb["Tail2"], -8.0 + 16.0 * k, -8.0 + 16.0 * k, -8.0 + 20.0 * k)
            set_world_rot(pb["Tail3"], 7.0 * k, 9.0 * k, 10.0 * k)
            set_world_rot(pb["Tail4"], 5.0 * k, 6.0 * k, 6.0 * k)
            set_world_loc(pb["Puddle"], 0.0, 0.10 - 0.34 * k, 0.0)
            set_world_scale(pb["Puddle"], 0.92 + 0.28 * k, 0.92 + 0.38 * k, 1.0)
        else:
            u = smoothstep((t - 0.52) / 0.48)
            ik = 1.0 - u
            wave = math.sin(u * math.pi)
            set_world_loc(pb["Torso"], 0.0, -0.54 * ik, 0.04 * ik + 0.05 * wave)
            set_world_rot(pb["Torso"], 26.0 * ik, 4.0 * wave, 0.0)
            set_world_rot(pb["Chest"], 16.0 * ik, -4.0 * wave, 0.0)
            set_world_rot(pb["Neck"], -12.0 * ik, 0.0, 0.0)
            set_world_rot(pb["Head"], -34.0 * ik, -6.0 * wave, 0.0)
            set_world_rot(pb["Arm_L"], -126.0 * ik + 12.0 * wave, -12.0 * ik - 6.0 * wave, -10.0 * ik)
            set_world_rot(pb["Forearm_L"], -6.0 * ik - 16.0 * wave, 0.0, 0.0)
            set_world_rot(pb["Hand_L"], 26.0 * ik, 0.0, 0.0)
            set_world_rot(pb["Arm_R"], -126.0 * ik + 12.0 * wave, 12.0 * ik + 6.0 * wave, 10.0 * ik)
            set_world_rot(pb["Forearm_R"], -6.0 * ik - 16.0 * wave, 0.0, 0.0)
            set_world_rot(pb["Hand_R"], 26.0 * ik, 0.0, 0.0)
            set_world_rot(pb["Tail1"], 12.0 * ik, 10.0 * ik, 26.0 * ik)
            set_world_rot(pb["Tail2"], 8.0 * ik, 8.0 * ik, 12.0 * ik)
            set_world_rot(pb["Tail3"], 7.0 * ik, 9.0 * ik, 10.0 * ik)
            set_world_rot(pb["Tail4"], 5.0 * ik, 6.0 * ik, 6.0 * ik)
            set_world_loc(pb["Puddle"], 0.0, -0.24 * ik, 0.0)
            set_world_scale(pb["Puddle"], 1.0 + 0.20 * ik, 1.0 + 0.30 * ik, 1.0)

    def akuryo_death(pb, t):
        # Spectral implosion into shadow pool: thrashing spasm rising -> limbs limp -> sink & dissolve into puddle
        if t < 0.26:
            u = smoothstep(t / 0.26)
            spasm = math.sin(t * 28.0)
            set_world_loc(pb["Torso"], 0.05 * spasm * u, 0.06 * u, 0.20 * u)
            set_world_rot(pb["Torso"], -20.0 * u + 8.0 * spasm, 10.0 * spasm * u, 16.0 * spasm * u)
            set_world_rot(pb["Chest"], -14.0 * u, -8.0 * spasm * u, -10.0 * u)
            set_world_rot(pb["Head"], 18.0 * u, 28.0 * spasm * u, 16.0 * math.cos(t * 24.0) * u)
            set_world_rot(pb["Arm_L"], -95.0 * u, -32.0 * u, 14.0 * u)
            set_world_rot(pb["Forearm_L"], -28.0 * u, 0.0, 0.0)
            set_world_rot(pb["Arm_R"], -95.0 * u, 32.0 * u, -14.0 * u)
            set_world_rot(pb["Forearm_R"], -28.0 * u, 0.0, 0.0)
            for ti in range(1, 7):
                amp = 1.0 - 0.12 * (ti - 1)
                set_world_rot(pb[f"Tail{ti}"], -8.0 * amp * u + 8.0 * amp * spasm, -10.0 * amp * u, 10.0 * amp * spasm)
            set_world_scale(pb["Puddle"], 1.0 + 0.14 * u, 1.0 + 0.14 * u, 1.0)
        elif t < 0.52:
            k = smoothstep((t - 0.26) / 0.26)
            ik = 1.0 - k
            set_world_loc(pb["Torso"], 0.0, 0.06 * ik, 0.20 - 0.55 * k)
            set_world_rot(pb["Torso"], -20.0 * ik + 20.0 * k, 10.0 * k, 55.0 * k)
            set_world_rot(pb["Chest"], -14.0 * ik + 18.0 * k, 0.0, -10.0 * ik + 18.0 * k)
            set_world_rot(pb["Head"], 18.0 * ik - 26.0 * k, 14.0 * k, 0.0)
            set_world_scale(pb["Torso"], 1.0 - 0.18 * k, 1.0 - 0.18 * k, 1.0 - 0.12 * k)
            set_world_rot(pb["Arm_L"], -95.0 * ik + 8.0 * k, -32.0 * ik - 8.0 * k, 14.0 * ik)
            set_world_rot(pb["Forearm_L"], -28.0 * ik + 16.0 * k, 0.0, 0.0)
            set_world_rot(pb["Hand_L"], 18.0 * k, 0.0, 0.0)
            set_world_rot(pb["Arm_R"], -95.0 * ik + 8.0 * k, 32.0 * ik + 8.0 * k, -14.0 * ik)
            set_world_rot(pb["Forearm_R"], -28.0 * ik + 16.0 * k, 0.0, 0.0)
            set_world_rot(pb["Hand_R"], 18.0 * k, 0.0, 0.0)
            for ti in range(1, 7):
                amp = 1.0 - 0.12 * (ti - 1)
                set_world_rot(pb[f"Tail{ti}"], -8.0 * amp * ik + 10.0 * amp * k, -10.0 * amp * ik + 12.0 * amp * k, 12.0 * amp * k)
                set_world_scale(pb[f"Tail{ti}"], 1.0 - 0.15 * k, 1.0 - 0.15 * k, 1.0 - 0.15 * k)
            set_world_scale(pb["Puddle"], 1.14 + 0.24 * k, 1.14 + 0.24 * k, 1.0)
        else:
            d = smoothstep((t - 0.52) / 0.48)
            set_world_loc(pb["Torso"], 0.0, 0.0, -0.35 - 0.87 * d)
            set_world_rot(pb["Torso"], 20.0 - 34.0 * d, 10.0 * (1.0 - d), 55.0 + 165.0 * d)
            set_world_rot(pb["Chest"], 18.0 - 32.0 * d, 0.0, 18.0 + 40.0 * d)
            set_world_rot(pb["Head"], -26.0 - 14.0 * d, 14.0 * (1.0 - d), 0.0)
            set_world_scale(pb["Torso"], 0.82 - 0.67 * d, 0.82 - 0.67 * d, 0.88 - 0.80 * d)
            set_world_rot(pb["Arm_L"], 8.0 + 10.0 * d, -8.0 * (1.0 - d), 0.0)
            set_world_rot(pb["Forearm_L"], 16.0 * (1.0 - d), 0.0, 0.0)
            set_world_rot(pb["Hand_L"], 18.0 * (1.0 - d), 0.0, 0.0)
            set_world_rot(pb["Arm_R"], 8.0 + 10.0 * d, 8.0 * (1.0 - d), 0.0)
            set_world_rot(pb["Forearm_R"], 16.0 * (1.0 - d), 0.0, 0.0)
            set_world_rot(pb["Hand_R"], 18.0 * (1.0 - d), 0.0, 0.0)
            for ti in range(1, 7):
                amp = 1.0 - 0.12 * (ti - 1)
                set_world_rot(pb[f"Tail{ti}"], 10.0 * amp + 10.0 * amp * d, 12.0 * amp * d, 12.0 * amp + 16.0 * amp * d)
                set_world_scale(pb[f"Tail{ti}"], 0.85 - 0.70 * d, 0.85 - 0.70 * d, 0.85 - 0.70 * d)
            p_flare = 1.38 + 0.14 * math.sin(d * math.pi) - 0.16 * d
            set_world_rot(pb["Puddle"], 0.0, 0.0, 45.0 * d)
            set_world_scale(pb["Puddle"], p_flare, p_flare, 1.0)

    bake_action_to_nla(arm, "Idle", 72, akuryo_idle, loop=True, step=1)
    bake_action_to_nla(arm, "Walk", 36, akuryo_walk, loop=True, step=1)
    bake_action_to_nla(arm, "Run", 24, akuryo_run, loop=True, step=1)
    bake_action_to_nla(arm, "Attack", 28, akuryo_attack, loop=True, step=1)
    bake_action_to_nla(arm, "Death", 34, akuryo_death, loop=False, step=1)

    return arm, mesh_obj


# ==============================================================================
# 5. MODEL 2: DEMON ONDEKO (Dancing Soul-Draining Demon / 鬼太鼓)
# ==============================================================================

def build_ondeko(mats):
    bones = [
        ("Root", None, (0.0, 0.0, 0.0), (0.0, 0.0, 0.25)),
        ("Pelvis", "Root", (0.0, 0.02, 0.88), (0.0, 0.0, 1.08)),
        ("Spine1", "Pelvis", (0.0, 0.0, 1.08), (0.0, -0.02, 1.36)),
        ("Spine2", "Spine1", (0.0, -0.02, 1.36), (0.0, -0.06, 1.66)),
        ("Neck", "Spine2", (0.0, -0.06, 1.66), (0.0, -0.10, 1.78)),
        ("Head", "Neck", (0.0, -0.10, 1.78), (0.0, -0.14, 2.08)),
        ("Jaw", "Head", (0.0, -0.15, 1.80), (0.0, -0.28, 1.72)),
        ("HairL", "Head", (0.14, -0.04, 1.88), (0.58, 0.16, 2.08)),
        ("HairR", "Head", (-0.14, -0.04, 1.88), (-0.58, 0.16, 2.08)),
        ("HairBack", "Head", (0.0, 0.06, 1.86), (0.0, 0.44, 1.70)),
        ("MonRing", "Root", (0.0, 0.0, 1.42), (0.0, -0.28, 1.42)),
        ("ShoulderL", "Spine2", (0.20, -0.04, 1.58), (0.42, -0.02, 1.58)),
        ("UpperArmL", "ShoulderL", (0.42, -0.02, 1.58), (0.62, -0.04, 1.34)),
        ("ForearmL", "UpperArmL", (0.62, -0.04, 1.34), (0.72, -0.24, 1.44)),
        ("HandL", "ForearmL", (0.72, -0.24, 1.44), (0.78, -0.34, 1.50)),
        ("ShoulderR", "Spine2", (-0.20, -0.04, 1.58), (-0.42, -0.02, 1.58)),
        ("UpperArmR", "ShoulderR", (-0.42, -0.02, 1.58), (-0.64, -0.04, 1.34)),
        ("ForearmR", "UpperArmR", (-0.64, -0.04, 1.34), (-0.72, -0.26, 1.42)),
        ("HandR", "ForearmR", (-0.72, -0.26, 1.42), (-0.78, -0.36, 1.48)),
        ("ThighL", "Pelvis", (0.22, 0.0, 0.86), (0.44, -0.12, 0.48)),
        ("ShinL", "ThighL", (0.44, -0.12, 0.48), (0.38, 0.02, 0.10)),
        ("FootL", "ShinL", (0.38, 0.02, 0.10), (0.42, -0.20, 0.03)),
        ("ThighR", "Pelvis", (-0.22, 0.0, 0.86), (-0.44, -0.12, 0.48)),
        ("ShinR", "ThighR", (-0.44, -0.12, 0.48), (-0.38, 0.02, 0.10)),
        ("FootR", "ShinR", (-0.38, 0.02, 0.10), (-0.42, -0.20, 0.03)),
        ("RibbonL", "Pelvis", (0.28, -0.04, 0.94), (0.50, 0.14, 0.68)),
        ("RibbonR", "Pelvis", (-0.28, -0.04, 0.94), (-0.52, 0.10, 0.64)),
    ]
    arm = create_armature("Demon_Ondeko", bones)
    mb = RiggedMeshBuilder("Demon_Ondeko_Mesh")

    # 1. DEEPLY SCULPTED MUSCULAR DARK SLATE-INDIGO KABUKI DANCER TORSO (16 spline rings for crisp pecs & abs!)
    def ondeko_torso_prof(u, th):
        front = max(0.0, math.sin(th))
        pectoral = math.exp(-((u - 0.70) / 0.12) ** 2) * front * (0.28 + 0.14 * abs(math.cos(th)))
        pec_under = -0.10 * math.exp(-((u - 0.56) / 0.06) ** 2) * front
        pec_cleft = -0.14 * math.exp(-((math.cos(th)) / 0.16) ** 2) * front * smoothstep((u - 0.30) / 0.45)
        abs_sculpt = math.exp(-((u - 0.34) / 0.18) ** 2) * front * (0.10 * abs(math.sin(u * 26.0)))
        lats = math.exp(-((u - 0.72) / 0.18) ** 2) * abs(math.cos(th)) * 0.20
        traps = math.exp(-((u - 0.88) / 0.10) ** 2) * (0.16 * abs(math.cos(th)))
        return max(0.4, 1.0 + pectoral + pec_under + pec_cleft + abs_sculpt + lats + traps), 0.0, 0.0

    torso_raw = [
        (Vector((0.0, 0.02, 0.88)), 0.24),
        (Vector((0.0, 0.00, 1.08)), 0.25),
        (Vector((0.0, -0.02, 1.28)), 0.30),
        (Vector((0.0, -0.04, 1.48)), 0.39),
        (Vector((0.0, -0.07, 1.66)), 0.35),
        (Vector((0.0, -0.10, 1.79)), 0.18),
    ]
    torso_cr = catmull_rom(torso_raw, samples_per_seg=3)
    torso_w = []
    for idx in range(len(torso_cr)):
        uf = idx / max(1, len(torso_cr) - 1)
        if uf < 0.25:
            torso_w.append({"Pelvis": 1.0 - uf * 2.0, "Spine1": uf * 2.0})
        elif uf < 0.60:
            f = (uf - 0.25) / 0.35
            torso_w.append({"Spine1": 1.0 - f * 0.8, "Spine2": f * 0.8})
        elif uf < 0.85:
            torso_w.append({"Spine2": 0.92, "Neck": 0.08})
        else:
            f = (uf - 0.85) / 0.15
            torso_w.append({"Spine2": 0.4 * (1.0 - f), "Neck": 0.6 + 0.1 * f, "Head": 0.3 * f})

    mb.add_sculpted_tube(
        centers=[p[0] for p in torso_cr],
        radii_x=[p[1] for p in torso_cr],
        radii_y=[p[1] * 0.68 for p in torso_cr],
        weights_list=torso_w,
        mat=mats["skin"],
        n_seg=26,
        profile_fn=ondeko_torso_prof,
    )

    for side, sgn in (("L", 1.0), ("R", -1.0)):
        mb.add_sculpted_ellipsoid(
            center=(sgn * 0.38, -0.03, 1.56),
            rx=0.17,
            ry=0.155,
            rz=0.155,
            weights={"Spine2": 0.4, f"Shoulder{side}": 0.35, f"UpperArm{side}": 0.25},
            mat=mats["skin"],
            n_seg=14,
            n_rings=10,
        )

    # 2. FIERCE CRIMSON KABUKI DEMON FACE, PROMINENT GLOWING GOLDEN EYES, ROARING FANGED JAW & HORNS
    def kabuki_face_deform(lx, ly, lz, u_f, th):
        is_f = max(0.0, -ly / 0.14)
        brow = math.exp(-((lz - 0.042) / 0.022) ** 2) * is_f * (0.032 + 0.014 * abs(math.sin(lx * 34.0)))
        cheek = math.exp(-(((abs(lx) - 0.088) ** 2 / 0.0022) + ((lz + 0.022) ** 2 / 0.0018))) * is_f * 0.034
        nose = math.exp(-(((lx) ** 2 / 0.0006) + ((lz + 0.006) ** 2 / 0.0009))) * is_f * 0.038
        # Deep sunken eye sockets so the golden eyes gleam unmistakably forward!
        eye_socket = (
            math.exp(-(((lx - 0.050) ** 2 + (lz - 0.016) ** 2) / 0.0008))
            + math.exp(-(((lx + 0.050) ** 2 + (lz - 0.016) ** 2) / 0.0008))
        ) * is_f
        ly -= (brow + cheek + nose)
        ly += 0.042 * eye_socket
        return lx, ly, lz

    mb.add_sculpted_ellipsoid(
        center=(0.0, -0.14, 1.92),
        rx=0.135,
        ry=0.150,
        rz=0.155,
        weights={"Head": 1.0},
        mat=mats["face"],
        n_seg=26,
        n_rings=18,
        deform_fn=kabuki_face_deform,
    )

    # Prominent Glowing Golden Eyes + Dark Kabuki Brow Shadows + Pointed Ears
    for sgn in (1.0, -1.0):
        mb.add_sculpted_ellipsoid(
            center=(sgn * 0.048, -0.278, 1.936), rx=0.024, ry=0.022, rz=0.019, weights={"Head": 1.0}, mat=mats["eye"], n_seg=12, n_rings=8
        )
        # Furrowed dark brow ridge above each eye
        brow_pts = catmull_rom(
            [
                (Vector((sgn * 0.014, -0.285, 1.952)), 0.014),
                (Vector((sgn * 0.052, -0.286, 1.968)), 0.016),
                (Vector((sgn * 0.095, -0.255, 1.978)), 0.012),
            ],
            samples_per_seg=3,
        )
        mb.add_sculpted_tube([p[0] for p in brow_pts], [p[1] for p in brow_pts], [p[1] * 0.7 for p in brow_pts], [{"Head": 1.0}] * len(brow_pts), mats["black"], n_seg=8)

        ear_pts = catmull_rom(
            [
                (Vector((sgn * 0.12, -0.12, 1.92)), 0.036),
                (Vector((sgn * 0.22, -0.09, 1.97)), 0.024),
                (Vector((sgn * 0.30, -0.05, 2.04)), 0.004),
            ],
            samples_per_seg=3,
        )
        mb.add_sculpted_tube([p[0] for p in ear_pts], [p[1] for p in ear_pts], [p[1] * 0.45 for p in ear_pts], [{"Head": 1.0}] * len(ear_pts), mats["face"], n_seg=8)

    # Roaring Lower Jaw + Dark Mouth Interior + Curved Corner Tusks & Fang Rows
    mb.add_sculpted_ellipsoid(
        center=(0.0, -0.18, 1.765), rx=0.106, ry=0.112, rz=0.056, weights={"Jaw": 1.0}, mat=mats["face"], n_seg=16, n_rings=8
    )
    mb.add_sculpted_ellipsoid(
        center=(0.0, -0.225, 1.812), rx=0.078, ry=0.058, rz=0.032, weights={"Head": 1.0}, mat=mats["black"], n_seg=12, n_rings=6
    )
    for ti in range(6):
        ang = -0.72 + (ti / 5.0) * 1.44
        tx = math.sin(ang) * 0.078
        ty = -0.248 - math.cos(ang) * 0.034
        fh = 0.038 if ti in (0, 5) else 0.017
        mb.add_sculpted_ellipsoid(center=(tx, ty, 1.832), rx=0.009, ry=0.009, rz=fh, weights={"Head": 1.0}, mat=mats["fang"], n_seg=6, n_rings=4)
        mb.add_sculpted_ellipsoid(center=(tx, ty + 0.005, 1.786), rx=0.009, ry=0.009, rz=fh * 0.95, weights={"Jaw": 1.0}, mat=mats["fang"], n_seg=6, n_rings=4)

    # Massive Thick Ribbed Obsidian-Black Curved Horns
    for sgn in (1.0, -1.0):
        horn_pts = catmull_rom(
            [
                (Vector((sgn * 0.07, -0.21, 2.01)), 0.056),
                (Vector((sgn * 0.20, -0.20, 2.13)), 0.052),
                (Vector((sgn * 0.28, -0.14, 2.28)), 0.042),
                (Vector((sgn * 0.24, -0.06, 2.43)), 0.028),
                (Vector((sgn * 0.14, -0.02, 2.52)), 0.005),
            ],
            samples_per_seg=4,
        )
        mb.add_sculpted_tube([p[0] for p in horn_pts], [p[1] for p in horn_pts], [p[1] * 0.92 for p in horn_pts], [{"Head": 1.0}] * len(horn_pts), mats["horn"], n_seg=12)

    # 3. WILD BILLOWING FIERY CRIMSON RENJISHI KABUKI HAIR MANE (tousled asymmetrical flame curls!)
    mb.add_sculpted_ellipsoid(center=(0.0, -0.05, 2.03), rx=0.17, ry=0.17, rz=0.15, weights={"Head": 1.0}, mat=mats["hair"], n_seg=14, n_rings=8)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        b_h = f"Hair{side}"
        for li in range(7):
            frac = li / 6.0
            asym = 0.09 * math.sin(li * 2.3 + sgn * 1.1)
            z_root = 1.84 + frac * 0.22
            z_mid = 1.94 + frac * 0.34 + asym
            z_tip = 1.96 + frac * 0.42 + 0.12 * math.cos(li * 1.7 + sgn)
            x_mid = sgn * (0.28 + 0.16 * math.sin(frac * math.pi))
            x_tip = sgn * (0.40 + 0.24 * math.sin(frac * math.pi * 0.85) + 0.06 * math.sin(li * 2.1))
            y_mid = 0.08 + 0.09 * (li % 2)
            y_tip = 0.28 + 0.14 * (1.0 - frac)
            lock_pts = catmull_rom(
                [
                    (Vector((sgn * 0.10, -0.04, z_root)), 0.068),
                    (Vector((x_mid, y_mid, z_mid)), 0.088),
                    (Vector((x_tip, y_tip, z_tip)), 0.052),
                    (Vector((x_tip + sgn * 0.06, y_tip + 0.14, z_tip + 0.12 + asym)), 0.005),
                ],
                samples_per_seg=4,
            )
            w_l = [{"Head": 0.8, b_h: 0.2}] * 4 + [{b_h: 1.0}] * (len(lock_pts) - 4)
            mb.add_ribbon_strip([p[0] for p in lock_pts], [p[1] for p in lock_pts], [p[1] * 0.34 for p in lock_pts], w_l, mats["hair"], n_seg=8, twist_fn=lambda uf, li=li: uf * 0.7 * (1 if li % 2 == 0 else -1))

    for bi in range(6):
        bx = (bi - 2.5) * 0.10
        back_pts = catmull_rom(
            [
                (Vector((bx * 0.5, 0.05, 1.96)), 0.072),
                (Vector((bx * 1.1, 0.24, 1.92)), 0.085),
                (Vector((bx * 1.5, 0.42, 1.78 - abs(bx) * 0.35)), 0.048),
                (Vector((bx * 1.7, 0.52, 1.62 - abs(bx) * 0.4)), 0.006),
            ],
            samples_per_seg=4,
        )
        w_b = [{"Head": 0.7, "HairBack": 0.3}] * 3 + [{"HairBack": 1.0}] * (len(back_pts) - 3)
        mb.add_ribbon_strip([p[0] for p in back_pts], [p[1] for p in back_pts], [p[1] * 0.34 for p in back_pts], w_b, mats["hair"], n_seg=8)

    # 4. MUSCULAR ARMS, BRIGHT CRIMSON WRIST BANDS & CLAWED KABUKI HANDS
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        b_ua, b_fa, b_hnd = f"UpperArm{side}", f"Forearm{side}", f"Hand{side}"
        arm_pts = catmull_rom(
            [
                (Vector((sgn * 0.39, -0.02, 1.57)), 0.108),
                (Vector((sgn * 0.54, -0.03, 1.45)), 0.094),
                (Vector((sgn * 0.63, -0.05, 1.34)), 0.078),
                (Vector((sgn * 0.68, -0.16, 1.39)), 0.080),
                (Vector((sgn * 0.72, -0.25, 1.44)), 0.060),
            ],
            samples_per_seg=4,
        )
        w_a = []
        for idx in range(len(arm_pts)):
            f = idx / max(1, len(arm_pts) - 1)
            if f < 0.48:
                w_a.append({b_ua: 1.0 - f * 0.4, b_fa: f * 0.4})
            elif f < 0.88:
                w_a.append({b_fa: 1.0})
            else:
                w_a.append({b_fa: 0.4, b_hnd: 0.6})
        mb.add_sculpted_tube([p[0] for p in arm_pts], [p[1] for p in arm_pts], [p[1] * 0.92 for p in arm_pts], w_a, mats["skin"], n_seg=14)

        mb.add_sculpted_tube(
            centers=[Vector((sgn * 0.69, -0.19, 1.40)), Vector((sgn * 0.72, -0.24, 1.43))],
            radii_x=[0.078, 0.072],
            radii_y=[0.076, 0.070],
            weights_list=[{b_fa: 1.0}, {b_fa: 0.6, b_hnd: 0.4}],
            mat=mats["hakama"],
            n_seg=14,
        )
        w_rib = catmull_rom(
            [
                (Vector((sgn * 0.70, -0.20, 1.38)), 0.020),
                (Vector((sgn * 0.78, -0.10, 1.24)), 0.016),
                (Vector((sgn * 0.84, 0.04, 1.08)), 0.004),
            ],
            samples_per_seg=3,
        )
        mb.add_ribbon_strip([p[0] for p in w_rib], [p[1] for p in w_rib], [0.006] * len(w_rib), [{b_fa: 1.0}] * len(w_rib), mats["hakama"], n_seg=6)

        hp = Vector((sgn * 0.75, -0.29, 1.46))
        mb.add_sculpted_ellipsoid(center=hp, rx=0.056, ry=0.060, rz=0.045, weights={b_hnd: 1.0}, mat=mats["skin"], n_seg=10, n_rings=6)
        for fi in range(4):
            ang_f = (fi - 1.5) * 0.35
            f_pts = catmull_rom(
                [
                    (hp + Vector((sgn * 0.02, -0.04, (fi - 1.5) * 0.022)), 0.014),
                    (hp + Vector((sgn * 0.05, -0.09, 0.03 + ang_f * 0.06)), 0.010),
                    (hp + Vector((sgn * 0.02, -0.13, -0.01 + ang_f * 0.04)), 0.003),
                ],
                samples_per_seg=3,
            )
            mb.add_sculpted_tube([p[0] for p in f_pts], [p[1] for p in f_pts], [p[1] for p in f_pts], [{b_hnd: 1.0}] * len(f_pts), mats["skin"], n_seg=6)

    # 5. LAYERED IVORY-AND-CRIMSON BLOOD-SPLATTERED OBI SASH + BLACK RIBBONS + CRIMSON HAKAMA
    for oi, (oz, rx_o, ry_o, tilt) in enumerate([(0.91, 0.31, 0.23, 0.05), (0.98, 0.30, 0.22, -0.04), (1.06, 0.29, 0.21, 0.04)]):
        mb.add_sculpted_tube(
            centers=[(0.0, 0.01, oz - 0.04), (0.0, 0.01 + tilt * 0.2, oz + 0.04)],
            radii_x=[rx_o, rx_o * 0.98],
            radii_y=[ry_o, ry_o * 0.98],
            weights_list=[{"Pelvis": 0.8, "Spine1": 0.2}, {"Pelvis": 0.6, "Spine1": 0.4}],
            mat=mats["obi"] if oi != 1 else mats["black"],
            n_seg=22,
        )

    for side, sgn in (("L", 1.0), ("R", -1.0)):
        b_rib = f"Ribbon{side}"
        r_pts = catmull_rom(
            [
                (Vector((sgn * 0.28, -0.04, 0.94)), 0.052),
                (Vector((sgn * 0.44, 0.06, 0.78)), 0.060),
                (Vector((sgn * 0.56, 0.16, 0.58)), 0.012),
            ],
            samples_per_seg=4,
        )
        mb.add_ribbon_strip([p[0] for p in r_pts], [p[1] for p in r_pts], [0.010] * len(r_pts), [{"Pelvis": 0.4, b_rib: 0.6}] * len(r_pts), mats["black"], n_seg=8)

    def hakama_prof(u_f, th):
        pleats = 0.10 * abs(math.sin(th * 6.0)) * (1.0 - 0.35 * u_f)
        return 1.0 + pleats, 0.0, 0.0

    mb.add_sculpted_tube(
        centers=[(0.0, 0.01, 0.64), (0.0, 0.01, 0.78), (0.0, 0.01, 0.90)],
        radii_x=[0.46, 0.40, 0.33],
        radii_y=[0.32, 0.28, 0.24],
        weights_list=[{"Pelvis": 0.5, "ThighL": 0.25, "ThighR": 0.25}, {"Pelvis": 0.8, "ThighL": 0.1, "ThighR": 0.1}, {"Pelvis": 1.0}],
        mat=mats["hakama"],
        n_seg=22,
        profile_fn=hakama_prof,
    )

    for side, sgn in (("L", 1.0), ("R", -1.0)):
        b_th, b_sh, b_ft = f"Thigh{side}", f"Shin{side}", f"Foot{side}"
        leg_pts = catmull_rom(
            [
                (Vector((sgn * 0.22, 0.00, 0.86)), 0.21),
                (Vector((sgn * 0.34, -0.07, 0.66)), 0.24),
                (Vector((sgn * 0.44, -0.12, 0.48)), 0.17),
                (Vector((sgn * 0.41, -0.05, 0.33)), 0.105),
            ],
            samples_per_seg=4,
        )
        mb.add_sculpted_tube(
            [p[0] for p in leg_pts],
            [p[1] for p in leg_pts],
            [p[1] * 0.92 for p in leg_pts],
            [{b_th: 1.0} if i < 9 else {b_th: 0.4, b_sh: 0.6} for i in range(len(leg_pts))],
            mats["hakama"],
            n_seg=14,
            profile_fn=hakama_prof,
        )
        # Muscular dark-slate calf & seamless ankle into planted dancer foot!
        shin_pts = catmull_rom(
            [
                (Vector((sgn * 0.41, -0.05, 0.36)), 0.088),
                (Vector((sgn * 0.40, -0.02, 0.24)), 0.082),
                (Vector((sgn * 0.39, 0.00, 0.12)), 0.064),
                (Vector((sgn * 0.40, -0.04, 0.06)), 0.068),
            ],
            samples_per_seg=4,
        )
        mb.add_sculpted_tube(
            [p[0] for p in shin_pts],
            [p[1] for p in shin_pts],
            [p[1] * 0.95 for p in shin_pts],
            [{b_sh: 1.0} if i < 9 else {b_sh: 0.4, b_ft: 0.6} for i in range(len(shin_pts))],
            mats["skin"],
            n_seg=12,
        )
        # Crimson shin tie band
        mb.add_sculpted_tube(
            centers=[Vector((sgn * 0.41, -0.04, 0.30)), Vector((sgn * 0.41, -0.04, 0.35))],
            radii_x=[0.095, 0.098],
            radii_y=[0.092, 0.095],
            weights_list=[{b_sh: 1.0}, {b_sh: 1.0}],
            mat=mats["obi"],
            n_seg=14,
        )

        mb.add_sculpted_ellipsoid(center=(sgn * 0.40, -0.09, 0.048), rx=0.078, ry=0.130, rz=0.046, weights={b_ft: 1.0}, mat=mats["skin"], n_seg=12, n_rings=6)
        for ti in range(4):
            tx = sgn * (0.35 + ti * 0.032)
            t_pts = catmull_rom(
                [
                    (Vector((tx, -0.19, 0.038)), 0.016),
                    (Vector((tx, -0.26, 0.020)), 0.011),
                    (Vector((tx, -0.31, 0.004)), 0.003),
                ],
                samples_per_seg=3,
            )
            mb.add_sculpted_tube([p[0] for p in t_pts], [p[1] for p in t_pts], [p[1] for p in t_pts], [{b_ft: 1.0}] * len(t_pts), mats["skin"], n_seg=6)

    # 6. ICONIC ORBITING MITSUDOMOE MEDALLIONS (symmetrically framing his body without blocking his face/chest!)
    ring_r = 1.12
    ring_z = 1.44
    for ang_deg in (20.0, 160.0, 270.0):
        ang = math.radians(ang_deg)
        mx = math.cos(ang) * ring_r
        my = math.sin(ang) * ring_r
        mz = ring_z + (0.28 if ang_deg == 270.0 else 0.0)
        if ang_deg == 270.0:
            # Place the third medallion high behind/above crown in front view so it frames his horns majestically!
            mz = 2.38
            my = 0.55
            mx = 0.0
        n_dir = Vector((mx * 0.45, -0.82, 0.25)).normalized()
        mb.add_mitsudomoe_medallion(
            center=(mx, my, mz),
            normal_dir=n_dir,
            radius=0.22,
            weights={"MonRing": 1.0},
            mat_mon=mats["mon"],
            mat_gold=mats["gold"],
        )

    mesh_obj = mb.build_object(arm)

    def ondeko_idle(pb, t):
        s = math.sin(t * math.pi * 2.0)
        s2 = math.sin(t * math.pi * 4.0)
        c = math.cos(t * math.pi * 2.0)
        set_world_loc(pb["Pelvis"], 0.05 * s, 0.0, -0.05 * (1.0 - c))
        set_world_rot(pb["Pelvis"], 4.0, 6.0 * s, 10.0 * s)
        set_world_rot(pb["Spine1"], 4.0, 0.0, -8.0 * s)
        set_world_rot(pb["Spine2"], 5.0 * c, 0.0, -6.0 * s)
        set_world_rot(pb["Head"], -4.0 + 4.0 * s2, 10.0 * s, -6.0 * c)
        set_world_rot(pb["Jaw"], 10.0 + 6.0 * abs(s2), 0.0, 0.0)
        set_world_rot(pb["HairL"], 8.0 * s, 10.0 * c, 10.0 * s)
        set_world_rot(pb["HairR"], 8.0 * c, -10.0 * s, -10.0 * c)
        set_world_rot(pb["HairBack"], 10.0 * s2, 0.0, 8.0 * s)
        set_world_rot(pb["UpperArmL"], -10.0 + 8.0 * s, 12.0 * c, 12.0 * s)
        set_world_rot(pb["ForearmL"], -14.0 + 10.0 * c, 0.0, 0.0)
        set_world_rot(pb["UpperArmR"], -10.0 - 8.0 * s, -12.0 * c, -12.0 * s)
        set_world_rot(pb["ForearmR"], -14.0 - 10.0 * c, 0.0, 0.0)
        set_world_rot(pb["ThighL"], -8.0 * (1.0 - c), 0.0, 0.0)
        set_world_rot(pb["ShinL"], 14.0 * (1.0 - c), 0.0, 0.0)
        set_world_rot(pb["ThighR"], -8.0 * (1.0 - c), 0.0, 0.0)
        set_world_rot(pb["ShinR"], 14.0 * (1.0 - c), 0.0, 0.0)
        set_world_rot(pb["MonRing"], 8.0 * s, 8.0 * c, 360.0 * t)
        set_world_rot(pb["RibbonL"], 10.0 * s, 0.0, 8.0 * c)
        set_world_rot(pb["RibbonR"], -10.0 * s, 0.0, -8.0 * c)

    def ondeko_walk(pb, t):
        s = math.sin(t * math.pi * 2.0)
        c = math.cos(t * math.pi * 2.0)
        set_world_loc(pb["Pelvis"], 0.06 * s, 0.0, -0.06 + 0.06 * abs(c))
        set_world_rot(pb["Pelvis"], -6.0, 6.0 * s, -10.0 * s)
        set_world_rot(pb["Spine1"], -6.0, 0.0, 12.0 * s)
        set_world_rot(pb["Head"], 10.0, 0.0, -8.0 * s)
        set_world_rot(pb["ThighL"], -34.0 * s, 0.0, 0.0)
        set_world_rot(pb["ShinL"], max(0.0, 44.0 * c) + 8.0, 0.0, 0.0)
        set_world_rot(pb["ThighR"], 34.0 * s, 0.0, 0.0)
        set_world_rot(pb["ShinR"], max(0.0, -44.0 * c) + 8.0, 0.0, 0.0)
        set_world_rot(pb["UpperArmL"], 24.0 * s, 14.0, 12.0 * c)
        set_world_rot(pb["UpperArmR"], -24.0 * s, -14.0, -12.0 * c)
        set_world_rot(pb["HairL"], 12.0 * s, 8.0, 14.0 * c)
        set_world_rot(pb["HairR"], -12.0 * s, -8.0, -14.0 * c)
        set_world_rot(pb["MonRing"], 6.0 * s, 6.0 * c, 360.0 * t)

    def ondeko_run(pb, t):
        s = math.sin(t * math.pi * 2.0)
        c = math.cos(t * math.pi * 2.0)
        set_world_loc(pb["Pelvis"], 0.08 * s, 0.0, -0.10 + 0.09 * abs(c))
        set_world_rot(pb["Pelvis"], -16.0, 8.0 * s, -14.0 * s)
        set_world_rot(pb["Spine1"], -12.0, 0.0, 16.0 * s)
        set_world_rot(pb["Head"], 24.0, 0.0, -12.0 * s)
        set_world_rot(pb["Jaw"], 18.0, 0.0, 0.0)
        set_world_rot(pb["ThighL"], -48.0 * s, 0.0, 0.0)
        set_world_rot(pb["ShinL"], max(0.0, 56.0 * c) + 14.0, 0.0, 0.0)
        set_world_rot(pb["ThighR"], 48.0 * s, 0.0, 0.0)
        set_world_rot(pb["ShinR"], max(0.0, -56.0 * c) + 14.0, 0.0, 0.0)
        set_world_rot(pb["UpperArmL"], 38.0 * s, 18.0, 16.0)
        set_world_rot(pb["UpperArmR"], -38.0 * s, -18.0, -16.0)
        set_world_rot(pb["HairBack"], 24.0 + 10.0 * s, 0.0, 0.0)
        set_world_rot(pb["MonRing"], 12.0 * s, 10.0 * c, 360.0 * t * 2.0)

    def ondeko_attack(pb, t):
        if t < 0.28:
            k = smoothstep(t / 0.28)
            set_world_loc(pb["Pelvis"], 0.0, 0.14 * k, -0.08 * k)
            set_world_rot(pb["Spine1"], 14.0 * k, 0.0, -18.0 * k)
            set_world_rot(pb["Head"], -12.0 * k, 0.0, 14.0 * k)
            set_world_rot(pb["Jaw"], 28.0 * k, 0.0, 0.0)
            set_world_rot(pb["UpperArmL"], 38.0 * k, 32.0 * k, 20.0 * k)
            set_world_rot(pb["UpperArmR"], 38.0 * k, -32.0 * k, -20.0 * k)
            set_world_rot(pb["MonRing"], 0.0, 0.0, 140.0 * k)
        elif t < 0.62:
            k = ease_out_cubic((t - 0.28) / 0.34)
            set_world_loc(pb["Pelvis"], 0.0, 0.14 - 0.44 * k, -0.08 + 0.06 * math.sin(k * math.pi))
            set_world_rot(pb["Spine1"], 14.0 - 42.0 * k, 0.0, -18.0 + 36.0 * k)
            set_world_rot(pb["Head"], -12.0 + 34.0 * k, 0.0, 0.0)
            set_world_rot(pb["Jaw"], 28.0 + 12.0 * math.sin(k * math.pi), 0.0, 0.0)
            set_world_rot(pb["UpperArmL"], 38.0 - 118.0 * k, 32.0, 20.0 - 54.0 * k)
            set_world_rot(pb["ForearmL"], -32.0 * k, 0.0, 0.0)
            set_world_rot(pb["UpperArmR"], 38.0 - 118.0 * k, -32.0, -20.0 + 54.0 * k)
            set_world_rot(pb["ForearmR"], -32.0 * k, 0.0, 0.0)
            set_world_rot(pb["MonRing"], -14.0 * k, 0.0, 140.0 + 220.0 * k)
            set_world_scale(pb["MonRing"], 1.0 + 0.25 * math.sin(k * math.pi), 1.0 + 0.25 * math.sin(k * math.pi), 1.0)
        else:
            k = smoothstep((t - 0.62) / 0.38)
            ik = 1.0 - k
            set_world_loc(pb["Pelvis"], 0.0, -0.30 * ik, -0.02 * ik)
            set_world_rot(pb["Spine1"], -28.0 * ik, 0.0, 18.0 * ik)
            set_world_rot(pb["Head"], 22.0 * ik, 0.0, 0.0)
            set_world_rot(pb["Jaw"], 28.0 * ik, 0.0, 0.0)
            set_world_rot(pb["UpperArmL"], -80.0 * ik, 32.0 * ik, -34.0 * ik)
            set_world_rot(pb["UpperArmR"], -80.0 * ik, -32.0 * ik, 34.0 * ik)
            set_world_rot(pb["MonRing"], 0.0, 0.0, 360.0)

    def ondeko_dance_spin(pb, t):
        spin_deg = 360.0 * t
        flare = math.sin(t * math.pi)
        set_world_loc(pb["Pelvis"], 0.0, 0.0, 0.14 * flare)
        set_world_rot(pb["Root"], 0.0, 0.0, spin_deg)
        set_world_rot(pb["Spine1"], -10.0 * flare, 0.0, 0.0)
        set_world_rot(pb["Spine2"], -8.0 * flare, 0.0, 0.0)
        set_world_rot(pb["Jaw"], 24.0 * flare, 0.0, 0.0)
        set_world_rot(pb["UpperArmL"], -28.0 * flare, 46.0 * flare, 18.0 * flare)
        set_world_rot(pb["ForearmL"], 18.0 * flare, 0.0, 0.0)
        set_world_rot(pb["UpperArmR"], -28.0 * flare, -46.0 * flare, -18.0 * flare)
        set_world_rot(pb["ForearmR"], 18.0 * flare, 0.0, 0.0)
        set_world_rot(pb["HairL"], 0.0, 28.0 * flare, -24.0 * flare)
        set_world_rot(pb["HairR"], 0.0, -28.0 * flare, -24.0 * flare)
        set_world_rot(pb["HairBack"], 26.0 * flare, 0.0, -18.0 * flare)
        set_world_rot(pb["RibbonL"], 24.0 * flare, 0.0, -26.0 * flare)
        set_world_rot(pb["RibbonR"], 24.0 * flare, 0.0, -26.0 * flare)
        set_world_rot(pb["MonRing"], 12.0 * math.sin(t * math.pi * 2.0), 0.0, 720.0 * t)
        sc = 1.0 + 0.36 * flare
        set_world_scale(pb["MonRing"], sc, sc, 1.0)

    def ondeko_death(pb, t):
        e = smoothstep(min(1.0, t * 1.15))
        set_world_loc(pb["Pelvis"], 0.0, 0.10 * e, -0.68 * (e ** 1.15))
        set_world_rot(pb["Pelvis"], -76.0 * e, 24.0 * e, 16.0 * e)
        set_world_rot(pb["Spine1"], 18.0 * e, 0.0, -18.0 * e)
        set_world_rot(pb["Head"], 28.0 * e, 18.0 * e, -22.0 * e)
        set_world_rot(pb["Jaw"], 34.0 * e, 0.0, 0.0)
        set_world_rot(pb["ThighL"], 42.0 * e, 0.0, 20.0 * e)
        set_world_rot(pb["ShinL"], 68.0 * e, 0.0, 0.0)
        set_world_rot(pb["ThighR"], 36.0 * e, 0.0, -24.0 * e)
        set_world_rot(pb["ShinR"], 62.0 * e, 0.0, 0.0)
        set_world_rot(pb["UpperArmL"], -45.0 * e, 40.0 * e, 25.0 * e)
        set_world_rot(pb["UpperArmR"], -35.0 * e, -48.0 * e, -20.0 * e)
        set_world_loc(pb["MonRing"], 0.0, 0.0, -1.15 * e)
        sc = max(0.05, 1.0 - 0.85 * e)
        set_world_scale(pb["MonRing"], sc, sc, sc)

    bake_action_to_nla(arm, "Idle", 56, ondeko_idle, loop=True)
    bake_action_to_nla(arm, "Walk", 32, ondeko_walk, loop=True)
    bake_action_to_nla(arm, "Run", 22, ondeko_run, loop=True)
    bake_action_to_nla(arm, "Attack", 32, ondeko_attack, loop=True)
    bake_action_to_nla(arm, "DanceSpin", 36, ondeko_dance_spin, loop=True)
    bake_action_to_nla(arm, "Death", 38, ondeko_death, loop=False)

    return arm, mesh_obj


# ==============================================================================
# 6. GLB VERIFICATION & STUDIO EEVEE PREVIEW RENDERING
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
    imgs = [im.get("mimeType", "?") for im in gltf.get("images", [])]
    kb = glb_path.stat().st_size / 1024.0
    print(f"[GLB VERIFIED] {glb_path.name}: {kb:.1f} KB | tris={tris} | bones={bones} | clips={clips} | images={len(imgs)} ({set(imgs)})")
    return {"kb": kb, "tris": tris, "bones": bones, "clips": clips}


def render_preview(
    glb_path: Path,
    out_png: Path,
    cam_loc,
    target_loc,
    bg_col,
    rim_col,
    yaw_deg=20.0,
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
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 1050

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = bg_col
        bg.inputs[1].default_value = 0.95

    bpy.ops.mesh.primitive_plane_add(size=18, location=(0.0, 0.0, 0.0))
    ground = bpy.context.active_object
    gmat = bpy.data.materials.new("GroundMat")
    gmat.use_nodes = True
    gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.42, 0.38, 0.32, 1.0)
    gmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.88
    ground.data.materials.append(gmat)

    for name, loc, rot_deg, energy, col in [
        ("KeySun", (4.0, -6.0, 7.0), (50.0, 0.0, 28.0), 3.4, (1.0, 0.95, 0.86)),
        ("FillSun", (-5.0, -5.0, 4.0), (62.0, 0.0, -40.0), 1.4, (0.78, 0.86, 1.0)),
        ("RimSun", (0.0, 6.0, 5.0), (-45.0, 0.0, 0.0), 2.5, rim_col),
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
        print(f"[PREVIEW POSE] {glb_path.name} clip={clip_name} frame={frame} (scene={target_frame}) via {activated}")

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
    only_akuryo = "--only-akuryo" in sys.argv
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    ak_mats = generate_akuryo_materials()
    ak_arm, ak_mesh = build_akuryo(ak_mats)
    ak_glb = export_demon_glb("demon_akuryo.glb", ak_arm, ak_mesh)
    ak_stats = inspect_glb_metrics(ak_glb)

    render_preview(
        ak_glb,
        SCRATCH_DIR / "demon_akuryo_v2_glide.png",
        cam_loc=(0.35, -4.55, 1.50),
        target_loc=(0.05, -0.10, 1.15),
        bg_col=(0.68, 0.62, 0.52, 1.0),
        rim_col=(0.95, 0.35, 0.35),
        yaw_deg=48.0,
        clip_name="Run",
        frame=10,
    )
    render_preview(
        ak_glb,
        SCRATCH_DIR / "demon_akuryo_v2_lunge.png",
        cam_loc=(0.35, -4.70, 1.48),
        target_loc=(0.05, -0.25, 1.12),
        bg_col=(0.68, 0.62, 0.52, 1.0),
        rim_col=(0.95, 0.35, 0.35),
        yaw_deg=48.0,
        clip_name="Attack",
        frame=12,
    )

    if only_akuryo:
        print("SUMMARY:", json.dumps({"akuryo": ak_stats}))
        return

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    on_mats = generate_ondeko_materials()
    on_arm, on_mesh = build_ondeko(on_mats)
    on_glb = export_demon_glb("demon_ondeko.glb", on_arm, on_mesh)
    on_stats = inspect_glb_metrics(on_glb)

    render_preview(
        ak_glb,
        PREVIEW_AKURYO,
        cam_loc=(0.45, -3.95, 1.45),
        target_loc=(0.35, 0.0, 1.05),
        bg_col=(0.68, 0.62, 0.52, 1.0),
        rim_col=(0.95, 0.35, 0.35),
        yaw_deg=14.0,
    )
    render_preview(
        on_glb,
        PREVIEW_ONDEKO,
        cam_loc=(0.65, -4.45, 1.50),
        target_loc=(0.0, 0.0, 1.20),
        bg_col=(0.68, 0.62, 0.54, 1.0),
        rim_col=(1.0, 0.45, 0.25),
        yaw_deg=16.0,
    )

    print("SUMMARY:", json.dumps({"akuryo": ak_stats, "ondeko": on_stats}))


if __name__ == "__main__":
    main()
