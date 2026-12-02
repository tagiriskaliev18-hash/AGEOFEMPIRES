import type { BrushPowerId, SimEvent, TeamId } from '../data/types';

export interface AudioSettings {
  muted: boolean;
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
}

export type UnitAudioArchetype =
  | 'villager'
  | 'infantry'
  | 'ranged'
  | 'cavalry'
  | 'siege'
  | 'hero';

export interface AudioCameraState {
  x: number;
  z: number;
  yaw?: number;
  distance?: number;
}

type SoundCategory = 'gather' | 'combat' | 'ability' | 'ui_alert';
type MusicTier = 'peace' | 'skirmish' | 'war';

type SoundKey =
  | 'wood_chop'
  | 'tree_fell'
  | 'mine_hit'
  | 'forage_gather'
  | 'farm_gather'
  | 'butcher_gather'
  | 'build_hammer'
  | 'resource_dropoff'
  | 'arrow_fired'
  | 'fire_arrow_fired'
  | 'musket_fired'
  | 'shuriken_fired'
  | 'ozutsu_fired'
  | 'melee_hit'
  | 'iaido_crit'
  | 'charge_impact'
  | 'parry_clash'
  | 'smoke_dash'
  | 'war_cry'
  | 'heal_pulse'
  | 'projectile_hit'
  | 'projectile_boulder'
  | 'building_complete'
  | 'building_destroyed'
  | 'unit_trained'
  | 'unit_died'
  | 'age_up'
  | 'tech_researched'
  | 'under_attack'
  | 'treasure_claimed'
  | 'karma_shift'
  | 'brush_bloom'
  | 'brush_thunder'
  | 'brush_gale'
  | 'brush_sunrise'
  | 'sacred_victory_horn'
  | 'amaterasu_blessing'
  | 'yokai_oni_slam'
  | 'yokai_tengu_gale'
  | 'yokai_kitsune_fire'
  | 'yokai_kappa_grab'
  | 'yokai_kappa_bite'
  | 'terracotta_eye'
  | 'solar_beam'
  | 'demon_possess'
  | 'demon_jorogumo_morph'
  | 'demon_jorogumo_impale'
  | 'demon_jorogumo_eat'
  | 'demon_ondeko_dance'
  | 'demon_ondeko_spin'
  | 'demon_suuiba_leap'
  | 'demon_suuiba_blood_nova'
  | 'ui_click'
  | 'select_unit'
  | 'move_order'
  | 'attack_order'
  | 'brush_select'
  | 'build_place'
  | 'town_guard_bell'
  | 'error';

const COOLDOWN_MS: Record<SoundKey, number> = {
  wood_chop: 260,
  tree_fell: 360,
  mine_hit: 280,
  forage_gather: 320,
  farm_gather: 320,
  butcher_gather: 300,
  build_hammer: 240,
  resource_dropoff: 450,
  arrow_fired: 145,
  fire_arrow_fired: 150,
  musket_fired: 135,
  shuriken_fired: 135,
  ozutsu_fired: 320,
  melee_hit: 155,
  iaido_crit: 180,
  charge_impact: 220,
  parry_clash: 145,
  smoke_dash: 190,
  war_cry: 480,
  heal_pulse: 380,
  projectile_hit: 150,
  projectile_boulder: 260,
  building_complete: 380,
  building_destroyed: 420,
  unit_trained: 300,
  unit_died: 210,
  age_up: 1600,
  tech_researched: 420,
  under_attack: 12000,
  treasure_claimed: 500,
  karma_shift: 650,
  brush_bloom: 420,
  brush_thunder: 460,
  brush_gale: 420,
  brush_sunrise: 520,
  sacred_victory_horn: 2200,
  amaterasu_blessing: 600,
  yokai_oni_slam: 280,
  yokai_tengu_gale: 240,
  yokai_kitsune_fire: 240,
  yokai_kappa_grab: 320,
  yokai_kappa_bite: 220,
  terracotta_eye: 140,
  solar_beam: 160,
  demon_possess: 320,
  demon_jorogumo_morph: 360,
  demon_jorogumo_impale: 200,
  demon_jorogumo_eat: 420,
  demon_ondeko_dance: 420,
  demon_ondeko_spin: 420,
  demon_suuiba_leap: 320,
  demon_suuiba_blood_nova: 240,
  ui_click: 55,
  select_unit: 90,
  move_order: 95,
  attack_order: 120,
  brush_select: 90,
  build_place: 110,
  town_guard_bell: 850,
  error: 200,
};

const SOUND_CATEGORY: Record<SoundKey, SoundCategory> = {
  wood_chop: 'gather',
  tree_fell: 'gather',
  mine_hit: 'gather',
  forage_gather: 'gather',
  farm_gather: 'gather',
  butcher_gather: 'gather',
  build_hammer: 'gather',
  resource_dropoff: 'gather',
  arrow_fired: 'combat',
  fire_arrow_fired: 'combat',
  musket_fired: 'combat',
  shuriken_fired: 'combat',
  ozutsu_fired: 'combat',
  melee_hit: 'combat',
  iaido_crit: 'combat',
  charge_impact: 'combat',
  parry_clash: 'combat',
  smoke_dash: 'combat',
  projectile_hit: 'combat',
  projectile_boulder: 'combat',
  building_destroyed: 'combat',
  unit_died: 'combat',
  war_cry: 'ability',
  heal_pulse: 'ability',
  brush_bloom: 'ability',
  brush_thunder: 'ability',
  brush_gale: 'ability',
  brush_sunrise: 'ability',
  sacred_victory_horn: 'ui_alert',
  amaterasu_blessing: 'ability',
  yokai_oni_slam: 'ability',
  yokai_tengu_gale: 'ability',
  yokai_kitsune_fire: 'ability',
  yokai_kappa_grab: 'ability',
  yokai_kappa_bite: 'ability',
  terracotta_eye: 'ability',
  solar_beam: 'ability',
  demon_possess: 'ability',
  demon_jorogumo_morph: 'ability',
  demon_jorogumo_impale: 'ability',
  demon_jorogumo_eat: 'ability',
  demon_ondeko_dance: 'ability',
  demon_ondeko_spin: 'ability',
  demon_suuiba_leap: 'ability',
  demon_suuiba_blood_nova: 'ability',
  building_complete: 'ui_alert',
  unit_trained: 'ui_alert',
  age_up: 'ui_alert',
  tech_researched: 'ui_alert',
  under_attack: 'ui_alert',
  treasure_claimed: 'ui_alert',
  karma_shift: 'ui_alert',
  ui_click: 'ui_alert',
  select_unit: 'ui_alert',
  move_order: 'ui_alert',
  attack_order: 'ui_alert',
  brush_select: 'ui_alert',
  build_place: 'ui_alert',
  town_guard_bell: 'ui_alert',
  error: 'ui_alert',
};

const SOUND_VOICE_DURATION_MS: Record<SoundKey, number> = {
  wood_chop: 80,
  tree_fell: 580,
  mine_hit: 110,
  forage_gather: 100,
  farm_gather: 100,
  butcher_gather: 95,
  build_hammer: 90,
  resource_dropoff: 240,
  arrow_fired: 120,
  fire_arrow_fired: 150,
  musket_fired: 240,
  shuriken_fired: 90,
  ozutsu_fired: 480,
  melee_hit: 95,
  iaido_crit: 260,
  charge_impact: 340,
  parry_clash: 200,
  smoke_dash: 160,
  war_cry: 520,
  heal_pulse: 650,
  projectile_hit: 95,
  projectile_boulder: 450,
  building_complete: 1300,
  building_destroyed: 780,
  unit_trained: 580,
  unit_died: 180,
  age_up: 1650,
  tech_researched: 950,
  under_attack: 1100,
  treasure_claimed: 950,
  karma_shift: 950,
  brush_bloom: 1050,
  brush_thunder: 800,
  brush_gale: 760,
  brush_sunrise: 1350,
  sacred_victory_horn: 1850,
  amaterasu_blessing: 1350,
  yokai_oni_slam: 580,
  yokai_tengu_gale: 480,
  yokai_kitsune_fire: 450,
  yokai_kappa_grab: 300,
  yokai_kappa_bite: 220,
  terracotta_eye: 380,
  solar_beam: 950,
  demon_possess: 550,
  demon_jorogumo_morph: 340,
  demon_jorogumo_impale: 340,
  demon_jorogumo_eat: 320,
  demon_ondeko_dance: 380,
  demon_ondeko_spin: 320,
  demon_suuiba_leap: 360,
  demon_suuiba_blood_nova: 900,
  ui_click: 60,
  select_unit: 420,
  move_order: 240,
  attack_order: 320,
  brush_select: 560,
  build_place: 160,
  town_guard_bell: 1500,
  error: 120,
};

const MAX_TOTAL_SFX_VOICES = 22;
const CATEGORY_VOICE_CAPS: Record<SoundCategory, number> = {
  gather: 5,
  combat: 10,
  ability: 6,
  ui_alert: 6,
};

const AUDIO_SETTINGS_STORAGE_KEY = 'okami_audio_settings_v1';
const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  muted: false,
  masterVolume: 0.65,
  musicVolume: 0.35,
  sfxVolume: 0.85,
};

const SCHEDULER_INTERVAL_MS = 25;
const LOOKAHEAD_SEC = 0.12;
const COMBAT_INTENSITY_TAU_SEC = 7.5;

/** Traditional Japanese Hirajoshi / In-sen scale frequencies in D (Hz) */
const HIRAJOSHI_FREQS = [
  146.83, // D3
  155.56, // Eb3
  196.0, // G3
  220.0, // A3
  233.08, // Bb3
  293.66, // D4
  311.13, // Eb4
  392.0, // G4
  440.0, // A4
  466.16, // Bb4
  587.33, // D5
  622.25, // Eb5
  783.99, // G5
  880.0, // A5
] as const;

const HIRAJOSHI_HIGH = [293.66, 311.13, 392.0, 440.0, 466.16, 587.33, 622.25, 783.99, 880.0] as const;

const PEACEFUL_KOTO_PROGRESSION: ReadonlyArray<ReadonlyArray<number>> = [
  [146.83, 220.0, 293.66, 311.13, 392.0, 440.0], // D - A - D - Eb - G - A
  [196.0, 293.66, 392.0, 466.16, 587.33], // G - D - G - Bb - D5
  [220.0, 293.66, 311.13, 440.0, 587.33, 440.0], // A - D - Eb - A - D5 - A
  [146.83, 196.0, 233.08, 293.66, 392.0, 440.0], // D - G - Bb - D - G - A
];

const SHAKUHACHI_PHRASES: ReadonlyArray<ReadonlyArray<{ freq: number; beatOffset: number; dur: number }>> = [
  [
    { freq: 440.0, beatOffset: 0.15, dur: 1.05 },
    { freq: 392.0, beatOffset: 1.3, dur: 0.65 },
    { freq: 311.13, beatOffset: 2.0, dur: 1.15 },
  ],
  [
    { freq: 293.66, beatOffset: 0.2, dur: 0.9 },
    { freq: 392.0, beatOffset: 1.15, dur: 0.65 },
    { freq: 440.0, beatOffset: 1.85, dur: 1.25 },
  ],
  [
    { freq: 587.33, beatOffset: 0.15, dur: 0.85 },
    { freq: 466.16, beatOffset: 1.05, dur: 0.65 },
    { freq: 440.0, beatOffset: 1.75, dur: 0.65 },
    { freq: 293.66, beatOffset: 2.45, dur: 1.15 },
  ],
  [
    { freq: 311.13, beatOffset: 0.2, dur: 0.95 },
    { freq: 293.66, beatOffset: 1.25, dur: 1.35 },
  ],
];

const SKIRMISH_SHAMISEN_PATTERNS: ReadonlyArray<ReadonlyArray<number>> = [
  [146.83, 0, 220.0, 155.56, 196.0, 0, 220.0, 146.83],
  [196.0, 0, 220.0, 233.08, 196.0, 0, 155.56, 146.83],
  [146.83, 0, 293.66, 220.0, 196.0, 0, 155.56, 220.0],
];

/** Fierce D In-sen scale riffs (D - Eb - G - Ab - C - D) for full War tier */
const BATTLE_SHAMISEN_PATTERNS: ReadonlyArray<ReadonlyArray<number>> = [
  [146.83, 146.83, 155.56, 196.0, 207.65, 196.0, 155.56, 146.83],
  [196.0, 207.65, 261.63, 207.65, 196.0, 155.56, 146.83, 220.0],
  [146.83, 220.0, 293.66, 261.63, 207.65, 196.0, 155.56, 146.83],
];

const MAX_AUDIBLE_DISTANCE = 72;
const CORE_PREWARM_FREQS = [146.83, 293.66, 440.0] as const;

interface ActiveVoice {
  category: SoundCategory;
  expiresAtMs: number;
}

interface PendingBatchEvent {
  key: SoundKey;
  gain: number;
  pan: number;
  airLpfHz: number;
  unDucked: boolean;
  play: () => void;
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterSoftener: BiquadFilterNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private uiAlertBus: GainNode | null = null;
  private sfxDuckGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;
  private sfxReverbSend: GainNode | null = null;
  private musicReverbSend: GainNode | null = null;
  private uiReverbSend: GainNode | null = null;

  /** Temporary spatial routing destination used while dispatching a single SimEvent */
  private currentSfxDest: AudioNode | null = null;

  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private kotoBuffers = new Map<number, AudioBuffer>();
  private shamisenBuffers = new Map<number, AudioBuffer>();
  private synthWorker: Worker | null = null;
  private synthWorkerUrl: string | null = null;
  private chunkSynthTimerId: number | null = null;

  private muted = DEFAULT_AUDIO_SETTINGS.muted;
  private masterVolume = DEFAULT_AUDIO_SETTINGS.masterVolume;
  private musicVolume = DEFAULT_AUDIO_SETTINGS.musicVolume;
  private sfxVolume = DEFAULT_AUDIO_SETTINGS.sfxVolume;
  private ambientEnabled = true;
  private ambientRunning = false;
  private ambientNodes: AudioNode[] = [];
  private ambientTimerId: number | null = null;
  private localTeam: TeamId = 0;

  private lastPlayedInfo = new Map<SoundKey, { atMs: number; gain: number }>();
  private activeVoices: ActiveVoice[] = [];
  private terracottaEyeStep = 0;
  private selectToggle = 0;

  private musicTier: MusicTier = 'peace';
  private combatIntensity = 0;
  private lastSchedulerPerfMs = 0;
  private nextStepTime = 0;
  private musicStepIndex = 0;
  private musicBarIndex = 0;

  constructor() {
    const loaded = this.loadAudioSettings();
    this.muted = loaded.muted;
    this.masterVolume = loaded.masterVolume;
    this.musicVolume = loaded.musicVolume;
    this.sfxVolume = loaded.sfxVolume;
  }

  public setLocalTeam(team: TeamId): void {
    this.localTeam = team;
  }

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        const ctx = new AudioCtx();

        // Warm acoustic high-shelf softener to keep all sounds natural and analog
        const masterSoftener = ctx.createBiquadFilter();
        masterSoftener.type = 'highshelf';
        masterSoftener.frequency.value = 4600;
        masterSoftener.gain.value = -4.5;

        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -15;
        compressor.knee.value = 16;
        compressor.ratio.value = 4.5;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.2;

        const masterGain = ctx.createGain();
        masterGain.gain.value = this.muted ? 0 : this.masterVolume;

        // 4-Bus Hierarchy: sfxBus (+ sfxDuckGain), musicBus (+ musicDuckGain), uiAlertBus (un-ducked), reverbReturn
        const sfxBus = ctx.createGain();
        sfxBus.gain.value = this.sfxVolume;

        const sfxDuckGain = ctx.createGain();
        sfxDuckGain.gain.value = 1.0;

        const musicBus = ctx.createGain();
        musicBus.gain.value = this.ambientEnabled ? this.musicVolume : 0;

        const musicDuckGain = ctx.createGain();
        musicDuckGain.gain.value = 1.0;

        const uiAlertBus = ctx.createGain();
        uiAlertBus.gain.value = this.sfxVolume;

        // Stereo Kyoto Temple & Mountain Valley Convolution Reverb (populated asynchronously by Worker)
        const reverbNode = ctx.createConvolver();

        const reverbReturn = ctx.createGain();
        reverbReturn.gain.value = 0.92;

        const sfxReverbSend = ctx.createGain();
        sfxReverbSend.gain.value = 0.16;

        const musicReverbSend = ctx.createGain();
        musicReverbSend.gain.value = 0.34;

        const uiReverbSend = ctx.createGain();
        uiReverbSend.gain.value = 0.12;

        // Routing: Dry + Reverb Send -> Softener -> Compressor -> Master
        sfxBus.connect(sfxDuckGain);
        sfxDuckGain.connect(masterSoftener);
        sfxDuckGain.connect(sfxReverbSend);
        sfxReverbSend.connect(reverbNode);

        musicBus.connect(musicDuckGain);
        musicDuckGain.connect(masterSoftener);
        musicDuckGain.connect(musicReverbSend);
        musicReverbSend.connect(reverbNode);

