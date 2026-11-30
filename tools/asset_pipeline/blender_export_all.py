"""Blender 5.3 headless asset exporter:
Exports all 28 buildings, 7 rigged animated units, 8 nature/resource/wildlife models
to game/public/assets/models/*.glb and renders 21 transparent EEVEE HUD portraits
to game/public/assets/icons/*.png.
"""

from __future__ import annotations

import argparse
import glob
import json
import math
import os
from pathlib import Path
import random
import sys
import tempfile
import xml.etree.ElementTree as ET

# Ensure collada_support's pycollada wheel is always importable even after read_factory_settings
for _whl in glob.glob(
    r"C:\Users\tagir\AppData\Roaming\Blender Foundation\Blender\5.3\extensions\blender_org\collada_support\wheels\*.whl"
):
    if _whl not in sys.path:
        sys.path.append(_whl)

import addon_utils
import bmesh
import bpy
from io_scene_gltf2.blender.com.material_helpers import create_settings_group, get_gltf_node_name
from mathutils import Euler, Matrix, Quaternion, Vector
import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[2]
RAW_CACHE_DIR = Path(
    r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch\raw_0ad_cache"
)
OPT_TEX_DIR = Path(
    r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch\opt_textures"
)
AUTHORED_TEX_DIR = OPT_TEX_DIR / "authored"
TERRAIN_TEX_DIR = REPO_ROOT / "game" / "public" / "assets" / "textures" / "terrain"
MANIFEST_PATH = Path(
    r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch\asset_manifest.json"
)
MODELS_DIR = REPO_ROOT / "game" / "public" / "assets" / "models"
ICONS_DIR = REPO_ROOT / "game" / "public" / "assets" / "icons"

COLLADA_NS = "http://www.collada.org/2005/11/COLLADASchema"
UNIT_TO_METERS = 0.45
ANIM_FPS = 24
ROYAL_BLUE_LINEAR = (0.025, 0.150, 0.434, 1.0)  # #2b6cb0 in linear space


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    addon_utils.enable("bl_ext.blender_org.collada_support")


def raw_dae(repo: str, rel_path: str) -> Path:
    return RAW_CACHE_DIR / repo / rel_path


def opt_tex(repo: str, rel_path: str, tier: str = "std") -> Path:
    rel_png = Path(rel_path).with_suffix(".png")
    p = OPT_TEX_DIR / tier / repo / rel_png
    if p.exists():
        return p
    p_std = OPT_TEX_DIR / "std" / repo / rel_png
    if p_std.exists():
        return p_std
    return RAW_CACHE_DIR / repo / rel_path


def import_dae_raw_units(dae_path: Path):
    """Import Collada .dae at raw 0 A.D. units, stripping lights/cameras/anims that crash collada_support."""
    ET.register_namespace("", COLLADA_NS)
    tree = ET.parse(dae_path)
    root = tree.getroot()
    ns = {"c": COLLADA_NS}

    unit_el = root.find(".//c:unit", ns)
    if unit_el is not None:
        unit_el.set("meter", "1")
        unit_el.set("name", "meter")

    for tag in ("library_lights", "library_cameras", "library_animations"):
        el = root.find(f"c:{tag}", ns)
        if el is not None:
            root.remove(el)

    for parent in root.iter():
        for ch in list(parent):
            if ch.tag in (f"{{{COLLADA_NS}}}instance_light", f"{{{COLLADA_NS}}}instance_camera"):
                parent.remove(ch)

    with tempfile.NamedTemporaryFile(suffix=".dae", delete=False) as tmp:
        tmp_path = tmp.name
    try:
        tree.write(tmp_path, encoding="utf-8", xml_declaration=True)
        bpy.ops.import_scene.collada(filepath=tmp_path, import_units=False)
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)


def load_image(filepath: Path, colorspace: str = "sRGB"):
    img = bpy.data.images.load(str(filepath), check_existing=True)
    img.colorspace_settings.name = colorspace
    return img


def build_pbr_material(
    name: str,
    base_path: Path,
    norm_path: Path | None = None,
    spec_path: Path | None = None,
    ao_path: Path | None = None,
    uv0_name: str = "UVMap",
    uv1_name: str | None = None,
    player_color: bool = False,
    foliage_cutout: bool = False,
    roughness_default: float = 0.78,
    metallic_default: float = 0.0,
    spec_is_roughness: bool = False,
    emissive_color: tuple[float, float, float, float] | None = None,
    emissive_strength: float = 0.0,
):
    """Build Principled BSDF material.
    - player_color=True: keeps BaseTex RGBA alpha intact for Three.js shader; composites Royal Blue for EEVEE icon renders.
    - foliage_cutout=True: links Alpha for MASK cutout (trees, bushes).
    """
    mat = bpy.data.materials.new(name=name)
    mat["is_player_color"] = player_color
    mat["is_foliage"] = foliage_cutout

    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (620, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.name = "Principled BSDF"
    bsdf.location = (300, 0)
    bsdf.inputs["Roughness"].default_value = roughness_default
    bsdf.inputs["Metallic"].default_value = metallic_default
    if emissive_color is not None and emissive_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = emissive_color
        bsdf.inputs["Emission Strength"].default_value = emissive_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    uv0 = nt.nodes.new("ShaderNodeUVMap")
    uv0.uv_map = uv0_name
    uv0.location = (-700, 200)

    tex_base = nt.nodes.new("ShaderNodeTexImage")
    tex_base.name = "BaseTex"
    tex_base.image = load_image(base_path, "sRGB")
    tex_base.location = (-420, 280)
    nt.links.new(uv0.outputs["UV"], tex_base.inputs["Vector"])

    if player_color:
        # Prepare preview node network for EEVEE Royal Blue compositing (toggled off for GLB export)
        mul = nt.nodes.new("ShaderNodeMix")
        mul.name = "PlayerTintMul"
        mul.data_type = "RGBA"
        mul.blend_type = "MULTIPLY"
        mul.inputs["Factor"].default_value = 1.0
        mul.inputs["B"].default_value = ROYAL_BLUE_LINEAR
        mul.location = (-120, 360)
        nt.links.new(tex_base.outputs["Color"], mul.inputs["A"])

        mix = nt.nodes.new("ShaderNodeMix")
        mix.name = "PlayerColorMix"
        mix.data_type = "RGBA"
        mix.blend_type = "MIX"
        mix.location = (90, 280)
        nt.links.new(tex_base.outputs["Alpha"], mix.inputs["Factor"])
        nt.links.new(mul.outputs["Result"], mix.inputs["A"])
        nt.links.new(tex_base.outputs["Color"], mix.inputs["B"])
        nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    else:
        nt.links.new(tex_base.outputs["Color"], bsdf.inputs["Base Color"])

    if foliage_cutout:
        mat.surface_render_method = "DITHERED"
        nt.links.new(tex_base.outputs["Alpha"], bsdf.inputs["Alpha"])

    if norm_path and norm_path.exists():
        tex_norm = nt.nodes.new("ShaderNodeTexImage")
        tex_norm.image = load_image(norm_path, "Non-Color")
        tex_norm.location = (-420, -40)
        norm_node = nt.nodes.new("ShaderNodeNormalMap")
        norm_node.uv_map = uv0_name
        norm_node.location = (-80, -40)
        nt.links.new(uv0.outputs["UV"], tex_norm.inputs["Vector"])
        nt.links.new(tex_norm.outputs["Color"], norm_node.inputs["Color"])
        nt.links.new(norm_node.outputs["Normal"], bsdf.inputs["Normal"])

    if spec_path and spec_path.exists():
        tex_spec = nt.nodes.new("ShaderNodeTexImage")
        tex_spec.image = load_image(spec_path, "Non-Color")
        tex_spec.location = (-420, -340)
        nt.links.new(uv0.outputs["UV"], tex_spec.inputs["Vector"])
        if spec_is_roughness:
            nt.links.new(tex_spec.outputs["Color"], bsdf.inputs["Roughness"])
        else:
            inv = nt.nodes.new("ShaderNodeInvert")
            inv.location = (-80, -340)
            nt.links.new(tex_spec.outputs["Color"], inv.inputs["Color"])
            nt.links.new(inv.outputs["Color"], bsdf.inputs["Roughness"])

    if ao_path and ao_path.exists() and uv1_name:
        gltf_name = get_gltf_node_name()
        gltf_grp = (
            bpy.data.node_groups[gltf_name]
            if gltf_name in bpy.data.node_groups
            else create_settings_group(gltf_name)
        )
        gltf_node = nt.nodes.new("ShaderNodeGroup")
        gltf_node.node_tree = gltf_grp
        gltf_node.location = (300, -360)

        uv1 = nt.nodes.new("ShaderNodeUVMap")
        uv1.uv_map = uv1_name
        uv1.location = (-700, -640)

        tex_ao = nt.nodes.new("ShaderNodeTexImage")
        tex_ao.image = load_image(ao_path, "Non-Color")
        tex_ao.location = (-420, -640)
        nt.links.new(uv1.outputs["UV"], tex_ao.inputs["Vector"])
        nt.links.new(tex_ao.outputs["Color"], gltf_node.inputs["Occlusion"])

    return mat


def prepare_materials_for_glb(materials: list[bpy.types.Material]):
    """Switch player-color materials to raw BaseTex + Alpha linked so GLB embeds full RGBA PNGs."""
    for mat in materials:
        if not mat.get("is_player_color"):
            continue
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        tex_base = nt.nodes.get("BaseTex")
        if not bsdf or not tex_base:
            continue
        for l in list(bsdf.inputs["Base Color"].links):
            nt.links.remove(l)
        for l in list(bsdf.inputs["Alpha"].links):
            nt.links.remove(l)
        nt.links.new(tex_base.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(tex_base.outputs["Alpha"], bsdf.inputs["Alpha"])


def post_patch_glb_materials(glb_path: Path, foliage_names: set[str] | None = None):
    """Force OPAQUE on player-color/solid materials (keeping RGBA intact) and MASK doubleSided on foliage."""
    foliage_names = foliage_names or set()
    raw = glb_path.read_bytes()
    magic, version, _ = struct_unpack("<III", raw, 0)
    assert magic == 0x46546C67
    json_len, json_type = struct_unpack("<II", raw, 12)
    assert json_type == 0x4E4F534A
    json_start = 20
    json_end = json_start + json_len
    gltf = json.loads(raw[json_start:json_end].decode("utf-8"))

    for mat in gltf.get("materials", []):
        mname = mat.get("name", "")
        if mname in foliage_names or "foliage" in mname.lower() or "canopy" in mname.lower() or "needles" in mname.lower() or "bush" in mname.lower():
            mat["alphaMode"] = "MASK"
            mat["alphaCutoff"] = 0.4
            mat["doubleSided"] = True
        else:
            mat["alphaMode"] = "OPAQUE"
            mat.pop("alphaCutoff", None)

    rest = raw[json_end:]
    new_json = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    new_json += b" " * ((4 - len(new_json) % 4) % 4)
    new_total = 12 + 8 + len(new_json) + len(rest)
    with open(glb_path, "wb") as f:
        f.write(struct_pack("<III", magic, version, new_total))
        f.write(struct_pack("<II", len(new_json), 0x4E4F534A))
        f.write(new_json)
        f.write(rest)


def struct_pack(fmt, *vals):
    import struct
    return struct.pack(fmt, *vals)


def struct_unpack(fmt, buf, off):
    import struct
    return struct.unpack_from(fmt, buf, off)


def compute_scene_bounds(mesh_objects):
    mins = Vector((float("inf"), float("inf"), float("inf")))
    maxs = Vector((float("-inf"), float("-inf"), float("-inf")))
    deps = bpy.context.evaluated_depsgraph_get()
    for obj in mesh_objects:
        eval_obj = obj.evaluated_get(deps)
        mesh = eval_obj.to_mesh()
        for v in mesh.vertices:
            wp = eval_obj.matrix_world @ v.co
            mins.x = min(mins.x, wp.x)
            mins.y = min(mins.y, wp.y)
            mins.z = min(mins.z, wp.z)
            maxs.x = max(maxs.x, wp.x)
            maxs.y = max(maxs.y, wp.y)
            maxs.z = max(maxs.z, wp.z)
        eval_obj.to_mesh_clear()
    return mins, maxs


def render_studio_icon(mesh_objects, out_png: Path, yaw_deg=35.0, pitch_deg=24.0, size=160, zoom=1.08):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = size
    scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = str(out_png)

    world = bpy.data.worlds.new("StudioWorld")
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.36, 0.39, 0.44, 1.0)
        bg.inputs["Strength"].default_value = 0.85
    scene.world = world

    mins, maxs = compute_scene_bounds(mesh_objects)
    # Clamp building foundation skirt below ground for nicer framing
    if maxs.z - mins.z > 2.5 and mins.z < -0.6:
        mins.z = max(mins.z, -0.35)
    center = (mins + maxs) * 0.5
    radius = (maxs - mins).length * 0.5

    cam_data = bpy.data.cameras.new("IconCam")
    cam_data.lens = 48.0
    cam_obj = bpy.data.objects.new("IconCam", cam_data)
    scene.collection.objects.link(cam_obj)

    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    cam_dir = Vector((
        math.cos(pitch) * math.sin(yaw),
        -math.cos(pitch) * math.cos(yaw),
        math.sin(pitch),
    ))
    dist = radius / math.sin(cam_data.angle * 0.5) * zoom
    cam_obj.location = center + cam_dir * dist
    cam_obj.rotation_euler = (center - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj

    def add_sun(name, rot_deg, energy, color):
        ld = bpy.data.lights.new(name, type="SUN")
        ld.energy = energy
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        scene.collection.objects.link(lo)
        return lo

    key = add_sun("KeySun", (46.0, 0.0, 35.0), 3.6, (1.0, 0.96, 0.90))
    fill = add_sun("FillSun", (60.0, 0.0, -110.0), 1.3, (0.78, 0.86, 1.0))
    rim = add_sun("RimSun", (35.0, 0.0, 175.0), 1.9, (1.0, 0.95, 0.85))

    bpy.ops.render.render(write_still=True)

    for obj in [cam_obj, key, fill, rim]:
        bpy.data.objects.remove(obj, do_unlink=True)


# ---------------------------------------------------------------------------
# Collada Hierarchy & Animation Helpers (handles Biped, Horse, Animals, Siege)
# ---------------------------------------------------------------------------

def normalize_key(s: str) -> str:
    if not s:
        return ""
    if s.endswith("-node"):
        s = s[:-5]
    return s.replace(".", "_").lower()


def resolve_bone_name(nid: str, nname: str, bone_map_norm: dict[str, str]) -> str | None:
    for cand in (nname, nid):
        if not cand:
            continue
        for prefix in ("Biped_", "Horse_Armature_", "Trebuchet_Armature_"):
            if cand.startswith(prefix):
                stripped = cand[len(prefix):]
                k = normalize_key(stripped)
                if k in bone_map_norm:
                    return bone_map_norm[k]
        k = normalize_key(cand)
        if k in bone_map_norm:
            return bone_map_norm[k]
    return None


def parse_dae_hierarchy(dae_path: Path):
    tree = ET.parse(dae_path)
    root = tree.getroot()
    ns = {"c": COLLADA_NS}
    nodes = []
    seen_ids = set()

    def walk(node, parent_id):
        nid = node.attrib.get("id") or node.attrib.get("name") or f"anon_{len(nodes)}"
        if nid in seen_ids:
            # Skip duplicate rig trees (e.g. gather_wood.dae contains two Biped hierarchies)
            return
        seen_ids.add(nid)
        nname = node.attrib.get("name") or nid
        ntype = node.attrib.get("type", "NODE")
        m_el = node.find("c:matrix", ns)
        if m_el is not None and m_el.text:
            vals = [float(x) for x in m_el.text.split()]
            mat = Matrix([vals[0:4], vals[4:8], vals[8:12], vals[12:16]])
        else:
            mat = Matrix.Identity(4)
        nodes.append((nid, nname, parent_id, ntype, mat))
        for ch in node.findall("c:node", ns):
            walk(ch, nid)

    for top in root.findall(".//c:visual_scene/c:node", ns):
        walk(top, None)
    return nodes


def parse_dae_animations(anim_dae_path: Path):
    tree = ET.parse(anim_dae_path)
    root = tree.getroot()
    ns = {"c": COLLADA_NS}
    nodes = parse_dae_hierarchy(anim_dae_path)

    sources = {}
    for src in root.findall(".//c:library_animations//c:source", ns):
        sid = src.attrib.get("id")
        fa = src.find("c:float_array", ns)
        if sid and fa is not None and fa.text:
            sources[sid] = [float(x) for x in fa.text.split()]

    samplers = {}
    for smp in root.findall(".//c:library_animations//c:sampler", ns):
        sm_id = smp.attrib.get("id")
        inp_id = out_id = None
        for inp in smp.findall("c:input", ns):
            sem = inp.attrib.get("semantic")
            src_ref = inp.attrib.get("source", "").lstrip("#")
            if sem == "INPUT":
                inp_id = src_ref
            elif sem == "OUTPUT":
                out_id = src_ref
        if sm_id and inp_id and out_id:
            samplers[sm_id] = (inp_id, out_id)

    node_anims = {}
    for ch in root.findall(".//c:library_animations//c:channel", ns):
        target = ch.attrib.get("target", "")
        if not target.endswith("/transform"):
            continue
        node_id = target[:-len("/transform")]
        sm_ref = ch.attrib.get("source", "").lstrip("#")
        if sm_ref not in samplers:
            continue
        inp_id, out_id = samplers[sm_ref]
        times = sources.get(inp_id, [])
        floats = sources.get(out_id, [])
        if not times or len(floats) != len(times) * 16:
            continue
        mats = []
        for i in range(len(times)):
            chunk = floats[i * 16:(i + 1) * 16]
            mats.append(Matrix([chunk[0:4], chunk[4:8], chunk[8:12], chunk[12:16]]))
        node_anims[node_id] = (times, mats)

    return nodes, node_anims


def apply_animation_to_armature(
    arm_obj,
    rest_dae_nodes,
    anim_dae_path: Path,
    action_name: str,
    speed_mult: float = 1.0,
    track_name: str | None = None,
    skip_nonroot_location: bool = False,
):
    """Map Collada animation onto arm_obj and push an NLA strip named track_name or action_name."""
    bone_map_norm = {normalize_key(b.name): b.name for b in arm_obj.data.bones}

    rest_world = {}
    for nid, nname, parent_id, ntype, mat in rest_dae_nodes:
        pw = rest_world[parent_id] if parent_id in rest_world else Matrix.Identity(4)
        rest_world[nid] = pw @ mat

    roll_offset = {}
    rest_rel_blender = {}
    for nid, nname, parent_id, ntype, _ in rest_dae_nodes:
        if ntype != "JOINT":
            continue
        bname = resolve_bone_name(nid, nname, bone_map_norm)
        if bname and bname in arm_obj.data.bones:
            b = arm_obj.data.bones[bname]
            roll_offset[bname] = rest_world[nid].inverted() @ b.matrix_local
            rest_rel_blender[bname] = (
                b.parent.matrix_local.inverted() @ b.matrix_local
                if b.parent else b.matrix_local.copy()
            )

    anim_nodes, node_anims = parse_dae_animations(anim_dae_path)
    if not node_anims:
        raise RuntimeError(f"No /transform animation channels found in {anim_dae_path}")

    # Detect global skeleton scale mismatch between rest DAE and anim DAE (e.g. wolf 1.667x)
    dae_scale = 1.0
    if skip_nonroot_location:
        rest_t_map = {
            nid: mat.to_translation().length
            for nid, _, _, ntype, mat in rest_dae_nodes
            if ntype == "JOINT"
        }
        ratios = []
        for nid, _, _, ntype, mat in anim_nodes:
            if ntype == "JOINT" and nid in rest_t_map and rest_t_map[nid] > 1e-4:
                alen = mat.to_translation().length
                if alen > 1e-4:
                    ratios.append(alen / rest_t_map[nid])
        if ratios:
            ratios.sort()
            med = ratios[len(ratios) // 2]
            if abs(med - 1.0) > 0.05:
                dae_scale = med

    master_times = max((t for t, _ in node_anims.values()), key=len)
    t0 = master_times[0]
    t_span = master_times[-1] - t0
    dur_sec = (t_span / speed_mult) if t_span > 0 else 0.0
    frame_end = max(1, round(dur_sec * ANIM_FPS))

    # Also build fallback lookup by normalized node_id in case channel target differs slightly
    node_anims_norm = {normalize_key(k): v for k, v in node_anims.items()}

    action = bpy.data.actions.new(name=f"{arm_obj.name}_{action_name}")
    action.use_fake_user = True
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = action
    if hasattr(action, "slots") and len(action.slots) == 0:
        slot = action.slots.new(id_type="OBJECT", name=arm_obj.name)
        arm_obj.animation_data.action_slot = slot

    prev_quats: dict[str, Quaternion] = {}

    for f_idx, t_sec in enumerate(master_times):
        frame = ((t_sec - t0) / t_span) * frame_end if t_span > 0 else float(f_idx)
        anim_world_dae = {}
        anim_world_blender = {}

        for nid, nname, parent_id, ntype, static_mat in anim_nodes:
            if nid in node_anims:
                _, m_arr = node_anims[nid]
                local_m = m_arr[min(f_idx, len(m_arr) - 1)]
            elif normalize_key(nid) in node_anims_norm:
                _, m_arr = node_anims_norm[normalize_key(nid)]
                local_m = m_arr[min(f_idx, len(m_arr) - 1)]
            else:
                local_m = static_mat

            if skip_nonroot_location and dae_scale != 1.0 and ntype == "JOINT":
                local_m = local_m.copy()
                local_m[0][3] /= dae_scale
                local_m[1][3] /= dae_scale
                local_m[2][3] /= dae_scale

            pw = anim_world_dae[parent_id] if parent_id in anim_world_dae else Matrix.Identity(4)
            anim_world_dae[nid] = pw @ local_m

            if ntype == "JOINT":
                bname = resolve_bone_name(nid, nname, bone_map_norm)
                if bname and bname in roll_offset:
                    w_bl = anim_world_dae[nid] @ roll_offset[bname]
                    anim_world_blender[bname] = w_bl

                    pb = arm_obj.pose.bones[bname]
                    b = arm_obj.data.bones[bname]
                    if b.parent and b.parent.name in anim_world_blender:
                        pose_rel = anim_world_blender[b.parent.name].inverted() @ w_bl
                    else:
                        pose_rel = w_bl

                    mat_basis = rest_rel_blender[bname].inverted() @ pose_rel
                    loc, quat, scl = mat_basis.decompose()
                    if skip_nonroot_location and b.parent is not None:
                        loc = Vector((0.0, 0.0, 0.0))

                    prev_q = prev_quats.get(bname)
                    if prev_q is not None and prev_q.dot(quat) < 0.0:
                        quat = -quat
                    prev_quats[bname] = quat.copy()

                    pb.rotation_mode = "QUATERNION"
                    pb.location = loc
                    pb.rotation_quaternion = quat
                    pb.scale = scl

                    pb.keyframe_insert(data_path="location", frame=frame)
                    pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
                    pb.keyframe_insert(data_path="scale", frame=frame)

    nla_name = track_name or action_name
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = nla_name
    strip = track.strips.new(name=nla_name, start=0, action=action)
    strip.action_frame_start = 0.0
    strip.action_frame_end = float(frame_end)
    strip.frame_start = 0.0
    strip.frame_end = float(frame_end)
    strip.name = nla_name
    arm_obj.animation_data.action = None
    return action


def build_joint_world_map(rest_dae_nodes, arm_obj) -> dict[str, Matrix]:
    bone_map_norm = {normalize_key(b.name): b.name for b in arm_obj.data.bones}
    rest_world = {}
    out = {}
    for nid, nname, parent_id, ntype, mat in rest_dae_nodes:
        pw = rest_world[parent_id] if parent_id in rest_world else Matrix.Identity(4)
        w = pw @ mat
        rest_world[nid] = w
        if ntype == "JOINT":
            bname = resolve_bone_name(nid, nname, bone_map_norm)
            if bname:
                out[bname] = w
    return out


def attach_prop_to_bone(
    arm_obj,
    joint_world_by_name: dict[str, Matrix],
    dae_path: Path,
    bone_candidates: list[str],
    mat,
    prop_name: str | None = None,
    local_offset: Matrix | None = None,
):
    bone_map_norm = {normalize_key(b.name): b.name for b in arm_obj.data.bones}
    bone_name = None
    for c in bone_candidates:
        if c in arm_obj.data.bones:
            bone_name = c
            break
        k = normalize_key(c)
        if k in bone_map_norm:
            bone_name = bone_map_norm[k]
            break
    if not bone_name:
        raise KeyError(f"None of prop bones {bone_candidates} found in {arm_obj.name}")

    before = set(bpy.data.objects.keys())
    import_dae_raw_units(dae_path)
    after = set(bpy.data.objects.keys())
    new_objs = [bpy.data.objects[k] for k in (after - before)]

    meshes = [o for o in new_objs if o.type == "MESH"]
    if meshes:
        bpy.ops.object.select_all(action="DESELECT")
        for m in meshes:
            m.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
        if prop_name and len(meshes) > 1:
            bpy.ops.object.join()
            meshes = [bpy.context.view_layer.objects.active]

    for o in new_objs:
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    b = arm_obj.data.bones[bone_name]
    joint_world_dae = joint_world_by_name[bone_name]

    for m in meshes:
        if prop_name:
            m.name = prop_name
        m.data.materials.clear()
        m.data.materials.append(mat)
        bpy.ops.object.select_all(action="DESELECT")
        m.select_set(True)
        bpy.context.view_layer.objects.active = m
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

        m.parent = arm_obj
        m.parent_type = "BONE"
        m.parent_bone = bone_name
        bone_tail_offset = Matrix.Translation((0.0, b.length, 0.0))
        m.matrix_parent_inverse = (arm_obj.matrix_world @ b.matrix_local @ bone_tail_offset).inverted() @ joint_world_dae
        m.matrix_basis = local_offset if local_offset is not None else Matrix.Identity(4)

    return meshes


# ---------------------------------------------------------------------------
# 1. Buildings Export
# ---------------------------------------------------------------------------

def export_building(
    out_glb_name: str,
    mesh_repo_path: tuple[str, str],
    tex_cfg: dict,
    props_cfg: list[dict] | None = None,
    icon_out_name: str | None = None,
    scale_factor: float = UNIT_TO_METERS,
    tex_tier: str = "std",
    icon_yaw: float = 38.0,
    icon_pitch: float = 25.0,
):
    reset_scene()
    import_dae_raw_units(raw_dae(*mesh_repo_path))

    base_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    empties = {o.name.lower(): o for o in bpy.data.objects if o.type == "EMPTY"}
    all_meshes = list(base_meshes)
    all_mats = []

    uv_names = [u.name for u in base_meshes[0].data.uv_layers]
    uv0 = uv_names[0] if uv_names else "UVMap"
    uv1 = uv_names[1] if len(uv_names) > 1 else None

    main_mat = build_pbr_material(
        name=f"{out_glb_name}_MainMat",
        base_path=opt_tex(*tex_cfg["base"], tier=tex_tier),
        norm_path=opt_tex(*tex_cfg["norm"], tier="std") if tex_cfg.get("norm") else None,
        spec_path=opt_tex(*tex_cfg["spec"], tier="std") if tex_cfg.get("spec") else None,
        ao_path=opt_tex(*tex_cfg["ao"], tier="std") if (tex_cfg.get("ao") and uv1) else None,
        uv0_name=uv0,
        uv1_name=uv1,
        player_color=tex_cfg.get("player_color", True),
    )
    all_mats.append(main_mat)
    for m in base_meshes:
        m.data.materials.clear()
        m.data.materials.append(main_mat)

    for idx, pcfg in enumerate(props_cfg or []):
        before = set(bpy.data.objects.keys())
        import_dae_raw_units(raw_dae(*pcfg["mesh"]))
        after = set(bpy.data.objects.keys())
        new_objs = [bpy.data.objects[k] for k in (after - before)]
        p_meshes = [o for o in new_objs if o.type == "MESH"]
        for o in new_objs:
            if o.type != "MESH":
                bpy.data.objects.remove(o, do_unlink=True)

        p_uvs = [u.name for u in p_meshes[0].data.uv_layers] if p_meshes else ["UVMap"]
        p_uv0 = p_uvs[0] if p_uvs else "UVMap"
        p_uv1 = p_uvs[1] if len(p_uvs) > 1 else None

        ptex = pcfg.get("tex", tex_cfg)
        p_mat = build_pbr_material(
            name=f"{out_glb_name}_PropMat_{idx}",
            base_path=opt_tex(*ptex["base"], tier=tex_tier if ptex == tex_cfg else "std"),
            norm_path=opt_tex(*ptex["norm"], tier="std") if ptex.get("norm") else None,
            spec_path=opt_tex(*ptex["spec"], tier="std") if ptex.get("spec") else None,
            ao_path=opt_tex(*ptex["ao"], tier="std") if (ptex.get("ao") and p_uv1) else None,
            uv0_name=p_uv0,
            uv1_name=p_uv1,
            player_color=ptex.get("player_color", True),
        )
        all_mats.append(p_mat)

        ap = pcfg.get("attachpoint", "root")
        target_empty = None
        if ap != "root":
            for cand in (f"prop_{ap}", f"prop-{ap}", ap):
                if cand.lower() in empties:
                    target_empty = empties[cand.lower()]
                    break

        for pm in p_meshes:
            pm.data.materials.clear()
            pm.data.materials.append(p_mat)
            if target_empty is not None:
                pm.parent = target_empty
                pm.matrix_parent_inverse = Matrix.Identity(4)
        all_meshes.extend(p_meshes)

    # Scale whole building hierarchy cleanly and bake transforms
    for obj in list(bpy.data.objects):
        if obj.parent is None:
            obj.scale *= scale_factor
            obj.location *= scale_factor
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action="DESELECT")
    for m in all_meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = all_meshes[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    for e in list(bpy.data.objects):
        if e.type == "EMPTY":
            bpy.data.objects.remove(e, do_unlink=True)

    if icon_out_name:
        render_studio_icon(all_meshes, ICONS_DIR / icon_out_name, yaw_deg=icon_yaw, pitch_deg=icon_pitch, size=160)

    prepare_materials_for_glb(all_mats)
    out_path = MODELS_DIR / out_glb_name
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_keep_originals=False,
        export_image_format="WEBP",
        export_image_quality=88,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_animations=False,
    )
    post_patch_glb_materials(out_path)
    print(f"OK building {out_glb_name} ({out_path.stat().st_size // 1024} KB)")


def export_authored_farm():
    """Author a crisp medieval Farm (~4.6m x 4.6m) with furrowed soil, golden wheat rows, and timber fence."""
    reset_scene()
    meshes = []

    # 1. Furrowed plowed soil base (subdivided grid with sinusoidal ridges)
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=28, y_segments=28, size=2.15)
    for v in bm.verts:
        ridge = 0.045 * math.sin(v.co.x * 9.5) + 0.015 * math.cos(v.co.y * 4.0)
        edge_fade = max(0.0, 1.0 - max(abs(v.co.x), abs(v.co.y)) / 2.15)
        v.co.z = 0.02 + ridge * min(1.0, edge_fade * 4.0)
    soil_mesh = bpy.data.meshes.new("FarmSoil")
    bm.to_mesh(soil_mesh)
    bm.free()
    soil_obj = bpy.data.objects.new("FarmSoil", soil_mesh)
    bpy.context.scene.collection.objects.link(soil_obj)

    soil_mat = bpy.data.materials.new("FarmSoilMat")
    nt = soil_mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.145, 0.095, 0.055, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.94
    soil_obj.data.materials.append(soil_mat)
    meshes.append(soil_obj)

    # 2. Wooden perimeter fence posts & rails
    bm_wood = bmesh.new()
    post_coords = []
    for s in (-2.22, 2.22):
        for t in (-2.22, -1.11, 0.0, 1.11, 2.22):
            post_coords.append((s, t))
            if abs(t) < 2.2:
                post_coords.append((t, s))
    for px, py in post_coords:
        res = bmesh.ops.create_cube(bm_wood, size=1.0)
        bmesh.ops.scale(bm_wood, vec=(0.11, 0.11, 0.56), verts=res["verts"])
        bmesh.ops.translate(bm_wood, vec=(px, py, 0.26), verts=res["verts"])
    # Horizontal rails on 4 sides (leave small entrance gap on front -Y)
    rail_specs = [
        ((0.0, 2.22, 0.38), (4.48, 0.07, 0.07)),
        ((0.0, 2.22, 0.20), (4.48, 0.07, 0.07)),
        ((-2.22, 0.0, 0.38), (0.07, 4.48, 0.07)),
        ((-2.22, 0.0, 0.20), (0.07, 4.48, 0.07)),
        ((2.22, 0.0, 0.38), (0.07, 4.48, 0.07)),
        ((2.22, 0.0, 0.20), (0.07, 4.48, 0.07)),
        ((-1.66, -2.22, 0.38), (1.15, 0.07, 0.07)),
        ((1.66, -2.22, 0.38), (1.15, 0.07, 0.07)),
    ]
    for pos, scl in rail_specs:
        res = bmesh.ops.create_cube(bm_wood, size=1.0)
        bmesh.ops.scale(bm_wood, vec=scl, verts=res["verts"])
        bmesh.ops.translate(bm_wood, vec=pos, verts=res["verts"])
    wood_mesh = bpy.data.meshes.new("FarmFence")
    bm_wood.to_mesh(wood_mesh)
    bm_wood.free()
    wood_obj = bpy.data.objects.new("FarmFence", wood_mesh)
    bpy.context.scene.collection.objects.link(wood_obj)
    wood_mat = bpy.data.materials.new("FarmWoodMat")
    w_bsdf = wood_mat.node_tree.nodes.get("Principled BSDF")
    w_bsdf.inputs["Base Color"].default_value = (0.26, 0.17, 0.09, 1.0)
    w_bsdf.inputs["Roughness"].default_value = 0.88
    wood_obj.data.materials.append(wood_mat)
    meshes.append(wood_obj)

    # 3. Golden wheat crop rows
    rng = random.Random(42)
    bm_wheat = bmesh.new()
    for row_x in [-1.65, -1.0, -0.35, 0.35, 1.0, 1.65]:
        for row_y in [i * 0.28 - 1.75 for i in range(13)]:
            for _ in range(3):
                ox = row_x + rng.uniform(-0.14, 0.14)
                oy = row_y + rng.uniform(-0.10, 0.10)
                h = rng.uniform(0.48, 0.72)
                tilt_x = rng.uniform(-0.14, 0.14)
                tilt_y = rng.uniform(-0.14, 0.14)
                # Tapered wheat stalk + head prism
                v0 = bm_wheat.verts.new((ox - 0.035, oy, 0.02))
                v1 = bm_wheat.verts.new((ox + 0.035, oy, 0.02))
                v2 = bm_wheat.verts.new((ox + tilt_x, oy + tilt_y + 0.025, h))
                v3 = bm_wheat.verts.new((ox - 0.025 + tilt_x, oy + tilt_y - 0.02, h * 0.85))
                bm_wheat.faces.new((v0, v1, v2, v3))
    wheat_mesh = bpy.data.meshes.new("FarmWheat")
    bm_wheat.to_mesh(wheat_mesh)
    bm_wheat.free()
    wheat_obj = bpy.data.objects.new("FarmWheat", wheat_mesh)
    bpy.context.scene.collection.objects.link(wheat_obj)
    wheat_mat = bpy.data.materials.new("FarmWheatMat")
    wh_bsdf = wheat_mat.node_tree.nodes.get("Principled BSDF")
    wh_bsdf.inputs["Base Color"].default_value = (0.76, 0.57, 0.17, 1.0)
    wh_bsdf.inputs["Roughness"].default_value = 0.72
    wheat_obj.data.materials.append(wheat_mat)
    meshes.append(wheat_obj)

    render_studio_icon(meshes, ICONS_DIR / "bldg_farm.png", yaw_deg=35.0, pitch_deg=34.0, size=160)
    out_path = MODELS_DIR / "bldg_farm.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=88,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_animations=False,
    )
    post_patch_glb_materials(out_path)
    print(f"OK building bldg_farm.glb ({out_path.stat().st_size // 1024} KB)")


