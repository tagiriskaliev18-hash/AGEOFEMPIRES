#!/usr/bin/env python3
"""
Fetch CC0 3D models, 2K PBR textures, and HDRI sky from Poly Haven API
into AOE3_Rust/raw_assets/polyhaven/ for Blender 5.3 packing & Bevy runtime.
Uses Python stdlib only (no pip required).
"""
import json
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "raw_assets" / "polyhaven"
HEADERS = {"User-Agent": "AOE3RustAssetFetcher/1.0 (CC0 game build)"}


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_file(url: str, dest: Path) -> str:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 100:
        return f"cached: {dest.name}"
    req = urllib.request.Request(url, headers=HEADERS)
    tmp = dest.with_suffix(dest.suffix + ".part")
    with urllib.request.urlopen(req, timeout=60) as resp, open(tmp, "wb") as f:
        while True:
            chunk = resp.read(65536)
            if not chunk:
                break
            f.write(chunk)
    tmp.replace(dest)
    return f"downloaded: {dest.name} ({dest.stat().st_size // 1024} KB)"


def collect_gltf_files(asset_id: str, res_pref=("1k", "2k")) -> list[tuple[str, Path]]:
    data = fetch_json(f"https://api.polyhaven.com/files/{asset_id}")
    gltf_block = data.get("gltf", {})
    chosen_res = None
    for r in res_pref:
        if r in gltf_block:
            chosen_res = r
            break
    if not chosen_res:
        chosen_res = next(iter(gltf_block.keys()), None)
    if not chosen_res:
        print(f"[WARN] No gltf found for {asset_id}")
        return []
    entry = gltf_block[chosen_res].get("gltf")
    if not entry:
        return []
    base_dir = OUT / "models" / asset_id
    tasks = [(entry["url"], base_dir / f"{asset_id}_{chosen_res}.gltf")]
    for rel_path, inc in entry.get("include", {}).items():
        tasks.append((inc["url"], base_dir / rel_path))
    return tasks


def collect_texture_files(asset_id: str, res_pref=("1k", "2k")) -> list[tuple[str, Path]]:
    data = fetch_json(f"https://api.polyhaven.com/files/{asset_id}")
    base_dir = OUT / "textures" / asset_id
    tasks = []
    # Prefer diffuse, nor_gl (OpenGL/glTF/Bevy Y+ normal), arm or rough
    wanted_maps = ["Diffuse", "nor_gl", "arm", "Rough", "AO", "Metal"]
    for m in wanted_maps:
        if m not in data:
            continue
        mblock = data[m]
        chosen_res = next((r for r in res_pref if r in mblock), next(iter(mblock.keys()), None))
        if not chosen_res:
            continue
        fmt_block = mblock[chosen_res]
        # Prefer jpg for Diffuse/arm/Rough/AO to keep size/load fast, png for nor_gl if available
        fmt_pref = ("png", "jpg") if m == "nor_gl" else ("jpg", "png")
        chosen_fmt = next((f for f in fmt_pref if f in fmt_block), None)
        if not chosen_fmt:
            continue
        url = fmt_block[chosen_fmt]["url"]
        ext = chosen_fmt
        tasks.append((url, base_dir / f"{m}.{ext}"))
    return tasks


def collect_hdri_files(asset_id: str, res_pref=("2k", "1k")) -> list[tuple[str, Path]]:
    data = fetch_json(f"https://api.polyhaven.com/files/{asset_id}")
    hblock = data.get("hdri", {})
    chosen_res = next((r for r in res_pref if r in hblock), next(iter(hblock.keys()), None))
    if not chosen_res:
        return []
    fmt_block = hblock[chosen_res]
    chosen_fmt = "hdr" if "hdr" in fmt_block else next(iter(fmt_block.keys()), None)
    if not chosen_fmt:
        return []
    url = fmt_block[chosen_fmt]["url"]
    return [(url, OUT / "hdri" / f"{asset_id}_{chosen_res}.{chosen_fmt}")]


