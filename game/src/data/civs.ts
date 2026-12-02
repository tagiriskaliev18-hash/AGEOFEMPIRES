import type {
  Age,
  BrushPowerId,
  BuildingKind,
  BuildingModelKey,
  CivId,
  ResourceKind,
  TeamId,
  UnitKind,
} from './types';

export interface AgeInfo {
  age: Age;
  name: string;
  nameEn: string;
  kanji: string;
  roman: string;
  subtitle: string;
}

export const AGE_INFO: Record<Age, AgeInfo> = {
  1: {
    age: 1,
    name: 'Эпоха Яёй',
    nameEn: 'Yayoi Era',
    kanji: '弥生',
    roman: 'I',
    subtitle: 'Первые рисовые поля, общины и священные рощи',
  },
  2: {
    age: 2,
    name: 'Эпоха Хэйан',
    nameEn: 'Heian Era',
    kanji: '平安',
    roman: 'II',
    subtitle: 'Расцвет самурайских кланов, кузниц и искусства лука',
  },
  3: {
    age: 3,
    name: 'Эпоха Камакура',
    nameEn: 'Kamakura Era',
    kanji: '鎌倉',
    roman: 'III',
    subtitle: 'Сёгунат, каменные замки, синоби и воины-монахи сохэи',
  },
  4: {
    age: 4,
    name: 'Эпоха Сэнгоку',
    nameEn: 'Sengoku Era',
    kanji: '戦国',
    roman: 'IV',
    subtitle: 'Век враждующих провинций, порох тэппо и осадные орудия одзуцу',
  },
};

export interface TeamColorInfo {
  team: TeamId;
  label: string;
  primary: string;
  secondary: string;
  hex: number;
  emissiveHex: number;
}

export const TEAM_COLORS: Record<TeamId, TeamColorInfo> = {
  0: {
    team: 0,
    label: 'Индиго Айзоме (Клан 1)',
    primary: '#2458a8',
    secondary: '#6ba0eb',
    hex: 0x2458a8,
    emissiveHex: 0x16386e,
  },
  1: {
    team: 1,
    label: 'Алый Вермильон (Клан 2)',
    primary: '#c93126',
    secondary: '#f07167',
    hex: 0xc93126,
    emissiveHex: 0x7c1b14,
  },
  2: {
    team: 2,
    label: 'Нефритовый Изумруд (Клан 3)',
    primary: '#1d9458',
    secondary: '#59e09b',
    hex: 0x1d9458,
    emissiveHex: 0x0f5432,
  },
  3: {
    team: 3,
    label: 'Императорское Золото (Клан 4)',
    primary: '#cf8f14',
    secondary: '#ffd25a',
    hex: 0xcf8f14,
    emissiveHex: 0x784f08,
  },
  4: {
    team: 4,
    label: 'Королевский Аметист (Клан 5)',
    primary: '#7e38c9',
    secondary: '#c28aff',
    hex: 0x7e38c9,
    emissiveHex: 0x451a75,
  },
  5: {
    team: 5,
    label: 'Племя Эдуя · Пацифисты Суньмо',
    primary: '#18b8a8',
    secondary: '#7df7eb',
    hex: 0x18b8a8,
    emissiveHex: 0x0e6b62,
  },
  6: {
    team: 6,
    label: 'Кочевники Шумоны и Бандиты',
    primary: '#7a4518',
    secondary: '#d48d44',
    hex: 0x7a4518,
    emissiveHex: 0x4a280a,
  },
  7: {
    team: 7,
    label: 'Усадьба Самурая (Квест)',
    primary: '#d4b46a',
    secondary: '#fff0c2',
    hex: 0xd4b46a,
    emissiveHex: 0x735c2c,
  },
  8: {
    team: 8,
    label: 'Мирные жители',
    primary: '#d4b47c',
    secondary: '#edd4a1',
    hex: 0xd4b47c,
    emissiveHex: 0x6e5a34,
  },
};

export const BUILDING_MODEL_KEYS: Record<BuildingKind, BuildingModelKey> = {
  town_center: 'tc',
  house: 'house',
  mill: 'mill',
  lumber_camp: 'lumber',
  mining_camp: 'mining',
  farm: 'farm',
  dojo: 'dojo',
  archery: 'archery',
  stable: 'stable',
  forge: 'forge',
  shrine: 'shrine',
  market: 'market',
  watch_tower: 'tower',
  wall: 'wall',
  gate: 'gate',
  castle: 'castle',
  hero_altar: 'hero_altar',
  demon_barracks: 'demon_barracks',
};

