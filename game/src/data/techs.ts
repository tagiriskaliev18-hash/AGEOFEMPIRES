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
    minPopulation: 8,
    name: 'Эпоха Хэйан',
    nameEn: 'Heian Era',
    kanji: '平安',
    description:
      'Переход во II эпоху. Открывает стрельбище Кюдзё, конюшню Умая, кузницу Кадзия, святилище Дзиндзя, рынок, башни ягура, стены, самураев, лучников юми и конницу.',
    cost: { wood: 0, food: 450, gold: 0, stone: 0 },
    researchTime: 45,
    researchedAt: 'town_center',
    iconPath: 'icons/age_heian.png',
  },
  age_kamakura: {
    id: 'age_kamakura',
    targetAge: 3,
    reqAge: 2,
    minPopulation: 13,
    name: 'Эпоха Камакура',
    nameEn: 'Kamakura Era',
    kanji: '鎌倉',
    description:
      'Переход в III эпоху. Открывает Замок Сёгуна, великих Даймё, скрытных синоби, воинов-монахов сохэев, кодекс Бусидо и благословение Ками.',
    cost: { wood: 0, food: 700, gold: 250, stone: 0 },
    researchTime: 60,
    researchedAt: 'town_center',
    iconPath: 'icons/age_kamakura.png',
  },
  age_sengoku: {
    id: 'age_sengoku',
    targetAge: 4,
    reqAge: 3,
    minPopulation: 18,
    name: 'Эпоха Сэнгоку',
    nameEn: 'Sengoku Era',
    kanji: '戦国',
    description:
      'Переход в IV эпоху враждующих провинций. Открывает аркебузиров Тэппо, осадные орудия Одзуцу и залповые пороховые доктрины.',
    cost: { wood: 200, food: 950, gold: 550, stone: 150 },
    researchTime: 75,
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
  woodGatherMultiplier?: number;
  meleeAttackBonus?: number;
  infantryCavalryArmorBonus?: [number, number]; // [melee, pierce]
  rangedAttackBonus?: number;
  rangedRangeBonus?: number;
  buildingHpMultiplier?: number;
  buildingArmorBonus?: [number, number]; // [melee, pierce]
  bushidoAttackBonus?: number;
  bushidoMoveMultiplier?: number;
  cavalryHpBonus?: number;
  cavalryMoveMultiplier?: number;
  gunpowderAttackBonus?: number;
  gunpowderRangeBonus?: number;
  spiritGenMultiplier?: number;
  shrineHealMultiplier?: number;
  shinobiAttackBonus?: number;
  shinobiRangeBonus?: number;
  shinobiMoveMultiplier?: number;
  removeBuildingMinRange?: boolean;
  castleExtraArrows?: number;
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
};

export const TECH_LIST: TechDefinition[] = [
  TECHS.straw_sandals,
  TECHS.bamboo_forestry,
  TECHS.tamahagane,
  TECHS.oyoroi_armor,
  TECHS.yumi_archery,
  TECHS.takeda_steeds,
  TECHS.shinto_blessing,
  TECHS.bushido,
  TECHS.ninja_arts,
  TECHS.stone_base,
  TECHS.castle_archers,
  TECHS.teppo_drills,
];
