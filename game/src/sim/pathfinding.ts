import { BUILDINGS } from '../data/buildings.ts';
import type { BuildingEntity, ResourceNode, UnitEntity, Vec2 } from '../data/types.ts';
import { MAP_HALF, type MapData } from './mapGen.ts';

export type NavCellState = 0 | 1 | 2; // 0 = free, 1 = static blocked, 2 = building/resource blocked

const SQRT2 = Math.SQRT2;
const OCTILE_DIFF = SQRT2 - 2;

const DIR_X = [1, -1, 0, 0, 1, 1, -1, -1];
const DIR_Z = [0, 0, 1, -1, 1, -1, 1, -1];
const DIR_COST = [1, 1, 1, 1, SQRT2, SQRT2, SQRT2, SQRT2];

const SH_FLAG_STAND_GROUND = 1 << 0;
const SH_FLAG_ATTACKING = 1 << 1;
const SH_FLAG_IDLE_OR_GATHER = 1 << 2;
const SH_FLAG_MOVING = 1 << 3;

/**
 * Zero-GC flat typed-array spatial hash grid for O(1) unit proximity queries.
 */
export class SpatialHashGrid {
  public readonly cellSize: number;
  public readonly invCellSize: number;
  public readonly halfWorld: number;
  public readonly gridCols: number;
  public readonly head: Int32Array;

  public next: Int32Array;
  public entityIds: Int32Array;
  public posX: Float32Array;
  public posZ: Float32Array;
  public radii: Float32Array;
  public teams: Int32Array;
  public flags: Int32Array;

  private capacity: number;

  constructor(cellSize = 6.0, halfWorld = MAP_HALF, initialCapacity = 1024) {
    this.cellSize = cellSize;
    this.invCellSize = 1.0 / cellSize;
    this.halfWorld = halfWorld;
    this.gridCols = Math.max(1, Math.ceil((halfWorld * 2) / cellSize));
    this.head = new Int32Array(this.gridCols * this.gridCols);
    this.head.fill(-1);

    this.capacity = Math.max(64, initialCapacity);
    this.next = new Int32Array(this.capacity);
    this.entityIds = new Int32Array(this.capacity);
    this.posX = new Float32Array(this.capacity);
    this.posZ = new Float32Array(this.capacity);
    this.radii = new Float32Array(this.capacity);
    this.teams = new Int32Array(this.capacity);
    this.flags = new Int32Array(this.capacity);
  }

  private ensureCapacity(needed: number): void {
    if (needed <= this.capacity) return;
    let nextCap = this.capacity;
    while (nextCap < needed) nextCap *= 2;
    this.capacity = nextCap;
    this.next = new Int32Array(nextCap);
    this.entityIds = new Int32Array(nextCap);
    this.posX = new Float32Array(nextCap);
    this.posZ = new Float32Array(nextCap);
    this.radii = new Float32Array(nextCap);
    this.teams = new Int32Array(nextCap);
    this.flags = new Int32Array(nextCap);
  }

  /**
   * O(N) rebuild once per simulation tick with zero allocations.
   */
  public clearAndInsert(units: readonly UnitEntity[]): void {
    this.head.fill(-1);
    const len = units.length;
    if (len === 0) return;
    this.ensureCapacity(len);

    const cols = this.gridCols;
    const maxCol = cols - 1;
    const half = this.halfWorld;
    const inv = this.invCellSize;

    for (let i = 0; i < len; i++) {
      const u = units[i]!;
      if (u.hp <= 0 || u.garrisonedInId !== null) continue;

      this.entityIds[i] = u.id;
      this.posX[i] = u.x;
      this.posZ[i] = u.z;
      this.radii[i] = u.radius;
      this.teams[i] = u.team;

      let f = 0;
      if (u.stance === 'stand_ground') f |= SH_FLAG_STAND_GROUND;
      if (u.pendingAttackTimer !== undefined) f |= SH_FLAG_ATTACKING;
      const ok = u.order.kind;
      if (
        ok === 'idle' ||
        ok === 'gather' ||
        ok === 'return_resource' ||
        ok === 'build' ||
        ok === 'repair'
      ) {
        f |= SH_FLAG_IDLE_OR_GATHER;
      }
      if (u.vx * u.vx + u.vz * u.vz > 0.01 || u.waypoints.length > 0) {
        f |= SH_FLAG_MOVING;
      }
      this.flags[i] = f;

      let cx = Math.floor((u.x + half) * inv);
      let cz = Math.floor((u.z + half) * inv);
      if (cx < 0) cx = 0;
      else if (cx > maxCol) cx = maxCol;
      if (cz < 0) cz = 0;
      else if (cz > maxCol) cz = maxCol;

      const cell = cz * cols + cx;
      this.next[i] = this.head[cell]!;
      this.head[cell] = i;
    }
  }

