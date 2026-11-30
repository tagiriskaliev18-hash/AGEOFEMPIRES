use bevy::core_pipeline::bloom::Bloom;
use bevy::core_pipeline::tonemapping::Tonemapping;
use bevy::gltf::{GltfAssetLabel, GltfMaterialName};
use bevy::pbr::{CascadeShadowConfigBuilder, DistanceFog, FogFalloff};
use bevy::prelude::*;
use std::collections::HashMap;

use crate::game_data::*;
use crate::sim::{MatchStatus, Simulation, UnitState};

#[derive(Resource)]
pub struct ModelAssets {
    pub buildings: [Handle<Scene>; BuildingType::COUNT],
    pub mill_sails: Handle<Scene>,
    pub units: [Handle<Scene>; UnitType::COUNT],
    pub cannon_ph: Handle<Scene>,
    pub trees: [Handle<Scene>; 2],
    pub mine_rocks: Handle<Scene>,
    pub boulder: Handle<Scene>,
    pub cliff: Handle<Scene>,
    pub fern: Handle<Scene>,
    pub grass_clump: Handle<Scene>,
    pub bison: Handle<Scene>,
    pub crate_prop: Handle<Scene>,
    pub barrel_prop: Handle<Scene>,
    pub lantern_prop: Handle<Scene>,
    pub stagecoach: Handle<Scene>,
    pub treasure: Handle<Scene>,
    pub faction_mats: [Handle<StandardMaterial>; 3],
    pub neutral_mat: Handle<StandardMaterial>,
    pub sel_ring_mesh: Handle<Mesh>,
    pub sel_ring_mat: Handle<StandardMaterial>,
    pub ghost_ring_ok_mat: Handle<StandardMaterial>,
    pub ghost_ring_bad_mat: Handle<StandardMaterial>,
    pub hp_bar_mesh: Handle<Mesh>,
    pub hp_bg_mat: Handle<StandardMaterial>,
    pub hp_green_mat: Handle<StandardMaterial>,
    pub hp_red_mat: Handle<StandardMaterial>,
    pub berry_mesh: Handle<Mesh>,
    pub berry_mat: Handle<StandardMaterial>,
}

#[derive(Component)]
pub struct UnitVisual {
    pub sim_id: u32,
}

#[derive(Component)]
pub struct BuildingVisual {
    pub sim_id: u32,
}

#[derive(Component)]
pub struct MillSailsVisual {
    pub building_id: u32,
}

#[derive(Component)]
pub struct ResourceVisual {
    pub sim_id: u32,
}

#[derive(Component)]
pub struct TreasureVisual {
    pub sim_id: u32,
}

#[derive(Component)]
pub struct StagecoachVisual;

#[derive(Component)]
pub struct StaticDecorVisual;

#[derive(Component)]
pub struct NeedsFactionTint {
    pub civ: Option<CivId>,
    pub attempts: u8,
}

#[derive(Component)]
pub struct SelectionOverlayVisual;

#[derive(Resource, Default)]
pub struct WorldSyncState {
    pub built_map_version: u32,
    pub unit_entities: HashMap<u32, Entity>,
    pub building_entities: HashMap<u32, Entity>,
    pub sails_entities: HashMap<u32, Entity>,
    pub resource_entities: HashMap<u32, Entity>,
    pub treasure_entities: HashMap<u32, Entity>,
    pub stagecoach_entity: Option<Entity>,
}

#[derive(Resource, Default)]
pub struct BuildPlacementState {
    pub active: Option<BuildingType>,
    pub hover_pos: Vec2,
    pub valid: bool,
}

