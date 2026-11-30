import type { BuildingKind, CivId, NatureKind, TeamId, UnitKind, Vec2 } from '../data/types.ts';

export const MAP_HALF = 96;
export const MAP_WORLD_SIZE = 192;
export const MAP_GRID_SIZE = 128;
export const MAP_CELL_SIZE = 1.5; // 128 * 1.5 = 192m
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

export interface MapData {
  seed: number;
  gridSize: number;
  worldSize: number;
  cellSize: number;
  waterLevel: number;
  heights: Float32Array;
  /** 128*128*4 RGBA: R=grass, G=forestFloor/moss, B=dirtRoad, A=rock/sand */
  biomeWeights: Uint8Array;
  /** 128*128: 1 = walkable, 0 = deep water / steep cliff */
  walkableStatic: Uint8Array;
  playerBase: Vec2;
  aiBase: Vec2;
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

/**
 * Compute river centerline signed distance and meander coordinate u along diagonal x = z.
 * River winds gracefully from NW (-96, -96) to SE (96, 96).
 */
function riverMetrics(x: number, z: number, phase: number): { dist: number; along: number } {
  const invSqrt2 = Math.SQRT1_2;
  const u = (x + z) * invSqrt2;
  const v = (x - z) * invSqrt2;
  const meander = Math.sin(u * 0.045 + phase) * 9.5 + Math.cos(u * 0.021 - phase * 0.5) * 4.5;
  return {
    dist: Math.abs(v - meander),
    along: u,
  };
}

function riverCenterPointAt(u: number, phase: number): FordInfo {
  const invSqrt2 = Math.SQRT1_2;
  const meander = Math.sin(u * 0.045 + phase) * 9.5 + Math.cos(u * 0.021 - phase * 0.5) * 4.5;
  const dMeander = 9.5 * 0.045 * Math.cos(u * 0.045 + phase) - 4.5 * 0.021 * Math.sin(u * 0.021 - phase * 0.5);
  const crossX = (1 - dMeander) * invSqrt2;
  const crossZ = -(1 + dMeander) * invSqrt2;
  const angle = Math.atan2(crossX, crossZ);
  return {
    x: (u + meander) * invSqrt2,
    z: (u - meander) * invSqrt2,
    angle,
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

export function generateMap(seed: number, _playerCiv?: CivId, _aiCiv?: CivId): MapData {
  const rng = createMulberry32(seed);
  const gridSize = MAP_GRID_SIZE;
  const worldSize = MAP_WORLD_SIZE;
  const cellSize = MAP_CELL_SIZE;
  const waterLevel = WATER_LEVEL;

  const heights = new Float32Array(gridSize * gridSize);
  const biomeWeights = new Uint8Array(gridSize * gridSize * 4);
  const walkableStatic = new Uint8Array(gridSize * gridSize);

  const noiseCoarse = createValueNoise2D(rng, 16);
  const noiseMed = createValueNoise2D(rng, 32);
  const noiseFine = createValueNoise2D(rng, 64);

  const riverPhase = (rng() - 0.5) * 1.4;
  const playerBase: Vec2 = { x: -54, z: 52 };
  const aiBase: Vec2 = { x: 54, z: -52 };

  // Two smooth shallow river crossings where vermilion Japanese Drum Bridges span cleanly
  const ford1U = -34;
  const ford2U = 34;
  const ford1 = riverCenterPointAt(ford1U, riverPhase);
  const ford2 = riverCenterPointAt(ford2U, riverPhase);
  const fords: Array<{ x: number; z: number; angle: number }> = [ford1, ford2];

  const ford1Axis = { rx: Math.sin(ford1.angle), rz: Math.cos(ford1.angle) };
  const ford2Axis = { rx: Math.sin(ford2.angle), rz: Math.cos(ford2.angle) };

  // Winding valley roads connecting Player Base across both Drum Bridge crossings to AI Base
  const roadWestViaFord1: Vec2[] = [
    { x: playerBase.x, z: playerBase.z },
    { x: -45, z: 26 },
    { x: -34, z: 2 },
    { x: ford1.x - 7, z: ford1.z + 7 },
    { x: ford1.x, z: ford1.z },
    { x: ford1.x + 7, z: ford1.z - 7 },
    { x: 4, z: -36 },
    { x: 30, z: -44 },
    { x: aiBase.x, z: aiBase.z },
  ];

  const roadEastViaFord2: Vec2[] = [
    { x: playerBase.x, z: playerBase.z },
    { x: -28, z: 46 },
    { x: -2, z: 36 },
    { x: ford2.x - 7, z: ford2.z + 7 },
    { x: ford2.x, z: ford2.z },
    { x: ford2.x + 7, z: ford2.z - 7 },
    { x: 34, z: -4 },
    { x: 46, z: -28 },
    { x: aiBase.x, z: aiBase.z },
  ];

  const cellToWorld = (cx: number, cz: number): { x: number; z: number } => ({
    x: -MAP_HALF + (cx + 0.5) * cellSize,
    z: -MAP_HALF + (cz + 0.5) * cellSize,
  });

  const worldToCell = (x: number, z: number): { cx: number; cz: number } => ({
    cx: clamp(Math.floor((x + MAP_HALF) / cellSize), 0, gridSize - 1),
    cz: clamp(Math.floor((z + MAP_HALF) / cellSize), 0, gridSize - 1),
  });

  const computeFordMask = (x: number, z: number): number => {
    const dx1 = x - ford1.x;
    const dz1 = z - ford1.z;
    const alongRoad1 = dx1 * ford1Axis.rx + dz1 * ford1Axis.rz;
    const alongRiver1 = -dx1 * ford1Axis.rz + dz1 * ford1Axis.rx;
    const gauss1 = Math.exp(-((alongRoad1 / 12.0) ** 2) - ((alongRiver1 / 7.5) ** 2));

    const dx2 = x - ford2.x;
    const dz2 = z - ford2.z;
    const alongRoad2 = dx2 * ford2Axis.rx + dz2 * ford2Axis.rz;
    const alongRiver2 = -dx2 * ford2Axis.rz + dz2 * ford2Axis.rx;
    const gauss2 = Math.exp(-((alongRoad2 / 12.0) ** 2) - ((alongRiver2 / 7.5) ** 2));

    return Math.max(smoothstep(0.14, 0.65, gauss1), smoothstep(0.14, 0.65, gauss2));
  };

  // 1. Heightfield pass (sunlit Japanese river valley with gentle ridges)
  for (let cz = 0; cz < gridSize; cz++) {
    for (let cx = 0; cx < gridSize; cx++) {
      const { x, z } = cellToWorld(cx, cz);

      const n1 = noiseCoarse((x + MAP_HALF) * 0.04, (z + MAP_HALF) * 0.04) * 2.0 - 1.0;
      const n2 = noiseMed((x + MAP_HALF) * 0.09, (z + MAP_HALF) * 0.09) * 2.0 - 1.0;
      const n3 = noiseFine((x + MAP_HALF) * 0.2, (z + MAP_HALF) * 0.2) * 2.0 - 1.0;
      let h = 1.65 + n1 * 1.1 + n2 * 0.42 + n3 * 0.14;

      // Mountain valley flanks rising softly on outer perimeter
      const edgeDist = Math.max(Math.abs(x), Math.abs(z));
      const flankRise = smoothstep(66, 94, edgeDist) * 4.4;
      h += flankRise;

      // Flatten settlement plateaus smoothly for Town Centers and villages
      const dPlayer = dist2D(x, z, playerBase.x, playerBase.z);
      const dAi = dist2D(x, z, aiBase.x, aiBase.z);
      const playerFlat = 1 - smoothstep(14, 28, dPlayer);
      const aiFlat = 1 - smoothstep(14, 28, dAi);
      h = lerp(h, 1.8, clamp(playerFlat + aiFlat, 0, 1));

      // Gently flatten the center-west sacred meadow around (-28, -10) for Amaterasu's Torii shrine
      const dShrineMeadow = dist2D(x, z, -28, -10);
      const shrineFlat = 1 - smoothstep(7, 15, dShrineMeadow);
      h = lerp(h, 1.7, shrineFlat * 0.75);

      // Carve continuous diagonal winding river across the valley
      const rm = riverMetrics(x, z, riverPhase);
      const riverHalfWidth = 5.6;
      const bankWidth = 10.5;
      const riverT = 1 - smoothstep(riverHalfWidth, bankWidth, rm.dist);
      const fordMask = computeFordMask(x, z);

      if (riverT > 0.001) {
        const bedDepth = -1.65 + n3 * 0.12;
        const riverH = lerp(h, bedDepth, riverT);
        // Keep river crossings shallow and smooth (~ -0.05m) so units walk cleanly across Drum Bridges
        const fordTargetH = -0.05 + n3 * 0.02;
        h = lerp(riverH, Math.max(fordTargetH, riverH), fordMask);
      }

      // Gently grade road corridors
      const dRoad1 = distToPolyline(x, z, roadWestViaFord1);
      const dRoad2 = distToPolyline(x, z, roadEastViaFord2);
      const dRoad = Math.min(dRoad1, dRoad2);
      const roadMask = 1 - smoothstep(2.6, 5.2, dRoad);
      if (roadMask > 0 && rm.dist > bankWidth) {
        h = lerp(h, Math.max(0.65, h), roadMask * 0.35);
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

      // Biome weights (RGBA normalized to sum 255):
      // R=mossyMeadowGrass, G=bambooForestFloor, B=gravelPath, A=riverPebble/mountainRock
      const rm = riverMetrics(x, z, riverPhase);
      const dRoad = Math.min(distToPolyline(x, z, roadWestViaFord1), distToPolyline(x, z, roadEastViaFord2));
      const dFord = Math.min(dist2D(x, z, ford1.x, ford1.z), dist2D(x, z, ford2.x, ford2.z));

      const roadW = (1 - smoothstep(2.1, 4.4, dRoad)) * (rm.dist > 5.0 || dFord < 7.0 ? 1.0 : 0.25);
      const fordCobbleW = (1 - smoothstep(4.5, 7.8, dFord)) * 0.65;
      const bankSandW = (1 - smoothstep(4.5, 11.0, rm.dist)) * (h < 0.85 ? 0.75 : 0.25);
      const cliffRockW = smoothstep(0.88, 0.72, normal.y) * 0.9 + smoothstep(3.4, 5.5, h) * 0.65;

      const forestNoise = noiseMed((x + MAP_HALF) * 0.08 + 7.3, (z + MAP_HALF) * 0.08 + 3.1);
      const forestFloorW = smoothstep(0.54, 0.82, forestNoise) * (1 - roadW) * 0.72;
      const grassW = Math.max(0.15, 1.0 - roadW * 0.85 - bankSandW * 0.6 - cliffRockW * 0.7 - forestFloorW * 0.5);

      const wR = grassW;
      const wG = forestFloorW;
      const wB = roadW + fordCobbleW * 0.45;
      const wA = Math.max(bankSandW, cliffRockW) + fordCobbleW * 0.55;
      const sum = wR + wG + wB + wA || 1;

      const bIdx = idx * 4;
      biomeWeights[bIdx] = Math.round((wR / sum) * 255);
      biomeWeights[bIdx + 1] = Math.round((wG / sum) * 255);
      biomeWeights[bIdx + 2] = Math.round((wB / sum) * 255);
      biomeWeights[bIdx + 3] = Math.round((wA / sum) * 255);
    }
  }

  const isTerrainValidForSpawn = (x: number, z: number, minHeight = 0.25, maxSlope = 0.86): boolean => {
    if (Math.abs(x) > MAP_HALF - 5 || Math.abs(z) > MAP_HALF - 5) return false;
    const h = sampleHeight(x, z);
    if (h < minHeight) return false;
    const n = sampleNormal(x, z);
    return n.y >= maxSlope;
  };

  // 3. Symmetric Japanese Starting Settlements (Player SW (-54, 52), AI NE (54, -52))
  // All units spaced >= 3.5m apart!
  const initialBuildings: InitialBuildingSpawn[] = [];
  const initialUnits: InitialUnitSpawn[] = [];

  for (const team of [0, 1] as const) {
    const base = team === 0 ? playerBase : aiBase;
    const s = team === 0 ? 1 : -1;
    const tcRot = team === 0 ? Math.PI * 0.75 : -Math.PI * 0.25;
    const houseRot = team === 0 ? 0.4 : -2.7;
    const fwdRot = team === 0 ? 0.75 : -2.35;

    initialBuildings.push(
      { kind: 'town_center', team, x: base.x, z: base.z, rotation: tcRot },
      { kind: 'house', team, x: base.x - 9.5 * s, z: base.z + 6.5 * s, rotation: houseRot },
    );

    initialUnits.push(
      // 4 Villagers (Хякусё): 2 chop nearby bamboo/sakura, 1 forages berries, 1 ready
      { kind: 'villager', team, x: base.x - 4.5 * s, z: base.z - 7.5 * s, rotation: 0.5 * s, autoRole: 'chop' },
      { kind: 'villager', team, x: base.x - 8.5 * s, z: base.z - 4.5 * s, rotation: 0.8 * s, autoRole: 'chop' },
      { kind: 'villager', team, x: base.x + 7.5 * s, z: base.z + 3.5 * s, rotation: -1.1 * s, autoRole: 'forage' },
      { kind: 'villager', team, x: base.x + 6.0 * s, z: base.z - 5.5 * s, rotation: 0.6 * s, autoRole: 'idle' },
      // 2 Ashigaru, 1 Samurai, 1 Yumi, 1 Cavalry (every unit >= 4.4m apart)
      {
        kind: 'ashigaru',
        team,
        x: base.x + 10.0 * s,
        z: base.z - 7.5 * s,
        rotation: fwdRot,
        autoRole: 'patrol',
        patrolTarget: { x: base.x + 16.0 * s, z: base.z - 14.5 * s },
      },
      { kind: 'ashigaru', team, x: base.x + 14.5 * s, z: base.z - 6.5 * s, rotation: fwdRot, autoRole: 'idle' },
      { kind: 'samurai', team, x: base.x + 12.0 * s, z: base.z - 11.5 * s, rotation: fwdRot, autoRole: 'idle' },
      { kind: 'yumi', team, x: base.x + 7.5 * s, z: base.z - 11.5 * s, rotation: fwdRot, autoRole: 'idle' },
      {
        kind: 'cavalry',
        team,
        x: base.x + 16.5 * s,
        z: base.z - 10.5 * s,
        rotation: fwdRot,
        autoRole: 'patrol',
        patrolTarget: { x: base.x + 10.5 * s, z: base.z - 16.5 * s },
      },
    );
  }

  // 4. Scenic Torii Gates (4 roadside & shrine entrance spots)
  const toriiSpots: Array<{ x: number; z: number; angle: number }> = [];
  const toriiCandidates: Array<{ x: number; z: number; angle: number }> = [
    // 1. Player village road gate approaching Ford 1
    { x: -39, z: 14, angle: Math.atan2(ford1.x + 45, ford1.z - 26) },
    // 2. AI village road gate approaching Ford 2
    { x: 39, z: -14, angle: Math.atan2(ford2.x - 45, ford2.z + 26) },
    // 3. Center-west sacred meadow Torii grove (Amaterasu Wolf shrine entrance)
    { x: -28, z: -10, angle: 0.55 },
    // 4. Center-east valley shrine Torii gate
    { x: 28, z: 10, angle: -2.59 },
  ];

  const isNearBuilding = (x: number, z: number, pad: number): boolean => {
    for (const b of initialBuildings) {
      if (dist2D(x, z, b.x, b.z) < pad) return true;
    }
    return false;
  };

  for (const tc of toriiCandidates) {
    let sx = tc.x;
    let sz = tc.z;
    if (!isTerrainValidForSpawn(sx, sz, 0.35, 0.86) || isNearBuilding(sx, sz, 8.0)) {
      for (let r = 2; r <= 12; r += 2) {
        let found = false;
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          const px = tc.x + Math.cos(ang) * r;
          const pz = tc.z + Math.sin(ang) * r;
          if (isTerrainValidForSpawn(px, pz, 0.35, 0.86) && !isNearBuilding(px, pz, 8.0)) {
            sx = px;
            sz = pz;
            found = true;
            break;
          }
        }
        if (found) break;
      }
    }
    toriiSpots.push({ x: sx, z: sz, angle: tc.angle });
  }

  // 5. Resources & Japanese Wildlife
  const initialResources: InitialResourceSpawn[] = [];
  const initialAnimals: InitialAnimalSpawn[] = [];

  const isNearExisting = (x: number, z: number, minSpacing: number): boolean => {
    for (const b of initialBuildings) {
      if (dist2D(x, z, b.x, b.z) < minSpacing + 5.0) return true;
    }
    for (const t of toriiSpots) {
      if (dist2D(x, z, t.x, t.z) < minSpacing + 4.0) return true;
    }
    for (const r of initialResources) {
      if (dist2D(x, z, r.x, r.z) < minSpacing) return true;
    }
    return false;
  };

  const isOnRoadOrFord = (x: number, z: number, pad = 4.2): boolean => {
    const dRoad = Math.min(distToPolyline(x, z, roadWestViaFord1), distToPolyline(x, z, roadEastViaFord2));
    if (dRoad < pad) return true;
    if (dist2D(x, z, ford1.x, ford1.z) < 9.5 || dist2D(x, z, ford2.x, ford2.z) < 9.5) return true;
    return false;
  };

  const findValidSpotNear = (cx: number, cz: number, minHeight = 0.3, minRoadPad = 3.2): Vec2 | null => {
    if (isTerrainValidForSpawn(cx, cz, minHeight) && !isOnRoadOrFord(cx, cz, minRoadPad) && !isNearExisting(cx, cz, 2.2)) {
      return { x: cx, z: cz };
    }
    for (let r = 2; r <= 20; r += 2) {
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const px = cx + Math.cos(ang) * r;
        const pz = cz + Math.sin(ang) * r;
        if (isTerrainValidForSpawn(px, pz, minHeight) && !isOnRoadOrFord(px, pz, minRoadPad) && !isNearExisting(px, pz, 2.2)) {
          return { x: px, z: pz };
        }
      }
    }
    return null;
  };

  // 8 Gold Mines: 2 near Player base, 2 near AI base, 4 contested near Drum Bridges & valley center
  const goldCoords: Vec2[] = [
    { x: playerBase.x - 16, z: playerBase.z + 18 },
    { x: playerBase.x + 2, z: playerBase.z + 20 },
    { x: aiBase.x + 16, z: aiBase.z - 18 },
    { x: aiBase.x - 2, z: aiBase.z - 20 },
    { x: -16, z: 12 },
    { x: 16, z: -12 },
    { x: ford1.x - 12, z: ford1.z + 11 },
    { x: ford2.x + 12, z: ford2.z - 11 },
  ];
  for (const g of goldCoords) {
    const spot = findValidSpotNear(g.x, g.z, 0.28, 3.0);
    if (spot) {
      initialResources.push({
        kind: 'gold_mine',
        x: spot.x,
        z: spot.z,
        rotation: rng() * Math.PI * 2,
        scale: 1.0,
        amount: 800,
      });
    }
  }

  // 6 Stone Quarries: 2 near Player base, 2 near AI base, 2 contested
  const stoneCoords: Vec2[] = [
    { x: playerBase.x - 22, z: playerBase.z - 2 },
    { x: playerBase.x + 18, z: playerBase.z + 14 },
    { x: aiBase.x + 22, z: aiBase.z + 2 },
    { x: aiBase.x - 18, z: aiBase.z - 14 },
    { x: -40, z: 4 },
    { x: 40, z: -4 },
  ];
  for (const s of stoneCoords) {
    const spot = findValidSpotNear(s.x, s.z, 0.28, 3.0);
    if (spot) {
      initialResources.push({
        kind: 'stone_mine',
        x: spot.x,
        z: spot.z,
        rotation: rng() * Math.PI * 2,
        scale: 1.0,
        amount: 550,
      });
    }
  }

  // 4 Tea / Berry Bush patches (4 bushes each)
  const berryCenters: Vec2[] = [
    { x: playerBase.x + 11, z: playerBase.z + 8 },
    { x: aiBase.x - 11, z: aiBase.z - 8 },
    { x: -46, z: -14 },
    { x: 46, z: 14 },
  ];
  const berryOffsets: Vec2[] = [
    { x: -1.6, z: -1.4 },
    { x: 1.6, z: -1.2 },
    { x: -1.4, z: 1.5 },
    { x: 1.7, z: 1.4 },
  ];
  for (const bc of berryCenters) {
    const center = findValidSpotNear(bc.x, bc.z, 0.28, 3.5) ?? bc;
    for (const off of berryOffsets) {
      const bx = center.x + off.x;
      const bz = center.z + off.z;
      if (isTerrainValidForSpawn(bx, bz, 0.2)) {
        initialResources.push({
          kind: 'berry_bush',
          x: bx,
          z: bz,
          rotation: rng() * Math.PI * 2,
          scale: 0.9 + rng() * 0.25,
          amount: 125,
        });
      }
    }
  }

  // Rich Japanese forest groves using all 4 tree kinds:
  // Sakura near villages & riverbanks, Bamboo thickets, Autumn Maple on hillsides, Black Pine on high ridges
  const groveCenters: GroveSpec[] = [
    // Player starting woodlines (Sakura + Bamboo right next to village)
    { x: playerBase.x - 14, z: playerBase.z - 15, radius: 9, count: 16, weights: [0.45, 0.45, 0.1, 0.0] },
    { x: playerBase.x + 6, z: playerBase.z + 28, radius: 10, count: 16, weights: [0.4, 0.35, 0.25, 0.0] },
    // AI starting woodlines (Sakura + Bamboo)
    { x: aiBase.x + 14, z: aiBase.z + 15, radius: 9, count: 16, weights: [0.45, 0.45, 0.1, 0.0] },
    { x: aiBase.x - 6, z: aiBase.z - 28, radius: 10, count: 16, weights: [0.4, 0.35, 0.25, 0.0] },
    // Riverbank Sakura & Bamboo groves
    { x: -18, z: 24, radius: 9, count: 14, weights: [0.6, 0.4, 0.0, 0.0] },
    { x: 18, z: -24, radius: 9, count: 14, weights: [0.6, 0.4, 0.0, 0.0] },
    // Hillside Autumn Momiji Maple & Bamboo thickets
    { x: -76, z: 22, radius: 13, count: 18, weights: [0.15, 0.35, 0.35, 0.15] },
    { x: -18, z: 76, radius: 12, count: 16, weights: [0.25, 0.35, 0.3, 0.1] },
    { x: 76, z: -22, radius: 13, count: 18, weights: [0.15, 0.35, 0.35, 0.15] },
    { x: 18, z: -76, radius: 12, count: 16, weights: [0.25, 0.35, 0.3, 0.1] },
    // High ridge Japanese Black Pine & Autumn Maple groves
    { x: -74, z: 74, radius: 13, count: 18, weights: [0.05, 0.1, 0.35, 0.5] },
    { x: 74, z: -74, radius: 13, count: 18, weights: [0.05, 0.1, 0.35, 0.5] },
    { x: -60, z: -50, radius: 11, count: 15, weights: [0.1, 0.15, 0.35, 0.4] },
    { x: 60, z: 50, radius: 11, count: 15, weights: [0.1, 0.15, 0.35, 0.4] },
  ];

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

      if (dist2D(tx, tz, playerBase.x, playerBase.z) < 13.5) continue;
      if (dist2D(tx, tz, aiBase.x, aiBase.z) < 13.5) continue;
      if (isOnRoadOrFord(tx, tz, 4.2)) continue;
      if (!isTerrainValidForSpawn(tx, tz, 0.3, 0.85)) continue;
      if (isNearExisting(tx, tz, 2.4)) continue;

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

  // Ensure scenic Sakura/Maple ring around the sacred center-west Torii shrine
  const shrineTorii = toriiSpots[2];
  if (shrineTorii) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const tx = shrineTorii.x + Math.cos(a) * 6.8;
      const tz = shrineTorii.z + Math.sin(a) * 6.8;
      if (isTerrainValidForSpawn(tx, tz, 0.3, 0.84) && !isOnRoadOrFord(tx, tz, 3.6) && !isNearExisting(tx, tz, 2.4)) {
        initialResources.push({
          kind: i % 2 === 0 ? 'tree_sakura' : 'tree_maple',
          x: tx,
          z: tz,
          rotation: rng() * Math.PI * 2,
          scale: 0.95 + rng() * 0.25,
          amount: 100,
        });
        treeCount++;
      }
    }
  }

