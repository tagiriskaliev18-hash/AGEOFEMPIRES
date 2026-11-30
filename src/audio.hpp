#pragma once
// ============================================================================
// AGE OF EMPIRES III: REMASTERED NATIVE 3D DEMO — Procedural PCM Sound Engine
// Win32 native waveOut (winmm.dll) on Windows, SDL2 Audio on Linux. Zero WAVs!
// ============================================================================
#include <cstdint>
#include <cmath>
#include <vector>
#include <mutex>
#include <atomic>
#include <algorithm>

#ifdef _WIN32
  #ifndef WIN32_LEAN_AND_MEAN
    #define WIN32_LEAN_AND_MEAN
  #endif
  #include <windows.h>
  #include <mmsystem.h>
#else
  #include <SDL2/SDL.h>
#endif

namespace aoe {

enum class SoundId {
    Click,
    Order,
    AttackDrum,
    Musket,
    Crackshot,
    Cannon,
    Explosion,
    Melee,
    Gather,
    Build,
    ShipmentReady,
    ShipmentArrive,
    AgeUp,
    Treasure,
    Alert,
    Bell,
    Victory,
    Defeat,
    Error
};

class NativeAudio {
public:
    static constexpr int SAMPLE_RATE = 22050;

    bool enabled = true;

    void init() {
        if (initialized_) return;
        initialized_ = true;
#ifdef _WIN32
        WAVEFORMATEX wf{};
        wf.wFormatTag = WAVE_FORMAT_PCM;
        wf.nChannels = 1;
        wf.nSamplesPerSec = SAMPLE_RATE;
        wf.wBitsPerSample = 16;
        wf.nBlockAlign = 2;
        wf.nAvgBytesPerSec = SAMPLE_RATE * 2;
        if (waveOutOpen(&hwo_, WAVE_MAPPER, &wf,
                        reinterpret_cast<DWORD_PTR>(&winCallback),
                        reinterpret_cast<DWORD_PTR>(this),
                        CALLBACK_FUNCTION) == MMSYSERR_NOERROR) {
            winReady_ = true;
            for (int i = 0; i < NUM_BUFS; ++i) {
                std::memset(&hdrs_[i], 0, sizeof(WAVEHDR));
                hdrs_[i].lpData = reinterpret_cast<LPSTR>(bufs_[i]);
                hdrs_[i].dwBufferLength = BUF_SAMPLES * sizeof(int16_t);
                waveOutPrepareHeader(hwo_, &hdrs_[i], sizeof(WAVEHDR));
                fillAndSubmit(i);
            }
        }
#else
        if (SDL_WasInit(SDL_INIT_AUDIO) == 0) {
            if (SDL_InitSubSystem(SDL_INIT_AUDIO) != 0) return;
        }
        SDL_AudioSpec want{}, have{};
        want.freq = SAMPLE_RATE;
        want.format = AUDIO_S16LSB;
        want.channels = 1;
        want.samples = 512;
        want.userdata = this;
        want.callback = &sdlCallback;
        dev_ = SDL_OpenAudioDevice(nullptr, 0, &want, &have, 0);
        if (dev_ != 0) SDL_PauseAudioDevice(dev_, 0);
#endif
    }

    void shutdown() {
        if (!initialized_) return;
        closing_.store(true);
#ifdef _WIN32
        if (winReady_) {
            waveOutReset(hwo_);
            for (int i = 0; i < NUM_BUFS; ++i) {
                waveOutUnprepareHeader(hwo_, &hdrs_[i], sizeof(WAVEHDR));
            }
            waveOutClose(hwo_);
            winReady_ = false;
        }
#else
        if (dev_ != 0) {
            SDL_CloseAudioDevice(dev_);
            dev_ = 0;
        }
#endif
        initialized_ = false;
    }

