import { TEAM_COLORS } from '../data/civs';
import { NEUTRAL_TEAM_PEASANTS, type FogState, type SimSnapshot, type TeamId, type Vec2 } from '../data/types';

export interface MinimapMapData {
  worldSize?: number;
  width?: number;
  height?: number;
  size?: number;
  halfSize?: number;
  gridSize?: number;
  cols?: number;
  rows?: number;
  cellSize?: number;
  waterLevel?: number;
  heights?: Float32Array | number[];
  biomeWeights?: Uint8Array;
  fords?: Vec2[];
  terrain?: Uint8Array | number[] | string[];
  terrainTypes?: Uint8Array | number[] | string[];
  sampleHeight?: (x: number, z: number) => number;
  getHeight?: (x: number, z: number) => number;
  isWater?: (x: number, z: number) => boolean;
  isFord?: (x: number, z: number) => boolean;
  isRoad?: (x: number, z: number) => boolean;
  getTerrainAt?: (x: number, z: number) => string | number;
}

export type MinimapFogInput =
  | Uint8Array
  | FogState[]
  | FogState[][]
  | {
      data?: Uint8Array | number[];
      grid?: Uint8Array | number[];
      cols?: number;
      rows?: number;
      size?: number;
      version?: number;
      getPlayerFogData?: () => Uint8Array;
      getFog?: (x: number, z: number) => FogState;
    }
  | ((x: number, z: number) => FogState)
  | null
  | undefined;

export type MinimapCameraBounds =
  | { corners: Vec2[] }
  | { minX: number; maxX: number; minZ: number; maxZ: number }
  | Vec2[]
  | null
  | undefined;

export interface MinimapCallbacks {
  onCameraJump: (worldX: number, worldZ: number) => void;
  onMinimapRightClick: (worldX: number, worldZ: number) => void;
}

interface AttackPing {
  x: number;
  z: number;
  createdAt: number;
  durationMs: number;
}

