import { BUILDINGS } from '../data/buildings.ts';
import {
  NEUTRAL_TEAM_EDOIA,
  NEUTRAL_TEAM_QUEST,
  type BrushPowerId,
  type BuildingEntity,
  type BuildingKind,
  type CivId,
  type RallyTarget,
  type ResourceKind,
  type SimSnapshot,
  type TeamId,
  type UnitEntity,
} from '../data/types.ts';
import { UNITS } from '../data/units.ts';
import { resamplePolylineToSlots } from '../sim/formationMath.ts';
import { WorldRenderer, type PickResult } from './WorldRenderer.ts';

const WALL_STEP = 3.45;
const WALL_GATE_STEP = 3.95;
const GATE_GATE_STEP = 4.45;
const WALL_CORNER_OFFSET = 1.45;

export type HeroSkillProjectionShape = 'line' | 'circle' | 'unit' | 'self_aura';

export interface HeroSkillProjectionSpec {
  shape: HeroSkillProjectionShape;
  castRange: number;
  aoeRadius: number;
  lineWidth?: number;
  color: number;
  label: string;
}

export function getHeroSkillProjectionSpec(
  heroKind: UnitEntity['kind'],
  slot: 0 | 1 | 2 | 3,
): HeroSkillProjectionSpec {
  if (heroKind === 'hero_dzumamoto') {
    if (slot === 0) return { shape: 'self_aura', castRange: 14.0, aoeRadius: 14.0, color: 0x58f590, label: 'Сферы Гармонии · 光球' };
    if (slot === 1) return { shape: 'self_aura', castRange: 11.5, aoeRadius: 11.5, color: 0xffe052, label: 'Солнечная Неуязвимость · 天盾' };
    if (slot === 2) return { shape: 'circle', castRange: 15.0, aoeRadius: 9.5, color: 0x9b38ff, label: 'Проклятие Затмения · 日蝕' };
    return { shape: 'self_aura', castRange: 18.0, aoeRadius: 16.0, color: 0xffae1a, label: 'УЛЬТ: Призыв Солнца · 天照' };
  }
  if (heroKind === 'hero_shiro') {
    if (slot === 0) return { shape: 'self_aura', castRange: 7.5, aoeRadius: 5.5, color: 0x38dcff, label: 'Небесный Взлёт · 昇龍' };
    if (slot === 1) return { shape: 'line', castRange: 17.0, aoeRadius: 3.5, lineWidth: 1.4, color: 0xff5218, label: 'Пламя Кансая · 龍炎球' };
    if (slot === 2) return { shape: 'circle', castRange: 18.0, aoeRadius: 4.4, color: 0xffd848, label: 'Град Стрел · 矢雨' };
    return { shape: 'self_aura', castRange: 12.0, aoeRadius: 5.0, color: 0xff6a22, label: 'УЛЬТ: Разъединение с Драконом' };
  }
  // Default / hero_onijutsu
  if (slot === 0) return { shape: 'line', castRange: 12.5, aoeRadius: 1.8, lineWidth: 3.0, color: 0xff4d18, label: 'Огненный Разлом · 裂焔' };
  if (slot === 1) return { shape: 'circle', castRange: 10.0, aoeRadius: 4.5, color: 0xf5a623, label: 'Орда Терракоты · 陶軍' };
  if (slot === 2) return { shape: 'unit', castRange: 11.0, aoeRadius: 1.5, color: 0xff2238, label: 'Пожирание · 喰魂' };
  return { shape: 'self_aura', castRange: 13.0, aoeRadius: 11.0, color: 0xe61e2a, label: 'УЛЬТ: Демонический Легион' };
}

const ANIMAL_NAMES_RU: Record<string, string> = {
  deer: 'Олень',
  fox: 'Лиса',
  amaterasu_wolf: 'Белая волчица Аматэрасу',
  oni: 'Демон Они',
  tengu: 'Ворон Тэнгу',
  kitsune: 'Девятихвостая Кицунэ',
  kappa: 'Речной Каппа',
};

export type CursorModeClass = 'cursor-default' | 'cursor-attack' | 'cursor-gather' | 'cursor-build' | 'cursor-brush';

export type SelectionTarget =
  | { kind: 'none' }
  | { kind: 'units'; unitIds: number[] }
  | { kind: 'building'; buildingId: number }
  | { kind: 'resource'; resourceId: number }
  | { kind: 'animal'; animalId: number };

export interface HoverTargetInfo {
  icon: string;
  title: string;
  hint: string;
  tone?: 'neutral' | 'ally' | 'enemy' | 'resource';
}

export interface InputCommandSink {
  onSelectionChanged?: (selection: SelectionTarget) => void;
  onMoveUnits?: (unitIds: number[], x: number, z: number, queued?: boolean) => void;
  onMoveFormationSlots?: (unitIds: number[], slots: Array<{ x: number; z: number }>, attackMove?: boolean, queued?: boolean) => void;
  onAttackMoveUnits?: (unitIds: number[], x: number, z: number, queued?: boolean) => void;
  onAttackUnit?: (unitIds: number[], targetUnitId: number, queued?: boolean) => void;
  onAttackBuilding?: (unitIds: number[], targetBuildingId: number, queued?: boolean) => void;
  onAttackAnimal?: (unitIds: number[], targetAnimalId: number, queued?: boolean) => void;
  onGatherResource?: (unitIds: number[], resourceId: number, queued?: boolean) => void;
  onWorkFarm?: (unitIds: number[], farmBuildingId: number, queued?: boolean) => void;
  onBuildBuilding?: (unitIds: number[], buildingId: number, queued?: boolean) => void;
  onRepairBuilding?: (unitIds: number[], buildingId: number, queued?: boolean) => void;
  onReturnResource?: (unitIds: number[], dropoffBuildingId: number, queued?: boolean) => void;
  onGarrisonUnits?: (unitIds: number[], buildingId: number, queued?: boolean) => void;
  onSetRallyPoint?: (
    buildingId: number,
    x: number,
    z: number,
    opts?: { kind?: RallyTarget['kind']; targetId?: number; resourceKind?: ResourceKind },
  ) => void;
  onPlaceBuilding?: (kind: BuildingKind, x: number, z: number, rotation?: number) => boolean;
  onPlaceWallLine?: (segments: Array<{ x: number; z: number; rotation: number }>) => boolean;
  canPlaceBuilding?: (kind: BuildingKind, x: number, z: number) => boolean;
  onCancelOrDelete?: (selection: SelectionTarget) => void;
  onDemolishBuilding?: (buildingId: number) => void;
  onBuildModeChanged?: (kind: BuildingKind | null) => void;
  onCastBrushPower?: (power: BrushPowerId, x: number, z: number) => boolean | void;
  onBrushModeChanged?: (power: BrushPowerId | null) => void;
  onCastHeroSkill?: (
    heroUnitId: number,
    slot: 0 | 1 | 2 | 3,
    targetX?: number,
    targetZ?: number,
    targetUnitId?: number,
  ) => void;
  onRequestArmHeroSkill?: (heroUnitId: number, slot: 0 | 1 | 2 | 3) => void;
  onHeroSkillArmChanged?: (armed: { heroUnitId: number; slot: 0 | 1 | 2 | 3 } | null) => void;
  onHoverTargetChanged?: (info: HoverTargetInfo | null) => void;
  onActivateShinobiStealth?: (unitIds: number[]) => void;
  onCastSunmoGift?: () => void;
  onBlockedActionHint?: (message: string) => void;
}

export class InputController {
  private readonly canvas: HTMLCanvasElement;
  private readonly world: WorldRenderer;
  private readonly sink: InputCommandSink;
  private readonly selectionBoxEl: HTMLElement | null;

  private snapshot: SimSnapshot | null = null;
  private playerCiv: CivId = 'oda';
  private localTeam: TeamId = 0;

  private selectedUnitIds: number[] = [];
  private selectedBuildingId: number | null = null;
  private selectedResourceId: number | null = null;
  private selectedAnimalId: number | null = null;

  private buildKind: BuildingKind | null = null;
  private isDraggingWall = false;
  private wallDragStart: { x: number; z: number } | null = null;
  private wallDragBaseRot: number | null = null;
  private wallManualRotation = 0;
  private lastSnapKey = '';
  private wallPreviewSegments: Array<{ x: number; z: number; rotation: number; valid: boolean }> = [];
  private brushPower: BrushPowerId | null = null;
  private armedHeroSkill: { heroUnitId: number; heroKind: UnitEntity['kind']; slot: 0 | 1 | 2 | 3 } | null = null;
  private attackMoveMode = false;
  private enabled = true;
  private cursorClass: CursorModeClass = 'cursor-default';

  // Drag marquee state
  private isLeftDown = false;
  private isDraggingBox = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private lastMouseClientX = 0;
  private lastMouseClientY = 0;

  // BAR right-mouse drag-line formation state
  private isRightDown = false;
  private isDraggingFormation = false;
  private rightDownClientX = 0;
  private rightDownClientY = 0;
  private rightDownShift = false;
  private rightDownAlt = false;
  private rightDownAttackMove = false;
  private formationDragPoints: Array<{ x: number; z: number }> = [];
  private formationDragYs: number[] = [];
  private formationDragSlots: Array<{ x: number; z: number; role: 'front' | 'back' }> = [];

  // Double-click unit selection tracking
  private lastClickTime = 0;
  private lastClickUnitKind: UnitEntity['kind'] | null = null;
  private lastClickX = 0;
  private lastClickY = 0;

  // Control groups 1..5
  private readonly controlGroups = new Map<number, number[]>();
  private lastGroupTapKey = -1;
  private lastGroupTapTime = 0;
  private lastF1TapTime = 0;
  private idleVillagerCycleIndex = 0;
  private readonly resourceCycleIndex: Record<ResourceKind, number> = {
    wood: 0,
    food: 0,
    gold: 0,
    stone: 0,
  };
  private lastHoverCheckTime = 0;
  private lastInteractivePreviewMs = 0;
  private readonly formationIdScratch = new Set<number>();

  private readonly onMouseDownBound: (e: MouseEvent) => void;
  private readonly onMouseMoveBound: (e: MouseEvent) => void;
  private readonly onMouseUpBound: (e: MouseEvent) => void;
  private readonly onPointerLeaveBound: () => void;
  private readonly onWindowBlurBound: () => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;

