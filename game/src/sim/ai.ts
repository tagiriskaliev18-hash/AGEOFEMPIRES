import { BUILDINGS } from '../data/buildings.ts';
import { BRUSH_POWERS, CIVS } from '../data/civs.ts';
import { AGE_TECH_BY_CURRENT_AGE, TECHS } from '../data/techs.ts';
import {
  isPlayableTeam,
  NEUTRAL_TEAM_SHUMON,
  type AgeTechId,
  type BrushPowerId,
  type BuildingEntity,
  type BuildingKind,
  type DifficultyLevel,
  type GameConfig,
  type PlayableTeamId,
  type ResourceKind,
  type ResourceNode,
  type SimSnapshot,
  type TeamId,
  type TechId,
  type UnitEntity,
  type UnitKind,
  type Vec2,
} from '../data/types.ts';
import { UNITS } from '../data/units.ts';
import type { MapData } from './mapGen.ts';

export interface SimCommandHost {
  getConfig(): GameConfig;
  getSnapshot(): SimSnapshot;
  getMap(): MapData;
  canPlaceBuilding(team: TeamId, kind: BuildingKind, x: number, z: number): { valid: boolean; reason?: string };
  issueMove(unitIds: number[], x: number, z: number, attackMove?: boolean): void;
  issueGather(unitIds: number[], resourceId: number): void;
  issueGatherFarm(unitIds: number[], farmId: number): void;
  issueHuntAnimal(unitIds: number[], animalId: number): void;
  issueAttackUnit(unitIds: number[], targetId: number): void;
  issueAttackBuilding(unitIds: number[], targetId: number): void;
  issueBuild(unitIds: number[], kind: BuildingKind, x: number, z: number, rotation?: number): BuildingEntity | null;
  issueRepair(unitIds: number[], buildingId: number): void;
  queueUnit(buildingId: number, unitKind: UnitKind): boolean;
  queueTech(buildingId: number, techId: TechId): boolean;
  queueAgeUp(buildingId: number, ageTechId: AgeTechId): boolean;
  marketTrade(team: TeamId, action: 'buy' | 'sell', kind: 'wood' | 'food' | 'stone'): boolean;
  castBrushPower(team: TeamId, powerId: BrushPowerId, x: number, z: number): boolean;
}

interface DifficultyProfile {
  villagerCap: number;
  waveInterval: number;
  waveSize: number;
  ecoMultiplier: number;
  maxMilitaryCap: number;
  firstWaveDelay: number;
  useMicro: boolean;
  useKiting: boolean;
  useFlanking: boolean;
  useMarket: boolean;
  huntTreasures: boolean;
}

const DIFFICULTY_PROFILES: Record<DifficultyLevel, DifficultyProfile> = {
  easy: {
    villagerCap: 12,
    waveInterval: 105,
    waveSize: 6,
    ecoMultiplier: 0.85,
    maxMilitaryCap: 16,
    firstWaveDelay: 115,
    useMicro: false,
    useKiting: false,
    useFlanking: false,
    useMarket: false,
    huntTreasures: false,
  },
  normal: {
    villagerCap: 18,
    waveInterval: 68,
    waveSize: 9,
    ecoMultiplier: 1.0,
    maxMilitaryCap: 28,
    firstWaveDelay: 82,
    useMicro: true,
    useKiting: true,
    useFlanking: true,
    useMarket: true,
    huntTreasures: true,
  },
  hard: {
    villagerCap: 24,
    waveInterval: 46,
    waveSize: 12,
    ecoMultiplier: 1.2,
    maxMilitaryCap: 42,
    firstWaveDelay: 58,
    useMicro: true,
    useKiting: true,
    useFlanking: true,
    useMarket: true,
    huntTreasures: true,
  },
};

export function getAIDifficultyEcoMultiplier(difficulty: DifficultyLevel): number {
  return DIFFICULTY_PROFILES[difficulty].ecoMultiplier;
}

export class StrategicAI {
  private readonly team: TeamId;
  private readonly difficulty: DifficultyLevel;
  private readonly profile: DifficultyProfile;
  private readonly tickInterval = 1.05;
  private accumTime = 0;
  private lastWaveTime = 0;
  private lastTreasureRaidTime = 0;
  private waveCounter = 0;
  private buildOffsetAngle = 0;

  constructor(team: TeamId, difficulty: DifficultyLevel) {
    this.team = team;
    this.difficulty = difficulty;
    this.profile = DIFFICULTY_PROFILES[difficulty];
    this.accumTime = ((team as number) % 4) * 0.26;
  }

