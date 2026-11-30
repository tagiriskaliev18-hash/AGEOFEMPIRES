use bevy::asset::RenderAssetUsages;
use bevy::prelude::*;
use bevy::render::render_resource::{Extent3d, TextureDimension, TextureFormat};
use rand::Rng;

use crate::audio::{play_sfx, SoundBank, SoundKind};
use crate::game_data::BuildingType;
use crate::sim::{SimEvent, Simulation};

#[derive(Resource)]
pub struct VfxAssets {
    pub quad_mesh: Handle<Mesh>,
    pub sphere_mesh: Handle<Mesh>,
    pub debris_mesh: Handle<Mesh>,
    pub crater_mesh: Handle<Mesh>,
    pub smoke_tex: Handle<Image>,
    pub flash_tex: Handle<Image>,
    pub cannonball_mat: Handle<StandardMaterial>,
    pub wood_debris_mat: Handle<StandardMaterial>,
    pub stone_debris_mat: Handle<StandardMaterial>,
    pub crater_mat: Handle<StandardMaterial>,
    pub tracer_mat: Handle<StandardMaterial>,
}

#[derive(Component)]
pub struct VfxBillboardParticle {
    pub vel: Vec3,
    pub gravity: f32,
    pub drag: f32,
    pub age: f32,
    pub lifetime: f32,
    pub start_scale: f32,
    pub end_scale: f32,
    pub base_color: LinearRgba,
    pub emissive: LinearRgba,
    pub mat_handle: Handle<StandardMaterial>,
    pub spin: f32,
    pub angle: f32,
}

#[derive(Component)]
pub struct VfxDebris {
    pub vel: Vec3,
    pub ang_vel: Vec3,
    pub age: f32,
    pub lifetime: f32,
}

#[derive(Component)]
pub struct VfxFlashLight {
    pub age: f32,
    pub lifetime: f32,
    pub peak_intensity: f32,
}

#[derive(Component)]
pub struct VfxTracer {
    pub age: f32,
    pub lifetime: f32,
}

#[derive(Component)]
pub struct VfxCrater {
    pub age: f32,
    pub lifetime: f32,
}

#[derive(Component)]
pub struct ActiveCannonballVisual;

#[derive(Resource, Default)]
pub struct AmbientVfxTimer(pub f32);

fn generate_soft_cloud_texture() -> Image {
    let sz = 64u32;
    let mut data = vec![0u8; (sz * sz * 4) as usize];
    let fbm = |x: f32, y: f32| -> f32 {
        let mut v = 0.0;
        v += ((x * 3.1).sin() * (y * 2.9).cos()) * 0.5;
        v += ((x * 6.7 + 1.4).cos() * (y * 6.2 - 0.8).sin()) * 0.28;
        v += ((x * 13.5 - 2.1).sin() * (y * 12.8 + 1.7).cos()) * 0.14;
        v * 0.5 + 0.5
    };
    for py in 0..sz {
        for px in 0..sz {
            let u = (px as f32 + 0.5) / sz as f32 * 2.0 - 1.0;
            let v = (py as f32 + 0.5) / sz as f32 * 2.0 - 1.0;
            let r = (u * u + v * v).sqrt();
            let n = fbm(u * 1.4 + 2.2, v * 1.4 + 3.1);
            // Soft billowy volumetric puff falloff with warm top-lit shading baked subtly
            let edge = (1.0 - (r / (0.86 + n * 0.14)).clamp(0.0, 1.0)).powf(1.85);
            let shade = (0.76 + (-v) * 0.18 + n * 0.14).clamp(0.45, 1.0);
            let a = (edge * (0.68 + n * 0.32)).clamp(0.0, 1.0);
            let o = ((py * sz + px) * 4) as usize;
            let c = (shade * 255.0) as u8;
            data[o] = c;
            data[o + 1] = c;
            data[o + 2] = c;
            data[o + 3] = (a * 255.0) as u8;
        }
    }
    Image::new(
        Extent3d { width: sz, height: sz, depth_or_array_layers: 1 },
        TextureDimension::D2,
        data,
        TextureFormat::Rgba8UnormSrgb,
        RenderAssetUsages::RENDER_WORLD,
    )
}

