"""
Builds Hero Solar Monk Dzumamoto v6 (game/public/assets/models/unit_hero_dzumamoto.glb)
on top of the REAL anatomical Japanese Monk mesh (unit_sohei.glb), faithfully
matching game/public/assets/icons/unit_hero_dzumamoto.png.

Key features:
- Real articulated Sohei Japanese Monk body & skeleton (full arms, forearms, hands,
  fingers, legs, feet, spine, chest, neck, head + SolarHalo, OrbRing, Hagoromo_L/R)
- Cleans & subdivides the real kimono mesh (zero custom-normal shading artifacts)
- Pristine 512x512 sacred ivory-white silk koromo + royal twilight-indigo boots/under-collar
- Sculpted noble shaved ascetic monk head with warm alabaster-gold skin, serene face,
  tucked elongated ears, glowing white-gold eyes, and crisp 9-dot circular forehead mandala
- Sculpted open Zen monk hands & fingers replacing the weapon-grip fists
- Surface-aligned royal twilight-indigo diagonal kesa sash with imperial gold ring clasp,
  24k gold brocade stole, collar & cuff trim, waist obi, and flowing S-wave hagoromo silk
- Ornate spiked Amaterasu golden sun-ray mandala halo (8 faceted spear rays +
  16 wavy solar flame rays + base curls) on SolarHalo bone
- 9 luminous golden solar orbs in a horseshoe/crown arc on OrbRing bone
- All 9 graceful celestial animations + WebP quality 88 glTF Binary export
"""
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix

REPO_ROOT = r"c:\Users\tagir\OneDrive\Desktop\AOE-like strategy game"
MODELS_DIR = os.path.join(REPO_ROOT, "game", "public", "assets", "models")
SOHEI_GLB = os.path.join(MODELS_DIR, "unit_sohei.glb")
OUT_GLB = os.path.join(MODELS_DIR, "unit_hero_dzumamoto.glb")

SCRATCH_DIR = r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch"
PREVIEW_FRONT = os.path.join(SCRATCH_DIR, "hero_dzumamoto_v6_front.png")
PREVIEW_CAST = os.path.join(SCRATCH_DIR, "hero_dzumamoto_v6_cast.png")


def make_image(name, rgba, is_non_color=False):
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=True)
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel())
    if is_non_color:
        img.colorspace_settings.name = "Non-Color"
    img.pack()
    return img


def make_pbr_mat(
    name,
    base_rgba,
    rough_val=0.38,
    metal_val=0.0,
    emissive_rgb=(0.0, 0.0, 0.0),
    emissive_str=0.0,
    double_sided=False,
):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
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


def bilinear_upscale_rgba(px, scale=2):
    h, w, _ = px.shape
    nh, nw = h * scale, w * scale
    y = np.linspace(0, h - 1, nh)
    x = np.linspace(0, w - 1, nw)
    y0 = np.floor(y).astype(np.int32)
    x0 = np.floor(x).astype(np.int32)
    y1 = np.minimum(y0 + 1, h - 1)
    x1 = np.minimum(x0 + 1, w - 1)
    wy = (y - y0)[:, None, None]
    wx = (x - x0)[None, :, None]
    top = px[y0][:, x0] * (1.0 - wx) + px[y0][:, x1] * wx
    bot = px[y1][:, x0] * (1.0 - wx) + px[y1][:, x1] * wx
    return top * (1.0 - wy) + bot * wy


def smooth_2d(arr, passes=3):
    out = arr.copy()
    for _ in range(passes):
        p = np.pad(out, ((1, 1), (1, 1)), mode="edge")
        out = (
            p[1:-1, 1:-1] * 4.0
            + (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) * 2.0
            + (p[:-2, :-2] + p[:-2, 2:] + p[2:, :-2] + p[2:, 2:]) * 1.0
        ) / 16.0
    return out


def restyle_sohei_body_material(mat):
    """Upgrades the real Sohei robe texture into pristine 512x512 luminous sacred ivory silk
    and rich royal twilight-indigo boots/under-collar (zero noisy blotches)."""
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not bsdf:
        return

    tex_node = next((n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image is not None), None)
    if tex_node and tex_node.image:
        img = tex_node.image
        w, h = img.size[0], img.size[1]
        if w > 0 and h > 0:
            px = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
            px_up = bilinear_upscale_rgba(px, scale=2)
            r, g, b, a = px_up[:, :, 0], px_up[:, :, 1], px_up[:, :, 2], px_up[:, :, 3]
            lum_raw = 0.299 * r + 0.587 * g + 0.114 * b
            lum_smooth = smooth_2d(lum_raw, passes=5)

            # Only genuinely dark inner V-collar & boots/lower hakama become twilight indigo
            dark_mask = np.clip((0.24 - lum_smooth) / 0.08, 0.0, 1.0)
            fold = np.clip(0.86 + (lum_smooth - 0.60) * 0.34, 0.78, 1.0)

            ivory_r = 0.99 * fold
            ivory_g = 0.96 * fold
            ivory_b = 0.87 * fold

            indigo_fold = np.clip(0.78 + lum_smooth * 1.1, 0.72, 1.10)
            indigo_r = 0.10 * indigo_fold
            indigo_g = 0.13 * indigo_fold
            indigo_b = 0.36 * indigo_fold

            out_r = ivory_r * (1.0 - dark_mask) + indigo_r * dark_mask
            out_g = ivory_g * (1.0 - dark_mask) + indigo_g * dark_mask
            out_b = ivory_b * (1.0 - dark_mask) + indigo_b * dark_mask

            new_px = np.stack([out_r, out_g, out_b, a], axis=-1)
            new_img = make_image("Dzumamoto_SilkRobes_512", new_px, is_non_color=False)
            tex_node.image = new_img

    bsdf.inputs["Roughness"].default_value = 0.54
    bsdf.inputs["Metallic"].default_value = 0.04
    bsdf.inputs["Emission Color"].default_value = (1.0, 0.93, 0.76, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 0.05


def clean_subdivide_and_strip_fists(body_obj):
    """Clears broken custom split normals, strips old curled weapon-grip fist verts so we
    can attach sculpted open Zen hands, welds UV doubles, and applies 1-level Subsurf."""
    bpy.context.view_layer.objects.active = body_obj
    body_obj.select_set(True)

    if body_obj.data.has_custom_normals:
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
        bpy.ops.object.mode_set(mode="OBJECT")

    hand_vg_ids = {
        body_obj.vertex_groups[n].index
        for n in ("hand_L", "finger_L", "fingertip_L", "hand_R", "finger_R", "fingertip_R")
        if n in body_obj.vertex_groups
    }
    bm = bmesh.new()
    bm.from_mesh(body_obj.data)
    d_layer = bm.verts.layers.deform.active
    to_del = []
    if d_layer is not None:
        for v in bm.verts:
            hw = sum(v[d_layer].get(idx, 0.0) for idx in hand_vg_ids)
            if hw > 0.48 and v.co.z < 2.34:
                to_del.append(v)
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context="VERTS")

    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
    bm.to_mesh(body_obj.data)
    bm.free()

    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.tris_convert_to_quads(face_threshold=0.785, shape_threshold=0.785, uvs=True)
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    sub = body_obj.modifiers.new("Subsurf_Smooth", "SUBSURF")
    sub.levels = 1
    sub.render_levels = 1
    sub.boundary_smooth = "PRESERVE_CORNERS"
    while body_obj.modifiers[0].name != "Subsurf_Smooth":
        bpy.ops.object.modifier_move_up(modifier="Subsurf_Smooth")
    bpy.ops.object.modifier_apply(modifier="Subsurf_Smooth")

    body_obj.data.polygons.foreach_set("use_smooth", [True] * len(body_obj.data.polygons))
    body_obj.select_set(False)


def snap_to_body_surface_with_normal(body_obj, pt, offset=0.024):
    """Returns (snapped_pos, outward_surface_normal) on the real kimono mesh."""
    p = Vector(pt)
    ok, loc, nrm, _ = body_obj.closest_point_on_mesh(p, distance=0.8)
    if not ok:
        rad = Vector((p.x, p.y, 0.0)).normalized()
        return p, (rad if rad.length > 1e-4 else Vector((0, -1, 0)))
    if nrm.length < 1e-5:
        nrm = (p - Vector((0.0, 0.0, p.z))).normalized()
    radial = Vector((loc.x, loc.y, 0.0))
    if radial.length > 1e-4 and nrm.dot(radial) < 0.0:
        nrm = -nrm
    nrm.normalize()
    return loc + nrm * offset, nrm


