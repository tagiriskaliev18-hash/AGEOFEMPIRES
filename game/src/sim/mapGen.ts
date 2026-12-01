import type {
  BuildingKind,
  CivId,
  NatureKind,
  PlayableTeamId,
  PlayerCount,
  TeamId,
  UnitKind,
  Vec2,
} from '../data/types.ts';

// Enlarged 300x300m Shinshu Valley (+42% area over 252m) with spacious rural margins for lone homesteads & isolated cottages!
export const MAP_HALF = 150;
export const MAP_WORLD_SIZE = 300;
export const MAP_GRID_SIZE = 200;
export const MAP_CELL_SIZE = 1.5; // 200 * 1.5 = 300m
export const WATER_LEVEL = 0.0;

export interface InitialBuildingSpawn {
  kind: BuildingKind;
  team: TeamId;
  x: number;
  z: number;
  rotation: number;
}

export interface InitialUnitSpawn {
  kind: UnitKind;
  team: TeamId;
  x: number;
  z: number;
  rotation: number;
  autoRole?: 'chop' | 'forage' | 'idle' | 'patrol';
  patrolTarget?: Vec2;
}

export interface InitialResourceSpawn {
  kind: Extract<
    NatureKind,
    'tree_sakura' | 'tree_bamboo' | 'tree_maple' | 'tree_pine' | 'gold_mine' | 'stone_mine' | 'berry_bush'
  >;
  x: number;
  z: number;
  rotation: number;
  scale: number;
  amount: number;
}

export interface InitialAnimalSpawn {
  kind: Extract<NatureKind, 'deer' | 'fox' | 'amaterasu_wolf'>;
  team: TeamId | null;
  x: number;
  z: number;
  rotation: number;
  isSacred?: boolean;
}

export interface FordInfo extends Vec2 {
  x: number;
  z: number;
  angle: number;
}

export interface ToriiSpot {
  x: number;
  z: number;
  angle: number;
}

export interface QuestZones {
  samuraiHouse: Vec2;
  banditCamp: Vec2;
  edoiaCity: Vec2;
  shumonVillage: Vec2;
}

export interface PeasantSettlementBuilding {
  kind: 'house' | 'farm' | 'mill';
  x: number;
  z: number;
  rotation: number;
}

export interface PeasantSettlement {
  id: number;
  kind: 'homestead' | 'cottage';
  name: string;
  center: Vec2;
  buildings: PeasantSettlementBuilding[];
  peasantSpawns: Array<{ x: number; z: number; rotation: number }>;
}

export interface MapData {
  seed: number;
  playerCount: PlayerCount;
  mapTitle: string;
  gridSize: number;
  worldSize: number;
  cellSize: number;
  waterLevel: number;
  heights: Float32Array;
  /** gridSize*gridSize*4 RGBA: R=grass, G=forestFloor/moss, B=dirtRoad, A=rock/sand */
  biomeWeights: Uint8Array;
  /** gridSize*gridSize: 1 = walkable, 0 = deep water / steep cliff */
  walkableStatic: Uint8Array;
  playerBase: Vec2;
  aiBase: Vec2;
  playerBases: Partial<Record<PlayableTeamId, Vec2>>;
  questZones: QuestZones;
  peasantSettlements: PeasantSettlement[];
  fords: Array<{ x: number; z: number; angle: number }>;
  toriiSpots: Array<{ x: number; z: number; angle: number }>;
  initialBuildings: InitialBuildingSpawn[];
  initialUnits: InitialUnitSpawn[];
  initialResources: InitialResourceSpawn[];
  initialAnimals: InitialAnimalSpawn[];
  sampleHeight(x: number, z: number): number;
  sampleNormal(x: number, z: number): { x: number; y: number; z: number };
  isWater(x: number, z: number): boolean;
  worldToCell(x: number, z: number): { cx: number; cz: number };
  cellToWorld(cx: number, cz: number): { x: number; z: number };
}

/** Deterministic Mulberry32 PRNG */
export function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next(): number {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function dist2D(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / lenSq, 0, 1);
  const projX = ax + t * dx;
  const projZ = az + t * dz;
  return Math.hypot(px - projX, pz - projZ);
}

function distToPolyline(px: number, pz: number, pts: Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const d = distToSegment(px, pz, a.x, a.z, b.x, b.z);
    if (d < best) best = d;
  }
  return best;
}

/** Deterministic 2D value noise */
function createValueNoise2D(rng: () => number, gridRes: number): (x: number, z: number) => number {
  const table = new Float32Array(gridRes * gridRes);
  for (let i = 0; i < table.length; i++) {
    table[i] = rng();
  }
  return (nx: number, nz: number): number => {
    const fx = ((nx % gridRes) + gridRes) % gridRes;
    const fz = ((nz % gridRes) + gridRes) % gridRes;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const ux = tx * tx * (3 - 2 * tx);
    const uz = tz * tz * (3 - 2 * tz);
    const ix1 = (ix + 1) % gridRes;
    const iz1 = (iz + 1) % gridRes;

    const v00 = table[iz * gridRes + ix] ?? 0;
    const v10 = table[iz * gridRes + ix1] ?? 0;
    const v01 = table[iz1 * gridRes + ix] ?? 0;
    const v11 = table[iz1 * gridRes + ix1] ?? 0;

    return lerp(lerp(v00, v10, ux), lerp(v01, v11, ux), uz);
  };
}

type TreeKind = 'tree_sakura' | 'tree_bamboo' | 'tree_maple' | 'tree_pine';

interface GroveSpec {
  x: number;
  z: number;
  radius: number;
  count: number;
  weights: [number, number, number, number]; // [sakura, bamboo, maple, pine]
}

function pickTreeKind(rng: () => number, weights: [number, number, number, number]): TreeKind {
  const total = weights[0] + weights[1] + weights[2] + weights[3];
  let r = rng() * total;
  if (r < weights[0]) return 'tree_sakura';
  r -= weights[0];
  if (r < weights[1]) return 'tree_bamboo';
  r -= weights[1];
  if (r < weights[2]) return 'tree_maple';
  return 'tree_pine';
}

/**
 * 2-Player Diagonal River metrics (NW -> SE)
 */
function diagRiverMetrics(x: number, z: number, phase: number): { dist: number; along: number } {
  const invSqrt2 = Math.SQRT1_2;
  const u = (x + z) * invSqrt2;
  const v = (x - z) * invSqrt2;
  const meander = Math.sin(u * 0.036 + phase) * 10.5 + Math.cos(u * 0.017 - phase * 0.5) * 4.5;
  return { dist: Math.abs(v - meander), along: u };
}

