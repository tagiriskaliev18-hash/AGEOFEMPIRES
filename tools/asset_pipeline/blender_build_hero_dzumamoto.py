"""
Builds Dzumamoto — Messenger of the Sun (unit_hero_dzumamoto.glb)
on top of the REAL anatomical Japanese Monk mesh (unit_sohei.glb)!

Features:
- Real articulated Sohei Japanese Monk body, layered kimono robes, draped monk cowl,
  celestial Tengan gold crown, and serene Kagura face mask (zero primitive-box look!)
- Removes melee Gohei wand so hands are free for Zen solar palm strikes & Sun summoning
- Re-palettes the monk's real hand-painted robes to radiant ivory-white, imperial gold
  and royal twilight-indigo celestial Sun Messenger vestments
- Adds sleek ornate golden Amaterasu Solar Halo (SolarHalo bone) + 9 orbiting glowing
  mini-sun spheres (OrbRing bone) + 9 golden forehead sun-dots & glowing amber eyes
- Bakes ALL 9 smooth native XYZ skeletal animations (levitating lotus monk Idle,
  gliding Walk/Run, Zen palm-thrust Attack/Attack2, Orb Benediction CastSlam,
  Transcendence Ascent CastSummon, Skyward Summon-the-Sun CastDevour, Death)
"""
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix

MODELS_DIR = r"C:\Users\user\Desktop\ageofempires\AGEOFEMPIRES\game\public\assets\models"
SOHEI_GLB = os.path.join(MODELS_DIR, "unit_sohei.glb")
OUT_GLB = os.path.join(MODELS_DIR, "unit_hero_dzumamoto.glb")
PREVIEW_PNG = r"C:\Users\user\.gemini\antigravity\brain\cfd49e54-c8d1-47f6-9701-9a5e715ff77e\scratch\hero_dzumamoto_preview.png"


def make_image(name, rgba, is_non_color=False):
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=True)
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    if is_non_color:
        img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img