fn generate_flash_texture() -> Image {
    let sz = 64u32;
    let mut data = vec![0u8; (sz * sz * 4) as usize];
    for py in 0..sz {
        for px in 0..sz {
            let u = (px as f32 + 0.5) / sz as f32 * 2.0 - 1.0;
            let v = (py as f32 + 0.5) / sz as f32 * 2.0 - 1.0;
            let r = (u * u + v * v).sqrt();
            let ang = v.atan2(u);
            let spikes = 0.72 + 0.28 * (ang * 5.0 + 0.4).cos().abs().powf(2.0);
            let glow = (1.0 - (r / spikes).clamp(0.0, 1.0)).powf(3.2);
            let o = ((py * sz + px) * 4) as usize;
            // Premultiplied RGB for AlphaMode::Add so outer edge fades cleanly to pure black (zero disc!)
            data[o] = (255.0 * glow) as u8;
            data[o + 1] = (200.0 * glow.powf(1.25)) as u8;
            data[o + 2] = (95.0 * glow.powf(1.7)) as u8;
            data[o + 3] = (255.0 * glow) as u8;
        }
    }
    Image::new(
        Extent3d { width: sz, height: sz, depth_or_array_layers: 1 },
        TextureDimension::D2,
        data,
        TextureFormat::Rgba8UnormSrgb,
        RenderAssetUsages::RENDER_WORLD,
    )
}

pub fn setup_vfx_assets(
    mut commands: Commands,
    mut meshes: ResMut<Assets<Mesh>>,
    mut images: ResMut<Assets<Image>>,
    mut materials: ResMut<Assets<StandardMaterial>>,
) {
    let smoke_tex = images.add(generate_soft_cloud_texture());
    let flash_tex = images.add(generate_flash_texture());
    let quad_mesh = meshes.add(Rectangle::new(1.0, 1.0));
    let sphere_mesh = meshes.add(Sphere::new(0.14).mesh().uv(12, 8));
    let debris_mesh = meshes.add(Cuboid::new(0.32, 0.08, 0.11));
    let crater_mesh = meshes.add(Circle::new(1.0));

    let cannonball_mat = materials.add(StandardMaterial {
        base_color: Color::srgb(0.09, 0.09, 0.10),
        metallic: 0.92,
        perceptual_roughness: 0.30,
        emissive: LinearRgba::rgb(0.28, 0.08, 0.01),
        ..default()
    });
    let wood_debris_mat = materials.add(StandardMaterial {
        base_color: Color::srgb(0.38, 0.23, 0.12),
        perceptual_roughness: 0.85,
        ..default()
    });
    let stone_debris_mat = materials.add(StandardMaterial {
        base_color: Color::srgb(0.48, 0.45, 0.41),
        perceptual_roughness: 0.90,
        ..default()
    });
    let crater_mat = materials.add(StandardMaterial {
        base_color: Color::srgba(0.09, 0.07, 0.05, 0.72),
        base_color_texture: Some(smoke_tex.clone()),
        alpha_mode: AlphaMode::Blend,
        perceptual_roughness: 0.95,
        unlit: false,
        ..default()
    });
    let tracer_mat = materials.add(StandardMaterial {
        base_color: Color::srgb(1.0, 0.92, 0.65),
        emissive: LinearRgba::rgb(8.0, 5.2, 1.8),
        unlit: true,
        ..default()
    });

    commands.insert_resource(VfxAssets {
        quad_mesh,
        sphere_mesh,
        debris_mesh,
        crater_mesh,
        smoke_tex,
        flash_tex,
        cannonball_mat,
        wood_debris_mat,
        stone_debris_mat,
        crater_mat,
        tracer_mat,
    });
    commands.insert_resource(AmbientVfxTimer::default());
}