  constructor(
    canvas: HTMLCanvasElement,
    world: WorldRenderer,
    sink: InputCommandSink = {},
    selectionBoxEl: HTMLElement | null = document.getElementById('selection-box'),
  ) {
    this.canvas = canvas;
    this.world = world;
    this.sink = sink;
    this.selectionBoxEl = selectionBoxEl;

    this.setCursorClass('cursor-default');

    this.onMouseDownBound = this.handleMouseDown.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onMouseUpBound = this.handleMouseUp.bind(this);
    this.onPointerLeaveBound = () => {
      this.world.setHoveredTarget(null);
      this.sink.onHoverTargetChanged?.(null);
    };
    this.onWindowBlurBound = () => {
      this.resetFormationDragState();
      this.world.setHoveredTarget(null);
      this.sink.onHoverTargetChanged?.(null);
    };
    this.onContextMenuBound = (e: MouseEvent) => e.preventDefault();
    this.onKeyDownBound = this.handleKeyDown.bind(this);

    this.canvas.addEventListener('mousedown', this.onMouseDownBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('mouseup', this.onMouseUpBound);
    this.canvas.addEventListener('mouseleave', this.onPointerLeaveBound);
    window.addEventListener('blur', this.onWindowBlurBound);
    this.canvas.addEventListener('contextmenu', this.onContextMenuBound);
    window.addEventListener('keydown', this.onKeyDownBound);
  }

  public setLocalTeam(team: TeamId): void {
    this.localTeam = team;
  }

  public syncSnapshot(snapshot: SimSnapshot | null, playerCiv: CivId = 'oda'): void {
    this.snapshot = snapshot;
    this.playerCiv = playerCiv;

    if (!snapshot) return;

    // Prune dead units/buildings from current selection
    if (this.selectedUnitIds.length > 0) {
      const aliveSet = new Set(
        snapshot.units.filter((u) => u.hp > 0 && u.garrisonedInId === null).map((u) => u.id),
      );
      const next = this.selectedUnitIds.filter((id) => aliveSet.has(id));
      if (next.length !== this.selectedUnitIds.length) {
        this.selectedUnitIds = next;
        this.emitSelection();
      }
    }

    if (this.selectedBuildingId !== null) {
      const alive = snapshot.buildings.some((b) => b.id === this.selectedBuildingId && b.hp > 0);
      if (!alive) {
        this.selectedBuildingId = null;
        this.emitSelection();
      }
    }

    if (this.selectedAnimalId !== null) {
      const stillAvailable = snapshot.animals.some(
        (a) => a.id === this.selectedAnimalId && (!a.dead || a.foodRemaining > 0),
      );
      if (!stillAvailable) {
        this.selectedAnimalId = null;
        this.emitSelection();
      }
    }

    if (this.armedHeroSkill !== null) {
      const armed = this.armedHeroSkill;
      const hero = snapshot.units.find(
        (u) =>
          u.id === armed.heroUnitId &&
          u.team === this.localTeam &&
          u.hp > 0 &&
          u.garrisonedInId === null &&
          this.selectedUnitIds.includes(u.id),
      );
      if (!hero) {
        this.cancelHeroSkillTargeting();
      } else {
        this.updateHeroSkillPreviewAtCursor();
      }
    }
  }

  private clearFormationDragPreview(): void {
    (
      this.world as unknown as {
        setFormationDragPreview?: (
          slots: Array<{ x: number; z: number; role?: 'front' | 'back' }> | null,
          polyline?: Array<{ x: number; z: number }>,
        ) => void;
      }
    ).setFormationDragPreview?.(null);
  }

  private resetFormationDragState(): void {
    this.isRightDown = false;
    this.isDraggingFormation = false;
    this.formationDragPoints = [];
    this.formationDragYs = [];
    this.formationDragSlots = [];
    this.clearFormationDragPreview();
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.isLeftDown = false;
      this.isDraggingBox = false;
      if (this.selectionBoxEl) {
        this.selectionBoxEl.hidden = true;
      }
      this.resetFormationDragState();
      this.attackMoveMode = false;
      this.cancelHeroSkillTargeting();
      this.cancelBuildPlacement();
      this.cancelBrushCast();
      this.world.setHoveredTarget(null);
      this.sink.onHoverTargetChanged?.(null);
      this.setCursorClass('cursor-default');
    }
  }

  public startBuildPlacement(kind: BuildingKind): void {
    this.cancelHeroSkillTargeting();
    this.cancelBrushCast();
    this.attackMoveMode = false;
    this.world.setHoveredTarget(null);
    this.sink.onHoverTargetChanged?.(null);
    this.buildKind = kind;
    this.lastSnapKey = '';
    this.wallDragBaseRot = null;
    this.world.cameraController.setRotationKeysLocked(kind === 'wall' || kind === 'gate');
    this.sink.onBuildModeChanged?.(kind);
    this.setCursorClass('cursor-build');
    this.updateBuildGhostAtCursor();
  }

  public cancelBuildPlacement(): void {
    if (this.buildKind === null && !this.isDraggingWall) return;
    this.buildKind = null;
    this.isDraggingWall = false;
    this.wallDragStart = null;
    this.wallDragBaseRot = null;
    this.lastSnapKey = '';
    this.wallPreviewSegments = [];
    this.world.setBuildGhost(null);
    this.world.setWallLineGhost(null);
    this.world.cameraController.setRotationKeysLocked(false);
    this.sink.onBuildModeChanged?.(null);
    this.setCursorClass('cursor-default');
  }

  public getBuildPlacementKind(): BuildingKind | null {
    return this.buildKind;
  }

  public startBrushCast(power: BrushPowerId): void {
    this.cancelHeroSkillTargeting();
    this.cancelBuildPlacement();
    this.attackMoveMode = false;
    this.world.setHoveredTarget(null);
    this.sink.onHoverTargetChanged?.(null);
    this.brushPower = power;
    this.sink.onBrushModeChanged?.(power);
    this.setCursorClass('cursor-brush');
    this.updateBrushTargetAtCursor();
  }

  public cancelBrushCast(): void {
    if (this.brushPower === null) return;
    this.brushPower = null;
    this.world.setBrushTargetRing(null);
    this.sink.onBrushModeChanged?.(null);
    this.setCursorClass('cursor-default');
  }

  public getActiveBrushPower(): BrushPowerId | null {
    return this.brushPower;
  }

  public armHeroSkill(heroUnitId: number, heroKind: UnitEntity['kind'], slot: 0 | 1 | 2 | 3): void {
    this.cancelBuildPlacement();
    this.cancelBrushCast();
    this.attackMoveMode = false;
    this.world.setHoveredTarget(null);
    this.armedHeroSkill = { heroUnitId, heroKind, slot };
    this.sink.onHeroSkillArmChanged?.({ heroUnitId, slot });
    const spec = getHeroSkillProjectionSpec(heroKind, slot);
    this.setCursorClass(spec.shape === 'unit' || spec.shape === 'line' ? 'cursor-attack' : 'cursor-brush');
    this.updateHeroSkillPreviewAtCursor();
  }

  public cancelHeroSkillTargeting(): void {
    if (this.armedHeroSkill === null) return;
    this.armedHeroSkill = null;
    this.world.setHeroSkillPreview(null);
    this.sink.onHeroSkillArmChanged?.(null);
    this.sink.onHoverTargetChanged?.(null);
    this.setCursorClass('cursor-default');
  }

  public getArmedHeroSkill(): { heroUnitId: number; heroKind: UnitEntity['kind']; slot: 0 | 1 | 2 | 3 } | null {
    return this.armedHeroSkill;
  }

  private computeHeroSkillTarget(): {
    heroX: number;
    heroZ: number;
    targetX: number;
    targetZ: number;
    targetUnitId?: number;
    inRange: boolean;
    spec: HeroSkillProjectionSpec;
  } | null {
    const armed = this.armedHeroSkill;
    if (!armed || !this.snapshot) return null;
    const hero = this.snapshot.units.find(
      (u) => u.id === armed.heroUnitId && u.team === this.localTeam && u.hp > 0 && u.garrisonedInId === null,
    );
    if (!hero) return null;

    let originX = hero.x;
    let originZ = hero.z;
    let originRot = hero.rotation;
    if (hero.kind === 'hero_shiro' && armed.slot === 1 && (hero.shiroDismountedTimer ?? 0) > 0.05) {
      const dragon = this.snapshot.units.find(
        (d) => d.kind === 'kansai_dragon' && d.dragonOwnerHeroId === hero.id && d.hp > 0,
      );
      if (dragon) {
        originX = dragon.x;
        originZ = dragon.z;
        originRot = dragon.rotation;
      }
    }

    const spec = getHeroSkillProjectionSpec(armed.heroKind, armed.slot);
    if (spec.shape === 'self_aura') {
      return {
        heroX: originX,
        heroZ: originZ,
        targetX: originX,
        targetZ: originZ,
        inRange: true,
        spec,
      };
    }

    const ndc = this.toNdc(this.lastMouseClientX, this.lastMouseClientY);
    const wp = this.world.screenToWorld(ndc.x, ndc.y);

    if (spec.shape === 'unit') {
      const pick = this.world.pickEntityAt(ndc.x, ndc.y, { ignoreFriendlyUnits: true });
      if (pick && pick.type === 'unit') {
        const target = this.snapshot.units.find(
          (u) => u.id === pick.id && u.team !== this.localTeam && u.hp > 0 && u.garrisonedInId === null && (u.stealthTimer ?? 0) <= 0,
        );
        if (target) {
          const dist = Math.hypot(target.x - originX, target.z - originZ);
          return {
            heroX: originX,
            heroZ: originZ,
            targetX: target.x,
            targetZ: target.z,
            targetUnitId: target.id,
            inRange: dist <= spec.castRange + 0.5,
            spec,
          };
        }
      }
      if (wp) {
        const dx = wp.x - originX;
        const dz = wp.z - originZ;
        const dist = Math.hypot(dx, dz);
        const inRange = dist <= spec.castRange;
        const tx = !inRange && dist > 0.01 ? originX + (dx / dist) * spec.castRange : wp.x;
        const tz = !inRange && dist > 0.01 ? originZ + (dz / dist) * spec.castRange : wp.z;
        return { heroX: originX, heroZ: originZ, targetX: tx, targetZ: tz, inRange, spec };
      }
      return {
        heroX: originX,
        heroZ: originZ,
        targetX: originX + Math.sin(originRot) * 4,
        targetZ: originZ + Math.cos(originRot) * 4,
        inRange: true,
        spec,
      };
    }

    const rawX = wp ? wp.x : originX + Math.sin(originRot) * spec.castRange;
    const rawZ = wp ? wp.z : originZ + Math.cos(originRot) * spec.castRange;
    const dx = rawX - originX;
    const dz = rawZ - originZ;
    const dist = Math.hypot(dx, dz);
    const dirX = dist > 0.05 ? dx / dist : Math.sin(originRot);
    const dirZ = dist > 0.05 ? dz / dist : Math.cos(originRot);

    if (spec.shape === 'line') {
      // Full-length fissure line (width >= 2.5) vs variable-range fireball line
      const len = (spec.lineWidth ?? 0) >= 2.5 ? spec.castRange : Math.min(spec.castRange, Math.max(2.2, dist));
      return {
        heroX: originX,
        heroZ: originZ,
        targetX: originX + dirX * len,
        targetZ: originZ + dirZ * len,
        inRange: true,
        spec,
      };
    }

    // 'circle' ground AoE clamped to castRange
    const clampedDist = Math.min(spec.castRange, dist);
    return {
      heroX: originX,
      heroZ: originZ,
      targetX: originX + dirX * clampedDist,
      targetZ: originZ + dirZ * clampedDist,
      inRange: true,
      spec,
    };
  }

  private updateHeroSkillPreviewAtCursor(): void {
    const res = this.computeHeroSkillTarget();
    if (!res) {
      this.world.setHeroSkillPreview(null);
      return;
    }
    this.world.setHeroSkillPreview({
      heroX: res.heroX,
      heroZ: res.heroZ,
      targetX: res.targetX,
      targetZ: res.targetZ,
      shape: res.spec.shape,
      castRange: res.spec.castRange,
      aoeRadius: res.spec.aoeRadius,
      lineWidth: res.spec.lineWidth,
      color: res.spec.color,
      inRange: res.inRange,
    });
    this.sink.onHoverTargetChanged?.({
      icon: '技',
      title: res.spec.label,
      hint: 'ЛКМ — применить · ПКМ / Esc — отмена',
      tone: 'ally',
    });
  }

  public startAttackMoveMode(): void {
    if (
      this.getSelectedPlayerUnitIds().length > 0 &&
      this.buildKind === null &&
      this.brushPower === null &&
      this.armedHeroSkill === null
    ) {
      this.attackMoveMode = true;
      this.setCursorClass('cursor-attack');
    }
  }