def make_pbr_mat(name, base_rgba, rough_val=0.35, metal_val=0.0, emissive_rgb=(0.0, 0.0, 0.0), emissive_str=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = base_rgba
    bsdf.inputs["Roughness"].default_value = rough_val
    bsdf.inputs["Metallic"].default_value = metal_val
    if emissive_str > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emissive_rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive_str
    return mat


def restyle_sohei_body_material(mat):
    """Preserves the real hand-painted monk robe folds & shading from unit_sohei.glb,
    transforming the palette into radiant Celestial Sun Monk ivory-white, royal indigo, and imperial gold."""
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf:
        return

    # Repaint embedded base color texture cleanly preserving real cloth fold luminance!
    tex_node = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image is not None), None)
    if tex_node and tex_node.image:
        img = tex_node.image
        w, h = img.size[0], img.size[1]
        if w > 0 and h > 0:
            px = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
            r, g, b, a = px[:, :, 0], px[:, :, 1], px[:, :, 2], px[:, :, 3]
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

            # Classify original monk regions cleanly:
            # Dark areas (sashes/boots/undershirt) -> Rich celestial twilight-indigo with gold highlights
            # Saturated crimson/colored trim -> Imperial gleaming gold trim
            # Light cloth robes -> Warm sacred ivory-white silk preserving ALL fold shadows!
            is_trim = (sat > 0.22) & (r > b + 0.08)
            is_dark = (lum < 0.28) & (~is_trim)

            fold = np.clip(0.55 + lum * 0.62, 0.35, 1.0)
            out_r = np.clip(0.97 * fold, 0, 1)
            out_g = np.clip(0.93 * fold, 0, 1)
            out_b = np.clip(0.83 * fold, 0, 1)

            # Deep royal indigo monastic sash & hakama accents
            dark_f = np.clip(0.55 + lum * 1.6, 0.35, 1.0)
            out_r = np.where(is_dark, 0.14 * dark_f, out_r)
            out_g = np.where(is_dark, 0.18 * dark_f, out_g)
            out_b = np.where(is_dark, 0.42 * dark_f, out_b)

            # Imperial celestial gold embroidery trim
            trim_f = np.clip(0.75 + lum * 0.5, 0.5, 1.0)
            out_r = np.where(is_trim, 0.96 * trim_f, out_r)
            out_g = np.where(is_trim, 0.76 * trim_f, out_g)
            out_b = np.where(is_trim, 0.22 * trim_f, out_b)

            new_px = np.stack([out_r, out_g, out_b, a], axis=-1)
            new_img = make_image(img.name + "_SunMonk", new_px, is_non_color=False)
            tex_node.image = new_img

    bsdf.inputs["Roughness"].default_value = 0.55
    bsdf.inputs["Metallic"].default_value = 0.12
    bsdf.inputs["Emission Color"].default_value = (1.0, 0.90, 0.62, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 0.14


class RegaliaSculptor:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.dl = self.bm.verts.layers.deform.new()
        self.vg_names = []
        self.vg_map = {}
        self.mats = []

    def _mat_idx(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def _vg_idx(self, name):
        if name not in self.vg_map:
            self.vg_map[name] = len(self.vg_names)
            self.vg_names.append(name)
        return self.vg_map[name]

    def _bind(self, v, wdict):
        if wdict:
            tot = sum(wdict.values())
            for bn, w in wdict.items():
                v[self.dl][self._vg_idx(bn)] = w / max(1e-6, tot)

    def add_ellipsoid(self, center, rx, ry, rz, wdict, mat, n_seg=14, n_rings=10):
        m_idx = self._mat_idx(mat)
        cx, cy, cz = center
        ring_verts = []
        for ri in range(1, n_rings):
            phi = (ri / n_rings) * math.pi
            sp, cp = math.sin(phi), math.cos(phi)
            rv = []
            for si in range(n_seg):
                th = (si / n_seg) * math.pi * 2.0
                v = self.bm.verts.new(Vector((cx + math.cos(th) * sp * rx, cy + math.sin(th) * sp * ry, cz + cp * rz)))
                self._bind(v, wdict)
                rv.append(v)
            ring_verts.append(rv)
        top_v = self.bm.verts.new(Vector((cx, cy, cz + rz)))
        bot_v = self.bm.verts.new(Vector((cx, cy, cz - rz)))
        self._bind(top_v, wdict)
        self._bind(bot_v, wdict)
        for si in range(n_seg):
            sn = (si + 1) % n_seg
            try:
                f = self.bm.faces.new((top_v, ring_verts[0][sn], ring_verts[0][si]))
                f.material_index = m_idx
                f.smooth = True
            except ValueError:
                pass
            try:
                f = self.bm.faces.new((bot_v, ring_verts[-1][si], ring_verts[-1][sn]))
                f.material_index = m_idx
                f.smooth = True
            except ValueError:
                pass
        for ri in range(len(ring_verts) - 1):
            r0, r1 = ring_verts[ri], ring_verts[ri + 1]
            for si in range(n_seg):
                sn = (si + 1) % n_seg
                try:
                    f = self.bm.faces.new((r0[si], r0[sn], r1[sn], r1[si]))
                    f.material_index = m_idx
                    f.smooth = True
                except ValueError:
                    pass

    def add_torus(self, center, major_r, minor_r, rot_euler, wdict, mat, n_maj=28, n_min=8):
        m_idx = self._mat_idx(mat)
        R = Euler(rot_euler, 'XYZ').to_matrix()
        c = Vector(center)
        rings = []
        for i in range(n_maj):
            a = (i / n_maj) * math.pi * 2.0
            ca, sa = math.cos(a), math.sin(a)
            rv = []
            for j in range(n_min):
                b = (j / n_min) * math.pi * 2.0
                cb, sb = math.cos(b), math.sin(b)
                rr = major_r + cb * minor_r
                lp = Vector((rr * ca, rr * sa, sb * minor_r))
                v = self.bm.verts.new(c + R @ lp)
                self._bind(v, wdict)
                rv.append(v)
            rings.append(rv)
        for i in range(n_maj):
            inext = (i + 1) % n_maj
            for j in range(n_min):
                jnext = (j + 1) % n_min
                try:
                    f = self.bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
                    f.material_index = m_idx
                    f.smooth = True
                except ValueError:
                    pass

    def add_ray(self, p0, p1, r0, r1, wdict, mat, n_seg=6):
        m_idx = self._mat_idx(mat)
        v0 = Vector(p0)
        v1 = Vector(p1)
        t = (v1 - v0).normalized()
        alt = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
        u = (alt - t * alt.dot(t)).normalized()
        w = t.cross(u).normalized()
        ring0, ring1 = [], []
        for k in range(n_seg):
            a = (k / n_seg) * math.pi * 2.0
            ca, sa = math.cos(a), math.sin(a)
            vb0 = self.bm.verts.new(v0 + u * (ca * r0) + w * (sa * r0 * 0.45))
            vb1 = self.bm.verts.new(v1 + u * (ca * r1) + w * (sa * r1 * 0.45))
            self._bind(vb0, wdict)
            self._bind(vb1, wdict)
            ring0.append(vb0)
            ring1.append(vb1)
        for k in range(n_seg):
            kn = (k + 1) % n_seg
            try:
                f = self.bm.faces.new((ring0[k], ring0[kn], ring1[kn], ring1[k]))
                f.material_index = m_idx
                f.smooth = True
            except ValueError:
                pass
        try:
            f = self.bm.faces.new(ring1)
            f.material_index = m_idx
        except ValueError:
            pass

    def build_obj(self, arm_obj):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(self.name + "_Mesh")
        self.bm.to_mesh(mesh)
        self.bm.free()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        for mat in self.mats:
            obj.data.materials.append(mat)
        for vg in self.vg_names:
            obj.vertex_groups.new(name=vg)
        obj.parent = arm_obj
        mod = obj.modifiers.new("Armature", 'ARMATURE')
        mod.object = arm_obj
        return obj


def set_world_rot(pb, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    R = pb.bone.matrix_local.to_3x3()
    Mx = Matrix.Rotation(math.radians(rx_deg), 3, 'X')
    My = Matrix.Rotation(math.radians(ry_deg), 3, 'Y')
    Mz = Matrix.Rotation(math.radians(rz_deg), 3, 'Z')
    M_w = Mz @ Mx @ My
    M_l = R.inverted() @ M_w @ R
    pb.rotation_mode = 'XYZ'
    pb.rotation_euler = M_l.to_euler('XYZ')


def set_world_loc(pb, wx=0.0, wy=0.0, wz=0.0):
    R = pb.bone.matrix_local.to_3x3()
    pb.location = R.inverted() @ Vector((wx, wy, wz))


def build_dzumamoto_real_monk():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=SOHEI_GLB)

    arm = next((o for o in bpy.data.objects if o.type == 'ARMATURE'), None)
    assert arm is not None, "Could not find Sohei armature!"

    # 1. Remove weapon wand & stray props so Dzumamoto is an unarmed levitating Celestial Sun Monk!
    remove_names = {"Sohei_GoheiWand", "Mesh-mesh", "Icosphere", "Cube.006"}
    for obj in list(bpy.data.objects):
        if obj.name in remove_names or "Gohei" in obj.name:
            bpy.data.objects.remove(obj, do_unlink=True)

    # 2. Restyle the REAL Japanese Monk materials to radiant Sun Messenger ivory, royal indigo & imperial gold!
    for mat in bpy.data.materials:
        mname = mat.name
        if "Body" in mname:
            restyle_sohei_body_material(mat)
        elif "WashiWhite" in mname:
            # Radiant sacred white-cream monk cowl with delicate warm sunlight glow
            bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if mat.use_nodes else None
            if bsdf:
                bsdf.inputs["Base Color"].default_value = (0.98, 0.95, 0.87, 1.0)
                bsdf.inputs["Roughness"].default_value = 0.52
                bsdf.inputs["Emission Color"].default_value = (1.0, 0.92, 0.72, 1.0)
                bsdf.inputs["Emission Strength"].default_value = 0.18
        elif "BurnishedGold" in mname:
            bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if mat.use_nodes else None
            if bsdf:
                bsdf.inputs["Base Color"].default_value = (0.98, 0.79, 0.24, 1.0)
                bsdf.inputs["Metallic"].default_value = 0.90
                bsdf.inputs["Roughness"].default_value = 0.20
                bsdf.inputs["Emission Color"].default_value = (1.0, 0.76, 0.18, 1.0)
                bsdf.inputs["Emission Strength"].default_value = 0.45
        elif "VermilionLacquer" in mname:
            # Turn crown gem into blazing molten solar amber!
            bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if mat.use_nodes else None
            if bsdf:
                bsdf.inputs["Base Color"].default_value = (1.0, 0.84, 0.28, 1.0)
                bsdf.inputs["Emission Color"].default_value = (1.0, 0.72, 0.12, 1.0)
                bsdf.inputs["Emission Strength"].default_value = 2.6
        elif "KaguraMask" in mname:
            bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if mat.use_nodes else None
            if bsdf:
                bsdf.inputs["Base Color"].default_value = (0.99, 0.94, 0.82, 1.0)
                bsdf.inputs["Roughness"].default_value = 0.24
                bsdf.inputs["Emission Color"].default_value = (1.0, 0.90, 0.65, 1.0)
                bsdf.inputs["Emission Strength"].default_value = 0.22
        elif "DarkInkRecess" in mname:
            # Make the serene mask eyes glow warm radiant golden-white!
            bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if mat.use_nodes else None
            if bsdf:
                bsdf.inputs["Base Color"].default_value = (1.0, 0.92, 0.56, 1.0)
                bsdf.inputs["Emission Color"].default_value = (1.0, 0.80, 0.22, 1.0)
                bsdf.inputs["Emission Strength"].default_value = 4.2

    # 3. Add two celestial ornament bones (`SolarHalo`, `OrbRing`) parented to `chest` in Sohei bone-space (scale=0.45)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb_chest = arm.data.edit_bones.get("chest")
    eb_halo = arm.data.edit_bones.new("SolarHalo")
    eb_halo.head = Vector((0.0, 0.36, 3.84))
    eb_halo.tail = Vector((0.0, 0.36, 4.30))
    eb_halo.parent = eb_chest

    eb_orbs = arm.data.edit_bones.new("OrbRing")
    eb_orbs.head = Vector((0.0, -0.04, 3.16))
    eb_orbs.tail = Vector((0.0, -0.04, 3.60))
    eb_orbs.parent = eb_chest
    bpy.ops.object.mode_set(mode='OBJECT')

    # 4. Sculpt delicate celestial Solar Halo + 9 Mini-Sun Orbs + 9 Forehead Sun-Dots in Sohei armature space!
    m_gold = make_pbr_mat("Mat_SunMonk_Gold", (0.98, 0.78, 0.22, 1.0), rough_val=0.18, metal_val=0.92,
                          emissive_rgb=(1.0, 0.72, 0.16), emissive_str=0.55)
    m_minisun_core = make_pbr_mat("Mat_SunMonk_MiniSun", (1.0, 0.94, 0.62, 1.0), rough_val=0.10, metal_val=0.0,
                                  emissive_rgb=(1.0, 0.70, 0.10), emissive_str=5.2)
    m_minisun_flare = make_pbr_mat("Mat_SunMonk_Flare", (1.0, 0.64, 0.08, 1.0), rough_val=0.22, metal_val=0.3,
                                   emissive_rgb=(1.0, 0.56, 0.06), emissive_str=2.8)

    rs = RegaliaSculptor("Dzumamoto_CelestialRegalia")

    # 4a. Slender Jewel-like Golden Solar Crown Halo behind the real monk's hooded head
    hy, hz = 0.36, 3.86
    rs.add_torus((0.0, hy, hz), 0.66, 0.036, (math.pi * 0.5, 0, 0), {"SolarHalo": 1.0}, m_gold, n_maj=32, n_min=8)
    rs.add_torus((0.0, hy, hz), 0.52, 0.020, (math.pi * 0.5, 0, 0), {"SolarHalo": 1.0}, m_minisun_core, n_maj=28, n_min=6)
    for ri in range(16):
        ang = (ri / 16.0) * math.pi * 2.0
        r_len = 0.46 if ri % 2 == 0 else 0.26
        r_in = 0.66
        r_out = r_in + r_len
        p0 = (math.cos(ang) * r_in, hy, hz + math.sin(ang) * r_in)
        p1 = (math.cos(ang) * r_out, hy, hz + math.sin(ang) * r_out)
        rs.add_ray(p0, p1, 0.044 if ri % 2 == 0 else 0.028, 0.006, {"SolarHalo": 1.0},
                   m_gold if ri % 2 == 0 else m_minisun_flare)

    # 4b. 9 Elegant Orbiting MINI-SUNS (necklace around monk's shoulders, Zenyatta tribute!)
    for oi in range(9):
        ang = (oi / 9.0) * math.pi * 2.0 - math.pi * 0.5
        ox = math.cos(ang) * 1.08
        oy = math.sin(ang) * 0.88 - 0.12
        oz = 3.16 - math.cos(ang + math.pi * 0.5) * 0.24
        # Blazing mini-sun sphere
        rs.add_ellipsoid((ox, oy, oz), 0.115, 0.115, 0.115, {"OrbRing": 1.0}, m_minisun_core, n_seg=12, n_rings=8)
        # Solar prominence flare ring around each mini-sun
        rs.add_torus((ox, oy, oz), 0.145, 0.015, (0.55, ang, 0.35), {"OrbRing": 1.0}, m_minisun_flare, n_maj=16, n_min=5)
        # 4 delicate solar corona spikes on each mini-sun
        for sp in range(4):
            sa = ang + sp * (math.pi * 0.5)
            dx, dz = math.cos(sa), math.sin(sa)
            rs.add_ray((ox + dx * 0.11, oy, oz + dz * 0.11),
                       (ox + dx * 0.19, oy, oz + dz * 0.19),
                       0.024, 0.004, {"OrbRing": 1.0}, m_gold, n_seg=5)

    # 4c. 9 Glowing Golden Sun-Dots on forehead of the real monk's serene Kagura mask!
    for row in (-1, 0, 1):
        for col in (-1, 0, 1):
            dx = col * 0.042
            dz = row * 0.038
            rs.add_ellipsoid((dx, -0.275 + abs(dx) * 0.18, 3.92 + dz), 0.013, 0.012, 0.013,
                             {"head": 1.0}, m_minisun_core, n_seg=6, n_rings=4)

    # 4d. Draped Royal-Indigo & Imperial-Gold Buddhist Monastic Kesa Stole + Waist Obi Sash on the real monk's robes!
    m_indigo = make_pbr_mat("Mat_SunMonk_Indigo", (0.11, 0.14, 0.36, 1.0), rough_val=0.58, metal_val=0.14,
                            emissive_rgb=(0.12, 0.16, 0.42), emissive_str=0.10)
    # Waist Obi sash belt cleanly hugging the monk's narrow waist (Z = 2.46) with gold buckle medallion
    rs.add_torus((0.0, -0.02, 2.46), 0.30, 0.048, (0.0, 0.0, 0.0), {"spine": 0.6, "spine1": 0.4}, m_indigo, n_maj=24, n_min=8)
    rs.add_torus((0.0, -0.02, 2.51), 0.305, 0.014, (0.0, 0.0, 0.0), {"spine": 0.6, "spine1": 0.4}, m_gold, n_maj=24, n_min=6)
    rs.add_torus((0.0, -0.02, 2.41), 0.305, 0.014, (0.0, 0.0, 0.0), {"spine": 0.6, "spine1": 0.4}, m_gold, n_maj=24, n_min=6)
    rs.add_ellipsoid((0.0, -0.33, 2.46), 0.082, 0.040, 0.082, {"spine": 0.6, "spine1": 0.4}, m_gold, n_seg=12, n_rings=8)
    # Golden ceremonial meditation prayer beads (Juzu) draped gracefully around neck/chest
    for bi in range(14):
        ba = -0.35 + (bi / 13.0) * (math.pi + 0.7)
        bx = math.cos(ba) * 0.28
        by = -0.22 - math.sin(ba) * 0.14
        bz = 3.44 - math.sin(ba) * 0.36
        rs.add_ellipsoid((bx, by, bz), 0.032, 0.032, 0.032, {"chest": 1.0}, m_gold if bi % 2 == 0 else m_minisun_flare, n_seg=8, n_rings=6)

    regalia_obj = rs.build_obj(arm)

    # 5. CLEAR ALL IMPORTED QUATERNION NLA TRACKS & BAKE 9 NATIVE XYZ ANIMATIONS ON THE REAL MONK!
    if arm.animation_data:
        for tr in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(tr)
        arm.animation_data.action = None

    for pb in arm.pose.bones:
        pb.rotation_mode = 'XYZ'

    def bake_clip(name, total_frames, pose_fn, fps=24):
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode='POSE')
        act = bpy.data.actions.new(name=name)
        arm.animation_data_create()
        arm.animation_data.action = act
        bpy.context.scene.render.fps = fps
        for f in range(1, total_frames + 1):
            t = (f - 1) / max(1, total_frames - 1)
            for pb in arm.pose.bones:
                pb.rotation_mode = 'XYZ'
                pb.location = (0, 0, 0)
                pb.rotation_euler = (0, 0, 0)
                pb.scale = (1, 1, 1)
            pose_fn(arm.pose.bones, t)
            for pb in arm.pose.bones:
                if pb.name in (
                    "hip", "spine", "spine1", "chest", "neck", "head",
                    "cape1", "cape2", "cape3", "SolarHalo", "OrbRing",
                    "shoulder_L", "arm_L", "forearm_L", "hand_L",
                    "shoulder_R", "arm_R", "forearm_R", "hand_R",
                    "thigh_L", "leg_L", "foot_L", "thigh_R", "leg_R", "foot_R",
                ):
                    pb.keyframe_insert(data_path="rotation_euler", frame=f)
                    if pb.name in ("hip", "OrbRing"):
                        pb.keyframe_insert(data_path="location", frame=f)
                        pb.keyframe_insert(data_path="scale", frame=f)
        track = arm.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, act)
        strip.action_frame_start = 1
        strip.action_frame_end = total_frames
        arm.animation_data.action = None
        bpy.ops.object.mode_set(mode='OBJECT')

    # Helper: serene levitating Japanese Sun Monk pose (gracefully hovering with robes flowing naturally — ZERO skirt stretching!)
    def apply_lotus_legs(pb, z_lift=0.68, forward_lean=0.0):
        set_world_loc(pb["hip"], 0.0, 0.0, z_lift)
        set_world_rot(pb["hip"], forward_lean, 0.0, 0.0)
        # Graceful hovering Bodhisattva levitation: slight serene knee bend, left knee softly higher than right!
        set_world_rot(pb["thigh_L"], -16, -4, 4)
        set_world_rot(pb["leg_L"],    26,  0, 0)
        set_world_rot(pb["foot_L"],   22,  0, 0)
        set_world_rot(pb["thigh_R"],  -8,  4, -4)
        set_world_rot(pb["leg_R"],    18,  0, 0)
        set_world_rot(pb["foot_R"],   24,  0, 0)

    # 1. Idle — serene levitating monk with gentle Gassho prayer hands & orbiting mini-suns
    def pose_idle(pb, t):
        w = t * math.pi * 2.0
        bob = math.sin(w) * 0.14
        apply_lotus_legs(pb, 0.64 + bob, math.sin(w) * 2.0)
        set_world_rot(pb["spine"], 2 + math.sin(w) * 2, 0, 0)
        set_world_rot(pb["chest"], 2, 0, 0)
        set_world_rot(pb["head"], -4 + math.sin(w - 0.5) * 3, 0, math.sin(w) * 4)
        set_world_rot(pb["SolarHalo"], 0, t * 90.0, 0)
        set_world_rot(pb["OrbRing"], 0, 0, t * 360.0)
        # Natural meditative monk arms folded gently near solar plexus (Gassho prayer posture!)
        set_world_rot(pb["arm_L"], -32, -16, -24)
        set_world_rot(pb["forearm_L"], -48, 22, -32)
        set_world_rot(pb["arm_R"], -32, 16, 24)
        set_world_rot(pb["forearm_R"], -48, -22, 32)
        set_world_rot(pb["cape1"], 10 + math.sin(w) * 6, 0, 0)
        set_world_rot(pb["cape2"], 12 + math.cos(w) * 8, 0, 0)

    # 2. Walk — majestic gliding meditation forward
    def pose_walk(pb, t):
        w = t * math.pi * 2.0
        apply_lotus_legs(pb, 0.90 + math.sin(w) * 0.14, 12.0 + math.sin(w) * 2.5)
        set_world_rot(pb["spine"], 6, 0, 0)
        set_world_rot(pb["chest"], 6, 0, 0)
        set_world_rot(pb["head"], -14, 0, 0)
        set_world_rot(pb["SolarHalo"], -10, t * 180.0, 0)
        set_world_rot(pb["OrbRing"], -10, 0, t * 360.0)
        set_world_rot(pb["arm_L"], -22, -16, 18)
        set_world_rot(pb["forearm_L"], -46, 14, 22)
        set_world_rot(pb["arm_R"], -22, 16, -18)
        set_world_rot(pb["forearm_R"], -46, -14, -22)
        set_world_rot(pb["cape1"], 28 + math.sin(w) * 8, 0, 0)
        set_world_rot(pb["cape2"], 22 + math.cos(w) * 10, 0, 0)

    # 3. Run — swift luminous glide
    def pose_run(pb, t):
        w = t * math.pi * 2.0
        apply_lotus_legs(pb, 1.05 + math.sin(w) * 0.12, 18.0)
        set_world_rot(pb["spine"], 8, 0, 0)
        set_world_rot(pb["chest"], 8, 0, 0)
        set_world_rot(pb["head"], -20, 0, 0)
        set_world_rot(pb["SolarHalo"], -14, t * 360.0, 0)
        set_world_rot(pb["OrbRing"], -14, 0, t * 360.0)
        set_world_rot(pb["arm_L"], 18, -22, 26)
        set_world_rot(pb["arm_R"], 18, 22, -26)
        set_world_rot(pb["cape1"], 42 + math.sin(w) * 10, 0, 0)
        set_world_rot(pb["cape2"], 32 + math.cos(w) * 10, 0, 0)

    # 4. Attack — Zenyatta-style open-palm right-hand solar sphere launch!
    def pose_attack(pb, t):
        snap = math.sin(min(1.0, max(0.0, (t - 0.16) / 0.48)) * math.pi)
        apply_lotus_legs(pb, 0.86 + snap * 0.14, 6 * snap)
        set_world_rot(pb["spine"], 4 * snap, 0, -22 * snap)
        set_world_rot(pb["chest"], 4 * snap, 0, -18 * snap)
        set_world_rot(pb["head"], -6 * snap, 0, 26 * snap)
        set_world_rot(pb["SolarHalo"], 0, t * 180.0, 0)
        set_world_rot(pb["OrbRing"], 0, 0, t * 360.0)
        set_world_rot(pb["arm_R"], -84 * snap - 18 * (1 - snap), 8, -14)
        set_world_rot(pb["forearm_R"], -14 * snap - 48 * (1 - snap), 0, 0)
        set_world_rot(pb["arm_L"], -16 + 24 * snap, -14, 24)
        set_world_rot(pb["forearm_L"], -58, 18, 28)
        set_world_rot(pb["cape1"], 16 + 18 * snap, 0, 0)

    # 5. Attack2 — Left-hand solar orb thrust!
    def pose_attack2(pb, t):
        snap = math.sin(min(1.0, max(0.0, (t - 0.16) / 0.48)) * math.pi)
        apply_lotus_legs(pb, 0.86 + snap * 0.14, 6 * snap)
        set_world_rot(pb["spine"], 4 * snap, 0, 22 * snap)
        set_world_rot(pb["chest"], 4 * snap, 0, 18 * snap)
        set_world_rot(pb["head"], -6 * snap, 0, -26 * snap)
        set_world_rot(pb["SolarHalo"], 0, -t * 180.0, 0)
        set_world_rot(pb["OrbRing"], 0, 0, -t * 360.0)
        set_world_rot(pb["arm_L"], -84 * snap - 18 * (1 - snap), -8, 14)
        set_world_rot(pb["forearm_L"], -14 * snap - 48 * (1 - snap), 0, 0)
        set_world_rot(pb["arm_R"], -16 + 24 * snap, 14, -24)
        set_world_rot(pb["forearm_R"], -58, -18, -28)
        set_world_rot(pb["cape1"], 16 + 18 * snap, 0, 0)

    # 6. CastSlam — Skill 1 (Harmony Mini-Suns) & Skill 3 (Eclipse Curse): dual-palm benediction!
    def pose_cast_orbs(pb, t):
        s = math.sin(t * math.pi)
        apply_lotus_legs(pb, 0.82 + 0.42 * s, -6 * s)
        set_world_rot(pb["spine"], -8 * s, 0, 0)
        set_world_rot(pb["head"], -10 * s, 0, 0)
        set_world_rot(pb["SolarHalo"], 0, t * 360.0, 0)
        set_world_rot(pb["OrbRing"], 0, 0, t * 720.0)
        pb["OrbRing"].scale = (1.0 + 0.35 * s, 1.0 + 0.35 * s, 1.0 + 0.35 * s)
        set_world_rot(pb["arm_L"], -74 * s - 24 * (1 - s), -32 * s, 44 * s)
        set_world_rot(pb["forearm_L"], -16 * s - 46 * (1 - s), 0, 14 * s)
        set_world_rot(pb["arm_R"], -74 * s - 24 * (1 - s), 32 * s, -44 * s)
        set_world_rot(pb["forearm_R"], -16 * s - 46 * (1 - s), 0, -14 * s)
        set_world_rot(pb["cape1"], 34 * s + 10, 0, 0)

    # 7. CastSummon — Skill 2 (Transcendence 5s Invulnerability!): Ascends high with arms flung wide in divine bliss!
    def pose_transcendence(pb, t):
        s = math.sin(t * math.pi)
        apply_lotus_legs(pb, 0.82 + 1.05 * s, -10 * s)
        set_world_rot(pb["spine"], -12 * s, 0, 0)
        set_world_rot(pb["head"], -18 * s, 0, 0)
        set_world_rot(pb["SolarHalo"], 0, t * 540.0, 0)
        set_world_rot(pb["OrbRing"], 0, 0, t * 720.0)
        pb["OrbRing"].scale = (1.0 + 0.55 * s, 1.0 + 0.55 * s, 1.0 + 0.55 * s)
        set_world_rot(pb["arm_L"], -34 * s, -74 * s, 64 * s)
        set_world_rot(pb["forearm_L"], -10 * s, -16 * s, 18 * s)
        set_world_rot(pb["arm_R"], -34 * s, 74 * s, -64 * s)
        set_world_rot(pb["forearm_R"], -10 * s, 16 * s, -18 * s)
        set_world_rot(pb["cape1"], 48 * s + 10, 0, 0)
        set_world_rot(pb["cape2"], 32 * s + 10, 0, 0)

    # 8. CastDevour — Ultimate 4 (SUMMON THE SUN!): Ascends & raises BOTH arms skyward forging the Sun overhead!
    def pose_summon_sun(pb, t):
        s = math.sin(min(1.0, t / 0.25) * math.pi * 0.5) if t < 0.25 else (
            1.0 if t < 0.80 else math.cos(((t - 0.80) / 0.20) * math.pi * 0.5)
        )
        apply_lotus_legs(pb, 0.85 + 1.32 * s + math.sin(t * math.pi * 4.0) * 0.08 * s, -12 * s)
        set_world_rot(pb["spine"], -14 * s, 0, 0)
        set_world_rot(pb["head"], -28 * s, 0, 0)
        set_world_rot(pb["SolarHalo"], 0, t * 720.0, 0)
        set_world_rot(pb["OrbRing"], 0, 0, t * 1080.0)
        set_world_loc(pb["OrbRing"], 0, 0, 0.65 * s)
        pb["OrbRing"].scale = (1.0 + 0.45 * s, 1.0 + 0.45 * s, 1.0 + 0.45 * s)
        set_world_rot(pb["arm_L"], -148 * s, -18 * s, 22 * s)
        set_world_rot(pb["forearm_L"], -18 * s, 0, -10 * s)
        set_world_rot(pb["arm_R"], -148 * s, 18 * s, -22 * s)
        set_world_rot(pb["forearm_R"], -18 * s, 0, 10 * s)
        set_world_rot(pb["cape1"], 54 * s + 12, 0, 0)
        set_world_rot(pb["cape2"], 36 * s + 12, 0, 0)

    # 9. Death — gently lowers to the earth as solar orbs settle
    def pose_death(pb, t):
        e = 1.0 - (1.0 - min(1.0, t * 1.15)) ** 2
        apply_lotus_legs(pb, 0.78 - 1.45 * e, 58 * e)
        set_world_rot(pb["spine"], 22 * e, 0, 0)
        set_world_rot(pb["head"], 30 * e, 0, 12 * e)
        set_world_loc(pb["OrbRing"], 0, 0, -0.8 * e)
        pb["OrbRing"].scale = (1.0 - 0.55 * e, 1.0 - 0.55 * e, 1.0 - 0.55 * e)
        set_world_rot(pb["arm_L"], 36 * e, -24 * e, 28 * e)
        set_world_rot(pb["arm_R"], 36 * e, 24 * e, -28 * e)

    bake_clip("Idle",       32, pose_idle)
    bake_clip("Walk",       24, pose_walk)
    bake_clip("Run",        20, pose_run)
    bake_clip("Attack",     18, pose_attack)
    bake_clip("Attack2",    18, pose_attack2)
    bake_clip("CastSlam",   22, pose_cast_orbs)
    bake_clip("CastSummon", 30, pose_transcendence)
    bake_clip("CastDevour", 36, pose_summon_sun)
    bake_clip("Death",      24, pose_death)

    # Export clean GLB
    bpy.ops.object.select_all(action='SELECT')
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_nla_strips=True,
        export_nla_strips_merged_animation_name="",
        export_force_sampling=True,
        export_skins=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
    )
    print(f"EXPORTED REAL MONK DZUMAMOTO: {OUT_GLB} ({os.path.getsize(OUT_GLB)/1024:.1f} KB)")

    # Visual showcase render of 4 posed instances (Idle, Attack, Transcendence, Summon Sun)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1440
    scene.render.resolution_y = 660
    scene.render.filepath = PREVIEW_PNG
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.16, 0.22, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.05

    sun = bpy.data.lights.new("Sun", type='SUN')
    sun.energy = 3.5
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(48), math.radians(15), math.radians(-28))
    bpy.context.collection.objects.link(so)

    specs = [
        (-2.7, "Idle",       0.25, -18),
        (-0.9, "Attack",     0.45, -15),
        ( 0.9, "CastSummon", 0.50,  10),
        ( 2.7, "CastDevour", 0.50,  18),
    ]
    for px, cname, frac, yaw_deg in specs:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=OUT_GLB)
        new_objs = set(bpy.data.objects) - before
        new_arm = next(o for o in new_objs if o.type == 'ARMATURE')
        new_arm.location = (px, 0, 0)
        new_arm.rotation_euler = (0, 0, math.radians(yaw_deg))
        if new_arm.animation_data:
            new_arm.animation_data.use_nla = False
            act = next((tr.strips[0].action for tr in new_arm.animation_data.nla_tracks if tr.name == cname and tr.strips), None)
            if act:
                new_arm.animation_data.action = act
                f0, f1 = act.frame_range
                scene.frame_set(int(f0 + (f1 - f0) * frac))
                bpy.context.view_layer.update()

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 42
    cam_o = bpy.data.objects.new("Cam", cam_d)
    cam_o.location = (0.0, -7.8, 1.85)
    cam_o.rotation_euler = (math.radians(84), 0, 0)
    bpy.context.collection.objects.link(cam_o)
    scene.camera = cam_o
    bpy.ops.render.render(write_still=True)
    print(f"PREVIEW SAVED: {PREVIEW_PNG}")


if __name__ == "__main__":
    build_dzumamoto_real_monk()
