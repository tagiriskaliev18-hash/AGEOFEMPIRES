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
  | 'ui_click'
  | 'select_unit'
  | 'move_order'
  | 'attack_order'
  | 'brush_select'
  | 'error';

const COOLDOWN_MS: Record<SoundKey, number> = {
  wood_chop: 240,
  mine_hit: 260,
  forage_gather: 280,
  farm_gather: 280,
  butcher_gather: 260,
  build_hammer: 220,
  arrow_fired: 105,
  fire_arrow_fired: 110,
  musket_fired: 85,
  shuriken_fired: 85,
  ozutsu_fired: 280,
  melee_hit: 120,
  iaido_crit: 140,
  charge_impact: 180,
  parry_clash: 95,
  smoke_dash: 160,
  war_cry: 450,
  heal_pulse: 350,
  projectile_hit: 120,
  projectile_boulder: 220,
  building_complete: 350,
  building_destroyed: 350,
  unit_trained: 280,
  unit_died: 180,
  age_up: 1600,
  tech_researched: 400,
  under_attack: 12000,
  brush_bloom: 400,
  brush_thunder: 400,
  brush_gale: 400,
  amaterasu_blessing: 600,
  yokai_oni_slam: 260,
  yokai_tengu_gale: 200,
  yokai_kitsune_fire: 200,
  yokai_kappa_grab: 300,
  yokai_kappa_bite: 180,
  terracotta_eye: 55,
  solar_beam: 70,
  ui_click: 40,
  select_unit: 90,
  move_order: 90,
  attack_order: 110,
  brush_select: 80,
  error: 180,
};

// Japanese Yo / Hirajoshi pentatonic notes (D4, E4, G4, A4, B4, D5, E5, G5, A5)
const KOTO_SCALE = [293.66, 329.63, 392.0, 440.0, 493.88, 587.33, 659.25, 783.99, 880.0] as const;

