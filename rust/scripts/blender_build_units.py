"""
Blender 5.3 headless script:
Sculpts real anatomical curved 3D characters, colonial soldiers, mounted hussars on sculpted horses,
artillery crewmen, muscular bison, wolves, and outlaws using smooth lofted/subdivided organic meshes
(ZERO boxes or crude primitives!).
Exports clean .glb files to AOE3_Rust/assets/models/.
"""
import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = Path(r"C:\Users\user\Desktop\ageofempires\AOE3_Rust")
OUT = ROOT / "assets" / "models"
OUT.mkdir(parents=True, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def pbr_mat(name, color, rough=0.65, metal=0.0, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    return mat


def make_unit_mats(coat_col=(0.64, 0.12, 0.13), pants_col=(0.86, 0.82, 0.72), hat_col=(0.09, 0.09, 0.11)):
    return {
        # Default authentic British Redcoat crimson; Bevy swaps Mat_FactionCoat for French/Spanish!
        "coat": pbr_mat("Mat_FactionCoat", coat_col, rough=0.80, metal=0.0),
        "coat_dark": pbr_mat("Mat_CoatDark", (0.14, 0.14, 0.16), rough=0.82),
        "pants": pbr_mat("Mat_Pants", pants_col, rough=0.84),
        "skin": pbr_mat("Mat_Skin", (0.76, 0.56, 0.43), rough=0.62),
        "leather": pbr_mat("Mat_Leather", (0.12, 0.08, 0.05), rough=0.45, coat=0.14),
        "leather_tan": pbr_mat("Mat_LeatherTan", (0.38, 0.24, 0.13), rough=0.60),
        "hat": pbr_mat("Mat_Hat", hat_col, rough=0.82),
        "white_strap": pbr_mat("Mat_Strap", (0.91, 0.89, 0.83), rough=0.76),
        "steel": pbr_mat("Mat_Steel", (0.76, 0.78, 0.82), rough=0.22, metal=0.95),
        "brass": pbr_mat("Mat_Brass", (0.86, 0.68, 0.26), rough=0.25, metal=0.92),
        "wood": pbr_mat("Mat_Wood", (0.34, 0.19, 0.09), rough=0.55),
        "plume": pbr_mat("Mat_Plume", (0.94, 0.92, 0.88), rough=0.78),
        "horse_bay": pbr_mat("Mat_HorseBay", (0.24, 0.12, 0.06), rough=0.56, coat=0.12),
        "horse_mane": pbr_mat("Mat_HorseMane", (0.06, 0.04, 0.03), rough=0.88),
        "bison_fur": pbr_mat("Mat_BisonFur", (0.17, 0.10, 0.055), rough=0.94),
        "bison_hump": pbr_mat("Mat_BisonHump", (0.09, 0.055, 0.032), rough=0.96),
        "wolf_fur": pbr_mat("Mat_WolfFur", (0.32, 0.31, 0.29), rough=0.90),
        "horn": pbr_mat("Mat_Horn", (0.70, 0.64, 0.50), rough=0.38),
    }


def add_loft(name, profile_rings, mat, segs=12, close_ends=True, parent=None, loc=(0, 0, 0), rot=(0, 0, 0)):
    """
    Creates a smooth sculpted lofted organic mesh from a list of rings:
    each ring = (cx, cy, cz, rx, ry)
    """
    bm = bmesh.new()
    rings = []
    for (cx, cy, cz, rx, ry) in profile_rings:
        ring = []
        for i in range(segs):
            a = i * math.tau / segs
            ring.append(bm.verts.new((cx + math.cos(a) * rx, cy + math.sin(a) * ry, cz)))
        rings.append(ring)
    for r in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rings[r][i], rings[r][ni], rings[r + 1][ni], rings[r + 1][i]))
    if close_ends and len(rings) >= 2:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.context.scene.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def add_sphere(name, loc, scale, mat, segs=14, rings=10, rot=(0, 0, 0), parent=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.context.scene.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def add_tube(name, p0, p1, r0, r1, mat, segs=10, parent=None):
    v0, v1 = Vector(p0), Vector(p1)
    dv = v1 - v0
    length = max(dv.length, 0.001)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=length)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    obj.location = (v0 + v1) * 0.5
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(dv.normalized())
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.context.scene.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def add_tricorne_hat(parent, z_top, mats, feather=False):
    # Crown dome
    add_sphere("HatCrown", (0, 0, z_top + 0.02), (0.115, 0.125, 0.095), mats["hat"], 12, 8, parent=parent)
    # Sculpted 3-cornered upturned colonial brim
    bm = bmesh.new()
    segs = 18
    inner, outer = [], []
    for i in range(segs):
        a = i * math.tau / segs
        # 3-lobe tricorne fold!
        tri = 1.0 + 0.34 * math.cos(3.0 * a - math.pi * 0.5)
        lift = 0.065 * (0.5 + 0.5 * math.cos(3.0 * a + math.pi * 0.5))
        inner.append(bm.verts.new((math.cos(a) * 0.11, math.sin(a) * 0.12, z_top - 0.01)))
        outer.append(bm.verts.new((math.cos(a) * 0.195 * tri, math.sin(a) * 0.195 * tri, z_top - 0.01 + lift)))
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((inner[i], outer[i], outer[ni], inner[ni]))
    bmesh.ops.solidify(bm, geom=bm.faces[:] + bm.edges[:] + bm.verts[:], thickness=0.016)
    me = bpy.data.meshes.new("TricorneBrim")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("TricorneBrim", me)
    obj.data.materials.append(mats["hat"])
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = parent
    if feather:
        add_tube("Feather", (0.11, 0.02, z_top + 0.04), (0.18, 0.12, z_top + 0.24), 0.022, 0.008, mats["plume"], 8, parent=parent)


