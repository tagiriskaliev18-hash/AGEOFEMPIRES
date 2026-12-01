"""
Builds a REALISTIC, TERRIFYING HORROR DEMON ONIJUTSU (unit_hero_onijutsu.glb)
on top of the REAL sculpted anatomical Samurai Warlord physique (unit_daimyo.glb)
fused with a custom nightmarish Demon Skull/Jaw, massive gnarled Ram-Oni Horns,
layered Samurai O-Yoroi Bone-Iron Armor, exposed glowing magma-scarred chest,
huge 4-clawed Demon Hands, jagged dorsal spine-bones, and a colossal molten-spiked Kanabo!

Why Hybrid Real-Anatomy + Bespoke Sculpted Demon Head/Claws/Horns?
- Zero "clay spheres / bowling ball shoulders / stick legs" look!
- 100% realistic heroic-monstrous proportions & cloth/armor drapes from the real Daimyo mesh,
  transformed into charred abyssal obsidian-crimson demon flesh & cracked hell-forged O-Yoroi,
  crowned with a truly nightmarish, terrifying sculpted fanged Demon Skull & gaping articulated Jaw!
- Keeps exact ForearmL / Head / Jaw bone hooks for physical grab-lift-chomp Devour [3]!
"""
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix

MODELS_DIR = r"C:\Users\user\Desktop\ageofempires\AGEOFEMPIRES\game\public\assets\models"
DAIMYO_GLB = os.path.join(MODELS_DIR, "unit_daimyo.glb")
OUT_GLB = os.path.join(MODELS_DIR, "unit_hero_onijutsu.glb")
PREVIEW_PNG = r"C:\Users\user\.gemini\antigravity\brain\cfd49e54-c8d1-47f6-9701-9a5e715ff77e\scratch\hero_onijutsu_preview.png"

ARM_SCALE = 0.45
INV_S = 1.0 / ARM_SCALE


def make_image(name, rgba, is_non_color=False):
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=True)
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    if is_non_color:
        img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img


