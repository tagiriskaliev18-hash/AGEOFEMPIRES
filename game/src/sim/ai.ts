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
  type CivId,
  type DifficultyLevel,
  type GameConfig,
  type PlayableTeamId,
  type ResourceKind,
  type ResourceNode,
  type Resources,
  type SacredSiteEntity,
  type SimSnapshot,
  type TeamId,
  type TechId,
  type UnitEntity,
  type UnitKind,
  type Vec2,
} from '../data/types.ts';
import { UNITS } from '../data/units.ts';
import { MAP_HALF, type MapData } from './mapGen.ts';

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
  isVisibleToTeam?(team: TeamId, x: number, z: number): boolean;
  callTownGuards?(team: TeamId, buildingId?: number): { ok: boolean; count: number; reason?: string };
  issueGarrison?(unitIds: number[], buildingId: number): void;
  issueUngarrison?(buildingId: number): void;
  castHeroSkill?(
    team: TeamId,
    heroUnitId: number,
    slot: 0 | 1 | 2 | 3,
    targetX?: number,
    targetZ?: number,
    targetUnitId?: number
  ): unknown;
}

interface DifficultyProfile {
  tickInterval: number;
  villagerCap: number;
  waveInterval: number;
  waveSize: number;
  ecoMultiplier: number;
  maxMilitaryCap: number;
  firstWaveDelay: number;
  useMicro: boolean;
  useKiting: boolean;
  useRetreat: boolean;
  useFlanking: boolean;
  useHarass: boolean;
  useGarrison: boolean;
  useHeroSkills: boolean;
  useMarket: boolean;
  huntTreasures: boolean;
}

const DIFFICULTY_PROFILES: Record<DifficultyLevel, DifficultyProfile> = {
  easy: {
    tickInterval: 2.0,
    villagerCap: 16,
    waveInterval: 105,
    waveSize: 6,
    ecoMultiplier: 0.85,
    maxMilitaryCap: 20,
    firstWaveDelay: 175,
    useMicro: false,
    useKiting: false,
    useRetreat: false,
    useFlanking: false,
    useHarass: false,
    useGarrison: false,
    useHeroSkills: false,
    useMarket: false,
    huntTreasures: false,
  },
  normal: {
    tickInterval: 1.0,
    villagerCap: 28,
    waveInterval: 68,
    waveSize: 10,
    ecoMultiplier: 1.0,
    maxMilitaryCap: 40,
    firstWaveDelay: 105,
    useMicro: true,
    useKiting: true,
    useRetreat: true,
    useFlanking: true,
    useHarass: false,
    useGarrison: true,
    useHeroSkills: true,
    useMarket: true,
    huntTreasures: true,
  },
  hard: {
    tickInterval: 0.6,
    villagerCap: 40,
    waveInterval: 46,
    waveSize: 13,
    ecoMultiplier: 1.0,
    maxMilitaryCap: 60,
    firstWaveDelay: 75,
    useMicro: true,
    useKiting: true,
    useRetreat: true,
    useFlanking: true,
    useHarass: true,
    useGarrison: true,
    useHeroSkills: true,
    useMarket: true,
    huntTreasures: true,
  },
};

export function getAIDifficultyEcoMultiplier(difficulty: DifficultyLevel): number {
  return DIFFICULTY_PROFILES[difficulty].ecoMultiplier;
}

interface RememberedBuilding {
  id: number;
  kind: BuildingKind;
  x: number;
  z: number;
  team: TeamId;
  lastSeenAt: number;
}

interface RememberedUnit {
  id: number;
  kind: UnitKind;
  x: number;
  z: number;
  team: TeamId;
  lastSeenAt: number;
}

interface ThreatShares {
  cav: number;
  archer: number;
  inf: number;
  siege: number;
  demon: number;
  bldg: number;
}

type SquadRole = 'main_push' | 'harass_raid' | 'home_defense';
type SquadState = 'FORMING' | 'STAGING' | 'MARCHING' | 'ENGAGING' | 'RETREATING';

interface AISquad {
  id: number;
  role: SquadRole;
  state: SquadState;
  unitIds: number[];
  stagingPoint: Vec2;
  targetPos: Vec2;
  stateEnteredAt: number;
  retreatUntil: number;
  lastOrderAt: number;
}

const UNIT_MEMORY_TTL = 40;
const MIDGAME_SCOUT_INTERVAL = 38;
const SAFE_RESOURCE_RADIUS = 52;

function clampCoord(v: number, margin = 6): number {
  const limit = MAP_HALF - margin;
  return v < -limit ? -limit : v > limit ? limit : v;
}

function isMapWalkable(map: MapData, x: number, z: number): boolean {
  if (map.isWater(x, z)) return false;
  const { cx, cz } = map.worldToCell(x, z);
  const idx = cz * map.gridSize + cx;
  return (map.walkableStatic[idx] ?? 0) > 0;
}

function computeUnitCombatPower(kind: UnitKind, hp: number, maxHp: number): number {
  const st = UNITS[kind];
  if (!st || kind === 'villager') return 0;
  const hpFactor = 0.4 + 0.6 * Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
  let base = st.hp * 0.08 + st.attack * 2.2 * (st.burstCount ?? 1);
  if (st.isAltarHero) base *= 1.9;
  else if (kind === 'daimyo') base *= 1.6;
  else if (kind === 'ozutsu') base *= 1.5;
  else if (st.armorClasses.includes('demon')) base *= 1.35;
  else if (st.civOnly) base *= 1.2;
  return base * hpFactor;
}

class ScoutManager {
  public readonly rememberedBuildings = new Map<number, RememberedBuilding>();
  public readonly rememberedUnits = new Map<number, RememberedUnit>();
  public scoutUnitId: number | null = null;
  private lastDispatchAt = -100;
  private lastOrderAt = -100;
  private waypointIdx = 0;

  public updatePerception(
    sim: SimCommandHost,
    team: TeamId,
    snap: SimSnapshot
  ): {
    visibleHostiles: UnitEntity[];
    visibleEnemies: UnitEntity[];
    visibleEnemyBuildings: BuildingEntity[];
  } {
    const now = snap.elapsedSeconds;
    const isVisible = (x: number, z: number): boolean =>
      sim.isVisibleToTeam ? sim.isVisibleToTeam(team, x, z) : true;

    const visibleHostiles: UnitEntity[] = [];
    const visibleEnemies: UnitEntity[] = [];
    const seenUnitIds = new Set<number>();

    for (let i = 0; i < snap.units.length; i++) {
      const u = snap.units[i]!;
      if (
        u.team === team ||
        u.hp <= 0 ||
        u.garrisonedInId !== null ||
        (u.stealthTimer ?? 0) > 0 ||
        (!isPlayableTeam(u.team) && u.team !== NEUTRAL_TEAM_SHUMON)
      ) {
        continue;
      }
      if (!isVisible(u.x, u.z)) continue;
      visibleHostiles.push(u);
      seenUnitIds.add(u.id);
      if (isPlayableTeam(u.team)) {
        visibleEnemies.push(u);
        this.rememberedUnits.set(u.id, {
          id: u.id,
          kind: u.kind,
          x: u.x,
          z: u.z,
          team: u.team,
          lastSeenAt: now,
        });
      }
    }

    for (const [id, rec] of this.rememberedUnits) {
      if (now - rec.lastSeenAt > UNIT_MEMORY_TTL || (isVisible(rec.x, rec.z) && !seenUnitIds.has(id))) {
        this.rememberedUnits.delete(id);
      }
    }

    const visibleEnemyBuildings: BuildingEntity[] = [];
    const seenBldgIds = new Set<number>();
    for (let i = 0; i < snap.buildings.length; i++) {
      const b = snap.buildings[i]!;
      if (b.team === team || !isPlayableTeam(b.team) || b.hp <= 0) continue;
      if (!isVisible(b.x, b.z)) continue;
      visibleEnemyBuildings.push(b);
      seenBldgIds.add(b.id);
      this.rememberedBuildings.set(b.id, {
        id: b.id,
        kind: b.kind,
        x: b.x,
        z: b.z,
        team: b.team,
        lastSeenAt: now,
      });
    }

    for (const [id, rec] of this.rememberedBuildings) {
      if (isVisible(rec.x, rec.z) && !seenBldgIds.has(id)) {
        this.rememberedBuildings.delete(id);
      }
    }

    return { visibleHostiles, visibleEnemies, visibleEnemyBuildings };
  }

  public updateScout(
    sim: SimCommandHost,
    team: TeamId,
    snap: SimSnapshot,
    map: MapData,
    basePos: Vec2,
    military: UnitEntity[],
    visibleHostiles: UnitEntity[],
    underThreat: boolean
  ): void {
    const now = snap.elapsedSeconds;
    let scout =
      this.scoutUnitId !== null
        ? military.find((u) => u.id === this.scoutUnitId) ?? null
        : null;

    if (!scout) {
      this.scoutUnitId = null;
    } else if (now > 110 && now - this.lastDispatchAt > 26) {
      // Mid-game scout completes sweep and rejoins combat forces
      this.scoutUnitId = null;
      scout = null;
    }

    if (!scout && !underThreat) {
      const isEarlyWindow = now >= 12 && now <= 110;
      const isMidRefresh = now > 110 && now - this.lastDispatchAt >= MIDGAME_SCOUT_INTERVAL;
      if (isEarlyWindow || isMidRefresh) {
        const candidates = military.filter(
          (u) => !UNITS[u.kind].isAltarHero && u.kind !== 'daimyo' && u.kind !== 'ozutsu' && u.kind !== 'kansai_dragon'
        );
        const preferred =
          candidates.find(
            (u) =>
              (u.kind === 'cavalry' || u.kind === 'takeda_akazonae' || u.kind === 'shinobi' || u.kind === 'iga_jonin') &&
              (u.order.kind === 'idle' || u.order.kind === 'patrol')
          ) ??
          candidates.find(
            (u) =>
              u.kind === 'cavalry' || u.kind === 'takeda_akazonae' || u.kind === 'shinobi' || u.kind === 'iga_jonin'
          ) ??
          (isEarlyWindow
            ? candidates.find((u) => u.order.kind === 'idle' || u.order.kind === 'patrol') ?? candidates[0]
            : undefined);

        if (preferred) {
          this.scoutUnitId = preferred.id;
          this.lastDispatchAt = now;
          this.lastOrderAt = -100;
          scout = preferred;
        }
      }
    }

    if (!scout) return;

    const waypoints = this.buildScoutRoute(team, snap, map, basePos);
    if (waypoints.length === 0) return;
    const wp = waypoints[this.waypointIdx % waypoints.length]!;

    // Evade if a combat enemy gets close and scout is hurt or outnumbered
    const nearThreat = visibleHostiles.find(
      (eu) => eu.kind !== 'villager' && Math.hypot(eu.x - scout!.x, eu.z - scout!.z) < 10
    );
    if (nearThreat && (scout.hp < scout.maxHp * 0.72 || now - this.lastOrderAt > 3)) {
      this.waypointIdx = (this.waypointIdx + 1) % waypoints.length;
      const nextWp = waypoints[this.waypointIdx]!;
      sim.issueMove([scout.id], nextWp.x, nextWp.z, false);
      this.lastOrderAt = now;
      return;
    }

    const distToWp = Math.hypot(scout.x - wp.x, scout.z - wp.z);
    if (distToWp < 10 || scout.order.kind === 'idle' || now - this.lastOrderAt >= 9) {
      if (distToWp < 10 || scout.order.kind === 'idle') {
        this.waypointIdx = (this.waypointIdx + 1) % waypoints.length;
      }
      const nextWp = waypoints[this.waypointIdx % waypoints.length]!;
      sim.issueMove([scout.id], nextWp.x, nextWp.z, false);
      this.lastOrderAt = now;
    }
  }

