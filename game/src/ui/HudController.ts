import { BUILDING_LIST, BUILDINGS } from '../data/buildings';
import { AGE_INFO, BRUSH_POWER_LIST, CIVS, CIV_LIST, TEAM_COLORS } from '../data/civs';
import { AGE_TECH_BY_CURRENT_AGE, AGE_TECHS, TECHS } from '../data/techs';
import { UNIT_LIST, UNITS } from '../data/units';
import { getHeroSkills } from '../sim/simulation';
import {
  NEUTRAL_TEAM_PEASANTS,
  type Age,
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
  PlayableTeamId,
  PlayerCount,
  PlayerState,
  QuestDialogPrompt,
  ResourceKind,
  ResourceNode,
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
import type { MpOpenRoom } from '../net/MultiplayerClient';
import {
  MinimapRenderer,
  type MinimapCameraBounds,
  type MinimapFogInput,
  type MinimapMapData,
} from './MinimapRenderer';

export type ToastTone = 'info' | 'gold' | 'danger' | 'spirit';
export type QualityPreset = 'high' | 'medium' | 'low';
export type TimeOfDayPhase = 'dawn' | 'day' | 'sunset' | 'night';

export interface MpLobbySlot {
  team: PlayableTeamId;
  name: string;
  civ: CivId;
  isHuman: boolean;
  isHost: boolean;
  connected: boolean;
  aiEnabled?: boolean;
}

export interface MpLobbyView {
  role: 'idle' | 'host' | 'client';
  myTeam: PlayableTeamId;
  playerCount: PlayerCount;
  startingAge: Age;
  slots: MpLobbySlot[];
  hostAddress?: string;
  browserUrl?: string;
  roomCode?: string;
  inviteUrl?: string;
  isCloudMode?: boolean;
  canLaunch: boolean;
}

export interface HudCallbacks {
  onStartMatch: (config: GameConfig) => void;
  onOpenSkirmishSetup: () => void;
  onOpenMultiplayer?: () => void;
  onStartTraining: () => void;
  onReturnToMainMenu: () => void;
  onCastSunmoGift?: () => void;
  onDismissQuestDialog?: () => void;
  onAcceptPeasantQuest?: (questId: number) => void;
  onDeclinePeasantQuest?: (questId: number) => void;
  onMpHostStart?: (hostName: string, port: number, playerCount: PlayerCount, startAge: Age) => void;
  onMpHostStop?: () => void;
  onMpJoin?: (playerName: string, address: string, roomCode?: string) => void;
  onMpRefreshRooms?: () => Promise<MpOpenRoom[]>;
  onMpLeave?: () => void;
  onMpSelectCiv?: (team: PlayableTeamId, civ: CivId) => void;
  onMpToggleSlotAi?: (team: PlayableTeamId, enabled: boolean) => void;
  onMpSetAllBots?: (enabled: boolean) => void;
  onMpChangeConfig?: (playerCount: PlayerCount, startAge: Age) => void;
  onMpSendChat?: (text: string) => void;
  onMpLaunchMatch?: () => void;
  onSandboxSetAge: (age: Age) => void;
  onSandboxSetCiv: (civ: CivId) => void;
  onSandboxBuildSelect: (kind: BuildingKind) => void;
  onSandboxSpawnUnit: (kind: UnitKind, team: TeamId) => void;
  onSandboxSpawnYokai?: (kind: MythGuardianKind) => void;
  onSandboxAddResources: () => void;
  onSandboxAddSpirit: () => void;
  onSandboxToggleAi: () => void;
  onSandboxToggleReveal: () => void;
  onSandboxAdjustKarma?: (delta: number) => void;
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
  onDemolishBuilding?: (buildingId: number) => void;
  onToggleGateLock?: (buildingId: number) => void;
  onConvertWallToGate?: (wallBuildingId: number) => void;
  onPrayAtAltar?: (buildingId: number) => void;
  onStopUnits: () => void;
  onAttackMoveMode: () => void;
  onCastHeroSkill?: (heroUnitId: number, slot: 0 | 1 | 2 | 3) => void;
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
  isHeroFrame?: boolean;
  isDanger?: boolean;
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
  'gate',
  'castle',
  'shrine',
  'hero_altar',
  'demon_barracks',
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
  demon: 'демонов',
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

const LOADING_TIPS: readonly string[] = [
  'Путь Кицунэ и Путь Они: благородные деяния даруют благословение Кицунэ (+20% к атаке и мир Эдуи), а путь Они усиливает демонов.',
  'Казармы Демонов и Алтарь Онидзюцу: заключив тёмный договор при Они ≥ 200, вы призовёте демонов Акрё, Дзёрогумо, Ондэко, Сууибу и Онидзюцу.',
  'Молитва у Святилища: отправьте жителей молиться к Алтарю, чтобы накапливать карму Кицунэ и взывать к божественной защите богини Суньмо.',
  'Мирные селяне и задания долины: помогайте нейтральным жителям ради золота, союзников и кармы Кицунэ — или совершайте набеги ради пути Они.',
  'Вращайте Ворота крепости клавишей [R] перед постройкой, чтобы точно вписать проход в стену и перекрыть путь вражеской коннице.',
  'Улучшения Алтаря Героев: изучайте закалку духа, мастерство легенды и вознесение Ками — они усиливают здоровье, броню, скорость и урон Героя.',
  'Дракон Кансай и воздушный полёт: парящий в небе дракон недосягаем для мечников и всадников — сбивайте его лучниками Юми, Тэппо или башнями.',
  'Экзорцизм Сохэев и Ямабуси: священные монахи наносят +45% очищающего урона по всем демонам и исцеляют раненых союзников на поле боя.',
];

export class HudController {
  private callbacks: HudCallbacks;
  private sound?: SoundEngine;
  private minimap: MinimapRenderer;

  // Root overlays & bars
  private loadingScreen = this.reqEl('loading-screen');
  private loadingBarFill = this.reqEl('loading-bar-fill');
  private loadingLabel = this.reqEl('loading-label');
  private loadingPct = document.getElementById('loading-pct');
  private loadingTip = document.getElementById('loading-tip');
  private loadingTipTimer: number | null = null;
  private loadingTipIndex = 0;
  private introSplash = document.getElementById('intro-splash');
  private mainMenuOverlay = this.reqEl('main-menu-overlay');
  private titleOverlay = this.reqEl('title-overlay');
  private mpOverlay = document.getElementById('mp-overlay');
  private topBar = this.reqEl('top-bar');
  private brushBar = this.reqEl('brush-bar');
  private sunmoPeaceBanner = document.getElementById('sunmo-peace-banner');
  private sunmoPeaceText = document.getElementById('sunmo-peace-text');
  private questTracker = document.getElementById('quest-tracker');
  private questTrackerToggle = document.getElementById('quest-tracker-toggle');
  private questTrackerArrow = document.getElementById('quest-tracker-arrow');
  private questTrackerList = document.getElementById('quest-tracker-list');
  private questDialogOverlay = document.getElementById('quest-dialog-overlay');
  private questDialogBadge = document.getElementById('quest-dialog-badge');
  private questDialogSpeaker = document.getElementById('quest-dialog-speaker');
  private questDialogTitle = document.getElementById('quest-dialog-title');
  private questDialogBody = document.getElementById('quest-dialog-body');
  private btnQuestDialogFocus = document.getElementById('btn-quest-dialog-focus');
  private btnQuestDialogAccept = document.getElementById('btn-quest-dialog-accept') as HTMLButtonElement | null;
  private btnQuestDialogOk = document.getElementById('btn-quest-dialog-ok');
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
  private sunmoBtn: HTMLButtonElement | null = null;
  private sunmoCdEl: HTMLElement | null = null;
  private sunmoSubEl: HTMLElement | null = null;
  private hoveredBrushPower: BrushPowerId | null = null;
  private activeBrushPower: BrushPowerId | null = null;
  private lastBrushBarSig = '';
  private lastQuestTrackerSig = '';
  private lastDialogId: number | null = null;
  private currentDialogTargetPos: { x: number; z: number } | null = null;
  private currentPeasantQuestId: number | null = null;
  private localTeam: TeamId = 0;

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
  private cfgPlayerCount = document.getElementById('cfg-player-count') as HTMLSelectElement | null;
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

  // FPS & Ping pills + Kitsune vs Oni Visual Vertical-Bar Karma UI
  private hudFpsEl = document.getElementById('hud-fps');
  private hudPingEl = document.getElementById('hud-ping');
  private karmaModalOverlay = document.getElementById('karma-modal-overlay');
  private karmaDockKFill = document.getElementById('karma-dock-k-fill');
  private karmaDockOFill = document.getElementById('karma-dock-o-fill');
  private karmaDockKVal = document.getElementById('karma-dock-k-val');
  private karmaDockOVal = document.getElementById('karma-dock-o-val');
  private karmaModalKNum = document.getElementById('karma-modal-k-num');
  private karmaModalONum = document.getElementById('karma-modal-o-num');
  private karmaModalKFill = document.getElementById('karma-modal-k-fill');
  private karmaModalOFill = document.getElementById('karma-modal-o-fill');
  private lastKarmaSig = '';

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
  private introAutoTimerId: number | null = null;
  private introLeaveTimerId: number | null = null;
  private introCleanupListeners: (() => void) | null = null;
  private lastMpLobbyView: MpLobbyView | null = null;
  private switchMpTab: ((mode: 'host' | 'join') => void) | null = null;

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
    this.initQuestUi();
    this.initKarmaUi();
    this.initMultiplayerUi();
    this.initEndgameModal();
    this.initHotkeys();
  }

  public setFps(fps: number): void {
    if (!this.hudFpsEl) return;
    const rounded = Math.max(1, Math.round(fps));
    this.hudFpsEl.textContent = `${rounded} FPS`;
    this.hudFpsEl.classList.toggle('fps-high', rounded >= 55);
    this.hudFpsEl.classList.toggle('fps-mid', rounded >= 35 && rounded < 55);
    this.hudFpsEl.classList.toggle('fps-low', rounded < 35);
  }

  public setNetworkPing(rttMs: number | null, syncHz?: number): void {
    if (!this.hudPingEl) return;
    if (rttMs === null || !Number.isFinite(rttMs)) {
      this.hudPingEl.hidden = true;
      return;
    }
    const rounded = Math.max(1, Math.round(rttMs));
    this.hudPingEl.hidden = false;
    const isGood = rounded <= 70;
    const isMid = rounded > 70 && rounded <= 160;
    const isHigh = rounded > 160;
    this.hudPingEl.classList.toggle('fps-high', isGood);
    this.hudPingEl.classList.toggle('fps-mid', isMid);
    this.hudPingEl.classList.toggle('fps-low', isHigh);
    const icon = isGood ? '🟢' : isMid ? '🟡' : '🔴';
    const suffix = isHigh ? ' · Авто' : '';
    this.hudPingEl.textContent = `${icon} ${rounded} мс${suffix}`;
    this.hudPingEl.title = syncHz
      ? `Пинг сети: ${rounded} мс · Синхронизация: ${syncHz} Гц`
      : `Пинг сети: ${rounded} мс`;
  }

  private initKarmaUi(): void {
    const openBtn = document.getElementById('btn-open-karma');
    const closeBtn = document.getElementById('btn-karma-close');
    openBtn?.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      if (this.karmaModalOverlay) {
        this.karmaModalOverlay.hidden = false;
        this.lastKarmaSig = '';
        this.markDirty();
      }
    });
    closeBtn?.addEventListener('click', () => {
      this.sound?.playUiClick();
      if (this.karmaModalOverlay) this.karmaModalOverlay.hidden = true;
    });
    this.karmaModalOverlay?.addEventListener('click', (e) => {
      if (this.karmaModalOverlay && e.target === this.karmaModalOverlay) {
        this.sound?.playUiClick();
        this.karmaModalOverlay.hidden = true;
      }
    });
  }

  private updateKarmaUi(player: PlayerState): void {
    const align = Math.round(player.alignment ?? 0);
    const kVal = Math.max(0, align);
    const oVal = Math.max(0, -align);
    const modalOpen = this.karmaModalOverlay ? !this.karmaModalOverlay.hidden : false;
    const sig = `${kVal}|${oVal}|${modalOpen}`;
    if (sig === this.lastKarmaSig) return;
    this.lastKarmaSig = sig;

    const kPct = `${Math.min(100, (kVal / 500) * 100).toFixed(1)}%`;
    const oPct = `${Math.min(100, (oVal / 500) * 100).toFixed(1)}%`;

    if (this.karmaDockKFill) this.karmaDockKFill.style.height = kPct;
    if (this.karmaDockOFill) this.karmaDockOFill.style.height = oPct;
    if (this.karmaDockKVal) this.karmaDockKVal.textContent = `${kVal}`;
    if (this.karmaDockOVal) this.karmaDockOVal.textContent = `${oVal}`;

    if (modalOpen && this.karmaModalOverlay) {
      if (this.karmaModalKNum) this.karmaModalKNum.textContent = `${kVal}`;
      if (this.karmaModalONum) this.karmaModalONum.textContent = `${oVal}`;
      if (this.karmaModalKFill) this.karmaModalKFill.style.height = kPct;
      if (this.karmaModalOFill) this.karmaModalOFill.style.height = oPct;

      const rows = this.karmaModalOverlay.querySelectorAll<HTMLElement>('.karma-tier-row');
      rows.forEach((row) => {
        const side = row.dataset['side'];
        const tier = Number(row.dataset['tier'] ?? '0');
        const active = side === 'kitsune' ? kVal >= tier : oVal >= tier;
        row.classList.toggle('is-reached', active);
      });
    }
  }

  public setLocalTeam(team: TeamId): void {
    this.localTeam = team;
    this.minimap.setLocalTeam(team);
    this.lastTopBarSig = '';
    this.lastBrushBarSig = '';
    this.lastSelectionSig = '';
    this.lastCommandGridSig = '';
    this.markDirty();
  }

  public setLoadingProgress(pct: number, label: string): void {
    const clamped = Math.max(0, Math.min(100, pct));
    this.loadingBarFill.style.width = `${clamped.toFixed(1)}%`;
    if (this.loadingPct) {
      this.loadingPct.textContent = `${Math.round(clamped)}%`;
    }
    this.loadingLabel.textContent = label;
    this.loadingScreen.hidden = false;

    if (this.loadingTip && this.loadingTipTimer === null) {
      this.loadingTipIndex = Math.floor(Math.random() * LOADING_TIPS.length);
      this.loadingTip.textContent = LOADING_TIPS[this.loadingTipIndex] ?? '';
      this.loadingTipTimer = window.setInterval(() => {
        if (this.loadingScreen.hidden) return;
        this.loadingTipIndex = (this.loadingTipIndex + 1) % LOADING_TIPS.length;
        if (this.loadingTip) {
          this.loadingTip.textContent = LOADING_TIPS[this.loadingTipIndex] ?? '';
        }
      }, 3600);
    }
  }

  public hideLoading(): void {
    this.loadingScreen.hidden = true;
    if (this.loadingTipTimer !== null) {
      window.clearInterval(this.loadingTipTimer);
      this.loadingTipTimer = null;
    }
  }

  public showIntroSplash(onComplete?: () => void): void {
    const el = this.introSplash;
    if (!el) {
      onComplete?.();
      return;
    }

    this.clearIntroSplashState();
    el.classList.remove('is-leaving');
    el.hidden = false;
    void el.offsetWidth;

    let dismissed = false;
    const finishNow = (fromUser: boolean): void => {
      if (dismissed) return;
      dismissed = true;
      this.clearIntroSplashState();

      if (fromUser) {
        this.sound?.unlock();
        this.sound?.playUiClick();
      }

      el.classList.add('is-leaving');
      this.introLeaveTimerId = window.setTimeout(() => {
        el.hidden = true;
        el.classList.remove('is-leaving');
        this.introLeaveTimerId = null;
        onComplete?.();
      }, 680);
    };

    const onClick = (): void => {
      finishNow(true);
    };
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.repeat) return;
      if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
      }
      finishNow(true);
    };

    el.addEventListener('click', onClick);
    window.addEventListener('keydown', onKeyDown, true);
    this.introCleanupListeners = () => {
      el.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKeyDown, true);
    };

    this.introAutoTimerId = window.setTimeout(() => {
      finishNow(false);
    }, 5500);
  }

  public hideIntroSplash(): void {
    this.clearIntroSplashState();
    if (this.introSplash) {
      this.introSplash.classList.remove('is-leaving');
      this.introSplash.hidden = true;
    }
  }

  private clearIntroSplashState(): void {
    if (this.introAutoTimerId !== null) {
      window.clearTimeout(this.introAutoTimerId);
      this.introAutoTimerId = null;
    }
    if (this.introLeaveTimerId !== null) {
      window.clearTimeout(this.introLeaveTimerId);
      this.introLeaveTimerId = null;
    }
    if (this.introCleanupListeners) {
      this.introCleanupListeners();
      this.introCleanupListeners = null;
    }
  }

  public showMainMenu(): void {
    this.endgameShown = false;
    this.endgameOverlay.hidden = true;
    this.titleOverlay.hidden = true;
    if (this.mpOverlay) this.mpOverlay.hidden = true;
    this.topBar.hidden = true;
    this.brushBar.hidden = true;
    if (this.sunmoPeaceBanner) this.sunmoPeaceBanner.hidden = true;
    if (this.questTracker) this.questTracker.hidden = true;
    if (this.questDialogOverlay) this.questDialogOverlay.hidden = true;
    if (this.karmaModalOverlay) this.karmaModalOverlay.hidden = true;
    this.bottomHud.hidden = true;
    this.trainingPanel.hidden = true;
    this.activeBrushPower = null;
    this.hideTimeBanner();
    document.body.classList.add('is-menu-open');
    this.hideTooltip();
    this.mainMenuOverlay.hidden = false;
  }

  public showTitleScreen(): void {
    this.hideIntroSplash();
    this.endgameShown = false;
    this.endgameOverlay.hidden = true;
    this.mainMenuOverlay.hidden = true;
    if (this.mpOverlay) this.mpOverlay.hidden = true;
    this.topBar.hidden = true;
    this.brushBar.hidden = true;
    if (this.sunmoPeaceBanner) this.sunmoPeaceBanner.hidden = true;
    if (this.questTracker) this.questTracker.hidden = true;
    if (this.questDialogOverlay) this.questDialogOverlay.hidden = true;
    if (this.karmaModalOverlay) this.karmaModalOverlay.hidden = true;
    this.bottomHud.hidden = true;
    this.trainingPanel.hidden = true;
    this.activeBrushPower = null;
    this.hideTimeBanner();
    document.body.classList.add('is-menu-open');
    this.hideTooltip();
    this.titleOverlay.hidden = false;
  }

  public showMultiplayerModal(): void {
    this.hideIntroSplash();
    this.endgameShown = false;
    this.endgameOverlay.hidden = true;
    this.mainMenuOverlay.hidden = true;
    this.titleOverlay.hidden = true;
    this.topBar.hidden = true;
    this.brushBar.hidden = true;
    if (this.sunmoPeaceBanner) this.sunmoPeaceBanner.hidden = true;
    if (this.questTracker) this.questTracker.hidden = true;
    if (this.questDialogOverlay) this.questDialogOverlay.hidden = true;
    if (this.karmaModalOverlay) this.karmaModalOverlay.hidden = true;
    this.bottomHud.hidden = true;
    this.trainingPanel.hidden = true;
    this.activeBrushPower = null;
    this.hideTimeBanner();
    document.body.classList.add('is-menu-open');
    this.hideTooltip();
    this.prefillJoinAddressIfRemote();
    if (this.mpOverlay) this.mpOverlay.hidden = false;
    void this.refreshOpenRooms();
  }

  public openMultiplayerInvite(roomCode: string): void {
    const cleanCode = roomCode.trim();
    this.showMultiplayerModal();
    this.switchMpTab?.('join');

    const joinAddrInput = document.getElementById('mp-join-addr') as HTMLInputElement | null;
    const joinRoomInput = document.getElementById('mp-join-room') as HTMLInputElement | null;
    const joinNameInput = document.getElementById('mp-join-name') as HTMLInputElement | null;

    if (joinAddrInput) {
      joinAddrInput.value = window.location.origin;
    }
    if (joinRoomInput) {
      joinRoomInput.value = cleanCode;
    }
    if (joinNameInput) {
      joinNameInput.focus();
      joinNameInput.select();
    }
    this.setMpStatus(
      `Вас пригласили в комнату ${cleanCode}! Введите имя и нажмите «Подключиться».`,
      'ok'
    );
  }

  private prefillJoinAddressIfRemote(): void {
    const joinAddrInput = document.getElementById('mp-join-addr') as HTMLInputElement | null;
    if (!joinAddrInput) return;
    if (
      window.location.hostname &&
      window.location.hostname !== '127.0.0.1' &&
      window.location.hostname !== 'localhost' &&
      (!joinAddrInput.value || joinAddrInput.value === '127.0.0.1:7777')
    ) {
      joinAddrInput.value = window.location.origin;
    }
  }

  public hideTitleScreen(mode: GameMode = 'skirmish'): void {
    this.hideIntroSplash();
    this.currentMode = mode;
    this.endgameShown = false;
    this.endgameOverlay.hidden = true;
    this.mainMenuOverlay.hidden = true;
    this.titleOverlay.hidden = true;
    if (this.mpOverlay) this.mpOverlay.hidden = true;
    document.body.classList.remove('is-menu-open');
    this.topBar.hidden = false;
    this.brushBar.hidden = false;
    if (this.questTracker) this.questTracker.hidden = false;
    if (this.questDialogOverlay) this.questDialogOverlay.hidden = true;
    this.bottomHud.hidden = false;
    this.trainingPanel.hidden = mode !== 'training';
    this.minimap.invalidateTerrain();
    this.lastTopBarSig = '';
    this.lastBrushBarSig = '';
    this.lastQuestTrackerSig = '';
    this.lastDialogId = null;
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
    selectedAnimalId: number | null = null,
    selectedResourceId: number | null = null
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

    const player = snapshot.players[this.localTeam] ?? snapshot.players[0];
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
    this.updateKarmaUi(player);
    this.updateBrushBar(snapshot, player);
    this.updateSunmoPeaceBanner(snapshot);
    this.updateQuestTracker(snapshot);
    this.updateQuestDialog(snapshot);
    this.updateSelectionPanel(snapshot, player, selectedAnimalId, selectedResourceId);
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
        const player = this.lastSnapshot?.players[this.localTeam] ?? this.lastSnapshot?.players[0];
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

    // 4th Celestial Seal: Gift of Goddess Sunmo (Дар Суньмо — 30s global peace, 3-min CD)
    const sBtn = document.createElement('button');
    sBtn.type = 'button';
    sBtn.id = 'btn-sunmo-gift';
    sBtn.className = 'brush-btn brush-btn-sunmo is-locked';
    sBtn.title = 'Дар Суньмо [P]: 30с никто на карте не может никого атаковать (кроме охоты на зверей). Перезарядка 3 мин. Награда племени Эдуя.';

    const sIcon = document.createElement('div');
    sIcon.className = 'brush-icon-wrap';
    sIcon.style.borderColor = '#47f0d6';
    const sGlyph = document.createElement('span');
    sGlyph.className = 'brush-icon-fallback';
    sGlyph.textContent = '🕊';
    sIcon.appendChild(sGlyph);

    const sMeta = document.createElement('div');
    sMeta.className = 'brush-meta';
    const sName = document.createElement('span');
    sName.className = 'brush-name';
    sName.textContent = '🕊 Дар Суньмо 孫母';
    const sSub = document.createElement('span');
    sSub.className = 'brush-sub';
    sSub.innerHTML = '<span class="brush-hotkey-pill">[P]</span><span>Квест Эдуя</span>';
    sMeta.append(sName, sSub);

    const sCd = document.createElement('div');
    sCd.className = 'brush-cd-overlay';
    sCd.hidden = true;

    sBtn.append(sIcon, sMeta, sCd);
    sBtn.addEventListener('click', () => {
      this.sound?.unlock();
      this.callbacks.onCastSunmoGift?.();
      this.markDirty();
    });
    this.brushBar.appendChild(sBtn);
    this.sunmoBtn = sBtn;
    this.sunmoCdEl = sCd;
    this.sunmoSubEl = sSub;
  }

  private triggerBrushSelection(powerId: BrushPowerId): void {
    const player = this.lastSnapshot?.players[this.localTeam] ?? this.lastSnapshot?.players[0];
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

  private updateBrushBar(snapshot: SimSnapshot, player: PlayerState): void {
    const spirit = Math.floor(player.spirit ?? 0);
    const isTraining = this.currentMode === 'training';
    const sunmoUnlocked = isTraining || Boolean(player.sunmoGiftUnlocked);
    const sunmoCd = Math.ceil(Math.max(0, player.sunmoGiftCooldown ?? 0));
    const sunmoActive = Math.ceil(Math.max(0, snapshot.sunmoPeaceTimer ?? 0));
    const sig =
      BRUSH_POWER_LIST.map((p) => {
        const cd = Math.ceil(player.brushCooldowns?.[p.id] ?? 0);
        const can = cd <= 0 && (isTraining || spirit >= p.spiritCost);
        return `${p.id}:${cd}:${can}:${this.activeBrushPower === p.id}`;
      }).join('|') + `|sunmo:${sunmoUnlocked}:${sunmoCd}:${sunmoActive}`;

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

    if (this.sunmoBtn && this.sunmoCdEl && this.sunmoSubEl) {
      this.sunmoBtn.classList.toggle('is-locked', !sunmoUnlocked);
      this.sunmoBtn.classList.toggle('is-sunmo-active', sunmoActive > 0);
      this.sunmoBtn.classList.toggle('is-disabled', !sunmoUnlocked || sunmoCd > 0);
      if (!sunmoUnlocked) {
        this.sunmoSubEl.innerHTML = '<span class="brush-hotkey-pill">[P]</span><span>🔒 Квест Эдуя</span>';
        this.sunmoCdEl.hidden = true;
      } else if (sunmoActive > 0) {
        this.sunmoSubEl.innerHTML = `<span class="brush-hotkey-pill">[P]</span><span>Мир: ${sunmoActive}с</span>`;
        this.sunmoCdEl.hidden = true;
      } else if (sunmoCd > 0) {
        this.sunmoSubEl.innerHTML = `<span class="brush-hotkey-pill">[P]</span><span>30с мир</span>`;
        const pct = Math.max(0, Math.min(100, Math.round((sunmoCd / 180) * 100)));
        this.sunmoCdEl.hidden = false;
        this.sunmoCdEl.style.setProperty('--cd-pct', `${pct}%`);
        this.sunmoCdEl.textContent = `${sunmoCd}с`;
      } else {
        this.sunmoSubEl.innerHTML = '<span class="brush-hotkey-pill">[P]</span><span>Готов · 30с</span>';
        this.sunmoCdEl.hidden = true;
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

    document.getElementById('btn-menu-mp')?.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.callbacks.onOpenMultiplayer?.();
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
      gate: 'Ворота',
      castle: 'Замок',
      hero_altar: 'Алтарь',
      demon_barracks: 'Демоны',
    };
    this.sandboxBuildingsGrid.innerHTML = '';
    this.sandboxBuildBtns.clear();
    for (const bStats of BUILDING_LIST) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className =
        bStats.kind === 'hero_altar' || bStats.kind === 'demon_barracks'
          ? 'sandbox-icon-btn is-hero'
          : 'sandbox-icon-btn';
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
      hero_dzumamoto: 'Дзумамото',
      hero_shiro: 'Широ',
      demon_akuryo: 'Акрё',
      demon_jorogumo: 'Дзёрогумо',
      demon_ondeko: 'Ондэко',
      demon_suuiba: 'Сууиба',
      kansai_dragon: 'Кансай',
      terracotta_warrior: 'Терракота',
      quest_samurai: 'Ронин',
      quest_wife: 'Пленница',
      bandit_raider: 'Бандит',
      edoia_villager: 'Эдуя',
      shumon_rider: 'Шумон',
      peaceful_peasant: 'Житель',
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
      btn.className = uStats.isAltarHero ? 'sandbox-icon-btn is-hero' : 'sandbox-icon-btn';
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

    document.getElementById('btn-sandbox-kitsune')?.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playBrushSelect();
      this.callbacks.onSandboxAdjustKarma?.(100);
      this.markDirty();
    });

    document.getElementById('btn-sandbox-oni')?.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playBrushSelect();
      this.callbacks.onSandboxAdjustKarma?.(-100);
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
    const rawPlayers = Number(this.cfgPlayerCount?.value ?? 2);
    const playerCount = (rawPlayers >= 2 && rawPlayers <= 5 ? Math.floor(rawPlayers) : 2) as PlayerCount;

    return {
      mode: 'skirmish',
      playerCiv: this.selectedPlayerCiv,
      aiCiv: (this.cfgAiCiv.value as CivId) || 'takeda',
      playerCount,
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
    const isVictory = snapshot.winner === this.localTeam;
    const card = this.endgameOverlay.querySelector('.endgame-card');
    if (card) {
      card.classList.toggle('is-defeat', !isVictory);
    }

    const player = snapshot.players[this.localTeam] ?? snapshot.players[0];
    const winnerPlayer = snapshot.winner !== null ? snapshot.players[snapshot.winner] : snapshot.players[1];
    const rivalName = winnerPlayer && winnerPlayer.team !== player.team ? CIVS[winnerPlayer.civ].name : 'соперников';

    this.endgameCrest.textContent = isVictory ? '☀' : '🌑';
    this.endgameTitle.textContent = isVictory ? 'ПОБЕДА · 勝利' : 'ПОРАЖЕНИЕ · 敗北';
    this.endgameSubtitle.textContent = isVictory
      ? `${CIVS[player.civ].name} (${CIVS[player.civ].kanji}) объединил земли под знаменем восходящего солнца!`
      : `Владения ${CIVS[player.civ].name} пали под натиском ${rivalName}.`;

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
        (this.introSplash && !this.introSplash.hidden) ||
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
        if (this.karmaModalOverlay && !this.karmaModalOverlay.hidden) {
          e.preventDefault();
          this.sound?.playUiClick();
          this.karmaModalOverlay.hidden = true;
          return;
        }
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

      // Do not trigger Q/E/R command grid hotkeys while rotating a Wall or Gate placement preview!
      if (
        (this.lastActiveBuildKind === 'wall' || this.lastActiveBuildKind === 'gate') &&
        (e.code === 'KeyQ' || e.code === 'KeyE' || e.code === 'KeyR')
      ) {
        return;
      }

      const upper = e.key.toUpperCase();
      const idx = HOTKEYS.indexOf(upper as (typeof HOTKEYS)[number]);
      if (idx === -1) return;

      const slot = this.currentSlots[idx];
      if (!slot || slot.hotkey === 'Del') return;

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
        u.team === this.localTeam &&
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
    this.resWood.classList.toggle('is-debt', wood < 0);
    this.resFood.textContent = `${food}`;
    this.resFood.classList.toggle('is-debt', food < 0);
    this.resGold.textContent = `${gold}`;
    this.resGold.classList.toggle('is-debt', gold < 0);
    this.resStone.textContent = `${stone}`;
    this.resStone.classList.toggle('is-debt', stone < 0);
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
    selectedAnimalId: number | null = null,
    selectedResourceId: number | null = null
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

      const selectedResource =
        selectedResourceId !== null
          ? (snapshot.resources.find((r) => r.id === selectedResourceId && !r.depleted) ?? null)
          : null;
      if (selectedResource) {
        const sig = `r:${selectedResource.id}:${Math.ceil(selectedResource.amount)}/${Math.ceil(selectedResource.maxAmount)}`;
        if (sig === this.lastSelectionSig) return;
        this.lastSelectionSig = sig;
        this.selectionEmpty.hidden = true;
        this.selectionSingle.hidden = false;
        this.selectionMulti.hidden = true;
        this.renderSingleResource(selectedResource);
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

  private renderSingleResource(res: ResourceNode): void {
    this.selectionSingle.classList.remove('is-hero');
    const RESOURCE_LORE: Record<
      ResourceNode['kind'],
      { name: string; kanji: string; hanko: string; color: string; desc: string }
    > = {
      tree_sakura: {
        name: 'Священная Сакура',
        kanji: '桜木',
        hanko: '桜',
        color: '#d96b92',
        desc: 'Цветущее дерево сакуры — символ весны и источник крепкой древесины для строительства домов и осадных орудий. Отправьте крестьянина (ПКМ) для рубки.',
      },
      tree_bamboo: {
        name: 'Бамбуковая роща',
        kanji: '竹林',
        hanko: '竹',
        color: '#2e8f4e',
        desc: 'Густой горный бамбук, из которого мастера делают древки копий яри, луки юми и лёгкие постройки клана. Отправьте крестьянина (ПКМ) для заготовки.',
      },
      tree_maple: {
        name: 'Алый клён Момидзи',
        kanji: '紅葉',
        hanko: '楓',
        color: '#c9461e',
        desc: 'Багряный осенний клён Синсю — ценится плотниками за плотную, упругую древесину. Отправьте крестьянина (ПКМ) для добычи дерева.',
      },
      tree_pine: {
        name: 'Горная сосна Мацу',
        kanji: '松木',
        hanko: '松',
        color: '#2b6b46',
        desc: 'Могучая вечнозелёная сосна. Даёт прочные брёвна для крепостных стен, сторожевых башен и замков. Отправьте крестьянина (ПКМ) для рубки.',
      },
      gold_mine: {
        name: 'Золотая жила Кобан',
        kanji: '金山',
        hanko: '金',
        color: '#d9a426',
        desc: 'Богатая золотая порода, необходимая для найма элитных самураев, монахов, Героев в Алтаре и перехода в новые эпохи. Отправьте крестьянина (ПКМ).',
      },
      stone_mine: {
        name: 'Каменный карьер Иси',
        kanji: '石山',
        hanko: '石',
        color: '#6b7582',
        desc: 'Залежи крепкого горного гранита для возведения неприступных стен, башен, Замков Тэнсю и Алтарей Героев. Отправьте крестьянина (ПКМ).',
      },
      berry_bush: {
        name: 'Дикие ягоды и плоды',
        kanji: '木実',
        hanko: '実',
        color: '#a82e4a',
        desc: 'Плодоносные лесные кустарники — быстрый начальный источник пищи для найма крестьян и первых отрядов. Отправьте крестьянина (ПКМ) для сбора.',
      },
    };
    const info = RESOURCE_LORE[res.kind];
    this.setImgWithFallback(this.selPortraitImg, this.selPortraitFallback, undefined, info.hanko);
    this.selTeamTag.style.background = info.color;
    if (this.selHankoStamp) {
      this.selHankoStamp.textContent = info.hanko;
    }
    this.updateHpBar(Math.max(0, res.amount), Math.max(1, res.maxAmount));
    this.selName.textContent = info.name;
    this.selSub.textContent = `${info.kanji} · Природный ресурс`;
    const statsSig = `sr:${res.id}:${Math.ceil(res.amount)}`;
    if (statsSig !== this.lastSelStatsSig) {
      this.lastSelStatsSig = statsSig;
      this.selStatsRow.innerHTML = [
        `<span class="stat-badge">Ресурс: <strong>${RESOURCE_LABELS[res.resourceKind]}</strong></span>`,
        `<span class="stat-badge">Осталось: <strong>${Math.ceil(res.amount)} / ${Math.ceil(res.maxAmount)}</strong></span>`,
      ].join('');
      this.selExtraRow.innerHTML = `<div class="sel-unit-desc">${info.desc}</div>`;
    }
    this.selQueueWrap.hidden = true;
  }

  private renderSingleAnimal(animal: AnimalEntity, snapshot: SimSnapshot): void {
    this.selectionSingle.classList.remove('is-hero');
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

    this.selName.textContent =
      animal.isHostile && animal.kind === 'fox' ? 'Дикий хищник · 野獣' : lore.name;
    const stateLabel = animal.dead
      ? 'Побеждён'
      : animal.animState === 'Attack'
        ? 'В бою'
        : animal.animState === 'Run'
          ? 'Преследует'
          : animal.animState === 'Walk'
            ? 'Патрулирует'
            : animal.isHostile && animal.kind === 'fox'
              ? 'Враждебный зверь'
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
    this.selectionSingle.classList.toggle('is-hero', Boolean(stats.isAltarHero));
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
      ? stats.kind === 'hero_dzumamoto'
        ? 'Дзумамото'
        : stats.kind === 'hero_shiro'
          ? 'Широ и Кансай'
          : stats.name
      : unit.isDemonCopy
        ? `🔥 Демонический ${stats.name}`
        : stats.name;
    const isSpiritHero = stats.heroPrimaryAttr === 'spirit';
    const isSteelHero = stats.heroPrimaryAttr === 'steel';
    this.selSub.textContent =
      unit.possessedByTeam !== undefined
        ? `Одержим духом Акрё (${Math.ceil(unit.possessedTimer ?? 15)}с)!`
        : stats.isAltarHero
          ? `Ур. ${unit.heroLevel ?? 1} · ${isSpiritHero ? 'Посланник Солнца ☀' : isSteelHero ? 'Всадник Дракона 🐉' : 'Герой Огня 🔥'}`
          : unit.kind === 'kansai_dragon'
            ? `Свободный полёт · Сплеш-огонь (${Math.ceil(unit.summonTimer ?? 0)}с)`
            : unit.isDemonCopy
              ? `Демоническая копия · Аура Огня и Иммунитет к Огню`
              : stats.civOnly
                ? `Уникальный отряд · ${CIVS[stats.civOnly].name}`
                : `${TEAM_COLORS[unit.team].label}`;

    const heroSig = stats.isAltarHero
      ? `:${unit.heroLevel ?? 1}:${Math.floor(unit.heroMana ?? 0)}:${Math.floor(unit.heroXp ?? 0)}:${(unit.flyingTimer ?? 0) > 0 ? 1 : 0}:${(unit.shiroDismountedTimer ?? 0) > 0 ? 1 : 0}`
      : unit.kind === 'kansai_dragon'
        ? `:k${Math.ceil(unit.summonTimer ?? 0)}`
        : '';
    const statusFlags =
      ((unit.stealthTimer ?? 0) > 0 ? 1 : 0) |
      ((unit.invulnerableTimer ?? 0) > 0 ? 2 : 0) |
      ((unit.solarBuffTimer ?? 0) > 0 ? 4 : 0) |
      ((unit.regenOrbTimer ?? 0) > 0 ? 8 : 0) |
      ((unit.curseTimer ?? 0) > 0 ? 16 : 0) |
      (unit.isDemonCopy ? 32 : 0) |
      (unit.possessedByTeam !== undefined ? 64 : 0) |
      ((unit.poisonTimer ?? 0) > 0 ? 128 : 0) |
      ((unit.danceTranceTimer ?? 0) > 0 ? 256 : 0);
    const align = Math.round(player.alignment ?? 0);
    const karmaTier = align >= 400 ? 4 : align <= -400 ? -4 : align <= -200 ? -2 : 0;
    const statsSig = `su:${unit.id}:${unit.kind}:${unit.team}:${player.age}:${techSig}${heroSig}:${statusFlags}:${karmaTier}`;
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
          `<span class="stat-badge" style="${!isSpiritHero && !isSteelHero ? 'border-color:#c93214;color:#a82008' : ''}">🔥 Огонь: <strong>${(unit.heroAttrFire ?? 24).toFixed(0)}</strong></span>`
        );
        badges.push(
          `<span class="stat-badge" style="${isSteelHero ? 'border-color:#158f6a;color:#0b6147' : ''}">⚔ Сталь: <strong>${(unit.heroAttrSteel ?? 18).toFixed(0)}</strong></span>`
        );
        badges.push(
          `<span class="stat-badge" style="${isSpiritHero ? 'border-color:#c88a12;color:#8a5600' : ''}">☀ Дух: <strong>${(unit.heroAttrSpirit ?? 16).toFixed(0)}</strong></span>`
        );
        badges.push(
          `<span class="stat-badge" style="border-color:#2669bd;color:#124a94">Мана: <strong>${Math.floor(unit.heroMana ?? 140)}/${unit.heroMaxMana ?? 140}</strong></span>`
        );
        badges.push(
          `<span class="stat-badge">Опыт: <strong>${Math.floor(unit.heroXp ?? 0)}/${unit.heroXpNext ?? 120}</strong></span>`
        );
      }
      if ((unit.flyingTimer ?? 0) > 0 || unit.kind === 'kansai_dragon') {
        badges.push(`<span class="stat-badge" style="border-color:#158f6a;color:#0b6147">🐉 Полёт над преградами</span>`);
      }
      if ((unit.shiroDismountedTimer ?? 0) > 0) {
        badges.push(`<span class="stat-badge" style="border-color:#d47812;color:#994400">🏹 Пеший (${Math.ceil(unit.shiroDismountedTimer ?? 0)}с)</span>`);
      }
      if ((unit.invulnerableTimer ?? 0) > 0) {
        badges.push(`<span class="stat-badge" style="border-color:#d49a12;color:#8a5a00">☀ Неуязвим</span>`);
      }
      if ((unit.solarBuffTimer ?? 0) > 0) {
        badges.push(`<span class="stat-badge" style="border-color:#d47812;color:#994400">☀ +40% Солнце</span>`);
      }
      if ((unit.regenOrbTimer ?? 0) > 0) {
        badges.push(`<span class="stat-badge" style="border-color:#269960;color:#14663c">✨ Регенерация</span>`);
      }
      if ((unit.curseTimer ?? 0) > 0) {
        badges.push(`<span class="stat-badge" style="border-color:#7a2cc9;color:#521494">🌑 Проклятие -38%</span>`);
      }
      if (unit.isDemonCopy) {
        badges.push(`<span class="stat-badge" style="border-color:#c92414;color:#9e1006">🔥 Аура огня · Иммунитет</span>`);
      }
      if (unit.possessedByTeam !== undefined) {
        badges.push(`<span class="stat-badge" style="border-color:#8a1cff;color:#5a0bb8">👻 Одержим духом Акрё!</span>`);
      }
      if ((unit.poisonTimer ?? 0) > 0) {
        badges.push(`<span class="stat-badge" style="border-color:#26a65b;color:#116b36">☠ Яд Дзёрогумо</span>`);
      }
      if ((unit.danceTranceTimer ?? 0) > 0) {
        badges.push(`<span class="stat-badge" style="border-color:#d9264e;color:#910f2d">💃 Проклятый танец</span>`);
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
    if ((unit.poisonTimer ?? 0) > 0) {
      extras.push(`Отравлен (${Math.ceil(unit.poisonTimer ?? 0)}с)`);
    }
    if ((unit.danceTranceTimer ?? 0) > 0) {
      extras.push(`Танец Ондэко (${Math.ceil(unit.danceTranceTimer ?? 0)}с)`);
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
    this.selectionSingle.classList.remove('is-hero');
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
      ? b.team === NEUTRAL_TEAM_PEASANTS
        ? TEAM_COLORS[b.team].label
        : `${CIVS[b.civ].name} ${CIVS[b.civ].kanji}`
      : `Строится (${Math.floor(b.buildProgress * 100)}%)`;

    const foodCeil =
      b.kind === 'farm' ? 'inf' : b.foodRemaining !== undefined ? Math.ceil(b.foodRemaining) : '';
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
      if (b.kind === 'farm') {
        badges.push(
          `<span class="stat-badge">Запас риса: <strong>∞ Бесконечно</strong></span>`
        );
      } else if (b.foodRemaining !== undefined) {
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

    if (b.team === this.localTeam && b.queue.length > 0) {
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

    const items: Array<{ id: number; name: string; iconPath: string; hp: number; maxHp: number; isHero?: boolean }> =
      [];
    for (const u of units) {
      const s = UNITS[u.kind];
      items.push({ id: u.id, name: s.name, iconPath: s.iconPath, hp: u.hp, maxHp: u.maxHp, isHero: Boolean(s.isAltarHero) });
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
        card.className = it.isHero ? 'multi-card is-hero' : 'multi-card';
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
    const selectedPlayerUnits = snapshot.units.filter((u) => u.selected && u.hp > 0 && u.team === this.localTeam);
    const selectedPlayerBuildings = snapshot.buildings.filter(
      (b) => b.selected && b.hp > 0 && b.team === this.localTeam
    );

    const bannerSig = activeBuildKind ?? '';
    if (bannerSig !== this.lastBuildBannerSig) {
      this.lastBuildBannerSig = bannerSig;
      if (activeBuildKind !== null) {
        this.cmdBuildBanner.hidden = false;
        this.cmdBuildBanner.textContent =
          activeBuildKind === 'wall'
            ? 'Стена: тяните линию · Q / E / R — поворот · ПКМ/Esc — отмена'
            : activeBuildKind === 'gate'
              ? 'Ворота: Q / E / R — поворот · ЛКМ — поставить · ПКМ/Esc — отмена'
              : `Строим: ${BUILDINGS[activeBuildKind].name} (ПКМ/Esc — отмена)`;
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
    const oniScore = Math.max(0, -(player.alignment ?? 0));
    const hasDemonBarracks =
      this.lastSnapshot !== null &&
      this.lastSnapshot.buildings.some(
        (bld) => bld.team === player.team && bld.hp > 0 && bld.kind === 'demon_barracks'
      );
    for (let i = 0; i < list.length && i < 10; i++) {
      const kind = list[i];
      if (!kind) continue;
      const bStats = BUILDINGS[kind];
      const effCost = this.getEffectiveBuildingCost(kind, player);
      const ageOk = isTraining || player.age >= bStats.ageReq;
      const resOk = isTraining || this.canAfford(player.resources, effCost);
      const reqOni = bStats.requiredOniKarma ?? 0;
      const oniOk = reqOni <= 0 || oniScore >= reqOni;
      const covenantBlocked = kind === 'shrine' && hasDemonBarracks;

      const reqText = covenantBlocked
        ? '🔒 Недоступно при Казармах Демонов'
        : !oniOk
          ? `🔒 Они ≥ ${reqOni}`
          : !ageOk
            ? `Требуется: ${AGE_INFO[bStats.ageReq].roman} ${AGE_INFO[bStats.ageReq].name}`
            : undefined;
      const desc = !oniOk
        ? `Открывается при карме Демона Они ${reqOni} на второй шкале (сейчас ${Math.round(oniScore)}/${reqOni}). ${bStats.description}`
        : bStats.description;

      slots[i] = {
        key: `build:${kind}:${player.age}:${resOk}:${oniOk ? 'ok' : Math.floor(oniScore)}:${covenantBlocked}:${isTraining}:${activeBuildKind === kind}`,
        title: bStats.name,
        desc,
        hotkey: HOTKEYS[i] ?? '',
        iconPath: bStats.iconPath,
        glyph: kind === 'demon_barracks' ? '👹' : kind === 'gate' ? '🏯' : '⛩',
        shortLabel:
          kind === 'demon_barracks'
            ? 'Демоны'
            : kind === 'gate'
              ? 'Ворота'
              : bStats.name.split(' ')[0] ?? bStats.name,
        costs: effCost,
        reqText,
        statsText: `Прочность: ${bStats.hp} · Время: ${bStats.buildTime}с`,
        disabled: covenantBlocked || !ageOk || !oniOk || !resOk,
        locked: covenantBlocked || !ageOk || !oniOk,
        active: activeBuildKind === kind,
        onTrigger: () => this.callbacks.onBuildSelect(kind),
      };
    }

    if (activeBuildKind !== null) {
      const cancelIdx = list.length > 9 ? 10 : 9;
      slots[cancelIdx] = {
        key: 'cancel_build',
        title: 'Отменить строительство',
        desc: 'Снять чертёж постройки (также Esc или правый клик).',
        hotkey: HOTKEYS[cancelIdx],
        glyph: '✖',
        shortLabel: 'Отмена',
        onTrigger: () => this.callbacks.onCancelBuild(),
      };
    }

    if (!slots[10]) {
      slots[10] = {
        key: 'stop_units',
        title: 'Остановить',
        desc: 'Отменить текущий приказ выбранных крестьян.',
        hotkey: HOTKEYS[10],
        glyph: '✋',
        shortLabel: 'Стоп',
        onTrigger: () => this.callbacks.onStopUnits(),
      };
    }

    const nextPage = this.buildPage === 'econ' ? 'mil' : 'econ';
    slots[11] = {
      key: `page:${nextPage}`,
      title: nextPage === 'mil' ? 'Военные и Дух' : 'Экономика',
      desc:
        nextPage === 'mil'
          ? 'Додзё, стрельбище Кюдзё, конюшня Умая, башня Ягура, стена Исигаки, Замок Сёгуна, Святилище Дзиндзя, Алтарь Героев и Казармы Демонов.'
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

    // Dota 2-style Hero Ability Deck when selecting an Altar Hero (Demon Onijutsu & Dzumamoto)!
    if (units.length === 1 && first && UNITS[first.kind].isAltarHero) {
      const mana = Math.floor(first.heroMana ?? 0);
      const cds = first.heroSkillCooldowns ?? [0, 0, 0, 0];
      const heroSkills = getHeroSkills(first.kind);
      const isSunHero = first.kind === 'hero_dzumamoto';
      const isDragonHero = first.kind === 'hero_shiro';
      for (const sk of heroSkills) {
        const cdRem = Math.ceil(cds[sk.slot] ?? 0);
        const onCd = cdRem > 0;
        const lowMana = sk.manaCost > 0 && mana < sk.manaCost;
        const manaDesc = sk.manaCost > 0 ? `Мана: ${sk.manaCost}` : 'Без затрат маны';
        slots[sk.slot] = {
          key: `hero_sk:${first.id}:${first.kind}:${sk.slot}:${cdRem}:${lowMana ? 1 : 0}`,
          title: `${sk.name} [${sk.hotkey}]`,
          desc: `${sk.desc} · ${manaDesc} · Перезарядка: ${sk.cooldown}с.`,
          hotkey: sk.hotkey,
          iconPath: sk.iconPath,
          glyph: sk.isUltimate
            ? isSunHero
              ? '☀'
              : isDragonHero
                ? '🐉'
                : '👹'
            : isSunHero
              ? '✨'
              : isDragonHero
                ? '🏹'
                : '🔥',
          shortLabel: onCd ? `${cdRem}с` : sk.shortLabel,
          statsText: `${sk.isUltimate ? 'УЛЬТИМЕЙТ · ' : ''}${manaDesc} · Перезарядка: ${sk.cooldown}с`,
          bannerText: onCd
            ? `${cdRem}с`
            : sk.isUltimate
              ? `УЛЬТ ${sk.manaCost}`
              : sk.manaCost === 0
                ? `КД ${sk.cooldown}с`
                : `${sk.manaCost}МП`,
          isHeroFrame: Boolean(sk.isUltimate),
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
      return `Герой · ${UNITS[first.kind].name} (Ур. ${first.heroLevel ?? 1})`;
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

  private buildDemolishSlot(b: BuildingEntity, player: PlayerState): CommandSlot {
    const baseCost = this.getEffectiveBuildingCost(b.kind, player);
    const refundWood = Math.floor(baseCost.wood * 0.5);
    const refundFood = Math.floor(baseCost.food * 0.5);
    const refundGold = Math.floor(baseCost.gold * 0.5);
    const refundStone = Math.floor(baseCost.stone * 0.5);
    const refundParts: string[] = [];
    if (refundWood > 0) refundParts.push(`${refundWood} дерева`);
    if (refundFood > 0) refundParts.push(`${refundFood} риса`);
    if (refundGold > 0) refundParts.push(`${refundGold} золота`);
    if (refundStone > 0) refundParts.push(`${refundStone} камня`);
    const refundLine = refundParts.length > 0 ? refundParts.join(', ') : 'нет ресурсов';

    const tcCount =
      b.kind === 'town_center' && this.lastSnapshot
        ? this.lastSnapshot.buildings.filter(
            (x) => x.team === player.team && x.kind === 'town_center' && x.hp > 0
          ).length
        : 2;
    const isLastTc = b.kind === 'town_center' && tcCount <= 1;

    return {
      key: `demolish:${b.id}:${isLastTc}:${b.queue.length}`,
      title: 'Снести постройку [Del]',
      desc: `Снести выбранную постройку со штрафом 50% (возврат: ${refundLine}${b.queue.length > 0 ? ' + 100% очереди' : ''}).`,
      hotkey: 'Del',
      glyph: '🏚',
      shortLabel: 'Снести',
      reqText: isLastTc ? 'Нельзя снести последнюю Главную усадьбу!' : undefined,
      statsText: `Возврат (50%): ${refundLine}${b.queue.length > 0 ? ' · Очередь: 100%' : ''}`,
      disabled: isLastTc,
      isDanger: true,
      onTrigger: () => this.callbacks.onDemolishBuilding?.(b.id),
    };
  }

  private fillBuildingCommandSlots(
    slots: (CommandSlot | null)[],
    b: BuildingEntity,
    player: PlayerState
  ): string {
    const bStats = BUILDINGS[b.kind];

    if (!b.isConstructed) {
      slots[11] = this.buildDemolishSlot(b, player);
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

    const daimyoCount =
      snap !== null
        ? snap.units.filter((u) => u.team === player.team && u.hp > 0 && u.kind === 'daimyo').length +
          snap.buildings.reduce(
            (sum, bld) =>
              bld.team === player.team && bld.hp > 0
                ? sum + bld.queue.filter((q) => q.kind === 'unit' && q.id === 'daimyo').length
                : sum,
            0
          )
        : 0;

    const bReqOni = bStats.requiredOniKarma ?? 0;
    const oniScore = Math.max(0, -(player.alignment ?? 0));
    const oniSealed = bReqOni > 0 && !isTraining && oniScore < bReqOni;
    const hasDemonBarracks =
      snap !== null &&
      snap.buildings.some((bld) => bld.team === player.team && bld.hp > 0 && bld.kind === 'demon_barracks');

    for (const unitKind of bStats.trainableUnits) {
      if (cursor >= 12) break;
      const uStats = UNITS[unitKind];
      if (uStats.civOnly && uStats.civOnly !== player.civ) continue;
      const effCost = this.getEffectiveUnitCost(unitKind, player);
      const ageOk = isTraining || player.age >= uStats.ageReq;
      const resOk = isTraining || this.canAfford(player.resources, effCost);
      const popOk = player.population + uStats.popCost <= player.popCap;
      const heroBlocked = Boolean(uStats.isAltarHero && hasAltarHero);
      const daimyoBlocked = unitKind === 'daimyo' && daimyoCount >= 3;
      const isCovenantHeroLock =
        hasDemonBarracks && (unitKind === 'hero_dzumamoto' || unitKind === 'hero_shiro');
      const isCovenantMonkLock =
        hasDemonBarracks && (unitKind === 'sohei' || unitKind === 'uesugi_yamabushi');
      const covenantUnitBlocked = isCovenantHeroLock || isCovenantMonkLock;
      const curUnitCount =
        uStats.maxCount !== undefined && snap !== null
          ? snap.units.filter(
              (u) =>
                u.hp > 0 &&
                ((u.team === player.team && u.kind === unitKind) ||
                  (unitKind === 'demon_akuryo' && u.possessedByTeam === player.team))
            ).length +
            snap.buildings.reduce(
              (sum, bld) =>
                bld.team === player.team && bld.hp > 0
                  ? sum + bld.queue.filter((q) => q.kind === 'unit' && q.id === unitKind).length
                  : sum,
              0
            )
          : 0;
      const maxCountBlocked = uStats.maxCount !== undefined && curUnitCount >= uStats.maxCount;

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
        key: `train:${unitKind}:${ageOk}:${resOk}:${popOk}:${heroBlocked}:${daimyoBlocked}:${covenantUnitBlocked}:${maxCountBlocked}:${curUnitCount}:${oniSealed}:${queueCount}:${player.civ}`,
        title: titleText,
        desc: uStats.description,
        hotkey: HOTKEYS[cursor] ?? '',
        iconPath: uStats.iconPath,
        glyph:
          uStats.kind === 'hero_dzumamoto'
            ? '☀'
            : uStats.kind === 'hero_shiro'
              ? '🐉'
              : uStats.isAltarHero || uStats.armorClasses.includes('demon')
                ? '👹'
                : '⛩',
        shortLabel:
          unitKind === 'daimyo'
            ? `Даймё ${daimyoCount}/3`
            : uStats.maxCount !== undefined
              ? `${uStats.name.split(' ').pop() ?? uStats.name} ${curUnitCount}/${uStats.maxCount}`
              : uStats.name,
        costs: effCost,
        reqText: oniSealed
          ? `🔒 Запечатано: требуется карма Демона Они ≥ ${bReqOni}`
          : isCovenantHeroLock
            ? '🔒 Казарма Демонов: доступен только Онидзюцу'
            : isCovenantMonkLock
              ? '🔒 Недоступно при Казармах Демонов'
              : heroBlocked
                ? 'Герой уже призван (макс. 1 на клан)'
                : daimyoBlocked
                  ? 'Достигнут лимит Даймё (макс. 3 на клан)'
                  : maxCountBlocked
                    ? `Достигнут лимит (${curUnitCount}/${uStats.maxCount})`
                    : !ageOk
                      ? `Требуется: ${AGE_INFO[uStats.ageReq].roman} ${AGE_INFO[uStats.ageReq].name}`
                      : !popOk
                        ? 'Недостаточно жилья (постройте Дом минка)'
                        : undefined,
        statsText: `HP ${uStats.hp} · Атака ${uStats.attack} · Броня ${uStats.meleeArmor}/${uStats.pierceArmor}${uStats.maxCount !== undefined ? ` · Лимит: ${curUnitCount}/${uStats.maxCount}` : ''}${bonusSummary ? ` · ${bonusSummary}` : ''}`,
        disabled:
          oniSealed ||
          covenantUnitBlocked ||
          heroBlocked ||
          daimyoBlocked ||
          maxCountBlocked ||
          !ageOk ||
          !resOk ||
          !popOk,
        locked: oniSealed || covenantUnitBlocked || heroBlocked || daimyoBlocked || maxCountBlocked || !ageOk,
        isHeroFrame: Boolean(uStats.isAltarHero),
        queueCount: queueCount > 0 ? queueCount : undefined,
        progress: activeProgress,
        onTrigger: () => this.callbacks.onTrainUnit(b.id, unitKind),
      };
      cursor++;
    }

    // 2. Researchable technologies (place hero_altar upgrades cleanly in row 2 below the 3 hero cards)
    if (b.kind === 'hero_altar' && cursor < 4) {
      cursor = 4;
    }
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

    // 4. Castle Gate manual Lock / Unlock & Wall -> Gate conversion
    if (b.kind === 'gate') {
      const locked = Boolean(b.gateLocked);
      slots[0] = {
        key: `gate_lock:${b.id}:${locked}`,
        title: locked ? 'Открыть ворота' : 'Запереть ворота',
        desc: locked
          ? 'Снять засов: свои войска снова смогут свободно проходить через ворота, а враги будут остановлены.'
          : 'Намертво запереть ворота: никто не сможет пройти, включая союзные войска.',
        hotkey: HOTKEYS[0],
        glyph: locked ? '🔓' : '🔒',
        shortLabel: locked ? 'Открыть' : 'Запереть',
        active: locked,
        onTrigger: () => this.callbacks.onToggleGateLock?.(b.id),
      };
    } else if (b.kind === 'wall') {
      const upgradeCost: Resources = { wood: 30, food: 0, gold: 0, stone: 30 };
      const resOk = isTraining || this.canAfford(player.resources, upgradeCost);
      slots[0] = {
        key: `wall_to_gate:${b.id}:${resOk}`,
        title: 'Перестроить в ворота',
        desc: 'Превратить этот участок стены в Крепостные ворота, сохранив положение и поворот. Ворота автоматически открываются для своих войск.',
        hotkey: HOTKEYS[0],
        iconPath: BUILDINGS.gate.iconPath,
        glyph: '🏯',
        shortLabel: 'Ворота',
        costs: upgradeCost,
        statsText: `Прочность: ${BUILDINGS.gate.hp} · Броня: ${BUILDINGS.gate.meleeArmor}/${BUILDINGS.gate.pierceArmor}`,
        disabled: !resOk,
        onTrigger: () => this.callbacks.onConvertWallToGate?.(b.id),
      };
    }

    // 4b. Pray to Goddess Kitsune at Hero Altar (slot 8, hotkey Z)
    if (b.kind === 'hero_altar') {
      const prayerCd = Math.ceil(Math.max(0, player.altarPrayerCooldown ?? 0));
      const prayerCost: Resources = { wood: 0, food: 35, gold: 45, stone: 0 };
      const prayerResOk = isTraining || this.canAfford(player.resources, prayerCost);
      const prayerBlockedDemon = hasDemonBarracks;
      slots[8] = {
        key: `altar_pray:${b.id}:${prayerBlockedDemon}:${prayerCd}:${prayerResOk}`,
        title: prayerCd > 0 ? `Молитва Богине Кицунэ (${prayerCd}с)` : 'Молитва Богине Кицунэ',
        desc: 'Вознести молитву Богине Кицунэ у Алтаря Героев (+24 Кицунэ; +30 Кицунэ, если рядом в 8.5м стоит Сохэй или Ямабуси). Недоступно при наличии Казарм Демонов.',
        hotkey: HOTKEYS[8],
        iconPath: 'icons/yokai_kitsune.png',
        glyph: '🙏',
        shortLabel: prayerCd > 0 ? `Молитва (${prayerCd}с)` : 'Молитва',
        costs: prayerCost,
        reqText: prayerBlockedDemon
          ? '🔒 Осквернено: Казарма Демонов блокирует молитвы Кицунэ'
          : prayerCd > 0
            ? `Перезарядка: ${prayerCd}с`
            : undefined,
        statsText: '+24 Кицунэ (+30 с монахом рядом) · КД 22с',
        disabled: prayerBlockedDemon || prayerCd > 0 || !prayerResOk,
        locked: prayerBlockedDemon,
        isHeroFrame: !prayerBlockedDemon,
        onTrigger: () => this.callbacks.onPrayAtAltar?.(b.id),
      };
    }

    // 5. Ungarrison button if garrisoned units present
    if (bStats.garrisonCap > 0 && b.garrisonedUnitIds.length > 0) {
      slots[10] = {
        key: `ungarrison:${b.id}:${b.garrisonedUnitIds.length}`,
        title: `Вывести гарнизон (${b.garrisonedUnitIds.length})`,
        desc: 'Выпустить всех укрытых крестьян и самураев наружу.',
        hotkey: HOTKEYS[10],
        glyph: '🚪',
        shortLabel: `Вывод (${b.garrisonedUnitIds.length})`,
        onTrigger: () => this.callbacks.onUngarrison(b.id),
      };
    }

    // 6. Demolish building (always slot 11, with 50% refund penalty)
    slots[11] = this.buildDemolishSlot(b, player);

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
        btn.style.borderColor = '';
        btn.style.background = '';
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
      btn.classList.toggle('is-hero', Boolean(slot.isHeroFrame));
      btn.style.borderColor = slot.isDanger ? 'rgba(218, 68, 56, 0.88)' : '';
      btn.style.background = slot.isDanger
        ? 'linear-gradient(180deg, rgba(145, 32, 28, 0.36), rgba(62, 16, 16, 0.54))'
        : '';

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
    const player = this.lastSnapshot?.players[this.localTeam] ?? this.lastSnapshot?.players[0];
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
    let atk = stats.attack;
    if (stats.damageType === 'melee') {
      let bonus = 0;
      if (player.researchedTechs.includes('tamahagane')) bonus += 2;
      if (
        (unit.kind === 'samurai' || unit.kind === 'cavalry' || unit.kind === 'daimyo') &&
        player.researchedTechs.includes('bushido')
      ) {
        bonus += 2;
      }
      atk = stats.attack + bonus;
    } else if (stats.damageType === 'pierce') {
      let bonus = 0;
      if (unit.kind === 'yumi' && player.researchedTechs.includes('yumi_archery')) {
        bonus += 1;
      }
      if (unit.kind === 'shinobi' && player.researchedTechs.includes('ninja_arts')) {
        bonus += 4;
      }
      atk = stats.attack + bonus;
    } else if (stats.damageType === 'gunpowder' || stats.damageType === 'siege') {
      const techBonus = player.researchedTechs.includes('teppo_drills') ? 3 : 0;
      atk = Math.round(stats.attack * mods.gunpowderAttackMultiplier) + techBonus;
    }

    const isDemon = stats.armorClasses.includes('demon') || Boolean(unit.isDemonCopy);
    const align = player.alignment ?? 0;
    if (align >= 400 && !isDemon) {
      atk = Math.round(atk * 1.20);
    } else if (isDemon) {
      const oniScore = Math.max(0, -align);
      if (oniScore >= 400) {
        atk = Math.round(atk * 1.35);
      } else if (oniScore >= 200) {
        atk = Math.round(atk * 1.15);
      }
    }
    return atk;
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

  // ==================== STORY QUESTS & SUNMO PEACE UI ====================
  private initQuestUi(): void {
    this.questTrackerToggle?.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      const collapsed = this.questTracker?.classList.toggle('is-collapsed') ?? false;
      if (this.questTrackerArrow) {
        this.questTrackerArrow.textContent = collapsed ? '▸' : '▾';
      }
    });

    this.btnQuestDialogFocus?.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      if (this.currentDialogTargetPos) {
        this.callbacks.onMinimapJump(this.currentDialogTargetPos.x, this.currentDialogTargetPos.z);
      }
      if (this.questDialogOverlay) this.questDialogOverlay.hidden = true;
      if (this.currentPeasantQuestId !== null) {
        const qid = this.currentPeasantQuestId;
        this.currentPeasantQuestId = null;
        this.callbacks.onDeclinePeasantQuest?.(qid);
      } else {
        this.callbacks.onDismissQuestDialog?.();
      }
    });

    this.btnQuestDialogAccept?.addEventListener('click', () => {
      this.sound?.unlock();
      if (this.currentPeasantQuestId === null) return;
      const qid = this.currentPeasantQuestId;
      this.currentPeasantQuestId = null;
      if (this.questDialogOverlay) this.questDialogOverlay.hidden = true;
      this.callbacks.onAcceptPeasantQuest?.(qid);
    });

    this.btnQuestDialogOk?.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      if (this.questDialogOverlay) this.questDialogOverlay.hidden = true;
      if (this.currentPeasantQuestId !== null) {
        const qid = this.currentPeasantQuestId;
        this.currentPeasantQuestId = null;
        this.callbacks.onDeclinePeasantQuest?.(qid);
      } else {
        this.callbacks.onDismissQuestDialog?.();
      }
    });
  }

  private updateSunmoPeaceBanner(snapshot: SimSnapshot): void {
    if (!this.sunmoPeaceBanner || !this.sunmoPeaceText) return;
    const rem = Math.ceil(Math.max(0, snapshot.sunmoPeaceTimer ?? 0));
    if (rem > 0) {
      this.sunmoPeaceBanner.hidden = false;
      this.sunmoPeaceText.textContent = `ДАР БОГИНИ СУНЬМО · Всеобщее перемирие: ${rem}с (разрешена только охота на зверей)`;
    } else {
      this.sunmoPeaceBanner.hidden = true;
    }
  }

  private updateQuestTracker(snapshot: SimSnapshot): void {
    if (!this.questTrackerList || !this.questTracker) return;
    const sq = snapshot.samuraiQuest;
    const eq = snapshot.edoiaQuest;
    const activePeasantQuests = (snapshot.peasantQuests ?? []).filter((q) => q.status === 'active');
    if (!sq && !eq && activePeasantQuests.length === 0) return;

    const pqSig = activePeasantQuests
      .map((q) => {
        const alive = q.predatorAnimalIds.filter((id) =>
          snapshot.animals.some((a) => a.id === id && !a.dead && a.hp > 0)
        ).length;
        return `${q.id}:${alive}`;
      })
      .join(',');

    const sig = `${sq?.phase ?? ''}|${sq?.banditsAlive ?? 0}|${eq?.phase ?? ''}|${eq?.shumonRemaining ?? 0}|${pqSig}|${Math.floor(snapshot.elapsedSeconds / 60)}`;
    if (sig === this.lastQuestTrackerSig) return;
    this.lastQuestTrackerSig = sig;

    this.questTrackerList.innerHTML = '';

    if (sq) {
      let status = 'Новый';
      let desc = 'Подойдите к самураю возле его дома на краю долины.';
      let focusPos = sq.housePos;
      let cls = 'quest-item';

      if (sq.phase === 'active') {
        status = `Бандиты: ${sq.banditsAlive}`;
        desc = 'Уничтожьте лагерь бандитов и освободите связанную жену самурая.';
        focusPos = sq.campPos;
      } else if (sq.phase === 'rescued') {
        status = 'Сопроводить';
        desc = 'Сопроводите освобождённую жену к дому самурая — берегите её!';
        focusPos = sq.housePos;
      } else if (sq.phase === 'completed') {
        status = 'Выполнено ✓';
        desc = 'Семья воссоединилась и уехала на белом коне за пределы долины!';
        cls += ' is-done';
      } else if (sq.phase === 'wife_dead') {
        status = 'Жена погибла';
        desc = 'Вернитесь к самураю... но будьте готовы к его гневу!';
        focusPos = sq.housePos;
        cls += ' is-failed';
      } else if (sq.phase === 'hostile' || sq.phase === 'failed') {
        status = 'Провалено ✕';
        desc = 'Жена погибла — обезумевший самурай напал на ваши войска!';
        cls += ' is-failed';
      }

      const item = document.createElement('button');
      item.type = 'button';
      item.className = cls;
      item.innerHTML = `<div class="quest-item-head"><span>⚔ Пленница Ронина</span><span class="quest-item-status">${status}</span></div><div class="quest-item-desc">${desc}</div>`;
      item.addEventListener('click', () => {
        this.sound?.unlock();
        this.sound?.playUiClick();
        this.callbacks.onMinimapJump(focusPos.x, focusPos.z);
      });
      this.questTrackerList.appendChild(item);
    }

    if (eq) {
      let status = 'Новый';
      let desc = 'Посетите мирный город племени Эдуя под щитом богини Суньмо.';
      let focusPos = eq.edoiaCenter;
      let cls = 'quest-item';

      if (eq.phase === 'active') {
        status = `Шумоны: ${eq.shumonRemaining}`;
        desc = 'Разгромите деревню кочевников-Шумонов (осторожно: бонус по коннице!).';
        focusPos = eq.shumonCenter;
      } else if (eq.phase === 'ready_turnin') {
        status = 'За наградой ?';
        desc = 'Шумоны повержены! Вернитесь к городу Эдуя за Даром Суньмо.';
        focusPos = eq.edoiaCenter;
      } else if (eq.phase === 'completed') {
        status = 'Дар Суньмо ✓';
        desc = 'Способность «Дар Суньмо» [P] открыта (30с мира, раз в 3 мин).';
        cls += ' is-done';
      }

      const item = document.createElement('button');
      item.type = 'button';
      item.className = cls;
      item.innerHTML = `<div class="quest-item-head"><span>🛡 Эдуя и Шумоны</span><span class="quest-item-status">${status}</span></div><div class="quest-item-desc">${desc}</div>`;
      item.addEventListener('click', () => {
        this.sound?.unlock();
        this.sound?.playUiClick();
        this.callbacks.onMinimapJump(focusPos.x, focusPos.z);
      });
      this.questTrackerList.appendChild(item);
    }

    for (const pq of activePeasantQuests) {
      const alivePreds = pq.predatorAnimalIds.filter((id) =>
        snapshot.animals.some((a) => a.id === id && !a.dead && a.hp > 0)
      ).length;
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'quest-item';
      item.innerHTML = `<div class="quest-item-head"><span>🐾 ${pq.settlementName}</span><span class="quest-item-status">Хищники: ${alivePreds}</span></div><div class="quest-item-desc">${pq.title} · ${pq.rewardLabel}</div>`;
      item.addEventListener('click', () => {
        this.sound?.unlock();
        this.sound?.playUiClick();
        this.callbacks.onMinimapJump(pq.x, pq.z);
      });
      this.questTrackerList.appendChild(item);
    }
  }

  private updateQuestDialog(snapshot: SimSnapshot): void {
    const dlg: QuestDialogPrompt | null = snapshot.activeDialog ?? null;
    if (!this.questDialogOverlay) return;
    if (!dlg) {
      if (this.lastDialogId !== null) {
        this.lastDialogId = null;
        this.currentPeasantQuestId = null;
        this.questDialogOverlay.hidden = true;
      }
      return;
    }
    if (dlg.id === this.lastDialogId) {
      if (dlg.peasantQuestId !== undefined && this.btnQuestDialogAccept) {
        this.btnQuestDialogAccept.disabled = dlg.canAccept === false;
      }
      return;
    }
    this.lastDialogId = dlg.id;
    this.currentDialogTargetPos = dlg.targetPos ?? null;
    this.currentPeasantQuestId = dlg.peasantQuestId ?? null;

    if (this.questDialogBadge) {
      this.questDialogBadge.textContent =
        dlg.questKind === 'edoia' || dlg.questKind === 'sunmo'
          ? '孫'
          : dlg.questKind === 'peasant'
            ? '村'
            : '侍';
    }
    if (this.questDialogSpeaker) this.questDialogSpeaker.textContent = dlg.speaker;
    if (this.questDialogTitle) this.questDialogTitle.textContent = dlg.title;
    if (this.questDialogBody) this.questDialogBody.textContent = dlg.text;
    if (this.btnQuestDialogFocus) {
      this.btnQuestDialogFocus.hidden = !dlg.targetPos;
    }
    if (this.btnQuestDialogAccept) {
      if (dlg.peasantQuestId !== undefined) {
        this.btnQuestDialogAccept.hidden = false;
        this.btnQuestDialogAccept.textContent = dlg.acceptLabel ?? 'Помочь';
        this.btnQuestDialogAccept.disabled = dlg.canAccept === false;
      } else {
        this.btnQuestDialogAccept.hidden = true;
        this.btnQuestDialogAccept.disabled = false;
      }
    }
    if (this.btnQuestDialogOk) {
      this.btnQuestDialogOk.textContent =
        dlg.peasantQuestId !== undefined ? (dlg.declineLabel ?? 'Позже') : 'Понятно · 承知';
    }
    this.questDialogOverlay.hidden = false;
  }

  // ==================== MULTIPLAYER HOST-ON-PC & LOBBY UI ====================
  private initMultiplayerUi(): void {
    const tabHost = document.getElementById('mp-tab-host');
    const tabJoin = document.getElementById('mp-tab-join');
    const hostPane = document.getElementById('mp-host-pane');
    const joinPane = document.getElementById('mp-join-pane');

    const switchTab = (mode: 'host' | 'join') => {
      tabHost?.classList.toggle('is-active', mode === 'host');
      tabJoin?.classList.toggle('is-active', mode === 'join');
      if (hostPane) hostPane.hidden = mode !== 'host';
      if (joinPane) joinPane.hidden = mode !== 'join';
      if (mode === 'join') {
        void this.refreshOpenRooms();
      }
    };
    this.switchMpTab = switchTab;

    tabHost?.addEventListener('click', () => {
      this.sound?.playUiClick();
      switchTab('host');
    });
    tabJoin?.addEventListener('click', () => {
      this.sound?.playUiClick();
      switchTab('join');
    });

    const hostNameInput = document.getElementById('mp-host-name') as HTMLInputElement | null;
    const hostPortInput = document.getElementById('mp-host-port') as HTMLInputElement | null;
    const mpPlayerCountSel = document.getElementById('mp-player-count') as HTMLSelectElement | null;
    const mpStartAgeSel = document.getElementById('mp-start-age') as HTMLSelectElement | null;
    const joinNameInput = document.getElementById('mp-join-name') as HTMLInputElement | null;
    const joinAddrInput = document.getElementById('mp-join-addr') as HTMLInputElement | null;
    const joinRoomInput = document.getElementById('mp-join-room') as HTMLInputElement | null;
    this.prefillJoinAddressIfRemote();

    document.getElementById('btn-mp-start-host')?.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      const name = (hostNameInput?.value.trim() || 'Сёгун-Хост').slice(0, 20);
      const port = Math.max(1024, Math.min(65535, Number(hostPortInput?.value) || 7777));
      const pCount = Math.max(2, Math.min(5, Number(mpPlayerCountSel?.value) || 2)) as PlayerCount;
      const startAge = Math.max(1, Math.min(4, Number(mpStartAgeSel?.value) || 1)) as Age;
      this.callbacks.onMpHostStart?.(name, port, pCount, startAge);
    });

    document.getElementById('btn-mp-stop-host')?.addEventListener('click', () => {
      this.sound?.playUiClick();
      this.callbacks.onMpHostStop?.();
    });

    document.getElementById('btn-mp-copy-addr')?.addEventListener('click', () => {
      this.sound?.playUiClick();
      const inviteOrAddr =
        this.lastMpLobbyView?.inviteUrl ||
        this.lastMpLobbyView?.hostAddress ||
        document.getElementById('mp-host-address-val')?.textContent?.trim() ||
        '';
      if (inviteOrAddr && navigator.clipboard) {
        void navigator.clipboard.writeText(inviteOrAddr).catch(() => {});
        this.setMpStatus(
          this.lastMpLobbyView?.inviteUrl
            ? `Ссылка ${inviteOrAddr} скопирована в буфер обмена!`
            : `Адрес ${inviteOrAddr} скопирован в буфер обмена!`,
          'ok'
        );
      }
    });

    mpPlayerCountSel?.addEventListener('change', () => {
      const pCount = Math.max(2, Math.min(5, Number(mpPlayerCountSel.value) || 2)) as PlayerCount;
      const startAge = Math.max(1, Math.min(4, Number(mpStartAgeSel?.value) || 1)) as Age;
      this.callbacks.onMpChangeConfig?.(pCount, startAge);
    });
    mpStartAgeSel?.addEventListener('change', () => {
      const pCount = Math.max(2, Math.min(5, Number(mpPlayerCountSel?.value) || 2)) as PlayerCount;
      const startAge = Math.max(1, Math.min(4, Number(mpStartAgeSel.value) || 1)) as Age;
      this.callbacks.onMpChangeConfig?.(pCount, startAge);
    });

    document.getElementById('btn-mp-connect')?.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      const name = (joinNameInput?.value.trim() || 'Самурай').slice(0, 20);
      const fallbackAddr = this.lastMpLobbyView?.isCloudMode ? window.location.origin : '127.0.0.1:7777';
      const addr = joinAddrInput?.value.trim() || fallbackAddr;
      const roomCode = joinRoomInput?.value.trim() || undefined;
      this.callbacks.onMpJoin?.(name, addr, roomCode);
    });

    document.getElementById('btn-mp-refresh-rooms')?.addEventListener('click', () => {
      this.sound?.playUiClick();
      void this.refreshOpenRooms();
    });

    document.getElementById('btn-mp-disconnect')?.addEventListener('click', () => {
      this.sound?.playUiClick();
      this.callbacks.onMpLeave?.();
    });

    const chatInput = document.getElementById('mp-chat-input') as HTMLInputElement | null;
    const sendChat = () => {
      const text = chatInput?.value.trim() ?? '';
      if (!text) return;
      if (chatInput) chatInput.value = '';
      this.callbacks.onMpSendChat?.(text);
    };
    document.getElementById('btn-mp-chat-send')?.addEventListener('click', sendChat);
    chatInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendChat();
    });

    document.getElementById('btn-mp-launch')?.addEventListener('click', () => {
      this.sound?.unlock();
      this.sound?.playUiClick();
      this.callbacks.onMpLaunchMatch?.();
    });

    document.getElementById('btn-mp-back')?.addEventListener('click', () => {
      this.sound?.playUiClick();
      this.callbacks.onMpLeave?.();
      this.callbacks.onReturnToMainMenu();
    });
  }

  public setMpStatus(message: string, tone: 'neutral' | 'ok' | 'err' = 'neutral'): void {
    const el = document.getElementById('mp-status-bar');
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('is-ok', tone === 'ok');
    el.classList.toggle('is-err', tone === 'err');
  }

  public appendMpChat(sender: string, text: string): void {
    const log = document.getElementById('mp-chat-log');
    if (!log) return;
    const line = document.createElement('div');
    line.innerHTML = `<strong>${sender.replace(/</g, '&lt;')}:</strong> ${text.replace(/</g, '&lt;')}`;
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
  }

  public async refreshOpenRooms(): Promise<void> {
    const listEl = document.getElementById('mp-open-rooms-list');
    if (!listEl || !this.callbacks.onMpRefreshRooms) return;
    listEl.innerHTML = '<div class="mp-open-rooms-empty">Поиск открытых комнат...</div>';

    let rooms: MpOpenRoom[] = [];
    try {
      rooms = await this.callbacks.onMpRefreshRooms();
    } catch {
      rooms = [];
    }

    listEl.innerHTML = '';
    if (rooms.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'mp-open-rooms-empty';
      empty.textContent = 'Открытых комнат пока нет. Создайте комнату во вкладке «Хост»!';
      listEl.appendChild(empty);
      return;
    }

    const joinNameInput = document.getElementById('mp-join-name') as HTMLInputElement | null;
    const joinAddrInput = document.getElementById('mp-join-addr') as HTMLInputElement | null;
    const joinRoomInput = document.getElementById('mp-join-room') as HTMLInputElement | null;

    for (const room of rooms) {
      const row = document.createElement('div');
      row.className = 'mp-open-room-row';

      const info = document.createElement('div');
      info.className = 'mp-open-room-info';

      const title = document.createElement('div');
      title.className = 'mp-open-room-host';
      title.textContent = room.hostName || 'Хост';

      const codeSpan = document.createElement('span');
      codeSpan.className = 'mp-room-code-badge';
      codeSpan.textContent = room.roomCode;
      title.appendChild(codeSpan);

      const meta = document.createElement('div');
      meta.className = 'mp-open-room-meta';
      meta.textContent = `${room.humanCount}/${room.playerCount} игр. · Эпоха ${room.startingAge}${room.started ? ' · В бою' : ''}`;

      info.append(title, meta);

      const joinBtn = document.createElement('button');
      joinBtn.type = 'button';
      joinBtn.className = 'mp-open-room-join-btn';
      joinBtn.textContent = room.started ? 'Идёт бой' : 'Войти';
      joinBtn.disabled = room.started;
      joinBtn.addEventListener('click', () => {
        this.sound?.unlock();
        this.sound?.playUiClick();
        const name = (joinNameInput?.value.trim() || 'Самурай').slice(0, 20);
        const addr = joinAddrInput?.value.trim() || window.location.origin;
        if (joinRoomInput) joinRoomInput.value = room.roomCode;
        this.callbacks.onMpJoin?.(name, addr, room.roomCode);
      });

      row.append(info, joinBtn);
      listEl.appendChild(row);
    }
  }

  public updateMultiplayerLobby(view: MpLobbyView): void {
    this.lastMpLobbyView = view;
    const portWrap = document.getElementById('mp-host-port-wrap');
    const btnStartHost = document.getElementById('btn-mp-start-host') as HTMLButtonElement | null;
    const btnStopHost = document.getElementById('btn-mp-stop-host') as HTMLButtonElement | null;
    const addrBox = document.getElementById('mp-host-address-box');
    const addrLabel = document.getElementById('mp-host-address-label');
    const roomBadge = document.getElementById('mp-room-code-badge');
    const addrVal = document.getElementById('mp-host-address-val');
    const browserHint = document.getElementById('mp-host-browser-hint');
    const btnConnect = document.getElementById('btn-mp-connect') as HTMLButtonElement | null;
    const btnDisconnect = document.getElementById('btn-mp-disconnect') as HTMLButtonElement | null;
    const btnLaunch = document.getElementById('btn-mp-launch') as HTMLButtonElement | null;
    const slotsEl = document.getElementById('mp-slots-list');

    const isHost = view.role === 'host';
    const isClient = view.role === 'client';
    const isCloud = Boolean(view.isCloudMode);

    if (portWrap) portWrap.hidden = isCloud;
    if (btnStartHost) {
      btnStartHost.hidden = isHost;
      btnStartHost.textContent = isCloud
        ? '🌐 Создать комнату и получить ссылку'
        : '▶ Создать сервер на этом ПК';
    }
    if (btnStopHost) {
      btnStopHost.hidden = !isHost;
      btnStopHost.textContent = isCloud ? '■ Закрыть комнату' : '■ Остановить сервер';
    }
    if (addrBox) addrBox.hidden = !isHost || (!view.inviteUrl && !view.hostAddress);
    if (addrLabel) {
      addrLabel.textContent = isCloud
        ? 'Ссылка-приглашение для друзей (Telegram / Discord):'
        : 'Адрес для подключения друзей (LAN / Radmin / ZeroTier):';
    }
    if (roomBadge) {
      roomBadge.hidden = !isHost || !view.roomCode;
      if (view.roomCode) roomBadge.textContent = `Код: ${view.roomCode}`;
    }
    if (addrVal) {
      const displayVal = isCloud
        ? (view.inviteUrl || view.hostAddress || '')
        : (view.inviteUrl || view.hostAddress || '');
      if (displayVal) addrVal.textContent = displayVal;
    }
    if (browserHint) {
      if (isCloud && view.inviteUrl) {
        browserHint.textContent = view.roomCode
          ? `Друзья могут перейти по этой ссылке или ввести код ${view.roomCode} во вкладке «Подключиться».`
          : 'Отправьте эту ссылку друзьям для входа в комнату в 1 клик.';
      } else if (view.browserUrl) {
        browserHint.textContent = `Или откройте в браузере другого ПК: ${view.browserUrl}`;
      } else {
        browserHint.textContent = '';
      }
    }

    if (btnConnect) btnConnect.hidden = isClient;
    if (btnDisconnect) btnDisconnect.hidden = !isClient;
    if (btnLaunch) {
      btnLaunch.disabled = !view.canLaunch;
      btnLaunch.textContent = isClient ? '⏳ Ожидание старта от хоста...' : '⚔ Начать сетевую битву! · 出陣';
    }

    if (!slotsEl) return;
    slotsEl.innerHTML = '';
    const canManageBots = isHost || view.role === 'idle';
    const visibleSlots = view.slots.slice(0, view.playerCount);
    const botSlots = visibleSlots.filter((s) => !s.isHost && !s.isHuman);
    const hasActiveBot = botSlots.some((s) => s.aiEnabled !== false);
    const hasDisabledBot = botSlots.some((s) => s.aiEnabled === false);
    if (canManageBots && botSlots.length > 0) {
      const toolbar = document.createElement('div');
      toolbar.className = 'mp-bots-toolbar';
      const toggleAllBtn = document.createElement('button');
      toggleAllBtn.type = 'button';
      toggleAllBtn.className = 'mp-bots-toggle-btn';
      if (hasActiveBot) {
        toggleAllBtn.textContent = '✕ Убрать всех ИИ-ботов';
        toggleAllBtn.addEventListener('click', () => {
          this.sound?.playUiClick();
          this.callbacks.onMpSetAllBots?.(false);
        });
      } else if (hasDisabledBot) {
        toggleAllBtn.textContent = '+ Вернуть ИИ-ботов';
        toggleAllBtn.classList.add('is-add');
        toggleAllBtn.addEventListener('click', () => {
          this.sound?.playUiClick();
          this.callbacks.onMpSetAllBots?.(true);
        });
      }
      toolbar.appendChild(toggleAllBtn);
      slotsEl.appendChild(toolbar);
    }

    for (let i = 0; i < view.playerCount; i++) {
      const slot = view.slots[i];
      if (!slot) continue;
      const isNoAi = !slot.isHost && !slot.isHuman && slot.aiEnabled === false;
      const col = TEAM_COLORS[slot.team] ?? TEAM_COLORS[0];
      const row = document.createElement('div');
      row.className = `mp-slot-row${slot.team === view.myTeam && view.role !== 'idle' ? ' is-me' : ''}${isNoAi ? ' is-no-ai' : ''}`;

      const swatch = document.createElement('div');
      swatch.className = 'mp-slot-swatch';
      swatch.style.background = col.primary;
      swatch.textContent = `${slot.team + 1}`;

      const info = document.createElement('div');
      const roleLabel = slot.isHost
        ? 'Хост (ПК)'
        : slot.isHuman
          ? 'Игрок (сеть)'
          : isNoAi
            ? 'Ожидание игрока (без ИИ)'
            : 'ИИ Сёгуната';
      info.innerHTML = `<div class="mp-slot-name">${slot.name.replace(/</g, '&lt;')}</div><div class="mp-slot-role">${roleLabel} · ${col.label}</div>`;

      const actions = document.createElement('div');
      actions.className = 'mp-slot-actions';

      const civSel = document.createElement('select');
      civSel.className = 'mp-slot-civ';
      for (const c of CIV_LIST) {
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.textContent = `${c.name.replace('Клан ', '')} ${c.kanji}`;
        if (c.id === slot.civ) opt.selected = true;
        civSel.appendChild(opt);
      }
      const canEdit =
        (isHost && (slot.team === view.myTeam || !slot.isHuman)) ||
        (view.role === 'idle' && (slot.isHost || !slot.isHuman)) ||
        (isClient && slot.team === view.myTeam);
      civSel.disabled = !canEdit || isNoAi;
      civSel.hidden = isNoAi;
      civSel.addEventListener('change', () => {
        this.callbacks.onMpSelectCiv?.(slot.team, civSel.value as CivId);
      });
      actions.appendChild(civSel);

      if (canManageBots && !slot.isHost && !slot.isHuman) {
        const aiBtn = document.createElement('button');
        aiBtn.type = 'button';
        aiBtn.className = `mp-slot-ai-btn ${isNoAi ? 'is-add' : 'is-remove'}`;
        aiBtn.textContent = isNoAi ? '+ ИИ' : '✕ Убрать ИИ';
        aiBtn.addEventListener('click', () => {
          this.sound?.playUiClick();
          this.callbacks.onMpToggleSlotAi?.(slot.team, isNoAi);
        });
        actions.appendChild(aiBtn);
      }

      row.append(swatch, info, actions);
      slotsEl.appendChild(row);
    }
  }
}