  // Fallback fill to ~200 trees
  let fallbackAttempts = 0;
  while (treeCount < 196 && fallbackAttempts < 600) {
    fallbackAttempts++;
    const tx = (rng() * 2 - 1) * (MAP_HALF - 8);
    const tz = (rng() * 2 - 1) * (MAP_HALF - 8);
    if (dist2D(tx, tz, playerBase.x, playerBase.z) < 16) continue;
    if (dist2D(tx, tz, aiBase.x, aiBase.z) < 16) continue;
    if (isOnRoadOrFord(tx, tz, 5.0)) continue;
    if (!isTerrainValidForSpawn(tx, tz, 0.4, 0.85)) continue;
    if (isNearExisting(tx, tz, 2.8)) continue;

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

  // 2 herds of sacred Nara Deer (4 each)
  const deerClusters: Vec2[] = [
    { x: -24, z: 62 },
    { x: 24, z: -62 },
  ];
  for (const dc of deerClusters) {
    const center = findValidSpotNear(dc.x, dc.z, 0.25, 2.0) ?? dc;
    let spawned = 0;
    for (let i = 0; i < 12 && spawned < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const r = i < 4 ? 3.0 : 4.5;
      const dx = center.x + Math.cos(a) * r;
      const dz = center.z + Math.sin(a) * r;
      if (isTerrainValidForSpawn(dx, dz, 0.25, 0.82)) {
        initialAnimals.push({
          kind: 'deer',
          team: null,
          x: dx,
          z: dz,
          rotation: rng() * Math.PI * 2,
        });
        spawned++;
      }
    }
  }

  // 2 groups of agile orange Kitsune Foxes (3 each)
  const foxClusters: Vec2[] = [
    { x: -56, z: -26 },
    { x: 56, z: 26 },
  ];
  for (const fc of foxClusters) {
    const center = findValidSpotNear(fc.x, fc.z, 0.25, 2.0) ?? fc;
    let spawned = 0;
    for (let i = 0; i < 12 && spawned < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const r = i < 3 ? 2.6 : 4.2;
      const fx = center.x + Math.cos(a) * r;
      const fz = center.z + Math.sin(a) * r;
      if (isTerrainValidForSpawn(fx, fz, 0.25, 0.82)) {
        initialAnimals.push({
          kind: 'fox',
          team: null,
          x: fx,
          z: fz,
          rotation: rng() * Math.PI * 2,
        });
        spawned++;
      }
    }
  }

  // 1 peaceful Sacred White Wolf Amaterasu patrolling near the center-west Torii grove (Easter egg!)
  const wolfAnchor = shrineTorii ?? { x: -28, z: -10, angle: 0.55 };
  const wolfSpot = findValidSpotNear(wolfAnchor.x + 2.5, wolfAnchor.z + 2.5, 0.28, 2.0) ?? {
    x: wolfAnchor.x + 2.5,
    z: wolfAnchor.z + 2.5,
  };
  initialAnimals.push({
    kind: 'amaterasu_wolf',
    team: null,
    x: wolfSpot.x,
    z: wolfSpot.z,
    rotation: wolfAnchor.angle,
    isSacred: true,
  });

  return {
    seed,
    gridSize,
    worldSize,
    cellSize,
    waterLevel,
    heights,
    biomeWeights,
    walkableStatic,
    playerBase,
    aiBase,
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