  /**
   * O(1) bounding-cell lookup with squared-distance early exit.
   */
  public queryRadius(
    px: number,
    pz: number,
    radius: number,
    visitor: (unitIdx: number, distSq: number) => void
  ): void {
    const cols = this.gridCols;
    const maxCol = cols - 1;
    const half = this.halfWorld;
    const inv = this.invCellSize;

    const rawMinCx = Math.floor((px - radius + half) * inv);
    const rawMaxCx = Math.floor((px + radius + half) * inv);
    const rawMinCz = Math.floor((pz - radius + half) * inv);
    const rawMaxCz = Math.floor((pz + radius + half) * inv);

    if (rawMaxCx < 0 || rawMinCx > maxCol || rawMaxCz < 0 || rawMinCz > maxCol) {
      return;
    }

    const minCx = rawMinCx < 0 ? 0 : rawMinCx;
    const maxCx = rawMaxCx > maxCol ? maxCol : rawMaxCx;
    const minCz = rawMinCz < 0 ? 0 : rawMinCz;
    const maxCz = rawMaxCz > maxCol ? maxCol : rawMaxCz;
    const rSq = radius * radius;

    for (let cz = minCz; cz <= maxCz; cz++) {
      const rowOffset = cz * cols;
      for (let cx = minCx; cx <= maxCx; cx++) {
        let idx = this.head[rowOffset + cx]!;
        while (idx !== -1) {
          const dx = this.posX[idx]! - px;
          const dz = this.posZ[idx]! - pz;
          const distSq = dx * dx + dz * dz;
          if (distSq <= rSq) {
            visitor(idx, distSq);
          }
          idx = this.next[idx]!;
        }
      }
    }
  }

  /**
   * Zero-GC nearest-match lookup within maxRadius.
   */
  public findNearestMatching(
    px: number,
    pz: number,
    maxRadius: number,
    units: readonly UnitEntity[],
    predicate: (u: UnitEntity) => boolean
  ): UnitEntity | null {
    const cols = this.gridCols;
    const maxCol = cols - 1;
    const half = this.halfWorld;
    const inv = this.invCellSize;

    const rawMinCx = Math.floor((px - maxRadius + half) * inv);
    const rawMaxCx = Math.floor((px + maxRadius + half) * inv);
    const rawMinCz = Math.floor((pz - maxRadius + half) * inv);
    const rawMaxCz = Math.floor((pz + maxRadius + half) * inv);

    if (rawMaxCx < 0 || rawMinCx > maxCol || rawMaxCz < 0 || rawMinCz > maxCol) {
      return null;
    }

    const minCx = rawMinCx < 0 ? 0 : rawMinCx;
    const maxCx = rawMaxCx > maxCol ? maxCol : rawMaxCx;
    const minCz = rawMinCz < 0 ? 0 : rawMinCz;
    const maxCz = rawMaxCz > maxCol ? maxCol : rawMaxCz;

    let bestUnit: UnitEntity | null = null;
    let bestDistSq = maxRadius * maxRadius;

    for (let cz = minCz; cz <= maxCz; cz++) {
      const rowOffset = cz * cols;
      for (let cx = minCx; cx <= maxCx; cx++) {
        let idx = this.head[rowOffset + cx]!;
        while (idx !== -1) {
          const dx = this.posX[idx]! - px;
          const dz = this.posZ[idx]! - pz;
          const distSq = dx * dx + dz * dz;
          if (distSq <= bestDistSq) {
            const u = units[idx];
            if (u && u.hp > 0 && u.garrisonedInId === null && predicate(u)) {
              bestDistSq = distSq;
              bestUnit = u;
            }
          }
          idx = this.next[idx]!;
        }
      }
    }

    return bestUnit;
  }
}

export class NavGrid {
  public readonly gridSize: number;
  public readonly cellSize: number;
  public readonly halfWorld: number;
  public readonly staticGrid: Uint8Array;
  public readonly grid: Uint8Array;
  private readonly map: MapData;

  // Pre-allocated A* & connected-region scratch buffers
  private readonly totalCells: number;
  private readonly gScore: Float32Array;
  private readonly parent: Int32Array;
  private readonly openStamp: Uint32Array;
  private readonly closedStamp: Uint32Array;
  private readonly heapIdx: Int32Array;
  private readonly heapF: Float32Array;
  private readonly heapPos: Int32Array;
  private readonly traceCx: Int32Array;
  private readonly traceCz: Int32Array;
  private readonly bfsQueue: Int32Array;
  private regionId: Uint16Array;
  private regionsDirty = false;
  private heapSize = 0;
  private stampId = 1;