  public update(dt: number, sim: SimCommandHost): void {
    this.accumTime += dt;
    if (this.accumTime < this.tickInterval) return;
    this.accumTime %= this.tickInterval;

    const snap = sim.getSnapshot();
    const player = snap.players[this.team];
    if (!player || player.defeated || snap.winner !== null) return;

    const map = sim.getMap();
    const myUnits = snap.units.filter((u) => u.team === this.team && u.hp > 0 && u.garrisonedInId === null);
    const myBuildings = snap.buildings.filter((b) => b.team === this.team && b.hp > 0);
    // Target all rival playable clans (and Shumon raiders if they threaten us); NEVER attack Edoia pacifists
    const hostileUnits = snap.units.filter(
      (u) =>
        u.team !== this.team &&
        (isPlayableTeam(u.team) || u.team === NEUTRAL_TEAM_SHUMON) &&
        u.hp > 0 &&
        u.garrisonedInId === null
    );
    const enemyUnits = hostileUnits.filter((u) => isPlayableTeam(u.team));
    const enemyBuildings = snap.buildings.filter(
      (b) => b.team !== this.team && isPlayableTeam(b.team) && b.hp > 0
    );

    const tc = myBuildings.find((b) => b.kind === 'town_center' && b.isConstructed) ?? myBuildings[0];
    const basePos: Vec2 = tc
      ? { x: tc.x, z: tc.z }
      : isPlayableTeam(this.team) && map.playerBases[this.team as PlayableTeamId]
        ? map.playerBases[this.team as PlayableTeamId]!
        : map.aiBase;

    const primaryEnemyBase = this.pickPrimaryEnemyTargetPos(basePos, map, enemyBuildings, enemyUnits);

    const villagers = myUnits.filter((u) => u.kind === 'villager');
    const military = myUnits.filter((u) => u.kind !== 'villager');
    const inSunmoPeace = snap.sunmoPeaceTimer > 0;

    // 1. Immediate Base Defense & Villager Self-Preservation (paused during Goddess Sunmo Peace)
    const underThreat = inSunmoPeace
      ? false
      : this.handleDefense(sim, basePos, myBuildings, military, villagers, hostileUnits);

    // 2. Tactical Combat Micro (focus-fire, ranged kiting, siege targeting, wounded elite retreat)
    if (!inSunmoPeace && this.profile.useMicro) {
      this.handleTacticalMicro(sim, basePos, myBuildings, military, hostileUnits, enemyBuildings);
    }

    // 3. Celestial Brush Powers in decisive engagements
    if (!inSunmoPeace) {
      this.handleBrushPowers(sim, snap, myUnits, enemyUnits);
    }

    // 4. Smart Market Economy Balancing (sell excess, buy bottlenecks)
    if (this.profile.useMarket) {
      this.handleMarketBalancing(sim, snap, myBuildings);
    }

    // 5. Era Advancement & Comprehensive Per-Era Technologies
    this.handleAgesAndTechs(sim, snap, myBuildings, villagers.length);

    // 6. Train Villagers (Nomin)
    this.handleVillagerTraining(sim, snap, myBuildings, villagers.length);

    // 7. Construct Strategic Infrastructure (Houses, Camps, Farms, Military, Market, Fortifications)
    this.handleBuildingConstruction(sim, snap, map, basePos, primaryEnemyBase, myBuildings, villagers);

    // 8. Dynamic Villager Economy & Proactive Repair
    this.handleVillagers(sim, snap, basePos, myBuildings, villagers);

    // 9. Counter-Composition Military Production
    this.handleMilitaryTraining(sim, snap, myBuildings, military, enemyUnits, enemyBuildings);

    // 10. Treasure Shrine Hunting (hunting animals is allowed even during Gift of Sunmo!)
    if (!underThreat && this.profile.huntTreasures) {
      this.handleTreasureHunting(sim, snap, basePos, military);
    }

    // 11. Coordinated Combined-Arms & Flanking Attack Waves
    if (!underThreat && !inSunmoPeace) {
      this.handleAttackWaves(sim, snap, map, basePos, primaryEnemyBase, military, enemyBuildings, enemyUnits);
    }
  }

  private pickPrimaryEnemyTargetPos(
    basePos: Vec2,
    map: MapData,
    enemyBuildings: BuildingEntity[],
    enemyUnits: UnitEntity[]
  ): Vec2 {
    let best: Vec2 | null = null;
    let bestDist = Infinity;
    for (const eb of enemyBuildings) {
      if (eb.kind !== 'town_center') continue;
      const d = Math.hypot(eb.x - basePos.x, eb.z - basePos.z);
      if (d < bestDist) {
        bestDist = d;
        best = { x: eb.x, z: eb.z };
      }
    }
    if (best) return best;
    for (const eb of enemyBuildings) {
      const d = Math.hypot(eb.x - basePos.x, eb.z - basePos.z);
      if (d < bestDist) {
        bestDist = d;
        best = { x: eb.x, z: eb.z };
      }
    }
    if (best) return best;
    if (enemyUnits[0]) return { x: enemyUnits[0].x, z: enemyUnits[0].z };
    return map.playerBase;
  }

  private handleDefense(
    sim: SimCommandHost,
    basePos: Vec2,
    myBuildings: BuildingEntity[],
    military: UnitEntity[],
    villagers: UnitEntity[],
    enemyUnits: UnitEntity[]
  ): boolean {
    let threatTarget: UnitEntity | null = null;
    let bestThreatScore = -Infinity;

    for (const eu of enemyUnits) {
      let minDist = Math.hypot(eu.x - basePos.x, eu.z - basePos.z);
      for (const b of myBuildings) {
        const dB = Math.hypot(eu.x - b.x, eu.z - b.z);
        if (dB < minDist) minDist = dB;
      }
      if (minDist < 24) {
        // Prioritize siege, ranged & low-HP raiders attacking our village
        const value =
          (eu.kind === 'ozutsu' ? 60 : eu.kind === 'daimyo' ? 40 : eu.kind === 'cavalry' ? 28 : 18) +
          (1 - eu.hp / Math.max(1, eu.maxHp)) * 20 -
          minDist * 1.4;
        if (value > bestThreatScore) {
          bestThreatScore = value;
          threatTarget = eu;
        }
      }
    }

    // Pull endangered villagers away from nearby raiders toward TC/Castle safety
    for (const v of villagers) {
      const danger = enemyUnits.find((eu) => eu.kind !== 'villager' && Math.hypot(eu.x - v.x, eu.z - v.z) < 7.5);
      if (danger && v.hp < v.maxHp * 0.85) {
        const dx = basePos.x - danger.x;
        const dz = basePos.z - danger.z;
        const len = Math.hypot(dx, dz) || 1;
        sim.issueMove([v.id], basePos.x + (dx / len) * 2.5, basePos.z + (dz / len) * 2.5, false);
      }
    }

    if (!threatTarget) return false;

    const defenders = military.filter(
      (u) =>
        u.order.kind === 'idle' ||
        u.order.kind === 'patrol' ||
        Math.hypot(u.x - basePos.x, u.z - basePos.z) < 38
    );

    if (defenders.length > 0) {
      sim.issueAttackUnit(
        defenders.map((d) => d.id),
        threatTarget.id
      );
    }
    return true;
  }

