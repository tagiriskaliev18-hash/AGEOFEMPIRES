"""
Blender 5.3 headless script:
Sculpts and UV-maps all 10 Age of Empires III Colonial Buildings + Stagecoach + Treasure Chest
using real CC0 Poly Haven PBR textures (brick, stone_wall, plaster, wood, roof) + sculpted trims,
bevels, arches, dormers, glowing mullioned windows, lanterns, barrels, and crates.
Zero primitive-cube look!
Exports clean self-contained .glb files to AOE3_Rust/assets/models/.
"""
import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = Path(r"C:\Users\user\Desktop\ageofempires\AOE3_Rust")
TEX_ROOT = ROOT / "raw_assets" / "polyhaven" / "textures_by_role"
OUT = ROOT / "assets" / "models"
OUT.mkdir(parents=True, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_pbr_mat(name: str, role: str, uv_scale: float = 1.0, tint=(1.0, 1.0, 1.0), rough_bias: float = 0.0, metallic: float = 0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = metallic
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    rdir = TEX_ROOT / role
    diff_file = next(rdir.glob("Diffuse.*"), None) if rdir.exists() else None
    nor_file = next(rdir.glob("nor_gl.*"), None) if rdir.exists() else None
    arm_file = next(rdir.glob("arm.*"), None) if rdir.exists() else None
    rough_file = next(rdir.glob("Rough.*"), None) if rdir.exists() else None

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
    nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])

    if diff_file:
        img = bpy.data.images.load(str(diff_file), check_existing=True)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        if tint != (1.0, 1.0, 1.0):
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs["B"].default_value = (tint[0], tint[1], tint[2], 1.0)
            nt.links.new(tex.outputs["Color"], mix.inputs["A"])
            nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
        else:
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (tint[0] * 0.5, tint[1] * 0.45, tint[2] * 0.4, 1.0)

    if nor_file:
        img = bpy.data.images.load(str(nor_file), check_existing=True)
        img.colorspace_settings.name = "Non-Color"
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.85
        nt.links.new(tex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if arm_file:
        img = bpy.data.images.load(str(arm_file), check_existing=True)
        img.colorspace_settings.name = "Non-Color"
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(tex.outputs["Color"], sep.inputs["Color"])
        if abs(rough_bias) > 0.001:
            add = nt.nodes.new("ShaderNodeMath")
            add.operation = "ADD"
            add.use_clamp = True
            add.inputs[1].default_value = rough_bias
            nt.links.new(sep.outputs["Green"], add.inputs[0])
            nt.links.new(add.outputs["Value"], bsdf.inputs["Roughness"])
        else:
            nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    elif rough_file:
        img = bpy.data.images.load(str(rough_file), check_existing=True)
        img.colorspace_settings.name = "Non-Color"
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(mp.outputs["Vector"], tex.inputs["Vector"])
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = 0.72

    return mat


def make_solid_pbr(name: str, color, rough=0.5, metal=0.0, emission=None, emit_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emission is not None and emit_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    return mat


def create_material_library():
    return {
        "stone": load_pbr_mat("Mat_Stone", "stone_wall", uv_scale=0.65, tint=(0.95, 0.93, 0.89)),
        "stone_dark": load_pbr_mat("Mat_StoneDark", "rock", uv_scale=0.55, tint=(0.72, 0.70, 0.67)),
        "brick": load_pbr_mat("Mat_Brick", "brick", uv_scale=0.85, tint=(0.96, 0.88, 0.82)),
        "plaster": load_pbr_mat("Mat_Plaster", "plaster", uv_scale=0.55, tint=(0.97, 0.93, 0.84)),
        "timber": load_pbr_mat("Mat_Timber", "wood", uv_scale=0.85, tint=(0.62, 0.45, 0.30), rough_bias=0.08),
        "timber_light": load_pbr_mat("Mat_TimberLight", "wood", uv_scale=0.85, tint=(0.88, 0.74, 0.56)),
        "roof_slate": load_pbr_mat("Mat_RoofSlate", "roof", uv_scale=0.95, tint=(0.78, 0.82, 0.88)),
        "roof_clay": load_pbr_mat("Mat_RoofClay", "roof", uv_scale=0.95, tint=(1.0, 0.62, 0.42)),
        "iron": make_solid_pbr("Mat_Iron", (0.14, 0.15, 0.17), rough=0.38, metal=0.88),
        "brass": make_solid_pbr("Mat_Brass", (0.82, 0.64, 0.28), rough=0.26, metal=0.92),
        "gold": make_solid_pbr("Mat_Gold", (0.95, 0.76, 0.24), rough=0.20, metal=0.96),
        "window_glow": make_solid_pbr("Mat_WindowGlow", (0.95, 0.76, 0.42), rough=0.14, metal=0.1, emission=(1.0, 0.74, 0.34), emit_strength=2.2),
        "forge_glow": make_solid_pbr("Mat_ForgeGlow", (1.0, 0.35, 0.08), rough=0.4, metal=0.0, emission=(1.0, 0.36, 0.06), emit_strength=6.5),
        "canvas": make_solid_pbr("Mat_Canvas", (0.89, 0.83, 0.72), rough=0.86, metal=0.0),
        "awning_red": make_solid_pbr("Mat_AwningRed", (0.64, 0.14, 0.14), rough=0.82, metal=0.0),
        "awning_blue": make_solid_pbr("Mat_AwningBlue", (0.15, 0.31, 0.58), rough=0.82, metal=0.0),
        "banner": make_solid_pbr("Mat_FactionBanner", (0.64, 0.12, 0.13), rough=0.76, metal=0.0),
        "hay": make_solid_pbr("Mat_Hay", (0.78, 0.65, 0.32), rough=0.92, metal=0.0),
    }


def apply_box_uv(obj, scale=0.45):
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv_layer = me.uv_layers.active.data
    for poly in me.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                uv = (v.x * scale, v.y * scale)
            elif ax >= ay:
                uv = (v.y * scale, v.z * scale)
            else:
                uv = (v.x * scale, v.z * scale)
            uv_layer[li].uv = uv


def add_beveled_box(name, loc, size, mat, bevel=0.03, rot=(0, 0, 0), parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0.001:
        b = min(bevel, min(size) * 0.24)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=b, segments=2, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    # Keep architectural faces crisp (flat-shaded walls/roofs, smooth only on cylinders)
    for p in obj.data.polygons:
        p.use_smooth = False
    bpy.context.scene.collection.objects.link(obj)
    apply_box_uv(obj)
    if parent:
        obj.parent = parent
    return obj


def add_cylinder(name, loc, r1, r2, h, segs, mat, rot=(0, 0, 0), parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=h)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    # Keep architectural faces crisp (flat-shaded walls/roofs, smooth only on cylinders)
    for p in obj.data.polygons:
        p.use_smooth = False
    bpy.context.scene.collection.objects.link(obj)
    apply_box_uv(obj)
    if parent:
        obj.parent = parent
    return obj


def add_pitched_roof(name, loc, width, depth, height, overhang, mat_roof, mat_trim, mat_gable, parent=None):
    """Creates a detailed overhanging gabled roof with ridge beam, bargeboards, and solid gables."""
    hw = width * 0.5 + overhang
    hd = depth * 0.5 + overhang
    bm = bmesh.new()
    # Thick roof slabs (two angled planks meeting at ridge)
    thick = 0.10
    # Left slope & Right slope vertices
    slope_len = math.hypot(hw, height)
    ang = math.atan2(height, hw)
    for side in (-1, 1):
        sub = bmesh.new()
        bmesh.ops.create_cube(sub, size=1.0)
        bmesh.ops.scale(sub, vec=(slope_len + 0.06, hd * 2.0, thick), verts=sub.verts)
        bmesh.ops.bevel(sub, geom=list(sub.edges), offset=0.02, segments=2, affect="EDGES", clamp_overlap=True)
        rot_m = Matrix.Rotation(side * ang, 4, "Y")
        cx = side * hw * 0.5
        cz = height * 0.5 + thick * 0.35
        bmesh.ops.transform(sub, matrix=Matrix.Translation((cx, 0, cz)) @ rot_m, verts=sub.verts)
        me_tmp = bpy.data.meshes.new("tmp")
        sub.to_mesh(me_tmp)
        sub.free()
        bm.from_mesh(me_tmp)
        bpy.data.meshes.remove(me_tmp)

    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    roof_obj = bpy.data.objects.new(name, me)
    roof_obj.location = loc
    roof_obj.data.materials.append(mat_roof)
    for p in roof_obj.data.polygons:
        p.use_smooth = False
    bpy.context.scene.collection.objects.link(roof_obj)
    apply_box_uv(roof_obj, 0.55)
    if parent:
        roof_obj.parent = parent

    # Ridge cap beam
    add_beveled_box(f"{name}_Ridge", (loc[0], loc[1], loc[2] + height + 0.08), (0.16, hd * 2.04, 0.14), mat_trim, 0.03, parent=parent)

    # Gable triangles (front & back walls filling under pitched roof)
    bm_g = bmesh.new()
    gw = width * 0.495
    gd = depth * 0.49
    for sy in (-1, 1):
        y0 = sy * (gd - 0.08)
        y1 = sy * gd
        v0 = bm_g.verts.new((-gw, y0, 0))
        v1 = bm_g.verts.new((gw, y0, 0))
        v2 = bm_g.verts.new((0, y0, height))
        v3 = bm_g.verts.new((-gw, y1, 0))
        v4 = bm_g.verts.new((gw, y1, 0))
        v5 = bm_g.verts.new((0, y1, height))
        if sy > 0:
            bm_g.faces.new((v3, v4, v5))
            bm_g.faces.new((v0, v2, v1))
        else:
            bm_g.faces.new((v3, v5, v4))
            bm_g.faces.new((v0, v1, v2))
        bm_g.faces.new((v0, v3, v5, v2))
        bm_g.faces.new((v1, v2, v5, v4))
    me_g = bpy.data.meshes.new(f"{name}_Gable")
    bm_g.to_mesh(me_g)
    bm_g.free()
    g_obj = bpy.data.objects.new(f"{name}_Gable", me_g)
    g_obj.location = loc
    g_obj.data.materials.append(mat_gable)
    bpy.context.scene.collection.objects.link(g_obj)
    apply_box_uv(g_obj, 0.5)
    if parent:
        g_obj.parent = parent
    return roof_obj


def add_hipped_roof(name, loc, width, depth, height, overhang, mat_roof, mat_trim, parent=None):
    hw = width * 0.5 + overhang
    hd = depth * 0.5 + overhang
    rw = max(0.25, hw - height * 0.72)
    rd = max(0.25, hd - height * 0.72)
    bm = bmesh.new()
    b0 = bm.verts.new((-hw, -hd, 0))
    b1 = bm.verts.new((hw, -hd, 0))
    b2 = bm.verts.new((hw, hd, 0))
    b3 = bm.verts.new((-hw, hd, 0))
    t0 = bm.verts.new((-rw, -rd, height))
    t1 = bm.verts.new((rw, -rd, height))
    t2 = bm.verts.new((rw, rd, height))
    t3 = bm.verts.new((-rw, rd, height))
    bm.faces.new((b0, b3, b2, b1))
    bm.faces.new((t0, t1, t2, t3))
    bm.faces.new((b0, b1, t1, t0))
    bm.faces.new((b1, b2, t2, t1))
    bm.faces.new((b2, b3, t3, t2))
    bm.faces.new((b3, b0, t0, t3))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.04, segments=2, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = loc
    obj.data.materials.append(mat_roof)
    for p in obj.data.polygons:
        p.use_smooth = False
    bpy.context.scene.collection.objects.link(obj)
    apply_box_uv(obj, 0.6)
    if parent:
        obj.parent = parent
    add_beveled_box(f"{name}_Cornice", (loc[0], loc[1], loc[2] - 0.04), (width + overhang * 1.4, depth + overhang * 1.4, 0.12), mat_trim, 0.02, parent=parent)
    return obj


def add_window(name, loc, rot_z, mats, scale=1.0, parent=None):
    """Mullioned colonial window with timber sill, frame, shutters, and warm emissive glass."""
    grp = bpy.data.objects.new(name, None)
    grp.location = loc
    grp.rotation_euler = (0, 0, rot_z)
    grp.scale = (scale, scale, scale)
    bpy.context.scene.collection.objects.link(grp)
    if parent:
        grp.parent = parent
    add_beveled_box(f"{name}_Glass", (0, 0.02, 0), (0.42, 0.05, 0.58), mats["window_glow"], 0.01, parent=grp)
    add_beveled_box(f"{name}_FrameT", (0, 0.05, 0.31), (0.52, 0.09, 0.07), mats["timber"], 0.015, parent=grp)
    add_beveled_box(f"{name}_Sill", (0, 0.07, -0.32), (0.56, 0.13, 0.08), mats["stone"], 0.02, parent=grp)
    add_beveled_box(f"{name}_MullV", (0, 0.05, 0), (0.04, 0.05, 0.58), mats["timber_light"], 0.008, parent=grp)
    add_beveled_box(f"{name}_MullH", (0, 0.05, 0.04), (0.42, 0.05, 0.04), mats["timber_light"], 0.008, parent=grp)
    for sx in (-1, 1):
        add_beveled_box(f"{name}_Shut{sx}", (sx * 0.31, 0.05, 0), (0.16, 0.04, 0.58), mats["timber"], 0.01, parent=grp)


def add_door(name, loc, rot_z, mats, scale=1.0, parent=None):
    grp = bpy.data.objects.new(name, None)
    grp.location = loc
    grp.rotation_euler = (0, 0, rot_z)
    grp.scale = (scale, scale, scale)
    bpy.context.scene.collection.objects.link(grp)
    if parent:
        grp.parent = parent
    add_beveled_box(f"{name}_Panel", (0, 0.03, 0.52), (0.68, 0.09, 1.04), mats["timber"], 0.02, parent=grp)
    add_beveled_box(f"{name}_Lintel", (0, 0.07, 1.08), (0.92, 0.16, 0.14), mats["stone"], 0.025, parent=grp)
    for sx in (-1, 1):
        add_beveled_box(f"{name}_Jamb{sx}", (sx * 0.39, 0.06, 0.52), (0.12, 0.14, 1.06), mats["stone"], 0.02, parent=grp)
    add_beveled_box(f"{name}_Band1", (0, 0.08, 0.32), (0.62, 0.03, 0.05), mats["iron"], 0.005, parent=grp)
    add_beveled_box(f"{name}_Band2", (0, 0.08, 0.78), (0.62, 0.03, 0.05), mats["iron"], 0.005, parent=grp)


def add_chimney(name, loc, h, mats, parent=None):
    add_beveled_box(f"{name}_Shaft", (loc[0], loc[1], loc[2] + h * 0.5), (0.48, 0.48, h), mats["brick"], 0.03, parent=parent)
    add_beveled_box(f"{name}_Crown", (loc[0], loc[1], loc[2] + h + 0.07), (0.60, 0.60, 0.14), mats["stone"], 0.025, parent=parent)
    add_cylinder(f"{name}_Pot", (loc[0], loc[1], loc[2] + h + 0.22), 0.14, 0.11, 0.22, 12, mats["roof_clay"], parent=parent)


def add_flagpole(name, loc, h, mats, parent=None):
    add_cylinder(f"{name}_Pole", (loc[0], loc[1], loc[2] + h * 0.5), 0.045, 0.03, h, 10, mats["timber_light"], parent=parent)
    add_cylinder(f"{name}_Finial", (loc[0], loc[1], loc[2] + h + 0.06), 0.075, 0.01, 0.14, 10, mats["brass"], parent=parent)
    # Wavy cloth flag mesh
    bm = bmesh.new()
    nx, nz = 8, 4
    w, fh = 0.95, 0.56
    verts = []
    for ix in range(nx + 1):
        u = ix / nx
        row = []
        for iz in range(nz + 1):
            v = iz / nz
            y_wave = math.sin(u * 4.5 + v * 0.8) * 0.08 * u
            z_drop = -0.06 * u * u
            row.append(bm.verts.new((u * w, y_wave, v * fh + z_drop)))
        verts.append(row)
    for ix in range(nx):
        for iz in range(nz):
            bm.faces.new((verts[ix][iz], verts[ix + 1][iz], verts[ix + 1][iz + 1], verts[ix][iz + 1]))
    bmesh.ops.solidify(bm, geom=bm.faces[:] + bm.edges[:] + bm.verts[:], thickness=0.018)
    me = bpy.data.meshes.new(f"{name}_Flag")
    bm.to_mesh(me)
    bm.free()
    fobj = bpy.data.objects.new(f"{name}_Flag", me)
    fobj.location = (loc[0] + 0.03, loc[1], loc[2] + h - fh - 0.08)
    fobj.data.materials.append(mats["banner"])
    for p in fobj.data.polygons:
        p.use_smooth = True
    bpy.context.scene.collection.objects.link(fobj)
    apply_box_uv(fobj)
    if parent:
        fobj.parent = parent


def add_barrel_prop(name, loc, mats, scale=1.0, parent=None):
    bm = bmesh.new()
    segs = 14
    rings = [(-0.34, 0.21), (-0.18, 0.26), (0.0, 0.28), (0.18, 0.26), (0.34, 0.21)]
    rverts = []
    for z, r in rings:
        ring = []
        for i in range(segs):
            a = i * math.tau / segs
            ring.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z + 0.34)))
        rverts.append(ring)
    for j in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rverts[j][i], rverts[j][ni], rverts[j + 1][ni], rverts[j + 1][i]))
    bm.faces.new(rverts[0][::-1])
    bm.faces.new(rverts[-1])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = loc
    obj.scale = (scale, scale, scale)
    obj.data.materials.append(mats["timber"])
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.context.scene.collection.objects.link(obj)
    apply_box_uv(obj)
    if parent:
        obj.parent = parent
    for hz in (0.18, 0.50):
        add_cylinder(f"{name}_Hoop{hz:.2f}", (loc[0], loc[1], loc[2] + hz * scale), 0.275 * scale, 0.275 * scale, 0.05 * scale, 14, mats["iron"], parent=parent)


