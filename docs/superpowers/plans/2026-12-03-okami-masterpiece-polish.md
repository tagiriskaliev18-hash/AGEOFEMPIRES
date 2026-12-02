# ŌKAMI: Эпоха Сёгуната — Superpowers Masterpiece Polish Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` and `superpowers:test-driven-development` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Elevate the browser RTS *ŌKAMI: Эпоха Сёгуната* into an unmistakable, ultra-responsive Ōkami sumi-e strategy masterpiece with an interactive Celestial Brush ink-painting overlay, 4th Amaterasu Sunrise brush power, 3-Torii Sacred Victory countdown, radiant 3D solar VFX, and automated TDD verification.

**Architecture:**
- Simulation/data layer stays 100% deterministic in `game/src/sim/` and `game/src/data/`, synced cleanly over the existing compact-tuple `MultiplayerClient.ts` protocol without breaking `mp-server.mjs`.
- The interactive Celestial Brush experience lives in a dedicated, self-contained UI module (`game/src/ui/CelestialBrushOverlay.ts`) rendering tapered sumi-e brush strokes + kanji hanko stamps on a 2D overlay canvas with zero extra 3D draw calls.
- A repeatable Node `node:test` + `esbuild` TypeScript test runner (`game/scripts/run-tests.mjs` via `npm test`) enforces TDD RED → GREEN → REFACTOR across all new simulation features.

**Tech Stack:** TypeScript 5.8, Vite 6, Three.js 0.175, Web Audio API, HTML5 Canvas 2D, Node 22 (`node:test` + `esbuild`).

## Global Constraints
- **Zero Windows color emojis** anywhere in HUD, buttons, alerts, or canvas stamps (use crisp inline SVG, Japanese kanji, or custom icons).
- **`#hud-fps` remains hidden** in normal gameplay.
- **Zero browser console debug globals** (`window.__AOE_DEBUG__` stays removed; all `sandbox*` methods remain locked to offline training).
- **Never edit or commit `godot_remaster/` source code** (owned by peer session `a934a97f-2621-4c88-9b7a-e380c197e925`; only safe docs in `godot_remaster/docs/`).
- **Zero TypeScript errors (`npm run typecheck`) and clean `npm run build`**.
- **Multiplayer compatibility:** all new `SimSnapshot` / `PlayerState` fields must serialize cleanly in `MultiplayerClient.ts` without inflating delta size or breaking `mp-server.mjs`.

## Review Focus
1. **Pointer passthrough & right-click cancel on Celestial Brush Canvas:** `#brush-stroke-canvas` must have `pointer-events: none` (listening passively on `window` pointermove/pointerdown) so it NEVER blocks `InputController` ground raycasting, box selection, or right-click cancel.
2. **Multiplayer remote client safety:** `solarReveals` and `sacredVictoryTeam` / `sacredVictoryTimer` must be optional/defaulted safely on `CompactStateSync` and `SimSnapshot` so joining/rejoining mid-match never throws `undefined` errors.
3. **Training mode & Free Sandbox Sunrise casting:** Casting `sunrise` in Training mode (`isFreeSandbox`) must work cleanly with 1.5s CD and never permanently leak `solarReveals` entries (must expire cleanly when `remaining <= 0`).
4. **Sacred Victory edge cases:** Contesting ANY of the 3 Torii (2 teams present) or losing ownership of even 1 Torii must immediately pause/reset the 180s countdown without triggering a false victory; defeated teams cannot win via Sacred Victory.
5. **Key `4` conflict check:** Pressing `4` while units are selected vs when arming brush power must follow the exact same hotkey convention as `1`/`2`/`3` in `InputController.ts` (avoid breaking control groups `Ctrl+4` / `4`!).

---

### Task 1: Automated TDD Harness, 4th Celestial Brush Power (`sunrise`) & 3-Torii Sacred Victory

**Files:**
- Create: `game/scripts/run-tests.mjs`
- Create: `game/tests/okami-masterpiece.test.ts`
- Modify: `game/package.json` (add `"test": "node scripts/run-tests.mjs"`)
- Modify: `game/src/data/types.ts` (`BrushPowerId`, `SimEventType`, `SolarRevealBeacon`, `SimSnapshot.solarReveals`, `SimSnapshot.sacredVictoryTeam`, `SimSnapshot.sacredVictoryTimer`, `SimSnapshot.victoryReason`)
- Modify: `game/src/data/civs.ts` (`BRUSH_POWERS.sunrise`, `BRUSH_POWER_LIST`)
- Modify: `game/src/sim/fog.ts` (accept optional extra reveal beacons in `update(...)`)
- Modify: `game/src/sim/simulation.ts` (`castBrushPower` for `'sunrise'`, `solarReveals` decay, `updateSacredSites` 180s Sacred Victory countdown, `brushCooldowns.sunrise` init & tick)
- Modify: `game/src/net/MultiplayerClient.ts` (sync `brushCooldowns.sunrise`, `solarReveals`, `sacredVictoryTeam`, `sacredVictoryTimer`)