  private handleTacticalMicro(
    sim: SimCommandHost,
    basePos: Vec2,
    myBuildings: BuildingEntity[],
    military: UnitEntity[],
    enemyUnits: UnitEntity[],
    enemyBuildings: BuildingEntity[]
  ): void {
    if (enemyUnits.length === 0 && enemyBuildings.length === 0) return;

    const shrine = myBuildings.find((b) => b.kind === 'shrine' && b.isConstructed);
    const healAnchor: Vec2 = shrine ? { x: shrine.x, z: shrine.z } : basePos;

    for (const u of military) {
      const stats = UNITS[u.kind];

      // 1. Preserve critically injured expensive heroes / elites / monks (<26% HP)
      if (
        (u.kind === 'daimyo' || u.kind === 'sohei' || u.kind === 'cavalry') &&
        u.hp < u.maxHp * 0.26
      ) {
        const dHome = Math.hypot(u.x - healAnchor.x, u.z - healAnchor.z);
        if (dHome > 9 && u.order.kind !== 'move') {
          sim.issueMove([u.id], healAnchor.x, healAnchor.z, false);
          continue;
        }
      }

      // 2. Ranged Kiting (Yumi / Teppo step back if enemy melee rushes into point-blank range)
      if (this.profile.useKiting && (u.kind === 'yumi' || u.kind === 'teppo')) {
        const closeMelee = enemyUnits.find(
          (eu) =>
            !UNITS[eu.kind].projectileKind &&
            eu.kind !== 'villager' &&
            Math.hypot(eu.x - u.x, eu.z - u.z) < 4.2
        );
        if (closeMelee && u.attackCooldown > 0.35) {
          const ax = u.x - closeMelee.x;
          const az = u.z - closeMelee.z;
          const len = Math.hypot(ax, az) || 1;
          sim.issueMove([u.id], u.x + (ax / len) * 5.2, u.z + (az / len) * 5.2, false);
          continue;
        }
      }

      // 3. Ozutsu Siege Engine prioritizes defensive towers/castles/buildings in range
      if (u.kind === 'ozutsu') {
        let bestBldg: BuildingEntity | null = null;
        let bestScore = -Infinity;
        for (const eb of enemyBuildings) {
          const d = Math.hypot(eb.x - u.x, eb.z - u.z);
          if (d <= stats.range + 7) {
            const prio =
              eb.kind === 'castle' ? 95 : eb.kind === 'watch_tower' ? 85 : eb.kind === 'town_center' ? 75 : 40;
            const sc = prio - d * 1.6;
            if (sc > bestScore) {
              bestScore = sc;
              bestBldg = eb;
            }
          }
        }
        if (bestBldg && (u.order.kind !== 'attack_building' || u.order.targetId !== bestBldg.id)) {
          sim.issueAttackBuilding([u.id], bestBldg.id);
          continue;
        }
      }

      // 4. Focus-fire high-priority / wounded targets for ranged & skirmishers
      if (
        (u.kind === 'yumi' || u.kind === 'teppo' || u.kind === 'shinobi') &&
        (u.order.kind === 'attack_move' || u.order.kind === 'attack_unit')
      ) {
        let bestEnemy: UnitEntity | null = null;
        let bestPrio = -Infinity;
        const scanRange = stats.range + 4.0;
        for (const eu of enemyUnits) {
          const d = Math.hypot(eu.x - u.x, eu.z - u.z);
          if (d > scanRange) continue;
          const typeValue =
            eu.kind === 'ozutsu'
              ? 48
              : eu.kind === 'sohei'
                ? 42
                : eu.kind === 'teppo' || eu.kind === 'yumi'
                  ? 34
                  : eu.kind === 'daimyo'
                    ? 32
                    : 20;
          const finishBonus = (1 - eu.hp / Math.max(1, eu.maxHp)) * 28;
          const prio = typeValue + finishBonus - d * 1.1;
          if (prio > bestPrio) {
            bestPrio = prio;
            bestEnemy = eu;
          }
        }
        if (bestEnemy && u.order.targetId !== bestEnemy.id) {
          sim.issueAttackUnit([u.id], bestEnemy.id);
        }
      }
    }
  }

  private handleMarketBalancing(
    sim: SimCommandHost,
    snap: SimSnapshot,
    myBuildings: BuildingEntity[]
  ): void {
    const hasMarket = myBuildings.some((b) => b.kind === 'market' && b.isConstructed);
    if (!hasMarket) return;
    const player = snap.players[this.team];
    const res = player.resources;
    const nextAge = AGE_TECH_BY_CURRENT_AGE[player.age];
    const woodKeep = Math.max(950, (nextAge?.cost.wood ?? 0) + 250);
    const foodKeep = Math.max(1050, (nextAge?.cost.food ?? 0) + 300);
    const stoneKeep = Math.max(900, (nextAge?.cost.stone ?? 0) + 250);
    const goldNeed = Math.max(350, nextAge?.cost.gold ?? 350);

    // Sell surplus above next-era savings into gold
    if (res.wood > woodKeep && res.gold < goldNeed) {
      sim.marketTrade(this.team, 'sell', 'wood');
      return;
    }
    if (res.food > foodKeep && res.gold < goldNeed) {
      sim.marketTrade(this.team, 'sell', 'food');
      return;
    }
    if (res.stone > stoneKeep && res.gold < goldNeed) {
      sim.marketTrade(this.team, 'sell', 'stone');
      return;
    }

    // Buy bottleneck resource when rich in gold beyond next-era reserve
    if (res.gold > goldNeed + 450) {
      if (res.wood < 180) sim.marketTrade(this.team, 'buy', 'wood');
      else if (res.food < 220) sim.marketTrade(this.team, 'buy', 'food');
      else if (player.age >= 2 && res.stone < Math.max(200, nextAge?.cost.stone ?? 200)) {
        sim.marketTrade(this.team, 'buy', 'stone');
      }
    }
  }