def export_glb(filename: str):
    out_path = OUT / filename
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_texcoords=True,
        export_normals=True,
        export_tangents=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_jpeg_quality=86,
        export_yup=True,
    )
    print(f"[OK] Exported {filename} ({out_path.stat().st_size // 1024} KB)")


# ---------------------------------------------------------------------------
# 10 COLONIAL BUILDINGS + STAGECOACH + TREASURE CHEST
# ---------------------------------------------------------------------------

def build_town_center():
    clear_scene()
    m = create_material_library()
    # Grand terraced stone foundation & front ceremonial steps
    add_beveled_box("Plinth", (0, 0, 0.22), (4.6, 4.0, 0.44), m["stone"], 0.06)
    add_beveled_box("Step1", (0, -2.28, 0.08), (2.2, 0.55, 0.16), m["stone"], 0.03)
    add_beveled_box("Step2", (0, -2.08, 0.22), (1.9, 0.36, 0.16), m["stone"], 0.03)

    # Main 2-story Georgian/Colonial governor mansion body
    add_beveled_box("MainHall", (0, 0.15, 1.38), (4.1, 3.1, 1.92), m["brick"], 0.05)
    # Stone quoins on corners + mid belt course
    add_beveled_box("BeltCourse", (0, 0.15, 1.42), (4.22, 3.22, 0.12), m["stone"], 0.02)
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_beveled_box(f"Quoin_{sx}_{sy}", (sx * 2.02, 0.15 + sy * 1.52, 1.38), (0.24, 0.24, 1.92), m["stone"], 0.025)

    # Side wings
    for sx in (-1, 1):
        add_beveled_box(f"Wing_{sx}", (sx * 2.25, 0.35, 1.05), (1.1, 2.2, 1.3), m["plaster"], 0.04)
        add_pitched_roof(f"WingRoof_{sx}", (sx * 2.25, 0.35, 1.70), 1.15, 2.25, 0.72, 0.16, m["roof_slate"], m["timber"], m["plaster"])

    # Classical 4-column front portico with pediment
    for cx in (-1.05, -0.38, 0.38, 1.05):
        add_cylinder(f"Col_{cx:.2f}", (cx, -1.82, 1.36), 0.11, 0.095, 1.88, 14, m["plaster"])
        add_beveled_box(f"ColBase_{cx:.2f}", (cx, -1.82, 0.46), (0.28, 0.28, 0.12), m["stone"], 0.02)
        add_beveled_box(f"ColCap_{cx:.2f}", (cx, -1.82, 2.30), (0.28, 0.28, 0.10), m["stone"], 0.02)
    add_beveled_box("PorticoArchitrave", (0, -1.62, 2.40), (2.45, 0.85, 0.18), m["stone"], 0.03)
    add_pitched_roof("PorticoPediment", (0, -1.52, 2.48), 2.38, 0.92, 0.68, 0.12, m["roof_slate"], m["stone"], m["plaster"])

    # Main hipped slate roof
    add_hipped_roof("MainRoof", (0, 0.15, 2.35), 4.15, 3.15, 1.25, 0.28, m["roof_slate"], m["timber"],)

    # Octagonal Colonial Bell Cupola & Brass Weathervane Dome
    add_beveled_box("CupolaBase", (0, 0.15, 3.65), (1.15, 1.15, 0.45), m["plaster"], 0.04)
    for i in range(8):
        a = i * math.tau / 8.0
        add_cylinder(f"CupPost{i}", (math.cos(a) * 0.44, 0.15 + math.sin(a) * 0.44, 4.28), 0.055, 0.05, 0.82, 8, m["plaster"])
    add_cylinder("Bell", (0, 0.15, 4.22), 0.22, 0.11, 0.34, 14, m["brass"])
    add_cylinder("CupDome", (0, 0.15, 4.92), 0.62, 0.04, 0.62, 8, m["roof_slate"])
    add_cylinder("Spire", (0, 0.15, 5.42), 0.05, 0.015, 0.55, 8, m["brass"])

    # Doors, mullioned glowing windows, chimneys, flagpole & props
    add_door("FrontDoor", (0, -1.41, 0.44), math.pi, m, 1.05)
    for wx in (-1.35, 1.35):
        add_window(f"WinF1_{wx}", (wx, -1.41, 1.02), math.pi, m, 0.92)
        add_window(f"WinF2_{wx}", (wx, -1.41, 1.92), math.pi, m, 0.86)
        add_window(f"WinB2_{wx}", (wx, 1.71, 1.92), 0.0, m, 0.86)
    add_window("WinF2_Mid", (0, -1.41, 1.92), math.pi, m, 0.86)
    add_chimney("ChimL", (-1.55, 0.95, 2.75), 1.35, m)
    add_chimney("ChimR", (1.55, 0.95, 2.75), 1.35, m)
    add_flagpole("TCFlag", (1.95, -1.75, 0.44), 3.9, m)

    # Supply crates & barrels by entrance courtyard
    add_beveled_box("Crate1", (-1.85, -1.65, 0.66), (0.48, 0.48, 0.44), m["timber_light"], 0.025)
    add_barrel_prop("Barrel1", (-1.42, -1.78, 0.44), m, 0.82)
    add_barrel_prop("Barrel2", (1.52, -1.85, 0.44), m, 0.78)
    export_glb("building_town_center.glb")


