use bevy::asset::RenderAssetUsages;
use bevy::prelude::*;
use bevy::render::render_resource::{Extent3d, TextureDimension, TextureFormat};

use crate::audio::{play_sfx, SoundBank, SoundKind};
use crate::camera::RtsCameraState;
use crate::game_data::*;
use crate::sim::{MatchStatus, SimEvent, Simulation};
use crate::world_render::BuildPlacementState;

// Historical-luxury obsidian-and-brass palette (matching DESIGN.md)
const COL_OBSIDIAN: Color = Color::srgba(0.071, 0.063, 0.055, 0.88);
const COL_OBSIDIAN_CARD: Color = Color::srgba(0.11, 0.095, 0.082, 0.94);
const COL_BRASS: Color = Color::srgb(0.722, 0.576, 0.322);
const COL_GOLD: Color = Color::srgb(0.831, 0.659, 0.310);
const COL_PARCHMENT: Color = Color::srgb(0.949, 0.914, 0.847);
const COL_MUTED: Color = Color::srgb(0.70, 0.65, 0.56);
const COL_BTN_BG: Color = Color::srgba(0.16, 0.14, 0.11, 0.95);
const COL_BTN_HOVER: Color = Color::srgba(0.28, 0.23, 0.16, 0.98);
const COL_DANGER: Color = Color::srgb(0.84, 0.27, 0.19);
const COL_GREEN: Color = Color::srgb(0.31, 0.66, 0.39);

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum ActiveModal {
    None,
    HomeCity,
    Politician,
    Market,
}

#[derive(Resource)]
pub struct HudState {
    pub title_civ: CivId,
    pub title_diff: Difficulty,
    pub modal: ActiveModal,
    pub font_serif: Handle<Font>,
    pub font_sans: Handle<Font>,
    pub minimap_img: Handle<Image>,
    pub minimap_timer: f32,
    pub toast_text: String,
    pub toast_timer: f32,
    pub toast_alert: bool,
    pub last_cmd_sig: u64,
    pub last_modal: ActiveModal,
    pub last_status: MatchStatus,
    pub dirty_title: bool,
    pub dirty_modal: bool,
}

#[derive(Component)]
pub struct TitleOverlayRoot;

#[derive(Component)]
pub struct InGameHudRoot;

#[derive(Component)]
pub struct ModalOverlayRoot;

#[derive(Component)]
pub struct TopResText;

#[derive(Component)]
pub struct SelectionInfoText;

#[derive(Component)]
pub struct CommandGridRoot;

#[derive(Component)]
pub struct HomeCityBtnText;

#[derive(Component)]
pub struct ToastBannerNode;

#[derive(Component)]
pub struct ToastBannerText;

#[derive(Component)]
pub struct DragSelectBoxNode;

#[derive(Component)]
pub struct MinimapNode;

#[derive(Component, Clone, Copy, Debug)]
pub enum HudAction {
    SelectCiv(CivId),
    SelectDiff(Difficulty),
    StartMatch,
    ReturnToTitle,
    OpenModal(ActiveModal),
    CloseModal,
    PlaceBuilding(BuildingType),
    TrainUnit(u32, UnitType),
    ResearchUpgrade(u32, usize),
    ChoosePolitician(usize),
    SendHomeCityCard(usize),
    CallMinutemen,
    MarketTrade(bool, ResType),
    CycleTradeMode(u32),
    CrackshotMode,
    AttackMoveMode,
}