# ---------------------------------------------------------------------------
# 1b. Synthesized PBR Textures & UV-Mapped Beveled Mesh Helpers
# ---------------------------------------------------------------------------

def _save_np_image(arr: np.ndarray, path: Path, colorspace: str = "sRGB"):
    """Save a (H, W, 4) float32 [0..1] RGBA numpy array as PNG via bpy.data.images."""
    path.parent.mkdir(parents=True, exist_ok=True)
    h, w, _ = arr.shape
    img = bpy.data.images.new(name=path.stem, width=w, height=h, alpha=True)
    img.colorspace_settings.name = colorspace
    # Flip vertically for Blender bottom-left image origin
    flipped = np.ascontiguousarray(arr[::-1, :, :], dtype=np.float32)
    img.pixels.foreach_set(flipped.ravel())
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def _height_to_normal(height: np.ndarray, strength: float = 3.0) -> np.ndarray:
    """Convert (H, W) float32 heightfield [0..1] to tangent-space RGBA normal map."""
    dy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    dx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    nx = -dx * strength
    ny = -dy * strength
    nz = np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    out = np.empty((*height.shape, 4), dtype=np.float32)
    out[..., 0] = (nx * inv_len) * 0.5 + 0.5
    out[..., 1] = (ny * inv_len) * 0.5 + 0.5
    out[..., 2] = (nz * inv_len) * 0.5 + 0.5
    out[..., 3] = 1.0
    return np.clip(out, 0.0, 1.0)


