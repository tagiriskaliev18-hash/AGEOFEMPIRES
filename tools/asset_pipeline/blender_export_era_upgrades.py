"""
Blender 5.3 Asset Builder for Dramatic Era I-IV Evolution:
  1. Upgrades `unit_villager.glb` (preserving 100% of original skeleton, animations & tools)
     by embedding 4 skinned, textured Era attire meshes directly onto the native Biped_hip rig:
       - Era1_Gear (Yayoi):    Woven hemp Hachimaki headband + rustic twine back bundle (straw hat hidden)
       - Era2_Gear (Heian):    Woven bamboo Shoiko harvest backpack + crimson sash (native Sugegasa straw hat shown!)
       - Era3_Gear (Kamakura): Black-gold lacquered Jingasa war hat + Hara-ate lacquer chest armor + Sode pauldrons + straw Mino rain cape
       - Era4_Gear (Sengoku):  Imperial crimson-black Jingasa with golden Kuwagata crescent crest + gilded O-Do master armor + Sode + lacquered engineer pack + towering personal Sashimono banner!
  2. Exports 3 sculpted, authentic charcoal-kawara & shikkui architectural upgrade GLBs (NO blue LEGO boxes!):
       - era3_pagoda_tier.glb  (Kamakura curved Irimoya roof pagoda superstructure matching bldg_jp_*.glb tiles!)
       - era4_tenshu_crown.glb (Sengoku gilded Tenshukaku crown with curved eaves, Karahafu gable & sculpted Golden Shachihoko!)
       - era_forge_tatara.glb  (Japanese Tatara smelting furnace with stone chimney & glowing forge hearth)
  3. Renders studio verification previews of all 4 villager eras + all 3 architectural modules.
"""

import math
import os
import tempfile
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix

MODELS_DIR = r"C:\Users\user\Desktop\ageofempires\AGEOFEMPIRES\game\public\assets\models"
VILLAGER_BACKUP = r"C:\Users\user\.gemini\antigravity\brain\cfd49e54-c8d1-47f6-9701-9a5e715ff77e\scratch\backup_okami_20261201\unit_villager.glb"
PREVIEW_VILLAGER = r"C:\Users\user\.gemini\antigravity\brain\cfd49e54-c8d1-47f6-9701-9a5e715ff77e\scratch\villager_4eras_preview.png"
PREVIEW_ARCH = r"C:\Users\user\.gemini\antigravity\brain\cfd49e54-c8d1-47f6-9701-9a5e715ff77e\scratch\arch_era_modules_preview.png"

_TMP_TEX_DIR = tempfile.mkdtemp(prefix="okami_era_tex_")


# ==============================================================================
# 1. PROCEDURAL SUMI-E PBR TEXTURES (MATCHING bldg_jp_*.glb CHARCOAL & WASHI!)
# ==============================================================================

def _hash_noise(gx, gy, seed=0):
    n = np.sin(gx * 127.1 + gy * 311.7 + seed * 74.7) * 43758.5453123
    return n - np.floor(n)


def fbm2d(u, v, octaves=4, freq=6.0, seed=0):
    acc = np.zeros_like(u, dtype=np.float32)
    amp = 0.5
    norm = 0.0
    f = freq
    for o in range(octaves):
        x, y = u * f, v * f
        xi, yi = np.floor(x), np.floor(y)
        xf, yf = x - xi, y - yi
        sx = xf * xf * (3.0 - 2.0 * xf)
        sy = yf * yf * (3.0 - 2.0 * yf)
        ix0, iy0 = np.mod(xi, f), np.mod(yi, f)
        ix1, iy1 = np.mod(xi + 1.0, f), np.mod(yi + 1.0, f)
        v00 = _hash_noise(ix0, iy0, seed + o * 17)
        v10 = _hash_noise(ix1, iy0, seed + o * 17)
        v01 = _hash_noise(ix0, iy1, seed + o * 17)
        v11 = _hash_noise(ix1, iy1, seed + o * 17)
        acc += ((v00 * (1 - sx) + v10 * sx) * (1 - sy) + (v01 * (1 - sx) + v11 * sx) * sy) * amp
        norm += amp
        amp *= 0.5
        f *= 2.0
    return acc / max(norm, 1e-6)


def height_to_normal(h, strength=2.6):
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nz = np.ones_like(h, dtype=np.float32)
    nx, ny = -gx, -gy
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    return np.clip(np.stack([nx * inv * 0.5 + 0.5, ny * inv * 0.5 + 0.5, nz * inv * 0.5 + 0.5], axis=-1), 0.0, 1.0).astype(np.float32)


def _array_to_blender_image(name, rgb_or_gray, is_data=False):
    h, w = rgb_or_gray.shape[:2]
    if rgb_or_gray.ndim == 2:
        rgba = np.stack([rgb_or_gray, rgb_or_gray, rgb_or_gray, np.ones_like(rgb_or_gray)], axis=-1)
    elif rgb_or_gray.shape[2] == 3:
        rgba = np.concatenate([rgb_or_gray, np.ones((h, w, 1), dtype=np.float32)], axis=-1)
    else:
        rgba = rgb_or_gray
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False)
    img.colorspace_settings.name = 'Non-Color' if is_data else 'sRGB'
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel())
    img.update()
    png_path = os.path.join(_TMP_TEX_DIR, f"{name}.png")
    img.filepath_raw = png_path
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img


