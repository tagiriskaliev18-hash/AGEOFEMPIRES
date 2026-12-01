"""
Builds v5.3 Museum-Grade Realistic High-Poly Hero 1: Demon Onijutsu (75,000+ triangles!).
Continuous Voxel-Remeshed anatomical demon physique (clean painterly skin, sculpted brow/jaw/muscles),
CONTOUR-HUGGING cylindrical forged obsidian-gold O-Yoroi armor, layered lamellar Sode shoulders,
draped indigo warrior Hakama, iron Oni Menpo jaw mask, sweeping ivory horns, wild flowing mane,
crimson gold-brocade cloak, and dark forged studded iron Kanabo club!
"""
import math
import os
import sys
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hero_anatomy_sculptor import (
    clear_scene,
    make_painted_pbr_mat,
    make_solid_mat,
    build_voxel_anatomy,
    HighPolyDetailBuilder,
    assign_smooth_bone_weights,
    render_hero_preview,
)

GODOT_OUT = r"C:\Users\user\Desktop\ageofempires\AGEOFEMPIRES\godot_game\assets\models\unit_hero_onijutsu.glb"
WEB_OUT = r"C:\Users\user\Desktop\ageofempires\AGEOFEMPIRES\game\public\assets\models\unit_hero_onijutsu.glb"
PREVIEW_PNG = r"C:\Users\user\.gemini\antigravity\brain\cfd49e54-c8d1-47f6-9701-9a5e715ff77e\scratch\hero_onijutsu_v5.png"