def ensure_authored_textures() -> dict[str, dict[str, Path]]:
    """Generate (or reuse cached) 512x512 RGBA PBR textures for authored Millennium I-III assets."""
    AUTHORED_TEX_DIR.mkdir(parents=True, exist_ok=True)
    paths: dict[str, dict[str, Path]] = {}

    def reg(key: str, has_norm=True, has_rough=True):
        d = {"base": AUTHORED_TEX_DIR / f"{key}_base.png"}
        if has_norm:
            d["norm"] = AUTHORED_TEX_DIR / f"{key}_norm.png"
        if has_rough:
            d["rough"] = AUTHORED_TEX_DIR / f"{key}_rough.png"
        paths[key] = d
        return d

    w_brick = reg("war_factory_wall")
    w_metal = reg("war_factory_metal")
    sp_hull = reg("spaceport_hull")
    tk_arm = reg("tank_armor")
    sf_hull = reg("starfighter_hull")
    gun_p = reg("gunmetal")
    sol_p = reg("modern_soldier", has_norm=False, has_rough=False)
    exo_p = reg("exotrooper", has_norm=False, has_rough=False)
    aln_p = reg("alien_bio", has_norm=False, has_rough=False)
    ore_p = reg("carry_ore", has_norm=False, has_rough=False)
    grn_p = reg("carry_grain", has_norm=False, has_rough=False)
    rock_p = reg("poly_rock")
    road_p = reg("poly_road")

    if all(p.exists() for d in paths.values() for p in d.values()):
        return paths

    # Downscale 2048px Poly Haven terrain PBR maps to 512px for compact building GLBs
    for dst_dict, src_prefix in [(rock_p, "rock"), (road_p, "road")]:
        src_map = {
            "base": (TERRAIN_TEX_DIR / f"{src_prefix}_albedo.jpg", "sRGB"),
            "norm": (TERRAIN_TEX_DIR / f"{src_prefix}_normal.png", "Non-Color"),
            "rough": (TERRAIN_TEX_DIR / f"{src_prefix}_rough.jpg", "Non-Color"),
        }
        for k, (sp, cs) in src_map.items():
            if not dst_dict[k].exists() and sp.exists():
                im = bpy.data.images.load(str(sp), check_existing=False)
                im.colorspace_settings.name = cs
                im.scale(512, 512)
                im.filepath_raw = str(dst_dict[k])
                im.file_format = "PNG"
                im.save()
                bpy.data.images.remove(im)

    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    rng = np.random.default_rng(1337)
    noise_fine = rng.uniform(-0.04, 0.04, (S, S)).astype(np.float32)
    noise_coarse = np.kron(rng.uniform(-0.06, 0.06, (64, 64)), np.ones((8, 8))).astype(np.float32)

    # 1. War Factory Brick Wall (alpha=0 player-color stripe band at top v>0.86)
    row_h, col_w = 24, 52
    row_idx = (yy // row_h).astype(np.int32)
    x_off = xx + (row_idx % 2) * (col_w * 0.5)
    mortar_y = (yy % row_h) < 3.0
    mortar_x = (x_off % col_w) < 3.0
    mortar = mortar_x | mortar_y
    brick_var = ((np.sin(row_idx * 12.9898 + (x_off // col_w) * 78.233) * 43758.5453) % 1.0) * 0.14
    grime = np.clip((yy / S) * 0.18, 0.0, 0.18)
    h_brick = np.where(mortar, 0.25, 0.72 + brick_var) + noise_fine * 0.6
    arr = np.ones((S, S, 4), dtype=np.float32)
    arr[..., 0] = np.where(mortar, 0.42, 0.46 + brick_var * 0.9 - grime + noise_coarse * 0.4)
    arr[..., 1] = np.where(mortar, 0.40, 0.22 + brick_var * 0.4 - grime * 0.6 + noise_coarse * 0.2)
    arr[..., 2] = np.where(mortar, 0.37, 0.16 + brick_var * 0.2 - grime * 0.5 + noise_coarse * 0.2)
    # Top 14% = player-color banner band (white base, alpha=0.05)
    band = yy < int(S * 0.14)
    arr[band, :3] = 0.88 + noise_fine[band, None] * 0.5
    arr[band, 3] = 0.05
    _save_np_image(np.clip(arr, 0, 1), w_brick["base"], "sRGB")
    _save_np_image(_height_to_normal(h_brick, 3.5), w_brick["norm"], "Non-Color")
    r_brick = np.ones((S, S, 4), dtype=np.float32)
    r_brick[..., :3] = np.where(mortar, 0.92, 0.80 + noise_fine)[..., None]
    _save_np_image(np.clip(r_brick, 0, 1), w_brick["rough"], "Non-Color")

    # 2. War Factory Corrugated Steel + Hazard Stripe + Player Trim
    corr = 0.5 + 0.5 * np.sin(xx * (2.0 * math.pi / 20.0))
    h_met = corr * 0.5 + noise_fine * 0.5
    arr = np.ones((S, S, 4), dtype=np.float32)
    base_g = 0.24 + corr * 0.08 + noise_coarse * 0.5 + noise_fine * 0.4
    arr[..., 0] = base_g * 0.95
    arr[..., 1] = base_g * 1.02
    arr[..., 2] = base_g * 0.92
    # Hazard stripe band (y in 14%..24%)
    haz = (yy >= int(S * 0.14)) & (yy < int(S * 0.24))
    diag = ((xx + yy) % 40.0) < 20.0
    arr[haz & diag, 0] = 0.78
    arr[haz & diag, 1] = 0.60
    arr[haz & diag, 2] = 0.10
    arr[haz & (~diag), :3] = 0.10
    arr[band, :3] = 0.88
    arr[band, 3] = 0.05
    _save_np_image(np.clip(arr, 0, 1), w_metal["base"], "sRGB")
    _save_np_image(_height_to_normal(h_met, 4.0), w_metal["norm"], "Non-Color")
    r_met = np.ones((S, S, 4), dtype=np.float32)
    r_met[..., :3] = (0.42 + corr * 0.12 + noise_fine)[..., None]
    _save_np_image(np.clip(r_met, 0, 1), w_metal["rough"], "Non-Color")

    # 3. Spaceport Hull Panels (sleek silver-titanium + recessed seams + cyan accent + player stripe)
    seam = ((xx % 64) < 2.0) | ((yy % 64) < 2.0)
    panel_tone = 0.68 + ((np.sin((xx // 64) * 3.1 + (yy // 64) * 5.7) + 1.0) * 0.06) + noise_fine * 0.35
    h_sp = np.where(seam, 0.25, 0.80) + noise_fine * 0.2
    arr = np.ones((S, S, 4), dtype=np.float32)
    arr[..., 0] = np.where(seam, 0.22, panel_tone * 0.94)
    arr[..., 1] = np.where(seam, 0.26, panel_tone * 0.98)
    arr[..., 2] = np.where(seam, 0.34, panel_tone * 1.05)
    cyan_line = (yy >= int(S * 0.14)) & (yy < int(S * 0.18))
    arr[cyan_line, 0] = 0.12
    arr[cyan_line, 1] = 0.84
    arr[cyan_line, 2] = 0.98
    arr[band, :3] = 0.92
    arr[band, 3] = 0.04
    _save_np_image(np.clip(arr, 0, 1), sp_hull["base"], "sRGB")
    _save_np_image(_height_to_normal(h_sp, 3.0), sp_hull["norm"], "Non-Color")
    r_sp = np.ones((S, S, 4), dtype=np.float32)
    r_sp[..., :3] = np.where(seam, 0.65, 0.28 + noise_fine * 0.4)[..., None]
    _save_np_image(np.clip(r_sp, 0, 1), sp_hull["rough"], "Non-Color")

    # 4. Tank Armor (olive-drab steel plates + welds + rubber track/wheel dark band + player stripe)
    seam_t = ((xx % 96) < 2.5) | ((yy % 96) < 2.5)
    h_tk = np.where(seam_t, 0.35, 0.78) + noise_fine * 0.4
    arr = np.ones((S, S, 4), dtype=np.float32)
    arr[..., 0] = np.where(seam_t, 0.16, 0.28 + noise_coarse * 0.5 + noise_fine * 0.4)
    arr[..., 1] = np.where(seam_t, 0.18, 0.33 + noise_coarse * 0.5 + noise_fine * 0.4)
    arr[..., 2] = np.where(seam_t, 0.13, 0.21 + noise_coarse * 0.3 + noise_fine * 0.3)
    # Dark rubber track band at bottom 18%
    trk = yy >= int(S * 0.82)
    tread = (xx % 18) < 5
    arr[trk, 0] = np.where(tread[trk], 0.08, 0.14)
    arr[trk, 1] = np.where(tread[trk], 0.08, 0.14)
    arr[trk, 2] = np.where(tread[trk], 0.09, 0.15)
    arr[band, :3] = 0.88
    arr[band, 3] = 0.05
    _save_np_image(np.clip(arr, 0, 1), tk_arm["base"], "sRGB")
    _save_np_image(_height_to_normal(h_tk, 3.0), tk_arm["norm"], "Non-Color")
    r_tk = np.ones((S, S, 4), dtype=np.float32)
    r_tk[..., :3] = np.where(trk, 0.86, 0.42 + noise_fine)[..., None]
    _save_np_image(np.clip(r_tk, 0, 1), tk_arm["rough"], "Non-Color")

    # 5. Starfighter / Dreadnought Aerospace Hull
    arr = np.ones((S, S, 4), dtype=np.float32)
    arr[..., 0] = np.where(seam, 0.24, panel_tone * 0.88)
    arr[..., 1] = np.where(seam, 0.28, panel_tone * 0.94)
    arr[..., 2] = np.where(seam, 0.36, panel_tone * 1.06)
    arr[cyan_line, 0] = 0.15
    arr[cyan_line, 1] = 0.88
    arr[cyan_line, 2] = 1.0
    arr[band, :3] = 0.94
    arr[band, 3] = 0.04
    _save_np_image(np.clip(arr, 0, 1), sf_hull["base"], "sRGB")
    _save_np_image(_height_to_normal(h_sp, 2.8), sf_hull["norm"], "Non-Color")
    _save_np_image(np.clip(r_sp, 0, 1), sf_hull["rough"], "Non-Color")

    # 6. Gunmetal + Wood + Brass PBR sheet
    arr = np.ones((S, S, 4), dtype=np.float32)
    arr[..., 0] = 0.16 + noise_fine * 0.4
    arr[..., 1] = 0.17 + noise_fine * 0.4
    arr[..., 2] = 0.19 + noise_fine * 0.4
    wood_r = yy >= int(S * 0.65)
    grain = np.sin(xx * 0.35 + np.sin(yy * 0.08) * 3.0) * 0.04
    arr[wood_r, 0] = 0.34 + grain[wood_r]
    arr[wood_r, 1] = 0.20 + grain[wood_r] * 0.6
    arr[wood_r, 2] = 0.10 + grain[wood_r] * 0.3
    _save_np_image(np.clip(arr, 0, 1), gun_p["base"], "sRGB")
    _save_np_image(_height_to_normal(noise_fine * 2.0, 2.0), gun_p["norm"], "Non-Color")
    r_gun = np.ones((S, S, 4), dtype=np.float32)
    r_gun[..., :3] = np.where(wood_r, 0.65, 0.32)[..., None]
    _save_np_image(np.clip(r_gun, 0, 1), gun_p["rough"], "Non-Color")

    # 7. Reskin 0 A.D. m_tunic_long UV template (preserving exact alpha mask & hands/boots regions!)
    tmpl_path = opt_tex("millenniumad", "art/textures/skins/skeletal/norse/advanced/dyed/dyed1a.png")
    t_img = bpy.data.images.load(str(tmpl_path), check_existing=False)
    tw, th = t_img.size
    t_arr = np.array(t_img.pixels[:], dtype=np.float32).reshape((th, tw, 4))[::-1, :, :]
    bpy.data.images.remove(t_img)
    lum = 0.299 * t_arr[..., 0] + 0.587 * t_arr[..., 1] + 0.114 * t_arr[..., 2]
    skin_mask = (t_arr[..., 0] > t_arr[..., 2] * 1.35) & (t_arr[..., 1] > 0.35) & (t_arr[..., 3] > 0.9)
    pcol_mask = t_arr[..., 3] < 0.98

    # Modern Soldier: olive-drab uniform + skin hands + dark boots + player-color shoulder/collar
    ms = np.empty_like(t_arr)
    ms[..., 0] = np.clip(lum * 0.52 + 0.06, 0, 1)
    ms[..., 1] = np.clip(lum * 0.60 + 0.08, 0, 1)
    ms[..., 2] = np.clip(lum * 0.36 + 0.04, 0, 1)
    ms[skin_mask, :3] = t_arr[skin_mask, :3]
    ms[pcol_mask, :3] = np.clip(lum[pcol_mask, None] * 0.85 + 0.25, 0, 1)
    ms[..., 3] = t_arr[..., 3]
    _save_np_image(ms, sol_p["base"], "sRGB")

    # Exotrooper: dark titanium-graphite armor + cyan energy trim + player-color chest/shoulders
    ex = np.empty_like(t_arr)
    ex[..., 0] = np.clip(lum * 0.32 + 0.08, 0, 1)
    ex[..., 1] = np.clip(lum * 0.38 + 0.11, 0, 1)
    ex[..., 2] = np.clip(lum * 0.48 + 0.15, 0, 1)
    ex[pcol_mask, :3] = np.clip(lum[pcol_mask, None] * 0.9 + 0.28, 0, 1)
    ex[..., 3] = t_arr[..., 3]
    _save_np_image(ex, exo_p["base"], "sRGB")

    # Alien Xeno Guardian: iridescent violet-teal bio-armor + player-color sash
    al = np.empty_like(t_arr)
    al[..., 0] = np.clip(lum * 0.48 + 0.12, 0, 1)
    al[..., 1] = np.clip(lum * 0.28 + 0.14, 0, 1)
    al[..., 2] = np.clip(lum * 0.72 + 0.22, 0, 1)
    al[pcol_mask, :3] = np.clip(lum[pcol_mask, None] * 0.9 + 0.28, 0, 1)
    al[..., 3] = t_arr[..., 3]
    _save_np_image(al, aln_p["base"], "sRGB")

    # 8. Carry Ore & Carry Grain textures
    arr_ore = np.ones((256, 256, 4), dtype=np.float32)
    yy2, xx2 = np.mgrid[0:256, 0:256].astype(np.float32)
    weave = 0.5 + 0.5 * np.sin(xx2 * 0.6) * np.cos(yy2 * 0.6)
    arr_ore[..., 0] = 0.42 + weave * 0.14
    arr_ore[..., 1] = 0.28 + weave * 0.10
    arr_ore[..., 2] = 0.14 + weave * 0.05
    gold_r = yy2 < 96
    arr_ore[gold_r, 0] = 0.92
    arr_ore[gold_r, 1] = 0.72
    arr_ore[gold_r, 2] = 0.18
    _save_np_image(np.clip(arr_ore, 0, 1), ore_p["base"], "sRGB")

    arr_grn = np.ones((256, 256, 4), dtype=np.float32)
    stalks = 0.5 + 0.5 * np.sin(xx2 * 0.9 + rng.uniform(-0.2, 0.2, (256, 256)))
    arr_grn[..., 0] = 0.78 + stalks * 0.16
    arr_grn[..., 1] = 0.60 + stalks * 0.14
    arr_grn[..., 2] = 0.16 + stalks * 0.06
    tie_r = (yy2 >= 110) & (yy2 <= 140)
    arr_grn[tie_r, 0] = 0.42
    arr_grn[tie_r, 1] = 0.24
    arr_grn[tie_r, 2] = 0.10
    _save_np_image(np.clip(arr_grn, 0, 1), grn_p["base"], "sRGB")

    return paths


def _box_uv_project(bm: bmesh.types.BMesh, scale: float = 0.25, player_band: bool = False):
    """Assign clean box-projected UVs onto UVMap for all faces in a bmesh."""
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay and ax >= az:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            if player_band:
                # Map v cleanly into top 10% player-color alpha mask band [0.90..0.98]
                v = 0.91 + (abs(v) % 0.07)
            else:
                # Clamp non-player-color faces below v=0.80 (away from player-color & hazard bands)
                v = 0.25 + (abs(v) % 0.52)
            loop[uv_layer].uv = (u % 1.0, v)


def _bm_to_obj(bm: bmesh.types.BMesh, name: str, mat, smooth: bool = False) -> bpy.types.Object:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if smooth:
        for f in bm.faces:
            f.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def _add_beveled_box(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    bevel: float = 0.04,
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
):
    before_verts = set(bm.verts)
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    bmesh.ops.scale(bm, vec=size, verts=verts)
    if bevel > 0.0:
        edges = list({e for v in verts for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect="EDGES")
    all_v = [v for v in bm.verts if v not in before_verts]
    if rot_euler != (0.0, 0.0, 0.0):
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Euler(rot_euler, "XYZ").to_matrix(), verts=all_v)
    bmesh.ops.translate(bm, vec=center, verts=all_v)


def _add_cyl(
    bm: bmesh.types.BMesh,
    center: tuple[float, float, float],
    r1: float,
    r2: float,
    depth: float,
    segs: int = 16,
    rot_euler: tuple[float, float, float] = (0.0, 0.0, 0.0),
):
    res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    verts = res["verts"]
    if rot_euler != (0.0, 0.0, 0.0):
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Euler(rot_euler, "XYZ").to_matrix(), verts=verts)
    bmesh.ops.translate(bm, vec=center, verts=verts)


def export_authored_war_factory():
    """Export bldg_war_factory.glb + bldg_war_factory.png using Poly Haven PBR + authored brick/steel/player-color textures."""
    reset_scene()
    tx = ensure_authored_textures()
    meshes = []
    mats = []

    mat_pad = build_pbr_material(
        "WF_ConcretePad",
        tx["poly_rock"]["base"],
        norm_path=tx["poly_rock"]["norm"],
        spec_path=tx["poly_rock"]["rough"],
        spec_is_roughness=True,
        player_color=False,
    )
    mat_brick = build_pbr_material(
        "WF_BrickWall",
        tx["war_factory_wall"]["base"],
        norm_path=tx["war_factory_wall"]["norm"],
        spec_path=tx["war_factory_wall"]["rough"],
        spec_is_roughness=True,
        player_color=True,
    )
    mat_metal = build_pbr_material(
        "WF_Steel",
        tx["war_factory_metal"]["base"],
        norm_path=tx["war_factory_metal"]["norm"],
        spec_path=tx["war_factory_metal"]["rough"],
        spec_is_roughness=True,
        player_color=True,
        metallic_default=0.55,
    )
    mat_dark = build_pbr_material(
        "WF_DarkSteel",
        tx["gunmetal"]["base"],
        norm_path=tx["gunmetal"]["norm"],
        spec_path=tx["gunmetal"]["rough"],
        spec_is_roughness=True,
        player_color=False,
        metallic_default=0.72,
    )
    mats.extend([mat_pad, mat_brick, mat_metal, mat_dark])

    # 1. Concrete armored yard foundation (7.6 x 7.6 x 0.35m)
    bm = bmesh.new()
    _add_beveled_box(bm, (0.0, 0.0, 0.14), (7.6, 7.6, 0.32), bevel=0.08)
    _add_beveled_box(bm, (0.0, -3.5, 0.10), (3.4, 1.4, 0.18), bevel=0.05)  # Vehicle exit ramp
    _box_uv_project(bm, 0.25)
    meshes.append(_bm_to_obj(bm, "WF_Foundation", mat_pad))

    # 2. Main brick factory hall + dual tall brick smokestacks
    bm = bmesh.new()
    _add_beveled_box(bm, (0.0, 0.2, 1.85), (6.4, 5.6, 3.3), bevel=0.06)
    _add_beveled_box(bm, (-2.3, 2.2, 4.7), (0.85, 0.85, 5.6), bevel=0.06)  # Smokestack L
    _add_beveled_box(bm, (2.3, 2.2, 5.2), (0.85, 0.85, 6.4), bevel=0.06)   # Smokestack R
    _box_uv_project(bm, 0.22)
    meshes.append(_bm_to_obj(bm, "WF_BrickHall", mat_brick))

    # 3. Corrugated steel pitched roof + hangar frame + player-color banner trim
    bm = bmesh.new()
    _add_beveled_box(bm, (-1.65, 0.2, 3.85), (3.6, 5.9, 0.22), bevel=0.03, rot_euler=(0.0, -0.28, 0.0))
    _add_beveled_box(bm, (1.65, 0.2, 3.85), (3.6, 5.9, 0.22), bevel=0.03, rot_euler=(0.0, 0.28, 0.0))
    _add_beveled_box(bm, (0.0, 0.2, 4.35), (0.6, 5.95, 0.35), bevel=0.04)  # Ridge vent
    # Side roof exhaust vents
    for vy in (-1.6, 0.2, 2.0):
        _add_cyl(bm, (-1.1, vy, 4.25), 0.26, 0.22, 0.55, segs=12)
        _add_cyl(bm, (1.1, vy, 4.25), 0.26, 0.22, 0.55, segs=12)
    _box_uv_project(bm, 0.28)
    meshes.append(_bm_to_obj(bm, "WF_SteelRoof", mat_metal))

    # Player-color roof banner & gantry crane beam
    bm = bmesh.new()
    _add_beveled_box(bm, (0.0, -2.68, 3.15), (4.4, 0.16, 0.55), bevel=0.03)
    _add_beveled_box(bm, (-3.25, 0.2, 2.75), (0.16, 4.2, 0.48), bevel=0.03)
    _add_beveled_box(bm, (3.25, 0.2, 2.75), (0.16, 4.2, 0.48), bevel=0.03)
    _box_uv_project(bm, 0.25, player_band=True)
    meshes.append(_bm_to_obj(bm, "WF_PlayerBanner", mat_metal))

    # 4. Hangar bay door + soot caps + overhead gantry crane
    bm = bmesh.new()
    _add_beveled_box(bm, (0.0, -2.62, 1.45), (3.1, 0.18, 2.5), bevel=0.04)  # Hangar door recess
    # Ribbed door slats
    for sz in (0.55, 1.0, 1.45, 1.90, 2.35):
        _add_beveled_box(bm, (0.0, -2.72, sz), (2.95, 0.08, 0.12), bevel=0.02)
    # Smokestack iron caps
    _add_cyl(bm, (-2.3, 2.2, 7.55), 0.52, 0.46, 0.28, segs=8)
    _add_cyl(bm, (2.3, 2.2, 8.45), 0.52, 0.46, 0.28, segs=8)
    # External overhead gantry crane extending over front bay
    _add_beveled_box(bm, (-2.1, -3.5, 1.85), (0.24, 0.24, 3.5), bevel=0.03)
    _add_beveled_box(bm, (2.1, -3.5, 1.85), (0.24, 0.24, 3.5), bevel=0.03)
    _add_beveled_box(bm, (0.0, -3.5, 3.55), (4.7, 0.30, 0.28), bevel=0.03)
    _add_beveled_box(bm, (0.6, -3.5, 3.22), (0.45, 0.42, 0.36), bevel=0.03)  # Crane trolley
    _add_cyl(bm, (0.6, -3.5, 2.65), 0.04, 0.04, 0.9, segs=8)
    _box_uv_project(bm, 0.35)
    meshes.append(_bm_to_obj(bm, "WF_GantryAndDoors", mat_dark))

    render_studio_icon(meshes, ICONS_DIR / "bldg_war_factory.png", yaw_deg=36.0, pitch_deg=24.0, size=160)
    prepare_materials_for_glb(mats)
    out_path = MODELS_DIR / "bldg_war_factory.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=88,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_animations=False,
    )
    post_patch_glb_materials(out_path)
    print(f"OK building bldg_war_factory.glb ({out_path.stat().st_size // 1024} KB)")


def export_authored_spaceport():
    """Export bldg_spaceport.glb + bldg_spaceport.png: sleek sci-fi landing pad, 4 cyan pylons, holographic ring, command spire."""
    reset_scene()
    tx = ensure_authored_textures()
    meshes = []
    mats = []

    mat_deck = build_pbr_material(
        "SP_Deck",
        tx["poly_road"]["base"],
        norm_path=tx["poly_road"]["norm"],
        spec_path=tx["poly_road"]["rough"],
        spec_is_roughness=True,
        player_color=False,
        metallic_default=0.25,
    )
    mat_hull = build_pbr_material(
        "SP_Hull",
        tx["spaceport_hull"]["base"],
        norm_path=tx["spaceport_hull"]["norm"],
        spec_path=tx["spaceport_hull"]["rough"],
        spec_is_roughness=True,
        player_color=True,
        metallic_default=0.72,
    )
    mat_dark = build_pbr_material(
        "SP_Carbon",
        tx["gunmetal"]["base"],
        norm_path=tx["gunmetal"]["norm"],
        spec_path=tx["gunmetal"]["rough"],
        spec_is_roughness=True,
        player_color=False,
        metallic_default=0.78,
    )
    mat_glow = build_pbr_material(
        "SP_HoloCyan",
        tx["spaceport_hull"]["base"],
        player_color=False,
        roughness_default=0.2,
        metallic_default=0.1,
        emissive_color=(0.12, 0.88, 1.0, 1.0),
        emissive_strength=3.5,
    )
    mats.extend([mat_deck, mat_hull, mat_dark, mat_glow])

    # 1. Octagonal armored deck pad (radius ~4.4m)
    bm = bmesh.new()
    _add_cyl(bm, (0.0, 0.0, 0.18), 4.5, 4.25, 0.38, segs=8)
    _box_uv_project(bm, 0.20)
    meshes.append(_bm_to_obj(bm, "SP_DeckPad", mat_deck))

    # 2. Sleek titanium hull rim, 4 angled pylons, command spire & radar housing
    bm = bmesh.new()
    for a_deg in (45, 135, 225, 315):
        ang = math.radians(a_deg)
        px, py = math.cos(ang) * 3.25, math.sin(ang) * 3.25
        # Pylon buttress angled inward
        _add_beveled_box(bm, (px, py, 1.45), (0.72, 0.88, 2.6), bevel=0.06, rot_euler=(0.0, 0.0, ang))
        _add_beveled_box(bm, (px * 0.86, py * 0.86, 2.75), (0.48, 0.62, 0.9), bevel=0.05, rot_euler=(0.0, 0.0, ang))
    # Command spire on rear-right (+Y, +X)
    _add_beveled_box(bm, (2.3, 2.4, 2.2), (1.35, 1.35, 4.1), bevel=0.08)
    _add_beveled_box(bm, (2.3, 2.4, 4.45), (1.7, 1.7, 0.72), bevel=0.07)  # Bridge pod
    _add_cyl(bm, (2.3, 2.4, 5.45), 0.14, 0.05, 1.5, segs=10)  # Comm antenna
    # Dish
    _add_cyl(bm, (2.3, 1.6, 5.15), 0.55, 0.12, 0.22, segs=16, rot_euler=(0.95, 0.0, 0.0))
    _box_uv_project(bm, 0.22)
    meshes.append(_bm_to_obj(bm, "SP_TitaniumStructure", mat_hull))

    # Player-color hull trim stripes around pad & command tower
    bm = bmesh.new()
    for a_deg in (0, 90, 180, 270):
        ang = math.radians(a_deg)
        _add_beveled_box(bm, (math.cos(ang) * 4.15, math.sin(ang) * 4.15, 0.36), (0.35, 2.1, 0.24), bevel=0.03, rot_euler=(0.0, 0.0, ang))
    _add_beveled_box(bm, (2.3, 2.4, 3.5), (1.42, 1.42, 0.36), bevel=0.03)
    _box_uv_project(bm, 0.25, player_band=True)
    meshes.append(_bm_to_obj(bm, "SP_PlayerStripes", mat_hull))

    # Dark carbon inner ring & blast deflectors
    bm = bmesh.new()
    _add_cyl(bm, (0.0, 0.0, 0.39), 2.15, 2.05, 0.10, segs=24)
    for a_deg in (0, 90, 180, 270):
        ang = math.radians(a_deg)
        _add_beveled_box(bm, (math.cos(ang) * 2.55, math.sin(ang) * 2.55, 0.46), (0.45, 1.2, 0.18), bevel=0.02, rot_euler=(0.0, 0.0, ang))
    _box_uv_project(bm, 0.3)
    meshes.append(_bm_to_obj(bm, "SP_CarbonRing", mat_dark))

    # 3. Emissive cyan energy pylons + central holographic beacon ring
    bm = bmesh.new()
    # Central holographic torus-like ring (segmented octagon ring)
    ring_r = 1.65
    segs = 20
    for i in range(segs):
        a = (i + 0.5) * 2.0 * math.pi / segs
        _add_beveled_box(bm, (math.cos(a) * ring_r, math.sin(a) * ring_r, 0.52), (0.12, 0.56, 0.14), bevel=0.02, rot_euler=(0.0, 0.0, a))
    # 4 vertical energy pylon cores + top beacon orbs
    for a_deg in (45, 135, 225, 315):
        ang = math.radians(a_deg)
        px, py = math.cos(ang) * 2.90, math.sin(ang) * 2.90
        _add_cyl(bm, (px, py, 2.0), 0.14, 0.10, 2.4, segs=10)
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.22, matrix=Matrix.Translation((px * 0.96, py * 0.96, 3.35)))
    # Central landing beacon emitter
    _add_cyl(bm, (0.0, 0.0, 0.45), 0.55, 0.40, 0.12, segs=16)
    _box_uv_project(bm, 0.3)
    meshes.append(_bm_to_obj(bm, "SP_HoloBeacons", mat_glow))

    render_studio_icon(meshes, ICONS_DIR / "bldg_spaceport.png", yaw_deg=35.0, pitch_deg=26.0, size=160)
    prepare_materials_for_glb(mats)
    out_path = MODELS_DIR / "bldg_spaceport.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=88,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_animations=False,
    )
    post_patch_glb_materials(out_path)
    print(f"OK building bldg_spaceport.glb ({out_path.stat().st_size // 1024} KB)")


def build_all_buildings(manifest: dict):
    b = manifest["buildings"]
    anglo = b["anglo"]
    caro = b["caro"]
    byza = b["byza"]

    anglo_tex = {
        "base": ("millenniumad", anglo["civil_center"]["textures"]["baseTex"]["path"]),
        "norm": ("millenniumad", anglo["civil_center"]["textures"]["normTex"]["path"]),
        "spec": ("millenniumad", anglo["civil_center"]["textures"]["specTex"]["path"]),
    }
    anglo_wall_tex = {
        "base": ("millenniumad", anglo["wall_long"]["textures"]["baseTex"]["path"]),
        "norm": ("millenniumad", anglo["wall_long"]["textures"]["normTex"]["path"]),
        "spec": ("millenniumad", anglo["wall_long"]["textures"]["specTex"]["path"]),
        "ao": ("millenniumad", anglo["wall_long"]["textures"]["aoTex"]["path"]),
    }
    rome_stone_tex = {
        "base": ("0ad", "art/textures/skins/structural/rome_struct_2.png"),
        "norm": ("0ad", "art/textures/skins/structural/rome_struct_2_norm.png"),
        "spec": ("0ad", "art/textures/skins/structural/rome_struct_2_spec.png"),
    }
    caro_tex = {
        "base": ("millenniumad", caro["civil_centre"]["textures"]["baseTex"]["path"]),
        "norm": ("millenniumad", caro["civil_centre"]["textures"]["normTex"]["path"]),
        "spec": ("millenniumad", caro["civil_centre"]["textures"]["specTex"]["path"]),
    }
    byza_tex2 = {
        "base": ("millenniumad", byza["civic_center_revamp"]["textures"]["baseTex"]["path"]),
        "norm": ("millenniumad", byza["civic_center_revamp"]["textures"]["normTex"]["path"]),
        "spec": ("millenniumad", byza["civic_center_revamp"]["textures"]["specTex"]["path"]),
    }
    byza_tex1 = {
        "base": ("millenniumad", byza["house_01"]["textures"]["baseTex"]["path"]),
        "norm": ("millenniumad", byza["house_01"]["textures"]["normTex"]["path"]),
    }

    # --- BRITONS (anglo) ---
    export_building(
        "bldg_anglo_tc.glb",
        ("millenniumad", anglo["civil_center"]["mesh"]["path"]),
        {**anglo_tex, "ao": ("millenniumad", anglo["civil_center"]["textures"]["aoTex"]["path"])},
        props_cfg=[
            {"attachpoint": "eyecandy", "mesh": ("millenniumad", "art/meshes/props/anglo_eyecandy2.dae"), "tex": anglo_tex},
            {
                "attachpoint": "shield",
                "mesh": ("millenniumad", "art/meshes/props/shield/shield_norse_round_e.dae"),
                "tex": {"base": ("millenniumad", "art/textures/skins/props/shields/anglo/advanced/rusty_cross_00_white.png")},
            },
        ],
        icon_out_name="bldg_tc.png",
        tex_tier="hq",
    )
    export_building(
        "bldg_anglo_house.glb",
        ("millenniumad", anglo["house_01"]["mesh"]["path"]),
        {**anglo_tex, "ao": ("millenniumad", anglo["house_01"]["textures"]["aoTex"]["path"])},
        icon_out_name="bldg_house.png",
    )
    export_building(
        "bldg_anglo_barracks.glb",
        ("millenniumad", anglo["barracks"]["mesh"]["path"]),
        {**anglo_tex, "ao": ("millenniumad", anglo["barracks"]["textures"]["aoTex"]["path"])},
        props_cfg=[
            {
                "attachpoint": "root",
                "mesh": ("millenniumad", "art/meshes/props/anglo_barracks_front_shield.dae"),
                "tex": {"base": ("millenniumad", "art/textures/skins/props/shields/anglo/elite/iron_cross_02_red.png")},
            },
            {
                "attachpoint": "shield_left",
                "mesh": ("millenniumad", "art/meshes/props/anglo_barracks_left_shield.dae"),
                "tex": {"base": ("millenniumad", "art/textures/skins/props/shields/anglo/elite/iron_cross_02_red.png")},
            },
        ],
        icon_out_name="bldg_barracks.png",
    )
    export_building(
        "bldg_anglo_archery.glb",
        ("millenniumad", "art/meshes/structural/anglo_house_04.dae"),
        {**anglo_tex, "ao": ("millenniumad", "art/textures/skins/structural/ao/anglo_house_d_ao.png")},
        icon_out_name="bldg_archery.png",
    )
    export_building(
        "bldg_anglo_stable.glb",
        ("millenniumad", anglo["stables"]["mesh"]["path"]),
        {**anglo_tex, "ao": ("millenniumad", anglo["stables"]["textures"]["aoTex"]["path"])},
        props_cfg=[
            {"attachpoint": "hay_pile", "mesh": ("millenniumad", "art/meshes/props/anglo_stables_hay_pile.dae"), "tex": anglo_tex},
            {
                "attachpoint": "shield",
                "mesh": ("millenniumad", "art/meshes/props/anglo_stables_shield.dae"),
                "tex": {"base": ("millenniumad", "art/textures/skins/props/shields/anglo/elite/iron_cross_02_red.png")},
            },
        ],
        icon_out_name="bldg_stable.png",
    )
    export_building(
        "bldg_anglo_blacksmith.glb",
        ("millenniumad", anglo["blacksmith"]["mesh"]["path"]),
        {**anglo_tex, "ao": ("millenniumad", anglo["blacksmith"]["textures"]["aoTex"]["path"])},
        icon_out_name="bldg_blacksmith.png",
    )
    export_building(
        "bldg_anglo_mill.glb",
        ("millenniumad", anglo["farmstead"]["mesh"]["path"]),
        {**anglo_tex, "ao": ("millenniumad", anglo["farmstead"]["textures"]["aoTex"]["path"])},
        icon_out_name="bldg_mill.png",
    )
    export_building(
        "bldg_anglo_lumber.glb",
        ("millenniumad", anglo["storehouse"]["mesh"]["path"]),
        {**anglo_tex, "ao": ("millenniumad", anglo["storehouse"]["textures"]["aoTex"]["path"])},
        icon_out_name="bldg_lumber.png",
    )
    # Also render mining icon from Anglo Storehouse at slightly different angle
    export_building(
        "bldg_anglo_market.glb",
        ("millenniumad", anglo["market"]["mesh"]["path"]),
        {**anglo_tex, "ao": ("millenniumad", anglo["market"]["textures"]["aoTex"]["path"])},
        props_cfg=[
            {"attachpoint": "bench1", "mesh": ("millenniumad", "art/meshes/props/anglo_bench_cloth.dae"), "tex": anglo_tex},
            {"attachpoint": "bench2", "mesh": ("millenniumad", "art/meshes/props/anglo_bench.dae"), "tex": anglo_tex},
        ],
        icon_out_name="bldg_market.png",
    )
    export_building(
        "bldg_anglo_tower.glb",
        ("millenniumad", anglo["tower_defense"]["mesh"]["path"]),
        {**rome_stone_tex, "ao": ("millenniumad", anglo["tower_defense"]["textures"]["aoTex"]["path"])},
        icon_out_name="bldg_tower.png",
        icon_pitch=20.0,
    )
    export_building(
        "bldg_anglo_castle.glb",
        ("millenniumad", anglo["fortress"]["mesh"]["path"]),
        {**anglo_tex, "ao": ("millenniumad", anglo["fortress"]["textures"]["aoTex"]["path"])},
        props_cfg=[
            {"attachpoint": "roof", "mesh": ("millenniumad", "art/meshes/structural/anglo_fortress_roof.dae"), "tex": anglo_tex},
            {"attachpoint": "root", "mesh": ("millenniumad", "art/meshes/props/anglo_fortress_palisade.dae"), "tex": anglo_tex},
            {
                "attachpoint": "tower",
                "mesh": ("millenniumad", "art/meshes/structural/anglo_fortress_tower.dae"),
                "tex": {**rome_stone_tex, "ao": ("millenniumad", "art/textures/skins/structural/ao/anglo_fortress_tower_ao.png")},
            },
        ],
        icon_out_name="bldg_castle.png",
        tex_tier="hq",
    )
    export_building(
        "bldg_anglo_wall.glb",
        ("millenniumad", anglo["wall_long"]["mesh"]["path"]),
        anglo_wall_tex,
        icon_out_name="bldg_wall.png",
        icon_yaw=48.0,
        icon_pitch=22.0,
    )

    # Render distinct mining icon (using Anglo Storehouse zoomed from side)
    # Reuse bldg_anglo_lumber scene by rendering a side-angle mining icon
    reset_scene()
    import_dae_raw_units(raw_dae("millenniumad", anglo["storehouse"]["mesh"]["path"]))
    ms = [o for o in bpy.data.objects if o.type == "MESH"]
    for o in list(bpy.data.objects):
        if o.type == "EMPTY":
            bpy.data.objects.remove(o, do_unlink=True)
    mmat = build_pbr_material("MiningIconMat", opt_tex(*anglo_tex["base"]), opt_tex(*anglo_tex["norm"]), player_color=True)
    for m in ms:
        m.scale *= UNIT_TO_METERS
        m.data.materials.clear()
        m.data.materials.append(mmat)
    render_studio_icon(ms, ICONS_DIR / "bldg_mining.png", yaw_deg=-42.0, pitch_deg=26.0, size=160)

    # --- FRANKS (caro) ---
    export_building(
        "bldg_caro_tc.glb",
        ("millenniumad", caro["civil_centre"]["mesh"]["path"]),
        {**caro_tex, "ao": ("millenniumad", caro["civil_centre"]["textures"]["aoTex"]["path"])},
        tex_tier="hq",
    )
    export_building(
        "bldg_caro_house.glb",
        ("millenniumad", caro["house_01"]["mesh"]["path"]),
        {**caro_tex, "ao": ("millenniumad", caro["house_01"]["textures"]["aoTex"]["path"])},
    )
    export_building(
        "bldg_caro_barracks.glb",
        ("millenniumad", caro["barracks"]["mesh"]["path"]),
        {**caro_tex, "ao": ("millenniumad", caro["barracks"]["textures"]["aoTex"]["path"])},
    )
    export_building(
        "bldg_caro_stable.glb",
        ("millenniumad", caro["stables"]["mesh"]["path"]),
        {
            "base": ("millenniumad", caro["stables"]["textures"]["baseTex"]["path"]),
            "norm": ("millenniumad", caro["stables"]["textures"]["normTex"]["path"]),
            "spec": ("millenniumad", caro["stables"]["textures"]["specTex"]["path"]),
        },
        props_cfg=[
            {"attachpoint": "hay_pile", "mesh": ("millenniumad", "art/meshes/props/anglo_stables_hay_pile.dae"), "tex": anglo_tex},
        ],
    )
    export_building(
        "bldg_caro_tower.glb",
        ("millenniumad", caro["defense_tower"]["mesh"]["path"]),
        {**caro_tex, "ao": ("millenniumad", caro["defense_tower"]["textures"]["aoTex"]["path"])},
        props_cfg=[
            {
                "attachpoint": "shield",
                "mesh": ("millenniumad", "art/meshes/props/shield/shield_caro_round.dae"),
                "tex": {"base": ("millenniumad", "art/textures/skins/props/shields/caro/lenticular/lenticular_leather_player.png")},
            },
        ],
    )
    export_building(
        "bldg_caro_castle.glb",
        ("millenniumad", caro["fortress"]["mesh"]["path"]),
        {**caro_tex, "ao": ("millenniumad", caro["fortress"]["textures"]["aoTex"]["path"])},
        props_cfg=[
            {
                "attachpoint": "root",
                "mesh": ("millenniumad", "art/meshes/structural/caro_fortress_palisade.dae"),
                "tex": {
                    "base": ("millenniumad", "art/textures/skins/structural/norse_struct.png"),
                    "norm": ("millenniumad", "art/textures/skins/structural/norse_struct_norm.png"),
                    "spec": ("millenniumad", "art/textures/skins/structural/norse_struct_spec.png"),
                },
            },
        ],
        tex_tier="hq",
    )
    export_building(
        "bldg_caro_wall.glb",
        ("millenniumad", "art/meshes/structural/caro_wall_long.dae"),
        {**caro_tex, "ao": ("millenniumad", "art/textures/skins/structural/ao/caro_wall_medium.png")},
    )

    # --- BYZANTINES (byza) ---
    export_building(
        "bldg_byza_tc.glb",
        ("millenniumad", byza["civic_center_revamp"]["mesh"]["path"]),
        {**byza_tex2, "ao": ("millenniumad", byza["civic_center_revamp"]["textures"]["aoTex"]["path"])},
        tex_tier="hq",
    )
    export_building(
        "bldg_byza_house.glb",
        ("millenniumad", byza["house_01"]["mesh"]["path"]),
        {**byza_tex1, "ao": ("millenniumad", byza["house_01"]["textures"]["aoTex"]["path"])},
        props_cfg=[
            {"attachpoint": "root", "mesh": ("millenniumad", "art/meshes/props/byza_house_a_roof.dae"), "tex": rome_stone_tex},
            {"attachpoint": "column_a", "mesh": ("millenniumad", "art/meshes/props/byza_column.dae"), "tex": byza_tex1},
        ],
    )
    export_building(
        "bldg_byza_barracks.glb",
        ("millenniumad", byza["barracks_revamp"]["mesh"]["path"]),
        {**byza_tex2, "ao": ("millenniumad", byza["barracks_revamp"]["textures"]["aoTex"]["path"])},
        props_cfg=[
            {"attachpoint": "root", "mesh": ("millenniumad", "art/meshes/props/byza_barracks_revamp_roof.dae"), "tex": rome_stone_tex},
        ],
    )
    export_building(
        "bldg_byza_archery.glb",
        ("millenniumad", "art/meshes/structural/byza_range.dae"),
        {**byza_tex1, "ao": ("millenniumad", "art/textures/skins/structural/ao/byza_range.png")},
        props_cfg=[
            {"attachpoint": "root", "mesh": ("millenniumad", "art/meshes/props/byza_range_roof.dae"), "tex": rome_stone_tex},
        ],
    )
    export_building(
        "bldg_byza_tower.glb",
        ("millenniumad", byza["defense_tower"]["mesh"]["path"]),
        {**byza_tex2, "ao": ("millenniumad", byza["defense_tower"]["textures"]["aoTex"]["path"])},
        props_cfg=[
            {"attachpoint": "root", "mesh": ("millenniumad", "art/meshes/props/byza_defense_tower_02_roof.dae"), "tex": rome_stone_tex},
        ],
    )
    export_building(
        "bldg_byza_castle.glb",
        ("millenniumad", byza["fortress"]["mesh"]["path"]),
        {**byza_tex1, "ao": ("millenniumad", byza["fortress"]["textures"]["aoTex"]["path"])},
        props_cfg=[
            {"attachpoint": "root", "mesh": ("millenniumad", "art/meshes/props/byza_fortress_roof.dae"), "tex": rome_stone_tex},
            {
                "attachpoint": "root",
                "mesh": ("millenniumad", "art/meshes/props/byza_fortress_floor.dae"),
                "tex": {
                    "base": ("millenniumad", "art/textures/skins/structural/byzantine_struct_02.png"),
                    "norm": ("millenniumad", "art/textures/skins/structural/byzantine_struct_b_norm.png"),
                },
            },
            {
                "attachpoint": "door",
                "mesh": ("millenniumad", "art/meshes/props/byza_gate_door.dae"),
                "tex": {"base": ("0ad", "art/textures/skins/props/hele_gate.png")},
            },
        ],
        tex_tier="hq",
    )
    export_building(
        "bldg_byza_wall.glb",
        ("millenniumad", "art/meshes/structural/byza_wall_long.dae"),
        {**byza_tex1, "ao": ("millenniumad", "art/textures/skins/structural/ao/byza_wall_long.png")},
    )

    # --- SHARED SCAFFOLDING, AUTHORED FARM, MONASTERIES, WAR FACTORY & SPACEPORT ---
    export_building(
        "bldg_scaffolding.glb",
        ("0ad", "art/meshes/props/scaf_5x5.dae"),
        {
            "base": ("0ad", "art/textures/skins/structural/kart_struct.dds"),
            "norm": ("0ad", "art/textures/skins/structural/kart_struct_norm.png"),
            "spec": ("0ad", "art/textures/skins/structural/kart_struct_spec.png"),
            "player_color": False,
        },
        scale_factor=0.24,
    )
    export_authored_farm()

    # Monasteries (real Millennium A.D. cathedrals / churches)
    caro_church_tex = {
        "base": ("millenniumad", "art/textures/skins/structural/caro_struct_02.png"),
        "norm": ("millenniumad", "art/textures/skins/structural/caro_struct_b_norm.png"),
        "spec": ("millenniumad", "art/textures/skins/structural/caro_struct_02_spec.png"),
    }
    hele_roof_tex = {
        "base": ("0ad", "art/textures/skins/structural/hele_struct.dds"),
        "norm": ("0ad", "art/textures/skins/structural/hele_struct_norm.png"),
        "spec": ("0ad", "art/textures/skins/structural/hele_struct_spec.png"),
    }
    byza_church_tex = {
        "base": ("millenniumad", "art/textures/skins/structural/byza/byza_struct_02.png"),
        "norm": ("millenniumad", "art/textures/skins/structural/byza/byza_struct_02_norm.png"),
        "spec": ("millenniumad", "art/textures/skins/structural/byza/byza_struct_02_spec.png"),
    }

    export_building(
        "bldg_anglo_monastery.glb",
        ("millenniumad", "art/meshes/structural/anglo_wonder.dae"),
        {**caro_church_tex, "ao": ("millenniumad", "art/textures/skins/structural/ao/anglo_wonder.png")},
        props_cfg=[
            {"attachpoint": "root", "mesh": ("millenniumad", "art/meshes/props/anglo_wonder_roof_1.dae"), "tex": {**hele_roof_tex, "ao": ("millenniumad", "art/textures/skins/structural/ao/anglo_wonder.png")}},
            {"attachpoint": "root", "mesh": ("millenniumad", "art/meshes/props/anglo_wonder_roof_2.dae"), "tex": {**anglo_tex, "ao": ("millenniumad", "art/textures/skins/structural/ao/anglo_wonder.png")}},
        ],
        icon_out_name="bldg_monastery.png",
        scale_factor=0.22,
        tex_tier="std",
        icon_yaw=36.0,
        icon_pitch=22.0,
    )
    export_building(
        "bldg_caro_monastery.glb",
        ("millenniumad", "art/meshes/structural/caro_church.dae"),
        {**caro_church_tex, "ao": ("millenniumad", "art/textures/skins/structural/ao/caro_church.png")},
        scale_factor=0.35,
        tex_tier="std",
    )
    export_building(
        "bldg_byza_monastery.glb",
        ("millenniumad", "art/meshes/structural/byza_church_02.dae"),
        {**byza_church_tex, "ao": ("millenniumad", "art/textures/skins/structural/ao/byza_church_ao.png")},
        props_cfg=[
            {"attachpoint": "root", "mesh": ("millenniumad", "art/meshes/props/byza_church_02_roof.dae"), "tex": rome_stone_tex},
            {"attachpoint": "root", "mesh": ("millenniumad", "art/meshes/props/byza_church_02_dome.dae"), "tex": byza_church_tex},
        ],
        scale_factor=0.42,
        tex_tier="std",
    )

    # Modern & Future Buildings
    export_authored_war_factory()
    export_authored_spaceport()


# ---------------------------------------------------------------------------
# 2. Rigged Animated Units Export
# ---------------------------------------------------------------------------

def attach_authored_prop_to_bone(
    arm_obj,
    joint_world_by_name: dict[str, Matrix],
    mesh_objs: list[bpy.types.Object],
    bone_candidates: list[str],
    prop_name: str | None = None,
    local_offset: Matrix | None = None,
):
    """Parent procedural bmesh object(s) to a bone on arm_obj cleanly."""
    bone_map_norm = {normalize_key(b.name): b.name for b in arm_obj.data.bones}
    bone_name = None
    for c in bone_candidates:
        if c in arm_obj.data.bones:
            bone_name = c
            break
        k = normalize_key(c)
        if k in bone_map_norm:
            bone_name = bone_map_norm[k]
            break
    if not bone_name:
        raise KeyError(f"None of prop bones {bone_candidates} found in {arm_obj.name}")

    if prop_name and len(mesh_objs) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for m in mesh_objs:
            m.select_set(True)
        bpy.context.view_layer.objects.active = mesh_objs[0]
        bpy.ops.object.join()
        mesh_objs = [bpy.context.view_layer.objects.active]

    b = arm_obj.data.bones[bone_name]
    joint_world_dae = joint_world_by_name[bone_name]
    bone_tail_offset = Matrix.Translation((0.0, b.length, 0.0))

    for m in mesh_objs:
        if prop_name:
            m.name = prop_name
        m.parent = arm_obj
        m.parent_type = "BONE"
        m.parent_bone = bone_name
        m.matrix_parent_inverse = (arm_obj.matrix_world @ b.matrix_local @ bone_tail_offset).inverted() @ joint_world_dae
        m.matrix_basis = local_offset if local_offset is not None else Matrix.Identity(4)

    return mesh_objs


def export_biped_unit(
    out_glb_name: str,
    icon_out_name: str,
    body_dae: tuple[str, str],
    body_tex: dict,
    props: list[dict],
    anims: list[tuple[str, tuple[str, str], float]],
    scale_factor: float | tuple[float, float, float] = UNIT_TO_METERS,
    authored_props: list[dict] | None = None,
    icon_only_props: set[str] | None = None,
):
    reset_scene()
    dae_path = raw_dae(*body_dae)
    import_dae_raw_units(dae_path)

    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    body_mesh = [o for o in bpy.data.objects if o.type == "MESH"][0]
    bpy.ops.object.select_all(action="DESELECT")
    body_mesh.select_set(True)
    bpy.context.view_layer.objects.active = body_mesh
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    body_mesh.parent = arm
    body_mesh.matrix_parent_inverse = Matrix.Identity(4)

    for o in list(bpy.data.objects):
        if o.type == "EMPTY":
            bpy.data.objects.remove(o, do_unlink=True)

    def _resolve_tex(v):
        if v is None:
            return None
        return v if isinstance(v, Path) else opt_tex(*v)

    uv0 = body_mesh.data.uv_layers[0].name if body_mesh.data.uv_layers else "UVMap"
    body_mat = build_pbr_material(
        name=f"{out_glb_name}_Body",
        base_path=_resolve_tex(body_tex["base"]),
        norm_path=_resolve_tex(body_tex.get("norm")),
        spec_path=_resolve_tex(body_tex.get("spec")),
        uv0_name=uv0,
        player_color=True,
    )
    body_mesh.data.materials.clear()
    body_mesh.data.materials.append(body_mat)

    rest_dae_nodes = parse_dae_hierarchy(dae_path)
    joint_world = build_joint_world_map(rest_dae_nodes, arm)

    all_mats = [body_mat]
    all_meshes = [body_mesh]
    named_prop_meshes: dict[str, list[bpy.types.Object]] = {}

    for idx, p in enumerate(props):
        pmat = build_pbr_material(
            name=f"{out_glb_name}_Prop_{idx}",
            base_path=_resolve_tex(p["base"]),
            norm_path=_resolve_tex(p.get("norm")),
            spec_path=_resolve_tex(p.get("spec")),
            player_color=p.get("player_color", True),
        )
        all_mats.append(pmat)
        pname = p.get("prop_name")
        for m_pair in p["meshes"]:
            ms = attach_prop_to_bone(
                arm,
                joint_world,
                raw_dae(*m_pair),
                p["bones"],
                pmat,
                prop_name=pname,
                local_offset=p.get("local_offset"),
            )
            all_meshes.extend(ms)
            if pname:
                named_prop_meshes.setdefault(pname, []).extend(ms)

    for ap in authored_props or []:
        built_objs, built_mats = ap["builder"]()
        all_mats.extend(built_mats)
        pname = ap.get("prop_name")
        ms = attach_authored_prop_to_bone(
            arm,
            joint_world,
            built_objs,
            ap["bones"],
            prop_name=pname,
            local_offset=ap.get("local_offset"),
        )
        all_meshes.extend(ms)
        if pname:
            named_prop_meshes.setdefault(pname, []).extend(ms)

    if isinstance(scale_factor, tuple):
        arm.scale = scale_factor
    else:
        arm.scale = (scale_factor, scale_factor, scale_factor)
    bpy.context.view_layer.update()

    bpy.context.scene.render.fps = ANIM_FPS
    for clip_name, anim_pair, speed in anims:
        apply_animation_to_armature(arm, rest_dae_nodes, raw_dae(*anim_pair), clip_name, speed_mult=speed)

    # Render EEVEE icon at Idle frame 0
    hidden_for_icon = []
    if icon_only_props is not None:
        for pname, mlist in named_prop_meshes.items():
            if pname not in icon_only_props:
                for mo in mlist:
                    mo.hide_render = True
                    hidden_for_icon.append(mo)
    visible_for_icon = [m for m in all_meshes if not m.hide_render]

    arm.animation_data.nla_tracks["Idle"].is_solo = True
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()
    render_studio_icon(visible_for_icon, ICONS_DIR / icon_out_name, yaw_deg=26.0, pitch_deg=14.0, size=160, zoom=1.10)
    arm.animation_data.nla_tracks["Idle"].is_solo = False

    for mo in hidden_for_icon:
        mo.hide_render = False

    prepare_materials_for_glb(all_mats)
    out_path = MODELS_DIR / out_glb_name
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_keep_originals=False,
        export_image_format="WEBP",
        export_image_quality=88,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_anim_slide_to_zero=True,
        export_optimize_animation_size=False,
    )
    post_patch_glb_materials(out_path)
    print(f"OK unit {out_glb_name} ({out_path.stat().st_size // 1024} KB)")


def attach_skinned_prop_to_armature(arm_obj, dae_path: Path, mat):
    """Import a skinned prop mesh (e.g. horse blanket/reins) and rebind its Armature modifier to arm_obj."""
    before = set(bpy.data.objects.keys())
    import_dae_raw_units(dae_path)
    after = set(bpy.data.objects.keys())
    new_objs = [bpy.data.objects[k] for k in (after - before)]
    meshes = [o for o in new_objs if o.type == "MESH"]
    if meshes:
        bpy.ops.object.select_all(action="DESELECT")
        for m in meshes:
            m.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")

    for o in new_objs:
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)
    for m in meshes:
        m.data.materials.clear()
        m.data.materials.append(mat)
        m.parent = arm_obj
        m.matrix_parent_inverse = Matrix.Identity(4)
        arm_mod = next((md for md in m.modifiers if md.type == "ARMATURE"), None)
        if arm_mod is None:
            arm_mod = m.modifiers.new(name="Armature", type="ARMATURE")
        arm_mod.object = arm_obj
    return meshes


def export_mounted_knight(manifest: dict):
    """Export unit_knight.glb combining Horse_Armature + mounted Rider Armature synced on every NLA clip."""
    reset_scene()
    k = manifest["units"]["knight"]
    horse_cfg = k["horse"]
    rider_cfg = k["rider"]

    # 1. Import Horse
    horse_dae = raw_dae(*("0ad", horse_cfg["mesh"]["path"]))
    import_dae_raw_units(horse_dae)
    horse_arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    horse_mesh = [o for o in bpy.data.objects if o.type == "MESH"][0]
    horse_mesh.parent = horse_arm
    horse_mesh.matrix_parent_inverse = Matrix.Identity(4)
    for o in list(bpy.data.objects):
        if o.type == "EMPTY":
            bpy.data.objects.remove(o, do_unlink=True)

    horse_mat = build_pbr_material(
        "Knight_HorseMat",
        opt_tex("0ad", horse_cfg["textures"]["baseTex"]["path"]),
        opt_tex("0ad", horse_cfg["textures"]["normTex"]["path"]),
        opt_tex("0ad", horse_cfg["textures"]["specTex"]["path"]),
        player_color=False,
    )
    horse_mesh.data.materials.clear()
    horse_mesh.data.materials.append(horse_mat)

    horse_rest_nodes = parse_dae_hierarchy(horse_dae)
    horse_joint_world = build_joint_world_map(horse_rest_nodes, horse_arm)

    all_mats = [horse_mat]
    all_meshes = [horse_mesh]

    # Horse props (mane/tail on prop_hair; blanket/chest_colorband/rein are skinned to Horse_Armature)
    for idx, hp in enumerate(horse_cfg["props"]):
        pmat = build_pbr_material(
            f"Knight_HorseProp_{idx}",
            opt_tex("0ad", hp["baseTex"]["path"]),
            player_color=(hp["attachpoint"] == "root" and "blanket" in hp["mesh"]["path"]),
        )
        all_mats.append(pmat)
        if hp["attachpoint"] == "root":
            all_meshes.extend(attach_skinned_prop_to_armature(horse_arm, raw_dae("0ad", hp["mesh"]["path"]), pmat))
        else:
            all_meshes.extend(attach_prop_to_bone(horse_arm, horse_joint_world, raw_dae("0ad", hp["mesh"]["path"]), [hp["attachpoint"]], pmat))

    # 2. Import Rider Armature & Mesh
    before_arms = set(o.name for o in bpy.data.objects if o.type == "ARMATURE")
    before_meshes = set(o.name for o in bpy.data.objects if o.type == "MESH")
    rider_dae = raw_dae("0ad", rider_cfg["mesh"]["path"])
    import_dae_raw_units(rider_dae)
    rider_arm = [o for o in bpy.data.objects if o.type == "ARMATURE" and o.name not in before_arms][0]
    rider_mesh = [o for o in bpy.data.objects if o.type == "MESH" and o.name not in before_meshes][0]
    rider_mesh.parent = rider_arm
    rider_mesh.matrix_parent_inverse = Matrix.Identity(4)
    for o in list(bpy.data.objects):
        if o.type == "EMPTY":
            bpy.data.objects.remove(o, do_unlink=True)

    rider_mat = build_pbr_material(
        "Knight_RiderMat",
        opt_tex("millenniumad", rider_cfg["textures"]["baseTex_caro"]["path"]),
        player_color=True,
    )
    rider_mesh.data.materials.clear()
    rider_mesh.data.materials.append(rider_mat)
    all_mats.append(rider_mat)
    all_meshes.append(rider_mesh)

    rider_rest_nodes = parse_dae_hierarchy(rider_dae)
    rider_joint_world = build_joint_world_map(rider_rest_nodes, rider_arm)

    # Rider props (head, cavalry helmet, shield, spear, cape)
    rp = rider_cfg["props"]
    rider_prop_specs = [
        (["prop-head"], [("0ad", rp["head"]["mesh"]["path"])], ("0ad", rp["head"]["baseTex"]["path"]), None, False),
        (["prop-helmet"], [("millenniumad", rp["helmet_caro"]["mesh"]["path"])], ("millenniumad", rp["helmet_caro"]["baseTex"]["path"]), None, False),
        (["prop-shield_arm", "prop-shield"], [("millenniumad", rp["shield_caro"]["mesh"]["path"])], ("millenniumad", rp["shield_caro"]["baseTex"]["path"]), None, True),
        (["prop-weapon_R"], [("0ad", rp["spear"]["shaft_mesh"]["path"]), ("0ad", rp["spear"]["blade_mesh"]["path"])], ("0ad", rp["spear"]["baseTex"]["path"]), None, False),
    ]
    for idx, (bones, mesh_list, btex, ntex, pcol) in enumerate(rider_prop_specs):
        pmat = build_pbr_material(f"Knight_RiderProp_{idx}", opt_tex(*btex), opt_tex(*ntex) if ntex else None, player_color=pcol)
        all_mats.append(pmat)
        for mp in mesh_list:
            all_meshes.extend(attach_prop_to_bone(rider_arm, rider_joint_world, raw_dae(*mp), bones, pmat))

    # Mount Rider Armature onto Horse's prop_rider bone
    mount_bone_name = "prop_rider"
    mb = horse_arm.data.bones[mount_bone_name]
    mount_world_dae = horse_joint_world[mount_bone_name]
    rider_arm.parent = horse_arm
    rider_arm.parent_type = "BONE"
    rider_arm.parent_bone = mount_bone_name
    rider_arm.matrix_parent_inverse = (
        Matrix.Translation((0.0, mb.length, 0.0)) @ (mount_world_dae.inverted() @ mb.matrix_local)
    ).inverted()
    rider_arm.matrix_basis = Matrix.Identity(4)

    # Scale whole mounted unit via horse_arm
    horse_arm.scale = (UNIT_TO_METERS, UNIT_TO_METERS, UNIT_TO_METERS)
    bpy.context.view_layer.update()

    # Sync animations across BOTH armatures using identical NLA track names
    # Note: horse_gallop.dae is 0.3333s while gallop_shield_ready.dae is 0.6667s -> speed_mult=0.5 matches 16 frames (0.6667s)
    bpy.context.scene.render.fps = ANIM_FPS
    clip_pairs = [
        ("Idle", horse_cfg["animations"]["idle"], 1.0, rider_cfg["animations"]["idle"], 1.0),
        ("Walk", horse_cfg["animations"]["walk"], 1.0, rider_cfg["animations"]["walk"], 1.0),
        ("Run", horse_cfg["animations"]["run"], 0.5, rider_cfg["animations"]["run"], 1.0),
        ("Attack", horse_cfg["animations"]["attack_melee"], 1.0, rider_cfg["animations"]["attack_melee"], 1.0),
        ("Death", horse_cfg["animations"]["death"], 1.0, rider_cfg["animations"]["death"], 1.0),
    ]
    for clip_name, h_anim, h_spd, r_anim, r_spd in clip_pairs:
        apply_animation_to_armature(horse_arm, horse_rest_nodes, raw_dae(h_anim["repo"], h_anim["path"]), clip_name, speed_mult=h_spd, track_name=clip_name)
        apply_animation_to_armature(rider_arm, rider_rest_nodes, raw_dae(r_anim["repo"], r_anim["path"]), clip_name, speed_mult=r_spd, track_name=clip_name)

    horse_arm.animation_data.nla_tracks["Idle"].is_solo = True
    rider_arm.animation_data.nla_tracks["Idle"].is_solo = True
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()
    render_studio_icon(all_meshes, ICONS_DIR / "unit_knight.png", yaw_deg=38.0, pitch_deg=18.0, size=160, zoom=1.08)
    horse_arm.animation_data.nla_tracks["Idle"].is_solo = False
    rider_arm.animation_data.nla_tracks["Idle"].is_solo = False

    prepare_materials_for_glb(all_mats)
    out_path = MODELS_DIR / "unit_knight.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_keep_originals=False,
        export_image_format="WEBP",
        export_image_quality=88,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_merge_animation="NLA_TRACK",
        export_anim_single_armature=False,
        export_nla_strips=True,
        export_anim_slide_to_zero=True,
        export_optimize_animation_size=False,
    )
    post_patch_glb_materials(out_path)
    print(f"OK unit unit_knight.glb ({out_path.stat().st_size // 1024} KB)")


def export_trebuchet(manifest: dict):
    t = manifest["buildings"]["shared_siege_and_foundations"]["caro_trebuchet"]
    export_biped_unit(
        out_glb_name="unit_trebuchet.glb",
        icon_out_name="unit_trebuchet.png",
        body_dae=("millenniumad", t["mesh"]["path"]),
        body_tex={"base": ("0ad", t["textures"]["baseTex"]["path"])},
        props=[
            {
                "bones": ["prop-weight", "Tb_counter_weight"],
                "meshes": [("millenniumad", t["props"][0]["mesh"]["path"])],
                "base": ("0ad", t["props"][0]["baseTex"]["path"]),
                "player_color": False,
            },
            {
                "bones": ["prop_projectile"],
                "meshes": [("0ad", t["props"][1]["mesh"]["path"])],
                "base": ("0ad", t["props"][1]["baseTex"]["path"]),
                "player_color": False,
            },
        ],
        anims=[
            ("Idle", ("millenniumad", t["animations"]["idle"]["path"]), 1.0),
            ("Walk", ("millenniumad", t["animations"]["idle"]["path"]), 1.0),
            ("Attack", ("millenniumad", t["animations"]["attack_ranged"]["path"]), 1.0),
            ("Death", ("millenniumad", t["animations"]["death"]["path"]), 1.0),
        ],
        scale_factor=0.35,
    )


def _make_gun_mats(tx: dict):
    mat_gun = build_pbr_material(
        "GunmetalMat",
        tx["gunmetal"]["base"],
        norm_path=tx["gunmetal"]["norm"],
        spec_path=tx["gunmetal"]["rough"],
        spec_is_roughness=True,
        player_color=False,
        metallic_default=0.72,
    )
    mat_olive = build_pbr_material(
        "OliveArmorMat",
        tx["tank_armor"]["base"],
        norm_path=tx["tank_armor"]["norm"],
        spec_path=tx["tank_armor"]["rough"],
        spec_is_roughness=True,
        player_color=True,
        metallic_default=0.45,
    )
    return mat_gun, mat_olive


def _build_carry_ore_prop():
    tx = ensure_authored_textures()
    mat = build_pbr_material("CarryOreMat", tx["carry_ore"]["base"], player_color=False, roughness_default=0.65, metallic_default=0.25)
    bm = bmesh.new()
    # Woven ore basket / crate with gleaming gold/stone chunks (in prop-weapon_R space, scale ~1.0 in 0AD units)
    _add_cyl(bm, (0.0, 0.0, 0.25), 0.34, 0.44, 0.56, segs=10)
    # 5 polygonal ore nuggets protruding on top
    for ox, oy, oz, rad in [(0.0, 0.0, 0.58, 0.18), (-0.16, 0.12, 0.54, 0.14), (0.16, -0.10, 0.55, 0.15), (-0.12, -0.15, 0.53, 0.13), (0.14, 0.14, 0.52, 0.13)]:
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=rad, matrix=Matrix.Translation((ox, oy, oz)))
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        cz = sum(v.co.z for v in f.verts) / len(f.verts)
        for loop in f.loops:
            # Top nuggets use golden upper band (v > 0.65), basket uses lower weave band
            v = 0.80 if cz > 0.48 else 0.30
            loop[uv_layer].uv = ((loop.vert.co.x + 0.5) % 1.0, v)
    obj = _bm_to_obj(bm, "Carry_Ore", mat)
    return [obj], [mat]


def _build_carry_grain_prop():
    tx = ensure_authored_textures()
    mat = build_pbr_material("CarryGrainMat", tx["carry_grain"]["base"], player_color=False, roughness_default=0.82)
    bm = bmesh.new()
    # Golden wheat sheaf bundle carried on back/shoulder
    _add_cyl(bm, (0.0, 0.18, 0.15), 0.26, 0.20, 1.35, segs=12, rot_euler=(0.15, 0.0, 0.0))
    _add_cyl(bm, (0.0, 0.18, 0.15), 0.29, 0.29, 0.16, segs=12, rot_euler=(0.15, 0.0, 0.0))  # Twine band
    _add_cyl(bm, (-0.14, 0.20, 0.55), 0.16, 0.24, 0.65, segs=10, rot_euler=(0.18, 0.15, 0.0))
    _add_cyl(bm, (0.14, 0.20, 0.55), 0.16, 0.24, 0.65, segs=10, rot_euler=(0.18, -0.15, 0.0))
    _box_uv_project(bm, 0.4)
    obj = _bm_to_obj(bm, "Carry_Grain", mat)
    return [obj], [mat]


def _build_m1_helmet():
    tx = ensure_authored_textures()
    _, mat_olive = _make_gun_mats(tx)
    bm = bmesh.new()
    # Dome + brim in prop-helmet coordinates
    res = bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=0.25)
    for v in res["verts"]:
        if v.co.z < -0.04:
            v.co.z = -0.04
        v.co.y *= 1.12
        v.co.z = v.co.z * 0.98 + 0.22
    # Brim rim
    _add_cyl(bm, (0.0, -0.02, 0.18), 0.27, 0.25, 0.05, segs=14)
    _box_uv_project(bm, 0.6)
    obj = _bm_to_obj(bm, "M1_Helmet", mat_olive, smooth=True)
    return [obj], [mat_olive]


