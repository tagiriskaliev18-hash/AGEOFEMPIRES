use bevy::input::mouse::{MouseMotion, MouseWheel};
use bevy::prelude::*;
use bevy::window::PrimaryWindow;

use crate::audio::{play_sfx, SoundBank, SoundKind};
use crate::game_data::*;
use crate::sim::{MatchStatus, Simulation, UnitState};
use crate::world_render::BuildPlacementState;

#[derive(Resource)]
pub struct RtsCameraState {
    pub focus: Vec2,
    pub target_focus: Vec2,
    pub yaw: f32,
    pub target_yaw: f32,
    pub zoom: f32,
    pub target_zoom: f32,
    pub drag_select_start: Option<Vec2>,
    pub drag_select_cur: Option<Vec2>,
    pub attack_move_mode: bool,
    pub crackshot_mode: bool,
    pub control_groups: [Vec<u32>; 6],
    pub idle_settler_idx: usize,
    pub last_click_time: f32,
    pub last_click_unit: Option<u32>,
    pub camera_override: Option<(Vec3, Vec3)>, // For automated showcase capture
}

impl Default for RtsCameraState {
    fn default() -> Self {
        Self {
            focus: Vec2::new(19.0, 64.0),
            target_focus: Vec2::new(19.0, 64.0),
            yaw: 0.45,
            target_yaw: 0.45,
            zoom: 1.0,
            target_zoom: 1.0,
            drag_select_start: None,
            drag_select_cur: None,
            attack_move_mode: false,
            crackshot_mode: false,
            control_groups: Default::default(),
            idle_settler_idx: 0,
            last_click_time: -10.0,
            last_click_unit: None,
            camera_override: None,
        }
    }
}

pub fn screen_to_ground(
    cursor: Vec2,
    camera: &Camera,
    cam_tf: &GlobalTransform,
    sim: &Simulation,
) -> Option<Vec2> {
    let ray = camera.viewport_to_world(cam_tf, cursor).ok()?;
    if ray.direction.y.abs() < 1e-4 {
        return None;
    }
    // Plane intersect at approximate height then 2 refinement iterations on actual heightfield
    let mut plane_y = 0.55;
    let mut hit = Vec2::ZERO;
    for _ in 0..3 {
        let t = (plane_y - ray.origin.y) / ray.direction.y;
        if t <= 0.0 {
            return None;
        }
        let p = ray.origin + *ray.direction * t;
        hit = Vec2::new(p.x, p.z);
        plane_y = sim.sample_height(hit.x, hit.y).max(sim.water_level);
    }
    Some(hit)
}

