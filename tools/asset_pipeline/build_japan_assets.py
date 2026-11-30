"""Feudal Japan + Okami Asset Pipeline Orchestrator:
1. Parallel-downloads all required East Asian 0 A.D. (han_*, flora, anims, props) raw assets into cache.
2. Converts .dds -> .png and creates resolution-capped, RGB-stripped normal/spec/AO textures + authored Okami/Japan skins.
3. Generates 21 supersampled (320->160) Okami-style ink/gold/vermilion hanko & brush PNG icons into game/public/assets/icons/.
4. Invokes Blender 5.3 headless (blender_export_japan.py) to export all Japanese GLBs and render 25 Indigo Aizome (#2458a8) EEVEE portraits.
5. Invokes verify_japan_assets.py to validate every Japanese model, animation clip, material, prop, and icon.
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import math
from pathlib import Path
import subprocess
import sys
import urllib.request

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

REPO_ROOT = Path(__file__).resolve().parents[2]
PIPELINE_DIR = Path(__file__).resolve().parent
MANIFEST_PATH = Path(
    r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch\japan_asset_manifest.json"
)
RAW_CACHE_DIR = Path(
    r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch\raw_0ad_cache"
)
OPT_TEX_DIR = Path(
    r"C:\Users\tagir\.gemini\antigravity\brain\5fd23579-75dc-4613-aee5-ceff927b073c\scratch\opt_textures"
)
JP_AUTHORED_TEX_DIR = OPT_TEX_DIR / "authored_jp"
BLENDER_EXE = Path(r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")

PUBLIC_ASSETS_DIR = REPO_ROOT / "game" / "public" / "assets"
MODELS_OUT_DIR = PUBLIC_ASSETS_DIR / "models"
ICONS_OUT_DIR = PUBLIC_ASSETS_DIR / "icons"

RAW_0AD_BASE = "https://raw.githubusercontent.com/0ad/0ad/master/binaries/data/mods/public"
PUBLIC_PREFIX = "binaries/data/mods/public/"

EXTRA_JAPAN_0AD_FILES = [
    # Short tunic mesh & Han peasant tunic skins
    "art/meshes/skeletal/new/m_tunic_short.dae",
    "art/textures/skins/skeletal/han/tunic_01_01.png",
    "art/textures/skins/skeletal/han/tunic_01_02.png",
    "art/textures/skins/skeletal/han/tunic_01_03.png",
    # Villager tools & carry props
    "art/meshes/props/tool_axe.dae",
    "art/meshes/props/tool_pick.dae",
    "art/meshes/props/tool_hammer.dae",
    "art/meshes/props/tool_hoe.dae",
    "art/meshes/props/weapons/dagger_01.dae",
    "art/meshes/props/shuttle_wood.dae",
    "art/textures/skins/props/wood_e.png",
    # Villager animations
    "art/animation/biped/citizen/idle_relax_m.dae",
    "art/animation/biped/citizen/walk_relax_m.dae",
    "art/animation/biped/gatherer/gather_wood.dae",
    "art/animation/biped/gatherer/gather_mine.dae",
    "art/animation/biped/gatherer/farming.dae",
    "art/animation/biped/gatherer/gather_berries.dae",
    "art/animation/biped/gatherer/gather_meat.dae",
    "art/animation/biped/citizen/build.dae",
    "art/animation/biped/gatherer/carry_wood_m.dae",
    "art/animation/biped/infantry/death_a.dae",
    # Swordsman (Samurai / Shinobi / Daimyo) animations
    "art/animation/biped/infantry/swordsman/idle_relax_shield_01.dae",
    "art/animation/biped/infantry/swordsman/walk_relax_shield.dae",
    "art/animation/biped/infantry/swordsman/run_relax_shield.dae",
    "art/animation/biped/infantry/swordsman/attack_melee_shield_01.dae",
    "art/animation/biped/infantry/swordsman/attack_melee_shield_02.dae",
    # Spearman (Ashigaru) animations
    "art/animation/biped/infantry/spearman/idle_relax_shield_01.dae",
    "art/animation/biped/infantry/spearman/walk_relax_shield.dae",
    "art/animation/biped/infantry/spearman/run_relax_shield.dae",
    "art/animation/biped/infantry/spearman/attack_melee_01.dae",
    "art/animation/biped/infantry/spearman/attack_melee_smallshield.dae",
    # Pikeman (Sohei Naginata) animations
    "art/animation/biped/infantry/pikeman/idle_relax_01.dae",
    "art/animation/biped/infantry/pikeman/walk_relax.dae",
    "art/animation/biped/infantry/pikeman/jog_relax.dae",
    "art/animation/biped/infantry/pikeman/attack_melee_01.dae",
    # Archer (Yumi) animations
    "art/animation/biped/infantry/archer/idle_ready.dae",
    "art/animation/biped/infantry/archer/walk_relax.dae",
    "art/animation/biped/infantry/archer/run_ready.dae",
    "art/animation/biped/infantry/archer/attack_ranged.dae",
    # Crossbowman (Teppo) animations
    "art/animation/biped/infantry/crossbowman/idle_ready.dae",
    "art/animation/biped/infantry/crossbowman/jog_ready.dae",
    "art/animation/biped/infantry/crossbowman/run_ready.dae",
    "art/animation/biped/infantry/crossbowman/attack_ranged.dae",
    # Mounted Cavalry (Horse + Rider animations)
    "art/meshes/skeletal/horse_celtic.dae",
    "art/textures/skins/skeletal/horse_brown.png",
    "art/textures/skins/skeletal/horse_norm.png",
    "art/textures/skins/skeletal/horse_spec.png",
    "art/meshes/props/horse/hair_mane_01.dae",
    "art/meshes/props/horse/hair_tail_01.dae",
    "art/meshes/props/horse/blanket.dae",
    "art/meshes/props/horse/chest_colorband_01.dae",
    "art/meshes/props/horse/rein_01.dae",
    "art/textures/skins/props/horse/hair_brown.png",
    "art/textures/skins/props/horse/blanket_rome.png",
    "art/textures/skins/props/horse/peytral_bronze.png",
    "art/textures/skins/props/horse/head_straps.png",
    "art/animation/quadraped/horse_idle_01.dae",
    "art/animation/quadraped/horse_trot.dae",
    "art/animation/quadraped/horse_gallop.dae",
    "art/animation/quadraped/horse_attack_01.dae",
    "art/animation/quadraped/horse_death_01.dae",
    "art/animation/biped/rider/cavalry/generic/idle_shield_relax_01.dae",
    "art/animation/biped/rider/cavalry/generic/trot_shield_relax.dae",
    "art/animation/biped/rider/cavalry/generic/gallop_shield_ready.dae",
    "art/animation/biped/rider/cavalry/generic/attack_melee_shield_01.dae",
    "art/animation/biped/rider/cavalry/generic/death_shield_01.dae",
    "art/animation/biped/rider/cavalry/spearman/gallop_shield_ready.dae",
    "art/animation/biped/rider/cavalry/spearman/attack_melee_shield_01.dae",
    # Wolf rig & animations (for Kitsune Fox & Amaterasu Wolf!)
    "art/meshes/skeletal/wolf.dae",
    "art/textures/skins/skeletal/animal_wolf.png",
    "art/animation/quadraped/wolf_idle_01.dae",
    "art/animation/quadraped/wolf_walk.dae",
    "art/animation/quadraped/wolf_run.dae",
    "art/animation/quadraped/wolf_attack_01.dae",
    "art/animation/quadraped/wolf_death_01.dae",
]


def collect_japan_files(manifest: dict) -> set[str]:
    """Collect all 0ad/0ad art/* paths from japan_asset_manifest.json + EXTRA_JAPAN_0AD_FILES."""
    items: set[str] = set()

    def walk(node):
        if isinstance(node, dict):
            for k, v in node.items():
                if k == "notes":
                    continue
                walk(v)
        elif isinstance(node, list):
            for v in node:
                walk(v)
        elif isinstance(node, str) and node.startswith(PUBLIC_PREFIX) and " " not in node:
            rel = node[len(PUBLIC_PREFIX):]
            if not rel.startswith("art/actors/"):
                items.add(rel)

    walk(manifest)
    for rel in EXTRA_JAPAN_0AD_FILES:
        items.add(rel)
    return items


def download_one(rel_path: str) -> tuple[str, int, str]:
    url = f"{RAW_0AD_BASE}/{rel_path}"
    dst = RAW_CACHE_DIR / "0ad" / rel_path
    if dst.exists() and dst.stat().st_size > 0:
        return (rel_path, dst.stat().st_size, "CACHED")
    dst.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    dst.write_bytes(data)
    return (rel_path, len(data), "OK")


def download_all(rel_paths: set[str]) -> list[tuple[str, str]]:
    failures = []
    sorted_paths = sorted(rel_paths)
    print(f"[1/5] Downloading {len(sorted_paths)} 0 A.D. East Asian files into {RAW_CACHE_DIR / '0ad'} ...")
    with ThreadPoolExecutor(max_workers=12) as pool:
        futs = {pool.submit(download_one, p): p for p in sorted_paths}
        ok_count = 0
        cached_count = 0
        for fut in as_completed(futs):
            p = futs[fut]
            try:
                _, _, status = fut.result()
                if status == "CACHED":
                    cached_count += 1
                else:
                    ok_count += 1
            except Exception as exc:
                failures.append((p, str(exc)))
                print(f"  FAIL 0ad/{p}: {exc}")
    print(f"  Done: {ok_count} downloaded, {cached_count} cached, {len(failures)} failed.")
    return failures


def optimize_textures(rel_paths: set[str]):
    """Convert .dds -> .png and build resolution-capped texture variants for compact GLBs."""
    print(f"[2/5] Optimizing Japanese/East-Asian textures into {OPT_TEX_DIR} ...")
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
    for rel_path in sorted(rel_paths):
        ext = Path(rel_path).suffix.lower()
        if ext not in tex_exts:
            continue
        src = RAW_CACHE_DIR / "0ad" / rel_path
        if not src.exists():
            continue

        rel_png = Path(rel_path).with_suffix(".png")
        lower = rel_path.lower()

        if "structural/ao/" in lower or "/ao/" in lower:
            make_variant(src, OPT_TEX_DIR / "std" / "0ad" / rel_png, 256, force_rgb=True)
        elif "_norm" in lower or "default_norm" in lower:
            make_variant(src, OPT_TEX_DIR / "std" / "0ad" / rel_png, 512, force_rgb=True)
        elif "_spec" in lower or "null_black" in lower or "null_white" in lower:
            make_variant(src, OPT_TEX_DIR / "std" / "0ad" / rel_png, 256, force_rgb=True)
        else:
            make_variant(src, OPT_TEX_DIR / "std" / "0ad" / rel_png, 512)
            if "structural/" in lower:
                make_variant(src, OPT_TEX_DIR / "hq" / "0ad" / rel_png, 1024)
        count += 1
    print(f"  Optimized {count} source textures (RGBA preserved on diffuse/foliage, RGB on norm/spec/AO).")


def _save_rgba(arr: np.ndarray, path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    u8 = np.clip(arr * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(u8, mode="RGBA").save(path, format="PNG", optimize=True)


def _save_rgb(arr: np.ndarray, path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    u8 = np.clip(arr[..., :3] * 255.0, 0, 255).astype(np.uint8)
    Image.fromarray(u8, mode="RGB").save(path, format="PNG", optimize=True)


def _height_to_normal_rgb(height: np.ndarray, strength: float = 3.0) -> np.ndarray:
    dy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    dx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    nx = -dx * strength
    ny = -dy * strength
    nz = np.ones_like(height)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    out = np.empty((*height.shape, 3), dtype=np.float32)
    out[..., 0] = (nx * inv_len) * 0.5 + 0.5
    out[..., 1] = (ny * inv_len) * 0.5 + 0.5
    out[..., 2] = (nz * inv_len) * 0.5 + 0.5
    return np.clip(out, 0.0, 1.0)


def generate_japan_authored_textures():
    """Paint custom Japanese & Okami PBR textures (Shinobi, Jingasa, Kitsune, Amaterasu, Torii, Taikobashi, Toro, Paddy, Gold)."""
    JP_AUTHORED_TEX_DIR.mkdir(parents=True, exist_ok=True)
    print(f"[2b/5] Generating custom Japanese & Okami textures into {JP_AUTHORED_TEX_DIR} ...")

    rng = np.random.default_rng(2026)

    # 1. Shinobi Indigo-Charcoal Stealth Garb (reskinned from han/tunic_01_01.png preserving skin & alpha mask!)
    tunic_src = OPT_TEX_DIR / "std" / "0ad" / "art/textures/skins/skeletal/han/tunic_01_01.png"
    with Image.open(tunic_src) as im:
        t_arr = np.asarray(im.convert("RGBA"), dtype=np.float32) / 255.0
    lum = 0.299 * t_arr[..., 0] + 0.587 * t_arr[..., 1] + 0.114 * t_arr[..., 2]
    skin_mask = (t_arr[..., 0] > t_arr[..., 2] * 1.35) & (t_arr[..., 1] > 0.34) & (t_arr[..., 3] > 0.90)
    pcol_mask = t_arr[..., 3] < 0.98
    sh = np.empty_like(t_arr)
    sh[..., 0] = np.clip(lum * 0.20 + 0.04, 0, 1)
    sh[..., 1] = np.clip(lum * 0.22 + 0.05, 0, 1)
    sh[..., 2] = np.clip(lum * 0.32 + 0.08, 0, 1)
    sh[skin_mask, :3] = t_arr[skin_mask, :3]
    # Brighten player-color waist sash / trim so team color pops crisply
    sh[pcol_mask, :3] = np.clip(lum[pcol_mask, None] * 0.9 + 0.30, 0, 1)
    sh[..., 3] = t_arr[..., 3]
    _save_rgba(sh, JP_AUTHORED_TEX_DIR / "shinobi_tunic.png")

    # 2. Shinobi Dark Indigo Face Mask (based on han_a.png head UV: keep eye strip skin-toned, wrap lower face & brow in dark cloth)
    head_src = OPT_TEX_DIR / "std" / "0ad" / "art/textures/skins/props/head/han_a.png"
    with Image.open(head_src) as im:
        h_arr = np.asarray(im.convert("RGBA"), dtype=np.float32) / 255.0
    hh, hw, _ = h_arr.shape
    yy_h, xx_h = np.mgrid[0:hh, 0:hw].astype(np.float32)
    hlum = 0.299 * h_arr[..., 0] + 0.587 * h_arr[..., 1] + 0.114 * h_arr[..., 2]
    # In dude_head.dae UV, eyes sit around v ~ 0.42..0.54 (y ~ 0.44..0.56 in top-down image)
    eye_slit = (yy_h >= hh * 0.43) & (yy_h <= hh * 0.55) & (xx_h >= hw * 0.25) & (xx_h <= hw * 0.75)
    mask_arr = h_arr.copy()
    cloth_col = np.stack([hlum * 0.18 + 0.05, hlum * 0.20 + 0.06, hlum * 0.30 + 0.10], axis=-1)
    mask_arr[~eye_slit, :3] = cloth_col[~eye_slit]
    mask_arr[..., 3] = 1.0
    _save_rgba(mask_arr, JP_AUTHORED_TEX_DIR / "shinobi_head.png")

    # 3. Lacquered Jingasa War Hat (black-crimson lacquer + gold rim over han_ricehat.png UV)
    hat_src = OPT_TEX_DIR / "std" / "0ad" / "art/textures/skins/props/helmets/han_ricehat.png"
    with Image.open(hat_src) as im:
        r_arr = np.asarray(im.convert("RGBA"), dtype=np.float32) / 255.0
    rlum = 0.299 * r_arr[..., 0] + 0.587 * r_arr[..., 1] + 0.114 * r_arr[..., 2]
    rh, rw, _ = r_arr.shape
    yy_r, xx_r = np.mgrid[0:rh, 0:rw].astype(np.float32)
    dist_c = np.hypot(xx_r - rw * 0.5, yy_r - rh * 0.5) / (rw * 0.5)
    jg = np.empty_like(r_arr)
    # Dark obsidian-indigo lacquer body + gold rim edge + subtle player-color inner band
    jg[..., 0] = np.clip(rlum * 0.26 + 0.06, 0, 1)
    jg[..., 1] = np.clip(rlum * 0.22 + 0.05, 0, 1)
    jg[..., 2] = np.clip(rlum * 0.24 + 0.06, 0, 1)
    gold_rim = (dist_c > 0.84) & (dist_c < 0.94)
    jg[gold_rim, 0] = 0.88
    jg[gold_rim, 1] = 0.68
    jg[gold_rim, 2] = 0.22
    jg[..., 3] = 1.0
    _save_rgba(jg, JP_AUTHORED_TEX_DIR / "jingasa_lacquered.png")

    # 4. Sohei Ivory-White Monk Robes with player-color shoulder/waist trim (from robes_healer_01.png)
    robe_src = OPT_TEX_DIR / "std" / "0ad" / "art/textures/skins/skeletal/han/robes_healer_01.png"
    with Image.open(robe_src) as im:
        rb_arr = np.asarray(im.convert("RGBA"), dtype=np.float32) / 255.0
    rblum = 0.299 * rb_arr[..., 0] + 0.587 * rb_arr[..., 1] + 0.114 * rb_arr[..., 2]
    rb_out = np.empty_like(rb_arr)
    # Crisp ivory-white linen over torso + dark charcoal hakama folds near bottom, preserve alpha for clan trim
    rb_out[..., 0] = np.clip(rblum * 0.96 + 0.10, 0, 1)
    rb_out[..., 1] = np.clip(rblum * 0.94 + 0.09, 0, 1)
    rb_out[..., 2] = np.clip(rblum * 0.88 + 0.07, 0, 1)
    rb_out[..., 3] = rb_arr[..., 3]
    _save_rgba(rb_out, JP_AUTHORED_TEX_DIR / "sohei_robes.png")

    # 5. Kitsune Fox & Amaterasu Wolf textures painted onto exact wolf.dae UV layout!
    # Load animal_wolf.png as reference (512x512)
    wolf_src = OPT_TEX_DIR / "std" / "0ad" / "art/textures/skins/skeletal/animal_wolf.png"
    with Image.open(wolf_src) as im:
        w_im = im.convert("RGBA").resize((512, 512), Image.Resampling.LANCZOS)
    w_arr = np.asarray(w_im, dtype=np.float32) / 255.0
    wlum = 0.299 * w_arr[..., 0] + 0.587 * w_arr[..., 1] + 0.114 * w_arr[..., 2]
    # In animal_wolf.png UV (confirmed from texture):
    # - Belly/chest/muzzle/inner legs are the bright/cream regions (wlum > 0.45)
    # - Tail sits on the lower-right / right UV island; ears & paws sit in darker regions
    # Let's create a crisp, vibrant Kitsune (orange-red fox fur, snowy white chest/belly/tail-tip, black ear tips & socks)
    kit = np.empty_like(w_arr)
    fur_detail = np.clip(wlum * 1.15, 0.25, 1.0)
    # Base vivid Kitsune russet-orange
    kit[..., 0] = np.clip(fur_detail * 0.96 + 0.10, 0, 1)
    kit[..., 1] = np.clip(fur_detail * 0.44 + 0.02, 0, 1)
    kit[..., 2] = np.clip(fur_detail * 0.14, 0, 1)
    # Cream/white underbelly & throat where wolf texture is lightest
    white_belly = wlum > 0.48
    kit[white_belly, 0] = np.clip(wlum[white_belly] * 0.35 + 0.65, 0, 1)
    kit[white_belly, 1] = np.clip(wlum[white_belly] * 0.35 + 0.62, 0, 1)
    kit[white_belly, 2] = np.clip(wlum[white_belly] * 0.32 + 0.58, 0, 1)
    # Dark paws/ear accents where wolf texture is darkest
    dark_tips = wlum < 0.20
    kit[dark_tips, 0] = 0.10
    kit[dark_tips, 1] = 0.08
    kit[dark_tips, 2] = 0.08
    kit[..., 3] = 1.0
    _save_rgba(kit, JP_AUTHORED_TEX_DIR / "kitsune_fur.png")

    # Amaterasu White Wolf (pure luminous snow-white fur + crimson-vermilion Okami swirls!)
    ama_img = Image.new("RGBA", (512, 512), (244, 242, 238, 255))
    # Modulate gently with wolf fur grain so it keeps furry silhouette shading
    ama_base = np.asarray(ama_img, dtype=np.float32) / 255.0
    fur_shade = 0.86 + 0.14 * np.clip(wlum * 1.4, 0.0, 1.0)
    ama_base[..., 0] *= fur_shade
    ama_base[..., 1] *= fur_shade
    ama_base[..., 2] *= np.clip(fur_shade * 1.01, 0, 1)
    ama_pil = Image.fromarray(np.clip(ama_base * 255, 0, 255).astype(np.uint8), mode="RGBA")
    draw = ImageDraw.Draw(ama_pil)
    # Paint iconic Amaterasu crimson-vermilion (#c93126 / (208, 42, 32)) Okami swirl markings
    # across body flank/shoulder UVs & tail tip & brow! (UVs in animal_wolf.png cover center body & limbs)
    crimson = (208, 42, 30, 255)
    crimson_dark = (152, 22, 18, 255)
    # Draw bold sweeping Okami spirals across flank/shoulder/back UV islands (we'll refine exact coords after UV check too)
    for cx, cy, rad, turns in [
        (297, 225, 48, 1.6),   # Shoulders
        (215, 225, 48, 1.6),   # Opposite flank/shoulder
        (232, 174, 42, 1.4),   # Dorsal back crest
        (338, 376, 36, 1.3),   # Tail swirl
        (230, 296, 26, 1.2),   # Forehead mark
    ]:
        pts = []
        for i in range(48):
            t = i / 47.0
            ang = t * turns * 2.0 * math.pi
            r = rad * (1.0 - 0.78 * t)
            pts.append((cx + math.cos(ang) * r, cy + math.sin(ang) * r))
        draw.line(pts, fill=crimson, width=10)
        # Tapered sumi-e crimson hook
        draw.ellipse([cx - 8, cy - 8, cx + 8, cy + 8], fill=crimson_dark)
    ama_pil.save(JP_AUTHORED_TEX_DIR / "amaterasu_fur.png", format="PNG", optimize=True)

    # 6. Procedural PBR materials for sculpted Japanese props & Rice Paddy
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    nf = rng.uniform(-0.03, 0.03, (S, S)).astype(np.float32)
    nc = np.kron(rng.uniform(-0.05, 0.05, (64, 64)), np.ones((8, 8))).astype(np.float32)

    # 6a. Vermilion Red Lacquer (Torii & Drum Bridge)
    grain_v = np.sin(xx * 0.22 + np.sin(yy * 0.05) * 2.5) * 0.025
    verm = np.ones((S, S, 4), dtype=np.float32)
    verm[..., 0] = 0.78 + grain_v + nf * 0.4
    verm[..., 1] = 0.14 + grain_v * 0.4 + nf * 0.2
    verm[..., 2] = 0.09 + grain_v * 0.3 + nf * 0.2
    _save_rgba(np.clip(verm, 0, 1), JP_AUTHORED_TEX_DIR / "vermilion_lacquer_base.png")
    _save_rgb(_height_to_normal_rgb(grain_v * 2.0 + nf, 2.2), JP_AUTHORED_TEX_DIR / "vermilion_lacquer_norm.png")

    # 6b. Dark Hinoki / Charred Cedar Timber (Bridge deck, posts, Kasagi black cap, Teppo stock)
    plank_seam = (yy % 42) < 2.2
    grain_w = np.sin(xx * 0.38 + np.sin(yy * 0.09) * 3.0) * 0.04
    wood = np.ones((S, S, 4), dtype=np.float32)
    wood[..., 0] = np.where(plank_seam, 0.08, 0.24 + grain_w + nc * 0.4 + nf * 0.4)
    wood[..., 1] = np.where(plank_seam, 0.06, 0.16 + grain_w * 0.7 + nc * 0.3 + nf * 0.3)
    wood[..., 2] = np.where(plank_seam, 0.05, 0.11 + grain_w * 0.4 + nc * 0.2 + nf * 0.2)
    _save_rgba(np.clip(wood, 0, 1), JP_AUTHORED_TEX_DIR / "dark_cedar_base.png")
    h_wood = np.where(plank_seam, 0.15, 0.70 + grain_w * 2.0 + nf)
    _save_rgb(_height_to_normal_rgb(h_wood, 3.2), JP_AUTHORED_TEX_DIR / "dark_cedar_norm.png")

    # 6c. Mossy Carved Granite Stone (Stone Lantern & Torii pedestals)
    speck = rng.uniform(-0.08, 0.08, (S, S)).astype(np.float32)
    moss = np.clip(nc * 2.5 + 0.15, 0.0, 1.0) * (yy > S * 0.55)
    stone = np.ones((S, S, 4), dtype=np.float32)
    stone[..., 0] = 0.42 + speck + nc * 0.6 - moss * 0.16
    stone[..., 1] = 0.42 + speck + nc * 0.6 + moss * 0.04
    stone[..., 2] = 0.40 + speck + nc * 0.5 - moss * 0.18
    _save_rgba(np.clip(stone, 0, 1), JP_AUTHORED_TEX_DIR / "mossy_granite_base.png")
    _save_rgb(_height_to_normal_rgb(0.5 + speck + nc, 4.0), JP_AUTHORED_TEX_DIR / "mossy_granite_norm.png")

    # 6d. Burnished Gold / Brass (Maedate, Giboshi caps, Shachihoko, Solar Reflector)
    gold = np.ones((S, S, 4), dtype=np.float32)
    gold[..., 0] = 0.94 + nf * 0.3
    gold[..., 1] = 0.74 + nf * 0.3
    gold[..., 2] = 0.20 + nf * 0.2
    _save_rgba(np.clip(gold, 0, 1), JP_AUTHORED_TEX_DIR / "burnished_gold_base.png")

    # 6e. Glistening Teal Paddy Water + Mud Bund + Emerald Rice Shoots
    ripple = np.sin(xx * 0.25) * np.cos(yy * 0.25) * 0.04
    water = np.ones((S, S, 4), dtype=np.float32)
    water[..., 0] = 0.10 + ripple * 0.4 + nf * 0.2
    water[..., 1] = 0.36 + ripple * 0.8 + nf * 0.3
    water[..., 2] = 0.38 + ripple * 0.8 + nf * 0.3
    _save_rgba(np.clip(water, 0, 1), JP_AUTHORED_TEX_DIR / "paddy_water_base.png")
    _save_rgb(_height_to_normal_rgb(0.5 + ripple * 3.0, 2.5), JP_AUTHORED_TEX_DIR / "paddy_water_norm.png")

    rice = np.ones((S, S, 4), dtype=np.float32)
    rice[..., 0] = 0.18 + nf * 0.4 + nc * 0.3
    rice[..., 1] = 0.56 + nf * 0.5 + nc * 0.4
    rice[..., 2] = 0.14 + nf * 0.3
    _save_rgba(np.clip(rice, 0, 1), JP_AUTHORED_TEX_DIR / "rice_shoots_base.png")

    # 6f. Woven Shimenawa Hemp Rope & White Paper Shide
    yy_r2, xx_r2 = np.mgrid[0:256, 0:256].astype(np.float32)
    rope_twist = 0.5 + 0.5 * np.sin(xx_r2 * 0.45 + yy_r2 * 0.25)
    rope = np.ones((256, 256, 4), dtype=np.float32)
    rope[..., 0] = 0.68 + rope_twist * 0.14
    rope[..., 1] = 0.56 + rope_twist * 0.12
    rope[..., 2] = 0.34 + rope_twist * 0.08
    _save_rgba(np.clip(rope, 0, 1), JP_AUTHORED_TEX_DIR / "shimenawa_rope_base.png")

    washi = np.ones((128, 128, 4), dtype=np.float32)
    washi[..., :3] = 0.96
    _save_rgba(washi, JP_AUTHORED_TEX_DIR / "washi_white_base.png")

    # 6g. Gunmetal Steel (Teppo barrel & Ninjato blades)
    steel = np.ones((256, 256, 4), dtype=np.float32)
    steel[..., 0] = 0.16 + rng.uniform(-0.02, 0.02, (256, 256))
    steel[..., 1] = 0.17 + rng.uniform(-0.02, 0.02, (256, 256))
    steel[..., 2] = 0.20 + rng.uniform(-0.02, 0.02, (256, 256))
    _save_rgba(np.clip(steel, 0, 1), JP_AUTHORED_TEX_DIR / "gunmetal_jp_base.png")

    # 6h. Sashimono Clan Banner (alpha=0.04 on cloth so Three.js & EEVEE player-color tints cleanly!)
    sash = np.ones((256, 256, 4), dtype=np.float32)
    yy_s, xx_s = np.mgrid[0:256, 0:256].astype(np.float32)
    weave_s = 0.85 + 0.10 * np.sin(yy_s * 0.6)
    sash[..., 0] = weave_s
    sash[..., 1] = weave_s
    sash[..., 2] = weave_s
    sash[..., 3] = 0.05
    # Gold border frame along left/right edges (alpha=1 so border stays gold!)
    border = (xx_s < 14) | (xx_s > 241) | (yy_s < 14) | (yy_s > 241)
    sash[border, 0] = 0.92
    sash[border, 1] = 0.72
    sash[border, 2] = 0.22
    sash[border, 3] = 1.0
    _save_rgba(np.clip(sash, 0, 1), JP_AUTHORED_TEX_DIR / "sashimono_banner.png")

    print("  Generated custom Japanese & Okami textures.")


# ---------------------------------------------------------------------------
# Okami-Style Hanko / Kamon / Brush Icon Generator (21 emblems, 320->160 RGBA)
# ---------------------------------------------------------------------------

def _make_okami_canvas(
    bg_inner: tuple[int, int, int],
    bg_outer: tuple[int, int, int],
    rim_col: tuple[int, int, int],
    sumi_ring: bool = True,
) -> Image.Image:
    """Create a 320x320 supersampled Okami parchment/lacquer medallion with sumi-e brush border & gold rim."""
    size = 320
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = img.load()
    cx = cy = size * 0.5
    max_r = size * 0.47
    for y in range(size):
        for x in range(size):
            d = math.hypot(x - cx, y - cy)
            t = min(1.0, d / max_r)
            # Subtle warm washi paper grain
            grain = (((x * 19 ^ y * 37) & 7) - 3.5) * 1.4
            r = bg_inner[0] * (1.0 - t) + bg_outer[0] * t + grain
            g = bg_inner[1] * (1.0 - t) + bg_outer[1] * t + grain
            b = bg_inner[2] * (1.0 - t) + bg_outer[2] * t + grain
            sheen = max(0.0, 1.0 - abs((x + y) / size - 0.62) * 3.2) * 16
            px[x, y] = (
                max(0, min(255, int(r + sheen))),
                max(0, min(255, int(g + sheen))),
                max(0, min(255, int(b + sheen))),
                255,
            )
    d = ImageDraw.Draw(img)
    # Outer lacquer & gold double border
    d.rectangle([4, 4, size - 5, size - 5], outline=(24, 18, 16, 255), width=10)
    d.rectangle([10, 10, size - 11, size - 11], outline=rim_col + (255,), width=6)
    d.rectangle([18, 18, size - 19, size - 19], outline=(255, 236, 185, 85), width=2)
    if sumi_ring:
        # Organic hand-brushed sumi-e circle frame
        pts = []
        for i in range(65):
            a = i * 2.0 * math.pi / 64.0
            wob = 3.0 * math.sin(a * 5.0) + 2.0 * math.cos(a * 3.0)
            rr = 122 + wob
            pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
        d.line(pts, fill=(18, 14, 14, 150), width=7)
    return img


def _draw_enso(d: ImageDraw.ImageDraw, cx: float, cy: float, radius: float, col: tuple[int, int, int, int], width: int = 16):
    """Draw a tapered Okami Zen Enso brush circle."""
    for i in range(44):
        t0 = i / 44.0
        t1 = (i + 1) / 44.0
        a0 = -0.35 + t0 * 5.65
        a1 = -0.35 + t1 * 5.65
        r0 = radius + math.sin(t0 * 9.0) * 2.5
        r1 = radius + math.sin(t1 * 9.0) * 2.5
        w = max(3, int(width * (0.45 + 0.65 * math.sin(t0 * math.pi))))
        d.line(
            [(cx + math.cos(a0) * r0, cy + math.sin(a0) * r0), (cx + math.cos(a1) * r1, cy + math.sin(a1) * r1)],
            fill=col,
            width=w,
        )


def generate_okami_icons():
    """Generate all 21 Okami ink-and-gold/vermilion icons (3 clans, 3 brush powers, 3 eras, 12 techs) at 160x160."""
    print(f"[3/5] Generating 21 Okami-style PNG icons into {ICONS_OUT_DIR} ...")
    ICONS_OUT_DIR.mkdir(parents=True, exist_ok=True)

    GOLD = (242, 196, 82, 255)
    GOLD_DK = (158, 112, 28, 255)
    VERM = (212, 52, 40, 255)
    INDIGO = (36, 88, 168, 255)
    INK = (20, 16, 18, 255)
    CREAM = (248, 240, 218, 255)

    def save_ss(img: Image.Image, name: str):
        img.resize((160, 160), Image.Resampling.LANCZOS).save(ICONS_OUT_DIR / name, format="PNG", optimize=True)

    # --- 3 CLAN KAMON EMBLEMS ---
    # 1. civ_oda.png (Oda Mokko: 5-lobed quince flower crest in gold & vermilion)
    im = _make_okami_canvas((132, 30, 26), (42, 12, 12), (235, 186, 74))
    d = ImageDraw.Draw(im)
    d.ellipse([54, 54, 266, 266], fill=(32, 14, 14, 230), outline=GOLD, width=8)
    for i in range(5):
        a = -math.pi / 2 + i * 2.0 * math.pi / 5.0
        px, py = 160 + math.cos(a) * 58, 160 + math.sin(a) * 58
        d.ellipse([px - 42, py - 42, px + 42, py + 42], fill=VERM, outline=GOLD, width=6)
    d.ellipse([122, 122, 198, 198], fill=GOLD, outline=INK, width=5)
    d.ellipse([142, 142, 178, 178], fill=INK)
    save_ss(im, "civ_oda.png")

    # 2. civ_takeda.png (Takedabishi: 4-diamond Takeda lozenge kamon on amber/crimson)
    im = _make_okami_canvas((148, 72, 22), (48, 20, 10), (242, 194, 78))
    d = ImageDraw.Draw(im)
    d.ellipse([52, 52, 268, 268], fill=(34, 16, 10, 230), outline=GOLD, width=8)
    for dx, dy in [(0, -52), (0, 52), (-60, 0), (60, 0)]:
        cx, cy = 160 + dx, 160 + dy
        d.polygon([(cx, cy - 38), (cx + 46, cy), (cx, cy + 38), (cx - 46, cy)], fill=GOLD, outline=INK, width=5)
        d.polygon([(cx, cy - 20), (cx + 24, cy), (cx, cy + 20), (cx - 24, cy)], fill=VERM)
    save_ss(im, "civ_takeda.png")

    # 3. civ_tokugawa.png (Mitsuba Aoi: 3 hollyhock leaves in circle on Indigo Aizome!)
    im = _make_okami_canvas((36, 88, 168), (14, 30, 64), (235, 192, 82))
    d = ImageDraw.Draw(im)
    d.ellipse([52, 52, 268, 268], fill=(16, 36, 74, 240), outline=GOLD, width=10)
    for i in range(3):
        a = -math.pi / 2 + i * 2.0 * math.pi / 3.0
        lx, ly = 160 + math.cos(a) * 48, 160 + math.sin(a) * 48
        # Stylized heart/hollyhock leaf oriented toward center
        ca, sa = math.cos(a), math.sin(a)
        pts = []
        for s in range(24):
            t = s * 2.0 * math.pi / 24.0
            rx = 34 * math.sin(t) ** 3
            ry = -(28 * math.cos(t) - 10 * math.cos(2 * t) - 4 * math.cos(3 * t))
            pts.append((lx + rx * (-sa) - ry * ca, ly + rx * ca - ry * sa))
        d.polygon(pts, fill=GOLD, outline=INK, width=4)
        d.line([(160, 160), (lx + ca * 26, ly + sa * 26)], fill=INK, width=5)
    d.ellipse([146, 146, 174, 174], fill=CREAM, outline=INK, width=4)
    save_ss(im, "civ_tokugawa.png")

    # --- 3 CELESTIAL BRUSH POWERS ---
    # 4. brush_bloom.png (Pink Sakura Blossom + Golden Enso circle)
    im = _make_okami_canvas((52, 26, 46), (18, 10, 22), (242, 165, 195))
    d = ImageDraw.Draw(im)
    _draw_enso(d, 160, 160, 106, GOLD, width=14)
    for i in range(5):
        a = -math.pi / 2 + i * 2.0 * math.pi / 5.0
        ca, sa = math.cos(a), math.sin(a)
        # Notched sakura petal
        pts = [
            (160 + ca * 14, 160 + sa * 14),
            (160 + ca * 56 - sa * 32, 160 + sa * 56 + ca * 32),
            (160 + ca * 92 - sa * 14, 160 + sa * 92 + ca * 14),
            (160 + ca * 74, 160 + sa * 74),
            (160 + ca * 92 + sa * 14, 160 + sa * 92 - ca * 14),
            (160 + ca * 56 + sa * 32, 160 + sa * 56 - ca * 32),
        ]
        d.polygon(pts, fill=(246, 148, 184, 255), outline=(140, 42, 78, 255), width=4)
    d.ellipse([142, 142, 178, 178], fill=(255, 224, 112, 255), outline=(168, 52, 86, 255), width=4)
    save_ss(im, "brush_bloom.png")

    # 5. brush_thunder.png (Jagged gold-indigo lightning brush stroke)
    im = _make_okami_canvas((28, 44, 92), (10, 14, 34), (244, 204, 78))
    d = ImageDraw.Draw(im)
    _draw_enso(d, 160, 160, 108, (98, 172, 255, 220), width=12)
    bolt = [(186, 38), (112, 152), (168, 152), (118, 282), (222, 134), (164, 134)]
    d.polygon(bolt, fill=(255, 226, 86, 255), outline=INK, width=6)
    d.line([(178, 56), (132, 142), (176, 142), (136, 252)], fill=(255, 252, 210, 255), width=6)
    save_ss(im, "brush_thunder.png")

    # 6. brush_gale.png (Swirling jade-teal wind spiral)
    im = _make_okami_canvas((22, 74, 72), (10, 28, 30), (116, 224, 206))
    d = ImageDraw.Draw(im)
    for offset_a, col in [(0.0, (98, 226, 206, 255)), (math.pi, (220, 250, 240, 235))]:
        pts = []
        for s in range(44):
            t = s / 43.0
            r = 12 + t * 98
            a = offset_a + t * 3.1 * math.pi
            pts.append((160 + math.cos(a) * r, 160 + math.sin(a) * r))
        d.line(pts, fill=col, width=14)
    # Drifting bamboo leaves
    for lx, ly, ang in [(78, 86, 0.5), (242, 92, -0.4), (232, 238, 0.7)]:
        ca, sa = math.cos(ang), math.sin(ang)
        d.polygon([(lx - ca * 20, ly - sa * 20), (lx - sa * 8, ly + ca * 8), (lx + ca * 20, ly + sa * 20), (lx + sa * 8, ly - ca * 8)], fill=(142, 242, 162, 255))
    save_ss(im, "brush_gale.png")

    # --- 3 ERAS ---
    # 7. age_heian.png (Golden Imperial Folding Fan + Sakura Crest)
    im = _make_okami_canvas((72, 54, 112), (24, 16, 44), (238, 192, 76))
    d = ImageDraw.Draw(im)
    # Folding fan arc
    d.pieslice([48, 66, 272, 290], start=210, end=330, fill=GOLD, outline=INK, width=5)
    d.pieslice([126, 144, 194, 212], start=210, end=330, fill=(142, 34, 34, 255), outline=INK, width=4)
    for ang_deg in range(220, 325, 20):
        a = math.radians(ang_deg)
        d.line([(160, 178), (160 + math.cos(a) * 108, 178 + math.sin(a) * 108)], fill=INK, width=3)
    # Red sun disc on fan
    d.ellipse([136, 98, 184, 146], fill=VERM, outline=CREAM, width=3)
    save_ss(im, "age_heian.png")

    # 8. age_kamakura.png (Silver-Gold Kabuto Crescent & Crossed Katana)
    im = _make_okami_canvas((46, 68, 114), (16, 24, 46), (232, 188, 76))
    d = ImageDraw.Draw(im)
    # Crossed katanas behind
    for sgn in (-1, 1):
        d.line([(160 - sgn * 84, 248), (160 + sgn * 84, 68)], fill=(228, 236, 244, 255), width=12)
        d.line([(160 - sgn * 84, 248), (160 + sgn * 84, 68)], fill=INK, width=3)
    # Kabuto bowl + shikoro neck guard + golden crescent
    d.polygon([(78, 198), (104, 144), (216, 144), (242, 198)], fill=(58, 64, 78, 255), outline=GOLD, width=5)
    d.pieslice([104, 88, 216, 188], start=180, end=360, fill=(84, 92, 108, 255), outline=GOLD, width=5)
    # Golden crescent maedate horns
    d.polygon([(160, 128), (94, 54), (126, 118), (160, 110), (194, 118), (226, 54)], fill=GOLD, outline=INK, width=4)
    save_ss(im, "age_kamakura.png")

    # 9. age_sengoku.png (Flaming War Sashimono Banner + Crimson Sun + Matchlock Cross)
    im = _make_okami_canvas((148, 36, 28), (44, 12, 12), (244, 196, 72))
    d = ImageDraw.Draw(im)
    d.ellipse([66, 56, 254, 244], fill=(222, 58, 36, 255), outline=GOLD, width=7)
    # Tall Sashimono banner pole + fluttering clan flag
    d.line([(114, 46), (114, 272)], fill=CREAM, width=8)
    d.line([(114, 64), (224, 64)], fill=CREAM, width=7)
    d.polygon([(118, 68), (222, 68), (210, 130), (224, 196), (118, 196)], fill=INDIGO, outline=GOLD, width=5)
    d.ellipse([148, 108, 192, 152], fill=GOLD, outline=INK, width=3)
    save_ss(im, "age_sengoku.png")

    # --- 12 JAPANESE TECHS ---
    # 10. tech_straw_sandals.png (Woven Golden Waraji Sandal + Speed Lines)
    im = _make_okami_canvas((96, 72, 36), (34, 24, 12), (228, 182, 74))
    d = ImageDraw.Draw(im)
    for sy in (92, 152, 212):
        d.line([(46, sy), (108, sy)], fill=(242, 224, 158, 200), width=6)
    # Sandal sole
    d.rounded_rectangle([122, 66, 224, 254], radius=46, fill=(214, 174, 86, 255), outline=INK, width=6)
    for wy in range(88, 240, 22):
        d.line([(132, wy), (214, wy)], fill=(134, 94, 34, 255), width=4)
    # Red/indigo thongs
    d.line([(173, 108), (132, 168)], fill=VERM, width=10)
    d.line([(173, 108), (214, 168)], fill=VERM, width=10)
    save_ss(im, "tech_straw_sandals.png")

    # 11. tech_bamboo_forestry.png (Twin Emerald Bamboo Stalks + Axe Blade)
    im = _make_okami_canvas((32, 86, 44), (12, 32, 18), (176, 214, 106))
    d = ImageDraw.Draw(im)
    for bx, bw in [(106, 24), (168, 28)]:
        d.rectangle([bx - bw // 2, 46, bx + bw // 2, 274], fill=(86, 174, 72, 255), outline=INK, width=4)
        for ny in (102, 162, 222):
            d.line([(bx - bw // 2 - 4, ny), (bx + bw // 2 + 4, ny)], fill=(214, 238, 146, 255), width=6)
    # Crisp silver axe blade cutting across
    d.polygon([(186, 134), (256, 98), (262, 184), (186, 168)], fill=(224, 232, 240, 255), outline=INK, width=5)
    save_ss(im, "tech_bamboo_forestry.png")

    # 12. tech_tamahagane.png (Glowing Forged Katana Blade + Anvil Sparks)
    im = _make_okami_canvas((112, 42, 24), (36, 14, 12), (242, 184, 76))
    d = ImageDraw.Draw(im)
    # Curved katana diagonally
    d.polygon([(64, 234), (232, 58), (256, 72), (82, 250)], fill=(232, 240, 250, 255), outline=INK, width=5)
    d.rectangle([74, 214, 108, 242], fill=GOLD, outline=INK, width=3)  # Tsuba guard
    for sx, sy in [(110, 96), (144, 76), (218, 178), (240, 142), (186, 224)]:
        d.ellipse([sx - 7, sy - 7, sx + 7, sy + 7], fill=(255, 206, 72, 255))
    save_ss(im, "tech_tamahagane.png")

    # 13. tech_oyoroi_armor.png (Lacquered O-Yoroi Lamellar Cuirass + Gold Lacing)
    im = _make_okami_canvas((44, 62, 102), (16, 22, 40), (228, 182, 74))
    d = ImageDraw.Draw(im)
    # Shoulder sode plates
    d.polygon([(52, 86), (104, 72), (104, 164), (48, 152)], fill=(36, 44, 62, 255), outline=GOLD, width=5)
    d.polygon([(268, 86), (216, 72), (216, 164), (272, 152)], fill=(36, 44, 62, 255), outline=GOLD, width=5)
    # Central chest Do
    d.polygon([(106, 74), (214, 74), (226, 228), (94, 228)], fill=(32, 42, 68, 255), outline=GOLD, width=6)
    for row_y in range(106, 214, 26):
        d.line([(106, row_y), (214, row_y)], fill=VERM, width=6)
        d.line([(106, row_y + 10), (214, row_y + 10)], fill=GOLD, width=3)
    save_ss(im, "tech_oyoroi_armor.png")

    # 14. tech_yumi_archery.png (Asymmetric Yumi Bow + Fletched Arrow)
    im = _make_okami_canvas((72, 58, 36), (26, 20, 14), (224, 178, 72))
    d = ImageDraw.Draw(im)
    # Asymmetric tall yumi curve
    bow_pts = [(126, 44), (176, 86), (190, 156), (168, 222), (124, 276)]
    d.line(bow_pts, fill=(198, 126, 52, 255), width=12)
    d.line([(126, 44), (124, 276)], fill=CREAM, width=4)  # Bowstring
    # Horizontal arrow nocked
    d.line([(72, 166), (256, 166)], fill=GOLD, width=7)
    d.polygon([(268, 166), (236, 152), (236, 180)], fill=(228, 238, 248, 255), outline=INK, width=3)
    d.polygon([(72, 166), (96, 150), (108, 166), (96, 182)], fill=VERM)
    save_ss(im, "tech_yumi_archery.png")

    # 15. tech_takeda_steeds.png (Charging Warhorse Crest + Crimson Sun)
    im = _make_okami_canvas((124, 48, 24), (42, 16, 10), (242, 188, 74))
    d = ImageDraw.Draw(im)
    d.ellipse([66, 60, 254, 248], fill=(192, 48, 32, 220), outline=GOLD, width=6)
    # Bold stylized horse head & neck silhouette
    horse = [(108, 246), (120, 162), (96, 122), (138, 86), (198, 72), (236, 108), (218, 134), (186, 124), (174, 172), (206, 246)]
    d.polygon(horse, fill=CREAM, outline=INK, width=6)
    d.polygon([(126, 100), (154, 62), (166, 94)], fill=GOLD, outline=INK, width=3)  # Ear/crest
    save_ss(im, "tech_takeda_steeds.png")

    # 16. tech_shinto_blessing.png (Vermilion Torii Gate + Radiant Kami Sun)
    im = _make_okami_canvas((112, 34, 42), (34, 12, 18), (246, 206, 92))
    d = ImageDraw.Draw(im)
    # Golden halo behind Torii
    d.ellipse([88, 76, 232, 220], fill=(248, 208, 88, 220))
    # Torii pillars & curved top kasagi
    d.rectangle([104, 104, 124, 260], fill=VERM, outline=INK, width=4)
    d.rectangle([196, 104, 216, 260], fill=VERM, outline=INK, width=4)
    d.rectangle([86, 136, 234, 152], fill=VERM, outline=INK, width=4)
    d.polygon([(58, 92), (160, 102), (262, 92), (252, 114), (68, 114)], fill=VERM, outline=INK, width=4)
    d.polygon([(56, 86), (160, 96), (264, 86), (260, 96), (60, 96)], fill=INK)
    # White shide zigzags
    for sx in (140, 180):
        d.polygon([(sx, 152), (sx + 10, 168), (sx - 4, 172), (sx + 6, 190), (sx - 8, 182), (sx, 166)], fill=CREAM, outline=INK, width=2)
    save_ss(im, "tech_shinto_blessing.png")

    # 17. tech_bushido.png (Crimson Sun + Upright Katana + Sumi-e Enso)
    im = _make_okami_canvas((42, 36, 38), (16, 12, 14), (235, 188, 74))
    d = ImageDraw.Draw(im)
    d.ellipse([78, 78, 242, 242], fill=VERM)
    _draw_enso(d, 160, 160, 106, CREAM, width=15)
    # Upright gleaming katana right through the sun
    d.polygon([(152, 44), (168, 44), (166, 212), (154, 212)], fill=(236, 244, 255, 255), outline=INK, width=4)
    d.rectangle([136, 210, 184, 222], fill=GOLD, outline=INK, width=3)
    d.rectangle([153, 222, 167, 272], fill=INK)
    save_ss(im, "tech_bushido.png")

    # 18. tech_ninja_arts.png (4-Point Shuriken + Midnight Indigo Crescent Moon)
    im = _make_okami_canvas((34, 42, 86), (12, 14, 34), (158, 198, 248))
    d = ImageDraw.Draw(im)
    d.ellipse([72, 64, 248, 240], fill=GOLD)
    d.ellipse([96, 56, 252, 216], fill=(24, 30, 64, 255))
    # 4-point steel shuriken
    sh_pts = [(160, 56), (182, 138), (264, 160), (182, 182), (160, 264), (138, 182), (56, 160), (138, 138)]
    d.polygon(sh_pts, fill=(214, 224, 238, 255), outline=INK, width=5)
    d.ellipse([146, 146, 174, 174], fill=(24, 30, 64, 255), outline=INK, width=4)
    save_ss(im, "tech_ninja_arts.png")

    # 19. tech_stone_base.png (Interlocking Battered Ishigaki Castle Stones)
    im = _make_okami_canvas((78, 82, 86), (26, 28, 32), (206, 178, 108))
    d = ImageDraw.Draw(im)
    stones = [
        [(56, 244), (146, 244), (138, 182), (68, 182)],
        [(154, 244), (264, 244), (250, 182), (148, 182)],
        [(70, 174), (176, 174), (168, 118), (82, 118)],
        [(184, 174), (248, 174), (236, 118), (176, 118)],
        [(84, 110), (234, 110), (222, 68), (98, 68)],
    ]
    for idx, poly in enumerate(stones):
        tone = 138 + (idx % 3) * 18
        d.polygon(poly, fill=(tone, tone - 4, tone - 10, 255), outline=INK, width=5)
    save_ss(im, "tech_stone_base.png")

    # 20. tech_castle_archers.png (Tenshu Castle Gable + Volley Arrows)
    im = _make_okami_canvas((44, 62, 92), (16, 24, 38), (235, 192, 82))
    d = ImageDraw.Draw(im)
    # Multi-tiered curved Tenshu roof silhouette
    d.polygon([(46, 182), (160, 112), (274, 182), (254, 196), (66, 196)], fill=(42, 54, 62, 255), outline=GOLD, width=5)
    d.polygon([(82, 126), (160, 74), (238, 126), (222, 138), (98, 138)], fill=(42, 54, 62, 255), outline=GOLD, width=5)
    d.rectangle([98, 196, 222, 256], fill=CREAM, outline=INK, width=5)
    # 3 firing arrows bursting outward
    for ax, ay in [(112, 224), (160, 212), (208, 224)]:
        d.line([(ax, ay), (ax + 44, ay - 44)], fill=GOLD, width=6)
        d.polygon([(ax + 50, ay - 50), (ax + 30, ay - 46), (ax + 46, ay - 30)], fill=VERM)
    save_ss(im, "tech_castle_archers.png")

    # 21. tech_teppo_drills.png (Matchlock Teppo Barrel + Golden Muzzle Flash)
    im = _make_okami_canvas((92, 46, 28), (32, 16, 12), (242, 192, 74))
    d = ImageDraw.Draw(im)
    # Wooden stock + iron octagonal barrel diagonally
    d.polygon([(56, 224), (104, 188), (118, 206), (72, 248)], fill=(122, 68, 32, 255), outline=INK, width=4)
    d.polygon([(98, 192), (218, 92), (232, 108), (112, 208)], fill=(86, 94, 106, 255), outline=INK, width=4)
    # Muzzle flash starburst
    cx, cy = 238, 86
    rays = []
    for i in range(12):
        a = i * math.pi / 6
        r = 48 if i % 2 == 0 else 18
        rays.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    d.polygon(rays, fill=(255, 216, 68, 255), outline=VERM, width=3)
    save_ss(im, "tech_teppo_drills.png")

    print("  Generated 21 Okami-style icons cleanly.")


def run_blender_export(only: str = "all"):
    print(f"[4/5] Running Blender 5.3 headless Japanese export (--only {only}) ...")
    blender_script = PIPELINE_DIR / "blender_export_japan.py"
    cmd = [
        str(BLENDER_EXE),
        "--background",
        "--python-exit-code",
        "1",
        "--python",
        str(blender_script),
        "--",
        "--only",
        only,
    ]
    res = subprocess.run(cmd, cwd=str(REPO_ROOT))
    if res.returncode != 0:
        raise RuntimeError(f"Blender Japanese export failed with exit code {res.returncode}")


def run_verification():
    print("[5/5] Verifying all exported Japanese GLBs, animations, materials, props, and 46 icons ...")
    verify_script = PIPELINE_DIR / "verify_japan_assets.py"
    res = subprocess.run([sys.executable, str(verify_script)], cwd=str(REPO_ROOT))
    if res.returncode != 0:
        raise RuntimeError(f"Japanese asset verification failed with exit code {res.returncode}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--download-only", action="store_true")
    parser.add_argument("--skip-download", action="store_true")
    parser.add_argument("--verify-only", action="store_true")
    parser.add_argument("--icons-only", action="store_true")
    parser.add_argument("--only", choices=["all", "buildings", "landmarks", "units", "nature"], default="all")
    args = parser.parse_args()

    MODELS_OUT_DIR.mkdir(parents=True, exist_ok=True)
    ICONS_OUT_DIR.mkdir(parents=True, exist_ok=True)

    if args.verify_only:
        run_verification()
        return

    if args.icons_only:
        generate_okami_icons()
        return

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    rel_paths = collect_japan_files(manifest)

    if not args.skip_download:
        failures = download_all(rel_paths)
        if failures:
            raise RuntimeError(f"{len(failures)} files failed to download from 0ad/0ad!")

    optimize_textures(rel_paths)
    generate_japan_authored_textures()
    generate_okami_icons()

    if args.download_only:
        print("Download & texture optimization complete (--download-only).")
        return

    run_blender_export(only=args.only)
    run_verification()


if __name__ == "__main__":
    main()
