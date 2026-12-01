"""
Builds v6 Museum-Grade Demon Warlord Hero: Demon Onijutsu
(game/public/assets/models/unit_hero_onijutsu.glb)

Faithfully matches game/public/assets/icons/unit_hero_onijutsu.png:
1. REAL ANATOMICAL BASE (`unit_daimyo.glb`):
   - Preserves the real sculpted anatomical Samurai physique & layered drapery (`Cube.021`)
     and `Biped_hip` skeleton, scaled cleanly to heroic warlord stature (~2.45m tall, grounded
     at Z = 0, native -Y forward facing matching `unit_daimyo.glb`).
   - Repaints the base texture into blackened volcanic obsidian plates, deep crimson-lacquer &
     burnished dark-gold cords, crimson demon hide, and thin glowing lava-orange magma fissures.
2. BESPOKE SCULPTED CRIMSON ONI HEAD, WILD SUMI-INK MANE & GOLDEN-IVORY U-HORNS:
   - Sculpted crimson-skinned demon face with angry V-furrowed brow, narrow slanted glowing
     molten-gold eyes, fierce snarling fanged upper mouth, articulated lower `Jaw` bone with
     curved ivory tusks, pointed ears, lush windswept Catmull-Rom sumi-ink hair locks, and
     twin smooth Catmull-Rom sweeping ribbed golden-ivory Oni horns.
3. CHARRED OBSIDIAN & MOLTEN-CRACKED O-YOROI + BLAZING ODACHI + FIRE-RING HALO:
   - Tailored body-hugging contoured obsidian-lava *do* breastplate & sleek curved *nodowa* gorget,
     layered crimson-obsidian *sode* shoulder guards, flared *kusazuri* thigh armor, spiked *kote*
     bracers, *suneate* greaves, 5-clawed demon hands.
   - Blazing lava-flaming giant *odachi* greatsword in right hand (`hand_R`) swept cleanly across
     the lower waist/front silhouette with sinuous Catmull-Rom crimson-orange-gold flame tongues.
   - Jagged crimson-gold Demon Fire-Ring Halo behind shoulders/head (`chest`).
   - Preserves `ForearmL` (on `hand_L`) and `Jaw` / `head` bone hooks for WorldRenderer Devour.
4. ALL 9 NON-LINEAR BIOMECHANICAL ANIMATIONS (15k-22k crisp tris, WebP 88% GLB).
"""

import math
import os
import tempfile
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix

MODELS_DIR = r"c:\Users\tagir\OneDrive\Desktop\AOE-like strategy game\game\public\assets\models"
DAIMYO_GLB = os.path.join(MODELS_DIR, "unit_daimyo.glb")
OUT_GLB = os.path.join(MODELS_DIR, "unit_hero_onijutsu.glb")
SCRATCH_DIR = r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch"

ARM_SCALE = 0.5175
INV_S = 1.0 / ARM_SCALE


# ---------------------------------------------------------------------------
# Splines & Non-linear Biomechanical Easing
# ---------------------------------------------------------------------------
def clamp01(x):
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def smoothstep(x):
    x = clamp01(x)
    return x * x * (3.0 - 2.0 * x)


def smootherstep(x):
    x = clamp01(x)
    return x * x * x * (x * (x * 6.0 - 15.0) + 10.0)


def ease_out_cubic(x):
    x = clamp01(x)
    return 1.0 - (1.0 - x) ** 3


def ease_in_cubic(x):
    x = clamp01(x)
    return x ** 3


def asym_breath(t):
    t = t % 1.0
    if t < 0.36:
        return smootherstep(t / 0.36)
    if t < 0.46:
        return 1.0 - 0.04 * smoothstep((t - 0.36) / 0.10)
    if t < 0.90:
        return 0.96 * (1.0 - smootherstep((t - 0.46) / 0.44))
    return 0.0


def catmull_rom(points, samples_per_seg=4):
    """Smooth Catmull-Rom spline interpolation for (Vector, radius) pairs or Vectors."""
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


# ---------------------------------------------------------------------------
# Procedural High-Craft Textures & PBR Materials
# ---------------------------------------------------------------------------
def make_image(name, rgba, is_non_color=False):
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=True, float_buffer=False)
    img.file_format = 'PNG'
    if is_non_color:
        img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel())
    img.update()
    tmp_path = os.path.join(tempfile.gettempdir(), f"{name}.png")
    img.filepath_raw = tmp_path
    img.save()
    bpy.data.images.remove(img)
    loaded = bpy.data.images.load(tmp_path)
    loaded.name = name
    if is_non_color:
        loaded.colorspace_settings.name = 'Non-Color'
    loaded.pack()
    try:
        os.remove(tmp_path)
    except OSError:
        pass
    return loaded


def _voronoi_crack_field(h, w, num_cells=14, crack_w=0.0075, seed=17):
    """Generates large dark volcanic armor plates divided by thin, jagged molten lava fissures."""
    rng = np.random.default_rng(seed)
    pts_x = rng.uniform(0.0, 1.0, num_cells).astype(np.float32)
    pts_y = rng.uniform(0.0, 1.0, num_cells).astype(np.float32)

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = (xx / w)[:, :, None]
    v = (yy / h)[:, :, None]

    dx = np.abs(u - pts_x[None, None, :])
    dx = np.minimum(dx, 1.0 - dx)
    dy = np.abs(v - pts_y[None, None, :])
    dy = np.minimum(dy, 1.0 - dy)

    warp = 0.024 * np.sin(u * 14.0 + v * 9.0) + 0.016 * np.cos(v * 19.0 - u * 11.0)
    dist = np.sqrt(dx * dx + dy * dy) + warp
    dist_sorted = np.sort(dist, axis=2)
    edge_d = dist_sorted[:, :, 1] - dist_sorted[:, :, 0]

    crack = np.exp(-(edge_d / crack_w) ** 2)
    core = np.exp(-(edge_d / (crack_w * 0.42)) ** 2)
    plate_height = np.clip(edge_d * 10.0, 0.0, 1.0)
    return crack, core, plate_height


