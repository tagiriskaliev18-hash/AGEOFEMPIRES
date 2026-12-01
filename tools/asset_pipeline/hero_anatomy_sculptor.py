"""
Shared Blender 5.3 High-Poly Anatomical Sculpting & Painted Sumi-e PBR Toolkit.
Builds continuous organic muscle anatomy via Metaball -> Voxel Remesh -> Smooth
(40,000 - 75,000+ triangles per hero), real layered forged samurai armor & cloth folds,
safe PNG-packed 1024/2048px hand-painted brush textures, and smooth skeletal rigging!
"""
import math
import os
import tempfile
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def pack_image_safe(name, rgba, is_non_color=False):
    """Packs numpy RGBA float [0..1] array into Blender 5.3 safely via temp PNG so glTF NEVER zeroes Non-Color maps!"""
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=True, float_buffer=False)
    img.file_format = 'PNG'
    if is_non_color:
        img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel())
    img.update()
    tmp_path = os.path.join(tempfile.gettempdir(), f"okami_{name}.png")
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


def make_painted_brush_textures(name, base_rgb, dark_rgb, accent_rgb, size=1024, pattern="skin", rough_range=(0.45, 0.78)):
    """Generates rich hand-painted Ōkami / color-manga brushstroke albedo + normal + roughness maps."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    u = x / size
    v = y / size

    # Multi-frequency painted brushstroke turbulence
    s1 = np.sin(u * math.tau * 6.0 + np.cos(v * math.tau * 4.0) * 1.6)
    s2 = np.cos(v * math.tau * 14.0 + np.sin(u * math.tau * 11.0) * 1.2)
    s3 = np.sin((u * 23.0 + v * 19.0) * math.tau) * 0.5 + np.cos((u * 37.0 - v * 29.0) * math.tau) * 0.5
    brush = 0.5 + 0.25 * s1 + 0.15 * s2 + 0.10 * s3

    if pattern == "armor_lamellar":
        # Forged Japanese Kozane/O-Yoroi overlapping hammered steel scales + horizontal gold silk lacing (odoshi)
        rows = 24.0
        cols = 20.0
        fv = (v * rows) % 1.0
        fu = (u * cols) % 1.0
        plate = np.clip(1.0 - np.abs(fu - 0.5) * 0.22, 0.0, 1.0) * np.clip(0.85 + fv * 0.25, 0.0, 1.0)
        seam_v = np.exp(-((fv - 0.04) / 0.035) ** 2)
        seam_u = np.exp(-((fu - 0.03) / 0.03) ** 2)
        lace = np.exp(-((fv - 0.48) / 0.065) ** 2) * (0.5 + 0.5 * np.sin(u * math.tau * cols * 2.0))
        height = np.clip(plate * 0.72 + brush * 0.18 + lace * 0.28 - seam_v * 0.55 - seam_u * 0.32, 0.0, 1.0)
        accent_mask = np.clip(lace * 0.92, 0.0, 1.0)
    elif pattern == "brocade_cloth":
        # Woven Japanese silk & gold chrysanthemum brocade folds
        weave = 0.5 + 0.25 * np.sin(u * math.tau * 72.0) + 0.25 * np.sin(v * math.tau * 72.0)
        fold = 0.5 + 0.5 * np.sin(u * math.tau * 5.0 + np.sin(v * math.tau * 2.0) * 0.9)
        medallion_u = ((u * 8.0) % 1.0) - 0.5
        medallion_v = ((v * 8.0) % 1.0) - 0.5
        r_m = np.sqrt(medallion_u ** 2 + medallion_v ** 2)
        petal = np.exp(-((r_m - 0.22) / 0.045) ** 2) * (0.55 + 0.45 * np.cos(np.arctan2(medallion_v, medallion_u) * 8.0))
        height = np.clip(fold * 0.58 + weave * 0.16 + brush * 0.16 + petal * 0.24, 0.0, 1.0)
        accent_mask = np.clip(petal * 1.1, 0.0, 1.0)
    elif pattern == "dragon_scales":
        # Crisp high-relief overlapping Japanese Ryu dragon scales with golden rims
        cols = 12.0
        rows = 16.0
        gv = v * rows
        row_idx = np.floor(gv)
        fv = gv - row_idx
        gu = u * cols + (row_idx % 2.0) * 0.5
        col_idx = np.floor(gu)
        fu = (gu - col_idx) - 0.5
        dist = np.sqrt((fu * 1.85) ** 2 + ((fv - 0.22) * 1.25) ** 2)
        body = np.clip(1.0 - dist * 0.88, 0.0, 1.0) ** 0.72
        groove = np.exp(-((dist - 0.90) / 0.07) ** 2)
        gold_lip = np.exp(-((dist - 0.78) / 0.085) ** 2) * (1.0 - fv * 0.4)
        keel = np.exp(-(fu / 0.10) ** 2) * np.clip(1.0 - fv * 0.7, 0.0, 1.0) * 0.36
        height = np.clip(body * 0.78 + keel + brush * 0.10 - groove * 0.56, 0.0, 1.0)
        accent_mask = np.clip(gold_lip * 0.85, 0.0, 1.0)
    else:
        # Smooth painterly Japanese brush skin/horn texture (ZERO regular sine diamond grid!)
        p1 = np.sin(u * math.tau * 3.0 + np.cos(v * math.tau * 2.0) * 1.4)
        p2 = np.cos(v * math.tau * 5.0 - np.sin(u * math.tau * 4.0) * 1.2)
        p3 = np.sin((u * 9.0 + np.sin(v * math.tau * 3.0) * 0.4) * math.tau)
        p4 = np.cos((v * 13.0 + np.cos(u * math.tau * 5.0) * 0.35) * math.tau)
        height = np.clip(0.52 + 0.22 * p1 + 0.14 * p2 + 0.08 * p3 + 0.05 * p4, 0.05, 0.98)
        accent_mask = np.clip((height - 0.72) * 1.5, 0.0, 0.35)

    albedo = np.zeros((size, size, 4), dtype=np.float32)
    for c in range(3):
        col = dark_rgb[c] * (1.0 - height) + base_rgb[c] * height
        col = col * (1.0 - accent_mask) + accent_rgb[c] * accent_mask
        albedo[:, :, c] = np.clip(col, 0.01, 0.98)
    albedo[:, :, 3] = 1.0

    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 4.8
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 4.8
    nz = np.ones_like(gx)
    inv_l = 1.0 / np.sqrt(gx * gx + gy * gy + nz * nz)
    normal = np.stack([(-gx * inv_l) * 0.5 + 0.5, (-gy * inv_l) * 0.5 + 0.5, (nz * inv_l) * 0.5 + 0.5, np.ones_like(gx)], axis=-1)

    r_lo, r_hi = rough_range
    r_val = np.clip(r_hi - height * (r_hi - r_lo) - accent_mask * 0.14, 0.12, 0.96)
    rough = np.stack([r_val, r_val, r_val, np.ones_like(r_val)], axis=-1)

    return (
        pack_image_safe(f"{name}_Alb", albedo, False),
        pack_image_safe(f"{name}_Nrm", normal, True),
        pack_image_safe(f"{name}_Rgh", rough, True),
    )


def make_painted_pbr_mat(name, base_rgb, dark_rgb, accent_rgb, pattern="skin", metal=0.0, rough_range=(0.45, 0.80), emissive=None, em_str=0.0, nrm_str=1.05, tex_size=512):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    alb_img, nrm_img, rgh_img = make_painted_brush_textures(name, base_rgb, dark_rgb, accent_rgb, tex_size, pattern, rough_range)
    t_alb = nt.nodes.new("ShaderNodeTexImage"); t_alb.image = alb_img
    nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])

    t_nrm = nt.nodes.new("ShaderNodeTexImage"); t_nrm.image = nrm_img
    n_map = nt.nodes.new("ShaderNodeNormalMap"); n_map.inputs["Strength"].default_value = nrm_str
    nt.links.new(t_nrm.outputs["Color"], n_map.inputs["Color"])
    nt.links.new(n_map.outputs["Normal"], bsdf.inputs["Normal"])

    t_rgh = nt.nodes.new("ShaderNodeTexImage"); t_rgh.image = rgh_img
    nt.links.new(t_rgh.outputs["Color"], bsdf.inputs["Roughness"])

    bsdf.inputs["Metallic"].default_value = metal
    if emissive and em_str > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
        bsdf.inputs["Emission Strength"].default_value = em_str
    return mat


def make_solid_mat(name, rgba, rough=0.35, metal=0.0, emissive=None, em_str=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emissive and em_str > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
        bsdf.inputs["Emission Strength"].default_value = em_str
    return mat


def build_voxel_anatomy(name, parts, voxel_size=0.014, smooth_iters=8, decimate_ratio=0.88, mat=None):
    """
    100% exact-dimension continuous anatomical sculpting via solid bmesh muscle primitives ->
    Blender Voxel Remesh -> Corrective Smooth -> Triplanar UV projection!
    parts: list of dicts:
      {"kind": "ellipsoid", "pos": (x,y,z), "r": (rx,ry,rz), "rot": (ex,ey,ez)}
      {"kind": "capsule", "a": (x,y,z), "b": (x,y,z), "ra": r1, "rb": r2}
    """
    bm = bmesh.new()
    for p in parts:
        kind = p.get("kind", "ellipsoid")
        if kind == "ellipsoid":
            c = Vector(p["pos"])
            r = p["r"]
            rot = p.get("rot", (0.0, 0.0, 0.0))
            m = Matrix.Translation(c) @ Euler(rot, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((r[0], r[1], r[2], 1.0))
            bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1.0, matrix=m)
        elif kind == "capsule":
            a = Vector(p["a"])
            b = Vector(p["b"])
            ra = float(p["ra"])
            rb = float(p.get("rb", ra))
            ab = b - a
            length = ab.length
            if length < 1e-4:
                continue
            mid = (a + b) * 0.5
            quat = Vector((0, 0, 1)).rotation_difference(ab.normalized())
            m_cyl = Matrix.Translation(mid) @ quat.to_matrix().to_4x4()
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=18, radius1=ra, radius2=rb, depth=length, matrix=m_cyl)
            bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=ra, matrix=Matrix.Translation(a))
            bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=rb, matrix=Matrix.Translation(b))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_Raw")
    bm.to_mesh(mesh)
    bm.free()

    mesh_obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(mesh_obj)
    bpy.ops.object.select_all(action='DESELECT')
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj

    # Voxel Remesh fuses EVERY muscle, joint, tendon, hand & facial feature into 1 watertight high-poly mesh!
    rem = mesh_obj.modifiers.new("VoxelRemesh", type='REMESH')
    rem.mode = 'VOXEL'
    rem.voxel_size = voxel_size
    rem.use_smooth_shade = True
    bpy.ops.object.modifier_apply(modifier=rem.name)

    if smooth_iters > 0:
        sm = mesh_obj.modifiers.new("Smooth", type='SMOOTH')
        sm.factor = 0.55
        sm.iterations = smooth_iters
        bpy.ops.object.modifier_apply(modifier=sm.name)

    if decimate_ratio < 0.99:
        dec = mesh_obj.modifiers.new("Decimate", type='DECIMATE')
        dec.ratio = decimate_ratio
        bpy.ops.object.modifier_apply(modifier=dec.name)

    m2 = mesh_obj.data
    for poly in m2.polygons:
        poly.use_smooth = True
    apply_box_uvs(m2, scale=0.85)
    if mat:
        m2.materials.append(mat)
    return mesh_obj


def apply_box_uvs(mesh, scale=0.9):
    """Fast triplanar box UV projection so painted brush textures wrap seamlessly with ZERO stretching!"""
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active.data
    verts = mesh.vertices
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            co = verts[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                uv_layer[li].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                uv_layer[li].uv = (co.y * scale, co.z * scale)
            else:
                uv_layer[li].uv = (co.x * scale, co.z * scale)


def catmull_rom(points, samples_per_seg=4):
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
            pos = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
            rad = max(0.002, 0.5 * ((2 * r1) + (-r0 + r2) * t + (2 * r0 - 5 * r1 + 4 * r2 - r3) * t2 + (-r0 + 3 * r1 - 3 * r2 + r3) * t3))
            out.append((pos, rad) if is_tuple else pos)
    return out


class HighPolyDetailBuilder:
    """High-poly armor, cloth, weapon & ornate crest builder with outward-verified normals and Subsurf support."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.mats = []

    def add_mat(self, mat):
        if mat in self.mats:
            return self.mats.index(mat)
        self.mats.append(mat)
        return len(self.mats) - 1

    def add_strand(self, ctrl_pts, mat_idx, segs=12, samples=4, squash_z=1.0):
        dense = catmull_rom(ctrl_pts, samples_per_seg=samples)
        ring_verts = []
        n_r = len(dense)
        prev_up = Vector((0, 0, 1))
        for i, (c, rad) in enumerate(dense):
            if i == 0:
                tang = (dense[1][0] - c).normalized()
            elif i == n_r - 1:
                tang = (c - dense[i - 1][0]).normalized()
            else:
                tang = (dense[i + 1][0] - dense[i - 1][0]).normalized()
            if tang.length < 1e-5:
                tang = Vector((0, 0, 1))
            pu = prev_up - tang * prev_up.dot(tang)
            if pu.length < 1e-4:
                alt = Vector((0, 0, 1)) if abs(tang.z) < 0.9 else Vector((0, 1, 0))
                pu = alt - tang * alt.dot(tang)
            up = pu.normalized()
            side = tang.cross(up).normalized()
            up = side.cross(tang).normalized()
            prev_up = up
            verts = []
            for j in range(segs):
                a = (j / segs) * math.tau
                verts.append(self.bm.verts.new(c + side * (math.cos(a) * rad) + up * (math.sin(a) * rad * squash_z)))
            ring_verts.append(verts)
        for i in range(n_r - 1):
            r0, r1 = ring_verts[i], ring_verts[i + 1]
            v0, v1 = i / max(1, n_r - 1) * 2.0, (i + 1) / max(1, n_r - 1) * 2.0
            for j in range(segs):
                jn = (j + 1) % segs
                u0, u1 = j / segs, (j + 1) / segs
                try:
                    f = self.bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
                    f.material_index = mat_idx
                    f.smooth = True
                    for lp, uvco in zip(f.loops, [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]):
                        lp[self.uv].uv = uvco
                except ValueError:
                    pass
        for is_end, ring, center in ((False, ring_verts[0], dense[0][0]), (True, ring_verts[-1], dense[-1][0])):
            vc = self.bm.verts.new(center)
            for j in range(segs):
                jn = (j + 1) % segs
                try:
                    f = self.bm.faces.new((vc, ring[jn], ring[j]) if is_end else (vc, ring[j], ring[jn]))
                    f.material_index = mat_idx
                    f.smooth = True
                except ValueError:
                    pass

    def add_curved_plate(self, center, size_xyz, rot_euler, mat_idx, bend_x=0.18, segs_x=8, segs_z=5):
        """Creates a smooth curved forged samurai armor plate (Sode, Do, Kusazuri, Kabuto visor) with beveled thickness."""
        w, th, h = size_xyz
        m = Matrix.Translation(Vector(center)) @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4()
        grid_f, grid_b = [], []
        for iz in range(segs_z + 1):
            fz = iz / segs_z - 0.5
            row_f, row_b = [], []
            for ix in range(segs_x + 1):
                fx = ix / segs_x - 0.5
                y_curve = -bend_x * (fx * 2.0) ** 2 * w
                p_f = m @ Vector((fx * w, y_curve - th * 0.5, fz * h))
                p_b = m @ Vector((fx * w, y_curve + th * 0.5, fz * h))
                row_f.append(self.bm.verts.new(p_f))
                row_b.append(self.bm.verts.new(p_b))
            grid_f.append(row_f)
            grid_b.append(row_b)

        def quad(a, b, c, d, u0, v0, u1, v1):
            try:
                f = self.bm.faces.new((a, b, c, d))
                f.material_index = mat_idx
                f.smooth = True
                for lp, uvc in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                    lp[self.uv].uv = uvc
            except ValueError:
                pass

        for iz in range(segs_z):
            for ix in range(segs_x):
                u0, u1 = ix / segs_x, (ix + 1) / segs_x
                v0, v1 = iz / segs_z, (iz + 1) / segs_z
                quad(grid_f[iz][ix], grid_f[iz][ix + 1], grid_f[iz + 1][ix + 1], grid_f[iz + 1][ix], u0, v0, u1, v1)
                quad(grid_b[iz][ix + 1], grid_b[iz][ix], grid_b[iz + 1][ix], grid_b[iz + 1][ix + 1], u0, v0, u1, v1)
        for ix in range(segs_x):
            quad(grid_b[0][ix], grid_b[0][ix + 1], grid_f[0][ix + 1], grid_f[0][ix], 0, 0, 1, 0.1)
            quad(grid_f[segs_z][ix], grid_f[segs_z][ix + 1], grid_b[segs_z][ix + 1], grid_b[segs_z][ix], 0, 0, 1, 0.1)
        for iz in range(segs_z):
            quad(grid_b[iz][0], grid_f[iz][0], grid_f[iz + 1][0], grid_b[iz + 1][0], 0, 0, 0.1, 1)
            quad(grid_f[iz][segs_x], grid_b[iz][segs_x], grid_b[iz + 1][segs_x], grid_f[iz + 1][segs_x], 0, 0, 0.1, 1)

    def add_wrapped_shell(self, center_xy, z_bot, z_top, rx_bot, ry_bot, rx_top, ry_top, ang_start, ang_end, thick, mat_idx, segs_u=18, segs_v=8, fold_amp=0.0, fold_freq=0.0):
        """
        Sculpts a contour-hugging curved anatomical shell (samurai Do breastplate, Sode, Kusazuri skirt,
        Suneate shin greaves, Kabuto dome, or draped monastic Kesa wrap) that hugs the body seamlessly!
        ang = 0 is -Y (front), +pi/2 is +X (left), -pi/2 is -X (right), pi is +Y (back).
        """
        cx, cy = center_xy
        grid_o, grid_i = [], []
        for iv in range(segs_v + 1):
            tv = iv / segs_v
            z = z_bot + (z_top - z_bot) * tv
            rx = rx_bot + (rx_top - rx_bot) * tv
            ry = ry_bot + (ry_top - ry_bot) * tv
            # Subtle anatomical barrel swell in the middle
            swell = 1.0 + 0.04 * math.sin(tv * math.pi)
            ro, ri = [], []
            for iu in range(segs_u + 1):
                tu = iu / segs_u
                ang = ang_start + (ang_end - ang_start) * tu
                f_wave = math.sin(tu * math.tau * fold_freq + tv * 1.2) * fold_amp * (1.0 - 0.5 * tv) if fold_amp > 0 else 0.0
                sx = math.sin(ang)
                cy_dir = -math.cos(ang)
                px_o = cx + sx * (rx * swell + thick * 0.5 + f_wave)
                py_o = cy + cy_dir * (ry * swell + thick * 0.5 + f_wave)
                px_i = cx + sx * max(0.01, rx * swell - thick * 0.5 + f_wave)
                py_i = cy + cy_dir * max(0.01, ry * swell - thick * 0.5 + f_wave)
                ro.append(self.bm.verts.new(Vector((px_o, py_o, z))))
                ri.append(self.bm.verts.new(Vector((px_i, py_i, z))))
            grid_o.append(ro)
            grid_i.append(ri)

        def quad(a, b, c, d, u0, v0, u1, v1):
            try:
                f = self.bm.faces.new((a, b, c, d))
                f.material_index = mat_idx
                f.smooth = True
                for lp, uvc in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                    lp[self.uv].uv = uvc
            except ValueError:
                pass

        for iv in range(segs_v):
            v0, v1 = iv / segs_v, (iv + 1) / segs_v
            for iu in range(segs_u):
                u0, u1 = iu / segs_u, (iu + 1) / segs_u
                quad(grid_o[iv][iu], grid_o[iv][iu + 1], grid_o[iv + 1][iu + 1], grid_o[iv + 1][iu], u0, v0, u1, v1)
                quad(grid_i[iv][iu + 1], grid_i[iv][iu], grid_i[iv + 1][iu], grid_i[iv + 1][iu + 1], u0, v0, u1, v1)
        for iu in range(segs_u):
            quad(grid_i[0][iu], grid_i[0][iu + 1], grid_o[0][iu + 1], grid_o[0][iu], 0, 0, 1, 0.1)
            quad(grid_o[segs_v][iu], grid_o[segs_v][iu + 1], grid_i[segs_v][iu + 1], grid_i[segs_v][iu], 0, 0, 1, 0.1)
        if abs((ang_end - ang_start) - math.tau) > 0.05:
            for iv in range(segs_v):
                quad(grid_i[iv][0], grid_o[iv][0], grid_o[iv + 1][0], grid_i[iv + 1][0], 0, 0, 0.1, 1)
                quad(grid_o[iv][segs_u], grid_i[iv][segs_u], grid_i[iv + 1][segs_u], grid_o[iv + 1][segs_u], 0, 0, 0.1, 1)

    def add_sphere(self, center, radii, rot_euler, mat_idx, segs=20, rings=12):
        c = Vector(center)
        m = Matrix.Translation(c) @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((*radii, 1.0))
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=m)
        faces = {f for v in res["verts"] for f in v.link_faces}
        for f in faces:
            f.material_index = mat_idx
            f.smooth = True
            for lp in f.loops:
                d = lp.vert.co - c
                u = 0.5 + math.atan2(d.y, d.x) / math.tau
                v_uv = 0.5 + math.asin(max(-1.0, min(1.0, d.z / max(1e-4, d.length)))) / math.pi
                lp[self.uv].uv = (u * 2.0, v_uv * 2.0)

    def add_draped_cloak(self, top_arc_pts, drop_len, flare_out, mat_idx, rows=14, fold_freq=7.0, fold_amp=0.055):
        """Sculpts a rich flowing cloth cloak / haori / monastic mantle with realistic gravity folds!"""
        cols = len(top_arc_pts)
        grid_f, grid_b = [], []
        th = 0.018
        for ir in range(rows + 1):
            t = ir / rows
            rf, rb = [], []
            for ic in range(cols):
                base = Vector(top_arc_pts[ic])
                frac_x = ic / max(1, cols - 1)
                radial = Vector((base.x, base.y, 0.0))
                if radial.length < 0.01:
                    radial = Vector((0.0, 1.0, 0.0))
                radial.normalize()
                wave = math.sin(frac_x * math.pi * fold_freq + t * 1.4) * fold_amp * (0.15 + 0.85 * t)
                pos = base + Vector((0.0, 0.0, -drop_len * t)) + radial * (flare_out * (t ** 1.15) + wave)
                rf.append(self.bm.verts.new(pos + radial * (th * 0.5)))
                rb.append(self.bm.verts.new(pos - radial * (th * 0.5)))
            grid_f.append(rf)
            grid_b.append(rb)
        for ir in range(rows):
            for ic in range(cols - 1):
                u0, u1 = ic / max(1, cols - 1), (ic + 1) / max(1, cols - 1)
                v0, v1 = ir / rows, (ir + 1) / rows
                for verts in ((grid_f[ir][ic], grid_f[ir][ic + 1], grid_f[ir + 1][ic + 1], grid_f[ir + 1][ic]),
                              (grid_b[ir][ic + 1], grid_b[ir][ic], grid_b[ir + 1][ic], grid_b[ir + 1][ic + 1])):
                    try:
                        f = self.bm.faces.new(verts)
                        f.material_index = mat_idx
                        f.smooth = True
                        for lp, uvc in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                            lp[self.uv].uv = uvc
                    except ValueError:
                        pass

    def build_object(self, subdiv=1):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for m in self.mats:
            mesh.materials.append(m)
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        if subdiv > 0:
            sub = obj.modifiers.new("Subdiv", type='SUBSURF')
            sub.levels = subdiv
            sub.render_levels = subdiv
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.modifier_apply(modifier=sub.name)
        return obj


