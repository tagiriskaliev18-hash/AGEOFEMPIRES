import { BUILDING_LIST, BUILDINGS } from '../data/buildings';
import { AGE_INFO, BRUSH_POWER_LIST, CIVS, CIV_LIST, TEAM_COLORS } from '../data/civs';
import { AGE_TECH_BY_CURRENT_AGE, AGE_TECHS, TECHS } from '../data/techs';
import { UNIT_LIST, UNITS } from '../data/units';
import { HERO_ONIJUTSU_SKILLS } from '../sim/simulation';
import type {
  Age,
  AgeTechId,
  AnimalEntity,
  BonusTarget,
  BrushPowerId,
  BuildingEntity,
  BuildingKind,
  CivId,
  DifficultyLevel,
  FormationKind,
  GameConfig,
  GameMode,
  MapSizePreset,
  MythGuardianKind,
  PlayerState,
  ResourceKind,
  Resources,
  SimSnapshot,
  TeamId,
  TechId,
  UnitEntity,
  UnitKind,
  UnitOrderKind,
  UnitStance,
} from '../data/types';
import type { SoundEngine } from '../audio/SoundEngine';
import {
  MinimapRenderer,
  type MinimapCameraBounds,
  type MinimapFogInput,
  type MinimapMapData,
} from './MinimapRenderer';

export type ToastTone = 'info' | 'gold' | 'danger' | 'spirit';
export type QualityPreset = 'high' | 'medium' | 'low';
export type TimeOfDayPhase = 'dawn' | 'day' | 'sunset' | 'night';

export interface HudCallbacks {
  onStartMatch: (config: GameConfig) => void;
  onOpenSkirmishSetup: () => void;
  onStartTraining: () => void;
  onReturnToMainMenu: () => void;
  onSandboxSetAge: (age: Age) => void;
  onSandboxSetCiv: (civ: CivId) => void;
  onSandboxBuildSelect: (kind: BuildingKind) => void;
  onSandboxSpawnUnit: (kind: UnitKind, team: TeamId) => void;
  onSandboxSpawnYokai?: (kind: MythGuardianKind) => void;
  onSandboxAddResources: () => void;
  onSandboxAddSpirit: () => void;
  onSandboxToggleAi: () => void;
  onSandboxToggleReveal: () => void;
  onSelectBrushPower: (power: BrushPowerId | null) => void;
  onCastBrushPower?: (power: BrushPowerId, x: number, z: number) => void;
  onBuildSelect: (kind: BuildingKind) => void;
  onCancelBuild: () => void;
  onTrainUnit: (buildingId: number, unitKind: UnitKind) => void;
  onResearchTech: (buildingId: number, techId: TechId) => void;
  onAgeUp: (buildingId: number, ageTechId: AgeTechId) => void;
  onCancelQueue: (buildingId: number, index: number) => void;
  onMarketTrade: (action: 'buy' | 'sell', kind: 'wood' | 'food' | 'stone') => void;
  onSetStance: (stance: UnitStance) => void;
  onSetFormation: (formation: FormationKind) => void;
  onUngarrison: (buildingId: number) => void;
  onStopUnits: () => void;
  onAttackMoveMode: () => void;
  onCastHeroSkill?: (heroUnitId: number, slot: 0 | 1 | 2) => void;
  onActivateShinobiStealth?: (unitIds: number[]) => void;
  onSelectIdleVillager: () => void;
  onFocusTownCenter: () => void;
  onResetCamera: () => void;
  onTogglePause: () => void;
  onCycleSpeed: () => void;
  onCycleQuality?: (quality: QualityPreset) => void;
  onCycleTimeOfDay?: () => void;
  onSetTimeOfDay?: (phase: TimeOfDayPhase) => void;
  onToggleDayCycleAuto?: () => void;
  onToggleMute: () => void;
  onMinimapJump: (x: number, z: number) => void;
  onMinimapOrder: (x: number, z: number) => void;
  onSelectUnitById: (id: number) => void;
}

interface CommandSlot {
  key: string;
  title: string;
  desc: string;
  hotkey: string;
  iconPath?: string;
  glyph: string;
  shortLabel: string;
  costs?: Resources;
  spiritCost?: number;
  bannerText?: string;
  popReq?: { current: number; required: number };
  reqText?: string;
  statsText?: string;
  disabled?: boolean;
  locked?: boolean;
  active?: boolean;
  queueCount?: number;
  progress?: number; // 0..1
  onTrigger: () => void;
}

const HOTKEYS = ['Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F', 'Z', 'X', 'C', 'V'] as const;

const BRUSH_SHORT_NAMES: Record<BrushPowerId, string> = {
  bloom: 'Цветение',
  thunder: 'Молния',
  gale: 'Вихрь',
};

const BRUSH_EMOJI: Record<BrushPowerId, string> = {
  bloom: '🌸',
  thunder: '⚡',
  gale: '🌪',
};

const BRUSH_KEY_HINTS: Record<BrushPowerId, { badge: string; tooltip: string; keyCode: string }> = {
  bloom: { badge: '1·B', tooltip: 'B / 1', keyCode: 'KeyB' },
  thunder: { badge: '2·T', tooltip: 'T / 2', keyCode: 'KeyT' },
  gale: { badge: '3·G', tooltip: 'G / 3', keyCode: 'KeyG' },
};

const ECON_BUILDINGS: BuildingKind[] = [
  'house',
  'mill',
  'lumber_camp',
  'mining_camp',
  'farm',
  'market',
  'forge',
  'town_center',
];

const MIL_BUILDINGS: BuildingKind[] = [
  'dojo',
  'archery',
  'stable',
  'watch_tower',
  'wall',
  'castle',
  'shrine',
  'hero_altar',
];

const ORDER_LABELS: Record<UnitOrderKind, string> = {
  idle: 'Без дела',
  move: 'В пути',
  attack_move: 'Атака в движении',
  gather: 'Добыча',
  return_resource: 'Несёт ресурсы',
  build: 'Строительство',
  repair: 'Починка',
  attack_unit: 'В бою',
  attack_building: 'Осада',
  attack_animal: 'Охота',
  garrison: 'В гарнизон',
  patrol: 'Патруль',
};

interface CreatureLoreInfo {
  name: string;
  kanji: string;
  hanko: string;
  subtitle: string;
  badgeColor: string;
  iconPath?: string;
  trait: string;
  rewardText?: string;
  description: string;
}

const CREATURE_LORE: Record<AnimalEntity['kind'], CreatureLoreInfo> = {
  oni: {
    name: 'Они · Багровый Демон',
    kanji: '鬼',
    hanko: '鬼',
    subtitle: 'Мифический ёкай · Страж сокровищ',
    badgeColor: '#b32820',
    iconPath: 'icons/yokai_oni.png',
    trait: 'Сейсмический удар канабо (оглушение) + бросок раскалённого валуна',
    rewardText: '+60 Золота, +25 Духа',
    description:
      'Свирепый рогатый великан в тигровой шкуре. Вблизи каждый 3-й удар дубиной канабо сотрясает землю и оглушает врагов вокруг, а в стрелков на дистанции он швыряет раскалённые магматические валуны.',
  },
  tengu: {
    name: 'Дай-Тэнгу · Горный Ворон',
    kanji: '大天狗',
    hanko: '天',
    subtitle: 'Мифический ёкай · Мастер ветров',
    badgeColor: '#9e1c28',
    iconPath: 'icons/yokai_tengu.png',
    trait: 'Веер из 3 серпов ветра + сокрушительный ураган Ха-Утива',
    rewardText: '+60 Золота, +25 Духа',
    description:
      'Крылатый дух-аскет священных гор в алой маске. Взмахом перьевого веера запускает тройной веер режущих серпов ветра, а каждым 3-м залпом насылает торнадо с перьями, раскидывающее строй.',
  },
  kitsune: {
    name: 'Кюби-но Кицунэ · Девятихвостая',
    kanji: '九尾の狐',
    hanko: '狐',
    subtitle: 'Мифический ёкай · Дух святилища',
    badgeColor: '#c94b2e',
    iconPath: 'icons/yokai_kitsune.png',
    trait: '3 дуговых огня Кицунэби (поджог) + проклятая сфера Офуда',
    rewardText: '+60 Золота, +25 Духа',
    description:
      'Древняя девятихвостая лиса-оборотень. Выпускает по три изогнутых духовных огня Кицунэби, поджигающих врагов, а каждым 3-м залпом швыряет сферу с талисманами Офуда, ослабляющую и сжигающую отряд.',
  },
  kappa: {
    name: 'Каппа · Речной Дух',
    kanji: '河童',
    hanko: '河',
    subtitle: 'Мифический ёкай · Хозяин бродов',
    badgeColor: '#2d7a4c',
    iconPath: 'icons/yokai_kappa.png',
    trait: 'Хватка Каппы (вгрызается, полностью оглушает и лечится) + водяной шар Сара',
    rewardText: '+60 Золота, +25 Духа',
    description:
      'Коварный речной дух с чашей воды «сара» на макушке. На бегу замедляет жертву водяным шаром, а вблизи вгрызается в одного воина на 3.5 сек — полностью оглушая его и восстанавливая своё здоровье, пока союзники не убьют Каппу.',
  },
  amaterasu_wolf: {
    name: 'Аматэрасу · Белая Волчица',
    kanji: '天照',
    hanko: '神',
    subtitle: 'Священный Дух Ками · Покровительница',
    badgeColor: '#d99e26',
    trait: 'Дарит Дух Ками и исцеляет союзников рядом',
    description:
      'Воплощение солнечной богини Аматэрасу с пылающим солнечным диском за спиной. Её присутствие наполняет союзных воинов силой и пробуждает Небесную Кисть.',
  },
  deer: {
    name: 'Священный олень Нары',
    kanji: '鹿',
    hanko: '鹿',
    subtitle: 'Дикая фауна · Источник пищи',
    badgeColor: '#7a623c',
    trait: 'Пугливый зверь',
    description:
      'Грациозный лесной олень, почитаемый вестником духов в древней Японии. Крестьяне могут добыть с него богатый запас провизии для роста деревни.',
  },
  fox: {
    name: 'Лесная лисица Инари',
    kanji: '狐',
    hanko: '狐',
    subtitle: 'Дикая фауна · Источник пищи',
    badgeColor: '#b55628',
    trait: 'Быстрый пугливый зверь',
    description:
      'Рыжая посланница рисового божества Инари, рыскающая среди сакур и холмов. Приближение солдат обращает её в стремительное бегство.',
  },
};

const BONUS_TARGET_LABELS: Record<BonusTarget, string> = {
  infantry: 'пехоты',
  cavalry: 'конницы',
  archer: 'лучников',
  siege: 'осадных',
  villager: 'крестьян',
  hero: 'даймё',
  building: 'зданий',
  monk: 'монахов',
  gunpowder: 'стрелков тэппо',
  ashigaru: 'асигару',
};

const QUALITY_CYCLE: QualityPreset[] = ['high', 'medium', 'low'];
const QUALITY_LABELS: Record<QualityPreset, { short: string; title: string }> = {
  high: { short: 'Выс', title: 'Качество графики: Высокое' },
  medium: { short: 'Сред', title: 'Качество графики: Среднее' },
  low: { short: 'Низ', title: 'Качество графики: Низкое' },
};

const RESOURCE_LABELS: Record<ResourceKind, string> = {
  wood: 'Дерево',
  food: 'Рис',
  gold: 'Золото',
  stone: 'Камень',
};

const SPEED_OPTIONS = [1, 1.5, 2];

const TIME_PHASE_META: Record<
  TimeOfDayPhase,
  { kanji: string; btnLabel: string; bannerTitle: string }
> = {
  dawn: {
    kanji: '暁',
    btnLabel: '暁 Рассв.',
    bannerTitle: '暁 · РАССВЕТ · Восход Империи',
  },
  day: {
    kanji: '昼',
    btnLabel: '昼 День',
    bannerTitle: '昼 · ДЕНЬ · Сияние Солнца',
  },
  sunset: {
    kanji: '夕',
    btnLabel: '夕 Закат',
    bannerTitle: '夕 · ЗАКАТ · Багряное Знамя',
  },
  night: {
    kanji: '夜',
    btnLabel: '夜 Ночь',
    bannerTitle: '夜 · НОЧЬ · Свет Фонарей',
  },
};

export class HudController {
  private callbacks: HudCallbacks;
  private sound?: SoundEngine;
  private minimap: MinimapRenderer;

  // Root overlays & bars
  private loadingScreen = this.reqEl('loading-screen');
  private loadingBarFill = this.reqEl('loading-bar-fill');
  private loadingLabel = this.reqEl('loading-label');
  private mainMenuOverlay = this.reqEl('main-menu-overlay');
  private titleOverlay = this.reqEl('title-overlay');
  private topBar = this.reqEl('top-bar');
  private brushBar = this.reqEl('brush-bar');
  private bottomHud = this.reqEl('bottom-hud');
  private trainingPanel = this.reqEl('training-panel');
  private endgameOverlay = this.reqEl('endgame-overlay');

  // Training sandbox elements
  private trainingCollapseBtn = this.reqEl('training-collapse-btn');
  private trainingCollapseArrow = this.reqEl('training-collapse-arrow');
  private sandboxCivRow = this.reqEl('sandbox-civ-row');
  private sandboxAgesWrap = this.reqEl('sandbox-ages-wrap');
  private sandboxBuildingsGrid = this.reqEl('sandbox-buildings-grid');
  private sandboxUnitsGrid = this.reqEl('sandbox-units-grid');
  private sandboxYokaiGrid = document.getElementById('sandbox-yokai-grid');
  private sandboxTeamToggle = this.reqEl('sandbox-team-toggle');
  private btnSandboxRes = this.reqEl('btn-sandbox-res');
  private btnSandboxSpirit = this.reqEl('btn-sandbox-spirit');
  private btnSandboxAi = this.reqEl('btn-sandbox-ai');
  private btnSandboxReveal = this.reqEl('btn-sandbox-reveal');
  private sandboxTimeRow = this.reqEl('sandbox-time-row');
  private btnSandboxTimeAuto = this.reqEl('btn-sandbox-time-auto');

  // Time-of-day overlay & banner
  private timeComicOverlay = this.reqEl('time-comic-overlay');
  private timeBanner = this.reqEl('time-banner');
  private timeBannerSeal = this.reqEl('time-banner-seal');
  private timeBannerTitle = this.reqEl('time-banner-title');
  private timeBannerFadeTimerId: number | null = null;
  private timeBannerHideTimerId: number | null = null;

  // Top bar elements
  private resWood = this.reqEl('res-wood');
  private resFood = this.reqEl('res-food');
  private resGold = this.reqEl('res-gold');
  private resStone = this.reqEl('res-stone');
  private resPop = this.reqEl('res-pop');
  private resSpirit = this.reqEl('res-spirit');
  private popChip = document.querySelector('.res-pop') as HTMLElement | null;
  private hudAgeBadge = this.reqEl('hud-age-badge');
  private hudAgeKanji = this.reqEl('hud-age-kanji');
  private hudAgeName = this.reqEl('hud-age-name');
  private hudCivName = this.reqEl('hud-civ-name');
  private btnIdleVillager = this.reqEl('btn-idle-villager');
  private idleVillagerCount = this.reqEl('idle-villager-count');
  private hudTimer = this.reqEl('hud-timer');
  private btnTimeOfDay = this.reqEl('btn-time-of-day');
  private btnQuality = this.reqEl('btn-quality');
  private btnSpeed = this.reqEl('btn-speed');
  private btnPause = this.reqEl('btn-pause');
  private btnMute = this.reqEl('btn-mute');
  private btnMainMenu = this.reqEl('btn-main-menu');
  private btnFullscreen = this.reqEl('btn-fullscreen');
  private btnExitGame = this.reqEl('btn-exit-game');

