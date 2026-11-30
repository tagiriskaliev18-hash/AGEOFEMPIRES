use bevy::prelude::*;
use rand::{rngs::StdRng, Rng, SeedableRng};
use std::collections::VecDeque;

use crate::game_data::*;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum UnitState {
    Idle,
    Move,
    AttackMove,
    Gather,
    Build,
    Attack,
    ClaimTreasure,
    Wounded,
}

#[derive(Clone, Debug)]
pub struct Unit {
    pub id: u32,
    pub owner: i32, // 0 = player, 1 = AI, -1 = neutral guardian
    pub unit_type: UnitType,
    pub pos: Vec2,
    pub yaw: f32,
    pub hp: f32,
    pub max_hp: f32,
    pub state: UnitState,
    pub selected: bool,
    pub move_target: Vec2,
    pub target_unit_id: Option<u32>,
    pub target_building_id: Option<u32>,
    pub target_resource_id: Option<u32>,
    pub target_treasure_id: Option<u32>,
    pub attack_cd: f32,
    pub anim_time: f32,
    pub recoil_timer: f32,
    pub crackshot_cd: f32,
    pub guard_home: Vec2,
    pub speed_mult: f32,
    pub dmg_mult: f32,
    pub moving: bool,
}

#[derive(Clone, Debug)]
pub struct QueueItem {
    pub is_upgrade: bool,
    pub unit_type: UnitType,
    pub upgrade_id: usize,
    pub total_time: f32,
    pub remaining: f32,
}

#[derive(Clone, Debug)]
pub struct Building {
    pub id: u32,
    pub owner: i32,
    pub btype: BuildingType,
    pub pos: Vec2,
    pub yaw: f32,
    pub hp: f32,
    pub max_hp: f32,
    pub built: bool,
    pub build_progress: f32, // 0..1
    pub selected: bool,
    pub rally_point: Vec2,
    pub queue: VecDeque<QueueItem>,
    pub attack_cd: f32,
    pub trade_mode: ResType,
    pub socket_idx: Option<usize>,
    pub recoil_timer: f32,
}

#[derive(Clone, Debug)]
pub struct ResourceNode {
    pub id: u32,
    pub kind: ResourceKind,
    pub res_type: ResType,
    pub pos: Vec2,
    pub amount: f32,
    pub max_amount: f32,
    pub scale: f32,
    pub yaw: f32,
    pub variant: u8,
}

#[derive(Clone, Debug)]
pub struct Treasure {
    pub id: u32,
    pub pos: Vec2,
    pub res_type: ResType,
    pub amount: f32,
    pub claimed: bool,
    pub label: String,
    pub guardian_ids: Vec<u32>,
}

#[derive(Clone, Debug)]
pub struct TradeSocket {
    pub idx: usize,
    pub pos: Vec2,
    pub owner_building_id: Option<u32>,
}

#[derive(Clone, Debug)]
pub struct Stagecoach {
    pub t: f32, // 0..1 along trade route
    pub dir: f32,
    pub pos: Vec2,
    pub yaw: f32,
    pub passed_mask: u8,
}

#[derive(Clone, Debug)]
pub struct PendingShipment {
    pub card_id: usize,
    pub remaining: f32,
    pub total: f32,
}

#[derive(Clone, Debug)]
pub struct PlayerState {
    pub id: i32,
    pub civ: CivId,
    pub food: f32,
    pub wood: f32,
    pub coin: f32,
    pub xp: f32,
    pub age: i32,
    pub age_up_target: Option<i32>,
    pub age_up_politician: Option<usize>,
    pub age_up_remaining: f32,
    pub age_up_total: f32,
    pub shipments_earned: i32,
    pub shipments_available: i32,
    pub cards_used: [bool; 12],
    pub pending_shipments: Vec<PendingShipment>,
    pub upgrades_done: [bool; 6],
    pub minutemen_used: bool,
    pub wood_trickle: f32,
    pub gather_boost: f32,
    pub pop_used: i32,
    pub pop_cap: i32,
    pub kills: i32,
}

impl PlayerState {
    pub fn new(id: i32, civ: CivId) -> Self {
        let def = &CIV_DEFS[civ.index()];
        Self {
            id,
            civ,
            food: def.start_food,
            wood: def.start_wood,
            coin: def.start_coin,
            xp: 0.0,
            age: 1,
            age_up_target: None,
            age_up_politician: None,
            age_up_remaining: 0.0,
            age_up_total: 0.0,
            shipments_earned: 0,
            shipments_available: 1, // Start with 1 Home City shipment ready soon/immediately!
            cards_used: [false; 12],
            pending_shipments: Vec::new(),
            upgrades_done: [false; 6],
            minutemen_used: false,
            wood_trickle: 0.0,
            gather_boost: 1.0,
            pop_used: 0,
            pop_cap: 10,
            kills: 0,
        }
    }

    pub fn can_afford(&self, c: Cost) -> bool {
        self.food >= c.food && self.wood >= c.wood && self.coin >= c.coin
    }

    pub fn spend(&mut self, c: Cost) {
        self.food = (self.food - c.food).max(0.0);
        self.wood = (self.wood - c.wood).max(0.0);
        self.coin = (self.coin - c.coin).max(0.0);
    }

    pub fn add_res(&mut self, r: ResType, amount: f32) {
        match r {
            ResType::Food => self.food += amount,
            ResType::Wood => self.wood += amount,
            ResType::Coin => self.coin += amount,
            ResType::Xp => {
                let mult = CIV_DEFS[self.civ.index()].xp_mult;
                self.xp += amount * mult;
                loop {
                    let need = xp_needed_for_shipment(self.shipments_earned);
                    if self.xp >= need {
                        self.xp -= need;
                        self.shipments_earned += 1;
                        self.shipments_available += 1;
                    } else {
                        break;
                    }
                }
            }
        }
    }
}

#[derive(Clone, Debug)]
pub enum SimEvent {
    MusketVolley { from: Vec3, to: Vec3, owner: i32, crackshot: bool },
    CannonShot { from: Vec3, to: Vec3, owner: i32 },
    CannonImpact { pos: Vec3, splash: f32, in_water: bool },
    MeleeHit { pos: Vec3 },
    BuildingHit { pos: Vec3 },
    BuildingCollapsed { pos: Vec3, size: f32 },
    UnitDied { pos: Vec3 },
    AgeUp { owner: i32, new_age: i32 },
    ShipmentArrived { owner: i32, card_name: String },
    TreasureClaimed { pos: Vec3, label: String, owner: i32 },
    UnitTrained { owner: i32 },
    BuildingPlaced { owner: i32 },
    Toast { text: String, is_alert: bool },
}

#[derive(Clone, Debug)]
pub struct ActiveProjectile {
    pub from: Vec3,
    pub to: Vec3,
    pub elapsed: f32,
    pub duration: f32,
    pub arc_height: f32,
    pub owner: i32,
    pub damage: f32,
    pub splash: f32,
    pub is_cannon: bool,
    pub bonus_vs_building: f32,
    pub bonus_vs_inf: f32,
    pub target_unit_id: Option<u32>,
    pub target_building_id: Option<u32>,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum MatchStatus {
    Title,
    Playing,
    Victory,
    Defeat,
}

#[derive(Resource)]
pub struct Simulation {
    pub status: MatchStatus,
    pub paused: bool,
    pub time: f32,
    pub difficulty: Difficulty,
    pub players: [PlayerState; 2],
    pub terrain: Vec<TerrainType>,
    pub heights: Vec<f32>,
    pub fog: Vec<u8>, // 0=unexplored, 1=explored, 2=visible
    pub fog_timer: f32,
    pub fog_dirty: bool,
    pub map_version: u32,
    pub units: Vec<Unit>,
    pub buildings: Vec<Building>,
    pub resources: Vec<ResourceNode>,
    pub treasures: Vec<Treasure>,
    pub trade_route: Vec<Vec2>,
    pub trade_sockets: Vec<TradeSocket>,
    pub stagecoach: Stagecoach,
    pub projectiles: Vec<ActiveProjectile>,
    pub events: Vec<SimEvent>,
    pub next_id: u32,
    pub p0_base: Vec2,
    pub p1_base: Vec2,
    pub ai_timer: f32,
    pub ai_raid_timer: f32,
    pub rng: StdRng,
    pub water_level: f32,
}

impl Default for Simulation {
    fn default() -> Self {
        let mut s = Self {
            status: MatchStatus::Title,
            paused: true,
            time: 0.0,
            difficulty: Difficulty::Medium,
            players: [PlayerState::new(0, CivId::British), PlayerState::new(1, CivId::French)],
            terrain: vec![TerrainType::Grass; MAP_W * MAP_H],
            heights: vec![0.4; MAP_W * MAP_H],
            fog: vec![2; MAP_W * MAP_H],
            fog_timer: 0.0,
            fog_dirty: true,
            map_version: 0,
            units: Vec::new(),
            buildings: Vec::new(),
            resources: Vec::new(),
            treasures: Vec::new(),
            trade_route: Vec::new(),
            trade_sockets: Vec::new(),
            stagecoach: Stagecoach { t: 0.1, dir: 1.0, pos: Vec2::ZERO, yaw: 0.0, passed_mask: 0 },
            projectiles: Vec::new(),
            events: Vec::new(),
            next_id: 1,
            p0_base: Vec2::new(16.0, 68.0),
            p1_base: Vec2::new(68.0, 16.0),
            ai_timer: 0.0,
            ai_raid_timer: 55.0,
            rng: StdRng::seed_from_u64(1776),
            water_level: 0.05,
        };
        s.start_new_match(CivId::British, CivId::French, Difficulty::Medium, 1776, MatchStatus::Title);
        s
    }
}

impl Simulation {
    pub fn alloc_id(&mut self) -> u32 {
        let id = self.next_id;
        self.next_id += 1;
        id
    }

    pub fn tile_idx(x: usize, y: usize) -> usize {
        y * MAP_W + x
    }

    pub fn sample_height(&self, x: f32, z: f32) -> f32 {
        let fx = x.clamp(0.0, (MAP_W - 1) as f32 - 0.001);
        let fz = z.clamp(0.0, (MAP_H - 1) as f32 - 0.001);
        let x0 = fx.floor() as usize;
        let z0 = fz.floor() as usize;
        let x1 = (x0 + 1).min(MAP_W - 1);
        let z1 = (z0 + 1).min(MAP_H - 1);
        let tx = fx - x0 as f32;
        let tz = fz - z0 as f32;
        let h00 = self.heights[Self::tile_idx(x0, z0)];
        let h10 = self.heights[Self::tile_idx(x1, z0)];
        let h01 = self.heights[Self::tile_idx(x0, z1)];
        let h11 = self.heights[Self::tile_idx(x1, z1)];
        let a = h00 + (h10 - h00) * tx;
        let b = h01 + (h11 - h01) * tx;
        a + (b - a) * tz
    }

    pub fn terrain_at(&self, x: f32, z: f32) -> TerrainType {
        let ix = (x.round() as isize).clamp(0, (MAP_W - 1) as isize) as usize;
        let iz = (z.round() as isize).clamp(0, (MAP_H - 1) as isize) as usize;
        self.terrain[Self::tile_idx(ix, iz)]
    }

    pub fn is_walkable(&self, x: f32, z: f32) -> bool {
        if x < 2.0 || z < 2.0 || x > (MAP_W as f32 - 2.0) || z > (MAP_H as f32 - 2.0) {
            return false;
        }
        let t = self.terrain_at(x, z);
        t != TerrainType::Water && t != TerrainType::Hill
    }