fn spawn_puff(
    commands: &mut Commands,
    vfx: &VfxAssets,
    materials: &mut Assets<StandardMaterial>,
    pos: Vec3,
    vel: Vec3,
    start_scale: f32,
    end_scale: f32,
    lifetime: f32,
    color: LinearRgba,
    emissive: LinearRgba,
    use_flash_tex: bool,
    gravity: f32,
    drag: f32,
) {
    let mut rng = rand::thread_rng();
    let tex = if use_flash_tex { vfx.flash_tex.clone() } else { vfx.smoke_tex.clone() };
    let mat = materials.add(StandardMaterial {
        base_color: if use_flash_tex {
            Color::LinearRgba(LinearRgba::new(color.red * 3.2, color.green * 2.6, color.blue * 1.4, color.alpha))
        } else {
            Color::LinearRgba(color)
        },
        base_color_texture: Some(tex),
        emissive: if use_flash_tex { LinearRgba::BLACK } else { emissive },
        alpha_mode: if use_flash_tex { AlphaMode::Add } else { AlphaMode::Blend },
        unlit: use_flash_tex,
        perceptual_roughness: 0.96,
        cull_mode: None,
        ..default()
    });
    commands.spawn((
        Mesh3d(vfx.quad_mesh.clone()),
        MeshMaterial3d(mat.clone()),
        Transform::from_translation(pos).with_scale(Vec3::splat(start_scale)),
        VfxBillboardParticle {
            vel,
            gravity,
            drag,
            age: 0.0,
            lifetime,
            start_scale,
            end_scale,
            base_color: color,
            emissive,
            mat_handle: mat,
            spin: rng.gen_range(-1.4..1.4),
            angle: rng.gen_range(0.0..std::f32::consts::TAU),
        },
    ));
}