def _build_assault_rifle():
    tx = ensure_authored_textures()
    mat_gun, _ = _make_gun_mats(tx)
    bm = bmesh.new()
    # Oriented in prop-weapon_R space: barrel along -Y, grip at (0,0,0), sights +Z
    _add_beveled_box(bm, (0.0, 0.28, 0.02), (0.07, 0.42, 0.14), bevel=0.015)      # Buttstock
    _add_beveled_box(bm, (0.0, -0.16, 0.06), (0.08, 0.52, 0.16), bevel=0.015)     # Receiver
    _add_beveled_box(bm, (0.0, 0.02, -0.10), (0.06, 0.09, 0.20), bevel=0.01, rot_euler=(0.25, 0.0, 0.0))   # Pistol grip
    _add_beveled_box(bm, (0.0, -0.26, -0.14), (0.05, 0.12, 0.28), bevel=0.01, rot_euler=(-0.22, 0.0, 0.0)) # Curved mag
    _add_beveled_box(bm, (0.0, -0.58, 0.07), (0.075, 0.42, 0.11), bevel=0.015)    # Handguard
    _add_cyl(bm, (0.0, -0.96, 0.08), 0.028, 0.025, 0.56, segs=8, rot_euler=(math.pi / 2, 0.0, 0.0))        # Barrel
    _add_beveled_box(bm, (0.0, -1.12, 0.14), (0.025, 0.04, 0.08), bevel=0.005)    # Front sight post
    _add_beveled_box(bm, (0.0, -0.14, 0.18), (0.04, 0.18, 0.06), bevel=0.008)     # Top rail/sight
    _box_uv_project(bm, 0.8)
    obj = _bm_to_obj(bm, "Assault_Rifle", mat_gun)
    return [obj], [mat_gun]