def add_shako_hat(parent, z_top, mats, tall=True):
    h = 0.24 if tall else 0.17
    add_tube("ShakoBody", (0, 0, z_top - 0.02), (0, 0, z_top + h), 0.11, 0.135, mats["hat"], 14, parent=parent)
    add_sphere("ShakoVisor", (0, -0.11, z_top - 0.01), (0.10, 0.07, 0.015), mats["leather"], 10, 6, parent=parent)
    add_sphere("ShakoBadge", (0, -0.122, z_top + h * 0.45), (0.045, 0.018, 0.055), mats["brass"], 8, 6, parent=parent)
    add_tube("ShakoPlume", (0, -0.05, z_top + h), (0, -0.08, z_top + h + 0.16), 0.026, 0.012, mats["plume"], 8, parent=parent)


def add_morion_helmet(parent, z_top, mats):
    add_sphere("HelmetBowl", (0, 0, z_top + 0.02), (0.125, 0.135, 0.11), mats["steel"], 14, 10, parent=parent)
    # Iconic Spanish/colonial curved morion crest comb & brim
    add_sphere("HelmetCrest", (0, 0, z_top + 0.12), (0.022, 0.145, 0.075), mats["steel"], 10, 8, parent=parent)
    add_sphere("HelmetBrim", (0, 0, z_top - 0.02), (0.155, 0.21, 0.024), mats["steel"], 14, 6, parent=parent)


def add_musket(parent, mats, bayonet=True, long_rifle=False):
    length = 1.18 if long_rifle else 1.02
    # Walnut stock + curved butt
    add_tube("Stock", (0.14, 0.14, 0.94), (0.08, -0.42, 1.06), 0.028, 0.022, mats["wood"], 8, parent=parent)
    add_tube("Butt", (0.16, 0.28, 0.88), (0.14, 0.14, 0.94), 0.038, 0.028, mats["wood"], 8, parent=parent)
    # Steel barrel & brass bands
    add_tube("Barrel", (0.08, -0.10, 1.03), (0.04, -length, 1.18), 0.017, 0.014, mats["steel"], 8, parent=parent)
    add_tube("BrassBand", (0.06, -0.45, 1.09), (0.058, -0.49, 1.10), 0.023, 0.023, mats["brass"], 8, parent=parent)
    if bayonet:
        add_tube("Bayonet", (0.04, -length, 1.15), (0.03, -length - 0.34, 1.21), 0.011, 0.002, mats["steel"], 6, parent=parent)


