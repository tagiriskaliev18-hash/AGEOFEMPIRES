"""Blender 5.3 headless exporter for the Japanese Demon Barracks (bldg_jp_demon_barracks.glb).

Architecture: Japanese Rashomon Oni Gatehouse / Demon Barracks (鬼兵舎)
- Footprint: ~8.2m x 8.2m, Height: ~8.4m, grounded cleanly at minY = 0.0 (glTF Y-up)
- Budget: ~4,500-8,500 triangles, explicit "UVMap" on every mesh, alphaMode="OPAQUE"
- Textures: Procedural painted PBR + normal maps packed as WEBP (quality=88)

Run via:
  "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --python "c:\\Users\\tagir\\OneDrive\\Desktop\\AOE-like strategy game\\tools\\asset_pipeline\\blender_build_demon_barracks.py"
"""

from __future__ import annotations

import io
import json
import math
from pathlib import Path
import struct
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
import numpy as np


REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_GLB = REPO_ROOT / "game" / "public" / "assets" / "models" / "bldg_jp_demon_barracks.glb"
SCRATCH_DIR = Path(r"C:\Users\tagir\.gemini\antigravity\brain\cf068b22-fcff-4965-b597-ca17e65877a6\scratch")
TEX_DIR = SCRATCH_DIR / "demon_barracks_tex"
PREVIEW_DAY_PNG = SCRATCH_DIR / "demon_barracks_preview.png"
PREVIEW_NIGHT_PNG = SCRATCH_DIR / "demon_barracks_preview_night.png"


# ---------------------------------------------------------------------------
# Procedural Texture Generation (Numpy -> PNG -> Blender -> Packed WEBP)
# ---------------------------------------------------------------------------

def _save_np_image(arr: np.ndarray, path: Path, colorspace: str = "sRGB"):
    h, w, c = arr.shape
    img = bpy.data.images.new(name=path.stem, width=w, height=h, alpha=(c == 4), float_buffer=False)
    img.colorspace_settings.name = colorspace
    flat = np.clip(arr, 0.0, 1.0).astype(np.float32)
    if c == 3:
        rgba = np.ones((h, w, 4), dtype=np.float32)
        rgba[..., :3] = flat
        flat = rgba
    img.pixels.foreach_set(flat.ravel())
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def _height_to_normal(height: np.ndarray, strength: float = 2.8) -> np.ndarray:
    dy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    dx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    nx = -dx * strength
    ny = -dy * strength
    nz = np.ones_like(height)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-8
    out = np.zeros((*height.shape, 3), dtype=np.float32)
    out[..., 0] = (nx / norm) * 0.5 + 0.5
    out[..., 1] = (ny / norm) * 0.5 + 0.5
    out[..., 2] = (nz / norm) * 0.5 + 0.5
    return out


def generate_textures() -> dict[str, dict[str, Path]]:
    """Generate crisp procedural PBR textures for the Demon Barracks."""
    TEX_DIR.mkdir(parents=True, exist_ok=True)
    paths: dict[str, dict[str, Path]] = {}

    def add_tex(key: str, base_rgb: np.ndarray, height_map: np.ndarray | None = None, norm_strength: float = 2.6):
        bp = TEX_DIR / f"{key}_base.png"
        _save_np_image(base_rgb, bp, colorspace="sRGB")
        entry = {"base": bp}
        if height_map is not None:
            np_path = TEX_DIR / f"{key}_norm.png"
            _save_np_image(_height_to_normal(height_map, strength=norm_strength), np_path, colorspace="Non-Color")
            entry["norm"] = np_path
        paths[key] = entry

    h, w = 256, 256
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / float(w - 1)
    v = yy / float(h - 1)

    # Multi-frequency deterministic noise helper
    def fbm(u_arr, v_arr, seed=1.0):
        n = (
            0.50 * np.sin(u_arr * 19.0 + seed) * np.cos(v_arr * 17.0 - seed * 0.7)
            + 0.28 * np.sin(u_arr * 43.0 - v_arr * 37.0 + seed * 1.9)
            + 0.14 * np.cos(u_arr * 89.0 + v_arr * 73.0 + seed * 3.1)
            + 0.08 * np.sin(u_arr * 163.0 - v_arr * 149.0)
        )
        return n * 0.5 + 0.5

    # 1. Obsidian Volcanic Ishigaki Stone (ashlar basalt blocks + dark mortar + subtle ash/moss tint)
    rows = 5
    row_f = v * rows
    row_i = np.floor(row_f)
    ry = row_f - row_i
    cols = 4
    col_f = (u + (row_i % 2) * 0.5) * cols
    col_i = np.floor(col_f)
    rx = col_f - col_i
    block_hash = np.sin(row_i * 12.9898 + col_i * 78.233) * 43758.5453
    block_rnd = block_hash - np.floor(block_hash)
    edge_y = np.minimum(ry, 1.0 - ry)
    edge_x = np.minimum(rx, 1.0 - rx)
    mortar = np.clip(np.minimum(edge_y * 7.5, edge_x * 6.5), 0.0, 1.0)
    stone_grain = fbm(u * 2.2 + block_rnd * 0.3, v * 2.2, seed=2.4)
    stone_h = mortar * (0.65 + 0.35 * stone_grain)
    stone_rgb = np.zeros((h, w, 3), dtype=np.float32)
    val = (0.09 + 0.07 * block_rnd + 0.06 * stone_grain) * (0.45 + 0.55 * mortar)
    stone_rgb[..., 0] = val * 1.04
    stone_rgb[..., 1] = val * 0.98
    stone_rgb[..., 2] = val * 1.08
    # Subtle volcanic ash / warm iron oxide flecks
    oxide = np.clip((stone_grain - 0.72) * 3.0, 0.0, 1.0) * mortar
    stone_rgb[..., 0] += oxide * 0.08
    stone_rgb[..., 1] += oxide * 0.03
    add_tex("ishigaki", stone_rgb, stone_h, norm_strength=3.4)

    # 2. Charred Dark Timber (Yakisugi cedar planks with deep soot woodgrain)
    plank_f = u * 6.0
    plank_i = np.floor(plank_f)
    pr = plank_f - plank_i
    plank_seam = np.clip(np.minimum(pr, 1.0 - pr) * 18.0, 0.0, 1.0)
    plank_rnd = np.sin(plank_i * 31.7) * 0.5 + 0.5
    grain = np.sin(u * 95.0 + np.sin(v * 9.0 + plank_rnd * 4.0) * 2.8) * 0.5 + 0.5
    timber_h = plank_seam * (0.55 + 0.45 * grain)
    timber_rgb = np.zeros((h, w, 3), dtype=np.float32)
    tval = (0.055 + 0.045 * grain + 0.025 * plank_rnd) * (0.5 + 0.5 * plank_seam)
    timber_rgb[..., 0] = tval * 1.18
    timber_rgb[..., 1] = tval * 0.92
    timber_rgb[..., 2] = tval * 0.85
    add_tex("charred_timber", timber_rgb, timber_h, norm_strength=2.5)

    # 3. Deep Vermilion Lacquer (rich blood-cinnabar with subtle brushed sheen)
    brush = fbm(u * 1.5, v * 8.0, seed=5.1)
    verm_rgb = np.zeros((h, w, 3), dtype=np.float32)
    verm_rgb[..., 0] = 0.62 + 0.14 * brush
    verm_rgb[..., 1] = 0.065 + 0.03 * brush
    verm_rgb[..., 2] = 0.045 + 0.02 * brush
    # Dark soot weathering near top/bottom bands of UVs
    soot = np.clip(np.abs(v - 0.5) * 1.6 - 0.45, 0.0, 0.45)
    verm_rgb *= (1.0 - soot[..., None])
    add_tex("vermilion", verm_rgb, brush * 0.25, norm_strength=1.2)

    # 4. Obsidian Kawara Roof Tiles (curved ribbed charcoal-obsidian ceramic tiles)
    tile_cols = 10.0
    tile_rows = 8.0
    tu = (u * tile_cols) % 1.0
    tv = (v * tile_rows) % 1.0
    rib = np.sin(tu * math.pi) ** 0.75
    overlap = np.clip(tv * 5.0, 0.0, 1.0)
    roof_noise = fbm(u * 3.0, v * 3.0, seed=7.7)
    roof_h = rib * (0.45 + 0.55 * overlap) + 0.08 * roof_noise
    roof_rgb = np.zeros((h, w, 3), dtype=np.float32)
    rval = (0.065 + 0.055 * rib + 0.03 * roof_noise) * (0.60 + 0.40 * overlap)
    roof_rgb[..., 0] = rval * 0.95
    roof_rgb[..., 1] = rval * 0.98
    roof_rgb[..., 2] = rval * 1.08
    add_tex("obsidian_kawara", roof_rgb, roof_h, norm_strength=3.6)

    # 5. Tarnished Gold / Demon Bronze
    hammer = fbm(u * 5.0, v * 5.0, seed=9.3)
    gold_rgb = np.zeros((h, w, 3), dtype=np.float32)
    gold_rgb[..., 0] = 0.78 + 0.16 * hammer
    gold_rgb[..., 1] = 0.54 + 0.15 * hammer
    gold_rgb[..., 2] = 0.14 + 0.08 * hammer
    add_tex("tarnished_gold", gold_rgb, hammer * 0.35, norm_strength=1.6)

    # 6. Golden-Ivory Oni Horn (bone ivory base fading to antique amber-gold ridges)
    ridges = np.sin(v * math.pi * 24.0) * 0.5 + 0.5
    horn_h = ridges * 0.45 + 0.55 * fbm(u * 4.0, v * 2.0, seed=11.0)
    horn_rgb = np.zeros((h, w, 3), dtype=np.float32)
    horn_rgb[..., 0] = 0.92 - 0.10 * v + 0.05 * ridges
    horn_rgb[..., 1] = 0.80 - 0.24 * v + 0.04 * ridges
    horn_rgb[..., 2] = 0.46 - 0.28 * v + 0.02 * ridges
    add_tex("oni_horn", horn_rgb, horn_h, norm_strength=2.2)

    # 7. Forged Black Iron (hammered dark metal for studs, gate bands, kanabo)
    iron_n = fbm(u * 6.0, v * 6.0, seed=13.7)
    iron_rgb = np.zeros((h, w, 3), dtype=np.float32)
    ival = 0.08 + 0.06 * iron_n
    iron_rgb[..., 0] = ival * 1.02
    iron_rgb[..., 1] = ival * 1.00
    iron_rgb[..., 2] = ival * 1.06
    add_tex("black_iron", iron_rgb, iron_n * 0.5, norm_strength=2.0)

    # 8. Shimenawa Rope (braided hemp-straw)
    rope_diag = np.sin((u * 14.0 + v * 6.0) * math.pi) * 0.5 + 0.5
    fiber = fbm(u * 12.0, v * 3.0, seed=15.2)
    rope_h = 0.65 * rope_diag + 0.35 * fiber
    rope_rgb = np.zeros((h, w, 3), dtype=np.float32)
    rope_rgb[..., 0] = 0.62 + 0.18 * rope_h
    rope_rgb[..., 1] = 0.49 + 0.15 * rope_h
    rope_rgb[..., 2] = 0.24 + 0.08 * rope_h
    add_tex("shimenawa", rope_rgb, rope_h, norm_strength=2.8)

    # 9. Crimson-Tipped Paper Shide (crisp ivory parchment top fading into blood-crimson bottom tip)
    paper_grain = fbm(u * 4.0, v * 4.0, seed=17.1)
    tip_mask = np.clip((0.34 - v) / 0.16, 0.0, 1.0)
    shide_rgb = np.zeros((h, w, 3), dtype=np.float32)
    ivory = np.array([0.94, 0.90, 0.82], dtype=np.float32) * (0.94 + 0.06 * paper_grain)[..., None]
    crim = np.array([0.78, 0.06, 0.05], dtype=np.float32) * (0.92 + 0.08 * paper_grain)[..., None]
    shide_rgb = ivory * (1.0 - tip_mask[..., None]) + crim * tip_mask[..., None]
    add_tex("crimson_shide", shide_rgb)

    # 10. Blazing Crimson-Amber Chochin Demon Lantern (KG_ChochinGlow)
    cho = np.zeros((h, w, 3), dtype=np.float32)
    amber_core = np.array([1.00, 0.52, 0.12], dtype=np.float32)
    crimson_band = np.array([0.72, 0.04, 0.03], dtype=np.float32)
    edge_band = np.clip((np.abs(v - 0.5) - 0.16) / 0.11, 0.0, 1.0)
    paper_fib = 0.92 + 0.08 * np.sin(u * 42.0) * np.cos(v * 34.0)
    cho = (amber_core * (1.0 - edge_band[..., None]) + crimson_band * edge_band[..., None]) * paper_fib[..., None]
    # Horizontal bamboo ribs
    ribs = np.abs(np.sin(v * math.pi * 14.0))
    cho *= np.where(ribs < 0.13, 0.35, 1.0)[..., None]
    # Twin Oni-fang / demon diamond emblem in center
    dx = np.abs(u - 0.5)
    dy = np.abs(v - 0.5)
    diamond = (dx * 2.2 + dy * 1.6) < 0.24
    inner_d = (dx * 2.2 + dy * 1.6) < 0.13
    cho[diamond & (~inner_d)] = np.array([0.16, 0.02, 0.02], dtype=np.float32)
    add_tex("chochin_demon", cho)

    # 11. Molten-Crimson Yomi Demon Summoning Portal (KG_DemonPortalGlow)
    du = (u - 0.5) * 2.0
    dv = (v - 0.5) * 2.0
    rad = np.hypot(du, dv)
    ang = np.arctan2(dv, du)
    swirl = np.sin(ang * 5.0 - rad * 14.0) * 0.5 + 0.5
    ring1 = np.exp(-((rad - 0.72) ** 2) / 0.008)
    ring2 = np.exp(-((rad - 0.42) ** 2) / 0.006)
    core_glow = np.exp(-(rad ** 2) / 0.16)
    outer_fade = np.clip(1.0 - np.clip((rad - 0.82) / 0.18, 0.0, 1.0), 0.0, 1.0)
    portal_rgb = np.zeros((h, w, 3), dtype=np.float32)
    # Abyssal crimson swirling into molten orange-gold runes
    portal_rgb[..., 0] = np.clip((0.35 + 0.65 * swirl * 0.7 + 0.9 * ring1 + 0.9 * ring2 + 0.8 * core_glow) * outer_fade, 0.0, 1.0)
    portal_rgb[..., 1] = np.clip((0.03 + 0.22 * swirl * core_glow + 0.48 * ring1 + 0.58 * ring2 + 0.40 * core_glow) * outer_fade, 0.0, 1.0)
    portal_rgb[..., 2] = np.clip((0.02 + 0.08 * ring1 + 0.16 * core_glow) * outer_fade, 0.0, 1.0)
    add_tex("demon_portal", portal_rgb)

    # 12. Brazier Embers (molten crimson-gold coals & fire)
    eb = fbm(u * 7.0, v * 7.0, seed=21.4)
    ember_rgb = np.zeros((h, w, 3), dtype=np.float32)
    ember_rgb[..., 0] = np.clip(0.82 + 0.18 * eb, 0.0, 1.0)
    ember_rgb[..., 1] = np.clip(0.16 + 0.52 * (eb ** 1.6), 0.0, 1.0)
    ember_rgb[..., 2] = np.clip(0.02 + 0.12 * (eb ** 3.0), 0.0, 1.0)
    add_tex("brazier_ember", ember_rgb)

    return paths


