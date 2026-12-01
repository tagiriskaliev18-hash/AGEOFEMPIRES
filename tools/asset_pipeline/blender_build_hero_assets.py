"""
Blender 5.3 Asset Builder for ŌKAMI: Age of Shoguns (v2.3.0)
Builds:
  1. bldg_jp_hero_altar.glb — Sacred Hero Summoning Altar (Алтарь Героев · 英雄殿)
  2. unit_hero_onijutsu.glb — Epic Fire Demon Warlord Onijutsu (Демон Онидзюцу · 鬼術):
     - Faceted Glowing Ruby Demon Kabuto Helmet + Gold Maedate Crescent + Sweeping Imperial Horns
     - Dark Obsidian-Lacquer Samurai Armor etched with glowing fire-gold Japanese Kanji (炎 · 鬼 · 覇 · 火)
       across O-Do cuirass, Kusazuri tassets, 3-tier Sode pauldrons, Kote bracers & Suneate greaves
     - Volcanic obsidian flesh with glowing ruby-magma veins + dark demon brocade sash
     - Blazing Fudo Myo-o Fire-Ring Halo + Runic Ruby-Crowned Flaming Kanabo
     - 9 full skeletal NLA animations: Idle, Walk, Run, Attack, Attack2, Death +
       CastSlam (Skill 1: Lava Fissure), CastSummon (Skill 2: Terracotta Horde), CastDevour (Skill 3: Devour)
"""

import bpy
import bmesh
import math
import os
import tempfile
import numpy as np
from mathutils import Vector, Matrix, Euler

MODELS_DIR = r"C:\Users\user\Desktop\ageofempires\AGEOFEMPIRES\game\public\assets\models"
SCRATCH_DIR = r"C:\Users\user\.gemini\antigravity\brain\cfd49e54-c8d1-47f6-9701-9a5e715ff77e\scratch"
ONI_SRC = os.path.join(MODELS_DIR, "yokai_oni.glb")
TMP_TEX_DIR = os.path.join(tempfile.gettempdir(), "okami_hero_tex_v23_epic")
os.makedirs(TMP_TEX_DIR, exist_ok=True)
os.makedirs(SCRATCH_DIR, exist_ok=True)
FPS = 24


def make_packed_image(name, rgba_arr, is_non_color=False):
    h, w, _ = rgba_arr.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = 'Non-Color' if is_non_color else 'sRGB'
    flat = np.clip(rgba_arr, 0.0, 1.0).astype(np.float32).ravel()
    img.pixels.foreach_set(flat)
    img.update()
    fpath = os.path.join(TMP_TEX_DIR, f"{name}.png")
    img.filepath_raw = fpath
    img.file_format = 'PNG'
    img.save()
    img.pack()
    return img


def height_to_normal_rgba(h_map, strength=2.2):
    gx = np.roll(h_map, -1, axis=1) - np.roll(h_map, 1, axis=1)
    gy = np.roll(h_map, -1, axis=0) - np.roll(h_map, 1, axis=0)
    nx = -gx * strength
    ny = -gy * strength
    nz = np.ones_like(h_map)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    return np.stack([nx / ln * 0.5 + 0.5, ny / ln * 0.5 + 0.5, nz / ln * 0.5 + 0.5, np.ones_like(h_map)], axis=-1)