def _build_heavy_mg():
    tx = ensure_authored_textures()
    mat_gun, _ = _make_gun_mats(tx)
    bm = bmesh.new()
    _add_beveled_box(bm, (0.0, 0.26, 0.02), (0.09, 0.44, 0.16), bevel=0.015)      # Heavy stock
    _add_beveled_box(bm, (0.0, -0.20, 0.07), (0.12, 0.62, 0.20), bevel=0.02)      # Heavy receiver
    _add_cyl(bm, (0.0, -0.24, -0.12), 0.13, 0.13, 0.14, segs=12, rot_euler=(0.0, math.pi / 2, 0.0))  # Drum magazine
    _add_cyl(bm, (0.0, -0.78, 0.08), 0.055, 0.055, 0.62, segs=10, rot_euler=(math.pi / 2, 0.0, 0.0)) # Perforated shroud
    _add_cyl(bm, (0.0, -1.24, 0.08), 0.032, 0.035, 0.42, segs=8, rot_euler=(math.pi / 2, 0.0, 0.0))  # Long barrel + flash hider
    # Folded bipod legs
    _add_cyl(bm, (-0.10, -0.98, -0.08), 0.02, 0.02, 0.36, segs=6, rot_euler=(0.3, 0.25, 0.0))
    _add_cyl(bm, (0.10, -0.98, -0.08), 0.02, 0.02, 0.36, segs=6, rot_euler=(0.3, -0.25, 0.0))
    _box_uv_project(bm, 0.7)
    obj = _bm_to_obj(bm, "Heavy_MG", mat_gun)
    return [obj], [mat_gun]