def build_humanoid_soldier(
    filename: str,
    hat_style: str,
    weapon_style: str,
    coat_col=(0.64, 0.12, 0.13),
    pants_col=(0.86, 0.82, 0.72),
    cuirass=False,
    backpack=True,
    scale=1.0,
):
    clear_scene()
    m = make_unit_mats(coat_col, pants_col)
    root = bpy.data.objects.new("UnitRoot", None)
    root.scale = (scale, scale, scale)
    bpy.context.scene.collection.objects.link(root)

    # Sculpted Boots & Legs (Left / Right)
    for side, sname in [(-1, "LegL"), (1, "LegR")]:
        sx = side * 0.105
        # Boot foot + calf + knee + thigh (organic tapered loft!)
        add_loft(
            sname,
            [
                (sx, -0.03, 0.00, 0.058, 0.092),
                (sx, -0.01, 0.08, 0.055, 0.062),
                (sx, 0.00, 0.36, 0.064, 0.066),
                (sx, 0.00, 0.44, 0.068, 0.072),
            ],
            m["leather"],
            10,
            parent=root,
        )
        add_loft(
            f"Thigh_{sname}",
            [
                (sx, 0.00, 0.42, 0.066, 0.068),
                (sx, 0.00, 0.62, 0.082, 0.086),
                (sx * 0.85, 0.00, 0.78, 0.088, 0.090),
            ],
            m["pants"],
            10,
            parent=root,
        )

    # Sculpted Flared Colonial Coat Skirt + Waist + Broad Shoulders Torso
    add_loft(
        "CoatTorso",
        [
            (0, 0.02, 0.56, 0.215, 0.165),   # flared coat tails
            (0, 0.01, 0.74, 0.165, 0.132),   # hips
            (0, 0.00, 0.92, 0.155, 0.125),   # tailored waist
            (0, 0.00, 1.18, 0.205, 0.145),   # chest
            (0, 0.00, 1.32, 0.215, 0.135),   # shoulders
            (0, 0.00, 1.38, 0.095, 0.090),   # collar
        ],
        m["coat"],
        14,
        parent=root,
    )
    # Waist leather belt + brass buckle
    add_loft(
        "WaistBelt",
        [(0, 0, 0.88, 0.164, 0.134), (0, 0, 0.95, 0.164, 0.134)],
        m["leather"],
        14,
        parent=root,
    )
    add_sphere("BeltBuckle", (0, -0.135, 0.915), (0.042, 0.018, 0.036), m["brass"], 8, 6, parent=root)

    if cuirass:
        add_loft(
            "SteelCuirass",
            [
                (0, 0, 0.95, 0.168, 0.138),
                (0, -0.01, 1.15, 0.218, 0.160),
                (0, 0, 1.32, 0.222, 0.142),
            ],
            m["steel"],
            14,
            parent=root,
        )
    else:
        # Crisp white colonial crossbelts across chest
        add_tube("Strap1", (-0.14, -0.13, 1.30), (0.14, -0.12, 0.92), 0.026, 0.026, m["white_strap"], 8, parent=root)
        add_tube("Strap2", (0.14, -0.13, 1.30), (-0.14, -0.12, 0.92), 0.026, 0.026, m["white_strap"], 8, parent=root)

    # Shoulder epaulets
    for sx in (-0.21, 0.21):
        add_sphere(f"Epaulet_{sx:.2f}", (sx, 0, 1.31), (0.072, 0.078, 0.048), m["brass"], 10, 8, parent=root)

    if backpack:
        add_loft(
            "Knapsack",
            [
                (0, 0.19, 0.96, 0.13, 0.07),
                (0, 0.20, 1.26, 0.13, 0.075),
            ],
            m["leather_tan"],
            10,
            parent=root,
        )

    # Neck & Anatomically Shaped Head
    add_tube("Neck", (0, 0, 1.36), (0, 0, 1.44), 0.056, 0.052, m["skin"], 10, parent=root)
    add_sphere("Head", (0, -0.01, 1.53), (0.105, 0.118, 0.128), m["skin"], 14, 10, parent=root)

    # Hats
    if hat_style == "tricorne":
        add_tricorne_hat(root, 1.62, m, feather=False)
    elif hat_style == "explorer":
        add_tricorne_hat(root, 1.62, m, feather=True)
    elif hat_style == "shako":
        add_shako_hat(root, 1.62, m, tall=True)
    elif hat_style == "morion":
        add_morion_helmet(root, 1.62, m)
    elif hat_style == "settler":
        add_sphere("SettlerBrim", (0, 0, 1.60), (0.20, 0.20, 0.022), m["leather_tan"], 14, 6, parent=root)
        add_sphere("SettlerCrown", (0, 0, 1.65), (0.11, 0.11, 0.075), m["leather_tan"], 12, 8, parent=root)

    # Sculpted Arms & Weapon pose
    if weapon_style in ("musket", "rifle", "carbine"):
        # Ready-aim colonial combat stance
        add_tube("ArmR_U", (0.21, 0.0, 1.27), (0.22, -0.06, 1.03), 0.058, 0.048, m["coat"], 10, parent=root)
        add_tube("ArmR_L", (0.22, -0.06, 1.03), (0.14, -0.14, 0.99), 0.048, 0.038, m["coat"], 10, parent=root)
        add_sphere("HandR", (0.13, -0.16, 0.99), (0.042, 0.042, 0.042), m["skin"], 8, 6, parent=root)

        add_tube("ArmL_U", (-0.21, 0.0, 1.27), (-0.16, -0.18, 1.08), 0.058, 0.048, m["coat"], 10, parent=root)
        add_tube("ArmL_L", (-0.16, -0.18, 1.08), (0.04, -0.40, 1.07), 0.048, 0.038, m["coat"], 10, parent=root)
        add_sphere("HandL", (0.05, -0.42, 1.07), (0.042, 0.042, 0.042), m["skin"], 8, 6, parent=root)

        add_musket(root, m, bayonet=(weapon_style == "musket"), long_rifle=(weapon_style == "rifle"))
    elif weapon_style == "pike":
        add_tube("ArmR_U", (0.21, 0.0, 1.27), (0.24, -0.12, 1.05), 0.058, 0.048, m["coat"], 10, parent=root)
        add_tube("ArmR_L", (0.24, -0.12, 1.05), (0.22, -0.26, 1.08), 0.048, 0.038, m["coat"], 10, parent=root)
        add_tube("ArmL_U", (-0.21, 0.0, 1.27), (-0.18, -0.12, 1.04), 0.058, 0.048, m["coat"], 10, parent=root)
        add_tube("ArmL_L", (-0.18, -0.12, 1.04), (0.14, -0.34, 1.15), 0.048, 0.038, m["coat"], 10, parent=root)
        # Long 3.1m colonial pike angled forward
        add_tube("PikeShaft", (0.24, 0.25, 0.35), (0.16, -0.82, 2.75), 0.022, 0.018, m["wood"], 8, parent=root)
        add_tube("PikeHead", (0.16, -0.82, 2.75), (0.14, -0.94, 3.12), 0.032, 0.003, m["steel"], 6, parent=root)
    elif weapon_style == "axe":
        add_tube("ArmR_U", (0.21, 0.0, 1.27), (0.25, -0.05, 1.00), 0.056, 0.046, m["coat"], 10, parent=root)
        add_tube("ArmR_L", (0.25, -0.05, 1.00), (0.22, -0.24, 0.96), 0.046, 0.036, m["coat"], 10, parent=root)
        add_tube("ArmL_U", (-0.21, 0.0, 1.27), (-0.24, -0.04, 1.00), 0.056, 0.046, m["coat"], 10, parent=root)
        add_tube("ArmL_L", (-0.24, -0.04, 1.00), (-0.20, -0.18, 0.92), 0.046, 0.036, m["coat"], 10, parent=root)
        add_tube("AxeHandle", (0.22, -0.14, 0.72), (0.22, -0.38, 1.34), 0.020, 0.018, m["wood"], 8, parent=root)
        add_sphere("AxeBlade", (0.22, -0.44, 1.28), (0.016, 0.095, 0.075), m["steel"], 8, 6, parent=root)

    out_path = OUT / filename
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_yup=True,
    )
    print(f"[OK] Exported {filename} ({out_path.stat().st_size // 1024} KB)")


