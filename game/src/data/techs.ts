import type { Age, AgeTechId, BuildingKind, Resources, TechId } from './types';

export interface AgeTechDefinition {
  id: AgeTechId;
  targetAge: Age;
  reqAge: Age;
  minPopulation: number;
  name: string;
  nameEn: string;
  kanji: string;
  description: string;
  cost: Resources;
  researchTime: number;
  researchedAt: BuildingKind;
  iconPath: string;
}

export const AGE_TECHS: Record<AgeTechId, AgeTechDefinition> = {
  age_heian: {
    id: 'age_heian',
    targetAge: 2,
    reqAge: 1,
    minPopulation: 10,
    name: 'Эпоха Хэйан',
    nameEn: 'Heian Era',
    kanji: '平安',
    description:
      'Переход во II эпоху. Открывает стрельбище Кюдзё, конюшню Умая, кузницу Кадзия, святилище Дзиндзя, рынок, башни ягура, стены, самураев, лучников юми и конницу.',
    cost: { wood: 200, food: 500, gold: 100, stone: 0 },
    researchTime: 45,
    researchedAt: 'town_center',
    iconPath: 'icons/age_heian.png',
  },
  age_kamakura: {
    id: 'age_kamakura',
    targetAge: 3,
    reqAge: 2,
    minPopulation: 16,
    name: 'Эпоха Камакура',
    nameEn: 'Kamakura Era',
    kanji: '鎌倉',
    description:
      'Переход в III эпоху. Открывает Замок Сёгуна, великих Даймё, скрытных синоби, воинов-монахов сохэев, кодекс Бусидо и благословение Ками.',
    cost: { wood: 350, food: 950, gold: 450, stone: 100 },
    researchTime: 65,
    researchedAt: 'town_center',
    iconPath: 'icons/age_kamakura.png',
  },
  age_sengoku: {
    id: 'age_sengoku',
    targetAge: 4,
    reqAge: 3,
    minPopulation: 24,
    name: 'Эпоха Сэнгоку',
    nameEn: 'Sengoku Era',
    kanji: '戦国',
    description:
      'Переход в IV эпоху враждующих провинций. Открывает аркебузиров Тэппо, осадные орудия Одзуцу и залповые пороховые доктрины.',
    cost: { wood: 550, food: 1500, gold: 950, stone: 350 },
    researchTime: 85,
    researchedAt: 'town_center',
    iconPath: 'icons/age_sengoku.png',
  },
};

export const AGE_TECH_BY_CURRENT_AGE: Partial<Record<Age, AgeTechDefinition>> = {
  1: AGE_TECHS.age_heian,
  2: AGE_TECHS.age_kamakura,
  3: AGE_TECHS.age_sengoku,
};

export interface TechEffects {
  villagerHpBonus?: number;
  villagerArmorBonus?: [number, number]; // [melee, pierce]
  villagerMoveMultiplier?: number;
  villagerCarryBonus?: number;
  allGatherMultiplier?: number;
  woodGatherMultiplier?: number;
  foodGatherMultiplier?: number;
  farmGatherMultiplier?: number;
  farmFoodBonus?: number;
  goldGatherMultiplier?: number;
  stoneGatherMultiplier?: number;
  woodBuildingDiscount?: number;
  housePopBonus?: number;
  houseHpMultiplier?: number;
  houseArmorBonus?: [number, number];
  trainSpeedMultiplier?: number;
  tcExtraArrows?: number;
  buildingLosBonus?: number;
  meleeAttackBonus?: number;
  infantryHpBonus?: number;
  ashigaruHpBonus?: number;
  ashigaruAttackBonus?: number;
  samuraiHpBonus?: number;
  soheiHpBonus?: number;
  soheiAttackBonus?: number;
  daimyoHpBonus?: number;
  infantryCavalryArmorBonus?: [number, number]; // [melee, pierce]
  allCombatArmorBonus?: [number, number];
  allCombatMoveMultiplier?: number;
  rangedAttackBonus?: number;
  rangedRangeBonus?: number;
  rangedBuildingBonus?: number;
  buildingHpMultiplier?: number;
  buildingArmorBonus?: [number, number]; // [melee, pierce]
  wallHpMultiplier?: number;
  wallArmorBonus?: [number, number];
  towerHpMultiplier?: number;
  towerRangeBonus?: number;
  towerAttackBonus?: number;
  towerExtraArrows?: number;
  marketRateBonus?: number;
  marketGoldPerSec?: number;
  bushidoAttackBonus?: number;
  bushidoMoveMultiplier?: number;
  cavalryHpBonus?: number;
  cavalryAttackBonus?: number;
  cavalryArmorBonus?: [number, number];
  cavalryMoveMultiplier?: number;
  gunpowderAttackBonus?: number;
  gunpowderRangeBonus?: number;
  siegeAttackBonus?: number;
  siegeRangeBonus?: number;
  siegeMoveMultiplier?: number;
  spiritGenMultiplier?: number;
  shrineHealMultiplier?: number;
  shinobiAttackBonus?: number;
  shinobiRangeBonus?: number;
  shinobiMoveMultiplier?: number;
  removeBuildingMinRange?: boolean;
  castleExtraArrows?: number;
  heroHpBonus?: number;
  heroArmorBonus?: [number, number];
  heroAttackMultiplier?: number;
  heroCooldownMultiplier?: number;
  heroMoveMultiplier?: number;
  heroRegenBonus?: number;
}