**Interfaces:**
- Produces:
  - `BrushPowerId = 'bloom' | 'thunder' | 'gale' | 'sunrise'`
  - `BRUSH_POWERS.sunrise`: `{ id: 'sunrise', name: 'Рассвет Аматэрасу', nameEn: 'Sunrise', kanji: '日輪', spiritCost: 75, cooldown: 40, radius: 16, hotkey: '4', iconPath: 'icons/brush_bloom.png', color: '#ffb838' }`
  - `SolarRevealBeacon = { id: number; team: TeamId; x: number; z: number; radius: number; remaining: number }`
  - `SimSnapshot`: adds `solarReveals?: SolarRevealBeacon[]`, `sacredVictoryTeam?: PlayableTeamId | null`, `sacredVictoryTimer?: number`, `victoryReason?: 'conquest' | 'sacred' | null`
  - `SimEventType`: adds `'brush_sunrise' | 'sacred_victory_started' | 'sacred_victory_broken'`
  - `FogOfWar.update(dt, units, buildings, revealAll?, extraBeacons?: ReadonlyArray<{ team: TeamId; x: number; z: number; radius: number }>)`

- [ ] **Step 1 (RED):** Create `game/scripts/run-tests.mjs`, add `"test"` script to `game/package.json`, and write failing tests in `game/tests/okami-masterpiece.test.ts` covering:
  1. `BRUSH_POWERS.sunrise` exists (`spiritCost: 75`, `cooldown: 40`, `radius: 16`, `kanji: '日輪'`).
  2. `castBrushPower(0, 'sunrise', x, z)` deducts 75 spirit, sets 40s cooldown, heals allies `+35 HP`, grants `solarBuffTimer >= 10`, deals `45` spirit damage to hostile demons, clears hostile Shinobi `stealthTimer` to `0`, creates a `14s` `solarReveals` beacon (`radius: 20`) that reveals Fog of War for team 0, expires cleanly after 15s, and emits `'brush_sunrise'`.
  3. Capturing all 3 Sacred Torii starts `sacredVictoryTeam === 0` & `sacredVictoryTimer` counting down from `180` and emits `'sacred_victory_started'`; contesting or losing 1 Torii resets `sacredVictoryTeam === null` & `sacredVictoryTimer === 0` and emits `'sacred_victory_broken'`; holding all 3 for 180s sets `winner === 0` and `victoryReason === 'sacred'`.
  4. Regression guard: finite farms start at `300` food, `sandboxAddResources` stays blocked in skirmish.
- [ ] **Step 2:** Run `cd game; npm test` and verify RED (tests fail cleanly because `sunrise` and Sacred Victory do not exist yet).
- [ ] **Step 3 (GREEN):** Implement minimal clean code across `types.ts`, `civs.ts`, `fog.ts`, `simulation.ts`, and `MultiplayerClient.ts`.
- [ ] **Step 4:** Run `cd game; npm test` and `cd game; npm run typecheck` — verify 100% PASS and 0 TS errors.

---

### Task 2: Interactive Ōkami Sumi-e Celestial Brush Canvas, 4th Brush HUD, Sacred Countdown Pill & Procedural Brush Audio

**Files:**
- Create: `game/src/ui/CelestialBrushOverlay.ts`
- Modify: `game/index.html` (add `#celestial-brush-veil`, `#brush-stroke-canvas`, `#brush-kanji-stamp`, and 4th brush button `data-brush="sunrise"` with crisp inline SVG sun disc)
- Modify: `game/src/ui/style.css` (washi-gold Celestial Brush veil styling, kanji stamp animation, pulsing Sacred Victory pill styling)
- Modify: `game/src/audio/SoundEngine.ts` (add `playBrushArm()`, `playBrushSunrise()`, `playSacredVictoryHorn()`)
- Modify: `game/src/render/InputController.ts` (support `sunrise` preview color/radius + hotkey handling matching `1..3` without breaking control groups!)
- Modify: `game/src/ui/HudController.ts` (update brush dock for `sunrise` cooldown/affordability, update `#hud-sacred-pill` with live `MM:SS` countdown & ally/enemy pulse classes)
- Modify: `game/src/main.ts` (instantiate `CelestialBrushOverlay`, wire `setActiveBrushPower` → `brushOverlay.setActivePower(...)` + `sound.playBrushArm()`, cast → `brushOverlay.triggerCastStamp(...)`, handle `'brush_sunrise'`, `'sacred_victory_started'`, `'sacred_victory_broken'` events, pass `solarReveals` into `sim.getFog().update(...)` for remote clients too!)