pub fn setup_hud(
    mut commands: Commands,
    asset_server: Res<AssetServer>,
    mut images: ResMut<Assets<Image>>,
) {
    let font_serif: Handle<Font> = asset_server.load("fonts/georgiab.ttf");
    let font_sans: Handle<Font> = asset_server.load("fonts/segoeuib.ttf");

    let mm_img = images.add(Image::new_fill(
        Extent3d { width: MAP_W as u32, height: MAP_H as u32, depth_or_array_layers: 1 },
        TextureDimension::D2,
        &[18, 22, 18, 255],
        TextureFormat::Rgba8UnormSrgb,
        RenderAssetUsages::MAIN_WORLD | RenderAssetUsages::RENDER_WORLD,
    ));

    // Selection Drag Rectangle (hidden unless dragging)
    commands.spawn((
        Node {
            position_type: PositionType::Absolute,
            display: Display::None,
            border: UiRect::all(Val::Px(1.5)),
            ..default()
        },
        BackgroundColor(Color::srgba(0.83, 0.66, 0.31, 0.14)),
        BorderColor(COL_GOLD),
        DragSelectBoxNode,
    ));

    // Top-center Toast Notification
    commands.spawn((
        Node {
            position_type: PositionType::Absolute,
            top: Val::Px(58.0),
            left: Val::Percent(28.0),
            width: Val::Percent(44.0),
            padding: UiRect::axes(Val::Px(16.0), Val::Px(8.0)),
            justify_content: JustifyContent::Center,
            display: Display::None,
            border: UiRect::all(Val::Px(1.0)),
            ..default()
        },
        BackgroundColor(COL_OBSIDIAN),
        BorderColor(COL_BRASS),
        GlobalZIndex(30),
        ToastBannerNode,
    )).with_children(|p| {
        p.spawn((
            Text::new(""),
            TextFont { font: font_sans.clone(), font_size: 14.0, ..default() },
            TextColor(COL_PARCHMENT),
            ToastBannerText,
        ));
    });

    // In-Game HUD Root (hidden during Title screen)
    commands.spawn((
        Node {
            width: Val::Percent(100.0),
            height: Val::Percent(100.0),
            flex_direction: FlexDirection::Column,
            justify_content: JustifyContent::SpaceBetween,
            display: Display::None,
            ..default()
        },
        Pickable::IGNORE,
        InGameHudRoot,
    )).with_children(|root| {
        // TOP BAR
        root.spawn((
            Node {
                width: Val::Percent(100.0),
                height: Val::Px(46.0),
                padding: UiRect::axes(Val::Px(18.0), Val::Px(6.0)),
                align_items: AlignItems::Center,
                justify_content: JustifyContent::SpaceBetween,
                border: UiRect::bottom(Val::Px(1.5)),
                ..default()
            },
            BackgroundColor(COL_OBSIDIAN),
            BorderColor(COL_BRASS),
        )).with_children(|top| {
            top.spawn((
                Text::new("Еда: 220   |   Дерево: 220   |   Монеты: 110   |   Население: 6/10   |   Эпоха I"),
                TextFont { font: font_sans.clone(), font_size: 15.0, ..default() },
                TextColor(COL_PARCHMENT),
                TopResText,
            ));
            top.spawn((
                Button,
                Node {
                    padding: UiRect::axes(Val::Px(12.0), Val::Px(5.0)),
                    border: UiRect::all(Val::Px(1.0)),
                    ..default()
                },
                BackgroundColor(COL_BTN_BG),
                BorderColor(COL_BRASS),
                HudAction::ReturnToTitle,
            )).with_children(|b| {
                b.spawn((
                    Text::new("Меню"),
                    TextFont { font: font_sans.clone(), font_size: 13.0, ..default() },
                    TextColor(COL_PARCHMENT),
                ));
            });
        });

        // BOTTOM BAR (Minimap Left | Selection & Command Card Center | Home City Banner Right)
        root.spawn((
            Node {
                width: Val::Percent(100.0),
                height: Val::Px(184.0),
                padding: UiRect::all(Val::Px(10.0)),
                align_items: AlignItems::FlexEnd,
                justify_content: JustifyContent::SpaceBetween,
                column_gap: Val::Px(12.0),
                ..default()
            },
            Pickable::IGNORE,
        )).with_children(|bot| {
            // Minimap Frame
            bot.spawn((
                Button,
                Node {
                    width: Val::Px(168.0),
                    height: Val::Px(168.0),
                    padding: UiRect::all(Val::Px(3.0)),
                    border: UiRect::all(Val::Px(2.0)),
                    ..default()
                },
                BackgroundColor(COL_OBSIDIAN),
                BorderColor(COL_BRASS),
                MinimapNode,
            )).with_children(|mm| {
                mm.spawn((
                    ImageNode::new(mm_img.clone()),
                    Node {
                        width: Val::Percent(100.0),
                        height: Val::Percent(100.0),
                        ..default()
                    },
                ));
            });

            // Center Selection & Command Panel
            bot.spawn((
                Node {
                    flex_grow: 1.0,
                    max_width: Val::Px(820.0),
                    height: Val::Px(164.0),
                    padding: UiRect::all(Val::Px(10.0)),
                    flex_direction: FlexDirection::Row,
                    column_gap: Val::Px(14.0),
                    border: UiRect::all(Val::Px(1.5)),
                    ..default()
                },
                BackgroundColor(COL_OBSIDIAN),
                BorderColor(COL_BRASS),
            )).with_children(|center| {
                // Left side: Selected unit/building stats
                center.spawn(Node {
                    width: Val::Px(240.0),
                    flex_direction: FlexDirection::Column,
                    row_gap: Val::Px(4.0),
                    ..default()
                }).with_children(|info| {
                    info.spawn((
                        Text::new("Выберите отряд или здание\nЛКМ — выбор, ПКМ — приказ\nСтрелки / СКМ — камера, Z/X — поворот"),
                        TextFont { font: font_sans.clone(), font_size: 13.0, ..default() },
                        TextColor(COL_PARCHMENT),
                        SelectionInfoText,
                    ));
                });

                // Right side: Dynamic Command Buttons Grid
                center.spawn((
                    Node {
                        flex_grow: 1.0,
                        flex_wrap: FlexWrap::Wrap,
                        align_content: AlignContent::FlexStart,
                        column_gap: Val::Px(6.0),
                        row_gap: Val::Px(6.0),
                        ..default()
                    },
                    CommandGridRoot,
                ));
            });

            // Right: Home City Shipment Banner Button
            bot.spawn((
                Button,
                Node {
                    width: Val::Px(182.0),
                    height: Val::Px(120.0),
                    padding: UiRect::all(Val::Px(10.0)),
                    flex_direction: FlexDirection::Column,
                    justify_content: JustifyContent::Center,
                    align_items: AlignItems::Center,
                    border: UiRect::all(Val::Px(2.0)),
                    ..default()
                },
                BackgroundColor(COL_OBSIDIAN_CARD),
                BorderColor(COL_GOLD),
                HudAction::OpenModal(ActiveModal::HomeCity),
            )).with_children(|hc| {
                hc.spawn((
                    Text::new("МЕТРОПОЛИЯ [H]\nПоставок: 1\nXP: 0 / 280"),
                    TextFont { font: font_serif.clone(), font_size: 14.0, ..default() },
                    TextColor(COL_GOLD),
                    TextLayout::new_with_justify(JustifyText::Center),
                    HomeCityBtnText,
                ));
            });
        });
    });

    // Empty modal container
    commands.spawn((
        Node {
            position_type: PositionType::Absolute,
            width: Val::Percent(100.0),
            height: Val::Percent(100.0),
            justify_content: JustifyContent::Center,
            align_items: AlignItems::Center,
            display: Display::None,
            ..default()
        },
        BackgroundColor(Color::srgba(0.03, 0.025, 0.02, 0.62)),
        GlobalZIndex(20),
        ModalOverlayRoot,
    ));

    // Title Screen Overlay (floating cleanly over the live 3D New World valley!)
    let mut state = HudState {
        title_civ: CivId::British,
        title_diff: Difficulty::Medium,
        modal: ActiveModal::None,
        font_serif: font_serif.clone(),
        font_sans: font_sans.clone(),
        minimap_img: mm_img,
        minimap_timer: 0.0,
        toast_text: String::new(),
        toast_timer: 0.0,
        toast_alert: false,
        last_cmd_sig: u64::MAX,
        last_modal: ActiveModal::None,
        last_status: MatchStatus::Playing, // force first rebuild
        dirty_title: false,
        dirty_modal: false,
    };
    spawn_title_overlay(&mut commands, &state);
    state.last_status = MatchStatus::Title;
    commands.insert_resource(state);
}

