import test from 'node:test';
import assert from 'node:assert/strict';

import { BUILDINGS } from '../src/data/buildings.ts';
import { BRUSH_POWERS, BRUSH_POWER_LIST, CIVS } from '../src/data/civs.ts';
import type { BrushPowerId, SimSnapshot, UnitEntity, UnitKind } from '../src/data/types.ts';
import { UNITS } from '../src/data/units.ts';
import { GameSimulation } from '../src/sim/simulation.ts';

function cloneUnitAs(
  template: UnitEntity,
  id: number,
  kind: UnitKind,
  team: UnitEntity['team'],
  x: number,
  z: number,
): UnitEntity {
  const stats = UNITS[kind];
  return {
    ...template,
    id,
    kind,
    team,
    x,
    z,
    vx: 0,
    vz: 0,
    hp: stats.hp,
    maxHp: stats.hp,
    radius: stats.radius,
    stance: 'stand_ground',
    order: { kind: 'idle' },
    waypoints: [],
    buffTimer: 0,
    solarBuffTimer: 0,
    stealthTimer: 0,
    garrisonedInId: null,
    deathTimer: 0,
  };
}

test('BRUSH_POWERS.sunrise definition and BRUSH_POWER_LIST inclusion', () => {
  const sunrise = (BRUSH_POWERS as Record<string, (typeof BRUSH_POWERS)['bloom'] | undefined>).sunrise;
  assert.ok(sunrise, 'BRUSH_POWERS.sunrise must exist');
  assert.equal(sunrise.id, 'sunrise');
  assert.equal(sunrise.spiritCost, 75);
  assert.equal(sunrise.cooldown, 40);
  assert.equal(sunrise.radius, 16);
  assert.equal(sunrise.kanji, '日輪');
  assert.equal(sunrise.hotkey, 'V');
  assert.ok(
    BRUSH_POWER_LIST.some((p) => (p.id as string) === 'sunrise'),
    'BRUSH_POWER_LIST must include sunrise',
  );
});

test('castBrushPower sunrise reveals fog, heals/buffs allies, strips shinobi stealth, damages demons, and expires', () => {
  const sim = new GameSimulation({
    mode: 'skirmish',
    playerCiv: 'oda',
    aiCiv: 'takeda',
    playerCount: 2,
    startingAge: 1,
    difficulty: 'normal',
    seed: 777,
    revealMap: false,
  });
  const snap = sim.getSnapshot();
  const baseUnit = snap.units.find((u) => u.team === 0);
  assert.ok(baseUnit, 'Expected initial unit for team 0');

  // Target far from team 0's base/units so fog is initially unexplored/not visible
  const targetX = 0;
  const targetZ = 0;
  // Move any team 0 units away from (0,0) if needed and ensure fog is not visible at (0,0)
  for (const u of snap.units) {
    if (u.team === 0 && Math.hypot(u.x - targetX, u.z - targetZ) < 30) {
      u.x = -95;
      u.z = 95;
    }
  }
  sim.getFog().update(0.3, snap.units, snap.buildings, true);
  assert.equal(sim.getFog().isVisible(0, targetX, targetZ), false, 'Target must start in fog');

  let nextTestId = 900000;
  const ally = cloneUnitAs(baseUnit, nextTestId++, 'samurai', 0, targetX + 4, targetZ);
  ally.hp = ally.maxHp - 50;
  const enemyShinobi = cloneUnitAs(baseUnit, nextTestId++, 'shinobi', 1, targetX - 5, targetZ);
  enemyShinobi.stealthTimer = 9;
  const enemyDemon = cloneUnitAs(baseUnit, nextTestId++, 'demon_akuryo', 1, targetX, targetZ + 6);
  const demonInitialHp = enemyDemon.hp;
  snap.units.push(ally, enemyShinobi, enemyDemon);

  // Give team 0 enough spirit to cast sunrise
  snap.players[0].spirit = 120;
  sim.drainEvents();

  const expectedCost = Math.round(75 * CIVS.oda.modifiers.brushCostMultiplier);
  const castOk = sim.castBrushPower(0, 'sunrise' as BrushPowerId, targetX, targetZ);
  assert.equal(castOk, true, 'castBrushPower sunrise must return true');
  assert.equal(snap.players[0].spirit, 120 - expectedCost, 'Must deduct spirit cost');
  assert.equal(
    (snap.players[0].brushCooldowns as Record<string, number>).sunrise,
    40,
    'Must set sunrise cooldown to 40s',
  );

  // Heal +35 HP (clamped) & solarBuffTimer >= 10
  assert.equal(ally.hp, ally.maxHp - 50 + 35, 'Allied unit within 16m must heal +35 HP');
  assert.ok((ally.solarBuffTimer ?? 0) >= 10, 'Allied unit must receive solarBuffTimer >= 10');

  // Strip Shinobi stealth & damage hostile demon/shadow units by 45 spirit damage
  assert.equal(enemyShinobi.stealthTimer, 0, 'Hostile Shinobi stealthTimer must be stripped to 0');
  assert.ok(
    enemyDemon.hp <= demonInitialHp - 45,
    `Hostile demon must take 45 spirit damage (was ${demonInitialHp}, now ${enemyDemon.hp})`,
  );

  // Solar reveal beacon created & fog revealed on next sim.step(0.05)
  const snapWithBeacons = snap as SimSnapshot & {
    solarReveals?: Array<{ id: number; team: number; x: number; z: number; radius: number; remaining: number }>;
  };
  assert.equal(snapWithBeacons.solarReveals?.length, 1, 'Expected 1 solarReveals beacon');
  assert.equal(snapWithBeacons.solarReveals?.[0]?.remaining, 14);
  assert.equal(snapWithBeacons.solarReveals?.[0]?.radius, 20);
  assert.equal(snapWithBeacons.solarReveals?.[0]?.team, 0);

  const events = sim.drainEvents();
  assert.ok(
    events.some((e) => (e.type as string) === 'brush_sunrise' && e.team === 0),
    'Must emit brush_sunrise event',
  );

  // Move ally away so only the beacon reveals (0,0) on next step
  ally.x = -95;
  ally.z = 95;
  sim.step(0.05);
  assert.equal(sim.getFog().isVisible(0, targetX, targetZ), true, 'Fog at beacon center must be visible after step');

  // Advance 15s (300 steps of 0.05s) -> beacon expires
  for (let i = 0; i < 300; i++) {
    sim.step(0.05);
  }
  assert.equal(snapWithBeacons.solarReveals?.length ?? -1, 0, 'solarReveals must expire after 15s');
});

