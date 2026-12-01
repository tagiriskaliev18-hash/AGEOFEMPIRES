"""Blender 5.3 headless upgrade for Japanese guardian statues & Samurai dojo props:
  1. bldg_jp_tc.glb     -> Replace goofy 0 A.D. `han_civic_center_bixies.001` with sculpted
                           museum-grade Japanese Stone Komainu (A-gyo & Un-gyo) on tiered granite pedestals.
  2. bldg_jp_dojo.glb   -> Replace Chinese `han_shield_02` / `han_shield_02.001` with Samurai Katanakake
                           weapon racks (Katana + Wakizashi + crimson cord tassels) & wooden Tate pavise shields.
  3. bldg_jp_shrine.glb -> Add sculpted Stone Komainu guardian pair (A-gyo & Un-gyo) flanking the front
                           approach cleanly without obstructing Torii or shrine stairs.
  4. Render 3 crisp EEVEE preview PNGs into scratch directory & verify all 3 GLBs.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import struct
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import blender_export_all as base

REPO_ROOT = base.REPO_ROOT
MODELS_DIR = base.MODELS_DIR
TEX_DIR = base.OPT_TEX_DIR / "komainu_granite_512"
SCRATCH_DIR = Path(
    r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch"
)

TC_GLB = MODELS_DIR / "bldg_jp_tc.glb"
DOJO_GLB = MODELS_DIR / "bldg_jp_dojo.glb"
SHRINE_GLB = MODELS_DIR / "bldg_jp_shrine.glb"

PREVIEW_KOMAINU = SCRATCH_DIR / "komainu_closeup.png"
PREVIEW_TC = SCRATCH_DIR / "tc_komainu_preview.png"
PREVIEW_SHRINE = SCRATCH_DIR / "shrine_komainu_preview.png"


# ---------------------------------------------------------------------------
# Procedural 512x512 Weathered Blue-Grey Granite & Prop Textures (PNG packed)
# ---------------------------------------------------------------------------

def _save_png(arr: np.ndarray, path: Path, colorspace: str = "sRGB") -> Path:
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
    return path


def _height_to_normal(height: np.ndarray, strength: float = 1.6) -> np.ndarray:
    h_pad = np.pad(height, 1, mode="wrap")
    dx = (h_pad[1:-1, 2:] - h_pad[1:-1, :-2]) * strength
    dy = (h_pad[2:, 1:-1] - h_pad[:-2, 1:-1]) * strength
    nz = np.ones_like(dx)
    inv_len = 1.0 / np.sqrt(dx * dx + dy * dy + nz * nz + 1e-8)
    out = np.zeros((height.shape[0], height.shape[1], 3), dtype=np.float32)
    out[..., 0] = (-dx * inv_len) * 0.5 + 0.5
    out[..., 1] = (dy * inv_len) * 0.5 + 0.5
    out[..., 2] = (nz * inv_len) * 0.5 + 0.5
    return out


def _box_blur_wrap(arr: np.ndarray, radius: int, passes: int = 2) -> np.ndarray:
    """Fast seamless periodic box blur using np.roll (isotropic, zero directional stripes)."""
    out = arr.astype(np.float32, copy=True)
    for _ in range(passes):
        acc = np.zeros_like(out)
        count = 0
        for dy in range(-radius, radius + 1):
            for dx in range(-radius, radius + 1):
                acc += np.roll(np.roll(out, dy, axis=0), dx, axis=1)
                count += 1
        out = acc / float(count)
    return out


def ensure_komainu_textures(res: int = 512) -> dict[str, Path]:
    """Generate 512x512 isotropic weathered blue-grey granite Base + Normal + Moss + Wood PNGs."""
    TEX_DIR.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(4207)

    yy, xx = np.mgrid[0:res, 0:res].astype(np.float32)
    v = yy / float(res - 1)

    # Isotropic multi-scale granite mineral grain (zero directional striping)
    coarse = _box_blur_wrap(rng.uniform(0.0, 1.0, (res, res)), radius=7, passes=2)
    medium = _box_blur_wrap(rng.uniform(0.0, 1.0, (res, res)), radius=2, passes=2)
    fine = rng.normal(0.0, 0.045, (res, res)).astype(np.float32)
    biotite = (rng.random((res, res)) < 0.085).astype(np.float32) * (-0.12)
    quartz = (rng.random((res, res)) < 0.065).astype(np.float32) * 0.095

    def norm01(a: np.ndarray) -> np.ndarray:
        lo, hi = float(a.min()), float(a.max())
        return (a - lo) / max(hi - lo, 1e-5)

    coarse_n = norm01(coarse)
    medium_n = norm01(medium)

    # Blue-grey temple granite palette (#7d848b -> #969ea6)
    c_dark = np.array([0x7D / 255.0, 0x84 / 255.0, 0x8B / 255.0], dtype=np.float32)
    c_light = np.array([0x96 / 255.0, 0x9E / 255.0, 0xA6 / 255.0], dtype=np.float32)
    stone_mix = np.clip(0.55 * coarse_n + 0.45 * medium_n + fine, 0.0, 1.0)
    granite_rgb = c_dark[None, None, :] * (1.0 - stone_mix[..., None]) + c_light[None, None, :] * stone_mix[..., None]

    # Subtle chisel pitting + biotite/quartz crystalline flecks
    chisel_pit = np.clip((0.38 - medium_n) * 0.45, 0.0, 0.14)
    granite_rgb -= chisel_pit[..., None]
    granite_rgb += (biotite + quartz)[..., None]

    # Warm olive-lichen / moss flecks concentrated near base (v < 0.28)
    lichen_noise = norm01(_box_blur_wrap(rng.uniform(0.0, 1.0, (res, res)), radius=4, passes=2))
    base_zone = np.clip(1.0 - v / 0.28, 0.0, 1.0)
    lichen_mask = np.clip((lichen_noise - 0.54) * 2.5, 0.0, 1.0) * (0.18 + 0.82 * base_zone)
    lichen_col = np.array([0.42, 0.47, 0.31], dtype=np.float32)
    granite_rgb = granite_rgb * (1.0 - lichen_mask[..., None] * 0.55) + lichen_col[None, None, :] * (lichen_mask[..., None] * 0.55)
    granite_rgb = np.clip(granite_rgb, 0.04, 0.95)

    granite_height = np.clip(0.45 * coarse_n + 0.40 * medium_n + fine * 1.3, 0.0, 1.0)
    granite_norm = _height_to_normal(granite_height, strength=1.2)

    # 256x256 weathered temple moss texture for pedestal crevice trim
    mres = 256
    moss_var = norm01(_box_blur_wrap(rng.uniform(0.0, 1.0, (mres, mres)), radius=4, passes=2))
    moss_fine = rng.normal(0.0, 0.03, (mres, mres)).astype(np.float32)
    moss_dark = np.array([0.23, 0.30, 0.15], dtype=np.float32)
    moss_bright = np.array([0.38, 0.46, 0.25], dtype=np.float32)
    moss_rgb = moss_dark[None, None, :] * (1.0 - moss_var[..., None]) + moss_bright[None, None, :] * moss_var[..., None]
    moss_rgb = np.clip(moss_rgb + moss_fine[..., None], 0.02, 0.90)

    # 256x256 cedar wood texture for Dojo Tate shield & Katanakake rack
    myy, mxx = np.mgrid[0:mres, 0:mres].astype(np.float32)
    mu = mxx / float(mres - 1)
    wood_var = norm01(_box_blur_wrap(rng.uniform(0.0, 1.0, (mres, mres)), radius=3, passes=2))
    wood_grain = 0.5 + 0.5 * np.sin(mu * 2.0 * math.pi * 22.0 + wood_var * 5.0)
    wood_a = np.array([0.16, 0.09, 0.055], dtype=np.float32)
    wood_b = np.array([0.27, 0.16, 0.095], dtype=np.float32)
    wood_rgb = wood_a[None, None, :] * (1.0 - wood_grain[..., None]) + wood_b[None, None, :] * wood_grain[..., None]

    return {
        "granite_base": _save_png(granite_rgb, TEX_DIR / "komainu_granite_base.png", "sRGB"),
        "granite_norm": _save_png(granite_norm[::2, ::2], TEX_DIR / "komainu_granite_norm.png", "Non-Color"),
        "moss_base": _save_png(moss_rgb, TEX_DIR / "komainu_moss_base.png", "sRGB"),
        "wood_base": _save_png(wood_rgb, TEX_DIR / "dojo_cedar_base.png", "sRGB"),
    }


def _load_packed_image(path: Path, colorspace: str = "sRGB") -> bpy.types.Image:
    img = bpy.data.images.load(str(path), check_existing=True)
    img.colorspace_settings.name = colorspace
    if img.packed_file is None:
        img.pack()
    return img


def make_komainu_materials(tex_paths: dict[str, Path]) -> tuple[bpy.types.Material, bpy.types.Material]:
    """Create matte weathered temple granite & moss accent PBR materials."""
    # Granite Stone Material
    mat_stone = bpy.data.materials.new("Komainu_Granite")
    mat_stone.use_nodes = True
    nt = mat_stone.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.86
    bsdf.inputs["Metallic"].default_value = 0.02
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "UVMap"

    t_base = nt.nodes.new("ShaderNodeTexImage")
    t_base.name = "BaseTex"
    t_base.image = _load_packed_image(tex_paths["granite_base"], "sRGB")
    nt.links.new(uv.outputs["UV"], t_base.inputs["Vector"])
    nt.links.new(t_base.outputs["Color"], bsdf.inputs["Base Color"])

    t_norm = nt.nodes.new("ShaderNodeTexImage")
    t_norm.image = _load_packed_image(tex_paths["granite_norm"], "Non-Color")
    nt.links.new(uv.outputs["UV"], t_norm.inputs["Vector"])
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.55
    nt.links.new(t_norm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    # Moss / Lichen Crevice Material
    mat_moss = bpy.data.materials.new("Komainu_Moss")
    mat_moss.use_nodes = True
    mnt = mat_moss.node_tree
    mnt.nodes.clear()
    mout = mnt.nodes.new("ShaderNodeOutputMaterial")
    mbsdf = mnt.nodes.new("ShaderNodeBsdfPrincipled")
    mbsdf.inputs["Roughness"].default_value = 0.92
    mbsdf.inputs["Metallic"].default_value = 0.0
    mnt.links.new(mbsdf.outputs["BSDF"], mout.inputs["Surface"])

    muv = mnt.nodes.new("ShaderNodeUVMap")
    muv.uv_map = "UVMap"
    mt_base = mnt.nodes.new("ShaderNodeTexImage")
    mt_base.name = "BaseTex"
    mt_base.image = _load_packed_image(tex_paths["moss_base"], "sRGB")
    mnt.links.new(muv.outputs["UV"], mt_base.inputs["Vector"])
    mnt.links.new(mt_base.outputs["Color"], mbsdf.inputs["Base Color"])

    return mat_stone, mat_moss


def make_dojo_prop_materials(tex_paths: dict[str, Path]) -> dict[str, bpy.types.Material]:
    """Materials for Samurai Katanakake weapon racks & wooden Tate pavise shields."""
    mats: dict[str, bpy.types.Material] = {}

    def simple_mat(name: str, color: tuple[float, float, float, float], rough: float, metallic: float = 0.0):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metallic
        return m

    # Dark weathered cedar wood (textured)
    m_wood = bpy.data.materials.new("Dojo_TateCedar")
    m_wood.use_nodes = True
    nt = m_wood.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.78
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = _load_packed_image(tex_paths["wood_base"], "sRGB")
    nt.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    mats["wood"] = m_wood

    mats["lacquer"] = simple_mat("Dojo_BlackLacquer", (0.025, 0.025, 0.028, 1.0), rough=0.24, metallic=0.05)
    mats["steel"] = simple_mat("Dojo_TamahaganeSteel", (0.62, 0.65, 0.70, 1.0), rough=0.22, metallic=0.90)
    mats["brass"] = simple_mat("Dojo_BrassFittings", (0.68, 0.50, 0.16, 1.0), rough=0.32, metallic=0.88)
    mats["iron"] = simple_mat("Dojo_ForgedIron", (0.09, 0.095, 0.105, 1.0), rough=0.48, metallic=0.80)
    mats["cord"] = simple_mat("Dojo_CrimsonCord", (0.48, 0.045, 0.04, 1.0), rough=0.72, metallic=0.0)
    return mats


# ---------------------------------------------------------------------------
# BMesh Organic & Architectural Sculpting Primitives
# ---------------------------------------------------------------------------

def _ensure_uvmap(bm: bmesh.types.BMesh):
    return bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")


def _project_komainu_uvs(bm: bmesh.types.BMesh, max_z: float = 1.35) -> None:
    """Box-project UVs with normalized height v-bias so weathering/moss reads naturally near base."""
    uv_layer = _ensure_uvmap(bm)
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u = co.x * 1.45 + 0.5
                v_raw = co.y * 1.45 + 0.5
            elif ax >= ay and ax >= az:
                u = co.y * 1.45 + 0.5
                v_raw = co.z / max_z
            else:
                u = co.x * 1.45 + 0.5
                v_raw = co.z / max_z
            # Preserve lower-z weathering band for stone base & pedestal faces
            v = 0.04 + 0.92 * min(max(co.z / max_z * 0.75 + (v_raw % 1.0) * 0.25, 0.0), 1.0)
            loop[uv_layer].uv = (u % 1.0, v)


def _add_beveled_slab(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    bevel: float = 0.015,
    mat_idx: int = 0,
    smooth_bevel: bool = False,
) -> list[bmesh.types.BMVert]:
    before_v = set(bm.verts)
    before_f = set(bm.faces)
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    bmesh.ops.scale(bm, vec=size, verts=verts)
    if bevel > 0.0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect="EDGES")
    new_v = [v for v in bm.verts if v not in before_v]
    bmesh.ops.translate(bm, vec=center, verts=new_v)
    for f in bm.faces:
        if f not in before_f:
            f.material_index = mat_idx
            f.smooth = smooth_bevel and (f.calc_area() < 0.015)
    return new_v


def _add_ellipsoid(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    radii: tuple[float, float, float],
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
    u_segs: int = 12,
    v_segs: int = 8,
    mat_idx: int = 0,
    smooth: bool = True,
    taper_z: tuple[float, float] | None = None,
) -> list[bmesh.types.BMVert]:
    before_f = set(bm.faces)
    res = bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=1.0)
    verts = res["verts"]
    for v in verts:
        s_xy = 1.0
        if taper_z is not None:
            t = (v.co.z + 1.0) * 0.5
            s_xy = taper_z[0] * (1.0 - t) + taper_z[1] * t
        v.co.x *= radii[0] * s_xy
        v.co.y *= radii[1] * s_xy
        v.co.z *= radii[2]
    if rot_euler != (0.0, 0.0, 0.0):
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Euler(rot_euler, "XYZ").to_matrix(), verts=verts)
    bmesh.ops.translate(bm, vec=center, verts=verts)
    for f in bm.faces:
        if f not in before_f:
            f.material_index = mat_idx
            f.smooth = smooth
    return verts


def _add_lofted_tube(
    bm: bmesh.types.BMesh,
    rings: list[tuple[Vector, Vector, float, float]],
    segs: int = 10,
    cap_start: bool = True,
    cap_end: bool = True,
    mat_idx: int = 0,
    smooth: bool = True,
) -> list[bmesh.types.BMVert]:
    """Create an organic lofted cross-section tube along (center, tangent, rx, ry) rings."""
    loop_verts: list[list[bmesh.types.BMVert]] = []
    all_verts: list[bmesh.types.BMVert] = []
    for pos, tangent, rx, ry in rings:
        t = tangent.normalized()
        ref = Vector((1.0, 0.0, 0.0)) if abs(t.x) < 0.85 else Vector((0.0, 1.0, 0.0))
        side = t.cross(ref).normalized()
        up_l = side.cross(t).normalized()
        ring_v = []
        for i in range(segs):
            ang = 2.0 * math.pi * i / segs
            pt = pos + side * (math.cos(ang) * rx) + up_l * (math.sin(ang) * ry)
            v = bm.verts.new(pt)
            ring_v.append(v)
            all_verts.append(v)
        loop_verts.append(ring_v)

    for r_idx in range(len(loop_verts) - 1):
        r0 = loop_verts[r_idx]
        r1 = loop_verts[r_idx + 1]
        for i in range(segs):
            j = (i + 1) % segs
            f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            f.material_index = mat_idx
            f.smooth = smooth

    if cap_start:
        f0 = bm.faces.new(list(reversed(loop_verts[0])))
        f0.material_index = mat_idx
        f0.smooth = smooth
    if cap_end:
        f1 = bm.faces.new(loop_verts[-1])
        f1.material_index = mat_idx
        f1.smooth = smooth
    return all_verts


def _add_makige_curl(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    normal_dir: tuple[float, float, float],
    radius: float = 0.036,
    height: float = 0.030,
    spin: float = 1.0,
    mat_idx: int = 0,
) -> None:
    """Sculpt a crisp carved Japanese Shishi spiral *makige* curl rosette (~18 tris)."""
    segs = 6
    rings = 1
    nvec = Vector(normal_dir).normalized()
    quat = nvec.to_track_quat("Z", "Y")
    rot_m = quat.to_matrix()
    cvec = Vector(center)

    ring_lists: list[list[bmesh.types.BMVert]] = []
    for r_i in range(rings):
        frac = 0.62
        rad = radius * 0.56
        z_base = height * 0.72
        r_verts = []
        for s_i in range(segs):
            ang = 2.0 * math.pi * s_i / segs + spin * 1.1
            ridge = 1.0 + 0.22 * math.sin(ang + 2.8 * spin)
            local = Vector((math.cos(ang) * rad * ridge, math.sin(ang) * rad * ridge, z_base))
            v = bm.verts.new(cvec + rot_m @ local)
            r_verts.append(v)
        ring_lists.append(r_verts)

    base_ring = []
    for s_i in range(segs):
        ang = 2.0 * math.pi * s_i / segs
        ridge = 1.0 + 0.14 * math.sin(ang + 0.8 * spin)
        local = Vector((math.cos(ang) * radius * 0.96 * ridge, math.sin(ang) * radius * 0.96 * ridge, -0.009))
        base_ring.append(bm.verts.new(cvec + rot_m @ local))
    all_rings = [base_ring] + ring_lists

    for r_i in range(len(all_rings) - 1):
        r0 = all_rings[r_i]
        r1 = all_rings[r_i + 1]
        for s_i in range(segs):
            s_j = (s_i + 1) % segs
            f = bm.faces.new((r0[s_i], r0[s_j], r1[s_j], r1[s_i]))
            f.material_index = mat_idx
            f.smooth = True

    apex = bm.verts.new(cvec + rot_m @ Vector((0.0, 0.0, height * 1.12)))
    top_r = all_rings[-1]
    for s_i in range(segs):
        s_j = (s_i + 1) % segs
        f = bm.faces.new((top_r[s_i], top_r[s_j], apex))
        f.material_index = mat_idx
        f.smooth = True


def _add_carved_paw(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    scale: float = 1.0,
    yaw: float = 0.0,
    tilt_x: float = 0.0,
    mat_idx: int = 0,
) -> None:
    """Sculpt a 4-toed carved stone lion paw resting on z_base or gripping an orb."""
    local_bm = bmesh.new()
    # Palm heel pad
    _add_ellipsoid(local_bm, (0.0, 0.015 * scale, 0.032 * scale), (0.056 * scale, 0.062 * scale, 0.032 * scale), u_segs=6, v_segs=4, mat_idx=mat_idx)
    # 4 splayed sculpted lion toes
    for tx, ty, tz, rx, ry, rz in [
        (-0.044, -0.038, 0.022, 0.019, 0.032, 0.021),
        (-0.015, -0.048, 0.024, 0.020, 0.036, 0.022),
        (0.015, -0.048, 0.024, 0.020, 0.036, 0.022),
        (0.044, -0.038, 0.022, 0.019, 0.032, 0.021),
    ]:
        _add_ellipsoid(
            local_bm,
            (tx * scale, ty * scale, tz * scale),
            (rx * scale, ry * scale, rz * scale),
            rot_euler=(0.18, 0.0, -tx * 3.0),
            u_segs=5,
            v_segs=3,
            mat_idx=mat_idx,
        )
    rot_m = Euler((tilt_x, 0.0, yaw), "XYZ").to_matrix()
    bmesh.ops.rotate(local_bm, cent=(0, 0, 0), matrix=rot_m, verts=local_bm.verts)
    bmesh.ops.translate(local_bm, vec=center, verts=local_bm.verts)

    vert_map = {}
    for v in local_bm.verts:
        vert_map[v] = bm.verts.new(v.co)
    for f in local_bm.faces:
        nf = bm.faces.new([vert_map[v] for v in f.verts])
        nf.material_index = f.material_index
        nf.smooth = f.smooth
    local_bm.free()


# ---------------------------------------------------------------------------
# Primary Hero Sculpt: Japanese Stone Komainu (Shishi) Guardian Lion
# ---------------------------------------------------------------------------

def build_komainu_statue(
    name: str,
    open_mouth: bool = True,
    with_orb: bool = True,
    mat_stone: bpy.types.Material | None = None,
    mat_moss: bpy.types.Material | None = None,
    scale: float = 1.0,
) -> bpy.types.Object:
    """Sculpt a majestic Japanese Stone Komainu Guardian Lion (2,200-3,000 tris) facing -Y, grounded at Z=0."""
    bm = bmesh.new()
    m_stone = 0
    m_moss = 1 if mat_moss is not None else 0

    # -----------------------------------------------------------------------
    # 1. Tiered Carved Granite Pedestal (台座) Z = 0.000 .. 0.340
    # -----------------------------------------------------------------------
    _add_beveled_slab(bm, (0.0, 0.0, 0.055), (0.60, 0.88, 0.11), bevel=0.016, mat_idx=m_stone)
    _add_beveled_slab(bm, (0.0, 0.0, 0.114), (0.54, 0.82, 0.016), bevel=0.0, mat_idx=m_moss)

    _add_beveled_slab(bm, (0.0, 0.0, 0.180), (0.48, 0.76, 0.12), bevel=0.0, mat_idx=m_moss)
    for sx in (-0.23, 0.23):
        for sy in (-0.37, 0.37):
            _add_beveled_slab(bm, (sx, sy, 0.180), (0.075, 0.075, 0.125), bevel=0.0, mat_idx=m_stone)
    for sy in (-0.388, 0.388):
        _add_beveled_slab(bm, (0.0, sy, 0.180), (0.31, 0.022, 0.072), bevel=0.0, mat_idx=m_stone)
    for sx in (-0.248, 0.248):
        _add_beveled_slab(bm, (sx, 0.0, 0.180), (0.022, 0.56, 0.072), bevel=0.0, mat_idx=m_stone)

    _add_beveled_slab(bm, (0.0, 0.0, 0.252), (0.53, 0.81, 0.028), bevel=0.0, mat_idx=m_stone)
    _add_beveled_slab(bm, (0.0, 0.0, 0.300), (0.56, 0.84, 0.080), bevel=0.016, mat_idx=m_stone)

    # -----------------------------------------------------------------------
    # 2. Seated Muscular Lion Body (Pelvis, Haunches, Spine, Broad Chest)
    # -----------------------------------------------------------------------
    _add_lofted_tube(
        bm,
        rings=[
            (Vector((0.0, 0.18, 0.42)), Vector((0.0, -0.35, 0.90)), 0.155, 0.145),
            (Vector((0.0, 0.13, 0.54)), Vector((0.0, -0.42, 0.90)), 0.140, 0.135),
            (Vector((0.0, 0.05, 0.67)), Vector((0.0, -0.45, 0.92)), 0.150, 0.142),
            (Vector((0.0, -0.04, 0.80)), Vector((0.0, -0.30, 0.95)), 0.185, 0.170),
            (Vector((0.0, -0.07, 0.92)), Vector((0.0, -0.10, 1.00)), 0.138, 0.132),
        ],
        segs=8,
        mat_idx=m_stone,
    )
    _add_ellipsoid(bm, (0.0, -0.08, 0.79), (0.198, 0.168, 0.178), rot_euler=(-0.22, 0.0, 0.0), u_segs=8, v_segs=5, mat_idx=m_stone)
    for sx in (-1.0, 1.0):
        _add_ellipsoid(bm, (sx * 0.145, -0.065, 0.805), (0.088, 0.098, 0.115), rot_euler=(0.12, sx * -0.14, 0.0), u_segs=6, v_segs=4, mat_idx=m_stone)
        _add_ellipsoid(bm, (sx * 0.150, 0.13, 0.48), (0.095, 0.145, 0.125), rot_euler=(0.35, sx * 0.10, sx * -0.18), u_segs=7, v_segs=5, mat_idx=m_stone)
        _add_ellipsoid(bm, (sx * 0.160, 0.12, 0.39), (0.055, 0.130, 0.055), rot_euler=(0.05, 0.0, sx * -0.15), u_segs=6, v_segs=4, mat_idx=m_stone)
        _add_carved_paw(bm, (sx * 0.155, 0.00, 0.340), scale=0.92, yaw=sx * 0.14, mat_idx=m_stone)

    # -----------------------------------------------------------------------
    # 3. Vertical Columnar Forelegs, Paws & Carved Brocade Spirit Orb
    # -----------------------------------------------------------------------
    _add_lofted_tube(
        bm,
        rings=[
            (Vector((-0.148, -0.075, 0.81)), Vector((0.0, -0.10, -1.0)), 0.076, 0.078),
            (Vector((-0.145, -0.10, 0.63)), Vector((0.0, -0.15, -1.0)), 0.064, 0.066),
            (Vector((-0.140, -0.14, 0.47)), Vector((0.0, -0.22, -1.0)), 0.056, 0.058),
            (Vector((-0.140, -0.17, 0.365)), Vector((0.0, -0.10, -1.0)), 0.054, 0.056),
        ],
        segs=6,
        mat_idx=m_stone,
    )
    _add_carved_paw(bm, (-0.140, -0.22, 0.340), scale=1.05, yaw=-0.06, mat_idx=m_stone)

    if with_orb:
        orb_c = Vector((0.140, -0.245, 0.452))
        orb_r = 0.112
        _add_ellipsoid(bm, tuple(orb_c), (orb_r, orb_r, orb_r), u_segs=10, v_segs=6, mat_idx=m_stone)
        for rot_b in [(0.0, 0.0, 0.0), (0.0, math.pi * 0.5, 0.3)]:
            _add_ellipsoid(bm, tuple(orb_c), (orb_r * 1.03, orb_r * 1.03, 0.018), rot_euler=rot_b, u_segs=10, v_segs=3, mat_idx=m_stone)
        _add_lofted_tube(
            bm,
            rings=[
                (Vector((0.148, -0.075, 0.81)), Vector((0.0, -0.18, -1.0)), 0.076, 0.078),
                (Vector((0.145, -0.13, 0.67)), Vector((0.0, -0.35, -0.9)), 0.064, 0.066),
                (Vector((0.140, -0.19, 0.58)), Vector((0.0, -0.35, -0.9)), 0.056, 0.058),
            ],
            segs=6,
            mat_idx=m_stone,
        )
        _add_carved_paw(bm, (0.140, -0.235, 0.548), scale=1.02, yaw=0.06, tilt_x=0.34, mat_idx=m_stone)
    else:
        _add_lofted_tube(
            bm,
            rings=[
                (Vector((0.148, -0.075, 0.81)), Vector((0.0, -0.10, -1.0)), 0.076, 0.078),
                (Vector((0.145, -0.10, 0.63)), Vector((0.0, -0.15, -1.0)), 0.064, 0.066),
                (Vector((0.140, -0.14, 0.47)), Vector((0.0, -0.22, -1.0)), 0.056, 0.058),
                (Vector((0.140, -0.17, 0.365)), Vector((0.0, -0.10, -1.0)), 0.054, 0.056),
            ],
            segs=6,
            mat_idx=m_stone,
        )
        _add_carved_paw(bm, (0.140, -0.22, 0.340), scale=1.05, yaw=0.06, mat_idx=m_stone)

    # -----------------------------------------------------------------------
    # 4. Carved Stone Brocade Chest Collar (前掛け) + Suzu Temple Bell + Tassels
    # -----------------------------------------------------------------------
    collar_pts = []
    for k in range(7):
        ang = -1.35 + (2.70 * k / 6.0)
        cx = math.sin(ang) * 0.178
        cy = -0.065 - math.cos(ang) * 0.165
        cz = 0.895 - math.cos(ang) * 0.055
        tang = Vector((math.cos(ang), math.sin(ang), 0.15))
        collar_pts.append((Vector((cx, cy, cz)), tang, 0.024, 0.028))
    _add_lofted_tube(bm, collar_pts, segs=5, mat_idx=m_stone)
    _add_ellipsoid(bm, (0.0, -0.245, 0.785), (0.050, 0.048, 0.054), u_segs=7, v_segs=5, mat_idx=m_stone)
    _add_ellipsoid(bm, (0.0, -0.245, 0.785), (0.054, 0.052, 0.012), u_segs=7, v_segs=3, mat_idx=m_stone)
    for sx in (-1.0, 1.0):
        _add_lofted_tube(
            bm,
            rings=[
                (Vector((sx * 0.065, -0.228, 0.825)), Vector((sx * 0.15, 0.15, -1.0)), 0.018, 0.016),
                (Vector((sx * 0.085, -0.232, 0.750)), Vector((sx * 0.12, 0.10, -1.0)), 0.024, 0.018),
                (Vector((sx * 0.095, -0.225, 0.680)), Vector((0.0, 0.05, -1.0)), 0.026, 0.016),
            ],
            segs=5,
            mat_idx=m_stone,
        )

    # -----------------------------------------------------------------------
    # 5. Fierce Japanese Shishi Lion Head (A-gyo open vs Un-gyo closed jaw)
    # -----------------------------------------------------------------------
    _add_ellipsoid(bm, (0.0, -0.065, 0.97), (0.130, 0.125, 0.105), rot_euler=(-0.15, 0.0, 0.0), u_segs=7, v_segs=5, mat_idx=m_stone)
    _add_ellipsoid(bm, (0.0, -0.105, 1.115), (0.148, 0.145, 0.132), rot_euler=(0.08, 0.0, 0.0), u_segs=8, v_segs=6, mat_idx=m_stone)

    for sx in (-1.0, 1.0):
        _add_ellipsoid(bm, (sx * 0.115, -0.165, 1.075), (0.055, 0.065, 0.052), rot_euler=(0.1, 0.0, sx * -0.25), u_segs=6, v_segs=4, mat_idx=m_stone)
        _add_ellipsoid(bm, (sx * 0.066, -0.215, 1.158), (0.054, 0.036, 0.025), rot_euler=(0.15, sx * 0.28, sx * -0.22), u_segs=6, v_segs=3, mat_idx=m_stone)
        _add_ellipsoid(bm, (sx * 0.068, -0.218, 1.108), (0.038, 0.024, 0.014), rot_euler=(0.0, sx * -0.10, sx * -0.15), u_segs=5, v_segs=3, mat_idx=m_stone)
        _add_ellipsoid(bm, (sx * 0.066, -0.218, 1.132), (0.026, 0.024, 0.025), u_segs=6, v_segs=4, mat_idx=m_stone)
        _add_ellipsoid(
            bm,
            (sx * 0.122, -0.075, 1.235),
            (0.032, 0.044, 0.068),
            rot_euler=(0.24, sx * -0.34, sx * -0.20),
            u_segs=6,
            v_segs=4,
            taper_z=(1.1, 0.25),
            mat_idx=m_stone,
        )

    _add_ellipsoid(bm, (0.0, -0.240, 1.072), (0.086, 0.072, 0.050), rot_euler=(0.10, 0.0, 0.0), u_segs=7, v_segs=5, mat_idx=m_stone)
    _add_ellipsoid(bm, (0.0, -0.278, 1.106), (0.042, 0.038, 0.030), rot_euler=(0.25, 0.0, 0.0), u_segs=6, v_segs=4, mat_idx=m_stone)
    for sx in (-1.0, 1.0):
        _add_ellipsoid(bm, (sx * 0.036, -0.288, 1.092), (0.022, 0.022, 0.020), u_segs=5, v_segs=3, mat_idx=m_stone)
        _add_ellipsoid(bm, (sx * 0.056, -0.258, 1.052), (0.040, 0.042, 0.028), u_segs=5, v_segs=4, mat_idx=m_stone)

    if open_mouth:
        _add_ellipsoid(bm, (0.0, -0.205, 0.946), (0.074, 0.082, 0.034), rot_euler=(-0.62, 0.0, 0.0), u_segs=6, v_segs=4, mat_idx=m_stone)
        _add_ellipsoid(bm, (0.0, -0.252, 0.910), (0.046, 0.032, 0.028), rot_euler=(-0.45, 0.0, 0.0), u_segs=6, v_segs=3, mat_idx=m_stone)
        _add_ellipsoid(bm, (0.0, -0.232, 0.985), (0.032, 0.048, 0.015), rot_euler=(-0.42, 0.0, 0.0), u_segs=6, v_segs=3, mat_idx=m_stone)
        for sx in (-1.0, 1.0):
            _add_ellipsoid(
                bm, (sx * 0.048, -0.268, 1.020), (0.011, 0.011, 0.024),
                rot_euler=(0.15, 0.0, 0.0), u_segs=5, v_segs=3, taper_z=(0.2, 1.1), mat_idx=m_stone
            )
            _add_ellipsoid(
                bm, (sx * 0.044, -0.254, 0.968), (0.010, 0.010, 0.020),
                rot_euler=(-0.50, 0.0, 0.0), u_segs=5, v_segs=3, taper_z=(1.1, 0.2), mat_idx=m_stone
            )
        _add_ellipsoid(bm, (0.0, -0.280, 1.030), (0.036, 0.010, 0.012), u_segs=5, v_segs=3, mat_idx=m_stone)
    else:
        _add_ellipsoid(bm, (0.0, -0.232, 1.016), (0.078, 0.072, 0.034), rot_euler=(0.06, 0.0, 0.0), u_segs=6, v_segs=4, mat_idx=m_stone)
        _add_ellipsoid(bm, (0.0, -0.258, 0.988), (0.046, 0.036, 0.024), rot_euler=(0.15, 0.0, 0.0), u_segs=6, v_segs=3, mat_idx=m_stone)
        for sx in (-1.0, 1.0):
            _add_ellipsoid(bm, (sx * 0.056, -0.262, 1.028), (0.011, 0.012, 0.016), u_segs=5, v_segs=3, mat_idx=m_stone)

    # -----------------------------------------------------------------------
    # 6. Curly Spiral *Makige* Mane (24 refined spiral curls) & Flame Tail
    # -----------------------------------------------------------------------
    curl_specs = [
        ((0.0, -0.155, 1.240), (0.0, -0.40, 0.92), 0.039, 0.030, 1.0),
        ((-0.075, -0.140, 1.225), (-0.45, -0.35, 0.85), 0.036, 0.028, -1.0),
        ((0.075, -0.140, 1.225), (0.45, -0.35, 0.85), 0.036, 0.028, 1.0),
        ((-0.145, -0.140, 1.155), (-0.90, -0.30, 0.25), 0.036, 0.029, -1.0),
        ((0.145, -0.140, 1.155), (0.90, -0.30, 0.25), 0.036, 0.029, 1.0),
        ((-0.156, -0.130, 1.075), (-0.92, -0.30, -0.10), 0.038, 0.030, 1.0),
        ((0.156, -0.130, 1.075), (0.92, -0.30, -0.10), 0.038, 0.030, -1.0),
        ((-0.142, -0.145, 0.995), (-0.82, -0.45, -0.30), 0.034, 0.027, -1.0),
        ((0.142, -0.145, 0.995), (0.82, -0.45, -0.30), 0.034, 0.027, 1.0),
        ((-0.135, -0.055, 1.125), (-0.95, 0.15, 0.15), 0.039, 0.030, 1.0),
        ((0.135, -0.055, 1.125), (0.95, 0.15, 0.15), 0.039, 0.030, -1.0),
        ((-0.145, -0.045, 1.020), (-0.94, 0.15, -0.10), 0.039, 0.030, -1.0),
        ((0.145, -0.045, 1.020), (0.94, 0.15, -0.10), 0.039, 0.030, 1.0),
        ((0.0, 0.025, 1.190), (0.0, 0.80, 0.60), 0.044, 0.032, 1.0),
        ((-0.075, 0.018, 1.130), (-0.50, 0.80, 0.30), 0.040, 0.030, -1.0),
        ((0.075, 0.018, 1.130), (0.50, 0.80, 0.30), 0.040, 0.030, 1.0),
        ((0.0, 0.055, 1.045), (0.0, 0.95, 0.25), 0.044, 0.032, -1.0),
        ((0.0, 0.075, 0.930), (0.0, 0.95, 0.10), 0.042, 0.030, 1.0),
        ((-0.165, -0.015, 0.900), (-0.92, 0.25, 0.25), 0.038, 0.029, 1.0),
        ((0.165, -0.015, 0.900), (0.92, 0.25, 0.25), 0.038, 0.029, -1.0),
        ((-0.185, -0.035, 0.805), (-0.96, 0.10, -0.10), 0.036, 0.028, -1.0),
        ((0.185, -0.035, 0.805), (0.96, 0.10, -0.10), 0.036, 0.028, 1.0),
        ((-0.185, 0.145, 0.525), (-0.95, 0.20, 0.15), 0.036, 0.028, 1.0),
        ((0.185, 0.145, 0.525), (0.95, 0.20, 0.15), 0.036, 0.028, -1.0),
    ]
    for c_pos, c_norm, c_rad, c_h, c_spin in curl_specs:
        _add_makige_curl(bm, c_pos, c_norm, radius=c_rad, height=c_h, spin=c_spin, mat_idx=m_stone)

    _add_lofted_tube(
        bm,
        rings=[
            (Vector((0.0, 0.245, 0.44)), Vector((0.0, 0.35, 0.90)), 0.050, 0.046),
            (Vector((0.0, 0.285, 0.58)), Vector((0.0, 0.10, 1.00)), 0.054, 0.048),
            (Vector((0.0, 0.275, 0.74)), Vector((0.0, -0.25, 0.96)), 0.058, 0.050),
            (Vector((0.0, 0.220, 0.88)), Vector((0.0, -0.55, 0.80)), 0.052, 0.046),
        ],
        segs=6,
        mat_idx=m_stone,
    )
    for fx, fy, fz, rad_s in [
        (0.0, 0.185, 0.955, 0.060),
        (-0.070, 0.225, 0.895, 0.048),
        (0.070, 0.225, 0.895, 0.048),
    ]:
        _add_ellipsoid(bm, (fx, fy, fz), (rad_s * 0.85, rad_s, rad_s * 1.15), rot_euler=(0.4, 0.0, 0.0), u_segs=6, v_segs=4, mat_idx=m_stone)
        _add_makige_curl(bm, (fx, fy + 0.030, fz), (fx * 2.5, 0.85, 0.45), radius=rad_s * 0.74, height=0.030, spin=1.0 if fx >= 0 else -1.0, mat_idx=m_stone)

    if scale != 1.0:
        bmesh.ops.scale(bm, vec=(scale, scale, scale), verts=bm.verts)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _project_komainu_uvs(bm, max_z=1.35 * scale)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat_stone is not None:
        obj.data.materials.append(mat_stone)
    if mat_moss is not None:
        obj.data.materials.append(mat_moss)
    return obj


# ---------------------------------------------------------------------------
# Samurai Katanakake Weapon Rack + Wooden Tate Pavise Shield (for Dojo)
# ---------------------------------------------------------------------------

def build_samurai_weapon_rack_and_tate(
    name: str,
    mats: dict[str, bpy.types.Material],
) -> bpy.types.Object:
    """Build a Samurai Katanakake weapon rack (Katana + Wakizashi + crimson tassels) & leaning wooden Tate shield."""
    bm = bmesh.new()
    mat_order = ["wood", "lacquer", "steel", "brass", "iron", "cord"]
    m_idx = {k: i for i, k in enumerate(mat_order)}

    # --- 1. Katanakake Rack (centered around rx=-0.22, y=0.0, grounded at z=0.0) ---
    rx = -0.22
    # Two splayed base feet & lower mortise crossbars
    for sx in (-0.20, 0.20):
        _add_beveled_slab(bm, (rx + sx, 0.0, 0.025), (0.055, 0.30, 0.05), bevel=0.008, mat_idx=m_idx["lacquer"])
        # Upright notched stanchions
        _add_beveled_slab(bm, (rx + sx, 0.0, 0.33), (0.042, 0.052, 0.58), bevel=0.008, mat_idx=m_idx["lacquer"])
        # Top curved rack horns
        _add_beveled_slab(bm, (rx + sx, -0.015, 0.63), (0.040, 0.070, 0.04), bevel=0.008, mat_idx=m_idx["lacquer"])
    _add_beveled_slab(bm, (rx, 0.0, 0.11), (0.44, 0.042, 0.055), bevel=0.006, mat_idx=m_idx["lacquer"])
    _add_beveled_slab(bm, (rx, 0.03, 0.38), (0.42, 0.032, 0.040), bevel=0.006, mat_idx=m_idx["lacquer"])

    # Helper to add curved Japanese sword (Katana / Wakizashi)
    def add_sword(z_pos: float, length: float, curvature: float, sheathed: bool):
        segs = 10
        pts = []
        for i in range(segs + 1):
            t = i / float(segs)
            px = rx + (-0.5 * length + length * t)
            pz = z_pos + curvature * (4.0 * (t - 0.5) ** 2 - 1.0) * (-1.0)
            pts.append((px, pz))
        # Blade or Lacquered Scabbard (Saya)
        blade_len_idx = int(segs * 0.72)
        blade_rings = []
        for i in range(blade_len_idx + 1):
            px, pz = pts[i]
            tang = Vector((1.0, 0.0, 0.0))
            rad_y = 0.014 if sheathed else 0.006
            rad_z = 0.020 if sheathed else 0.016
            blade_rings.append((Vector((px, -0.018, pz)), tang, rad_y, rad_z))
        _add_lofted_tube(bm, blade_rings, segs=6, mat_idx=m_idx["lacquer" if sheathed else "steel"], smooth=True)
        # Brass Habaki / Kojiri tip
        _add_beveled_slab(bm, (pts[blade_len_idx][0], -0.018, pts[blade_len_idx][1]), (0.022, 0.024, 0.038), bevel=0.004, mat_idx=m_idx["brass"])
        # Tsuba handguard disc
        tx, tz = pts[blade_len_idx]
        _add_ellipsoid(bm, (tx + 0.018, -0.018, tz), (0.008, 0.040, 0.042), u_segs=10, v_segs=6, mat_idx=m_idx["brass"], smooth=True)
        # Wrapped Tsuka hilt
        hilt_rings = []
        for i in range(blade_len_idx, segs + 1):
            px, pz = pts[i]
            hilt_rings.append((Vector((px, -0.018, pz)), Vector((1.0, 0.0, 0.0)), 0.015, 0.019))
        _add_lofted_tube(bm, hilt_rings, segs=8, mat_idx=m_idx["cord" if not sheathed else "lacquer"], smooth=True)
        # Pommel Kashira cap
        _add_beveled_slab(bm, (pts[-1][0], -0.018, pts[-1][1]), (0.020, 0.028, 0.034), bevel=0.004, mat_idx=m_idx["brass"])

    # Upper bare Katana + Lower black-lacquered Wakizashi
    add_sword(z_pos=0.58, length=0.86, curvature=0.028, sheathed=False)
    add_sword(z_pos=0.41, length=0.62, curvature=0.018, sheathed=True)

    # Draped crimson Sageo cord tassels hanging from rack horns
    for sx in (-0.18, 0.18):
        _add_lofted_tube(
            bm,
            rings=[
                (Vector((rx + sx, -0.025, 0.56)), Vector((0.0, -0.2, -1.0)), 0.012, 0.012),
                (Vector((rx + sx + 0.01, -0.035, 0.43)), Vector((0.0, 0.0, -1.0)), 0.014, 0.014),
                (Vector((rx + sx + 0.015, -0.030, 0.30)), Vector((0.0, 0.0, -1.0)), 0.020, 0.018),
            ],
            segs=7,
            mat_idx=m_idx["cord"],
        )

    # --- 2. Wooden Tate Pavise Shield leaning beside the rack (x=+0.48, grounded at z=0.0) ---
    tx_c = 0.48
    t_bm = bmesh.new()
    # Bowed vertical plank body
    for px in (-0.12, 0.0, 0.12):
        _add_beveled_slab(t_bm, (px, 0.0, 0.40), (0.118, 0.042, 0.80), bevel=0.008, mat_idx=m_idx["wood"])
    # Horizontal forged-iron reinforcement straps & brass rivets
    for sz in (0.12, 0.42, 0.70):
        _add_beveled_slab(t_bm, (0.0, -0.022, sz), (0.37, 0.016, 0.042), bevel=0.004, mat_idx=m_idx["iron"])
        for rvx in (-0.14, 0.0, 0.14):
            _add_ellipsoid(t_bm, (rvx, -0.032, sz), (0.011, 0.008, 0.011), u_segs=6, v_segs=4, mat_idx=m_idx["brass"])
    # Angled top archer-deflection lip
    _add_beveled_slab(t_bm, (0.0, -0.028, 0.81), (0.37, 0.056, 0.044), bevel=0.006, mat_idx=m_idx["iron"])
    # Lean main shield face gently back (+0.15 rad tilts top toward +Y)
    bmesh.ops.rotate(t_bm, cent=(0.0, 0.0, 0.0), matrix=Euler((0.15, 0.0, 0.0), "XYZ").to_matrix(), verts=t_bm.verts)
    # Add rear prop strut explicitly in a separate sub-bmesh so no shield vertices get caught!
    strut_bm = bmesh.new()
    _add_beveled_slab(strut_bm, (0.0, 0.0, 0.27), (0.048, 0.042, 0.54), bevel=0.005, mat_idx=m_idx["wood"])
    bmesh.ops.rotate(strut_bm, cent=(0.0, 0.0, 0.50), matrix=Euler((0.42, 0.0, 0.0), "XYZ").to_matrix(), verts=strut_bm.verts)
    bmesh.ops.translate(strut_bm, vec=(0.0, 0.085, 0.0), verts=strut_bm.verts)
    svmap = {v: t_bm.verts.new(v.co) for v in strut_bm.verts}
    for f in strut_bm.faces:
        nf = t_bm.faces.new([svmap[v] for v in f.verts])
        nf.material_index = f.material_index
        nf.smooth = f.smooth
    strut_bm.free()
    # Clamp min z of Tate to 0.0 and place at x=tx_c, y=-0.02
    min_tz = min(v.co.z for v in t_bm.verts)
    bmesh.ops.translate(t_bm, vec=(tx_c, -0.02, -min_tz), verts=t_bm.verts)

    vmap = {v: bm.verts.new(v.co) for v in t_bm.verts}
    for f in t_bm.faces:
        nf = bm.faces.new([vmap[v] for v in f.verts])
        nf.material_index = f.material_index
        nf.smooth = f.smooth
    t_bm.free()

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv_layer = _ensure_uvmap(bm)
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = ((co.x * 2.0 + 0.5) % 1.0, (co.z * 1.4) % 1.0)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    for k in mat_order:
        obj.data.materials.append(mats[k])
    return obj


# ---------------------------------------------------------------------------
# Import / Alpha-Preserving Export & Verification Helpers
# ---------------------------------------------------------------------------

def _preserve_imported_player_alpha() -> None:
    """Re-link Alpha on imported materials whose BaseTex carries player-color alpha (<1.0)."""
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        bc_in = bsdf.inputs.get("Base Color")
        a_in = bsdf.inputs.get("Alpha")
        if not bc_in or not a_in or not bc_in.links or a_in.links:
            continue
        src_node = bc_in.links[0].from_node
        if src_node.type == "TEX_IMAGE" and src_node.image is not None:
            img = src_node.image
            if img.channels >= 4:
                px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
                if float(px[:, 3].min()) < 0.999:
                    nt.links.new(src_node.outputs["Alpha"], a_in)
                    print(f"  Preserved player-color alpha link on {mat.name} ({img.name})")


def _pack_all_images() -> None:
    for img in bpy.data.images:
        if img.source in ("FILE", "GENERATED") and img.packed_file is None and img.size[0] > 0:
            try:
                img.pack()
            except Exception:
                pass


def _purge_orphans() -> None:
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for item in list(coll):
            if item.users == 0:
                coll.remove(item)


def _patch_png_into_glb(glb_path: Path, png_map: dict[str, Path]) -> None:
    """Replace specified image bufferViews in a GLB with exact lossless 512x512 PNG bytes."""
    raw = glb_path.read_bytes()
    magic, version, _ = struct.unpack_from("<III", raw, 0)
    assert magic == 0x46546C67
    json_len, json_type = struct.unpack_from("<II", raw, 12)
    assert json_type == 0x4E4F534A
    gltf = json.loads(raw[20 : 20 + json_len].decode("utf-8"))

    bin_off = 20 + json_len
    bin_len, bin_type = struct.unpack_from("<II", raw, bin_off)
    assert bin_type == 0x004E4942
    bin_buf = bytearray(raw[bin_off + 8 : bin_off + 8 + bin_len])

    for img in gltf.get("images", []):
        iname = img.get("name", "")
        for key, png_path in png_map.items():
            if key in iname and png_path.exists():
                png_bytes = png_path.read_bytes()
                while len(bin_buf) % 4 != 0:
                    bin_buf.append(0)
                new_off = len(bin_buf)
                bin_buf.extend(png_bytes)
                bv_idx = len(gltf["bufferViews"])
                gltf["bufferViews"].append({"buffer": 0, "byteOffset": new_off, "byteLength": len(png_bytes)})
                img["bufferView"] = bv_idx
                img["mimeType"] = "image/png"
                break

    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)
    gltf["buffers"][0]["byteLength"] = len(bin_buf)

    new_json = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(new_json) % 4 != 0:
        new_json += b" "
    total_len = 12 + 8 + len(new_json) + 8 + len(bin_buf)

    with open(glb_path, "wb") as f:
        f.write(struct.pack("<III", magic, version, total_len))
        f.write(struct.pack("<II", len(new_json), 0x4E4F534A))
        f.write(new_json)
        f.write(struct.pack("<II", len(bin_buf), 0x004E4942))
        f.write(bin_buf)


def _export_glb_clean(out_path: Path, png_map: dict[str, Path] | None = None) -> None:
    _preserve_imported_player_alpha()
    _pack_all_images()
    _purge_orphans()
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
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
    if png_map:
        _patch_png_into_glb(out_path, png_map)
    base.post_patch_glb_materials(out_path)


def _measure_bixie_islands(bix_obj: bpy.types.Object) -> dict[str, dict]:
    mw = bix_obj.matrix_world
    left_pts = [mw @ v.co for v in bix_obj.data.vertices if (mw @ v.co).x < 0.0]
    right_pts = [mw @ v.co for v in bix_obj.data.vertices if (mw @ v.co).x >= 0.0]
    out = {}
    for side, pts in [("left", left_pts), ("right", right_pts)]:
        xs = [p.x for p in pts]
        ys = [p.y for p in pts]
        zs = [p.z for p in pts]
        out[side] = {
            "min": (min(xs), min(ys), min(zs)),
            "max": (max(xs), max(ys), max(zs)),
            "center": ((min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5),
        }
    return out


def _raycast_surface_z(obj: bpy.types.Object, x: float, y: float, z_start: float = 3.0) -> float | None:
    deps = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    inv = obj.matrix_world.inverted()
    hit, loc, _, _ = ev.ray_cast(inv @ Vector((x, y, z_start)), Vector((0.0, 0.0, -1.0)))
    if not hit:
        return None
    return (obj.matrix_world @ loc).z


def _count_tris(obj: bpy.types.Object) -> int:
    return sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)


# ---------------------------------------------------------------------------
# EEVEE Preview Rendering
# ---------------------------------------------------------------------------

def render_eevee_preview(
    out_png: Path,
    target_center: Vector,
    radius: float,
    yaw_deg: float,
    pitch_deg: float,
    size: tuple[int, int] = (1280, 960),
    ground_z: float = 0.0,
) -> None:
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = size[0]
    scene.render.resolution_y = size[1]
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = str(out_png)

    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.05

    world = bpy.data.worlds.new("PreviewWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.36, 0.44, 0.54, 1.0)
        bg.inputs["Strength"].default_value = 0.72
    scene.world = world

    # Ground plane
    gm = bpy.data.meshes.new("PreviewGround")
    gb = bmesh.new()
    bmesh.ops.create_grid(gb, x_segments=1, y_segments=1, size=24.0)
    gb.to_mesh(gm)
    gb.free()
    gobj = bpy.data.objects.new("PreviewGround", gm)
    gobj.location.z = ground_z - 0.002
    scene.collection.objects.link(gobj)
    gmat = bpy.data.materials.new("PreviewGroundMat")
    gmat.use_nodes = True
    gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.16, 0.18, 0.14, 1.0)
    gmat.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.90
    gobj.data.materials.append(gmat)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 50.0
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam_obj)
    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    cam_dir = Vector((math.cos(pitch) * math.sin(yaw), -math.cos(pitch) * math.cos(yaw), math.sin(pitch)))
    dist = radius / math.sin(cam_data.angle * 0.5) * 1.02
    cam_obj.location = target_center + cam_dir * dist
    cam_obj.rotation_euler = (target_center - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj

    lights = []
    for lname, rot_deg, energy, col in [
        ("KeySun", (44.0, 0.0, 32.0), 3.4, (1.0, 0.95, 0.88)),
        ("FillSun", (58.0, 0.0, -115.0), 1.4, (0.70, 0.82, 1.0)),
        ("RimSun", (32.0, 0.0, 170.0), 1.8, (1.0, 0.88, 0.74)),
    ]:
        ld = bpy.data.lights.new(lname, type="SUN")
        ld.energy = energy
        ld.color = col
        lo = bpy.data.objects.new(lname, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)
        lights.append(lo)

    bpy.ops.render.render(write_still=True)

    for o in [cam_obj, gobj] + lights:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.worlds.remove(world, do_unlink=True)
    print(f"Rendered preview: {out_png}")


# ---------------------------------------------------------------------------
# Main Upgrade Workflows
# ---------------------------------------------------------------------------

def _remove_by_prefix(prefixes: tuple[str, ...]) -> None:
    for obj in list(bpy.data.objects):
        if any(obj.name.startswith(p) for p in prefixes):
            bpy.data.objects.remove(obj, do_unlink=True)


def upgrade_all() -> None:
    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    tex_paths = ensure_komainu_textures(512)
    komainu_png_map = {"komainu_granite_base": tex_paths["granite_base"]}

    # =======================================================================
    # 0. Render Standalone Close-Up Preview of Komainu Pair (A-gyo & Un-gyo)
    # =======================================================================
    base.reset_scene()
    mat_stone, mat_moss = make_komainu_materials(tex_paths)
    k_left = build_komainu_statue("Komainu_Agyo_Preview", open_mouth=True, with_orb=True, mat_stone=mat_stone, mat_moss=mat_moss)
    k_left.location = (-0.58, 0.0, 0.0)
    k_left.rotation_euler = (0.0, 0.0, math.radians(-10.0))
    k_right = build_komainu_statue("Komainu_Ungyo_Preview", open_mouth=False, with_orb=False, mat_stone=mat_stone, mat_moss=mat_moss)
    k_right.location = (0.58, 0.0, 0.0)
    k_right.rotation_euler = (0.0, 0.0, math.radians(10.0))
    bpy.context.view_layer.update()
    print(f"Komainu tris: A-gyo={_count_tris(k_left)}, Un-gyo={_count_tris(k_right)}")
    render_eevee_preview(
        PREVIEW_KOMAINU,
        target_center=Vector((0.0, -0.05, 0.66)),
        radius=1.08,
        yaw_deg=24.0,
        pitch_deg=15.0,
        size=(1280, 900),
        ground_z=0.0,
    )

    # =======================================================================
    # 1. Upgrade bldg_jp_tc.glb (Town Center)
    # =======================================================================
    print("\n--- Upgrading bldg_jp_tc.glb ---")
    base.reset_scene()
    bpy.ops.import_scene.gltf(filepath=str(TC_GLB))
    tc_main = bpy.data.objects["han_civic_center"]
    bix_obj = bpy.data.objects.get("han_civic_center_bixies.001")
    if bix_obj is not None:
        islands = _measure_bixie_islands(bix_obj)
        for side, info in islands.items():
            print(f"  Measured old bixie {side}: min={tuple(round(v, 4) for v in info['min'])}, max={tuple(round(v, 4) for v in info['max'])}, center={tuple(round(v, 4) for v in info['center'])}")
        bpy.data.objects.remove(bix_obj, do_unlink=True)
    _remove_by_prefix(("TC_Komainu_",))

    # Measure flat pier Z at exact Komainu placement (-1.74, -3.22) and (+1.74, -3.22)
    pier_lz = _raycast_surface_z(tc_main, -1.74, -3.22) or 1.000
    pier_rz = _raycast_surface_z(tc_main, 1.74, -3.22) or 1.000
    print(f"  Measured TC stair pier Z: L={pier_lz:.4f}, R={pier_rz:.4f}")

    mat_stone, mat_moss = make_komainu_materials(tex_paths)
    tc_komainu_l = build_komainu_statue("TC_Komainu_Agyo", open_mouth=True, with_orb=True, mat_stone=mat_stone, mat_moss=mat_moss, scale=1.0)
    tc_komainu_l.location = (-1.74, -3.22, pier_lz)
    tc_komainu_l.rotation_euler = (0.0, 0.0, 0.0)

    tc_komainu_r = build_komainu_statue("TC_Komainu_Ungyo", open_mouth=False, with_orb=False, mat_stone=mat_stone, mat_moss=mat_moss, scale=1.0)
    tc_komainu_r.location = (1.74, -3.22, pier_rz)
    tc_komainu_r.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()

    _export_glb_clean(TC_GLB, png_map=komainu_png_map)
    render_eevee_preview(
        PREVIEW_TC,
        target_center=Vector((0.0, -2.65, 1.85)),
        radius=4.1,
        yaw_deg=26.0,
        pitch_deg=18.0,
        size=(1280, 960),
        ground_z=0.0,
    )

    # =======================================================================
    # 2. Upgrade bldg_jp_dojo.glb (Samurai Barracks)
    # =======================================================================
    print("\n--- Upgrading bldg_jp_dojo.glb ---")
    base.reset_scene()
    bpy.ops.import_scene.gltf(filepath=str(DOJO_GLB))

    for sname in ("han_shield_02", "han_shield_02.001"):
        so = bpy.data.objects.get(sname)
        if so is not None:
            print(f"  Removing old Dojo shield {sname} at {tuple(round(v, 3) for v in so.location)}")
            bpy.data.objects.remove(so, do_unlink=True)
    _remove_by_prefix(("Dojo_Katanakake_",))

    dojo_mats = make_dojo_prop_materials(tex_paths)
    rack_front = build_samurai_weapon_rack_and_tate("Dojo_Katanakake_Tate_Front", dojo_mats)
    rack_front.location = (-2.28, -3.86, 0.0)
    rack_front.rotation_euler = (0.0, 0.0, 0.0)

    rack_court = build_samurai_weapon_rack_and_tate("Dojo_Katanakake_Tate_Court", dojo_mats)
    rack_court.location = (1.56, 0.78, 0.0)
    rack_court.rotation_euler = (0.0, 0.0, math.radians(-24.0))
    bpy.context.view_layer.update()

    _export_glb_clean(DOJO_GLB)
    render_eevee_preview(
        SCRATCH_DIR / "dojo_props_preview.png",
        target_center=Vector((-1.95, -3.55, 0.55)),
        radius=1.8,
        yaw_deg=24.0,
        pitch_deg=18.0,
        size=(960, 720),
        ground_z=0.0,
    )

    # =======================================================================
    # 3. Upgrade bldg_jp_shrine.glb (Shinto Shrine)
    # =======================================================================
    print("\n--- Upgrading bldg_jp_shrine.glb ---")
    base.reset_scene()
    bpy.ops.import_scene.gltf(filepath=str(SHRINE_GLB))
    _remove_by_prefix(("Shrine_Komainu_",))

    mat_stone, mat_moss = make_komainu_materials(tex_paths)
    # Slightly smaller guardian pair (scale=0.84 -> ~1.13m tall) flanking the Torii gate cleanly
    sh_komainu_l = build_komainu_statue("Shrine_Komainu_Agyo", open_mouth=True, with_orb=True, mat_stone=mat_stone, mat_moss=mat_moss, scale=0.84)
    sh_komainu_l.location = (-2.25, -6.20, 0.0)
    sh_komainu_l.rotation_euler = (0.0, 0.0, 0.0)

    sh_komainu_r = build_komainu_statue("Shrine_Komainu_Ungyo", open_mouth=False, with_orb=False, mat_stone=mat_stone, mat_moss=mat_moss, scale=0.84)
    sh_komainu_r.location = (2.25, -6.20, 0.0)
    sh_komainu_r.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()

    _export_glb_clean(SHRINE_GLB, png_map=komainu_png_map)
    render_eevee_preview(
        PREVIEW_SHRINE,
        target_center=Vector((0.0, -4.60, 1.55)),
        radius=4.5,
        yaw_deg=24.0,
        pitch_deg=17.0,
        size=(1280, 960),
        ground_z=0.0,
    )

    # =======================================================================
    # 4. Verify All 3 Exported GLBs
    # =======================================================================
    print("\n--- Verifying Exported GLBs ---")
    for glb_path in (TC_GLB, DOJO_GLB, SHRINE_GLB):
        raw = glb_path.read_bytes()
        assert raw[:4] == b"glTF", f"{glb_path.name}: invalid magic {raw[:4]!r}"
        size_kb = glb_path.stat().st_size / 1024.0
        assert size_kb < 3072.0, f"{glb_path.name}: exceeds 3 MB ({size_kb:.1f} KB)"

        json_len, _ = struct.unpack_from("<II", raw, 12)
        gltf = json.loads(raw[20 : 20 + json_len].decode("utf-8"))
        tris = sum(
            gltf["accessors"][prim["indices"]]["count"] // 3
            for mesh in gltf.get("meshes", [])
            for prim in mesh.get("primitives", [])
            if "indices" in prim
        )
        imgs = gltf.get("images", [])
        mimes = sorted({im.get("mimeType", "") for im in imgs})
        print(f"VERIFIED {glb_path.name}: magic=b'glTF', size={size_kb:.1f} KB, tris={tris}, imgs={len(imgs)} ({mimes})")


if __name__ == "__main__":
    upgrade_all()