  // Brush bar elements
  private brushBtns = new Map<BrushPowerId, HTMLButtonElement>();
  private brushCdOverlays = new Map<BrushPowerId, HTMLElement>();
  private hoveredBrushPower: BrushPowerId | null = null;
  private activeBrushPower: BrushPowerId | null = null;
  private lastBrushBarSig = '';

  // Toast
  private bannerToast = this.reqEl('banner-toast');
  private bannerToastTitle = this.reqEl('banner-toast-title');
  private bannerToastSubtitle = this.reqEl('banner-toast-subtitle');
  private toastTimerId: number | null = null;

  // Selection left panel
  private selectionEmpty = this.reqEl('selection-empty');
  private selectionSingle = this.reqEl('selection-single');
  private selectionMulti = this.reqEl('selection-multi');
  private selPortraitImg = this.reqEl('sel-portrait-img') as HTMLImageElement;
  private selPortraitFallback = this.reqEl('sel-portrait-fallback');
  private selTeamTag = this.reqEl('sel-team-tag');
  private selHankoStamp = document.getElementById('sel-hanko-stamp');
  private selHpFill = this.reqEl('sel-hp-fill');
  private selHpText = this.reqEl('sel-hp-text');
  private selName = this.reqEl('sel-name');
  private selSub = this.reqEl('sel-sub');
  private selStatsRow = this.reqEl('sel-stats-row');
  private selExtraRow = this.reqEl('sel-extra-row');
  private selQueueWrap = this.reqEl('sel-queue-wrap');
  private selQueueActive = this.reqEl('sel-queue-active');
  private selQueueLabel = this.reqEl('sel-queue-label');
  private selQueueBar = this.reqEl('sel-queue-bar');
  private selQueueList = this.reqEl('sel-queue-list');
  private multiTitle = this.reqEl('multi-title');
  private multiSub = this.reqEl('multi-sub');
  private multiGrid = this.reqEl('multi-grid');

  // Command Grid center panel
  private cmdContextTitle = this.reqEl('cmd-context-title');
  private cmdBuildBanner = this.reqEl('cmd-build-banner');
  private commandGridEl = this.reqEl('command-grid');
  private cmdButtons: HTMLButtonElement[] = [];
  private cmdImgEls: HTMLImageElement[] = [];
  private cmdGlyphWrapEls: HTMLElement[] = [];
  private cmdGlyphIconEls: HTMLElement[] = [];
  private cmdGlyphTextEls: HTMLElement[] = [];
  private cmdSweepEls: HTMLElement[] = [];
  private cmdQueueBadgeEls: HTMLElement[] = [];
  private cmdHotkeyEls: HTMLElement[] = [];
  private lastSweepPcts: number[] = new Array(12).fill(-1);
  private currentSlots: (CommandSlot | null)[] = new Array(12).fill(null);

  // Tooltip
  private tooltipEl = this.reqEl('hud-tooltip');
  private ttTitle = this.reqEl('tt-title');
  private ttHotkey = this.reqEl('tt-hotkey');
  private ttBanner = this.reqEl('tt-banner');
  private ttCosts = this.reqEl('tt-costs');
  private ttPopReq = this.reqEl('tt-pop-req');
  private ttReq = this.reqEl('tt-req');
  private ttDesc = this.reqEl('tt-desc');
  private ttStats = this.reqEl('tt-stats');
  private hoveredSlotIndex: number | null = null;

  // Title setup elements
  private setupPlayerCivsEl = this.reqEl('setup-player-civs');
  private setupCivName = this.reqEl('setup-civ-name');
  private setupCivSub = this.reqEl('setup-civ-sub');
  private setupCivDesc = this.reqEl('setup-civ-desc');
  private setupCivBonuses = this.reqEl('setup-civ-bonuses');
  private cfgAiCiv = this.reqEl('cfg-ai-civ') as HTMLSelectElement;
  private cfgDifficulty = this.reqEl('cfg-difficulty') as HTMLSelectElement;
  private cfgMapSize = this.reqEl('cfg-map-size') as HTMLSelectElement;
  private cfgStartAge = this.reqEl('cfg-start-age') as HTMLSelectElement;
  private cfgStartRes = this.reqEl('cfg-start-res') as HTMLSelectElement;
  private cfgPopLimit = this.reqEl('cfg-pop-limit') as HTMLSelectElement;
  private cfgRevealMap = this.reqEl('cfg-reveal-map') as HTMLInputElement;

  // Endgame modal elements
  private endgameCrest = this.reqEl('endgame-crest');
  private endgameTitle = this.reqEl('endgame-title');
  private endgameSubtitle = this.reqEl('endgame-subtitle');
  private endgameStats = this.reqEl('endgame-stats');

  // Internal state & DOM-diff signatures
  private currentMode: GameMode = 'skirmish';
  private sandboxSpawnTeam: TeamId = 0;
  private sandboxCivBtns = new Map<CivId, HTMLButtonElement>();
  private sandboxAgeBtns = new Map<Age, HTMLButtonElement>();
  private sandboxBuildBtns = new Map<BuildingKind, HTMLButtonElement>();
  private sandboxTimeBtns = new Map<TimeOfDayPhase, HTMLButtonElement>();
  private lastTimePhase: TimeOfDayPhase | null = null;
  private lastComicIntensity = -1;
  private lastTimeAutoCycle: boolean | null = null;
  private lastSandboxSyncSig = '';
  private selectedPlayerCiv: CivId = 'oda';
  private buildPage: 'econ' | 'mil' = 'econ';
  private currentQuality: QualityPreset = 'high';
  private lastAppliedAge: Age | null = null;
  private failedIcons = new Set<string>();
  private lastTopBarSig = '';
  private lastSelectionSig = '';
  private lastSelStatsSig = '';
  private lastCommandGridSig = '';
  private lastCmdHeaderSig = '';
  private lastBuildBannerSig = '';
  private lastTooltipSig = '';
  private lastMultiSignature = '';
  private multiHpFillEls: HTMLElement[] = [];
  private lastQueueSignature = '';
  private lastSnapshot: SimSnapshot | null = null;
  private lastActiveBuildKind: BuildingKind | null = null;
  private lastHudUpdateMs = 0;
  private hudDirty = true;
  private endgameShown = false;

  constructor(callbacks: HudCallbacks, sound?: SoundEngine) {
    this.callbacks = callbacks;
    this.sound = sound;

    const minimapCanvas = this.reqEl('minimap-canvas') as HTMLCanvasElement;
    const minimapWrap = this.reqEl('minimap-wrap');
    this.minimap = new MinimapRenderer(
      minimapCanvas,
      {
        onCameraJump: (x, z) => this.callbacks.onMinimapJump(x, z),
        onMinimapRightClick: (x, z) => {
          this.sound?.playMoveOrder();
          this.callbacks.onMinimapOrder(x, z);
        },
      },
      minimapWrap
    );

    this.initCommandGrid();
    this.initBrushBar();
    this.initTopBarActions();
    this.initMainMenu();
    this.initTrainingPanel();
    this.initTitleScreen();
    this.initEndgameModal();
    this.initHotkeys();
  }

  public setLoadingProgress(pct: number, label: string): void {
    const clamped = Math.max(0, Math.min(100, pct));
    this.loadingBarFill.style.width = `${clamped.toFixed(1)}%`;
    this.loadingLabel.textContent = label;
    this.loadingScreen.hidden = false;
  }

  public hideLoading(): void {
    this.loadingScreen.hidden = true;
  }

  public showMainMenu(): void {
    this.endgameShown = false;
    this.endgameOverlay.hidden = true;
    this.titleOverlay.hidden = true;
    this.topBar.hidden = true;
    this.brushBar.hidden = true;
    this.bottomHud.hidden = true;
    this.trainingPanel.hidden = true;
    this.activeBrushPower = null;
    this.hideTimeBanner();
    document.body.classList.add('is-menu-open');
    this.hideTooltip();
    this.mainMenuOverlay.hidden = false;
  }

  public showTitleScreen(): void {
    this.endgameShown = false;
    this.endgameOverlay.hidden = true;
    this.mainMenuOverlay.hidden = true;
    this.topBar.hidden = true;
    this.brushBar.hidden = true;
    this.bottomHud.hidden = true;
    this.trainingPanel.hidden = true;
    this.activeBrushPower = null;
    this.hideTimeBanner();
    document.body.classList.add('is-menu-open');
    this.hideTooltip();
    this.titleOverlay.hidden = false;
  }

  public hideTitleScreen(mode: GameMode = 'skirmish'): void {
    this.currentMode = mode;
    this.endgameShown = false;
    this.endgameOverlay.hidden = true;
    this.mainMenuOverlay.hidden = true;
    this.titleOverlay.hidden = true;
    document.body.classList.remove('is-menu-open');
    this.topBar.hidden = false;
    this.brushBar.hidden = false;
    this.bottomHud.hidden = false;
    this.trainingPanel.hidden = mode !== 'training';
    this.minimap.invalidateTerrain();
    this.lastTopBarSig = '';
    this.lastBrushBarSig = '';
    this.lastSelectionSig = '';
    this.lastSelStatsSig = '';
    this.lastCommandGridSig = '';
    this.lastTooltipSig = '';
    this.lastSandboxSyncSig = '';
    this.markDirty();
  }

  public showToast(title: string, subtitle: string, tone: ToastTone = 'info'): void {
    this.bannerToastTitle.textContent = title;
    this.bannerToastSubtitle.textContent = subtitle;
    this.bannerToast.classList.remove('tone-info', 'tone-gold', 'tone-danger', 'tone-spirit');
    this.bannerToast.classList.add(`tone-${tone}`);
    this.bannerToast.hidden = false;

    // Tactile Japanese Hanko vermilion seal stamp on major milestones (Era Up, Treasures, Brush)
    const hankoEl = document.getElementById('hanko-stamp-fx');
    const hankoKanji = document.getElementById('hanko-stamp-kanji');
    if (hankoEl && hankoKanji && (tone === 'gold' || tone === 'spirit')) {
      hankoKanji.textContent = tone === 'gold' ? '宝' : '神';
      hankoEl.hidden = true;
      void hankoEl.offsetWidth;
      hankoEl.hidden = false;
      window.setTimeout(() => {
        hankoEl.hidden = true;
      }, 2400);
    }

    if (this.toastTimerId !== null) {
      window.clearTimeout(this.toastTimerId);
    }
    const durationMs = tone === 'spirit' ? 4800 : 4200;
    this.toastTimerId = window.setTimeout(() => {
      this.bannerToast.hidden = true;
      this.toastTimerId = null;
    }, durationMs);
  }