  private handleBrushPowers(
    sim: SimCommandHost,
    snap: SimSnapshot,
    myUnits: UnitEntity[],
    enemyUnits: UnitEntity[]
  ): void {
    const player = snap.players[this.team];

    // Prefer Thunderstorm on the highest-value enemy cluster
    if (player.spirit >= BRUSH_POWERS.thunder.spiritCost && player.brushCooldowns.thunder <= 0) {
      let bestClusterPos: Vec2 | null = null;
      let bestValue = 2.6;
      for (const eu of enemyUnits) {
        const hasFriendlyNear = myUnits.some((mu) => Math.hypot(mu.x - eu.x, mu.z - eu.z) <= 20);
        if (!hasFriendlyNear) continue;

        const cluster = enemyUnits.filter((other) => Math.hypot(other.x - eu.x, other.z - eu.z) <= 7.5);
        const val = cluster.reduce(
          (s, u) => s + (u.kind === 'ozutsu' || u.kind === 'daimyo' ? 2.0 : u.kind === 'teppo' || u.kind === 'yumi' ? 1.3 : 1.0),
          0
        );
        if (val > bestValue) {
          bestValue = val;
          bestClusterPos = {
            x: cluster.reduce((s, u) => s + u.x, 0) / cluster.length,
            z: cluster.reduce((s, u) => s + u.z, 0) / cluster.length,
          };
        }
      }
      if (bestClusterPos && sim.castBrushPower(this.team, 'thunder', bestClusterPos.x, bestClusterPos.z)) {
        return;
      }
    }

    // Cast Bloom when >= 3 friendly units are wounded together
    if (player.spirit >= BRUSH_POWERS.bloom.spiritCost && player.brushCooldowns.bloom <= 0) {
      const wounded = myUnits.filter((u) => u.hp < u.maxHp * 0.72);
      for (const wu of wounded) {
        const cluster = wounded.filter((other) => Math.hypot(other.x - wu.x, other.z - wu.z) <= 10.0);
        if (cluster.length >= 3) {
          const cx = cluster.reduce((s, u) => s + u.x, 0) / cluster.length;
          const cz = cluster.reduce((s, u) => s + u.z, 0) / cluster.length;
          if (sim.castBrushPower(this.team, 'bloom', cx, cz)) return;
        }
      }
    }

    // Cast Galestorm when >= 4 friendly combat units engage enemies
    if (player.spirit >= BRUSH_POWERS.gale.spiritCost && player.brushCooldowns.gale <= 0) {
      const engaged = myUnits.filter(
        (u) =>
          u.kind !== 'villager' &&
          (u.order.kind === 'attack_unit' || u.order.kind === 'attack_building' || u.order.kind === 'attack_move') &&
          enemyUnits.some((eu) => Math.hypot(eu.x - u.x, eu.z - u.z) <= 11.5)
      );
      if (engaged.length >= 4) {
        const cx = engaged.reduce((s, u) => s + u.x, 0) / engaged.length;
        const cz = engaged.reduce((s, u) => s + u.z, 0) / engaged.length;
        sim.castBrushPower(this.team, 'gale', cx, cz);
      }
    }
  }

  private handleAgesAndTechs(
    sim: SimCommandHost,
    snap: SimSnapshot,
    myBuildings: BuildingEntity[],
    villagerCount: number
  ): void {
    const player = snap.players[this.team];
    const tc = myBuildings.find((b) => b.kind === 'town_center' && b.isConstructed);

    if (tc && tc.queue.length === 0 && player.ageUpInProgress === null) {
      const nextAge = AGE_TECH_BY_CURRENT_AGE[player.age];
      const minVillsForAge = player.age === 1 ? 6 : 8;
      if (
        nextAge &&
        villagerCount >= minVillsForAge &&
        player.population >= nextAge.minPopulation &&
        this.canAfford(player.resources, nextAge.cost)
      ) {
        sim.queueAgeUp(tc.id, nextAge.id);
      }
    }

    const techPriority: TechId[] = [
      // Era 1 core economy & early military
      'lumber_iron_hatchet',
      'mill_irrigation',
      'mining_iron_picks',
      'dojo_yari_drills',
      'straw_sandals',
      'house_hearth',
      'farm_seed_selection',
      // Era 2 upgrades
      'bamboo_forestry',
      'tamahagane',
      'oyoroi_armor',
      'yumi_archery',
      'house_tatami',
      'takeda_steeds',
      'mining_gold_sluice',
      'mill_terrace_paddy',
      'dojo_kendo_stance',
      'archery_bamboo_fletching',
      'shrine_purification',
      'market_caravans',
      'tower_watchfire',
      'tc_village_watch',
      // Era 3 upgrades
      'bushido',
      'forge_folded_steel',
      'shinto_blessing',
      'stable_barding',
      'archery_fire_arrows',
      'lumber_sawmill',
      'mill_waterwheel',
      'mining_quarry_chisels',
      'stone_base',
      'castle_archers',
      'ninja_arts',
      'market_za_guilds',
      'tower_stone_base',
      'tc_clan_banner',
      // Era 4 pinnacle upgrades
      'teppo_drills',
      'forge_tosei_gusoku',
      'dojo_master_swordsmen',
      'stable_shock_charge',
      'castle_siege_engineers',
      'shrine_celestial_grace',
      'market_shogun_mint',
      'tower_matchlock_posts',
      'lumber_cedar_guild',
      'mining_deep_shafts',
      'tc_imperial_edict',
    ];

    for (const techId of techPriority) {
      if (player.researchedTechs.includes(techId) || player.techsInProgress.includes(techId)) continue;
      const def = TECHS[techId];
      if (!def || player.age < def.ageReq) continue;
      if (def.prereq && !player.researchedTechs.includes(def.prereq)) continue;

      if (techId === 'straw_sandals' && player.age === 1 && villagerCount < 7) continue;
      if (!this.canAfford(player.resources, def.cost)) continue;

      const bldg = myBuildings.find(
        (b) => b.kind === def.researchedAt && b.isConstructed && b.queue.length < 2
      );
      if (bldg) {
        sim.queueTech(bldg.id, techId);
        break;
      }
    }
  }

  private handleVillagerTraining(
    sim: SimCommandHost,
    snap: SimSnapshot,
    myBuildings: BuildingEntity[],
    villagerCount: number
  ): void {
    const player = snap.players[this.team];
    if (villagerCount >= this.profile.villagerCap) return;
    if (player.population >= player.popCap) return;
    if (player.resources.food < UNITS.villager.cost.food) return;

    const nextAge = AGE_TECH_BY_CURRENT_AGE[player.age];
    if (
      nextAge &&
      player.ageUpInProgress === null &&
      villagerCount >= (player.age === 1 ? 6 : 8) &&
      player.population >= nextAge.minPopulation &&
      this.canAfford(player.resources, nextAge.cost)
    ) {
      return;
    }

    const tc = myBuildings.find((b) => b.kind === 'town_center' && b.isConstructed && b.queue.length < 2);
    if (tc) {
      sim.queueUnit(tc.id, 'villager');
    }
  }