def compute_surface_ribbon_binormals(pts, surf_normals):
    """Guarantees every ribbon lies completely FLAT against the cloth surface (never edge-on!)."""
    n_pts = len(pts)
    bns = []
    for i in range(n_pts):
        if i == 0:
            t = (Vector(pts[1]) - Vector(pts[0])).normalized()
        elif i == n_pts - 1:
            t = (Vector(pts[-1]) - Vector(pts[-2])).normalized()
        else:
            t = (Vector(pts[i + 1]) - Vector(pts[i - 1])).normalized()
        n = surf_normals[i]
        b = t.cross(n)
        if b.length < 1e-4:
            b = Vector((1, 0, 0))
        b.normalize()
        bns.append(b)
    return bns


class MeshSculptor:
    """Clean bmesh builder for sculpted monk head, hands, sashes, ribbons, halo & solar orbs."""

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
            if tot > 1e-6:
                for bn, w in wdict.items():
                    v[self.dl][self._vg_idx(bn)] = w / tot

    def add_ellipsoid(self, center, rx, ry, rz, wdict, mat, n_seg=16, n_rings=12, rot_euler=None):
        m_idx = self._mat_idx(mat)
        R = Euler(rot_euler, "XYZ").to_matrix() if rot_euler else Matrix.Identity(3)
        c_vec = Vector(center)

        ring_verts = []
        for ri in range(1, n_rings):
            phi = (ri / n_rings) * math.pi
            sp, cp = math.sin(phi), math.cos(phi)
            rv = []
            for si in range(n_seg):
                th = (si / n_seg) * math.pi * 2.0
                lp = Vector((math.cos(th) * sp * rx, math.sin(th) * sp * ry, cp * rz))
                v = self.bm.verts.new(c_vec + R @ lp)
                self._bind(v, wdict)
                rv.append(v)
            ring_verts.append(rv)

        top_v = self.bm.verts.new(c_vec + R @ Vector((0, 0, rz)))
        bot_v = self.bm.verts.new(c_vec + R @ Vector((0, 0, -rz)))
        self._bind(top_v, wdict)
        self._bind(bot_v, wdict)

        for si in range(n_seg):
            sn = (si + 1) % n_seg
            try:
                f = self.bm.faces.new((top_v, ring_verts[0][si], ring_verts[0][sn]))
                f.material_index = m_idx
                f.smooth = True
            except ValueError:
                pass
            try:
                f = self.bm.faces.new((bot_v, ring_verts[-1][sn], ring_verts[-1][si]))
                f.material_index = m_idx
                f.smooth = True
            except ValueError:
                pass
        for ri in range(len(ring_verts) - 1):
            r0, r1 = ring_verts[ri], ring_verts[ri + 1]
            for si in range(n_seg):
                sn = (si + 1) % n_seg
                try:
                    f = self.bm.faces.new((r0[si], r1[si], r1[sn], r0[sn]))
                    f.material_index = m_idx
                    f.smooth = True
                except ValueError:
                    pass

    def add_torus(self, center, major_r, minor_r, rot_euler, wdict, mat, n_maj=36, n_min=10, arc=math.pi * 2.0):
        m_idx = self._mat_idx(mat)
        R = Euler(rot_euler, "XYZ").to_matrix()
        c = Vector(center)
        closed = abs(arc - math.pi * 2.0) < 1e-4
        steps = n_maj if closed else n_maj + 1
        rings = []
        for i in range(steps):
            a = (i / n_maj) * arc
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
            inext = (i + 1) % n_maj if closed else i + 1
            for j in range(n_min):
                jnext = (j + 1) % n_min
                try:
                    f = self.bm.faces.new((rings[i][j], rings[inext][j], rings[inext][jnext], rings[i][jnext]))
                    f.material_index = m_idx
                    f.smooth = True
                except ValueError:
                    pass
        if not closed:
            for cap_ring in (rings[0][::-1], rings[-1]):
                try:
                    f = self.bm.faces.new(cap_ring)
                    f.material_index = m_idx
                except ValueError:
                    pass

    def add_curved_tube(self, points, radii, wdicts, mat, n_seg=8, flat_ratio=1.0, diamond=False):
        m_idx = self._mat_idx(mat)
        n_pts = len(points)
        rings = []
        prev_u = None
        for i in range(n_pts):
            p = Vector(points[i])
            if i == 0:
                t = (Vector(points[1]) - p).normalized()
            elif i == n_pts - 1:
                t = (p - Vector(points[-2])).normalized()
            else:
                t = (Vector(points[i + 1]) - Vector(points[i - 1])).normalized()
            if prev_u is None:
                alt = Vector((0, 1, 0)) if abs(t.y) < 0.85 else Vector((1, 0, 0))
                u = (alt - t * alt.dot(t)).normalized()
            else:
                u = prev_u - t * prev_u.dot(t)
                if u.length < 1e-5:
                    alt = Vector((0, 1, 0)) if abs(t.y) < 0.85 else Vector((1, 0, 0))
                    u = (alt - t * alt.dot(t)).normalized()
                else:
                    u.normalize()
            prev_u = u
            w = t.cross(u).normalized()

            r = radii[i]
            wd = wdicts[i] if isinstance(wdicts, list) else wdicts
            rv = []
            for k in range(n_seg):
                a = (k / n_seg) * math.pi * 2.0
                ca, sa = math.cos(a), math.sin(a)
                pos = p + u * (ca * r) + w * (sa * r * flat_ratio)
                v = self.bm.verts.new(pos)
                self._bind(v, wd)
                rv.append(v)
            rings.append(rv)

        for i in range(n_pts - 1):
            for k in range(n_seg):
                kn = (k + 1) % n_seg
                try:
                    f = self.bm.faces.new((rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]))
                    f.material_index = m_idx
                    f.smooth = not diamond
                except ValueError:
                    pass
        for cap_ring in (rings[0][::-1], rings[-1]):
            try:
                f = self.bm.faces.new(cap_ring)
                f.material_index = m_idx
            except ValueError:
                pass

    def add_sculpted_ribbon(self, center_pts, half_widths, thickness, binormals, wdicts, mat_main, mat_trim=None):
        m_main = self._mat_idx(mat_main)
        m_trim = self._mat_idx(mat_trim) if mat_trim else m_main
        n_pts = len(center_pts)
        rows = []
        for i in range(n_pts):
            c = Vector(center_pts[i])
            if i == 0:
                t = (Vector(center_pts[1]) - c).normalized()
            elif i == n_pts - 1:
                t = (c - Vector(center_pts[-2])).normalized()
            else:
                t = (Vector(center_pts[i + 1]) - Vector(center_pts[i - 1])).normalized()
            b = Vector(binormals[i])
            b = b - t * b.dot(t)
            if b.length < 1e-5:
                b = Vector((0, 0, 1)) if abs(t.z) < 0.85 else Vector((1, 0, 0))
                b = (b - t * b.dot(t)).normalized()
            else:
                b.normalize()
            nrm = t.cross(b).normalized()

            hw = half_widths[i]
            ht = thickness * 0.5
            wd = wdicts[i] if isinstance(wdicts, list) else wdicts
            pts = [
                c - b * hw + nrm * ht,
                c - b * (hw * 0.84) + nrm * ht,
                c + b * (hw * 0.84) + nrm * ht,
                c + b * hw + nrm * ht,
                c + b * hw - nrm * ht,
                c + b * (hw * 0.84) - nrm * ht,
                c - b * (hw * 0.84) - nrm * ht,
                c - b * hw - nrm * ht,
            ]
            row = []
            for pt in pts:
                v = self.bm.verts.new(pt)
                self._bind(v, wd)
                row.append(v)
            rows.append(row)

        for i in range(n_pts - 1):
            r0, r1 = rows[i], rows[i + 1]
            for j in range(8):
                jn = (j + 1) % 8
                is_edge = j in (0, 2, 3, 4, 6, 7)
                try:
                    f = self.bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                    f.material_index = m_trim if is_edge else m_main
                    f.smooth = True
                except ValueError:
                    pass
        try:
            f0 = self.bm.faces.new(rows[0][::-1])
            f0.material_index = m_trim
            f1 = self.bm.faces.new(rows[-1])
            f1.material_index = m_trim
        except ValueError:
            pass

    def add_monk_head(self, mat_skin, mat_eyes, mat_mandala, mat_lip_brow):
        """Sculpts a noble, serene shaved monk head + neck + tucked elongated ears +
        glowing white-gold eyes + crisp brows/lips + bright 9-dot circular forehead mandala."""
        m_skin = self._mat_idx(mat_skin)

        # 1. Fuller Neck blending cleanly into kimono collar
        n_neck_seg = 22
        n_neck_rings = 6
        neck_rings = []
        for ri in range(n_neck_rings):
            u = ri / (n_neck_rings - 1)
            z = 3.58 + u * 0.28
            y_off = 0.048 - u * 0.032
            rx = 0.132 - 0.014 * math.sin(u * math.pi)
            ry = 0.130 - 0.010 * math.sin(u * math.pi)
            if ri == 0:
                rx, ry = 0.148, 0.142
            w_head = max(0.0, min(1.0, (u - 0.25) / 0.75))
            wd = {"head": 0.15 + 0.75 * w_head, "neck": 0.85 - 0.75 * w_head}
            rv = []
            for si in range(n_neck_seg):
                th = (si / n_neck_seg) * math.pi * 2.0
                v = self.bm.verts.new(Vector((math.cos(th) * rx, y_off + math.sin(th) * ry, z)))
                self._bind(v, wd)
                rv.append(v)
            neck_rings.append(rv)
        for ri in range(n_neck_rings - 1):
            for si in range(n_neck_seg):
                sn = (si + 1) % n_neck_seg
                f = self.bm.faces.new((neck_rings[ri][si], neck_rings[ri][sn], neck_rings[ri + 1][sn], neck_rings[ri + 1][si]))
                f.material_index = m_skin
                f.smooth = True

        # 2. Serene Shaved Monk Cranium & Face
        n_lon = 42
        n_lat = 30
        cx, cy, cz = 0.0, 0.012, 4.020
        head_rings = []
        for ri in range(1, n_lat):
            phi = (ri / n_lat) * math.pi
            sp, cp = math.sin(phi), math.cos(phi)
            rv = []
            for si in range(n_lon):
                th = (si / n_lon) * math.pi * 2.0
                ct, st = math.cos(th), math.sin(th)
                rx, ry, rz = 0.188, 0.222, 0.244
                x = ct * sp * rx
                y = st * sp * ry
                z = cp * rz

                if cp < 0.0:
                    jaw_t = min(1.0, -cp / 0.85)
                    x *= (1.0 - 0.34 * (jaw_t ** 1.35))
                    if st < -0.2:
                        y -= 0.022 * (-st) * math.sin(jaw_t * math.pi * 0.85)
                    if st > 0.0 and cp < -0.45:
                        z += 0.045 * st * ((-cp - 0.45) / 0.55)

                if cp > 0.1 and st > 0.0:
                    y += 0.012 * cp * st

                if st < -0.15:
                    fx = x / 0.188
                    fz = z / 0.244
                    eye_d = min(((abs(fx) - 0.34) / 0.17) ** 2 + ((fz + 0.06) / 0.11) ** 2, 4.0)
                    if eye_d < 1.0:
                        y += 0.020 * (1.0 - eye_d) ** 1.4
                    brow_d = ((abs(fx) - 0.32) / 0.24) ** 2 + ((fz - 0.11) / 0.08) ** 2
                    if brow_d < 1.0:
                        y -= 0.014 * (1.0 - brow_d) ** 1.4
                    cheek_d = ((abs(fx) - 0.50) / 0.25) ** 2 + ((fz + 0.28) / 0.18) ** 2
                    if cheek_d < 1.0:
                        y -= 0.014 * (1.0 - cheek_d) ** 1.4
                    if abs(fx) < 0.19 and -0.38 < fz < 0.14:
                        nx_f = max(0.0, 1.0 - (abs(fx) / 0.16) ** 2)
                        if -0.28 <= fz <= 0.10:
                            t_nose = (0.10 - fz) / 0.38
                            y -= 0.042 * nx_f * (0.28 + 0.72 * math.sin(t_nose * math.pi * 0.62))
                        elif fz < -0.28:
                            t_under = (-0.28 - fz) / 0.10
                            y -= 0.038 * nx_f * max(0.0, 1.0 - t_under)
                    lip_d = (abs(fx) / 0.23) ** 2 + ((fz + 0.54) / 0.08) ** 2
                    if lip_d < 1.0:
                        lip_groove = math.exp(-((fz + 0.545) / 0.016) ** 2)
                        y -= 0.016 * (1.0 - lip_d) * (1.0 - 0.70 * lip_groove)

                v = self.bm.verts.new(Vector((cx + x, cy + y, cz + z)))
                self._bind(v, {"head": 1.0})
                rv.append(v)
            head_rings.append(rv)

        top_v = self.bm.verts.new(Vector((cx, cy, cz + 0.244)))
        bot_v = self.bm.verts.new(Vector((cx, cy - 0.03, cz - 0.236)))
        self._bind(top_v, {"head": 1.0})
        self._bind(bot_v, {"head": 1.0})

        for si in range(n_lon):
            sn = (si + 1) % n_lon
            f = self.bm.faces.new((top_v, head_rings[0][si], head_rings[0][sn]))
            f.material_index = m_skin
            f.smooth = True
            f = self.bm.faces.new((bot_v, head_rings[-1][sn], head_rings[-1][si]))
            f.material_index = m_skin
            f.smooth = True
        for ri in range(len(head_rings) - 1):
            r0, r1 = head_rings[ri], head_rings[ri + 1]
            for si in range(n_lon):
                sn = (si + 1) % n_lon
                f = self.bm.faces.new((r0[si], r1[si], r1[sn], r0[sn]))
                f.material_index = m_skin
                f.smooth = True

        # 3. Tucked Sculpted Elongated Monk Ears
        for side in (-1.0, 1.0):
            self.add_ellipsoid(
                (side * 0.168, 0.012, 3.975),
                0.018,
                0.036,
                0.052,
                {"head": 1.0},
                mat_skin,
                n_seg=12,
                n_rings=8,
                rot_euler=(0.0, side * 0.16, side * -0.14),
            )
            self.add_ellipsoid(
                (side * 0.162, 0.008, 3.902),
                0.014,
                0.020,
                0.040,
                {"head": 1.0},
                mat_skin,
                n_seg=10,
                n_rings=8,
                rot_euler=(0.0, side * 0.10, 0.0),
            )

        # 4. Luminous Glowing White-Gold Almond Eyes + Serene Brows & Gentle Smile Lips
        for side in (-1.0, 1.0):
            ex = side * 0.064
            ey = -0.182
            ez = 4.002
            self.add_ellipsoid(
                (ex, ey, ez),
                0.028,
                0.016,
                0.011,
                {"head": 1.0},
                mat_eyes,
                n_seg=14,
                n_rings=8,
                rot_euler=(0.0, side * -0.10, side * 0.22),
            )
            self.add_curved_tube(
                [
                    (ex - side * 0.032, ey + 0.004, ez - 0.002),
                    (ex, ey - 0.015, ez + 0.012),
                    (ex + side * 0.032, ey + 0.003, ez + 0.004),
                ],
                [0.0028, 0.0046, 0.0022],
                {"head": 1.0},
                mat_lip_brow,
                n_seg=6,
                flat_ratio=0.7,
            )
            self.add_curved_tube(
                [
                    (side * 0.025, -0.194, 4.036),
                    (side * 0.062, -0.186, 4.046),
                    (side * 0.098, -0.168, 4.034),
                ],
                [0.0042, 0.0050, 0.0026],
                {"head": 1.0},
                mat_lip_brow,
                n_seg=6,
                flat_ratio=0.65,
            )

        self.add_curved_tube(
            [
                (-0.036, -0.186, 3.888),
                (-0.016, -0.199, 3.884),
                (0.0, -0.201, 3.886),
                (0.016, -0.199, 3.884),
                (0.036, -0.186, 3.888),
            ],
            [0.0026, 0.0052, 0.0056, 0.0052, 0.0026],
            {"head": 1.0},
            mat_lip_brow,
            n_seg=6,
            flat_ratio=0.7,
        )

        # 5. Crisp 9-Dot Circular Solar Mandala on Forehead (1 center + 8 ring)
        fx_c, fy_c, fz_c = 0.0, -0.196, 4.115
        self.add_ellipsoid(
            (fx_c, fy_c - 0.010, fz_c),
            0.012,
            0.007,
            0.012,
            {"head": 1.0},
            mat_mandala,
            n_seg=10,
            n_rings=6,
            rot_euler=(-0.34, 0.0, 0.0),
        )
        ring_r = 0.042
        for di in range(8):
            ang = (di / 8.0) * math.pi * 2.0
            dx = math.cos(ang) * ring_r
            dz = math.sin(ang) * ring_r
            dy = (dx * dx + dz * dz) * 2.1
            self.add_ellipsoid(
                (fx_c + dx, fy_c + dy - 0.009, fz_c + dz),
                0.0085,
                0.0055,
                0.0085,
                {"head": 1.0},
                mat_mandala,
                n_seg=8,
                n_rings=5,
                rot_euler=(-0.34 + dz * 2.0, 0.0, -dx * 2.0),
            )

    def add_zen_hand(self, side, arm_obj, mat_skin):
        """Sculpts a compact, refined anatomical open Zen palm + 4 fingers + thumb weighted
        cleanly to hand_L/R -> finger_L/R -> fingertip_L/R."""
        s = 1.0 if side == "L" else -1.0
        b_hand = arm_obj.data.bones[f"hand_{side}"]
        b_fore = arm_obj.data.bones[f"forearm_{side}"]
        wrist = b_hand.head_local.copy()
        fore_dir = (b_hand.head_local - b_fore.head_local).normalized()

        fwd = b_hand.tail_local - b_hand.head_local
        fwd = (fwd.normalized() * 0.50 + fore_dir * 0.50).normalized() if fwd.length > 1e-4 else fore_dir
        palm_n = Vector((-s * 0.65, -0.75, 0.15)).normalized()
        palm_n = (palm_n - fwd * palm_n.dot(fwd)).normalized()
        across = fwd.cross(palm_n).normalized()

        w_hand = {f"hand_{side}": 1.0}
        w_fing = {f"hand_{side}": 0.25, f"finger_{side}": 0.75}
        w_tip = {f"finger_{side}": 0.25, f"fingertip_{side}": 0.75}

        # Palm starts cleanly at wrist cuff opening so entire open Zen hand & fingers emerge gracefully!
        palm_start = wrist + fwd * 0.055
        self.add_curved_tube(
            [wrist - fwd * 0.03, palm_start, palm_start + fwd * 0.065],
            [0.052, 0.048, 0.054],
            [{f"forearm_{side}": 0.6, f"hand_{side}": 0.4}, w_hand, w_hand],
            mat_skin,
            n_seg=10,
            flat_ratio=0.55,
        )

        palm_c = palm_start + fwd * 0.060
        self.add_ellipsoid(
            palm_c,
            0.056,
            0.026,
            0.064,
            w_hand,
            mat_skin,
            n_seg=12,
            n_rings=8,
            rot_euler=(0.0, s * -0.45, 0.0),
        )

        for lat_off, flen, frad in [
            (-0.036, 0.095, 0.0135),
            (-0.012, 0.106, 0.0140),
            (0.012, 0.100, 0.0132),
            (0.034, 0.082, 0.0118),
        ]:
            base = palm_start + fwd * 0.100 + across * (lat_off * s)
            mid = base + fwd * (flen * 0.52) + palm_n * 0.005
            tip = base + fwd * flen + palm_n * 0.010
            self.add_curved_tube(
                [base, mid, tip],
                [frad, frad * 0.85, frad * 0.55],
                [w_hand, w_fing, w_tip],
                mat_skin,
                n_seg=8,
                flat_ratio=0.88,
            )

        t_base = palm_start + fwd * 0.042 + across * (-0.044 * s) + palm_n * 0.008
        t_mid = t_base + fwd * 0.038 + across * (-0.020 * s) + palm_n * 0.012
        t_tip = t_mid + fwd * 0.030 + across * (-0.008 * s) + palm_n * 0.008
        self.add_curved_tube(
            [t_base, t_mid, t_tip],
            [0.016, 0.013, 0.009],
            [w_hand, w_fing, w_fing],
            mat_skin,
            n_seg=8,
            flat_ratio=0.90,
        )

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
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm_obj
        return obj