def make_pbr_mat(name, alb, height, rough, metallic=0.0, normal_str=1.2, emit_rgb=None, emit_str=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = metallic
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    an = nt.nodes.new("ShaderNodeTexImage")
    an.image = _array_to_blender_image(f"{name}_alb", alb, is_data=False)
    nt.links.new(tc.outputs["UV"], an.inputs["Vector"])
    nt.links.new(an.outputs["Color"], bsdf.inputs["Base Color"])

    rn = nt.nodes.new("ShaderNodeTexImage")
    rn.image = _array_to_blender_image(f"{name}_rgh", rough, is_data=True)
    nt.links.new(tc.outputs["UV"], rn.inputs["Vector"])
    nt.links.new(rn.outputs["Color"], bsdf.inputs["Roughness"])

    if height is not None and normal_str > 0:
        nn = nt.nodes.new("ShaderNodeTexImage")
        nn.image = _array_to_blender_image(f"{name}_nrm", height_to_normal(height, 3.0), is_data=True)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_str
        nt.links.new(tc.outputs["UV"], nn.inputs["Vector"])
        nt.links.new(nn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

    if emit_rgb is not None and emit_str > 0:
        bsdf.inputs["Emission Color"].default_value = (*emit_rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_str
    return mat


def make_era_materials():
    lin = np.linspace(0.0, 1.0, 256, endpoint=False, dtype=np.float32)
    u, v = np.meshgrid(lin, lin)
    mats = {}

    # 1. Authentic Charcoal-Graphite Japanese Kawara Roof Tiles (EXACT tone match to bldg_jp_*.glb!)
    tile_col = np.sin(u * 14.0 * math.pi * 2.0) * 0.5 + 0.5
    tile_row = np.mod(v * 10.0, 1.0)
    seam = (tile_row < 0.14).astype(np.float32)
    wear = fbm2d(u, v, octaves=4, freq=8.0, seed=11)
    kr = (0.14 + 0.11 * tile_col + 0.06 * wear) * (1.0 - 0.65 * seam)
    kg = (0.14 + 0.11 * tile_col + 0.06 * wear) * (1.0 - 0.65 * seam)
    kb = (0.15 + 0.11 * tile_col + 0.05 * wear) * (1.0 - 0.65 * seam)
    mats["kawara_charcoal"] = make_pbr_mat("Mat_KawaraCharcoal", np.stack([kr, kg, kb], axis=-1),
                                           tile_col * 0.65 * (1.0 - seam) + wear * 0.35,
                                           np.clip(0.58 + 0.22 * (1.0 - tile_col) + seam * 0.25, 0.38, 0.92),
                                           metallic=0.10, normal_str=1.55)

    # 2. Aged Shikkui White Castle Plaster + Dark Cedar Half-Timber + Warm Shoji Windows
    pl_n = fbm2d(u, v, octaves=4, freq=6.0, seed=21)
    beam_h = ((v < 0.12) | (v > 0.88)).astype(np.float32)
    beam_v = ((u < 0.09) | (u > 0.91) | ((u > 0.46) & (u < 0.54))).astype(np.float32)
    win = (((u > 0.16) & (u < 0.40)) | ((u > 0.60) & (u < 0.84))) & ((v > 0.26) & (v < 0.74))
    grid_w = win & ((np.mod(u * 24.0, 1.0) < 0.18) | (np.mod(v * 16.0, 1.0) < 0.18))
    wood_mask = np.clip(beam_h + beam_v + grid_w.astype(np.float32), 0.0, 1.0)
    shoji_mask = (win & (~grid_w)).astype(np.float32)
    sr = (0.87 + 0.07 * pl_n) * (1 - wood_mask) * (1 - shoji_mask) + 0.20 * wood_mask + 0.96 * shoji_mask
    sg = (0.82 + 0.06 * pl_n) * (1 - wood_mask) * (1 - shoji_mask) + 0.13 * wood_mask + 0.84 * shoji_mask
    sb = (0.71 + 0.06 * pl_n) * (1 - wood_mask) * (1 - shoji_mask) + 0.09 * wood_mask + 0.54 * shoji_mask
    mats["shikkui_wall"] = make_pbr_mat("Mat_ShikkuiWall", np.stack([sr, sg, sb], axis=-1),
                                        (1 - wood_mask) * 0.5 + wood_mask * 0.8 + pl_n * 0.15,
                                        np.clip(0.84 - 0.15 * wood_mask, 0.55, 0.94), normal_str=1.2)

    # 3. Dark Carved Cedar Wood (Sugi)
    wd = fbm2d(u * 2.0, v * 12.0, octaves=4, freq=10.0, seed=31)
    mats["cedar_dark"] = make_pbr_mat("Mat_CedarDark",
                                      np.stack([0.24 + 0.12 * wd, 0.14 + 0.08 * wd, 0.09 + 0.05 * wd], axis=-1),
                                      wd, np.clip(0.76 + 0.16 * (1 - wd), 0.55, 0.95), normal_str=1.35)

    # 4. Imperial Hammered Samurai Gold (Shachihoko, Kuwagata, Ridges)
    gn = fbm2d(u, v, octaves=4, freq=12.0, seed=41)
    scales = (np.sin(u * 22.0 * math.pi) * np.sin(v * 22.0 * math.pi)) * 0.5 + 0.5
    mats["imperial_gold"] = make_pbr_mat("Mat_ImperialGold",
                                         np.stack([0.88 + 0.09 * gn, 0.67 + 0.10 * gn, 0.20 + 0.06 * gn], axis=-1),
                                         gn * 0.6 + scales * 0.4,
                                         np.clip(0.24 + 0.18 * (1 - gn), 0.15, 0.48),
                                         metallic=0.86, normal_str=1.1,
                                         emit_rgb=(0.95, 0.68, 0.14), emit_str=0.22)

    # 5. Lacquered Black-Gold Samurai Armor & Jingasa Hat
    plate = np.mod(v * 7.0, 1.0)
    lace = ((np.mod(u * 20.0, 1.0) < 0.24) & (plate > 0.22) & (plate < 0.78)).astype(np.float32)
    gtrim = (plate > 0.84).astype(np.float32)
    groove = (plate < 0.10).astype(np.float32)
    ln = fbm2d(u, v, octaves=4, freq=9.0, seed=51)
    lr = (0.09 + 0.05 * ln) * (1 - lace - gtrim) + 0.70 * lace + 0.84 * gtrim
    lg = (0.08 + 0.04 * ln) * (1 - lace - gtrim) + 0.14 * lace + 0.62 * gtrim
    lb = (0.10 + 0.04 * ln) * (1 - lace - gtrim) + 0.10 * lace + 0.18 * gtrim
    lr *= (1 - 0.6 * groove); lg *= (1 - 0.6 * groove); lb *= (1 - 0.6 * groove)
    mats["lacquer_black"] = make_pbr_mat("Mat_EraLacquerBlack", np.stack([lr, lg, lb], axis=-1),
                                         (1 - groove) * 0.6 + lace * 0.35 + ln * 0.1,
                                         np.clip(0.26 + 0.22 * ln + lace * 0.4, 0.18, 0.85),
                                         metallic=0.24, normal_str=1.35)

    # 6. Vermilion Ceremonial Lacquer & Silk Banner
    vr = (0.66 + 0.12 * ln) * (1 - gtrim) + 0.88 * gtrim
    vg = (0.10 + 0.05 * ln) * (1 - gtrim) + 0.65 * gtrim
    vb = (0.08 + 0.04 * ln) * (1 - gtrim) + 0.18 * gtrim
    mats["vermilion_lacquer"] = make_pbr_mat("Mat_EraVermilion", np.stack([vr, vg, vb], axis=-1),
                                             ln * 0.5 + gtrim * 0.4,
                                             np.clip(0.32 + 0.20 * ln, 0.20, 0.62),
                                             metallic=0.14, normal_str=1.1)

    # 7. Woven Bamboo & Golden Straw (Shoiko basket, Mino rain cape, Hachimaki rope)
    wv = (np.sin(u * 24.0 * math.pi) * np.sin(v * 18.0 * math.pi)) * 0.5 + 0.5
    sn = fbm2d(u * 3.0, v * 1.5, octaves=4, freq=12.0, seed=61)
    mats["woven_straw"] = make_pbr_mat("Mat_EraStraw",
                                       np.stack([0.72 + 0.14 * sn - 0.10 * wv, 0.56 + 0.12 * sn - 0.08 * wv, 0.27 + 0.07 * sn], axis=-1),
                                       wv * 0.6 + sn * 0.4, np.clip(0.82 + 0.14 * sn, 0.68, 0.96), normal_str=1.45)

    # 8. Chiseled Ishigaki Furnace Stone + Molten Forge Glow
    stn = fbm2d(u, v, octaves=5, freq=8.0, seed=71)
    brick_h = (np.mod(v * 6.0, 1.0) < 0.10).astype(np.float32)
    brick_v = (np.mod(u * 5.0 + np.floor(v * 6.0) * 0.5, 1.0) < 0.08).astype(np.float32)
    mortar = np.clip(brick_h + brick_v, 0.0, 1.0)
    st_val = (0.34 + 0.18 * stn) * (1.0 - 0.55 * mortar)
    mats["furnace_stone"] = make_pbr_mat("Mat_FurnaceStone",
                                         np.stack([st_val * 0.98, st_val * 1.0, st_val * 1.05], axis=-1),
                                         (1 - mortar) * 0.7 + stn * 0.3,
                                         np.clip(0.86 + 0.10 * mortar, 0.72, 0.96), normal_str=1.5)

    mats["forge_fire"] = make_pbr_mat("Mat_ForgeFire",
                                      np.stack([np.full_like(u, 1.0), np.full_like(u, 0.55), np.full_like(u, 0.12)], axis=-1),
                                      stn, np.full_like(u, 0.3), normal_str=0.0,
                                      emit_rgb=(1.0, 0.42, 0.08), emit_str=3.2)

    return mats


# ==============================================================================
# 2. SCULPTURAL BMESH HELPER
# ==============================================================================

class SculptBuilder:
    def __init__(self, name, world_to_local=None):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.deform = self.bm.verts.layers.deform.new()
        self.mats = []
        self.mat_map = {}
        self.vg_names = []
        self.vg_map = {}
        self.w2l = world_to_local if world_to_local is not None else Matrix.Identity(4)

    def mi(self, mat):
        if mat.name not in self.mat_map:
            self.mat_map[mat.name] = len(self.mats)
            self.mats.append(mat)
        return self.mat_map[mat.name]

    def vgi(self, bname):
        if bname not in self.vg_map:
            self.vg_map[bname] = len(self.vg_names)
            self.vg_names.append(bname)
        return self.vg_map[bname]

    def _w(self, vert, wdict):
        if not wdict:
            return
        d = vert[self.deform]
        tot = sum(w for w in wdict.values() if w > 1e-4)
        if tot <= 1e-6:
            return
        for bn, w in wdict.items():
            if w > 1e-4:
                d[self.vgi(bn)] = w / tot

    def add_loft(self, rings, mat, cap_start=True, cap_end=True, uv_u=1.0, uv_v=1.0):
        m_idx = self.mi(mat)
        nr = len(rings)
        ns = len(rings[0][0])
        rows = []
        for pts, wd in rings:
            row = []
            for p in pts:
                v = self.bm.verts.new(self.w2l @ Vector(p))
                self._w(v, wd)
                row.append(v)
            rows.append(row)

        for r in range(nr - 1):
            v0 = (r / max(1, nr - 1)) * uv_v
            v1 = ((r + 1) / max(1, nr - 1)) * uv_v
            for s in range(ns):
                sn = (s + 1) % ns
                u0 = (s / ns) * uv_u
                u1 = ((s + 1) / ns) * uv_u
                try:
                    f = self.bm.faces.new((rows[r][s], rows[r][sn], rows[r + 1][sn], rows[r + 1][s]))
                    f.material_index = m_idx
                    f.smooth = True
                    for lp, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                        lp[self.uv].uv = uv
                except ValueError:
                    pass

        for is_end, cap in ((False, cap_start), (True, cap_end)):
            if not cap:
                continue
            pts_c, wd_c = rings[-1 if is_end else 0]
            cp = sum((Vector(p) for p in pts_c), Vector()) / ns
            cv = self.bm.verts.new(self.w2l @ cp)
            self._w(cv, wd_c)
            row = rows[-1 if is_end else 0]
            for s in range(ns):
                sn = (s + 1) % ns
                tri = (cv, row[s], row[sn]) if is_end else (cv, row[sn], row[s])
                try:
                    f = self.bm.faces.new(tri)
                    f.material_index = m_idx
                    f.smooth = True
                    for lp in f.loops:
                        lp[self.uv].uv = (0.5, 0.95 if is_end else 0.05)
                except ValueError:
                    pass

    def add_tube(self, centers, rxs, rys, wlist, mat, n_seg=12, cap_start=True, cap_end=True, uv_u=1.0, uv_v=1.0):
        n = len(centers)
        rings = []
        prev_r = Vector((1, 0, 0))
        for i in range(n):
            c = Vector(centers[i])
            if i == 0:
                tang = (Vector(centers[1]) - c).normalized()
            elif i == n - 1:
                tang = (c - Vector(centers[n - 2])).normalized()
            else:
                tang = (Vector(centers[i + 1]) - Vector(centers[i - 1])).normalized()
            if tang.length < 1e-6:
                tang = Vector((0, 0, 1))
            up_ref = Vector((0, -1, 0)) if abs(tang.z) > 0.9 else Vector((0, 0, 1))
            right = tang.cross(up_ref)
            if right.length < 1e-5:
                right = prev_r
            else:
                right.normalize()
                if right.dot(prev_r) < 0:
                    right = -right
            fwd = right.cross(tang).normalized()
            prev_r = right
            pts = [c + right * (math.cos(s / n_seg * math.pi * 2) * rxs[i])
                   + fwd * (math.sin(s / n_seg * math.pi * 2) * rys[i]) for s in range(n_seg)]
            rings.append((pts, wlist[i]))
        self.add_loft(rings, mat, cap_start=cap_start, cap_end=cap_end, uv_u=uv_u, uv_v=uv_v)

    def add_box(self, center, sx, sy, sz, rot_euler, wdict, mat, uv_u=1.0, uv_v=1.0):
        rm = Euler(rot_euler, 'XYZ').to_matrix()
        c = Vector(center)
        h = (sx * 0.5, sy * 0.5, sz * 0.5)
        r0 = [c + rm @ Vector((-h[0], -h[1], -h[2])), c + rm @ Vector((h[0], -h[1], -h[2])),
              c + rm @ Vector((h[0], h[1], -h[2])), c + rm @ Vector((-h[0], h[1], -h[2]))]
        r1 = [c + rm @ Vector((-h[0], -h[1], h[2])), c + rm @ Vector((h[0], -h[1], h[2])),
              c + rm @ Vector((h[0], h[1], h[2])), c + rm @ Vector((-h[0], h[1], h[2]))]
        self.add_loft([(r0, wdict), (r1, wdict)], mat, cap_start=True, cap_end=True, uv_u=uv_u, uv_v=uv_v)

    def add_curved_japanese_roof(self, center_xy, z_base, w, d, height, eave_curl, mat_tile, mat_trim, mat_gold=None, with_shachihoko=False):
        """
        Authentic curved Japanese Irimoya-style hip-and-gable roof with upturned upturned corner eaves (Sori),
        sculpted corner hip rafters, ridge beam, and optional curved Golden Shachihoko tiger-fish ornaments!
        """
        cx, cy = center_xy
        # Multi-tier concave swept roof rings (genuine Japanese concave curve, NEVER a flat cone!)
        n_tiers = 6
        rings = []
        for i in range(n_tiers):
            t = i / (n_tiers - 1)  # 0 at wide eaves -> 1 at top ridge
            # Exponential concave sweep: wide sweeping bottom, steeper top
            shrink = (1.0 - t) ** 0.72
            hw = max(w * 0.24, w * 0.5 * shrink) if t > 0.85 else w * 0.5 * (0.30 + 0.70 * shrink)
            hd = max(0.14, d * 0.5 * shrink)
            z = z_base + height * (t ** 1.18)
            # Upturned eave corners (Sori) strongest at bottom corners!
            corner_lift = eave_curl * ((1.0 - t) ** 1.6)
            # 12-point perimeter ring per height tier so eaves gracefully curve upward at corners!
            pts = [
                (cx - hw, cy - hd, z + corner_lift),
                (cx,      cy - hd * 1.03, z),
                (cx + hw, cy - hd, z + corner_lift),
                (cx + hw * 1.03, cy, z),
                (cx + hw, cy + hd, z + corner_lift),
                (cx,      cy + hd * 1.03, z),
                (cx - hw, cy + hd, z + corner_lift),
                (cx - hw * 1.03, cy, z),
            ]
            rings.append((pts, {}))
        self.add_loft(rings, mat_tile, cap_start=True, cap_end=True, uv_u=3.0, uv_v=2.0)

        # Exposed dark cedar underside rafter beams beneath sweeping eaves
        self.add_box((cx, cy, z_base - 0.04), w * 0.88, d * 0.88, 0.12, (0, 0, 0), {}, mat_trim)

        # Carved horizontal main roof ridge (Omune) with layered end tiles (Onigawara)
        ridge_w = w * 0.42
        ridge_z = z_base + height + 0.08
        ridge_mat = mat_gold if mat_gold is not None else mat_tile
        self.add_box((cx, cy, ridge_z), ridge_w, 0.20, 0.20, (0, 0, 0), {}, mat_tile)
        if mat_gold is not None:
            self.add_box((cx, cy, ridge_z + 0.11), ridge_w * 1.04, 0.23, 0.08, (0, 0, 0), {}, mat_gold)
        # Decorative upturned corner ridge tiles along all 4 hip corners
        for sx in (-1.0, 1.0):
            for sy in (-1.0, 1.0):
                p0 = (cx + sx * ridge_w * 0.46, cy + sy * 0.08, ridge_z)
                p1 = (cx + sx * w * 0.34, cy + sy * d * 0.32, z_base + height * 0.36)
                p2 = (cx + sx * w * 0.51, cy + sy * d * 0.51, z_base + eave_curl + 0.05)
                self.add_tube([p0, p1, p2], [0.075, 0.068, 0.055], [0.075, 0.068, 0.055], [{}, {}, {}],
                              ridge_mat, n_seg=6)

        # Sculpted Golden Shachihoko (curved mythical carp-tiger guardians crowning both ridge ends!)
        if with_shachihoko and mat_gold is not None:
            for sx in (-1.0, 1.0):
                bx = cx + sx * (ridge_w * 0.44)
                bz = ridge_z + 0.10
                # S-curved scaled body rising into arched fish tail!
                s_pts = [
                    (bx, cy, bz),
                    (bx + sx * 0.06, cy, bz + 0.22),
                    (bx + sx * 0.02, cy, bz + 0.48),
                    (bx + sx * 0.14, cy, bz + 0.72),
                    (bx + sx * 0.26, cy, bz + 0.88),
                ]
                self.add_tube(s_pts, [0.16, 0.14, 0.11, 0.08, 0.03], [0.12, 0.10, 0.08, 0.14, 0.22],
                              [{}] * 5, mat_gold, n_seg=9)
                # Dorsal fin crest
                self.add_box((bx - sx * 0.08, cy, bz + 0.42), 0.14, 0.04, 0.32, (0, sx * 0.35, 0), {}, mat_gold)
            # Central Imperial Golden Crest Medallion (Kamon)
            self.add_tube(
                [(cx, cy, ridge_z + 0.12), (cx, cy, ridge_z + 0.48), (cx, cy, ridge_z + 0.66)],
                [0.14, 0.20, 0.04], [0.14, 0.20, 0.04], [{}] * 3, mat_gold, n_seg=8,
            )

    def build_mesh_obj(self, parent_arm=None):
        mesh = bpy.data.meshes.new(self.name)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        self.bm.to_mesh(mesh)
        self.bm.free()

        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        for m in self.mats:
            obj.data.materials.append(m)
        for vgn in self.vg_names:
            obj.vertex_groups.new(name=vgn)

        if parent_arm is not None:
            obj.parent = parent_arm
            mod = obj.modifiers.new(name="Armature", type='ARMATURE')
            mod.object = parent_arm
        return obj


# ==============================================================================
# 3. EMBED 4 SKINNED ERA ATTIRE MESHES DIRECTLY INTO unit_villager.glb!
# ==============================================================================

def upgrade_villager_glb():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=VILLAGER_BACKUP)
    mats = make_era_materials()

    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    w2l = arm.matrix_world.inverted()

    # Exact measured villager world coordinates (head ~ Z=1.70, chest Z=1.26..1.58, front = -Y, back = +Y)
    # --- ERA I (YAYOI 弥生): Bare-headed peasant with woven hemp Hachimaki headband on hairline & rustic twine bundle ---
    b1 = SculptBuilder("Era1_Gear", world_to_local=w2l)
    # Hachimaki headband hugging forehead hairline (tilted slightly higher in front -Y so eyes stay 100% clear!)
    hb_pts = [
        (
            math.cos(s / 14.0 * math.pi * 2) * 0.072,
            0.028 + math.sin(s / 14.0 * math.pi * 2) * 0.080,
            1.842 - math.sin(s / 14.0 * math.pi * 2) * 0.018,
        )
        for s in range(15)
    ]
    b1.add_tube(hb_pts, [0.014] * 15, [0.015] * 15, [{"head": 1.0}] * 15, mats["woven_straw"], n_seg=7, cap_start=False, cap_end=False)
    # Trailing headband knot tails behind head (+Y)
    for sx in (-0.022, 0.022):
        b1.add_tube([(sx, 0.11, 1.825), (sx * 1.4, 0.165, 1.73), (sx * 1.7, 0.195, 1.63)],
                    [0.014, 0.012, 0.008], [0.008, 0.007, 0.005], [{"head": 1.0}] * 3, mats["woven_straw"], n_seg=6)
    # Humble coarse cloth travel sack resting snugly on back (+Y)
    b1.add_tube([(0, 0.14, 1.18), (0, 0.19, 1.32), (0, 0.16, 1.44)],
                [0.10, 0.14, 0.08], [0.07, 0.10, 0.06], [{"chest": 0.7, "spine1": 0.3}] * 3, mats["woven_straw"], n_seg=10)
    o1 = b1.build_mesh_obj(arm)

    # --- ERA II (HEIAN 平安): Native Sugegasa straw hat shown + Woven Bamboo Shoiko Harvest Basket + Crimson Sash ---
    b2 = SculptBuilder("Era2_Gear", world_to_local=w2l)
    # Tall woven bamboo harvest basket (Shoiko 背負子) on back (+Y)
    b2.add_tube([(0, 0.24, 1.08), (0, 0.26, 1.28), (0, 0.27, 1.48), (0, 0.27, 1.56)],
                [0.14, 0.17, 0.21, 0.22], [0.11, 0.13, 0.15, 0.15],
                [{"spine1": 0.6, "chest": 0.4}, {"chest": 1.0}, {"chest": 1.0}, {"chest": 1.0}],
                mats["woven_straw"], n_seg=12)
    # Dark cedar rim & bamboo carrying frame poles
    for sx in (-0.15, 0.15):
        b2.add_tube([(sx, 0.19, 1.02), (sx, 0.20, 1.58)], [0.022, 0.022], [0.022, 0.022],
                    [{"spine1": 0.5, "chest": 0.5}, {"chest": 1.0}], mats["cedar_dark"], n_seg=6)
    # Rolled crimson cloth bundles & golden grain peeking from top of basket
    b2.add_tube([(-0.07, 0.27, 1.54), (-0.09, 0.29, 1.72)], [0.065, 0.055], [0.065, 0.055],
                [{"chest": 1.0}] * 2, mats["vermilion_lacquer"], n_seg=8)
    b2.add_tube([(0.08, 0.27, 1.54), (0.10, 0.30, 1.70)], [0.06, 0.045], [0.06, 0.045],
                [{"chest": 1.0}] * 2, mats["imperial_gold"], n_seg=8)
    # Crimson chest/shoulder Tasuki strap
    b2.add_tube([(-0.14, -0.13, 1.55), (0.0, -0.15, 1.35), (0.15, -0.11, 1.14)],
                [0.036, 0.040, 0.036], [0.020, 0.020, 0.020],
                [{"chest": 1.0}, {"chest": 0.8, "spine1": 0.2}, {"spine1": 1.0}], mats["vermilion_lacquer"], n_seg=6)
    o2 = b2.build_mesh_obj(arm)

    # --- ERA III (KAMAKURA 鎌倉): Black-Gold Lacquered Jingasa Hat + Hara-ate Lacquer Chestplate + Sode + Straw Mino Cape ---
    b3 = SculptBuilder("Era3_Gear", world_to_local=w2l)
    # Sculpted conical black-lacquered Jingasa war hat sitting cleanly above brow (Z=1.825..2.085!)
    j3_rings = []
    for rad, z in [(0.272, 1.825), (0.222, 1.89), (0.132, 1.97), (0.048, 2.045), (0.014, 2.085)]:
        pts = [(math.cos(s / 16.0 * math.pi * 2) * rad, 0.022 + math.sin(s / 16.0 * math.pi * 2) * rad, z) for s in range(16)]
        j3_rings.append((pts, {"head": 1.0}))
    b3.add_loft(j3_rings, mats["lacquer_black"], cap_start=True, cap_end=True, uv_u=2.0, uv_v=1.0)
    # Golden rim ring & finial crown on Jingasa
    rim3 = [(math.cos(s / 16.0 * math.pi * 2) * 0.277, 0.022 + math.sin(s / 16.0 * math.pi * 2) * 0.277, 1.825) for s in range(17)]
    b3.add_tube(rim3, [0.016] * 17, [0.016] * 17, [{"head": 1.0}] * 17, mats["imperial_gold"], n_seg=6, cap_start=False, cap_end=False)
    b3.add_tube([(0, 0.022, 2.045), (0, 0.022, 2.115)], [0.045, 0.020], [0.045, 0.020], [{"head": 1.0}] * 2, mats["imperial_gold"], n_seg=8)
    # Lacquered Hara-ate samurai workman cuirass wrapping torso
    b3.add_tube([(0, 0.01, 1.09), (0, -0.01, 1.28), (0, -0.01, 1.48), (0, 0.0, 1.56)],
                [0.20, 0.22, 0.24, 0.18], [0.16, 0.18, 0.18, 0.14],
                [{"spine1": 0.7, "chest": 0.3}, {"chest": 0.85, "spine1": 0.15}, {"chest": 1.0}, {"chest": 1.0}],
                mats["lacquer_black"], n_seg=12)
    # Twin layered black Sode shoulder plates
    for bn, sgn in (("shoulder_L", 1.0), ("shoulder_R", -1.0)):
        for p_i in range(3):
            b3.add_box((sgn * (0.26 + p_i * 0.025), 0.02, 1.56 - p_i * 0.075), 0.045, 0.22, 0.08,
                       (0, -sgn * 0.28, 0), {bn: 0.75, "chest": 0.25}, mats["lacquer_black"])
    # Textured Straw Mino rain cape draping cleanly over back (+Y)
    m3_rings = []
    for r_w, z, y_off in [(0.24, 1.54, 0.17), (0.31, 1.32, 0.24), (0.36, 1.06, 0.29)]:
        pts = [(math.sin(ang) * r_w, y_off + math.cos(ang) * 0.09, z) for ang in np.linspace(-1.15, 1.15, 9)]
        # Make solid thin curved shell by going back along inner face
        pts_inner = [(p[0] * 0.92, p[1] - 0.045, p[2]) for p in reversed(pts)]
        w_m = {"chest": 0.85, "spine1": 0.15} if z > 1.25 else {"spine1": 0.75, "chest": 0.25}
        m3_rings.append((pts + pts_inner, w_m))
    b3.add_loft(m3_rings, mats["woven_straw"], cap_start=True, cap_end=True, uv_u=2.0, uv_v=1.5)
    o3 = b3.build_mesh_obj(arm)

    # --- ERA IV (SENGOKU 戦国): Imperial Crimson-Gold Jingasa + Golden Kuwagata Crescent + Gilded O-Do + Master Chest + Towering Sashimono Flag! ---
    b4 = SculptBuilder("Era4_Gear", world_to_local=w2l)
    # Grand sweeping Crimson-Gold Imperial Jingasa sitting cleanly above brow (Z=1.835..2.12!)
    j4_rings = []
    for rad, z in [(0.298, 1.835), (0.242, 1.905), (0.148, 2.00), (0.055, 2.08), (0.014, 2.12)]:
        pts = [(math.cos(s / 16.0 * math.pi * 2) * rad, 0.022 + math.sin(s / 16.0 * math.pi * 2) * rad, z) for s in range(16)]
        j4_rings.append((pts, {"head": 1.0}))
    b4.add_loft(j4_rings, mats["vermilion_lacquer"], cap_start=True, cap_end=True, uv_u=2.0, uv_v=1.0)
    # Heavy Golden Rim + Golden Kuwagata Crescent Horns on front (-Y) of master hat!
    rim4 = [(math.cos(s / 16.0 * math.pi * 2) * 0.303, 0.022 + math.sin(s / 16.0 * math.pi * 2) * 0.303, 1.835) for s in range(17)]
    b4.add_tube(rim4, [0.020] * 17, [0.020] * 17, [{"head": 1.0}] * 17, mats["imperial_gold"], n_seg=6, cap_start=False, cap_end=False)
    for sx in (-1.0, 1.0):
        b4.add_tube(
            [(sx * 0.02, -0.125, 1.98), (sx * 0.115, -0.155, 2.08), (sx * 0.19, -0.135, 2.22), (sx * 0.155, -0.11, 2.32)],
            [0.024, 0.030, 0.022, 0.007], [0.012, 0.014, 0.011, 0.005],
            [{"head": 1.0}] * 4, mats["imperial_gold"], n_seg=6,
        )
    b4.add_tube([(0, 0.022, 2.08), (0, 0.022, 2.175)], [0.048, 0.018], [0.048, 0.018], [{"head": 1.0}] * 2, mats["imperial_gold"], n_seg=8)

    # Ornate Gilded Crimson-Gold O-Do Master Cuirass + Golden Shoulder Sode
    b4.add_tube([(0, 0.01, 1.08), (0, -0.01, 1.28), (0, -0.01, 1.49), (0, 0.0, 1.57)],
                [0.21, 0.24, 0.26, 0.19], [0.17, 0.19, 0.19, 0.15],
                [{"spine1": 0.7, "chest": 0.3}, {"chest": 0.85, "spine1": 0.15}, {"chest": 1.0}, {"chest": 1.0}],
                mats["vermilion_lacquer"], n_seg=12)
    # Golden chest Mon emblem & gilded waist belt
    belt4 = [(math.cos(s / 14.0 * math.pi * 2) * 0.23, math.sin(s / 14.0 * math.pi * 2) * 0.19, 1.14) for s in range(15)]
    b4.add_tube(belt4, [0.032] * 15, [0.032] * 15, [{"spine1": 0.8, "chest": 0.2}] * 15, mats["imperial_gold"], n_seg=6, cap_start=False, cap_end=False)
    for bn, sgn in (("shoulder_L", 1.0), ("shoulder_R", -1.0)):
        for p_i in range(4):
            b4.add_box((sgn * (0.27 + p_i * 0.026), 0.02, 1.58 - p_i * 0.068), 0.05, 0.24, 0.075,
                       (0, -sgn * 0.30, 0), {bn: 0.75, "chest": 0.25},
                       mats["imperial_gold"] if p_i == 0 else mats["vermilion_lacquer"])

    # Lacquered Black & Gold Master Engineer Pack on back (+Y) + Towering Personal Sashimono Guild Banner!
    b4.add_box((0, 0.27, 1.32), 0.34, 0.20, 0.42, (0, 0, 0), {"chest": 0.85, "spine1": 0.15}, mats["lacquer_black"])
    b4.add_box((0, 0.27, 1.48), 0.36, 0.22, 0.05, (0, 0, 0), {"chest": 1.0}, mats["imperial_gold"])
    b4.add_box((0, 0.27, 1.16), 0.36, 0.22, 0.05, (0, 0, 0), {"chest": 0.6, "spine1": 0.4}, mats["imperial_gold"])
    # Tall Golden Sashimono Banner Pole rising to Z=2.68m + Flowing Crimson-Gold Guild Flag!
    b4.add_tube([(0, 0.36, 1.15), (0, 0.40, 1.95), (0, 0.42, 2.68)],
                [0.022, 0.020, 0.016], [0.022, 0.020, 0.016],
                [{"chest": 1.0}] * 3, mats["imperial_gold"], n_seg=7)
    b4.add_tube([(0, 0.42, 2.62), (0, 0.86, 2.62)], [0.018, 0.015], [0.018, 0.015], [{"chest": 1.0}] * 2, mats["imperial_gold"], n_seg=6)
    # Sculpted gently billowing Sashimono war flag behind villager!
    flag_rings = []
    for iz in range(5):
        tz = iz / 4.0
        z = 1.78 + tz * 0.82
        wave_x = math.sin(tz * math.pi * 1.5) * 0.045
        pts = [
            (wave_x - 0.012, 0.43, z),
            (wave_x + 0.012, 0.43, z),
            (wave_x + 0.012, 0.84, z),
            (wave_x - 0.012, 0.84, z),
        ]
        flag_rings.append((pts, {"chest": 1.0}))
    b4.add_loft(flag_rings, mats["vermilion_lacquer"], cap_start=True, cap_end=True)
    # Golden Mon square badge on both faces of the Sashimono flag
    b4.add_box((0.0, 0.64, 2.28), 0.036, 0.18, 0.18, (0, 0, 0), {"chest": 1.0}, mats["imperial_gold"])
    o4 = b4.build_mesh_obj(arm)

    # Export updated unit_villager.glb with ALL original animations & tools + 4 new Era gears!
    out_villager = os.path.join(MODELS_DIR, "unit_villager.glb")
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=out_villager,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_animations=True,
        export_skins=True,
    )
    print(f"[EXPORTED] unit_villager.glb with Era1-4 skinned gears: {os.path.getsize(out_villager)/1024:.1f} KB")

    # Render studio 4-era villager lineup preview (Era I, II, III, IV side by side!)
    render_villager_4era_preview(out_villager)


def render_villager_4era_preview(villager_glb):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items else 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = 1400
    scene.render.resolution_y = 620
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.80, 0.75, 0.66, 1.0)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.85

    bpy.ops.mesh.primitive_plane_add(size=18, location=(0, 0, 0))
    gmat = bpy.data.materials.new("G")
    gmat.use_nodes = True
    gmat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.52, 0.56, 0.44, 1.0)
    bpy.context.active_object.data.materials.append(gmat)

    for nm, rot, en in [("Key", (math.radians(52), 0, math.radians(32)), 3.2), ("Fill", (math.radians(58), 0, math.radians(-42)), 1.4)]:
        ld = bpy.data.lights.new(nm, 'SUN')
        ld.energy = en
        lo = bpy.data.objects.new(nm, ld)
        lo.rotation_euler = rot
        scene.collection.objects.link(lo)

    xs = [-2.55, -0.85, 0.85, 2.55]
    for era_i, xpos in enumerate(xs, start=1):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=villager_glb)
        added = [o for o in bpy.data.objects if o not in before]
        for o in added:
            if o.parent is None:
                o.location.x = xpos
                o.rotation_euler.z = math.radians(28)
            n = o.name
            if any(n.startswith(p) for p in ("Tool_", "Carry_", "Icosphere")):
                o.hide_render = True
            if "ricehat" in n.lower():
                o.hide_render = (era_i != 2)
            for e in (1, 2, 3, 4):
                if n.startswith(f"Era{e}_Gear"):
                    o.hide_render = (era_i != e)

    cd = bpy.data.cameras.new("Cam")
    cd.lens = 45
    co = bpy.data.objects.new("Cam", cd)
    co.location = (0.0, -7.2, 1.65)
    co.rotation_euler = (math.radians(84), 0, 0)
    scene.collection.objects.link(co)
    scene.camera = co
    scene.render.filepath = PREVIEW_VILLAGER
    bpy.ops.render.render(write_still=True)
    print(f"[PREVIEW] Rendered 4-Era Villager lineup -> {PREVIEW_VILLAGER}")