pub fn process_sim_events_vfx_audio(
    mut commands: Commands,
    mut sim: ResMut<Simulation>,
    vfx: Res<VfxAssets>,
    mut materials: ResMut<Assets<StandardMaterial>>,
    mut meshes: ResMut<Assets<Mesh>>,
    mut sound_bank: ResMut<SoundBank>,
) {
    let events: Vec<SimEvent> = sim.events.drain(..).collect();
    let mut rng = rand::thread_rng();

    for ev in events {
        match ev {
            SimEvent::MusketVolley { from, to, owner: _, crackshot } => {
                play_sfx(&mut commands, &mut sound_bank, SoundKind::Musket, if crackshot { 0.85 } else { 0.45 });
                let dir = (to - from).normalize_or_zero();
                let muzzle = from + dir * 0.65;

                // Incandescent muzzle flash + short dynamic PointLight lighting nearby coats & grass!
                spawn_puff(
                    &mut commands, &vfx, &mut materials,
                    muzzle, dir * 1.2,
                    if crackshot { 0.72 } else { 0.44 },
                    if crackshot { 1.35 } else { 0.82 },
                    0.11,
                    LinearRgba::new(1.0, 0.86, 0.45, 0.95),
                    LinearRgba::rgb(12.0, 6.2, 1.5),
                    true, 0.0, 4.0,
                );
                commands.spawn((
                    PointLight {
                        color: Color::srgb(1.0, 0.72, 0.32),
                        intensity: if crackshot { 22000.0 } else { 9500.0 },
                        range: 7.5,
                        shadows_enabled: false,
                        ..default()
                    },
                    Transform::from_translation(muzzle + Vec3::Y * 0.2),
                    VfxFlashLight { age: 0.0, lifetime: 0.09, peak_intensity: if crackshot { 22000.0 } else { 9500.0 } },
                ));

                // Expanding billowing colonial black-powder smoke cloud drifting in the breeze!
                let puff_count = if crackshot { 5 } else { 3 };
                for k in 0..puff_count {
                    let spread = Vec3::new(rng.gen_range(-0.4..0.4), rng.gen_range(0.25..0.85), rng.gen_range(-0.4..0.4));
                    let p_vel = dir * (1.8 + k as f32 * 0.6) + spread + Vec3::new(0.65, 0.35, 0.2);
                    spawn_puff(
                        &mut commands, &vfx, &mut materials,
                        muzzle + dir * (k as f32 * 0.16),
                        p_vel,
                        0.42 + k as f32 * 0.08,
                        2.15 + rng.gen_range(0.0..0.7),
                        1.85 + rng.gen_range(0.0..0.8),
                        LinearRgba::new(0.86, 0.84, 0.80, 0.62),
                        LinearRgba::BLACK,
                        false, -0.18, 1.65,
                    );
                }

                // Bright brief tracer streak
                let len = from.distance(to).min(14.0);
                let mid = (muzzle + to) * 0.5;
                let rot = Quat::from_rotation_arc(Vec3::Y, dir.normalize_or_zero());
                let beam = meshes.add(Cylinder::new(if crackshot { 0.032 } else { 0.016 }, len));
                commands.spawn((
                    Mesh3d(beam),
                    MeshMaterial3d(vfx.tracer_mat.clone()),
                    Transform::from_translation(mid).with_rotation(rot),
                    VfxTracer { age: 0.0, lifetime: if crackshot { 0.16 } else { 0.085 } },
                ));
            }
            SimEvent::CannonShot { from, to, owner: _ } => {
                play_sfx(&mut commands, &mut sound_bank, SoundKind::Cannon, 0.88);
                let dir = (to - from).normalize_or_zero();
                let muzzle = from + dir * 0.95;

                // Blazing cannon muzzle fireball + strong orange PointLight!
                spawn_puff(
                    &mut commands, &vfx, &mut materials,
                    muzzle, dir * 2.5,
                    0.95, 2.35, 0.19,
                    LinearRgba::new(1.0, 0.68, 0.25, 0.98),
                    LinearRgba::rgb(18.0, 7.5, 1.6),
                    true, 0.0, 3.0,
                );
                commands.spawn((
                    PointLight {
                        color: Color::srgb(1.0, 0.58, 0.18),
                        intensity: 55000.0,
                        range: 14.0,
                        shadows_enabled: false,
                        ..default()
                    },
                    Transform::from_translation(muzzle + Vec3::Y * 0.4),
                    VfxFlashLight { age: 0.0, lifetime: 0.16, peak_intensity: 55000.0 },
                ));

                // Massive rolling volumetric cannon black-powder cloud!
                for k in 0..8 {
                    let spread = Vec3::new(rng.gen_range(-1.1..1.1), rng.gen_range(0.3..1.3), rng.gen_range(-1.1..1.1));
                    let p_vel = dir * (2.8 + k as f32 * 0.55) + spread + Vec3::new(0.85, 0.45, 0.25);
                    spawn_puff(
                        &mut commands, &vfx, &mut materials,
                        muzzle + dir * (k as f32 * 0.18),
                        p_vel,
                        0.72 + k as f32 * 0.1,
                        3.6 + rng.gen_range(0.0..1.2),
                        2.8 + rng.gen_range(0.0..1.1),
                        LinearRgba::new(0.82, 0.80, 0.77, 0.72),
                        LinearRgba::BLACK,
                        false, -0.22, 1.35,
                    );
                }
            }
            SimEvent::CannonImpact { pos, splash, in_water } => {
                play_sfx(&mut commands, &mut sound_bank, SoundKind::Impact, 0.78);
                if in_water {
                    // Tall foaming white water geyser splash!
                    for _ in 0..10 {
                        let v = Vec3::new(rng.gen_range(-2.2..2.2), rng.gen_range(3.5..7.2), rng.gen_range(-2.2..2.2));
                        spawn_puff(
                            &mut commands, &vfx, &mut materials,
                            pos + Vec3::Y * 0.2, v,
                            0.55, 2.2, 1.15,
                            LinearRgba::new(0.88, 0.94, 0.98, 0.75),
                            LinearRgba::BLACK,
                            false, 9.5, 0.5,
                        );
                    }
                } else {
                    // Fiery blast core + dark dirt & smoke eruption + scorch crater + flying timber/stone debris!
                    spawn_puff(
                        &mut commands, &vfx, &mut materials,
                        pos + Vec3::Y * 0.35, Vec3::Y * 1.4,
                        0.85, 2.8 + splash * 0.3, 0.28,
                        LinearRgba::new(1.0, 0.58, 0.16, 0.95),
                        LinearRgba::rgb(14.0, 4.8, 0.9),
                        true, 0.0, 2.5,
                    );
                    commands.spawn((
                        PointLight {
                            color: Color::srgb(1.0, 0.52, 0.15),
                            intensity: 42000.0,
                            range: 12.0,
                            shadows_enabled: false,
                            ..default()
                        },
                        Transform::from_translation(pos + Vec3::Y * 0.9),
                        VfxFlashLight { age: 0.0, lifetime: 0.22, peak_intensity: 42000.0 },
                    ));
                    for _ in 0..9 {
                        let v = Vec3::new(rng.gen_range(-2.6..2.6), rng.gen_range(1.6..4.8), rng.gen_range(-2.6..2.6));
                        spawn_puff(
                            &mut commands, &vfx, &mut materials,
                            pos + Vec3::Y * 0.25, v,
                            0.75, 3.2, 2.2 + rng.gen_range(0.0..0.9),
                            LinearRgba::new(0.32, 0.27, 0.22, 0.76),
                            LinearRgba::BLACK,
                            false, 1.2, 1.4,
                        );
                    }
                    // Physics flying timber/masonry chunks
                    for k in 0..8 {
                        let mat = if k % 2 == 0 { vfx.wood_debris_mat.clone() } else { vfx.stone_debris_mat.clone() };
                        commands.spawn((
                            Mesh3d(vfx.debris_mesh.clone()),
                            MeshMaterial3d(mat),
                            Transform::from_translation(pos + Vec3::Y * 0.4).with_scale(Vec3::splat(rng.gen_range(0.7..1.45))),
                            VfxDebris {
                                vel: Vec3::new(rng.gen_range(-4.5..4.5), rng.gen_range(4.5..8.5), rng.gen_range(-4.5..4.5)),
                                ang_vel: Vec3::new(rng.gen_range(-9.0..9.0), rng.gen_range(-9.0..9.0), rng.gen_range(-9.0..9.0)),
                                age: 0.0,
                                lifetime: 1.9,
                            },
                        ));
                    }
                    // Scorch crater decal
                    commands.spawn((
                        Mesh3d(vfx.crater_mesh.clone()),
                        MeshMaterial3d(vfx.crater_mat.clone()),
                        Transform::from_translation(pos + Vec3::Y * 0.07)
                            .with_rotation(Quat::from_rotation_x(-std::f32::consts::FRAC_PI_2))
                            .with_scale(Vec3::splat(1.15 + splash * 0.28)),
                        VfxCrater { age: 0.0, lifetime: 26.0 },
                    ));
                }
            }
            SimEvent::MeleeHit { pos } => {
                play_sfx(&mut commands, &mut sound_bank, SoundKind::Melee, 0.38);
                // Crisp steel clash spark
                spawn_puff(
                    &mut commands, &vfx, &mut materials,
                    pos, Vec3::Y * 0.9,
                    0.22, 0.55, 0.14,
                    LinearRgba::new(1.0, 0.92, 0.62, 0.9),
                    LinearRgba::rgb(9.0, 6.5, 2.2),
                    true, 0.0, 4.0,
                );
            }
            SimEvent::BuildingHit { pos } => {
                for _ in 0..3 {
                    commands.spawn((
                        Mesh3d(vfx.debris_mesh.clone()),
                        MeshMaterial3d(vfx.wood_debris_mat.clone()),
                        Transform::from_translation(pos).with_scale(Vec3::splat(0.8)),
                        VfxDebris {
                            vel: Vec3::new(rng.gen_range(-2.6..2.6), rng.gen_range(2.5..5.2), rng.gen_range(-2.6..2.6)),
                            ang_vel: Vec3::new(rng.gen_range(-8.0..8.0), rng.gen_range(-8.0..8.0), rng.gen_range(-8.0..8.0)),
                            age: 0.0,
                            lifetime: 1.3,
                        },
                    ));
                }
            }
            SimEvent::BuildingCollapsed { pos, size } => {
                play_sfx(&mut commands, &mut sound_bank, SoundKind::Collapse, 0.92);
                for _ in 0..16 {
                    let off = Vec3::new(rng.gen_range(-size..size), rng.gen_range(0.2..2.2), rng.gen_range(-size..size));
                    spawn_puff(
                        &mut commands, &vfx, &mut materials,
                        pos + off,
                        Vec3::new(rng.gen_range(-1.8..1.8), rng.gen_range(1.2..3.6), rng.gen_range(-1.8..1.8)),
                        1.1, 4.2, 3.0 + rng.gen_range(0.0..1.2),
                        LinearRgba::new(0.28, 0.24, 0.20, 0.78),
                        LinearRgba::BLACK,
                        false, -0.3, 1.1,
                    );
                }
                for k in 0..16 {
                    let mat = if k % 2 == 0 { vfx.wood_debris_mat.clone() } else { vfx.stone_debris_mat.clone() };
                    commands.spawn((
                        Mesh3d(vfx.debris_mesh.clone()),
                        MeshMaterial3d(mat),
                        Transform::from_translation(pos + Vec3::Y * 1.2).with_scale(Vec3::splat(rng.gen_range(0.9..1.8))),
                        VfxDebris {
                            vel: Vec3::new(rng.gen_range(-5.5..5.5), rng.gen_range(4.0..9.0), rng.gen_range(-5.5..5.5)),
                            ang_vel: Vec3::new(rng.gen_range(-10.0..10.0), rng.gen_range(-10.0..10.0), rng.gen_range(-10.0..10.0)),
                            age: 0.0,
                            lifetime: 2.3,
                        },
                    ));
                }
            }
            SimEvent::AgeUp { owner, .. } if owner == 0 => {
                play_sfx(&mut commands, &mut sound_bank, SoundKind::AgeUp, 0.85);
            }
            SimEvent::ShipmentArrived { owner, .. } if owner == 0 => {
                play_sfx(&mut commands, &mut sound_bank, SoundKind::Shipment, 0.82);
            }
            SimEvent::TreasureClaimed { pos, owner, .. } => {
                if owner == 0 {
                    play_sfx(&mut commands, &mut sound_bank, SoundKind::Treasure, 0.78);
                }
                for _ in 0..8 {
                    spawn_puff(
                        &mut commands, &vfx, &mut materials,
                        pos + Vec3::Y * 0.5,
                        Vec3::new(rng.gen_range(-1.4..1.4), rng.gen_range(1.6..3.6), rng.gen_range(-1.4..1.4)),
                        0.32, 0.75, 0.9,
                        LinearRgba::new(1.0, 0.84, 0.30, 0.9),
                        LinearRgba::rgb(8.0, 5.5, 1.0),
                        true, 0.8, 1.5,
                    );
                }
            }
            SimEvent::UnitTrained { owner } if owner == 0 => {
                play_sfx(&mut commands, &mut sound_bank, SoundKind::Train, 0.52);
            }
            SimEvent::BuildingPlaced { owner } if owner == 0 => {
                play_sfx(&mut commands, &mut sound_bank, SoundKind::Build, 0.65);
            }
            SimEvent::Toast { is_alert, .. } if is_alert => {
                play_sfx(&mut commands, &mut sound_bank, SoundKind::Error, 0.45);
            }
            _ => {}
        }
    }
}

