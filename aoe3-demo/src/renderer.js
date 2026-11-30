/* ============================================================================
 * AGE OF EMPIRES III: REMASTERED DEMO — High-DPI 2.5D Isometric Renderer
 * Pre-cached painterly New World terrain, multi-part colonial buildings &
 * units, black-powder VFX, soft Fog of War, and interactive Minimap.
 * ============================================================================ */
window.AOE3 = window.AOE3 || {};

(function (NS) {
  'use strict';

  const T = NS.TERRAIN;

  class IsometricRenderer {
    constructor(canvas, minimapCanvas, engine) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.minimapCanvas = minimapCanvas;
      this.mctx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
      this.engine = engine;

      // Camera state in world coordinates (center of screen)
      this.camX = engine.map.p0Base.x + 2;
      this.camY = engine.map.p0Base.y - 2;
      this.zoom = 1.05;
      this.minZoom = 0.56;
      this.maxZoom = 1.65;

      this.viewW = 1280;
      this.viewH = 720;
      this.dpr = window.devicePixelRatio || 1;

      // Offscreen terrain cache
      this.terrainScale = 0.5;
      this.terrainCanvas = null;
      this.terrainOriginX = 0;
      this.terrainOriginY = 0;

      // Offscreen minimap terrain cache
      this.miniTerrainCanvas = null;

      // Offscreen fog canvas (isometric tile diamond)
      this.fogCanvas = null;
      this.fogCtx = null;

      // UI overlays passed from main/input
      this.selectionBox = null; // { x1, y1, x2, y2 }
      this.buildGhost = null;   // { type, wx, wy, valid, snapX, snapY }
      this.attackMoveMode = false;
      this.crackshotMode = false;

      this._buildTerrainCache();
      this._buildMinimapCache();
      this._initFogCanvas();
      this.resize();
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      this.viewW = Math.max(320, Math.floor(rect.width));
      this.viewH = Math.max(240, Math.floor(rect.height));
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.floor(this.viewW * this.dpr);
      this.canvas.height = Math.floor(this.viewH * this.dpr);
    }

    // -------------------------------------------------------------------------
    // Isometric Coordinate Conversions
    // -------------------------------------------------------------------------
    worldToScreen(wx, wy, wz = 0) {
      const dx = wx - this.camX;
      const dy = wy - this.camY;
      const sx = (dx - dy) * (NS.TILE_W * 0.5) * this.zoom + this.viewW * 0.5;
      const sy = (dx + dy) * (NS.TILE_H * 0.5) * this.zoom - wz * this.zoom + this.viewH * 0.5;
      return { x: sx, y: sy };
    }

    screenToWorld(sx, sy) {
      const rx = (sx - this.viewW * 0.5) / this.zoom;
      const ry = (sy - this.viewH * 0.5) / this.zoom;
      const halfW = NS.TILE_W * 0.5;
      const halfH = NS.TILE_H * 0.5;
      const dx = (rx / halfW + ry / halfH) * 0.5;
      const dy = (ry / halfH - rx / halfW) * 0.5;
      return { x: this.camX + dx, y: this.camY + dy };
    }

    clampCamera() {
      this.camX = Math.max(4, Math.min(this.engine.map.width - 4, this.camX));
      this.camY = Math.max(4, Math.min(this.engine.map.height - 4, this.camY));
    }

    centerOn(wx, wy) {
      this.camX = wx;
      this.camY = wy;
      this.clampCamera();
    }

    // -------------------------------------------------------------------------
    // Pre-Rendered Painterly Terrain Offscreen Canvas
    // -------------------------------------------------------------------------
    _buildTerrainCache() {
      const map = this.engine.map;
      const W = map.width;
      const H = map.height;
      const s = this.terrainScale;
      const tw = NS.TILE_W * s;
      const th = NS.TILE_H * s;

      const cw = Math.ceil((W + H) * tw * 0.5) + 64;
      const ch = Math.ceil((W + H) * th * 0.5) + 64;
      this.terrainOriginX = H * tw * 0.5 + 32;
      this.terrainOriginY = 32;

      const c = document.createElement('canvas');
      c.width = cw;
      c.height = ch;
      const g = c.getContext('2d');

      // Deep parchment border around map
      g.fillStyle = '#181410';
      g.fillRect(0, 0, cw, ch);

      const tileColors = {
        [T.GRASS]: [99, 132, 60],
        [T.MEADOW]: [118, 149, 69],
        [T.DIRT]: [139, 121, 82],
        [T.ROAD]: [168, 140, 95],
        [T.SAND]: [196, 175, 129],
        [T.WATER]: [37, 98, 124],
        [T.FORD]: [106, 137, 121],
        [T.HILL]: [113, 131, 71],
      };

      // Smoothly sample neighbor colors to eliminate hard diamond grid seams!
      const getSmoothedTileColor = (tx, ty) => {
        const idx = ty * W + tx;
        const tile = map.tiles[idx];
        const base = tileColors[tile] || tileColors[T.GRASS];
        if (tile === T.WATER) return base;
        let r = base[0] * 3, gr = base[1] * 3, b = base[2] * 3, w = 3;
        const nbs = [[1,0],[-1,0],[0,1],[0,-1]];
        for (const [dx, dy] of nbs) {
          const nx = tx + dx, ny = ty + dy;
          if (nx >= 0 && ny >= 0 && nx < W && ny < H) {
            const nt = map.tiles[ny * W + nx];
            if (nt !== T.WATER) {
              const nc = tileColors[nt] || tileColors[T.GRASS];
              r += nc[0]; gr += nc[1]; b += nc[2]; w += 1;
            }
          }
        }
        return [r / w, gr / w, b / w];
      };

      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const idx = y * W + x;
          const tile = map.tiles[idx];
          const elev = map.elevation[idx];
          const base = getSmoothedTileColor(x, y);

          // Continuous sunlit slope & soft golden-hour warmth
          const eRight = x < W - 1 ? map.elevation[idx + 1] : elev;
          const eDown = y < H - 1 ? map.elevation[idx + W] : elev;
          const slope = (eRight - elev) * 20 - (eDown - elev) * 14;
          const waveTint = Math.sin(x * 0.28 + y * 0.19) * 3.5 + Math.cos(x * 0.17 - y * 0.31) * 3.0;

          const r = Math.max(0, Math.min(255, Math.round(base[0] + slope + waveTint)));
          const gr = Math.max(0, Math.min(255, Math.round(base[1] + slope + waveTint * 0.9)));
          const b = Math.max(0, Math.min(255, Math.round(base[2] + slope * 0.55 + waveTint * 0.45)));

          const px = (x - y) * tw * 0.5 + this.terrainOriginX;
          const py = (x + y) * th * 0.5 + this.terrainOriginY;

          g.fillStyle = `rgb(${r},${gr},${b})`;
          g.beginPath();
          g.moveTo(px, py - 0.8);
          g.lineTo(px + tw * 0.5 + 1.0, py + th * 0.5);
          g.lineTo(px, py + th + 1.0);
          g.lineTo(px - tw * 0.5 - 1.0, py + th * 0.5);
          g.closePath();
          g.fill();

          // Soft organic painted grass/dirt dapple to erase tile silhouettes
          if (tile !== T.WATER && (x + y * 3) % 5 === 0) {
            g.fillStyle = tile === T.DIRT || tile === T.ROAD
              ? 'rgba(122, 98, 62, 0.16)'
              : 'rgba(148, 178, 86, 0.14)';
            g.beginPath();
            g.ellipse(px, py + th * 0.5, tw * 0.72, th * 0.65, 0, 0, Math.PI * 2);
            g.fill();
          }

          // Cobble flecks on fords
          if (tile === T.FORD && (x + y) % 2 === 0) {
            g.fillStyle = 'rgba(218, 206, 172, 0.42)';
            g.beginPath();
            g.ellipse(px, py + th * 0.5, tw * 0.24, th * 0.2, 0, 0, Math.PI * 2);
            g.fill();
          }
          // Deeper sapphire river channel
          if (tile === T.WATER) {
            g.fillStyle = 'rgba(16, 48, 68, 0.30)';
            g.beginPath();
            g.ellipse(px, py + th * 0.5, tw * 0.38, th * 0.28, 0, 0, Math.PI * 2);
            g.fill();
          }
        }
      }

      // Draw twin wagon-wheel ruts along the Trade Route!
      const route = map.tradeRoute;
      g.save();
      g.strokeStyle = 'rgba(104, 78, 46, 0.45)';
      g.lineWidth = 2.2;
      g.setLineDash([6, 4]);
      for (const offset of [-0.28, 0.28]) {
        g.beginPath();
        route.forEach((pt, idx) => {
          const px = (pt.x - pt.y + offset) * tw * 0.5 + this.terrainOriginX;
          const py = (pt.x + pt.y - offset) * th * 0.5 + this.terrainOriginY;
          if (idx === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        });
        g.stroke();
      }
      g.restore();

      // Subtle meadow wildflowers & grass tufts baked into terrain cache
      for (const d of map.deco) {
        const px = (d.x - d.y) * tw * 0.5 + this.terrainOriginX;
        const py = (d.x + d.y) * th * 0.5 + this.terrainOriginY;
        if (d.kind === 'flower') {
          g.fillStyle = d.color;
          g.fillRect(px - 1, py - 1, 2.2 * d.scale, 2.2 * d.scale);
        } else if (d.kind === 'tuft') {
          g.strokeStyle = 'rgba(58, 86, 34, 0.55)';
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(px, py + 2);
          g.lineTo(px - 2, py - 2);
          g.moveTo(px, py + 2);
          g.lineTo(px + 2, py - 2);
          g.stroke();
        } else {
          g.fillStyle = 'rgba(130, 126, 114, 0.65)';
          g.beginPath();
          g.ellipse(px, py, 2.5 * d.scale, 1.5 * d.scale, 0, 0, Math.PI * 2);
          g.fill();
        }
      }

      // Golden map boundary diamond frame
      g.strokeStyle = 'rgba(208, 172, 98, 0.45)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(this.terrainOriginX, this.terrainOriginY);
      g.lineTo(this.terrainOriginX + W * tw * 0.5, this.terrainOriginY + W * th * 0.5);
      g.lineTo(this.terrainOriginX + (W - H) * tw * 0.5, this.terrainOriginY + (W + H) * th * 0.5);
      g.lineTo(this.terrainOriginX - H * tw * 0.5, this.terrainOriginY + H * th * 0.5);
      g.closePath();
      g.stroke();

      this.terrainCanvas = c;
    }

    _initFogCanvas() {
      const W = this.engine.map.width;
      const H = this.engine.map.height;
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      this.fogCanvas = c;
      this.fogCtx = c.getContext('2d');
      this.fogImageData = this.fogCtx.createImageData(W, H);
    }

    _buildMinimapCache() {
      const map = this.engine.map;
      const c = document.createElement('canvas');
      c.width = map.width;
      c.height = map.height;
      const g = c.getContext('2d');
      const img = g.createImageData(map.width, map.height);
      const cols = {
        [T.GRASS]: [92, 122, 56],
        [T.MEADOW]: [110, 140, 66],
        [T.DIRT]: [132, 116, 78],
        [T.ROAD]: [172, 146, 102],
        [T.SAND]: [188, 168, 122],
        [T.WATER]: [34, 92, 122],
        [T.FORD]: [105, 134, 118],
        [T.HILL]: [108, 122, 68],
      };
      for (let i = 0; i < map.tiles.length; i++) {
        const col = cols[map.tiles[i]] || cols[T.GRASS];
        img.data[i * 4] = col[0];
        img.data[i * 4 + 1] = col[1];
        img.data[i * 4 + 2] = col[2];
        img.data[i * 4 + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      this.miniTerrainCanvas = c;
    }

    // -------------------------------------------------------------------------
    // Main Frame Render
    // -------------------------------------------------------------------------
    render() {
      const ctx = this.ctx;
      const eng = this.engine;
      const time = eng.time;

      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      // Background dark mahogany-sepia void outside map
      ctx.fillStyle = '#14100c';
      ctx.fillRect(0, 0, this.viewW, this.viewH);

      // Camera shake offset for cannon explosions!
      if (eng.cameraShake > 0.1) {
        const shX = (Math.random() - 0.5) * eng.cameraShake * 1.4;
        const shY = (Math.random() - 0.5) * eng.cameraShake * 1.4;
        ctx.translate(shX, shY);
      }

      // 1. Blit pre-rendered painterly terrain canvas
      const topCorner = this.worldToScreen(0, 0);
      const scaleRatio = this.zoom / this.terrainScale;
      ctx.drawImage(
        this.terrainCanvas,
        topCorner.x - this.terrainOriginX * scaleRatio,
        topCorner.y - this.terrainOriginY * scaleRatio,
        this.terrainCanvas.width * scaleRatio,
        this.terrainCanvas.height * scaleRatio
      );

      // 2. Animated water shimmer glints on visible river tiles
      this._renderWaterShimmer(ctx, time);

      // 3. Scorch craters & Trade Post Sockets & Command Pulses (flat ground layer)
      this._renderGroundOverlays(ctx, time);

      // 4. Depth-sorted world entities (resources, treasures, stagecoach, buildings, units)
      this._renderSortedEntities(ctx, time);

      // 5. Projectiles & Airborne Particles (black-powder smoke, fire, debris, sparks)
      this._renderProjectiles(ctx);
      this._renderParticles(ctx);

      // 6. Soft Isometric Fog of War overlay!
      this._renderFogOverlay(ctx);

      // 7. Floating Combat / Resource / XP Texts (rendered crisp above fog edge)
      this._renderFloatingTexts(ctx);

      // 8. Building Placement Ghost Preview
      if (this.buildGhost) {
        this._renderBuildGhost(ctx, this.buildGhost);
      }

      // 9. Selection Marquee Box
      if (this.selectionBox) {
        const sb = this.selectionBox;
        const x = Math.min(sb.x1, sb.x2);
        const y = Math.min(sb.y1, sb.y2);
        const w = Math.abs(sb.x2 - sb.x1);
        const h = Math.abs(sb.y2 - sb.y1);
        ctx.fillStyle = 'rgba(242, 206, 98, 0.14)';
        ctx.strokeStyle = '#f5d26b';
        ctx.lineWidth = 1.5;
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x + 0.5, y + 0.5, w, h);
      }

      ctx.restore();

      // 10. Minimap Render
      if (this.mctx) this.renderMinimap();
    }

    _renderWaterShimmer(ctx, time) {
      const map = this.engine.map;
      ctx.fillStyle = 'rgba(190, 232, 248, 0.24)';
      // Sample visible viewport region
      const c1 = this.screenToWorld(0, 0);
      const c2 = this.screenToWorld(this.viewW, 0);
      const c3 = this.screenToWorld(this.viewW, this.viewH);
      const c4 = this.screenToWorld(0, this.viewH);
      const minX = Math.max(0, Math.floor(Math.min(c1.x, c2.x, c3.x, c4.x)) - 2);
      const maxX = Math.min(map.width - 1, Math.ceil(Math.max(c1.x, c2.x, c3.x, c4.x)) + 2);
      const minY = Math.max(0, Math.floor(Math.min(c1.y, c2.y, c3.y, c4.y)) - 2);
      const maxY = Math.min(map.height - 1, Math.ceil(Math.max(c1.y, c2.y, c3.y, c4.y)) + 2);

      for (let y = minY; y <= maxY; y += 2) {
        for (let x = minX; x <= maxX; x += 2) {
          const tile = map.tiles[y * map.width + x];
          if (tile !== T.WATER && tile !== T.FORD) continue;
          const wave = Math.sin(time * 2.4 + x * 0.9 + y * 0.7);
          if (wave < 0.25) continue;
          const p = this.worldToScreen(x + 0.5, y + 0.5);
          const len = (8 + wave * 6) * this.zoom;
          ctx.fillRect(p.x - len * 0.5, p.y, len, 1.8 * this.zoom);
        }
      }
    }

    _renderGroundOverlays(ctx, time) {
      const eng = this.engine;

      // Cannon craters
      for (const cr of eng.craters) {
        const p = this.worldToScreen(cr.x, cr.y);
        const alpha = Math.min(0.62, cr.life / 8);
        ctx.fillStyle = `rgba(34, 26, 20, ${alpha})`;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, cr.r * 24 * this.zoom, cr.r * 12 * this.zoom, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Free Trade Post Sockets (golden glowing colonial wheel mark)
      for (const sock of eng.map.tradeSockets) {
        if (sock.buildingId) continue;
        if (!eng.isPointExplored(sock.x, sock.y)) continue;
        const p = this.worldToScreen(sock.x, sock.y);
        const pulse = 0.7 + Math.sin(time * 3.2) * 0.25;
        ctx.save();
        ctx.strokeStyle = `rgba(246, 208, 96, ${pulse})`;
        ctx.fillStyle = 'rgba(130, 96, 46, 0.35)';
        ctx.lineWidth = 2 * this.zoom;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, 34 * this.zoom, 17 * this.zoom, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffe594';
        ctx.font = `bold ${Math.max(10, Math.round(11 * this.zoom))}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.fillText('Фактория (200 дер.)', p.x, p.y + 4 * this.zoom);
        ctx.restore();
      }

      // Selected building rally point lines
      for (const b of eng.buildings) {
        if (b.selected && b.owner === 0 && NS.BUILDINGS[b.type].trains) {
          const p1 = this.worldToScreen(b.x, b.y);
          const p2 = this.worldToScreen(b.rallyX, b.rallyY);
          ctx.save();
          ctx.strokeStyle = 'rgba(248, 218, 108, 0.75)';
          ctx.setLineDash([6, 4]);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
          // Rally flag
          ctx.setLineDash([]);
          ctx.strokeStyle = '#f8da6c';
          ctx.beginPath();
          ctx.moveTo(p2.x, p2.y);
          ctx.lineTo(p2.x, p2.y - 18 * this.zoom);
          ctx.stroke();
          ctx.fillStyle = eng.players[0].civ.color;
          ctx.beginPath();
          ctx.moveTo(p2.x, p2.y - 18 * this.zoom);
          ctx.lineTo(p2.x + 12 * this.zoom, p2.y - 14 * this.zoom);
          ctx.lineTo(p2.x, p2.y - 10 * this.zoom);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // Command click pulses
      for (const cp of eng.commandPulses) {
        const prog = 1 - cp.life / cp.maxLife;
        const p = this.worldToScreen(cp.x, cp.y);
        ctx.save();
        ctx.strokeStyle = cp.color;
        ctx.globalAlpha = 1 - prog;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, (8 + prog * 26) * this.zoom, (4 + prog * 13) * this.zoom, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // -------------------------------------------------------------------------
    // Depth-Sorted Entities
    // -------------------------------------------------------------------------
    _renderSortedEntities(ctx, time) {
      const eng = this.engine;
      const list = [];
      const pad = 110;

      const onScreen = (p) => p.x > -pad && p.x < this.viewW + pad && p.y > -pad && p.y < this.viewH + pad;

      // Resources
      for (const r of eng.map.resources) {
        if (!eng.isPointExplored(r.x, r.y)) continue;
        if (r.kind === 'bison' && !eng.isPointVisible(r.x, r.y)) continue;
        const p = this.worldToScreen(r.x, r.y);
        if (!onScreen(p)) continue;
        list.push({ depth: r.x + r.y, kind: 'res', data: r, p });
      }

      // Treasures
      for (const tr of eng.map.treasures) {
        if (tr.claimed || !eng.isPointExplored(tr.x, tr.y)) continue;
        const p = this.worldToScreen(tr.x, tr.y);
        if (!onScreen(p)) continue;
        list.push({ depth: tr.x + tr.y, kind: 'treasure', data: tr, p });
      }

      // Stagecoach
      if (eng.isPointVisible(eng.stagecoach.x, eng.stagecoach.y)) {
        const p = this.worldToScreen(eng.stagecoach.x, eng.stagecoach.y);
        if (onScreen(p)) {
          list.push({ depth: eng.stagecoach.x + eng.stagecoach.y + 0.1, kind: 'stagecoach', data: eng.stagecoach, p });
        }
      }

      // Buildings
      for (const b of eng.buildings) {
        if (b.owner !== 0 && !eng.isPointExplored(b.x, b.y)) continue;
        const p = this.worldToScreen(b.x, b.y);
        if (!onScreen(p)) continue;
        list.push({ depth: b.x + b.y, kind: 'building', data: b, p });
      }

      // Units
      for (const u of eng.units) {
        if (u.owner !== 0 && !eng.isPointVisible(u.x, u.y)) continue;
        const p = this.worldToScreen(u.x, u.y);
        if (!onScreen(p)) continue;
        list.push({ depth: u.x + u.y + 0.05, kind: 'unit', data: u, p });
      }

      list.sort((a, b) => a.depth - b.depth);

      for (const item of list) {
        if (item.kind === 'res') this._drawResource(ctx, item.data, item.p, time);
        else if (item.kind === 'treasure') this._drawTreasure(ctx, item.data, item.p, time);
        else if (item.kind === 'stagecoach') this._drawStagecoach(ctx, item.data, item.p);
        else if (item.kind === 'building') this._drawBuilding(ctx, item.data, item.p, time);
        else if (item.kind === 'unit') this._drawUnit(ctx, item.data, item.p, time);
      }
    }

    // -------------------------------------------------------------------------
    // Resource Drawing (Trees, Silver Mines, Bison, Berries, Shipping Crates)
    // -------------------------------------------------------------------------
    _drawResource(ctx, r, p, time) {
      const z = this.zoom;
      ctx.save();
      ctx.translate(p.x, p.y);

      if (r.kind === 'tree') {
        const sway = Math.sin(time * 1.4 + r.seed) * 1.8 * z;
        // Shadow
        ctx.fillStyle = 'rgba(18, 24, 12, 0.30)';
        ctx.beginPath();
        ctx.ellipse(6 * z, 3 * z, 15 * z, 7.5 * z, 0, 0, Math.PI * 2);
        ctx.fill();
        // Trunk
        ctx.fillStyle = '#5c3c24';
        ctx.fillRect(-2.5 * z, -14 * z, 5 * z, 15 * z);

        if (r.variant === 0 || r.variant === 1) {
          // Colonial Pine (3 layered conifer tiers)
          const greens = ['#264d26', '#33622d', '#427536'];
          for (let tier = 0; tier < 3; tier++) {
            const ty = (-12 - tier * 10) * z;
            const w = (16 - tier * 3.8) * z;
            const h = (14 - tier * 1.5) * z;
            ctx.fillStyle = greens[tier];
            ctx.beginPath();
            ctx.moveTo(sway * (tier + 1) * 0.35, ty - h);
            ctx.lineTo(w, ty);
            ctx.lineTo(-w, ty);
            ctx.closePath();
            ctx.fill();
          }
        } else {
          // Lush New England Oak (distinct overlapping foliage puffs + sunlit crown)
          ctx.fillStyle = '#315726';
          ctx.beginPath();
          ctx.arc(-6.5 * z + sway * 0.35, -20 * z, 10.5 * z, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(6.5 * z + sway * 0.35, -19.5 * z, 9.8 * z, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#4a752f';
          ctx.beginPath();
          ctx.arc(sway * 0.45, -26.5 * z, 11.2 * z, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#73993d';
          ctx.beginPath();
          ctx.arc(-2.5 * z + sway * 0.5, -29.5 * z, 6.2 * z, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (r.kind === 'mine') {
        // Silver / Gold Ore Mine
        ctx.fillStyle = 'rgba(20, 18, 14, 0.34)';
        ctx.beginPath();
        ctx.ellipse(4 * z, 4 * z, 30 * z, 15 * z, 0, 0, Math.PI * 2);
        ctx.fill();

        // Layered rocky outcrop
        const rocks = [
          { x: -12, y: 0, rx: 14, ry: 12, c: '#6e7175' },
          { x: 10, y: 2, rx: 13, ry: 10, c: '#5c5f64' },
          { x: 0, y: -6, rx: 15, ry: 14, c: '#7d8186' },
        ];
        for (const rk of rocks) {
          ctx.fillStyle = rk.c;
          ctx.beginPath();
          ctx.moveTo((rk.x - rk.rx) * z, (rk.y + 4) * z);
          ctx.lineTo((rk.x - rk.rx * 0.5) * z, (rk.y - rk.ry) * z);
          ctx.lineTo((rk.x + rk.rx * 0.4) * z, (rk.y - rk.ry * 0.85) * z);
          ctx.lineTo((rk.x + rk.rx) * z, (rk.y + 4) * z);
          ctx.closePath();
          ctx.fill();
        }
        // Gleaming silver & gold ore veins
        const glint = 0.75 + Math.sin(time * 3.5 + r.seed) * 0.25;
        ctx.fillStyle = `rgba(246, 214, 98, ${glint})`;
        ctx.fillRect(-7 * z, -12 * z, 5 * z, 4 * z);
        ctx.fillRect(5 * z, -8 * z, 6 * z, 3.5 * z);
        ctx.fillStyle = `rgba(235, 242, 250, ${glint})`;
        ctx.fillRect(-1 * z, -5 * z, 5 * z, 3.5 * z);
      } else if (r.kind === 'berries') {
        ctx.fillStyle = 'rgba(20, 24, 12, 0.26)';
        ctx.beginPath();
        ctx.ellipse(2 * z, 2 * z, 15 * z, 8 * z, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#33652d';
        ctx.beginPath();
        ctx.arc(-6 * z, -5 * z, 7.5 * z, 0, Math.PI * 2);
        ctx.arc(5 * z, -4 * z, 7 * z, 0, Math.PI * 2);
        ctx.arc(0, -9 * z, 7.5 * z, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d4323c';
        [[-7, -7], [-2, -11], [4, -6], [1, -4], [7, -8], [-4, -3]].forEach(([bx, by]) => {
          ctx.beginPath();
          ctx.arc(bx * z, by * z, 1.8 * z, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (r.kind === 'bison') {
        const dir = r.vx >= 0 ? 1 : -1;
        ctx.fillStyle = 'rgba(18, 22, 12, 0.28)';
        ctx.beginPath();
        ctx.ellipse(0, 2 * z, 10 * z, 5 * z, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.scale(dir, 1);
        // Legs
        ctx.fillStyle = '#3c2516';
        ctx.fillRect(-6 * z, -3 * z, 2.2 * z, 6 * z);
        ctx.fillRect(3 * z, -3 * z, 2.2 * z, 6 * z);
        // Shaggy body & shoulder hump
        ctx.fillStyle = '#5a3822';
        ctx.beginPath();
        ctx.ellipse(-1 * z, -7 * z, 8.5 * z, 5.5 * z, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#422716';
        ctx.beginPath();
        ctx.arc(5 * z, -9 * z, 5.2 * z, 0, Math.PI * 2);
        ctx.fill();
        // Horns
        ctx.strokeStyle = '#dfd5c0';
        ctx.lineWidth = 1.4 * z;
        ctx.beginPath();
        ctx.moveTo(7 * z, -12 * z);
        ctx.lineTo(10 * z, -15 * z);
        ctx.stroke();
      } else if (r.kind === 'crate') {
        // Signature AoE3 Shipping Crates!
        const bandCol = r.resType === 'food' ? '#d9534f' : r.resType === 'wood' ? '#6d9c44' : '#f2c341';
        ctx.fillStyle = 'rgba(16, 14, 10, 0.35)';
        ctx.beginPath();
        ctx.ellipse(2 * z, 3 * z, 14 * z, 7 * z, 0, 0, Math.PI * 2);
        ctx.fill();
        // Two stacked crates
        this._drawIsoBox(ctx, -4 * z, 0, 9 * z, 9 * z, 9 * z, '#b98b52', '#946b3b', '#d2a66d');
        this._drawIsoBox(ctx, 5 * z, 2 * z, 8 * z, 8 * z, 7 * z, '#b98b52', '#946b3b', '#d2a66d');
        // Colored resource banner dot
        ctx.fillStyle = bandCol;
        ctx.beginPath();
        ctx.arc(-4 * z, -12 * z, 4 * z, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#24190e';
        ctx.lineWidth = 1 * z;
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawTreasure(ctx, tr, p, time) {
      const z = this.zoom;
      const bob = Math.sin(time * 3.4) * 2.5 * z;
      ctx.save();
      ctx.translate(p.x, p.y);
      // Golden ground glow
      ctx.strokeStyle = 'rgba(250, 214, 92, 0.8)';
      ctx.fillStyle = 'rgba(250, 214, 92, 0.18)';
      ctx.lineWidth = 1.8 * z;
      ctx.beginPath();
      ctx.ellipse(0, 0, 16 * z, 8 * z, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Ornate treasure chest
      this._drawIsoBox(ctx, 0, 1 * z, 11 * z, 8 * z, 8 * z, '#8c5324', '#693b16', '#c78c38');
      ctx.fillStyle = '#ffe374';
      ctx.fillRect(-1.5 * z, -7 * z, 3 * z, 3.5 * z);

      // Floating star icon badge
      ctx.font = `${Math.max(12, Math.round(14 * z))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(tr.icon, 0, -18 * z + bob);
      ctx.restore();
    }

    _drawStagecoach(ctx, sc, p) {
      const z = this.zoom;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = 'rgba(18, 14, 10, 0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 3 * z, 22 * z, 10 * z, 0, 0, Math.PI * 2);
      ctx.fill();
      // Coach body
      this._drawIsoBox(ctx, 0, -2 * z, 15 * z, 10 * z, 12 * z, '#9e3824', '#722616', '#e6d8b8');
      // Wheels
      ctx.strokeStyle = '#3d2814';
      ctx.lineWidth = 2 * z;
      ctx.beginPath();
      ctx.arc(-8 * z, 2 * z, 4.5 * z, 0, Math.PI * 2);
      ctx.arc(8 * z, 2 * z, 4.5 * z, 0, Math.PI * 2);
      ctx.stroke();
      // Label
      ctx.fillStyle = '#ffe79c';
      ctx.font = `bold ${Math.max(9, Math.round(10 * z))}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText('Дилижанс', 0, -22 * z);
      ctx.restore();
    }

    // -------------------------------------------------------------------------
    // Multi-Part Colonial Isometric Buildings
    // -------------------------------------------------------------------------
    _drawBuilding(ctx, b, p, time) {
      const z = this.zoom;
      const def = NS.BUILDINGS[b.type];
      const pObj = this.engine.players[b.owner];
      const teamColor = pObj ? pObj.civ.color : '#888';
      const accent = pObj ? pObj.civ.accent : '#e0c060';

      ctx.save();
      ctx.translate(p.x, p.y);

      const s = b.size * 22 * z;

      // Selection ring
      if (b.selected) {
        ctx.strokeStyle = b.owner === 0 ? '#f6d86b' : '#e74c3c';
        ctx.lineWidth = 2.4 * z;
        ctx.beginPath();
        ctx.ellipse(0, 2 * z, s * 1.15, s * 0.58, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Ground stone foundation shadow
      ctx.fillStyle = 'rgba(20, 16, 12, 0.34)';
      ctx.beginPath();
      ctx.ellipse(4 * z, 5 * z, s * 1.08, s * 0.54, 0, 0, Math.PI * 2);
      ctx.fill();

      // Scale height by build progress for rising construction feel!
      const buildH = b.built ? 1.0 : 0.25 + b.buildProgress * 0.75;
      const flash = b.hitFlash > 0.1;
      const wallL = flash ? '#fff0e0' : '#d8cab0';
      const wallR = flash ? '#f5dfc8' : '#b2a184';
      const roof = flash ? '#ffd4b8' : (b.type === 'barracks' || b.type === 'foundry' ? '#7a3b2e' : '#8f4634');

      if (b.type === 'town_center') {
        // Grand Georgian Colonial Town Center!
        const age = pObj ? pObj.age : 1;
        // Cobblestone courtyard diamond
        this._drawIsoDiamond(ctx, 0, 2 * z, s * 1.12, s * 0.56, '#968a74', '#6d6250');
        // Main hall
        this._drawIsoBox(ctx, 0, -1 * z, s * 0.76, s * 0.54, 34 * z * buildH, wallL, wallR, '#584438');
        // Gable roof
        this._drawPitchedRoof(ctx, 0, (-1 - 34 * buildH) * z, s * 0.80, s * 0.58, 18 * z * buildH, age >= 3 ? '#3b4f6e' : roof);
        if (b.built) {
          // Cupola / Bell Tower
          this._drawIsoBox(ctx, 0, -48 * z, 11 * z, 11 * z, 14 * z, '#e8ddc6', '#c2b396', '#d8b454');
          // Warm windows
          ctx.fillStyle = '#ffe292';
          ctx.fillRect(-16 * z, -20 * z, 5 * z, 7 * z);
          ctx.fillRect(-6 * z, -20 * z, 5 * z, 7 * z);
          ctx.fillRect(10 * z, -18 * z, 5 * z, 7 * z);
          // Waving empire flag!
          this._drawFlag(ctx, 0, -64 * z, teamColor, accent, time, z * 1.25);
        }
      } else if (b.type === 'house') {
        this._drawIsoBox(ctx, 0, 0, s * 0.72, s * 0.58, 20 * z * buildH, wallL, wallR, '#6e4e35');
        this._drawPitchedRoof(ctx, 0, -20 * z * buildH, s * 0.78, s * 0.62, 13 * z * buildH, teamColor);
        if (b.built) {
          ctx.fillStyle = '#ffe18a';
          ctx.fillRect(-7 * z, -12 * z, 4.5 * z, 5.5 * z);
          ctx.fillRect(5 * z, -11 * z, 4.5 * z, 5.5 * z);
        }
      } else if (b.type === 'mill') {
        // Wheat field ring
        this._drawIsoDiamond(ctx, 0, 2 * z, s * 1.15, s * 0.58, '#c8a64e', '#997c32');
        // Tapered stone windmill tower
        const h = 38 * z * buildH;
        ctx.fillStyle = wallL;
        ctx.beginPath();
        ctx.moveTo(-13 * z, 0);
        ctx.lineTo(-8 * z, -h);
        ctx.lineTo(8 * z, -h);
        ctx.lineTo(13 * z, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#703d2c';
        ctx.beginPath();
        ctx.arc(0, -h, 9 * z, Math.PI, 0);
        ctx.fill();
        if (b.built) {
          // Rotating 4-blade windmill sails!
          ctx.save();
          ctx.translate(0, -h + 4 * z);
          ctx.rotate(b.windmillAngle);
          for (let k = 0; k < 4; k++) {
            ctx.rotate(Math.PI * 0.5);
            ctx.strokeStyle = '#4a2e16';
            ctx.lineWidth = 2.2 * z;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(0, -22 * z);
            ctx.stroke();
            ctx.fillStyle = 'rgba(246, 238, 214, 0.9)';
            ctx.fillRect(1 * z, -21 * z, 5.5 * z, 15 * z);
          }
          ctx.restore();
        }
      } else if (b.type === 'market') {
        this._drawIsoDiamond(ctx, 0, 2 * z, s * 1.0, s * 0.5, '#a8926e', '#7a6748');
        this._drawIsoBox(ctx, -6 * z, -2 * z, 16 * z, 12 * z, 16 * z * buildH, '#c4a878', '#9e8458', teamColor);
        this._drawIsoBox(ctx, 11 * z, 3 * z, 13 * z, 10 * z, 13 * z * buildH, '#d9c49e', '#b59e74', '#e8d8b0');
        if (b.built) this._drawFlag(ctx, -6 * z, -22 * z, teamColor, accent, time, z * 0.85);
      } else if (b.type === 'barracks') {
        this._drawIsoDiamond(ctx, 0, 2 * z, s * 1.08, s * 0.54, '#9e8c6a', '#6e5e44');
        this._drawIsoBox(ctx, 0, 0, s * 0.82, s * 0.56, 25 * z * buildH, '#b86852', '#8f4d3b', '#523a2c');
        this._drawPitchedRoof(ctx, 0, -25 * z * buildH, s * 0.86, s * 0.60, 14 * z * buildH, '#4a3c35');
        if (b.built) {
          this._drawFlag(ctx, 12 * z, -38 * z, teamColor, accent, time, z);
          // Archway door
          ctx.fillStyle = '#2c1e16';
          ctx.fillRect(-5 * z, -12 * z, 9 * z, 12 * z);
        }
      } else if (b.type === 'stable') {
        this._drawIsoDiamond(ctx, 0, 2 * z, s * 1.08, s * 0.54, '#a68b5a', '#6e5834');
        this._drawIsoBox(ctx, -4 * z, -1 * z, s * 0.72, s * 0.54, 22 * z * buildH, '#9c6e42', '#75502e', '#593c20');
        this._drawPitchedRoof(ctx, -4 * z, -23 * z * buildH, s * 0.76, s * 0.58, 13 * z * buildH, '#6b3828');
        if (b.built) this._drawFlag(ctx, 8 * z, -35 * z, teamColor, accent, time, z * 0.9);
      } else if (b.type === 'foundry') {
        this._drawIsoDiamond(ctx, 0, 2 * z, s * 1.08, s * 0.54, '#7a7268', '#4f4942');
        this._drawIsoBox(ctx, 0, 0, s * 0.78, s * 0.58, 26 * z * buildH, '#8a5244', '#693c31', '#423834');
        // Twin brick chimneys
        this._drawIsoBox(ctx, -12 * z, -24 * z * buildH, 6 * z, 6 * z, 16 * z * buildH, '#7d4638', '#5e3227', '#2e2926');
        this._drawIsoBox(ctx, 8 * z, -24 * z * buildH, 6 * z, 6 * z, 16 * z * buildH, '#7d4638', '#5e3227', '#2e2926');
        if (b.built) {
          // Glowing furnace doorway!
          ctx.fillStyle = '#ff922e';
          ctx.fillRect(-5 * z, -11 * z, 10 * z, 11 * z);
          this._drawFlag(ctx, 0, -40 * z, teamColor, accent, time, z);
        }
      } else if (b.type === 'outpost') {
        this._drawIsoBox(ctx, 0, 0, 16 * z, 16 * z, 40 * z * buildH, '#9b7b56', '#785e3f', '#5c462d');
        this._drawIsoBox(ctx, 0, -38 * z * buildH, 20 * z, 20 * z, 9 * z * buildH, '#806241', '#614930', '#4f3b26');
        if (b.built) this._drawFlag(ctx, 0, -52 * z, teamColor, accent, time, z * 0.95);
      } else if (b.type === 'fort') {
        // Vauban Star Fort!
        this._drawIsoDiamond(ctx, 0, 2 * z, s * 1.2, s * 0.62, '#8b857b', '#524e47');
        this._drawIsoBox(ctx, 0, 0, s * 0.9, s * 0.9, 26 * z, '#b3aca0', '#878074', '#9e978b');
        // Corner bastions
        [[-24, 0], [24, 0], [0, -14], [0, 12]].forEach(([bx, by]) => {
          this._drawIsoBox(ctx, bx * z, by * z, 13 * z, 13 * z, 22 * z, '#a8a196', '#7d776d', '#948e84');
        });
        this._drawFlag(ctx, 0, -38 * z, teamColor, accent, time, z * 1.4);
      } else if (b.type === 'trading_post') {
        this._drawIsoDiamond(ctx, 0, 2 * z, s * 1.0, s * 0.52, '#a38962', '#6b573b');
        this._drawIsoBox(ctx, 0, 0, s * 0.72, s * 0.56, 22 * z * buildH, '#a87d4e', '#825f3a', '#634324');
        this._drawPitchedRoof(ctx, 0, -22 * z * buildH, s * 0.78, s * 0.62, 12 * z * buildH, teamColor);
        if (b.built) {
          this._drawFlag(ctx, 10 * z, -36 * z, teamColor, accent, time, z * 0.95);
          const modeIcons = { xp: '★ XP', food: '🌾', wood: '🪵', coin: '🪙' };
          ctx.fillStyle = '#ffe588';
          ctx.font = `bold ${Math.max(10, Math.round(11 * z))}px Georgia, serif`;
          ctx.textAlign = 'center';
          ctx.fillText(modeIcons[b.tradeMode || 'xp'], 0, -40 * z);
        }
      }

      // Scaffolding poles if under construction
      if (!b.built) {
        ctx.strokeStyle = '#c49d62';
        ctx.lineWidth = 1.6 * z;
        ctx.beginPath();
        ctx.moveTo(-s * 0.65, 2 * z); ctx.lineTo(-s * 0.65, -28 * z);
        ctx.moveTo(s * 0.65, 2 * z); ctx.lineTo(s * 0.65, -28 * z);
        ctx.moveTo(-s * 0.65, -14 * z); ctx.lineTo(s * 0.65, -14 * z);
        ctx.stroke();
      }

      // Health bar (shown if selected, damaged, or under construction)
      if (b.selected || b.hp < b.maxHp || !b.built) {
        const bw = Math.max(38, s * 1.25);
        const by = -58 * z;
        this._drawBar(ctx, -bw * 0.5, by, bw, 5 * z, b.hp / b.maxHp, b.owner === 0 ? '#55d46e' : '#e04f47');
        if (!b.built) {
          this._drawBar(ctx, -bw * 0.5, by + 6.5 * z, bw, 3.5 * z, b.buildProgress, '#f4c94e');
        }
      }

      // Training progress bar on selected friendly production building
      if (b.owner === 0 && b.built && b.trainQueue.length > 0) {
        const q = b.trainQueue[0];
        const bw = Math.max(34, s * 1.0);
        this._drawBar(ctx, -bw * 0.5, 14 * z, bw, 4 * z, q.progress / Math.max(0.1, q.duration), '#58b4f5');
      }

      ctx.restore();
    }

    // -------------------------------------------------------------------------
    // Expressive Colonial Units
    // -------------------------------------------------------------------------
    _drawUnit(ctx, u, p, time) {
      const z = this.zoom;
      const pObj = u.owner >= 0 ? this.engine.players[u.owner] : null;
      const teamColor = u.owner === -1 ? '#6e523a' : (pObj ? pObj.civ.color : '#888');
      const accent = pObj ? pObj.civ.accent : '#d8c070';
      const bob = u.state === 'idle' || u.incapacitated ? 0 : Math.abs(Math.sin(u.animPhase)) * 2.6 * z;
      const flip = Math.cos(u.facing) < 0 ? -1 : 1;

      ctx.save();
      ctx.translate(p.x, p.y);

      // Selection ellipse
      if (u.selected) {
        ctx.strokeStyle = u.owner === 0 ? '#f6d86b' : '#e74c3c';
        ctx.lineWidth = 2 * z;
        ctx.beginPath();
        ctx.ellipse(0, 1 * z, (u.radius * 32) * z, (u.radius * 16) * z, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Hero Explorer golden aura ring
      if (u.type === 'explorer') {
        ctx.strokeStyle = u.incapacitated ? 'rgba(235, 90, 75, 0.85)' : 'rgba(248, 212, 92, 0.72)';
        ctx.lineWidth = 1.6 * z;
        ctx.beginPath();
        ctx.ellipse(0, 1 * z, 15 * z, 7.5 * z, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Ground shadow
      ctx.fillStyle = 'rgba(15, 18, 10, 0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 2 * z, (u.radius * 26) * z, (u.radius * 13) * z, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.scale(flip, 1);

      const flash = u.hitFlash > 0.15;

      if (u.type === 'falconet') {
        // Iconic AoE3 Bronze Field Cannon + Artillery Crewman!
        // Trail carriage
        ctx.strokeStyle = '#5c3c20';
        ctx.lineWidth = 3.5 * z;
        ctx.beginPath();
        ctx.moveTo(-14 * z, -2 * z);
        ctx.lineTo(6 * z, -11 * z);
        ctx.stroke();
        // Bronze cannon barrel
        ctx.fillStyle = flash ? '#fff' : '#b88c38';
        ctx.save();
        ctx.translate(2 * z, -12 * z);
        ctx.rotate(-0.14);
        ctx.fillRect(-9 * z, -3.5 * z, 22 * z, 6.2 * z);
        ctx.fillStyle = '#805d1e';
        ctx.fillRect(10 * z, -4.2 * z, 3.5 * z, 7.6 * z);
        ctx.restore();
        // Big spoked wooden wheel
        ctx.strokeStyle = '#4a2e16';
        ctx.lineWidth = 2.4 * z;
        ctx.beginPath();
        ctx.arc(2 * z, -6 * z, 8 * z, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1.2 * z;
        for (let sp = 0; sp < 4; sp++) {
          const ang = sp * Math.PI * 0.25 + u.animPhase * 0.5;
          ctx.beginPath();
          ctx.moveTo(2 * z - Math.cos(ang) * 7.5 * z, -6 * z - Math.sin(ang) * 7.5 * z);
          ctx.lineTo(2 * z + Math.cos(ang) * 7.5 * z, -6 * z + Math.sin(ang) * 7.5 * z);
          ctx.stroke();
        }
        // Crewman beside gun
        ctx.fillStyle = teamColor;
        ctx.fillRect(-13 * z, -17 * z - bob * 0.5, 6 * z, 10 * z);
        ctx.fillStyle = '#f0c8a0';
        ctx.beginPath();
        ctx.arc(-10 * z, -20 * z - bob * 0.5, 3 * z, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#202228';
        ctx.fillRect(-13 * z, -24 * z - bob * 0.5, 6 * z, 2.5 * z);
      } else if (u.type === 'hussar') {
        // Galloping Cavalry Horse + Plumed Hussar Rider!
        const legSwing = Math.sin(u.animPhase * 1.4) * 4 * z;
        // Horse legs
        ctx.strokeStyle = '#4a2c18';
        ctx.lineWidth = 2.3 * z;
        ctx.beginPath();
        ctx.moveTo(-6 * z, -7 * z); ctx.lineTo(-8 * z + legSwing, 2 * z);
        ctx.moveTo(6 * z, -7 * z); ctx.lineTo(8 * z - legSwing, 2 * z);
        ctx.stroke();
        // Horse torso & arched neck
        ctx.fillStyle = flash ? '#fff' : '#784826';
        ctx.beginPath();
        ctx.ellipse(0, -11 * z - bob, 11 * z, 5.5 * z, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(7 * z, -12 * z - bob);
        ctx.lineTo(13 * z, -21 * z - bob);
        ctx.lineTo(16 * z, -18 * z - bob);
        ctx.lineTo(10 * z, -9 * z - bob);
        ctx.closePath();
        ctx.fill();
        // Rider torso in team dolman
        ctx.fillStyle = flash ? '#fff' : teamColor;
        ctx.fillRect(-3.5 * z, -25 * z - bob, 7.5 * z, 11 * z);
        // Gold braiding
        ctx.fillStyle = accent;
        ctx.fillRect(-2 * z, -23 * z - bob, 4.5 * z, 2 * z);
        // Head & Plumed Shako
        ctx.fillStyle = '#f2caa2';
        ctx.beginPath();
        ctx.arc(0.5 * z, -28 * z - bob, 3.3 * z, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1f2026';
        ctx.fillRect(-2.5 * z, -35 * z - bob, 6 * z, 5.5 * z);
        ctx.fillStyle = '#f7e49e';
        ctx.fillRect(0, -39 * z - bob, 2 * z, 4.5 * z);
        // Gleaming cavalry saber
        ctx.strokeStyle = '#e5eef5';
        ctx.lineWidth = 1.9 * z;
        ctx.beginPath();
        ctx.moveTo(4 * z, -21 * z - bob);
        ctx.lineTo(15 * z, -30 * z - bob);
        ctx.stroke();
      } else if (u.type === 'guardian_wolf') {
        ctx.fillStyle = flash ? '#fff' : '#635c54';
        ctx.beginPath();
        ctx.ellipse(0, -6 * z - bob, 8.5 * z, 4 * z, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(8 * z, -8 * z - bob, 3.6 * z, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3b3630';
        ctx.fillRect(-6 * z, -4 * z, 2 * z, 5 * z);
        ctx.fillRect(4 * z, -4 * z, 2 * z, 5 * z);
      } else if (u.incapacitated) {
        // Kneeling downed Explorer
        ctx.fillStyle = teamColor;
        ctx.fillRect(-5 * z, -10 * z, 10 * z, 7 * z);
        ctx.fillStyle = '#f0c8a0';
        ctx.beginPath();
        ctx.arc(2 * z, -13 * z, 3.3 * z, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#25211d';
        ctx.fillRect(-3 * z, -17 * z, 9 * z, 2.5 * z);
      } else {
        // Humanoid Infantry / Settler / Explorer
        const stride = u.state === 'idle' ? 0 : Math.sin(u.animPhase * 1.2) * 3 * z;
        // Legs
        ctx.strokeStyle = u.type === 'settler' ? '#4f3b28' : '#eae4d4';
        ctx.lineWidth = 2.4 * z;
        ctx.beginPath();
        ctx.moveTo(-2 * z, -8 * z); ctx.lineTo(-2 * z - stride, 1 * z);
        ctx.moveTo(2 * z, -8 * z); ctx.lineTo(2 * z + stride, 1 * z);
        ctx.stroke();

        // Coat / Torso
        const coatCol = flash
          ? '#ffffff'
          : u.type === 'settler'
          ? '#b89f74'
          : u.type === 'skirmisher'
          ? '#2f5938'
          : u.type === 'minuteman'
          ? '#8a744e'
          : teamColor;
        ctx.fillStyle = coatCol;
        ctx.fillRect(-4 * z, -19 * z - bob, 8 * z, 11.5 * z);

        // Team sash / white cross-belt
        if (u.type === 'musketeer' || u.type === 'minuteman') {
          ctx.strokeStyle = '#f2efe6';
          ctx.lineWidth = 1.4 * z;
          ctx.beginPath();
          ctx.moveTo(-3.5 * z, -18.5 * z - bob);
          ctx.lineTo(3.5 * z, -9 * z - bob);
          ctx.stroke();
        } else if (u.type === 'settler') {
          // Team bandana / apron accent
          ctx.fillStyle = teamColor;
          ctx.fillRect(-4 * z, -13 * z - bob, 8 * z, 3 * z);
        } else if (u.type === 'explorer') {
          // Flowing cape!
          ctx.fillStyle = accent;
          ctx.fillRect(-5.5 * z, -18 * z - bob, 3 * z, 12 * z);
        }

        // Head
        ctx.fillStyle = '#f2caa2';
        ctx.beginPath();
        ctx.arc(0, -22.5 * z - bob, 3.4 * z, 0, Math.PI * 2);
        ctx.fill();

        // Hat / Helmet by unit role
        if (u.type === 'musketeer') {
          ctx.fillStyle = '#1b1d24';
          ctx.fillRect(-3.6 * z, -30 * z - bob, 7.2 * z, 5.5 * z);
          ctx.fillStyle = accent;
          ctx.fillRect(-1 * z, -33 * z - bob, 2 * z, 3.5 * z);
        } else if (u.type === 'pikeman') {
          ctx.fillStyle = '#adb8c2';
          ctx.beginPath();
          ctx.arc(0, -24.5 * z - bob, 4.4 * z, Math.PI, 0);
          ctx.fill();
        } else if (u.type === 'explorer' || u.type === 'minuteman' || u.type === 'guardian_outlaw') {
          // Classic colonial tricorne hat
          ctx.fillStyle = '#201b18';
          ctx.beginPath();
          ctx.moveTo(-6 * z, -24.5 * z - bob);
          ctx.lineTo(0, -29.5 * z - bob);
          ctx.lineTo(6 * z, -24.5 * z - bob);
          ctx.closePath();
          ctx.fill();
        } else if (u.type === 'skirmisher') {
          ctx.fillStyle = '#1e3a24';
          ctx.fillRect(-4 * z, -27 * z - bob, 8 * z, 3 * z);
          ctx.fillStyle = teamColor;
          ctx.fillRect(-1 * z, -31 * z - bob, 2 * z, 4 * z);
        } else {
          // Settler colonial straw/felt hat
          ctx.fillStyle = '#755634';
          ctx.fillRect(-5.5 * z, -25.5 * z - bob, 11 * z, 2.2 * z);
          ctx.fillRect(-3.2 * z, -28 * z - bob, 6.4 * z, 3 * z);
        }

        // Weapon
        if (u.type === 'pikeman') {
          ctx.strokeStyle = '#754e28';
          ctx.lineWidth = 1.6 * z;
          ctx.beginPath();
          ctx.moveTo(2 * z, -4 * z - bob);
          ctx.lineTo(13 * z, -36 * z - bob);
          ctx.stroke();
          ctx.fillStyle = '#dce6ef';
          ctx.beginPath();
          ctx.moveTo(13 * z, -36 * z - bob);
          ctx.lineTo(15.5 * z, -41 * z - bob);
          ctx.lineTo(11 * z, -39 * z - bob);
          ctx.closePath();
          ctx.fill();
        } else if (u.type === 'musketeer' || u.type === 'skirmisher' || u.type === 'explorer' || u.type === 'minuteman' || u.type === 'guardian_outlaw') {
          ctx.strokeStyle = '#4e331c';
          ctx.lineWidth = 2 * z;
          ctx.beginPath();
          ctx.moveTo(0, -14 * z - bob);
          ctx.lineTo(14 * z, -17 * z - bob);
          ctx.stroke();
          ctx.strokeStyle = '#cfd8e0';
          ctx.lineWidth = 1.4 * z;
          ctx.beginPath();
          ctx.moveTo(11 * z, -16.5 * z - bob);
          ctx.lineTo(18 * z, -18 * z - bob);
          ctx.stroke();
        } else if (u.type === 'settler') {
          // Working axe / tool swing
          const swing = (u.state === 'gather' || u.state === 'build') ? Math.sin(u.animPhase) * 0.7 : 0;
          ctx.save();
          ctx.translate(3 * z, -14 * z - bob);
          ctx.rotate(swing);
          ctx.strokeStyle = '#634224';
          ctx.lineWidth = 1.8 * z;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(7 * z, -7 * z);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Muzzle flash burst!
      if (u.muzzleFlash > 0) {
        ctx.fillStyle = 'rgba(255, 224, 110, 0.92)';
        ctx.beginPath();
        ctx.arc(17 * z, -16 * z, (u.type === 'falconet' ? 10 : 5) * z, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore(); // undo flip

      // Health bar (always shown if selected or damaged or incapacitated)
      if (u.selected || u.hp < u.maxHp || u.incapacitated) {
        const bw = (u.type === 'falconet' || u.type === 'hussar' ? 28 : 22) * z;
        const by = (u.type === 'hussar' ? -43 : -35) * z;
        if (u.incapacitated) {
          this._drawBar(ctx, -bw * 0.5, by, bw, 4 * z, u.reviveProgress, '#ffe066');
        } else {
          const barCol = u.owner === 0 ? '#55d46e' : u.owner === -1 ? '#e89d3c' : '#e04f47';
          this._drawBar(ctx, -bw * 0.5, by, bw, 3.6 * z, u.hp / u.maxHp, barCol);
        }
      }

      ctx.restore();
    }

    // -------------------------------------------------------------------------
    // Projectiles, Particles, Fog of War, Floating Text, Build Ghost
    // -------------------------------------------------------------------------
    _renderProjectiles(ctx) {
      const z = this.zoom;
      for (const pr of this.engine.projectiles) {
        const p = this.worldToScreen(pr.x, pr.y, pr.z);
        if (pr.kind === 'cannon') {
          // Ground shadow under flying iron cannonball
          const g = this.worldToScreen(pr.x, pr.y, 0);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
          ctx.beginPath();
          ctx.ellipse(g.x, g.y, 4 * z, 2 * z, 0, 0, Math.PI * 2);
          ctx.fill();
          // Iron ball
          ctx.fillStyle = '#222428';
          ctx.beginPath();
          ctx.arc(p.x, p.y, 4.2 * z, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffb84d';
          ctx.beginPath();
          ctx.arc(p.x - 1 * z, p.y - 1 * z, 1.5 * z, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Musket / Crackshot glowing black-powder tracer!
          const prevT = Math.max(0, pr.t - 0.25);
          const tx = pr.startX + (pr.targetX - pr.startX) * prevT;
          const ty = pr.startY + (pr.targetY - pr.startY) * prevT;
          const p0 = this.worldToScreen(tx, ty, pr.z);
          ctx.strokeStyle = pr.kind === 'crackshot' ? '#fff08a' : 'rgba(255, 232, 165, 0.9)';
          ctx.lineWidth = (pr.kind === 'crackshot' ? 3.2 : 1.7) * z;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
      }
    }

    _renderParticles(ctx) {
      const z = this.zoom;
      for (const pt of this.engine.particles) {
        const p = this.worldToScreen(pt.x, pt.y, pt.z);
        const ratio = Math.max(0, pt.life / pt.maxLife);
        ctx.save();
        ctx.globalAlpha = ratio;
        if (pt.kind === 'smoke') {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, pt.size * (1.5 - ratio * 0.5) * z, 0, Math.PI * 2);
          ctx.fill();
        } else if (pt.kind === 'fire') {
          ctx.fillStyle = ratio > 0.5 ? '#ffe070' : '#ff6b1a';
          ctx.beginPath();
          ctx.arc(p.x, p.y, pt.size * ratio * z, 0, Math.PI * 2);
          ctx.fill();
        } else if (pt.kind === 'debris') {
          ctx.fillStyle = pt.color;
          ctx.fillRect(p.x - pt.size * 0.5 * z, p.y - pt.size * 0.5 * z, pt.size * z, pt.size * 0.7 * z);
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, pt.size * z, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    _renderFogOverlay(ctx) {
      const eng = this.engine;
      const W = eng.map.width;
      const H = eng.map.height;
      const data = this.fogImageData.data;
      const fog = eng.fog;

      for (let i = 0; i < fog.length; i++) {
        const v = fog[i];
        const o = i * 4;
        if (v === 2) {
          data[o + 3] = 0;
        } else if (v === 1) {
          // Warm explored shroud
          data[o] = 16; data[o + 1] = 14; data[o + 2] = 11; data[o + 3] = 118;
        } else {
          // Deep sepia cartographer's unexplored shroud
          data[o] = 18; data[o + 1] = 15; data[o + 2] = 11; data[o + 3] = 232;
        }
      }
      this.fogCtx.putImageData(this.fogImageData, 0, 0);

      // Transform fog canvas directly into exact isometric diamond!
      const p0 = this.worldToScreen(0, 0);
      const px = this.worldToScreen(W, 0);
      const py = this.worldToScreen(0, H);

      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.transform(
        (px.x - p0.x) / W,
        (px.y - p0.y) / W,
        (py.x - p0.x) / H,
        (py.y - p0.y) / H,
        p0.x,
        p0.y
      );
      ctx.drawImage(this.fogCanvas, 0, 0);
      ctx.restore();
    }

    _renderFloatingTexts(ctx) {
      const z = this.zoom;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = `bold ${Math.max(11, Math.round(13 * z))}px Georgia, serif`;
      for (const ft of this.engine.floatingTexts) {
        const p = this.worldToScreen(ft.x, ft.y, ft.z);
        ctx.globalAlpha = Math.min(1, ft.life / (ft.maxLife * 0.4));
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillText(ft.text, p.x + 1, p.y + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, p.x, p.y);
      }
      ctx.restore();
    }

    _renderBuildGhost(ctx, ghost) {
      const def = NS.BUILDINGS[ghost.type];
      if (!def) return;
      const gx = ghost.snapX !== undefined ? ghost.snapX : ghost.wx;
      const gy = ghost.snapY !== undefined ? ghost.snapY : ghost.wy;
      const p = this.worldToScreen(gx, gy);
      const s = def.size * 22 * this.zoom;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = ghost.valid ? 'rgba(92, 224, 128, 0.34)' : 'rgba(235, 76, 66, 0.38)';
      ctx.strokeStyle = ghost.valid ? '#6bf092' : '#ff5e54';
      ctx.lineWidth = 2.2;
      this._drawIsoDiamond(ctx, 0, 0, s * 1.08, s * 0.54, ctx.fillStyle, ctx.strokeStyle);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${def.icon} ${def.name}`, 0, -14 * this.zoom);
      ctx.restore();
    }

    // -------------------------------------------------------------------------
    // Isometric Drawing Primitives
    // -------------------------------------------------------------------------
    _drawIsoDiamond(ctx, cx, cy, rx, ry, fill, stroke) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - ry);
      ctx.lineTo(cx + rx, cy);
      ctx.lineTo(cx, cy + ry);
      ctx.lineTo(cx - rx, cy);
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.2; ctx.stroke(); }
    }

    _drawIsoBox(ctx, cx, cy, w, d, h, colLeft, colRight, colTop) {
      const hw = w * 0.65;
      const hd = d * 0.35;
      // Left wall
      ctx.fillStyle = colLeft;
      ctx.beginPath();
      ctx.moveTo(cx - hw, cy);
      ctx.lineTo(cx, cy + hd);
      ctx.lineTo(cx, cy + hd - h);
      ctx.lineTo(cx - hw, cy - h);
      ctx.closePath();
      ctx.fill();
      // Right wall
      ctx.fillStyle = colRight;
      ctx.beginPath();
      ctx.moveTo(cx, cy + hd);
      ctx.lineTo(cx + hw, cy);
      ctx.lineTo(cx + hw, cy - h);
      ctx.lineTo(cx, cy + hd - h);
      ctx.closePath();
      ctx.fill();
      // Top roof
      ctx.fillStyle = colTop;
      ctx.beginPath();
      ctx.moveTo(cx, cy - hd - h);
      ctx.lineTo(cx + hw, cy - h);
      ctx.lineTo(cx, cy + hd - h);
      ctx.lineTo(cx - hw, cy - h);
      ctx.closePath();
      ctx.fill();
    }

    _drawPitchedRoof(ctx, cx, cy, w, d, peakH, color) {
      const hw = w * 0.68;
      const hd = d * 0.38;
      // Left lit slope
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(cx - hw, cy);
      ctx.lineTo(cx, cy + hd);
      ctx.lineTo(cx, cy - peakH);
      ctx.closePath();
      ctx.fill();
      // Right shaded slope
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.moveTo(cx, cy + hd);
      ctx.lineTo(cx + hw, cy);
      ctx.lineTo(cx, cy - peakH);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.72;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    _drawFlag(ctx, x, y, bg, stripe, time, scale) {
      const wave = Math.sin(time * 5.2 + x * 0.1) * 2.2 * scale;
      ctx.strokeStyle = '#3b2b1a';
      ctx.lineWidth = 1.6 * scale;
      ctx.beginPath();
      ctx.moveTo(x, y + 12 * scale);
      ctx.lineTo(x, y - 8 * scale);
      ctx.stroke();

      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(x, y - 8 * scale);
      ctx.lineTo(x + 13 * scale, y - 5 * scale + wave);
      ctx.lineTo(x + 13 * scale, y + 2 * scale + wave);
      ctx.lineTo(x, y);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = stripe;
      ctx.fillRect(x + 2 * scale, y - 5 * scale + wave * 0.4, 8 * scale, 2 * scale);
    }

    _drawBar(ctx, x, y, w, h, ratio, color) {
      const r = Math.max(0, Math.min(1, ratio));
      ctx.fillStyle = 'rgba(10, 8, 6, 0.8)';
      ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w * r, h);
    }

    // -------------------------------------------------------------------------
    // Interactive Isometric-Oriented Minimap
    // -------------------------------------------------------------------------
    renderMinimap() {
      const mctx = this.mctx;
      const mc = this.minimapCanvas;
      const eng = this.engine;
      const mw = mc.width;
      const mh = mc.height;
      const W = eng.map.width;
      const H = eng.map.height;

      mctx.clearRect(0, 0, mw, mh);
      mctx.fillStyle = '#14100b';
      mctx.fillRect(0, 0, mw, mh);

      // Isometric diamond mapping helper (map world (x,y) -> minimap (mx, my))
      const toMini = (wx, wy) => ({
        x: mw * 0.5 + ((wx - wy) / (W + H)) * mw * 0.94,
        y: mh * 0.04 + ((wx + wy) / (W + H)) * mh * 0.92,
      });

      // Draw rotated terrain diamond
      mctx.save();
      const p0 = toMini(0, 0);
      const px = toMini(W, 0);
      const py = toMini(0, H);
      mctx.transform(
        (px.x - p0.x) / W,
        (px.y - p0.y) / W,
        (py.x - p0.x) / H,
        (py.y - p0.y) / H,
        p0.x,
        p0.y
      );
      mctx.drawImage(this.miniTerrainCanvas, 0, 0);
      mctx.drawImage(this.fogCanvas, 0, 0);
      mctx.restore();

      // Treasures & Trade Sockets
      for (const s of eng.map.tradeSockets) {
        if (!eng.isPointExplored(s.x, s.y)) continue;
        const pt = toMini(s.x, s.y);
        mctx.fillStyle = '#f8d262';
        mctx.fillRect(pt.x - 2, pt.y - 2, 4, 4);
      }
      for (const tr of eng.map.treasures) {
        if (tr.claimed || !eng.isPointExplored(tr.x, tr.y)) continue;
        const pt = toMini(tr.x, tr.y);
        mctx.fillStyle = '#ffe67a';
        mctx.beginPath();
        mctx.arc(pt.x, pt.y, 2.3, 0, Math.PI * 2);
        mctx.fill();
      }

      // Mines
      for (const r of eng.map.resources) {
        if (r.kind !== 'mine' || !eng.isPointExplored(r.x, r.y)) continue;
        const pt = toMini(r.x, r.y);
        mctx.fillStyle = '#d4d8e0';
        mctx.fillRect(pt.x - 1.5, pt.y - 1.5, 3, 3);
      }

      // Buildings
      for (const b of eng.buildings) {
        if (b.owner !== 0 && !eng.isPointExplored(b.x, b.y)) continue;
        const pt = toMini(b.x, b.y);
        mctx.fillStyle = eng.players[b.owner].civ.color;
        const sz = b.type === 'town_center' ? 5.5 : 3.5;
        mctx.fillRect(pt.x - sz * 0.5, pt.y - sz * 0.5, sz, sz);
      }

      // Units
      for (const u of eng.units) {
        if (u.owner !== 0 && !eng.isPointVisible(u.x, u.y)) continue;
        const pt = toMini(u.x, u.y);
        mctx.fillStyle = u.owner === -1 ? '#e89838' : (u.type === 'explorer' && u.owner === 0 ? '#ffe975' : eng.players[u.owner].civ.color);
        mctx.fillRect(pt.x - 1.4, pt.y - 1.4, 2.8, 2.8);
      }

      // Camera viewport frustum quad
      const c1 = this.screenToWorld(0, 0);
      const c2 = this.screenToWorld(this.viewW, 0);
      const c3 = this.screenToWorld(this.viewW, this.viewH);
      const c4 = this.screenToWorld(0, this.viewH);
      const q = [toMini(c1.x, c1.y), toMini(c2.x, c2.y), toMini(c3.x, c3.y), toMini(c4.x, c4.y)];
      mctx.strokeStyle = '#ffffff';
      mctx.lineWidth = 1.25;
      mctx.beginPath();
      mctx.moveTo(q[0].x, q[0].y);
      mctx.lineTo(q[1].x, q[1].y);
      mctx.lineTo(q[2].x, q[2].y);
      mctx.lineTo(q[3].x, q[3].y);
      mctx.closePath();
      mctx.stroke();
    }

    minimapToWorld(mx, my) {
      const mc = this.minimapCanvas;
      const mw = mc.width;
      const mh = mc.height;
      const W = this.engine.map.width;
      const H = this.engine.map.height;
      const u = ((mx - mw * 0.5) / (mw * 0.94)) * (W + H); // wx - wy
      const v = ((my - mh * 0.04) / (mh * 0.92)) * (W + H); // wx + wy
      return {
        x: Math.max(2, Math.min(W - 2, (u + v) * 0.5)),
        y: Math.max(2, Math.min(H - 2, (v - u) * 0.5)),
      };
    }
  }

  NS.IsometricRenderer = IsometricRenderer;
})(window.AOE3);