# ==============================================================================
# 4. EXPORT 3 SCULPTED JAPANESE ARCHITECTURAL ERA MODULES (NO BLUE LEGO BOXES!)
# ==============================================================================

def export_single_mesh_glb(filename, build_fn):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = make_era_materials()
    sb = SculptBuilder(filename.replace(".glb", ""))
    build_fn(sb, mats)
    obj = sb.build_mesh_obj(None)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    out_path = os.path.join(MODELS_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
    )
    print(f"[EXPORTED] {filename}: {os.path.getsize(out_path)/1024:.1f} KB")
    return out_path


def build_era3_pagoda_tier(sb, mats):
    """Authentic Kamakura 2nd-tier Japanese Yagura/Pagoda story (charcoal Kawara curved roof + Shikkui walls)."""
    # Carved cedar timber gallery balcony + vermilion railing posts
    sb.add_box((0, 0, 0.06), 2.18, 2.02, 0.14, (0, 0, 0), {}, mats["cedar_dark"])
    for sx in (-1.04, 1.04):
        sb.add_box((sx, 0, 0.24), 0.08, 1.98, 0.08, (0, 0, 0), {}, mats["cedar_dark"])
    for sy in (-0.96, 0.96):
        sb.add_box((0, sy, 0.24), 2.12, 0.08, 0.08, (0, 0, 0), {}, mats["cedar_dark"])
    for sx in (-1.02, 0, 1.02):
        for sy in (-0.94, 0.94):
            sb.add_box((sx, sy, 0.18), 0.09, 0.09, 0.24, (0, 0, 0), {}, mats["cedar_dark"])
            sb.add_tube([(sx, sy, 0.28), (sx, sy, 0.36)], [0.05, 0.02], [0.05, 0.02], [{}, {}], mats["imperial_gold"], n_seg=6)

    # Shikkui white castle plaster story with dark timber beams & warm lattice shoji windows
    sb.add_box((0, 0, 0.56), 1.82, 1.66, 0.92, (0, 0, 0), {}, mats["shikkui_wall"], uv_u=2.0, uv_v=1.0)

    # Sweeping curved charcoal-kawara Japanese Irimoya Roof matching bldg_jp_*.glb tiles!
    sb.add_curved_japanese_roof(
        center_xy=(0, 0), z_base=1.02, w=3.15, d=2.90, height=0.92, eave_curl=0.22,
        mat_tile=mats["kawara_charcoal"], mat_trim=mats["cedar_dark"], mat_gold=None, with_shachihoko=False,
    )


