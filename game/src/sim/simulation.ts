import { BUILDINGS } from '../data/buildings.ts';
import { BRUSH_POWERS, CIVS } from '../data/civs.ts';
import { AGE_TECHS, TECHS } from '../data/techs.ts';
import type {
  Age,
  AgeTechId,
  AnimalEntity,
  BrushPowerId,
  BuildingEntity,
  BuildingKind,
  CivId,
  DamageType,
  EdoiaQuestState,
  FormationKind,
  GameConfig,
  GameMode,
  LavaFissureEntity,
  MythGuardianKind,
  PeasantQuestState,
  PlayableTeamId,
  PlayerCount,
  PlayerState,
  ProjectileEntity,
  ProjectileKind,
  QuestDialogPrompt,
  RallyTarget,
  ResourceKind,
  ResourceNode,
  Resources,
  SacredSiteEntity,
  SamuraiQuestState,
  SimEvent,
  SimEventType,
  SimSnapshot,
  SolarRevealBeacon,
  SolarSunEntity,
  TeamId,
  TechId,
  TreasureEntity,
  TreasureKind,
  UnitEntity,
  UnitKind,
  UnitOrder,
  UnitStance,
  Vec2,
} from '../data/types.ts';
import {
  isPlayableTeam,
  NEUTRAL_TEAM_EDOIA,
  NEUTRAL_TEAM_PEASANTS,
  NEUTRAL_TEAM_QUEST,
  NEUTRAL_TEAM_SHUMON,
} from '../data/types.ts';
import { UNITS } from '../data/units.ts';
import { getAIDifficultyEcoMultiplier, StrategicAI } from './ai.ts';
import type { SimCommandHost } from './ai.ts';
import { FogOfWar } from './fog.ts';
import {
  assignUnitsToSlotsUncrossed,
  getUnitFormationRoleRank as getDragFormationRoleRank,
  type FormationSlot,
} from './formationMath.ts';
import { createMulberry32, generateMap, MAP_HALF } from './mapGen.ts';
import type { MapData } from './mapGen.ts';
import { NavGrid } from './pathfinding.ts';

export const FIXED_TIMESTEP = 0.05; // 20 Hz simulation
const DEATH_DESPAWN_SECONDS = 3.5;
const TREE_FALL_SECONDS = 1.85;

export interface HeroSkillMeta {
  slot: 0 | 1 | 2 | 3;
  hotkey: string;
  name: string;
  shortLabel: string;
  iconPath: string;
  manaCost: number;
  cooldown: number;
  isUltimate?: boolean;
  desc: string;
}

export const HERO_ONIJUTSU_SKILLS: readonly HeroSkillMeta[] = [
  {
    slot: 0,
    hotkey: '1',
    name: 'Огненный Разлом · 裂焔',
    shortLabel: 'Разлом',
    iconPath: 'icons/skill_lava_fissure.png',
    manaCost: 50,
    cooldown: 14,
    desc: 'Ударяет булавой по земле и раскалывает почву пылающей трещиной с лавой (12.5м, 5.5с). Лава стремительно сжигает вражеские отряды и поджигает их.',
  },
  {
    slot: 1,
    hotkey: '2',
    name: 'Орда Терракоты · 陶軍',
    shortLabel: 'Терракота',
    iconPath: 'icons/skill_terracotta_horde.png',
    manaCost: 80,
    cooldown: 120,
    desc: 'Ударяет по земле — из трещин восстают 10 терракотовых статуй. У статуй по очереди вспыхивают золотые глаза, и они оживают в бою (32с, КД 2 мин, не более 1 Терракотовой армии на карте, без лимита населения).',
  },
  {
    slot: 2,
    hotkey: '3',
    name: 'Пожирание · 喰魂',
    shortLabel: 'Пожирание',
    iconPath: 'icons/skill_devour.png',
    manaCost: 0,
    cooldown: 20,
    desc: 'Без затрат маны (КД 20с): хватает любого вражеского воина (кроме командиров Даймё и Героев) и отправляет его прямо в пасть, восстанавливая здоровье. У конницы хватает всадника, а лошадь в панике убегает!',
  },
  {
    slot: 3,
    hotkey: '4',
    name: 'УЛЬТ: Демонический Легион · 魔軍',
    shortLabel: 'Легион',
    iconPath: 'icons/skill_demon_legion.png',
    manaCost: 105,
    cooldown: 42,
    isUltimate: true,
    desc: 'Воскрешает 10 случайных павших юнитов (как вражеских, так и союзных) в виде красных рогатых демонических копий с аурой огня и полным иммунитетом к огню (32с).',
  },
] as const;

export const HERO_DZUMAMOTO_SKILLS: readonly HeroSkillMeta[] = [
  {
    slot: 0,
    hotkey: '1',
    name: 'Сферы Гармонии · 光球',
    shortLabel: 'Сферы',
    iconPath: 'icons/skill_solar_orbs.png',
    manaCost: 45,
    cooldown: 13,
    desc: 'Массово навешивает сияющие золотые сферы регенерации на всех союзников вокруг (14м, 10с): мгновенно лечит +22 HP и непрерывно восстанавливает +11 HP/сек.',
  },
  {
    slot: 1,
    hotkey: '2',
    name: 'Солнечная Неуязвимость · 天盾',
    shortLabel: 'Щит 5с',
    iconPath: 'icons/skill_solar_aegis.png',
    manaCost: 75,
    cooldown: 26,
    desc: 'Окружает Дзумамото сияющим полем Солнца (11.5м), даруя герою и всем союзникам в радиусе ПОЛНУЮ неуязвимость ко всему урону на 5 секунд.',
  },
  {
    slot: 2,
    hotkey: '3',
    name: 'Проклятие Затмения · 日蝕',
    shortLabel: 'Затмение',
    iconPath: 'icons/skill_eclipse_curse.png',
    manaCost: 50,
    cooldown: 15,
    desc: 'Проклинает отряды противников в области (9.5м, 8с): враги под мраком затмения наносят на 38% меньше урона и замедляются на 45%.',
  },
  {
    slot: 3,
    hotkey: '4',
    name: 'УЛЬТ: Призыв Солнца · 天照',
    shortLabel: 'Солнце',
    iconPath: 'icons/skill_solar_zenith.png',
    manaCost: 105,
    cooldown: 45,
    isUltimate: true,
    desc: 'Из вихря частиц света над головой Дзумамото рождается реалистичное Солнце: испепеляет 10 случайных врагов (кроме командиров и героев) и даёт союзникам +40% скорости атаки и +40% урона на 8с!',
  },
] as const;

export const HERO_SHIRO_SKILLS: readonly HeroSkillMeta[] = [
  {
    slot: 0,
    hotkey: '1',
    name: 'Небесный Взлёт · 昇龍',
    shortLabel: 'Взлёт',
    iconPath: 'icons/skill_dragon_flight.png',
    manaCost: 40,
    cooldown: 16,
    desc: 'Дракон Кансай взмывает в небо на 6.5с: +42% скорости передвижения и свободный полёт над любыми преградами (реками, скалами, лесами, стенами и зданиями).',
  },
  {
    slot: 1,
    hotkey: '2',
    name: 'Пламя Кансая · 龍炎球',
    shortLabel: 'Файрбол',
    iconPath: 'icons/skill_dragon_fireball.png',
    manaCost: 55,
    cooldown: 14,
    desc: 'Кансай плюётся направленным огненным шаром (дальность 17м), который взрывается по области (3.5м) и поджигает всех врагов в зоне поражения.',
  },
  {
    slot: 2,
    hotkey: '3',
    name: 'Град Стрел · 矢雨',
    shortLabel: 'Град стрел',
    iconPath: 'icons/skill_arrow_hail.png',
    manaCost: 50,
    cooldown: 15,
    desc: 'Широ выпускает в область (4.4м) залп из 5 стрел + по 1 стреле за каждого союзного лучника рядом (до 15м, макс. 15 стрел). Каждая стрела усиливает сплеш-урон!',
  },
  {
    slot: 3,
    hotkey: '4',
    name: 'УЛЬТ: Разъединение с Драконом · 龍分離',
    shortLabel: 'Кансай 12с',
    iconPath: 'icons/skill_dragon_split.png',
    manaCost: 100,
    cooldown: 45,
    isUltimate: true,
    desc: 'Дракон Кансай вылетает из-под ног Широ на 12с как самостоятельный летающий юнит: устремляется к врагам и жжёт их сплеш-огнём. Драконом можно управлять отдельно, затем он возвращается к Широ! Если Широ погибнет, Кансай погибнет вместе с ним.',
  },
] as const;

export function getHeroSkills(kind: UnitKind): readonly HeroSkillMeta[] {
  if (kind === 'hero_dzumamoto') return HERO_DZUMAMOTO_SKILLS;
  if (kind === 'hero_shiro') return HERO_SHIRO_SKILLS;
  return HERO_ONIJUTSU_SKILLS;
}
const BASE_SPIRIT_REGEN = 1.5;
const SOHEI_SPIRIT_RATE = 0.4;
const AMATERASU_BLESSING_COOLDOWN = 20.0;
const AMATERASU_BLESSING_RADIUS = 9.0;
const AMATERASU_HEAL_AMOUNT = 20;
const AMATERASU_SPIRIT_BONUS = 12;

const DEFAULT_CONFIG: GameConfig = {
  mode: 'skirmish',
  playerCiv: 'oda',
  aiCiv: 'takeda',
  mapSize: 'medium',
  difficulty: 'normal',
  startingAge: 1,
  startingResources: { wood: 250, food: 250, gold: 150, stone: 150 },
  populationLimit: 100,
  seed: 1337,
  revealMap: false,
};

function getDefaultStartingResources(age: Age): Resources {
  if (age >= 4) {
    return { wood: 1000, food: 1000, gold: 800, stone: 500 };
  }
  if (age === 3) {
    return { wood: 700, food: 700, gold: 500, stone: 350 };
  }
  if (age === 2) {
    return { wood: 450, food: 450, gold: 300, stone: 200 };
  }
  return { wood: 250, food: 250, gold: 150, stone: 150 };
}

function isTreeResourceKind(kind: ResourceNode['kind']): boolean {
  return (
    kind === 'tree_sakura' ||
    kind === 'tree_bamboo' ||
    kind === 'tree_maple' ||
    kind === 'tree_pine'
  );
}

function cloneResources(r: Resources): Resources {
  return { wood: r.wood, food: r.food, gold: r.gold, stone: r.stone };
}

function emptyResources(): Resources {
  return { wood: 0, food: 0, gold: 0, stone: 0 };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerpAngle(current: number, target: number, t: number): number {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}

export class GameSimulation implements SimCommandHost {
  private readonly config: GameConfig;
  private readonly mode: GameMode;
  private readonly playerCount: PlayerCount;
  private readonly activeTeams: PlayableTeamId[];
  private readonly map: MapData;
  private readonly nav: NavGrid;
  private readonly fog: FogOfWar;
  private readonly ais: StrategicAI[] = [];
  private readonly humanTeams: Set<TeamId>;
  private readonly rng: () => number;

  private aiEnabled: boolean;
  private nextId = 1;
  private nextDialogId = 1;
  private tick = 0;
  private elapsedSeconds = 0;
  private accumulator = 0;
  private paused = false;
  private gameSpeed = 1.0;
  private winner: TeamId | null = null;
  private victoryReason: 'conquest' | 'sacred' | null = null;
  private sacredVictoryTeam: PlayableTeamId | null = null;
  private sacredVictoryTimer = 0;
  private navDirty = false;
  private navRebuildCooldown = 0;
  private pathsComputedThisTick = 0;
  private readonly maxPathsPerTick = 8;
  private lastUnderAttackEventTime: Record<TeamId, number> = {
    0: -999,
    1: -999,
    2: -999,
    3: -999,
    4: -999,
    5: -999,
    6: -999,
    7: -999,
    8: -999,
  };
  private marketTradesCount: Record<ResourceKind, number> = { wood: 0, food: 0, gold: 0, stone: 0 };
  private amaterasuBlessingTimer = 0;
  private questAccum = 0;
  private shumonAiAccum = 0;
  private sunmoPeaceTimer = 0;
  private sunmoPeaceCasterTeam: TeamId | null = null;
  private activeDialog: QuestDialogPrompt | null = null;
  private dialogClearTimer = 0;
  private samuraiQuest!: SamuraiQuestState;
  private edoiaQuest!: EdoiaQuestState;
  private peasantQuests: PeasantQuestState[] = [];
  private peasantStuckMap = new Map<number, { x: number; z: number; timer: number }>();

  private players: Record<TeamId, PlayerState>;
  private units: UnitEntity[] = [];
  private buildings: BuildingEntity[] = [];
  private resources: ResourceNode[] = [];
  private animals: AnimalEntity[] = [];
  private treasures: TreasureEntity[] = [];
  private sacredSites: SacredSiteEntity[] = [];
  private projectiles: ProjectileEntity[] = [];
  private lavaFissures: LavaFissureEntity[] = [];
  private solarSuns: SolarSunEntity[] = [];
  private solarReveals: SolarRevealBeacon[] = [];
  private fallenUnits: Array<{ kind: UnitKind; team: TeamId }> = [];
  private events: SimEvent[] = [];
  private covenantAlertedTeams = new Set<TeamId>();

  // Zero-GC Int32Array linked-list unit spatial hash (50x50 cells = 6m per cell over 300x300m world)
  private readonly hashGridDim = 50;
  private readonly hashCellSize = (MAP_HALF * 2) / 50;
  private readonly unitHashHead = new Int32Array(50 * 50);
  private unitHashNext = new Int32Array(512);
  private unitHashBuiltCount = -1;
  private readonly sepScratch: Vec2 = { x: 0, z: 0 };

  constructor(partialConfig: Partial<GameConfig> = {}) {
    const mode: GameMode = partialConfig.mode ?? 'skirmish';
    this.mode = mode;
    this.aiEnabled = mode !== 'training';

    const rawCount = partialConfig.playerCount ?? 2;
    this.playerCount = (rawCount === 3 || rawCount === 4 || rawCount === 5 ? rawCount : 2) as PlayerCount;
    const resolvedActive =
      partialConfig.activeTeams && partialConfig.activeTeams.length > 0
        ? Array.from(
            new Set(
              partialConfig.activeTeams.filter(
                (t): t is PlayableTeamId => Number.isInteger(t) && t >= 0 && t < this.playerCount
              )
            )
          )
        : Array.from({ length: this.playerCount }, (_, i) => i as PlayableTeamId);
    this.activeTeams = resolvedActive.length > 0 ? resolvedActive : [0];

    const resolvedStartingAge = Math.max(1, Math.min(4, partialConfig.startingAge ?? 1)) as Age;
    const resolvedResources = partialConfig.startingResources
      ? cloneResources(partialConfig.startingResources)
      : mode === 'training'
        ? { wood: 5000, food: 5000, gold: 5000, stone: 5000 }
        : getDefaultStartingResources(resolvedStartingAge);

    this.config = {
      ...DEFAULT_CONFIG,
      ...partialConfig,
      mode,
      playerCount: this.playerCount,
      startingAge: resolvedStartingAge,
      startingResources: resolvedResources,
      populationLimit:
        partialConfig.populationLimit ?? (mode === 'training' ? 200 : DEFAULT_CONFIG.populationLimit),
      revealMap: partialConfig.revealMap ?? (mode === 'training' ? true : DEFAULT_CONFIG.revealMap),
    };

    const defaultCivCycle: CivId[] = [
      this.config.playerCiv,
      this.config.aiCiv,
      'tokugawa',
      'iga',
      'uesugi',
    ];
    const slotCivs: CivId[] = Array.from({ length: 5 }, (_, idx) => this.config.slotCivs?.[idx] ?? defaultCivCycle[idx] ?? 'oda');
    const humanSet = new Set<TeamId>(this.config.humanTeams && this.config.humanTeams.length > 0 ? this.config.humanTeams : [0]);
    this.humanTeams = humanSet;

    this.rng = createMulberry32(this.config.seed ^ 0x9e3779b9);
    this.map = generateMap(this.config.seed, slotCivs[0], slotCivs[1], this.playerCount);
    this.nav = new NavGrid(this.map);
    this.fog = new FogOfWar(this.map, this.config.revealMap, this.config.localTeam ?? 0);

    for (const t of this.activeTeams) {
      if (!humanSet.has(t)) {
        this.ais.push(new StrategicAI(t, this.config.difficulty));
      }
    }

    const customNames = this.config.playerNames ?? {};
    const playerRecord = {} as Record<TeamId, PlayerState>;
    for (let t = 0 as TeamId; t <= 4; t = (t + 1) as TeamId) {
      const isActive = this.activeTeams.includes(t as PlayableTeamId);
      const defaultName = humanSet.has(t)
        ? t === 0
          ? 'Игрок'
          : `Игрок ${t + 1}`
        : `Сёгунат ИИ ${t + 1}`;
      playerRecord[t] = this.createPlayerState(t, slotCivs[t] ?? 'oda', customNames[t] ?? defaultName);
      if (!isActive) {
        playerRecord[t].defeated = true;
      }
    }
    playerRecord[NEUTRAL_TEAM_EDOIA] = this.createPlayerState(NEUTRAL_TEAM_EDOIA, 'uesugi', 'Племя Эдуя');
    playerRecord[NEUTRAL_TEAM_SHUMON] = this.createPlayerState(NEUTRAL_TEAM_SHUMON, 'takeda', 'Кочевники Шумоны');
    playerRecord[NEUTRAL_TEAM_QUEST] = this.createPlayerState(NEUTRAL_TEAM_QUEST, 'tokugawa', 'Самурай усадьбы');
    playerRecord[NEUTRAL_TEAM_PEASANTS] = this.createPlayerState(NEUTRAL_TEAM_PEASANTS, 'oda', 'Мирные жители');
    this.players = playerRecord;

    this.spawnInitialWorld();
    this.spawnQuestSettlements();
    this.spawnPeasantSettlements();
    this.nav.rebuildObstacles(this.buildings, this.resources);
    this.spawnSacredSites();
    for (const t of this.activeTeams) {
      this.recomputePopulation(t);
    }
    this.autoStartVillageLife();
    this.fog.update(0, this.units, this.buildings, true);
  }

  private createPlayerState(team: TeamId, civ: CivId, name: string): PlayerState {
    const maxSpirit = 150;
    return {
      team,
      civ,
      name,
      age: this.config.startingAge,
      ageUpInProgress: null,
      resources: cloneResources(this.config.startingResources),
      spirit: this.mode === 'training' && team === 0 ? maxSpirit : 60,
      maxSpirit,
      brushCooldowns: { bloom: 0, thunder: 0, gale: 0, sunrise: 0 },
      population: 0,
      popCap: 0,
      maxPopCap: this.config.populationLimit,
      researchedTechs: [],
      techsInProgress: [],
      altarPrayerCooldown: 0,
      townGuardCooldown: 0,
      alignment: 0,
      kitsuneGrantedTiers: [],
      oniGrantedTiers: [],
      kitsuneBonusUnitIds: [],
      oniBonusUnitIds: [],
      stats: {
        unitsTrained: 0,
        unitsLost: 0,
        enemiesKilled: 0,
        buildingsBuilt: 0,
        buildingsRazed: 0,
        resourcesGathered: emptyResources(),
      },
      defeated: false,
    };
  }

  private spawnInitialWorld(): void {
    // Resources
    for (const r of this.map.initialResources) {
      const y = this.map.sampleHeight(r.x, r.z);
      const resourceKind: ResourceKind = isTreeResourceKind(r.kind)
        ? 'wood'
        : r.kind === 'gold_mine'
          ? 'gold'
          : r.kind === 'stone_mine'
            ? 'stone'
            : 'food';
      const baseRadius =
        r.kind === 'gold_mine' || r.kind === 'stone_mine'
          ? 1.85
          : r.kind === 'berry_bush'
            ? 0.95
            : 1.05 * r.scale;
      this.resources.push({
        id: this.nextId++,
        kind: r.kind,
        resourceKind,
        x: r.x,
        y,
        z: r.z,
        rotation: r.rotation,
        scale: r.scale,
        amount: r.amount,
        maxAmount: r.amount,
        radius: baseRadius,
        depleted: false,
        fallProgress: 0,
      });
    }

    // Animals (Nara Deer, Kitsune Foxes, Sacred White Wolf Amaterasu)
    for (const a of this.map.initialAnimals) {
      const y = this.map.sampleHeight(a.x, a.z);
      const isAmaterasu = a.kind === 'amaterasu_wolf';
      const hp = isAmaterasu ? 999 : a.kind === 'deer' ? 14 : 12;
      const food = a.kind === 'deer' ? 280 : 0;
      this.animals.push({
        id: this.nextId++,
        kind: a.kind,
        team: a.team,
        x: a.x,
        y,
        z: a.z,
        vx: 0,
        vz: 0,
        rotation: a.rotation,
        hp,
        maxHp: hp,
        foodRemaining: food,
        radius: isAmaterasu ? 0.65 : a.kind === 'deer' ? 0.55 : 0.4,
        isHostile: false,
        isSacred: isAmaterasu || Boolean(a.isSacred),
        animState: 'Idle',
        attackCooldown: 0,
        homePos: { x: a.x, z: a.z },
        targetPos: null,
        targetUnitId: null,
        dead: false,
      });
    }

    const activeTeamSet = new Set<TeamId>(this.activeTeams);

    // Initial Buildings
    for (const b of this.map.initialBuildings) {
      if (!activeTeamSet.has(b.team)) continue;
      const civ = this.players[b.team].civ;
      const maxHp = this.computeBuildingMaxHp(b.team, b.kind);
      const stats = BUILDINGS[b.kind];
      const y = this.map.sampleHeight(b.x, b.z);
      this.buildings.push({
        id: this.nextId++,
        kind: b.kind,
        team: b.team,
        civ,
        x: b.x,
        y,
        z: b.z,
        rotation: b.rotation,
        hp: maxHp,
        maxHp,
        radius: stats.footprintRadius,
        isConstructed: true,
        buildProgress: 1,
        queue: [],
        rallyPoint:
          b.kind === 'town_center'
            ? {
                x: b.x + (b.team === 0 ? 5.5 : -5.5),
                z: b.z + (b.team === 0 ? -5.5 : 5.5),
              }
            : null,
        garrisonedUnitIds: [],
        attackCooldown: 0,
        targetEntityId: null,
        selected: false,
        controlGroup: null,
      });
    }

    // Initial Units
    for (const u of this.map.initialUnits) {
      if (!activeTeamSet.has(u.team)) continue;
      this.spawnUnitEntity(u.team, u.kind, u.x, u.z, u.rotation);
    }

    // Japanese Mythological Treasure Shrines & Yokai Guardians (Oni, Tengu, Kitsune, Kappa)
    this.spawnTreasuresAndGuardians();
  }

  private spawnTreasuresAndGuardians(): void {
    const specs: Array<{
      kind: TreasureKind;
      name: string;
      kanji: string;
      description: string;
      guardians: MythGuardianKind[];
      rewardResources: Resources;
      rewardSpirit?: number;
      rewardUnit?: UnitKind;
      rewardUnitCount?: number;
    }> = [
      {
        kind: 'chest_koban',
        name: 'Сундук Кобан',
        kanji: '小判箱',
        description: 'Древняя казна с золотыми монетами: +260 золота и +100 дерева.',
        guardians: ['kappa'],
        rewardResources: { wood: 100, food: 0, gold: 260, stone: 0 },
      },
      {
        kind: 'sacred_sakura_reliquary',
        name: 'Реликварий Сакуры',
        kanji: '桜の社',
        description: 'Священный ларец цветения: +240 риса и +75 Небесного Духа.',
        guardians: ['kitsune'],
        rewardResources: { wood: 0, food: 240, gold: 0, stone: 0 },
        rewardSpirit: 75,
      },
      {
        kind: 'shogun_armory',
        name: 'Арсенал Сёгуна',
        kanji: '武具庫',
        description: 'Тайник с доспехами и оружием: +160 золота, +140 камня и 2 самурая.',
        guardians: ['oni', 'tengu'],
        rewardResources: { wood: 0, food: 0, gold: 160, stone: 140 },
        rewardUnit: 'samurai',
        rewardUnitCount: 2,
      },
      {
        kind: 'kami_talisman',
        name: 'Алтарь Офуда',
        kanji: '御札壇',
        description: 'Храм горных духов: +110 Небесного Духа и +180 золота.',
        guardians: ['tengu'],
        rewardResources: { wood: 0, food: 0, gold: 180, stone: 0 },
        rewardSpirit: 110,
      },
      {
        kind: 'jade_pagoda',
        name: 'Нефритовая ступа',
        kanji: '翡翠塔',
        description: 'Реликвия древней династии: +180 дерева, +180 риса и +180 золота.',
        guardians: ['oni'],
        rewardResources: { wood: 180, food: 180, gold: 180, stone: 0 },
      },
      {
        kind: 'chest_koban',
        name: 'Сокровищница у переправы',
        kanji: '秘宝蔵',
        description: 'Забытый клад речного стража: +220 золота, +120 камня и +50 Духа.',
        guardians: ['kitsune', 'kappa'],
        rewardResources: { wood: 0, food: 0, gold: 220, stone: 120 },
        rewardSpirit: 50,
      },
    ];

    const GUARDIAN_STATS: Record<
      MythGuardianKind,
      { hp: number; radius: number; dmg: number; range: number }
    > = {
      oni: { hp: 230, radius: 0.9, dmg: 24, range: 2.1 },
      tengu: { hp: 155, radius: 0.72, dmg: 16, range: 8.5 },
      kitsune: { hp: 140, radius: 0.68, dmg: 15, range: 9.2 },
      kappa: { hp: 135, radius: 0.65, dmg: 16, range: 1.85 },
    };

    const margin = MAP_HALF - 20;
    const basePositions = Object.values(this.map.playerBases).filter((p): p is Vec2 => Boolean(p));
    const qz = this.map.questZones;
    const questCenters: Vec2[] = [
      qz.samuraiHouse,
      qz.banditCamp,
      qz.edoiaCity,
      qz.shumonVillage,
    ];

    const isValidTreasureSpot = (cx: number, cz: number, minResDist = 10): boolean => {
      if (cx < -margin || cx > margin || cz < -margin || cz > margin) return false;
      if (this.map.isWater(cx, cz) || !this.nav.isWorldWalkable(cx, cz)) return false;
      if (this.map.sampleHeight(cx, cz) < 0.35) return false;
      const n = this.map.sampleNormal(cx, cz);
      if (n.y < 0.85) return false;
      if (basePositions.some((b) => Math.hypot(b.x - cx, b.z - cz) < 34)) return false;
      if (questCenters.some((q) => Math.hypot(q.x - cx, q.z - cz) < 22)) return false;
      if (this.treasures.some((t) => Math.hypot(t.x - cx, t.z - cz) < 24)) return false;
      if (this.buildings.some((b) => Math.hypot(b.x - cx, b.z - cz) < 10)) return false;
      if (this.resources.some((r) => Math.hypot(r.x - cx, r.z - cz) < minResDist)) return false;
      return true;
    };

    const isValidGuardianSpot = (gx: number, gz: number): boolean => {
      if (gx < -MAP_HALF + 6 || gx > MAP_HALF - 6 || gz < -MAP_HALF + 6 || gz > MAP_HALF - 6) return false;
      if (this.map.isWater(gx, gz) || !this.nav.isWorldWalkable(gx, gz)) return false;
      if (this.map.sampleHeight(gx, gz) < 0.25) return false;
      if (this.buildings.some((b) => Math.hypot(b.x - gx, b.z - gz) < 4.5)) return false;
      return true;
    };

    const sectorRotation = this.rng() * Math.PI * 2;
    const sectorOrder = specs.map((_, i) => i);
    for (let i = sectorOrder.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = sectorOrder[i]!;
      sectorOrder[i] = sectorOrder[j]!;
      sectorOrder[j] = tmp;
    }

    for (let idx = 0; idx < specs.length; idx++) {
      const spec = specs[idx]!;
      const sectorIdx = sectorOrder[idx]!;
      const sectorAngle = sectorRotation + (sectorIdx / specs.length) * Math.PI * 2;

      let tx = 0;
      let tz = 0;
      let found = false;

      // Primary pass: spread shrines across distinct map sectors with randomized angle & radius
      for (let attempt = 0; attempt < 96; attempt++) {
        const angle = sectorAngle + (this.rng() - 0.5) * 0.9;
        const radius = 22 + this.rng() * 95;
        const cx = Math.cos(angle) * radius;
        const cz = Math.sin(angle) * radius;
        if (isValidTreasureSpot(cx, cz, 10)) {
          tx = cx;
          tz = cz;
          found = true;
          break;
        }
      }

      // Secondary pass: full-map random sampling if the assigned sector was blocked by river/cliffs
      if (!found) {
        for (let attempt = 0; attempt < 140; attempt++) {
          const angle = this.rng() * Math.PI * 2;
          const radius = 18 + this.rng() * 100;
          const cx = Math.cos(angle) * radius;
          const cz = Math.sin(angle) * radius;
          if (isValidTreasureSpot(cx, cz, 10)) {
            tx = cx;
            tz = cz;
            found = true;
            break;
          }
        }
      }

      if (!found) continue;

      const treasureId = this.nextId++;
      const guardianIds: number[] = [];
      for (let g = 0; g < spec.guardians.length; g++) {
        const gKind = spec.guardians[g]!;
        const gStats = GUARDIAN_STATS[gKind];
        const baseAng = this.rng() * Math.PI * 2 + g * 2.4;
        let gx = tx;
        let gz = tz;
        let gAng = baseAng;
        let gFound = false;

        for (const rad of [2.8, 3.6, 4.4, 2.2, 5.2]) {
          for (let step = 0; step < 12; step++) {
            const ang = baseAng + (step / 12) * Math.PI * 2;
            const candX = clamp(tx + Math.cos(ang) * rad, -MAP_HALF + 6, MAP_HALF - 6);
            const candZ = clamp(tz + Math.sin(ang) * rad, -MAP_HALF + 6, MAP_HALF - 6);
            if (isValidGuardianSpot(candX, candZ)) {
              gx = candX;
              gz = candZ;
              gAng = ang;
              gFound = true;
              break;
            }
          }
          if (gFound) break;
        }

        const gy = this.map.sampleHeight(gx, gz);
        const gid = this.nextId++;
        guardianIds.push(gid);
        this.animals.push({
          id: gid,
          kind: gKind,
          team: null,
          x: gx,
          y: gy,
          z: gz,
          vx: 0,
          vz: 0,
          rotation: gAng + Math.PI,
          hp: gStats.hp,
          maxHp: gStats.hp,
          foodRemaining: 0,
          radius: gStats.radius,
          isHostile: true,
          isSacred: false,
          isMythic: true,
          treasureId,
          attackDamage: gStats.dmg,
          attackRange: gStats.range,
          hitFlashTimer: 0,
          animState: 'Idle',
          attackCooldown: 0,
          homePos: { x: tx, z: tz },
          targetPos: null,
          targetUnitId: null,
          dead: false,
        });
      }

      this.treasures.push({
        id: treasureId,
        kind: spec.kind,
        name: spec.name,
        kanji: spec.kanji,
        description: spec.description,
        x: tx,
        y: this.map.sampleHeight(tx, tz),
        z: tz,
        rotation: this.rng() * Math.PI * 2,
        radius: 1.55,
        guardianIds,
        claimed: false,
        claimedBy: null,
        rewardResources: cloneResources(spec.rewardResources),
        rewardSpirit: spec.rewardSpirit,
        rewardUnit: spec.rewardUnit,
        rewardUnitCount: spec.rewardUnitCount,
      });
    }
  }

  public hasDemonBarracks(team: TeamId): boolean {
    return this.buildings.some((b) => b.team === team && b.hp > 0 && b.kind === 'demon_barracks');
  }

  private enforceDemonBarracksCovenant(team: TeamId): void {
    // 1. Kill all sacred clergy of this clan (sohei, uesugi_yamabushi, hero_dzumamoto)
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i]!;
      if (u.team !== team || u.hp <= 0) continue;
      if (!UNITS[u.kind].armorClasses.includes('monk')) continue;
      u.invulnerableTimer = 0;
      u.fireImmune = false;
      this.events.push({
        type: 'hero_dragon_fireball',
        team,
        pos: { x: u.x, y: u.y + 0.6, z: u.z },
        entityId: u.id,
      });
      this.applyDamageToUnit(u, u.maxHp + 99999, 'spirit', team, 0.35, false);
    }

    // 2. Purge any queued clergy / non-Onijutsu heroes from building production queues
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i]!;
      if (b.team !== team || b.hp <= 0 || b.queue.length === 0) continue;
      b.queue = b.queue.filter(
        (q) =>
          !(
            q.kind === 'unit' &&
            (q.id === 'sohei' ||
              q.id === 'uesugi_yamabushi' ||
              q.id === 'hero_dzumamoto' ||
              q.id === 'hero_shiro')
          )
      );
    }

    // 3. Ignite all religious shrines (Святилище Дзиндзя) so they burn down to ashes (Hero Altar stays intact!)
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i]!;
      if (b.team !== team || b.hp <= 0 || b.kind !== 'shrine') continue;
      if (!b.demonBurning) {
        b.demonBurning = true;
        this.events.push({
          type: 'hero_dragon_fireball',
          team,
          pos: { x: b.x, y: b.y + 1.5, z: b.z },
          entityId: b.id,
        });
      }
    }

    // 4. Emit crimson covenant alert toast the first time the covenant ignites
    if (!this.covenantAlertedTeams.has(team)) {
      this.covenantAlertedTeams.add(team);
      const bldg = this.buildings.find((b) => b.team === team && b.kind === 'demon_barracks' && b.hp > 0);
      this.events.push({
        type: 'karma_shift',
        team,
        pos: bldg ? { x: bldg.x, y: bldg.y + 1.5, z: bldg.z } : { x: 0, y: 1, z: 0 },
        detail:
          'oni_up:0:Тёмный обет! Постройка Казарм Демонов погубила всех священников и сожгла святилища — в Алтаре доступен только Онидзюцу!',
      });
    }
    this.recomputePopulation(team);
  }

  public hasActiveOrQueuedAltarHero(team: TeamId): boolean {
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i]!;
      if (u.team === team && u.hp > 0 && UNITS[u.kind].isAltarHero) return true;
    }
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i]!;
      if (b.team !== team || b.hp <= 0) continue;
      for (let q = 0; q < b.queue.length; q++) {
        const item = b.queue[q]!;
        if (item.kind === 'unit' && UNITS[item.id as UnitKind]?.isAltarHero) return true;
      }
    }
    return false;
  }

  private countActiveOrQueuedDaimyo(team: TeamId): number {
    return this.countTeamUnitKindWithQueue(team, 'daimyo');
  }

  private countTeamUnitKindWithQueue(team: TeamId, kind: UnitKind): number {
    let count = 0;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i]!;
      if (u.hp <= 0) continue;
      if (u.team === team && u.kind === kind) {
        count++;
      } else if (kind === 'demon_akuryo' && u.possessedByTeam === team) {
        count++;
      }
    }
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i]!;
      if (b.team !== team || b.hp <= 0) continue;
      for (let q = 0; q < b.queue.length; q++) {
        const item = b.queue[q]!;
        if (item.kind === 'unit' && item.id === kind) count++;
      }
    }
    return count;
  }

  /** When a unit or building is hit from long range (e.g. Ozutsu siege cannon at 24m),
   *  alert the victim & nearby idle military defenders to immediately counter-charge the attacker! */
  private triggerLongRangeCounterAggro(victim: UnitEntity, fromX: number, fromZ: number): void {
    if (victim.hp <= 0 || victim.garrisonedInId !== null) return;
    if (victim.kind === 'peaceful_peasant' || victim.team === NEUTRAL_TEAM_PEASANTS) {
      this.triggerPeasantPanic(victim.x, victim.z, fromX, fromZ, 12.0, 8.5);
      return;
    }
    if (victim.kind !== 'villager' && victim.stance !== 'stand_ground' && victim.order.kind === 'idle') {
      this.issueMove([victim.id], fromX, fromZ, true);
    }
    this.alertDefendersNearPoint(victim.team, victim.x, victim.z, fromX, fromZ, 14.0);
  }

  private alertDefendersNearPoint(
    team: TeamId,
    centerX: number,
    centerZ: number,
    attackerX: number,
    attackerZ: number,
    radius: number,
    attackerUnitId?: number,
  ): void {
    if (team === NEUTRAL_TEAM_PEASANTS) {
      this.triggerPeasantPanic(centerX, centerZ, attackerX, attackerZ, Math.max(radius, 14.0), 8.5);
      return;
    }
    if (team === NEUTRAL_TEAM_EDOIA || team === NEUTRAL_TEAM_QUEST || this.sunmoPeaceTimer > 0) {
      return;
    }
    const radSq = radius * radius;
    const responders: number[] = [];
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i]!;
      if (u.team !== team || u.hp <= 0 || u.garrisonedInId !== null) continue;
      if (
        u.kind === 'villager' ||
        u.kind === 'peaceful_peasant' ||
        u.kind === 'edoia_villager' ||
        u.kind === 'quest_wife' ||
        (u.kind === 'quest_samurai' && u.team === NEUTRAL_TEAM_QUEST) ||
        u.stance === 'stand_ground' ||
        u.order.kind !== 'idle'
      ) {
        continue;
      }
      const dx = u.x - centerX;
      const dz = u.z - centerZ;
      if (dx * dx + dz * dz <= radSq) {
        responders.push(u.id);
      }
    }
    if (responders.length > 0) {
      if (attackerUnitId !== undefined) {
        const atk = this.units.find(
          (a) =>
            a.id === attackerUnitId &&
            a.hp > 0 &&
            a.garrisonedInId === null &&
            (a.stealthTimer ?? 0) <= 0 &&
            this.areTeamsHostile(team, a.team)
        );
        if (atk) {
          this.issueAttackUnit(responders, atk.id);
          for (let ri = 0; ri < responders.length; ri++) {
            const ru = this.units.find((x) => x.id === responders[ri]);
            if (ru && ru.order.kind === 'attack_unit') {
              ru.order.isManualTarget = false;
            }
          }
          return;
        }
      }
      this.issueMove(responders, attackerX, attackerZ, true);
    }
  }

  private applyHeroLevelStats(u: UnitEntity, level: number, refillVitals: boolean): void {
    const clamped = Math.max(1, Math.min(10, level));
    const stats = UNITS[u.kind];
    u.heroLevel = clamped;
    u.heroPrimaryAttr = stats.heroPrimaryAttr ?? 'fire';
    const isSpiritHero = u.heroPrimaryAttr === 'spirit';
    u.heroAttrFire = Math.round(((isSpiritHero ? 16 : 24) + (clamped - 1) * (isSpiritHero ? 1.8 : 3.4)) * 10) / 10;
    u.heroAttrSteel = Math.round((18 + (clamped - 1) * 2.2) * 10) / 10;
    u.heroAttrSpirit = Math.round(((isSpiritHero ? 26 : 16) + (clamped - 1) * (isSpiritHero ? 3.6 : 1.8)) * 10) / 10;
    u.heroXpNext = Math.round(120 * Math.pow(1.42, clamped - 1));
    const prevMaxHp = u.maxHp;
    const nextMaxHp = Math.round(stats.hp + (clamped - 1) * (isSpiritHero ? 46 : 58));
    u.maxHp = nextMaxHp;
    const nextMaxMana = Math.round((isSpiritHero ? 165 : 145) + (clamped - 1) * (isSpiritHero ? 28 : 24));
    u.heroMaxMana = nextMaxMana;
    if (refillVitals) {
      u.hp = nextMaxHp;
      u.heroMana = nextMaxMana;
    } else {
      u.hp = Math.min(nextMaxHp, u.hp + Math.max(0, nextMaxHp - prevMaxHp) + 45);
      u.heroMana = Math.min(nextMaxMana, (u.heroMana ?? 0) + 35);
    }
  }

  private grantHeroXpNear(team: TeamId, x: number, z: number, xp: number): void {
    const hero = this.units.find((u) => u.team === team && u.hp > 0 && UNITS[u.kind].isAltarHero);
    if (!hero) return;
    const dist = Math.hypot(hero.x - x, hero.z - z);
    const earned = dist <= 18 ? xp : Math.round(xp * 0.35);
    if (earned <= 0) return;

    const curLvl = hero.heroLevel ?? 1;
    if (curLvl >= 10) return;
    hero.heroXp = (hero.heroXp ?? 0) + earned;
    let xpNeed = hero.heroXpNext ?? 120;
    let leveledUp = false;
    while ((hero.heroLevel ?? 1) < 10 && (hero.heroXp ?? 0) >= xpNeed) {
      hero.heroXp = (hero.heroXp ?? 0) - xpNeed;
      this.applyHeroLevelStats(hero, (hero.heroLevel ?? 1) + 1, false);
      xpNeed = hero.heroXpNext ?? 999;
      leveledUp = true;
    }
    const p = this.players[team];
    p.heroSavedKind = hero.kind;
    p.heroSavedLevel = hero.heroLevel ?? 1;
    p.heroSavedXp = hero.heroXp ?? 0;

    if (leveledUp) {
      this.events.push({
        type: 'hero_level_up',
        team,
        pos: { x: hero.x, y: hero.y + 1.4, z: hero.z },
        entityId: hero.id,
        detail: `${UNITS[hero.kind].name} · Ур. ${hero.heroLevel}`,
      });
    }
  }

  private spawnUnitEntity(team: TeamId, kind: UnitKind, x: number, z: number, rotation = 0): UnitEntity {
    const player = this.players[team];
    const civ = player.civ;
    const stats = UNITS[kind];
    const maxHp = this.computeUnitMaxHp(team, kind);
    const y = this.map.sampleHeight(x, z);
    const unit: UnitEntity = {
      id: this.nextId++,
      kind,
      team,
      civ,
      x,
      y,
      z,
      vx: 0,
      vz: 0,
      rotation,
      hp: maxHp,
      maxHp,
      radius: stats.radius,
      // Default to smart 'defensive' stance (AoE4 standard): holds line, engages threats, returns to post instead of suiciding across the map
      stance: 'defensive',
      formation: 'line',
      animState: 'Idle',
      animTime: 0,
      order: { kind: 'idle' },
      orderQueue: [],
      waypoints: [],
      leashOrigin: { x, z },
      attackCooldown: 0,
      attackSeq: 0,
      hitFlashTimer: 0,
      gatherTool: null,
      idleVariant: Math.floor(this.rng() * 4),
      buffTimer: 0,
      knockVx: 0,
      knockVz: 0,
      chargeTimer: 0,
      isCharged: false,
      comboCount: 0,
      smokeDashCooldown: 0,
      warCryCooldown: 0,
      stealthTimer: 0,
      stealthCooldown: 0,
      carryKind: null,
      carryAmount: 0,
      gatherTimer: 0,
      lastGatherNodeId: null,
      garrisonedInId: null,
      selected: false,
      controlGroup: null,
      deathTimer: 0,
    };
    if (stats.isAltarHero) {
      const savedLvl = player.heroSavedKind === kind ? (player.heroSavedLevel ?? 1) : 1;
      unit.heroXp = player.heroSavedKind === kind ? (player.heroSavedXp ?? 0) : 0;
      unit.heroSkillCooldowns = [0, 0, 0, 0];
      unit.heroCastAnimTimer = 0;
      unit.heroCastAnimState = null;
      unit.devourTargetUnitId = null;
      if (kind === 'hero_onijutsu') {
        unit.fireImmune = true;
      }
      this.applyHeroLevelStats(unit, savedLvl, true);
      player.heroSavedKind = kind;
      player.heroSavedLevel = unit.heroLevel;
      player.heroSavedXp = unit.heroXp;
      this.events.push({
        type: 'hero_summoned',
        team,
        pos: { x, y: y + 1.2, z },
        entityId: unit.id,
        detail: stats.name,
      });
    } else if (kind === 'demon_suuiba') {
      unit.suuibaLeapCooldown = 0;
    }
    this.units.push(unit);
    return unit;
  }

  private autoStartVillageLife(): void {
    const activeTeamSet = new Set<TeamId>(this.activeTeams);
    const activeInitialUnits = this.map.initialUnits.filter((u) => activeTeamSet.has(u.team));
    for (let i = 0; i < activeInitialUnits.length && i < this.units.length; i++) {
      const spawn = activeInitialUnits[i]!;
      const unit = this.units[i]!;
      if (spawn.autoRole === 'chop') {
        const tree = this.findNearestResourceNode(unit.x, unit.z, (r) => r.resourceKind === 'wood');
        if (tree) this.issueGather([unit.id], tree.id);
      } else if (spawn.autoRole === 'forage') {
        const berry = this.findNearestResourceNode(unit.x, unit.z, (r) => r.kind === 'berry_bush');
        if (berry) this.issueGather([unit.id], berry.id);
      } else if (spawn.autoRole === 'patrol' && spawn.patrolTarget) {
        this.issuePatrol([unit.id], spawn.patrolTarget.x, spawn.patrolTarget.z);
      }
    }
  }

  // ==================== PUBLIC API ====================

  public getConfig(): GameConfig {
    return this.config;
  }

  public getMode(): GameMode {
    return this.mode;
  }

  public isAiEnabled(): boolean {
    return this.aiEnabled;
  }

  public isRevealMap(): boolean {
    return this.fog.isRevealMap();
  }

  public isVisibleToTeam(team: TeamId, x: number, z: number): boolean {
    return this.fog.isVisible(team, x, z);
  }

  public sandboxSetAiEnabled(enabled: boolean): void {
    if (this.mode !== 'training') return;
    this.aiEnabled = enabled;
  }

  public sandboxSetAge(age: Age): void {
    if (this.mode !== 'training') return;
    age = Math.max(1, Math.min(4, age)) as Age;
    const player = this.players[0];
    player.age = age;
    player.ageUpInProgress = null;

    for (const b of this.buildings) {
      if (b.team === 0 && b.kind === 'town_center' && b.queue.length > 0) {
        b.queue = b.queue.filter((item) => item.kind !== 'age');
      }
    }

    // Rescale building HP when age changes (Tokugawa buildingHpByAge scales per era)
    for (const b of this.buildings) {
      if (b.team === 0 && b.hp > 0) {
        const newMax = this.computeBuildingMaxHp(0, b.kind);
        const ratio = b.hp / b.maxHp;
        b.maxHp = newMax;
        b.hp = Math.min(newMax, Math.max(1, Math.round(newMax * ratio)));
      }
    }

    const tc = this.buildings.find((b) => b.team === 0 && b.kind === 'town_center' && b.hp > 0);
    const pos = tc
      ? { x: tc.x, y: tc.y, z: tc.z }
      : {
          x: this.map.playerBase.x,
          y: this.map.sampleHeight(this.map.playerBase.x, this.map.playerBase.z),
          z: this.map.playerBase.z,
        };

    this.events.push({
      type: 'age_up',
      team: 0,
      pos,
      detail: `age_${age}`,
    });
  }

  public sandboxPlaceBuilding(
    kind: BuildingKind,
    x: number,
    z: number,
    team: TeamId = 0,
    rotation = 0,
  ): number | null {
    if (this.mode !== 'training') return null;
    const check = this.canPlaceBuilding(team, kind, x, z, true);
    if (!check.valid) return null;

    const player = this.players[team];
    const stats = BUILDINGS[kind];
    const maxHp = this.computeBuildingMaxHp(team, kind);
    const y = this.map.sampleHeight(x, z);

    const building: BuildingEntity = {
      id: this.nextId++,
      kind,
      team,
      civ: player.civ,
      x,
      y,
      z,
      rotation,
      hp: maxHp,
      maxHp,
      radius: stats.footprintRadius,
      isConstructed: true,
      buildProgress: 1,
      queue: [],
      rallyPoint:
        stats.trainableUnits.length > 0
          ? { x: x + (team === 0 ? 4.5 : -4.5), z: z + (team === 0 ? -4.5 : 4.5) }
          : null,
      garrisonedUnitIds: [],
      attackCooldown: 0,
      targetEntityId: null,
      selected: false,
      controlGroup: null,
      foodRemaining: stats.isFarm ? this.computeFarmFoodAmount(team) : undefined,
      gateLocked: kind === 'gate' ? false : undefined,
      gateOpenProgress: kind === 'gate' ? 0 : undefined,
    };

    this.buildings.push(building);
    this.navDirty = false;
    this.nav.rebuildObstacles(this.buildings, this.resources);
    player.stats.buildingsBuilt++;
    if (kind === 'demon_barracks') {
      this.enforceDemonBarracksCovenant(team);
    }
    this.recomputePopulation(team);
    this.fog.update(0, this.units, this.buildings, true);

    this.events.push({
      type: 'building_complete',
      team,
      pos: { x: building.x, y: building.y, z: building.z },
      entityId: building.id,
      detail: building.kind,
    });

    return building.id;
  }

  public sandboxPlaceWallLine(
    segments: ReadonlyArray<{ x: number; z: number; rotation: number }>,
    team: TeamId = 0,
  ): number[] {
    if (this.mode !== 'training') return [];
    const placedIds: number[] = [];
    const player = this.players[team];
    const stats = BUILDINGS.wall;
    const maxHp = this.computeBuildingMaxHp(team, 'wall');
    for (const seg of segments) {
      const check = this.canPlaceBuilding(team, 'wall', seg.x, seg.z, true);
      if (!check.valid) continue;
      const y = this.map.sampleHeight(seg.x, seg.z);
      const building: BuildingEntity = {
        id: this.nextId++,
        kind: 'wall',
        team,
        civ: player.civ,
        x: seg.x,
        y,
        z: seg.z,
        rotation: seg.rotation,
        hp: maxHp,
        maxHp,
        radius: stats.footprintRadius,
        isConstructed: true,
        buildProgress: 1,
        queue: [],
        rallyPoint: null,
        garrisonedUnitIds: [],
        attackCooldown: 0,
        targetEntityId: null,
        selected: false,
        controlGroup: null,
      };
      this.buildings.push(building);
      player.stats.buildingsBuilt++;
      placedIds.push(building.id);
    }
    if (placedIds.length > 0) {
      this.navDirty = false;
      this.nav.rebuildObstacles(this.buildings, this.resources);
      this.fog.update(0, this.units, this.buildings, true);
      const mid = this.buildings.find((b) => b.id === placedIds[Math.floor(placedIds.length / 2)]);
      if (mid) {
        this.events.push({
          type: 'building_complete',
          team,
          pos: { x: mid.x, y: mid.y, z: mid.z },
          entityId: mid.id,
          detail: 'wall',
        });
      }
    }
    return placedIds;
  }

  public sandboxSpawnUnit(kind: UnitKind, x: number, z: number, team: TeamId = 0): number | null {
    if (this.mode !== 'training') return null;
    // In Sandbox/Training mode allow spawning 1 of each distinct Altar Hero so players can test Onijutsu & Dzumamoto side-by-side!
    if (
      UNITS[kind].isAltarHero &&
      this.units.some((u) => u.team === team && u.hp > 0 && u.kind === kind)
    ) {
      return null;
    }
    const maxCount = UNITS[kind].maxCount;
    if (maxCount !== undefined && this.countTeamUnitKindWithQueue(team, kind) >= maxCount) {
      return null;
    }
    const margin = 2.5;
    let sx = clamp(x + (this.rng() - 0.5) * 2.2, -MAP_HALF + margin, MAP_HALF - margin);
    let sz = clamp(z + (this.rng() - 0.5) * 2.2, -MAP_HALF + margin, MAP_HALF - margin);

    if (!this.nav.isWorldWalkable(sx, sz)) {
      const cell = this.map.worldToCell(sx, sz);
      const safe = this.nav.findNearestWalkableCell(cell.cx, cell.cz, 12);
      if (!safe) return null;
      const w = this.map.cellToWorld(safe.cx, safe.cz);
      sx = w.x;
      sz = w.z;
    }

    const yaw = team === 0 ? 0.75 : -2.35;
    const spawned = this.spawnUnitEntity(team, kind, sx, sz, yaw);
    this.players[team].stats.unitsTrained++;
    this.recomputePopulation(team);
    this.fog.update(0, this.units, this.buildings, true);

    this.events.push({
      type: 'unit_trained',
      team,
      pos: { x: spawned.x, y: spawned.y, z: spawned.z },
      entityId: spawned.id,
      detail: kind,
    });

    return spawned.id;
  }

  public sandboxAddResources(amount = 5000): void {
    if (this.mode !== 'training') return;
    const res = this.players[0].resources;
    res.wood += amount;
    res.food += amount;
    res.gold += amount;
    res.stone += amount;
  }

  public sandboxSetRevealMap(reveal: boolean): void {
    if (this.mode !== 'training') return;
    this.fog.setRevealMap(reveal);
    this.fog.update(0, this.units, this.buildings, true);
  }

  public sandboxSetCiv(civ: CivId): void {
    if (this.mode !== 'training') return;
    this.players[0].civ = civ;
  }

  public sandboxRefillSpirit(team: TeamId = 0): void {
    if (this.mode !== 'training') return;
    const player = this.players[team];
    player.spirit = player.maxSpirit;
    player.brushCooldowns = { bloom: 0, thunder: 0, gale: 0, sunrise: 0 };
  }

  public sandboxAdjustKarma(team: TeamId, delta: number): void {
    if (this.mode !== 'training') return;
    this.adjustAlignment(team, delta, delta > 0 ? `Дар Кицунэ (+${delta})` : `Гнев Они (+${Math.abs(delta)})`);
  }

  /**
   * Opposing Karma System: Goddess Kitsune (alignment 0..+500) vs Demon Oni (alignment 0..-500).
   * Raising one strictly lowers the other. Dropping below a tier revokes passives, reclaims
   * gifted resources even into NEGATIVE DEBT, and defects gifted units (even dead ones!) to an enemy clan.
   */
  public adjustAlignment(team: TeamId, delta: number, reason = ''): void {
    if (!isPlayableTeam(team)) return;
    const player = this.players[team];
    if (!player || player.defeated) return;

    const prev = player.alignment ?? 0;
    const next = clamp(prev + delta, -500, 500);
    player.alignment = next;

    const kitsuneScore = Math.max(0, next);
    const oniScore = Math.max(0, -next);

    const basePos = this.map.playerBases[team] ?? this.map.playerBase;
    const spawnBonusUnits = (kind: UnitKind, count: number, bucket: number[]): void => {
      for (let i = 0; i < count; i++) {
        const ang = (i / Math.max(1, count)) * Math.PI * 2 + this.rng() * 0.5;
        const sx = clamp(basePos.x + Math.cos(ang) * 6.5, -MAP_HALF + 3, MAP_HALF - 3);
        const sz = clamp(basePos.z + Math.sin(ang) * 6.5, -MAP_HALF + 3, MAP_HALF - 3);
        const spawned = this.spawnUnitEntity(team, kind, sx, sz, ang);
        bucket.push(spawned.id);
      }
      this.recomputePopulation(team);
    };

    const pickEnemyTeam = (): PlayableTeamId => {
      for (const other of this.activeTeams) {
        if (other !== team && !this.players[other].defeated) return other;
      }
      return team === 0 ? 1 : 0;
    };

    const defectUnits = (bucket: number[], fallbackKind: UnitKind): void => {
      const enemy = pickEnemyTeam();
      const enemyBase = this.map.playerBases[enemy] ?? this.map.aiBase;
      for (let i = 0; i < bucket.length; i++) {
        const uid = bucket[i]!;
        const existing = this.units.find((u) => u.id === uid && u.hp > 0);
        if (existing) {
          existing.team = enemy;
          existing.selected = false;
          existing.order = { kind: 'attack_move', targetPos: { x: basePos.x, z: basePos.z } };
        } else {
          const ang = i * 1.3;
          const ex = clamp(enemyBase.x + Math.cos(ang) * 5.5, -MAP_HALF + 3, MAP_HALF - 3);
          const ez = clamp(enemyBase.z + Math.sin(ang) * 5.5, -MAP_HALF + 3, MAP_HALF - 3);
          this.spawnUnitEntity(enemy, fallbackKind, ex, ez, ang);
        }
      }
      bucket.length = 0;
      this.recomputePopulation(team);
      this.recomputePopulation(enemy);
    };

    // --- KITSUNE TIERS (100 / 200 / 300 / 400 / 500) ---
    const kTiers = [100, 200, 300, 400, 500];
    for (const tier of kTiers) {
      const has = player.kitsuneGrantedTiers.includes(tier);
      if (kitsuneScore >= tier && !has) {
        player.kitsuneGrantedTiers.push(tier);
        if (tier === 100) {
          player.resources.food += 250;
          player.resources.wood += 200;
        } else if (tier === 300) {
          spawnBonusUnits('sohei', 3, player.kitsuneBonusUnitIds);
        } else if (tier === 500) {
          player.resources.gold += 400;
          spawnBonusUnits('uesugi_yamabushi', 2, player.kitsuneBonusUnitIds);
        }
        this.events.push({
          type: 'karma_shift',
          team,
          pos: { x: basePos.x, y: this.map.sampleHeight(basePos.x, basePos.z) + 1.5, z: basePos.z },
          detail: `kitsune_up:${tier}:Богиня Кицунэ (${tier}/500) · Благословение открыто!`,
        });
      } else if (kitsuneScore < tier && has) {
        player.kitsuneGrantedTiers = player.kitsuneGrantedTiers.filter((t) => t !== tier);
        if (tier === 100) {
          player.resources.food -= 250;
          player.resources.wood -= 200;
        } else if (tier === 300) {
          defectUnits(player.kitsuneBonusUnitIds, 'sohei');
        } else if (tier === 500) {
          player.resources.gold -= 400;
          defectUnits(player.kitsuneBonusUnitIds, 'uesugi_yamabushi');
        }
        this.events.push({
          type: 'karma_shift',
          team,
          pos: { x: basePos.x, y: this.map.sampleHeight(basePos.x, basePos.z) + 1.5, z: basePos.z },
          detail: `kitsune_down:${tier}:Кара отступничества Кицунэ (<${tier}) · Дары изъяты!`,
        });
      }
    }

    // --- ONI TIERS (100 / 200 / 300 / 400 / 500) ---
    const oTiers = [100, 200, 300, 400, 500];
    for (const tier of oTiers) {
      const has = player.oniGrantedTiers.includes(tier);
      if (oniScore >= tier && !has) {
        player.oniGrantedTiers.push(tier);
        if (tier === 100) {
          player.resources.gold += 250;
          player.resources.stone += 150;
        } else if (tier === 300) {
          spawnBonusUnits('samurai', 3, player.oniBonusUnitIds);
        } else if (tier === 500) {
          player.resources.gold += 450;
          spawnBonusUnits('takeda_akazonae', 2, player.oniBonusUnitIds);
        }
        this.events.push({
          type: 'karma_shift',
          team,
          pos: { x: basePos.x, y: this.map.sampleHeight(basePos.x, basePos.z) + 1.5, z: basePos.z },
          detail:
            tier === 200
              ? 'oni_up:200:Демон Они (200/500) · Открыты Казармы Демонов (鬼兵舎)!'
              : `oni_up:${tier}:Демон Они (${tier}/500) · Тёмный дар пробуждён!`,
        });
      } else if (oniScore < tier && has) {
        player.oniGrantedTiers = player.oniGrantedTiers.filter((t) => t !== tier);
        if (tier === 100) {
          player.resources.gold -= 250;
          player.resources.stone -= 150;
        } else if (tier === 300) {
          defectUnits(player.oniBonusUnitIds, 'samurai');
        } else if (tier === 500) {
          player.resources.gold -= 450;
          defectUnits(player.oniBonusUnitIds, 'takeda_akazonae');
        }
        this.events.push({
          type: 'karma_shift',
          team,
          pos: { x: basePos.x, y: this.map.sampleHeight(basePos.x, basePos.z) + 1.5, z: basePos.z },
          detail:
            tier === 200
              ? 'oni_down:200:Кара Они (<200) · Казармы Демонов запечатаны!'
              : `oni_down:${tier}:Кара Они (<${tier}) · Тёмные дары отозваны!`,
        });
      }
    }

    if (reason && Math.abs(delta) >= 15) {
      this.events.push({
        type: 'karma_shift',
        team,
        pos: { x: basePos.x, y: this.map.sampleHeight(basePos.x, basePos.z) + 1.0, z: basePos.z },
        detail: `${delta > 0 ? 'kitsune_info' : 'oni_info'}:${Math.round(Math.abs(next))}:${reason}`,
      });
    }
  }

  /**
   * Cast one of the 3 Ōkami Celestial Brush powers:
   * - bloom (桜花): 40 Spirit, 18s CD, 12m radius -> +70 HP & 12s buff to allies
   * - thunder (迅雷): 65 Spirit, 25s CD, 8.5m radius -> 95 spirit damage to enemies & buildings
   * - gale (疾風): 50 Spirit, 22s CD, 11m radius -> 12s buff to allies, pushes enemies 2.5m + 25 spirit dmg
   */
  public castBrushPower(team: TeamId, powerId: BrushPowerId, x: number, z: number): boolean {
    if (this.winner !== null) return false;
    const player = this.players[team];
    if (!player || player.defeated) return false;

    const power = BRUSH_POWERS[powerId];
    if (!power) return false;
    if (player.brushCooldowns[powerId] > 0) return false;

    const isFreeSandbox = this.mode === 'training' && team === 0;
    const effSpiritCost = Math.round(power.spiritCost * CIVS[player.civ].modifiers.brushCostMultiplier);
    if (!isFreeSandbox && player.spirit < effSpiritCost) {
      return false;
    }

    if (isFreeSandbox) {
      player.spirit = player.maxSpirit;
      player.brushCooldowns[powerId] = 1.5;
    } else {
      player.spirit = Math.max(0, player.spirit - effSpiritCost);
      player.brushCooldowns[powerId] = power.cooldown;
    }

    const cx = clamp(x, -MAP_HALF + 1, MAP_HALF - 1);
    const cz = clamp(z, -MAP_HALF + 1, MAP_HALF - 1);
    const cy = this.map.sampleHeight(cx, cz);

    if (powerId === 'bloom') {
      const rSq = power.radius * power.radius;
      for (const u of this.units) {
        if (u.team !== team || u.hp <= 0 || u.garrisonedInId !== null) continue;
        const dx = u.x - cx;
        const dz = u.z - cz;
        if (dx * dx + dz * dz <= rSq) {
          u.hp = Math.min(u.maxHp, u.hp + 70);
          u.buffTimer = Math.max(u.buffTimer ?? 0, 12);
        }
      }
      this.events.push({
        type: 'brush_bloom',
        team,
        pos: { x: cx, y: cy, z: cz },
        detail: 'bloom',
      });
      return true;
    }

    if (powerId === 'thunder') {
      const rSq = power.radius * power.radius;
      for (const u of this.units) {
        if (u.team === team || !this.areTeamsHostile(team, u.team) || u.hp <= 0 || u.garrisonedInId !== null) continue;
        const dx = u.x - cx;
        const dz = u.z - cz;
        if (dx * dx + dz * dz <= rSq) {
          this.applyDamageToUnit(u, 50, 'spirit', team, 0.24);
        }
      }
      for (const b of this.buildings) {
        if (b.team === team || !this.areTeamsHostile(team, b.team) || b.hp <= 0) continue;
        const dist = Math.hypot(b.x - cx, b.z - cz);
        if (dist <= power.radius + b.radius * 0.5) {
          this.applyDamageToBuilding(b, 65, 'spirit', team);
        }
      }
      this.events.push({
        type: 'brush_thunder',
        team,
        pos: { x: cx, y: cy, z: cz },
        detail: 'thunder',
      });
      return true;
    }

    if (powerId === 'sunrise') {
      const rSq = power.radius * power.radius;
      for (const u of this.units) {
        if (u.hp <= 0 || u.garrisonedInId !== null) continue;
        const dx = u.x - cx;
        const dz = u.z - cz;
        if (dx * dx + dz * dz > rSq) continue;

        if (u.team === team) {
          u.hp = Math.min(u.maxHp, u.hp + 35);
          u.solarBuffTimer = Math.max(u.solarBuffTimer ?? 0, 10);
          u.buffTimer = Math.max(u.buffTimer ?? 0, 10);
        } else if (this.areTeamsHostile(team, u.team)) {
          if ((u.stealthTimer ?? 0) > 0) {
            u.stealthTimer = 0;
          }
          if (
            this.isDemonUnit(u) ||
            u.kind.startsWith('demon_') ||
            u.kind === 'shinobi' ||
            u.kind === 'iga_jonin'
          ) {
            this.applyDamageToUnit(u, 45, 'spirit', team, 0.28);
          }
        }
      }
      this.solarReveals.push({
        id: this.nextId++,
        team,
        x: cx,
        z: cz,
        radius: 20,
        remaining: 14,
      });
      this.fog.update(0, this.units, this.buildings, true, this.solarReveals);
      this.events.push({
        type: 'brush_sunrise',
        team,
        pos: { x: cx, y: cy, z: cz },
        detail: 'sunrise',
      });
      return true;
    }

    // gale (疾風)
    const rSq = power.radius * power.radius;
    for (const u of this.units) {
      if (u.hp <= 0 || u.garrisonedInId !== null) continue;
      const dx = u.x - cx;
      const dz = u.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq > rSq) continue;

      if (u.team === team) {
        u.buffTimer = Math.max(u.buffTimer ?? 0, 12);
      } else {
        const d = Math.sqrt(dSq);
        let dirX: number;
        let dirZ: number;
        if (d < 1e-4) {
          const ang = ((u.id * 2654435761) % 360) * (Math.PI / 180);
          dirX = Math.cos(ang);
          dirZ = Math.sin(ang);
        } else {
          dirX = dx / d;
          dirZ = dz / d;
        }
        for (const pushDist of [2.5, 1.8, 1.0]) {
          const px = clamp(u.x + dirX * pushDist, -MAP_HALF + 2, MAP_HALF - 2);
          const pz = clamp(u.z + dirZ * pushDist, -MAP_HALF + 2, MAP_HALF - 2);
          if (this.nav.isWorldWalkable(px, pz)) {
            u.x = px;
            u.z = pz;
            u.y = this.map.sampleHeight(px, pz);
            break;
          }
        }
        this.applyDamageToUnit(u, 25, 'spirit', team, 0.22);
      }
    }
    this.events.push({
      type: 'brush_gale',
      team,
      pos: { x: cx, y: cy, z: cz },
      detail: 'gale',
    });
    return true;
  }

  public getMap(): MapData {
    return this.map;
  }

  public getFog(): FogOfWar {
    return this.fog;
  }

  public getNavGrid(): NavGrid {
    return this.nav;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public setGameSpeed(speed: number): void {
    this.gameSpeed = clamp(speed, 0.25, 4.0);
  }

  public getSnapshot(): SimSnapshot {
    return {
      tick: this.tick,
      elapsedSeconds: this.elapsedSeconds,
      paused: this.paused,
      gameSpeed: this.gameSpeed,
      winner: this.winner,
      playerCount: this.playerCount,
      activeTeams: this.activeTeams,
      players: this.players,
      units: this.units,
      buildings: this.buildings,
      resources: this.resources,
      animals: this.animals,
      treasures: this.treasures,
      sacredSites: this.sacredSites,
      projectiles: this.projectiles,
      lavaFissures: this.lavaFissures,
      solarSuns: this.solarSuns,
      solarReveals: this.solarReveals,
      sacredVictoryTeam: this.sacredVictoryTeam,
      sacredVictoryTimer: this.sacredVictoryTimer,
      victoryReason: this.victoryReason,
      samuraiQuest: this.samuraiQuest,
      edoiaQuest: this.edoiaQuest,
      peasantQuests: this.peasantQuests,
      sunmoPeaceTimer: this.sunmoPeaceTimer,
      sunmoPeaceCasterTeam: this.sunmoPeaceCasterTeam,
      activeDialog: this.activeDialog,
      events: this.events,
    };
  }

  public dismissActiveDialog(): void {
    if (this.activeDialog?.peasantQuestId !== undefined) {
      const pq = this.peasantQuests.find((q) => q.id === this.activeDialog?.peasantQuestId);
      if (pq) pq.declineCooldown = 20.0;
    }
    this.activeDialog = null;
    this.dialogClearTimer = 0;
  }

  public areTeamsHostile(a: TeamId, b: TeamId): boolean {
    if (a === b) return false;
    // Edoia Pacifist Tribe (team 5) is ALWAYS protected by the unbreakable Shield of Goddess Sunmo!
    if (a === NEUTRAL_TEAM_EDOIA || b === NEUTRAL_TEAM_EDOIA) return false;
    // Peaceful Valley Peasants (team 8) NEVER attack anyone!
    if (a === NEUTRAL_TEAM_PEASANTS) return false;
    // Playable clans & Shumon raiders CAN attack peaceful peasants & their homesteads when explicitly ordered (but quest units do not)
    if (b === NEUTRAL_TEAM_PEASANTS) {
      return a !== NEUTRAL_TEAM_QUEST;
    }
    // Quest Samurai & Wife (team 7) are strictly neutral & invulnerable; bandits guard nearby without EVER targeting her!
    if (a === NEUTRAL_TEAM_QUEST || b === NEUTRAL_TEAM_QUEST) {
      return false;
    }
    return true;
  }

  /** Gift of Sunmo (unlocked by saving Edoia from Shumon Nomads): 30s Global Ceasefire across the entire map, 3-min CD!
   *  Hunting wild animals (deer/fox) remains allowed! */
  public castSunmoGift(team: TeamId): { ok: boolean; reason?: string } {
    const player = this.players[team];
    if (!player) return { ok: false, reason: 'Клан не найден' };
    if (!player.sunmoGiftUnlocked && this.mode !== 'training') {
      return { ok: false, reason: 'Выполните квест племени Эдуя (уничтожьте Шумонов), чтобы получить Дар Суньмо!' };
    }
    if ((player.sunmoGiftCooldown ?? 0) > 0.05) {
      return { ok: false, reason: `Дар Суньмо перезаряжается (${Math.ceil(player.sunmoGiftCooldown ?? 0)}с)` };
    }
    if (this.sunmoPeaceTimer > 0.05) {
      return { ok: false, reason: 'Мир богини Суньмо уже действует!' };
    }
    this.sunmoPeaceTimer = 30.0;
    this.sunmoPeaceCasterTeam = team;
    player.sunmoGiftCooldown = 180.0; // Once every 3 minutes!

    // Immediately halt all active PvP / PvE combat (except hunting wild animals!)
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i]!;
      if (u.hp <= 0) continue;
      if (u.pendingAttackTargetType === 'unit' || u.pendingAttackTargetType === 'building') {
        this.cancelPendingAttack(u);
      }
      if (u.order.kind === 'attack_unit' || u.order.kind === 'attack_building') {
        u.order = { kind: 'idle' };
        u.waypoints = [];
        u.animState = 'Idle';
      }
    }

    const base = this.map.playerBases[team as PlayableTeamId] ?? this.map.playerBase;
    this.activeDialog = {
      id: this.nextDialogId++,
      speaker: 'Богиня Суньмо · 孫母',
      title: 'Дар Суньмо активирован (30 сек)',
      text: 'Над всей долиной Синсю разлился священный свет Суньмо! На 30 секунд никто на карте не может атаковать друг друга (охота на животных разрешена).',
      questKind: 'sunmo',
    };
    this.dialogClearTimer = 9.0;
    this.events.push({
      type: 'sunmo_gift',
      team,
      pos: { x: base.x, y: this.map.sampleHeight(base.x, base.z) + 2.0, z: base.z },
      detail: '30',
    });
    return { ok: true };
  }

  /** Emergency Town Center Militia/Guards: spawns 6 temporary guards (60s lifetime, 0 pop, 5m CD) */
  public callTownGuards(team: TeamId, buildingId?: number): { ok: boolean; count: number; reason?: string } {
    const player = this.players[team];
    if (!player || player.defeated) {
      return { ok: false, count: 0, reason: 'Клан не найден' };
    }
    if ((player.townGuardCooldown ?? 0) > 0.05) {
      const rem = Math.ceil(player.townGuardCooldown);
      const mins = Math.floor(rem / 60);
      const secs = String(rem % 60).padStart(2, '0');
      return { ok: false, count: 0, reason: `Перезарядка призыва стражи: ${mins}:${secs}` };
    }
    const tc =
      (buildingId !== undefined
        ? this.buildings.find(
            (b) => b.id === buildingId && b.team === team && b.kind === 'town_center' && b.hp > 0 && b.isConstructed
          )
        : undefined) ??
      this.buildings.find((b) => b.team === team && b.kind === 'town_center' && b.hp > 0 && b.isConstructed);
    if (!tc) {
      return { ok: false, count: 0, reason: 'Нет готовой Главной усадьбы' };
    }

    const meleeKind: UnitKind = player.age >= 3 ? 'samurai' : 'ashigaru';
    const guardKinds: UnitKind[] = [meleeKind, meleeKind, meleeKind, meleeKind, 'yumi', 'yumi'];
    const ringRadius = tc.radius + 2.2;
    const nearEnemy = this.findNearestHostileUnit(tc.x, tc.z, team, 32, 0, true);
    const nearBeast = nearEnemy ? null : this.findNearestHostileAnimal(tc.x, tc.z, team, 26, true);

    for (let i = 0; i < guardKinds.length; i++) {
      const kind = guardKinds[i]!;
      const angle = (i / guardKinds.length) * Math.PI * 2;
      let spawnX = clamp(tc.x + Math.cos(angle) * ringRadius, -MAP_HALF + 3, MAP_HALF - 3);
      let spawnZ = clamp(tc.z + Math.sin(angle) * ringRadius, -MAP_HALF + 3, MAP_HALF - 3);
      if (!this.nav.isWorldWalkable(spawnX, spawnZ)) {
        const innerR = tc.radius + 1.35;
        const altX = clamp(tc.x + Math.cos(angle) * innerR, -MAP_HALF + 3, MAP_HALF - 3);
        const altZ = clamp(tc.z + Math.sin(angle) * innerR, -MAP_HALF + 3, MAP_HALF - 3);
        if (this.nav.isWorldWalkable(altX, altZ)) {
          spawnX = altX;
          spawnZ = altZ;
        }
      }
      const rot = Math.atan2(Math.cos(angle), Math.sin(angle));
      const guard = this.spawnUnitEntity(team, kind, spawnX, spawnZ, rot);
      guard.isTownGuard = true;
      guard.summonTimer = 60.0;
      guard.summonMaxTimer = 60.0;
      guard.stance = 'aggressive';
      guard.buffTimer = 60.0;

      if (nearEnemy && !(this.isAirborneUnit(nearEnemy) && this.isMeleeOnlyAttacker(kind))) {
        guard.order = {
          kind: 'attack_unit',
          targetId: nearEnemy.id,
          targetPos: { x: nearEnemy.x, z: nearEnemy.z },
        };
        guard.waypoints = this.findUnitPath(guard, nearEnemy.x, nearEnemy.z);
      } else if (nearBeast) {
        guard.order = {
          kind: 'attack_animal',
          targetId: nearBeast.id,
          targetPos: { x: nearBeast.x, z: nearBeast.z },
        };
        guard.waypoints = this.findUnitPath(guard, nearBeast.x, nearBeast.z);
      }
    }

    this.recomputePopulation(team);
    player.townGuardCooldown = 300.0;
    this.events.push({
      type: 'war_cry',
      team,
      pos: { x: tc.x, y: tc.y + 1.4, z: tc.z },
      entityId: tc.id,
      detail: 'town_guards',
    });
    return { ok: true, count: guardKinds.length };
  }

  public prayAtAltar(team: TeamId, buildingId: number): boolean {
    const b = this.buildings.find(
      (x) => x.id === buildingId && x.team === team && x.kind === 'hero_altar' && x.isConstructed && x.hp > 0
    );
    if (!b) return false;
    const player = this.players[team];
    if (!player || player.defeated) return false;

    if (this.hasDemonBarracks(team)) {
      this.events.push({
        type: 'karma_shift',
        team,
        pos: { x: b.x, y: b.y + 1.5, z: b.z },
        entityId: b.id,
        detail: 'prayer_blocked:0:Казарма Демонов осквернила земли — Богиня Кицунэ не принимает молитвы!',
      });
      return false;
    }

    if ((player.altarPrayerCooldown ?? 0) > 0.05) return false;

    const cost: Resources = { wood: 0, food: 35, gold: 45, stone: 0 };
    if (this.mode !== 'training') {
      if (!this.canAfford(player.resources, cost)) return false;
      this.deductResources(player.resources, cost);
    }

    player.altarPrayerCooldown = 22.0;

    const hasNearbyMonk = this.units.some(
      (u) =>
        u.team === team &&
        u.hp > 0 &&
        u.garrisonedInId === null &&
        (u.kind === 'sohei' || u.kind === 'uesugi_yamabushi') &&
        Math.hypot(u.x - b.x, u.z - b.z) <= 8.5
    );
    const gain = hasNearbyMonk ? 30 : 24;

    this.adjustAlignment(team, gain, `Молитва Богине Кицунэ на Алтаре (+${gain} Кицунэ)`);
    this.events.push({
      type: 'heal_pulse',
      team,
      pos: { x: b.x, y: b.y + 1.8, z: b.z },
    });
    this.events.push({
      type: 'amaterasu_blessing',
      team,
      pos: { x: b.x, y: b.y + 1.5, z: b.z },
      detail: `altar_prayer|${gain}`,
    });
    return true;
  }

  private getHeroCooldownMultiplier(team: TeamId): number {
    const player = this.players[team];
    if (!player) return 1;
    let mult = 1;
    for (const tid of player.researchedTechs) {
      const m = TECHS[tid]?.effects.heroCooldownMultiplier;
      if (m) mult *= m;
    }
    return mult;
  }

  public castHeroSkill(
    team: TeamId,
    heroUnitId: number,
    slot: 0 | 1 | 2 | 3,
    targetX?: number,
    targetZ?: number,
    targetUnitId?: number
  ): { ok: boolean; reason?: string } {
    const hero = this.units.find(
      (u) =>
        u.id === heroUnitId &&
        u.team === team &&
        u.hp > 0 &&
        u.garrisonedInId === null &&
        UNITS[u.kind].isAltarHero
    );
    if (!hero) return { ok: false, reason: 'Герой не найден' };
    if ((hero.stunTimer ?? 0) > 0 || hero.grappledByAnimalId != null) {
      return { ok: false, reason: 'Герой оглушён' };
    }

    const skills = getHeroSkills(hero.kind);
    const meta = skills[slot];
    if (!meta) return { ok: false, reason: 'Неизвестная способность' };
    if (!hero.heroSkillCooldowns || hero.heroSkillCooldowns.length < 4) {
      hero.heroSkillCooldowns = [0, 0, 0, 0];
    }
    if (hero.heroSkillCooldowns[slot] > 0.05) {
      return { ok: false, reason: `Перезарядка: ${Math.ceil(hero.heroSkillCooldowns[slot])}с` };
    }
    const mana = hero.heroMana ?? 0;
    if (mana < meta.manaCost) {
      return { ok: false, reason: `Недостаточно маны (нужно ${meta.manaCost})` };
    }

    const lvl = hero.heroLevel ?? 1;
    const cdMult = this.getHeroCooldownMultiplier(team);

    // =========================================================================
    // HERO: DZUMAMOTO — MESSENGER OF THE SUN (Посланник Солнца)
    // =========================================================================
    if (hero.kind === 'hero_dzumamoto') {
      // ── SKILL 1 [1]: ORBS OF HARMONY (Массовые сферы регенерации союзникам) ──
      if (slot === 0) {
        hero.heroMana = Math.max(0, mana - meta.manaCost);
        hero.heroSkillCooldowns[0] = meta.cooldown * cdMult;
        this.cancelPendingAttack(hero);
        hero.vx = 0;
        hero.vz = 0;
        hero.heroCastAnimState = 'CastSlam';
        hero.heroCastAnimTimer = 0.78;
        hero.animState = 'CastSlam';

        const radius = 14.5;
        const instantHeal = 22 + lvl * 3;
        let affected = 0;
        for (let i = 0; i < this.units.length; i++) {
          const ally = this.units[i]!;
          if (ally.team !== team || ally.hp <= 0 || ally.garrisonedInId !== null) continue;
          if (Math.hypot(ally.x - hero.x, ally.z - hero.z) <= radius) {
            ally.hp = Math.min(ally.maxHp, ally.hp + instantHeal);
            ally.regenOrbTimer = Math.max(ally.regenOrbTimer ?? 0, 10.0);
            ally.regenOrbTickTimer = 0.5;
            affected++;
          }
        }
        this.events.push({
          type: 'hero_solar_orbs',
          team,
          pos: { x: hero.x, y: hero.y + 1.4, z: hero.z },
          entityId: hero.id,
          detail: String(affected),
        });
        return { ok: true };
      }

      // ── SKILL 2 [2]: SOLAR TRANSCENDENCE (Полная неуязвимость 5с в радиусе!) ──
      if (slot === 1) {
        hero.heroMana = Math.max(0, mana - meta.manaCost);
        hero.heroSkillCooldowns[1] = meta.cooldown * cdMult;
        this.cancelPendingAttack(hero);
        hero.vx = 0;
        hero.vz = 0;
        hero.heroCastAnimState = 'CastSummon';
        hero.heroCastAnimTimer = 1.15;
        hero.animState = 'CastSummon';

        const radius = 11.5;
        const dur = 5.0;
        hero.transcendenceTimer = dur;
        hero.invulnerableTimer = Math.max(hero.invulnerableTimer ?? 0, dur);
        let shielded = 0;
        for (let i = 0; i < this.units.length; i++) {
          const ally = this.units[i]!;
          if (ally.team !== team || ally.hp <= 0 || ally.garrisonedInId !== null) continue;
          if (Math.hypot(ally.x - hero.x, ally.z - hero.z) <= radius) {
            ally.invulnerableTimer = Math.max(ally.invulnerableTimer ?? 0, dur);
            shielded++;
          }
        }
        this.events.push({
          type: 'hero_solar_aegis',
          team,
          pos: { x: hero.x, y: hero.y + 1.2, z: hero.z },
          entityId: hero.id,
          detail: String(shielded),
        });
        return { ok: true };
      }

      // ── SKILL 3 [3]: ECLIPSE CURSE (Проклятие отрядов врага: -38% урона и замедление) ──
      if (slot === 2) {
        let cx = hero.x + Math.sin(hero.rotation) * 7.5;
        let cz = hero.z + Math.cos(hero.rotation) * 7.5;
        if (typeof targetX === 'number' && typeof targetZ === 'number' && Number.isFinite(targetX) && Number.isFinite(targetZ)) {
          const dx = targetX - hero.x;
          const dz = targetZ - hero.z;
          const dist = Math.hypot(dx, dz);
          const maxCastRange = 16.0;
          if (dist > maxCastRange && dist > 0.01) {
            cx = hero.x + (dx / dist) * maxCastRange;
            cz = hero.z + (dz / dist) * maxCastRange;
          } else {
            cx = targetX;
            cz = targetZ;
          }
        } else {
          const nearEnemy = this.findNearestHostileUnit(hero.x, hero.z, team, 18, 0);
          if (nearEnemy) {
            cx = nearEnemy.x;
            cz = nearEnemy.z;
          }
        }
        cx = clamp(cx, -MAP_HALF + 2, MAP_HALF - 2);
        cz = clamp(cz, -MAP_HALF + 2, MAP_HALF - 2);

        hero.rotation = Math.atan2(cx - hero.x, cz - hero.z);
        hero.heroMana = Math.max(0, mana - meta.manaCost);
        hero.heroSkillCooldowns[2] = meta.cooldown * cdMult;
        this.cancelPendingAttack(hero);
        hero.vx = 0;
        hero.vz = 0;
        hero.heroCastAnimState = 'CastSlam';
        hero.heroCastAnimTimer = 0.78;
        hero.animState = 'CastSlam';

        const radius = 9.5;
        let cursed = 0;
        for (let i = 0; i < this.units.length; i++) {
          const enemy = this.units[i]!;
          if (!this.areTeamsHostile(team, enemy.team) || enemy.hp <= 0 || enemy.garrisonedInId !== null) continue;
          if ((enemy.invulnerableTimer ?? 0) > 0) continue;
          if (Math.hypot(enemy.x - cx, enemy.z - cz) <= radius) {
            enemy.curseTimer = Math.max(enemy.curseTimer ?? 0, 8.0);
            enemy.slowTimer = Math.max(enemy.slowTimer ?? 0, 8.0);
            cursed++;
          }
        }
        this.events.push({
          type: 'hero_eclipse_curse',
          team,
          pos: { x: cx, y: this.map.sampleHeight(cx, cz) + 0.6, z: cz },
          entityId: hero.id,
          detail: String(cursed),
        });
        return { ok: true };
      }

      // ── ULTIMATE [4]: SUMMON THE SUN (Призыв Солнца: испепелить 10 целей кроме командиров +40% atk/spd на 8с!) ──
      hero.heroMana = Math.max(0, mana - meta.manaCost);
      hero.heroSkillCooldowns[3] = meta.cooldown * cdMult;
      this.cancelPendingAttack(hero);
      hero.vx = 0;
      hero.vz = 0;
      hero.heroCastAnimState = 'CastDevour'; // Skyward dual-hand Solar Summon pose!
      hero.heroCastAnimTimer = 1.65;
      hero.animState = 'CastDevour';

      const sunEntity: SolarSunEntity = {
        id: this.nextId++,
        team,
        casterUnitId: hero.id,
        x: hero.x,
        y: hero.y + 5.2,
        z: hero.z,
        age: 0,
        maxLife: 4.8,
        detonated: false,
      };
      this.solarSuns.push(sunEntity);
      this.events.push({
        type: 'hero_solar_zenith_start',
        team,
        pos: { x: hero.x, y: hero.y + 5.2, z: hero.z },
        entityId: hero.id,
      });
      return { ok: true };
    }

    // =========================================================================
    // HERO: SHIRO — DRAGON RIDER ON KANSAI (Всадник Драконов Широ и Кансай)
    // =========================================================================
    if (hero.kind === 'hero_shiro') {
      const isSeparated = (hero.shiroDismountedTimer ?? 0) > 0.05;

      // ── SKILL 1 [1]: CELESTIAL FLIGHT (Взлёт: +42% скорость и полёт над преградами 6.5с!) ──
      if (slot === 0) {
        if (isSeparated) {
          return { ok: false, reason: 'Дракон Кансай сейчас летит отдельно от Широ!' };
        }
        hero.heroMana = Math.max(0, mana - meta.manaCost);
        hero.heroSkillCooldowns[0] = meta.cooldown * cdMult;
        hero.flyingTimer = 6.5;
        hero.heroCastAnimState = 'CastSummon';
        hero.heroCastAnimTimer = 0.45;
        hero.animState = 'CastSummon';
        // Convert existing route into a direct straight-line flight path!
        if (hero.waypoints.length > 0) {
          const dest = hero.waypoints[hero.waypoints.length - 1]!;
          hero.waypoints = [{ x: dest.x, z: dest.z }];
        }
        this.events.push({
          type: 'hero_dragon_flight',
          team,
          pos: { x: hero.x, y: hero.y + 1.2, z: hero.z },
          entityId: hero.id,
        });
        return { ok: true };
      }

      // ── SKILL 2 [2]: KANSAI FIREBALL (Направленный взрывающийся и поджигающий файрбол!) ──
      if (slot === 1) {
        const activeDragon = isSeparated
          ? this.units.find((d) => d.kind === 'kansai_dragon' && d.dragonOwnerHeroId === hero.id && d.hp > 0)
          : hero;
        const origin = activeDragon ?? hero;
        let tx = origin.x + Math.sin(origin.rotation) * 10.5;
        let tz = origin.z + Math.cos(origin.rotation) * 10.5;
        if (typeof targetX === 'number' && typeof targetZ === 'number' && Number.isFinite(targetX) && Number.isFinite(targetZ)) {
          const dx = targetX - origin.x;
          const dz = targetZ - origin.z;
          const dist = Math.hypot(dx, dz);
          const maxCastRange = 17.0;
          if (dist > maxCastRange && dist > 0.01) {
            tx = origin.x + (dx / dist) * maxCastRange;
            tz = origin.z + (dz / dist) * maxCastRange;
          } else if (dist > 0.8) {
            tx = targetX;
            tz = targetZ;
          }
        } else {
          const nearEnemy = this.findNearestHostileUnit(origin.x, origin.z, team, 18, 0);
          if (nearEnemy) {
            tx = nearEnemy.x;
            tz = nearEnemy.z;
          }
        }
        tx = clamp(tx, -MAP_HALF + 2, MAP_HALF - 2);
        tz = clamp(tz, -MAP_HALF + 2, MAP_HALF - 2);

        origin.rotation = Math.atan2(tx - origin.x, tz - origin.z);
        hero.heroMana = Math.max(0, mana - meta.manaCost);
        hero.heroSkillCooldowns[1] = meta.cooldown * cdMult;
        this.cancelPendingAttack(origin);
        origin.vx = 0;
        origin.vz = 0;
        origin.heroCastAnimState = 'CastSlam';
        origin.heroCastAnimTimer = 0.72;
        origin.animState = 'CastSlam';

        const fwdX = Math.sin(origin.rotation);
        const fwdZ = Math.cos(origin.rotation);
        const mouthY = origin.y + (this.isUnitFlying(origin) ? 3.5 : 2.15);
        const ty = this.map.sampleHeight(tx, tz) + 0.5;
        this.spawnProjectile({
          kind: 'dragon_fireball',
          team,
          damage: 68 + lvl * 8,
          damageType: 'spirit',
          bonusVsBuilding: 24,
          splashRadius: 3.5,
          startPos: { x: origin.x + fwdX * 1.9, y: mouthY, z: origin.z + fwdZ * 1.9 },
          targetPos: { x: tx, y: ty, z: tz },
          targetId: null,
          targetType: 'ground',
          speed: 18.5,
          arcHeight: 1.4,
          isFlaming: true,
          effectBurn: 4.5,
          knockbackForce: 2.2,
        });
        this.events.push({
          type: 'hero_dragon_fireball',
          team,
          pos: { x: origin.x + fwdX * 1.9, y: mouthY, z: origin.z + fwdZ * 1.9 },
          entityId: origin.id,
        });
        return { ok: true };
      }

      // ── SKILL 3 [3]: HAIL OF ARROWS (5 базовых стрел + 1 за каждого лучника рядом -> сплеш-урон!) ──
      if (slot === 2) {
        let tx = hero.x + Math.sin(hero.rotation) * 9.0;
        let tz = hero.z + Math.cos(hero.rotation) * 9.0;
        if (typeof targetX === 'number' && typeof targetZ === 'number' && Number.isFinite(targetX) && Number.isFinite(targetZ)) {
          const dx = targetX - hero.x;
          const dz = targetZ - hero.z;
          const dist = Math.hypot(dx, dz);
          const maxCastRange = 16.5;
          if (dist > maxCastRange && dist > 0.01) {
            tx = hero.x + (dx / dist) * maxCastRange;
            tz = hero.z + (dz / dist) * maxCastRange;
          } else {
            tx = targetX;
            tz = targetZ;
          }
        } else {
          const nearEnemy = this.findNearestHostileUnit(hero.x, hero.z, team, 18, 0);
          if (nearEnemy) {
            tx = nearEnemy.x;
            tz = nearEnemy.z;
          }
        }
        tx = clamp(tx, -MAP_HALF + 2, MAP_HALF - 2);
        tz = clamp(tz, -MAP_HALF + 2, MAP_HALF - 2);

        hero.rotation = Math.atan2(tx - hero.x, tz - hero.z);
        hero.heroMana = Math.max(0, mana - meta.manaCost);
        hero.heroSkillCooldowns[2] = meta.cooldown * cdMult;
        this.cancelPendingAttack(hero);
        hero.vx = 0;
        hero.vz = 0;
        hero.heroCastAnimState = null; // Shiro draws bow & launches volley toward target!
        hero.heroCastAnimTimer = 0;
        hero.animState = 'Attack';
        hero.attackSeq++;
        hero.attackCooldown = Math.max(hero.attackCooldown, 0.72);

        // Find nearby allied archers (yumi, oda_tanegashima, teppo) within 15m of Shiro —
        // EVERY nearby archer turns toward target, plays Attack animation, and shoots an arrow into the volley!
        const archerSenseRad = 15.0;
        const nearbyArcherList: UnitEntity[] = [];
        for (let i = 0; i < this.units.length; i++) {
          const ally = this.units[i]!;
          if (ally.team !== team || ally.id === hero.id || ally.hp <= 0 || ally.garrisonedInId !== null) continue;
          const isArcher = ally.kind === 'yumi' || ally.kind === 'oda_tanegashima' || ally.kind === 'teppo';
          if (isArcher && Math.hypot(ally.x - hero.x, ally.z - hero.z) <= archerSenseRad) {
            nearbyArcherList.push(ally);
            if (nearbyArcherList.length >= 10) break;
          }
        }
        for (let a = 0; a < nearbyArcherList.length; a++) {
          const ally = nearbyArcherList[a]!;
          ally.rotation = Math.atan2(tx - ally.x, tz - ally.z);
          ally.animState = 'Attack';
          ally.attackSeq++;
        }

        const nearbyArchers = nearbyArcherList.length;
        const totalArrows = Math.min(15, 5 + nearbyArchers);
        // Balanced cumulative splash damage: each arrow adds +12 (+1.2/lvl) damage!
        const perArrowDmg = 12 + Math.floor((lvl - 1) * 1.2);
        const totalSplashDamage = totalArrows * perArrowDmg;
        const hailRadius = 4.4;

        if (this.sunmoPeaceTimer <= 0) {
          for (let i = 0; i < this.units.length; i++) {
            const enemy = this.units[i]!;
            if (!this.areTeamsHostile(team, enemy.team) || enemy.hp <= 0 || enemy.garrisonedInId !== null) continue;
            const d = Math.hypot(enemy.x - tx, enemy.z - tz);
            if (d <= hailRadius + enemy.radius) {
              const falloff = 1.0 - (d / (hailRadius + enemy.radius)) * 0.35;
              this.applyDamageToUnit(enemy, Math.max(12, Math.round(totalSplashDamage * falloff)), 'pierce', team, 0.22);
            }
          }
          for (let i = 0; i < this.buildings.length; i++) {
            const b = this.buildings[i]!;
            if (!this.areTeamsHostile(team, b.team) || b.hp <= 0) continue;
            const d = Math.hypot(b.x - tx, b.z - tz);
            if (d <= hailRadius + b.radius) {
              this.applyDamageToBuilding(b, Math.round(totalSplashDamage * 0.45), 'pierce', team);
            }
          }
        }

        // Encode exact bow origin points: 5 arrows from Shiro's bow + 1 from each nearby archer!
        const shiroBowY = hero.y + (isSeparated ? 1.65 : (hero.flyingTimer ?? 0) > 0 ? 4.35 : 2.35);
        const origins: string[] = [];
        for (let s = 0; s < 5; s++) {
          const spread = (s - 2) * 0.24;
          const ox = hero.x + Math.cos(hero.rotation) * spread;
          const oz = hero.z - Math.sin(hero.rotation) * spread;
          origins.push(`${ox.toFixed(2)},${shiroBowY.toFixed(2)},${oz.toFixed(2)}`);
        }
        for (let a = 0; a < nearbyArcherList.length; a++) {
          const ally = nearbyArcherList[a]!;
          origins.push(`${ally.x.toFixed(2)},${(ally.y + 1.55).toFixed(2)},${ally.z.toFixed(2)}`);
        }

        const ty = this.map.sampleHeight(tx, tz);
        this.events.push({
          type: 'hero_arrow_hail',
          team,
          pos: { x: tx, y: ty + 0.35, z: tz },
          entityId: hero.id,
          detail: `${totalArrows}|${origins.join(';')}`,
        });
        return { ok: true };
      }

      // ── ULTIMATE [4]: DRAGON SEPARATION (Кансай вылетает из-под ног Широ на 12с, им можно управлять!) ──
      if (isSeparated) {
        return { ok: false, reason: 'Кансай уже в свободном полёте!' };
      }
      hero.heroMana = Math.max(0, mana - meta.manaCost);
      hero.heroSkillCooldowns[3] = meta.cooldown * cdMult;
      this.cancelPendingAttack(hero);

      // If Shiro was flying over water/trees/walls, place dismounted Shiro safely on nearest walkable tile!
      hero.flyingTimer = 0;
      if (!this.nav.isWorldWalkable(hero.x, hero.z)) {
        const cell = this.map.worldToCell(hero.x, hero.z);
        const safe = this.nav.findNearestWalkableCell(cell.cx, cell.cz, 12);
        if (safe) {
          const w = this.map.cellToWorld(safe.cx, safe.cz);
          hero.x = w.x;
          hero.z = w.z;
          hero.y = this.map.sampleHeight(w.x, w.z);
        }
      }
      hero.shiroDismountedTimer = 12.0;
      hero.heroCastAnimState = 'CastSummon';
      hero.heroCastAnimTimer = 0.55;
      hero.animState = 'CastSummon';

      // Spawn controllable flying Dragon Kansai surging forward from beneath Shiro!
      const fwdX = Math.sin(hero.rotation);
      const fwdZ = Math.cos(hero.rotation);
      const dxSpawn = clamp(hero.x + fwdX * 2.2, -MAP_HALF + 3, MAP_HALF - 3);
      const dzSpawn = clamp(hero.z + fwdZ * 2.2, -MAP_HALF + 3, MAP_HALF - 3);
      const dragon = this.spawnUnitEntity(team, 'kansai_dragon', dxSpawn, dzSpawn, hero.rotation);
      dragon.summonTimer = 12.0;
      dragon.summonMaxTimer = 12.0;
      dragon.flyingTimer = 12.5;
      dragon.dragonOwnerHeroId = hero.id;
      dragon.fireImmune = true;
      dragon.animState = 'Fly';
      const dragonHp = 340 + (lvl - 1) * 28;
      dragon.maxHp = dragonHp;
      dragon.hp = dragonHp;

      // Immediately launch Kansai toward the nearest enemy!
      const nearEnemy = this.findNearestHostileUnit(dragon.x, dragon.z, team, 34, 0);
      const nearBldg = !nearEnemy ? this.findNearestHostileBuilding(dragon.x, dragon.z, team, 34) : null;
      if (nearEnemy) {
        this.issueMove([dragon.id], nearEnemy.x, nearEnemy.z, true);
      } else if (nearBldg) {
        this.issueMove([dragon.id], nearBldg.x, nearBldg.z, true);
      } else {
        const flyX = clamp(dragon.x + fwdX * 12, -MAP_HALF + 4, MAP_HALF - 4);
        const flyZ = clamp(dragon.z + fwdZ * 12, -MAP_HALF + 4, MAP_HALF - 4);
        this.issueMove([dragon.id], flyX, flyZ, true);
      }

      this.events.push({
        type: 'hero_dragon_split',
        team,
        pos: { x: hero.x, y: hero.y + 1.4, z: hero.z },
        entityId: dragon.id,
      });
      return { ok: true };
    }

    // =========================================================================
    // HERO: DEMON ONIJUTSU (Демон Онидзюцу)
    // =========================================================================

    // ── SKILL 1 [1]: LAVA FISSURE (Огненный Разлом) ──
    if (slot === 0) {
      let dirX = Math.sin(hero.rotation);
      let dirZ = Math.cos(hero.rotation);
      if (typeof targetX === 'number' && typeof targetZ === 'number' && Number.isFinite(targetX) && Number.isFinite(targetZ)) {
        const dx = targetX - hero.x;
        const dz = targetZ - hero.z;
        const len = Math.hypot(dx, dz);
        if (len > 0.4) {
          dirX = dx / len;
          dirZ = dz / len;
        }
      } else {
        const nearEnemy = this.findNearestHostileUnit(hero.x, hero.z, team, 18, 0);
        if (nearEnemy) {
          const dx = nearEnemy.x - hero.x;
          const dz = nearEnemy.z - hero.z;
          const len = Math.hypot(dx, dz);
          if (len > 0.2) {
            dirX = dx / len;
            dirZ = dz / len;
          }
        }
      }

      hero.rotation = Math.atan2(dirX, dirZ);
      hero.heroMana = Math.max(0, mana - meta.manaCost);
      hero.heroSkillCooldowns[0] = meta.cooldown * cdMult;
      this.cancelPendingAttack(hero);
      hero.devourTargetUnitId = null;
      hero.vx = 0;
      hero.vz = 0;
      hero.heroCastAnimState = 'CastSlam';
      hero.heroCastAnimTimer = 0.85;
      hero.animState = 'CastSlam';

      const fissureLen = 12.5;
      const startX = clamp(hero.x + dirX * 1.15, -MAP_HALF + 2, MAP_HALF - 2);
      const startZ = clamp(hero.z + dirZ * 1.15, -MAP_HALF + 2, MAP_HALF - 2);
      const endX = clamp(startX + dirX * fissureLen, -MAP_HALF + 2, MAP_HALF - 2);
      const endZ = clamp(startZ + dirZ * fissureLen, -MAP_HALF + 2, MAP_HALF - 2);

      const fissure: LavaFissureEntity = {
        id: this.nextId++,
        team,
        sourceUnitId: hero.id,
        startX,
        startZ,
        endX,
        endZ,
        width: 2.55,
        life: 5.5,
        maxLife: 5.5,
        dps: 28 + lvl * 4,
        tickTimer: 0.05, // immediate initial burn burst
      };
      this.lavaFissures.push(fissure);
      this.events.push({
        type: 'hero_lava_fissure',
        team,
        pos: { x: (startX + endX) * 0.5, y: this.map.sampleHeight((startX + endX) * 0.5, (startZ + endZ) * 0.5), z: (startZ + endZ) * 0.5 },
        entityId: hero.id,
        detail: `${startX.toFixed(1)},${startZ.toFixed(1)},${endX.toFixed(1)},${endZ.toFixed(1)}`,
      });
      return { ok: true };
    }

    // ── SKILL 2 [2]: TERRACOTTA HORDE (Орда Терракоты — герой бьёт по земле, восстают 10 статуй и по очереди зажигают глаза!) ──
    if (slot === 1) {
      const hasActiveTerracotta = this.units.some(
        (u) =>
          u.hp > 0 &&
          (u.kind === 'terracotta_warrior' ||
            (u.kind === 'hero_onijutsu' && (u.pendingSummonTimer ?? 0) > 0)),
      );
      if (hasActiveTerracotta) {
        return { ok: false, reason: 'На карте уже призвана Терракотовая армия (макс. 1 на всю карту)!' };
      }
      hero.heroMana = Math.max(0, mana - meta.manaCost);
      hero.heroSkillCooldowns[1] = meta.cooldown * cdMult;
      this.cancelPendingAttack(hero);
      hero.devourTargetUnitId = null;
      hero.vx = 0;
      hero.vz = 0;
      const nearEnemy = this.findNearestHostileUnit(hero.x, hero.z, team, 24, 0);
      if (nearEnemy) {
        hero.rotation = Math.atan2(nearEnemy.x - hero.x, nearEnemy.z - hero.z);
      }
      hero.heroCastAnimState = 'CastSummon';
      hero.heroCastAnimTimer = 1.05;
      hero.animState = 'CastSummon';
      // Trigger the 10 emerging Qin Terracotta Statues on the exact Kanabo ground-pound frame!
      hero.pendingSummonTimer = 0.36;
      return { ok: true };
    }

    // ── ULTIMATE [4]: DEMONIC LEGION (Воскрешает 10 случайных павших юнитов как красных рогатых демонов с аурой огня!) ──
    if (slot === 3) {
      hero.heroMana = Math.max(0, mana - meta.manaCost);
      hero.heroSkillCooldowns[3] = meta.cooldown * cdMult;
      this.cancelPendingAttack(hero);
      hero.devourTargetUnitId = null;
      hero.vx = 0;
      hero.vz = 0;
      hero.heroCastAnimState = 'CastSummon';
      hero.heroCastAnimTimer = 1.05;
      hero.animState = 'CastSummon';

      const fallbackKinds: UnitKind[] = ['samurai', 'ashigaru', 'cavalry', 'yumi', 'shinobi', 'sohei', 'teppo'];
      const chosenKinds: UnitKind[] = [];
      if (this.fallenUnits.length > 0) {
        const pool = this.fallenUnits.map((f) => f.kind);
        // Shuffle pool deterministically so 10 random fallen warriors (both enemy & ally) rise!
        for (let i = pool.length - 1; i > 0; i--) {
          const j = Math.floor(this.rng() * (i + 1));
          const tmp = pool[i]!;
          pool[i] = pool[j]!;
          pool[j] = tmp;
        }
        for (let i = 0; i < 10; i++) {
          if (i < pool.length) {
            chosenKinds.push(pool[i]!);
          } else {
            chosenKinds.push(pool[Math.floor(this.rng() * pool.length)]!);
          }
        }
      } else {
        for (let i = 0; i < 10; i++) {
          chosenKinds.push(fallbackKinds[Math.floor(this.rng() * fallbackKinds.length)]!);
        }
      }

      const demonIds: number[] = [];
      for (let i = 0; i < chosenKinds.length; i++) {
        const kind = chosenKinds[i]!;
        const ring = i < 5 ? 0 : 1;
        const idxInRing = i % 5;
        const angle = hero.rotation - Math.PI * 0.72 + (idxInRing / 4) * Math.PI * 1.44 + ring * 0.22;
        const rad = ring === 0 ? 2.4 : 3.8;
        const sx = clamp(hero.x + Math.sin(angle) * rad, -MAP_HALF + 3, MAP_HALF - 3);
        const sz = clamp(hero.z + Math.cos(angle) * rad, -MAP_HALF + 3, MAP_HALF - 3);
        const clone = this.spawnUnitEntity(team, kind, sx, sz, hero.rotation);
        clone.isDemonCopy = true;
        clone.fireImmune = true;
        clone.demonFireAuraTick = 0.4 + (i % 5) * 0.1;
        clone.summonTimer = 32.0;
        clone.summonMaxTimer = 32.0;
        // Physically climb/rise straight up out of fiery earth cracks (1.15s)!
        const riseDur = 1.12 + (i % 5) * 0.08;
        clone.emergeTimer = riseDur;
        clone.emergeMaxTimer = riseDur;
        clone.animState = 'Emerge';
        // Demonic vitality boost scaled gently by Hero level
        clone.maxHp = Math.round(clone.maxHp * 1.15 + (lvl - 1) * 8);
        clone.hp = clone.maxHp;
        demonIds.push(clone.id);
      }
      this.events.push({
        type: 'hero_demon_legion',
        team,
        pos: { x: hero.x, y: hero.y + 0.8, z: hero.z },
        entityId: hero.id,
        detail: demonIds
          .map((id) => {
            const c = this.units.find((u) => u.id === id);
            return c ? `${c.x.toFixed(1)},${c.z.toFixed(1)}` : '';
          })
          .filter(Boolean)
          .join(';'),
      });
      return { ok: true };
    }

    // ── SKILL 3 [3]: DEVOUR (Пожирание — съесть любого воина кроме командиров + лечение) ──
    const isEdible = (u: UnitEntity): boolean =>
      u.hp > 0 &&
      u.garrisonedInId === null &&
      u.id !== hero.id &&
      u.kind !== 'daimyo' &&
      u.kind !== 'kansai_dragon' &&
      !UNITS[u.kind].isAltarHero;

    let victim: UnitEntity | null = null;
    if (typeof targetUnitId === 'number') {
      const hovered = this.units.find((u) => u.id === targetUnitId && this.areTeamsHostile(team, u.team));
      if (hovered) {
        if (!isEdible(hovered)) {
          return { ok: false, reason: 'Командиров (Даймё и Героев) нельзя съесть!' };
        }
        victim = hovered;
      }
    }
    if (!victim) {
      let bestDist = 15.5;
      for (const cand of this.units) {
        if (!this.areTeamsHostile(team, cand.team) || !isEdible(cand) || (cand.stealthTimer ?? 0) > 0) continue;
        const d = Math.hypot(cand.x - hero.x, cand.z - hero.z);
        if (d < bestDist) {
          bestDist = d;
          victim = cand;
        }
      }
    }
    if (!victim) {
      return { ok: false, reason: 'Нет подходящего вражеского воина рядом (до 15м)' };
    }

    const dist = Math.hypot(victim.x - hero.x, victim.z - hero.z);
    if (dist <= 4.35 + victim.radius) {
      this.executeHeroDevour(hero, victim);
      return { ok: true };
    }

    // Chase target until within bite reach!
    hero.devourTargetUnitId = victim.id;
    hero.order = { kind: 'attack_unit', targetId: victim.id };
    hero.waypoints = this.findUnitPath(hero, victim.x, victim.z, true);
    return { ok: true };
  }

  private executeHeroDevour(hero: UnitEntity, victim: UnitEntity): void {
    const meta = HERO_ONIJUTSU_SKILLS[2]!;
    if (!hero.heroSkillCooldowns || hero.heroSkillCooldowns.length < 4) hero.heroSkillCooldowns = [0, 0, 0, 0];
    if ((hero.heroMana ?? 0) < meta.manaCost || hero.heroSkillCooldowns[2] > 0.05) {
      hero.devourTargetUnitId = null;
      return;
    }
    if (victim.devouredByHeroId != null || victim.hp <= 0) {
      hero.devourTargetUnitId = null;
      return;
    }

    hero.heroMana = Math.max(0, (hero.heroMana ?? 0) - meta.manaCost);
    hero.heroSkillCooldowns[2] = meta.cooldown * this.getHeroCooldownMultiplier(hero.team);
    hero.devourTargetUnitId = null;
    this.cancelPendingAttack(hero);
    this.cancelPendingAttack(victim);
    hero.vx = 0;
    hero.vz = 0;
    hero.rotation = Math.atan2(victim.x - hero.x, victim.z - hero.z);
    hero.heroCastAnimState = 'CastDevour';
    hero.heroCastAnimTimer = 1.28;
    hero.animState = 'CastDevour';

    // Begin 1.28s physical grab -> lift over open jaws -> shove into mouth -> CHOMP sequence!
    const isCavalry = victim.kind === 'cavalry' || victim.kind === 'takeda_akazonae';
    hero.devourVictimId = victim.id;
    hero.devourProgress = 0;
    hero.devourChomped = false;

    victim.devouredByHeroId = hero.id;
    victim.devourDismounted = isCavalry;
    victim.vx = 0;
    victim.vz = 0;
    victim.order = { kind: 'idle' };
    victim.waypoints = [];
    victim.selected = false;

    // Emit grab event immediately so if victim is cavalry, the riderless horse bolts away in panic!
    const awayYaw = Math.atan2(victim.x - hero.x, victim.z - hero.z);
    this.events.push({
      type: 'hero_devour_grab',
      team: hero.team,
      pos: { x: victim.x, y: victim.y + 0.9, z: victim.z },
      entityId: victim.id,
      detail: isCavalry ? `cavalry:${victim.team}:${victim.kind}:${awayYaw.toFixed(2)}` : 'infantry',
    });
  }

  public activateShinobiStealth(team: TeamId, unitIds: number[]): { ok: boolean; count: number; reason?: string } {
    let activated = 0;
    let minCd = Infinity;
    for (const id of unitIds) {
      const u = this.units.find(
        (item) =>
          item.id === id &&
          item.team === team &&
          item.hp > 0 &&
          item.garrisonedInId === null &&
          (item.kind === 'shinobi' || item.kind === 'iga_jonin')
      );
      if (!u) continue;
      if ((u.stunTimer ?? 0) > 0 || u.grappledByAnimalId != null) continue;
      const cd = u.stealthCooldown ?? 0;
      if (cd > 0.05) {
        if (cd < minCd) minCd = cd;
        continue;
      }

      const isJonin = u.kind === 'iga_jonin';
      u.stealthTimer = isJonin ? 12.0 : 10.0;
      u.stealthCooldown = isJonin ? 14.0 : 18.0;
      this.cancelPendingAttack(u);

      // Break lock-on from enemy units and hostile yokai!
      for (const other of this.units) {
        if (other.team !== team && other.order.kind === 'attack_unit' && other.order.targetId === u.id) {
          this.cancelPendingAttack(other);
          other.order = { kind: 'idle' };
        }
      }
      for (const a of this.animals) {
        if (a.targetUnitId === u.id && a.grappleTargetId !== u.id) {
          a.targetUnitId = null;
        }
      }

      this.events.push({
        type: 'shinobi_stealth',
        team,
        pos: { x: u.x, y: u.y + 0.9, z: u.z },
        entityId: u.id,
      });
      activated++;
    }

    if (activated > 0) return { ok: true, count: activated };
    if (Number.isFinite(minCd)) return { ok: false, count: 0, reason: `Перезарядка невидимости: ${Math.ceil(minCd)}с` };
    return { ok: false, count: 0, reason: 'Выберите Синоби или Дзёнина Ига' };
  }

  public drainEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  public setSelection(unitIds: number[], buildingIds: number[]): void {
    const unitSet = new Set(unitIds);
    const bldgSet = new Set(buildingIds);
    for (const u of this.units) {
      u.selected = unitSet.has(u.id);
    }
    for (const b of this.buildings) {
      b.selected = bldgSet.has(b.id);
    }
  }

  public setRallyPoint(
    buildingId: number,
    x: number,
    z: number,
    opts?: { kind?: RallyTarget['kind']; targetId?: number; resourceKind?: ResourceKind }
  ): void {
    const b = this.buildings.find((item) => item.id === buildingId && item.hp > 0);
    if (!b) return;
    b.rallyPoint = {
      x: clamp(x, -MAP_HALF + 2, MAP_HALF - 2),
      z: clamp(z, -MAP_HALF + 2, MAP_HALF - 2),
      ...(opts?.kind !== undefined ? { kind: opts.kind } : {}),
      ...(opts?.targetId !== undefined ? { targetId: opts.targetId } : {}),
      ...(opts?.resourceKind !== undefined ? { resourceKind: opts.resourceKind } : {}),
    };
  }

  public findNextIdleVillager(team: TeamId): UnitEntity | null {
    const idleVills = this.units.filter(
      (u) => u.team === team && u.kind === 'villager' && u.hp > 0 && u.garrisonedInId === null && u.order.kind === 'idle'
    );
    if (idleVills.length === 0) return null;
    const currentlySelected = idleVills.findIndex((u) => u.selected);
    if (currentlySelected === -1) return idleVills[0]!;
    return idleVills[(currentlySelected + 1) % idleVills.length]!;
  }

  public isAirborneUnit(u: UnitEntity): boolean {
    return (
      (u.kind === 'hero_shiro' && (u.flyingTimer ?? 0) > 0 && (u.shiroDismountedTimer ?? 0) <= 0) ||
      u.kind === 'kansai_dragon'
    );
  }

  private isMeleeOnlyAttacker(kind: UnitKind): boolean {
    const s = UNITS[kind];
    return !s.projectileKind && s.range <= 3.6;
  }

  private isUnitFlying(u: UnitEntity): boolean {
    return (u.flyingTimer ?? 0) > 0 || u.kind === 'kansai_dragon';
  }

  private findUnitPath(u: UnitEntity, tx: number, tz: number, urgent = false): Vec2[] {
    const cx = clamp(tx, -MAP_HALF + 2, MAP_HALF - 2);
    const cz = clamp(tz, -MAP_HALF + 2, MAP_HALF - 2);
    if (this.isUnitFlying(u)) {
      return [{ x: cx, z: cz }];
    }
    if (!urgent && this.pathsComputedThisTick >= this.maxPathsPerTick) {
      return [{ x: cx, z: cz }];
    }
    this.pathsComputedThisTick++;
    return this.nav.findPath(u.x, u.z, cx, cz, urgent ? 5000 : 2800);
  }

  private cloneSharedWaypointsForUnit(u: UnitEntity, sharedPath: Vec2[], tx: number, tz: number): Vec2[] {
    const wps: Vec2[] =
      sharedPath.length > 1
        ? [...sharedPath.slice(0, -1).map((p) => ({ x: p.x, z: p.z })), { x: tx, z: tz }]
        : [{ x: tx, z: tz }];
    while (wps.length > 1 && Math.hypot(wps[0]!.x - u.x, wps[0]!.z - u.z) <= 2.2) {
      wps.shift();
    }
    return wps;
  }

  private computeSharedTargetPath(units: UnitEntity[], tx: number, tz: number, urgent: boolean): Vec2[] | null {
    if (units.length <= 3 || !units.some((u) => !this.isUnitFlying(u))) {
      return null;
    }
    const clampedX = clamp(tx, -MAP_HALF + 2, MAP_HALF - 2);
    const clampedZ = clamp(tz, -MAP_HALF + 2, MAP_HALF - 2);
    if (!urgent && this.pathsComputedThisTick >= this.maxPathsPerTick) {
      return [{ x: clampedX, z: clampedZ }];
    }
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < units.length; i++) {
      cx += units[i]!.x;
      cz += units[i]!.z;
    }
    cx /= units.length;
    cz /= units.length;
    this.pathsComputedThisTick++;
    return this.nav.findPath(cx, cz, clampedX, clampedZ, urgent ? 5000 : 2800);
  }

  private cancelPendingAttack(u: UnitEntity): void {
    if (u.pendingAttackTimer !== undefined) {
      u.pendingAttackTimer = undefined;
      u.pendingAttackTargetId = null;
      u.pendingAttackTargetType = null;
      u.attackCooldown = Math.max(u.attackCooldown, 0.08);
    } else {
      u.pendingAttackTargetId = null;
      u.pendingAttackTargetType = null;
    }
  }

  private getUnitFormationRoleRank(u: UnitEntity): number {
    const stats = UNITS[u.kind];
    if (stats.armorClasses.includes('siege') || u.kind === 'ozutsu') return 3;
    if (u.kind === 'villager') return 3;
    if (stats.armorClasses.includes('monk') && !stats.isAltarHero) return 3;
    if (stats.projectileKind) {
      return stats.range < 9 ? 1 : 2;
    }
    return 0;
  }

  private applyOrQueueOrder(
    u: UnitEntity,
    order: UnitOrder,
    queued: boolean,
    onApplyNow: () => void
  ): void {
    if (!queued) {
      u.orderQueue = [];
      onApplyNow();
      return;
    }
    if (u.order.kind === 'idle') {
      if (!u.orderQueue) u.orderQueue = [];
      onApplyNow();
    } else {
      if (!u.orderQueue) u.orderQueue = [];
      if (u.orderQueue.length < 24) {
        u.orderQueue.push(order);
      }
    }
  }

  private popNextQueuedOrder(u: UnitEntity): boolean {
    if (!u.orderQueue || u.orderQueue.length === 0) return false;
    while (u.orderQueue.length > 0) {
      const next = u.orderQueue.shift()!;
      u.order = { kind: 'idle' };
      switch (next.kind) {
        case 'move':
        case 'attack_move': {
          if (!next.targetPos) continue;
          const tx = clamp(next.targetPos.x, -MAP_HALF + 2, MAP_HALF - 2);
          const tz = clamp(next.targetPos.z, -MAP_HALF + 2, MAP_HALF - 2);
          this.cancelPendingAttack(u);
          u.gatherTool = null;
          u.fleeTimer = 0;
          u.fleeResumeNodeId = null;
          u.fleeResumeKind = null;
          u.targetGatherKind = null;
          u.formationSpeedCap = undefined;
          u.assignedSlotTargetId = null;
          u.assignedSlotTimer = 0;
          u.leashOrigin = { x: tx, z: tz };
          u.order = { kind: next.kind, targetPos: { x: tx, z: tz } };
          u.waypoints = this.findUnitPath(u, tx, tz, this.humanTeams.has(u.team));
          return true;
        }
        case 'patrol': {
          const endPos = next.patrolEnd ?? next.targetPos;
          if (!endPos) continue;
          const tx = clamp(endPos.x, -MAP_HALF + 2, MAP_HALF - 2);
          const tz = clamp(endPos.z, -MAP_HALF + 2, MAP_HALF - 2);
          this.cancelPendingAttack(u);
          u.gatherTool = null;
          u.formationSpeedCap = undefined;
          u.assignedSlotTargetId = null;
          u.assignedSlotTimer = 0;
          u.order = {
            kind: 'patrol',
            targetPos: { x: tx, z: tz },
            patrolStart: { x: u.x, z: u.z },
            patrolEnd: { x: tx, z: tz },
            patrolForward: true,
          };
          u.waypoints = this.findUnitPath(u, tx, tz, this.humanTeams.has(u.team));
          return true;
        }
        case 'attack_unit': {
          if (next.targetId === undefined) continue;
          const target = this.units.find(
            (t) =>
              t.id === next.targetId &&
              t.hp > 0 &&
              t.garrisonedInId === null &&
              t.team !== NEUTRAL_TEAM_EDOIA &&
              this.areTeamsHostile(u.team, t.team)
          );
          if (!target) continue;
          if (this.isAirborneUnit(target) && this.isMeleeOnlyAttacker(u.kind)) continue;
          this.cancelPendingAttack(u);
          u.gatherTool = null;
          u.formationSpeedCap = undefined;
          u.assignedSlotTargetId = null;
          u.assignedSlotTimer = 0;
          u.order = {
            kind: 'attack_unit',
            targetId: target.id,
            targetPos: { x: target.x, z: target.z },
            isManualTarget: next.isManualTarget ?? true,
          };
          u.waypoints = this.findUnitPath(u, target.x, target.z, this.humanTeams.has(u.team));
          return true;
        }
        case 'attack_building': {
          if (next.targetId === undefined) continue;
          const target = this.buildings.find(
            (b) =>
              b.id === next.targetId &&
              b.hp > 0 &&
              b.team !== NEUTRAL_TEAM_EDOIA &&
              this.areTeamsHostile(u.team, b.team)
          );
          if (!target) continue;
          this.cancelPendingAttack(u);
          u.gatherTool = null;
          u.formationSpeedCap = undefined;
          u.assignedSlotTargetId = null;
          u.assignedSlotTimer = 0;
          u.order = {
            kind: 'attack_building',
            targetId: target.id,
            targetPos: { x: target.x, z: target.z },
            isManualTarget: next.isManualTarget ?? true,
          };
          u.waypoints = this.findUnitPath(u, target.x, target.z, this.humanTeams.has(u.team));
          return true;
        }
        case 'attack_animal': {
          if (next.targetId === undefined) continue;
          const animal = this.animals.find(
            (a) => a.id === next.targetId && !a.isSacred && (!a.dead || a.foodRemaining > 0)
          );
          if (!animal) continue;
          this.cancelPendingAttack(u);
          u.gatherTool = null;
          u.formationSpeedCap = undefined;
          if (UNITS[u.kind].canGather && animal.foodRemaining > 0) {
            if (u.carryKind !== null && u.carryKind !== 'food') u.carryAmount = 0;
            u.carryKind = 'food';
            u.targetGatherKind = 'food';
            u.lastGatherNodeId = animal.id;
          }
          u.order = {
            kind: 'attack_animal',
            targetId: animal.id,
            targetPos: { x: animal.x, z: animal.z },
          };
          u.waypoints = this.findUnitPath(u, animal.x, animal.z, this.humanTeams.has(u.team));
          return true;
        }
        case 'gather': {
          if (next.targetId === undefined || !UNITS[u.kind].canGather) continue;
          const farm = this.buildings.find((b) => b.id === next.targetId && b.kind === 'farm' && b.hp > 0);
          if (farm) {
            this.cancelPendingAttack(u);
            u.gatherTool = null;
            u.formationSpeedCap = undefined;
            if (u.carryKind !== null && u.carryKind !== 'food') u.carryAmount = 0;
            u.carryKind = 'food';
            u.targetGatherKind = 'food';
            u.lastGatherNodeId = farm.id;
            u.order = {
              kind: farm.isConstructed ? 'gather' : 'build',
              targetId: farm.id,
              targetPos: { x: farm.x, z: farm.z },
            };
            u.waypoints = this.findUnitPath(u, farm.x, farm.z, this.humanTeams.has(u.team));
            return true;
          }
          const node = this.resources.find((r) => r.id === next.targetId && !r.depleted && r.amount > 0);
          if (node) {
            this.cancelPendingAttack(u);
            u.gatherTool = null;
            u.formationSpeedCap = undefined;
            if (u.carryKind !== null && u.carryKind !== node.resourceKind) u.carryAmount = 0;
            u.carryKind = node.resourceKind;
            u.targetGatherKind = node.resourceKind;
            u.lastGatherNodeId = node.id;
            u.order = { kind: 'gather', targetId: node.id, targetPos: { x: node.x, z: node.z } };
            u.waypoints = this.findUnitPath(u, node.x, node.z, this.humanTeams.has(u.team));
            return true;
          }
          const animal = this.animals.find((a) => a.id === next.targetId && a.foodRemaining > 0);
          if (animal) {
            this.cancelPendingAttack(u);
            u.gatherTool = null;
            u.formationSpeedCap = undefined;
            if (u.carryKind !== null && u.carryKind !== 'food') u.carryAmount = 0;
            u.carryKind = 'food';
            u.targetGatherKind = 'food';
            u.lastGatherNodeId = animal.id;
            u.order = { kind: 'attack_animal', targetId: animal.id, targetPos: { x: animal.x, z: animal.z } };
            u.waypoints = this.findUnitPath(u, animal.x, animal.z, this.humanTeams.has(u.team));
            return true;
          }
          continue;
        }
        case 'build':
        case 'repair': {
          if (next.targetId === undefined || !UNITS[u.kind].canBuild) continue;
          const bldg = this.buildings.find((b) => b.id === next.targetId && b.hp > 0);
          if (!bldg || (bldg.isConstructed && bldg.hp >= bldg.maxHp)) continue;
          this.cancelPendingAttack(u);
          u.gatherTool = null;
          u.formationSpeedCap = undefined;
          u.targetGatherKind = bldg.kind === 'farm' ? 'food' : null;
          u.order = {
            kind: bldg.isConstructed ? 'repair' : 'build',
            targetId: bldg.id,
            targetPos: { x: bldg.x, z: bldg.z },
          };
          u.waypoints = this.findUnitPath(u, bldg.x, bldg.z, this.humanTeams.has(u.team));
          return true;
        }
        case 'return_resource': {
          if (!UNITS[u.kind].canGather || u.carryAmount <= 0 || u.carryKind === null) continue;
          const dropoff =
            (next.targetId !== undefined
              ? this.buildings.find(
                  (b) =>
                    b.id === next.targetId &&
                    b.team === u.team &&
                    b.hp > 0 &&
                    b.isConstructed &&
                    BUILDINGS[b.kind].dropoffKinds.includes(u.carryKind!)
                )
              : undefined) ?? this.findNearestDropoff(u.team, u.carryKind, u.x, u.z);
          if (!dropoff) continue;
          this.cancelPendingAttack(u);
          u.gatherTool = null;
          u.formationSpeedCap = undefined;
          u.order = {
            kind: 'return_resource',
            targetId: dropoff.id,
            targetPos: { x: dropoff.x, z: dropoff.z },
          };
          u.waypoints = this.findUnitPath(u, dropoff.x, dropoff.z, this.humanTeams.has(u.team));
          return true;
        }
        case 'garrison': {
          if (next.targetId === undefined || u.kind === 'ozutsu') continue;
          const bldg = this.buildings.find(
            (b) =>
              b.id === next.targetId &&
              b.team === u.team &&
              b.hp > 0 &&
              b.isConstructed &&
              b.garrisonedUnitIds.length < BUILDINGS[b.kind].garrisonCap
          );
          if (!bldg) continue;
          this.cancelPendingAttack(u);
          u.gatherTool = null;
          u.formationSpeedCap = undefined;
          u.order = { kind: 'garrison', targetId: bldg.id, targetPos: { x: bldg.x, z: bldg.z } };
          u.waypoints = this.findUnitPath(u, bldg.x, bldg.z, this.humanTeams.has(u.team));
          return true;
        }
        default:
          continue;
      }
    }
    return false;
  }

  public issueMove(unitIds: number[], x: number, z: number, attackMove = false, queued = false): void {
    const units = this.getAliveUnitsByIds(unitIds);
    if (units.length === 0) return;

    units.sort((a, b) => this.getUnitFormationRoleRank(a) - this.getUnitFormationRoleRank(b) || a.id - b.id);

    const clampedX = clamp(x, -MAP_HALF + 2, MAP_HALF - 2);
    const clampedZ = clamp(z, -MAP_HALF + 2, MAP_HALF - 2);

    let cx = 0;
    let cz = 0;
    for (const u of units) {
      cx += u.x;
      cz += u.z;
    }
    cx /= units.length;
    cz /= units.length;

    const dirX = clampedX - cx;
    const dirZ = clampedZ - cz;
    const len = Math.hypot(dirX, dirZ) || 1;
    const fwdX = dirX / len;
    const fwdZ = dirZ / len;
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const formation = units[0]!.formation;
    const offsets = this.computeFormationOffsets(units.length, formation);

    const applyingNow = units.filter((u) => !queued || u.order.kind === 'idle');
    let formationBaseSpeed: number | undefined;
    let sharedPath: Vec2[] | null = null;

    if (applyingNow.length > 0) {
      for (const u of applyingNow) {
        u.formationSpeedCap = undefined;
      }
      if (applyingNow.length >= 2) {
        let minSpd = Infinity;
        for (const u of applyingNow) {
          const spd = this.getEffectiveUnitSpeed(u);
          if (spd < minSpd) minSpd = spd;
        }
        if (Number.isFinite(minSpd) && minSpd > 0) {
          formationBaseSpeed = minSpd;
        }
      }
      const hasGroundUnit = applyingNow.some((u) => !this.isUnitFlying(u));
      if (applyingNow.length > 3 && hasGroundUnit) {
        this.pathsComputedThisTick++;
        sharedPath = this.nav.findPath(cx, cz, clampedX, clampedZ, 5000);
      }
    }

    for (let i = 0; i < units.length; i++) {
      const u = units[i]!;
      const off = offsets[i]!;
      const tx = clamp(clampedX + rightX * off.x + fwdX * off.z, -MAP_HALF + 2, MAP_HALF - 2);
      const tz = clamp(clampedZ + rightZ * off.x + fwdZ * off.z, -MAP_HALF + 2, MAP_HALF - 2);
      const order: UnitOrder = {
        kind: attackMove ? 'attack_move' : 'move',
        targetPos: { x: tx, z: tz },
      };

      this.applyOrQueueOrder(u, order, queued, () => {
        this.cancelPendingAttack(u);
        u.gatherTool = null;
        u.fleeTimer = 0;
        u.fleeResumeNodeId = null;
        u.fleeResumeKind = null;
        u.targetGatherKind = null;
        u.assignedSlotTargetId = null;
        u.assignedSlotTimer = 0;
        u.formationSpeedCap = formationBaseSpeed;
        u.leashOrigin = { x: tx, z: tz };
        u.order = order;
        if (sharedPath !== null) {
          u.waypoints = this.isUnitFlying(u)
            ? [{ x: tx, z: tz }]
            : this.cloneSharedWaypointsForUnit(u, sharedPath, tx, tz);
        } else {
          u.waypoints = this.findUnitPath(u, tx, tz, true);
        }
      });
    }
  }

  private clampToWalkableLand(x: number, z: number): Vec2 {
    const cx = clamp(x, -MAP_HALF + 2, MAP_HALF - 2);
    const cz = clamp(z, -MAP_HALF + 2, MAP_HALF - 2);
    if (!this.map.isWater(cx, cz) && this.nav.isWorldWalkable(cx, cz)) {
      return { x: cx, z: cz };
    }
    const cell = this.map.worldToCell(cx, cz);
    const safe = this.nav.findNearestWalkableCell(cell.cx, cell.cz, 14);
    if (safe) {
      const w = this.map.cellToWorld(safe.cx, safe.cz);
      return {
        x: clamp(w.x, -MAP_HALF + 2, MAP_HALF - 2),
        z: clamp(w.z, -MAP_HALF + 2, MAP_HALF - 2),
      };
    }
    return { x: cx, z: cz };
  }

  public issueFormationLineMove(
    unitIds: number[],
    slots: Array<{ x: number; z: number }>,
    attackMove = false,
    queued = false
  ): void {
    const units = this.getAliveUnitsByIds(unitIds);
    if (units.length === 0 || slots.length === 0) return;

    if (slots.length === 1) {
      const safe = this.clampToWalkableLand(slots[0]!.x, slots[0]!.z);
      this.issueMove(unitIds, safe.x, safe.z, attackMove, queued);
      return;
    }

    const formationSlots: FormationSlot[] = slots.map((s) => {
      const safe = this.clampToWalkableLand(s.x, s.z);
      const partial = s as Partial<FormationSlot>;
      const rankIndex = partial.rankIndex ?? 0;
      const role = partial.role ?? (rankIndex === 0 ? 'front' : 'back');
      return { x: safe.x, z: safe.z, role, rankIndex };
    });

    const unitDescs = units.map((u) => ({
      id: u.id,
      x: u.x,
      z: u.z,
      roleRank: getDragFormationRoleRank(u.kind),
    }));
    const assigned = assignUnitsToSlotsUncrossed(unitDescs, formationSlots);

    const applyingNow = units.filter((u) => !queued || u.order.kind === 'idle');
    let formationBaseSpeed: number | undefined;
    let sharedPath: Vec2[] | null = null;

    if (applyingNow.length > 0) {
      for (const u of applyingNow) {
        u.formationSpeedCap = undefined;
      }
      if (applyingNow.length >= 2) {
        let minSpd = Infinity;
        for (const u of applyingNow) {
          const spd = this.getEffectiveUnitSpeed(u);
          if (spd < minSpd) minSpd = spd;
        }
        if (Number.isFinite(minSpd) && minSpd > 0) {
          formationBaseSpeed = minSpd;
        }
      }
      const hasGroundUnit = applyingNow.some((u) => !this.isUnitFlying(u));
      if (applyingNow.length > 3 && hasGroundUnit) {
        let cx = 0;
        let cz = 0;
        let tcx = 0;
        let tcz = 0;
        for (const u of applyingNow) {
          cx += u.x;
          cz += u.z;
          const dest = assigned.get(u.id) ?? formationSlots[0]!;
          tcx += dest.x;
          tcz += dest.z;
        }
        cx /= applyingNow.length;
        cz /= applyingNow.length;
        tcx /= applyingNow.length;
        tcz /= applyingNow.length;
        this.pathsComputedThisTick++;
        sharedPath = this.nav.findPath(cx, cz, tcx, tcz, 5000);
      }
    }

    for (let i = 0; i < units.length; i++) {
      const u = units[i]!;
      const dest = assigned.get(u.id) ?? formationSlots[i % formationSlots.length]!;
      const tx = dest.x;
      const tz = dest.z;
      const order: UnitOrder = {
        kind: attackMove ? 'attack_move' : 'move',
        targetPos: { x: tx, z: tz },
      };

      this.applyOrQueueOrder(u, order, queued, () => {
        this.cancelPendingAttack(u);
        u.gatherTool = null;
        u.fleeTimer = 0;
        u.fleeResumeNodeId = null;
        u.fleeResumeKind = null;
        u.targetGatherKind = null;
        u.assignedSlotTargetId = null;
        u.assignedSlotTimer = 0;
        u.formationSpeedCap = formationBaseSpeed;
        u.leashOrigin = { x: tx, z: tz };
        u.order = order;
        if (sharedPath !== null) {
          u.waypoints = this.isUnitFlying(u)
            ? [{ x: tx, z: tz }]
            : this.cloneSharedWaypointsForUnit(u, sharedPath, tx, tz);
        } else {
          u.waypoints = this.findUnitPath(u, tx, tz, true);
        }
      });
    }
  }

  public issuePatrol(unitIds: number[], x: number, z: number, queued = false): void {
    const units = this.getAliveUnitsByIds(unitIds);
    const tx = clamp(x, -MAP_HALF + 2, MAP_HALF - 2);
    const tz = clamp(z, -MAP_HALF + 2, MAP_HALF - 2);
    for (const u of units) {
      const startPos = { x: u.x, z: u.z };
      const endPos = { x: tx, z: tz };
      const order: UnitOrder = {
        kind: 'patrol',
        targetPos: endPos,
        patrolStart: startPos,
        patrolEnd: endPos,
        patrolForward: true,
      };
      this.applyOrQueueOrder(u, order, queued, () => {
        this.cancelPendingAttack(u);
        u.gatherTool = null;
        u.formationSpeedCap = undefined;
        u.assignedSlotTargetId = null;
        u.assignedSlotTimer = 0;
        u.order = order;
        u.waypoints = this.findUnitPath(u, endPos.x, endPos.z, this.humanTeams.has(u.team));
      });
    }
  }

  public issueStop(unitIds: number[]): void {
    const units = this.getAliveUnitsByIds(unitIds);
    for (const u of units) {
      this.cancelPendingAttack(u);
      u.gatherTool = null;
      u.fleeTimer = 0;
      u.fleeResumeNodeId = null;
      u.fleeResumeKind = null;
      u.targetGatherKind = null;
      u.formationSpeedCap = undefined;
      u.assignedSlotTargetId = null;
      u.assignedSlotTimer = 0;
      u.leashOrigin = { x: u.x, z: u.z };
      u.orderQueue = [];
      u.order = { kind: 'idle' };
      u.waypoints = [];
      u.vx = 0;
      u.vz = 0;
      u.chargeTimer = 0;
      u.isCharged = false;
      u.animState = 'Idle';
    }
  }

  public issueSetStance(unitIds: number[], stance: UnitStance): void {
    const units = this.getAliveUnitsByIds(unitIds);
    for (const u of units) {
      u.stance = stance;
    }
  }

  public issueSetFormation(unitIds: number[], formation: FormationKind): void {
    const units = this.getAliveUnitsByIds(unitIds);
    for (const u of units) {
      u.formation = formation;
    }
  }

  public issueGather(unitIds: number[], resourceId: number, queued = false): void {
    const node = this.resources.find((r) => r.id === resourceId && !r.depleted && r.amount > 0);
    if (!node) return;
    const units = this.getAliveUnitsByIds(unitIds).filter((u) => UNITS[u.kind].canGather);
    if (units.length === 0) return;
    const applyingNow = units.filter((u) => !queued || u.order.kind === 'idle');
    const isHuman = applyingNow.some((u) => this.humanTeams.has(u.team));
    const sharedPath = applyingNow.length > 0 ? this.computeSharedTargetPath(applyingNow, node.x, node.z, isHuman) : null;
    for (const u of units) {
      const order: UnitOrder = {
        kind: 'gather',
        targetId: node.id,
        targetPos: { x: node.x, z: node.z },
      };
      this.applyOrQueueOrder(u, order, queued, () => {
        this.cancelPendingAttack(u);
        u.gatherTool = null;
        u.fleeTimer = 0;
        u.fleeResumeNodeId = null;
        u.fleeResumeKind = null;
        u.formationSpeedCap = undefined;
        if (u.carryKind !== null && u.carryKind !== node.resourceKind) {
          u.carryAmount = 0;
        }
        u.carryKind = node.resourceKind;
        u.targetGatherKind = node.resourceKind;
        u.lastGatherNodeId = node.id;
        u.order = order;
        if (sharedPath !== null) {
          u.waypoints = this.isUnitFlying(u)
            ? [{ x: node.x, z: node.z }]
            : this.cloneSharedWaypointsForUnit(u, sharedPath, node.x, node.z);
        } else {
          u.waypoints = this.findUnitPath(u, node.x, node.z, this.humanTeams.has(u.team));
        }
      });
    }
  }

  private getAssignedFarmWorker(farmId: number, excludeUnitId?: number): UnitEntity | undefined {
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i]!;
      if (u.hp <= 0 || u.garrisonedInId !== null || u.id === excludeUnitId) continue;
      if (u.order.kind === 'gather' && u.order.targetId === farmId) return u;
      if (u.order.kind === 'return_resource' && u.lastGatherNodeId === farmId) return u;
    }
    return undefined;
  }

  private findFreeOwnFarm(team: TeamId, nearX: number, nearZ: number, excludeIds: Set<number>): BuildingEntity | null {
    let best: BuildingEntity | null = null;
    let bestDist = 34;
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i]!;
      if (
        b.team !== team ||
        b.kind !== 'farm' ||
        b.hp <= 0 ||
        !b.isConstructed ||
        (b.foodRemaining ?? 0) <= 0 ||
        excludeIds.has(b.id)
      ) {
        continue;
      }
      if (this.getAssignedFarmWorker(b.id)) continue;
      const d = Math.hypot(b.x - nearX, b.z - nearZ);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  }

  public issueGatherFarm(unitIds: number[], farmId: number, queued = false): void {
    const farm = this.buildings.find(
      (b) => b.id === farmId && b.kind === 'farm' && b.hp > 0 && (b.foodRemaining ?? 0) > 0
    );
    if (!farm) return;
    const units = this.getAliveUnitsByIds(unitIds).filter((u) => UNITS[u.kind].canGather);
    if (units.length === 0) return;

    // Unconstructed farms can still be built by multiple villagers; once built, STRICTLY 1 villager per rice paddy!
    if (!farm.isConstructed) {
      for (const u of units) {
        const order: UnitOrder = { kind: 'build', targetId: farm.id, targetPos: { x: farm.x, z: farm.z } };
        this.applyOrQueueOrder(u, order, queued, () => {
          this.cancelPendingAttack(u);
          u.gatherTool = null;
          u.fleeTimer = 0;
          u.fleeResumeNodeId = null;
          u.fleeResumeKind = null;
          u.formationSpeedCap = undefined;
          if (u.carryKind !== null && u.carryKind !== 'food') {
            u.carryAmount = 0;
          }
          u.carryKind = 'food';
          u.targetGatherKind = 'food';
          u.lastGatherNodeId = farm.id;
          u.order = order;
          u.waypoints = this.findUnitPath(u, farm.x, farm.z, this.humanTeams.has(u.team));
        });
      }
      return;
    }

    const claimedFarms = new Set<number>();
    const existingWorker = this.getAssignedFarmWorker(farm.id);
    if (existingWorker && !units.some((u) => u.id === existingWorker.id)) {
      claimedFarms.add(farm.id);
    }

    let warnedBusy = false;
    for (const u of units) {
      if (queued && u.order.kind !== 'idle') {
        this.applyOrQueueOrder(
          u,
          { kind: 'gather', targetId: farm.id, targetPos: { x: farm.x, z: farm.z } },
          true,
          () => {}
        );
        continue;
      }

      let targetFarm: BuildingEntity | null = null;
      if (!claimedFarms.has(farm.id)) {
        targetFarm = farm;
        claimedFarms.add(farm.id);
      } else if (existingWorker && existingWorker.id === u.id) {
        targetFarm = farm;
        claimedFarms.add(farm.id);
      } else {
        targetFarm = this.findFreeOwnFarm(u.team, farm.x, farm.z, claimedFarms);
        if (targetFarm) {
          claimedFarms.add(targetFarm.id);
        }
      }

      if (!targetFarm) {
        if (!warnedBusy) {
          warnedBusy = true;
          this.events.push({
            type: 'farm_occupied',
            team: u.team,
            pos: { x: farm.x, y: farm.y + 1.0, z: farm.z },
            entityId: farm.id,
            detail: 'На одном рисовом поле может работать только 1 крестьянин',
          });
        }
        continue;
      }

      const order: UnitOrder = {
        kind: 'gather',
        targetId: targetFarm.id,
        targetPos: { x: targetFarm.x, z: targetFarm.z },
      };
      this.applyOrQueueOrder(u, order, queued, () => {
        this.cancelPendingAttack(u);
        u.gatherTool = null;
        u.fleeTimer = 0;
        u.fleeResumeNodeId = null;
        u.fleeResumeKind = null;
        u.formationSpeedCap = undefined;
        if (u.carryKind !== null && u.carryKind !== 'food') {
          u.carryAmount = 0;
        }
        u.carryKind = 'food';
        u.targetGatherKind = 'food';
        u.lastGatherNodeId = targetFarm.id;
        u.order = order;
        u.waypoints = this.findUnitPath(u, targetFarm.x, targetFarm.z, this.humanTeams.has(u.team));
      });
    }
  }

  public issueAttackAnimal(unitIds: number[], animalId: number, queued = false): void {
    this.issueHuntAnimal(unitIds, animalId, queued);
  }

  public issueHuntAnimal(unitIds: number[], animalId: number, queued = false): void {
    const animal = this.animals.find((a) => a.id === animalId && (!a.dead || a.foodRemaining > 0));
    if (!animal) return;

    // Sacred Amaterasu Wolf is peaceful and cannot be attacked or hunted
    if (animal.isSacred || animal.kind === 'amaterasu_wolf') {
      this.issueMove(unitIds, animal.x, animal.z, false, queued);
      return;
    }

    const units = this.getAliveUnitsByIds(unitIds);
    const applyingNow = units.filter((u) => !queued || u.order.kind === 'idle');
    const isHuman = applyingNow.some((u) => this.humanTeams.has(u.team));
    const sharedPath = applyingNow.length > 0 ? this.computeSharedTargetPath(applyingNow, animal.x, animal.z, isHuman) : null;
    for (const u of units) {
      const order: UnitOrder = {
        kind: 'attack_animal',
        targetId: animal.id,
        targetPos: { x: animal.x, z: animal.z },
        isManualTarget: true,
      };
      this.applyOrQueueOrder(u, order, queued, () => {
        this.cancelPendingAttack(u);
        u.gatherTool = null;
        u.fleeTimer = 0;
        u.fleeResumeNodeId = null;
        u.fleeResumeKind = null;
        u.formationSpeedCap = undefined;
        if (UNITS[u.kind].canGather && animal.foodRemaining > 0) {
          if (u.carryKind !== null && u.carryKind !== 'food') {
            u.carryAmount = 0;
          }
          u.carryKind = 'food';
          u.targetGatherKind = 'food';
          u.lastGatherNodeId = animal.id;
        }
        u.order = order;
        if (sharedPath !== null) {
          u.waypoints = this.isUnitFlying(u)
            ? [{ x: animal.x, z: animal.z }]
            : this.cloneSharedWaypointsForUnit(u, sharedPath, animal.x, animal.z);
        } else {
          u.waypoints = this.findUnitPath(u, animal.x, animal.z, this.humanTeams.has(u.team));
        }
      });
    }
  }

  public issueAttackUnit(unitIds: number[], targetId: number, queued = false): void {
    const target = this.units.find((u) => u.id === targetId && u.hp > 0 && u.garrisonedInId === null);
    if (!target) return;
    // Shield of Goddess Sunmo: Edoia tribe can NEVER be attacked!
    if (target.team === NEUTRAL_TEAM_EDOIA) return;
    // Gift of Sunmo global 30s peace: nobody can attack units!
    if (this.sunmoPeaceTimer > 0) return;
    const targetIsAirborne = this.isAirborneUnit(target);
    const units = this.getAliveUnitsByIds(unitIds).filter(
      (u) =>
        u.team !== NEUTRAL_TEAM_PEASANTS &&
        u.kind !== 'peaceful_peasant' &&
        this.areTeamsHostile(u.team, target.team) &&
        !(targetIsAirborne && this.isMeleeOnlyAttacker(u.kind))
    );
    if (units.length === 0) return;
    const applyingNow = units.filter((u) => !queued || u.order.kind === 'idle');
    const isHuman = applyingNow.some((u) => this.humanTeams.has(u.team));
    const sharedPath = applyingNow.length > 0 ? this.computeSharedTargetPath(applyingNow, target.x, target.z, isHuman) : null;
    for (const u of units) {
      const order: UnitOrder = {
        kind: 'attack_unit',
        targetId: target.id,
        targetPos: { x: target.x, z: target.z },
        isManualTarget: true,
      };
      this.applyOrQueueOrder(u, order, queued, () => {
        if (u.pendingAttackTargetId !== target.id) {
          this.cancelPendingAttack(u);
        }
        u.gatherTool = null;
        u.fleeTimer = 0;
        u.fleeResumeNodeId = null;
        u.fleeResumeKind = null;
        u.targetGatherKind = null;
        u.formationSpeedCap = undefined;
        u.assignedSlotTargetId = null;
        u.assignedSlotTimer = 0;
        u.order = order;
        if (sharedPath !== null) {
          u.waypoints = this.isUnitFlying(u)
            ? [{ x: target.x, z: target.z }]
            : this.cloneSharedWaypointsForUnit(u, sharedPath, target.x, target.z);
        } else {
          u.waypoints = this.findUnitPath(u, target.x, target.z, this.humanTeams.has(u.team));
        }
      });
    }
  }

  public issueAttackBuilding(unitIds: number[], targetId: number, queued = false): void {
    const target = this.buildings.find((b) => b.id === targetId && b.hp > 0);
    if (!target) return;
    if (target.team === NEUTRAL_TEAM_EDOIA) return;
    if (this.sunmoPeaceTimer > 0) return;
    const units = this.getAliveUnitsByIds(unitIds).filter(
      (u) =>
        u.team !== NEUTRAL_TEAM_PEASANTS &&
        u.kind !== 'peaceful_peasant' &&
        this.areTeamsHostile(u.team, target.team)
    );
    if (units.length === 0) return;
    const applyingNow = units.filter((u) => !queued || u.order.kind === 'idle');
    const isHuman = applyingNow.some((u) => this.humanTeams.has(u.team));
    const sharedPath = applyingNow.length > 0 ? this.computeSharedTargetPath(applyingNow, target.x, target.z, isHuman) : null;
    for (const u of units) {
      const order: UnitOrder = {
        kind: 'attack_building',
        targetId: target.id,
        targetPos: { x: target.x, z: target.z },
        isManualTarget: true,
      };
      this.applyOrQueueOrder(u, order, queued, () => {
        if (u.pendingAttackTargetId !== target.id) {
          this.cancelPendingAttack(u);
        }
        u.gatherTool = null;
        u.fleeTimer = 0;
        u.fleeResumeNodeId = null;
        u.fleeResumeKind = null;
        u.targetGatherKind = null;
        u.formationSpeedCap = undefined;
        u.assignedSlotTargetId = null;
        u.assignedSlotTimer = 0;
        u.order = order;
        if (sharedPath !== null) {
          u.waypoints = this.isUnitFlying(u)
            ? [{ x: target.x, z: target.z }]
            : this.cloneSharedWaypointsForUnit(u, sharedPath, target.x, target.z);
        } else {
          u.waypoints = this.findUnitPath(u, target.x, target.z, this.humanTeams.has(u.team));
        }
      });
    }
  }

  public canPlaceBuilding(
    team: TeamId,
    kind: BuildingKind,
    x: number,
    z: number,
    ignoreAgeReq = false
  ): { valid: boolean; reason?: string } {
    const player = this.players[team];
    const stats = BUILDINGS[kind];

    if (!ignoreAgeReq && this.mode !== 'training' && player.age < stats.ageReq) {
      return { valid: false, reason: `Требуется эпоха ${stats.ageReq}` };
    }

    if (kind === 'shrine' && this.hasDemonBarracks(team)) {
      return { valid: false, reason: 'Недоступно при Казармах Демонов' };
    }

    const reqOni = stats.requiredOniKarma ?? 0;
    if (reqOni > 0 && !ignoreAgeReq) {
      const oniScore = Math.max(0, -(player.alignment ?? 0));
      if (oniScore < reqOni) {
        return {
          valid: false,
          reason: `Требуется карма Демона Они ≥ ${reqOni} (сейчас ${Math.round(oniScore)})`,
        };
      }
    }

    const margin = stats.footprintRadius + 2.5;
    if (Math.abs(x) > MAP_HALF - margin || Math.abs(z) > MAP_HALF - margin) {
      return { valid: false, reason: 'Out of map bounds' };
    }

    const checkRadius = stats.footprintRadius * 0.8;
    const sampleOffsets: Vec2[] = [
      { x: 0, z: 0 },
      { x: checkRadius, z: 0 },
      { x: -checkRadius, z: 0 },
      { x: 0, z: checkRadius },
      { x: 0, z: -checkRadius },
    ];
    for (const off of sampleOffsets) {
      const sx = x + off.x;
      const sz = z + off.z;
      if (this.map.isWater(sx, sz) || this.map.sampleHeight(sx, sz) < 0.15) {
        return { valid: false, reason: 'Cannot build on water' };
      }
      const n = this.map.sampleNormal(sx, sz);
      if (n.y < 0.8) {
        return { valid: false, reason: 'Terrain too steep' };
      }
    }

    for (const b of this.buildings) {
      if (b.hp <= 0) continue;
      const newIsWallOrGate = kind === 'wall' || kind === 'gate';
      const existingIsWallOrGate = b.kind === 'wall' || b.kind === 'gate';
      const wallToWall = kind === 'wall' && b.kind === 'wall';
      const gateToGate = kind === 'gate' && b.kind === 'gate';
      const wallGatePair = newIsWallOrGate && existingIsWallOrGate && !wallToWall && !gateToGate;
      const wallToDefense = newIsWallOrGate && (b.kind === 'watch_tower' || b.kind === 'castle');
      const minSep = wallToWall
        ? 1.88
        : gateToGate
          ? 3.65
          : wallGatePair
            ? 3.15
            : wallToDefense
              ? stats.footprintRadius + b.radius - 0.55
              : stats.footprintRadius + b.radius + 0.6;
      if (Math.hypot(x - b.x, z - b.z) < minSep) {
        return { valid: false, reason: 'Blocked by existing building' };
      }
    }

    for (const r of this.resources) {
      if (r.depleted || r.amount <= 0) continue;
      const minSep = stats.footprintRadius + r.radius + 0.3;
      if (Math.hypot(x - r.x, z - r.z) < minSep) {
        return { valid: false, reason: 'Blocked by resource' };
      }
    }

    return { valid: true };
  }

  public issueBuild(
    unitIds: number[],
    kind: BuildingKind,
    x: number,
    z: number,
    rotation = 0,
    queued = false,
  ): BuildingEntity | null {
    const builders = this.getAliveUnitsByIds(unitIds).filter((u) => UNITS[u.kind].canBuild);
    if (builders.length === 0) return null;

    const team = builders[0]!.team;
    const player = this.players[team];
    const stats = BUILDINGS[kind];
    const check = this.canPlaceBuilding(team, kind, x, z);
    if (!check.valid) return null;

    const cost = this.getBuildingCost(team, kind);
    if (this.mode !== 'training') {
      if (!this.canAfford(player.resources, cost)) return null;
      this.deductResources(player.resources, cost);
    }

    const maxHp = this.computeBuildingMaxHp(team, kind);
    const y = this.map.sampleHeight(x, z);
    const building: BuildingEntity = {
      id: this.nextId++,
      kind,
      team,
      civ: player.civ,
      x,
      y,
      z,
      rotation,
      hp: Math.max(15, Math.round(maxHp * 0.1)),
      maxHp,
      radius: stats.footprintRadius,
      isConstructed: false,
      buildProgress: 0.01,
      queue: [],
      rallyPoint:
        stats.trainableUnits.length > 0
          ? { x: x + (team === 0 ? 4.5 : -4.5), z: z + (team === 0 ? -4.5 : 4.5) }
          : null,
      garrisonedUnitIds: [],
      attackCooldown: 0,
      targetEntityId: null,
      selected: false,
      controlGroup: null,
      foodRemaining: stats.isFarm ? this.computeFarmFoodAmount(team) : undefined,
      gateLocked: kind === 'gate' ? false : undefined,
      gateOpenProgress: kind === 'gate' ? 0 : undefined,
    };

    this.buildings.push(building);
    this.navDirty = true;
    this.navRebuildCooldown = 0;
    if (kind === 'demon_barracks') {
      this.enforceDemonBarracksCovenant(team);
    }

    for (const u of builders) {
      if (u.team !== team) continue;
      const order: UnitOrder = {
        kind: 'build',
        targetId: building.id,
        targetPos: { x: building.x, z: building.z },
      };
      this.applyOrQueueOrder(u, order, queued, () => {
        this.cancelPendingAttack(u);
        u.gatherTool = null;
        u.fleeTimer = 0;
        u.fleeResumeNodeId = null;
        u.fleeResumeKind = null;
        u.formationSpeedCap = undefined;
        u.targetGatherKind = kind === 'farm' ? 'food' : null;
        u.order = order;
        u.waypoints = this.findUnitPath(u, building.x, building.z, this.humanTeams.has(u.team));
      });
    }

    return building;
  }

  public issueBuildWallLine(
    unitIds: number[],
    segments: ReadonlyArray<{ x: number; z: number; rotation: number }>,
    queued = false,
  ): BuildingEntity[] {
    const builders = this.getAliveUnitsByIds(unitIds).filter((u) => UNITS[u.kind].canBuild);
    if (builders.length === 0 || segments.length === 0) return [];

    const team = builders[0]!.team;
    const player = this.players[team];
    const stats = BUILDINGS.wall;
    const cost = this.getBuildingCost(team, 'wall');
    const maxHp = this.computeBuildingMaxHp(team, 'wall');
    const created: BuildingEntity[] = [];

    for (const seg of segments) {
      const check = this.canPlaceBuilding(team, 'wall', seg.x, seg.z);
      if (!check.valid) continue;
      if (this.mode !== 'training') {
        if (!this.canAfford(player.resources, cost)) break;
        this.deductResources(player.resources, cost);
      }
      const y = this.map.sampleHeight(seg.x, seg.z);
      const building: BuildingEntity = {
        id: this.nextId++,
        kind: 'wall',
        team,
        civ: player.civ,
        x: seg.x,
        y,
        z: seg.z,
        rotation: seg.rotation,
        hp: Math.max(15, Math.round(maxHp * 0.1)),
        maxHp,
        radius: stats.footprintRadius,
        isConstructed: false,
        buildProgress: 0.01,
        queue: [],
        rallyPoint: null,
        garrisonedUnitIds: [],
        attackCooldown: 0,
        targetEntityId: null,
        selected: false,
        controlGroup: null,
      };
      this.buildings.push(building);
      created.push(building);
    }

    if (created.length === 0) return [];
    this.navDirty = true;
    this.navRebuildCooldown = 0;

    // Distribute builders across the start/middle of the wall line so construction is snappy & natural
    for (let i = 0; i < builders.length; i++) {
      const u = builders[i]!;
      if (u.team !== team) continue;
      const targetSeg = created[Math.min(created.length - 1, Math.floor((i * created.length) / Math.max(1, builders.length)))]!;
      const order: UnitOrder = {
        kind: 'build',
        targetId: targetSeg.id,
        targetPos: { x: targetSeg.x, z: targetSeg.z },
      };
      this.applyOrQueueOrder(u, order, queued, () => {
        this.cancelPendingAttack(u);
        u.gatherTool = null;
        u.formationSpeedCap = undefined;
        u.order = order;
        u.waypoints = this.findUnitPath(u, targetSeg.x, targetSeg.z, this.humanTeams.has(u.team));
      });
    }

    return created;
  }

  public issueRepair(unitIds: number[], buildingId: number, queued = false): void {
    const bldg = this.buildings.find((b) => b.id === buildingId && b.hp > 0);
    if (!bldg) return;
    const builders = this.getAliveUnitsByIds(unitIds).filter((u) => u.team === bldg.team && UNITS[u.kind].canBuild);
    for (const u of builders) {
      const order: UnitOrder = {
        kind: bldg.isConstructed ? 'repair' : 'build',
        targetId: bldg.id,
        targetPos: { x: bldg.x, z: bldg.z },
      };
      this.applyOrQueueOrder(u, order, queued, () => {
        this.cancelPendingAttack(u);
        u.gatherTool = null;
        u.fleeTimer = 0;
        u.fleeResumeNodeId = null;
        u.fleeResumeKind = null;
        u.formationSpeedCap = undefined;
        u.targetGatherKind = bldg.kind === 'farm' ? 'food' : null;
        u.order = order;
        u.waypoints = this.findUnitPath(u, bldg.x, bldg.z, this.humanTeams.has(u.team));
      });
    }
  }

  public issueReturnResource(unitIds: number[], dropoffBuildingId: number, queued = false): void {
    const dropoff = this.buildings.find((b) => b.id === dropoffBuildingId && b.hp > 0 && b.isConstructed);
    if (!dropoff) return;
    const carriers = this.getAliveUnitsByIds(unitIds).filter(
      (u) => u.team === dropoff.team && UNITS[u.kind].canGather && (queued || (u.carryAmount > 0 && u.carryKind !== null)),
    );
    for (const u of carriers) {
      if (!queued && !BUILDINGS[dropoff.kind].dropoffKinds.includes(u.carryKind!)) continue;
      const order: UnitOrder = {
        kind: 'return_resource',
        targetId: dropoff.id,
        targetPos: { x: dropoff.x, z: dropoff.z },
      };
      this.applyOrQueueOrder(u, order, queued, () => {
        if (u.carryAmount <= 0 || u.carryKind === null || !BUILDINGS[dropoff.kind].dropoffKinds.includes(u.carryKind)) {
          return;
        }
        this.cancelPendingAttack(u);
        u.gatherTool = null;
        u.formationSpeedCap = undefined;
        u.order = order;
        u.waypoints = this.findUnitPath(u, dropoff.x, dropoff.z, this.humanTeams.has(u.team));
      });
    }
  }

  public cancelIncompleteBuilding(buildingId: number): boolean {
    const bldg = this.buildings.find((b) => b.id === buildingId && b.hp > 0 && !b.isConstructed);
    if (!bldg) return false;
    const cost = this.getBuildingCost(bldg.team, bldg.kind);
    this.refundResources(this.players[bldg.team].resources, {
      wood: Math.round(cost.wood * 0.5),
      food: Math.round(cost.food * 0.5),
      gold: Math.round(cost.gold * 0.5),
      stone: Math.round(cost.stone * 0.5),
    });
    bldg.hp = 0;
    this.navDirty = true;
    this.navRebuildCooldown = 0;
    return true;
  }

  public demolishBuilding(team: TeamId, buildingId: number): boolean {
    const idx = this.buildings.findIndex((x) => x.id === buildingId && x.team === team && x.hp > 0);
    if (idx === -1) return false;

    const b = this.buildings[idx]!;
    if (b.kind === 'town_center') {
      const tcCount = this.buildings.filter(
        (x) => x.team === team && x.kind === 'town_center' && x.hp > 0
      ).length;
      if (tcCount <= 1) {
        this.events.push({
          type: 'building_destroyed',
          team,
          pos: { x: b.x, y: b.y, z: b.z },
          entityId: b.id,
          detail: 'blocked_last_tc',
        });
        return false;
      }
    }

    if (b.garrisonedUnitIds.length > 0) {
      this.issueUngarrison(b.id);
    }
    while (b.queue.length > 0) {
      this.cancelQueueItem(b.id, 0);
    }

    const baseCost = this.getBuildingCost(team, b.kind);
    const refundWood = Math.floor(baseCost.wood * 0.5);
    const refundFood = Math.floor(baseCost.food * 0.5);
    const refundGold = Math.floor(baseCost.gold * 0.5);
    const refundStone = Math.floor(baseCost.stone * 0.5);
    this.refundResources(this.players[team].resources, {
      wood: refundWood,
      food: refundFood,
      gold: refundGold,
      stone: refundStone,
    });

    const refundParts: string[] = [];
    if (refundWood > 0) refundParts.push(`${refundWood} дерева`);
    if (refundFood > 0) refundParts.push(`${refundFood} риса`);
    if (refundGold > 0) refundParts.push(`${refundGold} золота`);
    if (refundStone > 0) refundParts.push(`${refundStone} камня`);
    const refundLine = refundParts.length > 0 ? refundParts.join(', ') : 'нет ресурсов';

    b.hp = 0;
    b.selected = false;
    this.buildings.splice(idx, 1);
    this.navDirty = false;
    this.nav.rebuildObstacles(this.buildings, this.resources);
    this.recomputePopulation(team);
    this.events.push({
      type: 'building_destroyed',
      team,
      pos: { x: b.x, y: b.y, z: b.z },
      entityId: b.id,
      detail: `demolished|Возврат 50%: ${refundLine}`,
    });
    return true;
  }

  public toggleGateLock(team: TeamId, buildingId: number): boolean {
    const b = this.buildings.find(
      (x) => x.id === buildingId && x.team === team && x.kind === 'gate' && x.isConstructed && x.hp > 0
    );
    if (!b) return false;
    b.gateLocked = !b.gateLocked;
    if (b.gateLocked) {
      b.gateOpenProgress = 0;
    }
    this.navDirty = true;
    this.navRebuildCooldown = 0;
    this.events.push({
      type: 'build_hammer',
      team,
      pos: { x: b.x, y: b.y + 1.0, z: b.z },
      entityId: b.id,
      detail: b.gateLocked ? 'gate_locked' : 'gate_unlocked',
    });
    return true;
  }

  public convertWallToGate(team: TeamId, wallBuildingId: number): boolean {
    const b = this.buildings.find(
      (x) => x.id === wallBuildingId && x.team === team && x.kind === 'wall' && x.isConstructed && x.hp > 0
    );
    if (!b) return false;

    const upgradeCost: Resources = { wood: 30, food: 0, gold: 0, stone: 30 };
    const player = this.players[team];
    if (this.mode !== 'training') {
      if (!this.canAfford(player.resources, upgradeCost)) return false;
      this.deductResources(player.resources, upgradeCost);
    }

    b.kind = 'gate';
    b.maxHp = this.computeBuildingMaxHp(team, 'gate');
    b.hp = b.maxHp;
    b.radius = BUILDINGS.gate.footprintRadius;
    b.gateLocked = false;
    b.gateOpenProgress = 0;
    this.navDirty = true;
    this.navRebuildCooldown = 0;
    this.events.push({
      type: 'building_complete',
      team,
      pos: { x: b.x, y: b.y, z: b.z },
      entityId: b.id,
      detail: 'gate',
    });
    return true;
  }

  /**
   * Spawns an epic Feudal Japan clash near the player's village for screenshots / showcase:
   * Samurai, Yari-Ashigaru, Yumi Archers, Mounted Samurai Cavalry, Shinobi, Sohei, Teppo Gunners,
   * Daimyo, Ozutsu Siege vs Crimson Enemy Clan + scaffolding & active villagers.
   */
  public spawnShowcaseBattle(): { battleCenter: Vec2; constructionBuildingId: number | null } {
    const pb = this.map.playerBase;
    const clashX = pb.x + 15;
    const clashZ = pb.z - 15;

    const p0 = this.players[0];
    if (p0.age < 3) {
      p0.age = 3;
      for (const b of this.buildings) {
        if (b.team === 0 && b.hp > 0) {
          const newMax = this.computeBuildingMaxHp(0, b.kind);
          const ratio = b.hp / b.maxHp;
          b.maxHp = newMax;
          b.hp = Math.min(newMax, Math.max(1, Math.round(newMax * ratio)));
        }
      }
    }
    for (const tech of ['yumi_archery', 'tamahagane', 'bushido'] as const) {
      if (!p0.researchedTechs.includes(tech)) {
        p0.researchedTechs.push(tech);
      }
    }

    p0.resources.wood = Math.max(p0.resources.wood, 900);
    p0.resources.food = Math.max(p0.resources.food, 900);
    p0.resources.gold = Math.max(p0.resources.gold, 800);
    p0.spirit = Math.max(p0.spirit, 120);

    // 1. Place Dojo / Castle scaffolding under construction with 2 villagers hammering it
    let constructionBuildingId: number | null = null;
    const siteCandidates: Vec2[] = [
      { x: clashX - 6, z: clashZ + 3 },
      { x: clashX - 8, z: clashZ + 1 },
      { x: clashX - 5, z: clashZ + 6 },
      { x: pb.x - 10, z: pb.z - 2 },
      { x: pb.x + 6, z: pb.z + 14 },
    ];
    const tryKinds: BuildingKind[] = this.players[0].age >= 3 ? ['castle', 'dojo', 'house'] : ['dojo', 'house'];
    for (const bKind of tryKinds) {
      if (constructionBuildingId !== null) break;
      for (const site of siteCandidates) {
        const check = this.canPlaceBuilding(0, bKind, site.x, site.z, true);
        if (check.valid) {
          const stats = BUILDINGS[bKind];
          const maxHp = this.computeBuildingMaxHp(0, bKind);
          const b: BuildingEntity = {
            id: this.nextId++,
            kind: bKind,
            team: 0,
            civ: this.players[0].civ,
            x: site.x,
            y: this.map.sampleHeight(site.x, site.z),
            z: site.z,
            rotation: 0.4,
            hp: Math.round(maxHp * 0.4),
            maxHp,
            radius: stats.footprintRadius,
            isConstructed: false,
            buildProgress: 0.35,
            queue: [],
            rallyPoint: { x: clashX, z: clashZ },
            garrisonedUnitIds: [],
            attackCooldown: 0,
            targetEntityId: null,
            selected: false,
            controlGroup: null,
          };
          this.buildings.push(b);
          this.navDirty = true;
          this.navRebuildCooldown = 0;
          constructionBuildingId = b.id;

          const v1 = this.spawnUnitEntity(0, 'villager', site.x + 2.4, site.z + 1.2, -2.0);
          const v2 = this.spawnUnitEntity(0, 'villager', site.x - 2.3, site.z + 1.5, 2.0);
          this.issueRepair([v1.id, v2.id], b.id);
          break;
        }
      }
    }

    // 1b. Spawn dedicated villagers chopping sakura/bamboo, mining gold, and foraging tea/berries
    const spawnWorkerNearNode = (predicate: (r: ResourceNode) => boolean): void => {
      const node = this.findNearestResourceNode(pb.x, pb.z, predicate);
      if (!node) return;
      const dist = node.radius + 1.2;
      let vx = node.x + dist;
      let vz = node.z;
      if (!this.nav.isWorldWalkable(vx, vz)) {
        const cell = this.map.worldToCell(vx, vz);
        const safe = this.nav.findNearestWalkableCell(cell.cx, cell.cz, 4);
        if (safe) {
          const w = this.map.cellToWorld(safe.cx, safe.cz);
          vx = w.x;
          vz = w.z;
        }
      }
      const worker = this.spawnUnitEntity(0, 'villager', vx, vz, Math.atan2(node.x - vx, node.z - vz));
      this.issueGather([worker.id], node.id);
    };
    spawnWorkerNearNode((r) => r.kind === 'tree_sakura' || r.kind === 'tree_bamboo');
    spawnWorkerNearNode((r) => r.kind === 'gold_mine');
    spawnWorkerNearNode((r) => r.kind === 'berry_bush');

    // 2. Spawn Feudal Japan clan clash forces
    const friendlyForces: Array<{ kind: UnitKind; dx: number; dz: number }> = [
      { kind: 'samurai', dx: -1.2, dz: -0.6 },
      { kind: 'samurai', dx: -0.4, dz: 1.6 },
      { kind: 'ashigaru', dx: -2.2, dz: -2.4 },
      { kind: 'ashigaru', dx: -2.8, dz: 0.6 },
      { kind: 'yumi', dx: -4.8, dz: -2.2 },
      { kind: 'yumi', dx: -3.2, dz: -4.6 },
      { kind: 'cavalry', dx: -6.8, dz: 7.4 },
      { kind: 'cavalry', dx: -8.2, dz: 5.8 },
      { kind: 'shinobi', dx: -2.0, dz: 3.2 },
      { kind: 'sohei', dx: -4.2, dz: -0.4 },
      { kind: 'teppo', dx: -5.6, dz: 1.4 },
      { kind: 'daimyo', dx: -2.2, dz: 0.2 },
      { kind: 'ozutsu', dx: -10.5, dz: 8.5 },
    ];

    const enemyRaiders: Array<{ kind: UnitKind; dx: number; dz: number }> = [
      { kind: 'samurai', dx: 7.4, dz: -5.8 },
      { kind: 'samurai', dx: 5.8, dz: -7.4 },
      { kind: 'ashigaru', dx: 8.6, dz: -4.4 },
      { kind: 'ashigaru', dx: 6.4, dz: -4.6 },
      { kind: 'yumi', dx: 10.6, dz: -7.6 },
      { kind: 'yumi', dx: 11.4, dz: -5.4 },
      { kind: 'cavalry', dx: 7.2, dz: -8.8 },
      { kind: 'cavalry', dx: 9.2, dz: -6.6 },
      { kind: 'shinobi', dx: 8.2, dz: -3.2 },
      { kind: 'teppo', dx: 12.2, dz: -8.2 },
      { kind: 'ozutsu', dx: 15.0, dz: -11.0 },
    ];

    const friendlyIds: number[] = [];
    for (const fg of friendlyForces) {
      const u = this.spawnUnitEntity(0, fg.kind, clashX + fg.dx, clashZ + fg.dz, 0.75);
      if (fg.kind === 'cavalry') {
        u.chargeTimer = 1.1;
      }
      friendlyIds.push(u.id);
    }

    const enemyIds: number[] = [];
    for (const er of enemyRaiders) {
      const u = this.spawnUnitEntity(1, er.kind, clashX + er.dx, clashZ + er.dz, -2.35);
      enemyIds.push(u.id);
    }

    this.recomputePopulation(0);
    this.recomputePopulation(1);
    this.issueMove(friendlyIds, clashX + 2, clashZ - 2, true);
    this.issueMove(enemyIds, clashX - 2, clashZ + 2, true);
    this.fog.update(0, this.units, this.buildings, true);

    return { battleCenter: { x: clashX, z: clashZ }, constructionBuildingId };
  }

  public issueGarrison(unitIds: number[], buildingId: number, queued = false): void {
    const bldg = this.buildings.find((b) => b.id === buildingId && b.hp > 0 && b.isConstructed);
    if (!bldg) return;
    const cap = BUILDINGS[bldg.kind].garrisonCap;
    if (cap <= 0) return;

    const units = this.getAliveUnitsByIds(unitIds).filter((u) => u.team === bldg.team && u.kind !== 'ozutsu');
    const applyingNow = units.filter((u) => !queued || u.order.kind === 'idle');
    const isHuman = applyingNow.some((u) => this.humanTeams.has(u.team));
    const sharedPath = applyingNow.length > 0 ? this.computeSharedTargetPath(applyingNow, bldg.x, bldg.z, isHuman) : null;
    for (const u of units) {
      const order: UnitOrder = {
        kind: 'garrison',
        targetId: bldg.id,
        targetPos: { x: bldg.x, z: bldg.z },
      };
      this.applyOrQueueOrder(u, order, queued, () => {
        this.cancelPendingAttack(u);
        u.gatherTool = null;
        u.fleeTimer = 0;
        u.fleeResumeNodeId = null;
        u.fleeResumeKind = null;
        u.targetGatherKind = null;
        u.formationSpeedCap = undefined;
        u.order = order;
        if (sharedPath !== null) {
          u.waypoints = this.isUnitFlying(u)
            ? [{ x: bldg.x, z: bldg.z }]
            : this.cloneSharedWaypointsForUnit(u, sharedPath, bldg.x, bldg.z);
        } else {
          u.waypoints = this.findUnitPath(u, bldg.x, bldg.z, this.humanTeams.has(u.team));
        }
      });
    }
  }

  public issueUngarrison(buildingId: number): void {
    const bldg = this.buildings.find((b) => b.id === buildingId && b.hp > 0);
    if (!bldg || bldg.garrisonedUnitIds.length === 0) return;

    const count = bldg.garrisonedUnitIds.length;
    for (let i = 0; i < count; i++) {
      const uid = bldg.garrisonedUnitIds[i]!;
      const u = this.units.find((unit) => unit.id === uid);
      if (!u || u.hp <= 0) continue;
      const angle = (i / Math.max(1, count)) * Math.PI * 2;
      const exitDist = bldg.radius + u.radius + 0.8;
      let ex = bldg.x + Math.cos(angle) * exitDist;
      let ez = bldg.z + Math.sin(angle) * exitDist;
      if (!this.nav.isWorldWalkable(ex, ez)) {
        const cell = this.map.worldToCell(ex, ez);
        const safe = this.nav.findNearestWalkableCell(cell.cx, cell.cz, 6);
        if (safe) {
          const w = this.map.cellToWorld(safe.cx, safe.cz);
          ex = w.x;
          ez = w.z;
        }
      }
      u.garrisonedInId = null;
      u.x = ex;
      u.z = ez;
      u.y = this.map.sampleHeight(ex, ez);
      u.order = { kind: 'idle' };
      u.waypoints = [];
      u.animState = 'Idle';
      if (bldg.rallyPoint) {
        this.issueMove([u.id], bldg.rallyPoint.x, bldg.rallyPoint.z, false);
      }
    }
    bldg.garrisonedUnitIds = [];
  }

  public queueUnit(buildingId: number, unitKind: UnitKind): boolean {
    const bldg = this.buildings.find((b) => b.id === buildingId && b.hp > 0 && b.isConstructed);
    if (!bldg) return false;

    const bStats = BUILDINGS[bldg.kind];
    if (!bStats.trainableUnits.includes(unitKind)) return false;

    const player = this.players[bldg.team];
    const reqOni = bStats.requiredOniKarma ?? 0;
    if (reqOni > 0 && this.mode !== 'training' && Math.max(0, -(player.alignment ?? 0)) < reqOni) {
      return false;
    }
    const uStats = UNITS[unitKind];
    if (uStats.civOnly && uStats.civOnly !== player.civ) return false;
    if (
      this.hasDemonBarracks(bldg.team) &&
      (unitKind === 'sohei' ||
        unitKind === 'uesugi_yamabushi' ||
        unitKind === 'hero_dzumamoto' ||
        unitKind === 'hero_shiro')
    ) {
      return false;
    }
    if (uStats.isAltarHero && this.hasActiveOrQueuedAltarHero(bldg.team)) return false;
    if (unitKind === 'daimyo' && this.countActiveOrQueuedDaimyo(bldg.team) >= 3) return false;
    if (uStats.maxCount !== undefined && this.countTeamUnitKindWithQueue(bldg.team, unitKind) >= uStats.maxCount) {
      return false;
    }
    if (this.mode !== 'training' && player.age < uStats.ageReq) return false;
    if (bldg.queue.length >= 5) return false;

    const cost = this.getUnitCost(bldg.team, unitKind);
    if (this.mode !== 'training') {
      if (!this.canAfford(player.resources, cost)) return false;
      this.deductResources(player.resources, cost);
    }
    bldg.queue.push({
      kind: 'unit',
      id: unitKind,
      progress: 0,
      totalTime: uStats.trainTime,
    });
    return true;
  }

  public queueTech(buildingId: number, techId: TechId): boolean {
    const bldg = this.buildings.find((b) => b.id === buildingId && b.hp > 0 && b.isConstructed);
    if (!bldg) return false;

    const bStats = BUILDINGS[bldg.kind];
    if (!bStats.researchableTechs.includes(techId)) return false;

    const player = this.players[bldg.team];
    const tech = TECHS[techId];
    if (this.mode !== 'training') {
      if (player.age < tech.ageReq) return false;
      if (tech.prereq && !player.researchedTechs.includes(tech.prereq)) return false;
    }
    if (player.researchedTechs.includes(techId) || player.techsInProgress.includes(techId)) return false;
    if (bldg.queue.length >= 5) return false;
    if (this.mode !== 'training') {
      if (!this.canAfford(player.resources, tech.cost)) return false;
      this.deductResources(player.resources, tech.cost);
    }
    player.techsInProgress.push(techId);
    bldg.queue.push({
      kind: 'tech',
      id: techId,
      progress: 0,
      totalTime: tech.researchTime,
    });
    return true;
  }

  public queueAgeUp(buildingId: number, ageTechId: AgeTechId): boolean {
    const bldg = this.buildings.find((b) => b.id === buildingId && b.hp > 0 && b.isConstructed);
    if (!bldg || bldg.kind !== 'town_center') return false;

    const def = AGE_TECHS[ageTechId];
    if (!def || def.targetAge > 4) return false;
    const player = this.players[bldg.team];
    if (player.age !== def.reqAge || player.ageUpInProgress !== null) return false;
    if (this.mode !== 'training' && player.population < def.minPopulation) return false;
    if (bldg.queue.length >= 5) return false;

    if (this.mode !== 'training') {
      if (!this.canAfford(player.resources, def.cost)) return false;
      this.deductResources(player.resources, def.cost);
    }
    player.ageUpInProgress = def.targetAge;
    bldg.queue.push({
      kind: 'age',
      id: ageTechId,
      progress: 0,
      totalTime: def.researchTime,
    });
    return true;
  }

  public cancelQueueItem(buildingId: number, index: number): boolean {
    const bldg = this.buildings.find((b) => b.id === buildingId && b.hp > 0);
    if (!bldg || index < 0 || index >= bldg.queue.length) return false;

    const [item] = bldg.queue.splice(index, 1);
    if (!item) return false;
    const player = this.players[bldg.team];

    if (item.kind === 'unit') {
      if (this.mode !== 'training') {
        const cost = this.getUnitCost(bldg.team, item.id as UnitKind);
        this.refundResources(player.resources, cost);
      }
    } else if (item.kind === 'tech') {
      const techId = item.id as TechId;
      if (this.mode !== 'training') {
        this.refundResources(player.resources, TECHS[techId].cost);
      }
      player.techsInProgress = player.techsInProgress.filter((t) => t !== techId);
    } else if (item.kind === 'age') {
      const ageId = item.id as AgeTechId;
      if (this.mode !== 'training') {
        this.refundResources(player.resources, AGE_TECHS[ageId].cost);
      }
      player.ageUpInProgress = null;
    }
    return true;
  }

  public getMarketRates(kind: 'wood' | 'food' | 'stone', team: TeamId = 0): { buyCost: number; sellYield: number } {
    const shift = this.marketTradesCount[kind] * 3;
    const baseBuy = kind === 'stone' ? 150 : 130;
    const baseSell = kind === 'stone' ? 90 : 70;
    const player = this.players[team];
    let bonus = 0;
    if (player) {
      for (const tid of player.researchedTechs) {
        bonus += TECHS[tid]?.effects.marketRateBonus ?? 0;
      }
    }
    const buyCost = clamp(Math.round((baseBuy + shift) * (1 - bonus * 0.55)), 65, 260);
    const sellYield = clamp(Math.round((baseSell - Math.floor(shift * 0.5)) * (1 + bonus)), 25, 165);
    return { buyCost, sellYield };
  }

  public marketTrade(team: TeamId, action: 'buy' | 'sell', kind: 'wood' | 'food' | 'stone'): boolean {
    const hasMarket = this.buildings.some((b) => b.team === team && b.kind === 'market' && b.isConstructed && b.hp > 0);
    if (!hasMarket) return false;

    const player = this.players[team];
    const rates = this.getMarketRates(kind, team);

    if (action === 'buy') {
      if (player.resources.gold < rates.buyCost) return false;
      player.resources.gold -= rates.buyCost;
      player.resources[kind] += 100;
      this.marketTradesCount[kind] = Math.min(20, this.marketTradesCount[kind] + 1);
      return true;
    } else {
      if (player.resources[kind] < 100) return false;
      player.resources[kind] -= 100;
      player.resources.gold += rates.sellYield;
      this.marketTradesCount[kind] = Math.max(-15, this.marketTradesCount[kind] - 1);
      return true;
    }
  }

  // ==================== SIMULATION LOOP ====================

  public step(dt: number): void {
    if (this.paused || this.winner !== null) return;
    const clampedDt = Math.max(0, Math.min(dt, 0.25)) * this.gameSpeed;
    this.accumulator = Math.min(this.accumulator + clampedDt, FIXED_TIMESTEP * 2.5);

    let substeps = 0;
    while (this.accumulator + 1e-6 >= FIXED_TIMESTEP && substeps < 3) {
      this.stepFixed(FIXED_TIMESTEP);
      this.accumulator = Math.max(0, this.accumulator - FIXED_TIMESTEP);
      substeps++;
    }
  }

  private stepFixed(dt: number): void {
    this.tick++;
    this.elapsedSeconds += dt;
    this.pathsComputedThisTick = 0;
    this.navRebuildCooldown = Math.max(0, this.navRebuildCooldown - dt);

    if (this.navDirty && this.navRebuildCooldown <= 0) {
      this.nav.rebuildObstacles(this.buildings, this.resources);
      this.navDirty = false;
      this.navRebuildCooldown = 0.15;
    }

    // 1. Update Strategic AIs (supports 2, 3, 4, or 5 players!)
    if (this.aiEnabled) {
      for (let i = 0; i < this.ais.length; i++) {
        this.ais[i]!.update(dt, this);
      }
    }

    // 1b. Tick Gift of Sunmo Global Peace Timer & Story Quests (Samurai Wife + Edoia/Shumon Nomads)
    if (this.sunmoPeaceTimer > 0) {
      this.sunmoPeaceTimer = Math.max(0, this.sunmoPeaceTimer - dt);
      if (this.sunmoPeaceTimer <= 0) {
        this.sunmoPeaceCasterTeam = null;
      }
    }
    if (this.dialogClearTimer > 0) {
      this.dialogClearTimer = Math.max(0, this.dialogClearTimer - dt);
      if (this.dialogClearTimer <= 0) {
        this.activeDialog = null;
      }
    }
    this.updateQuests(dt);
    this.tickShumonRaiderAI(dt);

    // 2. Update Spirit regeneration, Brush cooldowns & active buffs
    this.updateSpiritAndBuffs(dt);

    // 3. Update Buildings (production queues, defensive fire, garrison & Shrine healing)
    this.rebuildUnitSpatialHash();
    this.updateBuildings(dt);

    // 4. Update Units (movement, gathering, building, combat, Sohei heal, death timers)
    this.rebuildUnitSpatialHash();
    this.updateUnits(dt);

    // 5. Update Wildlife (Nara Deer, Kitsune Foxes, Sacred White Wolf Amaterasu blessing)
    this.updateAnimals(dt);
    this.updateTreasures();
    this.updateSacredSites(dt);

    // 6. Update Projectiles, Hero Lava Fissures & Summoned Solar Suns
    this.rebuildUnitSpatialHash();
    this.updateProjectiles(dt);
    this.updateLavaFissures(dt);
    this.updateSolarSuns(dt);
    for (let i = this.solarReveals.length - 1; i >= 0; i--) {
      const b = this.solarReveals[i]!;
      b.remaining -= dt;
      if (b.remaining <= 0) {
        this.solarReveals.splice(i, 1);
      }
    }

    // 7. Update Falling Trees & Cleanup Destroyed Entities
    this.updateResourcesAndCleanup(dt);

    // 8. Recompute Population & Check Victory/Defeat
    for (const team of this.activeTeams) {
      this.recomputePopulation(team);
    }
    this.checkVictoryConditions();

    // 9. Update Fog of War (0.25s cadence internally)
    this.fog.update(dt, this.units, this.buildings, false, this.solarReveals);
  }

  private rebuildUnitSpatialHash(): void {
    const n = this.units.length;
    if (n > this.unitHashNext.length) {
      let cap = this.unitHashNext.length;
      while (cap < n) cap *= 2;
      this.unitHashNext = new Int32Array(cap);
    }
    this.unitHashHead.fill(-1);
    const dim = this.hashGridDim;
    const invCell = 1 / this.hashCellSize;
    for (let i = 0; i < n; i++) {
      const u = this.units[i]!;
      if (u.hp <= 0 || u.garrisonedInId !== null) continue;
      const cx = clamp(Math.floor((u.x + MAP_HALF) * invCell), 0, dim - 1);
      const cz = clamp(Math.floor((u.z + MAP_HALF) * invCell), 0, dim - 1);
      const cell = cz * dim + cx;
      this.unitHashNext[i] = this.unitHashHead[cell]!;
      this.unitHashHead[cell] = i;
    }
    this.unitHashBuiltCount = n;
  }

  private ensureUnitSpatialHash(): void {
    if (this.unitHashBuiltCount !== this.units.length) {
      this.rebuildUnitSpatialHash();
    }
  }

  private computeLocalSeparation(u: UnitEntity): Vec2 {
    this.ensureUnitSpatialHash();

    let sx = 0;
    let sz = 0;
    let count = 0;

    let dirX = 0;
    let dirZ = 0;
    let hasDir = false;
    if (u.waypoints.length > 0) {
      const wp = u.waypoints[0]!;
      const wdx = wp.x - u.x;
      const wdz = wp.z - u.z;
      const wLen = Math.hypot(wdx, wdz);
      if (wLen > 1e-4) {
        dirX = wdx / wLen;
        dirZ = wdz / wLen;
        hasDir = true;
      }
    } else if (u.vx * u.vx + u.vz * u.vz > 0.01) {
      const vLen = Math.hypot(u.vx, u.vz);
      if (vLen > 1e-4) {
        dirX = u.vx / vLen;
        dirZ = u.vz / vLen;
        hasDir = true;
      }
    }

    const unitAnchored = u.stance === 'stand_ground' || u.pendingAttackTimer !== undefined;
    const unitMoving = hasDir || u.vx * u.vx + u.vz * u.vz > 0.01;
    const ok = u.order.kind;
    const unitIdleOrGather =
      !unitAnchored &&
      (ok === 'idle' || ok === 'gather' || ok === 'return_resource' || ok === 'build' || ok === 'repair');

    const ux = u.x;
    const uz = u.z;
    const uRadius = u.radius;
    const uTeam = u.team;
    const uId = u.id;
    const uFlying = this.isUnitFlying(u);

    const queryR = uRadius * 3.5 + 1.8;
    const dim = this.hashGridDim;
    const invCell = 1 / this.hashCellSize;
    const minCx = clamp(Math.floor((ux - queryR + MAP_HALF) * invCell), 0, dim - 1);
    const maxCx = clamp(Math.floor((ux + queryR + MAP_HALF) * invCell), 0, dim - 1);
    const minCz = clamp(Math.floor((uz - queryR + MAP_HALF) * invCell), 0, dim - 1);
    const maxCz = clamp(Math.floor((uz + queryR + MAP_HALF) * invCell), 0, dim - 1);

    for (let gz = minCz; gz <= maxCz; gz++) {
      const rowBase = gz * dim;
      for (let gx = minCx; gx <= maxCx; gx++) {
        for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
          const other = this.units[idx]!;
          if (other.id === uId || other.hp <= 0 || other.garrisonedInId !== null) continue;
          if (this.isUnitFlying(other) !== uFlying) continue;

          const dx = ux - other.x;
          const dz = uz - other.z;
          const isFriendly = !this.areTeamsHostile(uTeam, other.team);
          const combinedRadius = uRadius + other.radius;
          const desiredDist = isFriendly ? combinedRadius * 2.15 : combinedRadius * 1.35;
          const distSq = dx * dx + dz * dz;
          if (distSq >= desiredDist * desiredDist) continue;

          if (distSq < 1e-6) {
            const angle = ((((uId * 2654435761) >>> 0) % 360) * Math.PI) / 180;
            sx += Math.cos(angle);
            sz += Math.sin(angle);
            count++;
            continue;
          }

          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const baseWeight = (desiredDist - dist) / desiredDist;

          const otherAnchored = other.stance === 'stand_ground' || other.pendingAttackTimer !== undefined;
          const ook = other.order.kind;
          const otherIdleOrGather =
            !otherAnchored &&
            (ook === 'idle' ||
              ook === 'gather' ||
              ook === 'return_resource' ||
              ook === 'build' ||
              ook === 'repair');

          let radialScale = 1.0;
          let tanScale = 0.0;

          if (!isFriendly) {
            radialScale = dist < combinedRadius ? 1.85 : 1.45;
            tanScale = 0.75;
          } else if (unitAnchored && !otherAnchored) {
            radialScale = 0.25;
            tanScale = 0.15;
          } else if (!unitAnchored && otherAnchored) {
            radialScale = 1.35;
            tanScale = 1.15;
          } else if (unitAnchored && otherAnchored) {
            radialScale = 0.25;
            tanScale = 0.0;
          } else if (unitMoving && otherIdleOrGather) {
            radialScale = 0.55;
            tanScale = 1.25;
          } else if (unitIdleOrGather && (other.vx * other.vx + other.vz * other.vz > 0.01 || other.waypoints.length > 0)) {
            radialScale = 0.75;
            tanScale = 0.85;
          } else {
            radialScale = 1.0;
            tanScale = 0.65;
          }

          if (hasDir && tanScale > 0) {
            const forwardDot = dirX * -nx + dirZ * -nz;
            if (forwardDot > 0.15) {
              const blockFactor = Math.min(1, (forwardDot - 0.15) / 0.65);
              const perpX = -nz;
              const perpZ = nx;
              const dirDotPerp = dirX * perpX + dirZ * perpZ;
              const sign =
                Math.abs(dirDotPerp) > 0.08
                  ? dirDotPerp > 0
                    ? 1
                    : -1
                  : ((uId + other.id) & 1) === 0
                    ? 1
                    : -1;
              const tanMag = baseWeight * tanScale * (0.35 + 0.65 * blockFactor);
              sx += nx * (baseWeight * radialScale) + sign * perpX * tanMag;
              sz += nz * (baseWeight * radialScale) + sign * perpZ * tanMag;
              count++;
              continue;
            }
          }

          sx += nx * (baseWeight * radialScale);
          sz += nz * (baseWeight * radialScale);
          count++;
        }
      }
    }

    if (count === 0) {
      this.sepScratch.x = 0;
      this.sepScratch.z = 0;
      return this.sepScratch;
    }

    const mag = Math.hypot(sx, sz);
    if (mag > 1.0) {
      sx /= mag;
      sz /= mag;
    }
    this.sepScratch.x = sx;
    this.sepScratch.z = sz;
    return this.sepScratch;
  }

  private updateSpiritAndBuffs(dt: number): void {
    for (const team of this.activeTeams) {
      const player = this.players[team];
      if (player.defeated) continue;

      player.brushCooldowns.bloom = Math.max(0, player.brushCooldowns.bloom - dt);
      player.brushCooldowns.thunder = Math.max(0, player.brushCooldowns.thunder - dt);
      player.brushCooldowns.gale = Math.max(0, player.brushCooldowns.gale - dt);
      player.brushCooldowns.sunrise = Math.max(0, (player.brushCooldowns.sunrise ?? 0) - dt);

      // Kitsune Tier 400 passive: gentle sacred regeneration (+2 HP/s) for all clan units
      if ((player.alignment ?? 0) >= 400) {
        for (let ui = 0; ui < this.units.length; ui++) {
          const u = this.units[ui]!;
          if (u.team === team && u.hp > 0 && u.hp < u.maxHp) {
            u.hp = Math.min(u.maxHp, u.hp + 2.0 * dt);
          }
        }
      }
      if (player.sunmoGiftCooldown && player.sunmoGiftCooldown > 0) {
        player.sunmoGiftCooldown = Math.max(0, player.sunmoGiftCooldown - dt);
      }
      if (player.altarPrayerCooldown && player.altarPrayerCooldown > 0) {
        player.altarPrayerCooldown = Math.max(0, player.altarPrayerCooldown - dt);
      }
      if (player.townGuardCooldown > 0) {
        player.townGuardCooldown = Math.max(0, player.townGuardCooldown - dt);
      }

      if (this.mode === 'training' && team === 0) {
        player.spirit = player.maxSpirit;
        continue;
      }

      let rate = BASE_SPIRIT_REGEN;
      for (const b of this.buildings) {
        if (b.team === team && b.hp > 0 && b.isConstructed) {
          rate += BUILDINGS[b.kind].spiritRate ?? 0;
        }
      }
      for (const u of this.units) {
        if (u.team === team && (u.kind === 'sohei' || u.kind === 'uesugi_yamabushi') && u.hp > 0) {
          rate += SOHEI_SPIRIT_RATE;
        }
      }

      rate *= CIVS[player.civ].modifiers.spiritGenMultiplier;
      for (const tid of player.researchedTechs) {
        const mult = TECHS[tid]?.effects.spiritGenMultiplier;
        if (mult) rate *= mult;
      }

      player.spirit = Math.min(player.maxSpirit, player.spirit + rate * dt);
    }

    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i]!;
      if (u.buffTimer && u.buffTimer > 0) {
        u.buffTimer = Math.max(0, u.buffTimer - dt);
      }
    }
  }

  private updateBuildings(dt: number): void {
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i]!;
      if (b.hp <= 0) continue;

      if (b.demonBurning) {
        const burnDmg = Math.max(180, b.maxHp * 0.48) * dt;
        b.hp = Math.max(0, b.hp - burnDmg);
        if (this.tick % 6 === 0) {
          this.events.push({
            type: 'hero_dragon_fireball',
            team: b.team,
            pos: {
              x: b.x + (this.rng() - 0.5) * b.radius,
              y: b.y + 1.2 + this.rng() * 1.4,
              z: b.z + (this.rng() - 0.5) * b.radius,
            },
            entityId: b.id,
          });
        }
        if (b.hp <= 0) {
          b.hp = 0;
          b.selected = false;
          this.events.push({
            type: 'building_destroyed',
            team: b.team,
            pos: { x: b.x, y: b.y, z: b.z },
            entityId: b.id,
            detail: b.kind,
          });
          this.recomputePopulation(b.team);
          continue;
        }
      }

      if (!b.isConstructed) continue;

      // Smoothly open/close Castle Gates for allied units unless locked or an enemy is right at the threshold
      if (b.kind === 'gate') {
        let shouldOpen = false;
        if (!b.gateLocked) {
          let allyNear = false;
          let enemyNear = false;
          for (let ui = 0; ui < this.units.length; ui++) {
            const u = this.units[ui]!;
            if (u.hp <= 0 || u.garrisonedInId !== null) continue;
            const d = Math.hypot(u.x - b.x, u.z - b.z);
            if (u.team === b.team && d <= 5.2) {
              allyNear = true;
            } else if (this.areTeamsHostile(u.team, b.team) && d <= 3.6) {
              enemyNear = true;
              break;
            }
          }
          shouldOpen = allyNear && !enemyNear;
        }
        const curOpen = b.gateOpenProgress ?? 0;
        const targetOpen = shouldOpen ? 1 : 0;
        const step = dt * 3.8;
        b.gateOpenProgress =
          curOpen < targetOpen
            ? Math.min(1, curOpen + step)
            : Math.max(0, curOpen - step);
      }

      const stats = BUILDINGS[b.kind];
      const player = this.players[b.team];

      // Garrison slow healing in TC / Castle
      if (b.garrisonedUnitIds.length > 0 && (b.kind === 'town_center' || b.kind === 'castle')) {
        for (const uid of b.garrisonedUnitIds) {
          const gu = this.units.find((u) => u.id === uid && u.hp > 0);
          if (gu && gu.hp < gu.maxHp) {
            gu.hp = Math.min(gu.maxHp, gu.hp + dt * 1.5);
          }
        }
      }

      // Market passive trade gold generation (Za Merchant Guilds / Koban Mint)
      if (b.kind === 'market') {
        let goldRate = 0;
        for (const tid of player.researchedTechs) {
          goldRate += TECHS[tid]?.effects.marketGoldPerSec ?? 0;
        }
        if (goldRate > 0) {
          player.resources.gold += goldRate * dt;
        }
      }

      // Shinto Shrine passive healing aura (boosted by Tokugawa +35% & Shrine techs)
      if (stats.healRadius && stats.healRate) {
        const civHealMult = player.civ === 'tokugawa' ? 1.35 : 1.0;
        let techHealMult = 1.0;
        for (const tid of player.researchedTechs) {
          const hm = TECHS[tid]?.effects.shrineHealMultiplier;
          if (hm) techHealMult *= hm;
        }
        const healAmount = dt * stats.healRate * civHealMult * techHealMult;
        const rSq = stats.healRadius * stats.healRadius;
        let healedAny = false;
        const dim = this.hashGridDim;
        const invCell = 1 / this.hashCellSize;
        const minCx = clamp(Math.floor((b.x - stats.healRadius + MAP_HALF) * invCell), 0, dim - 1);
        const maxCx = clamp(Math.floor((b.x + stats.healRadius + MAP_HALF) * invCell), 0, dim - 1);
        const minCz = clamp(Math.floor((b.z - stats.healRadius + MAP_HALF) * invCell), 0, dim - 1);
        const maxCz = clamp(Math.floor((b.z + stats.healRadius + MAP_HALF) * invCell), 0, dim - 1);
        for (let gz = minCz; gz <= maxCz; gz++) {
          const rowBase = gz * dim;
          for (let gx = minCx; gx <= maxCx; gx++) {
            for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
              const u = this.units[idx]!;
              if (u.team !== b.team || u.hp <= 0 || u.hp >= u.maxHp || u.garrisonedInId !== null) continue;
              const dx = u.x - b.x;
              const dz = u.z - b.z;
              if (dx * dx + dz * dz <= rSq) {
                u.hp = Math.min(u.maxHp, u.hp + healAmount);
                healedAny = true;
              }
            }
          }
        }
        if (healedAny && this.tick % 90 === 0) {
          this.events.push({
            type: 'heal_pulse',
            team: b.team,
            pos: { x: b.x, y: b.y + 1.8, z: b.z },
            entityId: b.id,
            detail: 'shrine',
          });
        }
      }

      // Production queue
      if (b.queue.length > 0) {
        const item = b.queue[0]!;
        let speedMult = 1.0;
        if (player.civ === 'oda') {
          if (b.kind === 'dojo' || b.kind === 'forge') {
            speedMult = 1.15;
          } else if (item.kind === 'unit' && item.id === 'ashigaru') {
            speedMult = 1.15;
          }
        }
        if (item.kind === 'unit') {
          for (const tid of player.researchedTechs) {
            const tm = TECHS[tid]?.effects.trainSpeedMultiplier;
            if (tm) speedMult *= tm;
          }
        }
        item.progress += dt * speedMult;

        if (item.progress >= item.totalTime) {
          if (item.kind === 'unit') {
            const unitKind = item.id as UnitKind;
            const popCost = UNITS[unitKind].popCost;
            if (player.population + popCost <= player.popCap) {
              b.queue.shift();
              this.completeUnitTraining(b, unitKind);
            } else {
              item.progress = item.totalTime;
            }
          } else if (item.kind === 'tech') {
            b.queue.shift();
            this.completeTechResearch(b, item.id as TechId);
          } else if (item.kind === 'age') {
            b.queue.shift();
            this.completeAgeResearch(b, item.id as AgeTechId);
          }
        }
      }

      // Defensive Town Center / Yagura Watch Tower / Shogunate Castle fire
      if (stats.attack > 0 && this.sunmoPeaceTimer <= 0 && b.team !== NEUTRAL_TEAM_EDOIA) {
        b.attackCooldown = Math.max(0, b.attackCooldown - dt);
        if (b.attackCooldown <= 0) {
          const hasCastleArchers = player.researchedTechs.includes('castle_archers');
          let rangedAtkB = 0;
          let rangedRngB = 0;
          let towerAtkB = 0;
          let towerRngB = 0;
          let towerExtra = 0;
          let tcExtra = 0;
          for (const tid of player.researchedTechs) {
            const ef = TECHS[tid]?.effects;
            if (!ef) continue;
            if (ef.rangedAttackBonus) rangedAtkB += ef.rangedAttackBonus;
            if (ef.rangedRangeBonus) rangedRngB += ef.rangedRangeBonus;
            if (b.kind === 'watch_tower') {
              if (ef.towerAttackBonus) towerAtkB += ef.towerAttackBonus;
              if (ef.towerRangeBonus) towerRngB += ef.towerRangeBonus;
              if (ef.towerExtraArrows) towerExtra += ef.towerExtraArrows;
            }
            if (b.kind === 'town_center' && ef.tcExtraArrows) tcExtra += ef.tcExtraArrows;
          }
          const effRange = stats.range + rangedRngB + towerRngB;
          const effMinRange =
            hasCastleArchers && TECHS.castle_archers.effects.removeBuildingMinRange ? 0 : stats.minRange;
          const effAtk = stats.attack + rangedAtkB + towerAtkB;
          const isDefenseBuilding =
            b.kind === 'town_center' || b.kind === 'watch_tower' || b.kind === 'castle';
          const garrisonExtra = isDefenseBuilding
            ? Math.min(4, Math.floor(b.garrisonedUnitIds.length / 2))
            : 0;
          const castleBonusArrows =
            b.kind === 'castle' && hasCastleArchers ? (TECHS.castle_archers.effects.castleExtraArrows ?? 2) : 0;
          const arrowCount = stats.arrowCount + garrisonExtra + castleBonusArrows + towerExtra + tcExtra;

          const target = this.findNearestHostileUnit(b.x, b.z, b.team, effRange, effMinRange);
          if (target) {
            b.targetEntityId = target.id;
            b.attackCooldown = stats.attackRate;

            for (let a = 0; a < arrowCount; a++) {
              const spreadX = a === 0 ? 0 : (this.rng() - 0.5) * 0.9;
              const spreadZ = a === 0 ? 0 : (this.rng() - 0.5) * 0.9;
              this.spawnProjectile({
                kind: 'arrow',
                team: b.team,
                damage: a === 0 ? effAtk : Math.max(2, Math.round(effAtk * 0.65)),
                damageType: 'pierce',
                bonusVsBuilding: 0,
                splashRadius: 0,
                startPos: { x: b.x + spreadX * 0.4, y: b.y + 4.2, z: b.z + spreadZ * 0.4 },
                targetPos: { x: target.x + spreadX, y: target.y + 0.9, z: target.z + spreadZ },
                targetId: target.id,
                targetType: 'unit',
                speed: 28,
                arcHeight: 2.2,
              });
            }
            this.events.push({
              type: 'arrow_fired',
              team: b.team,
              pos: { x: b.x, y: b.y + 4.2, z: b.z },
              entityId: b.id,
            });
          } else {
            b.targetEntityId = null;
          }
        }
      }
    }
  }

  private completeUnitTraining(bldg: BuildingEntity, unitKind: UnitKind): void {
    const player = this.players[bldg.team];
    const uStats = UNITS[unitKind];
    const spawnDist = bldg.radius + uStats.radius + 0.9;
    let sx = bldg.x + (bldg.team === 0 ? 0.7 : -0.7) * spawnDist;
    let sz = bldg.z + (bldg.team === 0 ? -0.7 : 0.7) * spawnDist;

    if (bldg.rallyPoint) {
      const dx = bldg.rallyPoint.x - bldg.x;
      const dz = bldg.rallyPoint.z - bldg.z;
      const d = Math.hypot(dx, dz) || 1;
      sx = bldg.x + (dx / d) * spawnDist;
      sz = bldg.z + (dz / d) * spawnDist;
    }

    if (!this.nav.isWorldWalkable(sx, sz)) {
      const cell = this.map.worldToCell(sx, sz);
      const safe = this.nav.findNearestWalkableCell(cell.cx, cell.cz, 6);
      if (safe) {
        const w = this.map.cellToWorld(safe.cx, safe.cz);
        sx = w.x;
        sz = w.z;
      }
    }

    const spawned = this.spawnUnitEntity(bldg.team, unitKind, sx, sz, bldg.rotation);
    player.stats.unitsTrained++;

    // Karma shifts on training sacred monks / heroes
    if (isPlayableTeam(bldg.team)) {
      if (unitKind === 'sohei' || unitKind === 'uesugi_yamabushi') {
        this.adjustAlignment(bldg.team, 15, 'Найм священного воина (+15 Кицунэ)');
      } else if (unitKind === 'hero_dzumamoto') {
        this.adjustAlignment(bldg.team, 50, 'Призыв Дзумамото (+50 Кицунэ)');
      } else if (unitKind === 'hero_onijutsu') {
        this.adjustAlignment(bldg.team, -55, 'Призыв Демона Онидзюцу (+55 Они)');
      } else if (
        unitKind === 'demon_akuryo' ||
        unitKind === 'demon_jorogumo' ||
        unitKind === 'demon_ondeko' ||
        unitKind === 'demon_suuiba'
      ) {
        this.adjustAlignment(bldg.team, -6, 'Призыв демона (+6 Они)');
      }
    }

    if (bldg.rallyPoint) {
      const rp = bldg.rallyPoint;
      if (uStats.canGather) {
        if (rp.kind === 'gather') {
          const node =
            rp.targetId !== undefined
              ? this.resources.find((r) => r.id === rp.targetId && !r.depleted && r.amount > 0)
              : undefined;
          if (node) {
            this.issueGather([spawned.id], node.id);
          } else {
            const nearNode = this.findNearestResourceNode(
              rp.x,
              rp.z,
              (r) =>
                (rp.resourceKind ? r.resourceKind === rp.resourceKind : true) &&
                Math.hypot(r.x - rp.x, r.z - rp.z) <= 14.0
            );
            if (nearNode) {
              this.issueGather([spawned.id], nearNode.id);
            } else {
              this.issueMove([spawned.id], rp.x, rp.z, false);
            }
          }
        } else if (rp.kind === 'work_farm') {
          const farm =
            rp.targetId !== undefined
              ? this.buildings.find((b) => b.id === rp.targetId && b.kind === 'farm' && b.hp > 0)
              : undefined;
          if (farm) {
            this.issueGatherFarm([spawned.id], farm.id);
          } else {
            const freeFarm = this.findFreeOwnFarm(bldg.team, rp.x, rp.z, new Set());
            if (freeFarm) {
              this.issueGatherFarm([spawned.id], freeFarm.id);
            } else {
              this.issueMove([spawned.id], rp.x, rp.z, false);
            }
          }
        } else if (rp.kind === 'build' || rp.kind === 'repair') {
          const targetBldg =
            rp.targetId !== undefined
              ? this.buildings.find(
                  (b) => b.id === rp.targetId && b.team === bldg.team && b.hp > 0 && (!b.isConstructed || b.hp < b.maxHp)
                )
              : undefined;
          if (targetBldg) {
            this.issueRepair([spawned.id], targetBldg.id);
          } else {
            this.issueMove([spawned.id], rp.x, rp.z, false);
          }
        } else if (rp.kind === 'hunt') {
          const animal =
            rp.targetId !== undefined
              ? this.animals.find((a) => a.id === rp.targetId && !a.isSacred && (!a.dead || a.foodRemaining > 0))
              : undefined;
          if (animal) {
            this.issueHuntAnimal([spawned.id], animal.id);
          } else {
            this.issueMove([spawned.id], rp.x, rp.z, false);
          }
        } else if (rp.kind === 'garrison' && rp.targetId !== undefined) {
          this.issueGarrison([spawned.id], rp.targetId);
        } else {
          this.issueMove([spawned.id], rp.x, rp.z, false);
        }
      } else if (rp.kind === 'garrison' && rp.targetId !== undefined) {
        this.issueGarrison([spawned.id], rp.targetId);
      } else if (rp.kind === 'attack_move') {
        this.issueMove([spawned.id], rp.x, rp.z, true);
      } else {
        this.issueMove([spawned.id], rp.x, rp.z, false);
      }
    }

    this.events.push({
      type: 'unit_trained',
      team: bldg.team,
      pos: { x: spawned.x, y: spawned.y, z: spawned.z },
      entityId: spawned.id,
      detail: unitKind,
    });
  }

  private completeTechResearch(bldg: BuildingEntity, techId: TechId): void {
    const player = this.players[bldg.team];
    if (!player.researchedTechs.includes(techId)) {
      player.researchedTechs.push(techId);
    }
    player.techsInProgress = player.techsInProgress.filter((t) => t !== techId);

    const effects = TECHS[techId].effects;
    // Retroactively apply unit HP increases
    for (const u of this.units) {
      if (u.team !== bldg.team || u.hp <= 0) continue;
      let deltaHp = 0;
      if (u.kind === 'villager' && effects.villagerHpBonus) deltaHp += effects.villagerHpBonus;
      if ((u.kind === 'cavalry' || u.kind === 'takeda_akazonae') && effects.cavalryHpBonus) {
        deltaHp += effects.cavalryHpBonus;
      }
      if (u.kind === 'ashigaru' && effects.ashigaruHpBonus) deltaHp += effects.ashigaruHpBonus;
      if ((u.kind === 'samurai' || u.kind === 'tokugawa_hatamoto') && effects.samuraiHpBonus) {
        deltaHp += effects.samuraiHpBonus;
      }
      if ((u.kind === 'sohei' || u.kind === 'uesugi_yamabushi') && effects.soheiHpBonus) {
        deltaHp += effects.soheiHpBonus;
      }
      if (u.kind === 'daimyo' && effects.daimyoHpBonus) deltaHp += effects.daimyoHpBonus;
      if (UNITS[u.kind].isAltarHero && effects.heroHpBonus) deltaHp += effects.heroHpBonus;
      if (effects.infantryHpBonus && UNITS[u.kind].armorClasses.includes('infantry')) {
        deltaHp += effects.infantryHpBonus;
      }
      if (deltaHp > 0) {
        u.maxHp += deltaHp;
        u.hp += deltaHp;
      }
    }
    // Retroactively apply building HP multipliers & farm food bonuses
    if (
      effects.buildingHpMultiplier ||
      effects.houseHpMultiplier ||
      effects.wallHpMultiplier ||
      effects.towerHpMultiplier
    ) {
      for (const b of this.buildings) {
        if (b.team === bldg.team && b.hp > 0) {
          const newMax = this.computeBuildingMaxHp(bldg.team, b.kind);
          if (newMax !== b.maxHp) {
            const ratio = b.hp / b.maxHp;
            b.maxHp = newMax;
            b.hp = Math.min(newMax, Math.max(1, Math.round(newMax * ratio)));
          }
        }
      }
    }
    if (effects.housePopBonus) {
      this.recomputePopulation(bldg.team);
    }

    this.events.push({
      type: 'tech_researched',
      team: bldg.team,
      pos: { x: bldg.x, y: bldg.y, z: bldg.z },
      entityId: bldg.id,
      detail: techId,
    });
  }

  private completeAgeResearch(bldg: BuildingEntity, ageTechId: AgeTechId): void {
    const player = this.players[bldg.team];
    const def = AGE_TECHS[ageTechId];
    player.age = def.targetAge;
    player.ageUpInProgress = null;

    // Rescale building HP per era (Tokugawa buildingHpByAge scales across Ages I..IV)
    for (const b of this.buildings) {
      if (b.team === bldg.team && b.hp > 0) {
        const newMax = this.computeBuildingMaxHp(bldg.team, b.kind);
        const ratio = b.hp / b.maxHp;
        b.maxHp = newMax;
        b.hp = Math.min(newMax, Math.max(1, Math.round(newMax * ratio)));
      }
    }

    this.events.push({
      type: 'age_up',
      team: bldg.team,
      pos: { x: bldg.x, y: bldg.y, z: bldg.z },
      entityId: bldg.id,
      detail: ageTechId,
    });
  }

  private updateUnits(dt: number): void {
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i]!;
      u.animTime += dt;
      u.hitFlashTimer = Math.max(0, u.hitFlashTimer - dt);
      u.smokeDashCooldown = Math.max(0, (u.smokeDashCooldown ?? 0) - dt);
      u.warCryCooldown = Math.max(0, (u.warCryCooldown ?? 0) - dt);
      if (u.replanCooldown && u.replanCooldown > 0) {
        u.replanCooldown = Math.max(0, u.replanCooldown - dt);
      }
      if (u.assignedSlotTimer && u.assignedSlotTimer > 0) {
        u.assignedSlotTimer = Math.max(0, u.assignedSlotTimer - dt);
      }
      if (u.stealthCooldown && u.stealthCooldown > 0) {
        u.stealthCooldown = Math.max(0, u.stealthCooldown - dt);
      }
      if (u.stealthTimer && u.stealthTimer > 0) {
        u.stealthTimer = Math.max(0, u.stealthTimer - dt);
      }
      if (u.heroSkillCooldowns) {
        u.heroSkillCooldowns[0] = Math.max(0, u.heroSkillCooldowns[0] - dt);
        u.heroSkillCooldowns[1] = Math.max(0, u.heroSkillCooldowns[1] - dt);
        u.heroSkillCooldowns[2] = Math.max(0, u.heroSkillCooldowns[2] - dt);
        u.heroSkillCooldowns[3] = Math.max(0, (u.heroSkillCooldowns[3] ?? 0) - dt);
      }

      // Tick Hero status buffs/debuffs (Orbs of Harmony, Solar Aegis 5s Invuln, Eclipse Curse, Solar Zenith +40%)
      if (u.regenOrbTimer && u.regenOrbTimer > 0 && u.hp > 0) {
        u.regenOrbTimer = Math.max(0, u.regenOrbTimer - dt);
        u.regenOrbTickTimer = (u.regenOrbTickTimer ?? 0.5) - dt;
        if (u.regenOrbTickTimer <= 0) {
          u.regenOrbTickTimer = 0.5;
          if (u.hp < u.maxHp) {
            u.hp = Math.min(u.maxHp, u.hp + 5.5);
          }
        }
      }
      if (u.invulnerableTimer && u.invulnerableTimer > 0) {
        u.invulnerableTimer = Math.max(0, u.invulnerableTimer - dt);
      }
      if (u.transcendenceTimer && u.transcendenceTimer > 0 && u.hp > 0) {
        u.transcendenceTimer = Math.max(0, u.transcendenceTimer - dt);
        const rad = 11.5;
        const radSq = rad * rad;
        this.ensureUnitSpatialHash();
        const dim = this.hashGridDim;
        const invCell = 1 / this.hashCellSize;
        const minCx = clamp(Math.floor((u.x - rad + MAP_HALF) * invCell), 0, dim - 1);
        const maxCx = clamp(Math.floor((u.x + rad + MAP_HALF) * invCell), 0, dim - 1);
        const minCz = clamp(Math.floor((u.z - rad + MAP_HALF) * invCell), 0, dim - 1);
        const maxCz = clamp(Math.floor((u.z + rad + MAP_HALF) * invCell), 0, dim - 1);
        for (let gz = minCz; gz <= maxCz; gz++) {
          const rowBase = gz * dim;
          for (let gx = minCx; gx <= maxCx; gx++) {
            for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
              const ally = this.units[idx]!;
              if (ally.team !== u.team || ally.hp <= 0 || ally.garrisonedInId !== null) continue;
              const dx = ally.x - u.x;
              const dz = ally.z - u.z;
              if (dx * dx + dz * dz <= radSq) {
                ally.invulnerableTimer = Math.max(ally.invulnerableTimer ?? 0, 0.3);
              }
            }
          }
        }
      }
      if (u.curseTimer && u.curseTimer > 0) {
        u.curseTimer = Math.max(0, u.curseTimer - dt);
      }
      if (u.solarBuffTimer && u.solarBuffTimer > 0) {
        u.solarBuffTimer = Math.max(0, u.solarBuffTimer - dt);
      }
      // Demon Copy burning Fire Aura (Onijutsu Ultimate 4): scorches & ignites nearby enemies!
      if (u.isDemonCopy && u.hp > 0 && u.garrisonedInId === null) {
        u.demonFireAuraTick = (u.demonFireAuraTick ?? 0.65) - dt;
        if (u.demonFireAuraTick <= 0) {
          u.demonFireAuraTick = 0.65;
          const auraR = 2.85;
          const auraRadSq = auraR * auraR;
          this.ensureUnitSpatialHash();
          const dim = this.hashGridDim;
          const invCell = 1 / this.hashCellSize;
          const minCx = clamp(Math.floor((u.x - auraR + MAP_HALF) * invCell), 0, dim - 1);
          const maxCx = clamp(Math.floor((u.x + auraR + MAP_HALF) * invCell), 0, dim - 1);
          const minCz = clamp(Math.floor((u.z - auraR + MAP_HALF) * invCell), 0, dim - 1);
          const maxCz = clamp(Math.floor((u.z + auraR + MAP_HALF) * invCell), 0, dim - 1);
          for (let gz = minCz; gz <= maxCz; gz++) {
            const rowBase = gz * dim;
            for (let gx = minCx; gx <= maxCx; gx++) {
              for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
                const enemy = this.units[idx]!;
                if (!this.areTeamsHostile(u.team, enemy.team) || enemy.hp <= 0 || enemy.garrisonedInId !== null) continue;
                if (enemy.fireImmune || enemy.isDemonCopy) continue;
                const dx = enemy.x - u.x;
                const dz = enemy.z - u.z;
                if (dx * dx + dz * dz <= auraRadSq) {
                  this.applyDamageToUnit(enemy, 6, 'spirit', u.team, 0.16, true);
                  if (enemy.hp > 0 && (enemy.invulnerableTimer ?? 0) <= 0) {
                    enemy.burnTimer = Math.max(enemy.burnTimer ?? 0, 2.5);
                  }
                }
              }
            }
          }
        }
      }

      // Shiro Celestial Flight timer [1] & Dragon Separation [4] timer
      if (u.flyingTimer && u.flyingTimer > 0 && u.kind !== 'kansai_dragon') {
        u.flyingTimer = Math.max(0, u.flyingTimer - dt);
        if (u.flyingTimer <= 0 && !this.nav.isWorldWalkable(u.x, u.z)) {
          // Land cleanly on the nearest walkable ground if flight ended over river, cliff, trees, or walls!
          const cell = this.map.worldToCell(u.x, u.z);
          const safe = this.nav.findNearestWalkableCell(cell.cx, cell.cz, 16);
          if (safe) {
            const w = this.map.cellToWorld(safe.cx, safe.cz);
            u.x = w.x;
            u.z = w.z;
            u.y = this.map.sampleHeight(w.x, w.z);
          }
        }
      }
      if (u.shiroDismountedTimer && u.shiroDismountedTimer > 0) {
        u.shiroDismountedTimer = Math.max(0, u.shiroDismountedTimer - dt);
        if (u.shiroDismountedTimer <= 0) {
          this.events.push({
            type: 'hero_dragon_reunite',
            team: u.team,
            pos: { x: u.x, y: u.y + 1.5, z: u.z },
            entityId: u.id,
          });
        }
      }

      // Temporary summoned warriors (Terracotta Horde & separate Dragon Kansai)
      if (u.summonTimer !== undefined && u.hp > 0) {
        u.summonTimer -= dt;
        if (u.summonTimer <= 0) {
          if (u.kind === 'kansai_dragon') {
            // Reunite Kansai seamlessly back under Shiro!
            const owner =
              u.dragonOwnerHeroId != null
                ? this.units.find((h) => h.id === u.dragonOwnerHeroId && h.hp > 0)
                : null;
            if (owner) {
              owner.shiroDismountedTimer = 0;
              this.events.push({
                type: 'hero_dragon_reunite',
                team: owner.team,
                pos: { x: owner.x, y: owner.y + 1.6, z: owner.z },
                entityId: owner.id,
              });
            }
            u.hp = 0;
            u.selected = false;
            u.deathTimer = DEATH_DESPAWN_SECONDS + 0.5; // Vanish immediately upon returning to Shiro
          } else {
            u.hp = 0;
            u.selected = false;
            this.cancelPendingAttack(u);
            u.deathTimer = Math.max(u.deathTimer, DEATH_DESPAWN_SECONDS - 0.65);
          }
        }
      }

      // Separate Dragon Kansai auto-hunts nearest enemies if idle (while still allowing player manual orders!)
      if (u.kind === 'kansai_dragon' && u.hp > 0 && u.order.kind === 'idle') {
        const nearEnemy = this.findNearestHostileUnit(u.x, u.z, u.team, 30, 0);
        if (nearEnemy) {
          u.order = { kind: 'attack_unit', targetId: nearEnemy.id };
          u.waypoints = [{ x: nearEnemy.x, z: nearEnemy.z }];
        } else {
          const nearBldg = this.findNearestHostileBuilding(u.x, u.z, u.team, 30);
          if (nearBldg) {
            u.order = { kind: 'attack_building', targetId: nearBldg.id };
            u.waypoints = [{ x: nearBldg.x, z: nearBldg.z }];
          }
        }
      }

      if (u.hp <= 0) {
        this.cancelPendingAttack(u);
        if (u.possessingTargetId != null) {
          const v = this.units.find((t) => t.id === u.possessingTargetId);
          if (v && v.beingPossessedById === u.id) {
            v.beingPossessedById = null;
          }
          u.possessingTargetId = null;
          u.possessProgress = undefined;
          u.possessStartPos = undefined;
        }
        if (u.beingPossessedById != null) {
          u.beingPossessedById = null;
        }
        u.gatherTool = null;
        u.animState = 'Death';
        u.vx = 0;
        u.vz = 0;
        u.knockVx = 0;
        u.knockVz = 0;
        u.stunTimer = 0;
        u.slowTimer = 0;
        u.burnTimer = 0;
        u.grappledByAnimalId = null;
        u.chargeTimer = 0;
        u.isCharged = false;
        u.deathTimer += dt;
        continue;
      }

      if (u.beingPossessedById != null) {
        const possessor = this.units.find(
          (p) => p.id === u.beingPossessedById && p.hp > 0 && p.possessingTargetId === u.id
        );
        if (!possessor) {
          u.beingPossessedById = null;
        }
      }

      if (u.garrisonedInId !== null) {
        continue;
      }

      // Tick yokai status timers: slow, spirit-fire burn DoT, and full stun / Kappa devour grapple
      if (u.slowTimer && u.slowTimer > 0) {
        u.slowTimer = Math.max(0, u.slowTimer - dt);
      }
      if (u.burnTimer && u.burnTimer > 0) {
        if (u.fireImmune || u.isDemonCopy || (u.invulnerableTimer ?? 0) > 0) {
          u.burnTimer = 0;
        } else {
          u.burnTimer = Math.max(0, u.burnTimer - dt);
          u.burnTickTimer = (u.burnTickTimer ?? 0.65) - dt;
          if (u.burnTickTimer <= 0) {
            u.burnTickTimer = 0.7;
            const oppTeam: TeamId =
              u.team === NEUTRAL_TEAM_PEASANTS ? NEUTRAL_TEAM_SHUMON : u.team === 0 ? 1 : 0;
            this.applyDamageToUnit(u, 5, 'spirit', oppTeam, 0.18, true);
            if (u.hp <= 0) {
              continue;
            }
          }
        }
      }
      if (u.stunTimer && u.stunTimer > 0) {
        u.stunTimer = Math.max(0, u.stunTimer - dt);
      }
      if (u.poisonTimer && u.poisonTimer > 0) {
        if ((u.invulnerableTimer ?? 0) > 0) {
          u.poisonTimer = 0;
        } else {
          u.poisonTimer = Math.max(0, u.poisonTimer - dt);
          u.poisonTickTimer = (u.poisonTickTimer ?? 0.5) - dt;
          if (u.poisonTickTimer <= 0) {
            u.poisonTickTimer = 1.0;
            const oppTeam: TeamId =
              u.team === NEUTRAL_TEAM_PEASANTS ? NEUTRAL_TEAM_SHUMON : u.team === 0 ? 1 : 0;
            const srcTeam = u.poisonSourceTeam ?? oppTeam;
            this.applyDamageToUnit(u, Math.max(1, Math.round(u.poisonDps ?? 7)), 'spirit', srcTeam, 0.16, false);
            this.events.push({
              type: 'demon_poison_tick',
              team: srcTeam,
              pos: { x: u.x, y: u.y + 0.85, z: u.z },
              entityId: u.id,
            });
            if (u.hp <= 0) {
              continue;
            }
          }
        }
      }
      if (u.hurtTimer && u.hurtTimer > 0) {
        u.hurtTimer = Math.max(0, u.hurtTimer - dt);
      }
      if (u.possessedByTeam !== undefined && u.hp > 0) {
        u.possessedTimer = (u.possessedTimer ?? 15.0) - dt;
        if (u.possessedTimer <= 0) {
          const spiritTeam = u.possessedByTeam;
          const spiritHp = Math.min(UNITS.demon_akuryo.hp, Math.max(85, u.possessedSpiritHp ?? UNITS.demon_akuryo.hp));
          const origTeam = u.possessedOriginalTeam ?? u.team;
          u.team = origTeam;
          u.possessedByTeam = undefined;
          u.possessedOriginalTeam = undefined;
          u.possessedSpiritHp = undefined;
          u.possessedTimer = undefined;
          u.selected = false;
          this.cancelPendingAttack(u);
          u.order = { kind: 'idle' };
          u.waypoints = [];
          const candX = clamp(u.x + 1.15, -MAP_HALF + 2, MAP_HALF - 2);
          const candZ = clamp(u.z + 0.55, -MAP_HALF + 2, MAP_HALF - 2);
          const canSpawnBeside = this.nav.isWorldWalkable(candX, candZ);
          const emerged = this.spawnUnitEntity(
            spiritTeam,
            'demon_akuryo',
            canSpawnBeside ? candX : u.x,
            canSpawnBeside ? candZ : u.z,
            u.rotation
          );
          emerged.hp = spiritHp;
          emerged.possessionUsed = true;
          emerged.stance = 'aggressive';
          this.recomputePopulation(spiritTeam);
          if (origTeam !== spiritTeam) {
            this.recomputePopulation(origTeam);
          }
          this.events.push({
            type: 'demon_possess_emerge',
            team: spiritTeam,
            pos: { x: emerged.x, y: emerged.y + 0.9, z: emerged.z },
            entityId: emerged.id,
          });
        }
      }
      if (u.grappledByAnimalId != null) {
        const grappler = this.animals.find(
          (a) => a.id === u.grappledByAnimalId && !a.dead && a.hp > 0 && a.grappleTargetId === u.id
        );
        if (!grappler) {
          u.grappledByAnimalId = null;
        }
      }

      // Physical knockback displacement & exponential decay
      const kvx = u.knockVx ?? 0;
      const kvz = u.knockVz ?? 0;
      if (Math.hypot(kvx, kvz) > 0.15) {
        const candX = clamp(u.x + kvx * dt, -MAP_HALF + 2, MAP_HALF - 2);
        const candZ = clamp(u.z + kvz * dt, -MAP_HALF + 2, MAP_HALF - 2);
        if (this.nav.isWorldWalkable(candX, candZ)) {
          u.x = candX;
          u.z = candZ;
        } else if (this.nav.isWorldWalkable(candX, u.z)) {
          u.x = candX;
        } else if (this.nav.isWorldWalkable(u.x, candZ)) {
          u.z = candZ;
        }
        const decay = Math.exp(-9.5 * dt);
        u.knockVx = kvx * decay;
        u.knockVz = kvz * decay;
        if (Math.hypot(u.knockVx, u.knockVz) < 0.15) {
          u.knockVx = 0;
          u.knockVz = 0;
        }
      } else if (kvx !== 0 || kvz !== 0) {
        u.knockVx = 0;
        u.knockVz = 0;
      }

      // Full Stun / Kappa Devour Lock: unit cannot move, attack, gather, or act!
      if ((u.stunTimer && u.stunTimer > 0) || u.grappledByAnimalId != null) {
        this.cancelPendingAttack(u);
        u.vx = 0;
        u.vz = 0;
        u.chargeTimer = 0;
        u.isCharged = false;
        u.animState = 'Idle';
        u.y = this.map.sampleHeight(u.x, u.z);
        continue;
      }

      // Ondeko Cursed Dance Trance: victim is frozen in place and dances helplessly!
      if ((u.danceTranceTimer ?? 0) > 0) {
        u.danceTranceTimer = Math.max(0, (u.danceTranceTimer ?? 0) - dt);
        if (u.danceTranceTimer <= 0) {
          u.danceDrainedById = undefined;
        } else {
          this.cancelPendingAttack(u);
          u.vx = 0;
          u.vz = 0;
          u.chargeTimer = 0;
          u.isCharged = false;
          u.animState = 'Idle';
          u.y = this.map.sampleHeight(u.x, u.z);
          continue;
        }
      }

      // Cinematic Rising-From-The-Ground Lifecycle (Terracotta Horde [2] AND Demonic Legion [4]!):
      if ((u.emergeTimer ?? 0) > 0) {
        u.emergeTimer = Math.max(0, (u.emergeTimer ?? 0) - dt);
        u.vx = 0;
        u.vz = 0;
        u.animState = u.kind === 'terracotta_warrior' ? 'Emerge' : 'Walk';
        u.y = this.map.sampleHeight(u.x, u.z);
        if (u.emergeTimer <= 0 && (u.awakenDelay ?? 0) <= 0) {
          // Demon Legion copies immediately charge into battle right after clawing out of the ground!
          const nearEnemy = this.findNearestHostileUnit(u.x, u.z, u.team, 28, 0);
          const marchX = nearEnemy ? nearEnemy.x : clamp(u.x + Math.sin(u.rotation) * 11, -MAP_HALF + 4, MAP_HALF - 4);
          const marchZ = nearEnemy ? nearEnemy.z : clamp(u.z + Math.cos(u.rotation) * 11, -MAP_HALF + 4, MAP_HALF - 4);
          this.issueMove([u.id], marchX, marchZ, true);
        }
        continue;
      }
      if ((u.awakenDelay ?? 0) > 0) {
        u.awakenDelay = Math.max(0, (u.awakenDelay ?? 0) - dt);
        u.vx = 0;
        u.vz = 0;
        u.animState = 'Statue';
        u.y = this.map.sampleHeight(u.x, u.z);
        if (u.awakenDelay <= 0) {
          u.eyesAwakened = true;
          u.awakenTimer = 0.50;
          u.animState = 'Awaken';
          this.events.push({
            type: 'terracotta_eye_ignite',
            team: u.team,
            pos: { x: u.x, y: u.y + 1.72, z: u.z },
            entityId: u.id,
          });
        }
        continue;
      }
      if ((u.awakenTimer ?? 0) > 0) {
        u.awakenTimer = Math.max(0, (u.awakenTimer ?? 0) - dt);
        u.vx = 0;
        u.vz = 0;
        u.animState = 'Awaken';
        u.y = this.map.sampleHeight(u.x, u.z);
        if (u.awakenTimer <= 0) {
          const nearEnemy = this.findNearestHostileUnit(u.x, u.z, u.team, 26, 0);
          const marchX = nearEnemy ? nearEnemy.x : clamp(u.x + Math.sin(u.rotation) * 11, -MAP_HALF + 4, MAP_HALF - 4);
          const marchZ = nearEnemy ? nearEnemy.z : clamp(u.z + Math.cos(u.rotation) * 11, -MAP_HALF + 4, MAP_HALF - 4);
          this.issueMove([u.id], marchX, marchZ, true);
        }
        continue;
      }

      // Delayed Terracotta Ground-Pound Impact Trigger (fires on exact Kanabo impact frame!)
      if (u.pendingSummonTimer && u.pendingSummonTimer > 0) {
        u.pendingSummonTimer = Math.max(0, u.pendingSummonTimer - dt);
        if (u.pendingSummonTimer <= 0) {
          u.pendingSummonTimer = 0;
          const lvl = u.heroLevel ?? 1;
          const count = 10;
          const fwdX = Math.sin(u.rotation);
          const fwdZ = Math.cos(u.rotation);
          const rightX = Math.cos(u.rotation);
          const rightZ = -Math.sin(u.rotation);
          const spawnCoords: string[] = [];
          for (let ti = 0; ti < count; ti++) {
            const rank = ti < 5 ? 0 : 1; // 2 disciplined Qin phalanx ranks (front 5, rear 5)
            const col = (ti % 5) - 2;    // -2, -1, 0, +1, +2
            const forwardDist = rank === 0 ? 3.55 : 2.15;
            const lateralDist = col * 1.28 + (rank === 1 ? 0.32 : 0);
            const sx = clamp(u.x + fwdX * forwardDist + rightX * lateralDist, -MAP_HALF + 3, MAP_HALF - 3);
            const sz = clamp(u.z + fwdZ * forwardDist + rightZ * lateralDist, -MAP_HALF + 3, MAP_HALF - 3);
            const w = this.spawnUnitEntity(u.team, 'terracotta_warrior', sx, sz, u.rotation);
            w.summonTimer = 32.0;
            w.summonMaxTimer = 32.0;
            const riseDur = 1.15 + (ti % 5) * 0.08;
            w.emergeTimer = riseDur;
            w.emergeMaxTimer = riseDur;
            w.awakenDelay = 0.24 + ti * 0.145; // Sequential eye-ignition wave across all 10 statues!
            w.awakenTimer = 0;
            w.eyesAwakened = false;
            w.animState = 'Emerge';
            const lvlHpBonus = (lvl - 1) * 7;
            w.maxHp += lvlHpBonus;
            w.hp = w.maxHp;
            spawnCoords.push(`${sx.toFixed(1)},${sz.toFixed(1)}`);
          }
          this.events.push({
            type: 'hero_terracotta_horde',
            team: u.team,
            pos: { x: u.x, y: u.y + 0.6, z: u.z },
            entityId: u.id,
            detail: spawnCoords.join(';'),
          });
        }
      }

      // Helpless enemy currently being lifted into Demon Onijutsu's jaws!
      if (u.devouredByHeroId != null) {
        const eater = this.units.find(
          (h) => h.id === u.devouredByHeroId && h.hp > 0 && h.devourVictimId === u.id
        );
        if (!eater) {
          u.devouredByHeroId = null;
          u.devourDismounted = false;
        } else {
          u.vx = 0;
          u.vz = 0;
          u.animState = 'Idle';
          continue;
        }
      }

      // Active Hero Devour Grab -> Hoist -> Chomp Progression on Demon Onijutsu
      if (u.devourVictimId != null) {
        const nextProg = Math.min(1.0, (u.devourProgress ?? 0) + dt / 1.28);
        u.devourProgress = nextProg;
        const victim = this.units.find((v) => v.id === u.devourVictimId);
        if (!victim || victim.hp <= 0) {
          if (nextProg >= 1.0) {
            u.devourVictimId = null;
            u.devourProgress = 0;
            u.devourChomped = false;
          }
        } else if (nextProg >= 0.72 && !u.devourChomped) {
          // EXACT CHOMP FRAME: swallow victim inside Demon Onijutsu's jaws & heal!
          u.devourChomped = true;
          const healAmount = Math.round(90 + victim.maxHp * 0.25);
          u.hp = Math.min(u.maxHp, u.hp + healAmount);
          const mx = u.x + Math.sin(u.rotation) * 0.55;
          const mz = u.z + Math.cos(u.rotation) * 0.55;
          const my = u.y + 2.55;
          victim.devouredByHeroId = null;
          victim.invulnerableTimer = 0;
          this.applyDamageToUnit(victim, victim.hp + 9999, 'spirit', u.team, 0.25);
          // Immediately despawn swallowed victim so no corpse falls back out of Onijutsu's mouth!
          victim.deathTimer = DEATH_DESPAWN_SECONDS + 0.5;
          this.grantHeroXpNear(u.team, u.x, u.z, 22);
          this.events.push({
            type: 'hero_devour',
            team: u.team,
            pos: { x: mx, y: my, z: mz },
            entityId: u.id,
            detail: `+${healAmount}`,
          });
        }
        if (nextProg >= 1.0) {
          u.devourVictimId = null;
          u.devourProgress = 0;
          u.devourChomped = false;
        }
      }

      // Active Shadow Fiend (demon_akuryo) 0.72s Cinematic Possession Dive
      if (u.possessingTargetId != null) {
        const target = this.units.find(
          (v) =>
            v.id === u.possessingTargetId &&
            v.hp > 0 &&
            v.garrisonedInId === null &&
            v.devouredByHeroId == null
        );
        if (!target || this.sunmoPeaceTimer > 0) {
          if (target && target.beingPossessedById === u.id) {
            target.beingPossessedById = null;
          }
          u.possessingTargetId = null;
          u.possessProgress = undefined;
          u.possessStartPos = undefined;
          u.order = { kind: 'idle' };
          u.animState = 'Idle';
        } else {
          const nextProg = Math.min(1.0, (u.possessProgress ?? 0) + dt / 0.72);
          u.possessProgress = nextProg;
          u.vx = 0;
          u.vz = 0;
          u.waypoints = [];
          this.cancelPendingAttack(u);
          u.animState = 'Attack';
          const startPos = u.possessStartPos ?? { x: u.x, z: u.z };
          const dx = target.x - u.x;
          const dz = target.z - u.z;
          if (Math.hypot(dx, dz) > 0.05) {
            u.rotation = Math.atan2(dx, dz);
          }
          target.stunTimer = Math.max(target.stunTimer ?? 0, 0.12);
          target.beingPossessedById = u.id;

          if (nextProg >= 0.28) {
            const diveT = clamp((nextProg - 0.28) / 0.72, 0, 1);
            const easeInCubic = diveT * diveT * diveT;
            u.x = startPos.x + (target.x - startPos.x) * easeInCubic;
            u.z = startPos.z + (target.z - startPos.z) * easeInCubic;
          }
          u.y = this.map.sampleHeight(u.x, u.z);

          if (nextProg >= 1.0) {
            target.beingPossessedById = null;
            target.stunTimer = 0;
            u.possessingTargetId = null;
            u.possessProgress = undefined;
            u.possessStartPos = undefined;

            const origTeam = target.team;
            const spiritTeam = u.team;
            const spiritHp = Math.max(85, u.hp);
            target.possessedOriginalTeam = origTeam;
            target.possessedByTeam = spiritTeam;
            target.possessedSpiritHp = spiritHp;
            target.possessedTimer = 15.0;
            target.team = spiritTeam;
            target.selected = false;
            this.cancelPendingAttack(target);

            let nearestFormerAlly: UnitEntity | null = null;
            let nearestAllyDist = Infinity;
            for (let ai = 0; ai < this.units.length; ai++) {
              const ally = this.units[ai]!;
              if (ally.id === target.id || ally.team !== origTeam || ally.hp <= 0 || ally.garrisonedInId !== null) {
                continue;
              }
              const ad = Math.hypot(ally.x - target.x, ally.z - target.z);
              if (ad < nearestAllyDist) {
                nearestAllyDist = ad;
                nearestFormerAlly = ally;
              }
            }
            target.stance = 'aggressive';
            if (nearestFormerAlly) {
              target.order = {
                kind: 'attack_unit',
                targetId: nearestFormerAlly.id,
                targetPos: { x: nearestFormerAlly.x, z: nearestFormerAlly.z },
              };
              target.waypoints = this.findUnitPath(target, nearestFormerAlly.x, nearestFormerAlly.z);
            } else {
              target.order = { kind: 'idle' };
              target.waypoints = [];
            }

            this.cancelPendingAttack(u);
            u.hp = 0;
            u.selected = false;
            u.vx = 0;
            u.vz = 0;
            u.order = { kind: 'idle' };
            u.deathTimer = DEATH_DESPAWN_SECONDS + 1;
            this.recomputePopulation(origTeam);
            this.recomputePopulation(spiritTeam);

            this.events.push({
              type: 'demon_possess',
              team: spiritTeam,
              pos: { x: target.x, y: target.y + 0.9, z: target.z },
              entityId: target.id,
            });
          }
          continue;
        }
      }

      // Active Hero Skill Cast Animation Lock (CastSlam / CastSummon / CastDevour)
      if (u.heroCastAnimTimer && u.heroCastAnimTimer > 0 && u.heroCastAnimState) {
        u.heroCastAnimTimer = Math.max(0, u.heroCastAnimTimer - dt);
        u.vx = 0;
        u.vz = 0;
        u.animState = u.heroCastAnimState;
        u.y = this.map.sampleHeight(u.x, u.z);
        if (u.heroCastAnimTimer <= 0) {
          u.heroCastAnimState = null;
          u.animState = 'Idle';
        }
        continue;
      }

      // Pending Devour chase check: execute bite as soon as Demon Onijutsu closes in!
      if (u.kind === 'hero_onijutsu' && u.devourTargetUnitId != null) {
        const victim = this.units.find(
          (v) =>
            v.id === u.devourTargetUnitId &&
            v.hp > 0 &&
            v.garrisonedInId === null &&
            v.kind !== 'daimyo' &&
            !UNITS[v.kind].isAltarHero
        );
        if (!victim) {
          u.devourTargetUnitId = null;
        } else {
          const dVic = Math.hypot(victim.x - u.x, victim.z - u.z);
          if (dVic <= 3.6 + victim.radius) {
            this.executeHeroDevour(u, victim);
            continue;
          }
        }
      }

      const stats = UNITS[u.kind];
      const uPlayer = this.players[u.team];
      const uMods = CIVS[uPlayer.civ].modifiers;
      let regenRate = stats.regenPerSec ?? 0;
      if (
        uMods.samuraiMonkRegen > 0 &&
        (u.kind === 'samurai' || u.kind === 'sohei' || u.kind === 'uesugi_yamabushi')
      ) {
        regenRate += uMods.samuraiMonkRegen;
      }
      if (stats.isAltarHero && u.heroLevel && u.heroLevel > 1) {
        regenRate += (u.heroLevel - 1) * 0.55;
      }
      if (stats.isAltarHero) {
        for (const tid of uPlayer.researchedTechs) {
          const hb = TECHS[tid]?.effects.heroRegenBonus;
          if (hb) regenRate += hb;
        }
      }
      if (regenRate > 0 && u.hp < u.maxHp) {
        u.hp = Math.min(u.maxHp, u.hp + regenRate * dt);
      }
      if (stats.isAltarHero && u.heroMaxMana && (u.heroMana ?? 0) < u.heroMaxMana) {
        const manaRegen = 2.4 + ((u.heroLevel ?? 1) - 1) * 0.35;
        u.heroMana = Math.min(u.heroMaxMana, (u.heroMana ?? 0) + manaRegen * dt);
      }

      // Sohei & Uesugi Yamabushi passive healing aura + Ofuda heal pulse for nearby wounded allies
      if ((u.kind === 'sohei' || u.kind === 'uesugi_yamabushi') && stats.healRadius && stats.healRate) {
        const player = this.players[u.team];
        const techMult = player.researchedTechs.includes('shinto_blessing')
          ? (TECHS.shinto_blessing.effects.shrineHealMultiplier ?? 1.5)
          : 1.0;
        const healAmount = stats.healRate * techMult * dt;
        const hRad = stats.healRadius;
        const rSq = hRad * hRad;
        let healedAny = false;
        this.ensureUnitSpatialHash();
        const dim = this.hashGridDim;
        const invCell = 1 / this.hashCellSize;
        const minCx = clamp(Math.floor((u.x - hRad + MAP_HALF) * invCell), 0, dim - 1);
        const maxCx = clamp(Math.floor((u.x + hRad + MAP_HALF) * invCell), 0, dim - 1);
        const minCz = clamp(Math.floor((u.z - hRad + MAP_HALF) * invCell), 0, dim - 1);
        const maxCz = clamp(Math.floor((u.z + hRad + MAP_HALF) * invCell), 0, dim - 1);
        for (let gz = minCz; gz <= maxCz; gz++) {
          const rowBase = gz * dim;
          for (let gx = minCx; gx <= maxCx; gx++) {
            for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
              const ally = this.units[idx]!;
              if (
                ally.team !== u.team ||
                ally.id === u.id ||
                ally.hp <= 0 ||
                ally.hp >= ally.maxHp ||
                ally.garrisonedInId !== null
              ) {
                continue;
              }
              const dx = ally.x - u.x;
              const dz = ally.z - u.z;
              if (dx * dx + dz * dz <= rSq) {
                ally.hp = Math.min(ally.maxHp, ally.hp + healAmount);
                healedAny = true;
              }
            }
          }
        }
        if (healedAny && (u.warCryCooldown ?? 0) <= 0) {
          u.warCryCooldown = 4.2;
          this.events.push({
            type: 'heal_pulse',
            team: u.team,
            pos: { x: u.x, y: u.y + 1.2, z: u.z },
            entityId: u.id,
          });
        }
      }

      // Shinobi & Iga Jonin Smoke-Bomb Shadow Dash when engaging an enemy between 3.2m and 7.5m away
      if ((u.kind === 'shinobi' || u.kind === 'iga_jonin') && (u.smokeDashCooldown ?? 0) <= 0) {
        let dashTarget: UnitEntity | null = null;
        if (u.order.kind === 'attack_unit' && u.order.targetId !== undefined) {
          dashTarget =
            this.units.find(
              (t) =>
                t.id === u.order.targetId &&
                this.areTeamsHostile(u.team, t.team) &&
                t.hp > 0 &&
                t.garrisonedInId === null
            ) ?? null;
        } else if (u.order.kind === 'attack_move' || u.order.kind === 'patrol' || u.order.kind === 'idle') {
          dashTarget = this.findNearestHostileUnit(u.x, u.z, u.team, 7.5, 0);
        }
        if (dashTarget) {
          const d = Math.hypot(dashTarget.x - u.x, dashTarget.z - u.z);
          if (d >= 3.0 && d <= 7.5) {
            const baseCd = u.kind === 'iga_jonin' ? 6.5 : 8.5;
            u.smokeDashCooldown = uPlayer.civ === 'iga' ? baseCd * 0.65 : baseCd;
            u.buffTimer = Math.max(u.buffTimer ?? 0, u.kind === 'iga_jonin' ? 2.4 : 1.8);
            this.events.push({
              type: 'smoke_dash',
              team: u.team,
              pos: { x: u.x, y: u.y + 0.8, z: u.z },
              entityId: u.id,
            });
          }
        }
      }

      // Daimyo Bushido Battle Cry when fighting or enemy within 9m
      if (u.kind === 'daimyo' && (u.warCryCooldown ?? 0) <= 0) {
        const inCombat =
          u.order.kind === 'attack_unit' ||
          u.order.kind === 'attack_building' ||
          u.pendingAttackTimer !== undefined ||
          this.findNearestHostileUnit(u.x, u.z, u.team, 9.0, 0) !== null;
        if (inCombat) {
          u.warCryCooldown = 6.5;
          const auraR = 10.0;
          const auraSq = auraR * auraR;
          this.ensureUnitSpatialHash();
          const dim = this.hashGridDim;
          const invCell = 1 / this.hashCellSize;
          const minCx = clamp(Math.floor((u.x - auraR + MAP_HALF) * invCell), 0, dim - 1);
          const maxCx = clamp(Math.floor((u.x + auraR + MAP_HALF) * invCell), 0, dim - 1);
          const minCz = clamp(Math.floor((u.z - auraR + MAP_HALF) * invCell), 0, dim - 1);
          const maxCz = clamp(Math.floor((u.z + auraR + MAP_HALF) * invCell), 0, dim - 1);
          for (let gz = minCz; gz <= maxCz; gz++) {
            const rowBase = gz * dim;
            for (let gx = minCx; gx <= maxCx; gx++) {
              for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
                const ally = this.units[idx]!;
                if (ally.team !== u.team || ally.hp <= 0 || ally.garrisonedInId !== null) continue;
                const dx = ally.x - u.x;
                const dz = ally.z - u.z;
                if (dx * dx + dz * dz <= auraSq) {
                  ally.buffTimer = Math.max(ally.buffTimer ?? 0, 3.2);
                }
              }
            }
          }
          this.events.push({
            type: 'war_cry',
            team: u.team,
            pos: { x: u.x, y: u.y + 1.2, z: u.z },
            entityId: u.id,
          });
        }
      }

      // Demon Barracks Unique Demon Mechanics: Jorogumo morph/eat, Ondeko dance-drain/spin, Suuiba backline leap!
      if (u.kind === 'demon_jorogumo') {
        this.updateJorogumoState(u, dt);
        if ((u.jorogumoEatTimer ?? 0) > 0) {
          this.cancelPendingAttack(u);
          u.vx = 0;
          u.vz = 0;
          u.animState = 'Eat';
          u.y = this.map.sampleHeight(u.x, u.z);
          continue;
        }
      } else if (u.kind === 'demon_ondeko') {
        this.updateOndekoState(u, dt);
      } else if (u.kind === 'demon_suuiba') {
        if (this.updateSuuibaLeap(u, dt)) {
          continue;
        }
      }

      u.attackCooldown = Math.max(0, u.attackCooldown - dt);

      if (u.pendingAttackTimer !== undefined) {
        u.pendingAttackTimer -= dt;
        if (u.pendingAttackTimer <= 0) {
          u.pendingAttackTimer = undefined;
          this.resolvePendingUnitAttack(u);
        }
      }

      if (u.kind === 'villager' && this.tryVillagerFleeThreat(u, dt)) {
        u.y = this.map.sampleHeight(u.x, u.z);
        continue;
      }

      switch (u.order.kind) {
        case 'idle':
          this.tickUnitIdle(u, dt);
          break;
        case 'move':
          this.tickUnitMove(u, dt, false);
          break;
        case 'attack_move':
          this.tickUnitMove(u, dt, true);
          break;
        case 'patrol':
          this.tickUnitPatrol(u, dt);
          break;
        case 'gather':
          this.tickUnitGather(u, dt);
          break;
        case 'return_resource':
          this.tickUnitReturnResource(u, dt);
          break;
        case 'build':
        case 'repair':
          this.tickUnitBuildOrRepair(u, dt);
          break;
        case 'attack_unit':
          this.tickUnitAttackUnit(u, dt);
          break;
        case 'attack_building':
          this.tickUnitAttackBuilding(u, dt);
          break;
        case 'attack_animal':
          this.tickUnitAttackAnimal(u, dt);
          break;
        case 'garrison':
          this.tickUnitGarrison(u, dt);
          break;
      }

      u.y = this.map.sampleHeight(u.x, u.z);
    }

    // Solid building push-out (circular) + solid OBB push-out against walls & enemy/locked gates
    const solidBuildings: BuildingEntity[] = [];
    const wallOrGateList: BuildingEntity[] = [];
    for (let bi = 0; bi < this.buildings.length; bi++) {
      const b = this.buildings[bi]!;
      if (b.hp <= 0) continue;
      if (b.kind === 'wall' || b.kind === 'gate') {
        wallOrGateList.push(b);
      } else if (!BUILDINGS[b.kind].isFarm) {
        solidBuildings.push(b);
      }
    }

    if (solidBuildings.length > 0 || wallOrGateList.length > 0) {
      for (let i = 0; i < this.units.length; i++) {
        const u = this.units[i]!;
        if (u.hp <= 0 || u.garrisonedInId !== null) continue;
        if (
          this.isUnitFlying(u) ||
          (u.suuibaLeapTimer ?? 0) > 0 ||
          u.devouredByHeroId != null
        ) {
          continue;
        }
        let pushed = false;

        for (let pass = 0; pass < 2; pass++) {
          let passPushed = false;
          for (let bi = 0; bi < solidBuildings.length; bi++) {
            const b = solidBuildings[bi]!;
            const minDist = b.radius + u.radius;
            const dx = u.x - b.x;
            const dz = u.z - b.z;
            if (Math.abs(dx) >= minDist || Math.abs(dz) >= minDist) continue;
            const dist = Math.hypot(dx, dz);
            if (dist < minDist) {
              const targetDist = minDist + 0.12;
              let nx: number;
              let nz: number;
              if (dist < 0.01) {
                const ang = u.id * 1.618;
                nx = Math.cos(ang);
                nz = Math.sin(ang);
              } else {
                nx = dx / dist;
                nz = dz / dist;
              }
              u.x = clamp(b.x + nx * targetDist, -MAP_HALF + 2, MAP_HALF - 2);
              u.z = clamp(b.z + nz * targetDist, -MAP_HALF + 2, MAP_HALF - 2);
              pushed = true;
              passPushed = true;
            }
          }
          if (!passPushed) break;
        }

        for (let wi = 0; wi < wallOrGateList.length; wi++) {
          const b = wallOrGateList[wi]!;
          if (b.kind === 'gate' && b.team === u.team && !b.gateLocked) continue;

          const dirX = Math.cos(b.rotation);
          const dirZ = -Math.sin(b.rotation);
          const perpX = -dirZ;
          const perpZ = dirX;
          const halfLen = b.kind === 'gate' ? 2.35 : 1.85;
          const halfThick = 0.85 + u.radius;

          const rx = u.x - b.x;
          const rz = u.z - b.z;
          const along = rx * dirX + rz * dirZ;
          const across = rx * perpX + rz * perpZ;

          if (Math.abs(along) < halfLen && Math.abs(across) < halfThick) {
            const penAlong = halfLen - Math.abs(along);
            const penAcross = halfThick - Math.abs(across);
            if (penAcross <= penAlong) {
              const sign = across >= 0 ? 1 : -1;
              const push = penAcross + 0.02;
              u.x += perpX * sign * push;
              u.z += perpZ * sign * push;
            } else {
              const sign = along >= 0 ? 1 : -1;
              const push = penAlong + 0.02;
              u.x += dirX * sign * push;
              u.z += dirZ * sign * push;
            }
            u.x = clamp(u.x, -MAP_HALF + 2, MAP_HALF - 2);
            u.z = clamp(u.z, -MAP_HALF + 2, MAP_HALF - 2);
            pushed = true;

            if (
              u.order.kind === 'attack_move' &&
              b.team !== u.team &&
              this.areTeamsHostile(u.team, b.team) &&
              this.sunmoPeaceTimer <= 0 &&
              UNITS[u.kind].attack > 0 &&
              u.kind !== 'villager' &&
              u.kind !== 'peaceful_peasant'
            ) {
              u.order = { kind: 'attack_building', targetId: b.id, targetPos: { x: b.x, z: b.z } };
              u.waypoints = [];
            }
          }
        }
        if (pushed) {
          u.y = this.map.sampleHeight(u.x, u.z);
        }
      }
    }

    // Anti-stuck guard for peaceful_peasant: cancel stuck move order after <0.25m progress over 1.5s and pick a fresh clear yard waypoint
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i]!;
      if (
        u.kind !== 'peaceful_peasant' ||
        u.hp <= 0 ||
        u.garrisonedInId !== null ||
        u.order.kind !== 'move' ||
        (u.stunTimer ?? 0) > 0 ||
        (u.danceTranceTimer ?? 0) > 0 ||
        u.devouredByHeroId != null
      ) {
        this.peasantStuckMap.delete(u.id);
        continue;
      }
      const tracker = this.peasantStuckMap.get(u.id);
      if (!tracker) {
        this.peasantStuckMap.set(u.id, { x: u.x, z: u.z, timer: 0 });
        continue;
      }
      if (Math.hypot(u.x - tracker.x, u.z - tracker.z) >= 0.25) {
        tracker.x = u.x;
        tracker.z = u.z;
        tracker.timer = 0;
      } else {
        tracker.timer += dt;
        if (tracker.timer >= 1.5) {
          this.peasantStuckMap.delete(u.id);
          u.order = { kind: 'idle' };
          u.waypoints = [];
          u.vx = 0;
          u.vz = 0;
          u.gatherTool = null;
          u.animState = 'Idle';
          if ((u.hurtTimer ?? 0) > 0) {
            const home = u.homePos ?? { x: u.x, z: u.z };
            this.fleePeacefulPeasant(u, home.x, home.z);
          } else {
            this.assignPeacefulPeasantYardWaypoint(u);
          }
        }
      }
    }
  }

  private updateJorogumoState(u: UnitEntity, dt: number): void {
    if ((u.jorogumoMorphTimer ?? 0) > 0) {
      u.jorogumoMorphTimer = Math.max(0, (u.jorogumoMorphTimer ?? 0) - dt);
    }
    if ((u.jorogumoEatTimer ?? 0) > 0) {
      u.jorogumoEatTimer = Math.max(0, (u.jorogumoEatTimer ?? 0) - dt);
      u.jorogumoMutated = true;
      u.hp = Math.min(u.maxHp, u.hp + 28 * dt);
      u.jorogumoEatVfxTick = (u.jorogumoEatVfxTick ?? 0.55) - dt;
      if (u.jorogumoEatVfxTick <= 0) {
        u.jorogumoEatVfxTick = 0.55;
        this.events.push({
          type: 'demon_jorogumo_eat',
          team: u.team,
          pos: { x: u.x, y: u.y + 0.6, z: u.z },
          entityId: u.id,
          detail: 'tick',
        });
      }
      return;
    }
    if ((u.jorogumoCombatCooldown ?? 0) > 0) {
      u.jorogumoCombatCooldown = Math.max(0, (u.jorogumoCombatCooldown ?? 0) - dt);
    }

    let enemyNear =
      this.findNearestHostileUnit(u.x, u.z, u.team, 9.8, 0, false) !== null ||
      this.findNearestHostileBuilding(u.x, u.z, u.team, 9.8) !== null;
    if (!enemyNear && u.order.kind === 'attack_unit' && u.order.targetId !== undefined) {
      const t = this.units.find((x) => x.id === u.order.targetId && x.hp > 0);
      if (t && !this.isAirborneUnit(t) && Math.hypot(t.x - u.x, t.z - u.z) <= 10.5) enemyNear = true;
    } else if (!enemyNear && u.order.kind === 'attack_building' && u.order.targetId !== undefined) {
      const b = this.buildings.find((x) => x.id === u.order.targetId && x.hp > 0);
      if (b && Math.hypot(b.x - u.x, b.z - u.z) <= 10.5) enemyNear = true;
    }

    if (enemyNear) {
      u.jorogumoCombatCooldown = 6.0;
      if (!u.jorogumoMutated) {
        u.jorogumoMutated = true;
        u.jorogumoMorphTimer = 0.72;
        this.events.push({
          type: 'demon_jorogumo_morph',
          team: u.team,
          pos: { x: u.x, y: u.y + 0.8, z: u.z },
          entityId: u.id,
        });
      }
    } else if ((u.jorogumoCombatCooldown ?? 0) <= 0) {
      u.jorogumoMutated = false;
    }
  }

  private updateOndekoState(u: UnitEntity, dt: number): void {
    const oniScore = Math.max(0, -(this.players[u.team]?.alignment ?? 0));
    const oniDamageMult = oniScore >= 400 ? 1.35 : oniScore >= 200 ? 1.15 : 1.0;

    // 1. Validate existing dancing victims (release if dead, garrisoned, or >8.5m away)
    const activeDancers: UnitEntity[] = [];
    for (let i = 0; i < this.units.length; i++) {
      const v = this.units[i]!;
      if (v.danceDrainedById !== u.id) continue;
      if (v.hp <= 0 || v.garrisonedInId !== null || Math.hypot(v.x - u.x, v.z - u.z) > 8.5) {
        v.danceDrainedById = undefined;
        v.danceTranceTimer = 0;
      } else {
        activeDancers.push(v);
      }
    }

    // 2. Auto-grab up to 3 hostile enemy units within 7.4m (unless manually fleeing)
    if (activeDancers.length < 3 && u.order.kind !== 'move' && this.sunmoPeaceTimer <= 0) {
      const candidates: Array<{ unit: UnitEntity; dist: number }> = [];
      for (let i = 0; i < this.units.length; i++) {
        const v = this.units[i]!;
        if (
          v.hp <= 0 ||
          v.garrisonedInId !== null ||
          !this.areTeamsHostile(u.team, v.team) ||
          v.team === NEUTRAL_TEAM_EDOIA ||
          v.team === NEUTRAL_TEAM_QUEST ||
          v.team === NEUTRAL_TEAM_PEASANTS ||
          v.kind === 'quest_wife' ||
          v.kind === 'kansai_dragon' ||
          v.kind === 'daimyo' ||
          UNITS[v.kind].isAltarHero ||
          this.isAirborneUnit(v) ||
          v.devouredByHeroId != null ||
          (v.invulnerableTimer ?? 0) > 0 ||
          (v.stealthTimer ?? 0) > 0 ||
          (v.danceDrainedById !== undefined && v.danceDrainedById !== u.id) ||
          v.danceDrainedById === u.id
        ) {
          continue;
        }
        const d = Math.hypot(v.x - u.x, v.z - u.z);
        if (d <= 7.4) {
          candidates.push({ unit: v, dist: d });
        }
      }
      candidates.sort((a, b) => a.dist - b.dist);
      for (let k = 0; k < candidates.length && activeDancers.length < 3; k++) {
        const picked = candidates[k]!.unit;
        picked.danceDrainedById = u.id;
        picked.danceTranceTimer = 0.6;
        activeDancers.push(picked);
      }
    }

    // 3. Refresh trance & drain souls on 0.25s cadence (12 * oniDamageMult DPS, 40% healed back to Ondeko)
    for (let k = 0; k < activeDancers.length; k++) {
      const v = activeDancers[k]!;
      v.danceTranceTimer = 0.6;
      v.danceDrainedById = u.id;
    }
    if (activeDancers.length > 0) {
      u.ondekoDrainTick = (u.ondekoDrainTick ?? 0.25) - dt;
      if (u.ondekoDrainTick <= 0) {
        u.ondekoDrainTick = 0.25;
        const drainDmg = Math.max(1, Math.round(12 * 0.25 * oniDamageMult));
        let totalDrained = 0;
        for (let k = 0; k < activeDancers.length; k++) {
          const v = activeDancers[k]!;
          if (v.hp <= 0) continue;
          const prevHp = v.hp;
          this.applyDamageToUnit(v, drainDmg, 'spirit', u.team, 0.14, false);
          totalDrained += Math.max(0, prevHp - v.hp);
        }
        if (totalDrained > 0 && u.hp > 0) {
          u.hp = Math.min(u.maxHp, u.hp + totalDrained * 0.4);
        }
      }
      u.ondekoDanceVfxTick = (u.ondekoDanceVfxTick ?? 0.45) - dt;
      if (u.ondekoDanceVfxTick <= 0) {
        u.ondekoDanceVfxTick = 0.45;
        for (let k = 0; k < activeDancers.length; k++) {
          const v = activeDancers[k]!;
          if (v.hp <= 0) continue;
          this.events.push({
            type: 'demon_ondeko_dance',
            team: u.team,
            pos: { x: v.x, y: v.y + 0.9, z: v.z },
            entityId: u.id,
            detail: `${u.x.toFixed(2)},${(u.y + 1.25).toFixed(2)},${u.z.toFixed(2)}`,
          });
        }
      }
    }

    // 4. Parallel Spinning Weak AoE Strike while draining OR near enemies (<= 3.2m)
    const hasCloseEnemy =
      this.sunmoPeaceTimer <= 0 &&
      this.units.some(
        (v) =>
          v.hp > 0 &&
          v.garrisonedInId === null &&
          this.areTeamsHostile(u.team, v.team) &&
          v.team !== NEUTRAL_TEAM_EDOIA &&
          v.team !== NEUTRAL_TEAM_PEASANTS &&
          Math.hypot(v.x - u.x, v.z - u.z) <= 3.2
      );
    if (activeDancers.length > 0 || hasCloseEnemy) {
      u.ondekoSpinning = true;
      u.ondekoSpinTick = (u.ondekoSpinTick ?? 0.25) - dt;
      if (u.ondekoSpinTick <= 0) {
        u.ondekoSpinTick = 0.85;
        const spinDmg = Math.max(1, Math.round(8 * oniDamageMult));
        if (this.sunmoPeaceTimer <= 0) {
          const spinR = 3.6;
          this.ensureUnitSpatialHash();
          const dim = this.hashGridDim;
          const invCell = 1 / this.hashCellSize;
          const minCx = clamp(Math.floor((u.x - spinR + MAP_HALF) * invCell), 0, dim - 1);
          const maxCx = clamp(Math.floor((u.x + spinR + MAP_HALF) * invCell), 0, dim - 1);
          const minCz = clamp(Math.floor((u.z - spinR + MAP_HALF) * invCell), 0, dim - 1);
          const maxCz = clamp(Math.floor((u.z + spinR + MAP_HALF) * invCell), 0, dim - 1);
          for (let gz = minCz; gz <= maxCz; gz++) {
            const rowBase = gz * dim;
            for (let gx = minCx; gx <= maxCx; gx++) {
              for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
                const enemy = this.units[idx]!;
                if (
                  enemy.hp <= 0 ||
                  enemy.garrisonedInId !== null ||
                  !this.areTeamsHostile(u.team, enemy.team) ||
                  enemy.team === NEUTRAL_TEAM_EDOIA ||
                  enemy.team === NEUTRAL_TEAM_PEASANTS ||
                  this.isAirborneUnit(enemy)
                ) {
                  continue;
                }
                if (Math.hypot(enemy.x - u.x, enemy.z - u.z) <= 2.85 + enemy.radius * 0.4) {
                  this.applyDamageToUnit(enemy, spinDmg, 'spirit', u.team, 0.16, false);
                }
              }
            }
          }
        }
        this.events.push({
          type: 'demon_ondeko_spin',
          team: u.team,
          pos: { x: u.x, y: u.y + 0.8, z: u.z },
          entityId: u.id,
        });
      }
    } else {
      u.ondekoSpinning = false;
    }
  }

  private updateSuuibaLeap(u: UnitEntity, dt: number): boolean {
    u.suuibaLeapCooldown = Math.max(0, (u.suuibaLeapCooldown ?? 0) - dt);

    if ((u.suuibaLeapTimer ?? 0) > 0) {
      const dur = Math.max(0.2, u.suuibaLeapDuration ?? 0.58);
      u.suuibaLeapTimer = Math.max(0, (u.suuibaLeapTimer ?? 0) - dt);
      const p = clamp(1 - u.suuibaLeapTimer / dur, 0, 1);
      const sx = u.suuibaLeapStartX ?? u.x;
      const sz = u.suuibaLeapStartZ ?? u.z;
      const ex = u.suuibaLeapEndX ?? u.x;
      const ez = u.suuibaLeapEndZ ?? u.z;
      u.x = sx + (ex - sx) * p;
      u.z = sz + (ez - sz) * p;
      const groundH = this.map.sampleHeight(u.x, u.z);
      u.y = groundH + Math.sin(p * Math.PI) * 4.4;
      u.vx = 0;
      u.vz = 0;
      u.animState = 'Leap';
      this.cancelPendingAttack(u);

      if (u.suuibaLeapTimer <= 0) {
        u.x = ex;
        u.z = ez;
        u.y = this.map.sampleHeight(ex, ez);
        u.animState = 'Attack';
        u.attackCooldown = 0.35;
        if (this.sunmoPeaceTimer <= 0) {
          let totalDealt = 0;
          const slamR = 4.5;
          this.ensureUnitSpatialHash();
          const dim = this.hashGridDim;
          const invCell = 1 / this.hashCellSize;
          const minCx = clamp(Math.floor((u.x - slamR + MAP_HALF) * invCell), 0, dim - 1);
          const maxCx = clamp(Math.floor((u.x + slamR + MAP_HALF) * invCell), 0, dim - 1);
          const minCz = clamp(Math.floor((u.z - slamR + MAP_HALF) * invCell), 0, dim - 1);
          const maxCz = clamp(Math.floor((u.z + slamR + MAP_HALF) * invCell), 0, dim - 1);
          for (let gz = minCz; gz <= maxCz; gz++) {
            const rowBase = gz * dim;
            for (let gx = minCx; gx <= maxCx; gx++) {
              for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
                const enemy = this.units[idx]!;
                if (
                  enemy.hp <= 0 ||
                  enemy.garrisonedInId !== null ||
                  !this.areTeamsHostile(u.team, enemy.team) ||
                  enemy.team === NEUTRAL_TEAM_EDOIA ||
                  enemy.team === NEUTRAL_TEAM_PEASANTS ||
                  this.isAirborneUnit(enemy)
                ) {
                  continue;
                }
                if (Math.hypot(enemy.x - u.x, enemy.z - u.z) <= 3.5 + enemy.radius * 0.4) {
                  const out = this.computeUnitAttackOutput(u, enemy);
                  const slamDmg = Math.max(1, Math.round(out.damage * 1.25));
                  const prevHp = enemy.hp;
                  this.applyDamageToUnit(enemy, slamDmg, 'melee', u.team, 0.28, false);
                  this.applyKnockback(enemy, u.x, u.z, 3.6);
                  totalDealt += Math.max(0, prevHp - enemy.hp);
                }
              }
            }
          }
          if (totalDealt > 0) {
            u.hp = Math.min(u.maxHp, u.hp + Math.round(totalDealt * 0.55));
          }
        }
        this.events.push({
          type: 'demon_suuiba_blood_nova',
          team: u.team,
          pos: { x: u.x, y: u.y + 0.9, z: u.z },
          entityId: u.id,
          detail: `${u.x.toFixed(2)},${(u.y + 1.0).toFixed(2)},${u.z.toFixed(2)}`,
        });
      }
      return true;
    }

    if (
      u.suuibaLeapCooldown <= 0 &&
      this.sunmoPeaceTimer <= 0 &&
      u.order.kind !== 'move' &&
      u.stance !== 'stand_ground'
    ) {
      let bestPriority: UnitEntity | null = null;
      let bestPriorityDist = Infinity;
      let orderedTarget: UnitEntity | null = null;
      const orderedDistMin = 4.5;
      const orderedDistMax = 12.5;

      for (let i = 0; i < this.units.length; i++) {
        const e = this.units[i]!;
        if (
          e.hp <= 0 ||
          e.garrisonedInId !== null ||
          !this.areTeamsHostile(u.team, e.team) ||
          e.team === NEUTRAL_TEAM_EDOIA ||
          e.team === NEUTRAL_TEAM_PEASANTS ||
          e.kind === 'quest_wife' ||
          e.kind === 'kansai_dragon' ||
          this.isAirborneUnit(e) ||
          e.devouredByHeroId != null ||
          (e.invulnerableTimer ?? 0) > 0 ||
          (e.stealthTimer ?? 0) > 0
        ) {
          continue;
        }
        const d = Math.hypot(e.x - u.x, e.z - u.z);
        if (d < 4.5 || d > 13.5) continue;
        const classes = UNITS[e.kind].armorClasses;
        const isBackline =
          classes.includes('archer') ||
          classes.includes('siege') ||
          classes.includes('gunpowder') ||
          e.kind === 'ozutsu' ||
          e.kind === 'yumi' ||
          e.kind === 'teppo';
        if (isBackline && d < bestPriorityDist) {
          bestPriorityDist = d;
          bestPriority = e;
        }
        if (u.order.kind === 'attack_unit' && u.order.targetId === e.id && d >= orderedDistMin && d <= orderedDistMax) {
          orderedTarget = e;
        }
      }

      const prey = bestPriority ?? orderedTarget;
      if (prey) {
        let landX = clamp(prey.x, -MAP_HALF + 2, MAP_HALF - 2);
        let landZ = clamp(prey.z, -MAP_HALF + 2, MAP_HALF - 2);
        if (!this.nav.isWorldWalkable(landX, landZ)) {
          const cell = this.map.worldToCell(landX, landZ);
          const safe = this.nav.findNearestWalkableCell(cell.cx, cell.cz, 5);
          if (safe) {
            const w = this.map.cellToWorld(safe.cx, safe.cz);
            landX = w.x;
            landZ = w.z;
          }
        }
        u.suuibaLeapCooldown = 6.5;
        u.suuibaLeapDuration = 0.58;
        u.suuibaLeapTimer = 0.58;
        u.suuibaLeapStartX = u.x;
        u.suuibaLeapStartZ = u.z;
        u.suuibaLeapEndX = landX;
        u.suuibaLeapEndZ = landZ;
        u.rotation = Math.atan2(landX - u.x, landZ - u.z);
        u.animState = 'Leap';
        this.cancelPendingAttack(u);
        this.events.push({
          type: 'demon_suuiba_leap',
          team: u.team,
          pos: { x: u.x, y: u.y + 0.5, z: u.z },
          entityId: u.id,
          detail: `${landX.toFixed(2)},${landZ.toFixed(2)}`,
        });
        return true;
      }
    }

    return false;
  }

  private tryVillagerFleeThreat(u: UnitEntity, dt: number): boolean {
    if (u.kind !== 'villager' || u.hp <= 0 || u.garrisonedInId !== null) return false;
    if (
      u.order.kind === 'attack_unit' ||
      u.order.kind === 'attack_building' ||
      u.order.kind === 'attack_animal' ||
      u.order.kind === 'garrison'
    ) {
      return false;
    }
    if (this.sunmoPeaceTimer > 0 || u.stance === 'aggressive') return false;

    const isHurt = (u.hurtTimer ?? 0) > 0;
    const threatRadius = isHurt ? 15.0 : 11.5;
    const animalRadius = isHurt ? 13.5 : 10.5;
    const combatThreats: Vec2[] = [];
    const otherThreats: Vec2[] = [];

    for (let i = 0; i < this.units.length; i++) {
      const other = this.units[i]!;
      if (
        other.id === u.id ||
        other.hp <= 0 ||
        other.garrisonedInId !== null ||
        (other.stealthTimer ?? 0) > 0 ||
        !this.areTeamsHostile(u.team, other.team)
      ) {
        continue;
      }
      const d = Math.hypot(other.x - u.x, other.z - u.z);
      if (d > threatRadius) continue;
      const oStats = UNITS[other.kind];
      const isCombatThreat =
        other.kind !== 'villager' &&
        other.kind !== 'peaceful_peasant' &&
        other.kind !== 'edoia_villager' &&
        other.kind !== 'quest_wife' &&
        (oStats.attack > 0 || oStats.isAltarHero || this.isDemonUnit(other));
      if (isCombatThreat) {
        combatThreats.push({ x: other.x, z: other.z });
      } else if (isHurt || d < 7.5) {
        otherThreats.push({ x: other.x, z: other.z });
      }
    }

    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i]!;
      if (
        !a.isHostile ||
        a.dead ||
        a.hp <= 0 ||
        (a.team !== null && !this.areTeamsHostile(u.team, a.team))
      ) {
        continue;
      }
      const d = Math.hypot(a.x - u.x, a.z - u.z);
      if (d <= animalRadius) {
        combatThreats.push({ x: a.x, z: a.z });
      }
    }

    const activeThreats = combatThreats.length > 0 ? combatThreats : otherThreats;
    if (activeThreats.length > 0) {
      if (u.fleeResumeNodeId == null) {
        if (u.lastGatherNodeId != null) {
          u.fleeResumeNodeId = u.lastGatherNodeId;
          u.fleeResumeKind = u.targetGatherKind ?? u.carryKind;
        } else if (u.order.kind === 'gather' && u.order.targetId !== undefined) {
          u.fleeResumeNodeId = u.order.targetId;
          u.fleeResumeKind = u.targetGatherKind ?? u.carryKind ?? 'food';
        }
      }

      let cx = 0;
      let cz = 0;
      for (let i = 0; i < activeThreats.length; i++) {
        cx += activeThreats[i]!.x;
        cz += activeThreats[i]!.z;
      }
      cx /= activeThreats.length;
      cz /= activeThreats.length;

      let awayX = u.x - cx;
      let awayZ = u.z - cz;
      const awayLen = Math.hypot(awayX, awayZ);
      if (awayLen > 0.01) {
        awayX /= awayLen;
        awayZ /= awayLen;
      } else {
        awayX = Math.sin(u.rotation + Math.PI);
        awayZ = Math.cos(u.rotation + Math.PI);
      }

      let safeBldg: BuildingEntity | null = null;
      let safeDist = Infinity;
      for (let i = 0; i < this.buildings.length; i++) {
        const b = this.buildings[i]!;
        if (
          b.team !== u.team ||
          b.hp <= 0 ||
          !b.isConstructed ||
          (b.kind !== 'town_center' && b.kind !== 'castle' && b.kind !== 'watch_tower')
        ) {
          continue;
        }
        const bd = Math.hypot(b.x - u.x, b.z - u.z);
        if (bd < safeDist) {
          safeDist = bd;
          safeBldg = b;
        }
      }

      let dirX = awayX;
      let dirZ = awayZ;
      if (safeBldg && safeDist > 2.5) {
        const sdx = (safeBldg.x - u.x) / safeDist;
        const sdz = (safeBldg.z - u.z) / safeDist;
        dirX = awayX * 0.55 + sdx * 0.45;
        dirZ = awayZ * 0.55 + sdz * 0.45;
        const dLen = Math.hypot(dirX, dirZ) || 1;
        dirX /= dLen;
        dirZ /= dLen;
      }

      const fleeX = clamp(u.x + dirX * 12.0, -MAP_HALF + 4, MAP_HALF - 4);
      const fleeZ = clamp(u.z + dirZ * 12.0, -MAP_HALF + 4, MAP_HALF - 4);
      this.cancelPendingAttack(u);
      this.moveUnitTowardPoint(u, fleeX, fleeZ, dt, false);
      u.animState = 'Run';
      u.gatherTool = null;
      u.fleeTimer = 2.6;
      return true;
    }

    if ((u.fleeTimer ?? 0) > 0) {
      u.fleeTimer = Math.max(0, (u.fleeTimer ?? 0) - dt);
      const hasThreatWithin15 =
        this.findNearestHostileUnit(u.x, u.z, u.team, 15.0, 0, true) !== null ||
        this.findNearestHostileAnimal(u.x, u.z, u.team, 15.0) !== null;

      if (u.fleeTimer >= 1.0 && hasThreatWithin15 && u.waypoints.length > 0) {
        this.followWaypoints(u, dt, false);
        u.animState = 'Run';
        u.gatherTool = null;
        return true;
      }

      u.fleeTimer = 0;
      const resumeId = u.fleeResumeNodeId ?? null;
      const resumeKind = u.fleeResumeKind ?? null;
      u.fleeResumeNodeId = null;
      u.fleeResumeKind = null;

      if (u.carryAmount > 0 && u.carryKind !== null) {
        if (resumeId !== null) u.lastGatherNodeId = resumeId;
        if (resumeKind !== null) u.targetGatherKind = resumeKind;
        this.switchToReturnResource(u);
        return false;
      }

      if (resumeId !== null) {
        const farm = this.buildings.find((b) => b.id === resumeId && b.kind === 'farm' && b.hp > 0);
        if (farm) {
          this.issueGatherFarm([u.id], farm.id);
          return false;
        }
        const animal = this.animals.find((a) => a.id === resumeId && (!a.dead || a.foodRemaining > 0));
        if (animal) {
          this.issueHuntAnimal([u.id], animal.id);
          return false;
        }
        const node = this.resources.find((r) => r.id === resumeId && !r.depleted && r.amount > 0);
        if (node) {
          this.issueGather([u.id], node.id);
          return false;
        }
        if (resumeKind) {
          const nextNode = this.findNearestResourceNode(
            u.x,
            u.z,
            (r) => r.resourceKind === resumeKind && Math.hypot(r.x - u.x, r.z - u.z) < 26
          );
          if (nextNode) {
            this.issueGather([u.id], nextNode.id);
            return false;
          }
        }
      }

      if (u.order.kind === 'build' || u.order.kind === 'repair') {
        u.waypoints = [];
        return false;
      }

      u.gatherTool = null;
      u.order = { kind: 'idle' };
      u.waypoints = [];
      u.animState = 'Idle';
    }

    return false;
  }

  private tickUnitIdle(u: UnitEntity, dt: number): void {
    u.vx = 0;
    u.vz = 0;
    u.gatherTool = null;
    u.formationSpeedCap = undefined;
    u.animState = 'Idle';
    if (!u.leashOrigin) {
      u.leashOrigin = { x: u.x, z: u.z };
    }
    if (u.orderQueue && u.orderQueue.length > 0) {
      if (this.popNextQueuedOrder(u)) {
        return;
      }
    }
    if ((u.kind === 'cavalry' || u.kind === 'takeda_akazonae') && ((u.chargeTimer ?? 0) > 0 || u.isCharged)) {
      u.chargeTimer = Math.max(0, (u.chargeTimer ?? 0) - dt * 2.5);
      const req = u.kind === 'takeda_akazonae' ? 0.75 : 1.45;
      if (u.chargeTimer < req) {
        u.isCharged = false;
      }
    }

    const stats = UNITS[u.kind];
    if (u.kind === 'peaceful_peasant' || u.team === NEUTRAL_TEAM_PEASANTS) {
      this.tickPeacefulPeasant(u, dt);
      return;
    }
    if (
      u.kind === 'edoia_villager' ||
      u.kind === 'quest_wife' ||
      u.team === NEUTRAL_TEAM_EDOIA ||
      (u.kind === 'quest_samurai' && u.team === NEUTRAL_TEAM_QUEST) ||
      (u.kind === 'villager' && u.stance !== 'aggressive')
    ) {
      return;
    }

    if (this.sunmoPeaceTimer > 0) {
      return;
    }

    const isCombatUnit = u.kind !== 'villager';
    const effRange = this.getEffectiveUnitRange(u);
    const aggroRange = isCombatUnit
      ? u.stance === 'stand_ground'
        ? effRange
        : u.stance === 'defensive'
          ? Math.max(10.5, stats.los * 0.68, effRange + 3.0)
          : Math.max(14.0, stats.los * 0.88, effRange + 4.5)
      : Math.max(stats.los * 0.65, effRange + 3.5);

    const targetUnit = this.findNearestHostileUnit(
      u.x,
      u.z,
      u.team,
      aggroRange,
      0,
      !this.isMeleeOnlyAttacker(u.kind),
      u
    );
    if (targetUnit) {
      if (u.stance === 'stand_ground') {
        this.performUnitAttackOnUnit(u, targetUnit);
      } else {
        if (!u.leashOrigin) {
          u.leashOrigin = { x: u.x, z: u.z };
        }
        u.order = {
          kind: 'attack_unit',
          targetId: targetUnit.id,
          targetPos: { x: targetUnit.x, z: targetUnit.z },
          isManualTarget: false,
        };
        u.waypoints = this.findUnitPath(u, targetUnit.x, targetUnit.z);
      }
      return;
    }

    // Only auto-engage wild creatures in self-defense (when they actively attack/aggro our team or belong to an enemy clan)
    if (isCombatUnit) {
      const animalDefenseRange = Math.min(aggroRange, 11.5);
      const targetAnimal = this.findNearestHostileAnimal(u.x, u.z, u.team, animalDefenseRange, true);
      if (targetAnimal) {
        const distA = Math.hypot(targetAnimal.x - u.x, targetAnimal.z - u.z);
        if (u.stance !== 'stand_ground' || distA <= effRange + targetAnimal.radius + u.radius + 0.4) {
          if (!u.leashOrigin) {
            u.leashOrigin = { x: u.x, z: u.z };
          }
          u.order = {
            kind: 'attack_animal',
            targetId: targetAnimal.id,
            targetPos: { x: targetAnimal.x, z: targetAnimal.z },
            isManualTarget: false,
          };
          u.waypoints = u.stance === 'stand_ground' ? [] : this.findUnitPath(u, targetAnimal.x, targetAnimal.z);
          return;
        }
      }
    }

    const bldgAggroRange =
      u.stance === 'aggressive'
        ? aggroRange
        : u.stance === 'defensive'
          ? Math.max(9.0, effRange + 2.5)
          : effRange;
    const targetBldg = this.findNearestHostileBuilding(u.x, u.z, u.team, bldgAggroRange);
    if (targetBldg) {
      if (u.stance === 'stand_ground') {
        const distB = Math.hypot(targetBldg.x - u.x, targetBldg.z - u.z);
        if (distB <= effRange + targetBldg.radius + u.radius) {
          this.performUnitAttackOnBuilding(u, targetBldg);
          return;
        }
      } else {
        if (!u.leashOrigin) {
          u.leashOrigin = { x: u.x, z: u.z };
        }
        u.order = {
          kind: 'attack_building',
          targetId: targetBldg.id,
          targetPos: { x: targetBldg.x, z: targetBldg.z },
          isManualTarget: false,
        };
        u.waypoints = this.findUnitPath(u, targetBldg.x, targetBldg.z);
        return;
      }
    }

    // Organic idle life: subtle facing adjustment toward nearby threats
    const threatScan = Math.max(stats.los + 4, 22);
    const nearThreat = this.findNearestHostileUnit(u.x, u.z, u.team, threatScan, 0);
    if (nearThreat) {
      const targetRot = Math.atan2(nearThreat.x - u.x, nearThreat.z - u.z);
      u.rotation = lerpAngle(u.rotation, targetRot, Math.min(1, dt * 2.5));
    } else if (u.kind !== 'villager' && this.rng() < 0.008) {
      u.rotation += (this.rng() - 0.5) * 0.65;
    }
  }

  private tickUnitMove(u: UnitEntity, dt: number, attackMove: boolean): void {
    const isCombatUnit =
      u.kind !== 'villager' &&
      u.kind !== 'peaceful_peasant' &&
      u.kind !== 'edoia_villager' &&
      u.kind !== 'quest_wife' &&
      !(u.kind === 'quest_samurai' && u.team === NEUTRAL_TEAM_QUEST) &&
      u.team !== NEUTRAL_TEAM_EDOIA &&
      u.team !== NEUTRAL_TEAM_PEASANTS;

    if (isCombatUnit && this.sunmoPeaceTimer <= 0) {
      if (attackMove) {
        const scanRange = Math.max(14.0, UNITS[u.kind].los * 0.85, this.getEffectiveUnitRange(u) + 5.0);
        const enemy = this.findNearestHostileUnit(
          u.x,
          u.z,
          u.team,
          scanRange,
          0,
          !this.isMeleeOnlyAttacker(u.kind),
          u
        );
        if (enemy) {
          const dist = Math.hypot(enemy.x - u.x, enemy.z - u.z);
          if (dist <= this.getEffectiveUnitRange(u) + enemy.radius + u.radius) {
            u.formationSpeedCap = undefined;
            this.performUnitAttackOnUnit(u, enemy);
            return;
          }
          if (dist < scanRange) {
            u.formationSpeedCap = undefined;
            this.moveUnitTowardPoint(u, enemy.x, enemy.z, dt, true);
            return;
          }
        }
        const hostileAnimal = this.findNearestHostileAnimal(u.x, u.z, u.team, Math.min(scanRange, 11.5), true);
        if (hostileAnimal) {
          u.formationSpeedCap = undefined;
          u.order = {
            kind: 'attack_animal',
            targetId: hostileAnimal.id,
            targetPos: { x: hostileAnimal.x, z: hostileAnimal.z },
            isManualTarget: false,
          };
          u.waypoints = this.findUnitPath(u, hostileAnimal.x, hostileAnimal.z);
          return;
        }
        const enemyBldg = this.findNearestHostileBuilding(u.x, u.z, u.team, scanRange);
        if (enemyBldg) {
          const dist = Math.hypot(enemyBldg.x - u.x, enemyBldg.z - u.z);
          if (dist <= this.getEffectiveUnitRange(u) + enemyBldg.radius + u.radius) {
            u.formationSpeedCap = undefined;
            this.performUnitAttackOnBuilding(u, enemyBldg);
            return;
          }
          u.formationSpeedCap = undefined;
          this.moveUnitTowardPoint(u, enemyBldg.x, enemyBldg.z, dt, true);
          return;
        }
      }
      // On plain right-click Move (attackMove=false), obey the player's march order strictly
      // without breaking formation to chase stray creatures or enemies along the way!
    }

    const isFleeing = u.kind === 'peaceful_peasant' && (u.hurtTimer ?? 0) > 0;
    const done = this.followWaypoints(u, dt, attackMove || isFleeing);
    if (done) {
      u.formationSpeedCap = undefined;
      u.leashOrigin = { x: u.x, z: u.z };
      u.vx = 0;
      u.vz = 0;
      u.chargeTimer = 0;
      u.isCharged = false;
      u.gatherTool = null;
      if (this.popNextQueuedOrder(u)) {
        return;
      }
      u.order = { kind: 'idle' };
      u.animState = 'Idle';
      this.tickUnitIdle(u, 0);
    }
  }

  private tickUnitPatrol(u: UnitEntity, dt: number): void {
    if (
      u.kind !== 'villager' &&
      u.kind !== 'peaceful_peasant' &&
      this.sunmoPeaceTimer <= 0 &&
      u.team !== NEUTRAL_TEAM_EDOIA &&
      u.team !== NEUTRAL_TEAM_PEASANTS
    ) {
      const scanRange = Math.max(10, this.getEffectiveUnitRange(u) + 3);
      const enemy = this.findNearestHostileUnit(
        u.x,
        u.z,
        u.team,
        scanRange,
        0,
        !this.isMeleeOnlyAttacker(u.kind),
        u
      );
      if (enemy) {
        const dist = Math.hypot(enemy.x - u.x, enemy.z - u.z);
        if (dist <= this.getEffectiveUnitRange(u) + enemy.radius + u.radius) {
          this.performUnitAttackOnUnit(u, enemy);
        } else {
          this.moveUnitTowardPoint(u, enemy.x, enemy.z, dt, true);
        }
        return;
      }
    }

    const done = this.followWaypoints(u, dt, false);
    if (done) {
      const pStart = u.order.patrolStart ?? { x: u.x, z: u.z };
      const pEnd = u.order.patrolEnd ?? { x: u.x, z: u.z };
      const nextForward = !(u.order.patrolForward ?? true);
      const dest = nextForward ? pEnd : pStart;
      u.order.patrolForward = nextForward;
      u.order.targetPos = dest;
      u.waypoints = this.findUnitPath(u, dest.x, dest.z);
    }
  }

  private tickUnitGather(u: UnitEntity, dt: number): void {
    let cap = UNITS[u.kind].carryCapacity ?? 10;
    const gPlayer = this.players[u.team];
    for (const tid of gPlayer.researchedTechs) {
      cap += TECHS[tid]?.effects.villagerCarryBonus ?? 0;
    }
    const targetId = u.order.targetId;
    if (targetId === undefined) {
      u.gatherTool = null;
      u.order = { kind: 'idle' };
      return;
    }

    // Rice Paddy (Farm) — STRICTLY 1 villager per farm!
    const farm = this.buildings.find((b) => b.id === targetId && b.kind === 'farm');
    if (farm) {
      if (farm.hp <= 0 || (farm.foodRemaining ?? 0) <= 0) {
        if (u.carryAmount > 0) {
          this.switchToReturnResource(u);
        } else {
          const nextFarm = this.findFreeOwnFarm(u.team, farm.x, farm.z, new Set([farm.id]));
          if (nextFarm) {
            this.issueGatherFarm([u.id], nextFarm.id);
          } else if (!this.popNextQueuedOrder(u)) {
            u.gatherTool = null;
            u.order = { kind: 'idle' };
            u.animState = 'Idle';
          }
        }
        return;
      }

      const rival = this.getAssignedFarmWorker(farm.id, u.id);
      if (rival && rival.id < u.id) {
        const freeFarm = this.findFreeOwnFarm(u.team, farm.x, farm.z, new Set([farm.id]));
        if (freeFarm) {
          this.issueGatherFarm([u.id], freeFarm.id);
        } else {
          u.gatherTool = null;
          u.order = { kind: 'idle' };
          u.animState = 'Idle';
        }
        return;
      }

      const dist = Math.hypot(farm.x - u.x, farm.z - u.z);
      if (dist > farm.radius + 0.5) {
        if (u.waypoints.length === 0) {
          u.waypoints = this.findUnitPath(u, farm.x, farm.z);
        }
        this.followWaypoints(u, dt, false, 0.35);
        return;
      }

      u.vx = 0;
      u.vz = 0;
      u.animState = 'Farm';
      u.gatherTool = 'hoe';
      u.carryKind = 'food';
      u.rotation = Math.atan2(farm.x - u.x, farm.z - u.z);

      u.gatherTimer += dt;
      if (u.gatherTimer >= 1.1) {
        u.gatherTimer = 0;
        this.events.push({
          type: 'farm_gather',
          team: u.team,
          pos: { x: farm.x, y: farm.y + 0.3, z: farm.z },
          entityId: farm.id,
        });
      }

      const rate = this.computeGatherRate(u, 'food', 'farm');
      const avail = Math.max(0, farm.foodRemaining ?? 0);
      const harvested = Math.min(rate * dt, cap - u.carryAmount, avail);
      u.carryAmount += harvested;
      farm.foodRemaining = Math.max(0, avail - harvested);

      if (farm.foodRemaining <= 1e-4) {
        farm.foodRemaining = 0;
        farm.hp = 0;
        farm.selected = false;
        const bIdx = this.buildings.indexOf(farm);
        if (bIdx !== -1) {
          this.buildings.splice(bIdx, 1);
          this.navDirty = true;
        }
        if (u.carryAmount > 0) {
          this.switchToReturnResource(u);
        } else {
          const nextFarm = this.findFreeOwnFarm(u.team, farm.x, farm.z, new Set([farm.id]));
          if (nextFarm) {
            this.issueGatherFarm([u.id], nextFarm.id);
          } else if (!this.popNextQueuedOrder(u)) {
            u.gatherTool = null;
            u.order = { kind: 'idle' };
            u.animState = 'Idle';
          }
        }
        return;
      }

      if (u.carryAmount >= cap - 1e-4) {
        this.switchToReturnResource(u);
      }
      return;
    }

    // Hunted Animal carcass (Deer)
    const animal = this.animals.find((a) => a.id === targetId);
    if (animal) {
      if (!animal.dead) {
        u.order.kind = 'attack_animal';
        return;
      }
      if (animal.foodRemaining <= 0) {
        if (u.carryAmount > 0) {
          this.switchToReturnResource(u);
        } else if (u.orderQueue && u.orderQueue.length > 0 && this.popNextQueuedOrder(u)) {
          return;
        } else {
          const nextDeer = this.animals.find(
            (a) => a.kind === 'deer' && !a.dead && a.foodRemaining > 0 && Math.hypot(a.x - u.x, a.z - u.z) < 18
          );
          if (nextDeer) {
            this.issueHuntAnimal([u.id], nextDeer.id);
          } else {
            u.gatherTool = null;
            u.order = { kind: 'idle' };
            u.animState = 'Idle';
          }
        }
        return;
      }

      const dist = Math.hypot(animal.x - u.x, animal.z - u.z);
      if (dist > animal.radius + u.radius + 1.3) {
        if (u.waypoints.length === 0) {
          u.waypoints = this.findUnitPath(u, animal.x, animal.z);
        }
        this.followWaypoints(u, dt, false, 0.4);
        return;
      }

      u.vx = 0;
      u.vz = 0;
      u.animState = 'Butcher';
      u.gatherTool = 'knife';
      u.carryKind = 'food';
      u.rotation = Math.atan2(animal.x - u.x, animal.z - u.z);

      u.gatherTimer += dt;
      if (u.gatherTimer >= 1.1) {
        u.gatherTimer = 0;
        this.events.push({
          type: 'butcher_gather',
          team: u.team,
          pos: { x: animal.x, y: animal.y + 0.4, z: animal.z },
          entityId: animal.id,
        });
      }

      const rate = this.computeGatherRate(u, 'food', animal.kind);
      const harvested = Math.min(rate * dt, cap - u.carryAmount, animal.foodRemaining);
      u.carryAmount += harvested;
      animal.foodRemaining -= harvested;

      if (u.carryAmount >= cap - 1e-4 || animal.foodRemaining <= 0) {
        this.switchToReturnResource(u);
      }
      return;
    }

    // ResourceNode (Sakura/Bamboo/Maple/Pine, Gold Mine, Stone Quarry, Tea/Berry Bush)
    const node = this.resources.find((r) => r.id === targetId);
    if (!node || node.depleted || node.amount <= 0) {
      if (u.carryAmount > 0) {
        this.switchToReturnResource(u);
      } else if (u.orderQueue && u.orderQueue.length > 0 && this.popNextQueuedOrder(u)) {
        return;
      } else {
        const desiredKind = u.targetGatherKind ?? u.carryKind ?? 'wood';
        const nextNode = this.findNearestResourceNode(
          u.x,
          u.z,
          (r) => r.resourceKind === desiredKind && Math.hypot(r.x - u.x, r.z - u.z) < 24
        );
        if (nextNode) {
          this.issueGather([u.id], nextNode.id);
        } else {
          u.gatherTool = null;
          u.order = { kind: 'idle' };
          u.animState = 'Idle';
        }
      }
      return;
    }

    const reachDist = node.radius + u.radius + 1.5;
    const dist = Math.hypot(node.x - u.x, node.z - u.z);
    if (dist > reachDist) {
      if (u.waypoints.length === 0) {
        u.waypoints = this.findUnitPath(u, node.x, node.z);
      }
      this.followWaypoints(u, dt, false, 0.35);
      return;
    }

    u.vx = 0;
    u.vz = 0;
    u.rotation = Math.atan2(node.x - u.x, node.z - u.z);
    u.carryKind = node.resourceKind;
    if (isTreeResourceKind(node.kind)) {
      u.animState = 'Chop';
      u.gatherTool = 'axe';
    } else if (node.kind === 'gold_mine' || node.kind === 'stone_mine') {
      u.animState = 'Mine';
      u.gatherTool = 'pick';
    } else {
      u.animState = 'Forage';
      u.gatherTool = 'basket';
    }

    u.gatherTimer += dt;
    if (u.gatherTimer >= 0.95) {
      u.gatherTimer = 0;
      if (u.animState === 'Chop') {
        this.events.push({
          type: 'wood_chop',
          team: u.team,
          pos: { x: node.x, y: node.y + 1, z: node.z },
          entityId: node.id,
          detail: node.kind,
        });
      } else if (u.animState === 'Mine') {
        this.events.push({
          type: 'mine_hit',
          team: u.team,
          pos: { x: node.x, y: node.y + 0.8, z: node.z },
          entityId: node.id,
          detail: node.resourceKind,
        });
      } else if (u.animState === 'Forage') {
        this.events.push({
          type: 'forage_gather',
          team: u.team,
          pos: { x: node.x, y: node.y + 0.6, z: node.z },
          entityId: node.id,
          detail: node.kind,
        });
      }
    }

    const rate = this.computeGatherRate(u, node.resourceKind, node.kind);
    const harvested = Math.min(rate * dt, cap - u.carryAmount, node.amount);
    u.carryAmount += harvested;
    node.amount -= harvested;

    if (node.amount <= 0 && !node.depleted) {
      node.amount = 0;
      node.depleted = true;
      node.fallProgress = 0;
      this.navDirty = true;
      if (isTreeResourceKind(node.kind)) {
        this.events.push({
          type: 'tree_fell',
          team: u.team,
          pos: { x: node.x, y: node.y + 1.2, z: node.z },
          entityId: node.id,
          detail: node.kind,
        });
      }
    }

    if (u.carryAmount >= cap - 1e-4 || node.depleted) {
      this.switchToReturnResource(u);
    }
  }

  private switchToReturnResource(u: UnitEntity): void {
    const kind = u.carryKind ?? u.targetGatherKind ?? 'wood';
    const dropoff = this.findNearestDropoff(u.team, kind, u.x, u.z);
    u.gatherTool = null;
    if (!dropoff) {
      u.order = { kind: 'idle' };
      u.animState = 'Idle';
      return;
    }
    u.order = {
      kind: 'return_resource',
      targetId: dropoff.id,
      targetPos: { x: dropoff.x, z: dropoff.z },
    };
    u.waypoints = this.findUnitPath(u, dropoff.x, dropoff.z);
  }

  private tickUnitReturnResource(u: UnitEntity, dt: number): void {
    const kind = u.carryKind ?? 'wood';
    let dropoff = this.buildings.find((b) => b.id === u.order.targetId && b.hp > 0 && b.isConstructed);
    if (!dropoff) {
      dropoff = this.findNearestDropoff(u.team, kind, u.x, u.z) ?? undefined;
      if (!dropoff) {
        u.gatherTool = null;
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
        return;
      }
      u.order.targetId = dropoff.id;
      u.waypoints = this.findUnitPath(u, dropoff.x, dropoff.z);
    }

    const reachDist = dropoff.radius + u.radius + 1.5;
    const dist = Math.hypot(dropoff.x - u.x, dropoff.z - u.z);
    if (dist > reachDist) {
      if (u.waypoints.length === 0) {
        u.waypoints = this.findUnitPath(u, dropoff.x, dropoff.z);
      }
      this.followWaypoints(u, dt, false, 0.35);
      u.animState = 'Carry';
      u.gatherTool = null;
      return;
    }

    const amount = Math.round(u.carryAmount);
    if (amount > 0) {
      const player = this.players[u.team];
      player.resources[kind] += amount;
      player.stats.resourcesGathered[kind] += amount;
      this.events.push({
        type: 'resource_dropoff',
        team: u.team,
        pos: { x: dropoff.x, y: dropoff.y + 1.5, z: dropoff.z },
        entityId: u.id,
        detail: `${kind}:${amount}`,
      });
    }
    u.carryAmount = 0;
    u.gatherTool = null;

    if (u.orderQueue && u.orderQueue.length > 0 && this.popNextQueuedOrder(u)) {
      return;
    }

    if (u.lastGatherNodeId !== null) {
      const farm = this.buildings.find(
        (b) => b.id === u.lastGatherNodeId && b.kind === 'farm' && b.hp > 0 && (b.foodRemaining ?? 0) > 0
      );
      if (farm) {
        this.issueGatherFarm([u.id], farm.id);
        return;
      }
      const animal = this.animals.find((a) => a.id === u.lastGatherNodeId && a.foodRemaining > 0);
      if (animal) {
        this.issueHuntAnimal([u.id], animal.id);
        return;
      }
      const node = this.resources.find((r) => r.id === u.lastGatherNodeId && !r.depleted && r.amount > 0);
      if (node) {
        this.issueGather([u.id], node.id);
        return;
      }
    }

    const desiredKind = u.targetGatherKind ?? u.carryKind ?? 'wood';
    if (desiredKind === 'food') {
      const freeFarm = this.findFreeOwnFarm(u.team, u.x, u.z, new Set());
      if (freeFarm) {
        this.issueGatherFarm([u.id], freeFarm.id);
        return;
      }
    }
    const fallbackNode = this.findNearestResourceNode(
      u.x,
      u.z,
      (r) => r.resourceKind === desiredKind && Math.hypot(r.x - u.x, r.z - u.z) < 26
    );
    if (fallbackNode) {
      this.issueGather([u.id], fallbackNode.id);
    } else {
      u.order = { kind: 'idle' };
      u.animState = 'Idle';
    }
  }

  private tickUnitBuildOrRepair(u: UnitEntity, dt: number): void {
    const bldg = this.buildings.find((b) => b.id === u.order.targetId && b.hp > 0);
    if (!bldg) {
      u.gatherTool = null;
      if (!this.popNextQueuedOrder(u)) {
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
      }
      return;
    }

    if (bldg.isConstructed && bldg.hp >= bldg.maxHp) {
      u.gatherTool = null;
      if (!this.popNextQueuedOrder(u)) {
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
      }
      return;
    }

    const reachDist = bldg.radius + u.radius + 1.65;
    const dist = Math.hypot(bldg.x - u.x, bldg.z - u.z);
    if (dist > reachDist) {
      if (u.waypoints.length === 0) {
        u.waypoints = this.findUnitPath(u, bldg.x, bldg.z);
      }
      this.followWaypoints(u, dt, false, 0.35);
      return;
    }

    u.vx = 0;
    u.vz = 0;
    u.rotation = Math.atan2(bldg.x - u.x, bldg.z - u.z);
    u.animState = 'Build';
    u.gatherTool = 'hammer';

    u.gatherTimer += dt;
    if (u.gatherTimer >= 0.9) {
      u.gatherTimer = 0;
      this.events.push({
        type: 'build_hammer',
        team: u.team,
        pos: { x: bldg.x, y: bldg.y + 1.2, z: bldg.z },
        entityId: bldg.id,
      });
    }

    const stats = BUILDINGS[bldg.kind];
    const player = this.players[bldg.team];

    if (!bldg.isConstructed) {
      const progressDelta = dt / stats.buildTime;
      bldg.buildProgress = Math.min(1, bldg.buildProgress + progressDelta);
      bldg.hp = Math.min(bldg.maxHp, bldg.hp + bldg.maxHp * progressDelta);

      if (bldg.buildProgress >= 1) {
        bldg.buildProgress = 1;
        bldg.isConstructed = true;
        bldg.hp = Math.max(bldg.hp, Math.round(bldg.maxHp));
        if (bldg.kind === 'gate') {
          this.navDirty = true;
        }
        player.stats.buildingsBuilt++;
        this.recomputePopulation(bldg.team);
        this.events.push({
          type: 'building_complete',
          team: bldg.team,
          pos: { x: bldg.x, y: bldg.y, z: bldg.z },
          entityId: bldg.id,
          detail: bldg.kind,
        });

        if (bldg.kind === 'shrine' && isPlayableTeam(bldg.team)) {
          this.adjustAlignment(bldg.team, 35, 'Построено Святилище Дзиндзя (+35 Кицунэ)');
        } else if (bldg.kind === 'demon_barracks' && isPlayableTeam(bldg.team)) {
          this.adjustAlignment(bldg.team, -20, 'Постройка Казарм Демонов (+20 Они)');
          this.enforceDemonBarracksCovenant(bldg.team);
        }

        if (u.orderQueue && u.orderQueue.length > 0 && this.popNextQueuedOrder(u)) {
          return;
        }

        if (bldg.kind === 'farm') {
          if (!this.getAssignedFarmWorker(bldg.id, u.id)) {
            this.issueGatherFarm([u.id], bldg.id);
          } else {
            u.gatherTool = null;
            u.order = { kind: 'idle' };
            u.animState = 'Idle';
          }
        } else if (bldg.kind === 'wall') {
          // Auto-chain builder to the next unconstructed wall segment along the fortification line
          let nextWall: BuildingEntity | null = null;
          let bestDist = 18;
          for (const other of this.buildings) {
            if (other.team === bldg.team && other.kind === 'wall' && !other.isConstructed && other.hp > 0) {
              const d = Math.hypot(other.x - bldg.x, other.z - bldg.z);
              if (d < bestDist) {
                bestDist = d;
                nextWall = other;
              }
            }
          }
          if (nextWall) {
            u.order = { kind: 'build', targetId: nextWall.id, targetPos: { x: nextWall.x, z: nextWall.z } };
            u.waypoints = this.findUnitPath(u, nextWall.x, nextWall.z);
          } else {
            u.gatherTool = null;
            u.order = { kind: 'idle' };
            u.animState = 'Idle';
          }
        } else if (
          (bldg.kind === 'lumber_camp' || bldg.kind === 'mill' || bldg.kind === 'mining_camp') &&
          stats.dropoffKinds.length > 0
        ) {
          const nearRes = this.findNearestResourceNode(
            bldg.x,
            bldg.z,
            (r) => stats.dropoffKinds.includes(r.resourceKind) && Math.hypot(r.x - bldg.x, r.z - bldg.z) < 16
          );
          if (nearRes) {
            this.issueGather([u.id], nearRes.id);
            u.targetGatherKind = nearRes.resourceKind;
          } else {
            u.gatherTool = null;
            u.order = { kind: 'idle' };
            u.animState = 'Idle';
          }
        } else {
          u.gatherTool = null;
          u.order = { kind: 'idle' };
          u.animState = 'Idle';
        }
      }
    } else {
      const repairRate = bldg.maxHp / (stats.buildTime * 0.9);
      bldg.hp = Math.min(bldg.maxHp, bldg.hp + repairRate * dt);
      if (bldg.hp >= bldg.maxHp) {
        u.gatherTool = null;
        if (!this.popNextQueuedOrder(u)) {
          u.order = { kind: 'idle' };
          u.animState = 'Idle';
        }
      }
    }
  }

  private tickUnitAttackUnit(u: UnitEntity, dt: number): void {
    const target = this.units.find(
      (t) => t.id === u.order.targetId && t.hp > 0 && t.garrisonedInId === null && (t.stealthTimer ?? 0) <= 0
    );
    if (!target) {
      this.cancelPendingAttack(u);
      u.assignedSlotTargetId = null;
      u.assignedSlotTimer = 0;
      if (!this.popNextQueuedOrder(u)) {
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
      }
      return;
    }
    if (this.isAirborneUnit(target) && this.isMeleeOnlyAttacker(u.kind)) {
      this.cancelPendingAttack(u);
      u.assignedSlotTargetId = null;
      u.assignedSlotTimer = 0;
      if (!this.popNextQueuedOrder(u)) {
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
      }
      return;
    }
    if (
      u.kind === 'demon_akuryo' &&
      !u.possessionUsed &&
      target.beingPossessedById != null &&
      target.beingPossessedById !== u.id
    ) {
      this.cancelPendingAttack(u);
      if (!this.popNextQueuedOrder(u)) {
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
      }
      return;
    }

    if (!u.order.isManualTarget && u.leashOrigin && u.stance !== 'stand_ground') {
      const maxLeash =
        u.stance === 'defensive'
          ? Math.max(12.5, this.getEffectiveUnitRange(u) + 6.0)
          : Math.max(21.0, this.getEffectiveUnitRange(u) + 12.0);
      if (Math.hypot(u.x - u.leashOrigin.x, u.z - u.leashOrigin.z) > maxLeash) {
        this.cancelPendingAttack(u);
        u.assignedSlotTargetId = null;
        u.assignedSlotTimer = 0;
        u.order = {
          kind: 'move',
          targetPos: { x: u.leashOrigin.x, z: u.leashOrigin.z },
        };
        u.waypoints = this.findUnitPath(u, u.leashOrigin.x, u.leashOrigin.z);
        return;
      }
    }

    // Smart auto-retarget: if chasing a distant target on auto-aggro while a closer enemy is fighting right next to us, switch to the closer threat!
    if (!u.order.isManualTarget && u.pendingAttackTimer === undefined) {
      const curDist = Math.hypot(target.x - u.x, target.z - u.z);
      const effR = this.getEffectiveUnitRange(u) + target.radius + u.radius;
      if (curDist > effR + 3.0) {
        const closerThreat = this.findNearestHostileUnit(
          u.x,
          u.z,
          u.team,
          Math.max(4.5, effR + 1.5),
          0,
          !this.isMeleeOnlyAttacker(u.kind),
          u
        );
        if (closerThreat && closerThreat.id !== target.id) {
          const closerDist = Math.hypot(closerThreat.x - u.x, closerThreat.z - u.z);
          if (closerDist + 2.0 < curDist) {
            u.order.targetId = closerThreat.id;
            u.order.targetPos = { x: closerThreat.x, z: closerThreat.z };
            u.assignedSlotTargetId = null;
            u.waypoints = this.findUnitPath(u, closerThreat.x, closerThreat.z);
            return;
          }
        }
      }
    }

    const dist = Math.hypot(target.x - u.x, target.z - u.z);
    const canPossess =
      u.kind === 'demon_akuryo' &&
      !u.possessionUsed &&
      u.possessingTargetId == null &&
      target.hp > 0 &&
      target.team !== u.team &&
      this.areTeamsHostile(u.team, target.team) &&
      this.sunmoPeaceTimer <= 0 &&
      target.team !== NEUTRAL_TEAM_EDOIA &&
      target.team !== NEUTRAL_TEAM_QUEST &&
      target.possessedByTeam === undefined &&
      target.beingPossessedById == null &&
      target.kind !== 'demon_akuryo' &&
      target.kind !== 'kansai_dragon' &&
      target.kind !== 'daimyo' &&
      !UNITS[target.kind].isAltarHero &&
      !this.isAirborneUnit(target) &&
      target.devouredByHeroId == null &&
      (target.invulnerableTimer ?? 0) <= 0;

    const possessTriggerDist = Math.max(3.6, u.radius + target.radius + 2.2);
    if (canPossess && dist <= possessTriggerDist) {
      this.cancelPendingAttack(u);
      this.cancelPendingAttack(target);
      u.possessingTargetId = target.id;
      u.possessProgress = 0;
      u.possessStartPos = { x: u.x, z: u.z };
      u.vx = 0;
      u.vz = 0;
      u.waypoints = [];
      u.rotation = Math.atan2(target.x - u.x, target.z - u.z);
      u.animState = 'Attack';

      target.beingPossessedById = u.id;
      target.stunTimer = Math.max(target.stunTimer ?? 0, 0.78);
      target.vx = 0;
      target.vz = 0;

      this.events.push({
        type: 'demon_possess_start',
        team: u.team,
        pos: { x: u.x, y: u.y + 1.0, z: u.z },
        entityId: u.id,
        detail: String(target.id),
      });
      return;
    }

    const effRange = canPossess
      ? possessTriggerDist
      : this.getEffectiveUnitRange(u) + target.radius + u.radius;
    const minRange = UNITS[u.kind].minRange;
    const isMelee = !UNITS[u.kind].projectileKind;

    // Commit to an already-started swing unless target moved well outside lunge range,
    // and keep closing distance on melee targets while attackCooldown ticks down!
    const holdRange = u.pendingAttackTimer !== undefined ? effRange + (isMelee ? 1.15 : 0.65) : effRange;
    const shouldCloseIn =
      dist > holdRange ||
      (isMelee && u.stance !== 'stand_ground' && u.attackCooldown > 0 && u.pendingAttackTimer === undefined && dist > effRange * 0.55);

    if (shouldCloseIn) {
      if (u.stance === 'stand_ground') {
        this.cancelPendingAttack(u);
        u.assignedSlotTargetId = null;
        u.assignedSlotTimer = 0;
        if (!this.popNextQueuedOrder(u)) {
          u.order = { kind: 'idle' };
          u.animState = 'Idle';
        }
        return;
      }

      if (isMelee && !canPossess && dist <= effRange + 6.5) {
        const slotDist = Math.max(u.radius + target.radius + 0.15, effRange * 0.82);
        if (
          u.assignedSlotTargetId !== target.id ||
          u.assignedSlotAngle === undefined ||
          (u.assignedSlotTimer ?? 0) <= 0
        ) {
          this.ensureUnitSpatialHash();
          const baseAng = Math.atan2(u.z - target.z, u.x - target.x);
          let bestAng = baseAng;
          let bestScore = Infinity;
          const dim = this.hashGridDim;
          const invCell = 1 / this.hashCellSize;
          const scanR = slotDist + 2.2;
          const minCx = clamp(Math.floor((target.x - scanR + MAP_HALF) * invCell), 0, dim - 1);
          const maxCx = clamp(Math.floor((target.x + scanR + MAP_HALF) * invCell), 0, dim - 1);
          const minCz = clamp(Math.floor((target.z - scanR + MAP_HALF) * invCell), 0, dim - 1);
          const maxCz = clamp(Math.floor((target.z + scanR + MAP_HALF) * invCell), 0, dim - 1);
          const slotCount = 8;
          for (let s = 0; s < slotCount; s++) {
            const offsetAng = (s * Math.PI * 2) / slotCount;
            const candAng = baseAng + offsetAng;
            const sx = clamp(target.x + Math.cos(candAng) * slotDist, -MAP_HALF + 2, MAP_HALF - 2);
            const sz = clamp(target.z + Math.sin(candAng) * slotDist, -MAP_HALF + 2, MAP_HALF - 2);
            if (!this.isUnitFlying(u) && !this.nav.isWorldWalkable(sx, sz)) continue;
            let angDiff = Math.abs(offsetAng);
            if (angDiff > Math.PI) angDiff = Math.PI * 2 - angDiff;
            let penalty = angDiff * 1.1;
            for (let gz = minCz; gz <= maxCz; gz++) {
              const rowBase = gz * dim;
              for (let gx = minCx; gx <= maxCx; gx++) {
                for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
                  const ally = this.units[idx]!;
                  if (ally.id === u.id || ally.team !== u.team || ally.hp <= 0 || ally.garrisonedInId !== null) {
                    continue;
                  }
                  if (ally.assignedSlotTargetId === target.id && ally.assignedSlotAngle !== undefined) {
                    let diff = Math.abs(ally.assignedSlotAngle - candAng) % (Math.PI * 2);
                    if (diff > Math.PI) diff = Math.PI * 2 - diff;
                    if (diff < Math.PI / 5) penalty += 3.5;
                  }
                  const adx = ally.x - sx;
                  const adz = ally.z - sz;
                  const minSep = u.radius + ally.radius + 0.15;
                  if (adx * adx + adz * adz < minSep * minSep) {
                    penalty += 2.5;
                  }
                }
              }
            }
            if (penalty < bestScore) {
              bestScore = penalty;
              bestAng = candAng;
            }
          }
          u.assignedSlotTargetId = target.id;
          u.assignedSlotAngle = bestAng;
          u.assignedSlotTimer = 0.85;
        }
        const slotX = clamp(target.x + Math.cos(u.assignedSlotAngle) * slotDist, -MAP_HALF + 2, MAP_HALF - 2);
        const slotZ = clamp(target.z + Math.sin(u.assignedSlotAngle) * slotDist, -MAP_HALF + 2, MAP_HALF - 2);
        if (this.isUnitFlying(u) || this.nav.isWorldWalkable(slotX, slotZ)) {
          this.moveUnitTowardPoint(u, slotX, slotZ, dt, true);
        } else {
          this.moveUnitTowardPoint(u, target.x, target.z, dt, true);
        }
      } else {
        this.moveUnitTowardPoint(u, target.x, target.z, dt, true);
      }
      return;
    }

    if (minRange > 0 && dist < minRange) {
      this.cancelPendingAttack(u);
      u.vx = 0;
      u.vz = 0;
      u.chargeTimer = 0;
      u.isCharged = false;
      u.animState = 'Idle';
      return;
    }

    this.performUnitAttackOnUnit(u, target);
  }

  private tickUnitAttackBuilding(u: UnitEntity, dt: number): void {
    const target = this.buildings.find((b) => b.id === u.order.targetId && b.hp > 0);
    if (!target) {
      this.cancelPendingAttack(u);
      if (!this.popNextQueuedOrder(u)) {
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
      }
      return;
    }

    if (u.stance === 'defensive' && !u.order.isManualTarget && u.leashOrigin) {
      const maxLeash = Math.max(10.0, this.getEffectiveUnitRange(u) + 6.0);
      if (Math.hypot(u.x - u.leashOrigin.x, u.z - u.leashOrigin.z) > maxLeash) {
        this.cancelPendingAttack(u);
        u.order = {
          kind: 'move',
          targetPos: { x: u.leashOrigin.x, z: u.leashOrigin.z },
        };
        u.waypoints = this.findUnitPath(u, u.leashOrigin.x, u.leashOrigin.z);
        return;
      }
    }

    const effRange = this.getEffectiveUnitRange(u) + target.radius + u.radius;
    const minRange = UNITS[u.kind].minRange;
    const dist = Math.hypot(target.x - u.x, target.z - u.z);

    if (dist > effRange) {
      if (u.stance === 'stand_ground') {
        this.cancelPendingAttack(u);
        if (!this.popNextQueuedOrder(u)) {
          u.order = { kind: 'idle' };
          u.animState = 'Idle';
        }
        return;
      }
      this.moveUnitTowardPoint(u, target.x, target.z, dt, true);
      return;
    }

    if (minRange > 0 && dist < minRange) {
      this.cancelPendingAttack(u);
      u.vx = 0;
      u.vz = 0;
      u.chargeTimer = 0;
      u.isCharged = false;
      u.animState = 'Idle';
      return;
    }

    this.performUnitAttackOnBuilding(u, target);
  }

  private tickUnitAttackAnimal(u: UnitEntity, dt: number): void {
    const animal = this.animals.find((a) => a.id === u.order.targetId);
    if (!animal || animal.isSacred || (animal.dead && animal.foodRemaining <= 0)) {
      this.cancelPendingAttack(u);
      u.gatherTool = null;
      if (!this.popNextQueuedOrder(u)) {
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
      }
      return;
    }

    if (animal.dead) {
      this.cancelPendingAttack(u);
      if (UNITS[u.kind].canGather && animal.foodRemaining > 0) {
        u.order.kind = 'gather';
        u.lastGatherNodeId = animal.id;
      } else if (!this.popNextQueuedOrder(u)) {
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
      }
      return;
    }

    if (u.order.isManualTarget === false && u.leashOrigin && u.kind !== 'villager') {
      const maxAnimalLeash = u.stance === 'defensive' ? 12.0 : 18.0;
      if (Math.hypot(u.x - u.leashOrigin.x, u.z - u.leashOrigin.z) > maxAnimalLeash) {
        this.cancelPendingAttack(u);
        u.order = {
          kind: 'move',
          targetPos: { x: u.leashOrigin.x, z: u.leashOrigin.z },
        };
        u.waypoints = this.findUnitPath(u, u.leashOrigin.x, u.leashOrigin.z);
        return;
      }
    }

    const isVillagerHunter = u.kind === 'villager';
    const effRange = isVillagerHunter
      ? 7.6 + animal.radius + u.radius
      : this.getEffectiveUnitRange(u) + animal.radius + u.radius + 0.4;
    const dist = Math.hypot(animal.x - u.x, animal.z - u.z);
    if (dist > effRange) {
      if (u.stance === 'stand_ground' && !isVillagerHunter) {
        this.cancelPendingAttack(u);
        if (!this.popNextQueuedOrder(u)) {
          u.order = { kind: 'idle' };
          u.animState = 'Idle';
        }
        return;
      }
      this.moveUnitTowardPoint(u, animal.x, animal.z, dt, true);
      return;
    }

    const stats = UNITS[u.kind];
    const rate = isVillagerHunter ? 1.35 : this.getEffectiveAttackRate(u);
    u.vx = 0;
    u.vz = 0;
    u.gatherTool = isVillagerHunter ? 'spear' : null;
    u.rotation = Math.atan2(animal.x - u.x, animal.z - u.z);

    if (u.attackCooldown <= 0 && u.pendingAttackTimer === undefined) {
      u.attackSeq++;
      u.animState = !stats.projectileKind && !isVillagerHunter && u.attackSeq % 2 === 0 ? 'Attack2' : 'Attack';
      u.pendingAttackTimer = isVillagerHunter ? 0.34 : rate * (stats.hitTiming ?? 0.35);
      u.pendingAttackTargetId = animal.id;
      u.pendingAttackTargetType = 'animal';
    } else if (u.pendingAttackTimer !== undefined) {
      u.animState = !stats.projectileKind && !isVillagerHunter && u.attackSeq > 0 && u.attackSeq % 2 === 0 ? 'Attack2' : 'Attack';
    } else {
      u.animState = 'Idle';
    }
  }

  private tickUnitGarrison(u: UnitEntity, dt: number): void {
    const bldg = this.buildings.find((b) => b.id === u.order.targetId && b.hp > 0 && b.isConstructed);
    if (!bldg) {
      if (!this.popNextQueuedOrder(u)) {
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
      }
      return;
    }

    const cap = BUILDINGS[bldg.kind].garrisonCap;
    if (bldg.garrisonedUnitIds.length >= cap) {
      if (!this.popNextQueuedOrder(u)) {
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
      }
      return;
    }

    const reachDist = bldg.radius + u.radius + 1.2;
    const dist = Math.hypot(bldg.x - u.x, bldg.z - u.z);
    if (dist > reachDist) {
      if (u.waypoints.length === 0) {
        u.waypoints = this.findUnitPath(u, bldg.x, bldg.z);
      }
      this.followWaypoints(u, dt, true);
      return;
    }

    u.garrisonedInId = bldg.id;
    u.selected = false;
    u.vx = 0;
    u.vz = 0;
    u.gatherTool = null;
    this.cancelPendingAttack(u);
    u.orderQueue = [];
    u.order = { kind: 'idle' };
    u.waypoints = [];
    u.animState = 'Idle';
    bldg.garrisonedUnitIds.push(u.id);
  }

  private getEffectiveAttackRate(u: UnitEntity): number {
    let rate = UNITS[u.kind].attackRate;
    if (u.buffTimer && u.buffTimer > 0) rate /= 1.3;
    if (u.solarBuffTimer && u.solarBuffTimer > 0) rate /= 1.4; // Dzumamoto Solar Zenith +40% attack speed!
    return rate;
  }

  /** Tight, realistic animation-synced windup before projectile launch / melee impact (fixes 3s delayed shots!). */
  private getAttackWindupSeconds(u: UnitEntity, rate: number): number {
    const stats = UNITS[u.kind];
    if (u.kind === 'ozutsu') return Math.min(rate * 0.3, 0.48); // Fuse ignition -> instant cannon boom + recoil!
    if (u.kind === 'teppo' || u.kind === 'oda_tanegashima') return Math.min(rate * 0.3, 0.30);
    if (u.kind === 'shinobi' || u.kind === 'iga_jonin') return Math.min(rate * 0.3, 0.22);
    if (stats.projectileKind) return Math.min(rate * 0.35, 0.36);
    return Math.min(0.42, rate * (stats.hitTiming ?? 0.35));
  }

  /** How long the Attack animation clip visibly plays before returning to ready/reload Idle stance. */
  private getAttackAnimWindow(u: UnitEntity, rate: number): number {
    const stats = UNITS[u.kind];
    if (u.kind === 'ozutsu') return 1.15;
    if (stats.projectileKind) return Math.min(rate, 0.88);
    return Math.min(rate, 0.92);
  }

  private applyAttackCooldownOnFire(u: UnitEntity): void {
    const rate = u.kind === 'villager' ? 1.35 : this.getEffectiveAttackRate(u);
    const windup = u.kind === 'villager' ? 0.34 : this.getAttackWindupSeconds(u, rate);
    const jitter = this.rng() * 0.08 - 0.03; // [-0.03, +0.05]s seeded micro delay
    u.attackCooldown = Math.max(0.12, rate - windup + jitter);
  }

  private performUnitAttackOnUnit(u: UnitEntity, target: UnitEntity): void {
    if (this.sunmoPeaceTimer > 0 || !this.areTeamsHostile(u.team, target.team)) {
      u.animState = 'Idle';
      return;
    }
    const stats = UNITS[u.kind];
    const rate = this.getEffectiveAttackRate(u);
    u.vx = 0;
    u.vz = 0;
    u.gatherTool = null;
    u.rotation = Math.atan2(target.x - u.x, target.z - u.z);

    if (u.attackCooldown <= 0 && u.pendingAttackTimer === undefined) {
      u.attackSeq++;
      const useAlt =
        u.kind === 'hero_shiro' && (u.shiroDismountedTimer ?? 0) <= 0
          ? u.attackSeq % 2 === 0
          : !stats.projectileKind && u.attackSeq % 2 === 0;
      u.animState = useAlt ? 'Attack2' : 'Attack';
      u.pendingAttackTimer = this.getAttackWindupSeconds(u, rate);
      u.pendingAttackTargetId = target.id;
      u.pendingAttackTargetType = 'unit';
    } else if (u.pendingAttackTimer === undefined) {
      const windup = this.getAttackWindupSeconds(u, rate);
      const postFireCd = Math.max(0.12, rate - windup);
      const elapsedSinceShot = Math.max(0, postFireCd - u.attackCooldown);
      const recoveryWindow = Math.max(0.15, this.getAttackAnimWindow(u, rate) - windup);
      if (elapsedSinceShot > recoveryWindow) {
        // Reload / recovery stance between shots — never loop phantom firing animations!
        u.animState = 'Idle';
      }
    }
  }

  private performUnitAttackOnBuilding(u: UnitEntity, target: BuildingEntity): void {
    if (this.sunmoPeaceTimer > 0 || !this.areTeamsHostile(u.team, target.team)) {
      u.animState = 'Idle';
      return;
    }
    const stats = UNITS[u.kind];
    const rate = this.getEffectiveAttackRate(u);
    u.vx = 0;
    u.vz = 0;
    u.gatherTool = null;
    u.rotation = Math.atan2(target.x - u.x, target.z - u.z);

    if (u.attackCooldown <= 0 && u.pendingAttackTimer === undefined) {
      u.attackSeq++;
      const useAlt =
        u.kind === 'hero_shiro' && (u.shiroDismountedTimer ?? 0) <= 0
          ? u.attackSeq % 2 === 0
          : !stats.projectileKind && u.attackSeq % 2 === 0;
      u.animState = useAlt ? 'Attack2' : 'Attack';
      u.pendingAttackTimer = this.getAttackWindupSeconds(u, rate);
      u.pendingAttackTargetId = target.id;
      u.pendingAttackTargetType = 'building';
    } else if (u.pendingAttackTimer === undefined) {
      const windup = this.getAttackWindupSeconds(u, rate);
      const postFireCd = Math.max(0.12, rate - windup);
      const elapsedSinceShot = Math.max(0, postFireCd - u.attackCooldown);
      const recoveryWindow = Math.max(0.15, this.getAttackAnimWindow(u, rate) - windup);
      if (elapsedSinceShot > recoveryWindow) {
        u.animState = 'Idle';
      }
    }
  }

  private getProjectileFireEventType(kind: ProjectileKind): SimEventType {
    switch (kind) {
      case 'boulder':
        return 'ozutsu_fired';
      case 'musket_ball':
        return 'musket_fired';
      case 'shuriken':
        return 'shuriken_fired';
      case 'dragon_fireball':
        return 'hero_dragon_fireball';
      case 'arrow':
      case 'shiro_arrow':
      case 'spirit_bolt':
      default:
        return 'arrow_fired';
    }
  }

  private getProjectileArcHeight(kind: ProjectileKind, isBuildingTarget: boolean): number {
    if (kind === 'boulder') return isBuildingTarget ? 8.5 : 7.5;
    if (kind === 'arrow' || kind === 'shiro_arrow') return isBuildingTarget ? 2.0 : 1.7;
    if (kind === 'hunting_spear') return 1.35;
    if (kind === 'dragon_fireball') return 1.1;
    return 0;
  }

  private resolvePendingUnitAttack(u: UnitEntity): void {
    const targetId = u.pendingAttackTargetId;
    const targetType = u.pendingAttackTargetType;
    u.pendingAttackTargetId = null;
    u.pendingAttackTargetType = null;
    if (targetId == null || !targetType) return;

    const stats = UNITS[u.kind];

    if (targetType === 'animal') {
      const animal = this.animals.find((a) => a.id === targetId && !a.dead);
      if (!animal || animal.isSacred) return;
      this.applyAttackCooldownOnFire(u);
      const { damage } = this.computeUnitAttackOutput(u, null);

      if (u.kind === 'villager') {
        // Villagers throw hunting spears at wildlife from range!
        this.spawnProjectile({
          kind: 'hunting_spear',
          team: u.team,
          damage: Math.max(8, damage),
          damageType: 'pierce',
          bonusVsBuilding: 0,
          splashRadius: 0,
          startPos: { x: u.x, y: u.y + 1.45, z: u.z },
          targetPos: { x: animal.x, y: animal.y + 0.85, z: animal.z },
          targetId: animal.id,
          targetType: 'animal',
          speed: 22,
          arcHeight: 1.35,
        });
        this.events.push({
          type: 'arrow_fired',
          team: u.team,
          pos: { x: u.x, y: u.y + 1.45, z: u.z },
          entityId: u.id,
          detail: 'hunting_spear',
        });
        return;
      }

      if (stats.projectileKind) {
        this.spawnProjectile({
          kind: stats.projectileKind,
          team: u.team,
          damage,
          damageType: stats.damageType,
          bonusVsBuilding: 0,
          splashRadius: 0,
          startPos: { x: u.x, y: u.y + 1.4, z: u.z },
          targetPos: { x: animal.x, y: animal.y + 0.9, z: animal.z },
          targetId: animal.id,
          targetType: 'animal',
          speed: stats.projectileSpeed ?? 26,
          arcHeight: this.getProjectileArcHeight(stats.projectileKind, false),
        });
        this.events.push({
          type:
            stats.projectileKind === 'musket_ball'
              ? 'musket_fired'
              : stats.projectileKind === 'shuriken'
                ? 'shuriken_fired'
                : stats.projectileKind === 'boulder'
                  ? 'ozutsu_fired'
                  : 'arrow_fired',
          team: u.team,
          pos: { x: u.x, y: u.y + 1.4, z: u.z },
          entityId: u.id,
        });
        return;
      }

      this.applyDamageToAnimal(animal, damage, u);
      return;
    }

    if (targetType === 'unit') {
      const target = this.units.find((t) => t.id === targetId && t.hp > 0 && t.garrisonedInId === null);
      if (!target) return;
      if (this.isAirborneUnit(target) && this.isMeleeOnlyAttacker(u.kind)) return;
      this.applyAttackCooldownOnFire(u);
      const out = this.computeUnitAttackOutput(u, target);
      let damage = out.damage;
      const bonusVsBuilding = out.bonusVsBuilding;

      // Shinobi / Iga Jonin shadow ambush: attacking breaks invisibility for +65% bonus ambush damage!
      if ((u.stealthTimer ?? 0) > 0) {
        u.stealthTimer = 0;
        damage = Math.round(damage * 1.65);
        this.events.push({
          type: 'iaido_crit',
          team: u.team,
          pos: { x: target.x, y: target.y + 1.0, z: target.z },
          entityId: u.id,
          detail: 'ambush',
        });
      }

      if (stats.projectileKind) {
        const burst = stats.burstCount ?? 1;
        const startY = u.y + 1.4;
        const targetY = target.y + 0.9;
        const rightX = Math.cos(u.rotation);
        const rightZ = -Math.sin(u.rotation);
        const fwdX = Math.sin(u.rotation);
        const fwdZ = Math.cos(u.rotation);
        const arcHeight = this.getProjectileArcHeight(stats.projectileKind, false);
        const isFlaming =
          u.kind === 'yumi' &&
          (this.players[u.team].age >= 3 || this.players[u.team].researchedTechs.includes('yumi_archery'));
        const projDamage = damage;
        const projBonusVsBldg = isFlaming ? bonusVsBuilding + 3 : bonusVsBuilding;

        for (let b = 0; b < burst; b++) {
          const offsetRatio = burst > 1 ? b - (burst - 1) * 0.5 : 0;
          const lateral = offsetRatio * 0.22;
          const forwardLag = -b * 0.45;
          const spreadTargetX = burst > 1 ? (this.rng() - 0.5) * 0.45 : 0;
          const spreadTargetZ = burst > 1 ? (this.rng() - 0.5) * 0.45 : 0;

          this.spawnProjectile({
            kind: stats.projectileKind,
            team: u.team,
            damage: projDamage,
            damageType: stats.damageType,
            bonusVsBuilding: projBonusVsBldg,
            splashRadius: stats.splashRadius ?? 0,
            startPos: {
              x: u.x + rightX * lateral + fwdX * forwardLag,
              y: startY,
              z: u.z + rightZ * lateral + fwdZ * forwardLag,
            },
            targetPos: {
              x: target.x + spreadTargetX,
              y: targetY,
              z: target.z + spreadTargetZ,
            },
            targetId: target.id,
            targetType: 'unit',
            speed: stats.projectileSpeed ?? 24,
            arcHeight,
            isFlaming: isFlaming || undefined,
            effectSlow: u.kind === 'iga_jonin' ? 2.2 : undefined,
            effectBurn: u.kind === 'iga_jonin' ? 2.6 : u.kind === 'kansai_dragon' ? 3.0 : undefined,
          });
        }
        this.events.push({
          type: isFlaming ? 'fire_arrow_fired' : this.getProjectileFireEventType(stats.projectileKind),
          team: u.team,
          pos: { x: u.x, y: startY, z: u.z },
          entityId: u.id,
        });

        // Mounted Shiro & Dragon Kansai simultaneous combat:
        // Shiro fires his bow AND if an enemy is within melee bite/claw reach, Kansai bites/claws them!
        if (u.kind === 'hero_shiro' && (u.shiroDismountedTimer ?? 0) <= 0) {
          const meleeReach = 3.05;
          let biteTarget: UnitEntity | null =
            Math.hypot(target.x - u.x, target.z - u.z) <= meleeReach + target.radius ? target : null;
          if (!biteTarget) {
            biteTarget = this.findNearestHostileUnit(u.x, u.z, u.team, meleeReach + 0.5, 0, false);
          }
          if (biteTarget && biteTarget.hp > 0) {
            const biteDmg = 20 + Math.floor(((u.heroLevel ?? 1) - 1) * 3.0);
            this.applyDamageToUnit(biteTarget, biteDmg, 'melee', u.team, 0.2);
            this.events.push({
              type: 'melee_hit',
              team: u.team,
              pos: { x: biteTarget.x, y: biteTarget.y + 1.0, z: biteTarget.z },
              entityId: u.id,
              detail: 'dragon_claw',
            });
          }
        }
      } else if ((u.kind === 'cavalry' || u.kind === 'takeda_akazonae') && u.isCharged) {
        u.isCharged = false;
        u.chargeTimer = 0;
        const isAkazonae = u.kind === 'takeda_akazonae';
        if (target.kind === 'ashigaru') {
          // Spear Wall Brace! Halts cavalry momentum, mitigates Akazonae charge by 50%, reflects 6 / 11 dmg, and cancels charge AoE
          const bracedDmg = isAkazonae ? Math.max(damage, Math.round((damage + 24) * 0.5)) : damage + 4;
          const reflectDmg = isAkazonae ? 6 : 11;
          this.applyDamageToUnit(target, bracedDmg, stats.damageType, u.team, 0.25);
          this.applyKnockback(target, u.x, u.z, 1.5);
          this.applyDamageToUnit(u, reflectDmg, 'melee', target.team, 0.28);
          this.applyKnockback(u, target.x, target.z, isAkazonae ? 2.0 : 2.5);
          this.events.push({
            type: 'parry_clash',
            team: target.team,
            pos: {
              x: (u.x + target.x) * 0.5,
              y: Math.max(u.y, target.y) + 0.9,
              z: (u.z + target.z) * 0.5,
            },
            entityId: target.id,
            detail: 'spear_brace',
          });
        } else {
          const chargeDamage = damage + (isAkazonae ? 24 : 16);
          const splashRad = isAkazonae ? 2.4 : 1.8;
          this.applyDamageToUnit(target, chargeDamage, stats.damageType, u.team, 0.32);
          this.applyKnockback(target, u.x, u.z, isAkazonae ? 8.4 : 7.2);
          if (isAkazonae) {
            target.stunTimer = Math.max(target.stunTimer ?? 0, 1.05);
            target.burnTimer = Math.max(target.burnTimer ?? 0, 2.8);
          }
          const splashDmg = Math.max(1, Math.round(chargeDamage * (isAkazonae ? 0.45 : 0.35)));
          this.ensureUnitSpatialHash();
          const dim = this.hashGridDim;
          const invCell = 1 / this.hashCellSize;
          const minCx = clamp(Math.floor((target.x - splashRad + MAP_HALF) * invCell), 0, dim - 1);
          const maxCx = clamp(Math.floor((target.x + splashRad + MAP_HALF) * invCell), 0, dim - 1);
          const minCz = clamp(Math.floor((target.z - splashRad + MAP_HALF) * invCell), 0, dim - 1);
          const maxCz = clamp(Math.floor((target.z + splashRad + MAP_HALF) * invCell), 0, dim - 1);
          for (let gz = minCz; gz <= maxCz; gz++) {
            const rowBase = gz * dim;
            for (let gx = minCx; gx <= maxCx; gx++) {
              for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
                const other = this.units[idx]!;
                if (
                  other.id === target.id ||
                  other.hp <= 0 ||
                  other.garrisonedInId !== null ||
                  !this.areTeamsHostile(u.team, other.team) ||
                  other.team === NEUTRAL_TEAM_EDOIA ||
                  other.team === NEUTRAL_TEAM_PEASANTS ||
                  other.team === NEUTRAL_TEAM_QUEST ||
                  this.isAirborneUnit(other)
                ) {
                  continue;
                }
                if (Math.hypot(other.x - target.x, other.z - target.z) <= splashRad) {
                  this.applyDamageToUnit(other, splashDmg, stats.damageType, u.team, 0.24);
                  this.applyKnockback(other, u.x, u.z, isAkazonae ? 5.6 : 4.5);
                  if (isAkazonae) {
                    other.stunTimer = Math.max(other.stunTimer ?? 0, 0.85);
                    other.burnTimer = Math.max(other.burnTimer ?? 0, 2.4);
                  }
                }
              }
            }
          }
          this.events.push({
            type: 'charge_impact',
            team: u.team,
            pos: { x: target.x, y: target.y + 0.9, z: target.z },
            entityId: u.id,
            detail: String(target.id),
          });
        }
      } else {
        let handledSpecial = false;
        if (u.kind === 'hero_onijutsu') {
          // Demon Onijutsu innate Fire Element: fiery cleave + burn on every hit, blazing quake every 3rd hit!
          u.comboCount = (u.comboCount ?? 0) + 1;
          const isFireSlam = u.comboCount % 3 === 0;
          const mainDmg = isFireSlam ? Math.round(damage * 1.45) : damage;
          const cleaveRad = isFireSlam ? 3.2 : 2.1;
          this.applyDamageToUnit(target, mainDmg, stats.damageType, u.team, 0.32);
          target.burnTimer = Math.max(target.burnTimer ?? 0, 3.2);
          this.applyKnockback(target, u.x, u.z, isFireSlam ? 6.8 : 3.2);

          this.ensureUnitSpatialHash();
          const dim = this.hashGridDim;
          const invCell = 1 / this.hashCellSize;
          const minCx = clamp(Math.floor((target.x - cleaveRad + MAP_HALF) * invCell), 0, dim - 1);
          const maxCx = clamp(Math.floor((target.x + cleaveRad + MAP_HALF) * invCell), 0, dim - 1);
          const minCz = clamp(Math.floor((target.z - cleaveRad + MAP_HALF) * invCell), 0, dim - 1);
          const maxCz = clamp(Math.floor((target.z + cleaveRad + MAP_HALF) * invCell), 0, dim - 1);
          for (let gz = minCz; gz <= maxCz; gz++) {
            const rowBase = gz * dim;
            for (let gx = minCx; gx <= maxCx; gx++) {
              for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
                const other = this.units[idx]!;
                if (
                  other.id === target.id ||
                  other.hp <= 0 ||
                  other.garrisonedInId !== null ||
                  !this.areTeamsHostile(u.team, other.team) ||
                  other.team === NEUTRAL_TEAM_EDOIA ||
                  other.team === NEUTRAL_TEAM_PEASANTS ||
                  other.team === NEUTRAL_TEAM_QUEST ||
                  this.isAirborneUnit(other)
                ) {
                  continue;
                }
                if (Math.hypot(other.x - target.x, other.z - target.z) <= cleaveRad) {
                  this.applyDamageToUnit(other, Math.round(mainDmg * 0.48), stats.damageType, u.team, 0.24);
                  other.burnTimer = Math.max(other.burnTimer ?? 0, 2.6);
                  if (isFireSlam) {
                    this.applyKnockback(other, u.x, u.z, 4.8);
                  }
                }
              }
            }
          }
          this.events.push({
            type: isFireSlam ? 'yokai_oni_slam' : 'iaido_crit',
            team: u.team,
            pos: { x: target.x, y: target.y + 1.0, z: target.z },
            entityId: u.id,
            detail: isFireSlam ? 'quake' : 'onijutsu',
          });
          handledSpecial = true;
        } else if (u.kind === 'samurai' || u.kind === 'tokugawa_hatamoto') {
          u.comboCount = (u.comboCount ?? 0) + 1;
          if (u.comboCount % 3 === 0) {
            handledSpecial = true;
            this.applyDamageToUnit(target, Math.round(damage * 1.75), stats.damageType, u.team, 0.32);
            this.applyKnockback(target, u.x, u.z, 4.6);

            const cleaveTargets: Array<{ unit: UnitEntity; dist: number }> = [];
            const cleaveR = 2.1;
            this.ensureUnitSpatialHash();
            const dim = this.hashGridDim;
            const invCell = 1 / this.hashCellSize;
            const minCx = clamp(Math.floor((target.x - cleaveR + MAP_HALF) * invCell), 0, dim - 1);
            const maxCx = clamp(Math.floor((target.x + cleaveR + MAP_HALF) * invCell), 0, dim - 1);
            const minCz = clamp(Math.floor((target.z - cleaveR + MAP_HALF) * invCell), 0, dim - 1);
            const maxCz = clamp(Math.floor((target.z + cleaveR + MAP_HALF) * invCell), 0, dim - 1);
            for (let gz = minCz; gz <= maxCz; gz++) {
              const rowBase = gz * dim;
              for (let gx = minCx; gx <= maxCx; gx++) {
                for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
                  const other = this.units[idx]!;
                  if (
                    other.id === target.id ||
                    other.hp <= 0 ||
                    other.garrisonedInId !== null ||
                    !this.areTeamsHostile(u.team, other.team) ||
                    other.team === NEUTRAL_TEAM_EDOIA ||
                    other.team === NEUTRAL_TEAM_PEASANTS ||
                    other.team === NEUTRAL_TEAM_QUEST ||
                    this.isAirborneUnit(other)
                  ) {
                    continue;
                  }
                  const d = Math.hypot(other.x - target.x, other.z - target.z);
                  if (d <= cleaveR) {
                    cleaveTargets.push({ unit: other, dist: d });
                  }
                }
              }
            }
            cleaveTargets.sort((a, b) => a.dist - b.dist);
            const cleaveDmg = Math.round(damage * 0.55);
            for (let k = 0; k < Math.min(2, cleaveTargets.length); k++) {
              const ct = cleaveTargets[k]!.unit;
              this.applyDamageToUnit(ct, cleaveDmg, stats.damageType, u.team, 0.24);
              this.applyKnockback(ct, u.x, u.z, 3.0);
            }

            this.events.push({
              type: 'iaido_crit',
              team: u.team,
              pos: { x: target.x, y: target.y + 1.0, z: target.z },
              entityId: u.id,
              detail: String(target.id),
            });
          }
        } else if (u.kind === 'demon_jorogumo') {
          // Jorogumo 5-Target Simultaneous Impale + Venom Poison!
          handledSpecial = true;
          const extras: Array<{ unit: UnitEntity; dist: number }> = [];
          const impaleScanR = 4.5;
          this.ensureUnitSpatialHash();
          const dim = this.hashGridDim;
          const invCell = 1 / this.hashCellSize;
          const minCx = clamp(Math.floor((u.x - impaleScanR + MAP_HALF) * invCell), 0, dim - 1);
          const maxCx = clamp(Math.floor((u.x + impaleScanR + MAP_HALF) * invCell), 0, dim - 1);
          const minCz = clamp(Math.floor((u.z - impaleScanR + MAP_HALF) * invCell), 0, dim - 1);
          const maxCz = clamp(Math.floor((u.z + impaleScanR + MAP_HALF) * invCell), 0, dim - 1);
          for (let gz = minCz; gz <= maxCz; gz++) {
            const rowBase = gz * dim;
            for (let gx = minCx; gx <= maxCx; gx++) {
              for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
                const other = this.units[idx]!;
                if (
                  other.id === target.id ||
                  other.hp <= 0 ||
                  other.garrisonedInId !== null ||
                  !this.areTeamsHostile(u.team, other.team) ||
                  other.team === NEUTRAL_TEAM_EDOIA ||
                  other.team === NEUTRAL_TEAM_PEASANTS ||
                  this.isAirborneUnit(other)
                ) {
                  continue;
                }
                const d = Math.hypot(other.x - u.x, other.z - u.z);
                if (d <= 3.6 + other.radius * 0.35) {
                  extras.push({ unit: other, dist: d });
                }
              }
            }
          }
          extras.sort((a, b) => a.dist - b.dist);
          const impaledTargets: UnitEntity[] = [target];
          for (let k = 0; k < Math.min(4, extras.length); k++) {
            impaledTargets.push(extras[k]!.unit);
          }

          for (let k = 0; k < impaledTargets.length; k++) {
            const imp = impaledTargets[k]!;
            const impDmg =
              k === 0
                ? damage
                : Math.max(1, Math.round(this.computeUnitAttackOutput(u, imp).damage * 0.8));
            this.applyDamageToUnit(imp, impDmg, stats.damageType, u.team, 0.28);
            if (imp.hp > 0 && (imp.invulnerableTimer ?? 0) <= 0) {
              imp.poisonTimer = 6.0;
              imp.poisonDps = 7;
              imp.poisonSourceTeam = u.team;
              imp.poisonTickTimer = Math.min(imp.poisonTickTimer ?? 0.5, 0.5);
            }
          }

          const coordList = impaledTargets
            .map((t) => `${t.x.toFixed(2)},${(t.y + 0.9).toFixed(2)},${t.z.toFixed(2)}`)
            .join(';');
          this.events.push({
            type: 'demon_jorogumo_impale',
            team: u.team,
            pos: { x: target.x, y: target.y + 0.9, z: target.z },
            entityId: u.id,
            detail: coordList,
          });
        } else if (u.kind === 'demon_suuiba') {
          // Suuiba AoE Blood Cleave (2.9m, 75% splash) + 55% Total Damage Blood-Drain Heal!
          handledSpecial = true;
          let totalDealt = 0;
          const prevPrimaryHp = target.hp;
          this.applyDamageToUnit(target, damage, stats.damageType, u.team, 0.28);
          totalDealt += Math.max(0, prevPrimaryHp - target.hp);

          const cleaveScanR = 3.8;
          this.ensureUnitSpatialHash();
          const dim = this.hashGridDim;
          const invCell = 1 / this.hashCellSize;
          const minCx = clamp(Math.floor((target.x - cleaveScanR + MAP_HALF) * invCell), 0, dim - 1);
          const maxCx = clamp(Math.floor((target.x + cleaveScanR + MAP_HALF) * invCell), 0, dim - 1);
          const minCz = clamp(Math.floor((target.z - cleaveScanR + MAP_HALF) * invCell), 0, dim - 1);
          const maxCz = clamp(Math.floor((target.z + cleaveScanR + MAP_HALF) * invCell), 0, dim - 1);
          for (let gz = minCz; gz <= maxCz; gz++) {
            const rowBase = gz * dim;
            for (let gx = minCx; gx <= maxCx; gx++) {
              for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
                const other = this.units[idx]!;
                if (
                  other.id === target.id ||
                  other.hp <= 0 ||
                  other.garrisonedInId !== null ||
                  !this.areTeamsHostile(u.team, other.team) ||
                  other.team === NEUTRAL_TEAM_EDOIA ||
                  other.team === NEUTRAL_TEAM_PEASANTS ||
                  this.isAirborneUnit(other)
                ) {
                  continue;
                }
                if (Math.hypot(other.x - target.x, other.z - target.z) <= 2.9 + other.radius * 0.35) {
                  const cleaveDmg = Math.max(1, Math.round(this.computeUnitAttackOutput(u, other).damage * 0.75));
                  const prevOtherHp = other.hp;
                  this.applyDamageToUnit(other, cleaveDmg, stats.damageType, u.team, 0.24);
                  totalDealt += Math.max(0, prevOtherHp - other.hp);
                }
              }
            }
          }

          if (totalDealt > 0) {
            u.hp = Math.min(u.maxHp, u.hp + Math.round(totalDealt * 0.55));
          }
          this.events.push({
            type: 'demon_suuiba_blood_nova',
            team: u.team,
            pos: { x: target.x, y: target.y + 0.9, z: target.z },
            entityId: u.id,
            detail: `${u.x.toFixed(2)},${(u.y + 1.0).toFixed(2)},${u.z.toFixed(2)}`,
          });
        }

        if (!handledSpecial) {
          this.applyDamageToUnit(target, damage, stats.damageType, u.team);
          this.events.push({
            type: 'melee_hit',
            team: u.team,
            pos: { x: target.x, y: target.y + 0.9, z: target.z },
            entityId: target.id,
          });
          const targetStats = UNITS[target.kind];
          if (
            u.kind !== 'villager' &&
            !targetStats.projectileKind &&
            target.kind !== 'villager' &&
            !targetStats.armorClasses.includes('siege') &&
            this.rng() < 0.3
          ) {
            this.events.push({
              type: 'parry_clash',
              team: u.team,
              pos: {
                x: (u.x + target.x) * 0.5,
                y: Math.max(u.y, target.y) + 0.95,
                z: (u.z + target.z) * 0.5,
              },
              entityId: u.id,
              detail: String(target.id),
            });
          }
        }
      }
      return;
    }

    if (targetType === 'building') {
      const target = this.buildings.find((b) => b.id === targetId && b.hp > 0);
      if (!target) return;
      this.applyAttackCooldownOnFire(u);
      const { damage, bonusVsBuilding } = this.computeUnitAttackOutput(u, null);

      if (stats.projectileKind) {
        const burst = stats.burstCount ?? 1;
        const startY = u.y + 1.4;
        const rightX = Math.cos(u.rotation);
        const rightZ = -Math.sin(u.rotation);
        const fwdX = Math.sin(u.rotation);
        const fwdZ = Math.cos(u.rotation);
        const arcHeight = this.getProjectileArcHeight(stats.projectileKind, true);
        const isFlaming =
          u.kind === 'yumi' &&
          (this.players[u.team].age >= 3 || this.players[u.team].researchedTechs.includes('yumi_archery'));
        const projDamage = damage;
        const projBonusVsBldg = isFlaming ? bonusVsBuilding + 3 : bonusVsBuilding;

        for (let b = 0; b < burst; b++) {
          const offsetRatio = burst > 1 ? b - (burst - 1) * 0.5 : 0;
          const lateral = offsetRatio * 0.25;
          const forwardLag = -b * 0.45;
          this.spawnProjectile({
            kind: stats.projectileKind,
            team: u.team,
            damage: projDamage,
            damageType: stats.damageType,
            bonusVsBuilding: projBonusVsBldg,
            splashRadius: stats.splashRadius ?? 0,
            startPos: {
              x: u.x + rightX * lateral + fwdX * forwardLag,
              y: startY,
              z: u.z + rightZ * lateral + fwdZ * forwardLag,
            },
            targetPos: {
              x: target.x + rightX * lateral * 0.4,
              y: target.y + 1.8,
              z: target.z + rightZ * lateral * 0.4,
            },
            targetId: target.id,
            targetType: 'building',
            speed: stats.projectileSpeed ?? 24,
            arcHeight,
            isFlaming: isFlaming || undefined,
          });
        }
        this.events.push({
          type: isFlaming ? 'fire_arrow_fired' : this.getProjectileFireEventType(stats.projectileKind),
          team: u.team,
          pos: { x: u.x, y: startY, z: u.z },
          entityId: u.id,
        });
      } else {
        if (u.kind === 'cavalry' || u.kind === 'takeda_akazonae') {
          u.isCharged = false;
          u.chargeTimer = 0;
        }
        this.applyDamageToBuilding(target, damage + bonusVsBuilding, stats.damageType, u.team);
        this.events.push({
          type: 'melee_hit',
          team: u.team,
          pos: { x: target.x, y: target.y + 1.2, z: target.z },
          entityId: target.id,
        });
      }
    }
  }

  private moveUnitTowardPoint(u: UnitEntity, tx: number, tz: number, dt: number, run: boolean): void {
    const lastWp = u.waypoints[u.waypoints.length - 1];
    if (!lastWp || Math.hypot(lastWp.x - tx, lastWp.z - tz) > 3.2) {
      u.waypoints = this.findUnitPath(u, tx, tz);
    }
    this.followWaypoints(u, dt, run);
  }

  private followWaypoints(u: UnitEntity, dt: number, run: boolean, separationWeight = 1.0): boolean {
    if (u.waypoints.length === 0) return true;

    this.cancelPendingAttack(u);
    u.gatherTool = null;

    const wp = u.waypoints[0]!;
    const dx = wp.x - u.x;
    const dz = wp.z - u.z;
    const dist = Math.hypot(dx, dz);

    const reachThresh = u.waypoints.length > 1 ? 0.9 : 0.55;
    if (dist <= reachThresh) {
      u.waypoints.shift();
      if (u.waypoints.length === 0) {
        return true;
      }
    }

    const nextWp = u.waypoints[0]!;
    const ndx = nextWp.x - u.x;
    const ndz = nextWp.z - u.z;
    const ndist = Math.hypot(ndx, ndz) || 1;
    const speed = this.getEffectiveUnitSpeed(u);

    const sep = this.computeLocalSeparation(u);
    const sepScale = 2.2 * separationWeight;
    const travelDirX = ndx / ndist;
    const travelDirZ = ndz / ndist;
    const desiredVx = travelDirX * speed + sep.x * sepScale;
    const desiredVz = travelDirZ * speed + sep.z * sepScale;

    const damp = dt > 0 ? 1 - Math.exp(-14 * dt) : 1;
    let vx = u.vx + (desiredVx - u.vx) * damp;
    let vz = u.vz + (desiredVz - u.vz) * damp;

    const totalSpeed = Math.hypot(vx, vz);
    if (totalSpeed > speed * 1.15) {
      const scale = (speed * 1.15) / totalSpeed;
      vx *= scale;
      vz *= scale;
    }

    const candX = clamp(u.x + vx * dt, -MAP_HALF + 2, MAP_HALF - 2);
    const candZ = clamp(u.z + vz * dt, -MAP_HALF + 2, MAP_HALF - 2);
    const flying = this.isUnitFlying(u);

    if (flying || this.nav.isWorldWalkable(candX, candZ)) {
      u.x = candX;
      u.z = candZ;
    } else if (this.nav.isWorldWalkable(candX, u.z)) {
      u.x = candX;
      vz = 0;
    } else if (this.nav.isWorldWalkable(u.x, candZ)) {
      u.z = candZ;
      vx = 0;
    } else {
      vx = 0;
      vz = 0;
      if ((u.replanCooldown ?? 0) <= 0) {
        u.replanCooldown = 0.35;
        const goal = u.waypoints[u.waypoints.length - 1]!;
        u.waypoints = this.findUnitPath(u, goal.x, goal.z);
      }
    }

    u.vx = vx;
    u.vz = vz;

    // Smooth movement facing: primary travel direction + minimal 15% separation to avoid jitter
    const faceX = travelDirX * speed + sep.x * sepScale * 0.15;
    const faceZ = travelDirZ * speed + sep.z * sepScale * 0.15;
    if (Math.hypot(faceX, faceZ) > 0.1) {
      const targetRot = Math.atan2(faceX, faceZ);
      u.rotation = lerpAngle(u.rotation, targetRot, Math.min(1, dt * 12));
    }

    // Cavalry & Takeda Akazonae charge buildup (Akazonae charges 2x faster!)
    if (u.kind === 'cavalry' || u.kind === 'takeda_akazonae') {
      const req = u.kind === 'takeda_akazonae' ? 0.75 : 1.45;
      if (run) {
        u.chargeTimer = Math.min(3.0, (u.chargeTimer ?? 0) + dt);
        if (u.chargeTimer >= req) {
          u.isCharged = true;
        }
      } else {
        u.chargeTimer = Math.max(0, (u.chargeTimer ?? 0) - dt * 2.0);
        if (u.chargeTimer < req) {
          u.isCharged = false;
        }
      }
    }

    u.animState = flying
      ? 'Fly'
      : u.order.kind === 'return_resource' && u.carryAmount > 0
        ? 'Carry'
        : run
          ? 'Run'
          : 'Walk';

    return false;
  }

  private updateAnimals(dt: number): void {
    this.amaterasuBlessingTimer = Math.max(0, this.amaterasuBlessingTimer - dt);

    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i]!;
      if (a.dead) {
        if (a.isSacred || a.kind === 'amaterasu_wolf') {
          a.dead = false;
          a.hp = a.maxHp;
        } else {
          a.animState = 'Death';
          continue;
        }
      }

      a.attackCooldown = Math.max(0, a.attackCooldown - dt);

      // Sacred White Wolf Amaterasu: peaceful patrol + blessing every 20s when friendly units pass within 9m
      if (a.kind === 'amaterasu_wolf') {
        a.hp = a.maxHp;
        a.isHostile = false;
        a.isSacred = true;

        if (this.amaterasuBlessingTimer <= 0) {
          let blessedTeam: TeamId | null = null;
          let bestDist = AMATERASU_BLESSING_RADIUS;
          for (let j = 0; j < this.units.length; j++) {
            const u = this.units[j]!;
            if (u.hp <= 0 || u.garrisonedInId !== null) continue;
            const d = Math.hypot(u.x - a.x, u.z - a.z);
            if (d <= bestDist) {
              bestDist = d;
              blessedTeam = u.team;
            }
          }

          if (blessedTeam !== null) {
            const rSq = AMATERASU_BLESSING_RADIUS * AMATERASU_BLESSING_RADIUS;
            for (let j = 0; j < this.units.length; j++) {
              const u = this.units[j]!;
              if (u.team !== blessedTeam || u.hp <= 0 || u.garrisonedInId !== null) continue;
              const dx = u.x - a.x;
              const dz = u.z - a.z;
              if (dx * dx + dz * dz <= rSq) {
                u.hp = Math.min(u.maxHp, u.hp + AMATERASU_HEAL_AMOUNT);
              }
            }
            const p = this.players[blessedTeam];
            p.spirit = Math.min(p.maxSpirit, p.spirit + AMATERASU_SPIRIT_BONUS);
            this.amaterasuBlessingTimer = AMATERASU_BLESSING_COOLDOWN;
            this.events.push({
              type: 'amaterasu_blessing',
              team: blessedTeam,
              pos: { x: a.x, y: a.y, z: a.z },
              entityId: a.id,
              detail: 'amaterasu_wolf',
            });
          }
        }

        if (a.targetPos) {
          const d = Math.hypot(a.targetPos.x - a.x, a.targetPos.z - a.z);
          if (d < 0.5) {
            a.targetPos = null;
            a.vx = 0;
            a.vz = 0;
            a.animState = 'Idle';
          } else {
            this.moveAnimalToward(a, a.targetPos.x, a.targetPos.z, 2.2, dt, 'Walk');
          }
        } else {
          a.vx = 0;
          a.vz = 0;
          a.animState = 'Idle';
          if (this.rng() < 0.02) {
            const ang = this.rng() * Math.PI * 2;
            const r = 2.0 + this.rng() * 4.0;
            const nx = clamp(a.homePos.x + Math.cos(ang) * r, -MAP_HALF + 4, MAP_HALF - 4);
            const nz = clamp(a.homePos.z + Math.sin(ang) * r, -MAP_HALF + 4, MAP_HALF - 4);
            if (this.nav.isWorldWalkable(nx, nz)) {
              a.targetPos = { x: nx, z: nz };
            }
          }
        }

        a.y = this.map.sampleHeight(a.x, a.z);
        continue;
      }

      // Japanese Mythological Yokai Guardians (Oni, Tengu, Kitsune, Kappa) guarding Treasure Shrines
      if (a.isMythic) {
        a.hitFlashTimer = Math.max(0, (a.hitFlashTimer ?? 0) - dt);
        a.specialCooldown = Math.max(0, (a.specialCooldown ?? 0) - dt);

        // ── KAPPA ACTIVE DEVOUR GRAPPLE (вгрызается в юнита, полностью оглушает и лечится) ──
        if (a.kind === 'kappa' && a.grappleTargetId != null) {
          const victim = this.units.find(
            (u) => u.id === a.grappleTargetId && u.hp > 0 && u.garrisonedInId === null
          );
          a.grappleTimer = (a.grappleTimer ?? 0) - dt;

          if (!victim || a.grappleTimer <= 0) {
            if (victim && victim.grappledByAnimalId === a.id) {
              victim.grappledByAnimalId = null;
              victim.stunTimer = Math.min(victim.stunTimer ?? 0, 0.12);
            }
            a.grappleTargetId = null;
            a.grappleTimer = 0;
            a.specialCooldown = 5.2;
            a.attackCooldown = 0.85;
          } else {
            // Keep Kappa locked directly onto victim's throat/chest, chewing relentlessly!
            const dxV = victim.x - a.x;
            const dzV = victim.z - a.z;
            const distV = Math.hypot(dxV, dzV);
            const latchDist = 0.72;
            if (distV > 0.05) {
              const nx = dxV / distV;
              const nz = dzV / distV;
              if (distV > latchDist + 0.08) {
                const pull = Math.min(distV - latchDist, dt * 8.5);
                a.x = clamp(a.x + nx * pull, -MAP_HALF + 3, MAP_HALF - 3);
                a.z = clamp(a.z + nz * pull, -MAP_HALF + 3, MAP_HALF - 3);
              }
              a.rotation = Math.atan2(nx, nz);
              victim.rotation = Math.atan2(-nx, -nz);
            }
            a.vx = 0;
            a.vz = 0;
            a.animState = 'Attack';
            victim.grappledByAnimalId = a.id;
            victim.stunTimer = Math.max(victim.stunTimer ?? 0, 0.35);

            a.grappleTickTimer = (a.grappleTickTimer ?? 0.5) - dt;
            if (a.grappleTickTimer <= 0) {
              a.grappleTickTimer = 0.55;
              this.applyDamageToUnit(victim, 11, 'melee', NEUTRAL_TEAM_SHUMON);
              // Devour lifesteal: Kappa heals while gnawing on victim
              a.hp = Math.min(a.maxHp, a.hp + 9);
              this.events.push({
                type: 'yokai_kappa_bite',
                team: NEUTRAL_TEAM_SHUMON,
                pos: {
                  x: (a.x + victim.x) * 0.5,
                  y: victim.y + 0.85,
                  z: (a.z + victim.z) * 0.5,
                },
                entityId: victim.id,
                detail: 'bite',
              });
              if (victim.hp <= 0) {
                victim.grappledByAnimalId = null;
                a.grappleTargetId = null;
                a.grappleTimer = 0;
                a.hp = Math.min(a.maxHp, a.hp + 16);
                a.specialCooldown = 4.0;
                a.targetUnitId = null;
              }
            }

            a.y = this.map.sampleHeight(a.x, a.z);
            continue;
          }
        }

        const distHome = Math.hypot(a.x - a.homePos.x, a.z - a.homePos.z);
        let target: UnitEntity | null =
          a.targetUnitId !== null
            ? (this.units.find(
                (u) =>
                  u.id === a.targetUnitId &&
                  u.hp > 0 &&
                  u.garrisonedInId === null &&
                  u.team !== NEUTRAL_TEAM_PEASANTS &&
                  u.kind !== 'peaceful_peasant' &&
                  u.team !== NEUTRAL_TEAM_EDOIA &&
                  u.team !== NEUTRAL_TEAM_QUEST &&
                  (u.stealthTimer ?? 0) <= 0
              ) ?? null)
            : null;

        if (target && Math.hypot(target.x - a.homePos.x, target.z - a.homePos.z) > 16.5) {
          target = null;
          a.targetUnitId = null;
        }

        if (!target && distHome < 13.5) {
          let bestDist = 9.8;
          for (let j = 0; j < this.units.length; j++) {
            const u = this.units[j]!;
            if (
              u.hp <= 0 ||
              u.garrisonedInId !== null ||
              u.team === NEUTRAL_TEAM_PEASANTS ||
              u.kind === 'peaceful_peasant' ||
              u.team === NEUTRAL_TEAM_EDOIA ||
              u.team === NEUTRAL_TEAM_QUEST ||
              (u.stealthTimer ?? 0) > 0
            ) {
              continue;
            }
            const dFromHome = Math.hypot(u.x - a.homePos.x, u.z - a.homePos.z);
            const dFromSelf = Math.hypot(u.x - a.x, u.z - a.z);
            if (dFromHome <= 12.2 && dFromSelf < bestDist) {
              bestDist = dFromSelf;
              target = u;
            }
          }
          if (target) a.targetUnitId = target.id;
        }

        if (target) {
          const atkRange = (a.attackRange ?? 1.9) + a.radius + target.radius;
          const distT = Math.hypot(target.x - a.x, target.z - a.z);
          const dmg = a.attackDamage ?? 16;

          // ── ONI RANGED SPECIAL: Hurls Molten Magma Boulder at distant foes (3.8m..10.2m) ──
          if (a.kind === 'oni' && distT > atkRange + 1.2 && distT <= 10.2 && a.specialCooldown <= 0 && a.attackCooldown <= 0.35) {
            a.vx = 0;
            a.vz = 0;
            a.rotation = Math.atan2(target.x - a.x, target.z - a.z);
            a.animState = 'Attack';
            a.specialCooldown = 4.6;
            a.attackCooldown = 1.25;
            this.spawnProjectile({
              kind: 'oni_magma_rock',
              team: NEUTRAL_TEAM_SHUMON,
              damage: Math.round(dmg * 1.15),
              damageType: 'siege',
              bonusVsBuilding: 12,
              splashRadius: 2.35,
              startPos: { x: a.x, y: a.y + 1.9, z: a.z },
              targetPos: { x: target.x, y: target.y + 0.25, z: target.z },
              targetId: null,
              targetType: 'ground',
              speed: 15.5,
              arcHeight: 3.3,
              sourceAnimalId: a.id,
              knockbackForce: 6.4,
            });
            this.events.push({
              type: 'yokai_oni_slam',
              team: NEUTRAL_TEAM_SHUMON,
              pos: { x: a.x, y: a.y + 1.2, z: a.z },
              entityId: a.id,
              detail: 'throw',
            });
          } else if (a.kind === 'kappa' && distT > atkRange + 0.45 && distT <= 7.0 && a.attackCooldown <= 0) {
            // ── KAPPA GAP-CLOSER SPIT: Sara Water Orb slows fleeing targets so Kappa catches & devours them! ──
            a.rotation = Math.atan2(target.x - a.x, target.z - a.z);
            a.animState = 'Attack';
            a.attackCooldown = 1.75;
            this.spawnProjectile({
              kind: 'kappa_water_orb',
              team: NEUTRAL_TEAM_SHUMON,
              damage: Math.round(dmg * 0.78),
              damageType: 'spirit',
              bonusVsBuilding: 0,
              splashRadius: 0,
              startPos: { x: a.x, y: a.y + 1.15, z: a.z },
              targetPos: { x: target.x, y: target.y + 0.85, z: target.z },
              targetId: target.id,
              targetType: 'unit',
              speed: 17.5,
              arcHeight: 1.45,
              sourceAnimalId: a.id,
              effectSlow: 2.8,
            });
            this.events.push({
              type: 'yokai_kappa_bite',
              team: NEUTRAL_TEAM_SHUMON,
              pos: { x: a.x, y: a.y + 1.1, z: a.z },
              entityId: a.id,
              detail: 'spit',
            });
          } else if (distT > atkRange) {
            const spd = a.kind === 'kitsune' ? 4.8 : a.kind === 'tengu' ? 4.6 : a.kind === 'kappa' ? 4.55 : 3.55;
            this.moveAnimalToward(a, target.x, target.z, spd, dt, 'Run');
          } else {
            a.vx = 0;
            a.vz = 0;
            a.rotation = lerpAngle(a.rotation, Math.atan2(target.x - a.x, target.z - a.z), Math.min(1, dt * 12));
            a.animState = 'Attack';

            if (a.attackCooldown <= 0) {
              a.attackCounter = (a.attackCounter ?? 0) + 1;

              if (a.kind === 'tengu') {
                // ── DAI-TENGU: 3-Way Wind-Blade Crescent Fan OR Cyclone Tornado (every 3rd attack)! ──
                const useCyclone = a.attackCounter % 3 === 0 && a.specialCooldown <= 0;
                if (useCyclone) {
                  a.specialCooldown = 4.8;
                  a.attackCooldown = 1.75;
                  this.spawnProjectile({
                    kind: 'tengu_cyclone',
                    team: NEUTRAL_TEAM_SHUMON,
                    damage: Math.round(dmg * 1.2),
                    damageType: 'spirit',
                    bonusVsBuilding: 0,
                    splashRadius: 2.8,
                    startPos: { x: a.x, y: a.y + 1.4, z: a.z },
                    targetPos: { x: target.x, y: target.y + 0.35, z: target.z },
                    targetId: null,
                    targetType: 'ground',
                    speed: 16.5,
                    arcHeight: 0.45,
                    sourceAnimalId: a.id,
                    knockbackForce: 7.4,
                  });
                  this.events.push({
                    type: 'yokai_tengu_gale',
                    team: NEUTRAL_TEAM_SHUMON,
                    pos: { x: a.x, y: a.y + 1.35, z: a.z },
                    entityId: a.id,
                    detail: 'cyclone',
                  });
                } else {
                  a.attackCooldown = 1.5;
                  const baseAng = Math.atan2(target.z - a.z, target.x - a.x);
                  const fanDist = Math.max(4.5, Math.min(10.5, distT + 1.4));
                  const spreads = [0, -0.25, 0.25];
                  for (let si = 0; si < spreads.length; si++) {
                    const ang = baseAng + spreads[si]!;
                    const isCenter = si === 0;
                    const tx = isCenter ? target.x : a.x + Math.cos(ang) * fanDist;
                    const tz = isCenter ? target.z : a.z + Math.sin(ang) * fanDist;
                    const ty = isCenter ? target.y + 0.9 : this.map.sampleHeight(tx, tz) + 0.7;
                    this.spawnProjectile({
                      kind: 'tengu_wind_blade',
                      team: NEUTRAL_TEAM_SHUMON,
                      damage: Math.round(dmg * (isCenter ? 0.85 : 0.62)),
                      damageType: 'spirit',
                      bonusVsBuilding: 0,
                      splashRadius: isCenter ? 0.95 : 1.15,
                      startPos: { x: a.x, y: a.y + 1.4, z: a.z },
                      targetPos: { x: tx, y: ty, z: tz },
                      targetId: isCenter ? target.id : null,
                      targetType: isCenter ? 'unit' : 'ground',
                      speed: 25.5,
                      arcHeight: 0.28,
                      sourceAnimalId: a.id,
                      knockbackForce: 2.9,
                    });
                  }
                  this.events.push({
                    type: 'yokai_tengu_gale',
                    team: NEUTRAL_TEAM_SHUMON,
                    pos: { x: a.x, y: a.y + 1.35, z: a.z },
                    entityId: a.id,
                    detail: 'blades',
                  });
                }
              } else if (a.kind === 'kitsune') {
                // ── KYUBI-NO-KITSUNE: Triple Curving Foxfire Volley (Spirit Burn) OR Cursed Ofuda Sphere! ──
                const useCurseOrb = a.attackCounter % 3 === 0 && a.specialCooldown <= 0;
                if (useCurseOrb) {
                  a.specialCooldown = 5.2;
                  a.attackCooldown = 1.65;
                  this.spawnProjectile({
                    kind: 'kitsune_curse_orb',
                    team: NEUTRAL_TEAM_SHUMON,
                    damage: Math.round(dmg * 1.1),
                    damageType: 'spirit',
                    bonusVsBuilding: 0,
                    splashRadius: 2.7,
                    startPos: { x: a.x, y: a.y + 1.45, z: a.z },
                    targetPos: { x: target.x, y: target.y + 0.65, z: target.z },
                    targetId: target.id,
                    targetType: 'unit',
                    speed: 17.0,
                    arcHeight: 2.1,
                    sourceAnimalId: a.id,
                    effectBurn: 4.0,
                    effectSlow: 3.0,
                  });
                  this.events.push({
                    type: 'yokai_kitsune_fire',
                    team: NEUTRAL_TEAM_SHUMON,
                    pos: { x: a.x, y: a.y + 1.4, z: a.z },
                    entityId: a.id,
                    detail: 'curse',
                  });
                } else {
                  a.attackCooldown = 1.45;
                  // Pick up to 3 targets around primary target so foxfire orbs curve gracefully into the squad!
                  const volleyTargets: UnitEntity[] = [target];
                  for (let k = 0; k < this.units.length && volleyTargets.length < 3; k++) {
                    const other = this.units[k]!;
                    if (
                      other.id === target.id ||
                      other.hp <= 0 ||
                      other.garrisonedInId !== null ||
                      other.team === NEUTRAL_TEAM_PEASANTS ||
                      other.kind === 'peaceful_peasant' ||
                      other.team === NEUTRAL_TEAM_EDOIA ||
                      other.team === NEUTRAL_TEAM_QUEST
                    ) {
                      continue;
                    }
                    if (Math.hypot(other.x - target.x, other.z - target.z) <= 5.5) {
                      volleyTargets.push(other);
                    }
                  }
                  const curves = [0, -2.35, 2.35];
                  for (let oi = 0; oi < 3; oi++) {
                    const tUnit = volleyTargets[oi % volleyTargets.length]!;
                    this.spawnProjectile({
                      kind: 'kitsune_foxfire',
                      team: NEUTRAL_TEAM_SHUMON,
                      damage: Math.round(dmg * 0.56),
                      damageType: 'spirit',
                      bonusVsBuilding: 0,
                      splashRadius: 0,
                      startPos: { x: a.x, y: a.y + 1.45 + (oi === 0 ? 0.2 : 0), z: a.z },
                      targetPos: { x: tUnit.x, y: tUnit.y + 0.9, z: tUnit.z },
                      targetId: tUnit.id,
                      targetType: 'unit',
                      speed: 19.5,
                      arcHeight: 1.55 + (oi === 0 ? 0.45 : 0),
                      curveOffset: curves[oi]!,
                      sourceAnimalId: a.id,
                      effectBurn: 3.2,
                    });
                  }
                  this.events.push({
                    type: 'yokai_kitsune_fire',
                    team: NEUTRAL_TEAM_SHUMON,
                    pos: { x: a.x, y: a.y + 1.4, z: a.z },
                    entityId: a.id,
                    detail: 'volley',
                  });
                }
              } else if (a.kind === 'kappa') {
                // ── KAPPA MELEE: Latch & Devour (full stun + lifesteal) OR rapid double claw slash! ──
                if (a.specialCooldown <= 0 && target.grappledByAnimalId == null) {
                  a.grappleTargetId = target.id;
                  a.grappleTimer = 3.5;
                  a.grappleTickTimer = 0.25;
                  target.grappledByAnimalId = a.id;
                  target.stunTimer = Math.max(target.stunTimer ?? 0, 0.5);
                  this.cancelPendingAttack(target);
                  this.events.push({
                    type: 'yokai_kappa_grab',
                    team: NEUTRAL_TEAM_SHUMON,
                    pos: { x: target.x, y: target.y + 0.9, z: target.z },
                    entityId: target.id,
                    detail: 'grab',
                  });
                } else {
                  a.attackCooldown = 1.1;
                  this.applyDamageToUnit(target, dmg, 'melee', NEUTRAL_TEAM_SHUMON);
                  target.slowTimer = Math.max(target.slowTimer ?? 0, 1.4);
                  this.events.push({
                    type: 'melee_hit',
                    team: NEUTRAL_TEAM_SHUMON,
                    pos: { x: target.x, y: target.y + 0.9, z: target.z },
                    entityId: target.id,
                    detail: 'kappa',
                  });
                }
              } else {
                // ── ONI MELEE: Sweeping Kanabo Slam + Every 3rd Hit Seismic Earthshaker Stun! ──
                const isQuake = a.attackCounter % 3 === 0;
                a.attackCooldown = isQuake ? 2.0 : 1.75;
                const mainDmg = isQuake ? Math.round(dmg * 1.35) : dmg;
                const splashRad = isQuake ? 3.35 : 2.4;
                const splashMult = isQuake ? 0.65 : 0.45;
                const kbForce = isQuake ? 7.6 : 6.0;

                this.applyDamageToUnit(target, mainDmg, 'melee', NEUTRAL_TEAM_SHUMON);
                this.applyKnockback(target, a.x, a.z, kbForce);
                if (isQuake) {
                  target.stunTimer = Math.max(target.stunTimer ?? 0, 1.35);
                }

                for (let k = 0; k < this.units.length; k++) {
                  const other = this.units[k]!;
                  if (
                    other.id === target.id ||
                    other.hp <= 0 ||
                    other.garrisonedInId !== null ||
                    other.team === NEUTRAL_TEAM_PEASANTS ||
                    other.kind === 'peaceful_peasant' ||
                    other.team === NEUTRAL_TEAM_EDOIA ||
                    other.team === NEUTRAL_TEAM_QUEST
                  ) {
                    continue;
                  }
                  if (Math.hypot(other.x - target.x, other.z - target.z) <= splashRad) {
                    this.applyDamageToUnit(other, Math.round(dmg * splashMult), 'melee', NEUTRAL_TEAM_SHUMON);
                    this.applyKnockback(other, a.x, a.z, kbForce * 0.72);
                    if (isQuake) {
                      other.stunTimer = Math.max(other.stunTimer ?? 0, 1.35);
                    }
                  }
                }
                this.events.push({
                  type: isQuake ? 'yokai_oni_slam' : 'melee_hit',
                  team: NEUTRAL_TEAM_SHUMON,
                  pos: { x: target.x, y: target.y + 0.85, z: target.z },
                  entityId: target.id,
                  detail: isQuake ? 'quake' : 'oni',
                });
              }
            }
          }
        } else {
          // Lively patrol around Treasure Shrine so players clearly see Walk + Idle skeletal animations
          if (a.hp < a.maxHp) {
            a.hp = Math.min(a.maxHp, a.hp + dt * 5.0);
          }
          if (distHome > 5.0) {
            this.moveAnimalToward(a, a.homePos.x, a.homePos.z, 3.0, dt, 'Walk');
          } else if (a.targetPos) {
            const d = Math.hypot(a.targetPos.x - a.x, a.targetPos.z - a.z);
            if (d < 0.65) {
              a.targetPos = null;
              a.vx = 0;
              a.vz = 0;
              a.animState = 'Idle';
            } else {
              const patrolSpd = a.kind === 'tengu' ? 2.5 : a.kind === 'kitsune' ? 2.6 : a.kind === 'kappa' ? 2.1 : 1.75;
              this.moveAnimalToward(a, a.targetPos.x, a.targetPos.z, patrolSpd, dt, 'Walk');
            }
          } else {
            a.vx = 0;
            a.vz = 0;
            a.animState = 'Idle';
            if (this.rng() < 0.042) {
              const ang = this.rng() * Math.PI * 2;
              const r = 2.0 + this.rng() * 3.0;
              const nx = clamp(a.homePos.x + Math.cos(ang) * r, -MAP_HALF + 4, MAP_HALF - 4);
              const nz = clamp(a.homePos.z + Math.sin(ang) * r, -MAP_HALF + 4, MAP_HALF - 4);
              if (this.nav.isWorldWalkable(nx, nz)) {
                a.targetPos = { x: nx, z: nz };
              }
            }
          }
        }
        a.y = this.map.sampleHeight(a.x, a.z);
        continue;
      }

      // Hostile wild predators (e.g. Peasant Hunt Quest wolves/foxes)
      if (a.isHostile && !a.isSacred && !a.isMythic) {
        a.hitFlashTimer = Math.max(0, (a.hitFlashTimer ?? 0) - dt);
        let target: UnitEntity | null =
          a.targetUnitId !== null
            ? (this.units.find(
                (u) =>
                  u.id === a.targetUnitId &&
                  u.hp > 0 &&
                  u.garrisonedInId === null &&
                  u.team !== NEUTRAL_TEAM_PEASANTS &&
                  u.team !== NEUTRAL_TEAM_EDOIA &&
                  u.team !== NEUTRAL_TEAM_QUEST &&
                  (u.stealthTimer ?? 0) <= 0
              ) ?? null)
            : null;
        if (target && Math.hypot(target.x - a.homePos.x, target.z - a.homePos.z) > 20) {
          target = null;
          a.targetUnitId = null;
        }
        if (!target) {
          let bestDist = 11.5;
          for (let j = 0; j < this.units.length; j++) {
            const u = this.units[j]!;
            if (
              u.hp <= 0 ||
              u.garrisonedInId !== null ||
              u.team === NEUTRAL_TEAM_PEASANTS ||
              u.team === NEUTRAL_TEAM_EDOIA ||
              u.team === NEUTRAL_TEAM_QUEST ||
              (u.stealthTimer ?? 0) > 0
            ) {
              continue;
            }
            const d = Math.hypot(u.x - a.x, u.z - a.z);
            if (d < bestDist) {
              bestDist = d;
              target = u;
            }
          }
          if (target) a.targetUnitId = target.id;
        }
        if (target) {
          const atkRange = (a.attackRange ?? 1.55) + a.radius + target.radius;
          const distT = Math.hypot(target.x - a.x, target.z - a.z);
          if (distT > atkRange) {
            this.moveAnimalToward(a, target.x, target.z, 5.2, dt, 'Run');
          } else {
            a.vx = 0;
            a.vz = 0;
            a.rotation = lerpAngle(a.rotation, Math.atan2(target.x - a.x, target.z - a.z), Math.min(1, dt * 12));
            a.animState = 'Attack';
            if (a.attackCooldown <= 0 && this.sunmoPeaceTimer <= 0) {
              a.attackCooldown = 1.15;
              this.applyDamageToUnit(target, a.attackDamage ?? 10, 'melee', NEUTRAL_TEAM_SHUMON);
              this.events.push({
                type: 'melee_hit',
                team: NEUTRAL_TEAM_SHUMON,
                pos: { x: target.x, y: target.y + 0.7, z: target.z },
                entityId: target.id,
              });
            }
          }
        } else if (Math.hypot(a.x - a.homePos.x, a.z - a.homePos.z) > 6.5) {
          this.moveAnimalToward(a, a.homePos.x, a.homePos.z, 3.2, dt, 'Walk');
        } else {
          a.vx = 0;
          a.vz = 0;
          a.animState = 'Idle';
        }
        a.y = this.map.sampleHeight(a.x, a.z);
        continue;
      }

      // Nara Deer & Kitsune Foxes bolt away gently when units approach within 7m
      if (a.kind === 'deer' || a.kind === 'fox') {
        let nearestThreat: UnitEntity | null = null;
        let nearestDist = 7.0;
        for (let j = 0; j < this.units.length; j++) {
          const u = this.units[j]!;
          if (u.hp <= 0 || u.garrisonedInId !== null) continue;
          const d = Math.hypot(u.x - a.x, u.z - a.z);
          if (d < nearestDist) {
            nearestDist = d;
            nearestThreat = u;
          }
        }
        if (nearestThreat && (!a.targetPos || nearestDist < 5.0)) {
          const awayX = a.x - nearestThreat.x;
          const awayZ = a.z - nearestThreat.z;
          const awayAngle = Math.atan2(awayZ, awayX);
          const angleOffsets = [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6];
          for (const off of angleOffsets) {
            const ang = awayAngle + off;
            const fleeDist = a.kind === 'fox' ? 12.5 : 11.5;
            const fx = clamp(a.x + Math.cos(ang) * fleeDist, -MAP_HALF + 4, MAP_HALF - 4);
            const fz = clamp(a.z + Math.sin(ang) * fleeDist, -MAP_HALF + 4, MAP_HALF - 4);
            if (this.nav.isWorldWalkable(fx, fz)) {
              a.targetPos = { x: fx, z: fz };
              break;
            }
          }
        }
      }

      if (a.targetPos) {
        const d = Math.hypot(a.targetPos.x - a.x, a.targetPos.z - a.z);
        if (d < 0.5) {
          a.targetPos = null;
          a.vx = 0;
          a.vz = 0;
          a.animState = 'Idle';
        } else {
          const spd = a.kind === 'fox' ? 5.6 : a.kind === 'deer' ? 5.2 : 1.4;
          this.moveAnimalToward(a, a.targetPos.x, a.targetPos.z, spd, dt, 'Run');
        }
      } else {
        a.vx = 0;
        a.vz = 0;
        a.animState = 'Idle';
        if (this.rng() < 0.01) {
          const ang = this.rng() * Math.PI * 2;
          const r = 1.5 + this.rng() * 4.0;
          const nx = clamp(a.homePos.x + Math.cos(ang) * r, -MAP_HALF + 4, MAP_HALF - 4);
          const nz = clamp(a.homePos.z + Math.sin(ang) * r, -MAP_HALF + 4, MAP_HALF - 4);
          if (this.nav.isWorldWalkable(nx, nz)) {
            a.targetPos = { x: nx, z: nz };
          }
        }
      }

      a.y = this.map.sampleHeight(a.x, a.z);
    }
  }

  private applyDamageToAnimal(animal: AnimalEntity, damage: number, attacker: UnitEntity | null): void {
    if (animal.dead || animal.isSacred) return;
    let effectiveDamage = damage;
    if (
      attacker &&
      UNITS[attacker.kind].armorClasses.includes('monk') &&
      (animal.kind === 'oni' || animal.kind === 'tengu' || animal.kind === 'kitsune' || animal.kind === 'kappa')
    ) {
      const antiDemonBonus = UNITS[attacker.kind].bonusVs.demon ?? 0;
      effectiveDamage = Math.round((effectiveDamage + antiDemonBonus) * 1.45);
    }
    animal.hp -= effectiveDamage;
    animal.hitFlashTimer = 0.18;

    if (animal.isMythic && attacker && animal.hp > 0) {
      if (animal.grappleTargetId == null) {
        animal.targetUnitId = attacker.id;
      }
      if (animal.treasureId !== undefined) {
        for (const sibling of this.animals) {
          if (sibling.treasureId === animal.treasureId && !sibling.dead && sibling.targetUnitId === null) {
            sibling.targetUnitId = attacker.id;
          }
        }
      }
    } else if (animal.isHostile && attacker && animal.hp > 0) {
      animal.targetUnitId = attacker.id;
    } else if ((animal.kind === 'deer' || animal.kind === 'fox') && !animal.isHostile && animal.hp > 0 && attacker) {
      const dx = animal.x - attacker.x;
      const dz = animal.z - attacker.z;
      const len = Math.hypot(dx, dz) || 1;
      animal.targetPos = {
        x: clamp(animal.x + (dx / len) * 12, -MAP_HALF + 4, MAP_HALF - 4),
        z: clamp(animal.z + (dz / len) * 12, -MAP_HALF + 4, MAP_HALF - 4),
      };
    }

    if (attacker && !UNITS[attacker.kind].projectileKind) {
      this.events.push({
        type: 'melee_hit',
        team: attacker.team,
        pos: { x: animal.x, y: animal.y + 0.9, z: animal.z },
        entityId: animal.id,
      });
    }

    if (animal.hp <= 0) {
      animal.hp = 0;
      animal.dead = true;
      animal.animState = 'Death';
      animal.vx = 0;
      animal.vz = 0;
      if (animal.grappleTargetId != null) {
        const freed = this.units.find((u) => u.id === animal.grappleTargetId);
        if (freed && freed.grappledByAnimalId === animal.id) {
          freed.grappledByAnimalId = null;
          freed.stunTimer = Math.min(freed.stunTimer ?? 0, 0.1);
        }
        animal.grappleTargetId = null;
        animal.grappleTimer = 0;
      }
      if (animal.isMythic) {
        if (attacker) {
          this.grantHeroXpNear(attacker.team, animal.x, animal.z, 95);
        }
        this.events.push({
          type: 'unit_died',
          team: attacker ? attacker.team : 0,
          pos: { x: animal.x, y: animal.y + 0.8, z: animal.z },
          entityId: animal.id,
          detail: animal.kind,
        });
      }
      if (attacker && UNITS[attacker.kind].canGather && animal.foodRemaining > 0) {
        attacker.order.kind = 'gather';
        attacker.lastGatherNodeId = animal.id;
      }
    }
  }

  private updateTreasures(): void {
    for (let i = 0; i < this.treasures.length; i++) {
      const tr = this.treasures[i]!;
      if (tr.claimed) continue;

      const aliveGuardians = tr.guardianIds.some((gid) => {
        const g = this.animals.find((a) => a.id === gid);
        return Boolean(g && !g.dead && g.hp > 0);
      });
      if (aliveGuardians) continue;

      // Once all mythic guardians are defeated, nearest alive unit within 10m claims the shrine
      let claimer: UnitEntity | null = null;
      let bestDist = 10.5;
      for (let j = 0; j < this.units.length; j++) {
        const u = this.units[j]!;
        if (u.hp <= 0 || u.garrisonedInId !== null) continue;
        const d = Math.hypot(u.x - tr.x, u.z - tr.z);
        if (d < bestDist) {
          bestDist = d;
          claimer = u;
        }
      }
      if (!claimer) continue;

      tr.claimed = true;
      tr.claimedBy = claimer.team;
      const player = this.players[claimer.team];
      const r = tr.rewardResources;
      player.resources.wood += r.wood;
      player.resources.food += r.food;
      player.resources.gold += r.gold;
      player.resources.stone += r.stone;
      if (tr.rewardSpirit) {
        player.spirit = Math.min(player.maxSpirit, player.spirit + tr.rewardSpirit);
      }
      if (tr.rewardUnit && tr.rewardUnitCount) {
        for (let k = 0; k < tr.rewardUnitCount; k++) {
          const ang = k * 1.8 + 0.5;
          const sx = clamp(tr.x + Math.cos(ang) * 2.4, -MAP_HALF + 4, MAP_HALF - 4);
          const sz = clamp(tr.z + Math.sin(ang) * 2.4, -MAP_HALF + 4, MAP_HALF - 4);
          this.spawnUnitEntity(claimer.team, tr.rewardUnit, sx, sz, ang);
        }
        this.recomputePopulation(claimer.team);
      }

      const parts: string[] = [];
      if (r.gold > 0) parts.push(`+${r.gold} золота`);
      if (r.food > 0) parts.push(`+${r.food} риса`);
      if (r.wood > 0) parts.push(`+${r.wood} дерева`);
      if (r.stone > 0) parts.push(`+${r.stone} камня`);
      if (tr.rewardSpirit) parts.push(`+${tr.rewardSpirit} Духа`);
      if (tr.rewardUnit && tr.rewardUnitCount) parts.push(`+${tr.rewardUnitCount} самурая`);

      this.events.push({
        type: 'treasure_claimed',
        team: claimer.team,
        pos: { x: tr.x, y: tr.y + 1.0, z: tr.z },
        entityId: tr.id,
        detail: `${tr.name}|${parts.join(', ')}`,
      });
    }
  }

  private spawnSacredSites(): void {
    const names = [
      'Тории Инари · 稲荷',
      'Врата Аматэрасу · 天照',
      'Святилище Хатимана · 八幡',
    ];
    const basePositions = Object.values(this.map.playerBases).filter((p): p is Vec2 => Boolean(p));
    const margin = MAP_HALF - 14;

    const isValidSiteSpot = (x: number, z: number, minBldgDist = 22): boolean => {
      if (Math.abs(x) > margin || Math.abs(z) > margin) return false;
      if (this.map.isWater(x, z) || !this.nav.isWorldWalkable(x, z)) return false;
      if (this.map.sampleHeight(x, z) < 0.25) return false;
      if (basePositions.some((b) => Math.hypot(b.x - x, b.z - z) < 26)) return false;
      if (this.sacredSites.some((s) => Math.hypot(s.x - x, s.z - z) < 22)) return false;
      if (this.buildings.some((b) => Math.hypot(b.x - x, b.z - z) < minBldgDist)) return false;
      return true;
    };

    const addSite = (x: number, z: number): void => {
      const idx = this.sacredSites.length;
      if (idx >= 3) return;
      this.sacredSites.push({
        id: this.nextId++,
        x,
        z,
        name: names[idx]!,
        ownerTeam: null,
        capturingTeam: null,
        progress: 0,
        contested: false,
        radius: 7.5,
      });
    };

    // 1. Prefer existing toriiSpots that are far from all player bases
    for (const spot of this.map.toriiSpots) {
      if (this.sacredSites.length >= 3) break;
      if (isValidSiteSpot(spot.x, spot.z, 22)) {
        addSite(spot.x, spot.z);
      }
    }

    // 2. Fill remaining up to 3 using symmetric mid-map candidates + spiral dry-land check
    const candidates: Vec2[] = [
      { x: 0, z: 0 },
      { x: 34, z: -18 },
      { x: -34, z: 18 },
      { x: 26, z: 28 },
      { x: -26, z: -28 },
      { x: -34, z: -18 },
      { x: 34, z: 18 },
      { x: 0, z: 32 },
      { x: 0, z: -32 },
    ];

    for (const cand of candidates) {
      if (this.sacredSites.length >= 3) break;
      let placed = false;
      for (const rad of [0, 3, 6, 9, 12, 15, 18]) {
        const steps = rad === 0 ? 1 : 12;
        for (let a = 0; a < steps; a++) {
          const ang = (a / steps) * Math.PI * 2;
          const px = cand.x + Math.cos(ang) * rad;
          const pz = cand.z + Math.sin(ang) * rad;
          if (isValidSiteSpot(px, pz, 22)) {
            addSite(px, pz);
            placed = true;
            break;
          }
        }
        if (placed) break;
      }
    }

    // 3. Fallback with relaxed building clearance on extreme water-heavy seeds
    if (this.sacredSites.length < 3) {
      for (const cand of candidates) {
        if (this.sacredSites.length >= 3) break;
        for (let rad = 0; rad <= 28; rad += 4) {
          let placed = false;
          const steps = rad === 0 ? 1 : 12;
          for (let a = 0; a < steps; a++) {
            const ang = (a / steps) * Math.PI * 2;
            const px = cand.x + Math.cos(ang) * rad;
            const pz = cand.z + Math.sin(ang) * rad;
            if (isValidSiteSpot(px, pz, 12)) {
              addSite(px, pz);
              placed = true;
              break;
            }
          }
          if (placed) break;
        }
      }
    }
  }

  private updateSacredSites(dt: number): void {
    if (this.sacredSites.length === 0) return;
    this.ensureUnitSpatialHash();
    const dim = this.hashGridDim;
    const invCell = 1 / this.hashCellSize;

    const teamCounts = [0, 0, 0, 0, 0];
    const teamBoost = [false, false, false, false, false];

    for (let sIdx = 0; sIdx < this.sacredSites.length; sIdx++) {
      const site = this.sacredSites[sIdx]!;
      teamCounts.fill(0);
      teamBoost.fill(false);

      const searchR = site.radius + 1.0;
      const minCx = clamp(Math.floor((site.x - searchR + MAP_HALF) * invCell), 0, dim - 1);
      const maxCx = clamp(Math.floor((site.x + searchR + MAP_HALF) * invCell), 0, dim - 1);
      const minCz = clamp(Math.floor((site.z - searchR + MAP_HALF) * invCell), 0, dim - 1);
      const maxCz = clamp(Math.floor((site.z + searchR + MAP_HALF) * invCell), 0, dim - 1);

      for (let gz = minCz; gz <= maxCz; gz++) {
        const rowBase = gz * dim;
        for (let gx = minCx; gx <= maxCx; gx++) {
          for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
            const u = this.units[idx]!;
            if (u.hp <= 0 || u.garrisonedInId !== null || u.kind === 'villager') continue;
            if (!isPlayableTeam(u.team) || this.players[u.team]?.defeated) continue;
            if (Math.hypot(u.x - site.x, u.z - site.z) > site.radius) continue;

            teamCounts[u.team] = (teamCounts[u.team] ?? 0) + 1;
            if (
              u.kind === 'sohei' ||
              u.kind === 'uesugi_yamabushi' ||
              u.kind === 'daimyo' ||
              u.kind.startsWith('hero_')
            ) {
              teamBoost[u.team] = true;
            }
          }
        }
      }

      let presentTeams = 0;
      let activeTeam: PlayableTeamId | null = null;
      for (let t = 0; t <= 4; t++) {
        if ((teamCounts[t] ?? 0) > 0) {
          presentTeams++;
          activeTeam = t as PlayableTeamId;
        }
      }

      if (presentTeams >= 2) {
        site.contested = true;
      } else {
        site.contested = false;
        if (presentTeams === 1 && activeTeam !== null) {
          const boost = teamBoost[activeTeam] ? 1.45 : 1.0;
          const captureStep = (dt / 15) * boost;

          if (site.ownerTeam !== null && site.ownerTeam !== activeTeam) {
            site.progress -= captureStep * 1.25;
            if (site.progress <= 0) {
              site.progress = 0;
              site.ownerTeam = null;
              site.capturingTeam = activeTeam;
            }
          } else if (site.ownerTeam === null) {
            if (site.capturingTeam !== null && site.capturingTeam !== activeTeam) {
              site.progress -= captureStep;
              if (site.progress <= 0) {
                site.progress = 0;
                site.capturingTeam = activeTeam;
              }
            } else {
              site.capturingTeam = activeTeam;
              site.progress = Math.min(1, site.progress + captureStep);
              if (site.progress >= 1) {
                site.ownerTeam = activeTeam;
                site.capturingTeam = null;
                this.events.push({
                  type: 'sacred_site_captured',
                  team: activeTeam,
                  pos: {
                    x: site.x,
                    y: this.map.sampleHeight(site.x, site.z),
                    z: site.z,
                  },
                  entityId: site.id,
                  detail: site.name,
                });
              }
            }
          } else {
            site.progress = 1;
            site.capturingTeam = null;
          }
        } else if (site.ownerTeam === null && site.progress > 0) {
          site.progress = Math.max(0, site.progress - dt / 25);
          if (site.progress <= 0) {
            site.capturingTeam = null;
          }
        } else if (site.ownerTeam !== null && site.progress < 1) {
          site.progress = Math.min(1, site.progress + dt / 15);
        }
      }

      if (site.ownerTeam !== null && !site.contested) {
        const owner = this.players[site.ownerTeam];
        if (owner && !owner.defeated) {
          owner.resources.gold += 1.5 * dt;
          owner.spirit = Math.min(owner.maxSpirit, owner.spirit + 0.6 * dt);
        }
      }
    }

    if (this.mode !== 'training' && this.activeTeams.length >= 2 && this.sacredSites.length >= 3) {
      let dominantTeam: PlayableTeamId | null = null;
      for (const team of this.activeTeams) {
        if (this.players[team]?.defeated) continue;
        let ownedUncontested = 0;
        for (let i = 0; i < this.sacredSites.length; i++) {
          const s = this.sacredSites[i]!;
          if (s.ownerTeam === team && !s.contested && s.progress >= 1 - 1e-6) {
            ownedUncontested++;
          }
        }
        if (ownedUncontested === this.sacredSites.length) {
          dominantTeam = team;
          break;
        }
      }

      if (dominantTeam !== null) {
        if (this.sacredVictoryTeam !== dominantTeam) {
          if (this.sacredVictoryTeam !== null) {
            this.events.push({
              type: 'sacred_victory_broken',
              team: this.sacredVictoryTeam,
              pos: { x: this.sacredSites[0]!.x, y: 0, z: this.sacredSites[0]!.z },
              detail: '',
            });
          }
          this.sacredVictoryTeam = dominantTeam;
          this.sacredVictoryTimer = 180;
          this.events.push({
            type: 'sacred_victory_started',
            team: dominantTeam,
            pos: { x: this.sacredSites[0]!.x, y: 0, z: this.sacredSites[0]!.z },
            detail: '180',
          });
        } else if (this.winner === null) {
          this.sacredVictoryTimer = Math.max(0, this.sacredVictoryTimer - dt);
          if (this.sacredVictoryTimer <= 0) {
            this.winner = dominantTeam;
            this.victoryReason = 'sacred';
          }
        }
      } else if (this.sacredVictoryTeam !== null) {
        this.events.push({
          type: 'sacred_victory_broken',
          team: this.sacredVictoryTeam,
          pos: { x: this.sacredSites[0]!.x, y: 0, z: this.sacredSites[0]!.z },
          detail: '',
        });
        this.sacredVictoryTeam = null;
        this.sacredVictoryTimer = 0;
      }
    } else {
      this.sacredVictoryTeam = null;
      this.sacredVictoryTimer = 0;
    }
  }

  private moveAnimalToward(
    a: AnimalEntity,
    tx: number,
    tz: number,
    speed: number,
    dt: number,
    anim: 'Walk' | 'Run'
  ): void {
    const dx = tx - a.x;
    const dz = tz - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const vx = (dx / len) * speed;
    const vz = (dz / len) * speed;
    const nx = clamp(a.x + vx * dt, -MAP_HALF + 3, MAP_HALF - 3);
    const nz = clamp(a.z + vz * dt, -MAP_HALF + 3, MAP_HALF - 3);
    if (this.nav.isWorldWalkable(nx, nz)) {
      a.x = nx;
      a.z = nz;
      a.vx = vx;
      a.vz = vz;
      a.rotation = lerpAngle(a.rotation, Math.atan2(vx, vz), Math.min(1, dt * 10));
      a.animState = anim;
    } else {
      a.targetPos = null;
      a.animState = 'Idle';
    }
  }

  private spawnProjectile(opts: Omit<ProjectileEntity, 'id' | 'pos' | 'progress' | 'hit'>): void {
    this.projectiles.push({
      id: this.nextId++,
      ...opts,
      pos: { ...opts.startPos },
      progress: 0,
      hit: false,
    });
  }

  private updateProjectiles(dt: number): void {
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i]!;
      if (p.hit) continue;

      const isGroundAoE =
        p.kind === 'boulder' ||
        p.kind === 'oni_magma_rock' ||
        p.kind === 'tengu_cyclone';
      if (!isGroundAoE && p.targetType === 'unit' && p.targetId !== null) {
        const target = this.units.find((u) => u.id === p.targetId && u.hp > 0);
        if (target) {
          p.targetPos = { x: target.x, y: target.y + 0.9, z: target.z };
        }
      }

      const dx = p.targetPos.x - p.startPos.x;
      const dz = p.targetPos.z - p.startPos.z;
      const totalDist = Math.max(0.5, Math.hypot(dx, dz));
      p.progress = Math.min(1, p.progress + (p.speed * dt) / totalDist);

      const t = p.progress;
      let px = p.startPos.x + dx * t;
      let pz = p.startPos.z + dz * t;
      if (p.curveOffset) {
        // Lateral sweeping curve for Kitsunebi spiritual foxfire orbs
        const lateral = Math.sin(t * Math.PI) * p.curveOffset;
        px += (-dz / totalDist) * lateral;
        pz += (dx / totalDist) * lateral;
      }
      p.pos.x = px;
      p.pos.z = pz;
      const baseY = p.startPos.y + (p.targetPos.y - p.startPos.y) * t;
      p.pos.y = baseY + 4 * p.arcHeight * t * (1 - t);

      if (p.progress >= 1) {
        p.hit = true;
        this.resolveProjectileImpact(p);
      }
    }

    this.projectiles = this.projectiles.filter((p) => !p.hit);
  }

  private applyProjectileStatusEffects(p: ProjectileEntity, target: UnitEntity, scale = 1): void {
    if (p.effectSlow && p.effectSlow > 0) {
      target.slowTimer = Math.max(target.slowTimer ?? 0, p.effectSlow * scale);
    }
    if (p.effectBurn && p.effectBurn > 0) {
      target.burnTimer = Math.max(target.burnTimer ?? 0, p.effectBurn * scale);
      if (target.burnTickTimer === undefined || target.burnTickTimer <= 0) {
        target.burnTickTimer = 0.6;
      }
    }
    if (p.effectStun && p.effectStun > 0) {
      target.stunTimer = Math.max(target.stunTimer ?? 0, p.effectStun * scale);
    }
    if (p.knockbackForce && p.knockbackForce > 0) {
      const originX = p.splashRadius > 0 ? p.targetPos.x : p.startPos.x;
      const originZ = p.splashRadius > 0 ? p.targetPos.z : p.startPos.z;
      this.applyKnockback(target, originX, originZ, p.knockbackForce * scale);
    }
  }

  private resolveProjectileImpact(p: ProjectileEntity): void {
    this.events.push({
      type: 'projectile_hit',
      team: p.team,
      pos: { ...p.targetPos },
      detail: p.kind,
    });

    if (p.splashRadius > 0) {
      const isNeutralYokai = p.sourceAnimalId !== undefined;
      for (const u of this.units) {
        if ((!isNeutralYokai && !this.areTeamsHostile(p.team, u.team)) || u.hp <= 0 || u.garrisonedInId !== null) continue;
        const d = Math.hypot(u.x - p.targetPos.x, u.z - p.targetPos.z);
        if (d <= p.splashRadius + u.radius) {
          const falloff = 1 - (d / (p.splashRadius + u.radius)) * 0.45;
          this.applyDamageToUnit(u, Math.round(p.damage * falloff), p.damageType, p.team);
          if (u.hp > 0 && !isNeutralYokai) {
            this.triggerLongRangeCounterAggro(u, p.startPos.x, p.startPos.z);
          }
          if (p.kind === 'boulder') {
            this.applyKnockback(u, p.targetPos.x, p.targetPos.z, 7.8 * falloff);
          } else {
            this.applyProjectileStatusEffects(p, u, falloff);
          }
        }
      }
      if (!isNeutralYokai || p.bonusVsBuilding > 0) {
        for (const b of this.buildings) {
          if (!this.areTeamsHostile(p.team, b.team) || b.hp <= 0) continue;
          const d = Math.hypot(b.x - p.targetPos.x, b.z - p.targetPos.z);
          if (d <= p.splashRadius + b.radius) {
            this.applyDamageToBuilding(b, p.damage + p.bonusVsBuilding, p.damageType, p.team);
            if (!isNeutralYokai) {
              this.alertDefendersNearPoint(b.team, b.x, b.z, p.startPos.x, p.startPos.z, 15.0);
            }
          }
        }
      }
      return;
    }

    if (p.targetType === 'unit' && p.targetId !== null) {
      const target = this.units.find((u) => u.id === p.targetId && u.hp > 0);
      if (target) {
        this.applyDamageToUnit(target, p.damage, p.damageType, p.team);
        if (target.hp > 0 && p.sourceAnimalId === undefined) {
          this.triggerLongRangeCounterAggro(target, p.startPos.x, p.startPos.z);
        }
        if (p.kind === 'musket_ball') {
          this.applyKnockback(target, p.startPos.x, p.startPos.z, 3.8);
        } else {
          this.applyProjectileStatusEffects(p, target, 1);
        }
      }
    } else if (p.targetType === 'building' && p.targetId !== null) {
      const bldg = this.buildings.find((b) => b.id === p.targetId && b.hp > 0);
      if (bldg) {
        this.applyDamageToBuilding(bldg, p.damage + p.bonusVsBuilding, p.damageType, p.team);
        if (p.sourceAnimalId === undefined) {
          this.alertDefendersNearPoint(bldg.team, bldg.x, bldg.z, p.startPos.x, p.startPos.z, 15.0);
        }
      }
    } else if (p.targetType === 'animal' && p.targetId !== null) {
      const animal = this.animals.find((a) => a.id === p.targetId && !a.dead);
      if (animal) {
        const attacker = this.units.find((u) => u.team === p.team && u.hp > 0) ?? null;
        this.applyDamageToAnimal(animal, p.damage, attacker);
      }
    }
  }

  private updateResourcesAndCleanup(dt: number): void {
    for (let i = 0; i < this.resources.length; i++) {
      const r = this.resources[i]!;
      if (r.depleted && isTreeResourceKind(r.kind) && r.fallProgress < 1) {
        r.fallProgress = Math.min(1, r.fallProgress + dt / TREE_FALL_SECONDS);
      }
    }

    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i]!;
      if (u.hp <= 0 && u.deathTimer >= DEATH_DESPAWN_SECONDS) {
        this.units.splice(i, 1);
      }
    }

    for (let i = this.buildings.length - 1; i >= 0; i--) {
      const b = this.buildings[i]!;
      if (b.hp <= 0) {
        for (const uid of b.garrisonedUnitIds) {
          const gu = this.units.find((u) => u.id === uid);
          if (gu) {
            gu.garrisonedInId = null;
            gu.x = b.x;
            gu.z = b.z;
            gu.hp = 0;
            gu.animState = 'Death';
          }
        }
        this.buildings.splice(i, 1);
        this.navDirty = true;
      }
    }
  }

  // ==================== COMBAT & STAT HELPERS ====================

  private computeUnitMaxHp(team: TeamId, kind: UnitKind): number {
    const player = this.players[team];
    const stats = UNITS[kind];
    const base = stats.hp;
    let bonus = 0;
    let mult = 1.0;

    const civMods = CIVS[player.civ].modifiers;
    if (kind === 'cavalry' || kind === 'takeda_akazonae') {
      mult *= civMods.cavalryHpMultiplier;
    }
    if (kind === 'samurai' || kind === 'sohei' || kind === 'uesugi_yamabushi') {
      mult *= civMods.samuraiMonkHpMultiplier;
    }
    for (const tid of player.researchedTechs) {
      const ef = TECHS[tid]?.effects;
      if (!ef) continue;
      if (kind === 'villager' && ef.villagerHpBonus) bonus += ef.villagerHpBonus;
      if ((kind === 'cavalry' || kind === 'takeda_akazonae') && ef.cavalryHpBonus) bonus += ef.cavalryHpBonus;
      if (kind === 'ashigaru' && ef.ashigaruHpBonus) bonus += ef.ashigaruHpBonus;
      if ((kind === 'samurai' || kind === 'tokugawa_hatamoto') && ef.samuraiHpBonus) bonus += ef.samuraiHpBonus;
      if ((kind === 'sohei' || kind === 'uesugi_yamabushi') && ef.soheiHpBonus) bonus += ef.soheiHpBonus;
      if (kind === 'daimyo' && ef.daimyoHpBonus) bonus += ef.daimyoHpBonus;
      if (stats.isAltarHero && ef.heroHpBonus) bonus += ef.heroHpBonus;
      if (ef.infantryHpBonus && stats.armorClasses.includes('infantry')) bonus += ef.infantryHpBonus;
    }
    return Math.round(base * mult + bonus);
  }

  private computeBuildingMaxHp(team: TeamId, kind: BuildingKind): number {
    const player = this.players[team];
    const base = BUILDINGS[kind].hp;
    const ageMult = CIVS[player.civ].modifiers.buildingHpByAge[player.age - 1] ?? 1.0;
    let techMult = 1.0;
    for (const tid of player.researchedTechs) {
      const ef = TECHS[tid]?.effects;
      if (!ef) continue;
      if (ef.buildingHpMultiplier) techMult *= ef.buildingHpMultiplier;
      if (kind === 'house' && ef.houseHpMultiplier) techMult *= ef.houseHpMultiplier;
      if (kind === 'wall' && ef.wallHpMultiplier) techMult *= ef.wallHpMultiplier;
      if (kind === 'watch_tower' && ef.towerHpMultiplier) techMult *= ef.towerHpMultiplier;
    }
    return Math.round(base * ageMult * techMult);
  }

  private computeFarmFoodAmount(team: TeamId): number {
    let amount = BUILDINGS.farm.farmFoodAmount ?? 300;
    const player = this.players[team];
    if (player) {
      for (const tid of player.researchedTechs) {
        const bonus = TECHS[tid]?.effects?.farmFoodBonus;
        if (bonus) amount += bonus;
      }
    }
    return amount;
  }

  private getEffectiveUnitSpeed(u: UnitEntity): number {
    let speed = UNITS[u.kind].moveSpeed;
    const player = this.players[u.team];

    const civMods = CIVS[player.civ].modifiers;
    if (u.kind === 'cavalry' || u.kind === 'takeda_akazonae') {
      speed *= civMods.cavalrySpeedMultiplier;
    }
    if (UNITS[u.kind].armorClasses.includes('infantry')) {
      speed *= civMods.infantrySpeedMultiplier;
    }
    for (const tid of player.researchedTechs) {
      const ef = TECHS[tid]?.effects;
      if (!ef) continue;
      if (u.kind === 'villager' && ef.villagerMoveMultiplier) speed *= ef.villagerMoveMultiplier;
      if ((u.kind === 'cavalry' || u.kind === 'takeda_akazonae') && ef.cavalryMoveMultiplier) {
        speed *= ef.cavalryMoveMultiplier;
      }
      if (
        (u.kind === 'samurai' ||
          u.kind === 'tokugawa_hatamoto' ||
          u.kind === 'cavalry' ||
          u.kind === 'takeda_akazonae' ||
          u.kind === 'daimyo') &&
        ef.bushidoMoveMultiplier
      ) {
        speed *= ef.bushidoMoveMultiplier;
      }
      if ((u.kind === 'shinobi' || u.kind === 'iga_jonin') && ef.shinobiMoveMultiplier) {
        speed *= ef.shinobiMoveMultiplier;
      }
      if (u.kind === 'ozutsu' && ef.siegeMoveMultiplier) speed *= ef.siegeMoveMultiplier;
      if (u.kind !== 'villager' && ef.allCombatMoveMultiplier) speed *= ef.allCombatMoveMultiplier;
      if (UNITS[u.kind].isAltarHero && ef.heroMoveMultiplier) speed *= ef.heroMoveMultiplier;
    }
    if (u.buffTimer && u.buffTimer > 0) {
      speed *= 1.3;
    }
    if (u.stealthTimer && u.stealthTimer > 0) {
      speed *= 1.22;
    }
    if (u.kind === 'hero_shiro' && (u.flyingTimer ?? 0) > 0) {
      speed *= 1.42;
    } else if (u.kind === 'hero_shiro' && (u.shiroDismountedTimer ?? 0) > 0) {
      speed *= 0.84;
    }
    if (u.slowTimer && u.slowTimer > 0) {
      speed *= 0.55;
    }
    if (u.kind === 'demon_jorogumo' && u.jorogumoMutated) {
      speed *= 1.12;
    }
    if (u.kind === 'peaceful_peasant' && (u.hurtTimer ?? 0) > 0) {
      speed = Math.min(speed, 2.65);
    }
    if (u.formationSpeedCap !== undefined && u.formationSpeedCap > 0) {
      speed = Math.min(speed, u.formationSpeedCap);
    }

    return speed;
  }

  private updateLavaFissures(dt: number): void {
    for (let i = this.lavaFissures.length - 1; i >= 0; i--) {
      const f = this.lavaFissures[i]!;
      f.life -= dt;
      if (f.life <= 0) {
        this.lavaFissures.splice(i, 1);
        continue;
      }
      f.tickTimer -= dt;
      if (f.tickTimer > 0) continue;
      f.tickTimer = 0.35;

      const abx = f.endX - f.startX;
      const abz = f.endZ - f.startZ;
      const abLenSq = Math.max(0.001, abx * abx + abz * abz);
      const halfW = f.width * 0.5;
      const tickDmg = Math.max(4, Math.round(f.dps * 0.35));

      for (let j = 0; j < this.units.length; j++) {
        const u = this.units[j]!;
        if (u.team === f.team || u.hp <= 0 || u.garrisonedInId !== null) continue;
        if (u.fireImmune || u.isDemonCopy || (u.invulnerableTimer ?? 0) > 0) continue;
        const apx = u.x - f.startX;
        const apz = u.z - f.startZ;
        const t = clamp((apx * abx + apz * abz) / abLenSq, 0, 1);
        const cx = f.startX + abx * t;
        const cz = f.startZ + abz * t;
        const dist = Math.hypot(u.x - cx, u.z - cz);
        if (dist <= halfW + u.radius) {
          this.applyDamageToUnit(u, tickDmg, 'spirit', f.team, 0.24, true);
          if (u.hp > 0) {
            u.burnTimer = Math.max(u.burnTimer ?? 0, 4.0);
          }
        }
      }
      // Also scorch hostile mythic yokai caught in the lava crack!
      for (let j = 0; j < this.animals.length; j++) {
        const a = this.animals[j]!;
        if (a.dead || a.isSacred || !a.isHostile) continue;
        const apx = a.x - f.startX;
        const apz = a.z - f.startZ;
        const t = clamp((apx * abx + apz * abz) / abLenSq, 0, 1);
        const cx = f.startX + abx * t;
        const cz = f.startZ + abz * t;
        if (Math.hypot(a.x - cx, a.z - cz) <= halfW + a.radius) {
          const heroSrc = this.units.find((u) => u.id === f.sourceUnitId) ?? null;
          this.applyDamageToAnimal(a, tickDmg, heroSrc);
        }
      }
    }
  }

  private updateSolarSuns(dt: number): void {
    for (let i = this.solarSuns.length - 1; i >= 0; i--) {
      const s = this.solarSuns[i]!;
      s.age += dt;
      const caster = this.units.find((u) => u.id === s.casterUnitId && u.hp > 0 && u.garrisonedInId === null);
      if (caster) {
        s.x = caster.x;
        s.y = caster.y + 5.2;
        s.z = caster.z;
      }

      // At 1.35s: Sun reaches full solar zenith -> incinerate 10 random non-commander enemies & grant +40% atk/spd for 8s!
      if (!s.detonated && s.age >= 1.35) {
        s.detonated = true;
        const strikeRadSq = 28.0 * 28.0;
        const candidates: UnitEntity[] = [];
        for (let j = 0; j < this.units.length; j++) {
          const u = this.units[j]!;
          if (u.team === s.team || u.hp <= 0 || u.garrisonedInId !== null) continue;
          if (u.kind === 'daimyo' || UNITS[u.kind].isAltarHero) continue; // Exclude Commanders & Heroes!
          if ((u.invulnerableTimer ?? 0) > 0) continue;
          const dx = u.x - s.x;
          const dz = u.z - s.z;
          if (dx * dx + dz * dz <= strikeRadSq) {
            candidates.push(u);
          }
        }
        // Deterministic Fisher-Yates shuffle to pick 10 random enemy targets
        for (let k = candidates.length - 1; k > 0; k--) {
          const r = Math.floor(this.rng() * (k + 1));
          const tmp = candidates[k]!;
          candidates[k] = candidates[r]!;
          candidates[r] = tmp;
        }
        const victims = candidates.slice(0, 10);
        for (let k = 0; k < victims.length; k++) {
          const v = victims[k]!;
          const vx = v.x;
          const vy = v.y;
          const vz = v.z;
          this.applyDamageToUnit(v, v.maxHp + 9999, 'spirit', s.team, 0.42, false);
          this.events.push({
            type: 'hero_solar_zenith_strike',
            team: s.team,
            pos: { x: vx, y: vy + 0.8, z: vz },
            entityId: v.id,
            detail: `${s.x.toFixed(1)},${s.y.toFixed(1)},${s.z.toFixed(1)}`,
          });
        }
        // Grant +40% attack speed & +40% attack damage for 8 seconds to Dzumamoto and all nearby allies!
        const buffRadSq = 18.0 * 18.0;
        for (let j = 0; j < this.units.length; j++) {
          const ally = this.units[j]!;
          if (ally.team !== s.team || ally.hp <= 0 || ally.garrisonedInId !== null) continue;
          const dx = ally.x - s.x;
          const dz = ally.z - s.z;
          if (dx * dx + dz * dz <= buffRadSq) {
            ally.solarBuffTimer = Math.max(ally.solarBuffTimer ?? 0, 8.0);
          }
        }
        // Always emit a zenith climax pulse even if no non-commander enemies were in range
        if (victims.length === 0) {
          this.events.push({
            type: 'hero_solar_zenith_strike',
            team: s.team,
            pos: { x: s.x, y: s.y - 3.5, z: s.z },
            entityId: s.casterUnitId,
            detail: `${s.x.toFixed(1)},${s.y.toFixed(1)},${s.z.toFixed(1)}`,
          });
        }
      }

      if (s.age >= s.maxLife) {
        this.solarSuns.splice(i, 1);
      }
    }
  }

  private getEffectiveUnitRange(u: UnitEntity): number {
    const stats = UNITS[u.kind];
    let range = stats.range;
    const player = this.players[u.team];

    if (u.kind === 'yumi') {
      const mods = CIVS[player.civ].modifiers;
      if (player.age >= 3) range += mods.archerRangeKamakuraBonus;
      if (player.age >= 4) range += mods.archerRangeSengokuBonus;
    }
    for (const tid of player.researchedTechs) {
      const ef = TECHS[tid]?.effects;
      if (!ef) continue;
      if (u.kind === 'yumi' && ef.rangedRangeBonus) range += ef.rangedRangeBonus;
      if ((u.kind === 'shinobi' || u.kind === 'iga_jonin') && ef.shinobiRangeBonus) {
        range += ef.shinobiRangeBonus;
      }
      if (stats.armorClasses.includes('gunpowder') && ef.gunpowderRangeBonus) range += ef.gunpowderRangeBonus;
      if (u.kind === 'ozutsu' && ef.siegeRangeBonus) range += ef.siegeRangeBonus;
    }

    return range;
  }

  private hasDaimyoAura(unit: UnitEntity): boolean {
    const auraRadius = UNITS.daimyo.auraRadius ?? 10;
    const rSq = auraRadius * auraRadius;
    this.ensureUnitSpatialHash();
    const dim = this.hashGridDim;
    const invCell = 1 / this.hashCellSize;
    const minCx = clamp(Math.floor((unit.x - auraRadius + MAP_HALF) * invCell), 0, dim - 1);
    const maxCx = clamp(Math.floor((unit.x + auraRadius + MAP_HALF) * invCell), 0, dim - 1);
    const minCz = clamp(Math.floor((unit.z - auraRadius + MAP_HALF) * invCell), 0, dim - 1);
    const maxCz = clamp(Math.floor((unit.z + auraRadius + MAP_HALF) * invCell), 0, dim - 1);
    for (let gz = minCz; gz <= maxCz; gz++) {
      const rowBase = gz * dim;
      for (let gx = minCx; gx <= maxCx; gx++) {
        for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
          const d = this.units[idx]!;
          if (d.team !== unit.team || d.kind !== 'daimyo' || d.hp <= 0 || d.garrisonedInId !== null) continue;
          if (d.id === unit.id) continue;
          const dx = d.x - unit.x;
          const dz = d.z - unit.z;
          if (dx * dx + dz * dz <= rSq) return true;
        }
      }
    }
    return false;
  }

  private isDemonUnit(unit: UnitEntity): boolean {
    return UNITS[unit.kind].armorClasses.includes('demon') || Boolean(unit.isDemonCopy);
  }

  private computeUnitAttackOutput(
    attacker: UnitEntity,
    target: UnitEntity | null
  ): { damage: number; bonusVsBuilding: number } {
    const stats = UNITS[attacker.kind];
    const player = this.players[attacker.team];
    let atk = stats.attack;
    let bonusVsBuilding = stats.bonusVs.building ?? 0;

    if (stats.armorClasses.includes('gunpowder')) {
      atk = Math.round(atk * CIVS[player.civ].modifiers.gunpowderAttackMultiplier);
    }
    if (stats.isAltarHero && attacker.heroLevel && attacker.heroLevel > 1) {
      // Dota 2 Primary Attribute damage scaling (+5 dmg/lvl; +10 dmg/lvl for Shiro)
      atk += (attacker.heroLevel - 1) * (attacker.kind === 'hero_shiro' ? 10 : 5);
    }

    for (const tid of player.researchedTechs) {
      const ef = TECHS[tid]?.effects;
      if (!ef) continue;
      if (
        attacker.kind !== 'villager' &&
        !stats.projectileKind &&
        (stats.damageType === 'melee' || stats.damageType === 'spirit') &&
        ef.meleeAttackBonus
      ) {
        atk += ef.meleeAttackBonus;
      }
      if (attacker.kind === 'ashigaru' && ef.ashigaruAttackBonus) atk += ef.ashigaruAttackBonus;
      if ((attacker.kind === 'sohei' || attacker.kind === 'uesugi_yamabushi') && ef.soheiAttackBonus) {
        atk += ef.soheiAttackBonus;
      }
      if ((attacker.kind === 'cavalry' || attacker.kind === 'takeda_akazonae') && ef.cavalryAttackBonus) {
        atk += ef.cavalryAttackBonus;
      }
      if (
        (attacker.kind === 'samurai' ||
          attacker.kind === 'tokugawa_hatamoto' ||
          attacker.kind === 'cavalry' ||
          attacker.kind === 'takeda_akazonae' ||
          attacker.kind === 'daimyo') &&
        ef.bushidoAttackBonus
      ) {
        atk += ef.bushidoAttackBonus;
      }
      if (attacker.kind === 'yumi') {
        if (ef.rangedAttackBonus) atk += ef.rangedAttackBonus;
        if (ef.rangedBuildingBonus) bonusVsBuilding += ef.rangedBuildingBonus;
      }
      if ((attacker.kind === 'shinobi' || attacker.kind === 'iga_jonin') && ef.shinobiAttackBonus) {
        atk += ef.shinobiAttackBonus;
      }
      if (stats.armorClasses.includes('gunpowder') && ef.gunpowderAttackBonus) atk += ef.gunpowderAttackBonus;
      if (attacker.kind === 'ozutsu' && ef.siegeAttackBonus) atk += ef.siegeAttackBonus;
      if (stats.isAltarHero && ef.heroAttackMultiplier) atk = Math.round(atk * ef.heroAttackMultiplier);
    }

    if (this.hasDaimyoAura(attacker)) {
      atk = Math.round(atk * 1.2);
    }
    if (attacker.solarBuffTimer && attacker.solarBuffTimer > 0) {
      atk = Math.round(atk * 1.4); // Dzumamoto Solar Zenith +40% damage!
    }
    // Kitsune Tier 400 (+20% for non-demons) & Oni Karma (strictly Demons ONLY: +15% at >=200, +35% at >=400!)
    const isDemon = this.isDemonUnit(attacker);
    if ((player.alignment ?? 0) >= 400 && !isDemon) {
      atk = Math.round(atk * 1.20);
    } else if (isDemon) {
      const oniScore = Math.max(0, -(player.alignment ?? 0));
      if (oniScore >= 400) {
        atk = Math.round(atk * 1.35);
      } else if (oniScore >= 200) {
        atk = Math.round(atk * 1.15);
      }
    }
    if (attacker.curseTimer && attacker.curseTimer > 0) {
      atk = Math.max(1, Math.round(atk * 0.62)); // Dzumamoto Eclipse Curse -38% damage!
    }

    let bonus = 0;
    if (target) {
      const targetStats = UNITS[target.kind];
      for (const cls of targetStats.armorClasses) {
        const b = stats.bonusVs[cls];
        if (b) bonus += b;
      }
      if (target.kind === 'ashigaru' && stats.bonusVs.ashigaru) {
        bonus += stats.bonusVs.ashigaru;
      }
    }

    let totalDmg = atk + bonus;
    if (target && stats.armorClasses.includes('monk') && this.isDemonUnit(target)) {
      totalDmg = Math.round(totalDmg * 1.45);
    }

    return {
      damage: totalDmg,
      bonusVsBuilding,
    };
  }

  private applyDamageToUnit(
    target: UnitEntity,
    rawDamage: number,
    damageType: DamageType,
    attackerTeam: TeamId,
    flashDuration = 0.22,
    isFire = false
  ): void {
    if (target.hp <= 0) return;
    // Shield of Goddess Sunmo (Edoia Pacifists), Quest NPCs (Samurai & Wife), & Active Gift of Sunmo: ZERO damage!
    if (target.team === NEUTRAL_TEAM_EDOIA || target.team === NEUTRAL_TEAM_QUEST || this.sunmoPeaceTimer > 0) return;
    // Shumon Nomads steal gold & food when raiding villagers!
    if (attackerTeam === NEUTRAL_TEAM_SHUMON && target.kind === 'villager' && isPlayableTeam(target.team)) {
      const victimPlayer = this.players[target.team];
      victimPlayer.resources.food = Math.max(0, victimPlayer.resources.food - 25);
      victimPlayer.resources.gold = Math.max(0, victimPlayer.resources.gold - 25);
    }
    // Full Invulnerability (Dzumamoto 5s Solar Transcendence), Devour-grabbed victim & emerging Terracotta protection!
    if ((target.invulnerableTimer ?? 0) > 0) return;
    if (target.devouredByHeroId != null) return;
    if ((target.emergeTimer ?? 0) > 0 || (target.awakenDelay ?? 0) > 0) return;
    // Fire resistance / immunity (Demon Copies & Demon Onijutsu)!
    if (isFire && (target.fireImmune || target.isDemonCopy)) return;
    const stats = UNITS[target.kind];
    const targetPlayer = this.players[target.team];

    let meleeArmor = stats.meleeArmor;
    let pierceArmor = stats.pierceArmor;

    for (const tid of targetPlayer.researchedTechs) {
      const ef = TECHS[tid]?.effects;
      if (!ef) continue;
      if (target.kind === 'villager' && ef.villagerArmorBonus) {
        meleeArmor += ef.villagerArmorBonus[0];
        pierceArmor += ef.villagerArmorBonus[1];
      }
      if ((stats.armorClasses.includes('infantry') || stats.armorClasses.includes('cavalry')) && ef.infantryCavalryArmorBonus) {
        meleeArmor += ef.infantryCavalryArmorBonus[0];
        pierceArmor += ef.infantryCavalryArmorBonus[1];
      }
      if ((target.kind === 'cavalry' || target.kind === 'takeda_akazonae') && ef.cavalryArmorBonus) {
        meleeArmor += ef.cavalryArmorBonus[0];
        pierceArmor += ef.cavalryArmorBonus[1];
      }
      if (target.kind !== 'villager' && ef.allCombatArmorBonus) {
        meleeArmor += ef.allCombatArmorBonus[0];
        pierceArmor += ef.allCombatArmorBonus[1];
      }
      if (stats.isAltarHero && ef.heroArmorBonus) {
        meleeArmor += ef.heroArmorBonus[0];
        pierceArmor += ef.heroArmorBonus[1];
      }
    }

    // Tokugawa Hatamoto protective aura: nearby allies take 20% reduced damage!
    let hatamotoMitigation = 1.0;
    const hatamotoRad = UNITS.tokugawa_hatamoto.auraRadius ?? 6.0;
    const hatamotoRadSq = hatamotoRad * hatamotoRad;
    this.ensureUnitSpatialHash();
    const hDim = this.hashGridDim;
    const hInvCell = 1 / this.hashCellSize;
    const hMinCx = clamp(Math.floor((target.x - hatamotoRad + MAP_HALF) * hInvCell), 0, hDim - 1);
    const hMaxCx = clamp(Math.floor((target.x + hatamotoRad + MAP_HALF) * hInvCell), 0, hDim - 1);
    const hMinCz = clamp(Math.floor((target.z - hatamotoRad + MAP_HALF) * hInvCell), 0, hDim - 1);
    const hMaxCz = clamp(Math.floor((target.z + hatamotoRad + MAP_HALF) * hInvCell), 0, hDim - 1);
    for (let gz = hMinCz; gz <= hMaxCz && hatamotoMitigation === 1.0; gz++) {
      const rowBase = gz * hDim;
      for (let gx = hMinCx; gx <= hMaxCx && hatamotoMitigation === 1.0; gx++) {
        for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
          const h = this.units[idx]!;
          if (h.team !== target.team || h.kind !== 'tokugawa_hatamoto' || h.hp <= 0 || h.garrisonedInId !== null) {
            continue;
          }
          const dx = h.x - target.x;
          const dz = h.z - target.z;
          if (dx * dx + dz * dz <= hatamotoRadSq) {
            hatamotoMitigation = 0.8;
            break;
          }
        }
      }
    }

    const heroArmorBonus = stats.isAltarHero && target.heroLevel ? Math.floor((target.heroLevel - 1) * 0.6) : 0;
    const armor =
      damageType === 'melee'
        ? meleeArmor + heroArmorBonus
        : damageType === 'pierce'
          ? pierceArmor + heroArmorBonus
          : damageType === 'gunpowder'
            ? Math.floor((pierceArmor + heroArmorBonus) * 0.5)
            : 0; // 'siege' & 'spirit' bypass physical armor
    const finalDmg = Math.max(1, Math.round((rawDamage - armor) * hatamotoMitigation));
    target.hp = Math.max(0, target.hp - finalDmg);
    target.hitFlashTimer = Math.max(target.hitFlashTimer, flashDuration);
    if (target.hp > 0 && attackerTeam !== target.team && target.team !== NEUTRAL_TEAM_PEASANTS) {
      target.hurtTimer = Math.max(target.hurtTimer ?? 0, 3.5);
    }

    if (target.team === NEUTRAL_TEAM_PEASANTS && target.hp > 0) {
      const atkUnit = this.units.find((u) => u.team === attackerTeam && u.hp > 0 && Math.hypot(u.x - target.x, u.z - target.z) < 30);
      const fromX = atkUnit ? atkUnit.x : target.x + (this.rng() - 0.5) * 4;
      const fromZ = atkUnit ? atkUnit.z : target.z + (this.rng() - 0.5) * 4;
      this.triggerPeasantPanic(target.x, target.z, fromX, fromZ, 12.0, 8.5);
      if (isPlayableTeam(attackerTeam)) {
        this.failPeasantQuestForEntity(target.id, 'unit');
      }
    } else if (
      attackerTeam !== target.team &&
      target.team !== NEUTRAL_TEAM_EDOIA &&
      target.team !== NEUTRAL_TEAM_QUEST &&
      this.sunmoPeaceTimer <= 0
    ) {
      let nearestAtkUnit: UnitEntity | null = null;
      let bestAtkDist = 28.0;
      for (let ai = 0; ai < this.units.length; ai++) {
        const au = this.units[ai]!;
        if (au.team !== attackerTeam || au.hp <= 0 || au.garrisonedInId !== null || (au.stealthTimer ?? 0) > 0) {
          continue;
        }
        const ad = Math.hypot(au.x - target.x, au.z - target.z);
        if (ad < bestAtkDist) {
          bestAtkDist = ad;
          nearestAtkUnit = au;
        }
      }
      if (nearestAtkUnit) {
        this.alertDefendersNearPoint(
          target.team,
          target.x,
          target.z,
          nearestAtkUnit.x,
          nearestAtkUnit.z,
          14.0,
          nearestAtkUnit.id
        );
      } else {
        const nearBeast = this.findNearestHostileAnimal(target.x, target.z, target.team, 18.0);
        if (nearBeast) {
          this.alertDefendersNearPoint(target.team, target.x, target.z, nearBeast.x, nearBeast.z, 14.0);
        }
      }
    }

    this.maybeEmitUnderAttack(target.team, target.x, target.y, target.z, target.id);

    if (target.hp <= 0) {
      const creditTeam = target.possessedOriginalTeam ?? target.team;
      const creditPlayer = this.players[creditTeam] ?? targetPlayer;

      // Slaughtering enemy villagers raises Demon Oni karma (+18 Oni); killing peaceful valley peasants raises Oni (+14 Oni / -14 Kitsune) & grants modest plunder!
      if (target.kind === 'peaceful_peasant' && target.team === NEUTRAL_TEAM_PEASANTS) {
        this.triggerPeasantPanic(target.x, target.z, target.x, target.z, 14.0, 9.0);
        if (isPlayableTeam(attackerTeam)) {
          this.failPeasantQuestForEntity(target.id, 'unit');
          this.adjustAlignment(attackerTeam, -14, 'Убийство мирного жителя (+14 Они / -14 Кицунэ)');
          const atkPl = this.players[attackerTeam];
          atkPl.resources.food += 20;
          atkPl.resources.gold += 12;
          this.events.push({
            type: 'peasant_plunder',
            team: attackerTeam,
            pos: { x: target.x, y: target.y + 1.1, z: target.z },
            entityId: target.id,
            detail: 'Убит мирный житель: +20 еды, +12 золота · +14 Они / -14 Кицунэ',
          });
        }
      } else if (target.kind === 'villager' && isPlayableTeam(attackerTeam) && attackerTeam !== creditTeam) {
        this.adjustAlignment(attackerTeam, -18, 'Убийство крестьянина (+18 Они)');
      }
      this.cancelPendingAttack(target);
      target.gatherTool = null;
      target.animState = 'Death';
      target.deathTimer = 0;
      target.vx = 0;
      target.vz = 0;
      target.knockVx = 0;
      target.knockVz = 0;
      target.chargeTimer = 0;
      target.isCharged = false;
      target.selected = false;

      // 1. Demon Akuryo Emergence: possessed host dies -> possessing spirit bursts free once!
      if (target.possessedByTeam !== undefined) {
        const spiritTeam = target.possessedByTeam;
        const spiritHp = Math.min(UNITS.demon_akuryo.hp, Math.max(85, target.possessedSpiritHp ?? UNITS.demon_akuryo.hp));
        target.possessedByTeam = undefined;
        target.possessedSpiritHp = undefined;
        const emerged = this.spawnUnitEntity(spiritTeam, 'demon_akuryo', target.x, target.z, target.rotation);
        emerged.hp = spiritHp;
        emerged.possessionUsed = true;
        emerged.stance = 'aggressive';
        this.recomputePopulation(spiritTeam);
        if (creditTeam !== spiritTeam) {
          this.recomputePopulation(creditTeam);
        }
        this.events.push({
          type: 'demon_possess_emerge',
          team: spiritTeam,
          pos: { x: emerged.x, y: emerged.y + 0.9, z: emerged.z },
          entityId: emerged.id,
        });
      }

      // 2. Demon Ondeko Death Release: free all entranced dancing victims!
      if (target.kind === 'demon_ondeko') {
        for (let vi = 0; vi < this.units.length; vi++) {
          const v = this.units[vi]!;
          if (v.danceDrainedById === target.id) {
            v.danceDrainedById = undefined;
            v.danceTranceTimer = 0;
          }
        }
      }

      // 3. Demon Jorogumo Corpse Eat: nearest living hostile demon_jorogumo within 6.5m devours fallen mortal corpse!
      if (!this.isDemonUnit(target)) {
        let bestJoro: UnitEntity | null = null;
        let bestJoroDist = 6.5;
        for (let ji = 0; ji < this.units.length; ji++) {
          const joro = this.units[ji]!;
          if (
            joro.kind !== 'demon_jorogumo' ||
            joro.hp <= 0 ||
            joro.garrisonedInId !== null ||
            (joro.jorogumoEatTimer ?? 0) > 0 ||
            !this.areTeamsHostile(joro.team, target.team)
          ) {
            continue;
          }
          const jd = Math.hypot(joro.x - target.x, joro.z - target.z);
          if (jd <= bestJoroDist) {
            bestJoroDist = jd;
            bestJoro = joro;
          }
        }
        if (bestJoro) {
          const dxC = target.x - bestJoro.x;
          const dzC = target.z - bestJoro.z;
          const distC = Math.hypot(dxC, dzC);
          if (distC > 0.1) {
            const step = Math.min(1.2, Math.max(0, distC - 0.55));
            if (step > 0.05) {
              const nx = clamp(bestJoro.x + (dxC / distC) * step, -MAP_HALF + 2, MAP_HALF - 2);
              const nz = clamp(bestJoro.z + (dzC / distC) * step, -MAP_HALF + 2, MAP_HALF - 2);
              if (this.nav.isWorldWalkable(nx, nz)) {
                bestJoro.x = nx;
                bestJoro.z = nz;
                bestJoro.y = this.map.sampleHeight(nx, nz);
              }
            }
          }
          bestJoro.rotation = Math.atan2(target.x - bestJoro.x, target.z - bestJoro.z);
          this.cancelPendingAttack(bestJoro);
          bestJoro.vx = 0;
          bestJoro.vz = 0;
          bestJoro.order = { kind: 'idle' };
          bestJoro.waypoints = [];
          bestJoro.jorogumoMutated = true;
          bestJoro.jorogumoEatTimer = 2.1;
          bestJoro.jorogumoCombatCooldown = 7.0;
          bestJoro.animState = 'Eat';
          this.events.push({
            type: 'demon_jorogumo_eat',
            team: bestJoro.team,
            pos: { x: bestJoro.x, y: bestJoro.y + 0.6, z: bestJoro.z },
            entityId: bestJoro.id,
          });
        }
      }

      if (stats.isAltarHero) {
        creditPlayer.heroSavedKind = target.kind;
        creditPlayer.heroSavedLevel = target.heroLevel ?? 1;
        creditPlayer.heroSavedXp = target.heroXp ?? 0;
        // Fate-link: if Dragon Rider Shiro dies while separated, Dragon Kansai dies with him!
        if (target.kind === 'hero_shiro') {
          for (let di = 0; di < this.units.length; di++) {
            const dr = this.units[di]!;
            if (dr.kind === 'kansai_dragon' && dr.dragonOwnerHeroId === target.id && dr.hp > 0) {
              dr.hp = 0;
              dr.animState = 'Death';
              dr.deathTimer = 0;
              dr.vx = 0;
              dr.vz = 0;
              dr.selected = false;
              dr.order = { kind: 'idle' };
              this.events.push({
                type: 'unit_died',
                team: dr.team,
                pos: { x: dr.x, y: dr.y + 1.2, z: dr.z },
                entityId: dr.id,
              });
            }
          }
        }
      } else if (target.kind === 'kansai_dragon') {
        // If separate Kansai falls early, immediately reunite his spirit back with Shiro!
        const owner =
          target.dragonOwnerHeroId != null
            ? this.units.find((h) => h.id === target.dragonOwnerHeroId && h.hp > 0)
            : null;
        if (owner) {
          owner.shiroDismountedTimer = 0;
          this.events.push({
            type: 'hero_dragon_reunite',
            team: owner.team,
            pos: { x: owner.x, y: owner.y + 1.6, z: owner.z },
            entityId: owner.id,
          });
        }
      } else if (target.kind !== 'daimyo' && target.kind !== 'terracotta_warrior' && !target.isDemonCopy) {
        // Record fallen regular warriors (both enemy & ally) for Demon Onijutsu's Ultimate [4]!
        this.fallenUnits.push({ kind: target.kind, team: creditTeam });
        if (this.fallenUnits.length > 64) {
          this.fallenUnits.shift();
        }
      }
      creditPlayer.stats.unitsLost++;
      if (attackerTeam !== creditTeam) {
        const atkPlayer = this.players[attackerTeam];
        atkPlayer.stats.enemiesKilled++;
        const atkMods = CIVS[atkPlayer.civ].modifiers;
        if (atkMods.killGoldBounty > 0) {
          atkPlayer.resources.gold += atkMods.killGoldBounty;
        }
        if (atkMods.killSpiritBonus > 0) {
          atkPlayer.spirit = Math.min(atkPlayer.maxSpirit, atkPlayer.spirit + atkMods.killSpiritBonus);
        }
        if (stats.isAltarHero && isPlayableTeam(attackerTeam)) {
          atkPlayer.resources.gold += 100 * (target.heroLevel ?? 1);
        }
        const xpReward = stats.isAltarHero ? 120 : target.kind === 'daimyo' || target.kind === 'ozutsu' ? 75 : 35;
        this.grantHeroXpNear(attackerTeam, target.x, target.z, xpReward);
      }
      this.events.push({
        type: 'unit_died',
        team: creditTeam,
        pos: { x: target.x, y: target.y, z: target.z },
        entityId: target.id,
      });
    }
  }

  private applyKnockback(target: UnitEntity, fromX: number, fromZ: number, impulse: number): void {
    if (target.hp <= 0 || target.garrisonedInId !== null) return;
    if ((target.invulnerableTimer ?? 0) > 0) return;
    const scale = target.kind === 'ozutsu' ? 0.2 : 1.0;
    const dx = target.x - fromX;
    const dz = target.z - fromZ;
    const dist = Math.hypot(dx, dz);
    let nx: number;
    let nz: number;
    if (dist < 1e-4) {
      const ang = ((target.id * 2654435761) % 360) * (Math.PI / 180);
      nx = Math.cos(ang);
      nz = Math.sin(ang);
    } else {
      nx = dx / dist;
      nz = dz / dist;
    }

    let vx = (target.knockVx ?? 0) + nx * impulse * scale;
    let vz = (target.knockVz ?? 0) + nz * impulse * scale;
    const mag = Math.hypot(vx, vz);
    if (mag > 11.0) {
      const clampScale = 11.0 / mag;
      vx *= clampScale;
      vz *= clampScale;
    }
    target.knockVx = vx;
    target.knockVz = vz;
  }

  private applyDamageToBuilding(
    target: BuildingEntity,
    rawDamage: number,
    damageType: DamageType,
    attackerTeam: TeamId
  ): void {
    if (target.hp <= 0) return;
    if (target.team === NEUTRAL_TEAM_EDOIA || target.team === NEUTRAL_TEAM_QUEST || this.sunmoPeaceTimer > 0) return;
    if (
      attackerTeam === NEUTRAL_TEAM_SHUMON &&
      isPlayableTeam(target.team) &&
      (target.kind === 'town_center' || target.kind === 'mill' || target.kind === 'mining_camp' || target.kind === 'market')
    ) {
      const vp = this.players[target.team];
      vp.resources.food = Math.max(0, vp.resources.food - 15);
      vp.resources.gold = Math.max(0, vp.resources.gold - 15);
    }
    const stats = BUILDINGS[target.kind];
    const targetPlayer = this.players[target.team];

    let meleeArmor = stats.meleeArmor;
    let pierceArmor = stats.pierceArmor;
    for (const tid of targetPlayer.researchedTechs) {
      const ef = TECHS[tid]?.effects;
      if (!ef) continue;
      if (ef.buildingArmorBonus) {
        meleeArmor += ef.buildingArmorBonus[0];
        pierceArmor += ef.buildingArmorBonus[1];
      }
      if (target.kind === 'house' && ef.houseArmorBonus) {
        meleeArmor += ef.houseArmorBonus[0];
        pierceArmor += ef.houseArmorBonus[1];
      }
      if (target.kind === 'wall' && ef.wallArmorBonus) {
        meleeArmor += ef.wallArmorBonus[0];
        pierceArmor += ef.wallArmorBonus[1];
      }
    }

    const armor =
      damageType === 'melee'
        ? meleeArmor
        : damageType === 'pierce'
          ? pierceArmor
          : damageType === 'gunpowder'
            ? Math.floor(pierceArmor * 0.5)
            : 0;
    const finalDmg = Math.max(1, rawDamage - armor);
    target.hp = Math.max(0, target.hp - finalDmg);

    if (target.team === NEUTRAL_TEAM_PEASANTS && target.hp > 0) {
      this.triggerPeasantPanic(target.x, target.z, target.x, target.z, 14.0, 8.5);
      if (isPlayableTeam(attackerTeam)) {
        this.failPeasantQuestForEntity(target.id, 'building');
      }
    }

    this.maybeEmitUnderAttack(target.team, target.x, target.y, target.z, target.id);

    if (target.hp <= 0) {
      target.hp = 0;
      target.selected = false;
      if (attackerTeam !== target.team) {
        this.players[attackerTeam].stats.buildingsRazed++;
      }
      if (target.team === NEUTRAL_TEAM_PEASANTS) {
        this.triggerPeasantPanic(target.x, target.z, target.x, target.z, 18.0, 11.0);
        if (isPlayableTeam(attackerTeam)) {
          this.failPeasantQuestForEntity(target.id, 'building');
          let oniGain = 14;
          let woodGain = 35;
          let foodGain = 30;
          let goldGain = 0;
          if (target.kind === 'house') {
            oniGain = 18;
            woodGain = 45;
            foodGain = 0;
            goldGain = 30;
          } else if (target.kind === 'farm') {
            oniGain = 10;
            woodGain = 0;
            foodGain = 45;
            goldGain = 0;
          } else if (target.kind === 'mill') {
            oniGain = 15;
            woodGain = 40;
            foodGain = 55;
            goldGain = 0;
          }
          this.adjustAlignment(
            attackerTeam,
            -oniGain,
            `Разграбление постройки хутора (+${oniGain} Они / -${oniGain} Кицунэ)`
          );
          const atkPl = this.players[attackerTeam];
          atkPl.resources.wood += woodGain;
          atkPl.resources.food += foodGain;
          atkPl.resources.gold += goldGain;
          const lootParts: string[] = [];
          if (woodGain > 0) lootParts.push(`+${woodGain} дерева`);
          if (foodGain > 0) lootParts.push(`+${foodGain} еды`);
          if (goldGain > 0) lootParts.push(`+${goldGain} золота`);
          this.events.push({
            type: 'peasant_plunder',
            team: attackerTeam,
            pos: { x: target.x, y: target.y + 1.4, z: target.z },
            entityId: target.id,
            detail: `Усадьба разграблена! ${lootParts.join(', ')} · +${oniGain} Они / -${oniGain} Кицунэ`,
          });
        }
      }
      this.events.push({
        type: 'building_destroyed',
        team: target.team,
        pos: { x: target.x, y: target.y, z: target.z },
        entityId: target.id,
        detail: target.kind,
      });
    }
  }

  private maybeEmitUnderAttack(team: TeamId, x: number, y: number, z: number, entityId: number): void {
    if (this.elapsedSeconds - this.lastUnderAttackEventTime[team] >= 6.0) {
      this.lastUnderAttackEventTime[team] = this.elapsedSeconds;
      this.events.push({
        type: 'under_attack',
        team,
        pos: { x, y, z },
        entityId,
      });
    }
  }

  // ==================== ECONOMY & UTILITIES ====================

  private computeGatherRate(unit: UnitEntity, resourceKind: ResourceKind, sourceKind: string): number {
    const player = this.players[unit.team];
    const mods = CIVS[player.civ].modifiers;

    let baseRate = 1.05;
    if (resourceKind === 'wood') baseRate = 1.1;
    else if (resourceKind === 'food') {
      baseRate = sourceKind === 'deer' ? 1.35 : 1.15;
    } else if (resourceKind === 'gold') baseRate = 1.0;
    else if (resourceKind === 'stone') baseRate = 0.95;

    let mult = mods.gatherRates[resourceKind];
    if (sourceKind === 'berry_bush' || sourceKind === 'deer') {
      mult *= mods.forageGatherMultiplier;
    }
    for (const tid of player.researchedTechs) {
      const ef = TECHS[tid]?.effects;
      if (!ef) continue;
      if (ef.allGatherMultiplier) mult *= ef.allGatherMultiplier;
      if (resourceKind === 'wood' && ef.woodGatherMultiplier) mult *= ef.woodGatherMultiplier;
      if (resourceKind === 'food' && ef.foodGatherMultiplier) mult *= ef.foodGatherMultiplier;
      if (sourceKind === 'farm' && ef.farmGatherMultiplier) mult *= ef.farmGatherMultiplier;
      if (resourceKind === 'gold' && ef.goldGatherMultiplier) mult *= ef.goldGatherMultiplier;
      if (resourceKind === 'stone' && ef.stoneGatherMultiplier) mult *= ef.stoneGatherMultiplier;
    }
    if (unit.buffTimer && unit.buffTimer > 0) {
      mult *= 1.25;
    }
    if ((player.alignment ?? 0) >= 200) {
      mult *= 1.28; // Kitsune Tier 200: +28% gathering speed
    }
    if (isPlayableTeam(unit.team) && !this.humanTeams.has(unit.team)) {
      mult *= getAIDifficultyEcoMultiplier(this.config.difficulty);
    }

    return baseRate * mult;
  }

  private getUnitCost(team: TeamId, kind: UnitKind): Resources {
    const base = UNITS[kind].cost;
    const mods = CIVS[this.players[team].civ].modifiers;
    if (kind === 'ashigaru') {
      return {
        wood: Math.round(base.wood * mods.ashigaruCostMultiplier),
        food: Math.round(base.food * mods.ashigaruCostMultiplier),
        gold: Math.round(base.gold * mods.ashigaruCostMultiplier),
        stone: Math.round(base.stone * mods.ashigaruCostMultiplier),
      };
    }
    if ((kind === 'shinobi' || kind === 'iga_jonin') && mods.shinobiCostMultiplier !== 1.0) {
      return {
        wood: base.wood,
        food: base.food,
        gold: Math.round(base.gold * mods.shinobiCostMultiplier),
        stone: base.stone,
      };
    }
    return cloneResources(base);
  }

  private getBuildingCost(team: TeamId, kind: BuildingKind): Resources {
    const base = BUILDINGS[kind].cost;
    const player = this.players[team];
    const mods = CIVS[player.civ].modifiers;
    let wood = base.wood;
    let stone = base.stone;
    if (kind === 'town_center') wood = Math.round(wood * mods.tcWoodCostMultiplier);
    if (kind === 'farm') wood = Math.round(wood * mods.farmCostMultiplier);
    if ((kind === 'shrine' || kind === 'dojo') && mods.shrineDojoCostMultiplier !== 1.0) {
      wood = Math.round(wood * mods.shrineDojoCostMultiplier);
      stone = Math.round(stone * mods.shrineDojoCostMultiplier);
    }
    let woodDiscount = 0;
    for (const tid of player.researchedTechs) {
      woodDiscount += TECHS[tid]?.effects.woodBuildingDiscount ?? 0;
    }
    if (woodDiscount > 0 && wood > 0) {
      wood = Math.max(10, Math.round(wood * (1 - Math.min(0.35, woodDiscount))));
    }
    return { wood, food: base.food, gold: base.gold, stone };
  }

  private canAfford(have: Resources, cost: Resources): boolean {
    return have.wood >= cost.wood && have.food >= cost.food && have.gold >= cost.gold && have.stone >= cost.stone;
  }

  private deductResources(have: Resources, cost: Resources): void {
    have.wood -= cost.wood;
    have.food -= cost.food;
    have.gold -= cost.gold;
    have.stone -= cost.stone;
  }

  private refundResources(have: Resources, cost: Resources): void {
    have.wood += cost.wood;
    have.food += cost.food;
    have.gold += cost.gold;
    have.stone += cost.stone;
  }

  private recomputePopulation(team: TeamId): void {
    const player = this.players[team];
    let pop = 0;
    for (const u of this.units) {
      if (u.isTownGuard) continue;
      if (u.team === team && u.hp > 0 && !u.isDemonCopy) {
        pop += UNITS[u.kind].popCost;
      }
    }
    let houseExtraPop = 0;
    for (const tid of player.researchedTechs) {
      houseExtraPop += TECHS[tid]?.effects.housePopBonus ?? 0;
    }
    let cap = 0;
    for (const b of this.buildings) {
      if (b.team === team && b.hp > 0 && b.isConstructed) {
        cap += BUILDINGS[b.kind].popProvide + (b.kind === 'house' ? houseExtraPop : 0);
      }
    }
    player.population = pop;
    player.popCap = Math.min(player.maxPopCap, cap);
  }

  private checkVictoryConditions(): void {
    if (this.mode === 'training' || this.tick < 20 || this.winner !== null || this.activeTeams.length < 2) return;
    let aliveTeams: PlayableTeamId[] = [];
    for (const team of this.activeTeams) {
      if (this.players[team].defeated) continue;
      const hasAliveBuilding = this.buildings.some((b) => b.team === team && b.hp > 0);
      const hasAliveUnit = this.units.some((u) => u.team === team && u.hp > 0);
      if (!hasAliveBuilding && !hasAliveUnit) {
        this.players[team].defeated = true;
      } else {
        aliveTeams.push(team);
      }
    }
    if (aliveTeams.length === 1) {
      this.winner = aliveTeams[0]!;
      this.victoryReason = 'conquest';
    } else if (aliveTeams.length === 0) {
      this.winner = this.activeTeams[0] ?? 0;
      this.victoryReason = 'conquest';
    }
  }

  private computeFormationOffsets(count: number, formation: FormationKind): Vec2[] {
    if (count <= 1) return [{ x: 0, z: 0 }];
    const spacing = formation === 'staggered' ? 2.4 : 1.7;
    const cols = formation === 'box' ? Math.ceil(Math.sqrt(count)) : Math.min(count, 6);
    const rows = Math.ceil(count / cols);

    if (formation === 'box' && count > 4) {
      const cells: Array<{ x: number; z: number; row: number; ringDepth: number }> = [];
      for (let i = 0; i < count; i++) {
        const row = Math.floor(i / cols);
        const col = i % cols;
        const rowCount = row === rows - 1 ? count - row * cols : cols;
        const x = (col - (rowCount - 1) * 0.5) * spacing;
        const z = -((row - (rows - 1) * 0.5) * spacing);
        const ringDepth = Math.min(row, rows - 1 - row, col, rowCount - 1 - col);
        cells.push({ x, z, row, ringDepth });
      }
      cells.sort(
        (a, b) =>
          a.ringDepth - b.ringDepth ||
          a.row - b.row ||
          Math.abs(a.x) - Math.abs(b.x) ||
          a.x - b.x
      );
      return cells.map((c) => ({ x: c.x, z: c.z }));
    }

    const out: Vec2[] = [];
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const stagger = formation === 'staggered' && row % 2 === 1 ? spacing * 0.5 : 0;
      const x = (col - (cols - 1) * 0.5) * spacing + stagger;
      const z = -((row - (rows - 1) * 0.5) * spacing);
      out.push({ x, z });
    }
    return out;
  }

  private getAliveUnitsByIds(ids: number[]): UnitEntity[] {
    const idSet = new Set(ids);
    return this.units.filter((u) => idSet.has(u.id) && u.hp > 0 && u.garrisonedInId === null);
  }

  private findNearestDropoff(team: TeamId, kind: ResourceKind, x: number, z: number): BuildingEntity | null {
    let best: BuildingEntity | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i]!;
      if (b.team !== team || b.hp <= 0 || !b.isConstructed) continue;
      if (!BUILDINGS[b.kind].dropoffKinds.includes(kind)) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  }

  private findNearestResourceNode(
    x: number,
    z: number,
    predicate: (r: ResourceNode) => boolean
  ): ResourceNode | null {
    let best: ResourceNode | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < this.resources.length; i++) {
      const r = this.resources[i]!;
      if (r.depleted || r.amount <= 0 || !predicate(r)) continue;
      const d = Math.hypot(r.x - x, r.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }

  private scoreHostileUnitTarget(attacker: UnitEntity, target: UnitEntity, dist: number): number {
    const atkStats = UNITS[attacker.kind];
    const tgtStats = UNITS[target.kind];

    // SC2-style Attack Target Priority:
    // 20 = combat threat that can engage us, 15 = combat unit that cannot hit airborne attacker, 14 = villager
    let score =
      target.kind === 'villager'
        ? 14
        : this.isAirborneUnit(attacker) && this.isMeleeOnlyAttacker(target.kind)
          ? 15
          : 20;

    // Threat bonus: target actively attacking us or high-value caster/siege/hero
    if (target.order.kind === 'attack_unit' && target.order.targetId === attacker.id) {
      score += 4.0;
    }
    if (tgtStats.armorClasses.includes('monk') || tgtStats.armorClasses.includes('siege') || tgtStats.isAltarHero) {
      score += 2.5;
    }

    // Counter bonus from attacker's bonusVs table
    let counterBonus = 0;
    for (let i = 0; i < tgtStats.armorClasses.length; i++) {
      const b = atkStats.bonusVs[tgtStats.armorClasses[i]!];
      if (b) counterBonus += b;
    }
    if (target.kind === 'ashigaru' && atkStats.bonusVs.ashigaru) {
      counterBonus += atkStats.bonusVs.ashigaru;
    }
    if (counterBonus > 0) {
      score += Math.min(8.0, counterBonus * 0.45);
    }

    // Strongly prefer targets already inside weapon reach
    const effRange = this.getEffectiveUnitRange(attacker) + attacker.radius + target.radius;
    if (dist <= effRange) {
      score += 6.0;
    }

    // Focus-fire wounded enemies
    const missingFrac = 1 - clamp(target.hp / Math.max(1, target.maxHp), 0, 1);
    score += missingFrac * 5.0;

    // Prefer closer targets
    score -= dist * 0.85;
    return score;
  }

  private findNearestHostileUnit(
    x: number,
    z: number,
    myTeam: TeamId,
    maxRange: number,
    minRange: number,
    canHitAir = true,
    attacker?: UnitEntity
  ): UnitEntity | null {
    this.ensureUnitSpatialHash();
    const dim = this.hashGridDim;
    const invCell = 1 / this.hashCellSize;
    const searchR = maxRange + 1.6;
    const minCx = clamp(Math.floor((x - searchR + MAP_HALF) * invCell), 0, dim - 1);
    const maxCx = clamp(Math.floor((x + searchR + MAP_HALF) * invCell), 0, dim - 1);
    const minCz = clamp(Math.floor((z - searchR + MAP_HALF) * invCell), 0, dim - 1);
    const maxCz = clamp(Math.floor((z + searchR + MAP_HALF) * invCell), 0, dim - 1);

    let best: UnitEntity | null = null;
    let bestScore = -Infinity;
    let bestDist = Infinity;

    for (let gz = minCz; gz <= maxCz; gz++) {
      const rowBase = gz * dim;
      for (let gx = minCx; gx <= maxCx; gx++) {
        for (let idx = this.unitHashHead[rowBase + gx]!; idx !== -1; idx = this.unitHashNext[idx]!) {
          const u = this.units[idx]!;
          if (
            u.team === NEUTRAL_TEAM_PEASANTS ||
            !this.areTeamsHostile(myTeam, u.team) ||
            u.hp <= 0 ||
            u.garrisonedInId !== null ||
            (u.stealthTimer ?? 0) > 0 ||
            (!canHitAir && this.isAirborneUnit(u))
          ) {
            continue;
          }
          const d = Math.hypot(u.x - x, u.z - z);
          if (d > maxRange + u.radius || d < minRange) continue;

          if (attacker) {
            const sc = this.scoreHostileUnitTarget(attacker, u, d);
            if (sc > bestScore || (sc === bestScore && d < bestDist)) {
              bestScore = sc;
              bestDist = d;
              best = u;
            }
          } else if (d < bestDist) {
            bestDist = d;
            best = u;
          }
        }
      }
    }
    return best;
  }

  private findNearestHostileAnimal(
    x: number,
    z: number,
    myTeam: TeamId,
    maxRange: number,
    onlyActivelyAttacking = false
  ): AnimalEntity | null {
    let best: AnimalEntity | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < this.animals.length; i++) {
      const a = this.animals[i]!;
      if (
        a.dead ||
        a.hp <= 0 ||
        !a.isHostile ||
        (a.team !== null && !this.areTeamsHostile(myTeam, a.team))
      ) {
        continue;
      }
      const d = Math.hypot(a.x - x, a.z - z);
      if (d > maxRange + a.radius) continue;

      if (onlyActivelyAttacking && a.team === null) {
        // Neutral wild creatures & treasure guardians are NEVER auto-attacked unless
        // they are actively targeting one of our units or have lunged into immediate melee range (< 4.2m)!
        let targetingUs = false;
        if (a.targetUnitId !== null) {
          const tv = this.units.find((u) => u.id === a.targetUnitId && u.hp > 0);
          if (tv && tv.team === myTeam) {
            targetingUs = true;
          }
        }
        if (!targetingUs && d > 4.2 + a.radius) {
          continue;
        }
      }

      if (d < bestDist) {
        bestDist = d;
        best = a;
      }
    }
    return best;
  }

  private findNearestHostileBuilding(
    x: number,
    z: number,
    myTeam: TeamId,
    maxRange: number
  ): BuildingEntity | null {
    let best: BuildingEntity | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i]!;
      if (b.team === NEUTRAL_TEAM_PEASANTS || !this.areTeamsHostile(myTeam, b.team) || b.hp <= 0) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d <= maxRange + b.radius && d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  }

  private spawnQuestSettlements(): void {
    const qz = this.map.questZones;

    const placeQuestBuilding = (team: TeamId, kind: BuildingKind, x: number, z: number, rot = 0): BuildingEntity => {
      const stats = BUILDINGS[kind];
      const maxHp = Math.round(stats.hp * (team === NEUTRAL_TEAM_EDOIA ? 10 : 0.85));
      const b: BuildingEntity = {
        id: this.nextId++,
        kind,
        team,
        civ: this.players[team].civ,
        x,
        y: this.map.sampleHeight(x, z),
        z,
        rotation: rot,
        hp: maxHp,
        maxHp,
        radius: stats.footprintRadius,
        isConstructed: true,
        buildProgress: 1,
        queue: [],
        rallyPoint: null,
        garrisonedUnitIds: [],
        attackCooldown: 0,
        targetEntityId: null,
        selected: false,
        controlGroup: null,
      };
      this.buildings.push(b);
      return b;
    };

    // 1. QUEST 1: Samurai's Grand Yashiki Homestead + Quest Samurai & Bandit Hideout with Captive Wife!
    placeQuestBuilding(NEUTRAL_TEAM_QUEST, 'town_center', qz.samuraiHouse.x, qz.samuraiHouse.z, 0.3);
    placeQuestBuilding(NEUTRAL_TEAM_QUEST, 'house', qz.samuraiHouse.x - 5.2, qz.samuraiHouse.z + 3.2, 0.6);
    const sam = this.spawnUnitEntity(NEUTRAL_TEAM_QUEST, 'quest_samurai', qz.samuraiHouse.x + 5.2, qz.samuraiHouse.z - 3.0, -0.5);
    sam.stance = 'stand_ground';

    placeQuestBuilding(NEUTRAL_TEAM_SHUMON, 'lumber_camp', qz.banditCamp.x - 3.6, qz.banditCamp.z - 2.6, 0.7);
    const wife = this.spawnUnitEntity(NEUTRAL_TEAM_QUEST, 'quest_wife', qz.banditCamp.x, qz.banditCamp.z, 0.2);
    wife.stance = 'stand_ground';

    const banditIds: number[] = [];
    const banditOffsets: Array<{ kind: UnitKind; dx: number; dz: number }> = [
      { kind: 'bandit_raider', dx: 2.8, dz: 1.6 },
      { kind: 'bandit_raider', dx: -2.6, dz: 2.2 },
      { kind: 'bandit_raider', dx: 1.4, dz: -2.8 },
      { kind: 'yumi', dx: -3.2, dz: -1.4 },
      { kind: 'yumi', dx: 3.4, dz: -1.6 },
    ];
    for (const bo of banditOffsets) {
      const bUnit = this.spawnUnitEntity(NEUTRAL_TEAM_SHUMON, bo.kind, qz.banditCamp.x + bo.dx, qz.banditCamp.z + bo.dz, Math.atan2(-bo.dx, -bo.dz));
      bUnit.stance = 'defensive';
      banditIds.push(bUnit.id);
    }

    this.samuraiQuest = {
      phase: 'inactive',
      acceptedByTeam: null,
      samuraiUnitId: sam.id,
      wifeUnitId: wife.id,
      housePos: { ...qz.samuraiHouse },
      campPos: { ...qz.banditCamp },
      banditIds,
      banditsAlive: banditIds.length,
    };

    // 2. QUEST 2: Peaceful Edoia Pacifist City (Shield of Goddess Sunmo) & Shumon Nomad Village!
    const ec = qz.edoiaCity;
    placeQuestBuilding(NEUTRAL_TEAM_EDOIA, 'shrine', ec.x, ec.z, 0.2);
    placeQuestBuilding(NEUTRAL_TEAM_EDOIA, 'house', ec.x - 6.2, ec.z + 3.4, 0.6);
    placeQuestBuilding(NEUTRAL_TEAM_EDOIA, 'house', ec.x + 6.0, ec.z + 3.2, -0.5);
    placeQuestBuilding(NEUTRAL_TEAM_EDOIA, 'house', ec.x + 0.4, ec.z - 6.4, 0.1);
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const ev = this.spawnUnitEntity(NEUTRAL_TEAM_EDOIA, 'edoia_villager', ec.x + Math.cos(ang) * 4.4, ec.z + Math.sin(ang) * 4.4, ang + Math.PI);
      ev.stance = 'stand_ground';
      ev.invulnerableTimer = 999999;
    }

    // Shumon Nomad Camp (2 Stables + Camp Center + Houses + 8 anti-cavalry Shumon Nomad Riders!)
    const sc = qz.shumonVillage;
    const shumonBldgs: BuildingEntity[] = [
      placeQuestBuilding(NEUTRAL_TEAM_SHUMON, 'town_center', sc.x, sc.z, -0.4),
      placeQuestBuilding(NEUTRAL_TEAM_SHUMON, 'stable', sc.x - 7.8, sc.z + 2.8, 0.4),
      placeQuestBuilding(NEUTRAL_TEAM_SHUMON, 'stable', sc.x + 7.4, sc.z - 3.2, -0.6),
      placeQuestBuilding(NEUTRAL_TEAM_SHUMON, 'house', sc.x - 4.2, sc.z - 7.2, 0.2),
      placeQuestBuilding(NEUTRAL_TEAM_SHUMON, 'house', sc.x + 4.8, sc.z + 6.8, -0.3),
    ];
    const shumonUnitIds: number[] = [];
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const rad = i % 2 === 0 ? 5.6 : 8.4;
      const rider = this.spawnUnitEntity(
        NEUTRAL_TEAM_SHUMON,
        'shumon_rider',
        sc.x + Math.cos(ang) * rad,
        sc.z + Math.sin(ang) * rad,
        ang
      );
      rider.stance = 'defensive';
      shumonUnitIds.push(rider.id);
    }

    this.edoiaQuest = {
      phase: 'inactive',
      acceptedByTeam: null,
      edoiaCenter: { ...ec },
      shumonCenter: { ...sc },
      shumonBuildingIds: shumonBldgs.map((b) => b.id),
      shumonUnitIds,
      shumonRemaining: shumonBldgs.length + shumonUnitIds.length,
      nextRaidTime: 600.0, // Autonomous Shumon Nomad Raids begin after minute 10 (600s)!
    };
  }

  private spawnPeasantSettlements(): void {
    this.peasantQuests = [];
    const settlements = this.map.peasantSettlements ?? [];
    for (let si = 0; si < settlements.length; si++) {
      const ps = settlements[si]!;
      const buildingIds: number[] = [];
      const peasantUnitIds: number[] = [];

      for (const bSpec of ps.buildings) {
        const stats = BUILDINGS[bSpec.kind];
        const maxHp = bSpec.kind === 'house' ? 260 : bSpec.kind === 'farm' ? 180 : 320;
        const b: BuildingEntity = {
          id: this.nextId++,
          kind: bSpec.kind,
          team: NEUTRAL_TEAM_PEASANTS,
          civ: this.players[NEUTRAL_TEAM_PEASANTS].civ,
          x: bSpec.x,
          y: this.map.sampleHeight(bSpec.x, bSpec.z),
          z: bSpec.z,
          rotation: bSpec.rotation,
          hp: maxHp,
          maxHp,
          radius: stats.footprintRadius,
          isConstructed: true,
          buildProgress: 1,
          queue: [],
          rallyPoint: null,
          garrisonedUnitIds: [],
          attackCooldown: 0,
          targetEntityId: null,
          selected: false,
          controlGroup: null,
          foodRemaining: bSpec.kind === 'farm' ? 500 : undefined,
        };
        this.buildings.push(b);
        buildingIds.push(b.id);
      }

      const pRadius = UNITS.peaceful_peasant.radius;
      const minBuildingPad = pRadius + 1.35;
      const farmSpecs = ps.buildings.filter((b) => b.kind === 'farm');
      const houseSpec = ps.buildings.find((b) => b.kind === 'house');
      let yardAngle = 0;
      if (farmSpecs.length > 0) {
        let sumFx = 0;
        let sumFz = 0;
        for (const f of farmSpecs) {
          sumFx += f.x;
          sumFz += f.z;
        }
        yardAngle = Math.atan2(
          sumFz / farmSpecs.length - ps.center.z,
          sumFx / farmSpecs.length - ps.center.x
        );
      } else if (houseSpec) {
        yardAngle = Math.atan2(Math.cos(houseSpec.rotation), Math.sin(houseSpec.rotation));
      }

      const chosenSpawns: Vec2[] = [];
      const radialOrder = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6];
      const count = ps.peasantSpawns.length;
      for (let pi = 0; pi < count; pi++) {
        const pSpec = ps.peasantSpawns[pi]!;
        let spawnX = pSpec.x;
        let spawnZ = pSpec.z;
        const specOk =
          this.isClearOfSolidBuildings(pSpec.x, pSpec.z, minBuildingPad) &&
          this.nav.isWorldWalkable(pSpec.x, pSpec.z) &&
          !this.map.isWater(pSpec.x, pSpec.z) &&
          chosenSpawns.every((s) => Math.hypot(pSpec.x - s.x, pSpec.z - s.z) >= 0.9);

        if (!specOk) {
          let foundSpot = false;
          const baseAng = yardAngle + (pi - (count - 1) * 0.5) * 0.45;
          for (const minPeerDist of [1.0, 0.0]) {
            if (foundSpot) break;
            for (const rad of [4.3, 5.2, 6.2, 7.4]) {
              if (foundSpot) break;
              for (const step of radialOrder) {
                const ang = baseAng + (step / 12) * Math.PI * 2;
                const cx = clamp(ps.center.x + Math.cos(ang) * rad, -MAP_HALF + 6, MAP_HALF - 6);
                const cz = clamp(ps.center.z + Math.sin(ang) * rad, -MAP_HALF + 6, MAP_HALF - 6);
                if (
                  this.isClearOfSolidBuildings(cx, cz, minBuildingPad) &&
                  this.nav.isWorldWalkable(cx, cz) &&
                  !this.map.isWater(cx, cz) &&
                  chosenSpawns.every((s) => Math.hypot(cx - s.x, cz - s.z) >= minPeerDist)
                ) {
                  spawnX = cx;
                  spawnZ = cz;
                  foundSpot = true;
                  break;
                }
              }
            }
          }
          if (!foundSpot) {
            const fallbackX = clamp(ps.center.x + Math.cos(yardAngle) * 5.2, -MAP_HALF + 6, MAP_HALF - 6);
            const fallbackZ = clamp(ps.center.z + Math.sin(yardAngle) * 5.2, -MAP_HALF + 6, MAP_HALF - 6);
            const cell = this.map.worldToCell(fallbackX, fallbackZ);
            const safeCell = this.nav.findNearestWalkableCell(cell.cx, cell.cz, 12);
            if (safeCell) {
              const w = this.map.cellToWorld(safeCell.cx, safeCell.cz);
              if (this.isClearOfSolidBuildings(w.x, w.z, minBuildingPad)) {
                spawnX = w.x;
                spawnZ = w.z;
              }
            }
          }
        }

        chosenSpawns.push({ x: spawnX, z: spawnZ });
        const peasant = this.spawnUnitEntity(
          NEUTRAL_TEAM_PEASANTS,
          'peaceful_peasant',
          spawnX,
          spawnZ,
          pSpec.rotation
        );
        peasant.stance = 'defensive';
        peasant.homePos = { x: spawnX, z: spawnZ };
        peasant.hurtTimer = 0;
        peasant.gatherTimer = this.rng() * 4.5;
        peasantUnitIds.push(peasant.id);
      }

      const tplIdx = si % 6;
      let quest: PeasantQuestState;
      if (tplIdx === 0) {
        quest = {
          id: this.nextId++,
          settlementName: ps.name,
          x: ps.center.x,
          z: ps.center.z,
          kind: 'donate',
          status: 'available',
          requestWood: 110,
          rewardKind: 'join_villagers',
          rewardLabel: 'Жители и постройки хутора перейдут под ваше знамя',
          title: 'Кровля хутора прохудилась',
          description:
            'Зима не за горами, господин! Помогите нам брёвнами (110 дерева) починить крыши — и весь наш хутор с землёй перейдёт под ваше покровительство!',
          peasantUnitIds,
          buildingIds,
          predatorAnimalIds: [],
        };
      } else if (tplIdx === 1) {
        quest = {
          id: this.nextId++,
          settlementName: ps.name,
          x: ps.center.x,
          z: ps.center.z,
          kind: 'hunt',
          status: 'available',
          rewardKind: 'gift_army',
          rewardLabel: '2 всадника и 2 асигару вступят в вашу армию',
          title: 'Охота на хищников у хутора',
          description:
            'Свирепая стая из 3 хищников рыщет неподалёку и рвёт скот! Перебейте зверей — и наши молодые воины принесут присягу вашему клану!',
          peasantUnitIds,
          buildingIds,
          predatorAnimalIds: [],
        };
      } else if (tplIdx === 2) {
        quest = {
          id: this.nextId++,
          settlementName: ps.name,
          x: ps.center.x,
          z: ps.center.z,
          kind: 'donate',
          status: 'available',
          requestFood: 100,
          rewardKind: 'gift_army',
          rewardLabel: '2 самурая и 3 лучника юми присоединятся к вам',
          title: 'Голодная зима на подворье',
          description:
            'Неурожай опустошил наши амбары. Поделитесь провизией (100 риса) — и закалённые бойцы нашей общины вступят в ваше войско!',
          peasantUnitIds,
          buildingIds,
          predatorAnimalIds: [],
        };
      } else if (tplIdx === 3) {
        quest = {
          id: this.nextId++,
          settlementName: ps.name,
          x: ps.center.x,
          z: ps.center.z,
          kind: 'hunt',
          status: 'available',
          rewardKind: 'join_villagers',
          rewardLabel: 'Жители и постройки хутора станут вашими',
          title: 'Защита крестьянского двора',
          description:
            'Хищники окружили наши пашни! Прогоните и перебейте 3 зверей рядом с хутором — и мы отдадим наши поля и рабочие руки вашему клану!',
          peasantUnitIds,
          buildingIds,
          predatorAnimalIds: [],
        };
      } else if (tplIdx === 4) {
        quest = {
          id: this.nextId++,
          settlementName: ps.name,
          x: ps.center.x,
          z: ps.center.z,
          kind: 'donate',
          status: 'available',
          requestStone: 80,
          rewardKind: 'gift_resources',
          rewardLabel: '+220 золота и +160 риса из семейного тайника',
          title: 'Укрепление каменного колодца',
          description:
            'Старый колодец обваливается. Помогите нам камнем (80 камня) — в благодарность мы откроем фамильный ларец с золотом и припасами!',
          peasantUnitIds,
          buildingIds,
          predatorAnimalIds: [],
        };
      } else {
        quest = {
          id: this.nextId++,
          settlementName: ps.name,
          x: ps.center.x,
          z: ps.center.z,
          kind: 'hunt',
          status: 'available',
          rewardKind: 'gift_resources',
          rewardLabel: '+240 золота и +120 камня',
          title: 'Звери у старой тропы',
          description:
            'Дикие звери отрезали дорогу к лесу. Очистите окрестности от 3 хищников — и хутор щедро одарит вас кобанами и отборным камнем!',
          peasantUnitIds,
          buildingIds,
          predatorAnimalIds: [],
        };
      }
      this.peasantQuests.push(quest);
    }
  }

  private triggerPeasantPanic(
    centerX: number,
    centerZ: number,
    threatX: number,
    threatZ: number,
    radius: number,
    duration = 8.5
  ): void {
    const radSq = radius * radius;
    for (let i = 0; i < this.units.length; i++) {
      const p = this.units[i]!;
      if (p.team !== NEUTRAL_TEAM_PEASANTS || p.hp <= 0 || p.garrisonedInId !== null) continue;
      const dx = p.x - centerX;
      const dz = p.z - centerZ;
      if (dx * dx + dz * dz <= radSq) {
        const wasFleeing = (p.hurtTimer ?? 0) > 1.5;
        p.hurtTimer = Math.max(p.hurtTimer ?? 0, duration);
        if (!wasFleeing || p.order.kind === 'idle') {
          this.fleePeacefulPeasant(p, threatX, threatZ);
        }
      }
    }
  }

  private isClearOfSolidBuildings(x: number, z: number, minPad: number): boolean {
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i]!;
      if (b.hp <= 0 || BUILDINGS[b.kind].isFarm) continue;
      if (Math.hypot(x - b.x, z - b.z) < b.radius + minPad) {
        return false;
      }
    }
    return true;
  }

  private isValidPeasantTarget(tx: number, tz: number): boolean {
    return (
      this.nav.isWorldWalkable(tx, tz) &&
      !this.map.isWater(tx, tz) &&
      this.isClearOfSolidBuildings(tx, tz, 1.65)
    );
  }

  private pickClearPeasantTarget(anchorX: number, anchorZ: number, minRad: number, maxRad: number): Vec2 | null {
    const baseAng = this.rng() * Math.PI * 2;
    for (let k = 0; k < 8; k++) {
      const ang = baseAng + (k / 8) * Math.PI * 2;
      const rad = minRad + this.rng() * Math.max(0.1, maxRad - minRad);
      const tx = clamp(anchorX + Math.cos(ang) * rad, -MAP_HALF + 6, MAP_HALF - 6);
      const tz = clamp(anchorZ + Math.sin(ang) * rad, -MAP_HALF + 6, MAP_HALF - 6);
      if (this.isValidPeasantTarget(tx, tz)) {
        return { x: tx, z: tz };
      }
    }
    return null;
  }

  private assignPeacefulPeasantYardWaypoint(u: UnitEntity): boolean {
    const home = u.homePos ?? { x: u.x, z: u.z };
    const dest =
      this.pickClearPeasantTarget(home.x, home.z, 2.5, 6.5) ??
      (this.isValidPeasantTarget(home.x, home.z) ? { x: home.x, z: home.z } : null);
    if (!dest) return false;
    u.gatherTool = null;
    u.order = { kind: 'move', targetPos: dest };
    u.waypoints = this.findUnitPath(u, dest.x, dest.z);
    return true;
  }

  private fleePeacefulPeasant(u: UnitEntity, threatX: number, threatZ: number): void {
    let dx = u.x - threatX;
    let dz = u.z - threatZ;
    let len = Math.hypot(dx, dz);
    if (len < 0.25) {
      const a = ((u.id * 1.7 + this.rng() * 1.4) % (Math.PI * 2));
      dx = Math.cos(a);
      dz = Math.sin(a);
      len = 1;
    }
    const baseAngle = Math.atan2(dz / len, dx / len);
    const fleeDist = 14.5 + this.rng() * 3.5;

    for (const angOff of [0, 0.55, -0.55, 1.15, -1.15, Math.PI * 0.5, -Math.PI * 0.5, Math.PI]) {
      const ang = baseAngle + angOff;
      const candX = clamp(u.x + Math.cos(ang) * fleeDist, -MAP_HALF + 6, MAP_HALF - 6);
      const candZ = clamp(u.z + Math.sin(ang) * fleeDist, -MAP_HALF + 6, MAP_HALF - 6);
      if (this.isValidPeasantTarget(candX, candZ)) {
        u.gatherTool = null;
        u.order = { kind: 'move', targetPos: { x: candX, z: candZ } };
        u.waypoints = this.findUnitPath(u, candX, candZ);
        return;
      }
    }
    const { cx, cz } = this.map.worldToCell(
      clamp(u.x + (dx / len) * fleeDist, -MAP_HALF + 6, MAP_HALF - 6),
      clamp(u.z + (dz / len) * fleeDist, -MAP_HALF + 6, MAP_HALF - 6)
    );
    const safeCell = this.nav.findNearestWalkableCell(cx, cz, 12);
    if (safeCell) {
      const wp = this.map.cellToWorld(safeCell.cx, safeCell.cz);
      if (this.isValidPeasantTarget(wp.x, wp.z)) {
        u.gatherTool = null;
        u.order = { kind: 'move', targetPos: { x: wp.x, z: wp.z } };
        u.waypoints = this.findUnitPath(u, wp.x, wp.z);
        return;
      }
    }
    const localEscape = this.pickClearPeasantTarget(u.x, u.z, 2.5, 6.5);
    if (localEscape) {
      u.gatherTool = null;
      u.order = { kind: 'move', targetPos: localEscape };
      u.waypoints = this.findUnitPath(u, localEscape.x, localEscape.z);
    }
  }

  private tickPeacefulPeasant(u: UnitEntity, dt: number): void {
    const home = u.homePos ?? { x: u.x, z: u.z };

    // 1. Panic check: recently hurt OR nearby hostile attacker threatening this peasant or their homestead within 10m
    let dangerThreat: UnitEntity | null = null;
    const scanR = (u.hurtTimer ?? 0) > 0 ? 15.0 : 10.0;
    let bestD = scanR;
    for (let i = 0; i < this.units.length; i++) {
      const other = this.units[i]!;
      if (other.team === NEUTRAL_TEAM_PEASANTS || other.team === NEUTRAL_TEAM_EDOIA || other.hp <= 0 || other.garrisonedInId !== null) {
        continue;
      }
      if (UNITS[other.kind].attack <= 0) continue;
      const d = Math.hypot(other.x - u.x, other.z - u.z);
      if (d > bestD) continue;
      const attackingPeasants =
        (other.pendingAttackTimer !== undefined || other.attackCooldown > 0) &&
        ((other.order.kind === 'attack_unit' && this.units.some((t) => t.id === other.order.targetId && t.team === NEUTRAL_TEAM_PEASANTS)) ||
          (other.order.kind === 'attack_building' && this.buildings.some((b) => b.id === other.order.targetId && b.team === NEUTRAL_TEAM_PEASANTS)));
      if ((u.hurtTimer ?? 0) > 0 || attackingPeasants) {
        bestD = d;
        dangerThreat = other;
      }
    }

    if ((u.hurtTimer ?? 0) > 0 || dangerThreat) {
      if (dangerThreat) {
        u.hurtTimer = Math.max(u.hurtTimer ?? 0, 4.0);
        this.fleePeacefulPeasant(u, dangerThreat.x, dangerThreat.z);
      } else {
        this.fleePeacefulPeasant(u, home.x, home.z);
      }
      return;
    }

    // 2. Cautiously return home if displaced far from homestead/cottage
    const distHome = Math.hypot(u.x - home.x, u.z - home.z);
    if (distHome > 10.5) {
      this.assignPeacefulPeasantYardWaypoint(u);
      return;
    }

    // 3. Calm homestead life: tend nearby home farm or gently stroll within ~7m of home
    let homeFarm: BuildingEntity | null = null;
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i]!;
      if (b.team === NEUTRAL_TEAM_PEASANTS && b.kind === 'farm' && b.hp > 0 && Math.hypot(b.x - home.x, b.z - home.z) <= 13.5) {
        if (!homeFarm || Math.hypot(b.x - u.x, b.z - u.z) < Math.hypot(homeFarm.x - u.x, homeFarm.z - u.z)) {
          homeFarm = b;
        }
      }
    }

    u.gatherTimer += dt;
    if (homeFarm && Math.hypot(homeFarm.x - u.x, homeFarm.z - u.z) <= 2.35 && u.gatherTimer < 6.5) {
      u.animState = 'Farm';
      u.gatherTool = 'hoe';
      u.rotation = lerpAngle(u.rotation, Math.atan2(homeFarm.x - u.x, homeFarm.z - u.z), Math.min(1, dt * 6));
      return;
    }

    if (u.gatherTimer >= 4.2 && this.rng() < dt * 0.45) {
      u.gatherTimer = 0;
      u.gatherTool = null;
      if (homeFarm && this.rng() < 0.65) {
        const farmSpot = this.pickClearPeasantTarget(homeFarm.x, homeFarm.z, 1.0, 1.8);
        if (farmSpot) {
          u.order = { kind: 'move', targetPos: farmSpot };
          u.waypoints = this.findUnitPath(u, farmSpot.x, farmSpot.z);
          return;
        }
      }
      this.assignPeacefulPeasantYardWaypoint(u);
    }
  }

  private updateQuests(dt: number): void {
    this.questAccum += dt;
    if (this.questAccum < 0.25) return;
    this.questAccum = 0;

    // --- QUEST 1: SAMURAI'S CAPTIVE WIFE ---
    const sq = this.samuraiQuest;
    const samurai = sq.samuraiUnitId != null ? this.units.find((u) => u.id === sq.samuraiUnitId && u.hp > 0) : null;
    const wife = sq.wifeUnitId != null ? this.units.find((u) => u.id === sq.wifeUnitId && u.hp > 0) : null;

    // Update live bandit count
    let aliveBandits = 0;
    for (let i = 0; i < sq.banditIds.length; i++) {
      const bu = this.units.find((u) => u.id === sq.banditIds[i] && u.hp > 0);
      if (bu) aliveBandits++;
    }
    sq.banditsAlive = aliveBandits;

    if (sq.phase === 'inactive' && samurai) {
      // Check if any playable clan's warrior approaches the Samurai!
      const visitor = this.units.find(
        (u) => isPlayableTeam(u.team) && u.hp > 0 && u.garrisonedInId === null && Math.hypot(u.x - samurai.x, u.z - samurai.z) <= 9.5
      );
      if (visitor) {
        sq.phase = 'active';
        sq.acceptedByTeam = visitor.team;
        this.fog.revealAreaForTeam(visitor.team, sq.campPos.x, sq.campPos.z, 13);
        this.activeDialog = {
          id: this.nextDialogId++,
          speaker: 'Самурай-хозяин усадьбы',
          title: 'Квест: Пленница разбойников',
          text: 'Остановись, благородный воин! Разбойники напали на мой дом и увели мою жену в своё логово! Я отметил место на карте. Перебей бандитов и приведи её ко мне живой — я щедро отблагодарю тебя!',
          questKind: 'samurai',
          targetPos: { ...sq.campPos },
        };
        this.dialogClearTimer = 14.0;
        this.events.push({
          type: 'quest_accepted',
          team: visitor.team,
          pos: { x: sq.campPos.x, y: this.map.sampleHeight(sq.campPos.x, sq.campPos.z) + 1.0, z: sq.campPos.z },
          detail: 'samurai_wife',
        });
      }
    } else if ((sq.phase === 'active' || sq.phase === 'rescued') && !wife) {
      // Wife was killed! Wait for player to return to Samurai for tragic confrontation!
      sq.phase = 'wife_dead';
      this.activeDialog = {
        id: this.nextDialogId++,
        speaker: 'Вестник битвы',
        title: 'Жена самурая погибла!',
        text: 'Связанная пленница погибла в бою... Будьте осторожны, если вернётесь к дому самурая с этой вестью!',
        questKind: 'samurai',
        targetPos: { ...sq.housePos },
      };
      this.dialogClearTimer = 10.0;
      this.events.push({
        type: 'quest_failed',
        team: sq.acceptedByTeam ?? 0,
        pos: { x: sq.housePos.x, y: this.map.sampleHeight(sq.housePos.x, sq.housePos.z) + 1.0, z: sq.housePos.z },
        detail: 'wife_dead',
      });
    } else if (sq.phase === 'wife_dead' && samurai) {
      // Player approaches grieving Samurai -> he erupts in fury and attacks!
      const visitor = this.units.find(
        (u) => isPlayableTeam(u.team) && u.hp > 0 && u.garrisonedInId === null && Math.hypot(u.x - samurai.x, u.z - samurai.z) <= 10.5
      );
      if (visitor) {
        sq.phase = 'hostile';
        samurai.team = NEUTRAL_TEAM_SHUMON;
        samurai.maxHp = 560;
        samurai.hp = 560;
        samurai.stance = 'aggressive';
        samurai.order = { kind: 'attack_unit', targetId: visitor.id, targetPos: { x: visitor.x, z: visitor.z } };
        samurai.waypoints = this.findUnitPath(samurai, visitor.x, visitor.z);
        this.activeDialog = {
          id: this.nextDialogId++,
          speaker: 'Обезумевший Самурай',
          title: 'Месть за жену!',
          text: 'Ты не уберёг её!! Моя жена мертва по твоей вине! Обнажай клинок — сегодня ты заплатишь за это жизнью!',
          questKind: 'samurai',
          targetPos: { x: samurai.x, z: samurai.z },
        };
        this.dialogClearTimer = 11.0;
      }
    } else if (sq.phase === 'active' && aliveBandits === 0 && wife) {
      // All bandits slain -> Wife is freed & ready to be escorted back to her husband!
      sq.phase = 'rescued';
      if (sq.acceptedByTeam === null) {
        const rescuer = this.units.find(
          (u) => isPlayableTeam(u.team) && u.hp > 0 && Math.hypot(u.x - wife.x, u.z - wife.z) <= 20
        );
        sq.acceptedByTeam = rescuer?.team ?? 0;
      }
      this.activeDialog = {
        id: this.nextDialogId++,
        speaker: 'Жена самурая',
        title: 'Пленница освобождена!',
        text: 'Спасибо за спасение! Пожалуйста, проводи меня обратно к дому мужа — я буду идти прямо за твоими воинами!',
        questKind: 'samurai',
        targetPos: { ...sq.housePos },
      };
      this.dialogClearTimer = 12.0;
      this.events.push({
        type: 'quest_updated',
        team: sq.acceptedByTeam ?? 0,
        pos: { x: wife.x, y: wife.y + 1.0, z: wife.z },
        detail: 'wife_rescued',
      });
    } else if (sq.phase === 'rescued' && wife) {
      // Wife follows nearest friendly unit of rescuer team (or walks directly to husband if close!)
      const targetHome = samurai ? { x: samurai.x, z: samurai.z } : sq.housePos;
      const distHome = Math.hypot(wife.x - targetHome.x, wife.z - targetHome.z);
      if (distHome <= 8.5) {
        // QUEST 1 COMPLETED!! Grant generous reward + Samurai & Wife mount horse and ride off map!
        sq.phase = 'completed';
        const winTeam = sq.acceptedByTeam ?? 0;
        const p = this.players[winTeam];
        if (p) {
          p.resources.gold += 450;
          p.resources.food += 350;
          p.resources.wood += 250;
        }
        this.grantHeroXpNear(winTeam, targetHome.x, targetHome.z, 200);
        this.activeDialog = {
          id: this.nextDialogId++,
          speaker: 'Самурай и его жена',
          title: 'Квест выполнен! (+450 Золота, +350 Еды, +250 Дерева)',
          text: 'Благодарю от всего сердца! Прими это золото и припасы. Теперь мы садимся на коня и уезжаем прочь от этой войны. Да хранят тебя ками!',
          questKind: 'samurai',
        };
        this.dialogClearTimer = 12.0;

        // Calculate yaw riding straight off the nearest map edge!
        const rideYaw = Math.atan2(targetHome.x, targetHome.z);
        this.events.push({
          type: 'quest_samurai_depart',
          team: winTeam,
          pos: { x: targetHome.x, y: this.map.sampleHeight(targetHome.x, targetHome.z), z: targetHome.z },
          detail: `${rideYaw.toFixed(2)}`,
        });
        this.events.push({
          type: 'quest_completed',
          team: winTeam,
          pos: { x: targetHome.x, y: this.map.sampleHeight(targetHome.x, targetHome.z) + 1.2, z: targetHome.z },
          detail: 'samurai_wife',
        });
        this.adjustAlignment(winTeam, 100, 'Спасение жены самурая (+100 Кицунэ)');

        // Cleanly remove both Samurai & Wife so the mounted pair rides away smoothly!
        if (samurai) {
          samurai.hp = 0;
          samurai.deathTimer = DEATH_DESPAWN_SECONDS + 1;
        }
        wife.hp = 0;
        wife.deathTimer = DEATH_DESPAWN_SECONDS + 1;
      } else if (distHome <= 16.0) {
        // Wife sees her husband's home and runs eagerly toward him!
        wife.order = { kind: 'move', targetPos: { ...targetHome } };
        wife.waypoints = this.findUnitPath(wife, targetHome.x, targetHome.z);
      } else {
        // Follow nearest escorting unit of acceptedByTeam within 16m
        const escortTeam = sq.acceptedByTeam ?? 0;
        let escort: UnitEntity | null = null;
        let bestD = 16.5;
        for (let i = 0; i < this.units.length; i++) {
          const u = this.units[i]!;
          if (u.team !== escortTeam || u.hp <= 0 || u.garrisonedInId !== null) continue;
          const d = Math.hypot(u.x - wife.x, u.z - wife.z);
          if (d < bestD) {
            bestD = d;
            escort = u;
          }
        }
        if (escort && bestD > 3.2) {
          wife.order = { kind: 'move', targetPos: { x: escort.x, z: escort.z } };
          wife.waypoints = this.findUnitPath(wife, escort.x, escort.z);
        }
      }
    }

    // --- QUEST 2: EDOIA PACIFIST TRIBE & SHUMON NOMADS + GIFT OF SUNMO ---
    const eq = this.edoiaQuest;
    let aliveShumonBldgs = 0;
    for (let i = 0; i < eq.shumonBuildingIds.length; i++) {
      const b = this.buildings.find((x) => x.id === eq.shumonBuildingIds[i] && x.hp > 0);
      if (b) aliveShumonBldgs++;
    }
    let aliveShumonUnits = 0;
    for (let i = 0; i < eq.shumonUnitIds.length; i++) {
      const u = this.units.find((x) => x.id === eq.shumonUnitIds[i] && x.hp > 0);
      if (u) aliveShumonUnits++;
    }
    eq.shumonRemaining = aliveShumonBldgs + aliveShumonUnits;

    // Trigger Edoia introduction when any playable unit nears Edoia City
    if (eq.phase === 'inactive') {
      const visitor = this.units.find(
        (u) => isPlayableTeam(u.team) && u.hp > 0 && u.garrisonedInId === null && Math.hypot(u.x - eq.edoiaCenter.x, u.z - eq.edoiaCenter.z) <= 14.5
      );
      if (visitor) {
        eq.phase = eq.shumonRemaining === 0 ? 'ready_turnin' : 'active';
        eq.acceptedByTeam = visitor.team;
        this.fog.revealAreaForTeam(visitor.team, eq.shumonCenter.x, eq.shumonCenter.z, 16);
        this.activeDialog = {
          id: this.nextDialogId++,
          speaker: 'Старейшина племени Эдуя',
          title: 'Квест: Племя Эдуя и Кочевники Шумоны',
          text: 'Мир тебе, путник. Щит богини Суньмо оберегает наш город, но наша вера запрещает насилие. Кочевники Шумоны на быстрых конях грабят наше золото и еду! Разгроми их стойбище и вернись к нам — мы наградим тебя ресурсами и раскроем Дар Суньмо!',
          questKind: 'edoia',
          targetPos: { ...eq.shumonCenter },
        };
        this.dialogClearTimer = 15.0;
        this.events.push({
          type: 'quest_accepted',
          team: visitor.team,
          pos: { x: eq.shumonCenter.x, y: this.map.sampleHeight(eq.shumonCenter.x, eq.shumonCenter.z) + 1.0, z: eq.shumonCenter.z },
          detail: 'edoia_shumon',
        });
      }
    }

    // Check if Shumon Village has been completely crushed!
    if (eq.phase === 'active' && eq.shumonRemaining === 0) {
      eq.phase = 'ready_turnin';
      this.activeDialog = {
        id: this.nextDialogId++,
        speaker: 'Старейшина племени Эдуя',
        title: 'Шумоны разгромлены! Вернитесь к Эдуя',
        text: 'Стойбище кочевников Шумонов уничтожено! Возвращайтесь в город Эдуя, чтобы получить богатую награду и способность «Дар Суньмо»!',
        questKind: 'edoia',
        targetPos: { ...eq.edoiaCenter },
      };
      this.dialogClearTimer = 13.0;
      this.events.push({
        type: 'quest_updated',
        team: eq.acceptedByTeam ?? 0,
        pos: { x: eq.edoiaCenter.x, y: this.map.sampleHeight(eq.edoiaCenter.x, eq.edoiaCenter.z) + 1.0, z: eq.edoiaCenter.z },
        detail: 'shumon_cleared',
      });
    }

    // Turn-in at Edoia City -> Resources + Permanently Unlock «Дар Суньмо»!
    if (eq.phase === 'ready_turnin') {
      const visitor = this.units.find(
        (u) => isPlayableTeam(u.team) && u.hp > 0 && u.garrisonedInId === null && Math.hypot(u.x - eq.edoiaCenter.x, u.z - eq.edoiaCenter.z) <= 15.5
      );
      if (visitor) {
        eq.phase = 'completed';
        const winTeam = visitor.team;
        const p = this.players[winTeam];
        if (p) {
          p.resources.gold += 600;
          p.resources.food += 500;
          p.resources.wood += 400;
          p.resources.stone += 200;
          p.sunmoGiftUnlocked = true;
          p.sunmoGiftCooldown = 0;
        }
        this.activeDialog = {
          id: this.nextDialogId++,
          speaker: 'Жрица Богини Суньмо (Эдуя)',
          title: 'Награда Эдуя · Открыт «Дар Суньмо»!',
          text: 'Племя Эдуя свободно! Прими +600 Золота, +500 Еды, +400 Дерева, +200 Камня и священный ДАР СУНЬМО (кнопка вверху / [P]): раз в 3 минуты ты можешь остановить ВСЕ бои на карте на 30 секунд (кроме охоты на животных)!',
          questKind: 'sunmo',
        };
        this.dialogClearTimer = 15.0;
        this.events.push({
          type: 'quest_completed',
          team: winTeam,
          pos: { x: eq.edoiaCenter.x, y: this.map.sampleHeight(eq.edoiaCenter.x, eq.edoiaCenter.z) + 1.6, z: eq.edoiaCenter.z },
          detail: 'edoia_sunmo_gift',
        });
        this.adjustAlignment(winTeam, 120, 'Освобождение племени Эдуя (+120 Кицунэ)');
      }
    }

    // AUTONOMOUS SHUMON NOMAD RAIDS AFTER MINUTE 10 (600s) WHILE SHUMON VILLAGE STILL STANDS!
    if (aliveShumonBldgs > 0 && this.elapsedSeconds >= eq.nextRaidTime && this.sunmoPeaceTimer <= 0) {
      eq.nextRaidTime = this.elapsedSeconds + 115.0;
      const aliveClans = this.activeTeams.filter((t) => !this.players[t].defeated);
      if (aliveClans.length > 0) {
        const victimTeam = aliveClans[Math.floor(this.rng() * aliveClans.length)]!;
        const targetVill = this.units.find((u) => u.team === victimTeam && u.kind === 'villager' && u.hp > 0 && u.garrisonedInId === null);
        const targetBase = targetVill
          ? { x: targetVill.x, z: targetVill.z }
          : this.map.playerBases[victimTeam] ?? this.map.playerBase;

        const raidIds: number[] = [];
        for (let r = 0; r < 4; r++) {
          const ang = (r / 4) * Math.PI * 2;
          const sx = clamp(eq.shumonCenter.x + Math.cos(ang) * 6.5, -MAP_HALF + 4, MAP_HALF - 4);
          const sz = clamp(eq.shumonCenter.z + Math.sin(ang) * 6.5, -MAP_HALF + 4, MAP_HALF - 4);
          const raider = this.spawnUnitEntity(NEUTRAL_TEAM_SHUMON, 'shumon_rider', sx, sz, Math.atan2(targetBase.x - sx, targetBase.z - sz));
          raider.stance = 'aggressive';
          raider.shumonRaidTeam = victimTeam;
          raider.shumonStuckTimer = 0;
          raider.shumonLastX = raider.x;
          raider.shumonLastZ = raider.z;
          raidIds.push(raider.id);
        }
        this.issueMove(raidIds, targetBase.x, targetBase.z, true);
        this.events.push({
          type: 'shumon_raid',
          team: victimTeam,
          pos: { x: targetBase.x, y: this.map.sampleHeight(targetBase.x, targetBase.z) + 1.0, z: targetBase.z },
          detail: `${victimTeam}`,
        });
      }
    }

    // --- QUEST 3: INTERACTIVE PEASANT HOMESTEAD QUESTS ---
    this.tickPeasantQuests();
  }

  private failPeasantQuestForEntity(entityId: number, kind: 'unit' | 'building'): void {
    for (let i = 0; i < this.peasantQuests.length; i++) {
      const q = this.peasantQuests[i]!;
      if (q.status !== 'available' && q.status !== 'active') continue;
      const matches = kind === 'unit' ? q.peasantUnitIds.includes(entityId) : q.buildingIds.includes(entityId);
      if (matches) {
        q.status = 'failed';
        if (this.activeDialog?.peasantQuestId === q.id) {
          this.activeDialog = null;
          this.dialogClearTimer = 0;
        }
      }
    }
  }

  private tickPeasantQuests(): void {
    const humanTeams: TeamId[] =
      this.config.humanTeams && this.config.humanTeams.length > 0
        ? this.config.humanTeams
        : [this.config.localTeam ?? 0];

    for (let i = 0; i < this.peasantQuests.length; i++) {
      const q = this.peasantQuests[i]!;
      if (q.declineCooldown && q.declineCooldown > 0) {
        q.declineCooldown = Math.max(0, q.declineCooldown - 0.25);
      }
      if (q.status === 'completed' || q.status === 'failed') continue;

      const anyAlivePeasant = q.peasantUnitIds.some((uid) =>
        this.units.some((u) => u.id === uid && u.hp > 0)
      );
      if (!anyAlivePeasant) {
        q.status = 'failed';
        if (this.activeDialog?.peasantQuestId === q.id) {
          this.activeDialog = null;
          this.dialogClearTimer = 0;
        }
        continue;
      }

      if (q.status === 'active' && q.kind === 'hunt') {
        const alivePredators = q.predatorAnimalIds.filter((aid) =>
          this.animals.some((a) => a.id === aid && !a.dead && a.hp > 0)
        ).length;
        if (alivePredators === 0 && q.predatorAnimalIds.length > 0) {
          const winTeam = q.acceptedByTeam ?? (this.config.localTeam ?? 0);
          q.status = 'completed';
          this.grantPeasantQuestReward(q, winTeam, 38);
          this.activeDialog = {
            id: this.nextDialogId++,
            speaker: `Старейшина (${q.settlementName})`,
            title: `Задание выполнено! · ${q.settlementName}`,
            text: `Хищники перебиты! Наш хутор снова в безопасности.\n\nНаграда: ${q.rewardLabel} (+38 Кицунэ).`,
            questKind: 'peasant',
            targetPos: { x: q.x, z: q.z },
          };
          this.dialogClearTimer = 11.0;
          this.events.push({
            type: 'quest_completed',
            team: winTeam,
            pos: { x: q.x, y: this.map.sampleHeight(q.x, q.z) + 1.2, z: q.z },
            detail: `${q.settlementName}: ${q.rewardLabel} (+38 Кицунэ)`,
          });
        }
        continue;
      }

      if (q.status === 'available' && !this.activeDialog && (q.declineCooldown ?? 0) <= 0) {
        const visitor = this.units.find(
          (u) =>
            humanTeams.includes(u.team) &&
            u.hp > 0 &&
            u.garrisonedInId === null &&
            u.order.kind !== 'attack_unit' &&
            u.order.kind !== 'attack_building' &&
            Math.hypot(u.x - q.x, u.z - q.z) <= 8.5
        );
        if (visitor) {
          const player = this.players[visitor.team];
          const canAccept =
            q.kind === 'hunt' ||
            this.mode === 'training' ||
            this.canAfford(player.resources, {
              wood: q.requestWood ?? 0,
              food: q.requestFood ?? 0,
              gold: 0,
              stone: q.requestStone ?? 0,
            });
          let acceptLabel = 'Принять задание';
          if (q.kind === 'donate') {
            if (q.requestWood) acceptLabel = `Помочь (отдать ${q.requestWood} дерева)`;
            else if (q.requestFood) acceptLabel = `Помочь (отдать ${q.requestFood} риса)`;
            else if (q.requestStone) acceptLabel = `Помочь (отдать ${q.requestStone} камня)`;
          }
          this.activeDialog = {
            id: this.nextDialogId++,
            speaker: `Старейшина (${q.settlementName})`,
            title: q.title,
            text: `${q.description}\n\nНаграда: ${q.rewardLabel} (+${q.kind === 'donate' ? 28 : 38} Кицунэ).`,
            questKind: 'peasant',
            targetPos: { x: q.x, z: q.z },
            peasantQuestId: q.id,
            acceptLabel,
            canAccept,
            declineLabel: 'Позже',
          };
          this.dialogClearTimer = 0;
        }
      }
    }
  }

  public acceptPeasantQuest(team: TeamId, questId: number): boolean {
    const q = this.peasantQuests.find((x) => x.id === questId);
    if (!q || q.status !== 'available') return false;

    const player = this.players[team];
    if (!player) return false;

    if (q.kind === 'donate') {
      const cost: Resources = {
        wood: q.requestWood ?? 0,
        food: q.requestFood ?? 0,
        gold: 0,
        stone: q.requestStone ?? 0,
      };
      if (this.mode !== 'training') {
        if (!this.canAfford(player.resources, cost)) return false;
        this.deductResources(player.resources, cost);
      }
      q.status = 'completed';
      q.acceptedByTeam = team;
      this.grantPeasantQuestReward(q, team, 28);
      if (this.activeDialog?.peasantQuestId === q.id) {
        this.activeDialog = null;
        this.dialogClearTimer = 0;
      }
      this.events.push({
        type: 'quest_completed',
        team,
        pos: { x: q.x, y: this.map.sampleHeight(q.x, q.z) + 1.2, z: q.z },
        detail: `${q.settlementName}: ${q.rewardLabel} (+28 Кицунэ)`,
      });
      return true;
    }

    // Hunt quest: spawn 3 hostile wolves/predators ~13-15m from settlement
    q.status = 'active';
    q.acceptedByTeam = team;
    q.predatorAnimalIds = [];
    const baseAngle = this.rng() * Math.PI * 2;
    for (let k = 0; k < 3; k++) {
      const ang = baseAngle + (k - 1) * 0.48;
      const dist = 13.0 + (k % 2) * 1.8;
      let px = clamp(q.x + Math.cos(ang) * dist, -MAP_HALF + 6, MAP_HALF - 6);
      let pz = clamp(q.z + Math.sin(ang) * dist, -MAP_HALF + 6, MAP_HALF - 6);
      if (!this.nav.isWorldWalkable(px, pz)) {
        const cell = this.map.worldToCell(px, pz);
        const safe = this.nav.findNearestWalkableCell(cell.cx, cell.cz, 10);
        if (safe) {
          const w = this.map.cellToWorld(safe.cx, safe.cz);
          px = w.x;
          pz = w.z;
        }
      }
      const pred: AnimalEntity = {
        id: this.nextId++,
        kind: 'fox',
        team: null,
        x: px,
        y: this.map.sampleHeight(px, pz),
        z: pz,
        vx: 0,
        vz: 0,
        rotation: Math.atan2(q.x - px, q.z - pz),
        hp: 80,
        maxHp: 80,
        foodRemaining: 140,
        radius: 0.65,
        isHostile: true,
        isSacred: false,
        isMythic: false,
        attackDamage: 10,
        attackRange: 1.55,
        hitFlashTimer: 0,
        animState: 'Idle',
        attackCooldown: 0,
        homePos: { x: px, z: pz },
        targetPos: null,
        targetUnitId: null,
        dead: false,
      };
      this.animals.push(pred);
      q.predatorAnimalIds.push(pred.id);
      this.fog.revealAreaForTeam(team, px, pz, 8);
    }

    if (this.activeDialog?.peasantQuestId === q.id) {
      this.activeDialog = null;
      this.dialogClearTimer = 0;
    }
    this.events.push({
      type: 'quest_updated',
      team,
      pos: { x: q.x, y: this.map.sampleHeight(q.x, q.z) + 1.0, z: q.z },
      detail: `${q.title}: уничтожьте 3 хищников рядом с хутором «${q.settlementName}»`,
    });
    return true;
  }

  public declinePeasantQuest(questId: number): void {
    const q = this.peasantQuests.find((x) => x.id === questId);
    if (q) {
      q.declineCooldown = 20.0;
    }
    if (this.activeDialog?.peasantQuestId === questId) {
      this.activeDialog = null;
      this.dialogClearTimer = 0;
    }
  }

  private grantPeasantQuestReward(q: PeasantQuestState, team: TeamId, kitsuneKarma: number): void {
    const player = this.players[team];
    if (!player) return;

    if (q.rewardKind === 'join_villagers') {
      for (const uid of q.peasantUnitIds) {
        const u = this.units.find((x) => x.id === uid && x.hp > 0);
        if (!u) continue;
        u.kind = 'villager';
        u.team = team;
        u.civ = player.civ;
        u.stance = 'defensive';
        u.homePos = undefined;
        u.hurtTimer = 0;
        u.order = { kind: 'idle' };
        u.waypoints = [];
        u.maxHp = this.computeUnitMaxHp(team, 'villager');
        u.hp = u.maxHp;
      }
      for (const bid of q.buildingIds) {
        const b = this.buildings.find((x) => x.id === bid && x.hp > 0);
        if (!b) continue;
        b.team = team;
        b.civ = player.civ;
      }
      this.recomputePopulation(team);
      this.navDirty = true;
    } else if (q.rewardKind === 'gift_army') {
      const roster: UnitKind[] =
        q.kind === 'donate'
          ? ['samurai', 'samurai', 'yumi', 'yumi', 'yumi']
          : ['cavalry', 'cavalry', 'ashigaru', 'ashigaru'];
      for (let idx = 0; idx < roster.length; idx++) {
        const kind = roster[idx]!;
        const ang = (idx / roster.length) * Math.PI * 2;
        let sx = clamp(q.x + Math.cos(ang) * 3.4, -MAP_HALF + 4, MAP_HALF - 4);
        let sz = clamp(q.z + Math.sin(ang) * 3.4, -MAP_HALF + 4, MAP_HALF - 4);
        if (!this.nav.isWorldWalkable(sx, sz)) {
          const cell = this.map.worldToCell(sx, sz);
          const safe = this.nav.findNearestWalkableCell(cell.cx, cell.cz, 8);
          if (safe) {
            const w = this.map.cellToWorld(safe.cx, safe.cz);
            sx = w.x;
            sz = w.z;
          }
        }
        const unit = this.spawnUnitEntity(team, kind, sx, sz, ang);
        unit.stance = 'aggressive';
      }
      this.recomputePopulation(team);
    } else if (q.rewardKind === 'gift_resources') {
      if (q.kind === 'donate') {
        player.resources.gold += 220;
        player.resources.food += 160;
      } else {
        player.resources.gold += 240;
        player.resources.stone += 120;
      }
    }

    this.adjustAlignment(team, kitsuneKarma, `Помощь хутору «${q.settlementName}» (+${kitsuneKarma} Кицунэ)`);
  }

  private tickShumonRaiderAI(dt: number): void {
    this.shumonAiAccum += dt;
    if (this.shumonAiAccum < 0.75) return;
    const aiDt = this.shumonAiAccum;
    this.shumonAiAccum = 0;

    if (this.sunmoPeaceTimer > 0) return;

    const shumonCenter = this.edoiaQuest?.shumonCenter;

    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i]!;
      if (u.team !== NEUTRAL_TEAM_SHUMON || u.hp <= 0 || u.garrisonedInId !== null) continue;
      if (u.kind !== 'shumon_rider' && u.shumonRaidTeam === undefined) continue;

      const distFromCamp = shumonCenter ? Math.hypot(u.x - shumonCenter.x, u.z - shumonCenter.z) : 999;
      const isRaider =
        u.shumonRaidTeam !== undefined || (u.kind === 'shumon_rider' && u.order.kind === 'idle' && distFromCamp > 22);

      if (isRaider) {
        if (u.shumonLastX === undefined || u.shumonLastZ === undefined) {
          u.shumonLastX = u.x;
          u.shumonLastZ = u.z;
          u.shumonStuckTimer = 0;
        } else {
          const moved = Math.hypot(u.x - u.shumonLastX, u.z - u.shumonLastZ);
          const activelySwinging =
            (u.order.kind === 'attack_unit' || u.order.kind === 'attack_building') &&
            (u.pendingAttackTimer !== undefined || u.attackCooldown > 0.05);
          if (moved < 0.65 && !activelySwinging) {
            u.shumonStuckTimer = (u.shumonStuckTimer ?? 0) + aiDt;
          } else {
            u.shumonStuckTimer = 0;
            u.shumonLastX = u.x;
            u.shumonLastZ = u.z;
          }
        }

        const stuckTime = u.shumonStuckTimer ?? 0;
        if (u.order.kind !== 'idle' && stuckTime < 1.8) {
          continue;
        }

        let victimTeam = u.shumonRaidTeam;
        if (victimTeam === undefined || !isPlayableTeam(victimTeam) || this.players[victimTeam]?.defeated) {
          victimTeam = this.activeTeams.find((t) => !this.players[t].defeated) ?? 0;
          u.shumonRaidTeam = victimTeam;
        }

        // 1. Smash blocking gate, wall, or watch_tower within 9.5m
        let blockingBldg: BuildingEntity | null = null;
        let bestBlockScore = Infinity;
        for (let bi = 0; bi < this.buildings.length; bi++) {
          const b = this.buildings[bi]!;
          if (
            b.hp <= 0 ||
            !this.areTeamsHostile(u.team, b.team) ||
            (b.kind !== 'gate' && b.kind !== 'wall' && b.kind !== 'watch_tower')
          ) {
            continue;
          }
          const d = Math.hypot(b.x - u.x, b.z - u.z);
          if (d <= 9.5 + b.radius) {
            const score = d - (b.kind === 'gate' ? 2.5 : b.kind === 'wall' ? 1.5 : 0);
            if (score < bestBlockScore) {
              bestBlockScore = score;
              blockingBldg = b;
            }
          }
        }
        if (blockingBldg && (stuckTime >= 1.5 || u.order.kind === 'idle')) {
          u.shumonStuckTimer = 0;
          u.order = {
            kind: 'attack_building',
            targetId: blockingBldg.id,
            targetPos: { x: blockingBldg.x, z: blockingBldg.z },
          };
          u.waypoints = this.findUnitPath(u, blockingBldg.x, blockingBldg.z);
          continue;
        }

        // 2. Nearest hostile unit within 16m (prioritizing villagers, excluding neutrals)
        let bestUnit: UnitEntity | null = null;
        let bestUnitScore = Infinity;
        for (let ui = 0; ui < this.units.length; ui++) {
          const t = this.units[ui]!;
          if (
            t.hp <= 0 ||
            t.garrisonedInId !== null ||
            t.team === NEUTRAL_TEAM_EDOIA ||
            t.team === NEUTRAL_TEAM_QUEST ||
            t.team === NEUTRAL_TEAM_PEASANTS ||
            !this.areTeamsHostile(u.team, t.team) ||
            (t.stealthTimer ?? 0) > 0
          ) {
            continue;
          }
          const d = Math.hypot(t.x - u.x, t.z - u.z);
          if (d <= 16.0 + t.radius) {
            const score = d - (t.kind === 'villager' ? 4.0 : 0);
            if (score < bestUnitScore) {
              bestUnitScore = score;
              bestUnit = t;
            }
          }
        }
        if (bestUnit) {
          u.shumonStuckTimer = 0;
          u.order = {
            kind: 'attack_unit',
            targetId: bestUnit.id,
            targetPos: { x: bestUnit.x, z: bestUnit.z },
          };
          u.waypoints = this.findUnitPath(u, bestUnit.x, bestUnit.z);
          continue;
        }

        // 3. Nearest hostile building of victimTeam (prioritizing outer eco buildings, then gates/walls/TC)
        let bestTargetBldg: BuildingEntity | null = null;
        let bestTargetScore = Infinity;
        for (let bi = 0; bi < this.buildings.length; bi++) {
          const b = this.buildings[bi]!;
          if (b.hp <= 0 || b.team !== victimTeam || !this.areTeamsHostile(u.team, b.team)) continue;
          const d = Math.hypot(b.x - u.x, b.z - u.z);
          const isOuter =
            b.kind === 'farm' ||
            b.kind === 'mill' ||
            b.kind === 'house' ||
            b.kind === 'lumber_camp' ||
            b.kind === 'mining_camp';
          const isGateWall = b.kind === 'gate' || b.kind === 'wall';
          const isTc = b.kind === 'town_center';
          const score = d - (isOuter ? 8 : isGateWall ? 3 : isTc ? 1 : -2);
          if (score < bestTargetScore) {
            bestTargetScore = score;
            bestTargetBldg = b;
          }
        }
        if (bestTargetBldg) {
          u.shumonStuckTimer = 0;
          u.order = {
            kind: 'attack_building',
            targetId: bestTargetBldg.id,
            targetPos: { x: bestTargetBldg.x, z: bestTargetBldg.z },
          };
          u.waypoints = this.findUnitPath(u, bestTargetBldg.x, bestTargetBldg.z);
        }
      } else if (shumonCenter) {
        // Camp-guard Shumon unit: engage intruders within 13m of camp, return if lured > 24m away without target
        let intruder: UnitEntity | null = null;
        let bestDist = 13.0;
        for (let ui = 0; ui < this.units.length; ui++) {
          const t = this.units[ui]!;
          if (
            t.hp <= 0 ||
            t.garrisonedInId !== null ||
            t.team === NEUTRAL_TEAM_EDOIA ||
            t.team === NEUTRAL_TEAM_QUEST ||
            t.team === NEUTRAL_TEAM_PEASANTS ||
            !this.areTeamsHostile(u.team, t.team) ||
            (t.stealthTimer ?? 0) > 0
          ) {
            continue;
          }
          const dCamp = Math.hypot(t.x - shumonCenter.x, t.z - shumonCenter.z);
          if (dCamp <= bestDist) {
            bestDist = dCamp;
            intruder = t;
          }
        }
        if (intruder && u.order.kind === 'idle') {
          u.order = {
            kind: 'attack_unit',
            targetId: intruder.id,
            targetPos: { x: intruder.x, z: intruder.z },
          };
          u.waypoints = this.findUnitPath(u, intruder.x, intruder.z);
        } else if (distFromCamp > 24 && u.order.kind === 'idle') {
          u.order = { kind: 'move', targetPos: { x: shumonCenter.x, z: shumonCenter.z } };
          u.waypoints = this.findUnitPath(u, shumonCenter.x, shumonCenter.z);
        }
      }
    }
  }

  public sandboxSpawnYokai(kind: MythGuardianKind, x: number, z: number): AnimalEntity | null {
    if (this.mode !== 'training') return null;
    const stats: Record<MythGuardianKind, { hp: number; radius: number; dmg: number; range: number }> = {
      oni: { hp: 230, radius: 0.9, dmg: 24, range: 2.1 },
      tengu: { hp: 155, radius: 0.72, dmg: 16, range: 8.5 },
      kitsune: { hp: 140, radius: 0.68, dmg: 15, range: 9.2 },
      kappa: { hp: 135, radius: 0.65, dmg: 16, range: 1.85 },
    };
    const st = stats[kind];
    const sx = clamp(x, -MAP_HALF + 4, MAP_HALF - 4);
    const sz = clamp(z, -MAP_HALF + 4, MAP_HALF - 4);
    const sy = this.map.sampleHeight(sx, sz);
    const entity: AnimalEntity = {
      id: this.nextId++,
      kind,
      team: null,
      x: sx,
      y: sy,
      z: sz,
      vx: 0,
      vz: 0,
      rotation: this.rng() * Math.PI * 2,
      radius: st.radius,
      hp: st.hp,
      maxHp: st.hp,
      foodRemaining: 0,
      isHostile: true,
      isSacred: false,
      isMythic: true,
      attackDamage: st.dmg,
      attackRange: st.range,
      hitFlashTimer: 0,
      dead: false,
      animState: 'Idle',
      targetUnitId: null,
      targetPos: null,
      homePos: { x: sx, z: sz },
      attackCooldown: 0,
    };
    this.animals.push(entity);
    return entity;
  }
}
