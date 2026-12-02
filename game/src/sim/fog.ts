import { BUILDINGS } from '../data/buildings.ts';
import type { BuildingEntity, FogState, TeamId, UnitEntity } from '../data/types.ts';
import { UNITS } from '../data/units.ts';
import type { MapData } from './mapGen.ts';

const ALL_TEAMS: readonly TeamId[] = [0, 1, 2, 3, 4, 5, 6, 7, 8];

export class FogOfWar {
  public readonly gridSize: number;
  public readonly cellSize: number;
  public readonly halfWorld: number;
  public fogVersion = 0;
  private localTeam: TeamId = 0;
  private readonly fogByTeam: Record<TeamId, Uint8Array>;
  private savedFog: Record<TeamId, Uint8Array> | null = null;
  private revealMap: boolean;
  private accumTime = 0;
  private readonly updateInterval = 0.25;

  constructor(map: MapData, revealMap = false, localTeam: TeamId = 0) {
    this.gridSize = map.gridSize;
    this.cellSize = map.cellSize;
    this.halfWorld = map.worldSize * 0.5;
    this.revealMap = revealMap;
    this.localTeam = localTeam;

    const total = this.gridSize * this.gridSize;
    const byTeam = {} as Record<TeamId, Uint8Array>;
    for (const t of ALL_TEAMS) {
      byTeam[t] = new Uint8Array(total);
    }
    this.fogByTeam = byTeam;

    if (this.revealMap) {
      const saved = {} as Record<TeamId, Uint8Array>;
      for (const t of ALL_TEAMS) {
        saved[t] = this.fogByTeam[t].slice();
        this.fogByTeam[t].fill(2);
      }
      this.savedFog = saved;
    }
  }

  public setLocalTeam(team: TeamId): void {
    if (this.localTeam !== team) {
      this.localTeam = team;
      this.fogVersion++;
    }
  }

  public getLocalTeam(): TeamId {
    return this.localTeam;
  }

  public isRevealMap(): boolean {
    return this.revealMap;
  }

  public setRevealMap(reveal: boolean): void {
    if (this.revealMap === reveal) return;
    this.revealMap = reveal;
    if (reveal) {
      const saved = {} as Record<TeamId, Uint8Array>;
      for (const t of ALL_TEAMS) {
        saved[t] = this.fogByTeam[t].slice();
        this.fogByTeam[t].fill(2);
      }
      this.savedFog = saved;
    } else if (this.savedFog) {
      for (const t of ALL_TEAMS) {
        this.fogByTeam[t].set(this.savedFog[t]);
      }
      this.savedFog = null;
    }
    this.fogVersion++;
  }

  public get version(): number {
    return this.fogVersion;
  }

  public getPlayerFogData(): Uint8Array {
    return this.fogByTeam[this.localTeam] ?? this.fogByTeam[0];
  }

  public getTeamFog(team: TeamId): Uint8Array {
    return this.fogByTeam[team] ?? this.fogByTeam[0];
  }

  public getStateAt(team: TeamId, x: number, z: number): FogState {
    if (this.revealMap) return 2;
    const cx = Math.max(0, Math.min(this.gridSize - 1, Math.floor((x + this.halfWorld) / this.cellSize)));
    const cz = Math.max(0, Math.min(this.gridSize - 1, Math.floor((z + this.halfWorld) / this.cellSize)));
    const grid = this.fogByTeam[team] ?? this.fogByTeam[0];
    return (grid[cz * this.gridSize + cx] ?? 0) as FogState;
  }

  public isVisible(team: TeamId, x: number, z: number): boolean {
    return this.getStateAt(team, x, z) === 2;
  }

  public isExplored(team: TeamId, x: number, z: number): boolean {
    return this.getStateAt(team, x, z) >= 1;
  }

  public revealAreaForTeam(team: TeamId, x: number, z: number, radiusMeters: number): void {
    const grid = this.fogByTeam[team];
    if (!grid) return;
    this.revealCircle(grid, x, z, radiusMeters, 1);
    this.fogVersion++;
  }

  public update(
    dt: number,
    units: UnitEntity[],
    buildings: BuildingEntity[],
    force = false,
    extraBeacons?: ReadonlyArray<{ team: TeamId; x: number; z: number; radius: number }>,
  ): void {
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
      for (const t of ALL_TEAMS) {
        this.fogByTeam[t].fill(2);
      }
      this.fogVersion++;
      return;
    }

    // Demote visible (2) -> explored (1) for each playable team
    for (let t = 0 as TeamId; t <= 4; t = (t + 1) as TeamId) {
      const grid = this.fogByTeam[t];
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] === 2) {
          grid[i] = 1;
        }
      }
    }

    for (let i = 0; i < units.length; i++) {
      const u = units[i]!;
      if (u.hp <= 0 || u.garrisonedInId !== null || u.team > 4) continue;
      const los = UNITS[u.kind]?.los ?? 14;
      this.revealCircle(this.fogByTeam[u.team], u.x, u.z, los, 2);
    }

    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i]!;
      if (b.hp <= 0 || b.team > 4) continue;
      const los = BUILDINGS[b.kind]?.los ?? 16;
      this.revealCircle(this.fogByTeam[b.team], b.x, b.z, b.isConstructed ? los : Math.max(8, los * 0.6), 2);
    }

    if (extraBeacons) {
      for (let i = 0; i < extraBeacons.length; i++) {
        const beacon = extraBeacons[i]!;
        if (beacon.team > 4) continue;
        const grid = this.fogByTeam[beacon.team];
        if (grid) {
          this.revealCircle(grid, beacon.x, beacon.z, beacon.radius, 2);
        }
      }
    }

    this.fogVersion++;
  }

  private revealCircle(grid: Uint8Array, worldX: number, worldZ: number, radiusMeters: number, stateVal: 1 | 2): void {
    const rCells = Math.ceil(radiusMeters / this.cellSize);
    const centerCx = Math.floor((worldX + this.halfWorld) / this.cellSize);
    const centerCz = Math.floor((worldZ + this.halfWorld) / this.cellSize);
    const rSq = radiusMeters * radiusMeters;

    const minCx = Math.max(0, centerCx - rCells);
    const maxCx = Math.min(this.gridSize - 1, centerCx + rCells);
    const minCz = Math.max(0, centerCz - rCells);
    const maxCz = Math.min(this.gridSize - 1, centerCz + rCells);

    for (let cz = minCz; cz <= maxCz; cz++) {
      const wz = -this.halfWorld + (cz + 0.5) * this.cellSize;
      const dz = wz - worldZ;
      const dzSq = dz * dz;
      const rowOffset = cz * this.gridSize;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const wx = -this.halfWorld + (cx + 0.5) * this.cellSize;
        const dx = wx - worldX;
        if (dx * dx + dzSq <= rSq) {
          const idx = rowOffset + cx;
          if ((grid[idx] ?? 0) < stateVal) {
            grid[idx] = stateVal;
          }
        }
      }
    }
  }
}