def build_era4_tenshu_crown(sb, mats):
    """Grand Sengoku Imperial Tenshukaku Crown (curved charcoal roof + gilded trim + sculpted Golden Shachihoko!)."""
    # Carved vermilion-and-gold balcony gallery
    sb.add_box((0, 0, 0.07), 2.38, 2.20, 0.14, (0, 0, 0), {}, mats["cedar_dark"])
    for sx in (-1.14, 1.14):
        sb.add_box((sx, 0, 0.28), 0.08, 2.16, 0.08, (0, 0, 0), {}, mats["vermilion_lacquer"])
    for sy in (-1.04, 1.04):
        sb.add_box((0, sy, 0.28), 2.32, 0.08, 0.08, (0, 0, 0), {}, mats["vermilion_lacquer"])
    for sx in (-1.12, -0.38, 0.38, 1.12):
        for sy in (-1.02, 1.02):
            sb.add_box((sx, sy, 0.20), 0.08, 0.08, 0.26, (0, 0, 0), {}, mats["vermilion_lacquer"])
            sb.add_tube([(sx, sy, 0.32), (sx, sy, 0.42)], [0.055, 0.02], [0.055, 0.02], [{}, {}], mats["imperial_gold"], n_seg=6)

    # 1st Upper Shikkui Story with Golden Corner Pillars
    sb.add_box((0, 0, 0.58), 1.96, 1.80, 0.94, (0, 0, 0), {}, mats["shikkui_wall"], uv_u=2.0, uv_v=1.0)
    for sx in (-0.98, 0.98):
        for sy in (-0.90, 0.90):
            sb.add_box((sx, sy, 0.58), 0.12, 0.12, 0.96, (0, 0, 0), {}, mats["imperial_gold"])

    # Lower Gilded Curved Irimoya Eave Skirt
    sb.add_curved_japanese_roof(
        center_xy=(0, 0), z_base=1.04, w=3.45, d=3.18, height=0.72, eave_curl=0.25,
        mat_tile=mats["kawara_charcoal"], mat_trim=mats["cedar_dark"], mat_gold=mats["imperial_gold"], with_shachihoko=False,
    )

    # Top Imperial Tenshu Lantern Watch Story + Sweeping Golden-Crowned Roof with Sculpted Golden Shachihoko!
    sb.add_box((0, 0, 1.82), 1.24, 1.12, 0.66, (0, 0, 0), {}, mats["shikkui_wall"], uv_u=1.0, uv_v=1.0)
    for sx in (-0.62, 0.62):
        for sy in (-0.56, 0.56):
            sb.add_box((sx, sy, 1.82), 0.10, 0.10, 0.68, (0, 0, 0), {}, mats["imperial_gold"])

    sb.add_curved_japanese_roof(
        center_xy=(0, 0), z_base=2.14, w=2.55, d=2.35, height=0.88, eave_curl=0.26,
        mat_tile=mats["kawara_charcoal"], mat_trim=mats["cedar_dark"], mat_gold=mats["imperial_gold"], with_shachihoko=True,
    )


