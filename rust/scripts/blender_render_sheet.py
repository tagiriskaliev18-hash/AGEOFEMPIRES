"""Render a 4x3 studio contact sheet of key exported .glb models for visual QC."""
import math
from pathlib import Path
import bpy
from mathutils import Vector

ROOT = Path(r"C:\Users\user\Desktop\ageofempires\AOE3_Rust")
MODELS = ROOT / "assets" / "models"
OUT_IMG = Path(r"C:\Users\user\.gemini\antigravity\brain\cfd49e54-c8d1-47f6-9701-9a5e715ff77e\scratch\blender_models_sheet.png")
OUT_IMG.parent.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 1600
scene.render.resolution_y = 1000
scene.render.filepath = str(OUT_IMG)
scene.view_settings.view_transform = "AgX"

# Warm golden-hour studio world + HDRI if present
world = bpy.data.worlds.new("Studio")
scene.world = world
world.use_nodes = True
nt = world.node_tree
bg = nt.nodes.get("Background")
hdri = ROOT / "assets" / "textures" / "hdri" / "frontier_sky.hdr"
if hdri.exists():
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(hdri))
    nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.85
else:
    bg.inputs["Color"].default_value = (0.14, 0.16, 0.22, 1.0)

# Sun light
sun_d = bpy.data.lights.new("Sun", type="SUN")
sun_d.energy = 3.5
sun_d.color = (1.0, 0.91, 0.76)
sun = bpy.data.objects.new("Sun", sun_d)
sun.rotation_euler = (math.radians(48), math.radians(15), math.radians(-35))
scene.collection.objects.link(sun)

# Ground stage
bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
gnd = bpy.context.active_object
gm = bpy.data.materials.new("StageGround")
gm.use_nodes = True
gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.16, 0.19, 0.14, 1.0)
gm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.88
gnd.data.materials.append(gm)

showcase = [
    ("building_town_center.glb", (-8.5, 4.5, 0), 1.0, 0.4),
    ("building_fort.glb", (-2.2, 4.5, 0), 0.9, 0.3),
    ("building_mill.glb", (3.8, 4.5, 0), 1.0, 0.2),
    ("building_house.glb", (8.5, 4.5, 0), 1.15, 0.4),
    ("building_barracks.glb", (-8.5, -0.8, 0), 1.0, 0.35),
    ("building_market.glb", (-2.8, -0.8, 0), 1.0, 0.35),
    ("nature_oak_tree.glb", (2.8, -0.5, 0), 1.0, 0.0),
    ("nature_fir_sapling.glb", (8.2, -0.5, 0), 1.35, 0.0),
    ("prop_cannon_ph.glb", (-7.5, -5.2, 0), 1.9, 0.5),
    ("unit_hussar.glb", (-3.5, -5.2, 0), 1.45, 0.55),
    ("unit_musketeer.glb", (0.2, -5.2, 0), 1.65, 0.4),
    ("unit_pikeman.glb", (3.0, -5.2, 0), 1.55, 0.4),
    ("nature_bison.glb", (6.2, -5.2, 0), 1.45, 0.7),
    ("prop_stagecoach.glb", (9.6, -5.2, 0), 1.35, 0.5),
]

for fname, pos, sc, rz in showcase:
    p = MODELS / fname
    if not p.exists():
        print(f"Missing {fname}")
        continue
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(p))
    added = [o for o in scene.objects if o not in before]
    roots = [o for o in added if o.parent is None]
    holder = bpy.data.objects.new(f"Hold_{fname}", None)
    scene.collection.objects.link(holder)
    for r in roots:
        r.parent = holder
    holder.location = pos
    holder.scale = (sc, sc, sc)
    holder.rotation_euler = (0, 0, rz)

# Camera looking across the showcase deck
cam_d = bpy.data.cameras.new("Cam")
cam_d.lens = 42
cam = bpy.data.objects.new("Cam", cam_d)
cam.location = (0.5, -18.5, 11.2)
direction = Vector((0.3, -0.2, 1.4)) - cam.location
cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
scene.collection.objects.link(cam)
scene.camera = cam

bpy.ops.render.render(write_still=True)
print("Rendered contact sheet:", OUT_IMG)