fn spawn_title_overlay(commands: &mut Commands, hud: &HudState) {
    commands.spawn((
        Node {
            position_type: PositionType::Absolute,
            width: Val::Percent(100.0),
            height: Val::Percent(100.0),
            flex_direction: FlexDirection::Column,
            justify_content: JustifyContent::Center,
            align_items: AlignItems::Center,
            ..default()
        },
        BackgroundColor(Color::srgba(0.04, 0.035, 0.028, 0.34)),
        GlobalZIndex(15),
        TitleOverlayRoot,
    )).with_children(|root| {
        root.spawn((
            Node {
                width: Val::Px(640.0),
                padding: UiRect::all(Val::Px(28.0)),
                flex_direction: FlexDirection::Column,
                align_items: AlignItems::Center,
                row_gap: Val::Px(14.0),
                border: UiRect::all(Val::Px(2.0)),
                ..default()
            },
            BackgroundColor(COL_OBSIDIAN),
            BorderColor(COL_GOLD),
        )).with_children(|card| {
            card.spawn((
                Text::new("AGE OF EMPIRES III"),
                TextFont { font: hud.font_serif.clone(), font_size: 40.0, ..default() },
                TextColor(COL_GOLD),
            ));
            card.spawn((
                Text::new("REMASTERED  •  RUST PBR EDITION"),
                TextFont { font: hud.font_sans.clone(), font_size: 14.0, ..default() },
                TextColor(COL_MUTED),
            ));

            // Civ selection buttons
            card.spawn((
                Text::new("Выберите державу:"),
                TextFont { font: hud.font_sans.clone(), font_size: 14.0, ..default() },
                TextColor(COL_PARCHMENT),
            ));
            card.spawn(Node {
                flex_direction: FlexDirection::Row,
                column_gap: Val::Px(10.0),
                ..default()
            }).with_children(|row| {
                for civ in [CivId::British, CivId::French, CivId::Spanish] {
                    let def = &CIV_DEFS[civ.index()];
                    let active = hud.title_civ == civ;
                    row.spawn((
                        Button,
                        Node {
                            width: Val::Px(176.0),
                            padding: UiRect::all(Val::Px(10.0)),
                            flex_direction: FlexDirection::Column,
                            align_items: AlignItems::Center,
                            border: UiRect::all(Val::Px(if active { 2.5 } else { 1.0 })),
                            ..default()
                        },
                        BackgroundColor(if active { COL_BTN_HOVER } else { COL_BTN_BG }),
                        BorderColor(if active { COL_GOLD } else { COL_BRASS }),
                        HudAction::SelectCiv(civ),
                    )).with_children(|b| {
                        b.spawn((
                            Text::new(def.short_name),
                            TextFont { font: hud.font_serif.clone(), font_size: 16.0, ..default() },
                            TextColor(if active { COL_GOLD } else { COL_PARCHMENT }),
                        ));
                        b.spawn((
                            Text::new(def.leader),
                            TextFont { font: hud.font_sans.clone(), font_size: 11.5, ..default() },
                            TextColor(COL_MUTED),
                        ));
                    });
                }
            });

            // Selected civ description
            let cdef = &CIV_DEFS[hud.title_civ.index()];
            card.spawn((
                Text::new(cdef.desc),
                TextFont { font: hud.font_sans.clone(), font_size: 13.0, ..default() },
                TextColor(COL_PARCHMENT),
                TextLayout::new_with_justify(JustifyText::Center),
            ));

            // Difficulty buttons
            card.spawn(Node {
                flex_direction: FlexDirection::Row,
                column_gap: Val::Px(8.0),
                ..default()
            }).with_children(|row| {
                for diff in [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard] {
                    let active = hud.title_diff == diff;
                    row.spawn((
                        Button,
                        Node {
                            padding: UiRect::axes(Val::Px(16.0), Val::Px(6.0)),
                            border: UiRect::all(Val::Px(if active { 2.0 } else { 1.0 })),
                            ..default()
                        },
                        BackgroundColor(if active { COL_BTN_HOVER } else { COL_BTN_BG }),
                        BorderColor(if active { COL_GOLD } else { COL_BRASS }),
                        HudAction::SelectDiff(diff),
                    )).with_children(|b| {
                        b.spawn((
                            Text::new(diff.label()),
                            TextFont { font: hud.font_sans.clone(), font_size: 13.0, ..default() },
                            TextColor(if active { COL_GOLD } else { COL_PARCHMENT }),
                        ));
                    });
                }
            });

            // Start button
            card.spawn((
                Button,
                Node {
                    margin: UiRect::top(Val::Px(8.0)),
                    padding: UiRect::axes(Val::Px(36.0), Val::Px(13.0)),
                    border: UiRect::all(Val::Px(2.0)),
                    ..default()
                },
                BackgroundColor(Color::srgb(0.55, 0.38, 0.13)),
                BorderColor(COL_GOLD),
                HudAction::StartMatch,
            )).with_children(|b| {
                b.spawn((
                    Text::new("НАЧАТЬ КАМПАНИЮ"),
                    TextFont { font: hud.font_serif.clone(), font_size: 18.0, ..default() },
                    TextColor(COL_PARCHMENT),
                ));
            });
        });
    });
}

fn spawn_cmd_button(parent: &mut ChildSpawnerCommands, font: &Handle<Font>, title: &str, subtitle: &str, action: HudAction, enabled: bool) {
    parent.spawn((
        Button,
        Node {
            width: Val::Px(124.0),
            height: Val::Px(44.0),
            padding: UiRect::axes(Val::Px(6.0), Val::Px(4.0)),
            flex_direction: FlexDirection::Column,
            justify_content: JustifyContent::Center,
            border: UiRect::all(Val::Px(1.0)),
            ..default()
        },
        BackgroundColor(if enabled { COL_BTN_BG } else { Color::srgba(0.09, 0.08, 0.07, 0.7) }),
        BorderColor(if enabled { COL_BRASS } else { Color::srgb(0.32, 0.28, 0.22) }),
        action,
    )).with_children(|b| {
        b.spawn((
            Text::new(title),
            TextFont { font: font.clone(), font_size: 12.0, ..default() },
            TextColor(if enabled { COL_PARCHMENT } else { COL_MUTED }),
        ));
        b.spawn((
            Text::new(subtitle),
            TextFont { font: font.clone(), font_size: 10.5, ..default() },
            TextColor(if enabled { COL_GOLD } else { Color::srgb(0.45, 0.40, 0.34) }),
        ));
    });
}