function diagRiverPointAt(u: number, phase: number): FordInfo {
  const invSqrt2 = Math.SQRT1_2;
  const meander = Math.sin(u * 0.036 + phase) * 10.5 + Math.cos(u * 0.017 - phase * 0.5) * 4.5;
  const dMeander = 10.5 * 0.036 * Math.cos(u * 0.036 + phase) - 4.5 * 0.017 * Math.sin(u * 0.017 - phase * 0.5);
  const crossX = (1 - dMeander) * invSqrt2;
  const crossZ = -(1 + dMeander) * invSqrt2;
  return {
    x: (u + meander) * invSqrt2,
    z: (u - meander) * invSqrt2,
    angle: Math.atan2(crossX, crossZ),
  };
}

interface TopologyLayout {
  mapTitle: string;
  bases: Array<{ team: PlayableTeamId; pos: Vec2 }>;
  fords: FordInfo[];
  roads: Vec2[][];
  questZones: QuestZones;
  riverDist: (x: number, z: number) => number;
  goldSpots: Vec2[];
  stoneSpots: Vec2[];
  berrySpots: Vec2[];
  shrineAnchor: Vec2;
}

function buildTopology(playerCount: PlayerCount, riverPhase: number): TopologyLayout {
  if (playerCount === 2) {
    // 2 PLAYERS — "Долина Реки · 1×1" (Classic symmetrical 300x300m river valley with 3 Drum Bridges)
    const b0: Vec2 = { x: -88, z: 86 };
    const b1: Vec2 = { x: 88, z: -86 };
    const ford1 = diagRiverPointAt(-66, riverPhase);
    const fordMid = diagRiverPointAt(0, riverPhase);
    const ford2 = diagRiverPointAt(66, riverPhase);
    const fords = [ford1, fordMid, ford2];

    const roads: Vec2[][] = [
      [b0, { x: -69, z: 26 }, { x: ford1.x - 9, z: ford1.z + 9 }, ford1, { x: ford1.x + 9, z: ford1.z - 9 }, { x: 22, z: -67 }, b1],
      [b0, { x: -29, z: 29 }, fordMid, { x: 29, z: -29 }, b1],
      [b0, { x: -22, z: 69 }, { x: ford2.x - 9, z: ford2.z + 9 }, ford2, { x: ford2.x + 9, z: ford2.z - 9 }, { x: 69, z: -26 }, b1],
    ];

    return {
      mapTitle: 'Долина Синсю (2 игрока · 1×1)',
      bases: [
        { team: 0, pos: b0 },
        { team: 1, pos: b1 },
      ],
      fords,
      roads,
      questZones: {
        samuraiHouse: { x: -32, z: 102 },   // Close & inviting southern homestead!
        banditCamp: { x: 30, z: -102 },     // Northern bandit hideout across the valley
        edoiaCity: { x: -86, z: -76 },     // Peaceful Western Sanctuary of Goddess Sunmo
        shumonVillage: { x: 88, z: 78 },   // Eastern Steppe Camp of Shumon Nomads
      },
      riverDist: (x, z) => diagRiverMetrics(x, z, riverPhase).dist,
      goldSpots: [
        { x: -17, z: 43 },
        { x: 17, z: -43 },
        { x: -50, z: -31 },
        { x: 50, z: 31 },
      ],
      stoneSpots: [
        { x: -48, z: 5 },
        { x: 48, z: -5 },
        { x: -5, z: 52 },
        { x: 5, z: -52 },
      ],
      berrySpots: [
        { x: -57, z: -22 },
        { x: 57, z: 22 },
      ],
      shrineAnchor: { x: -36, z: -14 },
    };
  }

  if (playerCount === 3) {
    // 3 PLAYERS — "Тройное Кольцо · 3 угла" (Equilateral 120° triangle + 3-branch river star!)
    const R = 100;
    const baseAngles = [Math.PI * 0.75, -Math.PI * 0.58, Math.PI * 0.08]; // SW, N-NE, E-SE — balanced 120°!
    const bases: Array<{ team: PlayableTeamId; pos: Vec2 }> = baseAngles.map((a, idx) => ({
      team: idx as PlayableTeamId,
      pos: { x: Math.cos(a) * R, z: Math.sin(a) * R },
    }));

    // 3 river arms bisecting the 3 clans (shifted by +60° from bases!)
    const armAngles = baseAngles.map((a) => a + Math.PI / 3);
    const fords: FordInfo[] = armAngles.map((a) => ({
      x: Math.cos(a) * 55,
      z: Math.sin(a) * 55,
      angle: Math.atan2(-Math.sin(a), Math.cos(a)), // bridge crosses perpendicular to river ray
    }));

    const roads: Vec2[][] = [
      [bases[0]!.pos, fords[0]!, bases[1]!.pos],
      [bases[1]!.pos, fords[1]!, bases[2]!.pos],
      [bases[2]!.pos, fords[2]!, bases[0]!.pos],
      [bases[0]!.pos, { x: 0, z: 0 }],
      [bases[1]!.pos, { x: 0, z: 0 }],
      [bases[2]!.pos, { x: 0, z: 0 }],
    ];

    return {
      mapTitle: 'Тройное Кольцо (3 игрока · 3 Клана)',
      bases,
      fords,
      roads,
      questZones: {
        samuraiHouse: { x: Math.cos(armAngles[2]!) * 98, z: Math.sin(armAngles[2]!) * 98 },
        banditCamp: { x: Math.cos(armAngles[0]!) * 98, z: Math.sin(armAngles[0]!) * 98 },
        edoiaCity: { x: Math.cos(armAngles[1]!) * 100, z: Math.sin(armAngles[1]!) * 100 },
        shumonVillage: { x: 0, z: -2 }, // Rich disputed center steppe plateau!
      },
      riverDist: (x, z) => {
        const r = Math.hypot(x, z);
        if (r < 26) return 100; // Keep central plateau dry for Shumon & central clash!
        let minD = 999;
        for (const a of armAngles) {
          const ax = Math.cos(a);
          const az = Math.sin(a);
          const proj = x * ax + z * az;
          if (proj < 26) continue;
          const perp = Math.abs(-x * az + z * ax - Math.sin(proj * 0.045 + riverPhase) * 5.0);
          if (perp < minD) minD = perp;
        }
        return minD;
      },
      goldSpots: armAngles.map((a) => ({ x: Math.cos(a) * 38, z: Math.sin(a) * 38 })),
      stoneSpots: baseAngles.map((a) => ({ x: Math.cos(a) * 52, z: Math.sin(a) * 52 })),
      berrySpots: armAngles.map((a) => ({ x: Math.cos(a) * 74, z: Math.sin(a) * 74 })),
      shrineAnchor: { x: -19, z: 19 },
    };
  }

  if (playerCount === 4) {
    // 4 PLAYERS — "Крест Сэнгоку · 4 угла" (4 symmetrical corners + Cross river channels & 4 bridges!)
    const bases: Array<{ team: PlayableTeamId; pos: Vec2 }> = [
      { team: 0, pos: { x: -95, z: 95 } },  // SW
      { team: 1, pos: { x: 95, z: -95 } },  // NE
      { team: 2, pos: { x: -95, z: -95 } }, // NW
      { team: 3, pos: { x: 95, z: 95 } },   // SE
    ];

    const fords: FordInfo[] = [
      { x: -55, z: 0, angle: 0 },               // West bridge (SW <-> NW)
      { x: 55, z: 0, angle: 0 },                // East bridge (SE <-> NE)
      { x: 0, z: -55, angle: Math.PI * 0.5 },   // North bridge (NW <-> NE)
      { x: 0, z: 55, angle: Math.PI * 0.5 },    // South bridge (SW <-> SE)
    ];

    const roads: Vec2[][] = [
      [bases[0]!.pos, fords[0]!, bases[2]!.pos],
      [bases[2]!.pos, fords[2]!, bases[1]!.pos],
      [bases[1]!.pos, fords[1]!, bases[3]!.pos],
      [bases[3]!.pos, fords[3]!, bases[0]!.pos],
      [bases[0]!.pos, { x: 0, z: 0 }, bases[1]!.pos],
      [bases[2]!.pos, { x: 0, z: 0 }, bases[3]!.pos],
    ];

    return {
      mapTitle: 'Крест Сэнгоку (4 игрока · 4 Стороны)',
      bases,
      fords,
      roads,
      questZones: {
        samuraiHouse: { x: -24, z: 110 },
        banditCamp: { x: 24, z: -110 },
        edoiaCity: { x: -108, z: -22 },
        shumonVillage: { x: 108, z: 22 },
      },
      riverDist: (x, z) => {
        const r = Math.hypot(x, z);
        if (r < 28) return 100; // Central dry gold citadel plateau!
        const meanderX = Math.sin(x * 0.04 + riverPhase) * 4.5;
        const meanderZ = Math.sin(z * 0.04 - riverPhase) * 4.5;
        const dH = Math.abs(x) > 26 && Math.abs(x) < 90 ? Math.abs(z - meanderX) : 999;
        const dV = Math.abs(z) > 26 && Math.abs(z) < 90 ? Math.abs(x - meanderZ) : 999;
        return Math.min(dH, dV);
      },
      goldSpots: [
        { x: -14, z: -14 },
        { x: 14, z: 14 },
        { x: -14, z: 14 },
        { x: 14, z: -14 },
      ],
      stoneSpots: [
        { x: -41, z: 41 },
        { x: 41, z: -41 },
        { x: -41, z: -41 },
        { x: 41, z: 41 },
      ],
      berrySpots: [
        { x: -60, z: 29 },
        { x: 60, z: -29 },
      ],
      shrineAnchor: { x: 0, z: 0 },
    };
  }

  // 5 PLAYERS — "Великое Кольцо Сёгуната · 5 Кланов" (Regular Pentagon + Circular Moat River with 5 Symmetric Bridges!)
  const R = 106;
  const bases: Array<{ team: PlayableTeamId; pos: Vec2 }> = [];
  const fords: FordInfo[] = [];
  const roads: Vec2[][] = [];
  for (let i = 0; i < 5; i++) {
    const ang = Math.PI * 0.72 + (i * Math.PI * 2) / 5;
    const pos = { x: Math.cos(ang) * R, z: Math.sin(ang) * R };
    bases.push({ team: i as PlayableTeamId, pos });
    // Symmetric Drum Bridge crossing circular river ring at radius 64m directly in front of each clan!
    const fx = Math.cos(ang) * 64;
    const fz = Math.sin(ang) * 64;
    fords.push({
      x: fx,
      z: fz,
      angle: Math.atan2(-Math.cos(ang), -Math.sin(ang)),
    });
    roads.push([pos, { x: fx, z: fz }, { x: 0, z: 0 }]);
  }
  // Ring road connecting neighbors
  for (let i = 0; i < 5; i++) {
    roads.push([bases[i]!.pos, bases[(i + 1) % 5]!.pos]);
  }

  return {
    mapTitle: 'Великое Кольцо Сёгуната (5 игроков)',
    bases,
    fords,
    roads,
    questZones: {
      samuraiHouse: { x: -28, z: 30 },   // Inner sanctuary south-west clearing
      banditCamp: { x: 30, z: -30 },     // Inner sanctuary north-east grove
      edoiaCity: { x: -30, z: -28 },     // Inner sanctuary north-west Temple of Sunmo
      shumonVillage: { x: 28, z: 28 },   // Inner sanctuary south-east Steppe Camp
    },
    riverDist: (x, z) => {
      const r = Math.hypot(x, z);
      const wave = Math.sin(Math.atan2(z, x) * 5.0 + riverPhase) * 3.0;
      return Math.abs(r - (64 + wave));
    },
    goldSpots: [0, 1, 2, 3, 4].map((i) => {
      const a = Math.PI * 0.72 + ((i + 0.5) * Math.PI * 2) / 5;
      return { x: Math.cos(a) * 88, z: Math.sin(a) * 88 };
    }),
    stoneSpots: [0, 1, 2, 3, 4].map((i) => {
      const a = Math.PI * 0.72 + ((i + 0.5) * Math.PI * 2) / 5;
      return { x: Math.cos(a) * 42, z: Math.sin(a) * 42 };
    }),
    berrySpots: [
      { x: 0, z: -45 },
      { x: 0, z: 45 },
    ],
    shrineAnchor: { x: 0, z: 0 },
  };
}