const JAPANESE_BUILDING_MODELS: Record<BuildingKind, string> = {
  town_center: 'models/bldg_jp_tc.glb',
  house: 'models/bldg_jp_house.glb',
  mill: 'models/bldg_jp_mill.glb',
  lumber_camp: 'models/bldg_jp_lumber.glb',
  mining_camp: 'models/bldg_jp_mining.glb',
  farm: 'models/bldg_jp_farm.glb',
  dojo: 'models/bldg_jp_dojo.glb',
  archery: 'models/bldg_jp_archery.glb',
  stable: 'models/bldg_jp_stable.glb',
  forge: 'models/bldg_jp_forge.glb',
  shrine: 'models/bldg_jp_shrine.glb',
  market: 'models/bldg_jp_market.glb',
  watch_tower: 'models/bldg_jp_tower.glb',
  wall: 'models/bldg_jp_wall.glb',
  gate: 'models/bldg_jp_gate.glb',
  castle: 'models/bldg_jp_castle.glb',
  hero_altar: 'models/bldg_jp_hero_altar.glb',
  demon_barracks: 'models/bldg_jp_demon_barracks.glb',
};

export interface BrushPowerDef {
  id: BrushPowerId;
  name: string;
  nameEn: string;
  kanji: string;
  description: string;
  spiritCost: number;
  cooldown: number;
  radius: number;
  hotkey: string;
  iconPath: string;
  color: string;
}

export const BRUSH_POWERS: Record<BrushPowerId, BrushPowerDef> = {
  bloom: {
    id: 'bloom',
    name: 'Цветение Сакуры',
    nameEn: 'Bloom',
    kanji: '桜花',
    description:
      'Кисть Жизни пробуждает лепестки сакуры: мгновенно исцеляет союзные отряды и снимает усталость в области.',
    spiritCost: 40,
    cooldown: 18,
    radius: 12,
    hotkey: '1',
    iconPath: 'icons/brush_bloom.png',
    color: '#f2799b',
  },
  thunder: {
    id: 'thunder',
    name: 'Небесная Молния',
    nameEn: 'Thunderstorm',
    kanji: '迅雷',
    description:
      'Кисть Грозы обрушивает разряд с небес (откат 2 мин), нанося умеренный духовный урон вражеским отрядам и укреплениям в области.',
    spiritCost: 65,
    cooldown: 120,
    radius: 6.0,
    hotkey: '2',
    iconPath: 'icons/brush_thunder.png',
    color: '#e5b83b',
  },
  gale: {
    id: 'gale',
    name: 'Вихрь Ками',
    nameEn: 'Galestorm',
    kanji: '疾風',
    description:
      'Кисть Ветра окружает союзников священным потоком: ускоряет передвижение и темп атаки на 10 секунд.',
    spiritCost: 50,
    cooldown: 22,
    radius: 11,
    hotkey: '3',
    iconPath: 'icons/brush_gale.png',
    color: '#46b5a7',
  },
  sunrise: {
    id: 'sunrise',
    name: 'Рассвет Аматэрасу',
    nameEn: 'Sunrise',
    kanji: '日輪',
    description:
      'Кисть Солнца разгоняет туман войны (20м, 14с), исцеляет (+35 HP) и усиливает союзников сиянием солнца на 10с, снимает невидимость синоби и обжигает демонов (45 урона).',
    spiritCost: 75,
    cooldown: 40,
    radius: 16,
    hotkey: 'V',
    iconPath: 'icons/brush_bloom.png',
    color: '#ffb838',
  },
};

export const BRUSH_POWER_LIST: BrushPowerDef[] = [
  BRUSH_POWERS.bloom,
  BRUSH_POWERS.thunder,
  BRUSH_POWERS.gale,
  BRUSH_POWERS.sunrise,
];

