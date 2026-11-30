/* ============================================================================
 * AGE OF EMPIRES III: REMASTERED DEMO — Skirmish AI Commander
 * Manages colonial economy, age-ups, Home City cards, army production & raids
 * ============================================================================ */
window.AOE3 = window.AOE3 || {};

(function (NS) {
  'use strict';

  class SkirmishAI {
    constructor(engine, owner = 1) {
      this.engine = engine;
      this.owner = owner;
      this.diff = NS.DIFFICULTIES[engine.difficultyId] || NS.DIFFICULTIES.medium;
      this.thinkTimer = 1.2;
      this.attackTimer = this.diff.attackInterval * 0.85;
      this.waveCount = 0;
    }

    update(dt) {
      const eng = this.engine;
      if (eng.paused || eng.gameOver) return;
      const scaledDt = Math.min(dt, 0.05) * eng.speed;
      this.thinkTimer -= scaledDt;
      this.attackTimer -= scaledDt;

      if (this.thinkTimer <= 0) {
        this.thinkTimer = 2.0;
        this._think();
      }

      if (this.attackTimer <= 0) {
        this.attackTimer = this.diff.attackInterval;
        this._launchWave();
      }
    }

    _think() {
      const eng = this.engine;
      const p = eng.players[this.owner];
      const tc = eng.getTownCenter(this.owner);
      if (!tc) return;

      const myUnits = eng.units.filter((u) => u.owner === this.owner);
      const myBuildings = eng.buildings.filter((b) => b.owner === this.owner);
      const settlers = myUnits.filter((u) => u.type === 'settler');
      const military = myUnits.filter((u) => u.type !== 'settler' && u.type !== 'explorer' && !u.incapacitated);

      // 1. Defend base if enemy units are near TC
      const threats = eng.units.filter(
        (u) => u.owner === 0 && !u.incapacitated && Math.hypot(u.x - tc.x, u.y - tc.y) < 18
      );
      if (threats.length > 0 && military.length > 0) {
        const idleMil = military.filter((u) => u.state === 'idle' || u.state === 'move');
        if (idleMil.length > 0) {
          eng.orderAttack(idleMil, threats[0]);
        }
      }

      // 2. Assign idle settlers across Crates -> Food / Wood / Coin
      this._assignEconomy(settlers, tc, p);

      // 3. Train Settlers up to target count
      const targetVillagers = this.diff.id === 'easy' ? 10 : this.diff.id === 'medium' ? 14 : 18;
      if (settlers.length + tc.trainQueue.length < targetVillagers && p.popUsed < p.popCap) {
        if (p.res.food >= 100 && (!p.ageUp || p.res.food >= 300)) {
          eng.queueUnit(tc, 'settler');
        }
      }

      // 4. Send Home City shipments whenever available!
      if (p.shipmentsAvailable > 0) {
        this._pickHomeCityCard(p);
      }

      // 5. Build Houses when close to pop cap
      const buildingHouse = myBuildings.some((b) => b.type === 'house' && !b.built);
      if (p.popCap - p.popUsed <= 3 && p.popCap < NS.POP_HARD_CAP && !buildingHouse) {
        const houseCost = eng.getBuildingCost('house', this.owner);
        if (eng.canAfford(this.owner, houseCost)) {
          this._buildNearBase('house', tc, settlers);
        }
      }

      // 6. Advance Ages!
      if (!p.ageUp && p.age === 1 && eng.time >= this.diff.age2Time * 0.65 && eng.canAfford(this.owner, NS.AGES[1].cost)) {
        eng.startAgeUp(this.owner, 'quartermaster');
      } else if (!p.ageUp && p.age === 2 && eng.time >= this.diff.age3Time * 0.72 && eng.canAfford(this.owner, NS.AGES[2].cost)) {
        eng.startAgeUp(this.owner, 'adventurer');
      }

      // 7. Build Production & Eco Buildings
      const hasBarracks = myBuildings.some((b) => b.type === 'barracks');
      const hasStable = myBuildings.some((b) => b.type === 'stable');
      const hasMill = myBuildings.some((b) => b.type === 'mill');
      const hasOutpost = myBuildings.some((b) => b.type === 'outpost');
      const hasFoundry = myBuildings.some((b) => b.type === 'foundry');

      if (p.age >= 2 && !hasBarracks && p.res.wood >= 200) {
        this._buildNearBase('barracks', tc, settlers, -5.5, 4.5);
      } else if (p.age >= 2 && !hasStable && p.res.wood >= 200) {
        this._buildNearBase('stable', tc, settlers, -3.0, 6.5);
      } else if (p.age >= 2 && !hasOutpost && p.res.wood >= 240) {
        this._buildNearBase('outpost', tc, settlers, -8.2, 6.5);
      } else if (p.age >= 2 && !hasMill && p.res.wood >= 300 && eng.time > 140) {
        this._buildNearBase('mill', tc, settlers, 4.5, -4.5);
      } else if (p.age >= 3 && !hasFoundry && p.res.wood >= 300) {
        this._buildNearBase('foundry', tc, settlers, -6.5, 1.5);
      }

      // 8. Train Colonial Army
      if (p.age >= 2 && military.length < this.diff.maxArmy) {
        const barracks = myBuildings.find((b) => b.type === 'barracks' && b.built);
        const stable = myBuildings.find((b) => b.type === 'stable' && b.built);
        const foundry = myBuildings.find((b) => b.type === 'foundry' && b.built);

        if (barracks && barracks.trainQueue.length < 2) {
          const r = Math.random();
          if (p.age >= 3 && r < 0.34 && eng.canAfford(this.owner, NS.UNITS.skirmisher.cost)) {
            eng.queueUnit(barracks, 'skirmisher');
          } else if (r < 0.78 && eng.canAfford(this.owner, NS.UNITS.musketeer.cost)) {
            eng.queueUnit(barracks, 'musketeer');
          } else if (eng.canAfford(this.owner, NS.UNITS.pikeman.cost)) {
            eng.queueUnit(barracks, 'pikeman');
          }
        }
        if (stable && stable.trainQueue.length < 2 && eng.canAfford(this.owner, NS.UNITS.hussar.cost)) {
          eng.queueUnit(stable, 'hussar');
        }
        if (foundry && foundry.trainQueue.length < 1 && eng.canAfford(this.owner, NS.UNITS.falconet.cost)) {
          eng.queueUnit(foundry, 'falconet');
        }
      }

      // 9. Explorer builds Trading Post if safe and rich
      const exp = myUnits.find((u) => u.type === 'explorer' && !u.incapacitated && u.state === 'idle');
      if (exp && p.res.wood >= 240) {
        const freeSock = eng.map.tradeSockets.find((s) => !s.buildingId && Math.hypot(s.x - tc.x, s.y - tc.y) < 30);
        if (freeSock) {
          eng.placeBuildingOrder('trading_post', this.owner, freeSock.x, freeSock.y, [exp]);
        }
      }
    }

    _assignEconomy(settlers, tc, p) {
      const eng = this.engine;
      // Count current gatherers by resource
      let onFood = 0, onWood = 0, onCoin = 0;
      const idle = [];
      for (const s of settlers) {
        if (s.state === 'idle') {
          idle.push(s);
        } else if (s.state === 'gather_mill') {
          onFood++;
        } else if (s.state === 'gather') {
          const r = eng.map.resources.find((x) => x.id === s.targetResId);
          if (r) {
            if (r.resType === 'food') onFood++;
            else if (r.resType === 'wood') onWood++;
            else onCoin++;
          } else {
            idle.push(s);
          }
        }
      }

      // First grab nearby crates!
      const crate = eng._findNearestResource(tc.x, tc.y, 'crate', 12);
      if (crate && idle.length > 0) {
        eng.orderGather([idle.shift()], crate);
      }

      for (const s of idle) {
        // Desired ratio: ~45% food, ~30% wood, ~25% coin (more coin in Age 2+)
        const wantCoin = p.age === 1 ? 0.15 : 0.30;
        const wantWood = 0.30;
        const total = Math.max(1, onFood + onWood + onCoin);
        let chosen = 'food';
        if (onCoin / total < wantCoin) chosen = 'coin';
        else if (onWood / total < wantWood) chosen = 'wood';

        if (chosen === 'food') {
          const foodRes =
            eng._findNearestResource(tc.x, tc.y, 'bison', 22) ||
            eng._findNearestResource(tc.x, tc.y, 'berries', 22);
          if (foodRes) {
            eng.orderGather([s], foodRes);
            onFood++;
          } else {
            const mill = eng.buildings.find((b) => b.owner === this.owner && b.type === 'mill' && b.built);
            if (mill) { eng.orderWorkMill([s], mill); onFood++; }
          }
        } else if (chosen === 'wood') {
          const tree = eng._findNearestResource(tc.x, tc.y, 'tree', 26);
          if (tree) { eng.orderGather([s], tree); onWood++; }
        } else {
          const mine = eng._findNearestResource(tc.x, tc.y, 'mine', 28);
          if (mine) { eng.orderGather([s], mine); onCoin++; }
        }
      }
    }

    _buildNearBase(type, tc, settlers, ox = 0, oy = 0) {
      const eng = this.engine;
      const builder = settlers.find((s) => s.state === 'idle') || settlers[0];
      if (!builder) return;
      const baseX = tc.x + (ox || (Math.random() - 0.5) * 11);
      const baseY = tc.y + (oy || (Math.random() - 0.5) * 11);
      for (let tries = 0; tries < 14; tries++) {
        const ang = (tries / 14) * Math.PI * 2;
        const r = tries === 0 ? 0 : 2.5 + tries * 0.65;
        const x = baseX + Math.cos(ang) * r;
        const y = baseY + Math.sin(ang) * r;
        const chk = eng.canPlaceBuilding(type, this.owner, x, y);
        if (chk.ok) {
          eng.placeBuildingOrder(type, this.owner, chk.snapX, chk.snapY, [builder]);
          return;
        }
      }
    }

    _pickHomeCityCard(p) {
      const priority = [
        'hc_2_falconets',
        'hc_8_musk',
        'hc_5_musk',
        'hc_4_hussar',
        'hc_3_settlers',
        'hc_300_wood',
        'hc_700_coin',
        'hc_eco_charter',
        'hc_wood_trickle',
        'hc_1000_coin',
      ];
      for (const cid of priority) {
        const card = NS.HOME_CITY_CARDS.find((c) => c.id === cid);
        if (card && p.age >= card.age && !p.sentCards.has(cid)) {
          this.engine.sendHomeCityCard(this.owner, cid);
          return;
        }
      }
    }

    _launchWave() {
      const eng = this.engine;
      const p0Tc = eng.getTownCenter(0) || eng.buildings.find((b) => b.owner === 0);
      if (!p0Tc) return;
      const military = eng.units.filter(
        (u) => u.owner === this.owner && u.type !== 'settler' && u.type !== 'explorer' && !u.incapacitated
      );
      const minWave = this.diff.id === 'easy' ? 4 : this.diff.id === 'medium' ? 6 : 8;
      if (military.length < minWave) return;
      this.waveCount++;
      eng.orderMove(military, p0Tc.x + (Math.random() - 0.5) * 4, p0Tc.y + (Math.random() - 0.5) * 4, true);
    }
  }

  NS.SkirmishAI = SkirmishAI;
})(window.AOE3);