pub fn handle_hud_interactions(
    mut commands: Commands,
    mut sim: ResMut<Simulation>,
    mut hud: ResMut<HudState>,
    mut cam_state: ResMut<RtsCameraState>,
    mut placement: ResMut<BuildPlacementState>,
    mut sound_bank: ResMut<SoundBank>,
    keys: Res<ButtonInput<KeyCode>>,
    mut interactions: Query<(&Interaction, &HudAction, &mut BackgroundColor), (Changed<Interaction>, With<Button>)>,
    minimap_interact: Query<(&Interaction, &GlobalTransform, &ComputedNode), With<MinimapNode>>,
    win_q: Query<&Window, With<bevy::window::PrimaryWindow>>,
    time: Res<Time>,
) {
    // Hotkey H opens/closes Home City modal
    if sim.status == MatchStatus::Playing && keys.just_pressed(KeyCode::KeyH) {
        hud.modal = if hud.modal == ActiveModal::HomeCity { ActiveModal::None } else { ActiveModal::HomeCity };
        play_sfx(&mut commands, &mut sound_bank, SoundKind::Click, 0.45);
    }

    for ev in &sim.events {
        if let SimEvent::Toast { text, is_alert } = ev {
            hud.toast_text = text.clone();
            hud.toast_alert = *is_alert;
            hud.toast_timer = 4.2;
        }
    }

    for (inter, action, mut bg) in &mut interactions {
        match *inter {
            Interaction::Hovered => {
                *bg = BackgroundColor(COL_BTN_HOVER);
            }
            Interaction::None => {
                *bg = BackgroundColor(COL_BTN_BG);
            }
            Interaction::Pressed => {
                play_sfx(&mut commands, &mut sound_bank, SoundKind::Click, 0.45);
                match *action {
                    HudAction::SelectCiv(c) => {
                        hud.title_civ = c;
                        hud.dirty_title = true;
                    }
                    HudAction::SelectDiff(d) => {
                        hud.title_diff = d;
                        hud.dirty_title = true;
                    }
                    HudAction::StartMatch => {
                        let ai_civ = if hud.title_civ == CivId::French { CivId::British } else { CivId::French };
                        let seed = (time.elapsed_secs() * 1000.0) as u64 + 1776;
                        sim.start_new_match(hud.title_civ, ai_civ, hud.title_diff, seed, MatchStatus::Playing);
                        cam_state.focus = sim.p0_base + Vec2::new(2.0, -2.0);
                        cam_state.target_focus = cam_state.focus;
                        cam_state.zoom = 1.0;
                        cam_state.target_zoom = 1.0;
                        hud.modal = ActiveModal::None;
                        placement.active = None;
                        play_sfx(&mut commands, &mut sound_bank, SoundKind::AgeUp, 0.72);
                    }
                    HudAction::ReturnToTitle => {
                        sim.status = MatchStatus::Title;
                        sim.paused = true;
                        hud.modal = ActiveModal::None;
                        placement.active = None;
                    }
                    HudAction::OpenModal(m) => {
                        hud.modal = m;
                        hud.dirty_modal = true;
                    }
                    HudAction::CloseModal => {
                        hud.modal = ActiveModal::None;
                    }
                    HudAction::PlaceBuilding(bt) => {
                        placement.active = Some(bt);
                        hud.modal = ActiveModal::None;
                    }
                    HudAction::TrainUnit(bid, ut) => {
                        sim.queue_unit(bid, ut);
                    }
                    HudAction::ResearchUpgrade(bid, uid) => {
                        sim.queue_upgrade(bid, uid);
                    }
                    HudAction::ChoosePolitician(pid) => {
                        if sim.start_age_up(0, pid) {
                            hud.modal = ActiveModal::None;
                        }
                    }
                    HudAction::SendHomeCityCard(cid) => {
                        if sim.send_home_city_card(0, cid) {
                            hud.dirty_modal = true;
                        }
                    }
                    HudAction::CallMinutemen => {
                        sim.call_minutemen(0);
                    }
                    HudAction::MarketTrade(buy, rt) => {
                        sim.market_exchange(0, buy, rt);
                    }
                    HudAction::CycleTradeMode(bid) => {
                        if let Some(b) = sim.buildings.iter_mut().find(|b| b.id == bid) {
                            b.trade_mode = match b.trade_mode {
                                ResType::Xp => ResType::Food,
                                ResType::Food => ResType::Wood,
                                ResType::Wood => ResType::Coin,
                                ResType::Coin => ResType::Xp,
                            };
                            hud.last_cmd_sig = u64::MAX;
                        }
                    }
                    HudAction::CrackshotMode => {
                        cam_state.crackshot_mode = true;
                    }
                    HudAction::AttackMoveMode => {
                        cam_state.attack_move_mode = true;
                    }
                }
            }
        }
    }

    if sim.status == MatchStatus::Playing {
        if let Ok((inter, gtf, cnode)) = minimap_interact.single() {
            if *inter == Interaction::Pressed {
                if let Ok(win) = win_q.single() {
                    if let Some(cursor) = win.cursor_position() {
                        let size = cnode.size();
                        let top_left = gtf.translation().truncate() - size * 0.5;
                        let rel = ((cursor - top_left) / size).clamp(Vec2::ZERO, Vec2::ONE);
                        cam_state.target_focus = Vec2::new(rel.x * MAP_W as f32, rel.y * MAP_H as f32);
                    }
                }
            }
        }
    }
}