export interface CivModifiers {
  /** Extra range for archers and teppo starting in Kamakura (3) and Sengoku (4) */
  archerRangeKamakuraBonus: number;
  archerRangeSengokuBonus: number;
  /** Discount on Town Center wood cost */
  tcWoodCostMultiplier: number;
  /** Gather rate multiplier per resource */
  gatherRates: Record<ResourceKind, number>;
  /** Ashigaru cost multiplier */
  ashigaruCostMultiplier: number;
  /** Gunpowder (teppo / ozutsu) attack multiplier */
  gunpowderAttackMultiplier: number;
  /** Cavalry HP multiplier */
  cavalryHpMultiplier: number;
  /** Cavalry move speed multiplier */
  cavalrySpeedMultiplier: number;
  /** Farm / rice paddy cost multiplier */
  farmCostMultiplier: number;
  /** Berry & hunt gather multiplier */
  forageGatherMultiplier: number;
  /** Building HP multiplier per age [age1..age4] */
  buildingHpByAge: [number, number, number, number];
  /** Passive Spirit generation multiplier */
  spiritGenMultiplier: number;
  /** Infantry & shinobi move speed multiplier */
  infantrySpeedMultiplier: number;
  /** Shinobi & shadow unit gold cost multiplier */
  shinobiCostMultiplier: number;
  /** Bonus gold gained on every enemy unit kill */
  killGoldBounty: number;
  /** Bonus Spirit gained on every enemy unit kill */
  killSpiritBonus: number;
  /** Samurai & monk HP multiplier */
  samuraiMonkHpMultiplier: number;
  /** Passive HP/sec regeneration for samurai & monks */
  samuraiMonkRegen: number;
  /** Shrine & Dojo wood/stone build cost multiplier */
  shrineDojoCostMultiplier: number;
  /** Celestial Brush Spirit cost multiplier */
  brushCostMultiplier: number;
}

export interface CivDefinition {
  id: CivId;
  name: string;
  nameEn: string;
  kanji: string;
  subtitle: string;
  description: string;
  accentColor: string;
  bannerIcon: string;
  uniqueUnit: UnitKind;
  bonuses: string[];
  uniqueStrength: string;
  modifiers: CivModifiers;
  buildingModels: Record<BuildingKind, string>;
}

