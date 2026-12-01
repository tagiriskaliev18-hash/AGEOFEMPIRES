import './ui/style.css';

import { SoundEngine } from './audio/SoundEngine';
import { BUILDINGS } from './data/buildings';
import { AGE_INFO, CIVS } from './data/civs';
import { TECHS } from './data/techs';
import type {
  Age,
  AgeTechId,
  BrushPowerId,
  BuildingKind,
  CivId,
  DifficultyLevel,
  FormationKind,
  GameConfig,
  MythGuardianKind,
  SimEvent,
  SimSnapshot,
  TeamId,
  TechId,
  UnitKind,
  UnitStance,
} from './data/types';
import { UNITS } from './data/units';
import { AssetManager } from './render/AssetManager';
import { InputController, type InputCommandSink, type SelectionTarget } from './render/InputController';
import { WorldRenderer } from './render/WorldRenderer';
import type { FogOfWar } from './sim/fog';
import { GameSimulation } from './sim/simulation';
import { HudController, type HudCallbacks, type QualityPreset, type TimeOfDayPhase } from './ui/HudController';

const FIXED_DT = 0.05;
const MAX_STEPS_PER_FRAME = 4;
const SPEED_STEPS = [1, 1.5, 2] as const;

export interface AoeDebugApi {
  getStats: () => {
    fps: number;
    render: {
      calls: number;
      triangles: number;
      points: number;
      lines: number;
      frame: number;
    };
    unitCount: number;
    buildingCount: number;
    resourceCount: number;
    animalCount: number;
    projectileCount: number;
    animation: ReturnType<WorldRenderer['getAnimationDebugStats']>;
    player: {
      civ: CivId;
      age: number;
      spirit: number;
      maxSpirit: number;
      resources: GameConfig['startingResources'];
      population: number;
      popCap: number;
    };
    camera: ReturnType<WorldRenderer['cameraController']['getState']>;
    tick: number;
    elapsedSeconds: number;
  };
  focusOn: (x: number, z: number, dist?: number, pitch?: number, yaw?: number) => void;
  startMatch: (overrides?: Partial<GameConfig>) => Promise<void>;
  triggerShowcaseBattle: () => { battleCenter: { x: number; z: number }; constructionBuildingId: number | null };
  setTimeOfDay: (phase: TimeOfDayPhase) => void;
}

declare global {
  interface Window {
    __AOE_DEBUG__?: AoeDebugApi;
  }
}

interface ExtendedWorldRenderer {
  render: (dt: number, snapshot: SimSnapshot | null, fog: FogOfWar | null, simAlpha?: number) => void;
  prewarm?: () => void;
  setQuality?: (quality: QualityPreset) => void;
}

/**
 * Generates a seamless 512x512 silky handmade washi paper wash overlay
 * (zero per-pixel grain/shimmer — only soft cloud washes & delicate long mulberry strands)
 * once on boot and applies it to #washi-overlay.
 */
function applyWashiPaperOverlay(): void {
  const overlay = document.getElementById('washi-overlay');
  if (!overlay) return;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Base warm natural washi ivory
  ctx.fillStyle = '#f6efe0';
  ctx.fillRect(0, 0, size, size);

  // Deterministic PRNG for clean reproducible paper wash
  let seed = 0x4f4b414d;
  const rand = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // Large seamless watercolor paper pulp clouds (wrapped across 512px boundaries, zero pixel noise)
  for (let i = 0; i < 28; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const r = 54 + rand() * 88;
    const warm = rand() > 0.45;
    const col = warm ? 'rgba(186, 156, 112, 0.065)' : 'rgba(255, 251, 242, 0.095)';
    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        const px = cx + ox;
        const py = cy + oy;
        if (px + r < 0 || px - r > size || py + r < 0 || py - r > size) continue;
        const grad = ctx.createRadialGradient(px, py, 0, px, py, r);
        grad.addColorStop(0, col);
        grad.addColorStop(1, 'rgba(246, 239, 224, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Sparse, long, silky mulberry (kozo) fibers wrapped across tile edges
  ctx.lineCap = 'round';
  for (let i = 0; i < 36; i++) {
    const x0 = rand() * size;
    const y0 = rand() * size;
    const angle = rand() * Math.PI * 2;
    const len = 34 + rand() * 64;
    const bend = (rand() - 0.5) * 18;
    const x1 = x0 + Math.cos(angle) * len;
    const y1 = y0 + Math.sin(angle) * len;
    const mx = (x0 + x1) * 0.5 - Math.sin(angle) * bend;
    const my = (y0 + y1) * 0.5 + Math.cos(angle) * bend;

    const isHighlight = rand() > 0.58;
    ctx.strokeStyle = isHighlight
      ? `rgba(255, 252, 244, ${(0.12 + rand() * 0.08).toFixed(2)})`
      : `rgba(146, 120, 86, ${(0.06 + rand() * 0.06).toFixed(2)})`;
    ctx.lineWidth = 1.0 + rand() * 1.2;

    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        ctx.beginPath();
        ctx.moveTo(x0 + ox, y0 + oy);
        ctx.quadraticCurveTo(mx + ox, my + oy, x1 + ox, y1 + oy);
        ctx.stroke();
      }
    }
  }

  overlay.style.backgroundImage = `url("${canvas.toDataURL('image/png')}")`;
}

