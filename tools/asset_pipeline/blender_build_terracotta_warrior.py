"""
Blender 5.3 Sculptural Asset Builder — Authentic Qin Dynasty Terracotta Warrior (unit_terracotta_warrior.glb)
Inspired by the real Xi'an Terracotta Army & cinematic adaptations (The Mummy: Tomb of the Dragon Emperor / Hero):
  - Authentic Qin warrior silhouette: sculpted baked-clay face with strict brow, Qin mustache & chin tuft,
    iconic swept-back hair tied into an off-center high side topknot with cloth hairband (NO samurai kabuto!)
  - Dedicated separate skinned eye mesh `TerracottaEyes` (starts dark unlit clay as a statue, ignites in
    molten gold/amber when awakened one-by-one in WorldRenderer.ts!)
  - Multi-layered Qin lamellar clay armor (Zha-jia / 札甲): 512x512 procedural kiln-fired terracotta clay PBR
    textures with weathered tomb soil patina, rectangular overlapping armor plates with corded rivets,
    micro kiln fractures, wide flared shoulder plates, exposed linen tunic sleeves, pleated battle robe (Pao),
    wide waist belt with bronze belt-hook (Daigou), shin puttees & square-toed Qin war shoes
  - Authentic ancient patinated bronze Qin Ji Halberd (戟 — spear point + curved side dagger-axe blade)
  - Full 19-bone skeletal rig + 8 expressive NLA animations (all native XYZ):
      Emerge  (statue rises smoothly straight out of cracked earth!)
      Statue  (frozen silent terracotta tomb statue waiting for eyes to ignite!)
      Awaken  (eyes flare gold -> head snaps up, shoulders shake off dust, halberd snaps into battle guard!)
      Idle    (stoic ancient clay phalanx stance)
      Walk    (heavy synchronized marching stride)
      Run     (charging clay phalanx stride with halberd leveled)
      Attack  (sharp forward Ji halberd thrust)
      Attack2 (sweeping downward halberd cleave)
      Death   (shattering collapse backward)
"""

import bpy
import bmesh
import math
import os
import tempfile
import numpy as np
from mathutils import Vector, Matrix, Euler

MODELS_DIR = r"C:\Users\user\Desktop\ageofempires\AGEOFEMPIRES\game\public\assets\models"
SCRATCH_DIR = r"C:\Users\user\.gemini\antigravity\brain\cfd49e54-c8d1-47f6-9701-9a5e715ff77e\scratch"
TMP_TEX_DIR = os.path.join(tempfile.gettempdir(), "okami_terracotta_tex_v23")
os.makedirs(TMP_TEX_DIR, exist_ok=True)
os.makedirs(SCRATCH_DIR, exist_ok=True)
FPS = 24


def _hash_noise(gx, gy, seed=0):
    h = np.sin(gx * 127.1 + gy * 311.7 + seed * 74.7) * 43758.5453
    return h - np.floor(h)


def fbm2d(u, v, octaves=4, freq=6.0, seed=0):
    val = np.zeros_like(u, dtype=np.float32)
    amp = 0.5
    f = freq
    for o in range(octaves):
        x = u * f
        y = v * f
        ix = np.floor(x)
        iy = np.floor(y)
        fx = x - ix
        fy = y - iy
        sx = fx * fx * (3.0 - 2.0 * fx)
        sy = fy * fy * (3.0 - 2.0 * fy)
        a = _hash_noise(ix, iy, seed + o * 13)
        b = _hash_noise(ix + 1.0, iy, seed + o * 13)
        c = _hash_noise(ix, iy + 1.0, seed + o * 13)
        d = _hash_noise(ix + 1.0, iy + 1.0, seed + o * 13)
        val += amp * ((a * (1.0 - sx) + b * sx) * (1.0 - sy) + (c * (1.0 - sx) + d * sx) * sy)
        f *= 2.02
        amp *= 0.5
    return val


def height_to_normal_rgba(h_map, strength=2.6):
    gx = np.roll(h_map, -1, axis=1) - np.roll(h_map, 1, axis=1)
    gy = np.roll(h_map, -1, axis=0) - np.roll(h_map, 1, axis=0)
    nx = -gx * strength
    ny = -gy * strength
    nz = np.ones_like(h_map)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    return np.stack([nx / ln * 0.5 + 0.5, ny / ln * 0.5 + 0.5, nz / ln * 0.5 + 0.5, np.ones_like(h_map)], axis=-1)


def make_packed_image(name, rgba_arr, is_non_color=False):
    h, w, _ = rgba_arr.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = 'Non-Color' if is_non_color else 'sRGB'
    img.pixels.foreach_set(np.clip(rgba_arr, 0.0, 1.0).astype(np.float32).ravel())
    img.update()
    fpath = os.path.join(TMP_TEX_DIR, f"{name}.png")
    img.filepath_raw = fpath
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img


