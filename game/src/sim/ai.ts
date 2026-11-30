import { BUILDINGS } from '../data/buildings.ts';
import { BRUSH_POWERS, CIVS } from '../data/civs.ts';
import { AGE_TECH_BY_CURRENT_AGE, TECHS } from '../data/techs.ts';
import type {
  AgeTechId,
  BrushPowerId,
  BuildingEntity,
  BuildingKind,
  DifficultyLevel,
  GameConfig,
  ResourceKind,
  ResourceNode,
  SimSnapshot,
  TeamId,
  TechId,
  UnitEntity,
  UnitKind,
  Vec2,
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
  issueBuild(unitIds: number[], kind: BuildingKind, x: number, z: number): BuildingEntity | null;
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
}

const DIFFICULTY_PROFILES: Record<DifficultyLevel, DifficultyProfile> = {
  easy: {
    villagerCap: 12,
    waveInterval: 110,
    waveSize: 6,
    ecoMultiplier: 0.85,
    maxMilitaryCap: 16,
    firstWaveDelay: 120,
  },
  normal: {
    villagerCap: 16,
    waveInterval: 75,
    waveSize: 9,
    ecoMultiplier: 1.0,
    maxMilitaryCap: 26,
    firstWaveDelay: 90,
  },
  hard: {
    villagerCap: 22,
    waveInterval: 50,
    waveSize: 13,
    ecoMultiplier: 1.2,
    maxMilitaryCap: 38,
    firstWaveDelay: 65,
  },
};

export function getAIDifficultyEcoMultiplier(difficulty: DifficultyLevel): number {
  return DIFFICULTY_PROFILES[difficulty].ecoMultiplier;
}

export class StrategicAI {
  private readonly team: TeamId;
  private readonly difficulty: DifficultyLevel;
  private readonly profile: DifficultyProfile;
  private readonly tickInterval = 1.5;
  private accumTime = 0;
  private lastWaveTime = 0;
  private waveCounter = 0;
  private buildOffsetAngle = 0;

  constructor(team: TeamId, difficulty: DifficultyLevel) {
    this.team = team;
    this.difficulty = difficulty;
    this.profile = DIFFICULTY_PROFILES[difficulty];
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
    const enemyTeam: TeamId = this.team === 0 ? 1 : 0;
    const enemyUnits = snap.units.filter((u) => u.team === enemyTeam && u.hp > 0 && u.garrisonedInId === null);
    const enemyBuildings = snap.buildings.filter((b) => b.team === enemyTeam && b.hp > 0);

    const tc = myBuildings.find((b) => b.kind === 'town_center' && b.isConstructed) ?? myBuildings[0];
    const basePos: Vec2 = tc ? { x: tc.x, z: tc.z } : map.aiBase;

    const villagers = myUnits.filter((u) => u.kind === 'villager');
    const military = myUnits.filter((u) => u.kind !== 'villager');

    // 1. Immediate Base Defense
    const underThreat = this.handleDefense(sim, basePos, myBuildings, military, enemyUnits);

    // 2. Celestial Brush Powers in large battles
    this.handleBrushPowers(sim, snap, myUnits, enemyUnits);

    // 3. Age Advancement (Yayoi -> Heian -> Kamakura -> Sengoku) & Japanese Techs
    this.handleAgesAndTechs(sim, snap, myBuildings, villagers.length);

    // 4. Train Villagers (Nomin)
    this.handleVillagerTraining(sim, snap, myBuildings, villagers.length);

    // 5. Construct Clan Infrastructure (Houses, Camps, Rice Paddies, Dojo, Archery, Stable, Forge, Shrine, Tower, Castle)
    this.handleBuildingConstruction(sim, snap, map, basePos, myBuildings, villagers);

    // 6. Villager Assignment & Idle Recovery
    this.handleVillagers(sim, snap, basePos, myBuildings, villagers);

    // 7. Military Production
    this.handleMilitaryTraining(sim, snap, myBuildings, military.length);

    // 8. Coordinated Attack Waves across River Drum Bridge Crossings
    if (!underThreat) {
      this.handleAttackWaves(sim, snap, map, basePos, military, enemyBuildings, enemyUnits);
    }
  }