  private buildScoutRoute(team: TeamId, snap: SimSnapshot, map: MapData, basePos: Vec2): Vec2[] {
    const pts: Vec2[] = [];
    for (const t of snap.activeTeams) {
      if (t === team) continue;
      const p = snap.players[t];
      if (p?.defeated) continue;
      const bp = map.playerBases[t];
      if (!bp || Math.hypot(bp.x - basePos.x, bp.z - basePos.z) < 20) continue;
      // Orbit ~17m outside suspected enemy base center to spot buildings without suiciding under TC
      const dx = basePos.x - bp.x;
      const dz = basePos.z - bp.z;
      const len = Math.hypot(dx, dz) || 1;
      const sx = clampCoord(bp.x + (dx / len) * 17, 10);
      const sz = clampCoord(bp.z + (dz / len) * 17, 10);
      pts.push(isMapWalkable(map, sx, sz) ? { x: sx, z: sz } : bp);
    }

    for (const tr of snap.treasures) {
      if (tr.claimed) continue;
      if (Math.hypot(tr.x - basePos.x, tr.z - basePos.z) <= 105) {
        const dx = basePos.x - tr.x;
        const dz = basePos.z - tr.z;
        const len = Math.hypot(dx, dz) || 1;
        pts.push({
          x: clampCoord(tr.x + (dx / len) * 7, 8),
          z: clampCoord(tr.z + (dz / len) * 7, 8),
        });
      }
    }

    for (const f of map.fords) {
      pts.push({ x: clampCoord(f.x, 8), z: clampCoord(f.z, 8) });
    }
    return pts;
  }
}

export class StrategicAI {
  private readonly team: TeamId;
  private readonly difficulty: DifficultyLevel;
  private readonly profile: DifficultyProfile;
  private readonly tickInterval: number;
  private readonly scout = new ScoutManager();
  private readonly mainSquad: AISquad;
  private readonly harassSquad: AISquad;
  private readonly defenseSquad: AISquad;
  private readonly individualRetreatingIds = new Set<number>();
  private accumTime = 0;
  private lastWaveTime = 0;
  private lastTreasureRaidTime = 0;
  private lastBaseDangerAt = -100;
  private waveCounter = 0;
  private buildOffsetAngle = 0;

  constructor(team: TeamId, difficulty: DifficultyLevel) {
    this.team = team;
    this.difficulty = difficulty;
    this.profile = DIFFICULTY_PROFILES[difficulty];
    this.tickInterval = this.profile.tickInterval;
    this.accumTime = ((team as number) % 4) * 0.22;

    this.mainSquad = {
      id: 1,
      role: 'main_push',
      state: 'FORMING',
      unitIds: [],
      stagingPoint: { x: 0, z: 0 },
      targetPos: { x: 0, z: 0 },
      stateEnteredAt: 0,
      retreatUntil: 0,
      lastOrderAt: -100,
    };
    this.harassSquad = {
      id: 2,
      role: 'harass_raid',
      state: 'FORMING',
      unitIds: [],
      stagingPoint: { x: 0, z: 0 },
      targetPos: { x: 0, z: 0 },
      stateEnteredAt: 0,
      retreatUntil: 0,
      lastOrderAt: -100,
    };
    this.defenseSquad = {
      id: 3,
      role: 'home_defense',
      state: 'FORMING',
      unitIds: [],
      stagingPoint: { x: 0, z: 0 },
      targetPos: { x: 0, z: 0 },
      stateEnteredAt: 0,
      retreatUntil: 0,
      lastOrderAt: -100,
    };
  }

  public update(dt: number, sim: SimCommandHost): void {
    this.accumTime += dt;
    if (this.accumTime < this.tickInterval) return;
    this.accumTime %= this.tickInterval;

    const snap = sim.getSnapshot();
    const player = snap.players[this.team];
    if (!player || player.defeated || snap.winner !== null) return;

    const map = sim.getMap();
    const allMyUnits = snap.units.filter((u) => u.team === this.team && u.hp > 0);
    const myUnits = allMyUnits.filter((u) => u.garrisonedInId === null);
    const myBuildings = snap.buildings.filter((b) => b.team === this.team && b.hp > 0);

    // Fog-gated perception + scouted memory cache (NO maphack!)
    const { visibleHostiles, visibleEnemies, visibleEnemyBuildings } = this.scout.updatePerception(
      sim,
      this.team,
      snap
    );

    const tc = myBuildings.find((b) => b.kind === 'town_center' && b.isConstructed) ?? myBuildings[0];
    const basePos: Vec2 = tc
      ? { x: tc.x, z: tc.z }
      : isPlayableTeam(this.team) && map.playerBases[this.team as PlayableTeamId]
        ? map.playerBases[this.team as PlayableTeamId]!
        : map.aiBase;

    const primaryEnemyBase = this.pickPrimaryEnemyTargetPos(
      snap,
      basePos,
      map,
      visibleEnemyBuildings,
      visibleEnemies
    );

    const allVillagerCount = allMyUnits.filter((u) => u.kind === 'villager').length;
    const villagers = myUnits.filter((u) => u.kind === 'villager');
    const military = myUnits.filter((u) => u.kind !== 'villager');
    const inSunmoPeace = snap.sunmoPeaceTimer > 0;

    // 1. Immediate Base Defense (Garrison shelter + Emergency Town Guards + Attack-Move Defense)
    const underThreat = inSunmoPeace
      ? false
      : this.handleDefense(sim, snap, basePos, myBuildings, military, villagers, visibleHostiles);

    // 2. Dedicated ScoutManager (early game t=12..110s + midgame 38s refresh)
    this.scout.updateScout(sim, this.team, snap, map, basePos, military, visibleHostiles, underThreat);

    // 3. Tactical Combat Micro & Altar Hero Skill Casting
    if (!inSunmoPeace && this.profile.useMicro) {
      this.handleTacticalMicro(
        sim,
        basePos,
        myBuildings,
        military,
        visibleHostiles,
        visibleEnemyBuildings
      );
    }
    if (!inSunmoPeace && this.profile.useHeroSkills) {
      this.handleHeroSkills(sim, snap, myUnits, visibleHostiles);
    }

    // 4. Celestial Brush Powers in decisive engagements
    if (!inSunmoPeace) {
      this.handleBrushPowers(sim, snap, myUnits, visibleEnemies);
    }

    // 5. Smart Market Economy Balancing (sell excess, buy bottlenecks)
    if (this.profile.useMarket) {
      this.handleMarketBalancing(sim, snap, myBuildings);
    }

    // 6. Era Advancement & Comprehensive Per-Era Technologies (incl. Hero Altar techs)
    this.handleAgesAndTechs(sim, snap, myBuildings, allVillagerCount);

    // 7. Train Villagers (Nomin)
    this.handleVillagerTraining(sim, snap, myBuildings, allVillagerCount);

    // 8. Construct Strategic Infrastructure (Houses, Dynamic Camps, Farms, Military, Hero Altar, 2nd TC, Fortifications)
    this.handleBuildingConstruction(
      sim,
      snap,
      map,
      basePos,
      primaryEnemyBase,
      myBuildings,
      villagers,
      allVillagerCount
    );

    // 9. Dynamic Villager Economy (Deer hunting, safe <=52m gathering, proactive repair)
    this.handleVillagers(sim, snap, basePos, myBuildings, villagers);

    // 10. Full Weighted Counter-Composition Military Production (uncapped UUs up to 40%, Altar Heroes, never freeze under attack)
    this.handleMilitaryTraining(
      sim,
      snap,
      myBuildings,
      military,
      visibleEnemies,
      visibleEnemyBuildings,
      underThreat
    );

    // 11. Treasure Shrine Hunting (hunting animals is allowed even during Gift of Sunmo!)
    if (!underThreat && this.profile.huntTreasures) {
      this.handleTreasureHunting(sim, snap, basePos, military);
    }

    // 12. Persistent AISquad Anti-Trickle Wave System (FORMING -> STAGING -> MARCHING -> ENGAGING -> RETREATING)
    if (!inSunmoPeace) {
      this.handleSquadWaves(
        sim,
        snap,
        map,
        basePos,
        primaryEnemyBase,
        myBuildings,
        military,
        visibleHostiles,
        visibleEnemyBuildings,
        underThreat
      );
    }
  }

  private pickPrimaryEnemyTargetPos(
    snap: SimSnapshot,
    basePos: Vec2,
    map: MapData,
    visibleEnemyBuildings: BuildingEntity[],
    visibleEnemies: UnitEntity[]
  ): Vec2 {
    let best: Vec2 | null = null;
    let bestDist = Infinity;

    for (const eb of visibleEnemyBuildings) {
      if (eb.kind !== 'town_center') continue;
      const d = Math.hypot(eb.x - basePos.x, eb.z - basePos.z);
      if (d < bestDist) {
        bestDist = d;
        best = { x: eb.x, z: eb.z };
      }
    }
    if (best) return best;

    for (const rb of this.scout.rememberedBuildings.values()) {
      if (rb.kind !== 'town_center') continue;
      const d = Math.hypot(rb.x - basePos.x, rb.z - basePos.z);
      if (d < bestDist) {
        bestDist = d;
        best = { x: rb.x, z: rb.z };
      }
    }
    if (best) return best;

    for (const eb of visibleEnemyBuildings) {
      const d = Math.hypot(eb.x - basePos.x, eb.z - basePos.z);
      if (d < bestDist) {
        bestDist = d;
        best = { x: eb.x, z: eb.z };
      }
    }
    if (best) return best;

    for (const rb of this.scout.rememberedBuildings.values()) {
      const d = Math.hypot(rb.x - basePos.x, rb.z - basePos.z);
      if (d < bestDist) {
        bestDist = d;
        best = { x: rb.x, z: rb.z };
      }
    }
    if (best) return best;

    if (visibleEnemies[0]) return { x: visibleEnemies[0].x, z: visibleEnemies[0].z };
    for (const ru of this.scout.rememberedUnits.values()) {
      return { x: ru.x, z: ru.z };
    }

    // Fallback to known starting clan positions on map (excluding defeated/self)
    for (const t of snap.activeTeams) {
      if (t === this.team || snap.players[t]?.defeated) continue;
      const bp = map.playerBases[t];
      if (!bp) continue;
      const d = Math.hypot(bp.x - basePos.x, bp.z - basePos.z);
      if (d > 20 && d < bestDist) {
        bestDist = d;
        best = { x: bp.x, z: bp.z };
      }
    }
    return best ?? map.playerBase;
  }

