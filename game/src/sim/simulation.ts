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
  FormationKind,
  GameConfig,
  GameMode,
  LavaFissureEntity,
  MythGuardianKind,
  PlayerState,
  ProjectileEntity,
  ProjectileKind,
  ResourceKind,
  ResourceNode,
  Resources,
  SimEvent,
  SimEventType,
  SimSnapshot,
  TeamId,
  TechId,
  TreasureEntity,
  TreasureKind,
  UnitEntity,
  UnitKind,
  UnitStance,
  Vec2,
} from '../data/types.ts';
import { UNITS } from '../data/units.ts';
import { getAIDifficultyEcoMultiplier, StrategicAI } from './ai.ts';
import type { SimCommandHost } from './ai.ts';
import { FogOfWar } from './fog.ts';
import { createMulberry32, generateMap, MAP_HALF } from './mapGen.ts';
import type { MapData } from './mapGen.ts';
import { computeSeparationVelocity, NavGrid } from './pathfinding.ts';

export const FIXED_TIMESTEP = 0.05; // 20 Hz simulation
const DEATH_DESPAWN_SECONDS = 3.5;
const TREE_FALL_SECONDS = 1.85;

export interface HeroSkillMeta {
  slot: 0 | 1 | 2;
  hotkey: string;
  name: string;
  shortLabel: string;
  iconPath: string;
  manaCost: number;
  cooldown: number;
  desc: string;
}

