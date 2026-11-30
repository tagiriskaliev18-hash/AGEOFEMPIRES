/* ============================================================================
 * AGE OF EMPIRES III: REMASTERED DEMO — Core RTS Simulation Engine
 * A* river-crossing pathing, instant AoE3 gathering, gunpowder & artillery
 * combat, Explorer/Treasures, Trade Stagecoach, Home City Shipments, Fog of War
 * ============================================================================ */
window.AOE3 = window.AOE3 || {};

(function (NS) {
  'use strict';

  const T = NS.TERRAIN;

  class GameEngine {
    constructor(options = {}) {
      this.playerCivId = options.playerCiv || 'british';
      this.aiCivId = options.aiCiv || (this.playerCivId === 'french' ? 'british' : 'french');
      this.difficultyId = options.difficulty || 'medium';
      this.seed = options.seed || Math.floor(Math.random() * 900000 + 100000);

      this.time = 0;
      this.paused = false;
      this.speed = 1.0;
      this.gameOver = false;
      this.winner = null; // 0 = player, 1 = AI

      this.nextId = 1;
      this.units = [];
      this.buildings = [];
      this.projectiles = [];
      this.particles = [];
      this.floatingTexts = [];
      this.craters = [];
      this.commandPulses = [];
      this.notifications = [];
      this.cameraShake = 0;

      // Map generation
      this.map = NS.generateMap(this.seed);
      this.fog = new Uint8Array(this.map.width * this.map.height); // 0 hidden, 1 explored, 2 visible
      this._fogTimer = 0;

      // Players (0 = Human, 1 = AI)
      this.players = [
        this._createPlayer(0, this.playerCivId, false),
        this._createPlayer(1, this.aiCivId, true),
      ];

      // Trade Route Stagecoach
      this.stagecoach = {
        segIdx: 0,
        t: 0,
        dir: 1,
        x: this.map.tradeRoute[0].x,
        y: this.map.tradeRoute[0].y,
        angle: 0,
        visitedThisPass: new Set(),
      };

      // Callbacks for UI / renderer hooks
      this.onNotify = null;
      this.onGameOver = null;

      // Spawn starting bases, crates, explorers, settlers, and treasure guardians
      this._setupInitialEntities();
      this.updateFog();
    }

    _createPlayer(id, civId, isAI) {
      const civ = NS.CIVS[civId] || NS.CIVS.british;
      return {
        id,
        civId: civ.id,
        civ,
        isAI,
        age: 1,
        ageUp: null, // { targetAge, politician, progress, duration }
        res: {
          food: civ.startRes.food,
          wood: civ.startRes.wood,
          coin: civ.startRes.coin,
        },
        xp: 0,
        xpNext: NS.xpNeededForShipment(0),
        shipmentsEarned: 0,
        shipmentsAvailable: 0,
        sentCards: new Set(),
        shipmentQueue: [], // { card, timer, total }
        upgrades: new Set(),
        trickle: { food: 0, wood: 0, coin: 0, xp: 0.6 },
        modifiers: {
          foodGather: 1.0,
          woodGather: 1.0,
          coinGather: 1.0,
          globalGather: civ.bonuses.gatherMult || 1.0,
          infantryStat: 1.0,
          cavalryStat: 1.0,
          artilleryStat: 1.0,
        },
        minutemenCd: 0,
        popUsed: 0,
        popCap: 10,
        lastAttackAlert: -99,
        stats: {
          foodGathered: 0,
          woodGathered: 0,
          coinGathered: 0,
          unitsTrained: 0,
          unitsLost: 0,
          enemiesKilled: 0,
          buildingsBuilt: 0,
          shipmentsSent: 0,
          treasuresClaimed: 0,
        },
      };
    }

    _setupInitialEntities() {
      const bases = [this.map.p0Base, this.map.p1Base];
      for (let pid = 0; pid < 2; pid++) {
        const b = bases[pid];
        const dirX = pid === 0 ? 1 : -1;
        const dirY = pid === 0 ? -1 : 1;

        // Town Center
        const tc = this.spawnBuilding('town_center', pid, b.x, b.y, true);
        tc.rallyX = b.x + dirX * 4.2;
        tc.rallyY = b.y + dirY * 4.2;

        // Explorer
        this.spawnUnit('explorer', pid, b.x + dirX * 3.4, b.y + dirY * 1.6);

        // 6 Starting Settlers
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2 + 0.4;
          this.spawnUnit('settler', pid, b.x + Math.cos(ang) * 3.2, b.y + Math.sin(ang) * 3.2);
        }

        // Authentic AoE3 starting crates next to TC!
        this.spawnCrate(b.x + dirX * 2.8, b.y - dirY * 2.6, 'food', 100);
        this.spawnCrate(b.x + dirX * 1.4, b.y - dirY * 3.4, 'wood', 100);
      }

      // Spawn Treasure Guardians (team = -1 neutral hostile)
      for (const tr of this.map.treasures) {
        tr.guardianIds = [];
        tr.guardianTypes.forEach((gType, idx) => {
          const ang = (idx / Math.max(1, tr.guardianTypes.length)) * Math.PI * 2 + 0.7;
          const g = this.spawnUnit(gType, -1, tr.x + Math.cos(ang) * 1.7, tr.y + Math.sin(ang) * 1.7);
          if (g) {
            g.homeX = tr.x;
            g.homeY = tr.y;
            g.treasureId = tr.id;
            tr.guardianIds.push(g.id);
          }
        });
      }

      this.recalcPop(0);
      this.recalcPop(1);
    }

    // -------------------------------------------------------------------------
    // Entity Spawning & Stats Helpers
    // -------------------------------------------------------------------------
    getUnitMaxHp(type, owner) {
      const def = NS.UNITS[type];
      let hp = def.hp;
      if (owner >= 0) {
        const p = this.players[owner];
        if (type === 'musketeer') hp *= p.civ.bonuses.musketeerMult || 1;
        if (type === 'hussar') hp *= p.civ.bonuses.hussarMult || 1;
        if (type === 'pikeman') hp *= p.civ.bonuses.pikemanMult || 1;
        if (type === 'explorer') hp *= p.civ.bonuses.explorerMult || 1;
        if (type === 'settler') hp *= p.civ.bonuses.settlerCombatMult || 1;
        if (def.tags.includes('infantry') && !def.isHero) hp *= p.modifiers.infantryStat;
        if (def.tags.includes('cavalry')) hp *= p.modifiers.cavalryStat;
        if (def.tags.includes('artillery')) hp *= p.modifiers.artilleryStat;
      }
      return Math.round(hp);
    }

    getUnitAttack(type, owner, isMelee) {
      const def = NS.UNITS[type];
      let atk = isMelee ? (def.meleeAttack || def.attack) : def.attack;
      if (owner >= 0) {
        const p = this.players[owner];
        if (type === 'musketeer') atk *= p.civ.bonuses.musketeerMult || 1;
        if (type === 'hussar') atk *= p.civ.bonuses.hussarMult || 1;
        if (type === 'pikeman') atk *= p.civ.bonuses.pikemanMult || 1;
        if (type === 'explorer') atk *= p.civ.bonuses.explorerMult || 1;
        if (type === 'settler') atk *= p.civ.bonuses.settlerCombatMult || 1;
        if (def.tags.includes('infantry') && !def.isHero) atk *= p.modifiers.infantryStat;
        if (def.tags.includes('cavalry')) atk *= p.modifiers.cavalryStat;
        if (def.tags.includes('artillery')) atk *= p.modifiers.artilleryStat;
      }
      return atk;
    }

    spawnUnit(type, owner, x, y) {
      const def = NS.UNITS[type];
      if (!def) return null;
      const pos = this.findNearestWalkable(x, y, 5);
      const maxHp = this.getUnitMaxHp(type, owner);
      const u = {
        id: 'u_' + this.nextId++,
        entityKind: 'unit',
        type,
        owner,
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        facing: owner === 0 ? -Math.PI * 0.25 : Math.PI * 0.75,
        hp: maxHp,
        maxHp,
        radius: def.radius,
        state: 'idle', // idle, move, attack_move, gather, build, attack, claim_treasure, incapacitated
        path: [],
        targetX: pos.x,
        targetY: pos.y,
        targetId: null,
        targetResId: null,
        targetBuildingId: null,
        targetTreasureId: null,
        attackTimer: 0,
        crackshotTimer: 0,
        gatherAcc: 0,
        gatherPopAcc: 0,
        animPhase: Math.random() * 6.28,
        hitFlash: 0,
        muzzleFlash: 0,
        incapacitated: false,
        reviveProgress: 0,
        stance: 'aggressive', // aggressive, hold
        selected: false,
        controlGroup: null,
      };
      this.units.push(u);
      if (owner >= 0) {
        this.recalcPop(owner);
      }
      return u;
    }

    spawnBuilding(type, owner, x, y, built = false, socketId = null) {
      const def = NS.BUILDINGS[type];
      if (!def) return null;
      const b = {
        id: 'b_' + this.nextId++,
        entityKind: 'building',
        type,
        owner,
        x,
        y,
        size: def.size,
        hp: built ? def.hp : Math.max(40, Math.round(def.hp * 0.12)),
        maxHp: def.hp,
        built,
        buildProgress: built ? 1 : 0.05,
        trainQueue: [], // { kind: 'unit'|'upgrade', id, progress, duration }
        rallyX: x + (owner === 0 ? 3.5 : -3.5),
        rallyY: y + (owner === 0 ? -3.5 : 3.5),
        attackTimer: 0,
        hitFlash: 0,
        selected: false,
        socketId,
        tradeMode: 'xp', // xp, food, wood, coin
        windmillAngle: Math.random() * 6.28,
      };
      this.buildings.push(b);
      if (socketId) {
        const sock = this.map.tradeSockets.find((s) => s.id === socketId);
        if (sock) sock.buildingId = b.id;
      }
      if (built && owner >= 0) {
        this.recalcPop(owner);
      }
      return b;
    }

    spawnCrate(x, y, resType, amount) {
      const pos = this.findNearestWalkable(x, y, 4);
      const c = {
        id: 'crate_' + this.nextId++,
        kind: 'crate',
        resType,
        x: pos.x,
        y: pos.y,
        amount,
        maxAmount: amount,
        radius: 0.55,
        variant: 0,
        seed: Math.random() * 10,
      };
      this.map.resources.push(c);
      return c;
    }

    getBuildingCost(type, owner) {
      const def = NS.BUILDINGS[type];
      const cost = { ...def.cost };
      if (type === 'house' && owner >= 0) {
        cost.wood = this.players[owner].civ.bonuses.houseWoodCost || def.cost.wood;
      }
      return cost;
    }

    canAfford(owner, cost) {
      if (!cost) return true;
      const r = this.players[owner].res;
      return (
        r.food >= (cost.food || 0) - 0.001 &&
        r.wood >= (cost.wood || 0) - 0.001 &&
        r.coin >= (cost.coin || 0) - 0.001
      );
    }

    spendResources(owner, cost) {
      if (!cost) return;
      const r = this.players[owner].res;
      r.food = Math.max(0, r.food - (cost.food || 0));
      r.wood = Math.max(0, r.wood - (cost.wood || 0));
      r.coin = Math.max(0, r.coin - (cost.coin || 0));
    }

    addResources(owner, delta, trackStats = true) {
      const p = this.players[owner];
      if (!p) return;
      if (delta.food) {
        p.res.food += delta.food;
        if (trackStats) p.stats.foodGathered += delta.food;
      }
      if (delta.wood) {
        p.res.wood += delta.wood;
        if (trackStats) p.stats.woodGathered += delta.wood;
      }
      if (delta.coin) {
        p.res.coin += delta.coin;
        if (trackStats) p.stats.coinGathered += delta.coin;
      }
    }

    addXP(owner, amount, wx, wy) {
      if (owner < 0) return;
      const p = this.players[owner];
      const mult = p.civ.bonuses.xpMult || 1.0;
      const gain = amount * mult;
      p.xp += gain;
      if (owner === 0 && wx !== undefined && gain >= 15) {
        this.spawnFloatText(wx, wy, `+${Math.round(gain)} XP`, '#f7d560');
      }
      while (p.xp >= p.xpNext) {
        p.xp -= p.xpNext;
        p.shipmentsEarned++;
        p.shipmentsAvailable++;
        p.xpNext = NS.xpNeededForShipment(p.shipmentsEarned);
        if (owner === 0) {
          NS.sound.play('shipment_ready');
          this.notify('Поставка из Метрополии готова! Нажмите на флаг (H)', 'gold');
        }
      }
    }

    recalcPop(owner) {
      const p = this.players[owner];
      let used = 0;
      for (const u of this.units) {
        if (u.owner === owner) used += NS.UNITS[u.type].pop || 0;
      }
      // Also count queued units
      for (const b of this.buildings) {
        if (b.owner === owner && b.built) {
          for (const q of b.trainQueue) {
            if (q.kind === 'unit') used += NS.UNITS[q.id].pop || 0;
          }
        }
      }
      let cap = 0;
      for (const b of this.buildings) {
        if (b.owner === owner && b.built) {
          cap += NS.BUILDINGS[b.type].popProvide || 0;
        }
      }
      p.popUsed = used;
      p.popCap = Math.min(NS.POP_HARD_CAP, Math.max(10, cap));
    }

    // -------------------------------------------------------------------------
    // Walkability & A* Pathfinding (Handles River Fords cleanly!)
    // -------------------------------------------------------------------------
    isTileWalkable(tx, ty) {
      if (tx < 1 || ty < 1 || tx >= this.map.width - 1 || ty >= this.map.height - 1) return false;
      return this.map.tiles[ty * this.map.width + tx] !== T.WATER;
    }

    isPointWalkable(x, y) {
      return this.isTileWalkable(Math.floor(x), Math.floor(y));
    }

    findNearestWalkable(x, y, maxR = 8) {
      const cx = Math.max(2, Math.min(this.map.width - 3, x));
      const cy = Math.max(2, Math.min(this.map.height - 3, y));
      if (this.isPointWalkable(cx, cy)) return { x: cx, y: cy };
      for (let r = 1; r <= maxR; r++) {
        for (let a = 0; a < 16; a++) {
          const ang = (a / 16) * Math.PI * 2;
          const nx = cx + Math.cos(ang) * r;
          const ny = cy + Math.sin(ang) * r;
          if (this.isPointWalkable(nx, ny)) return { x: nx, y: ny };
        }
      }
      return { x: cx, y: cy };
    }

    hasClearWaterLine(x0, y0, x1, y1) {
      const dist = Math.hypot(x1 - x0, y1 - y0);
      const steps = Math.ceil(dist * 1.5);
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        if (!this.isPointWalkable(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)) return false;
      }
      return true;
    }

    computePath(sx, sy, gx, gy) {
      const end = this.findNearestWalkable(gx, gy, 8);
      if (this.hasClearWaterLine(sx, sy, end.x, end.y)) {
        return [{ x: end.x, y: end.y }];
      }

      const W = this.map.width;
      const H = this.map.height;
      const startX = Math.max(1, Math.min(W - 2, Math.floor(sx)));
      const startY = Math.max(1, Math.min(H - 2, Math.floor(sy)));
      const goalX = Math.max(1, Math.min(W - 2, Math.floor(end.x)));
      const goalY = Math.max(1, Math.min(H - 2, Math.floor(end.y)));

      const total = W * H;
      const gScore = new Float32Array(total);
      gScore.fill(1e9);
      const parent = new Int32Array(total);
      parent.fill(-1);
      const closed = new Uint8Array(total);

      const startIdx = startY * W + startX;
      const goalIdx = goalY * W + goalX;
      gScore[startIdx] = 0;

      // Binary min-heap for fast A*
      const heapIdx = [startIdx];
      const heapF = [Math.hypot(goalX - startX, goalY - startY)];

      const pushHeap = (idx, f) => {
        heapIdx.push(idx);
        heapF.push(f);
        let i = heapIdx.length - 1;
        while (i > 0) {
          const p = (i - 1) >> 1;
          if (heapF[p] <= heapF[i]) break;
          let tmp = heapIdx[p]; heapIdx[p] = heapIdx[i]; heapIdx[i] = tmp;
          tmp = heapF[p]; heapF[p] = heapF[i]; heapF[i] = tmp;
          i = p;
        }
      };

      const popHeap = () => {
        const top = heapIdx[0];
        const lastI = heapIdx.pop();
        const lastF = heapF.pop();
        if (heapIdx.length > 0) {
          heapIdx[0] = lastI;
          heapF[0] = lastF;
          let i = 0;
          const n = heapIdx.length;
          while (true) {
            let l = (i << 1) + 1;
            let r = l + 1;
            let best = i;
            if (l < n && heapF[l] < heapF[best]) best = l;
            if (r < n && heapF[r] < heapF[best]) best = r;
            if (best === i) break;
            let tmp = heapIdx[best]; heapIdx[best] = heapIdx[i]; heapIdx[i] = tmp;
            tmp = heapF[best]; heapF[best] = heapF[i]; heapF[i] = tmp;
            i = best;
          }
        }
        return top;
      };

      const dirs = [
        [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
        [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414],
      ];

      let found = false;
      let iters = 0;
      while (heapIdx.length > 0 && iters < 2400) {
        iters++;
        const cur = popHeap();
        if (closed[cur]) continue;
        closed[cur] = 1;
        if (cur === goalIdx) {
          found = true;
          break;
        }
        const cx = cur % W;
        const cy = (cur - cx) / W;
        const cg = gScore[cur];

        for (let d = 0; d < 8; d++) {
          const nx = cx + dirs[d][0];
          const ny = cy + dirs[d][1];
          if (!this.isTileWalkable(nx, ny)) continue;
          // Prevent diagonal water corner cutting
          if (d >= 4 && (!this.isTileWalkable(cx + dirs[d][0], cy) || !this.isTileWalkable(cx, cy + dirs[d][1]))) {
            continue;
          }
          const nIdx = ny * W + nx;
          if (closed[nIdx]) continue;
          const ng = cg + dirs[d][2];
          if (ng < gScore[nIdx]) {
            gScore[nIdx] = ng;
            parent[nIdx] = cur;
            pushHeap(nIdx, ng + Math.hypot(goalX - nx, goalY - ny));
          }
        }
      }

      if (!found) {
        return [{ x: end.x, y: end.y }];
      }

      // Reconstruct and thin waypoints
      const raw = [];
      let cur = goalIdx;
      while (cur !== -1 && cur !== startIdx) {
        const cx = cur % W;
        const cy = (cur - cx) / W;
        raw.push({ x: cx + 0.5, y: cy + 0.5 });
        cur = parent[cur];
      }
      raw.reverse();
      if (raw.length === 0) return [{ x: end.x, y: end.y }];
      raw[raw.length - 1] = { x: end.x, y: end.y };

      // Simplify by skipping redundant collinear points
      const smoothed = [];
      let anchorX = sx;
      let anchorY = sy;
      for (let i = 0; i < raw.length; i++) {
        if (i === raw.length - 1 || !this.hasClearWaterLine(anchorX, anchorY, raw[i + 1].x, raw[i + 1].y)) {
          smoothed.push(raw[i]);
          anchorX = raw[i].x;
          anchorY = raw[i].y;
        }
      }
      return smoothed;
    }

    // -------------------------------------------------------------------------
    // Building Placement Validation
    // -------------------------------------------------------------------------
    canPlaceBuilding(type, owner, x, y) {
      const def = NS.BUILDINGS[type];
      if (!def) return { ok: false, reason: 'Неизвестное здание' };
      const p = this.players[owner];
      if (p.age < def.age) return { ok: false, reason: `Требуется Эпоха ${def.age}` };
      const cost = this.getBuildingCost(type, owner);
      if (!this.canAfford(owner, cost)) return { ok: false, reason: 'Недостаточно ресурсов' };

      // Trading post snaps to trade socket!
      if (def.isTradingPost) {
        let best = null;
        let bestD = 5.5;
        for (const s of this.map.tradeSockets) {
          if (s.buildingId) continue;
          const d = Math.hypot(s.x - x, s.y - y);
          if (d < bestD) {
            bestD = d;
            best = s;
          }
        }
        if (!best) return { ok: false, reason: 'Размещайте на свободном участке Торгового пути' };
        return { ok: true, snapX: best.x, snapY: best.y, socketId: best.id };
      }

      if (x < 3 || y < 3 || x > this.map.width - 4 || y > this.map.height - 4) {
        return { ok: false, reason: 'Вне границ карты' };
      }

      // Check water / road overlap
      const r = Math.ceil(def.size * 0.7);
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const tx = Math.floor(x + dx);
          const ty = Math.floor(y + dy);
          if (tx < 1 || ty < 1 || tx >= this.map.width - 1 || ty >= this.map.height - 1) {
            return { ok: false, reason: 'Вне карты' };
          }
          const tile = this.map.tiles[ty * this.map.width + tx];
          if (tile === T.WATER || tile === T.FORD || tile === T.ROAD) {
            return { ok: false, reason: 'Нельзя строить на воде или дороге' };
          }
        }
      }

      // Check overlap with existing buildings
      for (const b of this.buildings) {
        if (Math.hypot(b.x - x, b.y - y) < b.size * 0.72 + def.size * 0.72 + 0.5) {
          return { ok: false, reason: 'Мешает другая постройка' };
        }
      }
      // Check overlap with mines / berries / sockets
      for (const res of this.map.resources) {
        if (res.kind !== 'tree' && res.kind !== 'bison' && Math.hypot(res.x - x, res.y - y) < def.size * 0.75 + res.radius + 0.4) {
          return { ok: false, reason: 'Мешает месторождение' };
        }
      }

      return { ok: true, snapX: x, snapY: y, socketId: null };
    }

    placeBuildingOrder(type, owner, x, y, builders = []) {
      const check = this.canPlaceBuilding(type, owner, x, y);
      if (!check.ok) {
        if (owner === 0) {
          NS.sound.play('error');
          this.notify(check.reason, 'warn');
        }
        return null;
      }

      const cost = this.getBuildingCost(type, owner);
      this.spendResources(owner, cost);

      // Clear any trees right under foundation
      const def = NS.BUILDINGS[type];
      this.map.resources = this.map.resources.filter(
        (res) => !(res.kind === 'tree' && Math.hypot(res.x - check.snapX, res.y - check.snapY) < def.size + 0.6)
      );

      const b = this.spawnBuilding(type, owner, check.snapX, check.snapY, false, check.socketId);
      for (const u of builders) {
        if (u.owner === owner && (u.type === 'settler' || (u.type === 'explorer' && (type === 'trading_post' || type === 'town_center')))) {
          this.orderBuild(u, b);
        }
      }
      if (owner === 0) NS.sound.play('order');
      return b;
    }

    // -------------------------------------------------------------------------
    // Player Commands
    // -------------------------------------------------------------------------
    orderMove(units, x, y, attackMove = false) {
      const count = units.length;
      const cols = Math.ceil(Math.sqrt(count));
      units.forEach((u, idx) => {
        if (u.incapacitated) return;
        const row = Math.floor(idx / cols);
        const col = idx % cols;
        const ox = (col - (cols - 1) * 0.5) * 1.05;
        const oy = (row - Math.floor((count - 1) / cols) * 0.5) * 1.05;
        u.state = attackMove ? 'attack_move' : 'move';
        u.targetId = null;
        u.targetResId = null;
        u.targetBuildingId = null;
        u.targetTreasureId = null;
        u.targetX = x + ox;
        u.targetY = y + oy;
        u.path = this.computePath(u.x, u.y, u.targetX, u.targetY);
      });
      this.spawnCommandPulse(x, y, attackMove ? '#e74c3c' : '#58d68d');
    }

    orderAttack(units, target) {
      if (!target) return;
      for (const u of units) {
        if (u.incapacitated) continue;
        u.state = 'attack';
        u.targetId = target.id;
        u.targetResId = null;
        u.targetBuildingId = null;
        u.targetTreasureId = null;
        u.path = this.computePath(u.x, u.y, target.x, target.y);
      }
      this.spawnCommandPulse(target.x, target.y, '#e74c3c');
    }

    orderGather(units, res) {
      if (!res) return;
      for (const u of units) {
        if (u.type !== 'settler' || u.incapacitated) continue;
        u.state = 'gather';
        u.targetResId = res.id;
        u.targetId = null;
        u.targetBuildingId = null;
        u.targetTreasureId = null;
        u.path = this.computePath(u.x, u.y, res.x, res.y);
      }
      this.spawnCommandPulse(res.x, res.y, '#f5b041');
    }

    orderWorkMill(units, mill) {
      if (!mill || !mill.built) return;
      for (const u of units) {
        if (u.type !== 'settler' || u.incapacitated) continue;
        u.state = 'gather_mill';
        u.targetBuildingId = mill.id;
        u.targetResId = null;
        u.targetId = null;
        u.targetTreasureId = null;
        u.path = this.computePath(u.x, u.y, mill.x, mill.y);
      }
      this.spawnCommandPulse(mill.x, mill.y, '#f5b041');
    }

    orderBuild(unit, building) {
      if (!unit || !building || unit.incapacitated) return;
      unit.state = 'build';
      unit.targetBuildingId = building.id;
      unit.targetId = null;
      unit.targetResId = null;
      unit.targetTreasureId = null;
      unit.path = this.computePath(unit.x, unit.y, building.x, building.y);
    }

    orderClaimTreasure(unit, treasure) {
      if (!unit || !treasure || treasure.claimed || unit.incapacitated) return;
      unit.state = 'claim_treasure';
      unit.targetTreasureId = treasure.id;
      unit.targetId = null;
      unit.targetResId = null;
      unit.targetBuildingId = null;
      unit.path = this.computePath(unit.x, unit.y, treasure.x, treasure.y);
      this.spawnCommandPulse(treasure.x, treasure.y, '#f7d560');
    }

    orderStop(units) {
      for (const u of units) {
        if (u.incapacitated) continue;
        u.state = 'idle';
        u.path = [];
        u.targetId = null;
        u.targetResId = null;
        u.targetBuildingId = null;
        u.targetTreasureId = null;
      }
    }

    // -------------------------------------------------------------------------
    // Production, Upgrades, Market, Age-Up, Minutemen, Home City Shipments
    // -------------------------------------------------------------------------
    queueUnit(building, unitType) {
      if (!building || !building.built) return false;
      const def = NS.UNITS[unitType];
      const p = this.players[building.owner];
      if (!def || p.age < def.age) {
        if (building.owner === 0) { NS.sound.play('error'); this.notify(`Требуется Эпоха ${def.age}`, 'warn'); }
        return false;
      }
      if (building.trainQueue.length >= 6) {
        if (building.owner === 0) NS.sound.play('error');
        return false;
      }
      if (p.popUsed + (def.pop || 0) > p.popCap) {
        if (building.owner === 0) {
          NS.sound.play('error');
          this.notify('Нужно больше Домов для увеличения населения!', 'warn');
        }
        return false;
      }
      if (!this.canAfford(building.owner, def.cost)) {
        if (building.owner === 0) {
          NS.sound.play('error');
          this.notify('Недостаточно ресурсов!', 'warn');
        }
        return false;
      }
      this.spendResources(building.owner, def.cost);
      building.trainQueue.push({
        kind: 'unit',
        id: unitType,
        progress: 0,
        duration: def.trainTime,
      });
      this.recalcPop(building.owner);
      if (building.owner === 0) NS.sound.play('click');
      return true;
    }

    queueUpgrade(building, upgradeId) {
      if (!building || !building.built) return false;
      const upg = NS.UPGRADES[upgradeId];
      const p = this.players[building.owner];
      if (!upg || p.upgrades.has(upgradeId)) return false;
      if (building.trainQueue.some((q) => q.kind === 'upgrade' && q.id === upgradeId)) return false;
      if (p.age < upg.age) {
        if (building.owner === 0) { NS.sound.play('error'); this.notify(`Требуется Эпоха ${upg.age}`, 'warn'); }
        return false;
      }
      if (!this.canAfford(building.owner, upg.cost)) {
        if (building.owner === 0) { NS.sound.play('error'); this.notify('Недостаточно ресурсов!', 'warn'); }
        return false;
      }
      this.spendResources(building.owner, upg.cost);
      building.trainQueue.push({
        kind: 'upgrade',
        id: upgradeId,
        progress: 0,
        duration: upg.time,
      });
      if (building.owner === 0) NS.sound.play('click');
      return true;
    }

    cancelQueueItem(building, idx = 0) {
      if (!building || idx < 0 || idx >= building.trainQueue.length) return;
      const item = building.trainQueue.splice(idx, 1)[0];
      if (item.kind === 'unit') {
        this.addResources(building.owner, NS.UNITS[item.id].cost, false);
      } else if (item.kind === 'upgrade') {
        this.addResources(building.owner, NS.UPGRADES[item.id].cost, false);
      }
      this.recalcPop(building.owner);
    }

    marketTrade(owner, action) {
      const p = this.players[owner];
      if (action === 'buy_food') {
        if (p.res.coin < 115) return this._err(owner, 'Нужно 115 монет');
        p.res.coin -= 115; p.res.food += 100;
      } else if (action === 'sell_food') {
        if (p.res.food < 100) return this._err(owner, 'Нужно 100 еды');
        p.res.food -= 100; p.res.coin += 80;
      } else if (action === 'buy_wood') {
        if (p.res.coin < 120) return this._err(owner, 'Нужно 120 монет');
        p.res.coin -= 120; p.res.wood += 100;
      } else if (action === 'sell_wood') {
        if (p.res.wood < 100) return this._err(owner, 'Нужно 100 дерева');
        p.res.wood -= 100; p.res.coin += 82;
      }
      if (owner === 0) NS.sound.play('click');
      return true;
    }

    startAgeUp(owner, politicianId) {
      const p = this.players[owner];
      if (p.age >= 3 || p.ageUp) return false;
      const nextAgeObj = NS.AGES[p.age]; // index 1 = Age II, index 2 = Age III
      if (!nextAgeObj) return false;
      const pol = nextAgeObj.politicians.find((x) => x.id === politicianId) || nextAgeObj.politicians[0];
      if (!this.canAfford(owner, nextAgeObj.cost)) {
        return this._err(owner, 'Недостаточно ресурсов для перехода в следующую Эпоху!');
      }
      this.spendResources(owner, nextAgeObj.cost);
      const duration = nextAgeObj.researchTime * (pol.timeMult || 1.0);
      p.ageUp = {
        targetAge: nextAgeObj.age,
        politician: pol,
        progress: 0,
        duration,
      };
      if (owner === 0) {
        NS.sound.play('click');
        this.notify(`Начат переход: ${nextAgeObj.name} (${pol.name})`, 'info');
      }
      return true;
    }

    callMinutemen(owner) {
      const p = this.players[owner];
      if (p.minutemenCd > 0) {
        return this._err(owner, `Ополчение восстанавливается (${Math.ceil(p.minutemenCd)}с)`);
      }
      if (!this.canAfford(owner, NS.MINUTEMEN_COST)) {
        return this._err(owner, 'Для призыва ополчения нужно 150 Еды и 150 Монет');
      }
      const tc = this.getTownCenter(owner);
      if (!tc) return false;
      this.spendResources(owner, NS.MINUTEMEN_COST);
      p.minutemenCd = NS.MINUTEMEN_COOLDOWN;
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2;
        this.spawnUnit('minuteman', owner, tc.x + Math.cos(ang) * 3.2, tc.y + Math.sin(ang) * 3.2);
      }
      if (owner === 0) {
        NS.sound.play('bell');
        this.notify('К оружию! 6 Ополченцев призваны к Ратуше!', 'gold');
      }
      return true;
    }

    ransomExplorer(owner) {
      const exp = this.units.find((u) => u.owner === owner && u.type === 'explorer');
      if (!exp || !exp.incapacitated) return false;
      const p = this.players[owner];
      if (p.res.coin < NS.EXPLORER_RANSOM_COST) {
        return this._err(owner, `Для выкупа нужно ${NS.EXPLORER_RANSOM_COST} монет`);
      }
      const tc = this.getTownCenter(owner);
      p.res.coin -= NS.EXPLORER_RANSOM_COST;
      exp.incapacitated = false;
      exp.hp = Math.round(exp.maxHp * 0.75);
      exp.reviveProgress = 0;
      exp.state = 'idle';
      if (tc) {
        exp.x = tc.x + 2.8;
        exp.y = tc.y - 2.2;
      }
      if (owner === 0) {
        NS.sound.play('shipment_arrive');
        this.notify('Исследователь выкуплен и вернулся в строй!', 'gold');
      }
      return true;
    }

    useCrackshot(explorer, target) {
      if (!explorer || explorer.type !== 'explorer' || explorer.incapacitated) return false;
      if (explorer.crackshotTimer > 0) {
        if (explorer.owner === 0) NS.sound.play('error');
        return false;
      }
      const def = NS.UNITS.explorer;
      // If no explicit target given, pick nearest enemy unit/guardian in range
      if (!target) {
        let best = null;
        let bestD = def.crackshotRange + 3;
        for (const u of this.units) {
          if (u.owner === explorer.owner || u.incapacitated) continue;
          const d = Math.hypot(u.x - explorer.x, u.y - explorer.y);
          if (d < bestD) { bestD = d; best = u; }
        }
        target = best;
      }
      if (!target || target.entityKind !== 'unit') {
        if (explorer.owner === 0) this.notify('Нет цели в радиусе «Меткого выстрела»', 'warn');
        return false;
      }
      const dist = Math.hypot(target.x - explorer.x, target.y - explorer.y);
      if (dist > def.crackshotRange + 1.2) {
        if (explorer.owner === 0) this.notify('Цель слишком далеко для «Меткого выстрела»', 'warn');
        return false;
      }

      const cdMult = explorer.owner >= 0 && this.players[explorer.owner].civId === 'spanish' ? 0.72 : 1.0;
      explorer.crackshotTimer = def.crackshotCd * cdMult;
      explorer.facing = Math.atan2(target.y - explorer.y, target.x - explorer.x);
      explorer.muzzleFlash = 0.25;

      const dmg = def.crackshotDmg * (explorer.owner >= 0 ? (this.players[explorer.owner].civ.bonuses.explorerMult || 1) : 1);
      this._spawnMuzzleSmoke(explorer.x, explorer.y, explorer.facing, true);
      this.projectiles.push({
        kind: 'crackshot',
        owner: explorer.owner,
        x: explorer.x,
        y: explorer.y,
        z: 18,
        startX: explorer.x,
        startY: explorer.y,
        targetX: target.x,
        targetY: target.y,
        targetId: target.id,
        speed: 38,
        dmg,
        splash: 0,
        t: 0,
        totalTime: Math.max(0.06, dist / 38),
      });
      if (explorer.owner === 0) {
        NS.sound.play('crackshot');
        this.spawnFloatText(explorer.x, explorer.y - 0.6, 'МЕТКИЙ ВЫСТРЕЛ!', '#ffe066');
      }
      return true;
    }

    sendHomeCityCard(owner, cardId) {
      const p = this.players[owner];
      const card = NS.HOME_CITY_CARDS.find((c) => c.id === cardId);
      if (!card) return false;
      if (p.shipmentsAvailable <= 0) return this._err(owner, 'Нет доступных поставок — накопите больше Опыта (XP)!');
      if (p.age < card.age) return this._err(owner, `Карта доступна с Эпохи ${card.age}`);
      if (p.sentCards.has(cardId)) return this._err(owner, 'Эта карта уже была отправлена!');

      p.shipmentsAvailable--;
      p.sentCards.add(cardId);
      p.stats.shipmentsSent++;
      p.shipmentQueue.push({ card, timer: 5.5, total: 5.5 });
      if (owner === 0) {
        NS.sound.play('click');
        this.notify(`Поставка «${card.name}» отправлена из г. ${p.civ.homeCity} (5с)...`, 'info');
      }
      return true;
    }

    _deliverHomeCityCard(owner, card) {
      const p = this.players[owner];
      const tc = this.getTownCenter(owner) || this.buildings.find((b) => b.owner === owner && b.built);
      const sx = tc ? tc.x : this.map.p0Base.x;
      const sy = tc ? tc.y : this.map.p0Base.y;
      const dir = owner === 0 ? 1 : -1;
      const eff = card.effect;

      if (eff.units) {
        for (const grp of eff.units) {
          for (let i = 0; i < grp.count; i++) {
            const ang = (i / Math.max(1, grp.count)) * Math.PI * 1.4 - 0.7;
            const u = this.spawnUnit(grp.type, owner, sx + Math.cos(ang) * 3.6 * dir, sy + Math.sin(ang) * 3.6);
            if (u && tc) {
              this.orderMove([u], tc.rallyX + (Math.random() - 0.5) * 2.2, tc.rallyY + (Math.random() - 0.5) * 2.2, false);
            }
          }
        }
      }

      if (eff.crates) {
        eff.crates.forEach((cr, idx) => {
          const cx = sx + dir * (2.6 + idx * 1.2);
          const cy = sy - dir * (2.6 + idx * 0.6);
          const crate = this.spawnCrate(cx, cy, cr.res, cr.amount);
          // Auto-task up to 2 idle settlers nearby so crates feel snappy!
          let tasked = 0;
          for (const u of this.units) {
            if (u.owner === owner && u.type === 'settler' && u.state === 'idle' && Math.hypot(u.x - sx, u.y - sy) < 12) {
              this.orderGather([u], crate);
              tasked++;
              if (tasked >= 2) break;
            }
          }
        });
      }

      if (eff.trickle) {
        if (eff.trickle.food) p.trickle.food += eff.trickle.food;
        if (eff.trickle.wood) p.trickle.wood += eff.trickle.wood;
        if (eff.trickle.coin) p.trickle.coin += eff.trickle.coin;
      }

      if (eff.globalGatherMult) {
        p.modifiers.globalGather *= eff.globalGatherMult;
      }

      if (eff.spawnFort) {
        const fortPos = this._findClearSpotNear(sx + dir * 6.5, sy - dir * 5.5, 9, 2.5);
        this.spawnBuilding('fort', owner, fortPos.x, fortPos.y, true);
      }

      // Arrival golden beam particles
      for (let i = 0; i < 24; i++) {
        const ang = (i / 24) * Math.PI * 2;
        this.particles.push({
          kind: 'spark',
          x: sx + Math.cos(ang) * 1.8,
          y: sy + Math.sin(ang) * 1.8,
          z: 8,
          vx: Math.cos(ang) * 1.4,
          vy: Math.sin(ang) * 1.4,
          vz: 42 + Math.random() * 28,
          life: 0.9,
          maxLife: 0.9,
          size: 4,
          color: '#f8da6e',
        });
      }

      if (owner === 0) {
        NS.sound.play('shipment_arrive');
        this.notify(`Прибыла поставка из Метрополии: «${card.name}»!`, 'gold');
        this.spawnFloatText(sx, sy - 1.2, `★ ${card.name}`, '#ffe270');
      }
    }

    _findClearSpotNear(cx, cy, maxR, radius) {
      for (let r = 0; r <= maxR; r += 1.4) {
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          const nx = cx + Math.cos(ang) * r;
          const ny = cy + Math.sin(ang) * r;
          if (!this.isPointWalkable(nx, ny)) continue;
          const tile = this.map.tiles[Math.floor(ny) * this.map.width + Math.floor(nx)];
          if (tile === T.WATER || tile === T.FORD || tile === T.ROAD) continue;
          let blocked = false;
          for (const b of this.buildings) {
            if (Math.hypot(b.x - nx, b.y - ny) < b.size + radius + 0.6) { blocked = true; break; }
          }
          if (!blocked) return { x: nx, y: ny };
        }
      }
      return this.findNearestWalkable(cx, cy, 8);
    }

    getTownCenter(owner) {
      return this.buildings.find((b) => b.owner === owner && b.type === 'town_center' && b.built);
    }

    _err(owner, msg) {
      if (owner === 0) {
        NS.sound.play('error');
        this.notify(msg, 'warn');
      }
      return false;
    }

    notify(text, kind = 'info') {
      const entry = { id: this.nextId++, text, kind, time: this.time, ttl: 6.5 };
      this.notifications.unshift(entry);
      if (this.notifications.length > 5) this.notifications.pop();
      if (this.onNotify) this.onNotify(entry);
    }

    spawnFloatText(x, y, text, color = '#ffffff') {
      this.floatingTexts.push({ x, y, z: 26, text, color, life: 1.5, maxLife: 1.5 });
    }

    spawnCommandPulse(x, y, color) {
      this.commandPulses.push({ x, y, color, life: 0.6, maxLife: 0.6 });
    }

    // -------------------------------------------------------------------------
    // Main Simulation Tick
    // -------------------------------------------------------------------------
    update(rawDt) {
      if (this.paused || this.gameOver) return;
      const dt = Math.min(rawDt, 0.05) * this.speed;
      this.time += dt;
      if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - dt * 16);

      // Update players (trickles, Age-Ups, Home City transit, cooldowns)
      for (const p of this.players) {
        if (p.minutemenCd > 0) p.minutemenCd = Math.max(0, p.minutemenCd - dt);

        if (p.trickle.food > 0) this.addResources(p.id, { food: p.trickle.food * dt });
        if (p.trickle.wood > 0) this.addResources(p.id, { wood: p.trickle.wood * dt });
        if (p.trickle.coin > 0) this.addResources(p.id, { coin: p.trickle.coin * dt });
        if (p.trickle.xp > 0) this.addXP(p.id, p.trickle.xp * dt);

        // Age-Up progress
        if (p.ageUp) {
          p.ageUp.progress += dt;
          if (p.ageUp.progress >= p.ageUp.duration) {
            const finished = p.ageUp;
            p.age = finished.targetAge;
            p.ageUp = null;
            this._applyPoliticianReward(p.id, finished.politician);
            const ageObj = NS.AGES[p.age - 1];
            if (p.id === 0) {
              NS.sound.play('age_up');
              this.notify(`Достигнута Эпоха ${ageObj.roman}: ${ageObj.name}!`, 'gold');
            } else {
              this.notify(`Противник перешёл в Эпоху ${ageObj.roman} (${ageObj.name})!`, 'danger');
            }
          }
        }

        // Home City Shipments in transit
        for (let i = p.shipmentQueue.length - 1; i >= 0; i--) {
          p.shipmentQueue[i].timer -= dt;
          if (p.shipmentQueue[i].timer <= 0) {
            const delivered = p.shipmentQueue.splice(i, 1)[0];
            this._deliverHomeCityCard(p.id, delivered.card);
          }
        }
      }

      this._updateStagecoach(dt);
      this._updateBison(dt);
      this._updateBuildings(dt);
      this._updateUnits(dt);
      this._updateProjectiles(dt);
      this._updateVFX(dt);

      // Update Fog of War periodically
      this._fogTimer += dt;
      if (this._fogTimer >= 0.16) {
        this._fogTimer = 0;
        this.updateFog();
      }

      // Expire notifications
      for (let i = this.notifications.length - 1; i >= 0; i--) {
        this.notifications[i].ttl -= rawDt;
        if (this.notifications[i].ttl <= 0) this.notifications.splice(i, 1);
      }

      this._checkVictory();
    }

    _applyPoliticianReward(owner, pol) {
      if (!pol || !pol.reward) return;
      const tc = this.getTownCenter(owner);
      const sx = tc ? tc.x : this.map.p0Base.x;
      const sy = tc ? tc.y : this.map.p0Base.y;
      const dir = owner === 0 ? 1 : -1;
      const rw = pol.reward;
      if (rw.crateWood) this.spawnCrate(sx + dir * 2.5, sy - dir * 2.5, 'wood', rw.crateWood);
      if (rw.crateCoin) this.spawnCrate(sx + dir * 3.1, sy - dir * 1.9, 'coin', rw.crateCoin);
      if (rw.freeOutpost) {
        const spot = this._findClearSpotNear(sx + dir * 7.2, sy - dir * 4.5, 8, 1.5);
        this.spawnBuilding('outpost', owner, spot.x, spot.y, true);
      }
      if (rw.units) {
        for (const grp of rw.units) {
          for (let i = 0; i < grp.count; i++) {
            const ang = (i / grp.count) * Math.PI * 1.6;
            this.spawnUnit(grp.type, owner, sx + Math.cos(ang) * 3.5, sy + Math.sin(ang) * 3.5);
          }
        }
      }
      this.addXP(owner, 120, sx, sy);
    }

    // -------------------------------------------------------------------------
    // Trade Route Stagecoach
    // -------------------------------------------------------------------------
    _updateStagecoach(dt) {
      const route = this.map.tradeRoute;
      const sc = this.stagecoach;
      const a = route[sc.segIdx];
      const b = route[sc.segIdx + sc.dir];
      if (!a || !b) return;
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      sc.t += (4.3 * dt) / Math.max(0.1, segLen);
      if (sc.t >= 1) {
        sc.t = 0;
        sc.segIdx += sc.dir;
        if (sc.segIdx <= 0 || sc.segIdx >= route.length - 1) {
          sc.dir *= -1;
          sc.visitedThisPass.clear();
        }
      }
      const p1 = route[sc.segIdx];
      const p2 = route[sc.segIdx + sc.dir] || p1;
      sc.x = p1.x + (p2.x - p1.x) * sc.t;
      sc.y = p1.y + (p2.y - p1.y) * sc.t;
      sc.angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);

      // Deliver resources/XP when passing owned Trading Posts!
      for (const bld of this.buildings) {
        if (bld.type !== 'trading_post' || !bld.built) continue;
        if (sc.visitedThisPass.has(bld.id)) continue;
        if (Math.hypot(sc.x - bld.x, sc.y - bld.y) < 3.4) {
          sc.visitedThisPass.add(bld.id);
          const mode = bld.tradeMode || 'xp';
          if (mode === 'xp') {
            this.addXP(bld.owner, 110, bld.x, bld.y - 0.8);
          } else {
            this.addResources(bld.owner, { [mode]: 95 });
            if (bld.owner === 0) {
              const label = mode === 'food' ? '+95 Еда' : mode === 'wood' ? '+95 Дерево' : '+95 Монеты';
              this.spawnFloatText(bld.x, bld.y - 0.8, label, '#ffe066');
            }
          }
          if (bld.owner === 0) NS.sound.play('order', 0.6);
        }
      }
    }

    _updateBison(dt) {
      for (const r of this.map.resources) {
        if (r.kind !== 'bison') continue;
        r.wanderTimer -= dt;
        if (r.wanderTimer <= 0) {
          r.wanderTimer = 3 + Math.random() * 5;
          const ang = Math.random() * Math.PI * 2;
          r.vx = Math.cos(ang) * 0.35;
          r.vy = Math.sin(ang) * 0.35;
        }
        const nx = r.x + r.vx * dt;
        const ny = r.y + r.vy * dt;
        if (this.isPointWalkable(nx, ny)) {
          r.x = nx;
          r.y = ny;
        } else {
          r.vx *= -1;
          r.vy *= -1;
        }
      }
    }

    // -------------------------------------------------------------------------
    // Buildings Update (Training, Upgrades, Defensive Fire, Burning)
    // -------------------------------------------------------------------------
    _updateBuildings(dt) {
      for (const b of this.buildings) {
        const def = NS.BUILDINGS[b.type];
        if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt * 5);
        if (b.type === 'mill' && b.built) b.windmillAngle += dt * 1.15;

        if (!b.built) continue;

        // Burning smoke on damaged buildings
        if (b.hp < b.maxHp * 0.62 && Math.random() < dt * 5.5) {
          this.particles.push({
            kind: 'smoke',
            x: b.x + (Math.random() - 0.5) * b.size * 0.7,
            y: b.y + (Math.random() - 0.5) * b.size * 0.7,
            z: 24 + Math.random() * 14,
            vx: 0.35,
            vy: -0.2,
            vz: 16 + Math.random() * 10,
            life: 1.4,
            maxLife: 1.4,
            size: 7 + Math.random() * 6,
            color: b.hp < b.maxHp * 0.32 ? 'rgba(40,32,28,0.65)' : 'rgba(90,85,80,0.45)',
          });
          if (b.hp < b.maxHp * 0.4 && Math.random() < 0.45) {
            this.particles.push({
              kind: 'fire',
              x: b.x + (Math.random() - 0.5) * b.size * 0.6,
              y: b.y + (Math.random() - 0.5) * b.size * 0.6,
              z: 16,
              vx: (Math.random() - 0.5) * 0.3,
              vy: (Math.random() - 0.5) * 0.3,
              vz: 24,
              life: 0.45,
              maxLife: 0.45,
              size: 6,
              color: '#ff7a22',
            });
          }
        }

        // Training / Upgrade Queue
        if (b.trainQueue.length > 0) {
          const cur = b.trainQueue[0];
          cur.progress += dt;
          if (cur.progress >= cur.duration) {
            b.trainQueue.shift();
            if (cur.kind === 'unit') {
              const spawnAng = Math.atan2(b.rallyY - b.y, b.rallyX - b.x);
              const u = this.spawnUnit(cur.id, b.owner, b.x + Math.cos(spawnAng) * (b.size + 0.9), b.y + Math.sin(spawnAng) * (b.size + 0.9));
              if (u) {
                this.players[b.owner].stats.unitsTrained++;
                this.addXP(b.owner, NS.UNITS[cur.id].xpTrain || 10);
                if (Math.hypot(b.rallyX - b.x, b.rallyY - b.y) > b.size + 1.2) {
                  this.orderMove([u], b.rallyX + (Math.random() - 0.5) * 1.4, b.rallyY + (Math.random() - 0.5) * 1.4, false);
                }
              }
            } else if (cur.kind === 'upgrade') {
              this._applyUpgrade(b.owner, cur.id);
            }
          }
        }

        // Defensive building fire (Town Center, Outpost, Fort)
        if (def.attack) {
          b.attackTimer = Math.max(0, b.attackTimer - dt);
          if (b.attackTimer <= 0) {
            let best = null;
            let bestD = def.range;
            for (const u of this.units) {
              if (u.owner === b.owner || u.owner < 0 || u.incapacitated) continue;
              const d = Math.hypot(u.x - b.x, u.y - b.y);
              if (d < bestD) { bestD = d; best = u; }
            }
            if (best) {
              b.attackTimer = def.attackCd;
              const isCannon = !!def.cannon;
              this.projectiles.push({
                kind: isCannon ? 'cannon' : 'musket',
                owner: b.owner,
                x: b.x,
                y: b.y,
                z: 36,
                startX: b.x,
                startY: b.y,
                targetX: best.x,
                targetY: best.y,
                targetId: best.id,
                speed: isCannon ? 17 : 30,
                dmg: def.attack,
                splash: def.splashRadius || 0,
                t: 0,
                totalTime: Math.max(0.08, bestD / (isCannon ? 17 : 30)),
              });
              this._spawnMuzzleSmoke(b.x, b.y, Math.atan2(best.y - b.y, best.x - b.x), isCannon);
              if (b.owner === 0 || this.isPointVisible(b.x, b.y)) {
                NS.sound.play(isCannon ? 'cannon' : 'musket', 0.65);
              }
            }
          }
        }
      }
    }

    _applyUpgrade(owner, upgId) {
      const p = this.players[owner];
      const upg = NS.UPGRADES[upgId];
      if (!upg || p.upgrades.has(upgId)) return;
      p.upgrades.add(upgId);
      const eff = upg.effect;
      if (eff.foodGatherMult) p.modifiers.foodGather *= eff.foodGatherMult;
      if (eff.woodGatherMult) p.modifiers.woodGather *= eff.woodGatherMult;
      if (eff.coinGatherMult) p.modifiers.coinGather *= eff.coinGatherMult;
      if (eff.infantryStatMult) {
        p.modifiers.infantryStat *= eff.infantryStatMult;
        this._refreshUnitStats(owner, 'infantry');
      }
      if (eff.cavalryStatMult) {
        p.modifiers.cavalryStat *= eff.cavalryStatMult;
        this._refreshUnitStats(owner, 'cavalry');
      }
      if (eff.artilleryStatMult) {
        p.modifiers.artilleryStat *= eff.artilleryStatMult;
        this._refreshUnitStats(owner, 'artillery');
      }
      if (owner === 0) {
        NS.sound.play('shipment_ready');
        this.notify(`Изучено улучшение: ${upg.name}!`, 'gold');
      }
    }

    _refreshUnitStats(owner, tag) {
      for (const u of this.units) {
        if (u.owner !== owner) continue;
        if (NS.UNITS[u.type].tags.includes(tag)) {
          const ratio = u.hp / Math.max(1, u.maxHp);
          u.maxHp = this.getUnitMaxHp(u.type, owner);
          u.hp = Math.min(u.maxHp, Math.round(u.maxHp * ratio));
        }
      }
    }

    // -------------------------------------------------------------------------
    // Units Update
    // -------------------------------------------------------------------------
    _updateUnits(dt) {
      for (const u of this.units) {
        const def = NS.UNITS[u.type];
        if (u.attackTimer > 0) u.attackTimer = Math.max(0, u.attackTimer - dt);
        if (u.crackshotTimer > 0) u.crackshotTimer = Math.max(0, u.crackshotTimer - dt);
        if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt * 6);
        if (u.muzzleFlash > 0) u.muzzleFlash = Math.max(0, u.muzzleFlash - dt);

        // Minutemen gradual HP drain (authentic AoE3!)
        if (def.hpDrain && u.hp > 1) {
          u.hp = Math.max(1, u.hp - def.hpDrain * dt);
        }

        // Incapacitated Explorer revival check
        if (u.incapacitated) {
          let rescuerNear = false;
          for (const ally of this.units) {
            if (ally.owner === u.owner && ally.id !== u.id && !ally.incapacitated) {
              if (Math.hypot(ally.x - u.x, ally.y - u.y) < 2.6) {
                rescuerNear = true;
                break;
              }
            }
          }
          if (rescuerNear) {
            u.reviveProgress += dt / 3.5;
            if (u.reviveProgress >= 1) {
              u.incapacitated = false;
              u.reviveProgress = 0;
              u.hp = Math.round(u.maxHp * 0.55);
              u.state = 'idle';
              if (u.owner === 0) {
                NS.sound.play('shipment_arrive');
                this.notify('Исследователь спасён и снова в строю!', 'gold');
              }
            }
          } else {
            u.reviveProgress = Math.max(0, u.reviveProgress - dt * 0.25);
          }
          continue;
        }

        // Neutral Treasure Guardians leash & aggro
        if (u.owner === -1) {
          this._updateGuardian(u, def, dt);
          continue;
        }

        // State machine
        if (u.state === 'gather') {
          this._updateGather(u, def, dt);
        } else if (u.state === 'gather_mill') {
          this._updateGatherMill(u, def, dt);
        } else if (u.state === 'build') {
          this._updateBuild(u, def, dt);
        } else if (u.state === 'claim_treasure') {
          this._updateClaimTreasure(u, def, dt);
        } else if (u.state === 'attack') {
          this._updateAttack(u, def, dt);
        } else if (u.state === 'attack_move') {
          const enemy = this._findNearestEnemy(u, Math.max(def.sight, def.range + 2));
          if (enemy) {
            this._engageTarget(u, def, enemy, dt);
          } else {
            const done = this._followPath(u, def.speed, dt);
            if (done) u.state = 'idle';
          }
        } else if (u.state === 'move') {
          const done = this._followPath(u, def.speed, dt);
          if (done) u.state = 'idle';
        } else {
          // Idle: auto-acquire nearby enemies (military & explorer; settlers defend at short range)
          const aggroR = u.type === 'settler' ? 4.2 : (u.stance === 'hold' ? def.range : Math.max(def.range + 1.5, 7.5));
          const enemy = this._findNearestEnemy(u, aggroR, u.type === 'settler');
          if (enemy) {
            if (u.stance === 'hold' || u.type === 'settler') {
              const d = Math.hypot(enemy.x - u.x, enemy.y - u.y);
              if (d <= def.range + (enemy.size || enemy.radius || 0.4)) {
                this._fireOrStrike(u, def, enemy);
              }
            } else {
              this._engageTarget(u, def, enemy, dt);
            }
          }
        }
      }

      // Soft separation between units + building pushout
      this._applySeparation(dt);

      // Clean up dead units & buildings
      this._cleanupDead();
    }

    _updateGuardian(u, def, dt) {
      const distHome = Math.hypot(u.x - u.homeX, u.y - u.homeY);
      if (distHome > 9.5) {
        u.targetId = null;
        this._moveToward(u, u.homeX, u.homeY, def.speed, dt);
        return;
      }
      let target = u.targetId ? this.findEntityById(u.targetId) : null;
      if (target && (target.incapacitated || Math.hypot(target.x - u.homeX, target.y - u.homeY) > 9.5)) {
        target = null;
        u.targetId = null;
      }
      if (!target) {
        let best = null;
        let bestD = def.sight;
        for (const other of this.units) {
          if (other.owner < 0 || other.incapacitated) continue;
          const d = Math.hypot(other.x - u.x, other.y - u.y);
          if (d < bestD) { bestD = d; best = other; }
        }
        target = best;
        if (target) u.targetId = target.id;
      }
      if (target) {
        this._engageTarget(u, def, target, dt);
      } else if (distHome > 2.2) {
        this._moveToward(u, u.homeX, u.homeY, def.speed * 0.6, dt);
      }
    }

    _updateGather(u, def, dt) {
      let res = this.map.resources.find((r) => r.id === u.targetResId);
      if (!res || res.amount <= 0) {
        // Auto-seek nearest matching resource (or crate first!)
        const oldKind = u._lastResKind || 'tree';
        res = this._findNearestResource(u.x, u.y, oldKind === 'crate' ? 'crate' : oldKind, 16);
        if (!res && oldKind === 'crate') {
          u.state = 'idle';
          return;
        }
        if (res) {
          u.targetResId = res.id;
          u.path = this.computePath(u.x, u.y, res.x, res.y);
        } else {
          u.state = 'idle';
          return;
        }
      }
      u._lastResKind = res.kind;
      const dist = Math.hypot(res.x - u.x, res.y - u.y);
      const gatherReach = res.kind === 'bison' ? 3.5 : res.radius + u.radius + 0.95;

      if (dist > gatherReach) {
        if (u.path.length === 0) u.path = this.computePath(u.x, u.y, res.x, res.y);
        this._followPath(u, def.speed, dt);
      } else {
        u.path = [];
        u.facing = Math.atan2(res.y - u.y, res.x - u.x);
        u.animPhase += dt * 7;

        const p = this.players[u.owner];
        let baseRate = 9.5; // units/sec
        if (res.kind === 'bison') baseRate = 11.2; // hunting is fast in AoE3!
        else if (res.kind === 'berries') baseRate = 8.4;
        else if (res.kind === 'tree') baseRate = 8.0;
        else if (res.kind === 'mine') baseRate = 9.2;
        else if (res.kind === 'crate') baseRate = 58.0; // instant crate unpacking!

        let mult = p.modifiers.globalGather;
        if (res.resType === 'food') mult *= p.modifiers.foodGather;
        if (res.resType === 'wood') mult *= p.modifiers.woodGather;
        if (res.resType === 'coin') mult *= p.modifiers.coinGather;
        if (p.isAI) mult *= (NS.DIFFICULTIES[this.difficultyId]?.gatherRate || 1.0);

        const amt = Math.min(res.amount, baseRate * mult * dt);
        res.amount -= amt;
        this.addResources(u.owner, { [res.resType]: amt });
        // Slight passive XP from active economy
        this.addXP(u.owner, amt * 0.045);

        u.gatherPopAcc += amt;
        if (u.gatherPopAcc >= 14) {
          const shown = Math.round(u.gatherPopAcc);
          u.gatherPopAcc = 0;
          if (u.owner === 0) {
            const col = res.resType === 'food' ? '#ff9e64' : res.resType === 'wood' ? '#98c379' : '#f7d560';
            this.spawnFloatText(res.x, res.y - 0.5, `+${shown}`, col);
            if (this.isPointVisible(u.x, u.y)) NS.sound.play('gather', 0.5);
          }
        }

        if (res.amount <= 0.01) {
          this.map.resources = this.map.resources.filter((r) => r.id !== res.id);
        }
      }
    }

    _updateGatherMill(u, def, dt) {
      const mill = this.buildings.find((b) => b.id === u.targetBuildingId && b.built);
      if (!mill) { u.state = 'idle'; return; }
      const dist = Math.hypot(mill.x - u.x, mill.y - u.y);
      if (dist > mill.size + 1.1) {
        if (u.path.length === 0) u.path = this.computePath(u.x, u.y, mill.x, mill.y);
        this._followPath(u, def.speed, dt);
      } else {
        u.path = [];
        u.facing = Math.atan2(mill.y - u.y, mill.x - u.x);
        u.animPhase += dt * 6;
        const p = this.players[u.owner];
        const amt = 8.6 * p.modifiers.globalGather * p.modifiers.foodGather * dt;
        this.addResources(u.owner, { food: amt });
        this.addXP(u.owner, amt * 0.045);
        u.gatherPopAcc += amt;
        if (u.gatherPopAcc >= 16) {
          const shown = Math.round(u.gatherPopAcc);
          u.gatherPopAcc = 0;
          if (u.owner === 0) this.spawnFloatText(mill.x, mill.y - 0.8, `+${shown}`, '#ff9e64');
        }
      }
    }

    _updateBuild(u, def, dt) {
      const b = this.buildings.find((x) => x.id === u.targetBuildingId);
      if (!b) { u.state = 'idle'; return; }
      if (b.built && b.hp >= b.maxHp) { u.state = 'idle'; return; }

      const dist = Math.hypot(b.x - u.x, b.y - u.y);
      if (dist > b.size + u.radius + 0.9) {
        if (u.path.length === 0) u.path = this.computePath(u.x, u.y, b.x, b.y);
        this._followPath(u, def.speed, dt);
      } else {
        u.path = [];
        u.facing = Math.atan2(b.y - u.y, b.x - u.x);
        u.animPhase += dt * 9;
        const bDef = NS.BUILDINGS[b.type];
        if (!b.built) {
          const step = dt / Math.max(1, bDef.buildTime);
          b.buildProgress = Math.min(1, b.buildProgress + step);
          b.hp = Math.min(b.maxHp, b.hp + b.maxHp * step * 0.92);
          if (Math.random() < dt * 2.5 && u.owner === 0) NS.sound.play('build', 0.45);
          if (b.buildProgress >= 1) {
            b.built = true;
            b.hp = b.maxHp;
            this._onBuildingCompleted(b);
            u.state = 'idle';
          }
        } else {
          // Repair damaged building
          b.hp = Math.min(b.maxHp, b.hp + 55 * dt);
          if (b.hp >= b.maxHp) u.state = 'idle';
        }
      }
    }

    _onBuildingCompleted(b) {
      const def = NS.BUILDINGS[b.type];
      const p = this.players[b.owner];
      p.stats.buildingsBuilt++;
      this.recalcPop(b.owner);
      this.addXP(b.owner, def.xpBuild || 35, b.x, b.y - 0.6);

      // Iconic British Manor House bonus!
      if (b.type === 'house' && p.civ.bonuses.manorSettler && p.popUsed < p.popCap) {
        this.spawnUnit('settler', b.owner, b.x + 1.6, b.y + 1.2);
        if (b.owner === 0) {
          this.spawnFloatText(b.x, b.y - 1.1, '+1 Поселенец (Усадьба)', '#ffe270');
        }
      }
      if (b.owner === 0) {
        NS.sound.play('order', 0.8);
      }
    }

    _updateClaimTreasure(u, def, dt) {
      const tr = this.map.treasures.find((t) => t.id === u.targetTreasureId);
      if (!tr || tr.claimed) { u.state = 'idle'; return; }

      // Check if any guardians still alive
      const aliveGuardians = this.units.filter((g) => tr.guardianIds.includes(g.id) && g.hp > 0);
      const dist = Math.hypot(tr.x - u.x, tr.y - u.y);

      if (aliveGuardians.length > 0 && dist < 8.5) {
        // Fight the closest guardian automatically!
        let closest = aliveGuardians[0];
        let bestD = Math.hypot(closest.x - u.x, closest.y - u.y);
        for (const g of aliveGuardians) {
          const d = Math.hypot(g.x - u.x, g.y - u.y);
          if (d < bestD) { bestD = d; closest = g; }
        }
        this._engageTarget(u, def, closest, dt);
        return;
      }

      if (dist > 1.7) {
        if (u.path.length === 0) u.path = this.computePath(u.x, u.y, tr.x, tr.y);
        this._followPath(u, def.speed, dt);
      } else {
        if (aliveGuardians.length > 0) return;
        // Claim treasure!
        tr.claimed = true;
        const p = this.players[u.owner];
        p.stats.treasuresClaimed++;
        this.addResources(u.owner, tr.reward);
        const xpReward = (tr.xp || 40) + (tr.reward.xp || 0);
        this.addXP(u.owner, xpReward, tr.x, tr.y - 0.6);

        if (u.owner === 0) {
          NS.sound.play('treasure');
          const parts = [];
          if (tr.reward.food) parts.push(`+${tr.reward.food} Еды`);
          if (tr.reward.wood) parts.push(`+${tr.reward.wood} Дерева`);
          if (tr.reward.coin) parts.push(`+${tr.reward.coin} Монет`);
          if (tr.reward.xp) parts.push(`+${tr.reward.xp} XP`);
          this.notify(`Сокровище найдено: ${tr.name} (${parts.join(', ')})!`, 'gold');
          this.spawnFloatText(tr.x, tr.y - 1.1, `${tr.icon} ${parts.join(' ')}`, '#ffe270');
        }
        u.state = 'idle';
      }
    }

    _updateAttack(u, def, dt) {
      const target = this.findEntityById(u.targetId);
      if (!target || target.hp <= 0 || target.incapacitated) {
        u.targetId = null;
        // Look for another nearby enemy
        const next = this._findNearestEnemy(u, 9.5);
        if (next) {
          u.targetId = next.id;
          this._engageTarget(u, def, next, dt);
        } else {
          u.state = 'idle';
        }
        return;
      }
      this._engageTarget(u, def, target, dt);
    }

    _engageTarget(u, def, target, dt) {
      const targetRad = target.entityKind === 'building' ? target.size * 0.8 : (target.radius || 0.4);
      const dist = Math.hypot(target.x - u.x, target.y - u.y);
      const effRange = def.range + targetRad;

      if (dist > effRange) {
        // Repath gently toward moving target
        if (u.path.length === 0 || Math.hypot(u.path[u.path.length - 1].x - target.x, u.path[u.path.length - 1].y - target.y) > 2.2) {
          u.path = this.computePath(u.x, u.y, target.x, target.y);
        }
        this._followPath(u, def.speed, dt);
      } else if (def.minRange && dist < def.minRange && target.entityKind === 'unit') {
        // Artillery backs away slightly if enemy inside minRange
        const ang = Math.atan2(u.y - target.y, u.x - target.x);
        this._moveToward(u, u.x + Math.cos(ang) * 2, u.y + Math.sin(ang) * 2, def.speed * 0.75, dt);
      } else {
        u.path = [];
        this._fireOrStrike(u, def, target);
      }
    }

    _fireOrStrike(u, def, target) {
      u.facing = Math.atan2(target.y - u.y, target.x - u.x);
      if (u.attackTimer > 0) return;

      const dist = Math.hypot(target.x - u.x, target.y - u.y);
      const useMelee = def.meleeOnly || (def.meleeSwitchDist && dist <= def.meleeSwitchDist + (target.radius || 0.4));

      u.attackTimer = useMelee ? (def.meleeCd || def.attackCd) : def.attackCd;

      let dmg = this.getUnitAttack(u.type, u.owner, useMelee);
      // Apply counter multipliers
      const bonusTable = useMelee && def.meleeBonuses ? def.meleeBonuses : (!useMelee && def.rangedBonuses ? def.rangedBonuses : def.bonuses);
      const mult = this._computeCounterMultiplier(bonusTable, target);
      dmg *= mult;

      if (useMelee) {
        u.animPhase += 1.8;
        this._applyDamage(target, dmg, u.owner, u.x, u.y, false);
        if (u.owner === 0 || target.owner === 0 || this.isPointVisible(u.x, u.y)) {
          NS.sound.play('melee', 0.65);
        }
        // Small spark on melee hit
        this.particles.push({
          kind: 'spark',
          x: (u.x + target.x) * 0.5,
          y: (u.y + target.y) * 0.5,
          z: 16,
          vx: (Math.random() - 0.5) * 1.5,
          vy: (Math.random() - 0.5) * 1.5,
          vz: 16,
          life: 0.22,
          maxLife: 0.22,
          size: 3.5,
          color: '#fff3c4',
        });
      } else if (def.cannon) {
        u.muzzleFlash = 0.22;
        this._spawnMuzzleSmoke(u.x, u.y, u.facing, true);
        const splash = def.splashRadius * (u.owner >= 0 && this.players[u.owner].upgrades.has('canister_shot') ? 1.2 : 1.0);
        this.projectiles.push({
          kind: 'cannon',
          owner: u.owner,
          x: u.x,
          y: u.y,
          z: 16,
          startX: u.x,
          startY: u.y,
          targetX: target.x,
          targetY: target.y,
          targetId: target.id,
          speed: 17.5,
          dmg,
          splash,
          bonuses: def.bonuses,
          t: 0,
          totalTime: Math.max(0.18, dist / 17.5),
        });
        if (u.owner === 0 || this.isPointVisible(u.x, u.y)) {
          NS.sound.play('cannon', 0.9);
        }
      } else {
        // Gunpowder musket volley!
        u.muzzleFlash = 0.16;
        this._spawnMuzzleSmoke(u.x, u.y, u.facing, false);
        this.projectiles.push({
          kind: 'musket',
          owner: u.owner,
          x: u.x,
          y: u.y,
          z: 18,
          startX: u.x,
          startY: u.y,
          targetX: target.x,
          targetY: target.y,
          targetId: target.id,
          speed: 32,
          dmg,
          splash: 0,
          t: 0,
          totalTime: Math.max(0.05, dist / 32),
        });
        if (u.owner === 0 || target.owner === 0 || this.isPointVisible(u.x, u.y)) {
          NS.sound.play('musket', 0.65);
        }
      }
    }

    _computeCounterMultiplier(bonusTable, target) {
      if (!bonusTable) return 1.0;
      if (target.entityKind === 'building') return bonusTable.building || 1.0;
      const tDef = NS.UNITS[target.type];
      if (!tDef) return 1.0;
      let best = 1.0;
      for (const tag of tDef.tags) {
        if (bonusTable[tag] && bonusTable[tag] > best) best = bonusTable[tag];
      }
      return best;
    }

    _spawnMuzzleSmoke(x, y, angle, heavy) {
      const count = heavy ? 8 : 3;
      for (let i = 0; i < count; i++) {
        this.particles.push({
          kind: 'smoke',
          x: x + Math.cos(angle) * 0.6 + (Math.random() - 0.5) * 0.3,
          y: y + Math.sin(angle) * 0.6 + (Math.random() - 0.5) * 0.3,
          z: 16 + Math.random() * 5,
          vx: Math.cos(angle) * (heavy ? 1.8 : 1.0) + 0.35,
          vy: Math.sin(angle) * (heavy ? 1.8 : 1.0) - 0.15,
          vz: 7 + Math.random() * 9,
          life: heavy ? 1.9 : 1.35,
          maxLife: heavy ? 1.9 : 1.35,
          size: heavy ? 11 + Math.random() * 8 : 6.5 + Math.random() * 4.5,
          color: heavy ? 'rgba(238,235,228,0.78)' : 'rgba(248,247,242,0.68)',
        });
      }
    }

    // -------------------------------------------------------------------------
    // Projectiles & Explosive Cannonball Physics
    // -------------------------------------------------------------------------
    _updateProjectiles(dt) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        pr.t += dt / pr.totalTime;

        // Track target slightly for non-cannon shots
        if (pr.kind !== 'cannon' && pr.targetId) {
          const tgt = this.findEntityById(pr.targetId);
          if (tgt && tgt.hp > 0) {
            pr.targetX = tgt.x;
            pr.targetY = tgt.y;
          }
        }

        const clamped = Math.min(1, pr.t);
        pr.x = pr.startX + (pr.targetX - pr.startX) * clamped;
        pr.y = pr.startY + (pr.targetY - pr.startY) * clamped;
        if (pr.kind === 'cannon') {
          // Parabolic cannonball arc!
          const dist = Math.hypot(pr.targetX - pr.startX, pr.targetY - pr.startY);
          pr.z = 16 * (1 - clamped) + Math.sin(clamped * Math.PI) * Math.min(72, dist * 5.2);
          if (Math.random() < 0.6) {
            this.particles.push({
              kind: 'smoke',
              x: pr.x,
              y: pr.y,
              z: pr.z,
              vx: 0.15,
              vy: -0.1,
              vz: 3,
              life: 0.45,
              maxLife: 0.45,
              size: 4,
              color: 'rgba(220,218,210,0.45)',
            });
          }
        }

        if (pr.t >= 1) {
          this._resolveProjectileImpact(pr);
          this.projectiles.splice(i, 1);
        }
      }
    }

    _resolveProjectileImpact(pr) {
      if (pr.splash > 0) {
        // Cannonball explosion + AoE splash + ragdoll knockback!
        this.craters.push({ x: pr.targetX, y: pr.targetY, r: pr.splash * 0.48, life: 22 });
        if (this.craters.length > 40) this.craters.shift();
        if (this.isPointVisible(pr.targetX, pr.targetY)) {
          NS.sound.play('explosion', 0.85);
          this.cameraShake = Math.min(8, this.cameraShake + 3.8);
        }

        // Explosion fire + dirt chunks + smoke plume
        for (let k = 0; k < 14; k++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 1.2 + Math.random() * 3.2;
          this.particles.push({
            kind: k < 5 ? 'fire' : k < 10 ? 'smoke' : 'debris',
            x: pr.targetX,
            y: pr.targetY,
            z: 8,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            vz: 24 + Math.random() * 36,
            life: k < 5 ? 0.42 : 1.15,
            maxLife: k < 5 ? 0.42 : 1.15,
            size: k < 5 ? 11 : k < 10 ? 12 : 4,
            color: k < 5 ? '#ff942e' : k < 10 ? 'rgba(65,58,52,0.68)' : '#5c4632',
          });
        }

        // Damage all enemies in splash radius + knockback!
        for (const u of this.units) {
          if (u.owner === pr.owner || u.incapacitated) continue;
          const d = Math.hypot(u.x - pr.targetX, u.y - pr.targetY);
          if (d <= pr.splash) {
            const falloff = 1 - (d / pr.splash) * 0.55;
            const mult = this._computeCounterMultiplier(pr.bonuses, u);
            // pr.dmg already had primary multiplier; normalize cleanly
            this._applyDamage(u, pr.dmg * falloff * (mult > 1 ? 1 : 0.55), pr.owner, pr.targetX, pr.targetY, true);
          }
        }
        for (const b of this.buildings) {
          if (b.owner === pr.owner) continue;
          const d = Math.hypot(b.x - pr.targetX, b.y - pr.targetY);
          if (d <= pr.splash + b.size * 0.7) {
            this._applyDamage(b, pr.dmg, pr.owner, pr.targetX, pr.targetY, false);
          }
        }
      } else {
        const target = this.findEntityById(pr.targetId);
        if (target && target.hp > 0) {
          this._applyDamage(target, pr.dmg, pr.owner, pr.startX, pr.startY, false);
        }
      }
    }

    _applyDamage(target, dmg, attackerOwner, srcX, srcY, knockback) {
      if (!target || target.hp <= 0 || target.incapacitated) return;
      target.hp -= dmg;
      target.hitFlash = 1.0;

      // Knockback push on infantry from Falconet explosions!
      if (knockback && target.entityKind === 'unit' && NS.UNITS[target.type].tags.includes('infantry')) {
        const ang = Math.atan2(target.y - srcY, target.x - srcX);
        const nx = target.x + Math.cos(ang) * 0.95;
        const ny = target.y + Math.sin(ang) * 0.95;
        if (this.isPointWalkable(nx, ny)) {
          target.x = nx;
          target.y = ny;
        }
      }

      // Alert human player if under attack
      if (target.owner === 0 && attackerOwner !== 0) {
        const p0 = this.players[0];
        if (this.time - p0.lastAttackAlert > 14) {
          p0.lastAttackAlert = this.time;
          NS.sound.play('alert');
          this.notify('Ваша колония под атакой!', 'danger');
        }
      }

      // Handle Explorer incapacitation instead of death!
      if (target.entityKind === 'unit' && NS.UNITS[target.type].isHero && target.hp <= 0) {
        target.hp = 1;
        target.incapacitated = true;
        target.state = 'incapacitated';
        target.path = [];
        if (target.owner === 0) {
          NS.sound.play('alert');
          this.notify('Ваш Исследователь ранен! Подведите союзника или выкупите его в Ратуше.', 'danger');
        }
        return;
      }

      if (target.hp <= 0) {
        target.hp = 0;
        if (attackerOwner >= 0) {
          const xp = target.entityKind === 'building'
            ? (NS.BUILDINGS[target.type].xpKill || 50)
            : (NS.UNITS[target.type].xpKill || 12);
          this.addXP(attackerOwner, xp, target.x, target.y - 0.5);
          if (target.entityKind === 'unit') this.players[attackerOwner].stats.enemiesKilled++;
        }
        if (target.owner >= 0 && target.entityKind === 'unit') {
          this.players[target.owner].stats.unitsLost++;
        }

        // Building Havok-style destruction burst!
        if (target.entityKind === 'building') {
          this._spawnBuildingCollapse(target);
        }
      }
    }

    _spawnBuildingCollapse(b) {
      if (this.isPointVisible(b.x, b.y)) {
        NS.sound.play('explosion', 1.0);
        this.cameraShake = Math.min(10, this.cameraShake + 5.5);
      }
      this.craters.push({ x: b.x, y: b.y, r: b.size * 0.9, life: 45 });
      for (let i = 0; i < 26; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.4 + Math.random() * 4.0;
        this.particles.push({
          kind: i < 14 ? 'debris' : i < 20 ? 'smoke' : 'fire',
          x: b.x + (Math.random() - 0.5) * b.size,
          y: b.y + (Math.random() - 0.5) * b.size,
          z: 12 + Math.random() * 18,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          vz: 26 + Math.random() * 45,
          life: i < 20 ? 1.5 : 0.55,
          maxLife: i < 20 ? 1.5 : 0.55,
          size: i < 14 ? 5.5 : 14,
          color: i < 8 ? '#7a5230' : i < 14 ? '#a34832' : i < 20 ? 'rgba(60,55,50,0.72)' : '#ff8528',
        });
      }
    }

    _cleanupDead() {
      let popChanged = false;
      this.units = this.units.filter((u) => {
        if (u.hp <= 0 && !u.incapacitated) {
          popChanged = true;
          return false;
        }
        return true;
      });
      this.buildings = this.buildings.filter((b) => {
        if (b.hp <= 0) {
          popChanged = true;
          if (b.socketId) {
            const sock = this.map.tradeSockets.find((s) => s.id === b.socketId);
            if (sock) sock.buildingId = null;
          }
          return false;
        }
        return true;
      });
      if (popChanged) {
        this.recalcPop(0);
        this.recalcPop(1);
      }
    }

    // -------------------------------------------------------------------------
    // Movement & Separation Helpers
    // -------------------------------------------------------------------------
    _followPath(u, speed, dt) {
      if (!u.path || u.path.length === 0) return true;
      const wp = u.path[0];
      const dx = wp.x - u.x;
      const dy = wp.y - u.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.35) {
        u.path.shift();
        return u.path.length === 0;
      }
      this._moveToward(u, wp.x, wp.y, speed, dt);
      return false;
    }

    _moveToward(u, tx, ty, speed, dt) {
      const dx = tx - u.x;
      const dy = ty - u.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.01) return;
      const step = Math.min(dist, speed * dt);
      const nx = u.x + (dx / dist) * step;
      const ny = u.y + (dy / dist) * step;
      u.facing = Math.atan2(dy, dx);
      u.animPhase += dt * speed * 2.6;
      if (this.isPointWalkable(nx, ny)) {
        u.x = nx;
        u.y = ny;
      } else {
        // Slide along walkable axis
        if (this.isPointWalkable(nx, u.y)) u.x = nx;
        else if (this.isPointWalkable(u.x, ny)) u.y = ny;
      }
    }

    _applySeparation(dt) {
      const n = this.units.length;
      for (let i = 0; i < n; i++) {
        const a = this.units[i];
        if (a.incapacitated) continue;
        let px = 0;
        let py = 0;
        for (let j = i + 1; j < n; j++) {
          const b = this.units[j];
          if (b.incapacitated) continue;
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const minD = a.radius + b.radius + 0.14;
          const dSq = dx * dx + dy * dy;
          if (dSq < minD * minD && dSq > 0.00001) {
            const d = Math.sqrt(dSq);
            const push = ((minD - d) / minD) * 2.4 * dt;
            const ux = (dx / d) * push;
            const uy = (dy / d) * push;
            px += ux; py += uy;
            const bnx = b.x - ux;
            const bny = b.y - uy;
            if (this.isPointWalkable(bnx, bny)) { b.x = bnx; b.y = bny; }
          }
        }
        // Push out of buildings
        for (const bld of this.buildings) {
          const dx = a.x - bld.x;
          const dy = a.y - bld.y;
          const minD = a.radius + bld.size * 0.72;
          const dSq = dx * dx + dy * dy;
          if (dSq < minD * minD && dSq > 0.0001) {
            const d = Math.sqrt(dSq);
            const push = (minD - d) * 0.65;
            px += (dx / d) * push;
            py += (dy / d) * push;
          }
        }
        if (px !== 0 || py !== 0) {
          const nx = a.x + px;
          const ny = a.y + py;
          if (this.isPointWalkable(nx, ny)) { a.x = nx; a.y = ny; }
        }
      }
    }

    _updateVFX(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.life -= dt;
        if (pt.life <= 0) { this.particles.splice(i, 1); continue; }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z += pt.vz * dt;
        if (pt.kind === 'debris') {
          pt.vz -= 95 * dt;
          if (pt.z < 0) { pt.z = 0; pt.vx *= 0.4; pt.vy *= 0.4; pt.vz *= -0.3; }
        }
      }
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.life -= dt;
        ft.z += 18 * dt;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }
      for (let i = this.commandPulses.length - 1; i >= 0; i--) {
        this.commandPulses[i].life -= dt;
        if (this.commandPulses[i].life <= 0) this.commandPulses.splice(i, 1);
      }
      for (let i = this.craters.length - 1; i >= 0; i--) {
        this.craters[i].life -= dt;
        if (this.craters[i].life <= 0) this.craters.splice(i, 1);
      }
    }

    // -------------------------------------------------------------------------
    // Query & Fog of War
    // -------------------------------------------------------------------------
    findEntityById(id) {
      if (!id) return null;
      return this.units.find((u) => u.id === id) || this.buildings.find((b) => b.id === id) || null;
    }

    _findNearestEnemy(u, maxRange, unitsOnly = false) {
      let best = null;
      let bestD = maxRange;
      for (const other of this.units) {
        if (other.owner === u.owner || other.incapacitated || other.hp <= 0) continue;
        // Don't auto-aggro neutral guardians from afar unless close
        if (other.owner === -1 && Math.hypot(other.x - u.x, other.y - u.y) > 5.5) continue;
        const d = Math.hypot(other.x - u.x, other.y - u.y);
        if (d < bestD) { bestD = d; best = other; }
      }
      if (!best && !unitsOnly) {
        for (const b of this.buildings) {
          if (b.owner === u.owner || b.hp <= 0) continue;
          const d = Math.hypot(b.x - u.x, b.y - u.y) - b.size * 0.5;
          if (d < bestD) { bestD = d; best = b; }
        }
      }
      return best;
    }

    _findNearestResource(x, y, kind, maxRange = 20) {
      let best = null;
      let bestD = maxRange;
      for (const r of this.map.resources) {
        if (r.amount <= 0) continue;
        if (kind && r.kind !== kind) continue;
        const d = Math.hypot(r.x - x, r.y - y);
        if (d < bestD) { bestD = d; best = r; }
      }
      return best;
    }

    updateFog() {
      const W = this.map.width;
      const H = this.map.height;
      const fog = this.fog;
      for (let i = 0; i < fog.length; i++) {
        if (fog[i] === 2) fog[i] = 1;
      }

      const reveal = (cx, cy, radius) => {
        const r2 = radius * radius;
        const x0 = Math.max(0, Math.floor(cx - radius));
        const x1 = Math.min(W - 1, Math.ceil(cx + radius));
        const y0 = Math.max(0, Math.floor(cy - radius));
        const y1 = Math.min(H - 1, Math.ceil(cy + radius));
        for (let y = y0; y <= y1; y++) {
          const dy = y + 0.5 - cy;
          const row = y * W;
          for (let x = x0; x <= x1; x++) {
            const dx = x + 0.5 - cx;
            if (dx * dx + dy * dy <= r2) fog[row + x] = 2;
          }
        }
      };

      for (const u of this.units) {
        if (u.owner === 0) reveal(u.x, u.y, NS.UNITS[u.type].sight || 8);
      }
      for (const b of this.buildings) {
        if (b.owner === 0) reveal(b.x, b.y, NS.BUILDINGS[b.type].sight || 8);
      }
    }

    isPointVisible(x, y) {
      const tx = Math.floor(x);
      const ty = Math.floor(y);
      if (tx < 0 || ty < 0 || tx >= this.map.width || ty >= this.map.height) return false;
      return this.fog[ty * this.map.width + tx] === 2;
    }

    isPointExplored(x, y) {
      const tx = Math.floor(x);
      const ty = Math.floor(y);
      if (tx < 0 || ty < 0 || tx >= this.map.width || ty >= this.map.height) return false;
      return this.fog[ty * this.map.width + tx] >= 1;
    }

    _checkVictory() {
      if (this.time < 5) return;
      const p0Tc = this.buildings.some((b) => b.owner === 0 && b.type === 'town_center');
      const p1Tc = this.buildings.some((b) => b.owner === 1 && b.type === 'town_center');
      const p0Any = this.buildings.some((b) => b.owner === 0);
      const p1Any = this.buildings.some((b) => b.owner === 1);

      if (!p1Tc || !p1Any) {
        this.gameOver = true;
        this.winner = 0;
        NS.sound.play('victory');
        if (this.onGameOver) this.onGameOver(0);
      } else if (!p0Tc || !p0Any) {
        this.gameOver = true;
        this.winner = 1;
        NS.sound.play('defeat');
        if (this.onGameOver) this.onGameOver(1);
      }
    }
  }

  NS.GameEngine = GameEngine;
})(window.AOE3);
