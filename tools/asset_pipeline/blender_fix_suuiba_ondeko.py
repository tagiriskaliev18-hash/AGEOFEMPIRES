"""
Blender 5.3 Surgical Polish Script for Demon Suuiba & Demon Ondeko
==================================================================
Fixes EEVEE QA defects in:
  1. game/public/assets/models/demon_suuiba.glb
     - Continuous Forearm -> Wrist -> Sculpted Muscular Clawed Hand mesh
       with 50/50 Forearm/Hand weight blending at the wrist seam (ZERO gap
       in Idle, Walk, Run, Leap, Attack, Death).
     - Elongated curved Blood-Steel forearm scythe-blades anchored directly
       into an ossified obsidian-bone forearm ridge.
  2. game/public/assets/models/demon_ondeko.glb
     - Replaces parallel accordion hair tubes with wild, organic,
       varied-angle tapered white-silver jagged kabuki demon mane locks.
     - Fixes thigh crease/pinch in hakama weights & geometry (smooth
       hip/thigh weight gradient + clean cylindrical flared pleated hakama).
     - Sharpens the Hannya mask into an angular, sunken-cheek, carved
       Japanese Hannya demon mask (protruding cheekbones, furrowed angry
       brow ridges, recessed eye sockets, sculpted nose bridge, snarling
       angular fanged jaw).

Renders updated EEVEE previews to:
  - C:\\Users\\tagir\\.gemini\\antigravity\\brain\\5fd23579-75dc-4613-aee5-ceff927b073c\\scratch\\demon_suuiba_preview.png
  - C:\\Users\\tagir\\.gemini\\antigravity\\brain\\5fd23579-75dc-4613-aee5-ceff927b073c\\scratch\\demon_ondeko_preview.png

Run via:
  "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --python-exit-code 1 --python tools\\asset_pipeline\\blender_fix_suuiba_ondeko.py
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import struct
import tempfile

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = REPO_ROOT / "game" / "public" / "assets" / "models"
SCRATCH_DIR = Path(r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch")

OUT_SUUIBA = MODELS_DIR / "demon_suuiba.glb"
OUT_ONDEKO = MODELS_DIR / "demon_ondeko.glb"

TEX_SIZE = 1024
TMP_TEX_DIR = Path(tempfile.mkdtemp(prefix="fix_suuiba_ondeko_"))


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

    def add_loft(
        self,
        rings,
        mat,
        cap_start=True,
        cap_end=True,
        uv_u_scale=1.0,
        uv_v_scale=1.0,
        smooth=True,
        per_vert_weights=None,
    ):
        """
        Loft a sequence of rings. Each ring in `rings` is (pts, ring_weight).
        If `per_vert_weights` is provided, it must match `rings` shape `[n_rings][n_seg]`
        so weights can vary cleanly around a ring (e.g., left/right hip split).
        """
        m_idx = self.mat_index(mat)
        n_rings = len(rings)
        n_seg = len(rings[0][0])
        bm_rings = []
        for r_i, (pts, w) in enumerate(rings):
            row = []
            for s_i, p in enumerate(pts):
                v = self.bm.verts.new(Vector(p) * self.sf)
                vw = per_vert_weights[r_i][s_i] if per_vert_weights is not None else w
                self.set_weights(v, vw)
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
        per_vert_weight_fn=None,
    ):
        n = len(centers)
        rings = []
        pv_weights = [] if per_vert_weight_fn is not None else None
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
            row_w = []
            for s in range(n_seg):
                th = (s / n_seg) * math.tau
                sr, ox, oy = (1.0, 0.0, 0.0) if profile_fn is None else profile_fn(u_frac, th)
                lx = math.cos(th) * rx * sr + ox
                ly = math.sin(th) * ry * sr + oy
                wp = c + side * lx + up * ly
                pts.append(wp)
                if per_vert_weight_fn is not None:
                    row_w.append(per_vert_weight_fn(u_frac, wp))
            rings.append((pts, weights_list[i]))
            if pv_weights is not None:
                pv_weights.append(row_w)

        if closed_loop:
            rings.append((list(rings[0][0]), rings[0][1]))
            if pv_weights is not None:
                pv_weights.append(list(pv_weights[0]))
            cap_start = False
            cap_end = False

        self.add_loft(
            rings,
            mat,
            cap_start=cap_start,
            cap_end=cap_end,
            uv_u_scale=uv_u_scale,
            uv_v_scale=uv_v_scale,
            smooth=smooth,
            per_vert_weights=pv_weights,
        )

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

    def add_ellipsoid(self, center, rx, ry, rz, weights, mat, n_seg=12, n_rings=8, rot_euler=(0.0, 0.0, 0.0), deform_fn=None, smooth=True):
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
        self.add_loft(rings, mat, cap_start=True, cap_end=True, uv_u_scale=1.5, uv_v_scale=1.5, smooth=smooth)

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


# ==============================================================================
# 3. ARMATURE, NLA ANIMATION ENGINE & OPAQUE GLB EXPORT/VERIFY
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


def set_world_loc(pb, wx=0.0, wy=0.0, wz=0.0):
    R = pb.bone.matrix_local.to_3x3()
    pb.location = R.inverted() @ Vector((wx, wy, wz))


def set_world_scale(pb, sx=1.0, sy=1.0, sz=1.0):
    pb.scale = (sx, sy, sz)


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
            if pb.rotation_mode == "QUATERNION":
                pb.keyframe_insert(data_path="rotation_quaternion", frame=f)
            else:
                pb.keyframe_insert(data_path="rotation_euler", frame=f)
            if pb.location.length > 1e-5 or pb.name in ("Root", "Pelvis", "MonRing"):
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
    print(f"[VERIFIED] {glb_path.name}: {sz_kb:.1f} KB | tris={tris} | clips={clip_names} | nodes={node_names}")
    assert tri_range[0] <= tris <= tri_range[1], f"{glb_path.name} tris={tris} outside {tri_range}!"
    return {"kb": sz_kb, "tris": tris, "clips": clip_names}


# ==============================================================================
# 4. POLISHED DEMON SUUIBA — CONTINUOUS WRIST/HAND + ANCHORED SCYTHE-BLADES
# ==============================================================================

def _make_suuiba_materials():
    u, v = build_uv_grid(TEX_SIZE)
    turb = fbm2d(u, v, octaves=5, freq=10.0, seed=31.1)
    fiber = np.sin(u * 150.0 + v * 110.0 + turb * 10.0) * 0.5 + 0.5
    blood = np.clip((fbm2d(u * 1.8, v * 1.8, octaves=4, freq=6.0, seed=32.4) - 0.45) * 2.5, 0.0, 1.0)
    sinew_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    sinew_rgb[..., 0] = 0.28 + 0.18 * fiber + 0.22 * blood
    sinew_rgb[..., 1] = 0.02 + 0.02 * fiber + 0.01 * blood
    sinew_rgb[..., 2] = 0.025 + 0.02 * fiber + 0.015 * blood
    sinew_rgh = np.clip(0.32 - 0.16 * blood, 0.14, 0.46)

    bn = fbm2d(u, v, octaves=4, freq=12.0, seed=33.7)
    ridge = np.sin(v * math.pi * 16.0 + bn * 2.5) * 0.5 + 0.5
    eb = np.clip((v - 0.52) * 2.0, 0.0, 1.0)
    char_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    char_rgb[..., 0] = 0.06 + 0.07 * bn + 0.28 * eb + 0.04 * ridge
    char_rgb[..., 1] = 0.04 + 0.04 * bn + 0.02 * ridge
    char_rgb[..., 2] = 0.05 + 0.05 * bn + 0.02 * ridge

    w_u = np.sin(u * 380.0) * 0.5 + 0.5
    grime = fbm2d(u, v, octaves=4, freq=9.0, seed=34.9)
    cloth_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    cloth_rgb[..., 0] = 0.12 + 0.05 * w_u + 0.06 * grime + 0.14 * np.clip((v - 0.7) * 3.0, 0.0, 1.0)
    cloth_rgb[..., 1] = 0.08 + 0.03 * w_u + 0.04 * grime
    cloth_rgb[..., 2] = 0.09 + 0.03 * w_u + 0.04 * grime

    return {
        "sinew": make_pbr_tex_mat("Suuiba_Sinew", sinew_rgb, fiber * 0.4 + turb * 0.4, sinew_rgh, metallic=0.05, normal_strength=1.45, coat=0.25),
        "obsidian_bone": make_pbr_tex_mat("Suuiba_ObsidianBone", char_rgb, ridge * 0.5 + bn * 0.4, 0.24 + 0.14 * (1.0 - ridge), metallic=0.35, normal_strength=1.5),
        "warcloth": make_pbr_tex_mat("Suuiba_WarCloth", cloth_rgb, w_u * 0.4 + grime * 0.4, 0.78 + 0.14 * grime, normal_strength=1.2),
        "blood_steel": make_solid_mat("Suuiba_BloodSteel", (0.28, 0.03, 0.04, 1.0), rough=0.18, metal=0.82, emissive=(0.45, 0.02, 0.02), em_str=0.35, coat=0.4),
        "fang": make_solid_mat("Suuiba_Fang", (0.82, 0.74, 0.58, 1.0), rough=0.28, metal=0.04),
        "eye": make_solid_mat("Suuiba_BloodEye", (1.0, 0.12, 0.04, 1.0), rough=0.06, emissive=(1.0, 0.15, 0.03), em_str=4.5),
        "throat": make_solid_mat("Suuiba_Throat", (0.55, 0.03, 0.03, 1.0), rough=0.2, emissive=(0.8, 0.05, 0.02), em_str=1.6),
    }


def _build_suuiba_continuous_arm_and_hand(mb: RiggedMeshBuilder, mats: dict, side: str, sx: float):
    """
    Build a continuous Forearm -> Wrist -> Sculpted Muscular Clawed Hand mesh
    with 50/50 Forearm/Hand blending at the wrist joint so ZERO gap ever appears,
    plus elongated blood-steel forearm scythe-blades anchored directly into an
    ossified forearm bone-ridge.
    """
    sh = Vector((sx * 0.28, -0.16, 1.64))
    elb = Vector((sx * 0.44, -0.14, 1.28))
    wri = Vector((sx * 0.46, -0.34, 0.90))
    hand_tip = Vector((sx * 0.45, -0.44, 0.78))
    hand_dir = (hand_tip - wri).normalized()

    # Shoulder deltoid cap + dorsal obsidian spike
    mb.add_ellipsoid(
        sh, 0.088, 0.095, 0.085,
        {f"Shoulder{side}": 0.6, f"UpperArm{side}": 0.4},
        mats["sinew"], n_seg=16, n_rings=10,
    )
    mb.add_sharp_blade(
        [(sh + Vector((sx * 0.04, 0.0, 0.04)), 0.040), (sh + Vector((sx * 0.20, 0.08, 0.20)), 0.004)],
        mats["obsidian_bone"],
        {f"Shoulder{side}": 0.5, f"UpperArm{side}": 0.5},
        thick_ratio=0.4, samples_per_seg=2,
    )

    # Upper arm smoothly overlapping elbow
    ua_d = catmull_rom([(sh, 0.084), (sh.lerp(elb, 0.5), 0.072), (elb, 0.062)], samples_per_seg=3)
    mb.add_sculpted_tube(
        [p for p, _ in ua_d],
        [r for _, r in ua_d],
        [r * 1.03 for _, r in ua_d],
        [{f"UpperArm{side}": 1.0 - (i / max(1, len(ua_d) - 1)) * 0.45,
          f"Forearm{side}": (i / max(1, len(ua_d) - 1)) * 0.45} for i in range(len(ua_d))],
        mats["sinew"], n_seg=18,
    )

    # Continuous Forearm -> Wrist -> Sculpted Muscular Palm Loft
    # Orientation basis:
    #   lat_axis: dorsal/blade side -> thumb/inner side (roughly world X * sx, orthogonalized)
    #   thick_axis: palm-back -> inner-palm
    palm_mid = wri + hand_dir * 0.068
    knuckle_c = wri + hand_dir * 0.132

    station_specs = [
        # (pos, r_lat, r_thick, weights, muscle_ridge, palm_cup)
        (elb,                           0.062, 0.062, {f"UpperArm{side}": 0.38, f"Forearm{side}": 0.62}, 0.00, 0.00),
        (elb.lerp(wri, 0.22),           0.070, 0.068, {f"Forearm{side}": 1.00},                           0.10, 0.00),
        (elb.lerp(wri, 0.48),           0.072, 0.066, {f"Forearm{side}": 1.00},                           0.14, 0.00),
        (elb.lerp(wri, 0.72),           0.060, 0.052, {f"Forearm{side}": 0.88, f"Hand{side}": 0.12},      0.10, 0.00),
        (elb.lerp(wri, 0.88),           0.050, 0.042, {f"Forearm{side}": 0.68, f"Hand{side}": 0.32},      0.06, 0.00),
        (wri,                           0.047, 0.037, {f"Forearm{side}": 0.50, f"Hand{side}": 0.50},      0.04, 0.02),
        (wri.lerp(palm_mid, 0.55),      0.056, 0.035, {f"Forearm{side}": 0.28, f"Hand{side}": 0.72},      0.06, 0.08),
        (palm_mid,                      0.066, 0.032, {f"Forearm{side}": 0.10, f"Hand{side}": 0.90},      0.08, 0.14),
        (palm_mid.lerp(knuckle_c, 0.6), 0.070, 0.029, {f"Hand{side}": 1.00},                              0.10, 0.16),
        (knuckle_c,                     0.062, 0.024, {f"Hand{side}": 1.00},                              0.14, 0.12),
    ]

    n_seg = 18
    rings = []
    # Fixed anatomical wrist/hand axes so the palm flattens naturally across the blade-thumb plane
    lat_dir = Vector((sx * 0.26, 0.86, -0.44)).normalized()  # spread across finger/knuckle plane
    lat_dir = (lat_dir - hand_dir * lat_dir.dot(hand_dir)).normalized()
    thick_dir = hand_dir.cross(lat_dir).normalized()
    if thick_dir.x * sx < 0:
        thick_dir = -thick_dir

    for idx, (pos, r_lat, r_thick, w, ridge_amp, cup_amp) in enumerate(station_specs):
        pts = []
        for s in range(n_seg):
            th = (s / n_seg) * math.tau
            ca, sa = math.cos(th), math.sin(th)
            # Dorsal bone ridge along +thick_dir (outer arm/back of hand)
            dorsal = max(0.0, ca) ** 3 * ridge_amp * r_thick
            # Concave cupped inner palm along -thick_dir (inner palm)
            cup = max(0.0, -ca) ** 2 * cup_amp * r_thick
            # Muscular extensor/flexor ribs along the palm/knuckles
            tendon = 0.06 * math.cos(th * 4.0) * (idx / max(1, len(station_specs) - 1)) * r_thick
            t_off = ca * r_thick + dorsal + cup + tendon
            l_off = sa * r_lat
            pts.append(pos + thick_dir * t_off + lat_dir * l_off)
        rings.append((pts, w))

    mb.add_loft(rings, mats["sinew"], cap_start=True, cap_end=True, uv_u_scale=1.2, uv_v_scale=2.4)

    # Dorsal ossified knuckle plates on the back of the sculpted hand
    for ki in range(3):
        k_frac = (ki - 1.0) * 0.036
        k_base = palm_mid.lerp(knuckle_c, 0.75) + lat_dir * k_frac + thick_dir * 0.018
        k_tip = k_base + hand_dir * 0.042 + thick_dir * 0.018
        mb.add_sharp_blade(
            [(k_base, 0.016), (k_tip, 0.003)],
            mats["obsidian_bone"],
            {f"Hand{side}": 1.0},
            thick_ratio=0.45, samples_per_seg=1,
        )

    # 4 Articulated Predatory Finger Claws anchored INSIDE the sculpted knuckle ridge
    # Curl direction: downward & inward toward inner palm (-thick_dir * 0.7 + hand_dir * 0.5)
    palm_in = (-thick_dir * 0.75 + Vector((-sx * 0.35, -0.35, -0.55))).normalized()
    for fi in range(4):
        spread = (fi - 1.5)
        f_lat = spread * 0.034
        f_splay = spread * 0.016
        f_curl = 0.014 * abs(spread)
        f0 = knuckle_c - hand_dir * 0.018 + lat_dir * f_lat + thick_dir * (0.004 - f_curl * 0.25)
        f1 = f0 + hand_dir * 0.046 + lat_dir * f_splay + palm_in * (0.022 + f_curl * 0.4)
        f2 = f1 + hand_dir * 0.038 + lat_dir * (f_splay * 0.5) + palm_in * 0.048
        f3 = f2 + hand_dir * 0.018 + palm_in * 0.046
        # Flesh proximal finger phalanx -> curved blood-steel raptor talon
        mb.add_smooth_strand(
            [(f0, 0.014), (f1, 0.0105)],
            mats["sinew"], {f"Hand{side}": 1.0}, segs=8, samples_per_seg=2,
        )
        mb.add_sharp_blade(
            [(f0.lerp(f1, 0.60), 0.011), (f1, 0.010), (f2, 0.007), (f3, 0.002)],
            mats["blood_steel"], {f"Hand{side}": 1.0}, thick_ratio=0.42, samples_per_seg=2,
        )

    # Opposable Inner Thumb Talon anchored inside the palm heel
    th0 = palm_mid - lat_dir * 0.046 - thick_dir * 0.010
    th1 = th0 + hand_dir * 0.036 - lat_dir * 0.030 + palm_in * 0.024
    th2 = th1 + hand_dir * 0.024 - lat_dir * 0.012 + palm_in * 0.040
    mb.add_smooth_strand([(th0, 0.015), (th1, 0.0105)], mats["sinew"], {f"Hand{side}": 1.0}, segs=8, samples_per_seg=2)
    mb.add_sharp_blade([(th1, 0.011), (th2, 0.002)], mats["blood_steel"], {f"Hand{side}": 1.0}, thick_ratio=0.42, samples_per_seg=2)

    # Muscular Forearm Bone-Ridge (`obsidian_bone`) growing straight out of the outer forearm
    fa_dir = (wri - elb).normalized()
    out_dir = Vector((sx * 0.92, -0.22, 0.32)).normalized()
    out_dir = (out_dir - fa_dir * out_dir.dot(fa_dir)).normalized()

    ridge_pts = [
        (elb + out_dir * 0.025 + Vector((0, 0.02, 0.03)), 0.028),
        (elb.lerp(wri, 0.28) + out_dir * 0.056, 0.038),
        (elb.lerp(wri, 0.60) + out_dir * 0.062, 0.040),
        (elb.lerp(wri, 0.88) + out_dir * 0.046, 0.030),
        (wri + out_dir * 0.036 + hand_dir * 0.030, 0.014),
    ]
    mb.add_sharp_blade(
        ridge_pts,
        mats["obsidian_bone"],
        lambda u: {f"Forearm{side}": 1.0 - 0.30 * max(0.0, (u - 0.65) / 0.35),
                   f"Hand{side}": 0.30 * max(0.0, (u - 0.65) / 0.35)},
        thick_ratio=0.52, samples_per_seg=2,
    )
    # Rear elbow bone spur
    mb.add_sharp_blade(
        [(elb + out_dir * 0.02, 0.026), (elb + out_dir * 0.09 + Vector((0, 0.11, 0.09)), 0.003)],
        mats["obsidian_bone"], {f"Forearm{side}": 0.85, f"UpperArm{side}": 0.15},
        thick_ratio=0.40, samples_per_seg=2,
    )

    # Elongated Curved Blood-Steel Forearm Scythe-Blade anchored directly inside the bone-ridge!
    mb.add_sharp_blade(
        [
            (elb.lerp(wri, 0.24) + out_dir * 0.048, 0.032),
            (elb.lerp(wri, 0.56) + out_dir * 0.068 - Vector((0, 0.05, 0.01)), 0.056),
            (wri + out_dir * 0.065 + Vector((0, -0.18, -0.07)), 0.048),
            (wri + out_dir * 0.035 + Vector((0, -0.37, -0.08)), 0.030),
            (wri + out_dir * 0.010 + Vector((-sx * 0.02, -0.52, 0.01)), 0.003),
        ],
        mats["blood_steel"],
        {f"Forearm{side}": 0.65, f"Blade{side}": 0.35},
        thick_ratio=0.20, samples_per_seg=3,
    )


def build_suuiba():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = _make_suuiba_materials()

    bones = [
        ("Root", None, (0, 0, 0), (0, 0, 0.25)),
        ("Pelvis", "Root", (0, 0.10, 1.02), (0, 0.06, 1.18)),
        ("Spine", "Pelvis", (0, 0.06, 1.18), (0, -0.06, 1.44)),
        ("Chest", "Spine", (0, -0.06, 1.44), (0, -0.22, 1.72)),
        ("Neck", "Chest", (0, -0.22, 1.72), (0, -0.34, 1.82)),
        ("Head", "Neck", (0, -0.34, 1.82), (0, -0.52, 1.94)),
        ("Jaw", "Head", (0, -0.40, 1.78), (0, -0.58, 1.74)),
        ("ShoulderL", "Chest", (0.14, -0.18, 1.66), (0.28, -0.16, 1.64)),
        ("UpperArmL", "ShoulderL", (0.28, -0.16, 1.64), (0.44, -0.14, 1.28)),
        ("ForearmL", "UpperArmL", (0.44, -0.14, 1.28), (0.46, -0.34, 0.90)),
        ("HandL", "ForearmL", (0.46, -0.34, 0.90), (0.45, -0.44, 0.78)),
        ("BladeL", "ForearmL", (0.46, -0.18, 1.18), (0.50, -0.42, 0.62)),
        ("ShoulderR", "Chest", (-0.14, -0.18, 1.66), (-0.28, -0.16, 1.64)),
        ("UpperArmR", "ShoulderR", (-0.28, -0.16, 1.64), (-0.44, -0.14, 1.28)),
        ("ForearmR", "UpperArmR", (-0.44, -0.14, 1.28), (-0.46, -0.34, 0.90)),
        ("HandR", "ForearmR", (-0.46, -0.34, 0.90), (-0.45, -0.44, 0.78)),
        ("BladeR", "ForearmR", (-0.46, -0.18, 1.18), (-0.50, -0.42, 0.62)),
        ("ThighL", "Pelvis", (0.16, 0.08, 1.02), (0.24, -0.14, 0.62)),
        ("ShinL", "ThighL", (0.24, -0.14, 0.62), (0.24, 0.14, 0.28)),
        ("FootL", "ShinL", (0.24, 0.14, 0.28), (0.25, -0.16, 0.04)),
        ("ThighR", "Pelvis", (-0.16, 0.08, 1.02), (-0.24, -0.14, 0.62)),
        ("ShinR", "ThighR", (-0.24, -0.14, 0.62), (-0.24, 0.14, 0.28)),
        ("FootR", "ShinR", (-0.24, 0.14, 0.28), (-0.25, -0.16, 0.04)),
        ("LoinclothF", "Pelvis", (0, -0.08, 0.98), (0, -0.16, 0.56)),
        ("LoinclothB", "Pelvis", (0, 0.18, 0.98), (0, 0.28, 0.56)),
    ]
    arm = create_armature("Demon_Suuiba", bones)
    mb = RiggedMeshBuilder("Demon_Suuiba_Mesh")

    # 1. Hunched Sinewy Muscular Torso + Exposed Ribcage Armor + Dorsal Spine Blades
    torso_cr = catmull_rom([
        (Vector((0.0, 0.10, 1.02)), 0.16),
        (Vector((0.0, 0.02, 1.24)), 0.15),
        (Vector((0.0, -0.10, 1.46)), 0.23),
        (Vector((0.0, -0.22, 1.66)), 0.27),
        (Vector((0.0, -0.32, 1.80)), 0.14),
    ], samples_per_seg=4)
    tw = []
    for i in range(len(torso_cr)):
        u = i / max(1, len(torso_cr) - 1)
        if u < 0.30:
            tw.append({"Pelvis": 1.0 - u * 1.5, "Spine": u * 1.5})
        elif u < 0.65:
            tw.append({"Spine": 0.4, "Chest": 0.6})
        else:
            tw.append({"Chest": 0.85, "Neck": 0.15})

    def suuiba_torso_prof(u, th):
        ca = math.cos(th)
        rib = 0.09 * math.sin(th * 6.0) * (1.0 - abs(u - 0.55))
        lat = 0.20 * abs(ca) * math.exp(-((u - 0.72) / 0.15) ** 2)
        return 1.0 + rib + lat, 0.0, 0.0

    mb.add_sculpted_tube([p for p, _ in torso_cr], [r for _, r in torso_cr], [r * 0.72 for _, r in torso_cr], tw, mats["sinew"], n_seg=26, profile_fn=suuiba_torso_prof)

    for side in (-1.0, 1.0):
        mb.add_smooth_strand([
            (Vector((side * 0.03, -0.26, 1.66)), 0.044),
            (Vector((side * 0.14, -0.28, 1.62)), 0.052),
            (Vector((side * 0.26, -0.20, 1.64)), 0.038),
        ], mats["sinew"], {"Chest": 0.8, f"Shoulder{'L' if side > 0 else 'R'}": 0.2}, segs=12, samples_per_seg=3)
        for ri, rz in enumerate((1.34, 1.44, 1.54, 1.64)):
            bw_r = {"Chest": 0.8, "Spine": 0.2} if ri > 0 else {"Spine": 0.7, "Chest": 0.3}
            mb.add_sharp_blade([
                (Vector((side * 0.05, 0.04 - ri * 0.08, rz + 0.04)), 0.032),
                (Vector((side * 0.25, -0.07 - ri * 0.07, rz - 0.02)), 0.026),
                (Vector((side * 0.12, -0.25 - ri * 0.06, rz - 0.06)), 0.008),
            ], mats["obsidian_bone"], bw_r, thick_ratio=0.45, samples_per_seg=2)

    mb.add_sharp_blade([
        (Vector((0.0, -0.24, 1.60)), 0.075),
        (Vector((0.0, -0.22, 1.46)), 0.055),
        (Vector((0.0, -0.14, 1.28)), 0.014),
    ], mats["obsidian_bone"], {"Chest": 0.6, "Spine": 0.4}, thick_ratio=0.38, samples_per_seg=3)

    for vz, vy, bname, slen in (
        (1.16, 0.18, "Spine", 0.16), (1.28, 0.12, "Spine", 0.20),
        (1.40, 0.05, "Spine", 0.24), (1.52, -0.02, "Chest", 0.28),
        (1.64, -0.10, "Chest", 0.30), (1.76, -0.19, "Chest", 0.24),
    ):
        mb.add_sharp_blade([
            (Vector((0.0, vy, vz)), 0.038),
            (Vector((0.0, vy + slen * 0.75, vz + slen * 0.45)), 0.024),
            (Vector((0.0, vy + slen * 1.25, vz + slen * 0.72)), 0.004),
        ], mats["obsidian_bone"], {bname: 1.0}, thick_ratio=0.35, samples_per_seg=2)

    # 2. Elongated Snarling Fanged Oni-Wolf-Bat Skull (`Head` + `Jaw`)
    skull_d = catmull_rom([
        (Vector((0.0, -0.32, 1.84)), 0.105),
        (Vector((0.0, -0.42, 1.86)), 0.118),
        (Vector((0.0, -0.52, 1.84)), 0.098),
        (Vector((0.0, -0.62, 1.82)), 0.074),
        (Vector((0.0, -0.69, 1.80)), 0.042),
    ], samples_per_seg=3)
    skull_rings = []
    for pos, r in skull_d:
        pts = []
        for s in range(22):
            th = (s / 22) * math.tau
            ca, sa = math.cos(th), math.sin(th)
            sa_m = sa * (0.45 if sa < 0 else (1.0 + 0.18 * (sa ** 2)))
            pts.append(pos + Vector((ca * r, 0.0, sa_m * r * 0.96)))
        skull_rings.append((pts, {"Head": 1.0}))
    mb.add_loft(skull_rings, mats["sinew"], cap_start=True, cap_end=True)

    for s in (-1.0, 1.0):
        mb.add_sharp_blade([
            (Vector((s * 0.03, -0.58, 1.89)), 0.024),
            (Vector((s * 0.09, -0.48, 1.92)), 0.030),
            (Vector((s * 0.14, -0.36, 1.95)), 0.005),
        ], mats["obsidian_bone"], {"Head": 1.0}, thick_ratio=0.4, samples_per_seg=2)
        mb.add_ellipsoid((s * 0.068, -0.52, 1.87), 0.020, 0.028, 0.014, {"Head": 1.0}, mats["eye"], n_seg=12, n_rings=6, rot_euler=(0.0, 0.0, -s * 0.32))
        mb.add_smooth_strand([
            (Vector((s * 0.06, -0.44, 1.94)), 0.046),
            (Vector((s * 0.14, -0.34, 2.08)), 0.036),
            (Vector((s * 0.21, -0.18, 2.24)), 0.024),
            (Vector((s * 0.25,  0.02, 2.38)), 0.012),
            (Vector((s * 0.22,  0.16, 2.50)), 0.003),
        ], mats["obsidian_bone"], {"Head": 1.0}, segs=12, samples_per_seg=3)
        mb.add_smooth_strand([
            (Vector((s * 0.09, -0.40, 1.88)), 0.026),
            (Vector((s * 0.18, -0.28, 1.96)), 0.016),
            (Vector((s * 0.24, -0.14, 2.04)), 0.003),
        ], mats["obsidian_bone"], {"Head": 1.0}, segs=8, samples_per_seg=2)
        mb.add_sharp_blade([
            (Vector((s * 0.09, -0.38, 1.88)), 0.034),
            (Vector((s * 0.20, -0.30, 1.95)), 0.024),
            (Vector((s * 0.30, -0.18, 2.06)), 0.003),
        ], mats["sinew"], {"Head": 1.0}, thick_ratio=0.3, samples_per_seg=2)
        for fy, fl in ((-0.66, 0.056), (-0.61, 0.042), (-0.56, 0.034), (-0.51, 0.028)):
            mb.add_smooth_strand([(Vector((s * 0.048, fy, 1.80)), 0.010), (Vector((s * 0.048, fy - 0.006, 1.80 - fl)), 0.002)], mats["fang"], {"Head": 1.0}, segs=8, samples_per_seg=2)
        for mi in range(5):
            mz = 1.84 + mi * 0.032
            spread = 0.08 + mi * 0.025
            drop = -0.14 + mi * 0.045
            mb.add_sharp_blade([
                (Vector((s * 0.07, -0.34, mz)), 0.028),
                (Vector((s * (0.14 + mi * 0.015), -0.18, mz + drop * 0.4)), 0.018),
                (Vector((s * (0.16 + spread * 0.6), -0.02, mz + drop)), 0.003),
            ], mats["obsidian_bone"], {"Head": 0.75, "Neck": 0.25}, thick_ratio=0.35, samples_per_seg=2)

    jaw_d = catmull_rom([(Vector((0.0, -0.38, 1.78)), 0.085), (Vector((0.0, -0.52, 1.74)), 0.068), (Vector((0.0, -0.65, 1.74)), 0.042)], samples_per_seg=3)
    mb.add_sculpted_tube([p for p, _ in jaw_d], [r for _, r in jaw_d], [r * 0.55 for _, r in jaw_d], [{"Jaw": 1.0}] * len(jaw_d), mats["sinew"], n_seg=16)
    mb.add_ellipsoid((0.0, -0.50, 1.77), 0.045, 0.11, 0.025, {"Jaw": 1.0}, mats["throat"], n_seg=12, n_rings=6)
    for s in (-1.0, 1.0):
        for fy, fl in ((-0.62, 0.048), (-0.56, 0.034), (-0.50, 0.026)):
            mb.add_smooth_strand([(Vector((s * 0.042, fy, 1.76)), 0.009), (Vector((s * 0.042, fy - 0.006, 1.76 + fl)), 0.002)], mats["fang"], {"Jaw": 1.0}, segs=8, samples_per_seg=2)

    # 3. Continuous Sinewy Arms -> Blended Wrist -> Sculpted Clawed Hands + Bone-Ridge Scythes
    for side, sx in (("L", 1.0), ("R", -1.0)):
        _build_suuiba_continuous_arm_and_hand(mb, mats, side, sx)

    # 4. Digitigrade Predatory Legs (Z = 0.00) with Angular Horned Knee-Armor
    for side, sx in (("L", 1.0), ("R", -1.0)):
        hip, knee, hock, foot = Vector((sx * 0.16, 0.08, 1.02)), Vector((sx * 0.24, -0.14, 0.62)), Vector((sx * 0.24, 0.14, 0.28)), Vector((sx * 0.25, -0.06, 0.05))
        th_d = catmull_rom([(hip, 0.118), (hip.lerp(knee, 0.5), 0.112), (knee, 0.076)], samples_per_seg=3)
        mb.add_sculpted_tube([p for p, _ in th_d], [r for _, r in th_d], [r * 1.06 for _, r in th_d], [{f"Thigh{side}": 0.8, "Pelvis": 0.2} for _ in th_d], mats["sinew"], n_seg=18)
        mb.add_curved_armor_shell(knee + Vector((0, -0.03, 0.02)), (0.2, 0, 0), 0.065, 0.065, 0.052, 0.052, 0.15, -145.0, -35.0, 0.022, mats["obsidian_bone"], {f"Thigh{side}": 0.5, f"Shin{side}": 0.5}, n_u=6, n_v=3, lamellar_ribs=2, rib_depth=0.005)
        mb.add_sharp_blade([(knee + Vector((0, -0.07, 0.06)), 0.026), (knee + Vector((sx * 0.04, -0.10, 0.22)), 0.003)], mats["obsidian_bone"], {f"Thigh{side}": 0.5, f"Shin{side}": 0.5}, thick_ratio=0.4, samples_per_seg=2)
        sh_d = catmull_rom([(knee, 0.074), (knee.lerp(hock, 0.5), 0.068), (hock, 0.048)], samples_per_seg=3)
        mb.add_sculpted_tube([p for p, _ in sh_d], [r for _, r in sh_d], [r * 1.06 for _, r in sh_d], [{f"Shin{side}": 1.0} for _ in sh_d], mats["sinew"], n_seg=18)
        mb.add_sculpted_tube([hock, hock.lerp(foot, 0.5), foot], [0.046, 0.050, 0.052], [0.050, 0.046, 0.042], [{f"Foot{side}": 0.7, f"Shin{side}": 0.3}, {f"Foot{side}": 1.0}, {f"Foot{side}": 1.0}], mats["sinew"], n_seg=14)
        for ti, tx in enumerate((-0.042, 0.0, 0.042)):
            t0 = foot + Vector((tx, -0.04, -0.01))
            t1 = t0 + Vector((tx * 0.2, -0.13, -0.038))
            mb.add_smooth_strand([(t0, 0.018), (t0.lerp(t1, 0.55) + Vector((0, 0, 0.015)), 0.012), (t1, 0.002)], mats["obsidian_bone"], {f"Foot{side}": 1.0}, segs=8, samples_per_seg=2)

    # 5. Tattered War-Cloth Loincloth + Spiked Bone Belt + Skull Trophy
    sash_pts = [Vector((math.cos(th) * 0.19, math.sin(th) * 0.14 + 0.08, 1.04)) for th in [(s / 28) * math.tau for s in range(28)]]
    mb.add_sculpted_tube(sash_pts, [0.048] * 28, [0.058] * 28, [{"Pelvis": 1.0}] * 28, mats["warcloth"], n_seg=14, closed_loop=True)
    mb.add_ellipsoid((0.23, -0.04, 0.98), 0.058, 0.064, 0.068, {"Pelvis": 1.0}, mats["fang"], n_seg=12, n_rings=8)
    mb.add_ellipsoid((0.25, -0.095, 0.985), 0.014, 0.010, 0.014, {"Pelvis": 1.0}, mats["obsidian_bone"], n_seg=8, n_rings=4)
    mb.add_ellipsoid((0.20, -0.098, 0.985), 0.014, 0.010, 0.014, {"Pelvis": 1.0}, mats["obsidian_bone"], n_seg=8, n_rings=4)
    for rx, ry, rz_b in ((0.14, -0.14, 0.42), (-0.14, -0.14, 0.42), (0.22, -0.08, 0.62), (-0.22, -0.08, 0.62)):
        mb.add_smooth_strand([(Vector((rx, ry, 1.02)), 0.014), (Vector((rx * 1.08, ry - 0.02, (1.02 + rz_b) * 0.5)), 0.012), (Vector((rx * 1.12, ry - 0.01, rz_b)), 0.004)], mats["warcloth"], {"Pelvis": 0.5, "LoinclothF": 0.5}, segs=8, samples_per_seg=2)

    for bname, yb, yt, zb in (("LoinclothF", -0.08, -0.16, 0.46), ("LoinclothB", 0.22, 0.30, 0.48)):
        grid_p, grid_w = [], []
        for iv in range(7):
            tv = iv / 6.0
            hw = 0.12 + 0.04 * math.sin(tv * math.pi * 0.8)
            z = 1.02 - tv * (1.02 - zb)
            y = yb + (yt - yb) * tv
            w = {"Pelvis": 1.0 - tv * 0.8, bname: tv * 0.8}
            row_p, row_w = [], []
            for iu in range(7):
                tu = (iu / 6.0) * 2.0 - 1.0
                jag = -0.09 * abs(math.sin(tu * math.pi * 2.5)) if iv == 6 else 0.0
                row_p.append(Vector((tu * hw, y + math.cos(tu * math.pi) * 0.02, z + jag)))
                row_w.append(w)
            grid_p.append(row_p)
            grid_w.append(row_w)
        mb.add_solid_membrane_panel(grid_p, grid_w, 0.014, mats["warcloth"])

    mesh_obj = mb.build_object(arm)

    # 6. Exact Animation Clips (Idle, Walk, Run, Leap, Attack, Death)
    def s_idle(pb, t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        set_world_loc(pb["Pelvis"], 0, 0, -0.06 + 0.03 * s)
        set_world_rot(pb["Spine"], 10 + 4 * s, 0, 4 * c)
        set_world_rot(pb["Chest"], 8 + 4 * s, 0, -4 * c)
        set_world_rot(pb["Head"], -12 - 3 * s, 5 * c, 8 * s)
        set_world_rot(pb["Jaw"], 12 + 8 * (0.5 + 0.5 * s), 0, 0)
        set_world_rot(pb["UpperArmL"], -16 + 5 * s, 18, 12)
        set_world_rot(pb["ForearmL"], -54 - 6 * c, 0, -10)
        set_world_rot(pb["UpperArmR"], -16 + 5 * s, -18, -12)
        set_world_rot(pb["ForearmR"], -54 - 6 * c, 0, 10)

    def s_walk(pb, t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        set_world_loc(pb["Pelvis"], 0, 0, -0.06 + 0.04 * abs(s))
        set_world_rot(pb["Spine"], 14, 0, -8 * c)
        set_world_rot(pb["Head"], -16, 0, 4 * s)
        set_world_rot(pb["ThighL"], -30 * s - 10, 4, 0)
        set_world_rot(pb["ShinL"], 24 + 18 * max(0.0, -c), 0, 0)
        set_world_rot(pb["ThighR"], 30 * s - 10, -4, 0)
        set_world_rot(pb["ShinR"], 24 + 18 * max(0.0, c), 0, 0)
        set_world_rot(pb["UpperArmL"], 24 * s + 8, 12, 0)
        set_world_rot(pb["UpperArmR"], -24 * s + 8, -12, 0)

    def s_run(pb, t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        set_world_loc(pb["Pelvis"], 0, -0.06, -0.10 + 0.08 * abs(s))
        set_world_rot(pb["Pelvis"], 18, 4 * s, 8 * c)
        set_world_rot(pb["Spine"], 22, 0, -10 * c)
        set_world_rot(pb["Head"], -32, 0, 0)
        set_world_rot(pb["Jaw"], 22, 0, 0)
        set_world_rot(pb["ThighL"], -48 * s - 14, 4, 0)
        set_world_rot(pb["ShinL"], 28 + 34 * max(0.0, -c), 0, 0)
        set_world_rot(pb["ThighR"], 48 * s - 14, -4, 0)
        set_world_rot(pb["ShinR"], 28 + 34 * max(0.0, c), 0, 0)
        set_world_rot(pb["UpperArmL"], -38 + 28 * s, 20, 12)
        set_world_rot(pb["ForearmL"], -36, 0, 0)
        set_world_rot(pb["UpperArmR"], -38 - 28 * s, -20, -12)
        set_world_rot(pb["ForearmR"], -36, 0, 0)

    def s_leap(pb, t):
        if t < 0.28:
            k = smootherstep(t / 0.28)
            set_world_loc(pb["Pelvis"], 0, 0.12 * k, -0.32 * k)
            set_world_rot(pb["Spine"], 26 * k, 0, 0)
            set_world_rot(pb["ThighL"], -54 * k, 0, 0)
            set_world_rot(pb["ShinL"], 78 * k, 0, 0)
            set_world_rot(pb["ThighR"], -54 * k, 0, 0)
            set_world_rot(pb["ShinR"], 78 * k, 0, 0)
            set_world_rot(pb["UpperArmL"], -46 * k, 24 * k, 0)
            set_world_rot(pb["UpperArmR"], -46 * k, -24 * k, 0)
        elif t < 0.72:
            k = (t - 0.28) / 0.44
            arc = math.sin(k * math.pi)
            set_world_loc(pb["Pelvis"], 0, 0.12 - 0.44 * k, -0.32 * (1 - k) + 0.66 * arc)
            set_world_rot(pb["Jaw"], 34 * arc, 0, 0)
            set_world_rot(pb["UpperArmL"], -46 + 125 * k, 28, -18 * k)
            set_world_rot(pb["ForearmL"], -55 * k, 0, 0)
            set_world_rot(pb["UpperArmR"], -46 + 125 * k, -28, 18 * k)
            set_world_rot(pb["ForearmR"], -55 * k, 0, 0)
        else:
            inv = 1.0 - smootherstep((t - 0.72) / 0.28)
            set_world_loc(pb["Pelvis"], 0, -0.32 * inv, 0)
            set_world_rot(pb["UpperArmL"], 79 * inv, 28 * inv, -18 * inv)
            set_world_rot(pb["UpperArmR"], 79 * inv, -28 * inv, 18 * inv)

    def s_attack(pb, t):
        if t < 0.28:
            k = smootherstep(t / 0.28)
            set_world_loc(pb["Pelvis"], 0, 0.08 * k, -0.10 * k)
            set_world_rot(pb["Spine"], -14 * k, 0, 0)
            set_world_rot(pb["Jaw"], 28 * k, 0, 0)
            set_world_rot(pb["UpperArmL"], 42 * k, 62 * k, -20 * k)
            set_world_rot(pb["UpperArmR"], 42 * k, -62 * k, 20 * k)
        elif t < 0.62:
            k = smootherstep((t - 0.28) / 0.34)
            set_world_loc(pb["Pelvis"], 0, 0.08 - 0.28 * k, -0.10 + 0.06 * k)
            set_world_rot(pb["Spine"], -14 + 38 * k, 0, 0)
            set_world_rot(pb["Jaw"], 34, 0, 0)
            set_world_rot(pb["UpperArmL"], 42 + 48 * k, 62 - 92 * k, -20 + 62 * k)
            set_world_rot(pb["ForearmL"], -30 - 25 * k, 0, 0)
            set_world_rot(pb["UpperArmR"], 42 + 48 * k, -62 + 92 * k, 20 - 62 * k)
            set_world_rot(pb["ForearmR"], -30 - 25 * k, 0, 0)
        else:
            inv = 1.0 - smootherstep((t - 0.62) / 0.38)
            set_world_loc(pb["Pelvis"], 0, -0.20 * inv, -0.04 * inv)
            set_world_rot(pb["Spine"], 24 * inv, 0, 0)
            set_world_rot(pb["UpperArmL"], 90 * inv, -30 * inv, 42 * inv)
            set_world_rot(pb["UpperArmR"], 90 * inv, 30 * inv, -42 * inv)

    def s_death(pb, t):
        e = smootherstep(min(1.0, t / 0.85))
        set_world_loc(pb["Pelvis"], 0, 0.22 * e, -0.92 * e)
        set_world_rot(pb["Pelvis"], 78 * e, 16 * e, 0)
        set_world_rot(pb["Spine"], 24 * e, 0, 0)
        set_world_rot(pb["Jaw"], 30 * e, 0, 0)
        set_world_rot(pb["UpperArmL"], 60 * e, 30 * e, 0)
        set_world_rot(pb["UpperArmR"], 60 * e, -30 * e, 0)

    for cname, nfr, fn, lp in (
        ("Idle", 56, s_idle, True), ("Walk", 32, s_walk, True),
        ("Run", 20, s_run, True), ("Leap", 26, s_leap, False),
        ("Attack", 24, s_attack, True), ("Death", 34, s_death, False),
    ):
        bake_action_to_nla(arm, cname, nfr, fn, loop=lp)

    export_rigged_glb(OUT_SUUIBA, arm, [mesh_obj])
    verify_glb(OUT_SUUIBA, ["Demon_Suuiba"], ["Idle", "Walk", "Run", "Leap", "Attack", "Death"], (8000, 28000))


# ==============================================================================
# 5. POLISHED DEMON ONDEKO — WILD MANE + CLEAN HAKAMA + CARVED HANNYA MASK
# ==============================================================================

def _make_ondeko_materials():
    u, v = build_uv_grid(TEX_SIZE)
    rn = fbm2d(u, v, octaves=4, freq=10.0, seed=51.1)
    skin_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    skin_rgb[..., 0] = 0.14 + 0.08 * rn
    skin_rgb[..., 1] = 0.11 + 0.06 * rn
    skin_rgb[..., 2] = 0.13 + 0.07 * rn

    # Cursed crimson & obsidian Hannya lacquer mask with subtle carved grain
    mn = fbm2d(u, v, octaves=4, freq=12.0, seed=52.3)
    grain = np.sin(v * 90.0 + mn * 3.0) * 0.5 + 0.5
    mask_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    mask_rgb[..., 0] = 0.54 + 0.22 * mn + 0.05 * grain
    mask_rgb[..., 1] = 0.035 + 0.025 * mn
    mask_rgb[..., 2] = 0.045 + 0.03 * mn

    # Tattered Charcoal-Crimson Samurai Robes / Hakama
    wv = (np.sin(u * 220.0) * np.cos(v * 220.0)) * 0.5 + 0.5
    robe_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    robe_rgb[..., 0] = 0.18 + 0.14 * rn + 0.04 * wv
    robe_rgb[..., 1] = 0.03 + 0.02 * rn + 0.01 * wv
    robe_rgb[..., 2] = 0.04 + 0.03 * rn + 0.02 * wv

    # Fibrous White-Silver Kabuki Demon Mane
    hf = np.sin(u * 260.0 + rn * 6.0) * 0.5 + 0.5
    mane_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    mane_rgb[..., 0] = 0.80 + 0.14 * hf + 0.04 * rn
    mane_rgb[..., 1] = 0.80 + 0.14 * hf + 0.04 * rn
    mane_rgb[..., 2] = 0.85 + 0.12 * hf + 0.03 * rn
    mane_rgh = np.clip(0.38 + 0.18 * (1.0 - hf), 0.28, 0.62)

    # Mitsudomoe Glowing Crimson-Gold Drumhead
    cx, cy = u - 0.5, v - 0.5
    rad = np.sqrt(cx * cx + cy * cy)
    ang = np.arctan2(cy, cx)
    ring = np.exp(-((rad - 0.38) ** 2) / 0.002)
    swirl = np.clip(np.sin(ang * 3.0 + rad * 14.0), 0.0, 1.0) * np.exp(-((rad - 0.18) ** 2) / 0.014)
    em_pat = np.clip(ring + swirl, 0.0, 1.0)
    drum_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    drum_rgb[..., 0] = 0.16 + 0.72 * em_pat
    drum_rgb[..., 1] = 0.12 + 0.42 * em_pat
    drum_rgb[..., 2] = 0.08 + 0.06 * em_pat
    drum_em = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    drum_em[..., 0] = 0.95 * em_pat
    drum_em[..., 1] = 0.35 * em_pat
    drum_em[..., 2] = 0.06 * em_pat

    return {
        "skin": make_pbr_tex_mat("Ondeko_Skin", skin_rgb, rn * 0.3, 0.48 + 0.14 * rn, normal_strength=1.0),
        "mask": make_pbr_tex_mat("Ondeko_HannyaMask", mask_rgb, mn * 0.35 + grain * 0.15, 0.24 + 0.12 * mn, metallic=0.16, normal_strength=1.15, coat=0.45),
        "robe": make_pbr_tex_mat("Ondeko_Robe", robe_rgb, wv * 0.3 + rn * 0.3, 0.65 + 0.15 * rn, normal_strength=1.1),
        "drumhead": make_pbr_tex_mat("Ondeko_Drumhead", drum_rgb, rn * 0.2, 0.38, emission_rgb=drum_em, emission_strength=2.2),
        "mane": make_pbr_tex_mat("Ondeko_WhiteMane", mane_rgb, hf * 0.55 + rn * 0.25, mane_rgh, normal_strength=0.95),
        "iron": make_solid_mat("Ondeko_Iron", (0.08, 0.08, 0.10, 1.0), rough=0.30, metal=0.82),
        "cavity": make_solid_mat("Ondeko_MaskCavity", (0.03, 0.015, 0.02, 1.0), rough=0.72, metal=0.05),
        "horn": make_solid_mat("Ondeko_Horn", (0.04, 0.035, 0.045, 1.0), rough=0.22, metal=0.25, coat=0.3),
        "gold": make_solid_mat("Ondeko_Gold", (0.92, 0.68, 0.16, 1.0), rough=0.22, metal=0.88),
        "rope": make_solid_mat("Ondeko_Shimenawa", (0.52, 0.42, 0.26, 1.0), rough=0.78),
        "eye": make_solid_mat("Ondeko_Eye", (1.0, 0.68, 0.08, 1.0), rough=0.06, emissive=(1.0, 0.58, 0.06), em_str=5.0),
        "fang": make_solid_mat("Ondeko_Fang", (0.90, 0.86, 0.74, 1.0), rough=0.24),
        "wood": make_solid_mat("Ondeko_Wood", (0.12, 0.05, 0.04, 1.0), rough=0.32),
    }


def _build_ondeko_hannya_mask(mb: RiggedMeshBuilder, mats: dict):
    """
    Build an angular, sunken-cheek, carved Japanese Hannya demon mask with:
      - Sharp protruding cheekbones & deeply sunken gaunt cheek hollows
      - Deeply furrowed angry brow ridges + central glabella crease
      - Recessed dark eye sockets with fierce slanted golden slit eyes
      - Sculpted sharp hooked nose bridge & flared nostrils
      - Angular snarling carved jaw with grimace creases & curved ivory fangs
    """
    # Dark demon skull/neck core behind the faceplate so mask sits solidly on Head
    mb.add_ellipsoid((0.0, -0.05, 2.00), 0.125, 0.115, 0.145, {"Head": 1.0}, mats["skin"], n_seg=14, n_rings=8)

    # Sculpted Angular Hannya Faceplate Shell (vertical loft from chin/upper-lip up to crown)
    # Using vertical rings along Z with explicit angular carved cross-sections in front (-Y)!
    n_seg = 28
    # (z, rx, ry_back, y_front_base, brow_bulge, cheek_flare, hollow_depth, nose_jut, chin_pinch)
    face_levels = [
        (1.885, 0.112, 0.065, -0.252, 0.000, 0.012, 0.008, 0.000, 0.12),  # Upper gum / grimace lip edge
        (1.915, 0.128, 0.078, -0.258, 0.000, 0.020, 0.055, 0.012, 0.06),  # Deeply sunken gaunt mid-cheeks
        (1.945, 0.146, 0.088, -0.260, 0.000, 0.042, 0.052, 0.036, 0.00),  # Sharp protruding cheekbones + nostril flare
        (1.975, 0.156, 0.098, -0.264, 0.000, 0.048, 0.025, 0.050, 0.00),  # High angular zygomatic ridge
        (2.005, 0.146, 0.105, -0.256, 0.005, 0.020, 0.018, 0.046, 0.00),  # Recessed eye socket plane + nose bridge
        (2.038, 0.142, 0.112, -0.278, 0.048, 0.010, 0.000, 0.034, 0.00),  # Heavy jutting furrowed brow ridge
        (2.075, 0.132, 0.115, -0.265, 0.026, 0.000, 0.000, 0.012, 0.00),  # Angular forehead brow-plates
        (2.125, 0.118, 0.110, -0.228, 0.008, 0.000, 0.000, 0.000, 0.00),  # Tapered carved temple crown
        (2.165, 0.085, 0.095, -0.178, 0.000, 0.000, 0.000, 0.000, 0.00),  # Upper mask crest
    ]

    mask_center_y = -0.125
    rings = []
    for z, rx, ry_back, y_front, brow_b, cheek_f, hollow_d, nose_j, pinch in face_levels:
        pts = []
        front_depth = abs(y_front - mask_center_y)
        for s in range(n_seg):
            th = (s / n_seg) * math.tau
            ca, sa = math.cos(th), math.sin(th)
            # sa < 0 is front (-Y), sa > 0 is back (+Y)
            if sa < 0:
                f_amt = -sa  # 1 at dead center front, 0 at temples
                # Sharp angular flattening across front face planes (not round!)
                lx = math.copysign(abs(ca) ** 0.82, ca) * (rx * (1.0 - pinch * (1.0 - f_amt)))
                # Protruding sharp cheekbone peaks around |ca| in [0.55..0.88]
                cheek_pk = math.exp(-((abs(ca) - 0.72) / 0.18) ** 2) * cheek_f
                # Deep sunken cheek hollows around |ca| in [0.34..0.60]
                cheek_hol = math.exp(-((abs(ca) - 0.48) / 0.14) ** 2) * hollow_d
                # Recessed eye socket pits around |ca| in [0.28..0.52] on eye level
                eye_sock = math.exp(-((abs(ca) - 0.39) / 0.12) ** 2) * (0.044 if 1.99 <= z <= 2.025 else 0.0)
                # Aggressive V-shaped furrowed brow ridge sloping down toward nose
                brow_ridge = (0.35 + 0.65 * math.exp(-((abs(ca) - 0.36) / 0.24) ** 2)) * brow_b
                # Central angry glabella furrow crease right between the brows
                glab_crease = math.exp(-(ca / 0.08) ** 2) * brow_b * 0.55
                # Crisp narrow sculpted nose bridge right at ca ~ 0
                nose_bridge = math.exp(-(ca / 0.11) ** 2) * nose_j
                # Deep nasolabial snarling fold lines framing the mouth
                snarl_fold = math.exp(-((abs(ca) - 0.24) / 0.07) ** 2) * (0.018 if z <= 1.96 else 0.0)

                ly = mask_center_y - (
                    front_depth * (f_amt ** 0.78)
                    + brow_ridge
                    - glab_crease
                    + nose_bridge
                    + cheek_pk * 0.45
                    - cheek_hol
                    - eye_sock
                    - snarl_fold
                )
                lx += math.copysign(cheek_pk * 0.65, ca)
                # Slight upward V-tilt on outer brow temples
                z_mod = z + (0.018 * abs(ca) if z >= 2.02 else 0.0)
                pts.append(Vector((lx, ly, z_mod)))
            else:
                # Tapered back edge wrapping neatly behind temple into demon head/mane
                lx = ca * rx * 0.92
                ly = mask_center_y + sa * ry_back * 0.65
                pts.append(Vector((lx, ly, z)))
        rings.append((pts, {"Head": 1.0}))

    mb.add_loft(rings, mats["mask"], cap_start=True, cap_end=True, uv_u_scale=1.5, uv_v_scale=1.5, smooth=True)

    # Crisp Carved Nose Ridge Blade + Sculpted Cheekbone Crests + Angry Brow Plates
    mb.add_sharp_blade([
        (Vector((0.0, -0.305, 2.045)), 0.016),
        (Vector((0.0, -0.326, 1.985)), 0.022),
        (Vector((0.0, -0.320, 1.940)), 0.024),
        (Vector((0.0, -0.280, 1.922)), 0.012),
    ], mats["mask"], {"Head": 1.0}, thick_ratio=0.55, samples_per_seg=2)

    # Dark recessed eye-socket cavities + grimacing mouth interior
    mb.add_ellipsoid((0.0, -0.235, 1.880), 0.095, 0.062, 0.045, {"Head": 1.0}, mats["cavity"], n_seg=14, n_rings=6)
    mb.add_ellipsoid((0.0, -0.215, 1.845), 0.090, 0.055, 0.032, {"Jaw": 1.0}, mats["cavity"], n_seg=12, n_rings=6)

    for s in (-1.0, 1.0):
        # Dark recessed eye socket pocket
        mb.add_ellipsoid((s * 0.056, -0.258, 2.008), 0.034, 0.022, 0.018, {"Head": 1.0}, mats["cavity"], n_seg=10, n_rings=5, rot_euler=(0, s * -0.25, s * 0.30))
        # Fierce slanted glowing molten-amber slit eye inside socket
        mb.add_ellipsoid((s * 0.056, -0.278, 2.008), 0.028, 0.013, 0.0085, {"Head": 1.0}, mats["eye"], n_seg=12, n_rings=6, rot_euler=(0, s * -0.28, s * 0.32))
        # Sharp furrowed gold-trimmed brow ridge + angular brow horn-crest
        mb.add_sharp_blade([
            (Vector((s * 0.012, -0.312, 2.032)), 0.020),
            (Vector((s * 0.072, -0.306, 2.055)), 0.024),
            (Vector((s * 0.132, -0.260, 2.082)), 0.005),
        ], mats["gold"], {"Head": 1.0}, thick_ratio=0.42, samples_per_seg=2)
        # Sharp carved protruding cheekbone ridge
        mb.add_sharp_blade([
            (Vector((s * 0.065, -0.288, 1.968)), 0.016),
            (Vector((s * 0.135, -0.268, 1.976)), 0.022),
            (Vector((s * 0.165, -0.205, 1.995)), 0.008),
        ], mats["mask"], {"Head": 1.0}, thick_ratio=0.50, samples_per_seg=2)
        # Sculpted upper grimace lip-fold curling up into fangs
        mb.add_smooth_strand([
            (Vector((0.0, -0.285, 1.908)), 0.013),
            (Vector((s * 0.065, -0.280, 1.902)), 0.014),
            (Vector((s * 0.118, -0.238, 1.926)), 0.009),
        ], mats["mask"], {"Head": 1.0}, segs=8, samples_per_seg=2)

        # Massive Twisted Curved Obsidian Horns with Gold Ritual Bands
        mb.add_smooth_strand([
            (Vector((s * 0.072, -0.21, 2.11)), 0.056),
            (Vector((s * 0.20, -0.18, 2.26)), 0.044),
            (Vector((s * 0.27, -0.10, 2.42)), 0.032),
            (Vector((s * 0.22, -0.02, 2.58)), 0.016),
            (Vector((s * 0.13,  0.02, 2.70)), 0.004),
        ], mats["horn"], {"Head": 1.0}, segs=12, samples_per_seg=3)
        mb.add_ellipsoid((s * 0.20, -0.18, 2.26), 0.050, 0.050, 0.018, {"Head": 1.0}, mats["gold"], n_seg=14, n_rings=6, rot_euler=(0.3, -s * 0.4, 0))

    # Angular Sculpted Snarling Lower Jaw (`Jaw: 1.0`) — U-shaped carved mandible, NOT a round sphere!
    jaw_rings = []
    jaw_levels = [
        # (z, rx, y_front, y_back, chin_jut)
        (1.785, 0.074, -0.268, -0.115, 0.022),  # Sharp angular jutting chin tip
        (1.812, 0.098, -0.275, -0.105, 0.016),  # Carved lower jaw ridge
        (1.842, 0.115, -0.272, -0.095, 0.005),  # Lower gumline / wide snarling mandible
        (1.868, 0.120, -0.245, -0.088, 0.000),  # Jaw hinge corners
    ]
    for z, rx, yf, yb, cjut in jaw_levels:
        pts = []
        ym = (yf + yb) * 0.5
        ryf = abs(yf - ym)
        ryb = abs(yb - ym)
        for s in range(20):
            th = (s / 20) * math.tau
            ca, sa = math.cos(th), math.sin(th)
            if sa < 0:
                lx = math.copysign(abs(ca) ** 0.78, ca) * rx
                chin = math.exp(-(ca / 0.35) ** 2) * cjut
                ly = ym - ryf * ((-sa) ** 0.72) - chin
            else:
                lx = ca * rx * 0.90
                ly = ym + ryb * sa
            pts.append(Vector((lx, ly, z)))
        jaw_rings.append((pts, {"Jaw": 1.0}))
    mb.add_loft(jaw_rings, mats["mask"], cap_start=True, cap_end=True, smooth=True)

    # Menacing Upper & Lower Ivory Fangs (prominent outer Hannya canines + sharp inner incisors)
    for s in (-1.0, 1.0):
        for ti, (tx_base, ty_off, fh, thick) in enumerate((
            (0.018, -0.278, 0.022, 0.008),
            (0.044, -0.274, 0.024, 0.0085),
            (0.072, -0.262, 0.052, 0.0115),  # Long curved Hannya canine!
            (0.095, -0.244, 0.026, 0.008),
        )):
            tx = s * tx_base
            mb.add_sharp_blade([
                (Vector((tx, ty_off, 1.902)), thick),
                (Vector((tx * 1.02, ty_off - 0.012, 1.902 - fh)), 0.002),
            ], mats["fang"], {"Head": 1.0}, thick_ratio=0.6, samples_per_seg=2)
            mb.add_sharp_blade([
                (Vector((tx * 0.96, ty_off + 0.006, 1.836)), thick),
                (Vector((tx * 0.98, ty_off - 0.008, 1.836 + fh * 0.92)), 0.002),
            ], mats["fang"], {"Jaw": 1.0}, thick_ratio=0.6, samples_per_seg=2)


def _build_ondeko_wild_mane(mb: RiggedMeshBuilder, mats: dict):
    """
    Build wild, organic, varied-angle tapered white-silver jagged kabuki
    demon mane locks sweeping dramatically backward and outward around his
    shoulders & neck (NO parallel accordion tubes!).
    """
    # Layered organic crown & nape base tufts (behind horns and mask rim)
    mb.add_ellipsoid((0.0, 0.01, 2.09), 0.165, 0.145, 0.105, {"Head": 1.0}, mats["mane"], n_seg=14, n_rings=7)
    for sgn in (-1.0, 1.0):
        mb.add_ellipsoid((sgn * 0.12, 0.03, 2.04), 0.105, 0.125, 0.110, {"Head": 0.85, f"Hair{'L' if sgn > 0 else 'R'}": 0.15}, mats["mane"], n_seg=12, n_rings=6, rot_euler=(0.2, sgn * 0.35, -sgn * 0.3))

    # 8 Distinct Non-Parallel Wild Side-Sweeping Kabuki Locks per side (16 total)
    # Sweeping dramatically backward & outward around shoulders & neck without poking straight up
    side_lock_recipes = [
        # Upper temple wild wind-flared locks sweeping outward & sweeping back
        ((0.12, -0.05, 2.09), (0.29, 0.05, 2.13), (0.46, 0.18, 2.02), (0.58, 0.32, 1.84), 0.048, 0.040, 0.022, 0.003, 0.58),
        ((0.13, -0.04, 2.05), (0.31, 0.06, 2.06), (0.49, 0.20, 1.90), (0.58, 0.36, 1.68), 0.050, 0.042, 0.024, 0.004, 0.64),
        # Mid-cheek roaring mane locks flaring wide past shoulders
        ((0.14, -0.06, 1.99), (0.30, 0.01, 1.96), (0.46, 0.12, 1.78), (0.52, 0.28, 1.54), 0.046, 0.038, 0.022, 0.004, 0.55),
        ((0.12, -0.02, 2.02), (0.26, 0.12, 1.95), (0.38, 0.25, 1.72), (0.44, 0.35, 1.44), 0.050, 0.042, 0.026, 0.004, 0.72),
        # Lower jaw-framing wild curled locks sweeping over front/outer shoulder sode
        ((0.12, -0.09, 1.92), (0.25, -0.06, 1.84), (0.37, 0.02, 1.66), (0.42, 0.14, 1.48), 0.040, 0.032, 0.018, 0.003, 0.60),
        ((0.11,  0.02, 1.95), (0.24, 0.15, 1.85), (0.32, 0.29, 1.64), (0.30, 0.40, 1.40), 0.044, 0.036, 0.020, 0.003, 0.70),
        # Layered mid-rear sweeping crown locks framing the silhouette smoothly behind horns
        ((0.09, -0.02, 2.13), (0.22, 0.12, 2.15), (0.36, 0.26, 2.04), (0.45, 0.38, 1.86), 0.042, 0.034, 0.018, 0.003, 0.56),
        ((0.13,  0.03, 2.07), (0.26, 0.18, 2.06), (0.38, 0.34, 1.88), (0.40, 0.44, 1.64), 0.044, 0.036, 0.020, 0.003, 0.62),
    ]

    for side, sgn in (("L", 1.0), ("R", -1.0)):
        bh = f"Hair{side}"
        asym = 0.025 if sgn > 0 else -0.018
        for idx, (p0, p1, p2, p3, r0, r1, r2, r3, sq) in enumerate(side_lock_recipes):
            dz_j = ((idx % 3) - 1) * 0.020 * sgn
            ctrl = [
                (Vector((sgn * p0[0], p0[1], p0[2])), r0),
                (Vector((sgn * p1[0] + asym * 0.4, p1[1], p1[2] + dz_j)), r1),
                (Vector((sgn * p2[0] + asym, p2[1] + 0.02 * sgn, p2[2] - dz_j)), r2),
                (Vector((sgn * p3[0] + asym * 1.2, p3[1] - 0.02 * sgn, p3[2] + dz_j * 1.3)), r3),
            ]
            mb.add_smooth_strand(
                ctrl,
                mats["mane"],
                lambda u, b=bh: [("Head", max(0.15, 0.85 - 0.70 * u)), (b, min(0.85, 0.15 + 0.70 * u))],
                segs=7, samples_per_seg=2, squash_z=sq,
            )

    # 9 Varied-Angle Wild Back-Sweeping Kabuki Locks across neck & upper back (`HairBack`)
    back_lock_recipes = [
        (( 0.00, 0.06, 2.11), ( 0.02, 0.24, 2.06), (-0.03, 0.40, 1.86), ( 0.02, 0.46, 1.58), 0.052, 0.042, 0.026, 0.004, 0.60),
        ((-0.07, 0.06, 2.09), (-0.13, 0.24, 2.02), (-0.20, 0.36, 1.78), (-0.26, 0.42, 1.48), 0.048, 0.038, 0.022, 0.004, 0.66),
        (( 0.07, 0.06, 2.08), ( 0.14, 0.23, 2.00), ( 0.22, 0.36, 1.74), ( 0.28, 0.40, 1.46), 0.048, 0.038, 0.022, 0.004, 0.66),
        ((-0.11, 0.05, 2.03), (-0.19, 0.20, 1.92), (-0.26, 0.32, 1.66), (-0.22, 0.40, 1.36), 0.046, 0.036, 0.020, 0.003, 0.62),
        (( 0.11, 0.05, 2.03), ( 0.20, 0.21, 1.90), ( 0.28, 0.32, 1.62), ( 0.24, 0.40, 1.34), 0.046, 0.036, 0.020, 0.003, 0.62),
        ((-0.04, 0.07, 1.96), (-0.08, 0.24, 1.82), (-0.12, 0.34, 1.54), (-0.09, 0.38, 1.30), 0.050, 0.038, 0.022, 0.004, 0.72),
        (( 0.05, 0.07, 1.95), ( 0.09, 0.24, 1.80), ( 0.14, 0.33, 1.52), ( 0.11, 0.37, 1.28), 0.050, 0.038, 0.022, 0.004, 0.72),
        ((-0.03, 0.05, 2.13), (-0.08, 0.22, 2.12), (-0.15, 0.36, 1.98), (-0.19, 0.44, 1.76), 0.042, 0.032, 0.018, 0.003, 0.56),
        (( 0.04, 0.05, 2.13), ( 0.10, 0.22, 2.10), ( 0.17, 0.36, 1.94), ( 0.22, 0.44, 1.72), 0.042, 0.032, 0.018, 0.003, 0.56),
    ]
    for p0, p1, p2, p3, r0, r1, r2, r3, sq in back_lock_recipes:
        mb.add_smooth_strand(
            [(Vector(p0), r0), (Vector(p1), r1), (Vector(p2), r2), (Vector(p3), r3)],
            mats["mane"],
            lambda u: [("Head", max(0.15, 0.75 - 0.60 * u)), ("HairBack", min(0.85, 0.25 + 0.60 * u))],
            segs=7, samples_per_seg=2, squash_z=sq,
        )


def _build_ondeko_hakama_and_legs(mb: RiggedMeshBuilder, mats: dict):
    """
    Build clean cylindrical flared pleated samurai hakama with smooth cosine
    pleats, zero dark inverted creases, and smooth side-separated hip/thigh
    weight gradients so ZERO thigh pinch occurs in any pose.
    """
    # Smooth cosine pleats (no sharp abs() V-cusps -> zero dark inverted normal creases!)
    def hak_prof(u, th):
        pleat = 0.055 * math.cos(th * 7.0) * (0.35 + 0.65 * math.sin(u * math.pi * 0.85))
        return 1.0 + pleat, 0.0, 0.0

    # Upper hakama waist/hip wrap (z=0.98 down to z=0.78) with side-aware smooth hip weights
    # Never blends ThighL onto right-side vertices or ThighR onto left-side vertices!
    def waist_vert_weight(u_frac: float, wp: Vector):
        leg_blend = 0.26 * (u_frac ** 1.3)
        if wp.x > 0.03:
            side_t = clamp01((wp.x - 0.03) / 0.14)
            w_leg = leg_blend * side_t
            return {"Pelvis": 1.0 - w_leg, "ThighL": w_leg}
        if wp.x < -0.03:
            side_t = clamp01((-wp.x - 0.03) / 0.14)
            w_leg = leg_blend * side_t
            return {"Pelvis": 1.0 - w_leg, "ThighR": w_leg}
        return {"Pelvis": 1.0}

    waist_centers = [
        Vector((0.0, 0.01, 0.98)),
        Vector((0.0, 0.01, 0.91)),
        Vector((0.0, 0.01, 0.84)),
        Vector((0.0, 0.01, 0.77)),
    ]
    mb.add_sculpted_tube(
        waist_centers,
        [0.245, 0.270, 0.295, 0.315],
        [0.185, 0.205, 0.220, 0.232],
        [{"Pelvis": 1.0}] * 4,
        mats["robe"],
        n_seg=28,
        profile_fn=hak_prof,
        cap_start=True,
        cap_end=True,
        per_vert_weight_fn=waist_vert_weight,
    )

    # Left & Right Cylindrical Flared Pleated Hakama Trouser Legs + Armored Shins
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        bt, bs, bf = f"Thigh{side}", f"Shin{side}", f"Foot{side}"

        # Clean flared cylindrical hakama stations (widest flare at mid-thigh/knee, tucking cleanly into suneate)
        leg_stations = [
            # (center, rx, ry, weights)
            (Vector((sgn * 0.155, 0.005, 0.93)), 0.150, 0.155, {"Pelvis": 0.90, bt: 0.10}),
            (Vector((sgn * 0.205, -0.018, 0.84)), 0.178, 0.175, {"Pelvis": 0.65, bt: 0.35}),
            (Vector((sgn * 0.255, -0.045, 0.72)), 0.206, 0.196, {"Pelvis": 0.36, bt: 0.64}),
            (Vector((sgn * 0.300, -0.072, 0.58)), 0.224, 0.212, {"Pelvis": 0.14, bt: 0.86}),
            (Vector((sgn * 0.325, -0.078, 0.46)), 0.202, 0.192, {bt: 0.84, bs: 0.16}),
            (Vector((sgn * 0.330, -0.048, 0.35)), 0.096, 0.092, {bt: 0.42, bs: 0.58}),
        ]

        # Build clean vertical-axis-aligned cylindrical pleated rings (avoids Frenet twist pinching!)
        n_seg = 22
        rings = []
        n_st = len(leg_stations)
        for i_st, (ctr, rx, ry, w) in enumerate(leg_stations):
            u_frac = i_st / max(1, n_st - 1)
            pts = []
            for s in range(n_seg):
                th = (s / n_seg) * math.tau
                sr, ox, oy = hak_prof(u_frac, th)
                pts.append(Vector((ctr.x + math.cos(th) * rx * sr + ox, ctr.y + math.sin(th) * ry * sr + oy, ctr.z)))
            rings.append((pts, w))
        mb.add_loft(rings, mats["robe"], cap_start=True, cap_end=True, uv_u_scale=1.5, uv_v_scale=2.0)

        # Iron Samurai Kusazuri Hip Tassets positioned cleanly OUTSIDE the hakama hip
        a0, a1 = (-36.0, 36.0) if sgn > 0 else (144.0, 216.0)
        mb.add_curved_armor_shell(
            (sgn * 0.195, -0.01, 0.90), (0.0, sgn * 0.36, 0.0),
            0.20, 0.21, 0.25, 0.25, 0.20, a0, a1, 0.018,
            mats["iron"], {"Pelvis": 0.65, bt: 0.35},
            n_u=6, n_v=3, lamellar_ribs=3, rib_depth=0.006,
        )

        # Iron Armored Shin Greaves (Suneate) + Feet (Z = 0.0)
        mb.add_sculpted_tube(
            [Vector((sgn * 0.33, -0.04, 0.37)), Vector((sgn * 0.33, -0.02, 0.22)), Vector((sgn * 0.32, 0.0, 0.10))],
            [0.088, 0.072, 0.058], [0.086, 0.070, 0.056],
            [{bs: 1.0}, {bs: 1.0}, {bs: 0.6, bf: 0.4}],
            mats["iron"], n_seg=16,
        )
        mb.add_ellipsoid((sgn * 0.33, -0.08, 0.045), 0.072, 0.125, 0.045, {bf: 1.0}, mats["skin"], n_seg=14, n_rings=8)


def build_ondeko():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = _make_ondeko_materials()

    bones = [
        ("Root", None, (0, 0, 0), (0, 0, 0.25)),
        ("Pelvis", "Root", (0.0, 0.02, 0.94), (0.0, 0.0, 1.12)),
        ("Spine1", "Pelvis", (0.0, 0.0, 1.12), (0.0, -0.02, 1.42)),
        ("Spine2", "Spine1", (0.0, -0.02, 1.42), (0.0, -0.06, 1.72)),
        ("Neck", "Spine2", (0.0, -0.06, 1.72), (0.0, -0.09, 1.84)),
        ("Head", "Neck", (0.0, -0.09, 1.84), (0.0, -0.12, 2.16)),
        ("Jaw", "Head", (0.0, -0.14, 1.86), (0.0, -0.26, 1.78)),
        ("HairL", "Head", (0.14, -0.04, 1.94), (0.52, 0.14, 2.12)),
        ("HairR", "Head", (-0.14, -0.04, 1.94), (-0.52, 0.14, 2.12)),
        ("HairBack", "Head", (0.0, 0.06, 1.92), (0.0, 0.42, 1.74)),
        ("MonRing", "Root", (0.0, 0.34, 1.62), (0.0, 0.34, 2.12)),
        ("ShoulderL", "Spine2", (0.18, -0.04, 1.64), (0.36, -0.02, 1.62)),
        ("UpperArmL", "ShoulderL", (0.36, -0.02, 1.62), (0.54, -0.05, 1.32)),
        ("ForearmL", "UpperArmL", (0.54, -0.05, 1.32), (0.58, -0.28, 1.38)),
        ("HandL", "ForearmL", (0.58, -0.28, 1.38), (0.60, -0.38, 1.42)),
        ("ShoulderR", "Spine2", (-0.18, -0.04, 1.64), (-0.36, -0.02, 1.62)),
        ("UpperArmR", "ShoulderR", (-0.36, -0.02, 1.62), (-0.54, -0.05, 1.32)),
        ("ForearmR", "UpperArmR", (-0.54, -0.05, 1.32), (-0.58, -0.28, 1.38)),
        ("HandR", "ForearmR", (-0.58, -0.28, 1.38), (-0.60, -0.38, 1.42)),
        ("ThighL", "Pelvis", (0.18, 0.0, 0.92), (0.34, -0.10, 0.50)),
        ("ShinL", "ThighL", (0.34, -0.10, 0.50), (0.32, 0.02, 0.10)),
        ("FootL", "ShinL", (0.32, 0.02, 0.10), (0.34, -0.18, 0.03)),
        ("ThighR", "Pelvis", (-0.18, 0.0, 0.92), (-0.34, -0.10, 0.50)),
        ("ShinR", "ThighR", (-0.34, -0.10, 0.50), (-0.32, 0.02, 0.10)),
        ("FootR", "ShinR", (-0.32, 0.02, 0.10), (-0.34, -0.18, 0.03)),
        ("RibbonL", "Pelvis", (0.24, -0.04, 0.98), (0.44, 0.12, 0.70)),
        ("RibbonR", "Pelvis", (-0.24, -0.04, 0.98), (-0.44, 0.12, 0.70)),
    ]
    arm = create_armature("Demon_Ondeko", bones)
    mb = RiggedMeshBuilder("Demon_Ondeko_Mesh")

    # 1. Tall Imposing Dark-Samurai Oni Torso + Dark Iron Do Breastplate + Double-Helix Shimenawa Rope
    t_cr = catmull_rom([
        (Vector((0.0, 0.02, 0.92)), 0.21),
        (Vector((0.0, 0.00, 1.18)), 0.23),
        (Vector((0.0, -0.02, 1.44)), 0.30),
        (Vector((0.0, -0.05, 1.68)), 0.32),
        (Vector((0.0, -0.08, 1.82)), 0.15),
    ], samples_per_seg=3)
    t_ws = [{"Spine1": 0.7, "Pelvis": 0.3} if i < 4 else ({"Spine2": 0.9, "Spine1": 0.1} if i < 9 else {"Spine2": 0.7, "Neck": 0.3}) for i in range(len(t_cr))]
    mb.add_sculpted_tube([p for p, _ in t_cr], [r for _, r in t_cr], [r * 0.66 for _, r in t_cr], t_ws, mats["robe"], n_seg=24)

    mb.add_curved_armor_shell((0.0, -0.03, 1.44), (0.0, 0.0, 0.0), 0.31, 0.21, 0.25, 0.17, 0.42, -165.0, -15.0, 0.024, mats["iron"], {"Spine2": 0.7, "Spine1": 0.3}, n_u=10, n_v=5, lamellar_ribs=4, rib_depth=0.007)

    rope_spine = catmull_rom([
        Vector((-0.24, -0.15, 1.68)), Vector((-0.06, -0.23, 1.50)),
        Vector((0.14, -0.21, 1.30)), Vector((0.28, -0.04, 1.18)),
        Vector((0.10, 0.20, 1.32)), Vector((-0.14, 0.18, 1.56)),
    ], samples_per_seg=4)
    for twist_off in (0.0, math.pi):
        strand_pts = []
        for idx, rp in enumerate(rope_spine):
            ang = idx * 0.85 + twist_off
            strand_pts.append((rp + Vector((math.cos(ang) * 0.024, math.sin(ang) * 0.024, math.cos(ang) * 0.018)), 0.032))
        mb.add_smooth_strand(strand_pts, mats["rope"], {"Spine2": 0.65, "Spine1": 0.35}, segs=8, samples_per_seg=1)
    for twist_off in (0.0, math.pi):
        w_pts = []
        for s in range(32):
            th = (s / 32) * math.tau
            ang = s * 0.75 + twist_off
            w_pts.append(Vector((math.cos(th) * (0.28 + 0.022 * math.cos(ang)), math.sin(th) * (0.20 + 0.022 * math.cos(ang)), 1.04 + 0.022 * math.sin(ang))))
        mb.add_sculpted_tube(w_pts, [0.030] * 32, [0.030] * 32, [{"Pelvis": 0.7, "Spine1": 0.3}] * 32, mats["rope"], n_seg=8, closed_loop=True)

    # 2. Angular Carved Crimson-and-Gold Hannya Demon Mask + Wild Organic Kabuki Mane
    _build_ondeko_hannya_mask(mb, mats)
    _build_ondeko_wild_mane(mb, mats)

    # 3. Jagged Iron Samurai Shoulder Armor (`Sode`) + Muscular Arms + Twin Spiked War-Drum Mallets
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        b_ua, b_fa, b_hn = f"UpperArm{side}", f"Forearm{side}", f"Hand{side}"
        sh = Vector((sgn * 0.36, -0.02, 1.62))
        elb = Vector((sgn * 0.54, -0.05, 1.32))
        wri = Vector((sgn * 0.58, -0.28, 1.38))
        ang0, ang1 = (-55.0, 55.0) if sgn > 0 else (125.0, 235.0)
        mb.add_curved_armor_shell(sh + Vector((sgn * 0.04, 0, -0.04)), (0, sgn * 0.22, 0), 0.12, 0.14, 0.15, 0.17, 0.26, ang0, ang1, 0.020, mats["iron"], {f"Shoulder{side}": 0.5, b_ua: 0.5}, n_u=8, n_v=4, lamellar_ribs=3, rib_depth=0.008)
        mb.add_sharp_blade([(sh + Vector((sgn * 0.08, 0, 0.08)), 0.038), (sh + Vector((sgn * 0.24, 0.04, 0.26)), 0.004)], mats["iron"], {f"Shoulder{side}": 0.5, b_ua: 0.5}, thick_ratio=0.4, samples_per_seg=2)

        ua_d = catmull_rom([(sh, 0.095), (elb, 0.075), (wri, 0.062)], samples_per_seg=3)
        mb.add_sculpted_tube([p for p, _ in ua_d], [r for _, r in ua_d], [r * 0.95 for _, r in ua_d], [{b_ua: 1.0} if i < 3 else ({b_ua: 0.5, b_fa: 0.5} if i < 5 else {b_fa: 0.8, b_hn: 0.2}) for i in range(len(ua_d))], mats["skin"], n_seg=16)
        mb.add_sculpted_tube([elb.lerp(wri, 0.5), wri], [0.078, 0.070], [0.076, 0.068], [{b_fa: 1.0}, {b_fa: 0.6, b_hn: 0.4}], mats["iron"], n_seg=14)

        hp = wri + Vector((sgn * 0.02, -0.10, 0.04))
        mb.add_ellipsoid(hp, 0.050, 0.055, 0.045, {b_hn: 1.0}, mats["iron"], n_seg=12, n_rings=6)
        m_start = hp + Vector((0, 0.10, -0.12))
        m_end = hp + Vector((sgn * 0.04, -0.46, 0.48))
        mb.add_smooth_strand([(m_start, 0.020), (m_end, 0.026)], mats["wood"], {b_hn: 1.0}, segs=10, samples_per_seg=3)
        mb.add_ellipsoid(m_end, 0.098, 0.098, 0.098, {b_hn: 1.0}, mats["iron"], n_seg=16, n_rings=10)
        mb.add_ellipsoid(m_end, 0.108, 0.045, 0.108, {b_hn: 1.0}, mats["gold"], n_seg=14, n_rings=6)
        for sp_d in ((1, 0, 0), (-1, 0, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)):
            sd = Vector(sp_d)
            mb.add_sharp_blade([(m_end + sd * 0.07, 0.026), (m_end + sd * 0.19, 0.003)], mats["iron"], {b_hn: 1.0}, thick_ratio=0.45, samples_per_seg=2)

    # 4. Clean Cylindrical Flared Pleated Hakama & Armored Shins (`Z = 0.0`)
    _build_ondeko_hakama_and_legs(mb, mats)

    # 5. Floating Raijin Halo of 5 Glowing Mitsudomoe Taiko War-Drums (`MonRing`)
    ring_c = Vector((0.0, 0.36, 1.66))
    ring_r = 0.98
    halo_pts = [ring_c + Vector((math.cos((s / 36) * math.tau) * ring_r, 0.0, math.sin((s / 36) * math.tau) * ring_r)) for s in range(36)]
    mb.add_sculpted_tube(halo_pts, [0.026] * 36, [0.026] * 36, [{"MonRing": 1.0}] * 36, mats["gold"], n_seg=10, closed_loop=True)
    for ang_deg in (90.0, 32.0, 148.0, -22.0, 202.0):
        ang = math.radians(ang_deg)
        dc = ring_c + Vector((math.cos(ang) * ring_r, 0.0, math.sin(ang) * ring_r))
        d_fwd = Vector((-math.cos(ang) * 0.14, -1.0, -math.sin(ang) * 0.10)).normalized()
        mb.add_sculpted_tube(
            [dc - d_fwd * 0.18, dc - d_fwd * 0.09, dc, dc + d_fwd * 0.09, dc + d_fwd * 0.18],
            [0.165, 0.21, 0.23, 0.21, 0.165], [0.165, 0.21, 0.23, 0.21, 0.165],
            [{"MonRing": 1.0}] * 5, mats["wood"], n_seg=22,
        )
        for sign_d in (1.0, -1.0):
            hc = dc + d_fwd * (0.182 * sign_d)
            mb.add_sculpted_tube([hc - d_fwd * 0.018, hc], [0.178, 0.176], [0.178, 0.176], [{"MonRing": 1.0}] * 2, mats["gold"], n_seg=22)
            mb.add_sculpted_tube([hc - d_fwd * 0.005, hc + d_fwd * 0.008], [0.165, 0.165], [0.165, 0.165], [{"MonRing": 1.0}] * 2, mats["drumhead"], n_seg=22)
        for sp_k in range(6):
            sa = ang + sp_k * (math.tau / 6.0) + 0.3
            sp_dir = Vector((math.cos(sa), 0.0, math.sin(sa)))
            mb.add_sharp_blade([(dc + sp_dir * 0.21, 0.018), (dc + sp_dir * 0.34, 0.002)], mats["iron"], {"MonRing": 1.0}, thick_ratio=0.4, samples_per_seg=1)

    mesh_obj = mb.build_object(arm)

    # 6. Exact Animation Clips (Idle, Walk, Run, Attack, DanceSpin, Death)
    def o_idle(pb, t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        set_world_loc(pb["Pelvis"], 0.04 * s, 0, -0.05 * (1 - c))
        set_world_rot(pb["Pelvis"], 4, 5 * s, 8 * s)
        set_world_rot(pb["Spine1"], 4, 0, -6 * s)
        set_world_rot(pb["Head"], -4 + 4 * s, 8 * s, -5 * c)
        set_world_rot(pb["Jaw"], 10 + 6 * abs(s), 0, 0)
        set_world_rot(pb["UpperArmL"], -12 + 8 * s, 12 * c, 10 * s)
        set_world_rot(pb["UpperArmR"], -12 - 8 * s, -12 * c, -10 * s)
        set_world_rot(pb["MonRing"], 4 * s, 360 * t, 0)

    def o_walk(pb, t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        set_world_loc(pb["Pelvis"], 0.05 * s, 0, -0.06 + 0.05 * abs(c))
        set_world_rot(pb["Pelvis"], -6, 6 * s, -8 * s)
        set_world_rot(pb["Spine1"], -6, 0, 10 * s)
        set_world_rot(pb["ThighL"], -32 * s, 0, 0)
        set_world_rot(pb["ShinL"], max(0, 42 * c) + 8, 0, 0)
        set_world_rot(pb["ThighR"], 32 * s, 0, 0)
        set_world_rot(pb["ShinR"], max(0, -42 * c) + 8, 0, 0)
        set_world_rot(pb["UpperArmL"], 24 * s, 12, 10 * c)
        set_world_rot(pb["UpperArmR"], -24 * s, -12, -10 * c)
        set_world_rot(pb["MonRing"], 0, 360 * t, 0)

    def o_run(pb, t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        set_world_loc(pb["Pelvis"], 0.07 * s, 0, -0.10 + 0.08 * abs(c))
        set_world_rot(pb["Pelvis"], -16, 8 * s, -12 * s)
        set_world_rot(pb["Spine1"], -12, 0, 14 * s)
        set_world_rot(pb["Head"], 22, 0, -10 * s)
        set_world_rot(pb["ThighL"], -46 * s, 0, 0)
        set_world_rot(pb["ShinL"], max(0, 54 * c) + 12, 0, 0)
        set_world_rot(pb["ThighR"], 46 * s, 0, 0)
        set_world_rot(pb["ShinR"], max(0, -54 * c) + 12, 0, 0)
        set_world_rot(pb["UpperArmL"], 36 * s, 16, 14)
        set_world_rot(pb["UpperArmR"], -36 * s, -16, -14)
        set_world_rot(pb["MonRing"], 0, 720 * t, 0)

    def o_attack(pb, t):
        if t < 0.28:
            k = smoothstep(t / 0.28)
            set_world_loc(pb["Pelvis"], 0, 0.14 * k, -0.08 * k)
            set_world_rot(pb["Spine1"], 14 * k, 0, -16 * k)
            set_world_rot(pb["Jaw"], 28 * k, 0, 0)
            set_world_rot(pb["UpperArmL"], 44 * k, 30 * k, 20 * k)
            set_world_rot(pb["UpperArmR"], 44 * k, -30 * k, -20 * k)
            set_world_rot(pb["MonRing"], 0, 140 * k, 0)
        elif t < 0.62:
            k = ease_out_cubic((t - 0.28) / 0.34)
            set_world_loc(pb["Pelvis"], 0, 0.14 - 0.44 * k, -0.08 + 0.06 * math.sin(k * math.pi))
            set_world_rot(pb["Spine1"], 14 - 42 * k, 0, -16 + 32 * k)
            set_world_rot(pb["UpperArmL"], 44 - 122 * k, 30, 20 - 52 * k)
            set_world_rot(pb["UpperArmR"], 44 - 122 * k, -30, -20 + 52 * k)
            set_world_rot(pb["MonRing"], 0, 140 + 220 * k, 0)
        else:
            ik = 1.0 - smoothstep((t - 0.62) / 0.38)
            set_world_loc(pb["Pelvis"], 0, -0.30 * ik, 0)
            set_world_rot(pb["Spine1"], -28 * ik, 0, 16 * ik)
            set_world_rot(pb["UpperArmL"], -78 * ik, 30 * ik, -32 * ik)
            set_world_rot(pb["UpperArmR"], -78 * ik, -30 * ik, 32 * ik)

    def o_dance_spin(pb, t):
        flare = math.sin(t * math.pi)
        set_world_loc(pb["Pelvis"], 0, 0, 0.14 * flare)
        set_world_rot(pb["Root"], 0, 0, 360.0 * t)
        set_world_rot(pb["Spine1"], -10 * flare, 0, 0)
        set_world_rot(pb["Jaw"], 24 * flare, 0, 0)
        set_world_rot(pb["UpperArmL"], -28 * flare, 46 * flare, 18 * flare)
        set_world_rot(pb["UpperArmR"], -28 * flare, -46 * flare, -18 * flare)
        set_world_rot(pb["MonRing"], 0, 720 * t, 0)

    def o_death(pb, t):
        e = smoothstep(min(1.0, t * 1.15))
        set_world_loc(pb["Pelvis"], 0, 0.10 * e, -0.72 * e)
        set_world_rot(pb["Pelvis"], -76 * e, 22 * e, 16 * e)
        set_world_rot(pb["Spine1"], 18 * e, 0, -18 * e)
        set_world_rot(pb["Jaw"], 34 * e, 0, 0)
        set_world_loc(pb["MonRing"], 0, 0, -1.1 * e)
        sc = max(0.05, 1.0 - 0.85 * e)
        set_world_scale(pb["MonRing"], sc, sc, sc)

    for cname, nfr, fn, lp in (
        ("Idle", 56, o_idle, True), ("Walk", 32, o_walk, True),
        ("Run", 22, o_run, True), ("Attack", 30, o_attack, True),
        ("DanceSpin", 34, o_dance_spin, True), ("Death", 36, o_death, False),
    ):
        bake_action_to_nla(arm, cname, nfr, fn, loop=lp)

    export_rigged_glb(OUT_ONDEKO, arm, [mesh_obj])
    verify_glb(OUT_ONDEKO, ["Demon_Ondeko"], ["Idle", "Walk", "Run", "Attack", "DanceSpin", "Death"], (8000, 28000))


# ==============================================================================
# 6. STUDIO EEVEE PREVIEW RENDERER
# ==============================================================================

def render_preview(glb_path: Path, out_png: Path, cam_loc, cam_tgt, clip_name: str, frame_idx: int, rot_z_deg: float = 28.0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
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
    gm = make_solid_mat("Ground", (0.12, 0.12, 0.16, 1.0), rough=0.88)
    g.data.materials.append(gm)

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

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    added = [o for o in bpy.data.objects if o not in before]
    arm = next((o for o in added if o.type == "ARMATURE"), None)
    for o in added:
        if o.parent is None:
            o.rotation_euler.z = math.radians(rot_z_deg)

    if arm and arm.animation_data:
        for tr in arm.animation_data.nla_tracks:
            tr.mute = True
        for tr in arm.animation_data.nla_tracks:
            for st in tr.strips:
                if st.action and (st.action.name == clip_name or st.action.name.startswith(clip_name + ".")):
                    arm.animation_data.action = st.action
                    if hasattr(arm.animation_data, "action_slot") and st.action.slots:
                        arm.animation_data.action_slot = st.action.slots[0]
                    break

    cd = bpy.data.cameras.new("Cam")
    cd.lens = 38.0
    co = bpy.data.objects.new("Cam", cd)
    scene.collection.objects.link(co)
    co.location = cam_loc
    co.rotation_euler = (Vector(cam_tgt) - co.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = co

    scene.frame_set(frame_idx)
    bpy.context.view_layer.update()
    out_png.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(out_png)
    bpy.ops.render.render(write_still=True)
    print(f"[PREVIEW] Rendered {out_png}")


def main():
    build_suuiba()
    build_ondeko()

    render_preview(OUT_SUUIBA, SCRATCH_DIR / "demon_suuiba_preview.png", (2.6, -2.9, 1.55), (0.0, -0.1, 1.15), "Idle", 10, rot_z_deg=24.0)
    render_preview(OUT_ONDEKO, SCRATCH_DIR / "demon_ondeko_preview.png", (3.1, -3.5, 1.80), (0.0, 0.1, 1.38), "Idle", 10, rot_z_deg=20.0)


if __name__ == "__main__":
    main()
