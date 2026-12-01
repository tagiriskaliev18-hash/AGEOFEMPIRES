"""
Blender 5.3 Sculpt & Upgrade Pipeline for Dragon Kansai + Demons (Suuiba, Jorogumo, Ondeko)
=========================================================================================
Rebuilds & overwrites cleanly:
  1. game/public/assets/models/unit_hero_shiro.glb
     - Preserves Shiro Rider (`Shiro_Rider_Body` + `Shiro_Rider_Regalia` with `Shiro_Rider` prefix)
     - Replaces Kansai with a FEARSOME ANCIENT WINGED WAR DRAGON (`Kansai_Dragon_Body` + `Kansai_Dragon_Wings`)
     - Clips: Idle, Walk, Run, Fly, Attack, Attack2, CastSlam, CastDevour, CastSummon, Death
  2. game/public/assets/models/demon_suuiba.glb
     - Terrifying Blood-Fanged Hunched Predator Demon Suuiba
     - Clips: Idle, Walk, Run, Leap, Attack, Death
  3. game/public/assets/models/demon_jorogumo.glb
     - Terrifying Nightmare Spider-Demoness Jorogumo (`Jorogumo_Body`, `Jorogumo_MaidenSkirt`, `Jorogumo_SpiderParts`)
     - Clips: Idle, Walk, Run, Transform, Attack, Eat, Death
  4. game/public/assets/models/demon_ondeko.glb
     - Terrifying Cursed Hannya-Mask Oni-Drummer Executioner with 5 floating Taiko drums + twin spiked mallets
     - Clips: Idle, Walk, Run, Attack, DanceSpin, Death

Also renders 4 EEVEE preview PNGs to scratch/:
  - dragon_kansai_preview.png
  - demon_suuiba_preview.png
  - demon_jorogumo_preview.png
  - demon_ondeko_preview.png

Run via:
  "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --python-exit-code 1 --python "tools\\asset_pipeline\\blender_upgrade_dragon_and_demons.py"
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

YUMI_GLB = MODELS_DIR / "unit_yumi.glb"
SAMURAI_GLB = MODELS_DIR / "unit_samurai.glb"

OUT_SHIRO = MODELS_DIR / "unit_hero_shiro.glb"
OUT_SUUIBA = MODELS_DIR / "demon_suuiba.glb"
OUT_JOROGUMO = MODELS_DIR / "demon_jorogumo.glb"
OUT_ONDEKO = MODELS_DIR / "demon_ondeko.glb"

TEX_SIZE = 1024
TMP_TEX_DIR = Path(tempfile.mkdtemp(prefix="upgrade_dragon_demons_"))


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


def ease_in_cubic(x: float) -> float:
    x = clamp01(x)
    return x ** 3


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
        """4-sided razor-sharp diamond-cross-section spine/horn/claw blade (looks super crisp with manga outlines!)."""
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
        """Builds a solid double-sided extruded membrane panel with closed edges (safe for BackSide manga outlines!)."""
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

    def add_beveled_slab(self, center, sx, sy, sz, rot_euler, weights, mat):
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
            v = self.bm.verts.new((c + rot_m @ p) * self.sf)
            self.set_weights(v, weights)
            verts.append(v)
        for fi in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]:
            f = self.bm.faces.new([verts[i] for i in fi])
            f.material_index = m_idx
            f.smooth = False
            for lp, uv in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
                lp[self.uv_layer].uv = uv

    def build_object(self, arm_obj, all_bone_names: list[str] | None = None, subdiv_levels: int = 0):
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
            if pb.location.length > 1e-5 or pb.name in ("Root", "Pelvis", "DragonRoot", "RiderMount", "MonRing"):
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
# 4. MODEL 1: ANCIENT IMPERIAL WAR DRAGON KANSAI + SHIRO RIDER
# ==============================================================================

def _make_kansai_textures():
    u, v = build_uv_grid(TEX_SIZE)

    # 1. Midnight-Crimson & Obsidian Armored Dragon Scales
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

    # 2. Dark Crimson-Indigo Veined Dragon Wing Membrane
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

    # 3. Gilded Ivory-Bone Belly Scutes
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

    # HUGE Articulated Dragon Wing Bones (Wing*_Up -> Wing*_Mid -> Wing*_Tip) - 5.6m span!
    add_dbone("WingL_Up",  (0.32, -0.58, 1.36), (1.10, -0.40, 2.24), "Chest", False, roll_vec=(0, 1, 0))
    add_dbone("WingL_Mid", (1.10, -0.40, 2.24), (2.05, -0.46, 2.98), "WingL_Up", True, roll_vec=(0, 1, 0))
    add_dbone("WingL_Tip", (2.05, -0.46, 2.98), (3.15,  0.05, 3.16), "WingL_Mid", True, roll_vec=(0, 1, 0))

    add_dbone("WingR_Up",  (-0.32, -0.58, 1.36), (-1.10, -0.40, 2.24), "Chest", False, roll_vec=(0, 1, 0))
    add_dbone("WingR_Mid", (-1.10, -0.40, 2.24), (-2.05, -0.46, 2.98), "WingR_Up", True, roll_vec=(0, 1, 0))
    add_dbone("WingR_Tip", (-2.05, -0.46, 2.98), (-3.15,  0.05, 3.16), "WingR_Mid", True, roll_vec=(0, 1, 0))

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

    # 2. High-Contrast Elder War Dragon Materials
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

    # Angular armored muscular dragon profile (keel chest + flared dorsal ribs)
    def dragon_body_prof(u, th):
        ca, sa = math.cos(th), math.sin(th)
        # Flattened ventral belly, sharp dorsal ridge, flared muscular chest at u~0.33
        chest_flare = 0.22 * math.exp(-((u - 0.33) / 0.09) ** 2)
        if sa < 0:
            y_m = 0.78
        else:
            y_m = 1.0 + 0.16 * (sa ** 2)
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

    # Overlapping Armored Ventral Belly Scutes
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

    # Sharp Layered Obsidian-Crimson Dorsal Spine Blades (skull to tail, skipping saddle)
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

    # Wicked Bladed Tail Axe-Club (`Tail4`)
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

    # FEROCIOUS SCULPTED DRAGON HEAD (Armored Reptilian Skull, Horned Brow, Stag Horns, Open Fanged Jaws!)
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
            # Angular predatory skull: flat palate underneath, sharp cheekbones, ridged nasal bridge
            if sa < 0:
                sa_m = sa * 0.42
            else:
                sa_m = sa * (1.0 + crest * (sa ** 2))
            pts.append(pos + Vector((ca * rx, 0.0, sa_m * rz)))
        skull_rings.append((pts, w_head))
    sc.add_loft(skull_rings, mat_scales, cap_start=True, cap_end=True, uv_u_scale=1.5, uv_v_scale=2.2)

    # Nasal Horn Blade + Glowing Molten Nostrils
    sc.add_sharp_blade([
        (Vector((0.0, -2.50, 2.42)), 0.042),
        (Vector((0.0, -2.44, 2.55)), 0.028),
        (Vector((0.0, -2.30, 2.66)), 0.004),
    ], mat_obsidian, w_head, thick_ratio=0.38, samples_per_seg=1)

    for s in (-1.0, 1.0):
        wb = "WhiskerL" if s > 0 else "WhiskerR"
        # Flared Armored Nostril + Glow
        sc.add_ellipsoid((s * 0.095, -2.50, 2.38), 0.052, 0.068, 0.045, w_head, mat_obsidian, n_seg=10, n_rings=6, rot_euler=(0.0, 0.0, s * 0.25))
        sc.add_ellipsoid((s * 0.115, -2.54, 2.38), 0.018, 0.024, 0.018, w_head, mat_throat, n_seg=8, n_rings=4)

        # Heavy Scowling Horned Brow Plates + Narrow Fierce Golden-Amber Slit Eyes
        sc.add_sharp_blade([
            (Vector((s * 0.08, -2.28, 2.45)), 0.052),
            (Vector((s * 0.21, -2.05, 2.53)), 0.068),
            (Vector((s * 0.30, -1.78, 2.58)), 0.046),
            (Vector((s * 0.36, -1.50, 2.67)), 0.005),
        ], mat_obsidian, w_head, thick_ratio=0.45, samples_per_seg=2)
        sc.add_ellipsoid((s * 0.165, -2.06, 2.44), 0.032, 0.056, 0.022, w_head, mat_eye, n_seg=10, n_rings=6, rot_euler=(s * 0.18, 0.0, -s * 0.32))
        sc.add_ellipsoid((s * 0.188, -2.07, 2.44), 0.014, 0.012, 0.020, w_head, mat_pupil, n_seg=8, n_rings=4, rot_euler=(s * 0.18, 0.0, -s * 0.32))

        # Jagged Cheekbone & Jawline Spikes
        for jy, jx, jlen in ((-1.92, 0.25, 0.28), (-2.08, 0.22, 0.20)):
            sc.add_sharp_blade([
                (Vector((s * jx, jy, 2.34)), 0.038),
                (Vector((s * (jx + jlen * 0.55), jy + jlen * 0.65, 2.36)), 0.022),
                (Vector((s * (jx + jlen), jy + jlen * 1.15, 2.40)), 0.004),
            ], mat_obsidian, w_head, thick_ratio=0.40, samples_per_seg=1)

        # Long Curved Stag-Like Jagged Obsidian-Gold Elder Horns
        sc.add_smooth_strand([
            (Vector((s * 0.14, -1.78, 2.56)), 0.062),
            (Vector((s * 0.26, -1.54, 2.82)), 0.048),
            (Vector((s * 0.38, -1.20, 3.08)), 0.034),
            (Vector((s * 0.48, -0.84, 3.36)), 0.018),
            (Vector((s * 0.50, -0.60, 3.56)), 0.004),
        ], mat_obsidian, w_head, segs=8, samples_per_seg=2)
        # Gold horn-tines & jagged secondary branches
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

        # Flowing Swept-Back Imperial Dragon Whiskers
        sc.add_smooth_strand([
            (Vector((s * 0.16, -2.44, 2.31)), 0.022),
            (Vector((s * 0.42, -2.58, 2.26)), 0.016),
            (Vector((s * 0.72, -2.38, 2.38)), 0.012),
            (Vector((s * 0.96, -1.94, 2.58)), 0.007),
            (Vector((s * 1.04, -1.46, 2.76)), 0.003),
        ], mat_gold, lambda u, wbn=wb: [("Head", max(0.0, 1.0 - u * 2.2)), (wbn, min(1.0, u * 2.2))], segs=6, samples_per_seg=2)

        # Razor Upper Fangs (5 per side!)
        for fy, fl, fr in ((-2.52, 0.14, 0.024), (-2.38, 0.11, 0.020), (-2.24, 0.09, 0.017), (-2.12, 0.08, 0.015), (-2.00, 0.07, 0.014)):
            sc.add_smooth_strand([
                (Vector((s * 0.115, fy, 2.28)), fr),
                (Vector((s * 0.120, fy - 0.01, 2.28 - fl * 0.55)), fr * 0.55),
                (Vector((s * 0.115, fy + 0.01, 2.28 - fl)), 0.002),
            ], mat_ivory, w_head, segs=5, samples_per_seg=1)

    # Articulated Lower Jaw + Furnace Crimson Throat + Lower Fangs + Chin Spikes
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

    # 4 Muscular Taloned Dragon Legs
    def build_dragon_leg(s, is_front):
        if is_front:
            b_up, b_lo, b_paw = ("LegFL_Up", "LegFL_Lo", "PawFL") if s > 0 else ("LegFR_Up", "LegFR_Lo", "PawFR")
            p0, p1, p2 = Vector((s * 0.36, -0.60, 1.04)), Vector((s * 0.58, -0.50, 0.54)), Vector((s * 0.57, -0.86, 0.08))
            parent_b = "Chest"
        else:
            b_up, b_lo, b_paw = ("LegBL_Up", "LegBL_Lo", "PawBL") if s > 0 else ("LegBR_Up", "LegBR_Lo", "PawBR")
            p0, p1, p2 = Vector((s * 0.35, 1.16, 0.94)), Vector((s * 0.56, 1.24, 0.52)), Vector((s * 0.54, 1.04, 0.08))
            parent_b = "Pelvis"

        # Sleek muscular shoulder blend (zero round bulb)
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

        # Sharp elbow/hock blade spur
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

    # Dragon Saddle
    w_sad = [("DragonRoot", 0.78), ("BodyMid", 0.22)]
    sc.add_curved_armor_shell((0.0, 0.14, 1.04), (math.radians(90), 0.0, 0.0), 0.41, 0.38, 0.41, 0.38, 0.90, -25.0, 205.0, 0.032, mat_crimson, w_sad, n_u=12, n_v=4, lamellar_ribs=0)
    sc.add_curved_armor_shell((0.0, 0.14, 1.14), (math.radians(90), 0.0, 0.0), 0.37, 0.33, 0.37, 0.33, 0.64, -10.0, 190.0, 0.034, mat_lacquer, w_sad, n_u=10, n_v=3, lamellar_ribs=0)
    for y_p, z_p in ((-0.20, 1.56), (0.48, 1.54)):
        sc.add_smooth_strand([
            (Vector((-0.26, y_p, 1.38)), 0.030),
            (Vector((0.0, y_p, z_p)), 0.038),
            (Vector((0.26, y_p, 1.38)), 0.030),
        ], mat_gold, w_sad, segs=7, samples_per_seg=2, squash_z=0.75)

    kansai_body_obj = sc.build_object(arm_obj, subdiv_levels=0)

    # 4. HUGE DRAMATIC ARTICULATED BAT/DRAGON WINGS (`Kansai_Dragon_Wings`) - 5.6m+ span!
    sw = RiggedMeshBuilder("Kansai_Dragon_Wings", INV_S)
    for s in (1.0, -1.0):
        b_up, b_mid, b_tip = ("WingL_Up", "WingL_Mid", "WingL_Tip") if s > 0 else ("WingR_Up", "WingR_Mid", "WingR_Tip")
        p_sh = Vector((s * 0.32, -0.58, 1.36))
        p_elb = Vector((s * 1.10, -0.40, 2.24))
        p_wri = Vector((s * 2.05, -0.46, 2.98))
        p_tip = Vector((s * 3.15,  0.05, 3.16))

        # Muscular wing-shoulder & armored bone leading-edge spar
        sw.add_ellipsoid(p_sh, 0.14, 0.18, 0.14, [("Chest", 0.45), (b_up, 0.55)], mat_scales, n_seg=10, n_rings=6)
        arm_d = catmull_rom([(p_sh, 0.125), (p_elb, 0.090), (p_wri, 0.074), (p_tip, 0.016)], samples_per_seg=2)
        arm_w = []
        for idx in range(len(arm_d)):
            u = idx / max(1, len(arm_d) - 1)
            if u < 0.32:
                arm_w.append([("Chest", 0.25 * (1.0 - u / 0.32)), (b_up, 0.75 + 0.25 * (u / 0.32))])
            elif u < 0.65:
                arm_w.append([(b_mid, 1.0)])
            else:
                arm_w.append([(b_tip, 1.0)])
        sw.add_sculpted_tube([p for p, _ in arm_d], [r for _, r in arm_d], [r * 0.85 for _, r in arm_d], arm_w, mat_obsidian, n_seg=10)

        # Sharp Hooked Wing-Thumb Talon jutting forward from wrist!
        sw.add_smooth_strand([
            (p_wri, 0.048),
            (p_wri + Vector((s * 0.08, -0.24, 0.18)), 0.030),
            (p_wri + Vector((s * 0.02, -0.42, 0.30)), 0.004),
        ], mat_ivory, [(b_mid, 0.5), (b_tip, 0.5)], segs=6, samples_per_seg=1)

        # 4 Long Splayed Wing Fingers fanning outward & back (extending cleanly past membrane!)
        f_tips = [
            p_tip,
            Vector((s * 2.86, 0.92, 2.66)),
            Vector((s * 2.26, 1.54, 2.08)),
            Vector((s * 1.48, 1.72, 1.52)),
        ]
        for fi, ft in enumerate(f_tips):
            if fi > 0:
                f_mid = p_wri.lerp(ft, 0.52) + Vector((0.0, 0.04, 0.12))
                sw.add_smooth_strand([(p_wri, 0.040), (f_mid, 0.024), (ft, 0.004)], mat_obsidian, [(b_tip, 0.85), (b_mid, 0.15)], segs=6, samples_per_seg=2)

        leading_pts = [p_sh, p_elb, p_wri, p_wri.lerp(p_tip, 0.55), p_tip]
        leading_ws = [
            [("Chest", 0.5), (b_up, 0.5)],
            [(b_up, 0.5), (b_mid, 0.5)],
            [(b_mid, 0.5), (b_tip, 0.5)],
            [(b_tip, 1.0)],
            [(b_tip, 1.0)],
        ]
        # Membrane trailing edge attaches slightly inset from finger tips so razor claws jut out!
        trailing_pts = [
            Vector((s * 0.36, 0.34, 1.14)),
            f_tips[3].lerp(p_wri, 0.12),
            f_tips[2].lerp(p_wri, 0.12),
            f_tips[1].lerp(p_wri, 0.12),
            f_tips[0].lerp(p_wri, 0.10),
        ]
        trailing_ws = [
            [("DragonRoot", 0.6), ("BodyMid", 0.4)],
            [(b_mid, 0.45), (b_tip, 0.55)],
            [(b_tip, 1.0)],
            [(b_tip, 1.0)],
            [(b_tip, 1.0)],
        ]
        # Subdivide into 7x5 grid with dramatic scalloped tattered trailing arcs
        n_u_m, n_v_m = 9, 5
        grid_p, grid_w = [], []
        for iv in range(n_v_m):
            tv = iv / (n_v_m - 1)
            row_p, row_w = [], []
            for iu in range(n_u_m):
                tu = iu / (n_u_m - 1)
                # Interpolate along leading and trailing edges
                idx_f = tu * 4.0
                i0 = min(3, int(idx_f))
                frac = idx_f - i0
                p_lead = leading_pts[i0].lerp(leading_pts[i0 + 1], frac)
                p_trail = trailing_pts[i0].lerp(trailing_pts[i0 + 1], frac)
                # Scalloped tattered bay between finger tips on trailing edge
                scallop = math.sin(frac * math.pi) * (0.22 if i0 > 0 else 0.14) * tv
                p_trail_sc = p_trail + (p_lead - p_trail).normalized() * scallop
                pos = p_lead.lerp(p_trail_sc, tv) + Vector((0.0, 0.0, math.sin(tv * math.pi) * 0.06))
                row_p.append(pos)
                # Blend weights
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

    kansai_wings_obj = sw.build_object(arm_obj, subdiv_levels=0)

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

    # Sheathed Uchigatana Katana across Shiro's left hip
    sr.add_smooth_strand([
        (shiro_hip_w + Vector((0.14, -0.26, 0.06)), 0.016),
        (shiro_hip_w + Vector((0.16, 0.10, -0.04)), 0.015),
        (shiro_hip_w + Vector((0.18, 0.48, -0.14)), 0.012),
    ], mat_lacquer, w_s_hip, segs=6, samples_per_seg=2)
    sr.add_ellipsoid(shiro_hip_w + Vector((0.14, -0.28, 0.065)), 0.032, 0.012, 0.032, w_s_hip, mat_gold, n_seg=8, n_rings=4)

    # Flowing Crimson Silk Cloak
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

    # Back Quiver + Yumi Bow + Glowing Arrow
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

    shiro_regalia_obj = sr.build_object(arm_obj, subdiv_levels=0)
    bpy.ops.object.select_all(action="DESELECT")
    shiro_regalia_obj.select_set(True)
    for ko in kabuto_objs:
        ko.select_set(True)
    bpy.context.view_layer.objects.active = shiro_regalia_obj
    bpy.ops.object.join()

    # 6. BAKE ALL 10 CLIPS WITH POWERFUL WING MOTION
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

    def pose_wings_folded(breath=0.0):
        # Folded predatory mantle along back
        for s, u, m, t in ((1.0, "WingL_Up", "WingL_Mid", "WingL_Tip"), (-1.0, "WingR_Up", "WingR_Mid", "WingR_Tip")):
            set_rot(u, 22.0 + breath * 3.0, -s * 24.0, -s * 34.0)
            set_rot(m, -18.0, -s * 16.0, -s * 24.0)
            set_rot(t, -10.0, s * 14.0, -s * 18.0)

    def pose_wings_spread(flare=1.0, beat=0.0):
        # Negative rx / positive rz with our roll keeps huge bat-wings lifted majestically upward on upstroke!
        for s, u, m, t in ((1.0, "WingL_Up", "WingL_Mid", "WingL_Tip"), (-1.0, "WingR_Up", "WingR_Mid", "WingR_Tip")):
            set_rot(u, -beat * 24.0 - 8.0, s * (-12.0 + beat * 16.0), s * (14.0 * flare))
            set_rot(m, -beat * 14.0 - 4.0, s * 6.0, s * (10.0 * flare))
            set_rot(t, -beat * 10.0, -s * 6.0, s * (8.0 * flare))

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
        heave = 0.028 * (0.5 + 0.5 * s)
        set_loc_w("DragonRoot", s * 0.015, 0.0, heave)
        set_rot("DragonRoot", -2.0 * s, s * 1.5, s * 2.5)
        set_rot("Chest", -3.0 * s, 0.0, math.sin(ph - 0.5) * 4.0)
        set_rot("Neck1", -2.0 * s, 0.0, math.sin(ph - 0.9) * 5.0)
        set_rot("Neck2", 2.0 * s, 0.0, math.sin(ph - 1.3) * 6.0)
        set_rot("Neck3", 2.0 * s, 0.0, math.sin(ph - 1.7) * 5.0)
        set_rot("Head", -2.0 * s, math.sin(ph - 1.5) * 4.0, math.sin(ph - 2.0) * 7.0)
        set_rot("Jaw", -(5.0 + 6.0 * (0.5 + 0.5 * math.sin(ph - 0.5))), 0.0, 0.0)
        set_rot("WhiskerL", s * 4.0, 0.0, 14.0 + s * 6.0)
        set_rot("WhiskerR", -s * 4.0, 0.0, -14.0 - s * 6.0)
        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            lag = 0.4 + idx * 0.65
            set_rot(bn, math.sin(ph - lag) * (1.5 + idx * 1.1), 0.0, math.sin(ph - lag) * (4.0 + idx * 3.0))
        for bu, bl, bp in (("LegFL_Up", "LegFL_Lo", "PawFL"), ("LegFR_Up", "LegFR_Lo", "PawFR"), ("LegBL_Up", "LegBL_Lo", "PawBL"), ("LegBR_Up", "LegBR_Lo", "PawBR")):
            pose_leg_planted(bu, bl, bp, heave)
        pose_wings_folded(breath=s)
        pose_shiro(aim_up=s * 2.0, draw_t=0.18, sway_z=-s * 2.0, cloak_lift=16.0, cloak_wave=s * 4.0)

    def anim_walk(t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        pose_leg_walk("LegFL_Up", "LegFL_Lo", "PawFL", t + 0.00)
        pose_leg_walk("LegBR_Up", "LegBR_Lo", "PawBR", t + 0.25)
        pose_leg_walk("LegFR_Up", "LegFR_Lo", "PawFR", t + 0.50)
        pose_leg_walk("LegBL_Up", "LegBL_Lo", "PawBL", t + 0.75)
        set_loc_w("DragonRoot", s * 0.04, 0.0, -0.02 + math.sin(ph * 2.0) * 0.025)
        set_rot("DragonRoot", -math.cos(ph * 2.0) * 2.0, s * 2.5, s * 4.5)
        set_rot("Chest", -3.0, -s * 2.0, math.sin(ph - 0.5) * 8.0)
        set_rot("Neck1", 2.0, 0.0, math.sin(ph - 1.0) * 7.0)
        set_rot("Head", -2.0, -s * 2.0, -math.sin(ph - 1.0) * 7.0)
        set_rot("Jaw", -(8.0 + abs(s) * 6.0), 0.0, 0.0)
        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            lag = 0.4 + idx * 0.65
            set_rot(bn, math.sin(ph - lag) * (2.0 + idx), 0.0, math.sin(ph - lag) * (7.0 + idx * 3.5))
        pose_wings_folded(breath=math.sin(ph * 2.0) * 1.4)
        pose_shiro(draw_t=0.22, sway_z=-s * 4.0, lean_x=4.0, cloak_lift=26.0, cloak_wave=math.sin(ph * 2.0) * 5.0)

    def anim_run(t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        pose_leg_walk("LegFL_Up", "LegFL_Lo", "PawFL", t + 0.00, 34.0, 54.0)
        pose_leg_walk("LegFR_Up", "LegFR_Lo", "PawFR", t + 0.18, 34.0, 54.0)
        pose_leg_walk("LegBL_Up", "LegBL_Lo", "PawBL", t + 0.50, 32.0, 50.0)
        pose_leg_walk("LegBR_Up", "LegBR_Lo", "PawBR", t + 0.68, 32.0, 50.0)
        set_loc_w("DragonRoot", s * 0.03, -c * 0.05, -0.04 + max(0.0, s) * 0.12)
        set_rot("DragonRoot", -4.0 + c * 6.0, s * 2.5, s * 4.0)
        set_rot("Chest", -6.0 + math.sin(ph - 0.3) * 6.0, 0.0, math.sin(ph - 0.4) * 7.0)
        set_rot("Neck1", -4.0 + math.sin(ph - 0.8) * 5.0, 0.0, math.sin(ph - 0.9) * 6.0)
        set_rot("Head", 2.0 - c * 4.0, 0.0, -math.sin(ph - 0.9) * 10.0)
        set_rot("Jaw", -(16.0 + abs(s) * 10.0), 0.0, 0.0)
        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            lag = 0.4 + idx * 0.60
            set_rot(bn, math.sin(ph - lag) * (4.0 + idx * 1.4), 0.0, math.sin(ph - lag) * (7.0 + idx * 3.5))
        pose_wings_spread(flare=0.85, beat=math.sin(ph * 2.0) * 0.35)
        pose_shiro(aim_up=-4.0, draw_t=0.30, sway_z=-s * 4.0, lean_x=11.0, cloak_lift=48.0, cloak_wave=math.sin(ph * 2.0) * 9.0)

    def anim_fly(t):
        ph = t * math.tau
        beat = math.sin(ph)
        # Dramatic sweeping bat-dragon wingstrokes + buoyant serpentine body glide!
        set_loc_w("DragonRoot", 0.0, 0.0, 0.38 - beat * 0.12)
        set_rot("DragonRoot", -4.0 + beat * 4.5, math.sin(ph - 0.4) * 2.5, math.sin(ph) * 2.5)
        set_rot("Chest", 2.0 + math.sin(ph - 0.4) * 4.0, 0.0, math.sin(ph - 0.5) * 4.0)
        set_rot("Neck1", 4.0 + math.sin(ph - 0.8) * 3.0, 0.0, math.sin(ph - 0.9) * 4.0)
        set_rot("Neck2", -4.0 + math.sin(ph - 1.3) * 2.5, 0.0, math.sin(ph - 1.4) * 3.0)
        set_rot("Head", 2.0 - math.sin(ph - 1.5) * 3.5, 0.0, -math.sin(ph - 0.8) * 7.0)
        set_rot("Jaw", -(10.0 + abs(beat) * 6.0), 0.0, 0.0)
        set_rot("WhiskerL", -4.0 + math.sin(ph * 2.0) * 5.0, 0.0, 42.0 + math.sin(ph * 2.0 - 0.5) * 7.0)
        set_rot("WhiskerR", 4.0 - math.sin(ph * 2.0) * 5.0, 0.0, -42.0 - math.sin(ph * 2.0 - 0.5) * 7.0)
        pose_wings_spread(flare=1.15, beat=beat * 1.15)
        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            lag = idx * 0.72
            set_rot(bn, (-2.0, -4.0, -10.0, -16.0, -16.0, -10.0)[idx] + math.sin(ph - lag) * (3.0 + idx * 1.2), 0.0, math.sin(ph - lag) * (7.0 + idx * 3.5))
        for s_s, bu, bl, bp in ((1.0, "LegFL_Up", "LegFL_Lo", "PawFL"), (-1.0, "LegFR_Up", "LegFR_Lo", "PawFR")):
            set_rot(bu, 64.0 + beat * 4.0, 0.0, -s_s * 22.0)
            set_rot(bl, 56.0, 0.0, 0.0)
            set_rot(bp, 26.0, 0.0, 0.0)
        for s_s, bu, bl, bp in ((1.0, "LegBL_Up", "LegBL_Lo", "PawBL"), (-1.0, "LegBR_Up", "LegBR_Lo", "PawBR")):
            set_rot(bu, 68.0 + beat * 4.0, 0.0, -s_s * 18.0)
            set_rot(bl, 48.0, 0.0, 0.0)
            set_rot(bp, 24.0, 0.0, 0.0)
        pose_shiro(aim_up=-5.0, draw_t=0.34, sway_z=-beat * 2.5, lean_x=12.0, cloak_lift=58.0, cloak_wave=math.sin(ph * 2.0) * 10.0)

    def anim_attack_bite(t):
        if t < 0.34:
            k = ease_in_out_cubic(t / 0.34)
            coil, ly, jaw, beat = 24.0 * k, 0.24 * k, -42.0 * k, -0.7 * k
        elif t < 0.56:
            k = ease_out_cubic((t - 0.34) / 0.22)
            coil, ly, jaw, beat = 24.0 - 62.0 * k, 0.24 - 0.64 * k, -42.0 * (1.0 - clamp01(k * 1.5)) - 4.0, -0.7 + 1.5 * k
        else:
            k = smootherstep((t - 0.56) / 0.44)
            coil, ly, jaw, beat = -38.0 * (1.0 - k), -0.40 * (1.0 - k), -4.0, 0.8 * (1.0 - k)
        set_loc_w("DragonRoot", 0.0, ly * 0.42, 0.04 * (1.0 - abs(ly)))
        set_rot("DragonRoot", coil * 0.14, 0.0, math.sin(t * math.tau) * 3.0)
        set_rot("Chest", coil * 0.36, 0.0, math.sin(t * math.tau) * 5.0)
        set_rot("Neck1", coil * 0.50, 0.0, 0.0)
        set_rot("Neck2", coil * 0.42, 0.0, 0.0)
        set_rot("Neck3", coil * 0.32, 0.0, 0.0)
        set_rot("Head", -coil * 0.34, 0.0, 0.0)
        set_rot("Jaw", jaw, 0.0, 0.0)
        pose_wings_spread(flare=1.1, beat=beat)
        for bu, bl, bp in (("LegFL_Up", "LegFL_Lo", "PawFL"), ("LegFR_Up", "LegFR_Lo", "PawFR"), ("LegBL_Up", "LegBL_Lo", "PawBL"), ("LegBR_Up", "LegBR_Lo", "PawBR")):
            pose_leg_planted(bu, bl, bp, 0.0)
        pose_shiro(draw_t=0.25, lean_x=coil * 0.14, cloak_lift=30.0, cloak_wave=math.sin(t * math.tau) * 10.0)

    def anim_attack_claw(t):
        if t < 0.28:
            k = ease_in_out_cubic(t / 0.28)
            rear, slash = k, -k
        elif t < 0.62:
            k = ease_out_cubic((t - 0.28) / 0.34)
            rear, slash = 1.0 - 0.2 * k, -1.0 + 2.2 * k
        else:
            k = smootherstep((t - 0.62) / 0.38)
            rear, slash = 0.8 * (1.0 - k), 1.2 * (1.0 - k)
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
        pose_wings_spread(flare=1.2, beat=-0.6 * rear + 0.9 * max(0.0, slash))
        pose_shiro(draw_t=0.4 * rear, sway_z=-slash * 5.0, lean_x=8.0 * rear, cloak_lift=34.0, cloak_wave=slash * 10.0)

    def anim_cast_slam(t):
        s = smootherstep(math.sin(t * math.pi))
        set_loc_w("DragonRoot", 0.0, -0.18 * s, 0.22 * s)
        set_rot("DragonRoot", 14.0 * s, 0.0, 0.0)
        set_rot("Chest", 18.0 * s, 0.0, 0.0)
        set_rot("Neck1", -18.0 * s, 0.0, 0.0)
        set_rot("Head", 14.0 * s, 0.0, 0.0)
        set_rot("Jaw", -48.0 * s, 0.0, 0.0)
        pose_wings_spread(flare=1.25, beat=0.7 * s)
        pose_shiro(aim_up=18.0 * s, draw_t=0.5 * s, cloak_lift=48.0, cloak_wave=s * 12.0)

    def anim_cast_arrows(t):
        s = smootherstep(math.sin(t * math.pi))
        draw_t = ease_out_cubic(t / 0.5) if t < 0.5 else max(0.0, 1.0 - (t - 0.5) / 0.25)
        set_loc_w("DragonRoot", 0.0, 0.0, 0.06 * s)
        set_rot("Neck1", 10.0 * s, 0.0, 0.0)
        set_rot("Jaw", -24.0 * s, 0.0, 0.0)
        pose_wings_spread(flare=0.95, beat=0.25 * s)
        set_loc_w("RiderMount", 0.0, 0.0, 0.12 * s)
        pose_shiro(aim_up=46.0 * s, draw_t=draw_t, cloak_lift=32.0, cloak_wave=s * 12.0)

    def anim_cast_roar(t):
        s = smootherstep(math.sin(t * math.pi))
        ph = t * math.tau
        set_loc_w("DragonRoot", 0.0, 0.0, 0.56 * s)
        set_rot("DragonRoot", 18.0 * s, math.sin(ph) * 2.5 * s, math.sin(ph) * 4.0 * s)
        set_rot("Chest", 14.0 * s, 0.0, 0.0)
        set_rot("Neck1", 14.0 * s, 0.0, 0.0)
        set_rot("Head", 12.0 * s, 0.0, 0.0)
        set_rot("Jaw", -50.0 * s, 0.0, 0.0)
        pose_wings_spread(flare=1.35, beat=math.sin(ph * 2.0) * 0.5 * s + 0.4 * s)
        for s_s, bu, bl, bp in ((1.0, "LegFL_Up", "LegFL_Lo", "PawFL"), (-1.0, "LegFR_Up", "LegFR_Lo", "PawFR")):
            set_rot(bu, -26.0 * s, 0.0, -s_s * 18.0 * s)
            set_rot(bl, 46.0 * s, 0.0, 0.0)
        pose_shiro(aim_up=22.0 * s, draw_t=0.5 * s, lean_x=-10.0 * s, cloak_lift=54.0, cloak_wave=math.sin(ph) * 12.0)

    def anim_death(t):
        drop = smootherstep(min(1.0, t / 0.72))
        set_loc_w("DragonRoot", 0.0, 0.0, -0.64 * drop)
        set_rot("DragonRoot", -12.0 * drop, 22.0 * drop, 8.0 * drop)
        set_rot("Chest", -18.0 * drop, 0.0, 14.0 * drop)
        set_rot("Neck1", -24.0 * drop, 0.0, 16.0 * drop)
        set_rot("Neck2", -20.0 * drop, 0.0, 14.0 * drop)
        set_rot("Head", -16.0 * drop, 0.0, 0.0)
        set_rot("Jaw", -20.0 * drop, 0.0, 0.0)
        pose_wings_spread(flare=0.45, beat=-0.85 * drop)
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
    verify_glb(OUT_SHIRO, ["Kansai_Dragon", "Shiro_Rider"], ["Idle", "Walk", "Run", "Fly", "Attack", "Attack2", "CastSlam", "CastDevour", "CastSummon", "Death"], (8000, 28000))


# ==============================================================================
# 5. MODEL 2: DEMON SUUIBA — BLOOD-FANGED APEX PREDATOR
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


def build_suuiba():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = _make_suuiba_materials()

    # Hunched Feral Digitigrade Predator Rig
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
        ca, sa = math.cos(th), math.sin(th)
        rib = 0.09 * math.sin(th * 6.0) * (1.0 - abs(u - 0.55))
        lat = 0.20 * abs(ca) * math.exp(-((u - 0.72) / 0.15) ** 2)
        return 1.0 + rib + lat, 0.0, 0.0

    mb.add_sculpted_tube([p for p, _ in torso_cr], [r for _, r in torso_cr], [r * 0.72 for _, r in torso_cr], tw, mats["sinew"], n_seg=26, profile_fn=suuiba_torso_prof)

    # Exposed Flayed Pectoral Muscle Swirls & Spiked Ossified Sternum Crest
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

    # Heavy Jagged Brow Plates + Blazing Blood Eyes + Twin Huge Curved Jagged Obsidian Horns + Bat-Oni Ears + Mane Spikes
    for s in (-1.0, 1.0):
        mb.add_sharp_blade([
            (Vector((s * 0.03, -0.58, 1.89)), 0.024),
            (Vector((s * 0.09, -0.48, 1.92)), 0.030),
            (Vector((s * 0.14, -0.36, 1.95)), 0.005),
        ], mats["obsidian_bone"], {"Head": 1.0}, thick_ratio=0.4, samples_per_seg=2)
        mb.add_ellipsoid((s * 0.068, -0.52, 1.87), 0.020, 0.028, 0.014, {"Head": 1.0}, mats["eye"], n_seg=12, n_rings=6, rot_euler=(0.0, 0.0, -s * 0.32))
        # Swept-back massive jagged obsidian horns + secondary lower temple horns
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
        # Pointed Bat-Oni Ears
        mb.add_sharp_blade([
            (Vector((s * 0.09, -0.38, 1.88)), 0.034),
            (Vector((s * 0.20, -0.30, 1.95)), 0.024),
            (Vector((s * 0.30, -0.18, 2.06)), 0.003),
        ], mats["sinew"], {"Head": 1.0}, thick_ratio=0.3, samples_per_seg=2)
        # Upper razor fangs (5 per side)
        for fy, fl in ((-0.66, 0.056), (-0.61, 0.042), (-0.56, 0.034), (-0.51, 0.028)):
            mb.add_smooth_strand([(Vector((s * 0.048, fy, 1.80)), 0.010), (Vector((s * 0.048, fy - 0.006, 1.80 - fl)), 0.002)], mats["fang"], {"Head": 1.0}, segs=8, samples_per_seg=2)
        # Organic curved swept-back jagged mane spikes
        for mi in range(5):
            mz = 1.84 + mi * 0.032
            spread = 0.08 + mi * 0.025
            drop = -0.14 + mi * 0.045
            mb.add_sharp_blade([
                (Vector((s * 0.07, -0.34, mz)), 0.028),
                (Vector((s * (0.14 + mi * 0.015), -0.18, mz + drop * 0.4)), 0.018),
                (Vector((s * (0.16 + spread * 0.6), -0.02, mz + drop)), 0.003),
            ], mats["obsidian_bone"], {"Head": 0.75, "Neck": 0.25}, thick_ratio=0.35, samples_per_seg=2)

    # Articulated Snarling Lower Jaw + Lower Tusks + Glowing Throat
    jaw_d = catmull_rom([(Vector((0.0, -0.38, 1.78)), 0.085), (Vector((0.0, -0.52, 1.74)), 0.068), (Vector((0.0, -0.65, 1.74)), 0.042)], samples_per_seg=3)
    mb.add_sculpted_tube([p for p, _ in jaw_d], [r for _, r in jaw_d], [r * 0.55 for _, r in jaw_d], [{"Jaw": 1.0}] * len(jaw_d), mats["sinew"], n_seg=16)
    mb.add_ellipsoid((0.0, -0.50, 1.77), 0.045, 0.11, 0.025, {"Jaw": 1.0}, mats["throat"], n_seg=12, n_rings=6)
    for s in (-1.0, 1.0):
        for fy, fl in ((-0.62, 0.048), (-0.56, 0.034), (-0.50, 0.026)):
            mb.add_smooth_strand([(Vector((s * 0.042, fy, 1.76)), 0.009), (Vector((s * 0.042, fy - 0.006, 1.76 + fl)), 0.002)], mats["fang"], {"Jaw": 1.0}, segs=8, samples_per_seg=2)

    # 3. Massive Sinewy Arms + Forward-Arcing Curved Blood-Steel Scythe Claws + 4-Clawed Hands
    for side, sx in (("L", 1.0), ("R", -1.0)):
        sh, elb, wri = Vector((sx * 0.28, -0.16, 1.64)), Vector((sx * 0.44, -0.14, 1.28)), Vector((sx * 0.46, -0.34, 0.90))
        mb.add_ellipsoid(sh, 0.088, 0.095, 0.085, {f"Shoulder{side}": 0.6, f"UpperArm{side}": 0.4}, mats["sinew"], n_seg=16, n_rings=10)
        mb.add_sharp_blade([(sh + Vector((sx * 0.04, 0.0, 0.04)), 0.040), (sh + Vector((sx * 0.20, 0.08, 0.20)), 0.004)], mats["obsidian_bone"], {f"Shoulder{side}": 0.5, f"UpperArm{side}": 0.5}, thick_ratio=0.4, samples_per_seg=2)
        ua_d = catmull_rom([(sh, 0.084), (sh.lerp(elb, 0.5), 0.072), (elb, 0.062)], samples_per_seg=3)
        mb.add_sculpted_tube([p for p, _ in ua_d], [r for _, r in ua_d], [r * 1.03 for _, r in ua_d], [{f"UpperArm{side}": 1.0 - (i / max(1, len(ua_d) - 1)) * 0.4, f"Forearm{side}": (i / max(1, len(ua_d) - 1)) * 0.4} for i in range(len(ua_d))], mats["sinew"], n_seg=18)
        fa_d = catmull_rom([(elb, 0.062), (elb.lerp(wri, 0.5), 0.068), (wri, 0.045)], samples_per_seg=3)
        mb.add_sculpted_tube([p for p, _ in fa_d], [r for _, r in fa_d], [r * 1.05 for _, r in fa_d], [{f"Forearm{side}": 0.85, f"Hand{side}": 0.15} for _ in range(len(fa_d))], mats["sinew"], n_seg=18)

        # Curved Crescent Blood-Steel Forearm Scythe-Claws sweeping forward & outward from gauntlet!
        mb.add_sharp_blade([
            (elb + Vector((sx * 0.04, 0.02, 0.04)), 0.036),
            (elb.lerp(wri, 0.55) + Vector((sx * 0.09, -0.08, -0.02)), 0.056),
            (wri + Vector((sx * 0.10, -0.26, -0.10)), 0.046),
            (wri + Vector((sx * 0.04, -0.46, -0.14)), 0.004),
        ], mats["blood_steel"], {f"Forearm{side}": 0.4, f"Blade{side}": 0.6}, thick_ratio=0.22, samples_per_seg=3)

        # Gnarled 4-Clawed Hand
        hp = wri + Vector((0.0, -0.08, -0.09))
        mb.add_ellipsoid(hp, 0.044, 0.050, 0.065, {f"Hand{side}": 1.0}, mats["sinew"], n_seg=14, n_rings=8)
        for fi in range(4):
            ang = (fi - 1.5) * 0.24
            c0 = hp + Vector((sx * 0.01, math.sin(ang) * 0.03 - 0.03, -0.05))
            c1 = c0 + Vector((-sx * 0.02, -0.07, -0.08))
            c2 = c1 + Vector((-sx * 0.03, -0.10, -0.06))
            mb.add_smooth_strand([(c0, 0.012), (c1, 0.008), (c2, 0.002)], mats["blood_steel"], {f"Hand{side}": 1.0}, segs=8, samples_per_seg=2)

    # 4. Digitigrade Predatory Legs (Z = 0.00!) with Angular Horned Knee-Armor (no round balls!)
    for side, sx in (("L", 1.0), ("R", -1.0)):
        hip, knee, hock, foot = Vector((sx * 0.16, 0.08, 1.02)), Vector((sx * 0.24, -0.14, 0.62)), Vector((sx * 0.24, 0.14, 0.28)), Vector((sx * 0.25, -0.06, 0.05))
        th_d = catmull_rom([(hip, 0.118), (hip.lerp(knee, 0.5), 0.112), (knee, 0.076)], samples_per_seg=3)
        mb.add_sculpted_tube([p for p, _ in th_d], [r for _, r in th_d], [r * 1.06 for _, r in th_d], [{f"Thigh{side}": 0.8, "Pelvis": 0.2} for _ in th_d], mats["sinew"], n_seg=18)
        # Angular curved obsidian knee-armor plate + upward horn blade
        mb.add_curved_armor_shell(knee + Vector((0, -0.03, 0.02)), (0.2, 0, 0), 0.065, 0.065, 0.052, 0.052, 0.15, -145.0, -35.0, 0.022, mats["obsidian_bone"], {f"Thigh{side}": 0.5, f"Shin{side}": 0.5}, n_u=6, n_v=3, lamellar_ribs=2, rib_depth=0.005)
        mb.add_sharp_blade([(knee + Vector((0, -0.07, 0.06)), 0.026), (knee + Vector((sx * 0.04, -0.10, 0.22)), 0.003)], mats["obsidian_bone"], {f"Thigh{side}": 0.5, f"Shin{side}": 0.5}, thick_ratio=0.4, samples_per_seg=2)
        sh_d = catmull_rom([(knee, 0.074), (knee.lerp(hock, 0.5), 0.068), (hock, 0.048)], samples_per_seg=3)
        mb.add_sculpted_tube([p for p, _ in sh_d], [r for _, r in sh_d], [r * 1.06 for _, r in sh_d], [{f"Shin{side}": 1.0} for _ in sh_d], mats["sinew"], n_seg=18)
        mb.add_sculpted_tube([hock, hock.lerp(foot, 0.5), foot], [0.046, 0.050, 0.052], [0.050, 0.046, 0.042], [{f"Foot{side}": 0.7, f"Shin{side}": 0.3}, {f"Foot{side}": 1.0}, {f"Foot{side}": 1.0}], mats["sinew"], n_seg=14)
        for ti, tx in enumerate((-0.042, 0.0, 0.042)):
            t0 = foot + Vector((tx, -0.04, -0.01))
            t1 = t0 + Vector((tx * 0.2, -0.13, -0.038))
            mb.add_smooth_strand([(t0, 0.018), (t0.lerp(t1, 0.55) + Vector((0, 0, 0.015)), 0.012), (t1, 0.002)], mats["obsidian_bone"], {f"Foot{side}": 1.0}, segs=8, samples_per_seg=2)

    # 5. Tattered War-Cloth Loincloth + Spiked Bone Belt + Skull Trophy (clean outside hip)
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

    # 6. Animations (Idle, Walk, Run, Leap, Attack, Death)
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
# 6. MODEL 3: DEMON JOROGUMO — NIGHTMARE SPIDER-DEMONESS
# ==============================================================================

def _make_jorogumo_materials():
    u, v = build_uv_grid(TEX_SIZE)
    ns = fbm2d(u, v, octaves=4, freq=8.0, seed=41.3)
    porc_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    porc_rgb[..., 0] = 0.82 + 0.05 * ns
    porc_rgb[..., 1] = 0.78 + 0.04 * ns
    porc_rgb[..., 2] = 0.79 + 0.05 * ns

    weave = (np.sin(u * 260.0) * np.cos(v * 260.0)) * 0.5 + 0.5
    gx, gy = (u * 8.0) % 1.0 - 0.5, (v * 8.0) % 1.0 - 0.5
    rad = np.sqrt(gx * gx + gy * gy)
    ang = np.arctan2(gy, gx)
    web_ring = np.exp(-((rad - 0.36) ** 2) / 0.0014) * 0.75 + np.exp(-((np.abs(np.sin(ang * 4.0))) / 0.08) ** 2) * 0.35
    kim_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    kim_rgb[..., 0] = np.clip(0.18 + 0.16 * ns + 0.52 * web_ring, 0, 1)
    kim_rgb[..., 1] = np.clip(0.02 + 0.02 * ns + 0.34 * web_ring, 0, 1)
    kim_rgb[..., 2] = np.clip(0.04 + 0.03 * ns + 0.08 * web_ring, 0, 1)
    kim_rgb *= (0.86 + 0.14 * weave)[..., None]

    # Glossy Obsidian Chitin with Glowing Blood-Crimson Hourglass Sigil!
    ch_n = fbm2d(u, v, octaves=5, freq=10.0, seed=45.5)
    plate = np.sin(v * math.pi * 10.0) * 0.5 + 0.5
    du = np.minimum(np.abs(u - 0.5), 1.0 - np.abs(u - 0.5))
    hg = np.exp(-(du * du) / (0.002 + 0.012 * ((v - 0.5) ** 2))) * np.exp(-((v - 0.5) ** 2) / 0.09)
    ch_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    ch_rgb[..., 0] = np.clip(0.03 + 0.04 * ch_n + 0.78 * hg, 0, 1)
    ch_rgb[..., 1] = np.clip(0.025 + 0.02 * ch_n + 0.04 * hg, 0, 1)
    ch_rgb[..., 2] = np.clip(0.04 + 0.03 * ch_n + 0.04 * hg, 0, 1)
    ch_em = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    ch_em[..., 0] = 0.85 * hg

    return {
        "porcelain": make_pbr_tex_mat("Joro_Porcelain", porc_rgb, ns * 0.1, 0.38 + 0.08 * ns, normal_strength=0.5),
        "kimono": make_pbr_tex_mat("Joro_Kimono", kim_rgb, weave * 0.3 + web_ring * 0.5, 0.42 - 0.15 * web_ring, normal_strength=1.15),
        "chitin": make_pbr_tex_mat("Joro_Chitin", ch_rgb, plate * 0.5 + ch_n * 0.35, 0.15 + 0.12 * ch_n, metallic=0.25, normal_strength=1.45, emission_rgb=ch_em, emission_strength=1.4, coat=0.45),
        "obi": make_solid_mat("Joro_Obi", (0.035, 0.03, 0.045, 1.0), rough=0.30, metal=0.15),
        "hair": make_solid_mat("Joro_Hair", (0.02, 0.02, 0.028, 1.0), rough=0.26, metal=0.12),
        "gold": make_solid_mat("Joro_Gold", (0.90, 0.66, 0.18, 1.0), rough=0.22, metal=0.88),
        "eye": make_solid_mat("Joro_Eye", (1.0, 0.08, 0.05, 1.0), rough=0.06, emissive=(1.0, 0.10, 0.04), em_str=3.5),
        "violet": make_solid_mat("Joro_Violet", (0.58, 0.18, 0.95, 1.0), rough=0.18, emissive=(0.68, 0.25, 1.0), em_str=2.2),
        "wood": make_solid_mat("Joro_Wood", (0.14, 0.06, 0.04, 1.0), rough=0.32),
        "parch": make_solid_mat("Joro_Parch", (0.76, 0.70, 0.60, 1.0), rough=0.52),
    }


def build_jorogumo():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = _make_jorogumo_materials()

    bones = [
        ("Root", None, (0, 0, 0), (0, 0, 0.25)),
        ("Pelvis", "Root", (0, 0.02, 0.92), (0, 0.02, 1.04)),
        ("Spine", "Pelvis", (0, 0.01, 0.96), (0, 0.00, 1.24)),
        ("Chest", "Spine", (0, 0.00, 1.24), (0, -0.02, 1.48)),
        ("Neck", "Chest", (0, -0.02, 1.48), (0, -0.04, 1.60)),
        ("Head", "Neck", (0, -0.04, 1.60), (0, -0.05, 1.86)),
        ("ShoulderL", "Chest", (0.08, 0.00, 1.42), (0.18, 0.00, 1.40)),
        ("UpperArmL", "ShoulderL", (0.18, 0.00, 1.40), (0.28, -0.04, 1.16)),
        ("ForearmL", "UpperArmL", (0.28, -0.04, 1.16), (0.20, -0.22, 1.26)),
        ("HandL", "ForearmL", (0.20, -0.22, 1.26), (0.18, -0.32, 1.32)),
        ("ShoulderR", "Chest", (-0.08, 0.00, 1.42), (-0.18, 0.00, 1.40)),
        ("UpperArmR", "ShoulderR", (-0.18, 0.00, 1.40), (-0.28, -0.05, 1.15)),
        ("ForearmR", "UpperArmR", (-0.28, -0.05, 1.15), (-0.14, -0.24, 1.06)),
        ("HandR", "ForearmR", (-0.14, -0.24, 1.06), (-0.05, -0.30, 1.04)),
        ("SkirtFront", "Pelvis", (0, -0.08, 0.88), (0, -0.14, 0.25)),
        ("SkirtBack", "Pelvis", (0, 0.12, 0.88), (0, 0.24, 0.22)),
        ("Abdomen1", "Pelvis", (0, 0.14, 0.90), (0, 0.62, 1.10)),
        ("Abdomen2", "Abdomen1", (0, 0.62, 1.10), (0, 1.16, 1.20)),
        ("SpLeg_TopL", "Chest", (0.16, 0.14, 1.34), (0.62, 0.30, 2.04)),
        ("SpLeg_TopL_Mid", "SpLeg_TopL", (0.62, 0.30, 2.04), (0.24, -0.04, 2.42)),
        ("SpLeg_TopL_Low", "SpLeg_TopL_Mid", (0.24, -0.04, 2.42), (-0.18, -0.48, 1.88)),
        ("SpLeg_TopR", "Chest", (-0.16, 0.14, 1.34), (-0.62, 0.30, 2.04)),
        ("SpLeg_TopR_Mid", "SpLeg_TopR", (-0.62, 0.30, 2.04), (-0.24, -0.04, 2.42)),
        ("SpLeg_TopR_Low", "SpLeg_TopR_Mid", (-0.24, -0.04, 2.42), (0.18, -0.48, 1.88)),
    ]
    leg_layouts = [
        ("SpLeg_L1", (0.14, -0.04, 0.86), (0.56, -0.46, 1.32), (0.92, -0.74, 0.74), (1.02, -0.84, 0.00)),
        ("SpLeg_L2", (0.18, 0.10, 0.84),  (0.72, 0.04, 1.28),  (1.14, 0.02, 0.68),  (1.26, 0.02, 0.00)),
        ("SpLeg_L3", (0.16, 0.24, 0.82),  (0.60, 0.60, 1.24),  (0.96, 0.88, 0.64),  (1.06, 1.00, 0.00)),
        ("SpLeg_R1", (-0.14, -0.04, 0.86), (-0.56, -0.46, 1.32), (-0.92, -0.74, 0.74), (-1.02, -0.84, 0.00)),
        ("SpLeg_R2", (-0.18, 0.10, 0.84),  (-0.72, 0.04, 1.28),  (-1.14, 0.02, 0.68),  (-1.26, 0.02, 0.00)),
        ("SpLeg_R3", (-0.16, 0.24, 0.82),  (-0.60, 0.60, 1.24),  (-0.96, 0.88, 0.64),  (-1.06, 1.00, 0.00)),
    ]
    for lname, hip, knee, shin, tip in leg_layouts:
        bones.append((lname, "Pelvis", hip, knee))
        bones.append((f"{lname}_Mid", lname, knee, shin))
        bones.append((f"{lname}_Low", f"{lname}_Mid", shin, tip))

    arm = create_armature("Jorogumo", bones)
    all_bones = [b[0] for b in bones]

    # MESH 1: Jorogumo_Body (Horned Pale-Porcelain Demoness + Razor Clawed Hands)
    mb = RiggedMeshBuilder("Jorogumo_Body")
    obi_r = []
    for z, rx, ry, w in ((0.84, 0.135, 0.105, {"Pelvis": 0.8, "Spine": 0.2}), (0.96, 0.115, 0.092, {"Pelvis": 0.3, "Spine": 0.7}), (1.08, 0.110, 0.090, {"Spine": 0.8, "Chest": 0.2})):
        obi_r.append(([Vector((math.cos((s / 18) * math.tau) * rx, math.sin((s / 18) * math.tau) * ry, z)) for s in range(18)], w))
    mb.add_loft(obi_r, mats["obi"], cap_start=True, cap_end=False)

    kim_r = []
    for z, rx, ry, w in ((1.08, 0.115, 0.092, {"Spine": 0.6, "Chest": 0.4}), (1.24, 0.155, 0.120, {"Chest": 1.0}), (1.38, 0.172, 0.118, {"Chest": 0.9, "Neck": 0.1})):
        pts = []
        for s in range(18):
            th = (s / 18) * math.tau
            z_off = -0.075 * (-math.sin(th)) if (z > 1.30 and math.sin(th) < -0.25) else 0.0
            bust = 0.025 * max(0.0, -math.sin(th)) * math.exp(-((z - 1.30) ** 2) / 0.004)
            pts.append(Vector((math.cos(th) * rx, math.sin(th) * (ry + bust), z + z_off)))
        kim_r.append((pts, w))
    mb.add_loft(kim_r, mats["kimono"], cap_start=False, cap_end=True)

    mb.add_ellipsoid((0.0, 0.14, 1.02), 0.15, 0.06, 0.08, {"Pelvis": 0.4, "Spine": 0.6}, mats["obi"], n_seg=12, n_rings=6)
    # Off-shoulder folded dark kimono collar framing collarbones + proper short slender neck!
    for side in (-1.0, 1.0):
        mb.add_smooth_strand([
            (Vector((0.0, -0.115, 1.28)), 0.022),
            (Vector((side * 0.10, -0.110, 1.37)), 0.022),
            (Vector((side * 0.17, -0.04, 1.44)), 0.020),
            (Vector((side * 0.14,  0.07, 1.46)), 0.020),
            (Vector((0.0, 0.10, 1.46)), 0.020),
        ], mats["obi"], {"Chest": 1.0}, segs=8, samples_per_seg=2)
    mb.add_sculpted_tube([Vector((0, -0.03, 1.38)), Vector((0, -0.038, 1.48)), Vector((0, -0.046, 1.56))], [0.052, 0.040, 0.038], [0.048, 0.038, 0.038], [{"Chest": 0.7, "Neck": 0.3}, {"Neck": 0.85, "Chest": 0.15}, {"Head": 1.0}], mats["porcelain"], n_seg=14)

    # Sharp gaunt pale-porcelain demoness skull/face (seated cleanly at Z = 1.62!)
    def joro_face(lx, ly, lz, u_frac, th):
        if ly < 0:
            if u_frac < 0.32:
                t = (0.32 - u_frac) / 0.32
                lx *= (1.0 - 0.44 * t)
            if 0.35 < u_frac < 0.58 and abs(lx) > 0.03:
                ly -= 0.016
            if 0.34 < u_frac < 0.60 and abs(math.cos(th)) < 0.22:
                ly -= 0.024 * math.sin(((u_frac - 0.34) / 0.26) * math.pi)
        return lx, ly, lz

    mb.add_ellipsoid((0.0, -0.052, 1.635), 0.084, 0.102, 0.116, {"Head": 1.0}, mats["porcelain"], n_seg=20, n_rings=14, deform_fn=joro_face)
    for s in (-1.0, 1.0):
        # Piercing Narrow Wicked Crimson Eyes + Dark Brow
        mb.add_ellipsoid((s * 0.033, -0.150, 1.644), 0.019, 0.012, 0.008, {"Head": 1.0}, mats["eye"], n_seg=10, n_rings=5, rot_euler=(0, s * -0.18, s * 0.28))
        mb.add_sharp_blade([(Vector((s * 0.012, -0.154, 1.660)), 0.009), (Vector((s * 0.062, -0.138, 1.674)), 0.002)], mats["hair"], {"Head": 1.0}, thick_ratio=0.5, samples_per_seg=1)
        # Wicked Curved Black-Lacquer Oni-Spider Horns!
        mb.add_smooth_strand([
            (Vector((s * 0.052, -0.10, 1.71)), 0.026),
            (Vector((s * 0.105, -0.07, 1.84)), 0.018),
            (Vector((s * 0.130, -0.02, 1.97)), 0.009),
            (Vector((s * 0.105,  0.04, 2.06)), 0.002),
        ], mats["chitin"], {"Head": 1.0}, segs=9, samples_per_seg=2)

    # Dark Sinister Mouth & Fangs
    mb.add_ellipsoid((0.0, -0.154, 1.585), 0.024, 0.009, 0.008, {"Head": 1.0}, mats["chitin"], n_seg=8, n_rings=4)
    for s in (-1.0, 1.0):
        mb.add_smooth_strand([(Vector((s * 0.015, -0.158, 1.588)), 0.004), (Vector((s * 0.015, -0.160, 1.572)), 0.001)], mats["porcelain"], {"Head": 1.0}, segs=4, samples_per_seg=1)

    # Lush Jet-Black Coiffure + Sweeping Hime-Cut Bangs & Cheek Locks Framing Face + Razor Hairpin Blades
    mb.add_ellipsoid((0.0, -0.022, 1.685), 0.102, 0.108, 0.106, {"Head": 1.0}, mats["hair"], n_seg=16, n_rings=9)
    mb.add_ellipsoid((0.0, 0.015, 1.815), 0.076, 0.072, 0.068, {"Head": 1.0}, mats["hair"], n_seg=14, n_rings=8)
    for s in (-1.0, 1.0):
        mb.add_ellipsoid((s * 0.088, -0.036, 1.695), 0.052, 0.068, 0.062, {"Head": 1.0}, mats["hair"], n_seg=12, n_rings=7)
        # Sweeping front-side hime-cut bangs framing cheeks & jawline!
        mb.add_smooth_strand([
            (Vector((s * 0.03, -0.11, 1.74)), 0.026),
            (Vector((s * 0.075, -0.125, 1.65)), 0.022),
            (Vector((s * 0.082, -0.11, 1.52)), 0.016),
            (Vector((s * 0.075, -0.08, 1.38)), 0.004),
        ], mats["hair"], lambda u: [("Head", max(0.0, 1.0 - u)), ("Chest", min(1.0, u))], segs=8, samples_per_seg=2, squash_z=0.65)
    for p0, p1 in ((Vector((-0.18, -0.01, 1.67)), Vector((0.20, 0.03, 1.81))), (Vector((0.18, -0.02, 1.66)), Vector((-0.20, 0.04, 1.82)))):
        mb.add_sharp_blade([(p0, 0.008), (p1, 0.003)], mats["gold"], {"Head": 1.0}, thick_ratio=0.4, samples_per_seg=1)
    for lx in (-0.08, -0.04, 0.0, 0.04, 0.08):
        mb.add_smooth_strand([
            (Vector((lx, 0.05, 1.69)), 0.026),
            (Vector((lx * 1.2, 0.10, 1.45)), 0.018),
            (Vector((lx * 1.4, 0.14, 1.15)), 0.004),
        ], mats["hair"], lambda u: [("Head", max(0.0, 1.0 - u)), ("Chest", min(1.0, u))], segs=7, samples_per_seg=2)

    # Furisode Sleeves + Razor-Clawed Pale Spider Hands
    for st, sx, shp, elp, wrp, hnp in (
        ("L", 1.0, Vector((0.16, 0, 1.40)), Vector((0.28, -0.04, 1.16)), Vector((0.20, -0.22, 1.26)), Vector((0.18, -0.32, 1.32))),
        ("R", -1.0, Vector((-0.16, 0, 1.40)), Vector((-0.28, -0.05, 1.15)), Vector((-0.14, -0.24, 1.06)), Vector((-0.05, -0.30, 1.04))),
    ):
        mb.add_sculpted_tube(
            [shp, shp.lerp(elp, 0.5) + Vector((sx * 0.02, 0.02, -0.05)), elp + Vector((0, 0.03, -0.08)), elp.lerp(wrp, 0.5) + Vector((0, 0.02, -0.06)), wrp],
            [0.056, 0.088, 0.115, 0.090, 0.052], [0.060, 0.096, 0.132, 0.102, 0.056],
            [{f"UpperArm{st}": 0.9, "Chest": 0.1}, {f"UpperArm{st}": 0.8, f"Forearm{st}": 0.2}, {f"UpperArm{st}": 0.4, f"Forearm{st}": 0.6}, {f"Forearm{st}": 0.9, f"Hand{st}": 0.1}, {f"Forearm{st}": 0.8, f"Hand{st}": 0.2}],
            mats["kimono"], n_seg=12,
        )
        mb.add_sculpted_tube([elp, wrp], [0.034, 0.024], [0.032, 0.022], [{f"Forearm{st}": 0.7, f"UpperArm{st}": 0.3}, {f"Forearm{st}": 0.7, f"Hand{st}": 0.3}], mats["porcelain"], n_seg=8)
        mb.add_ellipsoid(wrp.lerp(hnp, 0.5), 0.024, 0.018, 0.032, {f"Hand{st}": 1.0}, mats["porcelain"], n_seg=8, n_rings=5)
        fdir = (hnp - wrp).normalized()
        for fi in range(4):
            off = (fi - 1.5) * 0.013
            f0 = hnp + Vector((off * sx * 0.5, 0.0, off * 0.6))
            f1 = f0 + fdir * 0.045 + Vector((0, -0.012, -0.010))
            mb.add_smooth_strand([(f0, 0.006), (f1, 0.0015)], mats["chitin"], {f"Hand{st}": 1.0}, segs=5, samples_per_seg=1)

    body_obj = mb.build_object(arm, all_bones)

    # MESH 2: Jorogumo_MaidenSkirt (Dramatic Pleated Web-Brocade Skirt + Shamisen)
    ms = RiggedMeshBuilder("Jorogumo_MaidenSkirt")
    skirt_specs = [
        (0.90, 0.13, 0.105, 0.00, {"Pelvis": 1.0}),
        (0.72, 0.22, 0.185, 0.03, {"Pelvis": 0.5, "SkirtFront": 0.25, "SkirtBack": 0.25}),
        (0.50, 0.31, 0.265, 0.06, {"SkirtFront": 0.5, "SkirtBack": 0.5}),
        (0.25, 0.40, 0.335, 0.10, {"SkirtFront": 0.48, "SkirtBack": 0.52}),
        (0.00, 0.49, 0.410, 0.14, {"SkirtFront": 0.48, "SkirtBack": 0.52}),
    ]
    sk_r = []
    for z, rx, ry, bt, w in skirt_specs:
        pts = []
        for s in range(24):
            th = (s / 24) * math.tau
            pleat = 1.0 + 0.052 * math.sin(th * 8.0 + z * 3.0)
            y_s = bt * (0.4 + 0.6 * max(0.0, math.sin(th)))
            pts.append(Vector((math.cos(th) * rx * pleat, math.sin(th) * ry * pleat + y_s, z)))
        sk_r.append((pts, w))
    ms.add_loft(sk_r, mats["kimono"], cap_start=True, cap_end=True, uv_u_scale=2.0, uv_v_scale=1.5)

    sham_dir = (Vector((0.24, -0.21, 1.48)) - Vector((-0.11, -0.21, 1.00))).normalized()
    sham_rot = (0.12, math.radians(-36.0), 0.0)
    do_c = Vector((-0.09, -0.22, 1.02))
    ms.add_beveled_slab(do_c, 0.20, 0.072, 0.22, sham_rot, {"Chest": 0.4, "Spine": 0.6}, mats["wood"])
    ms.add_beveled_slab(do_c + Vector((0, -0.036, 0)), 0.17, 0.012, 0.19, sham_rot, {"Chest": 0.4, "Spine": 0.6}, mats["parch"])
    ms.add_sculpted_tube([do_c + sham_dir * 0.10, do_c + sham_dir * 0.70], [0.018, 0.016], [0.014, 0.012], [{"Chest": 0.8, "Spine": 0.2}, {"Chest": 1.0}], mats["wood"], n_seg=8)
    skirt_obj = ms.build_object(arm, all_bones)

    # MESH 3: Jorogumo_SpiderParts (4 Extra Spider Eyes + Armored Chitin Abdomen + 8 Razor-Spiked Spider Legs)
    sp = RiggedMeshBuilder("Jorogumo_SpiderParts")
    for s in (-1.0, 1.0):
        sp.add_ellipsoid((s * 0.024, -0.146, 1.688), 0.008, 0.007, 0.010, {"Head": 1.0}, mats["eye"], n_seg=8, n_rings=4)
        sp.add_ellipsoid((s * 0.044, -0.138, 1.704), 0.006, 0.006, 0.008, {"Head": 1.0}, mats["eye"], n_seg=8, n_rings=4)

    sp.add_ellipsoid((0.0, 0.08, 0.85), 0.20, 0.24, 0.15, {"Pelvis": 1.0}, mats["chitin"], n_seg=14, n_rings=8)

    # Segmented Armored Glossy-Obsidian Abdomen with Crimson Hourglass Glow + Dorsal Chitin Blades
    abd_d = catmull_rom([
        (Vector((0.0, 0.18, 0.88)), 0.17),
        (Vector((0.0, 0.34, 0.97)), 0.32),
        (Vector((0.0, 0.54, 1.08)), 0.42),
        (Vector((0.0, 0.76, 1.15)), 0.42),
        (Vector((0.0, 0.96, 1.16)), 0.33),
        (Vector((0.0, 1.12, 1.13)), 0.18),
        (Vector((0.0, 1.20, 1.12)), 0.08),
    ], samples_per_seg=2)
    abd_r = []
    n_ab = len(abd_d)
    for idx, (pos, r) in enumerate(abd_d):
        u = idx / max(1, n_ab - 1)
        ridge = 1.07 if idx % 2 == 1 else 0.94
        w = {"Pelvis": 0.6, "Abdomen1": 0.4} if u < 0.25 else ({"Abdomen1": 0.8, "Abdomen2": 0.2} if u < 0.6 else {"Abdomen2": 1.0})
        pts = [Vector((pos.x + math.cos((s / 24) * math.tau) * r * ridge, pos.y, pos.z + math.sin((s / 24) * math.tau) * r * 0.82 * ridge)) for s in range(24)]
        abd_r.append((pts, w))
    sp.add_loft(abd_r, mats["chitin"], cap_start=True, cap_end=True, uv_u_scale=1.0, uv_v_scale=1.0)

    # Sharp Dorsal & Lateral Abdomen Armor Spikes
    for sy, sz, bw in ((0.40, 1.28, {"Abdomen1": 0.9, "Abdomen2": 0.1}), (0.64, 1.42, {"Abdomen1": 0.4, "Abdomen2": 0.6}), (0.88, 1.44, {"Abdomen2": 1.0})):
        sp.add_sharp_blade([(Vector((0, sy, sz - 0.06)), 0.044), (Vector((0, sy + 0.14, sz + 0.15)), 0.004)], mats["chitin"], bw, thick_ratio=0.35, samples_per_seg=2)
        for s_lat in (-1.0, 1.0):
            sp.add_sharp_blade([(Vector((s_lat * 0.28, sy, sz - 0.20)), 0.026), (Vector((s_lat * 0.44, sy + 0.08, sz - 0.12)), 0.003)], mats["chitin"], bw, thick_ratio=0.35, samples_per_seg=1)

    sp.add_ellipsoid((0.0, 1.22, 1.12), 0.065, 0.065, 0.055, {"Abdomen2": 1.0}, mats["violet"], n_seg=12, n_rings=6)
    for k in range(6):
        ang = (k / 6.0) * math.tau + 0.3
        pa = Vector((math.cos(ang) * 0.04, 1.18, 1.12 + math.sin(ang) * 0.04))
        pb = Vector((math.cos(ang) * 0.12, 1.34, 1.12 + math.sin(ang) * 0.12))
        sp.add_sharp_blade([(pa, 0.020), (pb, 0.003)], mats["chitin"], {"Abdomen2": 1.0}, thick_ratio=0.4, samples_per_seg=2)

    def add_spider_leg(bu, bm_n, bl, hip, knee, shin, tip, sw=1.0, is_top=False):
        f_d = catmull_rom([(hip, 0.060 * sw), (hip.lerp(knee, 0.5), 0.052 * sw), (knee, 0.040 * sw)], samples_per_seg=3)
        sp.add_sculpted_tube([p for p, _ in f_d], [r for _, r in f_d], [r * 1.10 for _, r in f_d], [{"Pelvis": 0.2, bu: 0.8} if i < 2 else {bu: 1.0} for i in range(len(f_d))], mats["chitin"], n_seg=14)
        sp.add_ellipsoid(knee, 0.052 * sw, 0.052 * sw, 0.052 * sw, {bu: 0.5, bm_n: 0.5}, mats["obi"], n_seg=10, n_rings=6)
        t_d = catmull_rom([(knee, 0.042 * sw), (knee.lerp(shin, 0.5), 0.036 * sw), (shin, 0.026 * sw)], samples_per_seg=3)
        sp.add_sculpted_tube([p for p, _ in t_d], [r for _, r in t_d], [r * 1.12 for _, r in t_d], [{bm_n: 1.0} for _ in t_d], mats["chitin"], n_seg=14)
        # Razor-sharp armored scythe tarsus blade
        sp.add_sharp_blade([
            (shin, 0.032 * sw),
            (shin.lerp(tip, 0.45) + Vector((0, 0.02, 0.03)), 0.026 * sw),
            (tip, 0.003),
        ], mats["chitin"], lambda u: [(bm_n, max(0.0, 0.35 - u)), (bl, min(1.0, 0.65 + u))], thick_ratio=0.45, samples_per_seg=3)

        # Sharp knee-crest horn & serrated tibia spines!
        spur_t = knee + (knee - hip).normalized() * (0.15 * sw) + Vector((0, 0, 0.10))
        sp.add_sharp_blade([(knee, 0.028 * sw), (spur_t, 0.003)], mats["chitin"], {bu: 0.4, bm_n: 0.6}, thick_ratio=0.4, samples_per_seg=2)
        for frac in (0.28, 0.52, 0.76):
            tm = knee.lerp(shin, frac)
            sp.add_sharp_blade([(tm, 0.018 * sw), (tm + Vector((0, 0.06, 0.06)), 0.002)], mats["chitin"], {bm_n: 1.0}, thick_ratio=0.4, samples_per_seg=1)
        if is_top:
            sp.add_sharp_blade([(shin, 0.036), (shin.lerp(tip, 0.4) + Vector((0, 0.06, 0.08)), 0.046), (tip, 0.003)], mats["chitin"], {bl: 1.0}, thick_ratio=0.25, samples_per_seg=2)

    for lname, hip, knee, shin, tip in leg_layouts:
        add_spider_leg(lname, f"{lname}_Mid", f"{lname}_Low", Vector(hip), Vector(knee), Vector(shin), Vector(tip), sw=1.05)

    add_spider_leg("SpLeg_TopL", "SpLeg_TopL_Mid", "SpLeg_TopL_Low", Vector((0.16, 0.14, 1.34)), Vector((0.62, 0.30, 2.04)), Vector((0.24, -0.04, 2.42)), Vector((-0.18, -0.48, 1.88)), sw=1.22, is_top=True)
    add_spider_leg("SpLeg_TopR", "SpLeg_TopR_Mid", "SpLeg_TopR_Low", Vector((-0.16, 0.14, 1.34)), Vector((-0.62, 0.30, 2.04)), Vector((-0.24, -0.04, 2.42)), Vector((0.18, -0.48, 1.88)), sw=1.22, is_top=True)

    spider_obj = sp.build_object(arm, all_bones)

    # Animations: Idle, Walk, Run, Transform, Attack, Eat, Death
    def j_idle(pb, t):
        s, c = math.sin(t * math.tau), math.cos(t * math.tau)
        set_world_loc(pb["Pelvis"], 0, 0, 0.02 * s)
        set_world_rot(pb["Spine"], 2 * s, 0, 3 * c)
        set_world_rot(pb["Head"], 3 * s - 2, 4 * c, 6 * s)
        set_world_rot(pb["Abdomen1"], 4 * s, 0, 3 * c)
        set_world_rot(pb["SpLeg_TopL"], 4 * s, -3 * c, 0)
        set_world_rot(pb["SpLeg_TopR"], -4 * s, 3 * c, 0)

    def j_walk(pb, t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        set_world_loc(pb["Pelvis"], 0, 0, 0.03 * abs(s))
        set_world_rot(pb["Pelvis"], 2, 2.5 * s, 3.5 * c)
        set_world_rot(pb["Spine"], 3, 0, -4 * c)
        set_world_rot(pb["SkirtFront"], -6 * abs(s) - 3, 0, 3 * s)
        set_world_rot(pb["SkirtBack"], 8 * abs(c) + 4, 0, -3 * s)
        for leg, ss, off in (("SpLeg_L1", 1, 0), ("SpLeg_R2", -1, 0), ("SpLeg_L3", 1, 0), ("SpLeg_R1", -1, math.pi), ("SpLeg_L2", 1, math.pi), ("SpLeg_R3", -1, math.pi)):
            lift = max(0.0, math.sin(ph + off))
            sw = math.cos(ph + off)
            set_world_rot(pb[leg], -16 * lift, ss * 8 * lift, -14 * sw * ss)
            set_world_rot(pb[f"{leg}_Mid"], 22 * lift, 0, 0)

    def j_run(pb, t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        set_world_loc(pb["Pelvis"], 0, -0.04, 0.05 * abs(s))
        set_world_rot(pb["Pelvis"], 10, 4 * s, 5 * c)
        set_world_rot(pb["Spine"], 14, 0, -5 * c)
        set_world_rot(pb["Head"], -18, 0, 4 * s)
        set_world_rot(pb["SpLeg_TopL"], 18 + 10 * s, 0, 0)
        set_world_rot(pb["SpLeg_TopR"], 18 - 10 * s, 0, 0)
        for leg, ss, off in (("SpLeg_L1", 1, 0), ("SpLeg_R2", -1, 0), ("SpLeg_L3", 1, 0), ("SpLeg_R1", -1, math.pi), ("SpLeg_L2", 1, math.pi), ("SpLeg_R3", -1, math.pi)):
            lift = max(0.0, math.sin(ph + off))
            sw = math.cos(ph + off)
            set_world_rot(pb[leg], -26 * lift, ss * 14 * lift, -24 * sw * ss)
            set_world_rot(pb[f"{leg}_Mid"], 34 * lift, 0, 0)

    def j_transform(pb, t):
        if t < 0.30:
            k = smootherstep(t / 0.30)
            set_world_loc(pb["Pelvis"], 0, 0, -0.14 * k)
            set_world_rot(pb["Spine"], 20 * k, 0, 0)
        else:
            k = smootherstep((t - 0.30) / 0.70)
            arch = math.sin(min(1.0, k * 1.15) * math.pi * 0.65)
            set_world_loc(pb["Pelvis"], 0, 0, -0.14 * (1 - k) + 0.16 * arch)
            set_world_rot(pb["Spine"], 20 * (1 - k) - 22 * arch, 0, 0)
            set_world_rot(pb["Head"], -36 * arch, 0, 0)
            set_world_rot(pb["SpLeg_TopL"], -28 * arch, 26 * arch, -18 * arch)
            set_world_rot(pb["SpLeg_TopR"], -28 * arch, -26 * arch, 18 * arch)
            set_world_rot(pb["Abdomen1"], -18 * arch, 0, 0)

    def j_attack(pb, t):
        if t < 0.30:
            k = smootherstep(t / 0.30)
            set_world_loc(pb["Pelvis"], 0, 0.12 * k, 0.14 * k)
            set_world_rot(pb["Pelvis"], -18 * k, 0, 0)
            set_world_rot(pb["SpLeg_TopL"], -32 * k, 18 * k, 0)
            set_world_rot(pb["SpLeg_TopR"], -32 * k, -18 * k, 0)
            set_world_rot(pb["SpLeg_L1"], -42 * k, 15 * k, 15 * k)
            set_world_rot(pb["SpLeg_R1"], -42 * k, -15 * k, -15 * k)
        elif t < 0.65:
            k = smootherstep((t - 0.30) / 0.35)
            set_world_loc(pb["Pelvis"], 0, 0.12 - 0.36 * k, 0.14 * (1 - k))
            set_world_rot(pb["Pelvis"], -18 + 34 * k, 0, 0)
            set_world_rot(pb["SpLeg_TopL"], -32 + 78 * k, 18 + 20 * k, -16 * k)
            set_world_rot(pb["SpLeg_TopR"], -32 + 74 * k, -18 - 20 * k, 16 * k)
            set_world_rot(pb["SpLeg_L1"], -42 + 68 * k, 15 - 25 * k, 15 - 38 * k)
            set_world_rot(pb["SpLeg_R1"], -42 + 68 * k, -15 + 25 * k, -15 + 38 * k)
        else:
            inv = 1.0 - smootherstep((t - 0.65) / 0.35)
            set_world_loc(pb["Pelvis"], 0, -0.24 * inv, 0)
            set_world_rot(pb["Pelvis"], 16 * inv, 0, 0)
            set_world_rot(pb["SpLeg_TopL"], 40 * inv, 32 * inv, 22 * inv)
            set_world_rot(pb["SpLeg_TopR"], 36 * inv, -32 * inv, -22 * inv)

    def j_eat(pb, t):
        ph = t * math.tau
        bite = (math.sin(ph * 2.0) * 0.5 + 0.5) ** 1.6
        sw = math.sin(ph)
        set_world_loc(pb["Pelvis"], 0, -0.10, -0.22 - 0.04 * bite)
        set_world_rot(pb["Pelvis"], 18 + 6 * bite, 0, 4 * sw)
        set_world_rot(pb["Spine"], 28 + 12 * bite, 0, -5 * sw)
        set_world_rot(pb["Head"], 14 + 14 * bite, 0, 8 * sw)
        set_world_rot(pb["SpLeg_TopL"], 24 + 10 * bite, 14, -14)
        set_world_rot(pb["SpLeg_TopR"], 24 + 10 * bite, -14, 14)

    def j_death(pb, t):
        e = smootherstep(min(1.0, t * 1.15))
        set_world_loc(pb["Pelvis"], 0, 0.12 * e, -0.58 * e)
        set_world_rot(pb["Pelvis"], 38 * e, 8 * e, 0)
        set_world_rot(pb["Spine"], 42 * e, 0, 10 * e)
        set_world_rot(pb["SpLeg_TopL"], 62 * e, -20 * e, 0)
        set_world_rot(pb["SpLeg_TopR"], 62 * e, 20 * e, 0)
        for leg, ss in (("SpLeg_L1", 1), ("SpLeg_L2", 1), ("SpLeg_L3", 1), ("SpLeg_R1", -1), ("SpLeg_R2", -1), ("SpLeg_R3", -1)):
            set_world_rot(pb[leg], -35 * e, -42 * e * ss, 0)
            set_world_rot(pb[f"{leg}_Mid"], 95 * e, 0, 0)

    for cname, nfr, fn, lp in (
        ("Idle", 56, j_idle, True), ("Walk", 32, j_walk, True),
        ("Run", 22, j_run, True), ("Transform", 28, j_transform, False),
        ("Attack", 26, j_attack, True), ("Eat", 32, j_eat, True),
        ("Death", 36, j_death, False),
    ):
        bake_action_to_nla(arm, cname, nfr, fn, loop=lp)

    export_rigged_glb(OUT_JOROGUMO, arm, [body_obj, skirt_obj, spider_obj])
    verify_glb(OUT_JOROGUMO, ["Jorogumo_Body", "MaidenSkirt", "SpiderParts"], ["Idle", "Walk", "Run", "Transform", "Attack", "Eat", "Death"], (8000, 28000))


# ==============================================================================
# 7. MODEL 4: DEMON ONDEKO — CURSED HANNYA WAR-DRUM ONI EXECUTIONER
# ==============================================================================

def _make_ondeko_materials():
    u, v = build_uv_grid(TEX_SIZE)
    rn = fbm2d(u, v, octaves=4, freq=10.0, seed=51.1)
    # Dark charred-ash demon skin
    skin_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    skin_rgb[..., 0] = 0.14 + 0.08 * rn
    skin_rgb[..., 1] = 0.11 + 0.06 * rn
    skin_rgb[..., 2] = 0.13 + 0.07 * rn

    # Cursed crimson & obsidian Hannya lacquer mask
    mn = fbm2d(u, v, octaves=4, freq=12.0, seed=52.3)
    mask_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    mask_rgb[..., 0] = 0.56 + 0.18 * mn
    mask_rgb[..., 1] = 0.04 + 0.03 * mn
    mask_rgb[..., 2] = 0.05 + 0.03 * mn

    # Tattered Charcoal-Crimson Samurai Robes / Hakama
    wv = (np.sin(u * 220.0) * np.cos(v * 220.0)) * 0.5 + 0.5
    robe_rgb = np.zeros((TEX_SIZE, TEX_SIZE, 3), dtype=np.float32)
    robe_rgb[..., 0] = 0.18 + 0.14 * rn + 0.04 * wv
    robe_rgb[..., 1] = 0.03 + 0.02 * rn + 0.01 * wv
    robe_rgb[..., 2] = 0.04 + 0.03 * rn + 0.02 * wv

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
        "mask": make_pbr_tex_mat("Ondeko_HannyaMask", mask_rgb, mn * 0.35, 0.22 + 0.12 * mn, metallic=0.18, normal_strength=1.2, coat=0.45),
        "robe": make_pbr_tex_mat("Ondeko_Robe", robe_rgb, wv * 0.3 + rn * 0.3, 0.65 + 0.15 * rn, normal_strength=1.1),
        "drumhead": make_pbr_tex_mat("Ondeko_Drumhead", drum_rgb, rn * 0.2, 0.38, emission_rgb=drum_em, emission_strength=2.2),
        "iron": make_solid_mat("Ondeko_Iron", (0.08, 0.08, 0.10, 1.0), rough=0.30, metal=0.82),
        "horn": make_solid_mat("Ondeko_Horn", (0.04, 0.035, 0.045, 1.0), rough=0.22, metal=0.25, coat=0.3),
        "gold": make_solid_mat("Ondeko_Gold", (0.92, 0.68, 0.16, 1.0), rough=0.22, metal=0.88),
        "rope": make_solid_mat("Ondeko_Shimenawa", (0.52, 0.42, 0.26, 1.0), rough=0.78),
        "mane": make_solid_mat("Ondeko_WhiteMane", (0.86, 0.85, 0.88, 1.0), rough=0.42),
        "eye": make_solid_mat("Ondeko_Eye", (1.0, 0.68, 0.08, 1.0), rough=0.06, emissive=(1.0, 0.58, 0.06), em_str=5.0),
        "fang": make_solid_mat("Ondeko_Fang", (0.90, 0.86, 0.74, 1.0), rough=0.24),
        "wood": make_solid_mat("Ondeko_Wood", (0.12, 0.05, 0.04, 1.0), rough=0.32),
    }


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

    # 1. Tall Imposing Dark-Samurai Oni Torso + Dark Iron Do Breastplate + Twisted Double-Helix Shimenawa Rope
    t_cr = catmull_rom([
        (Vector((0.0, 0.02, 0.92)), 0.21),
        (Vector((0.0, 0.00, 1.18)), 0.23),
        (Vector((0.0, -0.02, 1.44)), 0.30),
        (Vector((0.0, -0.05, 1.68)), 0.32),
        (Vector((0.0, -0.08, 1.82)), 0.15),
    ], samples_per_seg=3)
    t_ws = [{"Spine1": 0.7, "Pelvis": 0.3} if i < 4 else ({"Spine2": 0.9, "Spine1": 0.1} if i < 9 else {"Spine2": 0.7, "Neck": 0.3}) for i in range(len(t_cr))]
    mb.add_sculpted_tube([p for p, _ in t_cr], [r for _, r in t_cr], [r * 0.66 for _, r in t_cr], t_ws, mats["robe"], n_seg=24)

    # Dark Iron Samurai Do Breastplate & Lamellar Kusazuri Tassets
    mb.add_curved_armor_shell((0.0, -0.03, 1.44), (0.0, 0.0, 0.0), 0.31, 0.21, 0.25, 0.17, 0.42, -165.0, -15.0, 0.024, mats["iron"], {"Spine2": 0.7, "Spine1": 0.3}, n_u=10, n_v=5, lamellar_ribs=4, rib_depth=0.007)
    for s_k in (-1.0, 1.0):
        a0, a1 = (-38.0, 38.0) if s_k > 0 else (142.0, 218.0)
        mb.add_curved_armor_shell((s_k * 0.10, 0.0, 0.88), (0.0, s_k * 0.25, 0.0), 0.22, 0.18, 0.28, 0.22, 0.24, a0, a1, 0.018, mats["iron"], {"Pelvis": 0.7, f"Thigh{'L' if s_k > 0 else 'R'}": 0.3}, n_u=6, n_v=3, lamellar_ribs=3, rib_depth=0.006)

    # Twisted Double-Helix Braided Shimenawa Rope across chest & waist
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

    # 2. Fierce Oversized Carved Crimson-and-Gold Hannya Demon Mask (`Head` + `Jaw`) + Massive Twisted Obsidian Horns
    def hannya_deform(lx, ly, lz, u_f, th):
        if ly < 0:
            is_f = max(0.0, -ly / 0.16)
            brow = math.exp(-((lz - 0.048) / 0.026) ** 2) * is_f * 0.052
            cheek = math.exp(-(((abs(lx) - 0.095) ** 2 / 0.0025) + ((lz + 0.015) ** 2 / 0.0025))) * is_f * 0.044
            nose = math.exp(-(((lx) ** 2 / 0.0006) + ((lz + 0.005) ** 2 / 0.0010))) * is_f * 0.048
            hollow = (math.exp(-(((lx - 0.052) ** 2 + (lz - 0.018) ** 2) / 0.0009)) + math.exp(-(((lx + 0.052) ** 2 + (lz - 0.018) ** 2) / 0.0009))) * is_f
            ly -= (brow + cheek + nose)
            ly += 0.052 * hollow
        return lx, ly, lz

    mb.add_ellipsoid((0.0, -0.12, 2.00), 0.155, 0.162, 0.175, {"Head": 1.0}, mats["mask"], n_seg=24, n_rings=16, deform_fn=hannya_deform)
    mb.add_ellipsoid((0.0, -0.18, 1.82), 0.118, 0.118, 0.062, {"Jaw": 1.0}, mats["mask"], n_seg=18, n_rings=9)
    mb.add_ellipsoid((0.0, -0.23, 1.87), 0.088, 0.058, 0.036, {"Head": 1.0}, mats["iron"], n_seg=12, n_rings=6)

    for s in (-1.0, 1.0):
        # Fierce Narrow Slanted Molten-Amber Slit Eyes (NOT round dots!) + Heavy Gold Brow Plates
        mb.add_ellipsoid((s * 0.054, -0.275, 2.01), 0.028, 0.014, 0.010, {"Head": 1.0}, mats["eye"], n_seg=12, n_rings=6, rot_euler=(0, s * -0.22, s * 0.30))
        mb.add_sharp_blade([
            (Vector((s * 0.015, -0.290, 2.025)), 0.024),
            (Vector((s * 0.075, -0.275, 2.055)), 0.022),
            (Vector((s * 0.130, -0.225, 2.075)), 0.005),
        ], mats["gold"], {"Head": 1.0}, thick_ratio=0.45, samples_per_seg=2)
        # Massive Twisted Curved Obsidian Horns with Gold Ritual Bands!
        mb.add_smooth_strand([
            (Vector((s * 0.074, -0.20, 2.11)), 0.056),
            (Vector((s * 0.20, -0.18, 2.26)), 0.044),
            (Vector((s * 0.27, -0.10, 2.42)), 0.032),
            (Vector((s * 0.22, -0.02, 2.58)), 0.016),
            (Vector((s * 0.13,  0.02, 2.70)), 0.004),
        ], mats["horn"], {"Head": 1.0}, segs=12, samples_per_seg=3)
        mb.add_ellipsoid((s * 0.20, -0.18, 2.26), 0.050, 0.050, 0.018, {"Head": 1.0}, mats["gold"], n_seg=14, n_rings=6, rot_euler=(0.3, -s * 0.4, 0))
        for ti in range(4):
            tx = s * (0.020 + ti * 0.024)
            fh = 0.048 if ti == 3 else 0.022
            mb.add_smooth_strand([(Vector((tx, -0.28, 1.90)), 0.009), (Vector((tx, -0.288, 1.90 - fh)), 0.002)], mats["fang"], {"Head": 1.0}, segs=8, samples_per_seg=2)
            mb.add_smooth_strand([(Vector((tx, -0.275, 1.84)), 0.009), (Vector((tx, -0.284, 1.84 + fh)), 0.002)], mats["fang"], {"Jaw": 1.0}, segs=8, samples_per_seg=2)

    # Organic Swept-Down Curved White-Silver Kabuki Demon Mane Curls (NO flat horizontal blinds!)
    mb.add_ellipsoid((0.0, -0.04, 2.10), 0.17, 0.17, 0.14, {"Head": 1.0}, mats["mane"], n_seg=16, n_rings=8)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        bh = f"Hair{side}"
        for li in range(6):
            frac = li / 5.0
            z0 = 1.98 + frac * 0.16
            mb.add_smooth_strand([
                (Vector((sgn * 0.12, -0.04, z0)), 0.046),
                (Vector((sgn * (0.28 + frac * 0.08), 0.06, z0 + 0.04)), 0.042),
                (Vector((sgn * (0.38 + frac * 0.10), 0.20, z0 - 0.16)), 0.028),
                (Vector((sgn * (0.34 + frac * 0.08), 0.30, z0 - 0.38)), 0.005),
            ], mats["mane"], lambda u, b=bh: [("Head", max(0.0, 0.7 - u)), (b, min(1.0, 0.3 + u))], segs=8, samples_per_seg=2, squash_z=0.65)
    for bx in (-0.15, -0.08, 0.0, 0.08, 0.15):
        mb.add_smooth_strand([
            (Vector((bx, 0.06, 2.02)), 0.052),
            (Vector((bx * 1.3, 0.24, 1.86)), 0.040),
            (Vector((bx * 1.5, 0.34, 1.58)), 0.022),
            (Vector((bx * 1.6, 0.38, 1.36)), 0.004),
        ], mats["mane"], {"Head": 0.4, "HairBack": 0.6}, segs=8, samples_per_seg=2, squash_z=0.65)

    # 3. Jagged Iron Samurai Shoulder Armor (`Sode`) + Muscular Arms + Twin Spiked War-Drum Mallets!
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

    # 4. Wide Pleated Crimson-Obsidian Hakama & Armored Shins (`Z = 0.0`)
    def hak_prof(u, th):
        return 1.0 + 0.11 * abs(math.sin(th * 6.0)), 0.0, 0.0
    mb.add_sculpted_tube([(0, 0.01, 0.68), (0, 0.01, 0.78), (0, 0.01, 0.88), (0, 0.01, 0.94)], [0.40, 0.36, 0.31, 0.27], [0.28, 0.25, 0.22, 0.20], [{"Pelvis": 0.5, "ThighL": 0.25, "ThighR": 0.25}, {"Pelvis": 0.75, "ThighL": 0.125, "ThighR": 0.125}, {"Pelvis": 0.9, "ThighL": 0.05, "ThighR": 0.05}, {"Pelvis": 1.0}], mats["robe"], n_seg=24, profile_fn=hak_prof)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        bt, bs, bf = f"Thigh{side}", f"Shin{side}", f"Foot{side}"
        hl_d = catmull_rom([(Vector((sgn * 0.18, 0, 0.92)), 0.18), (Vector((sgn * 0.28, -0.06, 0.68)), 0.20), (Vector((sgn * 0.34, -0.10, 0.48)), 0.15), (Vector((sgn * 0.33, -0.04, 0.34)), 0.095)], samples_per_seg=2)
        mb.add_sculpted_tube([p for p, _ in hl_d], [r for _, r in hl_d], [r * 0.95 for _, r in hl_d], [{bt: 1.0} if i < 4 else {bt: 0.4, bs: 0.6} for i in range(len(hl_d))], mats["robe"], n_seg=18, profile_fn=hak_prof)
        mb.add_sculpted_tube([Vector((sgn * 0.33, -0.04, 0.36)), Vector((sgn * 0.33, -0.02, 0.22)), Vector((sgn * 0.32, 0.0, 0.10))], [0.084, 0.072, 0.058], [0.082, 0.070, 0.056], [{bs: 1.0}, {bs: 1.0}, {bs: 0.6, bf: 0.4}], mats["iron"], n_seg=16)
        mb.add_ellipsoid((sgn * 0.33, -0.08, 0.045), 0.072, 0.125, 0.045, {bf: 1.0}, mats["skin"], n_seg=14, n_rings=8)

    # 5. FLOATING RING OF 5 CURSED TAIKO WAR-DRUMS (`MonRing` Raijin Halo!)
    ring_c = Vector((0.0, 0.36, 1.66))
    ring_r = 0.98
    halo_pts = [ring_c + Vector((math.cos((s / 36) * math.tau) * ring_r, 0.0, math.sin((s / 36) * math.tau) * ring_r)) for s in range(36)]
    mb.add_sculpted_tube(halo_pts, [0.026] * 36, [0.026] * 36, [{"MonRing": 1.0}] * 36, mats["gold"], n_seg=10, closed_loop=True)
    for ang_deg in (90.0, 32.0, 148.0, -22.0, 202.0):
        ang = math.radians(ang_deg)
        dc = ring_c + Vector((math.cos(ang) * ring_r, 0.0, math.sin(ang) * ring_r))
        d_fwd = Vector((-math.cos(ang) * 0.14, -1.0, -math.sin(ang) * 0.10)).normalized()
        # Barrel Taiko body (longer wood barrel + flat parchment drumheads facing forward!)
        mb.add_sculpted_tube(
            [dc - d_fwd * 0.18, dc - d_fwd * 0.09, dc, dc + d_fwd * 0.09, dc + d_fwd * 0.18],
            [0.165, 0.21, 0.23, 0.21, 0.165], [0.165, 0.21, 0.23, 0.21, 0.165],
            [{"MonRing": 1.0}] * 5, mats["wood"], n_seg=22,
        )
        # Gold tacked rim bands + flat glowing Mitsudomoe drumheads!
        for sign_d in (1.0, -1.0):
            hc = dc + d_fwd * (0.182 * sign_d)
            mb.add_sculpted_tube([hc - d_fwd * 0.018, hc], [0.178, 0.176], [0.178, 0.176], [{"MonRing": 1.0}] * 2, mats["gold"], n_seg=22)
            mb.add_sculpted_tube([hc - d_fwd * 0.005, hc + d_fwd * 0.008], [0.165, 0.165], [0.165, 0.165], [{"MonRing": 1.0}] * 2, mats["drumhead"], n_seg=22)
        for sp_k in range(6):
            sa = ang + sp_k * (math.tau / 6.0) + 0.3
            sp_dir = Vector((math.cos(sa), 0.0, math.sin(sa)))
            mb.add_sharp_blade([(dc + sp_dir * 0.21, 0.018), (dc + sp_dir * 0.34, 0.002)], mats["iron"], {"MonRing": 1.0}, thick_ratio=0.4, samples_per_seg=1)

    mesh_obj = mb.build_object(arm)

    # 6. Animations (Idle, Walk, Run, Attack, DanceSpin, Death)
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
# 8. STUDIO EEVEE PREVIEW RENDERER FOR ALL 4 MODELS
# ==============================================================================

def render_preview(glb_path: Path, out_png: Path, cam_loc, cam_tgt, clip_name: str, frame_idx: int, rot_z_deg: float = 28.0, hide_substrings=()):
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
        if any(hs in o.name for hs in hide_substrings):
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
    build_shiro_and_kansai()
    build_suuiba()
    build_jorogumo()
    build_ondeko()

    render_preview(OUT_SHIRO, SCRATCH_DIR / "dragon_kansai_preview.png", (6.8, -5.6, 3.2), (0.0, 0.25, 1.85), "Fly", 33, rot_z_deg=26.0)
    render_preview(OUT_SUUIBA, SCRATCH_DIR / "demon_suuiba_preview.png", (2.6, -2.9, 1.55), (0.0, -0.1, 1.15), "Idle", 10, rot_z_deg=24.0)
    render_preview(OUT_JOROGUMO, SCRATCH_DIR / "demon_jorogumo_preview.png", (3.2, -3.6, 1.85), (0.0, 0.15, 1.15), "Attack", 12, rot_z_deg=32.0, hide_substrings=("MaidenSkirt",))
    render_preview(OUT_ONDEKO, SCRATCH_DIR / "demon_ondeko_preview.png", (3.1, -3.5, 1.80), (0.0, 0.1, 1.38), "Idle", 10, rot_z_deg=20.0)


if __name__ == "__main__":
    main()
