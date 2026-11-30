use bevy::audio::{PlaybackMode, Volume};
use bevy::prelude::*;
use std::f32::consts::TAU;

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
pub enum SoundKind {
    Musket,
    Cannon,
    Impact,
    Melee,
    AgeUp,
    Shipment,
    Build,
    Click,
    Error,
    Treasure,
    Train,
    Collapse,
}

#[derive(Resource)]
pub struct SoundBank {
    pub musket: Handle<AudioSource>,
    pub cannon: Handle<AudioSource>,
    pub impact: Handle<AudioSource>,
    pub melee: Handle<AudioSource>,
    pub age_up: Handle<AudioSource>,
    pub shipment: Handle<AudioSource>,
    pub build: Handle<AudioSource>,
    pub click: Handle<AudioSource>,
    pub error: Handle<AudioSource>,
    pub treasure: Handle<AudioSource>,
    pub train: Handle<AudioSource>,
    pub collapse: Handle<AudioSource>,
    pub cooldowns: [f32; 12],
}

fn encode_wav_i16(samples: &[f32], sample_rate: u32) -> Vec<u8> {
    let data_bytes = (samples.len() * 2) as u32;
    let mut out = Vec::with_capacity(44 + data_bytes as usize);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + data_bytes).to_le_bytes());
    out.extend_from_slice(b"WAVE");
    out.extend_from_slice(b"fmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes()); // PCM
    out.extend_from_slice(&1u16.to_le_bytes()); // Mono
    out.extend_from_slice(&sample_rate.to_le_bytes());
    out.extend_from_slice(&(sample_rate * 2).to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data_bytes.to_le_bytes());
    for &s in samples {
        let clamped = (s.clamp(-1.0, 1.0) * 32767.0) as i16;
        out.extend_from_slice(&clamped.to_le_bytes());
    }
    out
}

fn hash_noise(i: usize, seed: u32) -> f32 {
    let mut x = (i as u32).wrapping_mul(747796405).wrapping_add(2891336453).wrapping_add(seed);
    x = ((x >> ((x >> 28).wrapping_add(4))) ^ x).wrapping_mul(277803737);
    x = (x >> 22) ^ x;
    (x as f32 / u32::MAX as f32) * 2.0 - 1.0
}

fn make_source(assets: &mut Assets<AudioSource>, samples: &[f32], sr: u32) -> Handle<AudioSource> {
    let bytes = encode_wav_i16(samples, sr);
    assets.add(AudioSource {
        bytes: bytes.into(),
    })
}