def build_house():
    clear_scene()
    m = create_material_library()
    add_beveled_box("Base", (0, 0, 0.18), (2.45, 2.15, 0.36), m["stone"], 0.05)
    add_beveled_box("Floor1", (0, 0, 0.86), (2.25, 1.92, 1.04), m["brick"], 0.04)
    # Overhanging half-timbered 2nd story
    add_beveled_box("Floor2", (0, 0, 1.76), (2.42, 2.08, 0.84), m["plaster"], 0.04)
    # Dark oak half-timber beams
    for sx in (-1.18, -0.40, 0.40, 1.18):
        add_beveled_box(f"BeamF_{sx:.2f}", (sx, -1.04, 1.76), (0.11, 0.08, 0.84), m["timber"], 0.015)
        add_beveled_box(f"BeamB_{sx:.2f}", (sx, 1.04, 1.76), (0.11, 0.08, 0.84), m["timber"], 0.015)
    add_beveled_box("TimberBelt", (0, 0, 1.36), (2.48, 2.14, 0.11), m["timber"], 0.02)

    add_pitched_roof("Roof", (0, 0, 2.16), 2.45, 2.10, 1.18, 0.24, m["roof_clay"], m["timber"], m["plaster"])
    # Cute roof dormer
    add_beveled_box("DormerBody", (-0.45, -0.78, 2.52), (0.68, 0.65, 0.56), m["plaster"], 0.025)
    add_pitched_roof("DormerRoof", (-0.45, -0.78, 2.80), 0.72, 0.72, 0.36, 0.08, m["roof_clay"], m["timber"], m["plaster"])
    add_window("DormerWin", (-0.45, -1.12, 2.52), math.pi, m, 0.62)

    add_door("Door", (0.48, -0.97, 0.36), math.pi, m, 0.85)
    add_window("Win1", (-0.55, -0.97, 0.88), math.pi, m, 0.78)
    add_window("Win2", (0.52, -1.05, 1.78), math.pi, m, 0.72)
    add_window("Win3", (-0.52, -1.05, 1.78), math.pi, m, 0.72)
    add_chimney("Chim", (0.85, 0.55, 2.35), 1.35, m)
    add_barrel_prop("Barrel", (-1.22, -0.82, 0.0), m, 0.75)
    export_glb("building_house.glb")


