"""Verify all exported GLBs, animations, materials, textures, bounds, and HUD icons."""

from __future__ import annotations

import io
import json
from pathlib import Path
import re
import struct
import sys

from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
PUBLIC_ASSETS = REPO_ROOT / "game" / "public" / "assets"
MODELS_DIR = PUBLIC_ASSETS / "models"
ICONS_DIR = PUBLIC_ASSETS / "icons"

EXPECTED_UNIT_CLIPS = {
    "unit_villager.glb": {"Idle", "Walk", "Run", "Chop", "Mine", "Farm", "Forage", "Butcher", "Build", "Carry", "Attack", "Death"},
    "unit_swordsman.glb": {"Idle", "Walk", "Run", "Attack", "Attack2", "Death"},
    "unit_spearman.glb": {"Idle", "Walk", "Run", "Attack", "Attack2", "Death"},
    "unit_archer.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "unit_knight.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "unit_hero.glb": {"Idle", "Walk", "Run", "Attack", "Attack2", "Death"},
    "unit_trebuchet.glb": {"Idle", "Walk", "Attack", "Death"},
    "unit_rifleman.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "unit_machinegunner.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "unit_bazooka.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "unit_mortar.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "unit_tank.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "unit_exotrooper.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "unit_alien.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "unit_starfighter.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
    "unit_dreadnought.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
}

EXPECTED_VILLAGER_NODES = {
    "Tool_Axe",
    "Tool_Pick",
    "Tool_Hammer",
    "Tool_Hoe",
    "Tool_Knife",
    "Carry_Wood",
    "Carry_Ore",
    "Carry_Grain",
}

EXTRA_REQUIRED_ICONS = {
    "icons/age_imperial.png",
}

EXPECTED_ANIMAL_CLIPS = {
    "animal_deer.glb": {"Idle", "Walk", "Run", "Death"},
    "animal_sheep.glb": {"Idle", "Walk", "Run", "Death"},
    "animal_wolf.glb": {"Idle", "Walk", "Run", "Attack", "Death"},
}

EXPECTED_NATURE_STATIC = [
    "tree_oak.glb",
    "tree_pine.glb",
    "res_berry_bush.glb",
    "res_gold_mine.glb",
    "res_stone_mine.glb",
]

FOLIAGE_GLBS = {"tree_oak.glb", "tree_pine.glb", "res_berry_bush.glb"}


def parse_glb(path: Path):
    data = path.read_bytes()
    magic, version, _ = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, f"{path.name}: invalid magic {hex(magic)}"
    offset = 12
    gltf_json = None
    bin_chunk = b""
    while offset < len(data):
        chunk_len, chunk_type = struct.unpack_from("<II", data, offset)
        chunk_data = data[offset + 8: offset + 8 + chunk_len]
        if chunk_type == 0x4E4F534A:
            gltf_json = json.loads(chunk_data.decode("utf-8"))
        elif chunk_type == 0x004E4942:
            bin_chunk = chunk_data
        offset += 8 + chunk_len
    return len(data), gltf_json, bin_chunk


def read_accessor(gltf, bin_chunk, acc_idx):
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    comp_map = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
    type_counts = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
    fmt_char, comp_size = comp_map[acc["componentType"]]
    n_comp = type_counts[acc["type"]]
    stride = bv.get("byteStride", comp_size * n_comp)
    base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    vals = []
    for i in range(acc["count"]):
        item = struct.unpack_from("<" + fmt_char * n_comp, bin_chunk, base + i * stride)
        vals.append(item[0] if n_comp == 1 else item)
    return vals


