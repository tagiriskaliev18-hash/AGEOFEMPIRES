"""
Builds 3rd Hero: Dragon Rider Shiro on Japanese Dragon Kansai (unit_hero_shiro.glb).

Architecture (Zero-Deformation Native Biped_hip Integration):
- Keeps unit_yumi.glb's real sculpted humanoid archer mesh (Cube.017 -> Shiro_Rider_Body)
  AND its original Biped_hip armature 100% intact (exact bone rolls & vertex skinning!).
- Rigidly shifts all Biped_hip bones & Cube.017 vertices onto Kansai's dorsal saddle
  in Biped_hip local space (scale = 0.45 -> 1 world meter = 2.2222 local units),
  then parents `hip` cleanly under `RiderMount` -> `DragonRoot`.
- Sculpts Kansai_Dragon directly in world meters converted cleanly to armature space:
    * Sweeping swan-curved traditional Japanese Ryu neck & elongated fierce dragon head
    * Prominent cream-gold segmented ventral belly plates wrapping visibly up the flanks
    * 512px procedural overlapping emerald-jade scale albedo + Sobel normal map
    * Lush swept golden dorsal mane, branching Shika-tsuno deer antlers, sinuous whiskers,
      glowing molten-amber dragon eyes with slit pupils, articulated fiery-throat Jaw
    * Smooth 10-ring muscular dragon legs with shoulder/elbow golden flame wisps &
      iconic 3-clawed golden Japanese talons (Sanbon-tsume)
    * Sweeping S-curved upturned tail crowned with a rich flame-gold plume
    * Imperial gold & royal indigo dragon saddle
- Sculpts Shiro_Rider_Regalia skinned directly to Shiro's real intact Biped_hip bones:
    * Samurai Kabuto helmet with layered Shikoro neck guard & golden crescent Kuwa-gata
    * O-Yoroi shoulder Sode armor plates & flowing crimson-gold haori capelet
    * Back quiver bristling with 7 feathered golden arrows
    * Tall authentic asymmetric black-and-gold Japanese Yumi bow + drawn glowing arrow
- Bakes ALL 10 smooth native XYZ animations with continuous graceful serpentine undulation:
    Idle, Walk, Run, Fly, Attack, Attack2, CastSlam, CastDevour, CastSummon, Death.
"""
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix

MODELS_DIR = r"C:\Users\user\Desktop\ageofempires\AGEOFEMPIRES\game\public\assets\models"
YUMI_GLB = os.path.join(MODELS_DIR, "unit_yumi.glb")
OUT_GLB = os.path.join(MODELS_DIR, "unit_hero_shiro.glb")
PREVIEW_PNG = r"C:\Users\user\.gemini\antigravity\brain\cfd49e54-c8d1-47f6-9701-9a5e715ff77e\scratch\hero_shiro_preview.png"

ARM_SCALE = 0.45
INV_S = 1.0 / ARM_SCALE  # Convert world meters -> Biped_hip armature local coordinates


def W(x, y, z):
    """World meters -> Biped_hip armature local Vector."""
    return Vector((x * INV_S, y * INV_S, z * INV_S))


def make_image(name, rgba, is_non_color=False):
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=True)
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    if is_non_color:
        img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img


