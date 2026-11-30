#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod audio;
mod camera;
mod game_data;
mod hud;
mod sim;
mod terrain;
mod vfx;
mod water;
mod world_render;

use bevy::app::AppExit;
use bevy::pbr::DirectionalLightShadowMap;
use bevy::prelude::*;
use bevy::render::view::screenshot::{save_to_disk, Screenshot};
use bevy::window::{PresentMode, WindowMode};

use audio::{init_sound_bank, tick_sound_cooldowns};
use camera::{handle_rts_world_input, update_rts_camera, RtsCameraState};
use hud::{handle_hud_interactions, refresh_hud_display, setup_hud};
use sim::Simulation;
use terrain::{setup_terrain, update_terrain_and_fog, TerrainMaterial};
use vfx::{process_sim_events_vfx_audio, setup_vfx_assets, tick_vfx_particles, update_ambient_and_projectile_vfx};
use water::{setup_water, update_water, WaterMaterial};
use world_render::{apply_faction_tints, setup_world_and_assets, sync_world_visuals};

#[derive(Resource)]
struct ShowcaseCaptureState {
    enabled: bool,
    out_dir: String,
    frame: u32,
    stage: u32,
}

fn tick_simulation_system(mut sim: ResMut<Simulation>, time: Res<Time>) {
    sim.tick(time.delta_secs());
}

fn showcase_capture_system(
    mut commands: Commands,
    mut cap: ResMut<ShowcaseCaptureState>,
    mut sim: ResMut<Simulation>,
    mut cam: ResMut<RtsCameraState>,
    mut exit: EventWriter<AppExit>,
) {
    if !cap.enabled {
        return;
    }
    cap.frame += 1;

    // Wait a few frames for all glTF models, textures, and PBR shaders to stream onto GPU
    match cap.stage {
        0 => {
            if cap.frame == 1 {
                sim.setup_showcase_battle();
                // Shot 1: Hero Colonial Town Close-Up (Town Center, Mill, House, Barracks, Trees, Units)
                cam.camera_override = Some((
                    Vec3::new(26.5, 11.2, 77.5),
                    Vec3::new(17.5, 1.5, 65.5),
                ));
            }
            if cap.frame == 125 {
                let path = format!("{}/shot1_colonial_town.png", cap.out_dir);
                commands.spawn(Screenshot::primary_window()).observe(save_to_disk(path));
                cap.stage = 1;
                cap.frame = 0;
            }
        }
        1 => {
            if cap.frame == 5 {
                // Shot 2: Active Black-Powder Battle at the River Ford (Musketeers, Hussars, Falconet Cannon, Smoke, Water!)
                cam.camera_override = Some((
                    Vec3::new(34.0, 10.5, 55.5),
                    Vec3::new(42.5, 1.0, 42.0),
                ));
            }
            if cap.frame == 55 {
                let path = format!("{}/shot2_battle_ford.png", cap.out_dir);
                commands.spawn(Screenshot::primary_window()).observe(save_to_disk(path));
                cap.stage = 2;
                cap.frame = 0;
            }
        }
        2 => {
            if cap.frame == 5 {
                // Shot 3: Ultra-Close Hero Inspection (Falconet Photogrammetry Cannon, Musketeers, Hussars, Star Fort!)
                cam.camera_override = Some((
                    Vec3::new(38.5, 4.6, 54.5),
                    Vec3::new(35.8, 1.0, 48.2),
                ));
            }
            if cap.frame == 40 {
                let path = format!("{}/shot3_closeup_units_cannon.png", cap.out_dir);
                commands.spawn(Screenshot::primary_window()).observe(save_to_disk(path));
                cap.stage = 3;
                cap.frame = 0;
            }
        }
        3 => {
            if cap.frame == 5 {
                // Shot 4: River, Cliffs, Windmill & Valley Panorama
                cam.camera_override = Some((
                    Vec3::new(24.0, 16.5, 58.0),
                    Vec3::new(43.0, 0.5, 40.0),
                ));
            }
            if cap.frame == 35 {
                let path = format!("{}/shot4_valley_panorama.png", cap.out_dir);
                commands.spawn(Screenshot::primary_window()).observe(save_to_disk(path));
                cap.stage = 4;
                cap.frame = 0;
            }
        }
        _ => {
            if cap.frame >= 18 {
                exit.write(AppExit::Success);
            }
        }
    }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let capture_dir = args
        .windows(2)
        .find(|w| w[0] == "--capture-showcase")
        .map(|w| w[1].clone());

    let asset_path = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.join("assets")))
        .filter(|p| p.exists())
        .or_else(|| {
            std::env::current_dir()
                .ok()
                .map(|d| d.join("assets"))
                .filter(|p| p.exists())
        })
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_else(|| "assets".into());

    let mut app = App::new();
    app.insert_resource(DirectionalLightShadowMap { size: 4096 })
        .insert_resource(Simulation::default())
        .insert_resource(RtsCameraState::default())
        .insert_resource(ShowcaseCaptureState {
            enabled: capture_dir.is_some(),
            out_dir: capture_dir.unwrap_or_default(),
            frame: 0,
            stage: 0,
        })
        .add_plugins(
            DefaultPlugins
                .set(WindowPlugin {
                    primary_window: Some(Window {
                        title: "Age of Empires III: Remastered — Rust PBR Edition".into(),
                        resolution: (1600.0_f32, 960.0_f32).into(),
                        present_mode: PresentMode::AutoVsync,
                        mode: WindowMode::Windowed,
                        ..default()
                    }),
                    ..default()
                })
                .set(AssetPlugin {
                    file_path: asset_path,
                    ..default()
                }),
        )
        .add_plugins((
            MaterialPlugin::<TerrainMaterial>::default(),
            MaterialPlugin::<WaterMaterial>::default(),
        ))
        .add_systems(
            Startup,
            (
                init_sound_bank,
                setup_world_and_assets,
                setup_vfx_assets,
                setup_terrain,
                setup_water.after(setup_terrain),
                setup_hud,
            ),
        )
        .add_systems(
            Update,
            (
                tick_sound_cooldowns,
                handle_rts_world_input,
                update_rts_camera,
                tick_simulation_system,
                update_terrain_and_fog.after(tick_simulation_system),
                update_water.after(update_rts_camera),
                sync_world_visuals.after(tick_simulation_system),
                apply_faction_tints.after(sync_world_visuals),
                handle_hud_interactions.after(tick_simulation_system),
                refresh_hud_display.after(handle_hud_interactions),
                process_sim_events_vfx_audio.after(handle_hud_interactions),
                update_ambient_and_projectile_vfx.after(process_sim_events_vfx_audio),
                tick_vfx_particles.after(update_ambient_and_projectile_vfx),
                showcase_capture_system.after(tick_vfx_particles),
            ),
        )
        .run();
}