pub fn setup_world_and_assets(
    mut commands: Commands,
    asset_server: Res<AssetServer>,
    mut meshes: ResMut<Assets<Mesh>>,
    mut materials: ResMut<Assets<StandardMaterial>>,
) {
    let load_glb = |path: &str| -> Handle<Scene> {
        asset_server.load(GltfAssetLabel::Scene(0).from_asset(path.to_string()))
    };

    let buildings = [
        load_glb("models/building_town_center.glb"),
        load_glb("models/building_house.glb"),
        load_glb("models/building_mill.glb"),
        load_glb("models/building_market.glb"),
        load_glb("models/building_barracks.glb"),
        load_glb("models/building_stable.glb"),
        load_glb("models/building_foundry.glb"),
        load_glb("models/building_outpost.glb"),
        load_glb("models/building_fort.glb"),
        load_glb("models/building_trading_post.glb"),
    ];

    let units = [
        load_glb("models/unit_settler.glb"),
        load_glb("models/unit_explorer.glb"),
        load_glb("models/unit_pikeman.glb"),
        load_glb("models/unit_musketeer.glb"),
        load_glb("models/unit_skirmisher.glb"),
        load_glb("models/unit_hussar.glb"),
        load_glb("models/prop_cannon_ph.glb"), // Real Poly Haven photogrammetry 18th-century cannon!
        load_glb("models/unit_minuteman.glb"),
        load_glb("models/unit_wolf.glb"),
        load_glb("models/unit_outlaw.glb"),
    ];

    let faction_mats = [
        materials.add(StandardMaterial {
            base_color: Color::srgb(0.48, 0.065, 0.075), // Rich British Royal Scarlet
            perceptual_roughness: 0.80,
            ..default()
        }),
        materials.add(StandardMaterial {
            base_color: Color::srgb(0.08, 0.21, 0.54), // Deep French Napoleonic Navy
            perceptual_roughness: 0.80,
            ..default()
        }),
        materials.add(StandardMaterial {
            base_color: Color::srgb(0.72, 0.45, 0.07), // Spanish Imperial Gold
            perceptual_roughness: 0.76,
            ..default()
        }),
    ];
    let neutral_mat = materials.add(StandardMaterial {
        base_color: Color::srgb(0.24, 0.21, 0.19),
        perceptual_roughness: 0.85,
        ..default()
    });

    let sel_ring_mesh = meshes.add(Annulus::new(0.84, 1.0));
    let sel_ring_mat = materials.add(StandardMaterial {
        base_color: Color::srgba(0.95, 0.82, 0.35, 0.92),
        emissive: LinearRgba::rgb(2.2, 1.6, 0.4),
        alpha_mode: AlphaMode::Blend,
        unlit: true,
        cull_mode: None,
        ..default()
    });
    let ghost_ring_ok_mat = materials.add(StandardMaterial {
        base_color: Color::srgba(0.30, 0.88, 0.45, 0.58),
        emissive: LinearRgba::rgb(0.4, 1.6, 0.6),
        alpha_mode: AlphaMode::Blend,
        unlit: true,
        cull_mode: None,
        ..default()
    });
    let ghost_ring_bad_mat = materials.add(StandardMaterial {
        base_color: Color::srgba(0.92, 0.25, 0.20, 0.65),
        emissive: LinearRgba::rgb(1.8, 0.3, 0.2),
        alpha_mode: AlphaMode::Blend,
        unlit: true,
        cull_mode: None,
        ..default()
    });
    let hp_bar_mesh = meshes.add(Rectangle::new(1.0, 0.13));
    let hp_bg_mat = materials.add(StandardMaterial {
        base_color: Color::srgba(0.06, 0.05, 0.05, 0.85),
        unlit: true,
        alpha_mode: AlphaMode::Blend,
        cull_mode: None,
        ..default()
    });
    let hp_green_mat = materials.add(StandardMaterial {
        base_color: Color::srgb(0.32, 0.82, 0.38),
        unlit: true,
        cull_mode: None,
        ..default()
    });
    let hp_red_mat = materials.add(StandardMaterial {
        base_color: Color::srgb(0.86, 0.24, 0.20),
        unlit: true,
        cull_mode: None,
        ..default()
    });
    let berry_mesh = meshes.add(Sphere::new(0.55).mesh().ico(3).unwrap());
    let berry_mat = materials.add(StandardMaterial {
        base_color: Color::srgb(0.20, 0.36, 0.16),
        perceptual_roughness: 0.86,
        ..default()
    });

    commands.insert_resource(ModelAssets {
        buildings,
        mill_sails: load_glb("models/building_mill_sails.glb"),
        units,
        cannon_ph: load_glb("models/prop_cannon_ph.glb"),
        trees: [
            load_glb("models/nature_oak_tree.glb"),
            load_glb("models/nature_fir_sapling.glb"),
        ],
        mine_rocks: load_glb("models/nature_mine_rocks.glb"),
        boulder: load_glb("models/nature_boulder.glb"),
        cliff: load_glb("models/nature_cliff.glb"),
        fern: load_glb("models/nature_fern.glb"),
        grass_clump: load_glb("models/nature_grass_clump.glb"),
        bison: load_glb("models/nature_bison.glb"),
        crate_prop: load_glb("models/prop_barrel.glb"),
        barrel_prop: load_glb("models/prop_barrel.glb"),
        lantern_prop: load_glb("models/prop_lantern.glb"),
        stagecoach: load_glb("models/prop_stagecoach.glb"),
        treasure: load_glb("models/prop_treasure.glb"),
        faction_mats,
        neutral_mat,
        sel_ring_mesh,
        sel_ring_mat,
        ghost_ring_ok_mat,
        ghost_ring_bad_mat,
        hp_bar_mesh,
        hp_bg_mat,
        hp_green_mat,
        hp_red_mat,
        berry_mesh,
        berry_mat,
    });

    // Golden-Hour New World Lighting + 4-Cascade High-Resolution Shadows!
    commands.insert_resource(ClearColor(Color::srgb(0.68, 0.78, 0.88)));
    commands.insert_resource(AmbientLight {
        color: Color::srgb(0.74, 0.80, 0.90),
        brightness: 260.0,
        affects_lightmapped_meshes: true,
    });

    // Primary Golden-Hour Sun with 4-Cascade Shadow Maps
    let cascade_config = CascadeShadowConfigBuilder {
        num_cascades: 4,
        minimum_distance: 0.5,
        maximum_distance: 95.0,
        first_cascade_far_bound: 14.0,
        overlap_proportion: 0.25,
    }
    .build();

    commands.spawn((
        DirectionalLight {
            color: Color::srgb(1.0, 0.87, 0.68),
            illuminance: 14800.0,
            shadows_enabled: true,
            shadow_depth_bias: 0.04,
            shadow_normal_bias: 1.4,
            ..default()
        },
        Transform::from_xyz(35.0, 42.0, 28.0).looking_at(Vec3::ZERO, Vec3::Y),
        cascade_config,
    ));

    // Cool sky fill bounce directional light (no shadow) to keep shadow faces luminous & sculptural
    commands.spawn((
        DirectionalLight {
            color: Color::srgb(0.50, 0.68, 0.94),
            illuminance: 2400.0,
            shadows_enabled: false,
            ..default()
        },
        Transform::from_xyz(-30.0, 25.0, -30.0).looking_at(Vec3::ZERO, Vec3::Y),
    ));

    // Main 3D Camera with HDR, AgX Filmic Tonemapping, Selective Bloom & Atmospheric Valley Haze!
    commands.spawn((
        Camera3d::default(),
        Camera {
            hdr: true,
            ..default()
        },
        Tonemapping::AgX,
        Bloom {
            intensity: 0.18,
            low_frequency_boost: 0.48,
            low_frequency_boost_curvature: 0.8,
            high_pass_frequency: 1.0,
            ..default()
        },
        DistanceFog {
            color: Color::srgba(0.82, 0.77, 0.68, 1.0),
            directional_light_color: Color::srgba(1.0, 0.86, 0.62, 0.65),
            directional_light_exponent: 10.0,
            falloff: FogFalloff::Linear {
                start: 38.0,
                end: 122.0,
            },
        },
        Transform::from_xyz(17.0, 18.0, 82.0).looking_at(Vec3::new(17.0, 0.8, 66.0), Vec3::Y),
    ));

    commands.insert_resource(WorldSyncState::default());
    commands.insert_resource(BuildPlacementState::default());
}

