/* ============================================================================
 * AGE OF EMPIRES III: REMASTERED DEMO — New World Frontier Map Generator
 * Generates isometric terrain, river + fords, Trade Route, forests, mines,
 * huntable bison herds, berries, and guarded frontier Treasures.
 * ============================================================================ */
window.AOE3 = window.AOE3 || {};

(function (NS) {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function valueNoise2D(x, y, seed) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const hash = (ix, iy) => {
      let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
      n = (n ^ (n >>> 13)) * 1274126177;
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };
    const a = hash(xi, yi);
    const b = hash(xi + 1, yi);
    const c = hash(xi, yi + 1);
    const d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  function fbm(x, y, seed) {
    return (
      valueNoise2D(x * 0.08, y * 0.08, seed) * 0.55 +
      valueNoise2D(x * 0.19, y * 0.19, seed + 17) * 0.3 +
      valueNoise2D(x * 0.41, y * 0.41, seed + 53) * 0.15
    );
  }

  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    const cx = x1 + t * dx;
    const cy = y1 + t * dy;
    return Math.hypot(px - cx, py - cy);
  }

  NS.generateMap = function (seed) {
    const W = NS.MAP_W;
    const H = NS.MAP_H;
    const T = NS.TERRAIN;
    const rng = mulberry32(seed || 1776);

    const tiles = new Uint8Array(W * H);
    const elevation = new Float32Array(W * H);
    const deco = []; // flowers, stones, tufts

    // Base anchors
    const p0Base = { x: 17, y: 67 };
    const p1Base = { x: 67, y: 17 };

    // Trade Route polyline across the frontier (runs SW-ish -> center ford -> NE-ish)
    const tradeRoute = [
      { x: 4, y: 40 },
      { x: 16, y: 46 },
      { x: 29, y: 51 },
      { x: 42, y: 42 },
      { x: 55, y: 33 },
      { x: 68, y: 38 },
      { x: 80, y: 44 },
    ];

    const tradeSockets = [
      { id: 'tp_0', x: 29, y: 48.2, buildingId: null },
      { id: 'tp_1', x: 55, y: 35.8, buildingId: null },
    ];

    // Three river fords along the diagonal river (x ~= y with gentle meander)
    const fords = [
      { x: 26, y: 26, r: 4.3 },
      { x: 42, y: 42, r: 4.8 },
      { x: 58, y: 58, r: 4.3 },
    ];

    const riverCenterOffset = (u) => Math.sin(u * 0.14 + 0.6) * 3.4 + Math.cos(u * 0.07) * 1.6;

    // 1. Generate terrain & elevation
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = y * W + x;
        const n = fbm(x, y, seed || 1776);
        let elev = n * 1.1;

        // Keep bases flat and verdant
        const d0 = Math.hypot(x - p0Base.x, y - p0Base.y);
        const d1 = Math.hypot(x - p1Base.x, y - p1Base.y);
        if (d0 < 15) elev *= 0.35 + (d0 / 15) * 0.65;
        if (d1 < 15) elev *= 0.35 + (d1 / 15) * 0.65;

        let t = n > 0.56 ? T.MEADOW : T.GRASS;
        if (n < 0.31) t = T.DIRT;
        if (elev > 0.82 && d0 > 18 && d1 > 18) t = T.HILL;

        // Diagonal meandering river (x - y near curve)
        const u = (x + y) * 0.5;
        const riverShift = riverCenterOffset(u);
        const riverDist = Math.abs((x - y) - riverShift) * 0.707;

        let onFord = false;
        for (const f of fords) {
          if (Math.hypot(x - f.x, y - f.y) < f.r) {
            onFord = true;
            break;
          }
        }

        if (riverDist < 2.25) {
          t = onFord ? T.FORD : T.WATER;
          elev = onFord ? 0.12 : 0.0;
        } else if (riverDist < 3.45) {
          t = T.SAND;
          elev = 0.18;
        }

        // Trade Route dirt road
        let roadDist = 999;
        for (let i = 0; i < tradeRoute.length - 1; i++) {
          const d = distToSegment(x, y, tradeRoute[i].x, tradeRoute[i].y, tradeRoute[i + 1].x, tradeRoute[i + 1].y);
          if (d < roadDist) roadDist = d;
        }
        if (roadDist < 1.35 && t !== T.WATER) {
          t = t === T.FORD ? T.FORD : T.ROAD;
        }

        tiles[idx] = t;
        elevation[idx] = elev;

        // Subtle decorative details
        if ((t === T.GRASS || t === T.MEADOW) && rng() < 0.085) {
          deco.push({
            x: x + 0.15 + rng() * 0.7,
            y: y + 0.15 + rng() * 0.7,
            kind: rng() < 0.55 ? 'flower' : rng() < 0.85 ? 'tuft' : 'pebble',
            color: rng() < 0.5 ? '#f5d96b' : rng() < 0.8 ? '#f2f0e6' : '#d87654',
            scale: 0.7 + rng() * 0.6,
          });
        }
      }
    }

    const isWalkableTile = (tx, ty) => {
      const ix = Math.floor(tx);
      const iy = Math.floor(ty);
      if (ix < 1 || iy < 1 || ix >= W - 1 || iy >= H - 1) return false;
      return tiles[iy * W + ix] !== T.WATER;
    };

    const resources = [];
    let nextResId = 1;

    const addResource = (kind, x, y, amount, extra = {}) => {
      if (!isWalkableTile(x, y)) return null;
      const tile = tiles[Math.floor(y) * W + Math.floor(x)];
      if (tile === T.WATER || tile === T.FORD) return null;
      const r = {
        id: 'res_' + nextResId++,
        kind, // 'tree', 'mine', 'bison', 'berries', 'crate'
        resType: kind === 'tree' ? 'wood' : kind === 'mine' ? 'coin' : kind === 'crate' ? extra.resType : 'food',
        x,
        y,
        amount,
        maxAmount: amount,
        radius: kind === 'mine' ? 1.15 : kind === 'tree' ? 0.55 : kind === 'bison' ? 0.48 : 0.62,
        variant: Math.floor(rng() * 3),
        seed: rng() * 100,
        wanderTimer: rng() * 4,
        vx: 0,
        vy: 0,
        ...extra,
      };
      resources.push(r);
      return r;
    };

    const isClearForPlacement = (x, y, minDistFromBase = 0) => {
      if (x < 3 || y < 3 || x > W - 4 || y > H - 4) return false;
      const t = tiles[Math.floor(y) * W + Math.floor(x)];
      if (t === T.WATER || t === T.FORD || t === T.ROAD) return false;
      if (minDistFromBase > 0) {
        if (Math.hypot(x - p0Base.x, y - p0Base.y) < minDistFromBase) return false;
        if (Math.hypot(x - p1Base.x, y - p1Base.y) < minDistFromBase) return false;
      }
      for (const s of tradeSockets) {
        if (Math.hypot(x - s.x, y - s.y) < 4.5) return false;
      }
      for (const r of resources) {
        if (Math.hypot(x - r.x, y - r.y) < r.radius + 0.95) return false;
      }
      return true;
    };

    // 2. Guaranteed symmetric starting resources around both bases
    const spawnBaseResources = (base, dirX, dirY) => {
      // Starting Silver Mine
      addResource('mine', base.x + dirX * 7.2, base.y + dirY * 1.5, 2500);
      // Secondary Silver Mine slightly further
      addResource('mine', base.x - dirX * 3.5, base.y + dirY * 10.5, 2200);
      // Berry bushes
      addResource('berries', base.x - dirX * 6.0, base.y - dirY * 2.5, 650);
      addResource('berries', base.x - dirX * 7.2, base.y - dirY * 1.2, 650);
      // Huntable Bison herd (5 animals, 420 food each)
      const herdX = base.x + dirX * 3.0;
      const herdY = base.y - dirY * 8.0;
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2 + rng() * 0.5;
        addResource('bison', herdX + Math.cos(ang) * 1.7, herdY + Math.sin(ang) * 1.4, 420);
      }
      // Starting forest cluster near base (16 trees)
      const forestAnchors = [
        { x: base.x - dirX * 8.5, y: base.y + dirY * 5.5 },
        { x: base.x + dirX * 8.5, y: base.y - dirY * 6.5 },
      ];
      for (const fa of forestAnchors) {
        for (let i = 0; i < 11; i++) {
          const tx = fa.x + (rng() - 0.5) * 6.5;
          const ty = fa.y + (rng() - 0.5) * 6.5;
          if (isClearForPlacement(tx, ty, 6.2)) {
            addResource('tree', tx, ty, 320);
          }
        }
      }
    };

    spawnBaseResources(p0Base, 1, -1);
    spawnBaseResources(p1Base, -1, 1);

    // 3. Contested mid-map Silver Mines & Bison Herds
    const contestedMines = [
      { x: 16, y: 31 },
      { x: 53, y: 68 },
      { x: 35, y: 63 },
      { x: 49, y: 21 },
    ];
    for (const cm of contestedMines) {
      if (isClearForPlacement(cm.x, cm.y, 12)) {
        addResource('mine', cm.x, cm.y, 3000);
      }
    }

    const midHerds = [
      { x: 24, y: 39 },
      { x: 60, y: 45 },
      { x: 42, y: 66 },
      { x: 42, y: 18 },
    ];
    for (const mh of midHerds) {
      for (let i = 0; i < 4; i++) {
        const hx = mh.x + (rng() - 0.5) * 3.2;
        const hy = mh.y + (rng() - 0.5) * 3.2;
        if (isClearForPlacement(hx, hy, 12)) {
          addResource('bison', hx, hy, 420);
        }
      }
    }

    // 4. Frontier Treasures (6 symmetric/rich spots)
    const treasureSpots = [
      { x: 11, y: 48, tplIdx: 1 },
      { x: 32, y: 72, tplIdx: 2 },
      { x: 22, y: 20, tplIdx: 0 },
      { x: 62, y: 64, tplIdx: 4 },
      { x: 52, y: 12, tplIdx: 3 },
      { x: 73, y: 36, tplIdx: 5 },
    ];

    const treasures = [];
    treasureSpots.forEach((sp, i) => {
      const tpl = NS.TREASURE_TEMPLATES[sp.tplIdx % NS.TREASURE_TEMPLATES.length];
      let tx = sp.x;
      let ty = sp.y;
      // Nudge if accidentally on water
      for (let tries = 0; tries < 10 && !isClearForPlacement(tx, ty, 11); tries++) {
        tx += (rng() - 0.5) * 3;
        ty += (rng() - 0.5) * 3;
      }
      treasures.push({
        id: 'tr_' + (i + 1),
        x: tx,
        y: ty,
        name: tpl.name,
        reward: tpl.reward,
        xp: tpl.xp,
        icon: tpl.icon,
        guardianTypes: tpl.guardians.slice(),
        guardianIds: [],
        claimed: false,
      });
    });

    // 5. Lush Colonial Pine & Oak Forest Groves across the frontier
    const groveCenters = [
      { x: 9, y: 74, r: 5.5, n: 18 },
      { x: 75, y: 10, r: 5.5, n: 18 },
      { x: 8, y: 24, r: 5.2, n: 16 },
      { x: 76, y: 60, r: 5.2, n: 16 },
      { x: 35, y: 12, r: 4.8, n: 15 },
      { x: 49, y: 72, r: 4.8, n: 15 },
      { x: 15, y: 56, r: 3.6, n: 9 },
      { x: 69, y: 28, r: 3.6, n: 9 },
      { x: 34, y: 33, r: 3.5, n: 8 },
      { x: 50, y: 51, r: 3.5, n: 8 },
      { x: 24, y: 60, r: 3.2, n: 7 },
      { x: 60, y: 24, r: 3.2, n: 7 },
    ];

    for (const g of groveCenters) {
      for (let i = 0; i < g.n; i++) {
        const a = rng() * Math.PI * 2;
        const d = Math.sqrt(rng()) * g.r;
        const tx = g.x + Math.cos(a) * d;
        const ty = g.y + Math.sin(a) * d;
        let nearTreasure = false;
        for (const tr of treasures) {
          if (Math.hypot(tx - tr.x, ty - tr.y) < 3.4) nearTreasure = true;
        }
        if (!nearTreasure && isClearForPlacement(tx, ty, 8.8)) {
          addResource('tree', tx, ty, 320);
        }
      }
    }

    return {
      width: W,
      height: H,
      seed: seed || 1776,
      tiles,
      elevation,
      deco,
      p0Base,
      p1Base,
      tradeRoute,
      tradeSockets,
      fords,
      resources,
      treasures,
    };
  };
})(window.AOE3);
