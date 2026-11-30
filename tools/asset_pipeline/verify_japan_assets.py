"""Verify all Feudal Japan + Okami GLBs, animations, materials, landmarks, wildlife, and all 46 HUD icons."""

from __future__ import annotations

import io
import json
from pathlib import Path
import re
import struct
import sys

from PIL import Image

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import verify_all_assets as base

REPO_ROOT = base.REPO_ROOT
PUBLIC_ASSETS = base.PUBLIC_ASSETS
MODELS_DIR = base.MODELS_DIR
ICONS_DIR = base.ICONS_DIR

EXPECTED_JP_BUILDINGS = [
    "bldg_jp_tc.glb",
    "bldg_jp_house.glb",
    "bldg_jp_mill.glb",
    "bldg_jp_lumber.glb",
    "bldg_jp_mining.glb",
    "bldg_jp_farm.glb",
    "bldg_jp_dojo.glb",
    "bldg_jp_archery.glb",
    "bldg_jp_stable.glb",
    "bldg_jp_forge.glb",
    "bldg_jp_shrine.glb",
    "bldg_jp_market.glb",
    "bldg_jp_tower.glb",
    "bldg_jp_wall.glb",
    "bldg_jp_castle.glb",
    "bldg_scaffolding.glb",
]

EXPECTED_JP_LANDMARKS = [
    "prop_torii_gate.glb",
    "prop_drum_bridge.glb",
    "prop_stone_lantern.glb",
]

EXPECTED_JP_UNIT_CLIPS = {
    "unit_villager.glb": {"Idle", "Walk", "Run", "Chop", "Mine", "Farm", "Forage", "Butcher", "Build", "Carry", "Attack", "Death"},
    "unit_ashigaru.glb": {"Idle", "Walk", "Run", "Attack", "Attack2", "Death"},
    "unit_samurai.glb": {"Idle", "Walk", "Run", "Attack", "Attack2", "Death"},
    "unit_yumi.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "unit_cavalry.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "unit_shinobi.glb": {"Idle", "Walk", "Run", "Attack", "Attack2", "Death"},
    "unit_sohei.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "unit_teppo.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "unit_daimyo.glb": {"Idle", "Walk", "Run", "Attack", "Attack2", "Death"},
    "unit_ozutsu.glb": {"Idle", "Walk", "Attack", "Death"},
}

EXPECTED_JP_ANIMAL_CLIPS = {
    "animal_deer.glb": {"Idle", "Walk", "Run", "Death"},
    "animal_fox.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "animal_amaterasu_wolf.glb": {"Idle", "Walk", "Run", "Death"},
}

EXPECTED_JP_NATURE = [
    "tree_sakura.glb",
    "tree_bamboo.glb",
    "tree_maple.glb",
    "tree_pine.glb",
    "res_gold_mine.glb",
    "res_stone_mine.glb",
    "res_berry_bush.glb",
]

FOLIAGE_JP_GLBS = {
    "tree_sakura.glb",
    "tree_bamboo.glb",
    "tree_maple.glb",
    "tree_pine.glb",
    "res_berry_bush.glb",
}

EXPECTED_46_JP_ICONS = [
    # 15 buildings
    "bldg_jp_tc.png", "bldg_jp_house.png", "bldg_jp_mill.png", "bldg_jp_lumber.png", "bldg_jp_mining.png",
    "bldg_jp_farm.png", "bldg_jp_dojo.png", "bldg_jp_archery.png", "bldg_jp_stable.png", "bldg_jp_forge.png",
    "bldg_jp_shrine.png", "bldg_jp_market.png", "bldg_jp_tower.png", "bldg_jp_wall.png", "bldg_jp_castle.png",
    # 10 units
    "unit_villager.png", "unit_ashigaru.png", "unit_samurai.png", "unit_yumi.png", "unit_cavalry.png",
    "unit_shinobi.png", "unit_sohei.png", "unit_teppo.png", "unit_daimyo.png", "unit_ozutsu.png",
    # 3 clans
    "civ_oda.png", "civ_takeda.png", "civ_tokugawa.png",
    # 3 brush powers
    "brush_bloom.png", "brush_thunder.png", "brush_gale.png",
    # 3 eras
    "age_heian.png", "age_kamakura.png", "age_sengoku.png",
    # 12 technologies
    "tech_straw_sandals.png", "tech_bamboo_forestry.png", "tech_tamahagane.png", "tech_oyoroi_armor.png",
    "tech_yumi_archery.png", "tech_takeda_steeds.png", "tech_shinto_blessing.png", "tech_bushido.png",
    "tech_ninja_arts.png", "tech_stone_base.png", "tech_castle_archers.png", "tech_teppo_drills.png",
]


