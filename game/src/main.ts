import './ui/style.css';

import { SoundEngine } from './audio/SoundEngine';
import { BUILDINGS } from './data/buildings';
import { AGE_INFO, CIVS } from './data/civs';
import { TECHS } from './data/techs';
import type {
  Age,
  AgeTechId,
  AnimalEntity,
  BrushPowerId,
  BuildingEntity,
  BuildingKind,
  CivId,
  DifficultyLevel,
  FormationKind,
  GameConfig,
  MythGuardianKind,
  PlayableTeamId,
  PlayerCount,
  RallyTarget,
  ResourceKind,
  SimEvent,
  SimSnapshot,
  TeamId,
  TechId,
  UnitEntity,
  UnitKind,
  UnitStance,
} from './data/types';
import { UNITS } from './data/units';
import { MultiplayerSession, type CompactStateSync, type NetCommand } from './net/MultiplayerClient';
import { AssetManager } from './render/AssetManager';
import { InputController, type InputCommandSink, type SelectionTarget } from './render/InputController';
import { WorldRenderer } from './render/WorldRenderer';
import type { FogOfWar } from './sim/fog';
import { GameSimulation, getHeroSkills } from './sim/simulation';
import {
  HudController,
  type HudCallbacks,
  type QualityPreset,
  type QualitySettingMode,
  type TimeOfDayPhase,
} from './ui/HudController';

const FIXED_DT = 0.05;
const MAX_STEPS_PER_FRAME = 2;
const SPEED_STEPS = [1, 1.5, 2] as const;