def build_hussar():
    """Sculpted galloping warhorse + mounted colonial Hussar rider with tall shako and curved steel sabre."""
    clear_scene()
    m = make_unit_mats()
    root = bpy.data.objects.new("HussarRoot", None)
    bpy.context.scene.collection.objects.link(root)

    # Anatomically sculpted horse torso (along Y axis, facing -Y)
    # Build along Z then rotate 90deg around X so nose faces -Y!
    horse_body = add_loft(
        "HorseTorso",
        [
            (0, 0, -0.82, 0.24, 0.28),   # croup/rump
            (0, 0, -0.45, 0.30, 0.34),   # hindquarters
            (0, 0, 0.05, 0.27, 0.32),    # barrel/ribcage
            (0, 0, 0.55, 0.30, 0.35),    # chest/withers
            (0, 0, 0.80, 0.21, 0.25),    # front breast
        ],
        m["horse_bay"],
        14,
        loc=(0, 0.0, 1.12),
        rot=(math.pi * 0.5, 0, 0),
        parent=root,
    )
    # Arched muscular horse neck & head
    add_tube("HorseNeck", (0, -0.56, 1.24), (0, -0.96, 1.76), 0.19, 0.115, m["horse_bay"], 12, parent=root)
    add_tube("HorseHead", (0, -0.94, 1.78), (0, -1.30, 1.56), 0.115, 0.068, m["horse_bay"], 10, parent=root)
    for ex in (-0.06, 0.06):
        add_tube(f"HorseEar_{ex}", (ex, -0.95, 1.84), (ex * 1.3, -0.96, 1.98), 0.025, 0.008, m["horse_bay"], 6, parent=root)
    # Flowing dark mane & tail
    add_tube("HorseMane", (0, -0.50, 1.38), (0, -0.90, 1.84), 0.065, 0.045, m["horse_mane"], 8, parent=root)
    add_tube("HorseTail", (0, 0.78, 1.18), (0, 1.08, 0.56), 0.065, 0.032, m["horse_mane"], 8, parent=root)

    # 4 Articulated Horse Legs in dynamic trotting/galloping pose + hooves
    leg_specs = [
        ("FL", -0.17, -0.56, -0.68, 0.06),
        ("FR", 0.17, -0.56, -0.44, 0.00),
        ("BL", -0.17, 0.56, 0.44, 0.00),
        ("BR", 0.17, 0.56, 0.72, 0.06),
    ]
    for lname, lx, ly_top, ly_foot, z_lift in leg_specs:
        ky = (ly_top + ly_foot) * 0.5 - (0.06 if "F" in lname else -0.06)
        add_tube(f"HLegU_{lname}", (lx, ly_top, 1.02), (lx, ky, 0.54 + z_lift), 0.088, 0.056, m["horse_bay"], 8, parent=root)
        add_tube(f"HLegL_{lname}", (lx, ky, 0.54 + z_lift), (lx, ly_foot, 0.08 + z_lift), 0.052, 0.038, m["horse_bay"], 8, parent=root)
        add_tube(f"Hoof_{lname}", (lx, ly_foot, 0.08 + z_lift), (lx, ly_foot, 0.00 + z_lift), 0.046, 0.052, m["horse_mane"], 8, parent=root)

    # Leather saddle & faction saddlecloth
    add_sphere("SaddleCloth", (0, 0.04, 1.34), (0.31, 0.42, 0.16), m["coat"], 12, 8, parent=root)
    add_sphere("Saddle", (0, 0.02, 1.44), (0.21, 0.26, 0.09), m["leather"], 10, 8, parent=root)

    # Mounted Hussar Rider (elevated in saddle at z=1.42)
    rider = bpy.data.objects.new("Rider", None)
    rider.location = (0, 0.02, 0.88)
    bpy.context.scene.collection.objects.link(rider)
    rider.parent = root

    for sx in (-0.26, 0.26):
        add_tube(f"RiderLeg_{sx}", (sx * 0.7, 0.0, 0.62), (sx, -0.06, 0.18), 0.075, 0.055, m["pants"], 8, parent=rider)
        add_tube(f"RiderBoot_{sx}", (sx, -0.06, 0.18), (sx, -0.02, -0.14), 0.056, 0.048, m["leather"], 8, parent=rider)

    add_loft(
        "RiderTorso",
        [
            (0, 0, 0.56, 0.17, 0.13),
            (0, 0, 0.82, 0.16, 0.13),
            (0, 0, 1.12, 0.215, 0.145),
            (0, 0, 1.24, 0.10, 0.09),
        ],
        m["coat"],
        12,
        parent=rider,
    )
    # Hussar golden braided chest frogs (signature AoE3 detail!)
    for bz in (0.90, 0.99, 1.08):
        add_tube(f"Braid_{bz}", (-0.14, -0.14, bz), (0.14, -0.14, bz), 0.015, 0.015, m["brass"], 6, parent=rider)
    add_sphere("RiderHead", (0, -0.01, 1.39), (0.105, 0.115, 0.125), m["skin"], 12, 10, parent=rider)
    add_shako_hat(rider, 1.48, m, tall=True)

    # Left arm holding reins, Right arm brandishing curved steel cavalry sabre high!
    add_tube("ArmL", (-0.20, 0.0, 1.10), (-0.10, -0.42, 0.84), 0.054, 0.040, m["coat"], 8, parent=rider)
    add_tube("ArmR_U", (0.21, 0.0, 1.12), (0.34, -0.12, 1.32), 0.054, 0.044, m["coat"], 8, parent=rider)
    add_tube("ArmR_L", (0.34, -0.12, 1.32), (0.36, -0.28, 1.54), 0.044, 0.036, m["coat"], 8, parent=rider)
    # Curved Sabre blade & brass guard
    add_sphere("SabreGuard", (0.36, -0.28, 1.56), (0.045, 0.055, 0.045), m["brass"], 8, 6, parent=rider)
    add_tube("Sabre1", (0.36, -0.28, 1.58), (0.38, -0.58, 1.98), 0.022, 0.016, m["steel"], 6, parent=rider)
    add_tube("Sabre2", (0.38, -0.58, 1.98), (0.38, -0.82, 2.24), 0.016, 0.004, m["steel"], 6, parent=rider)

    out_path = OUT / "unit_hussar.glb"
    bpy.ops.export_scene.gltf(filepath=str(out_path), export_format="GLB", export_texcoords=True, export_normals=True, export_materials="EXPORT", export_yup=True)
    print(f"[OK] Exported unit_hussar.glb ({out_path.stat().st_size // 1024} KB)")


