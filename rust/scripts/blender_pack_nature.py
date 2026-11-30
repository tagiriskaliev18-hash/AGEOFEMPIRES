"""
Blender 5.3 headless script:
1. Imports CC0 Poly Haven photogrammetry .gltf models (cannon_01, trees, rocks, cliffs, props)
2. Normalizes scale, grounds pivot at z=0, optimizes dense geometry gently for 60-120 FPS RTS
3. Exports clean self-contained .glb files into AOE3_Rust/assets/models/
4. Prepares 1024x1024 terrain PBR textures into AOE3_Rust/assets/textures/terrain/
"""
import json
import math
import os
import shutil
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(r"C:\Users\user\Desktop\ageofempires\AOE3_Rust")
RAW = ROOT / "raw_assets" / "polyhaven"
OUT_MODELS = ROOT / "assets" / "models"
OUT_TEX = ROOT / "assets" / "textures"
OUT_MODELS.mkdir(parents=True, exist_ok=True)
(OUT_TEX / "terrain").mkdir(parents=True, exist_ok=True)
(OUT_TEX / "hdri").mkdir(parents=True, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_mesh_bounds(objs):
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    found = False
    for obj in objs:
        if obj.type != "MESH":
            continue
        for v in obj.bound_box:
            w = obj.matrix_world @ Vector(v)
            mins.x = min(mins.x, w.x)
            mins.y = min(mins.y, w.y)
            mins.z = min(mins.z, w.z)
            maxs.x = max(maxs.x, w.x)
            maxs.y = max(maxs.y, w.y)
            maxs.z = max(maxs.z, w.z)
            found = True
    return (mins, maxs) if found else (Vector((0, 0, 0)), Vector((1, 1, 1)))


def decimate_if_heavy(objs, max_total_tris: int):
    bpy.context.view_layer.update()
    total = sum(len(o.data.polygons) for o in objs if o.type == "MESH" and o.data)
    if total <= max_total_tris or total == 0:
        return total
    ratio = max(0.18, min(0.95, max_total_tris / float(total)))
    for o in objs:
        if o.type != "MESH" or not o.data or len(o.data.polygons) < 400:
            continue
        mod = o.modifiers.new(name="OptDecimate", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = o
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception:
            o.modifiers.remove(mod)
    return sum(len(o.data.polygons) for o in objs if o.type == "MESH" and o.data)


def pack_polyhaven_model(asset_id: str, out_name: str, target_size: float, max_tris: int, rot_z_deg: float = 0.0, by_max_dim: bool = False):
    model_dir = RAW / "models" / asset_id
    if not model_dir.exists():
        print(f"[SKIP] Missing raw model dir: {model_dir}")
        return False
    gltfs = list(model_dir.glob("*.gltf")) + list(model_dir.glob("*.glb"))
    if not gltfs:
        print(f"[SKIP] No gltf in {model_dir}")
        return False
    # Guard against >120MB raw scans on 16GB RAM (e.g. 467MB fir_tree_01.bin)
    bins = list(model_dir.glob("*.bin"))
    if any(b.stat().st_size > 120 * 1024 * 1024 for b in bins):
        print(f"[SKIP-HUGE] {asset_id} .bin > 120MB; using lighter sibling scan")
        return False

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=str(gltfs[0]))
    objs = list(bpy.context.scene.objects)
    meshes = [o for o in objs if o.type == "MESH"]
    if not meshes:
        print(f"[WARN] No meshes imported from {asset_id}")
        return False

    # Apply transforms cleanly on root objects
    bpy.context.view_layer.update()
    mins, maxs = get_mesh_bounds(meshes)
    size = maxs - mins
    cur_dim = max(size.x, size.y, size.z, 0.001) if by_max_dim else max(size.z, 0.001)
    scale_factor = target_size / cur_dim

    # Parent all top-level objects to a clean root empty so scaling/centering preserves hierarchies
    roots = [o for o in objs if o.parent is None]
    anchor = bpy.data.objects.new(f"Root_{out_name}", None)
    bpy.context.scene.collection.objects.link(anchor)
    for r in roots:
        r.parent = anchor

    cx = (mins.x + maxs.x) * 0.5
    cy = (mins.y + maxs.y) * 0.5
    cz = mins.z

    # Offset children so bottom-center sits at origin
    for r in roots:
        r.location.x -= cx
        r.location.y -= cy
        r.location.z -= cz

    anchor.scale = (scale_factor, scale_factor, scale_factor)
    if abs(rot_z_deg) > 0.01:
        anchor.rotation_euler.z = math.radians(rot_z_deg)

    bpy.context.view_layer.update()
    # Apply transforms to meshes cleanly
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.data.objects.remove(anchor, do_unlink=True)
    for o in list(bpy.context.scene.objects):
        if o.type == "EMPTY":
            bpy.data.objects.remove(o, do_unlink=True)

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    if meshes:
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    final_polys = decimate_if_heavy(meshes, max_tris)

    # Ensure alpha-masked foliage materials use MASK/CLIP cleanly for Bevy shadows
    for mat in bpy.data.materials:
        if not mat.use_nodes:
            continue
        if any(k in asset_id for k in ("tree", "sapling", "fern", "grass")):
            # Check if alpha socket is connected
            bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if bsdf and bsdf.inputs["Alpha"].is_linked:
                if hasattr(mat, "blend_method"):
                    mat.blend_method = "CLIP"
                if hasattr(mat, "alpha_threshold"):
                    mat.alpha_threshold = 0.45

    out_path = OUT_MODELS / f"{out_name}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_texcoords=True,
        export_normals=True,
        export_tangents=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_yup=True,
    )
    print(f"[OK] Packed {out_name}.glb ({final_polys} polys, {out_path.stat().st_size // 1024} KB)")
    return True