export interface AoeDebugApi {
  getStats: () => {
    fps: number;
    avgFrameMs: number;
    maxFrameMs: number;
    render: {
      calls: number;
      triangles: number;
      points: number;
      lines: number;
      frame: number;
    };
    memory: {
      geometries: number;
      textures: number;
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
  getSnapshot: () => SimSnapshot;
  getLocalTeam: () => PlayableTeamId;
  sim: () => GameSimulation;
}

declare global {
  interface Window {
    __AOE_DEBUG__?: AoeDebugApi;
  }
}

interface ExtendedWorldRenderer {
  render: (
    dt: number,
    snapshot: SimSnapshot | null,
    fog: FogOfWar | null,
    simAlpha?: number,
    syncIntervalSec?: number,
    isRemoteClient?: boolean
  ) => void;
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

function pickFreshMapSeed(): number {
  const rawSeed = new URLSearchParams(window.location.search).get('seed')?.trim();
  if (rawSeed) {
    const parsed = Number(rawSeed);
    if (Number.isSafeInteger(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return Math.floor(Math.random() * 900000) + 100000;
}

function getSelectedPlayerUnitIds(snap: SimSnapshot, localTeam: TeamId, selection: SelectionTarget): number[] {
  if (selection.kind !== 'units') return [];
  const valid = new Set(
    snap.units
      .filter((u) => u.team === localTeam && u.hp > 0 && u.garrisonedInId === null)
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
  canvas.addEventListener('webglcontextlost', (ev) => {
    ev.preventDefault();
    console.warn('[OKAMI] WebGL context lost — waiting for restore...');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    console.info('[OKAMI] WebGL context restored.');
  });
  const camera = worldRenderer.cameraController;
  const vfx = worldRenderer.vfx;
  const sound = new SoundEngine();

  let sim: GameSimulation = new GameSimulation({
    playerCiv: 'oda',
    aiCiv: 'takeda',
    seed: pickFreshMapSeed(),
  });
  const QUALITY_ORDER: readonly QualityPreset[] = ['potato', 'low', 'medium', 'high'];
  const QUALITY_RU_NAME: Record<QualityPreset, string> = {
    potato: 'Минимальная (слабый ПК)',
    low: 'Низкая',
    medium: 'Средняя',
    high: 'Высокая',
  };
  const QUALITY_STORAGE_KEY = 'okami_graphics_quality_v1';
  let savedQualityMode: QualitySettingMode | null = null;
  try {
    const raw = window.localStorage.getItem(QUALITY_STORAGE_KEY);
    if (raw === 'auto' || raw === 'potato' || raw === 'low' || raw === 'medium' || raw === 'high') {
      savedQualityMode = raw;
    }
  } catch {
    // ignore storage errors
  }
  let autoQualityEnabled = savedQualityMode === null || savedQualityMode === 'auto';
  const recommendedQuality = worldRenderer.detectRecommendedQuality();
  let currentQualityLevel: QualityPreset =
    savedQualityMode && savedQualityMode !== 'auto' ? savedQualityMode : recommendedQuality;
  const autoMaxQualityIdx = QUALITY_ORDER.indexOf(recommendedQuality);
  let autoMatchWarmupSec = 0;
  let autoWindowSec = 0;
  let autoWindowFrames = 0;
  const autoWindowFrameTimes: number[] = [];
  let autoLowStreak = 0;
  let autoHighStreak = 0;
  let autoLastStepDownMs = 0;
  let autoLastUpgradeMs = 0;
  worldRenderer.setQuality(currentQualityLevel);

  let isMatchActive = false;
  let simAccumulator = 0;
  let hostPendingImmediateFlush = false;
  let sandboxBuildKind: BuildingKind | null = null;
  let activeBrushPower: BrushPowerId | null = null;
  let selectedAnimalId: number | null = null;
  let selectedResourceId: number | null = null;
  let localTeam: PlayableTeamId = 0;
  let remoteSnapshot: SimSnapshot | null = null;
  let lastRemoteSyncMs = performance.now();
  let lastClientFogMs = 0;
  let localSelectedUnitIds: number[] = [];
  let localSelectedBuildingIds: number[] = [];
  let clientDismissedDialogId: number | null = null;

  let fpsFrames = 0;
  let fpsAccum = 0;
  let currentFps = 60;
  const frameTimeRing = new Float32Array(30);
  let frameTimeIdx = 0;
  let frameTimeCount = 0;
  let avgFrameMs = 0;
  let maxFrameMs = 0;

  // Unlock WebAudio on first user gesture
  const unlockAudio = (): void => {
    sound.unlock();
  };
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });

  let input: InputController;
  let hud: HudController;

  const isRemoteClient = (): boolean => mp.getRole() === 'client';

  const getActiveSnapshot = (): SimSnapshot => {
    if (isRemoteClient() && remoteSnapshot) {
      return remoteSnapshot;
    }
    return sim.getSnapshot();
  };

  const applyLocalSelectionFlags = (snap: SimSnapshot): void => {
    const uSet = new Set(localSelectedUnitIds);
    const bSet = new Set(localSelectedBuildingIds);
    for (let i = 0; i < snap.units.length; i++) {
      const u = snap.units[i]!;
      u.selected = uSet.has(u.id);
    }
    for (let i = 0; i < snap.buildings.length; i++) {
      const b = snap.buildings[i]!;
      b.selected = bSet.has(b.id);
    }
  };

  const setLocalTeamEverywhere = (team: PlayableTeamId): void => {
    localTeam = team;
    sim.getFog().setLocalTeam(team);
    worldRenderer.setLocalTeam(team);
    input.setLocalTeam(team);
    hud.setLocalTeam(team);
    sound.setLocalTeam(team);
  };

  const executeCommandWithReason = (
    team: PlayableTeamId,
    cmd: NetCommand,
  ): { ok: boolean; reason?: string } => {
    const snap = sim.getSnapshot();
    const filterOwnedUnits = (ids: number[]): number[] =>
      ids.filter((id) => {
        const u = snap.units.find((item) => item.id === id);
        return Boolean(u && u.team === team && u.hp > 0);
      });
    const ownsBuilding = (buildingId: number): boolean => {
      const b = snap.buildings.find((item) => item.id === buildingId);
      return Boolean(b && b.team === team && b.hp > 0);
    };

    switch (cmd.type) {
      case 'move': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0) sim.issueMove(ids, cmd.x, cmd.z, cmd.attackMove, Boolean(cmd.queued));
        return { ok: ids.length > 0 };
      }
      case 'move_slots': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0 && cmd.slots.length > 0) {
          sim.issueFormationLineMove(ids, cmd.slots, Boolean(cmd.attackMove), Boolean(cmd.queued));
        }
        return { ok: ids.length > 0 && cmd.slots.length > 0 };
      }
      case 'attack_unit': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0) sim.issueAttackUnit(ids, cmd.targetId, Boolean(cmd.queued));
        return { ok: ids.length > 0 };
      }
      case 'attack_building': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0) sim.issueAttackBuilding(ids, cmd.targetId, Boolean(cmd.queued));
        return { ok: ids.length > 0 };
      }
      case 'hunt_animal': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0) sim.issueHuntAnimal(ids, cmd.animalId, Boolean(cmd.queued));
        return { ok: ids.length > 0 };
      }
      case 'attack_animal': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0) sim.issueAttackAnimal(ids, cmd.targetId, Boolean(cmd.queued));
        return { ok: ids.length > 0 };
      }
      case 'gather': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0) sim.issueGather(ids, cmd.resourceId, Boolean(cmd.queued));
        return { ok: ids.length > 0 };
      }
      case 'gather_farm':
      case 'work_farm': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0) sim.issueGatherFarm(ids, cmd.farmId, Boolean(cmd.queued));
        return { ok: ids.length > 0 };
      }
      case 'repair': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0) sim.issueRepair(ids, cmd.buildingId, Boolean(cmd.queued));
        return { ok: ids.length > 0 };
      }
      case 'return_resource': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0) sim.issueReturnResource(ids, cmd.dropoffId, Boolean(cmd.queued));
        return { ok: ids.length > 0 };
      }
      case 'garrison': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0) sim.issueGarrison(ids, cmd.buildingId, Boolean(cmd.queued));
        return { ok: ids.length > 0 };
      }
      case 'patrol': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0) sim.issuePatrol(ids, cmd.x, cmd.z, Boolean(cmd.queued));
        return { ok: ids.length > 0 };
      }
      case 'ungarrison': {
        if (!ownsBuilding(cmd.buildingId)) return { ok: false };
        sim.issueUngarrison(cmd.buildingId);
        return { ok: true };
      }
      case 'set_rally':
      case 'rally': {
        if (!ownsBuilding(cmd.buildingId)) return { ok: false };
        sim.setRallyPoint(cmd.buildingId, cmd.x, cmd.z, {
          ...(cmd.kind !== undefined ? { kind: cmd.kind as RallyTarget['kind'] } : {}),
          ...(cmd.targetId !== undefined ? { targetId: cmd.targetId } : {}),
          ...(cmd.resourceKind !== undefined ? { resourceKind: cmd.resourceKind as ResourceKind } : {}),
        });
        return { ok: true };
      }
      case 'build': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length === 0) return { ok: false, reason: 'Нет доступных строителей' };
        const built = sim.issueBuild(ids, cmd.kind, cmd.x, cmd.z, cmd.rotation, Boolean(cmd.queued));
        return built
          ? { ok: true }
          : { ok: false, reason: 'Нельзя построить здесь или недостаточно ресурсов' };
      }
      case 'build_wall_line': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length === 0) return { ok: false, reason: 'Нет доступных строителей' };
        const created = sim.issueBuildWallLine(ids, cmd.segments);
        return created.length > 0
          ? { ok: true }
          : { ok: false, reason: 'Нельзя построить стену здесь или недостаточно камня' };
      }
      case 'queue_unit': {
        const ok = ownsBuilding(cmd.buildingId) ? sim.queueUnit(cmd.buildingId, cmd.unitKind) : false;
        return ok
          ? { ok: true }
          : { ok: false, reason: 'Недостаточно ресурсов, населения или мест в очереди' };
      }
      case 'queue_tech': {
        const ok = ownsBuilding(cmd.buildingId) ? sim.queueTech(cmd.buildingId, cmd.techId) : false;
        return ok
          ? { ok: true }
          : { ok: false, reason: 'Недостаточно ресурсов или исследование недоступно' };
      }
      case 'queue_age_up': {
        const ok = ownsBuilding(cmd.buildingId) ? sim.queueAgeUp(cmd.buildingId, cmd.ageTechId) : false;
        return ok
          ? { ok: true }
          : { ok: false, reason: 'Недостаточно ресурсов для перехода в эпоху' };
      }
      case 'cancel_queue':
        if (!ownsBuilding(cmd.buildingId)) return { ok: false };
        sim.cancelQueueItem(cmd.buildingId, cmd.index);
        return { ok: true };
      case 'cancel_building':
        return { ok: ownsBuilding(cmd.buildingId) ? sim.cancelIncompleteBuilding(cmd.buildingId) : false };
      case 'demolish_building': {
        const ok = ownsBuilding(cmd.buildingId) ? sim.demolishBuilding(team, cmd.buildingId) : false;
        return ok ? { ok: true } : { ok: false, reason: 'Нельзя снести эту постройку' };
      }
      case 'toggle_gate_lock':
        return { ok: ownsBuilding(cmd.buildingId) ? sim.toggleGateLock(team, cmd.buildingId) : false };
      case 'convert_wall_to_gate': {
        const ok = ownsBuilding(cmd.wallBuildingId) ? sim.convertWallToGate(team, cmd.wallBuildingId) : false;
        return ok ? { ok: true } : { ok: false, reason: 'Нужно 30 дерева и 30 камня' };
      }
      case 'call_town_guards':
        return sim.callTownGuards(team, cmd.buildingId);
      case 'accept_peasant_quest':
        return { ok: sim.acceptPeasantQuest(team, cmd.questId) };
      case 'decline_peasant_quest':
        sim.declinePeasantQuest(cmd.questId);
        return { ok: true };
      case 'pray_at_altar': {
        const ok = ownsBuilding(cmd.buildingId) ? sim.prayAtAltar(team, cmd.buildingId) : false;
        return ok ? { ok: true } : { ok: false, reason: 'Молитва недоступна или недостаточно ресурсов' };
      }
      case 'market_trade': {
        const ok = sim.marketTrade(team, cmd.action, cmd.kind);
        return ok ? { ok: true } : { ok: false, reason: 'Сделка на рынке невозможна' };
      }
      case 'set_stance': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0) sim.issueSetStance(ids, cmd.stance);
        return { ok: ids.length > 0 };
      }
      case 'set_formation': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0) sim.issueSetFormation(ids, cmd.formation);
        return { ok: ids.length > 0 };
      }
      case 'stop': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length > 0) sim.issueStop(ids);
        return { ok: ids.length > 0 };
      }
      case 'brush': {
        const ok = sim.castBrushPower(team, cmd.powerId, cmd.x, cmd.z);
        return ok ? { ok: true } : { ok: false, reason: 'Недостаточно духа для силы кисти' };
      }
      case 'hero_skill':
        return sim.castHeroSkill(team, cmd.heroUnitId, cmd.slot, cmd.targetX, cmd.targetZ, cmd.targetUnitId);
      case 'shinobi_stealth': {
        const ids = filterOwnedUnits(cmd.unitIds);
        if (ids.length === 0) return { ok: false, reason: 'Нет доступных синоби' };
        return sim.activateShinobiStealth(team, ids);
      }
      case 'sunmo_gift':
        return sim.castSunmoGift(team);
      default:
        return { ok: false };
    }
  };

  const executeCommandForTeam = (team: PlayableTeamId, cmd: NetCommand): boolean =>
    executeCommandWithReason(team, cmd).ok;

  const clientOptimisticOrders = new Map<
    number,
    { expiresMs: number; rot: number; animState: UnitEntity['animState'] }
  >();

  const applyOptimisticRemoteOrderVisuals = (cmd: NetCommand): void => {
    if (!remoteSnapshot) return;
    const optWindowMs = Math.max(
      150,
      Math.min(
        360,
        ((mp as unknown as { getEstimatedRttMs?: () => number }).getEstimatedRttMs?.() ?? 100) + 70
      )
    );
    const expiresMs = performance.now() + optWindowMs;
    let unitIds: number[] | null = null;
    let targetX: number | null = null;
    let targetZ: number | null = null;
    let slots: Array<{ x: number; z: number }> | null = null;

    switch (cmd.type) {
      case 'move':
      case 'patrol':
      case 'build':
        unitIds = cmd.unitIds;
        targetX = cmd.x;
        targetZ = cmd.z;
        break;
      case 'move_slots':
        unitIds = cmd.unitIds;
        slots = cmd.slots;
        break;
      case 'build_wall_line':
        if (cmd.segments.length > 0) {
          unitIds = cmd.unitIds;
          targetX = cmd.segments[0]!.x;
          targetZ = cmd.segments[0]!.z;
        }
        break;
      case 'attack_unit': {
        const t = remoteSnapshot.units.find((u) => u.id === cmd.targetId);
        if (t) {
          unitIds = cmd.unitIds;
          targetX = t.x;
          targetZ = t.z;
        }
        break;
      }
      case 'attack_building': {
        const b = remoteSnapshot.buildings.find((item) => item.id === cmd.targetId);
        if (b) {
          unitIds = cmd.unitIds;
          targetX = b.x;
          targetZ = b.z;
        }
        break;
      }
      case 'repair':
      case 'garrison': {
        const b = remoteSnapshot.buildings.find((item) => item.id === cmd.buildingId);
        if (b) {
          unitIds = cmd.unitIds;
          targetX = b.x;
          targetZ = b.z;
        }
        break;
      }
      case 'gather': {
        const r = remoteSnapshot.resources.find((item) => item.id === cmd.resourceId);
        if (r) {
          unitIds = cmd.unitIds;
          targetX = r.x;
          targetZ = r.z;
        }
        break;
      }
      case 'gather_farm':
      case 'work_farm': {
        const b = remoteSnapshot.buildings.find((item) => item.id === cmd.farmId);
        if (b) {
          unitIds = cmd.unitIds;
          targetX = b.x;
          targetZ = b.z;
        }
        break;
      }
      case 'hunt_animal': {
        const a = remoteSnapshot.animals.find((item) => item.id === cmd.animalId);
        if (a) {
          unitIds = cmd.unitIds;
          targetX = a.x;
          targetZ = a.z;
        }
        break;
      }
      case 'stop': {
        const idSet = new Set(cmd.unitIds);
        for (let i = 0; i < remoteSnapshot.units.length; i++) {
          const u = remoteSnapshot.units[i]!;
          if (u.team === localTeam && idSet.has(u.id)) {
            u.vx = 0;
            u.vz = 0;
            u.animState = 'Idle';
            clientOptimisticOrders.set(u.id, { expiresMs, rot: u.rotation, animState: 'Idle' });
          }
        }
        return;
      }
      default:
        return;
    }

    if (!unitIds || unitIds.length === 0) return;
    const idIndex = new Map<number, number>();
    for (let i = 0; i < unitIds.length; i++) {
      idIndex.set(unitIds[i]!, i);
    }

    for (let i = 0; i < remoteSnapshot.units.length; i++) {
      const u = remoteSnapshot.units[i]!;
      if (u.team !== localTeam) continue;
      const idx = idIndex.get(u.id);
      if (idx === undefined) continue;
      const tx = slots ? (slots[Math.min(idx, slots.length - 1)]?.x ?? null) : targetX;
      const tz = slots ? (slots[Math.min(idx, slots.length - 1)]?.z ?? null) : targetZ;
      if (tx === null || tz === null) continue;
      const dx = tx - u.x;
      const dz = tz - u.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.35) {
        const rot = Math.atan2(dx, dz);
        u.rotation = rot;
        u.animState = 'Walk';
        clientOptimisticOrders.set(u.id, { expiresMs, rot, animState: 'Walk' });
      }
    }
  };

  const dispatchLocalCommand = (cmd: NetCommand): boolean => {
    if (isRemoteClient()) {
      mp.sendCommand(cmd);
      applyOptimisticRemoteOrderVisuals(cmd);
      return true;
    }
    return executeCommandForTeam(localTeam, cmd);
  };

  const remoteRemovedSet = new Set<number>();
  const remoteUnitMap = new Map<number, UnitEntity>();
  const remoteBuildingMap = new Map<number, BuildingEntity>();
  const remoteAnimalMap = new Map<number, AnimalEntity>();
  const remoteResourceMap = new Map<number, SimSnapshot['resources'][number]>();

  const applyRemoteStateSync = (state: CompactStateSync): void => {
    const nowMs = performance.now();
    const isFirstSync = !remoteSnapshot || lastClientFogMs === 0;
    const shouldUpdateFog = isFirstSync || nowMs - lastClientFogMs >= 180;
    const fogDt = isFirstSync ? 0.26 : Math.min(0.5, Math.max(0.016, (nowMs - lastClientFogMs) / 1000));
    if (shouldUpdateFog) {
      lastClientFogMs = nowMs;
    }
    lastRemoteSyncMs = nowMs;

    const prevDialogId = remoteSnapshot?.activeDialog?.id ?? null;
    const baseSnap = remoteSnapshot ?? sim.getSnapshot();
    if (state.resourceDeltas.length > 0) {
      remoteResourceMap.clear();
      for (let i = 0; i < baseSnap.resources.length; i++) {
        const r = baseSnap.resources[i]!;
        remoteResourceMap.set(r.id, r);
      }
      for (let i = 0; i < state.resourceDeltas.length; i++) {
        const d = state.resourceDeltas[i]!;
        const r = remoteResourceMap.get(d.id);
        if (r) {
          r.amount = d.amount;
          r.depleted = d.depleted;
        }
      }
    }

    let nextUnits: UnitEntity[];
    if (state.isDelta && remoteSnapshot) {
      remoteRemovedSet.clear();
      if (state.removedUnitIds) {
        for (let i = 0; i < state.removedUnitIds.length; i++) {
          remoteRemovedSet.add(state.removedUnitIds[i]!);
        }
      }
      remoteUnitMap.clear();
      for (let i = 0; i < state.units.length; i++) {
        const u = state.units[i]!;
        remoteUnitMap.set(u.id, u);
      }
      nextUnits = [];
      for (let i = 0; i < remoteSnapshot.units.length; i++) {
        const prevU = remoteSnapshot.units[i]!;
        if (remoteRemovedSet.has(prevU.id)) continue;
        const upd = remoteUnitMap.get(prevU.id);
        if (upd) {
          nextUnits.push(upd);
          remoteUnitMap.delete(prevU.id);
        } else {
          nextUnits.push(prevU);
        }
      }
      for (const addedU of remoteUnitMap.values()) {
        nextUnits.push(addedU);
      }
    } else {
      nextUnits = state.units;
    }

    let nextBuildings: BuildingEntity[];
    if (state.isDelta && remoteSnapshot) {
      remoteRemovedSet.clear();
      if (state.removedBuildingIds) {
        for (let i = 0; i < state.removedBuildingIds.length; i++) {
          remoteRemovedSet.add(state.removedBuildingIds[i]!);
        }
      }
      remoteBuildingMap.clear();
      for (let i = 0; i < state.buildings.length; i++) {
        const b = state.buildings[i]!;
        remoteBuildingMap.set(b.id, b);
      }
      nextBuildings = [];
      for (let i = 0; i < remoteSnapshot.buildings.length; i++) {
        const prevB = remoteSnapshot.buildings[i]!;
        if (remoteRemovedSet.has(prevB.id)) continue;
        const upd = remoteBuildingMap.get(prevB.id);
        if (upd) {
          nextBuildings.push(upd);
          remoteBuildingMap.delete(prevB.id);
        } else {
          nextBuildings.push(prevB);
        }
      }
      for (const addedB of remoteBuildingMap.values()) {
        nextBuildings.push(addedB);
      }
    } else {
      nextBuildings = state.buildings;
    }

    let nextAnimals: AnimalEntity[];
    if (state.isDelta && remoteSnapshot) {
      remoteRemovedSet.clear();
      if (state.removedAnimalIds) {
        for (let i = 0; i < state.removedAnimalIds.length; i++) {
          remoteRemovedSet.add(state.removedAnimalIds[i]!);
        }
      }
      remoteAnimalMap.clear();
      for (let i = 0; i < state.animals.length; i++) {
        const a = state.animals[i]!;
        remoteAnimalMap.set(a.id, a);
      }
      nextAnimals = [];
      for (let i = 0; i < remoteSnapshot.animals.length; i++) {
        const prevA = remoteSnapshot.animals[i]!;
        if (remoteRemovedSet.has(prevA.id)) continue;
        const upd = remoteAnimalMap.get(prevA.id);
        if (upd) {
          nextAnimals.push(upd);
          remoteAnimalMap.delete(prevA.id);
        } else {
          nextAnimals.push(prevA);
        }
      }
      for (const addedA of remoteAnimalMap.values()) {
        nextAnimals.push(addedA);
      }
    } else {
      nextAnimals = state.animals;
    }

    const dlg =
      state.activeDialog && state.activeDialog.id !== clientDismissedDialogId
        ? state.activeDialog
        : null;

    remoteSnapshot = {
      ...baseSnap,
      tick: state.tick,
      elapsedSeconds: state.elapsedSeconds,
      paused: state.paused,
      gameSpeed: state.gameSpeed,
      winner: state.winner,
      playerCount: state.playerCount,
      players: state.players,
      units: nextUnits,
      buildings: nextBuildings,
      animals: nextAnimals,
      projectiles: state.projectiles,
      treasures: state.treasures ?? baseSnap.treasures,
      sacredSites: state.sacredSites ?? remoteSnapshot?.sacredSites ?? baseSnap.sacredSites,
      lavaFissures: state.lavaFissures,
      solarSuns: state.solarSuns,
      samuraiQuest: state.samuraiQuest ?? baseSnap.samuraiQuest,
      edoiaQuest: state.edoiaQuest ?? baseSnap.edoiaQuest,
      peasantQuests: state.peasantQuests ?? baseSnap.peasantQuests,
      sunmoPeaceTimer: state.sunmoPeaceTimer,
      activeDialog: dlg,
      events: state.events,
    };

    if (clientOptimisticOrders.size > 0) {
      for (let i = 0; i < nextUnits.length; i++) {
        const u = nextUnits[i]!;
        const opt = clientOptimisticOrders.get(u.id);
        if (!opt) continue;
        if (nowMs >= opt.expiresMs) {
          clientOptimisticOrders.delete(u.id);
        } else if (opt.animState === 'Walk') {
          if (u.vx * u.vx + u.vz * u.vz > 0.04 || u.animState !== 'Idle') {
            clientOptimisticOrders.delete(u.id);
          } else {
            u.rotation = opt.rot;
            u.animState = 'Walk';
          }
        } else if (opt.animState === 'Idle') {
          if (u.vx * u.vx + u.vz * u.vz < 0.04 && u.animState === 'Idle') {
            clientOptimisticOrders.delete(u.id);
          } else {
            u.animState = 'Idle';
          }
        }
      }
    }

    applyLocalSelectionFlags(remoteSnapshot);
    if (shouldUpdateFog) {
      sim.getFog().update(fogDt, remoteSnapshot.units, remoteSnapshot.buildings, false);
    }
    if (state.events.length > 0 && !document.hidden) {
      handleSimEvents(state.events);
    }
    if (state.events.length > 0 || state.winner !== null || state.activeDialog?.id !== prevDialogId) {
      hud.markDirty();
    }
  };

  const mp = new MultiplayerSession({
    onLobbyUpdated: (view) => {
      hud.updateMultiplayerLobby(view);
      if (view.role === 'idle') {
        hud.setNetworkPing(null);
      }
    },
    onStatus: (msg, tone) => hud.setMpStatus(msg, tone),
    onChat: (sender, text) => hud.appendMpChat(sender, text),
    onMatchStart: (cfg, myTeam, isHost) => {
      void startMultiplayerMatch(cfg, myTeam, isHost);
    },
    onRemoteCommand: (team, cmd) => {
      const res = executeCommandWithReason(team, cmd);
      if (!res.ok && res.reason) {
        mp.sendCommandFeedback(team, false, res.reason);
      } else if (res.ok && isMatchActive) {
        const events = sim.drainEvents();
        if (events.length > 0) {
          mp.queueHostEvents(events);
          handleSimEvents(events);
        }
        switch (cmd.type) {
          case 'move':
          case 'move_slots':
          case 'attack_unit':
          case 'attack_building':
          case 'hunt_animal':
          case 'attack_animal':
          case 'gather':
          case 'gather_farm':
          case 'work_farm':
          case 'repair':
          case 'return_resource':
          case 'garrison':
          case 'patrol':
            hostPendingImmediateFlush = true;
            break;
          default:
            mp.flushImmediateDelta(sim.getSnapshot());
            break;
        }
      }
    },
    onCommandFeedback: (msg) => {
      if (!msg.ok && msg.reason) {
        sound.playError();
        hud.showToast('Приказ отклонён', msg.reason, 'danger');
      }
    },
    onStateSync: (state) => {
      applyRemoteStateSync(state);
    },
    onHostClosed: (reason) => {
      isMatchActive = false;
      hostPendingImmediateFlush = false;
      remoteSnapshot = null;
      lastClientFogMs = 0;
      clientOptimisticOrders.clear();
      hud.setNetworkPing(null);
      hud.showMainMenu();
      hud.showToast('Сервер закрыт', reason, 'danger');
    },
    onPingUpdated: (rttMs, syncHz, serverRttMs) => {
      hud.setNetworkPing(rttMs, syncHz, serverRttMs);
    },
  });

  const setActiveBrushPower = (power: BrushPowerId | null): void => {
    if (power !== null) {
      sandboxBuildKind = null;
      input.startBrushCast(power);
    } else {
      input.cancelBrushCast();
    }
  };

  const castBrushPowerAt = (powerId: BrushPowerId, x: number, z: number): boolean => {
    const ok = dispatchLocalCommand({ type: 'brush', powerId, x, z });
    if (!ok) {
      sound.playError();
      return false;
    }

    hud.markDirty();
    return true;
  };

  const triggerSunmoGift = (): void => {
    if (isRemoteClient()) {
      const p = getActiveSnapshot().players[localTeam];
      if (!p?.sunmoGiftUnlocked) {
        sound.playError();
        hud.showToast('Дар Суньмо заблокирован', 'Разгромите деревню Шумонов и вернитесь к племени Эдуя!', 'info');
        return;
      }
      if ((p.sunmoGiftCooldown ?? 0) > 0.5) {
        sound.playError();
        hud.showToast('Дар Суньмо перезаряжается', `Осталось ${Math.ceil(p.sunmoGiftCooldown ?? 0)}с`, 'danger');
        return;
      }
      mp.sendCommand({ type: 'sunmo_gift' });
      return;
    }
    const res = sim.castSunmoGift(localTeam);
    if (!res.ok) {
      sound.playError();
      if (res.reason) hud.showToast('Дар Богини Суньмо', res.reason, 'info');
    } else {
      hud.markDirty();
    }
  };

  const syncTimeOfDayHud = (announce = false): void => {
    const tod = worldRenderer.getTimeOfDayState();
    hud.updateTimeOfDay(tod.phase, tod.comicIntensity, tod.autoCycle, announce);
  };

  const armHeroSkillWithChecks = (heroUnitId: number, slot: 0 | 1 | 2 | 3): void => {
    const snap = getActiveSnapshot();
    const hero = snap.units.find(
      (u) =>
        u.id === heroUnitId &&
        u.team === localTeam &&
        u.hp > 0 &&
        u.garrisonedInId === null &&
        UNITS[u.kind].isAltarHero
    );
    if (!hero) {
      sound.playError();
      return;
    }
    if ((hero.stunTimer ?? 0) > 0 || hero.grappledByAnimalId != null) {
      sound.playError();
      hud.showToast('Способность Героя', 'Герой оглушён', 'danger');
      return;
    }
    const skills = getHeroSkills(hero.kind);
    const meta = skills[slot];
    if (!meta) return;
    const cd = hero.heroSkillCooldowns?.[slot] ?? 0;
    if (cd > 0.05) {
      sound.playError();
      hud.showToast('Способность Героя', `Перезарядка: ${Math.ceil(cd)}с`, 'danger');
      return;
    }
    const mana = hero.heroMana ?? 0;
    if (mana < meta.manaCost) {
      sound.playError();
      hud.showToast('Способность Героя', `Недостаточно маны (нужно ${meta.manaCost})`, 'danger');
      return;
    }
    if (hero.kind === 'hero_shiro' && slot === 0 && (hero.shiroDismountedTimer ?? 0) > 0.05) {
      sound.playError();
      hud.showToast('Способность Героя', 'Дракон Кансай сейчас летит отдельно от Широ!', 'danger');
      return;
    }
    sound.playUiClick();
    input.armHeroSkill(heroUnitId, hero.kind, slot);
  };

  const hudCallbacks: HudCallbacks = {
    onStartMatch: (config) => {
      mp.disconnect(false);
      remoteSnapshot = null;
      void startMatch(config);
    },
    onOpenSkirmishSetup: () => {
      mp.disconnect(false);
      remoteSnapshot = null;
      clientOptimisticOrders.clear();
      hostPendingImmediateFlush = false;
      isMatchActive = false;
      sandboxBuildKind = null;
      setActiveBrushPower(null);
      sim.setPaused(true);
      input.setEnabled(false);
      camera.edgeScrollEnabled = false;
      hud.showTitleScreen();
    },
    onOpenMultiplayer: () => {
      isMatchActive = false;
      sandboxBuildKind = null;
      setActiveBrushPower(null);
      sim.setPaused(true);
      input.setEnabled(false);
      camera.edgeScrollEnabled = false;
      hud.updateMultiplayerLobby(mp.getLobbyView());
      hud.showMultiplayerModal();
    },
    onStartTraining: () => {
      mp.disconnect(false);
      remoteSnapshot = null;
      void startTraining();
    },
    onReturnToMainMenu: () => {
      if (mp.getRole() === 'host') {
        void mp.stopHost();
      } else {
        mp.disconnect(false);
      }
      remoteSnapshot = null;
      clientOptimisticOrders.clear();
      hostPendingImmediateFlush = false;
      isMatchActive = false;
      sandboxBuildKind = null;
      setActiveBrushPower(null);
      sim.setPaused(true);
      input.setEnabled(false);
      camera.edgeScrollEnabled = false;
      hud.showMainMenu();
    },
    onCastSunmoGift: () => {
      triggerSunmoGift();
    },
    onDismissQuestDialog: () => {
      const dlg = getActiveSnapshot().activeDialog;
      if (dlg) {
        clientDismissedDialogId = dlg.id;
      }
      if (!isRemoteClient()) {
        sim.dismissActiveDialog();
      } else if (remoteSnapshot) {
        remoteSnapshot.activeDialog = null;
      }
      hud.markDirty();
    },
    onAcceptPeasantQuest: (questId: number) => {
      if (isRemoteClient()) {
        const snap = getActiveSnapshot();
        const q = snap.peasantQuests.find((x) => x.id === questId);
        const player = snap.players[localTeam];
        if (q && q.kind === 'donate' && player) {
          const res = player.resources;
          if (
            res.wood < (q.requestWood ?? 0) ||
            res.food < (q.requestFood ?? 0) ||
            res.stone < (q.requestStone ?? 0)
          ) {
            sound.playError();
            hud.showToast('Недостаточно ресурсов', 'Не хватает ресурсов для помощи хутору.', 'danger');
            return;
          }
        }
        dispatchLocalCommand({ type: 'accept_peasant_quest', questId });
        sound.playUiClick();
        if (remoteSnapshot?.activeDialog?.peasantQuestId === questId) {
          remoteSnapshot.activeDialog = null;
        }
        hud.markDirty();
        return;
      }
      const ok = dispatchLocalCommand({ type: 'accept_peasant_quest', questId });
      if (ok) {
        sound.playUiClick();
      } else {
        sound.playError();
        hud.showToast('Недостаточно ресурсов', 'Не хватает ресурсов для помощи хутору.', 'danger');
      }
      hud.markDirty();
    },
    onDeclinePeasantQuest: (questId: number) => {
      dispatchLocalCommand({ type: 'decline_peasant_quest', questId });
      if (isRemoteClient() && remoteSnapshot?.activeDialog?.peasantQuestId === questId) {
        remoteSnapshot.activeDialog = null;
      }
      hud.markDirty();
    },
    onMpHostStart: (hostName, port, playerCount, startAge) => {
      void mp.startHost(hostName, port, playerCount, startAge);
    },
    onMpHostStop: () => {
      void mp.stopHost();
    },
    onMpJoin: (name, address, roomCode) => {
      mp.joinHost(name, address, roomCode);
    },
    onMpRefreshRooms: () => mp.fetchOpenRooms(),
    onMpLeave: () => {
      if (mp.getRole() === 'host') {
        void mp.stopHost();
      } else {
        mp.disconnect(true);
      }
    },
    onMpSelectCiv: (team, civ) => {
      mp.setSlotCiv(team, civ);
    },
    onMpToggleSlotAi: (team, enabled) => {
      mp.setSlotAi(team, enabled);
    },
    onMpSetAllBots: (enabled) => {
      mp.setAllBotsEnabled(enabled);
    },
    onMpChangeConfig: (playerCount, startAge) => {
      mp.updateHostConfig(playerCount, startAge);
    },
    onMpSendChat: (text) => {
      mp.sendChat(text);
    },
    onMpLaunchMatch: () => {
      mp.launchMatch();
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
    onSandboxAdjustKarma: (delta: number) => {
      sim.sandboxAdjustKarma(localTeam, delta);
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
      if (!dispatchLocalCommand({ type: 'queue_unit', buildingId, unitKind })) {
        sound.playError();
      }
    },
    onResearchTech: (buildingId: number, techId: TechId) => {
      if (!dispatchLocalCommand({ type: 'queue_tech', buildingId, techId })) {
        sound.playError();
      }
    },
    onAgeUp: (buildingId: number, ageTechId: AgeTechId) => {
      if (!dispatchLocalCommand({ type: 'queue_age_up', buildingId, ageTechId })) {
        sound.playError();
      }
    },
    onCancelQueue: (buildingId: number, index: number) => {
      dispatchLocalCommand({ type: 'cancel_queue', buildingId, index });
    },
    onMarketTrade: (action: 'buy' | 'sell', kind: 'wood' | 'food' | 'stone') => {
      if (!dispatchLocalCommand({ type: 'market_trade', action, kind })) {
        sound.playError();
      }
    },
    onSetStance: (stance: UnitStance) => {
      const ids = getSelectedPlayerUnitIds(getActiveSnapshot(), localTeam, input.getSelection());
      if (ids.length > 0) {
        dispatchLocalCommand({ type: 'set_stance', unitIds: ids, stance });
      }
    },
    onSetFormation: (formation: FormationKind) => {
      const ids = getSelectedPlayerUnitIds(getActiveSnapshot(), localTeam, input.getSelection());
      if (ids.length > 0) {
        dispatchLocalCommand({ type: 'set_formation', unitIds: ids, formation });
      }
    },
    onUngarrison: (buildingId: number) => {
      dispatchLocalCommand({ type: 'ungarrison', buildingId });
    },
    onDemolishBuilding: (buildingId: number) => {
      if (isRemoteClient()) {
        const snap = getActiveSnapshot();
        const b = snap.buildings.find((x) => x.id === buildingId && x.team === localTeam);
        if (
          b?.kind === 'town_center' &&
          snap.buildings.filter((x) => x.team === localTeam && x.kind === 'town_center' && x.hp > 0).length <= 1
        ) {
          sound.playError();
          hud.showToast('Снос запрещён', 'Нельзя снести последнюю Главную усадьбу!', 'danger');
          return;
        }
        dispatchLocalCommand({ type: 'demolish_building', buildingId });
        input.clearSelection();
        sound.playUiClick();
        hud.markDirty();
        return;
      }
      const ok = dispatchLocalCommand({ type: 'demolish_building', buildingId });
      if (ok) {
        input.clearSelection();
        sound.playUiClick();
      } else {
        sound.playError();
      }
      hud.markDirty();
    },
    onToggleGateLock: (buildingId: number) => {
      if (isRemoteClient()) {
        dispatchLocalCommand({ type: 'toggle_gate_lock', buildingId });
        sound.playUiClick();
        hud.markDirty();
        return;
      }
      const ok = dispatchLocalCommand({ type: 'toggle_gate_lock', buildingId });
      if (ok) {
        const b = sim.getSnapshot().buildings.find((item) => item.id === buildingId);
        sound.playUiClick();
        hud.showToast(
          b?.gateLocked ? '門 · Ворота заперты' : '門 · Ворота открыты',
          b?.gateLocked
            ? 'Проход закрыт для всех отрядов, включая союзников.'
            : 'Ворота автоматически открываются перед вашими войсками.',
          'info'
        );
      } else {
        sound.playError();
      }
      hud.markDirty();
    },
    onConvertWallToGate: (wallBuildingId: number) => {
      if (isRemoteClient()) {
        const res = getActiveSnapshot().players[localTeam]?.resources;
        if (!res || res.wood < 30 || res.stone < 30) {
          sound.playError();
          hud.showToast('Недостаточно ресурсов', 'Для перестройки стены в ворота нужно 30 дерева и 30 камня.', 'danger');
          return;
        }
        dispatchLocalCommand({ type: 'convert_wall_to_gate', wallBuildingId });
        sound.playUiClick();
        hud.showToast(
          '門 · Стена перестроена в ворота',
          'Крепостные ворота готовы и открываются перед вашими войсками.',
          'gold'
        );
        hud.markDirty();
        return;
      }
      const ok = dispatchLocalCommand({ type: 'convert_wall_to_gate', wallBuildingId });
      if (ok) {
        sound.playUiClick();
        hud.showToast(
          '門 · Стена перестроена в ворота',
          'Крепостные ворота готовы и открываются перед вашими войсками.',
          'gold'
        );
      } else {
        sound.playError();
        hud.showToast('Недостаточно ресурсов', 'Для перестройки стены в ворота нужно 30 дерева и 30 камня.', 'danger');
      }
      hud.markDirty();
    },
    onPrayAtAltar: (buildingId: number) => {
      if (isRemoteClient()) {
        const snap = getActiveSnapshot();
        const player = snap.players[localTeam];
        if (snap.buildings.some((b) => b.team === localTeam && b.hp > 0 && b.kind === 'demon_barracks')) {
          sound.playError();
          hud.showToast('鬼 · Алтарь осквернён', 'Казарма Демонов осквернила земли — Богиня Кицунэ не принимает молитвы!', 'danger');
          return;
        }
        if ((player?.altarPrayerCooldown ?? 0) > 0.2) {
          sound.playError();
          hud.showToast('Молитва перезаряжается', `Осталось ${Math.ceil(player?.altarPrayerCooldown ?? 0)}с`, 'info');
          return;
        }
        if (!player || player.resources.gold < 45 || player.resources.food < 35) {
          sound.playError();
          hud.showToast('Недостаточно ресурсов', 'Для молитвы Богине Кицунэ нужно 35 риса и 45 золота.', 'danger');
          return;
        }
        dispatchLocalCommand({ type: 'pray_at_altar', buildingId });
        sound.playUiClick();
        hud.markDirty();
        return;
      }
      const ok = dispatchLocalCommand({ type: 'pray_at_altar', buildingId });
      if (ok) {
        sound.playUiClick();
      } else {
        sound.playError();
      }
      hud.markDirty();
    },
    onStopUnits: () => {
      const ids = getSelectedPlayerUnitIds(getActiveSnapshot(), localTeam, input.getSelection());
      if (ids.length > 0) {
        dispatchLocalCommand({ type: 'stop', unitIds: ids });
      }
    },
    onAttackMoveMode: () => {
      setActiveBrushPower(null);
      input.startAttackMoveMode();
    },
    onCastHeroSkill: (heroUnitId, slot) => {
      if (isRemoteClient()) {
        mp.sendCommand({ type: 'hero_skill', heroUnitId, slot });
        return;
      }
      const res = sim.castHeroSkill(localTeam, heroUnitId, slot);
      if (!res.ok) {
        sound.playError();
        if (res.reason) hud.showToast('Способность Героя', res.reason, 'danger');
      } else {
        hud.markDirty();
      }
    },
    onArmHeroSkill: (heroUnitId, slot) => {
      armHeroSkillWithChecks(heroUnitId, slot);
    },
    onCallTownGuards: (buildingId) => {
      if (isRemoteClient()) {
        mp.sendCommand({ type: 'call_town_guards', buildingId });
        sound.playTownGuardBell();
        hud.markDirty();
        return;
      }
      const res = sim.callTownGuards(localTeam, buildingId);
      if (!res.ok) {
        sound.playError();
        if (res.reason) hud.showToast('Стража усадьбы', res.reason, 'danger');
      } else {
        sound.playTownGuardBell();
        hud.showToast('СТРАЖА СОЗВАНА!', `На защиту вышли ${res.count} ополченцев (60с, без лимита населения)!`, 'gold');
        hud.markDirty();
      }
    },
    onResumeFromMenu: () => {
      if (!isRemoteClient() && sim.getSnapshot().paused) {
        sim.setPaused(false);
      }
      input.setEnabled(true);
      camera.edgeScrollEnabled = isMatchActive;
    },
    onActivateShinobiStealth: (unitIds) => {
      if (isRemoteClient()) {
        mp.sendCommand({ type: 'shinobi_stealth', unitIds });
        return;
      }
      const res = sim.activateShinobiStealth(localTeam, unitIds);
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
      currentQualityLevel = quality;
      extRenderer.setQuality?.(quality);
    },
    onQualityModeChange: (mode: QualitySettingMode) => {
      try {
        window.localStorage.setItem(QUALITY_STORAGE_KEY, mode);
      } catch {
        // ignore storage access errors
      }
      if (mode === 'auto') {
        autoQualityEnabled = true;
        autoLowStreak = 0;
        autoHighStreak = 0;
        autoLastStepDownMs = 0;
        autoWindowSec = 0;
        autoWindowFrames = 0;
        autoWindowFrameTimes.length = 0;
        const rec = worldRenderer.detectRecommendedQuality();
        currentQualityLevel = rec;
        worldRenderer.setQuality(rec);
        hud.setAutoAppliedQuality(rec, true);
        hud.showToast('Авто-графика включена', `Подобрано: ${QUALITY_RU_NAME[rec]}`, 'info');
      } else {
        autoQualityEnabled = false;
        currentQualityLevel = mode;
        worldRenderer.setQuality(mode);
        hud.setAutoAppliedQuality(mode, false);
        hud.showToast('Качество графики', `Применено: ${QUALITY_RU_NAME[mode]}`, 'info');
      }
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
      const snap = getActiveSnapshot();
      const unitIds = getSelectedPlayerUnitIds(snap, localTeam, sel);
      if (unitIds.length > 0) {
        dispatchLocalCommand({ type: 'move', unitIds, x, z, attackMove: false });
        const y = sim.getMap().sampleHeight(x, z);
        vfx.spawnMoveMarker(x, y, z);
        return;
      }
      if (sel.kind === 'building') {
        const b = snap.buildings.find((item) => item.id === sel.buildingId);
        if (b && b.team === localTeam && BUILDINGS[b.kind].trainableUnits.length > 0) {
          dispatchLocalCommand({ type: 'set_rally', buildingId: b.id, x, z });
          const y = sim.getMap().sampleHeight(x, z);
          vfx.spawnMoveMarker(x, y, z);
        }
      }
    },
    onSelectUnitById: (id: number) => {
      const snap = getActiveSnapshot();
      if (snap.units.some((u) => u.id === id && u.hp > 0)) {
        input.selectUnits([id]);
      } else if (snap.buildings.some((b) => b.id === id && b.hp > 0)) {
        input.selectBuilding(id);
      }
    },
    onCycleResourceWorkers: (kind, selectAll) => {
      input.selectVillagersByResource(kind, selectAll);
    },
    onSelectBuilding: (buildingId) => {
      input.selectBuilding(buildingId);
      const b = getActiveSnapshot().buildings.find((item) => item.id === buildingId);
      if (b) {
        camera.focusOn(b.x, b.z, false);
      }
    },
    onSelectAllMilitary: () => {
      input.selectAllMilitary();
    },
    onSelectControlGroup: (group, focus) => {
      input.activateControlGroup(group, focus);
    },
  };

  hud = new HudController(hudCallbacks, sound);

  const inputSink: InputCommandSink = {
    onSelectionChanged: (selection: SelectionTarget) => {
      hud.markDirty();
      hud.updateControlGroups(input.getControlGroupSummary());
      const snap = getActiveSnapshot();
      if (selection.kind === 'units') {
        selectedAnimalId = null;
        selectedResourceId = null;
        worldRenderer.setSelectedAnimalId(null);
        localSelectedUnitIds = [...selection.unitIds];
        localSelectedBuildingIds = [];
        if (isRemoteClient() && remoteSnapshot) {
          applyLocalSelectionFlags(remoteSnapshot);
        } else {
          sim.setSelection(selection.unitIds, []);
        }
        const playerUnits = selection.unitIds
          .map((id) => snap.units.find((u) => u.id === id))
          .filter((u): u is NonNullable<typeof u> => Boolean(u && u.team === localTeam && u.hp > 0));
        if (playerUnits.length > 0) {
          const isMilitary = playerUnits.some((u) => u.kind !== 'villager');
          sound.playSelectUnit(isMilitary);
        }
      } else if (selection.kind === 'building') {
        selectedAnimalId = null;
        selectedResourceId = null;
        worldRenderer.setSelectedAnimalId(null);
        localSelectedUnitIds = [];
        localSelectedBuildingIds = [selection.buildingId];
        if (isRemoteClient() && remoteSnapshot) {
          applyLocalSelectionFlags(remoteSnapshot);
        } else {
          sim.setSelection([], [selection.buildingId]);
        }
        const b = snap.buildings.find((item) => item.id === selection.buildingId);
        if (b && b.team === localTeam) {
          sound.playUiClick();
        }
      } else if (selection.kind === 'animal') {
        selectedAnimalId = selection.animalId;
        selectedResourceId = null;
        worldRenderer.setSelectedAnimalId(selectedAnimalId);
        localSelectedUnitIds = [];
        localSelectedBuildingIds = [];
        if (isRemoteClient() && remoteSnapshot) applyLocalSelectionFlags(remoteSnapshot);
        else sim.setSelection([], []);
        sound.playUiClick();
      } else if (selection.kind === 'resource') {
        selectedAnimalId = null;
        selectedResourceId = selection.resourceId;
        worldRenderer.setSelectedAnimalId(null);
        localSelectedUnitIds = [];
        localSelectedBuildingIds = [];
        if (isRemoteClient() && remoteSnapshot) applyLocalSelectionFlags(remoteSnapshot);
        else sim.setSelection([], []);
        sound.playUiClick();
      } else {
        selectedAnimalId = null;
        selectedResourceId = null;
        worldRenderer.setSelectedAnimalId(null);
        localSelectedUnitIds = [];
        localSelectedBuildingIds = [];
        if (isRemoteClient() && remoteSnapshot) applyLocalSelectionFlags(remoteSnapshot);
        else sim.setSelection([], []);
      }
    },
    onMoveUnits: (unitIds, x, z, queued) => {
      dispatchLocalCommand({ type: 'move', unitIds, x, z, attackMove: false, ...(queued ? { queued: true } : {}) });
      sound.playMoveOrder();
    },
    onMoveFormationSlots: (unitIds, slots, attackMove, queued) => {
      dispatchLocalCommand({
        type: 'move_slots',
        unitIds,
        slots,
        ...(attackMove ? { attackMove: true } : {}),
        ...(queued ? { queued: true } : {}),
      });
      if (attackMove) sound.playAttackOrder();
      else sound.playMoveOrder();
    },
    onAttackMoveUnits: (unitIds, x, z, queued) => {
      dispatchLocalCommand({ type: 'move', unitIds, x, z, attackMove: true, ...(queued ? { queued: true } : {}) });
      sound.playAttackOrder();
    },
    onAttackUnit: (unitIds, targetUnitId, queued) => {
      dispatchLocalCommand({ type: 'attack_unit', unitIds, targetId: targetUnitId, ...(queued ? { queued: true } : {}) });
      sound.playAttackOrder();
    },
    onAttackBuilding: (unitIds, targetBuildingId, queued) => {
      dispatchLocalCommand({
        type: 'attack_building',
        unitIds,
        targetId: targetBuildingId,
        ...(queued ? { queued: true } : {}),
      });
      sound.playAttackOrder();
    },
    onAttackAnimal: (unitIds, targetAnimalId, queued) => {
      dispatchLocalCommand({ type: 'hunt_animal', unitIds, animalId: targetAnimalId, ...(queued ? { queued: true } : {}) });
      const animal = getActiveSnapshot().animals.find((a) => a.id === targetAnimalId);
      if (animal && (animal.isHostile || animal.team === 1)) {
        sound.playAttackOrder();
      } else {
        sound.playMoveOrder();
      }
    },
    onGatherResource: (unitIds, resourceId, queued) => {
      dispatchLocalCommand({ type: 'gather', unitIds, resourceId, ...(queued ? { queued: true } : {}) });
      sound.playMoveOrder();
    },
    onWorkFarm: (unitIds, farmBuildingId, queued) => {
      dispatchLocalCommand({ type: 'gather_farm', unitIds, farmId: farmBuildingId, ...(queued ? { queued: true } : {}) });
      sound.playMoveOrder();
    },
    onBuildBuilding: (unitIds, buildingId, queued) => {
      dispatchLocalCommand({ type: 'repair', unitIds, buildingId, ...(queued ? { queued: true } : {}) });
      sound.playMoveOrder();
    },
    onRepairBuilding: (unitIds, buildingId, queued) => {
      dispatchLocalCommand({ type: 'repair', unitIds, buildingId, ...(queued ? { queued: true } : {}) });
      sound.playMoveOrder();
    },
    onReturnResource: (unitIds, dropoffBuildingId, queued) => {
      dispatchLocalCommand({
        type: 'return_resource',
        unitIds,
        dropoffId: dropoffBuildingId,
        ...(queued ? { queued: true } : {}),
      });
      sound.playMoveOrder();
    },
    onGarrisonUnits: (unitIds, buildingId, queued) => {
      dispatchLocalCommand({ type: 'garrison', unitIds, buildingId, ...(queued ? { queued: true } : {}) });
      sound.playMoveOrder();
    },
    onSetRallyPoint: (buildingId, x, z, opts) => {
      dispatchLocalCommand({
        type: 'set_rally',
        buildingId,
        x,
        z,
        ...(opts?.kind !== undefined ? { kind: opts.kind } : {}),
        ...(opts?.targetId !== undefined ? { targetId: opts.targetId } : {}),
        ...(opts?.resourceKind !== undefined ? { resourceKind: opts.resourceKind } : {}),
      });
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
      if (isRemoteClient()) {
        mp.sendCommand({ type: 'hero_skill', heroUnitId, slot, targetX, targetZ, targetUnitId });
        return;
      }
      const res = sim.castHeroSkill(localTeam, heroUnitId, slot, targetX, targetZ, targetUnitId);
      if (!res.ok) {
        sound.playError();
        if (res.reason) hud.showToast('Способность Героя', res.reason, 'danger');
      } else {
        hud.markDirty();
      }
    },
    onRequestArmHeroSkill: (heroUnitId, slot) => {
      armHeroSkillWithChecks(heroUnitId, slot);
    },
    onHeroSkillArmChanged: (armed) => {
      hud.setArmedHeroSkill(armed);
    },
    onHoverTargetChanged: (info) => {
      hud.setHoverTargetInfo(info);
    },
    onActivateShinobiStealth: (unitIds) => {
      if (isRemoteClient()) {
        mp.sendCommand({ type: 'shinobi_stealth', unitIds });
        return;
      }
      const res = sim.activateShinobiStealth(localTeam, unitIds);
      if (!res.ok) {
        sound.playError();
        if (res.reason) hud.showToast('Покров Тени', res.reason, 'danger');
      } else {
        hud.showToast('Покров Тени · 影隠れ', 'Синоби скрылся в тенях (+22% скорости, +65% урон из засады)', 'spirit');
        hud.markDirty();
      }
    },
    onCastSunmoGift: () => {
      triggerSunmoGift();
    },
    onBlockedActionHint: (message) => {
      sound.playError();
      const title = message.includes('Дракон') ? '竜 · Небесный полёт' : 'Щит Богини Суньмо';
      hud.showToast(title, message, 'spirit');
    },
    onBrushModeChanged: (power) => {
      activeBrushPower = power;
      hud.setActiveBrushPower(power);
      hud.markDirty();
    },
    canPlaceBuilding: (kind, x, z) => {
      if (isRemoteClient()) {
        const snap = remoteSnapshot;
        if (!snap) return false;
        const player = snap.players[localTeam];
        const stats = BUILDINGS[kind];
        if (!player || !stats) return false;
        if (player.age < stats.ageReq) return false;
        if (kind === 'shrine') {
          const hasDemon = snap.buildings.some(
            (b) => b.team === localTeam && b.kind === 'demon_barracks' && b.hp > 0
          );
          if (hasDemon) return false;
        }
        const reqOni = stats.requiredOniKarma ?? 0;
        if (reqOni > 0 && Math.max(0, -(player.alignment ?? 0)) < reqOni) return false;

        const map = sim.getMap();
        const mapHalf = map.worldSize * 0.5;
        const margin = stats.footprintRadius + 2.5;
        if (Math.abs(x) > mapHalf - margin || Math.abs(z) > mapHalf - margin) return false;

        const checkRadius = stats.footprintRadius * 0.8;
        const offsets = [
          [0, 0],
          [checkRadius, 0],
          [-checkRadius, 0],
          [0, checkRadius],
          [0, -checkRadius],
        ] as const;
        for (let i = 0; i < offsets.length; i++) {
          const sx = x + offsets[i]![0];
          const sz = z + offsets[i]![1];
          if (map.isWater(sx, sz) || map.sampleHeight(sx, sz) < 0.15) return false;
          if (map.sampleNormal(sx, sz).y < 0.8) return false;
        }

        const newIsWallOrGate = kind === 'wall' || kind === 'gate';
        for (let i = 0; i < snap.buildings.length; i++) {
          const b = snap.buildings[i]!;
          if (b.hp <= 0) continue;
          const existingIsWallOrGate = b.kind === 'wall' || b.kind === 'gate';
          const wallToWall = kind === 'wall' && b.kind === 'wall';
          const gateToGate = kind === 'gate' && b.kind === 'gate';
          const wallGatePair = newIsWallOrGate && existingIsWallOrGate && !wallToWall && !gateToGate;
          const wallToDefense = newIsWallOrGate && (b.kind === 'watch_tower' || b.kind === 'castle');
          const minSep = wallToWall
            ? 1.88
            : gateToGate
              ? 3.65
              : wallGatePair
                ? 3.15
                : wallToDefense
                  ? stats.footprintRadius + b.radius - 0.55
                  : stats.footprintRadius + b.radius + 0.6;
          if (Math.hypot(x - b.x, z - b.z) < minSep) return false;
        }

        for (let i = 0; i < snap.resources.length; i++) {
          const r = snap.resources[i]!;
          if (r.depleted || r.amount <= 0) continue;
          if (Math.hypot(x - r.x, z - r.z) < stats.footprintRadius + r.radius + 0.3) return false;
        }
        return true;
      }
      const ignoreAge = sandboxBuildKind !== null && sim.getMode() === 'training';
      return sim.canPlaceBuilding(localTeam, kind, x, z, ignoreAge).valid;
    },
    onPlaceBuilding: (kind, x, z, rotation = 0) => {
      if (!isRemoteClient() && sandboxBuildKind !== null && sim.getMode() === 'training') {
        const placedId = sim.sandboxPlaceBuilding(kind, x, z, localTeam, rotation);
        if (placedId === null) {
          sound.playError();
          return false;
        }
        const b = sim.getSnapshot().buildings.find((item) => item.id === placedId);
        if (b) {
          vfx.spawnMoveMarker(b.x, b.y, b.z);
        }
        sound.playBuildPlace();
        hud.markDirty();
        return true;
      }

      const snap = getActiveSnapshot();
      const selectedIds = getSelectedPlayerUnitIds(snap, localTeam, input.getSelection());
      const villagerIds = selectedIds.filter((id) => {
        const u = snap.units.find((item) => item.id === id);
        return u && UNITS[u.kind].canBuild;
      });

      if (villagerIds.length === 0) {
        sound.playError();
        return false;
      }

      const ok = dispatchLocalCommand({ type: 'build', unitIds: villagerIds, kind, x, z, rotation });
      if (!ok) {
        sound.playError();
        return false;
      }

      sound.playBuildPlace();
      hud.markDirty();
      const gy = sim.getMap().sampleHeight(x, z);
      vfx.spawnMoveMarker(x, gy, z);
      return true;
    },
    onPlaceWallLine: (segments) => {
      if (segments.length === 0) return false;
      if (!isRemoteClient() && sandboxBuildKind !== null && sim.getMode() === 'training') {
        const ids = sim.sandboxPlaceWallLine(segments, localTeam);
        if (ids.length === 0) {
          sound.playError();
          return false;
        }
        const mid = segments[Math.floor(segments.length / 2)]!;
        vfx.spawnMoveMarker(mid.x, sim.getMap().sampleHeight(mid.x, mid.z), mid.z);
        sound.playBuildPlace();
        hud.markDirty();
        return true;
      }

      const snap = getActiveSnapshot();
      const selectedIds = getSelectedPlayerUnitIds(snap, localTeam, input.getSelection());
      const villagerIds = selectedIds.filter((id) => {
        const u = snap.units.find((item) => item.id === id);
        return u && UNITS[u.kind].canBuild;
      });
      if (villagerIds.length === 0) {
        sound.playError();
        return false;
      }
      const ok = dispatchLocalCommand({ type: 'build_wall_line', unitIds: villagerIds, segments });
      if (!ok) {
        sound.playError();
        return false;
      }
      sound.playBuildPlace();
      hud.markDirty();
      const mid = segments[Math.floor(segments.length / 2)]!;
      vfx.spawnMoveMarker(mid.x, sim.getMap().sampleHeight(mid.x, mid.z), mid.z);
      return true;
    },
    onCancelOrDelete: (selection) => {
      if (selection.kind === 'building') {
        const b = getActiveSnapshot().buildings.find((item) => item.id === selection.buildingId);
        if (!b || b.team !== localTeam) return;
        if (b.queue.length > 0) {
          dispatchLocalCommand({ type: 'cancel_queue', buildingId: b.id, index: b.queue.length - 1 });
          sound.playUiClick();
          hud.markDirty();
          return;
        }
        if (!b.isConstructed && dispatchLocalCommand({ type: 'cancel_building', buildingId: b.id })) {
          input.clearSelection();
          sound.playUiClick();
          hud.markDirty();
        }
      }
    },
    onDemolishBuilding: (buildingId: number) => {
      if (isRemoteClient()) {
        const snap = getActiveSnapshot();
        const b = snap.buildings.find((x) => x.id === buildingId && x.team === localTeam);
        if (
          b?.kind === 'town_center' &&
          snap.buildings.filter((x) => x.team === localTeam && x.kind === 'town_center' && x.hp > 0).length <= 1
        ) {
          sound.playError();
          hud.showToast('Снос запрещён', 'Нельзя снести последнюю Главную усадьбу!', 'danger');
          return;
        }
        dispatchLocalCommand({ type: 'demolish_building', buildingId });
        input.clearSelection();
        sound.playUiClick();
        hud.markDirty();
        return;
      }
      const ok = dispatchLocalCommand({ type: 'demolish_building', buildingId });
      if (ok) {
        input.clearSelection();
        sound.playUiClick();
      } else {
        sound.playError();
      }
      hud.markDirty();
    },
  };

  input = new InputController(canvas, worldRenderer, inputSink);

  async function applySimulation(
    nextSim: GameSimulation,
    activeMatch: boolean,
    myTeam: PlayableTeamId = 0
  ): Promise<void> {
    sim = nextSim;
    isMatchActive = activeMatch;
    simAccumulator = 0;
    hostPendingImmediateFlush = false;
    clientOptimisticOrders.clear();
    sandboxBuildKind = null;
    localSelectedUnitIds = [];
    localSelectedBuildingIds = [];
    clientDismissedDialogId = null;
    setActiveBrushPower(null);

    setLocalTeamEverywhere(myTeam);

    input.cancelHeroSkillTargeting();
    input.cancelBuildPlacement();
    input.clearSelection();
    hud.setHoverTargetInfo(null);
    input.setEnabled(activeMatch);
    camera.edgeScrollEnabled = activeMatch;

    await worldRenderer.setMap(sim.getMap());
    extRenderer.prewarm?.();

    const base = sim.getMap().playerBases[myTeam] ?? sim.getMap().playerBase;
    camera.resetAngle();
    camera.focusOn(base.x, base.z, true);

    const snap = getActiveSnapshot();
    input.syncSnapshot(snap, (snap.players[localTeam] ?? snap.players[0]).civ);
  }

  async function startMultiplayerMatch(
    config: GameConfig,
    myTeam: PlayableTeamId,
    isHost: boolean
  ): Promise<void> {
    remoteSnapshot = null;
    lastClientFogMs = 0;
    const nextSim = new GameSimulation({ ...config, localTeam: myTeam });
    if (!isHost) {
      nextSim.setPaused(true);
    }
    await applySimulation(nextSim, true, myTeam);
    hud.hideLoading();
    hud.hideTitleScreen('skirmish');
    if (isHost) {
      mp.maybeBroadcastState(sim.getSnapshot(), true);
    }
    const civDef = CIVS[(sim.getSnapshot().players[myTeam] ?? sim.getSnapshot().players[0]).civ];
    hud.showToast(
      isHost ? 'Сетевая битва (Хост)!' : 'Сетевая битва началась!',
      `Клан ${myTeam + 1}: ${civDef.name} (${civDef.kanji}) · Карта на ${config.playerCount ?? 2} игроков`,
      'gold'
    );
  }

  async function startMatch(overrides: Partial<GameConfig> = {}): Promise<void> {
    remoteSnapshot = null;
    const mode = overrides.mode ?? 'skirmish';
    const playerCiv = overrides.playerCiv ?? 'oda';
    const aiCiv = overrides.aiCiv ?? getDefaultAiCiv(playerCiv);
    const config: Partial<GameConfig> = {
      seed: pickFreshMapSeed(),
      ...overrides,
      mode,
      playerCiv,
      aiCiv,
      localTeam: 0,
    };

    const nextSim = new GameSimulation(config);
    await applySimulation(nextSim, true, 0);
    hud.hideLoading();
    hud.hideTitleScreen(nextSim.getMode());

    const civDef = CIVS[nextSim.getSnapshot().players[0].civ];
    const pCount = nextSim.getSnapshot().playerCount;
    if (nextSim.getMode() === 'training') {
      hud.showToast(
        'Режим тренировки',
        'Выберите любую эпоху (Яёй–Сэнгоку), постройку, отряд или силу Кисти',
        'gold'
      );
    } else {
      hud.showToast(
        `Схватка началась (${pCount} игроков)!`,
        `Ваш клан: ${civDef.name} (${civDef.kanji}) · Доступны задания долины!`,
        'gold'
      );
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

  const MILESTONE_ALERT_BUILDINGS = new Set<string>([
    'castle',
    'hero_altar',
    'town_center',
    'shrine',
    'demon_barracks',
    'siege_workshop',
  ]);
  const HERO_ALERT_UNITS = new Set<string>([
    'hero_onijutsu',
    'hero_dzumamoto',
    'hero_shiro',
    'daimyo',
    'demon_akuryo',
    'demon_suuiba',
    'demon_jorogumo',
    'demon_ondeko',
  ]);

  function handleSimEvents(events: SimEvent[]): void {
    if (events.length === 0) return;

    const snapshot = getActiveSnapshot();
    const fog = sim.getFog();

    vfx.handleSimEvents(events, snapshot, (x, z) => fog.isVisible(localTeam, x, z));
    sound.handleSimEvents(events, worldRenderer.cameraController.getState());

    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      switch (ev.type) {
        case 'age_up':
          if (ev.team === localTeam && isMatchActive) {
            const ageInfo = AGE_INFO[(snapshot.players[localTeam] ?? snapshot.players[0]).age];
            hud.showToast(
              `${ageInfo.kanji} · ${ageInfo.roman} ${ageInfo.name}`,
              ageInfo.subtitle,
              'gold'
            );
            hud.pushTacticalAlert({
              kind: 'age_up',
              title: `${ageInfo.roman} · ${ageInfo.name}`,
              subtitle: ageInfo.subtitle,
              x: ev.pos.x,
              z: ev.pos.z,
              tone: 'gold',
            });
            camera.addShake(0.45);
            hud.markDirty();
          }
          break;
        case 'tech_researched':
          if (ev.team === localTeam && isMatchActive) {
            const tech = ev.detail ? TECHS[ev.detail as TechId] : undefined;
            hud.showToast(
              tech ? tech.name : 'Учение постигнуто',
              tech ? tech.description : 'Исследование завершено.',
              'info'
            );
            hud.pushTacticalAlert({
              kind: 'tech',
              title: tech ? tech.name : 'Учение постигнуто',
              subtitle: 'Улучшение активно',
              x: ev.pos.x,
              z: ev.pos.z,
              tone: 'info',
            });
            hud.markDirty();
          }
          break;
        case 'building_complete':
          if (ev.team === localTeam && isMatchActive && ev.detail && MILESTONE_ALERT_BUILDINGS.has(ev.detail)) {
            hud.pushTacticalAlert({
              kind: 'building',
              title: BUILDINGS[ev.detail as BuildingKind]?.name ?? 'Постройка готова',
              subtitle: 'Строительство завершено',
              x: ev.pos.x,
              z: ev.pos.z,
              tone: 'info',
            });
          }
          break;
        case 'unit_trained':
          if (ev.team === localTeam && isMatchActive && ev.detail && HERO_ALERT_UNITS.has(ev.detail)) {
            hud.pushTacticalAlert({
              kind: 'hero',
              title: UNITS[ev.detail as UnitKind]?.name ?? 'Герой прибыл',
              subtitle: 'Готов к бою',
              x: ev.pos.x,
              z: ev.pos.z,
              tone: 'gold',
            });
          }
          break;
        case 'under_attack':
          if (ev.team === localTeam && isMatchActive) {
            hud.showToast('Враг у ворот!', 'Ваши отряды или постройки под атакой!', 'danger');
            hud.pushTacticalAlert({
              kind: 'under_attack',
              title: 'Атака на позиции',
              subtitle: 'Войска или постройки под огнём',
              x: ev.pos.x,
              z: ev.pos.z,
              tone: 'danger',
            });
            hud.triggerAttackPing(ev.pos.x, ev.pos.z);
          }
          break;
        case 'farm_occupied':
          if (ev.team === localTeam && isMatchActive) {
            hud.showToast(
              'Рисовое поле занято',
              ev.detail ?? 'На одном рисовом поле может работать только 1 крестьянин',
              'info'
            );
          }
          break;
        case 'karma_shift':
          if (ev.team === localTeam && isMatchActive && ev.detail) {
            const parts = ev.detail.split(':');
            const kindTag = parts[0] ?? '';
            const msg = parts.slice(2).join(':') || ev.detail;
            if (kindTag === 'kitsune_up') {
              hud.showToast('狐 · Благословение Богини Кицунэ!', msg, 'gold');
            } else if (kindTag === 'kitsune_down') {
              hud.showToast('警 · Откат шкалы Кицунэ', msg, 'danger');
            } else if (kindTag === 'oni_up') {
              hud.showToast('鬼 · Дар Демона Они!', msg, 'danger');
            } else if (kindTag === 'oni_down') {
              hud.showToast('警 · Откат шкалы Они', msg, 'info');
            } else if (kindTag === 'prayer_blocked') {
              hud.showToast('鬼 · Алтарь осквернён', msg, 'danger');
            }
            hud.markDirty();
          }
          break;
        case 'ozutsu_fired': {
          camera.addShakeAt(0.55, ev.pos.x, ev.pos.z);
          break;
        }
        case 'building_destroyed':
          camera.addShakeAt(0.65, ev.pos.x, ev.pos.z);
          if (ev.team === localTeam && isMatchActive && ev.detail) {
            if (ev.detail === 'blocked_last_tc') {
              hud.showToast('Снос запрещён', 'Нельзя снести последнюю Главную усадьбу!', 'danger');
            } else if (ev.detail.startsWith('demolished|')) {
              hud.showToast('Постройка снесена', ev.detail.slice('demolished|'.length), 'info');
            }
          }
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
          if (ev.team === localTeam && isMatchActive) {
            hud.showToast('桜 · Цветение Сакуры (桜花)', 'Лепестки сакуры исцелили ваших воинов', 'spirit');
            hud.markDirty();
          }
          break;
        case 'brush_thunder':
          camera.addShakeAt(0.75, ev.pos.x, ev.pos.z);
          if (ev.team === localTeam && isMatchActive) {
            hud.showToast('雷 · Небесная Молния (迅雷)', 'Грозовой разряд поразил врагов!', 'gold');
            hud.markDirty();
          }
          break;
        case 'brush_gale':
          if (ev.team === localTeam && isMatchActive) {
            hud.showToast('風 · Вихрь Ками (疾風)', 'Священный ветер ускорил ваших бойцов', 'spirit');
            hud.markDirty();
          }
          break;
        case 'amaterasu_blessing':
          if (ev.team === localTeam && isMatchActive) {
            if (ev.detail?.startsWith('altar_prayer|')) {
              const gain = ev.detail.split('|')[1] ?? '24';
              hud.showToast(
                '祈 · Молитва Богине Кицунэ',
                `Богиня услышала ваш клан: +${gain} к Милости Кицунэ!`,
                'spirit'
              );
            } else {
              hud.showToast('日 · Благословение Аматэрасу', 'Белая волчица одарила ваш клан светом и духом!', 'spirit');
            }
            hud.markDirty();
          }
          break;
        case 'treasure_claimed':
          if (ev.team === localTeam && isMatchActive) {
            const [tName, tReward] = (ev.detail ?? 'Сокровищница|Награда получена').split('|');
            hud.showToast(`秘宝 · ${tName ?? 'Сокровищница открыта!'}`, tReward ?? 'Дары древности пополнены', 'gold');
            hud.pushTacticalAlert({
              kind: 'treasure',
              title: tName ?? 'Сокровищница',
              subtitle: tReward ?? 'Награда получена',
              x: ev.pos.x,
              z: ev.pos.z,
              tone: 'gold',
            });
            sound.playUiClick();
            hud.markDirty();
          }
          break;
        case 'sacred_site_captured':
          if (isMatchActive) {
            if (ev.team === localTeam) {
              hud.showToast(
                '鳥居 · Священные Тории захвачены!',
                `${ev.detail ?? 'Врата'} под вашим контролем (+1.5 золота/с и +0.6 духа/с)`,
                'gold'
              );
              hud.pushTacticalAlert({
                kind: 'treasure',
                title: ev.detail ?? 'Священные Тории',
                subtitle: 'Под вашим контролем (+1.5 зол/с)',
                x: ev.pos.x,
                z: ev.pos.z,
                tone: 'gold',
              });
              sound.playUiClick();
            } else {
              const enemyCiv = snapshot.players[ev.team]?.civ;
              const clanName = enemyCiv ? CIVS[enemyCiv].name : 'Вражеский клан';
              hud.showToast(
                '警 · Враг захватил Тории!',
                `${clanName} контролирует ${ev.detail ?? 'Священные Тории'}`,
                'danger'
              );
              hud.pushTacticalAlert({
                kind: 'under_attack',
                title: 'Враг захватил Тории',
                subtitle: ev.detail ?? clanName,
                x: ev.pos.x,
                z: ev.pos.z,
                tone: 'danger',
              });
              hud.triggerAttackPing(ev.pos.x, ev.pos.z);
            }
            hud.markDirty();
          }
          break;
        case 'sunmo_gift':
          if (isMatchActive) {
            hud.showToast(
              '和 · ДАР БОГИНИ СУНЬМО (孫母)',
              'На 30 секунд на всей карте воцарился священный мир! Разрешена только охота на зверей.',
              'spirit'
            );
            hud.markDirty();
          }
          break;
        case 'quest_accepted':
          if (isMatchActive) {
            hud.showToast('巻 · Новое задание', ev.detail ?? 'Откройте свиток заданий слева!', 'gold');
            hud.triggerAttackPing(ev.pos.x, ev.pos.z);
            hud.markDirty();
          }
          break;
        case 'quest_updated':
          if (isMatchActive) {
            hud.showToast('巻 · Задание обновлено', ev.detail ?? 'Проверьте цель задания!', 'info');
            hud.markDirty();
          }
          break;
        case 'quest_completed':
          if (isMatchActive) {
            hud.showToast('誉 · Задание выполнено!', ev.detail ?? 'Получена награда!', 'gold');
            hud.markDirty();
          }
          break;
        case 'quest_failed':
          if (isMatchActive) {
            hud.showToast('滅 · Задание провалено!', ev.detail ?? 'Обезумевший самурай напал на ваши войска!', 'danger');
            hud.triggerAttackPing(ev.pos.x, ev.pos.z);
            hud.markDirty();
          }
          break;
        case 'shumon_raid':
          if (isMatchActive) {
            hud.showToast(
              '馬 · Набег кочевников Шумонов!',
              ev.detail ?? 'Всадники Шумонов рыщут в поисках крестьян, золота и еды!',
              'danger'
            );
            hud.pushTacticalAlert({
              kind: 'under_attack',
              title: 'Набег Шумонов',
              subtitle: 'Кочевники на подступах',
              x: ev.pos.x,
              z: ev.pos.z,
              tone: 'danger',
            });
            hud.triggerAttackPing(ev.pos.x, ev.pos.z);
          }
          break;
        case 'peasant_plunder':
          if (ev.team === localTeam && isMatchActive && ev.detail) {
            const isHomestead = ev.detail.includes('Усадьба разграблена');
            hud.showToast(
              isHomestead ? 'Усадьба разграблена!' : 'Разбой!',
              ev.detail,
              'danger'
            );
            hud.markDirty();
          }
          break;
        case 'demon_possess_start': {
          const targetId = Number(ev.detail);
          const victim = Number.isFinite(targetId)
            ? snapshot.units.find((u) => u.id === targetId)
            : undefined;
          if (
            victim &&
            (fog.isVisible(localTeam, ev.pos.x, ev.pos.z) || fog.isVisible(localTeam, victim.x, victim.z))
          ) {
            vfx.spawnShadowFiendPossessBeam(ev.pos.x, ev.pos.y - 1.0, ev.pos.z, victim.x, victim.y, victim.z);
          }
          break;
        }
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
        avgFrameMs: Number(avgFrameMs.toFixed(2)),
        maxFrameMs: Number(maxFrameMs.toFixed(2)),
        render: { ...worldRenderer.renderer.info.render },
        memory: {
          geometries: worldRenderer.renderer.info.memory.geometries,
          textures: worldRenderer.renderer.info.memory.textures,
        },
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
    getSnapshot: () => getActiveSnapshot(),
    getLocalTeam: () => localTeam,
    sim: () => sim,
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
    } else if (e.code === 'Backspace' && isMatchActive) {
      if (hud.jumpToLatestAlert()) {
        e.preventDefault();
      }
    }
  });

  window.addEventListener('resize', () => {
    worldRenderer.resize(window.innerWidth, window.innerHeight);
  });

  // 1. Preload all .glb models & textures while showing #loading-screen
  void mp.probeServerMode();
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
  const introParam = params.get('intro') === '1';
  const inviteRoomParam = params.get('room')?.trim();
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
    qaTelemetryEl.textContent = 'FPS: -- | Frame: --ms (max --ms) | Calls: -- | Tris: -- | GLBs: --/-- (Fallbacks: --) | Time: --';
    document.body.appendChild(qaTelemetryEl);
  }

  const playersParam = Number(params.get('players'));
  const playerCountParam =
    Number.isInteger(playersParam) && playersParam >= 2 && playersParam <= 5
      ? (playersParam as PlayerCount)
      : undefined;

  if (trainingParam) {
    const pCiv = civParam ?? 'oda';
    hud.setLoadingProgress(98, 'Подготовка полигона тренировки...');
    await startTraining({
      playerCiv: pCiv,
      aiCiv: getDefaultAiCiv(pCiv),
      playerCount: playerCountParam,
      startingAge: ageParam,
      revealMap: params.get('reveal') === '0' ? false : true,
    });
  } else if (autostart || showcaseParam || closeupParam) {
    const pCiv = civParam ?? 'oda';
    hud.setLoadingProgress(98, 'Подготовка поля боя...');
    await startMatch({
      playerCiv: pCiv,
      aiCiv: getDefaultAiCiv(pCiv),
      playerCount: playerCountParam,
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
      seed: pickFreshMapSeed(),
    });
    await applySimulation(previewSim, false);
    hud.hideLoading();
    hud.showMainMenu();
    if (inviteRoomParam) {
      hud.updateMultiplayerLobby(mp.getLobbyView());
      hud.openMultiplayerInvite(inviteRoomParam);
    } else if (introParam || !qaParam) {
      hud.showIntroSplash();
    }
  }

  // Sync initial GPU-detected Auto quality preset into HUD
  hud.setAutoAppliedQuality(currentQualityLevel, autoQualityEnabled);

  // 3. Start main render + fixed-timestep simulation loop
  let lastTimeMs = performance.now();
  let lastControlGroupSyncMs = 0;
  const reusableCorners = [
    { x: 0, z: 0 },
    { x: 0, z: 0 },
    { x: 0, z: 0 },
    { x: 0, z: 0 },
  ];
  const reusableCamBounds = { corners: reusableCorners };

  worldRenderer.renderer.setAnimationLoop((nowMs: number) => {
    const rawDtMs = Math.max(0, nowMs - lastTimeMs);
    const rawDt = rawDtMs / 1000;
    lastTimeMs = nowMs;

    if (rawDtMs > 0) {
      frameTimeRing[frameTimeIdx] = rawDtMs;
      frameTimeIdx = (frameTimeIdx + 1) % frameTimeRing.length;
      if (frameTimeCount < frameTimeRing.length) frameTimeCount++;
      let sumMs = 0;
      let peakMs = 0;
      for (let fi = 0; fi < frameTimeCount; fi++) {
        const v = frameTimeRing[fi]!;
        sumMs += v;
        if (v > peakMs) peakMs = v;
      }
      avgFrameMs = sumMs / frameTimeCount;
      maxFrameMs = peakMs;
    }

    fpsFrames++;
    fpsAccum += rawDt;
    if (fpsAccum >= 0.5) {
      currentFps = fpsFrames / fpsAccum;
      fpsFrames = 0;
      fpsAccum = 0;
      hud.setFps(currentFps);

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
        const avgMs = avgFrameMs.toFixed(1);
        const maxMs = maxFrameMs.toFixed(1);
        const gpuName = (worldRenderer as unknown as { getGpuName?: () => string }).getGpuName?.() ?? '';
        const gpuSuffix = gpuName ? ` | GPU: ${gpuName}` : '';
        qaTelemetryEl.textContent =
          `FPS: ${Math.round(currentFps)} | Q: ${currentQualityLevel}${autoQualityEnabled ? '(auto)' : ''} | Frame: ${avgMs}ms (max ${maxMs}ms) | Calls: ${info.calls} | Tris: ${info.triangles} | GLBs: ${animStats.loadedReal}/${totalAssets} (Fallbacks: ${animStats.fallbacks}) | Time: ${tod.phase}${gpuSuffix}\n` +
          `Anim: ${animBreakdown || 'None'}`;
      }
    }

    // Live Auto-FPS Governor: automatically measures FPS & p95 frame time and scales graphics for smooth play on any hardware!
    // Ignore isolated >120ms tab-switch/screenshot pauses so transient hiccups never cause false downgrades.
    if (autoQualityEnabled && isMatchActive && !document.hidden && !getActiveSnapshot().paused && rawDtMs > 0 && rawDtMs <= 120) {
      autoMatchWarmupSec += rawDt;
      if (autoMatchWarmupSec >= 3.0) {
        autoWindowSec += rawDt;
        autoWindowFrames++;
        autoWindowFrameTimes.push(rawDtMs);
        if (autoWindowSec >= 2.0 && autoWindowFrames >= 10) {
          const winFps = autoWindowFrames / autoWindowSec;
          const winAvgMs = (autoWindowSec * 1000) / autoWindowFrames;
          autoWindowFrameTimes.sort((a, b) => a - b);
          const p95Ms = autoWindowFrameTimes[Math.min(autoWindowFrameTimes.length - 1, Math.floor(autoWindowFrameTimes.length * 0.95))] ?? winAvgMs;
          const curIdx = QUALITY_ORDER.indexOf(currentQualityLevel);

          // Respect clean 30 Hz VSync / battery-saver display caps: don't force below 'medium' unless truly struggling (<27 FPS or p95 > 42ms).
          const isSteady30HzCap = winFps >= 28.5 && winFps <= 31.5 && p95Ms <= 37.5;
          const shouldStepDown = isSteady30HzCap
            ? curIdx > 2
            : (winFps < 44 || winAvgMs > 23 || p95Ms > 34) && curIdx > 0;

          if (shouldStepDown && nowMs - autoLastStepDownMs >= 6000) {
            autoLowStreak++;
            autoHighStreak = 0;
            if (autoLowStreak >= 2) {
              const nextQ = QUALITY_ORDER[curIdx - 1]!;
              currentQualityLevel = nextQ;
              worldRenderer.setQuality(nextQ);
              hud.setAutoAppliedQuality(nextQ, true);
              autoLowStreak = 0;
              autoLastStepDownMs = nowMs;
              autoLastUpgradeMs = nowMs;
              hud.showToast(
                'Авто-графика',
                `${QUALITY_RU_NAME[nextQ]} — для плавной работы (было ${Math.round(winFps)} FPS)`,
                'info'
              );
            }
          } else if (
            winFps >= 57 &&
            winAvgMs < 13.5 &&
            p95Ms < 20 &&
            curIdx < autoMaxQualityIdx &&
            nowMs - autoLastUpgradeMs >= 25000
          ) {
            autoHighStreak++;
            autoLowStreak = 0;
            if (autoHighStreak >= 5) {
              const nextQ = QUALITY_ORDER[curIdx + 1]!;
              currentQualityLevel = nextQ;
              worldRenderer.setQuality(nextQ);
              hud.setAutoAppliedQuality(nextQ, true);
              autoHighStreak = 0;
              autoLastUpgradeMs = nowMs;
            }
          } else {
            autoLowStreak = 0;
            autoHighStreak = 0;
          }

          autoWindowSec = 0;
          autoWindowFrames = 0;
          autoWindowFrameTimes.length = 0;
        }
      }
    } else if (!isMatchActive) {
      autoMatchWarmupSec = 0;
      autoWindowSec = 0;
      autoWindowFrames = 0;
      autoWindowFrameTimes.length = 0;
      autoLowStreak = 0;
      autoHighStreak = 0;
      autoLastStepDownMs = 0;
    }

    // Fixed-timestep simulation accumulator (runs only on Solo or Authoritative Host; Clients receive synced snapshots)
    if (isMatchActive && !isRemoteClient()) {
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
      if (mp.getRole() === 'host' && events.length > 0) {
        mp.queueHostEvents(events);
      }
      handleSimEvents(events);

      if (mp.getRole() === 'host') {
        if (hostPendingImmediateFlush && steps > 0) {
          hostPendingImmediateFlush = false;
          mp.flushImmediateDelta(sim.getSnapshot());
        } else {
          mp.maybeBroadcastState(sim.getSnapshot());
        }
      }
    } else {
      simAccumulator = 0;
    }

    const snapshot = getActiveSnapshot();
    const fog = sim.getFog();
    const simAlpha =
      isMatchActive && !isRemoteClient()
        ? Math.max(0, Math.min(1, simAccumulator / FIXED_DT))
        : isMatchActive && isRemoteClient() && remoteSnapshot && !remoteSnapshot.paused
          ? Math.min(2.6, Math.max(0, (nowMs - lastRemoteSyncMs) / Math.max(50, mp.getLastSyncIntervalMs())))
          : 0;

    input.syncSnapshot(snapshot, (snapshot.players[localTeam] ?? snapshot.players[0]).civ);
    extRenderer.render(
      Math.min(rawDt, 0.05),
      snapshot,
      fog,
      simAlpha,
      isRemoteClient() ? Math.max(0.05, mp.getLastSyncIntervalMs() / 1000) : 0.05,
      isRemoteClient()
    );
    syncTimeOfDayHud(false);

    if (isMatchActive) {
      if (nowMs - lastControlGroupSyncMs >= 160) {
        lastControlGroupSyncMs = nowMs;
        hud.updateControlGroups(input.getControlGroupSummary());
      }
      const rawCorners = camera.getFrustumGroundCorners();
      for (let ci = 0; ci < 4; ci++) {
        const pair = rawCorners[ci];
        if (pair) {
          reusableCorners[ci]!.x = pair[0];
          reusableCorners[ci]!.z = pair[1];
        }
      }
      hud.update(
        snapshot,
        sim.getMap(),
        fog,
        reusableCamBounds,
        input.getBuildPlacementKind(),
        input.getActiveBrushPower(),
        {
          aiEnabled: sim.isAiEnabled(),
          revealMap: sim.isRevealMap(),
          activeSandboxBuildKind: sandboxBuildKind,
        },
        selectedAnimalId,
        selectedResourceId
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
