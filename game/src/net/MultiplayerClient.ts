import type {
  Age,
  AgeTechId,
  AnimalEntity,
  BrushPowerId,
  BuildingEntity,
  BuildingKind,
  CivId,
  FormationKind,
  GameConfig,
  PlayableTeamId,
  PlayerCount,
  SimEvent,
  SimSnapshot,
  TechId,
  UnitEntity,
  UnitKind,
  UnitStance,
} from '../data/types';
import type { MpLobbySlot, MpLobbyView } from '../ui/HudController';

export type NetCommand =
  | { type: 'move'; unitIds: number[]; x: number; z: number; attackMove: boolean; queued?: boolean }
  | { type: 'move_slots'; unitIds: number[]; slots: Array<{ x: number; z: number }>; attackMove?: boolean; queued?: boolean }
  | { type: 'attack_unit'; unitIds: number[]; targetId: number; queued?: boolean }
  | { type: 'attack_building'; unitIds: number[]; targetId: number; queued?: boolean }
  | { type: 'hunt_animal'; unitIds: number[]; animalId: number; queued?: boolean }
  | { type: 'attack_animal'; unitIds: number[]; targetId: number; queued?: boolean }
  | { type: 'gather'; unitIds: number[]; resourceId: number; queued?: boolean }
  | { type: 'gather_farm'; unitIds: number[]; farmId: number; queued?: boolean }
  | { type: 'work_farm'; unitIds: number[]; farmId: number; queued?: boolean }
  | { type: 'repair'; unitIds: number[]; buildingId: number; queued?: boolean }
  | { type: 'return_resource'; unitIds: number[]; dropoffId: number; queued?: boolean }
  | { type: 'garrison'; unitIds: number[]; buildingId: number; queued?: boolean }
  | { type: 'patrol'; unitIds: number[]; x: number; z: number; queued?: boolean }
  | { type: 'ungarrison'; buildingId: number }
  | { type: 'set_rally'; buildingId: number; x: number; z: number; kind?: string; targetId?: number; resourceKind?: string }
  | { type: 'rally'; buildingId: number; x: number; z: number; kind?: string; targetId?: number; resourceKind?: string }
  | { type: 'build'; unitIds: number[]; kind: BuildingKind; x: number; z: number; rotation: number; queued?: boolean }
  | { type: 'build_wall_line'; unitIds: number[]; segments: Array<{ x: number; z: number; rotation: number }> }
  | { type: 'queue_unit'; buildingId: number; unitKind: UnitKind }
  | { type: 'queue_tech'; buildingId: number; techId: TechId }
  | { type: 'queue_age_up'; buildingId: number; ageTechId: AgeTechId }
  | { type: 'cancel_queue'; buildingId: number; index: number }
  | { type: 'cancel_building'; buildingId: number }
  | { type: 'demolish_building'; buildingId: number }
  | { type: 'toggle_gate_lock'; buildingId: number }
  | { type: 'convert_wall_to_gate'; wallBuildingId: number }
  | { type: 'call_town_guards'; buildingId: number }
  | { type: 'accept_peasant_quest'; questId: number }
  | { type: 'decline_peasant_quest'; questId: number }
  | { type: 'pray_at_altar'; buildingId: number }
  | { type: 'market_trade'; action: 'buy' | 'sell'; kind: 'wood' | 'food' | 'stone' }
  | { type: 'set_stance'; unitIds: number[]; stance: UnitStance }
  | { type: 'set_formation'; unitIds: number[]; formation: FormationKind }
  | { type: 'stop'; unitIds: number[] }
  | { type: 'brush'; powerId: BrushPowerId; x: number; z: number }
  | { type: 'hero_skill'; heroUnitId: number; slot: 0 | 1 | 2 | 3; targetX?: number; targetZ?: number; targetUnitId?: number }
  | { type: 'shinobi_stealth'; unitIds: number[] }
  | { type: 'sunmo_gift' };

export interface CompactResourceDelta {
  id: number;
  amount: number;
  depleted: boolean;
}

export interface CompactStateSync {
  isDelta?: boolean;
  syncIntervalMs?: number;
  removedUnitIds?: number[];
  removedBuildingIds?: number[];
  removedAnimalIds?: number[];
  unitTuples?: Array<[number, number, number, number, number, number, number, number, number, number]>;
  animalTuples?: Array<[number, number, number, number, number, number, number, number, number, number]>;
  playerPatch?: Partial<SimSnapshot['players']>;
  tick: number;
  elapsedSeconds: number;
  paused: boolean;
  gameSpeed: number;
  winner: SimSnapshot['winner'];
  playerCount: PlayerCount;
  players: SimSnapshot['players'];
  units: SimSnapshot['units'];
  buildings: SimSnapshot['buildings'];
  animals: SimSnapshot['animals'];
  projectiles: SimSnapshot['projectiles'];
  treasures?: SimSnapshot['treasures'];
  sacredSites?: SimSnapshot['sacredSites'];
  lavaFissures: SimSnapshot['lavaFissures'];
  solarSuns: SimSnapshot['solarSuns'];
  solarReveals?: SimSnapshot['solarReveals'];
  sacredVictoryTeam?: PlayableTeamId | null;
  sacredVictoryTimer?: number;
  victoryReason?: SimSnapshot['victoryReason'];
  samuraiQuest?: SimSnapshot['samuraiQuest'];
  edoiaQuest?: SimSnapshot['edoiaQuest'];
  peasantQuests?: SimSnapshot['peasantQuests'];
  sunmoPeaceTimer: number;
  activeDialog: SimSnapshot['activeDialog'];
  resourceDeltas: CompactResourceDelta[];
  events: SimEvent[];
}

export interface MpSessionCallbacks {
  onLobbyUpdated: (view: MpLobbyView) => void;
  onStatus: (msg: string, tone: 'neutral' | 'ok' | 'err') => void;
  onChat: (sender: string, text: string) => void;
  onMatchStart: (config: GameConfig, myTeam: PlayableTeamId, isHost: boolean) => void;
  onRemoteCommand: (team: PlayableTeamId, cmd: NetCommand) => void;
  onStateSync: (state: CompactStateSync) => void;
  onHostClosed: (reason: string) => void;
  onPingUpdated?: (rttMs: number, syncHz: number, serverRttMs?: number) => void;
  onCommandFeedback?: (msg: { ok: boolean; reason?: string }) => void;
}

export type MultiplayerCallbacks = MpSessionCallbacks;

export interface MpOpenRoom {
  roomCode: string;
  hostName: string;
  humanCount: number;
  playerCount: PlayerCount;
  startingAge: Age;
  started: boolean;
}

interface RawServerLobby {
  playerCount: PlayerCount;
  startingAge: Age;
  started: boolean;
  slots: MpLobbySlot[];
}

