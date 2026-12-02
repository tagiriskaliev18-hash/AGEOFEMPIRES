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

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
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

function buildTopology(playerCount: PlayerCount, rng: () => number): TopologyLayout {
  const mapRot = rng() * Math.PI * 2;
  const mirror = rng() < 0.5 ? 1 : -1;
  const cosR = Math.cos(mapRot);
  const sinR = Math.sin(mapRot);

  const rotPt = (lx: number, lz: number): Vec2 => {
    const mx = lx * mirror;
    return {
      x: mx * cosR - lz * sinR,
      z: mx * sinR + lz * cosR,
    };
  };

  const invRotPt = (wx: number, wz: number): Vec2 => {
    const mx = wx * cosR + wz * sinR;
    const mz = -wx * sinR + wz * cosR;
    return {
      x: mx * mirror,
      z: mz,
    };
  };

  // Transform a local crossing direction vector (cx, cz) into world bridge angle:
  // WorldRenderer uses fwd = (sin(angle), cos(angle)) for crossing direction.
  const rotCrossingAngle = (cx: number, cz: number): number => {
    const mx = cx * mirror;
    const wcx = mx * cosR - cz * sinR;
    const wcz = mx * sinR + cz * cosR;
    return Math.atan2(wcx, wcz);
  };

  const makeFord = (lx: number, lz: number, cx: number, cz: number): FordInfo => {
    const p = rotPt(lx, lz);
    return { x: p.x, z: p.z, angle: rotCrossingAngle(cx, cz) };
  };

  let mapTitle = 'Долина Синсю';
  let bases: Array<{ team: PlayableTeamId; pos: Vec2 }> = [];
  let fords: FordInfo[] = [];
  let roads: Vec2[][] = [];
  let localRiverDist: (lx: number, lz: number) => number;
  let preferredShrine: Vec2 | null = null;
  let extraIslandGold: Vec2[] = [];
  let extraIslandStone: Vec2[] = [];

  if (playerCount === 2) {
    const R = 84 + rng() * 12; // [84, 96]
    const lateralShift = (rng() - 0.5) * 22; // Keep diametrically opposite (180 deg)
    const anchorA: Vec2 = rotPt(-lateralShift, R);
    const anchorB: Vec2 = rotPt(lateralShift, -R);
    const shuffledAnchors = shuffleInPlace([anchorA, anchorB], rng);
    bases = [
      { team: 0, pos: shuffledAnchors[0]! },
      { team: 1, pos: shuffledAnchors[1]! },
    ];

    const riverStyle = Math.floor(rng() * 3);

    if (riverStyle === 0) {
      // Style 0: Meandering River
      mapTitle = 'Долина Синсю · Извилистая река (1×1)';
      const amp1 = 8 + rng() * 7; // [8, 15]
      const freq1 = 0.028 + rng() * 0.016; // [0.028, 0.044]
      const phase1 = (rng() - 0.5) * Math.PI * 2;
      const amp2 = 1.8 + rng() * 3.2;
      const freq2 = 0.013 + rng() * 0.008;
      const phase2 = (rng() - 0.5) * Math.PI * 2;

      const zRiver = (u: number): number =>
        amp1 * Math.sin(u * freq1 + phase1) + amp2 * Math.cos(u * freq2 + phase2);
      const dzdu = (u: number): number =>
        amp1 * freq1 * Math.cos(u * freq1 + phase1) - amp2 * freq2 * Math.sin(u * freq2 + phase2);

      localRiverDist = (lx, lz) => {
        const slope = dzdu(lx);
        return Math.abs(lz - zRiver(lx)) / Math.hypot(1, slope);
      };

      const uBridge = 54 + rng() * 18; // [54, 72]
      const midOffset = (rng() - 0.5) * 28; // [-14, 14]
      const uList = [-uBridge, midOffset, uBridge];
      const bPlus = rotPt(-lateralShift, R);
      const bMinus = rotPt(lateralShift, -R);

      for (const u of uList) {
        const zr = zRiver(u);
        const slope = dzdu(u);
        const len = Math.hypot(-slope, 1);
        const cx = -slope / len;
        const cz = 1 / len;
        const ford = makeFord(u, zr, cx, cz);
        fords.push(ford);

        const appPlus = rotPt(u + cx * 12, zr + cz * 12);
        const appMinus = rotPt(u - cx * 12, zr - cz * 12);
        roads.push([bPlus, appPlus, { x: ford.x, z: ford.z }, appMinus, bMinus]);
      }
    } else if (riverStyle === 1) {
      // Style 1: Twin-Channel Split River Island
      mapTitle = 'Остров Золотого Храма (1×1)';
      const splitHalf = 42 + rng() * 6; // [42, 48]
      const splitGap = 27.5 + rng() * 2.5; // central island radius ~22m
      const ampOuter = 4 + rng() * 4;
      const freqOuter = 0.025 + rng() * 0.015;
      const phaseOuter = (rng() - 0.5) * Math.PI * 2;

      const bell = (u: number): number => 1 - smoothstep(12, splitHalf + 14, Math.abs(u));

      const zBase = (u: number): number =>
        ampOuter * Math.sin(u * freqOuter + phaseOuter) * (1 - 0.55 * bell(u));
      const zTop = (u: number): number => zBase(u) + splitGap * bell(u);
      const zBot = (u: number): number => zBase(u) - splitGap * bell(u);
      const dzTop = (u: number): number => {
        const eps = 0.25;
        return (zTop(u + eps) - zTop(u - eps)) / (2 * eps);
      };
      const dzBot = (u: number): number => {
        const eps = 0.25;
        return (zBot(u + eps) - zBot(u - eps)) / (2 * eps);
      };

      localRiverDist = (lx, lz) => {
        const d1 = Math.abs(lz - zTop(lx)) / Math.hypot(1, dzTop(lx));
        const d2 = Math.abs(lz - zBot(lx)) / Math.hypot(1, dzBot(lx));
        return Math.min(d1, d2);
      };

      const uFlank = splitHalf + 24 + rng() * 10; // [66, 78]
      const uIslandN = (rng() - 0.5) * 14;
      const uIslandS = (rng() - 0.5) * 14;

      const bPlus = rotPt(-lateralShift, R);
      const bMinus = rotPt(lateralShift, -R);
      const islandCenter = rotPt(0, zBase(0));
      preferredShrine = islandCenter;

      // 2 outer flank bridges
      for (const uf of [-uFlank, uFlank]) {
        const zf = zBase(uf);
        const slope = dzTop(uf); // bell == 0 at flank
        const len = Math.hypot(-slope, 1);
        const cx = -slope / len;
        const cz = 1 / len;
        const ford = makeFord(uf, zf, cx, cz);
        fords.push(ford);
        roads.push([
          bPlus,
          rotPt(uf + cx * 12, zf + cz * 12),
          { x: ford.x, z: ford.z },
          rotPt(uf - cx * 12, zf - cz * 12),
          bMinus,
        ]);
      }

      // 2 island bridges (North/South channels)
      const sN = dzTop(uIslandN);
      const lN = Math.hypot(-sN, 1);
      const fordN = makeFord(uIslandN, zTop(uIslandN), -sN / lN, 1 / lN);
      fords.push(fordN);

      const sS = dzBot(uIslandS);
      const lS = Math.hypot(-sS, 1);
      const fordS = makeFord(uIslandS, zBot(uIslandS), -sS / lS, 1 / lS);
      fords.push(fordS);

      roads.push([
        bPlus,
        rotPt(uIslandN - (sN / lN) * 12, zTop(uIslandN) + (1 / lN) * 12),
        { x: fordN.x, z: fordN.z },
        islandCenter,
        { x: fordS.x, z: fordS.z },
        rotPt(uIslandS + (sS / lS) * 12, zBot(uIslandS) - (1 / lS) * 12),
        bMinus,
      ]);

      // Symmetric contested treasure on the island
      const islOff = 10 + rng() * 3;
      extraIslandGold = [rotPt(-islOff, zBase(-islOff) * 0.5), rotPt(islOff, zBase(islOff) * 0.5)];
      extraIslandStone = [rotPt(0, zBase(0) + 11), rotPt(0, zBase(0) - 11)];
    } else {
      // Style 2: Central Sacred Lake & Twin Streams
      mapTitle = 'Священное озеро (1×1)';
      const lakeCx = (rng() - 0.5) * 16; // +-8m
      const lakeCz = (rng() - 0.5) * 6; // small center offset
      const lakeWaterR = 19.5 + rng() * 3.5; // ~21m water radius
      const lakeCoreR = lakeWaterR - 5.4;

      const ampL = 6 + rng() * 7;
      const freqL = 0.03 + rng() * 0.016;
      const ampR = 6 + rng() * 7;
      const freqR = 0.03 + rng() * 0.016;
      const dirSignL = rng() < 0.5 ? 1 : -1;
      const dirSignR = rng() < 0.5 ? 1 : -1;

      const zLeft = (u: number): number => lakeCz + dirSignL * ampL * Math.sin((u - lakeCx) * freqL);
      const dzLeft = (u: number): number => dirSignL * ampL * freqL * Math.cos((u - lakeCx) * freqL);
      const zRight = (u: number): number => lakeCz + dirSignR * ampR * Math.sin((u - lakeCx) * freqR);
      const dzRight = (u: number): number => dirSignR * ampR * freqR * Math.cos((u - lakeCx) * freqR);

      localRiverDist = (lx, lz) => {
        const dLake = Math.max(0, Math.hypot(lx - lakeCx, lz - lakeCz) - lakeCoreR);
        const dL =
          lx <= lakeCx
            ? Math.abs(lz - zLeft(lx)) / Math.hypot(1, dzLeft(lx))
            : Math.hypot(lx - lakeCx, lz - lakeCz);
        const dR =
          lx >= lakeCx
            ? Math.abs(lz - zRight(lx)) / Math.hypot(1, dzRight(lx))
            : Math.hypot(lx - lakeCx, lz - lakeCz);
        return Math.min(dLake, dL, dR);
      };

      const innerSpan = lakeWaterR + 15 + rng() * 6; // ~36..42m from lake center
      const uWestInner = lakeCx - innerSpan;
      const uEastInner = lakeCx + innerSpan;
      const outerSide = rng() < 0.5 ? -1 : 1;
      const uOuter = clamp(lakeCx + outerSide * (innerSpan + 38 + rng() * 10), -94, 94);

      const bridgeUList = [uWestInner, uEastInner, uOuter];
      const bPlus = rotPt(-lateralShift, R);
      const bMinus = rotPt(lateralShift, -R);

      for (const u of bridgeUList) {
        const isLeft = u < lakeCx;
        const zr = isLeft ? zLeft(u) : zRight(u);
        const slope = isLeft ? dzLeft(u) : dzRight(u);
        const len = Math.hypot(-slope, 1);
        const cx = -slope / len;
        const cz = 1 / len;
        const ford = makeFord(u, zr, cx, cz);
        fords.push(ford);
        roads.push([
          bPlus,
          rotPt(u + cx * 12, zr + cz * 12),
          { x: ford.x, z: ford.z },
          rotPt(u - cx * 12, zr - cz * 12),
          bMinus,
        ]);
      }
    }
  } else if (playerCount === 3) {
    // 3 PLAYERS — 120 deg equal spacing + 3 curving river arms
    mapTitle = 'Тройное Кольцо (3 игрока · 3 Клана)';
    const R = 94 + rng() * 10; // [94, 104]
    const baseAngles = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
    const anchors = baseAngles.map((a) => rotPt(Math.cos(a) * R, Math.sin(a) * R));
    const shuffledAnchors = shuffleInPlace(anchors, rng);
    bases = shuffledAnchors.map((pos, idx) => ({ team: idx as PlayableTeamId, pos }));

    const armAngles = baseAngles.map((a) => a + Math.PI / 3);
    const armAmp = 3.5 + rng() * 4.5;
    const armFreq = 0.036 + rng() * 0.02;
    const armPhase = (rng() - 0.5) * Math.PI * 2;
    const centerDryR = 25 + rng() * 5;
    const fordR = 52 + rng() * 12;

    for (const a of armAngles) {
      const ax = Math.cos(a);
      const az = Math.sin(a);
      const px = -az;
      const pz = ax;
      const offset = Math.sin(fordR * armFreq + armPhase) * armAmp;
      const dOffset = armAmp * armFreq * Math.cos(fordR * armFreq + armPhase);
      // River tangent along arm: (ax + dOffset * px, az + dOffset * pz)
      const tx = ax + dOffset * px;
      const tz = az + dOffset * pz;
      fords.push(makeFord(ax * fordR + px * offset, az * fordR + pz * offset, -tz, tx));
    }

    for (let i = 0; i < 3; i++) {
      const a0 = anchors[i]!;
      const a1 = anchors[(i + 1) % 3]!;
      roads.push([a0, fords[i]!, a1]);
      roads.push([a0, { x: 0, z: 0 }]);
    }

    localRiverDist = (lx, lz) => {
      let minD = 999;
      for (const a of armAngles) {
        const ax = Math.cos(a);
        const az = Math.sin(a);
        const proj = lx * ax + lz * az;
        const clampedProj = Math.max(centerDryR, proj);
        const wave = Math.sin(clampedProj * armFreq + armPhase) * armAmp;
        const perp = -lx * az + lz * ax - wave;
        const d = proj < centerDryR ? Math.hypot(centerDryR - proj, perp) : Math.abs(perp);
        if (d < minD) minD = d;
      }
      return minD;
    };
  } else if (playerCount === 4) {
    // 4 PLAYERS — 90 deg equal spacing + Cross river channels
    mapTitle = 'Крест Сэнгоку (4 игрока · 4 Стороны)';
    const R = 94 + rng() * 10; // [94, 104]
    const baseAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
    const anchors = baseAngles.map((a) => rotPt(Math.cos(a) * R, Math.sin(a) * R));
    const shuffledAnchors = shuffleInPlace(anchors, rng);
    bases = shuffledAnchors.map((pos, idx) => ({ team: idx as PlayableTeamId, pos }));

    const centerDryR = 26 + rng() * 5;
    const outerDryR = 86 + rng() * 12;
    const ampH = 3.5 + rng() * 4.0;
    const freqH = 0.032 + rng() * 0.018;
    const phaseH = (rng() - 0.5) * Math.PI * 2;
    const ampV = 3.5 + rng() * 4.0;
    const freqV = 0.032 + rng() * 0.018;
    const phaseV = (rng() - 0.5) * Math.PI * 2;
    const fordD = 50 + rng() * 14;

    const meanderH = (x: number): number => Math.sin(x * freqH + phaseH) * ampH;
    const dMeanderH = (x: number): number => ampH * freqH * Math.cos(x * freqH + phaseH);
    const meanderV = (z: number): number => Math.sin(z * freqV + phaseV) * ampV;
    const dMeanderV = (z: number): number => ampV * freqV * Math.cos(z * freqV + phaseV);

    // 4 Fords: West (-fordD,0), North (0,-fordD), East (+fordD,0), South (0,+fordD)
    const fordWest = makeFord(-fordD, meanderH(-fordD), -dMeanderH(-fordD), 1);
    const fordEast = makeFord(fordD, meanderH(fordD), -dMeanderH(fordD), 1);
    const fordNorth = makeFord(meanderV(-fordD), -fordD, 1, -dMeanderV(-fordD));
    const fordSouth = makeFord(meanderV(fordD), fordD, 1, -dMeanderV(fordD));
    fords = [fordWest, fordEast, fordNorth, fordSouth];

    // anchors: 0=(+,+), 1=(-,+), 2=(-,-), 3=(+,-) in local coords
    roads = [
      [anchors[0]!, fordEast, anchors[3]!],
      [anchors[3]!, fordNorth, anchors[2]!],
      [anchors[2]!, fordWest, anchors[1]!],
      [anchors[1]!, fordSouth, anchors[0]!],
      [anchors[0]!, { x: 0, z: 0 }, anchors[2]!],
      [anchors[1]!, { x: 0, z: 0 }, anchors[3]!],
    ];

    localRiverDist = (lx, lz) => {
      const absX = Math.abs(lx);
      const absZ = Math.abs(lz);
      const hClamped = clamp(absX, centerDryR, outerDryR) * Math.sign(lx || 1);
      const dxOut = absX < centerDryR ? centerDryR - absX : absX > outerDryR ? absX - outerDryR : 0;
      const dH = Math.hypot(dxOut, lz - meanderH(hClamped));

      const vClamped = clamp(absZ, centerDryR, outerDryR) * Math.sign(lz || 1);
      const dzOut = absZ < centerDryR ? centerDryR - absZ : absZ > outerDryR ? absZ - outerDryR : 0;
      const dV = Math.hypot(lx - meanderV(vClamped), dzOut);

      return Math.min(dH, dV);
    };
  } else {
    // 5 PLAYERS — 72 deg equal spacing + Circular Moat River
    mapTitle = 'Великое Кольцо Сёгуната (5 игроков)';
    const R = 94 + rng() * 10; // [94, 104]
    const moatR = R * 0.58 + (rng() - 0.5) * 4; // keeps R - moatR >= 35m
    const waveAmp = 2.0 + rng() * 3.0;
    const wavePhase = (rng() - 0.5) * Math.PI * 2;

    const baseAngles = [0, 1, 2, 3, 4].map((i) => (i * Math.PI * 2) / 5);
    const anchors = baseAngles.map((a) => rotPt(Math.cos(a) * R, Math.sin(a) * R));
    const shuffledAnchors = shuffleInPlace(anchors, rng);
    bases = shuffledAnchors.map((pos, idx) => ({ team: idx as PlayableTeamId, pos }));

    for (let i = 0; i < 5; i++) {
      const ang = baseAngles[i]!;
      const rFord = moatR + Math.sin(ang * 5 + wavePhase) * waveAmp;
      const ford = makeFord(Math.cos(ang) * rFord, Math.sin(ang) * rFord, -Math.cos(ang), -Math.sin(ang));
      fords.push(ford);
      roads.push([anchors[i]!, { x: ford.x, z: ford.z }, { x: 0, z: 0 }]);
    }
    for (let i = 0; i < 5; i++) {
      roads.push([anchors[i]!, anchors[(i + 1) % 5]!]);
    }

    localRiverDist = (lx, lz) => {
      const r = Math.hypot(lx, lz);
      const wave = Math.sin(Math.atan2(lz, lx) * 5.0 + wavePhase) * waveAmp;
      return Math.abs(r - (moatR + wave));
    };
  }

  const riverDist = (x: number, z: number): number => {
    const local = invRotPt(x, z);
    return localRiverDist(local.x, local.z);
  };

  // Safe placement helper for quest zones, shrine, and contested resources
  const isInsideSafeBounds = (x: number, z: number, margin = 26): boolean =>
    Math.abs(x) <= MAP_HALF - margin && Math.abs(z) <= MAP_HALF - margin;

  const minDistToBases = (x: number, z: number): number => {
    let best = Infinity;
    for (const b of bases) {
      const d = dist2D(x, z, b.pos.x, b.pos.z);
      if (d < best) best = d;
    }
    return best;
  };

  const minDistToFords = (x: number, z: number): number => {
    let best = Infinity;
    for (const f of fords) {
      const d = dist2D(x, z, f.x, f.z);
      if (d < best) best = d;
    }
    return best;
  };

  const minDistToList = (x: number, z: number, pts: Vec2[]): number => {
    let best = Infinity;
    for (const p of pts) {
      const d = dist2D(x, z, p.x, p.z);
      if (d < best) best = d;
    }
    return best;
  };

  const findSafeDrySpot = (
    targetAngle: number,
    minR: number,
    maxR: number,
    minBaseDist: number,
    minRiverDist: number,
    existingPts: Vec2[],
    minOtherDist: number,
    extraCheck?: (p: Vec2) => boolean,
  ): Vec2 => {
    const check = (p: Vec2, baseD: number, rivD: number, othD: number, fordD: number, useExtra: boolean): boolean => {
      if (!isInsideSafeBounds(p.x, p.z, 26)) return false;
      if (riverDist(p.x, p.z) < rivD) return false;
      if (minDistToBases(p.x, p.z) < baseD) return false;
      if (minDistToFords(p.x, p.z) < fordD) return false;
      if (minDistToList(p.x, p.z, existingPts) < othD) return false;
      if (useExtra && extraCheck && !extraCheck(p)) return false;
      return true;
    };

    // Pass 1: Strict search near targetAngle with randomized jitter
    for (let attempt = 0; attempt < 180; attempt++) {
      const spread = attempt < 60 ? 0.55 : attempt < 120 ? 1.25 : Math.PI;
      const a = targetAngle + (rng() * 2 - 1) * spread;
      const r = minR + rng() * Math.max(1, maxR - minR);
      const p = { x: Math.cos(a) * r, z: Math.sin(a) * r };
      if (check(p, minBaseDist, minRiverDist, minOtherDist, 18, true)) {
        return p;
      }
    }

    // Pass 2: Systematic grid + polar relaxation
    for (const [bScale, rScale, oScale, fScale, useExtra] of [
      [1.0, 1.0, 0.85, 16, true],
      [0.92, 0.9, 0.78, 15, false],
      [0.82, 0.75, 0.65, 12, false],
    ] as const) {
      for (let step = 0; step < 200; step++) {
        const a = targetAngle + (step / 200) * Math.PI * 2;
        const r = minR + ((step * 37) % 100) * 0.01 * Math.max(1, maxR - minR);
        const p = { x: Math.cos(a) * r, z: Math.sin(a) * r };
        if (check(p, minBaseDist * bScale, minRiverDist * rScale, minOtherDist * oScale, fScale, useExtra)) {
          return p;
        }
      }
    }

    // Pass 3: Guaranteed full-map dry fallback scan
    let bestPt: Vec2 = { x: 0, z: 0 };
    let bestScore = -Infinity;
    for (let gx = -114; gx <= 114; gx += 12) {
      for (let gz = -114; gz <= 114; gz += 12) {
        const rd = riverDist(gx, gz);
        const bd = minDistToBases(gx, gz);
        const od = minDistToList(gx, gz, existingPts);
        const fd = minDistToFords(gx, gz);
        const score = Math.min(rd, minRiverDist) * 2 + Math.min(bd, minBaseDist) + Math.min(od, minOtherDist) + Math.min(fd, 16);
        if (score > bestScore && rd >= 11 && bd >= 28) {
          bestScore = score;
          bestPt = { x: gx, z: gz };
        }
      }
    }
    return bestPt;
  };

  // 3. Randomized, Balanced, Collision-Free Quest Zones
  const b0 = bases.find((b) => b.team === 0)!.pos;
  const ang0 = Math.atan2(b0.z, b0.x);
  const placedQuests: Vec2[] = [];

  // Samurai House prefers Player 0's side of the valley (dist to b0 in [38, 68])
  const samSide = rng() < 0.5 ? 1 : -1;
  const samTargetAng = ang0 + samSide * (0.45 + rng() * 0.45);
  const samuraiHouse = findSafeDrySpot(
    samTargetAng,
    55,
    120,
    36,
    17,
    placedQuests,
    38,
    (p) => {
      const d0 = dist2D(p.x, p.z, b0.x, b0.z);
      return d0 >= 38 && d0 <= 68;
    },
  );
  placedQuests.push(samuraiHouse);

  // Remaining 3 quest zones distributed across distinct quadrants
  const quadrantOffsets = shuffleInPlace([Math.PI * 0.55, Math.PI, -Math.PI * 0.55], rng);
  const minRQuest = playerCount === 5 ? 20 : 42;
  const maxRQuest = 118;

  const banditCamp = findSafeDrySpot(
    ang0 + quadrantOffsets[0]!,
    minRQuest,
    maxRQuest,
    44,
    17.5,
    placedQuests,
    38,
  );
  placedQuests.push(banditCamp);

  const edoiaCity = findSafeDrySpot(
    ang0 + quadrantOffsets[1]!,
    minRQuest,
    maxRQuest,
    44,
    18,
    placedQuests,
    38,
  );
  placedQuests.push(edoiaCity);

  const shumonVillage = findSafeDrySpot(
    ang0 + quadrantOffsets[2]!,
    minRQuest,
    maxRQuest,
    44,
    18,
    placedQuests,
    38,
  );
  placedQuests.push(shumonVillage);

  const questZones: QuestZones = {
    samuraiHouse,
    banditCamp,
    edoiaCity,
    shumonVillage,
  };

  // Shrine anchor (on Treasure Island in Style 1, otherwise on a safe dry clearing)
  let shrineAnchor: Vec2;
  if (
    preferredShrine &&
    riverDist(preferredShrine.x, preferredShrine.z) >= 12 &&
    minDistToList(preferredShrine.x, preferredShrine.z, placedQuests) >= 24
  ) {
    shrineAnchor = preferredShrine;
  } else {
    shrineAnchor = findSafeDrySpot(
      ang0 + (rng() - 0.5) * Math.PI * 2,
      20,
      96,
      32,
      14,
      placedQuests,
      24,
    );
  }

  // 4. Balanced Symmetric Contested Gold, Stone & Berry Spots
  const goldSpots: Vec2[] = [];
  const stoneSpots: Vec2[] = [];
  const berrySpots: Vec2[] = [];
  const allResSpots: Vec2[] = [...placedQuests, shrineAnchor];

  const isSpotSafeForResource = (p: Vec2, minResSpacing: number): boolean => {
    if (!isInsideSafeBounds(p.x, p.z, 22)) return false;
    if (riverDist(p.x, p.z) < 12.5) return false;
    if (minDistToBases(p.x, p.z) < 32) return false;
    if (minDistToFords(p.x, p.z) < 13) return false;
    if (minDistToList(p.x, p.z, placedQuests) < 19) return false;
    if (dist2D(p.x, p.z, shrineAnchor.x, shrineAnchor.z) < 11) return false;
    if (minDistToList(p.x, p.z, allResSpots) < minResSpacing) return false;
    return true;
  };

  if (playerCount === 2) {
    // Seed symmetric island mines first if present and safe
    for (const ig of extraIslandGold) {
      if (isSpotSafeForResource(ig, 11)) {
        goldSpots.push(ig);
        allResSpots.push(ig);
      }
    }
    for (const is of extraIslandStone) {
      if (isSpotSafeForResource(is, 11)) {
        stoneSpots.push(is);
        allResSpots.push(is);
      }
    }

    const addSymmetricPairs = (target: Vec2[], pairCount: number, rMin: number, rMax: number, minSpacing: number): void => {
      let added = 0;
      for (let attempt = 0; attempt < 220 && added < pairCount; attempt++) {
        const lx = (rng() * 2 - 1) * rMax;
        const lz = (rng() * 2 - 1) * rMax;
        const d = Math.hypot(lx, lz);
        if (d < rMin || d > rMax) continue;
        const pA = rotPt(lx, lz);
        const pB = rotPt(-lx, -lz);
        if (dist2D(pA.x, pA.z, pB.x, pB.z) < minSpacing) continue;
        if (isSpotSafeForResource(pA, minSpacing) && isSpotSafeForResource(pB, minSpacing)) {
          target.push(pA, pB);
          allResSpots.push(pA, pB);
          added++;
        }
      }
    };

    const neededGoldPairs = Math.max(1, 2 - Math.floor(goldSpots.length / 2));
    const neededStonePairs = Math.max(1, 2 - Math.floor(stoneSpots.length / 2));
    addSymmetricPairs(goldSpots, neededGoldPairs, 28, 86, 15);
    addSymmetricPairs(stoneSpots, neededStonePairs, 30, 92, 15);
    addSymmetricPairs(berrySpots, 1, 34, 88, 16);
  } else {
    // N-fold rotational symmetry around the map for 3-5P fairness
    const baseLocalAngles = bases.map((b) => {
      const l = invRotPt(b.pos.x, b.pos.z);
      return Math.atan2(l.z, l.x);
    });
    // Sort base local angles consistently so rotational offsets stay symmetric
    baseLocalAngles.sort((a, b) => a - b);

    const addRotationalRing = (target: Vec2[], rMin: number, rMax: number, minSpacing: number): void => {
      for (let attempt = 0; attempt < 180; attempt++) {
        const r = rMin + rng() * (rMax - rMin);
        const dAng = (rng() * 2 - 1) * Math.PI;
        const ring = baseLocalAngles.map((a) => rotPt(Math.cos(a + dAng) * r, Math.sin(a + dAng) * r));
        let ok = true;
        for (let i = 0; i < ring.length; i++) {
          const p = ring[i]!;
          if (!isSpotSafeForResource(p, minSpacing)) {
            ok = false;
            break;
          }
          for (let j = i + 1; j < ring.length; j++) {
            if (dist2D(p.x, p.z, ring[j]!.x, ring[j]!.z) < minSpacing) {
              ok = false;
              break;
            }
          }
          if (!ok) break;
        }
        if (ok) {
          for (const p of ring) {
            target.push(p);
            allResSpots.push(p);
          }
          return;
        }
      }
    };

    addRotationalRing(goldSpots, 24, 92, 14);
    addRotationalRing(stoneSpots, 30, 88, 14);
    addRotationalRing(berrySpots, 36, 94, 15);
  }

  return {
    mapTitle,
    bases,
    fords,
    roads,
    questZones,
    riverDist,
    goldSpots,
    stoneSpots,
    berrySpots,
    shrineAnchor,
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

  const topo = buildTopology(playerCount, rng);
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
  const isInFordCorridor = (x: number, z: number): boolean => {
    for (let i = 0; i < fords.length; i++) {
      const f = fords[i]!;
      const ax = fordAxes[i]!;
      const dx = x - f.x;
      const dz = z - f.z;
      const alongRoad = dx * ax.rx + dz * ax.rz;
      const alongRiver = -dx * ax.rz + dz * ax.rx;
      if (Math.abs(alongRoad) <= 13.0 && Math.abs(alongRiver) <= 5.8) {
        return true;
      }
    }
    return false;
  };
  const computeFordMask = (x: number, z: number): number => {
    let best = 0;
    for (let i = 0; i < fords.length; i++) {
      const f = fords[i]!;
      const ax = fordAxes[i]!;
      const dx = x - f.x;
      const dz = z - f.z;
      const alongRoad = dx * ax.rx + dz * ax.rz;
      const alongRiver = -dx * ax.rz + dz * ax.rx;
      const g = Math.exp(-((alongRoad / 13.5) ** 2) - ((alongRiver / 8.8) ** 2));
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
        const fordTargetH = -0.04 + n3 * 0.02;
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
      const isCrossingCell = (fordMask > 0.2 || isInFordCorridor(x, z)) && normal.y >= 0.68;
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
    if (Math.abs(x) > MAP_HALF - 8 || Math.abs(z) > MAP_HALF - 8) return false;
    const h = sampleHeight(x, z);
    if (h < minHeight || h < waterLevel) return false;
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

  // Pick randomized biome flavor & relative eco layout angles once per seed (equal fairness for all players)
  const biomeFlavor = Math.floor(rng() * 3); // 0: Sakura/Bamboo, 1: Autumn Maple/Pine, 2: Balanced Mixed
  const ecoGoldRel = (rng() < 0.5 ? 1 : -1) * (1.1 + rng() * 0.85);
  const ecoStoneRel = ecoGoldRel + (rng() < 0.5 ? 1 : -1) * (1.85 + rng() * 0.75);
  const ecoBerrySide = rng() < 0.5 ? 1 : -1;
  const ecoBerryRel = ecoBerrySide * (0.55 + rng() * 0.55);
  const ecoDeerRel = -ecoBerrySide * (0.55 + rng() * 0.65);
  const ecoGrove1Rel = Math.PI - 0.55 + (rng() - 0.5) * 0.45;
  const ecoGrove2Rel = Math.PI + 0.55 + (rng() - 0.5) * 0.45;

  const findBaseEcoSpot = (
    bp: Vec2,
    targetWorldAngle: number,
    targetDist: number,
    minTcDist: number,
    minResClearance: number,
  ): Vec2 | null => {
    const angleDeltas = [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.15, -1.15, 1.6, -1.6, 2.2, -2.2, Math.PI];
    for (const rOff of [0, 2.0, -1.5, 4.0, 6.0]) {
      const r = Math.max(minTcDist, targetDist + rOff);
      for (const da of angleDeltas) {
        const a = targetWorldAngle + da;
        const px = bp.x + Math.sin(a) * r;
        const pz = bp.z + Math.cos(a) * r;
        if (dist2D(px, pz, bp.x, bp.z) < minTcDist) continue;
        if (topo.riverDist(px, pz) < 11.0) continue;
        if (isOnRoadOrFord(px, pz, 4.6)) continue;
        if (isNearExisting(px, pz, minResClearance)) continue;
        if (isTerrainValidForSpawn(px, pz, 0.28, 0.82)) {
          return { x: px, z: pz };
        }
      }
    }
    // Last-resort ring scan around base
    for (let r = minTcDist; r <= 24; r += 2) {
      for (let s = 0; s < 24; s++) {
        const a = (s / 24) * Math.PI * 2;
        const px = bp.x + Math.sin(a) * r;
        const pz = bp.z + Math.cos(a) * r;
        if (topo.riverDist(px, pz) >= 10.5 && !isNearExisting(px, pz, 3.2) && isTerrainValidForSpawn(px, pz, 0.25, 0.8)) {
          return { x: px, z: pz };
        }
      }
    }
    return null;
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
      const vx = bp.x + fwdX * vo.f + rightX * vo.r;
      const vz = bp.z + fwdZ * vo.f + rightZ * vo.r;
      const safeV = findValidSpotNear(vx, vz, 0.2, 4) ?? { x: bp.x + 4, z: bp.z + 4 };
      initialUnits.push({
        kind: 'villager',
        team,
        x: safeV.x,
        z: safeV.z,
        rotation: toCenterAngle,
        autoRole: vo.role,
      });
    }
    const scoutSpot = findValidSpotNear(bp.x + fwdX * 7.8, bp.z + fwdZ * 7.8, 0.2, 4) ?? { x: bp.x + fwdX * 6, z: bp.z + fwdZ * 6 };
    initialUnits.push({
      kind: 'samurai',
      team,
      x: scoutSpot.x,
      z: scoutSpot.z,
      rotation: toCenterAngle,
      autoRole: 'patrol',
      patrolTarget: { x: bp.x + fwdX * 16, z: bp.z + fwdZ * 16 },
    });

    // Balanced randomized-angle starting Gold Mine (900 gold, >= 16m from TC)
    const gPos = findBaseEcoSpot(bp, toCenterAngle + ecoGoldRel, 16.5, 16.0, 4.2);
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

    // Balanced randomized-angle starting Stone Mine (650 stone, >= 16m from TC)
    const sPos = findBaseEcoSpot(bp, toCenterAngle + ecoStoneRel, 17.0, 16.0, 4.2);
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

    // Balanced randomized-angle starting Berry Bush patch (4 bushes, 140 food each)
    const berryCenter = findBaseEcoSpot(bp, toCenterAngle + ecoBerryRel, 16.5, 15.0, 4.0);
    if (berryCenter) {
      for (const off of [
        { x: -1.6, z: -1.4 },
        { x: 1.6, z: -1.2 },
        { x: -1.4, z: 1.5 },
        { x: 1.7, z: 1.4 },
      ]) {
        const bx = berryCenter.x + off.x;
        const bz = berryCenter.z + off.z;
        if (isTerrainValidForSpawn(bx, bz, 0.2) && topo.riverDist(bx, bz) >= 10.5) {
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

    // Balanced randomized-angle starting Deer herd (3 deer) near each clan
    const deerC = findBaseEcoSpot(bp, toCenterAngle + ecoDeerRel, 19.5, 16.0, 3.5);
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

    // Dedicated starting Sakura & Bamboo woodlines at randomized angles behind/beside every base
    const g1Ang = toCenterAngle + ecoGrove1Rel;
    const g2Ang = toCenterAngle + ecoGrove2Rel;
    const g3Ang = toCenterAngle + Math.PI + (rng() - 0.5) * 0.55;
    const baseGroveW1: [number, number, number, number] =
      biomeFlavor === 1 ? [0.25, 0.25, 0.4, 0.1] : [0.45, 0.45, 0.1, 0.0];
    const baseGroveW2: [number, number, number, number] =
      biomeFlavor === 1 ? [0.2, 0.2, 0.45, 0.15] : [0.4, 0.35, 0.25, 0.0];
    groveCenters.push(
      {
        x: bp.x + Math.sin(g1Ang) * 20,
        z: bp.z + Math.cos(g1Ang) * 20,
        radius: 12,
        count: 26,
        weights: baseGroveW1,
      },
      {
        x: bp.x + Math.sin(g2Ang) * 20,
        z: bp.z + Math.cos(g2Ang) * 20,
        radius: 12,
        count: 24,
        weights: baseGroveW2,
      },
      {
        x: bp.x + Math.sin(g3Ang) * 26,
        z: bp.z + Math.cos(g3Ang) * 26,
        radius: 11.5,
        count: 18,
        weights: baseGroveW1,
      },
    );

    // Scenic Vermilion Torii gate framing approach to every clan's village!
    const tPos = findValidSpotNear(bp.x + fwdX * 13.5, bp.z + fwdZ * 13.5, 0.32, 4);
    if (tPos && topo.riverDist(tPos.x, tPos.z) >= 10) {
      toriiSpots.push({ x: tPos.x, z: tPos.z, angle: toCenterAngle });
    }
  }

  // Extra Torii at sacred Amaterasu shrine spot
  const shrineSpot = findValidSpotNear(topo.shrineAnchor.x, topo.shrineAnchor.z, 0.3, 6);
  if (shrineSpot && topo.riverDist(shrineSpot.x, shrineSpot.z) >= 10) {
    toriiSpots.push({ x: shrineSpot.x, z: shrineSpot.z, angle: rng() * Math.PI * 2 });
  }

  // 4. Contested Neutral Gold, Stone & Berry Patches
  for (const gs of topo.goldSpots) {
    const spot = findValidSpotNear(gs.x, gs.z, 0.3, 7);
    if (spot && topo.riverDist(spot.x, spot.z) >= 10.5 && !isNearExisting(spot.x, spot.z, 5.0)) {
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
    if (spot && topo.riverDist(spot.x, spot.z) >= 10.5 && !isNearExisting(spot.x, spot.z, 5.0)) {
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
    if (center && topo.riverDist(center.x, center.z) >= 10.5) {
      for (const off of [
        { x: -1.5, z: -1.4 },
        { x: 1.5, z: -1.2 },
        { x: -1.3, z: 1.4 },
        { x: 1.6, z: 1.3 },
      ]) {
        const bx = center.x + off.x;
        const bz = center.z + off.z;
        if (isTerrainValidForSpawn(bx, bz, 0.2) && topo.riverDist(bx, bz) >= 10.0 && !isNearExisting(bx, bz, 1.8)) {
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

  // Generate randomized & rotated rural candidate anchors across the 300x300m valley
  const ruralCandidateAnchors: Vec2[] = [];
  const ruralRot = rng() * Math.PI * 2;
  for (const rRing of [54, 82, 108]) {
    const sectors = 10;
    for (let s = 0; s < sectors; s++) {
      const ang = ruralRot + (s / sectors) * Math.PI * 2 + (rng() - 0.5) * 0.4;
      const rad = rRing + (rng() - 0.5) * 14;
      const rx = clamp(Math.cos(ang) * rad, -MAP_HALF + 32, MAP_HALF - 32);
      const rz = clamp(Math.sin(ang) * rad, -MAP_HALF + 32, MAP_HALF - 32);
      ruralCandidateAnchors.push({ x: rx, z: rz });
    }
  }
  shuffleInPlace(ruralCandidateAnchors, rng);

  // Deterministic randomized site plan: 5 Homesteads + 4 Isolated Cottages = 9 rural sites
  const siteTemplates: Array<{
    kind: 'homestead' | 'cottage';
    name: string;
    farmCount: number;
    hasMill: boolean;
    peasantCount: number;
  }> = shuffleInPlace(
    [
      { kind: 'homestead', name: 'Хутор Тихой Реки', farmCount: 2, hasMill: true, peasantCount: 3 },
      { kind: 'cottage', name: 'Лесная хижина Сакуры', farmCount: 0, hasMill: false, peasantCount: 2 },
      { kind: 'homestead', name: 'Рисовая усадьба Долины', farmCount: 2, hasMill: false, peasantCount: 2 },
      { kind: 'cottage', name: 'Уединённый домик у рощи', farmCount: 0, hasMill: false, peasantCount: 1 },
      { kind: 'homestead', name: 'Дальнее хозяйство с амбаром', farmCount: 2, hasMill: true, peasantCount: 3 },
      { kind: 'cottage', name: 'Хижина на тропе бамбука', farmCount: 0, hasMill: false, peasantCount: 2 },
      { kind: 'homestead', name: 'Южная пашня крестьян', farmCount: 1, hasMill: false, peasantCount: 2 },
      { kind: 'cottage', name: 'Скромный кров у холмов', farmCount: 0, hasMill: false, peasantCount: 1 },
      { kind: 'homestead', name: 'Северное подворье долины', farmCount: 1, hasMill: false, peasantCount: 2 },
    ],
    rng,
  );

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
        if (isTerrainValidForSpawn(fx, fz, 0.3, 0.82) && topo.riverDist(fx, fz) >= 10.5) {
          buildings.push({ kind: 'farm', x: fx, z: fz, rotation: rot });
        }
      }
      if (tpl.hasMill) {
        const mx = center.x - rightX * 5.6 - fwdX * 0.8;
        const mz = center.z - rightZ * 5.6 - fwdZ * 0.8;
        if (isTerrainValidForSpawn(mx, mz, 0.3, 0.84) && topo.riverDist(mx, mz) >= 10.5) {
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
      const validP = findValidSpotNear(px, pz, 0.32, 3.5) ?? { x: center.x, z: center.z };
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

  // 5. Scenic Randomized Forest Groves across the enlarged 300x300m Shinshu Valley
  const flavorWeights: [number, number, number, number][] =
    biomeFlavor === 0
      ? [
          [0.55, 0.35, 0.08, 0.02],
          [0.35, 0.45, 0.12, 0.08],
          [0.45, 0.25, 0.2, 0.1],
        ]
      : biomeFlavor === 1
        ? [
            [0.08, 0.12, 0.48, 0.32],
            [0.05, 0.15, 0.35, 0.45],
            [0.18, 0.17, 0.45, 0.2],
          ]
        : [
            [0.45, 0.4, 0.1, 0.05],
            [0.15, 0.3, 0.35, 0.2],
            [0.1, 0.15, 0.35, 0.4],
          ];

  let outerGrovesPlaced = 0;
  for (let attempt = 0; attempt < 180 && outerGrovesPlaced < 18; attempt++) {
    const gAng = rng() * Math.PI * 2;
    const gDist = 34 + rng() * 94;
    const gx = Math.cos(gAng) * gDist;
    const gz = Math.sin(gAng) * gDist;
    if (Math.abs(gx) > MAP_HALF - 18 || Math.abs(gz) > MAP_HALF - 18) continue;
    if (topo.riverDist(gx, gz) < 11.5) continue;
    if (isTooCloseToSettlement(gx, gz, 22, 16)) continue;
    if (isOnRoadOrFord(gx, gz, 6.0)) continue;
    if (!isTerrainValidForSpawn(gx, gz, 0.32, 0.82)) continue;

    let tooCloseGrove = false;
    for (const prev of groveCenters) {
      if (dist2D(gx, gz, prev.x, prev.z) < 20) {
        tooCloseGrove = true;
        break;
      }
    }
    if (tooCloseGrove) continue;

    groveCenters.push({
      x: gx,
      z: gz,
      radius: 13 + rng() * 6,
      count: 24 + Math.floor(rng() * 12),
      weights: flavorWeights[outerGrovesPlaced % flavorWeights.length]!,
    });
    outerGrovesPlaced++;
  }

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
      if (topo.riverDist(tx, tz) < 10.5) continue;
      if (isNearExisting(tx, tz, 2.5)) continue;
      initialResources.push({
        kind: t % 2 === 0 ? 'tree_sakura' : 'tree_bamboo',
        x: tx,
        z: tz,
        rotation: rng() * Math.PI * 2,
        scale: 0.9 + rng() * 0.25,
        amount: 125,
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
      if (topo.riverDist(tx, tz) < 10.5) continue;
      if (isNearExisting(tx, tz, 2.2)) continue;

      initialResources.push({
        kind: pickTreeKind(rng, grove.weights),
        x: tx,
        z: tz,
        rotation: rng() * Math.PI * 2,
        scale: 0.85 + rng() * 0.35,
        amount: 125,
      });
      placed++;
      treeCount++;
    }
  }

  // Fallback fill to ~680 trees proportional to enlarged 300x300m valley
  let fallbackAttempts = 0;
  while (treeCount < 680 && fallbackAttempts < 2800) {
    fallbackAttempts++;
    const tx = (rng() * 2 - 1) * (MAP_HALF - 10);
    const tz = (rng() * 2 - 1) * (MAP_HALF - 10);
    if (isTooCloseToSettlement(tx, tz, 16, 14)) continue;
    if (isOnRoadOrFord(tx, tz, 5.2)) continue;
    if (!isTerrainValidForSpawn(tx, tz, 0.4, 0.85)) continue;
    if (topo.riverDist(tx, tz) < 10.5) continue;
    if (isNearExisting(tx, tz, 2.6)) continue;

    const h = sampleHeight(tx, tz);
    const kind: TreeKind =
      h > 3.2 ? 'tree_pine' : h > 2.2 ? 'tree_maple' : rng() < 0.5 ? 'tree_sakura' : 'tree_bamboo';
    initialResources.push({
      kind,
      x: tx,
      z: tz,
      rotation: rng() * Math.PI * 2,
      scale: 0.85 + rng() * 0.35,
      amount: 125,
    });
    treeCount++;
  }

  // Kitsune Fox groups (2 randomized dry clearings) + Sacred White Wolf Amaterasu
  let foxGroupsPlaced = 0;
  for (let attempt = 0; attempt < 60 && foxGroupsPlaced < 2; attempt++) {
    const fAng = rng() * Math.PI * 2;
    const fRad = 40 + rng() * 62;
    const fx0 = Math.cos(fAng) * fRad;
    const fz0 = Math.sin(fAng) * fRad;
    if (topo.riverDist(fx0, fz0) < 12) continue;
    if (isTooCloseToSettlement(fx0, fz0, 26, 18)) continue;
    const center = findValidSpotNear(fx0, fz0, 0.28, 4);
    if (!center) continue;
    let groupAdded = 0;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const fx = center.x + Math.cos(a) * 2.8;
      const fz = center.z + Math.sin(a) * 2.8;
      if (isTerrainValidForSpawn(fx, fz, 0.25, 0.82)) {
        initialAnimals.push({ kind: 'fox', team: null, x: fx, z: fz, rotation: rng() * Math.PI * 2 });
        groupAdded++;
      }
    }
    if (groupAdded > 0) foxGroupsPlaced++;
  }

  const wolfSpot =
    findValidSpotNear(topo.shrineAnchor.x + 2.5, topo.shrineAnchor.z + 2.5, 0.28, 6) ??
    findValidSpotNear(topo.shrineAnchor.x, topo.shrineAnchor.z, 0.25, 8) ??
    topo.shrineAnchor;
  if (!isWater(wolfSpot.x, wolfSpot.z)) {
    initialAnimals.push({
      kind: 'amaterasu_wolf',
      team: null,
      x: wolfSpot.x,
      z: wolfSpot.z,
      rotation: 0.55,
      isSacred: true,
    });
  }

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