export const CIVS: Record<CivId, CivDefinition> = {
  oda: {
    id: 'oda',
    name: 'Клан Ода',
    nameEn: 'Clan Oda',
    kanji: '織田',
    subtitle: 'Пять лепестков · сталь, строй асигару и залпы тэппо',
    description:
      'Смелые новаторы провинции Овари. Полагаются на дешёвые фаланги асигару и залповых аркебузиров Ода с тактикой стрельбы в три шеренги.',
    accentColor: '#c93126',
    bannerIcon: 'icons/civ_oda.png',
    uniqueUnit: 'oda_tanegashima',
    bonuses: [
      'Уникальный юнит: Залповый стрелок Ода (двойной бронебойный залп тэппо с III эпохи)',
      'Асигару стоят на 20% дешевле и обучаются на 15% быстрее',
      'Пороховые отряды (Тэппо, Одзуцу, Залповые стрелки) наносят +15% урона',
      'Кузницы и додзё работают на 15% быстрее; лучники юми получают +1 к дальности',
    ],
    uniqueStrength: 'Залповый стрелок Ода · Порох и фаланги',
    modifiers: {
      archerRangeKamakuraBonus: 1,
      archerRangeSengokuBonus: 0,
      tcWoodCostMultiplier: 1.0,
      gatherRates: { wood: 1.0, food: 1.0, gold: 1.05, stone: 1.0 },
      ashigaruCostMultiplier: 0.8,
      gunpowderAttackMultiplier: 1.15,
      cavalryHpMultiplier: 1.0,
      cavalrySpeedMultiplier: 1.0,
      farmCostMultiplier: 1.0,
      forageGatherMultiplier: 1.0,
      buildingHpByAge: [1.0, 1.0, 1.0, 1.0],
      spiritGenMultiplier: 1.0,
      infantrySpeedMultiplier: 1.0,
      shinobiCostMultiplier: 1.0,
      killGoldBounty: 0,
      killSpiritBonus: 0,
      samuraiMonkHpMultiplier: 1.0,
      samuraiMonkRegen: 0,
      shrineDojoCostMultiplier: 1.0,
      brushCostMultiplier: 1.0,
    },
    buildingModels: { ...JAPANESE_BUILDING_MODELS },
  },
  takeda: {
    id: 'takeda',
    name: 'Клан Такэда',
    nameEn: 'Clan Takeda',
    kanji: '武田',
    subtitle: 'Фуринкадзан · красная конница горного ветра',
    description:
      'Повелители горной провинции Каи. Сметают вражеские армии сокрушительной огненной конницей Акадзонаэ и процветают на рисовых террасах.',
    accentColor: '#d97724',
    bannerIcon: 'icons/civ_takeda.png',
    uniqueUnit: 'takeda_akazonae',
    bonuses: [
      'Уникальный юнит: Алый Всадник Акадзонаэ (огненный разгон со взрывом и оглушением)',
      'Вся конница имеет +20% к здоровью и +10% к скорости',
      'Рисовые поля стоят на 25% меньше дерева; охота и ягоды +20% быстрее',
      'Клан накапливает Дух Ками на 15% быстрее',
    ],
    uniqueStrength: 'Акадзонаэ · Огненная конница',
    modifiers: {
      archerRangeKamakuraBonus: 0,
      archerRangeSengokuBonus: 0,
      tcWoodCostMultiplier: 1.0,
      gatherRates: { wood: 1.0, food: 1.05, gold: 1.0, stone: 1.0 },
      ashigaruCostMultiplier: 1.0,
      gunpowderAttackMultiplier: 1.0,
      cavalryHpMultiplier: 1.2,
      cavalrySpeedMultiplier: 1.1,
      farmCostMultiplier: 0.75,
      forageGatherMultiplier: 1.2,
      buildingHpByAge: [1.0, 1.0, 1.0, 1.0],
      spiritGenMultiplier: 1.15,
      infantrySpeedMultiplier: 1.0,
      shinobiCostMultiplier: 1.0,
      killGoldBounty: 0,
      killSpiritBonus: 0,
      samuraiMonkHpMultiplier: 1.0,
      samuraiMonkRegen: 0,
      shrineDojoCostMultiplier: 1.0,
      brushCostMultiplier: 1.0,
    },
    buildingModels: { ...JAPANESE_BUILDING_MODELS },
  },
  tokugawa: {
    id: 'tokugawa',
    name: 'Клан Токугава',
    kanji: '徳川',
    nameEn: 'Clan Tokugawa',
    subtitle: 'Три листа мальвы · несокрушимые замки и стражи сёгуна',
    description:
      'Терпеливые стратеги и хранители сёгуната. Их каменные цитадели исигаки неприступны, а золотые стражи Хатамото прикрывают союзников броневой аурой.',
    accentColor: '#2458a8',
    bannerIcon: 'icons/civ_tokugawa.png',
    uniqueUnit: 'tokugawa_hatamoto',
    bonuses: [
      'Уникальный юнит: Страж Хатамото (элитная тяжёлая броня + аура защиты союзников -20% урона)',
      'Прочность всех зданий растёт с эпохами: +10% / +20% / +30% / +40%',
      'Новые усадьбы стоят на 30% меньше дерева; камень +20%, дерево +10%',
      'Святилища и усадьбы накапливают Дух Ками на 25% быстрее',
    ],
    uniqueStrength: 'Страж Хатамото · Крепости и аура защиты',
    modifiers: {
      archerRangeKamakuraBonus: 0,
      archerRangeSengokuBonus: 1,
      tcWoodCostMultiplier: 0.7,
      gatherRates: { wood: 1.1, food: 1.0, gold: 1.0, stone: 1.2 },
      ashigaruCostMultiplier: 1.0,
      gunpowderAttackMultiplier: 1.0,
      cavalryHpMultiplier: 1.0,
      cavalrySpeedMultiplier: 1.0,
      farmCostMultiplier: 1.0,
      forageGatherMultiplier: 1.0,
      buildingHpByAge: [1.1, 1.2, 1.3, 1.4],
      spiritGenMultiplier: 1.25,
      infantrySpeedMultiplier: 1.0,
      shinobiCostMultiplier: 1.0,
      killGoldBounty: 0,
      killSpiritBonus: 0,
      samuraiMonkHpMultiplier: 1.0,
      samuraiMonkRegen: 0,
      shrineDojoCostMultiplier: 1.0,
      brushCostMultiplier: 1.0,
    },
    buildingModels: { ...JAPANESE_BUILDING_MODELS },
  },
  iga: {
    id: 'iga',
    name: 'Клан Ига',
    nameEn: 'Clan Iga',
    kanji: '伊賀',
    subtitle: 'Тени туманных гор · ниндзюцу, яды и молниеносные засады',
    description:
      'Тайная конфедерация синоби из гор Ига. Их воины стремительно обходят фланги, осыпают врагов отравленными кунаями и богатеют с каждого трофея.',
    accentColor: '#5d348f',
    bannerIcon: 'icons/civ_iga.png',
    uniqueUnit: 'iga_jonin',
    bonuses: [
      'Уникальный юнит: Дзёнин Ига (тройной веер ядовитых кунаев: замедление + яд DoT)',
      'Вся пехота и синоби двигаются на 12% быстрее; синоби стоят на 15% меньше золота',
      'Добыча золота быстрее на 15%; каждое убийство врага приносит +8 Золота',
      'Дымовой рывок синоби и дзёнинов перезаряжается на 35% быстрее',
    ],
    uniqueStrength: 'Дзёнин Ига · Ядовитые засады и скорость',
    modifiers: {
      archerRangeKamakuraBonus: 0,
      archerRangeSengokuBonus: 0,
      tcWoodCostMultiplier: 1.0,
      gatherRates: { wood: 1.0, food: 1.0, gold: 1.15, stone: 1.0 },
      ashigaruCostMultiplier: 1.0,
      gunpowderAttackMultiplier: 1.0,
      cavalryHpMultiplier: 1.0,
      cavalrySpeedMultiplier: 1.0,
      farmCostMultiplier: 1.0,
      forageGatherMultiplier: 1.0,
      buildingHpByAge: [1.0, 1.0, 1.0, 1.0],
      spiritGenMultiplier: 1.05,
      infantrySpeedMultiplier: 1.12,
      shinobiCostMultiplier: 0.85,
      killGoldBounty: 8,
      killSpiritBonus: 0,
      samuraiMonkHpMultiplier: 1.0,
      samuraiMonkRegen: 0,
      shrineDojoCostMultiplier: 1.0,
      brushCostMultiplier: 1.0,
    },
    buildingModels: { ...JAPANESE_BUILDING_MODELS },
  },
  uesugi: {
    id: 'uesugi',
    name: 'Клан Уэсуги',
    nameEn: 'Clan Uesugi',
    kanji: '上杉',
    subtitle: 'Дракон Этиго · воины Бисямонтэна и мистики ямабуси',
    description:
      'Благородные защитники веры из снежного Этиго. Их самураи и монахи регенерируют в бою, а оммёдзи Ямабуси сокрушают врагов духовными взрывами и лечат войско.',
    accentColor: '#1f7a73',
    bannerIcon: 'icons/civ_uesugi.png',
    uniqueUnit: 'uesugi_yamabushi',
    bonuses: [
      'Уникальный юнит: Оммёдзи Ямабуси (дальнобойные духовные взрывы по площади + мощное исцеление)',
      'Самураи, монахи и ямабуси получают +15% к здоровью и регенерацию +1.5 HP/с',
      'Святилища и додзё стоят на 20% меньше; силы Небесной Кисти дешевле на 15%',
      'Убийство вражеского воина восстанавливает +4 Духа Ками',
    ],
    uniqueStrength: 'Ямабуси · Магия духов, регенерация и Кисть',
    modifiers: {
      archerRangeKamakuraBonus: 0,
      archerRangeSengokuBonus: 0,
      tcWoodCostMultiplier: 1.0,
      gatherRates: { wood: 1.05, food: 1.05, gold: 1.0, stone: 1.0 },
      ashigaruCostMultiplier: 1.0,
      gunpowderAttackMultiplier: 1.0,
      cavalryHpMultiplier: 1.0,
      cavalrySpeedMultiplier: 1.0,
      farmCostMultiplier: 1.0,
      forageGatherMultiplier: 1.0,
      buildingHpByAge: [1.0, 1.0, 1.0, 1.0],
      spiritGenMultiplier: 1.15,
      infantrySpeedMultiplier: 1.0,
      shinobiCostMultiplier: 1.0,
      killGoldBounty: 0,
      killSpiritBonus: 4,
      samuraiMonkHpMultiplier: 1.15,
      samuraiMonkRegen: 1.5,
      shrineDojoCostMultiplier: 0.8,
      brushCostMultiplier: 0.85,
    },
    buildingModels: { ...JAPANESE_BUILDING_MODELS },
  },
};

export const CIV_LIST: CivDefinition[] = [
  CIVS.oda,
  CIVS.takeda,
  CIVS.tokugawa,
  CIVS.iga,
  CIVS.uesugi,
];

export function getBuildingModelPath(civ: CivId, kind: BuildingKind): string {
  return CIVS[civ].buildingModels[kind];
}

export function getBuildingHpMultiplier(civ: CivId, age: Age): number {
  return CIVS[civ].modifiers.buildingHpByAge[age - 1] ?? 1.0;
}