export interface TechDefinition {
  id: TechId;
  name: string;
  nameEn: string;
  description: string;
  cost: Resources;
  researchTime: number;
  ageReq: Age;
  researchedAt: BuildingKind;
  prereq?: TechId;
  iconPath: string;
  effects: TechEffects;
}

export const TECHS: Record<TechId, TechDefinition> = {
  straw_sandals: {
    id: 'straw_sandals',
    name: 'Плетёные варадзи',
    nameEn: 'Straw Sandals (Waraji)',
    description:
      'Укрепляет крестьян: +15 к здоровью, +1/+2 к броне и +12% к скорости передвижения.',
    cost: { wood: 0, food: 50, gold: 40, stone: 0 },
    researchTime: 20,
    ageReq: 1,
    researchedAt: 'town_center',
    iconPath: 'icons/tech_straw_sandals.png',
    effects: {
      villagerHpBonus: 15,
      villagerArmorBonus: [1, 2],
      villagerMoveMultiplier: 1.12,
    },
  },
  bamboo_forestry: {
    id: 'bamboo_forestry',
    name: 'Заготовка бамбука',
    nameEn: 'Bamboo Forestry',
    description: 'Ускоряет вырубку сакуры, бамбука, клёна и сосны на +20%.',
    cost: { wood: 50, food: 100, gold: 0, stone: 0 },
    researchTime: 24,
    ageReq: 2,
    researchedAt: 'lumber_camp',
    iconPath: 'icons/tech_bamboo_forestry.png',
    effects: {
      woodGatherMultiplier: 1.2,
    },
  },
  tamahagane: {
    id: 'tamahagane',
    name: 'Сталь Тамахаганэ',
    nameEn: 'Tamahagane Steel',
    description: 'Повышает атаку ближнего боя всей пехоты, конницы и Даймё на +2.',
    cost: { wood: 0, food: 150, gold: 60, stone: 0 },
    researchTime: 28,
    ageReq: 2,
    researchedAt: 'forge',
    iconPath: 'icons/tech_tamahagane.png',
    effects: {
      meleeAttackBonus: 2,
    },
  },
  oyoroi_armor: {
    id: 'oyoroi_armor',
    name: 'Доспехи О-ёрой',
    nameEn: 'O-Yoroi Armor',
    description: 'Увеличивает броню пехоты и конницы на +1 в ближнем бою и +2 от стрел.',
    cost: { wood: 0, food: 120, gold: 60, stone: 0 },
    researchTime: 28,
    ageReq: 2,
    researchedAt: 'forge',
    iconPath: 'icons/tech_oyoroi_armor.png',
    effects: {
      infantryCavalryArmorBonus: [1, 2],
    },
  },
  yumi_archery: {
    id: 'yumi_archery',
    name: 'Мастерство Кюдо',
    nameEn: 'Kyudo Yumi Mastery',
    description: 'Даёт +1 к урону и +1 к дальности стрельбы для лучников юми, башен, замков и усадеб.',
    cost: { wood: 50, food: 100, gold: 50, stone: 0 },
    researchTime: 28,
    ageReq: 2,
    researchedAt: 'forge',
    iconPath: 'icons/tech_yumi_archery.png',
    effects: {
      rangedAttackBonus: 1,
      rangedRangeBonus: 1,
    },
  },
  takeda_steeds: {
    id: 'takeda_steeds',
    name: 'Скакуны Каи',
    nameEn: 'Kai Warhorse Breeding',
    description: 'Увеличивает здоровье конных самураев на +25 и скорость передвижения на +10%.',
    cost: { wood: 0, food: 150, gold: 100, stone: 0 },
    researchTime: 32,
    ageReq: 2,
    researchedAt: 'stable',
    iconPath: 'icons/tech_takeda_steeds.png',
    effects: {
      cavalryHpBonus: 25,
      cavalryMoveMultiplier: 1.1,
    },
  },
  shinto_blessing: {
    id: 'shinto_blessing',
    name: 'Благословение Ками',
    nameEn: 'Kami Shrine Blessing',
    description:
      'Ускоряет накопление Небесного Духа на +50% и усиливает ауру исцеления святилищ и сохэев на +50%.',
    cost: { wood: 0, food: 140, gold: 160, stone: 0 },
    researchTime: 35,
    ageReq: 3,
    researchedAt: 'shrine',
    iconPath: 'icons/tech_shinto_blessing.png',
    effects: {
      spiritGenMultiplier: 1.5,
      shrineHealMultiplier: 1.5,
    },
  },
  bushido: {
    id: 'bushido',
    name: 'Кодекс Бусидо',
    nameEn: 'Way of Bushido',
    description:
      'Закаляет дух воинов: +2 к атаке ближнего боя и +10% к скорости для самураев, конницы и Даймё.',
    cost: { wood: 0, food: 200, gold: 150, stone: 0 },
    researchTime: 36,
    ageReq: 3,
    researchedAt: 'dojo',
    iconPath: 'icons/tech_bushido.png',
    effects: {
      bushidoAttackBonus: 2,
      bushidoMoveMultiplier: 1.1,
    },
  },
  ninja_arts: {
    id: 'ninja_arts',
    name: 'Тайные искусства Ига',
    nameEn: 'Iga Ninjutsu',
    description:
      'Наделяет синоби отточенными сюрикэнами: +4 к атаке, +1.5 к дальности и +15% к скорости бега.',
    cost: { wood: 0, food: 120, gold: 180, stone: 0 },
    researchTime: 32,
    ageReq: 3,
    researchedAt: 'dojo',
    iconPath: 'icons/tech_ninja_arts.png',
    effects: {
      shinobiAttackBonus: 4,
      shinobiRangeBonus: 1.5,
      shinobiMoveMultiplier: 1.15,
    },
  },
  stone_base: {
    id: 'stone_base',
    name: 'Фундамент Исигаки',
    nameEn: 'Ishigaki Stonework',
    description: 'Увеличивает прочность всех зданий клана на +20% и добавляет +1/+1 к броне построек.',
    cost: { wood: 150, food: 0, gold: 0, stone: 150 },
    researchTime: 35,
    ageReq: 3,
    researchedAt: 'castle',
    iconPath: 'icons/tech_stone_base.png',
    effects: {
      buildingHpMultiplier: 1.2,
      buildingArmorBonus: [1, 1],
    },
  },
  castle_archers: {
    id: 'castle_archers',
    name: 'Бойницы тэнсю',
    nameEn: 'Tenshu Arrow Slits',
    description:
      'Убирает мёртвую зону у башен ягура и замков и добавляет +2 стрелы к залпу замка.',
    cost: { wood: 100, food: 0, gold: 120, stone: 150 },
    researchTime: 35,
    ageReq: 3,
    researchedAt: 'castle',
    iconPath: 'icons/tech_castle_archers.png',
    effects: {
      removeBuildingMinRange: true,
      castleExtraArrows: 2,
    },
  },
  teppo_drills: {
    id: 'teppo_drills',
    name: 'Залповая стрельба Тэппо',
    nameEn: 'Teppo Volley Drills',
    description:
      'Усовершенствует пороховую тактику: +3 к урону и +2 к дальности для стрелков тэппо и орудий одзуцу.',
    cost: { wood: 100, food: 150, gold: 220, stone: 0 },
    researchTime: 38,
    ageReq: 4,
    researchedAt: 'archery',
    iconPath: 'icons/tech_teppo_drills.png',
    effects: {
      gunpowderAttackBonus: 3,
      gunpowderRangeBonus: 2,
    },
  },

  // === TOWN CENTER (Главная усадьба) ERA II–IV ===
  tc_village_watch: {
    id: 'tc_village_watch',
    name: 'Дозорные колокола',
    nameEn: 'Village Watch Bells',
    description: 'Увеличивает обзор всех зданий на +4 и грузоподъёмность крестьян на +4.',
    cost: { wood: 80, food: 90, gold: 0, stone: 0 },
    researchTime: 22,
    ageReq: 2,
    researchedAt: 'town_center',
    iconPath: 'icons/tech_house_lantern.png',
    effects: { buildingLosBonus: 4, villagerCarryBonus: 4 },
  },
  tc_clan_banner: {
    id: 'tc_clan_banner',
    name: 'Знамя клана',
    nameEn: 'Clan Mobilization Banner',
    description: 'Ускоряет обучение всех воинов и крестьян на +18% и даёт +1 стрелу усадьбе.',
    cost: { wood: 100, food: 140, gold: 100, stone: 0 },
    researchTime: 28,
    ageReq: 3,
    researchedAt: 'town_center',
    iconPath: 'icons/tech_bushido.png',
    effects: { trainSpeedMultiplier: 1.18, tcExtraArrows: 1 },
  },
  tc_imperial_edict: {
    id: 'tc_imperial_edict',
    name: 'Эдикт Сёгуната',
    nameEn: 'Shogunate Imperial Edict',
    description: 'Ускоряет накопление Духа на +30%, обучение войск на +15% и усиливает здания (+15% HP).',
    cost: { wood: 150, food: 220, gold: 200, stone: 100 },
    researchTime: 34,
    ageReq: 4,
    researchedAt: 'town_center',
    iconPath: 'icons/age_sengoku.png',
    effects: { spiritGenMultiplier: 1.3, trainSpeedMultiplier: 1.15, buildingHpMultiplier: 1.15 },
  },

  // === HOUSE (Дом минка) ERA I–IV ===
  house_hearth: {
    id: 'house_hearth',
    name: 'Очаг Ирори',
    nameEn: 'Irori Warm Hearth',
    description: 'Укрепляет дома (+20% прочности) и повышает производительность крестьян на +8%.',
    cost: { wood: 45, food: 45, gold: 0, stone: 0 },
    researchTime: 18,
    ageReq: 1,
    researchedAt: 'house',
    iconPath: 'icons/tech_house_lantern.png',
    effects: { houseHpMultiplier: 1.2, allGatherMultiplier: 1.08 },
  },
  house_tatami: {
    id: 'house_tatami',
    name: 'Покои с татами',
    nameEn: 'Tatami Chambers',
    description: 'Каждый дом минка даёт дополнительно +2 к лимиту населения.',
    cost: { wood: 55, food: 40, gold: 0, stone: 0 },
    researchTime: 24,
    ageReq: 2,
    researchedAt: 'house',
    iconPath: 'icons/age_heian.png',
    effects: { housePopBonus: 2 },
  },
  house_tile_roof: {
    id: 'house_tile_roof',
    name: 'Черепица Кавара',
    nameEn: 'Kawara Tile Roofs',
    description: 'Огнестойкая черепица: +25% прочности и +1/+3 к броне всех домов минка.',
    cost: { wood: 80, food: 0, gold: 60, stone: 70 },
    researchTime: 26,
    ageReq: 3,
    researchedAt: 'house',
    iconPath: 'icons/tech_stone_base.png',
    effects: { houseHpMultiplier: 1.25, houseArmorBonus: [1, 3] },
  },
  house_clan_quarter: {
    id: 'house_clan_quarter',
    name: 'Квартал вассалов',
    nameEn: 'Vassal Samurai Quarters',
    description: 'Каждый дом минка даёт ещё +2 к лимиту населения, а вся армия движется на +6% быстрее.',
    cost: { wood: 140, food: 120, gold: 120, stone: 60 },
    researchTime: 30,
    ageReq: 4,
    researchedAt: 'house',
    iconPath: 'icons/age_sengoku.png',
    effects: { housePopBonus: 2, allCombatMoveMultiplier: 1.06 },
  },

  // === MILL (Рисовый амбар) ERA I–IV ===
  mill_irrigation: {
    id: 'mill_irrigation',
    name: 'Оросительные каналы',
    nameEn: 'Irrigation Channels',
    description: 'Ускоряет сбор пищи и риса крестьянами на +14%.',
    cost: { wood: 55, food: 40, gold: 0, stone: 0 },
    researchTime: 18,
    ageReq: 1,
    researchedAt: 'mill',
    iconPath: 'icons/tech_rice_harvest.png',
    effects: { foodGatherMultiplier: 1.14 },
  },
  mill_terrace_paddy: {
    id: 'mill_terrace_paddy',
    name: 'Террасные чеки',
    nameEn: 'Terraced Paddies',
    description: 'Ускоряет сбор пищи на +12% и скорость сбора риса на полях дополнительно на +8%.',
    cost: { wood: 90, food: 80, gold: 30, stone: 0 },
    researchTime: 24,
    ageReq: 2,
    researchedAt: 'mill',
    iconPath: 'icons/tech_rice_harvest.png',
    effects: { foodGatherMultiplier: 1.12, farmGatherMultiplier: 1.08 },
  },
  mill_waterwheel: {
    id: 'mill_waterwheel',
    name: 'Водяная мельница',
    nameEn: 'River Waterwheel',
    description: 'Ускоряет сбор пищи на +16% и добавляет +4 к переносимому крестьянами грузу.',
    cost: { wood: 130, food: 110, gold: 70, stone: 0 },
    researchTime: 28,
    ageReq: 3,
    researchedAt: 'mill',
    iconPath: 'icons/tech_rice_harvest.png',
    effects: { foodGatherMultiplier: 1.16, villagerCarryBonus: 4 },
  },
  mill_imperial_granary: {
    id: 'mill_imperial_granary',
    name: 'Амбары Сёгуна',
    nameEn: 'Imperial Rice Granaries',
    description: 'Ускоряет сбор пищи на +20% и скорость сбора риса на полях дополнительно на +12%.',
    cost: { wood: 160, food: 150, gold: 120, stone: 40 },
    researchTime: 32,
    ageReq: 4,
    researchedAt: 'mill',
    iconPath: 'icons/tech_rice_harvest.png',
    effects: { foodGatherMultiplier: 1.2, farmGatherMultiplier: 1.12 },
  },

  // === LUMBER CAMP (Лесопилка) ERA I, III, IV ===
  lumber_iron_hatchet: {
    id: 'lumber_iron_hatchet',
    name: 'Кованые топоры',
    nameEn: 'Forged Woodcutter Axes',
    description: 'Острые топоры ускоряют вырубку леса на +14%.',
    cost: { wood: 40, food: 60, gold: 0, stone: 0 },
    researchTime: 18,
    ageReq: 1,
    researchedAt: 'lumber_camp',
    iconPath: 'icons/tech_bamboo_forestry.png',
    effects: { woodGatherMultiplier: 1.14 },
  },
  lumber_sawmill: {
    id: 'lumber_sawmill',
    name: 'Пилы Нокогири',
    nameEn: 'Nokogiri Pull-Saws',
    description: 'Ускоряет заготовку древесины на +18% и добавляет +3 к переносимой ноше.',
    cost: { wood: 90, food: 120, gold: 60, stone: 0 },
    researchTime: 28,
    ageReq: 3,
    researchedAt: 'lumber_camp',
    iconPath: 'icons/tech_bamboo_forestry.png',
    effects: { woodGatherMultiplier: 1.18, villagerCarryBonus: 3 },
  },
  lumber_cedar_guild: {
    id: 'lumber_cedar_guild',
    name: 'Гильдия кедра Суги',
    nameEn: 'Sugi Cedar Timber Guild',
    description: 'Ускоряет вырубку леса на +22% и снижает стоимость деревянных зданий на 12%.',
    cost: { wood: 120, food: 160, gold: 120, stone: 0 },
    researchTime: 32,
    ageReq: 4,
    researchedAt: 'lumber_camp',
    iconPath: 'icons/tech_bamboo_forestry.png',
    effects: { woodGatherMultiplier: 1.22, woodBuildingDiscount: 0.12 },
  },

  // === MINING CAMP (Лагерь рудокопов) ERA I–IV ===
  mining_iron_picks: {
    id: 'mining_iron_picks',
    name: 'Железные кирки',
    nameEn: 'Iron Mining Picks',
    description: 'Ускоряет добычу золота и камня на +15%.',
    cost: { wood: 55, food: 55, gold: 0, stone: 0 },
    researchTime: 20,
    ageReq: 1,
    researchedAt: 'mining_camp',
    iconPath: 'icons/tech_mining_pick.png',
    effects: { goldGatherMultiplier: 1.15, stoneGatherMultiplier: 1.15 },
  },
  mining_gold_sluice: {
    id: 'mining_gold_sluice',
    name: 'Промывка золота',
    nameEn: 'Sado Gold Sluicing',
    description: 'Увеличивает скорость добычи золота на +20%.',
    cost: { wood: 85, food: 95, gold: 40, stone: 0 },
    researchTime: 24,
    ageReq: 2,
    researchedAt: 'mining_camp',
    iconPath: 'icons/tech_market_koban.png',
    effects: { goldGatherMultiplier: 1.2 },
  },
  mining_quarry_chisels: {
    id: 'mining_quarry_chisels',
    name: 'Каменотёсы Исигаки',
    nameEn: 'Ishigaki Stone Chisels',
    description: 'Ускоряет добычу камня на +24% для возведения замков и стен.',
    cost: { wood: 100, food: 110, gold: 70, stone: 0 },
    researchTime: 26,
    ageReq: 3,
    researchedAt: 'mining_camp',
    iconPath: 'icons/tech_stone_base.png',
    effects: { stoneGatherMultiplier: 1.24 },
  },
  mining_deep_shafts: {
    id: 'mining_deep_shafts',
    name: 'Глубокие рудники Садо',
    nameEn: 'Deep Sado Shafts',
    description: 'Ускоряет добычу золота и камня ещё на +22% и добавляет +3 к ноше.',
    cost: { wood: 140, food: 140, gold: 120, stone: 50 },
    researchTime: 32,
    ageReq: 4,
    researchedAt: 'mining_camp',
    iconPath: 'icons/tech_mining_pick.png',
    effects: { goldGatherMultiplier: 1.22, stoneGatherMultiplier: 1.22, villagerCarryBonus: 3 },
  },

  // === FARM (Рисовое поле) ERA I–IV ===
  farm_seed_selection: {
    id: 'farm_seed_selection',
    name: 'Отборные зёрна',
    nameEn: 'Selected Rice Seed',
    description: 'Ускоряет сбор риса на +8% и увеличивает запас новых рисовых полей на +75.',
    cost: { wood: 45, food: 45, gold: 0, stone: 0 },
    researchTime: 18,
    ageReq: 1,
    researchedAt: 'farm',
    iconPath: 'icons/tech_rice_harvest.png',
    effects: { farmGatherMultiplier: 1.08, farmFoodBonus: 75 },
  },
  farm_fertilizer: {
    id: 'farm_fertilizer',
    name: 'Плодородный ил',
    nameEn: 'River Silt Fertilizer',
    description: 'Ускоряет сбор риса на +16% и увеличивает запас новых рисовых полей на +125.',
    cost: { wood: 75, food: 75, gold: 25, stone: 0 },
    researchTime: 22,
    ageReq: 2,
    researchedAt: 'farm',
    iconPath: 'icons/tech_rice_harvest.png',
    effects: { farmGatherMultiplier: 1.16, farmFoodBonus: 125 },
  },
  farm_double_crop: {
    id: 'farm_double_crop',
    name: 'Двойной урожай',
    nameEn: 'Double Rice Cropping',
    description: 'Ускоряет сбор риса на +15% и увеличивает запас новых рисовых полей на +175.',
    cost: { wood: 110, food: 100, gold: 60, stone: 0 },
    researchTime: 26,
    ageReq: 3,
    researchedAt: 'farm',
    iconPath: 'icons/tech_rice_harvest.png',
    effects: { farmGatherMultiplier: 1.15, farmFoodBonus: 175 },
  },
  farm_golden_harvest: {
    id: 'farm_golden_harvest',
    name: 'Золотая жатва',
    nameEn: 'Golden Harvest',
    description: 'Ускоряет сбор риса на +25% и увеличивает запас новых рисовых полей на +250.',
    cost: { wood: 140, food: 120, gold: 100, stone: 0 },
    researchTime: 30,
    ageReq: 4,
    researchedAt: 'farm',
    iconPath: 'icons/tech_rice_harvest.png',
    effects: { farmGatherMultiplier: 1.25, farmFoodBonus: 250 },
  },

  // === DOJO (Додзё) ERA I, II, IV ===
  dojo_yari_drills: {
    id: 'dojo_yari_drills',
    name: 'Строй копий Яри',
    nameEn: 'Yari Wall Drills',
    description: 'Закаляет копейщиков асигару: +15 к здоровью и +1 к атаке.',
    cost: { wood: 45, food: 75, gold: 25, stone: 0 },
    researchTime: 20,
    ageReq: 1,
    researchedAt: 'dojo',
    iconPath: 'icons/age_kamakura.png',
    effects: { ashigaruHpBonus: 15, ashigaruAttackBonus: 1 },
  },
  dojo_kendo_stance: {
    id: 'dojo_kendo_stance',
    name: 'Стойка Кэндо',
    nameEn: 'Kendo Sword Stance',
    description: 'Укрепляет самураев (+20 HP) и повышает атаку ближнего боя пехоты на +1.',
    cost: { wood: 0, food: 120, gold: 80, stone: 0 },
    researchTime: 26,
    ageReq: 2,
    researchedAt: 'dojo',
    iconPath: 'icons/tech_tamahagane.png',
    effects: { samuraiHpBonus: 20, meleeAttackBonus: 1 },
  },
  dojo_master_swordsmen: {
    id: 'dojo_master_swordsmen',
    name: 'Мастера Кэнсэй',
    nameEn: 'Kensei Sword Masters',
    description: 'Высшая школа меча: +25 к здоровью всей пехоты и +2 к атаке ближнего боя.',
    cost: { wood: 0, food: 220, gold: 200, stone: 0 },
    researchTime: 34,
    ageReq: 4,
    researchedAt: 'dojo',
    iconPath: 'icons/tech_bushido.png',
    effects: { infantryHpBonus: 25, meleeAttackBonus: 2 },
  },

  // === ARCHERY (Стрельбище Кюдзё) ERA II, III ===
  archery_bamboo_fletching: {
    id: 'archery_bamboo_fletching',
    name: 'Оперение ястреба',
    nameEn: 'Hawk-Feather Fletching',
    description: 'Повышает точность и урон лучников юми: +1 к урону и +1 к дальности.',
    cost: { wood: 80, food: 80, gold: 50, stone: 0 },
    researchTime: 24,
    ageReq: 2,
    researchedAt: 'archery',
    iconPath: 'icons/tech_yumi_archery.png',
    effects: { rangedAttackBonus: 1, rangedRangeBonus: 1 },
  },
  archery_fire_arrows: {
    id: 'archery_fire_arrows',
    name: 'Огненные стрелы Хия',
    nameEn: 'Hiya Fire Arrows',
    description: 'Зажигательные стрелы: +2 к урону лучников юми и +5 к урону по зданиям.',
    cost: { wood: 110, food: 120, gold: 130, stone: 0 },
    researchTime: 30,
    ageReq: 3,
    researchedAt: 'archery',
    iconPath: 'icons/tech_castle_archers.png',
    effects: { rangedAttackBonus: 2, rangedBuildingBonus: 5 },
  },

  // === STABLE (Конюшня Умая) ERA III, IV ===
  stable_barding: {
    id: 'stable_barding',
    name: 'Доспехи Баёрой',
    nameEn: 'Bayoroi Horse Barding',
    description: 'Лакированная броня скакунов: +25 к здоровью и +2/+2 к броне конных самураев.',
    cost: { wood: 0, food: 160, gold: 140, stone: 0 },
    researchTime: 30,
    ageReq: 3,
    researchedAt: 'stable',
    iconPath: 'icons/tech_oyoroi_armor.png',
    effects: { cavalryHpBonus: 25, cavalryArmorBonus: [2, 2] },
  },
  stable_shock_charge: {
    id: 'stable_shock_charge',
    name: 'Ураганный натиск',
    nameEn: 'Takeda Shock Charge',
    description: 'Сокрушительная конная атака: +3 к урону и +12% к скорости конницы.',
    cost: { wood: 0, food: 220, gold: 210, stone: 0 },
    researchTime: 34,
    ageReq: 4,
    researchedAt: 'stable',
    iconPath: 'icons/tech_takeda_steeds.png',
    effects: { cavalryAttackBonus: 3, cavalryMoveMultiplier: 1.12 },
  },

  // === FORGE (Кузница Кадзия) ERA III, IV ===
  forge_folded_steel: {
    id: 'forge_folded_steel',
    name: 'Ковка в сто слоёв',
    nameEn: 'Folded Damascus Steel',
    description: 'Оттачивает все клинки и стрелы: +2 к атаке ближнего боя и +1 к атаке стрелков.',
    cost: { wood: 60, food: 180, gold: 140, stone: 0 },
    researchTime: 32,
    ageReq: 3,
    researchedAt: 'forge',
    iconPath: 'icons/tech_tamahagane.png',
    effects: { meleeAttackBonus: 2, rangedAttackBonus: 1 },
  },
  forge_tosei_gusoku: {
    id: 'forge_tosei_gusoku',
    name: 'Доспехи Тосэй-гусоку',
    nameEn: 'Tosei-Gusoku Plate Armor',
    description: 'Пуленепробиваемые латы эпохи Сэнгоку: +2/+2 к броне всех боевых отрядов.',
    cost: { wood: 0, food: 220, gold: 220, stone: 0 },
    researchTime: 36,
    ageReq: 4,
    researchedAt: 'forge',
    iconPath: 'icons/tech_oyoroi_armor.png',
    effects: { allCombatArmorBonus: [2, 2] },
  },

  // === SHRINE (Святилище Дзиндзя) ERA II, IV ===
  shrine_purification: {
    id: 'shrine_purification',
    name: 'Обряд Мисоги',
    nameEn: 'Misogi Purification Rite',
    description: 'Ускоряет накопление Небесного Духа на +25% и исцеление у святилищ на +25%.',
    cost: { wood: 60, food: 80, gold: 90, stone: 0 },
    researchTime: 24,
    ageReq: 2,
    researchedAt: 'shrine',
    iconPath: 'icons/tech_shinto_blessing.png',
    effects: { spiritGenMultiplier: 1.25, shrineHealMultiplier: 1.25 },
  },
  shrine_celestial_grace: {
    id: 'shrine_celestial_grace',
    name: 'Милость Аматэрасу',
    nameEn: 'Amaterasu Celestial Grace',
    description: 'Ускоряет Дух на +40%, усиливает монахов сохэев (+25 HP, +3 к атаке).',
    cost: { wood: 0, food: 160, gold: 220, stone: 0 },
    researchTime: 34,
    ageReq: 4,
    researchedAt: 'shrine',
    iconPath: 'icons/age_heian.png',
    effects: { spiritGenMultiplier: 1.4, soheiHpBonus: 25, soheiAttackBonus: 3 },
  },

  // === MARKET (Рынок Итиба) ERA II–IV ===
  market_caravans: {
    id: 'market_caravans',
    name: 'Торговые тракты',
    nameEn: 'Tokaido Trade Roads',
    description: 'Улучшает курс обмена на рынке на 15% и ускоряет крестьян на +10%.',
    cost: { wood: 80, food: 80, gold: 60, stone: 0 },
    researchTime: 24,
    ageReq: 2,
    researchedAt: 'market',
    iconPath: 'icons/tech_straw_sandals.png',
    effects: { marketRateBonus: 0.15, villagerMoveMultiplier: 1.1 },
  },
  market_za_guilds: {
    id: 'market_za_guilds',
    name: 'Гильдии купцов Дза',
    nameEn: 'Za Merchant Guilds',
    description: 'Улучшает курс рынка ещё на 15% и приносит +1.8 золота/сек за каждый Рынок.',
    cost: { wood: 110, food: 120, gold: 120, stone: 0 },
    researchTime: 28,
    ageReq: 3,
    researchedAt: 'market',
    iconPath: 'icons/tech_market_koban.png',
    effects: { marketRateBonus: 0.15, marketGoldPerSec: 1.8 },
  },
  market_shogun_mint: {
    id: 'market_shogun_mint',
    name: 'Монетный двор Кобан',
    nameEn: 'Koban Imperial Mint',
    description: 'Чеканка золотых монет: каждый Рынок приносит ещё +3.5 золота/сек.',
    cost: { wood: 140, food: 150, gold: 180, stone: 60 },
    researchTime: 32,
    ageReq: 4,
    researchedAt: 'market',
    iconPath: 'icons/tech_market_koban.png',
    effects: { marketGoldPerSec: 3.5 },
  },

  // === WATCH TOWER (Дозорная ягура) ERA II–IV ===
  tower_watchfire: {
    id: 'tower_watchfire',
    name: 'Сигнальные огни',
    nameEn: 'Signal Watchfires',
    description: 'Увеличивает дальность стрельбы башен ягура на +2 и обзор на +4.',
    cost: { wood: 70, food: 0, gold: 45, stone: 60 },
    researchTime: 22,
    ageReq: 2,
    researchedAt: 'watch_tower',
    iconPath: 'icons/tech_castle_archers.png',
    effects: { towerRangeBonus: 2, buildingLosBonus: 3 },
  },
  tower_stone_base: {
    id: 'tower_stone_base',
    name: 'Каменный цоколь башни',
    nameEn: 'Stone Tower Masonry',
    description: 'Увеличивает прочность дозорных башен на +35% и добавляет +1 стрелу в залп.',
    cost: { wood: 80, food: 0, gold: 80, stone: 120 },
    researchTime: 28,
    ageReq: 3,
    researchedAt: 'watch_tower',
    iconPath: 'icons/tech_stone_base.png',
    effects: { towerHpMultiplier: 1.35, towerExtraArrows: 1 },
  },
  tower_matchlock_posts: {
    id: 'tower_matchlock_posts',
    name: 'Бойницы аркебузиров',
    nameEn: 'Teppo Tower Embrasures',
    description: 'Оснащает дозорные ягуры аркебузами: +4 к урону и +2 к дальности огня.',
    cost: { wood: 100, food: 0, gold: 150, stone: 130 },
    researchTime: 32,
    ageReq: 4,
    researchedAt: 'watch_tower',
    iconPath: 'icons/tech_teppo_drills.png',
    effects: { towerAttackBonus: 4, towerRangeBonus: 2 },
  },

  // === WALL (Стена Исигаки) ERA II–IV ===
  wall_plaster_coat: {
    id: 'wall_plaster_coat',
    name: 'Штукатурка Сиккуй',
    nameEn: 'Shikkui Fireproof Plaster',
    description: 'Покрывает стены защитным слоем: +25% прочности и +1/+2 к броне стен.',
    cost: { wood: 60, food: 0, gold: 30, stone: 80 },
    researchTime: 22,
    ageReq: 2,
    researchedAt: 'wall',
    iconPath: 'icons/tech_stone_base.png',
    effects: { wallHpMultiplier: 1.25, wallArmorBonus: [1, 2] },
  },
  wall_fortified_ishigaki: {
    id: 'wall_fortified_ishigaki',
    name: 'Высокий Исигаки',
    nameEn: 'Fortified Ishigaki Ramparts',
    description: 'Мощная каменная кладка: +40% прочности и +2/+3 к броне всех стен.',
    cost: { wood: 80, food: 0, gold: 80, stone: 160 },
    researchTime: 28,
    ageReq: 3,
    researchedAt: 'wall',
    iconPath: 'icons/tech_stone_base.png',
    effects: { wallHpMultiplier: 1.4, wallArmorBonus: [2, 3] },
  },
  wall_shogun_bastion: {
    id: 'wall_shogun_bastion',
    name: 'Бастион Сёгуна',
    nameEn: 'Shogunate Citadel Ramparts',
    description: 'Несокрушимые крепостные стены: +50% прочности и +3/+4 к броне стен.',
    cost: { wood: 100, food: 0, gold: 140, stone: 240 },
    researchTime: 34,
    ageReq: 4,
    researchedAt: 'wall',
    iconPath: 'icons/age_sengoku.png',
    effects: { wallHpMultiplier: 1.5, wallArmorBonus: [3, 4] },
  },

  // === CASTLE (Замок Сёгуна) ERA IV ===
  castle_siege_engineers: {
    id: 'castle_siege_engineers',
    name: 'Инженеры Одзуцу',
    nameEn: 'Siege Master Engineers',
    description: 'Усиливает осадные орудия (+4 урона, +2 дальности, +15% скорости) и Даймё (+45 HP).',
    cost: { wood: 150, food: 120, gold: 220, stone: 140 },
    researchTime: 36,
    ageReq: 4,
    researchedAt: 'castle',
    iconPath: 'icons/tech_siege_gunpowder.png',
    effects: { siegeAttackBonus: 4, siegeRangeBonus: 2, siegeMoveMultiplier: 1.15, daimyoHpBonus: 45 },
  },

  // === HERO ALTAR (Алтарь Героев) ERA II–IV ===
  hero_vitality_1: {
    id: 'hero_vitality_1',
    name: 'Закалка Духа Героя',
    nameEn: 'Hero Spirit Tempering',
    description: 'Увеличивает макс. здоровье Героя Алтаря на +160 ОЗ и даёт +2/+2 к броне.',
    cost: { wood: 0, food: 140, gold: 160, stone: 0 },
    researchTime: 26,
    ageReq: 2,
    researchedAt: 'hero_altar',
    iconPath: 'icons/tech_bushido.png',
    effects: { heroHpBonus: 160, heroArmorBonus: [2, 2] },
  },
  hero_mastery_1: {
    id: 'hero_mastery_1',
    name: 'Мастерство Легенды',
    nameEn: 'Legend Mastery',
    description: 'Увеличивает урон атак Героя Алтаря на +25% и ускоряет перезарядку всех умений на 20%.',
    cost: { wood: 0, food: 160, gold: 220, stone: 0 },
    researchTime: 30,
    ageReq: 3,
    researchedAt: 'hero_altar',
    iconPath: 'icons/tech_tamahagane.png',
    effects: { heroAttackMultiplier: 1.25, heroCooldownMultiplier: 0.80 },
  },
  hero_ascension_2: {
    id: 'hero_ascension_2',
    name: 'Вознесение Ками',
    nameEn: 'Kami Ascension',
    description: 'Дарует Герою Алтаря +240 ОЗ, +15% к скорости передвижения и +4 ОЗ/с регенерации.',
    cost: { wood: 0, food: 240, gold: 320, stone: 100 },
    researchTime: 36,
    ageReq: 4,
    prereq: 'hero_vitality_1',
    researchedAt: 'hero_altar',
    iconPath: 'icons/tech_shinto_blessing.png',
    effects: { heroHpBonus: 240, heroMoveMultiplier: 1.15, heroRegenBonus: 4.0 },
  },
};

export const TECH_LIST: TechDefinition[] = Object.values(TECHS);