    pub fn world_pos(&self, p: Vec2) -> Vec3 {
        Vec3::new(p.x, self.sample_height(p.x, p.y).max(self.water_level - 0.15), p.y)
    }

    pub fn start_new_match(&mut self, p_civ: CivId, ai_civ: CivId, diff: Difficulty, seed: u64, status: MatchStatus) {
        self.rng = StdRng::seed_from_u64(seed);
        self.status = status;
        self.paused = status == MatchStatus::Title;
        self.time = 0.0;
        self.difficulty = diff;
        self.players = [PlayerState::new(0, p_civ), PlayerState::new(1, ai_civ)];
        self.units.clear();
        self.buildings.clear();
        self.resources.clear();
        self.treasures.clear();
        self.trade_route.clear();
        self.trade_sockets.clear();
        self.projectiles.clear();
        self.events.clear();
        self.next_id = 1;
        self.ai_timer = 1.5;
        self.ai_raid_timer = match diff {
            Difficulty::Easy => 95.0,
            Difficulty::Medium => 65.0,
            Difficulty::Hard => 42.0,
        };
        self.p0_base = Vec2::new(17.0, 66.0);
        self.p1_base = Vec2::new(66.0, 17.0);

        self.generate_map();
        self.spawn_starting_forces();
        self.update_pop_caps();
        self.fog = if status == MatchStatus::Title {
            vec![2; MAP_W * MAP_H]
        } else {
            vec![0; MAP_W * MAP_H]
        };
        if status != MatchStatus::Title {
            self.recompute_fog();
        }
        self.fog_dirty = true;
        self.map_version = self.map_version.wrapping_add(1);
    }

    fn generate_map(&mut self) {
        self.terrain.fill(TerrainType::Grass);
        self.heights.fill(0.45);

        // Trade route curving gracefully across the western-north-eastern frontier
        let route_pts = [
            Vec2::new(7.0, 26.0),
            Vec2::new(20.0, 32.0),
            Vec2::new(34.0, 38.0),
            Vec2::new(42.0, 42.0), // central stone ford!
            Vec2::new(50.0, 46.0),
            Vec2::new(62.0, 54.0),
            Vec2::new(75.0, 60.0),
        ];
        self.trade_route.clear();
        for seg in 0..(route_pts.len() - 1) {
            let a = route_pts[seg];
            let b = route_pts[seg + 1];
            for k in 0..8 {
                let t = k as f32 / 8.0;
                self.trade_route.push(a.lerp(b, t));
            }
        }
        self.trade_route.push(*route_pts.last().unwrap());

        let dist_to_route = |p: Vec2, route: &[Vec2]| -> f32 {
            let mut best = 1e9f32;
            for &rp in route {
                best = best.min(p.distance(rp));
            }
            best
        };

        // Sculpt New World valley heightfield, winding river (NW -> SE), two shallow stone fords, coastal hills
        for z in 0..MAP_H {
            for x in 0..MAP_W {
                let fx = x as f32;
                let fz = z as f32;
                let p = Vec2::new(fx, fz);

                // Gentle rolling meadow undulation
                let n1 = (fx * 0.09).sin() * (fz * 0.08).cos() * 0.42;
                let n2 = (fx * 0.21 + 1.3).cos() * (fz * 0.19 - 0.7).sin() * 0.16;
                let mut h = 0.58 + n1 + n2;

                // Flatten base plateaus cleanly so buildings never float
                let d_p0 = p.distance(self.p0_base);
                let d_p1 = p.distance(self.p1_base);
                if d_p0 < 14.0 {
                    let f = ((14.0 - d_p0) / 7.0).clamp(0.0, 1.0);
                    h = h * (1.0 - f) + 0.65 * f;
                }
                if d_p1 < 14.0 {
                    let f = ((14.0 - d_p1) / 7.0).clamp(0.0, 1.0);
                    h = h * (1.0 - f) + 0.65 * f;
                }

                // Scenic perimeter ridges & rocky corner mesas
                let edge = (fx.min(MAP_W as f32 - 1.0 - fx)).min(fz.min(MAP_H as f32 - 1.0 - fz));
                let mut tt = if (n1 + n2) > 0.18 { TerrainType::Meadow } else { TerrainType::Grass };
                if edge < 4.5 {
                    let rise = ((4.5 - edge) / 4.5).powf(1.6) * 2.7;
                    h += rise;
                    if edge < 2.4 {
                        tt = TerrainType::Hill;
                    }
                }

                // Scenic twin rocky bluffs near corners
                for &(hx, hz, hr) in &[(13.0f32, 13.0f32, 5.5f32), (71.0, 71.0, 5.5)] {
                    let dh = p.distance(Vec2::new(hx, hz));
                    if dh < hr {
                        let t = (1.0 - dh / hr).powf(1.4);
                        h += t * 2.5;
                        if dh < hr * 0.65 {
                            tt = TerrainType::Hill;
                        }
                    }
                }

                // Winding colonial river cutting diagonally from (12, 8) -> (42, 42) -> (74, 76)
                let diag = (fx - fz) + (fx * 0.11).sin() * 5.2 + (fz * 0.08).cos() * 3.1;
                let river_dist = diag.abs();
                let ford_center = p.distance(Vec2::new(42.0, 42.0));
                let ford_north = p.distance(Vec2::new(26.0, 22.0));
                let ford_south = p.distance(Vec2::new(58.0, 61.0));
                let ford_d = ford_center.min(ford_north).min(ford_south);
                let ford_blend = ((4.6 - ford_d) / 2.2).clamp(0.0, 1.0);

                if river_dist < 5.6 && d_p0 > 13.0 && d_p1 > 13.0 {
                    if ford_blend > 0.35 && river_dist < 4.5 {
                        // Smoothly ramped shallow stone ford crossing
                        let bank_t = (river_dist / 4.5).clamp(0.0, 1.0);
                        h = 0.08 + bank_t * bank_t * 0.36;
                        tt = TerrainType::Ford;
                    } else if river_dist < 3.05 {
                        let depth_f = (1.0 - river_dist / 3.05).clamp(0.0, 1.0);
                        let raw_h = -0.16 - depth_f * 0.78;
                        h = raw_h * (1.0 - ford_blend * 0.75) + 0.06 * (ford_blend * 0.75);
                        tt = TerrainType::Water;
                    } else if river_dist < 4.5 {
                        let t = (river_dist - 3.05) / 1.45;
                        h = -0.10 + t * 0.56;
                        tt = TerrainType::Sand;
                    } else {
                        tt = TerrainType::Dirt;
                    }
                }

                // Cobbled Trade Route road
                let rd = dist_to_route(p, &self.trade_route);
                if rd < 1.65 && tt != TerrainType::Water && tt != TerrainType::Hill {
                    if tt != TerrainType::Ford {
                        tt = TerrainType::Road;
                        h = h * 0.6 + 0.56 * 0.4;
                    }
                }

                let idx = Self::tile_idx(x, z);
                self.heights[idx] = h;
                self.terrain[idx] = tt;
            }
        }

        // 3 Trading Post sockets along the Trade Route
        let socket_positions = [Vec2::new(22.0, 35.0), Vec2::new(47.0, 42.0), Vec2::new(63.0, 51.0)];
        for (i, pos) in socket_positions.into_iter().enumerate() {
            self.trade_sockets.push(TradeSocket {
                idx: i,
                pos,
                owner_building_id: None,
            });
        }
        self.stagecoach = Stagecoach {
            t: 0.08,
            dir: 1.0,
            pos: self.trade_route[0],
            yaw: 0.0,
            passed_mask: 0,
        };

        // Forests (clusters of realistic Poly Haven conifers & oaks)
        let forest_centers = [
            Vec2::new(9.0, 57.0), Vec2::new(26.0, 75.0), Vec2::new(11.0, 75.0),
            Vec2::new(74.0, 26.0), Vec2::new(57.0, 9.0), Vec2::new(74.0, 10.0),
            Vec2::new(28.0, 54.0), Vec2::new(54.0, 28.0), Vec2::new(36.0, 66.0),
            Vec2::new(48.0, 18.0), Vec2::new(18.0, 42.0), Vec2::new(66.0, 42.0),
        ];
        for center in forest_centers {
            for _ in 0..14 {
                let ang = self.rng.gen_range(0.0..std::f32::consts::TAU);
                let rad = self.rng.gen_range(1.2..6.5);
                let p = center + Vec2::new(ang.cos() * rad, ang.sin() * rad);
                if self.is_clear_for_prop(p, 1.35) && p.distance(self.p0_base) > 7.5 && p.distance(self.p1_base) > 7.5 {
                    let id = self.alloc_id();
                    let variant = self.rng.gen_range(0..3);
                    let scale = self.rng.gen_range(0.82..1.25);
                    let yaw = self.rng.gen_range(0.0..std::f32::consts::TAU);
                    self.resources.push(ResourceNode {
                        id,
                        kind: ResourceKind::Tree,
                        res_type: ResType::Wood,
                        pos: p,
                        amount: 320.0,
                        max_amount: 320.0,
                        scale,
                        yaw,
                        variant,
                    });
                }
            }
        }

        // Silver/Gold Mines (near each base + contested valley mines)
        let mine_spots = [
            Vec2::new(24.0, 62.0), Vec2::new(10.0, 62.0),
            Vec2::new(60.0, 22.0), Vec2::new(73.0, 22.0),
            Vec2::new(33.0, 50.0), Vec2::new(51.0, 33.0),
        ];
        for p in mine_spots {
            let id = self.alloc_id();
            let yaw = self.rng.gen_range(0.0..std::f32::consts::TAU);
            self.resources.push(ResourceNode {
                id,
                kind: ResourceKind::Mine,
                res_type: ResType::Coin,
                pos: p,
                amount: 2200.0,
                max_amount: 2200.0,
                scale: 1.0,
                yaw,
                variant: 0,
            });
        }

        // Bison herds (for authentic AoE3 frontier hunting!)
        let herd_centers = [
            Vec2::new(15.0, 56.0), Vec2::new(28.0, 68.0),
            Vec2::new(68.0, 28.0), Vec2::new(56.0, 15.0),
            Vec2::new(35.0, 28.0), Vec2::new(49.0, 56.0),
        ];
        for hc in herd_centers {
            for k in 0..4 {
                let p = hc + Vec2::new((k as f32 - 1.5) * 1.15, (k % 2) as f32 * 1.1 - 0.5);
                if self.is_walkable(p.x, p.y) {
                    let id = self.alloc_id();
                    let yaw = self.rng.gen_range(0.0..std::f32::consts::TAU);
                    self.resources.push(ResourceNode {
                        id,
                        kind: ResourceKind::Bison,
                        res_type: ResType::Food,
                        pos: p,
                        amount: 400.0,
                        max_amount: 400.0,
                        scale: self.rng.gen_range(0.92..1.12),
                        yaw,
                        variant: 0,
                    });
                }
            }
        }

        // Berry groves near bases
        for p in [Vec2::new(12.5, 70.0), Vec2::new(14.0, 71.5), Vec2::new(71.5, 13.0), Vec2::new(70.0, 11.5)] {
            let id = self.alloc_id();
            self.resources.push(ResourceNode {
                id,
                kind: ResourceKind::Berries,
                res_type: ResType::Food,
                pos: p,
                amount: 450.0,
                max_amount: 450.0,
                scale: 1.0,
                yaw: 0.0,
                variant: 0,
            });
        }

        // 6 Guarded Frontier Treasures
        let treasure_specs = [
            (Vec2::new(26.0, 50.0), ResType::Coin, 180.0, "+180 Монет (Сундук конкистадоров)", UnitType::GuardianWolf, 2),
            (Vec2::new(32.0, 61.0), ResType::Wood, 200.0, "+200 Дерева (Заброшенная лесопилка)", UnitType::GuardianWolf, 2),
            (Vec2::new(41.0, 53.0), ResType::Xp, 220.0, "+220 XP (Карта Нового Света)", UnitType::GuardianOutlaw, 2),
            (Vec2::new(43.0, 31.0), ResType::Food, 240.0, "+240 Еды (Королевский обоз)", UnitType::GuardianOutlaw, 2),
            (Vec2::new(56.0, 38.0), ResType::Coin, 260.0, "+260 Монет (Пиратский тайник)", UnitType::GuardianOutlaw, 2),
            (Vec2::new(34.0, 21.0), ResType::Xp, 260.0, "+260 XP (Древний обелиск)", UnitType::GuardianWolf, 2),
        ];
        for (pos, res_type, amount, label, gtype, gcount) in treasure_specs {
            let mut g_ids = Vec::new();
            for gi in 0..gcount {
                let gpos = pos + Vec2::new(if gi == 0 { -1.3 } else { 1.3 }, 0.9);
                let gid = self.spawn_unit(-1, gtype, gpos);
                g_ids.push(gid);
            }
            let tid = self.alloc_id();
            self.treasures.push(Treasure {
                id: tid,
                pos,
                res_type,
                amount,
                claimed: false,
                label: label.to_string(),
                guardian_ids: g_ids,
            });
        }
    }