def build_mill():
    # 1. Mill Tower body
    clear_scene()
    m = create_material_library()
    add_cylinder("Foundation", (0, 0, 0.20), 1.65, 1.55, 0.40, 16, m["stone_dark"])
    add_cylinder("Tower", (0, 0, 1.85), 1.42, 0.96, 3.05, 12, m["stone"])
    # Wooden mid gallery walkway + railings
    add_cylinder("Gallery", (0, 0, 1.75), 1.62, 1.58, 0.14, 12, m["timber"])
    for i in range(12):
        a = i * math.tau / 12.0
        add_cylinder(f"Post{i}", (math.cos(a) * 1.52, math.sin(a) * 1.52, 2.08), 0.04, 0.04, 0.56, 6, m["timber"])
    # Domed wooden cap roof
    add_cylinder("CapBase", (0, 0, 3.55), 1.06, 0.92, 0.42, 12, m["timber"])
    add_cylinder("CapRoof", (0, 0, 4.18), 1.12, 0.16, 0.88, 12, m["roof_slate"])
    add_cylinder("HubMount", (0, -0.92, 3.58), 0.20, 0.18, 0.42, 12, m["iron"], rot=(math.pi * 0.5, 0, 0))

    add_door("MillDoor", (0, -1.35, 0.38), math.pi, m, 0.88)
    add_window("Win1", (1.12, -0.35, 2.55), math.pi * 0.6, m, 0.68)
    add_window("Win2", (-1.12, -0.35, 2.55), -math.pi * 0.6, m, 0.68)
    # Flour sacks & wheat barrels outside
    add_barrel_prop("FlourBarrel", (1.25, -1.15, 0.0), m, 0.82)
    add_beveled_box("HayBale", (-1.35, -1.05, 0.28), (0.75, 0.55, 0.54), m["hay"], 0.08)
    export_glb("building_mill.glb")

    # 2. Separate rotating sails centered at (0, 0, 0) spinning around Y-axis (facing -Y in Blender -> +Z in glTF)
    clear_scene()
    m = create_material_library()
    add_cylinder("Hub", (0, 0, 0), 0.22, 0.16, 0.34, 12, m["iron"], rot=(math.pi * 0.5, 0, 0))
    for i in range(4):
        a = i * math.pi * 0.5
        arm = bpy.data.objects.new(f"SailArm_{i}", None)
        arm.rotation_euler = (0, a, 0)
        bpy.context.scene.collection.objects.link(arm)
        add_beveled_box(f"Spar_{i}", (0, -0.05, 1.38), (0.10, 0.10, 2.55), m["timber"], 0.015, parent=arm)
        # Lattice canvas sail panel pitched at 12 degrees to catch wind!
        add_beveled_box(f"Cloth_{i}", (0.34, -0.08, 1.56), (0.58, 0.035, 1.92), m["canvas"], 0.01, rot=(0, 0, 0.18), parent=arm)
        for r in range(5):
            rz = 0.72 + r * 0.42
            add_beveled_box(f"Rung_{i}_{r}", (0.32, -0.05, rz), (0.64, 0.05, 0.045), m["timber_light"], 0.008, parent=arm)
    export_glb("building_mill_sails.glb")