  private handleBuildingConstruction(
    sim: SimCommandHost,
    snap: SimSnapshot,
    _map: MapData,
    basePos: Vec2,
    primaryEnemyBase: Vec2,
    myBuildings: BuildingEntity[],
    villagers: UnitEntity[]
  ): void {
    const player = snap.players[this.team];

    const unconstructed = myBuildings.filter((b) => !b.isConstructed);
    for (const ub of unconstructed) {
      const hasBuilder = villagers.some(
        (v) => (v.order.kind === 'build' || v.order.kind === 'repair') && v.order.targetId === ub.id
      );
      if (!hasBuilder && villagers.length > 0) {
        const builder = this.pickBestBuilder(villagers, ub.x, ub.z);
        if (builder) {
          sim.issueRepair([builder.id], ub.id);
        }
      }
    }

    if (villagers.length === 0) return;

    const countKind = (kind: BuildingKind): number =>
      myBuildings.filter((b) => b.kind === kind).length;

    // 1. Minka House ahead of pop cap
    const nextAge = AGE_TECH_BY_CURRENT_AGE[player.age];
    const housesUnderWay = myBuildings.some((b) => b.kind === 'house' && !b.isConstructed);
    const needPopForAge =
      nextAge !== undefined && player.popCap < Math.min(player.maxPopCap, nextAge.minPopulation + 3);
    if (
      (player.population >= player.popCap - 3 || needPopForAge) &&
      player.popCap < player.maxPopCap &&
      !housesUnderWay &&
      this.canAfford(player.resources, BUILDINGS.house.cost)
    ) {
      if (this.tryBuildNear(sim, basePos, 'house', 8, 19, villagers)) return;
    }

    // 2. Lumber Camp near fresh forest
    const desiredLumber = player.age >= 3 ? 2 : 1;
    if (countKind('lumber_camp') < desiredLumber && player.resources.wood >= BUILDINGS.lumber_camp.cost.wood) {
      const tree = this.findNearestResource(snap.resources, basePos, (r) => r.resourceKind === 'wood');
      if (tree && this.tryBuildNear(sim, { x: tree.x, z: tree.z }, 'lumber_camp', 3.5, 8.5, villagers)) {
        return;
      }
    }

    // 3. Rice Granary (Mill)
    if (countKind('mill') === 0 && player.resources.wood >= BUILDINGS.mill.cost.wood) {
      const berry = this.findNearestResource(snap.resources, basePos, (r) => r.resourceKind === 'food');
      const anchor = berry ? { x: berry.x, z: berry.z } : basePos;
      if (this.tryBuildNear(sim, anchor, 'mill', 3.5, 9.5, villagers)) return;
    }

    // 4. Dojo (Age 1+, scale to 2 in Age 3+ on normal/hard)
    const desiredDojos = player.age >= 3 && this.difficulty !== 'easy' ? 2 : 1;
    if (countKind('dojo') < desiredDojos && player.resources.wood >= BUILDINGS.dojo.cost.wood) {
      if (this.tryBuildNear(sim, basePos, 'dojo', 10, 19, villagers)) return;
    }

    // 5. Mining Camp near gold / stone
    const desiredMiningCamps = player.age >= 2 ? 2 : 1;
    if (
      countKind('mining_camp') < desiredMiningCamps &&
      villagers.length >= 6 &&
      player.resources.wood >= BUILDINGS.mining_camp.cost.wood
    ) {
      const targetKind: ResourceKind = countKind('mining_camp') === 0 ? 'gold' : 'stone';
      const mine = this.findNearestResource(snap.resources, basePos, (r) => r.resourceKind === targetKind);
      if (mine && this.tryBuildNear(sim, { x: mine.x, z: mine.z }, 'mining_camp', 3.5, 8.5, villagers)) {
        return;
      }
    }

    // 6. Rice Paddies (Farms)
    const activeFarms = myBuildings.filter((b) => b.kind === 'farm' && (b.foodRemaining ?? 0) > 0).length;
    const nearbyBerries = snap.resources.filter(
      (r) => !r.depleted && r.resourceKind === 'food' && Math.hypot(r.x - basePos.x, r.z - basePos.z) < 28
    ).length;
    const desiredFarms = nearbyBerries === 0 ? Math.min(7, Math.ceil(villagers.length * 0.42)) : 3;
    const farmWoodCost = Math.round(BUILDINGS.farm.cost.wood * CIVS[player.civ].modifiers.farmCostMultiplier);
    if (activeFarms < desiredFarms && villagers.length >= 6 && player.resources.wood >= farmWoodCost + 25) {
      const mill = myBuildings.find((b) => b.kind === 'mill' && b.isConstructed);
      const farmAnchor = mill ? { x: mill.x, z: mill.z } : basePos;
      if (this.tryBuildNear(sim, farmAnchor, 'farm', 4.5, 11.5, villagers)) return;
    }

    // 7. Age 2+ (Heian Era): Archery, Forge, Stable, Shrine, Market, Watch Towers
    if (player.age >= 2) {
      if (countKind('archery') === 0 && player.resources.wood >= BUILDINGS.archery.cost.wood) {
        if (this.tryBuildNear(sim, basePos, 'archery', 11, 20, villagers)) return;
      }
      if (countKind('forge') === 0 && player.resources.wood >= BUILDINGS.forge.cost.wood) {
        if (this.tryBuildNear(sim, basePos, 'forge', 9, 17, villagers)) return;
      }
      if (countKind('stable') === 0 && player.resources.wood >= BUILDINGS.stable.cost.wood) {
        if (this.tryBuildNear(sim, basePos, 'stable', 12, 21, villagers)) return;
      }
      if (countKind('shrine') === 0 && this.canAfford(player.resources, BUILDINGS.shrine.cost)) {
        if (this.tryBuildNear(sim, basePos, 'shrine', 9, 18, villagers)) return;
      }
      if (this.profile.useMarket && countKind('market') === 0 && player.resources.wood >= BUILDINGS.market.cost.wood) {
        if (this.tryBuildNear(sim, basePos, 'market', 11, 22, villagers)) return;
      }
      const desiredTowers = this.difficulty === 'hard' ? 3 : this.difficulty === 'normal' ? 2 : 1;
      if (
        countKind('watch_tower') < desiredTowers &&
        player.resources.stone >= BUILDINGS.watch_tower.cost.stone &&
        player.resources.wood >= BUILDINGS.watch_tower.cost.wood
      ) {
        const towardFactor = 0.16 + countKind('watch_tower') * 0.05;
        const forwardPos: Vec2 = {
          x: basePos.x + (primaryEnemyBase.x - basePos.x) * towardFactor,
          z: basePos.z + (primaryEnemyBase.z - basePos.z) * towardFactor,
        };
        if (this.tryBuildNear(sim, forwardPos, 'watch_tower', 3, 12, villagers)) return;
      }
    }

    // 8. Age 3+ (Kamakura / Sengoku Era): Shogunate Castle & second Archery/Stable on Hard
    if (player.age >= 3) {
      if (countKind('castle') === 0 && player.resources.stone >= BUILDINGS.castle.cost.stone) {
        const castleAnchor: Vec2 = {
          x: basePos.x + (primaryEnemyBase.x - basePos.x) * 0.16,
          z: basePos.z + (primaryEnemyBase.z - basePos.z) * 0.16,
        };
        if (this.tryBuildNear(sim, castleAnchor, 'castle', 4, 14, villagers)) return;
      }
      if (this.difficulty === 'hard' && countKind('archery') < 2 && player.resources.wood >= BUILDINGS.archery.cost.wood + 120) {
        if (this.tryBuildNear(sim, basePos, 'archery', 12, 22, villagers)) return;
      }
    }
  }