        uiAlertBus.connect(masterSoftener);
        uiAlertBus.connect(uiReverbSend);
        uiReverbSend.connect(reverbNode);

        reverbNode.connect(reverbReturn);
        reverbReturn.connect(masterSoftener);

        masterSoftener.connect(compressor);
        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);

        this.ctx = ctx;
        this.masterSoftener = masterSoftener;
        this.masterGain = masterGain;
        this.sfxBus = sfxBus;
        this.musicBus = musicBus;
        this.uiAlertBus = uiAlertBus;
        this.sfxDuckGain = sfxDuckGain;
        this.musicDuckGain = musicDuckGain;
        this.reverbNode = reverbNode;
        this.reverbReturn = reverbReturn;
        this.sfxReverbSend = sfxReverbSend;
        this.musicReverbSend = musicReverbSend;
        this.uiReverbSend = uiReverbSend;

        // Fast minimal synchronous prewarm (<6ms) so first click never freezes!
        this.whiteNoiseBuffer = this.createWhiteNoiseBuffer(ctx, 0.8);
        this.pinkNoiseBuffer = this.createPinkNoiseBuffer(ctx, 1.0);
        for (const freq of CORE_PREWARM_FREQS) {
          this.kotoBuffers.set(freq, this.createPluckedStringBuffer(ctx, freq, false));
          this.shamisenBuffers.set(freq, this.createPluckedStringBuffer(ctx, freq, true));
        }

        // Synthesize full reverb IR, full noise buffers, and all 28 string buffers off-thread
        this.startAsyncBufferSynthesis(ctx);
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }

      if (this.ambientEnabled && !this.ambientRunning) {
        this.startAmbientLoop();
      }
    } catch {
      // Never throw if AudioContext is blocked or unavailable
    }
  }

  public getAudioSettings(): AudioSettings {
    return {
      muted: this.muted,
      masterVolume: this.masterVolume,
      musicVolume: this.musicVolume,
      sfxVolume: this.sfxVolume,
    };
  }

  public setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    this.saveAudioSettings();
    this.applyMasterGain();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMasterVolume(v: number): void {
    this.masterVolume = this.clampUnitVolume(v, DEFAULT_AUDIO_SETTINGS.masterVolume);
    this.saveAudioSettings();
    this.applyMasterGain();
  }

  public setMusicVolume(v: number): void {
    this.musicVolume = this.clampUnitVolume(v, DEFAULT_AUDIO_SETTINGS.musicVolume);
    this.saveAudioSettings();
    this.applyMusicGain();
    if (this.ambientEnabled && this.musicVolume > 0 && this.ctx && !this.ambientRunning) {
      this.startAmbientLoop();
    }
  }

  public setSfxVolume(v: number): void {
    this.sfxVolume = this.clampUnitVolume(v, DEFAULT_AUDIO_SETTINGS.sfxVolume);
    this.saveAudioSettings();
    this.applySfxGain();
  }

  public setVolume(v: number): void {
    this.setMasterVolume(v);
  }

  public getVolume(): number {
    return this.masterVolume;
  }

  public setAmbientEnabled(enabled: boolean): void {
    this.ambientEnabled = enabled;
    this.applyMusicGain(0.18);
    if (enabled && this.ctx && !this.ambientRunning) {
      this.startAmbientLoop();
    }
  }

  public isAmbientEnabled(): boolean {
    return this.ambientEnabled;
  }

  public playUiClick(): void {
    if (!this.canPlay('ui_click', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const bus = this.uiAlertBus ?? this.sfxBus!;
    // Crisp natural hardwood Hyoshigi clack (zero electronic pitch-glide beep)
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 1150, 5.5, 0.022, 0.19, undefined, undefined, bus);
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 2200, 6.0, 0.016, 0.1, undefined, undefined, bus);
    this.fixedMode(ctx, t, 340, 0.02, 0.09, bus);
  }

  public playSelectUnit(archetypeOrMilitary: boolean | UnitAudioArchetype = false): void {
    if (!this.canPlay('select_unit', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const bus = this.uiAlertBus ?? this.sfxBus!;
    this.selectToggle = (this.selectToggle + 1) % 2;

    const archetype: UnitAudioArchetype =
      typeof archetypeOrMilitary === 'string'
        ? archetypeOrMilitary
        : archetypeOrMilitary
          ? 'infantry'
          : 'villager';

    switch (archetype) {
      case 'villager': {
        const note = this.selectToggle === 0 ? 293.66 : 440.0;
        this.playKotoPluck(ctx, t, note, 0.42, 0.22, bus);
        break;
      }
      case 'ranged': {
        const note = this.selectToggle === 0 ? 293.66 : 392.0;
        this.playShamisenPluck(ctx, t, note, 0.26, 0.2, bus);
        this.noiseBurst(ctx, t, 'pink', 'bandpass', 1800, 2.4, 0.04, 0.07, 1100, undefined, bus);
        break;
      }
      case 'cavalry': {
        const note = this.selectToggle === 0 ? 196.0 : 220.0;
        this.playShamisenPluck(ctx, t, note, 0.34, 0.22, bus);
        this.synthTsuzumiTap(ctx, t, 0.14, bus);
        this.synthTsuzumiTap(ctx, t + 0.065, 0.1, bus);
        break;
      }
      case 'siege': {
        this.synthTaikoDrum(ctx, t, 98, 42, 0.18, 0.22, bus);
        this.synthHyoshigiClack(ctx, t + 0.02, 0.12, bus);
        break;
      }
      case 'hero': {
        const base = this.selectToggle === 0 ? 293.66 : 392.0;
        this.playKotoPluck(ctx, t, base, 0.55, 0.2, bus);
        this.playKotoPluck(ctx, t + 0.045, base * 1.5, 0.65, 0.19, bus);
        this.synthBonshoBell(ctx, t + 0.02, 440.0, 0.65, 0.1, bus);
        break;
      }
      case 'infantry':
      default: {
        const note = this.selectToggle === 0 ? 146.83 : 220.0;
        this.playShamisenPluck(ctx, t, note, 0.36, 0.22, bus);
        this.synthTsuzumiTap(ctx, t, 0.14, bus);
        break;
      }
    }
  }

  public playMoveOrder(archetype?: UnitAudioArchetype): void {
    if (!this.canPlay('move_order', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const bus = this.uiAlertBus ?? this.sfxBus!;

    switch (archetype) {
      case 'cavalry':
        this.synthTsuzumiTap(ctx, t, 0.17, bus);
        this.synthTsuzumiTap(ctx, t + 0.065, 0.13, bus);
        this.synthTsuzumiTap(ctx, t + 0.13, 0.15, bus);
        this.noiseBurst(ctx, t + 0.01, 'pink', 'bandpass', 950, 1.4, 0.08, 0.08, 620, undefined, bus);
        break;
      case 'ranged':
        this.synthTsuzumiTap(ctx, t, 0.15, bus);
        this.noiseBurst(ctx, t + 0.008, 'pink', 'bandpass', 1550, 2.0, 0.05, 0.085, 950, undefined, bus);
        break;
      case 'siege':
        this.synthTaikoDrum(ctx, t, 96, 44, 0.16, 0.2, bus);
        this.fixedMode(ctx, t + 0.02, 165, 0.06, 0.09, bus);
        break;
      case 'hero':
        this.synthTsuzumiTap(ctx, t, 0.18, bus);
        this.playKotoPluck(ctx, t + 0.015, 587.33, 0.32, 0.14, bus);
        break;
      case 'villager':
      case 'infantry':
      default:
        // Crisp wooden Tsuzumi palm tap + soft grass/silk rustle
        this.synthTsuzumiTap(ctx, t, 0.18, bus);
        this.noiseBurst(ctx, t + 0.006, 'pink', 'bandpass', 1100, 1.5, 0.055, 0.09, 740, undefined, bus);
        break;
    }
  }

  public playAttackOrder(archetype?: UnitAudioArchetype): void {
    if (!this.canPlay('attack_order', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const bus = this.uiAlertBus ?? this.sfxBus!;

    switch (archetype) {
      case 'villager':
        this.synthHyoshigiClack(ctx, t, 0.17, bus);
        this.synthTsuzumiTap(ctx, t + 0.05, 0.15, bus);
        break;
      case 'ranged':
        this.playShamisenPluck(ctx, t, 220.0, 0.16, 0.18, bus);
        this.synthTaikoDrum(ctx, t + 0.03, 118, 54, 0.14, 0.19, bus);
        this.noiseBurst(ctx, t + 0.015, 'pink', 'bandpass', 1900, 2.2, 0.06, 0.09, 1050, undefined, bus);
        break;
      case 'cavalry':
        this.synthTaikoDrum(ctx, t, 116, 48, 0.17, 0.24, bus);
        this.synthTaikoDrum(ctx, t + 0.08, 124, 52, 0.16, 0.22, bus);
        this.synthHoragaiHorn(ctx, t + 0.02, 175.0, 0.28, 0.12, bus);
        break;
      case 'siege':
        this.synthTaikoDrum(ctx, t, 86, 36, 0.28, 0.28, bus);
        this.synthHyoshigiClack(ctx, t + 0.04, 0.15, bus);
        break;
      case 'hero':
        this.synthTaikoDrum(ctx, t, 110, 44, 0.22, 0.26, bus);
        this.synthHoragaiHorn(ctx, t + 0.03, 165.0, 0.34, 0.14, bus);
        this.noiseBurst(ctx, t + 0.01, 'white', 'bandpass', 2500, 4.5, 0.09, 0.1, 4400, undefined, bus);
        break;
      case 'infantry':
      default:
        // Confident double Taiko war-drum strike + sharp steel katana unsheathe scrape
        this.synthTaikoDrum(ctx, t, 112, 54, 0.16, 0.24, bus);
        this.synthTaikoDrum(ctx, t + 0.095, 104, 48, 0.19, 0.21, bus);
        this.noiseBurst(ctx, t + 0.015, 'white', 'bandpass', 2400, 4.5, 0.085, 0.095, 4200, undefined, bus);
        break;
    }
  }

  public playBuildPlace(): void {
    if (!this.canPlay('build_place', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const bus = this.uiAlertBus ?? this.sfxBus!;
    // Crisp double hardwood Hyoshigi clack + soft Tsuzumi timber thud
    this.synthHyoshigiClack(ctx, t, 0.17, bus);
    this.synthHyoshigiClack(ctx, t + 0.068, 0.14, bus);
    this.synthTsuzumiTap(ctx, t + 0.015, 0.16, bus);
  }

  public playTownGuardBell(): void {
    if (!this.canPlay('town_guard_bell', 1)) return;
    const bus = this.uiAlertBus ?? this.sfxBus!;
    this.duckMix(0.42, 0.62, 0.85, 1.0);
    this.synthTownGuardBell(0.92, bus);
  }

  public playBrushSelect(): void {
    this.playBrushArm();
  }

  public playBrushArm(): void {
    if (!this.canPlay('brush_select', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const bus = this.uiAlertBus ?? this.sfxBus!;
    // Sumi-e brush swish bandpass noise sweep on washi paper + subtle Koto D5 ping
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 580, 1.5, 0.14, 0.14, 1750, undefined, bus);
    this.playKotoPluck(ctx, t + 0.02, 587.33, 0.55, 0.18, bus);
  }

  public playBrushSunrise(): void {
    if (!this.canPlay('brush_sunrise', 1)) return;
    const bus = this.uiAlertBus ?? this.sfxBus!;
    this.synthBrushSunrise(0.95, bus);
  }

  public playSacredVictoryHorn(): void {
    if (!this.canPlay('sacred_victory_horn', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const bus = this.uiAlertBus ?? this.sfxBus!;
    this.duckMix(0.35, 0.55, 1.35, 1.25);
    // Regal Japanese Horagai conch horn + deep ceremonial Taiko drumbeat + Temple Bonsho shimmer
    this.synthTaikoDrum(ctx, t, 96, 32, 0.62, 0.42, bus);
    this.synthHoragaiHorn(ctx, t + 0.04, 146.83, 0.95, 0.24, bus);
    this.synthTaikoDrum(ctx, t + 0.48, 108, 36, 0.52, 0.36, bus);
    this.synthHoragaiHorn(ctx, t + 0.52, 196.0, 1.15, 0.26, bus);
    this.synthBonshoBell(ctx, t + 0.62, 293.66, 1.8, 0.2, bus);
  }

  public playBrushPower(power: BrushPowerId): void {
    if (power === 'bloom') {
      if (this.canPlay('brush_bloom', 1)) this.synthBrushBloom(0.9);
    } else if (power === 'thunder') {
      if (this.canPlay('brush_thunder', 1)) this.synthBrushThunder(0.95);
    } else if (power === 'sunrise') {
      this.playBrushSunrise();
    } else {
      if (this.canPlay('brush_gale', 1)) this.synthBrushGale(0.9);
    }
  }

  public playError(): void {
    if (!this.canPlay('error', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const bus = this.uiAlertBus ?? this.sfxBus!;
    // Quiet muted wooden mokugyo temple-block knock
    this.fixedMode(ctx, t, 180, 0.05, 0.14, bus);
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 420, 3.2, 0.04, 0.11, undefined, undefined, bus);
  }

  public handleSimEvents(events: SimEvent[], cameraTarget: AudioCameraState): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;

    const yaw = Number.isFinite(cameraTarget.yaw) ? cameraTarget.yaw! : Math.PI / 4;
    const camDistance = Number.isFinite(cameraTarget.distance)
      ? Math.max(12, Math.min(85, cameraTarget.distance!))
      : 44;
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const panRef = Math.max(18, camDistance * 0.65);

    const bestByKey = new Map<SoundKey, PendingBatchEvent>();
    let batchCombatImpulse = 0;

    const queueEvent = (
      key: SoundKey,
      gain: number,
      pan: number,
      airLpfHz: number,
      unDucked: boolean,
      play: () => void
    ): void => {
      const existing = bestByKey.get(key);
      if (!existing || gain > existing.gain) {
        bestByKey.set(key, { key, gain, pan, airLpfHz, unDucked, play });
      }
    };

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev) continue;

      const dx = ev.pos.x - cameraTarget.x;
      const dz = ev.pos.z - cameraTarget.z;
      const dist = Math.hypot(dx, dz);
      const { spatialGain, airLpfHz } = this.computeSpatialParams(dist, camDistance);
      const rawPan = (dx * rightX + dz * rightZ) / panRef;
      const pan = Math.max(-0.82, Math.min(0.82, rawPan));
      const isLocal = ev.team === this.localTeam;
      const nearCameraOrLocal = spatialGain > 0.04 || isLocal;
      const combatWeight = isLocal ? Math.max(0.28, spatialGain) : spatialGain;

      switch (ev.type) {
        case 'wood_chop':
          if (spatialGain > 0.04) {
            queueEvent('wood_chop', spatialGain, pan, airLpfHz, false, () =>
              this.synthWoodChop(spatialGain)
            );
          }
          break;
        case 'tree_fell':
          if (spatialGain > 0.04) {
            queueEvent('tree_fell', spatialGain, pan, airLpfHz, false, () =>
              this.synthTreeFell(spatialGain)
            );
          }
          break;
        case 'mine_hit':
          if (spatialGain > 0.04) {
            queueEvent('mine_hit', spatialGain, pan, airLpfHz, false, () =>
              this.synthMineHit(spatialGain)
            );
          }
          break;
        case 'forage_gather':
          if (spatialGain > 0.04) {
            queueEvent('forage_gather', spatialGain, pan, airLpfHz, false, () =>
              this.synthForageGather(spatialGain)
            );
          }
          break;
        case 'farm_gather':
          if (spatialGain > 0.04) {
            queueEvent('farm_gather', spatialGain, pan, airLpfHz, false, () =>
              this.synthFarmGather(spatialGain)
            );
          }
          break;
        case 'butcher_gather':
          if (spatialGain > 0.04) {
            queueEvent('butcher_gather', spatialGain, pan, airLpfHz, false, () =>
              this.synthButcherGather(spatialGain)
            );
          }
          break;
        case 'build_hammer':
          if (spatialGain > 0.04) {
            queueEvent('build_hammer', spatialGain, pan, airLpfHz, false, () =>
              this.synthBuildHammer(spatialGain)
            );
          }
          break;
        case 'resource_dropoff':
          if (isLocal && spatialGain > 0.04) {
            const detail = ev.detail;
            queueEvent('resource_dropoff', spatialGain, pan, airLpfHz, false, () =>
              this.synthResourceDropoff(spatialGain, detail)
            );
          }
          break;
        case 'arrow_fired':
          if (nearCameraOrLocal) batchCombatImpulse += 0.045 * combatWeight;
          if (spatialGain > 0.04) {
            queueEvent('arrow_fired', spatialGain, pan, airLpfHz, false, () =>
              this.synthArrowFired(spatialGain)
            );
          }
          break;
        case 'fire_arrow_fired':
          if (nearCameraOrLocal) batchCombatImpulse += 0.055 * combatWeight;
          if (spatialGain > 0.04) {
            queueEvent('fire_arrow_fired', spatialGain, pan, airLpfHz, false, () =>
              this.synthFireArrowFired(spatialGain)
            );
          }
          break;
        case 'shuriken_fired':
          if (nearCameraOrLocal) batchCombatImpulse += 0.045 * combatWeight;
          if (spatialGain > 0.04) {
            queueEvent('shuriken_fired', spatialGain, pan, airLpfHz, false, () =>
              this.synthShurikenFired(spatialGain)
            );
          }
          break;
        case 'musket_fired':
          if (nearCameraOrLocal) batchCombatImpulse += 0.06 * combatWeight;
          if (spatialGain > 0.04) {
            queueEvent('musket_fired', spatialGain, pan, airLpfHz, false, () =>
              this.synthMusketFired(spatialGain)
            );
          }
          break;
        case 'ozutsu_fired': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.16 * Math.max(0.4, combatWeight);
          const g = Math.max(spatialGain, 0.22);
          queueEvent('ozutsu_fired', g, pan, airLpfHz, false, () => this.synthOzutsuFired(g));
          break;
        }
        case 'melee_hit':
          if (nearCameraOrLocal) batchCombatImpulse += 0.05 * combatWeight;
          if (spatialGain > 0.04) {
            queueEvent('melee_hit', spatialGain, pan, airLpfHz, false, () =>
              this.synthKatanaHit(spatialGain)
            );
          }
          break;
        case 'iaido_crit':
          if (nearCameraOrLocal) batchCombatImpulse += 0.09 * combatWeight;
          if (spatialGain > 0.04) {
            queueEvent('iaido_crit', spatialGain, pan, airLpfHz, false, () =>
              this.synthIaidoCrit(spatialGain)
            );
          }
          break;
        case 'charge_impact':
          if (nearCameraOrLocal) batchCombatImpulse += 0.1 * combatWeight;
          if (spatialGain > 0.04) {
            queueEvent('charge_impact', spatialGain, pan, airLpfHz, false, () =>
              this.synthChargeImpact(spatialGain)
            );
          }
          break;
        case 'parry_clash':
          if (nearCameraOrLocal) batchCombatImpulse += 0.07 * combatWeight;
          if (spatialGain > 0.04) {
            queueEvent('parry_clash', spatialGain, pan, airLpfHz, false, () =>
              this.synthParryClash(spatialGain)
            );
          }
          break;
        case 'smoke_dash':
          if (spatialGain > 0.04) {
            queueEvent('smoke_dash', spatialGain, pan, airLpfHz, false, () =>
              this.synthSmokeDash(spatialGain)
            );
          }
          break;
        case 'war_cry': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.18 * Math.max(0.4, combatWeight);
          if (ev.detail === 'town_guards') {
            const g = isLocal ? Math.max(0.85, spatialGain) : spatialGain;
            if (g > 0.04) {
              queueEvent('town_guard_bell', g, isLocal ? 0 : pan, isLocal ? 16000 : airLpfHz, isLocal, () => {
                if (isLocal) {
                  this.duckMix(0.42, 0.62, 0.85, 1.0);
                }
                this.synthTownGuardBell(g);
              });
            }
          } else {
            const g = isLocal ? Math.max(0.45, spatialGain) : spatialGain;
            if (g > 0.04) {
              queueEvent('war_cry', g, pan, airLpfHz, false, () => this.synthWarCry(g));
            }
          }
          break;
        }
        case 'heal_pulse':
          if (spatialGain > 0.04) {
            queueEvent('heal_pulse', spatialGain, pan, airLpfHz, false, () =>
              this.synthHealPulse(spatialGain)
            );
          }
          break;
        case 'projectile_hit': {
          const isBoulder =
            ev.detail === 'boulder' || ev.detail === 'siege' || ev.detail === 'oni_magma_rock';
          if (isBoulder) {
            if (nearCameraOrLocal) batchCombatImpulse += 0.1 * Math.max(0.35, combatWeight);
            const g = Math.max(spatialGain, 0.2);
            queueEvent('projectile_boulder', g, pan, airLpfHz, false, () => this.synthBoulderHit(g));
          } else if (ev.detail === 'tengu_cyclone' && spatialGain > 0.04) {
            queueEvent('yokai_tengu_gale', spatialGain, pan, airLpfHz, false, () =>
              this.synthYokaiTenguGale(spatialGain, true)
            );
          } else if (ev.detail === 'kitsune_curse_orb' && spatialGain > 0.04) {
            queueEvent('yokai_kitsune_fire', spatialGain, pan, airLpfHz, false, () =>
              this.synthYokaiKitsuneFire(spatialGain, true)
            );
          } else if (ev.detail === 'kappa_water_orb' && spatialGain > 0.04) {
            queueEvent('yokai_kappa_bite', spatialGain, pan, airLpfHz, false, () =>
              this.synthYokaiKappaBite(spatialGain, false)
            );
          } else if (spatialGain > 0.04) {
            queueEvent('projectile_hit', spatialGain, pan, airLpfHz, false, () =>
              this.synthProjectileHit(spatialGain)
            );
          }
          break;
        }
        case 'yokai_oni_slam': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.1 * combatWeight;
          const isQuake = ev.detail === 'quake';
          if (spatialGain > 0.04) {
            queueEvent('yokai_oni_slam', spatialGain, pan, airLpfHz, false, () =>
              this.synthYokaiOniSlam(spatialGain, isQuake)
            );
          }
          break;
        }
        case 'yokai_tengu_gale': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.08 * combatWeight;
          const isCyclone = ev.detail === 'cyclone';
          if (spatialGain > 0.04) {
            queueEvent('yokai_tengu_gale', spatialGain, pan, airLpfHz, false, () =>
              this.synthYokaiTenguGale(spatialGain, isCyclone)
            );
          }
          break;
        }
        case 'yokai_kitsune_fire': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.08 * combatWeight;
          const isCurse = ev.detail === 'curse';
          if (spatialGain > 0.04) {
            queueEvent('yokai_kitsune_fire', spatialGain, pan, airLpfHz, false, () =>
              this.synthYokaiKitsuneFire(spatialGain, isCurse)
            );
          }
          break;
        }
        case 'yokai_kappa_grab':
          if (nearCameraOrLocal) batchCombatImpulse += 0.08 * combatWeight;
          if (spatialGain > 0.04) {
            queueEvent('yokai_kappa_grab', spatialGain, pan, airLpfHz, false, () =>
              this.synthYokaiKappaBite(spatialGain, true)
            );
          }
          break;
        case 'yokai_kappa_bite':
          if (nearCameraOrLocal) batchCombatImpulse += 0.07 * combatWeight;
          if (spatialGain > 0.04) {
            queueEvent('yokai_kappa_bite', spatialGain, pan, airLpfHz, false, () =>
              this.synthYokaiKappaBite(spatialGain, false)
            );
          }
          break;
        case 'building_complete': {
          const g = isLocal ? Math.max(0.6, spatialGain) : spatialGain;
          if (g > 0.05) {
            queueEvent('building_complete', g, isLocal ? 0 : pan, isLocal ? 16000 : airLpfHz, isLocal, () =>
              this.synthBuildingComplete(g)
            );
          }
          break;
        }
        case 'building_destroyed': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.2 * Math.max(0.4, combatWeight);
          const g = Math.max(0.28, spatialGain);
          queueEvent('building_destroyed', g, pan, airLpfHz, false, () =>
            this.synthBuildingDestroyed(g)
          );
          break;
        }
        case 'hero_summoned':
        case 'hero_level_up': {
          const g = isLocal ? 0.85 : Math.max(0.35, spatialGain);
          queueEvent('age_up', g, isLocal ? 0 : pan, isLocal ? 16000 : airLpfHz, isLocal, () =>
            this.synthAgeUpFanfare(g * 0.9)
          );
          break;
        }
        case 'hero_lava_fissure': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.22 * Math.max(0.45, combatWeight);
          const g = isLocal ? 0.92 : Math.max(0.4, spatialGain);
          queueEvent('yokai_oni_slam', g, isLocal ? pan * 0.5 : pan, isLocal ? 16000 : airLpfHz, isLocal, () => {
            if (isLocal) this.duckMix(0.48, 0.68, 0.6, 0.9);
            this.synthYokaiOniSlam(g, true);
            this.synthYokaiKitsuneFire(g * 0.72, true);
          });
          break;
        }
        case 'hero_terracotta_horde': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.22 * Math.max(0.45, combatWeight);
          const g = isLocal ? 0.88 : Math.max(0.35, spatialGain);
          queueEvent('war_cry', g, isLocal ? pan * 0.5 : pan, isLocal ? 16000 : airLpfHz, isLocal, () => {
            if (isLocal) this.duckMix(0.48, 0.68, 0.6, 0.9);
            this.synthWarCry(g);
            this.synthYokaiOniSlam(g * 0.72, false);
          });
          break;
        }
        case 'terracotta_eye_ignite': {
          const g = isLocal ? 0.65 : Math.max(0.22, spatialGain);
          queueEvent('terracotta_eye', g, pan, airLpfHz, false, () =>
            this.synthTerracottaEyeIgnite(g)
          );
          break;
        }
        case 'hero_demon_legion': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.24 * Math.max(0.45, combatWeight);
          const g = isLocal ? 0.94 : Math.max(0.4, spatialGain);
          queueEvent('yokai_oni_slam', g, isLocal ? pan * 0.5 : pan, isLocal ? 16000 : airLpfHz, isLocal, () => {
            if (isLocal) this.duckMix(0.48, 0.68, 0.65, 0.95);
            this.synthYokaiOniSlam(g, true);
            this.synthWarCry(g * 0.82);
            this.synthYokaiKitsuneFire(g * 0.68, true);
          });
          break;
        }
        case 'hero_solar_orbs': {
          const g = isLocal ? 0.82 : Math.max(0.3, spatialGain);
          queueEvent('heal_pulse', g, pan, airLpfHz, false, () => {
            this.synthHealPulse(g);
            this.synthBrushBloom(g * 0.65);
          });
          break;
        }
        case 'hero_solar_aegis': {
          const g = isLocal ? 0.9 : Math.max(0.35, spatialGain);
          queueEvent('amaterasu_blessing', g, isLocal ? pan * 0.5 : pan, isLocal ? 16000 : airLpfHz, isLocal, () => {
            if (isLocal) this.duckMix(0.48, 0.68, 0.6, 0.9);
            this.synthAmaterasuBlessing(g);
          });
          break;
        }
        case 'hero_eclipse_curse': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.16 * Math.max(0.4, combatWeight);
          const g = isLocal ? 0.85 : Math.max(0.35, spatialGain);
          queueEvent('yokai_kitsune_fire', g, pan, airLpfHz, false, () =>
            this.synthYokaiKitsuneFire(g, true)
          );
          break;
        }
        case 'hero_solar_zenith_start': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.24 * Math.max(0.45, combatWeight);
          const g = isLocal ? 0.95 : Math.max(0.45, spatialGain);
          queueEvent('amaterasu_blessing', g, isLocal ? pan * 0.5 : pan, isLocal ? 16000 : airLpfHz, isLocal, () => {
            if (isLocal) this.duckMix(0.48, 0.68, 0.65, 0.95);
            this.synthAmaterasuBlessing(g);
            this.synthBrushBloom(g * 0.78);
          });
          break;
        }
        case 'hero_solar_zenith_strike': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.1 * combatWeight;
          const g = isLocal ? 0.72 : Math.max(0.3, spatialGain);
          queueEvent('solar_beam', g, pan, airLpfHz, false, () => this.synthSolarBeam(g));
          break;
        }
        case 'hero_devour_grab': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.12 * combatWeight;
          const g = isLocal ? 0.85 : Math.max(0.3, spatialGain);
          queueEvent('yokai_kappa_grab', g, pan, airLpfHz, false, () =>
            this.synthYokaiKappaBite(g, false)
          );
          break;
        }
        case 'hero_devour': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.16 * Math.max(0.4, combatWeight);
          const g = isLocal ? 0.9 : Math.max(0.35, spatialGain);
          queueEvent('yokai_kappa_grab', g, isLocal ? pan * 0.5 : pan, isLocal ? 16000 : airLpfHz, isLocal, () => {
            if (isLocal) this.duckMix(0.48, 0.68, 0.5, 0.8);
            this.synthYokaiKappaBite(g, true);
            this.synthHealPulse(g * 0.78);
          });
          break;
        }
        case 'hero_dragon_flight': {
          const g = isLocal ? 0.88 : Math.max(0.35, spatialGain);
          queueEvent('brush_gale', g, pan, airLpfHz, false, () => this.synthDragonFlight(g));
          break;
        }
        case 'hero_dragon_fireball': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.14 * combatWeight;
          const g = isLocal ? 0.86 : Math.max(0.35, spatialGain);
          queueEvent('yokai_kitsune_fire', g, pan, airLpfHz, false, () =>
            this.synthDragonFireball(g)
          );
          break;
        }
        case 'hero_arrow_hail': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.16 * combatWeight;
          const g = isLocal ? 0.88 : Math.max(0.35, spatialGain);
          queueEvent('arrow_fired', g, pan, airLpfHz, false, () => {
            this.synthFireArrowFired(g);
            this.synthBrushGale(g * 0.6);
          });
          break;
        }
        case 'hero_dragon_split': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.24 * Math.max(0.45, combatWeight);
          const g = isLocal ? 0.95 : Math.max(0.4, spatialGain);
          queueEvent('war_cry', g, isLocal ? pan * 0.5 : pan, isLocal ? 16000 : airLpfHz, isLocal, () => {
            if (isLocal) this.duckMix(0.48, 0.68, 0.65, 0.95);
            this.synthDragonSplit(g);
          });
          break;
        }
        case 'hero_dragon_reunite': {
          const g = isLocal ? 0.8 : Math.max(0.3, spatialGain);
          queueEvent('brush_bloom', g, pan, airLpfHz, false, () => this.synthBrushBloom(g));
          break;
        }
        case 'sunmo_gift': {
          queueEvent('brush_bloom', 1, 0, 16000, true, () => {
            this.synthBrushBloom(0.95);
            this.synthAgeUpFanfare(0.62);
          });
          break;
        }
        case 'quest_accepted':
        case 'quest_updated': {
          queueEvent('tech_researched', 0.85, 0, 16000, true, () => this.synthTechResearched(0.72));
          break;
        }
        case 'quest_completed':
        case 'quest_samurai_depart': {
          queueEvent('age_up', 1, 0, 16000, true, () => {
            this.duckMix(0.48, 0.68, 0.6, 0.9);
            this.synthAgeUpFanfare(0.85);
            this.synthBrushBloom(0.65);
          });
          break;
        }
        case 'quest_failed': {
          queueEvent('under_attack', 1, 0, 16000, true, () => {
            this.duckMix(0.48, 0.68, 0.6, 0.9);
            this.synthTaikoWarning(0.9);
          });
          break;
        }
        case 'shumon_raid': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.26;
          queueEvent('under_attack', 1, 0, 16000, true, () => {
            this.duckMix(0.48, 0.68, 0.7, 0.95);
            this.synthTaikoWarning(0.88);
            this.synthWarCry(0.65);
          });
          break;
        }
        case 'shinobi_stealth': {
          const g = isLocal ? 0.78 : Math.max(0.25, spatialGain);
          queueEvent('smoke_dash', g, pan, airLpfHz, false, () => this.synthSmokeDash(g));
          break;
        }
        case 'demon_possess':
        case 'demon_possess_emerge': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.14 * combatWeight;
          const isEmerge = ev.type === 'demon_possess_emerge';
          const g = isLocal ? 0.85 : Math.max(0.28, spatialGain);
          queueEvent('demon_possess', g, pan, airLpfHz, false, () =>
            this.synthDemonPossess(g, isEmerge)
          );
          break;
        }
        case 'demon_jorogumo_morph': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.1 * combatWeight;
          const g = isLocal ? 0.8 : Math.max(0.25, spatialGain);
          queueEvent('demon_jorogumo_morph', g, pan, airLpfHz, false, () =>
            this.synthJorogumoSilkSnap(g, true)
          );
          break;
        }
        case 'demon_jorogumo_impale': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.09 * combatWeight;
          const g = isLocal ? 0.75 : Math.max(0.2, spatialGain);
          queueEvent('demon_jorogumo_impale', g, pan, airLpfHz, false, () =>
            this.synthJorogumoSilkSnap(g, false)
          );
          break;
        }
        case 'demon_jorogumo_eat': {
          if (ev.detail !== 'tick') {
            if (nearCameraOrLocal) batchCombatImpulse += 0.11 * combatWeight;
            const g = isLocal ? 0.8 : Math.max(0.22, spatialGain);
            queueEvent('demon_jorogumo_eat', g, pan, airLpfHz, false, () =>
              this.synthJorogumoEat(g)
            );
          }
          break;
        }
        case 'demon_ondeko_dance': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.09 * combatWeight;
          const g = isLocal ? 0.65 : Math.max(0.2, spatialGain);
          queueEvent('demon_ondeko_dance', g, pan, airLpfHz, false, () => this.synthOndekoDance(g));
          break;
        }
        case 'demon_ondeko_spin': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.1 * combatWeight;
          const g = isLocal ? 0.72 : Math.max(0.22, spatialGain);
          queueEvent('demon_ondeko_spin', g, pan, airLpfHz, false, () => this.synthOndekoSpin(g));
          break;
        }
        case 'demon_suuiba_leap': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.11 * combatWeight;
          const g = isLocal ? 0.82 : Math.max(0.25, spatialGain);
          queueEvent('demon_suuiba_leap', g, pan, airLpfHz, false, () => this.synthSuuibaLeap(g));
          break;
        }
        case 'demon_suuiba_blood_nova': {
          if (nearCameraOrLocal) batchCombatImpulse += 0.15 * combatWeight;
          const g = isLocal ? 0.86 : Math.max(0.25, spatialGain);
          queueEvent('demon_suuiba_blood_nova', g, pan, airLpfHz, false, () =>
            this.synthSuuibaBloodNova(g)
          );
          break;
        }
        case 'unit_trained':
          if (isLocal) {
            const g = Math.max(0.55, spatialGain);
            queueEvent('unit_trained', g, 0, 16000, true, () => this.synthUnitTrained(g));
          }
          break;
        case 'unit_died':
          if (nearCameraOrLocal) batchCombatImpulse += 0.08 * combatWeight;
          if (spatialGain > 0.05) {
            queueEvent('unit_died', spatialGain, pan, airLpfHz, false, () =>
              this.synthUnitDied(spatialGain)
            );
          }
          break;
        case 'age_up':
          if (isLocal) {
            queueEvent('age_up', 1, 0, 16000, true, () => {
              this.duckMix(0.48, 0.68, 0.75, 1.0);
              this.synthAgeUpFanfare(0.88);
            });
          } else {
            queueEvent('age_up', 0.45, pan, airLpfHz, false, () => this.synthAgeUpFanfare(0.4));
          }
          break;
        case 'tech_researched':
          if (isLocal) {
            queueEvent('tech_researched', 1, 0, 16000, true, () => this.synthTechResearched(0.68));
          }
          break;
        case 'under_attack':
          if (isLocal) {
            batchCombatImpulse += 0.35;
            queueEvent('under_attack', 1, 0, 16000, true, () => {
              this.duckMix(0.48, 0.68, 0.7, 0.95);
              this.synthTaikoWarning(0.82);
            });
          }
          break;
        case 'treasure_claimed': {
          const g = isLocal ? Math.max(0.75, spatialGain) : spatialGain;
          if (g > 0.05) {
            queueEvent('treasure_claimed', g, isLocal ? 0 : pan, isLocal ? 16000 : airLpfHz, isLocal, () =>
              this.synthTreasureClaimed(g)
            );
          }
          break;
        }
        case 'karma_shift':
          if (isLocal) {
            const detail = ev.detail;
            queueEvent('karma_shift', 0.85, 0, 16000, true, () => this.synthKarmaShift(0.82, detail));
          }
          break;
        case 'brush_bloom': {
          const g = Math.max(0.55, spatialGain);
          queueEvent('brush_bloom', g, pan, airLpfHz, isLocal, () => this.synthBrushBloom(g));
          break;
        }
        case 'brush_thunder': {
          const g = Math.max(0.6, spatialGain);
          queueEvent('brush_thunder', g, pan, airLpfHz, isLocal, () => this.synthBrushThunder(g));
          break;
        }
        case 'brush_gale': {
          const g = Math.max(0.55, spatialGain);
          queueEvent('brush_gale', g, pan, airLpfHz, isLocal, () => this.synthBrushGale(g));
          break;
        }
        case 'brush_sunrise': {
          const g = Math.max(0.65, spatialGain);
          queueEvent('brush_sunrise', g, pan, airLpfHz, isLocal, () => this.synthBrushSunrise(g));
          break;
        }
        case 'amaterasu_blessing': {
          const g = isLocal ? Math.max(0.65, spatialGain) : spatialGain;
          if (g > 0.08) {
            queueEvent('amaterasu_blessing', g, isLocal ? pan * 0.5 : pan, isLocal ? 16000 : airLpfHz, isLocal, () =>
              this.synthAmaterasuBlessing(g)
            );
          }
          break;
        }
      }
    }

    if (batchCombatImpulse > 0) {
      // Cap per-tick impulse so a single frame never jumps 0 -> 1 from 2 simultaneous arrows,
      // while dense clashes build rapidly toward skirmish/war.
      const clampedImpulse = Math.min(0.45, batchCombatImpulse);
      this.combatIntensity = Math.min(1, this.combatIntensity + clampedImpulse);
      this.updateMusicTier();
    }

    if (bestByKey.size === 0) return;

    // Dispatch loudest events first so polyphony caps preserve the closest, most audible action
    const ordered = Array.from(bestByKey.values()).sort((a, b) => b.gain - a.gain);
    for (let i = 0; i < ordered.length; i++) {
      const item = ordered[i]!;
      if (!this.canPlay(item.key, item.gain)) continue;

      const baseBus = item.unDucked ? (this.uiAlertBus ?? this.sfxBus) : this.sfxBus;
      const spatialDest = this.createSpatialDest(baseBus, item.pan, item.airLpfHz);
      this.currentSfxDest = spatialDest;
      try {
        item.play();
      } finally {
        this.currentSfxDest = null;
      }
    }
  }

  public dispose(): void {
    if (this.ambientTimerId !== null) {
      window.clearInterval(this.ambientTimerId);
      window.clearTimeout(this.ambientTimerId);
      this.ambientTimerId = null;
    }
    if (this.chunkSynthTimerId !== null) {
      window.clearTimeout(this.chunkSynthTimerId);
      this.chunkSynthTimerId = null;
    }
    if (this.synthWorker) {
      try {
        this.synthWorker.terminate();
      } catch {
        // ignore
      }
      this.synthWorker = null;
    }
    if (this.synthWorkerUrl) {
      try {
        URL.revokeObjectURL(this.synthWorkerUrl);
      } catch {
        // ignore
      }
      this.synthWorkerUrl = null;
    }

    for (const node of this.ambientNodes) {
      try {
        if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
          (node as AudioScheduledSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.ambientNodes = [];
    this.ambientRunning = false;
    this.activeVoices = [];
    this.lastPlayedInfo.clear();

    const nodesToDisconnect: Array<AudioNode | null> = [
      this.sfxReverbSend,
      this.musicReverbSend,
      this.uiReverbSend,
      this.reverbNode,
      this.reverbReturn,
      this.masterSoftener,
      this.sfxBus,
      this.sfxDuckGain,
      this.musicBus,
      this.musicDuckGain,
      this.uiAlertBus,
      this.masterGain,
    ];
    for (const n of nodesToDisconnect) {
      if (n) {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      }
    }

    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterSoftener = null;
    this.masterGain = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.uiAlertBus = null;
    this.sfxDuckGain = null;
    this.musicDuckGain = null;
    this.reverbNode = null;
    this.reverbReturn = null;
    this.sfxReverbSend = null;
    this.musicReverbSend = null;
    this.uiReverbSend = null;
    this.currentSfxDest = null;
    this.whiteNoiseBuffer = null;
    this.pinkNoiseBuffer = null;
    this.kotoBuffers.clear();
    this.shamisenBuffers.clear();
  }

  /* ==================== CORE ENGINE HELPERS & PHYSICAL MODELING ==================== */

  private clampUnitVolume(v: number, fallback: number): number {
    return Math.max(0, Math.min(1, Number.isFinite(v) ? v : fallback));
  }

  private loadAudioSettings(): AudioSettings {
    try {
      if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
        return { ...DEFAULT_AUDIO_SETTINGS };
      }
      const raw = window.localStorage.getItem(AUDIO_SETTINGS_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_AUDIO_SETTINGS };
      const parsed = JSON.parse(raw) as Partial<AudioSettings>;
      return {
        muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_AUDIO_SETTINGS.muted,
        masterVolume: this.clampUnitVolume(
          Number(parsed.masterVolume),
          DEFAULT_AUDIO_SETTINGS.masterVolume
        ),
        musicVolume: this.clampUnitVolume(
          Number(parsed.musicVolume),
          DEFAULT_AUDIO_SETTINGS.musicVolume
        ),
        sfxVolume: this.clampUnitVolume(
          Number(parsed.sfxVolume),
          DEFAULT_AUDIO_SETTINGS.sfxVolume
        ),
      };
    } catch {
      return { ...DEFAULT_AUDIO_SETTINGS };
    }
  }

  private saveAudioSettings(): void {
    try {
      if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
      const payload: AudioSettings = {
        muted: this.muted,
        masterVolume: this.masterVolume,
        musicVolume: this.musicVolume,
        sfxVolume: this.sfxVolume,
      };
      window.localStorage.setItem(AUDIO_SETTINGS_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota / private mode errors
    }
  }

  private applyMasterGain(): void {
    try {
      if (!this.ctx || !this.masterGain) return;
      const target = this.muted ? 0 : this.masterVolume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.025);
    } catch {
      // ignore
    }
  }

  private applyMusicGain(timeConstant = 0.05): void {
    try {
      if (!this.ctx || !this.musicBus) return;
      const target = this.ambientEnabled ? this.musicVolume : 0;
      this.musicBus.gain.setTargetAtTime(target, this.ctx.currentTime, timeConstant);
    } catch {
      // ignore
    }
  }

  private applySfxGain(): void {
    try {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      if (this.sfxBus) {
        this.sfxBus.gain.setTargetAtTime(this.sfxVolume, t, 0.025);
      }
      if (this.uiAlertBus) {
        this.uiAlertBus.gain.setTargetAtTime(this.sfxVolume, t, 0.025);
      }
    } catch {
      // ignore
    }
  }

  private duckMix(
    musicTarget = 0.48,
    sfxTarget = 0.68,
    holdSec = 0.6,
    releaseSec = 0.9
  ): void {
    if (!this.ctx || !this.musicDuckGain || !this.sfxDuckGain) return;
    try {
      const t = this.ctx.currentTime;
      const mParam = this.musicDuckGain.gain;
      const sParam = this.sfxDuckGain.gain;

      mParam.cancelScheduledValues(t);
      mParam.setValueAtTime(mParam.value, t);
      mParam.linearRampToValueAtTime(musicTarget, t + 0.04);
      mParam.setValueAtTime(musicTarget, t + 0.04 + holdSec);
      mParam.linearRampToValueAtTime(1.0, t + 0.04 + holdSec + releaseSec);

      sParam.cancelScheduledValues(t);
      sParam.setValueAtTime(sParam.value, t);
      sParam.linearRampToValueAtTime(sfxTarget, t + 0.04);
      sParam.setValueAtTime(sfxTarget, t + 0.04 + holdSec);
      sParam.linearRampToValueAtTime(1.0, t + 0.04 + holdSec + releaseSec);
    } catch {
      // ignore
    }
  }

  private getActiveSfxDest(): AudioNode | null {
    return this.currentSfxDest ?? this.sfxBus;
  }

  private createSpatialDest(
    baseBus: AudioNode | null,
    pan: number,
    airLpfHz: number
  ): AudioNode | null {
    if (!this.ctx || !baseBus) return baseBus;
    const needsPan =
      typeof this.ctx.createStereoPanner === 'function' && Math.abs(pan) >= 0.03;
    const needsLpf = airLpfHz < 15400;

    if (!needsPan && !needsLpf) return baseBus;

    let head: AudioNode = baseBus;
    if (needsPan) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan;
      panner.connect(head);
      head = panner;
    }
    if (needsLpf) {
      const lpf = this.ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.value = Math.max(2200, Math.min(16000, airLpfHz));
      lpf.Q.value = 0.65;
      lpf.connect(head);
      head = lpf;
    }
    return head;
  }

  private computeSpatialParams(
    distance: number,
    camDistance: number
  ): { spatialGain: number; airLpfHz: number } {
    const effectiveRadius = MAX_AUDIBLE_DISTANCE + (camDistance - 44) * 0.25;
    if (distance >= effectiveRadius) {
      return { spatialGain: 0, airLpfHz: 2200 };
    }
    const distRatio = Math.max(0, Math.min(1, distance / effectiveRadius));
    const norm = 1 - distRatio;
    const zoomScale = Math.max(0.62, Math.min(1.18, 44 / (camDistance * 0.48 + 22.88)));
    const spatialGain = Math.min(1, norm * norm * zoomScale);

    const zoomFactor = Math.max(0, Math.min(1, (camDistance - 12) / (85 - 12)));
    const absorptionRatio = Math.min(1, distRatio * 0.9 + zoomFactor * 0.1);
    const airLpfHz = Math.round(16000 * Math.pow(2200 / 16000, absorptionRatio));
    return { spatialGain, airLpfHz };
  }

  private canPlay(key: SoundKey, gain: number): boolean {
    if (this.muted || gain <= 0.01) return false;
    if (!this.ctx || !this.sfxBus) return false;
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {});
      return false;
    }
    const now = performance.now();
    const prev = this.lastPlayedInfo.get(key);
    if (prev && now - prev.atMs < COOLDOWN_MS[key]) {
      // Gain-aware cooldown override: close-up event overrides a distant unit's cooldown
      if (!(gain > prev.gain * 1.45)) {
        return false;
      }
    }

    // Prune expired voices and enforce global + per-category polyphony caps
    const active: ActiveVoice[] = [];
    let catCount = 0;
    const category = SOUND_CATEGORY[key];
    for (let i = 0; i < this.activeVoices.length; i++) {
      const v = this.activeVoices[i]!;
      if (v.expiresAtMs > now) {
        active.push(v);
        if (v.category === category) catCount++;
      }
    }
    this.activeVoices = active;

    if (catCount >= CATEGORY_VOICE_CAPS[category]) {
      return false;
    }

    if (this.activeVoices.length >= MAX_TOTAL_SFX_VOICES) {
      if (category === 'ui_alert' || category === 'ability') {
        // Evict oldest low-priority gather/combat voice so critical cues never get dropped
        const evictIdx = this.activeVoices.findIndex(
          (v) => v.category === 'gather' || v.category === 'combat'
        );
        if (evictIdx >= 0) {
          this.activeVoices.splice(evictIdx, 1);
        } else if (category === 'ability') {
          return false;
        }
      } else {
        return false;
      }
    }

    this.lastPlayedInfo.set(key, { atMs: now, gain });
    this.activeVoices.push({
      category,
      expiresAtMs: now + SOUND_VOICE_DURATION_MS[key],
    });
    return true;
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /** Paul Kellet's 3-pole pink noise filter for warm organic wind, breath, fire, earth & wood foley */
  private createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      const pink = (b0 + b1 + b2 + white * 0.1848) * 0.18;
      data[i] = Math.max(-0.98, Math.min(0.98, pink));
    }
    return buffer;
  }

  /**
   * Stereo Kyoto wooden temple & mountain valley impulse response (1.55s):
   * Early wooden hall reflections (18ms, 34ms, 58ms) + low-passed (< 3600 Hz) pink diffuse tail.
   */
  private createTempleImpulseResponse(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const duration = 1.55;
    const length = Math.floor(sr * duration);
    const buffer = ctx.createBuffer(2, length, sr);

    const earlyReflections = [
      { ms: 18, gainL: 0.42, gainR: 0.28 },
      { ms: 34, gainL: 0.24, gainR: 0.38 },
      { ms: 58, gainL: 0.26, gainR: 0.22 },
      { ms: 84, gainL: 0.15, gainR: 0.19 },
    ];

    // 1-pole lowpass coefficient around 3400 Hz for warm cedar/valley damping
    const lpAlpha = Math.exp((-2 * Math.PI * 3400) / sr);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let lpPrev = 0;

      for (let i = 0; i < length; i++) {
        const t = i / sr;
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        const pink = (b0 + b1 + b2 + white * 0.1848) * 0.18;

        // Smooth fade-in over first 14ms so tail never collides abruptly with dry attack
        const fadeIn = Math.min(1, t / 0.014);
        const decay = Math.exp(-3.3 * t);
        const rawSample = pink * fadeIn * decay * 0.45;
        lpPrev = (1 - lpAlpha) * rawSample + lpAlpha * lpPrev;
        data[i] = lpPrev;
      }

      // Stamp subtle early wooden temple reflections
      for (const er of earlyReflections) {
        const idx = Math.floor((er.ms / 1000) * sr);
        const amp = ch === 0 ? er.gainL : er.gainR;
        if (idx + 6 < length) {
          for (let k = 0; k < 6; k++) {
            const env = Math.sin((Math.PI * (k + 0.5)) / 6);
            data[idx + k] = (data[idx + k] ?? 0) + amp * 0.22 * env;
          }
        }
      }
    }

    return buffer;
  }

  /**
   * Physical-modeled Karplus-Strong silk string synthesis:
   * - Koto: warm ivory tsume plectrum attack + resonant kiri wood body + natural silk damping
   * - Shamisen: crisp bachi cat-skin tap + taut percussive string + subtle bridge sawari shimmer
   */
  private createPluckedStringBuffer(
    ctx: AudioContext,
    freq: number,
    isShamisen: boolean
  ): AudioBuffer {
    const sr = ctx.sampleRate;
    const duration = isShamisen
      ? freq < 260
        ? 1.25
        : 0.95
      : freq < 260
        ? 2.4
        : freq < 500
          ? 1.95
          : 1.5;
    const length = Math.max(1, Math.floor(sr * duration));
    const buffer = ctx.createBuffer(1, length, sr);
    const out = buffer.getChannelData(0);

    const exactDelay = sr / freq;
    const intDelay = Math.max(2, Math.floor(exactDelay));
    const frac = exactDelay - intDelay;

    const ringSize = intDelay + 4;
    const ring = new Float32Array(ringSize);

    // Seed delay line with warm low-passed plucked silk excitation
    const excCutoff = isShamisen ? Math.min(5400, freq * 8.5) : Math.min(3600, freq * 6.2);
    const excAlpha = Math.exp((-2 * Math.PI * excCutoff) / sr);
    let excLp = 0;
    let dcPrev = 0;

    for (let i = 0; i < intDelay; i++) {
      const phase = i / intDelay;
      // Shape pluck position (~1/5 along string) + soft pink-like random silk excitation
      const white = Math.random() * 2 - 1;
      const pluckShape = Math.sin(Math.PI * phase);
      const raw = white * (0.65 + 0.35 * pluckShape);
      excLp = (1 - excAlpha) * raw + excAlpha * excLp;
      // Gentle DC removal
      const centered = excLp - dcPrev * 0.04;
      dcPrev = excLp;
      ring[i] = centered;
    }

    // Frequency-dependent damping so bass rings long and treble decays gracefully
    const baseDamping = isShamisen ? 0.9905 : 0.9968;
    const freqPenalty = Math.min(0.0045, (freq / 880) * (isShamisen ? 0.0042 : 0.003));
    const damping = baseDamping - freqPenalty;

    // Koto soundboard body resonance (~210 Hz) or Shamisen skin tap (~250 Hz)
    const bodyFreq = isShamisen ? 245 : 195;
    const bodyOmega = (2 * Math.PI * bodyFreq) / sr;
    let bodyY1 = 0;
    let bodyY2 = 0;
    const bodyR = isShamisen ? 0.986 : 0.991;
    const bodyCos = Math.cos(bodyOmega);

    let writeIdx = 0;
    let prevSample = 0;
    let maxAbs = 0.001;

    for (let n = 0; n < length; n++) {
      const readIdx1 = (writeIdx - intDelay + ringSize) % ringSize;
      const readIdx2 = (readIdx1 - 1 + ringSize) % ringSize;
      const s1 = ring[readIdx1] ?? 0;
      const s2 = ring[readIdx2] ?? 0;

      // Linear fractional delay interpolation keeps every Hirajoshi pitch in tune
      const delayed = s1 * (1 - frac) + s2 * frac;

      // 2-point string absorption lowpass
      let filtered = damping * 0.5 * (delayed + prevSample);
      prevSample = delayed;

      if (isShamisen) {
        // Subtle bridge sawari harmonic shimmer during early decay
        const sawariEnv = Math.exp((-n / sr) * 5.5);
        filtered = filtered + sawariEnv * 0.045 * filtered * filtered;
        filtered = Math.max(-1.2, Math.min(1.2, filtered));
      }

      ring[writeIdx] = filtered;
      writeIdx = (writeIdx + 1) % ringSize;

      // Couple string energy lightly into wooden soundboard resonator
      const excBody = n < intDelay * 2 ? filtered * 0.32 : filtered * 0.12;
      const bodyOut = excBody + 2 * bodyR * bodyCos * bodyY1 - bodyR * bodyR * bodyY2;
      bodyY2 = bodyY1;
      bodyY1 = bodyOut;

      let sample = filtered * 0.86 + bodyOut * (isShamisen ? 0.14 : 0.11);

      // Add crisp plectrum transient in first ~5ms
      if (n < sr * 0.006) {
        const tTrans = n / (sr * 0.006);
        const transEnv = Math.sin(Math.PI * tTrans);
        sample += (Math.random() * 2 - 1) * transEnv * (isShamisen ? 0.24 : 0.12);
      }

      // Smooth fade-out on final 80ms
      const fadeSamples = Math.floor(sr * 0.08);
      if (n > length - fadeSamples) {
        sample *= (length - n) / fadeSamples;
      }

      out[n] = sample;
      const absVal = Math.abs(sample);
      if (absVal > maxAbs) maxAbs = absVal;
    }

    // Normalize consistently
    const norm = 0.72 / maxAbs;
    for (let n = 0; n < length; n++) {
      out[n] = (out[n] ?? 0) * norm;
    }

    return buffer;
  }

  private startAsyncBufferSynthesis(ctx: AudioContext): void {
    const canUseWorker =
      typeof Worker !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function';

    if (!canUseWorker) {
      this.startChunkedBufferSynthesis(ctx);
      return;
    }

    const workerSource = `
      self.onmessage = function(ev) {
        try {
          var sr = ev.data.sampleRate;
          var freqs = ev.data.freqs;

          function synthWhiteNoise(seconds) {
            var len = Math.max(1, Math.floor(sr * seconds));
            var arr = new Float32Array(len);
            for (var i = 0; i < len; i++) arr[i] = Math.random() * 2 - 1;
            return arr;
          }

          function synthPinkNoise(seconds) {
            var len = Math.max(1, Math.floor(sr * seconds));
            var arr = new Float32Array(len);
            var b0 = 0, b1 = 0, b2 = 0;
            for (var i = 0; i < len; i++) {
              var white = Math.random() * 2 - 1;
              b0 = 0.99765 * b0 + white * 0.099046;
              b1 = 0.963 * b1 + white * 0.2965164;
              b2 = 0.57 * b2 + white * 1.0526913;
              var pink = (b0 + b1 + b2 + white * 0.1848) * 0.18;
              arr[i] = pink < -0.98 ? -0.98 : (pink > 0.98 ? 0.98 : pink);
            }
            return arr;
          }

          function synthTempleIR() {
            var length = Math.floor(sr * 1.55);
            var irL = new Float32Array(length);
            var irR = new Float32Array(length);
            var early = [
              { ms: 18, gainL: 0.42, gainR: 0.28 },
              { ms: 34, gainL: 0.24, gainR: 0.38 },
              { ms: 58, gainL: 0.26, gainR: 0.22 },
              { ms: 84, gainL: 0.15, gainR: 0.19 }
            ];
            var lpAlpha = Math.exp((-2 * Math.PI * 3400) / sr);
            var chans = [irL, irR];
            for (var ch = 0; ch < 2; ch++) {
              var data = chans[ch];
              var b0 = 0, b1 = 0, b2 = 0, lpPrev = 0;
              for (var i = 0; i < length; i++) {
                var t = i / sr;
                var white = Math.random() * 2 - 1;
                b0 = 0.99765 * b0 + white * 0.099046;
                b1 = 0.963 * b1 + white * 0.2965164;
                b2 = 0.57 * b2 + white * 1.0526913;
                var pink = (b0 + b1 + b2 + white * 0.1848) * 0.18;
                var fadeIn = t < 0.014 ? t / 0.014 : 1;
                var decay = Math.exp(-3.3 * t);
                var raw = pink * fadeIn * decay * 0.45;
                lpPrev = (1 - lpAlpha) * raw + lpAlpha * lpPrev;
                data[i] = lpPrev;
              }
              for (var e = 0; e < early.length; e++) {
                var er = early[e];
                var idx = Math.floor((er.ms / 1000) * sr);
                var amp = ch === 0 ? er.gainL : er.gainR;
                if (idx + 6 < length) {
                  for (var k = 0; k < 6; k++) {
                    var env = Math.sin((Math.PI * (k + 0.5)) / 6);
                    data[idx + k] += amp * 0.22 * env;
                  }
                }
              }
            }
            return { irL: irL, irR: irR };
          }

          function synthPluckedString(freq, isShamisen) {
            var duration = isShamisen
              ? (freq < 260 ? 1.25 : 0.95)
              : (freq < 260 ? 2.4 : (freq < 500 ? 1.95 : 1.5));
            var length = Math.max(1, Math.floor(sr * duration));
            var out = new Float32Array(length);
            var exactDelay = sr / freq;
            var intDelay = Math.max(2, Math.floor(exactDelay));
            var frac = exactDelay - intDelay;
            var ringSize = intDelay + 4;
            var ring = new Float32Array(ringSize);
            var excCutoff = isShamisen ? Math.min(5400, freq * 8.5) : Math.min(3600, freq * 6.2);
            var excAlpha = Math.exp((-2 * Math.PI * excCutoff) / sr);
            var excLp = 0, dcPrev = 0;
            for (var i = 0; i < intDelay; i++) {
              var phase = i / intDelay;
              var white = Math.random() * 2 - 1;
              var pluckShape = Math.sin(Math.PI * phase);
              var raw = white * (0.65 + 0.35 * pluckShape);
              excLp = (1 - excAlpha) * raw + excAlpha * excLp;
              var centered = excLp - dcPrev * 0.04;
              dcPrev = excLp;
              ring[i] = centered;
            }
            var baseDamping = isShamisen ? 0.9905 : 0.9968;
            var freqPenalty = Math.min(0.0045, (freq / 880) * (isShamisen ? 0.0042 : 0.003));
            var damping = baseDamping - freqPenalty;
            var bodyFreq = isShamisen ? 245 : 195;
            var bodyOmega = (2 * Math.PI * bodyFreq) / sr;
            var bodyY1 = 0, bodyY2 = 0;
            var bodyR = isShamisen ? 0.986 : 0.991;
            var bodyCos = Math.cos(bodyOmega);
            var writeIdx = 0, prevSample = 0, maxAbs = 0.001;
            var fadeSamples = Math.floor(sr * 0.08);
            var transSamples = sr * 0.006;

            for (var n = 0; n < length; n++) {
              var readIdx1 = (writeIdx - intDelay + ringSize) % ringSize;
              var readIdx2 = (readIdx1 - 1 + ringSize) % ringSize;
              var s1 = ring[readIdx1];
              var s2 = ring[readIdx2];
              var delayed = s1 * (1 - frac) + s2 * frac;
              var filtered = damping * 0.5 * (delayed + prevSample);
              prevSample = delayed;
              if (isShamisen) {
                var sawariEnv = Math.exp((-n / sr) * 5.5);
                filtered = filtered + sawariEnv * 0.045 * filtered * filtered;
                if (filtered < -1.2) filtered = -1.2;
                else if (filtered > 1.2) filtered = 1.2;
              }
              ring[writeIdx] = filtered;
              writeIdx = (writeIdx + 1) % ringSize;
              var excBody = n < intDelay * 2 ? filtered * 0.32 : filtered * 0.12;
              var bodyOut = excBody + 2 * bodyR * bodyCos * bodyY1 - bodyR * bodyR * bodyY2;
              bodyY2 = bodyY1;
              bodyY1 = bodyOut;
              var sample = filtered * 0.86 + bodyOut * (isShamisen ? 0.14 : 0.11);
              if (n < transSamples) {
                var tTrans = n / transSamples;
                sample += (Math.random() * 2 - 1) * Math.sin(Math.PI * tTrans) * (isShamisen ? 0.24 : 0.12);
              }
              if (n > length - fadeSamples) {
                sample *= (length - n) / fadeSamples;
              }
              out[n] = sample;
              var absVal = sample < 0 ? -sample : sample;
              if (absVal > maxAbs) maxAbs = absVal;
            }
            var norm = 0.72 / maxAbs;
            for (var k = 0; k < length; k++) out[k] *= norm;
            return out;
          }

          var ir = synthTempleIR();
          var whiteNoise = synthWhiteNoise(2.5);
          var pinkNoise = synthPinkNoise(3.0);
          var koto = [];
          var shamisen = [];
          var transferables = [
            ir.irL.buffer,
            ir.irR.buffer,
            whiteNoise.buffer,
            pinkNoise.buffer
          ];
          for (var i = 0; i < freqs.length; i++) {
            var f = freqs[i];
            var kSamples = synthPluckedString(f, false);
            var sSamples = synthPluckedString(f, true);
            koto.push({ freq: f, samples: kSamples });
            shamisen.push({ freq: f, samples: sSamples });
            transferables.push(kSamples.buffer, sSamples.buffer);
          }

          self.postMessage(
            { ok: true, irL: ir.irL, irR: ir.irR, whiteNoise: whiteNoise, pinkNoise: pinkNoise, koto: koto, shamisen: shamisen },
            transferables
          );
        } catch (_err) {
          self.postMessage({ ok: false });
        }
      };
    `;

    let workerUrl: string | null = null;
    try {
      const blob = new Blob([workerSource], { type: 'application/javascript' });
      workerUrl = URL.createObjectURL(blob);
      const worker = new Worker(workerUrl);
      this.synthWorker = worker;
      this.synthWorkerUrl = workerUrl;

      const cleanupWorker = (): void => {
        if (this.synthWorker === worker) {
          this.synthWorker = null;
        }
        worker.terminate();
        if (workerUrl) {
          URL.revokeObjectURL(workerUrl);
          if (this.synthWorkerUrl === workerUrl) {
            this.synthWorkerUrl = null;
          }
          workerUrl = null;
        }
      };

      worker.onmessage = (
        ev: MessageEvent<{
          ok?: boolean;
          irL?: Float32Array;
          irR?: Float32Array;
          whiteNoise?: Float32Array;
          pinkNoise?: Float32Array;
          koto?: Array<{ freq: number; samples: Float32Array }>;
          shamisen?: Array<{ freq: number; samples: Float32Array }>;
        }>
      ) => {
        cleanupWorker();
        const data = ev.data;
        if (!data?.ok || this.ctx !== ctx) {
          if (this.ctx === ctx) {
            this.startChunkedBufferSynthesis(ctx);
          }
          return;
        }

        try {
          if (this.reverbNode && data.irL && data.irR) {
            const irBuf = ctx.createBuffer(2, data.irL.length, ctx.sampleRate);
            irBuf.getChannelData(0).set(data.irL);
            irBuf.getChannelData(1).set(data.irR);
            this.reverbNode.buffer = irBuf;
          }
          if (data.whiteNoise) {
            const wnBuf = ctx.createBuffer(1, data.whiteNoise.length, ctx.sampleRate);
            wnBuf.getChannelData(0).set(data.whiteNoise);
            this.whiteNoiseBuffer = wnBuf;
          }
          if (data.pinkNoise) {
            const pnBuf = ctx.createBuffer(1, data.pinkNoise.length, ctx.sampleRate);
            pnBuf.getChannelData(0).set(data.pinkNoise);
            this.pinkNoiseBuffer = pnBuf;
          }
          if (data.koto) {
            for (const entry of data.koto) {
              const buf = ctx.createBuffer(1, entry.samples.length, ctx.sampleRate);
              buf.getChannelData(0).set(entry.samples);
              this.kotoBuffers.set(entry.freq, buf);
            }
          }
          if (data.shamisen) {
            for (const entry of data.shamisen) {
              const buf = ctx.createBuffer(1, entry.samples.length, ctx.sampleRate);
              buf.getChannelData(0).set(entry.samples);
              this.shamisenBuffers.set(entry.freq, buf);
            }
          }
        } catch {
          this.startChunkedBufferSynthesis(ctx);
        }
      };

      worker.onerror = () => {
        cleanupWorker();
        if (this.ctx === ctx) {
          this.startChunkedBufferSynthesis(ctx);
        }
      };

      worker.postMessage({
        sampleRate: ctx.sampleRate,
        freqs: [...HIRAJOSHI_FREQS],
      });
    } catch {
      if (workerUrl) {
        URL.revokeObjectURL(workerUrl);
        if (this.synthWorkerUrl === workerUrl) {
          this.synthWorkerUrl = null;
        }
      }
      this.startChunkedBufferSynthesis(ctx);
    }
  }

  private startChunkedBufferSynthesis(ctx: AudioContext): void {
    if (this.chunkSynthTimerId !== null) {
      window.clearTimeout(this.chunkSynthTimerId);
      this.chunkSynthTimerId = null;
    }

    const coreSet = new Set<number>(CORE_PREWARM_FREQS);
    const tasks: Array<() => void> = [
      () => {
        if (this.reverbNode && !this.reverbNode.buffer) {
          this.reverbNode.buffer = this.createTempleImpulseResponse(ctx);
        }
      },
      () => {
        this.whiteNoiseBuffer = this.createWhiteNoiseBuffer(ctx, 2.5);
      },
      () => {
        this.pinkNoiseBuffer = this.createPinkNoiseBuffer(ctx, 3.0);
      },
    ];

    for (const freq of HIRAJOSHI_FREQS) {
      if (coreSet.has(freq)) continue;
      tasks.push(() => {
        this.kotoBuffers.set(freq, this.createPluckedStringBuffer(ctx, freq, false));
      });
      tasks.push(() => {
        this.shamisenBuffers.set(freq, this.createPluckedStringBuffer(ctx, freq, true));
      });
    }

    let cursor = 0;
    const step = (): void => {
      if (this.ctx !== ctx) {
        this.chunkSynthTimerId = null;
        return;
      }
      for (let i = 0; i < 2 && cursor < tasks.length; i++, cursor++) {
        tasks[cursor]!();
      }
      if (cursor < tasks.length) {
        this.chunkSynthTimerId = window.setTimeout(step, 16);
      } else {
        this.chunkSynthTimerId = null;
      }
    };

    this.chunkSynthTimerId = window.setTimeout(step, 16);
  }

  private pickNearestBuffer(
    map: Map<number, AudioBuffer>,
    targetFreq: number
  ): { buffer: AudioBuffer; rate: number } | null {
    let bestFreq = 0;
    let bestBuf: AudioBuffer | null = null;
    let bestRatioDiff = Infinity;

    for (const [f, buf] of map.entries()) {
      const diff = Math.abs(Math.log2(targetFreq / f));
      if (diff < bestRatioDiff) {
        bestRatioDiff = diff;
        bestFreq = f;
        bestBuf = buf;
      }
    }
    if (!bestBuf || bestFreq <= 0) return null;
    return { buffer: bestBuf, rate: targetFreq / bestFreq };
  }

  private playKotoPluck(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    duration: number,
    peakGain: number,
    dest?: AudioNode
  ): void {
    const target = dest ?? this.getActiveSfxDest();
    if (!target) return;
    const match = this.pickNearestBuffer(this.kotoBuffers, freq);
    if (!match) return;

    const src = ctx.createBufferSource();
    src.buffer = match.buffer;
    src.playbackRate.setValueAtTime(match.rate, startTime);

    const gain = ctx.createGain();
    const playDur = Math.min(duration, match.buffer.duration / match.rate);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.004);
    gain.gain.setValueAtTime(peakGain, startTime + Math.max(0.02, playDur * 0.55));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + playDur);

    src.connect(gain);
    gain.connect(target);
    src.start(startTime);
    src.stop(startTime + playDur + 0.03);
  }

  private playShamisenPluck(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    duration: number,
    peakGain: number,
    dest?: AudioNode
  ): void {
    const target = dest ?? this.getActiveSfxDest();
    if (!target) return;
    const match = this.pickNearestBuffer(this.shamisenBuffers, freq);
    if (!match) return;

    const src = ctx.createBufferSource();
    src.buffer = match.buffer;
    src.playbackRate.setValueAtTime(match.rate, startTime);

    const gain = ctx.createGain();
    const playDur = Math.min(duration, match.buffer.duration / match.rate);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.003);
    gain.gain.setValueAtTime(peakGain, startTime + Math.max(0.02, playDur * 0.48));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + playDur);

    src.connect(gain);
    gain.connect(target);
    src.start(startTime);
    src.stop(startTime + playDur + 0.03);
  }

  /**
   * Fixed-frequency acoustic modal resonance (wood block, stone, steel blade ring).
   * Zero cartoon pitch sweep.
   */
  private fixedMode(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    duration: number,
    peakGain: number,
    dest?: AudioNode
  ): void {
    const target = dest ?? this.getActiveSfxDest();
    if (!target) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.max(24, freq), startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.004, duration * 0.15));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(target);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private tone(
    ctx: AudioContext,
    startTime: number,
    type: 'sine' | 'triangle',
    freqStart: number,
    freqEnd: number,
    duration: number,
    peakGain: number,
    lowpassStartHz?: number,
    lowpassEndHz?: number,
    dest?: AudioNode
  ): void {
    const target = dest ?? this.getActiveSfxDest();
    if (!target) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.012, duration * 0.22));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    if (lowpassStartHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.max(60, lowpassStartHz), startTime);
      if (lowpassEndHz && lowpassEndHz !== lowpassStartHz) {
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(60, lowpassEndHz),
          startTime + duration
        );
      }
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(target);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private noiseBurst(
    ctx: AudioContext,
    startTime: number,
    noiseType: 'pink' | 'white',
    filterType: BiquadFilterType,
    freqStart: number,
    q: number,
    duration: number,
    peakGain: number,
    freqEnd?: number,
    freqMid?: number,
    dest?: AudioNode
  ): void {
    const target = dest ?? this.getActiveSfxDest();
    const buffer = noiseType === 'white' ? this.whiteNoiseBuffer : this.pinkNoiseBuffer;
    if (!target || !buffer) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 0.94 + Math.random() * 0.12;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), startTime);
    if (freqMid && freqEnd) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, freqMid),
        startTime + duration * 0.38
      );
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + duration);
    } else if (freqEnd && freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + duration);
    }
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.01, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(target);

    const offset = Math.random() * Math.max(0.1, buffer.duration - duration - 0.05);
    src.start(startTime, offset, duration + 0.02);
  }

  /* ==================== TRADITIONAL JAPANESE ACOUSTIC INSTRUMENTS ==================== */

  /**
   * Authentic expressive Shakuhachi bamboo flute:
   * - Breathy bamboo air-column noise tuned to fundamental & 2nd harmonic
   * - Pure fundamental + soft 2nd & 3rd harmonics through warm bamboo lowpass
   * - Traditional Meri chin-dip pitch-scoop (-35 cents -> 0) on attack
   * - Warm human vibrato (4.8 Hz) entering after 0.28s on long lyrical notes
   */
  private playShakuhachiNote(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    duration: number,
    peakGain: number,
    dest?: AudioNode,
    vibrato = true,
    pitchBend = true
  ): void {
    const target = dest ?? this.getActiveSfxDest();
    if (!target) return;

    const attack = Math.min(0.12, duration * 0.26);
    const release = Math.min(0.24, duration * 0.32);

    const bodyLp = ctx.createBiquadFilter();
    bodyLp.type = 'lowpass';
    bodyLp.frequency.setValueAtTime(Math.min(2800, freq * 3.8), startTime);

    const mainGain = ctx.createGain();
    mainGain.gain.setValueAtTime(0.0001, startTime);
    mainGain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
    mainGain.gain.setValueAtTime(peakGain * 0.88, startTime + Math.max(attack, duration - release));
    mainGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    bodyLp.connect(mainGain);
    mainGain.connect(target);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';

    const g1 = ctx.createGain();
    g1.gain.value = 0.82;
    const g2 = ctx.createGain();
    g2.gain.value = 0.14;
    const g3 = ctx.createGain();
    g3.gain.value = 0.04;

    const scoopStart = pitchBend ? freq * 0.98 : freq;
    osc1.frequency.setValueAtTime(scoopStart, startTime);
    osc2.frequency.setValueAtTime(scoopStart * 2, startTime);
    osc3.frequency.setValueAtTime(scoopStart * 3, startTime);

    if (pitchBend) {
      const scoopDur = Math.min(0.14, duration * 0.32);
      osc1.frequency.exponentialRampToValueAtTime(freq, startTime + scoopDur);
      osc2.frequency.exponentialRampToValueAtTime(freq * 2, startTime + scoopDur);
      osc3.frequency.exponentialRampToValueAtTime(freq * 3, startTime + scoopDur);
    }

    osc1.connect(g1).connect(bodyLp);
    osc2.connect(g2).connect(bodyLp);
    osc3.connect(g3).connect(bodyLp);

    let lfo: OscillatorNode | null = null;
    if (vibrato && duration >= 0.5) {
      lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(4.8, startTime);
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.setValueAtTime(0.0001, startTime);
      lfoDepth.gain.setValueAtTime(0.0001, startTime + 0.26);
      lfoDepth.gain.linearRampToValueAtTime(freq * 0.0085, startTime + Math.min(duration * 0.7, 0.52));

      const lfoDepth2 = ctx.createGain();
      lfoDepth2.gain.setValueAtTime(0.0001, startTime);
      lfoDepth2.gain.setValueAtTime(0.0001, startTime + 0.26);
      lfoDepth2.gain.linearRampToValueAtTime(freq * 0.017, startTime + Math.min(duration * 0.7, 0.52));

      lfo.connect(lfoDepth);
      lfo.connect(lfoDepth2);
      lfoDepth.connect(osc1.frequency);
      lfoDepth2.connect(osc2.frequency);
      lfo.start(startTime);
      lfo.stop(startTime + duration + 0.04);
    }

    osc1.start(startTime);
    osc2.start(startTime);
    osc3.start(startTime);
    osc1.stop(startTime + duration + 0.04);
    osc2.stop(startTime + duration + 0.04);
    osc3.stop(startTime + duration + 0.04);

    // Bamboo breath air-column noise tuned to fundamental & 2nd harmonic
    if (this.pinkNoiseBuffer) {
      this.noiseBurst(
        ctx,
        startTime,
        'pink',
        'bandpass',
        freq * 1.02,
        5.0,
        duration * 0.94,
        peakGain * 0.28,
        freq,
        undefined,
        target
      );
      this.noiseBurst(
        ctx,
        startTime,
        'pink',
        'bandpass',
        freq * 2.03,
        6.5,
        Math.min(0.28, duration * 0.65),
        peakGain * 0.14,
        freq * 2.0,
        undefined,
        target
      );
    }
  }

  /** Deep resonant Taiko war drum with taut bachi stick strike and wooden shell resonance */
  private synthTaikoDrum(
    ctx: AudioContext,
    startTime: number,
    freqStart: number,
    freqEnd: number,
    duration: number,
    peakGain: number,
    dest?: AudioNode
  ): void {
    const target = dest ?? this.getActiveSfxDest();
    if (!target) return;
    // Deep stretched cowhide drumhead body
    this.tone(ctx, startTime, 'sine', freqStart, freqEnd, duration, peakGain, 420, 140, target);
    // Warm overtone resonance
    this.tone(
      ctx,
      startTime,
      'sine',
      freqStart * 1.48,
      freqEnd * 1.28,
      duration * 0.34,
      peakGain * 0.24,
      360,
      160,
      target
    );
    // Crisp wooden bachi stick attack on drum skin
    this.noiseBurst(ctx, startTime, 'pink', 'bandpass', 320, 1.1, 0.045, peakGain * 0.42, 130, undefined, target);
    this.noiseBurst(ctx, startTime, 'pink', 'bandpass', 1100, 2.5, 0.015, peakGain * 0.15, undefined, undefined, target);
  }

  /** Crisp Tsuzumi / Kotsuzumi hourglass hand-drum tap */
  private synthTsuzumiTap(
    ctx: AudioContext,
    startTime: number,
    peakGain: number,
    dest?: AudioNode
  ): void {
    const target = dest ?? this.getActiveSfxDest();
    if (!target) return;
    this.tone(ctx, startTime, 'sine', 168, 122, 0.065, peakGain, 520, 240, target);
    this.noiseBurst(ctx, startTime, 'pink', 'bandpass', 780, 2.6, 0.022, peakGain * 0.45, undefined, undefined, target);
  }

  /** Wooden Hyoshigi festival/temple clapper block click */
  private synthHyoshigiClack(
    ctx: AudioContext,
    startTime: number,
    peakGain: number,
    dest?: AudioNode
  ): void {
    const target = dest ?? this.getActiveSfxDest();
    if (!target) return;
    this.noiseBurst(ctx, startTime, 'pink', 'bandpass', 1180, 5.2, 0.022, peakGain, undefined, undefined, target);
    this.noiseBurst(ctx, startTime, 'pink', 'bandpass', 2280, 6.0, 0.016, peakGain * 0.52, undefined, undefined, target);
  }

  /** Authentic bronze Temple Bonsho Bell with true Japanese inharmonic partials (1.0, 2.01, 2.76, 4.07) */
  private synthBonshoBell(
    ctx: AudioContext,
    startTime: number,
    baseFreq: number,
    duration: number,
    peakGain: number,
    dest?: AudioNode
  ): void {
    const target = dest ?? this.getActiveSfxDest();
    if (!target) return;

    const partials = [
      { ratio: 1.0, amp: 1.0, dur: 1.0 },
      { ratio: 2.01, amp: 0.44, dur: 0.72 },
      { ratio: 2.76, amp: 0.22, dur: 0.5 },
      { ratio: 4.07, amp: 0.1, dur: 0.3 },
    ];
    for (const p of partials) {
      this.fixedMode(ctx, startTime, baseFreq * p.ratio, duration * p.dur, peakGain * p.amp, target);
    }
    // Soft wooden swinging beam (shumoku) strike against bronze
    this.noiseBurst(
      ctx,
      startTime,
      'pink',
      'bandpass',
      Math.min(1200, baseFreq * 2.2),
      2.0,
      0.035,
      peakGain * 0.26,
      undefined,
      undefined,
      target
    );
  }

  /** Delicate metallic Japanese Furin wind-chime shimmer */
  private synthFurinChime(
    ctx: AudioContext,
    startTime: number,
    baseFreq: number,
    peakGain: number,
    dest?: AudioNode
  ): void {
    const target = dest ?? this.getActiveSfxDest();
    if (!target) return;
    this.fixedMode(ctx, startTime, baseFreq, 0.85, peakGain, target);
    this.fixedMode(ctx, startTime + 0.008, baseFreq * 1.505, 0.65, peakGain * 0.55, target);
    this.fixedMode(ctx, startTime + 0.015, baseFreq * 2.42, 0.42, peakGain * 0.28, target);
  }

  /** Deep Horagai mountain conch-shell horn (warm resonant 165/330/495 Hz harmonics lowpassed < 700 Hz) */
  private synthHoragaiHorn(
    ctx: AudioContext,
    startTime: number,
    baseFreq: number,
    duration: number,
    peakGain: number,
    dest?: AudioNode
  ): void {
    const target = dest ?? this.getActiveSfxDest();
    if (!target) return;
    const f1 = Math.max(120, Math.min(200, baseFreq));
    this.tone(ctx, startTime, 'sine', f1 * 0.96, f1, duration, peakGain * 0.85, 680, 560, target);
    this.tone(ctx, startTime + 0.015, 'sine', f1 * 1.98, f1 * 2.0, duration * 0.9, peakGain * 0.38, 680, 520, target);
    this.tone(ctx, startTime + 0.03, 'sine', f1 * 2.98, f1 * 3.0, duration * 0.78, peakGain * 0.18, 680, 480, target);
    this.noiseBurst(ctx, startTime, 'pink', 'bandpass', f1 * 2.2, 2.2, duration * 0.75, peakGain * 0.22, undefined, undefined, target);
  }

  /* ==================== CELESTIAL BRUSH TECHNIQUES ==================== */

  private synthBrushBloom(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Blossoming Karplus-Strong Koto Hirajoshi arpeggio + Temple Bonsho shimmer
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 520, 1.3, 0.22, 0.15 * g, 1450);
    const chord = [293.66, 392.0, 440.0, 587.33, 783.99];
    for (let i = 0; i < chord.length; i++) {
      this.playKotoPluck(ctx, t + 0.04 + i * 0.06, chord[i]!, 0.95, 0.2 * g);
    }
    this.synthBonshoBell(ctx, t + 0.08, 440.0, 1.05, 0.12 * g);
  }

  private synthBrushThunder(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Crisp natural thunder crack + deep rolling valley storm rumble
    this.noiseBurst(ctx, t, 'white', 'bandpass', 1850, 1.5, 0.028, 0.24 * g, 850);
    this.synthTaikoDrum(ctx, t + 0.025, 92, 28, 0.68, 0.4 * g);
    this.noiseBurst(ctx, t + 0.03, 'pink', 'lowpass', 180, 0.7, 0.78, 0.45 * g, 95);
    this.noiseBurst(ctx, t + 0.09, 'pink', 'bandpass', 360, 1.2, 0.45, 0.2 * g, 140);
  }

  private synthBrushGale(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Sweeping bamboo-forest wind gust + expressive Shakuhachi call
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 280, 1.2, 0.76, 0.32 * g, 240, 780);
    this.playShakuhachiNote(ctx, t + 0.05, 440.0, 0.56, 0.17 * g, undefined, false, true);
  }

  private synthBrushSunrise(g: number, dest?: AudioNode): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const target = dest ?? this.getActiveSfxDest() ?? undefined;
    // Luminous Amaterasu Hirajoshi koto arpeggio + warm ceremonial taiko swell + golden temple shimmer
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 480, 1.1, 0.28, 0.16 * g, 1850, undefined, target);
    this.synthTaikoDrum(ctx, t + 0.02, 104, 38, 0.65, 0.34 * g, target);
    const chord = [293.66, 392.0, 440.0, 587.33, 783.99, 880.0];
    for (let i = 0; i < chord.length; i++) {
      this.playKotoPluck(ctx, t + 0.04 + i * 0.055, chord[i]!, 1.05, 0.21 * g, target);
    }
    this.synthBonshoBell(ctx, t + 0.09, 587.33, 1.25, 0.16 * g, target);
  }

  private synthAmaterasuBlessing(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.synthBonshoBell(ctx, t, 392.0, 1.35, 0.22 * g);
    this.playKotoPluck(ctx, t + 0.08, 440.0, 0.8, 0.19 * g);
    this.playKotoPluck(ctx, t + 0.17, 587.33, 0.85, 0.19 * g);
    this.playKotoPluck(ctx, t + 0.26, 880.0, 0.95, 0.18 * g);
  }

  /* ==================== GATHERING & CONSTRUCTION FOLEY ==================== */

  private synthWoodChop(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;
    // Dry axe biting timber: crisp 26ms wood crack + short 125 Hz timber thud (no whistle!)
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 850 * jitter, 2.2, 0.026, 0.26 * g);
    this.fixedMode(ctx, t, 125 * jitter, 0.045, 0.24 * g);
  }

  private synthTreeFell(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Timber crack -> falling foliage swish -> heavy earthy trunk thud
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 620, 2.4, 0.09, 0.2 * g, 340);
    this.noiseBurst(ctx, t + 0.09, 'pink', 'bandpass', 1200, 1.2, 0.22, 0.14 * g, 420);
    this.synthTaikoDrum(ctx, t + 0.24, 88, 34, 0.34, 0.3 * g);
    this.noiseBurst(ctx, t + 0.24, 'pink', 'lowpass', 260, 0.85, 0.28, 0.22 * g, 110);
  }

  private synthMineHit(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.94 + Math.random() * 0.12;
    // Iron pickaxe on stone: 3 crisp fixed steel ring modes + gritty stone gravel crunch
    this.fixedMode(ctx, t, 2680 * pitch, 0.075, 0.08 * g);
    this.fixedMode(ctx, t, 3940 * pitch, 0.062, 0.055 * g);
    this.fixedMode(ctx, t, 5420 * pitch, 0.048, 0.035 * g);
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 480 * pitch, 1.4, 0.055, 0.2 * g);
    this.noiseBurst(ctx, t + 0.005, 'white', 'bandpass', 1450 * pitch, 1.8, 0.035, 0.1 * g);
  }

  private synthForageGather(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.94 + Math.random() * 0.12;
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 1150 * pitch, 1.6, 0.075, 0.14 * g, 820 * pitch);
  }

  private synthFarmGather(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.94 + Math.random() * 0.12;
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 980 * pitch, 1.5, 0.075, 0.14 * g, 720 * pitch);
  }

  private synthButcherGather(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.94 + Math.random() * 0.12;
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 880 * pitch, 1.6, 0.065, 0.13 * g);
    this.fixedMode(ctx, t, 130 * pitch, 0.042, 0.11 * g);
  }

  private synthBuildHammer(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.94 + Math.random() * 0.12;
    // Solid wooden mallet on timber beam (210 Hz hollow wood knock + 28ms wood tap)
    this.fixedMode(ctx, t, 210 * pitch, 0.048, 0.22 * g);
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 940 * pitch, 2.4, 0.028, 0.17 * g);
  }

  private synthResourceDropoff(g: number, detail?: string): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const kind = detail?.split(':')[0] ?? 'wood';
    if (kind === 'gold') {
      // Delicate Koban gold coin chime
      this.fixedMode(ctx, t, 1980, 0.11, 0.07 * g);
      this.fixedMode(ctx, t + 0.032, 2640, 0.14, 0.065 * g);
    } else if (kind === 'food') {
      // Soft Koto harvest harmonic
      this.playKotoPluck(ctx, t, 587.33, 0.28, 0.1 * g);
    } else if (kind === 'stone') {
      // Crisp stone set-down tap
      this.fixedMode(ctx, t, 490, 0.038, 0.1 * g);
      this.noiseBurst(ctx, t, 'pink', 'bandpass', 1100, 2.8, 0.022, 0.075 * g);
    } else {
      // Pleasant wooden Mokugyo temple-block tap
      this.fixedMode(ctx, t, 310, 0.055, 0.12 * g);
      this.noiseBurst(ctx, t, 'pink', 'bandpass', 960, 3.6, 0.02, 0.08 * g);
    }
  }

  /* ==================== GROUNDED COMBAT FOLEY ==================== */

  private synthArrowFired(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.94 + Math.random() * 0.12;
    // Taut Yumi bowstring twang + airy feathered arrow whoosh
    this.playShamisenPluck(ctx, t, 146.83 * pitch, 0.085, 0.14 * g);
    this.noiseBurst(ctx, t + 0.006, 'pink', 'bandpass', 1600 * pitch, 1.8, 0.07, 0.15 * g, 900 * pitch);
  }

  private synthFireArrowFired(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.94 + Math.random() * 0.12;
    this.playShamisenPluck(ctx, t, 146.83 * pitch, 0.085, 0.14 * g);
    this.noiseBurst(ctx, t + 0.006, 'pink', 'bandpass', 1600 * pitch, 1.8, 0.07, 0.12 * g, 900 * pitch);
    this.noiseBurst(ctx, t + 0.012, 'pink', 'bandpass', 640 * pitch, 1.3, 0.1, 0.2 * g, 320 * pitch);
  }

  private synthShurikenFired(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.94 + Math.random() * 0.12;
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 2500 * pitch, 2.6, 0.05, 0.13 * g, 1450 * pitch);
  }

  private synthMusketFired(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.94 + Math.random() * 0.12;
    // Matchlock Tanegashima blackpowder crack + rolling gunpowder boom
    this.noiseBurst(ctx, t, 'white', 'bandpass', 2250 * pitch, 1.1, 0.016, 0.26 * g, 950);
    this.noiseBurst(ctx, t, 'pink', 'lowpass', 650 * pitch, 0.85, 0.22, 0.34 * g, 110);
    this.tone(ctx, t, 'sine', 135 * pitch, 48 * pitch, 0.1, 0.22 * g);
  }

  private synthOzutsuFired(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Siege cannon / Ozutsu blast: deep 55 Hz O-daiko sub-punch + rolling valley thunder boom
    this.synthTaikoDrum(ctx, t, 68, 32, 0.45, 0.45 * g);
    this.noiseBurst(ctx, t, 'white', 'bandpass', 1200, 1.1, 0.022, 0.2 * g, 400);
    this.noiseBurst(ctx, t, 'pink', 'lowpass', 280, 0.75, 0.46, 0.42 * g, 90);
  }

  private synthKatanaHit(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const p = 0.94 + Math.random() * 0.12;
    // Steel blade slash + solid combat impact thud
    this.noiseBurst(ctx, t, 'pink', 'highpass', 1900 * p, 1.2, 0.042, 0.16 * g);
    this.tone(ctx, t, 'sine', 125 * p, 56 * p, 0.055, 0.2 * g);
  }

  private synthIaidoCrit(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Sharp steel draw sing + real forged steel harmonic ring + heavy Taiko chest slam
    this.noiseBurst(ctx, t, 'white', 'bandpass', 2500, 3.8, 0.095, 0.21 * g, 4200);
    this.fixedMode(ctx, t + 0.008, 2100, 0.16, 0.08 * g);
    this.fixedMode(ctx, t + 0.008, 3380, 0.13, 0.055 * g);
    this.synthTaikoDrum(ctx, t + 0.015, 112, 46, 0.24, 0.35 * g);
  }

  private synthChargeImpact(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.synthTaikoDrum(ctx, t, 122, 38, 0.32, 0.38 * g);
    this.noiseBurst(ctx, t, 'pink', 'lowpass', 220, 0.85, 0.24, 0.32 * g, 110);
  }

  private synthParryClash(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const p = 0.96 + Math.random() * 0.08;
    // Real forged katana steel blade clash (inharmonic fixed steel modes, zero laser sweep)
    this.fixedMode(ctx, t, 2100 * p, 0.18, 0.11 * g);
    this.fixedMode(ctx, t, 3380 * p, 0.15, 0.075 * g);
    this.fixedMode(ctx, t, 4920 * p, 0.11, 0.045 * g);
    this.noiseBurst(ctx, t, 'white', 'bandpass', 2800 * p, 2.5, 0.02, 0.11 * g);
  }

  private synthSmokeDash(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Crisp bamboo-wood snap + soft cloth/smoke poof
    this.noiseBurst(ctx, t, 'pink', 'lowpass', 880, 0.9, 0.13, 0.22 * g, 280);
    this.synthHyoshigiClack(ctx, t, 0.16 * g);
  }

  private synthWarCry(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Resounding double Taiko war drums + deep Horagai mountain conch horn
    this.synthTaikoDrum(ctx, t, 118, 44, 0.22, 0.32 * g);
    this.synthTaikoDrum(ctx, t + 0.13, 126, 42, 0.32, 0.36 * g);
    this.synthHoragaiHorn(ctx, t + 0.04, 165.0, 0.48, 0.18 * g);
  }

  private synthHealPulse(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Temple Bonsho chime + soft Karplus-Strong Koto Hirajoshi triad
    this.synthBonshoBell(ctx, t, 440.0, 0.78, 0.11 * g);
    const triad = [293.66, 440.0, 587.33];
    for (let i = 0; i < triad.length; i++) {
      this.playKotoPluck(ctx, t + 0.04 + i * 0.055, triad[i]!, 0.62, 0.15 * g);
    }
  }

  private synthProjectileHit(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.fixedMode(ctx, t, 115, 0.055, 0.17 * g);
    this.noiseBurst(ctx, t, 'pink', 'lowpass', 480, 0.9, 0.055, 0.14 * g, 180);
  }

  private synthBoulderHit(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.synthTaikoDrum(ctx, t, 84, 30, 0.42, 0.42 * g);
    this.noiseBurst(ctx, t, 'pink', 'lowpass', 280, 0.8, 0.42, 0.38 * g, 95);
    this.noiseBurst(ctx, t + 0.03, 'pink', 'bandpass', 420, 1.2, 0.22, 0.18 * g, 150);
  }

  /* ==================== CLAN, CEREMONIAL & YOKAI/HERO CUES ==================== */

  private synthBuildingComplete(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Deep Kyoto Temple Bonsho bell + warm ascending Koto Hirajoshi flourish
    this.synthBonshoBell(ctx, t, 293.66, 1.3, 0.24 * g);
    this.playKotoPluck(ctx, t + 0.08, 440.0, 0.65, 0.19 * g);
    this.playKotoPluck(ctx, t + 0.18, 587.33, 0.78, 0.2 * g);
  }

  private synthBuildingDestroyed(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.synthTaikoDrum(ctx, t, 86, 28, 0.72, 0.38 * g);
    this.noiseBurst(ctx, t, 'pink', 'lowpass', 280, 0.75, 0.78, 0.36 * g, 90);
    this.noiseBurst(ctx, t + 0.1, 'pink', 'bandpass', 620, 1.6, 0.35, 0.18 * g, 240);
  }

  private synthUnitTrained(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Crisp warm two-note Hirajoshi Koto cue
    this.playKotoPluck(ctx, t, 392.0, 0.42, 0.18 * g);
    this.playKotoPluck(ctx, t + 0.09, 587.33, 0.55, 0.2 * g);
  }

  private synthUnitDied(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.fixedMode(ctx, t, 108, 0.14, 0.16 * g);
    this.noiseBurst(ctx, t, 'pink', 'lowpass', 360, 0.9, 0.14, 0.13 * g, 140);
  }

  private synthAgeUpFanfare(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Ceremonial Taiko cadence + ascending Karplus-Strong Koto Hirajoshi + Temple Bonsho + Shakuhachi
    const notes = [
      { freq: 293.66, offset: 0.0, dur: 0.55 },
      { freq: 311.13, offset: 0.12, dur: 0.55 },
      { freq: 392.0, offset: 0.24, dur: 0.58 },
      { freq: 440.0, offset: 0.36, dur: 0.62 },
      { freq: 466.16, offset: 0.48, dur: 0.66 },
      { freq: 587.33, offset: 0.64, dur: 1.2 },
    ];
    this.synthTaikoDrum(ctx, t, 118, 46, 0.32, 0.26 * g);
    this.synthTaikoDrum(ctx, t + 0.32, 126, 48, 0.32, 0.28 * g);
    this.synthTaikoDrum(ctx, t + 0.62, 106, 36, 0.62, 0.36 * g);

    for (const n of notes) {
      this.playKotoPluck(ctx, t + n.offset, n.freq, n.dur, 0.22 * g);
    }
    this.synthBonshoBell(ctx, t + 0.64, 293.66, 1.65, 0.26 * g);
    this.playShakuhachiNote(ctx, t + 0.66, 587.33, 0.95, 0.14 * g, undefined, true, true);
  }

  private synthTechResearched(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.synthBonshoBell(ctx, t, 392.0, 0.95, 0.15 * g);
    this.playKotoPluck(ctx, t + 0.04, 440.0, 0.5, 0.18 * g);
    this.playKotoPluck(ctx, t + 0.12, 587.33, 0.55, 0.19 * g);
    this.playKotoPluck(ctx, t + 0.2, 783.99, 0.62, 0.19 * g);
    this.playKotoPluck(ctx, t + 0.28, 880.0, 0.72, 0.2 * g);
  }

  private synthTaikoWarning(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Urgent O-daiko war cadence + Horagai conch horn warning
    this.synthTaikoDrum(ctx, t, 118, 42, 0.34, 0.36 * g);
    this.synthTaikoDrum(ctx, t + 0.22, 124, 44, 0.34, 0.34 * g);
    this.synthTaikoDrum(ctx, t + 0.44, 110, 36, 0.5, 0.4 * g);
    this.synthHoragaiHorn(ctx, t + 0.08, 155.0, 0.55, 0.17 * g);
    this.synthHoragaiHorn(ctx, t + 0.5, 185.0, 0.6, 0.17 * g);
  }

  private synthTownGuardBell(g: number, dest?: AudioNode): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const target = dest ?? this.getActiveSfxDest() ?? undefined;
    // Triple resonant bronze Bonsho alarm bell + Horagai town-guard rally horn
    this.synthBonshoBell(ctx, t, 311.13, 1.35, 0.28 * g, target);
    this.synthBonshoBell(ctx, t + 0.28, 311.13, 1.35, 0.26 * g, target);
    this.synthBonshoBell(ctx, t + 0.56, 392.0, 1.65, 0.3 * g, target);
    this.synthHoragaiHorn(ctx, t + 0.12, 165.0, 0.72, 0.2 * g, target);
  }

  private synthTreasureClaimed(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Shimmering Hirajoshi Koto cascade + Koban gold coin sparkle + Bonsho chime
    const notes = [392.0, 440.0, 587.33, 783.99];
    for (let i = 0; i < notes.length; i++) {
      this.playKotoPluck(ctx, t + i * 0.055, notes[i]!, 0.72, 0.19 * g);
    }
    this.fixedMode(ctx, t + 0.14, 1980, 0.16, 0.075 * g);
    this.fixedMode(ctx, t + 0.21, 2640, 0.22, 0.075 * g);
    this.synthBonshoBell(ctx, t + 0.08, 587.33, 1.05, 0.13 * g);
  }

  private synthKarmaShift(g: number, detail?: string): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const isDark =
      Boolean(detail?.startsWith('oni_')) ||
      Boolean(detail?.startsWith('kitsune_down')) ||
      Boolean(detail?.startsWith('prayer_blocked'));

    if (isDark) {
      // Ominous Oni bronze bell + low Taiko rumble + eerie In-sen Shamisen bend
      this.synthBonshoBell(ctx, t, 155.56, 1.35, 0.24 * g);
      this.synthTaikoDrum(ctx, t, 88, 34, 0.42, 0.28 * g);
      this.playShamisenPluck(ctx, t + 0.06, 207.65, 0.55, 0.17 * g);
    } else {
      // Luminous Kitsune blessing: soaring Koto + delicate Furin wind-chimes
      this.playKotoPluck(ctx, t, 440.0, 0.65, 0.18 * g);
      this.playKotoPluck(ctx, t + 0.07, 587.33, 0.75, 0.19 * g);
      this.playKotoPluck(ctx, t + 0.15, 880.0, 0.9, 0.18 * g);
      this.synthFurinChime(ctx, t + 0.18, 1760, 0.09 * g);
    }
  }

  private synthYokaiOniSlam(g: number, isQuake: boolean): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.synthTaikoDrum(
      ctx,
      t,
      isQuake ? 94 : 118,
      isQuake ? 28 : 38,
      isQuake ? 0.58 : 0.34,
      (isQuake ? 0.46 : 0.34) * g
    );
    this.noiseBurst(
      ctx,
      t,
      'pink',
      'lowpass',
      isQuake ? 240 : 320,
      0.9,
      isQuake ? 0.44 : 0.24,
      0.32 * g,
      110
    );
  }

  private synthYokaiTenguGale(g: number, isCyclone: boolean): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.noiseBurst(
      ctx,
      t,
      'pink',
      'bandpass',
      240,
      1.3,
      isCyclone ? 0.48 : 0.28,
      0.26 * g,
      200,
      isCyclone ? 680 : 540
    );
    this.playShakuhachiNote(
      ctx,
      t + 0.02,
      isCyclone ? 392.0 : 440.0,
      0.32,
      0.13 * g,
      undefined,
      false,
      true
    );
  }

  private synthYokaiKitsuneFire(g: number, isCurse: boolean): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 220, 1.3, isCurse ? 0.4 : 0.28, 0.26 * g, 180, 580);
    this.playKotoPluck(ctx, t + 0.02, isCurse ? 466.16 : 587.33, 0.45, 0.17 * g);
  }

  private synthYokaiKappaBite(g: number, isGrab: boolean): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.noiseBurst(
      ctx,
      t,
      'pink',
      'bandpass',
      isGrab ? 680 : 760,
      1.4,
      isGrab ? 0.24 : 0.14,
      (isGrab ? 0.28 : 0.2) * g,
      240
    );
    this.synthTsuzumiTap(ctx, t + 0.015, (isGrab ? 0.22 : 0.16) * g);
  }

  private synthDragonFlight(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 220, 1.2, 0.56, 0.3 * g, 180, 560);
    this.synthTaikoDrum(ctx, t + 0.03, 96, 34, 0.4, 0.32 * g);
  }

  private synthDragonFireball(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 220, 1.2, 0.38, 0.3 * g, 180, 580);
    this.synthTaikoDrum(ctx, t, 104, 40, 0.24, 0.24 * g);
  }

  private synthDragonSplit(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.synthTaikoDrum(ctx, t, 100, 32, 0.56, 0.38 * g);
    this.synthBonshoBell(ctx, t + 0.03, 220.0, 1.25, 0.22 * g);
    this.noiseBurst(ctx, t + 0.02, 'pink', 'bandpass', 220, 1.2, 0.48, 0.26 * g, 180, 580);
  }

  private synthTerracottaEyeIgnite(gainLevel: number): void {
    if (!this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const step = this.terracottaEyeStep++ % HIRAJOSHI_HIGH.length;
    const freq = HIRAJOSHI_HIGH[step] ?? 440.0;
    this.playKotoPluck(ctx, t, freq, 0.38, 0.14 * gainLevel);
  }

  private synthSolarBeam(gainLevel: number): void {
    if (!this.ctx || !this.sfxBus) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    this.synthBonshoBell(ctx, t, 196.0, 0.95, 0.18 * gainLevel);
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 220, 1.2, 0.42, 0.24 * gainLevel, 180, 580);
    this.synthTaikoDrum(ctx, t, 112, 38, 0.36, 0.24 * gainLevel);
  }

  /* ==================== KAIDAN DEMON ACOUSTICS ==================== */

  private synthDemonPossess(g: number, isEmerge: boolean): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Haunting Kaidan ghost-story acoustics: low Shakuhachi breath + Hyoshigi clack + O-daiko heartbeat
    this.playShakuhachiNote(
      ctx,
      t + 0.02,
      isEmerge ? 311.13 : 233.08,
      0.52,
      0.16 * g,
      undefined,
      false,
      true
    );
    this.synthHyoshigiClack(ctx, t, 0.16 * g);
    this.synthHyoshigiClack(ctx, t + 0.11, 0.12 * g);
    this.synthTaikoDrum(ctx, t, 88, 42, 0.36, 0.28 * g);
  }

  private synthJorogumoSilkSnap(g: number, isMorph: boolean): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Taut Shamisen bachi snap + crisp bamboo-wood impale + muted drum thump
    this.playShamisenPluck(ctx, t, isMorph ? 311.13 : 466.16, 0.32, 0.22 * g);
    this.synthHyoshigiClack(ctx, t, 0.18 * g);
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 920, 1.6, 0.11, 0.2 * g, 420);
    this.synthTsuzumiTap(ctx, t + 0.01, 0.18 * g);
  }

  private synthJorogumoEat(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Muffled wooden mokugyo knock + deep O-daiko visceral thud
    this.noiseBurst(ctx, t, 'pink', 'lowpass', 360, 1.0, 0.24, 0.28 * g, 140);
    this.synthTaikoDrum(ctx, t, 108, 44, 0.24, 0.26 * g);
    this.fixedMode(ctx, t + 0.12, 165, 0.07, 0.14 * g);
  }

  private synthOndekoDance(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Ondeko devil-festival drum beat + crisp Hyoshigi clack + eerie Shakuhachi call
    this.synthTaikoDrum(ctx, t, 120, 48, 0.22, 0.24 * g);
    this.synthHyoshigiClack(ctx, t + 0.06, 0.16 * g);
    this.playShakuhachiNote(ctx, t + 0.02, 392.0, 0.34, 0.13 * g, undefined, false, true);
  }

  private synthOndekoSpin(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Driving festival Taiko double-beat + swirling wind brush
    this.synthTaikoDrum(ctx, t, 126, 48, 0.24, 0.28 * g);
    this.synthTaikoDrum(ctx, t + 0.11, 134, 52, 0.2, 0.22 * g);
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 420, 1.2, 0.24, 0.17 * g, 240);
  }

  private synthSuuibaLeap(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 320, 1.3, 0.34, 0.28 * g, 210, 620);
    this.synthTaikoDrum(ctx, t, 114, 40, 0.3, 0.32 * g);
    this.playShamisenPluck(ctx, t + 0.02, 220.0, 0.28, 0.18 * g);
  }

  private synthSuuibaBloodNova(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.synthTaikoDrum(ctx, t, 92, 34, 0.38, 0.35 * g);
    this.synthBonshoBell(ctx, t + 0.02, 146.83, 0.9, 0.2 * g);
    this.noiseBurst(ctx, t, 'pink', 'lowpass', 520, 1.1, 0.2, 0.24 * g, 180);
    this.playShamisenPluck(ctx, t + 0.02, 155.56, 0.45, 0.2 * g);
  }

  /* ==================== 3-TIER ADAPTIVE JAPANESE SOUNDTRACK (25ms / 120ms LOOKAHEAD) ==================== */

  private startAmbientLoop(): void {
    if (!this.ctx || !this.musicBus || !this.pinkNoiseBuffer || this.ambientRunning) return;
    try {
      const ctx = this.ctx;

      // Whisper-soft mountain valley breeze (pink noise, lowpass 320 Hz modulated gently)
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = this.pinkNoiseBuffer;
      windSrc.loop = true;

      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 320;
      windFilter.Q.value = 0.7;

      const windLfo = ctx.createOscillator();
      windLfo.type = 'sine';
      windLfo.frequency.value = 0.055;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 85;
      windLfo.connect(lfoGain);
      lfoGain.connect(windFilter.frequency);

      const windGain = ctx.createGain();
      windGain.gain.value = 0.038;

      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(this.musicBus);

      windSrc.start();
      windLfo.start();

      this.ambientNodes.push(windSrc, windLfo, lfoGain, windFilter, windGain);
      this.ambientRunning = true;
      this.musicBarIndex = 0;
      this.musicStepIndex = 0;
      this.lastSchedulerPerfMs = performance.now();
      this.nextStepTime = ctx.currentTime + 0.12;

      if (this.ambientTimerId !== null) {
        window.clearInterval(this.ambientTimerId);
      }
      this.ambientTimerId = window.setInterval(() => {
        this.tickMusicScheduler();
      }, SCHEDULER_INTERVAL_MS);
    } catch {
      // ignore
    }
  }

  private updateMusicTier(): void {
    const v = this.combatIntensity;
    if (this.musicTier === 'peace') {
      if (v >= 0.68) {
        this.musicTier = 'war';
      } else if (v >= 0.28) {
        this.musicTier = 'skirmish';
      }
    } else if (this.musicTier === 'skirmish') {
      if (v >= 0.65) {
        this.musicTier = 'war';
      } else if (v <= 0.14) {
        this.musicTier = 'peace';
      }
    } else {
      // war
      if (v <= 0.14) {
        this.musicTier = 'peace';
      } else if (v <= 0.42) {
        this.musicTier = 'skirmish';
      }
    }
  }

  private getMusicStepDurationSec(): number {
    // 8 eighth-note steps per bar
    const bpm = this.musicTier === 'war' ? 124 : this.musicTier === 'skirmish' ? 96 : 68;
    return 60 / bpm / 2;
  }

  private tickMusicScheduler(): void {
    if (!this.ambientRunning || !this.ctx) return;

    const nowMs = performance.now();
    const dt = Math.max(0, Math.min(0.25, (nowMs - this.lastSchedulerPerfMs) / 1000));
    this.lastSchedulerPerfMs = nowMs;

    if (this.combatIntensity > 0) {
      this.combatIntensity *= Math.exp(-dt / COMBAT_INTENSITY_TAU_SEC);
      if (this.combatIntensity < 0.002) this.combatIntensity = 0;
      this.updateMusicTier();
    }

    const ctx = this.ctx;
    if (ctx.state !== 'running') return;

    // Resync cleanly after tab sleep so we never schedule a backlog burst
    if (this.nextStepTime < ctx.currentTime - 0.5) {
      this.nextStepTime = ctx.currentTime + 0.06;
    }

    while (this.nextStepTime < ctx.currentTime + LOOKAHEAD_SEC) {
      if (this.ambientEnabled && !this.muted && this.musicVolume > 0.005) {
        this.scheduleMusicStep(this.musicBarIndex, this.musicStepIndex, this.nextStepTime);
      }
      this.nextStepTime += this.getMusicStepDurationSec();
      this.musicStepIndex++;
      if (this.musicStepIndex >= 8) {
        this.musicStepIndex = 0;
        this.musicBarIndex++;
      }
    }
  }

  private scheduleMusicStep(bar: number, step: number, t: number): void {
    if (!this.ctx || !this.musicBus) return;
    const ctx = this.ctx;
    const bus = this.musicBus;

    if (this.musicTier === 'peace') {
      this.schedulePeaceStep(ctx, bus, bar, step, t);
    } else if (this.musicTier === 'skirmish') {
      this.scheduleSkirmishStep(ctx, bus, bar, step, t);
    } else {
      this.scheduleWarStep(ctx, bus, bar, step, t);
    }
  }

  /**
   * Tier 1 — Peace (~68 BPM):
   * Sparse Koto Hirajoshi phrases + expressive Shakuhachi with Ma rests + delicate Furin wind-chimes.
   */
  private schedulePeaceStep(
    ctx: AudioContext,
    bus: AudioNode,
    bar: number,
    step: number,
    t: number
  ): void {
    // Preserve Ma breathing space: every 4th bar rests after beat 2
    const restBar = bar % 4 === 3;
    const pattern =
      PEACEFUL_KOTO_PROGRESSION[bar % PEACEFUL_KOTO_PROGRESSION.length] ??
      PEACEFUL_KOTO_PROGRESSION[0]!;
    const kotoSteps = [0, 1, 2, 4, 5, 6];
    const kotoIdx = kotoSteps.indexOf(step);
    if (kotoIdx >= 0 && (!restBar || step < 3)) {
      const freq = pattern[kotoIdx % pattern.length];
      if (freq) {
        const rubato = (Math.random() - 0.5) * 0.018;
        const vel = kotoIdx === 0 ? 0.34 : kotoIdx === pattern.length - 1 ? 0.28 : 0.23;
        this.playKotoPluck(ctx, Math.max(ctx.currentTime, t + rubato), freq, 1.75, vel, bus);
      }
    }

    // Lyrical Shakuhachi phrase every 2nd bar (with generous Ma space)
    if (bar % 2 === 1 && step === 0) {
      const phraseIdx = Math.floor(bar / 2) % SHAKUHACHI_PHRASES.length;
      const phrase = SHAKUHACHI_PHRASES[phraseIdx];
      const beatScale = 60 / 68;
      if (phrase) {
        for (let i = 0; i < phrase.length; i++) {
          const note = phrase[i]!;
          this.playShakuhachiNote(
            ctx,
            t + note.beatOffset * beatScale,
            note.freq,
            note.dur * beatScale,
            0.22,
            bus,
            true,
            true
          );
        }
      }
    }

    // Delicate metallic Furin wind-chimes
    if (bar % 3 === 2 && step === 6) {
      this.synthFurinChime(ctx, t + 0.03, 1760, 0.06, bus);
    } else if (bar % 4 === 1 && step === 4) {
      this.synthFurinChime(ctx, t + 0.05, 2349.32, 0.05, bus);
    }

    // Distant Kyoto Bonsho temple bell or garden Shishi-odoshi bamboo clack
    if (bar % 6 === 0 && step === 0) {
      this.synthBonshoBell(ctx, t + 0.04, 146.83, 2.4, 0.19, bus);
    } else if (bar % 7 === 4 && step === 5) {
      this.synthShishiOdoshi(t + 0.04);
    }
  }

  /**
   * Tier 2 — Skirmish (~96 BPM):
   * Taut Shamisen ostinato pulse + Kotsuzumi hand-drum syncopation + grounded Taiko pulse.
   */
  private scheduleSkirmishStep(
    ctx: AudioContext,
    bus: AudioNode,
    bar: number,
    step: number,
    t: number
  ): void {
    const riff =
      SKIRMISH_SHAMISEN_PATTERNS[bar % SKIRMISH_SHAMISEN_PATTERNS.length] ??
      SKIRMISH_SHAMISEN_PATTERNS[0]!;
    const freq = riff[step];
    if (freq && freq > 0) {
      const vel = step === 0 || step === 4 ? 0.32 : 0.23;
      this.playShamisenPluck(ctx, t, freq, 0.48, vel, bus);
    }

    // Grounded Taiko pulse on beats 1 & 3
    if (step === 0) {
      this.synthTaikoDrum(ctx, t, 108, 42, 0.24, 0.34, bus);
    } else if (step === 4) {
      this.synthTaikoDrum(ctx, t, 114, 44, 0.22, 0.3, bus);
    }

    // Syncopated Kotsuzumi hourglass hand-drum & light Hyoshigi rim accents
    if (step === 1 || step === 3 || step === 5 || step === 6) {
      this.synthTsuzumiTap(ctx, t, step === 3 || step === 6 ? 0.2 : 0.15, bus);
    }
    if (step === 7) {
      this.synthHyoshigiClack(ctx, t, 0.13, bus);
    }

    // Tense Shakuhachi breath motif every 3rd bar
    if (bar % 3 === 1 && step === 2) {
      this.playShakuhachiNote(ctx, t, 392.0, 0.65, 0.18, bus, true, true);
    }
  }

  /**
   * Tier 3 — War (~124 BPM):
   * Driving O-daiko war-drums + rim Hyoshigi clacks + fierce Shamisen In-sen riffs + Horagai conch calls.
   */
  private scheduleWarStep(
    ctx: AudioContext,
    bus: AudioNode,
    bar: number,
    step: number,
    t: number
  ): void {
    // 1) Driving O-daiko war-drum groove
    if (step === 0) {
      this.synthTaikoDrum(ctx, t, 105, 38, 0.26, 0.48, bus);
    } else if (step === 2) {
      this.synthTaikoDrum(ctx, t, 120, 46, 0.22, 0.28, bus);
    } else if (step === 3) {
      this.synthTaikoDrum(ctx, t, 108, 40, 0.24, 0.36, bus);
    } else if (step === 4) {
      this.synthTaikoDrum(ctx, t, 102, 36, 0.26, 0.44, bus);
    } else if (step === 6) {
      this.synthTaikoDrum(ctx, t, 118, 44, 0.24, 0.34, bus);
    } else if (step === 7) {
      this.synthTaikoDrum(ctx, t, 128, 50, 0.2, 0.26, bus);
    }

    // 2) Crisp rim Hyoshigi war clacks on off-beats
    if (step === 1 || step === 5 || (bar % 2 === 1 && step === 7)) {
      this.synthHyoshigiClack(ctx, t, step === 5 ? 0.18 : 0.16, bus);
    }

    // 3) Fierce Shamisen In-sen ostinato riff
    const riff =
      BATTLE_SHAMISEN_PATTERNS[bar % BATTLE_SHAMISEN_PATTERNS.length] ??
      BATTLE_SHAMISEN_PATTERNS[0]!;
    const freq = riff[step];
    if (freq && freq > 0) {
      const vel = step === 0 || step === 4 ? 0.36 : 0.26;
      this.playShamisenPluck(ctx, t, freq, 0.44, vel, bus);
    }

    // 4) Dramatic Shakuhachi war call or Horagai conch horn
    if (bar % 3 === 1 && step === 0) {
      this.playShakuhachiNote(ctx, t + 0.04, 440.0, 0.72, 0.22, bus, true, true);
      this.playShakuhachiNote(ctx, t + 0.85, 311.13, 0.82, 0.2, bus, true, true);
    } else if (bar % 4 === 2 && step === 1) {
      this.synthHoragaiHorn(ctx, t, 165.0, 0.92, 0.19, bus);
    }
  }

  /** Soft distant bamboo Shishi-odoshi hollow wood clack */
  private synthShishiOdoshi(startTime?: number): void {
    if (!this.ctx || !this.musicBus) return;
    const ctx = this.ctx;
    const t = startTime ?? ctx.currentTime;
    const bus = this.musicBus;
    // Primary hollow bamboo knock on garden stone
    this.fixedMode(ctx, t, 285, 0.048, 0.22, bus);
    this.fixedMode(ctx, t, 570, 0.025, 0.08, bus);
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 820, 2.6, 0.02, 0.12, undefined, undefined, bus);
    // Gentle softer rebound tap
    this.fixedMode(ctx, t + 0.14, 265, 0.04, 0.12, bus);
  }
}