  public getSelection(): SelectionTarget {
    if (this.selectedUnitIds.length > 0) return { kind: 'units', unitIds: [...this.selectedUnitIds] };
    if (this.selectedBuildingId !== null) return { kind: 'building', buildingId: this.selectedBuildingId };
    if (this.selectedResourceId !== null) return { kind: 'resource', resourceId: this.selectedResourceId };
    if (this.selectedAnimalId !== null) return { kind: 'animal', animalId: this.selectedAnimalId };
    return { kind: 'none' };
  }

  public selectUnits(unitIds: number[]): void {
    this.selectedUnitIds = [...unitIds];
    this.selectedBuildingId = null;
    this.selectedResourceId = null;
    this.selectedAnimalId = null;
    this.emitSelection();
  }

  public selectBuilding(buildingId: number): void {
    this.selectedUnitIds = [];
    this.selectedBuildingId = buildingId;
    this.selectedResourceId = null;
    this.selectedAnimalId = null;
    this.emitSelection();
  }

  public selectAnimal(animalId: number): void {
    this.selectedUnitIds = [];
    this.selectedBuildingId = null;
    this.selectedResourceId = null;
    this.selectedAnimalId = animalId;
    this.emitSelection();
  }

  public clearSelection(): void {
    this.resetFormationDragState();
    this.selectedUnitIds = [];
    this.selectedBuildingId = null;
    this.selectedResourceId = null;
    this.selectedAnimalId = null;
    this.emitSelection();
  }

  public focusIdleVillager(): void {
    if (!this.snapshot) return;
    const idleVillagers = this.snapshot.units.filter(
      (u) =>
        u.team === this.localTeam &&
        u.kind === 'villager' &&
        u.hp > 0 &&
        u.garrisonedInId === null &&
        u.order.kind === 'idle',
    );
    if (idleVillagers.length === 0) return;

    this.idleVillagerCycleIndex = this.idleVillagerCycleIndex % idleVillagers.length;
    const v = idleVillagers[this.idleVillagerCycleIndex]!;
    this.idleVillagerCycleIndex = (this.idleVillagerCycleIndex + 1) % idleVillagers.length;

    this.selectUnits([v.id]);
    this.world.cameraController.focusOn(v.x, v.z);
  }

  public selectAllIdleVillagers(): void {
    if (!this.snapshot) return;
    const idleVillagers = this.snapshot.units.filter(
      (u) =>
        u.team === this.localTeam &&
        u.kind === 'villager' &&
        u.hp > 0 &&
        u.garrisonedInId === null &&
        u.order.kind === 'idle',
    );
    if (idleVillagers.length === 0) return;
    this.selectUnits(idleVillagers.map((u) => u.id));
  }

  public selectAllMilitary(): void {
    if (!this.snapshot) return;
    const military = this.snapshot.units.filter(
      (u) =>
        u.team === this.localTeam &&
        u.hp > 0 &&
        u.garrisonedInId === null &&
        !UNITS[u.kind].canGather &&
        u.kind !== 'villager' &&
        u.kind !== 'peaceful_peasant' &&
        u.kind !== 'edoia_villager' &&
        u.kind !== 'quest_wife',
    );
    if (military.length === 0) return;
    this.selectUnits(military.map((u) => u.id));

    const now = performance.now();
    if (now - this.lastF1TapTime < 360) {
      let bestClusterSumX = military[0]!.x;
      let bestClusterSumZ = military[0]!.z;
      let bestClusterCount = 0;
      const CLUSTER_RADIUS_SQ = 18 * 18;
      for (let i = 0; i < military.length; i++) {
        const anchor = military[i]!;
        let sumX = 0;
        let sumZ = 0;
        let count = 0;
        for (let j = 0; j < military.length; j++) {
          const other = military[j]!;
          const dx = other.x - anchor.x;
          const dz = other.z - anchor.z;
          if (dx * dx + dz * dz <= CLUSTER_RADIUS_SQ) {
            sumX += other.x;
            sumZ += other.z;
            count++;
          }
        }
        if (count > bestClusterCount) {
          bestClusterCount = count;
          bestClusterSumX = sumX;
          bestClusterSumZ = sumZ;
        }
      }
      if (bestClusterCount > 0) {
        this.world.cameraController.focusOn(bestClusterSumX / bestClusterCount, bestClusterSumZ / bestClusterCount);
      }
    }
    this.lastF1TapTime = now;
  }

  private getVillagerGatherKind(u: UnitEntity): ResourceKind | null {
    if (u.order.kind === 'gather' || u.order.kind === 'return_resource') {
      if (u.targetGatherKind) return u.targetGatherKind;
      if (u.carryKind) return u.carryKind;
      if (u.order.kind === 'gather' && u.order.targetId !== undefined && this.snapshot) {
        const res = this.snapshot.resources.find((r) => r.id === u.order.targetId);
        if (res) return res.resourceKind;
        const farm = this.snapshot.buildings.find((b) => b.id === u.order.targetId && b.kind === 'farm');
        if (farm) return 'food';
      }
      return null;
    }
    if (u.order.kind === 'attack_animal') return 'food';
    if ((u.order.kind === 'build' || u.order.kind === 'repair') && u.targetGatherKind === 'food') return 'food';
    return null;
  }

  public selectVillagersByResource(kind: ResourceKind, selectAll: boolean): void {
    if (!this.snapshot) return;
    const workers = this.snapshot.units.filter(
      (u) =>
        u.team === this.localTeam &&
        u.kind === 'villager' &&
        u.hp > 0 &&
        u.garrisonedInId === null &&
        this.getVillagerGatherKind(u) === kind,
    );
    if (workers.length === 0) return;

    if (selectAll) {
      this.selectUnits(workers.map((u) => u.id));
      return;
    }

    const idx = this.resourceCycleIndex[kind] % workers.length;
    const worker = workers[idx]!;
    this.resourceCycleIndex[kind] = (idx + 1) % workers.length;
    this.selectUnits([worker.id]);
    this.world.cameraController.focusOn(worker.x, worker.z);
  }

  public getControlGroupSummary(): Array<{
    group: number;
    count: number;
    iconKind: UnitEntity['kind'] | null;
    avgHpRatio: number;
    active: boolean;
  }> {
    const result: Array<{
      group: number;
      count: number;
      iconKind: UnitEntity['kind'] | null;
      avgHpRatio: number;
      active: boolean;
    }> = [];
    const selectedSet = new Set(this.selectedUnitIds);
    const unitById = new Map<number, UnitEntity>();
    if (this.snapshot) {
      for (let i = 0; i < this.snapshot.units.length; i++) {
        const u = this.snapshot.units[i]!;
        if (u.team === this.localTeam && u.hp > 0 && u.garrisonedInId === null) {
          unitById.set(u.id, u);
        }
      }
    }

    for (let group = 1; group <= 5; group++) {
      const rawIds = this.controlGroups.get(group);
      if (!rawIds || rawIds.length === 0 || unitById.size === 0) {
        result.push({ group, count: 0, iconKind: null, avgHpRatio: 0, active: false });
        continue;
      }
      const alive: UnitEntity[] = [];
      for (let i = 0; i < rawIds.length; i++) {
        const u = unitById.get(rawIds[i]!);
        if (u) alive.push(u);
      }
      if (alive.length === 0) {
        result.push({ group, count: 0, iconKind: null, avgHpRatio: 0, active: false });
        continue;
      }

      const counts = new Map<UnitEntity['kind'], number>();
      let hpRatioSum = 0;
      let allSelected = this.selectedUnitIds.length === alive.length;
      let heroKind: UnitEntity['kind'] | null = null;

      for (let i = 0; i < alive.length; i++) {
        const u = alive[i]!;
        counts.set(u.kind, (counts.get(u.kind) ?? 0) + 1);
        hpRatioSum += Math.max(0, Math.min(1, u.hp / Math.max(1, u.maxHp)));
        if (allSelected && !selectedSet.has(u.id)) {
          allSelected = false;
        }
        if (!heroKind && UNITS[u.kind].isAltarHero) {
          heroKind = u.kind;
        }
      }

      let bestKind: UnitEntity['kind'] = heroKind ?? alive[0]!.kind;
      if (!heroKind) {
        let bestCount = -1;
        for (const [k, c] of counts.entries()) {
          if (c > bestCount) {
            bestCount = c;
            bestKind = k;
          }
        }
      }

      result.push({
        group,
        count: alive.length,
        iconKind: bestKind,
        avgHpRatio: hpRatioSum / alive.length,
        active: allSelected,
      });
    }
    return result;
  }