  private handleVillagers(
    sim: SimCommandHost,
    snap: SimSnapshot,
    basePos: Vec2,
    myBuildings: BuildingEntity[],
    villagers: UnitEntity[]
  ): void {
    const player = snap.players[this.team];

    // Proactively repair critical fortifications (TC, Castle, Watch Tower) if damaged below 85%
    const criticalDamaged = myBuildings.find(
      (b) =>
        b.isConstructed &&
        (b.kind === 'town_center' || b.kind === 'castle' || b.kind === 'watch_tower') &&
        b.hp < b.maxHp * 0.85
    );
    if (criticalDamaged) {
      const repairers = villagers.filter(
        (v) => (v.order.kind === 'repair' || v.order.kind === 'build') && v.order.targetId === criticalDamaged.id
      );
      if (repairers.length === 0) {
        const helper = this.pickBestBuilder(villagers, criticalDamaged.x, criticalDamaged.z);
        if (helper && Math.hypot(helper.x - criticalDamaged.x, helper.z - criticalDamaged.z) < 26) {
          sim.issueRepair([helper.id], criticalDamaged.id);
        }
      }
    }

    const damaged = myBuildings.find((b) => b.isConstructed && b.hp < b.maxHp * 0.78);
    const idleVillagers = villagers.filter((v) => v.order.kind === 'idle');
    if (idleVillagers.length === 0) return;

    const counts: Record<ResourceKind, number> = { wood: 0, food: 0, gold: 0, stone: 0 };
    for (const v of villagers) {
      if (v.order.kind === 'gather' || v.order.kind === 'return_resource') {
        if (v.carryKind) {
          counts[v.carryKind]++;
        } else if (v.order.targetId !== undefined) {
          const node = snap.resources.find((r) => r.id === v.order.targetId);
          if (node) counts[node.resourceKind]++;
          else {
            const farm = snap.buildings.find((b) => b.id === v.order.targetId && b.kind === 'farm');
            if (farm) counts.food++;
          }
        }
      }
    }

    // Dynamic resource target weights reacting to actual stockpile shortages!
    const res = player.resources;
    let foodTarget = player.age === 1 ? 0.46 : player.age === 2 ? 0.36 : 0.30;
    let woodTarget = player.age === 1 ? 0.38 : player.age === 2 ? 0.30 : 0.24;
    let goldTarget = player.age === 1 ? 0.10 : player.age === 2 ? 0.22 : 0.30;
    let stoneTarget = player.age === 1 ? 0.06 : player.age === 2 ? 0.12 : 0.16;

    if (res.food < 140) foodTarget += 0.14;
    if (res.wood < 130) woodTarget += 0.14;
    if (player.age >= 2 && res.gold < 120) goldTarget += 0.14;
    if (player.age >= 2 && res.stone < 180) stoneTarget += 0.10;

    const sumW = foodTarget + woodTarget + goldTarget + stoneTarget;
    foodTarget /= sumW;
    woodTarget /= sumW;
    goldTarget /= sumW;
    stoneTarget /= sumW;

    for (const v of idleVillagers) {
      if (damaged && v.hp > 15 && Math.hypot(v.x - damaged.x, v.z - damaged.z) < 22) {
        sim.issueRepair([v.id], damaged.id);
        continue;
      }

      const totalAssigned = counts.wood + counts.food + counts.gold + counts.stone + 1;
      const gaps: Array<{ kind: ResourceKind; score: number }> = [
        { kind: 'food', score: foodTarget - counts.food / totalAssigned },
        { kind: 'wood', score: woodTarget - counts.wood / totalAssigned },
        { kind: 'gold', score: goldTarget - counts.gold / totalAssigned },
        { kind: 'stone', score: stoneTarget - counts.stone / totalAssigned },
      ];
      gaps.sort((a, b) => b.score - a.score);

      let assigned = false;
      for (const g of gaps) {
        if (g.kind === 'food') {
          const freeFarm = myBuildings.find(
            (b) =>
              b.kind === 'farm' &&
              b.isConstructed &&
              (b.foodRemaining ?? 0) > 0 &&
              !villagers.some((other) => other.id !== v.id && other.order.targetId === b.id)
          );
          if (freeFarm) {
            sim.issueGatherFarm([v.id], freeFarm.id);
            counts.food++;
            assigned = true;
            break;
          }
        }

        const node = this.findNearestResource(snap.resources, { x: v.x, z: v.z }, (r) => r.resourceKind === g.kind);
        if (node) {
          sim.issueGather([v.id], node.id);
          counts[g.kind]++;
          assigned = true;
          break;
        }
      }

      if (!assigned) {
        const anyNode = this.findNearestResource(snap.resources, basePos, () => true);
        if (anyNode) {
          sim.issueGather([v.id], anyNode.id);
        }
      }
    }
  }