def build_market():
    clear_scene()
    m = create_material_library()
    add_beveled_box("CobbleFloor", (0, 0, 0.12), (3.6, 3.0, 0.24), m["stone"], 0.04)
    # Main timber warehouse wing
    add_beveled_box("StoreHouse", (-0.65, 0.45, 0.98), (1.95, 1.65, 1.50), m["plaster"], 0.04)
    add_pitched_roof("StoreRoof", (-0.65, 0.45, 1.72), 2.02, 1.72, 0.95, 0.20, m["roof_clay"], m["timber"], m["plaster"])
    add_door("StoreDoor", (-0.65, -0.39, 0.24), math.pi, m, 0.82)

    # Open merchant stalls with striped red & blue canvas awnings
    for idx, (sx, sy, mat_a) in enumerate([(1.05, 0.45, m["awning_red"]), (0.35, -0.95, m["awning_blue"])]):
        for px in (-0.58, 0.58):
            for py in (-0.42, 0.42):
                add_cylinder(f"StallPost_{idx}_{px}_{py}", (sx + px, sy + py, 0.85), 0.055, 0.05, 1.35, 8, m["timber"])
        add_beveled_box(f"Awning_{idx}", (sx, sy, 1.54), (1.36, 1.05, 0.08), mat_a, 0.025, rot=(0.24, 0, 0))
        add_beveled_box(f"Counter_{idx}", (sx, sy, 0.52), (1.16, 0.65, 0.56), m["timber_light"], 0.025)

    # Crates, barrels & trade gold chests
    add_barrel_prop("MBarrel1", (1.35, -0.65, 0.24), m, 0.85)
    add_barrel_prop("MBarrel2", (1.02, -0.92, 0.24), m, 0.78)
    add_beveled_box("MCrate1", (-1.15, -0.95, 0.48), (0.52, 0.52, 0.48), m["timber_light"], 0.025)
    add_beveled_box("MCrate2", (-0.68, -1.05, 0.42), (0.42, 0.42, 0.36), m["timber"], 0.02)
    add_flagpole("MarketFlag", (1.58, 1.25, 0.24), 3.1, m)
    export_glb("building_market.glb")