    fn is_clear_for_prop(&self, p: Vec2, min_dist: f32) -> bool {
        if !self.is_walkable(p.x, p.y) {
            return false;
        }
        let t = self.terrain_at(p.x, p.y);
        if t == TerrainType::Road || t == TerrainType::Ford || t == TerrainType::Sand {
            return false;
        }
        for s in &self.trade_sockets {
            if s.pos.distance(p) < 4.5 {
                return false;
            }
        }
        for r in &self.resources {
            if r.pos.distance(p) < min_dist {
                return false;
            }
        }
        true
    }

    fn spawn_starting_forces(&mut self) {
        let bases = [self.p0_base, self.p1_base];
        for owner in 0..2 {
            let base = bases[owner as usize];
            let dir = if owner == 0 { Vec2::new(1.0, -1.0).normalize() } else { Vec2::new(-1.0, 1.0).normalize() };
            let yaw = if owner == 0 { 0.45 } else { -2.65 };

            // Starting Town Center
            self.spawn_building(owner, BuildingType::TownCenter, base, yaw, true, None);
            // Starting scenic colonial House/Manor + Mill beside TC so the town immediately feels alive!
            let h_pos = base + Vec2::new(-4.8 * dir.x.signum(), -1.5 * dir.y.signum());
            self.spawn_building(owner, BuildingType::House, h_pos, yaw + 0.25, true, None);

            // 5 Settlers + 1 Explorer + 3 Colonial Musketeer honor guard
            for i in 0..5 {
                let ang = i as f32 * 0.72 - 1.2;
                let sp = base + Vec2::new(ang.cos() * 3.8, ang.sin() * 3.8);
                self.spawn_unit(owner, UnitType::Settler, sp);
            }
            self.spawn_unit(owner, UnitType::Explorer, base + dir * 4.5);

            // Starting Resource Crates right beside Town Center (classic AoE III!)
            for (ci, (rt, amt)) in [(ResType::Wood, 150.0), (ResType::Food, 150.0), (ResType::Coin, 100.0)].into_iter().enumerate() {
                let cp = base + Vec2::new(2.2 + ci as f32 * 1.05, 3.2);
                let id = self.alloc_id();
                self.resources.push(ResourceNode {
                    id,
                    kind: ResourceKind::Crate,
                    res_type: rt,
                    pos: cp,
                    amount: amt,
                    max_amount: amt,
                    scale: 1.0,
                    yaw: ci as f32 * 0.5,
                    variant: ci as u8,
                });
            }
        }
    }

    /// Populates a dramatic colonial town + black-powder battle for automated visual QC (`--capture-showcase`).
    pub fn setup_showcase_battle(&mut self) {
        self.start_new_match(CivId::British, CivId::French, Difficulty::Medium, 1776, MatchStatus::Playing);
        self.fog.fill(2); // Full sunlit reveal for showcase screenshots
        self.fog_dirty = true;
        self.players[0].age = 3;
        self.players[0].food = 1450.0;
        self.players[0].wood = 1120.0;
        self.players[0].coin = 890.0;
        self.players[0].shipments_available = 2;

        // Build a complete picturesque colonial town around p0_base (17, 66)
        let b0 = self.p0_base;
        self.spawn_building(0, BuildingType::Mill, b0 + Vec2::new(-6.2, 4.5), 0.25, true, None);
        self.spawn_building(0, BuildingType::Market, b0 + Vec2::new(6.0, 3.8), -0.35, true, None);
        self.spawn_building(0, BuildingType::Barracks, b0 + Vec2::new(6.8, -4.2), 0.4, true, None);
        self.spawn_building(0, BuildingType::Stable, b0 + Vec2::new(-1.5, -6.8), 0.15, true, None);
        self.spawn_building(0, BuildingType::Foundry, b0 + Vec2::new(2.2, 7.6), -0.2, true, None);
        self.spawn_building(0, BuildingType::Outpost, Vec2::new(31.5, 49.0), 0.7, true, None);
        let fort_id = self.spawn_building(0, BuildingType::Fort, Vec2::new(34.0, 44.5), 0.78, true, None);
        if let Some(f) = self.buildings.iter_mut().find(|b| b.id == fort_id) {
            f.hp = f.max_hp * 0.52; // Smoking battle-damaged fort!
        }
        // Own the central Trading Post
        let tp_pos = self.trade_sockets[1].pos;
        let tp_id = self.spawn_building(0, BuildingType::TradingPost, tp_pos, -0.5, true, Some(1));
        self.trade_sockets[1].owner_building_id = Some(tp_id);

        // Battle at the central stone ford (42, 42): British line vs French line!
        for i in 0..8 {
            let offset = Vec2::new((i as f32 - 3.5) * 0.95, -(i as f32 - 3.5) * 0.55);
            let uid = self.spawn_unit(0, UnitType::Musketeer, Vec2::new(36.5, 47.0) + offset);
            if let Some(u) = self.units.iter_mut().find(|u| u.id == uid) {
                u.state = UnitState::AttackMove;
                u.move_target = Vec2::new(47.0, 37.0);
                u.attack_cd = (i as f32) * 0.08;
            }
        }
        for i in 0..4 {
            let uid = self.spawn_unit(0, UnitType::Hussar, Vec2::new(39.0 + i as f32 * 1.15, 45.0 + i as f32 * 0.5));
            if let Some(u) = self.units.iter_mut().find(|u| u.id == uid) {
                u.state = UnitState::AttackMove;
                u.move_target = Vec2::new(46.0, 38.0);
            }
        }
        for i in 0..2 {
            let uid = self.spawn_unit(0, UnitType::Falconet, Vec2::new(34.5 + i as f32 * 2.4, 49.5 + i as f32 * 1.4));
            if let Some(u) = self.units.iter_mut().find(|u| u.id == uid) {
                u.state = UnitState::AttackMove;
                u.move_target = Vec2::new(47.0, 37.0);
                u.attack_cd = 0.05 + i as f32 * 0.15;
            }
        }

        // French defenders across the river ford
        let enemy_outpost = self.spawn_building(1, BuildingType::Outpost, Vec2::new(47.5, 36.5), -2.3, true, None);
        if let Some(b) = self.buildings.iter_mut().find(|b| b.id == enemy_outpost) {
            b.hp = b.max_hp * 0.45;
        }
        for i in 0..8 {
            let offset = Vec2::new((i as f32 - 3.5) * 0.95, -(i as f32 - 3.5) * 0.55);
            let uid = self.spawn_unit(1, UnitType::Musketeer, Vec2::new(45.5, 38.5) + offset);
            if let Some(u) = self.units.iter_mut().find(|u| u.id == uid) {
                u.state = UnitState::AttackMove;
                u.move_target = Vec2::new(36.0, 47.0);
                u.attack_cd = (i as f32) * 0.08;
            }
        }
        for i in 0..3 {
            let uid = self.spawn_unit(1, UnitType::Hussar, Vec2::new(44.0 + i as f32 * 1.1, 36.0 + i as f32 * 0.6));
            if let Some(u) = self.units.iter_mut().find(|u| u.id == uid) {
                u.state = UnitState::AttackMove;
                u.move_target = Vec2::new(38.0, 45.0);
            }
        }
        for i in 0..3 {
            self.spawn_unit(1, UnitType::Pikeman, Vec2::new(43.2 + i as f32 * 0.95, 40.2 - i as f32 * 0.55));
        }
        self.spawn_unit(1, UnitType::Falconet, Vec2::new(49.0, 35.0));

        // Select some player troops at base for clean HUD showcase
        for u in &mut self.units {
            if u.owner == 0 && u.unit_type == UnitType::Musketeer {
                u.selected = true;
            }
        }
        self.update_pop_caps();
    }

    pub fn spawn_unit(&mut self, owner: i32, utype: UnitType, pos: Vec2) -> u32 {
        let def = &UNIT_DEFS[utype.index()];
        let mut hp = def.hp;
        let mut dmg_mult = 1.0f32;
        if owner == 0 || owner == 1 {
            let p = &self.players[owner as usize];
            let cdef = &CIV_DEFS[p.civ.index()];
            if utype == UnitType::Musketeer {
                dmg_mult *= cdef.musk_mult;
            }
            if utype == UnitType::Hussar {
                dmg_mult *= cdef.hussar_mult;
            }
            if utype == UnitType::Pikeman {
                dmg_mult *= cdef.pike_mult;
            }
            if utype == UnitType::Explorer {
                dmg_mult *= cdef.exp_mult;
                hp *= cdef.exp_mult;
            }
            if p.upgrades_done[3] && (def.is_heavy_inf || def.is_light_inf) {
                hp *= 1.2;
                dmg_mult *= 1.2;
            }
            if p.upgrades_done[4] && def.is_cavalry {
                hp *= 1.2;
                dmg_mult *= 1.2;
            }
            if p.upgrades_done[5] && def.is_artillery {
                dmg_mult *= 1.25;
            }
        }
        let id = self.alloc_id();
        self.units.push(Unit {
            id,
            owner,
            unit_type: utype,
            pos: Vec2::new(pos.x.clamp(2.5, MAP_W as f32 - 2.5), pos.y.clamp(2.5, MAP_H as f32 - 2.5)),
            yaw: if owner == 0 { 0.78 } else { -2.35 },
            hp,
            max_hp: hp,
            state: UnitState::Idle,
            selected: false,
            move_target: pos,
            target_unit_id: None,
            target_building_id: None,
            target_resource_id: None,
            target_treasure_id: None,
            attack_cd: 0.0,
            anim_time: self.rng.gen_range(0.0..6.28),
            recoil_timer: 0.0,
            crackshot_cd: 0.0,
            guard_home: pos,
            speed_mult: 1.0,
            dmg_mult,
            moving: false,
        });
        id
    }