def make_obsidian_magma_mat(name="Mat_ObsidianMagma", size=512, em_str=1.65):
    """Deep charred volcanic obsidian plates with subtle crimson sheen & thin glowing lava fissures."""
    crack, core, plate_h = _voronoi_crack_field(size, size, num_cells=14, crack_w=0.0072, seed=17)
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    u, v = x / size, y / size
    grain = 0.5 + 0.5 * np.sin(u * 48.0 + np.cos(v * 36.0) * 2.2) * np.cos(v * 40.0)

    r = np.clip(0.036 + 0.025 * grain * plate_h + crack * 0.78 + core * 0.25, 0.0, 1.0)
    g = np.clip(0.024 + 0.014 * grain * plate_h + crack * 0.16 + core * 0.40, 0.0, 1.0)
    b = np.clip(0.028 + 0.016 * grain * plate_h + crack * 0.01 + core * 0.03, 0.0, 1.0)
    a = np.ones_like(r)
    albedo = np.stack([r, g, b, a], axis=-1)

    em_r = np.clip(crack * 0.95 + core * 0.35, 0.0, 1.0)
    em_g = np.clip(crack * 0.20 + core * 0.46, 0.0, 1.0)
    em_b = np.clip(crack * 0.01 + core * 0.04, 0.0, 1.0)
    em_img = make_image(name + "_Em", np.stack([em_r, em_g, em_b, a], axis=-1), False)

    h_map = np.clip(plate_h * 0.85 - crack * 0.70 + grain * 0.10, 0.0, 1.0)
    gx = (np.roll(h_map, -1, axis=1) - np.roll(h_map, 1, axis=1)) * 4.5
    gy = (np.roll(h_map, -1, axis=0) - np.roll(h_map, 1, axis=0)) * 4.5
    nz = np.ones_like(gx)
    inv_l = 1.0 / np.sqrt(gx * gx + gy * gy + nz * nz)
    normal = np.stack([(-gx * inv_l) * 0.5 + 0.5, (-gy * inv_l) * 0.5 + 0.5, (nz * inv_l) * 0.5 + 0.5, a], axis=-1)

    rough_v = np.clip(0.46 + crack * 0.28 + grain * 0.10, 0.38, 0.82)
    rough = np.stack([rough_v, rough_v, rough_v, a], axis=-1)

    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    t_alb = nt.nodes.new("ShaderNodeTexImage")
    t_alb.image = make_image(name + "_Alb", albedo, False)
    nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])

    t_em = nt.nodes.new("ShaderNodeTexImage")
    t_em.image = em_img
    nt.links.new(t_em.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = em_str

    t_nrm = nt.nodes.new("ShaderNodeTexImage")
    t_nrm.image = make_image(name + "_Nrm", normal, True)
    n_node = nt.nodes.new("ShaderNodeNormalMap")
    n_node.inputs["Strength"].default_value = 0.95
    nt.links.new(t_nrm.outputs["Color"], n_node.inputs["Color"])
    nt.links.new(n_node.outputs["Normal"], bsdf.inputs["Normal"])

    t_rgh = nt.nodes.new("ShaderNodeTexImage")
    t_rgh.image = make_image(name + "_Rgh", rough, True)
    nt.links.new(t_rgh.outputs["Color"], bsdf.inputs["Roughness"])

    bsdf.inputs["Metallic"].default_value = 0.24
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.28
    return mat


def make_pbr_mat(name, base_rgba, rough=0.42, metal=0.10, emissive=None, em_str=0.0, double_sided=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = base_rgba
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emissive and em_str > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
        bsdf.inputs["Emission Strength"].default_value = em_str
    return mat


def make_flame_gradient_mat(
    name="Mat_HellfireFlame",
    color_base=(0.95, 0.18, 0.02),
    color_mid=(1.0, 0.42, 0.04),
    color_tip=(1.0, 0.72, 0.12),
    em_str=2.6,
):
    """Incandescent vermilion-orange-gold hellfire gradient with zero specular washout."""
    h, w = 128, 64
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    u = np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, :]
    center_hot = np.clip(1.0 - np.abs(u) * 0.85, 0.0, 1.0) * (1.0 - v * 0.25)
    t = np.clip(v * 0.78 + center_hot * 0.30, 0.0, 1.0)

    low = np.clip(t * 2.0, 0.0, 1.0)
    high = np.clip((t - 0.5) * 2.0, 0.0, 1.0)
    is_high = (t > 0.5).astype(np.float32)

    r = (1.0 - is_high) * (color_base[0] * (1.0 - low) + color_mid[0] * low) + is_high * (color_mid[0] * (1.0 - high) + color_tip[0] * high)
    g = (1.0 - is_high) * (color_base[1] * (1.0 - low) + color_mid[1] * low) + is_high * (color_mid[1] * (1.0 - high) + color_tip[1] * high)
    b = (1.0 - is_high) * (color_base[2] * (1.0 - low) + color_mid[2] * low) + is_high * (color_mid[2] * (1.0 - high) + color_tip[2] * high)
    a = np.ones_like(r)
    tex_px = np.stack([np.clip(r, 0.0, 1.0), np.clip(g, 0.0, 1.0), np.clip(b, 0.0, 1.0), a], axis=-1)

    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    t_node = nt.nodes.new("ShaderNodeTexImage")
    t_node.image = make_image(name + "_Grad", tex_px, False)
    nt.links.new(t_node.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t_node.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = em_str
    bsdf.inputs["Roughness"].default_value = 0.92
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.0
    return mat


def make_horn_gradient_mat(name="Mat_OniGoldenIvoryHorn"):
    """Burnished dark-gold base transitioning to warm golden-ivory tips with natural horn striations."""
    h, w = 256, 128
    y = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    x = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    rib = 0.5 + 0.5 * np.sin(y * 110.0)
    streak = 0.5 + 0.5 * np.sin(x * 38.0 + y * 6.0)
    t = np.clip(y ** 0.72, 0.0, 1.0)

    r = np.clip(0.30 * (1.0 - t) + 0.94 * t - 0.035 * rib + 0.035 * streak, 0.0, 1.0)
    g = np.clip(0.18 * (1.0 - t) + 0.77 * t - 0.035 * rib + 0.025 * streak, 0.0, 1.0)
    b = np.clip(0.05 * (1.0 - t) + 0.40 * t - 0.015 * rib + 0.000 * streak, 0.0, 1.0)
    a = np.ones_like(r)

    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    t_node = nt.nodes.new("ShaderNodeTexImage")
    t_node.image = make_image(name + "_Alb", np.stack([r, g, b, a], axis=-1), False)
    nt.links.new(t_node.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.34
    bsdf.inputs["Metallic"].default_value = 0.36
    return mat


def repaint_daimyo_body_to_onijutsu(mat):
    """Repaints real sculpted `unit_daimyo.glb` Samurai armor into charred obsidian plates,
    deep crimson-lacquer drapery, burnished dark-gold cords, crimson demon hide, and subtle magma fissures."""
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf:
        return
    for link in list(nt.links):
        if link.to_socket.name in ("Specular IOR Level", "Roughness"):
            nt.links.remove(link)

    tex_node = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image is not None), None)
    if tex_node and tex_node.image:
        img = tex_node.image
        w0, h0 = img.size[0], img.size[1]
        if w0 > 0 and h0 > 0:
            px0 = np.array(img.pixels[:], dtype=np.float32).reshape((h0, w0, 4))
            scale = 2 if w0 <= 256 else 1
            px = np.repeat(np.repeat(px0, scale, axis=0), scale, axis=1)
            h, w = px.shape[0], px.shape[1]

            r, g, b, a = px[:, :, 0], px[:, :, 1], px[:, :, 2], px[:, :, 3]
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

            crack, core, _ = _voronoi_crack_field(h, w, num_cells=16, crack_w=0.007, seed=29)

            is_skin = (r > g + 0.04) & (g > b + 0.02) & (lum > 0.26) & (lum < 0.82) & (sat < 0.42)
            is_trim = ((sat > 0.20) | ((lum > 0.42) & (lum <= 0.58))) & (~is_skin)
            is_cloth_crimson = (lum > 0.52) & (sat < 0.20) & (~is_skin)

            shade = np.clip(0.42 + lum * 0.78, 0.22, 1.0)
            out_r = np.clip(0.052 * shade + crack * 0.72 + core * 0.22, 0, 1)
            out_g = np.clip(0.034 * shade + crack * 0.15 + core * 0.34, 0, 1)
            out_b = np.clip(0.038 * shade + crack * 0.01, 0, 1)

            out_r = np.where(is_cloth_crimson, np.clip(0.36 * shade, 0, 1), out_r)
            out_g = np.where(is_cloth_crimson, np.clip(0.036 * shade, 0, 1), out_g)
            out_b = np.where(is_cloth_crimson, np.clip(0.032 * shade, 0, 1), out_b)

            out_r = np.where(is_trim, np.clip(0.74 * shade, 0, 1), out_r)
            out_g = np.where(is_trim, np.clip(0.44 * shade, 0, 1), out_g)
            out_b = np.where(is_trim, np.clip(0.10 * shade, 0, 1), out_b)

            out_r = np.where(is_skin, np.clip(0.50 * shade, 0, 1), out_r)
            out_g = np.where(is_skin, np.clip(0.065 * shade, 0, 1), out_g)
            out_b = np.where(is_skin, np.clip(0.050 * shade, 0, 1), out_b)

            tex_node.image = make_image(img.name + "_OnijutsuObsidianAlb", np.stack([out_r, out_g, out_b, a], axis=-1), False)

            armor_mask = (~is_skin).astype(np.float32) * (1.0 - 0.75 * is_cloth_crimson.astype(np.float32))
            em_r = np.clip((crack * 0.90 + core * 0.30) * armor_mask, 0, 1)
            em_g = np.clip((crack * 0.18 + core * 0.42) * armor_mask, 0, 1)
            em_b = np.clip((crack * 0.01 + core * 0.04) * armor_mask, 0, 1)
            em_img = make_image(img.name + "_OnijutsuMagmaEm", np.stack([em_r, em_g, em_b, a], axis=-1), False)
            em_node = nt.nodes.new("ShaderNodeTexImage")
            em_node.image = em_img
            nt.links.new(em_node.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = 1.45

    bsdf.inputs["Roughness"].default_value = 0.56
    bsdf.inputs["Metallic"].default_value = 0.20
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.25


# ---------------------------------------------------------------------------
# Anatomical Demon & Regalia Sculptor
# ---------------------------------------------------------------------------
class DemonWarlordSculptor:
    """High-craft bmesh sculptor working in world meters, auto-converted into Biped_hip local space."""

    def __init__(self, name, sf=INV_S):
        self.name = name
        self.sf = sf
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.dl = self.bm.verts.layers.deform.new()
        self.vg_names = []
        self.vg_map = {}
        self.mats = []

    def vg(self, bn):
        if bn not in self.vg_map:
            self.vg_map[bn] = len(self.vg_names)
            self.vg_names.append(bn)
        return self.vg_map[bn]

    def add_mat(self, m):
        if m in self.mats:
            return self.mats.index(m)
        self.mats.append(m)
        return len(self.mats) - 1

    def _w(self, v, weights):
        tot = sum(w for _, w in weights) or 1.0
        d = v[self.dl]
        for bn, w in weights:
            if w > 1e-4:
                d[self.vg(bn)] = w / tot

    def add_ellipsoid(self, center, radii, rot_euler, mat_idx, weights, segs=16, rings=10):
        c = Vector(center) * self.sf
        r = (radii[0] * self.sf, radii[1] * self.sf, radii[2] * self.sf)
        m = Matrix.Translation(c) @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4()
        m = m @ Matrix.Diagonal((r[0], r[1], r[2], 1.0))
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=m)
        vset = set(res['verts'])
        for v in res['verts']:
            self._w(v, weights)
        for f in self.bm.faces:
            if all(v in vset for v in f.verts):
                f.material_index = mat_idx
                f.smooth = True
                for lp in f.loops:
                    co = (lp.vert.co - c)
                    u = 0.5 + math.atan2(co.y, co.x) / math.tau
                    v_uv = 0.5 + co.z / max(1e-4, 2.0 * max(r))
                    lp[self.uv].uv = (u, clamp01(v_uv))

    def add_lofted_tube(self, pts_radii, mat_idx, weights, segs=10, ridged=False, squash=(1.0, 1.0), cap_start=True, spline_samples=0):
        """Sweeps a smooth, optionally Catmull-Rom smoothed & ribbed cross-section along a 3D spine."""
        if spline_samples > 1 and len(pts_radii) >= 3:
            pts_radii = catmull_rom(pts_radii, samples_per_seg=spline_samples)

        ring_verts = []
        n = len(pts_radii)
        sc_pts = [(Vector(p) * self.sf, r * self.sf) for p, r in pts_radii]
        prev_side = None
        for i, (c, rad) in enumerate(sc_pts):
            if i == 0:
                tang = (sc_pts[1][0] - c).normalized()
            elif i == n - 1:
                tang = (c - sc_pts[i - 1][0]).normalized()
            else:
                tang = (sc_pts[i + 1][0] - sc_pts[i - 1][0]).normalized()
            if tang.length < 1e-5:
                tang = Vector((0, 0, 1))
            if prev_side is None:
                ref = Vector((0, 0, 1)) if abs(tang.z) < 0.92 else Vector((1, 0, 0))
                side = tang.cross(ref).normalized()
            else:
                # Parallel transport frame: project previous side orthogonal to current tangent to avoid twist/pinch
                side = prev_side - tang * prev_side.dot(tang)
                if side.length < 1e-5:
                    ref = Vector((0, 0, 1)) if abs(tang.z) < 0.92 else Vector((1, 0, 0))
                    side = tang.cross(ref).normalized()
                else:
                    side.normalize()
            prev_side = side
            up = side.cross(tang).normalized()
            if rad <= 0.0025 * self.sf:
                v = self.bm.verts.new(c)
                self._w(v, weights)
                ring_verts.append([v])
            else:
                rib = 1.0 + (0.055 * math.sin(i * 1.8) * (1.0 - i / max(1, n - 1)) if (ridged and 0 < i < n - 2) else 0.0)
                vs = []
                for j in range(segs):
                    ang = (j / segs) * math.tau
                    pos = c + side * (math.cos(ang) * rad * rib * squash[0]) + up * (math.sin(ang) * rad * rib * squash[1])
                    v = self.bm.verts.new(pos)
                    self._w(v, weights)
                    vs.append(v)
                ring_verts.append(vs)

        if cap_start and len(ring_verts[0]) == segs:
            try:
                f_cap = self.bm.faces.new(list(reversed(ring_verts[0])))
                f_cap.material_index = mat_idx
                f_cap.smooth = True
            except ValueError:
                pass

        for i in range(n - 1):
            r0, r1 = ring_verts[i], ring_verts[i + 1]
            v0 = i / max(1, n - 1)
            v1 = (i + 1) / max(1, n - 1)
            if len(r0) == segs and len(r1) == segs:
                for j in range(segs):
                    jn = (j + 1) % segs
                    try:
                        f = self.bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                        f.material_index = mat_idx
                        f.smooth = True
                        u0, u1 = j / segs, (j + 1) / segs
                        uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
                        for lp, uv_c in zip(f.loops, uvs):
                            lp[self.uv].uv = uv_c
                    except ValueError:
                        pass
            elif len(r0) == segs and len(r1) == 1:
                tip = r1[0]
                for j in range(segs):
                    jn = (j + 1) % segs
                    try:
                        f = self.bm.faces.new((r0[j], r0[jn], tip))
                        f.material_index = mat_idx
                        f.smooth = True
                        u0, u1 = j / segs, (j + 1) / segs
                        for lp, uv_c in zip(f.loops, [(u0, v0), (u1, v0), (0.5 * (u0 + u1), 1.0)]):
                            lp[self.uv].uv = uv_c
                    except ValueError:
                        pass

    def add_curved_armor_shell(
        self, center, width, height, depth_curve, thickness, rot_euler, mat_idx, weights,
        cols=8, rows=5, waist_taper=1.0, uv_scale=(1.0, 1.0)
    ):
        """Builds a contoured curved Samurai O-Yoroi armor shell with optional waist taper & bevelled edges."""
        rot_m = Euler(rot_euler, 'XYZ').to_matrix().to_4x4()
        base_m = Matrix.Translation(Vector(center) * self.sf) @ rot_m

        def make_grid(z_off):
            grid = []
            for iy in range(rows + 1):
                v_f = iy / float(rows)
                z = (v_f - 0.5) * height * self.sf
                taper = waist_taper + (1.0 - waist_taper) * v_f
                row = []
                for ix in range(cols + 1):
                    u_f = ix / float(cols)
                    x = (u_f - 0.5) * width * taper * self.sf
                    # Smooth wrap around torso/limb with gentle top-edge tuck toward chest
                    tuck = 0.032 * (v_f ** 2) if (waist_taper < 0.99 and depth_curve > 0) else (-0.026 * (v_f ** 2) if (waist_taper < 0.99 and depth_curve < 0) else 0.0)
                    bend_y = (-depth_curve * (1.0 - (2.0 * u_f - 1.0) ** 2) + tuck) * self.sf
                    p = base_m @ Vector((x, bend_y + z_off, z))
                    vt = self.bm.verts.new(p)
                    self._w(vt, weights)
                    row.append(vt)
                grid.append(row)
            return grid

        front = make_grid(-0.5 * thickness * self.sf)
        back = make_grid(0.5 * thickness * self.sf)

        for iy in range(rows):
            for ix in range(cols):
                u0, u1 = (ix / cols) * uv_scale[0], ((ix + 1) / cols) * uv_scale[0]
                v0, v1 = (iy / rows) * uv_scale[1], ((iy + 1) / rows) * uv_scale[1]
                for grid, rev in ((front, False), (back, True)):
                    quad = (grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix])
                    if rev:
                        quad = tuple(reversed(quad))
                    try:
                        f = self.bm.faces.new(quad)
                        f.material_index = mat_idx
                        f.smooth = True
                        uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
                        if rev:
                            uvs = list(reversed(uvs))
                        for lp, uvc in zip(f.loops, uvs):
                            lp[self.uv].uv = uvc
                    except ValueError:
                        pass

        for ix in range(cols):
            for row_idx, rev in ((0, True), (rows, False)):
                q = (front[row_idx][ix], front[row_idx][ix + 1], back[row_idx][ix + 1], back[row_idx][ix])
                if rev:
                    q = tuple(reversed(q))
                try:
                    f = self.bm.faces.new(q)
                    f.material_index = mat_idx
                    f.smooth = False
                except ValueError:
                    pass
        for iy in range(rows):
            for col_idx, rev in ((0, False), (cols, True)):
                q = (front[iy][col_idx], front[iy + 1][col_idx], back[iy + 1][col_idx], back[iy][col_idx])
                if rev:
                    q = tuple(reversed(q))
                try:
                    f = self.bm.faces.new(q)
                    f.material_index = mat_idx
                    f.smooth = False
                except ValueError:
                    pass

    def add_flame_ribbon(self, spine_pts, width_pts, mat_idx, weights, thick=0.008, spline_samples=4):
        """Sculpts a sinuous Catmull-Rom 3D flame tongue with smooth S-curve & tapered tip."""
        pairs = list(zip(spine_pts, width_pts))
        if spline_samples > 1 and len(pairs) >= 3:
            pairs = catmull_rom(pairs, samples_per_seg=spline_samples)

        n = len(pairs)
        rings = []
        for i, (pt_raw, w_raw) in enumerate(pairs):
            p = Vector(pt_raw) * self.sf
            w = w_raw * self.sf
            if i == 0:
                tang = (Vector(pairs[1][0]) * self.sf - p).normalized()
            elif i == n - 1:
                tang = (p - Vector(pairs[i - 1][0]) * self.sf).normalized()
            else:
                tang = (Vector(pairs[i + 1][0]) * self.sf - Vector(pairs[i - 1][0]) * self.sf).normalized()
            if tang.length < 1e-5:
                tang = Vector((0, 0, 1))
            ref = Vector((0, 1, 0)) if abs(tang.y) < 0.90 else Vector((1, 0, 0))
            side = tang.cross(ref).normalized()
            norm = side.cross(tang).normalized()
            if w <= 0.002 * self.sf or i == n - 1:
                v = self.bm.verts.new(p)
                self._w(v, weights)
                rings.append([v])
            else:
                th = thick * self.sf * (1.0 - 0.70 * (i / max(1, n - 1)))
                pts4 = [p - side * w, p + norm * th, p + side * w, p - norm * th]
                vs = []
                for pt in pts4:
                    v = self.bm.verts.new(pt)
                    self._w(v, weights)
                    vs.append(v)
                rings.append(vs)

        for i in range(n - 1):
            r0, r1 = rings[i], rings[i + 1]
            v0, v1 = i / max(1, n - 1), (i + 1) / max(1, n - 1)
            if len(r0) == 4 and len(r1) == 4:
                for j in range(4):
                    jn = (j + 1) % 4
                    try:
                        f = self.bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                        f.material_index = mat_idx
                        f.smooth = True
                        u0, u1 = j / 4.0, (j + 1) / 4.0
                        for lp, uvc in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                            lp[self.uv].uv = uvc
                    except ValueError:
                        pass
            elif len(r0) == 4 and len(r1) == 1:
                tip = r1[0]
                for j in range(4):
                    jn = (j + 1) % 4
                    try:
                        f = self.bm.faces.new((r0[j], r0[jn], tip))
                        f.material_index = mat_idx
                        f.smooth = True
                        for lp, uvc in zip(f.loops, [(0.25, v0), (0.75, v0), (0.5, 1.0)]):
                            lp[self.uv].uv = uvc
                    except ValueError:
                        pass

    def add_blade_loft(self, slices, mat_blade, mat_edge, weights):
        """Sculpts a crisp Japanese Odachi curved sword blade with spine, shinogi ridge, and razor ha edge."""
        rings = []
        for pos, _, edge_dir, sp_w, bl_w in slices:
            p = Vector(pos) * self.sf
            ed = Vector(edge_dir).normalized()
            up_guess = Vector((1, 0, 0)) if abs(ed.x) < 0.85 else Vector((0, 0, 1))
            side = ed.cross(up_guess).normalized()
            if side.length < 1e-4:
                side = Vector((1, 0, 0))
            pts = [
                p - ed * (bl_w * 0.25 * self.sf) + side * (sp_w * 0.5 * self.sf),
                p - ed * (bl_w * 0.25 * self.sf) - side * (sp_w * 0.5 * self.sf),
                p + ed * (bl_w * 0.35 * self.sf) - side * (sp_w * 0.68 * self.sf),
                p + ed * (bl_w * self.sf),
                p + ed * (bl_w * 0.35 * self.sf) + side * (sp_w * 0.68 * self.sf),
            ]
            vs = []
            for pt in pts:
                v = self.bm.verts.new(pt)
                self._w(v, weights)
                vs.append(v)
            rings.append(vs)

        try:
            f0 = self.bm.faces.new(list(reversed(rings[0])))
            f0.material_index = mat_blade
            f0.smooth = False
        except ValueError:
            pass

        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            for j in range(5):
                jn = (j + 1) % 5
                m_idx = mat_edge if j in (2, 3) else mat_blade
                try:
                    f = self.bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                    f.material_index = m_idx
                    f.smooth = False
                except ValueError:
                    pass

        try:
            ft = self.bm.faces.new(rings[-1])
            ft.material_index = mat_edge
            ft.smooth = False
        except ValueError:
            pass

    def build_object(self, arm_obj):
        mesh = bpy.data.meshes.new(self.name)
        self.bm.normal_update()
        self.bm.to_mesh(mesh)
        self.bm.free()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        for m in self.mats:
            obj.data.materials.append(m)
        for vgn in self.vg_names:
            obj.vertex_groups.new(name=vgn)
        obj.parent = arm_obj
        mod = obj.modifiers.new("Armature", 'ARMATURE')
        mod.object = arm_obj
        return obj