def main():
    errors: list[str] = []
    ts_models, ts_icons = base.extract_ts_asset_paths()

    required_models = set(ts_models)
    for k in EXPECTED_JP_BUILDINGS + EXPECTED_JP_LANDMARKS + EXPECTED_JP_NATURE:
        required_models.add(f"models/{k}")
    for k in EXPECTED_JP_UNIT_CLIPS:
        required_models.add(f"models/{k}")
    for k in EXPECTED_JP_ANIMAL_CLIPS:
        required_models.add(f"models/{k}")

    required_icons = set(ts_icons) | {f"icons/{n}" for n in EXPECTED_46_JP_ICONS}

    print(f"Checking {len(required_models)} Japanese/world GLB models and {len(required_icons)} icons (46 Japan set) ...")
    for rel in sorted(required_models):
        p = PUBLIC_ASSETS / rel
        if not p.exists() or p.stat().st_size == 0:
            errors.append(f"MISSING MODEL: {rel}")

    for rel in sorted(required_icons):
        p = PUBLIC_ASSETS / rel
        if not p.exists() or p.stat().st_size == 0:
            errors.append(f"MISSING ICON: {rel}")
        else:
            with Image.open(p) as im:
                if im.size != (160, 160):
                    errors.append(f"BAD ICON SIZE: {rel} {im.size} (expected 160x160)")
                if "A" not in im.getbands():
                    errors.append(f"NON-RGBA ICON: {rel} mode={im.mode}")

    jp_total_bytes = 0
    for rel in sorted(required_models):
        glb_path = PUBLIC_ASSETS / rel
        if not glb_path.exists():
            continue
        size, gltf, bin_c = base.parse_glb(glb_path)
        jp_total_bytes += size
        tris = sum(
            gltf["accessors"][prim["indices"]]["count"] // 3
            for mesh in gltf.get("meshes", [])
            for prim in mesh.get("primitives", [])
            if "indices" in prim
        )
        ext = base.compute_bounds(gltf, bin_c)
        mats = gltf.get("materials", [])
        imgs = gltf.get("images", [])
        skins = gltf.get("skins", [])
        anims = gltf.get("animations", [])
        clip_names = {a.get("name") for a in anims}

        for idx, img in enumerate(imgs):
            bv = gltf["bufferViews"][img["bufferView"]]
            raw = bin_c[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]]
            im = Image.open(io.BytesIO(raw))
            if im.size[0] <= 4 and im.size[1] <= 4 and "null" not in img.get("name", "").lower():
                errors.append(f"{glb_path.name}: image[{idx}] {img.get('name')} is {im.size} placeholder!")
            if glb_path.name == "bldg_jp_tc.glb" and "han_struct_02" in img.get("name", "") and "norm" not in img.get("name", "") and "spec" not in img.get("name", ""):
                if "A" not in im.getbands() or im.getchannel("A").getextrema()[0] >= 255:
                    errors.append(f"{glb_path.name}: diffuse image '{img.get('name')}' lost player-color alpha channel ({im.mode})!")
            if glb_path.name == "unit_samurai.glb" and "lamellar_02_lacquered" in img.get("name", ""):
                if "A" not in im.getbands() or im.getchannel("A").getextrema()[0] >= 255:
                    errors.append(f"{glb_path.name}: armor image '{img.get('name')}' lost player-color alpha channel ({im.mode})!")

        if glb_path.name in FOLIAGE_JP_GLBS:
            if not any(m.get("alphaMode") == "MASK" and m.get("doubleSided") is True for m in mats):
                errors.append(f"{glb_path.name}: foliage missing alphaMode=MASK + doubleSided=True material!")
        else:
            for m in mats:
                if m.get("alphaMode", "OPAQUE") != "OPAQUE":
                    errors.append(f"{glb_path.name}: material '{m.get('name')}' has alphaMode={m.get('alphaMode')} (expected OPAQUE)")

        expected_clips = EXPECTED_JP_UNIT_CLIPS.get(glb_path.name) or EXPECTED_JP_ANIMAL_CLIPS.get(glb_path.name)
        if expected_clips:
            if not skins or sum(len(s.get("joints", [])) for s in skins) == 0:
                errors.append(f"{glb_path.name}: missing skin/joints!")
            missing_clips = expected_clips - clip_names
            if missing_clips:
                errors.append(f"{glb_path.name}: missing animation clips {sorted(missing_clips)} (has {sorted(clip_names)})")

        if glb_path.name == "unit_villager.glb":
            node_names = {n.get("name") for n in gltf.get("nodes", []) if n.get("name")}
            missing_nodes = base.EXPECTED_VILLAGER_NODES - node_names
            if missing_nodes:
                errors.append(f"unit_villager.glb: missing tool/carry nodes {sorted(missing_nodes)}")

        if glb_path.name == "unit_cavalry.glb":
            if len(skins) < 2:
                errors.append(f"unit_cavalry.glb: expected 2 skins (horse + rider), got {len(skins)}")
            else:
                horse_joints = set(skins[0].get("joints", []))
                rider_joints = set(skins[1].get("joints", []))
                for a in anims:
                    ch_count = len(a.get("channels", []))
                    if ch_count < 400:
                        errors.append(f"unit_cavalry.glb clip '{a.get('name')}': only {ch_count} channels (expected horse+rider merged!)")
                    h_dur = 0.0
                    r_dur = 0.0
                    samplers = a.get("samplers", [])
                    for ch in a.get("channels", []):
                        tnode = ch.get("target", {}).get("node")
                        times = base.read_accessor(gltf, bin_c, samplers[ch["sampler"]]["input"])
                        tmax = times[-1] if times else 0.0
                        if tnode in horse_joints:
                            h_dur = max(h_dur, tmax)
                        elif tnode in rider_joints:
                            r_dur = max(r_dur, tmax)
                    if abs(h_dur - r_dur) >= 0.05:
                        errors.append(f"unit_cavalry.glb clip '{a.get('name')}': horse_dur={h_dur:.4f}s != rider_dur={r_dur:.4f}s")
                    if a.get("name") == "Run" and h_dur < 0.50:
                        errors.append(f"unit_cavalry.glb Run horse_dur={h_dur:.4f}s (expected ~0.667s)")

        if glb_path.name == "prop_drum_bridge.glb":
            if ext[2] < 12.5 or ext[2] > 14.5 or ext[0] < 3.8 or ext[0] > 5.0:
                errors.append(f"prop_drum_bridge.glb: unexpected bridge bounds {ext} (expected ~4.4 x ~2.2 x ~13.5m)")
        if glb_path.name == "prop_torii_gate.glb":
            if ext[1] < 4.5 or ext[1] > 6.0:
                errors.append(f"prop_torii_gate.glb: height {ext[1]:.2f}m out of expected ~5.2m range")
        if glb_path.name == "prop_stone_lantern.glb":
            if ext[1] < 1.8 or ext[1] > 2.6:
                errors.append(f"prop_stone_lantern.glb: height {ext[1]:.2f}m out of expected ~2.2m range")

        if glb_path.name == "animal_fox.glb":
            if ext[1] < 0.42 or ext[1] > 0.78:
                errors.append(f"animal_fox.glb: height {ext[1]:.2f}m out of expected ~0.58m range")
        if glb_path.name == "animal_amaterasu_wolf.glb":
            if ext[1] < 0.80 or ext[1] > 1.50:
                errors.append(f"animal_amaterasu_wolf.glb: height {ext[1]:.2f}m out of expected ~0.95m(+reflector) range")
        if glb_path.name in ("animal_fox.glb", "animal_amaterasu_wolf.glb"):
            pos_map = base.compute_node_world_positions(gltf)
            if "Head" in pos_map and "Tail1" in pos_map:
                if pos_map["Head"][2] <= pos_map["Tail1"][2]:
                    errors.append(f"{glb_path.name}: facing backwards! Head.z={pos_map['Head'][2]:.3f} <= Tail1.z={pos_map['Tail1'][2]:.3f}")

        extra = ""
        if expected_clips:
            joints = sum(len(s.get("joints", [])) for s in skins)
            extra = f" | skins={len(skins)} joints={joints} clips={len(anims)}"
            if ext[1] > 5.0 or ext[1] < 0.4:
                errors.append(f"{glb_path.name}: unrealistic unit/animal height {ext[1]:.2f}m (ext={ext})")
        print(
            f"  {glb_path.name:28s} {size/1024:7.1f} KB | tris={tris:5d} | imgs={len(imgs)} | ext=({ext[0]:.2f}, {ext[1]:.2f}, {ext[2]:.2f})m{extra}"
        )

    all_glb_bytes = sum(p.stat().st_size for p in MODELS_DIR.glob("*.glb"))
    all_glb_count = len(list(MODELS_DIR.glob("*.glb")))
    all_icon_count = len(list(ICONS_DIR.glob("*.png")))
    print(f"\nVerified Japanese/World GLBs ({len(required_models)}): {jp_total_bytes / (1024 * 1024):.2f} MB")
    print(f"Total models/ directory: {all_glb_bytes / (1024 * 1024):.2f} MB across {all_glb_count} GLBs")
    print(f"Verified 46 Japan icons: {len(EXPECTED_46_JP_ICONS)} / 46 present (total icons/: {all_icon_count} PNGs)")

    if errors:
        print("\nVERIFICATION ERRORS:")
        for e in errors:
            print("  ERROR:", e)
        sys.exit(1)

    print("\nALL FEUDAL JAPAN + OKAMI ASSETS VERIFIED 100% PASS!")


if __name__ == "__main__":
    main()