  public updateTimeOfDay(
    phase: TimeOfDayPhase,
    comicIntensity: number,
    autoCycle: boolean,
    announce = false
  ): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(comicIntensity) ? comicIntensity : 0));
    const quantized = Math.round(clamped * 50) / 50;
    const prevPhase = this.lastTimePhase;
    const phaseChanged = phase !== prevPhase;
    const intensityChanged =
      Math.abs(quantized - this.lastComicIntensity) >= 0.02 ||
      ((quantized === 0 || quantized === 1) && quantized !== this.lastComicIntensity);
    const autoChanged = autoCycle !== this.lastTimeAutoCycle;

    if (phaseChanged) {
      this.lastTimePhase = phase;
      this.timeComicOverlay.dataset['phase'] = phase;

      const meta = TIME_PHASE_META[phase];
      this.btnTimeOfDay.dataset['phase'] = phase;
      this.btnTimeOfDay.classList.remove('phase-dawn', 'phase-day', 'phase-sunset', 'phase-night');
      this.btnTimeOfDay.classList.add(`phase-${phase}`);
      this.btnTimeOfDay.textContent = meta.btnLabel;

      this.sandboxTimeBtns.forEach((btn, p) => {
        btn.classList.toggle('is-active', p === phase);
      });
    }

    if (phaseChanged || intensityChanged) {
      this.lastComicIntensity = quantized;
      this.timeComicOverlay.style.setProperty('--comic-intensity', clamped.toFixed(3));
    }

    if (autoChanged) {
      this.lastTimeAutoCycle = autoCycle;
      this.btnSandboxTimeAuto.textContent = autoCycle ? 'Авто: Вкл' : 'Авто: Выкл';
      this.btnSandboxTimeAuto.classList.toggle('is-active', autoCycle);
    }

    const inActiveMatch = !document.body.classList.contains('is-menu-open') && !this.topBar.hidden;
    if (announce || (phaseChanged && prevPhase !== null && inActiveMatch)) {
      this.showTimeBanner(phase);
    }
  }

  private showTimeBanner(phase: TimeOfDayPhase): void {
    if (this.timeBannerFadeTimerId !== null) {
      window.clearTimeout(this.timeBannerFadeTimerId);
      this.timeBannerFadeTimerId = null;
    }
    if (this.timeBannerHideTimerId !== null) {
      window.clearTimeout(this.timeBannerHideTimerId);
      this.timeBannerHideTimerId = null;
    }

    const meta = TIME_PHASE_META[phase];
    this.timeBanner.dataset['phase'] = phase;
    this.timeBannerSeal.textContent = meta.kanji;
    this.timeBannerTitle.textContent = meta.bannerTitle;
    this.timeBanner.classList.remove('is-leaving');
    this.timeBanner.hidden = false;
    void this.timeBanner.offsetWidth;

    this.timeBannerFadeTimerId = window.setTimeout(() => {
      this.timeBanner.classList.add('is-leaving');
      this.timeBannerFadeTimerId = null;
    }, 2250);

    this.timeBannerHideTimerId = window.setTimeout(() => {
      this.timeBanner.hidden = true;
      this.timeBanner.classList.remove('is-leaving');
      this.timeBannerHideTimerId = null;
    }, 2600);
  }

  private hideTimeBanner(): void {
    if (this.timeBannerFadeTimerId !== null) {
      window.clearTimeout(this.timeBannerFadeTimerId);
      this.timeBannerFadeTimerId = null;
    }
    if (this.timeBannerHideTimerId !== null) {
      window.clearTimeout(this.timeBannerHideTimerId);
      this.timeBannerHideTimerId = null;
    }
    this.timeBanner.hidden = true;
    this.timeBanner.classList.remove('is-leaving');
  }

  public triggerAttackPing(x: number, z: number): void {
    this.minimap.triggerAttackPing(x, z);
  }

  public setActiveBrushPower(power: BrushPowerId | null): void {
    if (this.activeBrushPower === power) return;
    this.activeBrushPower = power;
    this.lastBrushBarSig = '';
    this.markDirty();
  }

  public markDirty(): void {
    this.hudDirty = true;
  }

  public setInitialSetupValues(opts: {
    playerCiv?: CivId;
    difficulty?: DifficultyLevel;
    revealMap?: boolean;
    startingAge?: Age;
  }): void {
    if (opts.playerCiv) {
      this.selectSetupCiv(opts.playerCiv);
    }
    if (opts.difficulty) {
      this.cfgDifficulty.value = opts.difficulty;
    }
    if (opts.revealMap !== undefined) {
      this.cfgRevealMap.checked = opts.revealMap;
    }
    if (opts.startingAge) {
      this.cfgStartAge.value = `${opts.startingAge}`;
    }
  }

  public update(
    snapshot: SimSnapshot,
    map: MinimapMapData,
    fog: MinimapFogInput,
    cameraBounds: MinimapCameraBounds,
    activeBuildKind: BuildingKind | null,
    activeBrushPower: BrushPowerId | null = this.activeBrushPower,
    sandboxState?: { aiEnabled: boolean; revealMap: boolean; activeSandboxBuildKind: BuildingKind | null },
    selectedAnimalId: number | null = null
  ): void {
    const buildChanged = activeBuildKind !== this.lastActiveBuildKind;
    const brushChanged = activeBrushPower !== this.activeBrushPower;
    this.lastSnapshot = snapshot;
    this.lastActiveBuildKind = activeBuildKind;
    this.activeBrushPower = activeBrushPower;

    // Minimap handles its own 15 Hz (20 ms on drag) + 4 Hz / fog.version throttling
    this.minimap.render(snapshot, map, fog, cameraBounds);

    if (snapshot.winner !== null && !this.endgameShown) {
      this.showEndgame(snapshot);
    }

    const player = snapshot.players[0];
    if (this.currentMode === 'training' && sandboxState) {
      this.syncTrainingPanelState(
        player.civ,
        player.age,
        sandboxState.activeSandboxBuildKind,
        sandboxState.aiEnabled,
        sandboxState.revealMap
      );
    }

    const now = performance.now();
    if (!this.hudDirty && !buildChanged && !brushChanged && now - this.lastHudUpdateMs < 100) {
      return;
    }
    this.lastHudUpdateMs = now;
    this.hudDirty = false;

    this.updateTopBar(snapshot, player);
    this.updateBrushBar(player);
    this.updateSelectionPanel(snapshot, player, selectedAnimalId);
    this.updateCommandGrid(snapshot, player, activeBuildKind);

    if (this.hoveredSlotIndex !== null) {
      this.refreshTooltipContent(this.hoveredSlotIndex);
    } else if (this.hoveredBrushPower !== null) {
      this.refreshBrushTooltip(this.hoveredBrushPower, player);
    }
  }

  private reqEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) {
      throw new Error(`HudController: required DOM element #${id} not found`);
    }
    return el;
  }

  private assetUrl(iconPath: string): string {
    return `./assets/${iconPath}`;
  }

  private setImgWithFallback(
    img: HTMLImageElement,
    fallbackEl: HTMLElement,
    iconPath: string | undefined,
    glyph: string
  ): void {
    if (!iconPath || this.failedIcons.has(iconPath)) {
      img.hidden = true;
      fallbackEl.hidden = false;
      fallbackEl.textContent = glyph;
      return;
    }

    const targetSrc = this.assetUrl(iconPath);
    if (img.dataset['iconPath'] !== iconPath) {
      img.dataset['iconPath'] = iconPath;
      img.hidden = false;
      fallbackEl.hidden = true;
      img.onerror = () => {
        this.failedIcons.add(iconPath);
        img.hidden = true;
        fallbackEl.hidden = false;
        fallbackEl.textContent = glyph;
      };
      img.onload = () => {
        if (!this.failedIcons.has(iconPath)) {
          img.hidden = false;
          fallbackEl.hidden = true;
        }
      };
      img.src = targetSrc;
    }
  }

  private initBrushBar(): void {
    this.brushBar.innerHTML = '';
    this.brushBtns.clear();
    this.brushCdOverlays.clear();

    for (const power of BRUSH_POWER_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'brush-btn';
      btn.dataset['brush'] = power.id;

      const iconWrap = document.createElement('div');
      iconWrap.className = 'brush-icon-wrap';
      iconWrap.style.borderColor = power.color;

      const img = document.createElement('img');
      img.alt = power.name;
      const fb = document.createElement('span');
      fb.className = 'brush-icon-fallback';
      this.setImgWithFallback(img, fb, power.iconPath, BRUSH_EMOJI[power.id]);
      iconWrap.append(img, fb);

      const meta = document.createElement('div');
      meta.className = 'brush-meta';

      const nameEl = document.createElement('span');
      nameEl.className = 'brush-name';
      nameEl.textContent = `${BRUSH_EMOJI[power.id]} ${BRUSH_SHORT_NAMES[power.id]} ${power.kanji}`;

      const subEl = document.createElement('span');
      subEl.className = 'brush-sub';

      const hotkeyEl = document.createElement('span');
      hotkeyEl.className = 'brush-hotkey-pill';
      hotkeyEl.textContent = `[${power.hotkey}]`;

      const costEl = document.createElement('span');
      costEl.textContent = `${power.spiritCost} 霊`;

      subEl.append(hotkeyEl, costEl);
      meta.append(nameEl, subEl);

      const cdOverlay = document.createElement('div');
      cdOverlay.className = 'brush-cd-overlay';
      cdOverlay.hidden = true;

      btn.append(iconWrap, meta, cdOverlay);

      btn.addEventListener('click', () => {
        this.sound?.unlock();
        this.triggerBrushSelection(power.id);
      });

      btn.addEventListener('mouseenter', () => {
        this.hoveredSlotIndex = null;
        this.hoveredBrushPower = power.id;
        const player = this.lastSnapshot?.players[0];
        if (player) {
          this.showBrushTooltip(btn, power.id, player);
        }
      });

      btn.addEventListener('mouseleave', () => {
        if (this.hoveredBrushPower === power.id) {
          this.hoveredBrushPower = null;
          this.hideTooltip();
        }
      });

      this.brushBar.appendChild(btn);
      this.brushBtns.set(power.id, btn);
      this.brushCdOverlays.set(power.id, cdOverlay);
    }
  }

  private triggerBrushSelection(powerId: BrushPowerId): void {
    const player = this.lastSnapshot?.players[0];
    const power = BRUSH_POWER_LIST.find((p) => p.id === powerId);
    if (!power || !player) return;

    if (this.activeBrushPower === powerId) {
      this.sound?.playUiClick();
      this.callbacks.onSelectBrushPower(null);
      this.markDirty();
      return;
    }

    const cd = player.brushCooldowns?.[powerId] ?? 0;
    const spirit = player.spirit ?? 0;
    const isTraining = this.currentMode === 'training';
    if (cd > 0.05 || (!isTraining && spirit < power.spiritCost)) {
      this.sound?.playError();
      return;
    }

    this.sound?.playBrushSelect();
    this.callbacks.onSelectBrushPower(powerId);
    this.markDirty();
  }

  private updateBrushBar(player: PlayerState): void {
    const spirit = Math.floor(player.spirit ?? 0);
    const isTraining = this.currentMode === 'training';
    const sig = BRUSH_POWER_LIST.map((p) => {
      const cd = Math.ceil(player.brushCooldowns?.[p.id] ?? 0);
      const can = cd <= 0 && (isTraining || spirit >= p.spiritCost);
      return `${p.id}:${cd}:${can}:${this.activeBrushPower === p.id}`;
    }).join('|');

    if (sig === this.lastBrushBarSig) return;
    this.lastBrushBarSig = sig;

    for (const power of BRUSH_POWER_LIST) {
      const btn = this.brushBtns.get(power.id);
      const cdEl = this.brushCdOverlays.get(power.id);
      if (!btn || !cdEl) continue;

      const cd = Math.max(0, player.brushCooldowns?.[power.id] ?? 0);
      const canAfford = isTraining || spirit >= power.spiritCost;
      const isAiming = this.activeBrushPower === power.id;

      btn.classList.toggle('is-aiming', isAiming);
      btn.classList.toggle('is-disabled', !isAiming && (cd > 0.05 || !canAfford));

      if (cd > 0.05) {
        const pct = Math.max(0, Math.min(100, Math.round((cd / power.cooldown) * 100)));
        cdEl.hidden = false;
        cdEl.style.setProperty('--cd-pct', `${pct}%`);
        cdEl.textContent = `${Math.ceil(cd)}с`;
      } else {
        cdEl.hidden = true;
        cdEl.style.removeProperty('--cd-pct');
      }
    }
  }

  private buildBrushSlot(powerId: BrushPowerId, player: PlayerState): CommandSlot {
    const power = BRUSH_POWER_LIST.find((p) => p.id === powerId)!;
    const cd = Math.max(0, player.brushCooldowns?.[powerId] ?? 0);
    const spirit = Math.floor(player.spirit ?? 0);
    const hint = BRUSH_KEY_HINTS[powerId];
    const isTraining = this.currentMode === 'training';
    return {
      key: `brush:${powerId}:${Math.ceil(cd)}:${isTraining || spirit >= power.spiritCost}:${this.activeBrushPower === powerId}`,
      title: `${power.name} (${power.kanji})`,
      desc: power.description,
      hotkey: hint.tooltip,
      spiritCost: power.spiritCost,
      glyph: BRUSH_EMOJI[powerId],
      shortLabel: BRUSH_SHORT_NAMES[powerId],
      reqText:
        cd > 0.05
          ? `Перезарядка: ${Math.ceil(cd)} с`
          : !isTraining && spirit < power.spiritCost
            ? `Недостаточно Духа Ками (${spirit}/${power.spiritCost})`
            : undefined,
      statsText: `Радиус: ${power.radius} м · Перезарядка: ${power.cooldown} с · ЛКМ по карте для применения`,
      disabled: cd > 0.05 || (!isTraining && spirit < power.spiritCost),
      active: this.activeBrushPower === powerId,
      onTrigger: () => this.triggerBrushSelection(powerId),
    };
  }

  private showBrushTooltip(anchor: HTMLElement, powerId: BrushPowerId, player: PlayerState): void {
    const slot = this.buildBrushSlot(powerId, player);
    this.lastTooltipSig = '';
    this.fillTooltip(slot);
    this.tooltipEl.hidden = false;
    this.positionTooltipAboveHud(anchor);
  }

  private refreshBrushTooltip(powerId: BrushPowerId, player: PlayerState): void {
    const anchor = this.brushBtns.get(powerId);
    if (!anchor) {
      this.hideTooltip();
      return;
    }
    const slot = this.buildBrushSlot(powerId, player);
    const changed = this.fillTooltip(slot);
    if (changed && !this.tooltipEl.hidden) {
      this.positionTooltipAboveHud(anchor);
    }
  }

  private initTopBarActions(): void {
    this.btnIdleVillager.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.markDirty();
      this.callbacks.onSelectIdleVillager();
    });

    this.reqEl('btn-focus-tc').addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.markDirty();
      this.callbacks.onFocusTownCenter();
    });

    this.reqEl('btn-reset-cam').addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.callbacks.onResetCamera();
    });

    this.btnPause.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.markDirty();
      this.callbacks.onTogglePause();
    });

    this.btnTimeOfDay.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.markDirty();
      this.callbacks.onCycleTimeOfDay?.();
    });

    this.btnQuality.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      const idx = QUALITY_CYCLE.indexOf(this.currentQuality);
      const next = QUALITY_CYCLE[(idx + 1) % QUALITY_CYCLE.length] ?? 'high';
      this.currentQuality = next;
      const meta = QUALITY_LABELS[next];
      this.btnQuality.textContent = meta.short;
      this.btnQuality.title = meta.title;
      this.btnQuality.classList.toggle('is-active', next !== 'high');
      this.markDirty();
      this.callbacks.onCycleQuality?.(next);
    });

    this.btnSpeed.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.markDirty();
      this.callbacks.onCycleSpeed();
    });

    this.btnMute.addEventListener('click', () => {
      this.sound?.unlock();
      this.callbacks.onToggleMute();
      if (this.sound) {
        this.btnMute.textContent = this.sound.isMuted() ? '🔇' : '🔊';
        this.btnMute.classList.toggle('is-active', this.sound.isMuted());
      }
      this.markDirty();
    });

    const syncFullscreenState = (): void => {
      this.btnFullscreen.classList.toggle('is-active', Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFullscreenState);
    syncFullscreenState();

    this.btnMainMenu.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.callbacks.onReturnToMainMenu();
    });

    this.btnFullscreen.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.toggleFullscreen();
    });

    this.btnExitGame.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.exitApp();
    });
  }

  private toggleFullscreen(): void {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void document.documentElement.requestFullscreen().catch(() => {});
    }
  }

  private exitApp(): void {
    const closeWindow = (): void => {
      window.close();
    };
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {}).finally(closeWindow);
    } else {
      closeWindow();
    }
  }

  private initMainMenu(): void {
    this.reqEl('btn-menu-play').addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.callbacks.onOpenSkirmishSetup();
    });

    this.reqEl('btn-menu-training').addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      if (!document.fullscreenElement && window.outerHeight < screen.height - 20) {
        void document.documentElement.requestFullscreen().catch(() => {});
      }
      this.callbacks.onStartTraining();
    });

    this.reqEl('btn-menu-fullscreen').addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.toggleFullscreen();
    });

    this.reqEl('btn-menu-exit').addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.exitApp();
    });
  }

  private initTrainingPanel(): void {
    this.trainingCollapseBtn.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      const collapsed = this.trainingPanel.classList.toggle('is-collapsed');
      this.trainingCollapseArrow.textContent = collapsed ? '▸' : '▾';
    });

    // 1. Japanese Clan pills
    this.sandboxCivRow.innerHTML = '';
    this.sandboxCivBtns.clear();
    for (const civ of CIV_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sandbox-civ-pill';
      const shortName = civ.name.replace('Клан ', '');
      btn.textContent = `${shortName} ${civ.kanji}`;
      btn.title = `Переключить клан: ${civ.name} (${civ.kanji})`;
      btn.addEventListener('click', () => {
        this.sound?.unlock();
        this.sound?.playUiClick();
        this.callbacks.onSandboxSetCiv(civ.id);
        this.markDirty();
      });
      this.sandboxCivRow.appendChild(btn);
      this.sandboxCivBtns.set(civ.id, btn);
    }

    // 2. Ages 1..4 (Яёй, Хэйан, Камакура, Сэнгоку)
    this.sandboxAgesWrap.innerHTML = '';
    this.sandboxAgeBtns.clear();
    const ages: Age[] = [1, 2, 3, 4];
    for (const age of ages) {
      const info = AGE_INFO[age];
      const shortEra = info.name.replace('Эпоха ', '');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sandbox-age-btn';
      btn.textContent = `${info.roman} ${shortEra}`;
      btn.title = `${info.kanji} · ${info.roman} ${info.name}`;
      btn.addEventListener('click', () => {
        this.sound?.unlock();
        this.sound?.playUiClick();
        this.callbacks.onSandboxSetAge(age);
        this.markDirty();
      });
      this.sandboxAgesWrap.appendChild(btn);
      this.sandboxAgeBtns.set(age, btn);
    }

    // 3. All 15 Japanese Buildings (5-column icon grid with clear functional icons & micro-labels)
    const SHORT_BLDG_LABELS: Record<BuildingKind, string> = {
      town_center: 'Усадьба',
      house: 'Дом +5',
      mill: 'Амбар',
      lumber_camp: 'Лес',
      mining_camp: 'Руда',
      farm: 'Рис',
      dojo: 'Додзё',
      archery: 'Луки',
      stable: 'Кони',
      forge: 'Кузня',
      shrine: 'Храм',
      market: 'Рынок',
      watch_tower: 'Башня',
      wall: 'Стена',
      castle: 'Замок',
      hero_altar: 'Алтарь',
    };
    this.sandboxBuildingsGrid.innerHTML = '';
    this.sandboxBuildBtns.clear();
    for (const bStats of BUILDING_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sandbox-icon-btn';
      btn.title = `${bStats.name} (${AGE_INFO[bStats.ageReq].roman}) — ${bStats.description}`;

      const img = document.createElement('img');
      img.alt = bStats.name;
      const fb = document.createElement('span');
      fb.className = 'sandbox-icon-fallback';
      this.setImgWithFallback(img, fb, bStats.iconPath, bStats.name.slice(0, 2));
      const lbl = document.createElement('span');
      lbl.className = 'sandbox-icon-label';
      lbl.textContent = SHORT_BLDG_LABELS[bStats.kind] ?? bStats.name;
      btn.append(img, fb, lbl);

      btn.addEventListener('click', () => {
        this.sound?.unlock();
        this.sound?.playUiClick();
        this.callbacks.onSandboxBuildSelect(bStats.kind);
        this.markDirty();
      });

      this.sandboxBuildingsGrid.appendChild(btn);
      this.sandboxBuildBtns.set(bStats.kind, btn);
    }

    // 4. All 10 Japanese Units (5-column hand-drawn sketch portrait grid + team toggle)
    const SHORT_UNIT_LABELS: Record<UnitKind, string> = {
      villager: 'Рабочий',
      ashigaru: 'Асигару',
      samurai: 'Самурай',
      yumi: 'Юми',
      cavalry: 'Конница',
      shinobi: 'Синоби',
      sohei: 'Сохэй',
      teppo: 'Тэппо',
      daimyo: 'Даймё',
      ozutsu: 'Одзуцу',
      oda_tanegashima: 'Ода·Залп',
      takeda_akazonae: 'Акадзонаэ',
      tokugawa_hatamoto: 'Хатамото',
      iga_jonin: 'Дзёнин',
      uesugi_yamabushi: 'Ямабуси',
      hero_onijutsu: 'Онидзюцу',
      terracotta_warrior: 'Терракота',
    };
    const teamBtns = this.sandboxTeamToggle.querySelectorAll<HTMLButtonElement>('.sandbox-team-btn');
    teamBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound?.unlock();
        this.sound?.playUiClick();
        const t = Number(btn.dataset['team']) === 1 ? 1 : 0;
        this.sandboxSpawnTeam = t;
        teamBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      });
    });

    this.sandboxUnitsGrid.innerHTML = '';
    for (const uStats of UNIT_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sandbox-icon-btn';
      btn.title = `${uStats.name} (${AGE_INFO[uStats.ageReq].roman}) — ${uStats.description}`;

      const img = document.createElement('img');
      img.alt = uStats.name;
      const fb = document.createElement('span');
      fb.className = 'sandbox-icon-fallback';
      this.setImgWithFallback(img, fb, uStats.iconPath, uStats.name.slice(0, 2));
      const lbl = document.createElement('span');
      lbl.className = 'sandbox-icon-label';
      lbl.textContent = SHORT_UNIT_LABELS[uStats.kind] ?? uStats.name;
      btn.append(img, fb, lbl);

      btn.addEventListener('click', () => {
        this.sound?.unlock();
        this.sound?.playUiClick();
        this.callbacks.onSandboxSpawnUnit(uStats.kind, this.sandboxSpawnTeam);
        this.markDirty();
      });

      this.sandboxUnitsGrid.appendChild(btn);
    }

    // 4b. All 4 Mythological Yokai Guardians (Oni, Tengu, Kitsune, Kappa)
    if (this.sandboxYokaiGrid) {
      this.sandboxYokaiGrid.innerHTML = '';
      const yokaiKinds: ReadonlyArray<{ kind: MythGuardianKind; label: string }> = [
        { kind: 'oni', label: 'Они' },
        { kind: 'tengu', label: 'Тэнгу' },
        { kind: 'kitsune', label: 'Кицунэ' },
        { kind: 'kappa', label: 'Каппа' },
      ];
      for (const y of yokaiKinds) {
        const lore = CREATURE_LORE[y.kind];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sandbox-icon-btn';
        btn.title = `${lore.name} (${lore.kanji}) — ${lore.description}`;

        const img = document.createElement('img');
        img.alt = lore.name;
        const fb = document.createElement('span');
        fb.className = 'sandbox-icon-fallback';
        this.setImgWithFallback(img, fb, lore.iconPath, lore.hanko);
        const lbl = document.createElement('span');
        lbl.className = 'sandbox-icon-label';
        lbl.textContent = y.label;
        btn.append(img, fb, lbl);

        btn.addEventListener('click', () => {
          this.sound?.unlock();
          this.sound?.playUiClick();
          this.callbacks.onSandboxSpawnYokai?.(y.kind);
          this.markDirty();
        });
        this.sandboxYokaiGrid.appendChild(btn);
      }
    }

    // 5. Quick Actions (+5000 res, +Spirit, AI toggle, Fog toggle)
    this.btnSandboxRes.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.callbacks.onSandboxAddResources();
      this.markDirty();
    });

    this.btnSandboxSpirit.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playBrushSelect();
      this.callbacks.onSandboxAddSpirit();
      this.markDirty();
    });

    this.btnSandboxAi.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.callbacks.onSandboxToggleAi();
      this.markDirty();
    });

    this.btnSandboxReveal.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.callbacks.onSandboxToggleReveal();
      this.markDirty();
    });

    // 6. Time of Day controls (4 phase buttons + Auto-cycle toggle)
    this.sandboxTimeBtns.clear();
    const timeBtns = this.sandboxTimeRow.querySelectorAll<HTMLButtonElement>('.sandbox-time-btn');
    timeBtns.forEach((btn) => {
      const rawPhase = btn.dataset['phase'];
      if (
        rawPhase !== 'dawn' &&
        rawPhase !== 'day' &&
        rawPhase !== 'sunset' &&
        rawPhase !== 'night'
      ) {
        return;
      }
      const phase: TimeOfDayPhase = rawPhase;
      this.sandboxTimeBtns.set(phase, btn);
      btn.addEventListener('click', () => {
        this.sound?.unlock();
        this.sound?.playUiClick();
        this.callbacks.onSetTimeOfDay?.(phase);
        this.markDirty();
      });
    });

    this.btnSandboxTimeAuto.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.callbacks.onToggleDayCycleAuto?.();
      this.markDirty();
    });
  }

  private syncTrainingPanelState(
    playerCiv: CivId,
    playerAge: Age,
    activeBuildKind: BuildingKind | null,
    aiEnabled: boolean,
    revealMap: boolean
  ): void {
    const sig = `${playerCiv}|${playerAge}|${activeBuildKind ?? ''}|${aiEnabled}|${revealMap}`;
    if (sig === this.lastSandboxSyncSig) return;
    this.lastSandboxSyncSig = sig;

    this.sandboxCivBtns.forEach((btn, civ) => {
      btn.classList.toggle('is-active', civ === playerCiv);
    });

    this.sandboxAgeBtns.forEach((btn, age) => {
      btn.classList.toggle('is-active', age === playerAge);
    });

    this.sandboxBuildBtns.forEach((btn, kind) => {
      btn.classList.toggle('is-active', kind === activeBuildKind);
    });

    this.btnSandboxAi.textContent = aiEnabled ? 'ИИ: Вкл' : 'ИИ: Выкл';
    this.btnSandboxAi.classList.toggle('is-active', aiEnabled);

    this.btnSandboxReveal.textContent = revealMap ? 'Туман: Откр' : 'Туман: Скрыт';
    this.btnSandboxReveal.classList.toggle('is-active', revealMap);
  }

  private initTitleScreen(): void {
    this.setupPlayerCivsEl.innerHTML = '';
    this.cfgAiCiv.innerHTML = '';

    for (const civ of CIV_LIST) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'civ-card';
      card.dataset['civ'] = civ.id;
      card.style.setProperty('--civ-accent', civ.accentColor);

      const watermark = document.createElement('span');
      watermark.className = 'civ-card-watermark';
      watermark.setAttribute('aria-hidden', 'true');
      watermark.textContent = civ.kanji;

      const kanjiBadge = document.createElement('span');
      kanjiBadge.className = 'civ-card-kanji';
      kanjiBadge.textContent = civ.kanji;

      const emblem = document.createElement('div');
      emblem.className = 'civ-card-emblem';
      emblem.style.borderColor = civ.accentColor;
      const img = document.createElement('img');
      img.alt = civ.name;
      const fb = document.createElement('span');
      this.setImgWithFallback(img, fb, civ.bannerIcon, civ.kanji.slice(0, 1));
      emblem.append(img, fb);

      const name = document.createElement('div');
      name.className = 'civ-card-name';
      name.textContent = civ.name;

      const tag = document.createElement('div');
      tag.className = 'civ-card-tag';
      tag.textContent = civ.uniqueStrength;

      card.append(watermark, kanjiBadge, emblem, name, tag);
      card.addEventListener('click', () => {
        this.sound?.unlock();
        this.sound?.playUiClick();
        this.selectSetupCiv(civ.id);
      });
      this.setupPlayerCivsEl.appendChild(card);

      const opt = document.createElement('option');
      opt.value = civ.id;
      opt.textContent = `${civ.name} (${civ.kanji})`;
      this.cfgAiCiv.appendChild(opt);
    }

    this.cfgAiCiv.value = 'takeda';
    this.selectSetupCiv('oda');

    this.reqEl('btn-setup-back').addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.callbacks.onReturnToMainMenu();
    });

    this.reqEl('btn-start-skirmish').addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      if (!document.fullscreenElement && window.outerHeight < screen.height - 20) {
        void document.documentElement.requestFullscreen().catch(() => {});
      }
      const config = this.readSetupConfig();
      this.hideTitleScreen('skirmish');
      this.callbacks.onStartMatch(config);
    });
  }

  private selectSetupCiv(civId: CivId): void {
    this.selectedPlayerCiv = civId;
    const cards = this.setupPlayerCivsEl.querySelectorAll<HTMLButtonElement>('.civ-card');
    cards.forEach((c) => {
      c.classList.toggle('is-selected', c.dataset['civ'] === civId);
    });

    const civ = CIVS[civId];
    this.setupCivName.textContent = `${civ.name} · ${civ.kanji}`;
    this.setupCivSub.textContent = civ.subtitle;
    this.setupCivDesc.textContent = civ.description;
    this.setupCivBonuses.innerHTML = '';
    for (const bonus of civ.bonuses) {
      const li = document.createElement('li');
      li.textContent = bonus;
      this.setupCivBonuses.appendChild(li);
    }
  }

  private readSetupConfig(): GameConfig {
    const resPreset = this.cfgStartRes.value;
    let startingResources: Resources = { wood: 200, food: 200, gold: 100, stone: 200 };
    if (resPreset === 'medium') {
      startingResources = { wood: 500, food: 500, gold: 300, stone: 300 };
    } else if (resPreset === 'high') {
      startingResources = { wood: 1000, food: 1000, gold: 800, stone: 600 };
    }

    const rawAge = Number(this.cfgStartAge.value);
    const startingAge = (rawAge >= 1 && rawAge <= 4 ? Math.floor(rawAge) : 1) as Age;

    return {
      mode: 'skirmish',
      playerCiv: this.selectedPlayerCiv,
      aiCiv: (this.cfgAiCiv.value as CivId) || 'takeda',
      mapSize: (this.cfgMapSize.value as MapSizePreset) || 'medium',
      difficulty: (this.cfgDifficulty.value as DifficultyLevel) || 'normal',
      startingAge,
      startingResources,
      populationLimit: Math.max(50, Math.min(200, Number(this.cfgPopLimit.value) || 125)),
      seed: Math.floor(Math.random() * 900000) + 100000,
      revealMap: this.cfgRevealMap.checked,
    };
  }

  private initEndgameModal(): void {
    this.reqEl('btn-endgame-menu').addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.callbacks.onOpenSkirmishSetup();
    });

    this.reqEl('btn-endgame-mainmenu').addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.callbacks.onReturnToMainMenu();
    });
  }

  private showEndgame(snapshot: SimSnapshot): void {
    this.endgameShown = true;
    const isVictory = snapshot.winner === 0;
    const card = this.endgameOverlay.querySelector('.endgame-card');
    if (card) {
      card.classList.toggle('is-defeat', !isVictory);
    }

    const player = snapshot.players[0];
    const ai = snapshot.players[1];

    this.endgameCrest.textContent = isVictory ? '☀' : '🌑';
    this.endgameTitle.textContent = isVictory ? 'ПОБЕДА · 勝利' : 'ПОРАЖЕНИЕ · 敗北';
    this.endgameSubtitle.textContent = isVictory
      ? `${CIVS[player.civ].name} (${CIVS[player.civ].kanji}) объединил земли под знаменем восходящего солнца, одолев ${CIVS[ai.civ].name}!`
      : `Владения ${CIVS[player.civ].name} пали под натиском ${CIVS[ai.civ].name}.`;

    const g = player.stats.resourcesGathered;
    const totalRes = Math.floor(g.wood + g.food + g.gold + g.stone);
    const rows: Array<[string, string]> = [
      ['Время битвы', this.formatTime(snapshot.elapsedSeconds)],
      ['Достигнутая эпоха', `${AGE_INFO[player.age].kanji} · ${AGE_INFO[player.age].name}`],
      ['Обучено воинов и крестьян', `${player.stats.unitsTrained}`],
      ['Повержено врагов', `${player.stats.enemiesKilled}`],
      ['Потери своих отрядов', `${player.stats.unitsLost}`],
      ['Возведено построек', `${player.stats.buildingsBuilt}`],
      ['Разрушено вражеских зданий', `${player.stats.buildingsRazed}`],
      ['Добыто ресурсов', `${totalRes}`],
    ];

    this.endgameStats.innerHTML = '';
    for (const [label, value] of rows) {
      const box = document.createElement('div');
      box.className = 'endgame-stat-box';
      const lbl = document.createElement('span');
      lbl.textContent = label;
      const val = document.createElement('strong');
      val.textContent = value;
      box.append(lbl, val);
      this.endgameStats.appendChild(box);
    }

    this.endgameOverlay.hidden = false;
    this.hideTooltip();
  }

  private initCommandGrid(): void {
    this.commandGridEl.innerHTML = '';
    this.cmdButtons = [];
    this.cmdImgEls = [];
    this.cmdGlyphWrapEls = [];
    this.cmdGlyphIconEls = [];
    this.cmdGlyphTextEls = [];
    this.cmdSweepEls = [];
    this.cmdQueueBadgeEls = [];
    this.cmdHotkeyEls = [];
    this.lastSweepPcts = new Array(12).fill(-1);

    for (let i = 0; i < 12; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmd-btn cmd-empty';

      const img = document.createElement('img');
      img.className = 'cmd-btn-img';
      img.hidden = true;
      img.alt = '';

      const glyphWrap = document.createElement('div');
      glyphWrap.className = 'cmd-btn-glyph';
      glyphWrap.hidden = true;
      const glyphIcon = document.createElement('span');
      glyphIcon.className = 'cmd-glyph-icon';
      const glyphText = document.createElement('span');
      glyphText.className = 'cmd-glyph-text';
      glyphWrap.append(glyphIcon, glyphText);

      const sweep = document.createElement('div');
      sweep.className = 'cmd-progress-sweep';

      const qBadge = document.createElement('span');
      qBadge.className = 'cmd-queue-count';
      qBadge.hidden = true;

      const hotkey = document.createElement('span');
      hotkey.className = 'cmd-hotkey';
      hotkey.textContent = HOTKEYS[i] ?? '';

      btn.append(img, glyphWrap, sweep, qBadge, hotkey);

      btn.addEventListener('click', () => {
        this.sound?.unlock();
        const slot = this.currentSlots[i];
        if (!slot) return;
        if (slot.disabled || slot.locked) {
          this.sound?.playError();
          return;
        }
        this.sound?.playUiClick();
        slot.onTrigger();
        this.markDirty();
      });

      btn.addEventListener('mouseenter', () => {
        const slot = this.currentSlots[i];
        if (!slot) return;
        this.hoveredBrushPower = null;
        this.hoveredSlotIndex = i;
        this.showTooltipForSlot(btn, slot);
      });

      btn.addEventListener('mouseleave', () => {
        if (this.hoveredSlotIndex === i) {
          this.hoveredSlotIndex = null;
          this.hideTooltip();
        }
      });

      this.commandGridEl.appendChild(btn);
      this.cmdButtons.push(btn);
      this.cmdImgEls.push(img);
      this.cmdGlyphWrapEls.push(glyphWrap);
      this.cmdGlyphIconEls.push(glyphIcon);
      this.cmdGlyphTextEls.push(glyphText);
      this.cmdSweepEls.push(sweep);
      this.cmdQueueBadgeEls.push(qBadge);
      this.cmdHotkeyEls.push(hotkey);
    }
  }

  private initHotkeys(): void {
    window.addEventListener('keydown', (e) => {
      if (
        !this.mainMenuOverlay.hidden ||
        !this.titleOverlay.hidden ||
        !this.loadingScreen.hidden ||
        !this.endgameOverlay.hidden
      ) {
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === 'INPUT' || active.tagName === 'SELECT' || active.tagName === 'TEXTAREA')
      ) {
        return;
      }

      if (e.key === 'Escape') {
        if (this.activeBrushPower !== null) {
          e.preventDefault();
          this.sound?.playUiClick();
          this.callbacks.onSelectBrushPower(null);
          this.markDirty();
          return;
        }
        if (this.lastActiveBuildKind !== null) {
          e.preventDefault();
          this.sound?.playUiClick();
          this.callbacks.onCancelBuild();
          this.markDirty();
          return;
        }
      }

      // Celestial Brush Power Hotkeys: B (Bloom), T (Thunder), G (Gale)
      for (const p of BRUSH_POWER_LIST) {
        if (e.code === BRUSH_KEY_HINTS[p.id].keyCode) {
          e.preventDefault();
          this.sound?.unlock();
          this.triggerBrushSelection(p.id);
          return;
        }
      }

      // Cycle Day-Night Phase Hotkey: N
      if (e.code === 'KeyN') {
        e.preventDefault();
        this.sound?.unlock();
        this.sound?.playUiClick();
        this.callbacks.onCycleTimeOfDay?.();
        return;
      }

      const upper = e.key.toUpperCase();
      const idx = HOTKEYS.indexOf(upper as (typeof HOTKEYS)[number]);
      if (idx === -1) return;

      const slot = this.currentSlots[idx];
      if (!slot) return;

      e.preventDefault();
      this.sound?.unlock();
      if (slot.disabled || slot.locked) {
        this.sound?.playError();
        return;
      }
      this.sound?.playUiClick();
      slot.onTrigger();
      this.markDirty();
    });
  }

  private updateTopBar(snapshot: SimSnapshot, player: PlayerState): void {
    const wood = Math.floor(player.resources.wood);
    const food = Math.floor(player.resources.food);
    const gold = Math.floor(player.resources.gold);
    const stone = Math.floor(player.resources.stone);
    const pop = player.population;
    const popCap = player.popCap;
    const spirit = Math.floor(player.spirit ?? 0);
    const maxSpirit = Math.floor(player.maxSpirit ?? 120);
    const timeStr = this.formatTime(snapshot.elapsedSeconds);
    const speedVal = SPEED_OPTIONS.includes(snapshot.gameSpeed)
      ? snapshot.gameSpeed
      : Math.round(snapshot.gameSpeed * 10) / 10;
    const muted = this.sound ? this.sound.isMuted() : false;

    let idleCount = 0;
    for (let i = 0; i < snapshot.units.length; i++) {
      const u = snapshot.units[i];
      if (
        u &&
        u.team === 0 &&
        u.hp > 0 &&
        u.kind === 'villager' &&
        u.order.kind === 'idle' &&
        u.garrisonedInId === null
      ) {
        idleCount++;
      }
    }

    const sig = `${wood}|${food}|${gold}|${stone}|${pop}/${popCap}|${spirit}/${maxSpirit}|${player.age}|${player.civ}|${idleCount}|${timeStr}|${speedVal}|${snapshot.paused}|${muted}|${this.currentQuality}`;
    if (sig === this.lastTopBarSig) return;
    this.lastTopBarSig = sig;

    this.resWood.textContent = `${wood}`;
    this.resFood.textContent = `${food}`;
    this.resGold.textContent = `${gold}`;
    this.resStone.textContent = `${stone}`;
    this.resPop.textContent = `${pop}/${popCap}`;
    this.resSpirit.textContent = `${spirit}/${maxSpirit}`;
    if (this.popChip) {
      this.popChip.classList.toggle('pop-capped', pop >= popCap);
    }

    const ageInfo = AGE_INFO[player.age];
    this.hudAgeKanji.textContent = ageInfo.kanji;
    this.hudAgeName.textContent = `${ageInfo.roman} ${ageInfo.name}`;
    const civDef = CIVS[player.civ];
    this.hudCivName.textContent = `${civDef.name.replace('Клан ', '')} ${civDef.kanji}`;

    if (this.lastAppliedAge !== player.age) {
      this.lastAppliedAge = player.age;
      for (const a of [1, 2, 3, 4] as const) {
        const cls = `era-age-${a}`;
        this.topBar.classList.toggle(cls, a === player.age);
        this.hudAgeBadge.classList.toggle(cls, a === player.age);
      }
      const cartoucheEra = document.getElementById('cartouche-era-kanji');
      if (cartoucheEra) {
        cartoucheEra.textContent = `${ageInfo.kanji}時代`;
      }
    }

    this.idleVillagerCount.textContent = `${idleCount}`;
    this.btnIdleVillager.classList.toggle('has-idle', idleCount > 0);
    this.hudTimer.textContent = timeStr;
    this.btnSpeed.textContent = `${speedVal}×`;
    this.btnPause.textContent = snapshot.paused ? '▶' : '⏸';
    this.btnPause.classList.toggle('is-active', snapshot.paused);

    if (this.sound) {
      this.btnMute.textContent = muted ? '🔇' : '🔊';
      this.btnMute.classList.toggle('is-active', muted);
    }
  }

  private updateSelectionPanel(
    snapshot: SimSnapshot,
    player: PlayerState,
    selectedAnimalId: number | null = null
  ): void {
    const selectedUnits = snapshot.units.filter((u) => u.selected && u.hp > 0);
    const selectedBuildings = snapshot.buildings.filter((b) => b.selected && b.hp > 0);
    const totalCount = selectedUnits.length + selectedBuildings.length;

    if (totalCount === 0) {
      const selectedAnimal =
        selectedAnimalId !== null
          ? (snapshot.animals.find((a) => a.id === selectedAnimalId) ?? null)
          : null;
      if (selectedAnimal) {
        const sig = `a:${selectedAnimal.id}:${Math.ceil(selectedAnimal.hp)}/${Math.ceil(selectedAnimal.maxHp)}:${selectedAnimal.animState}:${selectedAnimal.dead ? 1 : 0}:${Math.floor(selectedAnimal.foodRemaining)}`;
        if (sig === this.lastSelectionSig) return;
        this.lastSelectionSig = sig;
        this.selectionEmpty.hidden = true;
        this.selectionSingle.hidden = false;
        this.selectionMulti.hidden = true;
        this.renderSingleAnimal(selectedAnimal, snapshot);
        return;
      }

      if (this.lastSelectionSig === 'empty') return;
      this.lastSelectionSig = 'empty';
      this.selectionEmpty.hidden = false;
      this.selectionSingle.hidden = true;
      this.selectionMulti.hidden = true;
      return;
    }

    const techSig = player.researchedTechs.join(',');

    if (totalCount === 1 && selectedUnits.length === 1 && selectedUnits[0]) {
      const u = selectedUnits[0];
      const buffFlag = (u.buffTimer ?? 0) > 0 ? 1 : 0;
      const statusSig = `${Math.ceil(u.stealthTimer ?? 0)}:${Math.ceil(u.burnTimer ?? 0)}:${Math.ceil(u.stunTimer ?? 0)}:${Math.ceil(u.slowTimer ?? 0)}:${Math.ceil(u.summonTimer ?? 0)}:${u.grappledByAnimalId ?? 0}:${Math.floor(u.heroMana ?? 0)}:${Math.floor(u.heroXp ?? 0)}:${u.heroLevel ?? 0}`;
      const sig = `u:${u.id}:${Math.ceil(u.hp)}/${Math.ceil(u.maxHp)}:${u.order.kind}:${u.carryKind ?? ''}:${Math.floor(u.carryAmount)}:${buffFlag}:${statusSig}:${player.age}:${techSig}`;
      if (sig === this.lastSelectionSig) return;
      this.lastSelectionSig = sig;
      this.selectionEmpty.hidden = true;
      this.selectionSingle.hidden = false;
      this.selectionMulti.hidden = true;
      this.renderSingleUnit(u, player, techSig);
      return;
    }

    if (totalCount === 1 && selectedBuildings.length === 1 && selectedBuildings[0]) {
      const b = selectedBuildings[0];
      const q0 = b.queue[0];
      const qPct = q0 && q0.totalTime > 0 ? Math.floor((q0.progress / q0.totalTime) * 100) : 0;
      const qSig = `${b.queue.map((q) => `${q.kind}:${q.id}`).join(',')}:${qPct}`;
      const sig = `b:${b.id}:${Math.ceil(b.hp)}/${Math.ceil(b.maxHp)}:${b.isConstructed}:${Math.floor(b.buildProgress * 100)}:${b.garrisonedUnitIds.length}:${b.foodRemaining !== undefined ? Math.ceil(b.foodRemaining) : ''}:${player.age}:${techSig}:${qSig}`;
      if (sig === this.lastSelectionSig) return;
      this.lastSelectionSig = sig;
      this.selectionEmpty.hidden = true;
      this.selectionSingle.hidden = false;
      this.selectionMulti.hidden = true;
      this.renderSingleBuilding(b, player, techSig);
      return;
    }

    const multiSig = `m:${selectedUnits.map((u) => `${u.id}:${Math.ceil(u.hp)}`).join(',')}|${selectedBuildings.map((b) => `${b.id}:${Math.ceil(b.hp)}`).join(',')}`;
    if (multiSig === this.lastSelectionSig) return;
    this.lastSelectionSig = multiSig;
    this.selectionEmpty.hidden = true;
    this.selectionSingle.hidden = true;
    this.selectionMulti.hidden = false;
    this.renderMultiSelection(selectedUnits, selectedBuildings);
  }

  private renderSingleAnimal(animal: AnimalEntity, snapshot: SimSnapshot): void {
    const lore = CREATURE_LORE[animal.kind];
    this.setImgWithFallback(
      this.selPortraitImg,
      this.selPortraitFallback,
      lore.iconPath,
      lore.hanko
    );
    this.selTeamTag.style.background = lore.badgeColor;
    if (this.selHankoStamp) {
      this.selHankoStamp.textContent = lore.hanko;
    }
    this.updateHpBar(Math.max(0, animal.hp), Math.max(1, animal.maxHp));

    this.selName.textContent = lore.name;
    const stateLabel = animal.dead
      ? 'Побеждён'
      : animal.animState === 'Attack'
        ? 'В бою'
        : animal.animState === 'Run'
          ? 'Преследует'
          : animal.animState === 'Walk'
            ? 'Патрулирует'
            : lore.subtitle;
    this.selSub.textContent = `${lore.kanji} · ${stateLabel}`;

    const statsSig = `sa:${animal.id}:${animal.kind}:${animal.dead ? 1 : 0}:${Math.floor(animal.foodRemaining)}`;
    if (statsSig !== this.lastSelStatsSig) {
      this.lastSelStatsSig = statsSig;
      const badges: string[] = [];
      if (animal.isMythic || (animal.attackDamage ?? 0) > 0) {
        badges.push(`<span class="stat-badge">Атака: <strong>${animal.attackDamage ?? 16}</strong></span>`);
        const rng = animal.attackRange ?? 1.9;
        badges.push(
          `<span class="stat-badge">${rng > 3 ? `Дальность: <strong>${rng.toFixed(1)}</strong>` : 'Ближний бой'}</span>`
        );
      }
      if (lore.rewardText) {
        badges.push(`<span class="stat-badge">Награда: <strong>${lore.rewardText}</strong></span>`);
      } else if (animal.foodRemaining > 0) {
        badges.push(`<span class="stat-badge">Пища: <strong>${Math.ceil(animal.foodRemaining)}</strong></span>`);
      }
      badges.push(`<span class="stat-badge">${lore.trait}</span>`);
      this.selStatsRow.innerHTML = badges.join('');
    }

    // Check if guarding an unclaimed nearby Treasure Shrine
    let extraText = lore.description;
    if (animal.isMythic && snapshot.treasures && snapshot.treasures.length > 0) {
      const guarded = snapshot.treasures.find(
        (tr) => !tr.claimed && Math.hypot(tr.x - animal.homePos.x, tr.z - animal.homePos.z) < 9.0
      );
      if (guarded) {
        extraText = `${lore.description} Охраняет: «${guarded.name}».`;
      }
    }
    this.selExtraRow.textContent = extraText;
    this.selQueueWrap.hidden = true;
  }

  private renderSingleUnit(unit: UnitEntity, player: PlayerState, techSig: string): void {
    const stats = UNITS[unit.kind];
    this.setImgWithFallback(
      this.selPortraitImg,
      this.selPortraitFallback,
      stats.iconPath,
      stats.name.slice(0, 1)
    );
    this.selTeamTag.style.background = TEAM_COLORS[unit.team].secondary;
    if (this.selHankoStamp) {
      this.selHankoStamp.textContent =
        unit.team === player.team ? CIVS[player.civ].kanji.slice(0, 1) : '敵';
    }
    this.updateHpBar(unit.hp, unit.maxHp);

    this.selName.textContent = stats.isAltarHero
      ? `${stats.name} · Ур. ${unit.heroLevel ?? 1}`
      : stats.name;
    this.selSub.textContent = stats.isAltarHero
      ? `Герой (Основа: Огонь 🔥) · ${TEAM_COLORS[unit.team].label}`
      : stats.civOnly
        ? `Уникальный отряд · ${CIVS[stats.civOnly].name}`
        : `${TEAM_COLORS[unit.team].label}`;

    const heroSig = stats.isAltarHero
      ? `:${unit.heroLevel ?? 1}:${Math.floor(unit.heroMana ?? 0)}:${Math.floor(unit.heroXp ?? 0)}`
      : '';
    const stealthFlag = (unit.stealthTimer ?? 0) > 0 ? 1 : 0;
    const statsSig = `su:${unit.id}:${unit.kind}:${unit.team}:${player.age}:${techSig}${heroSig}:${stealthFlag}`;
    if (statsSig !== this.lastSelStatsSig) {
      this.lastSelStatsSig = statsSig;
      const lvlAtkBonus = stats.isAltarHero && unit.heroLevel ? (unit.heroLevel - 1) * 5 : 0;
      const lvlArmorBonus = stats.isAltarHero && unit.heroLevel ? Math.floor((unit.heroLevel - 1) * 0.6) : 0;
      const attackTotal = this.getEffectiveUnitAttack(unit, player) + lvlAtkBonus;
      const armorBonus: [number, number] =
        unit.team === player.team ? this.getUnitArmorTechBonus(unit, player) : [0, 0];

      const badges: string[] = [];
      if (stats.isAltarHero) {
        badges.push(
          `<span class="stat-badge" style="border-color:#c93214;color:#a82008">🔥 Огонь: <strong>${(unit.heroAttrFire ?? 24).toFixed(0)}</strong></span>`
        );
        badges.push(
          `<span class="stat-badge">⚔ Сталь: <strong>${(unit.heroAttrSteel ?? 18).toFixed(0)}</strong></span>`
        );
        badges.push(
          `<span class="stat-badge">💨 Дух: <strong>${(unit.heroAttrSpirit ?? 16).toFixed(0)}</strong></span>`
        );
        badges.push(
          `<span class="stat-badge" style="border-color:#2669bd;color:#124a94">Мана: <strong>${Math.floor(unit.heroMana ?? 140)}/${unit.heroMaxMana ?? 140}</strong></span>`
        );
        badges.push(
          `<span class="stat-badge">Опыт: <strong>${Math.floor(unit.heroXp ?? 0)}/${unit.heroXpNext ?? 120}</strong></span>`
        );
      }
      badges.push(`<span class="stat-badge">Атака: <strong>${attackTotal}</strong></span>`);
      badges.push(
        `<span class="stat-badge">Броня: <strong>${stats.meleeArmor + armorBonus[0] + lvlArmorBonus}/${stats.pierceArmor + armorBonus[1] + lvlArmorBonus}</strong></span>`
      );
      if (stats.range > 2) {
        const rangeBonus =
          unit.team === player.team ? this.getUnitRangeBonus(unit.kind, player) : 0;
        badges.push(
          `<span class="stat-badge">Дальность: <strong>${(stats.range + rangeBonus).toFixed(1).replace(/\.0$/, '')}</strong></span>`
        );
      }
      const speedMult = this.getUnitSpeedMultiplier(unit, player);
      badges.push(
        `<span class="stat-badge">Скорость: <strong>${(stats.moveSpeed * speedMult).toFixed(1)}</strong></span>`
      );
      this.selStatsRow.innerHTML = badges.join('');
    }

    const extras: string[] = [];
    extras.push(`Приказ: ${ORDER_LABELS[unit.order.kind]}`);
    if (unit.carryKind && unit.carryAmount > 0) {
      extras.push(`Ноша: ${RESOURCE_LABELS[unit.carryKind]} (${Math.floor(unit.carryAmount)})`);
    }
    if ((unit.buffTimer ?? 0) > 0) {
      extras.push(`Вихрь Ками (${Math.ceil(unit.buffTimer ?? 0)}с)`);
    }
    if (unit.grappledByAnimalId != null) {
      extras.push('В хватке Каппы! (Оглушён)');
    } else if ((unit.stunTimer ?? 0) > 0) {
      extras.push(`Оглушён (${Math.ceil(unit.stunTimer ?? 0)}с)`);
    }
    if ((unit.burnTimer ?? 0) > 0) {
      extras.push(`Горит (${Math.ceil(unit.burnTimer ?? 0)}с)`);
    }
    if ((unit.slowTimer ?? 0) > 0) {
      extras.push(`Замедлен (${Math.ceil(unit.slowTimer ?? 0)}с)`);
    }
    if ((unit.stealthTimer ?? 0) > 0) {
      extras.push(`👤 Невидим (${Math.ceil(unit.stealthTimer ?? 0)}с)`);
    }
    if (unit.summonTimer !== undefined && unit.summonTimer > 0) {
      extras.push(`🏺 Призван (${Math.ceil(unit.summonTimer)}с)`);
    }
    const bonusEntries = Object.entries(stats.bonusVs).filter(([, v]) => (v ?? 0) > 0);
    const bonusHtml =
      bonusEntries.length > 0
        ? `<div class="sel-unit-bonus">Силён против: ${bonusEntries
            .map(([t, v]) => `<strong>${BONUS_TARGET_LABELS[t as BonusTarget]} (+${v})</strong>`)
            .join(', ')}</div>`
        : '';
    const extraHtml =
      `<div class="sel-unit-order">${extras.join(' · ')}</div>` +
      `<div class="sel-unit-desc">${stats.description}</div>` +
      bonusHtml;
    if (this.selExtraRow.innerHTML !== extraHtml) {
      this.selExtraRow.innerHTML = extraHtml;
    }
    this.selQueueWrap.hidden = true;
  }

  private renderSingleBuilding(b: BuildingEntity, player: PlayerState, techSig: string): void {
    const stats = BUILDINGS[b.kind];
    this.setImgWithFallback(
      this.selPortraitImg,
      this.selPortraitFallback,
      stats.iconPath,
      stats.name.slice(0, 1)
    );
    this.selTeamTag.style.background = TEAM_COLORS[b.team].secondary;
    if (this.selHankoStamp) {
      this.selHankoStamp.textContent = CIVS[b.civ].kanji.slice(0, 1);
    }
    this.updateHpBar(b.hp, b.maxHp);

    this.selName.textContent = stats.name;
    this.selSub.textContent = b.isConstructed
      ? `${CIVS[b.civ].name} ${CIVS[b.civ].kanji}`
      : `Строится (${Math.floor(b.buildProgress * 100)}%)`;

    const foodCeil = b.foodRemaining !== undefined ? Math.ceil(b.foodRemaining) : '';
    const statsSig = `sb:${b.id}:${b.kind}:${b.team}:${b.garrisonedUnitIds.length}:${foodCeil}:${techSig}`;
    if (statsSig !== this.lastSelStatsSig) {
      this.lastSelStatsSig = statsSig;
      const hasStoneBase = b.team === player.team && player.researchedTechs.includes('stone_base');
      const armorAdd = hasStoneBase ? 1 : 0;

      const badges: string[] = [];
      badges.push(
        `<span class="stat-badge">Броня: <strong>${stats.meleeArmor + armorAdd}/${stats.pierceArmor + armorAdd}</strong></span>`
      );
      if (stats.attack > 0) {
        const yumiBonus = b.team === player.team && player.researchedTechs.includes('yumi_archery') ? 1 : 0;
        badges.push(
          `<span class="stat-badge">Атака: <strong>${stats.attack + yumiBonus}</strong></span>`
        );
        badges.push(
          `<span class="stat-badge">Дальность: <strong>${stats.range + yumiBonus}</strong></span>`
        );
      }
      if (stats.popProvide > 0) {
        badges.push(`<span class="stat-badge">Жильё: <strong>+${stats.popProvide}</strong></span>`);
      }
      if (stats.spiritRate && stats.spiritRate > 0) {
        badges.push(`<span class="stat-badge">Дух: <strong>+${stats.spiritRate}/с</strong></span>`);
      }
      if (stats.garrisonCap > 0) {
        badges.push(
          `<span class="stat-badge">Гарнизон: <strong>${b.garrisonedUnitIds.length}/${stats.garrisonCap}</strong></span>`
        );
      }
      if (b.foodRemaining !== undefined) {
        badges.push(
          `<span class="stat-badge">Запас риса: <strong>${Math.ceil(b.foodRemaining)}</strong></span>`
        );
      }
      this.selStatsRow.innerHTML = badges.join('');
    }

    if (!b.isConstructed) {
      this.selExtraRow.textContent = `Прогресс постройки: ${Math.floor(b.buildProgress * 100)}%`;
      this.selQueueWrap.hidden = true;
      return;
    }

    if (b.team === 0 && b.queue.length > 0) {
      this.selExtraRow.textContent = '';
      this.selQueueWrap.hidden = false;
      this.renderProductionQueue(b);
    } else {
      this.selQueueWrap.hidden = true;
      this.selExtraRow.textContent = stats.description;
    }
  }

  private renderProductionQueue(b: BuildingEntity): void {
    const first = b.queue[0];
    if (!first) return;

    const info = this.getQueueItemDisplay(first.kind, first.id);
    const pct = first.totalTime > 0 ? Math.min(100, (first.progress / first.totalTime) * 100) : 0;
    this.selQueueLabel.textContent = `${info.name} — ${Math.floor(pct)}%`;
    this.selQueueBar.style.width = `${pct.toFixed(1)}%`;

    const sig = `${b.id}|${b.queue.map((q) => `${q.kind}:${q.id}`).join(',')}`;
    if (sig === this.lastQueueSignature) return;
    this.lastQueueSignature = sig;

    this.selQueueActive.innerHTML = '';
    const activeImg = document.createElement('img');
    const activeFb = document.createElement('span');
    activeFb.className = 'multi-card-fallback';
    this.setImgWithFallback(activeImg, activeFb, info.iconPath, info.name.slice(0, 1));
    this.selQueueActive.append(activeImg, activeFb);
    this.selQueueActive.title = `Отменить: ${info.name}`;
    this.selQueueActive.onclick = () => {
      this.sound?.playUiClick();
      this.callbacks.onCancelQueue(b.id, 0);
    };

    this.selQueueList.innerHTML = '';
    for (let i = 1; i < b.queue.length; i++) {
      const item = b.queue[i];
      if (!item) continue;
      const disp = this.getQueueItemDisplay(item.kind, item.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'queue-item-btn';
      btn.title = `Отменить: ${disp.name}`;

      const img = document.createElement('img');
      const fb = document.createElement('span');
      fb.className = 'multi-card-fallback';
      this.setImgWithFallback(img, fb, disp.iconPath, disp.name.slice(0, 1));
      btn.append(img, fb);
      btn.addEventListener('click', () => {
        this.sound?.playUiClick();
        this.callbacks.onCancelQueue(b.id, i);
      });
      this.selQueueList.appendChild(btn);
    }
  }

  private renderMultiSelection(units: UnitEntity[], buildings: BuildingEntity[]): void {
    this.multiTitle.textContent =
      units.length > 0
        ? `Выбрано бойцов: ${units.length}`
        : `Выбрано построек: ${buildings.length}`;
    this.multiSub.textContent = 'Клик — выбрать одного';

    const items: Array<{ id: number; name: string; iconPath: string; hp: number; maxHp: number }> =
      [];
    for (const u of units) {
      const s = UNITS[u.kind];
      items.push({ id: u.id, name: s.name, iconPath: s.iconPath, hp: u.hp, maxHp: u.maxHp });
    }
    for (const b of buildings) {
      const s = BUILDINGS[b.kind];
      items.push({ id: b.id, name: s.name, iconPath: s.iconPath, hp: b.hp, maxHp: b.maxHp });
    }

    const sig = items.map((it) => it.id).join(',');
    if (sig !== this.lastMultiSignature) {
      this.lastMultiSignature = sig;
      this.multiGrid.innerHTML = '';
      this.multiHpFillEls = [];
      for (const it of items) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'multi-card';
        card.dataset['entityId'] = `${it.id}`;
        card.title = it.name;

        const img = document.createElement('img');
        const fb = document.createElement('div');
        fb.className = 'multi-card-fallback';
        this.setImgWithFallback(img, fb, it.iconPath, it.name.slice(0, 1));

        const strip = document.createElement('div');
        strip.className = 'multi-hp-strip';
        const fill = document.createElement('div');
        fill.className = 'multi-hp-fill';
        strip.appendChild(fill);

        card.append(img, fb, strip);
        card.addEventListener('click', () => {
          this.sound?.playUiClick();
          this.markDirty();
          this.callbacks.onSelectUnitById(it.id);
        });
        this.multiGrid.appendChild(card);
        this.multiHpFillEls.push(fill);
      }
    }

    for (let i = 0; i < items.length && i < this.multiHpFillEls.length; i++) {
      const item = items[i];
      const fill = this.multiHpFillEls[i];
      if (!item || !fill) continue;
      const ratio = Math.max(0, Math.min(1, item.hp / Math.max(1, item.maxHp)));
      fill.style.width = `${(ratio * 100).toFixed(1)}%`;
      fill.style.background = ratio > 0.5 ? '#52c258' : ratio > 0.25 ? '#e5af3a' : '#e34432';
    }
  }

  private updateHpBar(hp: number, maxHp: number): void {
    const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
    this.selHpFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    this.selHpFill.classList.toggle('hp-mid', ratio <= 0.5 && ratio > 0.25);
    this.selHpFill.classList.toggle('hp-low', ratio <= 0.25);
    this.selHpText.textContent = `${Math.ceil(hp)} / ${Math.ceil(maxHp)}`;
  }

  private updateCommandGrid(
    snapshot: SimSnapshot,
    player: PlayerState,
    activeBuildKind: BuildingKind | null
  ): void {
    const selectedPlayerUnits = snapshot.units.filter((u) => u.selected && u.hp > 0 && u.team === 0);
    const selectedPlayerBuildings = snapshot.buildings.filter(
      (b) => b.selected && b.hp > 0 && b.team === 0
    );

    const bannerSig = activeBuildKind ?? '';
    if (bannerSig !== this.lastBuildBannerSig) {
      this.lastBuildBannerSig = bannerSig;
      if (activeBuildKind !== null) {
        this.cmdBuildBanner.hidden = false;
        this.cmdBuildBanner.textContent = `Строим: ${BUILDINGS[activeBuildKind].name} (ПКМ/Esc — отмена)`;
      } else {
        this.cmdBuildBanner.hidden = true;
      }
    }

    const slots: (CommandSlot | null)[] = new Array(12).fill(null);
    let contextTitle = 'Приказы · 号令';

    if (selectedPlayerUnits.length > 0) {
      const allVillagers = selectedPlayerUnits.every((u) => u.kind === 'villager');
      if (allVillagers) {
        contextTitle = this.fillVillagerCommandSlots(slots, player, activeBuildKind);
      } else {
        contextTitle = this.fillMilitaryCommandSlots(slots, selectedPlayerUnits);
      }
    } else if (selectedPlayerBuildings.length > 0 && selectedPlayerBuildings[0]) {
      contextTitle = this.fillBuildingCommandSlots(slots, selectedPlayerBuildings[0], player);
    }

    if (contextTitle !== this.lastCmdHeaderSig) {
      this.lastCmdHeaderSig = contextTitle;
      this.cmdContextTitle.textContent = contextTitle;
    }

    this.applyCommandSlots(slots);
  }

  private fillVillagerCommandSlots(
    slots: (CommandSlot | null)[],
    player: PlayerState,
    activeBuildKind: BuildingKind | null
  ): string {
    const title = this.buildPage === 'econ' ? 'Постройки — Экономика' : 'Постройки — Военные и Дух';

    const list = this.buildPage === 'econ' ? ECON_BUILDINGS : MIL_BUILDINGS;
    const isTraining = this.currentMode === 'training';
    for (let i = 0; i < list.length && i < 9; i++) {
      const kind = list[i];
      if (!kind) continue;
      const bStats = BUILDINGS[kind];
      const effCost = this.getEffectiveBuildingCost(kind, player);
      const ageOk = isTraining || player.age >= bStats.ageReq;
      const resOk = isTraining || this.canAfford(player.resources, effCost);

      slots[i] = {
        key: `build:${kind}:${player.age}:${resOk}:${isTraining}:${activeBuildKind === kind}`,
        title: bStats.name,
        desc: bStats.description,
        hotkey: HOTKEYS[i] ?? '',
        iconPath: bStats.iconPath,
        glyph: '⛩',
        shortLabel: bStats.name.split(' ')[0] ?? bStats.name,
        costs: effCost,
        reqText: ageOk
          ? undefined
          : `Требуется: ${AGE_INFO[bStats.ageReq].roman} ${AGE_INFO[bStats.ageReq].name}`,
        statsText: `Прочность: ${bStats.hp} · Время: ${bStats.buildTime}с`,
        disabled: !ageOk || !resOk,
        locked: !ageOk,
        active: activeBuildKind === kind,
        onTrigger: () => this.callbacks.onBuildSelect(kind),
      };
    }

    if (activeBuildKind !== null) {
      slots[9] = {
        key: 'cancel_build',
        title: 'Отменить строительство',
        desc: 'Снять чертёж постройки (также Esc или правый клик).',
        hotkey: HOTKEYS[9],
        glyph: '✖',
        shortLabel: 'Отмена',
        onTrigger: () => this.callbacks.onCancelBuild(),
      };
    }

    slots[10] = {
      key: 'stop_units',
      title: 'Остановить',
      desc: 'Отменить текущий приказ выбранных крестьян.',
      hotkey: HOTKEYS[10],
      glyph: '✋',
      shortLabel: 'Стоп',
      onTrigger: () => this.callbacks.onStopUnits(),
    };

    const nextPage = this.buildPage === 'econ' ? 'mil' : 'econ';
    slots[11] = {
      key: `page:${nextPage}`,
      title: nextPage === 'mil' ? 'Военные и Дух' : 'Экономика',
      desc:
        nextPage === 'mil'
          ? 'Додзё, стрельбище Кюдзё, конюшня Умая, башня Ягура, стена Исигаки, Замок Сёгуна и Святилище Дзиндзя.'
          : 'Вернуться к дому минка, рисовому амбару, лесопилке, руднику, рисовому полю, рынку, кузнице и усадьбе Ясики.',
      hotkey: HOTKEYS[11],
      glyph: nextPage === 'mil' ? '⚔' : '🌾',
      shortLabel: nextPage === 'mil' ? 'Военные' : 'Экономика',
      onTrigger: () => {
        this.buildPage = nextPage;
      },
    };
    return title;
  }

  private fillMilitaryCommandSlots(slots: (CommandSlot | null)[], units: UnitEntity[]): string {
    const first = units[0];
    const currentStance = first?.stance;
    const currentFormation = first?.formation;

    // Dota 2-style Hero Ability Deck when selecting an Altar Hero (e.g. Demon Onijutsu)!
    if (units.length === 1 && first && UNITS[first.kind].isAltarHero) {
      const lvl = first.heroLevel ?? 1;
      const mana = Math.floor(first.heroMana ?? 0);
      const cds = first.heroSkillCooldowns ?? [0, 0, 0];
      for (const sk of HERO_ONIJUTSU_SKILLS) {
        const cdRem = Math.ceil(cds[sk.slot] ?? 0);
        const onCd = cdRem > 0;
        const lowMana = mana < sk.manaCost;
        slots[sk.slot] = {
          key: `hero_sk:${first.id}:${sk.slot}:${cdRem}:${lowMana ? 1 : 0}`,
          title: `${sk.name} [${sk.hotkey}]`,
          desc: `${sk.desc} · Мана: ${sk.manaCost} · Перезарядка: ${sk.cooldown}с.`,
          hotkey: sk.hotkey,
          iconPath: sk.iconPath,
          glyph: '🔥',
          shortLabel: onCd ? `${cdRem}с` : sk.shortLabel,
          statsText: `Мана: ${sk.manaCost} · Перезарядка: ${sk.cooldown}с`,
          bannerText: onCd ? `${cdRem}с` : `${sk.manaCost}МП`,
          disabled: onCd || lowMana,
          reqText: onCd
            ? `Перезарядка: ${cdRem}с`
            : lowMana
              ? `Недостаточно маны (нужно ${sk.manaCost}, есть ${mana})`
              : undefined,
          onTrigger: () => {
            this.callbacks.onCastHeroSkill?.(first.id, sk.slot);
          },
        };
      }
      slots[3] = {
        key: `hero_ab_ult:${first.kind}:${lvl}`,
        title: 'Ультимейт · Инферно [4] (скоро)',
        desc: 'Слот ультимативной способности Героя (открывается на 6-м уровне). Зарезервирован для будущей способности.',
        hotkey: '4',
        glyph: '👹',
        shortLabel: 'Ульт',
        disabled: true,
        locked: lvl < 6,
        reqText: lvl < 6 ? 'Откроется на 6 уровне Героя' : 'Слот зарезервирован',
        onTrigger: () => {},
      };
      slots[4] = {
        key: 'attack_move',
        title: 'Атака в движении',
        desc: 'Двигаться к указанной точке и сжигать любых врагов на пути.',
        hotkey: HOTKEYS[4],
        glyph: '⚔',
        shortLabel: 'Атака-ход',
        onTrigger: () => this.callbacks.onAttackMoveMode(),
      };
      slots[5] = {
        key: 'stop_units',
        title: 'Стоп',
        desc: 'Немедленно остановить Героя.',
        hotkey: HOTKEYS[5],
        glyph: '✋',
        shortLabel: 'Стоп',
        onTrigger: () => this.callbacks.onStopUnits(),
      };
      slots[6] = {
        key: `stance:aggressive:${currentStance === 'aggressive'}`,
        title: 'Агрессивная стойка',
        desc: 'Герой преследует врагов в радиусе обзора.',
        hotkey: HOTKEYS[6],
        glyph: '🔥',
        shortLabel: 'Агресс.',
        active: currentStance === 'aggressive',
        onTrigger: () => this.callbacks.onSetStance('aggressive'),
      };
      slots[7] = {
        key: `stance:stand_ground:${currentStance === 'stand_ground'}`,
        title: 'Удерживать позицию',
        desc: 'Герой стоит на месте и бьёт только в радиусе атаки.',
        hotkey: HOTKEYS[7],
        glyph: '⚓',
        shortLabel: 'Удерж.',
        active: currentStance === 'stand_ground',
        onTrigger: () => this.callbacks.onSetStance('stand_ground'),
      };
      return `Герой · ${UNITS[first.kind].name} (Ур. ${lvl})`;
    }

    // Shinobi & Iga Jonin Shadow Stealth Invisibility active skill [1]!
    const shinobis = units.filter((u) => u.kind === 'shinobi' || u.kind === 'iga_jonin');
    if (shinobis.length > 0) {
      const anyReady = shinobis.some((u) => (u.stealthCooldown ?? 0) <= 0.05);
      const anyActive = shinobis.some((u) => (u.stealthTimer ?? 0) > 0.05);
      const maxStealthRem = Math.ceil(Math.max(0, ...shinobis.map((u) => u.stealthTimer ?? 0)));
      const minCdRem = Math.ceil(Math.min(...shinobis.map((u) => u.stealthCooldown ?? 0)));
      const shinobiIds = shinobis.map((u) => u.id);
      slots[2] = {
        key: `shinobi_stealth:${anyActive ? maxStealthRem : 0}:${anyReady ? 0 : minCdRem}`,
        title: 'Невидимость · 影隠れ [1]',
        desc: 'Растворяет Синоби в тенях (10с, у Дзёнина Ига 12с): враги, башни и ёкаи не видят его, скорость +22%. Атака из невидимости наносит +65% критического урона!',
        hotkey: '1',
        iconPath: 'icons/skill_stealth.png',
        glyph: '👤',
        shortLabel: anyActive ? `Тень ${maxStealthRem}с` : !anyReady ? `КД ${minCdRem}с` : 'Невидим.',
        bannerText: anyActive ? `${maxStealthRem}с` : !anyReady ? `${minCdRem}с` : undefined,
        active: anyActive,
        disabled: !anyReady,
        reqText: !anyReady ? `Перезарядка: ${minCdRem}с` : undefined,
        onTrigger: () => {
          this.callbacks.onActivateShinobiStealth?.(shinobiIds);
        },
      };
    }

    slots[0] = {
      key: 'attack_move',
      title: 'Атака в движении',
      desc: 'Двигаться к указанной точке и атаковать любых врагов на пути.',
      hotkey: HOTKEYS[0],
      glyph: '⚔',
      shortLabel: 'Атака-ход',
      onTrigger: () => this.callbacks.onAttackMoveMode(),
    };

    slots[1] = {
      key: 'stop_units',
      title: 'Стоп',
      desc: 'Немедленно остановить отряд.',
      hotkey: HOTKEYS[1],
      glyph: '✋',
      shortLabel: 'Стоп',
      onTrigger: () => this.callbacks.onStopUnits(),
    };

    const stances: Array<{ id: UnitStance; name: string; desc: string; glyph: string }> = [
      {
        id: 'aggressive',
        name: 'Агрессивная стойка',
        desc: 'Воины преследуют врагов, попавших в поле зрения.',
        glyph: '🔥',
      },
      {
        id: 'defensive',
        name: 'Оборонительная стойка',
        desc: 'Атакуют врагов поблизости, но не уходят далеко от позиции.',
        glyph: '🛡',
      },
      {
        id: 'stand_ground',
        name: 'Удерживать позицию',
        desc: 'Стоят на месте и бьют только врагов в радиусе атаки.',
        glyph: '⚓',
      },
    ];

    for (let i = 0; i < stances.length; i++) {
      const st = stances[i];
      if (!st) continue;
      const slotIdx = 4 + i;
      slots[slotIdx] = {
        key: `stance:${st.id}:${currentStance === st.id}`,
        title: st.name,
        desc: st.desc,
        hotkey: HOTKEYS[slotIdx] ?? '',
        glyph: st.glyph,
        shortLabel: st.name.split(' ')[0] ?? st.name,
        active: currentStance === st.id,
        onTrigger: () => this.callbacks.onSetStance(st.id),
      };
    }

    const formations: Array<{ id: FormationKind; name: string; desc: string; glyph: string }> = [
      { id: 'line', name: 'Строй: Линия', desc: 'Классический боевой фронт.', glyph: '▬▬' },
      { id: 'box', name: 'Строй: Каре', desc: 'Плотное построение для защиты.', glyph: '▣' },
      {
        id: 'staggered',
        name: 'Строй: Рассыпной',
        desc: 'Разреженный строй против одзуцу и лучников юми.',
        glyph: '⁖',
      },
    ];

    for (let i = 0; i < formations.length; i++) {
      const fm = formations[i];
      if (!fm) continue;
      const slotIdx = 8 + i;
      slots[slotIdx] = {
        key: `formation:${fm.id}:${currentFormation === fm.id}`,
        title: fm.name,
        desc: fm.desc,
        hotkey: HOTKEYS[slotIdx] ?? '',
        glyph: fm.glyph,
        shortLabel: fm.name.replace('Строй: ', ''),
        active: currentFormation === fm.id,
        onTrigger: () => this.callbacks.onSetFormation(fm.id),
      };
    }
    return 'Боевые приказы';
  }

  private fillBuildingCommandSlots(
    slots: (CommandSlot | null)[],
    b: BuildingEntity,
    player: PlayerState
  ): string {
    const bStats = BUILDINGS[b.kind];

    if (!b.isConstructed) {
      return `${bStats.name} (строится)`;
    }

    // Market trading deck (rows 1-2: Sell & Buy) + Market Era II-IV upgrades (row 3!)
    if (b.kind === 'market') {
      const goods: Array<{ kind: 'wood' | 'food' | 'stone'; name: string; glyph: string; iconPath: string }> = [
        { kind: 'wood', name: 'Дерево', glyph: '🎋', iconPath: 'icons/tech_bamboo_forestry.png' },
        { kind: 'food', name: 'Рис', glyph: '🍚', iconPath: 'icons/tech_rice_harvest.png' },
        { kind: 'stone', name: 'Камень', glyph: '🪨', iconPath: 'icons/tech_stone_base.png' },
      ];
      for (let i = 0; i < goods.length; i++) {
        const g = goods[i];
        if (!g) continue;
        const canSell = player.resources[g.kind] >= 100;
        slots[i] = {
          key: `market:sell:${g.kind}:${canSell}`,
          title: `Продать ${g.name} (100)`,
          desc: `Продать 100 ед. ресурса «${RESOURCE_LABELS[g.kind]}» за золото по курсу рынка Итиба.`,
          hotkey: HOTKEYS[i] ?? '',
          iconPath: g.iconPath,
          glyph: `💰${g.glyph}`,
          shortLabel: `−${RESOURCE_LABELS[g.kind].slice(0, 4)}`,
          disabled: !canSell,
          onTrigger: () => this.callbacks.onMarketTrade('sell', g.kind),
        };

        const canBuy = player.resources.gold >= 100;
        slots[4 + i] = {
          key: `market:buy:${g.kind}:${canBuy}`,
          title: `Купить ${g.name} (100)`,
          desc: `Купить 100 ед. ресурса «${RESOURCE_LABELS[g.kind]}» за золото по курсу рынка Итиба.`,
          hotkey: HOTKEYS[4 + i] ?? '',
          iconPath: 'icons/tech_market_koban.png',
          glyph: `${g.glyph}⬆`,
          shortLabel: `+${RESOURCE_LABELS[g.kind].slice(0, 4)}`,
          disabled: !canBuy,
          onTrigger: () => this.callbacks.onMarketTrade('buy', g.kind),
        };
      }
    }

    let cursor = b.kind === 'market' ? 8 : 0;
    const isTraining = this.currentMode === 'training';

    // 1. Trainable units
    const snap = this.lastSnapshot;
    const hasAltarHero =
      snap !== null &&
      (snap.units.some((u) => u.team === player.team && u.hp > 0 && UNITS[u.kind].isAltarHero) ||
        snap.buildings.some(
          (bld) =>
            bld.team === player.team &&
            bld.hp > 0 &&
            bld.queue.some((q) => q.kind === 'unit' && UNITS[q.id as UnitKind]?.isAltarHero)
        ));

    for (const unitKind of bStats.trainableUnits) {
      if (cursor >= 12) break;
      const uStats = UNITS[unitKind];
      if (uStats.civOnly && uStats.civOnly !== player.civ) continue;
      const effCost = this.getEffectiveUnitCost(unitKind, player);
      const ageOk = isTraining || player.age >= uStats.ageReq;
      const resOk = isTraining || this.canAfford(player.resources, effCost);
      const popOk = player.population + uStats.popCost <= player.popCap;
      const heroBlocked = Boolean(uStats.isAltarHero && hasAltarHero);

      let queueCount = 0;
      let activeProgress = 0;
      for (let qi = 0; qi < b.queue.length; qi++) {
        const q = b.queue[qi];
        if (q && q.kind === 'unit' && q.id === unitKind) {
          queueCount++;
          if (qi === 0 && q.totalTime > 0) {
            activeProgress = q.progress / q.totalTime;
          }
        }
      }

      const bonusSummary = Object.entries(uStats.bonusVs)
        .map(([target, bonus]) => `+${bonus} против ${BONUS_TARGET_LABELS[target as BonusTarget]}`)
        .join(', ');

      const isRevive = Boolean(
        uStats.isAltarHero &&
          !heroBlocked &&
          player.heroSavedKind === unitKind &&
          (player.heroSavedLevel ?? 1) > 1
      );
      const titleText = isRevive
        ? `Воскресить: ${uStats.name} (Ур. ${player.heroSavedLevel})`
        : uStats.civOnly
          ? `★ ${uStats.name} (${CIVS[uStats.civOnly].name})`
          : uStats.name;

      slots[cursor] = {
        key: `train:${unitKind}:${ageOk}:${resOk}:${popOk}:${heroBlocked}:${queueCount}:${player.civ}`,
        title: titleText,
        desc: uStats.description,
        hotkey: HOTKEYS[cursor] ?? '',
        iconPath: uStats.iconPath,
        glyph: uStats.isAltarHero ? '👹' : '⛩',
        shortLabel: uStats.name,
        costs: effCost,
        reqText: heroBlocked
          ? 'Герой уже призван (макс. 1 на клан)'
          : !ageOk
            ? `Требуется: ${AGE_INFO[uStats.ageReq].roman} ${AGE_INFO[uStats.ageReq].name}`
            : !popOk
              ? 'Недостаточно жилья (постройте Дом минка)'
              : undefined,
        statsText: `HP ${uStats.hp} · Атака ${uStats.attack} · Броня ${uStats.meleeArmor}/${uStats.pierceArmor}${bonusSummary ? ` · ${bonusSummary}` : ''}`,
        disabled: heroBlocked || !ageOk || !resOk || !popOk,
        locked: heroBlocked || !ageOk,
        queueCount: queueCount > 0 ? queueCount : undefined,
        progress: activeProgress,
        onTrigger: () => this.callbacks.onTrainUnit(b.id, unitKind),
      };
      cursor++;
    }

    // 2. Researchable technologies
    for (const techId of bStats.researchableTechs) {
      if (cursor >= 11) break;
      if (player.researchedTechs.includes(techId)) continue;

      const tech = TECHS[techId];
      const inProgress = player.techsInProgress.includes(techId);
      const ageOk = isTraining || player.age >= tech.ageReq;
      const prereqOk = isTraining || !tech.prereq || player.researchedTechs.includes(tech.prereq);
      const resOk = isTraining || this.canAfford(player.resources, tech.cost);

      let activeProgress = 0;
      if (b.queue[0] && b.queue[0].kind === 'tech' && b.queue[0].id === techId && b.queue[0].totalTime > 0) {
        activeProgress = b.queue[0].progress / b.queue[0].totalTime;
      }

      let reqText: string | undefined;
      if (!ageOk) reqText = `Требуется: ${AGE_INFO[tech.ageReq].roman} ${AGE_INFO[tech.ageReq].name}`;
      else if (!prereqOk && tech.prereq) reqText = `Требуется: ${TECHS[tech.prereq].name}`;
      else if (inProgress) reqText = 'Изучение уже ведётся';

      slots[cursor] = {
        key: `tech:${techId}:${ageOk}:${prereqOk}:${resOk}:${inProgress}`,
        title: tech.name,
        desc: tech.description,
        hotkey: HOTKEYS[cursor] ?? '',
        iconPath: tech.iconPath,
        glyph: '📜',
        shortLabel: tech.name,
        costs: tech.cost,
        reqText,
        statsText: `Время изучения: ${tech.researchTime}с`,
        disabled: !ageOk || !prereqOk || !resOk || inProgress,
        locked: !ageOk || !prereqOk,
        progress: activeProgress,
        onTrigger: () => this.callbacks.onResearchTech(b.id, techId),
      };
      cursor++;
    }

    // 3. Era advancement in Town Center (Ясики)
    if (b.kind === 'town_center') {
      const nextAgeTech = AGE_TECH_BY_CURRENT_AGE[player.age];
      if (nextAgeTech) {
        const ageSlot = Math.max(cursor, 3);
        const ageBusy = player.ageUpInProgress !== null;
        const effCost = nextAgeTech.cost;
        const effTime = nextAgeTech.researchTime;
        const resOk = isTraining || this.canAfford(player.resources, effCost);
        const popOk = isTraining || player.population >= nextAgeTech.minPopulation;

        let activeProgress = 0;
        if (
          b.queue[0] &&
          b.queue[0].kind === 'age' &&
          b.queue[0].id === nextAgeTech.id &&
          b.queue[0].totalTime > 0
        ) {
          activeProgress = b.queue[0].progress / b.queue[0].totalTime;
        }

        slots[ageSlot] = {
          key: `age:${nextAgeTech.id}:${resOk}:${popOk}:${ageBusy}`,
          title: `${nextAgeTech.kanji} · ${nextAgeTech.name}`,
          desc: nextAgeTech.description,
          hotkey: HOTKEYS[ageSlot] ?? '',
          iconPath: nextAgeTech.iconPath,
          glyph: '☀',
          shortLabel: nextAgeTech.name.replace('Эпоха ', ''),
          costs: effCost,
          bannerText: `ПЕРЕХОД В НОВУЮ ЭПОХУ (${nextAgeTech.kanji})`,
          popReq: { current: player.population, required: nextAgeTech.minPopulation },
          reqText: ageBusy ? 'Переход в эпоху уже выполняется' : undefined,
          statsText: `Время перехода: ${effTime}с`,
          disabled: !resOk || !popOk || ageBusy,
          progress: activeProgress,
          onTrigger: () => this.callbacks.onAgeUp(b.id, nextAgeTech.id),
        };
      }
    }

    // 4. Ungarrison button if garrisoned units present
    if (bStats.garrisonCap > 0 && b.garrisonedUnitIds.length > 0) {
      slots[11] = {
        key: `ungarrison:${b.id}:${b.garrisonedUnitIds.length}`,
        title: `Вывести гарнизон (${b.garrisonedUnitIds.length})`,
        desc: 'Выпустить всех укрытых крестьян и самураев наружу.',
        hotkey: HOTKEYS[11],
        glyph: '🚪',
        shortLabel: `Вывод (${b.garrisonedUnitIds.length})`,
        onTrigger: () => this.callbacks.onUngarrison(b.id),
      };
    }

    return bStats.name;
  }

  private applyCommandSlots(slots: (CommandSlot | null)[]): void {
    this.currentSlots = slots;

    const sig = slots.map((s) => (s ? s.key : '_')).join('|');
    const structureChanged = sig !== this.lastCommandGridSig;
    if (structureChanged) {
      this.lastCommandGridSig = sig;
    }

    for (let i = 0; i < 12; i++) {
      const btn = this.cmdButtons[i];
      if (!btn) continue;
      const slot = slots[i] ?? null;

      const sweep = this.cmdSweepEls[i];
      if (sweep) {
        const pct = slot?.progress ? Math.round(Math.max(0, Math.min(100, slot.progress * 100)) * 2) / 2 : 0;
        if (pct !== this.lastSweepPcts[i]) {
          this.lastSweepPcts[i] = pct;
          sweep.style.height = `${pct.toFixed(1)}%`;
        }
      }

      if (!structureChanged) continue;

      const img = this.cmdImgEls[i];
      const glyphWrap = this.cmdGlyphWrapEls[i];
      const glyphIcon = this.cmdGlyphIconEls[i];
      const glyphText = this.cmdGlyphTextEls[i];
      const qBadge = this.cmdQueueBadgeEls[i];
      const hotkeyEl = this.cmdHotkeyEls[i];

      if (!slot) {
        btn.className = 'cmd-btn cmd-empty';
        if (img) img.hidden = true;
        if (glyphWrap) glyphWrap.hidden = true;
        if (qBadge) qBadge.hidden = true;
        if (hotkeyEl) hotkeyEl.hidden = true;
        continue;
      }

      btn.className = 'cmd-btn';
      btn.classList.toggle('is-disabled', Boolean(slot.disabled));
      btn.classList.toggle('is-locked', Boolean(slot.locked));
      btn.classList.toggle('is-active', Boolean(slot.active));

      if (hotkeyEl) {
        hotkeyEl.hidden = false;
        hotkeyEl.textContent = slot.hotkey;
      }

      if (qBadge) {
        if (slot.queueCount && slot.queueCount > 0) {
          qBadge.hidden = false;
          qBadge.textContent = `${slot.queueCount}`;
        } else {
          qBadge.hidden = true;
        }
      }

      if (img && glyphWrap && glyphIcon && glyphText) {
        if (!slot.iconPath || this.failedIcons.has(slot.iconPath)) {
          img.hidden = true;
          glyphWrap.hidden = false;
          glyphIcon.textContent = slot.glyph;
          glyphText.textContent = slot.shortLabel;
        } else {
          const path = slot.iconPath;
          if (img.dataset['iconPath'] !== path) {
            img.dataset['iconPath'] = path;
            img.hidden = false;
            glyphWrap.hidden = true;
            img.onerror = () => {
              this.failedIcons.add(path);
              img.hidden = true;
              glyphWrap.hidden = false;
              glyphIcon.textContent = slot.glyph;
              glyphText.textContent = slot.shortLabel;
            };
            img.onload = () => {
              if (!this.failedIcons.has(path)) {
                img.hidden = false;
                glyphWrap.hidden = true;
              }
            };
            img.src = this.assetUrl(path);
          } else {
            img.hidden = false;
            glyphWrap.hidden = true;
          }
        }
      }
    }
  }

  private showTooltipForSlot(anchor: HTMLElement, slot: CommandSlot): void {
    this.lastTooltipSig = '';
    this.fillTooltip(slot);
    this.tooltipEl.hidden = false;
    this.positionTooltipAboveHud(anchor);
  }

  private positionTooltipAboveHud(anchor: HTMLElement): void {
    const rect = anchor.getBoundingClientRect();
    const hudRect = this.bottomHud.getBoundingClientRect();
    const ttRect = this.tooltipEl.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - ttRect.width - 8, rect.left));
    const hudTop = hudRect.height > 0 ? hudRect.top : window.innerHeight - 194;
    const maxTop = hudTop - ttRect.height - 8;
    const top = Math.max(48, Math.min(maxTop, rect.top - ttRect.height - 10));

    this.tooltipEl.style.left = `${left}px`;
    this.tooltipEl.style.top = `${top}px`;
  }

  private refreshTooltipContent(slotIdx: number): void {
    const slot = this.currentSlots[slotIdx];
    if (!slot) {
      this.hideTooltip();
      return;
    }
    const changed = this.fillTooltip(slot);
    if (changed) {
      const anchor = this.cmdButtons[slotIdx];
      if (anchor && !this.tooltipEl.hidden) {
        this.positionTooltipAboveHud(anchor);
      }
    }
  }

  private fillTooltip(slot: CommandSlot): boolean {
    const player = this.lastSnapshot?.players[0];
    const res = player?.resources;
    const spirit = Math.floor(player?.spirit ?? 0);
    const order: ResourceKind[] = ['wood', 'food', 'gold', 'stone'];
    let costSig = '';
    if (slot.costs) {
      for (const rk of order) {
        const amount = slot.costs[rk];
        if (amount <= 0) continue;
        const ok = !res || res[rk] >= amount;
        costSig += `${rk}:${amount}:${ok};`;
      }
    }
    if (slot.spiritCost && slot.spiritCost > 0) {
      costSig += `spirit:${slot.spiritCost}:${spirit >= slot.spiritCost};`;
    }
    const popSig = slot.popReq ? `${slot.popReq.current}/${slot.popReq.required}` : '';
    const sig = `${slot.key}|${slot.title}|${slot.hotkey}|${slot.bannerText ?? ''}|${costSig}|${popSig}|${slot.reqText ?? ''}|${slot.desc}|${slot.statsText ?? ''}`;
    if (sig === this.lastTooltipSig) {
      return false;
    }
    this.lastTooltipSig = sig;

    this.ttTitle.textContent = slot.title;
    this.ttHotkey.textContent = slot.hotkey;
    this.ttHotkey.hidden = !slot.hotkey;

    if (slot.bannerText) {
      this.ttBanner.hidden = false;
      this.ttBanner.textContent = slot.bannerText;
    } else {
      this.ttBanner.hidden = true;
    }

    this.ttCosts.innerHTML = '';
    if (slot.costs) {
      for (const rk of order) {
        const amount = slot.costs[rk];
        if (amount <= 0) continue;
        const ok = !res || res[rk] >= amount;
        const span = document.createElement('span');
        span.className = `tt-cost-item ${ok ? 'can-afford' : 'cannot-afford'}`;
        span.textContent = `${RESOURCE_LABELS[rk]}: ${amount}`;
        this.ttCosts.appendChild(span);
      }
    }
    if (slot.spiritCost && slot.spiritCost > 0) {
      const ok = spirit >= slot.spiritCost;
      const span = document.createElement('span');
      span.className = `tt-cost-item ${ok ? 'can-afford' : 'cannot-afford'}`;
      span.textContent = `Дух Ками (霊力): ${slot.spiritCost}`;
      this.ttCosts.appendChild(span);
    }

    if (slot.popReq) {
      const met = slot.popReq.current >= slot.popReq.required;
      this.ttPopReq.hidden = false;
      this.ttPopReq.textContent = `Требуется население: ${slot.popReq.current} / ${slot.popReq.required}`;
      this.ttPopReq.classList.toggle('is-met', met);
      this.ttPopReq.classList.toggle('is-unmet', !met);
    } else {
      this.ttPopReq.hidden = true;
    }

    if (slot.reqText) {
      this.ttReq.hidden = false;
      this.ttReq.textContent = slot.reqText;
    } else {
      this.ttReq.hidden = true;
    }

    this.ttDesc.textContent = slot.desc;

    if (slot.statsText) {
      this.ttStats.hidden = false;
      this.ttStats.textContent = slot.statsText;
    } else {
      this.ttStats.hidden = true;
    }
    return true;
  }

  private hideTooltip(): void {
    this.hoveredSlotIndex = null;
    this.hoveredBrushPower = null;
    this.lastTooltipSig = '';
    this.tooltipEl.hidden = true;
  }

  private getEffectiveBuildingCost(kind: BuildingKind, player: PlayerState): Resources {
    const base = BUILDINGS[kind].cost;
    const mods = CIVS[player.civ].modifiers;
    if (kind === 'town_center') {
      return { ...base, wood: Math.round(base.wood * mods.tcWoodCostMultiplier) };
    }
    if (kind === 'farm') {
      return { ...base, wood: Math.round(base.wood * mods.farmCostMultiplier) };
    }
    return base;
  }

  private getEffectiveUnitCost(kind: UnitKind, player: PlayerState): Resources {
    const base = UNITS[kind].cost;
    const mods = CIVS[player.civ].modifiers;
    if (kind === 'ashigaru') {
      return {
        ...base,
        wood: Math.round(base.wood * mods.ashigaruCostMultiplier),
        food: Math.round(base.food * mods.ashigaruCostMultiplier),
      };
    }
    return base;
  }

  private canAfford(have: Resources, cost: Resources): boolean {
    return (
      have.wood >= cost.wood &&
      have.food >= cost.food &&
      have.gold >= cost.gold &&
      have.stone >= cost.stone
    );
  }

  private getEffectiveUnitAttack(unit: UnitEntity, player: PlayerState): number {
    const stats = UNITS[unit.kind];
    if (unit.team !== player.team) return stats.attack;

    const mods = CIVS[player.civ].modifiers;
    if (stats.damageType === 'melee') {
      let bonus = 0;
      if (player.researchedTechs.includes('tamahagane')) bonus += 2;
      if (
        (unit.kind === 'samurai' || unit.kind === 'cavalry' || unit.kind === 'daimyo') &&
        player.researchedTechs.includes('bushido')
      ) {
        bonus += 2;
      }
      return stats.attack + bonus;
    }
    if (stats.damageType === 'pierce') {
      let bonus = 0;
      if (unit.kind === 'yumi' && player.researchedTechs.includes('yumi_archery')) {
        bonus += 1;
      }
      if (unit.kind === 'shinobi' && player.researchedTechs.includes('ninja_arts')) {
        bonus += 4;
      }
      return stats.attack + bonus;
    }
    if (stats.damageType === 'gunpowder' || stats.damageType === 'siege') {
      const techBonus = player.researchedTechs.includes('teppo_drills') ? 3 : 0;
      return Math.round(stats.attack * mods.gunpowderAttackMultiplier) + techBonus;
    }
    return stats.attack;
  }

  private getUnitRangeBonus(kind: UnitKind, player: PlayerState): number {
    let bonus = 0;
    const mods = CIVS[player.civ].modifiers;
    if (kind === 'yumi') {
      if (player.researchedTechs.includes('yumi_archery')) bonus += 1;
      if (player.age >= 3) bonus += mods.archerRangeKamakuraBonus;
      if (player.age >= 4) bonus += mods.archerRangeSengokuBonus;
    } else if (kind === 'shinobi') {
      if (player.researchedTechs.includes('ninja_arts')) bonus += 1.5;
    } else if (kind === 'teppo' || kind === 'ozutsu') {
      if (player.researchedTechs.includes('teppo_drills')) bonus += 2;
      if (kind === 'teppo' && player.age >= 4) bonus += mods.archerRangeSengokuBonus;
    }
    return bonus;
  }

  private getUnitArmorTechBonus(unit: UnitEntity, player: PlayerState): [number, number] {
    let melee = 0;
    let pierce = 0;
    if (unit.kind === 'villager' && player.researchedTechs.includes('straw_sandals')) {
      melee += 1;
      pierce += 2;
    }
    const classes = UNITS[unit.kind].armorClasses;
    if (
      (classes.includes('infantry') || classes.includes('cavalry')) &&
      player.researchedTechs.includes('oyoroi_armor')
    ) {
      melee += 1;
      pierce += 2;
    }
    return [melee, pierce];
  }

  private getUnitSpeedMultiplier(unit: UnitEntity, player: PlayerState): number {
    if (unit.team !== player.team) return 1.0;
    let mult = 1.0;
    if (unit.kind === 'villager' && player.researchedTechs.includes('straw_sandals')) {
      mult *= 1.12;
    }
    if (unit.kind === 'cavalry') {
      mult *= CIVS[player.civ].modifiers.cavalrySpeedMultiplier;
      if (player.researchedTechs.includes('takeda_steeds')) {
        mult *= 1.1;
      }
    }
    if (
      (unit.kind === 'samurai' || unit.kind === 'cavalry' || unit.kind === 'daimyo') &&
      player.researchedTechs.includes('bushido')
    ) {
      mult *= 1.1;
    }
    if (unit.kind === 'shinobi' && player.researchedTechs.includes('ninja_arts')) {
      mult *= 1.15;
    }
    if ((unit.buffTimer ?? 0) > 0) {
      mult *= 1.25;
    }
    if ((unit.stealthTimer ?? 0) > 0) {
      mult *= 1.22;
    }
    return mult;
  }

  private getQueueItemDisplay(
    kind: 'unit' | 'tech' | 'age',
    id: UnitKind | TechId | AgeTechId
  ): { name: string; iconPath: string } {
    if (kind === 'unit') {
      const u = UNITS[id as UnitKind];
      return { name: u.name, iconPath: u.iconPath };
    }
    if (kind === 'tech') {
      const t = TECHS[id as TechId];
      return { name: t.name, iconPath: t.iconPath };
    }
    const a = AGE_TECHS[id as AgeTechId];
    return { name: a.name, iconPath: a.iconPath };
  }

  private formatTime(totalSeconds: number): string {
    const s = Math.max(0, Math.floor(totalSeconds));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
}