  public activateControlGroup(group: number, focus: boolean): void {
    const ids = this.controlGroups.get(group);
    if (!ids || ids.length === 0 || !this.snapshot) return;

    const aliveUnits: UnitEntity[] = [];
    const aliveIds: number[] = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i]!;
      const u = this.snapshot.units.find(
        (item) => item.id === id && item.team === this.localTeam && item.hp > 0 && item.garrisonedInId === null,
      );
      if (u) {
        aliveUnits.push(u);
        aliveIds.push(u.id);
      }
    }

    this.controlGroups.set(group, aliveIds);
    if (aliveIds.length === 0) return;

    this.selectUnits(aliveIds);
    if (focus) {
      let sx = 0;
      let sz = 0;
      for (let i = 0; i < aliveUnits.length; i++) {
        sx += aliveUnits[i]!.x;
        sz += aliveUnits[i]!.z;
      }
      this.world.cameraController.focusOn(sx / aliveUnits.length, sz / aliveUnits.length, false);
    }
  }

  public focusTownCenter(): void {
    if (!this.snapshot) return;
    const tc = this.snapshot.buildings.find(
      (b) => b.team === this.localTeam && b.kind === 'town_center' && b.hp > 0,
    );
    if (tc) {
      this.selectBuilding(tc.id);
      this.world.cameraController.focusOn(tc.x, tc.z);
    }
  }

  public focusHero(): void {
    if (!this.snapshot) return;
    const hero =
      this.snapshot.units.find(
        (u) =>
          u.team === this.localTeam &&
          UNITS[u.kind].isAltarHero &&
          u.hp > 0 &&
          u.garrisonedInId === null,
      ) ??
      this.snapshot.units.find(
        (u) => u.team === this.localTeam && u.kind === 'daimyo' && u.hp > 0 && u.garrisonedInId === null,
      );
    if (hero) {
      this.selectUnits([hero.id]);
      this.world.cameraController.focusOn(hero.x, hero.z);
    }
  }

  private emitSelection(): void {
    this.world.setSelectedResourceId(this.selectedResourceId);
    this.sink.onSelectionChanged?.(this.getSelection());
  }

  private toNdc(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const y = -(((clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1);
    return { x, y };
  }

  private handleMouseDown(e: MouseEvent): void {
    if (!this.enabled || e.altKey) return; // CameraController handles Alt+LMB/RMB orbit

    this.lastMouseClientX = e.clientX;
    this.lastMouseClientY = e.clientY;

    if (e.button === 0) {
      if (this.armedHeroSkill !== null) {
        const armed = this.armedHeroSkill;
        const target = this.computeHeroSkillTarget();
        this.cancelHeroSkillTargeting();
        if (target) {
          this.sink.onCastHeroSkill?.(
            armed.heroUnitId,
            armed.slot,
            target.targetX,
            target.targetZ,
            target.targetUnitId,
          );
        } else {
          this.sink.onCastHeroSkill?.(armed.heroUnitId, armed.slot);
        }
        this.updateHoverCursor(e.clientX, e.clientY);
        return;
      }

      if (this.brushPower !== null) {
        const ndc = this.toNdc(e.clientX, e.clientY);
        const wp = this.world.screenToWorld(ndc.x, ndc.y);
        if (wp) {
          this.sink.onCastBrushPower?.(this.brushPower, wp.x, wp.z);
        }
        this.cancelBrushCast();
        return;
      }

      if (this.buildKind !== null) {
        const ndc = this.toNdc(e.clientX, e.clientY);
        const wp = this.world.screenToWorld(ndc.x, ndc.y);
        if (wp) {
          if (this.buildKind === 'wall') {
            const snapped = this.snapWallPoint(wp.x, wp.z, 'wall');
            this.isDraggingWall = true;
            this.wallDragStart = snapped;
            this.wallDragBaseRot = this.lastSnapKey ? this.wallManualRotation : null;
            this.updateWallDragPreview(snapped.x, snapped.z);
            return;
          }
          const placePos = this.buildKind === 'gate' ? this.snapWallPoint(wp.x, wp.z, 'gate') : wp;
          const valid = this.sink.canPlaceBuilding ? this.sink.canPlaceBuilding(this.buildKind, placePos.x, placePos.z) : true;
          if (valid) {
            const rot = this.buildKind === 'gate' ? this.wallManualRotation : 0;
            const placed = this.sink.onPlaceBuilding ? this.sink.onPlaceBuilding(this.buildKind, placePos.x, placePos.z, rot) : true;
            if (placed && !e.shiftKey) {
              this.cancelBuildPlacement();
            }
          }
        }
        return;
      }

      if (this.attackMoveMode) {
        const ndc = this.toNdc(e.clientX, e.clientY);
        this.issueAttackMoveOrTarget(ndc.x, ndc.y, e.shiftKey);
        this.attackMoveMode = false;
        this.updateHoverCursor(e.clientX, e.clientY);
        return;
      }

      this.isLeftDown = true;
      this.isDraggingBox = false;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
    } else if (e.button === 2) {
      if (this.armedHeroSkill !== null) {
        this.cancelHeroSkillTargeting();
        this.updateHoverCursor(e.clientX, e.clientY);
        return;
      }
      if (this.brushPower !== null) {
        this.cancelBrushCast();
        return;
      }
      if (this.buildKind !== null) {
        this.cancelBuildPlacement();
        return;
      }
      const ndc = this.toNdc(e.clientX, e.clientY);
      const playerUnitIds = this.getSelectedPlayerUnitIds();
      if (playerUnitIds.length >= 2) {
        const wp = this.world.screenToWorld(ndc.x, ndc.y);
        this.isRightDown = true;
        this.isDraggingFormation = false;
        this.rightDownClientX = e.clientX;
        this.rightDownClientY = e.clientY;
        this.rightDownShift = e.shiftKey;
        this.rightDownAlt = e.altKey;
        this.rightDownAttackMove = this.attackMoveMode;
        this.formationDragPoints = wp ? [{ x: wp.x, z: wp.z }] : [];
        this.formationDragYs = wp ? [wp.y] : [];
        this.formationDragSlots = [];
        return;
      }
      if (this.attackMoveMode) {
        this.issueAttackMoveOrTarget(ndc.x, ndc.y, e.shiftKey);
        this.attackMoveMode = false;
        this.updateHoverCursor(e.clientX, e.clientY);
        return;
      }
      this.issueContextOrder(ndc.x, ndc.y, e.altKey, e.shiftKey);
    }
  }

  private handleMouseMove(e: MouseEvent): void {
    this.lastMouseClientX = e.clientX;
    this.lastMouseClientY = e.clientY;
    if (!this.enabled) {
      this.world.setHoveredTarget(null);
      this.sink.onHoverTargetChanged?.(null);
      return;
    }

    if (this.armedHeroSkill !== null) {
      const now = performance.now();
      if (now - this.lastInteractivePreviewMs >= 16) {
        this.lastInteractivePreviewMs = now;
        this.updateHeroSkillPreviewAtCursor();
      }
      const spec = getHeroSkillProjectionSpec(this.armedHeroSkill.heroKind, this.armedHeroSkill.slot);
      this.setCursorClass(spec.shape === 'unit' || spec.shape === 'line' ? 'cursor-attack' : 'cursor-brush');
      this.world.setHoveredTarget(null);
      return;
    }

    if (this.brushPower !== null) {
      const now = performance.now();
      if (now - this.lastInteractivePreviewMs >= 16) {
        this.lastInteractivePreviewMs = now;
        this.updateBrushTargetAtCursor();
      }
      this.setCursorClass('cursor-brush');
      this.world.setHoveredTarget(null);
      this.sink.onHoverTargetChanged?.(null);
      return;
    }

    if (this.buildKind !== null) {
      const now = performance.now();
      if (now - this.lastInteractivePreviewMs >= 16) {
        this.lastInteractivePreviewMs = now;
        if (this.isDraggingWall && this.wallDragStart) {
          const ndc = this.toNdc(e.clientX, e.clientY);
          const wp = this.world.screenToWorld(ndc.x, ndc.y);
          if (wp) {
            this.updateWallDragPreview(wp.x, wp.z);
          }
        } else {
          this.updateBuildGhostAtCursor();
        }
      }
      this.setCursorClass('cursor-build');
      this.world.setHoveredTarget(null);
      this.sink.onHoverTargetChanged?.(null);
      return;
    }

    if (this.isRightDown) {
      const dx = e.clientX - this.rightDownClientX;
      const dy = e.clientY - this.rightDownClientY;
      if (!this.isDraggingFormation && Math.hypot(dx, dy) > 18) {
        this.isDraggingFormation = true;
        this.world.setHoveredTarget(null);
        this.sink.onHoverTargetChanged?.(null);
      }
      if (this.isDraggingFormation) {
        const now = performance.now();
        if (now - this.lastInteractivePreviewMs < 16) {
          return;
        }
        this.lastInteractivePreviewMs = now;
        const ndc = this.toNdc(e.clientX, e.clientY);
        const wp = this.world.screenToWorld(ndc.x, ndc.y);
        if (wp) {
          const lastPt = this.formationDragPoints[this.formationDragPoints.length - 1];
          if (
            !lastPt ||
            (Math.hypot(wp.x - lastPt.x, wp.z - lastPt.z) >= 0.9 && this.formationDragPoints.length < 96)
          ) {
            this.formationDragPoints.push({ x: wp.x, z: wp.z });
            this.formationDragYs.push(wp.y);
          }
        }
        const playerUnitIds = this.getSelectedPlayerUnitIds();
        if (playerUnitIds.length >= 2 && this.formationDragPoints.length > 0 && this.snapshot) {
          this.formationIdScratch.clear();
          for (let i = 0; i < playerUnitIds.length; i++) {
            this.formationIdScratch.add(playerUnitIds[i]!);
          }
          let sumX = 0;
          let sumZ = 0;
          let count = 0;
          const allUnits = this.snapshot.units;
          for (let i = 0; i < allUnits.length; i++) {
            const u = allUnits[i]!;
            if (this.formationIdScratch.has(u.id)) {
              sumX += u.x;
              sumZ += u.z;
              count++;
            }
          }
          const centroid = count > 0 ? { x: sumX / count, z: sumZ / count } : undefined;
          const slots = resamplePolylineToSlots(
            this.formationDragPoints,
            playerUnitIds.length,
            1.75,
            1.95,
            centroid,
          );
          this.formationDragSlots = slots;
          (
            this.world as unknown as {
              setFormationDragPreview?: (
                slots: Array<{ x: number; z: number; role?: 'front' | 'back' }> | null,
                polyline?: Array<{ x: number; z: number }>,
              ) => void;
            }
          ).setFormationDragPreview?.(slots, this.formationDragPoints);
        }
      }
      return;
    }

    if (this.isLeftDown) {
      const dx = e.clientX - this.dragStartX;
      const dy = e.clientY - this.dragStartY;
      if (!this.isDraggingBox && Math.hypot(dx, dy) > 6) {
        this.isDraggingBox = true;
        this.world.setHoveredTarget(null);
        this.sink.onHoverTargetChanged?.(null);
      }
      if (this.isDraggingBox && this.selectionBoxEl) {
        const left = Math.min(this.dragStartX, e.clientX);
        const top = Math.min(this.dragStartY, e.clientY);
        const width = Math.abs(dx);
        const height = Math.abs(dy);
        this.selectionBoxEl.hidden = false;
        this.selectionBoxEl.style.left = `${left}px`;
        this.selectionBoxEl.style.top = `${top}px`;
        this.selectionBoxEl.style.width = `${width}px`;
        this.selectionBoxEl.style.height = `${height}px`;
      }
      return;
    }

    if (e.altKey || (e.buttons & 4) !== 0 || this.world.cameraController.isDraggingCamera()) {
      this.world.setHoveredTarget(null);
      this.sink.onHoverTargetChanged?.(null);
      return;
    }

    if (e.target !== this.canvas) {
      this.world.setHoveredTarget(null);
      this.sink.onHoverTargetChanged?.(null);
      this.setCursorClass('cursor-default');
      return;
    }

    const now = performance.now();
    if (now - this.lastHoverCheckTime < 60) {
      return;
    }
    this.lastHoverCheckTime = now;

    this.updateHoverCursor(e.clientX, e.clientY);
  }

  private handleMouseUp(e: MouseEvent): void {
    if (e.button === 2 && this.isRightDown) {
      const wasDragging = this.isDraggingFormation;
      const slots = this.formationDragSlots;
      const dragYs = this.formationDragYs;
      this.resetFormationDragState();

      if (wasDragging && slots.length > 0) {
        const playerUnitIds = this.getSelectedPlayerUnitIds();
        if (playerUnitIds.length >= 2) {
          this.sink.onMoveFormationSlots?.(
            playerUnitIds,
            slots.map((s) => ({ x: s.x, z: s.z })),
            this.rightDownAttackMove,
            this.rightDownShift,
          );
          const frontSlots = slots.filter((s) => s.role === 'front');
          const midSlot =
            frontSlots[Math.floor(frontSlots.length / 2)] ?? slots[Math.floor(slots.length / 2)]!;
          const ndc = this.toNdc(e.clientX, e.clientY);
          const midY =
            dragYs.length > 0
              ? dragYs[Math.floor(dragYs.length / 2)]!
              : (this.world.screenToWorld(ndc.x, ndc.y)?.y ?? 0);
          if (this.rightDownAttackMove) {
            this.world.vfx.spawnAttackMarker(midSlot.x, midY, midSlot.z);
          } else {
            this.world.vfx.spawnMoveMarker(midSlot.x, midY, midSlot.z);
          }
          if (this.rightDownAttackMove) {
            this.attackMoveMode = false;
            this.updateHoverCursor(e.clientX, e.clientY);
          }
        }
      } else {
        const ndc = this.toNdc(e.clientX, e.clientY);
        if (this.rightDownAttackMove) {
          this.issueAttackMoveOrTarget(ndc.x, ndc.y, this.rightDownShift);
          this.attackMoveMode = false;
          this.updateHoverCursor(e.clientX, e.clientY);
        } else {
          this.issueContextOrder(ndc.x, ndc.y, this.rightDownAlt, this.rightDownShift);
        }
      }
      return;
    }

    if (e.button === 0 && this.isDraggingWall) {
      this.isDraggingWall = false;
      const validSegs = this.wallPreviewSegments
        .filter((s) => s.valid)
        .map((s) => ({ x: s.x, z: s.z, rotation: s.rotation }));
      this.wallDragStart = null;
      this.wallDragBaseRot = null;
      this.wallPreviewSegments = [];
      this.world.setWallLineGhost(null);
      if (validSegs.length > 0) {
        const placed = this.sink.onPlaceWallLine
          ? this.sink.onPlaceWallLine(validSegs)
          : validSegs.length === 1 && this.sink.onPlaceBuilding
            ? this.sink.onPlaceBuilding('wall', validSegs[0]!.x, validSegs[0]!.z, validSegs[0]!.rotation)
            : false;
        if (placed && !e.shiftKey) {
          this.cancelBuildPlacement();
        }
      }
      return;
    }
    if (e.button !== 0 || !this.isLeftDown) return;
    this.isLeftDown = false;

    if (this.selectionBoxEl) {
      this.selectionBoxEl.hidden = true;
    }

    if (this.isDraggingBox) {
      this.isDraggingBox = false;
      const a = this.toNdc(this.dragStartX, this.dragStartY);
      const b = this.toNdc(e.clientX, e.clientY);
      const minX = Math.min(a.x, b.x);
      const maxX = Math.max(a.x, b.x);
      const minY = Math.min(a.y, b.y);
      const maxY = Math.max(a.y, b.y);

      const boxedIds = this.world.getPlayerUnitsInNdcBox(minX, minY, maxX, maxY);
      if (e.shiftKey) {
        const merged = new Set(this.selectedUnitIds);
        for (const id of boxedIds) merged.add(id);
        this.selectUnits(Array.from(merged));
      } else if (boxedIds.length > 0) {
        this.selectUnits(boxedIds);
      } else {
        this.clearSelection();
      }
      return;
    }

    // Single LMB click select
    const ndc = this.toNdc(e.clientX, e.clientY);
    const pick = this.world.pickEntityAt(ndc.x, ndc.y);
    if (!pick) {
      if (!e.shiftKey) this.clearSelection();
      return;
    }

    if (pick.type === 'unit') {
      const unit = this.snapshot?.units.find((u) => u.id === pick.id);
      if (unit && unit.team === this.localTeam) {
        const now = performance.now();
        const isDoubleClick =
          now - this.lastClickTime < 340 &&
          this.lastClickUnitKind === unit.kind &&
          Math.hypot(e.clientX - this.lastClickX, e.clientY - this.lastClickY) < 10;

        this.lastClickTime = now;
        this.lastClickUnitKind = unit.kind;
        this.lastClickX = e.clientX;
        this.lastClickY = e.clientY;

        if (isDoubleClick) {
          const allVisibleSameKind = this.world.getVisiblePlayerUnitsOfKind(unit.kind);
          if (e.shiftKey) {
            const merged = new Set([...this.selectedUnitIds, ...allVisibleSameKind]);
            this.selectUnits(Array.from(merged));
          } else {
            this.selectUnits(allVisibleSameKind);
          }
          return;
        }

        if (e.shiftKey) {
          const set = new Set(this.selectedUnitIds);
          if (set.has(unit.id)) set.delete(unit.id);
          else set.add(unit.id);
          this.selectUnits(Array.from(set));
        } else {
          this.selectUnits([unit.id]);
        }
      } else if (unit) {
        this.selectUnits([unit.id]);
      }
      return;
    }

    if (pick.type === 'building') {
      this.selectBuilding(pick.id);
      return;
    }

    if (pick.type === 'resource') {
      this.selectedUnitIds = [];
      this.selectedBuildingId = null;
      this.selectedResourceId = pick.id;
      this.selectedAnimalId = null;
      this.emitSelection();
      return;
    }

    if (pick.type === 'animal') {
      const animal = this.snapshot?.animals.find((a) => a.id === pick.id);
      if (!animal || !animal.dead || animal.foodRemaining > 0) {
        this.selectAnimal(pick.id);
      }
    }
  }

  private isUnitAirborne(u: UnitEntity): boolean {
    return (
      (u.kind === 'hero_shiro' && (u.flyingTimer ?? 0) > 0 && (u.shiroDismountedTimer ?? 0) <= 0) ||
      u.kind === 'kansai_dragon'
    );
  }

  private filterAirCapableAttackers(unitIds: number[]): number[] {
    return unitIds.filter((id) => {
      const uu = this.snapshot?.units.find((u) => u.id === id);
      if (!uu) return false;
      const st = UNITS[uu.kind];
      return Boolean(st.projectileKind) || st.range > 3.6;
    });
  }

  private issueAttackMoveOrTarget(ndcX: number, ndcY: number, queued = false): void {
    const unitIds = this.getSelectedPlayerUnitIds();
    if (unitIds.length === 0) return;

    const pick = this.world.pickEntityAt(ndcX, ndcY, { ignoreFriendlyUnits: true });
    if (pick && pick.type === 'unit') {
      const target = this.snapshot?.units.find((u) => u.id === pick.id);
      if (target && target.team !== this.localTeam) {
        if (target.team === NEUTRAL_TEAM_EDOIA) {
          this.sink.onBlockedActionHint?.('Племя Эдуя защищено нерушимым щитом богини Суньмо!');
          this.sink.onMoveUnits?.(unitIds, target.x, target.z, queued);
          return;
        }
        if (target.team === NEUTRAL_TEAM_QUEST) {
          this.sink.onMoveUnits?.(unitIds, target.x, target.z, queued);
          this.world.vfx.spawnMoveMarker(target.x, target.y, target.z);
          return;
        }
        if ((this.snapshot?.sunmoPeaceTimer ?? 0) > 0) {
          this.sink.onBlockedActionHint?.('Дар Суньмо: атаки по войскам запрещены во время перемирия!');
          return;
        }
        if (this.isUnitAirborne(target)) {
          const rangedIds = this.filterAirCapableAttackers(unitIds);
          if (rangedIds.length === 0) {
            this.sink.onBlockedActionHint?.('Дракон в небе! В полёте его могут атаковать только стрелки и дальний бой!');
            return;
          }
          this.sink.onAttackUnit?.(rangedIds, target.id, queued);
          this.world.vfx.spawnAttackMarker(target.x, target.y, target.z);
          return;
        }
        this.sink.onAttackUnit?.(unitIds, target.id, queued);
        this.world.vfx.spawnAttackMarker(target.x, target.y, target.z);
        return;
      }
    }
    if (pick && pick.type === 'building') {
      const target = this.snapshot?.buildings.find((b) => b.id === pick.id);
      if (target && target.team !== this.localTeam) {
        if (target.team === NEUTRAL_TEAM_EDOIA) {
          this.sink.onBlockedActionHint?.('Постройки Эдуя под щитом богини Суньмо — их нельзя атаковать!');
          this.sink.onMoveUnits?.(unitIds, target.x, target.z, queued);
          return;
        }
        if (target.team === NEUTRAL_TEAM_QUEST) {
          this.sink.onMoveUnits?.(unitIds, target.x, target.z, queued);
          this.world.vfx.spawnMoveMarker(target.x, target.y, target.z);
          return;
        }
        if ((this.snapshot?.sunmoPeaceTimer ?? 0) > 0) {
          this.sink.onBlockedActionHint?.('Дар Суньмо: атаки по постройкам запрещены во время перемирия!');
          return;
        }
        this.sink.onAttackBuilding?.(unitIds, target.id, queued);
        this.world.vfx.spawnAttackMarker(target.x, target.y, target.z);
        return;
      }
    }

    const wp = this.world.screenToWorld(ndcX, ndcY);
    if (wp) {
      this.sink.onAttackMoveUnits?.(unitIds, wp.x, wp.z, queued);
      this.world.vfx.spawnAttackMarker(wp.x, wp.y, wp.z);
    }
  }

  private issueContextOrder(ndcX: number, ndcY: number, altKey: boolean, queued = false): void {
    const playerUnitIds = this.getSelectedPlayerUnitIds();

    if (playerUnitIds.length === 0) {
      // Typed rally point for selected player production building
      if (this.selectedBuildingId !== null) {
        const b = this.snapshot?.buildings.find((item) => item.id === this.selectedBuildingId);
        if (b && b.team === this.localTeam && BUILDINGS[b.kind].trainableUnits.length > 0) {
          const rallyPick = this.world.pickEntityAt(ndcX, ndcY, {
            ignoreFriendlyUnits: true,
            preferResources: true,
          });
          if (rallyPick) {
            if (rallyPick.type === 'resource') {
              const res = this.snapshot?.resources.find((r) => r.id === rallyPick.id);
              if (res && !res.depleted) {
                this.sink.onSetRallyPoint?.(b.id, res.x, res.z, {
                  kind: 'gather',
                  targetId: res.id,
                  resourceKind: res.resourceKind,
                });
                this.world.flashResourceHighlight(res.id);
                this.world.vfx.spawnGatherMarker(res.x, res.y, res.z);
                return;
              }
            }
            if (rallyPick.type === 'building') {
              const tb = this.snapshot?.buildings.find((item) => item.id === rallyPick.id && item.hp > 0);
              if (tb && tb.team === this.localTeam) {
                if (tb.kind === 'farm') {
                  this.sink.onSetRallyPoint?.(b.id, tb.x, tb.z, {
                    kind: 'work_farm',
                    targetId: tb.id,
                    resourceKind: 'food',
                  });
                  this.world.flashBuildingHighlight(tb.id);
                  this.world.vfx.spawnGatherMarker(tb.x, tb.y, tb.z);
                  return;
                }
                if (!tb.isConstructed) {
                  this.sink.onSetRallyPoint?.(b.id, tb.x, tb.z, {
                    kind: 'build',
                    targetId: tb.id,
                  });
                  this.world.flashBuildingHighlight(tb.id);
                  this.world.vfx.spawnGatherMarker(tb.x, tb.y, tb.z);
                  return;
                }
              }
            }
            if (rallyPick.type === 'animal') {
              const an = this.snapshot?.animals.find((item) => item.id === rallyPick.id);
              if (an && !an.isSacred && (!an.dead || an.foodRemaining > 0)) {
                this.sink.onSetRallyPoint?.(b.id, an.x, an.z, {
                  kind: 'hunt',
                  targetId: an.id,
                  resourceKind: 'food',
                });
                if (an.dead) {
                  this.world.vfx.spawnGatherMarker(an.x, an.y, an.z);
                } else {
                  this.world.vfx.spawnAttackMarker(an.x, an.y, an.z);
                }
                return;
              }
            }
          }
          const wp = this.world.screenToWorld(ndcX, ndcY);
          if (wp) {
            this.sink.onSetRallyPoint?.(b.id, wp.x, wp.z, { kind: 'move' });
            this.world.vfx.spawnMoveMarker(wp.x, wp.y, wp.z);
          }
        }
      }
      return;
    }

    const hasVillagers = this.filterVillagers(playerUnitIds).length > 0;
    const pick = this.world.pickEntityAt(ndcX, ndcY, {
      ignoreFriendlyUnits: true,
      preferResources: hasVillagers,
    });
    if (pick) {
      if (pick.type === 'unit') {
        const targetUnit = this.snapshot?.units.find((u) => u.id === pick.id);
        if (targetUnit && targetUnit.team !== this.localTeam) {
          if (targetUnit.team === NEUTRAL_TEAM_EDOIA) {
            this.sink.onBlockedActionHint?.('Племя Эдуя защищено щитом богини Суньмо — подходим с миром.');
            this.sink.onMoveUnits?.(playerUnitIds, targetUnit.x, targetUnit.z, queued);
            this.world.vfx.spawnMoveMarker(targetUnit.x, targetUnit.y, targetUnit.z);
            return;
          }
          if (targetUnit.team === NEUTRAL_TEAM_QUEST) {
            this.sink.onMoveUnits?.(playerUnitIds, targetUnit.x, targetUnit.z, queued);
            this.world.vfx.spawnMoveMarker(targetUnit.x, targetUnit.y, targetUnit.z);
            return;
          }
          if ((this.snapshot?.sunmoPeaceTimer ?? 0) > 0) {
            this.sink.onBlockedActionHint?.('Дар Суньмо активен: атаковать юнитов нельзя! (Охота на зверей открыта)');
            return;
          }
          if (this.isUnitAirborne(targetUnit)) {
            const rangedIds = this.filterAirCapableAttackers(playerUnitIds);
            if (rangedIds.length === 0) {
              this.sink.onBlockedActionHint?.('Дракон в небе! В полёте его могут атаковать только стрелки и дальний бой!');
              return;
            }
            this.sink.onAttackUnit?.(rangedIds, targetUnit.id, queued);
            this.world.vfx.spawnAttackMarker(targetUnit.x, targetUnit.y, targetUnit.z);
            return;
          }
          this.sink.onAttackUnit?.(playerUnitIds, targetUnit.id, queued);
          this.world.vfx.spawnAttackMarker(targetUnit.x, targetUnit.y, targetUnit.z);
          return;
        }
      }

      if (pick.type === 'building') {
        const targetBldg = this.snapshot?.buildings.find((b) => b.id === pick.id);
        if (targetBldg) {
          if (targetBldg.team !== this.localTeam) {
            if (targetBldg.team === NEUTRAL_TEAM_EDOIA) {
              this.sink.onBlockedActionHint?.('Город Эдуя под щитом Суньмо — подходим для беседы.');
              this.sink.onMoveUnits?.(playerUnitIds, targetBldg.x, targetBldg.z, queued);
              this.world.vfx.spawnMoveMarker(targetBldg.x, targetBldg.y, targetBldg.z);
              return;
            }
            if (targetBldg.team === NEUTRAL_TEAM_QUEST) {
              this.sink.onMoveUnits?.(playerUnitIds, targetBldg.x, targetBldg.z, queued);
              this.world.vfx.spawnMoveMarker(targetBldg.x, targetBldg.y, targetBldg.z);
              return;
            }
            if ((this.snapshot?.sunmoPeaceTimer ?? 0) > 0) {
              this.sink.onBlockedActionHint?.('Дар Суньмо активен: атаковать здания нельзя!');
              return;
            }
            this.sink.onAttackBuilding?.(playerUnitIds, targetBldg.id, queued);
            this.world.vfx.spawnAttackMarker(targetBldg.x, targetBldg.y, targetBldg.z);
            return;
          }
          this.handleRightClickOwnBuilding(playerUnitIds, targetBldg, altKey, queued);
          return;
        }
      }

      if (pick.type === 'resource') {
        const res = this.snapshot?.resources.find((r) => r.id === pick.id);
        if (res && !res.depleted) {
          const villagers = this.filterVillagers(playerUnitIds);
          if (villagers.length > 0) {
            this.sink.onGatherResource?.(villagers, res.id, queued);
            this.world.flashResourceHighlight(res.id);
            this.world.vfx.spawnGatherMarker(res.x, res.y, res.z);
            return;
          }
        }
      }

      if (pick.type === 'animal') {
        const animal = this.snapshot?.animals.find((a) => a.id === pick.id);
        if (animal && !animal.dead) {
          if (animal.isHostile || animal.team === 1) {
            this.sink.onAttackAnimal?.(playerUnitIds, animal.id, queued);
            this.world.vfx.spawnAttackMarker(animal.x, animal.y, animal.z);
          } else {
            const villagers = this.filterVillagers(playerUnitIds);
            const targets = villagers.length > 0 ? villagers : playerUnitIds;
            this.sink.onAttackAnimal?.(targets, animal.id, queued);
            this.world.vfx.spawnAttackMarker(animal.x, animal.y, animal.z);
          }
          return;
        } else if (animal && animal.dead && animal.foodRemaining > 0) {
          const villagers = this.filterVillagers(playerUnitIds);
          if (villagers.length > 0) {
            this.sink.onAttackAnimal?.(villagers, animal.id, queued);
            this.world.vfx.spawnGatherMarker(animal.x, animal.y, animal.z);
            return;
          }
        }
      }
    }

    const wp = this.world.screenToWorld(ndcX, ndcY);
    if (wp) {
      this.sink.onMoveUnits?.(playerUnitIds, wp.x, wp.z, queued);
      this.world.vfx.spawnMoveMarker(wp.x, wp.y, wp.z);
    }
  }

  private handleRightClickOwnBuilding(unitIds: number[], b: BuildingEntity, altKey: boolean, queued = false): void {
    const villagers = this.filterVillagers(unitIds);

    if (!b.isConstructed && villagers.length > 0) {
      this.sink.onBuildBuilding?.(villagers, b.id, queued);
      this.world.vfx.spawnGatherMarker(b.x, b.y, b.z);
      return;
    }

    if (b.kind === 'farm' && b.isConstructed && villagers.length > 0) {
      this.sink.onWorkFarm?.(villagers, b.id, queued);
      this.world.flashBuildingHighlight(b.id);
      this.world.vfx.spawnGatherMarker(b.x, b.y, b.z);
      return;
    }

    if (b.isConstructed && b.hp < b.maxHp && villagers.length > 0 && !altKey) {
      this.sink.onRepairBuilding?.(villagers, b.id, queued);
      this.world.vfx.spawnGatherMarker(b.x, b.y, b.z);
      return;
    }

    // Check if carrying villagers should drop off resources at this building
    const stats = BUILDINGS[b.kind];
    if (stats.dropoffKinds.length > 0 && villagers.length > 0 && !altKey && this.snapshot) {
      const carriers = villagers.filter((vid) => {
        const v = this.snapshot!.units.find((u) => u.id === vid);
        return v && v.carryAmount > 0 && v.carryKind !== null && stats.dropoffKinds.includes(v.carryKind);
      });
      if (carriers.length > 0) {
        this.sink.onReturnResource?.(carriers, b.id, queued);
        this.world.vfx.spawnGatherMarker(b.x, b.y, b.z);
        return;
      }
    }

    if (b.isConstructed && stats.garrisonCap > 0) {
      this.sink.onGarrisonUnits?.(unitIds, b.id, queued);
      this.world.vfx.spawnMoveMarker(b.x, b.y, b.z);
      return;
    }

    this.sink.onMoveUnits?.(unitIds, b.x, b.z, queued);
    this.world.vfx.spawnMoveMarker(b.x, b.y, b.z);
  }

  private updateBrushTargetAtCursor(): void {
    if (!this.brushPower) return;
    const ndc = this.toNdc(this.lastMouseClientX, this.lastMouseClientY);
    const wp = this.world.screenToWorld(ndc.x, ndc.y);
    if (!wp) {
      this.world.setBrushTargetRing(null);
      return;
    }
    this.world.setBrushTargetRing(this.brushPower, wp.x, wp.z);
  }

  private isWallSnapOccupied(px: number, pz: number, forKind: BuildingKind): boolean {
    if (!this.snapshot) return false;
    const newRadius = BUILDINGS[forKind].footprintRadius;
    for (const ob of this.snapshot.buildings) {
      if (ob.hp <= 0) continue;
      if (ob.kind === 'wall' || ob.kind === 'gate') {
        const minSep =
          forKind === 'wall' && ob.kind === 'wall'
            ? 1.88
            : forKind === 'gate' && ob.kind === 'gate'
              ? 3.65
              : 3.15;
        if (Math.hypot(px - ob.x, pz - ob.z) < minSep) return true;
      } else if (ob.kind === 'watch_tower' || ob.kind === 'castle') {
        if (Math.hypot(px - ob.x, pz - ob.z) < newRadius + ob.radius - 0.55) return true;
      }
    }
    return false;
  }

  private findBestWallSnap(
    x: number,
    z: number,
    forKind: BuildingKind = 'wall',
    snapRadius = 5.2,
    useEndpointReach = false,
  ): { x: number; z: number; bId: number; candIdx: number; rot: number } | null {
    if (!this.snapshot) return null;
    let best: { x: number; z: number; bId: number; candIdx: number; rot: number } | null = null;
    let bestScore = snapRadius;
    for (const b of this.snapshot.buildings) {
      if (b.hp <= 0 || b.team !== this.localTeam) continue;
      if (b.kind !== 'wall' && b.kind !== 'gate' && b.kind !== 'watch_tower' && b.kind !== 'castle') continue;
      const dx = x - b.x;
      const dz = z - b.z;
      const d = Math.hypot(dx, dz);
      const isDefense = b.kind === 'watch_tower' || b.kind === 'castle';
      const broadLimit = isDefense
        ? b.radius + (useEndpointReach ? 2.2 + snapRadius : snapRadius)
        : useEndpointReach
          ? 4.6 + snapRadius
          : snapRadius;
      if (d < broadLimit && d > 0.1) {
        if (b.kind === 'wall' || b.kind === 'gate') {
          const lineDist =
            b.kind === 'gate' && forKind === 'gate'
              ? GATE_GATE_STEP
              : b.kind === 'gate' || forKind === 'gate'
                ? WALL_GATE_STEP
                : WALL_STEP;
          const ax = Math.cos(b.rotation);
          const az = -Math.sin(b.rotation);
          const pxVec = -az;
          const pzVec = ax;
          const candidates: Array<{ px: number; pz: number; rot: number; bias: number; candIdx: number }> = [
            { px: b.x + ax * lineDist, pz: b.z + az * lineDist, rot: b.rotation, bias: 0, candIdx: 0 },
            { px: b.x - ax * lineDist, pz: b.z - az * lineDist, rot: b.rotation, bias: 0, candIdx: 1 },
          ];
          if (forKind === 'wall' && b.kind === 'wall') {
            const cornerRot = (b.rotation + Math.PI * 0.5) % (Math.PI * 2);
            let cIdx = 2;
            for (const sA of [1, -1]) {
              for (const sP of [1, -1]) {
                candidates.push({
                  px: b.x + sA * ax * WALL_CORNER_OFFSET + sP * pxVec * WALL_CORNER_OFFSET,
                  pz: b.z + sA * az * WALL_CORNER_OFFSET + sP * pzVec * WALL_CORNER_OFFSET,
                  rot: cornerRot,
                  bias: 0.35,
                  candIdx: cIdx++,
                });
              }
            }
          }
          for (const cand of candidates) {
            if (this.isWallSnapOccupied(cand.px, cand.pz, forKind)) continue;
            const cDist = Math.hypot(x - cand.px, z - cand.pz) + cand.bias;
            if (cDist < bestScore) {
              bestScore = cDist;
              best = { x: cand.px, z: cand.pz, bId: b.id, candIdx: cand.candIdx, rot: cand.rot };
            }
          }
        } else {
          const targetDist = b.radius + (forKind === 'gate' ? 2.0 : 1.45);
          const rawAng = Math.atan2(dz, dx);
          const snapStep = Math.round(rawAng / (Math.PI / 4));
          const snapAng = snapStep * (Math.PI / 4);
          const px = b.x + Math.cos(snapAng) * targetDist;
          const pz = b.z + Math.sin(snapAng) * targetDist;
          if (!this.isWallSnapOccupied(px, pz, forKind)) {
            const cDist = Math.hypot(x - px, z - pz);
            if (cDist < bestScore) {
              bestScore = cDist;
              const candIdx = ((snapStep % 8) + 8) % 8;
              best = {
                x: px,
                z: pz,
                bId: b.id,
                candIdx,
                rot: Math.atan2(-Math.sin(snapAng), Math.cos(snapAng)),
              };
            }
          }
        }
      }
    }
    return best;
  }

  private snapWallPoint(x: number, z: number, forKind: BuildingKind = 'wall'): { x: number; z: number } {
    const best = this.findBestWallSnap(x, z, forKind, 5.2, false);
    if (best) {
      const key = `${best.bId}:${best.candIdx}`;
      if (this.lastSnapKey !== key) {
        this.lastSnapKey = key;
        this.wallManualRotation = best.rot;
      }
      return { x: best.x, z: best.z };
    }
    this.lastSnapKey = '';
    return { x, z };
  }

  private updateWallDragPreview(endX: number, endZ: number): void {
    if (!this.wallDragStart) return;
    const MAX_WALL_SEGMENTS = 28;
    const sx = this.wallDragStart.x;
    const sz = this.wallDragStart.z;
    let dx = endX - sx;
    let dz = endZ - sz;
    const rawDist = Math.hypot(dx, dz);

    const segments: Array<{ x: number; z: number; rotation: number; valid: boolean }> = [];
    const availableStone = this.snapshot?.players[this.localTeam]?.resources.stone ?? 9999;
    const stonePerSeg = BUILDINGS.wall.cost.stone;
    let validCount = 0;

    if (rawDist < 1.75) {
      const canPlace = this.sink.canPlaceBuilding ? this.sink.canPlaceBuilding('wall', sx, sz) : true;
      segments.push({ x: sx, z: sz, rotation: this.wallManualRotation, valid: canPlace });
    } else {
      const endSnap = this.findBestWallSnap(endX, endZ, 'wall', 2.4, true);
      const snappedToEnd = Boolean(endSnap && Math.hypot(endSnap.x - sx, endSnap.z - sz) >= 1.75);
      let dirX: number;
      let dirZ: number;
      let wallRot: number;
      let count: number;

      if (snappedToEnd && endSnap) {
        dx = endSnap.x - sx;
        dz = endSnap.z - sz;
        const snapDist = Math.hypot(dx, dz);
        dirX = dx / snapDist;
        dirZ = dz / snapDist;
        wallRot = Math.atan2(-dirZ, dirX);
        count = Math.max(1, Math.min(MAX_WALL_SEGMENTS, Math.floor((snapDist + 0.35) / WALL_STEP) + 1));
      } else {
        // Snap drag direction cleanly to 15-degree increments (or exact 0°/90° relative to snapped start wall)
        const rawAng = Math.atan2(dz, dx);
        const stepRad = Math.PI / 12;
        let snappedAng = Math.round(rawAng / stepRad) * stepRad;
        if (this.wallDragBaseRot !== null) {
          const baseAng = -this.wallDragBaseRot;
          let rel = rawAng - baseAng;
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          const nearest90 = Math.round(rel / (Math.PI * 0.5)) * (Math.PI * 0.5);
          if (Math.abs(rel - nearest90) < (12 * Math.PI) / 180) {
            snappedAng = baseAng + nearest90;
          }
        }
        dirX = Math.cos(snappedAng);
        dirZ = Math.sin(snappedAng);
        wallRot = Math.atan2(-dirZ, dirX);
        count = Math.max(1, Math.min(MAX_WALL_SEGMENTS, Math.floor(rawDist / WALL_STEP) + 1));
      }

      for (let i = 0; i < count; i++) {
        const px = sx + dirX * i * WALL_STEP;
        const pz = sz + dirZ * i * WALL_STEP;
        const geomOk = this.sink.canPlaceBuilding ? this.sink.canPlaceBuilding('wall', px, pz) : true;
        if (snappedToEnd && i > 0 && i === count - 1 && !geomOk) {
          break;
        }
        const stoneOk = stonePerSeg <= 0 || (validCount + 1) * stonePerSeg <= availableStone;
        const valid = geomOk && stoneOk;
        if (valid) validCount++;
        segments.push({ x: px, z: pz, rotation: wallRot, valid });
      }
    }

    this.wallPreviewSegments = segments;
    this.world.setBuildGhost(null);
    this.world.setWallLineGhost(segments, this.playerCiv);
  }

  private updateBuildGhostAtCursor(): void {
    if (!this.buildKind) return;
    const ndc = this.toNdc(this.lastMouseClientX, this.lastMouseClientY);
    const wp = this.world.screenToWorld(ndc.x, ndc.y);
    if (!wp) {
      this.world.setBuildGhost(null);
      this.world.setWallLineGhost(null);
      return;
    }
    if (this.buildKind === 'wall' || this.buildKind === 'gate') {
      const snapped = this.snapWallPoint(wp.x, wp.z, this.buildKind);
      const valid = this.sink.canPlaceBuilding ? this.sink.canPlaceBuilding(this.buildKind, snapped.x, snapped.z) : true;
      this.world.setWallLineGhost(null);
      this.world.setBuildGhost(this.buildKind, this.playerCiv, snapped.x, snapped.z, valid, this.wallManualRotation);
      return;
    }
    const valid = this.sink.canPlaceBuilding ? this.sink.canPlaceBuilding(this.buildKind, wp.x, wp.z) : true;
    this.world.setWallLineGhost(null);
    this.world.setBuildGhost(this.buildKind, this.playerCiv, wp.x, wp.z, valid, 0);
  }

  private updateHoverCursor(clientX: number, clientY: number): void {
    if (this.armedHeroSkill !== null) {
      this.updateHeroSkillPreviewAtCursor();
      this.world.setHoveredTarget(null);
      return;
    }
    if (this.brushPower !== null) {
      this.setCursorClass('cursor-brush');
      this.world.setHoveredTarget(null);
      this.sink.onHoverTargetChanged?.(null);
      return;
    }
    if (this.buildKind !== null) {
      this.setCursorClass('cursor-build');
      this.world.setHoveredTarget(null);
      this.sink.onHoverTargetChanged?.(null);
      return;
    }
    if (this.attackMoveMode) {
      this.setCursorClass('cursor-attack');
      this.world.setHoveredTarget(null);
      this.sink.onHoverTargetChanged?.(null);
      return;
    }

    const playerUnitIds = this.getSelectedPlayerUnitIds();
    const hasSelection = playerUnitIds.length > 0;
    const hasVillagers = hasSelection && this.filterVillagers(playerUnitIds).length > 0;
    const ndc = this.toNdc(clientX, clientY);
    const pick = this.world.pickEntityAt(
      ndc.x,
      ndc.y,
      hasSelection ? { ignoreFriendlyUnits: true, preferResources: hasVillagers } : undefined,
    );
    if (pick && (pick.type === 'unit' || pick.type === 'building')) {
      this.world.setHoveredTarget({ type: pick.type, id: pick.id });
    } else if (pick && pick.type === 'resource') {
      const res = this.snapshot?.resources.find((r) => r.id === pick.id);
      if (!res || !res.depleted) {
        this.world.setHoveredTarget({ type: 'resource', id: pick.id });
      } else {
        this.world.setHoveredTarget(null);
      }
    } else if (pick && pick.type === 'animal') {
      const animal = this.snapshot?.animals.find((a) => a.id === pick.id);
      if (animal && (!animal.dead || animal.foodRemaining > 0)) {
        this.world.setHoveredTarget({ type: 'animal', id: pick.id });
      } else {
        this.world.setHoveredTarget(null);
      }
    } else {
      this.world.setHoveredTarget(null);
    }
    this.updateHoverCursorFromPick(pick);
    this.emitHoverTargetInfo(pick, playerUnitIds);
  }

  private emitHoverTargetInfo(pick: PickResult | null, playerUnitIds: number[]): void {
    if (!this.sink.onHoverTargetChanged) return;
    if (!pick || !this.snapshot) {
      this.sink.onHoverTargetChanged(null);
      return;
    }
    const hasVill = this.filterVillagers(playerUnitIds).length > 0;
    const hasUnits = playerUnitIds.length > 0;

    if (pick.type === 'resource') {
      const res = this.snapshot.resources.find((r) => r.id === pick.id);
      if (!res || res.depleted) {
        this.sink.onHoverTargetChanged(null);
        return;
      }
      if (res.kind === 'gold_mine') {
        this.sink.onHoverTargetChanged({
          icon: '金',
          title: 'Золотая жила Кобан',
          hint: hasVill ? 'ПКМ — добывать золото' : 'ЛКМ — осмотреть',
          tone: 'resource',
        });
      } else if (res.kind === 'stone_mine') {
        this.sink.onHoverTargetChanged({
          icon: '石',
          title: 'Каменный карьер',
          hint: hasVill ? 'ПКМ — добывать камень' : 'ЛКМ — осмотреть',
          tone: 'resource',
        });
      } else if (res.kind === 'berry_bush') {
        this.sink.onHoverTargetChanged({
          icon: '実',
          title: 'Дикие ягоды',
          hint: hasVill ? 'ПКМ — собирать еду' : 'ЛКМ — осмотреть',
          tone: 'resource',
        });
      } else {
        this.sink.onHoverTargetChanged({
          icon: '木',
          title: 'Дерево (древесина)',
          hint: hasVill ? 'ПКМ — рубить лес' : 'ЛКМ — осмотреть',
          tone: 'resource',
        });
      }
      return;
    }

    if (pick.type === 'building') {
      const b = this.snapshot.buildings.find((item) => item.id === pick.id);
      if (!b || b.hp <= 0) {
        this.sink.onHoverTargetChanged(null);
        return;
      }
      const def = BUILDINGS[b.kind];
      if (b.team === this.localTeam) {
        if (!b.isConstructed) {
          this.sink.onHoverTargetChanged({
            icon: '築',
            title: `${def.name} (стройка)`,
            hint: hasVill ? 'ПКМ — достроить' : 'ЛКМ — выбрать постройку',
            tone: 'ally',
          });
        } else if (b.kind === 'farm') {
          this.sink.onHoverTargetChanged({
            icon: '米',
            title: 'Рисовое поле (∞)',
            hint: hasVill ? 'ПКМ — работать на поле (∞)' : 'ЛКМ — выбрать постройку',
            tone: 'ally',
          });
        } else if (b.hp < b.maxHp && hasVill) {
          this.sink.onHoverTargetChanged({
            icon: '修',
            title: def.name,
            hint: 'ПКМ — починить',
            tone: 'ally',
          });
        } else if (def.garrisonCap > 0 && hasUnits) {
          this.sink.onHoverTargetChanged({
            icon: '城',
            title: def.name,
            hint: 'ЛКМ — выбрать · ПКМ — гарнизон / сдать ресурсы',
            tone: 'ally',
          });
        } else {
          this.sink.onHoverTargetChanged({
            icon: '城',
            title: def.name,
            hint: 'ЛКМ — выбрать постройку',
            tone: 'ally',
          });
        }
      } else if (b.team === NEUTRAL_TEAM_EDOIA || b.team === NEUTRAL_TEAM_QUEST) {
        this.sink.onHoverTargetChanged({
          icon: '社',
          title: def.name,
          hint: hasUnits ? 'ПКМ — подойти' : 'ЛКМ — осмотреть',
          tone: 'neutral',
        });
      } else if (b.team !== this.localTeam && b.team !== NEUTRAL_TEAM_EDOIA && b.team !== NEUTRAL_TEAM_QUEST) {
        this.sink.onHoverTargetChanged({
          icon: '城',
          title: def.name,
          hint: hasUnits ? 'ПКМ — атаковать постройку' : 'Вражеская постройка',
          tone: 'enemy',
        });
      }
      return;
    }

    if (pick.type === 'animal') {
      const a = this.snapshot.animals.find((item) => item.id === pick.id);
      if (!a || (a.dead && a.foodRemaining <= 0)) {
        this.sink.onHoverTargetChanged(null);
        return;
      }
      if (a.dead && a.foodRemaining > 0) {
        this.sink.onHoverTargetChanged({
          icon: '肉',
          title: `Туша оленя (${Math.ceil(a.foodRemaining)} еды)`,
          hint: hasVill ? 'ПКМ — собрать мясо' : 'ЛКМ — осмотреть',
          tone: 'resource',
        });
      } else if (a.isHostile || a.team === 1) {
        this.sink.onHoverTargetChanged({
          icon: '鬼',
          title: ANIMAL_NAMES_RU[a.kind] ?? 'Враждебный ёкай',
          hint: hasUnits ? 'ПКМ — атаковать' : 'ЛКМ — осмотреть',
          tone: 'enemy',
        });
      } else if (a.kind === 'amaterasu_wolf') {
        this.sink.onHoverTargetChanged({
          icon: '獣',
          title: ANIMAL_NAMES_RU.amaterasu_wolf ?? 'Белая волчица Аматэрасу',
          hint: 'Священный хранитель долины',
          tone: 'ally',
        });
      } else {
        this.sink.onHoverTargetChanged({
          icon: '獣',
          title: ANIMAL_NAMES_RU[a.kind] ?? 'Зверь',
          hint: hasVill ? 'ПКМ — охотиться (еда)' : hasUnits ? 'ПКМ — охотиться' : 'ЛКМ — осмотреть',
          tone: 'resource',
        });
      }
      return;
    }

    if (pick.type === 'unit') {
      const u = this.snapshot.units.find((item) => item.id === pick.id);
      if (!u || u.hp <= 0) {
        this.sink.onHoverTargetChanged(null);
        return;
      }
      const def = UNITS[u.kind];
      if (u.team === this.localTeam) {
        this.sink.onHoverTargetChanged({
          icon: '武',
          title: def.name,
          hint: 'ЛКМ — выбрать · 2×ЛКМ — все этого типа',
          tone: 'ally',
        });
      } else if (u.team === NEUTRAL_TEAM_EDOIA || u.team === NEUTRAL_TEAM_QUEST) {
        this.sink.onHoverTargetChanged({
          icon: '武',
          title: def.name,
          hint: hasUnits ? 'ПКМ — подойти' : 'ЛКМ — осмотреть',
          tone: 'neutral',
        });
      } else {
        this.sink.onHoverTargetChanged({
          icon: '武',
          title: def.name,
          hint: hasUnits ? 'ПКМ — атаковать' : 'ЛКМ — осмотреть',
          tone: 'enemy',
        });
      }
      return;
    }

    this.sink.onHoverTargetChanged(null);
  }

  private updateHoverCursorFromPick(pick: PickResult | null): void {
    const playerUnitIds = this.getSelectedPlayerUnitIds();
    if (playerUnitIds.length === 0 || !pick) {
      this.setCursorClass('cursor-default');
      return;
    }

    if (pick.type === 'unit') {
      const u = this.snapshot?.units.find((item) => item.id === pick.id);
      const canAtk =
        u &&
        u.team !== this.localTeam &&
        u.team !== NEUTRAL_TEAM_EDOIA &&
        u.team !== NEUTRAL_TEAM_QUEST &&
        (this.snapshot?.sunmoPeaceTimer ?? 0) <= 0 &&
        (!this.isUnitAirborne(u) || this.filterAirCapableAttackers(playerUnitIds).length > 0);
      this.setCursorClass(canAtk ? 'cursor-attack' : 'cursor-default');
      return;
    }
    if (pick.type === 'building') {
      const b = this.snapshot?.buildings.find((item) => item.id === pick.id);
      if (
        b &&
        b.team !== this.localTeam &&
        b.team !== NEUTRAL_TEAM_EDOIA &&
        b.team !== NEUTRAL_TEAM_QUEST &&
        (this.snapshot?.sunmoPeaceTimer ?? 0) <= 0
      ) {
        this.setCursorClass('cursor-attack');
      } else if (b && b.team === this.localTeam && !b.isConstructed && this.filterVillagers(playerUnitIds).length > 0) {
        this.setCursorClass('cursor-build');
      } else if (
        b &&
        b.team === this.localTeam &&
        b.kind === 'farm' &&
        b.isConstructed &&
        this.filterVillagers(playerUnitIds).length > 0
      ) {
        this.setCursorClass('cursor-gather');
      } else {
        this.setCursorClass('cursor-default');
      }
      return;
    }
    if (pick.type === 'resource') {
      this.setCursorClass(this.filterVillagers(playerUnitIds).length > 0 ? 'cursor-gather' : 'cursor-default');
      return;
    }
    if (pick.type === 'animal') {
      const a = this.snapshot?.animals.find((item) => item.id === pick.id);
      if (a && a.dead && a.foodRemaining > 0) {
        this.setCursorClass(this.filterVillagers(playerUnitIds).length > 0 ? 'cursor-gather' : 'cursor-default');
      } else if (a && (a.isHostile || a.team === 1)) {
        this.setCursorClass('cursor-attack');
      } else {
        this.setCursorClass(this.filterVillagers(playerUnitIds).length > 0 ? 'cursor-gather' : 'cursor-attack');
      }
      return;
    }

    this.setCursorClass('cursor-default');
  }

  private setCursorClass(next: CursorModeClass): void {
    if (this.cursorClass === next) return;
    this.canvas.classList.remove('cursor-default', 'cursor-attack', 'cursor-gather', 'cursor-build', 'cursor-brush');
    this.canvas.classList.add(next);
    this.cursorClass = next;
  }

  private getSelectedPlayerUnitIds(): number[] {
    if (!this.snapshot) return [];
    return this.selectedUnitIds.filter((id) => {
      const u = this.snapshot!.units.find((item) => item.id === id);
      return u && u.team === this.localTeam && u.hp > 0 && u.garrisonedInId === null;
    });
  }

  private filterVillagers(unitIds: number[]): number[] {
    if (!this.snapshot) return [];
    return unitIds.filter((id) => {
      const u = this.snapshot!.units.find((item) => item.id === id);
      return u && u.team === this.localTeam && u.kind === 'villager';
    });
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.enabled) return;
    const activeEl = document.activeElement;
    if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT')) {
      return;
    }

    if (e.code === 'Escape') {
      if (this.armedHeroSkill !== null) {
        this.cancelHeroSkillTargeting();
        this.updateHoverCursor(this.lastMouseClientX, this.lastMouseClientY);
      } else if (this.brushPower !== null) {
        this.cancelBrushCast();
      } else if (this.buildKind !== null) {
        this.cancelBuildPlacement();
      } else if (this.attackMoveMode) {
        this.attackMoveMode = false;
        this.updateHoverCursor(this.lastMouseClientX, this.lastMouseClientY);
      } else {
        this.clearSelection();
      }
      return;
    }

    // Rotate wall or gate preview cleanly with Q (CCW), E (CW), or R while planning placement!
    if (
      (e.code === 'KeyQ' || e.code === 'KeyE' || e.code === 'KeyR') &&
      (this.buildKind === 'wall' || this.buildKind === 'gate') &&
      !this.isDraggingWall
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const step = e.code === 'KeyR' ? Math.PI / 4 : Math.PI / 8; // 22.5° on Q/E (smooth & hits 0/45/90!)
      if (e.code === 'KeyQ') {
        this.wallManualRotation = (this.wallManualRotation + step) % (Math.PI * 2);
      } else if (e.code === 'KeyE') {
        this.wallManualRotation = (this.wallManualRotation - step + Math.PI * 2) % (Math.PI * 2);
      } else {
        this.wallManualRotation = (this.wallManualRotation + step) % (Math.PI * 2);
      }
      this.updateBuildGhostAtCursor();
      return;
    }

    // Attack-Move cursor mode (A)
    if (e.code === 'KeyA' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (this.getSelectedPlayerUnitIds().length > 0 && this.buildKind === null && this.brushPower === null) {
        this.attackMoveMode = true;
        this.setCursorClass('cursor-attack');
      }
      return;
    }

    if (e.code === 'F1') {
      e.preventDefault();
      this.selectAllMilitary();
      return;
    }

    if (e.code === 'Period' || e.key === '.') {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        this.selectAllIdleVillagers();
      } else {
        this.focusIdleVillager();
      }
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      this.focusTownCenter();
      return;
    }

    if (e.code === 'KeyH') {
      e.preventDefault();
      this.focusHero();
      return;
    }

    if (e.code === 'KeyP' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      this.sink.onCastSunmoGift?.();
      return;
    }

    if (e.code === 'Delete' || e.key === 'Delete') {
      e.preventDefault();
      if (this.selectedBuildingId !== null && this.snapshot) {
        const selB = this.snapshot.buildings.find((b) => b.id === this.selectedBuildingId && b.hp > 0);
        if (selB && selB.team === this.localTeam) {
          this.sink.onDemolishBuilding?.(this.selectedBuildingId);
          return;
        }
      }
      this.sink.onCancelOrDelete?.(this.getSelection());
      return;
    }

    // Dota-style Hero Active Skills (1, 2, 3) & Shinobi Invisibility (1) when selected, else Control Groups 1..5
    const groupMatch = /^Digit([1-5])$/.exec(e.code);
    if (groupMatch) {
      const groupNum = Number(groupMatch[1]);
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const playerUnits = this.getSelectedPlayerUnitIds();
        if (playerUnits.length > 0) {
          this.controlGroups.set(groupNum, playerUnits);
        }
      } else {
        // Priority 1: Selected Altar Hero skills & Ultimate on keys 1, 2, 3, 4!
        if (groupNum >= 1 && groupNum <= 4 && this.snapshot && this.selectedUnitIds.length > 0) {
          const selPlayerUnits = this.snapshot.units.filter(
            (u) =>
              this.selectedUnitIds.includes(u.id) &&
              u.team === this.localTeam &&
              u.hp > 0 &&
              u.garrisonedInId === null,
          );
          const hero = selPlayerUnits.find((u) => UNITS[u.kind].isAltarHero);
          if (hero) {
            e.preventDefault();
            const slot = (groupNum - 1) as 0 | 1 | 2 | 3;
            if (this.sink.onRequestArmHeroSkill) {
              this.sink.onRequestArmHeroSkill(hero.id, slot);
            } else {
              this.armHeroSkill(hero.id, hero.kind, slot);
            }
            return;
          }

          // Priority 2: Selected Shinobi / Iga Jonin Shadow Stealth Invisibility on key 1!
          if (groupNum === 1) {
            const shinobiIds = selPlayerUnits
              .filter((u) => u.kind === 'shinobi' || u.kind === 'iga_jonin')
              .map((u) => u.id);
            if (shinobiIds.length > 0) {
              e.preventDefault();
              this.sink.onActivateShinobiStealth?.(shinobiIds);
              return;
            }
          }
        }

        e.preventDefault();
        const now = performance.now();
        const isDoubleTap = this.lastGroupTapKey === groupNum && now - this.lastGroupTapTime < 360;
        this.activateControlGroup(groupNum, isDoubleTap);
        this.lastGroupTapKey = groupNum;
        this.lastGroupTapTime = now;
      }
    }
  }

  public dispose(): void {
    this.canvas.removeEventListener('mousedown', this.onMouseDownBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('mouseup', this.onMouseUpBound);
    this.canvas.removeEventListener('mouseleave', this.onPointerLeaveBound);
    window.removeEventListener('blur', this.onWindowBlurBound);
    this.canvas.removeEventListener('contextmenu', this.onContextMenuBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
  }
}
