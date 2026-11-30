/* ============================================================================
 * AGE OF EMPIRES III: REMASTERED DEMO — Main Application, Input & Game Loop
 * Smooth isometric camera, marquee selection, context right-click commands,
 * control groups, hotkeys, build placement, and 60fps loop.
 * ============================================================================ */
window.AOE3 = window.AOE3 || {};

(function (NS) {
  'use strict';

  class AoE3App {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      this.minimapCanvas = document.getElementById('minimap-canvas');
      this.engine = null;
      this.ai = null;
      this.renderer = null;
      this.hud = new NS.HUDController(this);

      this.lastMatchOpts = { playerCiv: 'british', aiCiv: 'french', difficulty: 'medium' };
      this.keys = new Set();
      this.controlGroups = {}; // '1'..'5' -> Set of entity IDs
      this.lastGroupTap = { key: null, time: 0 };

      // Pointer & interaction states
      this.isBoxSelecting = false;
      this.isPanning = false;
      this.isMinimapDragging = false;
      this.dragStart = { x: 0, y: 0 };
      this.panLast = { x: 0, y: 0 };
      this.mouseScreen = { x: 0, y: 0 };
      this.lastClickInfo = { time: 0, entityId: null };

      this.buildModeType = null;
      this.attackMoveMode = false;
      this.crackshotMode = false;

      this._lastFrame = 0;
      this._bindEvents();
      this.hud.initTitleScreen((opts) => this.startMatch(opts));

      requestAnimationFrame((ts) => this._loop(ts));
    }

    startMatch(opts) {
      this.lastMatchOpts = opts;
      this.buildModeType = null;
      this.attackMoveMode = false;
      this.crackshotMode = false;
      this.controlGroups = {};

      if (this.renderer && this.renderer.dispose) {
        this.renderer.dispose();
      }
      this.engine = new NS.GameEngine(opts);
      this.ai = new NS.SkirmishAI(this.engine, 1);
      this.renderer = new NS.Renderer3D(this.canvas, this.minimapCanvas, this.engine);

      this.engine.onGameOver = (winner) => this.hud.showGameOver(winner);

      // Select Town Center briefly or Explorer & center nicely on starting colony
      const tc = this.engine.getTownCenter(0);
      if (tc) {
        this.renderer.centerOn(tc.x + 1.5, tc.y - 1.5);
        this.selectSingleEntity(tc);
      }

      const p0 = this.engine.players[0];
      this.engine.notify(`Добро пожаловать в Новый Свет! Соберите ящики у Ратуши и отправьте Исследователя за сокровищами.`, 'gold');
      if (p0.civ.bonuses.manorSettler) {
        this.engine.notify(`Бонус Британии: каждая построенная Усадьба бесплатно создаёт Поселенца!`, 'info');
      }
      this.hud.lastCmdSignature = '';
    }

    // -------------------------------------------------------------------------
    // Selection & Modes
    // -------------------------------------------------------------------------
    clearSelection() {
      if (!this.engine) return;
      for (const u of this.engine.units) u.selected = false;
      for (const b of this.engine.buildings) b.selected = false;
    }

    selectSingleEntity(ent) {
      this.clearSelection();
      if (ent) ent.selected = true;
      this.cancelModes();
      this.hud.lastCmdSignature = '';
    }

    getSelectedUnits() {
      return this.engine ? this.engine.units.filter((u) => u.selected && u.owner === 0) : [];
    }

    getSelectedBuildings() {
      return this.engine ? this.engine.buildings.filter((b) => b.selected && b.owner === 0) : [];
    }

    enterBuildMode(bType) {
      this.buildModeType = bType;
      this.attackMoveMode = false;
      this.crackshotMode = false;
      this.canvas.style.cursor = 'crosshair';
      NS.sound.play('click');
    }

    enterAttackMoveMode() {
      this.attackMoveMode = true;
      this.buildModeType = null;
      this.crackshotMode = false;
      this.canvas.style.cursor = 'crosshair';
      NS.sound.play('click');
    }

    triggerCrackshotMode() {
      const exp = this.getSelectedUnits().find((u) => u.type === 'explorer');
      if (!exp) return;
      if (exp.crackshotTimer > 0) { NS.sound.play('error'); return; }
      this.crackshotMode = true;
      this.buildModeType = null;
      this.attackMoveMode = false;
      this.canvas.style.cursor = 'crosshair';
      this.engine.notify('Выберите цель для «Меткого выстрела» (ЛКМ по врагу или стражу)', 'info');
    }

    cancelModes() {
      this.buildModeType = null;
      this.attackMoveMode = false;
      this.crackshotMode = false;
      if (this.renderer) this.renderer.buildGhost = null;
      this.canvas.style.cursor = 'default';
    }

    // -------------------------------------------------------------------------
    // Entity Picking at Screen Coordinates
    // -------------------------------------------------------------------------
    pickEntityAt(sx, sy) {
      const eng = this.engine;
      const rend = this.renderer;
      const z = rend.zoom;

      // 1. Units (sorted front-to-back)
      let bestU = null;
      let bestDist = 24 * z;
      for (const u of eng.units) {
        if (u.owner !== 0 && !eng.isPointVisible(u.x, u.y)) continue;
        const p = rend.worldToScreen(u.x, u.y);
        const d = Math.hypot(sx - p.x, sy - (p.y - 12 * z));
        if (d < bestDist) { bestDist = d; bestU = u; }
      }
      if (bestU) return { kind: 'unit', entity: bestU };

      // 2. Buildings
      let bestB = null;
      let bestBDist = 999;
      for (const b of eng.buildings) {
        if (b.owner !== 0 && !eng.isPointExplored(b.x, b.y)) continue;
        const p = rend.worldToScreen(b.x, b.y);
        const rad = b.size * 24 * z;
        const d = Math.hypot(sx - p.x, (sy - (p.y - 14 * z)) * 1.4);
        if (d < rad && d < bestBDist) { bestBDist = d; bestB = b; }
      }
      if (bestB) return { kind: 'building', entity: bestB };

      // 3. Treasures
      for (const tr of eng.map.treasures) {
        if (tr.claimed || !eng.isPointExplored(tr.x, tr.y)) continue;
        const p = rend.worldToScreen(tr.x, tr.y);
        if (Math.hypot(sx - p.x, sy - p.y) < 26 * z) return { kind: 'treasure', entity: tr };
      }

      // 4. Resources (Crates, Mines, Bison, Berries, Trees)
      let bestR = null;
      let bestRDist = 26 * z;
      for (const r of eng.map.resources) {
        if (!eng.isPointExplored(r.x, r.y)) continue;
        if (r.kind === 'bison' && !eng.isPointVisible(r.x, r.y)) continue;
        const p = rend.worldToScreen(r.x, r.y);
        const rad = r.kind === 'mine' ? 32 * z : 22 * z;
        const d = Math.hypot(sx - p.x, sy - (p.y - 8 * z));
        if (d < rad && d < bestRDist) { bestRDist = d; bestR = r; }
      }
      if (bestR) return { kind: 'resource', entity: bestR };

      // 5. Free Trade Post Sockets
      for (const sock of eng.map.tradeSockets) {
        if (sock.buildingId || !eng.isPointExplored(sock.x, sock.y)) continue;
        const p = rend.worldToScreen(sock.x, sock.y);
        if (Math.hypot(sx - p.x, (sy - p.y) * 1.6) < 38 * z) return { kind: 'socket', entity: sock };
      }

      return null;
    }

    // -------------------------------------------------------------------------
    // Input Binding
    // -------------------------------------------------------------------------
    _bindEvents() {
      window.addEventListener('resize', () => {
        if (this.renderer) this.renderer.resize();
      });

      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

      this.canvas.addEventListener('mousedown', (e) => {
        if (!this.engine || !this.renderer) return;
        NS.sound.init();
        const rect = this.canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;

        if (e.button === 1 || (e.button === 0 && e.altKey)) {
          this.isPanning = true;
          this.panLast = { x: sx, y: sy };
          this.canvas.style.cursor = 'grabbing';
          return;
        }

        if (e.button === 2) {
          // Right click: cancel mode or issue smart context order!
          if (this.buildModeType || this.attackMoveMode || this.crackshotMode) {
            this.cancelModes();
            return;
          }
          this._handleRightClick(sx, sy);
          return;
        }

        if (e.button === 0) {
          // Left click in Build Mode
          if (this.buildModeType) {
            const world = this.renderer.screenToWorld(sx, sy);
            const builders = this.getSelectedUnits();
            const b = this.engine.placeBuildingOrder(this.buildModeType, 0, world.x, world.y, builders);
            if (b && !e.shiftKey) this.cancelModes();
            return;
          }

          // Left click in Crackshot Mode
          if (this.crackshotMode) {
            const exp = this.getSelectedUnits().find((u) => u.type === 'explorer');
            const picked = this.pickEntityAt(sx, sy);
            const tgt = picked && picked.kind === 'unit' && picked.entity.owner !== 0 ? picked.entity : null;
            this.engine.useCrackshot(exp, tgt);
            this.cancelModes();
            return;
          }

          // Left click in Attack-Move Mode
          if (this.attackMoveMode) {
            const world = this.renderer.screenToWorld(sx, sy);
            const sel = this.getSelectedUnits();
            if (sel.length > 0) {
              this.engine.orderMove(sel, world.x, world.y, true);
              NS.sound.play('attack_order');
            }
            this.cancelModes();
            return;
          }

          // Start selection / box marquee
          this.isBoxSelecting = true;
          this.dragStart = { x: sx, y: sy };
          this.renderer.selectionBox = { x1: sx, y1: sy, x2: sx, y2: sy };
        }
      });

      window.addEventListener('mousemove', (e) => {
        if (!this.engine || !this.renderer) return;
        const rect = this.canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        this.mouseScreen = { x: sx, y: sy };

        if (this.isPanning) {
          const dx = sx - this.panLast.x;
          const dy = sy - this.panLast.y;
          this.panLast = { x: sx, y: sy };
          const w0 = this.renderer.screenToWorld(this.renderer.viewW * 0.5, this.renderer.viewH * 0.5);
          const w1 = this.renderer.screenToWorld(this.renderer.viewW * 0.5 - dx, this.renderer.viewH * 0.5 - dy);
          this.renderer.camX += w1.x - w0.x;
          this.renderer.camY += w1.y - w0.y;
          this.renderer.clampCamera();
          return;
        }

        if (this.isBoxSelecting && this.renderer.selectionBox) {
          this.renderer.selectionBox.x2 = sx;
          this.renderer.selectionBox.y2 = sy;
        }

        if (this.buildModeType) {
          const w = this.renderer.screenToWorld(sx, sy);
          const chk = this.engine.canPlaceBuilding(this.buildModeType, 0, w.x, w.y);
          this.renderer.buildGhost = {
            type: this.buildModeType,
            wx: w.x,
            wy: w.y,
            valid: chk.ok,
            snapX: chk.snapX,
            snapY: chk.snapY,
          };
        }
      });

      window.addEventListener('mouseup', (e) => {
        if (!this.engine || !this.renderer) return;
        if (this.isPanning) {
          this.isPanning = false;
          this.canvas.style.cursor = 'default';
          return;
        }
        if (this.isMinimapDragging) {
          this.isMinimapDragging = false;
          return;
        }
        if (this.isBoxSelecting && e.button === 0) {
          this.isBoxSelecting = false;
          const sb = this.renderer.selectionBox;
          this.renderer.selectionBox = null;
          if (!sb) return;
          const dragDist = Math.hypot(sb.x2 - sb.x1, sb.y2 - sb.y1);
          if (dragDist < 8) {
            this._handleLeftClickSelect(sb.x2, sb.y2, e.shiftKey);
          } else {
            this._handleBoxSelect(sb, e.shiftKey);
          }
        }
      });

      // Mouse wheel smooth zoom
      this.canvas.addEventListener('wheel', (e) => {
        if (!this.renderer) return;
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.1 : 0.91;
        this.renderer.zoom = Math.max(this.renderer.minZoom, Math.min(this.renderer.maxZoom, this.renderer.zoom * factor));
      }, { passive: false });

      // Minimap interactive click & drag
      this.minimapCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
      this.minimapCanvas.addEventListener('mousedown', (e) => {
        if (!this.renderer || !this.engine) return;
        const rect = this.minimapCanvas.getBoundingClientRect();
        const mx = (e.clientX - rect.left) * (this.minimapCanvas.width / rect.width);
        const my = (e.clientY - rect.top) * (this.minimapCanvas.height / rect.height);
        const world = this.renderer.minimapToWorld(mx, my);
        if (e.button === 2) {
          const sel = this.getSelectedUnits();
          if (sel.length > 0) {
            this.engine.orderMove(sel, world.x, world.y, true);
            NS.sound.play('attack_order');
          }
        } else {
          this.isMinimapDragging = true;
          this.renderer.centerOn(world.x, world.y);
        }
      });
      this.minimapCanvas.addEventListener('mousemove', (e) => {
        if (!this.isMinimapDragging || !this.renderer) return;
        const rect = this.minimapCanvas.getBoundingClientRect();
        const mx = (e.clientX - rect.left) * (this.minimapCanvas.width / rect.width);
        const my = (e.clientY - rect.top) * (this.minimapCanvas.height / rect.height);
        const world = this.renderer.minimapToWorld(mx, my);
        this.renderer.centerOn(world.x, world.y);
      });

      // Keyboard Controls & Hotkeys
      window.addEventListener('keydown', (e) => {
        if (!this.engine || !this.renderer) return;
        const code = e.code;
        this.keys.add(code);

        if (code === 'Escape') {
          if (this.buildModeType || this.attackMoveMode || this.crackshotMode) {
            this.cancelModes();
          } else {
            this.hud.closeAllModals();
          }
          return;
        }

        // Control Groups 1-5
        if (/^Digit[1-5]$/.test(code)) {
          const num = code.slice(-1);
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const ids = new Set([
              ...this.getSelectedUnits().map((u) => u.id),
              ...this.getSelectedBuildings().map((b) => b.id),
            ]);
            if (ids.size > 0) {
              this.controlGroups[num] = ids;
              NS.sound.play('click');
            }
          } else if (this.controlGroups[num]) {
            const ids = this.controlGroups[num];
            this.clearSelection();
            let first = null;
            for (const u of this.engine.units) {
              if (ids.has(u.id)) { u.selected = true; if (!first) first = u; }
            }
            for (const b of this.engine.buildings) {
              if (ids.has(b.id)) { b.selected = true; if (!first) first = b; }
            }
            this.hud.lastCmdSignature = '';
            const now = performance.now();
            if (first && this.lastGroupTap.key === num && now - this.lastGroupTap.time < 350) {
              this.renderer.centerOn(first.x, first.y);
            }
            this.lastGroupTap = { key: num, time: now };
          }
          return;
        }

        // Global RTS Hotkeys
        if (code === 'KeyH') { this.hud.toggleHomeCity(); return; }
        if (code === 'Period') { this.hud.selectNextIdleSettler(); return; }
        if (code === 'Space') {
          e.preventDefault();
          const tc = this.engine.getTownCenter(0);
          if (tc) { this.renderer.centerOn(tc.x, tc.y); this.selectSingleEntity(tc); }
          return;
        }

        // Context-sensitive Command Hotkeys (only when no modal is open)
        if (this.hud.hcOpen || this.hud.ageModalOpen || this.hud.helpOpen) return;
        this._handleContextHotkey(code);
      });

      window.addEventListener('keyup', (e) => {
        this.keys.delete(e.code);
      });
    }

    _handleContextHotkey(code) {
      const selUnits = this.getSelectedUnits();
      const selBlds = this.getSelectedBuildings();
      const eng = this.engine;

      if (selUnits.length > 0) {
        const hasSettler = selUnits.some((u) => u.type === 'settler');
        const hasExplorer = selUnits.some((u) => u.type === 'explorer');
        if (code === 'KeyC' && hasExplorer) { this.triggerCrackshotMode(); return; }
        if (code === 'KeyA' && !hasSettler) { this.enterAttackMoveMode(); return; }
        if (code === 'KeyS' && !hasSettler) { eng.orderStop(selUnits); NS.sound.play('click'); return; }
        if (hasSettler) {
          const map = {
            KeyQ: 'house', KeyW: 'mill', KeyE: 'market', KeyR: 'trading_post',
            KeyA: 'barracks', KeyS: 'stable', KeyD: 'foundry', KeyF: 'outpost',
          };
          if (map[code]) { this.enterBuildMode(map[code]); return; }
        }
        if (hasExplorer && !hasSettler) {
          if (code === 'KeyR') { this.enterBuildMode('trading_post'); return; }
          if (code === 'KeyT') { this.enterBuildMode('town_center'); return; }
        }
      } else if (selBlds.length === 1 && selBlds[0].built) {
        const b = selBlds[0];
        if (b.type === 'town_center') {
          if (code === 'KeyQ') eng.queueUnit(b, 'settler');
          if (code === 'KeyA') this.hud.openAgeModal();
          if (code === 'KeyM') eng.callMinutemen(0);
          if (code === 'KeyR') eng.ransomExplorer(0);
        } else if (b.type === 'barracks') {
          if (code === 'KeyQ') eng.queueUnit(b, 'pikeman');
          if (code === 'KeyW') eng.queueUnit(b, 'musketeer');
          if (code === 'KeyE') eng.queueUnit(b, 'skirmisher');
        } else if (b.type === 'stable') {
          if (code === 'KeyQ') eng.queueUnit(b, 'hussar');
        } else if (b.type === 'foundry') {
          if (code === 'KeyQ') eng.queueUnit(b, 'falconet');
        } else if (b.type === 'fort') {
          if (code === 'KeyQ') eng.queueUnit(b, 'musketeer');
          if (code === 'KeyW') eng.queueUnit(b, 'hussar');
          if (code === 'KeyE') eng.queueUnit(b, 'falconet');
        }
        this.hud.lastCmdSignature = '';
      } else if (code === 'KeyE') {
        this.hud.selectExplorer();
      }
    }

    _handleLeftClickSelect(sx, sy, additive) {
      const picked = this.pickEntityAt(sx, sy);
      if (!additive) this.clearSelection();

      if (picked && (picked.kind === 'unit' || picked.kind === 'building')) {
        const ent = picked.entity;
        const now = performance.now();
        // Double-click selects all visible friendly units of same type!
        if (
          picked.kind === 'unit' &&
          ent.owner === 0 &&
          this.lastClickInfo.entityId === ent.id &&
          now - this.lastClickInfo.time < 360
        ) {
          for (const u of this.engine.units) {
            if (u.owner === 0 && u.type === ent.type) {
              const p = this.renderer.worldToScreen(u.x, u.y);
              if (p.x >= 0 && p.x <= this.renderer.viewW && p.y >= 0 && p.y <= this.renderer.viewH) {
                u.selected = true;
              }
            }
          }
        } else {
          ent.selected = true;
        }
        this.lastClickInfo = { time: now, entityId: ent.id };
        NS.sound.play('click', 0.65);
      }
      this.hud.lastCmdSignature = '';
    }

    _handleBoxSelect(sb, additive) {
      const xMin = Math.min(sb.x1, sb.x2);
      const xMax = Math.max(sb.x1, sb.x2);
      const yMin = Math.min(sb.y1, sb.y2);
      const yMax = Math.max(sb.y1, sb.y2);

      if (!additive) this.clearSelection();
      const hits = [];
      for (const u of this.engine.units) {
        if (u.owner !== 0 || u.incapacitated) continue;
        const p = this.renderer.worldToScreen(u.x, u.y);
        if (p.x >= xMin && p.x <= xMax && p.y >= yMin && p.y <= yMax) {
          hits.push(u);
        }
      }
      // Classic RTS UX: if both military & settlers are boxed, prioritize military unless only settlers boxed
      const mil = hits.filter((u) => u.type !== 'settler');
      const finalSel = mil.length > 0 ? mil : hits;
      for (const u of finalSel) u.selected = true;
      if (finalSel.length > 0) NS.sound.play('click', 0.65);
      this.hud.lastCmdSignature = '';
    }

    _handleRightClick(sx, sy) {
      const eng = this.engine;
      const selUnits = this.getSelectedUnits();
      const selBlds = this.getSelectedBuildings();
      const world = this.renderer.screenToWorld(sx, sy);

      // Set rally point for selected production buildings
      if (selUnits.length === 0 && selBlds.length > 0) {
        for (const b of selBlds) {
          if (NS.BUILDINGS[b.type].trains) {
            b.rallyX = world.x;
            b.rallyY = world.y;
          }
        }
        eng.spawnCommandPulse(world.x, world.y, '#f8da6c');
        NS.sound.play('order');
        return;
      }

      if (selUnits.length === 0) return;

      const picked = this.pickEntityAt(sx, sy);

      // 1. Enemy unit or building -> Attack!
      if (picked && (picked.kind === 'unit' || picked.kind === 'building') && picked.entity.owner !== 0) {
        eng.orderAttack(selUnits, picked.entity);
        NS.sound.play('attack_order');
        return;
      }

      // 2. Friendly unfinished or damaged building -> Build / Repair!
      if (picked && picked.kind === 'building' && picked.entity.owner === 0) {
        const b = picked.entity;
        const settlers = selUnits.filter((u) => u.type === 'settler');
        if ((!b.built || b.hp < b.maxHp) && settlers.length > 0) {
          settlers.forEach((s) => eng.orderBuild(s, b));
          eng.spawnCommandPulse(b.x, b.y, '#58d68d');
          NS.sound.play('order');
          return;
        }
        // Friendly completed Mill -> Gather infinite food!
        if (b.built && b.type === 'mill' && settlers.length > 0) {
          eng.orderWorkMill(settlers, b);
          NS.sound.play('order');
          return;
        }
      }

      // 3. Frontier Treasure -> Explorer claims, military escorts!
      if (picked && picked.kind === 'treasure') {
        const exp = selUnits.find((u) => u.type === 'explorer');
        const others = selUnits.filter((u) => u.type !== 'explorer');
        if (exp) {
          eng.orderClaimTreasure(exp, picked.entity);
        } else {
          eng.notify('Сокровища может забирать только Исследователь! (Клавиша E)', 'warn');
        }
        if (others.length > 0) eng.orderMove(others, picked.entity.x, picked.entity.y, true);
        NS.sound.play('order');
        return;
      }

      // 4. Resource node (Tree / Mine / Bison / Berries / Crates) -> Settlers gather!
      if (picked && picked.kind === 'resource') {
        const settlers = selUnits.filter((u) => u.type === 'settler');
        const others = selUnits.filter((u) => u.type !== 'settler');
        if (settlers.length > 0) eng.orderGather(settlers, picked.entity);
        if (others.length > 0) eng.orderMove(others, picked.entity.x, picked.entity.y, false);
        NS.sound.play('order');
        return;
      }

      // 5. Free Trade Post Socket -> Explorer or Settler builds Trading Post automatically!
      if (picked && picked.kind === 'socket') {
        const builders = selUnits.filter((u) => u.type === 'settler' || u.type === 'explorer');
        if (builders.length > 0) {
          eng.placeBuildingOrder('trading_post', 0, picked.entity.x, picked.entity.y, builders);
          return;
        }
      }

      // 6. Default: Move to ground position!
      eng.orderMove(selUnits, world.x, world.y, false);
      NS.sound.play('order');
    }

    // -------------------------------------------------------------------------
    // Camera Keyboard Panning & Main 60 FPS Loop
    // -------------------------------------------------------------------------
    _updateCamera(dt) {
      if (!this.renderer || this.hud.hcOpen || this.hud.ageModalOpen || this.hud.helpOpen) return;
      // Smooth 3D camera orbit with Z / X keys
      if (this.keys.has('KeyZ')) this.renderer.rotateCamera(1.55 * dt);
      if (this.keys.has('KeyX')) this.renderer.rotateCamera(-1.55 * dt);

      const panSpeed = (22 / this.renderer.zoom) * dt;
      let sx = 0, sy = 0;
      if (this.keys.has('ArrowLeft') || this.keys.has('KeyJ')) sx -= 1;
      if (this.keys.has('ArrowRight') || this.keys.has('KeyL')) sx += 1;
      if (this.keys.has('ArrowUp') || this.keys.has('KeyI')) sy -= 1;
      if (this.keys.has('ArrowDown') || this.keys.has('KeyK')) sy += 1;

      const hasSel = this.getSelectedUnits().length > 0 || this.getSelectedBuildings().length > 0;
      if (!hasSel) {
        if (this.keys.has('KeyA')) sx -= 1;
        if (this.keys.has('KeyD')) sx += 1;
        if (this.keys.has('KeyW')) sy -= 1;
        if (this.keys.has('KeyS')) sy += 1;
      }

      if (sx !== 0 || sy !== 0) {
        // Align screen pan cleanly with current 3D camera yaw angle!
        const yaw = this.renderer.camYaw || Math.PI * 0.25;
        const fwdX = Math.cos(yaw);
        const fwdY = -Math.sin(yaw);
        const rightX = Math.sin(yaw);
        const rightY = Math.cos(yaw);
        this.renderer.camX += (rightX * sx - fwdX * sy) * panSpeed;
        this.renderer.camY += (rightY * sx - fwdY * sy) * panSpeed;
        this.renderer.clampCamera();
      }
    }

    _loop(ts) {
      const dt = this._lastFrame ? Math.min(0.05, (ts - this._lastFrame) / 1000) : 0.016;
      this._lastFrame = ts;

      if (this.engine && this.renderer) {
        this._updateCamera(dt);
        this.engine.update(dt);
        if (this.ai) this.ai.update(dt);
        this.renderer.render();
        this.hud.update();
      }

      requestAnimationFrame((t) => this._loop(t));
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    NS.app = new AoE3App();
  });
})(window.AOE3);
