import { BUILDINGS } from '../data/buildings.ts';
import type { BuildingEntity, FogState, TeamId, UnitEntity } from '../data/types.ts';
import { UNITS } from '../data/units.ts';
import type { MapData } from './mapGen.ts';

export class FogOfWar {
  public readonly gridSize: number;
  public readonly cellSize: number;
  public readonly halfWorld: number;
  public fogVersion = 0;
  private readonly fogByTeam: Record<TeamId, Uint8Array>;
  private savedFog: Record<TeamId, Uint8Array> | null = null;
  private revealMap: boolean;
  private accumTime = 0;
  private readonly updateInterval = 0.25;

  constructor(map: MapData, revealMap = false) {
    this.gridSize = map.gridSize;
    this.cellSize = map.cellSize;
    this.halfWorld = map.worldSize * 0.5;
    this.revealMap = revealMap;

    const total = this.gridSize * this.gridSize;
    this.fogByTeam = {
      0: new Uint8Array(total),
      1: new Uint8Array(total),
    };

    if (this.revealMap) {
      this.savedFog = { 0: this.fogByTeam[0].slice(), 1: this.fogByTeam[1].slice() };
      this.fogByTeam[0].fill(2);
      this.fogByTeam[1].fill(2);
    }
  }

  public isRevealMap(): boolean {
    return this.revealMap;
  }

  public setRevealMap(reveal: boolean): void {
    if (this.revealMap === reveal) return;
    this.revealMap = reveal;
    if (reveal) {
      this.savedFog = { 0: this.fogByTeam[0].slice(), 1: this.fogByTeam[1].slice() };
      this.fogByTeam[0].fill(2);
      this.fogByTeam[1].fill(2);
    } else if (this.savedFog) {
      this.fogByTeam[0].set(this.savedFog[0]);
      this.fogByTeam[1].set(this.savedFog[1]);
      this.savedFog = null;
    }
    this.fogVersion++;
  }

  public get version(): number {
    return this.fogVersion;
  }

  public getPlayerFogData(): Uint8Array {
    return this.fogByTeam[0];
  }

  public getTeamFog(team: TeamId): Uint8Array {
    return this.fogByTeam[team];
  }

  public getStateAt(team: TeamId, x: number, z: number): FogState {
    if (this.revealMap) return 2;
    const cx = Math.max(0, Math.min(this.gridSize - 1, Math.floor((x + this.halfWorld) / this.cellSize)));
    const cz = Math.max(0, Math.min(this.gridSize - 1, Math.floor((z + this.halfWorld) / this.cellSize)));
    return (this.fogByTeam[team][cz * this.gridSize + cx] ?? 0) as FogState;
  }

  public isVisible(team: TeamId, x: number, z: number): boolean {
    return this.getStateAt(team, x, z) === 2;
  }

  public isExplored(team: TeamId, x: number, z: number): boolean {
    return this.getStateAt(team, x, z) >= 1;
  }

  public update(dt: number, units: UnitEntity[], buildings: BuildingEntity[], force = false): void {
    this.accumTime += dt;
    if (!force && this.accumTime < this.updateInterval) {
      return;
    }
    if (force) {
      this.accumTime = 0;
    } else {
      this.accumTime %= this.updateInterval;
    }

    if (this.revealMap) {
      this.fogByTeam[0].fill(2);
      this.fogByTeam[1].fill(2);
      this.fogVersion++;
      return;
    }

    // Demote visible (2) -> explored (1) for each team
    for (const team of [0, 1] as const) {
      const grid = this.fogByTeam[team];
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] === 2) {
          grid[i] = 1;
        }
      }
    }

    // Stamp vision circles for active units
    for (let i = 0; i < units.length; i++) {
      const u = units[i]!;
      if (u.hp <= 0 || u.garrisonedInId !== null) continue;
      const los = UNITS[u.kind].los;
      this.stampCircle(this.fogByTeam[u.team], u.x, u.z, los);
    }

    // Stamp vision circles for alive buildings
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i]!;
      if (b.hp <= 0) continue;
      const baseLos = BUILDINGS[b.kind].los;
      const los = b.isConstructed ? baseLos : Math.max(6, baseLos * 0.55);
      this.stampCircle(this.fogByTeam[b.team], b.x, b.z, los);
    }

    this.fogVersion++;
  }

  private stampCircle(grid: Uint8Array, wx: number, wz: number, radius: number): void {
    const minCx = Math.max(0, Math.floor((wx - radius + this.halfWorld) / this.cellSize));
    const maxCx = Math.min(this.gridSize - 1, Math.floor((wx + radius + this.halfWorld) / this.cellSize));
    const minCz = Math.max(0, Math.floor((wz - radius + this.halfWorld) / this.cellSize));
    const maxCz = Math.min(this.gridSize - 1, Math.floor((wz + radius + this.halfWorld) / this.cellSize));

    const rSq = radius * radius;
    const gs = this.gridSize;
    for (let cz = minCz; cz <= maxCz; cz++) {
      const cellZ = -this.halfWorld + (cz + 0.5) * this.cellSize;
      const dz = cellZ - wz;
      const dzSq = dz * dz;
      const rowOffset = cz * gs;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const cellX = -this.halfWorld + (cx + 0.5) * this.cellSize;
        const dx = cellX - wx;
        if (dx * dx + dzSq <= rSq) {
          grid[rowOffset + cx] = 2;
        }
      }
    }
  }
}
