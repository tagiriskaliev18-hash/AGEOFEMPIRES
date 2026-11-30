"""Blender 5.3 headless Feudal Japan + Okami asset exporter:
Exports 15 Japanese buildings, 3 world landmark props (Torii gate, Drum bridge, Stone lantern),
10 rigged animated Japanese units, 4 Japanese trees, and 2 Okami wildlife models (Kitsune fox & Amaterasu wolf)
to game/public/assets/models/*.glb and renders 25 Indigo Aizome (#2458a8) EEVEE HUD icons
to game/public/assets/icons/*.png.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import random
import sys

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

import blender_export_all as base

# Override player-color studio tint to Indigo Aizome (#2458a8 in linear RGB)
INDIGO_AIZOME_LINEAR = (0.01764, 0.09759, 0.39157, 1.0)
base.ROYAL_BLUE_LINEAR = INDIGO_AIZOME_LINEAR

REPO_ROOT = base.REPO_ROOT
RAW_CACHE_DIR = base.RAW_CACHE_DIR
OPT_TEX_DIR = base.OPT_TEX_DIR
JP_AUTHORED_TEX_DIR = OPT_TEX_DIR / "authored_jp"
JP_MANIFEST_PATH = Path(
    r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch\japan_asset_manifest.json"
)
MODELS_DIR = base.MODELS_DIR
ICONS_DIR = base.ICONS_DIR

UNIT_TO_METERS = base.UNIT_TO_METERS
ANIM_FPS = base.ANIM_FPS


def jp_tex(name: str) -> Path:
    return JP_AUTHORED_TEX_DIR / name


def _ensure_uvmap(bm: bmesh.types.BMesh):
    return bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")


def _jp_box_uv_project(bm: bmesh.types.BMesh, scale: float = 0.25, player_band: bool = False):
    """Box-project UVs onto the explicit 'UVMap' layer (Blender 5.3 .verify() defaults to 'Float2')."""
    uv_layer = _ensure_uvmap(bm)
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
                v = 0.91 + (abs(v) % 0.07)
            else:
                v = 0.25 + (abs(v) % 0.52)
            loop[uv_layer].uv = (u % 1.0, v)


# Override base._box_uv_project so every sculpted mesh uses "UVMap"
base._box_uv_project = _jp_box_uv_project


def _export_glb_static(out_glb_name: str, foliage_names: set[str] | None = None):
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
    base.post_patch_glb_materials(out_path, foliage_names=foliage_names)
    print(f"OK {out_glb_name} ({out_path.stat().st_size // 1024} KB)")


def _export_glb_animated(out_glb_name: str, merge_nla: bool = False):
    out_path = MODELS_DIR / out_glb_name
    kwargs = dict(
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
    if merge_nla:
        kwargs["export_merge_animation"] = "NLA_TRACK"
        kwargs["export_anim_single_armature"] = False
    bpy.ops.export_scene.gltf(**kwargs)
    base.post_patch_glb_materials(out_path)
    print(f"OK {out_glb_name} ({out_path.stat().st_size // 1024} KB)")


def _make_jp_mats():
    """Reusable Japanese procedural PBR materials."""
    mat_verm = base.build_pbr_material(
        "JP_VermilionLacquer",
        jp_tex("vermilion_lacquer_base.png"),
        norm_path=jp_tex("vermilion_lacquer_norm.png"),
        player_color=False,
        roughness_default=0.30,
        metallic_default=0.06,
    )
    mat_cedar = base.build_pbr_material(
        "JP_DarkCedar",
        jp_tex("dark_cedar_base.png"),
        norm_path=jp_tex("dark_cedar_norm.png"),
        player_color=False,
        roughness_default=0.78,
    )
    mat_stone = base.build_pbr_material(
        "JP_MossyGranite",
        jp_tex("mossy_granite_base.png"),
        norm_path=jp_tex("mossy_granite_norm.png"),
        player_color=False,
        roughness_default=0.88,
    )
    mat_gold = base.build_pbr_material(
        "JP_BurnishedGold",
        jp_tex("burnished_gold_base.png"),
        player_color=False,
        roughness_default=0.24,
        metallic_default=0.88,
    )
    mat_rope = base.build_pbr_material(
        "JP_ShimenawaRope",
        jp_tex("shimenawa_rope_base.png"),
        player_color=False,
        roughness_default=0.92,
    )
    mat_washi = base.build_pbr_material(
        "JP_WashiWhite",
        jp_tex("washi_white_base.png"),
        player_color=False,
        roughness_default=0.85,
    )
    return {
        "verm": mat_verm,
        "cedar": mat_cedar,
        "stone": mat_stone,
        "gold": mat_gold,
        "rope": mat_rope,
        "washi": mat_washi,
    }


def _build_torii_meshes(
    mats: dict,
    height: float = 5.2,
    width: float = 4.6,
    offset: tuple[float, float, float] = (0.0, 0.0, 0.0),
    with_shimenawa: bool = True,
) -> list[bpy.types.Object]:
    """Build a sculpted Myojin Vermilion Torii Gate centered at offset, facing -Y (+Z in glTF)."""
    sx = width / 4.6
    sz = height / 5.2
    ox, oy, oz = offset
    objs = []

    def xform(bm):
        bmesh.ops.scale(bm, vec=(sx, sx, sz), verts=bm.verts)
        bmesh.ops.translate(bm, vec=(ox, oy, oz), verts=bm.verts)

    # 1. Stone pedestals (kamebara)
    bm_st = bmesh.new()
    for px in (-1.52, 1.52):
        base._add_cyl(bm_st, (px, 0.0, 0.28), 0.34, 0.28, 0.56, segs=12)
        base._add_cyl(bm_st, (px, 0.0, 0.58), 0.29, 0.26, 0.12, segs=12)
    base._box_uv_project(bm_st, 0.4)
    xform(bm_st)
    objs.append(base._bm_to_obj(bm_st, "Torii_Pedestals", mats["stone"]))

    # 2. Vermilion columns, nuki lower crossbeam, gakuzuka central strut, lower curved shimaki
    bm_v = bmesh.new()
    for px, tilt in [(-1.50, -0.042), (1.50, 0.042)]:
        base._add_cyl(bm_v, (px * 0.96, 0.0, 2.55), 0.21, 0.18, 4.10, segs=14, rot_euler=(0.0, tilt, 0.0))
    # Lower nuki tie-beam
    base._add_beveled_box(bm_v, (0.0, 0.0, 3.68), (4.45, 0.20, 0.26), bevel=0.03)
    # Central gakuzuka tablet & vertical strut
    base._add_beveled_box(bm_v, (0.0, 0.0, 4.18), (0.34, 0.22, 0.80), bevel=0.03)
    base._add_beveled_box(bm_v, (0.0, -0.14, 4.18), (0.58, 0.08, 0.72), bevel=0.02)
    # Segmented curved shimaki (vermilion lower lintel)
    segs = 14
    for i in range(segs):
        t = (i + 0.5) / segs * 2.0 - 1.0  # -1..+1
        lx = t * 2.65
        lift = 0.34 * (t ** 2)
        ang_y = -math.atan(0.68 * t / 2.65)
        seg_w = (5.40 / segs) * 1.08
        base._add_beveled_box(bm_v, (lx, 0.0, 4.62 + lift), (seg_w, 0.44, 0.22), bevel=0.02, rot_euler=(0.0, ang_y, 0.0))
    base._box_uv_project(bm_v, 0.3)
    xform(bm_v)
    objs.append(base._bm_to_obj(bm_v, "Torii_Vermilion", mats["verm"], smooth=True))

    # 3. Black lacquered kasagi top cap & kusabi wedges
    bm_bk = bmesh.new()
    for i in range(segs):
        t = (i + 0.5) / segs * 2.0 - 1.0
        lx = t * 2.75
        lift = 0.38 * (t ** 2)
        ang_y = -math.atan(0.76 * t / 2.75)
        seg_w = (5.60 / segs) * 1.08
        base._add_beveled_box(bm_bk, (lx, 0.0, 4.82 + lift), (seg_w, 0.54, 0.18), bevel=0.025, rot_euler=(0.0, ang_y, 0.0))
    # Kusabi wedges on nuki beam & pillar bases
    for px in (-1.40, 1.40):
        base._add_beveled_box(bm_bk, (px, 0.0, 3.85), (0.28, 0.28, 0.12), bevel=0.015)
    base._box_uv_project(bm_bk, 0.35)
    xform(bm_bk)
    objs.append(base._bm_to_obj(bm_bk, "Torii_KasagiBlack", mats["cedar"]))

    if with_shimenawa:
        # 4. Hanging braided shimenawa hemp rope
        bm_rp = bmesh.new()
        rsegs = 14
        for i in range(rsegs):
            t = (i + 0.5) / rsegs * 2.0 - 1.0
            rx = t * 1.38
            sag = -0.30 * (1.0 - t * t)
            thick = 0.15 * (1.0 - 0.38 * abs(t))
            ang_y = math.atan(0.60 * t / 1.38)
            base._add_cyl(bm_rp, (rx, -0.18, 3.46 + sag), thick, thick, 0.24, segs=8, rot_euler=(0.0, math.pi / 2 - ang_y, 0.0))
        base._box_uv_project(bm_rp, 0.8)
        xform(bm_rp)
        objs.append(base._bm_to_obj(bm_rp, "Torii_Shimenawa", mats["rope"], smooth=True))

        # 5. Four crisp white zigzag paper shide streamers
        bm_sh = bmesh.new()
        for sx_pos in (-0.88, -0.30, 0.30, 0.88):
            sag = -0.30 * (1.0 - (sx_pos / 1.38) ** 2)
            top_z = 3.38 + sag
            for k, (dx_s, dz_s, rot_y) in enumerate([(0.0, -0.10, 0.28), (0.06, -0.26, -0.30), (0.0, -0.42, 0.28)]):
                base._add_beveled_box(bm_sh, (sx_pos + dx_s, -0.22, top_z + dz_s), (0.11, 0.025, 0.18), bevel=0.004, rot_euler=(0.0, rot_y, 0.0))
        base._box_uv_project(bm_sh, 1.0)
        xform(bm_sh)
        objs.append(base._bm_to_obj(bm_sh, "Torii_Shide", mats["washi"]))

    return objs


# ---------------------------------------------------------------------------
# 1. 15 Japanese Buildings
# ---------------------------------------------------------------------------

def export_jp_farm():
    """Author Flooded Japanese Rice Paddy Terrace (4.8m x 4.8m) with glistening teal water, earthen bunds, emerald rice shoots, and bamboo chute."""
    base.reset_scene()
    mats = _make_jp_mats()
    mat_water = base.build_pbr_material(
        "JP_PaddyWater",
        jp_tex("paddy_water_base.png"),
        norm_path=jp_tex("paddy_water_norm.png"),
        player_color=False,
        roughness_default=0.14,
        metallic_default=0.08,
    )
    mat_rice = base.build_pbr_material(
        "JP_RiceShoots",
        jp_tex("rice_shoots_base.png"),
        player_color=False,
        roughness_default=0.68,
    )
    mat_bamboo = base.build_pbr_material(
        "JP_BambooChute",
        jp_tex("shimenawa_rope_base.png"),
        player_color=False,
        roughness_default=0.58,
    )

    meshes = []

    # 1. Recessed glistening teal-water paddy basin (4.5m x 4.5m)
    bm_w = bmesh.new()
    bmesh.ops.create_grid(bm_w, x_segments=16, y_segments=16, size=2.24)
    for v in bm_w.verts:
        v.co.z = 0.08 + 0.008 * math.sin(v.co.x * 5.0) * math.cos(v.co.y * 5.0)
    base._box_uv_project(bm_w, 0.35)
    meshes.append(base._bm_to_obj(bm_w, "Paddy_Water", mat_water, smooth=True))

    # 2. Earthen mud & cedar bund borders (outer 4.8m x 4.8m frame + cross dividers)
    bm_b = bmesh.new()
    for pos, scl in [
        ((0.0, 2.30, 0.14), (4.80, 0.22, 0.28)),
        ((0.0, -2.30, 0.14), (4.80, 0.22, 0.28)),
        ((2.30, 0.0, 0.14), (0.22, 4.40, 0.28)),
        ((-2.30, 0.0, 0.14), (0.22, 4.40, 0.28)),
        ((0.0, 0.0, 0.12), (4.40, 0.16, 0.22)),
        ((0.0, 0.0, 0.12), (0.16, 4.40, 0.22)),
    ]:
        base._add_beveled_box(bm_b, pos, scl, bevel=0.04)
    # Corner timber stakes
    for sx in (-2.30, 0.0, 2.30):
        for sy in (-2.30, 0.0, 2.30):
            base._add_cyl(bm_b, (sx, sy, 0.24), 0.06, 0.055, 0.46, segs=8)
    base._box_uv_project(bm_b, 0.35)
    meshes.append(base._bm_to_obj(bm_b, "Paddy_Bunds", mats["cedar"]))

    # 3. Emerald-green rice shoot tufts arranged neatly in 4 flooded quadrants
    rng = random.Random(77)
    bm_r = bmesh.new()
    for qx in (-1.12, 1.12):
        for qy in (-1.12, 1.12):
            for ix in range(-3, 4):
                for iy in range(-3, 4):
                    px = qx + ix * 0.26 + rng.uniform(-0.03, 0.03)
                    py = qy + iy * 0.26 + rng.uniform(-0.03, 0.03)
                    for _ in range(3):
                        ang = rng.uniform(0.0, math.tau)
                        tilt = rng.uniform(0.06, 0.14)
                        h = rng.uniform(0.32, 0.50)
                        dx = math.cos(ang) * tilt
                        dy = math.sin(ang) * tilt
                        v0 = bm_r.verts.new((px - 0.028, py, 0.06))
                        v1 = bm_r.verts.new((px + 0.028, py, 0.06))
                        v2 = bm_r.verts.new((px + dx + 0.014, py + dy, h))
                        v3 = bm_r.verts.new((px + dx - 0.014, py + dy, h * 0.92))
                        bm_r.faces.new((v0, v1, v2, v3))
    base._box_uv_project(bm_r, 0.6)
    meshes.append(base._bm_to_obj(bm_r, "Paddy_RiceShoots", mat_rice))

    # 4. Bamboo irrigation chute (kakehi) feeding water on rear-left rim
    bm_ch = bmesh.new()
    base._add_cyl(bm_ch, (-2.35, 1.25, 0.42), 0.075, 0.075, 0.85, segs=10, rot_euler=(0.0, math.pi / 2 + 0.22, 0.0))
    base._add_cyl(bm_ch, (-2.55, 1.25, 0.28), 0.045, 0.045, 0.52, segs=8)
    base._box_uv_project(bm_ch, 0.5)
    meshes.append(base._bm_to_obj(bm_ch, "Paddy_BambooChute", mat_bamboo))

    base.render_studio_icon(meshes, ICONS_DIR / "bldg_jp_farm.png", yaw_deg=35.0, pitch_deg=34.0, size=160)
    _export_glb_static("bldg_jp_farm.glb")


def export_jp_shrine(han_tex: dict, prop_tex: dict):
    """Export bldg_jp_shrine.glb: han_temple + lantern + cauldron + sculpted Vermilion Torii Gate standing in front."""
    base.reset_scene()
    base.import_dae_raw_units(base.raw_dae("0ad", "art/meshes/structural/han_temple.dae"))
    for o in list(bpy.data.objects):
        if o.type in ("CAMERA", "LIGHT"):
            bpy.data.objects.remove(o, do_unlink=True)

    base_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    empties = {o.name.lower(): o for o in bpy.data.objects if o.type == "EMPTY"}
    all_meshes = list(base_meshes)
    all_mats = []

    uv_names = [u.name for u in base_meshes[0].data.uv_layers]
    uv0 = uv_names[0] if uv_names else "UVMap"
    uv1 = uv_names[1] if len(uv_names) > 1 else None
    main_mat = base.build_pbr_material(
        "bldg_jp_shrine_MainMat",
        base.opt_tex(*han_tex["base"], tier="std"),
        norm_path=base.opt_tex(*han_tex["norm"], tier="std"),
        spec_path=base.opt_tex(*han_tex["spec"], tier="std"),
        ao_path=base.opt_tex("0ad", "art/textures/skins/structural/ao/han_temple.png", tier="std") if uv1 else None,
        uv0_name=uv0,
        uv1_name=uv1,
        player_color=True,
    )
    all_mats.append(main_mat)
    for m in base_meshes:
        m.data.materials.clear()
        m.data.materials.append(main_mat)

    # Temple lanterns & cauldron
    temple_props = [
        ("lantern001", "art/meshes/structural/han_temple_lantern.dae", "art/textures/skins/structural/han_temple_lantern.png"),
        ("lantern002", "art/meshes/structural/han_temple_lantern.dae", "art/textures/skins/structural/han_temple_lantern.png"),
        ("cauldron", "art/meshes/structural/han_temple_cauldron.dae", "art/textures/skins/structural/han_temple_cauldron.png"),
    ]
    for idx, (ap, mesh_rel, tex_rel) in enumerate(temple_props):
        before = set(bpy.data.objects.keys())
        base.import_dae_raw_units(base.raw_dae("0ad", mesh_rel))
        after = set(bpy.data.objects.keys())
        new_objs = [bpy.data.objects[k] for k in (after - before)]
        pm = [o for o in new_objs if o.type == "MESH"]
        for o in new_objs:
            if o.type != "MESH":
                bpy.data.objects.remove(o, do_unlink=True)
        pmat = base.build_pbr_material(f"Shrine_Prop_{idx}", base.opt_tex("0ad", tex_rel), player_color=False)
        all_mats.append(pmat)
        target_e = empties.get(f"prop_{ap}") or empties.get(f"prop-{ap}") or empties.get(ap)
        for pmo in pm:
            pmo.data.materials.clear()
            pmo.data.materials.append(pmat)
            if target_e is not None:
                pmo.parent = target_e
                pmo.matrix_parent_inverse = Matrix.Identity(4)
        all_meshes.extend(pm)

    scale_factor = 0.36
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

    # Add sculpted Vermilion Torii Gate proudly in front of Shrine entrance (-Y in Blender = +Z in glTF)
    jp_mats = _make_jp_mats()
    all_mats.extend(jp_mats.values())
    torii_objs = _build_torii_meshes(jp_mats, height=3.4, width=3.1, offset=(0.0, -6.20, 0.0), with_shimenawa=True)
    all_meshes.extend(torii_objs)

    base.render_studio_icon(all_meshes, ICONS_DIR / "bldg_jp_shrine.png", yaw_deg=34.0, pitch_deg=24.0, size=160)
    base.prepare_materials_for_glb(all_mats)
    _export_glb_static("bldg_jp_shrine.glb")


def export_jp_castle(han_tex: dict):
    """Export bldg_jp_castle.glb: han_fortress + central towering multi-tiered han_pagoda Tenshu Keep + golden shachihoko finials."""
    base.reset_scene()
    base.import_dae_raw_units(base.raw_dae("0ad", "art/meshes/structural/han_fortress.dae"))
    for o in list(bpy.data.objects):
        if o.type in ("CAMERA", "LIGHT"):
            bpy.data.objects.remove(o, do_unlink=True)

    fort_meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    all_meshes = list(fort_meshes)
    all_mats = []

    uv_names = [u.name for u in fort_meshes[0].data.uv_layers]
    uv0 = uv_names[0] if uv_names else "UVMap"
    uv1 = uv_names[1] if len(uv_names) > 1 else None
    fort_mat = base.build_pbr_material(
        "bldg_jp_castle_FortMat",
        base.opt_tex(*han_tex["base"], tier="hq"),
        norm_path=base.opt_tex(*han_tex["norm"], tier="std"),
        spec_path=base.opt_tex(*han_tex["spec"], tier="std"),
        ao_path=base.opt_tex("0ad", "art/textures/skins/structural/ao/han_fortress.png", tier="std") if uv1 else None,
        uv0_name=uv0,
        uv1_name=uv1,
        player_color=True,
    )
    all_mats.append(fort_mat)
    for m in fort_meshes:
        m.data.materials.clear()
        m.data.materials.append(fort_mat)

    # Import han_pagoda rising centrally as Tenshu Keep
    before = set(bpy.data.objects.keys())
    base.import_dae_raw_units(base.raw_dae("0ad", "art/meshes/structural/han_pagoda.dae"))
    after = set(bpy.data.objects.keys())
    pag_objs = [bpy.data.objects[k] for k in (after - before)]
    pag_meshes = [o for o in pag_objs if o.type == "MESH"]
    for o in pag_objs:
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    p_uvs = [u.name for u in pag_meshes[0].data.uv_layers] if pag_meshes else ["UVMap"]
    p_uv0 = p_uvs[0] if p_uvs else "UVMap"
    p_uv1 = p_uvs[1] if len(p_uvs) > 1 else None
    pag_mat = base.build_pbr_material(
        "bldg_jp_castle_TenshuMat",
        base.opt_tex(*han_tex["base"], tier="hq"),
        norm_path=base.opt_tex(*han_tex["norm"], tier="std"),
        spec_path=base.opt_tex(*han_tex["spec"], tier="std"),
        ao_path=base.opt_tex("0ad", "art/textures/skins/structural/ao/han_pagoda.png", tier="std") if p_uv1 else None,
        uv0_name=p_uv0,
        uv1_name=p_uv1,
        player_color=True,
    )
    all_mats.append(pag_mat)
    for pm in pag_meshes:
        pm.data.materials.clear()
        pm.data.materials.append(pag_mat)
        pm.scale *= 0.88
        pm.location = Vector((0.0, 0.0, 10.5))
    all_meshes.extend(pag_meshes)

    scale_factor = 0.32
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

    # Measure pagoda top Z so golden Shachihoko finials sit cleanly on top corners/spire!
    _, maxs = base.compute_scene_bounds(all_meshes)
    top_z = maxs.z
    jp_mats = _make_jp_mats()
    all_mats.append(jp_mats["gold"])
    bm_sh = bmesh.new()
    # Sculpted curved golden Shachihoko fish-tiger ornaments flanking top ridge + golden spire crown
    for sx in (-0.42, 0.42):
        sign = 1.0 if sx > 0 else -1.0
        base._add_cyl(bm_sh, (sx, 0.0, top_z - 0.18), 0.09, 0.06, 0.36, segs=8, rot_euler=(0.0, sign * 0.25, 0.0))
        base._add_cyl(bm_sh, (sx + sign * 0.08, 0.0, top_z + 0.04), 0.06, 0.015, 0.24, segs=8, rot_euler=(0.0, -sign * 0.45, 0.0))
    base._add_cyl(bm_sh, (0.0, 0.0, top_z + 0.16), 0.10, 0.02, 0.44, segs=10)
    base._box_uv_project(bm_sh, 0.8)
    all_meshes.append(base._bm_to_obj(bm_sh, "Castle_GoldenShachihoko", jp_mats["gold"], smooth=True))

    base.render_studio_icon(all_meshes, ICONS_DIR / "bldg_jp_castle.png", yaw_deg=38.0, pitch_deg=24.0, size=160)
    base.prepare_materials_for_glb(all_mats)
    _export_glb_static("bldg_jp_castle.glb")


def build_all_jp_buildings():
    han_tex = {
        "base": ("0ad", "art/textures/skins/structural/han_struct_02.png"),
        "norm": ("0ad", "art/textures/skins/structural/han_struct_02_norm.png"),
        "spec": ("0ad", "art/textures/skins/structural/han_struct_02_spec.png"),
    }
    han_prop_tex = {
        "base": ("0ad", "art/textures/skins/structural/han_struct.png"),
        "norm": ("0ad", "art/textures/skins/structural/han_struct_norm.png"),
        "spec": ("0ad", "art/textures/skins/structural/han_struct_spec.png"),
    }

    # 1. Town Center (Yashiki)
    base.export_building(
        "bldg_jp_tc.glb",
        ("0ad", "art/meshes/structural/han_civic_center_no_towers.dae"),
        {**han_tex, "ao": ("0ad", "art/textures/skins/structural/ao/han_civic_center_no_towers.png")},
        props_cfg=[
            {
                "attachpoint": "root",
                "mesh": ("0ad", "art/meshes/structural/han_civic_center_bixie.dae"),
                "tex": {
                    "base": ("0ad", "art/textures/skins/structural/han_bixie.png"),
                    "norm": ("0ad", "art/textures/skins/structural/han_bixie_norm.png"),
                    "spec": ("0ad", "art/textures/skins/structural/han_bixie_spec.png"),
                    "ao": ("0ad", "art/textures/skins/structural/ao/han_bixie.png"),
                    "player_color": False,
                },
            }
        ],
        icon_out_name="bldg_jp_tc.png",
        scale_factor=0.28,
        tex_tier="hq",
    )

    # 2. House (Minka)
    base.export_building(
        "bldg_jp_house.glb",
        ("0ad", "art/meshes/structural/han_house_a.dae"),
        {**han_tex, "ao": ("0ad", "art/textures/skins/structural/ao/han_house_a.png")},
        icon_out_name="bldg_jp_house.png",
        scale_factor=0.45,
    )

    # 3. Mill (Granary / Kura)
    base.export_building(
        "bldg_jp_mill.glb",
        ("0ad", "art/meshes/structural/han_farmstead.dae"),
        {**han_tex, "ao": ("0ad", "art/textures/skins/structural/ao/han_farmstead.png")},
        icon_out_name="bldg_jp_mill.png",
        scale_factor=0.45,
    )

    # 4. Lumber Camp (Storehouse + Wooden Planks)
    base.export_building(
        "bldg_jp_lumber.glb",
        ("0ad", "art/meshes/structural/han_storehouse.dae"),
        {**han_tex, "ao": ("0ad", "art/textures/skins/structural/ao/han_storehouse.png")},
        props_cfg=[
            {
                "attachpoint": "below_side_shed",
                "mesh": ("0ad", "art/meshes/props/wooden_planks.dae"),
                "tex": {**han_tex, "ao": ("0ad", "art/textures/skins/structural/ao/han_storehouse.png")},
            },
        ],
        icon_out_name="bldg_jp_lumber.png",
        scale_factor=0.42,
    )

    # 5. Mining Camp (Storehouse + Wooden Cart + Bars -> distinct silhouette!)
    base.export_building(
        "bldg_jp_mining.glb",
        ("0ad", "art/meshes/structural/han_storehouse.dae"),
        {**han_tex, "ao": ("0ad", "art/textures/skins/structural/ao/han_storehouse.png")},
        props_cfg=[
            {
                "attachpoint": "main_building_west",
                "mesh": ("0ad", "art/meshes/props/wooden_cart.dae"),
                "tex": {"base": ("0ad", "art/textures/skins/props/wood_c.png"), "player_color": False},
            },
            {
                "attachpoint": "main_building_east",
                "mesh": ("0ad", "art/meshes/props/wooden_bars.dae"),
                "tex": {"base": ("0ad", "art/textures/skins/props/wood_c.png"), "player_color": False},
            },
        ],
        icon_out_name="bldg_jp_mining.png",
        scale_factor=0.42,
        icon_yaw=-42.0,
    )

    # 6. Farm (Flooded Japanese Rice Paddy Terrace)
    export_jp_farm()

    # 7. Dojo (Barracks)
    base.export_building(
        "bldg_jp_dojo.glb",
        ("0ad", "art/meshes/structural/han_barracks.dae"),
        {**han_tex, "ao": ("0ad", "art/textures/skins/structural/ao/han_barracks.png")},
        props_cfg=[
            {
                "attachpoint": "root",
                "mesh": ("0ad", "art/meshes/props/han_barracks_props.dae"),
                "tex": han_prop_tex,
            },
            {
                "attachpoint": "shield_a",
                "mesh": ("0ad", "art/meshes/props/shield/han_02.dae"),
                "tex": {"base": ("0ad", "art/textures/skins/props/shield/han_02.dds"), "player_color": False},
            },
            {
                "attachpoint": "shield_b",
                "mesh": ("0ad", "art/meshes/props/shield/han_02.dae"),
                "tex": {"base": ("0ad", "art/textures/skins/props/shield/han_03.dds"), "player_color": False},
            },
        ],
        icon_out_name="bldg_jp_dojo.png",
        scale_factor=0.38,
    )

    # 8. Archery Dojo (Range)
    base.export_building(
        "bldg_jp_archery.glb",
        ("0ad", "art/meshes/structural/han_range.dae"),
        {**han_tex, "ao": ("0ad", "art/textures/skins/structural/ao/han_range.png")},
        icon_out_name="bldg_jp_archery.png",
        scale_factor=0.36,
    )

    # 9. Stable (Umaya)
    base.export_building(
        "bldg_jp_stable.glb",
        ("0ad", "art/meshes/structural/han_stable.dae"),
        {**han_tex, "ao": ("0ad", "art/textures/skins/structural/ao/han_stable.png")},
        icon_out_name="bldg_jp_stable.png",
        scale_factor=0.24,
    )

    # 10. Forge (Kajiya)
    base.export_building(
        "bldg_jp_forge.glb",
        ("0ad", "art/meshes/structural/han_forge.dae"),
        {**han_tex, "ao": ("0ad", "art/textures/skins/structural/ao/han_forge.png")},
        props_cfg=[
            {
                "attachpoint": "root",
                "mesh": ("0ad", "art/meshes/props/han_forge_wheel.dae"),
                "tex": han_tex,
            },
        ],
        icon_out_name="bldg_jp_forge.png",
        scale_factor=0.36,
    )

    # 11. Shinto Shrine (Temple + Lanterns + Sculpted Vermilion Torii Gate)
    export_jp_shrine(han_tex, han_prop_tex)

    # 12. Market (Ichiba)
    base.export_building(
        "bldg_jp_market.glb",
        ("0ad", "art/meshes/structural/han_market.dae"),
        {**han_tex, "ao": ("0ad", "art/textures/skins/structural/ao/han_market.png")},
        props_cfg=[
            {
                "attachpoint": "root",
                "mesh": ("0ad", "art/meshes/props/structural/han_market_props.dae"),
                "tex": {**han_prop_tex, "ao": ("0ad", "art/textures/skins/structural/ao/han_market_props.png")},
            },
        ],
        icon_out_name="bldg_jp_market.png",
        scale_factor=0.34,
    )

    # 13. Yagura Watch Tower
    base.export_building(
        "bldg_jp_tower.glb",
        ("0ad", "art/meshes/structural/han_defense_tower.dae"),
        {**han_tex, "ao": ("0ad", "art/textures/skins/structural/ao/han_tower_a.png")},
        icon_out_name="bldg_jp_tower.png",
        scale_factor=0.45,
        icon_pitch=20.0,
    )

    # 14. Ishigaki Wall
    base.export_building(
        "bldg_jp_wall.glb",
        ("0ad", "art/meshes/structural/han_wall_long.dae"),
        {**han_tex, "ao": ("0ad", "art/textures/skins/structural/ao/han_wall_long.png")},
        icon_out_name="bldg_jp_wall.png",
        scale_factor=0.42,
        icon_yaw=48.0,
        icon_pitch=22.0,
    )

    # 15. Shogunate Castle (Fortress + Central Tenshu Pagoda Keep + Golden Shachihoko)
    export_jp_castle(han_tex)


# ---------------------------------------------------------------------------
# 2. 3 Iconic Japanese World Landmark Props
# ---------------------------------------------------------------------------

def build_all_jp_landmarks():
    # 1. prop_torii_gate.glb (~5.2m tall, 4.6m wide)
    base.reset_scene()
    mats = _make_jp_mats()
    _build_torii_meshes(mats, height=5.2, width=4.6, offset=(0.0, 0.0, 0.0), with_shimenawa=True)
    _export_glb_static("prop_torii_gate.glb")

    # 2. prop_drum_bridge.glb (span 13.5m along glTF +Z / Blender Y, width 4.4m along X, arch rise ~0.9m)
    base.reset_scene()
    mats = _make_jp_mats()

    half_len = 6.75  # 13.5m total span along Y -> glTF Z!
    half_w = 2.20    # 4.4m width along X
    arch_rise = 0.90

    def arch_z(y_val: float) -> float:
        t = min(1.0, abs(y_val) / half_len)
        return arch_rise * (1.0 - t * t)

    def arch_slope(y_val: float) -> float:
        # dz / dy = -2 * arch_rise * y / half_len^2 -> pitch around X
        return -2.0 * arch_rise * y_val / (half_len * half_len)

    # Dark timber plank deck & under-bridge pilings
    bm_deck = bmesh.new()
    n_planks = 30
    plank_step = (half_len * 2.0) / n_planks
    for i in range(n_planks):
        py = -half_len + (i + 0.5) * plank_step
        pz = arch_z(py)
        pitch = math.atan(arch_slope(py))
        base._add_beveled_box(bm_deck, (0.0, py, pz), (4.10, plank_step * 0.92, 0.14), bevel=0.015, rot_euler=(pitch, 0.0, 0.0))
    # Side deck stringer beams + under-river pilings
    for sx in (-1.92, 1.92):
        for i in range(12):
            py = -half_len + (i + 0.5) * (half_len * 2.0 / 12.0)
            pz = arch_z(py) - 0.14
            pitch = math.atan(arch_slope(py))
            base._add_beveled_box(bm_deck, (sx, py, pz), (0.24, 1.18, 0.24), bevel=0.02, rot_euler=(pitch, 0.0, 0.0))
    for py_p in (-4.4, -2.2, 0.0, 2.2, 4.4):
        top_z = arch_z(py_p) - 0.10
        for sx in (-1.75, 0.0, 1.75):
            h_p = top_z + 1.10
            base._add_cyl(bm_deck, (sx, py_p, top_z - h_p * 0.5), 0.15, 0.13, h_p, segs=10)
        base._add_beveled_box(bm_deck, (0.0, py_p, top_z - 0.16), (3.85, 0.20, 0.18), bevel=0.02)
    base._box_uv_project(bm_deck, 0.35)
    base._bm_to_obj(bm_deck, "Bridge_TimberDeck", mats["cedar"])

    # Curved vermilion side railings & posts
    bm_rail = bmesh.new()
    post_ys = [-6.25 + k * (12.50 / 8.0) for k in range(9)]
    for sx in (-2.08, 2.08):
        for py in post_ys:
            pz = arch_z(py)
            base._add_beveled_box(bm_rail, (sx, py, pz + 0.44), (0.16, 0.16, 0.96), bevel=0.025)
        # Continuous curved top & mid handrails
        rsegs = 20
        for i in range(rsegs):
            py = -6.30 + (i + 0.5) * (12.60 / rsegs)
            pz = arch_z(py)
            pitch = math.atan(arch_slope(py))
            base._add_beveled_box(bm_rail, (sx, py, pz + 0.80), (0.13, 0.68, 0.11), bevel=0.02, rot_euler=(pitch, 0.0, 0.0))
            base._add_beveled_box(bm_rail, (sx, py, pz + 0.44), (0.09, 0.68, 0.08), bevel=0.015, rot_euler=(pitch, 0.0, 0.0))
    base._box_uv_project(bm_rail, 0.35)
    base._bm_to_obj(bm_rail, "Bridge_VermilionRails", mats["verm"])

    # Golden giboshi brass finial caps on all 18 posts!
    bm_gib = bmesh.new()
    for sx in (-2.08, 2.08):
        for py in post_ys:
            pz = arch_z(py) + 0.92
            base._add_cyl(bm_gib, (sx, py, pz + 0.04), 0.10, 0.11, 0.08, segs=12)
            base._add_cyl(bm_gib, (sx, py, pz + 0.12), 0.11, 0.06, 0.09, segs=12)
            base._add_cyl(bm_gib, (sx, py, pz + 0.20), 0.06, 0.01, 0.08, segs=12)
    base._box_uv_project(bm_gib, 0.9)
    base._bm_to_obj(bm_gib, "Bridge_GoldenGiboshi", mats["gold"], smooth=True)
    _export_glb_static("prop_drum_bridge.glb")

    # 3. prop_stone_lantern.glb (~2.2m tall mossy carved granite Toro + glowing golden amber core)
    base.reset_scene()
    mats = _make_jp_mats()
    mat_amber = base.build_pbr_material(
        "JP_LanternGlowCore",
        jp_tex("burnished_gold_base.png"),
        player_color=False,
        roughness_default=0.25,
        emissive_color=(1.0, 0.68, 0.22, 1.0),
        emissive_strength=3.4,
    )

    bm_st = bmesh.new()
    # Tiered hexagonal Kiso base
    base._add_cyl(bm_st, (0.0, 0.0, 0.12), 0.54, 0.48, 0.24, segs=6)
    base._add_cyl(bm_st, (0.0, 0.0, 0.30), 0.42, 0.34, 0.14, segs=6)
    # Sao shaft + central ring
    base._add_cyl(bm_st, (0.0, 0.0, 0.78), 0.18, 0.16, 0.84, segs=10)
    base._add_cyl(bm_st, (0.0, 0.0, 0.78), 0.22, 0.22, 0.09, segs=10)
    # Chudai flared platform
    base._add_cyl(bm_st, (0.0, 0.0, 1.28), 0.22, 0.42, 0.18, segs=6)
    # Hibukuro fire-box corner mullions & stone frame
    for a_deg in (45, 135, 225, 315):
        ang = math.radians(a_deg)
        base._add_beveled_box(bm_st, (math.cos(ang) * 0.24, math.sin(ang) * 0.24, 1.54), (0.08, 0.08, 0.36), bevel=0.01)
    # Sweeping curved 6-sided Kasa stone roof + Hoju finial
    base._add_cyl(bm_st, (0.0, 0.0, 1.80), 0.66, 0.44, 0.16, segs=6)
    base._add_cyl(bm_st, (0.0, 0.0, 1.94), 0.44, 0.16, 0.14, segs=6)
    base._add_cyl(bm_st, (0.0, 0.0, 2.06), 0.14, 0.11, 0.10, segs=10)
    base._add_cyl(bm_st, (0.0, 0.0, 2.15), 0.11, 0.015, 0.12, segs=10)
    base._box_uv_project(bm_st, 0.5)
    base._bm_to_obj(bm_st, "Lantern_Granite", mats["stone"])

    bm_core = bmesh.new()
    base._add_cyl(bm_core, (0.0, 0.0, 1.54), 0.19, 0.19, 0.32, segs=6)
    base._box_uv_project(bm_core, 0.8)
    base._bm_to_obj(bm_core, "Lantern_AmberCore", mat_amber)
    _export_glb_static("prop_stone_lantern.glb")


# ---------------------------------------------------------------------------
# 3. 10 Rigged Animated Japanese Units
# ---------------------------------------------------------------------------

def _build_golden_maedate(scale: float = 1.0):
    """Sculpted continuous Golden Crescent-Moon Maedate Crest attached to front of Kabuto helmet (-Y)."""
    mats = _make_jp_mats()
    bm = bmesh.new()
    # Continuous swept crescent horn ribbon (two symmetric curved blades meeting at central solar boss)
    steps = 10
    for sgn in (-1.0, 1.0):
        rings = []
        for i in range(steps + 1):
            t = i / steps
            # Smooth quadratic curve sweeping outward and upward from brow (-Y)
            cx = sgn * (0.02 + t * 0.30) * scale
            cy = (-0.235 + (t ** 1.6) * 0.055) * scale
            cz = (0.31 + (t ** 1.35) * 0.36) * scale
            half_w = (0.042 * (1.0 - 0.88 * t) + 0.004) * scale
            half_d = (0.015 * (1.0 - 0.65 * t) + 0.004) * scale
            # Tangent vector in XZ plane to orient blade width cleanly perpendicular
            dx = sgn * 0.30
            dz = 1.35 * max(0.08, t ** 0.35) * 0.36
            inv = 1.0 / math.hypot(dx, dz)
            nx = -dz * inv * sgn
            nz = dx * inv * sgn
            if sgn < 0:
                nx, nz = -nx, -nz
            v0 = bm.verts.new((cx - nx * half_w, cy - half_d, cz - nz * half_w))
            v1 = bm.verts.new((cx + nx * half_w, cy - half_d, cz + nz * half_w))
            v2 = bm.verts.new((cx + nx * half_w, cy + half_d, cz + nz * half_w))
            v3 = bm.verts.new((cx - nx * half_w, cy + half_d, cz - nz * half_w))
            rings.append((v0, v1, v2, v3))
        for i in range(steps):
            a0, a1, a2, a3 = rings[i]
            b0, b1, b2, b3 = rings[i + 1]
            bm.faces.new((a0, a1, b1, b0))
            bm.faces.new((a1, a2, b2, b1))
            bm.faces.new((a2, a3, b3, b2))
            bm.faces.new((a3, a0, b0, b3))
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    # Central golden kuwagata boss
    base._add_cyl(bm, (0.0, -0.24 * scale, 0.33 * scale), 0.072 * scale, 0.072 * scale, 0.045 * scale, segs=12, rot_euler=(math.pi / 2, 0.0, 0.0))
    base._box_uv_project(bm, 0.9)
    obj = base._bm_to_obj(bm, "Kabuto_Maedate", mats["gold"], smooth=True)
    return [obj], [mats["gold"]]


def _build_daimyo_kabuto_crest():
    """Grand Golden Horned Kabuto Crest (huge kuwagata horns + central sun disc) for Daimyo."""
    return _build_golden_maedate(scale=1.45)


def _build_sashimono_banner(twin: bool = False):
    """Tall fluttering player-color Sashimono clan banner on prop-back."""
    mats = _make_jp_mats()
    mat_flag = base.build_pbr_material(
        "JP_SashimonoCloth",
        jp_tex("sashimono_banner.png"),
        player_color=True,
        roughness_default=0.72,
    )
    bm_pole = bmesh.new()
    bm_cloth = bmesh.new()

    offsets = [(-0.22, 0.14), (0.22, -0.14)] if twin else [(0.0, 0.0)]
    for ox, yaw in offsets:
        # Vertical bamboo/lacquer pole + horizontal crossarm (in prop-back space: +Y is behind back, +Z is up)
        base._add_cyl(bm_pole, (ox, 0.22, 1.15), 0.032, 0.025, 2.75, segs=8)
        base._add_cyl(bm_pole, (ox, 0.56, 2.48), 0.024, 0.020, 0.72, segs=8, rot_euler=(math.pi / 2, 0.0, yaw))
        # Waving double-layer cloth sheet (front & back grids offset +-0.008m to avoid bmesh duplicate face & Z-fighting)
        uv_layer = _ensure_uvmap(bm_cloth)
        segs_z = 8
        segs_y = 4
        for side_sgn in (-1.0, 1.0):
            verts_grid = []
            for iz in range(segs_z + 1):
                tz = iz / segs_z
                vz = 2.46 - tz * 1.48
                row = []
                for iy in range(segs_y + 1):
                    ty = iy / segs_y
                    vy = 0.24 + ty * 0.66
                    wave = math.sin(tz * 4.5 + ty * 2.5) * 0.045 * (0.3 + tz)
                    vx = ox + wave + (vy - 0.24) * math.sin(yaw) * 0.3 + side_sgn * 0.008
                    row.append(bm_cloth.verts.new((vx, vy, vz)))
                verts_grid.append(row)
            for iz in range(segs_z):
                for iy in range(segs_y):
                    v0 = verts_grid[iz][iy]
                    v1 = verts_grid[iz][iy + 1]
                    v2 = verts_grid[iz + 1][iy + 1]
                    v3 = verts_grid[iz + 1][iy]
                    u0, u1 = iy / segs_y, (iy + 1) / segs_y
                    w0, w1 = 1.0 - iz / segs_z, 1.0 - (iz + 1) / segs_z
                    if side_sgn > 0:
                        f = bm_cloth.faces.new((v0, v1, v2, v3))
                        uvs = [(u0, w0), (u1, w0), (u1, w1), (u0, w1)]
                    else:
                        f = bm_cloth.faces.new((v3, v2, v1, v0))
                        uvs = [(u0, w1), (u1, w1), (u1, w0), (u0, w0)]
                    for loop, uv in zip(f.loops, uvs):
                        loop[uv_layer].uv = uv

    base._box_uv_project(bm_pole, 0.6)
    pole_obj = base._bm_to_obj(bm_pole, "Sashimono_Pole", mats["cedar"])
    bmesh.ops.recalc_face_normals(bm_cloth, faces=bm_cloth.faces)
    cloth_mesh = bpy.data.meshes.new("Sashimono_Banner")
    bm_cloth.to_mesh(cloth_mesh)
    bm_cloth.free()
    cloth_obj = bpy.data.objects.new("Sashimono_Banner", cloth_mesh)
    bpy.context.scene.collection.objects.link(cloth_obj)
    cloth_obj.data.materials.append(mat_flag)
    return [pole_obj, cloth_obj], [mats["cedar"], mat_flag]


def _build_shinobi_hood():
    """Sculpted dark indigo ninja hood & trailing scarf on prop-helmet."""
    mats = _make_jp_mats()
    mat_cloth = base.build_pbr_material(
        "Shinobi_HoodMat",
        jp_tex("shinobi_head.png"),
        player_color=False,
        roughness_default=0.85,
    )
    mat_sash = base.build_pbr_material(
        "Shinobi_ScarfMat",
        jp_tex("sashimono_banner.png"),
        player_color=True,
        roughness_default=0.78,
    )
    bm_h = bmesh.new()
    res = bmesh.ops.create_icosphere(bm_h, subdivisions=2, radius=0.25)
    for v in res["verts"]:
        v.co.x *= 0.96
        v.co.y = v.co.y * 1.12 + 0.02
        v.co.z = v.co.z * 1.05 + 0.16
    base._box_uv_project(bm_h, 0.4)
    hood_obj = base._bm_to_obj(bm_h, "Shinobi_Hood", mat_cloth, smooth=True)

    # Trailing ninja headband/scarf tails behind head (+Y)
    bm_sc = bmesh.new()
    base._add_beveled_box(bm_sc, (-0.06, 0.34, 0.14), (0.08, 0.46, 0.03), bevel=0.005, rot_euler=(-0.35, 0.0, 0.18))
    base._add_beveled_box(bm_sc, (0.06, 0.32, 0.10), (0.07, 0.40, 0.03), bevel=0.005, rot_euler=(-0.45, 0.0, -0.15))
    uv_layer = _ensure_uvmap(bm_sc)
    for f in bm_sc.faces:
        for loop in f.loops:
            loop[uv_layer].uv = (0.5, 0.5)
    scarf_obj = base._bm_to_obj(bm_sc, "Shinobi_Scarf", mat_sash)
    return [hood_obj, scarf_obj], [mat_cloth, mat_sash]


def _build_sohei_cowl():
    """Sculpted traditional white Sohei monk head-cowl (kesa hood) draping over head & shoulders."""
    mats = _make_jp_mats()
    bm = bmesh.new()
    res = bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=0.28)
    for v in res["verts"]:
        if v.co.y < -0.16:
            v.co.y = -0.16  # Open front face opening
        v.co.x *= 1.04
        v.co.z = v.co.z * 1.15 + 0.16
    # Draped cloth folds down back/sides of head
    base._add_beveled_box(bm, (-0.22, 0.04, -0.04), (0.10, 0.32, 0.34), bevel=0.02, rot_euler=(0.0, 0.14, 0.0))
    base._add_beveled_box(bm, (0.22, 0.04, -0.04), (0.10, 0.32, 0.34), bevel=0.02, rot_euler=(0.0, -0.14, 0.0))
    base._add_beveled_box(bm, (0.0, 0.20, -0.06), (0.44, 0.12, 0.38), bevel=0.02, rot_euler=(0.15, 0.0, 0.0))
    base._box_uv_project(bm, 0.6)
    cowl_obj = base._bm_to_obj(bm, "Sohei_Cowl", mats["washi"], smooth=True)
    return [cowl_obj], [mats["washi"]]


def _build_teppo_arquebus():
    """Sculpted beveled Sengoku Matchlock Arquebus (Teppo) in prop-weapon_R coordinates (barrel along -Y)."""
    mats = _make_jp_mats()
    mat_steel = base.build_pbr_material(
        "Teppo_Gunmetal",
        jp_tex("gunmetal_jp_base.png"),
        player_color=False,
        roughness_default=0.34,
        metallic_default=0.82,
    )
    bm_wood = bmesh.new()
    # Curved Japanese cheek-stock + long wooden forend
    base._add_beveled_box(bm_wood, (0.0, 0.28, 0.02), (0.075, 0.44, 0.13), bevel=0.018, rot_euler=(-0.18, 0.0, 0.0))
    base._add_beveled_box(bm_wood, (0.0, -0.34, 0.04), (0.075, 0.92, 0.11), bevel=0.015)
    base._box_uv_project(bm_wood, 0.8)
    wood_obj = base._bm_to_obj(bm_wood, "Teppo_Stock", mats["cedar"])

    bm_metal = bmesh.new()
    # Octagonal heavy iron matchlock barrel + flared muzzle + serpentine lock + ramrod
    base._add_cyl(bm_metal, (0.0, -0.68, 0.10), 0.036, 0.032, 1.48, segs=8, rot_euler=(math.pi / 2, 0.0, 0.0))
    base._add_cyl(bm_metal, (0.0, -1.42, 0.10), 0.048, 0.040, 0.09, segs=8, rot_euler=(math.pi / 2, 0.0, 0.0))
    base._add_beveled_box(bm_metal, (0.05, -0.08, 0.09), (0.03, 0.16, 0.09), bevel=0.008)  # Brass/steel matchlock plate
    base._box_uv_project(bm_metal, 0.9)
    steel_obj = base._bm_to_obj(bm_metal, "Teppo_Barrel", mat_steel)

    bm_brass = bmesh.new()
    # Brass barrel bands & serpentine hammer
    for by in (-0.30, -0.68, -1.06):
        base._add_cyl(bm_brass, (0.0, by, 0.08), 0.044, 0.044, 0.04, segs=8, rot_euler=(math.pi / 2, 0.0, 0.0))
    base._add_beveled_box(bm_brass, (0.06, -0.10, 0.15), (0.025, 0.09, 0.07), bevel=0.005, rot_euler=(0.35, 0.0, 0.0))
    base._box_uv_project(bm_brass, 1.0)
    brass_obj = base._bm_to_obj(bm_brass, "Teppo_BrassBands", mats["gold"])
    return [wood_obj, steel_obj, brass_obj], [mats["cedar"], mat_steel, mats["gold"]]


def export_jp_cavalry():
    """Export unit_cavalry.glb (Kiba-musha): Synced horse + samurai rider + Maedate crest + curved dao + Sashimono banner."""
    base.reset_scene()
    horse_dae = base.raw_dae("0ad", "art/meshes/skeletal/horse_celtic.dae")
    base.import_dae_raw_units(horse_dae)
    horse_arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    horse_mesh = [o for o in bpy.data.objects if o.type == "MESH"][0]
    horse_mesh.parent = horse_arm
    horse_mesh.matrix_parent_inverse = Matrix.Identity(4)
    for o in list(bpy.data.objects):
        if o.type == "EMPTY":
            bpy.data.objects.remove(o, do_unlink=True)

    horse_mat = base.build_pbr_material(
        "Kiba_HorseMat",
        base.opt_tex("0ad", "art/textures/skins/skeletal/horse_brown.png"),
        base.opt_tex("0ad", "art/textures/skins/skeletal/horse_norm.png"),
        base.opt_tex("0ad", "art/textures/skins/skeletal/horse_spec.png"),
        player_color=False,
    )
    horse_mesh.data.materials.clear()
    horse_mesh.data.materials.append(horse_mat)

    horse_rest_nodes = base.parse_dae_hierarchy(horse_dae)
    horse_joint_world = base.build_joint_world_map(horse_rest_nodes, horse_arm)

    all_mats = [horse_mat]
    all_meshes = [horse_mesh]

    horse_props = [
        ("prop_hair", "art/meshes/props/horse/hair_mane_01.dae", "art/textures/skins/props/horse/hair_brown.png", False, False),
        ("prop_hair", "art/meshes/props/horse/hair_tail_01.dae", "art/textures/skins/props/horse/hair_brown.png", False, False),
        ("root", "art/meshes/props/horse/blanket.dae", "art/textures/skins/props/horse/blanket_rome.png", True, True),
        ("root", "art/meshes/props/horse/chest_colorband_01.dae", "art/textures/skins/props/horse/peytral_bronze.png", False, True),
        ("root", "art/meshes/props/horse/rein_01.dae", "art/textures/skins/props/horse/head_straps.png", False, True),
    ]
    for idx, (ap, m_rel, t_rel, pcol, skinned) in enumerate(horse_props):
        pmat = base.build_pbr_material(f"Kiba_HorseProp_{idx}", base.opt_tex("0ad", t_rel), player_color=pcol)
        all_mats.append(pmat)
        if skinned:
            all_meshes.extend(base.attach_skinned_prop_to_armature(horse_arm, base.raw_dae("0ad", m_rel), pmat))
        else:
            all_meshes.extend(base.attach_prop_to_bone(horse_arm, horse_joint_world, base.raw_dae("0ad", m_rel), [ap], pmat))

    # Rider Armature & Mesh
    before_arms = set(o.name for o in bpy.data.objects if o.type == "ARMATURE")
    before_meshes = set(o.name for o in bpy.data.objects if o.type == "MESH")
    rider_dae = base.raw_dae("0ad", "art/meshes/skeletal/new/m_armor_pants_tunic_long.dae")
    base.import_dae_raw_units(rider_dae)
    rider_arm = [o for o in bpy.data.objects if o.type == "ARMATURE" and o.name not in before_arms][0]
    rider_mesh = [o for o in bpy.data.objects if o.type == "MESH" and o.name not in before_meshes][0]
    rider_mesh.parent = rider_arm
    rider_mesh.matrix_parent_inverse = Matrix.Identity(4)
    for o in list(bpy.data.objects):
        if o.type == "EMPTY":
            bpy.data.objects.remove(o, do_unlink=True)

    rider_mat = base.build_pbr_material(
        "Kiba_RiderMat",
        base.opt_tex("0ad", "art/textures/skins/skeletal/han/lamellar_02_lacquered_01.png"),
        spec_path=base.opt_tex("0ad", "art/textures/skins/skeletal/han/lamellar_02_spec.png"),
        player_color=True,
    )
    rider_mesh.data.materials.clear()
    rider_mesh.data.materials.append(rider_mat)
    all_mats.append(rider_mat)
    all_meshes.append(rider_mesh)

    rider_rest_nodes = base.parse_dae_hierarchy(rider_dae)
    rider_joint_world = base.build_joint_world_map(rider_rest_nodes, rider_arm)

    rider_prop_specs = [
        (["prop-head"], [("0ad", "art/meshes/props/new/dude_head.dae")], ("0ad", "art/textures/skins/props/head/han_a.png"), None, None, False),
        (
            ["prop-helmet"],
            [("0ad", "art/meshes/props/helmet/han_cavalry_swordsman_helmet.dae")],
            ("0ad", "art/textures/skins/props/helmets/han_cavalry_swordsman_helmet_black.png"),
            ("0ad", "art/textures/skins/props/helmets/han_cavalry_swordsman_helmet_norm.png"),
            ("0ad", "art/textures/skins/props/helmets/han_cavalry_swordsman_helmet_spec.png"),
            False,
        ),
        (["prop-weapon_R"], [("0ad", "art/meshes/props/weapons/sword/weap_han_curved_dao.dae")], ("0ad", "art/textures/skins/props/prop_weap.dds"), None, None, False),
    ]
    for idx, (bones, mesh_list, btex, ntex, stex, pcol) in enumerate(rider_prop_specs):
        pmat = base.build_pbr_material(
            f"Kiba_RiderProp_{idx}",
            base.opt_tex(*btex),
            base.opt_tex(*ntex) if ntex else None,
            base.opt_tex(*stex) if stex else None,
            player_color=pcol,
        )
        all_mats.append(pmat)
        for mp in mesh_list:
            all_meshes.extend(base.attach_prop_to_bone(rider_arm, rider_joint_world, base.raw_dae(*mp), bones, pmat))

    # Golden Maedate Crest + Tall Player-Color Sashimono Clan Banner
    mae_objs, mae_mats = _build_golden_maedate(scale=1.05)
    all_mats.extend(mae_mats)
    all_meshes.extend(base.attach_authored_prop_to_bone(rider_arm, rider_joint_world, mae_objs, ["prop-helmet"], prop_name="Cav_Maedate"))

    sash_objs, sash_mats = _build_sashimono_banner(twin=False)
    all_mats.extend(sash_mats)
    all_meshes.extend(base.attach_authored_prop_to_bone(rider_arm, rider_joint_world, sash_objs, ["prop-back"], prop_name="Cav_Sashimono"))

    # Mount Rider onto Horse prop_rider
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

    horse_arm.scale = (UNIT_TO_METERS, UNIT_TO_METERS, UNIT_TO_METERS)
    bpy.context.view_layer.update()

    bpy.context.scene.render.fps = ANIM_FPS
    clip_pairs = [
        ("Idle", "art/animation/quadraped/horse_idle_01.dae", 1.0, "art/animation/biped/rider/cavalry/generic/idle_shield_relax_01.dae", 1.0),
        ("Walk", "art/animation/quadraped/horse_trot.dae", 1.0, "art/animation/biped/rider/cavalry/generic/trot_shield_relax.dae", 1.0),
        ("Run", "art/animation/quadraped/horse_gallop.dae", 0.5, "art/animation/biped/rider/cavalry/generic/gallop_shield_ready.dae", 1.0),
        ("Attack", "art/animation/quadraped/horse_attack_01.dae", 1.0, "art/animation/biped/rider/cavalry/generic/attack_melee_shield_01.dae", 1.0),
        ("Death", "art/animation/quadraped/horse_death_01.dae", 1.0, "art/animation/biped/rider/cavalry/generic/death_shield_01.dae", 1.0),
    ]
    for clip_name, h_anim, h_spd, r_anim, r_spd in clip_pairs:
        base.apply_animation_to_armature(horse_arm, horse_rest_nodes, base.raw_dae("0ad", h_anim), clip_name, speed_mult=h_spd, track_name=clip_name)
        base.apply_animation_to_armature(rider_arm, rider_rest_nodes, base.raw_dae("0ad", r_anim), clip_name, speed_mult=r_spd, track_name=clip_name)

    horse_arm.animation_data.nla_tracks["Idle"].is_solo = True
    rider_arm.animation_data.nla_tracks["Idle"].is_solo = True
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()
    base.render_studio_icon(all_meshes, ICONS_DIR / "unit_cavalry.png", yaw_deg=38.0, pitch_deg=18.0, size=160, zoom=1.10)
    horse_arm.animation_data.nla_tracks["Idle"].is_solo = False
    rider_arm.animation_data.nla_tracks["Idle"].is_solo = False

    base.prepare_materials_for_glb(all_mats)
    _export_glb_animated("unit_cavalry.glb", merge_nla=True)


def export_jp_ozutsu():
    """Export unit_ozutsu.glb: han_mangonel + rock projectiles + Idle/Walk/Attack/Death clips + EEVEE icon."""
    base.reset_scene()
    dae_path = base.raw_dae("0ad", "art/meshes/structural/han_mangonel.dae")
    base.import_dae_raw_units(dae_path)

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

    body_mat = base.build_pbr_material(
        "Ozutsu_BodyMat",
        base.opt_tex("0ad", "art/textures/skins/structural/hele_siege.dds"),
        player_color=False,
    )
    body_mesh.data.materials.clear()
    body_mesh.data.materials.append(body_mat)

    rest_nodes = base.parse_dae_hierarchy(dae_path)
    joint_world = base.build_joint_world_map(rest_nodes, arm)
    rock_mat = base.build_pbr_material(
        "Ozutsu_RockMat",
        base.opt_tex("0ad", "art/textures/skins/gaia/stone_temperate_granite.dds"),
        player_color=False,
        roughness_default=0.90,
    )
    all_mats = [body_mat, rock_mat]
    all_meshes = [body_mesh]
    for bone_cands, m_rel in [
        (["prop_projectile"], "art/meshes/props/onager_projectile.dae"),
        (["prop_ammo_1"], "art/meshes/props/rock_pile.dae"),
        (["prop_ammo_2"], "art/meshes/props/rock_pile.dae"),
    ]:
        all_meshes.extend(base.attach_prop_to_bone(arm, joint_world, base.raw_dae("0ad", m_rel), bone_cands, rock_mat))

    arm.scale = (0.26, 0.26, 0.26)
    bpy.context.view_layer.update()
    bpy.context.scene.render.fps = ANIM_FPS

    # Real 0 A.D. Idle & Attack clips
    base.apply_animation_to_armature(arm, rest_nodes, base.raw_dae("0ad", "art/animation/mechanical/han_mangonel_idle.dae"), "Idle", speed_mult=1.0)
    base.apply_animation_to_armature(arm, rest_nodes, base.raw_dae("0ad", "art/animation/mechanical/han_mangonel_attack.dae"), "Attack", speed_mult=1.0)

    # Walk (gentle rolling sway on Tb_Root) & Death (collapse on Tb_Root)
    root_bone = "Tb_Root" if "Tb_Root" in arm.data.bones else arm.data.bones[0].name

    def anim_walk(arm_o, fend, pq):
        for i in range(5):
            f = (i / 4) * fend
            ang = math.sin(i * math.pi * 0.5) * 0.04
            dz = abs(math.sin(i * math.pi * 0.5)) * 0.04
            base._key_bone(arm_o, root_bone, f, Vector((0, 0, dz)), (ang, 0, 0), pq)

    def anim_death(arm_o, fend, pq):
        base._key_bone(arm_o, root_bone, 0, Vector((0, 0, 0)), (0, 0, 0), pq)
        base._key_bone(arm_o, root_bone, fend // 2, Vector((0, 0, -0.25)), (0.18, 0.10, 0), pq)
        base._key_bone(arm_o, root_bone, fend, Vector((0, 0, -0.60)), (0.42, 0.18, 0), pq)

    base._push_armature_clip(arm, "Walk", anim_walk, 16)
    base._push_armature_clip(arm, "Death", anim_death, 24)

    arm.animation_data.nla_tracks["Idle"].is_solo = True
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()
    base.render_studio_icon(all_meshes, ICONS_DIR / "unit_ozutsu.png", yaw_deg=38.0, pitch_deg=20.0, size=160, zoom=1.10)
    arm.animation_data.nla_tracks["Idle"].is_solo = False

    base.prepare_materials_for_glb(all_mats)
    _export_glb_animated("unit_ozutsu.glb")


def build_all_jp_units():
    # Shared animation tables
    inf_sword_anims = [
        ("Idle", ("0ad", "art/animation/biped/infantry/swordsman/idle_relax_shield_01.dae"), 1.0),
        ("Walk", ("0ad", "art/animation/biped/infantry/swordsman/walk_relax_shield.dae"), 1.0),
        ("Run", ("0ad", "art/animation/biped/infantry/swordsman/run_relax_shield.dae"), 1.0),
        ("Attack", ("0ad", "art/animation/biped/infantry/swordsman/attack_melee_shield_01.dae"), 1.0),
        ("Attack2", ("0ad", "art/animation/biped/infantry/swordsman/attack_melee_shield_02.dae"), 1.0),
        ("Death", ("0ad", "art/animation/biped/infantry/death_a.dae"), 1.0),
    ]
    inf_spear_anims = [
        ("Idle", ("0ad", "art/animation/biped/infantry/spearman/idle_relax_shield_01.dae"), 1.0),
        ("Walk", ("0ad", "art/animation/biped/infantry/spearman/walk_relax_shield.dae"), 1.0),
        ("Run", ("0ad", "art/animation/biped/infantry/spearman/run_relax_shield.dae"), 1.0),
        ("Attack", ("0ad", "art/animation/biped/infantry/spearman/attack_melee_01.dae"), 1.0),
        ("Attack2", ("0ad", "art/animation/biped/infantry/spearman/attack_melee_smallshield.dae"), 1.0),
        ("Death", ("0ad", "art/animation/biped/infantry/death_a.dae"), 1.0),
    ]
    xbow_anims = [
        ("Idle", ("0ad", "art/animation/biped/infantry/crossbowman/idle_ready.dae"), 1.0),
        ("Walk", ("0ad", "art/animation/biped/infantry/crossbowman/jog_ready.dae"), 1.0),
        ("Run", ("0ad", "art/animation/biped/infantry/crossbowman/run_ready.dae"), 1.0),
        ("Attack", ("0ad", "art/animation/biped/infantry/crossbowman/attack_ranged.dae"), 1.0),
        ("Death", ("0ad", "art/animation/biped/infantry/death_a.dae"), 1.0),
    ]

    # 1. unit_villager.glb (Nomin / Hyakusho: m_tunic_short + han tunic + han_ricehat + 8 switchable props + 12 clips)
    base.export_biped_unit(
        "unit_villager.glb",
        "unit_villager.png",
        ("0ad", "art/meshes/skeletal/new/m_tunic_short.dae"),
        {"base": ("0ad", "art/textures/skins/skeletal/han/tunic_01_01.png")},
        props=[
            {"bones": ["prop-head"], "meshes": [("0ad", "art/meshes/props/new/dude_head.dae")], "base": ("0ad", "art/textures/skins/props/head/han_a.png"), "player_color": False},
            {"bones": ["prop-helmet"], "meshes": [("0ad", "art/meshes/props/helmet/han_ricehat.dae")], "base": ("0ad", "art/textures/skins/props/helmets/han_ricehat.png"), "player_color": False},
            {"prop_name": "Tool_Axe", "bones": ["prop-weapon_L"], "meshes": [("0ad", "art/meshes/props/tool_axe.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False},
            {"prop_name": "Tool_Pick", "bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/tool_pick.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False},
            {"prop_name": "Tool_Hammer", "bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/tool_hammer.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False},
            {"prop_name": "Tool_Hoe", "bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/tool_hoe.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False},
            {"prop_name": "Tool_Knife", "bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/weapons/dagger_01.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False},
            {"prop_name": "Carry_Wood", "bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/shuttle_wood.dae")], "base": ("0ad", "art/textures/skins/props/wood_e.png"), "player_color": False},
        ],
        authored_props=[
            {"prop_name": "Carry_Ore", "bones": ["prop-weapon_R"], "builder": base._build_carry_ore_prop},
            {"prop_name": "Carry_Grain", "bones": ["prop-back"], "builder": base._build_carry_grain_prop},
        ],
        icon_only_props={"Tool_Axe"},
        anims=[
            ("Idle", ("0ad", "art/animation/biped/citizen/idle_relax_m.dae"), 1.0),
            ("Walk", ("0ad", "art/animation/biped/citizen/walk_relax_m.dae"), 1.0),
            ("Run", ("0ad", "art/animation/biped/citizen/walk_relax_m.dae"), 1.45),
            ("Chop", ("0ad", "art/animation/biped/gatherer/gather_wood.dae"), 1.0),
            ("Mine", ("0ad", "art/animation/biped/gatherer/gather_mine.dae"), 1.0),
            ("Farm", ("0ad", "art/animation/biped/gatherer/farming.dae"), 1.0),
            ("Forage", ("0ad", "art/animation/biped/gatherer/gather_berries.dae"), 1.0),
            ("Butcher", ("0ad", "art/animation/biped/gatherer/gather_meat.dae"), 1.0),
            ("Build", ("0ad", "art/animation/biped/citizen/build.dae"), 1.0),
            ("Carry", ("0ad", "art/animation/biped/gatherer/carry_wood_m.dae"), 1.0),
            ("Attack", ("0ad", "art/animation/biped/infantry/swordsman/attack_melee_shield_01.dae"), 1.0),
            ("Death", ("0ad", "art/animation/biped/infantry/death_a.dae"), 1.0),
        ],
    )

    # 2. unit_ashigaru.glb (Yari Ashigaru)
    base.export_biped_unit(
        "unit_ashigaru.glb",
        "unit_ashigaru.png",
        ("0ad", "art/meshes/skeletal/new/m_armor_tunic_long.dae"),
        {
            "base": ("0ad", "art/textures/skins/skeletal/han/lamellar_01_lacquered_01.png"),
            "spec": ("0ad", "art/textures/skins/skeletal/han/lamellar_01_spec.png"),
        },
        props=[
            {"bones": ["prop-head"], "meshes": [("0ad", "art/meshes/props/new/dude_head.dae")], "base": ("0ad", "art/textures/skins/props/head/han_b.png"), "player_color": False},
            {"bones": ["prop-helmet"], "meshes": [("0ad", "art/meshes/props/helmet/han_ricehat.dae")], "base": jp_tex("jingasa_lacquered.png"), "player_color": False},
            {"bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/weapons/spear/weap_han_standard_spear.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False},
            {"bones": ["prop-shield"], "meshes": [("0ad", "art/meshes/props/shield/han_02.dae")], "base": ("0ad", "art/textures/skins/props/shield/han_02.dds"), "player_color": False},
        ],
        anims=inf_spear_anims,
    )

    # 3. unit_samurai.glb (Katana Samurai + Golden Crescent Maedate Crest + Sheath)
    base.export_biped_unit(
        "unit_samurai.glb",
        "unit_samurai.png",
        ("0ad", "art/meshes/skeletal/new/m_armor_pants_tunic_long.dae"),
        {
            "base": ("0ad", "art/textures/skins/skeletal/han/lamellar_02_lacquered_01.png"),
            "spec": ("0ad", "art/textures/skins/skeletal/han/lamellar_02_spec.png"),
        },
        props=[
            {"bones": ["prop-head"], "meshes": [("0ad", "art/meshes/props/new/dude_head.dae")], "base": ("0ad", "art/textures/skins/props/head/han_c.png"), "player_color": False},
            {
                "bones": ["prop-helmet"],
                "meshes": [("0ad", "art/meshes/props/helmet/han_heavy_helmet_b.dae")],
                "base": ("0ad", "art/textures/skins/props/helmets/han_heavy_helmet_b.png"),
                "norm": ("0ad", "art/textures/skins/props/helmets/han_heavy_helmet_b_norm.png"),
                "spec": ("0ad", "art/textures/skins/props/helmets/han_heavy_helmet_b_spec.png"),
                "player_color": False,
            },
            {"bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/weapons/sword/weap_han_curved_dao.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False},
            {
                "bones": ["prop-sheath_L"],
                "meshes": [("0ad", "art/meshes/props/weapons/sheath/weap_han_sword_a_sheath.dae")],
                "base": ("0ad", "art/textures/skins/props/quivers/han_quiver_02.png"),
                "norm": ("0ad", "art/textures/skins/props/quivers/han_quiver2_norm.png"),
                "spec": ("0ad", "art/textures/skins/props/quivers/han_quiver2_spec.png"),
                "player_color": False,
            },
        ],
        authored_props=[
            {"prop_name": "Samurai_Maedate", "bones": ["prop-helmet"], "builder": lambda: _build_golden_maedate(scale=1.0)},
        ],
        anims=inf_sword_anims,
    )

    # 4. unit_yumi.glb (Yumi Archer)
    base.export_biped_unit(
        "unit_yumi.glb",
        "unit_yumi.png",
        ("0ad", "art/meshes/skeletal/new/m_armor_tunic_long.dae"),
        {
            "base": ("0ad", "art/textures/skins/skeletal/han/scale_01_lacquered_01.png"),
            "spec": ("0ad", "art/textures/skins/skeletal/han/scale_01_spec.png"),
        },
        props=[
            {"bones": ["prop-head"], "meshes": [("0ad", "art/meshes/props/new/dude_head.dae")], "base": ("0ad", "art/textures/skins/props/head/han_d.png"), "player_color": False},
            {"bones": ["prop-helmet"], "meshes": [("0ad", "art/meshes/props/helmet/han_cap.dae")], "base": ("0ad", "art/textures/skins/props/head/han_cap_a.png"), "player_color": False},
            {"bones": ["prop-weapon_bow"], "meshes": [("0ad", "art/meshes/props/weapons/bow/weap_han_bow.dae")], "base": ("0ad", "art/textures/skins/structural/rome_ballista.png"), "player_color": False},
            {"bones": ["prop-sheath_L"], "meshes": [("0ad", "art/meshes/props/quivers/han_quiver_hip.dae")], "base": ("0ad", "art/textures/skins/props/maur_props_1.png"), "player_color": False},
            {"bones": ["prop-sheath_L"], "meshes": [("0ad", "art/meshes/props/quivers/han_quiver_hip_arrows.dae")], "base": ("0ad", "art/textures/skins/structural/kart_struct.dds"), "player_color": False},
            {"bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/weap_arrow_back.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False},
        ],
        anims=[
            ("Idle", ("0ad", "art/animation/biped/infantry/archer/idle_ready.dae"), 1.0),
            ("Walk", ("0ad", "art/animation/biped/infantry/archer/walk_relax.dae"), 1.0),
            ("Run", ("0ad", "art/animation/biped/infantry/archer/run_ready.dae"), 1.0),
            ("Attack", ("0ad", "art/animation/biped/infantry/archer/attack_ranged.dae"), 1.0),
            ("Death", ("0ad", "art/animation/biped/infantry/death_a.dae"), 1.0),
        ],
    )

    # 5. unit_cavalry.glb (Kiba-musha Mounted Samurai)
    export_jp_cavalry()

    # 6. unit_shinobi.glb (Shinobi Ninja: indigo stealth garb + mask/hood + dual Ninjato blades)
    ninjato_xf = Matrix.Diagonal((0.78, 0.78, 0.78, 1.0))
    base.export_biped_unit(
        "unit_shinobi.glb",
        "unit_shinobi.png",
        ("0ad", "art/meshes/skeletal/new/m_tunic_short.dae"),
        {"base": jp_tex("shinobi_tunic.png")},
        props=[
            {"bones": ["prop-head"], "meshes": [("0ad", "art/meshes/props/new/dude_head.dae")], "base": jp_tex("shinobi_head.png"), "player_color": False},
            {"bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/weapons/sword/weap_han_curved_dao.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False, "local_offset": ninjato_xf},
            {"bones": ["prop-weapon_L"], "meshes": [("0ad", "art/meshes/props/weapons/sword/weap_han_curved_dao.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False, "local_offset": ninjato_xf},
        ],
        authored_props=[
            {"prop_name": "Shinobi_Hood", "bones": ["prop-helmet"], "builder": _build_shinobi_hood},
        ],
        anims=inf_sword_anims,
    )

    # 7. unit_sohei.glb (Sohei Warrior Monk: white robes + white monk cowl + Naginata polearm)
    base.export_biped_unit(
        "unit_sohei.glb",
        "unit_sohei.png",
        ("0ad", "art/meshes/skeletal/new/m_dress_sleeves.dae"),
        {"base": jp_tex("sohei_robes.png")},
        props=[
            {"bones": ["prop-head"], "meshes": [("0ad", "art/meshes/props/new/head_beard_small.dae")], "base": ("0ad", "art/textures/skins/props/head/han_old_b.png"), "player_color": False},
            {"bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/weapons/spear/weap_han_halb.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False},
        ],
        authored_props=[
            {"prop_name": "Sohei_Cowl", "bones": ["prop-helmet"], "builder": _build_sohei_cowl},
        ],
        anims=[
            ("Idle", ("0ad", "art/animation/biped/infantry/pikeman/idle_relax_01.dae"), 1.0),
            ("Walk", ("0ad", "art/animation/biped/infantry/pikeman/walk_relax.dae"), 1.0),
            ("Run", ("0ad", "art/animation/biped/infantry/pikeman/jog_relax.dae"), 1.25),
            ("Attack", ("0ad", "art/animation/biped/infantry/pikeman/attack_melee_01.dae"), 1.0),
            ("Death", ("0ad", "art/animation/biped/infantry/death_a.dae"), 1.0),
        ],
    )

    # 8. unit_teppo.glb (Teppo Arquebusier: lacquered jingasa + Sengoku Matchlock Teppo + crossbowman ready/fire clips)
    base.export_biped_unit(
        "unit_teppo.glb",
        "unit_teppo.png",
        ("0ad", "art/meshes/skeletal/new/m_armor_tunic_long.dae"),
        {
            "base": ("0ad", "art/textures/skins/skeletal/han/lamellar_01_lacquered_02.png"),
            "spec": ("0ad", "art/textures/skins/skeletal/han/lamellar_01_spec.png"),
        },
        props=[
            {"bones": ["prop-head"], "meshes": [("0ad", "art/meshes/props/new/dude_head.dae")], "base": ("0ad", "art/textures/skins/props/head/han_f.png"), "player_color": False},
            {"bones": ["prop-helmet"], "meshes": [("0ad", "art/meshes/props/helmet/han_ricehat.dae")], "base": jp_tex("jingasa_lacquered.png"), "player_color": False},
        ],
        authored_props=[
            {"prop_name": "Teppo_Arquebus", "bones": ["prop-weapon_R"], "builder": _build_teppo_arquebus},
        ],
        anims=xbow_anims,
    )

    # 9. unit_daimyo.glb (Daimyo Warlord Hero: ornate armor + officer kabuto + grand golden horns + twin Sashimono + Odachi)
    odachi_xf = Matrix.Diagonal((1.22, 1.28, 1.22, 1.0))
    base.export_biped_unit(
        "unit_daimyo.glb",
        "unit_daimyo.png",
        ("0ad", "art/meshes/skeletal/new/m_armor_pants_tunic_long.dae"),
        {
            "base": ("0ad", "art/textures/skins/skeletal/han/lamellar_02_lacquered_03.png"),
            "spec": ("0ad", "art/textures/skins/skeletal/han/lamellar_02_spec.png"),
        },
        props=[
            {"bones": ["prop-head"], "meshes": [("0ad", "art/meshes/props/new/head_beard_small.dae")], "base": ("0ad", "art/textures/skins/props/head/han_old_b.png"), "player_color": False},
            {"bones": ["prop-helmet"], "meshes": [("0ad", "art/meshes/props/helmet/han_officer_helmet_01.dae")], "base": ("0ad", "art/textures/skins/props/helmet/han_officer_helmet_01_01.png"), "player_color": False},
            {"bones": ["prop-weapon_R"], "meshes": [("0ad", "art/meshes/props/weapons/sword/weap_han_curved_dao.dae")], "base": ("0ad", "art/textures/skins/props/prop_weap.dds"), "player_color": False, "local_offset": odachi_xf},
        ],
        authored_props=[
            {"prop_name": "Daimyo_KabutoHorns", "bones": ["prop-helmet"], "builder": _build_daimyo_kabuto_crest},
            {"prop_name": "Daimyo_TwinSashimono", "bones": ["prop-back"], "builder": lambda: _build_sashimono_banner(twin=True)},
        ],
        anims=inf_sword_anims,
    )

    # 10. unit_ozutsu.glb (Siege Mangonel / Ozutsu Mortar)
    export_jp_ozutsu()


# ---------------------------------------------------------------------------
# 4. 4 Japanese Trees + 2 Okami Wildlife Models
# ---------------------------------------------------------------------------

def _export_amaterasu_wolf():
    """Export animal_amaterasu_wolf.glb: Snow-white wolf with crimson Okami swirls & floating golden Solar Reflector."""
    base.reset_scene()
    dae_path = base.raw_dae("0ad", "art/meshes/skeletal/wolf.dae")
    base.import_dae_raw_units(dae_path)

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

    wolf_mat = base.build_pbr_material("Amaterasu_FurMat", jp_tex("amaterasu_fur.png"), player_color=False, roughness_default=0.72)
    body_mesh.data.materials.clear()
    body_mesh.data.materials.append(wolf_mat)

    # Sculpted Golden Solar Reflector Disc (Shinkyou / Divine Mirror) with 8 flame-tips floating cleanly above her back!
    mats = _make_jp_mats()
    mat_mirror = base.build_pbr_material(
        "Amaterasu_ReflectorRim",
        jp_tex("burnished_gold_base.png"),
        player_color=False,
        roughness_default=0.22,
        metallic_default=0.88,
        emissive_color=(1.0, 0.52, 0.16, 1.0),
        emissive_strength=1.1,
    )
    mat_flame = base.build_pbr_material(
        "Amaterasu_SolarFire",
        jp_tex("vermilion_lacquer_base.png"),
        player_color=False,
        roughness_default=0.35,
        emissive_color=(1.0, 0.36, 0.12, 1.0),
        emissive_strength=2.2,
    )

    bm_disc = bmesh.new()
    # Center tilted slightly forward/up above Bone_001 (y = 0.05, z = 2.68 in raw wolf units -> ~0.16m above back at 0.415 scale)
    disc_center = (0.0, 0.10, 2.66)
    base._add_cyl(bm_disc, disc_center, 0.68, 0.68, 0.09, segs=16, rot_euler=(0.24, 0.0, 0.0))
    base._add_cyl(bm_disc, (0.0, 0.08, 2.72), 0.48, 0.48, 0.06, segs=16, rot_euler=(0.24, 0.0, 0.0))
    base._box_uv_project(bm_disc, 0.8)
    disc_obj = base._bm_to_obj(bm_disc, "Amaterasu_SolarReflector", mat_mirror, smooth=True)

    # 8 carved flame-tips radiating around the mirror rim
    bm_fl = bmesh.new()
    tilt_mat = Euler((0.24, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
    for i in range(8):
        ang = i * math.pi / 4.0
        lx = math.cos(ang) * 0.78
        ly = math.sin(ang) * 0.78
        res = bmesh.ops.create_cone(bm_fl, cap_ends=True, cap_tris=False, segments=6, radius1=0.14, radius2=0.015, depth=0.36)
        bmesh.ops.rotate(bm_fl, cent=(0, 0, 0), matrix=Euler((math.pi / 2, 0.0, ang - math.pi / 2), "XYZ").to_matrix(), verts=res["verts"])
        bmesh.ops.translate(bm_fl, vec=(lx, ly, 0.0), verts=res["verts"])
        bmesh.ops.transform(bm_fl, matrix=tilt_mat, verts=res["verts"])
        bmesh.ops.translate(bm_fl, vec=disc_center, verts=res["verts"])
    base._box_uv_project(bm_fl, 0.8)
    flame_obj = base._bm_to_obj(bm_fl, "Amaterasu_SolarFlames", mat_flame, smooth=True)

    # Skin reflector + flames to Bone_001 (mid-back spine bone)
    spine_bone = "Bone_001" if "Bone_001" in arm.data.bones else arm.data.bones[0].name
    for obj in (disc_obj, flame_obj):
        vg = obj.vertex_groups.new(name=spine_bone)
        vg.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")
        obj.parent = arm
        obj.matrix_parent_inverse = Matrix.Identity(4)
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm

    arm.scale = (0.415, 0.415, 0.415)  # Majestic ~0.95m tall (plus floating reflector!)
    bpy.context.view_layer.update()

    rest_dae_nodes = base.parse_dae_hierarchy(dae_path)
    bpy.context.scene.render.fps = ANIM_FPS
    for clip_name, anim_rel in [
        ("Idle", "art/animation/quadraped/wolf_idle_01.dae"),
        ("Walk", "art/animation/quadraped/wolf_walk.dae"),
        ("Run", "art/animation/quadraped/wolf_run.dae"),
        ("Death", "art/animation/quadraped/wolf_death_01.dae"),
    ]:
        base.apply_animation_to_armature(
            arm,
            rest_dae_nodes,
            base.raw_dae("0ad", anim_rel),
            clip_name,
            speed_mult=1.0,
            skip_nonroot_location=True,
        )

    _export_glb_animated("animal_amaterasu_wolf.glb")


def build_all_jp_nature():
    # 1. tree_sakura.glb (Cherry Blossom: carob trunk + carob canopy + pink cherryblossom_a.png)
    base.export_static_nature(
        "tree_sakura.glb",
        parts=[
            {"mesh": ("0ad", "art/meshes/gaia/tree_carob_a.dae"), "base": ("0ad", "art/textures/skins/gaia/trunk_deciduous_b.dds"), "foliage": False},
            {"mesh": ("0ad", "art/meshes/gaia/tree_carob_top_a.dae"), "base": ("0ad", "art/textures/skins/gaia/tree_cherryblossom_a.png"), "foliage": True},
        ],
        scale_factor=0.42,
    )

    # 2. tree_bamboo.glb
    base.export_static_nature(
        "tree_bamboo.glb",
        parts=[
            {
                "mesh": ("0ad", "art/meshes/gaia/bamboo_1.dae"),
                "base": ("0ad", "art/textures/skins/gaia/bamboo_1.png"),
                "norm": ("0ad", "art/textures/skins/gaia/bamboo_1_norm.png"),
                "spec": ("0ad", "art/textures/skins/gaia/bamboo_1_spec.png"),
                "foliage": True,
            },
        ],
        scale_factor=0.36,
    )

    # 3. tree_maple.glb (Crimson-Orange Japanese Autumn Maple)
    base.export_static_nature(
        "tree_maple.glb",
        parts=[
            {"mesh": ("0ad", "art/meshes/gaia/maple_a.dae"), "base": ("0ad", "art/textures/skins/gaia/maple_tree_autumn_a.png"), "foliage": True},
        ],
        scale_factor=0.35,
    )

    # 4. tree_pine.glb (Authentic Japanese Black Pine)
    base.export_static_nature(
        "tree_pine.glb",
        parts=[
            {
                "mesh": ("0ad", "art/meshes/gaia/pine_black_1_live.dae"),
                "base": ("0ad", "art/textures/skins/gaia/blackpine.png"),
                "norm": ("0ad", "art/textures/skins/gaia/blackpine_norm.png"),
                "spec": ("0ad", "art/textures/skins/gaia/blackpine_spec.png"),
                "foliage": True,
            },
        ],
        scale_factor=0.28,
    )

    # 5. animal_fox.glb (Kitsune Fox: slender ~0.58m tall on wolf.dae rig + orange/white fur)
    _export_kitsune_fox()

    # 6. animal_amaterasu_wolf.glb (Okami Easter Egg!)
    _export_amaterasu_wolf()


def _export_kitsune_fox():
    """Export animal_fox.glb using custom painted kitsune_fur.png on fixed +Z wolf rig (~0.58m tall)."""
    base.reset_scene()
    dae_path = base.raw_dae("0ad", "art/meshes/skeletal/wolf.dae")
    base.import_dae_raw_units(dae_path)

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

    fox_mat = base.build_pbr_material("Kitsune_FurMat", jp_tex("kitsune_fur.png"), player_color=False, roughness_default=0.78)
    body_mesh.data.materials.clear()
    body_mesh.data.materials.append(fox_mat)

    # Slender fox proportions (slightly narrower X, ~0.58m tall)
    arm.scale = (0.23, 0.26, 0.255)
    bpy.context.view_layer.update()

    rest_dae_nodes = base.parse_dae_hierarchy(dae_path)
    bpy.context.scene.render.fps = ANIM_FPS
    for clip_name, anim_rel in [
        ("Idle", "art/animation/quadraped/wolf_idle_01.dae"),
        ("Walk", "art/animation/quadraped/wolf_walk.dae"),
        ("Run", "art/animation/quadraped/wolf_run.dae"),
        ("Attack", "art/animation/quadraped/wolf_attack_01.dae"),
        ("Death", "art/animation/quadraped/wolf_death_01.dae"),
    ]:
        base.apply_animation_to_armature(
            arm,
            rest_dae_nodes,
            base.raw_dae("0ad", anim_rel),
            clip_name,
            speed_mult=1.0,
            skip_nonroot_location=True,
        )

    _export_glb_animated("animal_fox.glb")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--only", choices=["all", "buildings", "landmarks", "units", "nature"], default="all")
    args, _ = parser.parse_known_args(argv)

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    ICONS_DIR.mkdir(parents=True, exist_ok=True)

    if args.only in ("all", "buildings"):
        build_all_jp_buildings()
    if args.only in ("all", "landmarks"):
        build_all_jp_landmarks()
    if args.only in ("all", "units"):
        build_all_jp_units()
    if args.only in ("all", "nature"):
        # Note: build_all_jp_nature called both base.export_animated_animal and _export_kitsune_fox — fix to call _export_kitsune_fox directly!
        build_all_jp_nature()

    print("\nALL JAPANESE BLENDER EXPORTS COMPLETE.")


if __name__ == "__main__":
    main()