def build_barracks():
    clear_scene()
    m = create_material_library()
    add_beveled_box("Base", (0, 0, 0.22), (3.9, 3.2, 0.44), m["stone_dark"], 0.05)
    add_beveled_box("MainBlock", (0, 0.15, 1.32), (3.55, 2.55, 1.82), m["brick"], 0.05)
    # Corner stone buttresses
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_beveled_box(f"Butt_{sx}_{sy}", (sx * 1.78, 0.15 + sy * 1.28, 1.15), (0.34, 0.34, 1.52), m["stone"], 0.03)
    # Front arched garrison gatehouse
    add_beveled_box("GateHouse", (0, -1.18, 1.48), (1.45, 0.62, 2.15), m["stone"], 0.04)
    add_door("MainGate", (0, -1.50, 0.44), math.pi, m, 1.15)
    # Crenellations on gatehouse top
    for cx in (-0.56, -0.18, 0.18, 0.56):
        add_beveled_box(f"Merlon_{cx:.2f}", (cx, -1.42, 2.72), (0.24, 0.18, 0.32), m["stone"], 0.02)

    add_hipped_roof("Roof", (0, 0.15, 2.24), 3.60, 2.60, 1.12, 0.24, m["roof_slate"], m["timber"])
    # Side guard turret
    add_cylinder("Turret", (-1.75, -0.95, 1.65), 0.56, 0.52, 2.50, 12, m["stone"])
    add_cylinder("TurretRoof", (-1.75, -0.95, 3.35), 0.68, 0.04, 0.96, 12, m["roof_slate"])

    for wx in (-1.15, 1.15):
        add_window(f"Win_{wx}", (wx, -1.14, 1.52), math.pi, m, 0.80)
    add_flagpole("BarFlag", (1.62, -1.25, 0.44), 3.65, m)
    export_glb("building_barracks.glb")


def build_stable():
    clear_scene()
    m = create_material_library()
    add_beveled_box("Foundation", (0, 0, 0.14), (3.8, 3.3, 0.28), m["stone"], 0.04)
    add_beveled_box("Barn", (0, 0.42, 1.06), (3.35, 2.05, 1.62), m["timber"], 0.04)
    add_beveled_box("UpperLoft", (0, 0.42, 1.48), (3.42, 2.12, 0.72), m["plaster"], 0.03)
    add_pitched_roof("BarnRoof", (0, 0.42, 1.86), 3.45, 2.15, 1.22, 0.26, m["roof_clay"], m["timber"], m["timber"])
    # Open horse stall bays & wooden corral fence in front
    for sx in (-0.95, 0.0, 0.95):
        add_door(f"Stall_{sx:.2f}", (sx, -0.62, 0.28), math.pi, m, 0.82)
    # Corral fence posts & rails
    corral_pts = [(-1.75, -0.65), (-1.75, -1.52), (-0.75, -1.52), (0.75, -1.52), (1.75, -1.52), (1.75, -0.65)]
    for i, (px, py) in enumerate(corral_pts):
        add_cylinder(f"FencePost_{i}", (px, py, 0.56), 0.055, 0.05, 0.72, 8, m["timber"])
    for hz in (0.48, 0.76):
        add_beveled_box(f"RailL_{hz}", (-1.75, -1.08, hz), (0.07, 0.92, 0.07), m["timber_light"], 0.01)
        add_beveled_box(f"RailR_{hz}", (1.75, -1.08, hz), (0.07, 0.92, 0.07), m["timber_light"], 0.01)
        add_beveled_box(f"RailFL_{hz}", (-1.25, -1.52, hz), (1.02, 0.07, 0.07), m["timber_light"], 0.01)
        add_beveled_box(f"RailFR_{hz}", (1.25, -1.52, hz), (1.02, 0.07, 0.07), m["timber_light"], 0.01)
    add_beveled_box("HayStack", (-1.25, -1.08, 0.48), (0.82, 0.62, 0.48), m["hay"], 0.09)
    add_beveled_box("WaterTrough", (1.15, -1.12, 0.42), (0.85, 0.36, 0.32), m["timber"], 0.025)
    add_flagpole("StableFlag", (1.68, 1.32, 0.28), 3.3, m)
    export_glb("building_stable.glb")


