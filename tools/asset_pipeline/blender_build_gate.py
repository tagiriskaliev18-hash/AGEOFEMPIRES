"""Blender 5.3 headless Feudal Japanese Castle Wall Gatehouse builder (bldg_jp_gate.glb).

Sculpts a museum-grade Yagura-mon castle gatehouse (~6.2m wide x ~2.8m deep x ~6.4m tall)
matching bldg_jp_wall.glb's stone ishigaki, white shikkui plaster, dark cedar beams,
and black kawara tile roof seamlessly.

Exports:
  - game/public/assets/models/bldg_jp_gate.glb
    * Gate_Structure (static gatehouse mesh)
    * GateDoor_L     (origin at x=-1.55, y=0, z=0 -> Three.js rotation.y: 0 -> +1.35 rad)
    * GateDoor_R     (origin at x=+1.55, y=0, z=0 -> Three.js rotation.y: 0 -> -1.35 rad)
    * Packed 1024x1024 WebP BaseColor + Normal + Roughness textures (quality=88, all OPAQUE)
  - 2 EEVEE QA renders (closed & open doors) to the scratch directory.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import struct
import sys

import bmesh
import bpy
from mathutils import Euler, Vector
import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import blender_export_all as base

REPO_ROOT = base.REPO_ROOT
MODELS_DIR = base.MODELS_DIR
TEX_DIR = base.OPT_TEX_DIR / "jp_gate_1024"
SCRATCH_DIR = Path(
    r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch"
)
OUT_GLB = MODELS_DIR / "bldg_jp_gate.glb"
PREVIEW_CLOSED = SCRATCH_DIR / "bldg_jp_gate_closed.png"
PREVIEW_OPEN = SCRATCH_DIR / "bldg_jp_gate_open.png"


# ---------------------------------------------------------------------------
# Procedural 1024x1024 PBR Texture Suite (Base + Normal + Roughness)
# ---------------------------------------------------------------------------

def _save_np_image(arr: np.ndarray, path: Path, colorspace: str = "sRGB") -> None:
    h, w, c = arr.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :c] = np.clip(arr, 0.0, 1.0)
    flat = np.flipud(rgba).reshape(-1)
    img = bpy.data.images.new(path.stem, width=w, height=h, alpha=(c == 4), float_buffer=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(flat.tolist())
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def _height_to_normal(height: np.ndarray, strength: float = 2.6) -> np.ndarray:
    h_pad = np.pad(height, 1, mode="wrap")
    dx = (h_pad[1:-1, 2:] - h_pad[1:-1, :-2]) * strength
    dy = (h_pad[2:, 1:-1] - h_pad[:-2, 1:-1]) * strength
    nz = np.ones_like(dx)
    inv_len = 1.0 / np.sqrt(dx * dx + dy * dy + nz * nz + 1e-8)
    nx = -dx * inv_len
    ny = dy * inv_len
    nz = nz * inv_len
    out = np.zeros((height.shape[0], height.shape[1], 3), dtype=np.float32)
    out[..., 0] = nx * 0.5 + 0.5
    out[..., 1] = ny * 0.5 + 0.5
    out[..., 2] = nz * 0.5 + 0.5
    return out


def ensure_gate_textures(res: int = 1024) -> dict[str, dict[str, Path]]:
    """Generate crisp 1024x1024 procedural PBR texture maps (Base, Normal, Roughness)."""
    TEX_DIR.mkdir(parents=True, exist_ok=True)
    paths: dict[str, dict[str, Path]] = {}

    yy, xx = np.mgrid[0:res, 0:res].astype(np.float32)
    u = xx / float(res - 1)
    v = yy / float(res - 1)

    def fbm(u_arr: np.ndarray, v_arr: np.ndarray, seed: float = 1.0) -> np.ndarray:
        n = (
            0.48 * np.sin(u_arr * 2 * math.pi * 3.0 + seed) * np.cos(v_arr * 2 * math.pi * 3.0 - seed * 0.7)
            + 0.28 * np.sin(u_arr * 2 * math.pi * 7.0 - v_arr * 2 * math.pi * 6.0 + seed * 1.9)
            + 0.15 * np.cos(u_arr * 2 * math.pi * 15.0 + v_arr * 2 * math.pi * 13.0 + seed * 3.1)
            + 0.09 * np.sin(u_arr * 2 * math.pi * 31.0 - v_arr * 2 * math.pi * 29.0 + seed * 4.3)
        )
        return n * 0.5 + 0.5

    def add_tex(
        key: str,
        base_rgb: np.ndarray,
        height_map: np.ndarray,
        rough_map: np.ndarray,
        norm_strength: float = 2.6,
    ) -> None:
        bp = TEX_DIR / f"{key}_base.png"
        np_p = TEX_DIR / f"{key}_norm.png"
        rp = TEX_DIR / f"{key}_rough.png"
        _save_np_image(base_rgb, bp, colorspace="sRGB")
        _save_np_image(_height_to_normal(height_map, strength=norm_strength), np_p, colorspace="Non-Color")
        rough_rgb = np.repeat(np.clip(rough_map, 0.04, 0.99)[..., None], 3, axis=-1)
        _save_np_image(rough_rgb, rp, colorspace="Non-Color")
        paths[key] = {"base": bp, "norm": np_p, "rough": rp}

    # 1. Ishigaki Cut Stone (matching bldg_jp_wall.glb mossy olive-grey ashlar blocks)
    rows = 6
    cols = 4
    row_f = v * rows
    row_i = np.floor(row_f)
    ry = row_f - row_i
    col_f = (u + (row_i % 2) * 0.5) * cols
    col_i = np.floor(col_f)
    rx = col_f - col_i
    bhash = np.sin(row_i * 12.9898 + col_i * 78.233) * 43758.5453
    brnd = bhash - np.floor(bhash)
    ey = np.minimum(ry, 1.0 - ry)
    ex = np.minimum(rx, 1.0 - rx)
    mortar = np.clip(np.minimum(ey * 8.5, ex * 7.0), 0.0, 1.0)
    grain = fbm(u * 2.5 + brnd * 0.25, v * 2.5, seed=1.7)
    fine = fbm(u * 9.0, v * 9.0, seed=4.2)
    stone_h = mortar * (0.62 + 0.28 * grain + 0.10 * fine)
    sval = (0.30 + 0.16 * brnd + 0.10 * grain) * (0.35 + 0.65 * mortar)
    moss = np.clip((fbm(u * 2.0, v * 2.0, seed=9.1) - 0.52) * 2.4, 0.0, 1.0) * (0.30 + 0.70 * (1.0 - mortar))
    stone_rgb = np.zeros((res, res, 3), dtype=np.float32)
    stone_rgb[..., 0] = sval * 0.96 + moss * 0.04
    stone_rgb[..., 1] = sval * 0.97 + moss * 0.10
    stone_rgb[..., 2] = sval * 0.85 + moss * 0.02
    stone_rough = np.clip(0.92 - 0.14 * mortar - 0.06 * grain, 0.68, 0.96)
    add_tex("ishigaki", stone_rgb, stone_h, stone_rough, norm_strength=4.2)

    # 2. Carved Grey Granite Coping / Quoins / Threshold Flagstones
    g_rows = 4
    g_cols = 3
    gr_f = v * g_rows
    gr_i = np.floor(gr_f)
    gc_f = (u + (gr_i % 2) * 0.5) * g_cols
    gc_i = np.floor(gc_f)
    g_ey = np.minimum(gr_f - gr_i, 1.0 - (gr_f - gr_i))
    g_ex = np.minimum(gc_f - gc_i, 1.0 - (gc_f - gc_i))
    g_seam = np.clip(np.minimum(g_ey * 10.0, g_ex * 8.0), 0.0, 1.0)
    g_grain = fbm(u * 5.0, v * 5.0, seed=3.3)
    g_speck = fbm(u * 16.0, v * 16.0, seed=8.7)
    g_h = g_seam * (0.55 * g_grain + 0.45 * g_speck)
    g_val = (0.37 + 0.11 * g_grain + 0.05 * (g_speck - 0.5)) * (0.55 + 0.45 * g_seam)
    granite_rgb = np.zeros((res, res, 3), dtype=np.float32)
    granite_rgb[..., 0] = g_val * 0.98
    granite_rgb[..., 1] = g_val * 0.99
    granite_rgb[..., 2] = g_val * 1.02
    granite_rough = 0.74 + 0.14 * (1.0 - g_grain)
    add_tex("granite", granite_rgb, g_h, granite_rough, norm_strength=2.6)

    # 3. White Shikkui Lime Plaster (warm aged ivory-cream matching bldg_jp_wall)
    plaster_n = fbm(u * 2.2, v * 2.2, seed=5.5)
    plaster_f = fbm(u * 10.0, v * 10.0, seed=11.1)
    p_h = 0.65 * plaster_n + 0.35 * plaster_f
    p_val = 0.85 + 0.08 * plaster_n + 0.03 * (plaster_f - 0.5)
    plaster_rgb = np.zeros((res, res, 3), dtype=np.float32)
    plaster_rgb[..., 0] = p_val * 1.00
    plaster_rgb[..., 1] = p_val * 0.96
    plaster_rgb[..., 2] = p_val * 0.87
    plaster_rough = 0.84 + 0.10 * plaster_f
    add_tex("shikkui", plaster_rgb, p_h, plaster_rough, norm_strength=1.4)

    # 4. Aged Dark Cedar / Cypress Timber (planks & beams)
    planks = 6.0
    pf = u * planks
    pi = np.floor(pf)
    pr = pf - pi
    seam = np.clip(np.minimum(pr, 1.0 - pr) * 20.0, 0.0, 1.0)
    prnd = np.sin(pi * 23.17) * 0.5 + 0.5
    wood_grain = np.sin(u * 2 * math.pi * 28.0 + np.sin(v * 2 * math.pi * 2.0 + prnd * 5.0) * 2.2) * 0.5 + 0.5
    wood_fbm = fbm(u * 3.0, v * 1.5, seed=6.8)
    wood_h = seam * (0.52 + 0.34 * wood_grain + 0.14 * wood_fbm)
    wval = (0.16 + 0.09 * wood_grain + 0.04 * prnd + 0.04 * wood_fbm) * (0.45 + 0.55 * seam)
    cedar_rgb = np.zeros((res, res, 3), dtype=np.float32)
    cedar_rgb[..., 0] = wval * 1.24
    cedar_rgb[..., 1] = wval * 0.88
    cedar_rgb[..., 2] = wval * 0.62
    cedar_rough = np.clip(0.84 - 0.14 * wood_grain, 0.60, 0.90)
    add_tex("dark_cedar", cedar_rgb, wood_h, cedar_rough, norm_strength=2.8)

    # 5. Vermilion Lacquer Trim
    brush = fbm(u * 2.0, v * 7.0, seed=12.4)
    verm_rgb = np.zeros((res, res, 3), dtype=np.float32)
    verm_rgb[..., 0] = 0.68 + 0.14 * brush
    verm_rgb[..., 1] = 0.10 + 0.04 * brush
    verm_rgb[..., 2] = 0.07 + 0.02 * brush
    verm_rough = 0.28 + 0.12 * (1.0 - brush)
    add_tex("vermilion", verm_rgb, brush * 0.25, verm_rough, norm_strength=1.1)

    # 6. Black Kawara Ceramic Roof Tiles
    tcols = 10.0
    trows = 8.0
    tu = (u * tcols) % 1.0
    tv = (v * trows) % 1.0
    rib = np.sin(tu * math.pi) ** 0.72
    overlap = np.clip(tv * 5.5, 0.0, 1.0)
    rnoise = fbm(u * 3.5, v * 3.5, seed=14.9)
    roof_h = rib * (0.45 + 0.55 * overlap) + 0.06 * rnoise
    rval = (0.095 + 0.065 * rib + 0.025 * rnoise) * (0.58 + 0.42 * overlap)
    kawara_rgb = np.zeros((res, res, 3), dtype=np.float32)
    kawara_rgb[..., 0] = rval * 0.94
    kawara_rgb[..., 1] = rval * 0.97
    kawara_rgb[..., 2] = rval * 1.06
    kawara_rough = np.clip(0.56 - 0.16 * rib, 0.34, 0.66)
    add_tex("kawara", kawara_rgb, roof_h, kawara_rough, norm_strength=3.8)

    # 7. Forged Blackened Iron (straps, rivets, hinge pins)
    in_fbm = fbm(u * 7.0, v * 7.0, seed=18.2)
    iron_rgb = np.zeros((res, res, 3), dtype=np.float32)
    ival = 0.10 + 0.06 * in_fbm
    iron_rgb[..., 0] = ival * 1.00
    iron_rgb[..., 1] = ival * 1.01
    iron_rgb[..., 2] = ival * 1.07
    iron_rough = 0.34 + 0.18 * (1.0 - in_fbm)
    add_tex("black_iron", iron_rgb, in_fbm * 0.55, iron_rough, norm_strength=2.2)

    # 8. Cast Bronze / Burnished Gold (ring knockers, escutcheons, shachihoko)
    b_fbm = fbm(u * 6.0, v * 6.0, seed=21.6)
    bronze_rgb = np.zeros((res, res, 3), dtype=np.float32)
    bronze_rgb[..., 0] = 0.78 + 0.16 * b_fbm
    bronze_rgb[..., 1] = 0.56 + 0.15 * b_fbm
    bronze_rgb[..., 2] = 0.18 + 0.08 * b_fbm
    bronze_rough = 0.22 + 0.14 * (1.0 - b_fbm)
    add_tex("bronze_gold", bronze_rgb, b_fbm * 0.35, bronze_rough, norm_strength=1.5)

    # 9. Chochin Paper Lantern (KG_ChochinGlow)
    cream = np.array([1.00, 0.88, 0.64], dtype=np.float32)
    verm = np.array([0.82, 0.12, 0.07], dtype=np.float32)
    edge_band = np.clip((np.abs(v - 0.5) - 0.16) / 0.11, 0.0, 1.0)
    pfib = 0.93 + 0.07 * np.sin(u * 2 * math.pi * 16.0) * np.cos(v * 2 * math.pi * 14.0)
    cho = (cream * (1.0 - edge_band[..., None]) + verm * edge_band[..., None]) * pfib[..., None]
    ribs = np.abs(np.sin(v * math.pi * 14.0))
    cho *= np.where(ribs < 0.13, 0.45, 1.0)[..., None]
    dist_c = np.hypot((u - 0.5) * 2.0, (v - 0.5) * 2.0)
    crest = (dist_c < 0.16) & (dist_c > 0.10)
    cho[crest] = np.array([0.92, 0.68, 0.18], dtype=np.float32)
    cho_h = 0.6 + 0.4 * ribs
    cho_rough = np.full((res, res), 0.55, dtype=np.float32)
    add_tex("chochin", cho, cho_h, cho_rough, norm_strength=1.5)

    return paths


# ---------------------------------------------------------------------------
# Material Builder
# ---------------------------------------------------------------------------

def _load_img(path: Path, colorspace: str = "sRGB"):
    img = bpy.data.images.load(str(path), check_existing=True)
    img.colorspace_settings.name = colorspace
    return img


def build_gate_material(
    name: str,
    tex_entry: dict[str, Path],
    metallic: float = 0.0,
    emissive_from_base: bool = False,
    emissive_strength: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat["is_player_color"] = False
    mat["is_foliage"] = False

    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (600, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.name = "Principled BSDF"
    bsdf.location = (280, 0)
    bsdf.inputs["Metallic"].default_value = metallic
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    uv0 = nt.nodes.new("ShaderNodeUVMap")
    uv0.uv_map = "UVMap"
    uv0.location = (-600, 120)

    tex_base = nt.nodes.new("ShaderNodeTexImage")
    tex_base.name = "BaseTex"
    tex_base.image = _load_img(tex_entry["base"], "sRGB")
    tex_base.location = (-320, 260)
    nt.links.new(uv0.outputs["UV"], tex_base.inputs["Vector"])
    nt.links.new(tex_base.outputs["Color"], bsdf.inputs["Base Color"])

    if "norm" in tex_entry:
        tex_norm = nt.nodes.new("ShaderNodeTexImage")
        tex_norm.name = "NormalTex"
        tex_norm.image = _load_img(tex_entry["norm"], "Non-Color")
        tex_norm.location = (-320, -40)
        norm_node = nt.nodes.new("ShaderNodeNormalMap")
        norm_node.uv_map = "UVMap"
        norm_node.location = (-20, -40)
        nt.links.new(uv0.outputs["UV"], tex_norm.inputs["Vector"])
        nt.links.new(tex_norm.outputs["Color"], norm_node.inputs["Color"])
        nt.links.new(norm_node.outputs["Normal"], bsdf.inputs["Normal"])

    if "rough" in tex_entry:
        tex_rough = nt.nodes.new("ShaderNodeTexImage")
        tex_rough.name = "RoughTex"
        tex_rough.image = _load_img(tex_entry["rough"], "Non-Color")
        tex_rough.location = (-320, -320)
        nt.links.new(uv0.outputs["UV"], tex_rough.inputs["Vector"])
        nt.links.new(tex_rough.outputs["Color"], bsdf.inputs["Roughness"])

    if emissive_from_base and emissive_strength > 0.0:
        nt.links.new(tex_base.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emissive_strength

    return mat


def _make_gate_materials(tx: dict[str, dict[str, Path]]) -> dict[str, bpy.types.Material]:
    return {
        "ishigaki": build_gate_material("JP_Gate_Ishigaki", tx["ishigaki"], metallic=0.0),
        "granite": build_gate_material("JP_Gate_Granite", tx["granite"], metallic=0.0),
        "shikkui": build_gate_material("JP_Gate_Shikkui", tx["shikkui"], metallic=0.0),
        "cedar": build_gate_material("JP_Gate_DarkCedar", tx["dark_cedar"], metallic=0.0),
        "verm": build_gate_material("JP_Gate_Vermilion", tx["vermilion"], metallic=0.04),
        "kawara": build_gate_material("JP_Gate_Kawara", tx["kawara"], metallic=0.06),
        "iron": build_gate_material("JP_Gate_BlackIron", tx["black_iron"], metallic=0.84),
        "bronze": build_gate_material("JP_Gate_BronzeGold", tx["bronze_gold"], metallic=0.88),
        "chochin": build_gate_material(
            "KG_ChochinGlow",
            tx["chochin"],
            metallic=0.0,
            emissive_from_base=True,
            emissive_strength=1.75,
        ),
    }


# ---------------------------------------------------------------------------
# BMesh Low-Poly Geometry Helpers (No modulo UV wrap seams!)
# ---------------------------------------------------------------------------

def _ensure_uvmap(bm: bmesh.types.BMesh):
    return bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")


def _assign_uv_and_mat(
    bm: bmesh.types.BMesh,
    faces: list[bmesh.types.BMFace],
    mat_idx: int,
    scale: float = 0.55,
) -> None:
    """Assign continuous world-space planar UVs (relying on glTF REPEAT, zero seam wrapping!)."""
    uv_layer = _ensure_uvmap(bm)
    for f in faces:
        f.material_index = mat_idx
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay and ax >= az:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)


def _add_box(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    mat_idx: int,
    bevel: float = 0.0,
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
    uv_scale: float = 0.55,
) -> list[bmesh.types.BMFace]:
    before_f = set(bm.faces)
    before_v = set(bm.verts)
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    bmesh.ops.scale(bm, vec=size, verts=verts)
    if bevel > 0.0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES")
    new_v = [v for v in bm.verts if v not in before_v]
    if rot_euler != (0.0, 0.0, 0.0):
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Euler(rot_euler, "XYZ").to_matrix(), verts=new_v)
    bmesh.ops.translate(bm, vec=center, verts=new_v)
    new_f = [f for f in bm.faces if f not in before_f]
    bmesh.ops.recalc_face_normals(bm, faces=new_f)
    _assign_uv_and_mat(bm, new_f, mat_idx, scale=uv_scale)
    return new_f


def _add_tapered_prism(
    bm: bmesh.types.BMesh,
    center_xy: tuple[float, float],
    z0: float,
    z1: float,
    bx0: float,
    bx1: float,
    by0: float,
    by1: float,
    tx0: float,
    tx1: float,
    ty0: float,
    ty1: float,
    mat_idx: int,
    uv_scale: float = 0.65,
) -> list[bmesh.types.BMFace]:
    """Create a battered trapezoidal stone block / bastion volume."""
    cx, cy = center_xy
    pts = [
        (cx + bx0, cy + by0, z0),
        (cx + bx1, cy + by0, z0),
        (cx + bx1, cy + by1, z0),
        (cx + bx0, cy + by1, z0),
        (cx + tx0, cy + ty0, z1),
        (cx + tx1, cy + ty0, z1),
        (cx + tx1, cy + ty1, z1),
        (cx + tx0, cy + ty1, z1),
    ]
    vs = [bm.verts.new(p) for p in pts]
    quads = [
        (0, 3, 2, 1),
        (4, 5, 6, 7),
        (0, 1, 5, 4),
        (1, 2, 6, 5),
        (2, 3, 7, 6),
        (3, 0, 4, 7),
    ]
    new_f = [bm.faces.new([vs[i] for i in q]) for q in quads]
    bmesh.ops.recalc_face_normals(bm, faces=new_f)
    _assign_uv_and_mat(bm, new_f, mat_idx, scale=uv_scale)
    return new_f


def _add_cyl(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    r1: float,
    r2: float,
    depth: float,
    mat_idx: int,
    segs: int = 8,
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
    uv_scale: float = 0.65,
    smooth: bool = False,
) -> list[bmesh.types.BMFace]:
    before_f = set(bm.faces)
    res = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth
    )
    verts = res["verts"]
    if rot_euler != (0.0, 0.0, 0.0):
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Euler(rot_euler, "XYZ").to_matrix(), verts=verts)
    bmesh.ops.translate(bm, vec=center, verts=verts)
    new_f = [f for f in bm.faces if f not in before_f]
    bmesh.ops.recalc_face_normals(bm, faces=new_f)
    for f in new_f:
        f.smooth = smooth
    _assign_uv_and_mat(bm, new_f, mat_idx, scale=uv_scale)
    return new_f


def _add_ring_torus(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    major_r: float,
    minor_r: float,
    mat_idx: int,
    major_segs: int = 8,
    minor_segs: int = 5,
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> list[bmesh.types.BMFace]:
    rings: list[list[bmesh.types.BMVert]] = []
    rmat = Euler(rot_euler, "XYZ").to_matrix()
    cvec = Vector(center)
    for i in range(major_segs):
        phi = (2.0 * math.pi * i) / major_segs
        cp, sp = math.cos(phi), math.sin(phi)
        ring: list[bmesh.types.BMVert] = []
        for j in range(minor_segs):
            th = (2.0 * math.pi * j) / minor_segs
            r = major_r + minor_r * math.cos(th)
            x = r * cp
            y = minor_r * math.sin(th)
            z = r * sp
            p = cvec + (rmat @ Vector((x, y, z)))
            ring.append(bm.verts.new(p))
        rings.append(ring)
    new_f = []
    for i in range(major_segs):
        ni = (i + 1) % major_segs
        for j in range(minor_segs):
            nj = (j + 1) % minor_segs
            new_f.append(bm.faces.new([rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]]))
    bmesh.ops.recalc_face_normals(bm, faces=new_f)
    for f in new_f:
        f.smooth = True
    _assign_uv_and_mat(bm, new_f, mat_idx, scale=1.2)
    return new_f


def _add_rivet(
    bm: bmesh.types.BMesh,
    pos: tuple[float, float, float],
    normal_y: float,
    mat_idx: int,
    radius: float = 0.028,
    height: float = 0.022,
) -> list[bmesh.types.BMFace]:
    """Low-poly 4-sided forged iron dome rivet (8 tris)."""
    px, py, pz = pos
    rot_x = math.pi * 0.5 if normal_y < 0 else -math.pi * 0.5
    return _add_cyl(
        bm,
        (px, py + normal_y * height * 0.45, pz),
        radius,
        radius * 0.25,
        height,
        mat_idx,
        segs=4,
        rot_euler=(rot_x, 0.0, math.pi * 0.25),
        uv_scale=2.0,
        smooth=False,
    )


def _add_chochin_lantern(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    mat_chochin: int,
    mat_cedar: int,
    mat_iron: int,
    radius: float = 0.175,
    height: float = 0.42,
) -> None:
    """Build a glowing paper chochin lantern with top/bottom dark collars & iron bail."""
    cx, cy, cz = center
    uv_layer = _ensure_uvmap(bm)
    rings_n = 5
    segs = 8
    v_rings: list[list[bmesh.types.BMVert]] = []
    for ri in range(rings_n + 1):
        t = ri / float(rings_n)
        z = cz + (t - 0.5) * height
        r = radius * (0.58 + 0.42 * math.sin(t * math.pi))
        ring = []
        for si in range(segs):
            ang = (2.0 * math.pi * si) / segs
            ring.append(bm.verts.new((cx + r * math.cos(ang), cy + r * math.sin(ang), z)))
        v_rings.append(ring)

    body_faces = []
    for ri in range(rings_n):
        t0 = ri / float(rings_n)
        t1 = (ri + 1) / float(rings_n)
        for si in range(segs):
            nsi = (si + 1) % segs
            f = bm.faces.new([v_rings[ri][si], v_rings[ri][nsi], v_rings[ri + 1][nsi], v_rings[ri + 1][si]])
            f.material_index = mat_chochin
            f.smooth = True
            u0 = si / float(segs)
            u1 = (si + 1) / float(segs)
            f.loops[0][uv_layer].uv = (u0, t0)
            f.loops[1][uv_layer].uv = (u1, t0)
            f.loops[2][uv_layer].uv = (u1, t1)
            f.loops[3][uv_layer].uv = (u0, t1)
            body_faces.append(f)
    bmesh.ops.recalc_face_normals(bm, faces=body_faces)

    _add_cyl(bm, (cx, cy, cz + height * 0.5 + 0.02), radius * 0.64, radius * 0.56, 0.05, mat_cedar, segs=8)
    _add_cyl(bm, (cx, cy, cz - height * 0.5 - 0.02), radius * 0.56, radius * 0.62, 0.05, mat_cedar, segs=8)
    _add_cyl(bm, (cx, cy, cz + height * 0.5 + 0.14), 0.014, 0.014, 0.22, mat_iron, segs=4)


def _add_curved_roof_tier(
    bm: bmesh.types.BMesh,
    x_half_top: float,
    x_half_eave: float,
    y_half_eave: float,
    z_eave: float,
    z_ridge: float,
    thickness: float,
    mat_kawara: int,
    mat_cedar: int,
    nx: int = 10,
    ny: int = 5,
    eave_upturn: float = 0.22,
    concavity: float = 0.16,
    cap_x_sides: bool = False,
) -> None:
    """Build a curved Japanese irimoya roof shell with upturned corners & clean soffit."""
    uv_layer = _ensure_uvmap(bm)

    def roof_z(tx: float, ty: float) -> float:
        slope = 1.0 - ty
        base_z = z_eave + (z_ridge - z_eave) * (slope ** 1.30) - concavity * math.sin(ty * math.pi)
        corner = (abs(tx) ** 2.2) * (ty ** 1.6) * eave_upturn
        return base_z + corner

    def roof_xy(tx: float, ty: float, side_y: float) -> tuple[float, float]:
        xh = x_half_top + (x_half_eave - x_half_top) * ty
        return tx * xh, side_y * ty * y_half_eave

    for side_y in (-1.0, 1.0):
        top_grid: list[list[bmesh.types.BMVert]] = []
        bot_grid: list[list[bmesh.types.BMVert]] = []
        for iy in range(ny + 1):
            ty = iy / float(ny)
            row_t: list[bmesh.types.BMVert] = []
            row_b: list[bmesh.types.BMVert] = []
            for ix in range(nx + 1):
                tx = (ix / float(nx)) * 2.0 - 1.0
                px, py = roof_xy(tx, ty, side_y)
                pz = roof_z(tx, ty)
                row_t.append(bm.verts.new((px, py, pz)))
                row_b.append(bm.verts.new((px, py, pz - thickness)))
            top_grid.append(row_t)
            bot_grid.append(row_b)

        top_faces = []
        bot_faces = []
        for iy in range(ny):
            v0 = (iy / float(ny)) * 1.4
            v1 = ((iy + 1) / float(ny)) * 1.4
            for ix in range(nx):
                u0 = (ix / float(nx)) * 2.8
                u1 = ((ix + 1) / float(nx)) * 2.8
                ft = bm.faces.new([
                    top_grid[iy][ix],
                    top_grid[iy][ix + 1],
                    top_grid[iy + 1][ix + 1],
                    top_grid[iy + 1][ix],
                ])
                ft.material_index = mat_kawara
                ft.smooth = True
                ft.loops[0][uv_layer].uv = (u0, v0)
                ft.loops[1][uv_layer].uv = (u1, v0)
                ft.loops[2][uv_layer].uv = (u1, v1)
                ft.loops[3][uv_layer].uv = (u0, v1)
                top_faces.append(ft)

                fb = bm.faces.new([
                    bot_grid[iy][ix],
                    bot_grid[iy + 1][ix],
                    bot_grid[iy + 1][ix + 1],
                    bot_grid[iy][ix + 1],
                ])
                fb.material_index = mat_cedar
                bot_faces.append(fb)

        skirt_faces = []
        for ix in range(nx):
            skirt_faces.append(bm.faces.new([
                top_grid[ny][ix],
                top_grid[ny][ix + 1],
                bot_grid[ny][ix + 1],
                bot_grid[ny][ix],
            ]))
        for iy in range(ny):
            skirt_faces.append(bm.faces.new([
                top_grid[iy][0],
                top_grid[iy + 1][0],
                bot_grid[iy + 1][0],
                bot_grid[iy][0],
            ]))
            skirt_faces.append(bm.faces.new([
                top_grid[iy][nx],
                bot_grid[iy][nx],
                bot_grid[iy + 1][nx],
                top_grid[iy + 1][nx],
            ]))

        all_f = top_faces + bot_faces + skirt_faces
        bmesh.ops.recalc_face_normals(bm, faces=all_f)
        _assign_uv_and_mat(bm, bot_faces + skirt_faces, mat_cedar, scale=0.65)

    # Optional sloped Kawara side-hip cheeks on -X and +X (used for lower skirt roof)
    if cap_x_sides:
        for sx in (-1.0, 1.0):
            pts = [
                (sx * x_half_top, -y_half_eave * 0.72, z_ridge),
                (sx * x_half_top, y_half_eave * 0.72, z_ridge),
                (sx * x_half_eave, y_half_eave, z_eave + eave_upturn * 0.5),
                (sx * x_half_eave, -y_half_eave, z_eave + eave_upturn * 0.5),
            ]
            vs_t = [bm.verts.new(p) for p in pts]
            vs_b = [bm.verts.new((p[0], p[1], p[2] - thickness)) for p in pts]
            ft = bm.faces.new(vs_t if sx > 0 else list(reversed(vs_t)))
            fb = bm.faces.new(list(reversed(vs_b)) if sx > 0 else vs_b)
            skirts = []
            for k in range(4):
                nk = (k + 1) % 4
                skirts.append(bm.faces.new([vs_t[k], vs_t[nk], vs_b[nk], vs_b[k]]))
            bmesh.ops.recalc_face_normals(bm, faces=[ft, fb] + skirts)
            _assign_uv_and_mat(bm, [ft], mat_kawara, scale=0.95)
            _assign_uv_and_mat(bm, [fb] + skirts, mat_cedar, scale=0.65)


# ---------------------------------------------------------------------------
# Main Gatehouse Builder
# ---------------------------------------------------------------------------

def _finalize_bm_object(bm: bmesh.types.BMesh, name: str, mat_list: list[bpy.types.Material]) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for uv in list(mesh.uv_layers):
        if uv.name != "UVMap":
            uv.name = "UVMap"
    for mat in mat_list:
        mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build_gate_structure(mat_list: list[bpy.types.Material], m_idx: dict[str, int]) -> bpy.types.Object:
    """Build the complete static Yagura-mon gatehouse structure grounded at Z=0."""
    bm = bmesh.new()
    _ensure_uvmap(bm)

    # -----------------------------------------------------------------------
    # 1. Ground Threshold Paving & Flanking Battered Ishigaki Bastions (Z=0..2.38m)
    # -----------------------------------------------------------------------
    _add_box(bm, (0.0, 0.0, 0.018), (3.34, 2.74, 0.036), m_idx["granite"], bevel=0.0, uv_scale=0.65)

    for sx in (-1.0, 1.0):
        bx_in = 1.62 if sx > 0 else -3.08
        bx_out = 3.08 if sx > 0 else -1.62
        tx_in = 1.62 if sx > 0 else -2.86
        tx_out = 2.86 if sx > 0 else -1.62
        _add_tapered_prism(
            bm,
            (0.0, 0.0),
            0.0,
            2.26,
            bx_in,
            bx_out,
            -1.40,
            1.40,
            tx_in,
            tx_out,
            -1.24,
            1.24,
            m_idx["ishigaki"],
            uv_scale=0.68,
        )

        # Alternating granite corner quoins (sangi-zumi) on outer bastion corners
        for qi in range(5):
            qz = 0.22 + qi * 0.44
            t_q = qz / 2.26
            qx_edge = sx * (3.06 - 0.22 * t_q)
            qy_edge = 1.38 - 0.16 * t_q
            long_x = 0.48 if (qi % 2 == 0) else 0.30
            long_y = 0.30 if (qi % 2 == 0) else 0.48
            for sy in (-1.0, 1.0):
                _add_box(
                    bm,
                    (qx_edge - sx * (long_x * 0.45), sy * (qy_edge - long_y * 0.45), qz),
                    (long_x, long_y, 0.36),
                    m_idx["granite"],
                    bevel=0.015,
                    uv_scale=0.72,
                )

        # Carved granite coping slab (kasagi-ishi) at Z=2.26..2.42m
        _add_box(bm, (sx * 2.24, 0.0, 2.34), (1.36, 2.62, 0.16), m_idx["granite"], bevel=0.02, uv_scale=0.65)

        # Granite base plinths (soseki) for upper bastion posts
        for sy in (-1.06, 1.06):
            _add_box(bm, (sx * 1.72, sy, 2.47), (0.30, 0.30, 0.10), m_idx["granite"], bevel=0.0, uv_scale=0.7)
            _add_box(bm, (sx * 2.74, sy, 2.47), (0.30, 0.30, 0.10), m_idx["granite"], bevel=0.0, uv_scale=0.7)

        # Inner gatepost granite foundation blocks (clear of door swing at x=±1.69)
        _add_box(bm, (sx * 1.69, 0.0, 0.10), (0.28, 0.42, 0.20), m_idx["granite"], bevel=0.0, uv_scale=0.7)

    # -----------------------------------------------------------------------
    # 2. Heavy Cypress Timber Gate Frame, Lintels & Lower Skirt Eaves (Z=0.18..4.05m)
    # -----------------------------------------------------------------------
    for sx in (-1.0, 1.0):
        # Main archway kagami-bashira timber pillar (at x=±1.69, y=0)
        _add_box(bm, (sx * 1.69, 0.0, 1.85), (0.22, 0.32, 3.34), m_idx["cedar"], bevel=0.015, uv_scale=0.6)
        # Flanking buttress posts & upper bastion gallery posts
        for sy in (-1.06, 1.06):
            _add_box(bm, (sx * 1.70, sy, 1.32), (0.16, 0.18, 2.26), m_idx["cedar"], bevel=0.0, uv_scale=0.6)
            _add_box(bm, (sx * 1.72, sy, 3.08), (0.20, 0.20, 1.16), m_idx["cedar"], bevel=0.0, uv_scale=0.6)
            _add_box(bm, (sx * 2.74, sy, 3.08), (0.20, 0.20, 1.16), m_idx["cedar"], bevel=0.0, uv_scale=0.6)

        # Bastion parapet shikkui plaster infill & dark timber rails (Z=2.44..3.54m)
        _add_box(bm, (sx * 2.23, 0.0, 2.98), (1.02, 2.12, 1.06), m_idx["shikkui"], bevel=0.0, uv_scale=0.45)
        for sy in (-1.06, 1.06):
            _add_box(bm, (sx * 2.23, sy, 2.86), (1.14, 0.22, 0.12), m_idx["cedar"], bevel=0.0)
            _add_box(bm, (sx * 2.23, sy, 3.50), (1.20, 0.24, 0.16), m_idx["cedar"], bevel=0.0)
        # Outer & inner side timber tie-beams at x=±2.74 and x=±1.72
        _add_box(bm, (sx * 2.74, 0.0, 2.86), (0.22, 2.22, 0.12), m_idx["cedar"], bevel=0.0)
        _add_box(bm, (sx * 2.74, 0.0, 3.50), (0.24, 2.28, 0.16), m_idx["cedar"], bevel=0.0)
        _add_box(bm, (sx * 1.71, 0.0, 2.86), (0.14, 2.18, 0.12), m_idx["cedar"], bevel=0.0)
        _add_box(bm, (sx * 1.71, 0.0, 3.50), (0.18, 2.22, 0.16), m_idx["cedar"], bevel=0.0)

    # Central heavy cypress archway lintel (kabuki) over doors (y=0)
    _add_box(bm, (0.0, 0.0, 3.34), (6.08, 0.44, 0.34), m_idx["cedar"], bevel=0.02, uv_scale=0.55)
    # Front & Back outer archway lintel beams (flush with gallery face y=±1.06 so hengaku mounts solidly!)
    for sy in (-1.06, 1.06):
        _add_box(bm, (0.0, sy, 3.44), (3.56, 0.22, 0.26), m_idx["cedar"], bevel=0.0, uv_scale=0.6)
        _add_box(bm, (0.0, sy * 1.06, 3.44), (3.30, 0.08, 0.14), m_idx["verm"], bevel=0.0, uv_scale=0.6)
        # Sculpted hengaku crest plaque mounted directly onto front/back archway lintel beam
        _add_box(bm, (0.0, sy * 1.11, 3.36), (1.14, 0.10, 0.46), m_idx["cedar"], bevel=0.012, uv_scale=0.7)
        _add_box(bm, (0.0, sy * 1.14, 3.36), (0.96, 0.05, 0.32), m_idx["verm"], bevel=0.0, uv_scale=0.8)
        _add_box(bm, (0.0, sy * 1.16, 3.36), (0.26, 0.04, 0.20), m_idx["bronze"], bevel=0.0, uv_scale=1.0)

    # Gallery deck timber soffit slab (Z=3.56..3.72m)
    _add_box(bm, (0.0, 0.0, 3.64), (5.84, 2.24, 0.18), m_idx["cedar"], bevel=0.0)

    # Protruding carved vermilion kibana beam tips on outer flanks
    for sx in (-1.0, 1.0):
        _add_box(bm, (sx * 3.06, 0.0, 3.34), (0.16, 0.36, 0.24), m_idx["verm"], bevel=0.015)

    # Stepped masugumi timber brackets tucked cleanly UNDER lower eave skirt (Z=3.66..3.80m)
    for bx in (-2.60, -1.72, -0.86, 0.0, 0.86, 1.72, 2.60):
        for sy in (-1.14, 1.14):
            _add_box(bm, (bx, sy, 3.68), (0.24, 0.24, 0.10), m_idx["cedar"], bevel=0.0)
            _add_box(bm, (bx, sy * 1.05, 3.77), (0.34, 0.36, 0.08), m_idx["verm"], bevel=0.0)

    # Lower tiered kawara eave skirts (hisashi) starting at z_eave=3.86m (cleanly above brackets!)
    _add_curved_roof_tier(
        bm,
        x_half_top=2.76,
        x_half_eave=3.12,
        y_half_eave=1.58,
        z_eave=3.86,
        z_ridge=4.18,
        thickness=0.08,
        mat_kawara=m_idx["kawara"],
        mat_cedar=m_idx["cedar"],
        nx=6,
        ny=3,
        eave_upturn=0.09,
        concavity=0.04,
        cap_x_sides=True,
    )

    # -----------------------------------------------------------------------
    # 3. Upper White Shikkui Plaster Watch-Gallery (Yagura-mon, Z=4.06..5.06m)
    # -----------------------------------------------------------------------
    _add_box(bm, (0.0, 0.0, 4.54), (5.36, 2.16, 0.98), m_idx["shikkui"], bevel=0.0, uv_scale=0.45)

    for sx in (-2.68, -1.68, -0.56, 0.56, 1.68, 2.68):
        for sy in (-1.10, 1.10):
            _add_box(bm, (sx, sy, 4.54), (0.14, 0.14, 1.02), m_idx["cedar"], bevel=0.0)
    for sy in (-1.10, 1.10):
        _add_box(bm, (0.0, sy, 4.10), (5.52, 0.16, 0.12), m_idx["cedar"], bevel=0.0)
        _add_box(bm, (0.0, sy, 5.00), (5.56, 0.18, 0.14), m_idx["cedar"], bevel=0.0)
    for sx in (-2.68, 2.68):
        _add_box(bm, (sx, 0.0, 4.10), (0.16, 2.30, 0.12), m_idx["cedar"], bevel=0.0)
        _add_box(bm, (sx, 0.0, 5.00), (0.18, 2.34, 0.14), m_idx["cedar"], bevel=0.0)
        _add_box(bm, (sx, 0.0, 4.54), (0.14, 0.14, 1.02), m_idx["cedar"], bevel=0.0)

    # Front & Back barred lattice windows (renji-mado) + arrow slits (sama)
    for sy in (-1.10, 1.10):
        for wx in (-1.12, 0.0, 1.12):
            _add_box(bm, (wx, sy * 1.005, 4.56), (0.76, 0.05, 0.50), m_idx["cedar"], bevel=0.0)
            # Matte dark charcoal recess so cedar lattice bars pop crisply
            _add_box(bm, (wx, sy * 1.015, 4.56), (0.64, 0.03, 0.38), m_idx["kawara"], bevel=0.0)
            for bi in (-1.5, -0.5, 0.5, 1.5):
                _add_box(bm, (wx + bi * 0.145, sy * 1.032, 4.56), (0.045, 0.04, 0.40), m_idx["cedar"], bevel=0.0)
        for ax in (-2.18, 2.18):
            _add_box(bm, (ax, sy * 1.01, 4.56), (0.22, 0.05, 0.42), m_idx["cedar"], bevel=0.0)
            _add_box(bm, (ax, sy * 1.022, 4.56), (0.10, 0.04, 0.30), m_idx["kawara"], bevel=0.0)

    # End gable arrow slits on Left & Right walls
    for sx in (-2.69, 2.69):
        for ay in (-0.54, 0.54):
            _add_box(bm, (sx, ay, 4.56), (0.05, 0.22, 0.40), m_idx["cedar"], bevel=0.0)
            _add_box(bm, (sx * 1.006, ay, 4.56), (0.04, 0.10, 0.28), m_idx["kawara"], bevel=0.0)

    # Upper masugumi bracket row cleanly tucked UNDER main roof eaves (Z=4.98..5.10m, roof eave at 5.14m!)
    for bx in (-2.68, -1.78, -0.89, 0.0, 0.89, 1.78, 2.68):
        for sy in (-1.12, 1.12):
            _add_box(bm, (bx, sy, 5.02), (0.24, 0.26, 0.09), m_idx["verm"], bevel=0.0)
            _add_box(bm, (bx, sy * 1.05, 5.09), (0.34, 0.38, 0.08), m_idx["cedar"], bevel=0.0)

    # -----------------------------------------------------------------------
    # 4. Sweeping Concave Kawara Irimoya Roof & Golden Shachihoko (Z=5.10..6.42m)
    # -----------------------------------------------------------------------
    _add_curved_roof_tier(
        bm,
        x_half_top=2.30,
        x_half_eave=3.14,
        y_half_eave=1.68,
        z_eave=5.12,
        z_ridge=6.06,
        thickness=0.10,
        mat_kawara=m_idx["kawara"],
        mat_cedar=m_idx["cedar"],
        nx=9,
        ny=4,
        eave_upturn=0.25,
        concavity=0.16,
        cap_x_sides=False,
    )

    # Irimoya hip-roof end skirts sealing the X ends from gable base down to eave tips
    for sx in (-1.0, 1.0):
        pts_t = [
            (sx * 2.30, -1.04, 5.26),
            (sx * 2.30, 1.04, 5.26),
            (sx * 3.14, 1.68, 5.36),
            (sx * 3.14, -1.68, 5.36),
        ]
        vs_t = [bm.verts.new(p) for p in pts_t]
        vs_b = [bm.verts.new((p[0], p[1], p[2] - 0.10)) for p in pts_t]
        ft = bm.faces.new(vs_t if sx > 0 else list(reversed(vs_t)))
        fb = bm.faces.new(list(reversed(vs_b)) if sx > 0 else vs_b)
        skirts = [bm.faces.new([vs_t[k], vs_t[(k + 1) % 4], vs_b[(k + 1) % 4], vs_b[k]]) for k in range(4)]
        bmesh.ops.recalc_face_normals(bm, faces=[ft, fb] + skirts)
        _assign_uv_and_mat(bm, [ft], m_idx["kawara"], scale=0.95)
        _assign_uv_and_mat(bm, [fb] + skirts, m_idx["cedar"], scale=0.65)

    # Triangular shikkui gable walls (tsuma) tucked cleanly under upper irimoya slope
    for sx in (-2.26, 2.26):
        _add_tapered_prism(
            bm,
            (sx, 0.0),
            5.06,
            5.96,
            -0.09,
            0.09,
            -0.98,
            0.98,
            -0.09,
            0.09,
            -0.08,
            0.08,
            m_idx["shikkui"],
            uv_scale=0.55,
        )
        for sy_slope, rot_x in [(-0.52, 0.72), (0.52, -0.72)]:
            _add_box(
                bm,
                (sx + (0.04 if sx > 0 else -0.04), sy_slope, 5.52),
                (0.11, 1.24, 0.11),
                m_idx["cedar"],
                bevel=0.0,
                rot_euler=(rot_x, 0.0, 0.0),
            )
        _add_box(bm, (sx + (0.08 if sx > 0 else -0.08), 0.0, 5.78), (0.07, 0.16, 0.24), m_idx["bronze"], bevel=0.0)

    # Exposed eave rafters (taruki) beneath front/back main eaves (tucked cleanly under soffit)
    for rx in np.linspace(-2.76, 2.76, 9):
        for sy, tilt in [(-1.38, 0.36), (1.38, -0.36)]:
            _add_box(
                bm,
                (float(rx), sy, 5.10),
                (0.06, 0.48, 0.06),
                m_idx["cedar"],
                bevel=0.0,
                rot_euler=(tilt, 0.0, 0.0),
            )

    # Main roof ridge beam (mune) + end onigawara + golden shachihoko finials (Z=6.04..6.42m)
    _add_box(bm, (0.0, 0.0, 6.08), (4.66, 0.26, 0.15), m_idx["kawara"], bevel=0.015)
    _add_box(bm, (0.0, 0.0, 6.19), (4.74, 0.18, 0.11), m_idx["kawara"], bevel=0.0)

    for sx in (-1.0, 1.0):
        _add_box(bm, (sx * 2.38, 0.0, 6.14), (0.14, 0.30, 0.26), m_idx["kawara"], bevel=0.015)
        _add_cyl(
            bm,
            (sx * 2.28, 0.0, 6.28),
            0.085,
            0.042,
            0.22,
            m_idx["bronze"],
            segs=8,
            rot_euler=(0.0, sx * -0.25, 0.0),
            smooth=True,
        )
        _add_box(
            bm,
            (sx * 2.32, 0.0, 6.39),
            (0.11, 0.05, 0.08),
            m_idx["bronze"],
            bevel=0.0,
            rot_euler=(0.0, sx * 0.35, 0.0),
        )

    # -----------------------------------------------------------------------
    # 5. Twin Hanging Glowing Paper Chochin Lanterns (KG_ChochinGlow)
    # -----------------------------------------------------------------------
    # Flanking the front archway cleanly on sculpted wrought-iron & cedar brackets
    for sx in (-1.0, 1.0):
        lx = sx * 1.92
        ly = -1.24
        _add_box(bm, (lx, -1.14, 2.94), (0.06, 0.26, 0.06), m_idx["iron"], bevel=0.0)
        _add_chochin_lantern(bm, (lx, ly, 2.58), m_idx["chochin"], m_idx["cedar"], m_idx["iron"])

    return _finalize_bm_object(bm, "Gate_Structure", mat_list)


def build_gate_door(
    name: str,
    side: int,  # -1 for Left (origin x=-1.55), +1 for Right (origin x=+1.55)
    mat_list: list[bpy.types.Material],
    m_idx: dict[str, int],
) -> bpy.types.Object:
    """Build an individually pivoted heavy iron-studded cedar gate door.

    Origin is placed EXACTLY at the inner jamb hinge (x = side * 1.55, y = 0, z = 0).
    - GateDoor_L (side = -1): extends in local +X from 0 to +1.535m.
      Three.js rotation.y: 0 -> +1.35 rad swings cleanly inward (-Z_gltf / +Y_bl).
    - GateDoor_R (side = +1): extends in local -X from 0 to -1.535m.
      Three.js rotation.y: 0 -> -1.35 rad swings cleanly inward (-Z_gltf / +Y_bl).
    """
    bm = bmesh.new()
    _ensure_uvmap(bm)

    dir_x = -side
    hinge_x = 0.0

    # 1. Heavy forged iron vertical hinge shaft & pintle collars at local (0, 0)
    _add_cyl(bm, (hinge_x, 0.0, 1.58), 0.042, 0.042, 3.08, m_idx["iron"], segs=8, smooth=True)
    for pz in (0.14, 1.56, 2.98):
        _add_cyl(bm, (hinge_x, 0.0, pz), 0.065, 0.065, 0.12, m_idx["iron"], segs=8)

    # 2. Heavy aged cedar door leaf (5 beveled vertical planks + perimeter stiles)
    leaf_w = 1.50
    leaf_cx = dir_x * (0.035 + leaf_w * 0.5)
    _add_box(bm, (leaf_cx, 0.0, 1.56), (leaf_w, 0.11, 2.98), m_idx["cedar"], bevel=0.0, uv_scale=0.65)

    n_planks = 5
    plank_w = leaf_w / n_planks
    for i in range(n_planks):
        px = dir_x * (0.035 + (i + 0.5) * plank_w)
        _add_box(
            bm,
            (px, 0.0, 1.56),
            (plank_w * 0.90, 0.14, 2.90),
            m_idx["cedar"],
            bevel=0.008,
            uv_scale=0.72,
        )

    _add_box(bm, (dir_x * 0.09, 0.0, 1.56), (0.12, 0.16, 3.00), m_idx["cedar"], bevel=0.0)
    _add_box(bm, (dir_x * 1.48, 0.0, 1.56), (0.11, 0.16, 3.00), m_idx["cedar"], bevel=0.0)
    for rz in (0.14, 2.98):
        _add_box(bm, (leaf_cx, 0.0, rz), (leaf_w, 0.16, 0.16), m_idx["cedar"], bevel=0.0)

    if side < 0:
        _add_box(bm, (1.545, -0.075, 1.56), (0.045, 0.04, 2.96), m_idx["cedar"], bevel=0.0)

    # 3. Blackened forged-iron cross-straps + hammered dome rivets
    for sz in (0.56, 1.56, 2.56):
        _add_box(bm, (dir_x * 0.76, 0.0, sz), (1.46, 0.175, 0.13), m_idx["iron"], bevel=0.0, uv_scale=0.8)
        _add_box(bm, (dir_x * 0.05, 0.0, sz), (0.12, 0.185, 0.15), m_idx["iron"], bevel=0.0)
        for ri in range(5):
            rx = dir_x * (0.24 + ri * 0.28)
            for ny in (-1.0, 1.0):
                _add_rivet(bm, (rx, ny * 0.088, sz), ny, m_idx["iron"], radius=0.028, height=0.022)

    for ri in range(4):
        rx = dir_x * (0.30 + ri * 0.31)
        for ny in (-1.0, 1.0):
            _add_rivet(bm, (rx, ny * 0.082, 2.86), ny, m_idx["iron"], radius=0.024, height=0.018)

    # 4. Ornate cast-bronze circular escutcheon plate + hanging ring knocker
    knocker_x = dir_x * 1.24
    knocker_z = 1.38
    for ny in (-1.0, 1.0):
        rot_x = math.pi * 0.5 if ny < 0 else -math.pi * 0.5
        _add_cyl(
            bm,
            (knocker_x, ny * 0.092, knocker_z),
            0.12,
            0.095,
            0.026,
            m_idx["bronze"],
            segs=8,
            rot_euler=(rot_x, 0.0, 0.0),
            smooth=False,
        )
        _add_cyl(
            bm,
            (knocker_x, ny * 0.112, knocker_z),
            0.036,
            0.022,
            0.036,
            m_idx["bronze"],
            segs=8,
            rot_euler=(rot_x, 0.0, 0.0),
            smooth=True,
        )
        _add_ring_torus(
            bm,
            (knocker_x, ny * 0.125, knocker_z - 0.085),
            0.082,
            0.016,
            m_idx["bronze"],
            major_segs=8,
            minor_segs=5,
            rot_euler=(0.0, 0.0, 0.0),
        )

    obj = _finalize_bm_object(bm, name, mat_list)
    obj.location = (side * 1.55, 0.0, 0.0)
    return obj


# ---------------------------------------------------------------------------
# Export, Verification & Dual EEVEE Previews (Closed + Open Doors)
# ---------------------------------------------------------------------------

def render_preview(out_png: Path, cam_yaw_deg: float = 26.0, cam_pitch_deg: float = 17.0, night: bool = False) -> None:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 960
    scene.render.resolution_y = 780
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = str(out_png)

    world = bpy.data.worlds.new("GatePreviewWorld")
    bg = world.node_tree.nodes.get("Background")
    if bg:
        if night:
            bg.inputs["Color"].default_value = (0.05, 0.07, 0.12, 1.0)
            bg.inputs["Strength"].default_value = 0.78
        else:
            bg.inputs["Color"].default_value = (0.20, 0.24, 0.29, 1.0)
            bg.inputs["Strength"].default_value = 0.90
    scene.world = world

    bm_g = bmesh.new()
    bmesh.ops.create_grid(bm_g, x_segments=1, y_segments=1, size=14.0)
    g_mesh = bpy.data.meshes.new("PreviewGround")
    bm_g.to_mesh(g_mesh)
    bm_g.free()
    g_obj = bpy.data.objects.new("PreviewGround", g_mesh)
    g_obj.location.z = -0.002
    scene.collection.objects.link(g_obj)
    g_mat = bpy.data.materials.new("PreviewGroundMat")
    g_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.14, 0.16, 0.12, 1.0)
    g_mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.92
    g_obj.data.materials.append(g_mat)

    center = Vector((0.0, 0.0, 3.0))
    radius = 4.6

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 45.0
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam_obj)

    yaw = math.radians(cam_yaw_deg)
    pitch = math.radians(cam_pitch_deg)
    cam_dir = Vector((
        math.cos(pitch) * math.sin(yaw),
        -math.cos(pitch) * math.cos(yaw),
        math.sin(pitch),
    ))
    dist = radius / math.sin(cam_data.angle * 0.5) * 0.98
    cam_obj.location = center + cam_dir * dist
    cam_obj.rotation_euler = (center - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj

    lights = []
    def add_sun(name, rot_deg, energy, color):
        ld = bpy.data.lights.new(name, type="SUN")
        ld.energy = energy
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)
        lights.append(lo)

    if night:
        add_sun("MoonSun", (44.0, 0.0, 26.0), 1.35, (0.68, 0.80, 1.0))
        add_sun("RimSun", (35.0, 0.0, 165.0), 0.95, (1.0, 0.70, 0.45))
    else:
        add_sun("KeySun", (46.0, 0.0, 34.0), 3.3, (1.0, 0.95, 0.88))
        add_sun("FillSun", (60.0, 0.0, -110.0), 1.3, (0.72, 0.84, 1.0))
        add_sun("RimSun", (35.0, 0.0, 175.0), 1.6, (1.0, 0.88, 0.76))

    for lname, loc, energy in [
        ("LanternL", (-1.92, -1.24, 2.58), 75.0 if night else 24.0),
        ("LanternR", (1.92, -1.24, 2.58), 75.0 if night else 24.0),
        ("ArchFill", (0.0, -0.4, 2.3), 45.0 if night else 0.0),
    ]:
        if energy <= 0.0:
            continue
        pt = bpy.data.lights.new(lname, type="POINT")
        pt.energy = energy
        pt.color = (1.0, 0.60, 0.24)
        po = bpy.data.objects.new(lname, pt)
        po.location = loc
        scene.collection.objects.link(po)
        lights.append(po)

    bpy.ops.render.render(write_still=True)

    for obj in [cam_obj, g_obj] + lights:
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.worlds.remove(world, do_unlink=True)
    print(f"Rendered preview PNG: {out_png}")


def verify_glb(glb_path: Path) -> None:
    raw = glb_path.read_bytes()
    magic, version, total_len = struct.unpack_from("<III", raw, 0)
    assert magic == 0x46546C67, "Invalid GLB magic"
    json_len, json_type = struct.unpack_from("<II", raw, 12)
    assert json_type == 0x4E4F534A, "Invalid JSON chunk"
    gltf = json.loads(raw[20 : 20 + json_len].decode("utf-8"))

    nodes = {n.get("name"): n for n in gltf.get("nodes", []) if n.get("name")}
    assert "Gate_Structure" in nodes, f"Missing Gate_Structure node! Found: {list(nodes)}"
    assert "GateDoor_L" in nodes, f"Missing GateDoor_L node! Found: {list(nodes)}"
    assert "GateDoor_R" in nodes, f"Missing GateDoor_R node! Found: {list(nodes)}"

    t_l = nodes["GateDoor_L"].get("translation", [0.0, 0.0, 0.0])
    t_r = nodes["GateDoor_R"].get("translation", [0.0, 0.0, 0.0])
    assert abs(t_l[0] - (-1.55)) < 1e-4 and abs(t_l[1]) < 1e-4 and abs(t_l[2]) < 1e-4, f"GateDoor_L pivot mismatch: {t_l}"
    assert abs(t_r[0] - 1.55) < 1e-4 and abs(t_r[1]) < 1e-4 and abs(t_r[2]) < 1e-4, f"GateDoor_R pivot mismatch: {t_r}"

    for mat in gltf.get("materials", []):
        assert mat.get("alphaMode", "OPAQUE") == "OPAQUE", f"Non-opaque material: {mat.get('name')}"
    imgs = gltf.get("images", [])
    webp_count = sum(1 for im in imgs if im.get("mimeType") == "image/webp")
    assert webp_count == len(imgs) and len(imgs) > 0, f"Expected all WebP images, got {webp_count}/{len(imgs)}"

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    mesh_objs = [o for o in bpy.data.objects if o.type == "MESH"]
    tris = 0
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for o in mesh_objs:
        tris += sum(max(1, len(p.vertices) - 2) for p in o.data.polygons)
        for corner in o.bound_box:
            wc = o.matrix_world @ Vector(corner)
            mins.x = min(mins.x, wc.x)
            mins.y = min(mins.y, wc.y)
            mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x)
            maxs.y = max(maxs.y, wc.y)
            maxs.z = max(maxs.z, wc.z)

    size = maxs - mins
    print(
        f"VERIFIED GLB: {glb_path.name} ({glb_path.stat().st_size // 1024} KB) | "
        f"tris={tris} | size=({size.x:.3f}m X, {size.y:.3f}m Y, {size.z:.3f}m Z) | "
        f"minZ={mins.z:.5f} | maxZ={maxs.z:.3f} | "
        f"GateDoor_L.pivot={t_l} | GateDoor_R.pivot={t_r} | "
        f"mats={len(gltf.get('materials', []))} (all OPAQUE) | webp={webp_count}/{len(imgs)}"
    )
    assert abs(mins.z) < 0.01, f"Expected grounded Z=0, got minZ={mins.z}"
    assert 4500 <= tris <= 7500, f"Triangle count {tris} outside [4500, 7500]!"


def build_gate() -> None:
    base.reset_scene()
    tx = ensure_gate_textures(1024)
    mats = _make_gate_materials(tx)
    mat_order = [
        "ishigaki",
        "granite",
        "shikkui",
        "cedar",
        "verm",
        "kawara",
        "iron",
        "bronze",
        "chochin",
    ]
    mat_list = [mats[k] for k in mat_order]
    m_idx = {k: i for i, k in enumerate(mat_order)}

    build_gate_structure(mat_list, m_idx)
    door_l = build_gate_door("GateDoor_L", -1, mat_list, m_idx)
    door_r = build_gate_door("GateDoor_R", +1, mat_list, m_idx)

    door_l.rotation_euler = (0.0, 0.0, 0.0)
    door_r.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_GLB),
        export_format="GLB",
        export_yup=True,
        export_keep_originals=False,
        export_image_format="WEBP",
        export_image_quality=88,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_animations=False,
    )
    base.post_patch_glb_materials(OUT_GLB)

    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    render_preview(PREVIEW_CLOSED, cam_yaw_deg=26.0, cam_pitch_deg=17.0, night=False)

    door_l.rotation_euler = (0.0, 0.0, 1.05)
    door_r.rotation_euler = (0.0, 0.0, -1.05)
    bpy.context.view_layer.update()
    render_preview(PREVIEW_OPEN, cam_yaw_deg=-20.0, cam_pitch_deg=15.0, night=True)

    verify_glb(OUT_GLB)


if __name__ == "__main__":
    build_gate()