def transform_to_hell_demon_armor(mat):
    """Repaints real sculpted Samurai Warlord armor into abyssal charred obsidian,
    dried-blood crimson plates, and burning molten-gold hellfire cracks — preserving 100% of
    real cloth folds, lamellar scales, and anatomical muscle shading!"""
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

            # Real organic hell-cracks etched across armor/flesh
            yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
            u, v = xx / max(1, w), yy / max(1, h)
            crack = np.exp(-((np.abs(np.sin(u * 22.0 + np.cos(v * 19.0) * 1.6))) / 0.032) ** 2) * (lum < 0.42)

            is_accent = (sat > 0.20) & (r > b + 0.05)
            is_bright = (lum > 0.48) & (~is_accent)

            shade = np.clip(0.35 + lum * 0.85, 0.18, 1.0)
            # Default: blackened obsidian-iron charred warlord armor
            out_r = np.clip(0.11 * shade + crack * 0.85, 0, 1)
            out_g = np.clip(0.06 * shade + crack * 0.22, 0, 1)
            out_b = np.clip(0.07 * shade + crack * 0.03, 0, 1)

            # Exposed flesh/cloth areas -> deep scarred blood-crimson demon hide
            out_r = np.where(is_bright, np.clip(0.38 * shade + crack * 0.55, 0, 1), out_r)
            out_g = np.where(is_bright, np.clip(0.07 * shade + crack * 0.16, 0, 1), out_g)
            out_b = np.where(is_bright, np.clip(0.06 * shade, 0, 1), out_b)

            # Trim / lacing -> dark burnished volcanic blood-gold
            out_r = np.where(is_accent, np.clip(0.76 * shade, 0, 1), out_r)
            out_g = np.where(is_accent, np.clip(0.26 * shade, 0, 1), out_g)
            out_b = np.where(is_accent, np.clip(0.06 * shade, 0, 1), out_b)

            new_alb = make_image(img.name + "_HellDemonAlb", np.stack([out_r, out_g, out_b, a], axis=-1), False)
            tex_node.image = new_alb

            # Subtle molten fissure emission map
            em_r = np.clip(crack * 1.0 + np.where(is_accent, 0.25, 0.0), 0, 1)
            em_g = np.clip(crack * 0.28 + np.where(is_accent, 0.06, 0.0), 0, 1)
            em_b = np.clip(crack * 0.03, 0, 1)
            em_img = make_image(img.name + "_HellDemonEm", np.stack([em_r, em_g, em_b, a], axis=-1), False)
            em_node = nt.nodes.new("ShaderNodeTexImage")
            em_node.image = em_img
            nt.links.new(em_node.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = 1.45

    bsdf.inputs["Roughness"].default_value = 0.54
    bsdf.inputs["Metallic"].default_value = 0.42


def make_pbr_mat(name, base_rgba, rough=0.45, metal=0.1, emissive=None, em_str=0.0):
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


class HybridDemonSculptor:
    """Sculpts sharp terrifying organic demon head, jagged horns, bone spikes, claws & Kanabo
    in world meters, auto-scaled cleanly into Biped_hip local coordinates."""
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

    def add_ellipsoid(self, center, radii, rot_euler, mat_idx, weights, segs=14, rings=10):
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

    def add_curved_spike(self, pts_radii, mat_idx, weights, segs=8, ridged=False):
        ring_verts = []
        n = len(pts_radii)
        sc_pts = [(Vector(p) * self.sf, r * self.sf) for p, r in pts_radii]
        for i, (c, rad) in enumerate(sc_pts):
            if i == 0:
                tang = (sc_pts[1][0] - c).normalized()
            elif i == n - 1:
                tang = (c - sc_pts[i - 1][0]).normalized()
            else:
                tang = (sc_pts[i + 1][0] - sc_pts[i - 1][0]).normalized()
            if tang.length < 1e-5:
                tang = Vector((0, 0, 1))
            ref = Vector((0, 0, 1)) if abs(tang.z) < 0.92 else Vector((1, 0, 0))
            side = tang.cross(ref).normalized()
            up = side.cross(tang).normalized()
            if rad <= 0.004 * self.sf:
                v = self.bm.verts.new(c)
                self._w(v, weights)
                ring_verts.append([v])
            else:
                rm = rad * (1.0 + (0.14 if (ridged and i % 2 == 1) else 0.0))
                vs = []
                for j in range(segs):
                    ang = (j / segs) * math.tau
                    pos = c + side * (math.cos(ang) * rm) + up * (math.sin(ang) * rm)
                    v = self.bm.verts.new(pos)
                    self._w(v, weights)
                    vs.append(v)
                ring_verts.append(vs)

        for i in range(n - 1):
            r0, r1 = ring_verts[i], ring_verts[i + 1]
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

    def add_plate(self, center, dims, rot_euler, mat_idx, weights):
        c = Vector(center) * self.sf
        d = (dims[0] * self.sf, dims[1] * self.sf, dims[2] * self.sf)
        m = Matrix.Translation(c) @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4()
        m = m @ Matrix.Diagonal((d[0], d[1], d[2], 1.0))
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        vset = set(res['verts'])
        for v in res['verts']:
            self._w(v, weights)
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


def build_realistic_horror_onijutsu():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import REAL anatomical Daimyo Warlord (unit_daimyo.glb) for true realistic warrior proportions!
    bpy.ops.import_scene.gltf(filepath=DAIMYO_GLB)
    arm_obj = bpy.data.objects.get("Biped_hip")
    if not arm_obj:
        raise RuntimeError("Biped_hip missing from unit_daimyo.glb")

    body_obj = None
    oni_mask_obj = None
    for o in list(bpy.data.objects):
        if o.type == 'MESH':
            if o.name.startswith("Cube.021"):
                body_obj = o
            else:
                # Remove old helmet, banners, sword, mask, icosphere so our sculpted Demon Skull & Jaw shine cleanly!
                bpy.data.objects.remove(o, do_unlink=True)

    if not body_obj:
        raise RuntimeError("Cube.021 missing from unit_daimyo.glb")

    # Clear imported actions & NLA tracks
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    if arm_obj.animation_data:
        arm_obj.animation_data_clear()

    # Make Onijutsu broader, heavier, taller and more imposing across chest & shoulders!
    for v in body_obj.data.vertices:
        # Subtle hulking upper-body muscular wideness above waist (z > 2.2 in local Biped space)
        if v.co.z > 2.2:
            t = min(1.0, (v.co.z - 2.2) / 1.4)
            v.co.x *= 1.0 + 0.18 * t
            v.co.y *= 1.0 + 0.14 * t
        else:
            v.co.x *= 1.06

    # Repaint real sculpted armor into charred abyssal obsidian & glowing molten-crack demon plates!
    for m in body_obj.data.materials:
        transform_to_hell_demon_armor(m)

    # Keep & upscale the real 1,316-vertex sculpted Japanese Oni War Mask as a horrifying demonic visage!
    if oni_mask_obj:
        for m in oni_mask_obj.data.materials:
            if not m or not m.use_nodes:
                continue
            bsdf = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if not bsdf:
                continue
            if "OniTengu" in m.name:
                bsdf.inputs["Base Color"].default_value = (0.34, 0.03, 0.03, 1.0)
                bsdf.inputs["Roughness"].default_value = 0.42
                bsdf.inputs["Metallic"].default_value = 0.25
                bsdf.inputs["Emission Color"].default_value = (0.85, 0.12, 0.02, 1.0)
                bsdf.inputs["Emission Strength"].default_value = 0.28
            elif "Gold" in m.name:
                bsdf.inputs["Base Color"].default_value = (1.0, 0.65, 0.08, 1.0)
                bsdf.inputs["Emission Color"].default_value = (1.0, 0.42, 0.04, 1.0)
                bsdf.inputs["Emission Strength"].default_value = 3.2
            elif "Ivory" in m.name:
                bsdf.inputs["Base Color"].default_value = (0.95, 0.90, 0.78, 1.0)
            else:
                bsdf.inputs["Base Color"].default_value = (0.04, 0.02, 0.02, 1.0)

    # Reset pose & add Jaw + ForearmL/Head alias bones so Devour [3] works with 100% accuracy!
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_obj.data.edit_bones

    def bw(name):
        return eb[name].head.copy() * ARM_SCALE

    head_w = bw("head")
    chest_w = bw("chest")
    spine_w = bw("spine1")
    armL_w = bw("arm_L")
    armR_w = bw("arm_R")
    handL_w = bw("hand_L")
    handR_w = bw("hand_R")
    forearmL_w = bw("forearm_L")

    # Add dedicated articulated `Jaw` bone under `head` + `ForearmL` helper under `hand_L` for WorldRenderer Devour tracking!
    jaw_b = eb.new("Jaw")
    jaw_b.head = (head_w + Vector((0.0, -0.04, 0.02))) * INV_S
    jaw_b.tail = (head_w + Vector((0.0, -0.22, -0.02))) * INV_S
    jaw_b.parent = eb["head"]
    jaw_b.use_connect = False

    # Alias bone `ForearmL` right in Demon's left clawed palm so WorldRenderer Devour grab locks onto his hand!
    grab_b = eb.new("ForearmL")
    grab_b.head = handL_w * INV_S
    grab_b.tail = (handL_w + Vector((0.0, -0.18, 0.0))) * INV_S
    grab_b.parent = eb["hand_L"]
    grab_b.use_connect = False

    bpy.ops.object.mode_set(mode='OBJECT')

    # Parent Daimyo_OniWarMask cleanly to head bone if present & enlarge slightly for fierce demon proportions
    if oni_mask_obj:
        oni_mask_obj.parent = arm_obj
        oni_mask_obj.parent_type = 'BONE'
        oni_mask_obj.parent_bone = 'head'
        # Scale slightly bigger and pull slightly forward over face
        oni_mask_obj.scale = (1.18, 1.18, 1.18)

    # 2. Sculpt TERRIFYING HORROR DEMON OVERLAYS (`Hero_Onijutsu_Horror`):
    #    - Craggy dark-crimson demon skull cranium + gaping fanged Lower Jaw (`Jaw` bone!)
    #    - 4 blazing predatory hell-eyes + colossal gnarled curved Ram-Oni Horns!
    #    - Wild blazing hellfire mane + jagged bone-spines erupting from back!
    #    - Layered jagged obsidian & glowing crimson-gold Samurai O-Yoroi Sode shoulder plates (NO bowling balls!)
    #    - Massive 4-clawed Demon Hands (`hand_L`, `hand_R`)
    #    - Colossal spiked volcanic-obsidian Kanabo warclub (`hand_R`)!
    mat_demon_flesh = make_pbr_mat("Mat_OniCharredSkin", (0.28, 0.035, 0.035, 1.0), rough=0.62, metal=0.05, emissive=(0.55, 0.06, 0.02), em_str=0.18)
    mat_obsidian = make_pbr_mat("Mat_OniObsidianPlate", (0.06, 0.05, 0.06, 1.0), rough=0.34, metal=0.74)
    mat_ruby = make_pbr_mat("Mat_OniRubyTrim", (0.48, 0.04, 0.05, 1.0), rough=0.32, metal=0.58, emissive=(0.65, 0.06, 0.02), em_str=0.28)
    mat_gold = make_pbr_mat("Mat_OniHellGold", (0.98, 0.68, 0.14, 1.0), rough=0.24, metal=0.86, emissive=(1.0, 0.45, 0.06), em_str=0.45)
    mat_horn = make_pbr_mat("Mat_OniBoneHorn", (0.14, 0.11, 0.09, 1.0), rough=0.48, metal=0.10)
    mat_fang = make_pbr_mat("Mat_OniIvoryFang", (0.94, 0.88, 0.76, 1.0), rough=0.24, metal=0.05)
    mat_eye = make_pbr_mat("Mat_OniMoltenEye", (1.0, 0.78, 0.08, 1.0), rough=0.06, metal=0.0, emissive=(1.0, 0.38, 0.02), em_str=5.5)
    mat_lava = make_pbr_mat("Mat_OniHellLava", (1.0, 0.30, 0.03, 1.0), rough=0.22, metal=0.0, emissive=(1.0, 0.25, 0.02), em_str=4.2)
    mat_mane = make_pbr_mat("Mat_OniAshMane", (0.08, 0.025, 0.025, 1.0), rough=0.68, metal=0.04, emissive=(0.82, 0.14, 0.02), em_str=0.42)

    sc = HybridDemonSculptor("Hero_Onijutsu_Horror", INV_S)
    m_skin = sc.add_mat(mat_demon_flesh)
    m_obs = sc.add_mat(mat_obsidian)
    m_ruby = sc.add_mat(mat_ruby)
    m_gold = sc.add_mat(mat_gold)
    m_horn = sc.add_mat(mat_horn)
    m_fang = sc.add_mat(mat_fang)
    m_eye = sc.add_mat(mat_eye)
    m_lava = sc.add_mat(mat_lava)
    m_mane = sc.add_mat(mat_mane)

    w_head = [("head", 1.0)]
    w_jaw = [("Jaw", 1.0)]
    w_chest = [("chest", 1.0)]
    w_spine = [("spine1", 1.0)]
    w_handL = [("hand_L", 1.0)]
    w_handR = [("hand_R", 1.0)]

    # --- A. NIGHTMARISH DEMON SKULL, HELM CROWN, 4 BLAZING EYES, COLOSSAL HORNS & ARTICULATED FANGED JAW ---
    hc = head_w + Vector((0.0, 0.0, 0.14))
    # Craggy blackened-crimson demon skull enclosing original human head cleanly
    sc.add_ellipsoid(hc, (0.175, 0.195, 0.175), (0.06, 0, 0), m_skin, w_head, segs=16, rings=10)
    # Jagged Obsidian-Ruby Demon Kabuto Crown Plate fused into skull!
    sc.add_ellipsoid(hc + Vector((0.0, 0.02, 0.085)), (0.185, 0.20, 0.115), (-0.08, 0, 0), m_obs, w_head, segs=14, rings=8)
    # Layered Shikoro spiked samurai neck guard behind skull
    for ti in range(3):
        sc.add_ellipsoid(hc + Vector((0.0, 0.075, -0.02 - ti * 0.05)), (0.195 + ti * 0.032, 0.16 + ti * 0.02, 0.028), (-0.14, 0, 0), m_obs if ti < 2 else m_ruby, w_head, segs=12, rings=5)

    # Glowing molten hell-throat inside gaping jaws!
    sc.add_ellipsoid(hc + Vector((0.0, -0.15, -0.08)), (0.09, 0.11, 0.065), (0, 0, 0), m_lava, w_head, segs=10, rings=6)

    for s in (-1.0, 1.0):
        # Heavy furious overhanging bony brow ridge
        sc.add_curved_spike([
            (hc + Vector((s * 0.03, -0.20, 0.04)), 0.036),
            (hc + Vector((s * 0.13, -0.18, 0.08)), 0.044),
            (hc + Vector((s * 0.20, -0.08, 0.10)), 0.016),
        ], m_skin, w_head, segs=7)
        # 4 BURNING PREDATORY HELL-EYES (2 fierce slit eyes + 2 upper temple eyes!)
        sc.add_ellipsoid(hc + Vector((s * 0.082, -0.192, 0.01)), (0.036, 0.024, 0.020), (0, s * 0.26, -s * 0.18), m_eye, w_head, segs=10, rings=6)
        sc.add_ellipsoid(hc + Vector((s * 0.052, -0.188, 0.085)), (0.020, 0.018, 0.014), (0, s * 0.35, 0), m_eye, w_head, segs=8, rings=5)
        # Long razor-pointed demon ears
        sc.add_curved_spike([
            (hc + Vector((s * 0.17, -0.02, 0.02)), 0.038),
            (hc + Vector((s * 0.31,  0.08, 0.10)), 0.022),
            (hc + Vector((s * 0.40,  0.16, 0.17)), 0.003),
        ], m_skin, w_head, segs=6)

        # COLOSSAL GNARLED RIDGED CURVED ONI DEMON HORNS sweeping dramatically wide & forward!
        sc.add_curved_spike([
            (hc + Vector((s * 0.11, -0.08, 0.14)), 0.068),
            (hc + Vector((s * 0.25, -0.03, 0.29)), 0.056),
            (hc + Vector((s * 0.38, -0.08, 0.48)), 0.040),
            (hc + Vector((s * 0.40, -0.24, 0.66)), 0.024),
            (hc + Vector((s * 0.32, -0.36, 0.78)), 0.003),
        ], m_horn, w_head, segs=9, ridged=True)
        # Secondary rear temple horns!
        sc.add_curved_spike([
            (hc + Vector((s * 0.15,  0.02, 0.10)), 0.036),
            (hc + Vector((s * 0.30,  0.14, 0.22)), 0.024),
            (hc + Vector((s * 0.42,  0.22, 0.35)), 0.003),
        ], m_horn, w_head, segs=7, ridged=True)

        # Razor-sharp Curved Upper Demon Fangs!
        for fx, fy, flen, frad in ((0.085, -0.21, 0.085, 0.018), (0.045, -0.23, 0.055, 0.013), (0.018, -0.24, 0.045, 0.011)):
            fb = hc + Vector((s * fx, fy, -0.055))
            sc.add_curved_spike([(fb, frad), (fb + Vector((0, -0.01, -flen)), 0.002)], m_fang, w_head, segs=6)

    # Wild Billowing Hellfire-Charred Demon Mane sweeping off back of head!
    for mi in range(7):
        ang = (mi - 3) * 0.28
        sx = math.sin(ang) * 0.16
        sy = 0.12 + math.cos(ang) * 0.05
        sz = 0.08 - abs(mi - 3) * 0.03
        sc.add_curved_spike([
            (hc + Vector((sx, sy, sz)), 0.055),
            (hc + Vector((sx * 1.6, sy + 0.22, sz + 0.04)), 0.042),
            (hc + Vector((sx * 2.1, sy + 0.44, sz - 0.18)), 0.004),
        ], m_mane, [("head", 0.65), ("chest", 0.35)], segs=6)

    # Articulated Monstrous Lower Jaw (`Jaw` bone!) with Huge Upward Curved Oni Tusks!
    jc = hc + Vector((0.0, -0.15, -0.135))
    sc.add_ellipsoid(jc, (0.125, 0.135, 0.058), (-0.12, 0, 0), m_skin, w_jaw, segs=12, rings=7)
    sc.add_ellipsoid(jc + Vector((0.0, -0.02, 0.025)), (0.062, 0.10, 0.026), (0, 0, 0), m_lava, w_jaw, segs=8, rings=5)
    for s in (-1.0, 1.0):
        # Iconic huge upward Oni tusks!
        sc.add_curved_spike([
            (jc + Vector((s * 0.085, -0.07, 0.01)), 0.020),
            (jc + Vector((s * 0.105, -0.11, 0.095)), 0.012),
            (jc + Vector((s * 0.095, -0.10, 0.155)), 0.002),
        ], m_fang, w_jaw, segs=6)
        for fx, fy, flen in ((0.045, -0.08, 0.044), (0.018, -0.09, 0.038)):
            fb = jc + Vector((s * fx, fy, 0.02))
            sc.add_curved_spike([(fb, 0.011), (fb + Vector((0, -0.01, flen)), 0.002)], m_fang, w_jaw, segs=5)

    # --- B. LAYERED JAGGED SAMURAI O-YOROI DEMON PAULDRONS (FLAT LAYERED PLATES — ZERO BALLS!) ---
    for s, bn, pos in ((1.0, "arm_L", armL_w), (-1.0, "arm_R", armR_w)):
        for tier in range(3):
            tz = 0.08 - tier * 0.085
            tx = s * (0.11 + tier * 0.022)
            sc.add_plate(pos + Vector((tx, 0.0, tz)), (0.055, 0.25 - tier * 0.015, 0.095), (0.0, s * (0.28 + tier * 0.06), 0.0), m_obs if tier != 1 else m_ruby, [(bn, 1.0)])
            sc.add_plate(pos + Vector((tx + s * 0.012, 0.0, tz - 0.038)), (0.058, 0.26 - tier * 0.015, 0.018), (0.0, s * (0.28 + tier * 0.06), 0.0), m_gold, [(bn, 1.0)])
        # Fierce curved black-bone demon shoulder horn jutting upward from top plate!
        sb = pos + Vector((s * 0.10, -0.02, 0.12))
        sc.add_curved_spike([
            (sb, 0.042),
            (sb + Vector((s * 0.14, -0.04, 0.18)), 0.026),
            (sb + Vector((s * 0.22, -0.06, 0.34)), 0.003),
        ], m_horn, [(bn, 1.0)], segs=7, ridged=True)

    # --- C. MOLTEN CHEST HEART SCAR, SKULL-BEAD NECKLACE & JAGGED DORSAL BONE SPINES ---
    sc.add_ellipsoid(chest_w + Vector((0.0, -0.21, 0.10)), (0.085, 0.045, 0.12), (0, 0, 0), m_lava, w_chest, segs=10, rings=7)
    # Heavy demon prayer-skull necklace across upper chest
    for bi in range(7):
        t = (bi / 6.0) - 0.5
        bx = t * 0.44
        by = -0.20 - (0.25 - t * t) * 0.14
        bz = 0.22 - (0.25 - t * t) * 0.42
        sc.add_ellipsoid(chest_w + Vector((bx, by, bz)), (0.042, 0.042, 0.048), (0, 0, 0), m_fang if bi % 2 == 0 else m_gold, w_chest, segs=8, rings=6)

    # Jagged Black-Bone Dorsal Spines erupting from Demon's back!
    for k_sp, (sz, slen, srad) in enumerate([(0.24, 0.36, 0.048), (0.06, 0.42, 0.054), (-0.12, 0.34, 0.044)]):
        bp = chest_w + Vector((0.0, 0.19, sz))
        sc.add_curved_spike([
            (bp, srad),
            (bp + Vector((0.0, slen * 0.55, slen * 0.35)), srad * 0.6),
            (bp + Vector((0.0, slen, slen * 0.65)), 0.003),
        ], m_horn, w_chest if k_sp < 2 else w_spine, segs=7, ridged=True)
        for s in (-1.0, 1.0):
            if k_sp < 2:
                sp = bp + Vector((s * 0.16, -0.02, 0.0))
                sc.add_curved_spike([
                    (sp, srad * 0.72),
                    (sp + Vector((s * 0.22, slen * 0.55, slen * 0.48)), 0.003),
                ], m_horn, w_chest, segs=6, ridged=True)

    # Tattered Crimson-Black Demon War Cape hanging behind shoulders
    sc.add_plate(chest_w + Vector((0.0, 0.21, -0.18)), (0.48, 0.03, 0.68), (0.14, 0, 0), m_ruby, w_chest)
    sc.add_plate(chest_w + Vector((0.0, 0.25, -0.50)), (0.50, 0.035, 0.07), (0.14, 0, 0), m_gold, w_chest)

    # --- D. HUGE 4-CLAWED MONSTROUS DEMON HANDS (Left Hand = Devour Claw!) ---
    for s, bn, hpos in ((1.0, "hand_L", handL_w), (-1.0, "hand_R", handR_w)):
        sc.add_ellipsoid(hpos + Vector((0, -0.02, -0.04)), (0.078, 0.078, 0.078), (0, 0, 0), m_skin, [(bn, 1.0)], segs=10, rings=6)
        for ox in (-0.055, -0.018, 0.018, 0.055):
            cb = hpos + Vector((s * ox, -0.05, -0.07))
            cm = cb + Vector((s * ox * 0.4, -0.06, -0.08))
            ct = cm + Vector((-s * 0.02, -0.02, -0.08))
            sc.add_curved_spike([(cb, 0.020), (cm, 0.014), (ct, 0.002)], m_horn, [(bn, 1.0)], segs=6)

    # --- E. COLOSSAL VOLCANIC OBSIDIAN KANABO WARCLUB IN RIGHT HAND (`hand_R`) ---
    grip = handR_w + Vector((0.0, -0.04, -0.04))
    sc.add_curved_spike([
        (grip + Vector((0,  0.42, -0.04)), 0.040),
        (grip + Vector((0,  0.00,  0.00)), 0.038),
        (grip + Vector((0, -0.45,  0.08)), 0.064),
        (grip + Vector((0, -1.05,  0.18)), 0.115),
        (grip + Vector((0, -1.55,  0.28)), 0.145),
        (grip + Vector((0, -1.72,  0.31)), 0.060),
    ], m_obs, w_handR, segs=10)
    # Molten rings & brutal iron-gold spikes along Kanabo head!
    for kf in (0.36, 0.64, 0.88):
        cp = grip + Vector((0, -0.45 - kf * 1.15, 0.08 + kf * 0.21))
        rk = 0.075 + kf * 0.075
        sc.add_ellipsoid(cp, (rk * 1.06, 0.036, rk * 1.06), (0.18, 0, 0), m_lava, w_handR, segs=10, rings=5)
        for si in range(6):
            sa = (si / 6.0) * math.tau + kf * 1.1
            sd = Vector((math.cos(sa), 0.0, math.sin(sa)))
            sc.add_curved_spike([(cp + sd * rk, 0.025), (cp + sd * (rk + 0.11), 0.003)], m_gold, w_handR, segs=5)

    horror_obj = sc.build_object(arm_obj)

    # 3. BAKE ALL 9 FLUID NATIVE XYZ ANIMATIONS ON INTACT BIPED_HIP!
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

    def reset():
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

    def key_all(f):
        for bn in keyed_bones:
            pb = arm_obj.pose.bones.get(bn)
            if pb:
                pb.keyframe_insert(data_path="rotation_euler", frame=f)
                if bn == "hip":
                    pb.keyframe_insert(data_path="location", frame=f)

    def make_clip(name, n_frames, fn):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        for f in range(n_frames + 1):
            reset()
            fn(f / float(n_frames))
            key_all(f + 1)
        tr = arm_obj.animation_data.nla_tracks.new()
        tr.name = name
        st = tr.strips.new(name, 1, act)
        st.action_frame_start = 1
        st.action_frame_end = n_frames + 1

    # 1. IDLE: Heavy menacing demon breathing & snarling fanged jaw!
    def anim_idle(t):
        ph = t * math.tau
        b = math.sin(ph)
        loc_w("hip", 0, 0, b * 0.03)
        rot("spine", 6 + b * 3, 0, 0)
        rot("chest", 6 + b * 4, 0, math.sin(ph * 0.5) * 4)
        rot("head", -8 - b * 3, math.sin(ph) * 6, 0)
        rot("Jaw", 12 + (b * 0.5 + 0.5) * 14, 0, 0)
        rot("arm_L", -12 + b * 5, 0, -14 - b * 4)
        rot("forearm_L", -26 - b * 6, 0, 0)
        rot("arm_R", -20 + b * 4, 0, 14 + b * 4)
        rot("forearm_R", -24 + b * 6, 0, 0)

    # 2. WALK: Heavy stalking demon stride
    def anim_walk(t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        loc_w("hip", 0, 0, abs(s) * 0.06 - 0.02)
        rot("hip", 4, 0, s * 6)
        rot("chest", 8, 0, -s * 12)
        rot("head", -10, 0, s * 6)
        rot("Jaw", 14 + abs(s) * 10, 0, 0)
        rot("thigh_L", s * 28, 0, 0)
        rot("leg_L", max(0.0, -c) * 32, 0, 0)
        rot("thigh_R", -s * 28, 0, 0)
        rot("leg_R", max(0.0, c) * 32, 0, 0)
        rot("arm_L", -s * 24 - 10, 0, -12)
        rot("forearm_L", -24, 0, 0)
        rot("arm_R", s * 20 - 16, 0, 14)
        rot("forearm_R", -22, 0, 0)

    # 3. RUN: Terrifying forward-leaning monster rush
    def anim_run(t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        loc_w("hip", 0, 0, abs(s) * 0.09 - 0.04)
        rot("spine", 12, 0, 0)
        rot("chest", 14, 0, -s * 16)
        rot("head", -18, 0, s * 8)
        rot("Jaw", 24 + abs(s) * 14, 0, 0)
        rot("thigh_L", s * 42, 0, 0)
        rot("leg_L", max(0.0, -c) * 44, 0, 0)
        rot("thigh_R", -s * 42, 0, 0)
        rot("leg_R", max(0.0, c) * 44, 0, 0)
        rot("arm_L", -s * 36 - 16, 0, -16)
        rot("forearm_L", -36, 0, 0)
        rot("arm_R", s * 30 - 20, 0, 18)
        rot("forearm_R", -30, 0, 0)

    # 4. ATTACK: Crushing overhead Kanabo slam!
    def anim_attack(t):
        if t < 0.36:
            k = math.sin((t / 0.36) * math.pi * 0.5)
            rot("chest", -16 * k, 0, 22 * k)
            rot("Jaw", 42 * k, 0, 0)
            rot("arm_R", -115 * k, 0, 20 * k)
            rot("forearm_R", -34 * k, 0, 0)
            rot("arm_L", -40 * k, 0, -24 * k)
        elif t < 0.62:
            k = (t - 0.36) / 0.26
            rot("chest", -16 + 46 * k, 0, 22 - 48 * k)
            rot("Jaw", 42 - 22 * k, 0, 0)
            rot("arm_R", -115 + 145 * k, 0, 20 - 15 * k)
            rot("forearm_R", -34 + 24 * k, 0, 0)
            rot("arm_L", -40 + 58 * k, 0, -24)
        else:
            k = 1.0 - (t - 0.62) / 0.38
            rot("chest", 30 * k, 0, -26 * k)
            rot("arm_R", 30 * k, 0, 5 * k)

    # 5. ATTACK2: Brutal horizontal claw & Kanabo sweep
    def anim_attack2(t):
        s, sw = math.sin(t * math.pi), math.sin(t * math.tau)
        rot("chest", 12 * s, 0, -38 * sw)
        rot("Jaw", 36 * s, 0, 0)
        rot("arm_L", -70 * s, 0, -40 * sw - 16)
        rot("forearm_L", -38 * s, 0, 0)
        rot("arm_R", -52 * s, 0, 40 * sw + 18)
        rot("forearm_R", -28 * s, 0, 0)

    # 6. CASTSLAM (Lava Fissure)
    def anim_cast_slam(t):
        if t < 0.42:
            k = math.sin((t / 0.42) * math.pi * 0.5)
            loc_w("hip", 0, 0, 0.16 * k)
            rot("chest", -22 * k, 0, 0)
            rot("head", -20 * k, 0, 0)
            rot("Jaw", 52 * k, 0, 0)
            rot("arm_R", -135 * k, 0, 12 * k)
            rot("arm_L", -118 * k, 0, -12 * k)
        elif t < 0.64:
            k = (t - 0.42) / 0.22
            loc_w("hip", 0, 0, 0.16 - 0.30 * k)
            rot("chest", -22 + 60 * k, 0, 0)
            rot("Jaw", 52 * (1 - k) + 12, 0, 0)
            rot("arm_R", -135 + 180 * k, 0, 10)
            rot("arm_L", -118 + 150 * k, 0, -10)
        else:
            k = 1.0 - (t - 0.64) / 0.36
            loc_w("hip", 0, 0, -0.14 * k)
            rot("chest", 38 * k, 0, 0)
            rot("arm_R", 45 * k, 0, 10 * k)
            rot("arm_L", 32 * k, 0, -10 * k)

    # 7. CASTSUMMON (Terracotta / Demon Legion)
    def anim_cast_summon(t):
        if t < 0.50:
            k = math.sin((t / 0.50) * math.pi * 0.5)
            loc_w("hip", 0, 0, 0.12 * k)
            rot("chest", -24 * k, 0, 0)
            rot("head", -28 * k, 0, 0)
            rot("Jaw", 58 * k, 0, 0)
            rot("arm_L", -110 * k, 0, -40 * k)
            rot("arm_R", -122 * k, 0, 32 * k)
        elif t < 0.72:
            k = (t - 0.50) / 0.22
            loc_w("hip", 0, 0, 0.12 - 0.24 * k)
            rot("chest", -24 + 56 * k, 0, 0)
            rot("Jaw", 58 - 34 * k, 0, 0)
            rot("arm_L", -110 + 145 * k, 0, -20 * k)
            rot("arm_R", -122 + 160 * k, 0, 18 * k)
        else:
            k = 1.0 - (t - 0.72) / 0.28
            loc_w("hip", 0, 0, -0.12 * k)
            rot("chest", 32 * k, 0, 0)

    # 8. CASTDEVOUR (Physical Grab -> Hoist Overhead -> Rip Open Jaws 60 deg -> CHOMP!)
    def anim_cast_devour(t):
        if t < 0.20:
            k = t / 0.20
            rot("chest", 18 * k, 0, -18 * k)
            rot("arm_L", -78 * k, 0, 10 * k)
            rot("forearm_L", -20 * k, 0, 0)
            rot("Jaw", 22 * k, 0, 0)
        elif t < 0.52:
            k = (t - 0.20) / 0.32
            rot("chest", 18 - 34 * k, 0, -18 + 18 * k)
            rot("head", -30 * k, 0, 0)
            rot("Jaw", 22 + 38 * k, 0, 0)
            rot("arm_L", -78 - 64 * k, 0, 10 - 24 * k)
            rot("forearm_L", -20 - 32 * k, 0, 0)
        elif t < 0.74:
            k = (t - 0.52) / 0.22
            chomp = 1.0 if k > 0.78 else 0.0
            rot("chest", -16 + 22 * k, 0, 0)
            rot("head", -30 + 22 * k, 0, 0)
            rot("Jaw", 60 * (1.0 - chomp) + 3.0, 0, 0)
            rot("arm_L", -142 + 44 * k, 0, -14 + 24 * k)
            rot("forearm_L", -52 - 20 * k, 0, 0)
        else:
            k = 1.0 - (t - 0.74) / 0.26
            rot("chest", 6 * k, 0, 0)
            rot("Jaw", 12 * math.sin(k * math.pi), 0, 0)
            rot("arm_L", -98 * k, 0, 10 * k)
            rot("forearm_L", -72 * k, 0, 0)

    # 9. DEATH
    def anim_death(t):
        k = math.sin(t * math.pi * 0.5)
        loc_w("hip", 0, 0.22 * k, -0.76 * k)
        rot("hip", 72 * k, 0, 14 * k)
        rot("head", 22 * k, 0, 0)
        rot("Jaw", 34 * k, 0, 0)
        rot("arm_L", -44 * k, 0, -45 * k)
        rot("arm_R", -44 * k, 0, 45 * k)

    make_clip("Idle", 44, anim_idle)
    make_clip("Walk", 32, anim_walk)
    make_clip("Run", 24, anim_run)
    make_clip("Attack", 24, anim_attack)
    make_clip("Attack2", 24, anim_attack2)
    make_clip("CastSlam", 28, anim_cast_slam)
    make_clip("CastSummon", 30, anim_cast_summon)
    make_clip("CastDevour", 34, anim_cast_devour)
    make_clip("Death", 30, anim_death)

    arm_obj.animation_data.action = bpy.data.actions["Idle"]
    bpy.context.scene.frame_set(10)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Export GLB!
    bpy.ops.object.select_all(action='DESELECT')
    for obj in (arm_obj, body_obj, horror_obj, oni_mask_obj):
        if obj is not None:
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

    # Render dramatic dark-studio preview PNG!
    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1000
    scene.render.resolution_y = 1000
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("DemonStudio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.04, 0.03, 0.05, 1.0)
        bg.inputs[1].default_value = 0.72

    key_d = bpy.data.lights.new("Key", type='SUN')
    key_d.energy = 3.8
    key_d.color = (1.0, 0.90, 0.80)
    key_o = bpy.data.objects.new("Key", key_d)
    bpy.context.collection.objects.link(key_o)
    key_o.rotation_euler = (math.radians(48), math.radians(15), math.radians(-35))

    rim_d = bpy.data.lights.new("FireRim", type='AREA')
    rim_d.energy = 420.0
    rim_d.color = (1.0, 0.34, 0.10)
    rim_d.size = 3.2
    rim_o = bpy.data.objects.new("FireRim", rim_d)
    bpy.context.collection.objects.link(rim_o)
    rim_o.location = (-2.5, 2.8, 2.6)
    rim_o.rotation_euler = (math.radians(65), 0, math.radians(140))

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 48.0
    cam_o = bpy.data.objects.new("Cam", cam_d)
    bpy.context.collection.objects.link(cam_o)
    cam_o.location = (2.2, -3.7, 1.65)
    cam_o.rotation_euler = (Vector((0.0, -0.1, 1.12)) - cam_o.location).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam_o

    bpy.context.scene.frame_set(12)
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED PREVIEW {PREVIEW_PNG}")


if __name__ == "__main__":
    build_realistic_horror_onijutsu()