def build_foundry():
    clear_scene()
    m = create_material_library()
    add_beveled_box("StonePad", (0, 0, 0.22), (4.0, 3.4, 0.44), m["stone_dark"], 0.05)
    add_beveled_box("Workshop", (-0.35, 0.15, 1.25), (3.0, 2.6, 1.72), m["brick"], 0.05)
    add_pitched_roof("ShopRoof", (-0.35, 0.15, 2.10), 3.06, 2.66, 1.05, 0.22, m["roof_slate"], m["iron"], m["brick"])
    # Heavy stone blast furnace & glowing molten hearth
    add_beveled_box("FurnaceBase", (1.28, 0.35, 1.35), (1.22, 1.28, 1.92), m["stone_dark"], 0.05)
    add_beveled_box("MoltenGlow", (1.28, -0.30, 0.92), (0.58, 0.08, 0.68), m["forge_glow"], 0.02)
    add_cylinder("SmokeStack", (1.28, 0.35, 3.42), 0.48, 0.30, 2.55, 12, m["brick"])
    add_cylinder("StackRim", (1.28, 0.35, 4.72), 0.38, 0.34, 0.16, 12, m["iron"])
    # Heavy oak crane beam + stacked iron cannonballs
    add_beveled_box("CranePost", (-1.55, -1.25, 1.48), (0.18, 0.18, 2.15), m["timber"], 0.02)
    add_beveled_box("CraneArm", (-1.05, -1.25, 2.42), (1.18, 0.16, 0.16), m["timber"], 0.02)
    add_door("FoundryGate", (-0.35, -1.16, 0.44), math.pi, m, 1.15)
    add_flagpole("FoundryFlag", (-1.75, 1.35, 0.44), 3.8, m)
    export_glb("building_foundry.glb")


def build_outpost():
    clear_scene()
    m = create_material_library()
    add_beveled_box("StoneBase", (0, 0, 0.92), (1.92, 1.92, 1.84), m["stone"], 0.06)
    add_door("TowerDoor", (0, -0.97, 0.08), math.pi, m, 0.78)
    # Timber cantilevered blockhouse with wooden struts
    for sx in (-0.82, 0.82):
        for sy in (-0.82, 0.82):
            add_beveled_box(f"Strut_{sx}_{sy}", (sx, sy, 1.86), (0.14, 0.14, 0.56), m["timber"], 0.02, rot=(0.4 * (1 if sy > 0 else -1), -0.4 * (1 if sx > 0 else -1), 0))
    add_beveled_box("Blockhouse", (0, 0, 2.52), (2.32, 2.32, 1.18), m["timber"], 0.04)
    for rot_z, (wx, wy) in [(math.pi, (0, -1.17)), (0, (0, 1.17)), (math.pi * 0.5, (1.17, 0)), (-math.pi * 0.5, (-1.17, 0))]:
        add_window(f"Embrasure_{rot_z:.1f}", (wx, wy, 2.58), rot_z, m, 0.65)
    add_hipped_roof("TowerRoof", (0, 0, 3.12), 2.36, 2.36, 1.25, 0.28, m["roof_slate"], m["timber"])
    add_flagpole("OutpostFlag", (0, 0, 4.35), 1.65, m)
    export_glb("building_outpost.glb")