def _build_ammo_backpack():
    tx = ensure_authored_textures()
    _, mat_olive = _make_gun_mats(tx)
    bm = bmesh.new()
    _add_beveled_box(bm, (0.0, 0.18, -0.08), (0.58, 0.32, 0.66), bevel=0.04)
    _add_beveled_box(bm, (0.0, 0.24, 0.26), (0.48, 0.22, 0.18), bevel=0.03)
    _box_uv_project(bm, 0.6)
    obj = _bm_to_obj(bm, "Ammo_Backpack", mat_olive)
    return [obj], [mat_olive]


def _build_bazooka():
    tx = ensure_authored_textures()
    mat_gun, mat_olive = _make_gun_mats(tx)
    bm = bmesh.new()
    # Shoulder-mounted launcher tube along -Y
    _add_cyl(bm, (0.0, -0.15, 0.22), 0.12, 0.12, 1.95, segs=12, rot_euler=(math.pi / 2, 0.0, 0.0))
    _add_cyl(bm, (0.0, 0.88, 0.22), 0.12, 0.18, 0.24, segs=12, rot_euler=(math.pi / 2, 0.0, 0.0))   # Flared rear exhaust bell
    _add_cyl(bm, (0.0, -1.16, 0.22), 0.15, 0.15, 0.12, segs=12, rot_euler=(math.pi / 2, 0.0, 0.0))  # Front muzzle ring
    _add_cyl(bm, (0.0, -1.30, 0.22), 0.10, 0.01, 0.28, segs=10, rot_euler=(math.pi / 2, 0.0, 0.0))  # Protruding rocket warhead cone
    _add_beveled_box(bm, (0.0, -0.02, 0.02), (0.07, 0.12, 0.24), bevel=0.01)                         # Trigger grip
    _add_beveled_box(bm, (-0.14, -0.35, 0.26), (0.06, 0.16, 0.10), bevel=0.01)                       # Optical sight bracket
    _box_uv_project(bm, 0.6)
    obj = _bm_to_obj(bm, "Bazooka_Launcher", mat_olive)
    return [obj], [mat_olive]


def _build_mortar_rig():
    tx = ensure_authored_textures()
    mat_gun, mat_olive = _make_gun_mats(tx)
    bm = bmesh.new()
    # Compact angled mortar tube + circular baseplate + bipod attached near hand/forward
    _add_cyl(bm, (0.0, -0.45, -0.25), 0.28, 0.24, 0.08, segs=12)  # Baseplate
    _add_cyl(bm, (0.0, -0.58, 0.18), 0.11, 0.12, 1.05, segs=12, rot_euler=(-0.45, 0.0, 0.0))  # Angled mortar barrel
    _add_cyl(bm, (-0.18, -0.68, -0.02), 0.03, 0.03, 0.62, segs=6, rot_euler=(0.15, 0.28, 0.0))  # Bipod L
    _add_cyl(bm, (0.18, -0.68, -0.02), 0.03, 0.03, 0.62, segs=6, rot_euler=(0.15, -0.28, 0.0))  # Bipod R
    _box_uv_project(bm, 0.6)
    obj = _bm_to_obj(bm, "Mortar_Tube", mat_gun)
    return [obj], [mat_gun]


def _build_mortar_ammo_crate():
    tx = ensure_authored_textures()
    _, mat_olive = _make_gun_mats(tx)
    bm = bmesh.new()
    _add_beveled_box(bm, (0.0, 0.18, -0.10), (0.56, 0.34, 0.56), bevel=0.03)
    # 3 visible mortar shells strapped on top
    for sx in (-0.16, 0.0, 0.16):
        _add_cyl(bm, (sx, 0.22, 0.24), 0.06, 0.015, 0.26, segs=8)
    _box_uv_project(bm, 0.6)
    obj = _bm_to_obj(bm, "Mortar_Crate", mat_olive)
    return [obj], [mat_olive]


def _build_exo_helmet():
    tx = ensure_authored_textures()
    mat_exo = build_pbr_material("ExoHelmMat", tx["spaceport_hull"]["base"], norm_path=tx["spaceport_hull"]["norm"], spec_path=tx["spaceport_hull"]["rough"], spec_is_roughness=True, player_color=True, metallic_default=0.75)
    mat_visor = build_pbr_material("ExoVisorMat", tx["spaceport_hull"]["base"], player_color=False, roughness_default=0.15, metallic_default=0.2, emissive_color=(0.10, 0.90, 1.0, 1.0), emissive_strength=3.2)
    bm = bmesh.new()
    res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.26)
    for v in res["verts"]:
        v.co.y *= 1.15
        v.co.z = v.co.z * 1.05 + 0.18
    _add_beveled_box(bm, (0.0, 0.04, 0.02), (0.38, 0.38, 0.14), bevel=0.03)  # Jaw armor
    _box_uv_project(bm, 0.6)
    helm_obj = _bm_to_obj(bm, "Exo_Helmet", mat_exo, smooth=True)

    bm_v = bmesh.new()
    _add_beveled_box(bm_v, (0.0, -0.22, 0.22), (0.34, 0.12, 0.12), bevel=0.03)
    _box_uv_project(bm_v, 0.6)
    visor_obj = _bm_to_obj(bm_v, "Exo_Visor", mat_visor)
    return [helm_obj, visor_obj], [mat_exo, mat_visor]


def _build_thruster_pack():
    tx = ensure_authored_textures()
    mat_exo = build_pbr_material("ExoPackMat", tx["spaceport_hull"]["base"], norm_path=tx["spaceport_hull"]["norm"], spec_path=tx["spaceport_hull"]["rough"], spec_is_roughness=True, player_color=True, metallic_default=0.75)
    mat_glow = build_pbr_material("ExoPackGlow", tx["spaceport_hull"]["base"], player_color=False, emissive_color=(0.10, 0.88, 1.0, 1.0), emissive_strength=3.0)
    bm = bmesh.new()
    _add_beveled_box(bm, (0.0, 0.16, 0.0), (0.58, 0.28, 0.68), bevel=0.04)
    _add_cyl(bm, (-0.18, 0.22, -0.32), 0.10, 0.14, 0.24, segs=10)
    _add_cyl(bm, (0.18, 0.22, -0.32), 0.10, 0.14, 0.24, segs=10)
    _box_uv_project(bm, 0.6)
    pack = _bm_to_obj(bm, "Exo_ThrusterPack", mat_exo)

    bm_g = bmesh.new()
    _add_cyl(bm_g, (-0.18, 0.22, -0.44), 0.08, 0.04, 0.08, segs=8)
    _add_cyl(bm_g, (0.18, 0.22, -0.44), 0.08, 0.04, 0.08, segs=8)
    _box_uv_project(bm_g, 0.6)
    glow = _bm_to_obj(bm_g, "Exo_ThrusterGlow", mat_glow)
    return [pack, glow], [mat_exo, mat_glow]


def _build_plasma_rifle():
    tx = ensure_authored_textures()
    mat_body = build_pbr_material("PlasmaBodyMat", tx["spaceport_hull"]["base"], norm_path=tx["spaceport_hull"]["norm"], spec_path=tx["spaceport_hull"]["rough"], spec_is_roughness=True, player_color=False, metallic_default=0.78)
    mat_core = build_pbr_material("PlasmaCoreMat", tx["spaceport_hull"]["base"], player_color=False, emissive_color=(0.12, 0.92, 1.0, 1.0), emissive_strength=3.6)
    bm = bmesh.new()
    _add_beveled_box(bm, (0.0, 0.22, 0.03), (0.09, 0.42, 0.18), bevel=0.02)
    _add_beveled_box(bm, (0.0, -0.34, 0.06), (0.11, 0.78, 0.20), bevel=0.025)
    _add_beveled_box(bm, (0.0, -0.92, 0.08), (0.09, 0.44, 0.14), bevel=0.02)
    _add_beveled_box(bm, (0.0, 0.0, -0.10), (0.07, 0.10, 0.20), bevel=0.01)
    _box_uv_project(bm, 0.7)
    body = _bm_to_obj(bm, "Plasma_Rifle", mat_body)

    bm_c = bmesh.new()
    _add_beveled_box(bm_c, (0.0, -0.58, 0.10), (0.13, 0.48, 0.06), bevel=0.01)
    _add_cyl(bm_c, (0.0, -1.16, 0.08), 0.04, 0.02, 0.10, segs=8, rot_euler=(math.pi / 2, 0.0, 0.0))
    _box_uv_project(bm_c, 0.7)
    core = _bm_to_obj(bm_c, "Plasma_Core", mat_core)
    return [body, core], [mat_body, mat_core]


def _build_alien_head():
    tx = ensure_authored_textures()
    mat_skin = build_pbr_material("AlienHeadMat", tx["alien_bio"]["base"], player_color=False, roughness_default=0.35, metallic_default=0.2)
    mat_eyes = build_pbr_material("AlienEyesMat", tx["alien_bio"]["base"], player_color=False, emissive_color=(1.0, 0.85, 0.20, 1.0), emissive_strength=3.5)
    bm = bmesh.new()
    # Sculpted elongated crested alien cranium
    res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.22)
    for v in res["verts"]:
        v.co.x *= 0.82
        v.co.y = v.co.y * 1.35 + 0.06
        v.co.z = v.co.z * 1.25 + 0.20
        if v.co.y > 0.05 and v.co.z > 0.20:
            v.co.z += 0.16 * (v.co.y / 0.35)
    _box_uv_project(bm, 0.6)
    head = _bm_to_obj(bm, "Alien_Head", mat_skin, smooth=True)

    bm_e = bmesh.new()
    for sx in (-0.09, 0.09):
        bmesh.ops.create_icosphere(bm_e, subdivisions=1, radius=0.055, matrix=Matrix.Translation((sx, -0.17, 0.22)))
    _box_uv_project(bm_e, 0.6)
    eyes = _bm_to_obj(bm_e, "Alien_Eyes", mat_eyes, smooth=True)
    return [head, eyes], [mat_skin, mat_eyes]


def _build_energy_staff():
    tx = ensure_authored_textures()
    mat_shaft = build_pbr_material("StaffShaftMat", tx["alien_bio"]["base"], player_color=False, roughness_default=0.28, metallic_default=0.65)
    mat_crys = build_pbr_material("StaffCrystalMat", tx["spaceport_hull"]["base"], player_color=False, emissive_color=(0.25, 0.95, 1.0, 1.0), emissive_strength=3.8)
    bm = bmesh.new()
    # Staff oriented along -Y in prop-weapon_R
    _add_cyl(bm, (0.0, -0.25, 0.0), 0.045, 0.055, 2.35, segs=10, rot_euler=(math.pi / 2, 0.0, 0.0))
    _add_beveled_box(bm, (0.0, -1.46, 0.0), (0.22, 0.16, 0.22), bevel=0.02)
    _box_uv_project(bm, 0.7)
    shaft = _bm_to_obj(bm, "Energy_Staff", mat_shaft)

    bm_c = bmesh.new()
    bmesh.ops.create_icosphere(bm_c, subdivisions=1, radius=0.14, matrix=Matrix.Translation((0.0, -1.72, 0.0)))
    _box_uv_project(bm_c, 0.7)
    crys = _bm_to_obj(bm_c, "Staff_Crystal", mat_crys)
    return [shaft, crys], [mat_shaft, mat_crys]


def _push_armature_clip(arm_obj, clip_name: str, keyframe_fn, frame_end: int):
    """Create an Action + NLA track on a custom-rigged Armature with quaternion continuity."""
    action = bpy.data.actions.new(name=f"{arm_obj.name}_{clip_name}")
    action.use_fake_user = True
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    arm_obj.animation_data.action = action
    if hasattr(action, "slots") and len(action.slots) == 0:
        slot = action.slots.new(id_type="OBJECT", name=arm_obj.name)
        arm_obj.animation_data.action_slot = slot

    prev_q: dict[str, Quaternion] = {}
    keyframe_fn(arm_obj, frame_end, prev_q)

    track = arm_obj.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(name=clip_name, start=0, action=action)
    strip.action_frame_start = 0.0
    strip.action_frame_end = float(frame_end)
    strip.frame_start = 0.0
    strip.frame_end = float(frame_end)
    strip.name = clip_name
    arm_obj.animation_data.action = None


def _key_bone(arm_obj, bname: str, frame: float, loc: Vector, euler_xyz: tuple[float, float, float], prev_q: dict[str, Quaternion]):
    pb = arm_obj.pose.bones[bname]
    pb.rotation_mode = "QUATERNION"
    q = Euler(euler_xyz, "XYZ").to_quaternion()
    pq = prev_q.get(bname)
    if pq is not None and pq.dot(q) < 0.0:
        q = -q
    prev_q[bname] = q.copy()
    pb.location = loc
    pb.rotation_quaternion = q
    pb.scale = Vector((1.0, 1.0, 1.0))
    pb.keyframe_insert(data_path="location", frame=frame)
    pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
    pb.keyframe_insert(data_path="scale", frame=frame)


def export_authored_tank():
    """Export unit_tank.glb + unit_tank.png: multi-bone rigged PBR Main Battle Tank (Hull, Turret, Barrel) facing +Z in glTF (-Y in Blender)."""
    reset_scene()
    tx = ensure_authored_textures()
    mat_arm = build_pbr_material(
        "Tank_Armor",
        tx["tank_armor"]["base"],
        norm_path=tx["tank_armor"]["norm"],
        spec_path=tx["tank_armor"]["rough"],
        spec_is_roughness=True,
        player_color=True,
        metallic_default=0.52,
    )
    mat_dark = build_pbr_material(
        "Tank_DarkMetal",
        tx["gunmetal"]["base"],
        norm_path=tx["gunmetal"]["norm"],
        spec_path=tx["gunmetal"]["rough"],
        spec_is_roughness=True,
        player_color=False,
        metallic_default=0.68,
    )

    # Create 3-bone Armature: Hull -> Turret -> Barrel
    arm_data = bpy.data.armatures.new("TankArmature")
    arm = bpy.data.objects.new("TankArmature", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")

    b_hull = arm_data.edit_bones.new("Hull")
    b_hull.head = (0.0, 0.0, 0.0)
    b_hull.tail = (0.0, 0.0, 0.9)

    b_turret = arm_data.edit_bones.new("Turret")
    b_turret.head = (0.0, 0.15, 0.92)
    b_turret.tail = (0.0, 0.15, 1.50)
    b_turret.parent = b_hull

    b_barrel = arm_data.edit_bones.new("Barrel")
    b_barrel.head = (0.0, -0.70, 1.24)
    b_barrel.tail = (0.0, -2.50, 1.24)
    b_barrel.parent = b_turret
    bpy.ops.object.mode_set(mode="OBJECT")

    def skin_to_bone(obj, bone_name):
        vg = obj.vertex_groups.new(name=bone_name)
        vg.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")
        obj.parent = arm
        obj.matrix_parent_inverse = Matrix.Identity(4)
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm

    # 1. Hull mesh (sloped glacis, side skirts, 6 road wheels/side, tracks, rear engine deck)
    bm_h = bmesh.new()
    _add_beveled_box(bm_h, (0.0, 0.0, 0.56), (1.85, 3.35, 0.54), bevel=0.05)       # Main lower/upper hull
    _add_beveled_box(bm_h, (0.0, -1.55, 0.52), (1.76, 0.58, 0.36), bevel=0.04, rot_euler=(0.45, 0.0, 0.0))  # Sloped front glacis
    _add_beveled_box(bm_h, (0.0, 1.05, 0.84), (1.68, 1.10, 0.14), bevel=0.03)        # Engine deck louvers
    for sx in (-1.04, 1.04):
        _add_beveled_box(bm_h, (sx, 0.0, 0.62), (0.28, 3.40, 0.24), bevel=0.03)      # Armored side skirts
        _add_beveled_box(bm_h, (sx, 0.0, 0.32), (0.36, 3.25, 0.44), bevel=0.08)      # Track assembly
        for wy in (-1.25, -0.75, -0.25, 0.25, 0.75, 1.25):
            _add_cyl(bm_h, (sx, wy, 0.24), 0.22, 0.22, 0.38, segs=12, rot_euler=(0.0, math.pi / 2, 0.0))
    _box_uv_project(bm_h, 0.3)
    hull_obj = _bm_to_obj(bm_h, "Tank_Hull", mat_arm)
    skin_to_bone(hull_obj, "Hull")

    # 2. Turret mesh (polygonal reactive-armor turret + cupola + smoke tubes + player stripe + antenna)
    bm_t = bmesh.new()
    _add_beveled_box(bm_t, (0.0, 0.18, 1.18), (1.42, 1.72, 0.54), bevel=0.08)       # Turret body
    _add_beveled_box(bm_t, (0.0, -0.62, 1.14), (1.16, 0.42, 0.42), bevel=0.05, rot_euler=(0.35, 0.0, 0.0))  # Mantlet
    _add_cyl(bm_t, (-0.36, 0.38, 1.52), 0.24, 0.22, 0.18, segs=10)                    # Commander cupola
    _add_cyl(bm_t, (0.52, 0.85, 1.98), 0.02, 0.01, 1.25, segs=6)                     # Radio antenna
    for sx in (-0.74, 0.74):
        _add_cyl(bm_t, (sx, -0.35, 1.22), 0.05, 0.05, 0.22, segs=6, rot_euler=(1.1, sx * 0.3, 0.0))
    _box_uv_project(bm_t, 0.32)
    # Add player-color stripe blocks on turret sides
    bm_tp = bmesh.new()
    _add_beveled_box(bm_tp, (-0.73, 0.18, 1.22), (0.06, 1.15, 0.20), bevel=0.01)
    _add_beveled_box(bm_tp, (0.73, 0.18, 1.22), (0.06, 1.15, 0.20), bevel=0.01)
    _box_uv_project(bm_tp, 0.35, player_band=True)
    # Merge turret + stripe into one mesh with mat_arm
    tp_obj = _bm_to_obj(bm_tp, "Tank_Turret_Stripe", mat_arm)
    turret_obj = _bm_to_obj(bm_t, "Tank_Turret", mat_arm)
    bpy.ops.object.select_all(action="DESELECT")
    turret_obj.select_set(True)
    tp_obj.select_set(True)
    bpy.context.view_layer.objects.active = turret_obj
    bpy.ops.object.join()
    skin_to_bone(turret_obj, "Turret")

    # 3. Barrel mesh (long rifled gun + bore evacuator + muzzle brake pointing along -Y)
    bm_b = bmesh.new()
    _add_cyl(bm_b, (0.0, -1.55, 1.24), 0.085, 0.075, 1.85, segs=12, rot_euler=(math.pi / 2, 0.0, 0.0))  # Main gun tube
    _add_cyl(bm_b, (0.0, -1.35, 1.24), 0.125, 0.125, 0.34, segs=12, rot_euler=(math.pi / 2, 0.0, 0.0))  # Bore evacuator
    _add_beveled_box(bm_b, (0.0, -2.50, 1.24), (0.20, 0.24, 0.16), bevel=0.02)                           # Muzzle brake
    _box_uv_project(bm_b, 0.5)
    barrel_obj = _bm_to_obj(bm_b, "Tank_Barrel", mat_dark)
    skin_to_bone(barrel_obj, "Barrel")

    all_meshes = [hull_obj, turret_obj, barrel_obj]
    all_mats = [mat_arm, mat_dark]

    bpy.context.scene.render.fps = ANIM_FPS

    def anim_idle(arm_o, fend, pq):
        for f in (0, 12, 24):
            dz = 0.008 if f == 12 else 0.0
            _key_bone(arm_o, "Hull", f, Vector((0, 0, dz)), (0, 0, 0), pq)
            _key_bone(arm_o, "Turret", f, Vector((0, 0, 0)), (0, 0, 0.02 if f == 12 else 0), pq)
            _key_bone(arm_o, "Barrel", f, Vector((0, 0, 0)), (0, 0, 0), pq)

    def anim_move(arm_o, fend, pq):
        for i in range(5):
            f = (i / 4) * fend
            ang = math.sin(i * math.pi * 0.5) * 0.025
            dz = abs(math.sin(i * math.pi * 0.5)) * 0.025
            _key_bone(arm_o, "Hull", f, Vector((0, 0, dz)), (ang, 0, 0), pq)
            _key_bone(arm_o, "Turret", f, Vector((0, 0, 0)), (-ang * 0.5, 0, 0), pq)
            _key_bone(arm_o, "Barrel", f, Vector((0, 0, 0)), (0, 0, 0), pq)

    def anim_attack(arm_o, fend, pq):
        # Crisp cannon recoil kick on Barrel + Hull pitch
        steps = [
            (0, (0, 0, 0), (0, 0, 0), (0, 0, 0)),
            (4, (0, 0.04, 0.01), (0.04, 0, 0), (0, 0.36, 0)),   # Recoil back along +Y!
            (10, (0, 0.01, 0), (-0.015, 0, 0), (0, 0.10, 0)),
            (18, (0, 0, 0), (0, 0, 0), (0, 0, 0)),
        ]
        for f, hloc, hrot, bloc in steps:
            _key_bone(arm_o, "Hull", f, Vector(hloc), hrot, pq)
            _key_bone(arm_o, "Turret", f, Vector((0, 0, 0)), (0, 0, 0), pq)
            _key_bone(arm_o, "Barrel", f, Vector(bloc), (0, 0, 0), pq)

    def anim_death(arm_o, fend, pq):
        _key_bone(arm_o, "Hull", 0, Vector((0, 0, 0)), (0, 0, 0), pq)
        _key_bone(arm_o, "Turret", 0, Vector((0, 0, 0)), (0, 0, 0), pq)
        _key_bone(arm_o, "Barrel", 0, Vector((0, 0, 0)), (0, 0, 0), pq)
        _key_bone(arm_o, "Hull", fend, Vector((0, 0, -0.10)), (0.08, 0.12, 0), pq)
        _key_bone(arm_o, "Turret", fend, Vector((0, 0, -0.08)), (0.14, -0.16, 0.35), pq)
        _key_bone(arm_o, "Barrel", fend, Vector((0, 0.12, 0)), (0.28, 0, 0), pq)

    _push_armature_clip(arm, "Idle", anim_idle, 24)
    _push_armature_clip(arm, "Walk", anim_move, 16)
    _push_armature_clip(arm, "Run", anim_move, 12)
    _push_armature_clip(arm, "Attack", anim_attack, 18)
    _push_armature_clip(arm, "Death", anim_death, 24)

    arm.animation_data.nla_tracks["Idle"].is_solo = True
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()
    render_studio_icon(all_meshes, ICONS_DIR / "unit_tank.png", yaw_deg=34.0, pitch_deg=18.0, size=160, zoom=1.08)
    arm.animation_data.nla_tracks["Idle"].is_solo = False

    prepare_materials_for_glb(all_mats)
    out_path = MODELS_DIR / "unit_tank.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=88,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_anim_slide_to_zero=True,
        export_optimize_animation_size=False,
    )
    post_patch_glb_materials(out_path)
    print(f"OK unit unit_tank.glb ({out_path.stat().st_size // 1024} KB)")