function normalizeHttpOrigin(rawAddress?: string): string {
  const trimmed = (rawAddress ?? '').trim();
  if (!trimmed) {
    return typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:7777';
  }
  const noQuery = trimmed.split(/[?#]/)[0]!.replace(/\/+$/, '');
  if (/^wss:\/\//i.test(noQuery)) {
    return `https://${noQuery.slice('wss://'.length).replace(/\/ws$/i, '').replace(/\/.*$/, '')}`;
  }
  if (/^ws:\/\//i.test(noQuery)) {
    return `http://${noQuery.slice('ws://'.length).replace(/\/ws$/i, '').replace(/\/.*$/, '')}`;
  }
  if (/^https?:\/\//i.test(noQuery)) {
    try {
      return new URL(noQuery).origin;
    } catch {
      return noQuery;
    }
  }
  const noPath = noQuery.replace(/\/.*$/, '');
  const hasPort = noPath.includes(':');
  if (!hasPort && /[a-z]/i.test(noPath) && !/^localhost$/i.test(noPath)) {
    return `https://${noPath}`;
  }
  const hostPort = hasPort ? noPath : `${noPath}:7777`;
  return `http://${hostPort}`;
}

function parseJoinInput(
  rawAddress: string,
  explicitRoomCode: string | undefined,
  isCloudMode: boolean
): { cleanAddress: string; roomCode: string } {
  let trimmed = rawAddress.trim();
  if (!trimmed) {
    trimmed = isCloudMode && typeof window !== 'undefined' ? window.location.origin : '127.0.0.1:7777';
  }

  let explicitClean = (explicitRoomCode ?? '').trim();
  // Support pasting an entire invite URL directly into the Room Code input box
  if (/^https?:\/\//i.test(explicitClean) || explicitClean.includes('?room=')) {
    try {
      const parsed = new URL(
        /^https?:\/\//i.test(explicitClean) ? explicitClean : `https://${explicitClean}`
      );
      const fromParam = parsed.searchParams.get('room')?.trim() ?? '';
      if (parsed.origin && parsed.origin !== 'null') {
        trimmed = parsed.origin;
      }
      explicitClean = fromParam;
    } catch {
      const m = explicitClean.match(/[?&]room=([A-Za-z0-9_-]+)/i);
      if (m?.[1]) explicitClean = m[1];
    }
  }

  let urlRoomParam = '';
  let cleanAddress = trimmed;
  const qIdx = trimmed.indexOf('?');
  if (qIdx !== -1) {
    const queryPart = trimmed.slice(qIdx + 1).split('#')[0] ?? '';
    const params = new URLSearchParams(queryPart);
    urlRoomParam = params.get('room')?.trim() ?? '';
    cleanAddress = trimmed.slice(0, qIdx);
  } else {
    cleanAddress = trimmed.split('#')[0] ?? trimmed;
  }

  cleanAddress = cleanAddress.trim();
  if (!cleanAddress) {
    cleanAddress = isCloudMode && typeof window !== 'undefined' ? window.location.origin : '127.0.0.1:7777';
  }

  const roomCode = (explicitClean || urlRoomParam || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return { cleanAddress, roomCode };
}

function normalizeWsUrl(rawAddress: string): string {
  const trimmed = rawAddress.trim();
  if (/^wss?:\/\//i.test(trimmed)) {
    return trimmed.endsWith('/ws') ? trimmed : `${trimmed.replace(/\/+$/, '')}/ws`;
  }
  if (/^https:\/\//i.test(trimmed)) {
    const host = trimmed.slice('https://'.length).replace(/\/.*$/, '');
    return `wss://${host}/ws`;
  }
  if (/^http:\/\//i.test(trimmed)) {
    const host = trimmed.slice('http://'.length).replace(/\/.*$/, '');
    return `ws://${host}/ws`;
  }
  const noPath = trimmed.replace(/\/.*$/, '');
  const hasPort = noPath.includes(':');
  if (!hasPort && /[a-z]/i.test(noPath) && !/^localhost$/i.test(noPath)) {
    return `wss://${noPath}/ws`;
  }
  const hostPort = hasPort ? noPath : `${noPath}:7777`;
  return `ws://${hostPort}/ws`;
}

const DEFAULT_LOBBY_CIVS: CivId[] = ['oda', 'takeda', 'tokugawa', 'iga', 'uesugi'];
const SYNC_TIERS_MS = [65, 80, 105, 135] as const;
const RECONNECT_BACKOFF_MS = [1000, 2000, 4000, 8000] as const;

const ANIM_STATES: readonly UnitEntity['animState'][] = [
  'Idle',
  'Walk',
  'Run',
  'Fly',
  'Attack',
  'Attack2',
  'Chop',
  'Mine',
  'Farm',
  'Forage',
  'Butcher',
  'Build',
  'Carry',
  'CastSlam',
  'CastSummon',
  'CastDevour',
  'Emerge',
  'Statue',
  'Awaken',
  'Transform',
  'Eat',
  'DanceSpin',
  'Leap',
  'Death',
];
const ANIMAL_ANIM_STATES: readonly AnimalEntity['animState'][] = ['Idle', 'Walk', 'Run', 'Attack', 'Death'];

const FNV1A_OFFSET = 0x811c9dc5;
const FNV1A_PRIME = 0x01000193;

function fnvMixInt(h: number, val: number): number {
  h ^= val | 0;
  return Math.imul(h, FNV1A_PRIME);
}

function fnvMixStr(h: number, str: string | null | undefined): number {
  if (!str) return fnvMixInt(h, 0);
  h = fnvMixInt(h, str.length);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, FNV1A_PRIME);
  }
  return h;
}

function computeUnitSlowSigHash(u: UnitEntity): number {
  let h1 = FNV1A_OFFSET;
  let h2 = 0x9e3779b9;

  h1 = fnvMixInt(h1, u.team);
  h1 = fnvMixStr(h1, u.kind);
  h1 = fnvMixStr(h1, u.civ);
  h1 = fnvMixInt(h1, Math.round(u.maxHp));
  h1 = fnvMixStr(h1, u.stance);
  h1 = fnvMixStr(h1, u.formation);
  h1 = fnvMixStr(h1, u.order.kind);
  h1 = fnvMixInt(h1, Math.round((u.order.targetPos?.x ?? -9999) * 2));
  h1 = fnvMixInt(h1, Math.round((u.order.targetPos?.z ?? -9999) * 2));
  h1 = fnvMixInt(h1, u.order.targetId ?? -1);
  h1 = fnvMixInt(h1, u.garrisonedInId ?? -1);
  h1 = fnvMixStr(h1, u.carryKind);
  h1 = fnvMixInt(h1, u.carryAmount);
  h1 = fnvMixStr(h1, u.gatherTool);
  h1 = fnvMixInt(h1, u.devouredByHeroId ?? -1);
  h1 = fnvMixInt(h1, u.devourTargetUnitId ?? -1);
  h1 = fnvMixInt(h1, u.devourVictimId ?? -1);
  h1 = fnvMixInt(h1, Math.round((u.devourProgress ?? 0) * 10));
  h1 = fnvMixInt(h1, u.possessingTargetId ?? -1);
  h1 = fnvMixInt(h1, u.beingPossessedById ?? -1);
  h1 = fnvMixInt(h1, Math.round((u.possessProgress ?? 0) * 20));
  h1 = fnvMixInt(h1, u.possessedByTeam ?? -1);
  h1 = fnvMixInt(h1, u.grappledByAnimalId ?? -1);
  h1 = fnvMixInt(h1, u.dragonOwnerHeroId ?? -1);
  h1 = fnvMixInt(h1, u.heroLevel ?? 0);
  h1 = fnvMixInt(h1, Math.floor(u.heroMana ?? 0));
  h1 = fnvMixInt(h1, Math.ceil(u.stealthTimer ?? 0));
  h1 = fnvMixStr(h1, u.heroCastAnimState);

  const cds = u.heroSkillCooldowns;
  if (cds) {
    h1 = fnvMixInt(h1, Math.ceil(cds[0]));
    h1 = fnvMixInt(h1, Math.ceil(cds[1]));
    h1 = fnvMixInt(h1, Math.ceil(cds[2]));
    h1 = fnvMixInt(h1, Math.ceil(cds[3]));
  } else {
    h1 = fnvMixInt(h1, -1);
  }

  let flags = 0;
  if ((u.stealthTimer ?? 0) > 0) flags |= 1 << 0;
  if ((u.stunTimer ?? 0) > 0) flags |= 1 << 1;
  if ((u.burnTimer ?? 0) > 0) flags |= 1 << 2;
  if ((u.slowTimer ?? 0) > 0) flags |= 1 << 3;
  if ((u.poisonTimer ?? 0) > 0) flags |= 1 << 4;
  if ((u.invulnerableTimer ?? 0) > 0) flags |= 1 << 5;
  if ((u.transcendenceTimer ?? 0) > 0) flags |= 1 << 6;
  if ((u.regenOrbTimer ?? 0) > 0) flags |= 1 << 7;
  if ((u.curseTimer ?? 0) > 0) flags |= 1 << 8;
  if ((u.solarBuffTimer ?? 0) > 0) flags |= 1 << 9;
  if ((u.emergeTimer ?? 0) > 0) flags |= 1 << 10;
  if ((u.flyingTimer ?? 0) > 0) flags |= 1 << 11;
  if ((u.shiroDismountedTimer ?? 0) > 0) flags |= 1 << 12;
  if (u.isTownGuard) flags |= 1 << 13;
  if (u.jorogumoMutated) flags |= 1 << 14;
  if (u.ondekoSpinning) flags |= 1 << 15;
  if ((u.danceTranceTimer ?? 0) > 0) flags |= 1 << 16;
  if (u.isDemonCopy) flags |= 1 << 17;
  if (u.eyesAwakened) flags |= 1 << 18;
  if ((u.buffTimer ?? 0) > 0) flags |= 1 << 19;
  if (u.isCharged) flags |= 1 << 20;
  if (u.fireImmune) flags |= 1 << 21;
  if (u.possessionUsed) flags |= 1 << 22;
  if (u.devourChomped) flags |= 1 << 23;
  if (u.devourDismounted) flags |= 1 << 24;
  h1 = fnvMixInt(h1, flags);

  h2 = fnvMixInt(h2, u.team);
  h2 = fnvMixInt(h2, flags);
  h2 = fnvMixInt(h2, u.possessedByTeam ?? -1);
  h2 = fnvMixInt(h2, Math.floor(u.heroMana ?? 0));
  h2 = fnvMixInt(h2, u.carryAmount);
  h2 = fnvMixStr(h2, u.order.kind);
  h2 = fnvMixStr(h2, u.heroCastAnimState);

  return (h2 & 0x1fffff) * 4294967296 + (h1 >>> 0);
}

function computeUnitSigHash(u: UnitEntity, slowSig?: number): number {
  const base = slowSig ?? computeUnitSlowSigHash(u);
  let h1 = base | 0;
  let h2 = Math.floor(base / 4294967296) | 0;

  const qx = Math.round(u.x * 12);
  const qy = Math.round(u.y * 10);
  const qz = Math.round(u.z * 12);
  const qvx = Math.round(u.vx * 10);
  const qvz = Math.round(u.vz * 10);
  const qrot = Math.round(u.rotation * 12);
  const qhp = Math.round(u.hp);

  h1 = fnvMixInt(h1, qx);
  h1 = fnvMixInt(h1, qy);
  h1 = fnvMixInt(h1, qz);
  h1 = fnvMixInt(h1, qvx);
  h1 = fnvMixInt(h1, qvz);
  h1 = fnvMixInt(h1, qrot);
  h1 = fnvMixInt(h1, qhp);
  h1 = fnvMixInt(h1, u.attackSeq ?? 0);
  h1 = fnvMixStr(h1, u.animState);

  h2 = fnvMixInt(h2, qx ^ qz);
  h2 = fnvMixInt(h2, qhp);
  h2 = fnvMixInt(h2, u.attackSeq ?? 0);
  h2 = fnvMixStr(h2, u.animState);

  return (h2 & 0x1fffff) * 4294967296 + (h1 >>> 0);
}

export class MultiplayerSession {
  private ws: WebSocket | null = null;
  private role: 'idle' | 'host' | 'client' = 'idle';
  private myTeam: PlayableTeamId = 0;
  private hostAddress = '';
  private browserUrl = '';
  private roomCode = '';
  private inviteUrl = '';
  private reconnectToken = '';
  private intentionalLeave = false;
  private playerName = '';
  private lastWsUrl = '';
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private awaitingRejoin = false;
  private forceNextKeyframe = false;
  private cloudMode = false;
  private modeProbed = false;
  private lastLobby: RawServerLobby = {
    playerCount: 2,
    startingAge: 1,
    started: false,
    slots: [
      { team: 0, name: 'Сёгун-Хост', civ: 'oda', isHuman: true, isHost: true, connected: false, aiEnabled: true },
      { team: 1, name: 'ИИ Клан 2', civ: 'takeda', isHuman: false, isHost: false, connected: false, aiEnabled: true },
    ],
  };
  private callbacks: MpSessionCallbacks;
  private pendingEvents: SimEvent[] = [];
  private lastSyncSentMs = 0;
  private pingTimer: number | null = null;
  private myRttMs = 0;
  private myE2eRttMs = 0;
  private prevRttSampleMs = 0;
  private jitterMs = 0;
  private clientRtts = new Map<number, number>();
  private currentSyncIntervalMs = 65;
  private lastSyncIntervalMs = 65;
  private consecutiveDownshiftSamples = 0;
  private consecutiveUpshiftSamples = 0;
  private consecutiveHighBufferSamples = 0;
  private syncSeq = 0;
  private lastResSent = new Map<number, string>();
  private lastUnitSig = new Map<number, number>();
  private lastUnitSlowSig = new Map<number, number>();
  private lastBldgSig = new Map<number, string>();
  private lastAnimalSig = new Map<number, string>();
  private lastAnimalSlowSig = new Map<number, string>();
  private lastPlayerSigs = new Map<string, string>();
  private lastSacredSig = '';
  private lastMetaSig = '';
  private clientUnitCache = new Map<number, UnitEntity>();
  private clientAnimalCache = new Map<number, AnimalEntity>();
  private clientPlayersCache: SimSnapshot['players'] | null = null;
  private clientSacredCache: SimSnapshot['sacredSites'] | undefined = undefined;
  private lastKeyframeReqMs = 0;

  constructor(callbacks: MpSessionCallbacks) {
    this.callbacks = callbacks;
  }

  public getLastSyncIntervalMs(): number {
    return this.lastSyncIntervalMs;
  }

  public getEstimatedRttMs(): number {
    return this.myE2eRttMs || this.myRttMs;
  }

  public detectCloudMode(): boolean {
    if (this.cloudMode) return true;
    if (typeof window === 'undefined') return false;
    const host = window.location.hostname;
    return host !== '127.0.0.1' && host !== 'localhost' && host !== '';
  }

  public async probeServerMode(): Promise<boolean> {
    if (this.modeProbed) {
      return this.detectCloudMode();
    }
    this.modeProbed = true;
    try {
      const resp = await fetch('/api/mp/mode');
      if (resp.ok) {
        const data = (await resp.json()) as { mode?: string };
        if (data.mode === 'cloud') {
          this.cloudMode = true;
          this.callbacks.onLobbyUpdated(this.getLobbyView());
        }
      }
    } catch {
      // Ignore network/probe errors
    }
    return this.detectCloudMode();
  }

  public getRole(): 'idle' | 'host' | 'client' {
    return this.role;
  }

  public getMyTeam(): PlayableTeamId {
    return this.myTeam;
  }

  public isMultiplayerMatch(): boolean {
    return this.role === 'host' || this.role === 'client';
  }

  public getLobbyView(): MpLobbyView {
    return {
      role: this.role,
      myTeam: this.myTeam,
      playerCount: this.lastLobby.playerCount,
      startingAge: this.lastLobby.startingAge,
      slots: this.lastLobby.slots,
      hostAddress: this.hostAddress || undefined,
      browserUrl: this.browserUrl || undefined,
      roomCode: this.roomCode || undefined,
      inviteUrl: this.inviteUrl || undefined,
      isCloudMode: this.detectCloudMode(),
      canLaunch: this.role === 'host' && this.ws?.readyState === WebSocket.OPEN,
    };
  }

  public async startHost(
    hostName: string,
    port: number,
    playerCount: PlayerCount,
    startingAge: Age
  ): Promise<void> {
    this.disconnect(false);
    this.intentionalLeave = false;
    this.playerName = hostName;
    this.roomCode = '';
    this.inviteUrl = '';

    let useCloud = this.detectCloudMode();
    this.callbacks.onStatus(
      useCloud ? 'Создание комнаты на сервере...' : `Запуск локального сервера на порту ${port}...`,
      'neutral'
    );

    let serverPort = port;
    let lanIps: string[] = ['127.0.0.1'];

    if (!useCloud) {
      // Ask native Rust launcher (Okami_AgeOfShoguns.exe) or local mp-server.mjs to start/confirm LAN server
      try {
        const resp = await fetch(`/api/mp/host?port=${encodeURIComponent(String(port))}`, {
          method: 'POST',
        });
        if (resp.ok) {
          const data = (await resp.json()) as { ok?: boolean; port?: number; ips?: string[]; error?: string };
          if (data.ok) {
            if (typeof data.port === 'number' && data.port > 0) serverPort = data.port;
            if (Array.isArray(data.ips) && data.ips.length > 0) lanIps = data.ips;
          } else if (data.error) {
            this.callbacks.onStatus(`Ошибка запуска сервера: ${data.error}`, 'err');
            return;
          }
        } else if (resp.status === 404) {
          this.modeProbed = false;
          if (await this.probeServerMode()) {
            useCloud = true;
          }
        }
      } catch {
        this.modeProbed = false;
        if (await this.probeServerMode()) {
          useCloud = true;
        }
        // Fallback: if running under Vite dev without native launcher, try connecting directly to ws://127.0.0.1:<port>/ws
      }
    }

    let wsUrl: string;
    if (useCloud) {
      this.hostAddress = window.location.host;
      this.browserUrl = `${window.location.origin}/`;
      wsUrl = `${window.location.protocol === 'https:' ? 'wss://' : 'ws://'}${window.location.host}/ws`;
    } else {
      const displayIp = lanIps.find((ip) => ip !== '127.0.0.1') ?? lanIps[0] ?? '127.0.0.1';
      this.hostAddress = `${displayIp}:${serverPort}`;
      this.browserUrl = `http://${displayIp}:${serverPort}/`;
      wsUrl = `ws://127.0.0.1:${serverPort}/ws`;
    }
    this.lastWsUrl = wsUrl;

    const disabledAiTeams = this.lastLobby.slots
      .slice(0, playerCount)
      .filter((s) => !s.isHost && !s.isHuman && s.aiEnabled === false)
      .map((s) => s.team);
    this.openSocket(wsUrl, () => {
      this.role = 'host';
      this.myTeam = 0;
      this.sendRaw({
        type: 'host_open',
        name: hostName,
        civ: this.lastLobby.slots[0]?.civ ?? 'oda',
        playerCount,
        startingAge,
        disabledAiTeams,
      });
      this.callbacks.onStatus(
        useCloud
          ? 'Подключение к серверу, открытие комнаты...'
          : `Сервер запущен на ПК! Друзья могут подключиться по ${this.hostAddress}`,
        'ok'
      );
      this.callbacks.onLobbyUpdated(this.getLobbyView());
    });
  }

  public async stopHost(): Promise<void> {
    this.disconnect(false);
    try {
      await fetch('/api/mp/stop', { method: 'POST' });
    } catch {
      // Ignore
    }
    this.hostAddress = '';
    this.browserUrl = '';
    this.roomCode = '';
    this.inviteUrl = '';
    this.callbacks.onStatus('Сервер остановлен.', 'neutral');
    this.callbacks.onLobbyUpdated(this.getLobbyView());
  }

  public joinHost(playerName: string, address: string, explicitRoomCode?: string): void {
    this.disconnect(false);
    this.intentionalLeave = false;
    this.playerName = playerName;
    const { cleanAddress, roomCode } = parseJoinInput(address, explicitRoomCode, this.detectCloudMode());
    this.roomCode = roomCode;
    const wsUrl = normalizeWsUrl(cleanAddress);
    this.lastWsUrl = wsUrl;
    this.callbacks.onStatus(
      roomCode ? `Подключение к ${wsUrl} (комната ${roomCode})...` : `Подключение к ${wsUrl}...`,
      'neutral'
    );

    this.openSocket(wsUrl, () => {
      this.role = 'client';
      this.sendRaw({
        type: 'join',
        name: playerName,
        roomCode: roomCode || undefined,
      });
    });
  }

  public async fetchOpenRooms(addressOverride?: string): Promise<MpOpenRoom[]> {
    const origin = normalizeHttpOrigin(addressOverride);
    try {
      const resp = await fetch(`${origin}/api/rooms`);
      if (!resp.ok) return [];
      const data = (await resp.json()) as unknown;
      const list = Array.isArray(data)
        ? data
        : data && typeof data === 'object' && Array.isArray((data as { rooms?: unknown[] }).rooms)
          ? (data as { rooms: unknown[] }).rooms
          : [];
      return list
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => ({
          roomCode: String(item.roomCode ?? ''),
          hostName: String(item.hostName ?? 'Хост'),
          humanCount: Math.max(1, Number(item.humanCount) || 1),
          playerCount: Math.max(2, Math.min(5, Number(item.playerCount) || 2)) as PlayerCount,
          startingAge: Math.max(1, Math.min(4, Number(item.startingAge) || 1)) as Age,
          started: Boolean(item.started),
        }))
        .filter((r) => r.roomCode.length > 0);
    } catch {
      return [];
    }
  }

  public disconnect(notifyStatus = true): void {
    this.intentionalLeave = true;
    this.clearReconnectTimer();
    this.clearPingTimer();
    this.reconnectAttempt = 0;
    this.awaitingRejoin = false;
    this.forceNextKeyframe = false;
    this.reconnectToken = '';
    this.lastWsUrl = '';
    this.playerName = '';
    this.myRttMs = 0;
    this.myE2eRttMs = 0;
    this.prevRttSampleMs = 0;
    this.jitterMs = 0;
    this.clientRtts.clear();
    this.currentSyncIntervalMs = 65;
    this.lastSyncIntervalMs = 65;
    this.consecutiveDownshiftSamples = 0;
    this.consecutiveUpshiftSamples = 0;
    this.consecutiveHighBufferSamples = 0;
    this.resetSyncCaches();
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.onmessage = null;
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.role = 'idle';
    this.myTeam = 0;
    this.roomCode = '';
    this.inviteUrl = '';
    this.pendingEvents = [];
    if (notifyStatus) {
      this.callbacks.onStatus('Отключено от сетевой комнаты.', 'neutral');
    }
    this.callbacks.onLobbyUpdated(this.getLobbyView());
  }

  public setSlotCiv(team: PlayableTeamId, civ: CivId): void {
    if (this.role === 'idle') {
      const slot = this.lastLobby.slots[team];
      if (slot) {
        slot.civ = civ;
        this.callbacks.onLobbyUpdated(this.getLobbyView());
      }
      return;
    }
    this.sendRaw({ type: 'set_civ', team, civ });
  }

  public setSlotAi(team: PlayableTeamId, enabled: boolean): void {
    if (this.role === 'host' && this.ws?.readyState === WebSocket.OPEN) {
      this.sendRaw({ type: 'set_slot_ai', team, enabled });
      return;
    }
    if (this.role === 'idle') {
      const slot = this.lastLobby.slots[team];
      if (slot && !slot.isHost && !slot.isHuman) {
        slot.aiEnabled = enabled;
        slot.name = enabled ? `ИИ Клан ${team + 1}` : 'Пустой слот (без ИИ)';
        this.callbacks.onLobbyUpdated(this.getLobbyView());
      }
    }
  }

  public setAllBotsEnabled(enabled: boolean): void {
    if (this.role === 'host' && this.ws?.readyState === WebSocket.OPEN) {
      this.sendRaw({ type: 'remove_all_ai', enabled });
      return;
    }
    if (this.role === 'idle') {
      for (const slot of this.lastLobby.slots) {
        if (!slot.isHost && !slot.isHuman) {
          slot.aiEnabled = enabled;
          slot.name = enabled ? `ИИ Клан ${slot.team + 1}` : 'Пустой слот (без ИИ)';
        }
      }
      this.callbacks.onLobbyUpdated(this.getLobbyView());
    }
  }

  public updateHostConfig(playerCount: PlayerCount, startingAge: Age): void {
    if (this.role === 'idle') {
      this.lastLobby.playerCount = playerCount;
      this.lastLobby.startingAge = startingAge;
      const nextSlots: MpLobbySlot[] = [];
      for (let t = 0; t < playerCount; t++) {
        const prev = this.lastLobby.slots[t];
        const aiEnabled = prev ? prev.aiEnabled !== false : true;
        const isHuman = prev ? prev.isHuman : t === 0;
        nextSlots.push({
          team: t as PlayableTeamId,
          name: prev
            ? prev.name
            : t === 0
              ? 'Сёгун-Хост'
              : aiEnabled
                ? `ИИ Клан ${t + 1}`
                : 'Пустой слот (без ИИ)',
          civ: prev ? prev.civ : (DEFAULT_LOBBY_CIVS[t % DEFAULT_LOBBY_CIVS.length] ?? 'oda'),
          isHuman,
          isHost: prev ? prev.isHost : t === 0,
          connected: false,
          aiEnabled: isHuman ? true : aiEnabled,
        });
      }
      this.lastLobby.slots = nextSlots;
      this.callbacks.onLobbyUpdated(this.getLobbyView());
      return;
    }
    if (this.role !== 'host') return;
    this.sendRaw({ type: 'set_config', playerCount, startingAge });
  }

  public sendChat(text: string): void {
    this.sendRaw({ type: 'chat', text });
  }

  public launchMatch(): void {
    if (this.role !== 'host') return;
    this.resetSyncCaches();
    const pCount = this.lastLobby.playerCount;
    const visibleSlots = this.lastLobby.slots.slice(0, pCount);
    const slotCivs = visibleSlots.map((s) => s.civ);
    const activeSlots = visibleSlots.filter((s) => s.isHost || s.isHuman || s.aiEnabled !== false);
    const activeTeams = activeSlots.map((s) => s.team);
    const humanTeams = activeSlots
      .filter((s) => s.isHost || s.isHuman)
      .map((s) => s.team);

    const config: GameConfig = {
      mode: 'skirmish',
      playerCiv: slotCivs[0] ?? 'oda',
      aiCiv: slotCivs[1] ?? 'takeda',
      playerCount: pCount,
      slotCivs,
      humanTeams,
      activeTeams,
      mapSize: 'medium',
      difficulty: 'normal',
      startingAge: this.lastLobby.startingAge,
      startingResources: { wood: 200, food: 200, gold: 100, stone: 200 },
      populationLimit: 125,
      seed: Math.floor(Math.random() * 900000) + 100000,
      revealMap: false,
    };
    this.sendRaw({ type: 'start_match', config });
  }

  public sendCommand(cmd: NetCommand): void {
    if (this.role !== 'client') return;
    this.sendRaw({ type: 'net_cmd', cmd });
  }

  public sendCommandFeedback(targetTeam: number, ok: boolean, reason?: string): void {
    if (this.role !== 'host') return;
    this.sendRaw({
      type: 'cmd_feedback',
      targetTeam,
      ok,
      ...(reason !== undefined ? { reason } : {}),
    });
  }

  public queueHostEvents(events: SimEvent[]): void {
    if (this.role !== 'host' || events.length === 0) return;
    for (let i = 0; i < events.length; i++) {
      this.pendingEvents.push(events[i]!);
    }
  }

  private clearPingTimer(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private resetSyncCaches(): void {
    this.syncSeq = 0;
    this.lastSyncSentMs = 0;
    this.lastResSent.clear();
    this.lastUnitSig.clear();
    this.lastUnitSlowSig.clear();
    this.lastBldgSig.clear();
    this.lastAnimalSig.clear();
    this.lastAnimalSlowSig.clear();
    this.lastPlayerSigs.clear();
    this.lastSacredSig = '';
    this.lastMetaSig = '';
    this.clientUnitCache.clear();
    this.clientAnimalCache.clear();
    this.clientPlayersCache = null;
    this.clientSacredCache = undefined;
    this.lastKeyframeReqMs = 0;
  }

  private downshiftSyncInterval(): void {
    const idx = SYNC_TIERS_MS.indexOf(this.currentSyncIntervalMs as (typeof SYNC_TIERS_MS)[number]);
    const nextIdx = idx === -1 ? 1 : Math.min(SYNC_TIERS_MS.length - 1, idx + 1);
    const nextInterval = SYNC_TIERS_MS[nextIdx] ?? 135;
    if (nextInterval > this.currentSyncIntervalMs) {
      this.currentSyncIntervalMs = nextInterval;
      this.lastSyncIntervalMs = nextInterval;
    }
  }

  private updateAdaptiveSyncInterval(worstRtt: number): void {
    const effectiveRtt = worstRtt + Math.round(this.jitterMs * 0.5);
    let targetInterval: (typeof SYNC_TIERS_MS)[number];
    if (effectiveRtt <= 135) {
      targetInterval = 65;
    } else if (effectiveRtt <= 220) {
      targetInterval = 80;
    } else if (effectiveRtt <= 320) {
      targetInterval = 105;
    } else {
      targetInterval = 135;
    }

    if (targetInterval > this.currentSyncIntervalMs) {
      this.consecutiveDownshiftSamples++;
      this.consecutiveUpshiftSamples = 0;
      if (this.consecutiveDownshiftSamples >= 2) {
        this.currentSyncIntervalMs = targetInterval;
        this.lastSyncIntervalMs = targetInterval;
        this.consecutiveDownshiftSamples = 0;
      }
    } else if (targetInterval < this.currentSyncIntervalMs) {
      if (this.ws && this.ws.bufferedAmount > 16_000) {
        this.consecutiveUpshiftSamples = 0;
        return;
      }
      this.consecutiveUpshiftSamples++;
      this.consecutiveDownshiftSamples = 0;
      if (this.consecutiveUpshiftSamples >= 2) {
        this.currentSyncIntervalMs = targetInterval;
        this.lastSyncIntervalMs = targetInterval;
        this.consecutiveUpshiftSamples = 0;
      }
    } else {
      this.consecutiveDownshiftSamples = 0;
      this.consecutiveUpshiftSamples = 0;
    }
  }

  /**
   * Immediately flushes a compact delta right after executing a remote client command,
   * eliminating artificial waiting before friends see their order respond!
   */
  public flushImmediateDelta(snapshot: SimSnapshot): void {
    if (this.role !== 'host' || this.ws?.readyState !== WebSocket.OPEN) return;
    if (this.ws.bufferedAmount > 20_000) return;
    const now = performance.now();
    if (now - this.lastSyncSentMs < 18) return;
    this.maybeBroadcastState(snapshot, false, true);
  }

  public maybeBroadcastState(snapshot: SimSnapshot, force = false, isImmediate = false): void {
    if (this.role !== 'host' || this.ws?.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    const forceKeyframe = force || this.forceNextKeyframe;
    if (!forceKeyframe && !isImmediate && now - this.lastSyncSentMs < this.currentSyncIntervalMs) return;

    if (this.ws.bufferedAmount > 16_000) {
      this.consecutiveHighBufferSamples++;
      this.consecutiveUpshiftSamples = 0;
      if (this.consecutiveHighBufferSamples >= 2) {
        this.downshiftSyncInterval();
        this.consecutiveHighBufferSamples = 0;
      }
    } else {
      this.consecutiveHighBufferSamples = 0;
    }

    if (!forceKeyframe && this.ws.bufferedAmount > 28_000) return; // Anti-bufferbloat cap
    this.lastSyncSentMs = now;
    this.forceNextKeyframe = false;
    this.lastSyncIntervalMs = this.currentSyncIntervalMs;

    const isKeyframe = forceKeyframe || this.syncSeq === 0 || (!isImmediate && this.syncSeq % 350 === 0);
    if (!isImmediate) {
      this.syncSeq++;
    }
    const isDelta = !isKeyframe;
    const q1 = (n: number): number => Math.round(n * 10) / 10;
    const q20 = (n: number): number => Math.round(n * 20) / 20;
    const q2 = (n: number): number => Math.round(n * 100) / 100;

    // Delta units: two-tier FNV-1a hashes -> full entity only on slow-field change, 10-number tuple on hot pose/hp/anim change
    const compactUnits: UnitEntity[] = [];
    const unitTuples: Array<[number, number, number, number, number, number, number, number, number, number]> = [];
    const removedUnitIds: number[] = [];
    if (isKeyframe) {
      this.lastUnitSig.clear();
      this.lastUnitSlowSig.clear();
    }
    const currentUnitIds = isDelta ? new Set<number>() : null;
    for (let i = 0; i < snapshot.units.length; i++) {
      const u = snapshot.units[i]!;
      if (currentUnitIds) currentUnitIds.add(u.id);
      const slowSig = computeUnitSlowSigHash(u);
      const fullSig = computeUnitSigHash(u, slowSig);
      const animIdx = ANIM_STATES.indexOf(u.animState);
      if (isKeyframe || !this.lastUnitSlowSig.has(u.id) || this.lastUnitSlowSig.get(u.id) !== slowSig || animIdx < 0) {
        this.lastUnitSlowSig.set(u.id, slowSig);
        this.lastUnitSig.set(u.id, fullSig);
        const cu: UnitEntity = {
          ...u,
          selected: false,
          waypoints: [],
          x: q1(u.x),
          y: q1(u.y),
          z: q1(u.z),
          vx: q1(u.vx),
          vz: q1(u.vz),
          rotation: q20(u.rotation),
          hp: Math.round(u.hp),
        };
        if (cu.heroMana !== undefined) cu.heroMana = q1(cu.heroMana);
        delete cu.shumonLastX;
        delete cu.shumonLastZ;
        delete cu.shumonStuckTimer;
        delete cu.pendingAttackTimer;
        delete cu.pendingAttackTargetId;
        delete cu.pendingAttackTargetType;
        delete cu.homePos;
        compactUnits.push(cu);
      } else if (this.lastUnitSig.get(u.id) !== fullSig) {
        this.lastUnitSig.set(u.id, fullSig);
        unitTuples.push([
          u.id,
          q1(u.x),
          q1(u.y),
          q1(u.z),
          q1(u.vx),
          q1(u.vz),
          q20(u.rotation),
          Math.round(u.hp),
          animIdx,
          u.attackSeq ?? 0,
        ]);
      }
    }
    if (currentUnitIds) {
      for (const prevId of this.lastUnitSig.keys()) {
        if (!currentUnitIds.has(prevId)) {
          removedUnitIds.push(prevId);
          this.lastUnitSig.delete(prevId);
          this.lastUnitSlowSig.delete(prevId);
        }
      }
    }

    // Delta buildings (quantized buildProgress & queue progress)
    const compactBuildings: BuildingEntity[] = [];
    const removedBuildingIds: number[] = [];
    if (isKeyframe) {
      this.lastBldgSig.clear();
    }
    const currentBuildingIds = isDelta ? new Set<number>() : null;
    for (let i = 0; i < snapshot.buildings.length; i++) {
      const b = snapshot.buildings[i]!;
      if (currentBuildingIds) currentBuildingIds.add(b.id);
      const q0 = b.queue[0];
      const sig =
        `${b.hp.toFixed(0)}|${Math.floor(b.buildProgress * 10)}|${b.isConstructed ? 1 : 0}|` +
        `${(b.gateOpenProgress ?? 0).toFixed(2)}|${b.gateLocked ? 1 : 0}|${b.team}|` +
        `${b.queue.length}|${q0 ? Math.floor(q0.progress * 5) : ''}|${b.demonBurning ? 1 : 0}|` +
        `${b.garrisonedUnitIds.length}|${b.foodRemaining !== undefined ? (b.foodRemaining <= 0 ? 0 : Math.ceil(b.foodRemaining / 5)) : ''}|` +
        `${b.rallyPoint ? `${Math.round(b.rallyPoint.x)},${Math.round(b.rallyPoint.z)}` : ''}`;
      if (isKeyframe || this.lastBldgSig.get(b.id) !== sig) {
        this.lastBldgSig.set(b.id, sig);
        compactBuildings.push({ ...b, selected: false });
      }
    }
    if (currentBuildingIds) {
      for (const prevId of this.lastBldgSig.keys()) {
        if (!currentBuildingIds.has(prevId)) {
          removedBuildingIds.push(prevId);
          this.lastBldgSig.delete(prevId);
        }
      }
    }

    // Delta animals (two-tier: slow fields vs hot tuple)
    const compactAnimals: AnimalEntity[] = [];
    const animalTuples: Array<[number, number, number, number, number, number, number, number, number, number]> = [];
    const removedAnimalIds: number[] = [];
    if (isKeyframe) {
      this.lastAnimalSig.clear();
      this.lastAnimalSlowSig.clear();
    }
    const currentAnimalIds = isDelta ? new Set<number>() : null;
    for (let i = 0; i < snapshot.animals.length; i++) {
      const a = snapshot.animals[i]!;
      if (currentAnimalIds) currentAnimalIds.add(a.id);
      const slowSig =
        `${a.kind}|${a.team ?? ''}|${a.dead ? 1 : 0}|${Math.round(a.maxHp)}|` +
        `${a.grappleTargetId ?? ''}|${Math.round(a.grappleTimer ?? 0)}|${a.targetUnitId ?? ''}|${a.isHostile ? 1 : 0}`;
      const fullSig =
        `${slowSig}|${Math.round(a.x * 10)}|${Math.round(a.y * 10)}|${Math.round(a.z * 10)}|` +
        `${Math.round(a.vx * 10)}|${Math.round(a.vz * 10)}|${Math.round(a.rotation * 12)}|` +
        `${Math.round(a.hp)}|${a.animState}|${Math.round(a.foodRemaining)}`;
      const aAnimIdx = ANIMAL_ANIM_STATES.indexOf(a.animState);
      if (isKeyframe || !this.lastAnimalSlowSig.has(a.id) || this.lastAnimalSlowSig.get(a.id) !== slowSig || aAnimIdx < 0) {
        this.lastAnimalSlowSig.set(a.id, slowSig);
        this.lastAnimalSig.set(a.id, fullSig);
        compactAnimals.push({
          ...a,
          x: q1(a.x),
          y: q1(a.y),
          z: q1(a.z),
          vx: q1(a.vx),
          vz: q1(a.vz),
          rotation: q20(a.rotation),
          hp: Math.round(a.hp),
          foodRemaining: Math.round(a.foodRemaining),
        });
      } else if (this.lastAnimalSig.get(a.id) !== fullSig) {
        this.lastAnimalSig.set(a.id, fullSig);
        animalTuples.push([
          a.id,
          q1(a.x),
          q1(a.y),
          q1(a.z),
          q1(a.vx),
          q1(a.vz),
          q20(a.rotation),
          Math.round(a.hp),
          aAnimIdx,
          Math.round(a.foodRemaining),
        ]);
      }
    }
    if (currentAnimalIds) {
      for (const prevId of this.lastAnimalSig.keys()) {
        if (!currentAnimalIds.has(prevId)) {
          removedAnimalIds.push(prevId);
          this.lastAnimalSig.delete(prevId);
          this.lastAnimalSlowSig.delete(prevId);
        }
      }
    }

    // Delta resources
    const resourceDeltas: CompactResourceDelta[] = [];
    if (isKeyframe) {
      this.lastResSent.clear();
    }
    for (let i = 0; i < snapshot.resources.length; i++) {
      const r = snapshot.resources[i]!;
      const sig = `${r.amount}|${r.depleted ? 1 : 0}`;
      const prevSig = this.lastResSent.get(r.id);
      if (isKeyframe) {
        if (r.depleted || r.amount < r.maxAmount) {
          this.lastResSent.set(r.id, sig);
          resourceDeltas.push({ id: r.id, amount: r.amount, depleted: r.depleted });
        }
      } else if (prevSig !== undefined ? prevSig !== sig : r.depleted || r.amount < r.maxAmount) {
        this.lastResSent.set(r.id, sig);
        resourceDeltas.push({ id: r.id, amount: r.amount, depleted: r.depleted });
      }
    }

    // Meta / Quests (send only on keyframe or change)
    const tSig = snapshot.treasures.map((t) => `${t.id}:${t.claimed ? 1 : 0}:${t.claimedBy ?? ''}`).join(',');
    const sq = snapshot.samuraiQuest;
    const eq = snapshot.edoiaQuest;
    const pqSig = snapshot.peasantQuests
      .map((q) => `${q.id}:${q.status}:${q.acceptedByTeam ?? ''}:${Math.round(q.declineCooldown ?? 0)}`)
      .join(',');
    const metaSig =
      `${tSig}|${sq.phase}:${sq.acceptedByTeam ?? ''}:${sq.banditsAlive}|` +
      `${eq.phase}:${eq.acceptedByTeam ?? ''}:${eq.shumonRemaining}|${pqSig}`;
    const sendMeta = isKeyframe || metaSig !== this.lastMetaSig;
    if (sendMeta) {
      this.lastMetaSig = metaSig;
    }

    // SacredSites delta (send only on keyframe or owner/progress/contested change)
    const sacredSig = (snapshot.sacredSites ?? [])
      .map((s) => `${s.id}:${s.ownerTeam ?? ''}:${s.capturingTeam ?? ''}:${Math.round(s.progress * 10)}:${s.contested ? 1 : 0}`)
      .join(',');
    const sendSacred = isKeyframe || sacredSig !== this.lastSacredSig;
    if (sendSacred) {
      this.lastSacredSig = sacredSig;
    }

    // Players delta (send full players on keyframe, only changed teams in playerPatch on delta)
    const syncedPlayers: SimSnapshot['players'] = { ...snapshot.players };
    const playerPatch: Partial<SimSnapshot['players']> = {};
    let hasPlayerPatch = false;
    if (isKeyframe) {
      this.lastPlayerSigs.clear();
    }
    for (const teamKey of Object.keys(syncedPlayers)) {
      const t = Number(teamKey) as keyof SimSnapshot['players'];
      const p = syncedPlayers[t];
      if (!p) continue;
      const normalizedPlayer = {
        ...p,
        townGuardCooldown: q2(p.townGuardCooldown ?? 0),
      };
      syncedPlayers[t] = normalizedPlayer;
      const pSig =
        `${Math.round(p.resources.wood)},${Math.round(p.resources.food)},${Math.round(p.resources.gold)},${Math.round(p.resources.stone)}|` +
        `${Math.round(p.spirit)}|${p.age}|${p.ageUpInProgress ?? ''}|${p.population}/${p.popCap}/${p.maxPopCap}|` +
        `${p.defeated ? 1 : 0}|${Math.round(p.alignment)}|${p.kitsuneGrantedTiers.length}:${p.oniGrantedTiers.length}|` +
        `${p.researchedTechs.length}:${p.techsInProgress.length}|${Math.round((p.townGuardCooldown ?? 0) * 2)}|` +
        `${p.sunmoGiftUnlocked ? 1 : 0}:${Math.round((p.sunmoGiftCooldown ?? 0) * 2)}:${Math.round((p.altarPrayerCooldown ?? 0) * 2)}|` +
        `${p.heroSavedKind ?? ''}:${p.heroSavedLevel ?? 0}|` +
        `${Math.ceil(p.brushCooldowns.bloom ?? 0)},${Math.ceil(p.brushCooldowns.thunder ?? 0)},${Math.ceil(p.brushCooldowns.gale ?? 0)},${Math.ceil(p.brushCooldowns.sunrise ?? 0)}|` +
        `${p.stats.unitsTrained}:${p.stats.unitsLost}:${p.stats.enemiesKilled}:${p.stats.buildingsBuilt}:${p.stats.buildingsRazed}`;
      if (isKeyframe) {
        this.lastPlayerSigs.set(teamKey, pSig);
      } else if (this.lastPlayerSigs.get(teamKey) !== pSig) {
        this.lastPlayerSigs.set(teamKey, pSig);
        playerPatch[t] = normalizedPlayer;
        hasPlayerPatch = true;
      }
    }

    const state: Omit<CompactStateSync, 'players'> & { players?: SimSnapshot['players'] } = {
      isDelta,
      syncIntervalMs: this.currentSyncIntervalMs,
      ...(removedUnitIds.length > 0 ? { removedUnitIds } : {}),
      ...(removedBuildingIds.length > 0 ? { removedBuildingIds } : {}),
      ...(removedAnimalIds.length > 0 ? { removedAnimalIds } : {}),
      ...(unitTuples.length > 0 ? { unitTuples } : {}),
      ...(animalTuples.length > 0 ? { animalTuples } : {}),
      ...(hasPlayerPatch ? { playerPatch } : {}),
      tick: snapshot.tick,
      elapsedSeconds: snapshot.elapsedSeconds,
      paused: snapshot.paused,
      gameSpeed: snapshot.gameSpeed,
      winner: snapshot.winner,
      playerCount: snapshot.playerCount,
      ...(isKeyframe ? { players: syncedPlayers } : {}),
      units: compactUnits,
      buildings: compactBuildings,
      animals: compactAnimals,
      projectiles: snapshot.projectiles,
      ...(sendMeta ? { treasures: snapshot.treasures } : {}),
      ...(sendSacred ? { sacredSites: snapshot.sacredSites } : {}),
      lavaFissures: snapshot.lavaFissures,
      solarSuns: snapshot.solarSuns,
      ...(snapshot.solarReveals && snapshot.solarReveals.length > 0 ? { solarReveals: snapshot.solarReveals } : {}),
      ...(snapshot.sacredVictoryTeam !== undefined ? { sacredVictoryTeam: snapshot.sacredVictoryTeam } : {}),
      ...(snapshot.sacredVictoryTimer !== undefined ? { sacredVictoryTimer: snapshot.sacredVictoryTimer } : {}),
      ...(snapshot.victoryReason !== undefined ? { victoryReason: snapshot.victoryReason } : {}),
      ...(sendMeta ? { samuraiQuest: snapshot.samuraiQuest } : {}),
      ...(sendMeta ? { edoiaQuest: snapshot.edoiaQuest } : {}),
      ...(sendMeta ? { peasantQuests: snapshot.peasantQuests } : {}),
      sunmoPeaceTimer: snapshot.sunmoPeaceTimer,
      activeDialog: snapshot.activeDialog,
      resourceDeltas,
      events: this.pendingEvents.splice(0),
    };

    this.sendRaw({ type: 'state_sync', state });
  }

  private openSocket(wsUrl: string, onOpen: () => void): void {
    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      this.callbacks.onStatus(`Некорректный адрес сервера: ${wsUrl}`, 'err');
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      this.clearPingTimer();
      this.myRttMs = 0;
      this.myE2eRttMs = 0;
      this.prevRttSampleMs = 0;
      this.jitterMs = 0;
      this.clientRtts.clear();
      this.currentSyncIntervalMs = 65;
      this.lastSyncIntervalMs = 65;
      this.consecutiveDownshiftSamples = 0;
      this.consecutiveUpshiftSamples = 0;
      this.consecutiveHighBufferSamples = 0;
      this.sendRaw({ type: 'net_ping', t: Date.now() });
      this.pingTimer = window.setInterval(() => {
        this.sendRaw({ type: 'net_ping', t: Date.now() });
        if (this.role === 'client') {
          this.sendRaw({ type: 'e2e_ping', t: Date.now() });
        }
      }, 2000);
      onOpen();
    };

    ws.onmessage = (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'welcome': {
          const isRejoin = Boolean(msg.rejoined) || this.awaitingRejoin;
          this.awaitingRejoin = false;
          this.reconnectAttempt = 0;
          this.clearReconnectTimer();
          if (typeof msg.reconnectToken === 'string' && msg.reconnectToken.length > 0) {
            this.reconnectToken = msg.reconnectToken;
          }

          this.myTeam = (Number(msg.team) || 0) as PlayableTeamId;
          this.role = msg.isHost ? 'host' : 'client';
          if (msg.lobby) this.lastLobby = msg.lobby as RawServerLobby;
          const serverRoomCode = msg.roomCode !== undefined ? String(msg.roomCode || '').trim() : '';
          this.roomCode = serverRoomCode || (this.role === 'client' ? this.roomCode : '');
          const baseUrl = (
            this.detectCloudMode() && typeof window !== 'undefined'
              ? `${window.location.origin}/`
              : this.browserUrl || (typeof window !== 'undefined' ? `${window.location.origin}/` : '')
          ).split('?')[0]!;
          this.inviteUrl = this.roomCode && baseUrl
            ? `${baseUrl}?room=${encodeURIComponent(this.roomCode)}`
            : baseUrl;

          if (isRejoin && this.role === 'host') {
            this.forceNextKeyframe = true;
          }
          if (this.role === 'client') {
            this.sendRaw({ type: 'e2e_ping', t: Date.now() });
          }

          this.callbacks.onLobbyUpdated(this.getLobbyView());
          this.callbacks.onStatus(
            isRejoin
              ? `Переподключено к комнате ${this.roomCode}!`
              : this.role === 'host'
                ? this.roomCode
                  ? `Комната ${this.roomCode} открыта! Отправьте ссылку друзьям.`
                  : `Сервер активен (${this.hostAddress}). Ожидание игроков...`
                : `Подключено к хосту! Вы играете за Клан ${this.myTeam + 1}.`,
            'ok'
          );
          break;
        }
        case 'lobby_state': {
          if (msg.lobby) {
            this.lastLobby = msg.lobby as RawServerLobby;
            for (const slot of this.lastLobby.slots) {
              if (!slot.isHuman) {
                this.clientRtts.delete(slot.team);
              }
            }
            this.callbacks.onLobbyUpdated(this.getLobbyView());
          }
          break;
        }
        case 'chat': {
          this.callbacks.onChat(String(msg.sender ?? ''), String(msg.text ?? ''));
          break;
        }
        case 'start_match': {
          if (msg.lobby) this.lastLobby = msg.lobby as RawServerLobby;
          const cfg = msg.config as GameConfig;
          if (cfg) {
            this.callbacks.onMatchStart(cfg, this.myTeam, this.role === 'host');
          }
          break;
        }
        case 'net_cmd': {
          if (this.role === 'host' && msg.cmd) {
            this.callbacks.onRemoteCommand((Number(msg.team) || 0) as PlayableTeamId, msg.cmd as NetCommand);
          }
          break;
        }
        case 'cmd_feedback': {
          this.callbacks.onCommandFeedback?.({
            ok: Boolean(msg.ok),
            reason: typeof msg.reason === 'string' ? msg.reason : undefined,
          });
          break;
        }
        case 'request_keyframe': {
          if (this.role === 'host') {
            this.forceNextKeyframe = true;
          }
          break;
        }
        case 'state_sync': {
          if (this.role === 'client' && msg.state) {
            const syncState = msg.state as CompactStateSync;
            if (
              typeof syncState.syncIntervalMs === 'number' &&
              Number.isFinite(syncState.syncIntervalMs) &&
              syncState.syncIntervalMs > 0
            ) {
              this.lastSyncIntervalMs = syncState.syncIntervalMs;
              this.currentSyncIntervalMs = syncState.syncIntervalMs;
            }

            if (!syncState.isDelta) {
              this.clientUnitCache.clear();
              for (let i = 0; i < syncState.units.length; i++) {
                const u = syncState.units[i]!;
                this.clientUnitCache.set(u.id, u);
              }
              this.clientAnimalCache.clear();
              for (let i = 0; i < syncState.animals.length; i++) {
                const a = syncState.animals[i]!;
                this.clientAnimalCache.set(a.id, a);
              }
              if (syncState.players) {
                this.clientPlayersCache = syncState.players;
              }
              if (syncState.sacredSites !== undefined) {
                this.clientSacredCache = syncState.sacredSites;
              }
            } else {
              let needsKeyframe = false;
              if (syncState.removedUnitIds) {
                for (let i = 0; i < syncState.removedUnitIds.length; i++) {
                  this.clientUnitCache.delete(syncState.removedUnitIds[i]!);
                }
              }
              if (syncState.removedAnimalIds) {
                for (let i = 0; i < syncState.removedAnimalIds.length; i++) {
                  this.clientAnimalCache.delete(syncState.removedAnimalIds[i]!);
                }
              }
              for (let i = 0; i < syncState.units.length; i++) {
                const u = syncState.units[i]!;
                this.clientUnitCache.set(u.id, u);
              }
              if (syncState.unitTuples) {
                for (let i = 0; i < syncState.unitTuples.length; i++) {
                  const tuple = syncState.unitTuples[i]!;
                  const id = tuple[0];
                  const prev = this.clientUnitCache.get(id);
                  if (!prev) {
                    needsKeyframe = true;
                  } else {
                    const merged: UnitEntity = {
                      ...prev,
                      x: tuple[1],
                      y: tuple[2],
                      z: tuple[3],
                      vx: tuple[4],
                      vz: tuple[5],
                      rotation: tuple[6],
                      hp: tuple[7],
                      animState: ANIM_STATES[tuple[8]] ?? prev.animState,
                      attackSeq: tuple[9],
                    };
                    this.clientUnitCache.set(id, merged);
                    syncState.units.push(merged);
                  }
                }
              }

              for (let i = 0; i < syncState.animals.length; i++) {
                const a = syncState.animals[i]!;
                this.clientAnimalCache.set(a.id, a);
              }
              if (syncState.animalTuples) {
                for (let i = 0; i < syncState.animalTuples.length; i++) {
                  const tuple = syncState.animalTuples[i]!;
                  const id = tuple[0];
                  const prev = this.clientAnimalCache.get(id);
                  if (!prev) {
                    needsKeyframe = true;
                  } else {
                    const merged: AnimalEntity = {
                      ...prev,
                      x: tuple[1],
                      y: tuple[2],
                      z: tuple[3],
                      vx: tuple[4],
                      vz: tuple[5],
                      rotation: tuple[6],
                      hp: tuple[7],
                      animState: ANIMAL_ANIM_STATES[tuple[8]] ?? prev.animState,
                      foodRemaining: tuple[9],
                    };
                    this.clientAnimalCache.set(id, merged);
                    syncState.animals.push(merged);
                  }
                }
              }

              if (syncState.playerPatch && this.clientPlayersCache) {
                this.clientPlayersCache = {
                  ...this.clientPlayersCache,
                  ...syncState.playerPatch,
                } as SimSnapshot['players'];
                syncState.players = this.clientPlayersCache;
              } else if (syncState.players) {
                this.clientPlayersCache = syncState.players;
              } else if (this.clientPlayersCache) {
                syncState.players = this.clientPlayersCache;
              }

              if (syncState.sacredSites !== undefined) {
                this.clientSacredCache = syncState.sacredSites;
              } else if (this.clientSacredCache !== undefined) {
                syncState.sacredSites = this.clientSacredCache;
              }

              if (needsKeyframe || !this.clientPlayersCache) {
                const nowMs = Date.now();
                if (nowMs - this.lastKeyframeReqMs >= 1500) {
                  this.lastKeyframeReqMs = nowMs;
                  this.sendRaw({ type: 'request_keyframe' });
                }
                if (!this.clientPlayersCache) break;
              }
            }

            this.callbacks.onStateSync(syncState);
          }
          break;
        }
        case 'peer_reconnecting': {
          const graceSec = Number(msg.graceSeconds) || 25;
          const peerName = String(msg.name ?? 'Игрок');
          this.callbacks.onStatus(
            `${peerName} потерял связь. Ожидание переподключения (${graceSec}с)...`,
            'neutral'
          );
          break;
        }
        case 'peer_rejoined': {
          const peerName = String(msg.name ?? 'Игрок');
          if (this.role === 'host') {
            this.forceNextKeyframe = true;
          }
          this.callbacks.onStatus(`${peerName} вернулся в игру!`, 'ok');
          break;
        }
        case 'net_pong': {
          const sentAt = Number(msg.t);
          if (!Number.isFinite(sentAt) || sentAt <= 0) break;
          const rtt = Math.max(1, Math.min(2000, Date.now() - sentAt));
          if (this.prevRttSampleMs > 0) {
            this.jitterMs += (Math.abs(rtt - this.prevRttSampleMs) - this.jitterMs) * 0.25;
          }
          this.prevRttSampleMs = rtt;
          this.myRttMs = this.myRttMs === 0 ? rtt : Math.round(this.myRttMs * 0.65 + rtt * 0.35);
          if (this.role === 'client') {
            if (this.myE2eRttMs === 0) {
              this.sendRaw({ type: 'client_rtt', rtt: this.myRttMs });
              this.callbacks.onPingUpdated?.(this.myRttMs, Math.round(1000 / this.currentSyncIntervalMs), this.myRttMs);
            } else {
              this.callbacks.onPingUpdated?.(this.myE2eRttMs, Math.round(1000 / this.currentSyncIntervalMs), this.myRttMs);
            }
          } else if (this.role === 'host') {
            const worstRtt = Math.max(this.myRttMs, ...this.clientRtts.values());
            this.updateAdaptiveSyncInterval(worstRtt);
            this.callbacks.onPingUpdated?.(worstRtt, Math.round(1000 / this.currentSyncIntervalMs), this.myRttMs);
          }
          break;
        }
        case 'e2e_ping': {
          if (this.role === 'host') {
            this.sendRaw({ type: 'e2e_pong', toTeam: Number(msg.fromTeam), t: msg.t });
          }
          break;
        }
        case 'e2e_pong': {
          if (this.role !== 'client') break;
          const sentAt = Number(msg.t);
          if (!Number.isFinite(sentAt) || sentAt <= 0) break;
          const e2eRtt = Math.max(1, Math.min(3000, Date.now() - sentAt));
          this.myE2eRttMs = this.myE2eRttMs === 0 ? e2eRtt : Math.round(this.myE2eRttMs * 0.65 + e2eRtt * 0.35);
          this.sendRaw({ type: 'client_rtt', rtt: this.myE2eRttMs });
          this.callbacks.onPingUpdated?.(this.myE2eRttMs, Math.round(1000 / this.currentSyncIntervalMs), this.myRttMs);
          break;
        }
        case 'client_rtt': {
          if (this.role !== 'host') break;
          const team = Number(msg.team);
          const rtt = Math.max(0, Math.min(2000, Number(msg.rtt) || 0));
          if (Number.isInteger(team) && team >= 0) {
            this.clientRtts.set(team, rtt);
          }
          const worstRtt = Math.max(this.myRttMs, ...this.clientRtts.values());
          this.updateAdaptiveSyncInterval(worstRtt);
          this.callbacks.onPingUpdated?.(worstRtt, Math.round(1000 / this.currentSyncIntervalMs));
          break;
        }
        case 'host_closed': {
          const reason = String(msg.message ?? 'Хост закрыл сервер.');
          this.disconnect(false);
          this.callbacks.onHostClosed(reason);
          break;
        }
        case 'error': {
          const errMsg = String(msg.message ?? 'Ошибка сервера.');
          if (this.awaitingRejoin) {
            const wasStarted = this.lastLobby.started;
            this.disconnect(false);
            this.callbacks.onStatus(errMsg, 'err');
            if (wasStarted) {
              this.callbacks.onHostClosed(errMsg);
            }
          } else {
            this.callbacks.onStatus(errMsg, 'err');
          }
          break;
        }
        default:
          break;
      }
    };

    ws.onerror = () => {
      if (this.reconnectAttempt === 0 && !this.awaitingRejoin) {
        this.callbacks.onStatus(
          'Не удалось подключиться к серверу. Проверьте IP:Порт и запущен ли сервер у хоста.',
          'err'
        );
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.clearPingTimer();
      this.ws = null;

      const canAutoReconnect =
        !this.intentionalLeave &&
        Boolean(this.roomCode) &&
        Boolean(this.reconnectToken) &&
        Boolean(this.lastWsUrl) &&
        this.reconnectAttempt < RECONNECT_BACKOFF_MS.length;

      if (canAutoReconnect) {
        const delayMs = RECONNECT_BACKOFF_MS[this.reconnectAttempt] ?? 8000;
        this.reconnectAttempt++;
        this.awaitingRejoin = true;
        this.callbacks.onStatus(
          `Переподключение к комнате... (попытка ${this.reconnectAttempt}/${RECONNECT_BACKOFF_MS.length})`,
          'neutral'
        );
        this.clearReconnectTimer();
        this.reconnectTimer = window.setTimeout(() => {
          this.reconnectTimer = null;
          if (this.intentionalLeave || !this.roomCode || !this.reconnectToken || !this.lastWsUrl) {
            return;
          }
          this.openSocket(this.lastWsUrl, () => {
            this.sendRaw({
              type: 'rejoin',
              roomCode: this.roomCode,
              reconnectToken: this.reconnectToken,
              name: this.playerName,
            });
          });
        }, delayMs);
        return;
      }

      const wasRole = this.role;
      const wasStarted = this.lastLobby.started;
      this.clearReconnectTimer();
      this.reconnectAttempt = 0;
      this.awaitingRejoin = false;
      this.forceNextKeyframe = false;
      this.reconnectToken = '';
      this.lastWsUrl = '';
      this.playerName = '';
      this.myRttMs = 0;
      this.myE2eRttMs = 0;
      this.prevRttSampleMs = 0;
      this.jitterMs = 0;
      this.clientRtts.clear();
      this.currentSyncIntervalMs = 65;
      this.lastSyncIntervalMs = 65;
      this.consecutiveDownshiftSamples = 0;
      this.consecutiveUpshiftSamples = 0;
      this.consecutiveHighBufferSamples = 0;
      this.resetSyncCaches();
      this.role = 'idle';
      this.roomCode = '';
      this.inviteUrl = '';
      if (wasRole === 'client' || wasRole === 'host') {
        this.callbacks.onStatus('Соединение с комнатой потеряно.', 'err');
      }
      this.callbacks.onLobbyUpdated(this.getLobbyView());
      if (wasStarted && wasRole === 'client') {
        this.callbacks.onHostClosed('Соединение с сервером потеряно.');
      }
    };
  }

  private sendRaw(obj: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(obj));
    } catch {
      // Ignore send failure
    }
  }
}