def compute_bounds(gltf, bin_chunk):
    nodes = gltf.get("nodes", [])
    parents = {}
    for idx, n in enumerate(nodes):
        for c in n.get("children", []):
            parents[c] = idx

    def node_local(n):
        if "matrix" in n:
            m = n["matrix"]
            return [m[0:4], m[4:8], m[8:12], m[12:16]]
        tx, ty, tz = n.get("translation", [0.0, 0.0, 0.0])
        rx, ry, rz, rw = n.get("rotation", [0.0, 0.0, 0.0, 1.0])
        sx, sy, sz = n.get("scale", [1.0, 1.0, 1.0])
        xx, yy, zz = rx * rx, ry * ry, rz * rz
        xy, xz, yz = rx * ry, rx * rz, ry * rz
        wx, wy, wz = rw * rx, rw * ry, rw * rz
        return [
            [(1 - 2 * (yy + zz)) * sx, 2 * (xy - wz) * sy, 2 * (xz + wy) * sz, tx],
            [2 * (xy + wz) * sx, (1 - 2 * (xx + zz)) * sy, 2 * (yz - wx) * sz, ty],
            [2 * (xz - wy) * sx, 2 * (yz + wx) * sy, (1 - 2 * (xx + yy)) * sz, tz],
            [0.0, 0.0, 0.0, 1.0],
        ]

    def mul(a, b):
        return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]

    def wm(idx):
        m = node_local(nodes[idx])
        return mul(wm(parents[idx]), m) if idx in parents else m

    def read_mat4(acc_idx):
        out = []
        for m in read_accessor(gltf, bin_chunk, acc_idx):
            out.append([
                [m[0], m[4], m[8], m[12]],
                [m[1], m[5], m[9], m[13]],
                [m[2], m[6], m[10], m[14]],
                [m[3], m[7], m[11], m[15]],
            ])
        return out

    mins = [float("inf")] * 3
    maxs = [float("-inf")] * 3
    for idx, n in enumerate(nodes):
        if "mesh" not in n:
            continue
        if "skin" in n:
            sk = gltf["skins"][n["skin"]]
            if "inverseBindMatrices" in sk and sk.get("joints"):
                ibms = read_mat4(sk["inverseBindMatrices"])
                w = mul(wm(sk["joints"][0]), ibms[0])
            else:
                w = [[1.0 if i == j else 0.0 for j in range(4)] for i in range(4)]
        else:
            w = wm(idx)
        for prim in gltf["meshes"][n["mesh"]].get("primitives", []):
            pts = read_accessor(gltf, bin_chunk, prim["attributes"]["POSITION"])
            for p in pts:
                for k in range(3):
                    val = w[k][0] * p[0] + w[k][1] * p[1] + w[k][2] * p[2] + w[k][3]
                    mins[k] = min(mins[k], val)
                    maxs[k] = max(maxs[k], val)
    return tuple(maxs[k] - mins[k] for k in range(3))


def compute_node_world_positions(gltf) -> dict[str, tuple[float, float, float]]:
    nodes = gltf.get("nodes", [])
    parents = {}
    for idx, n in enumerate(nodes):
        for c in n.get("children", []):
            parents[c] = idx

    def node_local(n):
        if "matrix" in n:
            m = n["matrix"]
            return [m[0:4], m[4:8], m[8:12], m[12:16]]
        tx, ty, tz = n.get("translation", [0.0, 0.0, 0.0])
        rx, ry, rz, rw = n.get("rotation", [0.0, 0.0, 0.0, 1.0])
        sx, sy, sz = n.get("scale", [1.0, 1.0, 1.0])
        xx, yy, zz = rx * rx, ry * ry, rz * rz
        xy, xz, yz = rx * ry, rx * rz, ry * rz
        wx, wy, wz = rw * rx, rw * ry, rw * rz
        return [
            [(1 - 2 * (yy + zz)) * sx, 2 * (xy - wz) * sy, 2 * (xz + wy) * sz, tx],
            [2 * (xy + wz) * sx, (1 - 2 * (xx + zz)) * sy, 2 * (yz - wx) * sz, ty],
            [2 * (xz - wy) * sx, 2 * (yz + wx) * sy, (1 - 2 * (xx + yy)) * sz, tz],
            [0.0, 0.0, 0.0, 1.0],
        ]

    def mul(a, b):
        return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]

    def wm(idx):
        m = node_local(nodes[idx])
        return mul(wm(parents[idx]), m) if idx in parents else m

    pos_map = {}
    for idx, n in enumerate(nodes):
        name = n.get("name")
        if name:
            w = wm(idx)
            pos_map[name] = (w[0][3], w[1][3], w[2][3])
    return pos_map