pub fn init_sound_bank(mut commands: Commands, mut audio_assets: ResMut<Assets<AudioSource>>) {
    let sr = 44100u32;
    let srf = sr as f32;

    // 1. Layered black-powder Musket Volley (sharp crack + body punch + rolling valley echo)
    let musket = {
        let len = (srf * 0.42) as usize;
        let mut buf = vec![0.0f32; len];
        let mut lp = 0.0f32;
        for i in 0..len {
            let t = i as f32 / srf;
            let n = hash_noise(i, 11);
            lp = lp * 0.84 + n * 0.16;
            let crack = n * (-t * 72.0).exp() * 0.95;
            let punch = (TAU * (155.0 - 80.0 * t) * t).sin() * (-t * 28.0).exp() * 0.55;
            let tail = lp * (-t * 9.5).exp() * 0.48;
            buf[i] = (crack + punch + tail).tanh() * 0.85;
        }
        make_source(&mut audio_assets, &buf, sr)
    };

    // 2. Heavy 18th-century Falconet Cannon Boom (sub-bass thump + iron ring + rolling thunder)
    let cannon = {
        let len = (srf * 1.15) as usize;
        let mut buf = vec![0.0f32; len];
        let mut lp = 0.0f32;
        let mut lp2 = 0.0f32;
        for i in 0..len {
            let t = i as f32 / srf;
            let n = hash_noise(i, 37);
            lp = lp * 0.91 + n * 0.09;
            lp2 = lp2 * 0.97 + lp * 0.03;
            let sub = (TAU * (62.0 * (-t * 1.8).exp() + 26.0) * t).sin() * (-t * 3.8).exp() * 0.95;
            let blast = n * (-t * 22.0).exp() * 0.82;
            let rumble = lp2 * (-t * 2.2).exp() * 1.35;
            buf[i] = (sub + blast + rumble).tanh() * 0.92;
        }
        make_source(&mut audio_assets, &buf, sr)
    };

    // 3. Cannonball Impact / Timber & Masonry Explosion
    let impact = {
        let len = (srf * 0.72) as usize;
        let mut buf = vec![0.0f32; len];
        let mut lp = 0.0f32;
        for i in 0..len {
            let t = i as f32 / srf;
            let n = hash_noise(i, 89);
            lp = lp * 0.88 + n * 0.12;
            let thud = (TAU * 75.0 * t).sin() * (-t * 11.0).exp() * 0.72;
            let debris = n * (-t * 14.0).exp() * (0.5 + 0.5 * (t * 48.0).sin().abs()) * 0.65;
            buf[i] = (thud + lp * (-t * 4.5).exp() * 0.9 + debris).tanh() * 0.85;
        }
        make_source(&mut audio_assets, &buf, sr)
    };

    // 4. Steel Sabre / Pike Clash
    let melee = {
        let len = (srf * 0.22) as usize;
        let mut buf = vec![0.0f32; len];
        for i in 0..len {
            let t = i as f32 / srf;
            let ring = (TAU * 1480.0 * t).sin() * 0.35
                + (TAU * 2310.0 * t).sin() * 0.25
                + (TAU * 3690.0 * t).sin() * 0.18;
            let scrape = hash_noise(i, 53) * (-t * 45.0).exp() * 0.4;
            buf[i] = (ring * (-t * 18.0).exp() + scrape) * 0.7;
        }
        make_source(&mut audio_assets, &buf, sr)
    };

    // 5. Royal Brass Fanfare (Age Up)
    let age_up = {
        let len = (srf * 1.15) as usize;
        let mut buf = vec![0.0f32; len];
        let notes = [(0.0, 293.66), (0.18, 369.99), (0.36, 440.0), (0.56, 587.33)];
        for i in 0..len {
            let t = i as f32 / srf;
            let mut acc = 0.0f32;
            for &(start, freq) in &notes {
                if t >= start {
                    let dt = t - start;
                    let env = (dt * 26.0).min(1.0) * (-dt * 2.8).exp();
                    // Warm brass harmonics
                    let sig = (TAU * freq * dt).sin() * 0.6
                        + (TAU * freq * 2.0 * dt).sin() * 0.28
                        + (TAU * freq * 3.0 * dt).sin() * 0.12;
                    acc += sig * env;
                }
            }
            buf[i] = (acc * 0.45).tanh();
        }
        make_source(&mut audio_assets, &buf, sr)
    };

    // 6. Home City Shipment Horn
    let shipment = {
        let len = (srf * 0.85) as usize;
        let mut buf = vec![0.0f32; len];
        for i in 0..len {
            let t = i as f32 / srf;
            let env = (t * 18.0).min(1.0) * (-t * 2.4).exp();
            let f1 = if t < 0.26 { 392.0 } else { 523.25 };
            let sig = (TAU * f1 * t).sin() * 0.6 + (TAU * f1 * 2.0 * t).sin() * 0.25 + (TAU * f1 * 1.5 * t).sin() * 0.2;
            buf[i] = (sig * env * 0.65).tanh();
        }
        make_source(&mut audio_assets, &buf, sr)
    };

    // 7. Timber Construction Hammer
    let build = {
        let len = (srf * 0.20) as usize;
        let mut buf = vec![0.0f32; len];
        for i in 0..len {
            let t = i as f32 / srf;
            let knock = (TAU * 210.0 * t).sin() * (-t * 36.0).exp() * 0.65
                + hash_noise(i, 7) * (-t * 60.0).exp() * 0.35;
            buf[i] = knock * 0.7;
        }
        make_source(&mut audio_assets, &buf, sr)
    };

    // 8. Tactile Brass UI Click
    let click = {
        let len = (srf * 0.07) as usize;
        let mut buf = vec![0.0f32; len];
        for i in 0..len {
            let t = i as f32 / srf;
            buf[i] = ((TAU * 820.0 * t).sin() * 0.45 + (TAU * 1240.0 * t).sin() * 0.25) * (-t * 65.0).exp();
        }
        make_source(&mut audio_assets, &buf, sr)
    };

    // 9. Error Low Thump
    let error = {
        let len = (srf * 0.22) as usize;
        let mut buf = vec![0.0f32; len];
        for i in 0..len {
            let t = i as f32 / srf;
            buf[i] = ((TAU * 155.0 * t).sin() + 0.5 * (TAU * 116.0 * t).sin()) * (-t * 14.0).exp() * 0.45;
        }
        make_source(&mut audio_assets, &buf, sr)
    };

    // 10. Treasure Chime
    let treasure = {
        let len = (srf * 0.55) as usize;
        let mut buf = vec![0.0f32; len];
        for i in 0..len {
            let t = i as f32 / srf;
            let n1 = (TAU * 880.0 * t).sin() * (-t * 8.0).exp();
            let n2 = if t > 0.08 { (TAU * 1108.73 * (t - 0.08)).sin() * (-(t - 0.08) * 7.0).exp() } else { 0.0 };
            let n3 = if t > 0.16 { (TAU * 1318.51 * (t - 0.16)).sin() * (-(t - 0.16) * 5.0).exp() } else { 0.0 };
            buf[i] = (n1 + n2 + n3) * 0.32;
        }
        make_source(&mut audio_assets, &buf, sr)
    };

    // 11. Snare Drum Ready (Unit Trained)
    let train = {
        let len = (srf * 0.28) as usize;
        let mut buf = vec![0.0f32; len];
        for i in 0..len {
            let t = i as f32 / srf;
            let hit1 = (hash_noise(i, 3) * 0.6 + (TAU * 190.0 * t).sin() * 0.4) * (-t * 32.0).exp();
            let hit2 = if t > 0.10 {
                let dt = t - 0.10;
                (hash_noise(i, 9) * 0.65 + (TAU * 215.0 * dt).sin() * 0.45) * (-dt * 28.0).exp()
            } else {
                0.0
            };
            buf[i] = (hit1 * 0.65 + hit2 * 0.8).tanh() * 0.65;
        }
        make_source(&mut audio_assets, &buf, sr)
    };

    // 12. Building Collapse Crumble
    let collapse = {
        let len = (srf * 1.1) as usize;
        let mut buf = vec![0.0f32; len];
        let mut lp = 0.0f32;
        for i in 0..len {
            let t = i as f32 / srf;
            let n = hash_noise(i, 121);
            lp = lp * 0.90 + n * 0.10;
            let burst = (t * 14.0).sin().abs().powf(0.6);
            let sub = (TAU * 48.0 * t).sin() * (-t * 2.5).exp() * 0.7;
            buf[i] = ((lp * 1.2 + n * 0.35 * burst) * (-t * 2.1).exp() + sub).tanh() * 0.85;
        }
        make_source(&mut audio_assets, &buf, sr)
    };

    commands.insert_resource(SoundBank {
        musket,
        cannon,
        impact,
        melee,
        age_up,
        shipment,
        build,
        click,
        error,
        treasure,
        train,
        collapse,
        cooldowns: [0.0; 12],
    });
}

