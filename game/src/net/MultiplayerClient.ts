import type {
  Age,
  AgeTechId,
  BrushPowerId,
  BuildingKind,
  CivId,
  FormationKind,
  GameConfig,
  PlayableTeamId,
  PlayerCount,
  SimEvent,
  SimSnapshot,
  TechId,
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
  treasures: SimSnapshot['treasures'];
  lavaFissures: SimSnapshot['lavaFissures'];
  solarSuns: SimSnapshot['solarSuns'];
  samuraiQuest: SimSnapshot['samuraiQuest'];
  edoiaQuest: SimSnapshot['edoiaQuest'];
  peasantQuests: SimSnapshot['peasantQuests'];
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
}

interface RawServerLobby {
  playerCount: PlayerCount;
  startingAge: Age;
  started: boolean;
  slots: MpLobbySlot[];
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

  constructor(callbacks: MpSessionCallbacks) {
    this.callbacks = callbacks;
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
    this.callbacks.onStatus(`Запуск локального сервера на порту ${port}...`, 'neutral');

    let serverPort = port;
    let lanIps: string[] = ['127.0.0.1'];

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
      }
    } catch {
      // Fallback: if running under Vite dev without native launcher, try connecting directly to ws://127.0.0.1:<port>/ws
    }

    const displayIp = lanIps.find((ip) => ip !== '127.0.0.1') ?? lanIps[0] ?? '127.0.0.1';
    this.hostAddress = `${displayIp}:${serverPort}`;
    this.browserUrl = `http://${displayIp}:${serverPort}/`;

    const disabledAiTeams = this.lastLobby.slots
      .slice(0, playerCount)
      .filter((s) => !s.isHost && !s.isHuman && s.aiEnabled === false)
      .map((s) => s.team);
    const wsUrl = `ws://127.0.0.1:${serverPort}/ws`;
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
        `Сервер запущен на ПК! Друзья могут подключиться по ${this.hostAddress}`,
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
    this.callbacks.onStatus('Сервер остановлен.', 'neutral');
    this.callbacks.onLobbyUpdated(this.getLobbyView());
  }

  public joinHost(playerName: string, address: string): void {
    this.disconnect(false);
    const wsUrl = normalizeWsUrl(address);
    this.callbacks.onStatus(`Подключение к ${wsUrl}...`, 'neutral');

    this.openSocket(wsUrl, () => {
      this.role = 'client';
      this.sendRaw({ type: 'join', name: playerName });
    });
  }

  public disconnect(notifyStatus = true): void {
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

  public maybeBroadcastState(snapshot: SimSnapshot, force = false): void {
    if (this.role !== 'host' || this.ws?.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (!force && now - this.lastSyncSentMs < 66) return; // 15 Hz authoritative sync
    this.lastSyncSentMs = now;

    const resourceDeltas: CompactResourceDelta[] = [];
    for (let i = 0; i < snapshot.resources.length; i++) {
      const r = snapshot.resources[i]!;
      if (r.depleted || r.amount < r.maxAmount) {
        resourceDeltas.push({ id: r.id, amount: r.amount, depleted: r.depleted });
      }
    }

    const state: CompactStateSync = {
      tick: snapshot.tick,
      elapsedSeconds: snapshot.elapsedSeconds,
      paused: snapshot.paused,
      gameSpeed: snapshot.gameSpeed,
      winner: snapshot.winner,
      playerCount: snapshot.playerCount,
      players: snapshot.players,
      units: snapshot.units.map((u) => ({ ...u, selected: false })),
      buildings: snapshot.buildings.map((b) => ({ ...b, selected: false })),
      animals: snapshot.animals,
      projectiles: snapshot.projectiles,
      treasures: snapshot.treasures,
      lavaFissures: snapshot.lavaFissures,
      solarSuns: snapshot.solarSuns,
      samuraiQuest: snapshot.samuraiQuest,
      edoiaQuest: snapshot.edoiaQuest,
      peasantQuests: snapshot.peasantQuests,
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
          this.callbacks.onStatus(
            this.role === 'host'
              ? `Сервер активен (${this.hostAddress}). Ожидание игроков...`
              : `Подключено к хосту! Вы играете за Клан ${this.myTeam + 1}.`,
            'ok'
          );
          this.callbacks.onLobbyUpdated(this.getLobbyView());
          break;
        }
        case 'lobby_state': {
          if (msg.lobby) {
            this.lastLobby = msg.lobby as RawServerLobby;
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
        const wasRole = this.role;
        this.ws = null;
        this.role = 'idle';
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