    void play(SoundId id, float vol = 1.0f) {
        if (!enabled || !initialized_) return;
        std::lock_guard<std::mutex> lk(mtx_);
        if (voices_.size() > 28) return;

        auto pushNote = [&](float freq0, float freq1, float durSec, float amp, float delaySec, int waveType) {
            Voice v{};
            v.freq0 = freq0;
            v.freq1 = freq1;
            v.dur = std::max(0.02f, durSec);
            v.amp = amp * vol * 0.35f;
            v.delay = delaySec;
            v.wave = waveType; // 0 sine, 1 tri, 2 saw, 3 noise-lp, 4 noise-bp
            voices_.push_back(v);
        };

        switch (id) {
            case SoundId::Click:
                pushNote(620, 460, 0.045f, 0.45f, 0.0f, 1);
                break;
            case SoundId::Order:
                pushNote(440, 587, 0.08f, 0.45f, 0.0f, 1);
                break;
            case SoundId::AttackDrum:
                pushNote(190, 95, 0.08f, 0.65f, 0.0f, 3);
                pushNote(175, 85, 0.11f, 0.72f, 0.095f, 3);
                break;
            case SoundId::Musket: {
                float j = 0.9f + (nextRand() * 0.2f);
                pushNote(260 * j, 65, 0.09f, 0.65f, 0.0f, 1);
                pushNote(1800 * j, 900, 0.14f, 0.8f, 0.0f, 4);
                break;
            }
            case SoundId::Crackshot:
                pushNote(520, 90, 0.22f, 0.75f, 0.0f, 2);
                pushNote(2200, 1200, 0.26f, 0.95f, 0.0f, 4);
                break;
            case SoundId::Cannon:
                pushNote(120, 32, 0.42f, 1.0f, 0.0f, 0);
                pushNote(420, 140, 0.45f, 0.95f, 0.0f, 3);
                break;
            case SoundId::Explosion:
                pushNote(95, 28, 0.48f, 0.95f, 0.0f, 1);
                pushNote(360, 110, 0.52f, 0.95f, 0.0f, 3);
                break;
            case SoundId::Melee:
                pushNote(980, 520, 0.08f, 0.45f, 0.0f, 1);
                pushNote(2200, 1400, 0.06f, 0.4f, 0.0f, 4);
                break;
            case SoundId::Gather:
                pushNote(320, 140, 0.055f, 0.35f, 0.0f, 1);
                break;
            case SoundId::Build:
                pushNote(240, 160, 0.065f, 0.35f, 0.0f, 2);
                break;
            case SoundId::ShipmentReady:
                pushNote(392.0f, 392.0f, 0.14f, 0.6f, 0.00f, 2);
                pushNote(523.2f, 523.2f, 0.14f, 0.6f, 0.14f, 2);
                pushNote(659.3f, 659.3f, 0.32f, 0.7f, 0.28f, 2);
                break;
            case SoundId::ShipmentArrive:
                pushNote(392.0f, 392.0f, 0.12f, 0.65f, 0.00f, 2);
                pushNote(493.9f, 493.9f, 0.12f, 0.65f, 0.12f, 2);
                pushNote(587.3f, 587.3f, 0.12f, 0.65f, 0.24f, 2);
                pushNote(784.0f, 784.0f, 0.35f, 0.75f, 0.36f, 2);
                break;
            case SoundId::AgeUp:
                pushNote(261.6f, 261.6f, 0.14f, 0.7f, 0.00f, 2);
                pushNote(329.6f, 329.6f, 0.14f, 0.7f, 0.14f, 2);
                pushNote(392.0f, 392.0f, 0.14f, 0.7f, 0.28f, 2);
                pushNote(523.2f, 523.2f, 0.14f, 0.75f, 0.42f, 2);
                pushNote(659.3f, 659.3f, 0.42f, 0.85f, 0.56f, 2);
                break;
            case SoundId::Treasure:
                pushNote(523.2f, 523.2f, 0.09f, 0.55f, 0.00f, 1);
                pushNote(659.3f, 659.3f, 0.09f, 0.55f, 0.08f, 1);
                pushNote(784.0f, 784.0f, 0.09f, 0.6f, 0.16f, 1);
                pushNote(1046.5f, 1046.5f, 0.28f, 0.65f, 0.24f, 1);
                break;
            case SoundId::Alert:
                pushNote(440.0f, 440.0f, 0.12f, 0.6f, 0.00f, 2);
                pushNote(349.2f, 349.2f, 0.14f, 0.6f, 0.14f, 2);
                pushNote(440.0f, 440.0f, 0.18f, 0.65f, 0.30f, 2);
                break;
            case SoundId::Bell:
                pushNote(523.2f, 522.0f, 0.85f, 0.7f, 0.0f, 0);
                pushNote(1046.5f, 1045.0f, 0.55f, 0.4f, 0.0f, 0);
                pushNote(523.2f, 522.0f, 0.75f, 0.6f, 0.32f, 0);
                break;
            case SoundId::Victory:
                pushNote(261.6f, 261.6f, 0.15f, 0.75f, 0.00f, 2);
                pushNote(329.6f, 329.6f, 0.15f, 0.75f, 0.15f, 2);
                pushNote(392.0f, 392.0f, 0.15f, 0.75f, 0.30f, 2);
                pushNote(523.2f, 523.2f, 0.15f, 0.8f, 0.45f, 2);
                pushNote(784.0f, 784.0f, 0.55f, 0.9f, 0.60f, 2);
                break;
            case SoundId::Defeat:
                pushNote(392.0f, 392.0f, 0.22f, 0.7f, 0.00f, 2);
                pushNote(349.2f, 349.2f, 0.22f, 0.7f, 0.24f, 2);
                pushNote(311.1f, 311.1f, 0.22f, 0.7f, 0.48f, 2);
                pushNote(261.6f, 261.6f, 0.55f, 0.75f, 0.72f, 2);
                break;
            case SoundId::Error:
                pushNote(170.0f, 125.0f, 0.16f, 0.55f, 0.0f, 2);
                break;
        }
    }

private:
    struct Voice {
        float freq0, freq1, dur, amp, delay;
        float t = 0.0f;
        float phase = 0.0f;
        float lp = 0.0f;
        int wave = 0;
    };

