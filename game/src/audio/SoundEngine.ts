import type { BrushPowerId, SimEvent, TeamId } from '../data/types';

type SoundKey =
  | 'wood_chop'
  | 'mine_hit'
  | 'forage_gather'
  | 'farm_gather'
  | 'butcher_gather'
  | 'build_hammer'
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
  | 'brush_bloom'
  | 'brush_thunder'
  | 'brush_gale'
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
  | 'error';

const COOLDOWN_MS: Record<SoundKey, number> = {
  wood_chop: 260,
  mine_hit: 280,
  forage_gather: 320,
  farm_gather: 320,
  butcher_gather: 300,
  build_hammer: 240,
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
  brush_bloom: 420,
  brush_thunder: 460,
  brush_gale: 420,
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
  error: 200,
};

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

const BATTLE_SHAMISEN_PATTERNS: ReadonlyArray<ReadonlyArray<number>> = [
  [146.83, 146.83, 155.56, 196.0, 220.0, 196.0, 155.56, 146.83],
  [196.0, 220.0, 233.08, 220.0, 196.0, 155.56, 146.83, 220.0],
  [146.83, 220.0, 293.66, 220.0, 155.56, 196.0, 220.0, 146.83],
];

const MAX_AUDIBLE_DISTANCE = 72;
const DEFAULT_VOLUME = 0.55;
const MUSIC_LEVEL = 0.28;
const COMBAT_MUSIC_WINDOW_MS = 9000;
const CORE_PREWARM_FREQS = [146.83, 293.66, 440.0] as const;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterSoftener: BiquadFilterNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbReturn: GainNode | null = null;
  private sfxReverbSend: GainNode | null = null;
  private musicReverbSend: GainNode | null = null;

  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private kotoBuffers = new Map<number, AudioBuffer>();
  private shamisenBuffers = new Map<number, AudioBuffer>();
  private synthWorker: Worker | null = null;
  private synthWorkerUrl: string | null = null;
  private chunkSynthTimerId: number | null = null;

  private muted = false;
  private volume = DEFAULT_VOLUME;
  private ambientEnabled = true;
  private ambientRunning = false;
  private ambientNodes: AudioNode[] = [];
  private ambientTimerId: number | null = null;
  private localTeam: TeamId = 0;

  private lastPlayedAt = new Map<SoundKey, number>();
  private terracottaEyeStep = 0;
  private selectToggle = 0;
  private musicBarIndex = 0;
  private lastCombatTime = 0;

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
        masterGain.gain.value = this.muted ? 0 : this.volume;

        const sfxGain = ctx.createGain();
        sfxGain.gain.value = 0.86;

        const ambientGain = ctx.createGain();
        ambientGain.gain.value = this.ambientEnabled ? MUSIC_LEVEL : 0;

        // Stereo Kyoto Temple & Mountain Valley Convolution Reverb (populated asynchronously by Worker)
        const reverbNode = ctx.createConvolver();

        const reverbReturn = ctx.createGain();
        reverbReturn.gain.value = 0.92;

        const sfxReverbSend = ctx.createGain();
        sfxReverbSend.gain.value = 0.16;

        const musicReverbSend = ctx.createGain();
        musicReverbSend.gain.value = 0.34;

        // Routing: Dry + Reverb Send -> Softener -> Compressor -> Master
        sfxGain.connect(masterSoftener);
        sfxGain.connect(sfxReverbSend);
        sfxReverbSend.connect(reverbNode);

        ambientGain.connect(masterSoftener);
        ambientGain.connect(musicReverbSend);
        musicReverbSend.connect(reverbNode);

        reverbNode.connect(reverbReturn);
        reverbReturn.connect(masterSoftener);

        masterSoftener.connect(compressor);
        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);

        this.ctx = ctx;
        this.masterSoftener = masterSoftener;
        this.masterGain = masterGain;
        this.sfxGain = sfxGain;
        this.ambientGain = ambientGain;
        this.reverbNode = reverbNode;
        this.reverbReturn = reverbReturn;
        this.sfxReverbSend = sfxReverbSend;
        this.musicReverbSend = musicReverbSend;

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

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterGain();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, Number.isFinite(v) ? v : DEFAULT_VOLUME));
    this.applyMasterGain();
  }

  public getVolume(): number {
    return this.volume;
  }

  public setAmbientEnabled(enabled: boolean): void {
    this.ambientEnabled = enabled;
    try {
      if (this.ctx && this.ambientGain) {
        this.ambientGain.gain.setTargetAtTime(
          enabled ? MUSIC_LEVEL : 0,
          this.ctx.currentTime,
          0.3
        );
      }
      if (enabled && this.ctx && !this.ambientRunning) {
        this.startAmbientLoop();
      }
    } catch {
      // ignore
    }
  }

  public isAmbientEnabled(): boolean {
    return this.ambientEnabled;
  }

  public playUiClick(): void {
    if (!this.canPlay('ui_click', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Crisp natural hardwood Hyoshigi clack (zero electronic pitch-glide beep)
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 1150, 5.5, 0.022, 0.19);
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 2200, 6.0, 0.016, 0.1);
    this.fixedMode(ctx, t, 340, 0.02, 0.09);
  }

  public playSelectUnit(isMilitary: boolean): void {
    if (!this.canPlay('select_unit', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.selectToggle = (this.selectToggle + 1) % 2;
    if (isMilitary) {
      // Taut Shamisen pluck + gentle muted Tsuzumi hand-drum tap
      const note = this.selectToggle === 0 ? 146.83 : 220.0;
      this.playShamisenPluck(ctx, t, note, 0.36, 0.22);
      this.synthTsuzumiTap(ctx, t, 0.14);
    } else {
      // Warm real Karplus-Strong Koto silk-string note
      const note = this.selectToggle === 0 ? 293.66 : 440.0;
      this.playKotoPluck(ctx, t, note, 0.42, 0.22);
    }
  }

  public playMoveOrder(): void {
    if (!this.canPlay('move_order', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Crisp wooden Tsuzumi palm tap + soft grass/silk rustle
    this.synthTsuzumiTap(ctx, t, 0.18);
    this.noiseBurst(ctx, t + 0.006, 'pink', 'bandpass', 1100, 1.5, 0.055, 0.09, 740);
  }

  public playAttackOrder(): void {
    if (!this.canPlay('attack_order', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Confident double Taiko war-drum strike + sharp steel katana unsheathe scrape
    this.synthTaikoDrum(ctx, t, 112, 54, 0.16, 0.24);
    this.synthTaikoDrum(ctx, t + 0.095, 104, 48, 0.19, 0.21);
    this.noiseBurst(ctx, t + 0.015, 'white', 'bandpass', 2400, 4.5, 0.085, 0.095, 4200);
  }

  public playBrushSelect(): void {
    if (!this.canPlay('brush_select', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Gentle sumi-ink brush stroke on washi paper + warm Koto D5 harmonic
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 640, 1.4, 0.13, 0.13, 1550);
    this.playKotoPluck(ctx, t + 0.025, 587.33, 0.55, 0.18);
  }

  public playBrushPower(power: BrushPowerId): void {
    if (power === 'bloom') {
      if (this.canPlay('brush_bloom', 1)) this.synthBrushBloom(0.9);
    } else if (power === 'thunder') {
      if (this.canPlay('brush_thunder', 1)) this.synthBrushThunder(0.95);
    } else {
      if (this.canPlay('brush_gale', 1)) this.synthBrushGale(0.9);
    }
  }

  public playError(): void {
    if (!this.canPlay('error', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Quiet muted wooden mokugyo temple-block knock
    this.fixedMode(ctx, t, 180, 0.05, 0.14);
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 420, 3.2, 0.04, 0.11);
  }

  public handleSimEvents(events: SimEvent[], cameraCenter: { x: number; z: number }): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;

    const nowMs = performance.now();

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev) continue;

      const dx = ev.pos.x - cameraCenter.x;
      const dz = ev.pos.z - cameraCenter.z;
      const dist = Math.hypot(dx, dz);
      const spatialGain = this.computeAttenuation(dist);
      const nearCameraOrLocal = spatialGain > 0.04 || ev.team === this.localTeam;

      switch (ev.type) {
        case 'wood_chop':
          if (spatialGain > 0.04 && this.canPlay('wood_chop', spatialGain)) {
            this.synthWoodChop(spatialGain);
          }
          break;
        case 'mine_hit':
          if (spatialGain > 0.04 && this.canPlay('mine_hit', spatialGain)) {
            this.synthMineHit(spatialGain);
          }
          break;
        case 'forage_gather':
          if (spatialGain > 0.04 && this.canPlay('forage_gather', spatialGain)) {
            this.synthForageGather(spatialGain);
          }
          break;
        case 'farm_gather':
          if (spatialGain > 0.04 && this.canPlay('farm_gather', spatialGain)) {
            this.synthFarmGather(spatialGain);
          }
          break;
        case 'butcher_gather':
          if (spatialGain > 0.04 && this.canPlay('butcher_gather', spatialGain)) {
            this.synthButcherGather(spatialGain);
          }
          break;
        case 'build_hammer':
          if (spatialGain > 0.04 && this.canPlay('build_hammer', spatialGain)) {
            this.synthBuildHammer(spatialGain);
          }
          break;
        case 'arrow_fired':
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          if (spatialGain > 0.04 && this.canPlay('arrow_fired', spatialGain)) {
            this.synthArrowFired(spatialGain);
          }
          break;
        case 'fire_arrow_fired':
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          if (spatialGain > 0.04 && this.canPlay('fire_arrow_fired', spatialGain)) {
            this.synthFireArrowFired(spatialGain);
          }
          break;
        case 'shuriken_fired':
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          if (spatialGain > 0.04 && this.canPlay('shuriken_fired', spatialGain)) {
            this.synthShurikenFired(spatialGain);
          }
          break;
        case 'musket_fired':
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          if (spatialGain > 0.04 && this.canPlay('musket_fired', spatialGain)) {
            this.synthMusketFired(spatialGain);
          }
          break;
        case 'ozutsu_fired': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = Math.max(spatialGain, 0.22);
          if (this.canPlay('ozutsu_fired', g)) {
            this.synthOzutsuFired(g);
          }
          break;
        }
        case 'melee_hit':
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          if (spatialGain > 0.04 && this.canPlay('melee_hit', spatialGain)) {
            this.synthKatanaHit(spatialGain);
          }
          break;
        case 'iaido_crit':
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          if (spatialGain > 0.04 && this.canPlay('iaido_crit', spatialGain)) {
            this.synthIaidoCrit(spatialGain);
          }
          break;
        case 'charge_impact':
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          if (spatialGain > 0.04 && this.canPlay('charge_impact', spatialGain)) {
            this.synthChargeImpact(spatialGain);
          }
          break;
        case 'parry_clash':
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          if (spatialGain > 0.04 && this.canPlay('parry_clash', spatialGain)) {
            this.synthParryClash(spatialGain);
          }
          break;
        case 'smoke_dash':
          if (spatialGain > 0.04 && this.canPlay('smoke_dash', spatialGain)) {
            this.synthSmokeDash(spatialGain);
          }
          break;
        case 'war_cry': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === 0 ? Math.max(0.45, spatialGain) : spatialGain;
          if (g > 0.04 && this.canPlay('war_cry', g)) {
            this.synthWarCry(g);
          }
          break;
        }
        case 'heal_pulse':
          if (spatialGain > 0.04 && this.canPlay('heal_pulse', spatialGain)) {
            this.synthHealPulse(spatialGain);
          }
          break;
        case 'projectile_hit': {
          const isBoulder =
            ev.detail === 'boulder' || ev.detail === 'siege' || ev.detail === 'oni_magma_rock';
          if (isBoulder) {
            const g = Math.max(spatialGain, 0.2);
            if (this.canPlay('projectile_boulder', g)) {
              this.synthBoulderHit(g);
            }
          } else if (
            ev.detail === 'tengu_cyclone' &&
            spatialGain > 0.04 &&
            this.canPlay('yokai_tengu_gale', spatialGain)
          ) {
            this.synthYokaiTenguGale(spatialGain, true);
          } else if (
            ev.detail === 'kitsune_curse_orb' &&
            spatialGain > 0.04 &&
            this.canPlay('yokai_kitsune_fire', spatialGain)
          ) {
            this.synthYokaiKitsuneFire(spatialGain, true);
          } else if (
            ev.detail === 'kappa_water_orb' &&
            spatialGain > 0.04 &&
            this.canPlay('yokai_kappa_bite', spatialGain)
          ) {
            this.synthYokaiKappaBite(spatialGain, false);
          } else if (spatialGain > 0.04 && this.canPlay('projectile_hit', spatialGain)) {
            this.synthProjectileHit(spatialGain);
          }
          break;
        }
        case 'yokai_oni_slam':
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          if (spatialGain > 0.04 && this.canPlay('yokai_oni_slam', spatialGain)) {
            this.synthYokaiOniSlam(spatialGain, ev.detail === 'quake');
          }
          break;
        case 'yokai_tengu_gale':
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          if (spatialGain > 0.04 && this.canPlay('yokai_tengu_gale', spatialGain)) {
            this.synthYokaiTenguGale(spatialGain, ev.detail === 'cyclone');
          }
          break;
        case 'yokai_kitsune_fire':
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          if (spatialGain > 0.04 && this.canPlay('yokai_kitsune_fire', spatialGain)) {
            this.synthYokaiKitsuneFire(spatialGain, ev.detail === 'curse');
          }
          break;
        case 'yokai_kappa_grab':
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          if (spatialGain > 0.04 && this.canPlay('yokai_kappa_grab', spatialGain)) {
            this.synthYokaiKappaBite(spatialGain, true);
          }
          break;
        case 'yokai_kappa_bite':
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          if (spatialGain > 0.04 && this.canPlay('yokai_kappa_bite', spatialGain)) {
            this.synthYokaiKappaBite(spatialGain, false);
          }
          break;
        case 'building_complete': {
          const g = ev.team === 0 ? Math.max(0.6, spatialGain) : spatialGain;
          if (g > 0.05 && this.canPlay('building_complete', g)) {
            this.synthBuildingComplete(g);
          }
          break;
        }
        case 'building_destroyed': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = Math.max(0.28, spatialGain);
          if (this.canPlay('building_destroyed', g)) {
            this.synthBuildingDestroyed(g);
          }
          break;
        }
        case 'hero_summoned':
        case 'hero_level_up': {
          const g = ev.team === 0 ? 0.85 : Math.max(0.35, spatialGain);
          if (this.canPlay('age_up', g)) {
            this.synthAgeUpFanfare(g * 0.9);
          }
          break;
        }
        case 'hero_lava_fissure': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === 0 ? 0.92 : Math.max(0.4, spatialGain);
          if (this.canPlay('yokai_oni_slam', g)) {
            this.synthYokaiOniSlam(g, true);
            this.synthYokaiKitsuneFire(g * 0.72, true);
          }
          break;
        }
        case 'hero_terracotta_horde': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === 0 ? 0.88 : Math.max(0.35, spatialGain);
          if (this.canPlay('war_cry', g)) {
            this.synthWarCry(g);
            this.synthYokaiOniSlam(g * 0.72, false);
          }
          break;
        }
        case 'terracotta_eye_ignite': {
          const g = ev.team === 0 ? 0.65 : Math.max(0.22, spatialGain);
          if (this.canPlay('terracotta_eye', g)) {
            this.synthTerracottaEyeIgnite(g);
          }
          break;
        }
        case 'hero_demon_legion': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === 0 ? 0.94 : Math.max(0.4, spatialGain);
          if (this.canPlay('yokai_oni_slam', g)) {
            this.synthYokaiOniSlam(g, true);
            this.synthWarCry(g * 0.82);
            this.synthYokaiKitsuneFire(g * 0.68, true);
          }
          break;
        }
        case 'hero_solar_orbs': {
          const g = ev.team === 0 ? 0.82 : Math.max(0.3, spatialGain);
          if (this.canPlay('heal_pulse', g)) {
            this.synthHealPulse(g);
            this.synthBrushBloom(g * 0.65);
          }
          break;
        }
        case 'hero_solar_aegis': {
          const g = ev.team === 0 ? 0.9 : Math.max(0.35, spatialGain);
          if (this.canPlay('amaterasu_blessing', g)) {
            this.synthAmaterasuBlessing(g);
          }
          break;
        }
        case 'hero_eclipse_curse': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === 0 ? 0.85 : Math.max(0.35, spatialGain);
          if (this.canPlay('yokai_kitsune_fire', g)) {
            this.synthYokaiKitsuneFire(g, true);
          }
          break;
        }
        case 'hero_solar_zenith_start': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === 0 ? 0.95 : Math.max(0.45, spatialGain);
          if (this.canPlay('amaterasu_blessing', g)) {
            this.synthAmaterasuBlessing(g);
            this.synthBrushBloom(g * 0.78);
          }
          break;
        }
        case 'hero_solar_zenith_strike': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === 0 ? 0.72 : Math.max(0.3, spatialGain);
          if (this.canPlay('solar_beam', g)) {
            this.synthSolarBeam(g);
          }
          break;
        }
        case 'hero_devour_grab': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === 0 ? 0.85 : Math.max(0.3, spatialGain);
          if (this.canPlay('yokai_kappa_grab', g)) {
            this.synthYokaiKappaBite(g, false);
          }
          break;
        }
        case 'hero_devour': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === 0 ? 0.9 : Math.max(0.35, spatialGain);
          if (this.canPlay('yokai_kappa_grab', g)) {
            this.synthYokaiKappaBite(g, true);
            this.synthHealPulse(g * 0.78);
          }
          break;
        }
        case 'hero_dragon_flight': {
          const g = ev.team === 0 ? 0.88 : Math.max(0.35, spatialGain);
          if (this.canPlay('brush_gale', g)) {
            this.synthDragonFlight(g);
          }
          break;
        }
        case 'hero_dragon_fireball': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === 0 ? 0.86 : Math.max(0.35, spatialGain);
          if (this.canPlay('yokai_kitsune_fire', g)) {
            this.synthDragonFireball(g);
          }
          break;
        }
        case 'hero_arrow_hail': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === 0 ? 0.88 : Math.max(0.35, spatialGain);
          if (this.canPlay('arrow_fired', g)) {
            this.synthFireArrowFired(g);
            this.synthBrushGale(g * 0.6);
          }
          break;
        }
        case 'hero_dragon_split': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === 0 ? 0.95 : Math.max(0.4, spatialGain);
          if (this.canPlay('war_cry', g)) {
            this.synthDragonSplit(g);
          }
          break;
        }
        case 'hero_dragon_reunite': {
          const g = ev.team === this.localTeam ? 0.8 : Math.max(0.3, spatialGain);
          if (this.canPlay('brush_bloom', g)) {
            this.synthBrushBloom(g);
          }
          break;
        }
        case 'sunmo_gift': {
          if (this.canPlay('brush_bloom', 1)) {
            this.synthBrushBloom(0.95);
            this.synthAgeUpFanfare(0.62);
          }
          break;
        }
        case 'quest_accepted':
        case 'quest_updated': {
          if (this.canPlay('tech_researched', 1)) {
            this.synthTechResearched(0.72);
          }
          break;
        }
        case 'quest_completed':
        case 'quest_samurai_depart': {
          if (this.canPlay('age_up', 1)) {
            this.synthAgeUpFanfare(0.85);
            this.synthBrushBloom(0.65);
          }
          break;
        }
        case 'quest_failed': {
          if (this.canPlay('under_attack', 1)) {
            this.synthTaikoWarning(0.9);
          }
          break;
        }
        case 'shumon_raid': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          if (this.canPlay('under_attack', 1)) {
            this.synthTaikoWarning(0.88);
            this.synthWarCry(0.65);
          }
          break;
        }
        case 'shinobi_stealth': {
          const g = ev.team === this.localTeam ? 0.78 : Math.max(0.25, spatialGain);
          if (this.canPlay('smoke_dash', g)) {
            this.synthSmokeDash(g);
          }
          break;
        }
        case 'demon_possess':
        case 'demon_possess_emerge': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === this.localTeam ? 0.85 : Math.max(0.28, spatialGain);
          if (this.canPlay('demon_possess', g)) {
            this.synthDemonPossess(g, ev.type === 'demon_possess_emerge');
          }
          break;
        }
        case 'demon_jorogumo_morph': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === this.localTeam ? 0.8 : Math.max(0.25, spatialGain);
          if (this.canPlay('demon_jorogumo_morph', g)) {
            this.synthJorogumoSilkSnap(g, true);
          }
          break;
        }
        case 'demon_jorogumo_impale': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === this.localTeam ? 0.75 : Math.max(0.2, spatialGain);
          if (this.canPlay('demon_jorogumo_impale', g)) {
            this.synthJorogumoSilkSnap(g, false);
          }
          break;
        }
        case 'demon_jorogumo_eat': {
          if (ev.detail !== 'tick') {
            if (nearCameraOrLocal) this.lastCombatTime = nowMs;
            const g = ev.team === this.localTeam ? 0.8 : Math.max(0.22, spatialGain);
            if (this.canPlay('demon_jorogumo_eat', g)) {
              this.synthJorogumoEat(g);
            }
          }
          break;
        }
        case 'demon_ondeko_dance': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === this.localTeam ? 0.65 : Math.max(0.2, spatialGain);
          if (this.canPlay('demon_ondeko_dance', g)) {
            this.synthOndekoDance(g);
          }
          break;
        }
        case 'demon_ondeko_spin': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === this.localTeam ? 0.72 : Math.max(0.22, spatialGain);
          if (this.canPlay('demon_ondeko_spin', g)) {
            this.synthOndekoSpin(g);
          }
          break;
        }
        case 'demon_suuiba_leap': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === this.localTeam ? 0.82 : Math.max(0.25, spatialGain);
          if (this.canPlay('demon_suuiba_leap', g)) {
            this.synthSuuibaLeap(g);
          }
          break;
        }
        case 'demon_suuiba_blood_nova': {
          if (nearCameraOrLocal) this.lastCombatTime = nowMs;
          const g = ev.team === this.localTeam ? 0.86 : Math.max(0.25, spatialGain);
          if (this.canPlay('demon_suuiba_blood_nova', g)) {
            this.synthSuuibaBloodNova(g);
          }
          break;
        }
        case 'unit_trained':
          if (ev.team === this.localTeam) {
            const g = Math.max(0.55, spatialGain);
            if (this.canPlay('unit_trained', g)) {
              this.synthUnitTrained(g);
            }
          }
          break;
        case 'unit_died':
          if (spatialGain > 0.05 && this.canPlay('unit_died', spatialGain)) {
            this.synthUnitDied(spatialGain);
          }
          break;
        case 'age_up':
          if (ev.team === this.localTeam && this.canPlay('age_up', 1)) {
            this.synthAgeUpFanfare(0.88);
          } else if (this.canPlay('age_up', 0.45)) {
            this.synthAgeUpFanfare(0.4);
          }
          break;
        case 'tech_researched':
          if (ev.team === this.localTeam && this.canPlay('tech_researched', 1)) {
            this.synthTechResearched(0.68);
          }
          break;
        case 'under_attack':
          if (ev.team === this.localTeam) {
            this.lastCombatTime = nowMs;
            if (this.canPlay('under_attack', 1)) {
              this.synthTaikoWarning(0.82);
            }
          }
          break;
        case 'brush_bloom': {
          const g = Math.max(0.55, spatialGain);
          if (this.canPlay('brush_bloom', g)) {
            this.synthBrushBloom(g);
          }
          break;
        }
        case 'brush_thunder': {
          const g = Math.max(0.6, spatialGain);
          if (this.canPlay('brush_thunder', g)) {
            this.synthBrushThunder(g);
          }
          break;
        }
        case 'brush_gale': {
          const g = Math.max(0.55, spatialGain);
          if (this.canPlay('brush_gale', g)) {
            this.synthBrushGale(g);
          }
          break;
        }
        case 'amaterasu_blessing': {
          const g = ev.team === 0 ? Math.max(0.65, spatialGain) : spatialGain;
          if (g > 0.08 && this.canPlay('amaterasu_blessing', g)) {
            this.synthAmaterasuBlessing(g);
          }
          break;
        }
        case 'resource_dropoff':
          break;
      }
    }
  }

  public dispose(): void {
    if (this.ambientTimerId !== null) {
      window.clearTimeout(this.ambientTimerId);
      this.ambientTimerId = null;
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

    const nodesToDisconnect: Array<AudioNode | null> = [
      this.sfxReverbSend,
      this.musicReverbSend,
      this.reverbNode,
      this.reverbReturn,
      this.masterSoftener,
      this.sfxGain,
      this.ambientGain,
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
    this.sfxGain = null;
    this.ambientGain = null;
    this.reverbNode = null;
    this.reverbReturn = null;
    this.sfxReverbSend = null;
    this.musicReverbSend = null;
    this.whiteNoiseBuffer = null;
    this.pinkNoiseBuffer = null;
    this.kotoBuffers.clear();
    this.shamisenBuffers.clear();
  }

  /* ==================== CORE ENGINE HELPERS & PHYSICAL MODELING ==================== */

  private applyMasterGain(): void {
    try {
      if (!this.ctx || !this.masterGain) return;
      const target = this.muted ? 0 : this.volume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
    } catch {
      // ignore
    }
  }

  private computeAttenuation(distance: number): number {
    if (distance >= MAX_AUDIBLE_DISTANCE) return 0;
    const norm = 1 - distance / MAX_AUDIBLE_DISTANCE;
    return norm * norm;
  }

  private canPlay(key: SoundKey, gain: number): boolean {
    if (this.muted || gain <= 0.01) return false;
    if (!this.ctx || !this.sfxGain) return false;
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {});
      return false;
    }
    const now = performance.now();
    const last = this.lastPlayedAt.get(key) ?? 0;
    if (now - last < COOLDOWN_MS[key]) return false;
    this.lastPlayedAt.set(key, now);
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
    const target = dest ?? this.sfxGain;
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
    const target = dest ?? this.sfxGain;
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
    const target = dest ?? this.sfxGain;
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
    const target = dest ?? this.sfxGain;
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
    const target = dest ?? this.sfxGain;
    const buffer = noiseType === 'white' ? this.whiteNoiseBuffer : this.pinkNoiseBuffer;
    if (!target || !buffer) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 0.92 + Math.random() * 0.16;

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
    const target = dest ?? this.sfxGain;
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
    const target = dest ?? this.sfxGain;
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
    const target = dest ?? this.sfxGain;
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
    const target = dest ?? this.sfxGain;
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
    const target = dest ?? this.sfxGain;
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

  /** Deep Horagai mountain conch-shell horn (warm resonant 165/330/495 Hz harmonics lowpassed < 700 Hz) */
  private synthHoragaiHorn(
    ctx: AudioContext,
    startTime: number,
    baseFreq: number,
    duration: number,
    peakGain: number,
    dest?: AudioNode
  ): void {
    const target = dest ?? this.sfxGain;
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
    const jitter = 0.92 + Math.random() * 0.16;
    // Dry axe biting timber: crisp 26ms wood crack + short 125 Hz timber thud (no whistle!)
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 850 * jitter, 2.2, 0.026, 0.26 * g);
    this.fixedMode(ctx, t, 125 * jitter, 0.045, 0.24 * g);
  }

  private synthMineHit(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.95 + Math.random() * 0.1;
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
    const pitch = 0.93 + Math.random() * 0.14;
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 1150 * pitch, 1.6, 0.075, 0.14 * g, 820 * pitch);
  }

  private synthFarmGather(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.92 + Math.random() * 0.16;
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 980 * pitch, 1.5, 0.075, 0.14 * g, 720 * pitch);
  }

  private synthButcherGather(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.93 + Math.random() * 0.14;
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 880 * pitch, 1.6, 0.065, 0.13 * g);
    this.fixedMode(ctx, t, 130 * pitch, 0.042, 0.11 * g);
  }

  private synthBuildHammer(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.93 + Math.random() * 0.14;
    // Solid wooden mallet on timber beam (210 Hz hollow wood knock + 28ms wood tap)
    this.fixedMode(ctx, t, 210 * pitch, 0.048, 0.22 * g);
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 940 * pitch, 2.4, 0.028, 0.17 * g);
  }

  /* ==================== GROUNDED COMBAT FOLEY ==================== */

  private synthArrowFired(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Taut Yumi bowstring twang + airy feathered arrow whoosh
    this.playShamisenPluck(ctx, t, 146.83, 0.085, 0.14 * g);
    this.noiseBurst(ctx, t + 0.006, 'pink', 'bandpass', 1600, 1.8, 0.07, 0.15 * g, 900);
  }

  private synthFireArrowFired(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.playShamisenPluck(ctx, t, 146.83, 0.085, 0.14 * g);
    this.noiseBurst(ctx, t + 0.006, 'pink', 'bandpass', 1600, 1.8, 0.07, 0.12 * g, 900);
    this.noiseBurst(ctx, t + 0.012, 'pink', 'bandpass', 640, 1.3, 0.1, 0.2 * g, 320);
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
    const pitch = 0.93 + Math.random() * 0.14;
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
    const p = 0.92 + Math.random() * 0.16;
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
    if (!this.ctx || !this.sfxGain) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const step = this.terracottaEyeStep++ % HIRAJOSHI_HIGH.length;
    const freq = HIRAJOSHI_HIGH[step] ?? 440.0;
    this.playKotoPluck(ctx, t, freq, 0.38, 0.14 * gainLevel);
  }

  private synthSolarBeam(gainLevel: number): void {
    if (!this.ctx || !this.sfxGain) return;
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

  /* ==================== DYNAMIC TRADITIONAL JAPANESE SOUNDTRACK ==================== */

  private startAmbientLoop(): void {
    if (!this.ctx || !this.ambientGain || !this.pinkNoiseBuffer || this.ambientRunning) return;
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
      windGain.connect(this.ambientGain);

      windSrc.start();
      windLfo.start();

      this.ambientNodes.push(windSrc, windLfo, lfoGain, windFilter, windGain);
      this.ambientRunning = true;
      this.musicBarIndex = 0;
      this.scheduleNextMusicBar(true);
    } catch {
      // ignore
    }
  }

  private scheduleNextMusicBar(isInitial = false): void {
    if (this.ambientTimerId !== null) {
      window.clearTimeout(this.ambientTimerId);
      this.ambientTimerId = null;
    }

    const nowMs = performance.now();
    const inCombat = this.lastCombatTime > 0 && nowMs - this.lastCombatTime < COMBAT_MUSIC_WINDOW_MS;
    const barDurationSec = inCombat ? 2.0 : 2.85;
    const delayMs = isInitial ? 600 : Math.floor(barDurationSec * 1000);

    this.ambientTimerId = window.setTimeout(() => {
      if (this.ambientEnabled && !this.muted && this.ctx && this.ctx.state === 'running') {
        const currentCombat =
          this.lastCombatTime > 0 && performance.now() - this.lastCombatTime < COMBAT_MUSIC_WINDOW_MS;
        if (currentCombat) {
          this.playBattleMusicBar(this.musicBarIndex);
        } else {
          this.playPeacefulMusicBar(this.musicBarIndex);
        }
        this.musicBarIndex++;
      }
      if (this.ambientRunning) {
        this.scheduleNextMusicBar(false);
      }
    }, delayMs);
  }

  /**
   * Serene Edo Exploration & Economy Bar (~64 BPM Rubato):
   * Expressive Karplus-Strong Koto arpeggio + lyrical Shakuhachi melody every 2-3 bars +
   * occasional distant Kyoto Bonsho temple bell or Shishi-odoshi bamboo clack.
   */
  private playPeacefulMusicBar(bar: number): void {
    if (!this.ctx || !this.ambientGain) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.04;
    const bus = this.ambientGain;

    // Gentle Karplus-Strong Koto arpeggio phrase on Hirajoshi progression
    const pattern =
      PEACEFUL_KOTO_PROGRESSION[bar % PEACEFUL_KOTO_PROGRESSION.length] ??
      PEACEFUL_KOTO_PROGRESSION[0]!;
    const stepBeats = [0.0, 0.42, 0.88, 1.4, 1.92, 2.38];

    for (let i = 0; i < pattern.length; i++) {
      const freq = pattern[i];
      if (!freq) continue;
      const offset = (stepBeats[i] ?? i * 0.42) + (Math.random() - 0.5) * 0.025;
      const vel = i === 0 ? 0.34 : i === pattern.length - 1 ? 0.3 : 0.24;
      this.playKotoPluck(ctx, t0 + Math.max(0, offset), freq, 1.65, vel, bus);
    }

    // Lyrical Shakuhachi bamboo flute phrase every 2nd or 3rd bar (preserving Ma space)
    if (bar % 2 === 1) {
      const phraseIdx = Math.floor(bar / 2) % SHAKUHACHI_PHRASES.length;
      const phrase = SHAKUHACHI_PHRASES[phraseIdx];
      if (phrase) {
        for (let i = 0; i < phrase.length; i++) {
          const note = phrase[i];
          if (!note) continue;
          this.playShakuhachiNote(
            ctx,
            t0 + note.beatOffset,
            note.freq,
            note.dur,
            0.22,
            bus,
            true,
            true
          );
        }
      }
    }

    // Distant atmospheric Temple Bonsho bell or Shishi-odoshi garden bamboo clack
    if (bar % 5 === 0) {
      this.synthBonshoBell(ctx, t0 + 0.05, 146.83, 2.4, 0.2, bus);
    } else if (bar % 6 === 4) {
      this.synthShishiOdoshi(t0 + 1.55);
    }
  }

  /**
   * Samurai Battle Music Bar (~120 BPM, 2.0s per bar):
   * Driving ceremonial Taiko O-daiko + crisp rim fuchi clicks + urgent Shamisen Hirajoshi ostinato
   * + occasional dramatic Shakuhachi war call.
   */
  private playBattleMusicBar(bar: number): void {
    if (!this.ctx || !this.ambientGain) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.04;
    const bus = this.ambientGain;
    const eighth = 0.25;

    // 1) Ceremonial Taiko war-drum groove (8 eighth-note subdivisions)
    const taikoHits: ReadonlyArray<{ step: number; fStart: number; fEnd: number; vel: number }> = [
      { step: 0, fStart: 105, fEnd: 38, vel: 0.48 }, // Beat 1 (O-daiko chest hit)
      { step: 2, fStart: 120, fEnd: 46, vel: 0.28 },
      { step: 3, fStart: 108, fEnd: 40, vel: 0.36 }, // Syncopated drive
      { step: 4, fStart: 102, fEnd: 36, vel: 0.44 }, // Beat 3
      { step: 6, fStart: 118, fEnd: 44, vel: 0.34 },
      { step: 7, fStart: 128, fEnd: 50, vel: 0.26 },
    ];
    for (const hit of taikoHits) {
      this.synthTaikoDrum(ctx, t0 + hit.step * eighth, hit.fStart, hit.fEnd, 0.26, hit.vel, bus);
    }

    // Crisp wooden rim / Hyoshigi war clacks on off-beats
    this.synthHyoshigiClack(ctx, t0 + 1 * eighth, 0.16, bus);
    this.synthHyoshigiClack(ctx, t0 + 5 * eighth, 0.18, bus);

    // 2) Urgent driving Karplus-Strong Shamisen ostinato in D In-sen / Hirajoshi
    const riff =
      BATTLE_SHAMISEN_PATTERNS[bar % BATTLE_SHAMISEN_PATTERNS.length] ??
      BATTLE_SHAMISEN_PATTERNS[0]!;
    for (let s = 0; s < riff.length; s++) {
      const freq = riff[s];
      if (!freq) continue;
      const vel = s === 0 || s === 4 ? 0.36 : 0.25;
      this.playShamisenPluck(ctx, t0 + s * eighth, freq, 0.45, vel, bus);
    }

    // 3) Occasional dramatic Shakuhachi war phrase or Horagai call every 3rd bar
    if (bar % 3 === 1) {
      this.playShakuhachiNote(ctx, t0 + 0.1, 440.0, 0.72, 0.22, bus, true, true);
      this.playShakuhachiNote(ctx, t0 + 0.95, 311.13, 0.82, 0.2, bus, true, true);
    } else if (bar % 4 === 2) {
      this.synthHoragaiHorn(ctx, t0 + 0.25, 165.0, 0.95, 0.18, bus);
    }
  }

  /** Soft distant bamboo Shishi-odoshi hollow wood clack */
  private synthShishiOdoshi(startTime?: number): void {
    if (!this.ctx || !this.ambientGain) return;
    const ctx = this.ctx;
    const t = startTime ?? ctx.currentTime;
    const bus = this.ambientGain;
    // Primary hollow bamboo knock on garden stone
    this.fixedMode(ctx, t, 285, 0.048, 0.22, bus);
    this.fixedMode(ctx, t, 570, 0.025, 0.08, bus);
    this.noiseBurst(ctx, t, 'pink', 'bandpass', 820, 2.6, 0.02, 0.12, undefined, undefined, bus);
    // Gentle softer rebound tap
    this.fixedMode(ctx, t + 0.14, 265, 0.04, 0.12, bus);
  }
}