def build_dzumamoto_v6():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=SOHEI_GLB)

    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    assert arm is not None, "Could not find Sohei armature!"

    if arm.animation_data:
        for tr in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(tr)
        arm.animation_data.action = None
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm.pose.bones:
        pb.custom_shape = None
        pb.rotation_mode = "XYZ"
        pb.location = (0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()

    keep_objs = {arm.name, "Cube.030"}
    for obj in list(bpy.data.objects):
        if obj.name not in keep_objs:
            bpy.data.objects.remove(obj, do_unlink=True)
    bpy.ops.outliner.orphans_purge(do_recursive=True)

    body_obj = bpy.data.objects.get("Cube.030")
    assert body_obj is not None
    body_obj.name = "Dzumamoto_Body"

    clean_subdivide_and_strip_fists(body_obj)
    for mat in body_obj.data.materials:
        restyle_sohei_body_material(mat)
    bpy.context.view_layer.update()

    # 3. Celestial Ornament Bones
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb_chest = arm.data.edit_bones.get("chest")
    assert eb_chest is not None

    eb_halo = arm.data.edit_bones.new("SolarHalo")
    eb_halo.head = Vector((0.0, 0.30, 4.02))
    eb_halo.tail = Vector((0.0, 0.30, 4.46))
    eb_halo.parent = eb_chest

    eb_orbs = arm.data.edit_bones.new("OrbRing")
    eb_orbs.head = Vector((0.0, -0.18, 3.24))
    eb_orbs.tail = Vector((0.0, -0.18, 3.68))
    eb_orbs.parent = eb_chest

    eb_hag_l = arm.data.edit_bones.new("Hagoromo_L")
    eb_hag_l.head = Vector((0.46, 0.08, 3.24))
    eb_hag_l.tail = Vector((0.80, -0.06, 3.62))
    eb_hag_l.parent = eb_chest

    eb_hag_r = arm.data.edit_bones.new("Hagoromo_R")
    eb_hag_r.head = Vector((-0.46, 0.08, 3.24))
    eb_hag_r.tail = Vector((-0.80, -0.06, 3.62))
    eb_hag_r.parent = eb_chest
    bpy.ops.object.mode_set(mode="OBJECT")

    # 4. Warm Luminous PBR Materials
    m_skin = make_pbr_mat(
        "Mat_Dzumamoto_Skin",
        (0.98, 0.81, 0.48, 1.0),
        rough_val=0.32,
        metal_val=0.0,
        emissive_rgb=(1.0, 0.78, 0.36),
        emissive_str=0.16,
    )
    m_lip_brow = make_pbr_mat(
        "Mat_Dzumamoto_FaceDetail",
        (0.50, 0.32, 0.14, 1.0),
        rough_val=0.38,
        metal_val=0.10,
    )
    m_eyes = make_pbr_mat(
        "Mat_Dzumamoto_Eyes",
        (1.0, 0.98, 0.84, 1.0),
        rough_val=0.06,
        metal_val=0.0,
        emissive_rgb=(1.0, 0.88, 0.42),
        emissive_str=3.8,
    )
    m_gold = make_pbr_mat(
        "Mat_Dzumamoto_Gold",
        (0.98, 0.78, 0.20, 1.0),
        rough_val=0.22,
        metal_val=0.88,
        emissive_rgb=(1.0, 0.72, 0.16),
        emissive_str=0.28,
        double_sided=True,
    )
    m_gold_dot = make_pbr_mat(
        "Mat_Dzumamoto_MandalaGold",
        (0.98, 0.74, 0.14, 1.0),
        rough_val=0.20,
        metal_val=0.60,
        emissive_rgb=(1.0, 0.64, 0.06),
        emissive_str=1.1,
    )
    m_indigo = make_pbr_mat(
        "Mat_Dzumamoto_IndigoKesa",
        (0.11, 0.13, 0.38, 1.0),
        rough_val=0.56,
        metal_val=0.05,
        emissive_rgb=(0.08, 0.11, 0.32),
        emissive_str=0.06,
        double_sided=True,
    )
    m_ribbon = make_pbr_mat(
        "Mat_Dzumamoto_HagoromoSilk",
        (0.99, 0.94, 0.78, 1.0),
        rough_val=0.36,
        metal_val=0.12,
        emissive_rgb=(1.0, 0.84, 0.46),
        emissive_str=0.18,
        double_sided=True,
    )
    m_orb_core = make_pbr_mat(
        "Mat_Dzumamoto_OrbCore",
        (1.0, 0.86, 0.32, 1.0),
        rough_val=0.10,
        metal_val=0.0,
        emissive_rgb=(1.0, 0.68, 0.08),
        emissive_str=2.6,
    )
    m_orb_halo = make_pbr_mat(
        "Mat_Dzumamoto_OrbFlare",
        (1.0, 0.72, 0.12, 1.0),
        rough_val=0.18,
        metal_val=0.45,
        emissive_rgb=(1.0, 0.56, 0.06),
        emissive_str=1.6,
    )

    sc = MeshSculptor("Dzumamoto_Regalia")

    # 5a. Head & Open Zen Hands
    sc.add_monk_head(m_skin, m_eyes, m_gold_dot, m_lip_brow)
    sc.add_zen_hand("L", arm, m_skin)
    sc.add_zen_hand("R", arm, m_skin)

    # 5b. Surface-Snapped 24k Gold Brocade Stole + Sleeve Cuff Bands
    for side in (-1.0, 1.0):
        raw_stole = [
            (side * 0.14, 0.20, 3.66),
            (side * 0.22, 0.02, 3.60),
            (side * 0.23, -0.34, 3.44),
            (side * 0.19, -0.45, 3.16),
            (side * 0.16, -0.44, 2.84),
            (side * 0.14, -0.42, 2.52),
        ]
        snapped = [snap_to_body_surface_with_normal(body_obj, p, offset=0.022) for p in raw_stole]
        stole_pts = [x[0] for x in snapped]
        stole_nrms = [x[1] for x in snapped]
        stole_bn = compute_surface_ribbon_binormals(stole_pts, stole_nrms)
        stole_w = [0.040, 0.052, 0.056, 0.054, 0.048, 0.044]
        stole_wd = [
            {"neck": 0.25, "chest": 0.75},
            {"chest": 0.65, ("shoulder_L" if side > 0 else "shoulder_R"): 0.35},
            {"chest": 0.85, ("shoulder_L" if side > 0 else "shoulder_R"): 0.15},
            {"chest": 0.80, "spine1": 0.20},
            {"spine1": 0.70, "spine": 0.30},
            {"spine": 0.80, "hip": 0.20},
        ]
        sc.add_sculpted_ribbon(stole_pts, stole_w, 0.016, stole_bn, stole_wd, m_gold, m_gold)

        # Gold sleeve cuff tightly aligned to forearm wrist
        sgn_fore = f"forearm_{'L' if side > 0 else 'R'}"
        b_hand = arm.data.bones[f"hand_{'L' if side > 0 else 'R'}"]
        b_fore = arm.data.bones[sgn_fore]
        f_dir = (b_hand.head_local - b_fore.head_local).normalized()
        cuff_pos = b_hand.head_local - f_dir * 0.045
        cuff_rot = f_dir.to_track_quat("Z", "Y").to_euler("XYZ")
        sc.add_torus(cuff_pos, 0.125, 0.015, cuff_rot, {sgn_fore: 1.0}, m_gold, n_maj=24, n_min=6)

    # 5b-2. Crossed Ivory & Gold Kimono V-Collar framing Neck Base (matching icon!)
    m_ivory_collar = make_pbr_mat(
        "Mat_Dzumamoto_IvoryCollar",
        (0.99, 0.96, 0.88, 1.0),
        rough_val=0.46,
        metal_val=0.04,
        emissive_rgb=(1.0, 0.92, 0.72),
        emissive_str=0.08,
        double_sided=True,
    )
    for side in (-1.0, 1.0):
        raw_col = [
            (side * 0.08, 0.16, 3.66),
            (side * 0.14, 0.02, 3.63),
            (side * 0.12, -0.18, 3.55),
            (side * 0.04, -0.34, 3.38),
            (-side * 0.05, -0.40, 3.22),
        ]
        sn_col = [snap_to_body_surface_with_normal(body_obj, p, offset=0.026) for p in raw_col]
        col_pts = [x[0] for x in sn_col]
        col_nrms = [x[1] for x in sn_col]
        col_bn = compute_surface_ribbon_binormals(col_pts, col_nrms)
        col_w = [0.038, 0.042, 0.044, 0.042, 0.036]
        col_wd = [{"neck": 0.4, "chest": 0.6}, {"chest": 0.9, "neck": 0.1}, {"chest": 1.0}, {"chest": 1.0}, {"chest": 0.9, "spine1": 0.1}]
        sc.add_sculpted_ribbon(col_pts, col_w, 0.016, col_bn, col_wd, m_ivory_collar, m_gold)

    # 5c. Surface-Aligned Royal Twilight-Indigo Diagonal Monastic Kesa Sash (+X left shoulder -> -X right waist)
    # Densely sampled so it hugs every torso fold cleanly with zero cloth poke-through!
    raw_kesa_ctrl = [
        (0.24, 0.22, 3.56),
        (0.26, 0.08, 3.57),
        (0.26, -0.08, 3.52),
        (0.23, -0.26, 3.40),
        (0.17, -0.40, 3.26),
        (0.08, -0.45, 3.10),
        (-0.02, -0.46, 2.94),
        (-0.12, -0.45, 2.78),
        (-0.22, -0.40, 2.63),
        (-0.31, -0.26, 2.52),
        (-0.32, -0.05, 2.51),
        (-0.31, 0.14, 2.52),
        (-0.22, 0.28, 2.66),
        (-0.10, 0.34, 2.86),
        (0.04, 0.33, 3.12),
        (0.16, 0.28, 3.36),
        (0.23, 0.24, 3.52),
    ]
    snapped_k = [snap_to_body_surface_with_normal(body_obj, p, offset=0.038) for p in raw_kesa_ctrl]
    kesa_pts = [x[0] for x in snapped_k]
    kesa_nrms = [x[1] for x in snapped_k]
    kesa_bn = compute_surface_ribbon_binormals(kesa_pts, kesa_nrms)
    kesa_w = [0.10, 0.108, 0.115, 0.122, 0.128, 0.134, 0.136, 0.134, 0.128, 0.118, 0.112, 0.110, 0.114, 0.118, 0.116, 0.110, 0.102]
    kesa_wd = [
        {"chest": 0.75, "shoulder_L": 0.25},
        {"chest": 0.70, "shoulder_L": 0.30},
        {"chest": 0.75, "shoulder_L": 0.25},
        {"chest": 0.85, "shoulder_L": 0.15},
        {"chest": 0.85, "spine1": 0.15},
        {"chest": 0.70, "spine1": 0.30},
        {"chest": 0.50, "spine1": 0.50},
        {"spine1": 0.65, "spine": 0.35},
        {"spine1": 0.45, "spine": 0.55},
        {"spine": 0.70, "hip": 0.30},
        {"spine": 0.70, "hip": 0.30},
        {"spine": 0.70, "hip": 0.30},
        {"spine1": 0.60, "spine": 0.40},
        {"spine1": 0.70, "chest": 0.30},
        {"chest": 0.75, "spine1": 0.25},
        {"chest": 0.80, "shoulder_L": 0.20},
        {"chest": 0.75, "shoulder_L": 0.25},
    ]
    sc.add_sculpted_ribbon(kesa_pts, kesa_w, 0.022, kesa_bn, kesa_wd, m_indigo, m_gold)

    # Sculpted Imperial Gold Ring Clasp on left chest fastening the kesa sash
    clasp_pos, clasp_nrm = snap_to_body_surface_with_normal(body_obj, (0.20, -0.44, 3.26), offset=0.056)
    clasp_rot = clasp_nrm.to_track_quat("Z", "Y").to_euler("XYZ")
    sc.add_torus(clasp_pos, 0.072, 0.017, clasp_rot, {"chest": 1.0}, m_gold, n_maj=28, n_min=8)
    sc.add_ellipsoid(clasp_pos, 0.032, 0.032, 0.018, {"chest": 1.0}, m_gold_dot, n_seg=12, n_rings=8, rot_euler=clasp_rot)

    # Surface-Aligned Waist Obi Sash
    obi_pts, obi_nrms, obi_w, obi_wd = [], [], [], []
    n_obi = 24
    for oi in range(n_obi + 1):
        a = (oi / n_obi) * math.pi * 2.0
        p, n = snap_to_body_surface_with_normal(body_obj, (math.cos(a) * 0.46, math.sin(a) * 0.46, 2.47), offset=0.026)
        obi_pts.append(p)
        obi_nrms.append(n)
        obi_w.append(0.068)
        obi_wd.append({"spine": 0.65, "spine1": 0.35})
    obi_bn = compute_surface_ribbon_binormals(obi_pts, obi_nrms)
    sc.add_sculpted_ribbon(obi_pts, obi_w, 0.018, obi_bn, obi_wd, m_indigo, m_gold)

    obi_med, _ = snap_to_body_surface_with_normal(body_obj, (0.0, -0.44, 2.47), offset=0.044)
    sc.add_ellipsoid(obi_med, 0.068, 0.026, 0.068, {"spine": 0.65, "spine1": 0.35}, m_gold, n_seg=16, n_rings=10)

    # 5d. Flowing S-Wave Celestial Hagoromo Silk Scarf Ribbons
    for side in (-1.0, 1.0):
        hag_name = "Hagoromo_L" if side > 0 else "Hagoromo_R"
        rib_pts, rib_w, rib_bn, rib_wd = [], [], [], []
        n_rib = 24
        for ri in range(n_rib):
            u = ri / (n_rib - 1)
            # Graceful undulating S-wave scarf curving up around elbows & flaring softly at tips
            wave = math.sin(u * math.pi * 2.3) * 0.085 * math.sin(u * math.pi)
            rx = side * (0.28 + 0.62 * math.sin(u * math.pi * 0.78) + wave)
            ry = 0.22 - 0.32 * math.sin(u * math.pi * 0.75) + 0.22 * (u ** 1.6)
            rz = 2.62 + 0.35 * u + 0.85 * (u ** 1.35) + 0.06 * math.sin(u * math.pi * 2.0)
            rib_pts.append((rx, ry, rz))
            w_val = 0.036 + 0.028 * math.sin(u * math.pi * 0.92)
            if u > 0.80:
                w_val *= max(0.22, 1.0 - (u - 0.80) / 0.20 * 0.78)
            rib_w.append(w_val)
            rib_bn.append((side * 0.75, -0.58, 0.25))
            if u < 0.25:
                rib_wd.append({"spine1": 0.6 * (1.0 - u / 0.25), "chest": 0.4 + 0.6 * (u / 0.25)})
            else:
                wh = min(1.0, (u - 0.25) / 0.45)
                rib_wd.append({"chest": 1.0 - wh, hag_name: wh})
        sc.add_sculpted_ribbon(rib_pts, rib_w, 0.013, rib_bn, rib_wd, m_ribbon, m_gold)

    # 5e. Ornate Spiked Amaterasu Golden Sun-Ray Mandala Halo (SolarHalo bone)
    hy, hz = 0.30, 4.02
    sc.add_torus((0.0, hy, hz), 0.54, 0.028, (math.pi * 0.5, 0.0, 0.0), {"SolarHalo": 1.0}, m_gold, n_maj=48, n_min=8)
    sc.add_torus((0.0, hy, hz), 0.46, 0.013, (math.pi * 0.5, 0.0, 0.0), {"SolarHalo": 1.0}, m_gold, n_maj=44, n_min=6)
    sc.add_torus((0.0, hy, hz), 0.50, 0.010, (math.pi * 0.5, 0.0, 0.0), {"SolarHalo": 1.0}, m_orb_core, n_maj=44, n_min=6)

    for si in range(8):
        ang = (si / 8.0) * math.pi * 2.0 + math.pi * 0.5
        is_cardinal = (si % 2 == 0)
        r_in = 0.525
        r_out = 1.00 if is_cardinal else 0.86
        pts, rads = [], []
        for k in range(5):
            u = k / 4.0
            rr = r_in + (r_out - r_in) * u
            pts.append((math.cos(ang) * rr, hy, hz + math.sin(ang) * rr))
            w_ray = (0.054 if is_cardinal else 0.040) * (1.0 - 0.90 * (u ** 1.15))
            rads.append(max(0.003, w_ray))
        sc.add_curved_tube(pts, rads, {"SolarHalo": 1.0}, m_gold, n_seg=4, flat_ratio=0.45, diamond=True)

        for curl_side in (-1.0, 1.0):
            c_pts, c_rads = [], []
            for k in range(7):
                u = k / 6.0
                a_c = ang + curl_side * (0.078 + 0.055 * math.sin(u * math.pi * 1.1))
                rr = 0.545 + 0.135 * u - 0.035 * (u ** 2)
                c_pts.append((math.cos(a_c) * rr, hy, hz + math.sin(a_c) * rr))
                c_rads.append(0.017 * (1.0 - 0.72 * u))
            sc.add_curved_tube(c_pts, c_rads, {"SolarHalo": 1.0}, m_gold, n_seg=5, flat_ratio=0.55)

    for si in range(8):
        base_ang = (si / 8.0) * math.pi * 2.0 + math.pi * 0.5
        for sub in (0.36, 0.64):
            ang0 = base_ang + sub * (math.pi * 2.0 / 8.0)
            wave_dir = 1.0 if sub < 0.5 else -1.0
            f_pts, f_rads = [], []
            r_in, r_out = 0.535, 0.78
            for k in range(8):
                u = k / 7.0
                rr = r_in + (r_out - r_in) * u
                wiggle = wave_dir * 0.042 * math.sin(u * math.pi * 1.65)
                a_f = ang0 + wiggle
                f_pts.append((math.cos(a_f) * rr, hy, hz + math.sin(a_f) * rr))
                f_rads.append(max(0.0025, 0.025 * (1.0 - 0.88 * (u ** 1.1))))
            sc.add_curved_tube(f_pts, f_rads, {"SolarHalo": 1.0}, m_gold, n_seg=5, flat_ratio=0.45)

    # 5f. 9 Luminous Golden Solar Orbs in Horseshoe Arc framing Chest & Shoulders (OrbRing bone)
    for oi in range(9):
        s = (oi - 4) / 4.0
        ang = s * math.radians(108)
        ox = math.sin(ang) * 0.70
        oy = -0.58 * math.cos(ang * 0.78) - 0.04
        oz = 2.94 + 0.70 * (1.0 - math.cos(ang * 0.88))
        orb_r = 0.088 - 0.012 * abs(s)
        sc.add_ellipsoid((ox, oy, oz), orb_r, orb_r, orb_r, {"OrbRing": 1.0}, m_orb_core, n_seg=14, n_rings=10)
        sc.add_torus(
            (ox, oy, oz),
            orb_r * 1.24,
            0.009,
            (math.radians(78), s * 0.45, ang * 0.35),
            {"OrbRing": 1.0},
            m_orb_halo,
            n_maj=18,
            n_min=5,
        )

    regalia_obj = sc.build_obj(arm)
    regalia_obj.data.polygons.foreach_set("use_smooth", [True] * len(regalia_obj.data.polygons))

    # 6. Pose helpers
    def set_world_rot(pb, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
        R = pb.bone.matrix_local.to_3x3()
        Mx = Matrix.Rotation(math.radians(rx_deg), 3, "X")
        My = Matrix.Rotation(math.radians(ry_deg), 3, "Y")
        Mz = Matrix.Rotation(math.radians(rz_deg), 3, "Z")
        M_w = Mz @ Mx @ My
        M_l = R.inverted() @ M_w @ R
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = M_l.to_euler("XYZ")

    def set_world_loc(pb, wx=0.0, wy=0.0, wz=0.0):
        R = pb.bone.matrix_local.to_3x3()
        pb.location = R.inverted() @ Vector((wx, wy, wz))

    def apply_levitating_legs(pb, z_lift=0.44, forward_lean=0.0):
        set_world_loc(pb["hip"], 0.0, 0.0, z_lift)
        set_world_rot(pb["hip"], forward_lean, 0.0, 0.0)
        set_world_rot(pb["thigh_L"], -14, -4, 4)
        set_world_rot(pb["leg_L"], 24, 0, 0)
        set_world_rot(pb["foot_L"], 18, 0, 0)
        set_world_rot(pb["thigh_R"], -10, 4, -4)
        set_world_rot(pb["leg_R"], 20, 0, 0)
        set_world_rot(pb["foot_R"], 18, 0, 0)

    keyed_bones = {
        "hip", "spine", "spine1", "chest", "neck", "head",
        "cape1", "cape2", "cape3",
        "SolarHalo", "OrbRing", "Hagoromo_L", "Hagoromo_R",
        "shoulder_L", "arm_L", "forearm_L", "hand_L", "finger_L", "fingertip_L",
        "shoulder_R", "arm_R", "forearm_R", "hand_R", "finger_R", "fingertip_R",
        "thigh_L", "leg_L", "foot_L", "thigh_R", "leg_R", "foot_R",
    }

    def bake_clip(name, total_frames, pose_fn, fps=24):
        bpy.context.view_layer.objects.active = arm
        bpy.ops.object.mode_set(mode="POSE")
        act = bpy.data.actions.new(name=name)
        arm.animation_data_create()
        arm.animation_data.action = act
        bpy.context.scene.render.fps = fps
        for f in range(1, total_frames + 1):
            t = (f - 1) / max(1, total_frames - 1)
            for pb in arm.pose.bones:
                pb.rotation_mode = "XYZ"
                pb.location = (0, 0, 0)
                pb.rotation_euler = (0, 0, 0)
                pb.scale = (1, 1, 1)
            pose_fn(arm.pose.bones, t)
            for pb in arm.pose.bones:
                if pb.name in keyed_bones:
                    pb.keyframe_insert(data_path="rotation_euler", frame=f)
                    if pb.name in ("hip", "OrbRing", "SolarHalo"):
                        pb.keyframe_insert(data_path="location", frame=f)
                        pb.keyframe_insert(data_path="scale", frame=f)
        track = arm.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, act)
        strip.action_frame_start = 1
        strip.action_frame_end = total_frames
        arm.animation_data.action = None
        bpy.ops.object.mode_set(mode="OBJECT")

    # 7. All 9 Graceful Celestial Animations
    # 1) Idle (1.50s = 36f): serene Zen Gassho/Dhyana posture clearly framing the chest & orbs
    def pose_idle(pb, t):
        w = t * math.pi * 2.0
        bob = math.sin(w) * 0.08
        apply_levitating_legs(pb, 0.44 + bob, math.sin(w) * 1.5)
        set_world_rot(pb["spine"], 1.5 + math.sin(w) * 1.5, 0, 0)
        set_world_rot(pb["chest"], 1.5 + math.cos(w) * 1.5, 0, 0)
        set_world_rot(pb["head"], -2.0 + math.sin(w - 0.4) * 2.0, 0, math.sin(w) * 2.5)
        set_world_rot(pb["SolarHalo"], 0, t * 45.0, 0)
        set_world_loc(pb["OrbRing"], 0, 0, math.sin(w + 0.6) * 0.06)
        set_world_rot(pb["OrbRing"], math.sin(w) * 3.0, math.cos(w) * 3.0, math.sin(w) * 7.0)
        # Serene Zen poise: forearms gracefully tucked forward at waist/lower chest, palms poised calmly
        set_world_rot(pb["shoulder_L"], 0, -4, 4)
        set_world_rot(pb["arm_L"], -14, 14, -12)
        set_world_rot(pb["forearm_L"], -54, -18, -32)
        set_world_rot(pb["hand_L"], 8, -22, -16)
        set_world_rot(pb["shoulder_R"], 0, 4, -4)
        set_world_rot(pb["arm_R"], -24, -12, 12)
        set_world_rot(pb["forearm_R"], -70, 18, 28)
        set_world_rot(pb["hand_R"], -10, 22, 16)
        set_world_rot(pb["Hagoromo_L"], math.sin(w) * 5.0, math.cos(w) * 4.0, math.sin(w) * 3.0)
        set_world_rot(pb["Hagoromo_R"], math.sin(w + 0.5) * 5.0, -math.cos(w + 0.5) * 4.0, -math.sin(w) * 3.0)
        set_world_rot(pb["cape1"], 8 + math.sin(w) * 4, 0, 0)
        set_world_rot(pb["cape2"], 10 + math.cos(w) * 5, 0, 0)

    # 2) Walk (1.00s = 24f)
    def pose_walk(pb, t):
        w = t * math.pi * 2.0
        apply_levitating_legs(pb, 0.56 + math.sin(w) * 0.08, 9.0 + math.sin(w) * 2.0)
        set_world_rot(pb["spine"], 4, 0, 0)
        set_world_rot(pb["chest"], 5, 0, 0)
        set_world_rot(pb["head"], -10, 0, 0)
        set_world_rot(pb["SolarHalo"], -8, t * 90.0, 0)
        set_world_loc(pb["OrbRing"], 0, 0, math.sin(w) * 0.06)
        set_world_rot(pb["OrbRing"], -6, math.sin(w) * 4.0, math.cos(w) * 10.0)
        set_world_rot(pb["arm_L"], -14, 14, -10)
        set_world_rot(pb["forearm_L"], -54, -14, -26)
        set_world_rot(pb["arm_R"], -14, -14, 10)
        set_world_rot(pb["forearm_R"], -54, 14, 26)
        set_world_rot(pb["Hagoromo_L"], 14 + math.sin(w) * 6, -6, 6)
        set_world_rot(pb["Hagoromo_R"], 14 + math.cos(w) * 6, 6, -6)
        set_world_rot(pb["cape1"], 22 + math.sin(w) * 6, 0, 0)
        set_world_rot(pb["cape2"], 18 + math.cos(w) * 7, 0, 0)

    # 3) Run (0.83s = 20f)
    def pose_run(pb, t):
        w = t * math.pi * 2.0
        apply_levitating_legs(pb, 0.70 + math.sin(w) * 0.09, 16.0)
        set_world_rot(pb["spine"], 7, 0, 0)
        set_world_rot(pb["chest"], 7, 0, 0)
        set_world_rot(pb["head"], -16, 0, 0)
        set_world_rot(pb["SolarHalo"], -12, t * 180.0, 0)
        set_world_rot(pb["OrbRing"], -10, 0, t * 360.0)
        set_world_rot(pb["arm_L"], 18, -16, 20)
        set_world_rot(pb["forearm_L"], -16, 0, 8)
        set_world_rot(pb["arm_R"], 18, 16, -20)
        set_world_rot(pb["forearm_R"], -16, 0, -8)
        set_world_rot(pb["Hagoromo_L"], 26 + math.sin(w) * 8, -10, 12)
        set_world_rot(pb["Hagoromo_R"], 26 + math.cos(w) * 8, 10, -12)
        set_world_rot(pb["cape1"], 34 + math.sin(w) * 8, 0, 0)
        set_world_rot(pb["cape2"], 26 + math.cos(w) * 8, 0, 0)

    # 4) Attack (0.83s = 20f)
    def pose_attack(pb, t):
        snap = math.sin(min(1.0, max(0.0, (t - 0.12) / 0.56)) * math.pi)
        apply_levitating_legs(pb, 0.54 + snap * 0.14, 7 * snap)
        set_world_rot(pb["spine"], 5 * snap, 0, -16 * snap)
        set_world_rot(pb["chest"], 4 * snap, 0, -14 * snap)
        set_world_rot(pb["head"], -6 * snap, 0, 20 * snap)
        set_world_rot(pb["SolarHalo"], 0, t * 180.0, 0)
        set_world_rot(pb["OrbRing"], 0, 0, t * 360.0)
        pb["OrbRing"].scale = (1.0 + 0.18 * snap, 1.0 + 0.18 * snap, 1.0 + 0.18 * snap)
        set_world_rot(pb["arm_R"], -78 * snap - 22 * (1 - snap), 8, -12)
        set_world_rot(pb["forearm_R"], -10 * snap - 58 * (1 - snap), 0, 0)
        set_world_rot(pb["hand_R"], -28 * snap, 0, 0)
        set_world_rot(pb["arm_L"], -54 * snap - 18 * (1 - snap), 10, -16)
        set_world_rot(pb["forearm_L"], -28 * snap - 54 * (1 - snap), -12, -20)
        set_world_rot(pb["hand_L"], -22 * snap, 0, 0)
        set_world_rot(pb["Hagoromo_L"], 18 * snap, -8 * snap, 8 * snap)
        set_world_rot(pb["Hagoromo_R"], 18 * snap, 8 * snap, -8 * snap)
        set_world_rot(pb["cape1"], 14 + 16 * snap, 0, 0)

    # 5) Attack2 (0.83s = 20f)
    def pose_attack2(pb, t):
        snap = math.sin(min(1.0, max(0.0, (t - 0.10) / 0.62)) * math.pi)
        sweep = -1.0 + 2.0 * min(1.0, max(0.0, (t - 0.12) / 0.56))
        apply_levitating_legs(pb, 0.54 + snap * 0.14, 6 * snap)
        set_world_rot(pb["spine"], 4 * snap, 0, 24 * sweep * snap)
        set_world_rot(pb["chest"], 4 * snap, 0, 20 * sweep * snap)
        set_world_rot(pb["head"], -5 * snap, 0, -22 * sweep * snap)
        set_world_rot(pb["SolarHalo"], 0, -t * 180.0, 0)
        set_world_rot(pb["OrbRing"], 0, 0, -t * 360.0)
        set_world_rot(pb["arm_L"], -72 * snap - 18 * (1 - snap), -14, 18 * snap)
        set_world_rot(pb["forearm_L"], -14 * snap - 52 * (1 - snap), 0, 0)
        set_world_rot(pb["hand_L"], -24 * snap, 0, 0)
        set_world_rot(pb["arm_R"], -32 * snap - 18 * (1 - snap), 24 * snap, -28 * snap)
        set_world_rot(pb["forearm_R"], -46, -16, -20)
        set_world_rot(pb["Hagoromo_L"], 16 * snap, -12 * snap, 10 * snap)
        set_world_rot(pb["Hagoromo_R"], 16 * snap, 12 * snap, -10 * snap)
        set_world_rot(pb["cape1"], 14 + 16 * snap, 0, 0)

    # 6) CastSlam (0.83s = 20f): Gassho prayer mudra at chest -> sweeps both arms outward
    def pose_cast_slam(pb, t):
        if t < 0.35:
            p = math.sin((t / 0.35) * math.pi * 0.5)
            out = 0.0
        else:
            p = 1.0 - min(1.0, (t - 0.35) / 0.65)
            out = math.sin(min(1.0, (t - 0.35) / 0.45) * math.pi)
        apply_levitating_legs(pb, 0.52 + 0.32 * out + 0.10 * p, -5 * out)
        set_world_rot(pb["spine"], 4 * p - 7 * out, 0, 0)
        set_world_rot(pb["head"], 5 * p - 9 * out, 0, 0)
        set_world_rot(pb["SolarHalo"], 0, t * 360.0, 0)
        set_world_rot(pb["OrbRing"], 0, 0, t * 540.0)
        pb["OrbRing"].scale = (1.0 - 0.16 * p + 0.36 * out, 1.0 - 0.16 * p + 0.36 * out, 1.0 - 0.16 * p + 0.36 * out)
        set_world_rot(pb["arm_L"], -32 * p - 66 * out, 14 * p - 16 * out, -22 * p + 44 * out)
        set_world_rot(pb["forearm_L"], -74 * p - 12 * out, -22 * p, -34 * p + 14 * out)
        set_world_rot(pb["arm_R"], -32 * p - 66 * out, -14 * p + 16 * out, 22 * p - 44 * out)
        set_world_rot(pb["forearm_R"], -74 * p - 12 * out, 22 * p, 34 * p - 14 * out)
        set_world_rot(pb["Hagoromo_L"], 24 * out, -14 * out, 18 * out)
        set_world_rot(pb["Hagoromo_R"], 24 * out, 14 * out, -18 * out)
        set_world_rot(pb["cape1"], 10 + 28 * out, 0, 0)

    # 7) CastSummon (1.08s = 26f)
    def pose_cast_summon(pb, t):
        s = math.sin(t * math.pi)
        apply_levitating_legs(pb, 0.52 + 0.54 * s, -6 * s)
        set_world_rot(pb["spine"], -6 * s, 0, 0)
        set_world_rot(pb["chest"], -4 * s, 0, 0)
        set_world_rot(pb["head"], -10 * s, 0, -6 * s)
        set_world_rot(pb["SolarHalo"], 0, t * 360.0, 0)
        halo_s = 1.0 + 0.12 * math.sin(t * math.pi * 2.0)
        pb["SolarHalo"].scale = (halo_s, halo_s, halo_s)
        set_world_rot(pb["OrbRing"], 0, 0, t * 720.0)
        pb["OrbRing"].scale = (1.0 + 0.32 * s, 1.0 + 0.32 * s, 1.0 + 0.32 * s)
        set_world_rot(pb["arm_L"], -26 * s - 16 * (1 - s), 12, -16)
        set_world_rot(pb["forearm_L"], -72 * s - 54 * (1 - s), -18, -30)
        set_world_rot(pb["arm_R"], -124 * s - 22 * (1 - s), 18 * s, -22 * s)
        set_world_rot(pb["forearm_R"], -22 * s - 64 * (1 - s), -8 * s, 0)
        set_world_rot(pb["hand_R"], -14 * s, 0, 0)
        set_world_rot(pb["Hagoromo_L"], 18 * s, -10 * s, 14 * s)
        set_world_rot(pb["Hagoromo_R"], 22 * s, 12 * s, -16 * s)
        set_world_rot(pb["cape1"], 12 + 26 * s, 0, 0)

    # 8) CastDevour (1.67s = 40f)
    def pose_cast_devour(pb, t):
        s = (
            math.sin((t / 0.24) * math.pi * 0.5)
            if t < 0.24
            else (1.0 if t < 0.78 else math.cos(((t - 0.78) / 0.22) * math.pi * 0.5))
        )
        apply_levitating_legs(pb, 0.54 + 0.92 * s + math.sin(t * math.pi * 4.0) * 0.06 * s, -8 * s)
        set_world_rot(pb["spine"], -8 * s, 0, 0)
        set_world_rot(pb["chest"], -5 * s, 0, 0)
        set_world_rot(pb["head"], -11 * s, 0, 0)
        set_world_rot(pb["SolarHalo"], 0, t * 720.0, 0)
        set_world_rot(pb["OrbRing"], 0, 0, t * 1080.0)
        set_world_loc(pb["OrbRing"], 0, 0, 0.45 * s)
        pb["OrbRing"].scale = (1.0 + 0.42 * s, 1.0 + 0.42 * s, 1.0 + 0.42 * s)
        set_world_rot(pb["arm_L"], -136 * s - 18 * (1 - s), -18 * s, 22 * s)
        set_world_rot(pb["forearm_L"], -16 * s - 50 * (1 - s), 0, -8 * s)
        set_world_rot(pb["arm_R"], -136 * s - 18 * (1 - s), 18 * s, -22 * s)
        set_world_rot(pb["forearm_R"], -16 * s - 50 * (1 - s), 0, 8 * s)
        set_world_rot(pb["Hagoromo_L"], 26 * s, -16 * s, 20 * s)
        set_world_rot(pb["Hagoromo_R"], 26 * s, 16 * s, -20 * s)
        set_world_rot(pb["cape1"], 12 + 36 * s, 0, 0)
        set_world_rot(pb["cape2"], 10 + 22 * s, 0, 0)

    # 9) Death (1.00s = 24f)
    def pose_death(pb, t):
        e = 1.0 - (1.0 - min(1.0, t * 1.15)) ** 2
        set_world_loc(pb["hip"], 0.0, 0.0, 0.44 - 1.38 * e)
        set_world_rot(pb["hip"], 54 * e, 0.0, 0.0)
        set_world_rot(pb["thigh_L"], -28 * e, -6 * e, 6 * e)
        set_world_rot(pb["leg_L"], 52 * e, 0, 0)
        set_world_rot(pb["thigh_R"], -24 * e, 6 * e, -6 * e)
        set_world_rot(pb["leg_R"], 48 * e, 0, 0)
        set_world_rot(pb["spine"], 22 * e, 0, 0)
        set_world_rot(pb["chest"], 14 * e, 0, 0)
        set_world_rot(pb["head"], 28 * e, 0, 10 * e)
        set_world_rot(pb["SolarHalo"], 12 * e, 25 * e, 0)
        set_world_loc(pb["OrbRing"], 0, 0, -0.45 * e)
        pb["OrbRing"].scale = (1.0 - 0.55 * e, 1.0 - 0.55 * e, 1.0 - 0.55 * e)
        set_world_rot(pb["arm_L"], 34 * e, -22 * e, 26 * e)
        set_world_rot(pb["arm_R"], 34 * e, 22 * e, -26 * e)

    bake_clip("Idle", 36, pose_idle)
    bake_clip("Walk", 24, pose_walk)
    bake_clip("Run", 20, pose_run)
    bake_clip("Attack", 20, pose_attack)
    bake_clip("Attack2", 20, pose_attack2)
    bake_clip("CastSlam", 20, pose_cast_slam)
    bake_clip("CastSummon", 26, pose_cast_summon)
    bake_clip("CastDevour", 40, pose_cast_devour)
    bake_clip("Death", 24, pose_death)

    # 8. Export glTF Binary with WebP textures (quality 88)
    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_nla_strips_merged_animation_name="",
        export_force_sampling=True,
        export_skins=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=88,
    )
    print(f"EXPORTED V6 DZUMAMOTO: {OUT_GLB} ({os.path.getsize(OUT_GLB)/1024:.1f} KB)")


