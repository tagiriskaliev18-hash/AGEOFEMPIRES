"""
Builds v6 Living Biomechanical Hero 3: Dragon Rider Shiro & Emerald Japanese Ryu Dragon Kansai
(c:\\Users\\tagir\\OneDrive\\Desktop\\AOE-like strategy game\\game\\public\\assets\\models\\unit_hero_shiro.glb).

v6 Upgrades solving all visual & animation issues:
1. REALISTIC ANATOMICAL SAMURAI SHIRO (`Shiro_Rider_Body` + `Shiro_Rider_Regalia`):
   - Preserves the real hand-modeled, textured anatomical human Samurai Archer body (`Cube.017`)
     AND sculpted human face/head (`Cube.020`) from `unit_yumi.glb` with intact `Biped_hip` skeleton.
   - Imports the real normal-mapped Kabuto helmet (`Cylinder.010`) & golden crescent horns (`Samurai_Maedate`)
     from `unit_samurai.glb`, paired with tailored curved O-Yoroi armor shells (`bmesh` contoured breastplate,
     curved laminated Sode shoulder guards, flared Kusazuri thigh tassets, cylindrical back quiver with
     6 feathered golden arrows, tall asymmetric black-lacquer Yumi bow + nocked golden arrow).
   - Adds a 2-bone articulated flowing crimson silk cloak (`Cloak1` -> `Cloak2` parented to `chest`) with
     sculpted vertical cloth pleats and golden hem trim.
2. LIVING ~48-BONE ARTICULATED DRAGON KANSAI (`Kansai_Dragon`):
   - Sleek Catmull-Rom spline sculpture (~20k-25k crisp triangles) with 1024px Japanese woodblock overlapping
     emerald-jade dragon scale albedo + normal + roughness maps.
   - Full serpentine spine (`DragonRoot` -> `Chest` -> `Neck1` -> `Neck2` -> `Neck3` -> `Head` + `Jaw` +
     animated `WhiskerL`/`WhiskerR`, and `BodyMid` -> `Pelvis` -> `Tail1..4`) plus 4 FULL 3-joint legs
     (`LegFL_Up -> LegFL_Lo -> PawFL`, etc.) with articulated eagle-talon paws.
3. BIOMECHANICAL ZERO-PLASTIC ANIMATIONS (ALL 10 CLIPS):
   - Non-linear cubic/smoothstep easing, asymmetric inhalation/exhalation breathing, grounded 4-beat predatory
     prowl (65% stance / 35% swing with level planted paws), bounding dragon gallop, Spirited-Away serpentine
     swimming flight with all 4 legs sleekly tucked backward, and multi-phase anticipation/snap/follow-through
     combat & cast clips.
"""
import math
import os
import tempfile
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix

MODELS_DIR = r"c:\Users\tagir\OneDrive\Desktop\AOE-like strategy game\game\public\assets\models"
YUMI_GLB = os.path.join(MODELS_DIR, "unit_yumi.glb")
SAMURAI_GLB = os.path.join(MODELS_DIR, "unit_samurai.glb")
OUT_GLB = os.path.join(MODELS_DIR, "unit_hero_shiro.glb")
SCRATCH_DIR = r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch"

ARM_SCALE = 0.45
INV_S = 1.0 / ARM_SCALE


def W(x, y, z):
    return Vector((x * INV_S, y * INV_S, z * INV_S))


# ---------------------------------------------------------------------------
# Non-linear Biomechanical Easing & Wave Curves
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


def ease_in_out_cubic(x):
    x = clamp01(x)
    return 4.0 * x * x * x if x < 0.5 else 1.0 - ((-2.0 * x + 2.0) ** 3) * 0.5


def asym_breath(t):
    """Realistic organic inhalation (0..0.38) -> brief hold -> relaxed exhale (0.45..0.90) -> pause."""
    t = t % 1.0
    if t < 0.38:
        return smootherstep(t / 0.38)
    if t < 0.46:
        return 1.0 - 0.04 * smoothstep((t - 0.38) / 0.08)
    if t < 0.90:
        return 0.96 * (1.0 - smootherstep((t - 0.46) / 0.44))
    return 0.0


def look_scan_curve(t):
    """Curious predatory gaze scan: center -> pause left -> glide right -> pause -> center."""
    t = t % 1.0
    if t < 0.12:
        return 0.0
    if t < 0.32:
        return smootherstep((t - 0.12) / 0.20)
    if t < 0.44:
        return 1.0
    if t < 0.70:
        return 1.0 - 1.85 * smootherstep((t - 0.44) / 0.26)
    if t < 0.82:
        return -0.85
    return -0.85 * (1.0 - smootherstep((t - 0.82) / 0.18))


def damped_overshoot(x, freq=2.2, decay=4.5):
    x = clamp01(x)
    return 1.0 - math.exp(-decay * x) * math.cos(freq * math.pi * x)


# ---------------------------------------------------------------------------
# Procedural High-Craft Textures & PBR Materials
# ---------------------------------------------------------------------------
def catmull_rom(points, samples_per_seg=4):
    """Smooth Catmull-Rom spline interpolation for lists of (Vector, radius) or Vector."""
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


def make_dragon_scale_textures(size=1024):
    """Generates overlapping Japanese Ukiyo-e Ryu dragon scales (albedo + normal + roughness)."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    u = x / size
    v = y / size

    cols = 10.0
    rows = 14.0
    gv = v * rows
    row_idx = np.floor(gv)
    fv = gv - row_idx

    gu = u * cols + (row_idx % 2.0) * 0.5
    col_idx = np.floor(gu)
    fu = (gu - col_idx) - 0.5

    dist = np.sqrt((fu * 1.85) ** 2 + ((fv - 0.22) * 1.25) ** 2)
    body = np.clip(1.0 - dist * 0.88, 0.0, 1.0) ** 0.72
    rim_groove = np.exp(-((dist - 0.90) / 0.075) ** 2)
    gold_lip = np.exp(-((dist - 0.80) / 0.09) ** 2) * (1.0 - fv * 0.4)
    center_keel = np.exp(-(fu / 0.11) ** 2) * np.clip(1.0 - fv * 0.7, 0.0, 1.0) * 0.34

    seed = np.sin(col_idx * 12.9898 + row_idx * 78.233) * 43758.5453
    rand = seed - np.floor(seed)
    height = np.clip(body * 0.80 + center_keel + rand * 0.08 - rim_groove * 0.52, 0.0, 1.0)

    r = np.clip(0.03 + height * 0.14 + gold_lip * 0.24 + center_keel * 0.16 - rim_groove * 0.06, 0.015, 0.86)
    g = np.clip(0.18 + height * 0.44 + gold_lip * 0.22 + center_keel * 0.16 - rim_groove * 0.18, 0.035, 0.90)
    b = np.clip(0.15 + height * 0.25 + (1.0 - height) * 0.06 - rim_groove * 0.14, 0.03, 0.78)
    a = np.ones_like(r)
    albedo = np.stack([r, g, b, a], axis=-1)

    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 5.6
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 5.6
    nz = np.ones_like(gx)
    inv_len = 1.0 / np.sqrt(gx * gx + gy * gy + nz * nz)
    normal = np.stack([
        (-gx * inv_len) * 0.5 + 0.5,
        (-gy * inv_len) * 0.5 + 0.5,
        (nz * inv_len) * 0.5 + 0.5,
        a,
    ], axis=-1)

    rough_v = np.clip(0.42 + rim_groove * 0.32 + (1.0 - height) * 0.16, 0.34, 0.84)
    rough = np.stack([rough_v, rough_v, rough_v, a], axis=-1)

    return (
        make_image("Kansai_Scales_Albedo_v6", albedo, False),
        make_image("Kansai_Scales_Normal_v6", normal, True),
        make_image("Kansai_Scales_Rough_v6", rough, True),
    )


def make_dragon_scale_mat():
    mat = bpy.data.materials.new("Mat_KansaiScales")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    alb_img, nrm_img, rgh_img = make_dragon_scale_textures(1024)
    tex_alb = nt.nodes.new("ShaderNodeTexImage")
    tex_alb.image = alb_img
    nt.links.new(tex_alb.outputs["Color"], bsdf.inputs["Base Color"])

    tex_nrm = nt.nodes.new("ShaderNodeTexImage")
    tex_nrm.image = nrm_img
    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 1.15
    nt.links.new(tex_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

    tex_rgh = nt.nodes.new("ShaderNodeTexImage")
    tex_rgh.image = rgh_img
    nt.links.new(tex_rgh.outputs["Color"], bsdf.inputs["Roughness"])

    bsdf.inputs["Metallic"].default_value = 0.08
    bsdf.inputs["Coat Weight"].default_value = 0.0
    bsdf.inputs["Emission Color"].default_value = (0.04, 0.28, 0.16, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 0.08
    return mat


def make_pbr_mat(name, base_rgba, rough=0.38, metal=0.0, emissive=None, em_str=0.0, coat=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = base_rgba
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.15
    if emissive and em_str > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
        bsdf.inputs["Emission Strength"].default_value = em_str
    return mat


def restyle_shiro_body_material(mat):
    """Repaints Shiro's samurai armor texture into imperial obsidian-lacquer, crimson brocade & burnished gold."""
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf:
        return
    # Remove any specular node tint that washes out dark armor
    for link in list(nt.links):
        if link.to_socket.name in ("Specular IOR Level", "Roughness"):
            nt.links.remove(link)

    tex_node = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image is not None), None)
    if tex_node and tex_node.image:
        img = tex_node.image
        w, h = img.size[0], img.size[1]
        if w > 0 and h > 0:
            px = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
            r, g, b, a = px[:, :, 0], px[:, :, 1], px[:, :, 2], px[:, :, 3]
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

            is_skin = (r > g + 0.04) & (g > b + 0.02) & (lum > 0.26) & (lum < 0.82) & (sat < 0.42)
            is_cloth_light = (lum > 0.52) & (sat < 0.16) & (~is_skin)
            is_trim = ((sat > 0.20) | ((lum > 0.40) & (lum <= 0.52))) & (~is_skin)
            is_dark = (lum < 0.34) & (~is_trim) & (~is_skin)

            # Deep obsidian-indigo lacquer lamellar armor
            fold = np.clip(0.46 + lum * 0.70, 0.26, 1.0)
            out_r = np.clip(0.11 * fold, 0, 1)
            out_g = np.clip(0.13 * fold, 0, 1)
            out_b = np.clip(0.20 * fold, 0, 1)

            dark_f = np.clip(0.55 + lum * 1.15, 0.32, 0.92)
            out_r = np.where(is_dark, 0.06 * dark_f, out_r)
            out_g = np.where(is_dark, 0.07 * dark_f, out_g)
            out_b = np.where(is_dark, 0.11 * dark_f, out_b)

            # Rich deep crimson-indigo hakama / inner sleeves on light cloth zones
            cloth_f = np.clip(0.65 + (lum - 0.52) * 0.9, 0.45, 1.0)
            out_r = np.where(is_cloth_light, 0.42 * cloth_f, out_r)
            out_g = np.where(is_cloth_light, 0.09 * cloth_f, out_g)
            out_b = np.where(is_cloth_light, 0.11 * cloth_f, out_b)

            # Burnished imperial gold lacing & rivets
            trim_f = np.clip(0.78 + lum * 0.42, 0.58, 1.0)
            out_r = np.where(is_trim, 0.92 * trim_f, out_r)
            out_g = np.where(is_trim, 0.72 * trim_f, out_g)
            out_b = np.where(is_trim, 0.22 * trim_f, out_b)

            # Natural human skin preserved cleanly
            out_r = np.where(is_skin, r, out_r)
            out_g = np.where(is_skin, g, out_g)
            out_b = np.where(is_skin, b, out_b)

            new_px = np.stack([out_r, out_g, out_b, a], axis=-1)
            tex_node.image = make_image(img.name + "_ShiroLordArmor_v6", new_px, False)

    bsdf.inputs["Roughness"].default_value = 0.38
    bsdf.inputs["Metallic"].default_value = 0.32


def restyle_kabuto_material(mat):
    """Deepens imported samurai Kabuto helmet into obsidian-lacquer with gold rim."""
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf:
        return
    bsdf.inputs["Roughness"].default_value = 0.24
    bsdf.inputs["Metallic"].default_value = 0.58
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.45
        bsdf.inputs["Coat Roughness"].default_value = 0.14