pub fn update_rts_camera(
    mut cam_state: ResMut<RtsCameraState>,
    sim: Res<Simulation>,
    keys: Res<ButtonInput<KeyCode>>,
    mouse_buttons: Res<ButtonInput<MouseButton>>,
    mut wheel_ev: EventReader<MouseWheel>,
    mut motion_ev: EventReader<MouseMotion>,
    mut cam_q: Query<&mut Transform, With<Camera3d>>,
    time: Res<Time>,
) {
    let Ok(mut cam_tf) = cam_q.single_mut() else {
        return;
    };
    let dt = time.delta_secs().min(0.05);

    if let Some((eye, look)) = cam_state.camera_override {
        cam_tf.translation = eye;
        cam_tf.look_at(look, Vec3::Y);
        return;
    }

    if sim.status == MatchStatus::Title {
        // Cinematic slow sweeping orbit over the sunlit golden-hour New World frontier valley!
        let t = time.elapsed_secs() * 0.085;
        let center = Vec3::new(34.0, 0.8, 52.0);
        let eye = center + Vec3::new(t.cos() * 24.0, 15.5 + (t * 1.4).sin() * 1.5, t.sin() * 24.0);
        cam_tf.translation = eye;
        cam_tf.look_at(center, Vec3::Y);
        return;
    }

    // Keyboard camera pan (Arrows or I/J/K/L)
    let mut pan = Vec2::ZERO;
    if keys.pressed(KeyCode::ArrowUp) || keys.pressed(KeyCode::KeyI) { pan.y -= 1.0; }
    if keys.pressed(KeyCode::ArrowDown) || keys.pressed(KeyCode::KeyK) { pan.y += 1.0; }
    if keys.pressed(KeyCode::ArrowLeft) || keys.pressed(KeyCode::KeyJ) { pan.x -= 1.0; }
    if keys.pressed(KeyCode::ArrowRight) || keys.pressed(KeyCode::KeyL) { pan.x += 1.0; }

    let fwd = Vec2::new(-cam_state.yaw.sin(), -cam_state.yaw.cos());
    let right = Vec2::new(cam_state.yaw.cos(), -cam_state.yaw.sin());
    if pan.length_squared() > 0.0 {
        let speed = 26.0 * cam_state.zoom;
        cam_state.target_focus += (right * pan.x - fwd * pan.y).normalize() * speed * dt;
    }

    // Orbit rotation (Z / X or Alt+RMB drag)
    if keys.pressed(KeyCode::KeyZ) { cam_state.target_yaw -= 1.45 * dt; }
    if keys.pressed(KeyCode::KeyX) { cam_state.target_yaw += 1.45 * dt; }

    let alt = keys.pressed(KeyCode::AltLeft) || keys.pressed(KeyCode::AltRight);
    let mut drag_delta = Vec2::ZERO;
    for ev in motion_ev.read() {
        drag_delta += ev.delta;
    }
    if mouse_buttons.pressed(MouseButton::Middle) {
        let pan_sens = 0.048 * cam_state.zoom;
        cam_state.target_focus -= (right * drag_delta.x - fwd * drag_delta.y) * pan_sens;
    } else if alt && mouse_buttons.pressed(MouseButton::Right) {
        cam_state.target_yaw += drag_delta.x * 0.006;
    }

    // Mouse wheel 3D zoom
    for ev in wheel_ev.read() {
        cam_state.target_zoom = (cam_state.target_zoom * (1.0 - ev.y * 0.11)).clamp(0.42, 1.95);
    }

    cam_state.target_focus.x = cam_state.target_focus.x.clamp(5.0, MAP_W as f32 - 5.0);
    cam_state.target_focus.y = cam_state.target_focus.y.clamp(5.0, MAP_H as f32 - 5.0);

    // Smooth critically damped spring interpolation (cinematic camera feel!)
    let alpha = 1.0 - (-12.0 * dt).exp();
    cam_state.focus = cam_state.focus.lerp(cam_state.target_focus, alpha);
    cam_state.yaw += (cam_state.target_yaw - cam_state.yaw) * alpha;
    cam_state.zoom += (cam_state.target_zoom - cam_state.zoom) * alpha;

    let ground_y = sim.sample_height(cam_state.focus.x, cam_state.focus.y).max(sim.water_level);
    let dist = 19.5 * cam_state.zoom;
    let height = 14.5 * cam_state.zoom.powf(0.92);
    let look = Vec3::new(cam_state.focus.x, ground_y + 0.5, cam_state.focus.y);
    let eye = look + Vec3::new(cam_state.yaw.sin() * dist, height, cam_state.yaw.cos() * dist);
    cam_tf.translation = eye;
    cam_tf.look_at(look, Vec3::Y);
}