fn spawn_static_decor(commands: &mut Commands, sim: &Simulation, assets: &ModelAssets) {
    // Scenic photogrammetry cliffs on corner mesas & river boulders
    let cliff_spots = [
        (Vec2::new(11.0, 11.0), 1.4, 0.4),
        (Vec2::new(15.5, 11.5), 1.15, 1.8),
        (Vec2::new(72.0, 72.0), 1.45, -0.7),
        (Vec2::new(68.5, 72.5), 1.1, 2.3),
        (Vec2::new(7.5, 42.0), 1.0, 0.9),
        (Vec2::new(76.5, 42.0), 1.05, -1.2),
    ];
    for (p, sc, yaw) in cliff_spots {
        let wp = sim.world_pos(p);
        commands.spawn((
            SceneRoot(assets.cliff.clone()),
            Transform::from_translation(wp - Vec3::Y * 0.25)
                .with_rotation(Quat::from_rotation_y(yaw))
                .with_scale(Vec3::splat(sc)),
            StaticDecorVisual,
        ));
    }

    // Photogrammetry shoreline boulders & ferns along riverbanks & stone fords
    let boulder_spots = [
        (Vec2::new(37.5, 40.0), 0.72, 0.2),
        (Vec2::new(45.5, 44.5), 0.85, 1.5),
        (Vec2::new(30.5, 29.0), 0.95, 2.4),
        (Vec2::new(52.5, 53.5), 0.92, -0.8),
        (Vec2::new(22.5, 21.0), 0.78, 0.6),
        (Vec2::new(61.5, 62.0), 0.82, 1.9),
    ];
    for (p, sc, yaw) in boulder_spots {
        let wp = sim.world_pos(p);
        commands.spawn((
            SceneRoot(assets.boulder.clone()),
            Transform::from_translation(wp - Vec3::Y * 0.12)
                .with_rotation(Quat::from_rotation_y(yaw))
                .with_scale(Vec3::splat(sc)),
            StaticDecorVisual,
        ));
    }

    // Scenic Poly Haven photogrammetry ferns & real grass clumps scattered organically across meadows!
    let mut seed: u32 = 4219;
    let mut nf = || -> f32 {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        ((seed >> 8) & 0xFFFF) as f32 / 65535.0
    };
    for i in 0..95 {
        let x = 6.0 + nf() * (MAP_W as f32 - 12.0);
        let z = 6.0 + nf() * (MAP_H as f32 - 12.0);
        let t = sim.terrain_at(x, z);
        if (t == TerrainType::Grass || t == TerrainType::Meadow)
            && Vec2::new(x, z).distance(sim.p0_base) > 7.5
            && Vec2::new(x, z).distance(sim.p1_base) > 7.5
        {
            let wp = sim.world_pos(Vec2::new(x, z));
            let scene = if i % 3 == 0 { assets.fern.clone() } else { assets.grass_clump.clone() };
            let sc = if i % 3 == 0 { 0.72 + nf() * 0.45 } else { 0.95 + nf() * 0.65 };
            commands.spawn((
                SceneRoot(scene),
                Transform::from_translation(wp - Vec3::Y * 0.04)
                    .with_rotation(Quat::from_rotation_y(nf() * std::f32::consts::TAU))
                    .with_scale(Vec3::splat(sc)),
                StaticDecorVisual,
            ));
        }
    }

    // Trade socket wooden landmark rings (barrels & lantern markers along the Trade Route)
    for s in &sim.trade_sockets {
        let wp = sim.world_pos(s.pos);
        commands.spawn((
            SceneRoot(assets.barrel_prop.clone()),
            Transform::from_translation(wp + Vec3::new(1.45, 0.0, 1.15)).with_scale(Vec3::splat(0.78)),
            StaticDecorVisual,
        ));
        commands.spawn((
            SceneRoot(assets.lantern_prop.clone()),
            Transform::from_translation(wp + Vec3::new(-1.45, 0.0, 1.15)).with_scale(Vec3::splat(0.95)),
            StaticDecorVisual,
        ));
    }
}

