import { BUILDINGS } from '../data/buildings.ts';
import type { BuildingEntity, ResourceNode, UnitEntity, Vec2 } from '../data/types.ts';
import type { MapData } from './mapGen.ts';

export type NavCellState = 0 | 1 | 2; // 0 = free, 1 = static blocked, 2 = building/resource blocked

const SQRT2 = Math.SQRT2;
const OCTILE_DIFF = SQRT2 - 2;

const DIR_X = [1, -1, 0, 0, 1, 1, -1, -1];
const DIR_Z = [0, 0, 1, -1, 1, -1, 1, -1];
const DIR_COST = [1, 1, 1, 1, SQRT2, SQRT2, SQRT2, SQRT2];

export class NavGrid {
  public readonly gridSize: number;
  public readonly cellSize: number;
  public readonly halfWorld: number;
  public readonly staticGrid: Uint8Array;
  public readonly grid: Uint8Array;
  private readonly map: MapData;

  // Pre-allocated A* scratch buffers
  private readonly totalCells: number;
  private readonly gScore: Float32Array;
  private readonly parent: Int32Array;
  private readonly openStamp: Uint32Array;
  private readonly closedStamp: Uint32Array;
  private readonly heapIdx: Int32Array;
  private readonly heapF: Float32Array;
  private readonly heapPos: Int32Array;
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
        this.markCircle(b.x, b.z, 1.45, true);
        this.markCircle(b.x + dirX * 1.15, b.z + dirZ * 1.15, 1.35, true);
        this.markCircle(b.x - dirX * 1.15, b.z - dirZ * 1.15, 1.35, true);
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
   * Binary-Heap A* with octile heuristic, no diagonal corner cutting,
   * nearest-walkable fallback, and collinear + LOS waypoint pruning.
   */
  public findPath(
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
    maxExpansions = 8000
  ): Vec2[] {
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

    const gs = this.gridSize;
    const startIdx = startCell.cz * gs + startCell.cx;
    const goalIdx = goalCell.cz * gs + goalCell.cx;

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
    const cellPath: Array<{ cx: number; cz: number }> = [];
    let trace = endIdx;
    while (trace !== -1 && trace !== startIdx) {
      cellPath.push({ cx: trace % gs, cz: (trace / gs) | 0 });
      trace = this.parent[trace]!;
    }
    cellPath.reverse();

    if (cellPath.length === 0) {
      return [this.map.cellToWorld(goalCell.cx, goalCell.cz)];
    }

    // 1. Collinear waypoint pruning
    const pruned: Array<{ cx: number; cz: number }> = [];
    let prevDx = 999;
    let prevDz = 999;
    let prevCell = startCell;

    for (let i = 0; i < cellPath.length; i++) {
      const c = cellPath[i]!;
      const dx = c.cx - prevCell.cx;
      const dz = c.cz - prevCell.cz;
      if (dx === prevDx && dz === prevDz && pruned.length > 0) {
        pruned[pruned.length - 1] = c;
      } else {
        pruned.push(c);
        prevDx = dx;
        prevDz = dz;
      }
      prevCell = c;
    }

    // 2. Line-of-sight string pulling for smooth natural paths
    const smoothed: Array<{ cx: number; cz: number }> = [];
    let anchor = startCell;
    let i = 0;
    while (i < pruned.length) {
      let furthest = i;
      const maxLookahead = Math.min(pruned.length - 1, i + 28);
      for (let j = maxLookahead; j > i; j--) {
        if (this.hasGridLineOfSight(anchor.cx, anchor.cz, pruned[j]!.cx, pruned[j]!.cz)) {
          furthest = j;
          break;
        }
      }
      const nextPt = pruned[furthest]!;
      smoothed.push(nextPt);
      anchor = nextPt;
      i = furthest + 1;
    }

    const waypoints: Vec2[] = smoothed.map((c) => this.map.cellToWorld(c.cx, c.cz));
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
 * Smooth steering separation helper so units fan out organically in battle
 * and while marching instead of stacking on a single point.
 */
export function computeSeparationVelocity(
  unit: UnitEntity,
  allUnits: UnitEntity[],
  separationStrength = 2.6
): Vec2 {
  let sx = 0;
  let sz = 0;
  let count = 0;
  const minComfortFactor = 2.15;

  for (let i = 0; i < allUnits.length; i++) {
    const other = allUnits[i]!;
    if (other.id === unit.id || other.hp <= 0 || other.garrisonedInId !== null) continue;

    const dx = unit.x - other.x;
    const dz = unit.z - other.z;
    const desiredDist = (unit.radius + other.radius) * minComfortFactor;
    const distSq = dx * dx + dz * dz;

    if (distSq < desiredDist * desiredDist) {
      if (distSq < 1e-6) {
        // Deterministic tie-breaker push when exact overlap occurs
        const angle = ((unit.id * 2654435761) % 360) * (Math.PI / 180);
        sx += Math.cos(angle);
        sz += Math.sin(angle);
      } else {
        const dist = Math.sqrt(distSq);
        const weight = (desiredDist - dist) / desiredDist;
        sx += (dx / dist) * weight;
        sz += (dz / dist) * weight;
      }
      count++;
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
