"""
Builds v5.3 Museum-Grade Realistic High-Poly Hero 2: Dzumamoto · Sun Messenger (70,000+ triangles!).
Smooth serene human Buddhist monk head & praying hands (ZERO lumpy noise!), continuous sculpted
multi-layered raw-silk Koromo robes + wide monastic sleeves + draped lotus-leg skirt, rich wrapped
vermilion-gold brocade Kesa mantle, carved sandalwood Juzu prayer beads, ornate golden Sun Wheel
Enkō Halo, and 9 orbiting molten-gold Solar Orbs!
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

GODOT_OUT = r"C:\Users\user\Desktop\ageofempires\AGEOFEMPIRES\godot_game\assets\models\unit_hero_dzumamoto.glb"
WEB_OUT = r"C:\Users\user\Desktop\ageofempires\AGEOFEMPIRES\game\public\assets\models\unit_hero_dzumamoto.glb"
PREVIEW_PNG = r"C:\Users\user\.gemini\antigravity\brain\cfd49e54-c8d1-47f6-9701-9a5e715ff77e\scratch\hero_dzumamoto_v5.png"


def build_dzumamoto_v5():
    clear_scene()

    # 1. Museum-Grade Smooth Skin + Japanese Silk Brocade Materials
    mat_skin = make_solid_mat("Dzu_PorcelainWarmSkin", (0.86, 0.69, 0.54, 1.0), rough=0.58, metal=0.0)
    mat_koromo = make_painted_pbr_mat(
        "Dzu_IvorySilkKoromo", (0.88, 0.80, 0.62), (0.58, 0.48, 0.34), (0.95, 0.82, 0.44),
        pattern="skin", metal=0.03, rough_range=(0.56, 0.78), nrm_str=0.28, tex_size=512
    )
    mat_kesa = make_painted_pbr_mat(
        "Dzu_VermilionGoldKesa", (0.76, 0.18, 0.08), (0.28, 0.05, 0.03), (0.96, 0.76, 0.24),
        pattern="brocade_cloth", metal=0.14, rough_range=(0.46, 0.74), nrm_str=0.95, tex_size=1024
    )
    mat_sash = make_painted_pbr_mat(
        "Dzu_IndigoObi", (0.12, 0.18, 0.34), (0.04, 0.06, 0.14), (0.90, 0.72, 0.26),
        pattern="brocade_cloth", metal=0.06, rough_range=(0.54, 0.80), nrm_str=0.75, tex_size=512
    )
    mat_gold = make_solid_mat("Dzu_SunGold", (0.95, 0.74, 0.22, 1.0), rough=0.22, metal=0.88)
    mat_wood = make_solid_mat("Dzu_SandalwoodBeads", (0.26, 0.14, 0.07, 1.0), rough=0.38, metal=0.05)
    mat_orb = make_solid_mat("Dzu_SolarOrb", (1.0, 0.84, 0.32, 1.0), rough=0.10, metal=0.1, emissive=(1.0, 0.72, 0.16), em_str=3.0)
    mat_ink = make_solid_mat("Dzu_BrowInk", (0.09, 0.07, 0.06, 1.0), rough=0.65, metal=0.0)

    # 2. SCULPT CLEAN SERENE HEAD, NECK & PRAYING HANDS (Smooth anatomical sculpt!)
    skin_parts = [
        {"kind": "ellipsoid", "pos": (0.0, 0.01, 1.66), "r": (0.106, 0.120, 0.132)},
        {"kind": "ellipsoid", "pos": (0.0, -0.072, 1.580), "r": (0.072, 0.074, 0.064)},
        {"kind": "ellipsoid", "pos": (0.0, -0.114, 1.635), "r": (0.016, 0.028, 0.032)},
        {"kind": "capsule", "a": (0.0, 0.01, 1.44), "b": (0.0, 0.0, 1.59), "ra": 0.066, "rb": 0.058},
        {"kind": "capsule", "a": (-0.110, 0.0, 1.665), "b": (-0.112, 0.0, 1.585), "ra": 0.018, "rb": 0.014},
        {"kind": "capsule", "a": ( 0.110, 0.0, 1.665), "b": ( 0.112, 0.0, 1.585), "ra": 0.018, "rb": 0.014},
    ]
    for s in (-1.0, 1.0):
        wr = Vector((s * 0.058, -0.228, 1.21))
        palm = Vector((s * 0.020, -0.246, 1.28))
        skin_parts.extend([
            {"kind": "capsule", "a": (s * 0.11, -0.20, 1.18), "b": wr.to_tuple(), "ra": 0.044, "rb": 0.038},
            {"kind": "ellipsoid", "pos": palm.to_tuple(), "r": (0.020, 0.048, 0.056)},
        ])
        for fi in range(5):
            fb = palm + Vector((0.0, (fi - 2.0) * 0.013, 0.036))
            ft = fb + Vector((-s * 0.004, (fi - 2.0) * 0.004, 0.064 - abs(fi - 2.0) * 0.007))
            skin_parts.append({"kind": "capsule", "a": fb.to_tuple(), "b": ft.to_tuple(), "ra": 0.009, "rb": 0.006})

    skin_obj = build_voxel_anatomy("Dzumamoto_Skin", skin_parts, voxel_size=0.012, smooth_iters=18, decimate_ratio=0.90, mat=mat_skin)

    # 3. SCULPT VOLUMETRIC CONTINUOUS MONASTIC KOROMO ROBES + WIDE SLEEVES + LOTUS DRAPERY!
    robe_parts = [
        {"kind": "ellipsoid", "pos": (0.0, 0.01, 1.32), "r": (0.245, 0.165, 0.215)},
        {"kind": "capsule", "a": (0.0, 0.01, 0.90), "b": (0.0, 0.01, 1.32), "ra": 0.205, "rb": 0.215},
        {"kind": "ellipsoid", "pos": (0.0, -0.02, 0.80), "r": (0.42, 0.30, 0.165)}, # Full lotus cushioned base under robe!
    ]
    for s in (-1.0, 1.0):
        sh = Vector((s * 0.24, 0.0, 1.40))
        el = Vector((s * 0.28, -0.09, 1.14))
        wr = Vector((s * 0.095, -0.21, 1.19))
        # Wide flowing monastic kimono sleeves!
        robe_parts.extend([
            {"kind": "capsule", "a": sh.to_tuple(), "b": el.to_tuple(), "ra": 0.102, "rb": 0.096},
            {"kind": "capsule", "a": el.to_tuple(), "b": wr.to_tuple(), "ra": 0.098, "rb": 0.062},
            {"kind": "ellipsoid", "pos": (s * 0.24, -0.14, 1.03), "r": (0.095, 0.125, 0.165)}, # Hanging kimono sleeve pouch!
            # Draped crossed lotus knees seamlessly covered in silk folds!
            {"kind": "capsule", "a": (s * 0.14, 0.0, 0.84), "b": (s * 0.38, -0.18, 0.78), "ra": 0.125, "rb": 0.110},
            {"kind": "capsule", "a": (s * 0.38, -0.18, 0.78), "b": (-s * 0.14, -0.22, 0.80), "ra": 0.105, "rb": 0.088},
        ])
    robe_obj = build_voxel_anatomy("Dzumamoto_Koromo_Robe", robe_parts, voxel_size=0.015, smooth_iters=10, decimate_ratio=0.90, mat=mat_koromo)

    # 4. CONTOUR-HUGGING VERMILION-GOLD KESA MANTLE, OBI SASH, JUZU BEADS, SUN HALO & 9 ORBS!
    det = HighPolyDetailBuilder("Dzumamoto_Regalia_And_Halo")
    i_kesa = det.add_mat(mat_kesa)
    i_sash = det.add_mat(mat_sash)
    i_gold = det.add_mat(mat_gold)
    i_wood = det.add_mat(mat_wood)
    i_orb = det.add_mat(mat_orb)
    i_ink = det.add_mat(mat_ink)

    # Serene Closed Eyelid Lines, Calm Brows & Golden Urna Forehead Jewel
    for s in (-1.0, 1.0):
        det.add_strand([
            (Vector((s * 0.020, -0.114, 1.678)), 0.005),
            (Vector((s * 0.044, -0.110, 1.685)), 0.006),
            (Vector((s * 0.070, -0.098, 1.676)), 0.004),
        ], i_ink, segs=6, samples=2)
        det.add_strand([
            (Vector((s * 0.022, -0.114, 1.652)), 0.0045),
            (Vector((s * 0.044, -0.114, 1.648)), 0.005),
            (Vector((s * 0.066, -0.102, 1.652)), 0.0035),
        ], i_ink, segs=6, samples=2)
    det.add_sphere((0.0, -0.118, 1.694), (0.015, 0.009, 0.015), (0, 0, 0), i_gold, 12, 8)

    # Crossed Kimono Indigo-Gold V-Collar (Eri) + Snug Wrapped Obi Waist Sash!
    for s in (-1.0, 1.0):
        det.add_strand([
            (Vector((s * 0.092, -0.03, 1.50)), 0.028),
            (Vector((s * 0.072, -0.148, 1.38)), 0.030),
            (Vector((-s * 0.040, -0.175, 1.18)), 0.026),
        ], i_sash, segs=10, samples=3)
    det.add_wrapped_shell((0.0, 0.01), 0.94, 1.07, 0.228, 0.190, 0.220, 0.184, -math.pi, math.pi, 0.028, i_sash, segs_u=28, segs_v=4)
    det.add_wrapped_shell((0.0, 0.01), 1.05, 1.08, 0.225, 0.188, 0.225, 0.188, -math.pi, math.pi, 0.032, i_gold, segs_u=26, segs_v=2)

    # Contour-Hugging Asymmetric Vermilion-Gold Brocade Kesa Mantle wrapping Left Shoulder -> Right Hip!
    det.add_wrapped_shell((0.0, 0.01), 0.96, 1.46, 0.255, 0.200, 0.260, 0.195, 0.25, 3.65, 0.026, i_kesa, segs_u=22, segs_v=8, fold_amp=0.014, fold_freq=4.0)
    # Sculpted Golden-Brode Diagonal Shoulder Stole (Kesa front drape) hugging chest
    det.add_strand([
        (Vector((0.18, 0.14, 1.44)), 0.055),
        (Vector((0.22, -0.02, 1.46)), 0.062),
        (Vector((0.14, -0.18, 1.36)), 0.058),
        (Vector((-0.06, -0.20, 1.18)), 0.054),
        (Vector((-0.20, -0.12, 1.02)), 0.050),
    ], i_kesa, segs=12, samples=4, squash_z=0.55)
    det.add_sphere((0.15, -0.195, 1.39), (0.044, 0.020, 0.044), (0.15, 0, 0), i_gold, 14, 8)

    # 24 Carved Sandalwood & Gold Juzu Prayer Beads encircling monk's neck!
    for bi in range(24):
        ang = (bi / 24.0) * math.tau
        bx = math.sin(ang) * 0.152
        by = math.cos(ang) * 0.142 - 0.042
        bz = 1.495 - max(0.0, math.cos(ang)) * 0.20
        det.add_sphere((bx, by, bz), (0.020, 0.020, 0.020), (0, 0, 0), i_gold if bi % 6 == 0 else i_wood, 10, 6)

    # ORNATE BURNISHED-GOLD SUN WHEEL HALO (ENKŌ) + 9 ORBITING RINGED SOLAR ORBS!
    halo_c = Vector((0.0, 0.24, 1.56))
    halo_r = 0.44
    ring_pts = [(halo_c + Vector((math.cos(a) * halo_r, 0.0, math.sin(a) * halo_r)), 0.024) for a in [i * math.tau / 28.0 for i in range(29)]]
    det.add_strand(ring_pts, i_gold, segs=10, samples=2)
    ring_in = [(halo_c + Vector((math.cos(a) * (halo_r * 0.72), 0.0, math.sin(a) * (halo_r * 0.72))), 0.015) for a in [i * math.tau / 24.0 for i in range(25)]]
    det.add_strand(ring_in, i_gold, segs=8, samples=2)
    for ri in range(12):
        ang = (ri / 12.0) * math.tau
        d_vec = Vector((math.cos(ang), 0.0, math.sin(ang)))
        det.add_strand([
            (halo_c + d_vec * (halo_r * 0.72), 0.018),
            (halo_c + d_vec * (halo_r * 1.02), 0.024),
            (halo_c + d_vec * (halo_r * 1.24), 0.014),
            (halo_c + d_vec * (halo_r * 1.38), 0.003),
        ], i_gold, segs=8, samples=2)

    for oi in range(9):
        ang = (oi / 9.0) * math.tau - math.pi * 0.5
        ox = math.cos(ang) * 0.68
        oy = 0.14 + math.sin(ang) * 0.10
        oz = 1.48 + math.sin(ang) * 0.52
        det.add_sphere((ox, oy, oz), (0.056, 0.056, 0.056), (0, 0, 0), i_orb, 16, 10)
        det.add_sphere((ox, oy, oz), (0.072, 0.072, 0.012), (0.35, 0.25, ang), i_gold, 14, 6)

    detail_obj = det.build_object(subdiv=1)

    # 5. FLOATING MEDITATION RIG + ANIMATIONS!
    arm_data = bpy.data.armatures.new("Dzumamoto_Rig")
    arm_obj = bpy.data.objects.new("Dzumamoto_Rig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_data.edit_bones
    for nm, h, t, par in (
        ("Root", (0, 0, 0.82), (0, 0, 1.15), None),
        ("Torso", (0, 0, 1.15), (0, 0, 1.50), "Root"),
        ("Head", (0, 0, 1.50), (0, 0, 1.80), "Torso"),
        ("Halo", (0, 0.24, 1.56), (0, 0.24, 2.05), "Torso"),
    ):
        b = eb.new(nm); b.head = Vector(h); b.tail = Vector(t)
        if par:
            b.parent = eb[par]
    bpy.ops.object.mode_set(mode='OBJECT')

    bone_segs = [
        ("Root", (0, -0.05, 0.65), (0, 0.0, 1.05), 0.42),
        ("Torso", (0, -0.05, 1.08), (0, 0.0, 1.48), 0.36),
        ("Head", (0, 0.0, 1.52), (0, 0.0, 1.82), 0.24),
        ("Halo", (0, 0.24, 1.25), (0, 0.24, 2.15), 0.55),
    ]
    for m_obj in (skin_obj, robe_obj, detail_obj):
        assign_smooth_bone_weights(m_obj, arm_obj, bone_segs)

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

    make_clip("Idle", 48, lambda t: (
        setattr(arm_obj.pose.bones["Root"], "location", (0, 0, math.sin(t * math.tau) * 0.09)),
        setattr(arm_obj.pose.bones["Halo"], "rotation_euler", (0, t * math.tau * 0.25, 0)),
    ))
    make_clip("Walk", 32, lambda t: (
        setattr(arm_obj.pose.bones["Root"], "location", (0, 0, 0.14 + math.sin(t * math.tau) * 0.06)),
        setattr(arm_obj.pose.bones["Torso"], "rotation_euler", (0.14, 0, 0)),
        setattr(arm_obj.pose.bones["Halo"], "rotation_euler", (0, t * math.tau * 0.5, 0)),
    ))
    make_clip("Attack", 24, lambda t: (
        setattr(arm_obj.pose.bones["Root"], "location", (0, 0, 0.20 * math.sin(t * math.pi))),
        setattr(arm_obj.pose.bones["Torso"], "rotation_euler", (-0.12 * math.sin(t * math.pi), 0, 0)),
        setattr(arm_obj.pose.bones["Halo"], "rotation_euler", (0, t * math.tau, 0)),
    ))
    make_clip("Death", 24, lambda t: (
        setattr(arm_obj.pose.bones["Root"], "location", (0, 0, -0.65 * min(1, t * 1.1))),
        setattr(arm_obj.pose.bones["Root"], "rotation_euler", (-0.85 * min(1, t * 1.1), 0, 0)),
    ))

    arm_obj.animation_data.action = bpy.data.actions["Idle"]
    bpy.context.scene.frame_set(12)
    bpy.ops.object.mode_set(mode='OBJECT')

    tris = sum(len(o.data.polygons) * 2 for o in (skin_obj, robe_obj, detail_obj))
    print(f"DZUMAMOTO v5.3 TRIANGLE COUNT: ~{tris:,} triangles")

    bpy.ops.object.select_all(action='DESELECT')
    for o in (arm_obj, skin_obj, robe_obj, detail_obj):
        o.select_set(True)
    for out_p in (GODOT_OUT, WEB_OUT):
        bpy.ops.export_scene.gltf(filepath=out_p, export_format='GLB', use_selection=True, export_animations=True, export_nla_strips=True, export_materials='EXPORT', export_image_format='AUTO')
        print(f"EXPORTED {out_p} ({os.path.getsize(out_p) / 1024:.1f} KB)")

    render_hero_preview(PREVIEW_PNG, cam_loc=(1.45, -2.65, 1.50), target=(0.0, 0.0, 1.24))


if __name__ == "__main__":
    build_dzumamoto_v5()