export const HERO_ONIJUTSU_SKILLS: readonly HeroSkillMeta[] = [
  {
    slot: 0,
    hotkey: '1',
    name: 'Огненный Разлом · 裂焔',
    shortLabel: 'Разлом',
    iconPath: 'icons/skill_lava_fissure.png',
    manaCost: 55,
    cooldown: 14,
    desc: 'Ударяет булавой по земле и раскалывает почву пылающей трещиной с лавой (12.5м, 5.5с). Лава стремительно сжигает вражеские отряды и поджигает их.',
  },
  {
    slot: 1,
    hotkey: '2',
    name: 'Орда Терракоты · 陶軍',
    shortLabel: 'Терракота',
    iconPath: 'icons/skill_terracotta_horde.png',
    manaCost: 85,
    cooldown: 28,
    desc: 'Поднимает из-под земли строй из 10 терракотовых воинов (на 28с, без лимита населения). Они не слишком сильны поодиночке, но способны перевернуть исход битвы.',
  },
  {
    slot: 2,
    hotkey: '3',
    name: 'Пожирание · 喰魂',
    shortLabel: 'Пожирание',
    iconPath: 'icons/skill_devour.png',
    manaCost: 45,
    cooldown: 16,
    desc: 'Мгновенно пожирает любого вражеского воина (кроме командиров Даймё и Героев), восстанавливая Демону Онидзюцу здоровье и даруя дополнительный опыт.',
  },
] as const;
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
  private readonly map: MapData;
  private readonly nav: NavGrid;
  private readonly fog: FogOfWar;
  private readonly ai: StrategicAI;
  private readonly rng: () => number;

  private aiEnabled: boolean;
  private nextId = 1;
  private tick = 0;
  private elapsedSeconds = 0;
  private accumulator = 0;
  private paused = false;
  private gameSpeed = 1.0;
  private winner: TeamId | null = null;
  private navDirty = false;
  private lastUnderAttackEventTime: Record<TeamId, number> = { 0: -999, 1: -999 };
  private marketTradesCount: Record<ResourceKind, number> = { wood: 0, food: 0, gold: 0, stone: 0 };
  private amaterasuBlessingTimer = 0;

  private players: Record<TeamId, PlayerState>;
  private units: UnitEntity[] = [];
  private buildings: BuildingEntity[] = [];
  private resources: ResourceNode[] = [];
  private animals: AnimalEntity[] = [];
  private treasures: TreasureEntity[] = [];
  private projectiles: ProjectileEntity[] = [];
  private lavaFissures: LavaFissureEntity[] = [];
  private events: SimEvent[] = [];

  constructor(partialConfig: Partial<GameConfig> = {}) {
    const mode: GameMode = partialConfig.mode ?? 'skirmish';
    this.mode = mode;
    this.aiEnabled = mode !== 'training';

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
      startingAge: resolvedStartingAge,
      startingResources: resolvedResources,
      populationLimit:
        partialConfig.populationLimit ?? (mode === 'training' ? 200 : DEFAULT_CONFIG.populationLimit),
      revealMap: partialConfig.revealMap ?? (mode === 'training' ? true : DEFAULT_CONFIG.revealMap),
    };

    this.rng = createMulberry32(this.config.seed ^ 0x9e3779b9);
    this.map = generateMap(this.config.seed, this.config.playerCiv, this.config.aiCiv);
    this.nav = new NavGrid(this.map);
    this.fog = new FogOfWar(this.map, this.config.revealMap);
    this.ai = new StrategicAI(1, this.config.difficulty);

    this.players = {
      0: this.createPlayerState(0, this.config.playerCiv, 'Игрок'),
      1: this.createPlayerState(1, this.config.aiCiv, 'Сёгунат ИИ'),
    };

    this.spawnInitialWorld();
    this.nav.rebuildObstacles(this.buildings, this.resources);
    this.recomputePopulation(0);
    this.recomputePopulation(1);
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
      brushCooldowns: { bloom: 0, thunder: 0, gale: 0 },
      population: 0,
      popCap: 0,
      maxPopCap: this.config.populationLimit,
      researchedTechs: [],
      techsInProgress: [],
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
      const food = a.kind === 'deer' ? 140 : 0;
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

    // Initial Buildings
    for (const b of this.map.initialBuildings) {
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
      gx: number;
      gz: number;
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
        gx: -24,
        gz: 28,
        guardians: ['kappa'],
        rewardResources: { wood: 100, food: 0, gold: 260, stone: 0 },
      },
      {
        kind: 'sacred_sakura_reliquary',
        name: 'Реликварий Сакуры',
        kanji: '桜の社',
        description: 'Священный ларец цветения: +240 риса и +75 Небесного Духа.',
        gx: -48,
        gz: 2,
        guardians: ['kitsune'],
        rewardResources: { wood: 0, food: 240, gold: 0, stone: 0 },
        rewardSpirit: 75,
      },
      {
        kind: 'shogun_armory',
        name: 'Арсенал Сёгуна',
        kanji: '武具庫',
        description: 'Тайник с доспехами и оружием: +160 золота, +140 камня и 2 самурая.',
        gx: 2,
        gz: -4,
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
        gx: 28,
        gz: 36,
        guardians: ['tengu'],
        rewardResources: { wood: 0, food: 0, gold: 180, stone: 0 },
        rewardSpirit: 110,
      },
      {
        kind: 'jade_pagoda',
        name: 'Нефритовая ступа',
        kanji: '翡翠塔',
        description: 'Реликвия древней династии: +180 дерева, +180 риса и +180 золота.',
        gx: -26,
        gz: -36,
        guardians: ['oni'],
        rewardResources: { wood: 180, food: 180, gold: 180, stone: 0 },
      },
      {
        kind: 'chest_koban',
        name: 'Сокровищница у переправы',
        kanji: '秘宝蔵',
        description: 'Забытый клад речного стража: +220 золота, +120 камня и +50 Духа.',
        gx: 26,
        gz: -26,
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

    for (let idx = 0; idx < specs.length; idx++) {
      const spec = specs[idx]!;
      // Find clean walkable dry land near desired anchor
      let tx = spec.gx;
      let tz = spec.gz;
      let found = false;
      for (let rad = 0; rad <= 22 && !found; rad += 2.5) {
        const steps = rad === 0 ? 1 : 12;
        for (let s = 0; s < steps; s++) {
          const ang = (s / steps) * Math.PI * 2 + idx * 0.7;
          const cx = clamp(spec.gx + Math.cos(ang) * rad, -MAP_HALF + 10, MAP_HALF - 10);
          const cz = clamp(spec.gz + Math.sin(ang) * rad, -MAP_HALF + 10, MAP_HALF - 10);
          if (this.map.isWater(cx, cz) || this.map.sampleHeight(cx, cz) < 0.35) continue;
          const n = this.map.sampleNormal(cx, cz);
          if (n.y < 0.85) continue;
          const nearBldg = this.buildings.some((b) => Math.hypot(b.x - cx, b.z - cz) < 11);
          const nearRes = this.resources.some((r) => Math.hypot(r.x - cx, r.z - cz) < 3.6);
          const nearTr = this.treasures.some((t) => Math.hypot(t.x - cx, t.z - cz) < 18);
          if (!nearBldg && !nearRes && !nearTr) {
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
        const gAng = idx * 1.1 + g * 2.4;
        const gx = clamp(tx + Math.cos(gAng) * 2.8, -MAP_HALF + 6, MAP_HALF - 6);
        const gz = clamp(tz + Math.sin(gAng) * 2.8, -MAP_HALF + 6, MAP_HALF - 6);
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
        rotation: (idx * 1.37) % (Math.PI * 2),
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

  private applyHeroLevelStats(u: UnitEntity, level: number, refillVitals: boolean): void {
    const clamped = Math.max(1, Math.min(10, level));
    const stats = UNITS[u.kind];
    u.heroLevel = clamped;
    u.heroPrimaryAttr = stats.heroPrimaryAttr ?? 'fire';
    // Dota 2-style scaling: Fire (primary) +3.4/lvl, Steel +2.2/lvl, Spirit +1.8/lvl
    u.heroAttrFire = Math.round((24 + (clamped - 1) * 3.4) * 10) / 10;
    u.heroAttrSteel = Math.round((18 + (clamped - 1) * 2.2) * 10) / 10;
    u.heroAttrSpirit = Math.round((16 + (clamped - 1) * 1.8) * 10) / 10;
    u.heroXpNext = Math.round(120 * Math.pow(1.42, clamped - 1));
    const prevMaxHp = u.maxHp;
    const nextMaxHp = Math.round(stats.hp + (clamped - 1) * 58);
    u.maxHp = nextMaxHp;
    const nextMaxMana = Math.round(140 + (clamped - 1) * 24);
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
      stance: kind === 'villager' ? 'defensive' : 'aggressive',
      formation: 'line',
      animState: 'Idle',
      animTime: 0,
      order: { kind: 'idle' },
      waypoints: [],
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
      unit.heroSkillCooldowns = [0, 0, 0];
      unit.heroCastAnimTimer = 0;
      unit.heroCastAnimState = null;
      unit.devourTargetUnitId = null;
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
    }
    this.units.push(unit);
    return unit;
  }

  private autoStartVillageLife(): void {
    for (let i = 0; i < this.map.initialUnits.length && i < this.units.length; i++) {
      const spawn = this.map.initialUnits[i]!;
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

  public sandboxSetAiEnabled(enabled: boolean): void {
    this.aiEnabled = enabled;
  }

  public sandboxSetAge(age: Age): void {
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
    };

    this.buildings.push(building);
    this.navDirty = false;
    this.nav.rebuildObstacles(this.buildings, this.resources);
    player.stats.buildingsBuilt++;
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
    // Enforce strict max-1 Altar Hero rule per team even in Sandbox!
    if (UNITS[kind].isAltarHero && this.hasActiveOrQueuedAltarHero(team)) {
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
    const res = this.players[0].resources;
    res.wood += amount;
    res.food += amount;
    res.gold += amount;
    res.stone += amount;
  }

  public sandboxSetRevealMap(reveal: boolean): void {
    this.fog.setRevealMap(reveal);
    this.fog.update(0, this.units, this.buildings, true);
  }

  public sandboxSetCiv(civ: CivId): void {
    this.players[0].civ = civ;
  }

  public sandboxRefillSpirit(team: TeamId = 0): void {
    const player = this.players[team];
    player.spirit = player.maxSpirit;
    player.brushCooldowns = { bloom: 0, thunder: 0, gale: 0 };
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
    const enemyTeam: TeamId = team === 0 ? 1 : 0;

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
        if (u.team !== enemyTeam || u.hp <= 0 || u.garrisonedInId !== null) continue;
        const dx = u.x - cx;
        const dz = u.z - cz;
        if (dx * dx + dz * dz <= rSq) {
          this.applyDamageToUnit(u, 95, 'spirit', team, 0.28);
        }
      }
      for (const b of this.buildings) {
        if (b.team !== enemyTeam || b.hp <= 0) continue;
        const dist = Math.hypot(b.x - cx, b.z - cz);
        if (dist <= power.radius + b.radius * 0.5) {
          this.applyDamageToBuilding(b, 95, 'spirit', team);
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
      players: this.players,
      units: this.units,
      buildings: this.buildings,
      resources: this.resources,
      animals: this.animals,
      treasures: this.treasures,
      projectiles: this.projectiles,
      lavaFissures: this.lavaFissures,
      events: this.events,
    };
  }

  public castHeroSkill(
    team: TeamId,
    heroUnitId: number,
    slot: 0 | 1 | 2,
    targetX?: number,
    targetZ?: number,
    targetUnitId?: number
  ): { ok: boolean; reason?: string } {
    const hero = this.units.find(
      (u) => u.id === heroUnitId && u.team === team && u.hp > 0 && u.garrisonedInId === null && u.kind === 'hero_onijutsu'
    );
    if (!hero) return { ok: false, reason: 'Герой не найден' };
    if ((hero.stunTimer ?? 0) > 0 || hero.grappledByAnimalId != null) {
      return { ok: false, reason: 'Герой оглушён' };
    }

    const meta = HERO_ONIJUTSU_SKILLS[slot];
    if (!meta) return { ok: false, reason: 'Неизвестная способность' };
    if (!hero.heroSkillCooldowns) hero.heroSkillCooldowns = [0, 0, 0];
    if (hero.heroSkillCooldowns[slot] > 0.05) {
      return { ok: false, reason: `Перезарядка: ${Math.ceil(hero.heroSkillCooldowns[slot])}с` };
    }
    const mana = hero.heroMana ?? 0;
    if (mana < meta.manaCost) {
      return { ok: false, reason: `Недостаточно маны (нужно ${meta.manaCost})` };
    }

    const enemyTeam: TeamId = team === 0 ? 1 : 0;
    const lvl = hero.heroLevel ?? 1;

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
        const nearEnemy = this.findNearestEnemyUnitInRange(hero.x, hero.z, enemyTeam, 18, 0);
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
      hero.heroSkillCooldowns[0] = meta.cooldown;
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

    // ── SKILL 2 [2]: TERRACOTTA HORDE (Орда Терракоты — 10 воинов) ──
    if (slot === 1) {
      hero.heroMana = Math.max(0, mana - meta.manaCost);
      hero.heroSkillCooldowns[1] = meta.cooldown;
      this.cancelPendingAttack(hero);
      hero.devourTargetUnitId = null;
      hero.vx = 0;
      hero.vz = 0;
      hero.heroCastAnimState = 'CastSummon';
      hero.heroCastAnimTimer = 0.95;
      hero.animState = 'CastSummon';

      const nearEnemy = this.findNearestEnemyUnitInRange(hero.x, hero.z, enemyTeam, 24, 0);
      const marchX = nearEnemy ? nearEnemy.x : clamp(hero.x + Math.sin(hero.rotation) * 10, -MAP_HALF + 4, MAP_HALF - 4);
      const marchZ = nearEnemy ? nearEnemy.z : clamp(hero.z + Math.cos(hero.rotation) * 10, -MAP_HALF + 4, MAP_HALF - 4);

      const count = 10;
      const summonedIds: number[] = [];
      for (let i = 0; i < count; i++) {
        const ring = i < 5 ? 0 : 1;
        const idxInRing = i % 5;
        const arcSpan = Math.PI * 1.45;
        const baseAngle = hero.rotation - arcSpan * 0.5 + (idxInRing / 4) * arcSpan + ring * 0.16;
        const rad = ring === 0 ? 2.15 : 3.35;
        const sx = clamp(hero.x + Math.sin(baseAngle) * rad, -MAP_HALF + 3, MAP_HALF - 3);
        const sz = clamp(hero.z + Math.cos(baseAngle) * rad, -MAP_HALF + 3, MAP_HALF - 3);
        const w = this.spawnUnitEntity(team, 'terracotta_warrior', sx, sz, hero.rotation);
        w.summonTimer = 28.0;
        w.summonMaxTimer = 28.0;
        // Scale terracotta warriors gently with Hero level so they stay impactful late-game
        const lvlHpBonus = (lvl - 1) * 7;
        w.maxHp += lvlHpBonus;
        w.hp = w.maxHp;
        summonedIds.push(w.id);
      }
      this.issueMove(summonedIds, marchX, marchZ, true);
      this.events.push({
        type: 'hero_terracotta_horde',
        team,
        pos: { x: hero.x, y: hero.y + 0.6, z: hero.z },
        entityId: hero.id,
        detail: String(count),
      });
      return { ok: true };
    }

    // ── SKILL 3 [3]: DEVOUR (Пожирание — съесть любого воина кроме командиров + лечение) ──
    const isEdible = (u: UnitEntity): boolean =>
      u.hp > 0 &&
      u.garrisonedInId === null &&
      u.id !== hero.id &&
      u.kind !== 'daimyo' &&
      !UNITS[u.kind].isAltarHero;

    let victim: UnitEntity | null = null;
    if (typeof targetUnitId === 'number') {
      const hovered = this.units.find((u) => u.id === targetUnitId && u.team !== team);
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
        if (cand.team === team || !isEdible(cand) || (cand.stealthTimer ?? 0) > 0) continue;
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
    hero.waypoints = this.findUnitPath(hero, victim.x, victim.z);
    return { ok: true };
  }

  private executeHeroDevour(hero: UnitEntity, victim: UnitEntity): void {
    const meta = HERO_ONIJUTSU_SKILLS[2]!;
    if (!hero.heroSkillCooldowns) hero.heroSkillCooldowns = [0, 0, 0];
    if ((hero.heroMana ?? 0) < meta.manaCost || hero.heroSkillCooldowns[2] > 0.05) {
      hero.devourTargetUnitId = null;
      return;
    }

    hero.heroMana = Math.max(0, (hero.heroMana ?? 0) - meta.manaCost);
    hero.heroSkillCooldowns[2] = meta.cooldown;
    hero.devourTargetUnitId = null;
    this.cancelPendingAttack(hero);
    hero.vx = 0;
    hero.vz = 0;
    hero.rotation = Math.atan2(victim.x - hero.x, victim.z - hero.z);
    hero.heroCastAnimState = 'CastDevour';
    hero.heroCastAnimTimer = 0.82;
    hero.animState = 'CastDevour';

    const healAmount = Math.round(90 + victim.maxHp * 0.25);
    hero.hp = Math.min(hero.maxHp, hero.hp + healAmount);

    // Instantly devour the warrior!
    const vx = victim.x;
    const vy = victim.y;
    const vz = victim.z;
    this.applyDamageToUnit(victim, victim.hp + 9999, 'spirit', hero.team, 0.35);
    victim.deathTimer = Math.max(victim.deathTimer, DEATH_DESPAWN_SECONDS - 0.15);
    this.grantHeroXpNear(hero.team, hero.x, hero.z, 22);

    this.events.push({
      type: 'hero_devour',
      team: hero.team,
      pos: { x: vx, y: vy + 1.0, z: vz },
      entityId: hero.id,
      detail: `+${healAmount}`,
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

  public setRallyPoint(buildingId: number, x: number, z: number): void {
    const b = this.buildings.find((item) => item.id === buildingId && item.hp > 0);
    if (!b) return;
    b.rallyPoint = {
      x: clamp(x, -MAP_HALF + 2, MAP_HALF - 2),
      z: clamp(z, -MAP_HALF + 2, MAP_HALF - 2),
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

  private findUnitPath(u: UnitEntity, tx: number, tz: number): Vec2[] {
    const cx = clamp(tx, -MAP_HALF + 2, MAP_HALF - 2);
    const cz = clamp(tz, -MAP_HALF + 2, MAP_HALF - 2);
    return this.nav.findPath(u.x, u.z, cx, cz);
  }

  private cancelPendingAttack(u: UnitEntity): void {
    u.pendingAttackTimer = undefined;
    u.pendingAttackTargetId = null;
    u.pendingAttackTargetType = null;
  }

  public issueMove(unitIds: number[], x: number, z: number, attackMove = false): void {
    const units = this.getAliveUnitsByIds(unitIds);
    if (units.length === 0) return;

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

    for (let i = 0; i < units.length; i++) {
      const u = units[i]!;
      const off = offsets[i]!;
      const tx = clamp(clampedX + rightX * off.x + fwdX * off.z, -MAP_HALF + 2, MAP_HALF - 2);
      const tz = clamp(clampedZ + rightZ * off.x + fwdZ * off.z, -MAP_HALF + 2, MAP_HALF - 2);

      this.cancelPendingAttack(u);
      u.gatherTool = null;
      u.order = {
        kind: attackMove ? 'attack_move' : 'move',
        targetPos: { x: tx, z: tz },
      };
      u.waypoints = this.findUnitPath(u, tx, tz);
    }
  }

  public issuePatrol(unitIds: number[], x: number, z: number): void {
    const units = this.getAliveUnitsByIds(unitIds);
    const tx = clamp(x, -MAP_HALF + 2, MAP_HALF - 2);
    const tz = clamp(z, -MAP_HALF + 2, MAP_HALF - 2);
    for (const u of units) {
      const startPos = { x: u.x, z: u.z };
      const endPos = { x: tx, z: tz };
      this.cancelPendingAttack(u);
      u.gatherTool = null;
      u.order = {
        kind: 'patrol',
        targetPos: endPos,
        patrolStart: startPos,
        patrolEnd: endPos,
        patrolForward: true,
      };
      u.waypoints = this.findUnitPath(u, endPos.x, endPos.z);
    }
  }

  public issueStop(unitIds: number[]): void {
    const units = this.getAliveUnitsByIds(unitIds);
    for (const u of units) {
      this.cancelPendingAttack(u);
      u.gatherTool = null;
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

  public issueGather(unitIds: number[], resourceId: number): void {
    const node = this.resources.find((r) => r.id === resourceId && !r.depleted && r.amount > 0);
    if (!node) return;
    const units = this.getAliveUnitsByIds(unitIds).filter((u) => UNITS[u.kind].canGather);
    for (const u of units) {
      this.cancelPendingAttack(u);
      u.gatherTool = null;
      if (u.carryKind !== null && u.carryKind !== node.resourceKind && u.carryAmount > 0) {
        u.carryAmount = 0;
      }
      u.carryKind = node.resourceKind;
      u.lastGatherNodeId = node.id;
      u.order = {
        kind: 'gather',
        targetId: node.id,
        targetPos: { x: node.x, z: node.z },
      };
      u.waypoints = this.findUnitPath(u, node.x, node.z);
    }
  }

  public issueGatherFarm(unitIds: number[], farmId: number): void {
    const farm = this.buildings.find(
      (b) => b.id === farmId && b.kind === 'farm' && b.hp > 0 && (b.foodRemaining ?? 0) > 0
    );
    if (!farm) return;
    const units = this.getAliveUnitsByIds(unitIds).filter((u) => UNITS[u.kind].canGather);
    for (const u of units) {
      this.cancelPendingAttack(u);
      u.gatherTool = null;
      if (u.carryKind !== null && u.carryKind !== 'food' && u.carryAmount > 0) {
        u.carryAmount = 0;
      }
      u.carryKind = 'food';
      u.lastGatherNodeId = farm.id;
      if (!farm.isConstructed) {
        u.order = { kind: 'build', targetId: farm.id, targetPos: { x: farm.x, z: farm.z } };
      } else {
        u.order = { kind: 'gather', targetId: farm.id, targetPos: { x: farm.x, z: farm.z } };
      }
      u.waypoints = this.findUnitPath(u, farm.x, farm.z);
    }
  }

  public issueHuntAnimal(unitIds: number[], animalId: number): void {
    const animal = this.animals.find((a) => a.id === animalId && (!a.dead || a.foodRemaining > 0));
    if (!animal) return;

    // Sacred Amaterasu Wolf is peaceful and cannot be attacked or hunted
    if (animal.isSacred || animal.kind === 'amaterasu_wolf') {
      this.issueMove(unitIds, animal.x, animal.z, false);
      return;
    }

    const units = this.getAliveUnitsByIds(unitIds);
    for (const u of units) {
      this.cancelPendingAttack(u);
      u.gatherTool = null;
      if (UNITS[u.kind].canGather && animal.foodRemaining > 0) {
        if (u.carryKind !== null && u.carryKind !== 'food' && u.carryAmount > 0) {
          u.carryAmount = 0;
        }
        u.carryKind = 'food';
        u.lastGatherNodeId = animal.id;
      }
      u.order = {
        kind: 'attack_animal',
        targetId: animal.id,
        targetPos: { x: animal.x, z: animal.z },
      };
      u.waypoints = this.findUnitPath(u, animal.x, animal.z);
    }
  }

  public issueAttackUnit(unitIds: number[], targetId: number): void {
    const target = this.units.find((u) => u.id === targetId && u.hp > 0 && u.garrisonedInId === null);
    if (!target) return;
    const units = this.getAliveUnitsByIds(unitIds);
    for (const u of units) {
      if (u.team === target.team) continue;
      u.gatherTool = null;
      u.order = {
        kind: 'attack_unit',
        targetId: target.id,
        targetPos: { x: target.x, z: target.z },
      };
      u.waypoints = this.findUnitPath(u, target.x, target.z);
    }
  }

  public issueAttackBuilding(unitIds: number[], targetId: number): void {
    const target = this.buildings.find((b) => b.id === targetId && b.hp > 0);
    if (!target) return;
    const units = this.getAliveUnitsByIds(unitIds);
    for (const u of units) {
      if (u.team === target.team) continue;
      u.gatherTool = null;
      u.order = {
        kind: 'attack_building',
        targetId: target.id,
        targetPos: { x: target.x, z: target.z },
      };
      u.waypoints = this.findUnitPath(u, target.x, target.z);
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
      const wallToWall = stats.isWall && b.kind === 'wall';
      const wallToDefense = stats.isWall && (b.kind === 'watch_tower' || b.kind === 'castle');
      const minSep = wallToWall
        ? 2.15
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
    };

    this.buildings.push(building);
    this.navDirty = true;
    this.nav.rebuildObstacles(this.buildings, this.resources);

    for (const u of builders) {
      if (u.team !== team) continue;
      this.cancelPendingAttack(u);
      u.gatherTool = null;
      u.order = {
        kind: 'build',
        targetId: building.id,
        targetPos: { x: building.x, z: building.z },
      };
      u.waypoints = this.findUnitPath(u, building.x, building.z);
    }

    return building;
  }

  public issueBuildWallLine(
    unitIds: number[],
    segments: ReadonlyArray<{ x: number; z: number; rotation: number }>,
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
    this.nav.rebuildObstacles(this.buildings, this.resources);

    // Distribute builders across the start/middle of the wall line so construction is snappy & natural
    for (let i = 0; i < builders.length; i++) {
      const u = builders[i]!;
      if (u.team !== team) continue;
      const targetSeg = created[Math.min(created.length - 1, Math.floor((i * created.length) / Math.max(1, builders.length)))]!;
      this.cancelPendingAttack(u);
      u.gatherTool = null;
      u.order = {
        kind: 'build',
        targetId: targetSeg.id,
        targetPos: { x: targetSeg.x, z: targetSeg.z },
      };
      u.waypoints = this.findUnitPath(u, targetSeg.x, targetSeg.z);
    }

    return created;
  }

  public issueRepair(unitIds: number[], buildingId: number): void {
    const bldg = this.buildings.find((b) => b.id === buildingId && b.hp > 0);
    if (!bldg) return;
    const builders = this.getAliveUnitsByIds(unitIds).filter((u) => u.team === bldg.team && UNITS[u.kind].canBuild);
    for (const u of builders) {
      this.cancelPendingAttack(u);
      u.gatherTool = null;
      u.order = {
        kind: bldg.isConstructed ? 'repair' : 'build',
        targetId: bldg.id,
        targetPos: { x: bldg.x, z: bldg.z },
      };
      u.waypoints = this.findUnitPath(u, bldg.x, bldg.z);
    }
  }

  public issueReturnResource(unitIds: number[], dropoffBuildingId: number): void {
    const dropoff = this.buildings.find((b) => b.id === dropoffBuildingId && b.hp > 0 && b.isConstructed);
    if (!dropoff) return;
    const carriers = this.getAliveUnitsByIds(unitIds).filter(
      (u) => u.team === dropoff.team && UNITS[u.kind].canGather && u.carryAmount > 0 && u.carryKind !== null,
    );
    for (const u of carriers) {
      if (!BUILDINGS[dropoff.kind].dropoffKinds.includes(u.carryKind!)) continue;
      this.cancelPendingAttack(u);
      u.gatherTool = null;
      u.order = {
        kind: 'return_resource',
        targetId: dropoff.id,
        targetPos: { x: dropoff.x, z: dropoff.z },
      };
      u.waypoints = this.findUnitPath(u, dropoff.x, dropoff.z);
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
    this.nav.rebuildObstacles(this.buildings, this.resources);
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
          this.nav.rebuildObstacles(this.buildings, this.resources);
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

  public issueGarrison(unitIds: number[], buildingId: number): void {
    const bldg = this.buildings.find((b) => b.id === buildingId && b.hp > 0 && b.isConstructed);
    if (!bldg) return;
    const cap = BUILDINGS[bldg.kind].garrisonCap;
    if (cap <= 0) return;

    const units = this.getAliveUnitsByIds(unitIds).filter((u) => u.team === bldg.team && u.kind !== 'ozutsu');
    for (const u of units) {
      this.cancelPendingAttack(u);
      u.gatherTool = null;
      u.order = {
        kind: 'garrison',
        targetId: bldg.id,
        targetPos: { x: bldg.x, z: bldg.z },
      };
      u.waypoints = this.findUnitPath(u, bldg.x, bldg.z);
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
    const uStats = UNITS[unitKind];
    if (uStats.civOnly && uStats.civOnly !== player.civ) return false;
    if (uStats.isAltarHero && this.hasActiveOrQueuedAltarHero(bldg.team)) return false;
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
    this.accumulator += clampedDt;

    let substeps = 0;
    while (this.accumulator + 1e-6 >= FIXED_TIMESTEP && substeps < 12) {
      this.stepFixed(FIXED_TIMESTEP);
      this.accumulator = Math.max(0, this.accumulator - FIXED_TIMESTEP);
      substeps++;
    }
  }

  private stepFixed(dt: number): void {
    this.tick++;
    this.elapsedSeconds += dt;

    if (this.navDirty) {
      this.nav.rebuildObstacles(this.buildings, this.resources);
      this.navDirty = false;
    }

    // 1. Update Strategic AI
    if (this.aiEnabled) {
      this.ai.update(dt, this);
    }

    // 2. Update Spirit regeneration, Brush cooldowns & active buffs
    this.updateSpiritAndBuffs(dt);

    // 3. Update Buildings (production queues, defensive fire, garrison & Shrine healing)
    this.updateBuildings(dt);

    // 4. Update Units (movement, gathering, building, combat, Sohei heal, death timers)
    this.updateUnits(dt);

    // 5. Update Wildlife (Nara Deer, Kitsune Foxes, Sacred White Wolf Amaterasu blessing)
    this.updateAnimals(dt);
    this.updateTreasures();

    // 6. Update Projectiles & Hero Lava Fissures
    this.updateProjectiles(dt);
    this.updateLavaFissures(dt);

    // 7. Update Falling Trees & Cleanup Destroyed Entities
    this.updateResourcesAndCleanup(dt);

    // 8. Recompute Population & Check Victory/Defeat
    this.recomputePopulation(0);
    this.recomputePopulation(1);
    this.checkVictoryConditions();

    // 9. Update Fog of War (0.25s cadence internally)
    this.fog.update(dt, this.units, this.buildings);
  }

  private updateSpiritAndBuffs(dt: number): void {
    for (const team of [0, 1] as const) {
      const player = this.players[team];
      if (player.defeated) continue;

      player.brushCooldowns.bloom = Math.max(0, player.brushCooldowns.bloom - dt);
      player.brushCooldowns.thunder = Math.max(0, player.brushCooldowns.thunder - dt);
      player.brushCooldowns.gale = Math.max(0, player.brushCooldowns.gale - dt);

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
        if (u.team === team && u.kind === 'sohei' && u.hp > 0) {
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
      if (b.hp <= 0 || !b.isConstructed) continue;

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
        for (let j = 0; j < this.units.length; j++) {
          const u = this.units[j]!;
          if (u.team !== b.team || u.hp <= 0 || u.hp >= u.maxHp || u.garrisonedInId !== null) continue;
          const dx = u.x - b.x;
          const dz = u.z - b.z;
          if (dx * dx + dz * dz <= rSq) {
            u.hp = Math.min(u.maxHp, u.hp + healAmount);
            healedAny = true;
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
      if (stats.attack > 0) {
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
          const garrisonExtra = Math.min(
            4,
            Math.floor(b.garrisonedUnitIds.length / 2) + (b.garrisonedUnitIds.length > 0 ? 1 : 0)
          );
          const castleBonusArrows =
            b.kind === 'castle' && hasCastleArchers ? (TECHS.castle_archers.effects.castleExtraArrows ?? 2) : 0;
          const arrowCount = stats.arrowCount + garrisonExtra + castleBonusArrows + towerExtra + tcExtra;

          const enemyTeam: TeamId = b.team === 0 ? 1 : 0;
          const target = this.findNearestEnemyUnitInRange(b.x, b.z, enemyTeam, effRange, effMinRange);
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

    if (bldg.rallyPoint) {
      this.issueMove([spawned.id], bldg.rallyPoint.x, bldg.rallyPoint.z, false);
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
      if (u.kind === 'cavalry' && effects.cavalryHpBonus) deltaHp += effects.cavalryHpBonus;
      if (u.kind === 'ashigaru' && effects.ashigaruHpBonus) deltaHp += effects.ashigaruHpBonus;
      if (u.kind === 'samurai' && effects.samuraiHpBonus) deltaHp += effects.samuraiHpBonus;
      if (u.kind === 'sohei' && effects.soheiHpBonus) deltaHp += effects.soheiHpBonus;
      if (u.kind === 'daimyo' && effects.daimyoHpBonus) deltaHp += effects.daimyoHpBonus;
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
    if (effects.farmFoodBonus) {
      for (const b of this.buildings) {
        if (b.team === bldg.team && b.kind === 'farm' && b.hp > 0) {
          b.foodRemaining = (b.foodRemaining ?? 0) + effects.farmFoodBonus;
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
      }

      // Temporary summoned warriors (e.g. Terracotta Horde) crumble cleanly after lifetime expires
      if (u.summonTimer !== undefined && u.hp > 0) {
        u.summonTimer -= dt;
        if (u.summonTimer <= 0) {
          u.hp = 0;
          u.deathTimer = Math.max(u.deathTimer, DEATH_DESPAWN_SECONDS - 0.65);
        }
      }

      if (u.hp <= 0) {
        this.cancelPendingAttack(u);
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

      if (u.garrisonedInId !== null) {
        continue;
      }

      // Tick yokai status timers: slow, spirit-fire burn DoT, and full stun / Kappa devour grapple
      if (u.slowTimer && u.slowTimer > 0) {
        u.slowTimer = Math.max(0, u.slowTimer - dt);
      }
      if (u.burnTimer && u.burnTimer > 0) {
        u.burnTimer = Math.max(0, u.burnTimer - dt);
        u.burnTickTimer = (u.burnTickTimer ?? 0.65) - dt;
        if (u.burnTickTimer <= 0) {
          u.burnTickTimer = 0.7;
          const oppTeam: TeamId = u.team === 0 ? 1 : 0;
          this.applyDamageToUnit(u, 5, 'spirit', oppTeam);
          if (u.hp <= 0) {
            continue;
          }
        }
      }
      if (u.stunTimer && u.stunTimer > 0) {
        u.stunTimer = Math.max(0, u.stunTimer - dt);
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
        const rSq = stats.healRadius * stats.healRadius;
        let healedAny = false;
        for (let j = 0; j < this.units.length; j++) {
          const ally = this.units[j]!;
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
        const enemyTeam: TeamId = u.team === 0 ? 1 : 0;
        let dashTarget: UnitEntity | null = null;
        if (u.order.kind === 'attack_unit' && u.order.targetId !== undefined) {
          dashTarget =
            this.units.find(
              (t) => t.id === u.order.targetId && t.team === enemyTeam && t.hp > 0 && t.garrisonedInId === null
            ) ?? null;
        } else if (u.order.kind === 'attack_move' || u.order.kind === 'patrol' || u.order.kind === 'idle') {
          dashTarget = this.findNearestEnemyUnitInRange(u.x, u.z, enemyTeam, 7.5, 0);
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
        const enemyTeam: TeamId = u.team === 0 ? 1 : 0;
        const inCombat =
          u.order.kind === 'attack_unit' ||
          u.order.kind === 'attack_building' ||
          u.pendingAttackTimer !== undefined ||
          this.findNearestEnemyUnitInRange(u.x, u.z, enemyTeam, 9.0, 0) !== null;
        if (inCombat) {
          u.warCryCooldown = 6.5;
          const auraSq = 10.0 * 10.0;
          for (let j = 0; j < this.units.length; j++) {
            const ally = this.units[j]!;
            if (ally.team !== u.team || ally.hp <= 0 || ally.garrisonedInId !== null) continue;
            const dx = ally.x - u.x;
            const dz = ally.z - u.z;
            if (dx * dx + dz * dz <= auraSq) {
              ally.buffTimer = Math.max(ally.buffTimer ?? 0, 3.2);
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

      u.attackCooldown = Math.max(0, u.attackCooldown - dt);

      if (u.pendingAttackTimer !== undefined) {
        u.pendingAttackTimer -= dt;
        if (u.pendingAttackTimer <= 0) {
          u.pendingAttackTimer = undefined;
          this.resolvePendingUnitAttack(u);
        }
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
  }

  private tickUnitIdle(u: UnitEntity, dt: number): void {
    u.vx = 0;
    u.vz = 0;
    u.gatherTool = null;
    u.animState = 'Idle';
    if ((u.kind === 'cavalry' || u.kind === 'takeda_akazonae') && ((u.chargeTimer ?? 0) > 0 || u.isCharged)) {
      u.chargeTimer = Math.max(0, (u.chargeTimer ?? 0) - dt * 2.5);
      const req = u.kind === 'takeda_akazonae' ? 0.75 : 1.45;
      if (u.chargeTimer < req) {
        u.isCharged = false;
      }
    }

    const stats = UNITS[u.kind];
    if (u.kind === 'villager' && u.stance !== 'aggressive') {
      return;
    }

    const aggroRange =
      u.stance === 'stand_ground'
        ? this.getEffectiveUnitRange(u)
        : u.stance === 'defensive'
          ? Math.max(7.5, this.getEffectiveUnitRange(u) + 2.5)
          : Math.max(stats.los * 0.75, this.getEffectiveUnitRange(u) + 4.5);

    const enemyTeam: TeamId = u.team === 0 ? 1 : 0;
    const targetUnit = this.findNearestEnemyUnitInRange(u.x, u.z, enemyTeam, aggroRange, 0);
    if (targetUnit) {
      if (u.stance === 'stand_ground') {
        this.performUnitAttackOnUnit(u, targetUnit);
      } else {
        u.order = {
          kind: 'attack_unit',
          targetId: targetUnit.id,
          targetPos: { x: targetUnit.x, z: targetUnit.z },
        };
        u.waypoints = this.findUnitPath(u, targetUnit.x, targetUnit.z);
      }
      return;
    }

    if (u.stance === 'aggressive') {
      const targetBldg = this.findNearestEnemyBuildingInRange(u.x, u.z, enemyTeam, aggroRange);
      if (targetBldg) {
        u.order = {
          kind: 'attack_building',
          targetId: targetBldg.id,
          targetPos: { x: targetBldg.x, z: targetBldg.z },
        };
        u.waypoints = this.findUnitPath(u, targetBldg.x, targetBldg.z);
        return;
      }
    }

    // Organic idle life: subtle facing adjustment toward nearby threats
    const threatScan = Math.max(stats.los + 4, 22);
    const nearThreat = this.findNearestEnemyUnitInRange(u.x, u.z, enemyTeam, threatScan, 0);
    if (nearThreat) {
      const targetRot = Math.atan2(nearThreat.x - u.x, nearThreat.z - u.z);
      u.rotation = lerpAngle(u.rotation, targetRot, Math.min(1, dt * 2.5));
    } else if (u.kind !== 'villager' && this.rng() < 0.008) {
      u.rotation += (this.rng() - 0.5) * 0.65;
    }
  }

  private tickUnitMove(u: UnitEntity, dt: number, attackMove: boolean): void {
    if (attackMove && u.kind !== 'villager') {
      const enemyTeam: TeamId = u.team === 0 ? 1 : 0;
      const scanRange = Math.max(UNITS[u.kind].los * 0.75, this.getEffectiveUnitRange(u) + 4);
      const enemy = this.findNearestEnemyUnitInRange(u.x, u.z, enemyTeam, scanRange, 0);
      if (enemy) {
        const dist = Math.hypot(enemy.x - u.x, enemy.z - u.z);
        if (dist <= this.getEffectiveUnitRange(u) + enemy.radius + u.radius) {
          this.performUnitAttackOnUnit(u, enemy);
          return;
        }
        if (dist < scanRange) {
          this.moveUnitTowardPoint(u, enemy.x, enemy.z, dt, true);
          return;
        }
      }
      const enemyBldg = this.findNearestEnemyBuildingInRange(u.x, u.z, enemyTeam, scanRange);
      if (enemyBldg) {
        const dist = Math.hypot(enemyBldg.x - u.x, enemyBldg.z - u.z);
        if (dist <= this.getEffectiveUnitRange(u) + enemyBldg.radius + u.radius) {
          this.performUnitAttackOnBuilding(u, enemyBldg);
          return;
        }
        this.moveUnitTowardPoint(u, enemyBldg.x, enemyBldg.z, dt, true);
        return;
      }
    }

    const done = this.followWaypoints(u, dt, attackMove);
    if (done) {
      u.order = { kind: 'idle' };
      u.vx = 0;
      u.vz = 0;
      u.chargeTimer = 0;
      u.isCharged = false;
      u.gatherTool = null;
      u.animState = 'Idle';
    }
  }

  private tickUnitPatrol(u: UnitEntity, dt: number): void {
    if (u.kind !== 'villager') {
      const enemyTeam: TeamId = u.team === 0 ? 1 : 0;
      const scanRange = Math.max(10, this.getEffectiveUnitRange(u) + 3);
      const enemy = this.findNearestEnemyUnitInRange(u.x, u.z, enemyTeam, scanRange, 0);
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

    // Rice Paddy (Farm)
    const farm = this.buildings.find((b) => b.id === targetId && b.kind === 'farm');
    if (farm) {
      if (farm.hp <= 0 || (farm.foodRemaining ?? 0) <= 0) {
        if (u.carryAmount > 0) {
          this.switchToReturnResource(u);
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
      const harvested = Math.min(rate * dt, cap - u.carryAmount, farm.foodRemaining ?? 0);
      u.carryAmount += harvested;
      farm.foodRemaining = Math.max(0, (farm.foodRemaining ?? 0) - harvested);

      if (u.carryAmount >= cap - 1e-4 || (farm.foodRemaining ?? 0) <= 0) {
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
      } else {
        const kind = u.carryKind ?? 'wood';
        const nextNode = this.findNearestResourceNode(
          u.x,
          u.z,
          (r) => r.resourceKind === kind && Math.hypot(r.x - u.x, r.z - u.z) < 24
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
    const kind = u.carryKind ?? 'wood';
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

    const fallbackNode = this.findNearestResourceNode(
      u.x,
      u.z,
      (r) => r.resourceKind === kind && Math.hypot(r.x - u.x, r.z - u.z) < 26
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
      u.order = { kind: 'idle' };
      u.animState = 'Idle';
      return;
    }

    if (bldg.isConstructed && bldg.hp >= bldg.maxHp) {
      u.gatherTool = null;
      u.order = { kind: 'idle' };
      u.animState = 'Idle';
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
        player.stats.buildingsBuilt++;
        this.recomputePopulation(bldg.team);
        this.events.push({
          type: 'building_complete',
          team: bldg.team,
          pos: { x: bldg.x, y: bldg.y, z: bldg.z },
          entityId: bldg.id,
          detail: bldg.kind,
        });

        if (bldg.kind === 'farm') {
          this.issueGatherFarm([u.id], bldg.id);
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
        } else if (stats.dropoffKinds.length > 0) {
          const nearRes = this.findNearestResourceNode(
            bldg.x,
            bldg.z,
            (r) => stats.dropoffKinds.includes(r.resourceKind) && Math.hypot(r.x - bldg.x, r.z - bldg.z) < 22
          );
          if (nearRes) {
            this.issueGather([u.id], nearRes.id);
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
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
      }
    }
  }

  private tickUnitAttackUnit(u: UnitEntity, dt: number): void {
    const target = this.units.find(
      (t) => t.id === u.order.targetId && t.hp > 0 && t.garrisonedInId === null && (t.stealthTimer ?? 0) <= 0
    );
    if (!target) {
      this.cancelPendingAttack(u);
      u.order = { kind: 'idle' };
      u.animState = 'Idle';
      return;
    }

    const effRange = this.getEffectiveUnitRange(u) + target.radius + u.radius;
    const minRange = UNITS[u.kind].minRange;
    const dist = Math.hypot(target.x - u.x, target.z - u.z);

    if (dist > effRange) {
      if (u.stance === 'stand_ground') {
        this.cancelPendingAttack(u);
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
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

    this.performUnitAttackOnUnit(u, target);
  }

  private tickUnitAttackBuilding(u: UnitEntity, dt: number): void {
    const target = this.buildings.find((b) => b.id === u.order.targetId && b.hp > 0);
    if (!target) {
      this.cancelPendingAttack(u);
      u.order = { kind: 'idle' };
      u.animState = 'Idle';
      return;
    }

    const effRange = this.getEffectiveUnitRange(u) + target.radius + u.radius;
    const minRange = UNITS[u.kind].minRange;
    const dist = Math.hypot(target.x - u.x, target.z - u.z);

    if (dist > effRange) {
      if (u.stance === 'stand_ground') {
        this.cancelPendingAttack(u);
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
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
      u.order = { kind: 'idle' };
      u.animState = 'Idle';
      return;
    }

    if (animal.dead) {
      this.cancelPendingAttack(u);
      if (UNITS[u.kind].canGather && animal.foodRemaining > 0) {
        u.order.kind = 'gather';
        u.lastGatherNodeId = animal.id;
      } else {
        u.order = { kind: 'idle' };
        u.animState = 'Idle';
      }
      return;
    }

    const effRange = this.getEffectiveUnitRange(u) + animal.radius + u.radius + 0.4;
    const dist = Math.hypot(animal.x - u.x, animal.z - u.z);
    if (dist > effRange) {
      this.moveUnitTowardPoint(u, animal.x, animal.z, dt, true);
      return;
    }

    const stats = UNITS[u.kind];
    const rate = this.getEffectiveAttackRate(u);
    u.vx = 0;
    u.vz = 0;
    u.gatherTool = u.kind === 'villager' ? 'knife' : null;
    u.rotation = Math.atan2(animal.x - u.x, animal.z - u.z);

    if (u.attackCooldown <= 0) {
      u.attackSeq++;
      u.animState = !stats.projectileKind && u.attackSeq % 2 === 0 ? 'Attack2' : 'Attack';
      u.attackCooldown = rate;
      u.pendingAttackTimer = rate * (stats.hitTiming ?? 0.35);
      u.pendingAttackTargetId = animal.id;
      u.pendingAttackTargetType = 'animal';
    } else {
      u.animState = !stats.projectileKind && u.attackSeq > 0 && u.attackSeq % 2 === 0 ? 'Attack2' : 'Attack';
    }
  }

  private tickUnitGarrison(u: UnitEntity, dt: number): void {
    const bldg = this.buildings.find((b) => b.id === u.order.targetId && b.hp > 0 && b.isConstructed);
    if (!bldg) {
      u.order = { kind: 'idle' };
      u.animState = 'Idle';
      return;
    }

    const cap = BUILDINGS[bldg.kind].garrisonCap;
    if (bldg.garrisonedUnitIds.length >= cap) {
      u.order = { kind: 'idle' };
      u.animState = 'Idle';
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
    u.order = { kind: 'idle' };
    u.waypoints = [];
    u.animState = 'Idle';
    bldg.garrisonedUnitIds.push(u.id);
  }

  private getEffectiveAttackRate(u: UnitEntity): number {
    const base = UNITS[u.kind].attackRate;
    return u.buffTimer && u.buffTimer > 0 ? base / 1.3 : base;
  }

  private performUnitAttackOnUnit(u: UnitEntity, target: UnitEntity): void {
    const stats = UNITS[u.kind];
    const rate = this.getEffectiveAttackRate(u);
    u.vx = 0;
    u.vz = 0;
    u.gatherTool = null;
    u.rotation = Math.atan2(target.x - u.x, target.z - u.z);

    if (u.attackCooldown <= 0) {
      u.attackSeq++;
      u.animState = !stats.projectileKind && u.attackSeq % 2 === 0 ? 'Attack2' : 'Attack';
      u.attackCooldown = rate;
      u.pendingAttackTimer = rate * (stats.hitTiming ?? 0.35);
      u.pendingAttackTargetId = target.id;
      u.pendingAttackTargetType = 'unit';
    } else {
      u.animState = !stats.projectileKind && u.attackSeq > 0 && u.attackSeq % 2 === 0 ? 'Attack2' : 'Attack';
    }
  }

  private performUnitAttackOnBuilding(u: UnitEntity, target: BuildingEntity): void {
    const stats = UNITS[u.kind];
    const rate = this.getEffectiveAttackRate(u);
    u.vx = 0;
    u.vz = 0;
    u.gatherTool = null;
    u.rotation = Math.atan2(target.x - u.x, target.z - u.z);

    if (u.attackCooldown <= 0) {
      u.attackSeq++;
      u.animState = !stats.projectileKind && u.attackSeq % 2 === 0 ? 'Attack2' : 'Attack';
      u.attackCooldown = rate;
      u.pendingAttackTimer = rate * (stats.hitTiming ?? 0.35);
      u.pendingAttackTargetId = target.id;
      u.pendingAttackTargetType = 'building';
    } else {
      u.animState = !stats.projectileKind && u.attackSeq > 0 && u.attackSeq % 2 === 0 ? 'Attack2' : 'Attack';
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
      case 'arrow':
      case 'spirit_bolt':
      default:
        return 'arrow_fired';
    }
  }

  private getProjectileArcHeight(kind: ProjectileKind, isBuildingTarget: boolean): number {
    if (kind === 'boulder') return isBuildingTarget ? 8.5 : 7.5;
    if (kind === 'arrow') return isBuildingTarget ? 2.0 : 1.8;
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
      const { damage } = this.computeUnitAttackOutput(u, null);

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
        const projDamage = isFlaming ? damage + 2 : damage;
        const projBonusVsBldg = isFlaming ? bonusVsBuilding + 5 : bonusVsBuilding;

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
            effectBurn: u.kind === 'iga_jonin' ? 2.6 : undefined,
          });
        }
        this.events.push({
          type: isFlaming ? 'fire_arrow_fired' : this.getProjectileFireEventType(stats.projectileKind),
          team: u.team,
          pos: { x: u.x, y: startY, z: u.z },
          entityId: u.id,
        });
      } else if ((u.kind === 'cavalry' || u.kind === 'takeda_akazonae') && u.isCharged) {
        u.isCharged = false;
        u.chargeTimer = 0;
        const isAkazonae = u.kind === 'takeda_akazonae';
        if (target.kind === 'ashigaru' && !isAkazonae) {
          // Spear Wall Brace! Halts standard cavalry momentum and impales the rider
          this.applyDamageToUnit(target, damage + 4, stats.damageType, u.team, 0.25);
          this.applyKnockback(target, u.x, u.z, 1.5);
          this.applyDamageToUnit(u, 11, 'melee', target.team, 0.28);
          this.applyKnockback(u, target.x, target.z, 2.5);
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
          for (let j = 0; j < this.units.length; j++) {
            const other = this.units[j]!;
            if (other.team === u.team || other.id === target.id || other.hp <= 0 || other.garrisonedInId !== null) {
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
          for (let j = 0; j < this.units.length; j++) {
            const other = this.units[j]!;
            if (other.team === u.team || other.id === target.id || other.hp <= 0 || other.garrisonedInId !== null) {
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
            for (let j = 0; j < this.units.length; j++) {
              const other = this.units[j]!;
              if (other.team === u.team || other.id === target.id || other.hp <= 0 || other.garrisonedInId !== null) {
                continue;
              }
              const d = Math.hypot(other.x - target.x, other.z - target.z);
              if (d <= 2.1) {
                cleaveTargets.push({ unit: other, dist: d });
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
        const projDamage = isFlaming ? damage + 2 : damage;
        const projBonusVsBldg = isFlaming ? bonusVsBuilding + 5 : bonusVsBuilding;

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
        if (u.kind === 'cavalry') {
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

    const sep = computeSeparationVelocity(u, this.units, 2.2 * separationWeight);
    const travelDirX = ndx / ndist;
    const travelDirZ = ndz / ndist;
    let vx = travelDirX * speed + sep.x;
    let vz = travelDirZ * speed + sep.z;

    const totalSpeed = Math.hypot(vx, vz);
    if (totalSpeed > speed * 1.15) {
      const scale = (speed * 1.15) / totalSpeed;
      vx *= scale;
      vz *= scale;
    }

    const candX = clamp(u.x + vx * dt, -MAP_HALF + 2, MAP_HALF - 2);
    const candZ = clamp(u.z + vz * dt, -MAP_HALF + 2, MAP_HALF - 2);

    if (this.nav.isWorldWalkable(candX, candZ)) {
      u.x = candX;
      u.z = candZ;
    } else if (this.nav.isWorldWalkable(candX, u.z)) {
      u.x = candX;
      vz = 0;
    } else if (this.nav.isWorldWalkable(u.x, candZ)) {
      u.z = candZ;
      vx = 0;
    } else {
      const goal = u.waypoints[u.waypoints.length - 1]!;
      u.waypoints = this.findUnitPath(u, goal.x, goal.z);
    }

    u.vx = vx;
    u.vz = vz;

    // Smooth movement facing: primary travel direction + minimal 15% separation to avoid jitter
    const faceX = travelDirX * speed + sep.x * 0.15;
    const faceZ = travelDirZ * speed + sep.z * 0.15;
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

    u.animState =
      u.order.kind === 'return_resource' && u.carryAmount > 0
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
              const oppTeam: TeamId = victim.team === 0 ? 1 : 0;
              this.applyDamageToUnit(victim, 11, 'melee', oppTeam);
              // Devour lifesteal: Kappa heals while gnawing on victim
              a.hp = Math.min(a.maxHp, a.hp + 9);
              this.events.push({
                type: 'yokai_kappa_bite',
                team: oppTeam,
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
                (u) => u.id === a.targetUnitId && u.hp > 0 && u.garrisonedInId === null && (u.stealthTimer ?? 0) <= 0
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
            if (u.hp <= 0 || u.garrisonedInId !== null || (u.stealthTimer ?? 0) > 0) continue;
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
          const oppTeam: TeamId = target.team === 0 ? 1 : 0;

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
              team: oppTeam,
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
              team: oppTeam,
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
              team: oppTeam,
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
              team: oppTeam,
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
                    team: oppTeam,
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
                    team: oppTeam,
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
                      team: oppTeam,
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
                    team: oppTeam,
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
                    team: oppTeam,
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
                    team: oppTeam,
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
                    if (other.id === target.id || other.hp <= 0 || other.garrisonedInId !== null) continue;
                    if (Math.hypot(other.x - target.x, other.z - target.z) <= 5.5) {
                      volleyTargets.push(other);
                    }
                  }
                  const curves = [0, -2.35, 2.35];
                  for (let oi = 0; oi < 3; oi++) {
                    const tUnit = volleyTargets[oi % volleyTargets.length]!;
                    this.spawnProjectile({
                      kind: 'kitsune_foxfire',
                      team: oppTeam,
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
                    team: oppTeam,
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
                    team: oppTeam,
                    pos: { x: target.x, y: target.y + 0.9, z: target.z },
                    entityId: target.id,
                    detail: 'grab',
                  });
                } else {
                  a.attackCooldown = 1.1;
                  this.applyDamageToUnit(target, dmg, 'melee', oppTeam);
                  target.slowTimer = Math.max(target.slowTimer ?? 0, 1.4);
                  this.events.push({
                    type: 'melee_hit',
                    team: oppTeam,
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

                this.applyDamageToUnit(target, mainDmg, 'melee', oppTeam);
                this.applyKnockback(target, a.x, a.z, kbForce);
                if (isQuake) {
                  target.stunTimer = Math.max(target.stunTimer ?? 0, 1.35);
                }

                for (let k = 0; k < this.units.length; k++) {
                  const other = this.units[k]!;
                  if (other.id === target.id || other.hp <= 0 || other.garrisonedInId !== null) continue;
                  if (Math.hypot(other.x - target.x, other.z - target.z) <= splashRad) {
                    this.applyDamageToUnit(other, Math.round(dmg * splashMult), 'melee', oppTeam);
                    this.applyKnockback(other, a.x, a.z, kbForce * 0.72);
                    if (isQuake) {
                      other.stunTimer = Math.max(other.stunTimer ?? 0, 1.35);
                    }
                  }
                }
                this.events.push({
                  type: isQuake ? 'yokai_oni_slam' : 'melee_hit',
                  team: oppTeam,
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
    animal.hp -= damage;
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
    } else if ((animal.kind === 'deer' || animal.kind === 'fox') && animal.hp > 0 && attacker) {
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
      const enemyTeam: TeamId = p.team === 0 ? 1 : 0;
      const isNeutralYokai = p.sourceAnimalId !== undefined;
      for (const u of this.units) {
        if ((!isNeutralYokai && u.team !== enemyTeam) || u.hp <= 0 || u.garrisonedInId !== null) continue;
        const d = Math.hypot(u.x - p.targetPos.x, u.z - p.targetPos.z);
        if (d <= p.splashRadius + u.radius) {
          const falloff = 1 - (d / (p.splashRadius + u.radius)) * 0.45;
          this.applyDamageToUnit(u, Math.round(p.damage * falloff), p.damageType, p.team);
          if (p.kind === 'boulder') {
            this.applyKnockback(u, p.targetPos.x, p.targetPos.z, 7.8 * falloff);
          } else {
            this.applyProjectileStatusEffects(p, u, falloff);
          }
        }
      }
      if (!isNeutralYokai || p.bonusVsBuilding > 0) {
        for (const b of this.buildings) {
          if (b.team !== enemyTeam || b.hp <= 0) continue;
          const d = Math.hypot(b.x - p.targetPos.x, b.z - p.targetPos.z);
          if (d <= p.splashRadius + b.radius) {
            this.applyDamageToBuilding(b, p.damage + p.bonusVsBuilding, p.damageType, p.team);
          }
        }
      }
      return;
    }

    if (p.targetType === 'unit' && p.targetId !== null) {
      const target = this.units.find((u) => u.id === p.targetId && u.hp > 0);
      if (target) {
        this.applyDamageToUnit(target, p.damage, p.damageType, p.team);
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
      if (kind === 'cavalry' && ef.cavalryHpBonus) bonus += ef.cavalryHpBonus;
      if (kind === 'ashigaru' && ef.ashigaruHpBonus) bonus += ef.ashigaruHpBonus;
      if (kind === 'samurai' && ef.samuraiHpBonus) bonus += ef.samuraiHpBonus;
      if (kind === 'sohei' && ef.soheiHpBonus) bonus += ef.soheiHpBonus;
      if (kind === 'daimyo' && ef.daimyoHpBonus) bonus += ef.daimyoHpBonus;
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
    const player = this.players[team];
    let amount = BUILDINGS.farm.farmFoodAmount ?? 260;
    for (const tid of player.researchedTechs) {
      amount += TECHS[tid]?.effects.farmFoodBonus ?? 0;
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
      if (u.kind === 'cavalry' && ef.cavalryMoveMultiplier) speed *= ef.cavalryMoveMultiplier;
      if ((u.kind === 'samurai' || u.kind === 'cavalry' || u.kind === 'daimyo') && ef.bushidoMoveMultiplier) {
        speed *= ef.bushidoMoveMultiplier;
      }
      if (u.kind === 'shinobi' && ef.shinobiMoveMultiplier) speed *= ef.shinobiMoveMultiplier;
      if (u.kind === 'ozutsu' && ef.siegeMoveMultiplier) speed *= ef.siegeMoveMultiplier;
      if (u.kind !== 'villager' && ef.allCombatMoveMultiplier) speed *= ef.allCombatMoveMultiplier;
    }
    if (u.buffTimer && u.buffTimer > 0) {
      speed *= 1.3;
    }
    if (u.stealthTimer && u.stealthTimer > 0) {
      speed *= 1.22;
    }
    if (u.slowTimer && u.slowTimer > 0) {
      speed *= 0.55;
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
        const apx = u.x - f.startX;
        const apz = u.z - f.startZ;
        const t = clamp((apx * abx + apz * abz) / abLenSq, 0, 1);
        const cx = f.startX + abx * t;
        const cz = f.startZ + abz * t;
        const dist = Math.hypot(u.x - cx, u.z - cz);
        if (dist <= halfW + u.radius) {
          this.applyDamageToUnit(u, tickDmg, 'spirit', f.team, 0.24);
          u.burnTimer = Math.max(u.burnTimer ?? 0, 4.0);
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
      if (u.kind === 'shinobi' && ef.shinobiRangeBonus) range += ef.shinobiRangeBonus;
      if (stats.armorClasses.includes('gunpowder') && ef.gunpowderRangeBonus) range += ef.gunpowderRangeBonus;
      if (u.kind === 'ozutsu' && ef.siegeRangeBonus) range += ef.siegeRangeBonus;
    }

    return range;
  }

  private hasDaimyoAura(unit: UnitEntity): boolean {
    const auraRadius = UNITS.daimyo.auraRadius ?? 10;
    const rSq = auraRadius * auraRadius;
    for (let i = 0; i < this.units.length; i++) {
      const d = this.units[i]!;
      if (d.team !== unit.team || d.kind !== 'daimyo' || d.hp <= 0 || d.garrisonedInId !== null) continue;
      if (d.id === unit.id) continue;
      const dx = d.x - unit.x;
      const dz = d.z - unit.z;
      if (dx * dx + dz * dz <= rSq) return true;
    }
    return false;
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
      // Dota 2 Primary Fire Attribute damage scaling (+5 dmg per level!)
      atk += (attacker.heroLevel - 1) * 5;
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
      if (attacker.kind === 'sohei' && ef.soheiAttackBonus) atk += ef.soheiAttackBonus;
      if (attacker.kind === 'cavalry' && ef.cavalryAttackBonus) atk += ef.cavalryAttackBonus;
      if ((attacker.kind === 'samurai' || attacker.kind === 'cavalry' || attacker.kind === 'daimyo') && ef.bushidoAttackBonus) {
        atk += ef.bushidoAttackBonus;
      }
      if (attacker.kind === 'yumi') {
        if (ef.rangedAttackBonus) atk += ef.rangedAttackBonus;
        if (ef.rangedBuildingBonus) bonusVsBuilding += ef.rangedBuildingBonus;
      }
      if (attacker.kind === 'shinobi' && ef.shinobiAttackBonus) atk += ef.shinobiAttackBonus;
      if (stats.armorClasses.includes('gunpowder') && ef.gunpowderAttackBonus) atk += ef.gunpowderAttackBonus;
      if (attacker.kind === 'ozutsu' && ef.siegeAttackBonus) atk += ef.siegeAttackBonus;
    }

    if (this.hasDaimyoAura(attacker)) {
      atk = Math.round(atk * 1.2);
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

    return {
      damage: atk + bonus,
      bonusVsBuilding,
    };
  }

  private applyDamageToUnit(
    target: UnitEntity,
    rawDamage: number,
    damageType: DamageType,
    attackerTeam: TeamId,
    flashDuration = 0.22
  ): void {
    if (target.hp <= 0) return;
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
      if (target.kind === 'cavalry' && ef.cavalryArmorBonus) {
        meleeArmor += ef.cavalryArmorBonus[0];
        pierceArmor += ef.cavalryArmorBonus[1];
      }
      if (target.kind !== 'villager' && ef.allCombatArmorBonus) {
        meleeArmor += ef.allCombatArmorBonus[0];
        pierceArmor += ef.allCombatArmorBonus[1];
      }
    }

    // Tokugawa Hatamoto protective aura: nearby allies take 20% reduced damage!
    let hatamotoMitigation = 1.0;
    const hatamotoRadSq = 6.0 * 6.0;
    for (let hi = 0; hi < this.units.length; hi++) {
      const h = this.units[hi]!;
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

    this.maybeEmitUnderAttack(target.team, target.x, target.y, target.z, target.id);

    if (target.hp <= 0) {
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
      if (stats.isAltarHero) {
        targetPlayer.heroSavedKind = target.kind;
        targetPlayer.heroSavedLevel = target.heroLevel ?? 1;
        targetPlayer.heroSavedXp = target.heroXp ?? 0;
      }
      targetPlayer.stats.unitsLost++;
      if (attackerTeam !== target.team) {
        const atkPlayer = this.players[attackerTeam];
        atkPlayer.stats.enemiesKilled++;
        const atkMods = CIVS[atkPlayer.civ].modifiers;
        if (atkMods.killGoldBounty > 0) {
          atkPlayer.resources.gold += atkMods.killGoldBounty;
        }
        if (atkMods.killSpiritBonus > 0) {
          atkPlayer.spirit = Math.min(atkPlayer.maxSpirit, atkPlayer.spirit + atkMods.killSpiritBonus);
        }
        const xpReward = stats.isAltarHero ? 120 : target.kind === 'daimyo' || target.kind === 'ozutsu' ? 75 : 35;
        this.grantHeroXpNear(attackerTeam, target.x, target.z, xpReward);
      }
      this.events.push({
        type: 'unit_died',
        team: target.team,
        pos: { x: target.x, y: target.y, z: target.z },
        entityId: target.id,
      });
    }
  }

  private applyKnockback(target: UnitEntity, fromX: number, fromZ: number, impulse: number): void {
    if (target.hp <= 0 || target.garrisonedInId !== null) return;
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

    this.maybeEmitUnderAttack(target.team, target.x, target.y, target.z, target.id);

    if (target.hp <= 0) {
      target.hp = 0;
      target.selected = false;
      if (attackerTeam !== target.team) {
        this.players[attackerTeam].stats.buildingsRazed++;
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
    if (unit.team === 1) {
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
      if (u.team === team && u.hp > 0) {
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
    if (this.mode === 'training' || this.tick < 20 || this.winner !== null) return;
    for (const team of [0, 1] as const) {
      const hasAliveBuilding = this.buildings.some((b) => b.team === team && b.hp > 0);
      const hasAliveUnit = this.units.some((u) => u.team === team && u.hp > 0);
      if (!hasAliveBuilding && !hasAliveUnit) {
        this.players[team].defeated = true;
        this.winner = team === 0 ? 1 : 0;
        break;
      }
    }
  }

  private computeFormationOffsets(count: number, formation: FormationKind): Vec2[] {
    if (count <= 1) return [{ x: 0, z: 0 }];
    const spacing = formation === 'staggered' ? 2.4 : 1.7;
    const cols = formation === 'box' ? Math.ceil(Math.sqrt(count)) : Math.min(count, 6);
    const rows = Math.ceil(count / cols);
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

  private findNearestEnemyUnitInRange(
    x: number,
    z: number,
    enemyTeam: TeamId,
    maxRange: number,
    minRange: number
  ): UnitEntity | null {
    let best: UnitEntity | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i]!;
      if (u.team !== enemyTeam || u.hp <= 0 || u.garrisonedInId !== null || (u.stealthTimer ?? 0) > 0) continue;
      const d = Math.hypot(u.x - x, u.z - z);
      if (d <= maxRange + u.radius && d >= minRange && d < bestDist) {
        bestDist = d;
        best = u;
      }
    }
    return best;
  }

  public sandboxSpawnYokai(kind: MythGuardianKind, x: number, z: number): AnimalEntity {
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

  private findNearestEnemyBuildingInRange(
    x: number,
    z: number,
    enemyTeam: TeamId,
    maxRange: number
  ): BuildingEntity | null {
    let best: BuildingEntity | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < this.buildings.length; i++) {
      const b = this.buildings[i]!;
      if (b.team !== enemyTeam || b.hp <= 0) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d <= maxRange + b.radius && d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best;
  }
}