def export_authored_starship(kind: str):
    """Export unit_starfighter.glb or unit_dreadnought.glb: rigged PBR aerospace ships facing +Z in glTF (-Y in Blender)."""
    reset_scene()
    tx = ensure_authored_textures()
    mat_hull = build_pbr_material(
        f"{kind}_Hull",
        tx["starfighter_hull"]["base"],
        norm_path=tx["starfighter_hull"]["norm"],
        spec_path=tx["starfighter_hull"]["rough"],
        spec_is_roughness=True,
        player_color=True,
        metallic_default=0.78,
    )
    mat_dark = build_pbr_material(
        f"{kind}_Carbon",
        tx["gunmetal"]["base"],
        norm_path=tx["gunmetal"]["norm"],
        spec_path=tx["gunmetal"]["rough"],
        spec_is_roughness=True,
        player_color=False,
        metallic_default=0.82,
    )
    mat_glow = build_pbr_material(
        f"{kind}_IonGlow",
        tx["starfighter_hull"]["base"],
        player_color=False,
        roughness_default=0.15,
        emissive_color=(0.12, 0.90, 1.0, 1.0),
        emissive_strength=3.8,
    )

    arm_data = bpy.data.armatures.new(f"{kind}Arm")
    arm = bpy.data.objects.new(f"{kind}Arm", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    b_hull = arm_data.edit_bones.new("Hull")
    b_hull.head = (0, 0, 0)
    b_hull.tail = (0, -1.0, 0)
    b_cannons = arm_data.edit_bones.new("Cannons")
    b_cannons.head = (0, -0.5, 0)
    b_cannons.tail = (0, -1.5, 0)
    b_cannons.parent = b_hull
    bpy.ops.object.mode_set(mode="OBJECT")

    def skin_to(obj, bone_name):
        vg = obj.vertex_groups.new(name=bone_name)
        vg.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")
        obj.parent = arm
        obj.matrix_parent_inverse = Matrix.Identity(4)
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm

    all_meshes = []
    all_mats = [mat_hull, mat_dark, mat_glow]

    if kind == "starfighter":
        out_glb = "unit_starfighter.glb"
        out_icon = "unit_starfighter.png"
        # Sleek swept-wing sci-fi interceptor (~3.8m wingspan, ~3.4m long, facing -Y)
        bm_h = bmesh.new()
        _add_beveled_box(bm_h, (0.0, -0.15, 0.85), (0.68, 2.45, 0.42), bevel=0.06)     # Fuselage
        _add_cyl(bm_h, (0.0, -1.75, 0.82), 0.24, 0.06, 0.95, segs=10, rot_euler=(math.pi / 2, 0.0, 0.0))  # Armored nose
        # Swept delta wings (left -X, right +X)
        _add_beveled_box(bm_h, (-1.15, 0.25, 0.82), (1.85, 0.92, 0.11), bevel=0.03, rot_euler=(0.0, 0.0, 0.35))
        _add_beveled_box(bm_h, (1.15, 0.25, 0.82), (1.85, 0.92, 0.11), bevel=0.03, rot_euler=(0.0, 0.0, -0.35))
        # Twin vertical tail stabilizers
        _add_beveled_box(bm_h, (-0.44, 0.85, 1.18), (0.08, 0.65, 0.56), bevel=0.02, rot_euler=(0.0, -0.22, 0.0))
        _add_beveled_box(bm_h, (0.44, 0.85, 1.18), (0.08, 0.65, 0.56), bevel=0.02, rot_euler=(0.0, 0.22, 0.0))
        _box_uv_project(bm_h, 0.3)

        # Player-color wing stripes
        bm_hp = bmesh.new()
        _add_beveled_box(bm_hp, (-1.20, 0.22, 0.88), (1.35, 0.32, 0.04), bevel=0.01, rot_euler=(0.0, 0.0, 0.35))
        _add_beveled_box(bm_hp, (1.20, 0.22, 0.88), (1.35, 0.32, 0.04), bevel=0.01, rot_euler=(0.0, 0.0, -0.35))
        _box_uv_project(bm_hp, 0.3, player_band=True)

        hull_o = _bm_to_obj(bm_h, "SF_Hull", mat_hull)
        stripe_o = _bm_to_obj(bm_hp, "SF_Stripe", mat_hull)
        bpy.ops.object.select_all(action="DESELECT")
        hull_o.select_set(True)
        stripe_o.select_set(True)
        bpy.context.view_layer.objects.active = hull_o
        bpy.ops.object.join()
        skin_to(hull_o, "Hull")
        all_meshes.append(hull_o)

        # Tinted cockpit canopy + twin thruster housings
        bm_d = bmesh.new()
        _add_beveled_box(bm_d, (0.0, -0.62, 1.08), (0.44, 0.96, 0.28), bevel=0.06)
        _add_cyl(bm_d, (-0.28, 1.05, 0.85), 0.17, 0.14, 0.48, segs=10, rot_euler=(math.pi / 2, 0.0, 0.0))
        _add_cyl(bm_d, (0.28, 1.05, 0.85), 0.17, 0.14, 0.48, segs=10, rot_euler=(math.pi / 2, 0.0, 0.0))
        _box_uv_project(bm_d, 0.4)
        dark_o = _bm_to_obj(bm_d, "SF_CanopyAndPods", mat_dark)
        skin_to(dark_o, "Hull")
        all_meshes.append(dark_o)

        # Twin glowing cyan ion thrusters + wing laser cannons (on Cannons bone for recoil!)
        bm_c = bmesh.new()
        _add_cyl(bm_c, (-1.35, -0.35, 0.78), 0.06, 0.04, 1.15, segs=8, rot_euler=(math.pi / 2, 0.0, 0.0))
        _add_cyl(bm_c, (1.35, -0.35, 0.78), 0.06, 0.04, 1.15, segs=8, rot_euler=(math.pi / 2, 0.0, 0.0))
        _box_uv_project(bm_c, 0.5)
        can_o = _bm_to_obj(bm_c, "SF_Cannons", mat_dark)
        skin_to(can_o, "Cannons")
        all_meshes.append(can_o)

        bm_g = bmesh.new()
        _add_cyl(bm_g, (-0.28, 1.32, 0.85), 0.13, 0.08, 0.10, segs=10, rot_euler=(math.pi / 2, 0.0, 0.0))
        _add_cyl(bm_g, (0.28, 1.32, 0.85), 0.13, 0.08, 0.10, segs=10, rot_euler=(math.pi / 2, 0.0, 0.0))
        _add_cyl(bm_g, (-1.35, -0.96, 0.78), 0.035, 0.015, 0.14, segs=8, rot_euler=(math.pi / 2, 0.0, 0.0))
        _add_cyl(bm_g, (1.35, -0.96, 0.78), 0.035, 0.015, 0.14, segs=8, rot_euler=(math.pi / 2, 0.0, 0.0))
        _box_uv_project(bm_g, 0.5)
        glow_o = _bm_to_obj(bm_g, "SF_IonGlow", mat_glow)
        skin_to(glow_o, "Hull")
        all_meshes.append(glow_o)
    else:
        out_glb = "unit_dreadnought.glb"
        out_icon = "unit_dreadnought.png"
        # Capital Starship (~7.5m long, ~4.0m wide, twin forward prongs, command bridge, central orbital core, triple thrusters)
        bm_h = bmesh.new()
        _add_beveled_box(bm_h, (0.0, 0.8, 1.25), (2.75, 4.4, 0.95), bevel=0.10)        # Rear/mid heavy hull
        _add_beveled_box(bm_h, (-0.95, -2.1, 1.22), (0.88, 3.1, 0.68), bevel=0.08)      # Forward prong L
        _add_beveled_box(bm_h, (0.95, -2.1, 1.22), (0.88, 3.1, 0.68), bevel=0.08)       # Forward prong R
        _add_beveled_box(bm_h, (-1.72, 0.6, 1.20), (0.82, 2.8, 0.42), bevel=0.06)       # Side armor wing L
        _add_beveled_box(bm_h, (1.72, 0.6, 1.20), (0.82, 2.8, 0.42), bevel=0.06)        # Side armor wing R
        _add_beveled_box(bm_h, (0.0, 1.35, 2.05), (1.35, 1.65, 0.78), bevel=0.08)       # Elevated command bridge
        _box_uv_project(bm_h, 0.20)

        bm_hp = bmesh.new()
        _add_beveled_box(bm_hp, (-0.95, -2.1, 1.58), (0.45, 2.2, 0.08), bevel=0.02)
        _add_beveled_box(bm_hp, (0.95, -2.1, 1.58), (0.45, 2.2, 0.08), bevel=0.02)
        _add_beveled_box(bm_hp, (0.0, 1.35, 2.46), (0.95, 1.15, 0.08), bevel=0.02)
        _box_uv_project(bm_hp, 0.22, player_band=True)

        hull_o = _bm_to_obj(bm_h, "DN_Hull", mat_hull)
        stripe_o = _bm_to_obj(bm_hp, "DN_Stripe", mat_hull)
        bpy.ops.object.select_all(action="DESELECT")
        hull_o.select_set(True)
        stripe_o.select_set(True)
        bpy.context.view_layer.objects.active = hull_o
        bpy.ops.object.join()
        skin_to(hull_o, "Hull")
        all_meshes.append(hull_o)

        bm_d = bmesh.new()
        _add_beveled_box(bm_d, (0.0, 1.0, 2.15), (1.42, 0.45, 0.34), bevel=0.04)  # Bridge viewport
        for tx_pos in (-0.85, 0.0, 0.85):
            _add_cyl(bm_d, (tx_pos, 3.15, 1.25), 0.36, 0.30, 0.65, segs=12, rot_euler=(math.pi / 2, 0.0, 0.0))
        _box_uv_project(bm_d, 0.3)
        dark_o = _bm_to_obj(bm_d, "DN_ThrustersAndBridge", mat_dark)
        skin_to(dark_o, "Hull")
        all_meshes.append(dark_o)

        bm_c = bmesh.new()
        # Broadside cannons + orbital emitter rails
        _add_cyl(bm_c, (-0.58, -1.8, 1.22), 0.08, 0.06, 2.2, segs=8, rot_euler=(math.pi / 2, 0.0, 0.0))
        _add_cyl(bm_c, (0.58, -1.8, 1.22), 0.08, 0.06, 2.2, segs=8, rot_euler=(math.pi / 2, 0.0, 0.0))
        _box_uv_project(bm_c, 0.4)
        can_o = _bm_to_obj(bm_c, "DN_OrbitalRails", mat_dark)
        skin_to(can_o, "Cannons")
        all_meshes.append(can_o)

        bm_g = bmesh.new()
        # Central glowing orbital plasma core between the prongs + triple ion thruster glow
        bmesh.ops.create_icosphere(bm_g, subdivisions=2, radius=0.42, matrix=Matrix.Translation((0.0, -1.55, 1.22)))
        for tx_pos in (-0.85, 0.0, 0.85):
            _add_cyl(bm_g, (tx_pos, 3.48, 1.25), 0.28, 0.16, 0.14, segs=12, rot_euler=(math.pi / 2, 0.0, 0.0))
        _box_uv_project(bm_g, 0.4)
        glow_o = _bm_to_obj(bm_g, "DN_PlasmaCore", mat_glow)
        skin_to(glow_o, "Hull")
        all_meshes.append(glow_o)

    bpy.context.scene.render.fps = ANIM_FPS

    def anim_idle(arm_o, fend, pq):
        for i in range(5):
            f = (i / 4) * fend
            dz = math.sin(i * math.pi * 0.5) * 0.12
            _key_bone(arm_o, "Hull", f, Vector((0, 0, dz)), (0, 0, 0), pq)
            _key_bone(arm_o, "Cannons", f, Vector((0, 0, 0)), (0, 0, 0), pq)

    def anim_move(arm_o, fend, pq):
        for i in range(5):
            f = (i / 4) * fend
            roll = math.sin(i * math.pi * 0.5) * 0.09
            dz = math.sin(i * math.pi * 0.5) * 0.08
            _key_bone(arm_o, "Hull", f, Vector((0, 0, dz)), (-0.08, roll, 0), pq)
            _key_bone(arm_o, "Cannons", f, Vector((0, 0, 0)), (0, 0, 0), pq)

    def anim_attack(arm_o, fend, pq):
        _key_bone(arm_o, "Hull", 0, Vector((0, 0, 0)), (0, 0, 0), pq)
        _key_bone(arm_o, "Cannons", 0, Vector((0, 0, 0)), (0, 0, 0), pq)
        _key_bone(arm_o, "Hull", 4, Vector((0, 0.06, 0.05)), (0.04, 0, 0), pq)
        _key_bone(arm_o, "Cannons", 4, Vector((0, 0.24, 0)), (0, 0, 0), pq)
        _key_bone(arm_o, "Hull", fend, Vector((0, 0, 0)), (0, 0, 0), pq)
        _key_bone(arm_o, "Cannons", fend, Vector((0, 0, 0)), (0, 0, 0), pq)

    def anim_death(arm_o, fend, pq):
        _key_bone(arm_o, "Hull", 0, Vector((0, 0, 0)), (0, 0, 0), pq)
        _key_bone(arm_o, "Cannons", 0, Vector((0, 0, 0)), (0, 0, 0), pq)
        _key_bone(arm_o, "Hull", fend // 2, Vector((0, 0, -0.35)), (0.25, 1.2, 0.4), pq)
        _key_bone(arm_o, "Hull", fend, Vector((0, 0, -0.85)), (0.55, 2.4, 0.9), pq)
        _key_bone(arm_o, "Cannons", fend, Vector((0, 0, 0)), (0, 0, 0), pq)

    _push_armature_clip(arm, "Idle", anim_idle, 24)
    _push_armature_clip(arm, "Walk", anim_move, 20)
    _push_armature_clip(arm, "Run", anim_move, 16)
    _push_armature_clip(arm, "Attack", anim_attack, 16)
    _push_armature_clip(arm, "Death", anim_death, 28)

    arm.animation_data.nla_tracks["Idle"].is_solo = True
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()
    render_studio_icon(all_meshes, ICONS_DIR / out_icon, yaw_deg=38.0, pitch_deg=22.0, size=160, zoom=1.10)
    arm.animation_data.nla_tracks["Idle"].is_solo = False

    prepare_materials_for_glb(all_mats)
    out_path = MODELS_DIR / out_glb
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=88,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_anim_slide_to_zero=True,
        export_optimize_animation_size=False,
    )
    post_patch_glb_materials(out_path)
    print(f"OK unit {out_glb} ({out_path.stat().st_size // 1024} KB)")


def build_all_units(manifest: dict):
    u = manifest["units"]
    tx = ensure_authored_textures()

    # 1. Villager (with 8 switchable named Tool/Carry props + all 12 distinct clips)
    vil = u["villager"]["male_skeletal"]
    va = vil["animations"]
    vp = vil["props"]
    export_biped_unit(
        "unit_villager.glb",
        "unit_villager.png",
        ("0ad", vil["mesh"]["path"]),
        {"base": ("0ad", vil["textures"]["baseTex_celt"]["path"])},
        props=[
            {"bones": ["prop-head"], "meshes": [("0ad", vp["head"]["mesh"]["path"])], "base": ("0ad", vp["head"]["baseTex"]["path"]), "player_color": False},
            {"prop_name": "Tool_Axe", "bones": ["prop-weapon_L"], "meshes": [("0ad", vp["axe"]["mesh"]["path"])], "base": ("0ad", vp["axe"]["baseTex"]["path"]), "player_color": False},
            {"prop_name": "Tool_Pick", "bones": ["prop-weapon_R"], "meshes": [("0ad", vp["pick"]["mesh"]["path"])], "base": ("0ad", vp["pick"]["baseTex"]["path"]), "player_color": False},
            {"prop_name": "Tool_Hammer", "bones": ["prop-weapon_R"], "meshes": [("0ad", vp["hammer"]["mesh"]["path"])], "base": ("0ad", vp["hammer"]["baseTex"]["path"]), "player_color": False},
            {"prop_name": "Tool_Hoe", "bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/tool_hoe.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False},
            {"prop_name": "Tool_Knife", "bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/weapons/dagger_01.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False},
            {"prop_name": "Carry_Wood", "bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/shuttle_wood.dae")], "base": ("0ad", "art/textures/skins/props/wood_e.png"), "player_color": False},
        ],
        authored_props=[
            {"prop_name": "Carry_Ore", "bones": ["prop-weapon_R"], "builder": _build_carry_ore_prop},
            {"prop_name": "Carry_Grain", "bones": ["prop-back"], "builder": _build_carry_grain_prop},
        ],
        icon_only_props={"Tool_Axe"},
        anims=[
            ("Idle", ("0ad", va["idle"]["path"]), 1.0),
            ("Walk", ("0ad", va["walk"]["path"]), 1.0),
            ("Run", ("0ad", va["walk"]["path"]), 1.45),
            ("Chop", ("0ad", va["gather_wood"]["path"]), 1.0),
            ("Mine", ("0ad", va["gather_mine"]["path"]), 1.0),
            ("Farm", ("0ad", va["farming"]["path"]), 1.0),
            ("Forage", ("0ad", "art/animation/biped/gatherer/gather_berries.dae"), 1.0),
            ("Butcher", ("0ad", "art/animation/biped/gatherer/gather_meat.dae"), 1.0),
            ("Build", ("0ad", va["build"]["path"]), 1.0),
            ("Carry", ("0ad", va["carry_wood"]["path"]), 1.0),
            ("Attack", ("0ad", "art/animation/biped/infantry/swordsman/attack_melee_shield_01.dae"), 1.0),
            ("Death", ("0ad", va["death"]["path"]), 1.0),
        ],
    )

    # 2. Swordsman (with Attack2!)
    sw = u["swordsman"]
    swa = sw["animations"]
    swp = sw["props"]
    export_biped_unit(
        "unit_swordsman.glb",
        "unit_swordsman.png",
        ("0ad", sw["mesh"]["path"]),
        {"base": ("millenniumad", sw["textures"]["baseTex_anglo"]["path"])},
        props=[
            {"bones": ["prop-head"], "meshes": [("0ad", swp["head"]["mesh"]["path"])], "base": ("0ad", swp["head"]["baseTex"]["path"]), "player_color": False},
            {"bones": ["prop-helmet"], "meshes": [("millenniumad", swp["helmet_anglo"]["mesh"]["path"])], "base": ("millenniumad", swp["helmet_anglo"]["baseTex"]["path"]), "norm": ("millenniumad", swp["helmet_anglo"]["normTex"]["path"]), "player_color": False},
            {"bones": ["prop-shield"], "meshes": [("millenniumad", swp["shield_anglo"]["mesh"]["path"])], "base": ("millenniumad", swp["shield_anglo"]["baseTex"]["path"]), "player_color": True},
            {"bones": ["prop-weapon_R"], "meshes": [("millenniumad", swp["weapon_anglo"]["mesh"]["path"])], "base": ("millenniumad", swp["weapon_anglo"]["baseTex"]["path"]), "norm": ("millenniumad", swp["weapon_anglo"]["normTex"]["path"]), "player_color": False},
        ],
        anims=[
            ("Idle", ("0ad", swa["idle"]["path"]), 1.0),
            ("Walk", ("0ad", swa["walk"]["path"]), 1.0),
            ("Run", ("0ad", swa["run"]["path"]), 1.0),
            ("Attack", ("0ad", swa["attack_melee"]["path"]), 1.0),
            ("Attack2", ("0ad", "art/animation/biped/infantry/swordsman/attack_melee_shield_02.dae"), 1.0),
            ("Death", ("0ad", swa["death"]["path"]), 1.0),
        ],
    )

    # 3. Spearman (with Attack2!)
    sp = u["spearman"]
    spa = sp["animations"]
    spp = sp["props"]
    export_biped_unit(
        "unit_spearman.glb",
        "unit_spearman.png",
        ("0ad", sp["mesh"]["path"]),
        {"base": ("millenniumad", sp["textures"]["baseTex_anglo"]["path"])},
        props=[
            {"bones": ["prop-head"], "meshes": [("0ad", spp["head"]["mesh"]["path"])], "base": ("0ad", spp["head"]["baseTex"]["path"]), "player_color": False},
            {"bones": ["prop-helmet"], "meshes": [("millenniumad", spp["helmet"]["mesh"]["path"])], "base": ("millenniumad", spp["helmet"]["baseTex"]["path"]), "norm": ("millenniumad", spp["helmet"]["normTex"]["path"]), "player_color": False},
            {"bones": ["prop-shield"], "meshes": [("millenniumad", spp["shield_anglo"]["mesh"]["path"])], "base": ("millenniumad", spp["shield_anglo"]["baseTex"]["path"]), "player_color": True},
            {"bones": ["prop-weapon_R"], "meshes": [("millenniumad", spp["weapon_anglo"]["mesh"]["path"])], "base": ("0ad", spp["weapon_anglo"]["baseTex"]["path"]), "player_color": False},
        ],
        anims=[
            ("Idle", ("0ad", spa["idle"]["path"]), 1.0),
            ("Walk", ("0ad", spa["walk"]["path"]), 1.0),
            ("Run", ("0ad", spa["run"]["path"]), 1.0),
            ("Attack", ("0ad", spa["attack_melee_spear_01"]["path"]), 1.0),
            ("Attack2", ("0ad", "art/animation/biped/infantry/spearman/attack_melee_smallshield.dae"), 1.0),
            ("Death", ("0ad", spa["death"]["path"]), 1.0),
        ],
    )

    # 4. Archer
    ar = u["archer"]
    ara = ar["animations"]
    arp = ar["props"]
    export_biped_unit(
        "unit_archer.glb",
        "unit_archer.png",
        ("0ad", ar["mesh"]["path"]),
        {"base": ("millenniumad", ar["textures"]["baseTex_basic"]["path"])},
        props=[
            {"bones": ["prop-head"], "meshes": [("0ad", arp["head"]["mesh"]["path"])], "base": ("0ad", arp["head"]["baseTex"]["path"]), "player_color": False},
            {"bones": ["prop-helmet"], "meshes": [("millenniumad", arp["cap_rus"]["mesh"]["path"])], "base": ("millenniumad", arp["cap_rus"]["baseTex"]["path"]), "player_color": True},
            {"bones": ["prop-weapon_bow"], "meshes": [("0ad", arp["bow"]["mesh"]["path"])], "base": ("0ad", arp["bow"]["baseTex"]["path"]), "player_color": False},
            {"bones": ["prop-back"], "meshes": [("0ad", arp["quiver_back"]["mesh"]["path"])], "base": ("0ad", arp["quiver_back"]["baseTex"]["path"]), "player_color": False},
        ],
        anims=[
            ("Idle", ("0ad", ara["idle"]["path"]), 1.0),
            ("Walk", ("0ad", ara["walk_relax"]["path"]), 1.0),
            ("Run", ("0ad", ara["run"]["path"]), 1.0),
            ("Attack", ("0ad", ara["attack_ranged"]["path"]), 1.0),
            ("Death", ("0ad", ara["death"]["path"]), 1.0),
        ],
    )

    # 5. Knight (Horse + Rider)
    export_mounted_knight(manifest)

    # 6. Hero (Anglo Offa, with Attack2!)
    hr = u["hero"]["anglo_offa"]
    hra = hr["animations"]
    hrp = hr["props"]
    export_biped_unit(
        "unit_hero.glb",
        "unit_hero.png",
        ("0ad", hr["mesh"]["path"]),
        {"base": ("millenniumad", hr["textures"]["baseTex"]["path"])},
        props=[
            {"bones": ["prop-head"], "meshes": [("0ad", hrp["head"]["mesh"]["path"])], "base": ("0ad", hrp["head"]["baseTex"]["path"]), "player_color": False},
            {"bones": ["prop-helmet"], "meshes": [("millenniumad", hrp["crown"]["mesh"]["path"])], "base": ("millenniumad", hrp["crown"]["baseTex"]["path"]), "norm": ("millenniumad", hrp["crown"]["normTex"]["path"]), "player_color": False},
            {"bones": ["prop-shield"], "meshes": [("millenniumad", hrp["shield"]["mesh"]["path"])], "base": ("millenniumad", hrp["shield"]["baseTex"]["path"]), "player_color": True},
            {"bones": ["prop-weapon_R"], "meshes": [("millenniumad", hrp["sword"]["mesh"]["path"])], "base": ("0ad", hrp["sword"]["baseTex"]["path"]), "player_color": False},
        ],
        anims=[
            ("Idle", ("0ad", hra["idle"]["path"]), 1.0),
            ("Walk", ("0ad", hra["walk"]["path"]), 1.0),
            ("Run", ("0ad", hra["run"]["path"]), 1.0),
            ("Attack", ("0ad", hra["attack_melee"]["path"]), 1.0),
            ("Attack2", ("0ad", "art/animation/biped/infantry/swordsman/attack_melee_shield_02.dae"), 1.0),
            ("Death", ("0ad", hra["death"]["path"]), 1.0),
        ],
    )

    # 7. Trebuchet
    export_trebuchet(manifest)

    # --- MILLENNIUM II: MODERN INFANTRY & ARMOR ---
    xbow_anims = [
        ("Idle", ("0ad", "art/animation/biped/infantry/crossbowman/idle_ready.dae"), 1.0),
        ("Walk", ("0ad", "art/animation/biped/infantry/crossbowman/jog_ready.dae"), 1.0),
        ("Run", ("0ad", "art/animation/biped/infantry/crossbowman/run_ready.dae"), 1.0),
        ("Attack", ("0ad", "art/animation/biped/infantry/crossbowman/attack_ranged.dae"), 1.0),
        ("Death", ("0ad", "art/animation/biped/infantry/death_a.dae"), 1.0),
    ]
    soldier_body = ("0ad", "art/meshes/skeletal/new/m_tunic_long.dae")
    soldier_tex = {"base": tx["modern_soldier"]["base"]}
    head_prop = {"bones": ["prop-head"], "meshes": [("0ad", "art/meshes/props/new/head_longhair.dae")], "base": ("0ad", "art/textures/skins/props/head/celt_a.dds"), "player_color": False}

    # 8. Rifleman
    export_biped_unit(
        "unit_rifleman.glb",
        "unit_rifleman.png",
        soldier_body,
        soldier_tex,
        props=[head_prop],
        authored_props=[
            {"prop_name": "M1_Helmet", "bones": ["prop-helmet"], "builder": _build_m1_helmet},
            {"prop_name": "Assault_Rifle", "bones": ["prop-weapon_R"], "builder": _build_assault_rifle},
        ],
        anims=xbow_anims,
    )

    # 9. Machine Gunner
    export_biped_unit(
        "unit_machinegunner.glb",
        "unit_machinegunner.png",
        soldier_body,
        soldier_tex,
        props=[head_prop],
        authored_props=[
            {"prop_name": "M1_Helmet", "bones": ["prop-helmet"], "builder": _build_m1_helmet},
            {"prop_name": "Ammo_Backpack", "bones": ["prop-back"], "builder": _build_ammo_backpack},
            {"prop_name": "Heavy_MG", "bones": ["prop-weapon_R"], "builder": _build_heavy_mg},
        ],
        anims=xbow_anims,
    )

    # 10. Bazooka Trooper
    export_biped_unit(
        "unit_bazooka.glb",
        "unit_bazooka.png",
        soldier_body,
        soldier_tex,
        props=[head_prop],
        authored_props=[
            {"prop_name": "M1_Helmet", "bones": ["prop-helmet"], "builder": _build_m1_helmet},
            {"prop_name": "Bazooka_Launcher", "bones": ["prop-weapon_R"], "builder": _build_bazooka},
        ],
        anims=xbow_anims,
    )

    # 11. Mortar Team
    export_biped_unit(
        "unit_mortar.glb",
        "unit_mortar.png",
        soldier_body,
        soldier_tex,
        props=[head_prop],
        authored_props=[
            {"prop_name": "M1_Helmet", "bones": ["prop-helmet"], "builder": _build_m1_helmet},
            {"prop_name": "Mortar_Crate", "bones": ["prop-back"], "builder": _build_mortar_ammo_crate},
            {"prop_name": "Mortar_Tube", "bones": ["prop-weapon_R"], "builder": _build_mortar_rig},
        ],
        anims=xbow_anims,
    )

    # 12. Battle Tank (multi-bone Hull/Turret/Barrel rig)
    export_authored_tank()

    # --- MILLENNIUM III: FUTURE INFANTRY, ALIEN & AEROFLOT SHIPS ---
    # 13. Exo-Trooper
    export_biped_unit(
        "unit_exotrooper.glb",
        "unit_exotrooper.png",
        soldier_body,
        {"base": tx["exotrooper"]["base"]},
        props=[head_prop],
        authored_props=[
            {"prop_name": "Exo_Helmet", "bones": ["prop-helmet"], "builder": _build_exo_helmet},
            {"prop_name": "Exo_ThrusterPack", "bones": ["prop-back"], "builder": _build_thruster_pack},
            {"prop_name": "Plasma_Rifle", "bones": ["prop-weapon_R"], "builder": _build_plasma_rifle},
        ],
        anims=xbow_anims,
    )

    # 14. Alien Xeno Guardian (tall/slender 1.12 height)
    export_biped_unit(
        "unit_alien.glb",
        "unit_alien.png",
        soldier_body,
        {"base": tx["alien_bio"]["base"]},
        props=[],
        authored_props=[
            {"prop_name": "Alien_Head", "bones": ["prop-head"], "builder": _build_alien_head},
            {"prop_name": "Energy_Staff", "bones": ["prop-weapon_R"], "builder": _build_energy_staff},
        ],
        anims=xbow_anims,
        scale_factor=(UNIT_TO_METERS * 0.94, UNIT_TO_METERS * 0.94, UNIT_TO_METERS * 1.12),
    )

    # 15 & 16. Starfighter & Star Dreadnought
    export_authored_starship("starfighter")
    export_authored_starship("dreadnought")


# ---------------------------------------------------------------------------
# 3. Nature, Resources & Wildlife Export
# ---------------------------------------------------------------------------

def export_static_nature(
    out_glb_name: str,
    parts: list[dict],
    scale_factor: float = 0.45,
    ground_skirt: float | None = None,
):
    reset_scene()
    all_meshes = []
    foliage_names = set()

    for idx, part in enumerate(parts):
        before = set(bpy.data.objects.keys())
        import_dae_raw_units(raw_dae(*part["mesh"]))
        after = set(bpy.data.objects.keys())
        new_objs = [bpy.data.objects[k] for k in (after - before)]
        p_meshes = [o for o in new_objs if o.type == "MESH"]
        if p_meshes:
            bpy.ops.object.select_all(action="DESELECT")
            for pm in p_meshes:
                pm.select_set(True)
            bpy.context.view_layer.objects.active = p_meshes[0]
            bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
        for o in new_objs:
            if o.type != "MESH":
                bpy.data.objects.remove(o, do_unlink=True)

        mname = f"{out_glb_name}_Mat_{idx}"
        if part.get("foliage"):
            foliage_names.add(mname)
        mat = build_pbr_material(
            name=mname,
            base_path=opt_tex(*part["base"]),
            norm_path=opt_tex(*part["norm"]) if part.get("norm") else None,
            spec_path=opt_tex(*part["spec"]) if part.get("spec") else None,
            player_color=False,
            foliage_cutout=part.get("foliage", False),
            roughness_default=part.get("roughness", 0.85),
            metallic_default=part.get("metallic", 0.0),
        )
        for m in p_meshes:
            m.data.materials.clear()
            m.data.materials.append(mat)
        all_meshes.extend(p_meshes)

    for m in all_meshes:
        m.scale *= scale_factor
        m.location *= scale_factor
    bpy.context.view_layer.update()
    if ground_skirt is not None:
        mins, _ = compute_scene_bounds(all_meshes)
        dz = -mins.z - ground_skirt
        for m in all_meshes:
            m.location.z += dz
        bpy.context.view_layer.update()
    bpy.ops.object.select_all(action="DESELECT")
    for m in all_meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = all_meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    out_path = MODELS_DIR / out_glb_name
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_keep_originals=False,
        export_image_format="WEBP",
        export_image_quality=88,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_animations=False,
    )
    post_patch_glb_materials(out_path, foliage_names=foliage_names)
    print(f"OK nature {out_glb_name} ({out_path.stat().st_size // 1024} KB)")