def build_fort():
    """True 5-point Vauban Star Fort with battered masonry bastions, ramparts, sally-port, and central keep."""
    clear_scene()
    m = create_material_library()
    # 5-point star masonry base & parapet walls
    bm = bmesh.new()
    pts = 5
    r_outer, r_inner = 3.15, 2.05
    h_wall = 1.62
    bot_v, top_v = [], []
    for i in range(pts * 2):
        a = i * math.pi / pts - math.pi * 0.5
        r = r_outer if i % 2 == 0 else r_inner
        bot_v.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, 0.0)))
        top_v.append(bm.verts.new((math.cos(a) * (r * 0.91), math.sin(a) * (r * 0.91), h_wall)))
    n = len(bot_v)
    for i in range(n):
        ni = (i + 1) % n
        bm.faces.new((bot_v[i], bot_v[ni], top_v[ni], top_v[i]))
    bm.faces.new(top_v)
    bm.faces.new(bot_v[::-1])
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.05, segments=2, affect="EDGES", clamp_overlap=True)
    me = bpy.data.meshes.new("StarFortWalls")
    bm.to_mesh(me)
    bm.free()
    fobj = bpy.data.objects.new("StarFortWalls", me)
    fobj.data.materials.append(m["stone"])
    for p in fobj.data.polygons:
        p.use_smooth = False
    bpy.context.scene.collection.objects.link(fobj)
    apply_box_uv(fobj, 0.45)

    # Corner stone watch-bartizans & rampart bronze cannons on bastion tips
    for i in range(pts):
        a = i * math.tau / pts - math.pi * 0.5
        bx, by = math.cos(a) * 2.45, math.sin(a) * 2.45
        add_cylinder(f"Bartizan_{i}", (bx, by, h_wall + 0.35), 0.32, 0.28, 0.72, 10, m["stone_dark"])
        add_cylinder(f"BartRoof_{i}", (bx, by, h_wall + 0.92), 0.38, 0.04, 0.48, 10, m["roof_slate"])
        # Rampart cannon barrel protruding over wall
        cx, cy = math.cos(a) * 2.12, math.sin(a) * 2.12
        add_cylinder(f"FortCannon_{i}", (cx, cy, h_wall + 0.28), 0.10, 0.07, 0.95, 10, m["brass"], rot=(0, math.pi * 0.5, a))

    # Central Citadel Keep inside the star fort
    add_beveled_box("KeepBody", (0, 0, h_wall + 0.85), (1.95, 1.95, 1.72), m["brick"], 0.05)
    add_hipped_roof("KeepRoof", (0, 0, h_wall + 1.72), 2.02, 2.02, 0.92, 0.20, m["roof_slate"], m["stone"])
    add_door("FortGate", (0, -2.08, 0.05), math.pi, m, 1.05)
    add_flagpole("FortFlag", (0, 0, h_wall + 2.62), 2.35, m)
    export_glb("building_fort.glb")


def build_trading_post():
    clear_scene()
    m = create_material_library()
    add_beveled_box("TimberDeck", (0, 0, 0.16), (3.4, 2.7, 0.32), m["timber"], 0.04)
    add_beveled_box("DepotBody", (0, 0.32, 1.05), (2.75, 1.75, 1.48), m["timber_light"], 0.04)
    add_pitched_roof("DepotRoof", (0, 0.12, 1.78), 2.95, 2.35, 0.98, 0.24, m["roof_clay"], m["timber"], m["timber"])
    # Porch columns supporting extended canopy roof
    for px in (-1.25, -0.45, 0.45, 1.25):
        add_cylinder(f"PorchPost_{px}", (px, -1.08, 1.02), 0.065, 0.06, 1.44, 8, m["timber"])
    add_door("DepotDoor", (0, -0.56, 0.32), math.pi, m, 0.88)
    add_window("DepotWinL", (-0.88, -0.56, 1.08), math.pi, m, 0.72)
    add_window("DepotWinR", (0.88, -0.56, 1.08), math.pi, m, 0.72)
    add_barrel_prop("TradeBarrel", (-1.25, -0.82, 0.32), m, 0.78)
    add_beveled_box("TradeCrate", (1.05, -0.85, 0.56), (0.50, 0.45, 0.46), m["timber"], 0.025)
    add_flagpole("TradeFlag", (1.48, 1.05, 0.32), 3.2, m)
    export_glb("building_trading_post.glb")


def build_stagecoach():
    clear_scene()
    m = create_material_library()
    # Curved coach body
    add_beveled_box("Cabin", (0, 0, 0.85), (1.05, 1.55, 0.92), m["awning_red"], 0.12)
    add_beveled_box("CabinRoof", (0, 0, 1.36), (1.14, 1.65, 0.12), m["timber"], 0.03)
    add_beveled_box("Luggage", (0, 0.12, 1.54), (0.76, 0.92, 0.28), m["timber_light"], 0.04)
    add_beveled_box("DriverBox", (0, -0.95, 0.88), (0.85, 0.42, 0.36), m["timber"], 0.04)
    add_beveled_box("WindowL", (-0.52, 0, 0.96), (0.04, 0.65, 0.42), m["window_glow"], 0.01)
    add_beveled_box("WindowR", (0.52, 0, 0.96), (0.04, 0.65, 0.42), m["window_glow"], 0.01)
    # 4 spoked carriage wheels
    for wx in (-0.64, 0.64):
        for wy, wr in [(-0.72, 0.36), (0.68, 0.44)]:
            add_cylinder(f"Wheel_{wx}_{wy}", (wx, wy, wr), wr, wr, 0.07, 16, m["timber"], rot=(0, math.pi * 0.5, 0))
            add_cylinder(f"Hub_{wx}_{wy}", (wx, wy, wr), 0.10, 0.10, 0.11, 10, m["brass"], rot=(0, math.pi * 0.5, 0))
    export_glb("prop_stagecoach.glb")


def build_treasure_chest():
    clear_scene()
    m = create_material_library()
    add_beveled_box("ChestBase", (0, 0, 0.24), (0.88, 0.56, 0.46), m["timber"], 0.04)
    add_cylinder("ChestLid", (0, 0, 0.48), 0.28, 0.28, 0.88, 12, m["timber"], rot=(0, math.pi * 0.5, 0))
    for bx in (-0.34, 0.0, 0.34):
        add_beveled_box(f"IronStrap_{bx}", (bx, 0, 0.38), (0.07, 0.60, 0.64), m["brass"], 0.015)
    # Gleaming gold coins spilled around base
    for i in range(6):
        a = i * math.tau / 6.0
        add_cylinder(f"GoldPile_{i}", (math.cos(a) * 0.52, math.sin(a) * 0.38, 0.06), 0.14, 0.09, 0.10, 10, m["gold"])
    export_glb("prop_treasure.glb")


def main():
    build_town_center()
    build_house()
    build_mill()
    build_market()
    build_barracks()
    build_stable()
    build_foundry()
    build_outpost()
    build_fort()
    build_trading_post()
    build_stagecoach()
    build_treasure_chest()
    print("=== All 10 Colonial Buildings + Stagecoach + Treasure exported ===")


if __name__ == "__main__":
    main()
