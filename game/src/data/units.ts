import type {
  Age,
  BonusTarget,
  BuildingKind,
  DamageType,
  ProjectileKind,
  Resources,
  UnitArmorClass,
  UnitKind,
} from './types';

export interface UnitStats {
  kind: UnitKind;
  name: string;
  nameEn: string;
  description: string;
  hp: number;
  attack: number;
  damageType: DamageType;
  bonusVs: Partial<Record<BonusTarget, number>>;
  armorClasses: UnitArmorClass[];
  meleeArmor: number;
  pierceArmor: number;
  range: number;
  minRange: number;
  /** Seconds between attacks */
  attackRate: number;
  /** Fraction of attack windup (0.35..0.55) before strike or projectile fires */
  hitTiming?: number;
  /** Projectiles per attack burst */
  burstCount?: number;
  /** World units per second */
  moveSpeed: number;
  /** Line of sight radius in world units */
  los: number;
  cost: Resources;
  /** Training duration in seconds */
  trainTime: number;
  ageReq: Age;
  trainedAt: BuildingKind;
  alsoTrainedAt?: BuildingKind[];
  popCost: number;
  modelPath: string;
  iconPath: string;
  scale: number;
  radius: number;
  projectileKind?: ProjectileKind;
  projectileSpeed?: number;
  splashRadius?: number;
  regenPerSec?: number;
  healRadius?: number;
  healRate?: number;
  auraRadius?: number;
  canGather?: boolean;
  canBuild?: boolean;
  carryCapacity?: number;
}