    std::vector<Voice> voices_;
    std::mutex mtx_;
    std::atomic<bool> closing_{false};
    bool initialized_ = false;
    uint32_t rng_ = 0x17761805u;

    float nextRand() {
        rng_ = rng_ * 1664525u + 1013904223u;
        return static_cast<float>(rng_ >> 8) / 16777216.0f;
    }

    void mixSamples(int16_t* out, int count) {
        std::lock_guard<std::mutex> lk(mtx_);
        const float dt = 1.0f / static_cast<float>(SAMPLE_RATE);
        for (int i = 0; i < count; ++i) {
            float acc = 0.0f;
            for (size_t v = 0; v < voices_.size(); ) {
                Voice& vc = voices_[v];
                if (vc.delay > 0.0f) {
                    vc.delay -= dt;
                    ++v;
                    continue;
                }
                vc.t += dt;
                if (vc.t >= vc.dur) {
                    voices_[v] = voices_.back();
                    voices_.pop_back();
                    continue;
                }
                float u = vc.t / vc.dur;
                float env = (u < 0.04f ? u / 0.04f : (1.0f - u)) * (1.0f - u * 0.5f);
                float freq = vc.freq0 + (vc.freq1 - vc.freq0) * u;
                vc.phase += freq * dt;
                if (vc.phase >= 1.0f) vc.phase -= 1.0f;

                float s = 0.0f;
                if (vc.wave == 0) {
                    s = std::sin(vc.phase * 6.2831853f);
                } else if (vc.wave == 1) {
                    s = 4.0f * std::fabs(vc.phase - 0.5f) - 1.0f;
                } else if (vc.wave == 2) {
                    float raw = vc.phase * 2.0f - 1.0f;
                    vc.lp += (raw - vc.lp) * 0.25f;
                    s = vc.lp;
                } else if (vc.wave == 3) {
                    float n = nextRand() * 2.0f - 1.0f;
                    vc.lp += (n - vc.lp) * std::min(0.8f, freq / 2500.0f);
                    s = vc.lp;
                } else {
                    float n = nextRand() * 2.0f - 1.0f;
                    vc.lp += (n - vc.lp) * 0.55f;
                    s = (n - vc.lp) * 1.4f;
                }
                acc += s * env * vc.amp;
                ++v;
            }
            if (!enabled) acc = 0.0f;
            acc = std::max(-0.95f, std::min(0.95f, acc));
            out[i] = static_cast<int16_t>(acc * 32000.0f);
        }
    }

#ifdef _WIN32
    static constexpr int NUM_BUFS = 3;
    static constexpr int BUF_SAMPLES = 768;
    HWAVEOUT hwo_ = nullptr;
    WAVEHDR hdrs_[NUM_BUFS]{};
    int16_t bufs_[NUM_BUFS][BUF_SAMPLES]{};
    bool winReady_ = false;

    void fillAndSubmit(int idx) {
        if (closing_.load() || !winReady_) return;
        mixSamples(bufs_[idx], BUF_SAMPLES);
        waveOutWrite(hwo_, &hdrs_[idx], sizeof(WAVEHDR));
    }

    static void CALLBACK winCallback(HWAVEOUT, UINT uMsg, DWORD_PTR dwInstance, DWORD_PTR dwParam1, DWORD_PTR) {
        if (uMsg != WOM_DONE) return;
        auto* self = reinterpret_cast<NativeAudio*>(dwInstance);
        auto* hdr = reinterpret_cast<WAVEHDR*>(dwParam1);
        for (int i = 0; i < NUM_BUFS; ++i) {
            if (&self->hdrs_[i] == hdr) {
                self->fillAndSubmit(i);
                break;
            }
        }
    }
#else
    SDL_AudioDeviceID dev_ = 0;
    static void sdlCallback(void* ud, Uint8* stream, int len) {
        auto* self = static_cast<NativeAudio*>(ud);
        self->mixSamples(reinterpret_cast<int16_t*>(stream), len / 2);
    }
#endif
};

} // namespace aoe