# ---------------------------------------------------------------------------
# High-Craft Skinned Mesh Sculptor (Curves, Armor Shells & Draped Silk)
# ---------------------------------------------------------------------------
class SkinnedSculptor:
    def __init__(self, name, scale_factor=INV_S):
        self.name = name
        self.sf = scale_factor
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.dl = self.bm.verts.layers.deform.new()
        self.vg_names = []
        self.vg_map = {}
        self.mats = []

    def vg(self, bone_name):
        if bone_name not in self.vg_map:
            self.vg_map[bone_name] = len(self.vg_names)
            self.vg_names.append(bone_name)
        return self.vg_map[bone_name]

    def add_mat(self, mat):
        if mat in self.mats:
            return self.mats.index(mat)
        self.mats.append(mat)
        return len(self.mats) - 1

    def _set_weights(self, v, weights):
        total = sum(w for _, w in weights)
        if total <= 1e-6:
            return
        d = v[self.dl]
        for bname, w in weights:
            if w > 1e-4:
                d[self.vg(bname)] = w / total

    def add_tube(self, rings, mat_idx, u_scale=1.0, v_scale=1.0, cap_start=True, cap_end=True, n_seg=22):
        ring_verts = []
        n_rings = len(rings)
        prev_up = Vector((0, 0, 1))
        for i, item in enumerate(rings):
            c = Vector(item[0]) * self.sf
            rx, rz = item[1] * self.sf, item[2] * self.sf
            weights = item[3]
            belly_flat = item[4] if len(item) > 4 else 0.14
            dorsal_ridge = item[5] if len(item) > 5 else 0.10

            if i == 0:
                tang = (Vector(rings[1][0]) * self.sf - c).normalized()
            elif i == n_rings - 1:
                tang = (c - Vector(rings[i - 1][0]) * self.sf).normalized()
            else:
                tang = (Vector(rings[i + 1][0]) * self.sf - Vector(rings[i - 1][0]) * self.sf).normalized()
            if tang.length < 1e-5:
                tang = Vector((0, 1, 0))

            proj_up = prev_up - tang * prev_up.dot(tang)
            if proj_up.length < 1e-4:
                alt = Vector((0, 0, 1)) if abs(tang.z) < 0.9 else Vector((0, 1, 0))
                proj_up = alt - tang * alt.dot(tang)
            up = proj_up.normalized()
            side = tang.cross(up).normalized()
            up = side.cross(tang).normalized()
            prev_up = up

            verts = []
            for j in range(n_seg):
                ang = (j / n_seg) * math.tau
                ca = math.cos(ang)
                sa = math.sin(ang)
                if sa < 0:
                    sa_mod = sa * (1.0 - belly_flat)
                else:
                    sa_mod = sa * (1.0 + dorsal_ridge * (sa ** 2))
                pos = c + side * (ca * rx) + up * (sa_mod * rz)
                v = self.bm.verts.new(pos)
                self._set_weights(v, weights)
                verts.append(v)
            ring_verts.append(verts)

        for i in range(n_rings - 1):
            r0, r1 = ring_verts[i], ring_verts[i + 1]
            v0 = (i / max(1, n_rings - 1)) * v_scale
            v1 = ((i + 1) / max(1, n_rings - 1)) * v_scale
            for j in range(n_seg):
                jn = (j + 1) % n_seg
                u0 = (j / n_seg) * u_scale
                u1 = ((j + 1) / n_seg) * u_scale
                try:
                    f = self.bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
                    f.material_index = mat_idx
                    f.smooth = True
                    for loop, uv_co in zip(f.loops, [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]):
                        loop[self.uv].uv = uv_co
                except ValueError:
                    pass

        if cap_start and ring_verts:
            vc = self.bm.verts.new(Vector(rings[0][0]) * self.sf)
            self._set_weights(vc, rings[0][3])
            r0 = ring_verts[0]
            for j in range(n_seg):
                jn = (j + 1) % n_seg
                try:
                    f = self.bm.faces.new((vc, r0[j], r0[jn]))
                    f.material_index = mat_idx
                    f.smooth = True
                except ValueError:
                    pass

        if cap_end and ring_verts:
            vc = self.bm.verts.new(Vector(rings[-1][0]) * self.sf)
            self._set_weights(vc, rings[-1][3])
            re = ring_verts[-1]
            for j in range(n_seg):
                jn = (j + 1) % n_seg
                try:
                    f = self.bm.faces.new((vc, re[jn], re[j]))
                    f.material_index = mat_idx
                    f.smooth = True
                except ValueError:
                    pass

    def add_smooth_strand(self, ctrl_pts, mat_idx, weights_or_fn, segs=8, samples_per_seg=3, squash_z=1.0):
        """Catmull-Rom organic strand/horn/whisker/flame-lock with optional per-ring weight gradient."""
        dense = catmull_rom(ctrl_pts, samples_per_seg=samples_per_seg)
        n = len(dense)
        rings = []
        for idx, (p, r) in enumerate(dense):
            u = idx / max(1, n - 1)
            w = weights_or_fn(u) if callable(weights_or_fn) else weights_or_fn
            rings.append((p, r, r * squash_z, w, 0.0, 0.0))
        self.add_tube(rings, mat_idx, u_scale=1.0, v_scale=2.0, cap_start=True, cap_end=True, n_seg=segs)

    def add_ellipsoid(self, center, radii, rot_euler, mat_idx, weights, segs=14, rings=8):
        c = Vector(center) * self.sf
        r = (radii[0] * self.sf, radii[1] * self.sf, radii[2] * self.sf)
        m = Matrix.Translation(c) @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((r[0], r[1], r[2], 1.0))
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=m)
        verts = res["verts"]
        faces = set()
        for v in verts:
            self._set_weights(v, weights)
            for f in v.link_faces:
                faces.add(f)
        for f in faces:
            f.material_index = mat_idx
            f.smooth = True
            for loop in f.loops:
                d = (loop.vert.co - c)
                u = 0.5 + math.atan2(d.y, d.x) / math.tau
                v_uv = 0.5 + math.asin(max(-1.0, min(1.0, d.z / max(1e-4, d.length)))) / math.pi
                loop[self.uv].uv = (u * 2.0, v_uv * 2.0)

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
        mat_idx,
        weights_fn,
        n_u=10,
        n_v=6,
        lamellar_ribs=3,
        rib_depth=0.006,
    ):
        """Builds a sleek, contoured curved cylindrical-conical samurai lamellar armor plate (NOT a cube!)."""
        orig = Vector(origin) * self.sf
        rot_m = Euler(rot_euler, 'XYZ').to_matrix()
        a0 = math.radians(ang_start_deg)
        a1 = math.radians(ang_end_deg)
        outer_grid = []
        inner_grid = []
        for iv in range(n_v + 1):
            tv = iv / float(n_v)  # 0 = top, 1 = bottom
            z_loc = (0.5 - tv) * height
            rx = rx_top + (rx_bot - rx_top) * tv
            ry = ry_top + (ry_bot - ry_top) * tv
            rib = math.sin(tv * lamellar_ribs * math.pi) ** 2 * rib_depth if lamellar_ribs > 0 else 0.0
            w = weights_fn(tv) if callable(weights_fn) else weights_fn
            row_o = []
            row_i = []
            for iu in range(n_u + 1):
                tu = iu / float(n_u)
                ang = a0 + (a1 - a0) * tu
                ca, sa = math.cos(ang), math.sin(ang)
                # Edge taper so corners look forged and sleek
                edge_taper = math.sin(tu * math.pi) ** 0.35 * math.sin(tv * math.pi) ** 0.20
                t_eff = max(0.002, thickness * (0.45 + 0.55 * edge_taper))
                p_o = Vector((ca * (rx + rib), sa * (ry + rib), z_loc))
                p_i = Vector((ca * (rx - t_eff), sa * (ry - t_eff), z_loc))
                vo = self.bm.verts.new(orig + (rot_m @ p_o) * self.sf)
                vi = self.bm.verts.new(orig + (rot_m @ p_i) * self.sf)
                self._set_weights(vo, w)
                self._set_weights(vi, w)
                row_o.append(vo)
                row_i.append(vi)
            outer_grid.append(row_o)
            inner_grid.append(row_i)

        def make_quad(v1, v2, v3, v4, uv1, uv2, uv3, uv4):
            try:
                f = self.bm.faces.new((v1, v2, v3, v4))
                f.material_index = mat_idx
                f.smooth = True
                for lp, uvco in zip(f.loops, (uv1, uv2, uv3, uv4)):
                    lp[self.uv].uv = uvco
            except ValueError:
                pass

        for iv in range(n_v):
            v0, v1 = iv / n_v, (iv + 1) / n_v
            for iu in range(n_u):
                u0, u1 = iu / n_u, (iu + 1) / n_u
                # Outer shell
                make_quad(
                    outer_grid[iv][iu], outer_grid[iv + 1][iu], outer_grid[iv + 1][iu + 1], outer_grid[iv][iu + 1],
                    (u0, v0), (u0, v1), (u1, v1), (u1, v0)
                )
                # Inner shell
                make_quad(
                    inner_grid[iv][iu], inner_grid[iv][iu + 1], inner_grid[iv + 1][iu + 1], inner_grid[iv + 1][iu],
                    (u0, v0), (u1, v0), (u1, v1), (u0, v1)
                )

        # Stitch perimeter rim cleanly
        for iu in range(n_u):
            make_quad(outer_grid[0][iu], outer_grid[0][iu + 1], inner_grid[0][iu + 1], inner_grid[0][iu], (0, 0), (1, 0), (1, 1), (0, 1))
            make_quad(outer_grid[n_v][iu + 1], outer_grid[n_v][iu], inner_grid[n_v][iu], inner_grid[n_v][iu + 1], (0, 0), (1, 0), (1, 1), (0, 1))
        for iv in range(n_v):
            make_quad(outer_grid[iv + 1][0], outer_grid[iv][0], inner_grid[iv][0], inner_grid[iv + 1][0], (0, 0), (1, 0), (1, 1), (0, 1))
            make_quad(outer_grid[iv][n_u], outer_grid[iv + 1][n_u], inner_grid[iv + 1][n_u], inner_grid[iv][n_u], (0, 0), (1, 0), (1, 1), (0, 1))

    def add_draped_cloak(self, spine_pts, half_widths, mat_main, mat_trim, weights_fn, n_u=14):
        """Builds a curved multi-pleat draped crimson silk cloak with golden brocade hem border."""
        n_v = len(spine_pts) - 1
        front_grid = []
        back_grid = []
        thick = 0.011
        for iv, (c_pos, normal_dir) in enumerate(spine_pts):
            tv = iv / float(n_v)
            hw = half_widths[iv]
            w = weights_fn(tv)
            n_dir = normal_dir.normalized()
            row_f = []
            row_b = []
            for iu in range(n_u + 1):
                tu = iu / float(n_u)
                sx = (tu - 0.5) * 2.0  # -1..+1
                # Subtle wrap around shoulders at top + natural sinusoidal vertical cloth folds!
                wrap_y = -0.055 * (sx * sx) * (1.0 - tv * 0.55)
                pleat_y = 0.024 * math.sin(sx * math.pi * 3.0) * (0.25 + 0.75 * tv)
                p_mid = Vector((c_pos.x + sx * hw, c_pos.y + wrap_y + pleat_y, c_pos.z))
                vf = self.bm.verts.new((p_mid - n_dir * (thick * 0.5)) * self.sf)
                vb = self.bm.verts.new((p_mid + n_dir * (thick * 0.5)) * self.sf)
                self._set_weights(vf, w)
                self._set_weights(vb, w)
                row_f.append(vf)
                row_b.append(vb)
            front_grid.append(row_f)
            back_grid.append(row_b)

        def make_quad(v1, v2, v3, v4, mi, uv1, uv2, uv3, uv4):
            try:
                f = self.bm.faces.new((v1, v2, v3, v4))
                f.material_index = mi
                f.smooth = True
                for lp, uvco in zip(f.loops, (uv1, uv2, uv3, uv4)):
                    lp[self.uv].uv = uvco
            except ValueError:
                pass

        for iv in range(n_v):
            v0, v1 = iv / n_v, (iv + 1) / n_v
            mi = mat_trim if iv == n_v - 1 else mat_main
            for iu in range(n_u):
                u0, u1 = iu / n_u, (iu + 1) / n_u
                make_quad(back_grid[iv][iu], back_grid[iv + 1][iu], back_grid[iv + 1][iu + 1], back_grid[iv][iu + 1], mi, (u0, v0), (u0, v1), (u1, v1), (u1, v0))
                make_quad(front_grid[iv][iu], front_grid[iv][iu + 1], front_grid[iv + 1][iu + 1], front_grid[iv + 1][iu], mi, (u0, v0), (u1, v0), (u1, v1), (u0, v1))

        for iu in range(n_u):
            make_quad(back_grid[0][iu], back_grid[0][iu + 1], front_grid[0][iu + 1], front_grid[0][iu], mat_main, (0, 0), (1, 0), (1, 1), (0, 1))
            make_quad(back_grid[n_v][iu + 1], back_grid[n_v][iu], front_grid[n_v][iu], front_grid[n_v][iu + 1], mat_trim, (0, 0), (1, 0), (1, 1), (0, 1))
        for iv in range(n_v):
            mi = mat_trim if iv == n_v - 1 else mat_main
            make_quad(back_grid[iv + 1][0], back_grid[iv][0], front_grid[iv][0], front_grid[iv + 1][0], mi, (0, 0), (1, 0), (1, 1), (0, 1))
            make_quad(back_grid[iv][n_u], back_grid[iv + 1][n_u], front_grid[iv + 1][n_u], front_grid[iv][n_u], mi, (0, 0), (1, 0), (1, 1), (0, 1))

    def build_object(self, arm_obj, subdiv_levels=0):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()

        for m in self.mats:
            mesh.materials.append(m)

        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        for vgn in self.vg_names:
            obj.vertex_groups.new(name=vgn)

        if subdiv_levels > 0:
            sub = obj.modifiers.new(name="Subdiv", type='SUBSURF')
            sub.levels = subdiv_levels
            sub.render_levels = subdiv_levels
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.modifier_apply(modifier=sub.name)

        obj.parent = arm_obj
        mod = obj.modifiers.new(name="Armature", type='ARMATURE')
        mod.object = arm_obj
        return obj


def interpolate_spine_weights(t, knots):
    """Smooth linear blend across named bone knots along t in [0, 1]."""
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


def bake_bone_child_mesh_to_armature(mesh_obj, arm_obj, target_bone_name, local_offset_vec):
    """Bakes a bone-parented mesh's rest transform into armature-local space and skins 100% to target_bone_name."""
    bpy.context.view_layer.update()
    # Transform vertices into armature local space
    arm_inv = arm_obj.matrix_world.inverted()
    rel_m = arm_inv @ mesh_obj.matrix_world
    for v in mesh_obj.data.vertices:
        v.co = (rel_m @ v.co) + local_offset_vec
    mesh_obj.parent = arm_obj
    mesh_obj.parent_type = 'OBJECT'
    mesh_obj.parent_bone = ''
    mesh_obj.matrix_basis = Matrix.Identity(4)
    mesh_obj.vertex_groups.clear()
    vg = mesh_obj.vertex_groups.new(name=target_bone_name)
    vg.add(list(range(len(mesh_obj.data.vertices))), 1.0, 'REPLACE')
    for m in list(mesh_obj.modifiers):
        if m.type == 'ARMATURE':
            mesh_obj.modifiers.remove(m)
    mod = mesh_obj.modifiers.new(name="Armature", type='ARMATURE')
    mod.object = arm_obj


def import_samurai_kabuto_parts(samurai_glb_path):
    """Imports Cylinder.010 (normal-mapped Kabuto) & Samurai_Maedate (golden horns) in rest pose."""
    # Use a temporary collection/import cleanly
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=samurai_glb_path)
    added = [o for o in bpy.data.objects if o not in before]

    sam_arm = next((o for o in added if o.type == 'ARMATURE'), None)
    if sam_arm:
        sam_arm.animation_data_clear()
        bpy.context.view_layer.objects.active = sam_arm
        bpy.ops.object.mode_set(mode='POSE')
        for pb in sam_arm.pose.bones:
            pb.location = (0, 0, 0)
            pb.rotation_euler = (0, 0, 0)
            pb.rotation_quaternion = (1, 0, 0, 0)
            pb.scale = (1, 1, 1)
        bpy.ops.object.mode_set(mode='OBJECT')
        bpy.context.view_layer.update()

    keep = []
    for o in added:
        if o.type == 'MESH' and (o.name.startswith("Cylinder.010") or o.name.startswith("Samurai_Maedate")):
            # Bake current world matrix before unlinking sam_arm
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = mw
            for m in o.data.materials:
                if o.name.startswith("Cylinder.010"):
                    restyle_kabuto_material(m)
            keep.append(o)
        else:
            bpy.data.objects.remove(o, do_unlink=True)
    return keep


