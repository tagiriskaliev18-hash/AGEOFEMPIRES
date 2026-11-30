import type {
  Age,
  BrushPowerId,
  BuildingKind,
  BuildingModelKey,
  CivId,
  ResourceKind,
  TeamId,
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
    label: 'Индиго Айзоме (Игрок)',
    primary: '#2458a8',
    secondary: '#6ba0eb',
    hex: 0x2458a8,
    emissiveHex: 0x16386e,
  },
  1: {
    team: 1,
    label: 'Алый Вермильон (Противник)',
    primary: '#c93126',
    secondary: '#f07167',
    hex: 0xc93126,
    emissiveHex: 0x7c1b14,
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
  castle: 'castle',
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
  castle: 'models/bldg_jp_castle.glb',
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
      'Кисть Грозы обрушивает разряд с небес, поражая вражеские отряды и укрепления сокрушительным духовным уроном.',
    spiritCost: 65,
    cooldown: 25,
    radius: 8.5,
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
};

export const BRUSH_POWER_LIST: BrushPowerDef[] = [
  BRUSH_POWERS.bloom,
  BRUSH_POWERS.thunder,
  BRUSH_POWERS.gale,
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
      'Смелые новаторы провинции Овари. Полагаются на дешёвые фаланги асигару с длинными копьями яри и сокрушительные залпы пороховых аркебуз тэппо.',
    accentColor: '#c93126',
    bannerIcon: 'icons/civ_oda.png',
    bonuses: [
      'Асигару стоят на 20% дешевле и обучаются на 15% быстрее',
      'Стрелки тэппо и расчёты одзуцу наносят +15% урона',
      'Дальнобойность лучников юми увеличена на +1 с эпохи Камакура',
      'Кузницы и додзё работают на 15% быстрее',
    ],
    uniqueStrength: 'Массовые фаланги асигару и смертоносный огонь тэппо',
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
      'Повелители горной провинции Каи. Знамениты стремительными атаками конных самураев и плодородными рисовыми террасами у подножия Фудзи.',
    accentColor: '#d97724',
    bannerIcon: 'icons/civ_takeda.png',
    bonuses: [
      'Конные самураи имеют +20% к здоровью и +10% к скорости',
      'Рисовые поля (фермы) стоят на 25% меньше дерева',
      'Охота на оленей и сбор ягод на 20% быстрее',
      'Даймё Такэда восстанавливают дух клана в бою на 15% быстрее',
    ],
    uniqueStrength: 'Сокрушительная кавалерия и богатая рисовая экономика',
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
    },
    buildingModels: { ...JAPANESE_BUILDING_MODELS },
  },
  tokugawa: {
    id: 'tokugawa',
    name: 'Клан Токугава',
    kanji: '徳川',
    nameEn: 'Clan Tokugawa',
    subtitle: 'Три листа мальвы · несокрушимые замки и гармония ками',
    description:
      'Терпеливые стратеги и хранители сёгуната. Их каменные цитадели исигаки выдерживают любую осаду, а святилища даруют щедрый поток Небесного Духа.',
    accentColor: '#2458a8',
    bannerIcon: 'icons/civ_tokugawa.png',
    bonuses: [
      'Прочность зданий растёт с эпохами: +10% / +20% / +30% / +40%',
      'Новые главные усадьбы стоят на 30% меньше дерева',
      'Добыча камня быстрее на 20%, а дерева — на 10%',
      'Святилища и главные усадьбы накапливают Дух на 25% быстрее',
    ],
    uniqueStrength: 'Неприступные замки и частые силы Небесной Кисти',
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
    },
    buildingModels: { ...JAPANESE_BUILDING_MODELS },
  },
};

export const CIV_LIST: CivDefinition[] = [CIVS.oda, CIVS.takeda, CIVS.tokugawa];

export function getBuildingModelPath(civ: CivId, kind: BuildingKind): string {
  return CIVS[civ].buildingModels[kind];
}

export function getBuildingHpMultiplier(civ: CivId, age: Age): number {
  return CIVS[civ].modifiers.buildingHpByAge[age - 1] ?? 1.0;
}