def make_pbr_mat(name, base_rgba, rough_val=0.55, metal_val=0.0, emissive_rgb=None, emissive_str=0.0, normal_rgba=None):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if isinstance(base_rgba, np.ndarray):
        img = make_packed_image(f"tex_{name}", base_rgba, is_non_color=False)
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = base_rgba

    bsdf.inputs["Roughness"].default_value = rough_val
    bsdf.inputs["Metallic"].default_value = metal_val
    if emissive_rgb is not None and emissive_str > 0:
        bsdf.inputs["Emission Color"].default_value = (*emissive_rgb, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emissive_str
    if normal_rgba is not None:
        t_n = nt.nodes.new("ShaderNodeTexImage")
        t_n.image = make_packed_image(f"tex_{name}_nrm", normal_rgba, is_non_color=True)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.85
        nt.links.new(t_n.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_emissive_masked_mat(name, base_rgba, emis_rgba, rough_val=0.42, metal_val=0.18, emissive_str=2.6, normal_rgba=None):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    t_base = nt.nodes.new("ShaderNodeTexImage")
    t_base.image = make_packed_image(f"tex_{name}_base", base_rgba, is_non_color=False)
    nt.links.new(t_base.outputs["Color"], bsdf.inputs["Base Color"])

    t_emis = nt.nodes.new("ShaderNodeTexImage")
    t_emis.image = make_packed_image(f"tex_{name}_emis", emis_rgba, is_non_color=False)
    nt.links.new(t_emis.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = emissive_str
    bsdf.inputs["Roughness"].default_value = rough_val
    bsdf.inputs["Metallic"].default_value = metal_val

    if normal_rgba is not None:
        t_n = nt.nodes.new("ShaderNodeTexImage")
        t_n.image = make_packed_image(f"tex_{name}_nrm", normal_rgba, is_non_color=True)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.90
        nt.links.new(t_n.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _draw_brush_stroke(mask, u, v, x0, y0, x1, y1, width):
    """Draws a crisp tapered calligraphic brush stroke segment into a 0..1 numpy mask."""
    dx = x1 - x0
    dy = y1 - y0
    l2 = dx * dx + dy * dy + 1e-8
    t = np.clip(((u - x0) * dx + (v - y0) * dy) / l2, 0.0, 1.0)
    px = x0 + t * dx
    py = y0 + t * dy
    dist = np.sqrt((u - px) ** 2 + (v - py) ** 2)
    # Tapered brush width: slightly bolder at entry & center, crisp taper at exit
    w_t = width * (0.65 + 0.55 * np.sin(t * math.pi))
    stroke = np.clip(1.0 - (dist - w_t * 0.55) / (w_t * 0.65 + 1e-5), 0.0, 1.0)
    np.maximum(mask, stroke, out=mask)


def _stamp_kanji_flame(mask, u, v, cx, cy, sc):
    """Stamps bold Japanese Kanji '炎' (Double-Fire / Blaze) centered at (cx, cy)."""
    # Top 火 (fire)
    for dy_off, s_sub in ((0.20 * sc, 0.44 * sc), (-0.22 * sc, 0.52 * sc)):
        yc = cy + dy_off
        # Central curving spine & left/right legs
        _draw_brush_stroke(mask, u, v, cx, yc + 0.46 * s_sub, cx - 0.04 * s_sub, yc - 0.02 * s_sub, 0.075 * s_sub)
        _draw_brush_stroke(mask, u, v, cx - 0.04 * s_sub, yc - 0.02 * s_sub, cx - 0.44 * s_sub, yc - 0.46 * s_sub, 0.072 * s_sub)
        _draw_brush_stroke(mask, u, v, cx - 0.01 * s_sub, yc - 0.04 * s_sub, cx + 0.46 * s_sub, yc - 0.46 * s_sub, 0.078 * s_sub)
        # Left & right ember ticks
        _draw_brush_stroke(mask, u, v, cx - 0.34 * s_sub, yc + 0.24 * s_sub, cx - 0.20 * s_sub, yc + 0.04 * s_sub, 0.068 * s_sub)
        _draw_brush_stroke(mask, u, v, cx + 0.36 * s_sub, yc + 0.26 * s_sub, cx + 0.16 * s_sub, yc + 0.06 * s_sub, 0.068 * s_sub)


def _stamp_kanji_oni(mask, u, v, cx, cy, sc):
    """Stamps bold Japanese Kanji '鬼' (Oni / Demon) centered at (cx, cy)."""
    w = 0.055 * sc
    # Top horn tick
    _draw_brush_stroke(mask, u, v, cx + 0.02 * sc, cy + 0.48 * sc, cx - 0.08 * sc, cy + 0.34 * sc, w)
    # Head box 田
    _draw_brush_stroke(mask, u, v, cx - 0.26 * sc, cy + 0.34 * sc, cx + 0.26 * sc, cy + 0.34 * sc, w)
    _draw_brush_stroke(mask, u, v, cx - 0.26 * sc, cy + 0.34 * sc, cx - 0.22 * sc, cy + 0.02 * sc, w)
    _draw_brush_stroke(mask, u, v, cx + 0.26 * sc, cy + 0.34 * sc, cx + 0.22 * sc, cy + 0.02 * sc, w)
    _draw_brush_stroke(mask, u, v, cx - 0.23 * sc, cy + 0.18 * sc, cx + 0.23 * sc, cy + 0.18 * sc, w * 0.85)
    _draw_brush_stroke(mask, u, v, cx - 0.22 * sc, cy + 0.02 * sc, cx + 0.22 * sc, cy + 0.02 * sc, w)
    _draw_brush_stroke(mask, u, v, cx, cy + 0.34 * sc, cx, cy + 0.02 * sc, w * 0.85)
    # Sweeping legs 儿
    _draw_brush_stroke(mask, u, v, cx - 0.08 * sc, cy + 0.02 * sc, cx - 0.38 * sc, cy - 0.46 * sc, w * 1.05)
    _draw_brush_stroke(mask, u, v, cx + 0.08 * sc, cy + 0.02 * sc, cx + 0.08 * sc, cy - 0.38 * sc, w)
    _draw_brush_stroke(mask, u, v, cx + 0.08 * sc, cy - 0.38 * sc, cx + 0.40 * sc, cy - 0.40 * sc, w)
    _draw_brush_stroke(mask, u, v, cx + 0.40 * sc, cy - 0.40 * sc, cx + 0.42 * sc, cy - 0.26 * sc, w * 0.9)
    # Right tail mu 厶
    _draw_brush_stroke(mask, u, v, cx + 0.26 * sc, cy - 0.04 * sc, cx + 0.18 * sc, cy - 0.22 * sc, w * 0.8)
    _draw_brush_stroke(mask, u, v, cx + 0.18 * sc, cy - 0.22 * sc, cx + 0.34 * sc, cy - 0.20 * sc, w * 0.8)


def _stamp_kanji_king(mask, u, v, cx, cy, sc):
    """Stamps bold Japanese Kanji '王' / '天' (Sovereign / Demon Lord) centered at (cx, cy)."""
    w = 0.062 * sc
    _draw_brush_stroke(mask, u, v, cx - 0.30 * sc, cy + 0.36 * sc, cx + 0.30 * sc, cy + 0.36 * sc, w)
    _draw_brush_stroke(mask, u, v, cx - 0.24 * sc, cy + 0.02 * sc, cx + 0.24 * sc, cy + 0.02 * sc, w)
    _draw_brush_stroke(mask, u, v, cx - 0.36 * sc, cy - 0.36 * sc, cx + 0.36 * sc, cy - 0.36 * sc, w * 1.1)
    _draw_brush_stroke(mask, u, v, cx, cy + 0.36 * sc, cx, cy - 0.36 * sc, w * 1.05)


def gen_kanji_dark_armor_textures(sz=512):
    """
    Generates an epic dark obsidian-lacquer Japanese samurai armor PBR set (Base + Emissive + Normal)
    featuring lamellar kozane plating, hammered dark steel sheen, forged gold borders,
    and razor-crisp glowing fire-gold Japanese Kanji (炎 · 鬼 · 王)!
    """
    yy, xx = np.mgrid[0:sz, 0:sz]
    u = xx / sz
    v = yy / sz

    # Forged dark obsidian-iron grain + subtle samurai kozane horizontal lacquer lames
    hammer = (np.sin(u * 68.0 + np.cos(v * 52.0)) * 0.5 + 0.5) * 0.03
    lame_v = (v * 8.0) % 1.0
    lame_seam = np.exp(-((lame_v - 0.04) / 0.03) ** 2)
    lame_bevel = np.clip(lame_v * 1.4, 0.0, 1.0) * 0.035

    # Ornate gold trim bands at top & bottom edges of armor panels
    border_gold = (v < 0.075) | (v > 0.925) | ((u < 0.045) | (u > 0.955))
    inner_ruby_line = ((v >= 0.075) & (v < 0.105)) | ((v > 0.895) & (v <= 0.925))

    # Crisp calligraphic Japanese Kanji etched in glowing molten gold-ruby across the armor!
    kanji_mask = np.zeros_like(u, dtype=np.float32)
    # 4-panel repeating calligraphy medallions so front, back, pauldrons & tassets all display bold kanji!
    _stamp_kanji_flame(kanji_mask, u, v, 0.25, 0.52, 0.36)  # 炎 (Blaze)
    _stamp_kanji_oni(kanji_mask, u, v, 0.75, 0.52, 0.36)    # 鬼 (Oni Demon)
    _stamp_kanji_king(kanji_mask, u, v, 0.50, 0.52, 0.28)   # 王 (Warlord)
    _stamp_kanji_flame(kanji_mask, u, v, 0.02, 0.52, 0.28)  # wrap edge
    _stamp_kanji_flame(kanji_mask, u, v, 0.98, 0.52, 0.28)

    # Subtle glowing fire aura halo tightly hugging each Kanji stroke
    kanji_glow = np.clip(kanji_mask * 1.25, 0.0, 1.0)
    kanji_core = np.clip((kanji_mask - 0.35) / 0.65, 0.0, 1.0)

    # Deep mirror-obsidian dark lacquer base (#0e0c13) — contrasts dramatically with glowing gold-ruby Kanji!
    base_val = 0.055 + hammer + lame_bevel - lame_seam * 0.035
    r = base_val * 1.05
    g = base_val * 0.92
    b = base_val * 1.22

    # Gold border trim & ruby inlay strip
    r = np.where(border_gold, 0.86, np.where(inner_ruby_line, 0.72, r))
    g = np.where(border_gold, 0.62, np.where(inner_ruby_line, 0.07, g))
    b = np.where(border_gold, 0.16, np.where(inner_ruby_line, 0.10, b))

    # Mix blazing fire-gold Kanji calligraphy onto the dark obsidian plates
    r = r * (1.0 - kanji_glow) + (0.98 * kanji_core + 0.88 * (1.0 - kanji_core)) * kanji_glow
    g = g * (1.0 - kanji_glow) + (0.76 * kanji_core + 0.26 * (1.0 - kanji_core)) * kanji_glow
    b = b * (1.0 - kanji_glow) + (0.18 * kanji_core + 0.04 * (1.0 - kanji_core)) * kanji_glow
    base = np.stack([r, g, b, np.ones_like(r)], axis=-1)

    # Masked emission: Kanji glow fiercely like molten gold-fire runes + subtle ruby inlay ember!
    er = kanji_glow * 1.0 + np.where(inner_ruby_line, 0.45, 0.0)
    eg = kanji_glow * (0.48 * kanji_core + 0.16) + np.where(inner_ruby_line, 0.03, 0.0)
    eb = kanji_glow * 0.05 + np.where(inner_ruby_line, 0.05, 0.0)
    emis = np.stack([er, eg, eb, np.ones_like(er)], axis=-1)

    # Height -> Normal map for engraved Kanji grooves + lamellar plates
    h_map = 0.5 + lame_bevel * 3.0 - lame_seam * 0.45 + kanji_core * 0.35 + np.where(border_gold, 0.25, 0.0)
    nrm = height_to_normal_rgba(h_map, strength=2.6)
    return base, emis, nrm


def gen_ruby_helmet_textures(sz=512):
    """
    Generates an epic faceted Royal Ruby Kabuto Helmet PBR texture (Base + Inner Ruby Glow + Normal):
    deep pigeon-blood crimson crystal facets, gold filigree seams, and radiant inner ruby heart!
    """
    yy, xx = np.mgrid[0:sz, 0:sz]
    u = xx / sz
    v = yy / sz

    # Traditional suji-bachi kabuto vertical crystal ribs (16 sculpted ruby flutes!)
    ribs = np.abs(np.sin(u * 16.0 * math.pi))
    rib_ridge = (1.0 - ribs) ** 2.6
    # Crystalline diamond facet shimmer across the ruby dome
    facet_a = np.abs(np.sin((u * 16.0 + v * 9.0) * math.pi))
    facet_b = np.abs(np.cos((u * 16.0 - v * 11.0) * math.pi))
    crystal = 0.55 * facet_a + 0.45 * facet_b
    glint = np.clip((crystal - 0.68) * 3.2, 0.0, 1.0) ** 2.0

    # Deep crimson pigeon-blood ruby -> bright luminescent scarlet crystal facets
    r = np.clip(0.46 + 0.44 * crystal + 0.18 * glint - 0.20 * rib_ridge, 0.0, 1.0)
    g = np.clip(0.02 + 0.06 * crystal + 0.24 * glint, 0.0, 1.0)
    b = np.clip(0.06 + 0.10 * crystal + 0.18 * glint, 0.0, 1.0)

    # Gold filigree crown rim at base & apex of helmet
    gold_rim = (v < 0.09) | (v > 0.91) | (rib_ridge > 0.84)
    r = np.where(gold_rim, 0.95, r)
    g = np.where(gold_rim, 0.72, g)
    b = np.where(gold_rim, 0.18, b)
    base = np.stack([r, g, b, np.ones_like(r)], axis=-1)

    # Radiant inner ruby fire glow along crystal facets
    e_mask = np.where(gold_rim, 0.15, 0.24 + 0.65 * glint + 0.20 * crystal)
    emis = np.stack([e_mask * 1.0, e_mask * 0.06, e_mask * 0.12, np.ones_like(e_mask)], axis=-1)

    h_map = 0.5 + ribs * 0.42 + crystal * 0.25 + np.where(gold_rim, 0.22, 0.0)
    nrm = height_to_normal_rgba(h_map, strength=2.8)
    return base, emis, nrm


def gen_magma_skin_and_emissive(sz=512):
    yy, xx = np.mgrid[0:sz, 0:sz]
    u = xx / sz
    v = yy / sz
    n1 = np.sin(u * 17.0 + np.cos(v * 13.0) * 1.8)
    n2 = np.cos(v * 21.0 - np.sin(u * 15.0) * 1.5)
    n3 = np.sin((u + v) * 29.0) * 0.28
    vein = np.clip(1.0 - np.abs(n1 + n2 + n3) * 4.2, 0.0, 1.0) ** 2.5
    charcoal = 0.065 + 0.03 * (np.sin(u * 45.0) * np.cos(v * 45.0) * 0.5 + 0.5)
    # Deep volcanic charcoal-obsidian skin with molten ruby-orange lava cracks!
    r = charcoal * 1.1 + vein * 0.94
    g = charcoal * 0.85 + vein * 0.34
    b = charcoal * 1.05 + vein * 0.06
    base = np.stack([r, g, b, np.ones_like(r)], axis=-1)
    er = vein * 1.0
    eg = vein * 0.30
    eb = vein * 0.04
    emis = np.stack([er, eg, eb, np.ones_like(er)], axis=-1)
    h_map = 0.6 - vein * 0.45 + 0.08 * np.sin(u * 36.0 + v * 28.0)
    nrm = height_to_normal_rgba(h_map, strength=2.0)
    return base, emis, nrm


def gen_dark_brocade_tex(sz=512):
    """Dark crimson-black demon silk brocade with woven golden-ruby cloud diamonds (replaces Oni tiger pelt)."""
    yy, xx = np.mgrid[0:sz, 0:sz]
    u = xx / sz
    v = yy / sz
    dia = np.abs(np.sin(u * 12.0 * math.pi) * np.sin(v * 12.0 * math.pi))
    gold_weave = (dia > 0.82) | (v < 0.08) | (v > 0.92)
    r = np.where(gold_weave, 0.84, 0.14 + 0.12 * dia)
    g = np.where(gold_weave, 0.58, 0.03 + 0.02 * dia)
    b = np.where(gold_weave, 0.14, 0.05 + 0.04 * dia)
    return np.stack([r, g, b, np.ones_like(r)], axis=-1)


def gen_ishigaki_tex(sz=512):
    yy, xx = np.mgrid[0:sz, 0:sz]
    u = xx / sz
    v = yy / sz
    row = np.floor(v * 9.0)
    col = np.floor((u * 7.0) + (row % 2) * 0.48)
    fu = ((u * 7.0) + (row % 2) * 0.48) % 1.0
    fv = (v * 9.0) % 1.0
    mortar = (fu < 0.06) | (fv < 0.08)
    stone_hash = np.sin(row * 17.3 + col * 31.7) * 0.5 + 0.5
    grain = np.sin(u * 90 + v * 73) * 0.04 + np.cos(u * 130 - v * 111) * 0.03
    base = 0.28 + stone_hash * 0.16 + grain
    r = np.where(mortar, 0.11, base * 0.96)
    g = np.where(mortar, 0.11, base * 0.94)
    b = np.where(mortar, 0.12, base * 0.88)
    return np.stack([r, g, b, np.ones_like(r)], axis=-1)


def gen_kawara_tex(sz=512):
    yy, xx = np.mgrid[0:sz, 0:sz]
    u = xx / sz
    v = yy / sz
    rib = 0.5 + 0.5 * np.cos(u * 18.0 * math.pi * 2.0)
    tier = ((v * 12.0) % 1.0)
    seam = tier < 0.10
    val = np.where(seam, 0.09, 0.14 + rib * 0.07 + tier * 0.04)
    return np.stack([val * 0.95, val * 0.98, val * 1.08, np.ones_like(val)], axis=-1)


class MeshSculptor:
    def __init__(self, name, world_to_local=None):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.dl = self.bm.verts.layers.deform.new()
        self.vg_names = []
        self.vg_map = {}
        self.mats = []
        self.w2l = world_to_local

    def _mat_idx(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def _vg_idx(self, name):
        if name not in self.vg_map:
            self.vg_map[name] = len(self.vg_names)
            self.vg_names.append(name)
        return self.vg_map[name]

    def _pt(self, p):
        v = Vector(p)
        return (self.w2l @ v) if self.w2l is not None else v

    def add_loft(self, rings, mat, cap_start=True, cap_end=True, uv_u=1.0, uv_v=1.0):
        m_idx = self._mat_idx(mat)
        v_rings = []
        for pts, wdict in rings:
            vr = []
            for p in pts:
                v = self.bm.verts.new(self._pt(p))
                if wdict:
                    for bn, w in wdict.items():
                        v[self.dl][self._vg_idx(bn)] = w
                vr.append(v)
            v_rings.append(vr)
        n_r = len(v_rings)
        n_s = len(v_rings[0])
        for ri in range(n_r - 1):
            r0 = v_rings[ri]
            r1 = v_rings[ri + 1]
            v0 = (ri / max(1, n_r - 1)) * uv_v
            v1 = ((ri + 1) / max(1, n_r - 1)) * uv_v
            for si in range(n_s):
                sn = (si + 1) % n_s
                u0 = (si / n_s) * uv_u
                u1 = ((si + 1) / n_s) * uv_u
                try:
                    f = self.bm.faces.new((r0[si], r0[sn], r1[sn], r1[si]))
                    f.material_index = m_idx
                    f.smooth = True
                    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
                    for lp, uv in zip(f.loops, uvs):
                        lp[self.uv].uv = uv
                except ValueError:
                    pass
        for cap_flag, ring, flip in ((cap_start, v_rings[0], True), (cap_end, v_rings[-1], False)):
            if cap_flag and len(ring) >= 3:
                try:
                    f = self.bm.faces.new(list(reversed(ring)) if flip else ring)
                    f.material_index = m_idx
                    f.smooth = True
                    for lp in f.loops:
                        lp[self.uv].uv = (0.5, 0.5)
                except ValueError:
                    pass

    def add_tube(self, centers, rxs, rys, wlist, mat, n_seg=10, cap_start=True, cap_end=True, uv_u=1.0, uv_v=1.0):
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

    def add_dome(self, center, rx, ry, rz, wdict, mat, n_seg=16, n_rings=8, start_phi=0.0, end_phi=math.pi * 0.54, uv_u=1.0, uv_v=1.0):
        c = Vector(center)
        rings = []
        for ri in range(n_rings + 1):
            t = ri / n_rings
            phi = start_phi + (end_phi - start_phi) * t
            cp = math.cos(phi)
            sp = math.sin(phi)
            # Small pole cap radius > 0 so normals remain clean
            rad_mul = max(0.04, cp)
            pts = [
                (c.x + math.cos(si / n_seg * math.pi * 2) * rx * rad_mul,
                 c.y + math.sin(si / n_seg * math.pi * 2) * ry * rad_mul,
                 c.z + sp * rz)
                for si in range(n_seg)
            ]
            rings.append((pts, wdict))
        self.add_loft(rings, mat, cap_start=False, cap_end=True, uv_u=uv_u, uv_v=uv_v)

    def build_obj(self, parent_arm=None):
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


# --- World-space biomechanics helpers matching yokai_oni.glb ---
def set_world_rot(pb, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    R = pb.bone.matrix_local.to_3x3()
    Mx = Matrix.Rotation(math.radians(rx_deg), 3, 'X')
    My = Matrix.Rotation(math.radians(ry_deg), 3, 'Y')
    Mz = Matrix.Rotation(math.radians(rz_deg), 3, 'Z')
    M_w = Mz @ Mx @ My
    M_l = R.inverted() @ M_w @ R
    pb.rotation_mode = 'XYZ'
    pb.rotation_euler = M_l.to_euler('XYZ')


def set_world_loc(pb, wx=0.0, wy=0.0, wz=0.0):
    R = pb.bone.matrix_local.to_3x3()
    pb.location = R.inverted() @ Vector((wx, wy, wz))


def bake_hero_nla(arm_obj, clip_name, num_frames, pose_fn, loop=False):
    if arm_obj.animation_data is None:
        arm_obj.animation_data_create()
    # Replace existing track with same name if present
    for tr in list(arm_obj.animation_data.nla_tracks):
        if tr.name == clip_name or tr.name.startswith(clip_name + "."):
            arm_obj.animation_data.nla_tracks.remove(tr)

    action = bpy.data.actions.new(name=clip_name)
    arm_obj.animation_data.action = action
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')

    def reset_bones():
        for pb in arm_obj.pose.bones:
            pb.rotation_mode = 'XYZ'
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)

    sample_frames = list(range(0, num_frames, 2))
    if sample_frames[-1] != num_frames:
        sample_frames.append(num_frames)

    for f in sample_frames:
        phase = (f / num_frames) if num_frames > 0 else 0.0
        if loop and f == num_frames:
            phase = 0.0
        reset_bones()
        pose_fn(arm_obj.pose.bones, phase)
        for pb in arm_obj.pose.bones:
            pb.keyframe_insert(data_path="rotation_euler", frame=f)
            if pb.location.length > 1e-5 or pb.name in ("Root", "Pelvis"):
                pb.keyframe_insert(data_path="location", frame=f)

    reset_bones()
    bpy.ops.object.mode_set(mode='OBJECT')

    track = arm_obj.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, 0, action)
    strip.action_frame_start = 0
    strip.action_frame_end = num_frames
    arm_obj.animation_data.action = None
    return action


def build_hero_altar_glb():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    m_stone = make_pbr_mat("Altar_Ishigaki", gen_ishigaki_tex(), rough_val=0.86)
    m_kawara = make_pbr_mat("Altar_Kawara", gen_kawara_tex(), rough_val=0.62)
    m_vermilion = make_pbr_mat("Altar_Vermilion", (0.76, 0.14, 0.10, 1.0), rough_val=0.38)
    m_gold = make_pbr_mat("Altar_Gold", (0.94, 0.72, 0.22, 1.0), rough_val=0.25, metal_val=0.85,
                          emissive_rgb=(0.95, 0.65, 0.15), emissive_str=0.35)
    m_iron = make_pbr_mat("Altar_Iron", (0.14, 0.14, 0.16, 1.0), rough_val=0.52, metal_val=0.7)
    m_fire = make_pbr_mat("Altar_Fire", (1.0, 0.32, 0.04, 1.0), rough_val=0.22,
                          emissive_rgb=(1.0, 0.28, 0.02), emissive_str=1.85)

    s = MeshSculptor("bldg_jp_hero_altar")
    oct_rings = []
    for rad, z in [(3.55, 0.0), (3.15, 0.72), (2.75, 0.74), (2.48, 1.24)]:
        pts = [(math.cos((k + 0.5) / 8.0 * math.pi * 2) * rad,
                math.sin((k + 0.5) / 8.0 * math.pi * 2) * rad, z) for k in range(8)]
        oct_rings.append((pts, {}))
    s.add_loft(oct_rings, m_stone, cap_start=True, cap_end=True, uv_u=4.0, uv_v=2.0)

    for step_i in range(4):
        sz = 0.28 + step_i * 0.26
        sy = -3.45 + step_i * 0.36
        s.add_box((0, sy, sz * 0.5), 1.9 - step_i * 0.08, 0.46, sz, (0, 0, 0), {}, m_stone)
    for sx in (-1.05, 1.05):
        s.add_box((sx, -2.95, 0.55), 0.24, 1.55, 1.1, (0.35, 0, 0), {}, m_stone)

    for sx in (-1.65, 1.65):
        s.add_tube([(sx, 0.55, 1.2), (sx, 0.55, 1.68)], [0.30, 0.26], [0.30, 0.26], [{}, {}], m_iron, n_seg=8)
        s.add_tube([(sx, 0.55, 1.65), (sx * 0.94, 0.55, 4.75)], [0.22, 0.19], [0.22, 0.19], [{}, {}], m_vermilion, n_seg=10)
    s.add_box((0, 0.55, 3.92), 4.1, 0.22, 0.24, (0, 0, 0), {}, m_vermilion)
    s.add_box((0, 0.55, 4.30), 0.34, 0.26, 0.62, (0, 0, 0), {}, m_gold)
    kasagi_pts = [(-2.65, 0.55, 4.98), (-1.4, 0.55, 4.68), (0.0, 0.55, 4.62), (1.4, 0.55, 4.68), (2.65, 0.55, 4.98)]
    s.add_tube(kasagi_pts, [0.20, 0.22, 0.23, 0.22, 0.20], [0.32, 0.34, 0.35, 0.34, 0.32], [{}] * 5, m_vermilion, n_seg=8)
    cap_pts = [(-2.72, 0.55, 5.18), (-1.4, 0.55, 4.90), (0.0, 0.55, 4.84), (1.4, 0.55, 4.90), (2.72, 0.55, 5.18)]
    s.add_tube(cap_pts, [0.16, 0.18, 0.19, 0.18, 0.16], [0.42, 0.44, 0.46, 0.44, 0.42], [{}] * 5, m_kawara, n_seg=8)

    s.add_tube([(0, -0.25, 1.22), (0, -0.25, 1.55), (0, -0.25, 2.02), (0, -0.25, 2.18)],
               [1.05, 0.72, 0.56, 0.84], [1.05, 0.72, 0.56, 0.84], [{}] * 4, m_iron, n_seg=8)
    bowl_rim = [(math.cos(k / 16 * math.pi * 2) * 0.82, -0.25 + math.sin(k / 16 * math.pi * 2) * 0.82, 2.18) for k in range(17)]
    s.add_tube(bowl_rim, [0.07] * 17, [0.07] * 17, [{}] * 17, m_gold, n_seg=6, cap_start=False, cap_end=False)
    s.add_tube([(0, -0.25, 2.52), (0, -0.25, 3.05), (0, -0.25, 3.65)],
               [0.06, 0.42, 0.04], [0.06, 0.42, 0.04], [{}] * 3, m_fire, n_seg=8)
    halo_pts = [(math.cos(k / 18 * math.pi * 2) * 0.88, -0.25, 3.08 + math.sin(k / 18 * math.pi * 2) * 0.88) for k in range(19)]
    s.add_tube(halo_pts, [0.065] * 19, [0.065] * 19, [{}] * 19, m_gold, n_seg=6, cap_start=False, cap_end=False)

    for sx in (-2.05, 2.05):
        for sy in (-1.85, 1.65):
            s.add_tube([(sx, sy, 0.72), (sx, sy, 1.72), (sx, sy, 2.02)],
                       [0.24, 0.16, 0.40], [0.24, 0.16, 0.40], [{}] * 3, m_iron, n_seg=8)
            s.add_tube([(sx, sy, 1.98), (sx + 0.04, sy - 0.03, 2.36), (sx - 0.03, sy + 0.02, 2.88)],
                       [0.22, 0.16, 0.015], [0.22, 0.16, 0.015], [{}] * 3, m_fire, n_seg=7)
            for ti in range(3):
                ang = ti * (math.pi * 2 / 3) + sx
                ox = math.cos(ang) * 0.16
                oy = math.sin(ang) * 0.16
                s.add_tube([(sx + ox, sy + oy, 1.98), (sx + ox * 1.4, sy + oy * 1.4, 2.28), (sx + ox * 0.7, sy + oy * 0.7, 2.62)],
                           [0.12, 0.09, 0.012], [0.12, 0.09, 0.012], [{}] * 3, m_fire, n_seg=6)

    s.build_obj()
    out_path = os.path.join(MODELS_DIR, "bldg_jp_hero_altar.glb")
    bpy.ops.object.select_all(action='SELECT')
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
    print(f"[EXPORTED] bldg_jp_hero_altar.glb: {os.path.getsize(out_path)/1024:.1f} KB")
    return out_path


def build_hero_onijutsu_glb():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.ops.import_scene.gltf(filepath=ONI_SRC)

    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    w2l = arm.matrix_world.inverted()

    # Epic procedural PBR texture sets
    magma_base, magma_emis, magma_nrm = gen_magma_skin_and_emissive()
    armor_base, armor_emis, armor_nrm = gen_kanji_dark_armor_textures()
    ruby_base, ruby_emis, ruby_nrm = gen_ruby_helmet_textures()

    m_magma_skin = make_emissive_masked_mat("Onijutsu_MagmaSkin", magma_base, magma_emis, rough_val=0.48, metal_val=0.14, emissive_str=2.8, normal_rgba=magma_nrm)
    m_kanji_armor = make_emissive_masked_mat("Onijutsu_KanjiDarkArmor", armor_base, armor_emis, rough_val=0.22, metal_val=0.72, emissive_str=3.0, normal_rgba=armor_nrm)
    m_ruby_helm = make_emissive_masked_mat("Onijutsu_RubyHelmet", ruby_base, ruby_emis, rough_val=0.14, metal_val=0.36, emissive_str=1.05, normal_rgba=ruby_nrm)
    m_ruby_gem = make_pbr_mat("Onijutsu_RubyGem", (0.72, 0.02, 0.07, 1.0), rough_val=0.08, metal_val=0.28,
                              emissive_rgb=(0.95, 0.02, 0.06), emissive_str=1.05)
    m_brocade = make_pbr_mat("Onijutsu_DemonBrocade", gen_dark_brocade_tex(), rough_val=0.45, metal_val=0.25)
    m_gold = make_pbr_mat("Onijutsu_Gold", (0.96, 0.72, 0.16, 1.0), rough_val=0.22, metal_val=0.92,
                          emissive_rgb=(0.95, 0.52, 0.08), emissive_str=0.35)
    m_fire = make_pbr_mat("Onijutsu_Fire", (0.96, 0.22, 0.02, 1.0), rough_val=0.20,
                          emissive_rgb=(1.0, 0.18, 0.01), emissive_str=1.25)

    # Re-skin the base Oni body into obsidian-magma flesh + dark demon brocade + dark Kanji Kanabo!
    for obj in bpy.data.objects:
        if obj.type == 'MESH' and obj.data.materials:
            for i, mat in enumerate(obj.data.materials):
                if mat is None:
                    continue
                mn = mat.name.lower()
                if "skin" in mn or "oni" in mn or "body" in mn:
                    obj.data.materials[i] = m_magma_skin
                elif "tiger" in mn or "rope" in mn:
                    obj.data.materials[i] = m_brocade
                elif "iron" in mn or "club" in mn or "kanabo" in mn or "lacquer" in mn:
                    obj.data.materials[i] = m_kanji_armor
                elif "horn" in mn or "gold" in mn or "eye" in mn:
                    obj.data.materials[i] = m_gold

    bone_names = [b.name for b in arm.data.bones]
    def find_bone(*candidates):
        for c in candidates:
            for bn in bone_names:
                if c.lower() in bn.lower():
                    return bn
        return bone_names[0]

    b_pelvis = find_bone("pelvis", "root")
    b_chest = find_bone("spine2", "chest", "spine1")
    b_head = find_bone("head", "neck", b_chest)
    b_lsh = find_bone("upperarml", "shoulderl", b_chest)
    b_rsh = find_bone("upperarmr", "shoulderr", b_chest)
    b_lfa = find_bone("forearml", b_lsh)
    b_rfa = find_bone("forearmr", b_rsh)
    b_rhand = find_bone("weapon", "forearmr", b_rsh)
    b_lshin = find_bone("shinl", "thighl", b_pelvis)
    b_rshin = find_bone("shinr", "thighr", b_pelvis)

    def bh(bn):
        return arm.matrix_world @ arm.data.bones[bn].head_local
    def bt(bn):
        return arm.matrix_world @ arm.data.bones[bn].tail_local

    chest_c = (bh(b_chest) + bt(b_chest)) * 0.5
    head_h = bh(b_head)
    head_t = bt(b_head)
    head_c = (head_h + head_t) * 0.5
    lsh_c = bh(b_lsh)
    rsh_c = bh(b_rsh)
    rhand_h = bh(b_rhand)
    rhand_t = bt(b_rhand)

    s = MeshSculptor("Onijutsu_EpicRegalia", world_to_local=w2l)

    # 1. ROYAL RUBY DEMON KABUTO HELMET (Рубиновый шлем Кабуто!)
    helm_z = head_c.z + 0.09
    helm_y = head_c.y + 0.01
    # Faceted glowing Ruby Kabuto dome (suji-bachi) crowning the skull
    s.add_dome(
        (head_c.x, helm_y, helm_z - 0.04),
        rx=0.31, ry=0.33, rz=0.31,
        wdict={b_head: 1.0}, mat=m_ruby_helm, n_seg=16, n_rings=8,
        start_phi=-0.06, end_phi=math.pi * 0.50, uv_u=1.0, uv_v=1.0,
    )
    # Gilded helmet brow visor (Mabisashi) angled forward (-Y) with blazing ruby crystal centerpiece!
    s.add_box(
        (head_c.x, helm_y - 0.28, helm_z - 0.02),
        0.44, 0.16, 0.06, (0.36, 0, 0), {b_head: 1.0}, m_gold,
    )
    # Faceted Glowing Ruby Gem Crest (Maedate Ruby Jewel) right on forehead!
    s.add_tube(
        [(head_c.x, helm_y - 0.34, helm_z + 0.02),
         (head_c.x, helm_y - 0.37, helm_z + 0.15),
         (head_c.x, helm_y - 0.33, helm_z + 0.30)],
        [0.03, 0.12, 0.02], [0.03, 0.08, 0.02],
        [{b_head: 1.0}] * 3, m_ruby_gem, n_seg=6,
    )
    # Grand Golden Crescent Moon Maedate Horns sweeping from the Ruby Gem!
    for sx in (-1.0, 1.0):
        s.add_tube(
            [
                (head_c.x + sx * 0.06, helm_y - 0.33, helm_z + 0.10),
                (head_c.x + sx * 0.32, helm_y - 0.34, helm_z + 0.26),
                (head_c.x + sx * 0.52, helm_y - 0.24, helm_z + 0.56),
                (head_c.x + sx * 0.38, helm_y - 0.14, helm_z + 0.88),
            ],
            [0.055, 0.068, 0.044, 0.010], [0.030, 0.036, 0.026, 0.008],
            [{b_head: 1.0}] * 4, m_gold, n_seg=6,
        )
    # 3-Tier Flared Shikoro Neck-Guard Plates curving around back & sides of the Ruby Kabuto!
    for tier in range(3):
        tz = helm_z - 0.04 - tier * 0.095
        tr = 0.33 + tier * 0.058
        ring_a = []
        ring_b = []
        for k in range(11):
            ang = -math.pi * 0.18 + (k / 10.0) * math.pi * 1.36  # wraps back (+Y) & both sides
            ring_a.append((head_c.x + math.cos(ang) * tr, helm_y + math.sin(ang) * tr, tz + 0.05))
            ring_b.append((head_c.x + math.cos(ang) * (tr + 0.045), helm_y + math.sin(ang) * (tr + 0.045), tz - 0.04))
        # Close each curved shikoro lame cleanly as a thick plate strip
        for k in range(10):
            mid_ang = -math.pi * 0.18 + ((k + 0.5) / 10.0) * math.pi * 1.36
            px = head_c.x + math.cos(mid_ang) * (tr + 0.02)
            py = helm_y + math.sin(mid_ang) * (tr + 0.02)
            mat_sh = m_ruby_helm if tier == 1 else m_kanji_armor
            s.add_box((px, py, tz), 0.14, 0.05, 0.095, (0.22, 0, mid_ang - math.pi * 0.5), {b_head: 1.0}, mat_sh)
    # Ruby top finial (Tehen-kanamono) crowning the helmet peak
    s.add_tube(
        [(head_c.x, helm_y, helm_z + 0.25), (head_c.x, helm_y, helm_z + 0.34), (head_c.x, helm_y, helm_z + 0.44)],
        [0.10, 0.07, 0.02], [0.10, 0.07, 0.02], [{b_head: 1.0}] * 3, m_gold, n_seg=8,
    )

    # 2. DARK OBSIDIAN KANJI O-DO CUIRASS + ENGRAVED CHEST/BACK PLATES + KUSAZURI TASSETS!
    # Main sculpted dark armored torso wrapped cleanly with glowing Kanji calligraphy (炎 · 鬼 · 王)
    s.add_tube(
        [
            (0, chest_c.y, chest_c.z - 0.34),
            (0, chest_c.y - 0.03, chest_c.z - 0.06),
            (0, chest_c.y - 0.03, chest_c.z + 0.18),
            (0, chest_c.y - 0.01, chest_c.z + 0.32),
        ],
        [0.44, 0.50, 0.52, 0.43],
        [0.31, 0.37, 0.38, 0.30],
        [{b_chest: 0.7, b_pelvis: 0.3}, {b_chest: 1.0}, {b_chest: 1.0}, {b_chest: 1.0}],
        m_kanji_armor, n_seg=16, uv_u=1.0, uv_v=1.0,
    )
    # Dedicated front & back bold Kanji breastplate medallions + ruby core gem at solar plexus!
    s.add_box((0, chest_c.y - 0.36, chest_c.z + 0.04), 0.48, 0.08, 0.46, (0.06, 0, 0), {b_chest: 1.0}, m_kanji_armor, uv_u=0.5, uv_v=1.0)
    s.add_tube(
        [(0, chest_c.y - 0.40, chest_c.z + 0.16), (0, chest_c.y - 0.43, chest_c.z + 0.22), (0, chest_c.y - 0.40, chest_c.z + 0.28)],
        [0.03, 0.085, 0.03], [0.03, 0.04, 0.03], [{b_chest: 1.0}] * 3, m_ruby_gem, n_seg=6,
    )
    # Ornate gilded collar (Nodowa) & ruby-studded warlord waist obi belt
    collar = [(math.cos(k / 16 * math.pi * 2) * 0.44, chest_c.y + math.sin(k / 16 * math.pi * 2) * 0.31, chest_c.z + 0.30) for k in range(17)]
    s.add_tube(collar, [0.052] * 17, [0.052] * 17, [{b_chest: 1.0}] * 17, m_gold, n_seg=6, cap_start=False, cap_end=False)
    belt = [(math.cos(k / 16 * math.pi * 2) * 0.46, chest_c.y + math.sin(k / 16 * math.pi * 2) * 0.33, chest_c.z - 0.34) for k in range(17)]
    s.add_tube(belt, [0.065] * 17, [0.065] * 17, [{b_pelvis: 0.7, b_chest: 0.3}] * 17, m_ruby_helm, n_seg=6, cap_start=False, cap_end=False)

    # 8 Heavy Dark Kanji Kusazuri Armored Tassets hanging around the hips!
    for ti in range(8):
        ang = (ti / 8.0) * math.pi * 2 + math.pi / 8.0
        tx = math.cos(ang) * 0.47
        ty = chest_c.y + math.sin(ang) * 0.35
        s.add_box(
            (tx, ty, chest_c.z - 0.56),
            0.25, 0.065, 0.38, (0.20, 0, ang + math.pi * 0.5),
            {b_pelvis: 0.75, b_chest: 0.25}, m_kanji_armor, uv_u=0.5, uv_v=1.0,
        )

    # 3. TWIN MASSIVE DARK KANJI SODE SHOULDER PAULDRONS + RUBY CRYSTAL SPIKES!
    for b_sh, sh_c, sgn in ((b_lsh, lsh_c, 1.0), (b_rsh, rsh_c, -1.0)):
        px = (sh_c.x if abs(sh_c.x) > 0.2 else sgn * 0.56) + sgn * 0.08
        py = sh_c.y
        pz = (sh_c.z if abs(sh_c.x) > 0.2 else chest_c.z + 0.22) + 0.06
        for tier in range(3):
            mat_p = m_kanji_armor if tier != 0 else m_gold
            s.add_box(
                (px + sgn * tier * 0.065, py, pz - tier * 0.12),
                0.15, 0.44, 0.13, (0, -sgn * 0.38, 0),
                {b_sh: 0.85, b_chest: 0.15}, mat_p, uv_u=0.5, uv_v=1.0,
            )
        # Glowing ruby crystal spike erupting from each shoulder crest
        s.add_tube(
            [(px + sgn * 0.06, py, pz + 0.08), (px + sgn * 0.28, py, pz + 0.42)],
            [0.075, 0.014], [0.075, 0.014], [{b_sh: 0.85, b_chest: 0.15}] * 2, m_ruby_gem, n_seg=6,
        )

    # 4. DARK KANJI FOREARM BRACERS (Kote) & SHIN GREAVES (Suneate)
    for b_fa in (b_lfa, b_rfa):
        p0 = bh(b_fa)
        p1 = bt(b_fa)
        s.add_tube(
            [p0.lerp(p1, 0.28), p0.lerp(p1, 0.86)],
            [0.18, 0.155], [0.18, 0.155], [{b_fa: 1.0}] * 2, m_kanji_armor, n_seg=10, uv_u=1.0, uv_v=1.0,
        )
    for b_shn in (b_lshin, b_rshin):
        p0 = bh(b_shn)
        p1 = bt(b_shn)
        s.add_tube(
            [p0.lerp(p1, 0.14), p0.lerp(p1, 0.85)],
            [0.185, 0.145], [0.185, 0.145], [{b_shn: 1.0}] * 2, m_kanji_armor, n_seg=10, uv_u=1.0, uv_v=1.0,
        )

    # 5. BLAZING FUDO MYO-O FIRE-HALO RING (火炎光) BEHIND SHOULDERS
    back_y = chest_c.y + 0.42
    halo_z = chest_c.z + 0.46
    halo_r = 0.84
    halo_ring = [
        (math.cos(k / 20.0 * math.pi * 2) * halo_r, back_y, halo_z + math.sin(k / 20.0 * math.pi * 2) * halo_r)
        for k in range(21)
    ]
    s.add_tube(halo_ring, [0.055] * 21, [0.055] * 21, [{b_chest: 1.0}] * 21, m_gold, n_seg=6, cap_start=False, cap_end=False)
    for fi in range(12):
        ang = (fi / 12.0) * math.pi * 2
        fx0 = math.cos(ang) * (halo_r - 0.02)
        fz0 = halo_z + math.sin(ang) * (halo_r - 0.02)
        fx1 = math.cos(ang + 0.14) * (halo_r + 0.28)
        fz1 = halo_z + math.sin(ang + 0.14) * (halo_r + 0.28)
        fx2 = math.cos(ang - 0.06) * (halo_r + 0.52)
        fz2 = halo_z + math.sin(ang - 0.06) * (halo_r + 0.52)
        s.add_tube(
            [(fx0, back_y, fz0), (fx1, back_y + 0.03, fz1), (fx2, back_y + 0.01, fz2)],
            [0.095, 0.072, 0.012], [0.05, 0.04, 0.01], [{b_chest: 1.0}] * 3, m_fire, n_seg=6,
        )

    # 6. RUBY-CROWNED FLAMING MANTLE ON THE KANABO WAR CLUB
    if b_rhand != b_chest:
        w_dir = (rhand_t - rhand_h).normalized()
        s.add_tube(
            [
                rhand_h + w_dir * 0.72,
                rhand_h + w_dir * 1.28,
                rhand_h + w_dir * 1.88,
            ],
            [0.09, 0.17, 0.03], [0.09, 0.17, 0.03],
            [{b_rhand: 1.0}] * 3, m_fire, n_seg=8,
        )
        # Glowing Ruby Core Spike crowning the tip of the Kanabo
        s.add_tube(
            [rhand_h + w_dir * 1.65, rhand_h + w_dir * 1.82, rhand_h + w_dir * 2.08],
            [0.06, 0.14, 0.015], [0.06, 0.14, 0.015],
            [{b_rhand: 1.0}] * 3, m_ruby_gem, n_seg=6,
        )

    s.build_obj(arm)

    # --- 7. REBAKE ALL 9 EPIC HERO ANIMATIONS FRESH IN XYZ (ZERO QUATERNION-MISMATCH FROZEN CLIPS!) ---
    # Clear imported glTF quaternion NLA tracks so EVERY clip is natively baked in XYZ bone-space!
    if arm.animation_data:
        for tr in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(tr)
        arm.animation_data.action = None

    def lerp(a, b, k):
        return a + (b - a) * k

    def apply_pose_tuple(pb, cur):
        (pz, py, sp1x, sp1z, sp2x, sp2z, hx, jx,
         uaRx, uaRy, uaRz, faRx, wx, wy, wz, uaLx, uaLy, faLx,
         thLx, shLx, thRx, shRx) = cur
        set_world_loc(pb["Pelvis"], 0.0, py, pz)
        set_world_rot(pb["Spine1"], sp1x, 0, sp1z)
        set_world_rot(pb["Spine2"], sp2x, 0, sp2z)
        set_world_rot(pb["Head"], hx, 0, -(sp1z + sp2z) * 0.65)
        set_world_rot(pb["Jaw"], jx, 0, 0)
        set_world_rot(pb["UpperArmR"], uaRx, uaRy, uaRz)
        set_world_rot(pb["ForearmR"], faRx, 0, 4)
        set_world_rot(pb["Weapon"], wx, wy, wz)
        set_world_rot(pb["UpperArmL"], uaLx, uaLy, 4)
        set_world_rot(pb["ForearmL"], faLx, 0, -4)
        set_world_rot(pb["ThighL"], thLx, -4, 5)
        set_world_rot(pb["ShinL"], shLx, 0, 0)
        set_world_rot(pb["ThighR"], thRx, 4, -5)
        set_world_rot(pb["ShinR"], shRx, 0, 0)

    p_stance = (-0.04, 0.00, 5, -6, 5, -6, -5, 0, -24, 22, -4, -24, 12, 0, 0, -18, -24, -26, -10, 18, 8, 14)

    # 1. IDLE: Commanding Dota-boss breathing stance with menacing Kanabo heft & helmet gaze scan
    def hero_idle(pb, t):
        w = t * math.pi * 2.0
        b = math.sin(w)
        b2 = math.sin(w * 2.0)
        set_world_loc(pb["Pelvis"], 0.0, 0.0, -0.04 + b * 0.035)
        set_world_rot(pb["Spine1"], 5 + b * 3.5, 0, -6 + math.sin(w * 0.5) * 5)
        set_world_rot(pb["Spine2"], 5 + b * 3.5, 0, -6)
        set_world_rot(pb["Head"], -6 - b * 3.0, 0, math.sin(w - 0.4) * 16)
        set_world_rot(pb["Jaw"], max(0.0, b2) * 12, 0, 0)
        set_world_rot(pb["UpperArmR"], -26 - b * 8, 22, -4)
        set_world_rot(pb["ForearmR"], -24 - b * 6, 0, 4)
        set_world_rot(pb["Weapon"], 10 + math.sin(w - 0.5) * 10, 0, 0)
        set_world_rot(pb["UpperArmL"], -18 + b * 6, -24, 6)
        set_world_rot(pb["ForearmL"], -28 + b2 * 7, 0, -6)
        set_world_rot(pb["ThighL"], -10, -5, 6)
        set_world_rot(pb["ShinL"], 18, 0, 0)
        set_world_rot(pb["ThighR"], 8, 5, -6)
        set_world_rot(pb["ShinR"], 14, 0, 0)

    # 2. WALK: Heavy, unmistakable titan warlord march (strong leg lift, hip sway, shoulder counter-twist & club momentum!)
    def hero_walk(pb, t):
        w = t * math.pi * 2.0
        s = math.sin(w)
        c = math.cos(w)
        # Double-frequency vertical stomp bob + lateral weight shift
        set_world_loc(pb["Pelvis"], s * 0.075, -0.02, abs(c) * 0.095 - 0.08)
        set_world_rot(pb["Pelvis"], 8, s * 6, -s * 12)
        set_world_rot(pb["Spine1"], 9, -s * 4, s * 14)
        set_world_rot(pb["Spine2"], 8, -s * 4, s * 12)
        set_world_rot(pb["Head"], -12, 0, -s * 10)
        set_world_rot(pb["Jaw"], 6 + abs(s) * 8, 0, 0)
        # Strong alternating thigh/knee stride (clearly readable from top-down RTS camera!)
        set_world_rot(pb["ThighL"], -s * 40 - 4, -5, 5)
        set_world_rot(pb["ShinL"], max(0.0, c) * 48 + 12, 0, 0)
        set_world_rot(pb["FootL"], s * 18, 0, 0)
        set_world_rot(pb["ThighR"], s * 40 - 4, 5, -5)
        set_world_rot(pb["ShinR"], max(0.0, -c) * 48 + 12, 0, 0)
        set_world_rot(pb["FootR"], -s * 18, 0, 0)
        # Heavy opposing arm swing + weighted Kanabo carry sway
        set_world_rot(pb["UpperArmL"], s * 42 - 16, -24, 6)
        set_world_rot(pb["ForearmL"], -30 - max(0.0, -s) * 20, 0, -6)
        set_world_rot(pb["UpperArmR"], -s * 24 - 28, 24, -6)
        set_world_rot(pb["ForearmR"], -28 - max(0.0, s) * 12, 0, 6)
        set_world_rot(pb["Weapon"], 10 + c * 14, 0, -s * 6)

    # 3. RUN: Aggressive demonic charge (deep forward lean, thunderous stride, Kanabo pumped high-forward!)
    def hero_run(pb, t):
        w = t * math.pi * 2.0
        s = math.sin(w)
        c = math.cos(w)
        set_world_loc(pb["Pelvis"], s * 0.09, -0.06, abs(c) * 0.14 - 0.12)
        set_world_rot(pb["Pelvis"], 16, s * 7, -s * 15)
        set_world_rot(pb["Spine1"], 16, -s * 4, s * 16)
        set_world_rot(pb["Spine2"], 12, -s * 4, s * 14)
        set_world_rot(pb["Head"], -22, 0, -s * 10)
        set_world_rot(pb["Jaw"], 20, 0, 0)
        set_world_rot(pb["ThighL"], -s * 54 - 10, -5, 6)
        set_world_rot(pb["ShinL"], max(0.0, c) * 62 + 18, 0, 0)
        set_world_rot(pb["FootL"], s * 22, 0, 0)
        set_world_rot(pb["ThighR"], s * 54 - 10, 5, -6)
        set_world_rot(pb["ShinR"], max(0.0, -c) * 62 + 18, 0, 0)
        set_world_rot(pb["FootR"], -s * 22, 0, 0)
        set_world_rot(pb["UpperArmL"], s * 54 - 24, -26, 8)
        set_world_rot(pb["ForearmL"], -44 - max(0.0, -s) * 20, 0, -8)
        set_world_rot(pb["UpperArmR"], -s * 26 - 48, 28, -8)
        set_world_rot(pb["ForearmR"], -32, 0, 8)
        set_world_rot(pb["Weapon"], 2 + c * 16, 0, -s * 8)

    # 4. ATTACK: Crushing Overhead Kanabo Ground-Smash (dramatic high overhead coil -> explosive downward smash!)
    def hero_attack(pb, t):
        p_windup = (-0.08,  0.07, -12, -20, -12, -18, 16, 28, -136, 36, -12, -14, 62, 0, 0, -56, -30, -22, -22, 34, 16, 24)
        p_impact = (-0.24, -0.18,  24,   8,  22,   8, -28, 16,  -54, 14,  -6,  -6, 76, 0, 0,  38, -28, -18, -38, 52, 28, 38)
        p_hold   = (-0.26, -0.19,  26,   9,  24,   9, -30,  8,  -50, 12,  -5,  -6, 80, 0, 0,  42, -30, -16, -40, 54, 30, 40)
        if t < 0.38:
            k = math.sin((t / 0.38) * math.pi * 0.5)
            cur = [lerp(a, b, k) for a, b in zip(p_stance, p_windup)]
        elif t < 0.54:
            u = (t - 0.38) / 0.16
            k = u * u * (3.0 - 2.0 * u) * 0.30 + (u ** 2.4) * 0.70
            cur = [lerp(a, b, k) for a, b in zip(p_windup, p_impact)]
        elif t < 0.70:
            u = (t - 0.54) / 0.16
            cur = [lerp(a, b, u) for a, b in zip(p_impact, p_hold)]
        else:
            u = (t - 0.70) / 0.30
            k = u * u * (3.0 - 2.0 * u)
            cur = [lerp(a, b, k) for a, b in zip(p_hold, p_stance)]
        apply_pose_tuple(pb, cur)

    # 5. ATTACK2: Massive Horizontal Kanabo Cleave Sweep (wide right windup -> devastating right-to-left arc!)
    def hero_attack2(pb, t):
        p_wind   = (-0.10,  0.06,  8, -30,  8, -26,  -4, 24, -48, 66, -28, -16, 48,  12, -30, -44, -28, -26, -22, 32, 16, 24)
        p_sweep  = (-0.18, -0.14, 18,  28, 16,  24, -16, 16, -80, 10,  30, -14, 60, -12,  34,  44, -32, -20, -32, 44, 24, 34)
        p_follow = (-0.15, -0.11, 16,  32, 14,  28, -14,  8, -74,  8,  34, -16, 64, -14,  38,  48, -32, -18, -30, 42, 22, 32)
        if t < 0.36:
            k = math.sin((t / 0.36) * math.pi * 0.5)
            cur = [lerp(a, b, k) for a, b in zip(p_stance, p_wind)]
        elif t < 0.56:
            u = (t - 0.36) / 0.20
            k = u * u * (3.0 - 2.0 * u) * 0.30 + (u ** 2.2) * 0.70
            cur = [lerp(a, b, k) for a, b in zip(p_wind, p_sweep)]
        elif t < 0.70:
            u = (t - 0.56) / 0.14
            cur = [lerp(a, b, u) for a, b in zip(p_sweep, p_follow)]
        else:
            u = (t - 0.70) / 0.30
            k = u * u * (3.0 - 2.0 * u)
            cur = [lerp(a, b, k) for a, b in zip(p_follow, p_stance)]
        apply_pose_tuple(pb, cur)

    # 6. CASTSLAM [Skill 1]: Leaping Earth-Shattering Lava Fissure Smash!
    def hero_cast_slam(pb, t):
        p_crouch = (-0.22,  0.04, 16,  -8, 14,  -6, -16, 12,  -40, 26, -10, -24, 24, 0, 0, -34, -28, -32, -32, 46, 22, 34)
        p_leap   = ( 0.36,  0.08, -16, -18, -16, -16, 18, 32, -146, 32, -12, -12, 64, 0, 0, -114, -34, -22, 18, 28, -14, 24)
        p_smash  = (-0.30, -0.24, 30,   4, 26,   4, -34, 18,  -56, 14,  -4,  -6, 78, 0, 0,  44, -30, -16, -44, 58, 32, 44)
        p_quake  = (-0.32, -0.25, 32,   5, 28,   5, -36, 10,  -52, 12,  -4,  -6, 82, 0, 0,  48, -32, -14, -46, 60, 34, 46)
        if t < 0.18:
            k = math.sin((t / 0.18) * math.pi * 0.5)
            cur = [lerp(a, b, k) for a, b in zip(p_stance, p_crouch)]
        elif t < 0.44:
            u = (t - 0.18) / 0.26
            k = u * u * (3.0 - 2.0 * u)
            cur = [lerp(a, b, k) for a, b in zip(p_crouch, p_leap)]
        elif t < 0.58:
            u = (t - 0.44) / 0.14
            k = u ** 2.2
            cur = [lerp(a, b, k) for a, b in zip(p_leap, p_smash)]
        elif t < 0.78:
            u = (t - 0.58) / 0.20
            cur = [lerp(a, b, u) for a, b in zip(p_smash, p_quake)]
        else:
            u = (t - 0.78) / 0.22
            k = u * u * (3.0 - 2.0 * u)
            cur = [lerp(a, b, k) for a, b in zip(p_quake, p_stance)]
        apply_pose_tuple(pb, cur)

    # 7. CASTSUMMON [Skill 2]: Heavy Earth-Pounding Strike That Raises & Awakens the 10 Terracotta Statues!
    #    0.00..0.28: High windup raising Kanabo & fist to summon earth power
    #    0.28..0.44: Explosive downward SLAM into the ground (triggers statues rising from earth!)
    #    0.44..0.72: Hero rises & flings arms wide in a commanding roar as the statues' eyes ignite one by one!
    #    0.72..1.00: Settle into combat stance
    def hero_cast_summon(pb, t):
        p_raise = ( 0.08,  0.04, -14, -12, -12, -10,  16, 26, -142, 34, -10, -14, 60, 0, 0, -124, -34, -20, -14, 22, 12, 18)
        p_pound = (-0.30, -0.20,  32,   4,  28,   4, -34, 14,  -56, 14,  -4,  -6, 78, 0, 0,  -66, -16, -14, -44, 58, 32, 44)
        p_roar  = ( 0.06,  0.04, -14,   0, -14,   0, -26, 36, -146, 48, -14, -16, 48, 0, 0, -136, -48, -18, -12, 16, 12, 16)
        if t < 0.28:
            k = math.sin((t / 0.28) * math.pi * 0.5)
            cur = [lerp(a, b, k) for a, b in zip(p_stance, p_raise)]
        elif t < 0.44:
            u = (t - 0.28) / 0.16
            k = u ** 2.2
            cur = [lerp(a, b, k) for a, b in zip(p_raise, p_pound)]
        elif t < 0.62:
            u = (t - 0.44) / 0.18
            k = u * u * (3.0 - 2.0 * u)
            cur = [lerp(a, b, k) for a, b in zip(p_pound, p_roar)]
        elif t < 0.80:
            cur = p_roar
        else:
            u = (t - 0.80) / 0.20
            k = u * u * (3.0 - 2.0 * u)
            cur = [lerp(a, b, k) for a, b in zip(p_roar, p_stance)]
        apply_pose_tuple(pb, cur)

    # 8. CASTDEVOUR [Skill 3]: Grab enemy with left hand -> Hoist over upturned wide-open jaws -> Shove into mouth -> CHOMP!
    def hero_cast_devour(pb, t):
        # Tuple: (pz, py, sp1x, sp1z, sp2x, sp2z, hx, jx, uaRx, uaRy, uaRz, faRx, wx, wy, wz, uaLx, uaLy, faLx, thLx, shLx, thRx, shRx)
        p_grab  = (-0.16, -0.22,  24,  12,  20,  14, -10, 26,  14, 34, -12, -26, 22, 0, 0,  -78,  -4, -14, -26, 40, 22, 30)
        p_lift  = ( 0.05,  0.04, -14, -10, -14,  -8, -36, 58, -12, 32, -10, -28, 18, 0, 0, -138,  18, -44, -10, 18,  8, 16)
        p_stuff = ( 0.02,  0.00, -10,  -6, -10,  -4, -30, 56, -16, 30,  -8, -26, 16, 0, 0, -102,  24, -88, -12, 20, 10, 18)
        p_chomp = (-0.08, -0.06,  14,   4,  12,   4,  16,  2, -22, 26,  -6, -24, 14, 0, 0,  -64,  12, -62, -18, 28, 14, 22)
        if t < 0.24:
            k = math.sin((t / 0.24) * math.pi * 0.5)
            cur = [lerp(a, b, k) for a, b in zip(p_stance, p_grab)]
        elif t < 0.56:
            u = (t - 0.24) / 0.32
            k = u * u * (3.0 - 2.0 * u)
            cur = [lerp(a, b, k) for a, b in zip(p_grab, p_lift)]
        elif t < 0.72:
            u = (t - 0.56) / 0.16
            k = u * u * (3.0 - 2.0 * u)
            cur = [lerp(a, b, k) for a, b in zip(p_lift, p_stuff)]
        elif t < 0.84:
            u = (t - 0.72) / 0.12
            k = u ** 1.6
            cur = [lerp(a, b, k) for a, b in zip(p_stuff, p_chomp)]
        else:
            u = (t - 0.84) / 0.16
            k = u * u * (3.0 - 2.0 * u)
            cur = [lerp(a, b, k) for a, b in zip(p_chomp, p_stance)]
        apply_pose_tuple(pb, cur)

    # 9. DEATH: Dramatic titanic fall backward
    def hero_death(pb, t):
        e = min(1.0, t * 1.15)
        e2 = e * e * (3.0 - 2.0 * e)
        set_world_loc(pb["Pelvis"], 0.0, 0.44 * e2, -0.86 * e2)
        set_world_rot(pb["Pelvis"], -84 * e2, 10 * e2, 14 * e2)
        set_world_rot(pb["Spine1"], -16 * e2, 0, 0)
        set_world_rot(pb["Head"], -26 * e2, 14 * e2, 12 * e2)
        set_world_rot(pb["Jaw"], 28 * e2, 0, 0)
        set_world_rot(pb["UpperArmL"], -22 * e2, -52 * e2, 34 * e2)
        set_world_rot(pb["UpperArmR"], -16 * e2, 56 * e2, -32 * e2)
        set_world_rot(pb["Weapon"], 38 * e2, 18 * e2, 0)
        set_world_rot(pb["ThighL"], 22 * e2, 0, 12 * e2)
        set_world_rot(pb["ShinL"], 36 * e2, 0, 0)
        set_world_rot(pb["ThighR"], 12 * e2, 0, -10 * e2)

    bake_hero_nla(arm, "Idle", 56, hero_idle, loop=True)
    bake_hero_nla(arm, "Walk", 30, hero_walk, loop=True)
    bake_hero_nla(arm, "Run", 22, hero_run, loop=True)
    bake_hero_nla(arm, "Attack", 34, hero_attack, loop=True)
    bake_hero_nla(arm, "Attack2", 34, hero_attack2, loop=True)
    bake_hero_nla(arm, "CastSlam", 34, hero_cast_slam, loop=False)
    bake_hero_nla(arm, "CastSummon", 40, hero_cast_summon, loop=False)
    bake_hero_nla(arm, "CastDevour", 46, hero_cast_devour, loop=False)
    bake_hero_nla(arm, "Death", 38, hero_death, loop=False)

    if arm.animation_data:
        arm.animation_data.action = None
        track_names = [tr.name for tr in arm.animation_data.nla_tracks]
        print(f"[HERO ANIMS] Exporting {len(track_names)} NLA tracks on Demon Onijutsu: {track_names}")

    out_path = os.path.join(MODELS_DIR, "unit_hero_onijutsu.glb")
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_animations=True,
        export_animation_mode='NLA_TRACKS',
        export_nla_strips=True,
        export_nla_strips_merged_animation_name='',
        export_force_sampling=True,
        export_skins=True,
    )
    print(f"[EXPORTED] unit_hero_onijutsu.glb: {os.path.getsize(out_path)/1024:.1f} KB")
    return out_path


def render_hero_epic_preview(hero_glb):
    """Renders 4 high-res showcase poses of Demon Onijutsu (Hero Front, CastSlam, CastSummon, CastDevour)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items else 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 660
    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.12, 0.10, 0.12, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.85

    bpy.ops.object.light_add(type='SUN', location=(6, -8, 10))
    bpy.context.active_object.data.energy = 3.4
    bpy.context.active_object.rotation_euler = (0.65, 0.15, 0.45)

    bpy.ops.object.light_add(type='AREA', location=(-6, -7, 5))
    bpy.context.active_object.data.energy = 140
    bpy.context.active_object.data.color = (1.0, 0.82, 0.65)
    bpy.context.active_object.rotation_euler = (1.1, 0, -0.6)

    specs = [
        (-6.8, "Walk", 8, 42),        # 1. Heavy Titan Walk Stride!
        (-3.4, "Attack", 13, 32),     # 2. Overhead Kanabo Windup
        ( 0.0, "Attack", 19, 34),     # 3. Overhead Kanabo Ground Smash!
        ( 3.4, "Attack2", 20, 34),    # 4. Horizontal Kanabo Sweep!
        ( 6.8, "CastSummon", 18, 28), # 5. Earth-Pounding Summon Strike!
    ]
    for xpos, clip_name, fr, yaw_deg in specs:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=hero_glb)
        added = [o for o in bpy.data.objects if o not in before]
        for o in added:
            if o.parent is None:
                o.location.x = xpos
                o.rotation_euler.z = math.radians(yaw_deg)
            if o.type == 'ARMATURE' and o.animation_data:
                for tr in o.animation_data.nla_tracks:
                    for st in tr.strips:
                        if st.action and (st.action.name == clip_name or st.action.name.startswith(clip_name + ".")):
                            o.animation_data.action = st.action
                for tr in list(o.animation_data.nla_tracks):
                    o.animation_data.nla_tracks.remove(tr)
                bpy.context.scene.frame_set(fr)
                bpy.context.view_layer.update()
                deps = bpy.context.evaluated_depsgraph_get()
                for child in list(added):
                    if child.type == 'MESH' and ('Yokai' in child.name or 'Onijutsu' in child.name):
                        ev = child.evaluated_get(deps)
                        m_copy = bpy.data.meshes.new_from_object(ev)
                        o_copy = bpy.data.objects.new(f"Freeze_{clip_name}_{fr}_{child.name}", m_copy)
                        o_copy.matrix_world = child.matrix_world.copy()
                        scene.collection.objects.link(o_copy)
        for o in added:
            bpy.data.objects.remove(o, do_unlink=True)

    bpy.ops.object.camera_add(location=(0.0, -17.5, 3.6))
    cam = bpy.context.active_object
    cam.data.lens = 42
    cam.rotation_euler = (math.radians(82), 0, 0)
    scene.camera = cam

    out_png = os.path.join(SCRATCH_DIR, "hero_onijutsu_epic_preview.png")
    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    print(f"[PREVIEW] Rendered Epic Demon Onijutsu -> {out_png}")


if __name__ == "__main__":
    build_hero_altar_glb()
    hero_p = build_hero_onijutsu_glb()
    render_hero_epic_preview(hero_p)
    print("ALL EPIC HERO ASSETS BUILT SUCCESSFULLY!")