export const UNITS: Record<UnitKind, UnitStats> = {
  villager: {
    kind: 'villager',
    name: 'Крестьянин',
    nameEn: 'Villager (Nomin)',
    description:
      'Труженик деревни. Добывает лес, бамбук, рис, золото и камень, возводит и чинит постройки клана.',
    hp: 30,
    attack: 4,
    damageType: 'melee',
    bonusVs: {},
    armorClasses: ['villager'],
    meleeArmor: 0,
    pierceArmor: 0,
    range: 0.9,
    minRange: 0,
    attackRate: 2.0,
    hitTiming: 0.45,
    moveSpeed: 3.3,
    los: 12,
    cost: { wood: 0, food: 50, gold: 0, stone: 0 },
    trainTime: 18,
    ageReq: 1,
    trainedAt: 'town_center',
    popCost: 1,
    modelPath: 'models/unit_villager.glb',
    iconPath: 'icons/unit_villager.png',
    scale: 1.0,
    radius: 0.45,
    canGather: true,
    canBuild: true,
    carryCapacity: 10,
  },
  ashigaru: {
    kind: 'ashigaru',
    name: 'Асигару',
    nameEn: 'Yari Ashigaru',
    description:
      'Копейщик с длинным яри и шляпой дзингаса. «Стена копий» останавливает конный натиск с разгона, отбрасывая и раня всадников.',
    hp: 70,
    attack: 6,
    damageType: 'melee',
    bonusVs: {
      cavalry: 16,
    },
    armorClasses: ['infantry'],
    meleeArmor: 0,
    pierceArmor: 1,
    range: 1.4,
    minRange: 0,
    attackRate: 1.9,
    hitTiming: 0.4,
    moveSpeed: 3.9,
    los: 14,
    cost: { wood: 25, food: 35, gold: 0, stone: 0 },
    trainTime: 16,
    ageReq: 1,
    trainedAt: 'dojo',
    popCost: 1,
    modelPath: 'models/unit_ashigaru.glb',
    iconPath: 'icons/unit_ashigaru.png',
    scale: 1.05,
    radius: 0.5,
  },
  samurai: {
    kind: 'samurai',
    name: 'Самурай',
    nameEn: 'Katana Samurai',
    description:
      'Элитный мастер катаны в доспехе о-ёрой. Каждый 3-й удар — Иайдзюцу-крит с мощным рассечением соседних врагов.',
    hp: 105,
    attack: 12,
    damageType: 'melee',
    bonusVs: {
      building: 4,
      infantry: 3,
    },
    armorClasses: ['infantry'],
    meleeArmor: 2,
    pierceArmor: 2,
    range: 1.15,
    minRange: 0,
    attackRate: 1.5,
    hitTiming: 0.38,
    moveSpeed: 3.8,
    los: 15,
    cost: { wood: 0, food: 65, gold: 35, stone: 0 },
    trainTime: 22,
    ageReq: 2,
    trainedAt: 'dojo',
    popCost: 1,
    modelPath: 'models/unit_samurai.glb',
    iconPath: 'icons/unit_samurai.png',
    scale: 1.08,
    radius: 0.52,
  },
  yumi: {
    kind: 'yumi',
    name: 'Лучник Юми',
    nameEn: 'Yumi Archer',
    description:
      'Меткий стрелок с асимметричным луком юми. С III эпохи (или после «Искусства юми») осыпает врагов и постройки огненными стрелами.',
    hp: 45,
    attack: 6,
    damageType: 'pierce',
    bonusVs: {
      ashigaru: 3,
      monk: 3,
    },
    armorClasses: ['archer'],
    meleeArmor: 0,
    pierceArmor: 0,
    range: 12,
    minRange: 0,
    attackRate: 1.7,
    hitTiming: 0.45,
    moveSpeed: 3.6,
    los: 17,
    cost: { wood: 30, food: 0, gold: 40, stone: 0 },
    trainTime: 22,
    ageReq: 2,
    trainedAt: 'archery',
    popCost: 1,
    modelPath: 'models/unit_yumi.glb',
    iconPath: 'icons/unit_yumi.png',
    scale: 1.0,
    radius: 0.45,
    projectileKind: 'arrow',
    projectileSpeed: 29,
  },
  cavalry: {
    kind: 'cavalry',
    name: 'Конный самурай',
    nameEn: 'Kiba Samurai Cavalry',
    description:
      'Стремительный всадник в рогатом кабуто. Набирает разгон для сокрушительного натиска с отбрасыванием, но уязвим для «Стены копий» асигару.',
    hp: 140,
    attack: 12,
    damageType: 'melee',
    bonusVs: {
      archer: 5,
      siege: 6,
    },
    armorClasses: ['cavalry'],
    meleeArmor: 2,
    pierceArmor: 2,
    range: 1.35,
    minRange: 0,
    attackRate: 1.65,
    hitTiming: 0.42,
    moveSpeed: 5.6,
    los: 16,
    cost: { wood: 0, food: 65, gold: 70, stone: 0 },
    trainTime: 26,
    ageReq: 2,
    trainedAt: 'stable',
    popCost: 1,
    modelPath: 'models/unit_cavalry.glb',
    iconPath: 'icons/unit_cavalry.png',
    scale: 1.25,
    radius: 0.75,
  },
  shinobi: {
    kind: 'shinobi',
    name: 'Синоби',
    nameEn: 'Shinobi Ninja',
    description:
      'Мастер тени с широким обзором. Выполняет дымовой рывок на средней дистанции и обрушивает двойной залп сюрикэнов на стрелков и монахов.',
    hp: 78,
    attack: 10,
    damageType: 'pierce',
    bonusVs: {
      villager: 8,
      archer: 6,
      monk: 8,
    },
    armorClasses: ['infantry'],
    meleeArmor: 1,
    pierceArmor: 1,
    range: 6.5,
    minRange: 0,
    attackRate: 1.25,
    hitTiming: 0.36,
    burstCount: 2,
    moveSpeed: 5.2,
    los: 21,
    cost: { wood: 0, food: 50, gold: 65, stone: 0 },
    trainTime: 24,
    ageReq: 3,
    trainedAt: 'dojo',
    popCost: 1,
    modelPath: 'models/unit_shinobi.glb',
    iconPath: 'icons/unit_shinobi.png',
    scale: 1.02,
    radius: 0.46,
    projectileKind: 'shuriken',
    projectileSpeed: 34,
  },
  sohei: {
    kind: 'sohei',
    name: 'Монах Сохэй',
    nameEn: 'Sohei Warrior Monk',
    description:
      'Храмовый воин с нагинатой. Исцеляет раненых союзников импульсами талисманов Офуда и поражает кавалерию духовным уроном.',
    hp: 110,
    attack: 10,
    damageType: 'spirit',
    bonusVs: {
      cavalry: 6,
    },
    armorClasses: ['monk', 'infantry'],
    meleeArmor: 1,
    pierceArmor: 2,
    range: 1.4,
    minRange: 0,
    attackRate: 1.75,
    hitTiming: 0.42,
    moveSpeed: 3.9,
    los: 16,
    cost: { wood: 0, food: 45, gold: 80, stone: 0 },
    trainTime: 26,
    ageReq: 3,
    trainedAt: 'shrine',
    popCost: 1,
    modelPath: 'models/unit_sohei.glb',
    iconPath: 'icons/unit_sohei.png',
    scale: 1.06,
    radius: 0.5,
    regenPerSec: 1.5,
    healRadius: 6.5,
    healRate: 3.5,
  },
  teppo: {
    kind: 'teppo',
    name: 'Стрелок Тэппо',
    nameEn: 'Teppo Arquebusier',
    description:
      'Пехотинец с фитильной аркебузой тэппо. Бронебойный пороховой залп прошивает тяжёлую броню и отбрасывает врагов отдачей.',
    hp: 72,
    attack: 17,
    damageType: 'gunpowder',
    bonusVs: {
      infantry: 6,
      cavalry: 5,
    },
    armorClasses: ['gunpowder', 'infantry'],
    meleeArmor: 1,
    pierceArmor: 1,
    range: 13.5,
    minRange: 0,
    attackRate: 2.2,
    hitTiming: 0.35,
    moveSpeed: 3.6,
    los: 18,
    cost: { wood: 25, food: 35, gold: 65, stone: 0 },
    trainTime: 24,
    ageReq: 4,
    trainedAt: 'archery',
    alsoTrainedAt: ['dojo'],
    popCost: 1,
    modelPath: 'models/unit_teppo.glb',
    iconPath: 'icons/unit_teppo.png',
    scale: 1.04,
    radius: 0.48,
    projectileKind: 'musket_ball',
    projectileSpeed: 48,
  },
  daimyo: {
    kind: 'daimyo',
    name: 'Даймё',
    nameEn: 'Daimyo Warlord',
    description:
      'Великий полководец клана со знаменем сасимоно. Издаёт боевой клич Бусидо, ускоряя и усиливая союзников, и рубит врагов нодати.',
    hp: 280,
    attack: 20,
    damageType: 'melee',
    bonusVs: {
      building: 8,
    },
    armorClasses: ['hero', 'infantry'],
    meleeArmor: 4,
    pierceArmor: 4,
    range: 1.5,
    minRange: 0,
    attackRate: 1.35,
    hitTiming: 0.4,
    moveSpeed: 4.8,
    los: 20,
    cost: { wood: 0, food: 120, gold: 130, stone: 0 },
    trainTime: 38,
    ageReq: 3,
    trainedAt: 'castle',
    popCost: 2,
    modelPath: 'models/unit_daimyo.glb',
    iconPath: 'icons/unit_daimyo.png',
    scale: 1.35,
    radius: 0.72,
    regenPerSec: 1.0,
    auraRadius: 10,
  },
  ozutsu: {
    kind: 'ozutsu',
    name: 'Орудие Одзуцу',
    nameEn: 'Ozutsu Siege Cannon',
    description:
      'Тяжёлая осадная мортира Сэнгоку. Разрывает каменные замки и разметает целые отряды врага взрывной волной.',
    hp: 185,
    attack: 65,
    damageType: 'siege',
    bonusVs: {
      building: 145,
    },
    armorClasses: ['siege', 'gunpowder'],
    meleeArmor: 1,
    pierceArmor: 7,
    range: 24,
    minRange: 5,
    attackRate: 5.5,
    hitTiming: 0.5,
    moveSpeed: 2.1,
    los: 26,
    cost: { wood: 160, food: 0, gold: 190, stone: 0 },
    trainTime: 40,
    ageReq: 4,
    trainedAt: 'castle',
    popCost: 3,
    modelPath: 'models/unit_ozutsu.glb',
    iconPath: 'icons/unit_ozutsu.png',
    scale: 1.4,
    radius: 1.1,
    projectileKind: 'boulder',
    projectileSpeed: 22,
    splashRadius: 2.4,
  },
};

export const UNIT_LIST: UnitStats[] = [
  UNITS.villager,
  UNITS.ashigaru,
  UNITS.samurai,
  UNITS.yumi,
  UNITS.cavalry,
  UNITS.shinobi,
  UNITS.sohei,
  UNITS.teppo,
  UNITS.daimyo,
  UNITS.ozutsu,
];
