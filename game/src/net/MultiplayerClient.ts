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
  | { type: 'move'; unitIds: number[]; x: number; z: number; attackMove: boolean }
  | { type: 'attack_unit'; unitIds: number[]; targetId: number }
  | { type: 'attack_building'; unitIds: number[]; targetId: number }
  | { type: 'hunt_animal'; unitIds: number[]; animalId: number }
  | { type: 'gather'; unitIds: number[]; resourceId: number }
  | { type: 'gather_farm'; unitIds: number[]; farmId: number }
  | { type: 'repair'; unitIds: number[]; buildingId: number }
  | { type: 'return_resource'; unitIds: number[]; dropoffId: number }
  | { type: 'garrison'; unitIds: number[]; buildingId: number }
  | { type: 'ungarrison'; buildingId: number }
  | { type: 'set_rally'; buildingId: number; x: number; z: number }
  | { type: 'build'; unitIds: number[]; kind: BuildingKind; x: number; z: number; rotation: number }
  | { type: 'build_wall_line'; unitIds: number[]; segments: Array<{ x: number; z: number; rotation: number }> }
  | { type: 'queue_unit'; buildingId: number; unitKind: UnitKind }
  | { type: 'queue_tech'; buildingId: number; techId: TechId }
  | { type: 'queue_age_up'; buildingId: number; ageTechId: AgeTechId }
  | { type: 'cancel_queue'; buildingId: number; index: number }
  | { type: 'cancel_building'; buildingId: number }
  | { type: 'demolish_building'; buildingId: number }
  | { type: 'toggle_gate_lock'; buildingId: number }
  | { type: 'convert_wall_to_gate'; wallBuildingId: number }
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
  removedUnitIds?: number[];
  removedBuildingIds?: number[];
  removedAnimalIds?: number[];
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
  lavaFissures: SimSnapshot['lavaFissures'];
  solarSuns: SimSnapshot['solarSuns'];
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
  onPingUpdated?: (rttMs: number, syncHz: number) => void;
}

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

  const roomCode = (explicitRoomCode ?? '').trim() || urlRoomParam || '';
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

export class MultiplayerSession {
  private ws: WebSocket | null = null;
  private role: 'idle' | 'host' | 'client' = 'idle';
  private myTeam: PlayableTeamId = 0;
  private hostAddress = '';
  private browserUrl = '';
  private roomCode = '';
  private inviteUrl = '';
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
  private clientRtts = new Map<number, number>();
  private currentSyncIntervalMs = 85;
  private syncSeq = 0;
  private lastResSent = new Map<number, string>();
  private lastUnitSig = new Map<number, string>();
  private lastBldgSig = new Map<number, string>();
  private lastAnimalSig = new Map<number, string>();
  private lastMetaSig = '';