  private handleDefense(
    sim: SimCommandHost,
    snap: SimSnapshot,
    basePos: Vec2,
    myBuildings: BuildingEntity[],
    military: UnitEntity[],
    villagers: UnitEntity[],
    visibleHostiles: UnitEntity[]
  ): boolean {
    const now = snap.elapsedSeconds;
    const player = snap.players[this.team];

    const threatUnits: UnitEntity[] = [];
    let enemyThreatAtBase = 0;

    for (const eu of visibleHostiles) {
      let minDist = Math.hypot(eu.x - basePos.x, eu.z - basePos.z);
      for (const b of myBuildings) {
        const dB = Math.hypot(eu.x - b.x, eu.z - b.z);
        if (dB < minDist) minDist = dB;
      }
      for (const v of villagers) {
        const dV = Math.hypot(eu.x - v.x, eu.z - v.z);
        if (dV < minDist) minDist = dV;
      }
      if (minDist < 24) {
        threatUnits.push(eu);
        enemyThreatAtBase += computeUnitCombatPower(eu.kind, eu.hp, eu.maxHp);
      }
    }

    if (threatUnits.length > 0) {
      this.lastBaseDangerAt = now;
    }

    // Villager shelter via garrison (or retreat toward base if garrison disabled/full)
    const shelters = myBuildings
      .filter(
        (b) =>
          b.isConstructed &&
          BUILDINGS[b.kind].garrisonCap > 0 &&
          b.garrisonedUnitIds.length < BUILDINGS[b.kind].garrisonCap
      )
      .sort((a, b) => {
        const prio = (k: BuildingKind) => (k === 'town_center' ? 0 : k === 'watch_tower' ? 1 : k === 'castle' ? 2 : 3);
        return prio(a.kind) - prio(b.kind);
      });

    const shelterLoad = new Map<number, number>();
    for (const s of shelters) {
      shelterLoad.set(s.id, s.garrisonedUnitIds.length);
    }

    for (const v of villagers) {
      if (v.order.kind === 'garrison') continue;
      let nearestDanger: UnitEntity | null = null;
      let dangerDist = 11;
      for (const eu of visibleHostiles) {
        if (eu.kind === 'villager') continue;
        const d = Math.hypot(eu.x - v.x, eu.z - v.z);
        if (d < dangerDist) {
          dangerDist = d;
          nearestDanger = eu;
        }
      }
      if (!nearestDanger) continue;

      if (this.profile.useGarrison && sim.issueGarrison && shelters.length > 0) {
        let bestShelter: BuildingEntity | null = null;
        let bestScore = Infinity;
        for (const s of shelters) {
          const load = shelterLoad.get(s.id) ?? 0;
          if (load >= BUILDINGS[s.kind].garrisonCap) continue;
          const d = Math.hypot(s.x - v.x, s.z - v.z);
          if (d < bestScore) {
            bestScore = d;
            bestShelter = s;
          }
        }
        if (bestShelter) {
          shelterLoad.set(bestShelter.id, (shelterLoad.get(bestShelter.id) ?? 0) + 1);
          sim.issueGarrison([v.id], bestShelter.id);
          continue;
        }
      }

      if (v.hp < v.maxHp * 0.88) {
        const dx = basePos.x - nearestDanger.x;
        const dz = basePos.z - nearestDanger.z;
        const len = Math.hypot(dx, dz) || 1;
        sim.issueMove([v.id], basePos.x + (dx / len) * 2.5, basePos.z + (dz / len) * 2.5, false);
      }
    }

    // Ungarrison once threat has been clear (>24m) for 6s
    if (threatUnits.length === 0 && now - this.lastBaseDangerAt >= 6 && sim.issueUngarrison) {
      for (const b of myBuildings) {
        if (b.garrisonedUnitIds.length > 0) {
          sim.issueUngarrison(b.id);
        }
      }
    }

    if (threatUnits.length === 0) {
      this.defenseSquad.unitIds = [];
      return false;
    }

    // Weighted threat centroid (prefer siege, daimyo, heroes, raiders)
    let sumW = 0;
    let cx = 0;
    let cz = 0;
    for (const eu of threatUnits) {
      const w =
        eu.kind === 'ozutsu' ? 3.0 : UNITS[eu.kind].isAltarHero || eu.kind === 'daimyo' ? 2.2 : 1.0;
      sumW += w;
      cx += eu.x * w;
      cz += eu.z * w;
    }
    const threatCentroid: Vec2 = {
      x: clampCoord(cx / Math.max(0.01, sumW), 6),
      z: clampCoord(cz / Math.max(0.01, sumW), 6),
    };

    // Compute local defender power (units within 34m of threat centroid + defensive fortifications)
    let localDefenderPower = 0;
    const defenders: UnitEntity[] = [];
    const activeOffensiveIds = new Set<number>();
    if (this.mainSquad.state === 'MARCHING' || this.mainSquad.state === 'ENGAGING') {
      for (const id of this.mainSquad.unitIds) activeOffensiveIds.add(id);
    }
    if (this.harassSquad.state === 'MARCHING' || this.harassSquad.state === 'ENGAGING') {
      for (const id of this.harassSquad.unitIds) activeOffensiveIds.add(id);
    }

    for (const u of military) {
      if (this.individualRetreatingIds.has(u.id)) continue;
      const distToThreat = Math.hypot(u.x - threatCentroid.x, u.z - threatCentroid.z);
      const distToBase = Math.hypot(u.x - basePos.x, u.z - basePos.z);
      const isAvailable =
        u.isTownGuard ||
        !activeOffensiveIds.has(u.id) ||
        distToBase < 38 ||
        distToThreat < 28;
      if (isAvailable && (distToBase < 42 || distToThreat < 34 || u.order.kind === 'idle' || u.order.kind === 'patrol')) {
        defenders.push(u);
        localDefenderPower += computeUnitCombatPower(u.kind, u.hp, u.maxHp);
      }
    }

    for (const b of myBuildings) {
      if (!b.isConstructed) continue;
      const d = Math.hypot(b.x - threatCentroid.x, b.z - threatCentroid.z);
      if (b.kind === 'castle' && d < 24) localDefenderPower += 65;
      else if (b.kind === 'watch_tower' && d < 20) localDefenderPower += 25;
      else if (b.kind === 'town_center' && d < 18) localDefenderPower += 25;
    }

    // Emergency Town Guards when overwhelmed or TC below 82% HP
    const tc = myBuildings.find((b) => b.kind === 'town_center' && b.isConstructed);
    if (
      tc &&
      sim.callTownGuards &&
      (player.townGuardCooldown ?? 0) <= 0.05 &&
      (enemyThreatAtBase > 1.25 * localDefenderPower || tc.hp < tc.maxHp * 0.82)
    ) {
      sim.callTownGuards(this.team, tc.id);
    }

    // Attack-move defenders to threat centroid (avoids tunnel-visioning a single kiting horseman)
    this.defenseSquad.unitIds = defenders.map((d) => d.id);
    this.defenseSquad.targetPos = threatCentroid;

    const toOrder = defenders.filter((d) => {
      if (d.order.kind === 'idle' || d.order.kind === 'patrol' || d.order.kind === 'move') return true;
      if (d.order.kind === 'attack_move' && d.order.targetPos) {
        return Math.hypot(d.order.targetPos.x - threatCentroid.x, d.order.targetPos.z - threatCentroid.z) > 9;
      }
      return false;
    });

    if (toOrder.length > 0) {
      sim.issueMove(
        toOrder.map((d) => d.id),
        threatCentroid.x,
        threatCentroid.z,
        true
      );
      this.defenseSquad.lastOrderAt = now;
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
    const healBuilding =
      myBuildings.find((b) => b.kind === 'shrine' && b.isConstructed) ??
      myBuildings.find((b) => b.kind === 'hero_altar' && b.isConstructed);
    const healAnchor: Vec2 = healBuilding ? { x: healBuilding.x, z: healBuilding.z } : basePos;

    // Prune healed/dead units from individual retreat tracker
    for (const id of this.individualRetreatingIds) {
      const u = military.find((m) => m.id === id);
      if (!u || u.hp >= u.maxHp * 0.68) {
        this.individualRetreatingIds.delete(id);
      }
    }

    if (enemyUnits.length === 0 && enemyBuildings.length === 0 && this.individualRetreatingIds.size === 0) {
      return;
    }

    for (const u of military) {
      const stats = UNITS[u.kind];

      // 1. Hero & Elite Preservation: retreat Altar Heroes, Daimyo & Sohei when HP < 32%
      const isHeroOrElite =
        stats.isAltarHero ||
        u.kind === 'daimyo' ||
        u.kind === 'sohei' ||
        u.kind === 'uesugi_yamabushi';
      const isValuableCav = u.kind === 'cavalry' || u.kind === 'takeda_akazonae';

      if ((isHeroOrElite && u.hp < u.maxHp * 0.32) || (isValuableCav && u.hp < u.maxHp * 0.22)) {
        this.individualRetreatingIds.add(u.id);
      }

      if (this.individualRetreatingIds.has(u.id)) {
        const dHome = Math.hypot(u.x - healAnchor.x, u.z - healAnchor.z);
        if (dHome > 8 && u.order.kind !== 'move') {
          sim.issueMove([u.id], healAnchor.x, healAnchor.z, false);
        }
        continue;
      }

      if (enemyUnits.length === 0 && enemyBuildings.length === 0) continue;

      // 2. Ranged Kiting (Yumi / Teppo / Tanegashima / Yamabushi step back if enemy melee rushes into point-blank range)
      if (
        this.profile.useKiting &&
        (u.kind === 'yumi' ||
          u.kind === 'teppo' ||
          u.kind === 'oda_tanegashima' ||
          u.kind === 'uesugi_yamabushi')
      ) {
        const closeMelee = enemyUnits.find(
          (eu) =>
            !UNITS[eu.kind].projectileKind &&
            eu.kind !== 'villager' &&
            Math.hypot(eu.x - u.x, eu.z - u.z) < 4.5
        );
        if (closeMelee && u.attackCooldown > 0.32) {
          const ax = u.x - closeMelee.x;
          const az = u.z - closeMelee.z;
          const len = Math.hypot(ax, az) || 1;
          sim.issueMove(
            [u.id],
            clampCoord(u.x + (ax / len) * 5.2, 5),
            clampCoord(u.z + (az / len) * 5.2, 5),
            false
          );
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
        (u.kind === 'yumi' ||
          u.kind === 'teppo' ||
          u.kind === 'oda_tanegashima' ||
          u.kind === 'shinobi' ||
          u.kind === 'iga_jonin') &&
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
              ? 52
              : eu.kind === 'sohei' || eu.kind === 'uesugi_yamabushi'
                ? 44
                : eu.kind === 'oda_tanegashima' || eu.kind === 'teppo' || eu.kind === 'yumi'
                  ? 36
                  : eu.kind === 'daimyo' || UNITS[eu.kind].isAltarHero
                    ? 34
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

  private handleHeroSkills(
    sim: SimCommandHost,
    _snap: SimSnapshot,
    myUnits: UnitEntity[],
    visibleHostiles: UnitEntity[]
  ): void {
    if (!sim.castHeroSkill) return;

    const hero = myUnits.find(
      (u) =>
        UNITS[u.kind].isAltarHero &&
        (u.stunTimer ?? 0) <= 0 &&
        u.grappledByAnimalId == null
    );
    if (!hero) return;

    const cds = hero.heroSkillCooldowns ?? [0, 0, 0, 0];
    const mana = hero.heroMana ?? 0;
    const isReady = (slot: 0 | 1 | 2 | 3, manaCost: number): boolean =>
      (cds[slot] ?? 0) <= 0.05 && mana >= manaCost;

    const findBestEnemyCluster = (
      maxDist: number,
      splashRad: number
    ): { x: number; z: number; count: number; bestUnit: UnitEntity } | null => {
      let best: { x: number; z: number; count: number; bestUnit: UnitEntity } | null = null;
      for (const eu of visibleHostiles) {
        const dHero = Math.hypot(eu.x - hero.x, eu.z - hero.z);
        if (dHero > maxDist) continue;
        const cluster = visibleHostiles.filter(
          (other) => Math.hypot(other.x - eu.x, other.z - eu.z) <= splashRad
        );
        if (!best || cluster.length > best.count) {
          best = {
            x: cluster.reduce((s, c) => s + c.x, 0) / cluster.length,
            z: cluster.reduce((s, c) => s + c.z, 0) / cluster.length,
            count: cluster.length,
            bestUnit: eu,
          };
        }
      }
      return best;
    };

    const nearEnemies16 = visibleHostiles.filter((eu) => Math.hypot(eu.x - hero.x, eu.z - hero.z) <= 16);

    if (hero.kind === 'hero_onijutsu') {
      // Slot 3: Demonic Legion (105 mana) in major clashes
      if (isReady(3, 105) && nearEnemies16.length >= 3) {
        sim.castHeroSkill(this.team, hero.id, 3);
        return;
      }
      // Slot 1: Terracotta Horde (80 mana)
      if (isReady(1, 80) && nearEnemies16.length >= 2) {
        sim.castHeroSkill(this.team, hero.id, 1);
        return;
      }
      // Slot 0: Lava Fissure (50 mana)
      if (isReady(0, 50)) {
        const cluster = findBestEnemyCluster(14, 4.5);
        if (cluster && cluster.count >= 2) {
          sim.castHeroSkill(this.team, hero.id, 0, cluster.x, cluster.z);
          return;
        }
      }
      // Slot 2: Devour (0 mana) - eat high-value non-commander enemy within 14m
      if (isReady(2, 0)) {
        let bestVictim: UnitEntity | null = null;
        let bestScore = -Infinity;
        for (const eu of visibleHostiles) {
          if (
            eu.kind === 'daimyo' ||
            eu.kind === 'kansai_dragon' ||
            UNITS[eu.kind].isAltarHero ||
            eu.kind === 'villager'
          ) {
            continue;
          }
          const d = Math.hypot(eu.x - hero.x, eu.z - hero.z);
          if (d > 14.5) continue;
          const sc = eu.maxHp * 0.4 + UNITS[eu.kind].attack * 2 - d * 4;
          if (sc > bestScore) {
            bestScore = sc;
            bestVictim = eu;
          }
        }
        if (bestVictim && (hero.hp < hero.maxHp * 0.9 || nearEnemies16.length >= 1)) {
          sim.castHeroSkill(this.team, hero.id, 2, bestVictim.x, bestVictim.z, bestVictim.id);
        }
      }
      return;
    }

    if (hero.kind === 'hero_dzumamoto') {
      const alliesNear12 = myUnits.filter((mu) => Math.hypot(mu.x - hero.x, mu.z - hero.z) <= 11.5);
      // Slot 1: Solar Transcendence (75 mana, 5s invulnerability aura)
      if (
        isReady(1, 75) &&
        nearEnemies16.length >= 2 &&
        (alliesNear12.length >= 2 || hero.hp < hero.maxHp * 0.58)
      ) {
        sim.castHeroSkill(this.team, hero.id, 1);
        return;
      }
      // Slot 0: Orbs of Harmony (45 mana, mass heal)
      const woundedAllies = myUnits.filter(
        (mu) => mu.hp < mu.maxHp * 0.8 && Math.hypot(mu.x - hero.x, mu.z - hero.z) <= 14.5
      );
      if (isReady(0, 45) && woundedAllies.length >= 2) {
        sim.castHeroSkill(this.team, hero.id, 0);
        return;
      }
      // Slot 3: Summon the Sun (105 mana) in big battle
      if (isReady(3, 105) && nearEnemies16.length >= 4 && alliesNear12.length >= 2) {
        sim.castHeroSkill(this.team, hero.id, 3);
        return;
      }
      // Slot 2: Eclipse Curse (50 mana, -38% dmg & slow)
      if (isReady(2, 50)) {
        const cluster = findBestEnemyCluster(16, 8.5);
        if (cluster && cluster.count >= 2) {
          sim.castHeroSkill(this.team, hero.id, 2, cluster.x, cluster.z);
        }
      }
      return;
    }

    if (hero.kind === 'hero_shiro') {
      const separated = (hero.shiroDismountedTimer ?? 0) > 0.05;
      // Slot 3: Dragon Separation (100 mana)
      if (!separated && isReady(3, 100) && nearEnemies16.length >= 3) {
        sim.castHeroSkill(this.team, hero.id, 3);
        return;
      }
      // Slot 1: Kansai Fireball (55 mana)
      if (isReady(1, 55)) {
        const cluster = findBestEnemyCluster(17, 3.8);
        if (cluster && cluster.count >= 2) {
          sim.castHeroSkill(this.team, hero.id, 1, cluster.x, cluster.z);
          return;
        }
      }
      // Slot 2: Hail of Arrows (50 mana)
      if (isReady(2, 50)) {
        const cluster = findBestEnemyCluster(16.5, 4.4);
        if (cluster && cluster.count >= 2) {
          sim.castHeroSkill(this.team, hero.id, 2, cluster.x, cluster.z);
          return;
        }
      }
      // Slot 0: Celestial Flight (40 mana) when escaping low HP or crossing terrain
      if (!separated && isReady(0, 40) && (hero.hp < hero.maxHp * 0.42 || (hero.order.kind === 'move' && nearEnemies16.length === 0))) {
        sim.castHeroSkill(this.team, hero.id, 0);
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
    const freeTc = myBuildings.find(
      (b) => b.kind === 'town_center' && b.isConstructed && b.queue.length === 0
    );

    if (freeTc && player.ageUpInProgress === null) {
      const nextAge = AGE_TECH_BY_CURRENT_AGE[player.age];
      const minVillsForAge = player.age === 1 ? 6 : 8;
      if (
        nextAge &&
        villagerCount >= minVillsForAge &&
        player.population >= nextAge.minPopulation &&
        this.canAfford(player.resources, nextAge.cost)
      ) {
        sim.queueAgeUp(freeTc.id, nextAge.id);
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
      // Era 2 upgrades + Hero Altar
      'bamboo_forestry',
      'tamahagane',
      'oyoroi_armor',
      'yumi_archery',
      'hero_vitality_1',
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
      'hero_mastery_1',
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
      'hero_ascension_2',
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

    const tcs = myBuildings.filter((b) => b.kind === 'town_center' && b.isConstructed && b.queue.length < 2);
    for (const tc of tcs) {
      if (villagerCount >= this.profile.villagerCap) break;
      if (sim.queueUnit(tc.id, 'villager')) {
        villagerCount++;
      }
    }
  }

  private handleBuildingConstruction(
    sim: SimCommandHost,
    snap: SimSnapshot,
    _map: MapData,
    basePos: Vec2,
    primaryEnemyBase: Vec2,
    myBuildings: BuildingEntity[],
    villagers: UnitEntity[],
    allVillagerCount: number
  ): void {
    const player = snap.players[this.team];
    const hasDemonBarracks = myBuildings.some((b) => b.kind === 'demon_barracks');

    // Assign 2-3 builders for major buildings (castle/town_center), 1 for regular buildings
    const unconstructed = myBuildings.filter((b) => !b.isConstructed);
    for (const ub of unconstructed) {
      const assignedBuilders = villagers.filter(
        (v) => (v.order.kind === 'build' || v.order.kind === 'repair') && v.order.targetId === ub.id
      );
      const desiredBuilders =
        ub.kind === 'castle' || ub.kind === 'town_center'
          ? villagers.length >= 8
            ? 3
            : Math.min(2, villagers.length)
          : 1;
      if (assignedBuilders.length < desiredBuilders && villagers.length > 0) {
        const needed = desiredBuilders - assignedBuilders.length;
        const candidates = villagers
          .filter((v) => v.order.kind !== 'build' && v.order.kind !== 'repair' && v.order.kind !== 'garrison')
          .sort(
            (a, b) =>
              Math.hypot(a.x - ub.x, a.z - ub.z) +
              (a.order.kind === 'idle' ? 0 : 10) -
              (Math.hypot(b.x - ub.x, b.z - ub.z) + (b.order.kind === 'idle' ? 0 : 10))
          )
          .slice(0, needed);
        if (candidates.length > 0) {
          sim.issueRepair(
            candidates.map((c) => c.id),
            ub.id
          );
        }
      }
    }

    if (villagers.length === 0) return;

    const countKind = (kind: BuildingKind): number => myBuildings.filter((b) => b.kind === kind).length;
    const hasUnderConstruction = (kind: BuildingKind): boolean =>
      myBuildings.some((b) => b.kind === kind && !b.isConstructed);

    const dropoffAnchors: Vec2[] = myBuildings
      .filter(
        (b) =>
          b.kind === 'town_center' ||
          b.kind === 'lumber_camp' ||
          b.kind === 'mining_camp' ||
          b.kind === 'mill'
      )
      .map((b) => ({ x: b.x, z: b.z }));
    if (dropoffAnchors.length === 0) dropoffAnchors.push(basePos);

    // 1. Minka House ahead of pop cap (expand radius up to 36m so we never get pop-cap locked!)
    const nextAge = AGE_TECH_BY_CURRENT_AGE[player.age];
    const housesUnderWay = hasUnderConstruction('house');
    const needPopForAge =
      nextAge !== undefined && player.popCap < Math.min(player.maxPopCap, nextAge.minPopulation + 3);
    const houseCost = this.getBuildingCost(player.civ, player.researchedTechs, 'house');
    if (
      (player.population >= player.popCap - 3 || needPopForAge) &&
      player.popCap < player.maxPopCap &&
      !housesUnderWay &&
      this.canAfford(player.resources, houseCost)
    ) {
      if (this.tryBuildNear(sim, basePos, 'house', 7, 20, villagers, 1, 36)) return;
    }

    // 2. Dynamic Lumber Camp: initial camp OR fresh camp when nearest wood > 16m from existing camps/TC
    const lumberCost = this.getBuildingCost(player.civ, player.researchedTechs, 'lumber_camp');
    if (
      !hasUnderConstruction('lumber_camp') &&
      countKind('lumber_camp') < 4 &&
      this.canAfford(player.resources, lumberCost)
    ) {
      const woodDropoffs = myBuildings.filter((b) => b.kind === 'town_center' || b.kind === 'lumber_camp');
      const woodNode = this.findNearestSafeResource(
        snap.resources,
        basePos,
        dropoffAnchors,
        (r) => r.resourceKind === 'wood',
        SAFE_RESOURCE_RADIUS
      );
      if (woodNode) {
        const minCampDist =
          woodDropoffs.length === 0
            ? Infinity
            : Math.min(...woodDropoffs.map((c) => Math.hypot(c.x - woodNode.x, c.z - woodNode.z)));
        if (countKind('lumber_camp') === 0 || minCampDist > 16) {
          if (this.tryBuildNear(sim, { x: woodNode.x, z: woodNode.z }, 'lumber_camp', 3.5, 9.5, villagers, 1, 16)) {
            return;
          }
        }
      }
    }

    // 3. Rice Granary (Mill)
    const millCost = this.getBuildingCost(player.civ, player.researchedTechs, 'mill');
    if (countKind('mill') === 0 && this.canAfford(player.resources, millCost)) {
      const berry = this.findNearestSafeResource(
        snap.resources,
        basePos,
        dropoffAnchors,
        (r) => r.resourceKind === 'food',
        SAFE_RESOURCE_RADIUS
      );
      const anchor = berry ? { x: berry.x, z: berry.z } : basePos;
      if (this.tryBuildNear(sim, anchor, 'mill', 3.5, 10, villagers, 1, 20)) return;
    }

    // 4. Dojo (Age 1+, scale to 2 in Age 3+ on normal/hard)
    const desiredDojos = player.age >= 3 && this.difficulty !== 'easy' ? 2 : 1;
    const dojoCost = this.getBuildingCost(player.civ, player.researchedTechs, 'dojo');
    if (countKind('dojo') < desiredDojos && this.canAfford(player.resources, dojoCost)) {
      if (this.tryBuildNear(sim, basePos, 'dojo', 9, 20, villagers, 1, 36)) return;
    }

    // 5. Dynamic Mining Camp: initial camp OR fresh camp when nearest gold/stone > 16m from existing camps/TC
    const miningCost = this.getBuildingCost(player.civ, player.researchedTechs, 'mining_camp');
    if (
      !hasUnderConstruction('mining_camp') &&
      countKind('mining_camp') < 4 &&
      allVillagerCount >= 6 &&
      this.canAfford(player.resources, miningCost)
    ) {
      const mineDropoffs = myBuildings.filter((b) => b.kind === 'town_center' || b.kind === 'mining_camp');
      const preferStone = countKind('mining_camp') === 1 && player.age >= 2;
      const mineNode =
        this.findNearestSafeResource(
          snap.resources,
          basePos,
          dropoffAnchors,
          (r) => r.resourceKind === (preferStone ? 'stone' : 'gold'),
          SAFE_RESOURCE_RADIUS
        ) ??
        this.findNearestSafeResource(
          snap.resources,
          basePos,
          dropoffAnchors,
          (r) => r.resourceKind === 'gold' || r.resourceKind === 'stone',
          SAFE_RESOURCE_RADIUS
        );
      if (mineNode) {
        const minCampDist =
          mineDropoffs.length === 0
            ? Infinity
            : Math.min(...mineDropoffs.map((c) => Math.hypot(c.x - mineNode.x, c.z - mineNode.z)));
        if (countKind('mining_camp') === 0 || minCampDist > 16) {
          if (this.tryBuildNear(sim, { x: mineNode.x, z: mineNode.z }, 'mining_camp', 3.5, 9.5, villagers, 1, 16)) {
            return;
          }
        }
      }
    }

    // 6. Rice Paddies (Farms)
    const activeFarms = myBuildings.filter((b) => b.kind === 'farm' && (b.foodRemaining ?? 0) > 0).length;
    const nearbyFoodNodes = snap.resources.filter(
      (r) => !r.depleted && r.resourceKind === 'food' && Math.hypot(r.x - basePos.x, r.z - basePos.z) < 28
    ).length;
    const desiredFarms = nearbyFoodNodes === 0 ? Math.min(9, Math.ceil(allVillagerCount * 0.42)) : 3;
    const farmCost = this.getBuildingCost(player.civ, player.researchedTechs, 'farm');
    if (
      activeFarms < desiredFarms &&
      allVillagerCount >= 6 &&
      player.resources.wood >= farmCost.wood + 25
    ) {
      const mill = myBuildings.find((b) => b.kind === 'mill' && b.isConstructed);
      const farmAnchor = mill ? { x: mill.x, z: mill.z } : basePos;
      if (this.tryBuildNear(sim, farmAnchor, 'farm', 4.5, 13, villagers, 1, 24)) return;
    }

    // 7. Age 2+ (Heian Era): Archery, Forge, Stable, Shrine, Hero Altar, Market, Watch Towers
    if (player.age >= 2) {
      const archeryCost = this.getBuildingCost(player.civ, player.researchedTechs, 'archery');
      if (countKind('archery') === 0 && this.canAfford(player.resources, archeryCost)) {
        if (this.tryBuildNear(sim, basePos, 'archery', 10, 21, villagers, 1, 36)) return;
      }
      const forgeCost = this.getBuildingCost(player.civ, player.researchedTechs, 'forge');
      if (countKind('forge') === 0 && this.canAfford(player.resources, forgeCost)) {
        if (this.tryBuildNear(sim, basePos, 'forge', 9, 18, villagers, 1, 36)) return;
      }
      const stableCost = this.getBuildingCost(player.civ, player.researchedTechs, 'stable');
      if (countKind('stable') === 0 && this.canAfford(player.resources, stableCost)) {
        if (this.tryBuildNear(sim, basePos, 'stable', 11, 22, villagers, 1, 36)) return;
      }
      const shrineCost = this.getBuildingCost(player.civ, player.researchedTechs, 'shrine');
      if (!hasDemonBarracks && countKind('shrine') === 0 && this.canAfford(player.resources, shrineCost)) {
        if (this.tryBuildNear(sim, basePos, 'shrine', 9, 19, villagers, 1, 36)) return;
      }
      // Build Hero Altar in Age 2+!
      const altarCost = this.getBuildingCost(player.civ, player.researchedTechs, 'hero_altar');
      if (countKind('hero_altar') === 0 && this.canAfford(player.resources, altarCost)) {
        if (this.tryBuildNear(sim, basePos, 'hero_altar', 9, 20, villagers, 1, 36)) return;
      }
      const marketCost = this.getBuildingCost(player.civ, player.researchedTechs, 'market');
      if (this.profile.useMarket && countKind('market') === 0 && this.canAfford(player.resources, marketCost)) {
        if (this.tryBuildNear(sim, basePos, 'market', 11, 23, villagers, 1, 36)) return;
      }
      const desiredTowers = this.difficulty === 'hard' ? 3 : this.difficulty === 'normal' ? 2 : 1;
      const towerCost = this.getBuildingCost(player.civ, player.researchedTechs, 'watch_tower');
      if (countKind('watch_tower') < desiredTowers && this.canAfford(player.resources, towerCost)) {
        const towardFactor = 0.16 + countKind('watch_tower') * 0.05;
        const forwardPos: Vec2 = {
          x: clampCoord(basePos.x + (primaryEnemyBase.x - basePos.x) * towardFactor, 12),
          z: clampCoord(basePos.z + (primaryEnemyBase.z - basePos.z) * towardFactor, 12),
        };
        if (this.tryBuildNear(sim, forwardPos, 'watch_tower', 3, 14, villagers, 1, 28)) return;
      }
    }

    // 8. Age 3+ (Kamakura / Sengoku Era): 2nd Town Center near contested Gold/Forest, Shogunate Castle & extra prod on Hard
    if (player.age >= 3) {
      const tcCost = this.getBuildingCost(player.civ, player.researchedTechs, 'town_center');
      if (
        countKind('town_center') < 2 &&
        !hasUnderConstruction('town_center') &&
        this.canAfford(player.resources, tcCost)
      ) {
        const expansionAnchor = this.pickExpansionTcAnchor(snap, basePos, primaryEnemyBase, myBuildings);
        if (expansionAnchor && this.tryBuildNear(sim, expansionAnchor, 'town_center', 4, 15, villagers, 2, 26)) {
          return;
        }
      }

      const castleCost = this.getBuildingCost(player.civ, player.researchedTechs, 'castle');
      if (countKind('castle') === 0 && this.canAfford(player.resources, castleCost)) {
        const castleAnchor: Vec2 = {
          x: clampCoord(basePos.x + (primaryEnemyBase.x - basePos.x) * 0.16, 14),
          z: clampCoord(basePos.z + (primaryEnemyBase.z - basePos.z) * 0.16, 14),
        };
        if (this.tryBuildNear(sim, castleAnchor, 'castle', 4, 16, villagers, 2, 34)) return;
      }

      const archeryCost = this.getBuildingCost(player.civ, player.researchedTechs, 'archery');
      if (
        this.difficulty === 'hard' &&
        countKind('archery') < 2 &&
        player.resources.wood >= archeryCost.wood + 110
      ) {
        if (this.tryBuildNear(sim, basePos, 'archery', 12, 24, villagers, 1, 36)) return;
      }

      const stableCost = this.getBuildingCost(player.civ, player.researchedTechs, 'stable');
      if (
        this.difficulty === 'hard' &&
        countKind('stable') < 2 &&
        player.resources.wood >= stableCost.wood + 140
      ) {
        if (this.tryBuildNear(sim, basePos, 'stable', 12, 24, villagers, 1, 36)) return;
      }
    }
  }

  private pickExpansionTcAnchor(
    snap: SimSnapshot,
    basePos: Vec2,
    primaryEnemyBase: Vec2,
    myBuildings: BuildingEntity[]
  ): Vec2 | null {
    const tcs = myBuildings.filter((b) => b.kind === 'town_center');
    let bestAnchor: Vec2 | null = null;
    let bestScore = -Infinity;

    for (let i = 0; i < snap.resources.length; i++) {
      const r = snap.resources[i]!;
      if (r.depleted || r.amount <= 0) continue;
      if (r.resourceKind !== 'gold' && r.resourceKind !== 'stone' && r.resourceKind !== 'wood') continue;

      const dHome = Math.hypot(r.x - basePos.x, r.z - basePos.z);
      if (dHome < 24 || dHome > 72) continue;

      // Don't overlap existing TC
      if (tcs.some((t) => Math.hypot(t.x - r.x, t.z - r.z) < 22)) continue;

      // Avoid building directly under known enemy base
      if (Math.hypot(r.x - primaryEnemyBase.x, r.z - primaryEnemyBase.z) < 30) continue;

      let tooCloseToKnownEnemy = false;
      for (const rb of this.scout.rememberedBuildings.values()) {
        if (Math.hypot(rb.x - r.x, rb.z - r.z) < 24) {
          tooCloseToKnownEnemy = true;
          break;
        }
      }
      if (tooCloseToKnownEnemy) continue;

      const kindBonus = r.resourceKind === 'gold' ? 40 : r.resourceKind === 'stone' ? 28 : 14;
      const sc = kindBonus - dHome * 0.45;
      if (sc > bestScore) {
        bestScore = sc;
        bestAnchor = { x: r.x, z: r.z };
      }
    }
    return bestAnchor;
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
        if (helper && Math.hypot(helper.x - criticalDamaged.x, helper.z - criticalDamaged.z) < 28) {
          sim.issueRepair([helper.id], criticalDamaged.id);
        }
      }
    }

    const damaged = myBuildings.find((b) => b.isConstructed && b.hp < b.maxHp * 0.78);
    const idleVillagers = villagers.filter((v) => v.order.kind === 'idle');
    if (idleVillagers.length === 0) return;

    const dropoffAnchors: Vec2[] = myBuildings
      .filter(
        (b) =>
          b.kind === 'town_center' ||
          b.kind === 'lumber_camp' ||
          b.kind === 'mining_camp' ||
          b.kind === 'mill'
      )
      .map((b) => ({ x: b.x, z: b.z }));
    if (dropoffAnchors.length === 0) dropoffAnchors.push(basePos);

    const foodAnchors: Vec2[] = myBuildings
      .filter((b) => b.kind === 'town_center' || b.kind === 'mill')
      .map((b) => ({ x: b.x, z: b.z }));
    if (foodAnchors.length === 0) foodAnchors.push(basePos);

    const counts: Record<ResourceKind, number> = { wood: 0, food: 0, gold: 0, stone: 0 };
    const deerHunters = new Map<number, number>();
    for (const v of villagers) {
      if (v.order.kind === 'attack_animal' && v.order.targetId !== undefined) {
        counts.food++;
        deerHunters.set(v.order.targetId, (deerHunters.get(v.order.targetId) ?? 0) + 1);
      } else if (v.order.kind === 'gather' || v.order.kind === 'return_resource') {
        if (v.carryKind) {
          counts[v.carryKind]++;
        } else if (v.order.targetId !== undefined) {
          const node = snap.resources.find((r) => r.id === v.order.targetId);
          if (node) counts[node.resourceKind]++;
          else {
            const farm = snap.buildings.find((b) => b.id === v.order.targetId && b.kind === 'farm');
            if (farm) counts.food++;
            else {
              const animal = snap.animals.find((a) => a.id === v.order.targetId && a.foodRemaining > 0);
              if (animal) {
                counts.food++;
                deerHunters.set(animal.id, (deerHunters.get(animal.id) ?? 0) + 1);
              }
            }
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

          // Hunt nearby Deer (< 24m from owned TC / Mill)
          let bestDeerId: number | null = null;
          let bestDeerDist = 24;
          for (let ai = 0; ai < snap.animals.length; ai++) {
            const a = snap.animals[ai]!;
            if (a.kind !== 'deer' || a.isSacred || a.foodRemaining <= 0) continue;
            if ((deerHunters.get(a.id) ?? 0) >= 3) continue;
            const anchorDist = Math.min(...foodAnchors.map((fa) => Math.hypot(a.x - fa.x, a.z - fa.z)));
            if (anchorDist <= 24) {
              const dV = Math.hypot(a.x - v.x, a.z - v.z);
              if (dV < bestDeerDist + 10 && anchorDist < bestDeerDist) {
                bestDeerDist = anchorDist;
                bestDeerId = a.id;
              }
            }
          }
          if (bestDeerId !== null) {
            sim.issueHuntAnimal([v.id], bestDeerId);
            deerHunters.set(bestDeerId, (deerHunters.get(bestDeerId) ?? 0) + 1);
            counts.food++;
            assigned = true;
            break;
          }
        }

        const node = this.findNearestSafeResource(
          snap.resources,
          { x: v.x, z: v.z },
          dropoffAnchors,
          (r) => r.resourceKind === g.kind,
          SAFE_RESOURCE_RADIUS
        );
        if (node) {
          sim.issueGather([v.id], node.id);
          counts[g.kind]++;
          assigned = true;
          break;
        }
      }

      if (!assigned) {
        const anyNode = this.findNearestSafeResource(
          snap.resources,
          basePos,
          dropoffAnchors,
          () => true,
          SAFE_RESOURCE_RADIUS
        );
        if (anyNode) {
          sim.issueGather([v.id], anyNode.id);
        }
      }
    }
  }

  private classifyEnemyThreats(
    visibleEnemies: UnitEntity[],
    visibleEnemyBuildings: BuildingEntity[]
  ): ThreatShares {
    let cav = 0;
    let archer = 0;
    let inf = 0;
    let siege = 0;
    let demon = 0;
    let bldg = 0;

    const seenUnitIds = new Set<number>();
    const addUnitThreat = (kind: UnitKind): void => {
      switch (kind) {
        case 'cavalry':
          cav += 1.1;
          break;
        case 'takeda_akazonae':
          cav += 1.6;
          break;
        case 'shumon_rider':
          cav += 0.9;
          break;
        case 'yumi':
          archer += 1.0;
          break;
        case 'teppo':
          archer += 1.3;
          break;
        case 'oda_tanegashima':
          archer += 1.6;
          break;
        case 'shinobi':
          archer += 1.0;
          break;
        case 'iga_jonin':
          archer += 1.4;
          break;
        case 'ashigaru':
          inf += 0.9;
          break;
        case 'samurai':
          inf += 1.2;
          break;
        case 'tokugawa_hatamoto':
          inf += 1.7;
          break;
        case 'daimyo':
          inf += 1.8;
          break;
        case 'sohei':
          inf += 1.0;
          break;
        case 'uesugi_yamabushi':
          archer += 1.2;
          inf += 0.6;
          break;
        case 'terracotta_warrior':
          inf += 0.7;
          break;
        case 'bandit_raider':
          inf += 0.8;
          break;
        case 'ozutsu':
          siege += 2.2;
          break;
        case 'hero_onijutsu':
          inf += 1.3;
          demon += 1.7;
          break;
        case 'hero_dzumamoto':
          archer += 1.2;
          inf += 0.8;
          break;
        case 'hero_shiro':
        case 'kansai_dragon':
          archer += 1.1;
          cav += 1.1;
          break;
        case 'demon_akuryo':
          demon += 1.5;
          break;
        case 'demon_jorogumo':
          demon += 1.7;
          inf += 0.7;
          break;
        case 'demon_ondeko':
          demon += 1.6;
          inf += 0.7;
          break;
        case 'demon_suuiba':
          demon += 1.7;
          cav += 0.8;
          break;
        default:
          break;
      }
    };

    for (const eu of visibleEnemies) {
      seenUnitIds.add(eu.id);
      addUnitThreat(eu.kind);
    }
    for (const ru of this.scout.rememberedUnits.values()) {
      if (seenUnitIds.has(ru.id)) continue;
      addUnitThreat(ru.kind);
    }

    const seenBldgIds = new Set<number>();
    const addBldgThreat = (kind: BuildingKind): void => {
      if (kind === 'castle') bldg += 3.0;
      else if (kind === 'watch_tower') bldg += 1.5;
      else if (kind === 'town_center') bldg += 2.0;
      else if (kind === 'wall' || kind === 'gate') bldg += 0.5;
    };

    for (const eb of visibleEnemyBuildings) {
      seenBldgIds.add(eb.id);
      addBldgThreat(eb.kind);
    }
    for (const rb of this.scout.rememberedBuildings.values()) {
      if (seenBldgIds.has(rb.id)) continue;
      addBldgThreat(rb.kind);
    }

    const total = cav + archer + inf + siege + demon;
    if (total <= 0.01) {
      return { cav: 0.25, archer: 0.25, inf: 0.35, siege: 0.05, demon: 0.1, bldg };
    }
    return {
      cav: cav / total,
      archer: archer / total,
      inf: inf / total,
      siege: siege / total,
      demon: demon / total,
      bldg,
    };
  }

  private handleMilitaryTraining(
    sim: SimCommandHost,
    snap: SimSnapshot,
    myBuildings: BuildingEntity[],
    military: UnitEntity[],
    visibleEnemies: UnitEntity[],
    visibleEnemyBuildings: BuildingEntity[],
    underThreat: boolean
  ): void {
    const player = snap.players[this.team];
    const hasDemonBarracks = myBuildings.some((b) => b.kind === 'demon_barracks');

    // Count active + queued military units accurately
    const unitCounts = new Map<UnitKind, number>();
    let queuedMilitary = 0;
    let hasQueuedHero = false;
    for (const u of military) {
      unitCounts.set(u.kind, (unitCounts.get(u.kind) ?? 0) + 1);
    }
    for (const b of myBuildings) {
      for (const q of b.queue) {
        if (q.kind === 'unit') {
          const uk = q.id as UnitKind;
          if (uk !== 'villager') {
            unitCounts.set(uk, (unitCounts.get(uk) ?? 0) + 1);
            queuedMilitary++;
            if (UNITS[uk].isAltarHero) hasQueuedHero = true;
          }
        }
      }
    }

    const totalMilitary = military.length + queuedMilitary;
    if (totalMilitary >= this.profile.maxMilitaryCap) return;
    if (player.population >= player.popCap) return;

    // Never freeze military training while saving for Age Up if under attack or engaging!
    const nextAge = AGE_TECH_BY_CURRENT_AGE[player.age];
    const savingForAgeSafe =
      !underThreat &&
      this.mainSquad.state !== 'ENGAGING' &&
      nextAge !== undefined &&
      player.ageUpInProgress === null &&
      player.population >= nextAge.minPopulation &&
      player.resources.food > nextAge.cost.food * 0.78 &&
      totalMilitary >= 7;
    if (savingForAgeSafe) return;

    const canQueueUnit = (b: BuildingEntity | undefined, kind: UnitKind): boolean => {
      if (!b || !b.isConstructed || b.queue.length >= 2) return false;
      const u = UNITS[kind];
      if (player.age < u.ageReq) return false;
      if (player.population + u.popCost > player.popCap) return false;
      if (
        hasDemonBarracks &&
        (kind === 'sohei' || kind === 'uesugi_yamabushi' || kind === 'hero_dzumamoto' || kind === 'hero_shiro')
      ) {
        return false;
      }
      const cost = this.getUnitCost(player.civ, kind);
      if (!this.canAfford(player.resources, cost)) return false;
      const ok = sim.queueUnit(b.id, kind);
      if (ok) {
        unitCounts.set(kind, (unitCounts.get(kind) ?? 0) + 1);
      }
      return ok;
    };

    // 1. Altar Hero training (Age 2+ at Hero Altar, strictly max 1)
    const altar = myBuildings.find((b) => b.kind === 'hero_altar' && b.isConstructed && b.queue.length < 2);
    const hasHero = hasQueuedHero || military.some((u) => UNITS[u.kind].isAltarHero);
    if (altar && !hasHero && player.age >= 2) {
      let heroKind: UnitKind =
        player.heroSavedKind && UNITS[player.heroSavedKind]?.isAltarHero
          ? player.heroSavedKind
          : player.civ === 'takeda' || player.civ === 'iga'
            ? 'hero_onijutsu'
            : player.civ === 'oda' && player.age >= 3
              ? 'hero_shiro'
              : 'hero_dzumamoto';
      if (hasDemonBarracks) heroKind = 'hero_onijutsu';
      if (heroKind === 'hero_shiro' && player.age < 3) heroKind = 'hero_dzumamoto';
      if (canQueueUnit(altar, heroKind)) return;
    }

    const threats = this.classifyEnemyThreats(visibleEnemies, visibleEnemyBuildings);
    const targetArmySize = Math.max(10, Math.min(this.profile.maxMilitaryCap, totalMilitary + 6));

    // 2. Clan Unique Unit (uncapped up to 40% of army!)
    const clanUnique = CIVS[player.civ].uniqueUnit;
    const uniqueCap = Math.max(4, Math.floor(this.profile.maxMilitaryCap * 0.4));
    const uniqueDesired =
      player.age >= 3 && !(hasDemonBarracks && clanUnique === 'uesugi_yamabushi')
        ? Math.min(uniqueCap, Math.ceil(targetArmySize * 0.36))
        : 0;

    // 3. Strategic capstones: Daimyo & Ozutsu
    const myDaimyo = unitCounts.get('daimyo') ?? 0;
    const desiredDaimyo = player.age >= 4 && totalMilitary >= 20 ? 2 : player.age >= 3 ? 1 : 0;
    const myOzutsu = unitCounts.get('ozutsu') ?? 0;
    const desiredOzutsu = player.age >= 4 ? (threats.bldg >= 2.5 ? 3 : 2) : 0;

    const castles = myBuildings.filter((b) => b.kind === 'castle' && b.isConstructed && b.queue.length < 2);
    const stables = myBuildings.filter((b) => b.kind === 'stable' && b.isConstructed && b.queue.length < 2);
    const archeries = myBuildings.filter((b) => b.kind === 'archery' && b.isConstructed && b.queue.length < 2);
    const shrines = myBuildings.filter((b) => b.kind === 'shrine' && b.isConstructed && b.queue.length < 2);
    const dojos = myBuildings.filter((b) => b.kind === 'dojo' && b.isConstructed && b.queue.length < 2);

    const findTrainer = (kind: UnitKind): BuildingEntity | undefined => {
      const st = UNITS[kind];
      const candidates = [st.trainedAt, ...(st.alsoTrainedAt ?? [])];
      for (const bk of candidates) {
        const list =
          bk === 'castle'
            ? castles
            : bk === 'stable'
              ? stables
              : bk === 'archery'
                ? archeries
                : bk === 'shrine'
                  ? shrines
                  : bk === 'dojo'
                    ? dojos
                    : [];
        const free = list.find((b) => b.queue.length < 2);
        if (free) return free;
      }
      return undefined;
    };

    if (castles.length > 0) {
      if (myDaimyo < desiredDaimyo) canQueueUnit(castles[0], 'daimyo');
      if (myOzutsu < desiredOzutsu) canQueueUnit(castles[0], 'ozutsu');
    }

    // Desired shares for combined-arms counter roster
    const shareAshigaru = 0.14 + threats.cav * 0.44 + (player.civ === 'oda' ? 0.08 : 0);
    const shareRanged = 0.18 + threats.inf * 0.42 + threats.demon * 0.14;
    const shareCav = 0.14 + (threats.archer + threats.siege) * 0.42 + (player.civ === 'takeda' ? 0.08 : 0);
    const shareSamurai = player.age >= 2 ? 0.18 + threats.inf * 0.16 : 0;
    const shareSohei =
      player.age >= 3 && !hasDemonBarracks
        ? 0.06 + threats.demon * 0.40 + threats.cav * 0.14 + (player.civ === 'uesugi' ? 0.08 : 0)
        : 0;
    const shareShinobi =
      player.age >= 3 ? 0.05 + (threats.archer + threats.siege) * 0.22 + (player.civ === 'iga' ? 0.10 : 0) : 0;

    const shareSum = shareAshigaru + shareRanged + shareCav + shareSamurai + shareSohei + shareShinobi || 1;
    const nonUniqueBudget = Math.max(4, targetArmySize - uniqueDesired);

    const desireList: Array<{ kind: UnitKind; desired: number }> = [
      { kind: clanUnique, desired: uniqueDesired },
      { kind: 'ashigaru', desired: Math.round((shareAshigaru / shareSum) * nonUniqueBudget) },
      { kind: 'cavalry', desired: player.age >= 2 ? Math.round((shareCav / shareSum) * nonUniqueBudget) : 0 },
      { kind: 'samurai', desired: player.age >= 2 ? Math.round((shareSamurai / shareSum) * nonUniqueBudget) : 0 },
      { kind: 'sohei', desired: Math.round((shareSohei / shareSum) * nonUniqueBudget) },
      { kind: 'shinobi', desired: Math.round((shareShinobi / shareSum) * nonUniqueBudget) },
    ];

    if (player.age >= 4) {
      const teppoWant = Math.ceil(((shareRanged / shareSum) * nonUniqueBudget) * 0.72);
      const yumiWant = Math.floor(((shareRanged / shareSum) * nonUniqueBudget) * 0.28);
      desireList.push({ kind: 'teppo', desired: teppoWant }, { kind: 'yumi', desired: yumiWant });
    } else if (player.age >= 2) {
      desireList.push({ kind: 'yumi', desired: Math.round((shareRanged / shareSum) * nonUniqueBudget) });
    }

    desireList.sort((a, b) => {
      const defA = a.desired - (unitCounts.get(a.kind) ?? 0);
      const defB = b.desired - (unitCounts.get(b.kind) ?? 0);
      return defB - defA;
    });

    // Queue up to 2 units across free buildings per tick for smooth macro scaling
    let queuedNow = 0;
    for (const item of desireList) {
      if (queuedNow >= 2) break;
      if (item.desired <= 0) continue;
      if ((unitCounts.get(item.kind) ?? 0) >= item.desired && totalMilitary + queuedNow >= 8) continue;
      const trainer = findTrainer(item.kind);
      if (trainer && canQueueUnit(trainer, item.kind)) {
        queuedNow++;
      }
    }

    // Fallback if primary deficits weren't affordable (e.g., low gold -> train ashigaru)
    if (queuedNow === 0) {
      const dojo = dojos[0];
      if (dojo && canQueueUnit(dojo, 'ashigaru')) return;
      const archery = archeries[0];
      if (archery && canQueueUnit(archery, 'yumi')) return;
      const stable = stables[0];
      if (stable) canQueueUnit(stable, 'cavalry');
    }
  }

  private handleTreasureHunting(
    sim: SimCommandHost,
    snap: SimSnapshot,
    basePos: Vec2,
    military: UnitEntity[]
  ): void {
    if (snap.elapsedSeconds - this.lastTreasureRaidTime < 45) return;
    if (this.mainSquad.state === 'MARCHING' || this.mainSquad.state === 'ENGAGING') return;

    const assignedElsewhere = new Set<number>();
    if (this.scout.scoutUnitId !== null) assignedElsewhere.add(this.scout.scoutUnitId);
    for (const id of this.individualRetreatingIds) assignedElsewhere.add(id);

    const idleSquad = military.filter(
      (u) =>
        !assignedElsewhere.has(u.id) &&
        !UNITS[u.kind].isAltarHero &&
        u.kind !== 'ozutsu' &&
        (u.order.kind === 'idle' || (this.mainSquad.state === 'FORMING' && this.mainSquad.unitIds.includes(u.id)))
    );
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

  private handleSquadWaves(
    sim: SimCommandHost,
    snap: SimSnapshot,
    map: MapData,
    basePos: Vec2,
    primaryEnemyBase: Vec2,
    myBuildings: BuildingEntity[],
    military: UnitEntity[],
    visibleHostiles: UnitEntity[],
    visibleEnemyBuildings: BuildingEntity[],
    underThreat: boolean
  ): void {
    const unitById = new Map<number, UnitEntity>();
    for (const u of military) unitById.set(u.id, u);

    const stagingPt = this.computeSafeStagingPoint(map, basePos, primaryEnemyBase);
    this.mainSquad.stagingPoint = stagingPt;
    this.harassSquad.stagingPoint = stagingPt;

    // 1. Prune dead / scout / retreating units from squads
    const isEligible = (id: number): boolean => {
      const u = unitById.get(id);
      if (!u) return false;
      if (id === this.scout.scoutUnitId) return false;
      if (this.individualRetreatingIds.has(id)) return false;
      if (underThreat && this.defenseSquad.unitIds.includes(id)) return false;
      return true;
    };
    this.mainSquad.unitIds = this.mainSquad.unitIds.filter(isEligible);
    this.harassSquad.unitIds = this.harassSquad.unitIds.filter(isEligible);

    // Track already assigned squad members
    const assigned = new Set<number>([
      ...this.mainSquad.unitIds,
      ...this.harassSquad.unitIds,
    ]);
    if (this.scout.scoutUnitId !== null) assigned.add(this.scout.scoutUnitId);
    for (const id of this.individualRetreatingIds) assigned.add(id);
    if (underThreat) {
      for (const id of this.defenseSquad.unitIds) assigned.add(id);
    }

    // 2. Assign newly trained / free combat units WITHOUT trickling into active attacks!
    const waitingAtStaging: number[] = [];
    for (const u of military) {
      if (assigned.has(u.id) || u.isTownGuard) continue;

      const isFastRaider =
        u.kind === 'cavalry' ||
        u.kind === 'takeda_akazonae' ||
        u.kind === 'shinobi' ||
        u.kind === 'iga_jonin' ||
        u.kind === 'demon_suuiba';

      if (
        this.profile.useHarass &&
        isFastRaider &&
        this.harassSquad.state === 'FORMING' &&
        this.harassSquad.unitIds.length < 4 &&
        this.mainSquad.unitIds.length >= 4
      ) {
        this.harassSquad.unitIds.push(u.id);
        assigned.add(u.id);
        continue;
      }

      if (this.mainSquad.state === 'FORMING' || this.mainSquad.state === 'STAGING') {
        this.mainSquad.unitIds.push(u.id);
        assigned.add(u.id);
      } else {
        // Hold new reinforcements safely at staging point so they NEVER trickle 1-by-1 across the map!
        if (Math.hypot(u.x - stagingPt.x, u.z - stagingPt.z) > 13 && u.order.kind === 'idle') {
          waitingAtStaging.push(u.id);
        }
      }
    }
    if (waitingAtStaging.length > 0 && !underThreat) {
      sim.issueMove(waitingAtStaging, stagingPt.x, stagingPt.z, true);
    }

    // 3. Advance Main Push Squad state machine
    const mainTargetSize =
      this.waveCounter === 0
        ? this.profile.waveSize
        : Math.min(this.profile.maxMilitaryCap - 4, this.profile.waveSize + Math.min(6, this.waveCounter * 2));

    this.stepSquad(
      sim,
      snap,
      map,
      basePos,
      primaryEnemyBase,
      myBuildings,
      unitById,
      visibleHostiles,
      visibleEnemyBuildings,
      this.mainSquad,
      mainTargetSize,
      this.waveCounter === 0 ? this.profile.firstWaveDelay : this.lastWaveTime + this.profile.waveInterval * 0.45,
      underThreat,
      false
    );

    // 4. Advance Harass Raid Squad (Hard difficulty)
    if (this.profile.useHarass) {
      const harassTarget = this.pickHarassTarget(primaryEnemyBase, visibleHostiles);
      this.stepSquad(
        sim,
        snap,
        map,
        basePos,
        harassTarget,
        myBuildings,
        unitById,
        visibleHostiles,
        visibleEnemyBuildings,
        this.harassSquad,
        3,
        this.profile.firstWaveDelay * 0.85,
        underThreat,
        true
      );
    }
  }

  private stepSquad(
    sim: SimCommandHost,
    snap: SimSnapshot,
    map: MapData,
    basePos: Vec2,
    objectivePos: Vec2,
    myBuildings: BuildingEntity[],
    unitById: Map<number, UnitEntity>,
    visibleHostiles: UnitEntity[],
    visibleEnemyBuildings: BuildingEntity[],
    squad: AISquad,
    targetSize: number,
    earliestLaunchAt: number,
    underThreat: boolean,
    isHarass: boolean
  ): void {
    const now = snap.elapsedSeconds;
    const members = squad.unitIds.map((id) => unitById.get(id)).filter((u): u is UnitEntity => Boolean(u));

    if (members.length === 0) {
      squad.state = 'FORMING';
      squad.stateEnteredAt = now;
      return;
    }

    const centroid: Vec2 = {
      x: members.reduce((s, u) => s + u.x, 0) / members.length,
      z: members.reduce((s, u) => s + u.z, 0) / members.length,
    };

    if (squad.state === 'FORMING') {
      // Contest & capture Torii Sacred Sites once an attack squad of >= 5 units is ready (Normal/Hard)
      if (!underThreat && !isHarass && this.difficulty !== 'easy' && members.length >= 5) {
        const site = this.pickTargetSacredSite(snap, basePos, centroid);
        if (site) {
          const distToSite = Math.hypot(centroid.x - site.x, centroid.z - site.z);
          if (distToSite > site.radius) {
            squad.state = 'MARCHING';
            squad.stateEnteredAt = now;
            squad.targetPos = { x: site.x, z: site.z };
            sim.issueMove(squad.unitIds, site.x, site.z, true);
            squad.lastOrderAt = now;
            return;
          }
          // Already inside the sacred circle capturing it — pull stragglers in without leaving
          if (now - squad.lastOrderAt >= 4.0) {
            const outsideIds = members
              .filter((u) => Math.hypot(u.x - site.x, u.z - site.z) > site.radius * 0.75 && u.order.kind === 'idle')
              .map((u) => u.id);
            if (outsideIds.length > 0) {
              sim.issueMove(outsideIds, site.x, site.z, true);
              squad.lastOrderAt = now;
            }
          }
          return;
        }
      }

      // Rally idle/far members to staging point while forming
      if (!underThreat) {
        const stragglers = members
          .filter(
            (u) =>
              Math.hypot(u.x - squad.stagingPoint.x, u.z - squad.stagingPoint.z) > 13 &&
              (u.order.kind === 'idle' || u.order.kind === 'patrol')
          )
          .map((u) => u.id);
        if (stragglers.length > 0 && now - squad.lastOrderAt >= 3.0) {
          sim.issueMove(stragglers, squad.stagingPoint.x, squad.stagingPoint.z, true);
          squad.lastOrderAt = now;
        }
      }

      if (!underThreat && now >= earliestLaunchAt && members.length >= targetSize) {
        squad.state = 'STAGING';
        squad.stateEnteredAt = now;
        sim.issueMove(squad.unitIds, squad.stagingPoint.x, squad.stagingPoint.z, true);
        squad.lastOrderAt = now;
      }
      return;
    }

    if (squad.state === 'STAGING') {
      if (underThreat || members.length < Math.max(2, Math.floor(targetSize * 0.6))) {
        squad.state = 'FORMING';
        squad.stateEnteredAt = now;
        return;
      }

      const readyAtStaging = members.filter(
        (u) => Math.hypot(u.x - squad.stagingPoint.x, u.z - squad.stagingPoint.z) <= 14
      ).length;
      const ratio = readyAtStaging / members.length;
      const timedOut = now - squad.stateEnteredAt > 18 && ratio >= 0.55;

      if ((members.length >= targetSize && ratio >= 0.75) || timedOut) {
        squad.state = 'MARCHING';
        squad.stateEnteredAt = now;
        if (!isHarass) {
          this.waveCounter++;
          this.lastWaveTime = now;
        }
        const launchTarget = this.computeFlankWaypoint(map, basePos, objectivePos, isHarass);
        squad.targetPos = launchTarget;
        sim.issueMove(squad.unitIds, launchTarget.x, launchTarget.z, true);
        squad.lastOrderAt = now;
      } else if (now - squad.lastOrderAt >= 4.0) {
        const ungathered = members
          .filter(
            (u) =>
              Math.hypot(u.x - squad.stagingPoint.x, u.z - squad.stagingPoint.z) > 12 &&
              u.order.kind === 'idle'
          )
          .map((u) => u.id);
        if (ungathered.length > 0) {
          sim.issueMove(ungathered, squad.stagingPoint.x, squad.stagingPoint.z, true);
          squad.lastOrderAt = now;
        }
      }
      return;
    }

    if (squad.state === 'MARCHING') {
      const enemyNear = visibleHostiles.some((eu) => Math.hypot(eu.x - centroid.x, eu.z - centroid.z) <= 18);
      const bldgNear = visibleEnemyBuildings.some((eb) => Math.hypot(eb.x - centroid.x, eb.z - centroid.z) <= 18);
      const arrived = Math.hypot(centroid.x - squad.targetPos.x, centroid.z - squad.targetPos.z) <= 15;

      if (enemyNear || bldgNear || arrived) {
        squad.state = 'ENGAGING';
        squad.stateEnteredAt = now;
        return;
      }

      // Keep idle stragglers marching together
      if (now - squad.lastOrderAt >= 4.5) {
        const idleIds = members.filter((u) => u.order.kind === 'idle').map((u) => u.id);
        if (idleIds.length > 0) {
          sim.issueMove(idleIds, squad.targetPos.x, squad.targetPos.z, true);
          squad.lastOrderAt = now;
        }
      }
      return;
    }

    if (squad.state === 'ENGAGING') {
      // Lanchester Collective Retreat: evaluate local friendly vs enemy combat power within 22m
      let allyPower = 0;
      let enemyPower = 0;
      for (const u of unitById.values()) {
        if (Math.hypot(u.x - centroid.x, u.z - centroid.z) <= 22) {
          allyPower += computeUnitCombatPower(u.kind, u.hp, u.maxHp);
        }
      }
      for (const b of myBuildings) {
        if (!b.isConstructed) continue;
        const d = Math.hypot(b.x - centroid.x, b.z - centroid.z);
        if (b.kind === 'castle' && d <= 22) allyPower += 65;
        else if (b.kind === 'watch_tower' && d <= 18) allyPower += 25;
      }

      const localEnemies: UnitEntity[] = [];
      for (const eu of visibleHostiles) {
        if (Math.hypot(eu.x - centroid.x, eu.z - centroid.z) <= 22) {
          localEnemies.push(eu);
          enemyPower += computeUnitCombatPower(eu.kind, eu.hp, eu.maxHp);
        }
      }

      const nearHome = Math.hypot(centroid.x - basePos.x, centroid.z - basePos.z) <= 28;
      if (this.profile.useRetreat && !nearHome && enemyPower > 0 && allyPower < 0.6 * enemyPower) {
        const retreatAnchor = this.pickRetreatAnchor(basePos, centroid, myBuildings);
        squad.state = 'RETREATING';
        squad.stateEnteredAt = now;
        squad.retreatUntil = now + 14;
        squad.targetPos = retreatAnchor;
        sim.issueMove(squad.unitIds, retreatAnchor.x, retreatAnchor.z, false);
        squad.lastOrderAt = now;
        return;
      }

      const localBldgs = visibleEnemyBuildings.filter(
        (eb) => Math.hypot(eb.x - centroid.x, eb.z - centroid.z) <= 22
      );

      // If current objective area is cleared, either hold a Sacred Site being captured, advance, or reform
      if (localEnemies.length === 0 && localBldgs.length === 0) {
        const capturingSite =
          !isHarass && this.difficulty !== 'easy'
            ? snap.sacredSites?.find(
                (s) => s.ownerTeam !== this.team && Math.hypot(centroid.x - s.x, centroid.z - s.z) <= s.radius + 3
              )
            : undefined;
        if (capturingSite) {
          squad.stateEnteredAt = now;
          if (now - squad.lastOrderAt >= 4.0) {
            const outsideIds = members
              .filter(
                (u) =>
                  Math.hypot(u.x - capturingSite.x, u.z - capturingSite.z) > capturingSite.radius * 0.75 &&
                  u.order.kind === 'idle'
              )
              .map((u) => u.id);
            if (outsideIds.length > 0) {
              sim.issueMove(outsideIds, capturingSite.x, capturingSite.z, true);
              squad.lastOrderAt = now;
            }
          }
          return;
        }

        const nextTarget = this.pickPrimaryEnemyTargetPos(
          snap,
          centroid,
          map,
          visibleEnemyBuildings,
          visibleHostiles.filter((h) => isPlayableTeam(h.team))
        );
        const distNext = Math.hypot(nextTarget.x - centroid.x, nextTarget.z - centroid.z);
        if (members.length >= Math.max(3, Math.floor(targetSize * 0.5)) && distNext > 16 && distNext < 85) {
          squad.targetPos = nextTarget;
          if (now - squad.lastOrderAt >= 4.0) {
            sim.issueMove(squad.unitIds, nextTarget.x, nextTarget.z, true);
            squad.lastOrderAt = now;
          }
        } else if (now - squad.stateEnteredAt > 6) {
          squad.state = 'FORMING';
          squad.stateEnteredAt = now;
        }
      } else if (now - squad.lastOrderAt >= 4.5) {
        const idleIds = members.filter((u) => u.order.kind === 'idle').map((u) => u.id);
        if (idleIds.length > 0) {
          const pushTarget = localEnemies[0]
            ? { x: localEnemies[0].x, z: localEnemies[0].z }
            : localBldgs[0]
              ? { x: localBldgs[0].x, z: localBldgs[0].z }
              : objectivePos;
          sim.issueMove(idleIds, pushTarget.x, pushTarget.z, true);
          squad.lastOrderAt = now;
        }
      }
      return;
    }

    if (squad.state === 'RETREATING') {
      if (now >= squad.retreatUntil) {
        squad.state = 'FORMING';
        squad.stateEnteredAt = now;
        return;
      }
      if (now - squad.lastOrderAt >= 3.5) {
        const strayIds = members
          .filter(
            (u) =>
              Math.hypot(u.x - squad.targetPos.x, u.z - squad.targetPos.z) > 12 &&
              u.order.kind === 'idle'
          )
          .map((u) => u.id);
        if (strayIds.length > 0) {
          sim.issueMove(strayIds, squad.targetPos.x, squad.targetPos.z, false);
          squad.lastOrderAt = now;
        }
      }
    }
  }

  private pickTargetSacredSite(
    snap: SimSnapshot,
    basePos: Vec2,
    centroid: Vec2
  ): SacredSiteEntity | null {
    const sites = snap.sacredSites;
    if (!sites || sites.length === 0) return null;

    const maxRangeFromBase = snap.elapsedSeconds > 120 ? 155 : 95;
    let best: SacredSiteEntity | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < sites.length; i++) {
      const site = sites[i]!;
      if (site.ownerTeam === this.team) continue;
      const distFromBase = Math.hypot(site.x - basePos.x, site.z - basePos.z);
      if (distFromBase > maxRangeFromBase) continue;

      const distFromSquad = Math.hypot(site.x - centroid.x, site.z - centroid.z);
      // Prioritize closest unowned or enemy-owned site once elapsedSeconds > 120 (slight tie-break toward unowned)
      const ownerPenalty = site.ownerTeam === null ? 0 : 12;
      const score = distFromSquad + ownerPenalty;
      if (score < bestScore) {
        bestScore = score;
        best = site;
      }
    }

    return best;
  }

  private computeSafeStagingPoint(map: MapData, basePos: Vec2, enemyPos: Vec2): Vec2 {
    const dx = enemyPos.x - basePos.x;
    const dz = enemyPos.z - basePos.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = dx / len;
    const nz = dz / len;

    for (const dist of [18, 14, 11, 8]) {
      const sx = clampCoord(basePos.x + nx * dist, 10);
      const sz = clampCoord(basePos.z + nz * dist, 10);
      if (isMapWalkable(map, sx, sz)) {
        return { x: sx, z: sz };
      }
    }
    return basePos;
  }

  private computeFlankWaypoint(map: MapData, basePos: Vec2, targetPos: Vec2, isHarass: boolean): Vec2 {
    if (!this.profile.useFlanking || map.fords.length === 0) return targetPos;
    const dist = Math.hypot(basePos.x - targetPos.x, basePos.z - targetPos.z);
    if (dist <= 45) return targetPos;
    const idx = (this.waveCounter + (isHarass ? 1 : 0)) % map.fords.length;
    const ford = map.fords[idx];
    if (!ford) return targetPos;
    return {
      x: clampCoord(targetPos.x * 0.78 + ford.x * 0.22, 8),
      z: clampCoord(targetPos.z * 0.78 + ford.z * 0.22, 8),
    };
  }

  private pickHarassTarget(primaryEnemyBase: Vec2, visibleHostiles: UnitEntity[]): Vec2 {
    const vill = visibleHostiles.find((eu) => eu.kind === 'villager');
    if (vill) return { x: vill.x, z: vill.z };
    for (const ru of this.scout.rememberedUnits.values()) {
      if (ru.kind === 'villager') return { x: ru.x, z: ru.z };
    }
    return primaryEnemyBase;
  }

  private pickRetreatAnchor(basePos: Vec2, fromPos: Vec2, myBuildings: BuildingEntity[]): Vec2 {
    const prioKinds: BuildingKind[] = ['castle', 'watch_tower', 'town_center', 'shrine'];
    let best: Vec2 | null = null;
    let bestScore = Infinity;

    for (const b of myBuildings) {
      if (!b.isConstructed || !prioKinds.includes(b.kind)) continue;
      const d = Math.hypot(b.x - fromPos.x, b.z - fromPos.z);
      const bonus = b.kind === 'castle' ? 14 : b.kind === 'watch_tower' ? 10 : b.kind === 'town_center' ? 8 : 4;
      const sc = d - bonus;
      if (sc < bestScore) {
        bestScore = sc;
        best = { x: b.x, z: b.z };
      }
    }
    return best ?? basePos;
  }

  private tryBuildNear(
    sim: SimCommandHost,
    anchor: Vec2,
    kind: BuildingKind,
    minDist: number,
    maxDist: number,
    villagers: UnitEntity[],
    builderCount = 1,
    expandMaxDist = 36
  ): boolean {
    const builders: UnitEntity[] = [];
    const pool = [...villagers];
    for (let i = 0; i < builderCount; i++) {
      const b = this.pickBestBuilder(pool, anchor.x, anchor.z);
      if (!b) break;
      builders.push(b);
      const idx = pool.indexOf(b);
      if (idx >= 0) pool.splice(idx, 1);
    }
    if (builders.length === 0) return false;

    const tryPass = (lo: number, hi: number, attempts: number): boolean => {
      for (let attempt = 0; attempt < attempts; attempt++) {
        this.buildOffsetAngle += 0.78;
        const r = lo + ((attempt % 5) / 4) * Math.max(1, hi - lo);
        const x = clampCoord(anchor.x + Math.cos(this.buildOffsetAngle) * r, 6);
        const z = clampCoord(anchor.z + Math.sin(this.buildOffsetAngle) * r, 6);
        const check = sim.canPlaceBuilding(this.team, kind, x, z);
        if (check.valid) {
          const created = sim.issueBuild(
            builders.map((b) => b.id),
            kind,
            x,
            z
          );
          if (created) return true;
        }
      }
      return false;
    };

    if (tryPass(minDist, maxDist, 18)) return true;
    if (expandMaxDist > maxDist) {
      return tryPass(maxDist, expandMaxDist, 24);
    }
    return false;
  }

  private pickBestBuilder(villagers: UnitEntity[], x: number, z: number): UnitEntity | null {
    let best: UnitEntity | null = null;
    let bestScore = Infinity;
    for (const v of villagers) {
      if (v.order.kind === 'build' || v.order.kind === 'repair' || v.order.kind === 'garrison') continue;
      const d = Math.hypot(v.x - x, v.z - z) + (v.order.kind === 'idle' ? 0 : 12);
      if (d < bestScore) {
        bestScore = d;
        best = v;
      }
    }
    return best;
  }

  private findNearestSafeResource(
    resources: ResourceNode[],
    pos: Vec2,
    safeAnchors: Vec2[],
    predicate: (r: ResourceNode) => boolean,
    maxAnchorDist: number
  ): ResourceNode | null {
    let best: ResourceNode | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < resources.length; i++) {
      const r = resources[i]!;
      if (r.depleted || r.amount <= 0 || !predicate(r)) continue;
      let minAnchor = Infinity;
      for (let a = 0; a < safeAnchors.length; a++) {
        const anchor = safeAnchors[a]!;
        const dA = Math.hypot(r.x - anchor.x, r.z - anchor.z);
        if (dA < minAnchor) minAnchor = dA;
      }
      if (minAnchor > maxAnchorDist) continue;
      const d = Math.hypot(r.x - pos.x, r.z - pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }

  private getUnitCost(civ: CivId, kind: UnitKind): Resources {
    const base = UNITS[kind].cost;
    const mods = CIVS[civ].modifiers;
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
    return base;
  }

  private getBuildingCost(civ: CivId, researchedTechs: TechId[], kind: BuildingKind): Resources {
    const base = BUILDINGS[kind].cost;
    const mods = CIVS[civ].modifiers;
    let wood = base.wood;
    let stone = base.stone;
    if (kind === 'town_center') wood = Math.round(wood * mods.tcWoodCostMultiplier);
    if (kind === 'farm') wood = Math.round(wood * mods.farmCostMultiplier);
    if ((kind === 'shrine' || kind === 'dojo') && mods.shrineDojoCostMultiplier !== 1.0) {
      wood = Math.round(wood * mods.shrineDojoCostMultiplier);
      stone = Math.round(stone * mods.shrineDojoCostMultiplier);
    }
    let woodDiscount = 0;
    for (const tid of researchedTechs) {
      woodDiscount += TECHS[tid]?.effects.woodBuildingDiscount ?? 0;
    }
    if (woodDiscount > 0 && wood > 0) {
      wood = Math.max(10, Math.round(wood * (1 - Math.min(0.35, woodDiscount))));
    }
    return { wood, food: base.food, gold: base.gold, stone };
  }

  private canAfford(have: Resources, cost: Resources): boolean {
    return (
      have.wood >= cost.wood &&
      have.food >= cost.food &&
      have.gold >= cost.gold &&
      have.stone >= cost.stone
    );
  }
}