def make_dragon_scale_textures(size=512):
    """Generates rich overlapping emerald-jade Japanese dragon scale albedo + Sobel normal map."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    u = x / size
    v = y / size

    cols = 18.0
    rows = 22.0
    gv = v * rows
    row_idx = np.floor(gv)
    fv = gv - row_idx

    gu = u * cols + (row_idx % 2.0) * 0.5
    col_idx = np.floor(gu)
    fu = (gu - col_idx) - 0.5

    dist = np.sqrt((fu * 1.95) ** 2 + ((fv - 0.28) * 1.35) ** 2)
    scale_h = np.clip(1.0 - dist * 0.90, 0.0, 1.0)
    rim = np.exp(-((dist - 0.88) / 0.11) ** 2)
    ridge = np.exp(-(fu / 0.15) ** 2) * (1.0 - fv * 0.5) * 0.28

    seed = np.sin(col_idx * 12.9898 + row_idx * 78.233) * 43758.5453
    rand = seed - np.floor(seed)
    height = np.clip(scale_h * 0.78 + ridge + rand * 0.12 - rim * 0.36, 0.0, 1.0)

    # Rich vibrant Japanese Ryu jade-emerald with deep sumi-teal seams & sunlit jade highlights
    r = np.clip(0.05 + height * 0.17 + ridge * 0.22 + rand * 0.04 - rim * 0.05, 0.02, 0.88)
    g = np.clip(0.24 + height * 0.48 + ridge * 0.18 + rand * 0.06 - rim * 0.16, 0.05, 0.94)
    b = np.clip(0.18 + height * 0.28 + (1.0 - height) * 0.08 - rim * 0.12, 0.04, 0.82)
    a = np.ones_like(r)
    albedo = np.stack([r, g, b, a], axis=-1)

    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 4.2
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 4.2
    nz = np.ones_like(gx)
    inv_len = 1.0 / np.sqrt(gx * gx + gy * gy + nz * nz)
    nx = (-gx * inv_len) * 0.5 + 0.5
    ny = (-gy * inv_len) * 0.5 + 0.5
    nz_n = (nz * inv_len) * 0.5 + 0.5
    normal = np.stack([nx, ny, nz_n, a], axis=-1)

    return make_image("Kansai_Scales_Albedo", albedo, False), make_image("Kansai_Scales_Normal", normal, True)


def make_dragon_scale_mat():
    mat = bpy.data.materials.new("Mat_KansaiScales")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    alb_img, nrm_img = make_dragon_scale_textures(512)
    tex_alb = nt.nodes.new("ShaderNodeTexImage")
    tex_alb.image = alb_img
    nt.links.new(tex_alb.outputs["Color"], bsdf.inputs["Base Color"])

    tex_nrm = nt.nodes.new("ShaderNodeTexImage")
    tex_nrm.image = nrm_img
    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 0.9
    nt.links.new(tex_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

    bsdf.inputs["Roughness"].default_value = 0.34
    bsdf.inputs["Metallic"].default_value = 0.24
    bsdf.inputs["Emission Color"].default_value = (0.06, 0.36, 0.24, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 0.08
    return mat


def make_pbr_mat(name, base_rgba, rough=0.38, metal=0.0, emissive=None, em_str=0.0):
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
    if emissive and em_str > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
        bsdf.inputs["Emission Strength"].default_value = em_str
    return mat


def restyle_shiro_body_material(mat):
    """Transforms the real unit_yumi.glb body texture into Shiro's snow-white,
    royal midnight-indigo & imperial gold O-Yoroi samurai archer armor."""
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf:
        return
    tex_node = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image is not None), None)
    if tex_node and tex_node.image:
        img = tex_node.image
        w, h = img.size[0], img.size[1]
        if w > 0 and h > 0:
            px = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
            r, g, b, a = px[:, :, 0], px[:, :, 1], px[:, :, 2], px[:, :, 3]
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

            is_skin = (r > g + 0.05) & (g > b + 0.03) & (lum > 0.30) & (lum < 0.80) & (sat < 0.38)
            is_trim = (sat > 0.24) & (~is_skin)
            is_dark = (lum < 0.34) & (~is_trim) & (~is_skin)

            fold = np.clip(0.56 + lum * 0.64, 0.38, 1.0)
            out_r = np.clip(0.95 * fold, 0, 1)
            out_g = np.clip(0.95 * fold, 0, 1)
            out_b = np.clip(0.98 * fold, 0, 1)

            dark_f = np.clip(0.65 + lum * 1.45, 0.40, 1.0)
            out_r = np.where(is_dark, 0.12 * dark_f, out_r)
            out_g = np.where(is_dark, 0.18 * dark_f, out_g)
            out_b = np.where(is_dark, 0.38 * dark_f, out_b)

            trim_f = np.clip(0.76 + lum * 0.45, 0.52, 1.0)
            out_r = np.where(is_trim, 0.96 * trim_f, out_r)
            out_g = np.where(is_trim, 0.78 * trim_f, out_g)
            out_b = np.where(is_trim, 0.24 * trim_f, out_b)

            out_r = np.where(is_skin, r, out_r)
            out_g = np.where(is_skin, g, out_g)
            out_b = np.where(is_skin, b, out_b)

            new_px = np.stack([out_r, out_g, out_b, a], axis=-1)
            tex_node.image = make_image(img.name + "_ShiroWhiteGold", new_px, False)

    bsdf.inputs["Roughness"].default_value = 0.44
    bsdf.inputs["Metallic"].default_value = 0.22


class SkinnedSculptor:
    """Builds organic meshes directly in world meters, auto-scaled to Biped_hip local space."""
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

    def add_tube(self, rings, mat_idx, u_scale=1.0, v_scale=1.0, cap_start=True, cap_end=True, n_seg=18):
        ring_verts = []
        n_rings = len(rings)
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

            world_up = Vector((0, 0, 1))
            if abs(tang.dot(world_up)) > 0.95:
                world_up = Vector((0, 1, 0))
            side = tang.cross(world_up).normalized()
            up = side.cross(tang).normalized()

            verts = []
            for j in range(n_seg):
                ang = (j / n_seg) * math.tau
                ca = math.cos(ang)
                sa = math.sin(ang)
                if sa < 0:
                    sa_mod = sa * (1.0 - belly_flat)
                else:
                    sa_mod = sa * (1.0 + dorsal_ridge * (sa ** 3))
                pos = c + side * (ca * rx) + up * (sa_mod * rz)
                v = self.bm.verts.new(pos)
                self._set_weights(v, weights)
                verts.append(v)
            ring_verts.append(verts)

        for i in range(n_rings - 1):
            r0 = ring_verts[i]
            r1 = ring_verts[i + 1]
            v0 = (i / max(1, n_rings - 1)) * v_scale
            v1 = ((i + 1) / max(1, n_rings - 1)) * v_scale
            for j in range(n_seg):
                jn = (j + 1) % n_seg
                u0 = (j / n_seg) * u_scale
                u1 = ((j + 1) / n_seg) * u_scale
                try:
                    f = self.bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                    f.material_index = mat_idx
                    f.smooth = True
                    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
                    for loop, uv_co in zip(f.loops, uvs):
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
                    f = self.bm.faces.new((vc, r0[jn], r0[j]))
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
                    f = self.bm.faces.new((vc, re[j], re[jn]))
                    f.material_index = mat_idx
                    f.smooth = True
                except ValueError:
                    pass

    def add_ellipsoid(self, center, radii, rot_euler, mat_idx, weights, segs=12, rings=8):
        c = Vector(center) * self.sf
        r = (radii[0] * self.sf, radii[1] * self.sf, radii[2] * self.sf)
        m = Matrix.Translation(c) @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4()
        m = m @ Matrix.Diagonal((r[0], r[1], r[2], 1.0))
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=m)
        verts = res['verts']
        vset = set(verts)
        for v in verts:
            self._set_weights(v, weights)
        for f in self.bm.faces:
            if all(v in vset for v in f.verts):
                f.material_index = mat_idx
                f.smooth = True
                for loop in f.loops:
                    co = loop.vert.co
                    loop[self.uv].uv = (co.x * 0.25 + 0.5, co.z * 0.25 + 0.5)

    def add_curved_spike(self, pts_radii, mat_idx, weights, segs=8):
        ring_verts = []
        n = len(pts_radii)
        scaled = [(Vector(p) * self.sf, r * self.sf) for p, r in pts_radii]
        for i, (c, rad) in enumerate(scaled):
            if i == 0:
                tang = (scaled[1][0] - c).normalized()
            elif i == n - 1:
                tang = (c - scaled[i - 1][0]).normalized()
            else:
                tang = (scaled[i + 1][0] - scaled[i - 1][0]).normalized()
            if tang.length < 1e-5:
                tang = Vector((0, 0, 1))
            ref = Vector((0, 0, 1)) if abs(tang.z) < 0.92 else Vector((1, 0, 0))
            side = tang.cross(ref).normalized()
            up = side.cross(tang).normalized()
            if rad <= 0.004 * self.sf:
                v = self.bm.verts.new(c)
                self._set_weights(v, weights)
                ring_verts.append([v])
            else:
                vs = []
                for j in range(segs):
                    ang = (j / segs) * math.tau
                    pos = c + side * (math.cos(ang) * rad) + up * (math.sin(ang) * rad)
                    v = self.bm.verts.new(pos)
                    self._set_weights(v, weights)
                    vs.append(v)
                ring_verts.append(vs)

        for i in range(n - 1):
            r0 = ring_verts[i]
            r1 = ring_verts[i + 1]
            if len(r0) == segs and len(r1) == segs:
                for j in range(segs):
                    jn = (j + 1) % segs
                    try:
                        f = self.bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                        f.material_index = mat_idx
                        f.smooth = True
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
                    except ValueError:
                        pass

    def add_box(self, center, dims, rot_euler, mat_idx, weights):
        c = Vector(center) * self.sf
        d = (dims[0] * self.sf, dims[1] * self.sf, dims[2] * self.sf)
        m = Matrix.Translation(c) @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4()
        m = m @ Matrix.Diagonal((d[0], d[1], d[2], 1.0))
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        verts = res['verts']
        vset = set(verts)
        for v in verts:
            self._set_weights(v, weights)
        for f in self.bm.faces:
            if all(v in vset for v in f.verts):
                f.material_index = mat_idx
                f.smooth = False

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


def build_shiro_and_kansai():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import unit_yumi.glb and KEEP Biped_hip + Cube.017 100% intact!
    bpy.ops.import_scene.gltf(filepath=YUMI_GLB)

    arm_obj = bpy.data.objects.get("Biped_hip")
    if not arm_obj:
        raise RuntimeError("Biped_hip missing from unit_yumi.glb")

    shiro_body_obj = None
    for o in list(bpy.data.objects):
        if o.type == 'MESH':
            if o.name.startswith("Cube.017"):
                shiro_body_obj = o
            else:
                bpy.data.objects.remove(o, do_unlink=True)
    if not shiro_body_obj:
        raise RuntimeError("Cube.017 missing from unit_yumi.glb")

    # Clear imported actions & NLA tracks so we bake clean native XYZ clips
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    if arm_obj.animation_data:
        arm_obj.animation_data_clear()

    # Rename BOTH object AND mesh datablock cleanly for WorldRenderer visibility toggling!
    shiro_body_obj.name = "Shiro_Rider_Body"
    shiro_body_obj.data.name = "Shiro_Rider_Body"

    # Restyle Shiro's real body armor texture into Snow-White + Royal Indigo + Imperial Gold!
    for m in shiro_body_obj.data.materials:
        restyle_shiro_body_material(m)

    # Reset all pose transforms to pure rest pose first
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')
    for pb in arm_obj.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (1, 1, 1)

    # 2. Rigidly shift ALL existing Biped_hip bones & Cube.017 vertices up onto Kansai's saddle!
    #    In world meters: Shiro's feet rest around Z = 0.78m, hips at Z = 1.72m, head at Z = 2.38m!
    #    Rigidly translating EVERY edit bone AND mesh vertex by the exact same offset preserves
    #    100.00% of the original skinning, bone rolls, and anatomical proportions!
    RIDER_WORLD_OFFSET = Vector((0.0, 0.14, 0.78))
    RIDER_LOCAL_OFFSET = RIDER_WORLD_OFFSET * INV_S

    for v in shiro_body_obj.data.vertices:
        v.co += RIDER_LOCAL_OFFSET

    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_obj.data.edit_bones
    for b in list(eb):
        b.head += RIDER_LOCAL_OFFSET
        b.tail += RIDER_LOCAL_OFFSET

    # Record world positions of key Shiro human bones AFTER saddle shift for regalia fitting!
    def bone_world_head(bname):
        return eb[bname].head.copy() * ARM_SCALE

    shiro_head_w = bone_world_head("head")
    shiro_chest_w = bone_world_head("chest")
    shiro_handL_w = bone_world_head("hand_L")
    shiro_handR_w = bone_world_head("hand_R")
    shiro_armL_w = bone_world_head("arm_L")
    shiro_armR_w = bone_world_head("arm_R")

    # 3. Add Dragon Kansai's 14-bone serpentine spine + 4 clawed legs + Jaw + RiderMount directly
    #    into the intact Biped_hip armature!
    def add_dbone(name, head_w, tail_w, parent=None, use_connect=False):
        b = eb.new(name)
        b.head = W(*head_w)
        b.tail = W(*tail_w)
        if parent:
            b.parent = eb[parent]
            b.use_connect = use_connect
        return b

    # Sweeping traditional Japanese Ryu S-curve spine (facing -Y, Z up!)
    add_dbone("DragonRoot", (0.0, 0.10, 1.00), (0.0, -0.28, 1.06))
    # Proud swan-like arched neck rising high ahead of Shiro!
    add_dbone("Chest",  (0.0, -0.10, 1.03), (0.0, -0.78, 1.18), "DragonRoot")
    add_dbone("Neck1",  (0.0, -0.78, 1.18), (0.0, -1.16, 1.72), "Chest", True)
    add_dbone("Neck2",  (0.0, -1.16, 1.72), (0.0, -1.58, 2.26), "Neck1", True)
    add_dbone("Head",   (0.0, -1.58, 2.26), (0.0, -2.30, 2.18), "Neck2", True)
    add_dbone("Jaw",    (0.0, -1.75, 2.10), (0.0, -2.26, 2.02), "Head", False)

    # Graceful sinuous serpentine torso & sweeping coiled Japanese dragon tail!
    add_dbone("BodyMid", (0.0, 0.10, 1.00), (0.0, 0.80, 0.94), "DragonRoot")
    add_dbone("Pelvis",  (0.0, 0.80, 0.94), (0.0, 1.44, 0.88), "BodyMid", True)
    add_dbone("Tail1",   (0.0, 1.44, 0.88), (0.0, 2.02, 0.94), "Pelvis", True)
    add_dbone("Tail2",   (0.0, 2.02, 0.94), (0.0, 2.54, 1.24), "Tail1", True)
    add_dbone("Tail3",   (0.0, 2.54, 1.24), (0.0, 2.94, 1.72), "Tail2", True)
    add_dbone("Tail4",   (0.0, 2.94, 1.72), (0.0, 3.36, 2.18), "Tail3", True)

    # 4 Muscular Clawed Dragon Legs (grounded cleanly at Z = 0.0!)
    add_dbone("LegFL_Up", (0.42, -0.58, 0.96), (0.58, -0.52, 0.48), "Chest")
    add_dbone("LegFL_Lo", (0.58, -0.52, 0.48), (0.56, -0.82, 0.06), "LegFL_Up", True)
    add_dbone("LegFR_Up", (-0.42, -0.58, 0.96), (-0.58, -0.52, 0.48), "Chest")
    add_dbone("LegFR_Lo", (-0.58, -0.52, 0.48), (-0.56, -0.82, 0.06), "LegFR_Up", True)

    add_dbone("LegBL_Up", (0.40, 1.08, 0.88), (0.54, 1.14, 0.48), "Pelvis")
    add_dbone("LegBL_Lo", (0.54, 1.14, 0.48), (0.52, 1.00, 0.06), "LegBL_Up", True)
    add_dbone("LegBR_Up", (-0.40, 1.08, 0.88), (-0.54, 1.14, 0.48), "Pelvis")
    add_dbone("LegBR_Lo", (-0.54, 1.14, 0.48), (-0.52, 1.00, 0.06), "LegBR_Up", True)

    # RiderMount -> parent existing Biped_hip `hip` bone cleanly under DragonRoot!
    add_dbone("RiderMount", (0.0, 0.14, 1.10), (0.0, 0.14, 1.50), "DragonRoot")
    eb["hip"].parent = eb["RiderMount"]
    eb["hip"].use_connect = False

    bpy.ops.object.mode_set(mode='OBJECT')

    # 4. Materials
    mat_scales = make_dragon_scale_mat()
    mat_belly = make_pbr_mat("Mat_KansaiBelly", (0.96, 0.87, 0.56, 1.0), rough=0.38, metal=0.22, emissive=(0.95, 0.82, 0.42), em_str=0.06)
    mat_gold = make_pbr_mat("Mat_KansaiGold", (0.97, 0.78, 0.22, 1.0), rough=0.22, metal=0.88, emissive=(1.0, 0.78, 0.25), em_str=0.18)
    mat_mane = make_pbr_mat("Mat_KansaiMane", (0.98, 0.74, 0.18, 1.0), rough=0.34, metal=0.35, emissive=(1.0, 0.66, 0.14), em_str=0.26)
    mat_antler = make_pbr_mat("Mat_KansaiAntler", (0.94, 0.78, 0.36, 1.0), rough=0.28, metal=0.58)
    mat_eye = make_pbr_mat("Mat_KansaiEye", (1.0, 0.78, 0.08, 1.0), rough=0.08, metal=0.0, emissive=(1.0, 0.64, 0.05), em_str=3.8)
    mat_pupil = make_pbr_mat("Mat_KansaiPupil", (0.06, 0.02, 0.01, 1.0), rough=0.10, metal=0.0)
    mat_ivory = make_pbr_mat("Mat_KansaiIvory", (0.98, 0.95, 0.86, 1.0), rough=0.24, metal=0.05)
    mat_throat = make_pbr_mat("Mat_KansaiThroat", (0.72, 0.10, 0.08, 1.0), rough=0.30, metal=0.0, emissive=(0.98, 0.28, 0.06), em_str=1.0)
    mat_saddle_cloth = make_pbr_mat("Mat_SaddleIndigo", (0.10, 0.16, 0.38, 1.0), rough=0.48, metal=0.12)
    mat_crimson = make_pbr_mat("Mat_ShiroCrimson", (0.80, 0.12, 0.14, 1.0), rough=0.44, metal=0.10)
    mat_bow = make_pbr_mat("Mat_YumiBlackLacquer", (0.08, 0.06, 0.07, 1.0), rough=0.22, metal=0.30)
    mat_arrow_glow = make_pbr_mat("Mat_ShiroGoldArrow", (1.0, 0.88, 0.38, 1.0), rough=0.20, metal=0.75, emissive=(1.0, 0.82, 0.28), em_str=1.4)
    mat_kabuto = make_pbr_mat("Mat_ShiroKabutoIndigo", (0.11, 0.17, 0.34, 1.0), rough=0.24, metal=0.70)

    # 5. Sculpt KANSAI THE JAPANESE DRAGON (`Kansai_Dragon`)
    sc = SkinnedSculptor("Kansai_Dragon", INV_S)
    i_scales = sc.add_mat(mat_scales)
    i_belly = sc.add_mat(mat_belly)
    i_gold = sc.add_mat(mat_gold)
    i_mane = sc.add_mat(mat_mane)
    i_antler = sc.add_mat(mat_antler)
    i_eye = sc.add_mat(mat_eye)
    i_pupil = sc.add_mat(mat_pupil)
    i_ivory = sc.add_mat(mat_ivory)
    i_throat = sc.add_mat(mat_throat)
    i_saddle = sc.add_mat(mat_saddle_cloth)
    i_crimson = sc.add_mat(mat_crimson)

    # Dramatic sweeping Japanese Ryu serpentine S-spine!
    spine_rings = [
        # Proud swan-arched dragon neck rising high to Head at (0, -1.58, 2.26)!
        ((0.0, -1.62, 2.24), 0.22, 0.24, [("Head", 0.55), ("Neck2", 0.45)], 0.16, 0.14),
        ((0.0, -1.42, 2.08), 0.24, 0.26, [("Neck2", 0.85), ("Head", 0.15)], 0.16, 0.14),
        ((0.0, -1.24, 1.84), 0.26, 0.28, [("Neck2", 0.55), ("Neck1", 0.45)], 0.16, 0.14),
        ((0.0, -1.04, 1.54), 0.30, 0.32, [("Neck1", 0.78), ("Chest", 0.22)], 0.18, 0.14),
        ((0.0, -0.80, 1.24), 0.37, 0.37, [("Chest", 0.72), ("Neck1", 0.28)], 0.20, 0.12),
        # Powerful muscular dragon shoulders & saddle back
        ((0.0, -0.46, 1.09), 0.44, 0.40, [("Chest", 0.84), ("DragonRoot", 0.16)], 0.20, 0.10),
        ((0.0, -0.08, 1.03), 0.42, 0.38, [("DragonRoot", 0.65), ("Chest", 0.35)], 0.20, 0.08),
        ((0.0,  0.26, 0.99), 0.40, 0.36, [("DragonRoot", 0.55), ("BodyMid", 0.45)], 0.20, 0.08),
        ((0.0,  0.60, 0.95), 0.39, 0.35, [("BodyMid", 0.78), ("Pelvis", 0.22)], 0.18, 0.10),
        # Muscular haunches & sweeping upturned Ryu tail S-coil!
        ((0.0,  0.96, 0.91), 0.40, 0.36, [("Pelvis", 0.75), ("BodyMid", 0.25)], 0.18, 0.10),
        ((0.0,  1.32, 0.88), 0.35, 0.33, [("Pelvis", 0.80), ("Tail1", 0.20)], 0.16, 0.12),
        ((0.0,  1.70, 0.89), 0.29, 0.28, [("Tail1", 0.75), ("Pelvis", 0.25)], 0.14, 0.14),
        ((0.0,  2.04, 0.96), 0.24, 0.24, [("Tail1", 0.45), ("Tail2", 0.55)], 0.12, 0.14),
        ((0.0,  2.36, 1.12), 0.20, 0.20, [("Tail2", 0.80), ("Tail1", 0.20)], 0.10, 0.14),
        ((0.0,  2.64, 1.36), 0.16, 0.16, [("Tail2", 0.35), ("Tail3", 0.65)], 0.08, 0.14),
        ((0.0,  2.88, 1.66), 0.13, 0.13, [("Tail3", 0.75), ("Tail4", 0.25)], 0.06, 0.12),
        ((0.0,  3.12, 1.94), 0.095, 0.095, [("Tail4", 0.80), ("Tail3", 0.20)], 0.05, 0.10),
        ((0.0,  3.36, 2.18), 0.052, 0.052, [("Tail4", 1.0)], 0.04, 0.08),
    ]
    sc.add_tube(spine_rings, i_scales, u_scale=2.2, v_scale=9.0, cap_start=True, cap_end=True)

    # Prominent Sculpted Cream-Gold Segmented Ventral Belly Plates (smooth overlapping dragon scutes!)
    for k in range(len(spine_rings) - 1):
        p0 = Vector(spine_rings[k][0])
        p1 = Vector(spine_rings[k + 1][0])
        mid = (p0 + p1) * 0.5
        rx = (spine_rings[k][1] + spine_rings[k + 1][1]) * 0.41
        rz = (spine_rings[k][2] + spine_rings[k + 1][2]) * 0.50
        seg_len = (p1 - p0).length * 0.68
        w = spine_rings[k][3]
        tang = (p1 - p0).normalized()
        pitch = math.atan2(tang.z, math.hypot(tang.x, tang.y))
        side_v = Vector((1, 0, 0))
        down_n = tang.cross(side_v).normalized()
        if down_n.z > 0:
            down_n = -down_n
        belly_c = mid + down_n * (rz * 0.70)
        sc.add_ellipsoid(belly_c, (rx, seg_len, rz * 0.27), (pitch, 0.0, 0.0), i_belly, w, segs=12, rings=6)

    # Lush Layered Swept Golden Dorsal Mane along neck, spine & tail (sweeping back like flames!)
    for k in range(len(spine_rings) - 1):
        if k in (6, 7):  # Clean saddle area under Shiro
            continue
        p0 = Vector(spine_rings[k][0])
        p1 = Vector(spine_rings[k + 1][0])
        mid = (p0 + p1) * 0.5
        rz = spine_rings[k][2]
        w = spine_rings[k][3]
        tang = (p1 - p0).normalized()
        side_v = Vector((1, 0, 0))
        up_n = side_v.cross(tang).normalized()
        if up_n.z < 0:
            up_n = -up_n
        top_p = mid + up_n * (rz * 0.84)
        mane_len = 0.44 if k < 5 else (0.34 if k < 12 else 0.34)
        base_r = 0.068 if k < 5 else 0.048
        offsets = [0.0] if k >= 5 else [-0.08, 0.0, 0.08]
        for ox in offsets:
            sp = top_p + Vector((ox, 0.0, 0.0))
            br = base_r * (1.0 if ox == 0.0 else 0.72)
            # Swept strongly backward (+Y / along tang) like flowing silk flames!
            sweep = tang * (mane_len * 1.05) + up_n * (mane_len * 0.42)
            pts = [
                (sp, br),
                (sp + sweep * 0.55 + Vector((ox * 0.5, 0, 0)), br * 0.66),
                (sp + sweep * 1.15 + Vector((ox * 1.0, 0, 0)), 0.003),
            ]
            sc.add_curved_spike(pts, i_mane, w, segs=6)

    # Rich Multi-Strand Flaming Golden Tail Plume crowning Tail4!
    tail_tip = Vector((0.0, 3.34, 2.16))
    plume_dirs = [
        (0.0,  0.65, 0.62, 0.085),
        (0.16, 0.56, 0.48, 0.064),
        (-0.16, 0.56, 0.48, 0.064),
        (0.10, 0.44, 0.76, 0.056),
        (-0.10, 0.44, 0.76, 0.056),
        (0.0,  0.72, 0.28, 0.052),
    ]
    for dx, dy, dz, br in plume_dirs:
        sc.add_curved_spike([
            (tail_tip, br),
            (tail_tip + Vector((dx * 0.55, dy * 0.55, dz * 0.50)), br * 0.72),
            (tail_tip + Vector((dx * 1.10, dy * 1.12, dz * 1.05)), 0.003),
        ], i_mane, [("Tail4", 1.0)], segs=7)

    # ---- FIERCE TRADITIONAL JAPANESE RYU HEAD & ARTICULATED JAW ----
    w_head = [("Head", 1.0)]
    w_jaw = [("Jaw", 1.0)]

    head_rings = [
        ((0.0, -1.58, 2.26), 0.25, 0.23, w_head, 0.18, 0.16),
        ((0.0, -1.84, 2.26), 0.28, 0.23, w_head, 0.24, 0.18),
        ((0.0, -2.08, 2.21), 0.20, 0.16, w_head, 0.28, 0.12),
        ((0.0, -2.32, 2.20), 0.19, 0.15, w_head, 0.26, 0.18),
        ((0.0, -2.44, 2.18), 0.12, 0.10, w_head, 0.24, 0.10),
    ]
    sc.add_tube(head_rings, i_scales, u_scale=1.6, v_scale=2.2, cap_start=True, cap_end=True)

    for s in (-1.0, 1.0):
        # Flared Nostril + Ridge
        sc.add_ellipsoid((s * 0.11, -2.30, 2.27), (0.072, 0.082, 0.060), (0.0, 0.0, s * 0.22), i_scales, w_head)
        # Fierce Golden Overhanging Brow Crest
        sc.add_curved_spike([
            (Vector((s * 0.13, -2.04, 2.36)), 0.052),
            (Vector((s * 0.22, -1.86, 2.42)), 0.060),
            (Vector((s * 0.28, -1.64, 2.48)), 0.012),
        ], i_gold, w_head, segs=7)
        # Glowing Amber Eye + Vertical Dragon Slit Pupil
        sc.add_ellipsoid((s * 0.20, -1.92, 2.32), (0.058, 0.078, 0.056), (0.0, 0.0, -s * 0.25), i_eye, w_head)
        sc.add_ellipsoid((s * 0.242, -1.94, 2.32), (0.014, 0.018, 0.044), (0.0, 0.0, -s * 0.25), i_pupil, w_head)
        # Pointed Swept Dragon Ear
        sc.add_curved_spike([
            (Vector((s * 0.24, -1.72, 2.32)), 0.058),
            (Vector((s * 0.35, -1.48, 2.42)), 0.036),
            (Vector((s * 0.42, -1.28, 2.52)), 0.003),
        ], i_scales, w_head, segs=6)

        # Majestic Branching Golden Deer Antlers (Shika-tsuno)!
        antler_base = Vector((s * 0.15, -1.66, 2.44))
        antler_mid = Vector((s * 0.28, -1.32, 2.78))
        antler_tip = Vector((s * 0.36, -0.92, 3.06))
        sc.add_curved_spike([
            (antler_base, 0.050),
            (Vector((s * 0.21, -1.48, 2.62)), 0.040),
            (antler_mid, 0.032),
            (antler_tip, 0.004),
        ], i_antler, w_head, segs=7)
        sc.add_curved_spike([
            (Vector((s * 0.21, -1.48, 2.62)), 0.028),
            (Vector((s * 0.28, -1.56, 2.84)), 0.017),
            (Vector((s * 0.30, -1.58, 2.98)), 0.003),
        ], i_antler, w_head, segs=6)
        sc.add_curved_spike([
            (antler_mid, 0.025),
            (Vector((s * 0.38, -1.18, 2.98)), 0.015),
            (Vector((s * 0.45, -1.10, 3.14)), 0.003),
        ], i_antler, w_head, segs=6)

        # Long Sweeping Sinuous Japanese Dragon Whiskers (Hige)!
        sc.add_curved_spike([
            (Vector((s * 0.16, -2.26, 2.16)), 0.024),
            (Vector((s * 0.46, -2.42, 2.08)), 0.018),
            (Vector((s * 0.78, -2.14, 2.24)), 0.013),
            (Vector((s * 0.94, -1.72, 2.48)), 0.004),
        ], i_gold, w_head, segs=6)

        # Lush Swept Golden Cheek & Crown Mane Ruff!
        for k_m in range(5):
            mz = 2.12 + k_m * 0.085
            my = -1.72 + k_m * 0.035
            sc.add_curved_spike([
                (Vector((s * 0.23, my, mz)), 0.056),
                (Vector((s * 0.38, my + 0.30, mz + 0.05)), 0.038),
                (Vector((s * 0.44, my + 0.66, mz + 0.08)), 0.003),
            ], i_mane, w_head, segs=6)

        # Curved Ivory Upper Fangs
        sc.add_curved_spike([
            (Vector((s * 0.12, -2.26, 2.10)), 0.026),
            (Vector((s * 0.125, -2.29, 1.98)), 0.003),
        ], i_ivory, w_head, segs=6)
        sc.add_curved_spike([
            (Vector((s * 0.13, -2.06, 2.10)), 0.020),
            (Vector((s * 0.13, -2.08, 2.01)), 0.003),
        ], i_ivory, w_head, segs=6)

    # Articulated Lower Jaw + Glowing Fire-Throat + Dragon Goatee Beard
    jaw_rings = [
        ((0.0, -1.74, 2.10), 0.18, 0.095, w_jaw, 0.24, 0.05),
        ((0.0, -2.04, 2.05), 0.15, 0.085, w_jaw, 0.24, 0.05),
        ((0.0, -2.32, 2.04), 0.12, 0.072, w_jaw, 0.20, 0.05),
    ]
    sc.add_tube(jaw_rings, i_scales, u_scale=1.2, v_scale=1.2, cap_start=True, cap_end=True)
    sc.add_ellipsoid((0.0, -2.02, 2.10), (0.11, 0.24, 0.048), (0.08, 0.0, 0.0), i_throat, w_jaw)
    for s in (-1.0, 1.0):
        sc.add_curved_spike([
            (Vector((s * 0.09, -2.25, 2.10)), 0.020),
            (Vector((s * 0.09, -2.27, 2.19)), 0.003),
        ], i_ivory, w_jaw, segs=5)
        sc.add_curved_spike([
            (Vector((s * 0.06, -2.24, 1.98)), 0.036),
            (Vector((s * 0.10, -2.14, 1.80)), 0.022),
            (Vector((s * 0.11, -1.98, 1.66)), 0.003),
        ], i_mane, w_jaw, segs=6)
    sc.add_curved_spike([
        (Vector((0.0, -2.30, 1.98)), 0.040),
        (Vector((0.0, -2.22, 1.76)), 0.024),
        (Vector((0.0, -2.06, 1.60)), 0.003),
    ], i_mane, w_jaw, segs=6)

    # ---- 4 SMOOTH 10-RING MUSCULAR DRAGON LEGS WITH 3-CLAWED TALONS & FLAME WISPS ----
    def build_dragon_leg(s, is_front):
        if is_front:
            b_up, b_lo = ("LegFL_Up", "LegFL_Lo") if s > 0 else ("LegFR_Up", "LegFR_Lo")
            p0 = Vector((s * 0.34, -0.58, 0.96))
            p1 = Vector((s * 0.56, -0.52, 0.50))
            p2 = Vector((s * 0.56, -0.80, 0.10))
            parent_b = "Chest"
            tuft_dir = Vector((s * 0.18, 0.42, 0.16))
        else:
            b_up, b_lo = ("LegBL_Up", "LegBL_Lo") if s > 0 else ("LegBR_Up", "LegBR_Lo")
            p0 = Vector((s * 0.33, 1.08, 0.88))
            p1 = Vector((s * 0.54, 1.14, 0.48))
            p2 = Vector((s * 0.52, 1.00, 0.10))
            parent_b = "Pelvis"
            tuft_dir = Vector((s * 0.18, 0.44, 0.14))

        # Smooth quadratic Bezier-like 9-ring anatomical contour (muscular shoulder -> smooth elbow -> tapering wrist!)
        leg_rings = []
        n_steps = 9
        radii_prof = [0.23, 0.21, 0.175, 0.15, 0.14, 0.128, 0.115, 0.108, 0.125]
        for idx in range(n_steps):
            u = idx / (n_steps - 1)
            pos = ((1 - u) ** 2) * p0 + (2 * (1 - u) * u) * p1 + (u ** 2) * p2
            r = radii_prof[idx]
            if u < 0.22:
                w = [(b_up, 0.72), (parent_b, 0.28)]
            elif u < 0.38:
                w = [(b_up, 0.92), (b_lo, 0.08)]
            elif u < 0.72:
                blend = (u - 0.38) / 0.34
                w = [(b_up, 1.0 - blend), (b_lo, blend)]
            else:
                w = [(b_lo, 1.0)]
            leg_rings.append((pos, r, r * 0.96, w, 0.08, 0.06))
        sc.add_tube(leg_rings, i_scales, u_scale=1.3, v_scale=2.6, cap_start=True, cap_end=True, n_seg=14)

        # Classic Japanese Ryu golden elbow & shoulder flame wisps!
        elbow_p = leg_rings[4][0]
        sc.add_curved_spike([
            (elbow_p + Vector((s * 0.04, 0.05, 0.04)), 0.054),
            (elbow_p + tuft_dir * 0.65, 0.036),
            (elbow_p + tuft_dir * 1.25, 0.003),
        ], i_mane, [(b_up, 0.55), (b_lo, 0.45)], segs=6)
        sc.add_curved_spike([
            (elbow_p + Vector((s * 0.02, 0.04, 0.12)), 0.040),
            (elbow_p + tuft_dir * 0.55 + Vector((0, 0, 0.14)), 0.026),
            (elbow_p + tuft_dir * 1.05 + Vector((0, 0, 0.24)), 0.003),
        ], i_mane, [(b_up, 0.75), (b_lo, 0.25)], segs=6)

        # Broad Clawed Paw + 3 Large Curved Golden Japanese Dragon Talons (Sanbon-tsume) at Z = 0.0!
        paw_c = p2 + Vector((0.0, -0.06, -0.04))
        sc.add_ellipsoid(paw_c, (0.155, 0.18, 0.072), (0.0, 0.0, 0.0), i_scales, [(b_lo, 1.0)], segs=10, rings=6)
        for ang_deg in (-32.0, 0.0, 32.0):
            rad = math.radians(ang_deg)
            dx = math.sin(rad)
            dy = -math.cos(rad)
            base = paw_c + Vector((dx * 0.12, dy * 0.14, 0.015))
            mid = base + Vector((dx * 0.13, dy * 0.14, 0.025))
            tip = base + Vector((dx * 0.21, dy * 0.23, -0.060))
            sc.add_curved_spike([(base, 0.038), (mid, 0.026), (tip, 0.003)], i_gold, [(b_lo, 1.0)], segs=6)
        sc.add_curved_spike([
            (paw_c + Vector((-s * 0.05, 0.14, 0.015)), 0.030),
            (paw_c + Vector((-s * 0.08, 0.27, -0.045)), 0.003),
        ], i_gold, [(b_lo, 1.0)], segs=5)

    for s in (1.0, -1.0):
        build_dragon_leg(s, True)
        build_dragon_leg(s, False)

    # ---- IMPERIAL GOLD & INDIGO DRAGON SADDLE (part of Kansai_Dragon) ----
    w_sad = [("DragonRoot", 0.7), ("BodyMid", 0.3)]
    sc.add_ellipsoid((0.0, 0.14, 1.18), (0.44, 0.45, 0.22), (0.0, 0.0, 0.0), i_saddle, w_sad, segs=14, rings=8)
    sc.add_ellipsoid((0.0, -0.18, 1.38), (0.28, 0.09, 0.14), (0.25, 0.0, 0.0), i_gold, w_sad, segs=12, rings=6)
    sc.add_ellipsoid((0.0,  0.46, 1.36), (0.28, 0.09, 0.14), (-0.25, 0.0, 0.0), i_gold, w_sad, segs=12, rings=6)
    for s in (-1.0, 1.0):
        sc.add_box((s * 0.45, 0.14, 1.02), (0.05, 0.38, 0.26), (0.0, s * 0.18, 0.0), i_crimson, w_sad)
        sc.add_box((s * 0.46, 0.14, 0.90), (0.06, 0.40, 0.04), (0.0, s * 0.18, 0.0), i_gold, w_sad)

    kansai_obj = sc.build_object(arm_obj)

    # 6. Sculpt SHIRO RIDER REGALIA (`Shiro_Rider_Regalia`) attached to Shiro's intact Biped_hip bones!
    sr = SkinnedSculptor("Shiro_Rider_Regalia", INV_S)
    r_kabuto = sr.add_mat(mat_kabuto)
    r_gold = sr.add_mat(mat_gold)
    r_crimson = sr.add_mat(mat_crimson)
    r_bow = sr.add_mat(mat_bow)
    r_arrow = sr.add_mat(mat_arrow_glow)
    r_ivory = sr.add_mat(mat_ivory)

    w_s_head = [("head", 1.0)]
    w_s_chest = [("chest", 1.0)]
    w_s_handL = [("hand_L", 1.0)]
    w_s_handR = [("hand_R", 1.0)]

    # Samurai Kabuto Helmet + Layered Shikoro Neck Guard + Imperial Gold Crescent Kuwa-gata!
    helm_c = shiro_head_w + Vector((0.0, 0.01, 0.19))
    sr.add_ellipsoid(helm_c, (0.165, 0.18, 0.135), (0.0, 0.0, 0.0), r_kabuto, w_s_head, segs=14, rings=8)
    sr.add_ellipsoid(helm_c + Vector((0.0, -0.11, -0.045)), (0.145, 0.11, 0.022), (0.28, 0.0, 0.0), r_gold, w_s_head, segs=12, rings=5)
    for tier in range(3):
        tz = helm_c.z - 0.055 - tier * 0.048
        sr.add_ellipsoid((helm_c.x, helm_c.y + 0.055, tz), (0.18 + tier * 0.028, 0.16 + tier * 0.022, 0.026), (-0.12, 0.0, 0.0), r_kabuto if tier < 2 else r_gold, w_s_head, segs=12, rings=5)

    crest_base = helm_c + Vector((0.0, -0.165, 0.04))
    sr.add_ellipsoid(crest_base, (0.045, 0.025, 0.045), (0.0, 0.0, 0.0), r_gold, w_s_head, segs=8, rings=6)
    for s in (-1.0, 1.0):
        sr.add_curved_spike([
            (crest_base + Vector((s * 0.02, 0.0, 0.01)), 0.026),
            (crest_base + Vector((s * 0.13, -0.02, 0.12)), 0.022),
            (crest_base + Vector((s * 0.21, -0.03, 0.28)), 0.004),
        ], r_gold, w_s_head, segs=6)

    # Ornate Samurai O-Yoroi Shoulder Sode Armor Plates
    for s, bn, pos in ((1.0, "arm_L", shiro_armL_w), (-1.0, "arm_R", shiro_armR_w)):
        sr.add_box(pos + Vector((s * 0.08, 0.0, 0.02)), (0.05, 0.20, 0.24), (0.0, s * 0.22, 0.0), r_kabuto, [(bn, 1.0)])
        sr.add_box(pos + Vector((s * 0.09, 0.0, 0.11)), (0.055, 0.21, 0.04), (0.0, s * 0.22, 0.0), r_gold, [(bn, 1.0)])
        sr.add_box(pos + Vector((s * 0.09, 0.0, -0.08)), (0.055, 0.21, 0.04), (0.0, s * 0.22, 0.0), r_crimson, [(bn, 1.0)])

    # Flowing Crimson-Gold Back Capelet + Quiver Bristling with 6 Feathered Golden Arrows!
    sr.add_box(shiro_chest_w + Vector((0.0, 0.20, -0.04)), (0.28, 0.05, 0.40), (0.16, 0.0, 0.0), r_crimson, w_s_chest)
    sr.add_box(shiro_chest_w + Vector((0.0, 0.21, -0.22)), (0.29, 0.055, 0.05), (0.16, 0.0, 0.0), r_gold, w_s_chest)
    quiv_c = shiro_chest_w + Vector((-0.11, 0.18, 0.16))
    sr.add_box(quiv_c, (0.11, 0.09, 0.38), (0.18, -0.28, 0.0), r_bow, w_s_chest)
    sr.add_box(quiv_c + Vector((-0.05, 0.04, 0.18)), (0.125, 0.105, 0.04), (0.18, -0.28, 0.0), r_gold, w_s_chest)
    for ai in range(6):
        ox = (ai % 3 - 1) * 0.028
        oy = (ai // 3 - 0.5) * 0.026
        a_base = quiv_c + Vector((-0.06 + ox, 0.03 + oy, 0.16))
        a_tip = a_base + Vector((-0.09, 0.05, 0.24))
        sr.add_curved_spike([(a_base, 0.008), (a_tip, 0.008)], r_gold, w_s_chest, segs=5)
        sr.add_ellipsoid(a_tip, (0.022, 0.008, 0.045), (0.15, -0.32, 0.0), r_ivory, w_s_chest, segs=6, rings=4)

    # Tall Authentic Japanese Asymmetric Yumi Bow + Nocked Golden Arrow (skinned cleanly to hand_L!)
    bow_grip = shiro_handL_w + Vector((0.02, -0.04, 0.0))
    bow_pts = [
        (bow_grip + Vector((0.0,  0.14, -0.56)), 0.013),
        (bow_grip + Vector((0.0, -0.02, -0.32)), 0.019),
        (bow_grip + Vector((0.0, -0.04,  0.00)), 0.023),
        (bow_grip + Vector((0.0, -0.02,  0.42)), 0.020),
        (bow_grip + Vector((0.0,  0.10,  0.76)), 0.016),
        (bow_grip + Vector((0.0,  0.22,  0.96)), 0.011),
    ]
    sr.add_curved_spike(bow_pts, r_bow, w_s_handL, segs=7)
    sr.add_ellipsoid(bow_grip + Vector((0.0, -0.04, 0.0)), (0.027, 0.027, 0.075), (0, 0, 0), r_gold, w_s_handL, segs=8, rings=5)
    sr.add_curved_spike([
        (bow_pts[0][0], 0.0045),
        (bow_grip + Vector((0.0, 0.22, 0.05)), 0.0045),
        (bow_pts[-1][0], 0.0045),
    ], r_ivory, w_s_handL, segs=5)

    # Glowing Golden-Tipped Arrow nocked squarely on the Yumi bow, always aiming cleanly forward!
    arr_tail = bow_grip + Vector((0.02,  0.24, 0.05))
    arr_head = bow_grip + Vector((0.02, -0.58, 0.05))
    sr.add_curved_spike([(arr_tail, 0.009), (arr_head, 0.009)], r_gold, w_s_handL, segs=5)
    sr.add_curved_spike([(arr_head, 0.028), (arr_head + Vector((0.0, -0.11, 0.0)), 0.002)], r_arrow, w_s_handL, segs=6)
    sr.add_ellipsoid(arr_tail + Vector((0.0, -0.06, 0.0)), (0.024, 0.065, 0.009), (0, 0, 0), r_ivory, w_s_handL, segs=6, rings=4)

    shiro_regalia_obj = sr.build_object(arm_obj)

    # 7. BAKE ALL 10 NATIVE XYZ SKELETAL ANIMATIONS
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

    def pose_shiro_archer(aim_up_deg=0.0, draw_t=0.0, sway_z=0.0):
        """Uses unit_yumi.glb's verified native Biped_hip local axes for authentic Japanese archery!"""
        # Legs straddle Kansai's back cleanly on both sides of the saddle!
        set_rot("thigh_L", -12.0, -10.0, -26.0)
        set_rot("leg_L",    34.0,   0.0,   0.0)
        set_rot("thigh_R", -12.0,  10.0,  26.0)
        set_rot("leg_R",    34.0,   0.0,   0.0)

        # Upright samurai torso turned slightly for bow aim, zero slouch!
        set_rot("hip",    -4.0,  -8.0 * draw_t,  sway_z * 0.4)
        set_rot("spine",   6.0,  -6.0 * draw_t,  0.0)
        set_rot("chest",   6.0 - aim_up_deg * 0.35, -8.0 * draw_t, -4.0 + sway_z * 0.5)
        set_rot("head",  -10.0 - aim_up_deg * 0.30, 14.0 * draw_t,  0.0)

        # Calibrated from unit_yumi.glb's native Idle -> Attack bow draw keyframes!
        # Left bow arm lifted proudly forward aiming the tall Yumi bow & golden arrow!
        set_rot("arm_L",     -34.0 - 16.0 * draw_t - aim_up_deg * 0.65, -24.0 - 20.0 * draw_t, -6.0 + 10.0 * draw_t)
        set_rot("forearm_L", -26.0 - 12.0 * draw_t,                     -10.0,                 -22.0)
        set_rot("hand_L",     18.0 +  8.0 * draw_t,                      -8.0,                  -4.0)

        set_rot("arm_R",     -34.0 - 18.0 * draw_t - aim_up_deg * 0.55, -24.0 + 28.0 * draw_t,  32.0 + 36.0 * draw_t)
        set_rot("forearm_R", -44.0 -  6.0 * draw_t,                      10.0,                  36.0)
        set_rot("hand_R",     10.0 - 24.0 * draw_t,                      14.0 + 30.0 * draw_t,  18.0 - 20.0 * draw_t)

    keyed_bones = [
        "DragonRoot", "Chest", "Neck1", "Neck2", "Head", "Jaw",
        "BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4",
        "LegFL_Up", "LegFL_Lo", "LegFR_Up", "LegFR_Lo",
        "LegBL_Up", "LegBL_Lo", "LegBR_Up", "LegBR_Lo",
        "RiderMount",
        "hip", "spine", "chest", "head",
        "arm_L", "forearm_L", "hand_L",
        "arm_R", "forearm_R", "hand_R",
        "thigh_L", "leg_L", "thigh_R", "leg_R",
    ]

    def key_all(frame):
        for bn in keyed_bones:
            pb = arm_obj.pose.bones.get(bn)
            if pb:
                pb.keyframe_insert(data_path="rotation_euler", frame=frame)
                if bn in ("DragonRoot", "RiderMount"):
                    pb.keyframe_insert(data_path="location", frame=frame)

    def make_clip(name, n_frames, pose_fn):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        for f in range(n_frames + 1):
            t = f / float(n_frames)
            reset_pose()
            pose_fn(t)
            key_all(f + 1)
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, act)
        strip.action_frame_start = 1
        strip.action_frame_end = n_frames + 1
        return act

    # --- 1. IDLE: Standing dragon with hypnotic continuous serpentine S-wave undulation! ---
    def anim_idle(t):
        ph = t * math.tau
        set_loc_w("DragonRoot", math.sin(ph) * 0.04, 0.0, math.sin(ph) * 0.05)
        set_rot("DragonRoot", math.sin(ph) * 2.0, 0.0, math.sin(ph) * 5.0)
        set_rot("Chest", math.sin(ph - 0.5) * 3.0, 0.0, math.sin(ph - 0.5) * 8.5)
        set_rot("Neck1", math.sin(ph - 1.1) * 5.0, 0.0, math.sin(ph - 1.1) * 12.0)
        set_rot("Neck2", math.sin(ph - 1.7) * 5.5, 0.0, math.sin(ph - 1.7) * 11.0)
        set_rot("Head",  math.sin(ph - 2.2) * 4.0, 0.0, -math.sin(ph - 1.4) * 13.0)
        set_rot("Jaw", 6.0 + math.sin(ph) * 4.0, 0.0, 0.0)

        set_rot("BodyMid", math.sin(ph + 0.6) * 2.5, 0.0, math.sin(ph + 0.6) * 9.5)
        set_rot("Pelvis",  math.sin(ph + 1.2) * 2.5, 0.0, math.sin(ph + 1.2) * 10.5)
        set_rot("Tail1",   math.sin(ph + 1.8) * 5.5, 0.0, math.sin(ph + 1.8) * 18.0)
        set_rot("Tail2",   math.sin(ph + 2.5) * 7.0, 0.0, math.sin(ph + 2.5) * 22.0)
        set_rot("Tail3",   math.sin(ph + 3.2) * 8.5, 0.0, math.sin(ph + 3.2) * 25.0)
        set_rot("Tail4",   math.sin(ph + 3.9) * 10.5, 0.0, math.sin(ph + 3.9) * 28.0)

        set_rot("LegFL_Up", math.sin(ph) * 3.0, 0.0, 0.0)
        set_rot("LegFR_Up", -math.sin(ph) * 3.0, 0.0, 0.0)
        set_rot("LegBL_Up", -math.sin(ph) * 3.0, 0.0, 0.0)
        set_rot("LegBR_Up", math.sin(ph) * 3.0, 0.0, 0.0)

        pose_shiro_archer(aim_up_deg=math.sin(ph) * 3.0, draw_t=0.20 + 0.08 * math.sin(ph), sway_z=-math.sin(ph) * 4.0)

    # --- 2. WALK: Graceful 4-legged dragon walk + strong serpentine S-slither! ---
    def anim_walk(t):
        ph = t * math.tau
        s = math.sin(ph)
        c = math.cos(ph)
        set_loc_w("DragonRoot", s * 0.08, 0.0, abs(s) * 0.06 - 0.02)
        set_rot("DragonRoot", math.cos(ph * 2) * 2.5, s * 3.5, s * 8.5)
        set_rot("Chest", -4.0 + math.sin(ph - 0.6) * 3.5, 0.0, math.sin(ph - 0.6) * 14.0)
        set_rot("Neck1", 6.0 + math.sin(ph - 1.2) * 5.0, 0.0, math.sin(ph - 1.2) * 17.0)
        set_rot("Neck2", -4.0 + math.sin(ph - 1.8) * 5.0, 0.0, math.sin(ph - 1.8) * 15.0)
        set_rot("Head",  math.sin(ph - 2.3) * 4.0, 0.0, -math.sin(ph - 1.2) * 17.0)
        set_rot("Jaw", 9.0 + abs(s) * 5.0, 0.0, 0.0)

        set_rot("BodyMid", math.sin(ph + 0.6) * 3.0, 0.0, math.sin(ph + 0.6) * 15.0)
        set_rot("Pelvis",  math.sin(ph + 1.2) * 3.0, 0.0, math.sin(ph + 1.2) * 16.0)
        set_rot("Tail1",   math.sin(ph + 1.8) * 6.5, 0.0, math.sin(ph + 1.8) * 24.0)
        set_rot("Tail2",   math.sin(ph + 2.5) * 8.0, 0.0, math.sin(ph + 2.5) * 28.0)
        set_rot("Tail3",   math.sin(ph + 3.2) * 9.5, 0.0, math.sin(ph + 3.2) * 30.0)
        set_rot("Tail4",   math.sin(ph + 3.9) * 11.5, 0.0, math.sin(ph + 3.9) * 32.0)

        set_rot("LegFL_Up", s * 28.0, 0.0, 0.0)
        set_rot("LegFL_Lo", max(0.0, -c) * 32.0 - 8.0, 0.0, 0.0)
        set_rot("LegBR_Up", s * 26.0, 0.0, 0.0)
        set_rot("LegBR_Lo", max(0.0, -c) * 28.0 - 6.0, 0.0, 0.0)

        set_rot("LegFR_Up", -s * 28.0, 0.0, 0.0)
        set_rot("LegFR_Lo", max(0.0, c) * 32.0 - 8.0, 0.0, 0.0)
        set_rot("LegBL_Up", -s * 26.0, 0.0, 0.0)
        set_rot("LegBL_Lo", max(0.0, c) * 28.0 - 6.0, 0.0, 0.0)

        pose_shiro_archer(aim_up_deg=0.0, draw_t=0.26, sway_z=-s * 6.0)

    # --- 3. RUN: Swift prowling ground sprint with deep fluid coil! ---
    def anim_run(t):
        ph = t * math.tau
        s = math.sin(ph)
        c = math.cos(ph)
        set_loc_w("DragonRoot", s * 0.11, 0.0, abs(s) * 0.10 - 0.03)
        set_rot("DragonRoot", -5.0 + c * 4.0, s * 5.0, s * 11.0)
        set_rot("Chest", -8.0 + math.sin(ph - 0.5) * 5.0, 0.0, math.sin(ph - 0.5) * 17.0)
        set_rot("Neck1", 12.0 + math.sin(ph - 1.1) * 6.0, 0.0, math.sin(ph - 1.1) * 19.0)
        set_rot("Neck2", -8.0 + math.sin(ph - 1.7) * 6.0, 0.0, math.sin(ph - 1.7) * 17.0)
        set_rot("Head",  4.0, 0.0, -math.sin(ph - 1.1) * 19.0)
        set_rot("Jaw", 15.0 + abs(s) * 7.0, 0.0, 0.0)

        set_rot("BodyMid", math.sin(ph + 0.6) * 4.5, 0.0, math.sin(ph + 0.6) * 17.0)
        set_rot("Pelvis",  math.sin(ph + 1.2) * 4.5, 0.0, math.sin(ph + 1.2) * 19.0)
        set_rot("Tail1",   math.sin(ph + 1.8) * 8.0, 0.0, math.sin(ph + 1.8) * 28.0)
        set_rot("Tail2",   math.sin(ph + 2.5) * 9.5, 0.0, math.sin(ph + 2.5) * 32.0)
        set_rot("Tail3",   math.sin(ph + 3.2) * 11.5, 0.0, math.sin(ph + 3.2) * 36.0)
        set_rot("Tail4",   math.sin(ph + 3.9) * 13.5, 0.0, math.sin(ph + 3.9) * 38.0)

        set_rot("LegFL_Up", s * 38.0, 0.0, 0.0)
        set_rot("LegFL_Lo", max(0.0, -c) * 42.0 - 10.0, 0.0, 0.0)
        set_rot("LegBR_Up", s * 36.0, 0.0, 0.0)
        set_rot("LegBR_Lo", max(0.0, -c) * 38.0 - 8.0, 0.0, 0.0)

        set_rot("LegFR_Up", -s * 38.0, 0.0, 0.0)
        set_rot("LegFR_Lo", max(0.0, c) * 42.0 - 10.0, 0.0, 0.0)
        set_rot("LegBL_Up", -s * 36.0, 0.0, 0.0)
        set_rot("LegBL_Lo", max(0.0, c) * 38.0 - 8.0, 0.0, 0.0)

        pose_shiro_archer(aim_up_deg=-4.0, draw_t=0.32, sway_z=-s * 8.0)

    # --- 4. FLY: Iconic Japanese Sky Dragon soaring & coiling in full 3D sine waves! ---
    def anim_fly(t):
        ph = t * math.tau
        set_loc_w("DragonRoot", math.sin(ph) * 0.16, 0.0, 0.45 + math.sin(ph * 2.0) * 0.14)
        set_rot("DragonRoot", -8.0 + math.sin(ph) * 9.0, math.sin(ph) * 10.0, math.sin(ph) * 14.0)
        set_rot("Chest",  math.sin(ph - 0.6) * 11.0, 0.0, math.sin(ph - 0.6) * 19.0)
        set_rot("Neck1",  12.0 + math.sin(ph - 1.2) * 13.0, 0.0, math.sin(ph - 1.2) * 21.0)
        set_rot("Neck2", -10.0 + math.sin(ph - 1.8) * 12.0, 0.0, math.sin(ph - 1.8) * 19.0)
        set_rot("Head",   4.0 + math.sin(ph - 2.4) * 8.0, 0.0, -math.sin(ph - 1.3) * 21.0)
        set_rot("Jaw", 16.0 + math.sin(ph) * 6.0, 0.0, 0.0)

        set_rot("BodyMid", math.sin(ph + 0.6) * 12.0, 0.0, math.sin(ph + 0.6) * 21.0)
        set_rot("Pelvis",  math.sin(ph + 1.2) * 14.0, 0.0, math.sin(ph + 1.2) * 23.0)
        set_rot("Tail1",   math.sin(ph + 1.8) * 18.0, 0.0, math.sin(ph + 1.8) * 29.0)
        set_rot("Tail2",   math.sin(ph + 2.5) * 20.0, 0.0, math.sin(ph + 2.5) * 33.0)
        set_rot("Tail3",   math.sin(ph + 3.2) * 22.0, 0.0, math.sin(ph + 3.2) * 37.0)
        set_rot("Tail4",   math.sin(ph + 3.9) * 24.0, 0.0, math.sin(ph + 3.9) * 39.0)

        set_rot("LegFL_Up", -52.0 + math.sin(ph) * 8.0, 0.0, 14.0)
        set_rot("LegFL_Lo",  66.0 + math.sin(ph) * 6.0, 0.0, 0.0)
        set_rot("LegFR_Up", -52.0 - math.sin(ph) * 8.0, 0.0, -14.0)
        set_rot("LegFR_Lo",  66.0 - math.sin(ph) * 6.0, 0.0, 0.0)
        set_rot("LegBL_Up", -58.0 - math.sin(ph) * 8.0, 0.0, 14.0)
        set_rot("LegBL_Lo",  62.0, 0.0, 0.0)
        set_rot("LegBR_Up", -58.0 + math.sin(ph) * 8.0, 0.0, -14.0)
        set_rot("LegBR_Lo",  62.0, 0.0, 0.0)

        pose_shiro_archer(aim_up_deg=-6.0, draw_t=0.40, sway_z=-math.sin(ph) * 9.0)

    # --- 5. ATTACK: Dragon Fierce Bite + Shiro Simultaneous Bow Draw & Release! ---
    def anim_attack_bite(t):
        if t < 0.34:
            k = math.sin((t / 0.34) * math.pi * 0.5)
            neck_p = -22.0 * k
            lunge_y = 0.20 * k
            jaw_a = 44.0 * k
            draw_t = k
        elif t < 0.58:
            k = (t - 0.34) / 0.24
            neck_p = -22.0 + 62.0 * k
            lunge_y = 0.20 - 0.58 * k
            jaw_a = 44.0 * (1.0 - min(1.0, k * 1.4)) + 4.0
            draw_t = max(0.0, 1.0 - k * 2.5)
        else:
            k = (t - 0.58) / 0.42
            neck_p = 40.0 * (1.0 - k)
            lunge_y = -0.38 * (1.0 - k)
            jaw_a = 4.0 + 4.0 * k
            draw_t = 0.15 * k

        set_loc_w("DragonRoot", 0.0, lunge_y * 0.45, 0.0)
        set_rot("Chest", neck_p * 0.35, 0.0, math.sin(t * math.tau) * 8.0)
        set_rot("Neck1", neck_p * 0.75, 0.0, math.sin(t * math.tau) * 10.0)
        set_rot("Neck2", neck_p * 0.55, 0.0, -math.sin(t * math.tau) * 8.0)
        set_rot("Head", -neck_p * 0.35, 0.0, 0.0)
        set_rot("Jaw", jaw_a, 0.0, 0.0)

        set_rot("BodyMid", -neck_p * 0.18, 0.0, math.sin(t * math.tau + 1.0) * 12.0)
        set_rot("Tail1", 0.0, 0.0, math.sin(t * math.tau + 1.8) * 20.0)
        set_rot("Tail2", 0.0, 0.0, math.sin(t * math.tau + 2.5) * 26.0)
        set_rot("Tail3", 0.0, 0.0, math.sin(t * math.tau + 3.2) * 28.0)
        set_rot("Tail4", 0.0, 0.0, math.sin(t * math.tau + 3.9) * 30.0)

        pose_shiro_archer(aim_up_deg=0.0, draw_t=draw_t, sway_z=0.0)

    # --- 6. ATTACK2: Dragon Rearing Front Claw Slash + Shiro Bow Shot! ---
    def anim_attack_claw(t):
        s = math.sin(t * math.pi)
        slash = math.sin(t * math.tau)
        set_loc_w("DragonRoot", 0.0, -0.15 * s, 0.16 * s)
        set_rot("DragonRoot", -14.0 * s, 0.0, slash * 10.0)
        set_rot("Chest", -16.0 * s, 0.0, slash * 14.0)
        set_rot("Neck1", 10.0 * s, 0.0, -slash * 12.0)
        set_rot("Neck2", 8.0 * s, 0.0, 0.0)
        set_rot("Jaw", 28.0 * s, 0.0, 0.0)

        set_rot("LegFL_Up", 56.0 * max(0.0, slash) + 22.0 * s, 0.0, -26.0 * slash)
        set_rot("LegFL_Lo", -32.0 * s, 0.0, 0.0)
        set_rot("LegFR_Up", 56.0 * max(0.0, -slash) + 22.0 * s, 0.0, -26.0 * slash)
        set_rot("LegFR_Lo", -32.0 * s, 0.0, 0.0)

        set_rot("Tail1", 10.0 * s, 0.0, math.sin(t * math.tau + 1.5) * 22.0)
        set_rot("Tail2", 12.0 * s, 0.0, math.sin(t * math.tau + 2.2) * 28.0)
        set_rot("Tail3", 0.0, 0.0, math.sin(t * math.tau + 2.9) * 30.0)
        set_rot("Tail4", 0.0, 0.0, math.sin(t * math.tau + 3.6) * 32.0)

        draw_t = max(0.0, math.sin(t * math.pi * 1.4)) if t < 0.55 else 0.0
        pose_shiro_archer(aim_up_deg=0.0, draw_t=draw_t, sway_z=-slash * 7.0)

    # --- 7. CASTSLAM (Skill [2] Directed Fireball): Deep inhale -> Roaring Fireball Spit! ---
    def anim_cast_fireball(t):
        if t < 0.36:
            k = math.sin((t / 0.36) * math.pi * 0.5)
            set_loc_w("DragonRoot", 0.0, 0.24 * k, 0.12 * k)
            set_rot("Chest", -18.0 * k, 0.0, 0.0)
            set_rot("Neck1", -28.0 * k, 0.0, 0.0)
            set_rot("Neck2", -20.0 * k, 0.0, 0.0)
            set_rot("Head", -14.0 * k, 0.0, 0.0)
            set_rot("Jaw", 18.0 * k, 0.0, 0.0)
        elif t < 0.65:
            k = (t - 0.36) / 0.29
            set_loc_w("DragonRoot", 0.0, 0.24 - 0.56 * k, 0.12 * (1.0 - k))
            set_rot("Chest", -18.0 + 36.0 * k, 0.0, 0.0)
            set_rot("Neck1", -28.0 + 62.0 * k, 0.0, 0.0)
            set_rot("Neck2", -20.0 + 38.0 * k, 0.0, 0.0)
            set_rot("Head", -14.0 + 18.0 * k, 0.0, 0.0)
            set_rot("Jaw", 18.0 + 38.0 * math.sin(k * math.pi), 0.0, 0.0)
        else:
            k = (t - 0.65) / 0.35
            inv = 1.0 - k
            set_loc_w("DragonRoot", 0.0, -0.32 * inv, 0.0)
            set_rot("Chest", 18.0 * inv, 0.0, 0.0)
            set_rot("Neck1", 34.0 * inv, 0.0, 0.0)
            set_rot("Neck2", 18.0 * inv, 0.0, 0.0)
            set_rot("Jaw", 12.0 * inv, 0.0, 0.0)

        set_rot("Tail1", 0.0, 0.0, math.sin(t * math.tau) * 22.0)
        set_rot("Tail2", 0.0, 0.0, math.sin(t * math.tau + 1.0) * 28.0)
        set_rot("Tail3", 0.0, 0.0, math.sin(t * math.tau + 2.0) * 32.0)
        pose_shiro_archer(aim_up_deg=0.0, draw_t=0.15, sway_z=0.0)

    # --- 8. CASTDEVOUR (Skill [3] Hail of Arrows): Shiro aims Yumi bow SKYWARD & looses volley! ---
    def anim_cast_arrows(t):
        s = math.sin(t * math.pi)
        draw_t = math.sin((t / 0.55) * math.pi * 0.5) if t < 0.55 else max(0.0, 1.0 - (t - 0.55) * 4.0)
        set_loc_w("DragonRoot", 0.0, 0.0, 0.06 * s)
        set_rot("Neck1", -12.0 * s, 0.0, math.sin(t * math.tau) * 14.0)
        set_rot("Neck2", 8.0 * s, 0.0, -math.sin(t * math.tau) * 12.0)
        set_rot("Jaw", 22.0 * s, 0.0, 0.0)
        set_rot("Tail1", 0.0, 0.0, math.sin(t * math.tau + 1.0) * 22.0)
        set_rot("Tail2", 0.0, 0.0, math.sin(t * math.tau + 2.0) * 28.0)

        set_loc_w("RiderMount", 0.0, 0.0, 0.14 * s)
        pose_shiro_archer(aim_up_deg=44.0 * s, draw_t=draw_t, sway_z=0.0)

    # --- 9. CASTSUMMON (Skill [1] Takeoff / Ult [4] Separation): Majestic Skyward Dragon Roar! ---
    def anim_cast_roar(t):
        s = math.sin(t * math.pi)
        set_loc_w("DragonRoot", 0.0, 0.0, 0.55 * s)
        set_rot("DragonRoot", -20.0 * s, 0.0, math.sin(t * math.tau) * 12.0)
        set_rot("Chest", -18.0 * s, 0.0, math.sin(t * math.tau) * 16.0)
        set_rot("Neck1", -24.0 * s, 0.0, -math.sin(t * math.tau) * 14.0)
        set_rot("Neck2", -18.0 * s, 0.0, 0.0)
        set_rot("Head", -12.0 * s, 0.0, 0.0)
        set_rot("Jaw", 48.0 * s, 0.0, 0.0)
        set_rot("LegFL_Up", -38.0 * s, 0.0, 14.0 * s)
        set_rot("LegFR_Up", -38.0 * s, 0.0, -14.0 * s)
        set_rot("Tail1", 18.0 * s, 0.0, math.sin(t * math.tau + 1.2) * 24.0)
        set_rot("Tail2", 22.0 * s, 0.0, math.sin(t * math.tau + 2.2) * 32.0)
        set_rot("Tail3", 24.0 * s, 0.0, math.sin(t * math.tau + 3.0) * 34.0)
        pose_shiro_archer(aim_up_deg=14.0 * s, draw_t=0.45 * s, sway_z=0.0)

    # --- 10. DEATH ---
    def anim_death(t):
        k = math.sin(t * math.pi * 0.5)
        set_loc_w("DragonRoot", 0.0, 0.0, -0.62 * k)
        set_rot("DragonRoot", 10.0 * k, 18.0 * k, 0.0)
        set_rot("Chest", 18.0 * k, 0.0, 16.0 * k)
        set_rot("Neck1", 28.0 * k, 0.0, 22.0 * k)
        set_rot("Neck2", 26.0 * k, 0.0, 18.0 * k)
        set_rot("Head", 16.0 * k, 0.0, 0.0)
        set_rot("Jaw", 12.0 * k, 0.0, 0.0)
        set_rot("Tail1", -12.0 * k, 0.0, -24.0 * k)
        set_rot("Tail2", -14.0 * k, 0.0, -28.0 * k)
        set_rot("LegFL_Up", -40.0 * k, 0.0, 35.0 * k)
        set_rot("LegFR_Up", -40.0 * k, 0.0, -35.0 * k)
        pose_shiro_archer(aim_up_deg=-24.0 * k, draw_t=0.0, sway_z=0.0)

    make_clip("Idle", 48, anim_idle)
    make_clip("Walk", 36, anim_walk)
    make_clip("Run", 24, anim_run)
    make_clip("Fly", 36, anim_fly)
    make_clip("Attack", 24, anim_attack_bite)
    make_clip("Attack2", 24, anim_attack_claw)
    make_clip("CastSlam", 28, anim_cast_fireball)
    make_clip("CastDevour", 28, anim_cast_arrows)
    make_clip("CastSummon", 28, anim_cast_roar)
    make_clip("Death", 30, anim_death)

    arm_obj.animation_data.action = bpy.data.actions["Idle"]
    bpy.context.scene.frame_set(12)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Export GLB!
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
        export_image_format='AUTO',
    )
    print(f"EXPORTED {OUT_GLB} ({os.path.getsize(OUT_GLB) / 1024:.1f} KB)")

    # 8. Render crisp 3/4 Studio Preview PNG for immediate visual critique!
    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 900
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.09, 0.11, 0.16, 1.0)
        bg.inputs[1].default_value = 0.88

    key_d = bpy.data.lights.new("KeySun", type='SUN')
    key_d.energy = 3.8
    key_d.color = (1.0, 0.94, 0.84)
    key_o = bpy.data.objects.new("KeySun", key_d)
    bpy.context.collection.objects.link(key_o)
    key_o.rotation_euler = (math.radians(46), math.radians(15), math.radians(-38))

    rim_d = bpy.data.lights.new("RimLight", type='AREA')
    rim_d.energy = 340.0
    rim_d.color = (0.35, 0.88, 0.96)
    rim_d.size = 4.0
    rim_o = bpy.data.objects.new("RimLight", rim_d)
    bpy.context.collection.objects.link(rim_o)
    rim_o.location = (-3.6, 4.2, 3.8)
    rim_o.rotation_euler = (math.radians(55), 0, math.radians(145))

    cam_d = bpy.data.cameras.new("PreviewCam")
    cam_d.lens = 42.0
    cam_o = bpy.data.objects.new("PreviewCam", cam_d)
    bpy.context.collection.objects.link(cam_o)
    cam_o.location = (4.8, -4.6, 2.85)
    direction = Vector((0.0, 0.15, 1.48)) - cam_o.location
    cam_o.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam_o

    bpy.context.scene.frame_set(12)
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED PREVIEW {PREVIEW_PNG}")


if __name__ == "__main__":
    build_shiro_and_kansai()