def make_pbr_mat(name, base_rgba, rough_val=0.86, metal_val=0.0, normal_rgba=None, emissive_rgb=None, emissive_str=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if isinstance(base_rgba, np.ndarray):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = make_packed_image(f"tex_{name}", base_rgba, is_non_color=False)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = base_rgba

    bsdf.inputs["Roughness"].default_value = rough_val
    bsdf.inputs["Metallic"].default_value = metal_val
    if emissive_rgb is not None and emissive_str > 0:
        bsdf.inputs["Emission Color"].default_value = (*emissive_rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive_str

    if normal_rgba is not None:
        t_n = nt.nodes.new("ShaderNodeTexImage")
        t_n.image = make_packed_image(f"tex_{name}_nrm", normal_rgba, is_non_color=True)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.92
        nt.links.new(t_n.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def generate_terracotta_materials(sz=512):
    yy, xx = np.mgrid[0:sz, 0:sz]
    u = xx / sz
    v = yy / sz

    # Shared earthen tomb dust & fine kiln hairline cracks
    clay_n = fbm2d(u, v, octaves=5, freq=8.0, seed=11)
    dust_n = fbm2d(u, v, octaves=4, freq=14.0, seed=29)
    cr_a = np.sin(u * 13.0 + np.cos(v * 11.0) * 2.1)
    cr_b = np.cos(v * 17.0 - np.sin(u * 14.0) * 1.9)
    cracks = np.clip(1.0 - np.abs(cr_a + cr_b) * 8.5, 0.0, 1.0) ** 2.4

    # 1. Qin Lamellar Terracotta Armor (札甲 — distinct overlapping square clay plates + red/ochre lacing knots!)
    cols = 14.0
    rows = 12.0
    fu = (u * cols) % 1.0
    fv = (v * rows) % 1.0
    seam_u = (fu < 0.09) | (fu > 0.91)
    seam_v = (fv < 0.11) | (fv > 0.89)
    seam = seam_u | seam_v
    # Characteristic paired horizontal cord-ties (lacing studs) in center of every Qin lamellar plate!
    rivet_l = ((fu - 0.34) ** 2 + (fv - 0.50) ** 2) < 0.009
    rivet_r = ((fu - 0.66) ** 2 + (fv - 0.50) ** 2) < 0.009
    rivet = rivet_l | rivet_r
    bevel = np.clip(fv * 1.25, 0.0, 1.0) * 0.08 - np.where(seam, 0.16, 0.0)

    # Authentic Xi'an weathered warm-gray terracotta & burnt sienna clay patina
    r_a = 0.52 + 0.14 * clay_n + 0.06 * dust_n + bevel - 0.24 * cracks
    g_a = 0.38 + 0.10 * clay_n + 0.05 * dust_n + bevel * 0.8 - 0.20 * cracks
    b_a = 0.29 + 0.08 * clay_n + 0.04 * dust_n + bevel * 0.6 - 0.16 * cracks
    # Faint ancient cinnabar/ochre lacquer residue on lacing cords
    r_a = np.where(rivet, 0.62, r_a)
    g_a = np.where(rivet, 0.26, g_a)
    b_a = np.where(rivet, 0.18, b_a)
    armor_rgba = np.stack([r_a, g_a, b_a, np.ones_like(r_a)], axis=-1)
    h_armor = 0.55 + bevel * 2.2 + np.where(rivet, 0.24, 0.0) - cracks * 0.55 + clay_n * 0.15
    m_armor = make_pbr_mat("Mat_TerracottaArmor", armor_rgba, rough_val=0.88, normal_rgba=height_to_normal_rgba(h_armor, 2.8))

    # 2. Kiln-Fired Sculpted Terracotta Skin (Face & Hands — realistic earthy baked clay with subtle cracks!)
    r_s = 0.60 + 0.12 * clay_n + 0.05 * dust_n - 0.26 * cracks
    g_s = 0.44 + 0.10 * clay_n + 0.04 * dust_n - 0.22 * cracks
    b_s = 0.34 + 0.08 * clay_n + 0.04 * dust_n - 0.18 * cracks
    skin_rgba = np.stack([r_s, g_s, b_s, np.ones_like(r_s)], axis=-1)
    h_skin = 0.55 + clay_n * 0.22 - cracks * 0.50
    m_skin = make_pbr_mat("Mat_TerracottaClaySkin", skin_rgba, rough_val=0.85, normal_rgba=height_to_normal_rgba(h_skin, 2.0))

    # 3. Ancient Qin Battle Tunic Robe (Pao — deeper muted clay-slate/ochre folds with vertical pleating!)
    pleats = np.sin(u * 28.0 * math.pi) * 0.05
    r_t = 0.43 + 0.11 * clay_n + pleats - 0.18 * cracks
    g_t = 0.32 + 0.09 * clay_n + pleats * 0.8 - 0.15 * cracks
    b_t = 0.25 + 0.07 * clay_n + pleats * 0.7 - 0.12 * cracks
    tunic_rgba = np.stack([r_t, g_t, b_t, np.ones_like(r_t)], axis=-1)
    h_tunic = 0.5 + pleats * 3.0 + clay_n * 0.18 - cracks * 0.4
    m_tunic = make_pbr_mat("Mat_TerracottaTunic", tunic_rgba, rough_val=0.92, normal_rgba=height_to_normal_rgba(h_tunic, 2.2))

    # 4. Sculpted Dark Clay Hair & Qin Topknot (carved parallel hair strands!)
    strands = np.sin(u * 64.0 * math.pi) * 0.04
    r_h = 0.26 + 0.08 * clay_n + strands
    g_h = 0.20 + 0.06 * clay_n + strands
    b_h = 0.17 + 0.05 * clay_n + strands
    hair_rgba = np.stack([r_h, g_h, b_h, np.ones_like(r_h)], axis=-1)
    m_hair = make_pbr_mat("Mat_TerracottaHair", hair_rgba, rough_val=0.82, normal_rgba=height_to_normal_rgba(0.5 + strands * 3.5, 2.2))

    # 5. Ancient Patinated Qin Bronze (Halberd Ji blade & belt buckle — antique bronze + verdigris patina!)
    patina = np.clip((dust_n - 0.52) * 3.0, 0.0, 1.0)
    r_br = 0.56 * (1.0 - patina) + 0.24 * patina + 0.06 * clay_n
    g_br = 0.46 * (1.0 - patina) + 0.48 * patina + 0.05 * clay_n
    b_br = 0.24 * (1.0 - patina) + 0.38 * patina + 0.04 * clay_n
    bronze_rgba = np.stack([r_br, g_br, b_br, np.ones_like(r_br)], axis=-1)
    m_bronze = make_pbr_mat("Mat_QinBronze", bronze_rgba, rough_val=0.42, metal_val=0.78, normal_rgba=height_to_normal_rgba(0.5 + clay_n * 0.25, 1.8))

    # 6. Weathered Tomb Wood Shaft (Halberd pole)
    wood_g = np.sin(u * 40.0 + clay_n * 4.0) * 0.04
    m_wood = make_pbr_mat(
        "Mat_QinWood",
        np.stack([0.28 + wood_g, 0.19 + wood_g * 0.8, 0.13 + wood_g * 0.6, np.ones_like(u)], axis=-1),
        rough_val=0.86,
    )

    # 7. Dedicated Awakened Eyes Material (starts unlit clay in statue mode; WorldRenderer ignites it golden-fire!)
    m_eyes = make_pbr_mat("Mat_TerracottaEyes", (0.28, 0.18, 0.13, 1.0), rough_val=0.25, metal_val=0.0,
                          emissive_rgb=(1.0, 0.68, 0.12), emissive_str=0.0)

    return {
        "armor": m_armor,
        "skin": m_skin,
        "tunic": m_tunic,
        "hair": m_hair,
        "bronze": m_bronze,
        "wood": m_wood,
        "eyes": m_eyes,
    }


def create_armature(name, bone_specs):
    arm_data = bpy.data.armatures.new(name + "_Rig")
    arm_obj = bpy.data.objects.new(name, arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')
    ebones = {}
    for bname, parent_name, head, tail in bone_specs:
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        if parent_name and parent_name in ebones:
            eb.parent = ebones[parent_name]
        ebones[bname] = eb
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'XYZ'
    return arm_obj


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


class MeshSculptor:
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

    def add_loft(self, rings, mat, cap_start=True, cap_end=True, uv_u=1.0, uv_v=1.0):
        m_idx = self._mat_idx(mat)
        v_rings = []
        for pts, wdict in rings:
            vr = []
            for p in pts:
                v = self.bm.verts.new(Vector(p))
                if wdict:
                    tot = sum(wdict.values())
                    for bn, w in wdict.items():
                        v[self.dl][self._vg_idx(bn)] = w / max(1e-6, tot)
                vr.append(v)
            v_rings.append(vr)
        n_r = len(v_rings)
        n_s = len(v_rings[0])
        for ri in range(n_r - 1):
            r0, r1 = v_rings[ri], v_rings[ri + 1]
            v0, v1 = (ri / max(1, n_r - 1)) * uv_v, ((ri + 1) / max(1, n_r - 1)) * uv_v
            for si in range(n_s):
                sn = (si + 1) % n_s
                u0, u1 = (si / n_s) * uv_u, ((si + 1) / n_s) * uv_u
                try:
                    f = self.bm.faces.new((r0[si], r0[sn], r1[sn], r1[si]))
                    f.material_index = m_idx
                    f.smooth = True
                    for lp, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                        lp[self.uv].uv = uv
                except ValueError:
                    pass
        for cap_flag, ring, flip in ((cap_start, v_rings[0], True), (cap_end, v_rings[-1], False)):
            if cap_flag and len(ring) >= 3:
                try:
                    f = self.bm.faces.new(list(reversed(ring)) if flip else ring)
                    f.material_index = m_idx
                    f.smooth = True
                    for lp in f.loops:
                        lp[self.uv].uv = (0.5, 0.5)
                except ValueError:
                    pass

    def add_tube(self, centers, rxs, rys, wlist, mat, n_seg=12, cap_start=True, cap_end=True, uv_u=1.0, uv_v=1.0):
        n = len(centers)
        rings = []
        prev_r = Vector((1, 0, 0))
        for i in range(n):
            c = Vector(centers[i])
            if i == 0:
                tang = (Vector(centers[1]) - c).normalized()
            elif i == n - 1:
                tang = (c - Vector(centers[n - 2])).normalized()
            else:
                tang = (Vector(centers[i + 1]) - Vector(centers[i - 1])).normalized()
            if tang.length < 1e-6:
                tang = Vector((0, 0, 1))
            up_ref = Vector((0, -1, 0)) if abs(tang.z) > 0.9 else Vector((0, 0, 1))
            right = tang.cross(up_ref)
            if right.length < 1e-5:
                right = prev_r
            else:
                right.normalize()
                if right.dot(prev_r) < 0:
                    right = -right
            fwd = right.cross(tang).normalized()
            prev_r = right
            pts = [c + right * (math.cos(s / n_seg * math.pi * 2) * rxs[i])
                   + fwd * (math.sin(s / n_seg * math.pi * 2) * rys[i]) for s in range(n_seg)]
            rings.append((pts, wlist[i]))
        self.add_loft(rings, mat, cap_start=cap_start, cap_end=cap_end, uv_u=uv_u, uv_v=uv_v)

    def add_ellipsoid(self, center, rx, ry, rz, wdict, mat, n_seg=12, n_rings=8, rot_euler=(0, 0, 0)):
        rm = Euler(rot_euler, 'XYZ').to_matrix()
        c = Vector(center)
        rings = []
        for ri in range(1, n_rings):
            phi = (ri / n_rings) * math.pi
            sp, cp = math.sin(phi), -math.cos(phi)
            pts = [c + rm @ Vector((math.cos(si / n_seg * math.pi * 2) * sp * rx,
                                    math.sin(si / n_seg * math.pi * 2) * sp * ry,
                                    cp * rz)) for si in range(n_seg)]
            rings.append((pts, wdict))
        self.add_loft(rings, mat, cap_start=True, cap_end=True)

    def add_box(self, center, sx, sy, sz, rot_euler, wdict, mat, uv_u=1.0, uv_v=1.0):
        rm = Euler(rot_euler, 'XYZ').to_matrix()
        c = Vector(center)
        h = (sx * 0.5, sy * 0.5, sz * 0.5)
        r0 = [c + rm @ Vector((-h[0], -h[1], -h[2])), c + rm @ Vector((h[0], -h[1], -h[2])),
              c + rm @ Vector((h[0], h[1], -h[2])), c + rm @ Vector((-h[0], h[1], -h[2]))]
        r1 = [c + rm @ Vector((-h[0], -h[1], h[2])), c + rm @ Vector((h[0], -h[1], h[2])),
              c + rm @ Vector((h[0], h[1], h[2])), c + rm @ Vector((-h[0], h[1], h[2]))]
        self.add_loft([(r0, wdict), (r1, wdict)], mat, cap_start=True, cap_end=True, uv_u=uv_u, uv_v=uv_v)

    def build_obj(self, parent_arm):
        mesh = bpy.data.meshes.new(self.name)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(mesh)
        self.bm.free()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        for m in self.mats:
            obj.data.materials.append(m)
        for vgn in self.vg_names:
            obj.vertex_groups.new(name=vgn)
        obj.parent = parent_arm
        mod = obj.modifiers.new(name="Armature", type='ARMATURE')
        mod.object = parent_arm
        return obj


def bake_nla(arm_obj, clip_name, num_frames, pose_fn, loop=True):
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    action = bpy.data.actions.new(name=clip_name)
    arm_obj.animation_data.action = action
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')

    def reset():
        for pb in arm_obj.pose.bones:
            pb.rotation_mode = 'XYZ'
            pb.location = (0, 0, 0)
            pb.rotation_euler = (0, 0, 0)
            pb.scale = (1, 1, 1)

    frames = list(range(0, num_frames, 2))
    if frames[-1] != num_frames:
        frames.append(num_frames)
    for f in frames:
        phase = (f / num_frames) if num_frames > 0 else 0.0
        if loop and f == num_frames:
            phase = 0.0
        reset()
        pose_fn(arm_obj.pose.bones, phase)
        for pb in arm_obj.pose.bones:
            pb.keyframe_insert(data_path="rotation_euler", frame=f)
            if pb.location.length > 1e-5 or pb.name in ("Root", "Pelvis"):
                pb.keyframe_insert(data_path="location", frame=f)

    reset()
    bpy.ops.object.mode_set(mode='OBJECT')
    tr = arm_obj.animation_data.nla_tracks.new()
    tr.name = clip_name
    st = tr.strips.new(clip_name, 0, action)
    st.action_frame_start = 0
    st.action_frame_end = num_frames
    arm_obj.animation_data.action = None
    return action


def build_terracotta_warrior_glb():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    mats = generate_terracotta_materials()

    # Humanoid Qin soldier proportions (height ~1.84m, facing -Y in Blender -> +Z in Three.js)
    bones = [
        ("Root", None, (0, 0, 0), (0, 0, 0.18)),
        ("Pelvis", "Root", (0, 0, 0.96), (0, 0, 1.12)),
        ("Spine1", "Pelvis", (0, 0, 1.12), (0, -0.01, 1.34)),
        ("Spine2", "Spine1", (0, -0.01, 1.34), (0, -0.02, 1.56)),
        ("Neck", "Spine2", (0, -0.02, 1.56), (0, -0.03, 1.66)),
        ("Head", "Neck", (0, -0.03, 1.66), (0, -0.04, 1.92)),
        # Left arm (+X)
        ("ShoulderL", "Spine2", (0.14, -0.01, 1.50), (0.28, -0.01, 1.50)),
        ("UpperArmL", "ShoulderL", (0.28, -0.01, 1.50), (0.34, -0.02, 1.18)),
        ("ForearmL", "UpperArmL", (0.34, -0.02, 1.18), (0.32, -0.14, 0.90)),
        # Right arm (-X, wields Qin Bronze Ji Halberd!)
        ("ShoulderR", "Spine2", (-0.14, -0.01, 1.50), (-0.28, -0.01, 1.50)),
        ("UpperArmR", "ShoulderR", (-0.28, -0.01, 1.50), (-0.34, -0.02, 1.18)),
        ("ForearmR", "UpperArmR", (-0.34, -0.02, 1.18), (-0.32, -0.16, 0.92)),
        ("Weapon", "ForearmR", (-0.32, -0.16, 0.92), (-0.32, -0.22, 1.92)),
        # Legs
        ("ThighL", "Pelvis", (0.13, 0.0, 0.94), (0.15, -0.02, 0.50)),
        ("ShinL", "ThighL", (0.15, -0.02, 0.50), (0.15, 0.01, 0.09)),
        ("FootL", "ShinL", (0.15, 0.01, 0.09), (0.15, -0.17, 0.03)),
        ("ThighR", "Pelvis", (-0.13, 0.0, 0.94), (-0.15, -0.02, 0.50)),
        ("ShinR", "ThighR", (-0.15, -0.02, 0.50), (-0.15, 0.01, 0.09)),
        ("FootR", "ShinR", (-0.15, 0.01, 0.09), (-0.15, -0.17, 0.03)),
    ]
    arm = create_armature("Terracotta_Warrior", bones)
    s = MeshSculptor("Terracotta_Warrior_Mesh")

    # 1. QIN BATTLE TUNIC ROBE (Pao — pleated layered robe flaring cleanly over hips & thighs)
    s.add_tube(
        [(0, 0, 0.58), (0, 0, 0.78), (0, 0, 0.96), (0, -0.01, 1.12)],
        [0.31, 0.27, 0.24, 0.22], [0.24, 0.21, 0.18, 0.17],
        [
            {"Pelvis": 0.45, "ThighL": 0.275, "ThighR": 0.275},
            {"Pelvis": 0.75, "ThighL": 0.125, "ThighR": 0.125},
            {"Pelvis": 0.95, "Spine1": 0.05},
            {"Pelvis": 0.4, "Spine1": 0.6},
        ],
        mats["tunic"], n_seg=16, cap_start=False, cap_end=False, uv_u=2.0, uv_v=1.2,
    )
    # High folded cloth collar (characteristic Qin V-crossed robe collar around neck)
    s.add_tube(
        [(0, -0.02, 1.50), (0, -0.03, 1.62)], [0.13, 0.105], [0.12, 0.10],
        [{"Spine2": 0.7, "Neck": 0.3}, {"Neck": 1.0}], mats["tunic"], n_seg=12,
    )

    # 2. AUTHENTIC QIN LAMELLAR ARMOR CUIRASS (Zha-jia · 札甲 — overlapping square clay plates!)
    s.add_tube(
        [(0, 0, 1.00), (0, -0.01, 1.18), (0, -0.02, 1.38), (0, -0.02, 1.54)],
        [0.245, 0.255, 0.275, 0.245], [0.185, 0.195, 0.205, 0.175],
        [
            {"Pelvis": 0.6, "Spine1": 0.4},
            {"Spine1": 0.9, "Spine2": 0.1},
            {"Spine1": 0.2, "Spine2": 0.8},
            {"Spine2": 1.0},
        ],
        mats["armor"], n_seg=16, uv_u=1.4, uv_v=1.2,
    )
    # Front & Back curved Qin armor apron panels hanging down over the belly & lower back
    s.add_box((0, -0.185, 0.92), 0.34, 0.045, 0.28, (0.14, 0, 0), {"Pelvis": 0.8, "Spine1": 0.2}, mats["armor"], uv_u=0.7, uv_v=0.6)
    s.add_box((0,  0.180, 0.92), 0.34, 0.045, 0.28, (-0.14, 0, 0), {"Pelvis": 0.8, "Spine1": 0.2}, mats["armor"], uv_u=0.7, uv_v=0.6)
    # Side hip lamellar skirts (covering belt flanks)
    for sx in (-1.0, 1.0):
        s.add_box((sx * 0.245, 0.0, 0.94), 0.045, 0.26, 0.24, (0, -sx * 0.16, 0), {"Pelvis": 0.85, "Spine1": 0.15}, mats["armor"], uv_u=0.5, uv_v=0.5)
    # Wide Qin Waist Belt + Antique Bronze Belt Hook (Daigou)
    belt_pts = [(math.cos(k / 16 * math.pi * 2) * 0.26, math.sin(k / 16 * math.pi * 2) * 0.20, 1.06) for k in range(17)]
    s.add_tube(belt_pts, [0.032] * 17, [0.032] * 17, [{"Pelvis": 0.6, "Spine1": 0.4}] * 17, mats["tunic"], n_seg=6, cap_start=False, cap_end=False)
    s.add_box((0, -0.215, 1.06), 0.09, 0.035, 0.055, (0, 0, 0), {"Pelvis": 0.6, "Spine1": 0.4}, mats["bronze"])

    # 3. ICONIC FLARED SQUARE QIN SHOULDER ARMOR PLATES (2-tier lamellar cap over broad tunic sleeves!)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        u_b = f"UpperArm{side}"
        f_b = f"Forearm{side}"
        # Layered rectangular Qin clay shoulder guard (pivots cleanly with upper arm)
        s.add_box((sgn * 0.30, -0.01, 1.48), 0.18, 0.24, 0.05, (0, -sgn * 0.38, 0), {u_b: 0.75, "Spine2": 0.25}, mats["armor"], uv_u=0.45, uv_v=0.4)
        s.add_box((sgn * 0.34, -0.01, 1.37), 0.14, 0.22, 0.11, (0, -sgn * 0.28, 0), {u_b: 0.90, "Spine2": 0.10}, mats["armor"], uv_u=0.45, uv_v=0.4)
        # Wide Qin linen tunic sleeve down to mid-forearm + sculpted terracotta clay wrist & fist
        s.add_tube(
            [(sgn * 0.28, -0.01, 1.48), (sgn * 0.33, -0.02, 1.32), (sgn * 0.34, -0.03, 1.18), (sgn * 0.33, -0.09, 1.04)],
            [0.095, 0.105, 0.100, 0.088], [0.095, 0.105, 0.100, 0.088],
            [{u_b: 1.0}, {u_b: 1.0}, {u_b: 0.5, f_b: 0.5}, {f_b: 1.0}],
            mats["tunic"], n_seg=10,
        )
        # Exposed clay forearm + sculpted clay hand/fist
        s.add_tube(
            [(sgn * 0.33, -0.09, 1.04), (sgn * 0.32, -0.15, 0.91)],
            [0.056, 0.048], [0.056, 0.048], [{f_b: 1.0}] * 2, mats["skin"], n_seg=9,
        )
        s.add_ellipsoid((sgn * 0.32, -0.17, 0.89), 0.058, 0.068, 0.058, {f_b: 1.0}, mats["skin"], n_seg=9, n_rings=6)

    # 4. SCULPTED QIN TERRACOTTA HEAD, STRICT FACIAL FEATURES, MUSTACHE & ICONIC SIDE TOPKNOT!
    # Neck + realistic sculpted oval head (facing -Y)
    s.add_tube([(0, -0.02, 1.56), (0, -0.03, 1.69)], [0.072, 0.068], [0.072, 0.068], [{"Neck": 0.8, "Head": 0.2}, {"Head": 1.0}], mats["skin"], n_seg=10)
    s.add_ellipsoid((0, -0.04, 1.77), 0.118, 0.135, 0.148, {"Head": 1.0}, mats["skin"], n_seg=14, n_rings=10)
    # Prominent brow ridge, sculpted nose bridge, cheekbones & Qin ears
    s.add_box((0, -0.158, 1.815), 0.155, 0.035, 0.026, (0.12, 0, 0), {"Head": 1.0}, mats["skin"])
    s.add_box((0, -0.174, 1.768), 0.032, 0.044, 0.068, (-0.18, 0, 0), {"Head": 1.0}, mats["skin"])
    for sx in (-1.0, 1.0):
        s.add_ellipsoid((sx * 0.118, -0.03, 1.765), 0.024, 0.032, 0.046, {"Head": 1.0}, mats["skin"], n_seg=7, n_rings=5)
    # Authentic Qin Warrior sweeping mustache & sculpted chin goatee!
    for sx in (-1.0, 1.0):
        s.add_tube(
            [(sx * 0.015, -0.168, 1.716), (sx * 0.058, -0.160, 1.712), (sx * 0.092, -0.142, 1.696)],
            [0.014, 0.012, 0.006], [0.010, 0.009, 0.005], [{"Head": 1.0}] * 3, mats["hair"], n_seg=6,
        )
    s.add_ellipsoid((0, -0.162, 1.668), 0.024, 0.018, 0.026, {"Head": 1.0}, mats["hair"], n_seg=7, n_rings=5)

    # Swept-back Qin hair cap + iconic off-center topknot bun tilted slightly to the right (authentic Xi'an soldier!)
    s.add_ellipsoid((0, -0.012, 1.815), 0.122, 0.132, 0.112, {"Head": 1.0}, mats["hair"], n_seg=14, n_rings=8)
    # Cloth hairband fillet wrapping the brow
    band_pts = [(math.cos(k / 14 * math.pi * 2) * 0.126, -0.03 + math.sin(k / 14 * math.pi * 2) * 0.138, 1.845) for k in range(15)]
    s.add_tube(band_pts, [0.016] * 15, [0.016] * 15, [{"Head": 1.0}] * 15, mats["tunic"], n_seg=6, cap_start=False, cap_end=False)
    # Iconic high cylindrical-cone Qin topknot bun tilted slightly right (-X) with tie ribbon
    s.add_tube(
        [(-0.04, 0.01, 1.89), (-0.075, 0.03, 1.98), (-0.095, 0.04, 2.05)],
        [0.048, 0.044, 0.026], [0.048, 0.044, 0.026], [{"Head": 1.0}] * 3, mats["hair"], n_seg=10,
    )
    # Hairpin/ribbon band around base of topknot
    s.add_tube([(-0.052, 0.016, 1.92), (-0.062, 0.022, 1.95)], [0.052, 0.052], [0.052, 0.052], [{"Head": 1.0}] * 2, mats["bronze"], n_seg=10)

    # 5. LEGS WITH SHIN PUTTEES (Bingyi) & SQUARE-TOED QIN WAR SHOES (grounded at Z = 0.0)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        th_b, sh_b, ft_b = f"Thigh{side}", f"Shin{side}", f"Foot{side}"
        s.add_tube(
            [(sgn * 0.13, 0.0, 0.94), (sgn * 0.145, -0.01, 0.72), (sgn * 0.15, -0.02, 0.50)],
            [0.105, 0.095, 0.082], [0.105, 0.095, 0.082],
            [{th_b: 0.75, "Pelvis": 0.25}, {th_b: 1.0}, {th_b: 0.5, sh_b: 0.5}],
            mats["tunic"], n_seg=10,
        )
        # Wrapped shin bindings (puttees)
        s.add_tube(
            [(sgn * 0.15, -0.02, 0.50), (sgn * 0.15, 0.0, 0.29), (sgn * 0.15, 0.01, 0.09)],
            [0.078, 0.074, 0.060], [0.078, 0.074, 0.060],
            [{sh_b: 1.0}, {sh_b: 1.0}, {sh_b: 0.6, ft_b: 0.4}],
            mats["skin"], n_seg=10,
        )
        # Square-toed Qin warrior shoe with slightly upturned front tip
        s.add_box((sgn * 0.15, -0.06, 0.045), 0.105, 0.24, 0.075, (0, 0, 0), {ft_b: 1.0}, mats["hair"])
        s.add_box((sgn * 0.15, -0.185, 0.065), 0.095, 0.055, 0.065, (0.35, 0, 0), {ft_b: 1.0}, mats["hair"])

    # 6. ANCIENT PATINATED BRONZE QIN JI HALBERD (戟 — vertical in rest pose for authentic statue hold!)
    # Held cleanly in right hand at (-0.32, -0.16, 0.92), shaft runs along +Z from butt Z=0.05 up to Z=2.12
    wx, wy = -0.32, -0.17
    s.add_tube(
        [(wx, wy, 0.06), (wx, wy, 0.92), (wx, wy, 1.98)],
        [0.026, 0.028, 0.025], [0.026, 0.028, 0.025],
        [{"Weapon": 1.0}] * 3, mats["wood"], n_seg=8,
    )
    # Bronze pommel cap at butt of shaft
    s.add_tube([(wx, wy, 0.02), (wx, wy, 0.12)], [0.022, 0.032], [0.022, 0.032], [{"Weapon": 1.0}] * 2, mats["bronze"], n_seg=8)
    # Central bronze spearhead (Mao) rising to Z=2.48
    s.add_tube(
        [(wx, wy, 1.94), (wx, wy, 2.08), (wx, wy, 2.30), (wx, wy, 2.52)],
        [0.038, 0.052, 0.034, 0.005], [0.018, 0.020, 0.014, 0.004],
        [{"Weapon": 1.0}] * 4, mats["bronze"], n_seg=6,
    )
    # Iconic horizontal dagger-axe side blade (Ge) protruding forward (-Y) from the Ji halberd socket!
    s.add_tube(
        [(wx, wy + 0.06, 2.00), (wx, wy - 0.12, 2.02), (wx, wy - 0.28, 2.00), (wx, wy - 0.42, 1.94)],
        [0.016, 0.018, 0.014, 0.004], [0.048, 0.056, 0.042, 0.006],
        [{"Weapon": 1.0}] * 4, mats["bronze"], n_seg=6,
    )

    body_obj = s.build_obj(arm)

    # 7. DEDICATED SEPARATE EYES MESH (`TerracottaEyes`) — Ignites golden-fire sequentially when awakened!
    es = MeshSculptor("TerracottaEyes")
    for sx in (-1.0, 1.0):
        es.add_ellipsoid((sx * 0.044, -0.172, 1.792), 0.030, 0.018, 0.017, {"Head": 1.0}, mats["eyes"], n_seg=8, n_rings=6)
    eyes_obj = es.build_obj(arm)

    # ==================== 9 EXPRESSIVE SKELETAL ANIMATIONS (ALL NATIVE XYZ!) ====================
    def lerp(a, b, k):
        return a + (b - a) * k

    # Statue rest pose: stoic Xi'an museum soldier holding bronze Ji halberd vertically upright at right side!
    def apply_statue_pose(pb, z_off=0.0, shake_x=0.0):
        set_world_loc(pb["Pelvis"], shake_x, 0.0, z_off)
        set_world_rot(pb["Spine1"], 2, 0, 0)
        set_world_rot(pb["Spine2"], 2, 0, 0)
        set_world_rot(pb["Head"], 0, 0, 0)
        set_world_rot(pb["UpperArmR"], -14, 8, 0)
        set_world_rot(pb["ForearmR"], -52, 0, 0)
        set_world_rot(pb["Weapon"], 64, 0, 0)  # keeps shaft perfectly vertical upright!
        set_world_rot(pb["UpperArmL"], -10, -8, 0)
        set_world_rot(pb["ForearmL"], -28, 0, 0)
        set_world_rot(pb["ThighL"], -3, -2, 2)
        set_world_rot(pb["ShinL"], 6, 0, 0)
        set_world_rot(pb["ThighR"], 3, 2, -2)
        set_world_rot(pb["ShinR"], 6, 0, 0)

    # 1. EMERGE: Silent clay statue rises steadily straight out of cracked earth!
    def anim_emerge(pb, t):
        e = 1.0 - (1.0 - t) ** 2.6  # heavy earthy rise decelerating cleanly onto ground Z=0
        z_off = -1.78 * (1.0 - e)
        rumble = math.sin(t * math.pi * 10.0) * 0.022 * (1.0 - t)
        apply_statue_pose(pb, z_off=z_off, shake_x=rumble)

    # 2. STATUE: Completely frozen terracotta tomb statue awaiting golden eye ignition!
    def anim_statue(pb, _t):
        apply_statue_pose(pb, z_off=0.0, shake_x=0.0)

    # Combat guard target pose: halberd leveled forward at ready!
    def apply_guard_pose(pb, breath=0.0):
        set_world_loc(pb["Pelvis"], 0.0, 0.0, -0.04 + breath * 0.018)
        set_world_rot(pb["Spine1"], 6 + breath * 2, 0, -10)
        set_world_rot(pb["Spine2"], 5 + breath * 2, 0, -8)
        set_world_rot(pb["Head"], -5, 0, 14)
        set_world_rot(pb["UpperArmR"], -18 - breath * 3, 14, -6)
        set_world_rot(pb["ForearmR"], -36, 0, 6)
        set_world_rot(pb["Weapon"], 96 + breath * 4, 0, 4)  # halberd angled aggressively forward-up!
        set_world_rot(pb["UpperArmL"], -38 + breath * 3, -18, 12)
        set_world_rot(pb["ForearmL"], -42, 0, -14)
        set_world_rot(pb["ThighL"], -14, -4, 5)
        set_world_rot(pb["ShinL"], 20, 0, 0)
        set_world_rot(pb["ThighR"], 14, 4, -5)
        set_world_rot(pb["ShinR"], 18, 0, 0)

    # 3. AWAKEN: Eyes ignite gold -> head jerks up, shoulders shake off dust, halberd snaps down to battle guard!
    def anim_awaken(pb, t):
        if t < 0.35:
            u = t / 0.35
            shudder = math.sin(u * math.pi * 6.0) * 8.0 * (1.0 - u)
            apply_statue_pose(pb, z_off=-0.02 * u, shake_x=math.sin(u * math.pi * 8.0) * 0.015)
            set_world_rot(pb["Head"], -14 * u, 0, shudder)
            set_world_rot(pb["Spine2"], 2 - 8 * u, 0, shudder * 0.5)
        else:
            u = (t - 0.35) / 0.65
            k = u * u * (3.0 - 2.0 * u)
            set_world_loc(pb["Pelvis"], 0.0, 0.0, lerp(-0.02, -0.04, k))
            set_world_rot(pb["Spine1"], lerp(2, 6, k), 0, lerp(0, -10, k))
            set_world_rot(pb["Spine2"], lerp(-6, 5, k), 0, lerp(0, -8, k))
            set_world_rot(pb["Head"], lerp(-14, -5, k), 0, lerp(0, 14, k))
            set_world_rot(pb["UpperArmR"], lerp(-14, -18, k), lerp(8, 14, k), lerp(0, -6, k))
            set_world_rot(pb["ForearmR"], lerp(-52, -36, k), 0, lerp(0, 6, k))
            set_world_rot(pb["Weapon"], lerp(64, 96, k), 0, lerp(0, 4, k))
            set_world_rot(pb["UpperArmL"], lerp(-10, -38, k), lerp(-8, -18, k), lerp(0, 12, k))
            set_world_rot(pb["ForearmL"], lerp(-28, -42, k), 0, lerp(0, -14, k))
            set_world_rot(pb["ThighL"], lerp(-3, -14, k), -4, 5)
            set_world_rot(pb["ShinL"], lerp(6, 20, k), 0, 0)
            set_world_rot(pb["ThighR"], lerp(3, 14, k), 4, -5)
            set_world_rot(pb["ShinR"], lerp(6, 18, k), 0, 0)

    # 4. IDLE
    def anim_idle(pb, t):
        apply_guard_pose(pb, breath=math.sin(t * math.pi * 2.0))

    # 5. WALK: Crisp disciplined Qin clay phalanx march
    def anim_walk(pb, t):
        w = t * math.pi * 2.0
        s, c = math.sin(w), math.cos(w)
        set_world_loc(pb["Pelvis"], s * 0.03, 0.0, abs(c) * 0.055 - 0.05)
        set_world_rot(pb["Pelvis"], 6, s * 3, -s * 8)
        set_world_rot(pb["Spine1"], 7, -s * 2, s * 9 - 8)
        set_world_rot(pb["Spine2"], 6, -s * 2, s * 7 - 6)
        set_world_rot(pb["Head"], -8, 0, -s * 6 + 10)
        set_world_rot(pb["ThighL"], -s * 34 - 4, -3, 3)
        set_world_rot(pb["ShinL"], max(0.0, c) * 42 + 10, 0, 0)
        set_world_rot(pb["FootL"], s * 14, 0, 0)
        set_world_rot(pb["ThighR"], s * 34 - 4, 3, -3)
        set_world_rot(pb["ShinR"], max(0.0, -c) * 42 + 10, 0, 0)
        set_world_rot(pb["FootR"], -s * 14, 0, 0)
        set_world_rot(pb["UpperArmL"], s * 30 - 26, -18, 10)
        set_world_rot(pb["ForearmL"], -36, 0, -10)
        set_world_rot(pb["UpperArmR"], -s * 18 - 22, 14, -6)
        set_world_rot(pb["ForearmR"], -38, 0, 6)
        set_world_rot(pb["Weapon"], 96 + c * 8, 0, 4)

    # 6. RUN: Relentless Terracotta phalanx charge
    def anim_run(pb, t):
        w = t * math.pi * 2.0
        s, c = math.sin(w), math.cos(w)
        set_world_loc(pb["Pelvis"], s * 0.045, -0.04, abs(c) * 0.085 - 0.08)
        set_world_rot(pb["Pelvis"], 14, s * 4, -s * 12)
        set_world_rot(pb["Spine1"], 14, 0, s * 12 - 8)
        set_world_rot(pb["Spine2"], 10, 0, s * 10 - 6)
        set_world_rot(pb["Head"], -18, 0, -s * 6 + 10)
        set_world_rot(pb["ThighL"], -s * 48 - 8, -3, 4)
        set_world_rot(pb["ShinL"], max(0.0, c) * 56 + 14, 0, 0)
        set_world_rot(pb["ThighR"], s * 48 - 8, 3, -4)
        set_world_rot(pb["ShinR"], max(0.0, -c) * 56 + 14, 0, 0)
        set_world_rot(pb["UpperArmL"], s * 40 - 30, -20, 12)
        set_world_rot(pb["ForearmL"], -44, 0, -12)
        set_world_rot(pb["UpperArmR"], -s * 20 - 30, 16, -6)
        set_world_rot(pb["ForearmR"], -36, 0, 6)
        set_world_rot(pb["Weapon"], 104 + c * 10, 0, 4)

    # 7. ATTACK: Sharp Ji Halberd Forward Thrust!
    def anim_attack(pb, t):
        # (pz, py, sp1x, sp1z, sp2x, sp2z, uaRx, uaRy, faRx, wx, uaLx, faLx, thLx, shLx, thRx, shRx)
        p0 = (-0.04,  0.00,  6, -10,  5,  -8, -18, 14, -36,  96, -38, -42, -14, 20,  14, 18)
        p1 = (-0.08,  0.08,  2, -28,  0, -24,  18, 22, -62,  92, -48, -50, -24, 30,  22, 24)
        p2 = (-0.12, -0.18, 20,  16, 18,  14, -84, 10,  -8, 118,  22, -24, -34, 42,  26, 30)
        if t < 0.35:
            k = math.sin((t / 0.35) * math.pi * 0.5)
            cur = [lerp(a, b, k) for a, b in zip(p0, p1)]
        elif t < 0.55:
            u = (t - 0.35) / 0.20
            k = u ** 1.9
            cur = [lerp(a, b, k) for a, b in zip(p1, p2)]
        elif t < 0.72:
            cur = p2
        else:
            u = (t - 0.72) / 0.28
            k = u * u * (3.0 - 2.0 * u)
            cur = [lerp(a, b, k) for a, b in zip(p2, p0)]
        pz, py, sp1x, sp1z, sp2x, sp2z, uaRx, uaRy, faRx, wx, uaLx, faLx, thLx, shLx, thRx, shRx = cur
        set_world_loc(pb["Pelvis"], 0, py, pz)
        set_world_rot(pb["Spine1"], sp1x, 0, sp1z)
        set_world_rot(pb["Spine2"], sp2x, 0, sp2z)
        set_world_rot(pb["Head"], -sp1x * 0.6, 0, -(sp1z + sp2z) * 0.7)
        set_world_rot(pb["UpperArmR"], uaRx, uaRy, -4)
        set_world_rot(pb["ForearmR"], faRx, 0, 4)
        set_world_rot(pb["Weapon"], wx, 0, 2)
        set_world_rot(pb["UpperArmL"], uaLx, -18, 10)
        set_world_rot(pb["ForearmL"], faLx, 0, -10)
        set_world_rot(pb["ThighL"], thLx, -4, 4)
        set_world_rot(pb["ShinL"], shLx, 0, 0)
        set_world_rot(pb["ThighR"], thRx, 4, -4)
        set_world_rot(pb["ShinR"], shRx, 0, 0)

    # 8. ATTACK2: Overhead Halberd Ge-Blade Chop!
    def anim_attack2(pb, t):
        p0 = (-0.04,  0.00,   6, -10,   5,  -8,  -18, 14, -36,  96, -38, -42, -14, 20, 14, 18)
        p1 = (-0.06,  0.05,  -8, -22,  -8, -18, -126, 28, -18, 128, -54, -30, -18, 26, 16, 20)
        p2 = (-0.16, -0.14,  22,  14,  18,  14,  -46, 12, -10, 142,  26, -24, -32, 42, 24, 30)
        if t < 0.38:
            k = math.sin((t / 0.38) * math.pi * 0.5)
            cur = [lerp(a, b, k) for a, b in zip(p0, p1)]
        elif t < 0.56:
            u = (t - 0.38) / 0.18
            k = u ** 2.1
            cur = [lerp(a, b, k) for a, b in zip(p1, p2)]
        elif t < 0.72:
            cur = p2
        else:
            u = (t - 0.72) / 0.28
            k = u * u * (3.0 - 2.0 * u)
            cur = [lerp(a, b, k) for a, b in zip(p2, p0)]
        pz, py, sp1x, sp1z, sp2x, sp2z, uaRx, uaRy, faRx, wx, uaLx, faLx, thLx, shLx, thRx, shRx = cur
        set_world_loc(pb["Pelvis"], 0, py, pz)
        set_world_rot(pb["Spine1"], sp1x, 0, sp1z)
        set_world_rot(pb["Spine2"], sp2x, 0, sp2z)
        set_world_rot(pb["Head"], -sp1x * 0.6, 0, -(sp1z + sp2z) * 0.7)
        set_world_rot(pb["UpperArmR"], uaRx, uaRy, -4)
        set_world_rot(pb["ForearmR"], faRx, 0, 4)
        set_world_rot(pb["Weapon"], wx, 0, 2)
        set_world_rot(pb["UpperArmL"], uaLx, -18, 10)
        set_world_rot(pb["ForearmL"], faLx, 0, -10)
        set_world_rot(pb["ThighL"], thLx, -4, 4)
        set_world_rot(pb["ShinL"], shLx, 0, 0)
        set_world_rot(pb["ThighR"], thRx, 4, -4)
        set_world_rot(pb["ShinR"], shRx, 0, 0)

    # 9. DEATH
    def anim_death(pb, t):
        e = min(1.0, t * 1.15)
        e2 = e * e * (3.0 - 2.0 * e)
        set_world_loc(pb["Pelvis"], 0.0, 0.38 * e2, -0.78 * e2)
        set_world_rot(pb["Pelvis"], -84 * e2, 8 * e2, 10 * e2)
        set_world_rot(pb["Spine1"], -12 * e2, 0, 0)
        set_world_rot(pb["Head"], -22 * e2, 10 * e2, 12 * e2)
        set_world_rot(pb["UpperArmL"], -16 * e2, -46 * e2, 26 * e2)
        set_world_rot(pb["UpperArmR"], -14 * e2, 48 * e2, -26 * e2)
        set_world_rot(pb["Weapon"], 44 * e2, 18 * e2, 0)
        set_world_rot(pb["ThighL"], 18 * e2, 0, 10 * e2)
        set_world_rot(pb["ShinL"], 28 * e2, 0, 0)

    bake_nla(arm, "Emerge", 26, anim_emerge, loop=False)
    bake_nla(arm, "Statue", 12, anim_statue, loop=True)
    bake_nla(arm, "Awaken", 22, anim_awaken, loop=False)
    bake_nla(arm, "Idle", 44, anim_idle, loop=True)
    bake_nla(arm, "Walk", 26, anim_walk, loop=True)
    bake_nla(arm, "Run", 20, anim_run, loop=True)
    bake_nla(arm, "Attack", 26, anim_attack, loop=True)
    bake_nla(arm, "Attack2", 28, anim_attack2, loop=True)
    bake_nla(arm, "Death", 30, anim_death, loop=False)

    out_path = os.path.join(MODELS_DIR, "unit_terracotta_warrior.glb")
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    body_obj.select_set(True)
    eyes_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_nla_strips=True,
        export_nla_strips_merged_animation_name='',
        export_force_sampling=True,
        export_skins=True,
    )
    print(f"[EXPORTED] unit_terracotta_warrior.glb: {os.path.getsize(out_path)/1024:.1f} KB")
    return out_path


def render_terracotta_preview(glb_path):
    """Renders 5 key poses: Statue Front, Statue 3/4 Back (topknot!), Awaken (glowing eyes!), Walk March, Halberd Thrust."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items else 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 620
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.14, 0.12, 0.11, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.85

    bpy.ops.object.light_add(type='SUN', location=(5, -7, 9))
    bpy.context.active_object.data.energy = 3.2
    bpy.context.active_object.rotation_euler = (0.65, 0.15, 0.4)

    bpy.ops.mesh.primitive_plane_add(size=32, location=(0, 0, 0))
    gm = bpy.data.materials.new("Floor")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.28, 0.24, 0.20, 1.0)
    bpy.context.active_object.data.materials.append(gm)

    specs = [
        (-5.2, "Statue", 0, 14, False),   # 1. Silent Tomb Statue Front (dark unlit eyes)
        (-2.6, "Statue", 0, 155, False),  # 2. Rear 3/4 (lamellar back plates + Qin topknot!)
        ( 0.0, "Awaken", 18, 22, True),   # 3. Eyes IGNITED gold -> Awakening into guard!
        ( 2.6, "Walk", 8, 36, True),      # 4. Marching Phalanx Stride
        ( 5.2, "Attack", 14, 42, True),   # 5. Bronze Ji Halberd Thrust!
    ]
    for xpos, clip_name, fr, yaw_deg, glow_eyes in specs:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=glb_path)
        added = [o for o in bpy.data.objects if o not in before]
        for o in added:
            if o.parent is None:
                o.location.x = xpos
                o.rotation_euler.z = math.radians(yaw_deg)
            if o.type == 'MESH' and 'Eyes' in o.name and glow_eyes and o.data.materials:
                mat = o.data.materials[0].copy()
                o.data.materials[0] = mat
                bsdf = mat.node_tree.nodes.get("Principled BSDF")
                if bsdf:
                    bsdf.inputs["Base Color"].default_value = (1.0, 0.85, 0.25, 1.0)
                    bsdf.inputs["Emission Color"].default_value = (1.0, 0.65, 0.08, 1.0)
                    bsdf.inputs["Emission Strength"].default_value = 6.0
            if o.type == 'ARMATURE' and o.animation_data:
                for tr in o.animation_data.nla_tracks:
                    for st in tr.strips:
                        if st.action and (st.action.name == clip_name or st.action.name.startswith(clip_name + ".")):
                            o.animation_data.action = st.action
                for tr in list(o.animation_data.nla_tracks):
                    o.animation_data.nla_tracks.remove(tr)
                bpy.context.scene.frame_set(fr)
                bpy.context.view_layer.update()
                deps = bpy.context.evaluated_depsgraph_get()
                for child in list(added):
                    if child.type == 'MESH' and 'Terracotta' in child.name:
                        ev = child.evaluated_get(deps)
                        m_copy = bpy.data.meshes.new_from_object(ev)
                        o_copy = bpy.data.objects.new(f"Freeze_{clip_name}_{fr}_{child.name}", m_copy)
                        o_copy.matrix_world = child.matrix_world.copy()
                        scene.collection.objects.link(o_copy)
        for o in added:
            bpy.data.objects.remove(o, do_unlink=True)

    bpy.ops.object.camera_add(location=(0.0, -14.5, 2.3))
    cam = bpy.context.active_object
    cam.data.lens = 44
    cam.rotation_euler = (math.radians(84), 0, 0)
    scene.camera = cam

    out_png = os.path.join(SCRATCH_DIR, "terracotta_warrior_preview.png")
    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    print(f"[PREVIEW] Rendered Qin Terracotta Warrior -> {out_png}")


if __name__ == "__main__":
    p = build_terracotta_warrior_glb()
    render_terracotta_preview(p)
    print("TERRACOTTA WARRIOR BUILT SUCCESSFULLY!")