def main():
    OUT.mkdir(parents=True, exist_ok=True)

    # Verified CC0 Poly Haven 3D models
    models = [
        ("cannon_01", ("2k", "1k")),
        ("fir_tree_01", ("1k", "2k")),
        ("fir_sapling_medium", ("1k", "2k")),
        ("jacaranda_tree", ("1k", "2k")),
        ("island_tree_01", ("1k", "2k")),
        ("boulder_01", ("1k", "2k")),
        ("coast_rocks_01", ("1k", "2k")),
        ("coastal_cliff_01", ("1k", "2k")),
        ("fern_02", ("1k", "2k")),
        ("grass_medium_01", ("1k", "2k")),
        ("Barrel_01", ("1k", "2k")),
        ("old_military_crate", ("1k", "2k")),
        ("Lantern_01", ("1k", "2k")),
    ]

    # Query available texture IDs to pick verified colonial + terrain PBR materials
    all_tex = fetch_json("https://api.polyhaven.com/assets?t=textures")
    tex_keys = set(all_tex.keys())

    desired_textures = {
        "grass": ["aerial_grass_rock", "grass_ground", "forest_ground_04", "brown_mud_leaves_01"],
        "mud": ["aerial_mud_1", "brown_mud_02", "mud_cracked_dry_03"],
        "sand": ["coast_sand_01", "sand_01", "aerial_beach_01", "beach_sand"],
        "road": ["cobblestone_05", "cobblestone_large_01", "cobblestone_floor_01", "medieval_blocks_05"],
        "rock": ["aerial_rocks_01", "rock_face_03", "cliff_side", "rock_04"],
        "brick": ["brick_wall_02", "red_brick", "brick_wall_001", "castle_brick_02_red"],
        "stone_wall": ["castle_wall_slates", "medieval_blocks_02", "stone_wall", "rough_block_wall"],
        "plaster": ["plastered_wall", "beige_wall_001", "painted_plaster_wall", "stucco_solution"],
        "wood": ["wood_planks", "dark_wooden_planks", "weathered_planks", "bark_brown_01"],
        "roof": ["roof_slates_02", "clay_roof_tiles", "roof_07", "roof_09"],
        "bark": ["bark_brown_01", "bark_willow"],
    }

    selected_tex = {}
    for role, candidates in desired_textures.items():
        found = next((c for c in candidates if c in tex_keys), None)
        if not found:
            # fallback substring search
            sub = role.split("_")[0]
            found = next((k for k in sorted(tex_keys) if sub in k), None)
        if found:
            selected_tex[role] = found
        else:
            print(f"[WARN] No texture match for role {role}")

    print("Selected Poly Haven PBR textures:", json.dumps(selected_tex, indent=2))
    (OUT / "manifest.json").write_text(json.dumps({"textures": selected_tex}, indent=2), encoding="utf-8")

    tasks: list[tuple[str, Path]] = []
    for asset_id, res_pref in models:
        try:
            tasks.extend(collect_gltf_files(asset_id, res_pref))
        except Exception as e:
            print(f"[WARN] Failed metadata for model {asset_id}: {e}")

    for role, asset_id in selected_tex.items():
        try:
            res_pref = ("2k", "1k") if role in ("grass", "road", "rock", "brick", "stone_wall", "roof") else ("1k", "2k")
            tex_tasks = collect_texture_files(asset_id, res_pref)
            # Also mirror into role folder path
            for url, dest in tex_tasks:
                tasks.append((url, OUT / "textures_by_role" / role / dest.name))
        except Exception as e:
            print(f"[WARN] Failed metadata for texture {asset_id}: {e}")

    try:
        tasks.extend(collect_hdri_files("autumn_field_puresky", ("2k", "1k")))
    except Exception as e:
        print(f"[WARN] Failed HDRI metadata: {e}")

    print(f"Downloading {len(tasks)} CC0 Poly Haven files with 8 threads...")
    ok = 0
    failed = 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = {pool.submit(download_file, url, dest): (url, dest) for url, dest in tasks}
        for fut in as_completed(futs):
            url, dest = futs[fut]
            try:
                msg = fut.result()
                ok += 1
                if ok <= 15 or ok % 15 == 0 or ok == len(tasks):
                    print(f"  [{ok}/{len(tasks)}] {msg}")
            except Exception as e:
                failed += 1
                print(f"  [ERR] {dest.name}: {e}")

    print(f"Poly Haven fetch complete: {ok} OK, {failed} failed.")
    if failed > 10:
        sys.exit(1)


if __name__ == "__main__":
    main()