    pub fn spawn_building(
        &mut self,
        owner: i32,
        btype: BuildingType,
        pos: Vec2,
        yaw: f32,
        built: bool,
        socket_idx: Option<usize>,
    ) -> u32 {
        let def = &BUILDING_DEFS[btype.index()];
        let id = self.alloc_id();
        let rally = pos + if owner == 0 { Vec2::new(2.8, -2.8) } else { Vec2::new(-2.8, 2.8) };
        self.buildings.push(Building {
            id,
            owner,
            btype,
            pos,
            yaw,
            hp: if built { def.hp } else { def.hp * 0.15 },
            max_hp: def.hp,
            built,
            build_progress: if built { 1.0 } else { 0.08 },
            selected: false,
            rally_point: rally,
            queue: VecDeque::new(),
            attack_cd: 0.0,
            trade_mode: ResType::Xp,
            socket_idx,
            recoil_timer: 0.0,
        });
        id
    }

    pub fn update_pop_caps(&mut self) {
        for p in &mut self.players {
            p.pop_used = 0;
            p.pop_cap = 0;
        }
        for u in &self.units {
            if u.owner == 0 || u.owner == 1 {
                self.players[u.owner as usize].pop_used += UNIT_DEFS[u.unit_type.index()].pop;
            }
        }
        for b in &self.buildings {
            if b.built && (b.owner == 0 || b.owner == 1) {
                self.players[b.owner as usize].pop_cap += BUILDING_DEFS[b.btype.index()].pop_provide;
            }
        }
        for p in &mut self.players {
            p.pop_cap = p.pop_cap.clamp(10, POP_HARD_CAP);
        }
    }

    pub fn recompute_fog(&mut self) {
        if self.status == MatchStatus::Title {
            self.fog.fill(2);
            self.fog_dirty = true;
            return;
        }
        for f in &mut self.fog {
            if *f == 2 {
                *f = 1;
            }
        }
        let mut reveal = |pos: Vec2, r: f32| {
            let r2 = r * r;
            let x0 = ((pos.x - r).floor() as isize).max(0) as usize;
            let x1 = ((pos.x + r).ceil() as isize).min(MAP_W as isize - 1) as usize;
            let z0 = ((pos.y - r).floor() as isize).max(0) as usize;
            let z1 = ((pos.y + r).ceil() as isize).min(MAP_H as isize - 1) as usize;
            for z in z0..=z1 {
                for x in x0..=x1 {
                    let dx = x as f32 - pos.x;
                    let dz = z as f32 - pos.y;
                    if dx * dx + dz * dz <= r2 {
                        self.fog[Self::tile_idx(x, z)] = 2;
                    }
                }
            }
        };
        for u in &self.units {
            if u.owner == 0 {
                reveal(u.pos, UNIT_DEFS[u.unit_type.index()].sight);
            }
        }
        for b in &self.buildings {
            if b.owner == 0 {
                let s = BUILDING_DEFS[b.btype.index()].sight * if b.built { 1.0 } else { 0.6 };
                reveal(b.pos, s);
            }
        }
        self.fog_dirty = true;
    }

    pub fn is_visible(&self, pos: Vec2) -> bool {
        let ix = (pos.x.round() as isize).clamp(0, MAP_W as isize - 1) as usize;
        let iz = (pos.y.round() as isize).clamp(0, MAP_H as isize - 1) as usize;
        self.fog[Self::tile_idx(ix, iz)] == 2
    }

    // -----------------------------------------------------------------------
    // PLAYER COMMANDS
    // -----------------------------------------------------------------------

    pub fn can_place_building(&self, owner: i32, btype: BuildingType, pos: Vec2) -> (bool, Option<usize>, Vec2) {
        if btype == BuildingType::TradingPost {
            for s in &self.trade_sockets {
                if s.owner_building_id.is_none() && s.pos.distance(pos) < 5.5 {
                    return (true, Some(s.idx), s.pos);
                }
            }
            return (false, None, pos);
        }
        let def = &BUILDING_DEFS[btype.index()];
        if !self.is_walkable(pos.x, pos.y) {
            return (false, None, pos);
        }
        let t = self.terrain_at(pos.x, pos.y);
        if t == TerrainType::Water || t == TerrainType::Ford || t == TerrainType::Hill {
            return (false, None, pos);
        }
        for b in &self.buildings {
            let min_d = (def.size + BUILDING_DEFS[b.btype.index()].size) * 0.85;
            if b.pos.distance(pos) < min_d {
                return (false, None, pos);
            }
        }
        let _ = owner;
        (true, None, pos)
    }

    pub fn place_building(&mut self, owner: i32, btype: BuildingType, pos: Vec2) -> Option<u32> {
        let p = &self.players[owner as usize];
        let def = &BUILDING_DEFS[btype.index()];
        if def.card_only || p.age < def.age_req {
            return None;
        }
        let mut cost = def.cost;
        if btype == BuildingType::House {
            cost.wood = CIV_DEFS[p.civ.index()].house_wood_cost;
        }
        if !p.can_afford(cost) {
            if owner == 0 {
                self.events.push(SimEvent::Toast {
                    text: "Недостаточно ресурсов для постройки!".into(),
                    is_alert: true,
                });
            }
            return None;
        }
        let (ok, sock_idx, final_pos) = self.can_place_building(owner, btype, pos);
        if !ok {
            if owner == 0 {
                self.events.push(SimEvent::Toast {
                    text: if btype == BuildingType::TradingPost {
                        "Факторию нужно строить на площадке Торгового пути!".into()
                    } else {
                        "Нельзя построить здесь!".into()
                    },
                    is_alert: true,
                });
            }
            return None;
        }
        self.players[owner as usize].spend(cost);
        let yaw = if owner == 0 { 0.45 } else { -2.65 };
        let bid = self.spawn_building(owner, btype, final_pos, yaw, false, sock_idx);
        if let Some(si) = sock_idx {
            self.trade_sockets[si].owner_building_id = Some(bid);
        }
        // Assign selected settlers (or nearest idle settler for AI) to build
        let mut assigned = false;
        for u in &mut self.units {
            if u.owner == owner && u.unit_type == UnitType::Settler && (owner == 1 || u.selected) {
                u.state = UnitState::Build;
                u.target_building_id = Some(bid);
                u.move_target = final_pos;
                assigned = true;
                if owner == 1 {
                    break;
                }
            }
        }
        if !assigned {
            if let Some(u) = self.units.iter_mut().filter(|u| u.owner == owner && u.unit_type == UnitType::Settler)
                .min_by(|a, b| a.pos.distance_squared(final_pos).total_cmp(&b.pos.distance_squared(final_pos)))
            {
                u.state = UnitState::Build;
                u.target_building_id = Some(bid);
                u.move_target = final_pos;
            }
        }
        self.events.push(SimEvent::BuildingPlaced { owner });
        Some(bid)
    }

    pub fn queue_unit(&mut self, building_id: u32, utype: UnitType) -> bool {
        let Some(bi) = self.buildings.iter().position(|b| b.id == building_id && b.built) else {
            return false;
        };
        let owner = self.buildings[bi].owner;
        if self.buildings[bi].queue.len() >= 5 {
            return false;
        }
        let udef = &UNIT_DEFS[utype.index()];
        let p = &self.players[owner as usize];
        if p.age < udef.age_req {
            return false;
        }
        if p.pop_used + udef.pop > p.pop_cap {
            if owner == 0 {
                self.events.push(SimEvent::Toast {
                    text: "Нужно больше Домов / Усадеб для населения!".into(),
                    is_alert: true,
                });
            }
            return false;
        }
        if !p.can_afford(udef.cost) {
            if owner == 0 {
                self.events.push(SimEvent::Toast {
                    text: "Недостаточно ресурсов для найма!".into(),
                    is_alert: true,
                });
            }
            return false;
        }
        self.players[owner as usize].spend(udef.cost);
        self.buildings[bi].queue.push_back(QueueItem {
            is_upgrade: false,
            unit_type: utype,
            upgrade_id: 0,
            total_time: udef.train_time,
            remaining: udef.train_time,
        });
        true
    }

    pub fn queue_upgrade(&mut self, building_id: u32, upgrade_id: usize) -> bool {
        let Some(bi) = self.buildings.iter().position(|b| b.id == building_id && b.built) else {
            return false;
        };
        let owner = self.buildings[bi].owner;
        let up = &UPGRADE_DEFS[upgrade_id];
        let p = &self.players[owner as usize];
        if p.upgrades_done[upgrade_id] || p.age < up.age_req || !p.can_afford(up.cost) {
            return false;
        }
        if self.buildings[bi].queue.iter().any(|q| q.is_upgrade && q.upgrade_id == upgrade_id) {
            return false;
        }
        self.players[owner as usize].spend(up.cost);
        self.buildings[bi].queue.push_back(QueueItem {
            is_upgrade: true,
            unit_type: UnitType::Settler,
            upgrade_id,
            total_time: up.time,
            remaining: up.time,
        });
        true
    }

    pub fn start_age_up(&mut self, owner: i32, politician_id: usize) -> bool {
        let pol = &POLITICIANS[politician_id];
        let p = &self.players[owner as usize];
        if p.age_up_target.is_some() || pol.target_age != p.age + 1 {
            return false;
        }
        let cost = AGE_COSTS[pol.target_age as usize];
        if !p.can_afford(cost) {
            if owner == 0 {
                self.events.push(SimEvent::Toast {
                    text: "Недостаточно ресурсов для перехода в новую Эпоху!".into(),
                    is_alert: true,
                });
            }
            return false;
        }
        let p = &mut self.players[owner as usize];
        p.spend(cost);
        let t = AGE_TIMES[pol.target_age as usize] * pol.time_mult;
        p.age_up_target = Some(pol.target_age);
        p.age_up_politician = Some(politician_id);
        p.age_up_total = t;
        p.age_up_remaining = t;
        if owner == 0 {
            self.events.push(SimEvent::Toast {
                text: format!("Переход в {} ({})...", AGE_NAMES[pol.target_age as usize], pol.name),
                is_alert: false,
            });
        }
        true
    }

    pub fn send_home_city_card(&mut self, owner: i32, card_id: usize) -> bool {
        let card = &HC_CARDS[card_id];
        let p = &mut self.players[owner as usize];
        if p.shipments_available <= 0 || p.cards_used[card_id] || p.age < card.age_req {
            return false;
        }
        p.shipments_available -= 1;
        p.cards_used[card_id] = true;
        p.pending_shipments.push(PendingShipment {
            card_id,
            remaining: 10.0,
            total: 10.0,
        });
        if owner == 0 {
            self.events.push(SimEvent::Toast {
                text: format!("Поставка из Метрополии в пути: {} (10 с)", card.name),
                is_alert: false,
            });
        }
        true
    }

    pub fn call_minutemen(&mut self, owner: i32) -> bool {
        let p = &mut self.players[owner as usize];
        if p.minutemen_used || !p.can_afford(Cost::new(150.0, 0.0, 150.0)) {
            return false;
        }
        let tc_pos = self.buildings.iter().find(|b| b.owner == owner && b.btype == BuildingType::TownCenter && b.built).map(|b| b.pos);
        let Some(base) = tc_pos else { return false; };
        self.players[owner as usize].spend(Cost::new(150.0, 0.0, 150.0));
        self.players[owner as usize].minutemen_used = true;
        for i in 0..6 {
            let a = i as f32 * 1.04;
            self.spawn_unit(owner, UnitType::Minuteman, base + Vec2::new(a.cos() * 3.6, a.sin() * 3.6));
        }
        if owner == 0 {
            self.events.push(SimEvent::Toast {
                text: "Ополчение призвано к Ратуше (6 Ополченцев)!".into(),
                is_alert: false,
            });
        }
        true
    }