pub fn refresh_hud_display(
    mut commands: Commands,
    sim: Res<Simulation>,
    mut hud: ResMut<HudState>,
    cam_state: Res<RtsCameraState>,
    mut images: ResMut<Assets<Image>>,
    title_roots: Query<Entity, With<TitleOverlayRoot>>,
    mut ingame_root_q: Query<&mut Node, (With<InGameHudRoot>, Without<ModalOverlayRoot>, Without<ToastBannerNode>, Without<DragSelectBoxNode>)>,
    mut modal_root_q: Query<(Entity, &mut Node), (With<ModalOverlayRoot>, Without<InGameHudRoot>, Without<ToastBannerNode>, Without<DragSelectBoxNode>)>,
    mut top_text_q: Query<&mut Text, (With<TopResText>, Without<SelectionInfoText>, Without<HomeCityBtnText>, Without<ToastBannerText>)>,
    mut sel_text_q: Query<&mut Text, (With<SelectionInfoText>, Without<TopResText>, Without<HomeCityBtnText>, Without<ToastBannerText>)>,
    mut hc_text_q: Query<&mut Text, (With<HomeCityBtnText>, Without<TopResText>, Without<SelectionInfoText>, Without<ToastBannerText>)>,
    mut toast_node_q: Query<&mut Node, (With<ToastBannerNode>, Without<InGameHudRoot>, Without<ModalOverlayRoot>, Without<DragSelectBoxNode>)>,
    mut toast_text_q: Query<(&mut Text, &mut TextColor), (With<ToastBannerText>, Without<TopResText>, Without<SelectionInfoText>, Without<HomeCityBtnText>)>,
    mut drag_node_q: Query<&mut Node, (With<DragSelectBoxNode>, Without<InGameHudRoot>, Without<ModalOverlayRoot>, Without<ToastBannerNode>)>,
    cmd_grid_q: Query<Entity, With<CommandGridRoot>>,
    time: Res<Time>,
) {
    let dt = time.delta_secs();
    let rebuild_title = hud.dirty_title;
    let mut rebuild_modal = hud.dirty_modal;
    hud.dirty_title = false;
    hud.dirty_modal = false;

    // Toggle Title vs In-Game HUD visibility on status change
    if hud.last_status != sim.status || rebuild_title {
        hud.last_status = sim.status;
        for e in &title_roots {
            commands.entity(e).despawn();
        }
        if sim.status == MatchStatus::Title {
            spawn_title_overlay(&mut commands, &hud);
            if let Ok(mut n) = ingame_root_q.single_mut() { n.display = Display::None; }
        } else {
            if let Ok(mut n) = ingame_root_q.single_mut() { n.display = Display::Flex; }
            if sim.status == MatchStatus::Victory || sim.status == MatchStatus::Defeat {
                rebuild_modal = true;
            }
        }
    }

    // Selection drag box UI
    if let Ok(mut dnode) = drag_node_q.single_mut() {
        if let (Some(a), Some(b)) = (cam_state.drag_select_start, cam_state.drag_select_cur) {
            if a.distance(b) > 8.0 {
                dnode.display = Display::Flex;
                dnode.left = Val::Px(a.x.min(b.x));
                dnode.top = Val::Px(a.y.min(b.y));
                dnode.width = Val::Px((a.x - b.x).abs());
                dnode.height = Val::Px((a.y - b.y).abs());
            } else {
                dnode.display = Display::None;
            }
        } else {
            dnode.display = Display::None;
        }
    }

    // Toast banner timer
    if hud.toast_timer > 0.0 {
        hud.toast_timer -= dt;
        if let Ok(mut tn) = toast_node_q.single_mut() {
            tn.display = Display::Flex;
        }
        if let Ok((mut tt, mut tc)) = toast_text_q.single_mut() {
            tt.0 = hud.toast_text.clone();
            tc.0 = if hud.toast_alert { COL_DANGER } else { COL_GOLD };
        }
    } else if let Ok(mut tn) = toast_node_q.single_mut() {
        tn.display = Display::None;
    }

    if sim.status == MatchStatus::Title {
        return;
    }

    // Update Top Resource Bar & Home City button
    let p0 = &sim.players[0];
    let mins = (sim.time / 60.0).floor() as i32;
    let secs = (sim.time % 60.0).floor() as i32;
    let age_status = if let Some(ta) = p0.age_up_target {
        format!("Переход в {} ({:.0}с)", AGE_ROMAN[ta as usize], p0.age_up_remaining.max(0.0))
    } else {
        format!("Эпоха {} — {}", AGE_ROMAN[p0.age as usize], AGE_NAMES[p0.age as usize])
    };
    if let Ok(mut t) = top_text_q.single_mut() {
        t.0 = format!(
            "Еда: {:.0}   |   Дерево: {:.0}   |   Монеты: {:.0}   |   Население: {}/{}   |   {}   |   {:02}:{:02}",
            p0.food, p0.wood, p0.coin, p0.pop_used, p0.pop_cap, age_status, mins, secs
        );
    }
    if let Ok(mut t) = hc_text_q.single_mut() {
        let need = xp_needed_for_shipment(p0.shipments_earned);
        let in_transit = if let Some(sh) = p0.pending_shipments.first() {
            format!("\nВ пути: {:.0}с", sh.remaining.max(0.0))
        } else {
            String::new()
        };
        t.0 = format!(
            "МЕТРОПОЛИЯ [H]\nПоставок: {}\nXP: {:.0} / {:.0}{}",
            p0.shipments_available, p0.xp, need, in_transit
        );
    }

    // Update Selection Info & Dynamic Command Grid
    let sel_units: Vec<(u32, UnitType, f32, f32)> = sim.units.iter()
        .filter(|u| u.owner == 0 && u.selected)
        .map(|u| (u.id, u.unit_type, u.hp, u.max_hp))
        .collect();
    let sel_bldg = sim.buildings.iter()
        .find(|b| b.owner == 0 && b.selected)
        .map(|b| (b.id, b.btype, b.hp, b.max_hp, b.built, b.build_progress, b.queue.len(), b.trade_mode));

    if let Ok(mut st) = sel_text_q.single_mut() {
        if !sel_units.is_empty() {
            let (_, ut, hp, mhp) = sel_units[0];
            let def = &UNIT_DEFS[ut.index()];
            let mode_hint = if cam_state.attack_move_mode {
                "\n[РЕЖИМ: АТАКА-МАРШ — ЛКМ]"
            } else if cam_state.crackshot_mode {
                "\n[РЕЖИМ: МЕТКИЙ ВЫСТРЕЛ — ЛКМ]"
            } else {
                ""
            };
            st.0 = format!(
                "{} (x{})\n{}\nОЗ: {:.0}/{:.0}  |  Урон: {:.0}  |  Дальн: {:.1}{}",
                def.name, sel_units.len(), def.role, hp, mhp, def.attack, def.range, mode_hint
            );
        } else if let Some((_, bt, hp, mhp, built, prog, qlen, tmode)) = sel_bldg {
            let bname = building_name(bt, p0.civ);
            let def = &BUILDING_DEFS[bt.index()];
            let extra = if !built {
                format!("Строится: {:.0}%", prog * 100.0)
            } else if bt == BuildingType::TradingPost {
                let m = match tmode { ResType::Xp => "XP", ResType::Food => "Еда", ResType::Wood => "Дерево", ResType::Coin => "Монеты" };
                format!("Режим дилижанса: {}", m)
            } else if qlen > 0 {
                format!("В очереди: {}", qlen)
            } else {
                def.desc.to_string()
            };
            st.0 = format!("{}\nОЗ: {:.0}/{:.0}\n{}", bname, hp, mhp, extra);
        } else {
            st.0 = "Выберите юнит или здание\nЛКМ / рамка — выделение\nПКМ — идти, добывать, атаковать\nZ/X — поворот 3D-камеры, H — Метрополия".into();
        }
    }

    // Compute signature so we only rebuild command buttons when selection/age/building state changes
    let cmd_sig: u64 = if let Some((bid, bt, _, _, built, _, _, tm)) = sel_bldg {
        1_000_000 + bid as u64 * 100 + bt.index() as u64 * 10 + (built as u64) + (tm as u64) * 5 + (p0.age as u64) * 77 + (p0.minutemen_used as u64) * 999
    } else if !sel_units.is_empty() {
        let has_settler = sel_units.iter().any(|u| u.1 == UnitType::Settler) as u64;
        let has_exp = sel_units.iter().any(|u| u.1 == UnitType::Explorer) as u64;
        500_000 + has_settler * 17 + has_exp * 31 + (p0.age as u64) * 73
    } else {
        0
    };

    if cmd_sig != hud.last_cmd_sig {
        hud.last_cmd_sig = cmd_sig;
        if let Ok(grid_e) = cmd_grid_q.single() {
            commands.entity(grid_e).despawn_related::<Children>();
            commands.entity(grid_e).with_children(|grid| {
                let f = &hud.font_sans;
                if let Some((bid, bt, _, _, built, _, _, _)) = sel_bldg {
                    if built {
                        match bt {
                            BuildingType::TownCenter => {
                                spawn_cmd_button(grid, f, "Поселенец [Q]", "100 Еды", HudAction::TrainUnit(bid, UnitType::Settler), true);
                                if p0.age < 3 && p0.age_up_target.is_none() {
                                    let next_a = p0.age + 1;
                                    let c = AGE_COSTS[next_a as usize];
                                    spawn_cmd_button(grid, f, &format!("Эпоха {}", AGE_ROMAN[next_a as usize]), &format!("{:.0}Е {:.0}М", c.food, c.coin), HudAction::OpenModal(ActiveModal::Politician), true);
                                }
                                spawn_cmd_button(grid, f, "Ополчение [M]", "150Е 150М (x6)", HudAction::CallMinutemen, !p0.minutemen_used);
                            }
                            BuildingType::Barracks => {
                                spawn_cmd_button(grid, f, "Пикинёр [Q]", "40Е 40Д", HudAction::TrainUnit(bid, UnitType::Pikeman), p0.age >= 2);
                                spawn_cmd_button(grid, f, "Мушкетёр [W]", "75Е 25М", HudAction::TrainUnit(bid, UnitType::Musketeer), p0.age >= 2);
                                spawn_cmd_button(grid, f, "Стрелок [E]", "50Е 65М (III)", HudAction::TrainUnit(bid, UnitType::Skirmisher), p0.age >= 3);
                                spawn_cmd_button(grid, f, "Ветераны пех.", "200Д 200М", HudAction::ResearchUpgrade(bid, 3), p0.age >= 3 && !p0.upgrades_done[3]);
                            }
                            BuildingType::Stable => {
                                spawn_cmd_button(grid, f, "Гусар [Q]", "120Е 80М", HudAction::TrainUnit(bid, UnitType::Hussar), p0.age >= 2);
                                spawn_cmd_button(grid, f, "Ветераны кав.", "200Д 200М", HudAction::ResearchUpgrade(bid, 4), p0.age >= 3 && !p0.upgrades_done[4]);
                            }
                            BuildingType::Foundry => {
                                spawn_cmd_button(grid, f, "Фальконет [Q]", "100Д 320М", HudAction::TrainUnit(bid, UnitType::Falconet), p0.age >= 3);
                                spawn_cmd_button(grid, f, "Картечь", "220Д 250М", HudAction::ResearchUpgrade(bid, 5), p0.age >= 3 && !p0.upgrades_done[5]);
                            }
                            BuildingType::Fort => {
                                spawn_cmd_button(grid, f, "Мушкетёр", "75Е 25М", HudAction::TrainUnit(bid, UnitType::Musketeer), true);
                                spawn_cmd_button(grid, f, "Гусар", "120Е 80М", HudAction::TrainUnit(bid, UnitType::Hussar), true);
                                spawn_cmd_button(grid, f, "Фальконет", "100Д 320М", HudAction::TrainUnit(bid, UnitType::Falconet), true);
                            }
                            BuildingType::Market => {
                                spawn_cmd_button(grid, f, "Торговля", "Обмен ресурсов", HudAction::OpenModal(ActiveModal::Market), true);
                                spawn_cmd_button(grid, f, "Охотн. псы", "65Д 65М (+Еда)", HudAction::ResearchUpgrade(bid, 0), !p0.upgrades_done[0]);
                                spawn_cmd_button(grid, f, "Пилорама", "100Е 75М (+Дер)", HudAction::ResearchUpgrade(bid, 1), !p0.upgrades_done[1]);
                                spawn_cmd_button(grid, f, "Прииски", "100Е 100Д (+Мон)", HudAction::ResearchUpgrade(bid, 2), p0.age >= 2 && !p0.upgrades_done[2]);
                            }
                            BuildingType::TradingPost => {
                                spawn_cmd_button(grid, f, "Сменить груз", "XP / Еда / Дер / Мон", HudAction::CycleTradeMode(bid), true);
                            }
                            _ => {}
                        }
                    }
                } else if !sel_units.is_empty() {
                    let has_settler = sel_units.iter().any(|u| u.1 == UnitType::Settler);
                    let has_exp = sel_units.iter().any(|u| u.1 == UnitType::Explorer);
                    if has_settler {
                        let buildables = [
                            BuildingType::House, BuildingType::Mill, BuildingType::Market, BuildingType::TradingPost,
                            BuildingType::Barracks, BuildingType::Stable, BuildingType::Outpost, BuildingType::Foundry,
                        ];
                        for bt in buildables {
                            let def = &BUILDING_DEFS[bt.index()];
                            let wood = if bt == BuildingType::House { CIV_DEFS[p0.civ.index()].house_wood_cost } else { def.cost.wood };
                            spawn_cmd_button(
                                grid, f,
                                building_name(bt, p0.civ),
                                &format!("{:.0} Дерева (Эп.{})", wood, AGE_ROMAN[def.age_req as usize]),
                                HudAction::PlaceBuilding(bt),
                                p0.age >= def.age_req,
                            );
                        }
                    } else {
                        spawn_cmd_button(grid, f, "Атака-марш [A]", "Идти с боем", HudAction::AttackMoveMode, true);
                        if has_exp {
                            spawn_cmd_button(grid, f, "Меткий выстрел [C]", "Урон стражу", HudAction::CrackshotMode, true);
                        }
                    }
                }
            });
        }
    }

    // Modal overlay rebuild (Home City / Politician / Market / Victory / Defeat)
    let effective_modal = if sim.status == MatchStatus::Victory || sim.status == MatchStatus::Defeat {
        ActiveModal::Politician // reuse modal container for end-of-match banner
    } else {
        hud.modal
    };
    if hud.last_modal != effective_modal || rebuild_modal {
        hud.last_modal = effective_modal;
        if let Ok((me, mut mnode)) = modal_root_q.single_mut() {
            commands.entity(me).despawn_related::<Children>();
            if sim.status == MatchStatus::Victory || sim.status == MatchStatus::Defeat {
                mnode.display = Display::Flex;
                let win = sim.status == MatchStatus::Victory;
                commands.entity(me).with_children(|p| {
                    p.spawn((
                        Node {
                            width: Val::Px(460.0),
                            padding: UiRect::all(Val::Px(28.0)),
                            flex_direction: FlexDirection::Column,
                            align_items: AlignItems::Center,
                            row_gap: Val::Px(14.0),
                            border: UiRect::all(Val::Px(2.0)),
                            ..default()
                        },
                        BackgroundColor(COL_OBSIDIAN),
                        BorderColor(COL_GOLD),
                    )).with_children(|c| {
                        c.spawn((
                            Text::new(if win { "ПОБЕДА!" } else { "ПОРАЖЕНИЕ" }),
                            TextFont { font: hud.font_serif.clone(), font_size: 36.0, ..default() },
                            TextColor(if win { COL_GOLD } else { COL_DANGER }),
                        ));
                        c.spawn((
                            Text::new(format!("Повержено врагов: {}  •  Время: {:02}:{:02}", p0.kills, mins, secs)),
                            TextFont { font: hud.font_sans.clone(), font_size: 15.0, ..default() },
                            TextColor(COL_PARCHMENT),
                        ));
                        c.spawn((
                            Button,
                            Node { padding: UiRect::axes(Val::Px(28.0), Val::Px(10.0)), border: UiRect::all(Val::Px(1.5)), ..default() },
                            BackgroundColor(COL_BTN_BG),
                            BorderColor(COL_GOLD),
                            HudAction::ReturnToTitle,
                        )).with_children(|b| {
                            b.spawn((Text::new("В главное меню"), TextFont { font: hud.font_sans.clone(), font_size: 15.0, ..default() }, TextColor(COL_PARCHMENT)));
                        });
                    });
                });
            } else if hud.modal == ActiveModal::None {
                mnode.display = Display::None;
            } else {
                mnode.display = Display::Flex;
                let f_ser = hud.font_serif.clone();
                let f_san = hud.font_sans.clone();
                let modal_kind = hud.modal;
                let civ_home = CIV_DEFS[p0.civ.index()].home_city;
                let ships = p0.shipments_available;
                let age = p0.age;
                let used = p0.cards_used;
                commands.entity(me).with_children(|p| {
                    p.spawn((
                        Node {
                            width: Val::Px(720.0),
                            padding: UiRect::all(Val::Px(22.0)),
                            flex_direction: FlexDirection::Column,
                            row_gap: Val::Px(12.0),
                            border: UiRect::all(Val::Px(2.0)),
                            ..default()
                        },
                        BackgroundColor(COL_OBSIDIAN),
                        BorderColor(COL_GOLD),
                    )).with_children(|box_n| {
                        match modal_kind {
                            ActiveModal::HomeCity => {
                                box_n.spawn((
                                    Text::new(format!("МЕТРОПОЛИЯ: {}  •  Доступно поставок: {}", civ_home, ships)),
                                    TextFont { font: f_ser.clone(), font_size: 20.0, ..default() },
                                    TextColor(COL_GOLD),
                                ));
                                box_n.spawn(Node {
                                    flex_wrap: FlexWrap::Wrap,
                                    column_gap: Val::Px(8.0),
                                    row_gap: Val::Px(8.0),
                                    ..default()
                                }).with_children(|grid| {
                                    for card in &HC_CARDS {
                                        let ok = ships > 0 && !used[card.id] && age >= card.age_req;
                                        grid.spawn((
                                            Button,
                                            Node {
                                                width: Val::Px(162.0),
                                                height: Val::Px(74.0),
                                                padding: UiRect::all(Val::Px(7.0)),
                                                flex_direction: FlexDirection::Column,
                                                justify_content: JustifyContent::SpaceBetween,
                                                border: UiRect::all(Val::Px(1.0)),
                                                ..default()
                                            },
                                            BackgroundColor(if ok { COL_BTN_BG } else { Color::srgba(0.08, 0.07, 0.06, 0.8) }),
                                            BorderColor(if ok { COL_GOLD } else { Color::srgb(0.30, 0.26, 0.20) }),
                                            HudAction::SendHomeCityCard(card.id),
                                        )).with_children(|b| {
                                            b.spawn((
                                                Text::new(format!("{} [{}]", card.name, card.badge)),
                                                TextFont { font: f_san.clone(), font_size: 12.5, ..default() },
                                                TextColor(if ok { COL_PARCHMENT } else { COL_MUTED }),
                                            ));
                                            b.spawn((
                                                Text::new(if used[card.id] { "Отправлено" } else { card.desc }),
                                                TextFont { font: f_san.clone(), font_size: 10.5, ..default() },
                                                TextColor(if ok { COL_GOLD } else { COL_MUTED }),
                                            ));
                                        });
                                    }
                                });
                            }
                            ActiveModal::Politician => {
                                let next_age = (age + 1).min(3);
                                box_n.spawn((
                                    Text::new(format!("ВЫБОР ПОЛИТИКА — ПЕРЕХОД В ЭПОХУ {}", AGE_ROMAN[next_age as usize])),
                                    TextFont { font: f_ser.clone(), font_size: 20.0, ..default() },
                                    TextColor(COL_GOLD),
                                ));
                                box_n.spawn(Node { flex_direction: FlexDirection::Row, column_gap: Val::Px(12.0), ..default() }).with_children(|row| {
                                    for pol in POLITICIANS.iter().filter(|x| x.target_age == next_age) {
                                        row.spawn((
                                            Button,
                                            Node {
                                                width: Val::Px(320.0),
                                                padding: UiRect::all(Val::Px(14.0)),
                                                flex_direction: FlexDirection::Column,
                                                row_gap: Val::Px(6.0),
                                                border: UiRect::all(Val::Px(1.5)),
                                                ..default()
                                            },
                                            BackgroundColor(COL_BTN_BG),
                                            BorderColor(COL_GOLD),
                                            HudAction::ChoosePolitician(pol.id),
                                        )).with_children(|b| {
                                            b.spawn((Text::new(pol.name), TextFont { font: f_ser.clone(), font_size: 17.0, ..default() }, TextColor(COL_GOLD)));
                                            b.spawn((Text::new(pol.desc), TextFont { font: f_san.clone(), font_size: 13.0, ..default() }, TextColor(COL_PARCHMENT)));
                                        });
                                    }
                                });
                            }
                            ActiveModal::Market => {
                                box_n.spawn((
                                    Text::new("КОЛОНИАЛЬНЫЙ РЫНОК — ОБМЕН РЕСУРСОВ"),
                                    TextFont { font: f_ser.clone(), font_size: 20.0, ..default() },
                                    TextColor(COL_GOLD),
                                ));
                                box_n.spawn(Node { flex_wrap: FlexWrap::Wrap, column_gap: Val::Px(10.0), row_gap: Val::Px(10.0), ..default() }).with_children(|row| {
                                    spawn_cmd_button(row, &f_san, "Купить 100 Еды", "120 Монет", HudAction::MarketTrade(true, ResType::Food), true);
                                    spawn_cmd_button(row, &f_san, "Купить 100 Дер.", "120 Монет", HudAction::MarketTrade(true, ResType::Wood), true);
                                    spawn_cmd_button(row, &f_san, "Продать 100 Еды", "+80 Монет", HudAction::MarketTrade(false, ResType::Food), true);
                                    spawn_cmd_button(row, &f_san, "Продать 100 Дер.", "+80 Монет", HudAction::MarketTrade(false, ResType::Wood), true);
                                });
                            }
                            ActiveModal::None => {}
                        }
                        box_n.spawn((
                            Button,
                            Node {
                                align_self: AlignSelf::FlexEnd,
                                padding: UiRect::axes(Val::Px(20.0), Val::Px(7.0)),
                                border: UiRect::all(Val::Px(1.0)),
                                ..default()
                            },
                            BackgroundColor(COL_BTN_BG),
                            BorderColor(COL_BRASS),
                            HudAction::CloseModal,
                        )).with_children(|b| {
                            b.spawn((Text::new("Закрыть [Esc]"), TextFont { font: f_san.clone(), font_size: 13.0, ..default() }, TextColor(COL_PARCHMENT)));
                        });
                    });
                });
            }
        }
    }

    // Refresh Live Minimap Texture at ~12 Hz
    hud.minimap_timer += dt;
    if hud.minimap_timer >= 0.085 {
        hud.minimap_timer = 0.0;
        if let Some(img) = images.get_mut(&hud.minimap_img) {
            let mut pixels = vec![0u8; MAP_W * MAP_H * 4];
            for z in 0..MAP_H {
                for x in 0..MAP_W {
                    let idx = Simulation::tile_idx(x, z);
                    let f = sim.fog[idx];
                    let (mut r, mut g, mut b) = match sim.terrain[idx] {
                        TerrainType::Water => (32u8, 86u8, 124u8),
                        TerrainType::Ford => (108, 128, 120),
                        TerrainType::Sand => (168, 152, 114),
                        TerrainType::Road => (148, 126, 94),
                        TerrainType::Hill => (92, 88, 82),
                        TerrainType::Dirt => (96, 84, 62),
                        TerrainType::Meadow => (74, 112, 54),
                        TerrainType::Grass => (56, 94, 46),
                    };
                    if f == 0 { r = 14; g = 16; b = 20; }
                    else if f == 1 { r /= 2; g /= 2; b /= 2; }
                    let o = idx * 4;
                    pixels[o] = r;
                    pixels[o + 1] = g;
                    pixels[o + 2] = b;
                    pixels[o + 3] = 255;
                }
            }
            let mut dot = |p: Vec2, col: [u8; 3], rad: isize| {
                let cx = p.x.round() as isize;
                let cz = p.y.round() as isize;
                for dz in -rad..=rad {
                    for dx in -rad..=rad {
                        let nx = cx + dx;
                        let nz = cz + dz;
                        if nx >= 0 && nz >= 0 && nx < MAP_W as isize && nz < MAP_H as isize {
                            let o = (nz as usize * MAP_W + nx as usize) * 4;
                            pixels[o] = col[0];
                            pixels[o + 1] = col[1];
                            pixels[o + 2] = col[2];
                        }
                    }
                }
            };
            for t in &sim.treasures {
                if !t.claimed { dot(t.pos, [235, 198, 65], 1); }
            }
            for b in &sim.buildings {
                let col = if b.owner == 0 { [90, 215, 110] } else { [225, 72, 62] };
                if b.owner == 0 || sim.is_visible(b.pos) { dot(b.pos, col, 1); }
            }
            for u in &sim.units {
                if u.owner == 0 {
                    dot(u.pos, [130, 245, 145], 0);
                } else if sim.is_visible(u.pos) {
                    let c = if u.owner == 1 { [245, 82, 72] } else { [220, 170, 70] };
                    dot(u.pos, c, 0);
                }
            }
            // Camera focus crosshair on minimap
            let fx = cam_state.focus.x.round() as isize;
            let fz = cam_state.focus.y.round() as isize;
            for d in -4..=4 {
                for &(px, pz) in &[(fx + d, fz - 3), (fx + d, fz + 3), (fx - 4, fz + (d * 3 / 4)), (fx + 4, fz + (d * 3 / 4))] {
                    if px >= 0 && pz >= 0 && px < MAP_W as isize && pz < MAP_H as isize {
                        let o = (pz as usize * MAP_W + px as usize) * 4;
                        pixels[o] = 248;
                        pixels[o + 1] = 238;
                        pixels[o + 2] = 205;
                    }
                }
            }
            img.data = Some(pixels);
        }
    }
}