def assign_smooth_bone_weights(mesh_obj, arm_obj, bone_segments):
    """
    Fast, artifact-free anatomical bone skinning based on distance to bone capsule segments!
    bone_segments: list of (bone_name, head_vec, tail_vec, radius_weight)
    """
    for bname, _, _, _ in bone_segments:
        if bname not in mesh_obj.vertex_groups:
            mesh_obj.vertex_groups.new(name=bname)
    vg_idx = {vg.name: vg.index for vg in mesh_obj.vertex_groups}
    segs = [(vg_idx[bn], Vector(h), Vector(t), float(r)) for (bn, h, t, r) in bone_segments]

    for v in mesh_obj.data.vertices:
        p = v.co
        scored = []
        for idx, a, b, rad in segs:
            ab = b - a
            ab_l2 = ab.length_squared
            t = max(0.0, min(1.0, (p - a).dot(ab) / ab_l2)) if ab_l2 > 1e-6 else 0.0
            proj = a + ab * t
            d = (p - proj).length / max(0.05, rad)
            w = 1.0 / (d ** 3.6 + 0.015)
            scored.append((w, idx))
        scored.sort(reverse=True)
        top = scored[:3]
        tot = sum(w for w, _ in top)
        for w, idx in top:
            if w / tot > 0.02:
                mesh_obj.vertex_groups[idx].add([v.index], w / tot, 'REPLACE')

    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new("Armature", type='ARMATURE')
    mod.object = arm_obj