    pub fn market_exchange(&mut self, owner: i32, buy: bool, res: ResType) -> bool {
        let p = &mut self.players[owner as usize];
        if buy {
            if p.coin < 120.0 {
                return false;
            }
            p.coin -= 120.0;
            p.add_res(res, 100.0);
        } else {
            let avail = match res {
                ResType::Food => p.food >= 100.0,
                ResType::Wood => p.wood >= 100.0,
                _ => false,
            };
            if !avail {
                return false;
            }
            match res {
                ResType::Food => p.food -= 100.0,
                ResType::Wood => p.wood -= 100.0,
                _ => {}
            }
            p.coin += 80.0;
        }
        true
    }

    pub fn trigger_crackshot(&mut self, owner: i32, target_unit_id: u32) -> bool {
        let Some(ei) = self.units.iter().position(|u| u.owner == owner && u.unit_type == UnitType::Explorer && u.state != UnitState::Wounded && u.crackshot_cd <= 0.0) else {
            return false;
        };
        let Some(ti) = self.units.iter().position(|u| u.id == target_unit_id && u.owner != owner) else {
            return false;
        };
        let epos = self.units[ei].pos;
        let tpos = self.units[ti].pos;
        if epos.distance(tpos) > 10.5 {
            return false;
        }
        self.units[ei].crackshot_cd = 18.0;
        self.units[ei].yaw = (tpos.x - epos.x).atan2(tpos.y - epos.y);
        self.units[ei].recoil_timer = 0.25;
        let dmg = if self.units[ti].owner == -1 { 220.0 } else { 95.0 };
        self.units[ti].hp -= dmg;
        let from = self.world_pos(epos) + Vec3::Y * 1.18;
        let to = self.world_pos(tpos) + Vec3::Y * 0.9;
        self.events.push(SimEvent::MusketVolley { from, to, owner, crackshot: true });
        true
    }

    pub fn issue_right_click(&mut self, world_xz: Vec2, attack_move: bool) {
        // Check if clicking an enemy unit
        let enemy_unit = self.units.iter()
            .filter(|u| u.owner != 0 && self.is_visible(u.pos) && u.pos.distance(world_xz) < 1.35)
            .min_by(|a, b| a.pos.distance_squared(world_xz).total_cmp(&b.pos.distance_squared(world_xz)))
            .map(|u| u.id);

        let enemy_bldg = self.buildings.iter()
            .filter(|b| b.owner != 0 && b.pos.distance(world_xz) < BUILDING_DEFS[b.btype.index()].size * 0.95)
            .min_by(|a, b| a.pos.distance_squared(world_xz).total_cmp(&b.pos.distance_squared(world_xz)))
            .map(|b| b.id);

        let friendly_unbuilt = self.buildings.iter()
            .find(|b| b.owner == 0 && (!b.built || b.hp < b.max_hp) && b.pos.distance(world_xz) < BUILDING_DEFS[b.btype.index()].size * 0.95)
            .map(|b| b.id);

        let friendly_mill = self.buildings.iter()
            .find(|b| b.owner == 0 && b.built && b.btype == BuildingType::Mill && b.pos.distance(world_xz) < 2.2)
            .map(|b| b.id);

        let resource_id = self.resources.iter()
            .filter(|r| r.amount > 0.0 && r.pos.distance(world_xz) < 1.75)
            .min_by(|a, b| a.pos.distance_squared(world_xz).total_cmp(&b.pos.distance_squared(world_xz)))
            .map(|r| r.id);

        let treasure_id = self.treasures.iter()
            .find(|t| !t.claimed && t.pos.distance(world_xz) < 1.85)
            .map(|t| t.id);

        // Update rally point if a friendly building is selected
        for b in &mut self.buildings {
            if b.owner == 0 && b.selected {
                b.rally_point = world_xz;
            }
        }

        let selected_ids: Vec<u32> = self.units.iter().filter(|u| u.owner == 0 && u.selected && u.state != UnitState::Wounded).map(|u| u.id).collect();
        if selected_ids.is_empty() {
            return;
        }
        let cols = (selected_ids.len() as f32).sqrt().ceil().max(1.0) as usize;
        for (idx, uid) in selected_ids.iter().enumerate() {
            let Some(u) = self.units.iter_mut().find(|u| u.id == *uid) else { continue; };
            u.target_unit_id = None;
            u.target_building_id = None;
            u.target_resource_id = None;
            u.target_treasure_id = None;

            if let Some(eid) = enemy_unit {
                u.state = UnitState::Attack;
                u.target_unit_id = Some(eid);
            } else if let Some(bid) = enemy_bldg {
                u.state = UnitState::Attack;
                u.target_building_id = Some(bid);
            } else if u.unit_type == UnitType::Explorer && treasure_id.is_some() {
                u.state = UnitState::ClaimTreasure;
                u.target_treasure_id = treasure_id;
                u.move_target = world_xz;
            } else if u.unit_type == UnitType::Settler && friendly_unbuilt.is_some() {
                u.state = UnitState::Build;
                u.target_building_id = friendly_unbuilt;
                u.move_target = world_xz;
            } else if u.unit_type == UnitType::Settler && (resource_id.is_some() || friendly_mill.is_some()) {
                u.state = UnitState::Gather;
                u.target_resource_id = resource_id;
                u.target_building_id = friendly_mill;
                u.move_target = world_xz;
            } else {
                // Neat colonial line/grid formation around destination
                let row = idx / cols;
                let col = idx % cols;
                let spacing = if u.unit_type == UnitType::Falconet { 1.9 } else if u.unit_type == UnitType::Hussar { 1.35 } else { 0.95 };
                let off = Vec2::new((col as f32 - (cols as f32 - 1.0) * 0.5) * spacing, (row as f32) * spacing);
                let dest = Vec2::new((world_xz.x + off.x).clamp(2.5, MAP_W as f32 - 2.5), (world_xz.y + off.y).clamp(2.5, MAP_H as f32 - 2.5));
                u.state = if attack_move { UnitState::AttackMove } else { UnitState::Move };
                u.move_target = dest;
            }
        }
    }

    // -----------------------------------------------------------------------
    // MAIN FIXED-TIMESTEP SIMULATION TICK
    // -----------------------------------------------------------------------

    pub fn tick(&mut self, dt: f32) {
        if self.paused || self.status != MatchStatus::Playing {
            return;
        }
        let dt = dt.min(0.05);
        self.time += dt;

        self.tick_players(dt);
        self.tick_stagecoach(dt);
        self.tick_buildings(dt);
        self.tick_units(dt);
        self.tick_projectiles(dt);
        self.cleanup_dead();
        self.update_pop_caps();
        self.tick_ai(dt);

        self.fog_timer += dt;
        if self.fog_timer >= 0.18 {
            self.fog_timer = 0.0;
            self.recompute_fog();
        }

        // Check victory / defeat
        let p0_alive = self.buildings.iter().any(|b| b.owner == 0 && b.btype == BuildingType::TownCenter);
        let p1_alive = self.buildings.iter().any(|b| b.owner == 1 && b.btype == BuildingType::TownCenter);
        if !p1_alive {
            self.status = MatchStatus::Victory;
        } else if !p0_alive {
            self.status = MatchStatus::Defeat;
        }
    }

    fn tick_players(&mut self, dt: f32) {
        let mut arrived: Vec<(i32, usize)> = Vec::new();
        let mut aged_up: Vec<(i32, i32, usize)> = Vec::new();

        for owner in 0..2 {
            let p = &mut self.players[owner];
            if p.wood_trickle > 0.0 {
                p.wood += p.wood_trickle * dt;
            }
            // Age-up timer
            if let Some(target_age) = p.age_up_target {
                p.age_up_remaining -= dt;
                if p.age_up_remaining <= 0.0 {
                    p.age = target_age;
                    let pol_id = p.age_up_politician.unwrap_or(0);
                    p.age_up_target = None;
                    p.age_up_politician = None;
                    aged_up.push((owner as i32, target_age, pol_id));
                }
            }
            // Home City shipment timers
            for sh in &mut p.pending_shipments {
                sh.remaining -= dt;
            }
            let mut i = 0;
            while i < p.pending_shipments.len() {
                if p.pending_shipments[i].remaining <= 0.0 {
                    let sh = p.pending_shipments.remove(i);
                    arrived.push((owner as i32, sh.card_id));
                } else {
                    i += 1;
                }
            }
        }

        for (owner, new_age, pol_id) in aged_up {
            let pol = &POLITICIANS[pol_id];
            let base = if owner == 0 { self.p0_base } else { self.p1_base };
            if pol.crate_wood > 0.0 {
                self.players[owner as usize].wood += pol.crate_wood;
            }
            if pol.crate_coin > 0.0 {
                self.players[owner as usize].coin += pol.crate_coin;
            }
            if pol.free_outpost {
                let off = if owner == 0 { Vec2::new(6.5, -5.5) } else { Vec2::new(-6.5, 5.5) };
                self.spawn_building(owner, BuildingType::Outpost, base + off, 0.4, true, None);
            }
            for k in 0..pol.spawn_count {
                let sp = base + Vec2::new(3.5 + (k % 3) as f32 * 0.9, -2.5 - (k / 3) as f32 * 0.9);
                self.spawn_unit(owner, pol.spawn_unit, sp);
            }
            self.events.push(SimEvent::AgeUp { owner, new_age });
            if owner == 0 {
                self.events.push(SimEvent::Toast {
                    text: format!("Достигнута {} — {}!", AGE_ROMAN[new_age as usize], AGE_NAMES[new_age as usize]),
                    is_alert: false,
                });
            }
        }

        for (owner, card_id) in arrived {
            let card = &HC_CARDS[card_id];
            let base = self.buildings.iter().find(|b| b.owner == owner && b.btype == BuildingType::TownCenter).map(|b| b.pos)
                .unwrap_or(if owner == 0 { self.p0_base } else { self.p1_base });
            if card.unit_count > 0 {
                for k in 0..card.unit_count {
                    let a = k as f32 * 0.65;
                    let r = 3.8 + (k / 5) as f32 * 1.1;
                    self.spawn_unit(owner, card.unit_type, base + Vec2::new(a.cos() * r, a.sin() * r));
                }
            }
            if card.crate_amount > 0.0 {
                self.players[owner as usize].add_res(card.crate_res, card.crate_amount);
            }
            if card.wood_trickle > 0.0 {
                self.players[owner as usize].wood_trickle += card.wood_trickle;
            }
            if card.gather_boost > 1.0 {
                self.players[owner as usize].gather_boost *= card.gather_boost;
            }
            if card.spawn_fort {
                let dir = if owner == 0 { Vec2::new(7.5, -7.5) } else { Vec2::new(-7.5, 7.5) };
                self.spawn_building(owner, BuildingType::Fort, base + dir, 0.78, true, None);
            }
            self.events.push(SimEvent::ShipmentArrived {
                owner,
                card_name: card.name.to_string(),
            });
            if owner == 0 {
                self.events.push(SimEvent::Toast {
                    text: format!("Прибыла поставка из Метрополии: {}!", card.name),
                    is_alert: false,
                });
            }
        }
    }