pub fn update_ambient_and_projectile_vfx(
    mut commands: Commands,
    sim: Res<Simulation>,
    vfx: Res<VfxAssets>,
    mut materials: ResMut<Assets<StandardMaterial>>,
    mut timer: ResMut<AmbientVfxTimer>,
    old_balls: Query<Entity, With<ActiveCannonballVisual>>,
    time: Res<Time>,
) {
    let dt = time.delta_secs();
    timer.0 += dt;

    // Render active parabolic cannonballs + white smoke trails
    for e in &old_balls {
        commands.entity(e).despawn();
    }
    let mut rng = rand::thread_rng();
    for p in &sim.projectiles {
        let u = (p.elapsed / p.duration).clamp(0.0, 1.0);
        let mut pos = p.from.lerp(p.to, u);
        pos.y += 4.0 * p.arc_height * u * (1.0 - u);
        commands.spawn((
            Mesh3d(vfx.sphere_mesh.clone()),
            MeshMaterial3d(vfx.cannonball_mat.clone()),
            Transform::from_translation(pos).with_scale(Vec3::splat(if p.is_cannon { 1.15 } else { 0.6 })),
            ActiveCannonballVisual,
        ));
        if p.is_cannon && rng.gen_bool(0.55) {
            spawn_puff(
                &mut commands, &vfx, &mut materials,
                pos, Vec3::new(0.3, 0.35, 0.1),
                0.28, 1.25, 0.72,
                LinearRgba::new(0.84, 0.82, 0.79, 0.48),
                LinearRgba::BLACK,
                false, -0.1, 1.8,
            );
        }
    }

    // Periodic ambient chimney smoke & damaged-building roaring fire/smoke columns!
    if timer.0 >= 0.24 {
        timer.0 = 0.0;
        for b in &sim.buildings {
            if !b.built {
                continue;
            }
            let wp = sim.world_pos(b.pos);
            let hp_frac = b.hp / b.max_hp;
            if hp_frac < 0.65 {
                // Dark battle smoke column
                spawn_puff(
                    &mut commands, &vfx, &mut materials,
                    wp + Vec3::new(rng.gen_range(-0.6..0.6), 2.1, rng.gen_range(-0.6..0.6)),
                    Vec3::new(0.65, 1.45, 0.25),
                    0.65, 2.8, 2.4,
                    LinearRgba::new(0.16, 0.15, 0.14, 0.68),
                    LinearRgba::BLACK,
                    false, -0.15, 0.8,
                );
                // Flickering golden fire plume!
                spawn_puff(
                    &mut commands, &vfx, &mut materials,
                    wp + Vec3::new(rng.gen_range(-0.55..0.55), 1.65, rng.gen_range(-0.55..0.55)),
                    Vec3::new(0.2, 1.5, 0.1),
                    0.55, 1.25, 0.62,
                    LinearRgba::new(1.0, 0.46, 0.10, 0.88),
                    LinearRgba::rgb(9.5, 3.4, 0.4),
                    true, -0.4, 1.2,
                );
            } else if matches!(b.btype, BuildingType::TownCenter | BuildingType::House | BuildingType::Foundry) && rng.gen_bool(0.35) {
                // Cozy hearth / blast furnace chimney smoke
                let h = if b.btype == BuildingType::Foundry { 4.8 } else if b.btype == BuildingType::TownCenter { 4.2 } else { 3.5 };
                let dark = if b.btype == BuildingType::Foundry { 0.35 } else { 0.86 };
                spawn_puff(
                    &mut commands, &vfx, &mut materials,
                    wp + Vec3::new(0.75, h, 0.45),
                    Vec3::new(0.55, 0.85, 0.22),
                    0.35, 1.85, 3.0,
                    LinearRgba::new(dark, dark, dark * 0.96, 0.34),
                    LinearRgba::BLACK,
                    false, -0.05, 0.6,
                );
            }
        }
    }
}