/// Synchronizes all entities in `Simulation` to live Bevy 3D `.glb` SceneRoots with procedural animation!
pub fn sync_world_visuals(
    mut commands: Commands,
    sim: Res<Simulation>,
    assets: Res<ModelAssets>,
    mut sync: ResMut<WorldSyncState>,
    placement: Res<BuildPlacementState>,
    mut tf_q: Query<&mut Transform, Without<Camera3d>>,
    mut vis_q: Query<&mut Visibility>,
    decor_q: Query<Entity, With<StaticDecorVisual>>,
    overlay_q: Query<Entity, With<SelectionOverlayVisual>>,
    cam_q: Query<&Transform, With<Camera3d>>,
    time: Res<Time>,
) {
    // Full reset when map regenerates
    if sync.built_map_version != sim.map_version {
        sync.built_map_version = sim.map_version;
        for (_, e) in sync.unit_entities.drain() { commands.entity(e).despawn(); }
        for (_, e) in sync.building_entities.drain() { commands.entity(e).despawn(); }
        for (_, e) in sync.sails_entities.drain() { commands.entity(e).despawn(); }
        for (_, e) in sync.resource_entities.drain() { commands.entity(e).despawn(); }
        for (_, e) in sync.treasure_entities.drain() { commands.entity(e).despawn(); }
        if let Some(e) = sync.stagecoach_entity.take() { commands.entity(e).despawn(); }
        for e in &decor_q { commands.entity(e).despawn(); }
        spawn_static_decor(&mut commands, &sim, &assets);
    }

    let elapsed = time.elapsed_secs();

    // 1. UNITS
    let active_unit_ids: std::collections::HashSet<u32> = sim.units.iter().map(|u| u.id).collect();
    let stale_units: Vec<u32> = sync.unit_entities.keys().copied().filter(|id| !active_unit_ids.contains(id)).collect();
    for id in stale_units {
        if let Some(e) = sync.unit_entities.remove(&id) {
            commands.entity(e).despawn();
        }
    }

    for u in &sim.units {
        let wp = sim.world_pos(u.pos);
        let visible = u.owner == 0 || sim.status == MatchStatus::Title || sim.is_visible(u.pos);
        // Smooth colonial walking bob / galloping pitch / firing recoil!
        let walk_bob = if u.moving { (u.anim_time * 1.9).sin().abs() * 0.085 } else { 0.0 };
        let stride_roll = if u.moving { (u.anim_time * 1.9).sin() * 0.065 } else { 0.0 };
        let recoil_pitch = if u.recoil_timer > 0.0 { -u.recoil_timer * 0.65 } else { 0.0 };
        let wounded_tilt = if u.state == UnitState::Wounded { 1.35 } else { 0.0 };

        // Units in Blender face -Y -> in glTF they face +Z -> Quat::from_rotation_y(yaw) aligns +Z along (sin(yaw), cos(yaw))!
        let rot = Quat::from_rotation_y(u.yaw)
            * Quat::from_rotation_x(recoil_pitch + wounded_tilt)
            * Quat::from_rotation_z(stride_roll);

        let scale = match u.unit_type {
            UnitType::Falconet => 0.92,
            UnitType::Hussar => 0.88,
            UnitType::GuardianWolf => 0.95,
            _ => 0.84,
        };

        if let Some(&ent) = sync.unit_entities.get(&u.id) {
            if let Ok(mut tf) = tf_q.get_mut(ent) {
                tf.translation = wp + Vec3::Y * walk_bob;
                tf.rotation = rot;
                tf.scale = Vec3::splat(scale);
            }
            if let Ok(mut vis) = vis_q.get_mut(ent) {
                *vis = if visible { Visibility::Inherited } else { Visibility::Hidden };
            }
        } else {
            let civ = if u.owner == 0 || u.owner == 1 {
                Some(sim.players[u.owner as usize].civ)
            } else {
                None
            };
            let ent = commands
                .spawn((
                    SceneRoot(assets.units[u.unit_type.index()].clone()),
                    Transform::from_translation(wp).with_rotation(rot).with_scale(Vec3::splat(scale)),
                    if visible { Visibility::Inherited } else { Visibility::Hidden },
                    UnitVisual { sim_id: u.id },
                    NeedsFactionTint { civ, attempts: 0 },
                ))
                .id();
            sync.unit_entities.insert(u.id, ent);
        }
    }

    // 2. BUILDINGS + SPINNING WINDMILL SAILS
    let active_b_ids: std::collections::HashSet<u32> = sim.buildings.iter().map(|b| b.id).collect();
    let stale_bs: Vec<u32> = sync.building_entities.keys().copied().filter(|id| !active_b_ids.contains(id)).collect();
    for id in stale_bs {
        if let Some(e) = sync.building_entities.remove(&id) { commands.entity(e).despawn(); }
        if let Some(se) = sync.sails_entities.remove(&id) { commands.entity(se).despawn(); }
    }

    for b in &sim.buildings {
        let wp = sim.world_pos(b.pos);
        let visible = b.owner == 0 || sim.status == MatchStatus::Title || {
            let ix = (b.pos.x.round() as isize).clamp(0, MAP_W as isize - 1) as usize;
            let iz = (b.pos.y.round() as isize).clamp(0, MAP_H as isize - 1) as usize;
            sim.fog[Simulation::tile_idx(ix, iz)] >= 1
        };
        let build_scale_y = if b.built { 1.0 } else { 0.25 + 0.75 * b.build_progress };
        let b_scale = match b.btype {
            BuildingType::TownCenter => 1.05,
            BuildingType::Fort => 1.05,
            BuildingType::Outpost => 0.92,
            _ => 0.98,
        };
        let rot = Quat::from_rotation_y(b.yaw);

        if let Some(&ent) = sync.building_entities.get(&b.id) {
            if let Ok(mut tf) = tf_q.get_mut(ent) {
                tf.translation = wp;
                tf.rotation = rot;
                tf.scale = Vec3::new(b_scale, b_scale * build_scale_y, b_scale);
            }
            if let Ok(mut vis) = vis_q.get_mut(ent) {
                *vis = if visible { Visibility::Inherited } else { Visibility::Hidden };
            }
        } else {
            let civ = Some(sim.players[b.owner as usize].civ);
            let ent = commands
                .spawn((
                    SceneRoot(assets.buildings[b.btype.index()].clone()),
                    Transform::from_translation(wp).with_rotation(rot).with_scale(Vec3::new(b_scale, b_scale * build_scale_y, b_scale)),
                    if visible { Visibility::Inherited } else { Visibility::Hidden },
                    BuildingVisual { sim_id: b.id },
                    NeedsFactionTint { civ, attempts: 0 },
                ))
                .id();
            sync.building_entities.insert(b.id, ent);

            if b.btype == BuildingType::Mill {
                let sails_ent = commands
                    .spawn((
                        SceneRoot(assets.mill_sails.clone()),
                        Transform::from_translation(wp + Vec3::Y * 3.5),
                        MillSailsVisual { building_id: b.id },
                    ))
                    .id();
                sync.sails_entities.insert(b.id, sails_ent);
            }
        }

        // Animate spinning Windmill sails smoothly in the golden-hour wind!
        if b.btype == BuildingType::Mill {
            if let Some(&se) = sync.sails_entities.get(&b.id) {
                if let Ok(mut tf) = tf_q.get_mut(se) {
                    let hub_offset = rot * Vec3::new(0.0, 3.50 * b_scale * build_scale_y, 1.15 * b_scale);
                    tf.translation = wp + hub_offset;
                    tf.rotation = rot * Quat::from_rotation_z(elapsed * 0.95);
                    tf.scale = Vec3::splat(if b.built { b_scale } else { 0.01 });
                }
            }
        }
    }

    // 3. RESOURCES (Trees, Gold/Silver Mines, Bison Herds, Berries, Crates)
    let active_r_ids: std::collections::HashSet<u32> = sim.resources.iter().map(|r| r.id).collect();
    let stale_rs: Vec<u32> = sync.resource_entities.keys().copied().filter(|id| !active_r_ids.contains(id)).collect();
    for id in stale_rs {
        if let Some(e) = sync.resource_entities.remove(&id) {
            commands.entity(e).despawn();
        }
    }

    for r in &sim.resources {
        let wp = sim.world_pos(r.pos);
        if let Some(&ent) = sync.resource_entities.get(&r.id) {
            // Subtle wind sway on trees & breathing motion on bison!
            if let Ok(mut tf) = tf_q.get_mut(ent) {
                let frac = (r.amount / r.max_amount).clamp(0.25, 1.0);
                if r.kind == ResourceKind::Tree {
                    let sway = (elapsed * 1.15 + r.pos.x * 0.4 + r.pos.y * 0.3).sin() * 0.022;
                    tf.rotation = Quat::from_rotation_y(r.yaw) * Quat::from_rotation_z(sway);
                    tf.scale = Vec3::splat(r.scale * (0.65 + 0.35 * frac));
                } else if r.kind == ResourceKind::Bison {
                    let graze = (elapsed * 1.4 + r.id as f32).sin() * 0.04;
                    tf.rotation = Quat::from_rotation_y(r.yaw + graze);
                } else {
                    tf.scale = Vec3::splat(r.scale * (0.55 + 0.45 * frac));
                }
            }
        } else {
            let ent = match r.kind {
                ResourceKind::Tree => {
                    let scene = if r.variant % 2 == 0 { assets.trees[0].clone() } else { assets.trees[1].clone() };
                    let sc = if r.variant % 2 == 0 { r.scale * 0.92 } else { r.scale * 1.32 };
                    commands.spawn((
                        SceneRoot(scene),
                        Transform::from_translation(wp).with_rotation(Quat::from_rotation_y(r.yaw)).with_scale(Vec3::splat(sc)),
                        ResourceVisual { sim_id: r.id },
                    )).id()
                }
                ResourceKind::Mine => {
                    commands.spawn((
                        SceneRoot(assets.mine_rocks.clone()),
                        Transform::from_translation(wp - Vec3::Y * 0.08).with_rotation(Quat::from_rotation_y(r.yaw)).with_scale(Vec3::splat(1.05)),
                        ResourceVisual { sim_id: r.id },
                    )).id()
                }
                ResourceKind::Bison => {
                    commands.spawn((
                        SceneRoot(assets.bison.clone()),
                        Transform::from_translation(wp).with_rotation(Quat::from_rotation_y(r.yaw)).with_scale(Vec3::splat(r.scale * 0.78)),
                        ResourceVisual { sim_id: r.id },
                    )).id()
                }
                ResourceKind::Crate => {
                    let scene = if r.variant % 2 == 0 { assets.crate_prop.clone() } else { assets.barrel_prop.clone() };
                    commands.spawn((
                        SceneRoot(scene),
                        Transform::from_translation(wp).with_rotation(Quat::from_rotation_y(r.yaw)).with_scale(Vec3::splat(0.95)),
                        ResourceVisual { sim_id: r.id },
                    )).id()
                }
                ResourceKind::Berries => {
                    // Use real Poly Haven fern cluster instead of a primitive sphere!
                    commands.spawn((
                        SceneRoot(assets.fern.clone()),
                        Transform::from_translation(wp - Vec3::Y * 0.03)
                            .with_rotation(Quat::from_rotation_y(r.yaw))
                            .with_scale(Vec3::splat(1.45)),
                        ResourceVisual { sim_id: r.id },
                    )).id()
                }
            };
            sync.resource_entities.insert(r.id, ent);
        }
    }

    // 4. TREASURES
    for t in &sim.treasures {
        if t.claimed {
            if let Some(e) = sync.treasure_entities.remove(&t.id) {
                commands.entity(e).despawn();
            }
            continue;
        }
        if !sync.treasure_entities.contains_key(&t.id) {
            let wp = sim.world_pos(t.pos);
            let e = commands
                .spawn((
                    SceneRoot(assets.treasure.clone()),
                    Transform::from_translation(wp).with_scale(Vec3::splat(1.1)),
                    TreasureVisual { sim_id: t.id },
                ))
                .id();
            sync.treasure_entities.insert(t.id, e);
        }
    }

    // 5. STAGECOACH ALONG TRADE ROUTE
    let sc_wp = sim.world_pos(sim.stagecoach.pos);
    let sc_rot = Quat::from_rotation_y(sim.stagecoach.yaw);
    if let Some(ent) = sync.stagecoach_entity {
        if let Ok(mut tf) = tf_q.get_mut(ent) {
            tf.translation = sc_wp;
            tf.rotation = sc_rot;
        }
    } else {
        let e = commands
            .spawn((
                SceneRoot(assets.stagecoach.clone()),
                Transform::from_translation(sc_wp).with_rotation(sc_rot).with_scale(Vec3::splat(0.95)),
                StagecoachVisual,
            ))
            .id();
        sync.stagecoach_entity = Some(e);
    }

    // 6. SELECTION RINGS, HP BARS & BUILDING PLACEMENT GHOST
    for e in &overlay_q {
        commands.entity(e).despawn();
    }
    let cam_rot = cam_q.single().map(|t| t.rotation).unwrap_or(Quat::IDENTITY);

    for u in &sim.units {
        if u.owner != 0 && !sim.is_visible(u.pos) {
            continue;
        }
        let wp = sim.world_pos(u.pos);
        if u.selected {
            let r = UNIT_DEFS[u.unit_type.index()].radius * 1.48;
            commands.spawn((
                Mesh3d(assets.sel_ring_mesh.clone()),
                MeshMaterial3d(assets.sel_ring_mat.clone()),
                Transform::from_translation(wp + Vec3::Y * 0.08)
                    .with_rotation(Quat::from_rotation_x(-std::f32::consts::FRAC_PI_2))
                    .with_scale(Vec3::splat(r)),
                SelectionOverlayVisual,
            ));
        }
        if u.selected || u.hp < u.max_hp - 1.0 {
            let frac = (u.hp / u.max_hp).clamp(0.0, 1.0);
            let h_off = if u.unit_type == UnitType::Hussar { 2.35 } else { 1.85 };
            let bar_pos = wp + Vec3::Y * h_off;
            commands.spawn((
                Mesh3d(assets.hp_bar_mesh.clone()),
                MeshMaterial3d(assets.hp_bg_mat.clone()),
                Transform::from_translation(bar_pos).with_rotation(cam_rot).with_scale(Vec3::new(0.85, 0.85, 1.0)),
                SelectionOverlayVisual,
            ));
            let fill_mat = if u.owner == 0 { assets.hp_green_mat.clone() } else { assets.hp_red_mat.clone() };
            let shift = cam_rot * Vec3::new(-0.40 * (1.0 - frac), 0.0, 0.01);
            commands.spawn((
                Mesh3d(assets.hp_bar_mesh.clone()),
                MeshMaterial3d(fill_mat),
                Transform::from_translation(bar_pos + shift).with_rotation(cam_rot).with_scale(Vec3::new(0.80 * frac.max(0.02), 0.65, 1.0)),
                SelectionOverlayVisual,
            ));
        }
    }

    for b in &sim.buildings {
        let wp = sim.world_pos(b.pos);
        let bsize = BUILDING_DEFS[b.btype.index()].size;
        if b.selected {
            commands.spawn((
                Mesh3d(assets.sel_ring_mesh.clone()),
                MeshMaterial3d(assets.sel_ring_mat.clone()),
                Transform::from_translation(wp + Vec3::Y * 0.10)
                    .with_rotation(Quat::from_rotation_x(-std::f32::consts::FRAC_PI_2))
                    .with_scale(Vec3::splat(bsize * 1.18)),
                SelectionOverlayVisual,
            ));
        }
        if b.selected || !b.built || b.hp < b.max_hp - 5.0 {
            let frac = (b.hp / b.max_hp).clamp(0.0, 1.0);
            let bar_pos = wp + Vec3::Y * 4.4;
            commands.spawn((
                Mesh3d(assets.hp_bar_mesh.clone()),
                MeshMaterial3d(assets.hp_bg_mat.clone()),
                Transform::from_translation(bar_pos).with_rotation(cam_rot).with_scale(Vec3::new(2.2, 1.1, 1.0)),
                SelectionOverlayVisual,
            ));
            let fill_mat = if b.owner == 0 { assets.hp_green_mat.clone() } else { assets.hp_red_mat.clone() };
            let shift = cam_rot * Vec3::new(-1.05 * (1.0 - frac), 0.0, 0.01);
            commands.spawn((
                Mesh3d(assets.hp_bar_mesh.clone()),
                MeshMaterial3d(fill_mat),
                Transform::from_translation(bar_pos + shift).with_rotation(cam_rot).with_scale(Vec3::new(2.1 * frac.max(0.02), 0.82, 1.0)),
                SelectionOverlayVisual,
            ));
        }
    }

    // Building placement preview ring
    if let Some(btype) = placement.active {
        let bsize = BUILDING_DEFS[btype.index()].size;
        let wp = sim.world_pos(placement.hover_pos);
        let mat = if placement.valid { assets.ghost_ring_ok_mat.clone() } else { assets.ghost_ring_bad_mat.clone() };
        commands.spawn((
            Mesh3d(assets.sel_ring_mesh.clone()),
            MeshMaterial3d(mat),
            Transform::from_translation(wp + Vec3::Y * 0.14)
                .with_rotation(Quat::from_rotation_x(-std::f32::consts::FRAC_PI_2))
                .with_scale(Vec3::splat(bsize * 1.25)),
            SelectionOverlayVisual,
        ));
    }
}

/// Applies per-civilization PBR coat & banner materials once glTF scenes finish spawning their children!
pub fn apply_faction_tints(
    mut commands: Commands,
    assets: Res<ModelAssets>,
    mut roots: Query<(Entity, &mut NeedsFactionTint)>,
    children_q: Query<&Children>,
    mut mat_q: Query<(&GltfMaterialName, &mut MeshMaterial3d<StandardMaterial>)>,
) {
    for (root_e, mut need) in &mut roots {
        let mut stack = vec![root_e];
        let mut found_any_mesh = false;
        while let Some(e) = stack.pop() {
            if let Ok((gname, mut mat_h)) = mat_q.get_mut(e) {
                found_any_mesh = true;
                if gname.0.starts_with("Mat_Faction") {
                    let replacement = match need.civ {
                        Some(civ) => assets.faction_mats[civ.index()].clone(),
                        None => assets.neutral_mat.clone(),
                    };
                    mat_h.0 = replacement;
                }
            }
            if let Ok(ch) = children_q.get(e) {
                for c in ch.iter() {
                    stack.push(c);
                }
            }
        }
        need.attempts += 1;
        if found_any_mesh || need.attempts > 45 {
            commands.entity(root_e).remove::<NeedsFactionTint>();
        }
    }
}