def build_era_forge_tatara(sb, mats):
    """Authentic Japanese Stone Tatara Smelting Furnace with Glowing Molten Hearth & Tiled Hood Chimney."""
    # Stepped chiseled stone furnace base
    sb.add_box((0, 0, 0.58), 1.28, 1.24, 1.16, (0, 0, 0), {}, mats["furnace_stone"], uv_u=2.0, uv_v=2.0)
    # Recessed glowing molten steel furnace hearth on front (-Y)
    sb.add_box((0, -0.58, 0.42), 0.62, 0.18, 0.56, (0, 0, 0), {}, mats["forge_fire"])
    sb.add_box((0, -0.60, 0.74), 0.78, 0.22, 0.14, (0, 0, 0), {}, mats["cedar_dark"])
    # Tapering stone chimney stack
    sb.add_tube([(0, 0.08, 1.12), (0, 0.08, 2.25), (0, 0.08, 2.85)],
                [0.44, 0.34, 0.28], [0.42, 0.32, 0.26], [{}] * 3, mats["furnace_stone"], n_seg=8)
    # Curved miniature charcoal-kawara chimney rain hood!
    sb.add_curved_japanese_roof(
        center_xy=(0, 0.08), z_base=2.92, w=1.18, d=1.12, height=0.42, eave_curl=0.10,
        mat_tile=mats["kawara_charcoal"], mat_trim=mats["cedar_dark"], mat_gold=mats["imperial_gold"], with_shachihoko=False,
    )