**Interfaces:**
- Consumes: `BrushPowerId`, `BRUSH_POWERS`, `SimSnapshot.sacredVictoryTeam`, `SimSnapshot.sacredVictoryTimer`, `SimEventType` (`'brush_sunrise'`, `'sacred_victory_started'`, `'sacred_victory_broken'`) from Task 1.
- Produces:
  - `CelestialBrushOverlay`: `setActivePower(power: BrushPowerId | null): void`, `triggerCastStamp(power: BrushPowerId, clientX: number, clientY: number): void`, `resize(): void`, `dispose(): void`
  - `SoundEngine`: `playBrushArm(): void`, `playBrushSunrise(): void`, `playSacredVictoryHorn(): void`

- [ ] **Step 1:** Read brush hotkey & dock handling in `InputController.ts`, `HudController.ts`, `index.html`, `style.css`, and `main.ts` before editing so hotkey behavior (e.g. `1/2/3/4` vs control groups) is 100% consistent.
- [ ] **Step 2:** Create `game/src/ui/CelestialBrushOverlay.ts` (`pointer-events: none`, passive window pointer tracking, tapered sumi-e bristle stroke trail while armed, dramatic fading calligraphic kanji hanko stamp `桜花!!` / `迅雷!!` / `疾風!!` / `日輪!!` on cast).
- [ ] **Step 3:** Add HTML markup & sumi-e CSS for the veil/canvas/stamp and the 4th brush button (`Рассвет · 日輪`) + Sacred Victory countdown pill states (0 color emojis!).
- [ ] **Step 4:** Add `playBrushArm()`, `playBrushSunrise()`, `playSacredVictoryHorn()` in `SoundEngine.ts`.
- [ ] **Step 5:** Wire `InputController.ts`, `HudController.ts`, and `main.ts` cleanly.
- [ ] **Step 6:** Run `cd game; npm run typecheck` — confirm 0 errors.

---

### Task 3: 3D Ōkami Solar Radiance VFX (`VfxSystem.ts`) & Sacred Ascension Torii Aura (`WorldRenderer.ts`)

**Files:**
- Modify: `game/src/render/VfxSystem.ts` (add `spawnBrushSunrise(x: number, y: number, z: number): void`)
- Modify: `game/src/render/WorldRenderer.ts` (pass `sacredVictoryTeam` into `syncSacredSites` to boost radiant golden beacon & pulsing halo on all 3 Torii during Sacred Ascension countdown; pass `sunrise` ring color `#ffb838` in brush targeting decal!)

**Interfaces:**
- Consumes: `SimEvent` `'brush_sunrise'`, `SimSnapshot.sacredVictoryTeam` from Task 1; called from `main.ts` in Task 2.
- Produces: `VfxSystem.spawnBrushSunrise(x: number, y: number, z: number): void`

- [ ] **Step 1:** Read `spawnBrushBloom` / `spawnBrushGale` in `VfxSystem.ts` and `syncSacredSites` + brush target decal in `WorldRenderer.ts`.
- [ ] **Step 2:** Implement `spawnBrushSunrise(x, y, z)` using existing pooled geometry/particle helpers (expanding golden-vermilion rings, solar starburst + warm golden spark pillar, sakura petal bloom, `日輪!!` comic onomatopoeia popup — zero per-cast geometry leaks!).
- [ ] **Step 3:** Enhance `syncSacredSites` in `WorldRenderer.ts` so Torii rings & halos pulse dramatically with luminous gold when `sacredVictoryTeam !== null`, and support `'sunrise'` brush decal styling.
- [ ] **Step 4:** Run `cd game; npm run typecheck` and `cd game; npm run build` — verify clean build.

---

### Task 4: Superpowers Independent Code Review & Full Verification Gate

- [ ] **Step 1:** Dispatch a fresh read-only Code Reviewer subagent (`superpowers:requesting-code-review`) to audit all changed files against this plan, Global Constraints, and Review Focus.
- [ ] **Step 2:** Address any Critical or Important issues immediately.
- [ ] **Step 3 (`superpowers:verification-before-completion`):** Run fresh `cd game; npm test`, `cd game; npm run build`, and live RTX 4060 browser verification (`http://127.0.0.1:4173/?autostart=1&qa=1`) testing:
  - 4th brush button visible (0 emojis), arming activates Sumi-e Celestial Brush Veil (`#celestial-brush-veil`) and painting on `#brush-stroke-canvas` without blocking map clicks!
  - Casting `sunrise` (`[4]`) triggers Kanji stamp + 3D solar radiance + Fog of War reveal + 0 console/page/HTTP errors + smooth FPS!
  - Inspect screenshots with our own eyes!
- [ ] **Step 4:** Commit & push browser updates cleanly to `origin/main` (`AGEOFEMPIRES.git`).
- [ ] **Step 5:** Write `godot_remaster/docs/OKAMI_SUPERPOWERS_MASTERPIECE_HANDOFF.md` and send complete handoff + commit/push instructions to Godot session `a934a97f-2621-4c88-9b7a-e380c197e925` (`kami-no-kuni-sengoku-4k-godot.git`).