export function generateMap(
  seed: number,
  _playerCiv?: CivId,
  _aiCiv?: CivId,
  playerCount: PlayerCount = 2,
): MapData {
  const rng = createMulberry32(seed);
  const gridSize = MAP_GRID_SIZE;
  const worldSize = MAP_WORLD_SIZE;
  const cellSize = MAP_CELL_SIZE;
  const waterLevel = WATER_LEVEL;

  const heights = new Float32Array(gridSize * gridSize);
  const biomeWeights = new Uint8Array(gridSize * gridSize * 4);
  const walkableStatic = new Uint8Array(gridSize * gridSize);

  const noiseCoarse = createValueNoise2D(rng, 20);
  const noiseMed = createValueNoise2D(rng, 40);
  const noiseFine = createValueNoise2D(rng, 80);

  const riverPhase = (rng() - 0.5) * 1.4;
  const topo = buildTopology(playerCount, riverPhase);
  const playerBases: Partial<Record<PlayableTeamId, Vec2>> = {};
  for (const b of topo.bases) {
    playerBases[b.team] = b.pos;
  }
  const playerBase = playerBases[0]!;
  const aiBase = playerBases[1]!;
  const fords = topo.fords;
  const questZones = topo.questZones;

  const flatAnchors: Array<{ pos: Vec2; inner: number; outer: number; targetH: number }> = [
    ...topo.bases.map((b) => ({ pos: b.pos, inner: 15, outer: 28, targetH: 1.8 })),
    { pos: questZones.samuraiHouse, inner: 9, outer: 17, targetH: 1.75 },
    { pos: questZones.banditCamp, inner: 10, outer: 18, targetH: 1.75 },
    { pos: questZones.edoiaCity, inner: 14, outer: 24, targetH: 1.85 },
    { pos: questZones.shumonVillage, inner: 14, outer: 24, targetH: 1.75 },
    { pos: topo.shrineAnchor, inner: 7, outer: 15, targetH: 1.7 },
  ];

  const cellToWorld = (cx: number, cz: number): { x: number; z: number } => ({
    x: -MAP_HALF + (cx + 0.5) * cellSize,
    z: -MAP_HALF + (cz + 0.5) * cellSize,
  });

  const worldToCell = (x: number, z: number): { cx: number; cz: number } => ({
    cx: clamp(Math.floor((x + MAP_HALF) / cellSize), 0, gridSize - 1),
    cz: clamp(Math.floor((z + MAP_HALF) / cellSize), 0, gridSize - 1),
  });

  const fordAxes = fords.map((f) => ({ rx: Math.sin(f.angle), rz: Math.cos(f.angle) }));
  const computeFordMask = (x: number, z: number): number => {
    let best = 0;
    for (let i = 0; i < fords.length; i++) {
      const f = fords[i]!;
      const ax = fordAxes[i]!;
      const dx = x - f.x;
      const dz = z - f.z;
      const alongRoad = dx * ax.rx + dz * ax.rz;
      const alongRiver = -dx * ax.rz + dz * ax.rx;
      const g = Math.exp(-((alongRoad / 12.5) ** 2) - ((alongRiver / 8.0) ** 2));
      const m = smoothstep(0.14, 0.62, g);
      if (m > best) best = m;
    }
    return best;
  };

  // 1. Heightfield pass
  for (let cz = 0; cz < gridSize; cz++) {
    for (let cx = 0; cx < gridSize; cx++) {
      const { x, z } = cellToWorld(cx, cz);

      const n1 = noiseCoarse((x + MAP_HALF) * 0.032, (z + MAP_HALF) * 0.032) * 2.0 - 1.0;
      const n2 = noiseMed((x + MAP_HALF) * 0.075, (z + MAP_HALF) * 0.075) * 2.0 - 1.0;
      const n3 = noiseFine((x + MAP_HALF) * 0.17, (z + MAP_HALF) * 0.17) * 2.0 - 1.0;
      let h = 1.65 + n1 * 1.1 + n2 * 0.42 + n3 * 0.14;

      const edgeDist = Math.max(Math.abs(x), Math.abs(z));
      h += smoothstep(MAP_HALF - 26, MAP_HALF - 2, edgeDist) * 4.4;

      // Flatten player bases & all 4 quest clearings cleanly
      let flatW = 0;
      let flatH = 1.8;
      for (let ai = 0; ai < flatAnchors.length; ai++) {
        const a = flatAnchors[ai]!;
        const d = dist2D(x, z, a.pos.x, a.pos.z);
        if (d < a.outer) {
          const w = 1 - smoothstep(a.inner, a.outer, d);
          if (w > flatW) {
            flatW = w;
            flatH = a.targetH;
          }
        }
      }
      if (flatW > 0) {
        h = lerp(h, flatH, flatW);
      }

      // Carve topology-specific rivers (never cutting across flattened settlement centers!)
      const rDist = topo.riverDist(x, z);
      const riverHalfWidth = 5.4;
      const bankWidth = 10.2;
      const riverT = (1 - smoothstep(riverHalfWidth, bankWidth, rDist)) * (1 - flatW * 0.95);
      const fordMask = computeFordMask(x, z);

      if (riverT > 0.001) {
        const bedDepth = -1.65 + n3 * 0.12;
        const riverH = lerp(h, bedDepth, riverT);
        const fordTargetH = -0.05 + n3 * 0.02;
        h = lerp(riverH, Math.max(fordTargetH, riverH), fordMask);
      }

      // Grade road corridors
      let dRoad = 999;
      for (let ri = 0; ri < topo.roads.length; ri++) {
        const d = distToPolyline(x, z, topo.roads[ri]!);
        if (d < dRoad) dRoad = d;
      }
      const roadMask = 1 - smoothstep(2.6, 5.2, dRoad);
      if (roadMask > 0 && rDist > bankWidth) {
        h = lerp(h, Math.max(0.68, h), roadMask * 0.35);
      }

      heights[cz * gridSize + cx] = h;
    }
  }

  // Smooth heights slightly (1 pass 3x3 box filter)
  const smoothed = new Float32Array(heights);
  for (let cz = 1; cz < gridSize - 1; cz++) {
    for (let cx = 1; cx < gridSize - 1; cx++) {
      let sum = 0;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          sum += heights[(cz + dz) * gridSize + (cx + dx)]!;
        }
      }
      smoothed[cz * gridSize + cx] = heights[cz * gridSize + cx]! * 0.55 + (sum / 9) * 0.45;
    }
  }
  heights.set(smoothed);

  const sampleHeight = (x: number, z: number): number => {
    const gx = clamp((x + MAP_HALF) / cellSize - 0.5, 0, gridSize - 1);
    const gz = clamp((z + MAP_HALF) / cellSize - 0.5, 0, gridSize - 1);
    const x0 = Math.floor(gx);
    const z0 = Math.floor(gz);
    const x1 = Math.min(x0 + 1, gridSize - 1);
    const z1 = Math.min(z0 + 1, gridSize - 1);
    const tx = gx - x0;
    const tz = gz - z0;

    const h00 = heights[z0 * gridSize + x0]!;
    const h10 = heights[z0 * gridSize + x1]!;
    const h01 = heights[z1 * gridSize + x0]!;
    const h11 = heights[z1 * gridSize + x1]!;
    return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
  };

  const sampleNormal = (x: number, z: number): { x: number; y: number; z: number } => {
    const eps = cellSize * 0.75;
    const hL = sampleHeight(x - eps, z);
    const hR = sampleHeight(x + eps, z);
    const hD = sampleHeight(x, z - eps);
    const hU = sampleHeight(x, z + eps);
    const nx = hL - hR;
    const ny = 2 * eps;
    const nz = hD - hU;
    const len = Math.hypot(nx, ny, nz) || 1;
    return { x: nx / len, y: ny / len, z: nz / len };
  };

  const isWater = (x: number, z: number): boolean => sampleHeight(x, z) < waterLevel;

  // 2. Walkable static + biome weights pass
  for (let cz = 0; cz < gridSize; cz++) {
    for (let cx = 0; cx < gridSize; cx++) {
      const idx = cz * gridSize + cx;
      const h = heights[idx]!;
      const { x, z } = cellToWorld(cx, cz);
      const normal = sampleNormal(x, z);

      const inBounds = cx >= 1 && cx < gridSize - 1 && cz >= 1 && cz < gridSize - 1;
      const fordMask = computeFordMask(x, z);
      const isCrossingCell = fordMask > 0.25 && normal.y >= 0.72;
      const walkable = inBounds && ((h >= -0.22 && normal.y >= 0.72) || isCrossingCell);
      walkableStatic[idx] = walkable ? 1 : 0;

      const rDist = topo.riverDist(x, z);
      let dRoad = 999;
      for (let ri = 0; ri < topo.roads.length; ri++) {
        const d = distToPolyline(x, z, topo.roads[ri]!);
        if (d < dRoad) dRoad = d;
      }
      let dFord = 999;
      for (let fi = 0; fi < fords.length; fi++) {
        const d = dist2D(x, z, fords[fi]!.x, fords[fi]!.z);
        if (d < dFord) dFord = d;
      }

      const roadW = (1 - smoothstep(2.1, 4.4, dRoad)) * (rDist > 5.0 || dFord < 7.0 ? 1.0 : 0.25);
      const fordCobbleW = (1 - smoothstep(4.5, 7.8, dFord)) * 0.65;
      const bankSandW = (1 - smoothstep(4.5, 11.0, rDist)) * (h < 0.85 ? 0.75 : 0.25);
      const cliffRockW = smoothstep(0.88, 0.72, normal.y) * 0.9 + smoothstep(3.4, 5.5, h) * 0.65;

      const forestNoise = noiseMed((x + MAP_HALF) * 0.065 + 7.3, (z + MAP_HALF) * 0.065 + 3.1);
      const forestW = smoothstep(0.42, 0.78, forestNoise) * 0.65 * (1 - roadW);

      let wGrass = Math.max(0.05, 1.0 - roadW - cliffRockW * 0.8 - bankSandW * 0.7 - forestW * 0.5);
      let wForest = forestW;
      let wRoad = clamp(roadW + fordCobbleW * 0.5, 0, 1);
      let wRock = clamp(cliffRockW + bankSandW + fordCobbleW * 0.35, 0, 1);

      const sum = wGrass + wForest + wRoad + wRock || 1;
      wGrass /= sum;
      wForest /= sum;
      wRoad /= sum;
      wRock /= sum;

      const bIdx = idx * 4;
      biomeWeights[bIdx] = Math.round(wGrass * 255);
      biomeWeights[bIdx + 1] = Math.round(wForest * 255);
      biomeWeights[bIdx + 2] = Math.round(wRoad * 255);
      biomeWeights[bIdx + 3] = Math.round(wRock * 255);
    }
  }

  const initialBuildings: InitialBuildingSpawn[] = [];
  const initialUnits: InitialUnitSpawn[] = [];
  const initialResources: InitialResourceSpawn[] = [];
  const initialAnimals: InitialAnimalSpawn[] = [];

  const isTerrainValidForSpawn = (x: number, z: number, minHeight = 0.28, minNormalY = 0.84): boolean => {
    if (Math.abs(x) > MAP_HALF - 6 || Math.abs(z) > MAP_HALF - 6) return false;
    const h = sampleHeight(x, z);
    if (h < minHeight) return false;
    const n = sampleNormal(x, z);
    if (n.y < minNormalY) return false;
    const { cx, cz } = worldToCell(x, z);
    return walkableStatic[cz * gridSize + cx] === 1;
  };

  const findValidSpotNear = (
    cx: number,
    cz: number,
    minHeight = 0.28,
    maxOffset = 8,
  ): { x: number; z: number } | null => {
    if (isTerrainValidForSpawn(cx, cz, minHeight)) return { x: cx, z: cz };
    for (let r = 1.5; r <= maxOffset; r += 1.5) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const tx = cx + Math.cos(a) * r;
        const tz = cz + Math.sin(a) * r;
        if (isTerrainValidForSpawn(tx, tz, minHeight)) {
          return { x: tx, z: tz };
        }
      }
    }
    return null;
  };

  const peasantSettlements: PeasantSettlement[] = [];

  const isTooCloseToSettlement = (x: number, z: number, basePad = 14.5, questPad = 12.5): boolean => {
    for (const b of topo.bases) {
      if (dist2D(x, z, b.pos.x, b.pos.z) < basePad) return true;
    }
    if (dist2D(x, z, questZones.samuraiHouse.x, questZones.samuraiHouse.z) < questPad) return true;
    if (dist2D(x, z, questZones.banditCamp.x, questZones.banditCamp.z) < questPad) return true;
    if (dist2D(x, z, questZones.edoiaCity.x, questZones.edoiaCity.z) < questPad + 3.5) return true;
    if (dist2D(x, z, questZones.shumonVillage.x, questZones.shumonVillage.z) < questPad + 3.5) return true;
    for (let pi = 0; pi < peasantSettlements.length; pi++) {
      const ps = peasantSettlements[pi]!;
      const pPad = ps.kind === 'homestead' ? 11.5 : 8.5;
      if (dist2D(x, z, ps.center.x, ps.center.z) < pPad) return true;
    }
    return false;
  };

  const isOnRoadOrFord = (x: number, z: number, pad = 4.2): boolean => {
    for (let ri = 0; ri < topo.roads.length; ri++) {
      if (distToPolyline(x, z, topo.roads[ri]!) < pad) return true;
    }
    for (let fi = 0; fi < fords.length; fi++) {
      if (dist2D(x, z, fords[fi]!.x, fords[fi]!.z) < pad + 3.5) return true;
    }
    return false;
  };

  const isNearExisting = (x: number, z: number, minDist: number): boolean => {
    for (let i = 0; i < initialResources.length; i++) {
      const r = initialResources[i]!;
      if (dist2D(x, z, r.x, r.z) < minDist) return true;
    }
    for (let i = 0; i < initialBuildings.length; i++) {
      const b = initialBuildings[i]!;
      if (dist2D(x, z, b.x, b.z) < minDist + 3.0) return true;
    }
    return false;
  };

  // 3. Spawn 100% BALANCED Starting Bases, Units & Starting Resources for EVERY Playable Clan (2-5 players!)
  const toriiSpots: ToriiSpot[] = [];
  const groveCenters: GroveSpec[] = [];

  for (const bSpec of topo.bases) {
    const bp = bSpec.pos;
    const team = bSpec.team;
    // Direction vector pointing smoothly toward map center (0, 0)
    const toCenterAngle = Math.atan2(-bp.x, -bp.z);
    const fwdX = Math.sin(toCenterAngle);
    const fwdZ = Math.cos(toCenterAngle);
    const rightX = Math.cos(toCenterAngle);
    const rightZ = -Math.sin(toCenterAngle);

    initialBuildings.push({
      kind: 'town_center',
      team,
      x: bp.x,
      z: bp.z,
      rotation: toCenterAngle,
    });

    // 4 Starting Villagers + 1 Samurai Scout around TC
    const villOffsets: Array<{ f: number; r: number; role: InitialUnitSpawn['autoRole'] }> = [
      { f: 5.5, r: -3.2, role: 'chop' },
      { f: 5.8, r: 0.0, role: 'chop' },
      { f: 5.5, r: 3.2, role: 'forage' },
      { f: 3.2, r: 5.2, role: 'forage' },
    ];
    for (const vo of villOffsets) {
      initialUnits.push({
        kind: 'villager',
        team,
        x: bp.x + fwdX * vo.f + rightX * vo.r,
        z: bp.z + fwdZ * vo.f + rightZ * vo.r,
        rotation: toCenterAngle,
        autoRole: vo.role,
      });
    }
    initialUnits.push({
      kind: 'samurai',
      team,
      x: bp.x + fwdX * 7.8,
      z: bp.z + fwdZ * 7.8,
      rotation: toCenterAngle,
      autoRole: 'patrol',
      patrolTarget: { x: bp.x + fwdX * 16, z: bp.z + fwdZ * 16 },
    });

    // Balanced mirrored starting Gold Mine (16m left-flank)
    const gPos = findValidSpotNear(bp.x - rightX * 15.5 + fwdX * 5, bp.z - rightZ * 15.5 + fwdZ * 5, 0.3, 6);
    if (gPos) {
      initialResources.push({
        kind: 'gold_mine',
        x: gPos.x,
        z: gPos.z,
        rotation: rng() * Math.PI * 2,
        scale: 1.0,
        amount: 900,
      });
    }

    // Balanced mirrored starting Stone Mine (16m right-rear)
    const sPos = findValidSpotNear(bp.x + rightX * 15.5 - fwdX * 5, bp.z + rightZ * 15.5 - fwdZ * 5, 0.3, 6);
    if (sPos) {
      initialResources.push({
        kind: 'stone_mine',
        x: sPos.x,
        z: sPos.z,
        rotation: rng() * Math.PI * 2,
        scale: 1.0,
        amount: 650,
      });
    }

    // Balanced starting Berry Bush patch (4 bushes on forward-right)
    const berryCenter = findValidSpotNear(bp.x + fwdX * 11 + rightX * 9.5, bp.z + fwdZ * 11 + rightZ * 9.5, 0.25, 5);
    if (berryCenter) {
      for (const off of [
        { x: -1.6, z: -1.4 },
        { x: 1.6, z: -1.2 },
        { x: -1.4, z: 1.5 },
        { x: 1.7, z: 1.4 },
      ]) {
        const bx = berryCenter.x + off.x;
        const bz = berryCenter.z + off.z;
        if (isTerrainValidForSpawn(bx, bz, 0.2)) {
          initialResources.push({
            kind: 'berry_bush',
            x: bx,
            z: bz,
            rotation: rng() * Math.PI * 2,
            scale: 0.92 + rng() * 0.22,
            amount: 140,
          });
        }
      }
    }

    // Balanced starting Deer herd (3 deer) near each clan
    const deerC = findValidSpotNear(bp.x + fwdX * 16 - rightX * 12, bp.z + fwdZ * 16 - rightZ * 12, 0.25, 6);
    if (deerC) {
      for (let d = 0; d < 3; d++) {
        const da = (d / 3) * Math.PI * 2;
        const dx = deerC.x + Math.cos(da) * 2.8;
        const dz = deerC.z + Math.sin(da) * 2.8;
        if (isTerrainValidForSpawn(dx, dz, 0.22, 0.82)) {
          initialAnimals.push({ kind: 'deer', team: null, x: dx, z: dz, rotation: rng() * Math.PI * 2 });
        }
      }
    }

    // Dedicated starting Sakura & Bamboo woodlines behind/beside every base
    groveCenters.push(
      {
        x: bp.x - fwdX * 16 - rightX * 12,
        z: bp.z - fwdZ * 16 - rightZ * 12,
        radius: 10,
        count: 16,
        weights: [0.45, 0.45, 0.1, 0.0],
      },
      {
        x: bp.x - fwdX * 15 + rightX * 14,
        z: bp.z - fwdZ * 15 + rightZ * 14,
        radius: 10,
        count: 14,
        weights: [0.4, 0.35, 0.25, 0.0],
      },
    );

    // Scenic Vermilion Torii gate framing approach to every clan's village!
    const tPos = findValidSpotNear(bp.x + fwdX * 13.5, bp.z + fwdZ * 13.5, 0.32, 4);
    if (tPos) {
      toriiSpots.push({ x: tPos.x, z: tPos.z, angle: toCenterAngle });
    }
  }

  // Extra Torii at sacred Amaterasu shrine spot
  const shrineSpot = findValidSpotNear(topo.shrineAnchor.x, topo.shrineAnchor.z, 0.3, 6);
  if (shrineSpot) {
    toriiSpots.push({ x: shrineSpot.x, z: shrineSpot.z, angle: 0.55 });
  }

  // 4. Contested Neutral Gold, Stone & Berry Patches
  for (const gs of topo.goldSpots) {
    const spot = findValidSpotNear(gs.x, gs.z, 0.3, 7);
    if (spot && !isNearExisting(spot.x, spot.z, 5.0)) {
      initialResources.push({
        kind: 'gold_mine',
        x: spot.x,
        z: spot.z,
        rotation: rng() * Math.PI * 2,
        scale: 1.05,
        amount: 1100,
      });
    }
  }
  for (const ss of topo.stoneSpots) {
    const spot = findValidSpotNear(ss.x, ss.z, 0.3, 7);
    if (spot && !isNearExisting(spot.x, spot.z, 5.0)) {
      initialResources.push({
        kind: 'stone_mine',
        x: spot.x,
        z: spot.z,
        rotation: rng() * Math.PI * 2,
        scale: 1.02,
        amount: 700,
      });
    }
  }
  for (const bc of topo.berrySpots) {
    const center = findValidSpotNear(bc.x, bc.z, 0.28, 5);
    if (center) {
      for (const off of [
        { x: -1.5, z: -1.4 },
        { x: 1.5, z: -1.2 },
        { x: -1.3, z: 1.4 },
        { x: 1.6, z: 1.3 },
      ]) {
        const bx = center.x + off.x;
        const bz = center.z + off.z;
        if (isTerrainValidForSpawn(bx, bz, 0.2) && !isNearExisting(bx, bz, 1.8)) {
          initialResources.push({
            kind: 'berry_bush',
            x: bx,
            z: bz,
            rotation: rng() * Math.PI * 2,
            scale: 0.9 + rng() * 0.22,
            amount: 130,
          });
        }
      }
    }
  }

  // 4.5. 9 Picturesque Peaceful Rural Peasant Settlements (5 Lone Homesteads + 4 Isolated Cottages)
  // Strictly clear of clan TCs, river water, steep mountain rims, Edoia town, and Shumon bandit camps!
  const isSpotClearForPeasantSite = (cx: number, cz: number, minSiteSpacing: number, checkRadius: number): boolean => {
    if (Math.abs(cx) > MAP_HALF - 30 || Math.abs(cz) > MAP_HALF - 30) return false;
    if (topo.riverDist(cx, cz) < 14.5) return false;
    if (isTooCloseToSettlement(cx, cz, 26, 20)) return false;
    if (dist2D(cx, cz, topo.shrineAnchor.x, topo.shrineAnchor.z) < 16) return false;
    if (isOnRoadOrFord(cx, cz, 8.5)) return false;
    if (isNearExisting(cx, cz, 7.5)) return false;

    for (const ps of peasantSettlements) {
      if (dist2D(cx, cz, ps.center.x, ps.center.z) < minSiteSpacing) return false;
    }

    // Verify center + surrounding building footprint points are flat, dry, and clear of river/roads
    const probes: Array<[number, number]> = [
      [0, 0],
      [checkRadius, 0],
      [-checkRadius, 0],
      [0, checkRadius],
      [0, -checkRadius],
    ];
    for (const [ox, oz] of probes) {
      const px = cx + ox;
      const pz = cz + oz;
      if (!isTerrainValidForSpawn(px, pz, 0.38, 0.86)) return false;
      if (topo.riverDist(px, pz) < 11.0) return false;
      if (isOnRoadOrFord(px, pz, 5.2)) return false;
      if (isNearExisting(px, pz, 4.5)) return false;
    }
    return true;
  };

  const ruralCandidateAnchors: Vec2[] = [
    { x: -112, z: 32 },
    { x: 112, z: -32 },
    { x: -34, z: -112 },
    { x: 34, z: 112 },
    { x: -114, z: -48 },
    { x: 114, z: 48 },
    { x: 48, z: 114 },
    { x: -48, z: -114 },
    { x: -64, z: 54 },
    { x: 64, z: -54 },
    { x: -58, z: -56 },
    { x: 58, z: 56 },
    { x: -110, z: 108 },
    { x: 110, z: -108 },
    { x: -108, z: -110 },
    { x: 108, z: 110 },
    { x: -16, z: 74 },
    { x: 16, z: -74 },
    { x: -78, z: -6 },
    { x: 78, z: 6 },
    { x: -6, z: -78 },
    { x: 6, z: 78 },
  ];

  // Deterministic site plan: 5 Homesteads + 4 Isolated Cottages = 9 rural sites
  const siteTemplates: Array<{
    kind: 'homestead' | 'cottage';
    name: string;
    farmCount: number;
    hasMill: boolean;
    peasantCount: number;
  }> = [
    { kind: 'homestead', name: 'Хутор Тихой Реки', farmCount: 2, hasMill: true, peasantCount: 3 },
    { kind: 'cottage', name: 'Лесная хижина Сакуры', farmCount: 0, hasMill: false, peasantCount: 2 },
    { kind: 'homestead', name: 'Рисовая усадьба Долины', farmCount: 2, hasMill: false, peasantCount: 2 },
    { kind: 'cottage', name: 'Уединённый домик у рощи', farmCount: 0, hasMill: false, peasantCount: 1 },
    { kind: 'homestead', name: 'Дальнее хозяйство с амбаром', farmCount: 2, hasMill: true, peasantCount: 3 },
    { kind: 'cottage', name: 'Хижина на тропе бамбука', farmCount: 0, hasMill: false, peasantCount: 2 },
    { kind: 'homestead', name: 'Южная пашня крестьян', farmCount: 1, hasMill: false, peasantCount: 2 },
    { kind: 'cottage', name: 'Скромный кров у холмов', farmCount: 0, hasMill: false, peasantCount: 1 },
    { kind: 'homestead', name: 'Северное подворье долины', farmCount: 1, hasMill: false, peasantCount: 2 },
  ];

  const findRuralSiteCenter = (kind: 'homestead' | 'cottage', startIdx: number): Vec2 | null => {
    const checkRad = kind === 'homestead' ? 6.2 : 3.2;
    for (const spacing of [34, 26, 20]) {
      for (let c = 0; c < ruralCandidateAnchors.length; c++) {
        const base = ruralCandidateAnchors[(startIdx * 3 + c) % ruralCandidateAnchors.length]!;
        for (let r = 0; r <= 18; r += 3) {
          const steps = r === 0 ? 1 : 8;
          for (let s = 0; s < steps; s++) {
            const ang = (s / steps) * Math.PI * 2 + rng() * 0.4;
            const cx = base.x + Math.cos(ang) * r;
            const cz = base.z + Math.sin(ang) * r;
            if (isSpotClearForPeasantSite(cx, cz, spacing, checkRad)) {
              return { x: cx, z: cz };
            }
          }
        }
      }
    }
    return null;
  };

  for (let si = 0; si < siteTemplates.length; si++) {
    const tpl = siteTemplates[si]!;
    const center = findRuralSiteCenter(tpl.kind, si);
    if (!center) continue;

    const rot = rng() * Math.PI * 2;
    const fwdX = Math.sin(rot);
    const fwdZ = Math.cos(rot);
    const rightX = Math.cos(rot);
    const rightZ = -Math.sin(rot);

    const buildings: PeasantSettlementBuilding[] = [
      { kind: 'house', x: center.x, z: center.z, rotation: rot },
    ];

    if (tpl.kind === 'homestead') {
      const farmOffsets: Array<{ f: number; r: number }> =
        tpl.farmCount >= 2
          ? [
              { f: 5.4, r: -2.4 },
              { f: 5.4, r: 3.4 },
            ]
          : [{ f: 5.4, r: 0.6 }];
      for (const fo of farmOffsets) {
        const fx = center.x + fwdX * fo.f + rightX * fo.r;
        const fz = center.z + fwdZ * fo.f + rightZ * fo.r;
        if (isTerrainValidForSpawn(fx, fz, 0.3, 0.82)) {
          buildings.push({ kind: 'farm', x: fx, z: fz, rotation: rot });
        }
      }
      if (tpl.hasMill) {
        const mx = center.x - rightX * 5.6 - fwdX * 0.8;
        const mz = center.z - rightZ * 5.6 - fwdZ * 0.8;
        if (isTerrainValidForSpawn(mx, mz, 0.3, 0.84)) {
          buildings.push({ kind: 'mill', x: mx, z: mz, rotation: rot + Math.PI * 0.5 });
        }
      }
    }

    const peasantSpawns: Array<{ x: number; z: number; rotation: number }> = [];
    for (let p = 0; p < tpl.peasantCount; p++) {
      const pAng = rot + 0.7 + (p / Math.max(1, tpl.peasantCount)) * Math.PI * 1.6;
      const pRad = tpl.kind === 'homestead' ? 3.2 + (p % 2) * 1.1 : 2.9 + p * 0.7;
      const px = center.x + Math.cos(pAng) * pRad;
      const pz = center.z + Math.sin(pAng) * pRad;
      const validP = findValidSpotNear(px, pz, 0.32, 3.5) ?? { x: center.x + 2.4, z: center.z + 2.4 };
      peasantSpawns.push({ x: validP.x, z: validP.z, rotation: pAng + Math.PI });
    }

    peasantSettlements.push({
      id: si + 1,
      kind: tpl.kind,
      name: tpl.name,
      center,
      buildings,
      peasantSpawns,
    });
  }

  // 5. Scenic Forest Groves across the enlarged 300x300m Shinshu Valley
  groveCenters.push(
    { x: -29, z: 38, radius: 13, count: 18, weights: [0.55, 0.45, 0.0, 0.0] },
    { x: 29, z: -38, radius: 13, count: 18, weights: [0.55, 0.45, 0.0, 0.0] },
    { x: -114, z: 30, radius: 16, count: 24, weights: [0.15, 0.35, 0.35, 0.15] },
    { x: 114, z: -30, radius: 16, count: 24, weights: [0.15, 0.35, 0.35, 0.15] },
    { x: -30, z: -116, radius: 15, count: 22, weights: [0.2, 0.3, 0.35, 0.15] },
    { x: 30, z: 116, radius: 15, count: 22, weights: [0.2, 0.3, 0.35, 0.15] },
    { x: -116, z: 116, radius: 16, count: 24, weights: [0.05, 0.1, 0.35, 0.5] },
    { x: 116, z: -116, radius: 16, count: 24, weights: [0.05, 0.1, 0.35, 0.5] },
    { x: -116, z: -116, radius: 16, count: 22, weights: [0.05, 0.15, 0.35, 0.45] },
    { x: 116, z: 116, radius: 16, count: 22, weights: [0.05, 0.15, 0.35, 0.45] },
  );

  // Tuck small bamboo/sakura groves right beside isolated cottages
  for (const ps of peasantSettlements) {
    if (ps.kind !== 'cottage') continue;
    for (let t = 0; t < 3; t++) {
      const ang = t * 1.9 + rng() * 0.7;
      const dist = 6.8 + rng() * 2.5;
      const tx = ps.center.x + Math.cos(ang) * dist;
      const tz = ps.center.z + Math.sin(ang) * dist;
      if (isOnRoadOrFord(tx, tz, 4.2)) continue;
      if (!isTerrainValidForSpawn(tx, tz, 0.3, 0.85)) continue;
      if (isNearExisting(tx, tz, 2.5)) continue;
      initialResources.push({
        kind: t % 2 === 0 ? 'tree_sakura' : 'tree_bamboo',
        x: tx,
        z: tz,
        rotation: rng() * Math.PI * 2,
        scale: 0.9 + rng() * 0.25,
        amount: 100,
      });
    }
  }

  let treeCount = 0;
  for (const grove of groveCenters) {
    let placed = 0;
    let attempts = 0;
    while (placed < grove.count && attempts < grove.count * 12) {
      attempts++;
      const angle = rng() * Math.PI * 2;
      const dist = Math.sqrt(rng()) * grove.radius;
      const tx = grove.x + Math.cos(angle) * dist;
      const tz = grove.z + Math.sin(angle) * dist;

      if (isTooCloseToSettlement(tx, tz, 14.5, 12.5)) continue;
      if (isOnRoadOrFord(tx, tz, 4.4)) continue;
      if (!isTerrainValidForSpawn(tx, tz, 0.3, 0.85)) continue;
      if (isNearExisting(tx, tz, 2.5)) continue;

      initialResources.push({
        kind: pickTreeKind(rng, grove.weights),
        x: tx,
        z: tz,
        rotation: rng() * Math.PI * 2,
        scale: 0.85 + rng() * 0.35,
        amount: 100,
      });
      placed++;
      treeCount++;
    }
  }

  // Fallback fill to ~360 trees proportional to enlarged 300x300m valley
  let fallbackAttempts = 0;
  while (treeCount < 360 && fallbackAttempts < 1200) {
    fallbackAttempts++;
    const tx = (rng() * 2 - 1) * (MAP_HALF - 8);
    const tz = (rng() * 2 - 1) * (MAP_HALF - 8);
    if (isTooCloseToSettlement(tx, tz, 16, 14)) continue;
    if (isOnRoadOrFord(tx, tz, 5.2)) continue;
    if (!isTerrainValidForSpawn(tx, tz, 0.4, 0.85)) continue;
    if (isNearExisting(tx, tz, 3.0)) continue;

    const h = sampleHeight(tx, tz);
    const kind: TreeKind =
      h > 3.2 ? 'tree_pine' : h > 2.2 ? 'tree_maple' : rng() < 0.5 ? 'tree_sakura' : 'tree_bamboo';
    initialResources.push({
      kind,
      x: tx,
      z: tz,
      rotation: rng() * Math.PI * 2,
      scale: 0.85 + rng() * 0.35,
      amount: 100,
    });
    treeCount++;
  }

  // Kitsune Fox groups + Sacred White Wolf Amaterasu
  for (const fc of [
    { x: -68, z: -31 },
    { x: 68, z: 31 },
  ]) {
    const center = findValidSpotNear(fc.x, fc.z, 0.25, 4);
    if (!center) continue;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const fx = center.x + Math.cos(a) * 2.8;
      const fz = center.z + Math.sin(a) * 2.8;
      if (isTerrainValidForSpawn(fx, fz, 0.25, 0.82)) {
        initialAnimals.push({ kind: 'fox', team: null, x: fx, z: fz, rotation: rng() * Math.PI * 2 });
      }
    }
  }

  const wolfSpot = findValidSpotNear(topo.shrineAnchor.x + 2.5, topo.shrineAnchor.z + 2.5, 0.28, 5) ?? {
    x: topo.shrineAnchor.x + 2.5,
    z: topo.shrineAnchor.z + 2.5,
  };
  initialAnimals.push({
    kind: 'amaterasu_wolf',
    team: null,
    x: wolfSpot.x,
    z: wolfSpot.z,
    rotation: 0.55,
    isSacred: true,
  });

  return {
    seed,
    playerCount,
    mapTitle: topo.mapTitle,
    gridSize,
    worldSize,
    cellSize,
    waterLevel,
    heights,
    biomeWeights,
    walkableStatic,
    playerBase,
    aiBase,
    playerBases,
    questZones,
    peasantSettlements,
    fords,
    toriiSpots,
    initialBuildings,
    initialUnits,
    initialResources,
    initialAnimals,
    sampleHeight,
    sampleNormal,
    isWater,
    worldToCell,
    cellToWorld,
  };
}