def render_arch_preview(paths):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items else 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = 1350
    scene.render.resolution_y = 580
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.78, 0.74, 0.66, 1.0)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.85

    for nm, rot, en in [("Key", (math.radians(52), 0, math.radians(30)), 3.2), ("Fill", (math.radians(58), 0, math.radians(-40)), 1.4)]:
        ld = bpy.data.lights.new(nm, 'SUN')
        ld.energy = en
        lo = bpy.data.objects.new(nm, ld)
        lo.rotation_euler = rot
        scene.collection.objects.link(lo)

    for p, xpos in zip(paths, [-3.6, 0.2, 3.6]):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=p)
        for o in bpy.data.objects:
            if o not in before and o.parent is None:
                o.location.x = xpos
                o.rotation_euler.z = math.radians(28)

    cd = bpy.data.cameras.new("Cam")
    cd.lens = 40
    co = bpy.data.objects.new("Cam", cd)
    co.location = (0.0, -10.2, 3.4)
    co.rotation_euler = (math.radians(78), 0, 0)
    scene.collection.objects.link(co)
    scene.camera = co
    scene.render.filepath = PREVIEW_ARCH
    bpy.ops.render.render(write_still=True)
    print(f"[PREVIEW] Rendered 3 architectural Era modules -> {PREVIEW_ARCH}")


def main():
    upgrade_villager_glb()
    arch_paths = [
        export_single_mesh_glb("era3_pagoda_tier.glb", build_era3_pagoda_tier),
        export_single_mesh_glb("era4_tenshu_crown.glb", build_era4_tenshu_crown),
        export_single_mesh_glb("era_forge_tatara.glb", build_era_forge_tatara),
    ]
    render_arch_preview(arch_paths)
    print("ALL ERA VILLAGER & ARCHITECTURAL UPGRADES BUILT SUCCESSFULLY!")


if __name__ == "__main__":
    main()