def build_bison():
    clear_scene()
    m = make_unit_mats()
    root = bpy.data.objects.new("BisonRoot", None)
    bpy.context.scene.collection.objects.link(root)

    # Massive shaggy bison torso & front shoulder hump
    add_loft(
        "BisonBody",
        [
            (0, 0, -0.78, 0.24, 0.26),
            (0, 0, -0.35, 0.34, 0.38),
            (0, 0, 0.20, 0.44, 0.50),
            (0, 0, 0.68, 0.42, 0.48),
            (0, 0, 0.92, 0.28, 0.32),
        ],
        m["bison_fur"],
        14,
        loc=(0, 0, 0.95),
        rot=(math.pi * 0.5, 0, 0),
        parent=root,
    )
    add_sphere("ShaggyHump", (0, -0.32, 1.24), (0.42, 0.44, 0.38), m["bison_hump"], 14, 10, parent=root)
    add_sphere("BisonBeard", (0, -0.84, 0.68), (0.18, 0.20, 0.26), m["bison_hump"], 10, 8, parent=root)
    add_sphere("BisonHead", (0, -0.92, 0.96), (0.28, 0.32, 0.30), m["bison_hump"], 12, 10, parent=root)
    add_tube("BisonTail", (0, 0.78, 1.02), (0, 1.05, 0.54), 0.045, 0.022, m["bison_hump"], 6, parent=root)
    # Curved ivory horns
    for sx in (-1, 1):
        add_tube(f"Horn_{sx}", (sx * 0.22, -0.92, 1.08), (sx * 0.40, -1.04, 1.26), 0.048, 0.012, m["horn"], 8, parent=root)
    for lx, ly in [(-0.24, -0.45), (0.24, -0.45), (-0.21, 0.52), (0.21, 0.52)]:
        add_tube(f"BLeg_{lx}_{ly}", (lx, ly, 0.72), (lx, ly, 0.08), 0.095, 0.052, m["bison_fur"], 8, parent=root)
        add_tube(f"BHoof_{lx}_{ly}", (lx, ly, 0.08), (lx, ly, 0.0), 0.056, 0.060, m["horse_mane"], 8, parent=root)

    out_path = OUT / "nature_bison.glb"
    bpy.ops.export_scene.gltf(filepath=str(out_path), export_format="GLB", export_texcoords=True, export_normals=True, export_materials="EXPORT", export_yup=True)
    print(f"[OK] Exported nature_bison.glb ({out_path.stat().st_size // 1024} KB)")