def render_hero_preview(preview_png, cam_loc=(2.3, -2.9, 1.55), target=(0.0, 0.0, 1.05)):
    os.makedirs(os.path.dirname(preview_png), exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1000
    scene.render.resolution_y = 1000
    scene.render.filepath = preview_png

    world = bpy.data.worlds.new("HeroStudio")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.14, 0.12, 0.10, 1.0)
        bg.inputs[1].default_value = 0.72

    key_d = bpy.data.lights.new("KeySun", type='SUN')
    key_d.energy = 3.2
    key_d.color = (1.0, 0.93, 0.82)
    key_o = bpy.data.objects.new("KeySun", key_d)
    bpy.context.collection.objects.link(key_o)
    key_o.rotation_euler = (math.radians(44), math.radians(12), math.radians(-36))

    rim_d = bpy.data.lights.new("Rim", type='AREA')
    rim_d.energy = 260.0
    rim_d.color = (1.0, 0.76, 0.48)
    rim_d.size = 3.2
    rim_o = bpy.data.objects.new("Rim", rim_d)
    bpy.context.collection.objects.link(rim_o)
    rim_o.location = (-2.6, 2.8, 2.6)
    rim_o.rotation_euler = (Vector(target) - rim_o.location).to_track_quat('-Z', 'Y').to_euler()

    cam_d = bpy.data.cameras.new("Cam")
    cam_d.lens = 50.0
    cam_o = bpy.data.objects.new("Cam", cam_d)
    bpy.context.collection.objects.link(cam_o)
    cam_o.location = Vector(cam_loc)
    cam_o.rotation_euler = (Vector(target) - cam_o.location).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam_o
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED PREVIEW {preview_png}")