# ---------------------------------------------------------------------------
# Material Builder
# ---------------------------------------------------------------------------

def _load_image(filepath: Path, colorspace: str = "sRGB"):
    img = bpy.data.images.load(str(filepath), check_existing=True)
    img.colorspace_settings.name = colorspace
    return img


def build_material(
    name: str,
    tex_entry: dict[str, Path],
    roughness: float = 0.72,
    metallic: float = 0.0,
    emissive_from_base: bool = False,
    emissive_color: tuple[float, float, float, float] | None = None,
    emissive_strength: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (550, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.name = "Principled BSDF"
    bsdf.location = (240, 0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    uv0 = nt.nodes.new("ShaderNodeUVMap")
    uv0.uv_map = "UVMap"
    uv0.location = (-560, 100)

    tex_base = nt.nodes.new("ShaderNodeTexImage")
    tex_base.name = "BaseTex"
    tex_base.image = _load_image(tex_entry["base"], "sRGB")
    tex_base.location = (-280, 220)
    nt.links.new(uv0.outputs["UV"], tex_base.inputs["Vector"])
    nt.links.new(tex_base.outputs["Color"], bsdf.inputs["Base Color"])

    if "norm" in tex_entry and tex_entry["norm"].exists():
        tex_norm = nt.nodes.new("ShaderNodeTexImage")
        tex_norm.image = _load_image(tex_entry["norm"], "Non-Color")
        tex_norm.location = (-280, -100)
        norm_node = nt.nodes.new("ShaderNodeNormalMap")
        norm_node.uv_map = "UVMap"
        norm_node.location = (0, -100)
        nt.links.new(uv0.outputs["UV"], tex_norm.inputs["Vector"])
        nt.links.new(tex_norm.outputs["Color"], norm_node.inputs["Color"])
        nt.links.new(norm_node.outputs["Normal"], bsdf.inputs["Normal"])

    if emissive_strength > 0.0:
        if emissive_from_base:
            nt.links.new(tex_base.outputs["Color"], bsdf.inputs["Emission Color"])
        elif emissive_color is not None:
            bsdf.inputs["Emission Color"].default_value = emissive_color
        bsdf.inputs["Emission Strength"].default_value = emissive_strength

    return mat


# ---------------------------------------------------------------------------
# BMesh Geometry & UV Helpers (Explicit "UVMap" on every mesh)
# ---------------------------------------------------------------------------

def ensure_uvmap(bm: bmesh.types.BMesh):
    return bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")


def box_uv_project(bm: bmesh.types.BMesh, scale: float = 0.35):
    """Box-project UVs onto explicit 'UVMap' layer for all faces without manual UVs."""
    uv_layer = ensure_uvmap(bm)
    for f in bm.faces:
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
            loop[uv_layer].uv = (u % 1.0, v % 1.0)


def bm_to_obj(bm: bmesh.types.BMesh, name: str, mat: bpy.types.Material, smooth: bool = False) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if smooth:
        for f in bm.faces:
            f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if "UVMap" not in mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    mesh.uv_layers["UVMap"].active = True
    mesh.uv_layers["UVMap"].active_render = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def add_box(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    bevel: float = 0.0,
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
):
    before = set(bm.verts)
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    bmesh.ops.scale(bm, vec=size, verts=verts)
    if bevel > 0.0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES")
    all_v = [v for v in bm.verts if v not in before]
    if rot_euler != (0.0, 0.0, 0.0):
        bmesh.ops.rotate(bm, cent=(0.0, 0.0, 0.0), matrix=Euler(rot_euler, "XYZ").to_matrix(), verts=all_v)
    bmesh.ops.translate(bm, vec=center, verts=all_v)
    return all_v


def add_tapered_box(
    bm: bmesh.types.BMesh,
    center_xy: tuple[float, float],
    z0: float,
    z1: float,
    bottom_wh: tuple[float, float],
    top_wh: tuple[float, float],
):
    """Create a clean 6-faced sloped stone/plinth frustum from z0 to z1."""
    cx, cy = center_xy
    bw, bd = bottom_wh[0] * 0.5, bottom_wh[1] * 0.5
    tw, td = top_wh[0] * 0.5, top_wh[1] * 0.5
    b_pts = [(-bw, -bd, z0), (bw, -bd, z0), (bw, bd, z0), (-bw, bd, z0)]
    t_pts = [(-tw, -td, z1), (tw, -td, z1), (tw, td, z1), (-tw, td, z1)]
    bv = [bm.verts.new((cx + x, cy + y, z)) for (x, y, z) in b_pts]
    tv = [bm.verts.new((cx + x, cy + y, z)) for (x, y, z) in t_pts]
    bm.faces.new(bv[::-1])
    bm.faces.new(tv)
    for i in range(4):
        ni = (i + 1) % 4
        bm.faces.new((bv[i], bv[ni], tv[ni], tv[i]))


def add_cyl(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    r1: float,
    r2: float,
    depth: float,
    segs: int = 10,
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
):
    res = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth
    )
    verts = res["verts"]
    if rot_euler != (0.0, 0.0, 0.0):
        bmesh.ops.rotate(bm, cent=(0.0, 0.0, 0.0), matrix=Euler(rot_euler, "XYZ").to_matrix(), verts=verts)
    bmesh.ops.translate(bm, vec=center, verts=verts)
    return verts


def add_sphere(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    scale: tuple[float, float, float],
    u_segs: int = 10,
    v_segs: int = 6,
):
    res = bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=1.0)
    verts = res["verts"]
    bmesh.ops.scale(bm, vec=scale, verts=verts)
    bmesh.ops.translate(bm, vec=center, verts=verts)
    return verts


def add_lofted_tube(
    bm: bmesh.types.BMesh,
    points: list[Vector],
    radii: list[float],
    segs: int = 8,
    cap_start: bool = True,
    cap_end: bool = True,
):
    """Loft a smooth circular/polygonal tube along a 3D spine (great for sweeping Oni horns!)."""
    rings = []
    n = len(points)
    prev_up = Vector((0.0, 1.0, 0.0))
    for i, (pt, rad) in enumerate(zip(points, radii)):
        if i == 0:
            tangent = (points[1] - points[0]).normalized()
        elif i == n - 1:
            tangent = (points[-1] - points[-2]).normalized()
        else:
            tangent = (points[i + 1] - points[i - 1]).normalized()
        if abs(tangent.dot(prev_up)) > 0.94:
            prev_up = Vector((1.0, 0.0, 0.0))
        side = tangent.cross(prev_up).normalized()
        up = side.cross(tangent).normalized()
        prev_up = up

        ring = []
        r = max(rad, 0.005)
        for k in range(segs):
            ang = k * (math.tau / segs)
            offset = (side * math.cos(ang) + up * math.sin(ang)) * r
            ring.append(bm.verts.new(pt + offset))
        rings.append(ring)

    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(segs):
            nk = (k + 1) % segs
            bm.faces.new((r0[k], r0[nk], r1[nk], r1[k]))
    if cap_start:
        bm.faces.new(rings[0][::-1])
    if cap_end:
        bm.faces.new(rings[-1])


# ---------------------------------------------------------------------------
# Architectural Component Builders
# ---------------------------------------------------------------------------

def build_irimoya_roof(
    bm_tiles: bmesh.types.BMesh,
    bm_rafters: bmesh.types.BMesh,
    bm_gold: bmesh.types.BMesh,
    center_z: float,
    eave_w: float,
    eave_d: float,
    ridge_w: float,
    roof_h: float,
    corner_lift: float,
    num_front_ribs: int,
    num_side_ribs: int,
    has_front_gable: bool = True,
):
    """Sculpt an authentic concave Japanese Irimoya (hip-and-gable) pagoda roof with upturned corner eaves,
    vermilion underside rafters, obsidian kawara tile ribs, and tarnished gold ridge end-caps."""
    hw = eave_w * 0.5
    hd = eave_d * 0.5
    hr = ridge_w * 0.5
    top_z = center_z + roof_h

    # Helper to compute roof surface Z at normalized (nx, ny) in [-1..1]
    def roof_z_at(nx: float, ny: float) -> float:
        ax = abs(nx)
        ay = abs(ny)
        # Distance from inner ridge line [-hr/hw..hr/hw, 0]
        rx_norm = hr / hw
        dx = max(0.0, ax - rx_norm) / max(1.0 - rx_norm, 0.001)
        t_slope = max(dx, ay)  # 0 at ridge, 1 at eave perimeter
        # Concave sori profile (drops faster near ridge, flares flatter at eave)
        drop = (t_slope ** 0.78) * roof_h
        # Corner upturned hanegi lift strongest when both |nx| and |ny| approach 1
        corner_factor = (ax * ay) ** 2.2
        lift = corner_lift * corner_factor
        return top_z - drop + lift

    # Build clean 6x6 quad canopy shell (top + slightly recessed underside vermilion soffit)
    nx_segs = 6
    ny_segs = 6
    thick = 0.09
    top_grid = []
    bot_grid = []
    for iy in range(ny_segs + 1):
        ny = (iy / ny_segs) * 2.0 - 1.0
        t_row = []
        b_row = []
        for ix in range(nx_segs + 1):
            nx = (ix / nx_segs) * 2.0 - 1.0
            px = nx * hw
            py = ny * hd
            pz = roof_z_at(nx, ny)
            t_row.append(bm_tiles.verts.new((px, py, pz)))
            b_row.append(bm_rafters.verts.new((px * 0.992, py * 0.992, pz - thick)))
        top_grid.append(t_row)
        bot_grid.append(b_row)

    for iy in range(ny_segs):
        for ix in range(nx_segs):
            bm_tiles.faces.new((
                top_grid[iy][ix], top_grid[iy][ix + 1], top_grid[iy + 1][ix + 1], top_grid[iy + 1][ix]
            ))
            # Underside faces facing down
            bm_rafters.faces.new((
                bot_grid[iy][ix], bot_grid[iy + 1][ix], bot_grid[iy + 1][ix + 1], bot_grid[iy][ix + 1]
            ))

    # Clean perimeter fascia rim quads on bm_rafters connecting top eave edge to soffit edge
    def add_fascia_quad(p0: Vector, p1: Vector, q0: Vector, q1: Vector):
        v0 = bm_rafters.verts.new(p0)
        v1 = bm_rafters.verts.new(p1)
        v2 = bm_rafters.verts.new(q1)
        v3 = bm_rafters.verts.new(q0)
        bm_rafters.faces.new((v0, v1, v2, v3))

    for ix in range(nx_segs):
        add_fascia_quad(top_grid[0][ix].co, top_grid[0][ix + 1].co, bot_grid[0][ix].co, bot_grid[0][ix + 1].co)
        add_fascia_quad(top_grid[ny_segs][ix + 1].co, top_grid[ny_segs][ix].co, bot_grid[ny_segs][ix + 1].co, bot_grid[ny_segs][ix].co)
    for iy in range(ny_segs):
        add_fascia_quad(top_grid[iy + 1][0].co, top_grid[iy][0].co, bot_grid[iy + 1][0].co, bot_grid[iy][0].co)
        add_fascia_quad(top_grid[iy][nx_segs].co, top_grid[iy + 1][nx_segs].co, bot_grid[iy][nx_segs].co, bot_grid[iy + 1][nx_segs].co)

    # Sculpted Kawara ceramic tile ribs running down front/back slopes
    rx_norm = hr / hw
    for side_y in (-1.0, 1.0):
        for i in range(num_front_ribs):
            t = (i + 0.5) / num_front_ribs * 2.0 - 1.0
            x_eave = t * (hw * 0.88)
            x_top = t * (hr * 0.92)
            p_top = Vector((x_top, side_y * 0.14, roof_z_at(x_top / hw, side_y * 0.08) + 0.02))
            p_eave = Vector((x_eave, side_y * hd * 0.99, roof_z_at(x_eave / hw, side_y * 0.99) + 0.02))
            mid = (p_top + p_eave) * 0.5
            vec = p_eave - p_top
            length = vec.length
            rot = vec.to_track_quat("Z", "Y").to_euler()
            add_box(bm_tiles, (mid.x, mid.y, mid.z), (0.075, 0.075, length), rot_euler=(rot.x, rot.y, rot.z))

    # Side slope kawara ribs
    for side_x in (-1.0, 1.0):
        for i in range(num_side_ribs):
            t = (i + 0.5) / num_side_ribs * 2.0 - 1.0
            y_eave = t * (hd * 0.78)
            p_top = Vector((side_x * hr, y_eave * 0.18, roof_z_at(side_x * rx_norm, y_eave * 0.18 / hd) + 0.02))
            p_eave = Vector((side_x * hw * 0.99, y_eave, roof_z_at(side_x * 0.99, y_eave / hd) + 0.02))
            mid = (p_top + p_eave) * 0.5
            vec = p_eave - p_top
            rot = vec.to_track_quat("Z", "X").to_euler()
            add_box(bm_tiles, (mid.x, mid.y, mid.z), (0.075, 0.075, vec.length), rot_euler=(rot.x, rot.y, rot.z))

    # 4 Heavy Diagonal Hip Ridges (kudari-mune) leading to upturned corners + gold corner caps
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            p0 = Vector((sx * hr, sy * 0.04, top_z + 0.06))
            p_mid = Vector((sx * (hr + hw) * 0.5, sy * hd * 0.52, roof_z_at(sx * 0.65, sy * 0.52) + 0.06))
            p1 = Vector((sx * hw * 1.01, sy * hd * 1.01, roof_z_at(sx, sy) + 0.08))
            for a, b in ((p0, p_mid), (p_mid, p1)):
                vec = b - a
                mid = (a + b) * 0.5
                rot = vec.to_track_quat("Z", "Y").to_euler()
                add_box(bm_tiles, (mid.x, mid.y, mid.z), (0.14, 0.13, vec.length * 1.04), rot_euler=(rot.x, rot.y, rot.z))
            # Upturned corner tip cap + gold cap ornament
            add_box(bm_tiles, (p1.x, p1.y, p1.z + 0.05), (0.16, 0.16, 0.16), rot_euler=(sy * -0.35, sx * 0.35, 0.0))
            add_box(bm_gold, (p1.x * 1.015, p1.y * 1.015, p1.z + 0.11), (0.11, 0.11, 0.11), rot_euler=(sy * -0.45, sx * 0.45, 0.0))

    # Central horizontal main ridge beam (omune)
    add_box(bm_tiles, (0.0, 0.0, top_z + 0.10), (ridge_w + 0.30, 0.24, 0.22), bevel=0.02)
    add_box(bm_tiles, (0.0, 0.0, top_z + 0.24), (ridge_w + 0.40, 0.16, 0.10), bevel=0.015)

    # Prominent Vermilion Underside Rafters (taruki) tucked cleanly beneath front & back eaves
    rafter_count = 9
    for side_y in (-1.0, 1.0):
        for i in range(rafter_count):
            t = (i / (rafter_count - 1)) * 2.0 - 1.0
            rx = t * (hw * 0.80)
            p_in = Vector((rx * 0.72, side_y * hd * 0.58, roof_z_at(rx * 0.72 / hw, side_y * 0.58) - 0.16))
            p_out = Vector((rx, side_y * hd * 0.92, roof_z_at(rx / hw, side_y * 0.92) - 0.14))
            mid = (p_in + p_out) * 0.5
            vec = p_out - p_in
            rot = vec.to_track_quat("Z", "Y").to_euler()
            add_box(bm_rafters, (mid.x, mid.y, mid.z), (0.075, 0.08, vec.length), rot_euler=(rot.x, rot.y, rot.z))

    # Front central triangular Chidori-hafu dormer gable (creates iconic Rashomon crest mount!)
    if has_front_gable:
        gy = -hd * 0.62
        gz_base = roof_z_at(0.0, -0.62) + 0.04
        gw = hw * 0.42
        gh = roof_h * 0.68
        # Left & right sweeping gable bargeboards (hafu)
        for sx in (-1.0, 1.0):
            p_apex = Vector((0.0, gy - 0.35, gz_base + gh + 0.14))
            p_wing = Vector((sx * gw, gy - 0.35, gz_base - 0.08))
            mid = (p_apex + p_wing) * 0.5
            vec = p_wing - p_apex
            rot = vec.to_track_quat("Z", "Y").to_euler()
            add_box(bm_tiles, (mid.x, mid.y, mid.z), (0.14, 0.34, vec.length * 1.06), rot_euler=(rot.x, rot.y, rot.z))
            add_box(bm_rafters, (mid.x, mid.y - 0.06, mid.z - 0.06), (0.09, 0.24, vec.length * 0.98), rot_euler=(rot.x, rot.y, rot.z))
        # Recessed gable tympanum wall
        add_box(bm_rafters, (0.0, gy - 0.16, gz_base + gh * 0.35), (gw * 1.15, 0.28, gh * 0.65))
        add_box(bm_gold, (0.0, gy - 0.38, gz_base + gh + 0.18), (0.24, 0.22, 0.24), bevel=0.02)


def add_oni_crest_onigawara(
    bm_gold: bmesh.types.BMesh,
    bm_iron: bmesh.types.BMesh,
    bm_glow: bmesh.types.BMesh,
    pos: tuple[float, float, float],
    scale: float = 1.0,
):
    """Sculpt a fierce gilded Oni Demon Crest (Onigawara) facing -Y with scowling brow, glowing crimson eyes,
    flared fangs, and sweeping horns."""
    px, py, pz = pos
    before_g = set(bm_gold.verts)
    before_i = set(bm_iron.verts)
    before_e = set(bm_glow.verts)

    # Dark iron shield backing plate
    add_cyl(bm_iron, (0.0, 0.06 * scale, 0.0), 0.52 * scale, 0.46 * scale, 0.12 * scale, segs=8, rot_euler=(math.pi * 0.5, 0.0, 0.0))
    # Gilded Oni face mask skull & cheekbones
    add_box(bm_gold, (0.0, -0.02 * scale, 0.0), (0.68 * scale, 0.18 * scale, 0.64 * scale), bevel=0.04 * scale)
    # Fierce furrowed brow ridge (V-shaped anger)
    for sx in (-1.0, 1.0):
        add_box(bm_gold, (sx * 0.17 * scale, -0.13 * scale, 0.16 * scale), (0.30 * scale, 0.12 * scale, 0.11 * scale),
                rot_euler=(0.0, sx * 0.32, 0.0))
        # Glowing crimson demon eyes
        add_sphere(bm_glow, (sx * 0.16 * scale, -0.12 * scale, 0.04 * scale), (0.08 * scale, 0.05 * scale, 0.055 * scale), u_segs=6, v_segs=4)
        # Flared golden tusks / fangs
        add_cyl(bm_gold, (sx * 0.17 * scale, -0.14 * scale, -0.14 * scale), 0.055 * scale, 0.012 * scale, 0.24 * scale,
                segs=5, rot_euler=(-0.18, sx * -0.12, 0.0))
        # Swept crest horns
        pts = [
            Vector((sx * 0.18 * scale, -0.04 * scale, 0.24 * scale)),
            Vector((sx * 0.34 * scale, -0.10 * scale, 0.44 * scale)),
            Vector((sx * 0.28 * scale, -0.18 * scale, 0.68 * scale)),
        ]
        add_lofted_tube(bm_gold, pts, [0.085 * scale, 0.055 * scale, 0.015 * scale], segs=5)

    # Central scowling demon nose & snarling mouth bar
    add_box(bm_gold, (0.0, -0.15 * scale, -0.02 * scale), (0.16 * scale, 0.12 * scale, 0.16 * scale))
    add_box(bm_iron, (0.0, -0.12 * scale, -0.18 * scale), (0.36 * scale, 0.08 * scale, 0.10 * scale))

    for bm, bef in ((bm_gold, before_g), (bm_iron, before_i), (bm_glow, before_e)):
        nv = [v for v in bm.verts if v not in bef]
        bmesh.ops.translate(bm, vec=(px, py, pz), verts=nv)


def add_shimenawa_with_shide(
    bm_rope: bmesh.types.BMesh,
    bm_shide: bmesh.types.BMesh,
    center: tuple[float, float, float],
    span: float = 3.4,
    sag_depth: float = 0.32,
    max_radius: float = 0.15,
    num_shide: int = 5,
):
    """Braided twin-strand Shimenawa rope with crimson-tipped zig-zag paper Shide."""
    cx, cy, cz = center
    half_span = span * 0.5
    rsegs = 11
    for i in range(rsegs):
        t = (i + 0.5) / rsegs * 2.0 - 1.0
        rx = cx + t * half_span
        sag = -sag_depth * (1.0 - t * t)
        thick = max_radius * (1.0 - 0.40 * abs(t))
        slope = 2.0 * sag_depth * t / half_span
        ang_y = math.atan(slope)
        for strand in (-1.0, 1.0):
            twist = t * math.pi * 4.5 + (0.0 if strand > 0 else math.pi)
            dy = math.cos(twist) * thick * 0.36
            dz = math.sin(twist) * thick * 0.36
            add_cyl(
                bm_rope,
                (rx, cy + dy, cz + sag + dz),
                thick * 0.76,
                thick * 0.76,
                (span / rsegs) * 1.16,
                segs=5,
                rot_euler=(0.0, math.pi * 0.5 - ang_y, 0.0),
            )

    # Zigzag paper shide with explicit [0..1] UVs so v=0 (bottom tip) is dipped crimson!
    uv_layer = ensure_uvmap(bm_shide)
    xs = [(-0.72 + 1.44 * (k / max(num_shide - 1, 1))) * half_span for k in range(num_shide)]
    for sx_rel in xs:
        t = sx_rel / half_span
        sag = -sag_depth * (1.0 - t * t)
        top_z = cz + sag - max_radius * 0.5
        steps = [(0.0, -0.09, 0.28, 0.75, 1.0), (0.06, -0.24, -0.30, 0.50, 0.75), (0.0, -0.39, 0.28, 0.25, 0.50), (0.05, -0.53, -0.26, 0.0, 0.25)]
        for dx, dz, rot_y, v_bot, v_top in steps:
            before = set(bm_shide.verts)
            add_box(bm_shide, (cx + sx_rel + dx, cy - 0.08, top_z + dz), (0.12, 0.02, 0.17), rot_euler=(0.0, rot_y, 0.0))
            new_verts = {v for v in bm_shide.verts if v not in before}
            new_faces = {f for v in new_verts for f in v.link_faces}
            z_vals = [v.co.z for v in new_verts]
            zmin, zmax = min(z_vals), max(z_vals)
            for f in new_faces:
                for loop in f.loops:
                    tz = (loop.vert.co.z - zmin) / max(zmax - zmin, 1e-5)
                    loop[uv_layer].uv = (0.5, v_bot + tz * (v_top - v_bot))


def add_chochin_lantern(
    bm_frame: bmesh.types.BMesh,
    bm_paper: bmesh.types.BMesh,
    bm_gold: bmesh.types.BMesh,
    top_anchor: tuple[float, float, float],
    cord_len: float = 0.28,
    radius: float = 0.26,
    height: float = 0.60,
):
    """Hanging ribbed crimson-amber Chochin Demon Lantern with lacquer rings & gold finial."""
    ax, ay, az = top_anchor
    add_cyl(bm_frame, (ax, ay, az - cord_len * 0.5), 0.018, 0.018, cord_len, segs=5)
    cz = az - cord_len - height * 0.5
    top_z = cz + height * 0.5
    bot_z = cz - height * 0.5
    add_cyl(bm_frame, (ax, ay, top_z + 0.03), radius * 0.58, radius * 0.52, 0.07, segs=8)
    add_cyl(bm_frame, (ax, ay, bot_z - 0.03), radius * 0.50, radius * 0.58, 0.07, segs=8)
    add_cyl(bm_gold, (ax, ay, top_z + 0.07), radius * 0.24, radius * 0.24, 0.03, segs=6)
    add_cyl(bm_gold, (ax, ay, bot_z - 0.08), radius * 0.20, 0.015, 0.08, segs=6)

    uv_layer = ensure_uvmap(bm_paper)
    segs_u = 10
    segs_v = 6
    rings = []
    for iv in range(segs_v + 1):
        tv = iv / segs_v
        ang_v = (tv - 0.5) * math.pi
        rib = 1.0 + 0.055 * math.cos(tv * math.pi * 12.0)
        r_cur = radius * (0.48 + 0.52 * math.cos(ang_v)) * rib
        z_cur = cz + (tv - 0.5) * height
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
            for loop, uv in zip(f.loops, [(u0, tv0), (u1, tv0), (u1, tv1), (u0, tv1)]):
                loop[uv_layer].uv = uv


def add_demon_brazier(
    bm_stone: bmesh.types.BMesh,
    bm_iron: bmesh.types.BMesh,
    bm_ember: bmesh.types.BMesh,
    pos: tuple[float, float, float],
):
    """Tripod forged-iron demon brazier on stone plinth, burning with sculpted crimson-gold embers & flames."""
    bx, by, bz = pos
    before_s = set(bm_stone.verts)
    before_i = set(bm_iron.verts)
    before_e = set(bm_ember.verts)

    # Low stone grounding pad
    add_cyl(bm_stone, (0.0, 0.0, 0.07), 0.44, 0.40, 0.14, segs=8)
    # 3 iron demon-claw tripod legs
    for k in range(3):
        ang = k * (math.tau / 3.0) + 0.5
        lx = math.cos(ang) * 0.24
        ly = math.sin(ang) * 0.24
        add_box(bm_iron, (lx, ly, 0.34), (0.07, 0.07, 0.48), rot_euler=(math.sin(ang) * -0.18, math.cos(ang) * 0.18, ang))
    # Flared iron cauldron bowl
    add_cyl(bm_iron, (0.0, 0.0, 0.62), 0.22, 0.38, 0.24, segs=8)
    add_cyl(bm_iron, (0.0, 0.0, 0.74), 0.40, 0.36, 0.06, segs=8)
    # 4 corner rim spikes on brazier bowl
    for k in range(4):
        ang = k * (math.tau / 4.0) + math.pi * 0.25
        add_cyl(bm_iron, (math.cos(ang) * 0.38, math.sin(ang) * 0.38, 0.80), 0.04, 0.01, 0.12, segs=4)

    # Glowing molten coal bed + sculpted dynamic flame tongues
    add_sphere(bm_ember, (0.0, 0.0, 0.74), (0.31, 0.31, 0.12), u_segs=8, v_segs=4)
    flames = [
        (0.0, 0.0, 0.94, 0.16, 0.46, (0.05, -0.05, 0.0)),
        (-0.12, -0.08, 0.89, 0.10, 0.34, (-0.18, -0.22, 0.4)),
        (0.13, -0.06, 0.88, 0.10, 0.32, (0.16, 0.20, -0.3)),
        (0.02, 0.12, 0.88, 0.11, 0.34, (0.20, -0.12, 0.8)),
    ]
    for fx, fy, fz, fr, fh, frot in flames:
        add_cyl(bm_ember, (fx, fy, fz), fr, 0.01, fh, segs=5, rot_euler=frot)

    for bm, bef in ((bm_stone, before_s), (bm_iron, before_i), (bm_ember, before_e)):
        nv = [v for v in bm.verts if v not in bef]
        bmesh.ops.translate(bm, vec=(bx, by, bz), verts=nv)


def add_kanabo_rack(
    bm_cedar: bmesh.types.BMesh,
    bm_iron: bmesh.types.BMesh,
    pos: tuple[float, float, float],
    yaw: float = 0.0,
):
    """Dark timber weapon rack holding two heavy iron-studded Oni Kanabo war-clubs."""
    rx, ry, rz = pos
    before_c = set(bm_cedar.verts)
    before_i = set(bm_iron.verts)

    # Timber rack A-frame
    for sx in (-0.36, 0.36):
        add_box(bm_cedar, (sx, 0.0, 0.44), (0.07, 0.08, 0.88))
        add_box(bm_cedar, (sx, 0.0, 0.04), (0.09, 0.34, 0.08))
    add_box(bm_cedar, (0.0, 0.0, 0.26), (0.82, 0.06, 0.07))
    add_box(bm_cedar, (0.0, 0.0, 0.72), (0.82, 0.06, 0.07))

    # Two spiked iron Kanabo clubs leaning upright on the rack
    for cx in (-0.18, 0.18):
        add_cyl(bm_iron, (cx, -0.07, 0.66), 0.035, 0.068, 1.24, segs=6, rot_euler=(0.14, 0.0, 0.0))
        add_cyl(bm_iron, (cx, -0.02, 0.06), 0.045, 0.045, 0.05, segs=6, rot_euler=(0.14, 0.0, 0.0))
        # Studded iron rings on upper half of kanabo
        for sz in (0.72, 0.96):
            for ang in (0.0, math.pi * 0.5, math.pi, math.pi * 1.5):
                add_box(
                    bm_iron,
                    (cx + math.cos(ang) * 0.065, -0.07 + math.sin(ang) * 0.065 - (sz - 0.66) * 0.14, sz),
                    (0.032, 0.032, 0.032),
                )

    for bm, bef in ((bm_cedar, before_c), (bm_iron, before_i)):
        nv = [v for v in bm.verts if v not in bef]
        if yaw != 0.0:
            bmesh.ops.rotate(bm, cent=(0.0, 0.0, 0.0), matrix=Euler((0.0, 0.0, yaw), "XYZ").to_matrix(), verts=nv)
        bmesh.ops.translate(bm, vec=(rx, ry, rz), verts=nv)


# ---------------------------------------------------------------------------
# Main Demon Barracks Assembly
# ---------------------------------------------------------------------------

def build_demon_barracks():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tex = generate_textures()

    # Materials (all OPAQUE, explicit UVMap)
    mat_stone = build_material("JP_ObsidianIshigaki", tex["ishigaki"], roughness=0.88)
    mat_cedar = build_material("JP_CharredTimber", tex["charred_timber"], roughness=0.78)
    mat_verm = build_material("JP_VermilionLacquer", tex["vermilion"], roughness=0.28, metallic=0.06)
    mat_roof = build_material("JP_ObsidianKawara", tex["obsidian_kawara"], roughness=0.46, metallic=0.10)
    mat_gold = build_material("JP_TarnishedGold", tex["tarnished_gold"], roughness=0.26, metallic=0.88)
    mat_horn = build_material("JP_OniIvoryHorn", tex["oni_horn"], roughness=0.34, metallic=0.12)
    mat_iron = build_material("JP_BlackIron", tex["black_iron"], roughness=0.36, metallic=0.84)
    mat_rope = build_material("JP_ShimenawaRope", tex["shimenawa"], roughness=0.90)
    mat_shide = build_material("JP_CrimsonTippedShide", tex["crimson_shide"], roughness=0.82)
    mat_chochin = build_material(
        "KG_ChochinGlow", tex["chochin_demon"], roughness=0.48,
        emissive_from_base=True, emissive_strength=1.65
    )
    mat_portal = build_material(
        "KG_DemonPortalGlow", tex["demon_portal"], roughness=0.20,
        emissive_from_base=True, emissive_strength=2.60
    )
    mat_ember = build_material(
        "KG_BrazierEmberGlow", tex["brazier_ember"], roughness=0.35,
        emissive_from_base=True, emissive_strength=2.80
    )

    bm_stone = bmesh.new()
    bm_cedar = bmesh.new()
    bm_verm = bmesh.new()
    bm_roof = bmesh.new()
    bm_gold = bmesh.new()
    bm_horn = bmesh.new()
    bm_iron = bmesh.new()
    bm_rope = bmesh.new()
    bm_shide = bmesh.new()
    bm_chochin = bmesh.new()
    bm_portal = bmesh.new()
    bm_ember = bmesh.new()

    # =========================================================================
    # 1. DARK VOLCANIC ISHIGAKI STONE PLINTH (~7.6m x 7.2m, Z=0.0..1.32m)
    # =========================================================================
    plinth_z = 1.28
    add_tapered_box(bm_stone, (0.0, 0.15), 0.0, plinth_z - 0.10, (7.60, 7.10), (6.95, 6.45))
    # Stone coping rim ledge
    add_box(bm_stone, (0.0, 0.15, plinth_z - 0.05), (7.12, 6.62, 0.12))
    # Corner fortress buttresses / sloped stone quoins
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            add_tapered_box(
                bm_stone,
                (sx * 3.45, 0.15 + sy * 3.15),
                0.0,
                plinth_z + 0.02,
                (0.92, 0.92),
                (0.66, 0.66),
            )

    # Wide Front Stone Steps (-Y front) + cheek walls + carved stone pillars
    num_steps = 5
    for i in range(num_steps):
        frac = (i + 1) / num_steps
        sz_top = plinth_z * frac
        sy_pos = -3.90 + i * 0.28
        add_box(bm_stone, (0.0, sy_pos, sz_top * 0.5), (3.10, 0.34, sz_top))

    # Sloped stone stair cheek walls & towering carved front gate stone pillars
    for sx in (-1.0, 1.0):
        add_tapered_box(bm_stone, (sx * 1.78, -3.38), 0.0, plinth_z, (0.48, 1.45), (0.42, 1.25))
        # Carved stone pillar guarding step entry
        px, py = sx * 1.80, -3.88
        add_box(bm_stone, (px, py, 0.16), (0.64, 0.64, 0.32))
        add_box(bm_stone, (px, py, 0.90), (0.44, 0.44, 1.22))
        add_box(bm_stone, (px, py, 1.58), (0.58, 0.58, 0.16))
        # Golden-iron demon fang cap finial on stone pillars
        add_cyl(bm_gold, (px, py, 1.76), 0.18, 0.02, 0.24, segs=6)

    # =========================================================================
    # 2. CHARRED OBSIDIAN-AND-VERMILION GATEHOUSE TIMBER HALL (Z=1.28..4.30m)
    # =========================================================================
    hall_z0 = plinth_z
    col_h = 2.82
    col_cz = hall_z0 + col_h * 0.5

    # 8 Towering Vermilion Columns resting on dark stone plinth pads (soseki)
    col_coords = [
        (-2.85, -2.55), (-1.42, -2.55), (1.42, -2.55), (2.85, -2.55),  # Front facade
        (-2.85, 0.15), (2.85, 0.15),                                    # Mid side bays
        (-2.85, 2.75), (2.85, 2.75),                                    # Rear corners
    ]
    for cx, cy in col_coords:
        add_cyl(bm_stone, (cx, cy, hall_z0 + 0.07), 0.28, 0.25, 0.14, segs=8)
        add_cyl(bm_verm, (cx, cy, col_cz + 0.06), 0.20, 0.18, col_h, segs=10)
        # Iron reinforcement collar near base & top
        add_cyl(bm_iron, (cx, cy, hall_z0 + 0.28), 0.215, 0.215, 0.12, segs=8)
        add_cyl(bm_gold, (cx, cy, hall_z0 + col_h - 0.06), 0.205, 0.205, 0.10, segs=8)

    # Charred Obsidian Timber Side/Back Walls + Front Side Panels
    add_box(bm_cedar, (0.0, 2.68, col_cz + 0.05), (5.55, 0.28, col_h - 0.1))  # Back wall
    for sx in (-1.0, 1.0):
        add_box(bm_cedar, (sx * 2.78, 0.15, col_cz + 0.05), (0.28, 5.15, col_h - 0.1))  # Side walls
        # Front flanking side panels (between outer column ±2.85 and inner gate column ±1.42)
        add_box(bm_cedar, (sx * 2.13, -2.42, col_cz + 0.05), (1.28, 0.24, col_h - 0.15))
        # Red-lacquered cross-braces & grilled demon window on side bay
        add_box(bm_verm, (sx * 2.13, -2.56, hall_z0 + 1.48), (1.32, 0.10, 0.16))
        add_box(bm_verm, (sx * 2.13, -2.56, hall_z0 + 2.44), (1.32, 0.10, 0.16))
        # Glowing slit window in front flank panels
        add_box(bm_ember, (sx * 2.13, -2.53, hall_z0 + 1.96), (0.58, 0.05, 0.44))
        for bar_x in (-0.16, 0.0, 0.16):
            add_box(bm_iron, (sx * 2.13 + bar_x, -2.57, hall_z0 + 1.96), (0.04, 0.05, 0.46))

    # Heavy Lintel & Nuki Tie-Beams + Stepped Masugumi Bracket Complexes
    add_box(bm_verm, (0.0, -2.55, hall_z0 + col_h + 0.05), (6.30, 0.36, 0.26))
    add_box(bm_cedar, (0.0, -2.55, hall_z0 + col_h - 0.32), (6.10, 0.26, 0.18))
    add_box(bm_verm, (0.0, 2.75, hall_z0 + col_h + 0.05), (6.20, 0.34, 0.24))
    for sx in (-1.0, 1.0):
        add_box(bm_verm, (sx * 2.85, 0.15, hall_z0 + col_h + 0.05), (0.34, 5.75, 0.24))

    # Masugumi bracket blocks at front & side column tops
    for cx, cy in col_coords:
        add_box(bm_verm, (cx, cy, hall_z0 + col_h + 0.22), (0.58, 0.58, 0.14))
        add_box(bm_cedar, (cx, cy, hall_z0 + col_h + 0.34), (0.76, 0.76, 0.12))

    # Heavy Iron-Studded Dark Gates Swung Symmetrically Outward (~54 deg)
    gate_w = 1.24
    gate_h = 2.40
    for sx in (-1.0, 1.0):
        open_ang = math.radians(54.0)
        # Left gate (sx=-1) swings outward (-Y, +X) or outward (-Y, -X)?
        # Swing outward away from doorway: hinge at x=sx*1.32, door extends toward x=sx*1.32 + sx*cos(54)*gate_w, y=-2.56 - sin(54)*gate_w
        hinge = Vector((sx * 1.32, -2.56, hall_z0 + gate_h * 0.5 + 0.02))
        dir_vec = Vector((sx * math.cos(open_ang), -math.sin(open_ang), 0.0))
        door_c = hinge + dir_vec * (gate_w * 0.5)
        rot_z = -sx * open_ang
        rot_mat = Euler((0.0, 0.0, rot_z), "XYZ").to_matrix()
        add_box(bm_cedar, (door_c.x, door_c.y, door_c.z), (gate_w, 0.14, gate_h), rot_euler=(0.0, 0.0, rot_z))
        # Iron strap bands & sharp pyramidal iron byo studs aligned to door face
        for bz in (-0.78, 0.0, 0.78):
            add_box(bm_iron, (door_c.x, door_c.y, door_c.z + bz), (gate_w * 0.98, 0.17, 0.12), rot_euler=(0.0, 0.0, rot_z))
            for st in (-0.36, 0.0, 0.36):
                for face_sgn in (-1.0, 1.0):
                    local_off = rot_mat @ Vector((st * gate_w, face_sgn * 0.08, bz))
                    sp = door_c + local_off
                    add_cyl(
                        bm_iron,
                        (sp.x, sp.y, sp.z),
                        0.046,
                        0.008,
                        0.055,
                        segs=4,
                        rot_euler=(face_sgn * -math.pi * 0.5, 0.0, rot_z),
                    )

    # Glowing Molten-Crimson Yomi Demon Summoning Archway (KG_DemonPortalGlow)
    portal_y = -2.18
    portal_cz = hall_z0 + 1.42
    # Stone threshold rune slab
    add_box(bm_stone, (0.0, -2.40, hall_z0 + 0.03), (2.72, 1.25, 0.07))
    # Glowing planar summoning sigil disk on threshold floor with explicit circular [0..1] UVs
    uv_p = ensure_uvmap(bm_portal)
    rune_r = 0.92
    rune_z = hall_z0 + 0.072
    rune_cy = -2.44
    rune_segs = 14
    c_vert = bm_portal.verts.new((0.0, rune_cy, rune_z))
    ring_verts = []
    for k in range(rune_segs):
        a = k * (math.tau / rune_segs)
        ring_verts.append((bm_portal.verts.new((math.cos(a) * rune_r, rune_cy + math.sin(a) * rune_r, rune_z)),
                           0.5 + 0.48 * math.cos(a), 0.5 + 0.48 * math.sin(a)))
    for k in range(rune_segs):
        nk = (k + 1) % rune_segs
        v1, u1, w1 = ring_verts[k]
        v2, u2, w2 = ring_verts[nk]
        f = bm_portal.faces.new((c_vert, v1, v2))
        for loop, uv in zip(f.loops, [(0.5, 0.5), (u1, w1), (u2, w2)]):
            loop[uv_p].uv = uv

    # Inner dark-iron & vermilion portal arch framing the Yomi vortex
    for sx in (-1.0, 1.0):
        add_box(bm_iron, (sx * 1.18, portal_y, portal_cz), (0.22, 0.28, 2.58))
    add_box(bm_iron, (0.0, portal_y, hall_z0 + 2.66), (2.56, 0.30, 0.24))

    # Glowing Yomi Portal Surface (UV-mapped full [0..1] planar disk/arch quad inside the gatehouse!)
    uv_p = ensure_uvmap(bm_portal)
    p_w, p_z0, p_z1 = 1.08, hall_z0 + 0.08, hall_z0 + 2.56
    pv0 = bm_portal.verts.new((-p_w, portal_y + 0.05, p_z0))
    pv1 = bm_portal.verts.new((p_w, portal_y + 0.05, p_z0))
    pv2 = bm_portal.verts.new((p_w, portal_y + 0.05, p_z1))
    pv3 = bm_portal.verts.new((-p_w, portal_y + 0.05, p_z1))
    pf = bm_portal.faces.new((pv0, pv1, pv2, pv3))
    for loop, uv in zip(pf.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
        loop[uv_p].uv = uv

    # Dark Demon-Fang Arch Spikes around portal frame
    for i in range(5):
        t = (i - 2) * 0.42
        add_cyl(bm_iron, (t, portal_y - 0.10, hall_z0 + 2.48), 0.075, 0.01, 0.24, segs=4, rot_euler=(math.pi, 0.0, 0.0))

    # Flanking Weapon Racks + Spiked Iron Kanabo Clubs on terrace
    add_kanabo_rack(bm_cedar, bm_iron, (-2.22, -2.92, hall_z0), yaw=0.20)
    add_kanabo_rack(bm_cedar, bm_iron, (2.22, -2.92, hall_z0), yaw=-0.20)

    # =========================================================================
    # 3. DOUBLE-TIERED SWEEPING IRIMOYA PAGODA ROOF + HORNS + ONIGAWARA
    # =========================================================================
    # Lower Sweeping Irimoya Roof (~8.2m x 8.2m overall footprint with corner ornaments)
    build_irimoya_roof(
        bm_roof,
        bm_verm,
        bm_gold,
        center_z=4.12,
        eave_w=7.84,
        eave_d=7.82,
        ridge_w=4.20,
        roof_h=1.45,
        corner_lift=0.44,
        num_front_ribs=9,
        num_side_ribs=5,
        has_front_gable=True,
    )

    # Upper Gatehouse Watch-Loft / Romon Balcony (Z=5.12..6.16m)
    loft_z0 = 5.14
    loft_h = 1.00
    add_box(bm_cedar, (0.0, 0.0, loft_z0 + loft_h * 0.5), (4.35, 3.60, loft_h))
    # Vermilion balcony rail & corner posts
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            add_cyl(bm_verm, (sx * 2.20, sy * 1.82, loft_z0 + loft_h * 0.52), 0.14, 0.13, loft_h + 0.10, segs=8)
    # Glowing demon-red upper lattice windows on front & sides
    add_box(bm_ember, (0.0, -1.82, loft_z0 + 0.50), (1.80, 0.05, 0.46))
    for lx in (-0.70, -0.35, 0.0, 0.35, 0.70):
        add_box(bm_cedar, (lx, -1.84, loft_z0 + 0.50), (0.05, 0.06, 0.50))
    for sx in (-1.0, 1.0):
        add_box(bm_ember, (sx * 2.20, 0.0, loft_z0 + 0.50), (0.05, 1.35, 0.42))
        add_box(bm_verm, (sx * 2.32, 0.0, loft_z0 + 0.18), (0.10, 3.70, 0.24))
    add_box(bm_verm, (0.0, -1.96, loft_z0 + 0.18), (4.60, 0.10, 0.24))
    add_box(bm_verm, (0.0, 1.96, loft_z0 + 0.18), (4.60, 0.10, 0.24))

    # Upper Sweeping Irimoya Roof (~6.1m x 5.4m)
    upper_roof_z = 5.98
    upper_roof_h = 1.24
    build_irimoya_roof(
        bm_roof,
        bm_verm,
        bm_gold,
        center_z=upper_roof_z,
        eave_w=6.05,
        eave_d=5.35,
        ridge_w=3.55,
        roof_h=upper_roof_h,
        corner_lift=0.38,
        num_front_ribs=7,
        num_side_ribs=4,
        has_front_gable=False,
    )

    upper_ridge_top = upper_roof_z + upper_roof_h + 0.26

    # Massive Curving Golden-Ivory Oni Horns Crowning the Upper Roof Ridge (reaching ~8.42m!)
    for sx in (-1.0, 1.0):
        hx = sx * 1.60
        # Tarnished gold collar socket on ridge ends
        add_cyl(bm_gold, (hx, 0.0, upper_ridge_top + 0.06), 0.23, 0.19, 0.22, segs=8)
        horn_pts = [
            Vector((hx, 0.0, upper_ridge_top + 0.08)),
            Vector((hx + sx * 0.32, -0.08, upper_ridge_top + 0.30)),
            Vector((hx + sx * 0.48, -0.16, upper_ridge_top + 0.56)),
            Vector((hx + sx * 0.32, -0.24, upper_ridge_top + 0.78)),
            Vector((hx + sx * 0.08, -0.28, upper_ridge_top + 0.92)),
        ]
        add_lofted_tube(bm_horn, horn_pts, [0.18, 0.14, 0.10, 0.055, 0.014], segs=7, cap_start=True, cap_end=True)

    # Central Golden Ridge Flame Crest Finial (Kagura Demon Jewel glowing crimson-gold)
    add_cyl(bm_gold, (0.0, 0.0, upper_ridge_top + 0.12), 0.21, 0.13, 0.20, segs=8)
    add_sphere(bm_ember, (0.0, 0.0, upper_ridge_top + 0.30), (0.14, 0.14, 0.19), u_segs=8, v_segs=5)

    # Fierce Sculpted Gilded Oni Demon Crest (Onigawara) at the Central Gable + Gate Lintel
    add_oni_crest_onigawara(bm_gold, bm_iron, bm_ember, pos=(0.0, -2.96, 5.06), scale=1.18)
    add_oni_crest_onigawara(bm_gold, bm_iron, bm_ember, pos=(0.0, -2.74, 4.02), scale=0.68)

    # =========================================================================
    # 4. ATMOSPHERIC DEMON SHRINE DETAILS
    # =========================================================================
    # Thick twisted Shimenawa rope draped across the gate lintel with 5 crimson-tipped paper Shide
    add_shimenawa_with_shide(
        bm_rope, bm_shide,
        center=(0.0, -2.74, 3.60),
        span=3.10,
        sag_depth=0.28,
        max_radius=0.14,
        num_shide=5,
    )

    # 4 Hanging Blazing Crimson-Amber Chochin Demon Lanterns (KG_ChochinGlow)
    lantern_anchors = [
        (-2.50, -3.44, 4.08, 0.28, 0.26, 0.60),  # Front-left lower eave
        (2.50, -3.44, 4.08, 0.28, 0.26, 0.60),   # Front-right lower eave
        (-1.66, -2.32, 5.94, 0.22, 0.21, 0.48),  # Front-left upper eave
        (1.66, -2.32, 5.94, 0.22, 0.21, 0.48),   # Front-right upper eave
    ]
    for ax, ay, az, clen, rad, lh in lantern_anchors:
        add_chochin_lantern(bm_cedar, bm_chochin, bm_gold, (ax, ay, az), cord_len=clen, radius=rad, height=lh)

    # Twin Iron Braziers Burning with Sculpted Crimson-Gold Embers beside the front stairs
    add_demon_brazier(bm_stone, bm_iron, bm_ember, pos=(-2.48, -3.76, 0.0))
    add_demon_brazier(bm_stone, bm_iron, bm_ember, pos=(2.48, -3.76, 0.0))

    # =========================================================================
    # 5. UV PROJECTION, OBJECT CREATION & CLEAN GROUNDING (minZ == 0.0)
    # =========================================================================
    box_uv_project(bm_stone, 0.36)
    box_uv_project(bm_cedar, 0.42)
    box_uv_project(bm_verm, 0.40)
    box_uv_project(bm_roof, 0.38)
    box_uv_project(bm_gold, 0.70)
    box_uv_project(bm_horn, 0.60)
    box_uv_project(bm_iron, 0.65)
    box_uv_project(bm_rope, 0.85)
    # Note: bm_shide, bm_chochin, bm_portal have explicit custom UV mapping already; project only faces with zero UVs if any
    uv_em = ensure_uvmap(bm_ember)
    for f in bm_ember.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_em].uv = ((co.x * 0.8) % 1.0, (co.z * 0.8) % 1.0)

    objs = [
        bm_to_obj(bm_stone, "DemonBarracks_IshigakiStone", mat_stone, smooth=False),
        bm_to_obj(bm_cedar, "DemonBarracks_CharredTimber", mat_cedar, smooth=False),
        bm_to_obj(bm_verm, "DemonBarracks_VermilionLacquer", mat_verm, smooth=True),
        bm_to_obj(bm_roof, "DemonBarracks_ObsidianKawaraRoof", mat_roof, smooth=False),
        bm_to_obj(bm_gold, "DemonBarracks_TarnishedGold", mat_gold, smooth=True),
        bm_to_obj(bm_horn, "DemonBarracks_OniHorns", mat_horn, smooth=True),
        bm_to_obj(bm_iron, "DemonBarracks_BlackIron", mat_iron, smooth=True),
        bm_to_obj(bm_rope, "DemonBarracks_Shimenawa", mat_rope, smooth=True),
        bm_to_obj(bm_shide, "DemonBarracks_CrimsonShide", mat_shide, smooth=False),
        bm_to_obj(bm_chochin, "DemonBarracks_ChochinGlow", mat_chochin, smooth=True),
        bm_to_obj(bm_portal, "DemonBarracks_DemonPortalGlow", mat_portal, smooth=False),
        bm_to_obj(bm_ember, "DemonBarracks_BrazierEmbers", mat_ember, smooth=True),
    ]

    # Exact grounding: shift all meshes along Z so minZ == 0.0 (exports to minY == 0.0 in glTF)
    min_z = min((o.matrix_world @ v.co).z for o in objs for v in o.data.vertices)
    if abs(min_z) > 1e-6:
        for o in objs:
            o.location.z -= min_z
        bpy.context.view_layer.update()
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Measure final Blender bounds & triangle count
    mins = Vector((float("inf"), float("inf"), float("inf")))
    maxs = Vector((float("-inf"), float("-inf"), float("-inf")))
    total_tris = 0
    for o in objs:
        for v in o.data.vertices:
            co = o.matrix_world @ v.co
            mins.x = min(mins.x, co.x)
            mins.y = min(mins.y, co.y)
            mins.z = min(mins.z, co.z)
            maxs.x = max(maxs.x, co.x)
            maxs.y = max(maxs.y, co.y)
            maxs.z = max(maxs.z, co.z)
        for p in o.data.polygons:
            total_tris += max(0, len(p.vertices) - 2)

    ext = maxs - mins
    print(f"Scene bounds (Blender XYZ): ext=({ext.x:.3f}, {ext.y:.3f}, {ext.z:.3f})m | minZ={mins.z:.6f} | tris={total_tris}")

    # =========================================================================
    # 6. EXPORT GLB (WEBP quality=88, Y-up, OPAQUE materials)
    # =========================================================================
    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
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
    post_patch_glb_opaque(OUT_GLB)

    # Verify GLB directly
    verify_glb(OUT_GLB)

    # =========================================================================
    # 7. RENDER EEVEE PREVIEW PNGs (Day 3/4 Hero + Dramatic Dusk)
    # =========================================================================
    render_preview(objs, mins, maxs, PREVIEW_DAY_PNG, night=False)
    render_preview(objs, mins, maxs, PREVIEW_NIGHT_PNG, night=True)


def post_patch_glb_opaque(glb_path: Path):
    """Ensure every material in the GLB has alphaMode='OPAQUE'."""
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


def verify_glb(glb_path: Path):
    """Verify exported GLB bounds, minY == 0.0, WebP textures, UVMap, alphaMode, and triangle count."""
    data = glb_path.read_bytes()
    magic, version, total_len = struct.unpack_from("<III", data, 0)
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

    # Check UV0 present on every primitive
    for m in gltf.get("meshes", []):
        for p in m.get("primitives", []):
            assert "TEXCOORD_0" in p.get("attributes", {}), f"Mesh {m.get('name')} missing TEXCOORD_0!"

    # Check alphaMode OPAQUE
    for mat in gltf.get("materials", []):
        assert mat.get("alphaMode") == "OPAQUE", f"Material {mat.get('name')} alphaMode != OPAQUE"

    # Check WebP images
    imgs = gltf.get("images", [])
    webp_count = 0
    for idx, img in enumerate(imgs):
        assert img.get("mimeType") == "image/webp", f"Image[{idx}] {img.get('name')} mimeType={img.get('mimeType')}"
        bv = gltf["bufferViews"][img["bufferView"]]
        raw_img = bin_c[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]]
        assert raw_img[:4] == b"RIFF" and raw_img[8:12] == b"WEBP", f"Image[{idx}] invalid WEBP header"
        webp_count += 1

    # Check Y-up bounds from accessors (assuming baked transforms or checking node translations)
    min_y = float("inf")
    max_y = float("-inf")
    min_x = min_z = float("inf")
    max_x = max_z = float("-inf")
    for n in gltf.get("nodes", []):
        if "mesh" not in n:
            continue
        tx, ty, tz = n.get("translation", [0.0, 0.0, 0.0])
        for p in gltf["meshes"][n["mesh"]].get("primitives", []):
            acc = gltf["accessors"][p["attributes"]["POSITION"]]
            amn = acc["min"]
            amx = acc["max"]
            min_x = min(min_x, amn[0] + tx)
            max_x = max(max_x, amx[0] + tx)
            min_y = min(min_y, amn[1] + ty)
            max_y = max(max_y, amx[1] + ty)
            min_z = min(min_z, amn[2] + tz)
            max_z = max(max_z, amx[2] + tz)

    size_kb = glb_path.stat().st_size / 1024.0
    print(
        f"VERIFIED GLB {glb_path.name}: {size_kb:.1f} KB | tris={tris} | "
        f"glTF bounds=({max_x - min_x:.3f}, {max_y - min_y:.3f}, {max_z - min_z:.3f})m | "
        f"minY={min_y:.6f} | mats={len(gltf.get('materials', []))} (all OPAQUE) | "
        f"webp_imgs={webp_count}/{len(imgs)}"
    )
    assert abs(min_y) < 1e-4, f"Expected minY == 0.0, got {min_y}"
    assert 4500 <= tris <= 8500, f"Triangle count {tris} outside [4500, 8500]!"