    fn tick_stagecoach(&mut self, dt: f32) {
        if self.trade_route.len() < 2 {
            return;
        }
        self.stagecoach.t += self.stagecoach.dir * dt * 0.032;
        if self.stagecoach.t >= 1.0 {
            self.stagecoach.t = 1.0;
            self.stagecoach.dir = -1.0;
            self.stagecoach.passed_mask = 0;
        } else if self.stagecoach.t <= 0.0 {
            self.stagecoach.t = 0.0;
            self.stagecoach.dir = 1.0;
            self.stagecoach.passed_mask = 0;
        }
        let max_idx = (self.trade_route.len() - 1) as f32;
        let f = self.stagecoach.t * max_idx;
        let i0 = (f.floor() as usize).min(self.trade_route.len() - 2);
        let frac = f - i0 as f32;
        let p0 = self.trade_route[i0];
        let p1 = self.trade_route[i0 + 1];
        let new_pos = p0.lerp(p1, frac);
        let delta = (p1 - p0) * self.stagecoach.dir;
        self.stagecoach.pos = new_pos;
        if delta.length_squared() > 1e-5 {
            self.stagecoach.yaw = delta.x.atan2(delta.y);
        }

        // Deliver XP / Resources when passing owned Trading Posts
        for s in &self.trade_sockets {
            let bit = 1u8 << s.idx;
            if (self.stagecoach.passed_mask & bit) == 0 && new_pos.distance(s.pos) < 3.5 {
                self.stagecoach.passed_mask |= bit;
                if let Some(bid) = s.owner_building_id {
                    if let Some(b) = self.buildings.iter().find(|b| b.id == bid && b.built) {
                        let amt = match b.trade_mode {
                            ResType::Xp => 95.0,
                            _ => 85.0,
                        };
                        self.players[b.owner as usize].add_res(b.trade_mode, amt);
                        if b.owner == 0 {
                            self.events.push(SimEvent::Toast {
                                text: format!("Дилижанс доставил +{:.0} ресурсов в Факторию!", amt),
                                is_alert: false,
                            });
                        }
                    }
                }
            }
        }
    }

    fn tick_buildings(&mut self, dt: f32) {
        let mut trained_spawns: Vec<(i32, UnitType, Vec2, Vec2)> = Vec::new();
        let mut finished_upgrades: Vec<(i32, usize)> = Vec::new();
        let mut shots: Vec<(usize, u32)> = Vec::new();

        for bi in 0..self.buildings.len() {
            if self.buildings[bi].recoil_timer > 0.0 {
                self.buildings[bi].recoil_timer = (self.buildings[bi].recoil_timer - dt).max(0.0);
            }
            if !self.buildings[bi].built {
                continue;
            }
            // Training / upgrade queue
            if let Some(front) = self.buildings[bi].queue.front_mut() {
                front.remaining -= dt;
                if front.remaining <= 0.0 {
                    let done = self.buildings[bi].queue.pop_front().unwrap();
                    let b = &self.buildings[bi];
                    if done.is_upgrade {
                        finished_upgrades.push((b.owner, done.upgrade_id));
                    } else {
                        let dir = (b.rally_point - b.pos).normalize_or_zero();
                        let sp = b.pos + if dir.length_squared() > 0.01 { dir * (BUILDING_DEFS[b.btype.index()].size + 0.8) } else { Vec2::new(2.8, 0.0) };
                        trained_spawns.push((b.owner, done.unit_type, sp, b.rally_point));
                    }
                }
            }
            // Defensive garrison / Star Fort artillery firing
            let def = &BUILDING_DEFS[self.buildings[bi].btype.index()];
            if def.attack > 0.0 {
                self.buildings[bi].attack_cd = (self.buildings[bi].attack_cd - dt).max(0.0);
                if self.buildings[bi].attack_cd <= 0.0 {
                    let bpos = self.buildings[bi].pos;
                    let owner = self.buildings[bi].owner;
                    if let Some(target) = self.units.iter()
                        .filter(|u| u.owner != owner && u.owner >= 0 && u.state != UnitState::Wounded && u.pos.distance(bpos) <= def.range)
                        .min_by(|a, b| a.pos.distance_squared(bpos).total_cmp(&b.pos.distance_squared(bpos)))
                    {
                        shots.push((bi, target.id));
                    }
                }
            }
        }

        for (owner, utype, sp, rally) in trained_spawns {
            let uid = self.spawn_unit(owner, utype, sp);
            if let Some(u) = self.units.iter_mut().find(|u| u.id == uid) {
                u.state = UnitState::Move;
                u.move_target = rally;
            }
            self.players[owner as usize].add_res(ResType::Xp, UNIT_DEFS[utype.index()].xp_train);
            self.events.push(SimEvent::UnitTrained { owner });
        }

        for (owner, uid) in finished_upgrades {
            self.players[owner as usize].upgrades_done[uid] = true;
            if owner == 0 {
                self.events.push(SimEvent::Toast {
                    text: format!("Изучено улучшение: {}!", UPGRADE_DEFS[uid].name),
                    is_alert: false,
                });
            }
        }

        for (bi, tid) in shots {
            let b = &mut self.buildings[bi];
            let def = &BUILDING_DEFS[b.btype.index()];
            b.attack_cd = def.attack_cd;
            b.recoil_timer = 0.25;
            let bpos = b.pos;
            let owner = b.owner;
            if let Some(tu) = self.units.iter().find(|u| u.id == tid) {
                let tpos = tu.pos;
                let from = self.world_pos(bpos) + Vec3::Y * 2.6;
                let to = self.world_pos(tpos) + Vec3::Y * 0.85;
                if def.cannon {
                    self.projectiles.push(ActiveProjectile {
                        from,
                        to,
                        elapsed: 0.0,
                        duration: (from.distance(to) / 14.5).clamp(0.3, 1.2),
                        arc_height: 2.8,
                        owner,
                        damage: def.attack,
                        splash: def.splash_radius,
                        is_cannon: true,
                        bonus_vs_building: 1.5,
                        bonus_vs_inf: 1.8,
                        target_unit_id: Some(tid),
                        target_building_id: None,
                    });
                    self.events.push(SimEvent::CannonShot { from, to, owner });
                } else {
                    if let Some(tmut) = self.units.iter_mut().find(|u| u.id == tid) {
                        tmut.hp -= def.attack;
                    }
                    self.events.push(SimEvent::MusketVolley { from, to, owner, crackshot: false });
                }
            }
        }
    }