  constructor(map: MapData) {
    this.map = map;
    this.gridSize = map.gridSize;
    this.cellSize = map.cellSize;
    this.halfWorld = map.worldSize * 0.5;
    this.totalCells = this.gridSize * this.gridSize;

    this.staticGrid = new Uint8Array(this.totalCells);
    this.grid = new Uint8Array(this.totalCells);
    for (let i = 0; i < this.totalCells; i++) {
      const blocked = map.walkableStatic[i] === 0 ? 1 : 0;
      this.staticGrid[i] = blocked;
      this.grid[i] = blocked;
    }

    this.gScore = new Float32Array(this.totalCells);
    this.parent = new Int32Array(this.totalCells);
    this.openStamp = new Uint32Array(this.totalCells);
    this.closedStamp = new Uint32Array(this.totalCells);
    this.heapIdx = new Int32Array(this.totalCells);
    this.heapF = new Float32Array(this.totalCells);
    this.heapPos = new Int32Array(this.totalCells);
    this.traceCx = new Int32Array(this.totalCells);
    this.traceCz = new Int32Array(this.totalCells);
    this.bfsQueue = new Int32Array(this.totalCells);
    this.regionId = new Uint16Array(this.totalCells);

    this.rebuildRegions();
  }

  public isCellWalkable(cx: number, cz: number): boolean {
    if (cx < 0 || cz < 0 || cx >= this.gridSize || cz >= this.gridSize) return false;
    return this.grid[cz * this.gridSize + cx] === 0;
  }

  public isWorldWalkable(x: number, z: number): boolean {
    const { cx, cz } = this.map.worldToCell(x, z);
    return this.isCellWalkable(cx, cz);
  }