# ---------------------------------------------------------------------------
# Main Builder
# ---------------------------------------------------------------------------
def build_hero_onijutsu_v6():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    bpy.ops.import_scene.gltf(filepath=DAIMYO_GLB)
    arm_obj = bpy.data.objects.get("Biped_hip")
    if not arm_obj:
        raise RuntimeError("Biped_hip armature missing from unit_daimyo.glb")

    body_obj = None
    for o in list(bpy.data.objects):
        if o.type == 'MESH':
            if o.name.startswith("Cube.021"):
                body_obj = o
                body_obj.name = "Onijutsu_Body"
            else:
                bpy.data.objects.remove(o, do_unlink=True)

    if not body_obj:
        raise RuntimeError("Cube.021 body mesh missing from unit_daimyo.glb")

    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    if arm_obj.animation_data:
        arm_obj.animation_data_clear()

    arm_obj.scale = (ARM_SCALE, ARM_SCALE, ARM_SCALE)
    bpy.context.view_layer.update()

    # Heroic broad warlord upper-body broadening + grounded feet at Z >= 0
    for v in body_obj.data.vertices:
        if v.co.z > 2.2:
            t = min(1.0, (v.co.z - 2.2) / 1.4)
            v.co.x *= 1.0 + 0.22 * t
            v.co.y *= 1.0 + 0.14 * t
        else:
            v.co.x *= 1.05
        if v.co.z < 0.0:
            v.co.z = 0.0

    for m in body_obj.data.materials:
        repaint_daimyo_body_to_onijutsu(m)

    # 2. Add Jaw + ForearmL bones cleanly in Edit Mode
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_obj.data.edit_bones

    def bw(name):
        return arm_obj.matrix_world @ eb[name].head.copy()

    head_w = bw("head")
    neck_w = bw("neck")
    chest_w = bw("chest")
    hip_w = bw("hip")
    armL_w = bw("arm_L")
    armR_w = bw("arm_R")
    forearmL_w = bw("forearm_L")
    forearmR_w = bw("forearm_R")
    handL_w = bw("hand_L")
    handR_w = bw("hand_R")
    legL_w = bw("leg_L")
    legR_w = bw("leg_R")

    jaw_hinge_w = head_w + Vector((0.0, -0.02, 0.06))
    jaw_b = eb.new("Jaw")
    jaw_b.head = jaw_hinge_w * INV_S
    jaw_b.tail = (jaw_hinge_w + Vector((0.0, -0.22, -0.04))) * INV_S
    jaw_b.parent = eb["head"]
    jaw_b.use_connect = False

    grab_b = eb.new("ForearmL")
    grab_b.head = (handL_w + Vector((0.0, -0.03, -0.05))) * INV_S
    grab_b.tail = (handL_w + Vector((0.0, -0.22, -0.05))) * INV_S
    grab_b.parent = eb["hand_L"]
    grab_b.use_connect = False

    bpy.ops.object.mode_set(mode='OBJECT')

    # 3. Materials
    mat_oni_skin = make_pbr_mat("Mat_OniCrimsonSkin", (0.48, 0.052, 0.040, 1.0), rough=0.45, metal=0.04, emissive=(0.38, 0.03, 0.01), em_str=0.08)
    mat_oni_dark = make_pbr_mat("Mat_OniShadowSkin", (0.16, 0.020, 0.020, 1.0), rough=0.55, metal=0.04)
    mat_obs_magma = make_obsidian_magma_mat("Mat_OniObsidianMagma", size=512, em_str=1.65)
    mat_crimson_lacq = make_pbr_mat("Mat_OniCrimsonLacquer", (0.32, 0.026, 0.022, 1.0), rough=0.30, metal=0.46, emissive=(0.45, 0.03, 0.01), em_str=0.14)
    mat_gold = make_pbr_mat("Mat_OniBurnishedGold", (0.82, 0.54, 0.14, 1.0), rough=0.28, metal=0.86, emissive=(0.70, 0.28, 0.03), em_str=0.18)
    mat_horn = make_horn_gradient_mat("Mat_OniGoldenIvoryHorn")
    mat_tusk = make_pbr_mat("Mat_OniIvoryTusk", (0.94, 0.89, 0.76, 1.0), rough=0.26, metal=0.05)
    mat_hair = make_pbr_mat("Mat_OniSumiMane", (0.040, 0.038, 0.046, 1.0), rough=0.66, metal=0.08)
    mat_eye = make_pbr_mat("Mat_OniMoltenGoldEye", (1.0, 0.65, 0.04, 1.0), rough=0.08, metal=0.0, emissive=(1.0, 0.42, 0.02), em_str=3.4)
    mat_mouth_glow = make_pbr_mat("Mat_OniInfernalThroat", (0.18, 0.018, 0.010, 1.0), rough=0.6, metal=0.0, emissive=(0.55, 0.06, 0.01), em_str=0.35)
    mat_claw = make_pbr_mat("Mat_OniClawHorn", (0.09, 0.05, 0.04, 1.0), rough=0.30, metal=0.35)
    mat_steel = make_pbr_mat("Mat_OniBlackSteel", (0.12, 0.12, 0.14, 1.0), rough=0.22, metal=0.92)
    mat_blade_edge = make_pbr_mat("Mat_OniMoltenEdge", (0.95, 0.42, 0.06, 1.0), rough=0.18, metal=0.65, emissive=(0.95, 0.30, 0.02), em_str=1.8)
    mat_sword_flame = make_flame_gradient_mat(
        "Mat_OniBladeFlame", color_base=(0.95, 0.18, 0.02), color_mid=(1.0, 0.42, 0.04), color_tip=(1.0, 0.72, 0.12), em_str=2.6
    )
    mat_halo_flame = make_flame_gradient_mat(
        "Mat_OniFireRingHalo", color_base=(0.95, 0.18, 0.02), color_mid=(1.0, 0.38, 0.03), color_tip=(1.0, 0.58, 0.06), em_str=2.6
    )

    sc = DemonWarlordSculptor("Hero_Onijutsu_Regalia", INV_S)
    m_skin = sc.add_mat(mat_oni_skin)
    m_dark_skin = sc.add_mat(mat_oni_dark)
    m_magma = sc.add_mat(mat_obs_magma)
    m_lacq = sc.add_mat(mat_crimson_lacq)
    m_gold = sc.add_mat(mat_gold)
    m_horn = sc.add_mat(mat_horn)
    m_tusk = sc.add_mat(mat_tusk)
    m_hair = sc.add_mat(mat_hair)
    m_eye = sc.add_mat(mat_eye)
    m_throat = sc.add_mat(mat_mouth_glow)
    m_claw = sc.add_mat(mat_claw)
    m_steel = sc.add_mat(mat_steel)
    m_edge = sc.add_mat(mat_blade_edge)
    m_bflame = sc.add_mat(mat_sword_flame)
    m_hflame = sc.add_mat(mat_halo_flame)

    w_head = [("head", 1.0)]
    w_jaw = [("Jaw", 1.0)]
    w_chest = [("chest", 1.0)]
    w_hip = [("hip", 1.0)]
    w_handL = [("hand_L", 1.0)]
    w_handR = [("hand_R", 1.0)]

    # -----------------------------------------------------------------------
    # A. MUSCULAR NECK, COHESIVE CRIMSON ONI FACE, FULLER INK MANE & U-HORNS
    # -----------------------------------------------------------------------
    # Thick muscular demon neck + sternocleidomastoid cords bridging cleanly into collar
    sc.add_lofted_tube([
        (neck_w + Vector((0.0, 0.02, -0.05)), 0.125),
        (neck_w + Vector((0.0, 0.01,  0.03)), 0.114),
        (head_w + Vector((0.0, 0.00,  0.05)), 0.104),
    ], m_skin, [("neck", 0.55), ("head", 0.45)], segs=14, spline_samples=2)
    for s in (-1.0, 1.0):
        sc.add_lofted_tube([
            (neck_w + Vector((s * 0.042, -0.068, -0.02)), 0.036),
            (head_w + Vector((s * 0.072,  0.012,  0.05)), 0.032),
        ], m_skin, [("neck", 0.5), ("head", 0.5)], segs=8)

    hc = head_w + Vector((0.0, -0.015, 0.145))
    # Sculpted Demon skull & upper face
    sc.add_ellipsoid(hc + Vector((0.0, 0.012, 0.012)), (0.126, 0.138, 0.138), (0.08, 0.0, 0.0), m_skin, w_head, segs=18, rings=12)
    # Cohesive smooth upper muzzle & cheek mask (no protruding cheek balls!)
    sc.add_ellipsoid(hc + Vector((0.0, -0.068, -0.040)), (0.098, 0.082, 0.050), (-0.08, 0.0, 0.0), m_skin, w_head, segs=16, rings=10)
    # Continuous sculpted brow ridge spanning across glabella with ZERO center crease seam!
    sc.add_lofted_tube([
        (hc + Vector((-0.112, -0.090, 0.052)), 0.018),
        (hc + Vector((-0.056, -0.126, 0.034)), 0.025),
        (hc + Vector(( 0.000, -0.128, 0.014)), 0.022),
        (hc + Vector(( 0.056, -0.126, 0.034)), 0.025),
        (hc + Vector(( 0.112, -0.090, 0.052)), 0.018),
    ], m_skin, w_head, segs=10, spline_samples=3)
    # Smoothly blended nose bridge & flared demon nostrils (nested into glabella!)
    sc.add_lofted_tube([
        (hc + Vector((0.0, -0.118,  0.026)), 0.024),
        (hc + Vector((0.0, -0.136,  0.002)), 0.024),
        (hc + Vector((0.0, -0.148, -0.020)), 0.030),
        (hc + Vector((0.0, -0.138, -0.036)), 0.024),
    ], m_skin, w_head, segs=10, squash=(1.15, 0.82), spline_samples=2)
    # Dark blood-crimson inner mouth cavity
    sc.add_ellipsoid(hc + Vector((0.0, -0.082, -0.068)), (0.058, 0.058, 0.036), (0.0, 0.0, 0.0), m_throat, w_head, segs=10, rings=6)

    for s in (-1.0, 1.0):
        # Soft recessed eye-shadow (positioned laterally away from nose bridge!)
        sc.add_ellipsoid(hc + Vector((s * 0.058, -0.115, 0.008)), (0.028, 0.016, 0.014), (0.0, s * 0.34, -s * 0.22), m_dark_skin, w_head, segs=10, rings=6)
        # Narrow slanted fierce molten-gold predator eyes!
        sc.add_ellipsoid(hc + Vector((s * 0.058, -0.124, 0.008)), (0.023, 0.011, 0.008), (0.0, s * 0.36, -s * 0.25), m_eye, w_head, segs=10, rings=6)
        # Smooth cheekbone flare blended flush into skull
        sc.add_ellipsoid(hc + Vector((s * 0.072, -0.056, -0.024)), (0.048, 0.054, 0.028), (0.10, s * 0.18, -s * 0.45), m_skin, w_head, segs=12, rings=8)
        # Sleek pointed Demon Ears
        sc.add_lofted_tube([
            (hc + Vector((s * 0.116, -0.005, 0.004)), 0.024),
            (hc + Vector((s * 0.178,  0.030, 0.032)), 0.014),
            (hc + Vector((s * 0.230,  0.058, 0.064)), 0.002),
        ], m_skin, w_head, segs=8, squash=(0.6, 1.2), spline_samples=2)

        # Upper teeth & sharp fangs
        for fx, fy, flen, frad in ((0.048, -0.132, 0.028, 0.009), (0.024, -0.142, 0.018, 0.007), (0.008, -0.145, 0.016, 0.006)):
            fb = hc + Vector((s * fx, fy, -0.054))
            sc.add_lofted_tube([(fb, frad), (fb + Vector((0.0, -0.004, -flen)), 0.0016)], m_tusk, w_head, segs=6)

        # TWIN SMOOTH CATMULL-ROM RIBBED GOLDEN-IVORY ONI HORNS (U-arc matching icon!)
        sc.add_lofted_tube([
            (hc + Vector((s * 0.068, -0.058, 0.088)), 0.044),
            (hc + Vector((s * 0.138, -0.052, 0.148)), 0.037),
            (hc + Vector((s * 0.194, -0.034, 0.238)), 0.030),
            (hc + Vector((s * 0.212, -0.016, 0.345)), 0.022),
            (hc + Vector((s * 0.194, -0.010, 0.448)), 0.014),
            (hc + Vector((s * 0.152, -0.020, 0.535)), 0.0022),
        ], m_horn, w_head, segs=12, ridged=True, spline_samples=3)

    # Articulated Lower `Jaw` Bone + Strong Chin + Twin Upward Curved Ivory Tusks
    jc = hc + Vector((0.0, -0.072, -0.088))
    sc.add_ellipsoid(jc, (0.082, 0.086, 0.036), (-0.08, 0.0, 0.0), m_skin, w_jaw, segs=12, rings=7)
    sc.add_ellipsoid(jc + Vector((0.0, -0.058, -0.014)), (0.042, 0.032, 0.026), (0.18, 0.0, 0.0), m_skin, w_jaw, segs=10, rings=6)
    sc.add_ellipsoid(jc + Vector((0.0, -0.008, 0.018)), (0.044, 0.052, 0.014), (0.0, 0.0, 0.0), m_throat, w_jaw, segs=8, rings=4)
    for s in (-1.0, 1.0):
        sc.add_lofted_tube([
            (jc + Vector((s * 0.054, -0.062, 0.006)), 0.014),
            (jc + Vector((s * 0.070, -0.078, 0.040)), 0.010),
            (jc + Vector((s * 0.065, -0.074, 0.074)), 0.005),
            (jc + Vector((s * 0.054, -0.064, 0.095)), 0.0016),
        ], m_tusk, w_jaw, segs=7, spline_samples=2)
        for fx, fy, flen in ((0.028, -0.070, 0.018), (0.010, -0.074, 0.016)):
            fb = jc + Vector((s * fx, fy, 0.010))
            sc.add_lofted_tube([(fb, 0.006), (fb + Vector((0.0, -0.003, flen)), 0.0016)], m_tusk, w_jaw, segs=5)

    # Lush ~35% Fuller Swept-Back Catmull-Rom Sumi-Ink Hair Mane (dramatic wild ink locks behind horns & ears!)
    sc.add_ellipsoid(hc + Vector((0.0, 0.052, 0.055)), (0.145, 0.132, 0.125), (-0.22, 0.0, 0.0), m_hair, w_head, segs=14, rings=8)
    hair_locks = [
        # (start_off, mid_off, tip_off, r0, r1)
        (( 0.00,  0.02, 0.11), ( 0.00,  0.06, 0.26), (-0.02,  0.11, 0.39), 0.072, 0.042),
        ((-0.05,  0.03, 0.10), (-0.08,  0.07, 0.24), (-0.06,  0.12, 0.36), 0.066, 0.038),
        (( 0.05,  0.03, 0.10), ( 0.08,  0.07, 0.24), ( 0.06,  0.12, 0.36), 0.066, 0.038),
        ((-0.09,  0.04, 0.08), (-0.16,  0.08, 0.19), (-0.13,  0.14, 0.29), 0.058, 0.032),
        (( 0.09,  0.04, 0.08), ( 0.16,  0.08, 0.19), ( 0.13,  0.14, 0.29), 0.058, 0.032),
        ((-0.10,  0.05, 0.04), (-0.21,  0.09, 0.09), (-0.28,  0.13, 0.18), 0.054, 0.028),
        (( 0.10,  0.05, 0.04), ( 0.21,  0.09, 0.09), ( 0.28,  0.13, 0.18), 0.054, 0.028),
        ((-0.10,  0.06, 0.00), (-0.21,  0.10, 0.02), (-0.31,  0.13, 0.10), 0.052, 0.026),
        (( 0.10,  0.06, 0.00), ( 0.21,  0.10, 0.02), ( 0.31,  0.13, 0.10), 0.052, 0.026),
        ((-0.10,  0.05, -0.04), (-0.21,  0.08, -0.05), (-0.29,  0.11, 0.02), 0.048, 0.024),
        (( 0.10,  0.05, -0.04), ( 0.21,  0.08, -0.05), ( 0.29,  0.11, 0.02), 0.048, 0.024),
        ((-0.08,  0.07, -0.07), (-0.17,  0.11, -0.10), (-0.24,  0.14, -0.06), 0.044, 0.022),
        (( 0.08,  0.07, -0.07), ( 0.17,  0.11, -0.10), ( 0.24,  0.14, -0.06), 0.044, 0.022),
        ((-0.05,  0.09, 0.04), (-0.10,  0.17, 0.08), (-0.12,  0.24, 0.16), 0.058, 0.030),
        (( 0.05,  0.09, 0.04), ( 0.10,  0.17, 0.08), ( 0.12,  0.24, 0.16), 0.058, 0.030),
        (( 0.00,  0.10, 0.00), ( 0.00,  0.19, -0.05), ( 0.00,  0.25, -0.16), 0.060, 0.028),
    ]
    for s_o, m_o, t_o, r0, r1 in hair_locks:
        p0 = hc + Vector(s_o)
        p1 = hc + Vector(m_o)
        p2 = hc + Vector(t_o)
        sc.add_lofted_tube([(p0, r0), (p1, r1), (p2, 0.002)], m_hair, [("head", 0.85), ("neck", 0.15)], segs=7, squash=(1.25, 0.68), spline_samples=2)

    # -----------------------------------------------------------------------
    # B. SNUG CHARRED OBSIDIAN O-YOROI CUIRASS, RAISED NODOWA & KUSAZURI
    # -----------------------------------------------------------------------
    # Broad heroic Do breastplate hugging ribcage closely with clean gold top edging (no flat gray lip!)
    sc.add_curved_armor_shell(
        center=chest_w + Vector((0.0, -0.130, 0.115)),
        width=0.45, height=0.40, depth_curve=0.132, thickness=0.022,
        rot_euler=(-0.10, 0.0, 0.0), mat_idx=m_magma, weights=[("chest", 0.80), ("spine1", 0.20)],
        cols=10, rows=7, waist_taper=0.78, uv_scale=(1.0, 1.0)
    )
    # Crisp burnished gold trim framing top edge of front breastplate
    sc.add_curved_armor_shell(
        center=chest_w + Vector((0.0, -0.115, 0.305)),
        width=0.43, height=0.024, depth_curve=0.125, thickness=0.025,
        rot_euler=(-0.12, 0.0, 0.0), mat_idx=m_gold, weights=w_chest,
        cols=10, rows=1
    )
    sc.add_curved_armor_shell(
        center=chest_w + Vector((0.0, 0.145, 0.115)),
        width=0.43, height=0.39, depth_curve=-0.118, thickness=0.022,
        rot_euler=(0.06, 0.0, 0.0), mat_idx=m_magma, weights=[("chest", 0.80), ("spine1", 0.20)],
        cols=10, rows=7, waist_taper=0.78, uv_scale=(1.0, 1.0)
    )
    # Raised layered crimson-gold Nodowa throat-guard collar closing neck-to-chest gap!
    sc.add_curved_armor_shell(
        center=chest_w + Vector((0.0, -0.088, 0.352)),
        width=0.34, height=0.082, depth_curve=0.115, thickness=0.022,
        rot_euler=(-0.48, 0.0, 0.0), mat_idx=m_lacq, weights=[("chest", 0.75), ("neck", 0.25)], cols=8, rows=2
    )
    sc.add_curved_armor_shell(
        center=chest_w + Vector((0.0, -0.098, 0.382)),
        width=0.33, height=0.026, depth_curve=0.112, thickness=0.025,
        rot_euler=(-0.48, 0.0, 0.0), mat_idx=m_gold, weights=[("chest", 0.75), ("neck", 0.25)], cols=8, rows=1
    )
    sc.add_curved_armor_shell(
        center=chest_w + Vector((0.0, -0.105, 0.326)),
        width=0.35, height=0.022, depth_curve=0.115, thickness=0.024,
        rot_euler=(-0.50, 0.0, 0.0), mat_idx=m_gold, weights=w_chest, cols=8, rows=1
    )

    # Heavy Crimson-Gold Waist Obi Belt
    sc.add_ellipsoid(hip_w + Vector((0.0, 0.0, 0.10)), (0.242, 0.182, 0.058), (0.0, 0.0, 0.0), m_lacq, [("hip", 0.65), ("spine", 0.35)], segs=18, rings=6)
    sc.add_ellipsoid(hip_w + Vector((0.0, -0.172, 0.10)), (0.056, 0.028, 0.044), (0.0, 0.0, 0.0), m_gold, w_hip, segs=10, rings=6)

    # Flared Layered Kusazuri Thigh Tassets (consistent crimson-lacquer & obsidian plates + gold trim!)
    kusazuri_configs = [
        (-0.145, -0.165, -0.18, -0.22, 0.21, [("hip", 0.55), ("thigh_R", 0.45)]),
        ( 0.145, -0.165, -0.18,  0.22, 0.21, [("hip", 0.55), ("thigh_L", 0.45)]),
        (-0.225, -0.015,  0.00, -1.48, 0.24, [("hip", 0.50), ("thigh_R", 0.50)]),
        ( 0.225, -0.015,  0.00,  1.48, 0.24, [("hip", 0.50), ("thigh_L", 0.50)]),
        ( 0.000,  0.178,  0.20,  3.14, 0.30, w_hip),
    ]
    for cx_o, cy_o, rx, rz, kw, kw_list in kusazuri_configs:
        for tier in range(3):
            tz = 0.03 - tier * 0.112
            flare = 1.0 + tier * 0.11
            dir_v = Vector((cx_o, cy_o, 0.0)) * flare
            pos = hip_w + Vector((dir_v.x, dir_v.y, tz))
            mat_t = m_lacq if tier != 1 else m_magma
            sc.add_curved_armor_shell(
                center=pos, width=kw * (1.0 + tier * 0.05), height=0.112, depth_curve=0.028,
                thickness=0.018, rot_euler=(rx, 0.0, rz), mat_idx=mat_t, weights=kw_list, cols=5, rows=2, uv_scale=(0.55, 0.45)
            )
            sc.add_curved_armor_shell(
                center=pos + Vector((0.0, 0.0, -0.050)), width=kw * (1.0 + tier * 0.05) + 0.008, height=0.018,
                depth_curve=0.029, thickness=0.020, rot_euler=(rx, 0.0, rz), mat_idx=m_gold, weights=kw_list, cols=5, rows=1
            )

    # -----------------------------------------------------------------------
    # C. LAYERED SODE SHOULDER GUARDS, BRACERS, GREAVES & 5-CLAWED HANDS
    # -----------------------------------------------------------------------
    for s, bn_arm, bn_sh, pos_a, bn_fa, pos_fa, bn_h, pos_h in (
        ( 1.0, "arm_L", "shoulder_L", armL_w, "forearm_L", forearmL_w, "hand_L", handL_w),
        (-1.0, "arm_R", "shoulder_R", armR_w, "forearm_R", forearmR_w, "hand_R", handR_w),
    ):
        w_sode = [(bn_arm, 0.78), (bn_sh, 0.22)]
        for tier in range(4):
            tz = 0.095 - tier * 0.072
            tx = s * (0.142 + tier * 0.024)
            p_sode = pos_a + Vector((tx, 0.005, tz))
            rz = s * 1.5708
            rx = -0.26 - tier * 0.05
            m_sode = m_magma if tier in (0, 2) else m_lacq
            sc.add_curved_armor_shell(
                center=p_sode, width=0.285 - tier * 0.014, height=0.092, depth_curve=0.056,
                thickness=0.021, rot_euler=(rx, 0.0, rz), mat_idx=m_sode, weights=w_sode, cols=6, rows=2, uv_scale=(0.55, 0.45)
            )
            sc.add_curved_armor_shell(
                center=p_sode + Vector((s * 0.010, 0.0, -0.040)), width=0.290 - tier * 0.014, height=0.020,
                depth_curve=0.057, thickness=0.023, rot_euler=(rx, 0.0, rz), mat_idx=m_gold, weights=w_sode, cols=6, rows=1
            )
        # Shoulder flame plume rising behind shoulder (Catmull-Rom smooth S-curve!)
        sh_f0 = pos_a + Vector((s * 0.11, 0.05, 0.12))
        sc.add_flame_ribbon([
            sh_f0,
            sh_f0 + Vector((s * 0.08, 0.03, 0.10)),
            sh_f0 + Vector((s * 0.14, 0.05, 0.21)),
            sh_f0 + Vector((s * 0.08, 0.07, 0.33)),
        ], [0.050, 0.042, 0.024, 0.002], m_hflame, w_sode, thick=0.011, spline_samples=3)

        # Forearm Kote Bracer
        mid_fa = pos_fa.lerp(pos_h, 0.45)
        fa_dir = (pos_h - pos_fa).normalized()
        fa_rot = fa_dir.to_track_quat('-Z', 'Y').to_euler()
        sc.add_curved_armor_shell(
            center=mid_fa + Vector((s * 0.035, -0.025, 0.0)), width=0.145, height=0.22, depth_curve=0.044,
            thickness=0.018, rot_euler=(fa_rot.x, fa_rot.y, s * 1.15), mat_idx=m_magma, weights=[(bn_fa, 1.0)], cols=5, rows=3, uv_scale=(0.55, 0.65)
        )
        sc.add_curved_armor_shell(
            center=pos_fa + Vector((s * 0.055, 0.035, 0.02)), width=0.09, height=0.11, depth_curve=0.02,
            thickness=0.016, rot_euler=(0.3, 0.0, s * 1.4), mat_idx=m_gold, weights=[(bn_fa, 1.0)], cols=4, rows=2
        )

        # Sculpted Crimson Demon Hand + 5 Clawed Fingers
        hc_palm = pos_h + Vector((0.0, -0.025, -0.035))
        sc.add_ellipsoid(hc_palm, (0.055, 0.050, 0.062), (0.0, 0.0, 0.0), m_skin, [(bn_h, 1.0)], segs=12, rings=7)
        for fx in (-0.036, -0.012, 0.012, 0.036):
            fb = hc_palm + Vector((s * fx, -0.022, -0.052))
            fm = fb + Vector((s * fx * 0.25, -0.032, -0.048))
            ft = fm + Vector((-s * 0.012, -0.008, -0.044))
            sc.add_lofted_tube([(fb, 0.015), (fm, 0.011), (ft, 0.002)], m_skin, [(bn_h, 1.0)], segs=6, spline_samples=2)
            sc.add_lofted_tube([(fm + Vector((0, -0.004, -0.015)), 0.009), (ft + Vector((-s * 0.006, 0.005, -0.022)), 0.0015)], m_claw, [(bn_h, 1.0)], segs=5)
        tb = hc_palm + Vector((-s * 0.042, -0.032, -0.022))
        tm = tb + Vector((-s * 0.034, -0.030, -0.032))
        tt = tm + Vector((s * 0.006, -0.010, -0.036))
        sc.add_lofted_tube([(tb, 0.016), (tm, 0.011), (tt, 0.002)], m_claw, [(bn_h, 1.0)], segs=6, spline_samples=2)

    # Shin Suneate Greaves
    for s, bn_leg, pos_l in ((1.0, "leg_L", legL_w), (-1.0, "leg_R", legR_w)):
        sc.add_curved_armor_shell(
            center=pos_l + Vector((s * 0.025, -0.075, -0.22)), width=0.145, height=0.34, depth_curve=0.048,
            thickness=0.018, rot_euler=(0.08, 0.0, s * 0.15), mat_idx=m_magma, weights=[(bn_leg, 1.0)], cols=5, rows=4, uv_scale=(0.5, 0.7)
        )
        sc.add_curved_armor_shell(
            center=pos_l + Vector((s * 0.025, -0.088, -0.04)), width=0.125, height=0.085, depth_curve=0.042,
            thickness=0.020, rot_euler=(-0.15, 0.0, s * 0.15), mat_idx=m_gold, weights=[(bn_leg, 1.0)], cols=5, rows=2
        )

    # -----------------------------------------------------------------------
    # D. BLAZING LAVA-FLAMING GIANT ODACHI WARBLADE (`hand_R`)
    # -----------------------------------------------------------------------
    # Sweeps heroically across waist/lower torso (-X -> +X) at low-ready angle (never blocking face/chest!)
    grip_c = handR_w + Vector((-0.01, -0.035, -0.040))
    blade_axis = Vector((0.64, -0.75, 0.16)).normalized()
    edge_axis = Vector((-0.18, -0.35, -0.92)).normalized()
    edge_axis = (edge_axis - blade_axis * edge_axis.dot(blade_axis)).normalized()

    pommel_p = grip_c - blade_axis * 0.40
    tsuba_p = grip_c + blade_axis * 0.11
    sc.add_lofted_tube([
        (pommel_p, 0.022),
        (grip_c, 0.023),
        (tsuba_p, 0.025),
    ], m_hair, w_handR, segs=10, ridged=True, squash=(1.2, 0.78))

    # Golden Kashira Ring Pommel
    ring_pts = []
    for ri in range(15):
        ang = (ri / 14.0) * math.tau
        rp = pommel_p - blade_axis * 0.038 + edge_axis * (math.cos(ang) * 0.034) + blade_axis * (math.sin(ang) * 0.034)
        ring_pts.append((rp, 0.0085))
    sc.add_lofted_tube(ring_pts, m_gold, w_handR, segs=7, cap_start=False)

    # Ornate Gold Tsuba
    tsuba_n = blade_axis.to_track_quat('Z', 'Y').to_euler()
    sc.add_ellipsoid(tsuba_p, (0.072, 0.058, 0.015), tsuba_n, m_gold, w_handR, segs=14, rings=5)

    # Curved Odachi Blade (1.40m with upward sori curve)
    blade_slices = []
    n_bs = 18
    blade_len = 1.40
    for bi in range(n_bs):
        t = bi / float(n_bs - 1)
        curve_up = -edge_axis * (0.14 * (t ** 1.85))
        b_pos = tsuba_p + blade_axis * (t * blade_len) + curve_up
        taper = 1.0 if t < 0.84 else max(0.08, 1.0 - ((t - 0.84) / 0.16) ** 1.4)
        sp_w = 0.018 * (1.0 - 0.45 * t) * taper
        bl_w = (0.086 + 0.014 * math.sin(t * math.pi)) * taper
        blade_slices.append((b_pos, blade_axis, edge_axis, sp_w, bl_w))
    sc.add_blade_loft(blade_slices, m_steel, m_edge, w_handR)

    # Sinuous Streaming Lava Flame Ribbons flowing organically along the Odachi blade toward the tip!
    side_perp = blade_axis.cross(edge_axis).normalized()
    for fi in range(11):
        t_start = 0.05 + fi * 0.082
        curve_up = -edge_axis * (0.14 * (t_start ** 1.85))
        fb0 = tsuba_p + blade_axis * (t_start * blade_len) + curve_up + edge_axis * 0.015
        f_len = 0.24 + 0.09 * math.sin(fi * 1.4)
        f_sign = 1.0 if fi % 2 == 0 else -1.0
        flow = (-edge_axis * 0.35 + blade_axis * 0.88 + side_perp * (f_sign * 0.16)).normalized()
        fb1 = fb0 + flow * (f_len * 0.35) + side_perp * (f_sign * 0.024) - edge_axis * 0.02
        fb2 = fb0 + flow * (f_len * 0.70) - side_perp * (f_sign * 0.018) + Vector((0.0, 0.0, 0.05))
        fb3 = fb0 + flow * f_len + Vector((0.0, 0.0, 0.11))
        sc.add_flame_ribbon([fb0, fb1, fb2, fb3], [0.028, 0.024, 0.013, 0.002], m_bflame, w_handR, thick=0.007, spline_samples=4)

    # -----------------------------------------------------------------------
    # E. CRIMSON-GOLD DEMON FIRE-RING HALO BEHIND SHOULDERS (`chest`)
    # -----------------------------------------------------------------------
    halo_center = chest_w + Vector((0.0, 0.24, 0.58))
    halo_r = 0.50
    halo_core_pts = []
    for hi in range(37):
        ang = (hi / 36.0) * math.tau
        hp = halo_center + Vector((math.cos(ang) * halo_r, 0.0, math.sin(ang) * halo_r))
        halo_core_pts.append((hp, 0.016))
    sc.add_lofted_tube(halo_core_pts, m_hflame, w_chest, segs=7, cap_start=False)

    # 28 Tangent-Sweeping Hellfire Wisps hugging the circle & billowing upward like living fire!
    for wi in range(28):
        ang = (wi / 28.0) * math.tau
        rad_dir = Vector((math.cos(ang), 0.0, math.sin(ang)))
        tan_dir = Vector((-math.sin(ang), 0.0, math.cos(ang)))
        p0 = halo_center + rad_dir * (halo_r - 0.008)
        wisp_len = 0.20 + 0.08 * ((wi % 4) / 3.0)
        y_wave = 0.018 * (1.0 if wi % 2 == 0 else -1.0)
        up_lift = Vector((0.0, 0.0, 0.06))
        p1 = p0 + tan_dir * (wisp_len * 0.42) + rad_dir * (wisp_len * 0.14) + Vector((0.0, y_wave, 0.02))
        p2 = p0 + tan_dir * (wisp_len * 0.78) + rad_dir * (wisp_len * 0.24) + Vector((0.0, -y_wave * 0.6, 0.05))
        p3 = p0 + tan_dir * (wisp_len * 1.05) + rad_dir * (wisp_len * 0.28) + up_lift
        sc.add_flame_ribbon([p0, p1, p2, p3], [0.032, 0.026, 0.014, 0.002], m_hflame, w_chest, thick=0.007, spline_samples=4)

    regalia_obj = sc.build_object(arm_obj)

    total_tris = 0
    for o in (body_obj, regalia_obj):
        t = sum(len(p.vertices) - 2 for p in o.data.polygons)
        total_tris += t
        print(f"MESH {o.name}: verts={len(o.data.vertices)}, tris={t}")
    print(f"TOTAL TRIS: {total_tris}")

    # -----------------------------------------------------------------------
    # 4. ALL 9 NON-LINEAR BIOMECHANICAL ANIMATIONS
    # -----------------------------------------------------------------------
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'XYZ'

    keyed_bones = [
        "hip", "spine", "spine1", "chest", "neck", "head", "Jaw",
        "shoulder_L", "arm_L", "forearm_L", "hand_L",
        "shoulder_R", "arm_R", "forearm_R", "hand_R",
        "thigh_L", "leg_L", "foot_L",
        "thigh_R", "leg_R", "foot_R",
    ]

    def reset_pose():
        for pb in arm_obj.pose.bones:
            pb.location = (0, 0, 0)
            pb.rotation_euler = (0, 0, 0)
            pb.scale = (1, 1, 1)

    def rot(bn, rx, ry, rz):
        pb = arm_obj.pose.bones.get(bn)
        if pb:
            pb.rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz))

    def loc_w(bn, x, y, z):
        pb = arm_obj.pose.bones.get(bn)
        if pb:
            pb.location = (x * INV_S, y * INV_S, z * INV_S)

    def make_clip(name, n_frames, fn):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        for f in range(n_frames + 1):
            reset_pose()
            fn(f / float(n_frames))
            for bn in keyed_bones:
                pb = arm_obj.pose.bones.get(bn)
                if pb:
                    pb.keyframe_insert(data_path="rotation_euler", frame=f + 1)
                    if bn == "hip":
                        pb.keyframe_insert(data_path="location", frame=f + 1)
        tr = arm_obj.animation_data.nla_tracks.new()
        tr.name = name
        st = tr.strips.new(name, 1, act)
        st.action_frame_start = 1
        st.action_frame_end = n_frames + 1
        return act

    # 1. IDLE: Fierce snarl breathing, chest expansion, blade held low-ready across waist (clear of chest/face)
    def anim_idle(t):
        b = asym_breath(t)
        sway = math.sin(t * math.tau)
        loc_w("hip", sway * 0.015, 0.0, b * 0.025)
        rot("hip", 2.0, sway * 1.5, sway * 2.0)
        rot("spine", 4.0 + b * 2.5, 0.0, 0.0)
        rot("chest", 5.0 + b * 3.5, 0.0, -sway * 3.0)
        rot("head", -7.0 - b * 2.5, sway * 4.0, math.sin(t * math.tau * 0.5) * 4.0)
        rot("Jaw", 5.0 + b * 6.0, 0.0, 0.0)
        rot("shoulder_L", 0.0, 0.0, -4.0)
        rot("arm_L", -8.0 + b * 4.0, 0.0, -16.0 - b * 3.0)
        rot("forearm_L", -26.0 - b * 5.0, 0.0, 0.0)
        rot("shoulder_R", 0.0, 0.0, 4.0)
        rot("arm_R", -6.0 + b * 3.5, 0.0, 22.0 + b * 3.0)
        rot("forearm_R", -16.0 + b * 4.0, 0.0, 0.0)
        rot("hand_R", 6.0, -4.0, -6.0)
        rot("thigh_L", -4.0, 0.0, -4.0)
        rot("leg_L", 6.0, 0.0, 0.0)
        rot("thigh_R", 4.0, 0.0, 4.0)
        rot("leg_R", 4.0, 0.0, 0.0)

    # 2. WALK: Heavy intimidating warlord march
    def anim_walk(t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        bob = (1.0 - abs(c)) * 0.055 - 0.02
        loc_w("hip", 0.0, 0.0, bob)
        rot("hip", 5.0, s * 2.5, s * 7.0)
        rot("spine", 6.0, 0.0, -s * 4.0)
        rot("chest", 7.0, 0.0, -s * 11.0)
        rot("head", -9.0, 0.0, s * 5.0)
        rot("Jaw", 8.0 + abs(s) * 6.0, 0.0, 0.0)
        rot("thigh_L", s * 28.0, 0.0, -3.0)
        rot("leg_L", max(0.0, -c) * 34.0 + 4.0, 0.0, 0.0)
        rot("foot_L", -s * 14.0 - max(0.0, -c) * 10.0, 0.0, 0.0)
        rot("thigh_R", -s * 28.0, 0.0, 3.0)
        rot("leg_R", max(0.0, c) * 34.0 + 4.0, 0.0, 0.0)
        rot("foot_R", s * 14.0 - max(0.0, c) * 10.0, 0.0, 0.0)
        rot("arm_L", -s * 24.0 - 10.0, 0.0, -14.0)
        rot("forearm_L", -26.0 - max(0.0, -s) * 12.0, 0.0, 0.0)
        rot("arm_R", s * 16.0 - 8.0, 0.0, 22.0)
        rot("forearm_R", -16.0 - max(0.0, s) * 8.0, 0.0, 0.0)
        rot("hand_R", 6.0, -4.0, -6.0)

    # 3. RUN: Ferocious forward-leaning battle charge
    def anim_run(t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        bob = abs(s) * 0.095 - 0.045
        loc_w("hip", 0.0, 0.0, bob)
        rot("hip", 10.0, s * 3.0, s * 9.0)
        rot("spine", 12.0, 0.0, -s * 5.0)
        rot("chest", 14.0, 0.0, -s * 15.0)
        rot("head", -20.0, 0.0, s * 7.0)
        rot("Jaw", 16.0 + abs(s) * 10.0, 0.0, 0.0)
        rot("thigh_L", s * 44.0, 0.0, -4.0)
        rot("leg_L", max(0.0, -c) * 48.0 + 8.0, 0.0, 0.0)
        rot("foot_L", -s * 18.0, 0.0, 0.0)
        rot("thigh_R", -s * 44.0, 0.0, 4.0)
        rot("leg_R", max(0.0, c) * 48.0 + 8.0, 0.0, 0.0)
        rot("foot_R", s * 18.0, 0.0, 0.0)
        rot("arm_L", -s * 36.0 - 18.0, 0.0, -18.0)
        rot("forearm_L", -40.0, 0.0, 0.0)
        rot("arm_R", 24.0 + s * 14.0, 0.0, 30.0)
        rot("forearm_R", -18.0, 0.0, 0.0)
        rot("hand_R", -14.0, -12.0, 10.0)

    # 4. ATTACK: Devastating overhead-to-diagonal cleave (blade swings clearly outside head/horns!)
    def anim_attack(t):
        if t < 0.34:
            k = ease_out_cubic(t / 0.34)
            loc_w("hip", 0.0, 0.04 * k, 0.04 * k)
            rot("chest", -18.0 * k, 0.0, 28.0 * k)
            rot("head", -14.0 * k, 0.0, -14.0 * k)
            rot("Jaw", 36.0 * k, 0.0, 0.0)
            rot("arm_R", -98.0 * k, -22.0 * k, 46.0 * k)
            rot("forearm_R", -20.0 * k, 0.0, 0.0)
            rot("hand_R", -16.0 * k, 0.0, -10.0 * k)
            rot("arm_L", -42.0 * k, 0.0, -24.0 * k)
            rot("forearm_L", -30.0 * k, 0.0, 0.0)
        elif t < 0.58:
            k = ease_in_cubic((t - 0.34) / 0.24)
            loc_w("hip", 0.0, -0.10 * k + 0.04 * (1 - k), -0.06 * k)
            rot("hip", 8.0 * k, 0.0, -16.0 * k)
            rot("chest", -18.0 + 50.0 * k, 0.0, 28.0 - 64.0 * k)
            rot("head", -14.0 + 20.0 * k, 0.0, -14.0 + 26.0 * k)
            rot("Jaw", 36.0 - 18.0 * k, 0.0, 0.0)
            rot("arm_R", -98.0 + 132.0 * k, -22.0 * (1 - k), 46.0 - 52.0 * k)
            rot("forearm_R", -32.0 + 18.0 * k, 0.0, 0.0)
            rot("hand_R", -16.0 + 28.0 * k, -10.0 * k, -10.0)
            rot("arm_L", -42.0 + 62.0 * k, 0.0, -24.0)
            rot("forearm_L", -30.0, 0.0, 0.0)
        else:
            inv = 1.0 - smootherstep((t - 0.58) / 0.42)
            loc_w("hip", 0.0, -0.10 * inv, -0.06 * inv)
            rot("hip", 8.0 * inv, 0.0, -16.0 * inv)
            rot("chest", 32.0 * inv, 0.0, -36.0 * inv)
            rot("Jaw", 18.0 * inv + 5.0, 0.0, 0.0)
            rot("arm_R", 32.0 * inv - 6.0 * (1 - inv), 0.0, -6.0 * inv + 22.0 * (1 - inv))
            rot("forearm_R", -14.0 * inv - 16.0 * (1 - inv), 0.0, 0.0)
            rot("arm_L", 20.0 * inv - 8.0 * (1 - inv), 0.0, -24.0 * inv - 16.0 * (1 - inv))

    # 5. ATTACK2: Brutal sweeping backhand horizontal slash
    def anim_attack2(t):
        if t < 0.30:
            k = ease_out_cubic(t / 0.30)
            rot("hip", 4.0 * k, 0.0, -22.0 * k)
            rot("chest", 10.0 * k, 0.0, -34.0 * k)
            rot("Jaw", 34.0 * k, 0.0, 0.0)
            rot("arm_R", -54.0 * k, 0.0, -26.0 * k)
            rot("forearm_R", -26.0 * k, 0.0, 0.0)
            rot("hand_R", 0.0, -48.0 * k, 0.0)
            rot("arm_L", -36.0 * k, 0.0, -32.0 * k)
        elif t < 0.60:
            k = ease_out_cubic((t - 0.30) / 0.30)
            rot("hip", 6.0, 0.0, -22.0 + 48.0 * k)
            rot("chest", 16.0, 0.0, -34.0 + 76.0 * k)
            rot("head", -8.0, 0.0, -20.0 * k)
            rot("Jaw", 34.0 - 16.0 * k, 0.0, 0.0)
            rot("arm_R", -54.0 + 20.0 * k, 0.0, -26.0 + 92.0 * k)
            rot("forearm_R", -26.0 + 12.0 * k, 0.0, 0.0)
            rot("hand_R", 0.0, -48.0 + 82.0 * k, 0.0)
            rot("arm_L", -36.0 + 48.0 * k, 0.0, -32.0)
        else:
            inv = 1.0 - smootherstep((t - 0.60) / 0.40)
            rot("hip", 6.0 * inv, 0.0, 26.0 * inv)
            rot("chest", 16.0 * inv, 0.0, 42.0 * inv)
            rot("Jaw", 18.0 * inv + 5.0, 0.0, 0.0)
            rot("arm_R", -34.0 * inv - 6.0 * (1 - inv), 0.0, 66.0 * inv + 22.0 * (1 - inv))
            rot("forearm_R", -14.0 * inv - 16.0 * (1 - inv), 0.0, 0.0)
            rot("hand_R", 0.0, 34.0 * inv - 4.0 * (1 - inv), 0.0)

    # 6. CASTSLAM
    def anim_cast_slam(t):
        if t < 0.42:
            k = ease_out_cubic(t / 0.42)
            loc_w("hip", 0.0, 0.0, 0.16 * k)
            rot("spine", -12.0 * k, 0.0, 0.0)
            rot("chest", -22.0 * k, 0.0, 0.0)
            rot("head", -22.0 * k, 0.0, 0.0)
            rot("Jaw", 52.0 * k, 0.0, 0.0)
            rot("arm_R", -132.0 * k, 0.0, 22.0 * k)
            rot("forearm_R", -34.0 * k, 0.0, 0.0)
            rot("arm_L", -120.0 * k, 0.0, -14.0 * k)
            rot("forearm_L", -34.0 * k, 0.0, 0.0)
            rot("thigh_L", 16.0 * k, 0.0, -6.0 * k)
            rot("thigh_R", 16.0 * k, 0.0, 6.0 * k)
        elif t < 0.64:
            k = ease_in_cubic((t - 0.42) / 0.22)
            loc_w("hip", 0.0, -0.10 * k, 0.16 - 0.34 * k)
            rot("spine", -12.0 + 34.0 * k, 0.0, 0.0)
            rot("chest", -22.0 + 60.0 * k, 0.0, 0.0)
            rot("head", -22.0 + 32.0 * k, 0.0, 0.0)
            rot("Jaw", 52.0 * (1.0 - k) + 12.0, 0.0, 0.0)
            rot("arm_R", -132.0 + 174.0 * k, 0.0, 22.0)
            rot("forearm_R", -34.0 + 18.0 * k, 0.0, 0.0)
            rot("arm_L", -120.0 + 150.0 * k, 0.0, -14.0)
            rot("thigh_L", -24.0 * k, 0.0, -6.0)
            rot("leg_L", 44.0 * k, 0.0, 0.0)
            rot("thigh_R", -24.0 * k, 0.0, 6.0)
            rot("leg_R", 44.0 * k, 0.0, 0.0)
        else:
            inv = 1.0 - smootherstep((t - 0.64) / 0.36)
            loc_w("hip", 0.0, -0.10 * inv, -0.18 * inv)
            rot("spine", 22.0 * inv, 0.0, 0.0)
            rot("chest", 38.0 * inv, 0.0, 0.0)
            rot("arm_R", 42.0 * inv - 6.0 * (1 - inv), 0.0, 22.0)
            rot("arm_L", 30.0 * inv - 8.0 * (1 - inv), 0.0, -14.0 * inv - 16.0 * (1 - inv))
            rot("thigh_L", -24.0 * inv, 0.0, -6.0 * inv)
            rot("leg_L", 44.0 * inv, 0.0, 0.0)
            rot("thigh_R", -24.0 * inv, 0.0, 6.0 * inv)
            rot("leg_R", 44.0 * inv, 0.0, 0.0)

    # 7. CASTDEVOUR (~1.28s)
    def anim_cast_devour(t):
        if t < 0.22:
            k = ease_out_cubic(t / 0.22)
            loc_w("hip", 0.0, -0.06 * k, -0.04 * k)
            rot("chest", 20.0 * k, 0.0, -20.0 * k)
            rot("head", -14.0 * k, 0.0, 14.0 * k)
            rot("Jaw", 24.0 * k, 0.0, 0.0)
            rot("arm_L", -86.0 * k, 0.0, 14.0 * k)
            rot("forearm_L", -16.0 * k, 0.0, 0.0)
            rot("arm_R", 18.0 * k, 0.0, 28.0 * k)
        elif t < 0.50:
            k = smootherstep((t - 0.22) / 0.28)
            loc_w("hip", 0.0, -0.06 * (1 - k), 0.05 * k)
            rot("chest", 20.0 - 38.0 * k, 0.0, -20.0 + 20.0 * k)
            rot("head", -14.0 - 20.0 * k, 0.0, 14.0 * (1 - k))
            rot("Jaw", 24.0 + 36.0 * k, 0.0, 0.0)
            rot("arm_L", -86.0 - 58.0 * k, 0.0, 14.0 - 28.0 * k)
            rot("forearm_L", -16.0 - 44.0 * k, 0.0, 0.0)
            rot("arm_R", 18.0 * (1 - k), 0.0, 28.0)
        elif t < 0.78:
            u = (t - 0.50) / 0.28
            bite1 = math.exp(-((u - 0.30) / 0.12) ** 2)
            bite2 = math.exp(-((u - 0.78) / 0.12) ** 2)
            jaw_ang = 58.0 * (1.0 - max(bite1, bite2)) + 4.0
            rot("chest", -18.0 + 26.0 * u, 0.0, 0.0)
            rot("head", -34.0 + 26.0 * u, 0.0, 0.0)
            rot("Jaw", jaw_ang, 0.0, 0.0)
            rot("arm_L", -144.0 + 46.0 * u, 0.0, -14.0 + 24.0 * u)
            rot("forearm_L", -60.0 - 24.0 * u, 0.0, 0.0)
            rot("arm_R", 0.0, 0.0, 28.0)
        else:
            u = (t - 0.78) / 0.22
            inv = 1.0 - smootherstep(u)
            wipe = math.sin(u * math.pi)
            rot("chest", 8.0 * inv, 0.0, 0.0)
            rot("head", -8.0 * inv, 0.0, 10.0 * wipe)
            rot("Jaw", 10.0 * inv + 5.0, 0.0, 0.0)
            rot("arm_L", -98.0 * inv - 8.0 * (1 - inv), 0.0, (10.0 + 18.0 * wipe) * inv - 16.0 * (1 - inv))
            rot("forearm_L", -84.0 * inv - 26.0 * (1 - inv), 0.0, 0.0)
            rot("arm_R", -6.0 * (1 - inv), 0.0, 28.0 * inv + 22.0 * (1 - inv))

    # 8. CASTSUMMON (~1.05s)
    def anim_cast_summon(t):
        if t < 0.36:
            k = ease_out_cubic(t / 0.36)
            loc_w("hip", 0.0, 0.0, -0.05 * k)
            rot("spine", -8.0 * k, 0.0, 0.0)
            rot("chest", -22.0 * k, 0.0, 0.0)
            rot("head", -30.0 * k, 0.0, 0.0)
            rot("Jaw", 56.0 * k, 0.0, 0.0)
            rot("arm_L", -62.0 * k, 0.0, -56.0 * k)
            rot("forearm_L", -24.0 * k, 0.0, 0.0)
            rot("arm_R", 22.0 * k, 0.0, 46.0 * k)
            rot("forearm_R", -18.0 * k, 0.0, 0.0)
            rot("hand_R", 18.0 * k, 0.0, 0.0)
        elif t < 0.72:
            u = (t - 0.36) / 0.36
            tremor = math.sin(u * math.tau * 2.0) * 3.0
            loc_w("hip", 0.0, 0.0, -0.05 + 0.03 * math.sin(u * math.pi))
            rot("spine", -8.0, 0.0, 0.0)
            rot("chest", -22.0 + tremor, 0.0, 0.0)
            rot("head", -30.0 + tremor, 0.0, 0.0)
            rot("Jaw", 56.0 - 6.0 * math.sin(u * math.pi * 2.0), 0.0, 0.0)
            rot("arm_L", -62.0 - 12.0 * math.sin(u * math.pi), 0.0, -56.0 - 10.0 * math.sin(u * math.pi))
            rot("forearm_L", -24.0, 0.0, 0.0)
            rot("arm_R", 22.0, 0.0, 46.0 + 10.0 * math.sin(u * math.pi))
            rot("forearm_R", -18.0, 0.0, 0.0)
            rot("hand_R", 18.0, 0.0, 0.0)
        else:
            inv = 1.0 - smootherstep((t - 0.72) / 0.28)
            loc_w("hip", 0.0, 0.0, -0.05 * inv)
            rot("spine", -8.0 * inv, 0.0, 0.0)
            rot("chest", -22.0 * inv, 0.0, 0.0)
            rot("head", -30.0 * inv, 0.0, 0.0)
            rot("Jaw", 56.0 * inv + 5.0, 0.0, 0.0)
            rot("arm_L", -62.0 * inv - 8.0 * (1 - inv), 0.0, -56.0 * inv - 16.0 * (1 - inv))
            rot("arm_R", 22.0 * inv - 6.0 * (1 - inv), 0.0, 46.0 * inv + 22.0 * (1 - inv))

    # 9. DEATH
    def anim_death(t):
        if t < 0.28:
            k = ease_out_cubic(t / 0.28)
            loc_w("hip", 0.0, 0.14 * k, -0.08 * k)
            rot("hip", -12.0 * k, 0.0, 8.0 * k)
            rot("chest", -18.0 * k, 0.0, 10.0 * k)
            rot("head", -16.0 * k, 0.0, 0.0)
            rot("Jaw", 36.0 * k, 0.0, 0.0)
            rot("arm_L", -30.0 * k, 0.0, -34.0 * k)
            rot("arm_R", -18.0 * k, 0.0, 36.0 * k)
            rot("thigh_L", -20.0 * k, 0.0, 0.0)
            rot("leg_L", 28.0 * k, 0.0, 0.0)
        elif t < 0.58:
            k = smootherstep((t - 0.28) / 0.30)
            loc_w("hip", 0.0, 0.14 - 0.10 * k, -0.08 - 0.38 * k)
            rot("hip", -12.0 + 34.0 * k, 0.0, 8.0)
            rot("chest", -18.0 + 44.0 * k, 0.0, 10.0 - 16.0 * k)
            rot("head", -16.0 + 36.0 * k, 0.0, 0.0)
            rot("Jaw", 36.0, 0.0, 0.0)
            rot("thigh_L", -20.0 - 44.0 * k, 0.0, -10.0 * k)
            rot("leg_L", 28.0 + 58.0 * k, 0.0, 0.0)
            rot("thigh_R", 26.0 * k, 0.0, 10.0 * k)
            rot("leg_R", 64.0 * k, 0.0, 0.0)
            rot("arm_L", -30.0 + 20.0 * k, 0.0, -34.0)
            rot("arm_R", -18.0 + 28.0 * k, 0.0, 36.0 + 18.0 * k)
        else:
            u = (t - 0.58) / 0.42
            drop = ease_in_cubic(min(1.0, u / 0.68))
            bounce = math.sin(max(0.0, u - 0.68) / 0.32 * math.pi) * 0.06
            loc_w("hip", 0.0, 0.04 - 0.34 * drop, -0.46 - 0.36 * drop + bounce)
            rot("hip", 22.0 + 58.0 * drop, 0.0, 8.0 + 12.0 * drop)
            rot("chest", 26.0 + 16.0 * drop, 0.0, -6.0)
            rot("head", 20.0, 0.0, 14.0 * drop)
            rot("Jaw", 36.0 * (1.0 - 0.4 * drop), 0.0, 0.0)
            rot("thigh_L", -64.0 + 52.0 * drop, 0.0, -10.0)
            rot("leg_L", 86.0 - 70.0 * drop, 0.0, 0.0)
            rot("thigh_R", 26.0 - 20.0 * drop, 0.0, 10.0)
            rot("leg_R", 64.0 - 48.0 * drop, 0.0, 0.0)
            rot("arm_L", -10.0 - 46.0 * drop, 0.0, -34.0 - 16.0 * drop)
            rot("arm_R", 10.0 + 18.0 * drop, 0.0, 54.0 + 22.0 * drop)
            rot("hand_R", 0.0, 0.0, 32.0 * drop)

    make_clip("Idle",       48, anim_idle)
    make_clip("Walk",       32, anim_walk)
    make_clip("Run",        24, anim_run)
    make_clip("Attack",     26, anim_attack)
    make_clip("Attack2",    26, anim_attack2)
    make_clip("CastSlam",   30, anim_cast_slam)
    make_clip("CastDevour", 32, anim_cast_devour)
    make_clip("CastSummon", 28, anim_cast_summon)
    make_clip("Death",      34, anim_death)

    act_idle = bpy.data.actions["Idle"]
    arm_obj.animation_data.action = act_idle
    if hasattr(arm_obj.animation_data, "action_slot") and act_idle.slots:
        arm_obj.animation_data.action_slot = act_idle.slots[0]
    bpy.context.scene.frame_set(10)
    bpy.ops.object.mode_set(mode='OBJECT')

    # 5. Export glTF Binary (WebP 88%, Y-up, NLA strips)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in (arm_obj, body_obj, regalia_obj):
        obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        use_selection=True,
        export_animations=True,
        export_nla_strips=True,
        export_def_bones=False,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=88,
        export_yup=True,
    )
    print(f"EXPORTED v6 {OUT_GLB} ({os.path.getsize(OUT_GLB) / 1024:.1f} KB)")

    # 6. Render 2 Clear EEVEE Preview PNGs (Front 3/4 + Side/Action Attack)
    os.makedirs(SCRATCH_DIR, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1000
    scene.render.resolution_y = 1000

    # Use Standard view transform for EEVEE preview so saturated fiery orange-gold isn't AgX-desaturated
    try:
        scene.view_settings.view_transform = 'Standard'
    except Exception:
        pass
    world = bpy.data.worlds.new("DemonStudio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.06, 0.05, 0.07, 1.0)
        bg.inputs[1].default_value = 0.90

    key_d = bpy.data.lights.new("KeySun", type='SUN')
    key_d.energy = 4.2
    key_d.color = (1.0, 0.92, 0.84)
    key_o = bpy.data.objects.new("KeySun", key_d)
    bpy.context.collection.objects.link(key_o)
    key_o.rotation_euler = (math.radians(46), math.radians(15), math.radians(-35))

    fill_d = bpy.data.lights.new("FillArea", type='AREA')
    fill_d.energy = 260.0
    fill_d.color = (0.95, 0.78, 0.72)
    fill_d.size = 4.0
    fill_o = bpy.data.objects.new("FillArea", fill_d)
    bpy.context.collection.objects.link(fill_o)
    fill_o.location = (-2.6, -3.5, 2.0)
    fill_o.rotation_euler = (Vector((0.0, 0.0, 1.25)) - fill_o.location).to_track_quat('-Z', 'Y').to_euler()

    rim_d = bpy.data.lights.new("FireRim", type='AREA')
    rim_d.energy = 460.0
    rim_d.color = (1.0, 0.42, 0.12)
    rim_d.size = 3.5
    rim_o = bpy.data.objects.new("FireRim", rim_d)
    bpy.context.collection.objects.link(rim_o)
    rim_o.location = (-2.4, 3.0, 2.8)
    rim_o.rotation_euler = (Vector((0.0, 0.0, 1.35)) - rim_o.location).to_track_quat('-Z', 'Y').to_euler()

    cam_d = bpy.data.cameras.new("PreviewCam")
    cam_d.lens = 42.0
    cam_o = bpy.data.objects.new("PreviewCam", cam_d)
    bpy.context.collection.objects.link(cam_o)
    scene.camera = cam_o

    for tr in arm_obj.animation_data.nla_tracks:
        tr.mute = True

    renders = [
        ("Idle",   10, (1.45, -3.45, 1.55), (0.0, 0.0, 1.22), "hero_onijutsu_v6_front.png"),
        ("Attack", 14, (2.65, -2.55, 1.55), (0.0, -0.05, 1.22), "hero_onijutsu_v6_attack.png"),
    ]
    for clip_name, frame_idx, cam_loc, cam_tgt, out_png in renders:
        act = bpy.data.actions[clip_name]
        arm_obj.animation_data.action = act
        if hasattr(arm_obj.animation_data, "action_slot") and act.slots:
            arm_obj.animation_data.action_slot = act.slots[0]
        scene.frame_set(frame_idx)
        bpy.context.view_layer.update()
        cam_o.location = cam_loc
        cam_o.rotation_euler = (Vector(cam_tgt) - cam_o.location).to_track_quat('-Z', 'Y').to_euler()
        out_path = os.path.join(SCRATCH_DIR, out_png)
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"RENDERED {out_path}")


if __name__ == "__main__":
    build_hero_onijutsu_v6()
