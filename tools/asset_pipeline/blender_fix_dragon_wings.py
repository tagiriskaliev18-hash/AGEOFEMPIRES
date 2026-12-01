"""
Blender 5.3 Standalone Dragon Wing Animation Fixer for Hero Shiro & Dragon Kansai
==================================================================================
Rebuilds `game/public/assets/models/unit_hero_shiro.glb` with articulated 2-segment
wing bones (`WingL_Upper`, `WingL_Outer` and `WingR_Upper`, `WingR_Outer`), smooth
organic skinning across `Kansai_Dragon_Wings`, and dramatic, unmistakable wing-flap
keyframes across all 10 animation clips:
  Idle, Walk, Run, Fly, Attack, Attack2, CastSlam, CastDevour, CastSummon, Death.

Also renders a 2-frame wing-flap proof (`dragon_wings_up.png` & `dragon_wings_down.png`)
to the scratch folder and copies the exported GLB to `game/dist/assets/models/unit_hero_shiro.glb`.

Run via:
  "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --python-exit-code 1 --python tools\\asset_pipeline\\blender_fix_dragon_wings.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import shutil
import struct
import tempfile

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = REPO_ROOT / "game" / "public" / "assets" / "models"
DIST_MODELS_DIR = REPO_ROOT / "game" / "dist" / "assets" / "models"
SCRATCH_DIR = Path(r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch")

YUMI_GLB = MODELS_DIR / "unit_yumi.glb"
SAMURAI_GLB = MODELS_DIR / "unit_samurai.glb"
OUT_SHIRO = MODELS_DIR / "unit_hero_shiro.glb"
OUT_SHIRO_DIST = DIST_MODELS_DIR / "unit_hero_shiro.glb"

TEX_SIZE = 1024
TMP_TEX_DIR = Path(tempfile.mkdtemp(prefix="fix_dragon_wings_"))


# ==============================================================================
# 1. MATH, EASING & PROCEDURAL 1024x1024 PBR TEXTURE ENGINE
# ==============================================================================

def clamp01(x: float) -> float:
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def smoothstep(x: float) -> float:
    x = clamp01(x)
    return x * x * (3.0 - 2.0 * x)


def smootherstep(x: float) -> float:
    x = clamp01(x)
    return x * x * x * (x * (x * 6.0 - 15.0) + 10.0)


def ease_out_cubic(x: float) -> float:
    x = clamp01(x)
    return 1.0 - (1.0 - x) ** 3


def ease_in_out_cubic(x: float) -> float:
    x = clamp01(x)
    return 4.0 * x * x * x if x < 0.5 else 1.0 - ((-2.0 * x + 2.0) ** 3) * 0.5


def catmull_rom(points, samples_per_seg=3):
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
                2.0 * p1
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            rad = max(0.002, 0.5 * (
                2.0 * r1
                + (-r0 + r2) * t
                + (2.0 * r0 - 5.0 * r1 + 4.0 * r2 - r3) * t2
                + (-r0 + 3.0 * r1 - 3.0 * r2 + r3) * t3
            ))
            out.append((pos, rad) if is_tuple else pos)
    return out


def _hash_noise(gx, gy, seed=0.0):
    n = np.sin(gx * 127.1 + gy * 311.7 + seed * 74.7) * 43758.5453123
    return n - np.floor(n)


def fbm2d(u, v, octaves=4, freq=6.0, seed=0.0):
    acc = np.zeros_like(u, dtype=np.float32)
    amp = 0.5
    norm = 0.0
    f = float(freq)
    for o in range(octaves):
        x, y = u * f, v * f
        xi, yi = np.floor(x), np.floor(y)
        xf, yf = x - xi, y - yi
        sx = xf * xf * (3.0 - 2.0 * xf)
        sy = yf * yf * (3.0 - 2.0 * yf)
        ix0, iy0 = np.mod(xi, f), np.mod(yi, f)
        ix1, iy1 = np.mod(xi + 1.0, f), np.mod(yi + 1.0, f)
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


def height_to_normal(h: np.ndarray, strength: float = 3.2) -> np.ndarray:
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nz = np.ones_like(h, dtype=np.float32)
    nx, ny = -gx, -gy
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgb = np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1)
    return np.clip(rgb, 0.0, 1.0).astype(np.float32)


def build_uv_grid(size: int = TEX_SIZE):
    lin = np.linspace(0.0, 1.0, size, endpoint=False, dtype=np.float32)
    return np.meshgrid(lin, lin)


def array_to_image(name: str, rgb_or_rgba: np.ndarray, is_data: bool = False):
    h, w = rgb_or_rgba.shape[:2]
    if rgb_or_rgba.ndim == 2:
        rgba = np.stack([rgb_or_rgba, rgb_or_rgba, rgb_or_rgba, np.ones_like(rgb_or_rgba)], axis=-1)
    elif rgb_or_rgba.shape[2] == 3:
        rgba = np.concatenate([rgb_or_rgba, np.ones((h, w, 1), dtype=np.float32)], axis=-1)
    else:
        rgba = rgb_or_rgba
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True)
    img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel())
    img.update()
    png_path = TMP_TEX_DIR / f"{name}.png"
    img.filepath_raw = str(png_path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    loaded = bpy.data.images.load(str(png_path))
    loaded.name = name
    if is_data:
        loaded.colorspace_settings.name = "Non-Color"
    loaded.pack()
    return loaded


def make_pbr_tex_mat(
    name: str,
    albedo_rgb: np.ndarray,
    height_map: np.ndarray | None,
    rough_map: np.ndarray,
    metallic: float = 0.0,
    normal_strength: float = 1.25,
    emission_rgb: np.ndarray | tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
    coat: float = 0.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = metallic
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.16
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")

    alb_n = nt.nodes.new("ShaderNodeTexImage")
    alb_n.image = array_to_image(f"{name}_alb", albedo_rgb, is_data=False)
    nt.links.new(tc.outputs["UV"], alb_n.inputs["Vector"])
    nt.links.new(alb_n.outputs["Color"], bsdf.inputs["Base Color"])

    if isinstance(rough_map, (int, float)):
        bsdf.inputs["Roughness"].default_value = float(rough_map)
    else:
        rgh_n = nt.nodes.new("ShaderNodeTexImage")
        rgh_n.image = array_to_image(f"{name}_rgh", rough_map, is_data=True)
        nt.links.new(tc.outputs["UV"], rgh_n.inputs["Vector"])
        nt.links.new(rgh_n.outputs["Color"], bsdf.inputs["Roughness"])

    if height_map is not None and normal_strength > 0.0:
        nrm_n = nt.nodes.new("ShaderNodeTexImage")
        nrm_n.image = array_to_image(f"{name}_nrm", height_to_normal(height_map, 3.6), is_data=True)
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(tc.outputs["UV"], nrm_n.inputs["Vector"])
        nt.links.new(nrm_n.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if emission_strength > 0.0:
        if isinstance(emission_rgb, np.ndarray):
            em_n = nt.nodes.new("ShaderNodeTexImage")
            em_n.image = array_to_image(f"{name}_em", emission_rgb, is_data=False)
            nt.links.new(tc.outputs["UV"], em_n.inputs["Vector"])
            nt.links.new(em_n.outputs["Color"], bsdf.inputs["Emission Color"])
        elif emission_rgb is not None:
            bsdf.inputs["Emission Color"].default_value = (*emission_rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def make_solid_mat(name: str, rgba, rough=0.35, metal=0.0, emissive=None, em_str=0.0, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.14
    if emissive and em_str > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
        bsdf.inputs["Emission Strength"].default_value = em_str
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


# ==============================================================================
# 2. SCULPTURAL RIGGED BMESH BUILDER
# ==============================================================================

class RiggedMeshBuilder:
    def __init__(self, name: str, scale_factor: float = 1.0):
        self.name = name
        self.sf = scale_factor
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

    def _norm_weights(self, weights):
        if isinstance(weights, dict):
            items = [(k, v) for k, v in weights.items() if v > 1e-4]
        else:
            items = [(k, v) for k, v in weights if v > 1e-4]
        tot = sum(v for _, v in items)
        if tot <= 1e-6:
            return []
        return [(k, v / tot) for k, v in items]

    def set_weights(self, vert, weights):
        d = vert[self.deform_layer]
        for bname, w in self._norm_weights(weights):
            d[self.vg_index(bname)] = w

    def add_loft(self, rings, mat, cap_start=True, cap_end=True, uv_u_scale=1.0, uv_v_scale=1.0, smooth=True):
        m_idx = self.mat_index(mat)
        n_rings = len(rings)
        n_seg = len(rings[0][0])
        bm_rings = []
        for pts, w in rings:
            row = []
            for p in pts:
                v = self.bm.verts.new(Vector(p) * self.sf)
                self.set_weights(v, w)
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
                    f.smooth = smooth
                    for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                        loop[self.uv_layer].uv = uv
                except ValueError:
                    pass

        if cap_start and n_seg >= 3:
            cp = (sum((Vector(p) for p in rings[0][0]), Vector()) / n_seg) * self.sf
            cv = self.bm.verts.new(cp)
            self.set_weights(cv, rings[0][1])
            row0 = bm_rings[0]
            for s_i in range(n_seg):
                s_next = (s_i + 1) % n_seg
                a0 = (s_i / n_seg) * math.tau
                a1 = ((s_i + 1) / n_seg) * math.tau
                try:
                    f = self.bm.faces.new((cv, row0[s_next], row0[s_i]))
                    f.material_index = m_idx
                    f.smooth = smooth
                    uvs = [(0.5, 0.5), (0.5 + 0.48 * math.cos(a1), 0.5 + 0.48 * math.sin(a1)), (0.5 + 0.48 * math.cos(a0), 0.5 + 0.48 * math.sin(a0))]
                    for lp, uv in zip(f.loops, uvs):
                        lp[self.uv_layer].uv = uv
                except ValueError:
                    pass

        if cap_end and n_seg >= 3:
            cp = (sum((Vector(p) for p in rings[-1][0]), Vector()) / n_seg) * self.sf
            cv = self.bm.verts.new(cp)
            self.set_weights(cv, rings[-1][1])
            row1 = bm_rings[-1]
            for s_i in range(n_seg):
                s_next = (s_i + 1) % n_seg
                a0 = (s_i / n_seg) * math.tau
                a1 = ((s_i + 1) / n_seg) * math.tau
                try:
                    f = self.bm.faces.new((cv, row1[s_i], row1[s_next]))
                    f.material_index = m_idx
                    f.smooth = smooth
                    uvs = [(0.5, 0.5), (0.5 + 0.48 * math.cos(a0), 0.5 + 0.48 * math.sin(a0)), (0.5 + 0.48 * math.cos(a1), 0.5 + 0.48 * math.sin(a1))]
                    for lp, uv in zip(f.loops, uvs):
                        lp[self.uv_layer].uv = uv
                except ValueError:
                    pass

    def add_sculpted_tube(
        self,
        centers,
        radii_x,
        radii_y,
        weights_list,
        mat,
        n_seg=12,
        profile_fn=None,
        cap_start=True,
        cap_end=True,
        uv_u_scale=1.0,
        uv_v_scale=1.0,
        closed_loop=False,
        smooth=True,
    ):
        n = len(centers)
        rings = []
        prev_up = Vector((0.0, 0.0, 1.0))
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
            if tang.length < 1e-5:
                tang = Vector((0.0, 0.0, 1.0))

            proj_up = prev_up - tang * prev_up.dot(tang)
            if proj_up.length < 1e-4:
                alt = Vector((0.0, 0.0, 1.0)) if abs(tang.z) < 0.9 else Vector((0.0, 1.0, 0.0))
                proj_up = alt - tang * alt.dot(tang)
            up = proj_up.normalized()
            side = tang.cross(up).normalized()
            up = side.cross(tang).normalized()
            prev_up = up

            rx, ry = radii_x[i], radii_y[i]
            u_frac = i / max(1, n - 1)
            pts = []
            for s in range(n_seg):
                th = (s / n_seg) * math.tau
                sr, ox, oy = (1.0, 0.0, 0.0) if profile_fn is None else profile_fn(u_frac, th)
                lx = math.cos(th) * rx * sr + ox
                ly = math.sin(th) * ry * sr + oy
                pts.append(c + side * lx + up * ly)
            rings.append((pts, weights_list[i]))

        if closed_loop:
            rings.append((list(rings[0][0]), rings[0][1]))
            cap_start = False
            cap_end = False

        self.add_loft(rings, mat, cap_start=cap_start, cap_end=cap_end, uv_u_scale=uv_u_scale, uv_v_scale=uv_v_scale, smooth=smooth)

    def add_smooth_strand(self, ctrl_pts, mat, weights_or_fn, segs=8, samples_per_seg=2, squash_z=1.0, smooth=True):
        dense = catmull_rom(ctrl_pts, samples_per_seg=samples_per_seg)
        n = len(dense)
        centers = [p for p, _ in dense]
        rx = [r for _, r in dense]
        ry = [r * squash_z for _, r in dense]
        ws = [weights_or_fn(i / max(1, n - 1)) if callable(weights_or_fn) else weights_or_fn for i in range(n)]
        self.add_sculpted_tube(centers, rx, ry, ws, mat, n_seg=segs, uv_u_scale=1.0, uv_v_scale=2.0, smooth=smooth)

    def add_sharp_blade(self, ctrl_pts, mat, weights_or_fn, thick_ratio=0.35, samples_per_seg=2):
        dense = catmull_rom(ctrl_pts, samples_per_seg=samples_per_seg)
        n = len(dense)
        rings = []
        prev_up = Vector((0.0, 0.0, 1.0))
        for i, (p, w_rad) in enumerate(dense):
            u = i / max(1, n - 1)
            tang = (dense[min(n - 1, i + 1)][0] - dense[max(0, i - 1)][0]).normalized()
            if tang.length < 1e-5:
                tang = Vector((0.0, 1.0, 0.0))
            proj = prev_up - tang * prev_up.dot(tang)
            if proj.length < 1e-4:
                alt = Vector((0.0, 0.0, 1.0)) if abs(tang.z) < 0.9 else Vector((1.0, 0.0, 0.0))
                proj = alt - tang * alt.dot(tang)
            up = proj.normalized()
            side = tang.cross(up).normalized()
            up = side.cross(tang).normalized()
            prev_up = up
            tw = w_rad * thick_ratio
            pts = [p + up * w_rad, p + side * tw, p - up * (w_rad * 0.65), p - side * tw]
            w = weights_or_fn(u) if callable(weights_or_fn) else weights_or_fn
            rings.append((pts, w))
        self.add_loft(rings, mat, cap_start=True, cap_end=True, smooth=False)

    def add_ellipsoid(self, center, rx, ry, rz, weights, mat, n_seg=12, n_rings=8, rot_euler=(0.0, 0.0, 0.0), deform_fn=None):
        rot_m = Euler(rot_euler, "XYZ").to_matrix()
        c = Vector(center)
        rings = []
        for r_i in range(1, n_rings):
            phi = (r_i / n_rings) * math.pi
            sp, cp = math.sin(phi), -math.cos(phi)
            u_frac = r_i / n_rings
            pts = []
            for s in range(n_seg):
                th = (s / n_seg) * math.tau
                lx = math.cos(th) * sp * rx
                ly = math.sin(th) * sp * ry
                lz = cp * rz
                if deform_fn is not None:
                    lx, ly, lz = deform_fn(lx, ly, lz, u_frac, th)
                pts.append(c + rot_m @ Vector((lx, ly, lz)))
            rings.append((pts, weights))
        self.add_loft(rings, mat, cap_start=True, cap_end=True, uv_u_scale=1.5, uv_v_scale=1.5)

    def add_curved_armor_shell(
        self,
        origin,
        rot_euler,
        rx_top,
        ry_top,
        rx_bot,
        ry_bot,
        height,
        ang_start_deg,
        ang_end_deg,
        thickness,
        mat,
        weights_or_fn,
        n_u=8,
        n_v=4,
        lamellar_ribs=2,
        rib_depth=0.005,
    ):
        m_idx = self.mat_index(mat)
        orig = Vector(origin)
        rot_m = Euler(rot_euler, "XYZ").to_matrix()
        a0, a1 = math.radians(ang_start_deg), math.radians(ang_end_deg)
        outer_grid, inner_grid = [], []
        for iv in range(n_v + 1):
            tv = iv / float(n_v)
            z_loc = (0.5 - tv) * height
            rx = rx_top + (rx_bot - rx_top) * tv
            ry = ry_top + (ry_bot - ry_top) * tv
            rib = (math.sin(tv * lamellar_ribs * math.pi) ** 2) * rib_depth if lamellar_ribs > 0 else 0.0
            w = weights_or_fn(tv) if callable(weights_or_fn) else weights_or_fn
            row_o, row_i = [], []
            for iu in range(n_u + 1):
                tu = iu / float(n_u)
                ang = a0 + (a1 - a0) * tu
                ca, sa = math.cos(ang), math.sin(ang)
                taper = (math.sin(tu * math.pi) ** 0.35) * (math.sin(tv * math.pi) ** 0.20)
                t_eff = max(0.002, thickness * (0.45 + 0.55 * taper))
                vo = self.bm.verts.new((orig + rot_m @ Vector((ca * (rx + rib), sa * (ry + rib), z_loc))) * self.sf)
                vi = self.bm.verts.new((orig + rot_m @ Vector((ca * (rx - t_eff), sa * (ry - t_eff), z_loc))) * self.sf)
                self.set_weights(vo, w)
                self.set_weights(vi, w)
                row_o.append(vo)
                row_i.append(vi)
            outer_grid.append(row_o)
            inner_grid.append(row_i)

        def mq(v1, v2, v3, v4, uv1, uv2, uv3, uv4):
            try:
                f = self.bm.faces.new((v1, v2, v3, v4))
                f.material_index = m_idx
                f.smooth = True
                for lp, uv in zip(f.loops, (uv1, uv2, uv3, uv4)):
                    lp[self.uv_layer].uv = uv
            except ValueError:
                pass

        for iv in range(n_v):
            v0, v1 = iv / n_v, (iv + 1) / n_v
            for iu in range(n_u):
                u0, u1 = iu / n_u, (iu + 1) / n_u
                mq(outer_grid[iv][iu], outer_grid[iv + 1][iu], outer_grid[iv + 1][iu + 1], outer_grid[iv][iu + 1], (u0, v0), (u0, v1), (u1, v1), (u1, v0))
                mq(inner_grid[iv][iu], inner_grid[iv][iu + 1], inner_grid[iv + 1][iu + 1], inner_grid[iv + 1][iu], (u0, v0), (u1, v0), (u1, v1), (u0, v1))
        for iu in range(n_u):
            mq(outer_grid[0][iu], outer_grid[0][iu + 1], inner_grid[0][iu + 1], inner_grid[0][iu], (0, 0), (1, 0), (1, 1), (0, 1))
            mq(outer_grid[n_v][iu + 1], outer_grid[n_v][iu], inner_grid[n_v][iu], inner_grid[n_v][iu + 1], (0, 0), (1, 0), (1, 1), (0, 1))
        for iv in range(n_v):
            mq(outer_grid[iv + 1][0], outer_grid[iv][0], inner_grid[iv][0], inner_grid[iv + 1][0], (0, 0), (1, 0), (1, 1), (0, 1))
            mq(outer_grid[iv][n_u], outer_grid[iv + 1][n_u], inner_grid[iv + 1][n_u], inner_grid[iv][n_u], (0, 0), (1, 0), (1, 1), (0, 1))

    def add_solid_membrane_panel(self, grid_pts, grid_weights, thickness, mat):
        m_idx = self.mat_index(mat)
        n_v = len(grid_pts)
        n_u = len(grid_pts[0])
        top_g, bot_g = [], []
        for iv in range(n_v):
            row_t, row_b = [], []
            for iu in range(n_u):
                p = Vector(grid_pts[iv][iu])
                du = Vector(grid_pts[iv][min(n_u - 1, iu + 1)]) - Vector(grid_pts[iv][max(0, iu - 1)])
                dv = Vector(grid_pts[min(n_v - 1, iv + 1)][iu]) - Vector(grid_pts[max(0, iv - 1)][iu])
                nrm = du.cross(dv)
                if nrm.length < 1e-5:
                    nrm = Vector((0.0, 0.0, 1.0))
                else:
                    nrm.normalize()
                vt = self.bm.verts.new((p + nrm * (thickness * 0.5)) * self.sf)
                vb = self.bm.verts.new((p - nrm * (thickness * 0.5)) * self.sf)
                w = grid_weights[iv][iu]
                self.set_weights(vt, w)
                self.set_weights(vb, w)
                row_t.append(vt)
                row_b.append(vb)
            top_g.append(row_t)
            bot_g.append(row_b)

        def mq(v1, v2, v3, v4, uv1, uv2, uv3, uv4):
            try:
                f = self.bm.faces.new((v1, v2, v3, v4))
                f.material_index = m_idx
                f.smooth = True
                for lp, uv in zip(f.loops, (uv1, uv2, uv3, uv4)):
                    lp[self.uv_layer].uv = uv
            except ValueError:
                pass

        for iv in range(n_v - 1):
            v0, v1 = iv / (n_v - 1), (iv + 1) / (n_v - 1)
            for iu in range(n_u - 1):
                u0, u1 = iu / (n_u - 1), (iu + 1) / (n_u - 1)
                mq(top_g[iv][iu], top_g[iv + 1][iu], top_g[iv + 1][iu + 1], top_g[iv][iu + 1], (u0, v0), (u0, v1), (u1, v1), (u1, v0))
                mq(bot_g[iv][iu], bot_g[iv][iu + 1], bot_g[iv + 1][iu + 1], bot_g[iv + 1][iu], (u0, v0), (u1, v0), (u1, v1), (u0, v1))
        for iu in range(n_u - 1):
            mq(top_g[0][iu], top_g[0][iu + 1], bot_g[0][iu + 1], bot_g[0][iu], (0, 0), (1, 0), (1, 1), (0, 1))
            mq(top_g[n_v - 1][iu + 1], top_g[n_v - 1][iu], bot_g[n_v - 1][iu], bot_g[n_v - 1][iu + 1], (0, 0), (1, 0), (1, 1), (0, 1))
        for iv in range(n_v - 1):
            mq(top_g[iv + 1][0], top_g[iv][0], bot_g[iv][0], bot_g[iv + 1][0], (0, 0), (1, 0), (1, 1), (0, 1))
            mq(top_g[iv][n_u - 1], top_g[iv + 1][n_u - 1], bot_g[iv + 1][n_u - 1], bot_g[iv][n_u - 1], (0, 0), (1, 0), (1, 1), (0, 1))

    def add_draped_cloak(self, spine_pts, half_widths, mat_main, mat_trim, weights_fn, n_u=14):
        n_v = len(spine_pts) - 1
        front_g, back_g = [], []
        thick = 0.011
        for iv, (c_pos, normal_dir) in enumerate(spine_pts):
            tv = iv / float(n_v)
            hw = half_widths[iv]
            w = weights_fn(tv)
            n_dir = normal_dir.normalized()
            row_f, row_b = [], []
            for iu in range(n_u + 1):
                tu = iu / float(n_u)
                sx = (tu - 0.5) * 2.0
                wrap_y = -0.055 * (sx * sx) * (1.0 - tv * 0.55)
                pleat_y = 0.024 * math.sin(sx * math.pi * 3.0) * (0.25 + 0.75 * tv)
                p_mid = Vector((c_pos.x + sx * hw, c_pos.y + wrap_y + pleat_y, c_pos.z))
                vf = self.bm.verts.new((p_mid - n_dir * (thick * 0.5)) * self.sf)
                vb = self.bm.verts.new((p_mid + n_dir * (thick * 0.5)) * self.sf)
                self.set_weights(vf, w)
                self.set_weights(vb, w)
                row_f.append(vf)
                row_b.append(vb)
            front_g.append(row_f)
            back_g.append(row_b)

        m_main = self.mat_index(mat_main)
        m_trim = self.mat_index(mat_trim)

        def mq(v1, v2, v3, v4, mi, uv1, uv2, uv3, uv4):
            try:
                f = self.bm.faces.new((v1, v2, v3, v4))
                f.material_index = mi
                f.smooth = True
                for lp, uv in zip(f.loops, (uv1, uv2, uv3, uv4)):
                    lp[self.uv_layer].uv = uv
            except ValueError:
                pass

        for iv in range(n_v):
            v0, v1 = iv / n_v, (iv + 1) / n_v
            mi = m_trim if iv == n_v - 1 else m_main
            for iu in range(n_u):
                u0, u1 = iu / n_u, (iu + 1) / n_u
                mq(back_g[iv][iu], back_g[iv + 1][iu], back_g[iv + 1][iu + 1], back_g[iv][iu + 1], mi, (u0, v0), (u0, v1), (u1, v1), (u1, v0))
                mq(front_g[iv][iu], front_g[iv][iu + 1], front_g[iv + 1][iu + 1], front_g[iv + 1][iu], mi, (u0, v0), (u1, v0), (u1, v1), (u0, v1))
        for iu in range(n_u):
            mq(back_g[0][iu], back_g[0][iu + 1], front_g[0][iu + 1], front_g[0][iu], m_main, (0, 0), (1, 0), (1, 1), (0, 1))
            mq(back_g[n_v][iu + 1], back_g[n_v][iu], front_g[n_v][iu], front_g[n_v][iu + 1], m_trim, (0, 0), (1, 0), (1, 1), (0, 1))
        for iv in range(n_v):
            mi = m_trim if iv == n_v - 1 else m_main
            mq(back_g[iv + 1][0], back_g[iv][0], front_g[iv][0], front_g[iv + 1][0], mi, (0, 0), (1, 0), (1, 1), (0, 1))
            mq(back_g[iv][n_u], back_g[iv + 1][n_u], front_g[iv + 1][n_u], front_g[iv][n_u], mi, (0, 0), (1, 0), (1, 1), (0, 1))

    def build_object(self, arm_obj, all_bone_names: list[str] | None = None):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()

        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        for m in self.materials:
            obj.data.materials.append(m)

        names_to_add = list(all_bone_names) if all_bone_names else list(self.vg_names)
        for vgn in self.vg_names:
            obj.vertex_groups.new(name=vgn)
        for vgn in names_to_add:
            if vgn not in self.vg_map:
                obj.vertex_groups.new(name=vgn)

        obj.parent = arm_obj
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj
        return obj


def interpolate_spine_weights(t: float, knots):
    for i in range(len(knots) - 1):
        t0, b0 = knots[i]
        t1, b1 = knots[i + 1]
        if t <= t1 or i == len(knots) - 2:
            if t1 <= t0:
                return [(b0, 1.0)]
            u = max(0.0, min(1.0, (t - t0) / (t1 - t0)))
            if b0 == b1:
                return [(b0, 1.0)]
            return [(b0, 1.0 - u), (b1, u)]
    return [(knots[-1][1], 1.0)]


# ==============================================================================
# 3. ARMATURE & NLA ANIMATION ENGINE + EXPORT/VERIFY HELPERS
# ==============================================================================

def set_world_rot(pb, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    """Apply world/armature-space XYZ Euler rotation to a pose bone."""
    R = pb.bone.matrix_local.to_3x3()
    Mx = Matrix.Rotation(math.radians(rx_deg), 3, "X")
    My = Matrix.Rotation(math.radians(ry_deg), 3, "Y")
    Mz = Matrix.Rotation(math.radians(rz_deg), 3, "Z")
    M_w = Mz @ Mx @ My
    M_l = R.inverted() @ M_w @ R
    pb.rotation_euler = M_l.to_euler("XYZ")


def bake_action_to_nla(arm_obj, clip_name: str, num_frames: int, pose_fn, loop: bool = True):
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

    # Sample every frame so peak upstroke / downstroke frames are exact!
    for f in range(0, num_frames + 1):
        phase = (f / num_frames) if num_frames > 0 else 0.0
        if loop and f == num_frames:
            phase = 0.0
        reset_bones()
        pose_fn(arm_obj.pose.bones, phase)
        for pb in arm_obj.pose.bones:
            if pb.rotation_mode == "QUATERNION":
                pb.keyframe_insert(data_path="rotation_quaternion", frame=f)
            else:
                pb.keyframe_insert(data_path="rotation_euler", frame=f)
            if pb.location.length > 1e-5 or pb.name in ("DragonRoot", "RiderMount", "hip"):
                pb.keyframe_insert(data_path="location", frame=f)
            if (pb.scale - Vector((1.0, 1.0, 1.0))).length > 1e-4:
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


def verify_glb(glb_path: Path, expected_substrings: list[str], expected_clips: list[str], tri_range=(8000, 28000)):
    data = glb_path.read_bytes()
    magic, version, _ = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and version == 2
    offset = 12
    gltf = None
    while offset < len(data):
        clen, ctype = struct.unpack_from("<II", data, offset)
        cdata = data[offset + 8: offset + 8 + clen]
        if ctype == 0x4E4F534A:
            gltf = json.loads(cdata.decode("utf-8"))
        offset += 8 + clen
    assert gltf is not None
    tris = sum(
        gltf["accessors"][p["indices"]]["count"] // 3
        for m in gltf.get("meshes", [])
        for p in m.get("primitives", [])
        if "indices" in p
    )
    node_names = [n.get("name", "") for n in gltf.get("nodes", [])]
    for sub in expected_substrings:
        assert any(sub in nn for nn in node_names), f"Missing '{sub}' in {glb_path.name} nodes: {node_names}"
    clip_names = [a.get("name", "") for a in gltf.get("animations", [])]
    for ec in expected_clips:
        assert ec in clip_names, f"Missing clip '{ec}' in {glb_path.name}! Found: {clip_names}"
    for m in gltf.get("meshes", []):
        for p in m.get("primitives", []):
            assert "TEXCOORD_0" in p.get("attributes", {}), f"Mesh {m.get('name')} missing TEXCOORD_0!"
    for mat in gltf.get("materials", []):
        assert mat.get("alphaMode") == "OPAQUE", f"Material {mat.get('name')} alphaMode != OPAQUE"
    sz_kb = glb_path.stat().st_size / 1024.0
    print(f"[VERIFIED] {glb_path.name}: {sz_kb:.1f} KB | tris={tris} | clips={clip_names}")
    assert tri_range[0] <= tris <= tri_range[1], f"{glb_path.name} tris={tris} outside {tri_range}!"
    return {"kb": sz_kb, "tris": tris, "clips": clip_names}


# ==============================================================================
# 4. DRAGON KANSAI + SHIRO RIDER REBUILD WITH DRAMATIC WING FLAPPING
# ==============================================================================

def _make_kansai_textures():
    u, v = build_uv_grid(TEX_SIZE)

    cols, rows = 12.0, 16.0
    gv = v * rows
    row_i = np.floor(gv)
    fv = gv - row_i
    gu = u * cols + (row_i % 2.0) * 0.5
    col_i = np.floor(gu)
    fu = (gu - col_i) - 0.5
    dist = np.sqrt((fu * 1.9) ** 2 + ((fv - 0.25) * 1.25) ** 2)
    scale_body = np.clip(1.0 - dist * 0.85, 0.0, 1.0) ** 0.65
    groove = np.exp(-((dist - 0.90) / 0.07) ** 2)
    keel = np.exp(-(fu / 0.10) ** 2) * np.clip(1.0 - fv * 0.65, 0.0, 1.0) * 0.42
    crimson_rim = np.exp(-((dist - 0.78) / 0.09) ** 2)
    rnd = _hash_noise(col_i, row_i, 9.1)
    turb = fbm2d(u, v, octaves=4, freq=12.0, seed=9.4)
    h_sc = np.clip(scale_body * 0.75 + keel + rnd * 0.10 - groove * 0.55 + turb * 0.12, 0.0, 1.0)

    sc_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    sc_rgb[..., 0] = np.clip(0.08 + 0.16 * h_sc + 0.34 * crimson_rim + 0.22 * keel - 0.06 * groove, 0.02, 0.92)
    sc_rgb[..., 1] = np.clip(0.03 + 0.04 * h_sc + 0.04 * crimson_rim + 0.08 * keel - 0.02 * groove, 0.015, 0.75)
    sc_rgb[..., 2] = np.clip(0.06 + 0.09 * h_sc + 0.04 * crimson_rim + 0.06 * keel - 0.04 * groove, 0.02, 0.78)
    sc_rgh = np.clip(0.28 + 0.35 * groove + 0.15 * (1.0 - h_sc), 0.20, 0.82)

    w_turb = fbm2d(u, v, octaves=5, freq=10.0, seed=11.3)
    vein1 = np.exp(-((np.abs(np.sin(u * 26.0 + w_turb * 4.5))) / 0.10) ** 2)
    vein2 = np.exp(-((np.abs(np.sin(v * 18.0 + u * 8.0 + w_turb * 3.5))) / 0.12) ** 2)
    veins = np.clip(vein1 * 0.7 + vein2 * 0.5, 0.0, 1.0)
    wing_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    wing_rgb[..., 0] = np.clip(0.22 + 0.24 * w_turb + 0.28 * veins, 0.04, 0.92)
    wing_rgb[..., 1] = np.clip(0.025 + 0.03 * w_turb + 0.04 * veins, 0.01, 0.45)
    wing_rgb[..., 2] = np.clip(0.045 + 0.05 * w_turb + 0.03 * veins, 0.02, 0.50)
    wing_h = veins * 0.55 + w_turb * 0.35
    wing_rgh = np.clip(0.46 + 0.18 * w_turb - 0.12 * veins, 0.30, 0.78)

    b_n = fbm2d(u, v, octaves=4, freq=10.0, seed=13.7)
    b_rib = np.sin(v * math.pi * 12.0) * 0.5 + 0.5
    belly_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    belly_rgb[..., 0] = 0.68 + 0.16 * b_n + 0.08 * b_rib
    belly_rgb[..., 1] = 0.54 + 0.14 * b_n + 0.06 * b_rib
    belly_rgb[..., 2] = 0.30 + 0.08 * b_n + 0.03 * b_rib
    belly_rgh = 0.34 + 0.14 * (1.0 - b_rib)

    return {
        "scales": make_pbr_tex_mat("Mat_KansaiScales", sc_rgb, h_sc, sc_rgh, metallic=0.18, normal_strength=1.45, emission_rgb=(0.14, 0.02, 0.03), emission_strength=0.12, coat=0.22),
        "wing": make_pbr_tex_mat("Mat_KansaiWing", wing_rgb, wing_h, wing_rgh, metallic=0.05, normal_strength=1.25, emission_rgb=(0.24, 0.02, 0.03), emission_strength=0.14),
        "belly": make_pbr_tex_mat("Mat_KansaiBelly", belly_rgb, b_rib * 0.5 + b_n * 0.3, belly_rgh, metallic=0.22, normal_strength=1.1),
    }


def _restyle_shiro_body(mat):
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not bsdf:
        return
    for link in list(nt.links):
        if link.to_socket.name in ("Specular IOR Level", "Roughness"):
            nt.links.remove(link)
    tex_node = next((n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image is not None), None)
    if tex_node and tex_node.image:
        img = tex_node.image
        w, h = img.size[0], img.size[1]
        if w > 0 and h > 0:
            px = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
            r, g, b, a = px[..., 0], px[..., 1], px[..., 2], px[..., 3]
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
            is_skin = (r > g + 0.04) & (g > b + 0.02) & (lum > 0.26) & (lum < 0.82) & (sat < 0.42)
            is_cloth_light = (lum > 0.52) & (sat < 0.16) & (~is_skin)
            is_trim = ((sat > 0.20) | ((lum > 0.40) & (lum <= 0.52))) & (~is_skin)
            fold = np.clip(0.46 + lum * 0.70, 0.24, 1.0)
            out_r = np.clip(0.08 * fold, 0, 1)
            out_g = np.clip(0.08 * fold, 0, 1)
            out_b = np.clip(0.14 * fold, 0, 1)
            cloth_f = np.clip(0.65 + (lum - 0.52) * 0.9, 0.45, 1.0)
            out_r = np.where(is_cloth_light, 0.48 * cloth_f, out_r)
            out_g = np.where(is_cloth_light, 0.07 * cloth_f, out_g)
            out_b = np.where(is_cloth_light, 0.09 * cloth_f, out_b)
            trim_f = np.clip(0.78 + lum * 0.42, 0.58, 1.0)
            out_r = np.where(is_trim, 0.92 * trim_f, out_r)
            out_g = np.where(is_trim, 0.70 * trim_f, out_g)
            out_b = np.where(is_trim, 0.20 * trim_f, out_b)
            out_r = np.where(is_skin, r, out_r)
            out_g = np.where(is_skin, g, out_g)
            out_b = np.where(is_skin, b, out_b)
            new_px = np.stack([out_r, out_g, out_b, a], axis=-1)
            tex_node.image = array_to_image(img.name + "_ShiroDark", new_px, False)
    bsdf.inputs["Roughness"].default_value = 0.34
    bsdf.inputs["Metallic"].default_value = 0.38


def _bake_bone_child_mesh(mesh_obj, arm_obj, bone_name: str, local_offset: Vector):
    bpy.context.view_layer.update()
    rel_m = arm_obj.matrix_world.inverted() @ mesh_obj.matrix_world
    for v in mesh_obj.data.vertices:
        v.co = (rel_m @ v.co) + local_offset
    mesh_obj.parent = arm_obj
    mesh_obj.parent_type = "OBJECT"
    mesh_obj.parent_bone = ""
    mesh_obj.matrix_basis = Matrix.Identity(4)
    mesh_obj.vertex_groups.clear()
    vg = mesh_obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(mesh_obj.data.vertices))), 1.0, "REPLACE")
    for m in list(mesh_obj.modifiers):
        if m.type == "ARMATURE":
            mesh_obj.modifiers.remove(m)
    mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj


def build_shiro_and_kansai():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ARM_SCALE = 0.45
    INV_S = 1.0 / ARM_SCALE

    def W(x, y, z):
        return Vector((x * INV_S, y * INV_S, z * INV_S))

    # 1. Import Shiro anatomical base (`Cube.017` + `Cube.020`) & Kabuto (`Cylinder.010`, `Samurai_Maedate`)
    bpy.ops.import_scene.gltf(filepath=str(YUMI_GLB))
    arm_obj = bpy.data.objects.get("Biped_hip")
    if not arm_obj:
        raise RuntimeError("Biped_hip missing from unit_yumi.glb")

    shiro_body_obj = None
    shiro_head_obj = None
    for o in list(bpy.data.objects):
        if o.type == "MESH":
            if o.name.startswith("Cube.017"):
                shiro_body_obj = o
            elif o.name.startswith("Cube.020"):
                shiro_head_obj = o
            else:
                bpy.data.objects.remove(o, do_unlink=True)
    if not shiro_body_obj or not shiro_head_obj:
        raise RuntimeError("Cube.017 or Cube.020 missing from unit_yumi.glb")

    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    if arm_obj.animation_data:
        arm_obj.animation_data_clear()

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm_obj.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()

    for m in shiro_body_obj.data.materials:
        _restyle_shiro_body(m)

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(SAMURAI_GLB))
    added = [o for o in bpy.data.objects if o not in before]
    sam_arm = next((o for o in added if o.type == "ARMATURE"), None)
    if sam_arm:
        sam_arm.animation_data_clear()
        bpy.context.view_layer.objects.active = sam_arm
        bpy.ops.object.mode_set(mode="POSE")
        for pb in sam_arm.pose.bones:
            pb.location = (0, 0, 0)
            pb.rotation_euler = (0, 0, 0)
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.scale = (1, 1, 1)
        bpy.ops.object.mode_set(mode="OBJECT")
        bpy.context.view_layer.update()
    kabuto_objs = []
    for o in added:
        if o.type == "MESH" and (o.name.startswith("Cylinder.010") or "Maedate" in o.name):
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = mw
            kabuto_objs.append(o)
        else:
            bpy.data.objects.remove(o, do_unlink=True)

    RIDER_WORLD_OFFSET = Vector((0.0, 0.14, 0.62))
    RIDER_LOCAL_OFFSET = RIDER_WORLD_OFFSET * INV_S
    _bake_bone_child_mesh(shiro_head_obj, arm_obj, "head", RIDER_LOCAL_OFFSET)
    for v in shiro_body_obj.data.vertices:
        v.co += RIDER_LOCAL_OFFSET

    bpy.ops.object.select_all(action="DESELECT")
    shiro_body_obj.select_set(True)
    shiro_head_obj.select_set(True)
    bpy.context.view_layer.objects.active = shiro_body_obj
    bpy.ops.object.join()
    shiro_body_obj.name = "Shiro_Rider_Body"
    shiro_body_obj.data.name = "Shiro_Rider_Body"

    for ko in kabuto_objs:
        _bake_bone_child_mesh(ko, arm_obj, "head", RIDER_LOCAL_OFFSET)

    KEEP_BIPED_BONES = {
        "hip", "spine", "spine1", "chest", "neck", "head",
        "shoulder_L", "arm_L", "forearm_L", "hand_L", "finger_L", "fingertip_L",
        "shoulder_R", "arm_R", "forearm_R", "hand_R", "finger_R", "fingertip_R",
        "thigh_L", "leg_L", "foot_L", "thigh_R", "leg_R", "foot_R",
    }
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_obj.data.edit_bones
    for b in list(eb):
        if b.name not in KEEP_BIPED_BONES:
            eb.remove(b)
    for b in list(eb):
        b.head += RIDER_LOCAL_OFFSET
        b.tail += RIDER_LOCAL_OFFSET

    def bw_head(bn):
        return eb[bn].head.copy() * ARM_SCALE

    shiro_chest_w = bw_head("chest")
    shiro_hip_w = bw_head("hip")
    shiro_handL_w = bw_head("hand_L")
    shiro_armL_w = bw_head("arm_L")
    shiro_armR_w = bw_head("arm_R")

    def add_dbone(name, head_w, tail_w, parent=None, use_connect=False, roll_vec=(0.0, 0.0, 1.0)):
        b = eb.new(name)
        b.head = W(*head_w)
        b.tail = W(*tail_w)
        if parent:
            b.parent = eb[parent]
            b.use_connect = use_connect
        b.align_roll(Vector(roll_vec))
        return b

    # Dragon Spine, Neck, Head, Jaw, Whiskers, Tail
    add_dbone("DragonRoot", (0.0, 0.14, 1.02), (0.0, -0.26, 1.08), roll_vec=(0, 0, 1))
    add_dbone("Chest",  (0.0, -0.10, 1.08), (0.0, -0.84, 1.28), "DragonRoot", roll_vec=(0, 0, 1))
    add_dbone("Neck1",  (0.0, -0.84, 1.28), (0.0, -1.16, 1.66), "Chest", True, roll_vec=(0, 0, 1))
    add_dbone("Neck2",  (0.0, -1.16, 1.66), (0.0, -1.44, 2.06), "Neck1", True, roll_vec=(0, 0, 1))
    add_dbone("Neck3",  (0.0, -1.44, 2.06), (0.0, -1.72, 2.42), "Neck2", True, roll_vec=(0, 0, 1))
    add_dbone("Head",   (0.0, -1.72, 2.42), (0.0, -2.56, 2.34), "Neck3", True, roll_vec=(0, 0, 1))
    add_dbone("Jaw",    (0.0, -1.88, 2.25), (0.0, -2.50, 2.15), "Head", False, roll_vec=(0, 0, 1))
    add_dbone("WhiskerL", (0.16, -2.44, 2.31), (0.70, -2.38, 2.36), "Head", False, roll_vec=(0, 0, 1))
    add_dbone("WhiskerR", (-0.16, -2.44, 2.31), (-0.70, -2.38, 2.36), "Head", False, roll_vec=(0, 0, 1))

    add_dbone("BodyMid", (0.0, 0.14, 1.02), (0.0, 0.88, 0.98), "DragonRoot", roll_vec=(0, 0, 1))
    add_dbone("Pelvis",  (0.0, 0.88, 0.98), (0.0, 1.56, 0.92), "BodyMid", True, roll_vec=(0, 0, 1))
    add_dbone("Tail1",   (0.0, 1.56, 0.92), (0.0, 2.20, 0.98), "Pelvis", True, roll_vec=(0, 0, 1))
    add_dbone("Tail2",   (0.0, 2.20, 0.98), (0.0, 2.80, 1.30), "Tail1", True, roll_vec=(0, 0, 1))
    add_dbone("Tail3",   (0.0, 2.80, 1.30), (0.0, 3.26, 1.84), "Tail2", True, roll_vec=(0, 0, 1))
    add_dbone("Tail4",   (0.0, 3.26, 1.84), (0.0, 3.74, 2.36), "Tail3", True, roll_vec=(0, 0, 1))

    # Articulated 2-Segment Dragon Wing Bones (`Wing*_Upper` inner arm -> `Wing*_Outer` outer finger fan)
    # Rest pose is a natural horizontal-dihedral glide (+14 deg above horizontal) so +/- flaps swing symmetrically!
    add_dbone("WingL_Upper", (0.32, -0.58, 1.36), (2.08, -0.48, 1.82), "Chest", False, roll_vec=(0, 1, 0))
    add_dbone("WingL_Outer", (2.08, -0.48, 1.82), (3.28,  0.04, 1.76), "WingL_Upper", True, roll_vec=(0, 1, 0))

    add_dbone("WingR_Upper", (-0.32, -0.58, 1.36), (-2.08, -0.48, 1.82), "Chest", False, roll_vec=(0, 1, 0))
    add_dbone("WingR_Outer", (-2.08, -0.48, 1.82), (-3.28,  0.04, 1.76), "WingR_Upper", True, roll_vec=(0, 1, 0))

    # 4 Powerful Dragon Legs
    add_dbone("LegFL_Up", (0.42, -0.60, 1.04), (0.60, -0.52, 0.54), "Chest", False, roll_vec=(0, 1, 0))
    add_dbone("LegFL_Lo", (0.60, -0.52, 0.54), (0.58, -0.86, 0.08), "LegFL_Up", True, roll_vec=(0, 1, 0))
    add_dbone("PawFL",    (0.58, -0.86, 0.08), (0.58, -1.10, 0.02), "LegFL_Lo", True, roll_vec=(0, 0, -1))

    add_dbone("LegFR_Up", (-0.42, -0.60, 1.04), (-0.60, -0.52, 0.54), "Chest", False, roll_vec=(0, 1, 0))
    add_dbone("LegFR_Lo", (-0.60, -0.52, 0.54), (-0.58, -0.86, 0.08), "LegFR_Up", True, roll_vec=(0, 1, 0))
    add_dbone("PawFR",    (-0.58, -0.86, 0.08), (-0.58, -1.10, 0.02), "LegFR_Lo", True, roll_vec=(0, 0, -1))

    add_dbone("LegBL_Up", (0.40, 1.16, 0.94), (0.56, 1.24, 0.52), "Pelvis", False, roll_vec=(0, 1, 0))
    add_dbone("LegBL_Lo", (0.56, 1.24, 0.52), (0.54, 1.04, 0.08), "LegBL_Up", True, roll_vec=(0, 1, 0))
    add_dbone("PawBL",    (0.54, 1.04, 0.08), (0.54, 0.80, 0.02), "LegBL_Lo", True, roll_vec=(0, 0, -1))

    add_dbone("LegBR_Up", (-0.40, 1.16, 0.94), (-0.56, 1.24, 0.52), "Pelvis", False, roll_vec=(0, 1, 0))
    add_dbone("LegBR_Lo", (-0.56, 1.24, 0.52), (-0.54, 1.04, 0.08), "LegBR_Up", True, roll_vec=(0, 1, 0))
    add_dbone("PawBR",    (-0.54, 1.04, 0.08), (-0.54, 0.80, 0.02), "LegBR_Lo", True, roll_vec=(0, 0, -1))

    add_dbone("RiderMount", (0.0, 0.14, 1.14), (0.0, 0.14, 1.54), "DragonRoot", False, roll_vec=(0, 0, 1))
    eb["hip"].parent = eb["RiderMount"]
    eb["hip"].use_connect = False

    c1_top = shiro_chest_w + Vector((0.0, 0.14, 0.25))
    c1_mid = shiro_chest_w + Vector((0.0, 0.28, -0.08))
    c2_end = shiro_chest_w + Vector((0.0, 0.46, -0.44))
    add_dbone("Cloak1", c1_top, c1_mid, "chest", False, roll_vec=(0, 1, 0))
    add_dbone("Cloak2", c1_mid, c2_end, "Cloak1", True, roll_vec=(0, 1, 0))

    bpy.ops.object.mode_set(mode="OBJECT")

    # 2. High-Contrast Elder War Dragon Materials (OPAQUE PBR)
    tex_mats = _make_kansai_textures()
    mat_scales = tex_mats["scales"]
    mat_wing = tex_mats["wing"]
    mat_belly = tex_mats["belly"]
    mat_obsidian = make_solid_mat("Mat_KansaiObsidian", (0.04, 0.035, 0.055, 1.0), rough=0.28, metal=0.45, coat=0.35)
    mat_crimson_spine = make_solid_mat("Mat_KansaiCrimsonSpine", (0.52, 0.04, 0.06, 1.0), rough=0.30, metal=0.25, emissive=(0.45, 0.04, 0.03), em_str=0.35)
    mat_gold = make_solid_mat("Mat_KansaiGold", (0.92, 0.68, 0.18, 1.0), rough=0.22, metal=0.88, coat=0.25)
    mat_eye = make_solid_mat("Mat_KansaiEye", (1.0, 0.72, 0.06, 1.0), rough=0.06, emissive=(1.0, 0.62, 0.05), em_str=5.0)
    mat_pupil = make_solid_mat("Mat_KansaiPupil", (0.01, 0.01, 0.01, 1.0), rough=0.05)
    mat_ivory = make_solid_mat("Mat_KansaiIvory", (0.90, 0.84, 0.72, 1.0), rough=0.24, metal=0.06)
    mat_throat = make_solid_mat("Mat_KansaiThroat", (0.78, 0.08, 0.05, 1.0), rough=0.22, emissive=(1.0, 0.22, 0.04), em_str=2.2)
    mat_lacquer = make_solid_mat("Mat_ShiroLacquer", (0.05, 0.055, 0.09, 1.0), rough=0.22, metal=0.58, coat=0.55)
    mat_crimson = make_solid_mat("Mat_ShiroCrimson", (0.68, 0.08, 0.10, 1.0), rough=0.46, metal=0.08)
    mat_bow = make_solid_mat("Mat_YumiBlackLacquer", (0.04, 0.035, 0.045, 1.0), rough=0.18, metal=0.35, coat=0.45)
    mat_arrow = make_solid_mat("Mat_ShiroGoldArrow", (1.0, 0.84, 0.28, 1.0), rough=0.18, metal=0.78, emissive=(1.0, 0.74, 0.20), em_str=1.5)

    # 3. SCULPT DRAGON KANSAI BODY (`Kansai_Dragon_Body`)
    sc = RiggedMeshBuilder("Kansai_Dragon_Body", INV_S)
    spine_ctrl = [
        (Vector((0.0, -1.72, 2.42)), 0.21),
        (Vector((0.0, -1.46, 2.16)), 0.24),
        (Vector((0.0, -1.18, 1.78)), 0.29),
        (Vector((0.0, -0.92, 1.42)), 0.36),
        (Vector((0.0, -0.62, 1.18)), 0.45),
        (Vector((0.0, -0.26, 1.08)), 0.44),
        (Vector((0.0,  0.14, 1.01)), 0.36),
        (Vector((0.0,  0.58, 1.00)), 0.40),
        (Vector((0.0,  1.04, 0.97)), 0.40),
        (Vector((0.0,  1.50, 0.92)), 0.34),
        (Vector((0.0,  1.96, 0.95)), 0.27),
        (Vector((0.0,  2.42, 1.12)), 0.20),
        (Vector((0.0,  2.84, 1.42)), 0.15),
        (Vector((0.0,  3.20, 1.82)), 0.11),
        (Vector((0.0,  3.52, 2.16)), 0.075),
        (Vector((0.0,  3.76, 2.38)), 0.042),
    ]
    spine_dense = catmull_rom(spine_ctrl, samples_per_seg=2)
    spine_knots = [
        (0.00, "Head"), (0.08, "Neck3"), (0.16, "Neck2"), (0.25, "Neck1"),
        (0.35, "Chest"), (0.45, "DragonRoot"), (0.56, "BodyMid"),
        (0.67, "Pelvis"), (0.77, "Tail1"), (0.86, "Tail2"),
        (0.94, "Tail3"), (1.00, "Tail4"),
    ]

    def dragon_body_prof(u, th):
        ca, _sa = math.cos(th), math.sin(th)
        chest_flare = 0.22 * math.exp(-((u - 0.33) / 0.09) ** 2)
        return 1.0 + chest_flare * abs(ca), 0.0, 0.0

    n_sp = len(spine_dense)
    spine_w = [interpolate_spine_weights(k / max(1, n_sp - 1), spine_knots) for k in range(n_sp)]
    sc.add_sculpted_tube(
        [p for p, _ in spine_dense],
        [r * (1.16 if 0.25 < (k / max(1, n_sp - 1)) < 0.42 else 1.0) for k, (_, r) in enumerate(spine_dense)],
        [r * 0.92 for _, r in spine_dense],
        spine_w,
        mat_scales,
        n_seg=18,
        profile_fn=dragon_body_prof,
        uv_u_scale=2.0,
        uv_v_scale=10.0,
    )

    for k in range(1, n_sp - 2, 1):
        p0, r0 = spine_dense[k]
        p1, r1 = spine_dense[k + 1]
        mid = (p0 + p1) * 0.5
        r_avg = (r0 + r1) * 0.5
        seg_len = (p1 - p0).length * 1.18
        tang = (p1 - p0).normalized()
        pitch = math.atan2(tang.z, math.hypot(tang.x, tang.y))
        sc.add_curved_armor_shell(
            mid, (pitch + math.radians(90), 0.0, 0.0),
            r_avg * 0.88, r_avg * 0.84, r_avg * 0.88, r_avg * 0.84, seg_len,
            -145.0, -35.0, 0.024, mat_belly, spine_w[k],
            n_u=6, n_v=2, lamellar_ribs=1, rib_depth=0.008
        )

    for k in range(1, n_sp - 1):
        t = k / max(1, n_sp - 1)
        if 0.35 <= t <= 0.50:
            continue
        p0, r0 = spine_dense[k]
        p1, _ = spine_dense[min(n_sp - 1, k + 1)]
        tang = (p1 - p0).normalized()
        up_n = Vector((1, 0, 0)).cross(tang).normalized()
        if up_n.z < 0:
            up_n = -up_n
        base_p = p0 + up_n * (r0 * 0.74)
        bh = 0.36 if t < 0.32 else (0.28 if t < 0.75 else 0.20)
        bw = 0.068 if t < 0.32 else 0.052
        blade_mat = mat_obsidian if (k % 2 == 0) else mat_crimson_spine
        sc.add_sharp_blade([
            (base_p - tang * 0.04, bw),
            (base_p + up_n * (bh * 0.55) + tang * (bh * 0.42), bw * 0.65),
            (base_p + up_n * bh + tang * (bh * 1.15), 0.004),
        ], blade_mat, spine_w[k], thick_ratio=0.30, samples_per_seg=1)

    tail_tip = spine_dense[-1][0]
    w_t4 = [("Tail4", 1.0)]
    sc.add_ellipsoid(tail_tip, 0.11, 0.14, 0.10, w_t4, mat_obsidian, n_seg=10, n_rings=6)
    for s_ax in (-1.0, 1.0):
        sc.add_sharp_blade([
            (tail_tip + Vector((s_ax * 0.05, -0.06, 0.0)), 0.065),
            (tail_tip + Vector((s_ax * 0.28, 0.10, 0.06)), 0.095),
            (tail_tip + Vector((s_ax * 0.42, 0.34, 0.12)), 0.005),
        ], mat_crimson_spine, w_t4, thick_ratio=0.22, samples_per_seg=1)
    sc.add_sharp_blade([
        (tail_tip, 0.075),
        (tail_tip + Vector((0.0, 0.38, 0.28)), 0.055),
        (tail_tip + Vector((0.0, 0.72, 0.48)), 0.004),
    ], mat_gold, w_t4, thick_ratio=0.25, samples_per_seg=1)

    w_head = [("Head", 1.0)]
    w_jaw = [("Jaw", 1.0)]
    skull_rings = []
    skull_spec = [
        (Vector((0.0, -1.68, 2.42)), 0.24, 0.22, 0.0),
        (Vector((0.0, -1.86, 2.46)), 0.28, 0.24, 0.06),
        (Vector((0.0, -2.06, 2.38)), 0.21, 0.18, 0.04),
        (Vector((0.0, -2.28, 2.34)), 0.17, 0.15, 0.02),
        (Vector((0.0, -2.48, 2.35)), 0.16, 0.13, 0.05),
        (Vector((0.0, -2.62, 2.31)), 0.08, 0.07, 0.0),
    ]
    for pos, rx, rz, crest in skull_spec:
        pts = []
        for s in range(16):
            th = (s / 16) * math.tau
            ca, sa = math.cos(th), math.sin(th)
            if sa < 0:
                sa_m = sa * 0.42
            else:
                sa_m = sa * (1.0 + crest * (sa ** 2))
            pts.append(pos + Vector((ca * rx, 0.0, sa_m * rz)))
        skull_rings.append((pts, w_head))
    sc.add_loft(skull_rings, mat_scales, cap_start=True, cap_end=True, uv_u_scale=1.5, uv_v_scale=2.2)

    sc.add_sharp_blade([
        (Vector((0.0, -2.50, 2.42)), 0.042),
        (Vector((0.0, -2.44, 2.55)), 0.028),
        (Vector((0.0, -2.30, 2.66)), 0.004),
    ], mat_obsidian, w_head, thick_ratio=0.38, samples_per_seg=1)

    for s in (-1.0, 1.0):
        wb = "WhiskerL" if s > 0 else "WhiskerR"
        sc.add_ellipsoid((s * 0.095, -2.50, 2.38), 0.052, 0.068, 0.045, w_head, mat_obsidian, n_seg=10, n_rings=6, rot_euler=(0.0, 0.0, s * 0.25))
        sc.add_ellipsoid((s * 0.115, -2.54, 2.38), 0.018, 0.024, 0.018, w_head, mat_throat, n_seg=8, n_rings=4)

        sc.add_sharp_blade([
            (Vector((s * 0.08, -2.28, 2.45)), 0.052),
            (Vector((s * 0.21, -2.05, 2.53)), 0.068),
            (Vector((s * 0.30, -1.78, 2.58)), 0.046),
            (Vector((s * 0.36, -1.50, 2.67)), 0.005),
        ], mat_obsidian, w_head, thick_ratio=0.45, samples_per_seg=2)
        sc.add_ellipsoid((s * 0.165, -2.06, 2.44), 0.032, 0.056, 0.022, w_head, mat_eye, n_seg=10, n_rings=6, rot_euler=(s * 0.18, 0.0, -s * 0.32))
        sc.add_ellipsoid((s * 0.188, -2.07, 2.44), 0.014, 0.012, 0.020, w_head, mat_pupil, n_seg=8, n_rings=4, rot_euler=(s * 0.18, 0.0, -s * 0.32))

        for jy, jx, jlen in ((-1.92, 0.25, 0.28), (-2.08, 0.22, 0.20)):
            sc.add_sharp_blade([
                (Vector((s * jx, jy, 2.34)), 0.038),
                (Vector((s * (jx + jlen * 0.55), jy + jlen * 0.65, 2.36)), 0.022),
                (Vector((s * (jx + jlen), jy + jlen * 1.15, 2.40)), 0.004),
            ], mat_obsidian, w_head, thick_ratio=0.40, samples_per_seg=1)

        sc.add_smooth_strand([
            (Vector((s * 0.14, -1.78, 2.56)), 0.062),
            (Vector((s * 0.26, -1.54, 2.82)), 0.048),
            (Vector((s * 0.38, -1.20, 3.08)), 0.034),
            (Vector((s * 0.48, -0.84, 3.36)), 0.018),
            (Vector((s * 0.50, -0.60, 3.56)), 0.004),
        ], mat_obsidian, w_head, segs=8, samples_per_seg=2)
        sc.add_smooth_strand([
            (Vector((s * 0.26, -1.54, 2.82)), 0.032),
            (Vector((s * 0.34, -1.66, 3.06)), 0.020),
            (Vector((s * 0.36, -1.72, 3.28)), 0.004),
        ], mat_gold, w_head, segs=6, samples_per_seg=2)
        sc.add_smooth_strand([
            (Vector((s * 0.38, -1.20, 3.08)), 0.026),
            (Vector((s * 0.54, -1.08, 3.28)), 0.016),
            (Vector((s * 0.62, -0.98, 3.48)), 0.004),
        ], mat_gold, w_head, segs=6, samples_per_seg=2)

        sc.add_smooth_strand([
            (Vector((s * 0.16, -2.44, 2.31)), 0.022),
            (Vector((s * 0.42, -2.58, 2.26)), 0.016),
            (Vector((s * 0.72, -2.38, 2.38)), 0.012),
            (Vector((s * 0.96, -1.94, 2.58)), 0.007),
            (Vector((s * 1.04, -1.46, 2.76)), 0.003),
        ], mat_gold, lambda u, wbn=wb: [("Head", max(0.0, 1.0 - u * 2.2)), (wbn, min(1.0, u * 2.2))], segs=6, samples_per_seg=2)

        for fy, fl, fr in ((-2.52, 0.14, 0.024), (-2.38, 0.11, 0.020), (-2.24, 0.09, 0.017), (-2.12, 0.08, 0.015), (-2.00, 0.07, 0.014)):
            sc.add_smooth_strand([
                (Vector((s * 0.115, fy, 2.28)), fr),
                (Vector((s * 0.120, fy - 0.01, 2.28 - fl * 0.55)), fr * 0.55),
                (Vector((s * 0.115, fy + 0.01, 2.28 - fl)), 0.002),
            ], mat_ivory, w_head, segs=5, samples_per_seg=1)

    jaw_ctrl = [
        (Vector((0.0, -1.84, 2.22)), 0.18),
        (Vector((0.0, -2.14, 2.16)), 0.15),
        (Vector((0.0, -2.40, 2.15)), 0.12),
        (Vector((0.0, -2.56, 2.16)), 0.07),
    ]
    jaw_d = catmull_rom(jaw_ctrl, samples_per_seg=2)
    sc.add_sculpted_tube([p for p, _ in jaw_d], [r * 1.10 for _, r in jaw_d], [r * 0.52 for _, r in jaw_d], [w_jaw] * len(jaw_d), mat_scales, n_seg=14)
    sc.add_ellipsoid((0.0, -2.16, 2.21), 0.10, 0.28, 0.042, w_jaw, mat_throat, n_seg=10, n_rings=6)
    for s in (-1.0, 1.0):
        for fy, fl in ((-2.48, 0.105), (-2.30, 0.085), (-2.12, 0.070)):
            sc.add_smooth_strand([(Vector((s * 0.095, fy, 2.19)), 0.018), (Vector((s * 0.095, fy - 0.01, 2.19 + fl)), 0.002)], mat_ivory, w_jaw, segs=5, samples_per_seg=1)
        sc.add_sharp_blade([
            (Vector((s * 0.08, -2.36, 2.10)), 0.030),
            (Vector((s * 0.14, -2.22, 1.92)), 0.018),
            (Vector((s * 0.18, -2.02, 1.78)), 0.003),
        ], mat_obsidian, w_jaw, thick_ratio=0.40, samples_per_seg=1)

    def build_dragon_leg(s, is_front):
        if is_front:
            b_up, b_lo, b_paw = ("LegFL_Up", "LegFL_Lo", "PawFL") if s > 0 else ("LegFR_Up", "LegFR_Lo", "PawFR")
            p0, p1, p2 = Vector((s * 0.36, -0.60, 1.04)), Vector((s * 0.58, -0.50, 0.54)), Vector((s * 0.57, -0.86, 0.08))
            parent_b = "Chest"
        else:
            b_up, b_lo, b_paw = ("LegBL_Up", "LegBL_Lo", "PawBL") if s > 0 else ("LegBR_Up", "LegBR_Lo", "PawBR")
            p0, p1, p2 = Vector((s * 0.35, 1.16, 0.94)), Vector((s * 0.56, 1.24, 0.52)), Vector((s * 0.54, 1.04, 0.08))
            parent_b = "Pelvis"

        sc.add_ellipsoid(p0 + Vector((s * 0.03, 0.0, -0.02)), 0.17, 0.22, 0.20, [(b_up, 0.65), (parent_b, 0.35)], mat_scales, n_seg=12, n_rings=7, rot_euler=(0.0, s * 0.25, 0.0))
        leg_d = catmull_rom([
            (p0, 0.22),
            (p0.lerp(p1, 0.55) + Vector((s * 0.05, 0.02, 0.02)), 0.18),
            (p1, 0.15),
            (p1.lerp(p2, 0.50) + Vector((0.0, -0.04, 0.0)), 0.128),
            (p2, 0.115),
        ], samples_per_seg=2)
        n_l = len(leg_d)
        lw = []
        for idx in range(n_l):
            u = idx / max(1, n_l - 1)
            if u < 0.25:
                lw.append([(b_up, 0.75), (parent_b, 0.25)])
            elif u < 0.65:
                b = (u - 0.25) / 0.40
                lw.append([(b_up, 1.0 - b), (b_lo, b)])
            elif u < 0.88:
                lw.append([(b_lo, 1.0)])
            else:
                b = (u - 0.88) / 0.12
                lw.append([(b_lo, 1.0 - b * 0.5), (b_paw, b * 0.5)])
        sc.add_sculpted_tube([p for p, _ in leg_d], [r for _, r in leg_d], [r * 0.94 for _, r in leg_d], lw, mat_scales, n_seg=12)

        elb = p1 + Vector((s * 0.04, 0.06, 0.02))
        sc.add_sharp_blade([
            (elb, 0.045),
            (elb + Vector((s * 0.14, 0.28, 0.12)), 0.026),
            (elb + Vector((s * 0.20, 0.52, 0.24)), 0.004),
        ], mat_obsidian, [(b_up, 0.5), (b_lo, 0.5)], thick_ratio=0.35, samples_per_seg=1)

        paw_c = p2 + Vector((0.0, -0.06, -0.025))
        sc.add_ellipsoid(paw_c, 0.155, 0.185, 0.062, [(b_paw, 1.0)], mat_obsidian, n_seg=10, n_rings=5)
        for ang_deg in (-36.0, 0.0, 36.0):
            rad = math.radians(ang_deg)
            dx, dy = math.sin(rad), -math.cos(rad)
            base = paw_c + Vector((dx * 0.115, dy * 0.145, 0.014))
            sc.add_smooth_strand([
                (base, 0.036),
                (base + Vector((dx * 0.10, dy * 0.12, 0.028)), 0.024),
                (base + Vector((dx * 0.19, dy * 0.22, -0.015)), 0.013),
                (base + Vector((dx * 0.23, dy * 0.27, -0.056)), 0.002),
            ], mat_ivory, [(b_paw, 1.0)], segs=6, samples_per_seg=1)
        sc.add_smooth_strand([
            (paw_c + Vector((-s * 0.05, 0.14, 0.015)), 0.026),
            (paw_c + Vector((-s * 0.07, 0.24, 0.004)), 0.014),
            (paw_c + Vector((-s * 0.09, 0.31, -0.044)), 0.002),
        ], mat_ivory, [(b_paw, 1.0)], segs=5, samples_per_seg=1)

    for s in (1.0, -1.0):
        build_dragon_leg(s, True)
        build_dragon_leg(s, False)

    w_sad = [("DragonRoot", 0.78), ("BodyMid", 0.22)]
    sc.add_curved_armor_shell((0.0, 0.14, 1.04), (math.radians(90), 0.0, 0.0), 0.41, 0.38, 0.41, 0.38, 0.90, -25.0, 205.0, 0.032, mat_crimson, w_sad, n_u=12, n_v=4, lamellar_ribs=0)
    sc.add_curved_armor_shell((0.0, 0.14, 1.14), (math.radians(90), 0.0, 0.0), 0.37, 0.33, 0.37, 0.33, 0.64, -10.0, 190.0, 0.034, mat_lacquer, w_sad, n_u=10, n_v=3, lamellar_ribs=0)
    for y_p, z_p in ((-0.20, 1.56), (0.48, 1.54)):
        sc.add_smooth_strand([
            (Vector((-0.26, y_p, 1.38)), 0.030),
            (Vector((0.0, y_p, z_p)), 0.038),
            (Vector((0.26, y_p, 1.38)), 0.030),
        ], mat_gold, w_sad, segs=7, samples_per_seg=2, squash_z=0.75)

    kansai_body_obj = sc.build_object(arm_obj)

    # 4. HUGE ARTICULATED DRAGON WINGS (`Kansai_Dragon_Wings`) - Multi-segment skinning to Wing*_Upper & Wing*_Outer
    sw = RiggedMeshBuilder("Kansai_Dragon_Wings", INV_S)
    for s in (1.0, -1.0):
        b_upper, b_outer = ("WingL_Upper", "WingL_Outer") if s > 0 else ("WingR_Upper", "WingR_Outer")
        p_sh  = Vector((s * 0.32, -0.58, 1.36))
        p_elb = Vector((s * 1.12, -0.42, 1.62))
        p_wri = Vector((s * 2.08, -0.48, 1.82))
        p_tip = Vector((s * 3.28,  0.04, 1.76))

        # Muscular wing-shoulder socket & armored leading-edge bone spar with smooth Upper->Outer blend
        sw.add_ellipsoid(p_sh, 0.14, 0.18, 0.14, [("Chest", 0.45), (b_upper, 0.55)], mat_scales, n_seg=10, n_rings=6)
        arm_d = catmull_rom([(p_sh, 0.128), (p_elb, 0.092), (p_wri, 0.076), (p_tip, 0.016)], samples_per_seg=2)
        arm_w = []
        for idx in range(len(arm_d)):
            u = idx / max(1, len(arm_d) - 1)
            if u < 0.16:
                c_w = 0.45 * (1.0 - u / 0.16)
                arm_w.append([("Chest", c_w), (b_upper, 1.0 - c_w)])
            elif u < 0.48:
                arm_w.append([(b_upper, 1.0)])
            elif u < 0.72:
                blend = smoothstep((u - 0.48) / 0.24)
                arm_w.append([(b_upper, 1.0 - blend), (b_outer, blend)])
            else:
                arm_w.append([(b_outer, 1.0)])
        sw.add_sculpted_tube([p for p, _ in arm_d], [r for _, r in arm_d], [r * 0.85 for _, r in arm_d], arm_w, mat_obsidian, n_seg=10)

        # Hooked Wing-Thumb Talon jutting forward from wrist joint
        sw.add_smooth_strand([
            (p_wri, 0.048),
            (p_wri + Vector((s * 0.08, -0.24, 0.16)), 0.030),
            (p_wri + Vector((s * 0.02, -0.42, 0.26)), 0.004),
        ], mat_ivory, [(b_upper, 0.45), (b_outer, 0.55)], segs=6, samples_per_seg=1)

        # 4 Long Splayed Wing Fingers fanning outward & back (extending cleanly past membrane!)
        f_tips = [
            p_tip,
            Vector((s * 2.94, 0.88, 1.48)),
            Vector((s * 2.28, 1.46, 1.16)),
            Vector((s * 1.48, 1.58, 1.02)),
        ]
        finger_tip_ws = [
            [(b_outer, 1.0)],
            [(b_outer, 1.0)],
            [(b_upper, 0.22), (b_outer, 0.78)],
            [(b_upper, 0.62), (b_outer, 0.38)],
        ]
        for fi, ft in enumerate(f_tips):
            if fi > 0:
                f_mid = p_wri.lerp(ft, 0.52) + Vector((0.0, 0.04, 0.10))
                tip_w = finger_tip_ws[fi]
                def finger_w_fn(u_f, tw=tip_w, bu=b_upper, bo=b_outer):
                    # Smoothly blend from wrist (50/50) to each finger's outer membrane weight
                    w_d = {bu: 0.50 * (1.0 - u_f), bo: 0.50 * (1.0 - u_f)}
                    for bn, bw in tw:
                        w_d[bn] = w_d.get(bn, 0.0) + bw * u_f
                    return w_d
                sw.add_smooth_strand([(p_wri, 0.040), (f_mid, 0.024), (ft, 0.004)], mat_obsidian, finger_w_fn, segs=6, samples_per_seg=2)

        leading_pts = [p_sh, p_elb, p_wri, p_wri.lerp(p_tip, 0.55), p_tip]
        leading_ws = [
            [("Chest", 0.45), (b_upper, 0.55)],
            [(b_upper, 1.0)],
            [(b_upper, 0.50), (b_outer, 0.50)],
            [(b_upper, 0.12), (b_outer, 0.88)],
            [(b_outer, 1.0)],
        ]
        trailing_pts = [
            Vector((s * 0.36, 0.34, 1.14)),
            f_tips[3].lerp(p_wri, 0.12),
            f_tips[2].lerp(p_wri, 0.12),
            f_tips[1].lerp(p_wri, 0.12),
            f_tips[0].lerp(p_wri, 0.10),
        ]
        trailing_ws = [
            [("DragonRoot", 0.55), ("BodyMid", 0.25), (b_upper, 0.20)],
            finger_tip_ws[3],
            finger_tip_ws[2],
            finger_tip_ws[1],
            finger_tip_ws[0],
        ]

        # 13x7 scalloped grid for smooth, crease-free organic wing folding & sweeping
        n_u_m, n_v_m = 13, 7
        grid_p, grid_w = [], []
        for iv in range(n_v_m):
            tv = iv / (n_v_m - 1)
            row_p, row_w = [], []
            for iu in range(n_u_m):
                tu = iu / (n_u_m - 1)
                idx_f = tu * 4.0
                i0 = min(3, int(idx_f))
                frac = idx_f - i0
                p_lead = leading_pts[i0].lerp(leading_pts[i0 + 1], frac)
                p_trail = trailing_pts[i0].lerp(trailing_pts[i0 + 1], frac)
                scallop = math.sin(frac * math.pi) * (0.22 if i0 > 0 else 0.14) * tv
                p_trail_sc = p_trail + (p_lead - p_trail).normalized() * scallop
                pos = p_lead.lerp(p_trail_sc, tv) + Vector((0.0, 0.0, math.sin(tv * math.pi) * 0.055))
                row_p.append(pos)

                w_dict = {}
                for bn, bw in leading_ws[i0]:
                    w_dict[bn] = w_dict.get(bn, 0.0) + bw * (1.0 - tv) * (1.0 - frac)
                for bn, bw in leading_ws[i0 + 1]:
                    w_dict[bn] = w_dict.get(bn, 0.0) + bw * (1.0 - tv) * frac
                for bn, bw in trailing_ws[i0]:
                    w_dict[bn] = w_dict.get(bn, 0.0) + bw * tv * (1.0 - frac)
                for bn, bw in trailing_ws[i0 + 1]:
                    w_dict[bn] = w_dict.get(bn, 0.0) + bw * tv * frac
                row_w.append(w_dict)
            grid_p.append(row_p)
            grid_w.append(row_w)
        sw.add_solid_membrane_panel(grid_p, grid_w, thickness=0.014, mat=mat_wing)

    kansai_wings_obj = sw.build_object(arm_obj)

    # 5. SHIRO RIDER REGALIA (`Shiro_Rider_Regalia`)
    sr = RiggedMeshBuilder("Shiro_Rider_Regalia", INV_S)
    w_s_chest = [("chest", 1.0)]
    w_s_handL = [("hand_L", 1.0)]
    w_s_hip = [("hip", 1.0)]

    sr.add_curved_armor_shell(shiro_chest_w + Vector((0.0, -0.02, 0.04)), (0.04, 0.0, 0.0), 0.165, 0.125, 0.155, 0.118, 0.24, -148.0, -32.0, 0.018, mat_lacquer, w_s_chest, n_u=8, n_v=4, lamellar_ribs=3, rib_depth=0.005)
    sr.add_curved_armor_shell(shiro_chest_w + Vector((0.0, -0.02, 0.145)), (0.04, 0.0, 0.0), 0.168, 0.128, 0.165, 0.125, 0.036, -145.0, -35.0, 0.020, mat_gold, w_s_chest, n_u=8, n_v=2, lamellar_ribs=0)
    sr.add_ellipsoid(shiro_chest_w + Vector((0.0, -0.142, 0.06)), 0.042, 0.016, 0.042, w_s_chest, mat_gold, n_seg=10, n_rings=5)

    for s in (-1.0, 1.0):
        ang0, ang1 = (-36.0, 38.0) if s > 0 else (142.0, 216.0)
        sr.add_curved_armor_shell(shiro_hip_w + Vector((s * 0.08, 0.0, -0.08)), (0.0, s * 0.36, 0.0), 0.145, 0.155, 0.185, 0.195, 0.22, ang0, ang1, 0.016, mat_lacquer, lambda tv, side=s: [("hip", 1.0 - tv * 0.45), ("thigh_L" if side > 0 else "thigh_R", tv * 0.45)], n_u=6, n_v=3, lamellar_ribs=3, rib_depth=0.005)
    for s, bn, pos in ((1.0, "arm_L", shiro_armL_w), (-1.0, "arm_R", shiro_armR_w)):
        ang0, ang1 = (-58.0, 58.0) if s > 0 else (122.0, 238.0)
        sr.add_curved_armor_shell(pos + Vector((s * 0.03, 0.0, -0.04)), (0.0, s * 0.18, 0.0), 0.095, 0.115, 0.120, 0.135, 0.22, ang0, ang1, 0.015, mat_lacquer, [(bn, 1.0)], n_u=6, n_v=3, lamellar_ribs=3, rib_depth=0.005)

    sr.add_smooth_strand([
        (shiro_hip_w + Vector((0.14, -0.26, 0.06)), 0.016),
        (shiro_hip_w + Vector((0.16, 0.10, -0.04)), 0.015),
        (shiro_hip_w + Vector((0.18, 0.48, -0.14)), 0.012),
    ], mat_lacquer, w_s_hip, segs=6, samples_per_seg=2)
    sr.add_ellipsoid(shiro_hip_w + Vector((0.14, -0.28, 0.065)), 0.032, 0.012, 0.032, w_s_hip, mat_gold, n_seg=8, n_rings=4)

    cloak_spine = [
        (shiro_chest_w + Vector((0.0, 0.14,  0.24)), Vector((0.0, 1.0, 0.15))),
        (shiro_chest_w + Vector((0.0, 0.22,  0.06)), Vector((0.0, 1.0, 0.22))),
        (shiro_chest_w + Vector((0.0, 0.30, -0.12)), Vector((0.0, 1.0, 0.30))),
        (shiro_chest_w + Vector((0.0, 0.42, -0.34)), Vector((0.0, 1.0, 0.36))),
        (shiro_chest_w + Vector((0.0, 0.52, -0.54)), Vector((0.0, 1.0, 0.40))),
    ]
    cloak_widths = [0.18, 0.24, 0.30, 0.36, 0.40]
    cloak_knots = [(0.0, "chest"), (0.28, "Cloak1"), (0.75, "Cloak2"), (1.0, "Cloak2")]
    sr.add_draped_cloak(cloak_spine, cloak_widths, mat_crimson, mat_gold, lambda tv: interpolate_spine_weights(tv, cloak_knots), n_u=12)

    quiv_base = shiro_chest_w + Vector((-0.11, 0.16, -0.02))
    quiv_top = shiro_chest_w + Vector((-0.19, 0.22, 0.32))
    sr.add_sculpted_tube([quiv_base, quiv_top], [0.042, 0.054], [0.038, 0.050], [w_s_chest, w_s_chest], mat_bow, n_seg=10)
    for ai in range(5):
        ox = (ai - 2) * 0.018
        a_base = quiv_top + Vector((ox, 0.0, -0.02))
        a_tip = a_base + Vector((-0.05, 0.04, 0.18))
        sr.add_smooth_strand([(a_base, 0.006), (a_tip, 0.006)], mat_gold, w_s_chest, segs=5, samples_per_seg=1)

    bow_grip = shiro_handL_w + Vector((0.04, -0.04, -0.01))
    bow_ctrl = [
        (bow_grip + Vector((0.0,  0.14, -0.52)), 0.011),
        (bow_grip + Vector((0.0, -0.02, -0.26)), 0.017),
        (bow_grip + Vector((0.0, -0.05,  0.00)), 0.021),
        (bow_grip + Vector((0.0, -0.02,  0.36)), 0.018),
        (bow_grip + Vector((0.0,  0.10,  0.68)), 0.014),
        (bow_grip + Vector((0.0,  0.20,  0.86)), 0.010),
    ]
    sr.add_smooth_strand(bow_ctrl, mat_bow, w_s_handL, segs=6, samples_per_seg=2)
    sr.add_smooth_strand([(bow_ctrl[0][0], 0.004), (bow_grip + Vector((0.0, 0.16, 0.02)), 0.004), (bow_ctrl[-1][0], 0.004)], mat_ivory, w_s_handL, segs=4, samples_per_seg=1)
    arr_dir = Vector((0.0, -1.0, 0.08)).normalized()
    sr.add_smooth_strand([(bow_grip - arr_dir * 0.22, 0.007), (bow_grip + arr_dir * 0.56, 0.007)], mat_arrow, w_s_handL, segs=5, samples_per_seg=1)

    shiro_regalia_obj = sr.build_object(arm_obj)
    bpy.ops.object.select_all(action="DESELECT")
    shiro_regalia_obj.select_set(True)
    for ko in kabuto_objs:
        ko.select_set(True)
    bpy.context.view_layer.objects.active = shiro_regalia_obj
    bpy.ops.object.join()

    # 6. BAKE ALL 10 CLIPS WITH UNMISTAKABLE, POWERFUL, MAJESTIC WING FLAPPING
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    if arm_obj.animation_data:
        arm_obj.animation_data_clear()

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    def set_rot(bname, rx, ry, rz):
        pb = arm_obj.pose.bones.get(bname)
        if pb:
            pb.rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz))

    def set_loc_w(bname, lx, ly, lz):
        pb = arm_obj.pose.bones.get(bname)
        if pb:
            pb.location = (lx * INV_S, ly * INV_S, lz * INV_S)

    def pose_wings(upper_up_deg: float, outer_up_deg: float, sweep_back_deg: float = 12.0, outer_sweep_deg: float = 6.0, pitch_deg: float = 0.0):
        """
        True world-axis wing articulation:
          - World Y (-s * up_deg): pure vertical FLAP (+up_deg lifts wings UP, -up_deg drives wings DOWN)
          - World Z (+s * sweep_back_deg): horizontal SWEEP (+back, -forward)
          - World X (pitch_deg): aerodynamic bank/cupping twist
        """
        for s, u_bn, o_bn in ((1.0, "WingL_Upper", "WingL_Outer"), (-1.0, "WingR_Upper", "WingR_Outer")):
            pb_u = arm_obj.pose.bones.get(u_bn)
            pb_o = arm_obj.pose.bones.get(o_bn)
            if pb_u:
                set_world_rot(pb_u, rx_deg=pitch_deg, ry_deg=-s * upper_up_deg, rz_deg=s * sweep_back_deg)
            if pb_o:
                set_world_rot(pb_o, rx_deg=pitch_deg * 0.45, ry_deg=-s * outer_up_deg, rz_deg=s * outer_sweep_deg)

    def pose_shiro(aim_up=0.0, draw_t=0.0, sway_z=0.0, lean_x=0.0, cloak_lift=18.0, cloak_wave=0.0):
        set_rot("thigh_L", -36.0, -16.0, -48.0)
        set_rot("leg_L", 52.0, 0.0, 0.0)
        set_rot("thigh_R", -36.0, 16.0, 48.0)
        set_rot("leg_R", 52.0, 0.0, 0.0)
        set_rot("hip", -2.0 + lean_x * 0.4, -6.0 * draw_t, sway_z * 0.4)
        set_rot("spine", 5.0 + lean_x * 0.4, -5.0 * draw_t, 0.0)
        set_rot("chest", 5.0 + lean_x - aim_up * 0.35, -7.0 * draw_t, -4.0 + sway_z * 0.5)
        set_rot("head", -8.0 - lean_x * 0.6 - aim_up * 0.30, 10.0 * draw_t, sway_z * 0.3)
        set_rot("arm_L", -28.0 - 16.0 * draw_t - aim_up * 0.65, -14.0 - 10.0 * draw_t, -22.0 + 6.0 * draw_t)
        set_rot("forearm_L", -18.0 - 8.0 * draw_t, -8.0, -18.0)
        set_rot("hand_L", 14.0 + 5.0 * draw_t, -6.0, -4.0)
        set_rot("arm_R", -26.0 - 18.0 * draw_t - aim_up * 0.55, -18.0 + 24.0 * draw_t, 30.0 + 32.0 * draw_t)
        set_rot("forearm_R", -42.0 - 8.0 * draw_t, 12.0, 38.0)
        set_rot("hand_R", 8.0 - 20.0 * draw_t, 14.0 + 24.0 * draw_t, 16.0 - 16.0 * draw_t)
        set_rot("Cloak1", cloak_lift + cloak_wave * 0.5, cloak_wave * 0.4, sway_z * 0.7)
        set_rot("Cloak2", cloak_lift * 0.45 + cloak_wave * 1.1, -cloak_wave * 0.6, sway_z * 1.1)

    def pose_leg_planted(bu, bl, bp, heave=0.0):
        hr = -heave * 50.0
        kr = heave * 100.0
        set_rot(bu, hr, 0.0, 0.0)
        set_rot(bl, kr, 0.0, 0.0)
        set_rot(bp, -(hr + kr), 0.0, 0.0)

    def pose_leg_walk(bu, bl, bp, u, stride=24.0, lift=44.0):
        u = u % 1.0
        if u < 0.65:
            st = u / 0.65
            ur = stride * (-1.0 + 2.0 * st)
            lr = 4.0 + 8.0 * math.sin(st * math.pi)
            pr = -(ur + lr) * 0.9
        else:
            wt = (u - 0.65) / 0.35
            ur = stride * (1.0 - 2.0 * smootherstep(wt))
            sb = math.sin(wt * math.pi)
            lr = 4.0 + lift * (sb ** 0.85)
            pr = 24.0 * sb
        set_rot(bu, ur, 0.0, 0.0)
        set_rot(bl, lr, 0.0, 0.0)
        set_rot(bp, pr, 0.0, 0.0)

    def anim_idle(t):
        ph = t * math.tau
        s = math.sin(ph)
        c = math.cos(ph)
        heave = 0.032 * (0.5 + 0.5 * s)
        set_loc_w("DragonRoot", s * 0.015, 0.0, heave)
        set_rot("DragonRoot", -2.5 * s, s * 1.5, s * 2.5)
        set_rot("Chest", -3.5 * s, 0.0, math.sin(ph - 0.5) * 4.5)
        set_rot("Neck1", -2.5 * s, 0.0, math.sin(ph - 0.9) * 5.5)
        set_rot("Neck2", 2.0 * s, 0.0, math.sin(ph - 1.3) * 6.0)
        set_rot("Neck3", 2.0 * s, 0.0, math.sin(ph - 1.7) * 5.0)
        set_rot("Head", -2.5 * s, math.sin(ph - 1.5) * 4.0, math.sin(ph - 2.0) * 7.5)
        set_rot("Jaw", -(6.0 + 8.0 * (0.5 + 0.5 * math.sin(ph - 0.5))), 0.0, 0.0)
        set_rot("WhiskerL", s * 4.0, 0.0, 14.0 + s * 6.0)
        set_rot("WhiskerR", -s * 4.0, 0.0, -14.0 - s * 6.0)
        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            lag = 0.4 + idx * 0.65
            set_rot(bn, math.sin(ph - lag) * (1.8 + idx * 1.1), 0.0, math.sin(ph - lag) * (4.5 + idx * 3.2))
        for bu, bl, bp in (("LegFL_Up", "LegFL_Lo", "PawFL"), ("LegFR_Up", "LegFR_Lo", "PawFR"), ("LegBL_Up", "LegBL_Lo", "PawBL"), ("LegBR_Up", "LegBR_Lo", "PawBR")):
            pose_leg_planted(bu, bl, bp, heave)
        # Idle: majestic slow breathing wing lift & gentle hover-flap (+/-22 deg upper, +/-18 deg outer lag)
        upper_idle = 12.0 + 22.0 * s
        outer_idle = -4.0 + 18.0 * (-0.82 * c + 0.57 * s)
        pose_wings(upper_idle, outer_idle, sweep_back_deg=16.0 + 5.0 * c, outer_sweep_deg=8.0 + 6.0 * s, pitch_deg=-5.0 * c)
        pose_shiro(aim_up=s * 2.5, draw_t=0.18, sway_z=-s * 2.0, cloak_lift=18.0, cloak_wave=s * 5.0)

    def anim_walk(t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        pose_leg_walk("LegFL_Up", "LegFL_Lo", "PawFL", t + 0.00)
        pose_leg_walk("LegBR_Up", "LegBR_Lo", "PawBR", t + 0.25)
        pose_leg_walk("LegFR_Up", "LegFR_Lo", "PawFR", t + 0.50)
        pose_leg_walk("LegBL_Up", "LegBL_Lo", "PawBL", t + 0.75)
        set_loc_w("DragonRoot", s * 0.04, 0.0, -0.02 + math.sin(ph * 2.0) * 0.03)
        set_rot("DragonRoot", -math.cos(ph * 2.0) * 2.5, s * 2.5, s * 4.5)
        set_rot("Chest", -3.0 + s * 3.0, -s * 2.0, math.sin(ph - 0.5) * 8.0)
        set_rot("Neck1", 2.0, 0.0, math.sin(ph - 1.0) * 7.0)
        set_rot("Head", -2.0, -s * 2.0, -math.sin(ph - 1.0) * 7.0)
        set_rot("Jaw", -(8.0 + abs(s) * 7.0), 0.0, 0.0)
        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            lag = 0.4 + idx * 0.65
            set_rot(bn, math.sin(ph - lag) * (2.0 + idx), 0.0, math.sin(ph - lag) * (7.0 + idx * 3.5))
        # Walk: strong rhythmic predatory wing strokes (+/-38 deg upper, +/-28 deg outer trailing whip)
        upper_walk = 22.0 + 38.0 * s
        outer_walk = 28.0 * (-0.90 * c + 0.43 * s)
        pose_wings(upper_walk, outer_walk, sweep_back_deg=14.0 + 8.0 * c, outer_sweep_deg=8.0 + 10.0 * s, pitch_deg=-9.0 * c)
        pose_shiro(draw_t=0.22, sway_z=-s * 4.0, lean_x=4.0, cloak_lift=26.0, cloak_wave=math.sin(ph * 2.0) * 6.0)

    def anim_run(t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        pose_leg_walk("LegFL_Up", "LegFL_Lo", "PawFL", t + 0.00, 34.0, 54.0)
        pose_leg_walk("LegFR_Up", "LegFR_Lo", "PawFR", t + 0.18, 34.0, 54.0)
        pose_leg_walk("LegBL_Up", "LegBL_Lo", "PawBL", t + 0.50, 32.0, 50.0)
        pose_leg_walk("LegBR_Up", "LegBR_Lo", "PawBR", t + 0.68, 32.0, 50.0)
        set_loc_w("DragonRoot", s * 0.03, -c * 0.05, 0.02 + max(0.0, -s) * 0.14)
        set_rot("DragonRoot", -4.0 + c * 6.0, s * 2.5, s * 4.0)
        set_rot("Chest", -6.0 + math.sin(ph - 0.3) * 6.0, 0.0, math.sin(ph - 0.4) * 7.0)
        set_rot("Neck1", -4.0 + math.sin(ph - 0.8) * 5.0, 0.0, math.sin(ph - 0.9) * 6.0)
        set_rot("Head", 2.0 - c * 4.0, 0.0, -math.sin(ph - 0.9) * 10.0)
        set_rot("Jaw", -(16.0 + abs(s) * 10.0), 0.0, 0.0)
        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            lag = 0.4 + idx * 0.60
            set_rot(bn, math.sin(ph - lag) * (4.0 + idx * 1.4), 0.0, math.sin(ph - lag) * (7.0 + idx * 3.5))
        # Run: strong rhythmic predatory wing strokes (+/-38 deg upper, +/-28 deg outer trailing whip)
        upper_run = 20.0 + 38.0 * s
        outer_run = 28.0 * (-0.90 * c + 0.43 * s)
        pose_wings(upper_run, outer_run, sweep_back_deg=12.0 + 12.0 * c, outer_sweep_deg=6.0 + 14.0 * s, pitch_deg=-12.0 * c)
        pose_shiro(aim_up=-4.0, draw_t=0.30, sway_z=-s * 4.0, lean_x=11.0, cloak_lift=48.0, cloak_wave=math.sin(ph * 2.0) * 9.0)

    def anim_fly(t):
        ph = t * math.tau
        s = math.sin(ph)
        c = math.cos(ph)
        # Buoyant airborne flight: body lifts on downstroke (-s), dips slightly on upstroke (+s)
        set_loc_w("DragonRoot", 0.0, 0.0, 0.62 - s * 0.16)
        set_rot("DragonRoot", -4.0 + s * 5.5, math.sin(ph - 0.4) * 2.5, math.sin(ph) * 2.5)
        set_rot("Chest", 2.0 + math.sin(ph - 0.4) * 5.0, 0.0, math.sin(ph - 0.5) * 4.0)
        set_rot("Neck1", 4.0 + math.sin(ph - 0.8) * 3.5, 0.0, math.sin(ph - 0.9) * 4.0)
        set_rot("Neck2", -4.0 + math.sin(ph - 1.3) * 2.5, 0.0, math.sin(ph - 1.4) * 3.0)
        set_rot("Head", 2.0 - math.sin(ph - 1.5) * 3.5, 0.0, -math.sin(ph - 0.8) * 7.0)
        set_rot("Jaw", -(10.0 + abs(s) * 8.0), 0.0, 0.0)
        set_rot("WhiskerL", -4.0 + math.sin(ph * 2.0) * 5.0, 0.0, 42.0 + math.sin(ph * 2.0 - 0.5) * 7.0)
        set_rot("WhiskerR", 4.0 - math.sin(ph * 2.0) * 5.0, 0.0, -42.0 - math.sin(ph * 2.0 - 0.5) * 7.0)
        # Fly: HUGE dramatic soaring Elder Dragon downstrokes (-42 deg to +48 deg upper + trailing outer fold & snap)
        upper_fly = 3.0 + 45.0 * s   # peak up = +48 deg, peak down = -42 deg
        outer_fly = -4.0 + 34.0 * (-0.88 * c + 0.47 * s)  # folds -38 deg on upstroke, snaps +30 deg on downstroke
        pose_wings(upper_fly, outer_fly, sweep_back_deg=8.0 + 14.0 * c, outer_sweep_deg=4.0 + 16.0 * s, pitch_deg=-15.0 * c)
        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            lag = idx * 0.72
            set_rot(bn, (-2.0, -4.0, -10.0, -16.0, -16.0, -10.0)[idx] + math.sin(ph - lag) * (3.5 + idx * 1.2), 0.0, math.sin(ph - lag) * (7.0 + idx * 3.5))
        for s_s, bu, bl, bp in ((1.0, "LegFL_Up", "LegFL_Lo", "PawFL"), (-1.0, "LegFR_Up", "LegFR_Lo", "PawFR")):
            set_rot(bu, 64.0 + s * 5.0, 0.0, -s_s * 22.0)
            set_rot(bl, 56.0, 0.0, 0.0)
            set_rot(bp, 26.0, 0.0, 0.0)
        for s_s, bu, bl, bp in ((1.0, "LegBL_Up", "LegBL_Lo", "PawBL"), (-1.0, "LegBR_Up", "LegBR_Lo", "PawBR")):
            set_rot(bu, 68.0 + s * 5.0, 0.0, -s_s * 18.0)
            set_rot(bl, 48.0, 0.0, 0.0)
            set_rot(bp, 24.0, 0.0, 0.0)
        pose_shiro(aim_up=-5.0, draw_t=0.34, sway_z=-s * 2.5, lean_x=12.0, cloak_lift=58.0, cloak_wave=math.sin(ph * 2.0) * 10.0)

    def anim_attack_bite(t):
        if t < 0.34:
            k = ease_in_out_cubic(t / 0.34)
            coil, ly, jaw = 24.0 * k, 0.24 * k, -42.0 * k
            upper_a = 12.0 + 34.0 * k     # flares back to +46 deg on windup
            outer_a = -4.0 + 22.0 * k
            sweep_a = 14.0 + 20.0 * k
            osweep_a = 6.0 + 16.0 * k
        elif t < 0.56:
            k = ease_out_cubic((t - 0.34) / 0.22)
            coil, ly, jaw = 24.0 - 62.0 * k, 0.24 - 0.64 * k, -42.0 * (1.0 - clamp01(k * 1.5)) - 4.0
            upper_a = 46.0 - 60.0 * k     # violently slams down/forward to -14 deg (above ground!)
            outer_a = 18.0 - 24.0 * k
            sweep_a = 34.0 - 66.0 * k     # violently slams forward to -32 deg
            osweep_a = 22.0 - 48.0 * k
        else:
            k = smootherstep((t - 0.56) / 0.44)
            coil, ly, jaw = -38.0 * (1.0 - k), -0.40 * (1.0 - k), -4.0
            upper_a = -14.0 + 26.0 * k
            outer_a = -6.0 + 2.0 * k
            sweep_a = -32.0 + 46.0 * k
            osweep_a = -26.0 + 32.0 * k
        set_loc_w("DragonRoot", 0.0, ly * 0.42, 0.04 * (1.0 - abs(ly)))
        set_rot("DragonRoot", coil * 0.14, 0.0, math.sin(t * math.tau) * 3.0)
        set_rot("Chest", coil * 0.36, 0.0, math.sin(t * math.tau) * 5.0)
        set_rot("Neck1", coil * 0.50, 0.0, 0.0)
        set_rot("Neck2", coil * 0.42, 0.0, 0.0)
        set_rot("Neck3", coil * 0.32, 0.0, 0.0)
        set_rot("Head", -coil * 0.34, 0.0, 0.0)
        set_rot("Jaw", jaw, 0.0, 0.0)
        pose_wings(upper_a, outer_a, sweep_back_deg=sweep_a, outer_sweep_deg=osweep_a, pitch_deg=-10.0 * math.sin(t * math.pi))
        for bu, bl, bp in (("LegFL_Up", "LegFL_Lo", "PawFL"), ("LegFR_Up", "LegFR_Lo", "PawFR"), ("LegBL_Up", "LegBL_Lo", "PawBL"), ("LegBR_Up", "LegBR_Lo", "PawBR")):
            pose_leg_planted(bu, bl, bp, 0.0)
        pose_shiro(draw_t=0.25, lean_x=coil * 0.14, cloak_lift=30.0, cloak_wave=math.sin(t * math.tau) * 10.0)

    def anim_attack_claw(t):
        if t < 0.28:
            k = ease_in_out_cubic(t / 0.28)
            rear, slash = k, -k
            upper_a = 12.0 + 34.0 * k     # wide menacing +46 deg flare back
            outer_a = -4.0 + 24.0 * k
            sweep_a = 14.0 + 22.0 * k
            osweep_a = 6.0 + 18.0 * k
        elif t < 0.62:
            k = ease_out_cubic((t - 0.28) / 0.34)
            rear, slash = 1.0 - 0.2 * k, -1.0 + 2.2 * k
            upper_a = 46.0 - 58.0 * k     # violently slams forward/down to -12 deg
            outer_a = 20.0 - 26.0 * k
            sweep_a = 36.0 - 68.0 * k
            osweep_a = 24.0 - 50.0 * k
        else:
            k = smootherstep((t - 0.62) / 0.38)
            rear, slash = 0.8 * (1.0 - k), 1.2 * (1.0 - k)
            upper_a = -12.0 + 24.0 * k
            outer_a = -6.0 + 2.0 * k
            sweep_a = -32.0 + 46.0 * k
            osweep_a = -26.0 + 32.0 * k
        set_loc_w("DragonRoot", 0.0, -0.14 * rear, 0.24 * rear)
        set_rot("DragonRoot", 18.0 * rear, 0.0, slash * 7.0)
        set_rot("Chest", 16.0 * rear, 0.0, slash * 11.0)
        set_rot("Neck1", -10.0 * rear, 0.0, -slash * 8.0)
        set_rot("Head", 4.0 * rear, 0.0, 0.0)
        set_rot("Jaw", -40.0 * rear, 0.0, 0.0)
        set_rot("LegFL_Up", -54.0 * max(0.0, slash) - 24.0 * rear, 0.0, -20.0 * slash - 10.0 * rear)
        set_rot("LegFL_Lo", -24.0 * rear + 28.0 * max(0.0, slash), 0.0, 0.0)
        set_rot("LegFR_Up", -54.0 * max(0.0, -slash) - 24.0 * rear, 0.0, -20.0 * slash + 10.0 * rear)
        set_rot("LegFR_Lo", -24.0 * rear + 28.0 * max(0.0, -slash), 0.0, 0.0)
        pose_wings(upper_a, outer_a, sweep_back_deg=sweep_a, outer_sweep_deg=osweep_a, pitch_deg=-8.0 * slash)
        pose_shiro(draw_t=0.4 * rear, sway_z=-slash * 5.0, lean_x=8.0 * rear, cloak_lift=34.0, cloak_wave=slash * 10.0)

    def anim_cast_slam(t):
        s = smootherstep(math.sin(t * math.pi))
        if t < 0.35:
            k = ease_in_out_cubic(t / 0.35)
            upper_a = 12.0 + 34.0 * k     # flare back +46 deg on windup
            outer_a = -4.0 + 22.0 * k
            sweep_a = 14.0 + 20.0 * k
        elif t < 0.65:
            k = ease_out_cubic((t - 0.35) / 0.30)
            upper_a = 46.0 - 60.0 * k     # violently slam down/forward -14 deg
            outer_a = 18.0 - 24.0 * k
            sweep_a = 34.0 - 64.0 * k
        else:
            k = smootherstep((t - 0.65) / 0.35)
            upper_a = -14.0 + 26.0 * k
            outer_a = -6.0 + 2.0 * k
            sweep_a = -30.0 + 44.0 * k
        set_loc_w("DragonRoot", 0.0, -0.18 * s, 0.26 * s)
        set_rot("DragonRoot", 14.0 * s, 0.0, 0.0)
        set_rot("Chest", 18.0 * s, 0.0, 0.0)
        set_rot("Neck1", -18.0 * s, 0.0, 0.0)
        set_rot("Head", 14.0 * s, 0.0, 0.0)
        set_rot("Jaw", -48.0 * s, 0.0, 0.0)
        pose_wings(upper_a, outer_a, sweep_back_deg=sweep_a, outer_sweep_deg=sweep_a * 0.6, pitch_deg=-10.0 * s)
        pose_shiro(aim_up=18.0 * s, draw_t=0.5 * s, cloak_lift=48.0, cloak_wave=s * 12.0)

    def anim_cast_arrows(t):
        s = smootherstep(math.sin(t * math.pi))
        ph = t * math.tau
        draw_t = ease_out_cubic(t / 0.5) if t < 0.5 else max(0.0, 1.0 - (t - 0.5) / 0.25)
        set_loc_w("DragonRoot", 0.0, 0.0, 0.08 * s)
        set_rot("Neck1", 10.0 * s, 0.0, 0.0)
        set_rot("Jaw", -24.0 * s, 0.0, 0.0)
        upper_a = 12.0 + 28.0 * s + 10.0 * math.sin(ph * 2.0) * s
        outer_a = -4.0 + 18.0 * math.cos(ph * 2.0) * s
        pose_wings(upper_a, outer_a, sweep_back_deg=14.0 + 12.0 * s, outer_sweep_deg=8.0, pitch_deg=-6.0 * s)
        set_loc_w("RiderMount", 0.0, 0.0, 0.12 * s)
        pose_shiro(aim_up=46.0 * s, draw_t=draw_t, cloak_lift=32.0, cloak_wave=s * 12.0)

    def anim_cast_roar(t):
        s = smootherstep(math.sin(t * math.pi))
        ph = t * math.tau
        set_loc_w("DragonRoot", 0.0, 0.0, 0.60 * s)
        set_rot("DragonRoot", 18.0 * s, math.sin(ph) * 2.5 * s, math.sin(ph) * 4.0 * s)
        set_rot("Chest", 14.0 * s, 0.0, 0.0)
        set_rot("Neck1", 14.0 * s, 0.0, 0.0)
        set_rot("Head", 12.0 * s, 0.0, 0.0)
        set_rot("Jaw", -50.0 * s, 0.0, 0.0)
        upper_a = 14.0 + 34.0 * math.sin(ph * 2.0) * s + 10.0 * s
        outer_a = 28.0 * (-math.cos(ph * 2.0)) * s
        pose_wings(upper_a, outer_a, sweep_back_deg=16.0 + 16.0 * math.cos(ph * 2.0) * s, outer_sweep_deg=10.0 * math.sin(ph * 2.0) * s, pitch_deg=-12.0 * s)
        for s_s, bu, bl, bp in ((1.0, "LegFL_Up", "LegFL_Lo", "PawFL"), (-1.0, "LegFR_Up", "LegFR_Lo", "PawFR")):
            set_rot(bu, -26.0 * s, 0.0, -s_s * 18.0 * s)
            set_rot(bl, 46.0 * s, 0.0, 0.0)
        pose_shiro(aim_up=22.0 * s, draw_t=0.5 * s, lean_x=-10.0 * s, cloak_lift=54.0, cloak_wave=math.sin(ph) * 12.0)

    def anim_death(t):
        drop = smootherstep(min(1.0, t / 0.72))
        set_loc_w("DragonRoot", 0.0, 0.0, -0.58 * drop)
        set_rot("DragonRoot", -12.0 * drop, 20.0 * drop, 8.0 * drop)
        set_rot("Chest", -16.0 * drop, 0.0, 12.0 * drop)
        set_rot("Neck1", -24.0 * drop, 0.0, 16.0 * drop)
        set_rot("Neck2", -20.0 * drop, 0.0, 14.0 * drop)
        set_rot("Head", -16.0 * drop, 0.0, 0.0)
        set_rot("Jaw", -20.0 * drop, 0.0, 0.0)
        # Death: wings collapse heavily downward onto the ground (resting flat near Z=0 without sinking underground!)
        upper_d = 12.0 - 26.0 * drop
        outer_d = -4.0 + 14.0 * drop
        pose_wings(upper_d, outer_d, sweep_back_deg=12.0 - 22.0 * drop, outer_sweep_deg=-12.0 * drop, pitch_deg=10.0 * drop)
        for bu, bl in (("LegFL_Up", "LegFL_Lo"), ("LegFR_Up", "LegFR_Lo"), ("LegBL_Up", "LegBL_Lo"), ("LegBR_Up", "LegBR_Lo")):
            set_rot(bu, 45.0 * drop, 0.0, 0.0)
            set_rot(bl, 40.0 * drop, 0.0, 0.0)
        pose_shiro(aim_up=-24.0 * drop, draw_t=0.0, lean_x=22.0 * drop, cloak_lift=6.0)

    def make_clip(name, n_frames, fn, loop=True):
        bake_action_to_nla(arm_obj, name, n_frames, lambda _pb, ph: fn(ph), loop=loop)

    make_clip("Idle", 64, anim_idle, True)
    make_clip("Walk", 36, anim_walk, True)
    make_clip("Run", 24, anim_run, True)
    make_clip("Fly", 44, anim_fly, True)
    make_clip("Attack", 28, anim_attack_bite, True)
    make_clip("Attack2", 28, anim_attack_claw, True)
    make_clip("CastSlam", 30, anim_cast_slam, False)
    make_clip("CastDevour", 30, anim_cast_arrows, False)
    make_clip("CastSummon", 32, anim_cast_roar, False)
    make_clip("Death", 34, anim_death, False)

    export_rigged_glb(OUT_SHIRO, arm_obj, [kansai_body_obj, kansai_wings_obj, shiro_body_obj, shiro_regalia_obj])
    verify_glb(
        OUT_SHIRO,
        ["Kansai_Dragon_Body", "Kansai_Dragon_Wings", "Shiro_Rider_Body", "Shiro_Rider_Regalia"],
        ["Idle", "Walk", "Run", "Fly", "Attack", "Attack2", "CastSlam", "CastDevour", "CastSummon", "Death"],
        (8000, 28000),
    )

    OUT_SHIRO_DIST.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(OUT_SHIRO, OUT_SHIRO_DIST)
    print(f"[COPIED] {OUT_SHIRO} -> {OUT_SHIRO_DIST}")


def verify_wing_displacement_and_render_proof():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(OUT_SHIRO))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    wings = bpy.data.objects["Kansai_Dragon_Wings"]

    bone_names = [b.name for b in arm.data.bones if "Wing" in b.name]
    print("[WING BONES]", bone_names)
    for req in ("WingL_Upper", "WingL_Outer", "WingR_Upper", "WingR_Outer"):
        assert req in bone_names, f"Missing wing bone {req}!"

    deps = bpy.context.evaluated_depsgraph_get()
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True

    print("[WING Z-EXCURSION REPORT]")
    for cname in ("Idle", "Walk", "Run", "Fly", "Attack", "Attack2", "CastSlam", "CastDevour", "CastSummon", "Death"):
        act = next(st.action for tr in arm.animation_data.nla_tracks for st in tr.strips if tr.name == cname)
        arm.animation_data.action = act
        if hasattr(arm.animation_data, "action_slot") and act.slots:
            arm.animation_data.action_slot = act.slots[0]
        f_max = int(act.frame_range[1])
        min_z_all, max_z_all = [], []
        for f in range(0, f_max + 1, 2):
            bpy.context.scene.frame_set(f)
            deps.update()
            ev = wings.evaluated_get(deps)
            mw = ev.matrix_world
            me = ev.to_mesh()
            zs = [(mw @ v.co).z for v in me.vertices]
            min_z_all.append((f, min(zs)))
            max_z_all.append((f, max(zs)))
            ev.to_mesh_clear()
        top_f, top_z = max(max_z_all, key=lambda x: x[1])
        bot_f, bot_z = min(min_z_all, key=lambda x: x[1])
        span = top_z - bot_z
        print(f"  {cname:11s}: minZ={bot_z:+.2f}m (f={bot_f:2d}) | maxZ={top_z:+.2f}m (f={top_f:2d}) | vertical_span={span:.2f}m")
        assert span > 1.2, f"Wing flap too small in {cname}: span={span:.2f}m"

    # Studio EEVEE 2-Frame Proof Render (Fly Peak Upstroke f=11 vs Peak Downstroke f=33)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items else "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 900
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.10, 0.11, 0.15, 1.0)
        bg.inputs["Strength"].default_value = 0.95

    bpy.ops.mesh.primitive_plane_add(size=24.0, location=(0, 0, -0.005))
    g = bpy.context.active_object
    g.data.materials.append(make_solid_mat("Ground", (0.12, 0.12, 0.16, 1.0), rough=0.88))

    for name, rot_deg, energy, col in (
        ("KeySun", (44, 0, 32), 3.6, (1.0, 0.93, 0.85)),
        ("FillSun", (58, 0, -110), 1.6, (0.72, 0.84, 1.0)),
        ("RimSun", (36, 0, 172), 2.8, (1.0, 0.45, 0.35)),
    ):
        ld = bpy.data.lights.new(name, type="SUN")
        ld.energy = energy
        ld.color = col
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)

    for o in bpy.data.objects:
        if o.parent is None and o.type in ("ARMATURE", "MESH") and o is not g:
            o.rotation_euler.z = math.radians(24.0)

    fly_act = next(st.action for tr in arm.animation_data.nla_tracks for st in tr.strips if tr.name == "Fly")
    arm.animation_data.action = fly_act
    if hasattr(arm.animation_data, "action_slot") and fly_act.slots:
        arm.animation_data.action_slot = fly_act.slots[0]

    cd = bpy.data.cameras.new("Cam")
    cd.lens = 35.0
    co = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(co)
    co.location = (7.2, -5.8, 2.9)
    co.rotation_euler = (Vector((0.0, 0.25, 1.85)) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = co

    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    for frame_idx, fname in ((11, "dragon_wings_up.png"), (33, "dragon_wings_down.png")):
        scene.frame_set(frame_idx)
        bpy.context.view_layer.update()
        out_png = SCRATCH_DIR / fname
        scene.render.filepath = str(out_png)
        bpy.ops.render.render(write_still=True)
        print(f"[PROOF RENDERED] {out_png} (Fly frame={frame_idx})")


def main():
    build_shiro_and_kansai()
    verify_wing_displacement_and_render_proof()


if __name__ == "__main__":
    main()