    fn tick_units(&mut self, dt: f32) {
        let count = self.units.len();
        // Pre-compute unit positions for fast flocking separation
        let positions: Vec<(u32, Vec2, f32)> = self.units.iter().map(|u| (u.id, u.pos, UNIT_DEFS[u.unit_type.index()].radius)).collect();

        for ui in 0..count {
            let uid = self.units[ui].id;
            let owner = self.units[ui].owner;
            let utype = self.units[ui].unit_type;
            let def = &UNIT_DEFS[utype.index()];

            self.units[ui].attack_cd = (self.units[ui].attack_cd - dt).max(0.0);
            self.units[ui].crackshot_cd = (self.units[ui].crackshot_cd - dt).max(0.0);
            self.units[ui].recoil_timer = (self.units[ui].recoil_timer - dt).max(0.0);
            self.units[ui].moving = false;

            if def.hp_drain > 0.0 && self.units[ui].hp > 15.0 {
                self.units[ui].hp = (self.units[ui].hp - def.hp_drain * dt).max(15.0);
            }

            // Wounded Hero Explorer auto-recovers near friendly units or regenerates slowly
            if self.units[ui].state == UnitState::Wounded {
                let p = self.units[ui].pos;
                let ally_near = positions.iter().any(|&(oid, op, _)| oid != uid && op.distance(p) < 3.5 && self.units.iter().any(|x| x.id == oid && x.owner == owner));
                self.units[ui].hp += dt * if ally_near { 45.0 } else { 10.0 };
                if self.units[ui].hp >= self.units[ui].max_hp * 0.55 {
                    self.units[ui].state = UnitState::Idle;
                }
                continue;
            }

            // Auto-acquire nearby enemies when Idle or AttackMove
            if self.units[ui].state == UnitState::Idle || self.units[ui].state == UnitState::AttackMove {
                if utype != UnitType::Settler {
                    let upos = self.units[ui].pos;
                    let aggro = if owner == -1 { 5.8 } else { def.range.max(6.8) };
                    let nearest_enemy = self.units.iter()
                        .filter(|e| e.owner != owner && e.state != UnitState::Wounded && (owner != -1 || e.owner >= 0) && e.pos.distance(upos) <= aggro)
                        .min_by(|a, b| a.pos.distance_squared(upos).total_cmp(&b.pos.distance_squared(upos)))
                        .map(|e| e.id);
                    if let Some(eid) = nearest_enemy {
                        self.units[ui].target_unit_id = Some(eid);
                        self.units[ui].state = UnitState::Attack;
                    } else if self.units[ui].state == UnitState::AttackMove && owner >= 0 {
                        let nearest_eb = self.buildings.iter()
                            .filter(|b| b.owner != owner && b.pos.distance(upos) <= aggro + 1.5)
                            .min_by(|a, b| a.pos.distance_squared(upos).total_cmp(&b.pos.distance_squared(upos)))
                            .map(|b| b.id);
                        if let Some(bid) = nearest_eb {
                            self.units[ui].target_building_id = Some(bid);
                            self.units[ui].state = UnitState::Attack;
                        }
                    }
                }
            }

            // Guardian leash back to treasure
            if owner == -1 && self.units[ui].pos.distance(self.units[ui].guard_home) > 9.0 {
                self.units[ui].target_unit_id = None;
                self.units[ui].state = UnitState::Move;
                self.units[ui].move_target = self.units[ui].guard_home;
            }

            let state = self.units[ui].state;
            match state {
                UnitState::Move | UnitState::AttackMove => {
                    let target = self.units[ui].move_target;
                    let dist = self.units[ui].pos.distance(target);
                    if dist < 0.45 {
                        self.units[ui].state = UnitState::Idle;
                    } else {
                        self.step_unit_toward(ui, target, dt, &positions);
                    }
                }
                UnitState::ClaimTreasure => {
                    if let Some(tid) = self.units[ui].target_treasure_id {
                        if let Some(ti) = self.treasures.iter().position(|t| t.id == tid && !t.claimed) {
                            let tpos = self.treasures[ti].pos;
                            let guardians_alive = self.treasures[ti].guardian_ids.iter().any(|gid| self.units.iter().any(|u| u.id == *gid && u.hp > 0.0));
                            if self.units[ui].pos.distance(tpos) > 1.75 {
                                self.step_unit_toward(ui, tpos, dt, &positions);
                            } else if guardians_alive {
                                // Fight the nearest guardian first!
                                if let Some(&gid) = self.treasures[ti].guardian_ids.iter().find(|gid| self.units.iter().any(|u| u.id == **gid)) {
                                    self.units[ui].target_unit_id = Some(gid);
                                    self.units[ui].state = UnitState::Attack;
                                }
                            } else {
                                self.treasures[ti].claimed = true;
                                let rt = self.treasures[ti].res_type;
                                let amt = self.treasures[ti].amount;
                                let label = self.treasures[ti].label.clone();
                                self.players[owner as usize].add_res(rt, amt);
                                let wp = self.world_pos(tpos);
                                self.events.push(SimEvent::TreasureClaimed { pos: wp, label: label.clone(), owner });
                                if owner == 0 {
                                    self.events.push(SimEvent::Toast { text: format!("Сокровище найдено: {}!", label), is_alert: false });
                                }
                                self.units[ui].state = UnitState::Idle;
                            }
                        } else {
                            self.units[ui].state = UnitState::Idle;
                        }
                    }
                }
                UnitState::Build => {
                    if let Some(bid) = self.units[ui].target_building_id {
                        if let Some(bi) = self.buildings.iter().position(|b| b.id == bid) {
                            let bpos = self.buildings[bi].pos;
                            let bsize = BUILDING_DEFS[self.buildings[bi].btype.index()].size;
                            if self.units[ui].pos.distance(bpos) > bsize + 0.95 {
                                self.step_unit_toward(ui, bpos, dt, &positions);
                            } else {
                                self.units[ui].yaw = (bpos.x - self.units[ui].pos.x).atan2(bpos.y - self.units[ui].pos.y);
                                self.units[ui].anim_time += dt * 7.5;
                                let btime = BUILDING_DEFS[self.buildings[bi].btype.index()].build_time.max(1.0);
                                if !self.buildings[bi].built {
                                    self.buildings[bi].build_progress = (self.buildings[bi].build_progress + dt / btime).min(1.0);
                                    self.buildings[bi].hp = (self.buildings[bi].hp + (self.buildings[bi].max_hp / btime) * dt).min(self.buildings[bi].max_hp);
                                    if self.buildings[bi].build_progress >= 1.0 {
                                        self.buildings[bi].built = true;
                                        let btype = self.buildings[bi].btype;
                                        let bowner = self.buildings[bi].owner;
                                        self.players[bowner as usize].add_res(ResType::Xp, BUILDING_DEFS[btype.index()].xp_build);
                                        // British Manor House spawns 1 free Settler!
                                        if btype == BuildingType::House && CIV_DEFS[self.players[bowner as usize].civ.index()].manor_settler {
                                            self.spawn_unit(bowner, UnitType::Settler, bpos + Vec2::new(1.8, 1.5));
                                            if bowner == 0 {
                                                self.events.push(SimEvent::Toast {
                                                    text: "Британская Усадьба создала бесплатного Поселенца!".into(),
                                                    is_alert: false,
                                                });
                                            }
                                        }
                                        self.units[ui].state = UnitState::Idle;
                                    }
                                } else if self.buildings[bi].hp < self.buildings[bi].max_hp {
                                    self.buildings[bi].hp = (self.buildings[bi].hp + 55.0 * dt).min(self.buildings[bi].max_hp);
                                } else {
                                    self.units[ui].state = UnitState::Idle;
                                }
                            }
                        } else {
                            self.units[ui].state = UnitState::Idle;
                        }
                    }
                }
                UnitState::Gather => {
                    let civ_mult = CIV_DEFS[self.players[owner as usize].civ.index()].gather_mult * self.players[owner as usize].gather_boost;
                    // Infinite food at Mill
                    if let Some(mid) = self.units[ui].target_building_id {
                        if let Some(m) = self.buildings.iter().find(|b| b.id == mid && b.built && b.btype == BuildingType::Mill) {
                            let mpos = m.pos;
                            if self.units[ui].pos.distance(mpos) > 2.4 {
                                self.step_unit_toward(ui, mpos, dt, &positions);
                            } else {
                                self.units[ui].anim_time += dt * 5.0;
                                let up = if self.players[owner as usize].upgrades_done[0] { 1.25 } else { 1.0 };
                                self.players[owner as usize].food += 6.8 * civ_mult * up * dt;
                            }
                            continue;
                        }
                    }
                    if let Some(rid) = self.units[ui].target_resource_id {
                        if let Some(ri) = self.resources.iter().position(|r| r.id == rid && r.amount > 0.0) {
                            let rpos = self.resources[ri].pos;
                            let rkind = self.resources[ri].kind;
                            let rtype = self.resources[ri].res_type;
                            if self.units[ui].pos.distance(rpos) > 1.75 {
                                self.step_unit_toward(ui, rpos, dt, &positions);
                            } else {
                                self.units[ui].yaw = (rpos.x - self.units[ui].pos.x).atan2(rpos.y - self.units[ui].pos.y);
                                self.units[ui].anim_time += dt * 6.5;
                                let base_rate = match rkind {
                                    ResourceKind::Crate => 48.0,
                                    ResourceKind::Bison => 11.5,
                                    ResourceKind::Berries => 8.5,
                                    ResourceKind::Tree => 8.2,
                                    ResourceKind::Mine => 9.0,
                                };
                                let up = match rtype {
                                    ResType::Food if self.players[owner as usize].upgrades_done[0] => 1.25,
                                    ResType::Wood if self.players[owner as usize].upgrades_done[1] => 1.25,
                                    ResType::Coin if self.players[owner as usize].upgrades_done[2] => 1.25,
                                    _ => 1.0,
                                };
                                let taken = (base_rate * civ_mult * up * dt).min(self.resources[ri].amount);
                                self.resources[ri].amount -= taken;
                                self.players[owner as usize].add_res(rtype, taken);
                                if self.resources[ri].amount <= 0.1 {
                                    // Auto-switch to nearest resource of same kind
                                    let next_r = self.resources.iter()
                                        .filter(|r| r.amount > 1.0 && r.res_type == rtype && r.pos.distance(rpos) < 15.0)
                                        .min_by(|a, b| a.pos.distance_squared(rpos).total_cmp(&b.pos.distance_squared(rpos)))
                                        .map(|r| r.id);
                                    self.units[ui].target_resource_id = next_r;
                                    if next_r.is_none() {
                                        self.units[ui].state = UnitState::Idle;
                                    }
                                }
                            }
                        } else {
                            self.units[ui].state = UnitState::Idle;
                        }
                    } else {
                        self.units[ui].state = UnitState::Idle;
                    }
                }
                UnitState::Attack => {
                    let upos = self.units[ui].pos;
                    if let Some(tid) = self.units[ui].target_unit_id {
                        if let Some(ti) = self.units.iter().position(|u| u.id == tid && u.hp > 0.0 && u.state != UnitState::Wounded) {
                            let tpos = self.units[ti].pos;
                            let tdef = &UNIT_DEFS[self.units[ti].unit_type.index()];
                            let dist = upos.distance(tpos);
                            let eff_range = if def.is_artillery && owner >= 0 && self.players[owner as usize].upgrades_done[5] {
                                def.range * 1.15
                            } else {
                                def.range
                            };
                            if dist > eff_range {
                                self.step_unit_toward(ui, tpos, dt, &positions);
                            } else {
                                self.units[ui].yaw = (tpos.x - upos.x).atan2(tpos.y - upos.y);
                                if self.units[ui].attack_cd <= 0.0 {
                                    self.units[ui].attack_cd = def.attack_cd;
                                    self.units[ui].recoil_timer = 0.24;
                                    let is_melee = def.melee_only || (def.melee_switch_dist > 0.0 && dist <= def.melee_switch_dist);
                                    let mut dmg = (if is_melee { def.melee_attack } else { def.attack }) * self.units[ui].dmg_mult;
                                    if tdef.is_cavalry { dmg *= def.bonus_vs_cav; }
                                    if tdef.is_heavy_inf { dmg *= def.bonus_vs_heavy_inf; }
                                    if tdef.is_light_inf { dmg *= def.bonus_vs_light_inf; }
                                    if tdef.is_artillery { dmg *= def.bonus_vs_artillery; }
                                    if tdef.is_heavy_inf || tdef.is_light_inf { dmg *= def.bonus_vs_inf; }

                                    let from = self.world_pos(upos) + Vec3::Y * if def.cannon { 0.85 } else { 1.18 };
                                    let to = self.world_pos(tpos) + Vec3::Y * 0.9;
                                    if def.cannon {
                                        let splash = def.splash_radius * if owner >= 0 && self.players[owner as usize].upgrades_done[5] { 1.25 } else { 1.0 };
                                        self.projectiles.push(ActiveProjectile {
                                            from,
                                            to,
                                            elapsed: 0.0,
                                            duration: (from.distance(to) / 14.0).clamp(0.32, 1.15),
                                            arc_height: 2.6,
                                            owner,
                                            damage: dmg,
                                            splash,
                                            is_cannon: true,
                                            bonus_vs_building: def.bonus_vs_building,
                                            bonus_vs_inf: def.bonus_vs_inf,
                                            target_unit_id: Some(tid),
                                            target_building_id: None,
                                        });
                                        self.events.push(SimEvent::CannonShot { from, to, owner });
                                    } else if is_melee {
                                        self.units[ti].hp -= dmg;
                                        self.events.push(SimEvent::MeleeHit { pos: to });
                                    } else {
                                        self.units[ti].hp -= dmg;
                                        self.events.push(SimEvent::MusketVolley { from, to, owner, crackshot: false });
                                    }
                                }
                            }
                        } else {
                            self.units[ui].target_unit_id = None;
                            self.units[ui].state = UnitState::Idle;
                        }
                    } else if let Some(bid) = self.units[ui].target_building_id {
                        if let Some(bi) = self.buildings.iter().position(|b| b.id == bid && b.hp > 0.0) {
                            let bpos = self.buildings[bi].pos;
                            let bsize = BUILDING_DEFS[self.buildings[bi].btype.index()].size;
                            let dist = upos.distance(bpos);
                            let eff_range = def.range + bsize * 0.72;
                            if dist > eff_range {
                                self.step_unit_toward(ui, bpos, dt, &positions);
                            } else {
                                self.units[ui].yaw = (bpos.x - upos.x).atan2(bpos.y - upos.y);
                                if self.units[ui].attack_cd <= 0.0 {
                                    self.units[ui].attack_cd = def.attack_cd;
                                    self.units[ui].recoil_timer = 0.24;
                                    let dmg = def.attack * self.units[ui].dmg_mult * def.bonus_vs_building;
                                    let from = self.world_pos(upos) + Vec3::Y * if def.cannon { 0.85 } else { 1.18 };
                                    let to = self.world_pos(bpos) + Vec3::Y * 1.45;
                                    if def.cannon {
                                        self.projectiles.push(ActiveProjectile {
                                            from,
                                            to,
                                            elapsed: 0.0,
                                            duration: (from.distance(to) / 14.0).clamp(0.32, 1.15),
                                            arc_height: 2.8,
                                            owner,
                                            damage: dmg,
                                            splash: def.splash_radius,
                                            is_cannon: true,
                                            bonus_vs_building: def.bonus_vs_building,
                                            bonus_vs_inf: def.bonus_vs_inf,
                                            target_unit_id: None,
                                            target_building_id: Some(bid),
                                        });
                                        self.events.push(SimEvent::CannonShot { from, to, owner });
                                    } else {
                                        self.buildings[bi].hp -= dmg;
                                        if def.gunpowder {
                                            self.events.push(SimEvent::MusketVolley { from, to, owner, crackshot: false });
                                        }
                                        self.events.push(SimEvent::BuildingHit { pos: to });
                                    }
                                }
                            }
                        } else {
                            self.units[ui].target_building_id = None;
                            self.units[ui].state = UnitState::Idle;
                        }
                    } else {
                        self.units[ui].state = UnitState::Idle;
                    }
                }
                _ => {}
            }
        }
    }