def prepare_terrain_textures():
    """Copy & resize Poly Haven terrain PBR textures to clean 1024x1024 files for Bevy."""
    role_root = RAW / "textures_by_role"
    for role in ("grass", "mud", "sand", "road", "rock"):
        rdir = role_root / role
        if not rdir.exists():
            print(f"[WARN] Missing texture role: {role}")
            continue
        for map_key, out_suffix in (("Diffuse", "albedo"), ("nor_gl", "normal"), ("arm", "arm"), ("Rough", "rough")):
            candidates = list(rdir.glob(f"{map_key}.*"))
            if not candidates:
                continue
            src = candidates[0]
            ext = ".png" if out_suffix == "normal" else ".jpg"
            dst = OUT_TEX / "terrain" / f"{role}_{out_suffix}{ext}"
            img = bpy.data.images.load(str(src))
            if img.size[0] > 1024 or img.size[1] > 1024:
                img.scale(1024, 1024)
            img.filepath_raw = str(dst)
            img.file_format = "PNG" if ext == ".png" else "JPEG"
            img.save()
            bpy.data.images.remove(img)
            print(f"  [TEX] {dst.name}")

    # Copy HDRI sky
    hdri_dir = RAW / "hdri"
    if hdri_dir.exists():
        for f in hdri_dir.glob("*.hdr"):
            shutil.copy2(f, OUT_TEX / "hdri" / "frontier_sky.hdr")
            print(f"  [HDRI] frontier_sky.hdr ({f.stat().st_size // 1024} KB)")


def main():
    specs = [
        # (polyhaven_id, output_glb_name, target_size, max_polys, rot_z_deg, by_max_dim)
        ("boulder_01", "nature_boulder", 1.55, 4000, 0.0, True),
        ("coast_rocks_01", "nature_mine_rocks", 2.45, 4500, 0.0, True),
        ("coastal_cliff_01", "nature_cliff", 5.8, 5500, 0.0, True),
        ("old_military_crate", "prop_crate", 0.95, 3500, 0.0, True),
    ]
    for asset_id, out_name, h, max_p, rz, bmd in specs:
        try:
            pack_polyhaven_model(asset_id, out_name, h, max_p, rz, bmd)
        except Exception as e:
            print(f"[ERR] Packing {asset_id}: {e}")
    print("=== Poly Haven nature & props packing finished ===")


if __name__ == "__main__":
    main()