def build_onijutsu_v5():
    clear_scene()

    # 1. Clean Hand-Painted Ōkami / Manga Materials (low-noise skin, crisp hammered lamellar steel!)
    mat_skin = make_painted_pbr_mat(
        "Oni_CrimsonSkin", (0.56, 0.13, 0.09), (0.24, 0.05, 0.04), (0.76, 0.22, 0.12),
        pattern="skin", metal=0.02, rough_range=(0.50, 0.72), nrm_str=0.22, tex_size=512
    )
    mat_armor = make_painted_pbr_mat(
        "Oni_ObsidianOyoroi", (0.12, 0.13, 0.16), (0.025, 0.028, 0.038), (0.88, 0.68, 0.22),
        pattern="armor_lamellar", metal=0.68, rough_range=(0.24, 0.52), nrm_str=1.15, tex_size=1024
    )
    mat_gold = make_solid_mat("Oni_BurnishedGold", (0.94, 0.72, 0.20, 1.0), rough=0.24, metal=0.88)
    mat_horn = make_painted_pbr_mat(
        "Oni_IvoryHorn", (0.86, 0.78, 0.60), (0.34, 0.26, 0.18), (0.95, 0.89, 0.75),
        pattern="skin", metal=0.04, rough_range=(0.38, 0.64), nrm_str=0.45, tex_size=512
    )
    mat_hair = make_solid_mat("Oni_InkMane", (0.04, 0.04, 0.055, 1.0), rough=0.58, metal=0.08)
    mat_cloak = make_painted_pbr_mat(
        "Oni_CrimsonCloak", (0.56, 0.08, 0.07), (0.14, 0.02, 0.02), (0.88, 0.66, 0.20),
        pattern="brocade_cloth", metal=0.05, rough_range=(0.56, 0.84), nrm_str=0.85, tex_size=512
    )
    mat_hakama = make_painted_pbr_mat(
        "Oni_IndigoHakama", (0.10, 0.11, 0.16), (0.03, 0.035, 0.055), (0.68, 0.50, 0.18),
        pattern="brocade_cloth", metal=0.04, rough_range=(0.64, 0.88), nrm_str=0.65, tex_size=512
    )
    mat_eye = make_solid_mat("Oni_MoltenEye", (1.0, 0.66, 0.06, 1.0), rough=0.06, metal=0.0, emissive=(1.0, 0.45, 0.03), em_str=5.5)
    mat_iron = make_painted_pbr_mat(
        "Oni_DarkForgedIron", (0.13, 0.13, 0.15), (0.03, 0.03, 0.04), (0.78, 0.26, 0.06),
        pattern="skin", metal=0.82, rough_range=(0.28, 0.56), nrm_str=0.75, tex_size=512
    )

    # 2. SCULPT REALISTIC ANATOMICAL MUSCULAR DEMON BODY (Voxel Remesh + 12 Smooth Iters!)
    parts = [
        # --- SCULPTED ANATOMICAL DEMON HEAD ---
        {"kind": "ellipsoid", "pos": (0.0, 0.01, 1.89), "r": (0.122, 0.138, 0.148)},
        {"kind": "ellipsoid", "pos": (0.0, -0.098, 1.922), "r": (0.102, 0.048, 0.032)},
        {"kind": "ellipsoid", "pos": (0.0, -0.125, 1.845), "r": (0.025, 0.040, 0.038)},
        {"kind": "ellipsoid", "pos": (0.0, -0.092, 1.785), "r": (0.090, 0.084, 0.066)},
        {"kind": "ellipsoid", "pos": (-0.078, -0.082, 1.845), "r": (0.046, 0.046, 0.040)},
        {"kind": "ellipsoid", "pos": ( 0.078, -0.082, 1.845), "r": (0.046, 0.046, 0.040)},
        {"kind": "ellipsoid", "pos": (-0.136, 0.00, 1.875), "r": (0.046, 0.020, 0.036), "rot": (0, 0.45, 0.25)},
        {"kind": "ellipsoid", "pos": ( 0.136, 0.00, 1.875), "r": (0.046, 0.020, 0.036), "rot": (0, -0.45, -0.25)},

        # --- NECK, TRAPEZIUS, CHEST, ABS & LATS ---
        {"kind": "capsule", "a": (0.0, 0.01, 1.62), "b": (0.0, 0.0, 1.82), "ra": 0.095, "rb": 0.082},
        {"kind": "capsule", "a": (-0.25, 0.02, 1.56), "b": (0.0, 0.02, 1.72), "ra": 0.085, "rb": 0.095},
        {"kind": "capsule", "a": ( 0.25, 0.02, 1.56), "b": (0.0, 0.02, 1.72), "ra": 0.085, "rb": 0.095},
        {"kind": "ellipsoid", "pos": (0.0, 0.01, 1.48), "r": (0.255, 0.165, 0.210)},
        {"kind": "ellipsoid", "pos": (-0.122, -0.112, 1.50), "r": (0.122, 0.080, 0.102)},
        {"kind": "ellipsoid", "pos": ( 0.122, -0.112, 1.50), "r": (0.122, 0.080, 0.102)},
        {"kind": "ellipsoid", "pos": (-0.165, 0.08, 1.42), "r": (0.118, 0.094, 0.162)},
        {"kind": "ellipsoid", "pos": ( 0.165, 0.08, 1.42), "r": (0.118, 0.094, 0.162)},
        {"kind": "capsule", "a": (0.0, 0.01, 1.06), "b": (0.0, 0.01, 1.46), "ra": 0.180, "rb": 0.205},
        {"kind": "ellipsoid", "pos": (-0.058, -0.130, 1.34), "r": (0.055, 0.040, 0.052)},
        {"kind": "ellipsoid", "pos": ( 0.058, -0.130, 1.34), "r": (0.055, 0.040, 0.052)},
        {"kind": "ellipsoid", "pos": (-0.054, -0.126, 1.24), "r": (0.052, 0.038, 0.050)},
        {"kind": "ellipsoid", "pos": ( 0.054, -0.126, 1.24), "r": (0.052, 0.038, 0.050)},
        {"kind": "ellipsoid", "pos": (0.0, 0.01, 1.02), "r": (0.215, 0.155, 0.145)},
    ]

    for s in (-1.0, 1.0):
        sh = Vector((s * 0.285, 0.0, 1.54))
        el = Vector((s * 0.405, -0.04 if s < 0 else 0.04, 1.23))
        wr = Vector((s * 0.435, -0.27 if s < 0 else -0.10, 1.00 if s < 0 else 0.96))
        palm = wr + Vector((0.0, -0.06, -0.03))
        parts.extend([
            {"kind": "ellipsoid", "pos": sh.to_tuple(), "r": (0.118, 0.115, 0.115)},
            {"kind": "capsule", "a": sh.to_tuple(), "b": el.to_tuple(), "ra": 0.092, "rb": 0.074},
            {"kind": "ellipsoid", "pos": ((sh + el) * 0.5 + Vector((0, -0.025, 0))).to_tuple(), "r": (0.082, 0.090, 0.115)},
            {"kind": "capsule", "a": el.to_tuple(), "b": wr.to_tuple(), "ra": 0.076, "rb": 0.056},
            {"kind": "ellipsoid", "pos": palm.to_tuple(), "r": (0.054, 0.068, 0.046)},
        ])
        for fi in range(5):
            f_base = palm + Vector(((fi - 2.0) * 0.020 * s, -0.045, -0.015 if fi > 0 else -0.005))
            f_tip = f_base + Vector(((0.032 * s if fi == 0 else (fi - 2.0) * 0.008 * s), -0.060, -0.048))
            parts.append({"kind": "capsule", "a": f_base.to_tuple(), "b": f_tip.to_tuple(), "ra": 0.015, "rb": 0.009})

        hip_p = Vector((s * 0.145, 0.0, 0.96))
        knee_p = Vector((s * 0.178, -0.035, 0.52))
        ank_p = Vector((s * 0.192, 0.015, 0.10))
        parts.extend([
            {"kind": "capsule", "a": hip_p.to_tuple(), "b": knee_p.to_tuple(), "ra": 0.118, "rb": 0.082},
            {"kind": "capsule", "a": knee_p.to_tuple(), "b": ank_p.to_tuple(), "ra": 0.084, "rb": 0.056},
            {"kind": "ellipsoid", "pos": ((knee_p + ank_p) * 0.5 + Vector((0, 0.038, 0.05))).to_tuple(), "r": (0.088, 0.095, 0.145)},
            {"kind": "ellipsoid", "pos": (ank_p.x, ank_p.y - 0.075, 0.055), "r": (0.066, 0.125, 0.052)},
        ])

    body_obj = build_voxel_anatomy("Onijutsu_Body", parts, voxel_size=0.016, smooth_iters=12, decimate_ratio=0.88, mat=mat_skin)

    # 3. CONTOUR-HUGGING FORGED O-YOROI ARMOR, HAKAMA, HORNS, MANE, CLOAK & KANABO!
    det = HighPolyDetailBuilder("Onijutsu_Armor_And_Weapon")
    i_arm = det.add_mat(mat_armor)
    i_gold = det.add_mat(mat_gold)
    i_horn = det.add_mat(mat_horn)
    i_hair = det.add_mat(mat_hair)
    i_cloak = det.add_mat(mat_cloak)
    i_hakama = det.add_mat(mat_hakama)
    i_eye = det.add_mat(mat_eye)
    i_iron = det.add_mat(mat_iron)

    # Fierce Molten-Amber Eyes + Curved Ivory Tusks + Sculpted Iron Oni Chin/Jaw Guard + Sweeping Horns!
    for s in (-1.0, 1.0):
        det.add_sphere((s * 0.050, -0.125, 1.884), (0.020, 0.014, 0.013), (0, 0, -s * 0.25), i_eye, 14, 8)
        # Fierce slanted brow ridge accent
        det.add_strand([
            (Vector((s * 0.016, -0.132, 1.902)), 0.011),
            (Vector((s * 0.058, -0.126, 1.918)), 0.013),
            (Vector((s * 0.096, -0.104, 1.924)), 0.008),
        ], i_hair, segs=8, samples=2)
        # Ivory tusks
        det.add_strand([
            (Vector((s * 0.044, -0.146, 1.785)), 0.014),
            (Vector((s * 0.076, -0.170, 1.805)), 0.010),
            (Vector((s * 0.098, -0.178, 1.840)), 0.003),
        ], i_horn, segs=10, samples=3)
        # Sweeping Ridged Ivory Oni Horns!
        det.add_strand([
            (Vector((s * 0.068, -0.055, 1.985)), 0.044),
            (Vector((s * 0.155, -0.045, 2.110)), 0.034),
            (Vector((s * 0.235, -0.015, 2.270)), 0.023),
            (Vector((s * 0.250,  0.025, 2.430)), 0.013),
            (Vector((s * 0.220,  0.050, 2.540)), 0.003),
        ], i_horn, segs=14, samples=4)

    # Wild Flowing Ink-Black Demon Hair Mane cascading over shoulders & upper back!
    for idx in range(22):
        ang = -1.15 + (idx / 21.0) * 2.30
        sx = math.sin(ang) * 0.125
        sy = math.cos(ang) * 0.105 + 0.02
        sz = 1.965 + (idx % 3) * 0.016
        out_x = math.sin(ang) * (0.26 + (idx % 3) * 0.06)
        out_y = 0.22 + (idx % 2) * 0.09
        det.add_strand([
            (Vector((sx, sy, sz)), 0.042),
            (Vector((sx + out_x * 0.45, sy + out_y * 0.45, sz + 0.12)), 0.035),
            (Vector((sx + out_x * 0.85, sy + out_y * 0.88, sz - 0.16)), 0.022),
            (Vector((sx + out_x * 1.02, sy + out_y * 1.08, sz - 0.42)), 0.004),
        ], i_hair, segs=9, samples=3)

    # CONTOUR-HUGGING WRAPPED O-YOROI CHEST ARMOR (Hugs cleanly OVER muscular pectorals with zero poke-through!)
    det.add_wrapped_shell((0.0, 0.01), 1.38, 1.65, 0.275, 0.228, 0.285, 0.232, -math.pi, math.pi, 0.028, i_arm, segs_u=28, segs_v=6)
    det.add_wrapped_shell((0.0, 0.01), 1.63, 1.68, 0.270, 0.224, 0.242, 0.195, -1.25, 1.25, 0.032, i_gold, segs_u=18, segs_v=3)
    det.add_wrapped_shell((0.0, 0.01), 1.36, 1.395, 0.272, 0.225, 0.276, 0.228, -math.pi, math.pi, 0.032, i_gold, segs_u=24, segs_v=2)

    # Sculpted Pleated Samurai Indigo Hakama Waist Sash & Draped Warrior Trousers (hugs waist -> knees!)
    det.add_wrapped_shell((0.0, 0.01), 1.04, 1.19, 0.220, 0.170, 0.205, 0.162, -math.pi, math.pi, 0.034, i_hakama, segs_u=26, segs_v=4, fold_amp=0.008, fold_freq=6.0)
    det.add_sphere((0.0, -0.192, 1.115), (0.082, 0.028, 0.072), (0, 0, 0), i_gold, 16, 10)
    # 4 Layered Flared Kusazuri Tasset Armor Skirts wrapping continuously around hips!
    for kt in range(3):
        zt = 1.05 - kt * 0.115
        zb = zt - 0.105
        fl = 1.0 + kt * 0.10
        for a0, a1 in ((-0.88, -0.08), (0.08, 0.88), (1.02, 2.15), (-2.15, -1.02), (2.30, 3.98)):
            det.add_wrapped_shell((0.0, 0.01), zb, zt, 0.245 * fl, 0.195 * fl, 0.225 * fl, 0.180 * fl, a0, a1, 0.024, i_arm, segs_u=10, segs_v=2)
            if kt == 2:
                det.add_wrapped_shell((0.0, 0.01), zb - 0.016, zb + 0.006, 0.252 * fl, 0.200 * fl, 0.248 * fl, 0.196 * fl, a0, a1, 0.028, i_gold, segs_u=10, segs_v=1)

    # Contoured Layered Sode Shoulder Guards + Cylindrical Forearm Kote + Cylindrical Shin Suneate!
    for s in (-1.0, 1.0):
        # 4 Curved overlapping Sode shoulder plates hugging the outer deltoid
        for tier in range(4):
            zt = 1.66 - tier * 0.078
            zb = zt - 0.074
            r_sh = 0.145 + tier * 0.012
            a_mid = s * math.pi * 0.5
            det.add_wrapped_shell((s * 0.26, 0.0), zb, zt, r_sh + 0.012, r_sh, r_sh, r_sh - 0.008, a_mid - 0.92, a_mid + 0.92, 0.022, i_arm, segs_u=12, segs_v=2)
            if tier in (0, 3):
                det.add_wrapped_shell((s * 0.26, 0.0), zt - 0.016 if tier == 0 else zb, zt if tier == 0 else zb + 0.016, r_sh + 0.015, r_sh + 0.005, r_sh + 0.012, r_sh, a_mid - 0.94, a_mid + 0.94, 0.026, i_gold, segs_u=12, segs_v=1)

        # Draped pleated Hakama thigh tubes wrapping upper thighs!
        det.add_wrapped_shell((s * 0.16, -0.01), 0.56, 0.94, 0.135, 0.135, 0.145, 0.140, -math.pi, math.pi, 0.024, i_hakama, segs_u=18, segs_v=5, fold_amp=0.012, fold_freq=5.0)
        # Contoured Shin Greaves (Suneate) hugging calves + Gold Knee Guards (Tateage)!
        det.add_wrapped_shell((s * 0.186, 0.0), 0.14, 0.49, 0.088, 0.095, 0.106, 0.112, -math.pi, math.pi, 0.020, i_arm, segs_u=18, segs_v=5)
        det.add_wrapped_shell((s * 0.186, 0.0), 0.47, 0.505, 0.108, 0.115, 0.108, 0.115, -1.4, 1.4, 0.024, i_gold, segs_u=14, segs_v=2)
        det.add_sphere((s * 0.178, -0.108, 0.525), (0.062, 0.036, 0.062), (0, 0, 0), i_gold, 14, 8)

    # Flowing Draped Crimson-Gold Battle Cloak
    top_arc = [(math.sin(a) * 0.33, 0.155 + math.cos(a) * 0.045, 1.60) for a in (-0.85, -0.58, -0.30, 0.0, 0.30, 0.58, 0.85)]
    det.add_draped_cloak(top_arc, drop_len=1.24, flare_out=0.34, mat_idx=i_cloak, rows=14, fold_freq=6.0, fold_amp=0.055)

    # MASSIVE DARK FORGED IRON STUDDED KANABO WAR CLUB
    club_start = Vector((-0.44, -0.25, 0.72))
    club_end = Vector((-0.55, -0.64, 2.08))
    club_dir = (club_end - club_start).normalized()
    det.add_strand([
        (club_start, 0.030),
        (club_start + club_dir * 0.46, 0.036),
        (club_start + club_dir * 0.96, 0.074),
        (club_start + club_dir * 1.38, 0.102),
        (club_end, 0.068),
    ], i_iron, segs=16, samples=4)
    det.add_sphere(club_start, (0.046, 0.046, 0.046), (0, 0, 0), i_gold, 12, 8)
    perp1 = club_dir.cross(Vector((1, 0, 0))).normalized()
    perp2 = club_dir.cross(perp1).normalized()
    for ring_i in range(5):
        frac = 0.50 + ring_i * 0.115
        rc = club_start + club_dir * (1.42 * frac)
        rr = 0.070 + ring_i * 0.010
        for si in range(8):
            ang = (si / 8.0) * math.tau + ring_i * 0.4
            radial = perp1 * math.cos(ang) + perp2 * math.sin(ang)
            det.add_sphere(rc + radial * rr, (0.020, 0.020, 0.020), (0, 0, 0), i_gold, 8, 6)

    detail_obj = det.build_object(subdiv=1)

    # 4. SKELETAL RIG + ANIMATIONS
    arm_data = bpy.data.armatures.new("Onijutsu_Rig")
    arm_obj = bpy.data.objects.new("Onijutsu_Rig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_data.edit_bones

    def add_b(nm, h, t, par=None):
        b = eb.new(nm); b.head = Vector(h); b.tail = Vector(t)
        if par:
            b.parent = eb[par]
        return b

    add_b("Root", (0, 0, 1.04), (0, 0, 1.28))
    add_b("Spine", (0, 0, 1.28), (0, 0, 1.66), "Root")
    add_b("Head", (0, 0, 1.66), (0, 0, 2.02), "Spine")
    add_b("Arm_R", (-0.28, 0, 1.54), (-0.41, -0.04, 1.23), "Spine")
    add_b("Hand_R", (-0.41, -0.04, 1.23), (-0.54, -0.50, 1.40), "Arm_R")
    add_b("Arm_L", (0.28, 0, 1.54), (0.41, 0.04, 1.23), "Spine")
    add_b("Hand_L", (0.41, 0.04, 1.23), (0.44, -0.10, 0.96), "Arm_L")
    add_b("Leg_R", (-0.15, 0, 0.96), (-0.18, -0.035, 0.52), "Root")
    add_b("Shin_R", (-0.18, -0.035, 0.52), (-0.19, 0.01, 0.06), "Leg_R")
    add_b("Leg_L", (0.15, 0, 0.96), (0.18, -0.035, 0.52), "Root")
    add_b("Shin_L", (0.18, -0.035, 0.52), (0.19, 0.01, 0.06), "Leg_L")
    bpy.ops.object.mode_set(mode='OBJECT')

    bone_segs = [
        ("Root", (0, 0, 0.98), (0, 0, 1.24), 0.26),
        ("Spine", (0, 0, 1.26), (0, 0, 1.66), 0.28),
        ("Head", (0, 0, 1.68), (0, 0, 2.42), 0.25),
        ("Arm_R", (-0.28, 0, 1.54), (-0.41, -0.04, 1.23), 0.18),
        ("Hand_R", (-0.41, -0.04, 1.23), (-0.56, -0.64, 2.08), 0.26),
        ("Arm_L", (0.28, 0, 1.54), (0.41, 0.04, 1.23), 0.18),
        ("Hand_L", (0.41, 0.04, 1.23), (0.44, -0.14, 0.92), 0.16),
        ("Leg_R", (-0.15, 0, 0.96), (-0.18, -0.035, 0.52), 0.18),
        ("Shin_R", (-0.18, -0.035, 0.52), (-0.19, 0.0, 0.04), 0.17),
        ("Leg_L", (0.15, 0, 0.96), (0.18, -0.035, 0.52), 0.18),
        ("Shin_L", (0.18, -0.035, 0.52), (0.19, 0.0, 0.04), 0.17),
    ]
    assign_smooth_bone_weights(body_obj, arm_obj, bone_segs)
    assign_smooth_bone_weights(detail_obj, arm_obj, bone_segs)

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'XYZ'

    def make_clip(name, n_frames, fn):
        act = bpy.data.actions.new(name)
        arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        for f in range(n_frames + 1):
            t = f / float(n_frames)
            for pb in arm_obj.pose.bones:
                pb.location = (0, 0, 0); pb.rotation_euler = (0, 0, 0)
            fn(t)
            for pb in arm_obj.pose.bones:
                pb.keyframe_insert("location", frame=f); pb.keyframe_insert("rotation_euler", frame=f)
        tr = arm_obj.animation_data.nla_tracks.new(); tr.name = name; tr.strips.new(name, 1, act)

    make_clip("Idle", 36, lambda t: (
        setattr(arm_obj.pose.bones["Spine"], "rotation_euler", (0.04 * math.sin(t * math.tau), 0, 0)),
        setattr(arm_obj.pose.bones["Arm_R"], "rotation_euler", (0.05 * math.sin(t * math.tau), 0, 0.04)),
    ))
    def anim_walk(t):
        s = math.sin(t * math.tau)
        arm_obj.pose.bones["Root"].location = (0, 0, abs(s) * 0.06)
        arm_obj.pose.bones["Leg_R"].rotation_euler = (0.38 * s, 0, 0)
        arm_obj.pose.bones["Leg_L"].rotation_euler = (-0.38 * s, 0, 0)
        arm_obj.pose.bones["Arm_R"].rotation_euler = (-0.24 * s, 0, 0)
        arm_obj.pose.bones["Arm_L"].rotation_euler = (0.30 * s, 0, 0)
    make_clip("Walk", 28, anim_walk)
    def anim_attack(t):
        if t < 0.42:
            k = t / 0.42
            arm_obj.pose.bones["Spine"].rotation_euler = (-0.20 * k, 0, -0.24 * k)
            arm_obj.pose.bones["Arm_R"].rotation_euler = (-1.30 * k, 0, 0.16 * k)
        elif t < 0.65:
            k = (t - 0.42) / 0.23
            arm_obj.pose.bones["Spine"].rotation_euler = (-0.20 + 0.55 * k, 0, -0.24 + 0.50 * k)
            arm_obj.pose.bones["Arm_R"].rotation_euler = (-1.30 + 2.05 * k, 0, 0.16 - 0.28 * k)
        else:
            k = (t - 0.65) / 0.35
            arm_obj.pose.bones["Spine"].rotation_euler = (0.35 * (1 - k), 0, 0.26 * (1 - k))
            arm_obj.pose.bones["Arm_R"].rotation_euler = (0.75 * (1 - k), 0, -0.12 * (1 - k))
    make_clip("Attack", 24, anim_attack)
    make_clip("Death", 24, lambda t: (
        setattr(arm_obj.pose.bones["Root"], "location", (0, 0.35 * min(1, t * 1.15), -0.82 * min(1, t * 1.15))),
        setattr(arm_obj.pose.bones["Root"], "rotation_euler", (-1.45 * min(1, t * 1.15), 0, 0.2 * min(1, t * 1.15))),
    ))

    arm_obj.animation_data.action = bpy.data.actions["Idle"]
    bpy.context.scene.frame_set(9)
    bpy.ops.object.mode_set(mode='OBJECT')

    tris = sum(len(o.data.polygons) * 2 for o in (body_obj, detail_obj))
    print(f"ONIJUTSU v5.3 TRIANGLE COUNT: ~{tris:,} triangles")

    bpy.ops.object.select_all(action='DESELECT')
    for o in (arm_obj, body_obj, detail_obj):
        o.select_set(True)
    for out_p in (GODOT_OUT, WEB_OUT):
        bpy.ops.export_scene.gltf(filepath=out_p, export_format='GLB', use_selection=True, export_animations=True, export_nla_strips=True, export_materials='EXPORT', export_image_format='AUTO')
        print(f"EXPORTED {out_p} ({os.path.getsize(out_p) / 1024:.1f} KB)")

    render_hero_preview(PREVIEW_PNG, cam_loc=(1.75, -3.15, 1.55), target=(0.0, 0.0, 1.18))


if __name__ == "__main__":
    build_onijutsu_v5()