  public markCircle(x: number, z: number, radius: number, blocked: boolean): void {
    const minCx = Math.max(0, Math.floor((x - radius + this.halfWorld) / this.cellSize));
    const maxCx = Math.min(this.gridSize - 1, Math.floor((x + radius + this.halfWorld) / this.cellSize));
    const minCz = Math.max(0, Math.floor((z - radius + this.halfWorld) / this.cellSize));
    const maxCz = Math.min(this.gridSize - 1, Math.floor((z + radius + this.halfWorld) / this.cellSize));

    const rSq = radius * radius;
    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const wx = -this.halfWorld + (cx + 0.5) * this.cellSize;
        const wz = -this.halfWorld + (cz + 0.5) * this.cellSize;
        const dx = wx - x;
        const dz = wz - z;
        if (dx * dx + dz * dz <= rSq) {
          const idx = cz * this.gridSize + cx;
          if (blocked) {
            if (this.staticGrid[idx] === 0) {
              this.grid[idx] = 2;
            }
          } else {
            this.grid[idx] = this.staticGrid[idx]!;
          }
        }
      }
    }
    this.regionsDirty = true;
  }

  /**
   * 4-connected BFS flood-fill over walkable tiles.
   * Exact A* reachability (since diagonal corner-cutting is forbidden) equals 4-connected components.
   */
  private rebuildRegions(): void {
    this.regionId.fill(0);
    const gs = this.gridSize;
    const total = this.totalCells;
    const grid = this.grid;
    const regionId = this.regionId;
    const queue = this.bfsQueue;
    let curRegion = 0;

    for (let i = 0; i < total; i++) {
      if (grid[i] !== 0 || regionId[i] !== 0) continue;
      if (curRegion < 65535) curRegion++;
      regionId[i] = curRegion;

      let head = 0;
      let tail = 0;
      queue[tail++] = i;

      while (head < tail) {
        const idx = queue[head++]!;
        const cx = idx % gs;
        const cz = (idx / gs) | 0;

        if (cx + 1 < gs) {
          const n = idx + 1;
          if (grid[n] === 0 && regionId[n] === 0) {
            regionId[n] = curRegion;
            queue[tail++] = n;
          }
        }
        if (cx > 0) {
          const n = idx - 1;
          if (grid[n] === 0 && regionId[n] === 0) {
            regionId[n] = curRegion;
            queue[tail++] = n;
          }
        }
        if (cz + 1 < gs) {
          const n = idx + gs;
          if (grid[n] === 0 && regionId[n] === 0) {
            regionId[n] = curRegion;
            queue[tail++] = n;
          }
        }
        if (cz > 0) {
          const n = idx - gs;
          if (grid[n] === 0 && regionId[n] === 0) {
            regionId[n] = curRegion;
            queue[tail++] = n;
          }
        }
      }
    }

    this.regionsDirty = false;
  }

  public rebuildObstacles(buildings: BuildingEntity[], resources: ResourceNode[]): void {
    this.grid.set(this.staticGrid);

    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i]!;
      if (b.hp <= 0) continue;
      const stats = BUILDINGS[b.kind];
      if (stats.isFarm) continue; // Units can walk across farms
      if (b.kind === 'gate' && b.isConstructed && !b.gateLocked) continue; // Unlocked gates are passable for allies in NavGrid
      if (b.kind === 'wall' || (b.kind === 'gate' && b.gateLocked)) {
        // Seal EVERY diagonal and straight 1.5m cell along the oriented wall/locked-gate axis so A* NEVER leaks through!
        const dirX = Math.cos(b.rotation);
        const dirZ = -Math.sin(b.rotation);
        this.markCircle(b.x, b.z, 1.35, true);
        this.markCircle(b.x + dirX * 1.35, b.z + dirZ * 1.35, 1.35, true);
        this.markCircle(b.x - dirX * 1.35, b.z - dirZ * 1.35, 1.35, true);
        continue;
      }
      const blockRadius = Math.max(0.8, stats.footprintRadius - 0.35);
      this.markCircle(b.x, b.z, blockRadius, true);
    }

    for (let i = 0; i < resources.length; i++) {
      const r = resources[i]!;
      if (r.depleted || r.amount <= 0) continue;
      if (r.kind === 'berry_bush') continue; // Bushes are small & passable around edges
      const blockRadius = Math.max(0.65, r.radius * 0.78);
      this.markCircle(r.x, r.z, blockRadius, true);
    }

    this.rebuildRegions();
  }

  public findNearestWalkableCell(cx: number, cz: number, maxRadius = 14): { cx: number; cz: number } | null {
    const startCx = Math.max(0, Math.min(this.gridSize - 1, cx));
    const startCz = Math.max(0, Math.min(this.gridSize - 1, cz));
    if (this.isCellWalkable(startCx, startCz)) {
      return { cx: startCx, cz: startCz };
    }

    let bestDistSq = Infinity;
    let bestCx = -1;
    let bestCz = -1;

    for (let r = 1; r <= maxRadius; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const nx = startCx + dx;
          const nz = startCz + dz;
          if (!this.isCellWalkable(nx, nz)) continue;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestCx = nx;
            bestCz = nz;
          }
        }
      }
      if (bestCx !== -1) {
        return { cx: bestCx, cz: bestCz };
      }
    }
    return null;
  }

  private heapPush(cellIdx: number, fVal: number): void {
    const pos = this.heapSize++;
    this.heapIdx[pos] = cellIdx;
    this.heapF[pos] = fVal;
    this.heapPos[cellIdx] = pos;
    this.siftUp(pos);
  }

  private heapPop(): number {
    const top = this.heapIdx[0]!;
    this.heapSize--;
    if (this.heapSize > 0) {
      const lastCell = this.heapIdx[this.heapSize]!;
      const lastF = this.heapF[this.heapSize]!;
      this.heapIdx[0] = lastCell;
      this.heapF[0] = lastF;
      this.heapPos[lastCell] = 0;
      this.siftDown(0);
    }
    return top;
  }

  private heapUpdate(cellIdx: number, newF: number): void {
    const pos = this.heapPos[cellIdx]!;
    if (newF < this.heapF[pos]!) {
      this.heapF[pos] = newF;
      this.siftUp(pos);
    }
  }

  private siftUp(pos: number): void {
    let cur = pos;
    const cell = this.heapIdx[cur]!;
    const f = this.heapF[cur]!;
    while (cur > 0) {
      const parentPos = (cur - 1) >> 1;
      const pF = this.heapF[parentPos]!;
      if (f >= pF) break;
      const pCell = this.heapIdx[parentPos]!;
      this.heapIdx[cur] = pCell;
      this.heapF[cur] = pF;
      this.heapPos[pCell] = cur;
      cur = parentPos;
    }
    this.heapIdx[cur] = cell;
    this.heapF[cur] = f;
    this.heapPos[cell] = cur;
  }

  private siftDown(pos: number): void {
    let cur = pos;
    const cell = this.heapIdx[cur]!;
    const f = this.heapF[cur]!;
    const half = this.heapSize >> 1;
    while (cur < half) {
      let child = (cur << 1) + 1;
      let childF = this.heapF[child]!;
      const right = child + 1;
      if (right < this.heapSize && this.heapF[right]! < childF) {
        child = right;
        childF = this.heapF[right]!;
      }
      if (f <= childF) break;
      const cCell = this.heapIdx[child]!;
      this.heapIdx[cur] = cCell;
      this.heapF[cur] = childF;
      this.heapPos[cCell] = cur;
      cur = child;
    }
    this.heapIdx[cur] = cell;
    this.heapF[cur] = f;
    this.heapPos[cell] = cur;
  }

  private hasGridLineOfSight(cx0: number, cz0: number, cx1: number, cz1: number): boolean {
    let x = cx0;
    let z = cz0;
    const dx = Math.abs(cx1 - cx0);
    const dz = Math.abs(cz1 - cz0);
    const sx = cx0 < cx1 ? 1 : -1;
    const sz = cz0 < cz1 ? 1 : -1;
    let err = dx - dz;

    while (true) {
      if (!this.isCellWalkable(x, z)) return false;
      if (x === cx1 && z === cz1) break;
      const e2 = 2 * err;
      let steppedX = false;
      let steppedZ = false;
      if (e2 > -dz) {
        err -= dz;
        x += sx;
        steppedX = true;
      }
      if (e2 < dx) {
        err += dx;
        z += sz;
        steppedZ = true;
      }
      // Prevent diagonal corner cutting during raycast
      if (steppedX && steppedZ) {
        if (!this.isCellWalkable(x - sx, z) || !this.isCellWalkable(x, z - sz)) {
          return false;
        }
      }
    }
    return true;
  }

  /**
   * Direct O(1) boundary approach raymarch within startRegion when goal lies in a disconnected region.
   */
  private findBoundaryApproachPoint(
    startCx: number,
    startCz: number,
    goalCx: number,
    goalCz: number,
    startRegion: number
  ): Vec2 {
    const gs = this.gridSize;
    let x = startCx;
    let z = startCz;
    let lastValidCx = startCx;
    let lastValidCz = startCz;
    const dx = Math.abs(goalCx - startCx);
    const dz = Math.abs(goalCz - startCz);
    const sx = startCx < goalCx ? 1 : -1;
    const sz = startCz < goalCz ? 1 : -1;
    let err = dx - dz;

    while (x !== goalCx || z !== goalCz) {
      const e2 = 2 * err;
      let steppedX = false;
      let steppedZ = false;
      const prevX = x;
      const prevZ = z;
      if (e2 > -dz) {
        err -= dz;
        x += sx;
        steppedX = true;
      }
      if (e2 < dx) {
        err += dx;
        z += sz;
        steppedZ = true;
      }
      if (x < 0 || z < 0 || x >= gs || z >= gs) break;
      if (steppedX && steppedZ) {
        if (this.grid[prevZ * gs + x] !== 0 || this.grid[z * gs + prevX] !== 0) {
          break;
        }
      }
      const idx = z * gs + x;
      if (this.grid[idx] !== 0 || this.regionId[idx] !== startRegion) {
        break;
      }
      lastValidCx = x;
      lastValidCz = z;
    }

    return this.map.cellToWorld(lastValidCx, lastValidCz);
  }

  /**
   * Binary-Heap A* with octile heuristic, O(1) disconnected-region bailout,
   * zero-GC trace buffers, no diagonal corner cutting, and collinear + LOS waypoint pruning.
   */
  public findPath(
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
    maxExpansions = 8000
  ): Vec2[] {
    if (this.regionsDirty) {
      this.rebuildRegions();
    }

    const rawStart = this.map.worldToCell(startX, startZ);
    const rawGoal = this.map.worldToCell(goalX, goalZ);

    const startCell = this.findNearestWalkableCell(rawStart.cx, rawStart.cz, 10);
    const goalCell = this.findNearestWalkableCell(rawGoal.cx, rawGoal.cz, 14);
    if (!startCell || !goalCell) {
      return [{ x: goalX, z: goalZ }];
    }

    if (startCell.cx === goalCell.cx && startCell.cz === goalCell.cz) {
      const worldEnd = this.isWorldWalkable(goalX, goalZ)
        ? { x: goalX, z: goalZ }
        : this.map.cellToWorld(goalCell.cx, goalCell.cz);
      return [worldEnd];
    }

    const gs = this.gridSize;
    const startIdx = startCell.cz * gs + startCell.cx;
    const goalIdx = goalCell.cz * gs + goalCell.cx;

    // O(1) connected-component check: bail out immediately for unreachable islands / walled-off pockets
    const startRegion = this.regionId[startIdx]!;
    const goalRegion = this.regionId[goalIdx]!;
    if (startRegion !== 0 && goalRegion !== 0 && startRegion !== goalRegion) {
      return [
        this.findBoundaryApproachPoint(
          startCell.cx,
          startCell.cz,
          goalCell.cx,
          goalCell.cz,
          startRegion
        ),
      ];
    }

    // Fast straight-line check
    if (this.hasGridLineOfSight(startCell.cx, startCell.cz, goalCell.cx, goalCell.cz)) {
      const worldEnd = this.isWorldWalkable(goalX, goalZ)
        ? { x: goalX, z: goalZ }
        : this.map.cellToWorld(goalCell.cx, goalCell.cz);
      return [worldEnd];
    }

    this.stampId++;
    if (this.stampId >= 0xfffffffe) {
      this.openStamp.fill(0);
      this.closedStamp.fill(0);
      this.stampId = 1;
    }
    const stamp = this.stampId;
    this.heapSize = 0;

    const hStart = this.octile(startCell.cx, startCell.cz, goalCell.cx, goalCell.cz);
    this.gScore[startIdx] = 0;
    this.parent[startIdx] = -1;
    this.openStamp[startIdx] = stamp;
    this.heapPush(startIdx, hStart);

    let expansions = 0;
    let found = false;
    let bestClosestIdx = startIdx;
    let bestClosestH = hStart;

    while (this.heapSize > 0 && expansions < maxExpansions) {
      const curIdx = this.heapPop();
      if (curIdx === goalIdx) {
        found = true;
        break;
      }

      this.closedStamp[curIdx] = stamp;
      expansions++;

      const cx = curIdx % gs;
      const cz = (curIdx / gs) | 0;
      const curG = this.gScore[curIdx]!;

      const hCur = this.octile(cx, cz, goalCell.cx, goalCell.cz);
      if (hCur < bestClosestH) {
        bestClosestH = hCur;
        bestClosestIdx = curIdx;
      }

      for (let d = 0; d < 8; d++) {
        const dx = DIR_X[d]!;
        const dz = DIR_Z[d]!;
        const nx = cx + dx;
        const nz = cz + dz;

        if (nx < 0 || nz < 0 || nx >= gs || nz >= gs) continue;
        const nIdx = nz * gs + nx;
        if (this.grid[nIdx] !== 0) continue;
        if (this.closedStamp[nIdx] === stamp) continue;

        // No diagonal corner cutting
        if (dx !== 0 && dz !== 0) {
          if (this.grid[cz * gs + (cx + dx)] !== 0 || this.grid[(cz + dz) * gs + cx] !== 0) {
            continue;
          }
        }

        const tentativeG = curG + DIR_COST[d]!;
        if (this.openStamp[nIdx] !== stamp) {
          this.openStamp[nIdx] = stamp;
          this.gScore[nIdx] = tentativeG;
          this.parent[nIdx] = curIdx;
          const f = tentativeG + this.octile(nx, nz, goalCell.cx, goalCell.cz) * 1.06;
          this.heapPush(nIdx, f);
        } else if (tentativeG < this.gScore[nIdx]!) {
          this.gScore[nIdx] = tentativeG;
          this.parent[nIdx] = curIdx;
          const f = tentativeG + this.octile(nx, nz, goalCell.cx, goalCell.cz) * 1.06;
          this.heapUpdate(nIdx, f);
        }
      }
    }

    const endIdx = found ? goalIdx : bestClosestIdx;
    const traceCx = this.traceCx;
    const traceCz = this.traceCz;
    let traceLen = 0;
    let trace = endIdx;
    while (trace !== -1 && trace !== startIdx) {
      traceCx[traceLen] = trace % gs;
      traceCz[traceLen] = (trace / gs) | 0;
      traceLen++;
      trace = this.parent[trace]!;
    }

    if (traceLen === 0) {
      return [this.map.cellToWorld(goalCell.cx, goalCell.cz)];
    }

    // Reverse trace buffers in-place
    for (let lo = 0, hi = traceLen - 1; lo < hi; lo++, hi--) {
      const tx = traceCx[lo]!;
      const tz = traceCz[lo]!;
      traceCx[lo] = traceCx[hi]!;
      traceCz[lo] = traceCz[hi]!;
      traceCx[hi] = tx;
      traceCz[hi] = tz;
    }

    // 1. In-place collinear waypoint pruning
    let prunedLen = 0;
    let prevDx = 999;
    let prevDz = 999;
    let prevCx = startCell.cx;
    let prevCz = startCell.cz;

    for (let k = 0; k < traceLen; k++) {
      const cx = traceCx[k]!;
      const cz = traceCz[k]!;
      const dx = cx - prevCx;
      const dz = cz - prevCz;
      if (dx === prevDx && dz === prevDz && prunedLen > 0) {
        traceCx[prunedLen - 1] = cx;
        traceCz[prunedLen - 1] = cz;
      } else {
        traceCx[prunedLen] = cx;
        traceCz[prunedLen] = cz;
        prunedLen++;
        prevDx = dx;
        prevDz = dz;
      }
      prevCx = cx;
      prevCz = cz;
    }

    // 2. Line-of-sight string pulling directly into final waypoints array
    const waypoints: Vec2[] = [];
    let anchorCx = startCell.cx;
    let anchorCz = startCell.cz;
    let i = 0;
    while (i < prunedLen) {
      let furthest = i;
      const maxLookahead = Math.min(prunedLen - 1, i + 28);
      for (let j = maxLookahead; j > i; j--) {
        if (this.hasGridLineOfSight(anchorCx, anchorCz, traceCx[j]!, traceCz[j]!)) {
          furthest = j;
          break;
        }
      }
      const nextCx = traceCx[furthest]!;
      const nextCz = traceCz[furthest]!;
      waypoints.push(this.map.cellToWorld(nextCx, nextCz));
      anchorCx = nextCx;
      anchorCz = nextCz;
      i = furthest + 1;
    }

    if (found && this.isWorldWalkable(goalX, goalZ) && waypoints.length > 0) {
      waypoints[waypoints.length - 1] = { x: goalX, z: goalZ };
    }
    return waypoints;
  }

  private octile(ax: number, az: number, bx: number, bz: number): number {
    const dx = Math.abs(ax - bx);
    const dz = Math.abs(az - bz);
    return dx + dz + OCTILE_DIFF * (dx < dz ? dx : dz);
  }
}