test('3-Torii Sacred Victory countdown starts, resets on contest, and wins after 180s uncontested', () => {
  const sim = new GameSimulation({
    mode: 'skirmish',
    playerCiv: 'oda',
    aiCiv: 'takeda',
    playerCount: 2,
    startingAge: 1,
    difficulty: 'normal',
    seed: 777,
  });
  const snap = sim.getSnapshot();
  const sites = snap.sacredSites ?? [];
  assert.equal(sites.length, 3, 'Expected 3 sacred sites on map');

  const template = snap.units.find((u) => u.team === 0);
  assert.ok(template, 'Expected template unit for team 0');

  // Keep team 1 alive via its TC so conquest victory does not trigger, but clear AI units/resources so AI doesn't interrupt
  for (const u of snap.units) {
    if (u.team === 1) u.hp = 0;
  }
  snap.players[1].resources = { wood: 0, food: 0, gold: 0, stone: 0 };

  let nextId = 910000;
  const capturers: UnitEntity[] = [];
  for (const site of sites) {
    const sohei = cloneUnitAs(template, nextId++, 'sohei', 0, site.x, site.z);
    snap.units.push(sohei);
    capturers.push(sohei);
  }

  sim.drainEvents();
  // Step until all 3 sites are captured (~10.5s for Sohei, allow up to 20s)
  for (let i = 0; i < 400; i++) {
    sim.step(0.05);
    if (sites.every((s) => s.ownerTeam === 0)) break;
  }
  assert.ok(sites.every((s) => s.ownerTeam === 0), 'All 3 sacred sites must be captured by team 0');

  // Step one more tick if countdown starts on capture or next update
  const extSnap = sim.getSnapshot() as SimSnapshot & {
    sacredVictoryTeam?: number | null;
    sacredVictoryTimer?: number;
    victoryReason?: 'conquest' | 'sacred' | null;
  };
  assert.equal(extSnap.sacredVictoryTeam, 0, 'sacredVictoryTeam must be 0');
  assert.ok(
    typeof extSnap.sacredVictoryTimer === 'number' &&
      extSnap.sacredVictoryTimer > 175 &&
      extSnap.sacredVictoryTimer <= 180,
    `sacredVictoryTimer must start at 180 and tick down (got ${extSnap.sacredVictoryTimer})`,
  );
  const startTimer = extSnap.sacredVictoryTimer;
  sim.step(0.05);
  const tickedSnap = sim.getSnapshot() as SimSnapshot & { sacredVictoryTimer?: number };
  assert.ok(
    typeof tickedSnap.sacredVictoryTimer === 'number' && tickedSnap.sacredVictoryTimer < startTimer,
    `sacredVictoryTimer must tick down on step (was ${startTimer}, now ${tickedSnap.sacredVictoryTimer})`,
  );
  const startEvents = sim.drainEvents();
  assert.ok(
    startEvents.some((e) => (e.type as string) === 'sacred_victory_started' && e.team === 0),
    'Must emit sacred_victory_started event',
  );

  // Contest site 0 with a hostile unit
  const contester = cloneUnitAs(template, nextId++, 'ashigaru', 1, sites[0]!.x, sites[0]!.z);
  snap.units.push(contester);
  sim.step(0.05);

  const contestedSnap = sim.getSnapshot() as SimSnapshot & {
    sacredVictoryTeam?: number | null;
    sacredVictoryTimer?: number;
  };
  assert.equal(contestedSnap.sacredVictoryTeam, null, 'Contesting 1 site must reset sacredVictoryTeam to null');
  assert.equal(contestedSnap.sacredVictoryTimer, 0, 'Contesting 1 site must reset sacredVictoryTimer to 0');
  const brokenEvents = sim.drainEvents();
  assert.ok(
    brokenEvents.some((e) => (e.type as string) === 'sacred_victory_broken'),
    'Must emit sacred_victory_broken event',
  );

  // Remove contester -> countdown restarts at 180 and wins after 180s
  contester.hp = 0;
  sim.step(0.05);
  const restartedSnap = sim.getSnapshot() as SimSnapshot & {
    sacredVictoryTeam?: number | null;
    sacredVictoryTimer?: number;
  };
  assert.equal(restartedSnap.sacredVictoryTeam, 0, 'Countdown must restart once uncontested');

  // Keep capturers on sites and step 180s (3605 steps of 0.05s)
  for (let i = 0; i < 3605; i++) {
    if (sim.getSnapshot().winner !== null) break;
    sim.step(0.05);
  }
  const finalSnap = sim.getSnapshot() as SimSnapshot & {
    victoryReason?: 'conquest' | 'sacred' | null;
  };
  assert.equal(finalSnap.winner, 0, 'Team 0 must win after holding all 3 sites uncontested for 180s');
  assert.equal(finalSnap.victoryReason, 'sacred', 'victoryReason must be sacred');
});