pub fn handle_rts_world_input(
    mut commands: Commands,
    mut sim: ResMut<Simulation>,
    mut cam_state: ResMut<RtsCameraState>,
    mut placement: ResMut<BuildPlacementState>,
    mut sound_bank: ResMut<SoundBank>,
    mouse_buttons: Res<ButtonInput<MouseButton>>,
    keys: Res<ButtonInput<KeyCode>>,
    win_q: Query<&Window, With<PrimaryWindow>>,
    cam_q: Query<(&Camera, &GlobalTransform), With<Camera3d>>,
    ui_interact_q: Query<&Interaction, With<Button>>,
    time: Res<Time>,
) {
    if sim.status != MatchStatus::Playing {
        return;
    }

    // Hotkeys
    let ctrl = keys.pressed(KeyCode::ControlLeft) || keys.pressed(KeyCode::ControlRight);
    let alt = keys.pressed(KeyCode::AltLeft) || keys.pressed(KeyCode::AltRight);

    if keys.just_pressed(KeyCode::Escape) {
        placement.active = None;
        cam_state.attack_move_mode = false;
        cam_state.crackshot_mode = false;
    }
    if keys.just_pressed(KeyCode::Space) {
        if let Some(tc) = sim.buildings.iter().find(|b| b.owner == 0 && b.btype == BuildingType::TownCenter) {
            cam_state.target_focus = tc.pos;
        }
    }
    if keys.just_pressed(KeyCode::KeyE) {
        if let Some(exp) = sim.units.iter().find(|u| u.owner == 0 && u.unit_type == UnitType::Explorer) {
            let eid = exp.id;
            let epos = exp.pos;
            for u in &mut sim.units { u.selected = u.id == eid; }
            for b in &mut sim.buildings { b.selected = false; }
            cam_state.target_focus = epos;
        }
    }
    if keys.just_pressed(KeyCode::Period) {
        let idle: Vec<(u32, Vec2)> = sim.units.iter()
            .filter(|u| u.owner == 0 && u.unit_type == UnitType::Settler && u.state == UnitState::Idle)
            .map(|u| (u.id, u.pos))
            .collect();
        if !idle.is_empty() {
            let idx = cam_state.idle_settler_idx % idle.len();
            cam_state.idle_settler_idx += 1;
            let (sid, spos) = idle[idx];
            for u in &mut sim.units { u.selected = u.id == sid; }
            for b in &mut sim.buildings { b.selected = false; }
            cam_state.target_focus = spos;
        }
    }
    if keys.just_pressed(KeyCode::KeyA) && placement.active.is_none() {
        cam_state.attack_move_mode = true;
    }
    if keys.just_pressed(KeyCode::KeyC) {
        cam_state.crackshot_mode = true;
    }

    // Control groups Ctrl+1..5 / 1..5
    let digit_keys = [
        (KeyCode::Digit1, 1), (KeyCode::Digit2, 2), (KeyCode::Digit3, 3),
        (KeyCode::Digit4, 4), (KeyCode::Digit5, 5),
    ];
    for (kc, g) in digit_keys {
        if keys.just_pressed(kc) {
            if ctrl {
                cam_state.control_groups[g] = sim.units.iter().filter(|u| u.owner == 0 && u.selected).map(|u| u.id).collect();
            } else if !cam_state.control_groups[g].is_empty() {
                let grp = cam_state.control_groups[g].clone();
                let mut sum = Vec2::ZERO;
                let mut n = 0;
                for u in &mut sim.units {
                    u.selected = grp.contains(&u.id);
                    if u.selected { sum += u.pos; n += 1; }
                }
                for b in &mut sim.buildings { b.selected = false; }
                if n > 0 { cam_state.target_focus = sum / n as f32; }
            }
        }
    }

    // Ignore world mouse clicks when hovering/pressing any HUD button
    let ui_busy = ui_interact_q.iter().any(|i| *i != Interaction::None);
    let Ok(win) = win_q.single() else { return; };
    let Some(cursor) = win.cursor_position() else { return; };
    let Ok((camera, cam_tf)) = cam_q.single() else { return; };

    // Prevent clicks on top bar (y < 52) or bottom HUD band (y > height - 185) from leaking to 3D world
    let in_hud_band = cursor.y < 52.0 || cursor.y > (win.height() - 188.0);
    if ui_busy || in_hud_band {
        return;
    }

    let ground_opt = screen_to_ground(cursor, camera, cam_tf, &sim);

    // Update building placement preview hover
    if let Some(btype) = placement.active {
        if let Some(gp) = ground_opt {
            let (valid, _, snapped) = sim.can_place_building(0, btype, gp);
            placement.hover_pos = snapped;
            placement.valid = valid;
        }
        if mouse_buttons.just_pressed(MouseButton::Left) {
            if let Some(gp) = ground_opt {
                if sim.place_building(0, btype, gp).is_some() {
                    placement.active = None;
                }
            }
            return;
        }
        if mouse_buttons.just_pressed(MouseButton::Right) {
            placement.active = None;
            return;
        }
        return;
    }

    // Left-click: Crackshot / Attack-Move / Select / Drag-Box Select
    if mouse_buttons.just_pressed(MouseButton::Left) {
        if cam_state.crackshot_mode {
            cam_state.crackshot_mode = false;
            if let Some(gp) = ground_opt {
                if let Some(tid) = sim.units.iter()
                    .filter(|u| u.owner != 0 && u.pos.distance(gp) < 1.8)
                    .min_by(|a, b| a.pos.distance_squared(gp).total_cmp(&b.pos.distance_squared(gp)))
                    .map(|u| u.id)
                {
                    sim.trigger_crackshot(0, tid);
                }
            }
            return;
        }
        if cam_state.attack_move_mode {
            cam_state.attack_move_mode = false;
            if let Some(gp) = ground_opt {
                sim.issue_right_click(gp, true);
                play_sfx(&mut commands, &mut sound_bank, SoundKind::Click, 0.45);
            }
            return;
        }
        cam_state.drag_select_start = Some(cursor);
        cam_state.drag_select_cur = Some(cursor);
    }

    if mouse_buttons.pressed(MouseButton::Left) && cam_state.drag_select_start.is_some() {
        cam_state.drag_select_cur = Some(cursor);
    }

    if mouse_buttons.just_released(MouseButton::Left) {
        if let Some(start) = cam_state.drag_select_start.take() {
            cam_state.drag_select_cur = None;
            let shift = keys.pressed(KeyCode::ShiftLeft) || keys.pressed(KeyCode::ShiftRight);
            if start.distance(cursor) > 10.0 {
                // Box select all friendly units inside screen rectangle!
                let min_x = start.x.min(cursor.x);
                let max_x = start.x.max(cursor.x);
                let min_y = start.y.min(cursor.y);
                let max_y = start.y.max(cursor.y);
                let mut picked_any = false;
                for i in 0..sim.units.len() {
                    if !shift { sim.units[i].selected = false; }
                    if sim.units[i].owner == 0 {
                        let up = sim.units[i].pos;
                        let wp = Vec3::new(up.x, sim.sample_height(up.x, up.y) + 0.7, up.y);
                        if let Ok(sp) = camera.world_to_viewport(cam_tf, wp) {
                            if sp.x >= min_x && sp.x <= max_x && sp.y >= min_y && sp.y <= max_y {
                                sim.units[i].selected = true;
                                picked_any = true;
                            }
                        }
                    }
                }
                if picked_any {
                    for b in &mut sim.buildings { b.selected = false; }
                    play_sfx(&mut commands, &mut sound_bank, SoundKind::Click, 0.35);
                }
            } else if let Some(gp) = ground_opt {
                // Single click selection (unit first, then building)
                let clicked_unit = sim.units.iter()
                    .filter(|u| u.owner == 0 && u.pos.distance(gp) < 1.25)
                    .min_by(|a, b| a.pos.distance_squared(gp).total_cmp(&b.pos.distance_squared(gp)))
                    .map(|u| (u.id, u.unit_type));
                if let Some((uid, utype)) = clicked_unit {
                    let now = time.elapsed_secs();
                    let dbl = cam_state.last_click_unit == Some(uid) && (now - cam_state.last_click_time) < 0.38;
                    cam_state.last_click_time = now;
                    cam_state.last_click_unit = Some(uid);
                    for b in &mut sim.buildings { b.selected = false; }
                    for u in &mut sim.units {
                        if dbl {
                            u.selected = u.owner == 0 && u.unit_type == utype;
                        } else if shift {
                            if u.id == uid { u.selected = !u.selected; }
                        } else {
                            u.selected = u.id == uid;
                        }
                    }
                    play_sfx(&mut commands, &mut sound_bank, SoundKind::Click, 0.35);
                } else {
                    let clicked_b = sim.buildings.iter()
                        .filter(|b| b.owner == 0 && b.pos.distance(gp) < BUILDING_DEFS[b.btype.index()].size * 1.05)
                        .min_by(|a, b| a.pos.distance_squared(gp).total_cmp(&b.pos.distance_squared(gp)))
                        .map(|b| b.id);
                    for u in &mut sim.units { u.selected = false; }
                    for b in &mut sim.buildings { b.selected = Some(b.id) == clicked_b; }
                    if clicked_b.is_some() {
                        play_sfx(&mut commands, &mut sound_bank, SoundKind::Click, 0.35);
                    }
                }
            }
        }
    }

    // Right-click contextual RTS order
    if mouse_buttons.just_pressed(MouseButton::Right) && !alt {
        if let Some(gp) = ground_opt {
            sim.issue_right_click(gp, false);
            play_sfx(&mut commands, &mut sound_bank, SoundKind::Click, 0.42);
        }
    }
}
