use bevy::prelude::*;

pub const MAP_W: usize = 84;
pub const MAP_H: usize = 84;
pub const POP_HARD_CAP: i32 = 100;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u8)]
pub enum TerrainType {
    Grass = 0,
    Meadow = 1,
    Dirt = 2,
    Road = 3,
    Sand = 4,
    Water = 5,
    Ford = 6,
    Hill = 7,
}

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum CivId {
    British = 0,
    French = 1,
    Spanish = 2,
}

impl CivId {
    pub fn index(self) -> usize {
        self as usize
    }
    pub fn from_index(i: usize) -> Self {
        match i {
            1 => Self::French,
            2 => Self::Spanish,
            _ => Self::British,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Difficulty {
    Easy = 0,
    Medium = 1,
    Hard = 2,
}

impl Difficulty {
    pub fn label(self) -> &'static str {
        match self {
            Self::Easy => "Лёгкая",
            Self::Medium => "Средняя",
            Self::Hard => "Тяжёлая",
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum UnitType {
    Settler = 0,
    Explorer = 1,
    Pikeman = 2,
    Musketeer = 3,
    Skirmisher = 4,
    Hussar = 5,
    Falconet = 6,
    Minuteman = 7,
    GuardianWolf = 8,
    GuardianOutlaw = 9,
}

impl UnitType {
    pub const COUNT: usize = 10;
    pub fn index(self) -> usize {
        self as usize
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum BuildingType {
    TownCenter = 0,
    House = 1,
    Mill = 2,
    Market = 3,
    Barracks = 4,
    Stable = 5,
    Foundry = 6,
    Outpost = 7,
    Fort = 8,
    TradingPost = 9,
}

impl BuildingType {
    pub const COUNT: usize = 10;
    pub fn index(self) -> usize {
        self as usize
    }
    pub const ALL: [BuildingType; 10] = [
        Self::TownCenter,
        Self::House,
        Self::Mill,
        Self::Market,
        Self::Barracks,
        Self::Stable,
        Self::Foundry,
        Self::Outpost,
        Self::Fort,
        Self::TradingPost,
    ];
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum ResourceKind {
    Tree,
    Mine,
    Bison,
    Berries,
    Crate,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum ResType {
    Food,
    Wood,
    Coin,
    Xp,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Cost {
    pub food: f32,
    pub wood: f32,
    pub coin: f32,
}

impl Cost {
    pub const fn new(food: f32, wood: f32, coin: f32) -> Self {
        Self { food, wood, coin }
    }
}

#[derive(Clone, Copy)]
pub struct CivDef {
    pub id: CivId,
    pub name: &'static str,
    pub short_name: &'static str,
    pub leader: &'static str,
    pub home_city: &'static str,
    pub desc: &'static str,
    pub color: [f32; 3],
    pub accent: [f32; 3],
    pub manor_settler: bool,
    pub house_wood_cost: f32,
    pub gather_mult: f32,
    pub xp_mult: f32,
    pub musk_mult: f32,
    pub hussar_mult: f32,
    pub pike_mult: f32,
    pub exp_mult: f32,
    pub start_food: f32,
    pub start_wood: f32,
    pub start_coin: f32,
}

pub const CIV_DEFS: [CivDef; 3] = [
    CivDef {
        id: CivId::British,
        name: "Британская империя",
        short_name: "Британия",
        leader: "Королева Елизавета",
        home_city: "Лондон",
        desc: "Усадьбы бесплатно создают 1 Поселенца. Усиленные мушкетёры (+12%).",
        color: [0.68, 0.14, 0.15],
        accent: [0.88, 0.72, 0.32],
        manor_settler: true,
        house_wood_cost: 135.0,
        gather_mult: 1.0,
        xp_mult: 1.0,
        musk_mult: 1.12,
        hussar_mult: 1.0,
        pike_mult: 1.0,
        exp_mult: 1.0,
        start_food: 220.0,
        start_wood: 220.0,
        start_coin: 110.0,
    },
    CivDef {
        id: CivId::French,
        name: "Французская империя",
        short_name: "Франция",
        leader: "Наполеон Бонапарт",
        home_city: "Париж",
        desc: "Поселенцы добывают на 22% быстрее и крепче в бою. Усиленные гусары (+15%).",
        color: [0.14, 0.32, 0.68],
        accent: [0.88, 0.78, 0.44],
        manor_settler: false,
        house_wood_cost: 100.0,
        gather_mult: 1.22,
        xp_mult: 1.0,
        musk_mult: 1.0,
        hussar_mult: 1.15,
        pike_mult: 1.0,
        exp_mult: 1.0,
        start_food: 220.0,
        start_wood: 200.0,
        start_coin: 120.0,
    },
    CivDef {
        id: CivId::Spanish,
        name: "Испанская империя",
        short_name: "Испания",
        leader: "Королева Изабелла",
        home_city: "Севилья",
        desc: "Опыт (XP) копится на 25% быстрее. Сильный Исследователь и пикинёры.",
        color: [0.78, 0.54, 0.10],
        accent: [0.68, 0.14, 0.16],
        manor_settler: false,
        house_wood_cost: 100.0,
        gather_mult: 1.0,
        xp_mult: 1.25,
        musk_mult: 1.0,
        hussar_mult: 1.0,
        pike_mult: 1.15,
        exp_mult: 1.25,
        start_food: 200.0,
        start_wood: 200.0,
        start_coin: 180.0,
    },
];

#[derive(Clone, Copy)]
pub struct UnitDef {
    pub unit_type: UnitType,
    pub name: &'static str,
    pub short_tag: &'static str,
    pub role: &'static str,
    pub hotkey: &'static str,
    pub age_req: i32,
    pub cost: Cost,
    pub pop: i32,
    pub train_time: f32,
    pub hp: f32,
    pub speed: f32,
    pub radius: f32,
    pub sight: f32,
    pub attack: f32,
    pub melee_attack: f32,
    pub range: f32,
    pub min_range: f32,
    pub melee_switch_dist: f32,
    pub attack_cd: f32,
    pub splash_radius: f32,
    pub hp_drain: f32,
    pub melee_only: bool,
    pub gunpowder: bool,
    pub cannon: bool,
    pub is_hero: bool,
    pub is_heavy_inf: bool,
    pub is_light_inf: bool,
    pub is_cavalry: bool,
    pub is_artillery: bool,
    pub bonus_vs_cav: f32,
    pub bonus_vs_heavy_inf: f32,
    pub bonus_vs_light_inf: f32,
    pub bonus_vs_artillery: f32,
    pub bonus_vs_building: f32,
    pub bonus_vs_inf: f32,
    pub xp_kill: f32,
    pub xp_train: f32,
}

pub const UNIT_DEFS: [UnitDef; UnitType::COUNT] = [
    UnitDef {
        unit_type: UnitType::Settler, name: "Поселенец", short_tag: "ПОС", role: "Экономика", hotkey: "Q",
        age_req: 1, cost: Cost::new(100.0, 0.0, 0.0), pop: 1, train_time: 10.0,
        hp: 150.0, speed: 2.85, radius: 0.38, sight: 8.5, attack: 9.0, melee_attack: 7.0,
        range: 4.5, min_range: 0.0, melee_switch_dist: 0.0, attack_cd: 1.5, splash_radius: 0.0, hp_drain: 0.0,
        melee_only: false, gunpowder: true, cannon: false, is_hero: false,
        is_heavy_inf: false, is_light_inf: false, is_cavalry: false, is_artillery: false,
        bonus_vs_cav: 1.0, bonus_vs_heavy_inf: 1.0, bonus_vs_light_inf: 1.0, bonus_vs_artillery: 1.0, bonus_vs_building: 1.0, bonus_vs_inf: 1.0,
        xp_kill: 10.0, xp_train: 10.0,
    },
    UnitDef {
        unit_type: UnitType::Explorer, name: "Исследователь", short_tag: "ГЕР", role: "Герой-разведчик", hotkey: "E",
        age_req: 1, cost: Cost::new(0.0, 0.0, 0.0), pop: 0, train_time: 0.0,
        hp: 460.0, speed: 3.45, radius: 0.42, sight: 13.0, attack: 22.0, melee_attack: 18.0,
        range: 6.2, min_range: 0.0, melee_switch_dist: 0.0, attack_cd: 1.55, splash_radius: 0.0, hp_drain: 0.0,
        melee_only: false, gunpowder: true, cannon: false, is_hero: true,
        is_heavy_inf: false, is_light_inf: false, is_cavalry: false, is_artillery: false,
        bonus_vs_cav: 1.0, bonus_vs_heavy_inf: 1.0, bonus_vs_light_inf: 1.0, bonus_vs_artillery: 1.0, bonus_vs_building: 1.0, bonus_vs_inf: 1.0,
        xp_kill: 40.0, xp_train: 0.0,
    },
    UnitDef {
        unit_type: UnitType::Pikeman, name: "Пикинёр", short_tag: "ПИК", role: "Антикавалерия", hotkey: "Q",
        age_req: 2, cost: Cost::new(40.0, 40.0, 0.0), pop: 1, train_time: 9.0,
        hp: 145.0, speed: 3.25, radius: 0.38, sight: 8.2, attack: 12.0, melee_attack: 12.0,
        range: 1.25, min_range: 0.0, melee_switch_dist: 0.0, attack_cd: 1.2, splash_radius: 0.0, hp_drain: 0.0,
        melee_only: true, gunpowder: false, cannon: false, is_hero: false,
        is_heavy_inf: true, is_light_inf: false, is_cavalry: false, is_artillery: false,
        bonus_vs_cav: 2.2, bonus_vs_heavy_inf: 1.0, bonus_vs_light_inf: 1.0, bonus_vs_artillery: 1.5, bonus_vs_building: 2.6, bonus_vs_inf: 1.0,
        xp_kill: 14.0, xp_train: 8.0,
    },
    UnitDef {
        unit_type: UnitType::Musketeer, name: "Мушкетёр", short_tag: "МУШ", role: "Линейная пехота", hotkey: "W",
        age_req: 2, cost: Cost::new(75.0, 0.0, 25.0), pop: 1, train_time: 11.0,
        hp: 175.0, speed: 2.90, radius: 0.38, sight: 9.4, attack: 25.0, melee_attack: 16.0,
        range: 7.4, min_range: 0.0, melee_switch_dist: 2.1, attack_cd: 1.85, splash_radius: 0.0, hp_drain: 0.0,
        melee_only: false, gunpowder: true, cannon: false, is_hero: false,
        is_heavy_inf: true, is_light_inf: false, is_cavalry: false, is_artillery: false,
        bonus_vs_cav: 2.4, bonus_vs_heavy_inf: 1.0, bonus_vs_light_inf: 1.0, bonus_vs_artillery: 1.0, bonus_vs_building: 1.15, bonus_vs_inf: 1.0,
        xp_kill: 18.0, xp_train: 10.0,
    },
    UnitDef {
        unit_type: UnitType::Skirmisher, name: "Стрелок", short_tag: "СТР", role: "Снайпер", hotkey: "E",
        age_req: 3, cost: Cost::new(50.0, 0.0, 65.0), pop: 1, train_time: 12.0,
        hp: 135.0, speed: 3.15, radius: 0.37, sight: 11.0, attack: 22.0, melee_attack: 8.0,
        range: 9.6, min_range: 0.0, melee_switch_dist: 0.0, attack_cd: 1.75, splash_radius: 0.0, hp_drain: 0.0,
        melee_only: false, gunpowder: true, cannon: false, is_hero: false,
        is_heavy_inf: false, is_light_inf: true, is_cavalry: false, is_artillery: false,
        bonus_vs_cav: 1.0, bonus_vs_heavy_inf: 2.1, bonus_vs_light_inf: 1.0, bonus_vs_artillery: 1.0, bonus_vs_building: 1.0, bonus_vs_inf: 1.0,
        xp_kill: 22.0, xp_train: 12.0,
    },
    UnitDef {
        unit_type: UnitType::Hussar, name: "Гусар", short_tag: "ГУС", role: "Тяж. кавалерия", hotkey: "Q",
        age_req: 2, cost: Cost::new(120.0, 0.0, 80.0), pop: 2, train_time: 14.0,
        hp: 340.0, speed: 4.55, radius: 0.52, sight: 10.0, attack: 30.0, melee_attack: 30.0,
        range: 1.45, min_range: 0.0, melee_switch_dist: 0.0, attack_cd: 1.25, splash_radius: 0.0, hp_drain: 0.0,
        melee_only: true, gunpowder: false, cannon: false, is_hero: false,
        is_heavy_inf: false, is_light_inf: false, is_cavalry: true, is_artillery: false,
        bonus_vs_cav: 1.0, bonus_vs_heavy_inf: 1.0, bonus_vs_light_inf: 1.8, bonus_vs_artillery: 2.3, bonus_vs_building: 1.0, bonus_vs_inf: 1.0,
        xp_kill: 32.0, xp_train: 18.0,
    },
    UnitDef {
        unit_type: UnitType::Falconet, name: "Фальконет", short_tag: "ПУШ", role: "Артиллерия", hotkey: "Q",
        age_req: 3, cost: Cost::new(0.0, 100.0, 320.0), pop: 4, train_time: 18.0,
        hp: 250.0, speed: 2.15, radius: 0.68, sight: 12.5, attack: 95.0, melee_attack: 0.0,
        range: 12.0, min_range: 2.4, melee_switch_dist: 0.0, attack_cd: 3.0, splash_radius: 2.45, hp_drain: 0.0,
        melee_only: false, gunpowder: false, cannon: true, is_hero: false,
        is_heavy_inf: false, is_light_inf: false, is_cavalry: false, is_artillery: true,
        bonus_vs_cav: 1.0, bonus_vs_heavy_inf: 1.0, bonus_vs_light_inf: 1.0, bonus_vs_artillery: 1.0, bonus_vs_building: 2.4, bonus_vs_inf: 2.2,
        xp_kill: 65.0, xp_train: 35.0,
    },
    UnitDef {
        unit_type: UnitType::Minuteman, name: "Ополченец", short_tag: "ОПЛ", role: "Ополчение", hotkey: "M",
        age_req: 1, cost: Cost::new(0.0, 0.0, 0.0), pop: 0, train_time: 0.0,
        hp: 155.0, speed: 3.0, radius: 0.37, sight: 8.5, attack: 21.0, melee_attack: 12.0,
        range: 6.5, min_range: 0.0, melee_switch_dist: 0.0, attack_cd: 1.7, splash_radius: 0.0, hp_drain: 2.1,
        melee_only: false, gunpowder: true, cannon: false, is_hero: false,
        is_heavy_inf: true, is_light_inf: false, is_cavalry: false, is_artillery: false,
        bonus_vs_cav: 1.5, bonus_vs_heavy_inf: 1.0, bonus_vs_light_inf: 1.0, bonus_vs_artillery: 1.0, bonus_vs_building: 1.0, bonus_vs_inf: 1.0,
        xp_kill: 8.0, xp_train: 0.0,
    },
    UnitDef {
        unit_type: UnitType::GuardianWolf, name: "Свирепый волк", short_tag: "ВЛК", role: "Страж клада", hotkey: "",
        age_req: 1, cost: Cost::new(0.0, 0.0, 0.0), pop: 0, train_time: 0.0,
        hp: 110.0, speed: 3.7, radius: 0.38, sight: 5.5, attack: 12.0, melee_attack: 12.0,
        range: 1.15, min_range: 0.0, melee_switch_dist: 0.0, attack_cd: 1.15, splash_radius: 0.0, hp_drain: 0.0,
        melee_only: true, gunpowder: false, cannon: false, is_hero: false,
        is_heavy_inf: false, is_light_inf: false, is_cavalry: false, is_artillery: false,
        bonus_vs_cav: 1.0, bonus_vs_heavy_inf: 1.0, bonus_vs_light_inf: 1.0, bonus_vs_artillery: 1.0, bonus_vs_building: 1.0, bonus_vs_inf: 1.0,
        xp_kill: 24.0, xp_train: 0.0,
    },
    UnitDef {
        unit_type: UnitType::GuardianOutlaw, name: "Пират-страж", short_tag: "ПИР", role: "Страж клада", hotkey: "",
        age_req: 1, cost: Cost::new(0.0, 0.0, 0.0), pop: 0, train_time: 0.0,
        hp: 165.0, speed: 2.75, radius: 0.38, sight: 6.5, attack: 16.0, melee_attack: 10.0,
        range: 6.0, min_range: 0.0, melee_switch_dist: 0.0, attack_cd: 1.9, splash_radius: 0.0, hp_drain: 0.0,
        melee_only: false, gunpowder: true, cannon: false, is_hero: false,
        is_heavy_inf: false, is_light_inf: false, is_cavalry: false, is_artillery: false,
        bonus_vs_cav: 1.0, bonus_vs_heavy_inf: 1.0, bonus_vs_light_inf: 1.0, bonus_vs_artillery: 1.0, bonus_vs_building: 1.0, bonus_vs_inf: 1.0,
        xp_kill: 38.0, xp_train: 0.0,
    },
];

#[derive(Clone, Copy)]
pub struct BuildingDef {
    pub btype: BuildingType,
    pub name: &'static str,
    pub british_name: &'static str,
    pub desc: &'static str,
    pub hotkey: &'static str,
    pub age_req: i32,
    pub cost: Cost,
    pub size: f32,
    pub hp: f32,
    pub sight: f32,
    pub build_time: f32,
    pub pop_provide: i32,
    pub attack: f32,
    pub range: f32,
    pub attack_cd: f32,
    pub splash_radius: f32,
    pub cannon: bool,
    pub is_mill: bool,
    pub is_market: bool,
    pub is_trading_post: bool,
    pub card_only: bool,
    pub xp_build: f32,
    pub xp_kill: f32,
}

pub const BUILDING_DEFS: [BuildingDef; BuildingType::COUNT] = [
    BuildingDef {
        btype: BuildingType::TownCenter, name: "Ратуша", british_name: "Ратуша",
        desc: "Обучает поселенцев, переводит эпохи, отстреливается", hotkey: "T",
        age_req: 1, cost: Cost::new(0.0, 500.0, 0.0), size: 2.45, hp: 2600.0, sight: 13.5, build_time: 30.0,
        pop_provide: 10, attack: 26.0, range: 9.0, attack_cd: 1.45, splash_radius: 0.0,
        cannon: false, is_mill: false, is_market: false, is_trading_post: false, card_only: false, xp_build: 100.0, xp_kill: 300.0,
    },
    BuildingDef {
        btype: BuildingType::House, name: "Дом", british_name: "Усадьба",
        desc: "+10 к населению (у Британии +1 Поселенец!)", hotkey: "Q",
        age_req: 1, cost: Cost::new(0.0, 100.0, 0.0), size: 1.40, hp: 650.0, sight: 7.0, build_time: 10.0,
        pop_provide: 10, attack: 0.0, range: 0.0, attack_cd: 0.0, splash_radius: 0.0,
        cannon: false, is_mill: false, is_market: false, is_trading_post: false, card_only: false, xp_build: 36.0, xp_kill: 35.0,
    },
    BuildingDef {
        btype: BuildingType::Mill, name: "Мельница", british_name: "Мельница",
        desc: "Бесконечная добыча Еды для поселенцев", hotkey: "W",
        age_req: 1, cost: Cost::new(0.0, 260.0, 0.0), size: 1.80, hp: 950.0, sight: 7.5, build_time: 16.0,
        pop_provide: 0, attack: 0.0, range: 0.0, attack_cd: 0.0, splash_radius: 0.0,
        cannon: false, is_mill: true, is_market: false, is_trading_post: false, card_only: false, xp_build: 55.0, xp_kill: 50.0,
    },
    BuildingDef {
        btype: BuildingType::Market, name: "Рынок", british_name: "Рынок",
        desc: "Обмен ресурсов и экономические улучшения", hotkey: "E",
        age_req: 1, cost: Cost::new(0.0, 100.0, 0.0), size: 1.75, hp: 800.0, sight: 7.0, build_time: 12.0,
        pop_provide: 0, attack: 0.0, range: 0.0, attack_cd: 0.0, splash_radius: 0.0,
        cannon: false, is_mill: false, is_market: true, is_trading_post: false, card_only: false, xp_build: 38.0, xp_kill: 40.0,
    },
    BuildingDef {
        btype: BuildingType::Barracks, name: "Казарма", british_name: "Казарма",
        desc: "Обучает Пикинёров, Мушкетёров и Стрелков", hotkey: "A",
        age_req: 2, cost: Cost::new(0.0, 200.0, 0.0), size: 1.95, hp: 1550.0, sight: 8.0, build_time: 16.0,
        pop_provide: 0, attack: 0.0, range: 0.0, attack_cd: 0.0, splash_radius: 0.0,
        cannon: false, is_mill: false, is_market: false, is_trading_post: false, card_only: false, xp_build: 65.0, xp_kill: 85.0,
    },
    BuildingDef {
        btype: BuildingType::Stable, name: "Конюшня", british_name: "Конюшня",
        desc: "Обучает тяжёлую кавалерию — Гусар", hotkey: "S",
        age_req: 2, cost: Cost::new(0.0, 200.0, 0.0), size: 1.95, hp: 1500.0, sight: 8.0, build_time: 16.0,
        pop_provide: 0, attack: 0.0, range: 0.0, attack_cd: 0.0, splash_radius: 0.0,
        cannon: false, is_mill: false, is_market: false, is_trading_post: false, card_only: false, xp_build: 65.0, xp_kill: 85.0,
    },
    BuildingDef {
        btype: BuildingType::Foundry, name: "Пушечный завод", british_name: "Пушечный завод",
        desc: "Отливает полевые пушки Фальконет (Эпоха III)", hotkey: "D",
        age_req: 3, cost: Cost::new(0.0, 300.0, 0.0), size: 2.05, hp: 1750.0, sight: 8.5, build_time: 20.0,
        pop_provide: 0, attack: 0.0, range: 0.0, attack_cd: 0.0, splash_radius: 0.0,
        cannon: false, is_mill: false, is_market: false, is_trading_post: false, card_only: false, xp_build: 90.0, xp_kill: 120.0,
    },
    BuildingDef {
        btype: BuildingType::Outpost, name: "Аванпост", british_name: "Аванпост",
        desc: "Оборонительная башня с мушкетным гарнизоном", hotkey: "F",
        age_req: 2, cost: Cost::new(0.0, 200.0, 0.0), size: 1.35, hp: 1350.0, sight: 12.0, build_time: 14.0,
        pop_provide: 0, attack: 30.0, range: 10.0, attack_cd: 1.55, splash_radius: 0.0,
        cannon: false, is_mill: false, is_market: false, is_trading_post: false, card_only: false, xp_build: 55.0, xp_kill: 75.0,
    },
    BuildingDef {
        btype: BuildingType::Fort, name: "Звёздный форт", british_name: "Звёздный форт",
        desc: "Крепость из Метрополии: пушки + найм войск", hotkey: "",
        age_req: 3, cost: Cost::new(0.0, 0.0, 0.0), size: 2.85, hp: 3800.0, sight: 13.5, build_time: 1.0,
        pop_provide: 0, attack: 68.0, range: 11.8, attack_cd: 2.05, splash_radius: 1.9,
        cannon: true, is_mill: false, is_market: false, is_trading_post: false, card_only: true, xp_build: 150.0, xp_kill: 260.0,
    },
    BuildingDef {
        btype: BuildingType::TradingPost, name: "Фактория", british_name: "Фактория",
        desc: "На Торговом пути: дилижанс привозит XP или ресурсы", hotkey: "R",
        age_req: 1, cost: Cost::new(0.0, 200.0, 0.0), size: 1.75, hp: 1200.0, sight: 9.0, build_time: 13.0,
        pop_provide: 0, attack: 0.0, range: 0.0, attack_cd: 0.0, splash_radius: 0.0,
        cannon: false, is_mill: false, is_market: false, is_trading_post: true, card_only: false, xp_build: 75.0, xp_kill: 90.0,
    },
];

pub const AGE_ROMAN: [&str; 4] = ["", "I", "II", "III"];
pub const AGE_NAMES: [&str; 4] = ["", "Эпоха открытий", "Эпоха торговли", "Эпоха крепостей"];
pub const AGE_COSTS: [Cost; 4] = [
    Cost::new(0.0, 0.0, 0.0),
    Cost::new(0.0, 0.0, 0.0),
    Cost::new(800.0, 0.0, 0.0),
    Cost::new(1200.0, 0.0, 1000.0),
];
pub const AGE_TIMES: [f32; 4] = [0.0, 0.0, 22.0, 28.0];

#[derive(Clone, Copy)]
pub struct PoliticianDef {
    pub id: usize,
    pub target_age: i32,
    pub name: &'static str,
    pub desc: &'static str,
    pub time_mult: f32,
    pub crate_wood: f32,
    pub crate_coin: f32,
    pub free_outpost: bool,
    pub spawn_unit: UnitType,
    pub spawn_count: i32,
}

pub const POLITICIANS: [PoliticianDef; 4] = [
    PoliticianDef { id: 0, target_age: 2, name: "Интендант", desc: "+400 Дерева в ящиках у Ратуши", time_mult: 1.0, crate_wood: 400.0, crate_coin: 0.0, free_outpost: false, spawn_unit: UnitType::Settler, spawn_count: 0 },
    PoliticianDef { id: 1, target_age: 2, name: "Губернатор", desc: "Бесплатный Аванпост и +200 Монет", time_mult: 1.0, crate_wood: 0.0, crate_coin: 200.0, free_outpost: true, spawn_unit: UnitType::Settler, spawn_count: 0 },
    PoliticianDef { id: 2, target_age: 3, name: "Изгнанный принц", desc: "Переход в Эпоху III в 2 раза быстрее + 150 Монет", time_mult: 0.5, crate_wood: 0.0, crate_coin: 150.0, free_outpost: false, spawn_unit: UnitType::Settler, spawn_count: 0 },
    PoliticianDef { id: 3, target_age: 3, name: "Авантюрист", desc: "+6 Стрелков-егерей у Ратуши", time_mult: 1.0, crate_wood: 0.0, crate_coin: 0.0, free_outpost: false, spawn_unit: UnitType::Skirmisher, spawn_count: 6 },
];

#[derive(Clone, Copy)]
pub struct HomeCityCard {
    pub id: usize,
    pub age_req: i32,
    pub name: &'static str,
    pub category: &'static str,
    pub badge: &'static str,
    pub desc: &'static str,
    pub unit_type: UnitType,
    pub unit_count: i32,
    pub crate_res: ResType,
    pub crate_amount: f32,
    pub wood_trickle: f32,
    pub gather_boost: f32,
    pub spawn_fort: bool,
}

pub const HC_CARDS: [HomeCityCard; 12] = [
    HomeCityCard { id: 0, age_req: 1, name: "3 Поселенца", category: "Экономика", badge: "x3", desc: "Присылает 3 новых Поселенцев к Ратуше", unit_type: UnitType::Settler, unit_count: 3, crate_res: ResType::Food, crate_amount: 0.0, wood_trickle: 0.0, gather_boost: 1.0, spawn_fort: false },
    HomeCityCard { id: 1, age_req: 1, name: "300 Дерева", category: "Ресурсы", badge: "300", desc: "Ящики с 300 Дерева у Ратуши", unit_type: UnitType::Settler, unit_count: 0, crate_res: ResType::Wood, crate_amount: 300.0, wood_trickle: 0.0, gather_boost: 1.0, spawn_fort: false },
    HomeCityCard { id: 2, age_req: 1, name: "300 Еды", category: "Ресурсы", badge: "300", desc: "Ящики с 300 Еды у Ратуши", unit_type: UnitType::Settler, unit_count: 0, crate_res: ResType::Food, crate_amount: 300.0, wood_trickle: 0.0, gather_boost: 1.0, spawn_fort: false },
    HomeCityCard { id: 3, age_req: 1, name: "Лесная хартия", category: "Приток", badge: "+3.5/с", desc: "Постоянный приток +3.5 Дерева/сек", unit_type: UnitType::Settler, unit_count: 0, crate_res: ResType::Wood, crate_amount: 0.0, wood_trickle: 3.5, gather_boost: 1.0, spawn_fort: false },
    HomeCityCard { id: 4, age_req: 2, name: "5 Мушкетёров", category: "Армия", badge: "x5", desc: "Отряд из 5 колониальных Мушкетёров", unit_type: UnitType::Musketeer, unit_count: 5, crate_res: ResType::Food, crate_amount: 0.0, wood_trickle: 0.0, gather_boost: 1.0, spawn_fort: false },
    HomeCityCard { id: 5, age_req: 2, name: "4 Гусара", category: "Армия", badge: "x4", desc: "Эскадрон из 4 тяжёлых Гусар", unit_type: UnitType::Hussar, unit_count: 4, crate_res: ResType::Food, crate_amount: 0.0, wood_trickle: 0.0, gather_boost: 1.0, spawn_fort: false },
    HomeCityCard { id: 6, age_req: 2, name: "700 Монет", category: "Ресурсы", badge: "700", desc: "Крупная партия 700 Монет у Ратуши", unit_type: UnitType::Settler, unit_count: 0, crate_res: ResType::Coin, crate_amount: 700.0, wood_trickle: 0.0, gather_boost: 1.0, spawn_fort: false },
    HomeCityCard { id: 7, age_req: 2, name: "Торговая компания", category: "Улучшение", badge: "+20%", desc: "Все Поселенцы добывают на 20% быстрее", unit_type: UnitType::Settler, unit_count: 0, crate_res: ResType::Food, crate_amount: 0.0, wood_trickle: 0.0, gather_boost: 1.2, spawn_fort: false },
    HomeCityCard { id: 8, age_req: 3, name: "2 Фальконета", category: "Артиллерия", badge: "x2", desc: "Батарея из 2 полевых пушек Фальконет", unit_type: UnitType::Falconet, unit_count: 2, crate_res: ResType::Food, crate_amount: 0.0, wood_trickle: 0.0, gather_boost: 1.0, spawn_fort: false },
    HomeCityCard { id: 9, age_req: 3, name: "8 Гвардейцев", category: "Армия", badge: "x8", desc: "Полк из 8 Мушкетёров к Ратуше", unit_type: UnitType::Musketeer, unit_count: 8, crate_res: ResType::Food, crate_amount: 0.0, wood_trickle: 0.0, gather_boost: 1.0, spawn_fort: false },
    HomeCityCard { id: 10, age_req: 3, name: "1000 Монет", category: "Ресурсы", badge: "1000", desc: "Королевская казна: 1000 Монет", unit_type: UnitType::Settler, unit_count: 0, crate_res: ResType::Coin, crate_amount: 1000.0, wood_trickle: 0.0, gather_boost: 1.0, spawn_fort: false },
    HomeCityCard { id: 11, age_req: 3, name: "Звёздный форт", category: "Крепость", badge: "ФОРТ", desc: "Мгновенно возводит Звёздный форт!", unit_type: UnitType::Settler, unit_count: 0, crate_res: ResType::Food, crate_amount: 0.0, wood_trickle: 0.0, gather_boost: 1.0, spawn_fort: true },
];

#[derive(Clone, Copy)]
pub struct UpgradeDef {
    pub id: usize,
    pub name: &'static str,
    pub desc: &'static str,
    pub age_req: i32,
    pub cost: Cost,
    pub time: f32,
    pub building: BuildingType,
}

pub const UPGRADE_DEFS: [UpgradeDef; 6] = [
    UpgradeDef { id: 0, name: "Охотничьи псы", desc: "+25% к добыче Еды", age_req: 1, cost: Cost::new(0.0, 65.0, 65.0), time: 12.0, building: BuildingType::Market },
    UpgradeDef { id: 1, name: "Пилорама", desc: "+25% к рубке Дерева", age_req: 1, cost: Cost::new(100.0, 0.0, 75.0), time: 12.0, building: BuildingType::Market },
    UpgradeDef { id: 2, name: "Золотые прииски", desc: "+25% к добыче Монет", age_req: 2, cost: Cost::new(100.0, 100.0, 0.0), time: 14.0, building: BuildingType::Market },
    UpgradeDef { id: 3, name: "Ветераны пехоты", desc: "+20% ОЗ и урона пехоте", age_req: 3, cost: Cost::new(0.0, 200.0, 200.0), time: 16.0, building: BuildingType::Barracks },
    UpgradeDef { id: 4, name: "Ветераны кавалерии", desc: "+20% ОЗ и урона Гусарам", age_req: 3, cost: Cost::new(0.0, 200.0, 200.0), time: 16.0, building: BuildingType::Stable },
    UpgradeDef { id: 5, name: "Осадная картечь", desc: "+25% урона и радиуса пушкам", age_req: 3, cost: Cost::new(0.0, 220.0, 250.0), time: 16.0, building: BuildingType::Foundry },
];

pub fn xp_needed_for_shipment(earned: i32) -> f32 {
    (280.0 + earned as f32 * 145.0 + (earned.max(0) as f32).powf(1.38) * 32.0).round()
}

pub fn building_name(btype: BuildingType, civ: CivId) -> &'static str {
    let def = &BUILDING_DEFS[btype.index()];
    if civ == CivId::British {
        def.british_name
    } else {
        def.name
    }
}

pub fn civ_color(civ: CivId) -> Color {
    let c = CIV_DEFS[civ.index()].color;
    Color::srgb(c[0], c[1], c[2])
}