  private handleDefense(
    sim: SimCommandHost,
    basePos: Vec2,
    myBuildings: BuildingEntity[],
    military: UnitEntity[],
    enemyUnits: UnitEntity[]
  ): boolean {
    let threatTarget: UnitEntity | null = null;
    let bestThreatDist = Infinity;

    for (const eu of enemyUnits) {
      const dBase = Math.hypot(eu.x - basePos.x, eu.z - basePos.z);
      if (dBase < 26 && dBase < bestThreatDist) {
        bestThreatDist = dBase;
        threatTarget = eu;
      }
      for (const b of myBuildings) {
        const dB = Math.hypot(eu.x - b.x, eu.z - b.z);
        if (dB < 18 && dB < bestThreatDist) {
          bestThreatDist = dB;
          threatTarget = eu;
        }
      }
    }

    if (!threatTarget) return false;

    const defenders = military.filter(
      (u) =>
        u.order.kind === 'idle' ||
        u.order.kind === 'patrol' ||
        Math.hypot(u.x - basePos.x, u.z - basePos.z) < 34
    );

    if (defenders.length > 0) {
      sim.issueAttackUnit(
        defenders.map((d) => d.id),
        threatTarget.id
      );
    }
    return true;
  }

  private handleBrushPowers(
    sim: SimCommandHost,
    snap: SimSnapshot,
    myUnits: UnitEntity[],
    enemyUnits: UnitEntity[]
  ): void {
    const player = snap.players[this.team];

    // Prefer Thunderstorm when >= 3 enemy units cluster near our forces
    if (player.spirit >= BRUSH_POWERS.thunder.spiritCost && player.brushCooldowns.thunder <= 0) {
      for (const eu of enemyUnits) {
        const hasFriendlyNear = myUnits.some((mu) => Math.hypot(mu.x - eu.x, mu.z - eu.z) <= 18);
        if (!hasFriendlyNear) continue;

        const cluster = enemyUnits.filter((other) => Math.hypot(other.x - eu.x, other.z - eu.z) <= 7.5);
        if (cluster.length >= 3) {
          const cx = cluster.reduce((s, u) => s + u.x, 0) / cluster.length;
          const cz = cluster.reduce((s, u) => s + u.z, 0) / cluster.length;
          if (sim.castBrushPower(this.team, 'thunder', cx, cz)) return;
        }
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
          enemyUnits.some((eu) => Math.hypot(eu.x - u.x, eu.z - u.z) <= 10.5)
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
      const minVillsForAge = player.age === 1 ? 6 : 7;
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
      'bamboo_forestry',
      'straw_sandals',
      'tamahagane',
      'oyoroi_armor',
      'yumi_archery',
      'takeda_steeds',
      'shinto_blessing',
      'bushido',
      'ninja_arts',
      'stone_base',
      'castle_archers',
      'teppo_drills',
    ];

    for (const techId of techPriority) {
      if (player.researchedTechs.includes(techId) || player.techsInProgress.includes(techId)) continue;
      const def = TECHS[techId];
      if (player.age < def.ageReq) continue;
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
      villagerCount >= (player.age === 1 ? 6 : 7) &&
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
    map: MapData,
    basePos: Vec2,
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

    // 1. Minka House if nearing pop cap or needing headroom for next Era
    const nextAge = AGE_TECH_BY_CURRENT_AGE[player.age];
    const housesUnderWay = myBuildings.some((b) => b.kind === 'house' && !b.isConstructed);
    const needPopForAge =
      nextAge !== undefined && player.popCap < Math.min(player.maxPopCap, nextAge.minPopulation + 2);
    if (
      (player.population >= player.popCap - 2 || needPopForAge) &&
      player.popCap < player.maxPopCap &&
      !housesUnderWay &&
      this.canAfford(player.resources, BUILDINGS.house.cost)
    ) {
      if (this.tryBuildNear(sim, basePos, 'house', 8, 19, villagers)) return;
    }

    // 2. Lumber Camp near trees
    if (countKind('lumber_camp') === 0 && player.resources.wood >= BUILDINGS.lumber_camp.cost.wood) {
      const tree = this.findNearestResource(snap.resources, basePos, (r) => r.resourceKind === 'wood');
      if (tree && this.tryBuildNear(sim, { x: tree.x, z: tree.z }, 'lumber_camp', 3.5, 8.5, villagers)) {
        return;
      }
    }

    // 3. Rice Granary (Mill) near tea/berries or base
    if (countKind('mill') === 0 && player.resources.wood >= BUILDINGS.mill.cost.wood) {
      const berry = this.findNearestResource(snap.resources, basePos, (r) => r.resourceKind === 'food');
      const anchor = berry ? { x: berry.x, z: berry.z } : basePos;
      if (this.tryBuildNear(sim, anchor, 'mill', 3.5, 9.5, villagers)) return;
    }

    // 4. Dojo (Age 1+)
    const desiredDojos = player.age >= 3 && this.difficulty === 'hard' ? 2 : 1;
    if (countKind('dojo') < desiredDojos && player.resources.wood >= BUILDINGS.dojo.cost.wood) {
      if (this.tryBuildNear(sim, basePos, 'dojo', 10, 19, villagers)) return;
    }

    // 5. Mining Camp near gold / stone
    const desiredMiningCamps = player.age >= 3 ? 2 : 1;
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
    const desiredFarms = nearbyBerries === 0 ? Math.min(6, Math.ceil(villagers.length * 0.4)) : 2;
    const farmWoodCost = Math.round(BUILDINGS.farm.cost.wood * CIVS[player.civ].modifiers.farmCostMultiplier);
    if (activeFarms < desiredFarms && villagers.length >= 6 && player.resources.wood >= farmWoodCost + 30) {
      const mill = myBuildings.find((b) => b.kind === 'mill' && b.isConstructed);
      const farmAnchor = mill ? { x: mill.x, z: mill.z } : basePos;
      if (this.tryBuildNear(sim, farmAnchor, 'farm', 4.5, 11.5, villagers)) return;
    }

    // 7. Age 2+ (Heian Era): Archery Dojo, Swordsmith Forge, Stable, Shinto Shrine, Watch Tower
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
      if (
        countKind('watch_tower') < (this.difficulty === 'hard' ? 2 : 1) &&
        player.resources.stone >= BUILDINGS.watch_tower.cost.stone &&
        player.resources.wood >= BUILDINGS.watch_tower.cost.wood
      ) {
        const forwardPos: Vec2 = {
          x: basePos.x + (map.playerBase.x - basePos.x) * 0.16,
          z: basePos.z + (map.playerBase.z - basePos.z) * 0.16,
        };
        if (this.tryBuildNear(sim, forwardPos, 'watch_tower', 2, 10, villagers)) return;
      }
    }

    // 8. Age 3+ (Kamakura / Sengoku Era): Shogunate Castle
    if (player.age >= 3) {
      if (countKind('castle') === 0 && player.resources.stone >= BUILDINGS.castle.cost.stone) {
        const castleAnchor: Vec2 = {
          x: basePos.x + (map.playerBase.x - basePos.x) * 0.14,
          z: basePos.z + (map.playerBase.z - basePos.z) * 0.14,
        };
        if (this.tryBuildNear(sim, castleAnchor, 'castle', 4, 14, villagers)) return;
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
    const damaged = myBuildings.find((b) => b.isConstructed && b.hp < b.maxHp * 0.75);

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

    for (const v of idleVillagers) {
      if (damaged && v.hp > 15 && Math.hypot(v.x - damaged.x, v.z - damaged.z) < 22) {
        sim.issueRepair([v.id], damaged.id);
        continue;
      }

      const totalAssigned = counts.wood + counts.food + counts.gold + counts.stone + 1;
      const foodTarget = player.age === 1 ? 0.48 : player.age === 2 ? 0.38 : 0.32;
      const woodTarget = player.age === 1 ? 0.38 : player.age === 2 ? 0.32 : 0.25;
      const goldTarget = player.age === 1 ? 0.08 : player.age === 2 ? 0.2 : 0.28;
      const stoneTarget = player.age === 1 ? 0.06 : player.age === 2 ? 0.1 : 0.15;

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
    militaryCount: number
  ): void {
    const player = snap.players[this.team];
    if (militaryCount >= this.profile.maxMilitaryCap) return;
    if (player.population >= player.popCap) return;

    const nextAge = AGE_TECH_BY_CURRENT_AGE[player.age];
    if (
      nextAge &&
      player.ageUpInProgress === null &&
      player.population >= nextAge.minPopulation &&
      player.resources.food > nextAge.cost.food * 0.72 &&
      militaryCount >= 5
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

    // Castle elite units: Ozutsu Siege Cannon (Age 4) & Daimyo Warlord (Age 3)
    if (castle) {
      if (player.age >= 4 && canQueueUnit(castle, 'ozutsu')) return;
      if (player.age >= 3 && canQueueUnit(castle, 'daimyo')) return;
    }

    const roll = (snap.tick + this.waveCounter) % 6;
    if (roll === 0 && canQueueUnit(stable, 'cavalry')) return;
    if (roll === 1) {
      if (player.age >= 4 && canQueueUnit(archery, 'teppo')) return;
      if (canQueueUnit(archery, 'yumi')) return;
    }
    if (roll === 2 && player.age >= 3 && canQueueUnit(shrine, 'sohei')) return;
    if (roll === 3 && player.age >= 3 && canQueueUnit(dojo, 'shinobi')) return;

    if (dojo) {
      if (player.age >= 4 && (snap.tick % 3 === 0) && canQueueUnit(dojo, 'teppo')) return;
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

  private handleAttackWaves(
    sim: SimCommandHost,
    snap: SimSnapshot,
    map: MapData,
    basePos: Vec2,
    military: UnitEntity[],
    enemyBuildings: BuildingEntity[],
    enemyUnits: UnitEntity[]
  ): void {
    const timeSinceWave = snap.elapsedSeconds - this.lastWaveTime;
    const requiredInterval = this.waveCounter === 0 ? this.profile.firstWaveDelay : this.profile.waveInterval;
    if (timeSinceWave < requiredInterval) return;

    const readyUnits = military.filter((u) => u.order.kind === 'idle' || u.order.kind === 'patrol');
    if (readyUnits.length < this.profile.waveSize) return;

    this.lastWaveTime = snap.elapsedSeconds;
    this.waveCounter++;

    const enemyTC = enemyBuildings.find((b) => b.kind === 'town_center') ?? enemyBuildings[0];
    const targetPos: Vec2 = enemyTC
      ? { x: enemyTC.x, z: enemyTC.z }
      : enemyUnits[0]
        ? { x: enemyUnits[0].x, z: enemyUnits[0].z }
        : map.playerBase;

    const ford = map.fords[this.waveCounter % Math.max(1, map.fords.length)];
    const raidIds = readyUnits.map((u) => u.id);

    if (ford && Math.hypot(basePos.x - targetPos.x, basePos.z - targetPos.z) > 45) {
      const flankX = targetPos.x * 0.75 + ford.x * 0.25;
      const flankZ = targetPos.z * 0.75 + ford.z * 0.25;
      sim.issueMove(raidIds, flankX, flankZ, true);
    } else {
      sim.issueMove(raidIds, targetPos.x, targetPos.z, true);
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