pub fn tick_sound_cooldowns(time: Res<Time>, mut bank: ResMut<SoundBank>) {
    let dt = time.delta_secs();
    for c in &mut bank.cooldowns {
        if *c > 0.0 {
            *c = (*c - dt).max(0.0);
        }
    }
}

pub fn play_sfx(commands: &mut Commands, bank: &mut SoundBank, kind: SoundKind, vol: f32) {
    let idx = kind as usize;
    if bank.cooldowns[idx] > 0.0 {
        return;
    }
    bank.cooldowns[idx] = match kind {
        SoundKind::Musket => 0.055,
        SoundKind::Cannon => 0.09,
        SoundKind::Impact => 0.08,
        SoundKind::Melee => 0.09,
        _ => 0.04,
    };
    let handle = match kind {
        SoundKind::Musket => bank.musket.clone(),
        SoundKind::Cannon => bank.cannon.clone(),
        SoundKind::Impact => bank.impact.clone(),
        SoundKind::Melee => bank.melee.clone(),
        SoundKind::AgeUp => bank.age_up.clone(),
        SoundKind::Shipment => bank.shipment.clone(),
        SoundKind::Build => bank.build.clone(),
        SoundKind::Click => bank.click.clone(),
        SoundKind::Error => bank.error.clone(),
        SoundKind::Treasure => bank.treasure.clone(),
        SoundKind::Train => bank.train.clone(),
        SoundKind::Collapse => bank.collapse.clone(),
    };
    commands.spawn((
        AudioPlayer::new(handle),
        PlaybackSettings {
            mode: PlaybackMode::Despawn,
            volume: Volume::Linear(vol.clamp(0.0, 1.0)),
            ..default()
        },
    ));
}