  constructor(callbacks: MpSessionCallbacks) {
    this.callbacks = callbacks;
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
    const { cleanAddress, roomCode } = parseJoinInput(address, explicitRoomCode, this.detectCloudMode());
    this.roomCode = roomCode;
    const wsUrl = normalizeWsUrl(cleanAddress);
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
    this.clearPingTimer();
    this.myRttMs = 0;
    this.clientRtts.clear();
    this.currentSyncIntervalMs = 85;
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

  private resetSyncCaches(): void {
    this.syncSeq = 0;
    this.lastSyncSentMs = 0;
    this.lastResSent.clear();
    this.lastUnitSig.clear();
    this.lastBldgSig.clear();
    this.lastAnimalSig.clear();
    this.lastMetaSig = '';
  }

  private updateAdaptiveSyncInterval(worstRtt: number): void {
    if (worstRtt <= 60) {
      this.currentSyncIntervalMs = 85;
    } else if (worstRtt <= 130) {
      this.currentSyncIntervalMs = 105;
    } else if (worstRtt <= 220) {
      this.currentSyncIntervalMs = 130;
    } else {
      this.currentSyncIntervalMs = 165;
    }
  }

  public maybeBroadcastState(snapshot: SimSnapshot, force = false): void {
    if (this.role !== 'host' || this.ws?.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (!force && now - this.lastSyncSentMs < this.currentSyncIntervalMs) return;
    if (!force && this.ws.bufferedAmount > 48_000) return; // Stricter Radmin VPN anti-bufferbloat cap
    this.lastSyncSentMs = now;

    const isKeyframe = force || this.syncSeq % 25 === 0;
    this.syncSeq++;
    const isDelta = !isKeyframe;
    const q2 = (n: number): number => Math.round(n * 100) / 100;

    // Delta units: strip waypoints & host-only AI fields, send only changed/new units on delta frames
    const compactUnits: UnitEntity[] = [];
    const removedUnitIds: number[] = [];
    if (isKeyframe) {
      this.lastUnitSig.clear();
    }
    const currentUnitIds = isDelta ? new Set<number>() : null;
    for (let i = 0; i < snapshot.units.length; i++) {
      const u = snapshot.units[i]!;
      if (currentUnitIds) currentUnitIds.add(u.id);
      const sig =
        `${Math.round(u.x * 10)}|${Math.round(u.z * 10)}|${Math.round(u.y * 10)}|` +
        `${Math.round(u.vx * 10)}|${Math.round(u.vz * 10)}|${Math.round(u.rotation * 10)}|` +
        `${Math.round(u.hp)}|${u.animState}|${u.team}|${u.garrisonedInId ?? ''}|` +
        `${u.carryAmount}|${Math.round(u.heroMana ?? 0)}|${u.attackSeq ?? 0}|` +
        `${u.flyingTimer ? 1 : 0}|${u.possessedByTeam ?? ''}|${u.jorogumoMutated ? 1 : 0}|` +
        `${u.ondekoSpinning ? 1 : 0}|${u.danceTranceTimer ? 1 : 0}|${u.stealthTimer ? 1 : 0}|` +
        `${u.devouredByHeroId ?? ''}|${u.heroCastAnimState ?? ''}|${u.shiroDismountedTimer ? 1 : 0}`;
      if (isKeyframe || this.lastUnitSig.get(u.id) !== sig) {
        this.lastUnitSig.set(u.id, sig);
        const cu: UnitEntity = {
          ...u,
          selected: false,
          waypoints: [],
          x: q2(u.x),
          y: q2(u.y),
          z: q2(u.z),
          vx: q2(u.vx),
          vz: q2(u.vz),
          rotation: q2(u.rotation),
          hp: q2(u.hp),
        };
        if (cu.heroMana !== undefined) cu.heroMana = q2(cu.heroMana);
        delete cu.shumonLastX;
        delete cu.shumonLastZ;
        delete cu.shumonStuckTimer;
        delete cu.pendingAttackTimer;
        delete cu.pendingAttackTargetId;
        delete cu.pendingAttackTargetType;
        delete cu.homePos;
        compactUnits.push(cu);
      }
    }
    if (currentUnitIds) {
      for (const prevId of this.lastUnitSig.keys()) {
        if (!currentUnitIds.has(prevId)) {
          removedUnitIds.push(prevId);
          this.lastUnitSig.delete(prevId);
        }
      }
    }

    // Delta buildings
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
        `${b.hp.toFixed(0)}|${b.buildProgress.toFixed(2)}|${b.isConstructed ? 1 : 0}|` +
        `${(b.gateOpenProgress ?? 0).toFixed(2)}|${b.gateLocked ? 1 : 0}|${b.team}|` +
        `${b.queue.length}|${q0 ? q0.progress.toFixed(2) : ''}|${b.demonBurning ? 1 : 0}|` +
        `${b.garrisonedUnitIds.length}|${b.foodRemaining !== undefined ? Math.round(b.foodRemaining) : ''}|` +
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

    // Delta animals (quantized)
    const compactAnimals: AnimalEntity[] = [];
    const removedAnimalIds: number[] = [];
    if (isKeyframe) {
      this.lastAnimalSig.clear();
    }
    const currentAnimalIds = isDelta ? new Set<number>() : null;
    for (let i = 0; i < snapshot.animals.length; i++) {
      const a = snapshot.animals[i]!;
      if (currentAnimalIds) currentAnimalIds.add(a.id);
      const sig =
        `${Math.round(a.x * 6)}|${Math.round(a.z * 6)}|${a.hp.toFixed(0)}|${a.dead ? 1 : 0}|` +
        `${a.animState}|${Math.round(a.rotation * 10)}|${Math.round(a.foodRemaining)}|${a.team ?? ''}`;
      if (isKeyframe || this.lastAnimalSig.get(a.id) !== sig) {
        this.lastAnimalSig.set(a.id, sig);
        compactAnimals.push({
          ...a,
          x: q2(a.x),
          y: q2(a.y),
          z: q2(a.z),
          vx: q2(a.vx),
          vz: q2(a.vz),
          rotation: q2(a.rotation),
          hp: q2(a.hp),
        });
      }
    }
    if (currentAnimalIds) {
      for (const prevId of this.lastAnimalSig.keys()) {
        if (!currentAnimalIds.has(prevId)) {
          removedAnimalIds.push(prevId);
          this.lastAnimalSig.delete(prevId);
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

    const state: CompactStateSync = {
      isDelta,
      ...(removedUnitIds.length > 0 ? { removedUnitIds } : {}),
      ...(removedBuildingIds.length > 0 ? { removedBuildingIds } : {}),
      ...(removedAnimalIds.length > 0 ? { removedAnimalIds } : {}),
      tick: snapshot.tick,
      elapsedSeconds: snapshot.elapsedSeconds,
      paused: snapshot.paused,
      gameSpeed: snapshot.gameSpeed,
      winner: snapshot.winner,
      playerCount: snapshot.playerCount,
      players: snapshot.players,
      units: compactUnits,
      buildings: compactBuildings,
      animals: compactAnimals,
      projectiles: snapshot.projectiles,
      ...(sendMeta ? { treasures: snapshot.treasures } : {}),
      lavaFissures: snapshot.lavaFissures,
      solarSuns: snapshot.solarSuns,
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
      this.clientRtts.clear();
      this.currentSyncIntervalMs = 85;
      this.sendRaw({ type: 'net_ping', t: Date.now() });
      this.pingTimer = window.setInterval(() => {
        this.sendRaw({ type: 'net_ping', t: Date.now() });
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

          this.callbacks.onLobbyUpdated(this.getLobbyView());
          this.callbacks.onStatus(
            this.role === 'host'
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
        case 'state_sync': {
          if (this.role === 'client' && msg.state) {
            this.callbacks.onStateSync(msg.state as CompactStateSync);
          }
          break;
        }
        case 'net_pong': {
          const sentAt = Number(msg.t);
          if (!Number.isFinite(sentAt) || sentAt <= 0) break;
          const rtt = Math.max(1, Math.min(2000, Date.now() - sentAt));
          this.myRttMs = this.myRttMs === 0 ? rtt : Math.round(this.myRttMs * 0.65 + rtt * 0.35);
          if (this.role === 'client') {
            this.sendRaw({ type: 'client_rtt', rtt: this.myRttMs });
            this.callbacks.onPingUpdated?.(this.myRttMs, Math.round(1000 / this.currentSyncIntervalMs));
          } else if (this.role === 'host') {
            const worstRtt = Math.max(this.myRttMs, ...this.clientRtts.values());
            this.updateAdaptiveSyncInterval(worstRtt);
            this.callbacks.onPingUpdated?.(worstRtt, Math.round(1000 / this.currentSyncIntervalMs));
          }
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
          this.callbacks.onStatus(String(msg.message ?? 'Ошибка сервера.'), 'err');
          break;
        }
        default:
          break;
      }
    };

    ws.onerror = () => {
      this.callbacks.onStatus(
        'Не удалось подключиться к серверу. Проверьте IP:Порт и запущен ли сервер у хоста.',
        'err'
      );
    };

    ws.onclose = () => {
      if (this.ws === ws) {
        this.clearPingTimer();
        this.myRttMs = 0;
        this.clientRtts.clear();
        this.currentSyncIntervalMs = 85;
        this.resetSyncCaches();
        const wasRole = this.role;
        this.ws = null;
        this.role = 'idle';
        this.roomCode = '';
        this.inviteUrl = '';
        if (wasRole === 'client') {
          this.callbacks.onStatus('Соединение с хостом потеряно.', 'err');
        }
        this.callbacks.onLobbyUpdated(this.getLobbyView());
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