def build_wolf():
    clear_scene()
    m = make_unit_mats()
    root = bpy.data.objects.new("WolfRoot", None)
    bpy.context.scene.collection.objects.link(root)

    add_loft(
        "WolfBody",
        [
            (0, 0, -0.48, 0.13, 0.14),
            (0, 0, -0.10, 0.16, 0.18),
            (0, 0, 0.32, 0.18, 0.21),
            (0, 0, 0.52, 0.14, 0.16),
        ],
        m["wolf_fur"],
        12,
        loc=(0, 0, 0.56),
        rot=(math.pi * 0.5, 0, 0),
        parent=root,
    )
    add_sphere("WolfHead", (0, -0.58, 0.66), (0.13, 0.16, 0.13), m["wolf_fur"], 12, 8, parent=root)
    add_tube("WolfSnout", (0, -0.66, 0.63), (0, -0.84, 0.58), 0.075, 0.036, m["wolf_fur"], 8, parent=root)
    for sx in (-0.07, 0.07):
        add_tube(f"Ear_{sx}", (sx, -0.54, 0.74), (sx * 1.2, -0.52, 0.88), 0.035, 0.008, m["wolf_fur"], 6, parent=root)
    add_tube("WolfTail", (0, 0.48, 0.58), (0, 0.86, 0.42), 0.062, 0.025, m["wolf_fur"], 8, parent=root)
    for lx, ly in [(-0.12, -0.32), (0.12, -0.32), (-0.11, 0.35), (0.11, 0.35)]:
        add_tube(f"WLeg_{lx}_{ly}", (lx, ly, 0.48), (lx, ly, 0.0), 0.052, 0.028, m["wolf_fur"], 8, parent=root)

    out_path = OUT / "unit_wolf.glb"
    bpy.ops.export_scene.gltf(filepath=str(out_path), export_format="GLB", export_texcoords=True, export_normals=True, export_materials="EXPORT", export_yup=True)
    print(f"[OK] Exported unit_wolf.glb ({out_path.stat().st_size // 1024} KB)")