# ---------------------------------------------------------------------------
# Main Builder
# ---------------------------------------------------------------------------
def build_shiro_and_kansai():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import REAL anatomical Samurai Archer (`Cube.017` body + `Cube.020` human face/head + `Biped_hip` rig)
    bpy.ops.import_scene.gltf(filepath=YUMI_GLB)
    arm_obj = bpy.data.objects.get("Biped_hip")
    if not arm_obj:
        raise RuntimeError("Biped_hip missing from unit_yumi.glb")

    shiro_body_obj = None
    shiro_head_obj = None
    for o in list(bpy.data.objects):
        if o.type == 'MESH':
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
    bpy.ops.object.mode_set(mode='POSE')
    for pb in arm_obj.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.ops.object.mode_set(mode='OBJECT')
    bpy.context.view_layer.update()

    # Restyle armor texture on body while keeping human skin & Cube.020 face 100% natural!
    for m in shiro_body_obj.data.materials:
        restyle_shiro_body_material(m)

    # Import real Kabuto (`Cylinder.010`) & golden crescent horns (`Samurai_Maedate`) from unit_samurai.glb
    kabuto_objs = import_samurai_kabuto_parts(SAMURAI_GLB)

    # Seat Shiro cleanly IN Kansai's contoured lacquer dragon saddle!
    # Saddle top is at Z = 1.44m; RIDER_WORLD_OFFSET Z = 0.60m puts Shiro's pelvis at ~1.58m seated cleanly!
    RIDER_WORLD_OFFSET = Vector((0.0, 0.14, 0.60))
    RIDER_LOCAL_OFFSET = RIDER_WORLD_OFFSET * INV_S

    # Bake Cube.020 (human head) into Biped_hip local space & join into Shiro_Rider_Body!
    bake_bone_child_mesh_to_armature(shiro_head_obj, arm_obj, "head", RIDER_LOCAL_OFFSET)
    for v in shiro_body_obj.data.vertices:
        v.co += RIDER_LOCAL_OFFSET

    bpy.ops.object.select_all(action='DESELECT')
    shiro_body_obj.select_set(True)
    shiro_head_obj.select_set(True)
    bpy.context.view_layer.objects.active = shiro_body_obj
    bpy.ops.object.join()
    shiro_body_obj.name = "Shiro_Rider_Body"
    shiro_body_obj.data.name = "Shiro_Rider_Body"

    # Bake Kabuto & Maedate into Biped_hip local space skinned to `head`
    for ko in kabuto_objs:
        bake_bone_child_mesh_to_armature(ko, arm_obj, "head", RIDER_LOCAL_OFFSET)

    # Shift all imported Biped edit_bones by RIDER_LOCAL_OFFSET & prune unused prop_* bones!
    KEEP_BIPED_BONES = {
        "hip", "spine", "spine1", "chest", "neck", "head",
        "shoulder_L", "arm_L", "forearm_L", "hand_L", "finger_L", "fingertip_L",
        "shoulder_R", "arm_R", "forearm_R", "hand_R", "finger_R", "fingertip_R",
        "thigh_L", "leg_L", "foot_L",
        "thigh_R", "leg_R", "foot_R",
    }
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_obj.data.edit_bones
    for b in list(eb):
        if b.name not in KEEP_BIPED_BONES:
            eb.remove(b)
    for b in list(eb):
        b.head += RIDER_LOCAL_OFFSET
        b.tail += RIDER_LOCAL_OFFSET

    def bone_world_head(bname):
        return eb[bname].head.copy() * ARM_SCALE

    shiro_head_w = bone_world_head("head")
    shiro_chest_w = bone_world_head("chest")
    shiro_hip_w = bone_world_head("hip")
    shiro_handL_w = bone_world_head("hand_L")
    shiro_armL_w = bone_world_head("arm_L")
    shiro_armR_w = bone_world_head("arm_R")

    # 2. BUILD LIVING ARTICULATED DRAGON KANSAI SKELETON (~28 Dragon bones + 2 Cloak bones + 24 Biped = ~54 bones)
    def add_dbone(name, head_w, tail_w, parent=None, use_connect=False, roll_vec=(0.0, 0.0, 1.0)):
        b = eb.new(name)
        b.head = W(*head_w)
        b.tail = W(*tail_w)
        if parent:
            b.parent = eb[parent]
            b.use_connect = use_connect
        b.align_roll(Vector(roll_vec))
        return b

    # Serpentine Front Spine: DragonRoot -> Chest -> Neck1 -> Neck2 -> Neck3 -> Head + Jaw + WhiskerL/R
    add_dbone("DragonRoot", (0.0, 0.14, 1.00), (0.0, -0.26, 1.06), roll_vec=(0, 0, 1))
    add_dbone("Chest",  (0.0, -0.10, 1.05), (0.0, -0.82, 1.24), "DragonRoot", roll_vec=(0, 0, 1))
    add_dbone("Neck1",  (0.0, -0.82, 1.24), (0.0, -1.14, 1.60), "Chest", True, roll_vec=(0, 0, 1))
    add_dbone("Neck2",  (0.0, -1.14, 1.60), (0.0, -1.42, 2.00), "Neck1", True, roll_vec=(0, 0, 1))
    add_dbone("Neck3",  (0.0, -1.42, 2.00), (0.0, -1.68, 2.36), "Neck2", True, roll_vec=(0, 0, 1))
    add_dbone("Head",   (0.0, -1.68, 2.36), (0.0, -2.44, 2.30), "Neck3", True, roll_vec=(0, 0, 1))
    add_dbone("Jaw",    (0.0, -1.86, 2.20), (0.0, -2.38, 2.12), "Head", False, roll_vec=(0, 0, 1))
    add_dbone("WhiskerL", (0.16, -2.38, 2.27), (0.64, -2.38, 2.34), "Head", False, roll_vec=(0, 0, 1))
    add_dbone("WhiskerR", (-0.16, -2.38, 2.27), (-0.64, -2.38, 2.34), "Head", False, roll_vec=(0, 0, 1))

    # Serpentine Rear Spine: DragonRoot -> BodyMid -> Pelvis -> Tail1..4
    add_dbone("BodyMid", (0.0, 0.14, 1.00), (0.0, 0.86, 0.96), "DragonRoot", roll_vec=(0, 0, 1))
    add_dbone("Pelvis",  (0.0, 0.86, 0.96), (0.0, 1.54, 0.90), "BodyMid", True, roll_vec=(0, 0, 1))
    add_dbone("Tail1",   (0.0, 1.54, 0.90), (0.0, 2.16, 0.96), "Pelvis", True, roll_vec=(0, 0, 1))
    add_dbone("Tail2",   (0.0, 2.16, 0.96), (0.0, 2.74, 1.28), "Tail1", True, roll_vec=(0, 0, 1))
    add_dbone("Tail3",   (0.0, 2.74, 1.28), (0.0, 3.18, 1.82), "Tail2", True, roll_vec=(0, 0, 1))
    add_dbone("Tail4",   (0.0, 3.18, 1.82), (0.0, 3.66, 2.36), "Tail3", True, roll_vec=(0, 0, 1))

    # 4 FULL 3-Joint Articulated Dragon Legs (Upper -> Lower -> Paw)
    # align_roll((0, 1, 0)) aligns local +X to world +X: +rx swings backward (+Y) / folds back, -rx swings forward (-Y)!
    add_dbone("LegFL_Up", (0.40, -0.60, 1.02), (0.58, -0.52, 0.52), "Chest", False, roll_vec=(0, 1, 0))
    add_dbone("LegFL_Lo", (0.58, -0.52, 0.52), (0.56, -0.84, 0.08), "LegFL_Up", True, roll_vec=(0, 1, 0))
    add_dbone("PawFL",    (0.56, -0.84, 0.08), (0.56, -1.06, 0.02), "LegFL_Lo", True, roll_vec=(0, 0, -1))

    add_dbone("LegFR_Up", (-0.40, -0.60, 1.02), (-0.58, -0.52, 0.52), "Chest", False, roll_vec=(0, 1, 0))
    add_dbone("LegFR_Lo", (-0.58, -0.52, 0.52), (-0.56, -0.84, 0.08), "LegFR_Up", True, roll_vec=(0, 1, 0))
    add_dbone("PawFR",    (-0.56, -0.84, 0.08), (-0.56, -1.06, 0.02), "LegFR_Lo", True, roll_vec=(0, 0, -1))

    add_dbone("LegBL_Up", (0.38, 1.16, 0.92), (0.54, 1.24, 0.50), "Pelvis", False, roll_vec=(0, 1, 0))
    add_dbone("LegBL_Lo", (0.54, 1.24, 0.50), (0.52, 1.04, 0.08), "LegBL_Up", True, roll_vec=(0, 1, 0))
    add_dbone("PawBL",    (0.52, 1.04, 0.08), (0.52, 0.82, 0.02), "LegBL_Lo", True, roll_vec=(0, 0, -1))

    add_dbone("LegBR_Up", (-0.38, 1.16, 0.92), (-0.54, 1.24, 0.50), "Pelvis", False, roll_vec=(0, 1, 0))
    add_dbone("LegBR_Lo", (-0.54, 1.24, 0.50), (-0.52, 1.04, 0.08), "LegBR_Up", True, roll_vec=(0, 1, 0))
    add_dbone("PawBR",    (-0.52, 1.04, 0.08), (-0.52, 0.82, 0.02), "LegBR_Lo", True, roll_vec=(0, 0, -1))

    # RiderMount + 2-Bone Flowing Silk Cloak (`Cloak1` -> `Cloak2` parented to `chest`)
    add_dbone("RiderMount", (0.0, 0.14, 1.12), (0.0, 0.14, 1.52), "DragonRoot", False, roll_vec=(0, 0, 1))
    eb["hip"].parent = eb["RiderMount"]
    eb["hip"].use_connect = False

    c1_top = shiro_chest_w + Vector((0.0, 0.14, 0.25))
    c1_mid = shiro_chest_w + Vector((0.0, 0.28, -0.08))
    c2_end = shiro_chest_w + Vector((0.0, 0.46, -0.44))
    add_dbone("Cloak1", c1_top, c1_mid, "chest", False, roll_vec=(0, 1, 0))
    add_dbone("Cloak2", c1_mid, c2_end, "Cloak1", True, roll_vec=(0, 1, 0))

    bpy.ops.object.mode_set(mode='OBJECT')

    # 3. Rich Japanese Fine-Art PBR Materials
    mat_scales = make_dragon_scale_mat()
    mat_dark_jade = make_pbr_mat("Mat_KansaiDarkJade", (0.04, 0.24, 0.17, 1.0), rough=0.42, metal=0.10)
    mat_belly = make_pbr_mat("Mat_KansaiBelly", (0.94, 0.84, 0.52, 1.0), rough=0.36, metal=0.22, coat=0.12)
    mat_gold = make_pbr_mat("Mat_KansaiGold", (0.95, 0.74, 0.20, 1.0), rough=0.22, metal=0.88, coat=0.25)
    mat_mane = make_pbr_mat("Mat_KansaiMane", (0.96, 0.70, 0.16, 1.0), rough=0.36, metal=0.32, emissive=(0.98, 0.62, 0.12), em_str=0.16)
    mat_antler = make_pbr_mat("Mat_KansaiAntler", (0.88, 0.72, 0.34, 1.0), rough=0.28, metal=0.52)
    mat_eye = make_pbr_mat("Mat_KansaiEye", (1.0, 0.78, 0.08, 1.0), rough=0.06, metal=0.0, emissive=(1.0, 0.66, 0.04), em_str=4.2)
    mat_pupil = make_pbr_mat("Mat_KansaiPupil", (0.03, 0.01, 0.01, 1.0), rough=0.08, metal=0.0)
    mat_ivory = make_pbr_mat("Mat_KansaiIvory", (0.97, 0.94, 0.85, 1.0), rough=0.22, metal=0.05)
    mat_throat = make_pbr_mat("Mat_KansaiThroat", (0.68, 0.09, 0.07, 1.0), rough=0.28, metal=0.0, emissive=(0.95, 0.24, 0.05), em_str=0.85)
    mat_lacquer = make_pbr_mat("Mat_ShiroLacquer", (0.06, 0.07, 0.11, 1.0), rough=0.22, metal=0.55, coat=0.55)
    mat_crimson = make_pbr_mat("Mat_ShiroCrimson", (0.76, 0.11, 0.12, 1.0), rough=0.48, metal=0.06)
    mat_bow = make_pbr_mat("Mat_YumiBlackLacquer", (0.05, 0.04, 0.05, 1.0), rough=0.18, metal=0.32, coat=0.4)
    mat_arrow_glow = make_pbr_mat("Mat_ShiroGoldArrow", (1.0, 0.86, 0.34, 1.0), rough=0.18, metal=0.78, emissive=(1.0, 0.78, 0.24), em_str=1.2)

    # 4. SCULPT DRAGON KANSAI (`Kansai_Dragon`) — ~20k Crisp Organic Triangles!
    sc = SkinnedSculptor("Kansai_Dragon", INV_S)
    i_scales = sc.add_mat(mat_scales)
    i_dark_jade = sc.add_mat(mat_dark_jade)
    i_belly = sc.add_mat(mat_belly)
    i_gold = sc.add_mat(mat_gold)
    i_mane = sc.add_mat(mat_mane)
    i_antler = sc.add_mat(mat_antler)
    i_eye = sc.add_mat(mat_eye)
    i_pupil = sc.add_mat(mat_pupil)
    i_ivory = sc.add_mat(mat_ivory)
    i_throat = sc.add_mat(mat_throat)
    i_lacquer = sc.add_mat(mat_lacquer)
    i_crimson = sc.add_mat(mat_crimson)

    # Smooth 3-segment Catmull-Rom serpentine spine with subtle saddle dip at Y = 0.14
    spine_ctrl = [
        (Vector((0.0, -1.72, 2.36)), 0.22),
        (Vector((0.0, -1.46, 2.12)), 0.24),
        (Vector((0.0, -1.20, 1.76)), 0.27),
        (Vector((0.0, -0.94, 1.40)), 0.32),
        (Vector((0.0, -0.66, 1.16)), 0.40),
        (Vector((0.0, -0.28, 1.06)), 0.42),
        (Vector((0.0,  0.14, 0.99)), 0.36),  # Contoured saddle waist dip!
        (Vector((0.0,  0.56, 0.98)), 0.39),
        (Vector((0.0,  1.02, 0.95)), 0.39),
        (Vector((0.0,  1.48, 0.90)), 0.34),
        (Vector((0.0,  1.94, 0.92)), 0.27),
        (Vector((0.0,  2.38, 1.08)), 0.21),
        (Vector((0.0,  2.78, 1.38)), 0.16),
        (Vector((0.0,  3.14, 1.78)), 0.12),
        (Vector((0.0,  3.45, 2.14)), 0.085),
        (Vector((0.0,  3.70, 2.40)), 0.044),
    ]
    spine_dense = catmull_rom(spine_ctrl, samples_per_seg=3)
    spine_knots = [
        (0.00, "Head"), (0.08, "Neck3"), (0.16, "Neck2"), (0.25, "Neck1"),
        (0.35, "Chest"), (0.45, "DragonRoot"), (0.56, "BodyMid"),
        (0.67, "Pelvis"), (0.77, "Tail1"), (0.86, "Tail2"),
        (0.94, "Tail3"), (1.00, "Tail4"),
    ]
    spine_rings = []
    n_sp = len(spine_dense)
    for k, (pos, r) in enumerate(spine_dense):
        t = k / max(1, n_sp - 1)
        w = interpolate_spine_weights(t, spine_knots)
        spine_rings.append((pos, r, r * 0.94, w, 0.18, 0.12))
    sc.add_tube(spine_rings, i_scales, u_scale=2.2, v_scale=11.0, cap_start=True, cap_end=True, n_seg=24)

    # Sleek Overlapping Cream-Gold Ventral Belly Scute Plates (snugly hugging the underside!)
    for k in range(1, n_sp - 2):
        p0, r0 = spine_dense[k]
        p1, r1 = spine_dense[k + 1]
        mid = (p0 + p1) * 0.5
        r_avg = (r0 + r1) * 0.5
        seg_len = (p1 - p0).length * 1.15
        tang = (p1 - p0).normalized()
        pitch = math.atan2(tang.z, math.hypot(tang.x, tang.y))
        # Build thin wide curved ventral shell along the underside (NOT puffy spheres!)
        sc.add_curved_armor_shell(
            mid, (pitch + math.radians(90), 0.0, 0.0),
            r_avg * 0.86, r_avg * 0.84, r_avg * 0.86, r_avg * 0.84, seg_len,
            -145.0, -35.0, 0.022, i_belly, spine_rings[k][3],
            n_u=8, n_v=2, lamellar_ribs=1, rib_depth=0.006
        )

    # Flowing Flame-Curved Golden Dorsal Crest Fin (skipping saddle zone 0.36..0.50)
    for k in range(1, n_sp - 2, 2):
        t = k / max(1, n_sp - 1)
        if 0.35 <= t <= 0.50:
            continue
        p0, r0 = spine_dense[k]
        p1, _ = spine_dense[k + 1]
        tang = (p1 - p0).normalized()
        up_n = Vector((1, 0, 0)).cross(tang).normalized()
        if up_n.z < 0:
            up_n = -up_n
        top_p = p0 + up_n * (r0 * 0.82)
        fin_h = 0.24 if t < 0.32 else (0.18 if t < 0.75 else 0.15)
        fin_w = 0.042 if t < 0.32 else 0.030
        sc.add_smooth_strand([
            (top_p - tang * 0.04, fin_w),
            (top_p + up_n * (fin_h * 0.70) + tang * (fin_h * 0.55), fin_w * 0.70),
            (top_p + up_n * (fin_h * 0.90) + tang * (fin_h * 1.45), fin_w * 0.32),
            (top_p + up_n * (fin_h * 0.66) + tang * (fin_h * 2.10), 0.004),
        ], i_mane, spine_rings[k][3], segs=7, samples_per_seg=2, squash_z=1.35)

    # Lush Flame-Gold Tail Plume
    tail_tip = spine_dense[-1][0]
    for dx, dy, dz, br in (
        (0.00, 0.78, 0.52, 0.066), (0.14, 0.68, 0.38, 0.050), (-0.14, 0.68, 0.38, 0.050),
        (0.08, 0.54, 0.72, 0.046), (-0.08, 0.54, 0.72, 0.046), (0.20, 0.52, 0.18, 0.038), (-0.20, 0.52, 0.18, 0.038),
    ):
        sc.add_smooth_strand([
            (tail_tip, br),
            (tail_tip + Vector((dx * 0.45, dy * 0.42, dz * 0.55)), br * 0.80),
            (tail_tip + Vector((dx * 0.92, dy * 0.88, dz * 0.85)), br * 0.42),
            (tail_tip + Vector((dx * 1.25, dy * 1.24, dz * 0.72)), 0.004),
        ], i_mane, [("Tail4", 1.0)], segs=7, samples_per_seg=2)

    # Sculpted Dragon Head, Cranium, Snout, Antlers, Fangs & Animated Whiskers!
    w_head = [("Head", 1.0)]
    w_jaw = [("Jaw", 1.0)]
    head_ctrl = [
        (Vector((0.0, -1.66, 2.38)), 0.250),
        (Vector((0.0, -1.84, 2.41)), 0.290),
        (Vector((0.0, -2.02, 2.35)), 0.228),
        (Vector((0.0, -2.20, 2.31)), 0.192),
        (Vector((0.0, -2.38, 2.32)), 0.198),
        (Vector((0.0, -2.50, 2.28)), 0.105),
        (Vector((0.0, -2.56, 2.26)), 0.028),
    ]
    head_dense = catmull_rom(head_ctrl, samples_per_seg=3)
    head_rings = []
    for idx, (pos, r) in enumerate(head_dense):
        t = idx / max(1, len(head_dense) - 1)
        rx = r * (1.12 if 0.15 < t < 0.78 else 0.98)
        rz = r * (0.86 if t > 0.45 else 0.96)
        head_rings.append((pos, rx, rz, w_head, 0.30, 0.18))
    sc.add_tube(head_rings, i_scales, u_scale=1.6, v_scale=2.8, cap_start=True, cap_end=True, n_seg=22)

    sc.add_smooth_strand([
        (Vector((0.0, -2.44, 2.39)), 0.050),
        (Vector((0.0, -2.26, 2.43)), 0.062),
        (Vector((0.0, -2.02, 2.50)), 0.070),
        (Vector((0.0, -1.76, 2.54)), 0.046),
    ], i_dark_jade, w_head, segs=8, samples_per_seg=2, squash_z=0.75)

    for s in (-1.0, 1.0):
        wb = "WhiskerL" if s > 0 else "WhiskerR"
        sc.add_ellipsoid((s * 0.125, -2.40, 2.36), (0.076, 0.090, 0.066), (0.08, 0.0, s * 0.28), i_scales, w_head, segs=12, rings=8)
        sc.add_ellipsoid((s * 0.145, -2.44, 2.36), (0.028, 0.036, 0.026), (0.0, 0.0, s * 0.25), i_pupil, w_head, segs=8, rings=6)
        sc.add_ellipsoid((s * 0.22, -1.94, 2.30), (0.11, 0.16, 0.11), (0.0, 0.0, -s * 0.22), i_scales, w_head, segs=12, rings=8)

        sc.add_smooth_strand([
            (Vector((s * 0.11, -2.14, 2.44)), 0.046),
            (Vector((s * 0.21, -2.00, 2.52)), 0.062),
            (Vector((s * 0.27, -1.82, 2.54)), 0.050),
            (Vector((s * 0.30, -1.62, 2.58)), 0.015),
        ], i_dark_jade, w_head, segs=8, samples_per_seg=2, squash_z=0.72)

        sc.add_smooth_strand([
            (Vector((s * 0.14, -2.10, 2.49)), 0.030),
            (Vector((s * 0.24, -1.94, 2.58)), 0.036),
            (Vector((s * 0.32, -1.68, 2.66)), 0.022),
            (Vector((s * 0.38, -1.42, 2.72)), 0.004),
        ], i_gold, w_head, segs=7, samples_per_seg=2)

        sc.add_ellipsoid((s * 0.215, -2.01, 2.42), (0.056, 0.072, 0.052), (0.0, 0.0, -s * 0.28), i_eye, w_head, segs=12, rings=8)
        sc.add_ellipsoid((s * 0.256, -2.03, 2.42), (0.012, 0.016, 0.044), (0.0, 0.0, -s * 0.28), i_pupil, w_head, segs=8, rings=6)

        sc.add_smooth_strand([
            (Vector((s * 0.24, -1.78, 2.42)), 0.050),
            (Vector((s * 0.36, -1.58, 2.50)), 0.034),
            (Vector((s * 0.44, -1.36, 2.58)), 0.005),
        ], i_scales, w_head, segs=7, samples_per_seg=2, squash_z=0.65)

        # Sweeping Coral-Gold Stag Antlers
        sc.add_smooth_strand([
            (Vector((s * 0.14, -1.74, 2.54)), 0.046),
            (Vector((s * 0.22, -1.54, 2.76)), 0.036),
            (Vector((s * 0.32, -1.26, 2.98)), 0.026),
            (Vector((s * 0.40, -0.94, 3.22)), 0.015),
            (Vector((s * 0.42, -0.76, 3.36)), 0.004),
        ], i_antler, w_head, segs=8, samples_per_seg=2)
        sc.add_smooth_strand([
            (Vector((s * 0.22, -1.54, 2.76)), 0.026),
            (Vector((s * 0.28, -1.66, 2.96)), 0.018),
            (Vector((s * 0.30, -1.70, 3.14)), 0.004),
        ], i_antler, w_head, segs=7, samples_per_seg=2)
        sc.add_smooth_strand([
            (Vector((s * 0.32, -1.26, 2.98)), 0.022),
            (Vector((s * 0.44, -1.16, 3.16)), 0.014),
            (Vector((s * 0.50, -1.08, 3.32)), 0.004),
        ], i_antler, w_head, segs=7, samples_per_seg=2)

        # Articulated Flowing S-Curved Golden Whiskers (Head -> WhiskerL/R)
        sc.add_smooth_strand([
            (Vector((s * 0.16, -2.38, 2.27)), 0.022),
            (Vector((s * 0.38, -2.56, 2.22)), 0.018),
            (Vector((s * 0.66, -2.42, 2.34)), 0.014),
            (Vector((s * 0.88, -2.02, 2.54)), 0.010),
            (Vector((s * 0.96, -1.58, 2.74)), 0.003),
        ], i_gold, lambda u, wb_name=wb: [("Head", max(0.0, 1.0 - u * 2.2)), (wb_name, min(1.0, u * 2.2))], segs=7, samples_per_seg=3)

        # Flowing Golden Mane Locks
        for x0, y0, z0, x1, y1, z1, x2, y2, z2, r0 in (
            (0.22, -1.78, 2.20,  0.40, -1.48, 2.18,  0.46, -1.12, 2.08, 0.050),
            (0.24, -1.76, 2.30,  0.42, -1.44, 2.34,  0.50, -1.04, 2.30, 0.052),
            (0.22, -1.72, 2.40,  0.38, -1.36, 2.48,  0.44, -0.96, 2.46, 0.048),
            (0.16, -1.66, 2.48,  0.28, -1.28, 2.60,  0.34, -0.88, 2.62, 0.046),
        ):
            sc.add_smooth_strand([
                (Vector((s * x0, y0, z0)), r0),
                (Vector((s * x1, y1, z1)), r0 * 0.72),
                (Vector((s * x2, y2, z2)), r0 * 0.34),
                (Vector((s * (x2 + 0.04), y2 + 0.24, z2 - 0.05)), 0.004),
            ], i_mane, lambda u: [("Head", 1.0 - u * 0.4), ("Neck3", u * 0.4)], segs=7, samples_per_seg=2, squash_z=0.72)

        for fy, fl, fr in ((-2.36, 0.13, 0.025), (-2.22, 0.09, 0.019), (-2.08, 0.075, 0.017)):
            sc.add_smooth_strand([
                (Vector((s * 0.125, fy, 2.22)), fr),
                (Vector((s * 0.130, fy - 0.015, 2.22 - fl * 0.55)), fr * 0.62),
                (Vector((s * 0.125, fy + 0.01, 2.22 - fl)), 0.003),
            ], i_ivory, w_head, segs=6, samples_per_seg=2)

    # Lower Jaw + Fiery Throat + Lower Fangs + Beard
    jaw_ctrl = [
        (Vector((0.0, -1.80, 2.18)), 0.18),
        (Vector((0.0, -2.06, 2.14)), 0.155),
        (Vector((0.0, -2.30, 2.13)), 0.130),
        (Vector((0.0, -2.44, 2.14)), 0.088),
    ]
    jaw_dense = catmull_rom(jaw_ctrl, samples_per_seg=2)
    sc.add_tube([(p, r * 1.15, r * 0.56, w_jaw, 0.22, 0.05) for (p, r) in jaw_dense], i_scales, u_scale=1.2, v_scale=1.6, cap_start=True, cap_end=True, n_seg=16)
    sc.add_ellipsoid((0.0, -2.10, 2.18), (0.11, 0.26, 0.045), (0.06, 0.0, 0.0), i_throat, w_jaw, segs=10, rings=6)

    for s in (-1.0, 1.0):
        sc.add_smooth_strand([(Vector((s * 0.095, -2.34, 2.17)), 0.021), (Vector((s * 0.095, -2.35, 2.26)), 0.003)], i_ivory, w_jaw, segs=6, samples_per_seg=2)
        sc.add_smooth_strand([
            (Vector((s * 0.06, -2.34, 2.08)), 0.032),
            (Vector((s * 0.10, -2.24, 1.90)), 0.022),
            (Vector((s * 0.12, -2.06, 1.76)), 0.004),
        ], i_mane, w_jaw, segs=7, samples_per_seg=2)
    sc.add_smooth_strand([
        (Vector((0.0, -2.40, 2.07)), 0.038),
        (Vector((0.0, -2.30, 1.84)), 0.024),
        (Vector((0.0, -2.10, 1.66)), 0.004),
    ], i_mane, w_jaw, segs=7, samples_per_seg=2)

    # 4 Muscular 3-Joint Dragon Legs (`Leg*_Up -> Leg*_Lo -> Paw*`)
    def build_dragon_leg(s, is_front):
        if is_front:
            b_up, b_lo, b_paw = ("LegFL_Up", "LegFL_Lo", "PawFL") if s > 0 else ("LegFR_Up", "LegFR_Lo", "PawFR")
            p0 = Vector((s * 0.34, -0.60, 1.02))
            p1 = Vector((s * 0.56, -0.50, 0.54))
            p2 = Vector((s * 0.55, -0.84, 0.08))
            parent_b = "Chest"
        else:
            b_up, b_lo, b_paw = ("LegBL_Up", "LegBL_Lo", "PawBL") if s > 0 else ("LegBR_Up", "LegBR_Lo", "PawBR")
            p0 = Vector((s * 0.33, 1.16, 0.92))
            p1 = Vector((s * 0.54, 1.24, 0.50))
            p2 = Vector((s * 0.52, 1.04, 0.08))
            parent_b = "Pelvis"

        sc.add_ellipsoid(p0 + Vector((s * 0.08, 0.0, -0.02)), (0.23, 0.25, 0.23), (0.0, s * 0.25, 0.0), i_scales, [(b_up, 0.65), (parent_b, 0.35)], segs=14, rings=8)

        leg_ctrl = [
            (p0, 0.22),
            (p0 * 0.45 + p1 * 0.55 + Vector((s * 0.05, 0.02, 0.02)), 0.18),
            (p1, 0.15),
            (p1 * 0.5 + p2 * 0.5 + Vector((0.0, -0.04, 0.0)), 0.128),
            (p2, 0.118),
        ]
        leg_dense = catmull_rom(leg_ctrl, samples_per_seg=3)
        leg_rings = []
        n_l = len(leg_dense)
        for idx, (pos, r) in enumerate(leg_dense):
            u = idx / max(1, n_l - 1)
            if u < 0.20:
                w = [(b_up, 0.72), (parent_b, 0.28)]
            elif u < 0.40:
                w = [(b_up, 0.94), (b_lo, 0.06)]
            elif u < 0.68:
                blend = (u - 0.40) / 0.28
                w = [(b_up, 1.0 - blend), (b_lo, blend)]
            elif u < 0.88:
                w = [(b_lo, 1.0)]
            else:
                blend = (u - 0.88) / 0.12
                w = [(b_lo, 1.0 - blend * 0.5), (b_paw, blend * 0.5)]
            leg_rings.append((pos, r, r * 0.95, w, 0.06, 0.06))
        sc.add_tube(leg_rings, i_scales, u_scale=1.3, v_scale=3.0, cap_start=True, cap_end=True, n_seg=16)

        elbow_p = p1 + Vector((s * 0.04, 0.06, 0.02))
        sc.add_smooth_strand([
            (elbow_p, 0.042),
            (elbow_p + Vector((s * 0.10, 0.22, 0.06)), 0.030),
            (elbow_p + Vector((s * 0.14, 0.44, 0.16)), 0.017),
            (elbow_p + Vector((s * 0.12, 0.60, 0.24)), 0.004),
        ], i_mane, [(b_up, 0.55), (b_lo, 0.45)], segs=7, samples_per_seg=2)

        # Articulated Clawed Paw + 3 Eagle Talons (`Paw*`)
        paw_c = p2 + Vector((0.0, -0.06, -0.025))
        sc.add_ellipsoid(paw_c, (0.155, 0.185, 0.062), (0.0, 0.0, 0.0), i_scales, [(b_paw, 1.0)], segs=12, rings=6)
        for ang_deg in (-34.0, 0.0, 34.0):
            rad = math.radians(ang_deg)
            dx, dy = math.sin(rad), -math.cos(rad)
            base = paw_c + Vector((dx * 0.115, dy * 0.145, 0.014))
            sc.add_smooth_strand([
                (base, 0.038),
                (base + Vector((dx * 0.095, dy * 0.105, 0.028)), 0.026),
                (base + Vector((dx * 0.175, dy * 0.195, -0.012)), 0.015),
                (base + Vector((dx * 0.215, dy * 0.235, -0.052)), 0.003),
            ], i_gold, [(b_paw, 1.0)], segs=7, samples_per_seg=2)
        sc.add_smooth_strand([
            (paw_c + Vector((-s * 0.05, 0.14, 0.015)), 0.028),
            (paw_c + Vector((-s * 0.07, 0.23, 0.004)), 0.016),
            (paw_c + Vector((-s * 0.08, 0.29, -0.042)), 0.003),
        ], i_gold, [(b_paw, 1.0)], segs=6, samples_per_seg=2)

    for s in (1.0, -1.0):
        build_dragon_leg(s, True)
        build_dragon_leg(s, False)

    # Carved Imperial Lacquer & Gold Dragon Saddle (Kura + Aori + Abumi Stirrups)
    w_sad = [("DragonRoot", 0.78), ("BodyMid", 0.22)]
    # Curved quilted crimson saddle blanket wrapping cleanly over Kansai's back
    sc.add_curved_armor_shell(
        (0.0, 0.14, 1.02), (math.radians(90), 0.0, 0.0),
        0.41, 0.38, 0.41, 0.38, 0.92,
        -25.0, 205.0, 0.032, i_crimson, w_sad, n_u=14, n_v=5, lamellar_ribs=0
    )
    # Lacquer saddle base & raised gold pommel/cantle arches
    sc.add_curved_armor_shell(
        (0.0, 0.14, 1.12), (math.radians(90), 0.0, 0.0),
        0.37, 0.33, 0.37, 0.33, 0.66,
        -10.0, 190.0, 0.036, i_lacquer, w_sad, n_u=12, n_v=4, lamellar_ribs=0
    )
    sc.add_smooth_strand([
        (Vector((-0.26, -0.18, 1.36)), 0.032),
        (Vector((-0.14, -0.20, 1.54)), 0.038),
        (Vector(( 0.00, -0.21, 1.59)), 0.042),
        (Vector(( 0.14, -0.20, 1.54)), 0.038),
        (Vector(( 0.26, -0.18, 1.36)), 0.032),
    ], i_gold, w_sad, segs=8, samples_per_seg=3, squash_z=0.75)
    sc.add_smooth_strand([
        (Vector((-0.26, 0.46, 1.36)), 0.032),
        (Vector((-0.14, 0.48, 1.52)), 0.038),
        (Vector(( 0.00, 0.49, 1.56)), 0.042),
        (Vector(( 0.14, 0.48, 1.52)), 0.038),
        (Vector(( 0.26, 0.46, 1.36)), 0.032),
    ], i_gold, w_sad, segs=8, samples_per_seg=3, squash_z=0.75)
    for s in (-1.0, 1.0):
        # Contoured saddle flaps (Aori) tucked cleanly UNDER Shiro's legs against dragon flanks + golden stirrups
        sc.add_curved_armor_shell(
            (s * 0.21, 0.14, 1.01), (0.0, s * 0.18, 0.0),
            0.11, 0.26, 0.12, 0.23, 0.26,
            (-36.0 if s > 0 else 144.0), (36.0 if s > 0 else 216.0),
            0.015, i_lacquer, w_sad, n_u=6, n_v=4, lamellar_ribs=2, rib_depth=0.004
        )
        sc.add_curved_armor_shell(
            (s * 0.22, 0.14, 0.88), (0.0, s * 0.18, 0.0),
            0.122, 0.235, 0.126, 0.228, 0.032,
            (-36.0 if s > 0 else 144.0), (36.0 if s > 0 else 216.0),
            0.016, i_gold, w_sad, n_u=6, n_v=2, lamellar_ribs=0
        )
        sc.add_smooth_strand([
            (Vector((s * 0.35, 0.12, 1.16)), 0.014),
            (Vector((s * 0.43, 0.10, 0.96)), 0.013),
            (Vector((s * 0.45, 0.08, 0.80)), 0.014),
        ], i_gold, w_sad, segs=6, samples_per_seg=2)
        sc.add_ellipsoid((s * 0.45, 0.06, 0.78), (0.044, 0.095, 0.036), (0.0, 0.0, 0.0), i_gold, w_sad, segs=10, rings=6)

    kansai_obj = sc.build_object(arm_obj, subdiv_levels=0)

    # 5. SCULPT SHIRO RIDER REGALIA (`Shiro_Rider_Regalia`) — SLEEK CONTOURED ARMOR + FLOWING SILK CLOAK + YUMI BOW!
    sr = SkinnedSculptor("Shiro_Rider_Regalia", INV_S)
    r_lacquer = sr.add_mat(mat_lacquer)
    r_gold = sr.add_mat(mat_gold)
    r_crimson = sr.add_mat(mat_crimson)
    r_bow = sr.add_mat(mat_bow)
    r_arrow = sr.add_mat(mat_arrow_glow)
    r_ivory = sr.add_mat(mat_ivory)

    w_s_head = [("head", 1.0)]
    w_s_chest = [("chest", 1.0)]
    w_s_handL = [("hand_L", 1.0)]

    # Sleek Contoured O-Yoroi Breastplate Trim & Chest Crest Medallion hugging `Cube.017`
    sr.add_curved_armor_shell(
        shiro_chest_w + Vector((0.0, -0.02, 0.04)), (0.04, 0.0, 0.0),
        0.165, 0.125, 0.155, 0.118, 0.24,
        -148.0, -32.0, 0.018, r_lacquer, w_s_chest, n_u=10, n_v=4, lamellar_ribs=3, rib_depth=0.005
    )
    sr.add_curved_armor_shell(
        shiro_chest_w + Vector((0.0, -0.02, 0.145)), (0.04, 0.0, 0.0),
        0.168, 0.128, 0.165, 0.125, 0.036,
        -145.0, -35.0, 0.020, r_gold, w_s_chest, n_u=10, n_v=2, lamellar_ribs=0
    )
    sr.add_ellipsoid(shiro_chest_w + Vector((0.0, -0.142, 0.06)), (0.042, 0.016, 0.042), (0.0, 0.0, 0.0), r_gold, w_s_chest, segs=12, rings=6)

    # Flared Curved Kusazuri Waist Tassets wrapping smoothly over Shiro's thighs (`hip` + `thigh` blend)
    for s in (-1.0, 1.0):
        ang0, ang1 = (-36.0, 38.0) if s > 0 else (142.0, 216.0)
        sr.add_curved_armor_shell(
            shiro_hip_w + Vector((s * 0.08, 0.0, -0.08)), (0.0, s * 0.36, 0.0),
            0.145, 0.155, 0.185, 0.195, 0.22,
            ang0, ang1, 0.016, r_lacquer,
            lambda tv, side=s: [("hip", 1.0 - tv * 0.45), ("thigh_L" if side > 0 else "thigh_R", tv * 0.45)],
            n_u=8, n_v=4, lamellar_ribs=3, rib_depth=0.005
        )
        sr.add_curved_armor_shell(
            shiro_hip_w + Vector((s * 0.11, 0.0, -0.17)), (0.0, s * 0.36, 0.0),
            0.180, 0.190, 0.192, 0.200, 0.038,
            ang0, ang1, 0.018, r_gold,
            lambda tv, side=s: [("hip", 0.55), ("thigh_L" if side > 0 else "thigh_R", 0.45)],
            n_u=8, n_v=2, lamellar_ribs=0
        )

    # Sleek Curved O-Yoroi Shoulder Sode Armor Plates skinned to `arm_L` / `arm_R`
    for s, bn, pos in ((1.0, "arm_L", shiro_armL_w), (-1.0, "arm_R", shiro_armR_w)):
        ang0, ang1 = (-58.0, 58.0) if s > 0 else (122.0, 238.0)
        sr.add_curved_armor_shell(
            pos + Vector((s * 0.03, 0.0, -0.04)), (0.0, s * 0.18, 0.0),
            0.095, 0.115, 0.120, 0.135, 0.22,
            ang0, ang1, 0.015, r_lacquer, [(bn, 1.0)], n_u=8, n_v=4, lamellar_ribs=4, rib_depth=0.005
        )
        sr.add_curved_armor_shell(
            pos + Vector((s * 0.03, 0.0, 0.065)), (0.0, s * 0.18, 0.0),
            0.098, 0.118, 0.102, 0.120, 0.035,
            ang0, ang1, 0.017, r_gold, [(bn, 1.0)], n_u=8, n_v=2, lamellar_ribs=0
        )
        sr.add_curved_armor_shell(
            pos + Vector((s * 0.035, 0.0, -0.14)), (0.0, s * 0.18, 0.0),
            0.118, 0.132, 0.124, 0.138, 0.032,
            ang0, ang1, 0.017, r_crimson, [(bn, 1.0)], n_u=8, n_v=2, lamellar_ribs=0
        )

    # 2-Bone Articulated Flowing Crimson Silk Cloak (`chest -> Cloak1 -> Cloak2`) with sculpted vertical pleats!
    cloak_spine = [
        (shiro_chest_w + Vector((0.0, 0.14,  0.24)), Vector((0.0, 1.0, 0.15))),
        (shiro_chest_w + Vector((0.0, 0.21,  0.08)), Vector((0.0, 1.0, 0.22))),
        (shiro_chest_w + Vector((0.0, 0.28, -0.08)), Vector((0.0, 1.0, 0.28))),
        (shiro_chest_w + Vector((0.0, 0.37, -0.26)), Vector((0.0, 1.0, 0.34))),
        (shiro_chest_w + Vector((0.0, 0.46, -0.44)), Vector((0.0, 1.0, 0.38))),
        (shiro_chest_w + Vector((0.0, 0.52, -0.54)), Vector((0.0, 1.0, 0.40))),
    ]
    cloak_widths = [0.18, 0.23, 0.28, 0.33, 0.37, 0.39]
    cloak_knots = [(0.0, "chest"), (0.25, "Cloak1"), (0.72, "Cloak2"), (1.0, "Cloak2")]
    sr.add_draped_cloak(
        cloak_spine, cloak_widths, r_crimson, r_gold,
        lambda tv: interpolate_spine_weights(tv, cloak_knots), n_u=14
    )

    # Cylindrical Back Quiver (`Ebira`) with Gold Bands & 6 Feathered Golden Arrows
    quiv_base = shiro_chest_w + Vector((-0.11, 0.16, -0.02))
    quiv_top = shiro_chest_w + Vector((-0.19, 0.22, 0.32))
    sr.add_tube([
        (quiv_base, 0.042, 0.038, w_s_chest, 0.0, 0.0),
        (quiv_base.lerp(quiv_top, 0.5), 0.048, 0.044, w_s_chest, 0.0, 0.0),
        (quiv_top, 0.054, 0.050, w_s_chest, 0.0, 0.0),
    ], r_bow, u_scale=1.0, v_scale=1.5, cap_start=True, cap_end=True, n_seg=14)
    sr.add_tube([
        (quiv_top - Vector((-0.008, 0.006, 0.03)), 0.057, 0.053, w_s_chest, 0.0, 0.0),
        (quiv_top, 0.058, 0.054, w_s_chest, 0.0, 0.0),
    ], r_gold, u_scale=1.0, v_scale=1.0, cap_start=True, cap_end=True, n_seg=14)
    for ai in range(6):
        ox = (ai % 3 - 1) * 0.022
        oy = (ai // 3 - 0.5) * 0.020
        a_base = quiv_top + Vector((ox, oy, -0.02))
        a_tip = a_base + Vector((-0.05, 0.04, 0.20))
        sr.add_smooth_strand([(a_base, 0.006), (a_tip, 0.006)], r_gold, w_s_chest, segs=6, samples_per_seg=2)
        sr.add_ellipsoid(a_tip, (0.018, 0.006, 0.036), (0.15, -0.25, 0.0), r_ivory, w_s_chest, segs=6, rings=4)

    # Compute exact hand_L orientation in archer pose so nocked golden arrow points dead-forward (-Y)!
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'XYZ'
        pb.location = (0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
    rest_hand_m = arm_obj.data.bones["hand_L"].matrix_local.to_3x3()
    for bn, rx, ry, rz in (
        ("hip", -2.0, -2.0, 0.0), ("spine", 5.0, -1.5, 0.0), ("chest", 5.0, -2.0, -4.0),
        ("arm_L", -32.5, -17.0, -20.5), ("forearm_L", -20.5, -8.0, -18.0), ("hand_L", 15.5, -6.0, -4.0),
    ):
        arm_obj.pose.bones[bn].rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz))
    bpy.context.view_layer.update()
    pose_hand_m = arm_obj.pose.bones["hand_L"].matrix.to_3x3()
    arr_dir = (rest_hand_m @ (pose_hand_m.inverted() @ Vector((0.0, -1.0, 0.05)))).normalized()
    for pb in arm_obj.pose.bones:
        pb.rotation_euler = (0, 0, 0)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Tall Asymmetric Black-Lacquer & Gold Japanese Yumi Bow held naturally in `hand_L` + Nocked Golden Arrow!
    bow_grip = shiro_handL_w + Vector((0.04, -0.04, -0.01))
    bow_ctrl = [
        (bow_grip + Vector((0.0,  0.14, -0.54)), 0.011),
        (bow_grip + Vector((0.0, -0.02, -0.28)), 0.017),
        (bow_grip + Vector((0.0, -0.05,  0.00)), 0.021),
        (bow_grip + Vector((0.0, -0.02,  0.38)), 0.018),
        (bow_grip + Vector((0.0,  0.10,  0.70)), 0.014),
        (bow_grip + Vector((0.0,  0.20,  0.88)), 0.010),
    ]
    sr.add_smooth_strand(bow_ctrl, r_bow, w_s_handL, segs=8, samples_per_seg=3)
    sr.add_tube([
        (bow_grip + Vector((0.0, -0.05, -0.06)), 0.024, 0.024, w_s_handL, 0.0, 0.0),
        (bow_grip + Vector((0.0, -0.05,  0.06)), 0.024, 0.024, w_s_handL, 0.0, 0.0),
    ], r_gold, cap_start=True, cap_end=True, n_seg=10)
    sr.add_smooth_strand([
        (bow_ctrl[0][0], 0.004),
        (bow_grip + Vector((0.0, 0.16, 0.02)), 0.004),
        (bow_ctrl[-1][0], 0.004),
    ], r_ivory, w_s_handL, segs=5, samples_per_seg=2)
    # Nocked glowing golden arrow pointing dead-straight forward (-Y) across the bow grip!
    arr_nock = bow_grip - arr_dir * 0.22 + Vector((-0.02, 0.0, 0.03))
    arr_head = bow_grip + arr_dir * 0.56 + Vector((-0.02, 0.0, 0.03))
    sr.add_smooth_strand([(arr_nock, 0.007), (arr_head, 0.007)], r_arrow, w_s_handL, segs=6, samples_per_seg=2)
    sr.add_smooth_strand([(arr_head, 0.022), (arr_head + arr_dir * 0.08, 0.002)], r_arrow, w_s_handL, segs=6, samples_per_seg=2)

    shiro_regalia_obj = sr.build_object(arm_obj, subdiv_levels=0)

    # Join real sculpted Kabuto (`Cylinder.010`) + golden horns (`Samurai_Maedate`) cleanly into `Shiro_Rider_Regalia`!
    bpy.ops.object.select_all(action='DESELECT')
    shiro_regalia_obj.select_set(True)
    for ko in kabuto_objs:
        ko.select_set(True)
    bpy.context.view_layer.objects.active = shiro_regalia_obj
    bpy.ops.object.join()

    # Purge any leftover actions imported from unit_samurai.glb before baking our 10 clean clips!
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    if arm_obj.animation_data:
        arm_obj.animation_data_clear()

    # 6. BAKE ALL 10 BIOMECHANICAL, ZERO-PLASTIC SKELETAL ANIMATIONS
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'XYZ'

    def reset_pose():
        for pb in arm_obj.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)

    def set_rot(bname, rx_deg, ry_deg, rz_deg):
        pb = arm_obj.pose.bones.get(bname)
        if pb:
            pb.rotation_euler = (math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg))

    def set_loc_w(bname, lx_w, ly_w, lz_w):
        pb = arm_obj.pose.bones.get(bname)
        if pb:
            pb.location = (lx_w * INV_S, ly_w * INV_S, lz_w * INV_S)

    def pose_shiro_archer(aim_up_deg=0.0, draw_t=0.0, sway_z=0.0, lean_x=0.0, cloak_lift=18.0, cloak_wave=0.0, stirrup_stand=0.0):
        # Straddling Kansai's flanks cleanly outside saddle flaps into golden stirrups!
        set_rot("thigh_L", -36.0 + 12.0 * stirrup_stand, -16.0, -48.0)
        set_rot("leg_L",    52.0 - 16.0 * stirrup_stand,   0.0,   0.0)
        set_rot("thigh_R", -36.0 + 12.0 * stirrup_stand,  16.0,  48.0)
        set_rot("leg_R",    52.0 - 16.0 * stirrup_stand,   0.0,   0.0)

        set_rot("hip",    -2.0 + lean_x * 0.4, -8.0 * draw_t, sway_z * 0.4)
        set_rot("spine",   5.0 + lean_x * 0.4, -6.0 * draw_t, 0.0)
        set_rot("chest",   5.0 + lean_x - aim_up_deg * 0.35, -8.0 * draw_t, -4.0 + sway_z * 0.5)
        set_rot("head",   -8.0 - lean_x * 0.6 - aim_up_deg * 0.30, 12.0 * draw_t, sway_z * 0.3)

        set_rot("arm_L",     -28.0 - 18.0 * draw_t - aim_up_deg * 0.65, -14.0 - 12.0 * draw_t, -22.0 + 6.0 * draw_t)
        set_rot("forearm_L", -18.0 - 10.0 * draw_t, -8.0, -18.0)
        set_rot("hand_L",     14.0 +  6.0 * draw_t, -6.0,  -4.0)

        set_rot("arm_R",     -26.0 - 20.0 * draw_t - aim_up_deg * 0.55, -18.0 + 26.0 * draw_t, 30.0 + 34.0 * draw_t)
        set_rot("forearm_R", -42.0 -  8.0 * draw_t,  12.0, 38.0)
        set_rot("hand_R",      8.0 - 22.0 * draw_t,  14.0 + 28.0 * draw_t, 16.0 - 18.0 * draw_t)

        # 2-bone flowing silk cloak dynamics!
        set_rot("Cloak1", cloak_lift + cloak_wave * 0.5, cloak_wave * 0.4, sway_z * 0.7)
        set_rot("Cloak2", cloak_lift * 0.45 + cloak_wave * 1.1, -cloak_wave * 0.6, sway_z * 1.1)

    def pose_planted_leg(b_up, b_lo, b_paw, heave_z=0.0, sway_z=0.0, toe_out=0.0):
        """Keeps paw planted flat on ground while chest/pelvis breathes or shifts weight."""
        # Local +X: -rx swings leg forward (-Y), +rx folds shin backward (+Y)
        hip_rx = -heave_z * 55.0
        knee_rx = heave_z * 110.0
        set_rot(b_up, hip_rx, 0.0, sway_z)
        set_rot(b_lo, knee_rx, 0.0, 0.0)
        set_rot(b_paw, -(hip_rx + knee_rx), 0.0, toe_out)

    def pose_walk_leg(b_up, b_lo, b_paw, phase_01, stride_deg=24.0, lift_deg=44.0):
        """65% grounded stance (flat paw) / 35% swing-lift (folded knee, curling talons)."""
        u = phase_01 % 1.0
        if u < 0.65:
            # Ground stance: sweep smoothly from forward reach (-stride) to push-off (+stride)
            s_t = u / 0.65
            up_rx = stride_deg * (-1.0 + 2.0 * s_t)
            lo_rx = 4.0 + 8.0 * math.sin(s_t * math.pi)
            paw_rx = -(up_rx + lo_rx) * 0.90
        else:
            # Swing phase: drive leg forward (+stride -> -stride), fold knee (+lift_deg), curl talons (+24 deg)!
            w_t = (u - 0.65) / 0.35
            up_rx = stride_deg * (1.0 - 2.0 * smootherstep(w_t))
            swing_bell = math.sin(w_t * math.pi)
            lo_rx = 4.0 + lift_deg * (swing_bell ** 0.85)
            paw_rx = 26.0 * swing_bell
        set_rot(b_up, up_rx, 0.0, 0.0)
        set_rot(b_lo, lo_rx, 0.0, 0.0)
        set_rot(b_paw, paw_rx, 0.0, 0.0)

    def anim_idle(t):
        ph = t * math.tau
        br = asym_breath(t)
        scan = look_scan_curve(t)
        heave = br * 0.032
        sway = math.sin(ph) * 0.018

        set_loc_w("DragonRoot", sway, 0.0, heave)
        set_rot("DragonRoot", -(br - 0.4) * 2.0, math.sin(ph) * 1.2, math.sin(ph) * 2.0)
        set_rot("Chest", -(br - 0.4) * 3.2, 0.0, scan * 4.5 + math.sin(ph - 0.4) * 2.4)

        # Delayed serpentine neck & inquisitive imperial head scan (+rx lifts up, -rx dips down)
        scan_n1 = look_scan_curve(t - 0.05)
        scan_n2 = look_scan_curve(t - 0.10)
        scan_n3 = look_scan_curve(t - 0.15)
        scan_hd = look_scan_curve(t - 0.19)
        set_rot("Neck1", -2.4 * br - math.sin(ph - 0.8) * 1.2, 0.0, scan_n1 * 7.5)
        set_rot("Neck2",  2.0 * br - math.sin(ph - 1.4) * 1.4, 0.0, scan_n2 * 8.5)
        set_rot("Neck3",  2.2 * br - math.sin(ph - 2.0) * 1.2, scan_n2 * 2.5, scan_n3 * 7.0)
        set_rot("Head",  -1.6 * br + math.sin(ph - 2.2) * 1.0, scan_hd * 4.5, scan_hd * 9.5)
        # Jaw breathes open softly downward (-rx opens jaw!) on exhale
        exhale = max(0.0, math.sin((t - 0.45) * math.tau))
        set_rot("Jaw", -(3.5 + exhale * 6.0), 0.0, 0.0)

        # Whiskers trail symmetrically behind head turns
        w_lag = (scan_n2 - scan_hd) * 22.0 + math.sin(ph - 1.8) * 5.0
        w_bob = math.sin(ph - 1.2) * 4.5
        set_rot("WhiskerL",  w_bob, 0.0,  12.0 + w_lag)
        set_rot("WhiskerR", -w_bob, 0.0, -12.0 - w_lag)

        # Living tail S-wave traveling body -> tail (ph - lag)
        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            lag = 0.4 + idx * 0.68
            amp_z = (3.5, 5.0, 10.0, 14.0, 18.0, 22.0)[idx]
            amp_x = (1.0, 1.4, 3.0, 4.5, 6.0, 7.5)[idx]
            w_z = math.sin(ph - lag) + 0.22 * math.sin(ph * 2.0 - lag * 1.3)
            set_rot(bn, math.sin(ph - lag * 0.85) * amp_x, 0.0, w_z * amp_z)

        # Grounded paws stay planted while legs counter-flex with breathing
        pose_planted_leg("LegFL_Up", "LegFL_Lo", "PawFL", heave, -sway * 45.0, toe_out=-6.0)
        pose_planted_leg("LegFR_Up", "LegFR_Lo", "PawFR", heave, -sway * 45.0, toe_out=6.0)
        pose_planted_leg("LegBL_Up", "LegBL_Lo", "PawBL", heave * 0.5, -sway * 30.0, toe_out=-5.0)
        pose_planted_leg("LegBR_Up", "LegBR_Lo", "PawBR", heave * 0.5, -sway * 30.0, toe_out=5.0)

        breeze = math.sin(ph) * 4.5 + math.sin(ph * 2.0 + 0.8) * 2.5
        pose_shiro_archer(
            aim_up_deg=br * 2.5,
            draw_t=0.16 + 0.05 * br,
            sway_z=-scan * 3.0 - math.sin(ph) * 1.8,
            lean_x=-br * 1.5,
            cloak_lift=16.0 + breeze * 0.4,
            cloak_wave=breeze,
        )

    def anim_walk(t):
        ph = t * math.tau
        # True 4-beat predatory reptile prowl: FL=0.0, BR=0.25, FR=0.50, BL=0.75
        pose_walk_leg("LegFL_Up", "LegFL_Lo", "PawFL", t + 0.00, stride_deg=23.0, lift_deg=42.0)
        pose_walk_leg("LegBR_Up", "LegBR_Lo", "PawBR", t + 0.25, stride_deg=21.0, lift_deg=38.0)
        pose_walk_leg("LegFR_Up", "LegFR_Lo", "PawFR", t + 0.50, stride_deg=23.0, lift_deg=42.0)
        pose_walk_leg("LegBL_Up", "LegBL_Lo", "PawBL", t + 0.75, stride_deg=21.0, lift_deg=38.0)

        s, c = math.sin(ph), math.cos(ph)
        # Double-frequency vertical stride bob + measured lateral weight shift
        set_loc_w("DragonRoot", s * 0.045, 0.0, -0.02 + math.sin(ph * 2.0 + 0.4) * 0.028)
        set_rot("DragonRoot", -math.cos(ph * 2.0) * 1.8, s * 2.6, s * 5.0)
        set_rot("Chest", -3.0 - math.sin(ph * 2.0) * 1.8, -s * 2.0, math.sin(ph - 0.5) * 9.0)
        set_rot("Neck1",  2.0 - math.sin(ph * 2.0 - 0.4) * 2.0, 0.0, math.sin(ph - 1.0) * 8.5)
        set_rot("Neck2",  2.0 - math.sin(ph * 2.0 - 0.9) * 2.0, 0.0, math.sin(ph - 1.5) * 6.5)
        set_rot("Neck3",  1.5, 0.0, math.sin(ph - 2.0) * 4.5)
        # Predator head stabilization: counter-yaw keeps gaze locked forward!
        set_rot("Head",  -2.0 - math.sin(ph * 2.0 - 1.2) * 1.6, -s * 1.8, -math.sin(ph - 1.1) * 15.0)
        set_rot("Jaw",  -(6.0 + abs(s) * 4.0), 0.0, 0.0)

        w_lag = math.sin(ph - 1.8) * 10.0
        w_bob = math.sin(ph * 2.0) * 4.0
        set_rot("WhiskerL",  w_bob, 0.0,  16.0 + w_lag)
        set_rot("WhiskerR", -w_bob, 0.0, -16.0 - w_lag)

        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            lag = 0.4 + idx * 0.65
            amp_z = (8.0, 10.0, 14.0, 18.0, 22.0, 26.0)[idx]
            amp_x = (1.8, 2.2, 4.0, 5.5, 7.0, 8.5)[idx]
            set_rot(bn, math.sin(ph - lag) * amp_x, 0.0, math.sin(ph - lag) * amp_z)

        cloak_w = math.sin(ph * 2.0) * 5.0 + s * 4.5
        pose_shiro_archer(
            aim_up_deg=0.0,
            draw_t=0.22,
            sway_z=-s * 4.5,
            lean_x=3.5 + math.cos(ph * 2.0) * 1.5,
            cloak_lift=26.0,
            cloak_wave=cloak_w,
        )

    def anim_run(t):
        ph = t * math.tau
        # Bounding gallop: front pair staggered (0.0, 0.16), hind pair staggered (0.48, 0.64)
        pose_walk_leg("LegFL_Up", "LegFL_Lo", "PawFL", t + 0.00, stride_deg=35.0, lift_deg=56.0)
        pose_walk_leg("LegFR_Up", "LegFR_Lo", "PawFR", t + 0.16, stride_deg=35.0, lift_deg=56.0)
        pose_walk_leg("LegBL_Up", "LegBL_Lo", "PawBL", t + 0.48, stride_deg=33.0, lift_deg=52.0)
        pose_walk_leg("LegBR_Up", "LegBR_Lo", "PawBR", t + 0.64, stride_deg=33.0, lift_deg=52.0)

        s, c = math.sin(ph), math.cos(ph)
        # True spine flexion/extension bounding wave!
        set_loc_w("DragonRoot", s * 0.035, -c * 0.055, -0.04 + max(0.0, s) * 0.12)
        set_rot("DragonRoot", -4.5 + c * 6.0, s * 2.5, s * 4.5)
        set_rot("Chest",  -6.0 + math.sin(ph - 0.35) * 7.0, 0.0, math.sin(ph - 0.4) * 7.5)
        set_rot("Neck1",  -4.0 + math.sin(ph - 0.8) * 6.5, 0.0, math.sin(ph - 0.9) * 7.5)
        set_rot("Neck2",   4.0 + math.sin(ph - 1.3) * 5.5, 0.0, math.sin(ph - 1.4) * 6.0)
        set_rot("Neck3",   4.0 + math.sin(ph - 1.8) * 4.5, 0.0, math.sin(ph - 1.8) * 4.5)
        set_rot("Head",    2.0 - c * 4.0, 0.0, -math.sin(ph - 0.9) * 12.0)
        set_rot("Jaw",   -(14.0 + abs(s) * 8.0), 0.0, 0.0)

        w_bob = c * 5.0
        set_rot("WhiskerL",  w_bob, 0.0,  28.0 + s * 8.0)
        set_rot("WhiskerR", -w_bob, 0.0, -28.0 - s * 8.0)

        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            lag = 0.4 + idx * 0.60
            amp_z = (7.5, 9.5, 14.0, 18.0, 22.0, 26.0)[idx]
            amp_x = (4.5, 5.5, 7.0, 9.0, 11.0, 13.0)[idx]
            set_rot(bn, math.sin(ph - lag) * amp_x, 0.0, math.sin(ph - lag) * amp_z)

        pose_shiro_archer(
            aim_up_deg=-4.0,
            draw_t=0.30,
            sway_z=-s * 4.5,
            lean_x=11.0 - c * 3.0,
            cloak_lift=48.0,
            cloak_wave=math.sin(ph * 2.0) * 9.0,
        )

    def anim_fly(t):
        ph = t * math.tau
        # MAJESTIC STUDIO GHIBLI (HAKU) x SEKIRO DIVINE DRAGON CELESTIAL GLIDE!
        # 1. Rock-steady forward prow: zero jerky lateral wobble, graceful hover buoyancy
        set_loc_w("DragonRoot", 0.0, 0.0, 0.36 + math.sin(ph) * 0.07)
        set_rot("DragonRoot", -4.0 + math.sin(ph) * 2.2, math.sin(ph - 0.3) * 2.5, math.sin(ph) * 2.5)

        # 2. Counter-stabilized noble chest & S-curved neck keeping horned head locked on flight vector
        set_rot("Chest",  2.0 + math.sin(ph - 0.5) * 3.2, -math.sin(ph - 0.5) * 2.0, math.sin(ph - 0.5) * 4.5)
        set_rot("Neck1",  5.0 + math.sin(ph - 1.0) * 3.2, 0.0, math.sin(ph - 1.0) * 4.5)
        set_rot("Neck2", -5.0 + math.sin(ph - 1.5) * 2.8, 0.0, math.sin(ph - 1.5) * 3.5)
        set_rot("Neck3", -4.0 + math.sin(ph - 2.0) * 2.4, 0.0, -math.sin(ph - 1.2) * 3.0)
        set_rot("Head",   2.0 - math.sin(ph - 2.0) * 2.8, -math.sin(ph - 1.0) * 2.0, -math.sin(ph - 0.8) * 9.5)
        set_rot("Jaw",   -(6.5 + math.sin(ph) * 3.0), 0.0, 0.0)

        # 3. Symmetrical slipstream whiskers whipping back gracefully
        w_flutter = math.sin(ph * 2.0 - 0.6) * 7.0
        w_bob = math.sin(ph * 2.0) * 5.0
        set_rot("WhiskerL", -4.0 + w_bob, 0.0,  42.0 + w_flutter)
        set_rot("WhiskerR",  4.0 - w_bob, 0.0, -42.0 - w_flutter)

        # 4. True backward-traveling serpentine propulsion wave (ph - idx * 0.72)!
        # Lower tail baseline smoothly from upright rest curve so it streams behind like Haku
        tail_base_rx = (0.0, -3.0, -10.0, -16.0, -16.0, -10.0)
        amp_z_list = (7.0, 10.0, 14.0, 18.0, 22.0, 26.0)
        amp_x_list = (3.0, 4.0, 5.5, 7.0, 8.5, 10.0)
        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            lag = idx * 0.72
            set_rot(
                bn,
                tail_base_rx[idx] + math.sin(ph - lag + 0.5) * amp_x_list[idx],
                0.0,
                math.sin(ph - lag) * amp_z_list[idx],
            )

        # 5. ALL 4 LEGS SLEEKLY SWEPT BACKWARD ALONG FLANKS (zero downward dangling!)
        for s_side, b_up, b_lo, b_paw, ph_off in (
            (1.0, "LegFL_Up", "LegFL_Lo", "PawFL", 0.0),
            (-1.0, "LegFR_Up", "LegFR_Lo", "PawFR", 0.4),
        ):
            w = math.sin(ph - 0.5 + ph_off)
            set_rot(b_up,  66.0 + w * 3.5, 0.0, -s_side * 22.0)
            set_rot(b_lo,  58.0 + w * 2.5, 0.0,  0.0)
            set_rot(b_paw, 26.0 + w * 3.5, 0.0,  0.0)
        for s_side, b_up, b_lo, b_paw, ph_off in (
            (1.0, "LegBL_Up", "LegBL_Lo", "PawBL", 0.8),
            (-1.0, "LegBR_Up", "LegBR_Lo", "PawBR", 1.2),
        ):
            w = math.sin(ph - 1.1 + ph_off)
            set_rot(b_up,  68.0 + w * 3.5, 0.0, -s_side * 18.0)
            set_rot(b_lo,  48.0 + w * 2.5, 0.0,  0.0)
            set_rot(b_paw, 24.0 + w * 3.5, 0.0,  0.0)

        # 6. Heroic aerodynamic rider Shiro with billowing crimson cloak
        pose_shiro_archer(
            aim_up_deg=-5.0,
            draw_t=0.34,
            sway_z=-math.sin(ph) * 2.5,
            lean_x=12.0,
            cloak_lift=58.0,
            cloak_wave=math.sin(ph * 2.0) * 10.0,
        )

    def anim_attack_bite(t):
        # 3-Phase Attack: Coiled S-Neck Anticipation (+rx UP/BACK) -> Blinding Fang Lunge (-rx FORWARD/DOWN) -> Athletic Follow-Through
        if t < 0.34:
            k = ease_in_out_cubic(t / 0.34)
            coil_up, lunge_y, jaw_a, draw_t = 24.0 * k, 0.24 * k, -42.0 * k, k
            heave = 0.04 * k
        elif t < 0.54:
            k = ease_out_cubic((t - 0.34) / 0.20)
            coil_up, lunge_y = 24.0 - 62.0 * k, 0.24 - 0.64 * k
            jaw_a = -42.0 * (1.0 - clamp01(k * 1.45)) - 2.0
            draw_t = max(0.0, 1.0 - k * 3.2)
            heave = 0.04 - 0.08 * k
        else:
            k = smootherstep((t - 0.54) / 0.46)
            overshoot = math.sin(k * math.pi) * 7.0
            coil_up = -38.0 * (1.0 - k) + overshoot
            lunge_y = -0.40 * (1.0 - k)
            jaw_a = -2.0 - 2.0 * k
            draw_t = 0.16 * k
            heave = -0.04 * (1.0 - k)

        set_loc_w("DragonRoot", 0.0, lunge_y * 0.42, heave)
        set_rot("DragonRoot", coil_up * 0.14, 0.0, math.sin(t * math.tau) * 3.0)
        set_rot("Chest", coil_up * 0.36, 0.0, math.sin(t * math.tau) * 5.0)
        set_rot("Neck1", coil_up * 0.50, 0.0, math.sin(t * math.tau - 0.3) * 6.0)
        set_rot("Neck2", coil_up * 0.42, 0.0, -math.sin(t * math.tau - 0.6) * 5.0)
        set_rot("Neck3", coil_up * 0.32, 0.0, 0.0)
        set_rot("Head", -coil_up * 0.34, 0.0, 0.0)
        set_rot("Jaw", jaw_a, 0.0, 0.0)
        snap = clamp01(-lunge_y * 2.5)
        set_rot("WhiskerL", -6.0 * snap, 0.0,  22.0 * snap + 10.0)
        set_rot("WhiskerR",  6.0 * snap, 0.0, -22.0 * snap - 10.0)
        set_rot("BodyMid", -coil_up * 0.16, 0.0, math.sin(t * math.tau - 0.4) * 8.0)
        for idx, bn in enumerate(("Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            set_rot(bn, 0.0, 0.0, math.sin(t * math.tau - 0.7 - idx * 0.55) * (10.0 + idx * 4.0))
        pose_planted_leg("LegFL_Up", "LegFL_Lo", "PawFL", heave, 0.0, toe_out=-6.0)
        pose_planted_leg("LegFR_Up", "LegFR_Lo", "PawFR", heave, 0.0, toe_out=6.0)
        pose_planted_leg("LegBL_Up", "LegBL_Lo", "PawBL", heave * 0.5, 0.0, toe_out=-5.0)
        pose_planted_leg("LegBR_Up", "LegBR_Lo", "PawBR", heave * 0.5, 0.0, toe_out=5.0)
        pose_shiro_archer(aim_up_deg=0.0, draw_t=draw_t, sway_z=0.0, lean_x=coil_up * 0.14, cloak_lift=28.0 + 14.0 * snap, cloak_wave=math.sin(t * math.tau) * 10.0)

    def anim_attack_claw(t):
        # Majestic Rearing Forepaw Talon Rend (+rx rears DragonRoot/Chest UP!)
        if t < 0.28:
            k = ease_in_out_cubic(t / 0.28)
            rear = k
            slash = -k
        elif t < 0.62:
            k = ease_out_cubic((t - 0.28) / 0.34)
            rear = 1.0 - 0.20 * k
            slash = -1.0 + 2.2 * k
        else:
            k = smootherstep((t - 0.62) / 0.38)
            rear = 0.80 * (1.0 - k)
            slash = 1.2 * (1.0 - k)

        set_loc_w("DragonRoot", 0.0, -0.14 * rear, 0.24 * rear)
        set_rot("DragonRoot", 18.0 * rear, 0.0, slash * 7.0)
        set_rot("Chest",      16.0 * rear, 0.0, slash * 11.0)
        set_rot("Neck1",     -10.0 * rear, 0.0, -slash * 8.0)
        set_rot("Neck2",      -8.0 * rear, 0.0, 0.0)
        set_rot("Neck3",      -4.0 * rear, 0.0, 0.0)
        set_rot("Head",        4.0 * rear, 0.0, 0.0)
        set_rot("Jaw",       -38.0 * rear, 0.0, 0.0)
        set_rot("WhiskerL", -5.0 * rear, 0.0,  22.0 * rear + 10.0)
        set_rot("WhiskerR",  5.0 * rear, 0.0, -22.0 * rear - 10.0)

        # Forelegs rear high and slash viciously with golden talons
        set_rot("LegFL_Up", -54.0 * max(0.0, slash) - 24.0 * rear, 0.0, -20.0 * slash - 10.0 * rear)
        set_rot("LegFL_Lo", -24.0 * rear + 28.0 * max(0.0, slash), 0.0, 0.0)
        set_rot("PawFL",     26.0 * rear, 0.0, 0.0)
        set_rot("LegFR_Up", -54.0 * max(0.0, -slash) - 24.0 * rear, 0.0, -20.0 * slash + 10.0 * rear)
        set_rot("LegFR_Lo", -24.0 * rear + 28.0 * max(0.0, -slash), 0.0, 0.0)
        set_rot("PawFR",     26.0 * rear, 0.0, 0.0)

        # Hind legs coil & anchor solidly against the ground during rear
        set_rot("LegBL_Up", -18.0 * rear, 0.0, 0.0)
        set_rot("LegBL_Lo",  12.0 * rear, 0.0, 0.0)
        set_rot("PawBL",     10.0 * rear, 0.0, -6.0)
        set_rot("LegBR_Up", -18.0 * rear, 0.0, 0.0)
        set_rot("LegBR_Lo",  12.0 * rear, 0.0, 0.0)
        set_rot("PawBR",     10.0 * rear, 0.0,  6.0)

        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            rx_t = (10.0, 12.0, 12.0, 8.0, 4.0, 0.0)[idx] * rear
            set_rot(bn, rx_t, 0.0, math.sin(t * math.tau - idx * 0.55) * (8.0 + idx * 4.0))

        draw_t = max(0.0, math.sin(t * math.pi * 1.4)) if t < 0.55 else 0.0
        pose_shiro_archer(aim_up_deg=0.0, draw_t=draw_t, sway_z=-slash * 5.5, lean_x=8.0 * rear, cloak_lift=32.0, cloak_wave=slash * 10.0)

    def anim_cast_fireball(t):
        # Blazing Dragon Fireball: Deep Coiled Skyward Inhale (+rx) -> Explosive Whip Blast (-rx) -> Grounded Recovery
        if t < 0.38:
            k = ease_in_out_cubic(t / 0.38)
            coil = k
            heave = 0.14 * k
            set_loc_w("DragonRoot", 0.0, 0.24 * k, heave)
            set_rot("DragonRoot", 12.0 * k, 0.0, 0.0)
            set_rot("Chest",      16.0 * k, 0.0, 0.0)
            set_rot("Neck1",      20.0 * k, 0.0, 0.0)
            set_rot("Neck2",      14.0 * k, 0.0, 0.0)
            set_rot("Neck3",      10.0 * k, 0.0, 0.0)
            set_rot("Head",       12.0 * k, 0.0, 0.0)
            set_rot("Jaw",       -24.0 * k, 0.0, 0.0)
            blast = 0.0
        elif t < 0.64:
            k = ease_out_cubic((t - 0.38) / 0.26)
            coil = 1.0 - k
            heave = 0.14 * (1.0 - k) - 0.04 * math.sin(k * math.pi)
            set_loc_w("DragonRoot", 0.0, 0.24 - 0.58 * k, heave)
            set_rot("DragonRoot", 12.0 - 18.0 * k, 0.0, 0.0)
            set_rot("Chest",      16.0 - 32.0 * k, 0.0, 0.0)
            set_rot("Neck1",      20.0 - 46.0 * k, 0.0, 0.0)
            set_rot("Neck2",      14.0 - 26.0 * k, 0.0, 0.0)
            set_rot("Neck3",      10.0 - 18.0 * k, 0.0, 0.0)
            set_rot("Head",       12.0 - 18.0 * k, 0.0, 0.0)
            set_rot("Jaw",      -(24.0 + 30.0 * math.sin(k * math.pi)), 0.0, 0.0)
            blast = math.sin(k * math.pi)
        else:
            inv = 1.0 - smootherstep((t - 0.64) / 0.36)
            coil = 0.0
            heave = 0.0
            set_loc_w("DragonRoot", 0.0, -0.34 * inv, 0.0)
            set_rot("DragonRoot", -6.0 * inv, 0.0, 0.0)
            set_rot("Chest",     -16.0 * inv, 0.0, 0.0)
            set_rot("Neck1",     -26.0 * inv, 0.0, 0.0)
            set_rot("Neck2",     -12.0 * inv, 0.0, 0.0)
            set_rot("Neck3",      -8.0 * inv, 0.0, 0.0)
            set_rot("Head",       -6.0 * inv, 0.0, 0.0)
            set_rot("Jaw",       -12.0 * inv, 0.0, 0.0)
            blast = 0.0

        set_rot("WhiskerL", -6.0 * blast, 0.0,  26.0 * (coil + blast) + 12.0)
        set_rot("WhiskerR",  6.0 * blast, 0.0, -26.0 * (coil + blast) - 12.0)

        set_rot("LegFL_Up", -26.0 * coil + 12.0 * blast, 0.0, -10.0 * coil)
        set_rot("LegFL_Lo",  38.0 * coil, 0.0, 0.0)
        set_rot("PawFL",     20.0 * coil - 10.0 * blast, 0.0, 0.0)
        set_rot("LegFR_Up", -26.0 * coil + 12.0 * blast, 0.0,  10.0 * coil)
        set_rot("LegFR_Lo",  38.0 * coil, 0.0, 0.0)
        set_rot("PawFR",     20.0 * coil - 10.0 * blast, 0.0, 0.0)
        pose_planted_leg("LegBL_Up", "LegBL_Lo", "PawBL", max(0.0, heave), 0.0, toe_out=-5.0)
        pose_planted_leg("LegBR_Up", "LegBR_Lo", "PawBR", max(0.0, heave), 0.0, toe_out=5.0)

        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            set_rot(bn, 0.0, 0.0, math.sin(t * math.tau - idx * 0.6) * (8.0 + idx * 4.5))

        pose_shiro_archer(aim_up_deg=-6.0 * coil, draw_t=0.16, sway_z=0.0, lean_x=8.0 * blast, cloak_lift=32.0 + 18.0 * blast, cloak_wave=math.sin(t * math.tau) * 10.0)

    def anim_cast_arrows(t):
        # Skyward Arrow Hail Volley: Kansai anchors steadily while Shiro rises in stirrups aiming 48 deg skyward!
        s = smootherstep(math.sin(t * math.pi))
        if t < 0.50:
            draw_t = ease_out_cubic(t / 0.50)
        elif t < 0.64:
            draw_t = 1.0 - ease_out_cubic((t - 0.50) / 0.14)
        else:
            draw_t = 0.16 * smootherstep((t - 0.64) / 0.36)

        set_loc_w("DragonRoot", 0.0, 0.0, 0.05 * s)
        set_rot("Chest",  6.0 * s, 0.0, math.sin(t * math.tau) * 4.0)
        set_rot("Neck1", 10.0 * s, 0.0, math.sin(t * math.tau - 0.4) * 7.0)
        set_rot("Neck2", -6.0 * s, 0.0, -math.sin(t * math.tau - 0.8) * 6.0)
        set_rot("Neck3", -4.0 * s, 0.0, 0.0)
        set_rot("Head",   6.0 * s, 0.0, 0.0)
        set_rot("Jaw",  -24.0 * s, 0.0, 0.0)
        set_rot("WhiskerL", -4.0 * s, 0.0,  22.0 * s + 10.0)
        set_rot("WhiskerR",  4.0 * s, 0.0, -22.0 * s - 10.0)

        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            set_rot(bn, 0.0, 0.0, math.sin(t * math.tau - idx * 0.6) * (7.0 + idx * 4.0))

        pose_planted_leg("LegFL_Up", "LegFL_Lo", "PawFL", 0.05 * s, 0.0, toe_out=-6.0)
        pose_planted_leg("LegFR_Up", "LegFR_Lo", "PawFR", 0.05 * s, 0.0, toe_out=6.0)
        pose_planted_leg("LegBL_Up", "LegBL_Lo", "PawBL", 0.05 * s, 0.0, toe_out=-5.0)
        pose_planted_leg("LegBR_Up", "LegBR_Lo", "PawBR", 0.05 * s, 0.0, toe_out=5.0)
        set_loc_w("RiderMount", 0.0, 0.0, 0.14 * s)
        pose_shiro_archer(aim_up_deg=48.0 * s, draw_t=draw_t, sway_z=0.0, cloak_lift=28.0 + 12.0 * s, cloak_wave=s * 12.0, stirrup_stand=s)

    def anim_cast_roar(t):
        # Celestial Dragon Roar / Separation Surge — Epic Sekiro Divine Dragon Skyward Coil (+rx arches UPWARD!)
        s = smootherstep(math.sin(t * math.pi))
        ph = t * math.tau
        set_loc_w("DragonRoot", 0.0, 0.0, 0.56 * s)
        set_rot("DragonRoot", 18.0 * s, math.sin(ph) * 2.5 * s, math.sin(ph) * 4.0 * s)
        set_rot("Chest",      14.0 * s, 0.0, math.sin(ph - 0.4) * 5.5 * s)
        set_rot("Neck1",      14.0 * s, 0.0, -math.sin(ph - 0.8) * 5.0 * s)
        set_rot("Neck2",      10.0 * s, 0.0, 0.0)
        set_rot("Neck3",       8.0 * s, 0.0, 0.0)
        set_rot("Head",       10.0 * s, 0.0, 0.0)
        set_rot("Jaw",       -48.0 * s, 0.0, 0.0)

        set_rot("WhiskerL", -6.0 * s, 0.0,  34.0 * s + 10.0)
        set_rot("WhiskerR",  6.0 * s, 0.0, -34.0 * s - 10.0)

        # Forelegs clenched fiercely forward/up, hind legs swept gracefully back/down
        for s_side, b_up, b_lo, b_paw in ((1.0, "LegFL_Up", "LegFL_Lo", "PawFL"), (-1.0, "LegFR_Up", "LegFR_Lo", "PawFR")):
            set_rot(b_up, -26.0 * s, 0.0, -s_side * 18.0 * s)
            set_rot(b_lo,  46.0 * s, 0.0, 0.0)
            set_rot(b_paw, 26.0 * s, 0.0, 0.0)
        for s_side, b_up, b_lo, b_paw in ((1.0, "LegBL_Up", "LegBL_Lo", "PawBL"), (-1.0, "LegBR_Up", "LegBR_Lo", "PawBR")):
            set_rot(b_up,  36.0 * s, 0.0, -s_side * 14.0 * s)
            set_rot(b_lo,  42.0 * s, 0.0, 0.0)
            set_rot(b_paw, 26.0 * s, 0.0, 0.0)

        # Sweeping imperial tail arc compensating DragonRoot +18 deg pitch
        for idx, bn in enumerate(("BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4")):
            rx_t = (10.0, 12.0, 8.0, 4.0, 0.0, -4.0)[idx] * s
            set_rot(bn, rx_t, 0.0, math.sin(ph - idx * 0.65) * (7.0 + idx * 4.5))

        set_loc_w("RiderMount", 0.0, 0.0, 0.08 * s)
        pose_shiro_archer(aim_up_deg=22.0 * s, draw_t=0.52 * s, sway_z=0.0, lean_x=-10.0 * s, cloak_lift=52.0 * s + 16.0, cloak_wave=math.sin(ph) * 12.0, stirrup_stand=0.5 * s)

    def anim_death(t):
        # Multi-stage heavy collapse with shudder, side plummet (-rx collapses front DOWN), and grounded settle
        if t < 0.16:
            k = ease_out_cubic(t / 0.16)
            drop = 0.0
            shudder = math.sin(k * math.pi * 2.0) * 6.0
            bounce = 0.0
        elif t < 0.60:
            k = ease_in_cubic((t - 0.16) / 0.44)
            drop = k * 0.88
            shudder = 0.0
            bounce = 0.0
        elif t < 0.84:
            u = (t - 0.60) / 0.24
            drop = 0.88 + 0.12 * ease_out_cubic(u)
            shudder = 0.0
            bounce = math.sin(u * math.pi) * 0.16
        else:
            drop = 1.0
            shudder = 0.0
            bounce = 0.0

        set_loc_w("DragonRoot", 0.0, 0.0, -0.62 * drop)
        set_rot("DragonRoot", -10.0 * drop + shudder * 0.4, 22.0 * drop, shudder)
        set_rot("Chest",      -18.0 * drop, 0.0, 14.0 * drop)
        set_rot("Neck1",      -22.0 * drop + 6.0 * bounce, 0.0, 16.0 * drop)
        set_rot("Neck2",      -20.0 * drop + 6.0 * bounce, 0.0, 14.0 * drop)
        set_rot("Neck3",      -14.0 * drop, 0.0, 10.0 * drop)
        set_rot("Head",       -14.0 * drop + 10.0 * bounce, 0.0, 0.0)
        set_rot("Jaw",        -16.0 * drop - 8.0 * bounce, 0.0, 0.0)
        set_rot("WhiskerL",  8.0 * drop, 0.0,  22.0 * drop)
        set_rot("WhiskerR", -8.0 * drop, 0.0, -22.0 * drop)

        set_rot("BodyMid", -6.0 * drop, 0.0, -10.0 * drop)
        set_rot("Pelvis",  -8.0 * drop, 0.0, -14.0 * drop)
        set_rot("Tail1",  -12.0 * drop, 0.0, -20.0 * drop)
        set_rot("Tail2",  -14.0 * drop, 0.0, -24.0 * drop)
        set_rot("Tail3",  -10.0 * drop, 0.0, -20.0 * drop)
        set_rot("Tail4",   -6.0 * drop, 0.0, -16.0 * drop)

        set_rot("LegFL_Up", 46.0 * drop, 0.0, -34.0 * drop)
        set_rot("LegFL_Lo", 44.0 * drop, 0.0, 0.0)
        set_rot("LegFR_Up", 46.0 * drop, 0.0,  34.0 * drop)
        set_rot("LegFR_Lo", 44.0 * drop, 0.0, 0.0)
        set_rot("LegBL_Up", 44.0 * drop, 0.0, -28.0 * drop)
        set_rot("LegBL_Lo", 38.0 * drop, 0.0, 0.0)
        set_rot("LegBR_Up", 44.0 * drop, 0.0,  28.0 * drop)
        set_rot("LegBR_Lo", 38.0 * drop, 0.0, 0.0)

        pose_shiro_archer(aim_up_deg=-26.0 * drop, draw_t=0.0, sway_z=0.0, lean_x=22.0 * drop, cloak_lift=6.0, cloak_wave=0.0)

    def make_clip(name, n_frames, pose_fn):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        for f in range(n_frames + 1):
            t = f / float(n_frames)
            reset_pose()
            pose_fn(t)
            for pb in arm_obj.pose.bones:
                pb.keyframe_insert(data_path="rotation_euler", frame=f + 1)
                if pb.name in ("DragonRoot", "RiderMount"):
                    pb.keyframe_insert(data_path="location", frame=f + 1)
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, act)
        strip.action_frame_start = 1
        strip.action_frame_end = n_frames + 1
        return act

    make_clip("Idle",       72, anim_idle)
    make_clip("Walk",       36, anim_walk)
    make_clip("Run",        24, anim_run)
    make_clip("Fly",        48, anim_fly)
    make_clip("Attack",     28, anim_attack_bite)
    make_clip("Attack2",    28, anim_attack_claw)
    make_clip("CastSlam",   32, anim_cast_fireball)
    make_clip("CastDevour", 32, anim_cast_arrows)
    make_clip("CastSummon", 34, anim_cast_roar)
    make_clip("Death",      34, anim_death)

    # 7. EXPORT GLB (WEBP 88% + NLA + Y-UP)
    arm_obj.animation_data.action = bpy.data.actions["Idle"]
    bpy.context.scene.frame_set(15)
    bpy.ops.object.mode_set(mode='OBJECT')

    bpy.ops.object.select_all(action='DESELECT')
    for obj in (arm_obj, kansai_obj, shiro_body_obj, shiro_regalia_obj):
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
    print(f"EXPORTED v7 {OUT_GLB} ({os.path.getsize(OUT_GLB) / 1024:.1f} KB)")

    # 8. RENDER 4 STUDIO EEVEE PREVIEWS (FLY SIDE, FLY 3/4 OPPOSITE PHASE, IDLE, CAST SUMMON)
    os.makedirs(SCRATCH_DIR, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 900

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.12, 0.15, 0.22, 1.0)
        bg.inputs[1].default_value = 1.10

    key_d = bpy.data.lights.new("KeySun", type='SUN')
    key_d.energy = 4.2
    key_d.color = (1.0, 0.94, 0.86)
    key_o = bpy.data.objects.new("KeySun", key_d)
    bpy.context.collection.objects.link(key_o)
    key_o.rotation_euler = (math.radians(46), math.radians(15), math.radians(-38))

    fill_d = bpy.data.lights.new("FillLight", type='AREA')
    fill_d.energy = 260.0
    fill_d.color = (0.76, 0.88, 1.0)
    fill_d.size = 5.0
    fill_o = bpy.data.objects.new("FillLight", fill_d)
    bpy.context.collection.objects.link(fill_o)
    fill_o.location = (4.5, -4.5, 2.6)
    fill_o.rotation_euler = (Vector((0.0, 0.0, 1.5)) - fill_o.location).to_track_quat('-Z', 'Y').to_euler()

    rim_d = bpy.data.lights.new("RimLight", type='AREA')
    rim_d.energy = 380.0
    rim_d.color = (0.35, 0.88, 0.96)
    rim_d.size = 4.0
    rim_o = bpy.data.objects.new("RimLight", rim_d)
    bpy.context.collection.objects.link(rim_o)
    rim_o.location = (-3.6, 4.2, 3.8)
    rim_o.rotation_euler = (Vector((0.0, 0.0, 1.5)) - rim_o.location).to_track_quat('-Z', 'Y').to_euler()

    cam_d = bpy.data.cameras.new("PreviewCam")
    cam_d.lens = 35.0
    cam_o = bpy.data.objects.new("PreviewCam", cam_d)
    bpy.context.collection.objects.link(cam_o)
    scene.camera = cam_o

    # Render 4 verification frames using Blender 5.3 action_slot so each clip evaluates cleanly!
    for tr in arm_obj.animation_data.nla_tracks:
        tr.mute = True
    for clip_name, frame_idx, cam_loc, cam_tgt, out_png in (
        ("Fly",        12, (7.4,  0.40, 1.75), (0.0, 0.40, 1.60), "shiro_v7_fly_side.png"),
        ("Fly",        24, (5.4, -4.60, 2.75), (0.0, 0.30, 1.65), "shiro_v7_fly_3q.png"),
        ("Idle",       22, (5.6, -3.80, 2.55), (0.0, 0.25, 1.50), "shiro_v7_idle.png"),
        ("CastSummon", 18, (6.0, -4.20, 2.85), (0.0, 0.25, 1.75), "shiro_v7_cast.png"),
    ):
        act = bpy.data.actions[clip_name]
        arm_obj.animation_data.action = act
        if hasattr(arm_obj.animation_data, "action_slot") and act.slots:
            arm_obj.animation_data.action_slot = act.slots[0]
        cam_o.location = cam_loc
        cam_o.rotation_euler = (Vector(cam_tgt) - cam_o.location).to_track_quat('-Z', 'Y').to_euler()
        scene.frame_set(frame_idx)
        bpy.context.view_layer.update()
        out_path = os.path.join(SCRATCH_DIR, out_png)
        scene.render.filepath = out_path
        bpy.ops.render.render(write_still=True)
        print(f"RENDERED {out_path}")


if __name__ == "__main__":
    build_shiro_and_kansai()
