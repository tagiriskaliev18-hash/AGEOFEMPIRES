"""Blender 5.3 headless Kunitsu-Gami-inspired Japanese folklore asset pack exporter.

100% original procedural geometry and procedural textures (plus existing 0 A.D.
base buildings/rigs/boulders where upgrading existing assets), reusing helpers
from blender_export_all.py and blender_export_japan.py.

Exports to game/public/assets/models/ and game/public/assets/icons/:
  1. prop_torii_gate.glb       (Kunitsu-Gami Sacred Purification Torii Gate)
  2. bldg_jp_shrine.glb + icon (Kagura Forecourt Stage, Eave Chochin, Shimenawa, Ofuda Poles)
  3. res_gold_mine.glb         (Sacred Spirit Crystal Cluster - 11 faceted spires)
  4. unit_shinobi.glb + icon   (Kitsune Fox Ritual Mask + Ofuda sash, 6 clips)
  5. unit_sohei.glb + icon     (Kagura Mask + Golden Tengan + Gohei/Kagura-suzu, 5 clips)
  6. unit_daimyo.glb + icon    (Oni/Tengu Demon War Mask + Kagura spirit ribbon, 6 clips)
  7. prop_jizo_shrine.glb      (Wayside Jizo / Hokora Guardian Shrine, ~2.0m tall)
  8. prop_chochin_stand.glb    (Festival Chochin Arch & Kagura Mask Rack, ~3.1m tall)
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import random
import sys

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
import numpy as np

import blender_export_all as base
import blender_export_japan as jp

# Enforce Indigo Aizome (#2458a8) studio tint & explicit "UVMap" projection
INDIGO_AIZOME_LINEAR = jp.INDIGO_AIZOME_LINEAR
base.ROYAL_BLUE_LINEAR = INDIGO_AIZOME_LINEAR
base._box_uv_project = jp._jp_box_uv_project

MODELS_DIR = base.MODELS_DIR
ICONS_DIR = base.ICONS_DIR
OPT_TEX_DIR = base.OPT_TEX_DIR
KUNITSU_TEX_DIR = OPT_TEX_DIR / "kunitsu_jp"
UNIT_TO_METERS = base.UNIT_TO_METERS
ANIM_FPS = base.ANIM_FPS


# ---------------------------------------------------------------------------
# Procedural Texture Suite (100% original numpy-generated PNGs)
# ---------------------------------------------------------------------------

def ensure_kunitsu_textures() -> dict[str, Path]:
    """Generate crisp procedural Kunitsu-Gami folklore textures in KUNITSU_TEX_DIR."""
    KUNITSU_TEX_DIR.mkdir(parents=True, exist_ok=True)
    paths: dict[str, Path] = {}

    def save_rgb(key: str, arr_f: np.ndarray):
        p = KUNITSU_TEX_DIR / f"{key}.png"
        rgba = np.ones((arr_f.shape[0], arr_f.shape[1], 4), dtype=np.float32)
        rgba[..., :3] = np.clip(arr_f, 0.0, 1.0)
        base._save_np_image(rgba, p, colorspace="sRGB")
        paths[key] = p

    h, w = 256, 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / float(w - 1)
    v = yy / float(h - 1)  # 0=top in image, 1=bottom (flipped in UV, symmetric designs work both ways)

    # 1. Chochin Paper Lantern: vermilion top/bottom bands + warm cream center + fine dark bamboo ribs
    cho = np.zeros((h, w, 3), dtype=np.float32)
    cream = np.array([0.98, 0.90, 0.72], dtype=np.float32)
    verm = np.array([0.82, 0.14, 0.08], dtype=np.float32)
    # Band along v: top/bottom vermilion, middle warm cream with soft paper fiber
    edge_band = np.clip((np.abs(v - 0.5) - 0.14) / 0.12, 0.0, 1.0)
    fiber = 0.94 + 0.06 * np.sin(u * 40.0) * np.cos(v * 35.0)
    cho = (cream * (1.0 - edge_band[..., None]) + verm * edge_band[..., None]) * fiber[..., None]
    # Horizontal bamboo ribs
    ribs = np.abs(np.sin(v * math.pi * 14.0))
    rib_mask = np.where(ribs < 0.14, 0.55, 1.0)
    cho *= rib_mask[..., None]
    # Subtle golden circular crest in center band
    dist_c = np.hypot((u - 0.5) * 2.0, (v - 0.5) * 2.0)
    crest = (dist_c < 0.16) & (dist_c > 0.10)
    cho[crest] = np.array([0.95, 0.74, 0.22], dtype=np.float32)
    save_rgb("chochin_lantern", cho)

    # 2. Spirit Crystal Amber-Gold: glowing golden-amber gradient with sharp crystalline facet striations
    amb = np.zeros((h, w, 3), dtype=np.float32)
    shimmer = 0.85 + 0.15 * np.sin(u * 18.0 + v * 9.0)
    amb[..., 0] = np.clip((0.96 - 0.10 * v) * shimmer, 0.0, 1.0)
    amb[..., 1] = np.clip((0.68 - 0.22 * v + 0.10 * np.cos(u * 24.0)) * shimmer, 0.0, 1.0)
    amb[..., 2] = np.clip((0.14 + 0.16 * (1.0 - v)) * shimmer, 0.0, 1.0)
    save_rgb("spirit_crystal_amber", amb)

    # 3. Spirit Crystal Sakura-Gold: warm sakura-rose & pale-gold iridescent crystal
    sak = np.zeros((h, w, 3), dtype=np.float32)
    sak[..., 0] = np.clip((0.98 - 0.06 * v) * shimmer, 0.0, 1.0)
    sak[..., 1] = np.clip((0.52 + 0.18 * (1.0 - v) + 0.08 * np.sin(u * 20.0)) * shimmer, 0.0, 1.0)
    sak[..., 2] = np.clip((0.36 + 0.18 * (1.0 - v)) * shimmer, 0.0, 1.0)
    save_rgb("spirit_crystal_sakura", sak)

    # 4. Kagura Stage Brocade Carpet: deep sacred vermilion with gold diamond lattice & borders
    car = np.zeros((h, w, 3), dtype=np.float32)
    car[:] = np.array([0.62, 0.08, 0.06], dtype=np.float32)
    lattice = np.abs(np.sin((u + v) * math.pi * 8.0)) < 0.08
    lattice2 = np.abs(np.sin((u - v) * math.pi * 8.0)) < 0.08
    border = (u < 0.08) | (u > 0.92) | (v < 0.08) | (v > 0.92)
    inner_border = ((u > 0.10) & (u < 0.13)) | ((u > 0.87) & (u < 0.90)) | ((v > 0.10) & (v < 0.13)) | ((v > 0.87) & (v < 0.90))
    gold_c = np.array([0.90, 0.68, 0.18], dtype=np.float32)
    car[lattice | lattice2] = np.array([0.74, 0.18, 0.09], dtype=np.float32)
    car[border | inner_border] = gold_c
    save_rgb("kagura_carpet", car)

    # 5. Ofuda Talisman Banner: crimson silk with gold border and calligraphic gold glyph bars
    ofu = np.zeros((h, w, 3), dtype=np.float32)
    ofu[:] = np.array([0.72, 0.09, 0.08], dtype=np.float32)
    bmask = (u < 0.10) | (u > 0.90) | (v < 0.06) | (v > 0.94)
    ofu[bmask] = gold_c
    # Stylized sacred vertical talisman sigils down center
    for cy in np.linspace(0.20, 0.80, 5):
        bar = (np.abs(v - cy) < 0.028) & (u > 0.28) & (u < 0.72)
        ofu[bar] = gold_c
    spine = (np.abs(u - 0.50) < 0.032) & (v > 0.16) & (v < 0.84)
    ofu[spine] = gold_c
    save_rgb("ofuda_talisman", ofu)

    # 6. Kitsune Mask: porcelain white lacquer with crimson swirls/accents
    kit = np.ones((h, w, 3), dtype=np.float32) * 0.95
    swirl_l = np.hypot(u - 0.28, v - 0.58)
    swirl_r = np.hypot(u - 0.72, v - 0.58)
    crimson = np.array([0.82, 0.11, 0.08], dtype=np.float32)
    kit[(swirl_l < 0.10) & (swirl_l > 0.055)] = crimson
    kit[(swirl_r < 0.10) & (swirl_r > 0.055)] = crimson
    forehead_mark = (np.abs(u - 0.5) < 0.06) & (v > 0.18) & (v < 0.34)
    kit[forehead_mark] = crimson
    save_rgb("kitsune_mask", kit)

    # 7. Oni / Tengu War Mask: fierce vermilion lacquer with gold highlight veining
    oni = np.zeros((h, w, 3), dtype=np.float32)
    grad = 0.86 + 0.14 * np.sin(u * 12.0) * np.cos(v * 12.0)
    oni[..., 0] = 0.76 * grad
    oni[..., 1] = 0.10 * grad
    oni[..., 2] = 0.06 * grad
    save_rgb("oni_tengu_mask", oni)

    # 8. Kagura Ivory Mask: warm porcelain-ivory lacquer
    kag = np.zeros((h, w, 3), dtype=np.float32)
    kag[..., 0] = 0.96 * (0.95 + 0.05 * np.cos(v * 10.0))
    kag[..., 1] = 0.92 * (0.95 + 0.05 * np.cos(v * 10.0))
    kag[..., 2] = 0.84 * (0.95 + 0.05 * np.cos(v * 10.0))
    save_rgb("kagura_mask", kag)

    # 9. Kagura Spirit Ribbon: crimson silk with rich golden edge trim along u
    rib = np.zeros((h, w, 3), dtype=np.float32)
    rib[:] = np.array([0.78, 0.10, 0.09], dtype=np.float32)
    trim = (u < 0.14) | (u > 0.86)
    rib[trim] = gold_c
    save_rgb("kagura_ribbon", rib)

    # 10. Ivory Horn: warm bone-ivory gradient
    hrn = np.zeros((h, w, 3), dtype=np.float32)
    hrn[..., 0] = 0.94 - 0.06 * v
    hrn[..., 1] = 0.87 - 0.12 * v
    hrn[..., 2] = 0.68 - 0.24 * v
    save_rgb("ivory_horn", hrn)

    return paths


def _make_kunitsu_mats(ktx: dict[str, Path]) -> dict[str, bpy.types.Material]:
    """Create shared Kunitsu-Gami PBR + emissive materials (all alphaMode OPAQUE)."""
    mats = jp._make_jp_mats()
    mats["chochin_glow"] = base.build_pbr_material(
        "KG_ChochinGlow",
        ktx["chochin_lantern"],
        player_color=False,
        roughness_default=0.55,
        emissive_color=(1.0, 0.42, 0.14, 1.0),
        emissive_strength=0.85,
    )
    # Link BaseTex into Emission Color so vermilion top/bottom bands stay vivid red while cream core glows warm amber
    nt_ch = mats["chochin_glow"].node_tree
    bsdf_ch = nt_ch.nodes.get("Principled BSDF")
    tex_ch = nt_ch.nodes.get("BaseTex")
    if bsdf_ch and tex_ch:
        nt_ch.links.new(tex_ch.outputs["Color"], bsdf_ch.inputs["Emission Color"])
        bsdf_ch.inputs["Emission Strength"].default_value = 1.35

    mats["amber_crystal"] = base.build_pbr_material(
        "KG_AmberSpiritCrystal",
        ktx["spirit_crystal_amber"],
        player_color=False,
        roughness_default=0.14,
        metallic_default=0.55,
        emissive_color=(0.95, 0.58, 0.10, 1.0),
        emissive_strength=0.85,
    )
    mats["sakura_crystal"] = base.build_pbr_material(
        "KG_SakuraSpiritCrystal",
        ktx["spirit_crystal_sakura"],
        player_color=False,
        roughness_default=0.14,
        metallic_default=0.52,
        emissive_color=(0.95, 0.38, 0.28, 1.0),
        emissive_strength=0.80,
    )
    mats["carpet"] = base.build_pbr_material(
        "KG_KaguraCarpet",
        ktx["kagura_carpet"],
        player_color=False,
        roughness_default=0.62,
        metallic_default=0.12,
    )
    mats["ofuda"] = base.build_pbr_material(
        "KG_OfudaBanner",
        ktx["ofuda_talisman"],
        player_color=False,
        roughness_default=0.72,
    )
    mats["kitsune"] = base.build_pbr_material(
        "KG_KitsuneMask",
        ktx["kitsune_mask"],
        player_color=False,
        roughness_default=0.28,
        metallic_default=0.05,
    )
    mats["oni"] = base.build_pbr_material(
        "KG_OniTenguMask",
        ktx["oni_tengu_mask"],
        player_color=False,
        roughness_default=0.28,
        metallic_default=0.08,
    )
    mats["kagura_mask"] = base.build_pbr_material(
        "KG_KaguraMask",
        ktx["kagura_mask"],
        player_color=False,
        roughness_default=0.30,
        metallic_default=0.06,
    )
    mats["ribbon"] = base.build_pbr_material(
        "KG_KaguraRibbon",
        ktx["kagura_ribbon"],
        player_color=False,
        roughness_default=0.45,
        metallic_default=0.18,
    )
    mats["ivory"] = base.build_pbr_material(
        "KG_IvoryHorn",
        ktx["ivory_horn"],
        player_color=False,
        roughness_default=0.36,
        metallic_default=0.10,
    )
    mats["dark_ink"] = base.build_pbr_material(
        "KG_DarkInkRecess",
        jp.jp_tex("dark_cedar_base.png"),
        player_color=False,
        roughness_default=0.90,
    )
    mats["candle_glow"] = base.build_pbr_material(
        "KG_ShrineCandleGlow",
        ktx["spirit_crystal_amber"],
        player_color=False,
        roughness_default=0.25,
        emissive_color=(1.0, 0.72, 0.24, 1.0),
        emissive_strength=3.6,
    )
    return mats


# ---------------------------------------------------------------------------
# Reusable Sacred Folklore Geometry Builders
# ---------------------------------------------------------------------------

def _ensure_uvmap(bm: bmesh.types.BMesh):
    return bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")


def _add_uv_sphere(bm: bmesh.types.BMesh, center: tuple[float, float, float], radius: tuple[float, float, float], u_segs=14, v_segs=10):
    res = bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=1.0)
    verts = res["verts"]
    bmesh.ops.scale(bm, vec=radius, verts=verts)
    bmesh.ops.translate(bm, vec=center, verts=verts)
    return verts


def _add_shimenawa_and_shide(
    bm_rope: bmesh.types.BMesh,
    bm_shide: bmesh.types.BMesh,
    center: tuple[float, float, float],
    span: float = 2.8,
    sag_depth: float = 0.28,
    max_radius: float = 0.14,
    num_shide: int = 5,
    shide_scale: float = 1.0,
    facing_y: float = -0.05,
):
    """Add twisted braided Shimenawa rope + N crisp white zig-zag Shide paper strips."""
    cx, cy, cz = center
    half_span = span * 0.5
    rsegs = 20
    for i in range(rsegs):
        t = (i + 0.5) / rsegs * 2.0 - 1.0
        rx = cx + t * half_span
        sag = -sag_depth * (1.0 - t * t)
        thick = max_radius * (1.0 - 0.42 * abs(t))
        slope = 2.0 * sag_depth * t / half_span
        ang_y = math.atan(slope)
        # Dual twisted braided strands for rich sculpted rope silhouette
        for strand in (-1.0, 1.0):
            twist_ang = t * math.pi * 5.0 + (0.0 if strand > 0 else math.pi)
            dy = math.cos(twist_ang) * thick * 0.36
            dz = math.sin(twist_ang) * thick * 0.36
            base._add_cyl(
                bm_rope,
                (rx, cy + dy, cz + sag + dz),
                thick * 0.78,
                thick * 0.78,
                (span / rsegs) * 1.18,
                segs=8,
                rot_euler=(0.0, math.pi * 0.5 - ang_y, 0.0),
            )

    if num_shide > 0:
        if num_shide == 1:
            xs = [0.0]
        else:
            xs = [(-0.74 + 1.48 * (k / (num_shide - 1))) * half_span for k in range(num_shide)]
        for sx_rel in xs:
            t = sx_rel / half_span
            sag = -sag_depth * (1.0 - t * t)
            top_z = cz + sag - max_radius * 0.55
            for dx_s, dz_s, rot_y in [
                (0.0, -0.10 * shide_scale, 0.30),
                (0.055 * shide_scale, -0.25 * shide_scale, -0.32),
                (0.0, -0.40 * shide_scale, 0.30),
                (0.050 * shide_scale, -0.53 * shide_scale, -0.28),
            ]:
                base._add_beveled_box(
                    bm_shide,
                    (cx + sx_rel + dx_s, cy + facing_y, top_z + dz_s),
                    (0.11 * shide_scale, 0.022 * shide_scale, 0.16 * shide_scale),
                    bevel=0.003,
                    rot_euler=(0.0, rot_y, 0.0),
                )


def _add_chochin_lantern(
    bm_frame: bmesh.types.BMesh,
    bm_paper: bmesh.types.BMesh,
    bm_gold: bmesh.types.BMesh | None,
    top_anchor: tuple[float, float, float],
    cord_len: float = 0.24,
    radius: float = 0.22,
    height: float = 0.52,
):
    """Add a hanging ribbed Chochin paper lantern with lacquer end-caps and glowing paper body."""
    ax, ay, az = top_anchor
    # Hanging cord
    base._add_cyl(bm_frame, (ax, ay, az - cord_len * 0.5), 0.015, 0.015, cord_len, segs=6)
    center_z = az - cord_len - height * 0.5
    top_cap_z = center_z + height * 0.5
    bot_cap_z = center_z - height * 0.5

    # Lacquered top & bottom magewappa rings + bail
    base._add_cyl(bm_frame, (ax, ay, top_cap_z + 0.025), radius * 0.58, radius * 0.52, 0.06, segs=12)
    base._add_cyl(bm_frame, (ax, ay, bot_cap_z - 0.025), radius * 0.50, radius * 0.56, 0.06, segs=12)
    if bm_gold is not None:
        base._add_cyl(bm_gold, (ax, ay, top_cap_z + 0.065), radius * 0.22, radius * 0.22, 0.025, segs=10)
        base._add_cyl(bm_gold, (ax, ay, bot_cap_z - 0.065), radius * 0.18, radius * 0.04, 0.05, segs=10)

    # Ribbed oval paper body (stacked lathe rings mapped cleanly in UV v=[0.1..0.9])
    uv_layer = _ensure_uvmap(bm_paper)
    segs_u = 16
    segs_v = 10
    rings = []
    for iv in range(segs_v + 1):
        tv = iv / segs_v  # 0=bottom, 1=top
        ang_v = (tv - 0.5) * math.pi
        rib = 1.0 + 0.055 * math.cos(tv * math.pi * 14.0)
        r_cur = radius * (0.48 + 0.52 * math.cos(ang_v)) * rib
        z_cur = center_z + (tv - 0.5) * height
        ring = []
        for iu in range(segs_u + 1):
            tu = iu / segs_u
            theta = tu * math.tau
            vx = ax + math.cos(theta) * r_cur
            vy = ay + math.sin(theta) * r_cur
            ring.append((bm_paper.verts.new((vx, vy, z_cur)), tu, tv))
        rings.append(ring)

    for iv in range(segs_v):
        for iu in range(segs_u):
            v0, u0, tv0 = rings[iv][iu]
            v1, u1, _ = rings[iv][iu + 1]
            v2, _, tv1 = rings[iv + 1][iu + 1]
            v3, _, _ = rings[iv + 1][iu]
            f = bm_paper.faces.new((v0, v1, v2, v3))
            uvs = [(u0, tv0), (u1, tv0), (u1, tv1), (u0, tv1)]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv


def _add_jizo_statue(
    bm_stone: bmesh.types.BMesh,
    bm_bib: bmesh.types.BMesh,
    base_pos: tuple[float, float, float],
    scale: float = 1.0,
    facing_yaw: float = 0.0,
):
    """Add a mossy carved stone Jizo statue with vermilion cloth bib facing -Y (rotated by facing_yaw)."""
    bx, by, bz = base_pos
    before_st = set(bm_stone.verts)
    before_bb = set(bm_bib.verts)

    # Pedestal plinth
    base._add_beveled_box(bm_stone, (0.0, 0.0, 0.10 * scale), (0.52 * scale, 0.52 * scale, 0.20 * scale), bevel=0.02 * scale)
    base._add_cyl(bm_stone, (0.0, 0.0, 0.24 * scale), 0.24 * scale, 0.22 * scale, 0.10 * scale, segs=12)

    # Seated rounded body & robes
    base._add_cyl(bm_stone, (0.0, 0.0, 0.46 * scale), 0.21 * scale, 0.16 * scale, 0.38 * scale, segs=12)
    _add_uv_sphere(bm_stone, (0.0, 0.0, 0.56 * scale), (0.18 * scale, 0.16 * scale, 0.16 * scale), u_segs=12, v_segs=8)
    # Crossed knees / base cushion
    _add_uv_sphere(bm_stone, (0.0, -0.04 * scale, 0.33 * scale), (0.23 * scale, 0.20 * scale, 0.10 * scale), u_segs=12, v_segs=8)
    # Folded prayer hands at chest
    _add_uv_sphere(bm_stone, (0.0, -0.15 * scale, 0.52 * scale), (0.065 * scale, 0.06 * scale, 0.09 * scale), u_segs=8, v_segs=6)
    # Serene rounded head + ears + subtle stone halo backing
    _add_uv_sphere(bm_stone, (0.0, -0.01 * scale, 0.78 * scale), (0.135 * scale, 0.135 * scale, 0.15 * scale), u_segs=14, v_segs=10)
    base._add_cyl(bm_stone, (0.0, 0.09 * scale, 0.79 * scale), 0.18 * scale, 0.18 * scale, 0.04 * scale, segs=14, rot_euler=(math.pi * 0.5, 0.0, 0.0))

    # Bright vermilion cloth bib (yodarekake) draped around neck & chest (-Y front)
    base._add_cyl(bm_bib, (0.0, -0.01 * scale, 0.65 * scale), 0.155 * scale, 0.145 * scale, 0.055 * scale, segs=12)
    base._add_beveled_box(
        bm_bib,
        (0.0, -0.155 * scale, 0.56 * scale),
        (0.24 * scale, 0.065 * scale, 0.20 * scale),
        bevel=0.018 * scale,
        rot_euler=(0.24, 0.0, 0.0),
    )

    for bm, before in ((bm_stone, before_st), (bm_bib, before_bb)):
        new_v = [v for v in bm.verts if v not in before]
        if facing_yaw != 0.0:
            bmesh.ops.rotate(bm, cent=(0.0, 0.0, 0.0), matrix=Euler((0.0, 0.0, facing_yaw), "XYZ").to_matrix(), verts=new_v)
        bmesh.ops.translate(bm, vec=(bx, by, bz), verts=new_v)


def _add_ofuda_pole(
    bm_cedar: bmesh.types.BMesh,
    bm_verm: bmesh.types.BMesh,
    bm_gold: bmesh.types.BMesh,
    bm_ofuda: bmesh.types.BMesh,
    bm_shide: bmesh.types.BMesh,
    bm_stone: bmesh.types.BMesh,
    pos: tuple[float, float, float],
    height: float = 3.2,
    facing_yaw: float = 0.0,
):
    """Build a tall crimson-and-gold Ofuda talisman pole with giboshi spire and hanging talisman banner."""
    px, py, pz = pos
    before_sets = [
        (bm_cedar, set(bm_cedar.verts)),
        (bm_verm, set(bm_verm.verts)),
        (bm_gold, set(bm_gold.verts)),
        (bm_ofuda, set(bm_ofuda.verts)),
        (bm_shide, set(bm_shide.verts)),
        (bm_stone, set(bm_stone.verts)),
    ]

    # Stone base
    base._add_cyl(bm_stone, (0.0, 0.0, 0.14), 0.24, 0.20, 0.28, segs=8)
    # Main pole (black lacquer lower + vermilion upper)
    base._add_cyl(bm_cedar, (0.0, 0.0, height * 0.28), 0.075, 0.068, height * 0.50, segs=10)
    base._add_cyl(bm_verm, (0.0, 0.0, height * 0.72), 0.068, 0.056, height * 0.48, segs=10)
    # Gold collar & giboshi finial
    base._add_cyl(bm_gold, (0.0, 0.0, height * 0.50), 0.085, 0.085, 0.07, segs=10)
    base._add_cyl(bm_gold, (0.0, 0.0, height * 0.97), 0.08, 0.09, 0.08, segs=12)
    base._add_cyl(bm_gold, (0.0, 0.0, height + 0.08), 0.09, 0.01, 0.16, segs=12)

    # Horizontal crossbar near top extending toward -Y / +X
    bar_z = height * 0.84
    base._add_beveled_box(bm_verm, (0.0, -0.26, bar_z), (0.08, 0.62, 0.08), bevel=0.015)
    base._add_beveled_box(bm_gold, (0.0, -0.56, bar_z), (0.095, 0.06, 0.095), bevel=0.01)

    # Hanging crimson-and-gold Ofuda talisman banner (double-sided quad grid with exact UV [0..1])
    uv_layer = _ensure_uvmap(bm_ofuda)
    segs_z = 8
    segs_y = 2
    for side_sgn in (-1.0, 1.0):
        grid = []
        for iz in range(segs_z + 1):
            tz = iz / segs_z
            vz = bar_z - 0.06 - tz * 1.35
            row = []
            for iy in range(segs_y + 1):
                ty = iy / segs_y
                vy = -0.14 - ty * 0.34
                vx = side_sgn * 0.012 + math.sin(tz * 4.2 + ty * 1.4) * 0.045 * tz
                row.append(bm_ofuda.verts.new((vx, vy, vz)))
            grid.append(row)
        for iz in range(segs_z):
            for iy in range(segs_y):
                v0, v1 = grid[iz][iy], grid[iz][iy + 1]
                v2, v3 = grid[iz + 1][iy + 1], grid[iz + 1][iy]
                u0, u1 = iy / segs_y, (iy + 1) / segs_y
                w0, w1 = 1.0 - iz / segs_z, 1.0 - (iz + 1) / segs_z
                if side_sgn > 0:
                    f = bm_ofuda.faces.new((v0, v1, v2, v3))
                    uvs = [(u0, w0), (u1, w0), (u1, w1), (u0, w1)]
                else:
                    f = bm_ofuda.faces.new((v3, v2, v1, v0))
                    uvs = [(u0, w1), (u1, w1), (u1, w0), (u0, w0)]
                for loop, uv in zip(f.loops, uvs):
                    loop[uv_layer].uv = uv

    # Flanking crisp white Shide paper strips below crossbar
    for sy in (-0.11, -0.51):
        for k, (dy_s, dz_s, rot_x) in enumerate([(0.0, -0.10, 0.25), (0.04, -0.24, -0.28), (0.0, -0.38, 0.25)]):
            base._add_beveled_box(bm_shide, (0.0, sy + dy_s, bar_z - 0.06 + dz_s), (0.02, 0.09, 0.14), bevel=0.003, rot_euler=(rot_x, 0.0, 0.0))

    for bm, before in before_sets:
        new_v = [v for v in bm.verts if v not in before]
        if facing_yaw != 0.0:
            bmesh.ops.rotate(bm, cent=(0.0, 0.0, 0.0), matrix=Euler((0.0, 0.0, facing_yaw), "XYZ").to_matrix(), verts=new_v)
        bmesh.ops.translate(bm, vec=(px, py, pz), verts=new_v)


# ---------------------------------------------------------------------------
# 1. Upgrade prop_torii_gate.glb
# ---------------------------------------------------------------------------

def export_kunitsu_torii_gate(ktx: dict[str, Path]):
    """Kunitsu-Gami Sacred Purification Torii Gate (~5.5m wide x 5.3m tall)."""
    base.reset_scene()
    mats = _make_kunitsu_mats(ktx)

    # Base sweeping Myojin Torii without default 4-shide rope (we craft a richer 5-shide + twin Chochin + 2 Jizo upgrade)
    jp._build_torii_meshes(mats, height=5.22, width=4.62, offset=(0.0, 0.0, 0.0), with_shimenawa=False)

    # Golden ridge caps & central gakuzuka gold frame
    bm_gold = bmesh.new()
    base._add_beveled_box(bm_gold, (0.0, -0.17, 4.18), (0.64, 0.04, 0.78), bevel=0.015)
    for sx in (-2.76, 2.76):
        base._add_beveled_box(bm_gold, (sx, 0.0, 5.20), (0.14, 0.56, 0.20), bevel=0.02, rot_euler=(0.0, -0.26 if sx > 0 else 0.26, 0.0))
    for px in (-1.50, 1.50):
        base._add_cyl(bm_gold, (px, 0.0, 0.60), 0.27, 0.27, 0.09, segs=12)

    # Rich twisted golden-straw Shimenawa + 5 crisp white zig-zag Shide paper strips
    bm_rope = bmesh.new()
    bm_shide = bmesh.new()
    _add_shimenawa_and_shide(
        bm_rope,
        bm_shide,
        center=(0.0, -0.18, 3.48),
        span=2.76,
        sag_depth=0.30,
        max_radius=0.155,
        num_shide=5,
        shide_scale=1.05,
        facing_y=-0.05,
    )

    # Twin glowing vermilion-and-cream Chochin paper lanterns hanging on cords from the cantilevered nuki beam
    bm_frame = bmesh.new()
    bm_paper = bmesh.new()
    for lx in (-1.92, 1.92):
        _add_chochin_lantern(
            bm_frame,
            bm_paper,
            bm_gold,
            top_anchor=(lx, -0.16, 3.55),
            cord_len=0.28,
            radius=0.22,
            height=0.54,
        )

    # 2 mossy stone Jizo statues with vermilion cloth bibs standing beside the dark stone pedestals
    bm_stone = bmesh.new()
    bm_bib = bmesh.new()
    _add_jizo_statue(bm_stone, bm_bib, base_pos=(-2.18, -0.18, 0.0), scale=1.08, facing_yaw=0.16)
    _add_jizo_statue(bm_stone, bm_bib, base_pos=(2.18, -0.18, 0.0), scale=1.08, facing_yaw=-0.16)

    base._box_uv_project(bm_gold, 0.8)
    base._box_uv_project(bm_rope, 0.8)
    base._box_uv_project(bm_shide, 1.0)
    base._box_uv_project(bm_frame, 0.6)
    base._box_uv_project(bm_stone, 0.5)
    base._box_uv_project(bm_bib, 0.6)

    base._bm_to_obj(bm_gold, "Torii_GoldOrnaments", mats["gold"], smooth=True)
    base._bm_to_obj(bm_rope, "Torii_Shimenawa", mats["rope"], smooth=True)
    base._bm_to_obj(bm_shide, "Torii_Shide5", mats["washi"])
    base._bm_to_obj(bm_frame, "Torii_ChochinFrames", mats["cedar"])
    base._bm_to_obj(bm_paper, "Torii_ChochinGlow", mats["chochin_glow"], smooth=True)
    base._bm_to_obj(bm_stone, "Torii_JizoStone", mats["stone"], smooth=True)
    base._bm_to_obj(bm_bib, "Torii_JizoBibs", mats["verm"], smooth=True)

    jp._export_glb_static("prop_torii_gate.glb")


# ---------------------------------------------------------------------------
# 2. Upgrade bldg_jp_shrine.glb + re-render icons/bldg_jp_shrine.png
# ---------------------------------------------------------------------------

def export_kunitsu_shrine(ktx: dict[str, Path]):
    """Kunitsu-Gami Sacred Kagura Shrine: han_temple + Torii + Kagura Forecourt Stage + Eave Chochin + Shimenawa + 2 Ofuda Poles."""
    base.reset_scene()
    han_tex = {
        "base": ("0ad", "art/textures/skins/structural/han_struct_02.png"),
        "norm": ("0ad", "art/textures/skins/structural/han_struct_02_norm.png"),
        "spec": ("0ad", "art/textures/skins/structural/han_struct_02_spec.png"),
    }

    base.import_dae_raw_units(base.raw_dae("0ad", "art/meshes/structural/han_temple.dae"))
    for o in list(bpy.data.objects):
        if o.type in ("CAMERA", "LIGHT"):
            bpy.data.objects.remove(o, do_unlink=True)

    base_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    empties = {o.name.lower(): o for o in bpy.data.objects if o.type == "EMPTY"}
    all_meshes = list(base_meshes)
    all_mats = []

    uv_names = [u.name for u in base_meshes[0].data.uv_layers]
    uv0 = uv_names[0] if uv_names else "UVMap"
    uv1 = uv_names[1] if len(uv_names) > 1 else None
    main_mat = base.build_pbr_material(
        "bldg_jp_shrine_MainMat",
        base.opt_tex(*han_tex["base"], tier="std"),
        norm_path=base.opt_tex(*han_tex["norm"], tier="std"),
        spec_path=base.opt_tex(*han_tex["spec"], tier="std"),
        ao_path=base.opt_tex("0ad", "art/textures/skins/structural/ao/han_temple.png", tier="std") if uv1 else None,
        uv0_name=uv0,
        uv1_name=uv1,
        player_color=True,
    )
    all_mats.append(main_mat)
    for m in base_meshes:
        m.data.materials.clear()
        m.data.materials.append(main_mat)

    temple_props = [
        ("lantern001", "art/meshes/structural/han_temple_lantern.dae", "art/textures/skins/structural/han_temple_lantern.png"),
        ("lantern002", "art/meshes/structural/han_temple_lantern.dae", "art/textures/skins/structural/han_temple_lantern.png"),
        ("cauldron", "art/meshes/structural/han_temple_cauldron.dae", "art/textures/skins/structural/han_temple_cauldron.png"),
    ]
    for idx, (ap, mesh_rel, tex_rel) in enumerate(temple_props):
        before = set(bpy.data.objects.keys())
        base.import_dae_raw_units(base.raw_dae("0ad", mesh_rel))
        after = set(bpy.data.objects.keys())
        new_objs = [bpy.data.objects[k] for k in (after - before)]
        pm = [o for o in new_objs if o.type == "MESH"]
        for o in new_objs:
            if o.type != "MESH":
                bpy.data.objects.remove(o, do_unlink=True)
        pmat = base.build_pbr_material(f"Shrine_Prop_{idx}", base.opt_tex("0ad", tex_rel), player_color=False)
        all_mats.append(pmat)
        target_e = empties.get(f"prop_{ap}") or empties.get(f"prop-{ap}") or empties.get(ap)
        for pmo in pm:
            pmo.data.materials.clear()
            pmo.data.materials.append(pmat)
            if target_e is not None:
                pmo.parent = target_e
                pmo.matrix_parent_inverse = Matrix.Identity(4)
        all_meshes.extend(pm)

    scale_factor = 0.36
    for obj in list(bpy.data.objects):
        if obj.parent is None:
            obj.scale *= scale_factor
            obj.location *= scale_factor
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action="DESELECT")
    for m in all_meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = all_meshes[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    for e in list(bpy.data.objects):
        if e.type == "EMPTY":
            bpy.data.objects.remove(e, do_unlink=True)

    mats = _make_kunitsu_mats(ktx)
    all_mats.extend(mats.values())

    # Front Vermilion Torii Gate
    torii_objs = jp._build_torii_meshes(mats, height=3.4, width=3.1, offset=(0.0, -6.20, 0.0), with_shimenawa=False)
    all_meshes.extend(torii_objs)

    bm_cedar = bmesh.new()
    bm_verm = bmesh.new()
    bm_gold = bmesh.new()
    bm_rope = bmesh.new()
    bm_shide = bmesh.new()
    bm_paper = bmesh.new()
    bm_ofuda = bmesh.new()
    bm_stone = bmesh.new()

    # 1. Kagura Sacred Forecourt Stage (between Torii y=-6.20 and Temple steps y=-4.40)
    # Raised vermilion-and-gold lacquer platform + sacred brocade Kagura carpet
    base._add_beveled_box(bm_cedar, (0.0, -5.05, 0.08), (2.75, 1.55, 0.16), bevel=0.025)
    base._add_beveled_box(bm_verm, (0.0, -5.05, 0.18), (2.56, 1.40, 0.08), bevel=0.02)
    # Corner golden lacquer stage posts & low ceremonial rails
    for sx in (-1.26, 1.26):
        for sy in (-5.72, -4.38):
            base._add_beveled_box(bm_verm, (sx, sy, 0.36), (0.11, 0.11, 0.36), bevel=0.015)
            base._add_cyl(bm_gold, (sx, sy, 0.58), 0.065, 0.02, 0.09, segs=10)
    # Front step stone connecting Torii threshold to Kagura stage
    base._add_beveled_box(bm_stone, (0.0, -5.96, 0.05), (1.60, 0.34, 0.10), bevel=0.02)

    # Sacred brocade Kagura platform carpet (clean top quad with [0..1] UVs)
    bm_carpet = bmesh.new()
    uv_c = _ensure_uvmap(bm_carpet)
    cx0, cx1 = -1.16, 1.16
    cy0, cy1 = -5.66, -4.44
    cz_top = 0.225
    v0 = bm_carpet.verts.new((cx0, cy0, cz_top))
    v1 = bm_carpet.verts.new((cx1, cy0, cz_top))
    v2 = bm_carpet.verts.new((cx1, cy1, cz_top))
    v3 = bm_carpet.verts.new((cx0, cy1, cz_top))
    fc = bm_carpet.faces.new((v0, v1, v2, v3))
    for loop, uv in zip(fc.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
        loop[uv_c].uv = uv
    # Runner strip leading back to steps
    r0 = bm_carpet.verts.new((-0.65, -4.44, 0.14))
    r1 = bm_carpet.verts.new((0.65, -4.44, 0.14))
    r2 = bm_carpet.verts.new((0.65, -4.10, 0.26))
    r3 = bm_carpet.verts.new((-0.65, -4.10, 0.26))
    fr = bm_carpet.faces.new((r0, r1, r2, r3))
    for loop, uv in zip(fr.loops, [(0.15, 0.0), (0.85, 0.0), (0.85, 0.4), (0.15, 0.4)]):
        loop[uv_c].uv = uv

    # 2. Hanging glowing red Chochin paper lanterns at temple eaves + Torii beam
    eave_anchors = [
        (-1.22, -2.42, 2.38, 0.22),
        (1.22, -2.42, 2.38, 0.22),
        (-2.65, -1.62, 2.86, 0.28),
        (2.65, -1.62, 2.86, 0.28),
    ]
    for ax, ay, az, clen in eave_anchors:
        _add_chochin_lantern(bm_cedar, bm_paper, bm_gold, (ax, ay, az), cord_len=clen, radius=0.18, height=0.44)

    # 3. Sacred Shimenawa rope + 5 Shide strips on Torii & Temple portico
    _add_shimenawa_and_shide(bm_rope, bm_shide, (0.0, -6.32, 2.28), span=1.90, sag_depth=0.22, max_radius=0.10, num_shide=5, shide_scale=0.72)
    _add_shimenawa_and_shide(bm_rope, bm_shide, (0.0, -2.46, 2.26), span=2.45, sag_depth=0.24, max_radius=0.12, num_shide=5, shide_scale=0.82)

    # 4. 2 Tall Crimson-and-Gold Ofuda Talisman Poles flanking the Kagura Forecourt Stage
    _add_ofuda_pole(bm_cedar, bm_verm, bm_gold, bm_ofuda, bm_shide, bm_stone, (-1.88, -4.95, 0.0), height=3.25, facing_yaw=0.24)
    _add_ofuda_pole(bm_cedar, bm_verm, bm_gold, bm_ofuda, bm_shide, bm_stone, (1.88, -4.95, 0.0), height=3.25, facing_yaw=-0.24)

    base._box_uv_project(bm_cedar, 0.5)
    base._box_uv_project(bm_verm, 0.5)
    base._box_uv_project(bm_gold, 0.8)
    base._box_uv_project(bm_rope, 0.8)
    base._box_uv_project(bm_shide, 1.0)
    base._box_uv_project(bm_stone, 0.5)

    all_meshes.extend([
        base._bm_to_obj(bm_cedar, "Shrine_KaguraCedar", mats["cedar"]),
        base._bm_to_obj(bm_verm, "Shrine_KaguraVermilion", mats["verm"]),
        base._bm_to_obj(bm_gold, "Shrine_KaguraGold", mats["gold"], smooth=True),
        base._bm_to_obj(bm_carpet, "Shrine_KaguraCarpet", mats["carpet"]),
        base._bm_to_obj(bm_rope, "Shrine_Shimenawa", mats["rope"], smooth=True),
        base._bm_to_obj(bm_shide, "Shrine_Shide", mats["washi"]),
        base._bm_to_obj(bm_paper, "Shrine_ChochinGlow", mats["chochin_glow"], smooth=True),
        base._bm_to_obj(bm_ofuda, "Shrine_OfudaBanners", mats["ofuda"]),
        base._bm_to_obj(bm_stone, "Shrine_OfudaStones", mats["stone"]),
    ])

    base.render_studio_icon(all_meshes, ICONS_DIR / "bldg_jp_shrine.png", yaw_deg=34.0, pitch_deg=24.0, size=160)
    base.prepare_materials_for_glb(all_mats)
    jp._export_glb_static("bldg_jp_shrine.glb")


# ---------------------------------------------------------------------------
# 3. Upgrade res_gold_mine.glb (Sacred Spirit Crystal Cluster)
# ---------------------------------------------------------------------------

def _add_hex_crystal_spire(
    bm: bmesh.types.BMesh,
    base_pos: tuple[float, float, float],
    radius: float,
    height: float,
    tilt_euler: tuple[float, float, float],
):
    """Sculpt a crisp faceted hexagonal crystal spire with asymmetric beveled termination tip."""
    # Shaft from z=0 to z=shaft_h, tapered slightly outward/inward, then 6-sided pyramid tip
    shaft_h = height * 0.72
    tip_h = height * 0.28
    r_top = radius * 0.82
    base_ring = []
    shoulder_ring = []
    for k in range(6):
        ang = k * (math.tau / 6.0)
        ca, sa = math.cos(ang), math.sin(ang)
        base_ring.append(bm.verts.new((ca * radius, sa * radius, 0.0)))
        # Subtle asymmetric natural crystal facet offset
        asym = 1.0 + 0.08 * math.sin(k * 2.1)
        shoulder_ring.append(bm.verts.new((ca * r_top * asym, sa * r_top * asym, shaft_h + 0.04 * height * math.cos(k * 1.3))))
    apex = bm.verts.new((radius * 0.10, -radius * 0.08, shaft_h + tip_h))

    verts_created = base_ring + shoulder_ring + [apex]
    # Bottom cap
    bm.faces.new(base_ring[::-1])
    # 6 prism shaft facets + 6 pyramid tip facets
    for k in range(6):
        nk = (k + 1) % 6
        bm.faces.new((base_ring[k], base_ring[nk], shoulder_ring[nk], shoulder_ring[k]))
        bm.faces.new((shoulder_ring[k], shoulder_ring[nk], apex))

    bmesh.ops.rotate(bm, cent=(0.0, 0.0, 0.0), matrix=Euler(tilt_euler, "XYZ").to_matrix(), verts=verts_created)
    bmesh.ops.translate(bm, vec=base_pos, verts=verts_created)


def export_kunitsu_gold_mine(ktx: dict[str, Path]):
    """Kunitsu-Gami Sacred Spirit Crystal Cluster: real 0ad volcanic boulder base + 11 faceted glowing crystal spires."""
    base.reset_scene()
    manifest = json.loads(base.MANIFEST_PATH.read_text(encoding="utf-8"))
    gm = manifest["nature_and_wildlife"]["gold_mine"]

    base.import_dae_raw_units(base.raw_dae("0ad", gm["mesh"]["path"]))
    for o in list(bpy.data.objects):
        if o.type in ("CAMERA", "LIGHT"):
            bpy.data.objects.remove(o, do_unlink=True)

    boulder_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for pm in boulder_meshes:
        pm.select_set(True)
    bpy.context.view_layer.objects.active = boulder_meshes[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    boulder_mat = base.build_pbr_material(
        "res_gold_mine_BoulderMat",
        base.opt_tex("0ad", gm["textures"]["baseTex"]["path"]),
        norm_path=base.opt_tex("0ad", gm["textures"]["normTex"]["path"]),
        spec_path=base.opt_tex("0ad", gm["textures"]["specTex"]["path"]),
        player_color=False,
        roughness_default=0.78,
        metallic_default=0.12,
    )
    for m in boulder_meshes:
        m.data.materials.clear()
        m.data.materials.append(boulder_mat)
        m.scale *= 0.30
        m.location *= 0.30
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    for m in boulder_meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = boulder_meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    mats = _make_kunitsu_mats(ktx)
    bm_amber = bmesh.new()
    bm_sakura = bmesh.new()

    # Exactly 11 dramatic faceted hexagonal Spirit Crystal spires jutting out of the volcanic boulders
    # (7 Amber-Gold hero/flanking spires + 4 Sakura-Gold accent spires)
    spire_specs = [
        # (is_sakura, base_pos, radius, height, tilt_euler)
        (False, (0.05, -0.05, 0.70), 0.44, 2.85, (0.08, -0.06, 0.20)),     # 1. Central towering hero spire (~3.55m top)
        (False, (-0.52, -0.34, 0.58), 0.34, 2.35, (0.28, -0.34, 0.50)),    # 2. Front-left leaning spire
        (True,  (0.58, -0.28, 0.60), 0.32, 2.20, (0.24, 0.38, -0.35)),     # 3. Front-right sakura-gold spire
        (False, (-0.18, 0.56, 0.62), 0.36, 2.40, (-0.32, -0.14, 0.80)),    # 4. Rear tall spire
        (True,  (0.52, 0.48, 0.52), 0.28, 1.90, (-0.26, 0.36, 0.15)),      # 5. Rear-right sakura-gold spire
        (False, (-1.08, 0.12, 0.36), 0.27, 1.75, (0.14, -0.58, 0.30)),     # 6. West jutting spire
        (False, (1.10, 0.08, 0.34), 0.26, 1.65, (0.12, 0.56, -0.20)),      # 7. East jutting spire
        (True,  (-0.68, -0.88, 0.28), 0.24, 1.50, (0.52, -0.28, 0.40)),    # 8. South-west sakura spur
        (False, (0.12, -1.04, 0.26), 0.25, 1.55, (0.56, 0.06, 0.10)),      # 9. Front jutting spur
        (True,  (-0.92, 0.74, 0.26), 0.22, 1.40, (-0.42, -0.44, 0.60)),    # 10. North-west sakura spur
        (False, (0.86, -0.78, 0.24), 0.23, 1.38, (0.46, 0.42, -0.50)),     # 11. South-east spur
    ]
    for is_sakura, bpos, rad, hgt, tilt in spire_specs:
        _add_hex_crystal_spire(bm_sakura if is_sakura else bm_amber, bpos, rad, hgt, tilt)

    base._box_uv_project(bm_amber, 0.55)
    base._box_uv_project(bm_sakura, 0.55)
    # Keep flat-shaded crisp crystal facets so manga ink outlines & specular gleams pop!
    base._bm_to_obj(bm_amber, "SpiritCrystal_AmberSpires", mats["amber_crystal"], smooth=False)
    base._bm_to_obj(bm_sakura, "SpiritCrystal_SakuraSpires", mats["sakura_crystal"], smooth=False)

    jp._export_glb_static("res_gold_mine.glb")


# ---------------------------------------------------------------------------
# 4. Upgrade 3 Iconic Units with Sculpted Kunitsu-Gami Ritual Masks
# ---------------------------------------------------------------------------

def _build_kitsune_fox_mask(ktx: dict[str, Path]):
    """Sculpted White & Vermilion Kitsune Fox Ritual Mask attached to prop-head."""
    mats = _make_kunitsu_mats(ktx)
    bm_mask = bmesh.new()
    bm_ear_in = bmesh.new()
    bm_eye = bmesh.new()

    # Contoured porcelain-white fox face shield over front of dude_head (y ~ -0.32 front, z ~ 0.16 center)
    _add_uv_sphere(bm_mask, (0.0, -0.26, 0.17), (0.205, 0.11, 0.235), u_segs=16, v_segs=12)
    # Prominent sculpted pointed fox snout/muzzle jutting forward (-Y)
    base._add_cyl(bm_mask, (0.0, -0.39, 0.11), 0.105, 0.032, 0.22, segs=8, rot_euler=(math.pi * 0.5 + 0.18, 0.0, 0.0))
    # Cheekbone & brow ridges
    for sx in (-1.0, 1.0):
        base._add_beveled_box(bm_mask, (sx * 0.125, -0.32, 0.13), (0.08, 0.09, 0.07), bevel=0.018, rot_euler=(0.0, sx * 0.25, -sx * 0.35))
        # Tall pointed fox ears rising above brow/hood
        base._add_cyl(bm_mask, (sx * 0.135, -0.24, 0.46), 0.082, 0.010, 0.30, segs=4, rot_euler=(0.14, sx * 0.18, 0.0))
        # Recessed crimson inner ear triangle
        base._add_cyl(bm_ear_in, (sx * 0.135, -0.275, 0.45), 0.048, 0.006, 0.21, segs=4, rot_euler=(0.14, sx * 0.18, 0.0))
        # Dark almond eye slits + black fox nose tip
        base._add_beveled_box(bm_eye, (sx * 0.078, -0.365, 0.215), (0.068, 0.025, 0.024), bevel=0.004, rot_euler=(0.0, -sx * 0.24, sx * 0.15))
    _add_uv_sphere(bm_eye, (0.0, -0.495, 0.092), (0.028, 0.028, 0.024), u_segs=8, v_segs=6)

    # Frontal UV projection for crisp cheek swirl & forehead markings on Kitsune mask
    uv_m = _ensure_uvmap(bm_mask)
    for f in bm_mask.faces:
        for loop in f.loops:
            co = loop.vert.co
            u = 0.5 + co.x * 1.9
            v = 0.5 + (co.z - 0.18) * 1.6
            loop[uv_m].uv = (max(0.02, min(0.98, u)), max(0.02, min(0.98, v)))

    base._box_uv_project(bm_ear_in, 0.8)
    base._box_uv_project(bm_eye, 0.8)

    objs = [
        base._bm_to_obj(bm_mask, "Shinobi_KitsuneMask", mats["kitsune"], smooth=True),
        base._bm_to_obj(bm_ear_in, "Shinobi_KitsuneEarRed", mats["verm"]),
        base._bm_to_obj(bm_eye, "Shinobi_KitsuneEyes", mats["dark_ink"]),
    ]
    return objs, [mats["kitsune"], mats["verm"], mats["dark_ink"]]


def _build_ofuda_sash(ktx: dict[str, Path]):
    """Fluttering crimson-gold Ofuda talisman sash attached to prop-back."""
    mats = _make_kunitsu_mats(ktx)
    bm_knot = bmesh.new()
    bm_ofuda = bmesh.new()

    # Lacquered crimson waist/back sash knot (+Y is behind back)
    base._add_beveled_box(bm_knot, (0.0, 0.14, 0.18), (0.34, 0.12, 0.14), bevel=0.025)
    base._add_cyl(bm_knot, (0.0, 0.22, 0.18), 0.08, 0.08, 0.10, segs=10, rot_euler=(math.pi * 0.5, 0.0, 0.0))

    # 2 fluttering crimson-gold Ofuda talisman streamers trailing behind & downward
    uv_layer = _ensure_uvmap(bm_ofuda)
    for sx, yaw in ((-0.12, 0.16), (0.12, -0.16)):
        segs_z = 7
        segs_x = 2
        for side_sgn in (-1.0, 1.0):
            grid = []
            for iz in range(segs_z + 1):
                tz = iz / segs_z
                vz = 0.16 - tz * 1.05
                vy = 0.22 + tz * 0.56 + math.sin(tz * 3.8) * 0.05
                row = []
                for ix in range(segs_x + 1):
                    tx = (ix / segs_x) - 0.5
                    vx = sx + tx * 0.22 + math.sin(tz * 4.5 + sx * 3.0) * 0.04 * tz
                    row.append(bm_ofuda.verts.new((vx, vy + side_sgn * 0.008, vz)))
                grid.append(row)
            for iz in range(segs_z):
                for ix in range(segs_x):
                    v0, v1 = grid[iz][ix], grid[iz][ix + 1]
                    v2, v3 = grid[iz + 1][ix + 1], grid[iz + 1][ix]
                    u0, u1 = ix / segs_x, (ix + 1) / segs_x
                    w0, w1 = 1.0 - iz / segs_z, 1.0 - (iz + 1) / segs_z
                    if side_sgn > 0:
                        f = bm_ofuda.faces.new((v0, v1, v2, v3))
                        uvs = [(u0, w0), (u1, w0), (u1, w1), (u0, w1)]
                    else:
                        f = bm_ofuda.faces.new((v3, v2, v1, v0))
                        uvs = [(u0, w1), (u1, w1), (u1, w0), (u0, w0)]
                    for loop, uv in zip(f.loops, uvs):
                        loop[uv_layer].uv = uv

    base._box_uv_project(bm_knot, 0.8)
    return [
        base._bm_to_obj(bm_knot, "Shinobi_OfudaKnot", mats["verm"], smooth=True),
        base._bm_to_obj(bm_ofuda, "Shinobi_OfudaSash", mats["ofuda"]),
    ], [mats["verm"], mats["ofuda"]]


def _build_kagura_mask(ktx: dict[str, Path]):
    """Sculpted White & Gold Kagura Ritual Mask attached to prop-head."""
    mats = _make_kunitsu_mats(ktx)
    bm_mask = bmesh.new()
    bm_gold = bmesh.new()
    bm_eye = bmesh.new()

    _add_uv_sphere(bm_mask, (0.0, -0.25, 0.16), (0.20, 0.11, 0.24), u_segs=16, v_segs=12)
    # Serene sculpted nose bridge & gold forehead diadem trim
    base._add_beveled_box(bm_mask, (0.0, -0.365, 0.16), (0.045, 0.04, 0.11), bevel=0.012)
    base._add_beveled_box(bm_gold, (0.0, -0.345, 0.295), (0.28, 0.05, 0.055), bevel=0.012)
    base._add_cyl(bm_gold, (0.0, -0.36, 0.34), 0.045, 0.045, 0.03, segs=10, rot_euler=(math.pi * 0.5, 0.0, 0.0))
    for sx in (-1.0, 1.0):
        base._add_beveled_box(bm_eye, (sx * 0.072, -0.355, 0.20), (0.058, 0.02, 0.022), bevel=0.004, rot_euler=(0.0, -sx * 0.12, 0.0))
    # Subtle crimson lip accent
    base._add_beveled_box(bm_eye, (0.0, -0.355, 0.055), (0.065, 0.02, 0.018), bevel=0.004)

    base._box_uv_project(bm_mask, 0.9)
    base._box_uv_project(bm_gold, 0.9)
    base._box_uv_project(bm_eye, 0.9)
    return [
        base._bm_to_obj(bm_mask, "Sohei_KaguraMask", mats["kagura_mask"], smooth=True),
        base._bm_to_obj(bm_gold, "Sohei_KaguraMaskGold", mats["gold"], smooth=True),
        base._bm_to_obj(bm_eye, "Sohei_KaguraMaskEyes", mats["dark_ink"]),
    ], [mats["kagura_mask"], mats["gold"], mats["dark_ink"]]


def _build_tengan_headdress(ktx: dict[str, Path]):
    """Golden Tengan ceremonial shrine headdress crowning the Sohei cowl (prop-helmet)."""
    mats = _make_kunitsu_mats(ktx)
    bm_gold = bmesh.new()
    bm_verm = bmesh.new()

    # Ornate golden headband ring sitting cleanly around the cowl at z=0.33
    base._add_cyl(bm_gold, (0.0, 0.02, 0.34), 0.305, 0.295, 0.085, segs=16)
    # Central soaring triple-flame / lotus crest at front (-Y)
    base._add_cyl(bm_gold, (0.0, -0.29, 0.47), 0.10, 0.015, 0.30, segs=6)
    base._add_cyl(bm_gold, (-0.12, -0.26, 0.43), 0.06, 0.012, 0.22, segs=6, rot_euler=(0.0, 0.30, 0.0))
    base._add_cyl(bm_gold, (0.12, -0.26, 0.43), 0.06, 0.012, 0.22, segs=6, rot_euler=(0.0, -0.30, 0.0))
    # Side wing ornaments + vermilion jewel boss
    for sx in (-1.0, 1.0):
        base._add_beveled_box(bm_gold, (sx * 0.31, -0.02, 0.40), (0.045, 0.15, 0.24), bevel=0.01, rot_euler=(-0.22, -sx * 0.22, 0.0))
    _add_uv_sphere(bm_verm, (0.0, -0.31, 0.36), (0.052, 0.034, 0.052), u_segs=10, v_segs=8)

    base._box_uv_project(bm_gold, 0.9)
    base._box_uv_project(bm_verm, 0.9)
    return [
        base._bm_to_obj(bm_gold, "Sohei_TenganGold", mats["gold"], smooth=True),
        base._bm_to_obj(bm_verm, "Sohei_TenganJewel", mats["verm"], smooth=True),
    ], [mats["gold"], mats["verm"]]


def _build_gohei_kagura_suzu(ktx: dict[str, Path]):
    """Sacred Gohei wand with cascading zig-zag white Shide & golden Kagura-suzu bell ring on prop-weapon_L.

    In m_dress_sleeves Idle pose, prop-weapon_L's local +Y points UP (+Z world),
    and local +Z points forward (-Y world). Extending slightly forward (+Z) and up (+Y)
    keeps the Kagura-suzu bells & cascading white Shide crisp and clear of the wide robe sleeve!
    """
    mats = _make_kunitsu_mats(ktx)
    bm_wood = bmesh.new()
    bm_gold = bmesh.new()
    bm_shide = bmesh.new()

    # Black/dark cedar wand shaft tilted forward (+Z) and upward (+Y)
    tilt = Euler((-0.26, 0.0, 0.0), "XYZ").to_matrix()
    base._add_cyl(bm_wood, (0.0, 0.62, 0.18), 0.044, 0.036, 1.72, segs=10, rot_euler=(math.pi * 0.5 - 0.26, 0.0, 0.0))
    # Golden handle butt-cap + grip collar
    base._add_cyl(bm_gold, (0.0, -0.18, -0.03), 0.056, 0.046, 0.09, segs=10, rot_euler=(math.pi * 0.5 - 0.26, 0.0, 0.0))
    base._add_cyl(bm_gold, (0.0, 0.72, 0.21), 0.060, 0.060, 0.08, segs=10, rot_euler=(math.pi * 0.5 - 0.26, 0.0, 0.0))

    # Golden Kagura-suzu multi-bell tier ring crowning the upper wand
    for dist, ring_r, count in ((1.14, 0.16, 6), (1.34, 0.11, 4)):
        cy = dist * math.cos(0.26)
        cz = dist * math.sin(0.26)
        base._add_cyl(bm_gold, (0.0, cy, cz), ring_r, ring_r, 0.028, segs=12, rot_euler=(math.pi * 0.5 - 0.26, 0.0, 0.0))
        for k in range(count):
            ang = k * (math.tau / count)
            bx = math.cos(ang) * ring_r
            bz_off = math.sin(ang) * ring_r
            _add_uv_sphere(bm_gold, (bx, cy - bz_off * math.sin(0.26), cz + bz_off * math.cos(0.26)), (0.046, 0.046, 0.046), u_segs=8, v_segs=6)
    base._add_cyl(bm_gold, (0.0, 1.48 * math.cos(0.26), 1.48 * math.sin(0.26)), 0.045, 0.008, 0.16, segs=8, rot_euler=(math.pi * 0.5 - 0.26, 0.0, 0.0))

    # Cascading twin zig-zag white Shide paper streamers hanging straight down (-Y) from y~1.02, z~0.28
    base_y = 1.02 * math.cos(0.26)
    base_z = 1.02 * math.sin(0.26) + 0.04
    for sx in (-0.13, 0.13):
        for dx_s, dy_s, rot_z in [
            (0.0, -0.12, 0.30),
            (sx * 0.42, -0.30, -0.32),
            (0.0, -0.48, 0.30),
            (sx * 0.42, -0.66, -0.28),
        ]:
            base._add_beveled_box(
                bm_shide,
                (sx + dx_s, base_y + dy_s, base_z),
                (0.14, 0.20, 0.026),
                bevel=0.004,
                rot_euler=(0.0, 0.0, rot_z),
            )

    base._box_uv_project(bm_wood, 0.8)
    base._box_uv_project(bm_gold, 0.9)
    base._box_uv_project(bm_shide, 1.0)
    return [
        base._bm_to_obj(bm_wood, "Sohei_GoheiShaft", mats["cedar"]),
        base._bm_to_obj(bm_gold, "Sohei_KaguraSuzu", mats["gold"], smooth=True),
        base._bm_to_obj(bm_shide, "Sohei_GoheiShide", mats["washi"]),
    ], [mats["cedar"], mats["gold"], mats["washi"]]


def _build_oni_tengu_mask(ktx: dict[str, Path]):
    """Fierce Vermilion & Gold Oni/Tengu Demon War Mask with curved ivory/gold horns on prop-head."""
    mats = _make_kunitsu_mats(ktx)
    bm_mask = bmesh.new()
    bm_gold = bmesh.new()
    bm_horn = bmesh.new()
    bm_eye = bmesh.new()

    # Fierce scowling vermilion face shield covering front face under Kabuto brim
    _add_uv_sphere(bm_mask, (0.0, -0.255, 0.14), (0.215, 0.115, 0.225), u_segs=16, v_segs=12)
    # Prominent Tengu/Oni nose bridge + snarling cheek plates
    base._add_cyl(bm_mask, (0.0, -0.385, 0.145), 0.055, 0.026, 0.14, segs=8, rot_euler=(math.pi * 0.5 + 0.15, 0.0, 0.0))
    for sx in (-1.0, 1.0):
        # Furrowed golden Demon eyebrows & cheek armor plates
        base._add_beveled_box(bm_gold, (sx * 0.085, -0.355, 0.245), (0.095, 0.04, 0.036), bevel=0.008, rot_euler=(0.0, -sx * 0.34, 0.0))
        base._add_beveled_box(bm_gold, (sx * 0.13, -0.315, 0.09), (0.08, 0.06, 0.05), bevel=0.01, rot_euler=(0.0, sx * 0.22, -sx * 0.3))
        # Dark fierce eye slits
        base._add_beveled_box(bm_eye, (sx * 0.075, -0.365, 0.195), (0.065, 0.025, 0.024), bevel=0.004, rot_euler=(0.0, -sx * 0.28, 0.0))
        # Snarling curved ivory/gold lower tusks/fangs
        base._add_cyl(bm_horn, (sx * 0.072, -0.375, 0.05), 0.020, 0.005, 0.095, segs=6, rot_euler=(0.25, -sx * 0.16, 0.0))

        # Sweeping curved ivory/gold Oni horns emerging from temples forward-and-upward cleanly clear of Kabuto brim
        steps = 8
        rings = []
        for i in range(steps + 1):
            t = i / steps
            hx = sx * (0.14 + t * 0.13)
            hy = -0.34 - math.sin(t * math.pi * 0.65) * 0.12 + (t ** 2) * 0.05
            hz = 0.24 + (t ** 1.25) * 0.32
            r_h = 0.042 * (1.0 - 0.84 * t) + 0.005
            ring = []
            for k in range(8):
                ang = k * (math.tau / 8.0)
                ring.append(bm_horn.verts.new((hx + math.cos(ang) * r_h, hy + math.sin(ang) * r_h, hz)))
            rings.append(ring)
        for i in range(steps):
            for k in range(8):
                nk = (k + 1) % 8
                bm_horn.faces.new((rings[i][k], rings[i][nk], rings[i + 1][nk], rings[i + 1][k]))
        bm_horn.faces.new(rings[0][::-1])
        bm_horn.faces.new(rings[-1])

    # Snarling mouth recess + gold jaw guard
    base._add_beveled_box(bm_eye, (0.0, -0.36, 0.035), (0.14, 0.035, 0.045), bevel=0.005)
    base._add_beveled_box(bm_gold, (0.0, -0.32, -0.045), (0.24, 0.09, 0.065), bevel=0.015)

    base._box_uv_project(bm_mask, 0.8)
    base._box_uv_project(bm_gold, 0.9)
    base._box_uv_project(bm_horn, 0.9)
    base._box_uv_project(bm_eye, 0.9)
    return [
        base._bm_to_obj(bm_mask, "Daimyo_OniMask", mats["oni"], smooth=True),
        base._bm_to_obj(bm_gold, "Daimyo_OniGold", mats["gold"], smooth=True),
        base._bm_to_obj(bm_horn, "Daimyo_OniHorns", mats["ivory"], smooth=True),
        base._bm_to_obj(bm_eye, "Daimyo_OniEyes", mats["dark_ink"]),
    ], [mats["oni"], mats["gold"], mats["ivory"], mats["dark_ink"]]


def _build_kagura_spirit_ribbon(ktx: dict[str, Path]):
    """Dramatic flowing crimson-and-gold Kagura spirit ribbon arcing behind the shoulders on prop-back."""
    mats = _make_kunitsu_mats(ktx)
    bm_rib = bmesh.new()
    uv_layer = _ensure_uvmap(bm_rib)

    # Sweeping Hagoromo-style ceremonial arch arcing behind neck/shoulders (+Y is back, +Z is up)
    segs_t = 22
    half_w = 0.13
    for side_sgn in (-1.0, 1.0):
        grid = []
        for i in range(segs_t + 1):
            t = (i / segs_t) * 2.0 - 1.0  # -1..+1 left-to-right arc
            px = t * 1.15
            py = 0.42 + (1.0 - t * t) * 0.48 + side_sgn * 0.010
            pz = 0.85 - (t * t) * 1.35 + math.sin(t * 2.5) * 0.08
            # Ribbon width perpendicular along Y/Z
            v_a = bm_rib.verts.new((px, py - half_w * 0.45, pz - half_w))
            v_b = bm_rib.verts.new((px, py + half_w * 0.45, pz + half_w))
            grid.append((v_a, v_b, i / segs_t))
        for i in range(segs_t):
            a0, a1, v_uv0 = grid[i]
            b0, b1, v_uv1 = grid[i + 1]
            if side_sgn > 0:
                f = bm_rib.faces.new((a0, a1, b1, b0))
                uvs = [(0.0, v_uv0), (1.0, v_uv0), (1.0, v_uv1), (0.0, v_uv1)]
            else:
                f = bm_rib.faces.new((b0, b1, a1, a0))
                uvs = [(0.0, v_uv1), (1.0, v_uv1), (1.0, v_uv0), (0.0, v_uv0)]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv

    return [base._bm_to_obj(bm_rib, "Daimyo_KaguraRibbon", mats["ribbon"], smooth=True)], [mats["ribbon"]]


def export_kunitsu_units(ktx: dict[str, Path], target: str = "all"):
    """Export the 3 upgraded Kunitsu-Gami ritual-masked units + re-render studio icons."""
    inf_sword_anims = [
        ("Idle", ("0ad", "art/animation/biped/infantry/swordsman/idle_relax_shield_01.dae"), 1.0),
        ("Walk", ("0ad", "art/animation/biped/infantry/swordsman/walk_relax_shield.dae"), 1.0),
        ("Run", ("0ad", "art/animation/biped/infantry/swordsman/run_relax_shield.dae"), 1.0),
        ("Attack", ("0ad", "art/animation/biped/infantry/swordsman/attack_melee_shield_01.dae"), 1.0),
        ("Attack2", ("0ad", "art/animation/biped/infantry/swordsman/attack_melee_shield_02.dae"), 1.0),
        ("Death", ("0ad", "art/animation/biped/infantry/death_a.dae"), 1.0),
    ]

    if target in ("all", "shinobi"):
        ninjato_xf = Matrix.Diagonal((0.78, 0.78, 0.78, 1.0))
        base.export_biped_unit(
            "unit_shinobi.glb",
            "unit_shinobi.png",
            ("0ad", "art/meshes/skeletal/new/m_tunic_short.dae"),
            {"base": jp.jp_tex("shinobi_tunic.png")},
            props=[
                {"bones": ["prop-head"], "meshes": [("0ad", "art/meshes/props/new/dude_head.dae")], "base": jp.jp_tex("shinobi_head.png"), "player_color": False},
                {"bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/weapons/sword/weap_han_curved_dao.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False, "local_offset": ninjato_xf},
                {"bones": ["prop-weapon_L"], "meshes": [("0ad", "art/meshes/props/weapons/sword/weap_han_curved_dao.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False, "local_offset": ninjato_xf},
            ],
            authored_props=[
                {"prop_name": "Shinobi_Hood", "bones": ["prop-helmet"], "builder": jp._build_shinobi_hood},
                {"prop_name": "Shinobi_KitsuneMask", "bones": ["prop-head"], "builder": lambda: _build_kitsune_fox_mask(ktx)},
                {"prop_name": "Shinobi_OfudaSash", "bones": ["prop-back"], "builder": lambda: _build_ofuda_sash(ktx)},
            ],
            anims=inf_sword_anims,
        )

    if target in ("all", "sohei"):
        base.export_biped_unit(
            "unit_sohei.glb",
            "unit_sohei.png",
            ("0ad", "art/meshes/skeletal/new/m_dress_sleeves.dae"),
            {"base": jp.jp_tex("sohei_robes.png")},
            props=[
                {"bones": ["prop-head"], "meshes": [("0ad", "art/meshes/props/new/head_beard_small.dae")], "base": ("0ad", "art/textures/skins/props/head/han_old_b.png"), "player_color": False},
                {"bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/weapons/spear/weap_han_halb.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False},
            ],
            authored_props=[
                {"prop_name": "Sohei_Cowl", "bones": ["prop-helmet"], "builder": jp._build_sohei_cowl},
                {"prop_name": "Sohei_KaguraMask", "bones": ["prop-head"], "builder": lambda: _build_kagura_mask(ktx)},
                {"prop_name": "Sohei_TenganCrown", "bones": ["prop-helmet"], "builder": lambda: _build_tengan_headdress(ktx)},
                {"prop_name": "Sohei_GoheiWand", "bones": ["prop-weapon_L"], "builder": lambda: _build_gohei_kagura_suzu(ktx)},
            ],
            anims=[
                ("Idle", ("0ad", "art/animation/biped/infantry/pikeman/idle_relax_01.dae"), 1.0),
                ("Walk", ("0ad", "art/animation/biped/infantry/pikeman/walk_relax.dae"), 1.0),
                ("Run", ("0ad", "art/animation/biped/infantry/pikeman/jog_relax.dae"), 1.25),
                ("Attack", ("0ad", "art/animation/biped/infantry/pikeman/attack_melee_01.dae"), 1.0),
                ("Death", ("0ad", "art/animation/biped/infantry/death_a.dae"), 1.0),
            ],
        )

    if target in ("all", "daimyo"):
        odachi_xf = Matrix.Diagonal((1.22, 1.28, 1.22, 1.0))
        base.export_biped_unit(
            "unit_daimyo.glb",
            "unit_daimyo.png",
            ("0ad", "art/meshes/skeletal/new/m_armor_pants_tunic_long.dae"),
            {
                "base": ("0ad", "art/textures/skins/skeletal/han/lamellar_02_lacquered_03.png"),
                "spec": ("0ad", "art/textures/skins/skeletal/han/lamellar_02_spec.png"),
            },
            props=[
                {"bones": ["prop-head"], "meshes": [("0ad", "art/meshes/props/new/head_beard_small.dae")], "base": ("0ad", "art/textures/skins/props/head/han_old_b.png"), "player_color": False},
                {"bones": ["prop-helmet"], "meshes": [("0ad", "art/meshes/props/helmet/han_officer_helmet_01.dae")], "base": ("0ad", "art/textures/skins/props/helmet/han_officer_helmet_01_01.png"), "player_color": False},
                {"bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/weapons/sword/weap_han_curved_dao.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False, "local_offset": odachi_xf},
            ],
            authored_props=[
                {"prop_name": "Daimyo_KabutoHorns", "bones": ["prop-helmet"], "builder": jp._build_daimyo_kabuto_crest},
                {"prop_name": "Daimyo_TwinSashimono", "bones": ["prop-back"], "builder": lambda: jp._build_sashimono_banner(twin=True)},
                {"prop_name": "Daimyo_OniWarMask", "bones": ["prop-head"], "builder": lambda: _build_oni_tengu_mask(ktx)},
                {"prop_name": "Daimyo_KaguraRibbon", "bones": ["prop-back"], "builder": lambda: _build_kagura_spirit_ribbon(ktx)},
            ],
            anims=inf_sword_anims,
        )


# ---------------------------------------------------------------------------
# 5. Brand-New Kunitsu-Gami Village Landmark Props
# ---------------------------------------------------------------------------

def export_kunitsu_jizo_shrine(ktx: dict[str, Path]):
    """prop_jizo_shrine.glb (~2.0m tall): Mossy Jizo / Hokora Wayside Guardian Shrine."""
    base.reset_scene()
    mats = _make_kunitsu_mats(ktx)

    bm_stone = bmesh.new()
    bm_bib = bmesh.new()
    bm_cedar = bmesh.new()
    bm_gold = bmesh.new()
    bm_candle = bmesh.new()
    bm_rope = bmesh.new()
    bm_shide = bmesh.new()

    # 1. Weathered stone pedestal (tiered plinth + front offering step)
    base._add_beveled_box(bm_stone, (0.0, 0.0, 0.11), (1.16, 1.16, 0.22), bevel=0.03)
    base._add_beveled_box(bm_stone, (0.0, 0.0, 0.28), (0.98, 0.98, 0.14), bevel=0.025)
    base._add_beveled_box(bm_stone, (0.0, -0.68, 0.06), (0.76, 0.26, 0.12), bevel=0.02)

    # 2. Seated rounded stone Jizo statue with vermilion cloth bib on pedestal
    _add_jizo_statue(bm_stone, bm_bib, base_pos=(0.0, 0.02, 0.35), scale=1.02, facing_yaw=0.0)

    # 3. 4 Dark-cedar wooden posts + cross-beams + curved dark-cedar shingled canopy roof (~2.0m peak)
    for sx in (-0.42, 0.42):
        for sy in (-0.42, 0.42):
            base._add_cyl(bm_cedar, (sx, sy, 0.90), 0.052, 0.048, 1.14, segs=8)
    # Tie beams
    base._add_beveled_box(bm_cedar, (0.0, -0.42, 1.42), (0.96, 0.075, 0.075), bevel=0.01)
    base._add_beveled_box(bm_cedar, (0.0, 0.42, 1.42), (0.96, 0.075, 0.075), bevel=0.01)
    base._add_beveled_box(bm_cedar, (-0.42, 0.0, 1.42), (0.075, 0.96, 0.075), bevel=0.01)
    base._add_beveled_box(bm_cedar, (0.42, 0.0, 1.42), (0.075, 0.96, 0.075), bevel=0.01)

    # Sweeping curved hipped dark-cedar shingle canopy roof (z=1.46 -> 1.88)
    layers = 5
    for i in range(layers):
        t = i / (layers - 1)
        w = 1.48 - t * 1.12
        d = 1.48 - t * 1.12
        z = 1.49 + (t ** 0.85) * 0.34
        base._add_beveled_box(bm_cedar, (0.0, 0.0, z), (w, d, 0.09), bevel=0.015)
    # Corner upturned eave rafters + golden hōju finial reaching ~2.02m total height
    for sx in (-0.64, 0.64):
        for sy in (-0.64, 0.64):
            base._add_beveled_box(bm_cedar, (sx, sy, 1.50), (0.12, 0.12, 0.06), bevel=0.01, rot_euler=(-0.18 if sy < 0 else 0.18, 0.18 if sx < 0 else -0.18, 0.0))
    base._add_cyl(bm_gold, (0.0, 0.0, 1.90), 0.09, 0.06, 0.06, segs=12)
    base._add_cyl(bm_gold, (0.0, 0.0, 1.97), 0.065, 0.01, 0.09, segs=12)

    # 4. Warm glowing amber shrine candles in brass holders flanking Jizo
    for sx in (-0.28, 0.28):
        base._add_cyl(bm_gold, (sx, -0.34, 0.39), 0.055, 0.04, 0.08, segs=10)
        base._add_cyl(bm_candle, (sx, -0.34, 0.47), 0.026, 0.024, 0.10, segs=8)
        _add_uv_sphere(bm_candle, (sx, -0.34, 0.545), (0.026, 0.026, 0.042), u_segs=8, v_segs=6)

    # 5. Sacred mini Shimenawa rope & dangling white Shide paper strips along front eave
    _add_shimenawa_and_shide(
        bm_rope,
        bm_shide,
        center=(0.0, -0.47, 1.40),
        span=0.84,
        sag_depth=0.08,
        max_radius=0.045,
        num_shide=3,
        shide_scale=0.45,
        facing_y=-0.03,
    )

    base._box_uv_project(bm_stone, 0.55)
    base._box_uv_project(bm_bib, 0.8)
    base._box_uv_project(bm_cedar, 0.6)
    base._box_uv_project(bm_gold, 0.9)
    base._box_uv_project(bm_candle, 0.8)
    base._box_uv_project(bm_rope, 0.9)
    base._box_uv_project(bm_shide, 1.0)

    base._bm_to_obj(bm_stone, "JizoShrine_Stone", mats["stone"], smooth=True)
    base._bm_to_obj(bm_bib, "JizoShrine_VermilionBib", mats["verm"], smooth=True)
    base._bm_to_obj(bm_cedar, "JizoShrine_CedarCanopy", mats["cedar"])
    base._bm_to_obj(bm_gold, "JizoShrine_GoldFinial", mats["gold"], smooth=True)
    base._bm_to_obj(bm_candle, "JizoShrine_AmberCandles", mats["candle_glow"], smooth=True)
    base._bm_to_obj(bm_rope, "JizoShrine_Shimenawa", mats["rope"], smooth=True)
    base._bm_to_obj(bm_shide, "JizoShrine_Shide", mats["washi"])

    jp._export_glb_static("prop_jizo_shrine.glb")


def _add_display_mask(
    bm_face: bmesh.types.BMesh,
    bm_accent: bmesh.types.BMesh,
    bm_eye: bmesh.types.BMesh,
    pos: tuple[float, float, float],
    kind: str,
):
    """Sculpt one of 3 display masks (kitsune, tengu, kagura) facing -Y on the rack shelf."""
    px, py, pz = pos
    before_f = set(bm_face.verts)
    before_a = set(bm_accent.verts)
    before_e = set(bm_eye.verts)

    # Rounded mask shell
    _add_uv_sphere(bm_face, (0.0, 0.0, 0.0), (0.135, 0.065, 0.165), u_segs=14, v_segs=10)
    for sx in (-1.0, 1.0):
        base._add_beveled_box(bm_eye, (sx * 0.052, -0.062, 0.03), (0.044, 0.018, 0.018), bevel=0.003, rot_euler=(0.0, -sx * 0.18 if kind != "kagura" else 0.0, 0.0))

    if kind == "kitsune":
        # Pointed muzzle & tall ears
        base._add_cyl(bm_face, (0.0, -0.09, -0.045), 0.068, 0.020, 0.14, segs=8, rot_euler=(math.pi * 0.5 + 0.12, 0.0, 0.0))
        for sx in (-1.0, 1.0):
            base._add_cyl(bm_face, (sx * 0.088, -0.01, 0.21), 0.052, 0.008, 0.19, segs=4, rot_euler=(0.12, sx * 0.16, 0.0))
            base._add_cyl(bm_accent, (sx * 0.088, -0.034, 0.205), 0.030, 0.004, 0.13, segs=4, rot_euler=(0.12, sx * 0.16, 0.0))
        _add_uv_sphere(bm_eye, (0.0, -0.155, -0.055), (0.018, 0.018, 0.016), u_segs=8, v_segs=6)
    elif kind == "tengu":
        # Long protruding red Tengu nose + fierce golden brows
        base._add_cyl(bm_face, (0.0, -0.135, 0.0), 0.042, 0.022, 0.22, segs=10, rot_euler=(math.pi * 0.5 + 0.08, 0.0, 0.0))
        for sx in (-1.0, 1.0):
            base._add_beveled_box(bm_accent, (sx * 0.055, -0.064, 0.068), (0.065, 0.022, 0.022), bevel=0.005, rot_euler=(0.0, -sx * 0.30, 0.0))
    else:  # kagura
        # Serene golden crown crest + subtle nose bridge
        base._add_beveled_box(bm_face, (0.0, -0.065, -0.005), (0.032, 0.028, 0.07), bevel=0.008)
        base._add_beveled_box(bm_accent, (0.0, -0.058, 0.095), (0.18, 0.03, 0.038), bevel=0.008)

    for bm, before in ((bm_face, before_f), (bm_accent, before_a), (bm_eye, before_e)):
        bmesh.ops.translate(bm, vec=(px, py, pz), verts=[v for v in bm.verts if v not in before])


def export_kunitsu_chochin_stand(ktx: dict[str, Path]):
    """prop_chochin_stand.glb (~3.1m tall): Vermilion-and-black lacquer Festival Chochin Lantern Arch & Kagura Mask Rack."""
    base.reset_scene()
    mats = _make_kunitsu_mats(ktx)

    bm_stone = bmesh.new()
    bm_cedar = bmesh.new()
    bm_verm = bmesh.new()
    bm_gold = bmesh.new()
    bm_paper = bmesh.new()
    bm_rope = bmesh.new()
    bm_shide = bmesh.new()

    bm_kit = bmesh.new()
    bm_tengu = bmesh.new()
    bm_kag = bmesh.new()
    bm_eye = bmesh.new()

    # 1. Stone plinth feet & twin vertical black-and-vermilion lacquered arch pillars
    for sx in (-1.06, 1.06):
        base._add_beveled_box(bm_stone, (sx, 0.0, 0.11), (0.42, 0.56, 0.22), bevel=0.025)
        # Foot cross-stabilizer beams
        base._add_beveled_box(bm_cedar, (sx, 0.0, 0.27), (0.20, 0.72, 0.10), bevel=0.015)
        # Main vertical pillar: black lacquer lower, vermilion upper (reaches cleanly into curved top crossbar)
        base._add_cyl(bm_cedar, (sx, 0.0, 0.85), 0.092, 0.085, 1.16, segs=12)
        base._add_cyl(bm_verm, (sx, 0.0, 2.13), 0.085, 0.075, 1.44, segs=12)
        base._add_cyl(bm_gold, (sx, 0.0, 1.42), 0.102, 0.102, 0.06, segs=12)
        # Diagonal brace struts
        base._add_beveled_box(bm_cedar, (sx, -0.18, 0.48), (0.08, 0.08, 0.44), bevel=0.01, rot_euler=(-0.55, 0.0, 0.0))
        base._add_beveled_box(bm_cedar, (sx, 0.18, 0.48), (0.08, 0.08, 0.44), bevel=0.01, rot_euler=(0.55, 0.0, 0.0))

    # 2. Sweeping curved top crossbar (~3.10m peak height, ~2.85m wide)
    segs = 12
    for i in range(segs):
        t = (i + 0.5) / segs * 2.0 - 1.0
        lx = t * 1.38
        lift = 0.22 * (t ** 2)
        ang_y = -math.atan(0.44 * t / 1.38)
        seg_w = (2.82 / segs) * 1.08
        base._add_beveled_box(bm_verm, (lx, 0.0, 2.66 + lift), (seg_w, 0.20, 0.13), bevel=0.015, rot_euler=(0.0, ang_y, 0.0))
        base._add_beveled_box(bm_cedar, (lx, 0.0, 2.79 + lift), (seg_w * 1.04, 0.26, 0.11), bevel=0.018, rot_euler=(0.0, ang_y, 0.0))
    # Golden end-caps & lower tie-beam
    for sx in (-1.42, 1.42):
        base._add_beveled_box(bm_gold, (sx, 0.0, 3.00), (0.08, 0.28, 0.16), bevel=0.015, rot_euler=(0.0, -0.30 if sx > 0 else 0.30, 0.0))
    base._add_beveled_box(bm_verm, (0.0, 0.0, 2.38), (2.36, 0.12, 0.12), bevel=0.015)

    # 3. 3 Hanging ribbed glowing red-and-cream Chochin paper lanterns under the crossbar
    for lx, cord_len, rad, hgt in ((-0.68, 0.26, 0.17, 0.42), (0.0, 0.20, 0.20, 0.48), (0.68, 0.26, 0.17, 0.42)):
        _add_chochin_lantern(bm_cedar, bm_paper, bm_gold, (lx, -0.02, 2.34), cord_len=cord_len, radius=rad, height=hgt)

    # 4. Mid-level wooden display shelf/rack (z ~ 1.15m) displaying 3 sculpted painted wooden masks
    base._add_beveled_box(bm_cedar, (0.0, 0.0, 1.06), (2.18, 0.34, 0.08), bevel=0.015)
    base._add_beveled_box(bm_verm, (0.0, 0.08, 1.24), (2.14, 0.06, 0.36), bevel=0.01)
    # 3 sculpted masks facing -Y on the rack: Kitsune (left), Tengu (center), Kagura (right)
    _add_display_mask(bm_kit, bm_verm, bm_eye, (-0.58, -0.01, 1.27), "kitsune")
    _add_display_mask(bm_tengu, bm_gold, bm_eye, (0.0, -0.01, 1.27), "tengu")
    _add_display_mask(bm_kag, bm_gold, bm_eye, (0.58, -0.01, 1.27), "kagura")

    # 5. Hanging Shimenawa & white Shide paper strips below shelf and top tie-beam
    _add_shimenawa_and_shide(bm_rope, bm_shide, (0.0, -0.10, 0.99), span=1.90, sag_depth=0.14, max_radius=0.065, num_shide=5, shide_scale=0.62)

    base._box_uv_project(bm_stone, 0.5)
    base._box_uv_project(bm_cedar, 0.5)
    base._box_uv_project(bm_verm, 0.5)
    base._box_uv_project(bm_gold, 0.9)
    base._box_uv_project(bm_rope, 0.9)
    base._box_uv_project(bm_shide, 1.0)
    base._box_uv_project(bm_kit, 1.2)
    base._box_uv_project(bm_tengu, 1.0)
    base._box_uv_project(bm_kag, 1.0)
    base._box_uv_project(bm_eye, 1.0)

    base._bm_to_obj(bm_stone, "ChochinStand_Stone", mats["stone"])
    base._bm_to_obj(bm_cedar, "ChochinStand_BlackLacquer", mats["cedar"])
    base._bm_to_obj(bm_verm, "ChochinStand_Vermilion", mats["verm"])
    base._bm_to_obj(bm_gold, "ChochinStand_Gold", mats["gold"], smooth=True)
    base._bm_to_obj(bm_paper, "ChochinStand_ChochinGlow", mats["chochin_glow"], smooth=True)
    base._bm_to_obj(bm_rope, "ChochinStand_Shimenawa", mats["rope"], smooth=True)
    base._bm_to_obj(bm_shide, "ChochinStand_Shide", mats["washi"])
    base._bm_to_obj(bm_kit, "ChochinStand_KitsuneMask", mats["kitsune"], smooth=True)
    base._bm_to_obj(bm_tengu, "ChochinStand_TenguMask", mats["oni"], smooth=True)
    base._bm_to_obj(bm_kag, "ChochinStand_KaguraMask", mats["kagura_mask"], smooth=True)
    base._bm_to_obj(bm_eye, "ChochinStand_MaskDetails", mats["dark_ink"])

    jp._export_glb_static("prop_chochin_stand.glb")


# ---------------------------------------------------------------------------
# Main Entrypoint
# ---------------------------------------------------------------------------

def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument(
        "--only",
        choices=["all", "torii", "shrine", "gold_mine", "units", "shinobi", "sohei", "daimyo", "jizo", "chochin"],
        default="all",
    )
    args, _ = parser.parse_known_args(argv)

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    ktx = ensure_kunitsu_textures()

    if args.only in ("all", "torii"):
        export_kunitsu_torii_gate(ktx)
    if args.only in ("all", "shrine"):
        export_kunitsu_shrine(ktx)
    if args.only in ("all", "gold_mine"):
        export_kunitsu_gold_mine(ktx)
    if args.only in ("all", "units", "shinobi", "sohei", "daimyo"):
        export_kunitsu_units(ktx, target="all" if args.only in ("all", "units") else args.only)
    if args.only in ("all", "jizo"):
        export_kunitsu_jizo_shrine(ktx)
    if args.only in ("all", "chochin"):
        export_kunitsu_chochin_stand(ktx)

    print("\nALL KUNITSU-GAMI FOLKLORE EXPORTS COMPLETE.")


if __name__ == "__main__":
    main()