const MAX_AUDIBLE_DISTANCE = 72;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private volume = 0.7;
  private ambientEnabled = true;
  private ambientRunning = false;
  private ambientNodes: AudioNode[] = [];
  private chimeTimerId: number | null = null;
  private uiNoteStep = 0;
  private localTeam: TeamId = 0;

  private lastPlayedAt = new Map<SoundKey, number>();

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
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 6;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.16;

        const masterGain = ctx.createGain();
        masterGain.gain.value = this.muted ? 0 : this.volume;

        const sfxGain = ctx.createGain();
        sfxGain.gain.value = 0.9;

        const ambientGain = ctx.createGain();
        ambientGain.gain.value = this.ambientEnabled ? 0.16 : 0;

        sfxGain.connect(compressor);
        ambientGain.connect(compressor);
        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = masterGain;
        this.sfxGain = sfxGain;
        this.ambientGain = ambientGain;
        this.noiseBuffer = this.createNoiseBuffer(ctx, 2.5);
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
    this.volume = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0.7));
    this.applyMasterGain();
  }

  public getVolume(): number {
    return this.volume;
  }

  public setAmbientEnabled(enabled: boolean): void {
    this.ambientEnabled = enabled;
    try {
      if (this.ctx && this.ambientGain) {
        this.ambientGain.gain.setTargetAtTime(enabled ? 0.16 : 0, this.ctx.currentTime, 0.25);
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
    // Delicate pentatonic Koto pluck + crisp wooden hyoshigi tap
    const freq = KOTO_SCALE[3 + (this.uiNoteStep++ % 4)] ?? 587.33;
    this.synthKotoPluck(ctx, t, freq, 0.22, 0.14);
    this.noiseBurst(ctx, t, 'bandpass', 2400, 3.2, 0.02, 0.06);
  }

  public playSelectUnit(isMilitary: boolean): void {
    if (!this.canPlay('select_unit', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    if (isMilitary) {
      // Crisp katana draw shimmer + low Taiko tap
      this.noiseBurst(ctx, t, 'bandpass', 3600, 4.8, 0.085, 0.14, 2100);
      this.tone(ctx, t, 'sine', 1650, 1480, 0.09, 0.09);
      this.synthTaikoDrum(ctx, t, 128, 56, 0.16, 0.18);
    } else {
      // Warm twin pentatonic Koto pluck for villagers
      this.synthKotoPluck(ctx, t, 440.0, 0.24, 0.14);
      this.synthKotoPluck(ctx, t + 0.035, 587.33, 0.22, 0.11);
    }
  }

  public playMoveOrder(): void {
    if (!this.canPlay('move_order', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Bamboo clack + subtle Koto touch
    this.tone(ctx, t, 'triangle', 310, 185, 0.065, 0.14);
    this.noiseBurst(ctx, t, 'bandpass', 1200, 2.5, 0.045, 0.09);
  }

  public playAttackOrder(): void {
    if (!this.canPlay('attack_order', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Double Taiko strike + katana ring
    this.synthTaikoDrum(ctx, t, 145, 52, 0.2, 0.26);
    this.synthTaikoDrum(ctx, t + 0.09, 130, 48, 0.22, 0.22);
    this.noiseBurst(ctx, t + 0.02, 'bandpass', 3100, 5.2, 0.08, 0.13, 1900);
  }

  public playBrushSelect(): void {
    if (!this.canPlay('brush_select', 1)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Quick calligraphy sumi-ink brush sweep + shimmering high koto harmonic
    this.noiseBurst(ctx, t, 'bandpass', 1100, 1.6, 0.14, 0.16, 3400);
    this.synthKotoPluck(ctx, t + 0.02, 880.0, 0.35, 0.12);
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
    this.tone(ctx, t, 'sawtooth', 165, 132, 0.13, 0.16, 580);
    this.tone(ctx, t + 0.09, 'sawtooth', 132, 108, 0.17, 0.16, 480);
  }

  public handleSimEvents(events: SimEvent[], cameraCenter: { x: number; z: number }): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev) continue;

      const dx = ev.pos.x - cameraCenter.x;
      const dz = ev.pos.z - cameraCenter.z;
      const dist = Math.hypot(dx, dz);
      const spatialGain = this.computeAttenuation(dist);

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
          if (spatialGain > 0.04 && this.canPlay('arrow_fired', spatialGain)) {
            this.synthArrowFired(spatialGain);
          }
          break;
        case 'fire_arrow_fired':
          if (spatialGain > 0.04 && this.canPlay('fire_arrow_fired', spatialGain)) {
            this.synthFireArrowFired(spatialGain);
          }
          break;
        case 'shuriken_fired':
          if (spatialGain > 0.04 && this.canPlay('shuriken_fired', spatialGain)) {
            this.synthShurikenFired(spatialGain);
          }
          break;
        case 'musket_fired':
          if (spatialGain > 0.04 && this.canPlay('musket_fired', spatialGain)) {
            this.synthMusketFired(spatialGain);
          }
          break;
        case 'ozutsu_fired': {
          const g = Math.max(spatialGain, 0.22);
          if (this.canPlay('ozutsu_fired', g)) {
            this.synthOzutsuFired(g);
          }
          break;
        }
        case 'melee_hit':
          if (spatialGain > 0.04 && this.canPlay('melee_hit', spatialGain)) {
            this.synthKatanaHit(spatialGain);
          }
          break;
        case 'iaido_crit':
          if (spatialGain > 0.04 && this.canPlay('iaido_crit', spatialGain)) {
            this.synthIaidoCrit(spatialGain);
          }
          break;
        case 'charge_impact':
          if (spatialGain > 0.04 && this.canPlay('charge_impact', spatialGain)) {
            this.synthChargeImpact(spatialGain);
          }
          break;
        case 'parry_clash':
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
          } else if (ev.detail === 'tengu_cyclone' && spatialGain > 0.04 && this.canPlay('yokai_tengu_gale', spatialGain)) {
            this.synthYokaiTenguGale(spatialGain, true);
          } else if (ev.detail === 'kitsune_curse_orb' && spatialGain > 0.04 && this.canPlay('yokai_kitsune_fire', spatialGain)) {
            this.synthYokaiKitsuneFire(spatialGain, true);
          } else if (ev.detail === 'kappa_water_orb' && spatialGain > 0.04 && this.canPlay('yokai_kappa_bite', spatialGain)) {
            this.synthYokaiKappaBite(spatialGain, false);
          } else if (spatialGain > 0.04 && this.canPlay('projectile_hit', spatialGain)) {
            this.synthProjectileHit(spatialGain);
          }
          break;
        }
        case 'yokai_oni_slam':
          if (spatialGain > 0.04 && this.canPlay('yokai_oni_slam', spatialGain)) {
            this.synthYokaiOniSlam(spatialGain, ev.detail === 'quake');
          }
          break;
        case 'yokai_tengu_gale':
          if (spatialGain > 0.04 && this.canPlay('yokai_tengu_gale', spatialGain)) {
            this.synthYokaiTenguGale(spatialGain, ev.detail === 'cyclone');
          }
          break;
        case 'yokai_kitsune_fire':
          if (spatialGain > 0.04 && this.canPlay('yokai_kitsune_fire', spatialGain)) {
            this.synthYokaiKitsuneFire(spatialGain, ev.detail === 'curse');
          }
          break;
        case 'yokai_kappa_grab':
          if (spatialGain > 0.04 && this.canPlay('yokai_kappa_grab', spatialGain)) {
            this.synthYokaiKappaBite(spatialGain, true);
          }
          break;
        case 'yokai_kappa_bite':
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
          const g = ev.team === 0 ? 0.92 : Math.max(0.4, spatialGain);
          if (this.canPlay('yokai_oni_slam', g)) {
            this.synthYokaiOniSlam(g, true);
            this.synthYokaiKitsuneFire(g * 0.72, true);
          }
          break;
        }
        case 'hero_terracotta_horde': {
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
          const g = ev.team === 0 ? 0.94 : Math.max(0.4, spatialGain);
          if (this.canPlay('yokai_oni_slam', g)) {
            this.synthYokaiOniSlam(g, true);
            this.synthWarCry(g * 0.85);
            this.synthYokaiKitsuneFire(g * 0.7, true);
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
          const g = ev.team === 0 ? 0.85 : Math.max(0.35, spatialGain);
          if (this.canPlay('yokai_kitsune_fire', g)) {
            this.synthYokaiKitsuneFire(g, true);
          }
          break;
        }
        case 'hero_solar_zenith_start': {
          const g = ev.team === 0 ? 0.95 : Math.max(0.45, spatialGain);
          if (this.canPlay('amaterasu_blessing', g)) {
            this.synthAmaterasuBlessing(g);
            this.synthBrushBloom(g * 0.78);
          }
          break;
        }
        case 'hero_solar_zenith_strike': {
          const g = ev.team === 0 ? 0.72 : Math.max(0.3, spatialGain);
          if (this.canPlay('solar_beam', g)) {
            this.synthSolarBeam(g);
          }
          break;
        }
        case 'hero_devour_grab': {
          const g = ev.team === 0 ? 0.85 : Math.max(0.3, spatialGain);
          if (this.canPlay('yokai_kappa_grab', g)) {
            this.synthYokaiKappaBite(g, false);
          }
          break;
        }
        case 'hero_devour': {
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
            this.synthBrushGale(g);
            this.synthWarCry(g * 0.65);
          }
          break;
        }
        case 'hero_dragon_fireball': {
          const g = ev.team === 0 ? 0.86 : Math.max(0.35, spatialGain);
          if (this.canPlay('yokai_kitsune_fire', g)) {
            this.synthYokaiKitsuneFire(g, true);
          }
          break;
        }
        case 'hero_arrow_hail': {
          const g = ev.team === 0 ? 0.88 : Math.max(0.35, spatialGain);
          if (this.canPlay('arrow_fired', g)) {
            this.synthFireArrowFired(g);
            this.synthBrushGale(g * 0.65);
          }
          break;
        }
        case 'hero_dragon_split': {
          const g = ev.team === 0 ? 0.95 : Math.max(0.4, spatialGain);
          if (this.canPlay('war_cry', g)) {
            this.synthWarCry(g);
            this.synthBrushGale(g * 0.82);
            this.synthYokaiKitsuneFire(g * 0.72, true);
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
          if (ev.team === this.localTeam && this.canPlay('under_attack', 1)) {
            this.synthTaikoWarning(0.82);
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
    if (this.chimeTimerId !== null) {
      window.clearTimeout(this.chimeTimerId);
      this.chimeTimerId = null;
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
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.masterGain = null;
    this.sfxGain = null;
    this.ambientGain = null;
  }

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

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private tone(
    ctx: AudioContext,
    startTime: number,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    peakGain: number,
    lowpassHz?: number
  ): void {
    if (!this.sfxGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.012, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    if (lowpassHz) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(lowpassHz, startTime);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(this.sfxGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private noiseBurst(
    ctx: AudioContext,
    startTime: number,
    filterType: BiquadFilterType,
    freqStart: number,
    q: number,
    duration: number,
    peakGain: number,
    freqEnd?: number
  ): void {
    if (!this.sfxGain || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.85 + Math.random() * 0.3;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), startTime);
    if (freqEnd && freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + duration);
    }
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.01, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    const offset = Math.random() * Math.max(0.1, this.noiseBuffer.duration - duration - 0.05);
    src.start(startTime, offset, duration + 0.02);
  }

  /* ==================== TRADITIONAL JAPANESE VOICES ==================== */

  /** Plucked Japanese Koto silk-string voice */
  private synthKotoPluck(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    duration: number,
    peakGain: number
  ): void {
    // Crisp plectrum transient + warm fundamental + sparkling 2nd/3rd harmonics
    this.tone(ctx, startTime, 'triangle', freq * 1.008, freq, duration, peakGain, freq * 5.2);
    this.tone(ctx, startTime, 'sine', freq * 2.0, freq * 1.995, duration * 0.65, peakGain * 0.45);
    this.tone(ctx, startTime, 'sine', freq * 3.0, freq * 3.0, duration * 0.35, peakGain * 0.16);
    this.noiseBurst(ctx, startTime, 'bandpass', freq * 3.5, 3.5, 0.018, peakGain * 0.32);
  }

  /** Deep resonant Taiko war drum */
  private synthTaikoDrum(
    ctx: AudioContext,
    startTime: number,
    freqStart: number,
    freqEnd: number,
    duration: number,
    peakGain: number
  ): void {
    this.tone(ctx, startTime, 'sine', freqStart, freqEnd, duration, peakGain);
    this.tone(ctx, startTime, 'triangle', freqStart * 1.45, freqEnd * 1.15, duration * 0.45, peakGain * 0.42, 420);
    this.noiseBurst(ctx, startTime, 'bandpass', 480, 1.4, 0.045, peakGain * 0.48, 190);
  }

  /** Warm bronze Bonsho temple bell */
  private synthBonshoBell(
    ctx: AudioContext,
    startTime: number,
    baseFreq: number,
    duration: number,
    peakGain: number
  ): void {
    const partials = [
      { ratio: 1.0, amp: 1.0, dur: 1.0 },
      { ratio: 2.0, amp: 0.48, dur: 0.72 },
      { ratio: 2.76, amp: 0.28, dur: 0.48 },
      { ratio: 4.07, amp: 0.14, dur: 0.32 },
    ];
    for (const p of partials) {
      this.tone(ctx, startTime, 'sine', baseFreq * p.ratio, baseFreq * p.ratio * 0.997, duration * p.dur, peakGain * p.amp);
    }
    this.noiseBurst(ctx, startTime, 'bandpass', baseFreq * 3.2, 2.8, 0.035, peakGain * 0.3);
  }

  /** Airy Shakuhachi bamboo flute breathy note */
  private synthShakuhachiNote(
    ctx: AudioContext,
    startTime: number,
    freqStart: number,
    freqEnd: number,
    duration: number,
    peakGain: number
  ): void {
    this.tone(ctx, startTime, 'sine', freqStart, freqEnd, duration, peakGain);
    this.tone(ctx, startTime, 'triangle', freqStart * 2.0, freqEnd * 2.0, duration * 0.8, peakGain * 0.22, 2400);
    this.noiseBurst(ctx, startTime, 'bandpass', freqStart * 2.2, 4.0, duration * 0.95, peakGain * 0.36, freqEnd * 2.4);
  }

  /* ==================== CELESTIAL BRUSH TECHNIQUES ==================== */

  private synthBrushBloom(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Calligraphic brush swoosh + shimmering sakura Koto pentatonic bloom chord
    this.noiseBurst(ctx, t, 'bandpass', 900, 1.4, 0.22, 0.22 * g, 3200);
    const chord = [587.33, 783.99, 880.0, 1174.66];
    for (let i = 0; i < chord.length; i++) {
      this.synthKotoPluck(ctx, t + 0.05 + i * 0.055, chord[i]!, 0.75, 0.2 * g);
    }
    this.synthBonshoBell(ctx, t + 0.08, 587.33, 0.9, 0.14 * g);
  }

  private synthBrushThunder(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Sharp ink snap + blinding electric crackle + deep Taiko thunderclap
    this.noiseBurst(ctx, t, 'bandpass', 1800, 1.8, 0.09, 0.25 * g, 4200);
    this.tone(ctx, t + 0.05, 'sawtooth', 980, 140, 0.16, 0.24 * g, 3200);
    this.synthTaikoDrum(ctx, t + 0.06, 130, 26, 0.85, 0.48 * g);
    this.noiseBurst(ctx, t + 0.07, 'lowpass', 2200, 0.7, 0.72, 0.42 * g, 160);
    this.noiseBurst(ctx, t + 0.12, 'bandpass', 3200, 2.2, 0.28, 0.24 * g, 900);
  }

  private synthBrushGale(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Brush spiral + sweeping wind gust + Shakuhachi flute flourish
    this.noiseBurst(ctx, t, 'bandpass', 520, 1.3, 0.78, 0.32 * g, 2400);
    this.noiseBurst(ctx, t + 0.14, 'bandpass', 1800, 1.6, 0.52, 0.22 * g, 640);
    this.synthShakuhachiNote(ctx, t + 0.04, 440.0, 587.33, 0.48, 0.2 * g);
    this.synthShakuhachiNote(ctx, t + 0.2, 587.33, 880.0, 0.52, 0.18 * g);
  }

  private synthAmaterasuBlessing(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.synthBonshoBell(ctx, t, 440.0, 1.25, 0.26 * g);
    this.synthKotoPluck(ctx, t + 0.08, 587.33, 0.65, 0.18 * g);
    this.synthKotoPluck(ctx, t + 0.18, 880.0, 0.75, 0.18 * g);
  }

  /* ==================== GATHERING & CONSTRUCTION ==================== */

  private synthWoodChop(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;
    // Hollow bamboo/timber chop
    this.tone(ctx, t, 'triangle', 260 * jitter, 98, 0.085, 0.24 * g);
    this.noiseBurst(ctx, t, 'bandpass', 1350 * jitter, 2.8, 0.06, 0.18 * g);
  }

  private synthMineHit(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.94 + Math.random() * 0.14;
    this.tone(ctx, t, 'sine', 1720 * pitch, 1440 * pitch, 0.14, 0.16 * g);
    this.tone(ctx, t, 'triangle', 2680 * pitch, 2410 * pitch, 0.1, 0.1 * g);
    this.noiseBurst(ctx, t, 'highpass', 3200, 1.5, 0.045, 0.12 * g);
  }

  private synthForageGather(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.92 + Math.random() * 0.16;
    this.noiseBurst(ctx, t, 'bandpass', 2600 * pitch, 1.8, 0.08, 0.11 * g, 1400 * pitch);
    this.tone(ctx, t + 0.015, 'sine', 520 * pitch, 340 * pitch, 0.05, 0.08 * g);
  }

  private synthFarmGather(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.9 + Math.random() * 0.2;
    this.noiseBurst(ctx, t, 'bandpass', 1900 * pitch, 2.2, 0.085, 0.12 * g, 950 * pitch);
    this.tone(ctx, t, 'triangle', 175 * pitch, 105, 0.055, 0.09 * g);
  }

  private synthButcherGather(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.94 + Math.random() * 0.12;
    this.tone(ctx, t, 'triangle', 210 * pitch, 88, 0.065, 0.16 * g);
    this.noiseBurst(ctx, t, 'bandpass', 2100 * pitch, 2.8, 0.045, 0.12 * g);
  }

  private synthBuildHammer(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.9 + Math.random() * 0.2;
    this.tone(ctx, t, 'triangle', 245 * pitch, 105, 0.075, 0.24 * g);
    this.noiseBurst(ctx, t, 'bandpass', 1550 * pitch, 3.0, 0.045, 0.16 * g);
  }

  /* ==================== JAPANESE COMBAT SOUNDS ==================== */

  private synthArrowFired(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Yumi bowstring twang + arrow flight
    this.tone(ctx, t, 'triangle', 340, 145, 0.085, 0.15 * g);
    this.noiseBurst(ctx, t + 0.01, 'bandpass', 2500, 2.2, 0.12, 0.18 * g, 950);
  }

  private synthShurikenFired(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.94 + Math.random() * 0.14;
    // Fast twin metallic shuriken zip
    this.noiseBurst(ctx, t, 'bandpass', 4200 * pitch, 4.2, 0.065, 0.16 * g, 2400);
    this.tone(ctx, t, 'sine', 2400 * pitch, 1700 * pitch, 0.055, 0.09 * g);
  }

  private synthMusketFired(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const pitch = 0.92 + Math.random() * 0.16;
    // Teppo matchlock black-powder crack + smoke puff
    this.tone(ctx, t, 'triangle', 250 * pitch, 64, 0.075, 0.3 * g);
    this.noiseBurst(ctx, t, 'bandpass', 2300 * pitch, 1.3, 0.11, 0.34 * g, 520);
  }

  private synthOzutsuFired(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Heavy Ozutsu siege cannon deep thump & black-powder boom
    this.synthTaikoDrum(ctx, t, 145, 32, 0.48, 0.44 * g);
    this.tone(ctx, t, 'sawtooth', 180, 48, 0.24, 0.22 * g, 680);
    this.noiseBurst(ctx, t, 'lowpass', 1350, 0.85, 0.44, 0.38 * g, 160);
    this.noiseBurst(ctx, t, 'bandpass', 2200, 1.8, 0.1, 0.2 * g, 850);
  }

  private synthKatanaHit(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const p = 0.9 + Math.random() * 0.22;
    // Crisp Katana steel clash & metallic shimmer
    this.tone(ctx, t, 'sine', 1620 * p, 1180 * p, 0.12, 0.15 * g);
    this.tone(ctx, t, 'triangle', 2680 * p, 2120 * p, 0.08, 0.09 * g, 4200);
    this.noiseBurst(ctx, t, 'bandpass', 3400 * p, 3.0, 0.08, 0.18 * g);
  }

  private synthIaidoCrit(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Crisp metallic Iaido blade draw/slice sweep (1800 -> 4200 Hz) + punchy low Taiko impact thump (130 -> 48 Hz)
    this.noiseBurst(ctx, t, 'bandpass', 1800, 4.2, 0.14, 0.28 * g, 4200);
    this.tone(ctx, t + 0.012, 'sine', 2950, 3850, 0.14, 0.14 * g);
    this.synthTaikoDrum(ctx, t + 0.02, 130, 48, 0.24, 0.36 * g);
  }

  private synthChargeImpact(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Heavy Taiko war-drum boom + filtered noise crunch
    this.synthTaikoDrum(ctx, t, 145, 36, 0.38, 0.42 * g);
    this.noiseBurst(ctx, t, 'lowpass', 1400, 1.1, 0.22, 0.30 * g, 240);
    this.noiseBurst(ctx, t + 0.01, 'bandpass', 950, 1.8, 0.14, 0.20 * g, 380);
  }

  private synthParryClash(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const p = 0.96 + Math.random() * 0.08;
    // Ringing Katana steel parry clang (2350 Hz & 3680 Hz with 0.18s metallic ring)
    this.tone(ctx, t, 'triangle', 2350 * p, 2290 * p, 0.18, 0.18 * g);
    this.tone(ctx, t, 'sine', 3680 * p, 3590 * p, 0.18, 0.14 * g);
    this.tone(ctx, t, 'sine', 5120 * p, 4950 * p, 0.09, 0.06 * g);
    this.noiseBurst(ctx, t, 'bandpass', 4200 * p, 3.8, 0.035, 0.16 * g);
  }

  private synthSmokeDash(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Fast paper-smoke whoosh + sharp wooden Hyoshigi clack
    this.noiseBurst(ctx, t, 'bandpass', 900, 1.4, 0.18, 0.24 * g, 2800);
    this.tone(ctx, t, 'triangle', 1480, 920, 0.035, 0.18 * g);
    this.noiseBurst(ctx, t, 'bandpass', 2600, 4.5, 0.025, 0.20 * g);
  }

  private synthFireArrowFired(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Crisp bow release twang + short flame whoosh
    this.tone(ctx, t, 'triangle', 360, 150, 0.085, 0.16 * g);
    this.noiseBurst(ctx, t + 0.01, 'bandpass', 1400, 1.4, 0.18, 0.24 * g, 420);
    this.noiseBurst(ctx, t + 0.015, 'bandpass', 2800, 2.2, 0.11, 0.14 * g, 1100);
  }

  private synthWarCry(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Resonant Horagai conch horn + deep Taiko double-beat
    this.synthTaikoDrum(ctx, t, 132, 46, 0.22, 0.34 * g);
    this.synthTaikoDrum(ctx, t + 0.14, 142, 44, 0.34, 0.38 * g);
    this.tone(ctx, t + 0.04, 'sawtooth', 174.61, 196.0, 0.42, 0.18 * g, 720);
    this.tone(ctx, t + 0.05, 'triangle', 349.23, 392.0, 0.38, 0.10 * g, 1100);
  }

  private synthHealPulse(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Delicate Kagura Suzu ritual bells (shimmering high pentatonic chime cluster)
    const suzuNotes = [1174.66, 1318.51, 1567.98, 1760.0];
    this.noiseBurst(ctx, t, 'bandpass', 3200, 2.4, 0.12, 0.06 * g, 1800);
    for (let i = 0; i < suzuNotes.length; i++) {
      const start = t + i * 0.045;
      const freq = suzuNotes[i]!;
      this.tone(ctx, start, 'sine', freq, freq * 0.996, 0.38, 0.12 * g);
      this.tone(ctx, start, 'sine', freq * 2.71, freq * 2.7, 0.24, 0.06 * g);
    }
  }

  private synthProjectileHit(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 165, 65, 0.09, 0.22 * g);
    this.noiseBurst(ctx, t, 'lowpass', 1200, 1.0, 0.06, 0.16 * g);
  }

  private synthBoulderHit(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 110, 32, 0.48, 0.45 * g);
    this.tone(ctx, t + 0.03, 'triangle', 145, 45, 0.35, 0.25 * g);
    this.noiseBurst(ctx, t, 'lowpass', 580, 0.8, 0.48, 0.38 * g, 160);
    this.noiseBurst(ctx, t + 0.04, 'bandpass', 1400, 1.4, 0.26, 0.2 * g, 500);
  }

  /* ==================== CLAN & CEREMONIAL CUES ==================== */

  private synthBuildingComplete(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Warm bronze Bonsho temple bell + Koto fifth
    this.synthBonshoBell(ctx, t, 293.66, 0.95, 0.24 * g);
    this.synthKotoPluck(ctx, t + 0.08, 440.0, 0.42, 0.18 * g);
    this.synthKotoPluck(ctx, t + 0.18, 587.33, 0.52, 0.2 * g);
  }

  private synthBuildingDestroyed(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.synthTaikoDrum(ctx, t, 96, 28, 0.85, 0.42 * g);
    this.noiseBurst(ctx, t, 'lowpass', 420, 0.7, 0.9, 0.38 * g, 110);
    this.noiseBurst(ctx, t + 0.12, 'bandpass', 950, 1.8, 0.42, 0.2 * g, 350);
  }

  private synthUnitTrained(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Crisp pentatonic Koto cue
    this.synthKotoPluck(ctx, t, 392.0, 0.28, 0.18 * g);
    this.synthKotoPluck(ctx, t + 0.09, 587.33, 0.36, 0.2 * g);
  }

  private synthUnitDied(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.tone(ctx, t, 'sine', 150, 58, 0.24, 0.22 * g);
    this.noiseBurst(ctx, t, 'lowpass', 650, 1.0, 0.18, 0.14 * g, 180);
  }

  private synthAgeUpFanfare(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Ascending pentatonic Koto flourish + resonant Taiko roll + Bonsho temple bell
    const notes = [
      { freq: 293.66, offset: 0.0, dur: 0.42 },
      { freq: 329.63, offset: 0.12, dur: 0.42 },
      { freq: 392.0, offset: 0.24, dur: 0.45 },
      { freq: 440.0, offset: 0.36, dur: 0.48 },
      { freq: 493.88, offset: 0.48, dur: 0.52 },
      { freq: 587.33, offset: 0.64, dur: 1.05 },
    ];
    this.synthTaikoDrum(ctx, t, 125, 48, 0.35, 0.3 * g);
    this.synthTaikoDrum(ctx, t + 0.32, 138, 52, 0.35, 0.32 * g);
    this.synthTaikoDrum(ctx, t + 0.62, 115, 38, 0.65, 0.42 * g);

    for (const n of notes) {
      this.synthKotoPluck(ctx, t + n.offset, n.freq, n.dur, 0.22 * g);
    }
    this.synthBonshoBell(ctx, t + 0.64, 293.66, 1.6, 0.28 * g);
    this.synthShakuhachiNote(ctx, t + 0.66, 587.33, 587.33, 0.95, 0.14 * g);
  }

  private synthTechResearched(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Shimmering 4-note Koto arpeggio
    this.synthKotoPluck(ctx, t, 587.33, 0.38, 0.18 * g);
    this.synthKotoPluck(ctx, t + 0.08, 659.25, 0.4, 0.18 * g);
    this.synthKotoPluck(ctx, t + 0.16, 783.99, 0.46, 0.2 * g);
    this.synthKotoPluck(ctx, t + 0.24, 880.0, 0.6, 0.22 * g);
  }

  private synthTaikoWarning(g: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Urgent deep Taiko war drum cadence + Horagai war conch swell
    this.synthTaikoDrum(ctx, t, 128, 42, 0.38, 0.42 * g);
    this.synthTaikoDrum(ctx, t + 0.22, 134, 44, 0.38, 0.38 * g);
    this.synthTaikoDrum(ctx, t + 0.44, 120, 38, 0.52, 0.46 * g);
    this.tone(ctx, t + 0.08, 'sawtooth', 146.83, 164.81, 0.55, 0.16 * g, 640);
    this.tone(ctx, t + 0.5, 'sawtooth', 196.0, 185.0, 0.65, 0.18 * g, 720);
  }

  private synthYokaiOniSlam(g: number, isQuake: boolean): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.synthTaikoDrum(ctx, t, isQuake ? 112 : 138, isQuake ? 32 : 44, isQuake ? 0.55 : 0.3, (isQuake ? 0.52 : 0.34) * g);
    this.noiseBurst(ctx, t, 'lowpass', isQuake ? 780 : 1100, 1.4, isQuake ? 0.38 : 0.2, 0.32 * g, 240);
  }

  private synthYokaiTenguGale(g: number, isCyclone: boolean): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.noiseBurst(ctx, t, 'bandpass', isCyclone ? 1400 : 2400, isCyclone ? 2.2 : 4.2, isCyclone ? 0.42 : 0.2, 0.28 * g, isCyclone ? 420 : 880);
    this.tone(ctx, t, 'triangle', isCyclone ? 680 : 980, isCyclone ? 260 : 420, isCyclone ? 0.34 : 0.16, 0.16 * g);
  }

  private synthYokaiKitsuneFire(g: number, isCurse: boolean): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.synthKotoPluck(ctx, t, isCurse ? 659.25 : 783.99, 0.32, 0.18 * g);
    this.synthKotoPluck(ctx, t + 0.05, isCurse ? 880.0 : 1174.66, 0.36, 0.16 * g);
    this.noiseBurst(ctx, t, 'bandpass', 1800, 2.4, isCurse ? 0.34 : 0.2, 0.18 * g, 3600);
  }

  private synthYokaiKappaBite(g: number, isGrab: boolean): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    // Wet river-water splash + snappy jaws crunch
    this.noiseBurst(ctx, t, 'bandpass', isGrab ? 1350 : 1650, 2.0, isGrab ? 0.26 : 0.14, (isGrab ? 0.32 : 0.22) * g, 520);
    this.tone(ctx, t + 0.02, 'sawtooth', isGrab ? 240 : 320, 92, isGrab ? 0.16 : 0.1, (isGrab ? 0.26 : 0.18) * g, 720);
  }

  /* ==================== AMBIENT JAPANESE WIND & FURIN CHIMES ==================== */

  private startAmbientLoop(): void {
    if (!this.ctx || !this.ambientGain || !this.noiseBuffer || this.ambientRunning) return;
    try {
      const ctx = this.ctx;
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = this.noiseBuffer;
      windSrc.loop = true;

      const windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 320;
      windFilter.Q.value = 1.5;

      const windLfo = ctx.createOscillator();
      windLfo.type = 'sine';
      windLfo.frequency.value = 0.08;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 120;
      windLfo.connect(lfoGain);
      lfoGain.connect(windFilter.frequency);

      const windGain = ctx.createGain();
      windGain.gain.value = 0.34;

      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(this.ambientGain);

      windSrc.start();
      windLfo.start();

      this.ambientNodes.push(windSrc, windLfo, lfoGain, windFilter, windGain);
      this.ambientRunning = true;
      this.scheduleNextFurinChime();
    } catch {
      // ignore
    }
  }

  private scheduleNextFurinChime(): void {
    if (this.chimeTimerId !== null) {
      window.clearTimeout(this.chimeTimerId);
    }
    const delayMs = 4800 + Math.random() * 8200;
    this.chimeTimerId = window.setTimeout(() => {
      if (this.ambientEnabled && !this.muted && this.ctx && this.ctx.state === 'running') {
        if (Math.random() < 0.55) {
          this.synthDistantFurinChime();
        } else {
          this.synthDistantBird();
        }
      }
      if (this.ambientRunning) {
        this.scheduleNextFurinChime();
      }
    }, delayMs);
  }

  private synthDistantFurinChime(): void {
    if (!this.ctx || !this.ambientGain) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const notes = [1174.66, 1318.51, 1567.98, 1760.0];
    const count = 1 + Math.floor(Math.random() * 2);

    for (let i = 0; i < count; i++) {
      const start = t + i * (0.24 + Math.random() * 0.18);
      const freq = notes[Math.floor(Math.random() * notes.length)] ?? 1318.51;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freq, start);
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2.71, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.045, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.85);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(this.ambientGain);

      osc1.start(start);
      osc2.start(start);
      osc1.stop(start + 0.9);
      osc2.stop(start + 0.9);
    }
  }

  private synthDistantBird(): void {
    if (!this.ctx || !this.ambientGain) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const chirps = 2 + Math.floor(Math.random() * 2);
    const baseFreq = 2100 + Math.random() * 950;

    for (let i = 0; i < chirps; i++) {
      const start = t + i * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, start);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.3, start + 0.05);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.94, start + 0.095);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.048, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.1);

      osc.connect(gain);
      gain.connect(this.ambientGain);
      osc.start(start);
      osc.stop(start + 0.12);
    }
  }

  private terracottaEyeStep = 0;

  private synthTerracottaEyeIgnite(gainLevel: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const step = this.terracottaEyeStep++ % 10;
    const freq = KOTO_SCALE[Math.min(KOTO_SCALE.length - 1, Math.floor(step * 0.9))]! * (step >= 8 ? 2.0 : 1.5);

    // Crisp stone-awakening metallic chime + golden ignite shimmer
    const osc = ctx.createOscillator();
    const harm = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq * 0.92, t);
    osc.frequency.exponentialRampToValueAtTime(freq, t + 0.045);
    harm.type = 'sine';
    harm.frequency.setValueAtTime(freq * 2.01, t);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16 * gainLevel, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);

    osc.connect(g);
    harm.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    harm.start(t);
    osc.stop(t + 0.36);
    harm.stop(t + 0.36);
  }

  private synthSolarBeam(gainLevel: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1180, t);
    osc.frequency.exponentialRampToValueAtTime(220, t + 0.42);
    sub.type = 'sine';
    sub.frequency.setValueAtTime(180, t);
    sub.frequency.exponentialRampToValueAtTime(52, t + 0.45);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(3400, t);
    filter.frequency.exponentialRampToValueAtTime(480, t + 0.44);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22 * gainLevel, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    osc.start(t);
    sub.start(t);
    osc.stop(t + 0.48);
    sub.stop(t + 0.48);
  }
}