test('Regression guard: finite farm food amount and sandboxAddResources blocked in skirmish', () => {
  assert.equal(BUILDINGS.farm.farmFoodAmount, 300);

  const sim = new GameSimulation({
    mode: 'skirmish',
    playerCiv: 'oda',
    aiCiv: 'takeda',
    playerCount: 2,
    startingAge: 1,
    difficulty: 'normal',
    seed: 777,
  });
  const before = { ...sim.getSnapshot().players[0].resources };
  sim.sandboxAddResources(5000);
  const after = sim.getSnapshot().players[0].resources;
  assert.deepEqual(after, before, 'sandboxAddResources must do nothing in skirmish mode');
});

test('Training mode does not start Sacred Victory countdown when capturing all 3 Torii', () => {
  const sim = new GameSimulation({
    mode: 'training',
    playerCiv: 'oda',
    aiCiv: 'takeda',
    playerCount: 2,
    startingAge: 1,
    difficulty: 'normal',
    seed: 777,
    revealMap: true,
  });
  const snap = sim.getSnapshot();
  const sites = snap.sacredSites ?? [];
  assert.equal(sites.length, 3, 'Expected 3 sacred sites on map in training mode');

  const template = snap.units.find((u) => u.team === 0);
  assert.ok(template, 'Expected template unit for team 0');

  let nextId = 920000;
  for (const site of sites) {
    const sohei = cloneUnitAs(template, nextId++, 'sohei', 0, site.x, site.z);
    snap.units.push(sohei);
  }

  sim.drainEvents();
  for (let i = 0; i < 400; i++) {
    sim.step(0.05);
    if (sites.every((s) => s.ownerTeam === 0)) break;
  }
  assert.ok(sites.every((s) => s.ownerTeam === 0), 'All 3 sacred sites must be captured by team 0');

  // Step extra ticks after capture to ensure Sacred Victory countdown never starts
  for (let i = 0; i < 20; i++) {
    sim.step(0.05);
  }
  const extSnap = sim.getSnapshot() as SimSnapshot & {
    sacredVictoryTeam?: number | null;
    sacredVictoryTimer?: number;
  };
  assert.equal(extSnap.sacredVictoryTeam ?? null, null, 'sacredVictoryTeam must remain null in training mode');
  assert.equal(extSnap.sacredVictoryTimer ?? 0, 0, 'sacredVictoryTimer must remain 0 in training mode');
  assert.equal(extSnap.winner, null, 'winner must remain null in training mode');

  const events = sim.drainEvents();
  assert.equal(
    events.some((e) => (e.type as string) === 'sacred_victory_started'),
    false,
    'Must not emit sacred_victory_started in training mode',
  );
});