def render_preview(clip_name, frac, out_path, yaw_deg=-22, cam_loc=(0.0, -4.15, 1.48), cam_rot_deg=(82, 0, 0)):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 1024
    scene.render.filepath = out_path

    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.11, 0.12, 0.18, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.85

    sun = bpy.data.lights.new("KeySun", type="SUN")
    sun.energy = 3.2
    sun.color = (1.0, 0.94, 0.82)
    so = bpy.data.objects.new("KeySun", sun)
    so.rotation_euler = (math.radians(48), math.radians(15), math.radians(-30))
    bpy.context.collection.objects.link(so)

    rim = bpy.data.lights.new("RimLight", type="AREA")
    rim.energy = 110.0
    rim.color = (1.0, 0.85, 0.55)
    rim.size = 2.0
    ro = bpy.data.objects.new("RimLight", rim)
    ro.location = (-1.6, 2.2, 2.5)
    ro.rotation_euler = (math.radians(115), 0, math.radians(-35))
    bpy.context.collection.objects.link(ro)

    fill = bpy.data.lights.new("FillLight", type="AREA")
    fill.energy = 42.0
    fill.color = (1.0, 0.94, 0.86)
    fill.size = 3.0
    fo = bpy.data.objects.new("FillLight", fill)
    fo.location = (2.2, -2.0, 1.5)
    fo.rotation_euler = (math.radians(78), 0, math.radians(42))
    bpy.context.collection.objects.link(fo)

    bpy.ops.import_scene.gltf(filepath=OUT_GLB)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    arm.rotation_euler = (0, 0, math.radians(yaw_deg))
    if arm.animation_data:
        arm.animation_data.use_nla = False
        act = next(
            (tr.strips[0].action for tr in arm.animation_data.nla_tracks if tr.name == clip_name and tr.strips),
            None,
        )
        if act:
            arm.animation_data.action = act
            f0, f1 = act.frame_range
            scene.frame_set(int(round(f0 + (f1 - f0) * frac)))
            bpy.context.view_layer.update()

    cam_d = bpy.data.cameras.new("PreviewCam")
    cam_d.lens = 48
    cam_o = bpy.data.objects.new("PreviewCam", cam_d)
    cam_o.location = cam_loc
    cam_o.rotation_euler = tuple(math.radians(a) for a in cam_rot_deg)
    bpy.context.collection.objects.link(cam_o)
    scene.camera = cam_o
    bpy.ops.render.render(write_still=True)
    print(f"SAVED PREVIEW: {out_path}")


if __name__ == "__main__":
    build_dzumamoto_v6()
    render_preview("Idle", 0.25, PREVIEW_FRONT, yaw_deg=-22, cam_loc=(0.0, -4.15, 1.48), cam_rot_deg=(84, 0, 0))
    render_preview("CastDevour", 0.50, PREVIEW_CAST, yaw_deg=-24, cam_loc=(0.0, -4.50, 2.15), cam_rot_deg=(78, 0, 0))