function parseCivParam(raw: string | null): CivId | undefined {
  if (raw === 'oda' || raw === 'takeda' || raw === 'tokugawa' || raw === 'iga' || raw === 'uesugi') return raw;
  return undefined;
}

function parseDifficultyParam(raw: string | null): DifficultyLevel | undefined {
  if (raw === 'easy' || raw === 'normal' || raw === 'hard') return raw;
  return undefined;
}

function parseAgeParam(raw: string | null): Age | undefined {
  if (!raw) return undefined;
  const n = Number(raw);
  if (Number.isInteger(n) && n >= 1 && n <= 4) {
    return n as Age;
  }
  return undefined;
}

function parseTimeParam(raw: string | null): TimeOfDayPhase | undefined {
  if (raw === 'dawn' || raw === 'day' || raw === 'sunset' || raw === 'night') return raw;
  return undefined;
}

function getDefaultAiCiv(playerCiv: CivId): CivId {
  return playerCiv === 'takeda' ? 'oda' : 'takeda';
}

function getSelectedPlayerUnitIds(sim: GameSimulation, selection: SelectionTarget): number[] {
  if (selection.kind !== 'units') return [];
  const snap = sim.getSnapshot();
  const valid = new Set(
    snap.units
      .filter((u) => u.team === 0 && u.hp > 0 && u.garrisonedInId === null)
      .map((u) => u.id)
  );
  return selection.unitIds.filter((id) => valid.has(id));
}