def extract_ts_asset_paths() -> tuple[set[str], set[str]]:
    """Extract every models/*.glb and icons/*.png path referenced in game/src/data/*.ts."""
    models = set()
    icons = set()
    data_dir = REPO_ROOT / "game" / "src" / "data"
    for ts in data_dir.glob("*.ts"):
        txt = ts.read_text(encoding="utf-8")
        for m in re.findall(r"models/[a-zA-Z0-9_]+\.glb", txt):
            models.add(m)
        for ic in re.findall(r"icons/[a-zA-Z0-9_]+\.png", txt):
            icons.add(ic)
    return models, icons


def main():
    errors = []
    ts_models, ts_icons = extract_ts_asset_paths()

    required_models = set(ts_models)
    required_models.add("models/bldg_scaffolding.glb")
    for k in EXPECTED_UNIT_CLIPS:
        required_models.add(f"models/{k}")
    for k in EXPECTED_ANIMAL_CLIPS:
        required_models.add(f"models/{k}")
    for k in EXPECTED_NATURE_STATIC:
        required_models.add(f"models/{k}")

    required_icons = set(ts_icons) | EXTRA_REQUIRED_ICONS
    print(f"Checking {len(required_models)} required GLB models and {len(required_icons)} icons ...")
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
                if im.size[0] < 64 or im.size[1] < 64:
                    errors.append(f"TINY ICON: {rel} {im.size}")

    total_glb_bytes = 0
    for glb_path in sorted(MODELS_DIR.glob("*.glb")):
        size, gltf, bin_c = parse_glb(glb_path)
        total_glb_bytes += size
        tris = sum(
            gltf["accessors"][prim["indices"]]["count"] // 3
            for mesh in gltf.get("meshes", [])
            for prim in mesh.get("primitives", [])
            if "indices" in prim
        )
        ext = compute_bounds(gltf, bin_c)
        mats = gltf.get("materials", [])
        imgs = gltf.get("images", [])
        skins = gltf.get("skins", [])
        anims = gltf.get("animations", [])
        clip_names = {a.get("name") for a in anims}

        # Check images are not 4x4 placeholders; verify player-color RGBA on key assets
        for idx, img in enumerate(imgs):
            bv = gltf["bufferViews"][img["bufferView"]]
            raw = bin_c[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]]
            im = Image.open(io.BytesIO(raw))
            if im.size[0] <= 4 and im.size[1] <= 4 and "null" not in img.get("name", "").lower():
                errors.append(f"{glb_path.name}: image[{idx}] {img.get('name')} is {im.size} placeholder!")
            if glb_path.name in ("bldg_anglo_tc.glb", "unit_swordsman.glb", "tree_oak.glb") and (
                "struct" in img.get("name", "") and "norm" not in img.get("name", "") and "spec" not in img.get("name", "")
                or "chainmail" in img.get("name", "")
                or "tree_oak_a" in img.get("name", "")
            ):
                if "A" not in im.getbands() or im.getchannel("A").getextrema()[0] >= 255:
                    errors.append(f"{glb_path.name}: diffuse image '{img.get('name')}' lost alpha channel ({im.mode})!")

        # Check material alphaMode
        if glb_path.name in FOLIAGE_GLBS:
            if not any(m.get("alphaMode") == "MASK" for m in mats):
                errors.append(f"{glb_path.name}: foliage missing alphaMode=MASK material!")
        else:
            for m in mats:
                if m.get("alphaMode", "OPAQUE") != "OPAQUE":
                    errors.append(f"{glb_path.name}: material '{m.get('name')}' has alphaMode={m.get('alphaMode')} (expected OPAQUE)")

        # Check expected skins & animation clips
        expected_clips = EXPECTED_UNIT_CLIPS.get(glb_path.name) or EXPECTED_ANIMAL_CLIPS.get(glb_path.name)
        if expected_clips:
            if not skins or sum(len(s.get("joints", [])) for s in skins) == 0:
                errors.append(f"{glb_path.name}: missing skin/joints!")
            missing_clips = expected_clips - clip_names
            if missing_clips:
                errors.append(f"{glb_path.name}: missing animation clips {sorted(missing_clips)} (has {sorted(clip_names)})")

        # Special check for unit_knight.glb: must have >= 2 skins (horse + rider) and matching clip durations!
        if glb_path.name == "unit_knight.glb":
            if len(skins) < 2:
                errors.append(f"unit_knight.glb: expected 2 skins (horse + rider), got {len(skins)}")
            else:
                horse_joints = set(skins[0].get("joints", []))
                rider_joints = set(skins[1].get("joints", []))
                for a in anims:
                    ch_count = len(a.get("channels", []))
                    if ch_count < 400:
                        errors.append(f"unit_knight.glb clip '{a.get('name')}': only {ch_count} channels (expected horse+rider merged!)")
                    h_dur = 0.0
                    r_dur = 0.0
                    samplers = a.get("samplers", [])
                    for ch in a.get("channels", []):
                        tnode = ch.get("target", {}).get("node")
                        times = read_accessor(gltf, bin_c, samplers[ch["sampler"]]["input"])
                        tmax = times[-1] if times else 0.0
                        if tnode in horse_joints:
                            h_dur = max(h_dur, tmax)
                        elif tnode in rider_joints:
                            r_dur = max(r_dur, tmax)
                    if abs(h_dur - r_dur) >= 0.05:
                        errors.append(f"unit_knight.glb clip '{a.get('name')}': horse_dur={h_dur:.4f}s != rider_dur={r_dur:.4f}s")
                    if a.get("name") == "Run" and h_dur < 0.50:
                        errors.append(f"unit_knight.glb Run horse_dur={h_dur:.4f}s (expected ~0.667s)")

        # Special check for unit_villager.glb: switchable tools & carry props
        if glb_path.name == "unit_villager.glb":
            node_names = {n.get("name") for n in gltf.get("nodes", []) if n.get("name")}
            missing_nodes = EXPECTED_VILLAGER_NODES - node_names
            if missing_nodes:
                errors.append(f"unit_villager.glb: missing tool/carry nodes {sorted(missing_nodes)}")

        # Special check for animal_sheep.glb: Head must face +Z (Head.z > Tail.z)
        if glb_path.name == "animal_sheep.glb":
            pos_map = compute_node_world_positions(gltf)
            if "Head" in pos_map and "Tail" in pos_map:
                if pos_map["Head"][2] <= pos_map["Tail"][2]:
                    errors.append(f"animal_sheep.glb: facing backwards! Head.z={pos_map['Head'][2]:.3f} <= Tail.z={pos_map['Tail'][2]:.3f}")
            else:
                errors.append("animal_sheep.glb: missing Head or Tail node for orientation check!")

        # Special check for animal_wolf.glb: rest height ~0.85m and no animated scale blowout
        if glb_path.name == "animal_wolf.glb":
            if ext[1] < 0.70 or ext[1] > 1.05:
                errors.append(f"animal_wolf.glb: height {ext[1]:.2f}m out of expected ~0.85m range")

        extra = ""
        if expected_clips:
            joints = sum(len(s.get("joints", [])) for s in skins)
            extra = f" | skins={len(skins)} joints={joints} clips={len(anims)}"
            if ext[1] > 5.0 or ext[1] < 0.4:
                errors.append(f"{glb_path.name}: unrealistic unit/animal height {ext[1]:.2f}m (ext={ext})")
        if glb_path.name in ("res_gold_mine.glb", "res_stone_mine.glb") and ext[0] < 2.0:
            errors.append(f"{glb_path.name}: tiny mine extent {ext}")
        print(
            f"  {glb_path.name:24s} {size/1024:7.1f} KB | tris={tris:5d} | imgs={len(imgs)} | ext=({ext[0]:.2f}, {ext[1]:.2f}, {ext[2]:.2f})m{extra}"
        )

    total_mb = total_glb_bytes / (1024 * 1024)
    glb_count = len(list(MODELS_DIR.glob("*.glb")))
    icon_count = len(list(ICONS_DIR.glob("*.png")))
    print(f"\nTotal models/ size: {total_mb:.2f} MB across {glb_count} GLBs")
    print(f"Total icons/ count: {icon_count} PNGs")
    if glb_count < 57:
        errors.append(f"Expected >= 57 GLBs, found {glb_count}")
    if icon_count < 60:
        errors.append(f"Expected >= 60 PNG icons, found {icon_count}")
    if total_mb >= 45.0:
        errors.append(f"Total models size {total_mb:.2f} MB exceeds 45 MB budget!")

    if errors:
        print("\nVERIFICATION ERRORS:")
        for e in errors:
            print("  ERROR:", e)
        sys.exit(1)

    print("\nALL ASSETS VERIFIED CLEANLY!")


if __name__ == "__main__":
    main()
