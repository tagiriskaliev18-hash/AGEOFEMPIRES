"""Production asset pipeline orchestrator:
1. Parallel-downloads all required 0 A.D. / Millennium A.D. raw assets into cache.
2. Converts .dds -> .png and creates resolution-capped, RGB-stripped normal/spec/AO textures.
3. Installs real 0 A.D. / Millennium A.D. civ emblems, age icons, and tech icons into game/public/assets/icons/.
4. Invokes Blender 5.3 headless (blender_export_all.py) to export all GLBs and render EEVEE HUD icons.
5. Invokes verify_all_assets.py to validate every model, animation clip, material, and icon.
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import os
from pathlib import Path
import subprocess
import sys
import urllib.request

from PIL import Image, ImageDraw, ImageFilter

REPO_ROOT = Path(__file__).resolve().parents[2]
PIPELINE_DIR = Path(__file__).resolve().parent
MANIFEST_PATH = Path(
    r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch\asset_manifest.json"
)
RAW_CACHE_DIR = Path(
    r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch\raw_0ad_cache"
)
OPT_TEX_DIR = Path(
    r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch\opt_textures"
)
BLENDER_EXE = Path(r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")

PUBLIC_ASSETS_DIR = REPO_ROOT / "game" / "public" / "assets"
MODELS_OUT_DIR = PUBLIC_ASSETS_DIR / "models"
ICONS_OUT_DIR = PUBLIC_ASSETS_DIR / "icons"

SOURCES = {
    "millenniumad": "https://raw.githubusercontent.com/0ADMods/millenniumad/master",
    "0ad": "https://raw.githubusercontent.com/0ad/0ad/master/binaries/data/mods/public",
}

# Extra raw files beyond asset_manifest.json (e.g. extra archery/wall variants + real UI icons)
EXTRA_RAW_FILES = [
    # Extra archery/wall/civilization variants
    ("millenniumad", "art/meshes/structural/caro_wall_long.dae"),
    ("millenniumad", "art/textures/skins/structural/ao/caro_wall_medium.png"),
    ("millenniumad", "art/meshes/structural/byza_wall_long.dae"),
    ("millenniumad", "art/textures/skins/structural/ao/byza_wall_long.png"),
    ("millenniumad", "art/meshes/structural/byza_range.dae"),
    ("millenniumad", "art/meshes/props/byza_range_roof.dae"),
    ("millenniumad", "art/textures/skins/structural/ao/byza_range.png"),
    # Real 0 A.D. / Millennium A.D. HUD icons (emblems, age phases, techs)
    ("millenniumad", "art/textures/ui/session/portraits/emblems/emblem_anglo.png"),
    ("millenniumad", "art/textures/ui/session/portraits/emblems/emblem_carolingians.png"),
    ("millenniumad", "art/textures/ui/session/portraits/emblems/emblem_byzantines.png"),
    ("0ad", "art/textures/ui/session/portraits/technologies/village_phase.png"),
    ("0ad", "art/textures/ui/session/portraits/technologies/town_phase.png"),
    ("0ad", "art/textures/ui/session/portraits/technologies/city_phase.png"),
    ("0ad", "art/textures/ui/session/portraits/technologies/loom.png"),
    ("0ad", "art/textures/ui/session/portraits/technologies/wood_axe_02.png"),
    ("0ad", "art/textures/ui/session/portraits/technologies/forging.png"),
    ("0ad", "art/textures/ui/session/portraits/technologies/armor_lamellar_iron.png"),
    ("0ad", "art/textures/ui/session/portraits/technologies/arrow.png"),
    ("0ad", "art/textures/ui/session/portraits/technologies/stone_blocks.png"),
    ("0ad", "art/textures/ui/session/portraits/technologies/sword_02.png"),
    ("0ad", "art/textures/ui/session/portraits/technologies/husbandry_horses.png"),
    ("0ad", "art/textures/ui/session/portraits/technologies/murder_holes.png"),
    # Villager gather/carry animations & tools
    ("0ad", "art/animation/biped/gatherer/gather_berries.dae"),
    ("0ad", "art/animation/biped/gatherer/gather_meat.dae"),
    ("0ad", "art/animation/biped/gatherer/carry_ore_m.dae"),
    ("0ad", "art/animation/biped/gatherer/carry_grain_m.dae"),
    ("0ad", "art/meshes/props/tool_hoe.dae"),
    ("0ad", "art/meshes/props/weapons/dagger_01.dae"),
    ("0ad", "art/meshes/props/shuttle_wood.dae"),
    ("0ad", "art/textures/skins/props/wood_e.png"),
    ("0ad", "art/meshes/props/special/metal_block.dae"),
    ("0ad", "art/textures/skins/props/shuttle_blocks.png"),
    ("0ad", "art/textures/skins/props/shuttle_blocks_norm.png"),
    ("0ad", "art/textures/skins/props/shuttle_blocks_spec.png"),
    ("0ad", "art/meshes/props/special/luggage_female_back.dae"),
    ("0ad", "art/textures/skins/props/basket_iber_1.dds"),
    ("0ad", "art/meshes/props/berry_basket.dae"),
    ("0ad", "art/textures/skins/props/basket_rome_1.dds"),
    # Infantry Attack2 & Crossbowman animations (for Modern/Future ranged infantry)
    ("0ad", "art/animation/biped/infantry/swordsman/attack_melee_shield_02.dae"),
    ("0ad", "art/animation/biped/infantry/spearman/attack_melee_smallshield.dae"),
    ("0ad", "art/animation/biped/infantry/crossbowman/idle_ready.dae"),
    ("0ad", "art/animation/biped/infantry/crossbowman/jog_ready.dae"),
    ("0ad", "art/animation/biped/infantry/crossbowman/run_ready.dae"),
    ("0ad", "art/animation/biped/infantry/crossbowman/attack_ranged.dae"),
    # Millennium A.D. Monasteries / Churches
    ("millenniumad", "art/meshes/structural/anglo_wonder.dae"),
    ("millenniumad", "art/meshes/props/anglo_wonder_roof_1.dae"),
    ("millenniumad", "art/meshes/props/anglo_wonder_roof_2.dae"),
    ("millenniumad", "art/textures/skins/structural/ao/anglo_wonder.png"),
    ("0ad", "art/textures/skins/structural/hele_struct.dds"),
    ("0ad", "art/textures/skins/structural/hele_struct_norm.png"),
    ("0ad", "art/textures/skins/structural/hele_struct_spec.png"),
    ("millenniumad", "art/meshes/structural/anglo_hc.dae"),
    ("millenniumad", "art/textures/skins/structural/ao/anglo_hc_ao.png"),
    ("millenniumad", "art/meshes/structural/caro_church.dae"),
    ("millenniumad", "art/textures/skins/structural/caro_struct_b_norm.png"),
    ("millenniumad", "art/textures/skins/structural/caro_struct_02_spec.png"),
    ("millenniumad", "art/textures/skins/structural/ao/caro_church.png"),
    ("millenniumad", "art/meshes/structural/byza_church_02.dae"),
    ("millenniumad", "art/meshes/props/byza_church_02_roof.dae"),
    ("millenniumad", "art/meshes/props/byza_church_02_dome.dae"),
    ("millenniumad", "art/textures/skins/structural/byza/byza_struct_02.png"),
    ("millenniumad", "art/textures/skins/structural/byza/byza_struct_02_norm.png"),
    ("millenniumad", "art/textures/skins/structural/byza/byza_struct_02_spec.png"),
    ("millenniumad", "art/textures/skins/structural/ao/byza_church_ao.png"),
]

# Static 2D UI icon mappings (real 0 A.D. / Millennium A.D. portraits -> game/public/assets/icons/*.png)
UI_ICON_MAPPINGS = {
    "civ_britons.png": ("millenniumad", "art/textures/ui/session/portraits/emblems/emblem_anglo.png"),
    "civ_franks.png": ("millenniumad", "art/textures/ui/session/portraits/emblems/emblem_carolingians.png"),
    "civ_byzantines.png": ("millenniumad", "art/textures/ui/session/portraits/emblems/emblem_byzantines.png"),
    "age_feudal.png": ("0ad", "art/textures/ui/session/portraits/technologies/village_phase.png"),
    "age_castle.png": ("0ad", "art/textures/ui/session/portraits/technologies/town_phase.png"),
    "age_imperial.png": ("0ad", "art/textures/ui/session/portraits/technologies/city_phase.png"),
    "tech_loom.png": ("0ad", "art/textures/ui/session/portraits/technologies/loom.png"),
    "tech_double_bit_axe.png": ("0ad", "art/textures/ui/session/portraits/technologies/wood_axe_02.png"),
    "tech_forging.png": ("0ad", "art/textures/ui/session/portraits/technologies/forging.png"),
    "tech_scale_mail.png": ("0ad", "art/textures/ui/session/portraits/technologies/armor_lamellar_iron.png"),
    "tech_fletching.png": ("0ad", "art/textures/ui/session/portraits/technologies/arrow.png"),
    "tech_masonry.png": ("0ad", "art/textures/ui/session/portraits/technologies/stone_blocks.png"),
    "tech_iron_casting.png": ("0ad", "art/textures/ui/session/portraits/technologies/sword_02.png"),
    "tech_bloodlines.png": ("0ad", "art/textures/ui/session/portraits/technologies/husbandry_horses.png"),
    "tech_murder_holes.png": ("0ad", "art/textures/ui/session/portraits/technologies/murder_holes.png"),
}


def collect_manifest_files(manifest: dict) -> set[tuple[str, str]]:
    """Walk asset_manifest.json recursively and collect all (repo, path) asset pairs."""
    items: set[tuple[str, str]] = set()

    def walk(node):
        if isinstance(node, dict):
            if "repo" in node and "path" in node and isinstance(node["path"], str):
                items.add((node["repo"], node["path"]))
            for v in node.values():
                walk(v)
        elif isinstance(node, list):
            for v in node:
                walk(v)

    walk(manifest)
    for pair in EXTRA_RAW_FILES:
        items.add(pair)
    return items


def download_one(repo: str, rel_path: str) -> tuple[str, str, int, str]:
    url = f"{SOURCES[repo]}/{rel_path}"
    dst = RAW_CACHE_DIR / repo / rel_path
    if dst.exists() and dst.stat().st_size > 0:
        return (repo, rel_path, dst.stat().st_size, "CACHED")
    dst.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    dst.write_bytes(data)
    return (repo, rel_path, len(data), "OK")


def download_all(pairs: set[tuple[str, str]]) -> list[tuple[str, str, str]]:
    failures = []
    sorted_pairs = sorted(pairs)
    print(f"[1/5] Downloading {len(sorted_pairs)} raw source files into {RAW_CACHE_DIR} ...")
    with ThreadPoolExecutor(max_workers=12) as pool:
        futs = {pool.submit(download_one, r, p): (r, p) for r, p in sorted_pairs}
        ok_count = 0
        cached_count = 0
        for fut in as_completed(futs):
            r, p = futs[fut]
            try:
                _, _, sz, status = fut.result()
                if status == "CACHED":
                    cached_count += 1
                else:
                    ok_count += 1
            except Exception as exc:
                failures.append((r, p, str(exc)))
                print(f"  FAIL {r}/{p}: {exc}")
    print(f"  Done: {ok_count} downloaded, {cached_count} cached, {len(failures)} failed.")
    return failures


def optimize_textures(pairs: set[tuple[str, str]]):
    """Convert .dds -> .png and build resolution-capped texture variants for compact GLBs."""
    print(f"[2/5] Optimizing textures into {OPT_TEX_DIR} ...")
    tex_exts = {".png", ".dds", ".jpg", ".jpeg", ".tga"}

    def make_variant(src: Path, dst: Path, max_dim: int, force_rgb: bool = False):
        if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
            if not force_rgb:
                return
            with Image.open(dst) as existing:
                if existing.mode == "RGB":
                    return
        dst.parent.mkdir(parents=True, exist_ok=True)
        with Image.open(src) as im:
            if force_rgb:
                im = im.convert("RGB")
            elif im.mode not in ("RGB", "RGBA", "L"):
                im = im.convert("RGBA")

            w, h = im.size
            if max(w, h) > max_dim:
                scale = max_dim / max(w, h)
                nw, nh = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
                im = im.resize((nw, nh), Image.Resampling.LANCZOS)
            im.save(dst, format="PNG", optimize=True)

    count = 0
    for repo, rel_path in sorted(pairs):
        if "ui/session/portraits" in rel_path:
            continue
        ext = Path(rel_path).suffix.lower()
        if ext not in tex_exts:
            continue
        src = RAW_CACHE_DIR / repo / rel_path
        if not src.exists():
            continue

        rel_png = Path(rel_path).with_suffix(".png")
        lower = rel_path.lower()

        if "structural/ao/" in lower:
            # AO maps on UV1: 256px RGB (OpenImageIO WebP encoder requires 3-channel RGB, not 1-channel L)
            make_variant(src, OPT_TEX_DIR / "std" / repo / rel_png, 256, force_rgb=True)
        elif "_norm" in lower or "default_norm" in lower:
            # Normal maps: strip unused parallax alpha channel -> RGB 512px (saves ~50% bytes)
            make_variant(src, OPT_TEX_DIR / "std" / repo / rel_png, 512, force_rgb=True)
        elif "_spec" in lower or "null_black" in lower or "null_white" in lower:
            # Specular maps: RGB 256px
            make_variant(src, OPT_TEX_DIR / "std" / repo / rel_png, 256, force_rgb=True)
        else:
            # Diffuse textures: keep RGBA intact!
            # Generate 512px std variant (for standard buildings, units, nature)
            make_variant(src, OPT_TEX_DIR / "std" / repo / rel_png, 512)
            # Also generate 1024px high variant for flagship TCs/Castles
            if "structural/" in lower:
                make_variant(src, OPT_TEX_DIR / "hq" / repo / rel_png, 1024)
        count += 1
    print(f"  Optimized {count} source textures (RGBA preserved on diffuse/foliage, RGB on norm/spec, L on AO).")


def install_ui_icons():
    """Copy & resize real 0 A.D. / Millennium A.D. emblems, age icons, and tech icons to 160x160 PNGs."""
    print(f"[3/5] Installing 15 civ/age/tech HUD icons into {ICONS_OUT_DIR} ...")
    ICONS_OUT_DIR.mkdir(parents=True, exist_ok=True)
    for out_name, (repo, rel_path) in UI_ICON_MAPPINGS.items():
        src = RAW_CACHE_DIR / repo / rel_path
        dst = ICONS_OUT_DIR / out_name
        if not src.exists():
            raise FileNotFoundError(f"Missing UI icon source: {src}")
        with Image.open(src) as im:
            im = im.convert("RGBA").resize((160, 160), Image.Resampling.LANCZOS)
            im.save(dst, format="PNG", optimize=True)
    print("  Installed 15 civ/age/tech icons.")


def _make_emblem_canvas(bg_inner: tuple[int, int, int], bg_outer: tuple[int, int, int], rim_col: tuple[int, int, int]) -> Image.Image:
    """Create a 320x320 supersampled heraldic/tech badge with radial vignette and beveled frame."""
    import math
    size = 320
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = img.load()
    cx = cy = size * 0.5
    max_r = size * 0.47
    for y in range(size):
        for x in range(size):
            dx = x - cx
            dy = y - cy
            d = math.hypot(dx, dy)
            t = min(1.0, d / max_r)
            r = int(bg_inner[0] * (1.0 - t) + bg_outer[0] * t)
            g = int(bg_inner[1] * (1.0 - t) + bg_outer[1] * t)
            b = int(bg_inner[2] * (1.0 - t) + bg_outer[2] * t)
            # Subtle diagonal sheen
            sheen = max(0.0, 1.0 - abs((x + y) / size - 0.65) * 3.0) * 18
            px[x, y] = (min(255, int(r + sheen)), min(255, int(g + sheen)), min(255, int(b + sheen)), 255)
    draw = ImageDraw.Draw(img)
    # Outer metallic bevel frame
    draw.rectangle([4, 4, size - 5, size - 5], outline=rim_col, width=8)
    draw.rectangle([14, 14, size - 15, size - 15], outline=(255, 240, 200, 90), width=2)
    return img


def generate_authored_icons():
    """Generate 12 crisp 160x160 RGBA emblem icons for Ages IV-IX and new Millennium I-III techs."""
    import math
    print(f"[3b/5] Generating 12 authored age/tech emblem PNGs into {ICONS_OUT_DIR} ...")
    ICONS_OUT_DIR.mkdir(parents=True, exist_ok=True)

    def save_ss(img: Image.Image, name: str):
        out = img.resize((160, 160), Image.Resampling.LANCZOS)
        out.save(ICONS_OUT_DIR / name, format="PNG", optimize=True)

    def draw_gear(draw: ImageDraw.ImageDraw, cx: float, cy: float, r_outer: float, r_inner: float, teeth: int, fill, outline=None):
        pts = []
        for i in range(teeth * 2):
            ang = i * math.pi / teeth
            r = r_outer if i % 2 == 0 else r_inner
            pts.append((cx + math.cos(ang - 0.14) * r, cy + math.sin(ang - 0.14) * r))
            pts.append((cx + math.cos(ang + 0.14) * r, cy + math.sin(ang + 0.14) * r))
        draw.polygon(pts, fill=fill, outline=outline)

    # 1. age_4.png — Industrial Age (brass gear + factory smokestack)
    im = _make_emblem_canvas((112, 68, 28), (38, 24, 14), (214, 158, 66, 255))
    d = ImageDraw.Draw(im)
    draw_gear(d, 175, 175, 92, 70, 10, (186, 138, 56, 255), (60, 36, 16, 255))
    d.ellipse([130, 130, 220, 220], fill=(48, 30, 18, 255), outline=(235, 185, 88, 255), width=5)
    # Smokestack & plume
    d.polygon([(74, 256), (92, 92), (124, 92), (140, 256)], fill=(195, 92, 52, 255), outline=(45, 22, 12, 255))
    d.rectangle([86, 84, 130, 100], fill=(225, 192, 118, 255))
    d.ellipse([96, 36, 152, 78], fill=(220, 214, 200, 190))
    d.ellipse([128, 22, 192, 64], fill=(200, 195, 185, 140))
    save_ss(im, "age_4.png")

    # 2. age_5.png — Armor Age (olive armored tank turret + steel shield chevron)
    im = _make_emblem_canvas((74, 88, 62), (26, 32, 24), (175, 186, 135, 255))
    d = ImageDraw.Draw(im)
    d.polygon([(160, 42), (262, 82), (246, 208), (160, 276), (74, 208), (58, 82)], fill=(54, 64, 48, 255), outline=(205, 212, 162, 255), width=6)
    # Tank silhouette
    d.polygon([(78, 190), (242, 190), (224, 222), (96, 222)], fill=(140, 152, 112, 255), outline=(28, 34, 22, 255))
    d.polygon([(110, 144), (206, 144), (218, 184), (98, 184)], fill=(168, 180, 132, 255), outline=(28, 34, 22, 255))
    d.rectangle([196, 154, 276, 170], fill=(215, 222, 185, 255), outline=(30, 34, 24, 255))
    for wx in (110, 142, 174, 206):
        d.ellipse([wx - 11, 196, wx + 11, 218], fill=(60, 68, 48, 255), outline=(210, 215, 175, 255), width=2)
    save_ss(im, "age_5.png")

    # 3. age_6.png — Total War Age (crimson star + crossed artillery shells)
    im = _make_emblem_canvas((124, 34, 34), (36, 14, 16), (225, 184, 92, 255))
    d = ImageDraw.Draw(im)
    # Crossed shells
    for sign in (-1, 1):
        cx, cy = 160, 165
        ang = math.radians(40 * sign)
        ca, sa = math.cos(ang), math.sin(ang)
        pts = []
        for lx, ly in [(-18, 95), (18, 95), (18, -55), (0, -98), (-18, -55)]:
            pts.append((cx + lx * ca - ly * sa, cy + lx * sa + ly * ca))
        d.polygon(pts, fill=(216, 174, 84, 255), outline=(42, 24, 16, 255))
    # Bold 5-point star in center
    spts = []
    for i in range(10):
        a = -math.pi / 2 + i * math.pi / 5
        r = 68 if i % 2 == 0 else 28
        spts.append((160 + math.cos(a) * r, 160 + math.sin(a) * r))
    d.polygon(spts, fill=(232, 62, 52, 255), outline=(255, 226, 140, 255), width=4)
    save_ss(im, "age_6.png")

    # 4. age_7.png — Orbital Age (deep space navy + cyan orbital ring & rocket)
    im = _make_emblem_canvas((24, 68, 128), (10, 20, 44), (82, 218, 255, 255))
    d = ImageDraw.Draw(im)
    d.arc([44, 98, 276, 222], start=0, end=360, fill=(72, 228, 255, 220), width=8)
    d.ellipse([108, 108, 212, 212], fill=(38, 108, 182, 255), outline=(142, 240, 255, 255), width=4)
    # Sleek orbital rocket rising
    d.polygon([(160, 42), (184, 118), (178, 205), (142, 205), (136, 118)], fill=(235, 245, 255, 255), outline=(24, 52, 92, 255))
    d.polygon([(142, 168), (114, 218), (142, 204)], fill=(56, 198, 248, 255))
    d.polygon([(178, 168), (206, 218), (178, 204)], fill=(56, 198, 248, 255))
    d.polygon([(148, 208), (172, 208), (160, 268)], fill=(110, 246, 255, 255))
    save_ss(im, "age_7.png")

    # 5. age_8.png — Aeroflot & Contact Age (swept starfighter + alien pulsar)
    im = _make_emblem_canvas((44, 42, 118), (16, 14, 42), (138, 198, 255, 255))
    d = ImageDraw.Draw(im)
    # Alien pulsar rings
    d.ellipse([66, 66, 254, 254], outline=(168, 98, 248, 160), width=4)
    # Swept delta starfighter
    d.polygon([(160, 44), (202, 152), (272, 218), (192, 206), (160, 246), (128, 206), (48, 218), (118, 152)], fill=(215, 232, 255, 255), outline=(40, 68, 130, 255), width=4)
    d.polygon([(160, 82), (174, 144), (160, 164), (146, 144)], fill=(56, 225, 255, 255))
    save_ss(im, "age_8.png")

    # 6. age_9.png — Galactic Age (radiant gold & cyan galactic spiral crown)
    im = _make_emblem_canvas((88, 52, 132), (18, 12, 38), (248, 204, 88, 255))
    d = ImageDraw.Draw(im)
    for arm in range(4):
        base_a = arm * math.pi * 0.5
        pts = []
        for s in range(28):
            t = s / 27.0
            r = 16 + t * 114
            ang = base_a + t * 2.1
            pts.append((160 + math.cos(ang) * r, 160 + math.sin(ang) * r))
        d.line(pts, fill=(102, 236, 255, 220), width=9)
    d.ellipse([126, 126, 194, 194], fill=(255, 232, 135, 255), outline=(255, 255, 255, 255), width=4)
    d.ellipse([142, 142, 178, 178], fill=(255, 255, 255, 255))
    save_ss(im, "age_9.png")

    # 7. tech_crusade_zeal.png — Templar cross + sword aura
    im = _make_emblem_canvas((132, 28, 34), (44, 12, 14), (235, 195, 92, 255))
    d = ImageDraw.Draw(im)
    # White shield
    d.polygon([(160, 44), (254, 78), (238, 204), (160, 276), (82, 204), (66, 78)], fill=(238, 232, 218, 255), outline=(224, 182, 76, 255), width=6)
    # Crimson cross pattee
    d.polygon([(142, 66), (178, 66), (168, 142), (232, 132), (232, 168), (168, 158), (178, 246), (142, 246), (152, 158), (88, 168), (88, 132), (152, 142)], fill=(192, 28, 34, 255), outline=(110, 14, 18, 255), width=3)
    save_ss(im, "tech_crusade_zeal.png")

    # 8. tech_inquisition.png — Radiant golden chalice & flame seal
    im = _make_emblem_canvas((96, 36, 98), (30, 12, 34), (238, 192, 74, 255))
    d = ImageDraw.Draw(im)
    # Sunburst rays
    for i in range(12):
        ang = i * math.pi / 6
        d.line([(160, 125), (160 + math.cos(ang) * 112, 125 + math.sin(ang) * 112)], fill=(246, 194, 72, 150), width=6)
    # Golden chalice
    d.polygon([(112, 92), (208, 92), (186, 168), (134, 168)], fill=(242, 198, 72, 255), outline=(92, 58, 14, 255), width=4)
    d.rectangle([150, 168, 170, 224], fill=(228, 178, 58, 255), outline=(92, 58, 14, 255), width=3)
    d.polygon([(116, 244), (204, 244), (186, 222), (134, 222)], fill=(242, 198, 72, 255), outline=(92, 58, 14, 255), width=4)
    d.ellipse([142, 56, 178, 92], fill=(255, 118, 42, 255), outline=(255, 224, 118, 255), width=3)
    save_ss(im, "tech_inquisition.png")

    # 9. tech_rifled_barrels.png — Precision crosshair + brass round + steel barrel
    im = _make_emblem_canvas((64, 72, 82), (22, 26, 32), (208, 168, 78, 255))
    d = ImageDraw.Draw(im)
    d.ellipse([54, 54, 266, 266], outline=(228, 186, 84, 210), width=6)
    d.line([(160, 34), (160, 286)], fill=(228, 186, 84, 180), width=4)
    d.line([(34, 160), (286, 160)], fill=(228, 186, 84, 180), width=4)
    # Diagonal rifled barrel + cartridge
    d.polygon([(70, 212), (220, 62), (248, 90), (98, 240)], fill=(195, 206, 220, 255), outline=(30, 36, 44, 255), width=4)
    d.polygon([(190, 218), (228, 180), (252, 204), (214, 242)], fill=(214, 166, 62, 255), outline=(64, 42, 14, 255), width=3)
    save_ss(im, "tech_rifled_barrels.png")

    # 10. tech_reactive_armor.png — Angled ERA steel plates + deflection sparks
    im = _make_emblem_canvas((62, 76, 64), (20, 26, 22), (186, 198, 152, 255))
    d = ImageDraw.Draw(im)
    # 3 angled ERA bricks
    for ox, oy in [(64, 96), (132, 74), (96, 164), (164, 142)]:
        d.polygon([(ox, oy + 40), (ox + 68, oy), (ox + 96, oy + 32), (ox + 28, oy + 72)], fill=(138, 154, 114, 255), outline=(24, 30, 22, 255), width=4)
    # Impact spark lines
    for ang_deg in (-35, -10, 15, 45, 75):
        a = math.radians(ang_deg)
        d.line([(178, 142), (178 + math.cos(a) * 82, 142 - math.sin(a) * 82)], fill=(255, 208, 72, 255), width=6)
    d.ellipse([162, 126, 194, 158], fill=(255, 244, 180, 255))
    save_ss(im, "tech_reactive_armor.png")

    # 11. tech_quantum_shields.png — Hexagonal glowing cyan energy shield dome
    im = _make_emblem_canvas((18, 78, 128), (8, 22, 46), (88, 232, 255, 255))
    d = ImageDraw.Draw(im)
    # Outer energy hexagon
    hpts = [(160 + math.cos(i * math.pi / 3 - math.pi / 2) * 106, 160 + math.sin(i * math.pi / 3 - math.pi / 2) * 106) for i in range(6)]
    d.polygon(hpts, fill=(32, 134, 198, 160), outline=(120, 246, 255, 255), width=7)
    hpts2 = [(160 + math.cos(i * math.pi / 3 - math.pi / 2) * 66, 160 + math.sin(i * math.pi / 3 - math.pi / 2) * 66) for i in range(6)]
    d.polygon(hpts2, fill=(76, 212, 255, 170), outline=(220, 252, 255, 255), width=4)
    d.ellipse([142, 142, 178, 178], fill=(235, 255, 255, 255))
    save_ss(im, "tech_quantum_shields.png")

    # 12. tech_star_gate_protocol.png — Luminous concentric cyan/gold stargate ring with chevrons
    im = _make_emblem_canvas((36, 48, 118), (12, 16, 40), (242, 196, 86, 255))
    d = ImageDraw.Draw(im)
    d.ellipse([48, 48, 272, 272], outline=(218, 176, 78, 255), width=16)
    d.ellipse([66, 66, 254, 254], fill=(42, 178, 238, 190), outline=(146, 246, 255, 255), width=6)
    d.ellipse([104, 104, 216, 216], fill=(180, 248, 255, 220))
    # 8 glowing chevrons around ring
    for i in range(8):
        a = i * math.pi / 4
        cx, cy = 160 + math.cos(a) * 108, 160 + math.sin(a) * 108
        d.ellipse([cx - 10, cy - 10, cx + 10, cy + 10], fill=(255, 168, 48, 255), outline=(255, 244, 190, 255), width=2)
    save_ss(im, "tech_star_gate_protocol.png")

    print("  Generated 12 authored age/tech emblem PNGs.")


def run_blender_export(only: str = "all"):
    print(f"[4/5] Running Blender 5.3 headless export (--only {only}) ...")
    blender_script = PIPELINE_DIR / "blender_export_all.py"
    cmd = [
        str(BLENDER_EXE),
        "--background",
        "--python",
        str(blender_script),
        "--",
        "--only",
        only,
    ]
    res = subprocess.run(cmd, cwd=str(REPO_ROOT))
    if res.returncode != 0:
        raise RuntimeError(f"Blender export failed with exit code {res.returncode}")


def run_verification():
    print("[5/5] Verifying all exported GLBs, animations, materials, and icons ...")
    verify_script = PIPELINE_DIR / "verify_all_assets.py"
    res = subprocess.run([sys.executable, str(verify_script)], cwd=str(REPO_ROOT))
    if res.returncode != 0:
        raise RuntimeError(f"Asset verification failed with exit code {res.returncode}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--download-only", action="store_true")
    parser.add_argument("--skip-download", action="store_true")
    parser.add_argument("--verify-only", action="store_true")
    parser.add_argument("--icons-only", action="store_true")
    parser.add_argument("--only", choices=["all", "buildings", "units", "nature"], default="all")
    args = parser.parse_args()

    MODELS_OUT_DIR.mkdir(parents=True, exist_ok=True)
    ICONS_OUT_DIR.mkdir(parents=True, exist_ok=True)

    if args.verify_only:
        run_verification()
        return

    if args.icons_only:
        install_ui_icons()
        generate_authored_icons()
        return

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    pairs = collect_manifest_files(manifest)

    if not args.skip_download:
        failures = download_all(pairs)
        if failures:
            print(f"WARNING: {len(failures)} files failed to download (see above).")

    optimize_textures(pairs)
    install_ui_icons()
    generate_authored_icons()

    if args.download_only:
        print("Download & texture optimization complete (--download-only).")
        return

    run_blender_export(only=args.only)
    run_verification()


if __name__ == "__main__":
    main()