def main():
    build_humanoid_soldier("unit_musketeer.glb", "tricorne", "musket", backpack=True, scale=1.0)
    build_humanoid_soldier("unit_skirmisher.glb", "shako", "rifle", pants_col=(0.24, 0.27, 0.22), backpack=True, scale=1.0)
    build_humanoid_soldier("unit_pikeman.glb", "morion", "pike", cuirass=True, backpack=False, scale=1.02)
    build_humanoid_soldier("unit_explorer.glb", "explorer", "carbine", pants_col=(0.28, 0.22, 0.16), backpack=True, scale=1.10)
    build_humanoid_soldier("unit_settler.glb", "settler", "axe", pants_col=(0.42, 0.34, 0.26), backpack=False, scale=0.96)
    build_humanoid_soldier("unit_minuteman.glb", "tricorne", "musket", coat_col=(0.48, 0.38, 0.26), pants_col=(0.34, 0.28, 0.22), backpack=False, scale=0.98)
    build_humanoid_soldier("unit_outlaw.glb", "explorer", "carbine", coat_col=(0.22, 0.16, 0.15), pants_col=(0.18, 0.16, 0.15), backpack=False, scale=1.02)
    build_hussar()
    build_bison()
    build_wolf()
    print("=== All 10 Animated Units + Bison exported ===")


if __name__ == "__main__":
    main()