/**
 * SC2-style asymmetric steering separation with optional O(1) SpatialHashGrid lookup
 * and deterministic committed tangential side-pass to prevent corridor deadlocks and jitter.
 */
export function computeSeparationVelocity(
  unit: UnitEntity,
  allUnits: readonly UnitEntity[],
  separationStrength = 2.6,
  spatialGrid?: SpatialHashGrid
): Vec2 {
  let sx = 0;
  let sz = 0;
  let count = 0;

  // Ego travel direction for committed tangential side-pass
  let dirX = 0;
  let dirZ = 0;
  let hasDir = false;
  if (unit.waypoints.length > 0) {
    const wp = unit.waypoints[0]!;
    const wdx = wp.x - unit.x;
    const wdz = wp.z - unit.z;
    const wLen = Math.hypot(wdx, wdz);
    if (wLen > 1e-4) {
      dirX = wdx / wLen;
      dirZ = wdz / wLen;
      hasDir = true;
    }
  } else if (unit.vx * unit.vx + unit.vz * unit.vz > 0.01) {
    const vLen = Math.hypot(unit.vx, unit.vz);
    if (vLen > 1e-4) {
      dirX = unit.vx / vLen;
      dirZ = unit.vz / vLen;
      hasDir = true;
    }
  }

  const unitAnchored = unit.stance === 'stand_ground' || unit.pendingAttackTimer !== undefined;
  const unitMoving = hasDir || unit.vx * unit.vx + unit.vz * unit.vz > 0.01;
  const ok = unit.order.kind;
  const unitIdleOrGather =
    !unitAnchored &&
    (ok === 'idle' ||
      ok === 'gather' ||
      ok === 'return_resource' ||
      ok === 'build' ||
      ok === 'repair');

  const ux = unit.x;
  const uz = unit.z;
  const uRadius = unit.radius;
  const uTeam = unit.team;
  const uId = unit.id;

  const accumulateNeighbor = (
    otherId: number,
    ox: number,
    oz: number,
    orad: number,
    oteam: number,
    oflags: number
  ): void => {
    const dx = ux - ox;
    const dz = uz - oz;
    const isFriendly = oteam === uTeam;
    const combinedRadius = uRadius + orad;
    const desiredDist = isFriendly ? combinedRadius * 2.15 : combinedRadius * 1.35;
    const distSq = dx * dx + dz * dz;

    if (distSq >= desiredDist * desiredDist) return;

    if (distSq < 1e-6) {
      const angle = ((((uId * 2654435761) >>> 0) % 360) * Math.PI) / 180;
      sx += Math.cos(angle);
      sz += Math.sin(angle);
      count++;
      return;
    }

    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const nz = dz / dist;
    const baseWeight = (desiredDist - dist) / desiredDist;

    const otherAnchored = (oflags & (SH_FLAG_STAND_GROUND | SH_FLAG_ATTACKING)) !== 0;
    const otherIdleOrGather = !otherAnchored && (oflags & SH_FLAG_IDLE_OR_GATHER) !== 0;
    const otherMoving = (oflags & SH_FLAG_MOVING) !== 0;

    let radialScale = 1.0;
    let tanScale = 0.0;

    if (!isFriendly) {
      // Enemy units: crisp hard separation + tangential slide instead of soft overlap
      radialScale = dist < combinedRadius ? 1.85 : 1.45;
      tanScale = 0.75;
    } else if (unitAnchored && !otherAnchored) {
      // Stand-ground or actively mid-attack unit resists pushing from moving allies
      radialScale = 0.25;
      tanScale = 0.15;
    } else if (!unitAnchored && otherAnchored) {
      // Approaching unit steers strongly around friendly stand-ground / attacking unit
      radialScale = 1.35;
      tanScale = 1.15;
    } else if (unitAnchored && otherAnchored) {
      radialScale = 0.25;
      tanScale = 0.0;
    } else if (unitMoving && otherIdleOrGather) {
      // Gentler obstacle slide past idle/gathering allies so corridors never deadlock
      radialScale = 0.55;
      tanScale = 1.25;
    } else if (unitIdleOrGather && otherMoving) {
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
            : ((uId + otherId) & 1) === 0
              ? 1
              : -1;
        const tanMag = baseWeight * tanScale * (0.35 + 0.65 * blockFactor);
        sx += nx * (baseWeight * radialScale) + sign * perpX * tanMag;
        sz += nz * (baseWeight * radialScale) + sign * perpZ * tanMag;
        count++;
        return;
      }
    }

    sx += nx * (baseWeight * radialScale);
    sz += nz * (baseWeight * radialScale);
    count++;
  };

  if (spatialGrid) {
    const queryR = uRadius * 3.5 + 1.8;
    const cols = spatialGrid.gridCols;
    const maxCol = cols - 1;
    const half = spatialGrid.halfWorld;
    const inv = spatialGrid.invCellSize;

    const rawMinCx = Math.floor((ux - queryR + half) * inv);
    const rawMaxCx = Math.floor((ux + queryR + half) * inv);
    const rawMinCz = Math.floor((uz - queryR + half) * inv);
    const rawMaxCz = Math.floor((uz + queryR + half) * inv);

    if (rawMaxCx >= 0 && rawMinCx <= maxCol && rawMaxCz >= 0 && rawMinCz <= maxCol) {
      const minCx = rawMinCx < 0 ? 0 : rawMinCx;
      const maxCx = rawMaxCx > maxCol ? maxCol : rawMaxCx;
      const minCz = rawMinCz < 0 ? 0 : rawMinCz;
      const maxCz = rawMaxCz > maxCol ? maxCol : rawMaxCz;
      const qRSq = queryR * queryR;

      const head = spatialGrid.head;
      const next = spatialGrid.next;
      const entityIds = spatialGrid.entityIds;
      const posX = spatialGrid.posX;
      const posZ = spatialGrid.posZ;
      const radii = spatialGrid.radii;
      const teams = spatialGrid.teams;
      const flags = spatialGrid.flags;

      for (let cz = minCz; cz <= maxCz; cz++) {
        const rowOffset = cz * cols;
        for (let cx = minCx; cx <= maxCx; cx++) {
          let idx = head[rowOffset + cx]!;
          while (idx !== -1) {
            const otherId = entityIds[idx]!;
            if (otherId !== uId) {
              const ox = posX[idx]!;
              const oz = posZ[idx]!;
              const dx = ux - ox;
              const dz = uz - oz;
              if (dx * dx + dz * dz <= qRSq) {
                const live = allUnits[idx];
                if (!live || (live.hp > 0 && live.garrisonedInId === null)) {
                  accumulateNeighbor(
                    otherId,
                    ox,
                    oz,
                    radii[idx]!,
                    teams[idx]!,
                    flags[idx]!
                  );
                }
              }
            }
            idx = next[idx]!;
          }
        }
      }
    }
  } else {
    for (let i = 0; i < allUnits.length; i++) {
      const other = allUnits[i]!;
      if (other.id === uId || other.hp <= 0 || other.garrisonedInId !== null) continue;

      let oflags = 0;
      if (other.stance === 'stand_ground') oflags |= SH_FLAG_STAND_GROUND;
      if (other.pendingAttackTimer !== undefined) oflags |= SH_FLAG_ATTACKING;
      const ook = other.order.kind;
      if (
        ook === 'idle' ||
        ook === 'gather' ||
        ook === 'return_resource' ||
        ook === 'build' ||
        ook === 'repair'
      ) {
        oflags |= SH_FLAG_IDLE_OR_GATHER;
      }
      if (other.vx * other.vx + other.vz * other.vz > 0.01 || other.waypoints.length > 0) {
        oflags |= SH_FLAG_MOVING;
      }

      accumulateNeighbor(other.id, other.x, other.z, other.radius, other.team, oflags);
    }
  }

  if (count === 0) return { x: 0, z: 0 };

  const mag = Math.hypot(sx, sz);
  if (mag > 1.0) {
    sx /= mag;
    sz /= mag;
  }
  return {
    x: sx * separationStrength,
    z: sz * separationStrength,
  };
}