pub fn tick_vfx_particles(
    mut commands: Commands,
    mut materials: ResMut<Assets<StandardMaterial>>,
    mut puffs: Query<(Entity, &mut Transform, &mut VfxBillboardParticle)>,
    mut debris_q: Query<(Entity, &mut Transform, &mut VfxDebris), Without<VfxBillboardParticle>>,
    mut lights_q: Query<(Entity, &mut PointLight, &mut VfxFlashLight)>,
    mut tracers_q: Query<(Entity, &mut VfxTracer)>,
    mut craters_q: Query<(Entity, &mut VfxCrater)>,
    cam_q: Query<&Transform, (With<Camera3d>, Without<VfxBillboardParticle>, Without<VfxDebris>)>,
    sim: Res<Simulation>,
    time: Res<Time>,
) {
    let dt = time.delta_secs();
    let cam_rot = cam_q.single().map(|t| t.rotation).unwrap_or(Quat::IDENTITY);

    for (e, mut tf, mut p) in &mut puffs {
        p.age += dt;
        if p.age >= p.lifetime {
            commands.entity(e).despawn();
            continue;
        }
        let u = p.age / p.lifetime;
        p.vel.y -= p.gravity * dt;
        let damp = (1.0 - p.drag * dt).max(0.2);
        p.vel *= damp;
        tf.translation += p.vel * dt;
        p.angle += p.spin * dt;
        // Billboard facing camera with gentle spin
        tf.rotation = cam_rot * Quat::from_rotation_z(p.angle);
        let sc = p.start_scale + (p.end_scale - p.start_scale) * u.powf(0.65);
        tf.scale = Vec3::splat(sc);

        if let Some(m) = materials.get_mut(&p.mat_handle) {
            // Smooth fade-in then graceful alpha dissolve
            let fade = if u < 0.12 { u / 0.12 } else { (1.0 - (u - 0.12) / 0.88).powf(1.35) };
            let mut c = p.base_color;
            c.alpha = p.base_color.alpha * fade;
            m.base_color = Color::LinearRgba(c);
            m.emissive = p.emissive * fade;
        }
    }

    for (e, mut tf, mut d) in &mut debris_q {
        d.age += dt;
        if d.age >= d.lifetime {
            commands.entity(e).despawn();
            continue;
        }
        d.vel.y -= 14.5 * dt;
        tf.translation += d.vel * dt;
        tf.rotate_x(d.ang_vel.x * dt);
        tf.rotate_y(d.ang_vel.y * dt);
        tf.rotate_z(d.ang_vel.z * dt);
        let ground = sim.sample_height(tf.translation.x, tf.translation.z) + 0.06;
        if tf.translation.y < ground {
            tf.translation.y = ground;
            d.vel.y = -d.vel.y * 0.32;
            d.vel.x *= 0.65;
            d.vel.z *= 0.65;
            d.ang_vel *= 0.6;
        }
    }

    for (e, mut light, mut fl) in &mut lights_q {
        fl.age += dt;
        if fl.age >= fl.lifetime {
            commands.entity(e).despawn();
        } else {
            let fade = 1.0 - (fl.age / fl.lifetime);
            light.intensity = fl.peak_intensity * fade * fade;
        }
    }

    for (e, mut tr) in &mut tracers_q {
        tr.age += dt;
        if tr.age >= tr.lifetime {
            commands.entity(e).despawn();
        }
    }

    for (e, mut cr) in &mut craters_q {
        cr.age += dt;
        if cr.age >= cr.lifetime {
            commands.entity(e).despawn();
        }
    }
}