def export_animated_animal(
    out_glb_name: str,
    mesh_pair: tuple[str, str],
    base_tex: tuple[str, str],
    props: list[dict],
    anims: list[tuple[str, tuple[str, str], float]],
    scale_factor: float,
    yaw_rot: float = 0.0,
    skip_nonroot_location: bool = False,
):
    reset_scene()
    dae_path = raw_dae(*mesh_pair)
    import_dae_raw_units(dae_path)

    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    body_mesh = [o for o in bpy.data.objects if o.type == "MESH"][0]
    bpy.ops.object.select_all(action="DESELECT")
    body_mesh.select_set(True)
    bpy.context.view_layer.objects.active = body_mesh
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    body_mesh.parent = arm
    body_mesh.matrix_parent_inverse = Matrix.Identity(4)
    for o in list(bpy.data.objects):
        if o.type == "EMPTY":
            bpy.data.objects.remove(o, do_unlink=True)

    mat = build_pbr_material(f"{out_glb_name}_Mat", opt_tex(*base_tex), player_color=False)
    body_mesh.data.materials.clear()
    body_mesh.data.materials.append(mat)

    rest_dae_nodes = parse_dae_hierarchy(dae_path)
    joint_world = build_joint_world_map(rest_dae_nodes, arm)
    for idx, p in enumerate(props):
        pmat = build_pbr_material(f"{out_glb_name}_Prop_{idx}", opt_tex(*p["base"]), player_color=False)
        if p.get("skin_bone"):
            before = set(bpy.data.objects.keys())
            import_dae_raw_units(raw_dae(*p["mesh"]))
            after = set(bpy.data.objects.keys())
            new_objs = [bpy.data.objects[k] for k in (after - before)]
            pmeshes = [o for o in new_objs if o.type == "MESH"]
            if pmeshes:
                bpy.ops.object.select_all(action="DESELECT")
                for pm in pmeshes:
                    pm.select_set(True)
                bpy.context.view_layer.objects.active = pmeshes[0]
                bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
                bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            for o in new_objs:
                if o.type != "MESH":
                    bpy.data.objects.remove(o, do_unlink=True)
            xf = p.get("skin_transform", Matrix.Identity(4))
            for pm in pmeshes:
                if p.get("prop_name"):
                    pm.name = p["prop_name"]
                pm.data.materials.clear()
                pm.data.materials.append(pmat)
                pm.data.transform(xf)
                vg = pm.vertex_groups.new(name=p["skin_bone"])
                vg.add([v.index for v in pm.data.vertices], 1.0, "REPLACE")
                pm.parent = arm
                pm.matrix_parent_inverse = Matrix.Identity(4)
                mod = pm.modifiers.new(name="Armature", type="ARMATURE")
                mod.object = arm
        else:
            attach_prop_to_bone(
                arm,
                joint_world,
                raw_dae(*p["mesh"]),
                p["bones"],
                pmat,
                prop_name=p.get("prop_name"),
                local_offset=p.get("local_offset"),
            )

    arm.scale = (scale_factor, scale_factor, scale_factor)
    if yaw_rot != 0.0:
        arm.rotation_euler = (0.0, 0.0, yaw_rot)
    bpy.context.view_layer.update()

    bpy.context.scene.render.fps = ANIM_FPS
    for clip_name, anim_pair, speed in anims:
        apply_animation_to_armature(
            arm,
            rest_dae_nodes,
            raw_dae(*anim_pair),
            clip_name,
            speed_mult=speed,
            skip_nonroot_location=skip_nonroot_location,
        )

    out_path = MODELS_DIR / out_glb_name
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_keep_originals=False,
        export_image_format="WEBP",
        export_image_quality=88,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_nla_strips=True,
        export_anim_slide_to_zero=True,
        export_optimize_animation_size=False,
    )
    post_patch_glb_materials(out_path)
    print(f"OK animal {out_glb_name} ({out_path.stat().st_size // 1024} KB)")


def build_all_nature(manifest: dict):
    n = manifest["nature_and_wildlife"]

    oak = n["oak_tree"]["two_part_oak_new"]
    export_static_nature(
        "tree_oak.glb",
        parts=[
            {"mesh": ("0ad", oak["trunk_mesh"]["path"]), "base": ("0ad", oak["trunk_baseTex"]["path"]), "foliage": False},
            {"mesh": ("0ad", oak["canopy_mesh"]["path"]), "base": ("0ad", oak["canopy_baseTex"]["path"]), "foliage": True},
        ],
        scale_factor=0.38,
    )

    pine = n["pine_tree"]["maritime_two_part"]
    export_static_nature(
        "tree_pine.glb",
        parts=[
            {"mesh": ("0ad", pine["trunk_mesh"]["path"]), "base": ("0ad", pine["trunk_baseTex"]["path"]), "foliage": False},
            {"mesh": ("0ad", pine["needles_mesh"]["path"]), "base": ("0ad", pine["needles_baseTex"]["path"]), "foliage": True},
        ],
        scale_factor=0.42,
    )

    bb = n["berry_bush"]
    export_static_nature(
        "res_berry_bush.glb",
        parts=[
            {"mesh": ("0ad", bb["mesh"]["path"]), "base": ("0ad", bb["textures"]["baseTex"]["path"]), "foliage": True},
        ],
        scale_factor=0.25,
    )

    gm = n["gold_mine"]
    export_static_nature(
        "res_gold_mine.glb",
        parts=[
            {
                "mesh": ("0ad", gm["mesh"]["path"]),
                "base": ("0ad", gm["textures"]["baseTex"]["path"]),
                "norm": ("0ad", gm["textures"]["normTex"]["path"]),
                "spec": ("0ad", gm["textures"]["specTex"]["path"]),
                "foliage": False,
                "metallic": 0.35,
                "roughness": 0.45,
            },
        ],
        scale_factor=0.30,
    )

    sm = n["stone_quarry"]
    export_static_nature(
        "res_stone_mine.glb",
        parts=[
            {
                "mesh": ("0ad", sm["mesh"]["path"]),
                "base": ("0ad", sm["textures"]["baseTex"]["path"]),
                "norm": ("0ad", sm["textures"]["normTex"]["path"]),
                "spec": ("0ad", sm["textures"]["specTex"]["path"]),
                "foliage": False,
            },
        ],
        scale_factor=0.25,
    )

    deer = n["deer"]
    antler_xf = Matrix.Translation((0.0, -1.80, 3.85)) @ Euler((0.0, -math.pi / 2, 0.0), "XYZ").to_matrix().to_4x4()
    export_animated_animal(
        "animal_deer.glb",
        ("0ad", deer["mesh"]["path"]),
        ("0ad", deer["textures"]["baseTex"]["path"]),
        props=[
            {
                "prop_name": "Deer_Antlers",
                "skin_bone": "Deer01_Head-node",
                "skin_transform": antler_xf,
                "bones": ["prop-antler-node", "prop-antler", "antler"],
                "mesh": ("0ad", deer["props"]["antlers"]["mesh"]["path"]),
                "base": ("0ad", deer["props"]["antlers"]["baseTex"]["path"]),
            }
        ],
        anims=[
            ("Idle", ("0ad", deer["animations"]["idle"]["path"]), 1.0),
            ("Walk", ("0ad", deer["animations"]["walk"]["path"]), 1.0),
            ("Run", ("0ad", deer["animations"]["run"]["path"]), 1.0),
            ("Death", ("0ad", deer["animations"]["death"]["path"]), 1.0),
        ],
        scale_factor=0.38,
    )

    sheep = n["sheep"]
    export_animated_animal(
        "animal_sheep.glb",
        ("0ad", sheep["mesh"]["path"]),
        ("0ad", sheep["textures"]["baseTex"]["path"]),
        props=[],
        anims=[
            ("Idle", ("0ad", sheep["animations"]["idle"]["path"]), 1.0),
            ("Walk", ("0ad", sheep["animations"]["walk"]["path"]), 1.0),
            ("Run", ("0ad", sheep["animations"]["run"]["path"]), 1.0),
            ("Death", ("0ad", sheep["animations"]["death"]["path"]), 1.0),
        ],
        scale_factor=0.64,
        yaw_rot=math.pi,
    )

    wolf = n["wolf"]
    export_animated_animal(
        "animal_wolf.glb",
        ("0ad", wolf["mesh"]["path"]),
        ("0ad", wolf["textures"]["baseTex"]["path"]),
        props=[],
        anims=[
            ("Idle", ("0ad", wolf["animations"]["idle"]["path"]), 1.0),
            ("Walk", ("0ad", wolf["animations"]["walk"]["path"]), 1.0),
            ("Run", ("0ad", wolf["animations"]["run"]["path"]), 1.0),
            ("Attack", ("0ad", wolf["animations"]["attack_melee"]["path"]), 1.0),
            ("Death", ("0ad", wolf["animations"]["death"]["path"]), 1.0),
        ],
        scale_factor=0.38,
        skip_nonroot_location=True,
    )


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--only", choices=["all", "buildings", "units", "nature"], default="all")
    args, _ = parser.parse_known_args(argv)

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    if args.only in ("all", "buildings"):
        build_all_buildings(manifest)
    if args.only in ("all", "units"):
        build_all_units(manifest)
    if args.only in ("all", "nature"):
        build_all_nature(manifest)
    print("\nALL BLENDER EXPORTS COMPLETE.")


if __name__ == "__main__":
    main()