def render_preview(objs, mins: Vector, maxs: Vector, out_png: Path, night: bool = False):
    """Render an EEVEE 900x900 studio preview image for visual QA."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 900
    scene.render.resolution_y = 900
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = str(out_png)

    world = bpy.data.worlds.new("PreviewWorld")
    bg = world.node_tree.nodes.get("Background")
    if bg:
        if night:
            bg.inputs["Color"].default_value = (0.025, 0.028, 0.048, 1.0)
            bg.inputs["Strength"].default_value = 0.45
        else:
            bg.inputs["Color"].default_value = (0.18, 0.20, 0.24, 1.0)
            bg.inputs["Strength"].default_value = 0.85
    scene.world = world

    # Ground plane for grounding contact shadow
    bm_g = bmesh.new()
    bmesh.ops.create_grid(bm_g, x_segments=1, y_segments=1, size=12.0)
    g_mesh = bpy.data.meshes.new("GroundPlane")
    bm_g.to_mesh(g_mesh)
    bm_g.free()
    g_obj = bpy.data.objects.new("GroundPlane", g_mesh)
    g_obj.location.z = -0.002
    scene.collection.objects.link(g_obj)
    g_mat = bpy.data.materials.new("GroundMat")
    g_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.06, 0.06, 0.07, 1.0)
    g_mat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.92
    g_obj.data.materials.append(g_mat)

    center = (mins + maxs) * 0.5
    center.z += 0.2
    radius = (maxs - mins).length * 0.5

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 45.0
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam_obj)

    yaw = math.radians(28.0)
    pitch = math.radians(18.0)
    cam_dir = Vector((
        math.cos(pitch) * math.sin(yaw),
        -math.cos(pitch) * math.cos(yaw),
        math.sin(pitch),
    ))
    dist = radius / math.sin(cam_data.angle * 0.5) * 1.06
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
        add_sun("MoonSun", (42.0, 0.0, 35.0), 0.75, (0.55, 0.68, 1.0))
        add_sun("RimSun", (35.0, 0.0, 175.0), 0.90, (1.0, 0.45, 0.30))
        # Crimson portal & brazier point lights for dramatic night render
        for lname, loc, energy, col in [
            ("PortalGlowPt", (0.0, -2.6, 2.8), 160.0, (1.0, 0.14, 0.06)),
            ("BrazierLPt", (-2.48, -3.86, 1.05), 75.0, (1.0, 0.35, 0.08)),
            ("BrazierRPt", (2.48, -3.86, 1.05), 75.0, (1.0, 0.35, 0.08)),
        ]:
            pt = bpy.data.lights.new(lname, type="POINT")
            pt.energy = energy
            pt.color = col
            po = bpy.data.objects.new(lname, pt)
            po.location = loc
            scene.collection.objects.link(po)
            lights.append(po)
    else:
        add_sun("KeySun", (46.0, 0.0, 32.0), 3.4, (1.0, 0.95, 0.88))
        add_sun("FillSun", (60.0, 0.0, -110.0), 1.2, (0.72, 0.82, 1.0))
        add_sun("RimSun", (35.0, 0.0, 175.0), 1.8, (1.0, 0.88, 0.75))

    bpy.ops.render.render(write_still=True)

    for obj in [cam_obj, g_obj] + lights:
        bpy.data.objects.remove(obj, do_unlink=True)
    print(f"Rendered preview PNG: {out_png}")


if __name__ == "__main__":
    build_demon_barracks()