async function bootstrap(): Promise<void> {
  applyWashiPaperOverlay();

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('Required canvas #game-canvas not found');
  }

  const assetManager = new AssetManager();
  const worldRenderer = new WorldRenderer(canvas, assetManager);
  const extRenderer = worldRenderer as unknown as ExtendedWorldRenderer;
  const camera = worldRenderer.cameraController;
  const vfx = worldRenderer.vfx;
  const sound = new SoundEngine();

  let sim: GameSimulation = new GameSimulation({
    playerCiv: 'oda',
    aiCiv: 'takeda',
    seed: 1337,
  });
  let isMatchActive = false;
  let simAccumulator = 0;
  let sandboxBuildKind: BuildingKind | null = null;
  let activeBrushPower: BrushPowerId | null = null;
  let selectedAnimalId: number | null = null;

  let fpsFrames = 0;
  let fpsAccum = 0;
  let currentFps = 60;

  // Unlock WebAudio on first user gesture
  const unlockAudio = (): void => {
    sound.unlock();
  };
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });

  let input: InputController;
  let hud: HudController;

  const setActiveBrushPower = (power: BrushPowerId | null): void => {
    if (power !== null) {
      sandboxBuildKind = null;
      input.startBrushCast(power);
    } else {
      input.cancelBrushCast();
    }
  };

  const castBrushPowerAt = (powerId: BrushPowerId, x: number, z: number): boolean => {
    const ok = sim.castBrushPower(0, powerId, x, z);
    if (!ok) {
      sound.playError();
      return false;
    }

    hud.markDirty();
    return true;
  };

  const syncTimeOfDayHud = (announce = false): void => {
    const tod = worldRenderer.getTimeOfDayState();
    hud.updateTimeOfDay(tod.phase, tod.comicIntensity, tod.autoCycle, announce);
  };

  const hudCallbacks: HudCallbacks = {
    onStartMatch: (config) => {
      void startMatch(config);
    },
    onOpenSkirmishSetup: () => {
      isMatchActive = false;
      sandboxBuildKind = null;
      setActiveBrushPower(null);
      sim.setPaused(true);
      input.setEnabled(false);
      camera.edgeScrollEnabled = false;
      hud.showTitleScreen();
    },
    onStartTraining: () => {
      void startTraining();
    },
    onReturnToMainMenu: () => {
      isMatchActive = false;
      sandboxBuildKind = null;
      setActiveBrushPower(null);
      sim.setPaused(true);
      input.setEnabled(false);
      camera.edgeScrollEnabled = false;
      hud.showMainMenu();
    },
    onSandboxSetAge: (age: Age) => {
      sim.sandboxSetAge(age);
      hud.markDirty();
    },
    onSandboxSetCiv: (civ: CivId) => {
      sim.sandboxSetCiv(civ);
      const snap = sim.getSnapshot();
      input.syncSnapshot(snap, snap.players[0].civ);
      hud.showToast(
        `Клан изменён: ${CIVS[civ].name}`,
        `Новые постройки и знамёна клана ${CIVS[civ].kanji}`,
        'info'
      );
      hud.markDirty();
    },
    onSandboxBuildSelect: (kind: BuildingKind) => {
      if (sim.getMode() !== 'training') return;
      setActiveBrushPower(null);
      if (sandboxBuildKind === kind) {
        sandboxBuildKind = null;
        input.cancelBuildPlacement();
      } else {
        sandboxBuildKind = kind;
        input.startBuildPlacement(kind);
      }
      hud.markDirty();
    },
    onSandboxSpawnUnit: (kind: UnitKind, team: TeamId) => {
      if (sim.getMode() !== 'training') return;
      const target = camera.getTarget();
      const unitId = sim.sandboxSpawnUnit(kind, target.x, target.z, team);
      if (unitId === null) {
        sound.playError();
        return;
      }
      const spawned = sim.getSnapshot().units.find((u) => u.id === unitId);
      if (spawned) {
        vfx.spawnMoveMarker(spawned.x, spawned.y, spawned.z);
      }
      hud.markDirty();
    },
    onSandboxSpawnYokai: (kind: MythGuardianKind) => {
      if (sim.getMode() !== 'training') return;
      const target = camera.getTarget();
      const ox = (Math.random() - 0.5) * 4.5;
      const oz = (Math.random() - 0.5) * 4.5;
      const animal = sim.sandboxSpawnYokai(kind, target.x + ox, target.z + oz);
      vfx.spawnSakuraSparkle(animal.x, animal.y + 0.6, animal.z);
      selectedAnimalId = animal.id;
      sim.setSelection([], []);
      worldRenderer.setSelectedAnimalId(selectedAnimalId);
      hud.markDirty();
    },
    onSandboxAddResources: () => {
      sim.sandboxAddResources(5000);
      hud.showToast('+5000 ресурсов', 'Добавлено по 5000 дерева, риса, золота и камня', 'gold');
      hud.markDirty();
    },
    onSandboxAddSpirit: () => {
      sim.sandboxRefillSpirit(0);
      hud.showToast('Дух Ками полон (霊力)', 'Силы Небесной Кисти готовы к начертанию', 'spirit');
      hud.markDirty();
    },
    onSandboxToggleAi: () => {
      const next = !sim.isAiEnabled();
      sim.sandboxSetAiEnabled(next);
      hud.showToast(
        next ? 'ИИ включён' : 'ИИ выключен',
        next ? 'Вражеский клан начал действовать.' : 'Вражеский клан поставлен на паузу.',
        'info'
      );
      hud.markDirty();
    },
    onSandboxToggleReveal: () => {
      const next = !sim.isRevealMap();
      sim.sandboxSetRevealMap(next);
      hud.markDirty();
    },
    onSelectBrushPower: (power: BrushPowerId | null) => {
      setActiveBrushPower(power);
    },
    onCastBrushPower: (power: BrushPowerId, x: number, z: number) => {
      if (castBrushPowerAt(power, x, z)) {
        setActiveBrushPower(null);
      }
    },
    onBuildSelect: (kind: BuildingKind) => {
      sandboxBuildKind = null;
      setActiveBrushPower(null);
      input.startBuildPlacement(kind);
    },
    onCancelBuild: () => {
      input.cancelBuildPlacement();
    },
    onTrainUnit: (buildingId: number, unitKind: UnitKind) => {
      if (!sim.queueUnit(buildingId, unitKind)) {
        sound.playError();
      }
    },
    onResearchTech: (buildingId: number, techId: TechId) => {
      if (!sim.queueTech(buildingId, techId)) {
        sound.playError();
      }
    },
    onAgeUp: (buildingId: number, ageTechId: AgeTechId) => {
      if (!sim.queueAgeUp(buildingId, ageTechId)) {
        sound.playError();
      }
    },
    onCancelQueue: (buildingId: number, index: number) => {
      sim.cancelQueueItem(buildingId, index);
    },
    onMarketTrade: (action: 'buy' | 'sell', kind: 'wood' | 'food' | 'stone') => {
      if (!sim.marketTrade(0, action, kind)) {
        sound.playError();
      }
    },
    onSetStance: (stance: UnitStance) => {
      const ids = getSelectedPlayerUnitIds(sim, input.getSelection());
      if (ids.length > 0) {
        sim.issueSetStance(ids, stance);
      }
    },
    onSetFormation: (formation: FormationKind) => {
      const ids = getSelectedPlayerUnitIds(sim, input.getSelection());
      if (ids.length > 0) {
        sim.issueSetFormation(ids, formation);
      }
    },
    onUngarrison: (buildingId: number) => {
      sim.issueUngarrison(buildingId);
    },
    onStopUnits: () => {
      const ids = getSelectedPlayerUnitIds(sim, input.getSelection());
      if (ids.length > 0) {
        sim.issueStop(ids);
      }
    },
    onAttackMoveMode: () => {
      setActiveBrushPower(null);
      input.startAttackMoveMode();
    },
    onCastHeroSkill: (heroUnitId, slot) => {
      const res = sim.castHeroSkill(0, heroUnitId, slot);
      if (!res.ok) {
        sound.playError();
        if (res.reason) hud.showToast('Способность Героя', res.reason, 'danger');
      } else {
        hud.markDirty();
      }
    },
    onActivateShinobiStealth: (unitIds) => {
      const res = sim.activateShinobiStealth(0, unitIds);
      if (!res.ok) {
        sound.playError();
        if (res.reason) hud.showToast('Покров Тени', res.reason, 'danger');
      } else {
        hud.showToast('Покров Тени · 影隠れ', 'Синоби скрылся в тенях (+22% скорости, +65% урон из засады)', 'spirit');
        hud.markDirty();
      }
    },
    onSelectIdleVillager: () => {
      input.focusIdleVillager();
    },
    onFocusTownCenter: () => {
      input.focusTownCenter();
    },
    onResetCamera: () => {
      camera.resetAngle();
    },
    onTogglePause: () => {
      const snap = sim.getSnapshot();
      sim.setPaused(!snap.paused);
    },
    onCycleSpeed: () => {
      const cur = sim.getSnapshot().gameSpeed;
      const idx = SPEED_STEPS.findIndex((s) => Math.abs(s - cur) < 0.05);
      const next = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length] ?? 1;
      sim.setGameSpeed(next);
    },
    onCycleQuality: (quality: QualityPreset) => {
      extRenderer.setQuality?.(quality);
    },
    onCycleTimeOfDay: () => {
      worldRenderer.cycleTimeOfDay();
      syncTimeOfDayHud(true);
    },
    onSetTimeOfDay: (phase: TimeOfDayPhase) => {
      worldRenderer.setTimeOfDayPhase(phase);
      syncTimeOfDayHud(true);
    },
    onToggleDayCycleAuto: () => {
      worldRenderer.setDayCycleAuto(!worldRenderer.isDayCycleAuto());
      syncTimeOfDayHud(false);
    },
    onToggleMute: () => {
      sound.setMuted(!sound.isMuted());
    },
    onMinimapJump: (x: number, z: number) => {
      camera.focusOn(x, z, false);
    },
    onMinimapOrder: (x: number, z: number) => {
      if (activeBrushPower !== null) {
        if (castBrushPowerAt(activeBrushPower, x, z)) {
          setActiveBrushPower(null);
        }
        return;
      }
      const sel = input.getSelection();
      const unitIds = getSelectedPlayerUnitIds(sim, sel);
      if (unitIds.length > 0) {
        sim.issueMove(unitIds, x, z, false);
        const y = sim.getMap().sampleHeight(x, z);
        vfx.spawnMoveMarker(x, y, z);
        return;
      }
      if (sel.kind === 'building') {
        const b = sim.getSnapshot().buildings.find((item) => item.id === sel.buildingId);
        if (b && b.team === 0 && BUILDINGS[b.kind].trainableUnits.length > 0) {
          sim.setRallyPoint(b.id, x, z);
          const y = sim.getMap().sampleHeight(x, z);
          vfx.spawnMoveMarker(x, y, z);
        }
      }
    },
    onSelectUnitById: (id: number) => {
      const snap = sim.getSnapshot();
      if (snap.units.some((u) => u.id === id && u.hp > 0)) {
        input.selectUnits([id]);
      } else if (snap.buildings.some((b) => b.id === id && b.hp > 0)) {
        input.selectBuilding(id);
      }
    },
  };

  hud = new HudController(hudCallbacks, sound);

  const inputSink: InputCommandSink = {
    onSelectionChanged: (selection: SelectionTarget) => {
      hud.markDirty();
      const snap = sim.getSnapshot();
      if (selection.kind === 'units') {
        selectedAnimalId = null;
        worldRenderer.setSelectedAnimalId(null);
        sim.setSelection(selection.unitIds, []);
        const playerUnits = selection.unitIds
          .map((id) => snap.units.find((u) => u.id === id))
          .filter((u): u is NonNullable<typeof u> => Boolean(u && u.team === 0 && u.hp > 0));
        if (playerUnits.length > 0) {
          const isMilitary = playerUnits.some((u) => u.kind !== 'villager');
          sound.playSelectUnit(isMilitary);
        }
      } else if (selection.kind === 'building') {
        selectedAnimalId = null;
        worldRenderer.setSelectedAnimalId(null);
        sim.setSelection([], [selection.buildingId]);
        const b = snap.buildings.find((item) => item.id === selection.buildingId);
        if (b && b.team === 0) {
          sound.playUiClick();
        }
      } else if (selection.kind === 'animal') {
        selectedAnimalId = selection.animalId;
        worldRenderer.setSelectedAnimalId(selectedAnimalId);
        sim.setSelection([], []);
        sound.playUiClick();
      } else {
        selectedAnimalId = null;
        worldRenderer.setSelectedAnimalId(null);
        sim.setSelection([], []);
      }
    },
    onMoveUnits: (unitIds, x, z) => {
      sim.issueMove(unitIds, x, z, false);
      sound.playMoveOrder();
    },
    onAttackMoveUnits: (unitIds, x, z) => {
      sim.issueMove(unitIds, x, z, true);
      sound.playAttackOrder();
    },
    onAttackUnit: (unitIds, targetUnitId) => {
      sim.issueAttackUnit(unitIds, targetUnitId);
      sound.playAttackOrder();
    },
    onAttackBuilding: (unitIds, targetBuildingId) => {
      sim.issueAttackBuilding(unitIds, targetBuildingId);
      sound.playAttackOrder();
    },
    onAttackAnimal: (unitIds, targetAnimalId) => {
      sim.issueHuntAnimal(unitIds, targetAnimalId);
      const animal = sim.getSnapshot().animals.find((a) => a.id === targetAnimalId);
      if (animal && (animal.isHostile || animal.team === 1)) {
        sound.playAttackOrder();
      } else {
        sound.playMoveOrder();
      }
    },
    onGatherResource: (unitIds, resourceId) => {
      sim.issueGather(unitIds, resourceId);
      sound.playMoveOrder();
    },
    onWorkFarm: (unitIds, farmBuildingId) => {
      sim.issueGatherFarm(unitIds, farmBuildingId);
      sound.playMoveOrder();
    },
    onBuildBuilding: (unitIds, buildingId) => {
      sim.issueRepair(unitIds, buildingId);
      sound.playMoveOrder();
    },
    onRepairBuilding: (unitIds, buildingId) => {
      sim.issueRepair(unitIds, buildingId);
      sound.playMoveOrder();
    },
    onReturnResource: (unitIds, dropoffBuildingId) => {
      sim.issueReturnResource(unitIds, dropoffBuildingId);
      sound.playMoveOrder();
    },
    onGarrisonUnits: (unitIds, buildingId) => {
      sim.issueGarrison(unitIds, buildingId);
      sound.playMoveOrder();
    },
    onSetRallyPoint: (buildingId, x, z) => {
      sim.setRallyPoint(buildingId, x, z);
      sound.playMoveOrder();
    },
    onBuildModeChanged: (kind) => {
      if (kind === null) {
        sandboxBuildKind = null;
      }
      hud.markDirty();
    },
    onCastBrushPower: (power, x, z) => castBrushPowerAt(power, x, z),
    onCastHeroSkill: (heroUnitId, slot, targetX, targetZ, targetUnitId) => {
      const res = sim.castHeroSkill(0, heroUnitId, slot, targetX, targetZ, targetUnitId);
      if (!res.ok) {
        sound.playError();
        if (res.reason) hud.showToast('Способность Героя', res.reason, 'danger');
      } else {
        hud.markDirty();
      }
    },
    onActivateShinobiStealth: (unitIds) => {
      const res = sim.activateShinobiStealth(0, unitIds);
      if (!res.ok) {
        sound.playError();
        if (res.reason) hud.showToast('Покров Тени', res.reason, 'danger');
      } else {
        hud.showToast('Покров Тени · 影隠れ', 'Синоби скрылся в тенях (+22% скорости, +65% урон из засады)', 'spirit');
        hud.markDirty();
      }
    },
    onBrushModeChanged: (power) => {
      activeBrushPower = power;
      hud.setActiveBrushPower(power);
      hud.markDirty();
    },
    canPlaceBuilding: (kind, x, z) => {
      const ignoreAge = sandboxBuildKind !== null && sim.getMode() === 'training';
      return sim.canPlaceBuilding(0, kind, x, z, ignoreAge).valid;
    },
    onPlaceBuilding: (kind, x, z, rotation = 0) => {
      if (sandboxBuildKind !== null && sim.getMode() === 'training') {
        const placedId = sim.sandboxPlaceBuilding(kind, x, z, 0, rotation);
        if (placedId === null) {
          sound.playError();
          return false;
        }
        const b = sim.getSnapshot().buildings.find((item) => item.id === placedId);
        if (b) {
          vfx.spawnMoveMarker(b.x, b.y, b.z);
        }
        sound.playUiClick();
        hud.markDirty();
        return true;
      }

      const snap = sim.getSnapshot();
      const selectedIds = getSelectedPlayerUnitIds(sim, input.getSelection());
      const villagerIds = selectedIds.filter((id) => {
        const u = snap.units.find((item) => item.id === id);
        return u && UNITS[u.kind].canBuild;
      });

      if (villagerIds.length === 0) {
        sound.playError();
        return false;
      }

      const placed = sim.issueBuild(villagerIds, kind, x, z, rotation);
      if (!placed) {
        sound.playError();
        return false;
      }

      sound.playUiClick();
      hud.markDirty();
      vfx.spawnMoveMarker(placed.x, placed.y, placed.z);
      return true;
    },
    onPlaceWallLine: (segments) => {
      if (segments.length === 0) return false;
      if (sandboxBuildKind !== null && sim.getMode() === 'training') {
        const ids = sim.sandboxPlaceWallLine(segments, 0);
        if (ids.length === 0) {
          sound.playError();
          return false;
        }
        const mid = segments[Math.floor(segments.length / 2)]!;
        vfx.spawnMoveMarker(mid.x, sim.getMap().sampleHeight(mid.x, mid.z), mid.z);
        sound.playUiClick();
        hud.markDirty();
        return true;
      }

      const snap = sim.getSnapshot();
      const selectedIds = getSelectedPlayerUnitIds(sim, input.getSelection());
      const villagerIds = selectedIds.filter((id) => {
        const u = snap.units.find((item) => item.id === id);
        return u && UNITS[u.kind].canBuild;
      });
      if (villagerIds.length === 0) {
        sound.playError();
        return false;
      }
      const created = sim.issueBuildWallLine(villagerIds, segments);
      if (created.length === 0) {
        sound.playError();
        return false;
      }
      sound.playUiClick();
      hud.markDirty();
      const mid = created[Math.floor(created.length / 2)]!;
      vfx.spawnMoveMarker(mid.x, mid.y, mid.z);
      return true;
    },
    onCancelOrDelete: (selection) => {
      if (selection.kind === 'building') {
        const b = sim.getSnapshot().buildings.find((item) => item.id === selection.buildingId);
        if (!b || b.team !== 0) return;
        if (b.queue.length > 0) {
          sim.cancelQueueItem(b.id, b.queue.length - 1);
          sound.playUiClick();
          hud.markDirty();
          return;
        }
        if (!b.isConstructed && sim.cancelIncompleteBuilding(b.id)) {
          input.clearSelection();
          sound.playUiClick();
          hud.markDirty();
        }
      }
    },
  };

  input = new InputController(canvas, worldRenderer, inputSink);

  async function applySimulation(nextSim: GameSimulation, activeMatch: boolean): Promise<void> {
    sim = nextSim;
    isMatchActive = activeMatch;
    simAccumulator = 0;
    sandboxBuildKind = null;
    setActiveBrushPower(null);

    input.cancelBuildPlacement();
    input.clearSelection();
    input.setEnabled(activeMatch);
    camera.edgeScrollEnabled = activeMatch;

    await worldRenderer.setMap(sim.getMap());
    extRenderer.prewarm?.();

    const base = sim.getMap().playerBase;
    camera.resetAngle();
    camera.focusOn(base.x, base.z, true);

    const snap = sim.getSnapshot();
    input.syncSnapshot(snap, snap.players[0].civ);
  }

  async function startMatch(overrides: Partial<GameConfig> = {}): Promise<void> {
    const mode = overrides.mode ?? 'skirmish';
    const playerCiv = overrides.playerCiv ?? 'oda';
    const aiCiv = overrides.aiCiv ?? getDefaultAiCiv(playerCiv);
    const config: Partial<GameConfig> = {
      seed: Math.floor(Math.random() * 900000) + 100000,
      ...overrides,
      mode,
      playerCiv,
      aiCiv,
    };

    const nextSim = new GameSimulation(config);
    await applySimulation(nextSim, true);
    hud.hideLoading();
    hud.hideTitleScreen(nextSim.getMode());

    const civDef = CIVS[nextSim.getSnapshot().players[0].civ];
    if (nextSim.getMode() === 'training') {
      hud.showToast(
        'Режим тренировки',
        'Выберите любую эпоху (Яёй–Сэнгоку), постройку, отряд или силу Кисти',
        'gold'
      );
    } else {
      hud.showToast('Схватка началась!', `Ваш клан: ${civDef.name} (${civDef.kanji})`, 'gold');
    }
  }

  async function startTraining(overrides: Partial<GameConfig> = {}): Promise<void> {
    const playerCiv = overrides.playerCiv ?? 'oda';
    await startMatch({
      mode: 'training',
      playerCiv,
      aiCiv: getDefaultAiCiv(playerCiv),
      revealMap: true,
      startingResources: { wood: 5000, food: 5000, gold: 5000, stone: 5000 },
      populationLimit: 200,
      ...overrides,
    });
  }

  function handleSimEvents(events: SimEvent[]): void {
    if (events.length === 0) return;

    const snapshot = sim.getSnapshot();
    const fog = sim.getFog();

    vfx.handleSimEvents(events, snapshot, (x, z) => fog.isVisible(0, x, z));
    sound.handleSimEvents(events, camera.getTarget());

    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      switch (ev.type) {
        case 'age_up':
          if (ev.team === 0 && isMatchActive) {
            const ageInfo = AGE_INFO[snapshot.players[0].age];
            hud.showToast(
              `${ageInfo.kanji} · ${ageInfo.roman} ${ageInfo.name}`,
              ageInfo.subtitle,
              'gold'
            );
            camera.addShake(0.45);
            hud.markDirty();
          }
          break;
        case 'tech_researched':
          if (ev.team === 0 && isMatchActive) {
            const tech = ev.detail ? TECHS[ev.detail as TechId] : undefined;
            hud.showToast(
              tech ? tech.name : 'Учение постигнуто',
              tech ? tech.description : 'Исследование завершено.',
              'info'
            );
            hud.markDirty();
          }
          break;
        case 'under_attack':
          if (ev.team === 0 && isMatchActive) {
            hud.showToast('Враг у ворот!', 'Ваши отряды или постройки под атакой!', 'danger');
            hud.triggerAttackPing(ev.pos.x, ev.pos.z);
          }
          break;
        case 'ozutsu_fired': {
          const camTarget = camera.getTarget();
          const dist = Math.hypot(ev.pos.x - camTarget.x, ev.pos.z - camTarget.z);
          if (dist < 48) {
            camera.addShake(Math.max(0.18, (1 - dist / 48) * 0.5));
          }
          break;
        }
        case 'building_destroyed':
          camera.addShake(0.55);
          break;
        case 'wood_chop':
          if (ev.entityId !== undefined) {
            worldRenderer.triggerResourceHit(ev.entityId, false);
          }
          break;
        case 'mine_hit':
          if (ev.entityId !== undefined) {
            worldRenderer.triggerResourceHit(ev.entityId, true);
          }
          break;
        case 'brush_bloom':
          if (ev.team === 0 && isMatchActive) {
            hud.showToast('🌸 Цветение Сакуры (桜花)', 'Лепестки сакуры исцелили ваших воинов', 'spirit');
            hud.markDirty();
          }
          break;
        case 'brush_thunder':
          if (ev.team === 0 && isMatchActive) {
            hud.showToast('⚡ Небесная Молния (迅雷)', 'Грозовой разряд поразил врагов!', 'gold');
            camera.addShake(0.65);
            hud.markDirty();
          }
          break;
        case 'brush_gale':
          if (ev.team === 0 && isMatchActive) {
            hud.showToast('🌪 Вихрь Ками (疾風)', 'Священный ветер ускорил ваших бойцов', 'spirit');
            hud.markDirty();
          }
          break;
        case 'amaterasu_blessing':
          if (ev.team === 0 && isMatchActive) {
            hud.showToast('☀ Благословение Аматэрасу', 'Белая волчица одарила ваш клан светом и духом!', 'spirit');
            hud.markDirty();
          }
          break;
        case 'treasure_claimed':
          if (ev.team === 0 && isMatchActive) {
            const [tName, tReward] = (ev.detail ?? 'Сокровищница|Награда получена').split('|');
            hud.showToast(`秘宝 · ${tName ?? 'Сокровищница открыта!'}`, tReward ?? 'Дары древности пополнены', 'gold');
            sound.playUiClick();
            hud.markDirty();
          }
          break;
        default:
          break;
      }
    }
  }

  const triggerAndFocusShowcaseBattle = (): {
    battleCenter: { x: number; z: number };
    constructionBuildingId: number | null;
  } => {
    const res = sim.spawnShowcaseBattle();
    const snap = sim.getSnapshot();
    input.syncSnapshot(snap, snap.players[0].civ);
    camera.focusOn(res.battleCenter.x, res.battleCenter.z, true);
    camera.setView(26, undefined, undefined, true);
    return res;
  };

  const focusPlayerCloseup = (): void => {
    const snap = sim.getSnapshot();
    const playerUnits = snap.units.filter(
      (u) => u.team === 0 && u.hp > 0 && u.garrisonedInId === null
    );
    const anchor =
      playerUnits.find((u) => u.kind === 'daimyo' || u.kind === 'ozutsu') ??
      playerUnits.find((u) => u.kind === 'cavalry' || u.kind === 'samurai') ??
      playerUnits.find((u) => u.kind === 'teppo' || u.kind === 'shinobi' || u.kind === 'sohei') ??
      playerUnits.find((u) => u.kind === 'ashigaru' || u.kind === 'yumi') ??
      playerUnits[0];
    if (anchor) {
      const cluster = playerUnits.filter(
        (u) => Math.hypot(u.x - anchor.x, u.z - anchor.z) <= 10.5
      );
      const count = Math.max(1, cluster.length);
      const avgX = cluster.reduce((sum, u) => sum + u.x, 0) / count;
      const avgZ = cluster.reduce((sum, u) => sum + u.z, 0) / count;
      camera.focusOn(avgX, avgZ, true);
    } else {
      const base = sim.getMap().playerBase;
      camera.focusOn(base.x, base.z, true);
    }
    camera.setView(15, 0.52, undefined, true);
  };

  // Expose debug helper for automated GPU QA
  window.__AOE_DEBUG__ = {
    getStats: () => {
      const snap = sim.getSnapshot();
      const player = snap.players[0];
      return {
        fps: Math.round(currentFps),
        render: { ...worldRenderer.renderer.info.render },
        unitCount: snap.units.filter((u) => u.hp > 0).length,
        buildingCount: snap.buildings.filter((b) => b.hp > 0).length,
        resourceCount: snap.resources.filter((r) => !r.depleted).length,
        animalCount: snap.animals.filter((a) => !a.dead).length,
        projectileCount: snap.projectiles.filter((p) => !p.hit).length,
        animation: worldRenderer.getAnimationDebugStats(),
        player: {
          civ: player.civ,
          age: player.age,
          spirit: Math.floor(player.spirit ?? 0),
          maxSpirit: Math.floor(player.maxSpirit ?? 120),
          resources: { ...player.resources },
          population: player.population,
          popCap: player.popCap,
        },
        camera: camera.getState(),
        tick: snap.tick,
        elapsedSeconds: snap.elapsedSeconds,
      };
    },
    focusOn: (x: number, z: number, dist?: number, pitch?: number, yaw?: number) => {
      camera.focusOn(x, z, true);
      camera.setView(dist, pitch, yaw, true);
    },
    startMatch: async (overrides?: Partial<GameConfig>) => {
      await startMatch(overrides);
    },
    triggerShowcaseBattle: () => {
      const res = sim.spawnShowcaseBattle();
      const snap = sim.getSnapshot();
      input.syncSnapshot(snap, snap.players[0].civ);
      return res;
    },
    setTimeOfDay: (phase: TimeOfDayPhase) => {
      worldRenderer.setTimeOfDayPhase(phase);
      syncTimeOfDayHud(true);
    },
  };

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    const active = document.activeElement;
    if (
      active &&
      (active.tagName === 'INPUT' || active.tagName === 'SELECT' || active.tagName === 'TEXTAREA')
    ) {
      return;
    }
    if (e.code === 'F9') {
      e.preventDefault();
      triggerAndFocusShowcaseBattle();
    } else if (e.code === 'F8') {
      e.preventDefault();
      focusPlayerCloseup();
    }
  });

  window.addEventListener('resize', () => {
    worldRenderer.resize(window.innerWidth, window.innerHeight);
  });

  // 1. Preload all .glb models & textures while showing #loading-screen
  hud.setLoadingProgress(0, 'Растирание туши и загрузка моделей...');
  await worldRenderer.loadAssets((pct, label) => {
    hud.setLoadingProgress(pct, label);
  });

  // 2. Check URL params for automated start or show Main Menu over calm static valley
  const params = new URLSearchParams(window.location.search);
  const autostart = params.get('autostart') === '1';
  const trainingParam = params.get('training') === '1';
  const showcaseParam = params.get('showcase') === '1';
  const closeupParam = params.get('closeup') === '1';
  const qaParam = params.get('qa') === '1';
  const civParam = parseCivParam(params.get('civ'));
  const difficultyParam = parseDifficultyParam(params.get('difficulty'));
  const ageParam = parseAgeParam(params.get('age'));
  const revealParam = params.get('reveal') === '1';
  const timeParam = parseTimeParam(params.get('time'));
  const timeLockParam = params.get('timelock') === '1';

  if (timeLockParam) {
    worldRenderer.setDayCycleAuto(false);
  }
  if (timeParam) {
    worldRenderer.setTimeOfDayPhase(timeParam);
    syncTimeOfDayHud(true);
  } else if (timeLockParam) {
    syncTimeOfDayHud(false);
  }

  let qaTelemetryEl: HTMLDivElement | null = null;
  if (qaParam) {
    qaTelemetryEl = document.createElement('div');
    qaTelemetryEl.id = 'qa-telemetry';
    qaTelemetryEl.textContent = 'FPS: -- | Calls: -- | Tris: -- | GLBs: --/-- (Fallbacks: --) | Time: --';
    document.body.appendChild(qaTelemetryEl);
  }

  if (trainingParam) {
    const pCiv = civParam ?? 'oda';
    hud.setLoadingProgress(98, 'Подготовка полигона тренировки...');
    await startTraining({
      playerCiv: pCiv,
      aiCiv: getDefaultAiCiv(pCiv),
      startingAge: ageParam,
      revealMap: params.get('reveal') === '0' ? false : true,
    });
  } else if (autostart || showcaseParam || closeupParam) {
    const pCiv = civParam ?? 'oda';
    hud.setLoadingProgress(98, 'Подготовка поля боя...');
    await startMatch({
      playerCiv: pCiv,
      aiCiv: getDefaultAiCiv(pCiv),
      difficulty: difficultyParam ?? 'normal',
      startingAge: ageParam,
      revealMap: revealParam,
    });
    if (showcaseParam) {
      triggerAndFocusShowcaseBattle();
    } else if (closeupParam) {
      focusPlayerCloseup();
    }
  } else {
    const pCiv = civParam ?? 'oda';
    hud.setLoadingProgress(98, 'Раскрытие свитков Сёгуната...');
    hud.setInitialSetupValues({
      playerCiv: civParam,
      difficulty: difficultyParam,
      revealMap: revealParam,
      startingAge: ageParam,
    });
    const previewSim = new GameSimulation({
      playerCiv: pCiv,
      aiCiv: getDefaultAiCiv(pCiv),
      difficulty: difficultyParam ?? 'normal',
      startingAge: ageParam,
      revealMap: true,
      seed: 1337,
    });
    await applySimulation(previewSim, false);
    hud.hideLoading();
    hud.showMainMenu();
  }

  // 3. Start main render + fixed-timestep simulation loop
  let lastTimeMs = performance.now();

  worldRenderer.renderer.setAnimationLoop((nowMs: number) => {
    const rawDt = Math.max(0, (nowMs - lastTimeMs) / 1000);
    lastTimeMs = nowMs;

    fpsFrames++;
    fpsAccum += rawDt;
    if (fpsAccum >= 0.5) {
      currentFps = fpsFrames / fpsAccum;
      fpsFrames = 0;
      fpsAccum = 0;

      if (qaTelemetryEl) {
        const info = worldRenderer.renderer.info.render;
        const animStats = worldRenderer.getAnimationDebugStats();
        const totalAssets = animStats.loadedReal + animStats.fallbacks;
        const clipCounts = new Map<string, number>();
        for (let i = 0; i < animStats.unitClips.length; i++) {
          const st = animStats.unitClips[i]?.animState ?? 'None';
          clipCounts.set(st, (clipCounts.get(st) ?? 0) + 1);
        }
        const animBreakdown = Array.from(clipCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => `${k}:${v}`)
          .join(' ');
        const tod = worldRenderer.getTimeOfDayState();
        qaTelemetryEl.textContent =
          `FPS: ${Math.round(currentFps)} | Calls: ${info.calls} | Tris: ${info.triangles} | GLBs: ${animStats.loadedReal}/${totalAssets} (Fallbacks: ${animStats.fallbacks}) | Time: ${tod.phase}\n` +
          `Anim: ${animBreakdown || 'None'}`;
      }
    }

    // Fixed-timestep simulation accumulator (runs only when an active match or training session is running)
    if (isMatchActive) {
      const clampedFrameDt = Math.min(rawDt, FIXED_DT * MAX_STEPS_PER_FRAME);
      simAccumulator += clampedFrameDt;

      let steps = 0;
      while (simAccumulator + 1e-6 >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
        sim.step(FIXED_DT);
        simAccumulator -= FIXED_DT;
        steps++;
      }

      // Drain events before snapshot so VFX & audio process each event exactly once
      const events = sim.drainEvents();
      handleSimEvents(events);
    } else {
      simAccumulator = 0;
    }

    const snapshot = sim.getSnapshot();
    const fog = sim.getFog();
    const simAlpha = isMatchActive ? Math.max(0, Math.min(1, simAccumulator / FIXED_DT)) : 0;

    input.syncSnapshot(snapshot, snapshot.players[0].civ);
    extRenderer.render(Math.min(rawDt, 0.05), snapshot, fog, simAlpha);
    syncTimeOfDayHud(false);

    if (isMatchActive) {
      const corners = camera.getFrustumGroundCorners().map(([x, z]) => ({ x, z }));
      hud.update(
        snapshot,
        sim.getMap(),
        fog,
        { corners },
        input.getBuildPlacementKind(),
        input.getActiveBrushPower(),
        {
          aiEnabled: sim.isAiEnabled(),
          revealMap: sim.isRevealMap(),
          activeSandboxBuildKind: sandboxBuildKind,
        },
        selectedAnimalId
      );
    }
  });
}

void bootstrap().catch((err) => {
  console.error('[main] Fatal startup error:', err);
  const label = document.getElementById('loading-label');
  if (label) {
    label.textContent = `Ошибка запуска: ${err instanceof Error ? err.message : String(err)}`;
  }
});