export class MinimapRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private wrapEl: HTMLElement | null;
  private callbacks: MinimapCallbacks;

  private width = 244;
  private height = 162;
  private cx = 122;
  private cy = 81;
  private rx = 114;
  private ry = 75;

  private halfW = 150;
  private halfH = 150;
  private localTeam: TeamId = 0;
  private mapRef: MinimapMapData | null = null;

  private terrainCanvas: HTMLCanvasElement;
  private terrainCtx: CanvasRenderingContext2D;
  private fogCanvas: HTMLCanvasElement;
  private fogCtx: CanvasRenderingContext2D;
  private fogImgData: ImageData;

  private lastOverlayDrawMs = 0;
  private lastFogVersion = -1;
  private lastFogDrawMs = 0;
  private hasFogRaster = false;
  private draggingLeft = false;
  private pings: AttackPing[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    callbacks: MinimapCallbacks,
    wrapEl?: HTMLElement | null
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('MinimapRenderer: 2D context unavailable');
    }
    this.ctx = ctx;
    this.callbacks = callbacks;
    this.wrapEl = wrapEl ?? canvas.closest('#minimap-wrap');

    this.width = canvas.width || 244;
    this.height = canvas.height || 162;
    this.recomputeGeometry();

    this.terrainCanvas = document.createElement('canvas');
    this.terrainCanvas.width = this.width;
    this.terrainCanvas.height = this.height;
    this.terrainCtx = this.terrainCanvas.getContext('2d')!;

    this.fogCanvas = document.createElement('canvas');
    this.fogCanvas.width = Math.max(64, Math.floor(this.width * 0.5));
    this.fogCanvas.height = Math.max(48, Math.floor(this.height * 0.5));
    this.fogCtx = this.fogCanvas.getContext('2d')!;
    this.fogImgData = this.fogCtx.createImageData(this.fogCanvas.width, this.fogCanvas.height);

    this.bindInputEvents();
  }

  public triggerAttackPing(worldX: number, worldZ: number): void {
    this.pings.push({
      x: worldX,
      z: worldZ,
      createdAt: performance.now(),
      durationMs: 4200,
    });
    if (this.pings.length > 10) {
      this.pings.shift();
    }
    this.lastOverlayDrawMs = 0;
  }

  public setLocalTeam(team: TeamId): void {
    if (this.localTeam !== team) {
      this.localTeam = team;
      this.lastFogVersion = -1;
      this.hasFogRaster = false;
      this.lastOverlayDrawMs = 0;
    }
  }

  public invalidateTerrain(): void {
    this.mapRef = null;
    this.lastOverlayDrawMs = 0;
    this.lastFogVersion = -1;
    this.lastFogDrawMs = 0;
    this.hasFogRaster = false;
  }

  public render(
    snapshot: SimSnapshot | null,
    map: MinimapMapData | null | undefined,
    fog: MinimapFogInput,
    cameraBounds: MinimapCameraBounds
  ): void {
    if (map && map !== this.mapRef) {
      this.mapRef = map;
      this.updateMapDimensions(map);
      this.bakeBaseTerrain(map);
      this.lastOverlayDrawMs = 0;
      this.lastFogVersion = -1;
      this.lastFogDrawMs = 0;
      this.hasFogRaster = false;
    }

    const now = performance.now();
    // 15 Hz live overlay update (~66ms) unless pings or drag require brisk feedback
    const minInterval = this.draggingLeft ? 20 : 66;
    if (now - this.lastOverlayDrawMs < minInterval) {
      return;
    }
    this.lastOverlayDrawMs = now;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Draw baked Japanese woodblock isometric terrain
    ctx.drawImage(this.terrainCanvas, 0, 0);

    // Clip all live entities, fog, camera trapezoid, and pings inside the diamond
    ctx.save();
    this.traceDiamondPath(ctx);
    ctx.clip();

    if (snapshot) {
      this.drawResources(ctx, snapshot, fog);
      this.drawBuildings(ctx, snapshot, fog);
      this.drawUnits(ctx, snapshot, fog);
    }

    if (fog) {
      this.drawFogOverlay(ctx, fog, now);
    }

    if (snapshot) {
      this.drawSacredSites(ctx, snapshot, fog, now);
      this.drawQuestMarkers(ctx, snapshot, now);
    }

    this.drawCameraTrapezoid(ctx, cameraBounds);
    this.drawAttackPings(ctx, now);

    ctx.restore();

    // Lacquer & gold-leaf diamond bevel rim + Ukiyo-e cardinal compass kanji
    this.drawDiamondBorder(ctx);
    this.drawCardinalCompass(ctx);
  }

  private recomputeGeometry(): void {
    this.cx = this.width * 0.5;
    this.cy = this.height * 0.5;
    this.rx = this.cx - 14;
    this.ry = this.cy - 12;
  }

  private updateMapDimensions(map: MinimapMapData): void {
    if (typeof map.halfSize === 'number' && map.halfSize > 0) {
      this.halfW = map.halfSize;
      this.halfH = map.halfSize;
      return;
    }
    const w = map.worldSize ?? map.width ?? map.size ?? 300;
    const h = map.worldSize ?? map.height ?? map.size ?? w;
    this.halfW = Math.max(10, w * 0.5);
    this.halfH = Math.max(10, h * 0.5);
  }

  private worldToCanvas(worldX: number, worldZ: number): { sx: number; sy: number } {
    const u = Math.max(0, Math.min(1, worldX / (2 * this.halfW) + 0.5));
    const v = Math.max(0, Math.min(1, worldZ / (2 * this.halfH) + 0.5));
    return {
      sx: this.cx + (u - v) * this.rx,
      sy: this.cy + (u + v - 1) * this.ry,
    };
  }

  private canvasToWorld(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const sx = ((clientX - rect.left) / rect.width) * this.width;
    const sy = ((clientY - rect.top) / rect.height) * this.height;

    const dx = (sx - this.cx) / this.rx;
    const dy = (sy - this.cy) / this.ry;

    if (!this.draggingLeft && Math.abs(dx) + Math.abs(dy) > 1.15) {
      return null;
    }

    const u = Math.max(0, Math.min(1, (dx + dy + 1) * 0.5));
    const v = Math.max(0, Math.min(1, (dy - dx + 1) * 0.5));
    return {
      x: (u - 0.5) * 2 * this.halfW,
      z: (v - 0.5) * 2 * this.halfH,
    };
  }

  private traceDiamondPath(ctx: CanvasRenderingContext2D): void {
    ctx.beginPath();
    ctx.moveTo(this.cx, this.cy - this.ry);
    ctx.lineTo(this.cx + this.rx, this.cy);
    ctx.lineTo(this.cx, this.cy + this.ry);
    ctx.lineTo(this.cx - this.rx, this.cy);
    ctx.closePath();
  }

  private bakeBaseTerrain(map: MinimapMapData): void {
    const tctx = this.terrainCtx;
    tctx.clearRect(0, 0, this.width, this.height);

    const img = tctx.createImageData(this.width, this.height);
    const data = img.data;
    const total = this.width * this.height;
    // 0 = out/land, 1 = water, 2 = ford/bridge
    const cellTag = new Uint8Array(total);

    for (let py = 0; py < this.height; py++) {
      const dy = (py - this.cy) / this.ry;
      for (let px = 0; px < this.width; px++) {
        const dx = (px - this.cx) / this.rx;
        if (Math.abs(dx) + Math.abs(dy) > 1.0) continue;

        const u = (dx + dy + 1) * 0.5;
        const v = (dy - dx + 1) * 0.5;
        const wx = (u - 0.5) * 2 * this.halfW;
        const wz = (v - 0.5) * 2 * this.halfH;

        const [r, g, b, kind] = this.sampleTerrainColor(map, wx, wz, u, v);
        const pIdx = py * this.width + px;
        cellTag[pIdx] = kind;
        const idx = pIdx * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }

    // Bold dark sumi-e inked river banks & bridge edge outlines
    for (let py = 1; py < this.height - 1; py++) {
      for (let px = 1; px < this.width - 1; px++) {
        const pIdx = py * this.width + px;
        const tag = cellTag[pIdx];
        if (tag === 1) continue;

        const nUp = cellTag[pIdx - this.width];
        const nDn = cellTag[pIdx + this.width];
        const nLt = cellTag[pIdx - 1];
        const nRt = cellTag[pIdx + 1];
        const touchesWater = nUp === 1 || nDn === 1 || nLt === 1 || nRt === 1;

        if (tag === 0 && touchesWater) {
          // Crisp dark sumi-e riverbank contour
          const idx = pIdx * 4;
          data[idx] = 21;
          data[idx + 1] = 17;
          data[idx + 2] = 14;
        } else if (tag === 2 && touchesWater) {
          // Dark sumi-e railing along crimson bridge edge
          const idx = pIdx * 4;
          data[idx] = 36;
          data[idx + 1] = 16;
          data[idx + 2] = 13;
        }
      }
    }

    tctx.putImageData(img, 0, 0);
  }

  private sampleTerrainColor(
    map: MinimapMapData,
    wx: number,
    wz: number,
    u: number,
    v: number
  ): [number, number, number, number] {
    const height = this.sampleHeight(map, wx, wz, u, v);
    const terrainTag = this.sampleTerrainTag(map, wx, wz, u, v);

    let nearFord = false;
    if (map.fords && map.fords.length > 0) {
      for (let i = 0; i < map.fords.length; i++) {
        const f = map.fords[i];
        if (f && Math.hypot(wx - f.x, wz - f.z) <= 5.5) {
          nearFord = true;
          break;
        }
      }
    }

    const isFord = map.isFord?.(wx, wz) || terrainTag === 'ford' || terrainTag === 3 || nearFord;
    const isWater =
      !isFord &&
      (map.isWater?.(wx, wz) ||
        terrainTag === 'water' ||
        terrainTag === 'river' ||
        terrainTag === 1 ||
        (typeof map.waterLevel === 'number' && height < map.waterLevel));

    // Crimson vermilion bridge mark on ukiyo-e river
    if (isFord && (map.isWater?.(wx, wz) || height < (map.waterLevel ?? 0) + 0.35)) {
      const plank = ((Math.floor(wx * 2) + Math.floor(wz * 2)) & 1) === 0 ? 16 : -10;
      return [
        Math.min(242, 206 + plank),
        Math.max(24, 48 + Math.round(plank * 0.4)),
        Math.max(20, 34 + Math.round(plank * 0.3)),
        2,
      ];
    }

    // Aizome indigo ukiyo-e river water with subtle woodblock wave bands
    if (isWater) {
      const depth = typeof map.waterLevel === 'number' ? Math.max(0, map.waterLevel - height) : 0.4;
      const wave = ((Math.floor(wx * 0.8 + wz * 0.8)) & 3) === 0 ? 10 : 0;
      const shade = Math.min(20, Math.floor(depth * 13));
      return [
        32 - Math.min(10, shade) + wave,
        74 - Math.min(18, shade) + wave,
        136 - Math.min(18, shade) + wave,
        1,
      ];
    }

    if (map.biomeWeights && map.biomeWeights.length >= 4) {
      const grid = map.gridSize ?? Math.round(Math.sqrt(map.biomeWeights.length / 4));
      const cx = Math.max(0, Math.min(grid - 1, Math.floor(u * grid)));
      const cz = Math.max(0, Math.min(grid - 1, Math.floor(v * grid)));
      const baseIdx = (cz * grid + cx) * 4;
      const wGrass = (map.biomeWeights[baseIdx] ?? 0) / 255;
      const wForest = (map.biomeWeights[baseIdx + 1] ?? 0) / 255;
      const wRoad = (map.biomeWeights[baseIdx + 2] ?? 0) / 255;
      const wRockSand = (map.biomeWeights[baseIdx + 3] ?? 0) / 255;
      const sum = Math.max(0.001, wGrass + wForest + wRoad + wRockSand);
      const hillShade = Math.max(-14, Math.min(24, Math.round(height * 3.6)));

      const isShore = height < (map.waterLevel ?? 0) + 0.9;
      const rsR = isShore ? 212 : 142;
      const rsG = isShore ? 186 : 130;
      const rsB = isShore ? 138 : 112;

      // Warm washi-tinted matcha greens & earthen woodblock tones
      const r = (wGrass * 108 + wForest * 74 + wRoad * 176 + wRockSand * rsR) / sum + hillShade;
      const g = (wGrass * 134 + wForest * 102 + wRoad * 144 + wRockSand * rsG) / sum + hillShade;
      const b =
        (wGrass * 80 + wForest * 58 + wRoad * 96 + wRockSand * rsB) / sum +
        Math.round(hillShade * 0.5);

      return [
        Math.max(24, Math.min(226, Math.round(r))),
        Math.max(36, Math.min(226, Math.round(g))),
        Math.max(24, Math.min(196, Math.round(b))),
        0,
      ];
    }

    const isRoad = map.isRoad?.(wx, wz) || terrainTag === 'road' || terrainTag === 2;
    const isSand = terrainTag === 'sand' || terrainTag === 'shore' || terrainTag === 4;
    const isRock = terrainTag === 'rock' || terrainTag === 'cliff' || terrainTag === 5;

    if (isRoad) {
      return [176, 144, 96, 0];
    }

    if (isSand) {
      return [212, 186, 138, 0];
    }

    if (isRock) {
      return [138, 126, 110, 0];
    }

    const hillShade = Math.max(-16, Math.min(24, Math.round(height * 4.2)));
    return [
      Math.max(32, Math.min(158, 102 + hillShade)),
      Math.max(54, Math.min(182, 130 + hillShade)),
      Math.max(28, Math.min(118, 76 + Math.round(hillShade * 0.5))),
      0,
    ];
  }

  private sampleHeight(map: MinimapMapData, wx: number, wz: number, u: number, v: number): number {
    if (map.sampleHeight) {
      return map.sampleHeight(wx, wz);
    }
    if (map.getHeight) {
      return map.getHeight(wx, wz);
    }
    if (map.heights && map.heights.length > 0) {
      const cols = map.cols ?? map.gridSize ?? Math.round(Math.sqrt(map.heights.length));
      const rows = map.rows ?? Math.ceil(map.heights.length / Math.max(1, cols));
      const cx = Math.max(0, Math.min(cols - 1, Math.floor(u * (cols - 1))));
      const cz = Math.max(0, Math.min(rows - 1, Math.floor(v * (rows - 1))));
      return map.heights[cz * cols + cx] ?? 0;
    }
    return Math.sin(u * 6.2) * Math.cos(v * 5.4) * 1.4;
  }

  private sampleTerrainTag(
    map: MinimapMapData,
    wx: number,
    wz: number,
    u: number,
    v: number
  ): string | number | undefined {
    if (map.getTerrainAt) {
      return map.getTerrainAt(wx, wz);
    }
    const arr = map.terrain ?? map.terrainTypes;
    if (arr && arr.length > 0) {
      const cols = map.cols ?? map.gridSize ?? Math.round(Math.sqrt(arr.length));
      const rows = map.rows ?? Math.ceil(arr.length / Math.max(1, cols));
      const cx = Math.max(0, Math.min(cols - 1, Math.floor(u * (cols - 1))));
      const cz = Math.max(0, Math.min(rows - 1, Math.floor(v * (rows - 1))));
      return arr[cz * cols + cx];
    }
    return undefined;
  }

  private sampleFogAtWorld(fog: MinimapFogInput, wx: number, wz: number): FogState {
    if (!fog) return 2;
    if (typeof fog === 'function') {
      return fog(wx, wz);
    }
    if (fog instanceof Uint8Array) {
      const side = Math.round(Math.sqrt(fog.length));
      if (side <= 0) return 2;
      const u = Math.max(0, Math.min(0.9999, wx / (2 * this.halfW) + 0.5));
      const v = Math.max(0, Math.min(0.9999, wz / (2 * this.halfH) + 0.5));
      const idx = Math.floor(v * side) * side + Math.floor(u * side);
      const val = fog[idx];
      return val === 0 || val === 1 || val === 2 ? val : 2;
    }
    if (Array.isArray(fog)) {
      if (fog.length === 0) return 2;
      const first = fog[0];
      if (Array.isArray(first)) {
        const rows = fog.length;
        const cols = first.length;
        const u = Math.max(0, Math.min(0.9999, wx / (2 * this.halfW) + 0.5));
        const v = Math.max(0, Math.min(0.9999, wz / (2 * this.halfH) + 0.5));
        const row = (fog as FogState[][])[Math.floor(v * rows)];
        return row?.[Math.floor(u * cols)] ?? 2;
      }
      const flat = fog as FogState[];
      const side = Math.round(Math.sqrt(flat.length));
      const u = Math.max(0, Math.min(0.9999, wx / (2 * this.halfW) + 0.5));
      const v = Math.max(0, Math.min(0.9999, wz / (2 * this.halfH) + 0.5));
      return flat[Math.floor(v * side) * side + Math.floor(u * side)] ?? 2;
    }
    if (fog.getPlayerFogData) {
      const arr = fog.getPlayerFogData();
      const side = Math.round(Math.sqrt(arr.length));
      if (side <= 0) return 2;
      const u = Math.max(0, Math.min(0.9999, wx / (2 * this.halfW) + 0.5));
      const v = Math.max(0, Math.min(0.9999, wz / (2 * this.halfH) + 0.5));
      const val = arr[Math.floor(v * side) * side + Math.floor(u * side)];
      return val === 0 || val === 1 || val === 2 ? (val as FogState) : 2;
    }
    if (fog.getFog) return fog.getFog(wx, wz);

    const arr = fog.data ?? fog.grid;
    if (arr && arr.length > 0) {
      const cols = fog.cols ?? fog.size ?? Math.round(Math.sqrt(arr.length));
      const rows = fog.rows ?? fog.size ?? Math.ceil(arr.length / Math.max(1, cols));
      const u = Math.max(0, Math.min(0.9999, wx / (2 * this.halfW) + 0.5));
      const v = Math.max(0, Math.min(0.9999, wz / (2 * this.halfH) + 0.5));
      const val = arr[Math.floor(v * rows) * cols + Math.floor(u * cols)];
      return val === 0 || val === 1 || val === 2 ? (val as FogState) : 2;
    }
    return 2;
  }

  private drawResources(
    ctx: CanvasRenderingContext2D,
    snapshot: SimSnapshot,
    fog: MinimapFogInput
  ): void {
    for (let i = 0; i < snapshot.resources.length; i++) {
      const res = snapshot.resources[i];
      if (!res || res.depleted) continue;
      const f = this.sampleFogAtWorld(fog, res.x, res.z);
      if (f === 0) continue;

      const { sx, sy } = this.worldToCanvas(res.x, res.z);
      if (res.kind === 'tree_sakura') {
        ctx.fillStyle = '#f49bb8';
        ctx.fillRect(sx - 1.3, sy - 1.3, 2.6, 2.6);
      } else if (res.kind === 'tree_bamboo') {
        ctx.fillStyle = '#539954';
        ctx.fillRect(sx - 1.2, sy - 1.2, 2.4, 2.4);
      } else if (res.kind === 'tree_maple') {
        ctx.fillStyle = '#d95d36';
        ctx.fillRect(sx - 1.2, sy - 1.2, 2.4, 2.4);
      } else if (res.kind === 'tree_pine') {
        ctx.fillStyle = '#254f34';
        ctx.fillRect(sx - 1.2, sy - 1.2, 2.4, 2.4);
      } else if (res.kind === 'gold_mine') {
        ctx.fillStyle = '#f5cf72';
        ctx.fillRect(sx - 2, sy - 2, 4, 4);
      } else if (res.kind === 'stone_mine') {
        ctx.fillStyle = '#d4dce6';
        ctx.fillRect(sx - 2, sy - 2, 4, 4);
      } else if (res.kind === 'berry_bush') {
        ctx.fillStyle = '#c93221';
        ctx.fillRect(sx - 1.5, sy - 1.5, 3, 3);
      }
    }
    // Draw unclaimed Japanese Treasure Shrines (golden diamonds!)
    if (snapshot.treasures && snapshot.treasures.length > 0) {
      for (let i = 0; i < snapshot.treasures.length; i++) {
        const tr = snapshot.treasures[i];
        if (!tr || tr.claimed) continue;
        const { sx, sy } = this.worldToCanvas(tr.x, tr.z);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#14100d';
        ctx.fillRect(-3.6, -3.6, 7.2, 7.2);
        ctx.fillStyle = '#ffd84d';
        ctx.fillRect(-2.5, -2.5, 5.0, 5.0);
        ctx.restore();
      }
    }
  }

  private drawBuildings(
    ctx: CanvasRenderingContext2D,
    snapshot: SimSnapshot,
    fog: MinimapFogInput
  ): void {
    for (let i = 0; i < snapshot.buildings.length; i++) {
      const b = snapshot.buildings[i];
      if (!b || b.hp <= 0) continue;
      if (b.team !== this.localTeam && this.sampleFogAtWorld(fog, b.x, b.z) === 0) continue;

      const { sx, sy } = this.worldToCanvas(b.x, b.z);
      const size =
        b.kind === 'town_center' || b.kind === 'castle'
          ? 6
          : b.kind === 'shrine'
            ? 5
            : b.kind === 'wall'
              ? 3
              : 4.5;
      const half = size * 0.5;
      const col = TEAM_COLORS[b.team] ?? TEAM_COLORS[1];

      ctx.fillStyle = '#171311';
      ctx.fillRect(sx - half - 0.8, sy - half - 0.8, size + 1.6, size + 1.6);
      ctx.fillStyle =
        b.kind === 'shrine' && b.team === this.localTeam
          ? '#f49bb8'
          : b.team === NEUTRAL_TEAM_PEASANTS
            ? '#d8bc82'
            : b.team === this.localTeam
              ? col.secondary
              : col.primary;
      ctx.fillRect(sx - half, sy - half, size, size);
    }
  }

  private drawUnits(
    ctx: CanvasRenderingContext2D,
    snapshot: SimSnapshot,
    fog: MinimapFogInput
  ): void {
    for (let i = 0; i < snapshot.units.length; i++) {
      const u = snapshot.units[i];
      if (!u || u.hp <= 0 || u.garrisonedInId !== null) continue;
      if (u.team !== this.localTeam && this.sampleFogAtWorld(fog, u.x, u.z) < 2) continue;

      const { sx, sy } = this.worldToCanvas(u.x, u.z);
      const isHero =
        u.kind === 'hero_onijutsu' ||
        u.kind === 'hero_dzumamoto' ||
        u.kind === 'hero_shiro' ||
        u.kind === 'kansai_dragon';
      const radius = isHero ? 3.2 : u.kind === 'daimyo' || u.kind === 'ozutsu' ? 2.5 : 1.7;
      const col = TEAM_COLORS[u.team] ?? TEAM_COLORS[1];
      ctx.fillStyle = isHero
        ? '#ffd84d'
        : u.team === NEUTRAL_TEAM_PEASANTS
          ? '#d8bc82'
          : u.team === this.localTeam
            ? col.secondary
            : col.primary;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fill();
      if (isHero) {
        ctx.strokeStyle = '#15110f';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
  }

  private drawSacredSites(
    ctx: CanvasRenderingContext2D,
    snapshot: SimSnapshot,
    fog: MinimapFogInput,
    now: number
  ): void {
    const sacredSites =
      (
        snapshot as {
          sacredSites?: Array<{
            id: number;
            x: number;
            z: number;
            ownerTeam: TeamId | null;
            capturingTeam: TeamId | null;
            progress: number;
            contested: boolean;
          }>;
        }
      ).sacredSites ?? [];
    if (sacredSites.length === 0) return;

    const pulse = 0.5 + 0.5 * Math.sin(now * 0.007);
    for (let i = 0; i < sacredSites.length; i++) {
      const site = sacredSites[i];
      if (!site) continue;

      const fogState = this.sampleFogAtWorld(fog, site.x, site.z);
      const baseAlpha = fogState === 0 ? 0.68 : 1;
      const { sx, sy } = this.worldToCanvas(site.x, site.z);

      ctx.save();
      ctx.globalAlpha = baseAlpha;

      if (site.contested || site.capturingTeam !== null) {
        const ringColor = site.contested
          ? '#e33d2c'
          : site.capturingTeam !== null
            ? (TEAM_COLORS[site.capturingTeam]?.secondary ?? '#f5cc66')
            : '#f3c65f';
        ctx.save();
        ctx.globalAlpha = baseAlpha * (0.45 + 0.45 * pulse);
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sx, sy, 6.4 + pulse * 3.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const r = 5.4;
      const fillColor =
        site.ownerTeam !== null
          ? (TEAM_COLORS[site.ownerTeam]?.primary ?? '#f3c65f')
          : '#f3c65f';

      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + r, sy);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - r, sy);
      ctx.closePath();
      ctx.fillStyle = fillColor;
      ctx.fill();
      ctx.strokeStyle = '#120e0a';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Crisp miniature Torii silhouette inside the diamond
      ctx.strokeStyle = site.ownerTeam !== null ? '#fff6de' : '#120e0a';
      ctx.lineWidth = 1.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx - 2.6, sy - 1.3);
      ctx.lineTo(sx + 2.6, sy - 1.3);
      ctx.moveTo(sx - 1.9, sy - 0.1);
      ctx.lineTo(sx + 1.9, sy - 0.1);
      ctx.moveTo(sx - 1.2, sy - 1.3);
      ctx.lineTo(sx - 1.2, sy + 2.1);
      ctx.moveTo(sx + 1.2, sy - 1.3);
      ctx.lineTo(sx + 1.2, sy + 2.1);
      ctx.stroke();

      ctx.restore();
    }
  }

  private drawQuestMarkers(ctx: CanvasRenderingContext2D, snapshot: SimSnapshot, now: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
    const drawBeacon = (wx: number, wz: number, fill: string, glyph: string, ringColor: string) => {
      const { sx, sy } = this.worldToCanvas(wx, wz);
      ctx.save();
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sx, sy, 4.5 + pulse * 4.2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#16110e';
      ctx.beginPath();
      ctx.arc(sx, sy, 5.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(sx, sy, 4.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#16110e';
      ctx.font = '800 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(glyph, sx, sy + 0.5);
      ctx.restore();
    };

    const sq = snapshot.samuraiQuest;
    if (sq && sq.phase !== 'completed' && sq.phase !== 'failed' && sq.phase !== 'hostile') {
      if (sq.phase === 'inactive' || sq.phase === 'rescued' || sq.phase === 'wife_dead') {
        drawBeacon(sq.housePos.x, sq.housePos.z, '#ffd95a', sq.phase === 'rescued' ? '?' : '!', 'rgba(255, 217, 90, 0.78)');
      }
      if (sq.phase === 'active') {
        drawBeacon(sq.campPos.x, sq.campPos.z, '#ff5944', '!', 'rgba(255, 89, 68, 0.85)');
      }
    }

    const eq = snapshot.edoiaQuest;
    if (eq) {
      if (eq.phase === 'inactive' || eq.phase === 'ready_turnin') {
        drawBeacon(eq.edoiaCenter.x, eq.edoiaCenter.z, '#47f0d6', eq.phase === 'ready_turnin' ? '?' : '!', 'rgba(71, 240, 214, 0.82)');
      } else if (eq.phase === 'active') {
        drawBeacon(eq.shumonCenter.x, eq.shumonCenter.z, '#ff7733', '!', 'rgba(255, 119, 51, 0.86)');
        // Still show soft turquoise shield dot on Edoia City
        const ep = this.worldToCanvas(eq.edoiaCenter.x, eq.edoiaCenter.z);
        ctx.fillStyle = 'rgba(71, 240, 214, 0.8)';
        ctx.beginPath();
        ctx.arc(ep.sx, ep.sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (eq.phase === 'completed') {
        const ep = this.worldToCanvas(eq.edoiaCenter.x, eq.edoiaCenter.z);
        ctx.fillStyle = 'rgba(71, 240, 214, 0.65)';
        ctx.beginPath();
        ctx.arc(ep.sx, ep.sy, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawFogOverlay(ctx: CanvasRenderingContext2D, fog: MinimapFogInput, now: number): void {
    const fogVer =
      typeof fog === 'object' && fog !== null && 'version' in fog && typeof fog.version === 'number'
        ? fog.version
        : null;
    const needsRaster =
      !this.hasFogRaster ||
      (fogVer !== null ? fogVer !== this.lastFogVersion : now - this.lastFogDrawMs >= 250);

    if (!needsRaster) {
      ctx.drawImage(this.fogCanvas, 0, 0, this.width, this.height);
      return;
    }

    this.lastFogDrawMs = now;
    if (fogVer !== null) {
      this.lastFogVersion = fogVer;
    }
    this.hasFogRaster = true;

    const fw = this.fogCanvas.width;
    const fh = this.fogCanvas.height;
    const data = this.fogImgData.data;
    const fcx = fw * 0.5;
    const fcy = fh * 0.5;
    const frx = (this.rx / this.width) * fw;
    const fry = (this.ry / this.height) * fh;

    for (let py = 0; py < fh; py++) {
      const dy = (py - fcy) / fry;
      for (let px = 0; px < fw; px++) {
        const idx = (py * fw + px) * 4;
        const dx = (px - fcx) / frx;
        if (Math.abs(dx) + Math.abs(dy) > 1.03) {
          data[idx + 3] = 0;
          continue;
        }
        const u = Math.max(0, Math.min(1, (dx + dy + 1) * 0.5));
        const v = Math.max(0, Math.min(1, (dy - dx + 1) * 0.5));
        const wx = (u - 0.5) * 2 * this.halfW;
        const wz = (v - 0.5) * 2 * this.halfH;
        const state = this.sampleFogAtWorld(fog, wx, wz);

        if (state === 0) {
          // Warm Ōkami unpainted Washi rice-paper scroll with gentle sumi-e cloud swirls!
          const sw = Math.sin(px * 0.16 + py * 0.11) * 0.5 + 0.5;
          const sw2 = Math.cos(px * 0.09 - py * 0.14 + sw * 1.4) * 0.5 + 0.5;
          const cloud = Math.round(sw * 18 + sw2 * 14);
          data[idx] = 216 - cloud;
          data[idx + 1] = 198 - cloud;
          data[idx + 2] = 160 - Math.round(cloud * 0.7);
          data[idx + 3] = 242;
        } else if (state === 1) {
          // Explored memory: warm antiqued parchment wash
          data[idx] = 68;
          data[idx + 1] = 54;
          data[idx + 2] = 38;
          data[idx + 3] = 96;
        } else {
          data[idx + 3] = 0;
        }
      }
    }

    this.fogCtx.putImageData(this.fogImgData, 0, 0);
    ctx.drawImage(this.fogCanvas, 0, 0, this.width, this.height);
  }

  private drawCameraTrapezoid(
    ctx: CanvasRenderingContext2D,
    cameraBounds: MinimapCameraBounds
  ): void {
    if (!cameraBounds) return;
    let corners: Vec2[] | null = null;
    if (Array.isArray(cameraBounds)) {
      corners = cameraBounds;
    } else if ('corners' in cameraBounds && Array.isArray(cameraBounds.corners)) {
      corners = cameraBounds.corners;
    } else if ('minX' in cameraBounds) {
      corners = [
        { x: cameraBounds.minX, z: cameraBounds.minZ },
        { x: cameraBounds.maxX, z: cameraBounds.minZ },
        { x: cameraBounds.maxX, z: cameraBounds.maxZ },
        { x: cameraBounds.minX, z: cameraBounds.maxZ },
      ];
    }
    if (!corners || corners.length < 3) return;

    ctx.strokeStyle = 'rgba(246, 238, 219, 0.94)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < corners.length; i++) {
      const c = corners[i];
      if (!c) continue;
      const p = this.worldToCanvas(c.x, c.z);
      if (i === 0) ctx.moveTo(p.sx, p.sy);
      else ctx.lineTo(p.sx, p.sy);
    }
    ctx.closePath();
    ctx.stroke();
  }

  private drawAttackPings(ctx: CanvasRenderingContext2D, now: number): void {
    this.pings = this.pings.filter((p) => now - p.createdAt < p.durationMs);
    if (this.wrapEl) {
      this.wrapEl.classList.toggle('attack-alert', this.pings.length > 0);
    }
    for (let i = 0; i < this.pings.length; i++) {
      const ping = this.pings[i];
      if (!ping) continue;
      const age = (now - ping.createdAt) / ping.durationMs;
      const pulse = (age * 4) % 1;
      const { sx, sy } = this.worldToCanvas(ping.x, ping.z);
      const radius = 4 + pulse * 18;
      const alpha = (1 - pulse) * (1 - age * 0.4);

      ctx.strokeStyle = `rgba(227, 68, 50, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = `rgba(245, 207, 114, ${(alpha * 0.9).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawDiamondBorder(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    // Subtle ukiyo-e golden cartographic grid hairline inside the scroll frame
    ctx.strokeStyle = 'rgba(217, 164, 56, 0.20)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(this.cx, this.cy - this.ry);
    ctx.lineTo(this.cx, this.cy + this.ry);
    ctx.moveTo(this.cx - this.rx, this.cy);
    ctx.lineTo(this.cx + this.rx, this.cy);
    ctx.stroke();

    // Outer sumi-e ink + burnished gold + vermilion lacquer triple diamond bezel
    this.traceDiamondPath(ctx);
    ctx.strokeStyle = '#15110f';
    ctx.lineWidth = 5.5;
    ctx.stroke();

    ctx.strokeStyle = '#f5cc66';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.strokeStyle = '#c92b1d';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Inner recessed gold scroll hairline
    ctx.beginPath();
    ctx.moveTo(this.cx, this.cy - this.ry + 4);
    ctx.lineTo(this.cx + this.rx - 5.5, this.cy);
    ctx.lineTo(this.cx, this.cy + this.ry - 4);
    ctx.lineTo(this.cx - this.rx + 5.5, this.cy);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(245, 204, 102, 0.48)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();
  }

  private drawCardinalCompass(ctx: CanvasRenderingContext2D): void {
    const markers: Array<{ kanji: string; x: number; y: number }> = [
      { kanji: '北', x: this.cx, y: Math.max(9, this.cy - this.ry - 3) },
      { kanji: '南', x: this.cx, y: Math.min(this.height - 9, this.cy + this.ry + 3) },
      { kanji: '西', x: Math.max(9, this.cx - this.rx - 4), y: this.cy },
      { kanji: '東', x: Math.min(this.width - 9, this.cx + this.rx + 4), y: this.cy },
    ];

    ctx.save();
    ctx.font = '700 10.5px GeorgiaLocal, Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < markers.length; i++) {
      const m = markers[i];
      if (!m) continue;
      // Lacquer-and-vermilion cardinal seal diamond
      ctx.fillStyle = '#1a1412';
      ctx.strokeStyle = '#d9a438';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y - 7.5);
      ctx.lineTo(m.x + 7.5, m.y);
      ctx.lineTo(m.x, m.y + 7.5);
      ctx.lineTo(m.x - 7.5, m.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = i === 0 ? '#f3a4be' : '#f5cc66';
      ctx.fillText(m.kanji, m.x, m.y + 0.5);
    }

    ctx.restore();
  }

  private bindInputEvents(): void {
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        const world = this.canvasToWorld(e.clientX, e.clientY);
        if (!world) return;
        this.draggingLeft = true;
        this.lastOverlayDrawMs = 0;
        this.callbacks.onCameraJump(world.x, world.z);
      } else if (e.button === 2) {
        const world = this.canvasToWorld(e.clientX, e.clientY);
        if (!world) return;
        this.callbacks.onMinimapRightClick(world.x, world.z);
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.draggingLeft) return;
      const world = this.canvasToWorld(e.clientX, e.clientY);
      if (!world) return;
      this.callbacks.onCameraJump(world.x, world.z);
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.draggingLeft = false;
      }
    });
  }
}