  private handleMilitaryTraining(
    sim: SimCommandHost,
    snap: SimSnapshot,
    myBuildings: BuildingEntity[],
    military: UnitEntity[],
    enemyUnits: UnitEntity[],
    enemyBuildings: BuildingEntity[]
  ): void {
    const player = snap.players[this.team];
    const militaryCount = military.length;
    if (militaryCount >= this.profile.maxMilitaryCap) return;
    if (player.population >= player.popCap) return;

    const nextAge = AGE_TECH_BY_CURRENT_AGE[player.age];
    if (
      nextAge &&
      player.ageUpInProgress === null &&
      player.population >= nextAge.minPopulation &&
      player.resources.food > nextAge.cost.food * 0.72 &&
      militaryCount >= 6
    ) {
      return;
    }

    const canQueueUnit = (b: BuildingEntity | undefined, kind: UnitKind): boolean => {
      if (!b) return false;
      const u = UNITS[kind];
      if (player.age < u.ageReq) return false;
      if (player.population + u.popCost > player.popCap) return false;
      const cost =
        kind === 'ashigaru'
          ? {
              wood: Math.round(u.cost.wood * CIVS[player.civ].modifiers.ashigaruCostMultiplier),
              food: Math.round(u.cost.food * CIVS[player.civ].modifiers.ashigaruCostMultiplier),
              gold: Math.round(u.cost.gold * CIVS[player.civ].modifiers.ashigaruCostMultiplier),
              stone: Math.round(u.cost.stone * CIVS[player.civ].modifiers.ashigaruCostMultiplier),
            }
          : u.cost;
      if (!this.canAfford(player.resources, cost)) return false;
      return sim.queueUnit(b.id, kind);
    };

    const castle = myBuildings.find((b) => b.kind === 'castle' && b.isConstructed && b.queue.length < 2);
    const stable = myBuildings.find((b) => b.kind === 'stable' && b.isConstructed && b.queue.length < 2);
    const archery = myBuildings.find((b) => b.kind === 'archery' && b.isConstructed && b.queue.length < 2);
    const shrine = myBuildings.find((b) => b.kind === 'shrine' && b.isConstructed && b.queue.length < 2);
    const dojo = myBuildings.find((b) => b.kind === 'dojo' && b.isConstructed && b.queue.length < 2);

    // Analyze enemy army composition to draft intelligent counter-units!
    const enemyCav = enemyUnits.filter((u) => u.kind === 'cavalry').length;
    const enemyRanged = enemyUnits.filter((u) => u.kind === 'yumi' || u.kind === 'teppo' || u.kind === 'ozutsu').length;
    const enemyInf = enemyUnits.filter((u) => u.kind === 'samurai' || u.kind === 'ashigaru').length;
    const enemyHasFort = enemyBuildings.some((b) => b.kind === 'castle' || b.kind === 'watch_tower' || b.kind === 'wall');
    const myOzutsu = military.filter((u) => u.kind === 'ozutsu').length;
    const myDaimyo = military.filter((u) => u.kind === 'daimyo').length;
    const mySohei = military.filter((u) => u.kind === 'sohei').length;

    // 1. Castle & Clan Unique Elite Units: prioritize clan's signature unit from Era III!
    const clanUnique = CIVS[player.civ].uniqueUnit;
    const myUniqueCount = military.filter((u) => u.kind === clanUnique).length;
    const uniqueHome =
      UNITS[clanUnique].trainedAt === 'archery'
        ? archery
        : UNITS[clanUnique].trainedAt === 'stable'
          ? stable
          : UNITS[clanUnique].trainedAt === 'shrine'
            ? shrine
            : dojo;
    if (player.age >= 3 && myUniqueCount < 4) {
      if (uniqueHome && canQueueUnit(uniqueHome, clanUnique)) return;
      if (castle && canQueueUnit(castle, clanUnique)) return;
    }
    if (castle) {
      if (player.age >= 3 && myDaimyo < 1 && canQueueUnit(castle, 'daimyo')) return;
      if (player.age >= 4 && myOzutsu < (enemyHasFort ? 3 : 2) && canQueueUnit(castle, 'ozutsu')) return;
    }

    // 2. Counter-unit drafting based on opponent's visible composition
    if (enemyCav >= 3 && dojo && canQueueUnit(dojo, 'ashigaru')) return;
    if (enemyRanged >= 3 && stable && canQueueUnit(stable, 'cavalry')) return;
    if (enemyInf >= 4 && archery) {
      if (player.age >= 4 && canQueueUnit(archery, 'teppo')) return;
      if (canQueueUnit(archery, 'yumi')) return;
    }
    if (player.age >= 3 && mySohei < 2 && shrine && canQueueUnit(shrine, 'sohei')) return;

    // 3. Balanced combined-arms mix
    const roll = (snap.tick + this.waveCounter) % 6;
    if (roll === 0 && canQueueUnit(stable, 'cavalry')) return;
    if (roll === 1) {
      if (player.age >= 4 && canQueueUnit(archery, 'teppo')) return;
      if (canQueueUnit(archery, 'yumi')) return;
    }
    if (roll === 2 && player.age >= 3 && canQueueUnit(shrine, 'sohei')) return;
    if (roll === 3 && player.age >= 3 && canQueueUnit(dojo, 'shinobi')) return;

    if (dojo) {
      if (player.age >= 4 && snap.tick % 3 === 0 && canQueueUnit(dojo, 'teppo')) return;
      if (player.age >= 2 && canQueueUnit(dojo, 'samurai')) return;
      if (canQueueUnit(dojo, 'ashigaru')) return;
    }
    if (archery) {
      if (player.age >= 4 && canQueueUnit(archery, 'teppo')) return;
      if (canQueueUnit(archery, 'yumi')) return;
    }
    if (stable) {
      canQueueUnit(stable, 'cavalry');
    }
  }