    fn step_unit_toward(&mut self, ui: usize, target: Vec2, dt: f32, positions: &[(u32, Vec2, f32)]) {
        let uid = self.units[ui].id;
        let pos = self.units[ui].pos;
        let def = &UNIT_DEFS[self.units[ui].unit_type.index()];
        let to_target = target - pos;
        if to_target.length_squared() < 1e-4 {
            return;
        }
        let mut dir = to_target.normalize();

        // Smooth separation from neighboring units so soldiers march in clean lines!
        let mut sep = Vec2::ZERO;
        for &(oid, op, orad) in positions {
            if oid == uid {
                continue;
            }
            let diff = pos - op;
            let d2 = diff.length_squared();
            let min_d = (def.radius + orad) * 1.18;
            if d2 > 1e-5 && d2 < min_d * min_d {
                let d = d2.sqrt();
                sep += (diff / d) * ((min_d - d) / min_d) * 1.45;
            }
        }
        dir = (dir + sep * 0.65).normalize_or_zero();
        let speed = def.speed * self.units[ui].speed_mult * if self.terrain_at(pos.x, pos.y) == TerrainType::Ford { 0.82 } else { 1.0 };
        let next = pos + dir * speed * dt;
        let clamped = Vec2::new(next.x.clamp(2.5, MAP_W as f32 - 2.5), next.y.clamp(2.5, MAP_H as f32 - 2.5));
        if self.is_walkable(clamped.x, clamped.y) {
            self.units[ui].pos = clamped;
        } else {
            // Slide around riverbank smoothly toward central ford!
            let alt_x = Vec2::new(clamped.x, pos.y);
            let alt_z = Vec2::new(pos.x, clamped.y);
            if self.is_walkable(alt_x.x, alt_x.y) {
                self.units[ui].pos = alt_x;
            } else if self.is_walkable(alt_z.x, alt_z.y) {
                self.units[ui].pos = alt_z;
            } else {
                // Steer toward nearest ford (42, 42)
                let ford_dir = (Vec2::new(42.0, 42.0) - pos).normalize_or_zero();
                let try_f = pos + ford_dir * speed * dt;
                if self.is_walkable(try_f.x, try_f.y) {
                    self.units[ui].pos = try_f;
                }
            }
        }
        self.units[ui].yaw = dir.x.atan2(dir.y);
        self.units[ui].anim_time += dt * speed * 2.8;
        self.units[ui].moving = true;
    }

    fn tick_projectiles(&mut self, dt: f32) {
        let mut i = 0;
        while i < self.projectiles.len() {
            self.projectiles[i].elapsed += dt;
            if self.projectiles[i].elapsed >= self.projectiles[i].duration {
                let p = self.projectiles.remove(i);
                let hit_xz = Vec2::new(p.to.x, p.to.z);
                let in_water = self.terrain_at(hit_xz.x, hit_xz.y) == TerrainType::Water;
                if p.splash > 0.0 {
                    for u in &mut self.units {
                        if u.owner != p.owner && u.state != UnitState::Wounded {
                            let d = u.pos.distance(hit_xz);
                            if d <= p.splash {
                                let falloff = 1.0 - (d / p.splash) * 0.55;
                                u.hp -= p.damage * falloff;
                            }
                        }
                    }
                    for b in &mut self.buildings {
                        if b.owner != p.owner {
                            let d = b.pos.distance(hit_xz);
                            if d <= p.splash + BUILDING_DEFS[b.btype.index()].size * 0.6 {
                                b.hp -= p.damage;
                            }
                        }
                    }
                } else if let Some(tid) = p.target_unit_id {
                    if let Some(u) = self.units.iter_mut().find(|u| u.id == tid) {
                        u.hp -= p.damage;
                    }
                } else if let Some(bid) = p.target_building_id {
                    if let Some(b) = self.buildings.iter_mut().find(|b| b.id == bid) {
                        b.hp -= p.damage;
                    }
                }
                self.events.push(SimEvent::CannonImpact {
                    pos: p.to,
                    splash: p.splash,
                    in_water,
                });
            } else {
                i += 1;
            }
        }
    }

    fn cleanup_dead(&mut self) {
        let mut dead_positions = Vec::new();
        let mut xp_awards = Vec::new();
        for u in &mut self.units {
            if u.hp <= 0.0 {
                if u.unit_type == UnitType::Explorer && u.owner >= 0 {
                    // AoE III signature: Explorers become wounded instead of dying permanently!
                    u.hp = 1.0;
                    u.state = UnitState::Wounded;
                } else {
                    dead_positions.push(u.pos);
                    let killer = if u.owner == 0 { 1 } else { 0 };
                    xp_awards.push((killer, UNIT_DEFS[u.unit_type.index()].xp_kill));
                }
            }
        }
        self.units.retain(|u| u.hp > 0.0);
        for p in dead_positions {
            let wp = self.world_pos(p);
            self.events.push(SimEvent::UnitDied { pos: wp });
        }
        for (killer, xp) in xp_awards {
            if killer == 0 || killer == 1 {
                self.players[killer as usize].add_res(ResType::Xp, xp);
                self.players[killer as usize].kills += 1;
            }
        }

        // Collapsed buildings
        let mut collapsed = Vec::new();
        for b in &self.buildings {
            if b.hp <= 0.0 {
                collapsed.push((b.pos, b.btype, b.owner, b.socket_idx));
            }
        }
        self.buildings.retain(|b| b.hp > 0.0);
        for (pos, btype, owner, sock) in collapsed {
            if let Some(si) = sock {
                self.trade_sockets[si].owner_building_id = None;
            }
            let killer = if owner == 0 { 1 } else { 0 };
            self.players[killer as usize].add_res(ResType::Xp, BUILDING_DEFS[btype.index()].xp_kill);
            let wp = self.world_pos(pos);
            self.events.push(SimEvent::BuildingCollapsed {
                pos: wp,
                size: BUILDING_DEFS[btype.index()].size,
            });
        }
        self.resources.retain(|r| r.amount > 0.1);
    }

    fn tick_ai(&mut self, dt: f32) {
        self.ai_timer -= dt;
        self.ai_raid_timer -= dt;
        if self.ai_timer > 0.0 {
            return;
        }
        self.ai_timer = match self.difficulty {
            Difficulty::Easy => 3.2,
            Difficulty::Medium => 1.9,
            Difficulty::Hard => 1.1,
        };

        // Small economic trickle scaled by difficulty so AI fields fun armies
        let ai_mult = match self.difficulty {
            Difficulty::Easy => 0.75,
            Difficulty::Medium => 1.15,
            Difficulty::Hard => 1.55,
        };
        self.players[1].food += 11.0 * ai_mult;
        self.players[1].wood += 9.5 * ai_mult;
        self.players[1].coin += 8.0 * ai_mult;
        self.players[1].add_res(ResType::Xp, 9.0 * ai_mult);

        // Assign idle AI settlers to nearest food/wood/coin
        let idle_settlers: Vec<(usize, Vec2)> = self.units.iter().enumerate()
            .filter(|(_, u)| u.owner == 1 && u.unit_type == UnitType::Settler && u.state == UnitState::Idle)
            .map(|(i, u)| (i, u.pos))
            .collect();
        for (idx, (ui, upos)) in idle_settlers.into_iter().enumerate() {
            let wanted = match idx % 3 {
                0 => ResType::Food,
                1 => ResType::Wood,
                _ => ResType::Coin,
            };
            if let Some(rid) = self.resources.iter()
                .filter(|r| r.amount > 5.0 && r.res_type == wanted)
                .min_by(|a, b| a.pos.distance_squared(upos).total_cmp(&b.pos.distance_squared(upos)))
                .map(|r| r.id)
            {
                self.units[ui].state = UnitState::Gather;
                self.units[ui].target_resource_id = Some(rid);
            }
        }

        let base = self.p1_base;
        let tc_id = self.buildings.iter().find(|b| b.owner == 1 && b.btype == BuildingType::TownCenter && b.built).map(|b| b.id);
        let settlers = self.units.iter().filter(|u| u.owner == 1 && u.unit_type == UnitType::Settler).count();
        if settlers < 10 {
            if let Some(tid) = tc_id {
                self.queue_unit(tid, UnitType::Settler);
            }
        }

        // Houses
        if self.players[1].pop_used + 3 >= self.players[1].pop_cap && self.players[1].pop_cap < 70 {
            let off = Vec2::new(self.rng.gen_range(-8.0..4.0), self.rng.gen_range(-4.0..8.0));
            self.place_building(1, BuildingType::House, base + off);
        }

        // Advance Ages
        if self.players[1].age == 1 && self.players[1].age_up_target.is_none() {
            self.start_age_up(1, 0);
        } else if self.players[1].age == 2 && self.players[1].age_up_target.is_none() {
            self.start_age_up(1, 3);
        }

        // Military buildings in Age II / III
        if self.players[1].age >= 2 {
            let has_bar = self.buildings.iter().any(|b| b.owner == 1 && b.btype == BuildingType::Barracks);
            if !has_bar {
                self.place_building(1, BuildingType::Barracks, base + Vec2::new(-5.8, 3.2));
            }
            let has_stb = self.buildings.iter().any(|b| b.owner == 1 && b.btype == BuildingType::Stable);
            if !has_stb {
                self.place_building(1, BuildingType::Stable, base + Vec2::new(2.5, 6.2));
            }
        }
        if self.players[1].age >= 3 {
            let has_fnd = self.buildings.iter().any(|b| b.owner == 1 && b.btype == BuildingType::Foundry);
            if !has_fnd {
                self.place_building(1, BuildingType::Foundry, base + Vec2::new(-6.2, -3.8));
            }
        }

        // Train colonial mixed army
        let bar_id = self.buildings.iter().find(|b| b.owner == 1 && b.btype == BuildingType::Barracks && b.built).map(|b| b.id);
        let stb_id = self.buildings.iter().find(|b| b.owner == 1 && b.btype == BuildingType::Stable && b.built).map(|b| b.id);
        let fnd_id = self.buildings.iter().find(|b| b.owner == 1 && b.btype == BuildingType::Foundry && b.built).map(|b| b.id);
        if let Some(bid) = bar_id {
            if self.rng.gen_bool(0.75) {
                self.queue_unit(bid, UnitType::Musketeer);
            } else {
                self.queue_unit(bid, UnitType::Pikeman);
            }
        }
        if let Some(sid) = stb_id {
            self.queue_unit(sid, UnitType::Hussar);
        }
        if let Some(fid) = fnd_id {
            self.queue_unit(fid, UnitType::Falconet);
        }

        // Send Home City shipments
        if self.players[1].shipments_available > 0 {
            for cid in [4, 5, 8, 0, 1] {
                if self.send_home_city_card(1, cid) {
                    break;
                }
            }
        }

        // Launch coordinated raid across the river ford!
        if self.ai_raid_timer <= 0.0 {
            let mil_count = self.units.iter().filter(|u| u.owner == 1 && u.unit_type != UnitType::Settler && u.state == UnitState::Idle).count();
            if mil_count >= 5 {
                let target = self.p0_base;
                for u in &mut self.units {
                    if u.owner == 1 && u.unit_type != UnitType::Settler && u.state == UnitState::Idle {
                        u.state = UnitState::AttackMove;
                        u.move_target = target;
                    }
                }
                self.ai_raid_timer = match self.difficulty {
                    Difficulty::Easy => 62.0,
                    Difficulty::Medium => 44.0,
                    Difficulty::Hard => 32.0,
                };
            }
        }
    }
}