  private handleTreasureHunting(
    sim: SimCommandHost,
    snap: SimSnapshot,
    basePos: Vec2,
    military: UnitEntity[]
  ): void {
    if (snap.elapsedSeconds - this.lastTreasureRaidTime < 45) return;
    const idleSquad = military.filter((u) => u.order.kind === 'idle' && u.kind !== 'ozutsu');
    if (idleSquad.length < 4) return;

    const targetTreasure = snap.treasures.find(
      (tr) => !tr.claimed && Math.hypot(tr.x - basePos.x, tr.z - basePos.z) < 58
    );
    if (!targetTreasure) return;

    this.lastTreasureRaidTime = snap.elapsedSeconds;
    const hunters = idleSquad.slice(0, 5).map((u) => u.id);
    const aliveGuardian = snap.animals.find(
      (a) => targetTreasure.guardianIds.includes(a.id) && !a.dead && a.hp > 0
    );
    if (aliveGuardian) {
      sim.issueHuntAnimal(hunters, aliveGuardian.id);
    } else {
      sim.issueMove(hunters, targetTreasure.x, targetTreasure.z, false);
    }
  }

  private handleAttackWaves(
    sim: SimCommandHost,
    snap: SimSnapshot,
    map: MapData,
    basePos: Vec2,
    primaryEnemyBase: Vec2,
    military: UnitEntity[],
    _enemyBuildings: BuildingEntity[],
    enemyUnits: UnitEntity[]
  ): void {
    const timeSinceWave = snap.elapsedSeconds - this.lastWaveTime;
    const requiredInterval = this.waveCounter === 0 ? this.profile.firstWaveDelay : this.profile.waveInterval;
    if (timeSinceWave < requiredInterval) return;

    const readyUnits = military.filter((u) => u.order.kind === 'idle' || u.order.kind === 'patrol');
    if (readyUnits.length < this.profile.waveSize) return;

    this.lastWaveTime = snap.elapsedSeconds;
    this.waveCounter++;

    const targetPos: Vec2 = primaryEnemyBase;

    const ford = map.fords[this.waveCounter % Math.max(1, map.fords.length)];
    const flankers = this.profile.useFlanking
      ? readyUnits.filter((u) => u.kind === 'cavalry' || u.kind === 'shinobi')
      : [];
    const mainForce = readyUnits.filter((u) => !flankers.includes(u));

    // Send fast flankers toward exposed enemy villagers / mines via an alternate river crossing!
    if (flankers.length >= 2) {
      const altFord = map.fords[(this.waveCounter + 1) % Math.max(1, map.fords.length)];
      const enemyVill = enemyUnits.find((eu) => eu.kind === 'villager');
      const raidTarget = enemyVill ? { x: enemyVill.x, z: enemyVill.z } : targetPos;
      if (altFord && Math.hypot(basePos.x - raidTarget.x, basePos.z - raidTarget.z) > 40) {
        sim.issueMove(
          flankers.map((u) => u.id),
          raidTarget.x * 0.72 + altFord.x * 0.28,
          raidTarget.z * 0.72 + altFord.z * 0.28,
          true
        );
      } else {
        sim.issueMove(
          flankers.map((u) => u.id),
          raidTarget.x,
          raidTarget.z,
          true
        );
      }
    }

    const pushIds = (mainForce.length > 0 ? mainForce : readyUnits).map((u) => u.id);
    if (ford && Math.hypot(basePos.x - targetPos.x, basePos.z - targetPos.z) > 45) {
      const flankX = targetPos.x * 0.78 + ford.x * 0.22;
      const flankZ = targetPos.z * 0.78 + ford.z * 0.22;
      sim.issueMove(pushIds, flankX, flankZ, true);
    } else {
      sim.issueMove(pushIds, targetPos.x, targetPos.z, true);
    }
  }

  private tryBuildNear(
    sim: SimCommandHost,
    anchor: Vec2,
    kind: BuildingKind,
    minDist: number,
    maxDist: number,
    villagers: UnitEntity[]
  ): boolean {
    const builder = this.pickBestBuilder(villagers, anchor.x, anchor.z);
    if (!builder) return false;

    for (let attempt = 0; attempt < 16; attempt++) {
      this.buildOffsetAngle += 0.85;
      const r = minDist + ((attempt % 4) / 3) * (maxDist - minDist);
      const x = anchor.x + Math.cos(this.buildOffsetAngle) * r;
      const z = anchor.z + Math.sin(this.buildOffsetAngle) * r;
      const check = sim.canPlaceBuilding(this.team, kind, x, z);
      if (check.valid) {
        const created = sim.issueBuild([builder.id], kind, x, z);
        if (created) return true;
      }
    }
    return false;
  }

  private pickBestBuilder(villagers: UnitEntity[], x: number, z: number): UnitEntity | null {
    let best: UnitEntity | null = null;
    let bestScore = Infinity;
    for (const v of villagers) {
      if (v.order.kind === 'build' || v.order.kind === 'repair') continue;
      const d = Math.hypot(v.x - x, v.z - z) + (v.order.kind === 'idle' ? 0 : 12);
      if (d < bestScore) {
        bestScore = d;
        best = v;
      }
    }
    return best;
  }

  private findNearestResource(
    resources: ResourceNode[],
    pos: Vec2,
    predicate: (r: ResourceNode) => boolean
  ): ResourceNode | null {
    let best: ResourceNode | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < resources.length; i++) {
      const r = resources[i]!;
      if (r.depleted || r.amount <= 0 || !predicate(r)) continue;
      const d = Math.hypot(r.x - pos.x, r.z - pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }

  private canAfford(
    have: SimSnapshot['players'][TeamId]['resources'],
    cost: SimSnapshot['players'][TeamId]['resources']
  ): boolean {
    return (
      have.wood >= cost.wood &&
      have.food >= cost.food &&
      have.gold >= cost.gold &&
      have.stone >= cost.stone
    );
  }
}
