import type { SoundEvent } from './types';

/**
 * Perceptual decibel slider mapping (user:game-audio-design):
 * Squares 0..1 slider travel and maps linearly in dB; returns -Infinity (true silence) at 0.
 */
export function linearSliderToDb(slider01: number, maxDb = 0, floorDb = -42): number {
  const v = Math.max(0, Math.min(1, slider01));
  if (v <= 0.001) return -Infinity;
  const shaped = v * v;
  return floorDb + (maxDb - floorDb) * shaped;
}

export function sliderToGainDb(slider01: number, maxDb = 0, floorDb = -42): number {
  const db = linearSliderToDb(slider01, maxDb, floorDb);
  if (!Number.isFinite(db)) return 0;
  return Math.pow(10, db / 20);
}

const LOW_PRIORITY_CUES = new Set<string>([
  'casing_clink',
  'hoof_clop',
  'key_click',
  'swing_light',
  'phone_ping',
  'mud_splat',
]);

const HIGH_IMPACT_CUES = new Set<string>([
  'hit_heavy',
  'punch_heavy',
  'meteor_slam',
  'eclipse_boom',
  'ko_boom',
  'ult_activate',
  'ult_finish',
  'nuke_boom',
  'nuke_fart',
  'fart_blast',
  'kamikaze_boom',
  'hoof_slam',
  'apex_boom',
  'sniper_boom',
  'parry_clang',
  'guard_break',
]);

const CRITICAL_CUES = new Set<string>([
  'parry_clang',
  'guard_break',
  'ko_boom',
  'ult_activate',
  'ult_finish',
  'eclipse_boom',
  'nuke_boom',
  'nuke_fart',
]);

export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private masterVolume = 0.95;
  private sfxVolume = 0.85;
  private masterGain: GainNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData: Float32Array<ArrayBuffer> | null = null;
  private sfxBus: GainNode | null = null;
  private impactBus: GainNode | null = null;
  private uiBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicDuckBus: GainNode | null = null;
  private musicVolume = 0.55;
  private musicActive = false;
  private musicIntensity: 'idle' | 'normal' | 'intense' = 'idle';
  private pendingMusicIntensity: 'idle' | 'normal' | 'intense' = 'idle';
  private musicStep = 0;
  private musicTimerId: number | null = null;
  private ambienceStarted = false;
  private currentBus: AudioNode | null = null;
  private activeVoices = 0;
  private readonly maxVoices = 28;
  private cueLastPlayedMs = new Map<string, number>();
  private totalCuesPlayed = 0;

  private createSoftClipCurve(amount = 2.4): Float32Array<ArrayBuffer> {
    const samples = 256;
    const buffer = new ArrayBuffer(samples * 4);
    const curve = new Float32Array(buffer);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
    }
    return curve;
  }

  private getTargetMasterGain(): number {
    if (this.muted || this.masterVolume <= 0.001) return 0;
    // True-peak -1 dBTP master ceiling
    return sliderToGainDb(this.masterVolume, -1, -42);
  }

  private getTargetSfxGain(): number {
    if (this.muted || this.sfxVolume <= 0.001) return 0;
    return sliderToGainDb(this.sfxVolume, -0.7, -42);
  }

  private getTargetImpactGain(): number {
    if (this.muted || this.sfxVolume <= 0.001) return 0;
    return sliderToGainDb(this.sfxVolume, 0.5, -42);
  }

  private getTargetUiGain(): number {
    if (this.muted || this.sfxVolume <= 0.001) return 0;
    return sliderToGainDb(this.sfxVolume, -3.0, -44);
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();

        // Glue bus compressor + hard -1 dBTP brickwall ceiling limiter
        this.masterCompressor = this.ctx.createDynamicsCompressor();
        this.masterCompressor.threshold.value = -12;
        this.masterCompressor.knee.value = 14;
        this.masterCompressor.ratio.value = 4.5;
        this.masterCompressor.attack.value = 0.004;
        this.masterCompressor.release.value = 0.14;

        this.masterLimiter = this.ctx.createDynamicsCompressor();
        this.masterLimiter.threshold.value = -1.5;
        this.masterLimiter.knee.value = 2;
        this.masterLimiter.ratio.value = 20;
        this.masterLimiter.attack.value = 0.001;
        this.masterLimiter.release.value = 0.06;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.getTargetMasterGain();

        // Named buses: SFX, Impact (warm soft-clip punch), UI — controlled independently from Music
        this.sfxBus = this.ctx.createGain();
        this.sfxBus.gain.value = this.getTargetSfxGain();

        this.uiBus = this.ctx.createGain();
        this.uiBus.gain.value = this.getTargetUiGain();

        this.impactBus = this.ctx.createGain();
        this.impactBus.gain.value = this.getTargetImpactGain();
        const impactShaper = this.ctx.createWaveShaper();
        impactShaper.curve = this.createSoftClipCurve(2.1);
        impactShaper.oversample = '2x';

        this.ambienceBus = this.ctx.createGain();
        this.ambienceBus.gain.value = 0.045;

        // Package 3: Dedicated Music Bus -> Sidechain MusicDuck Bus -> Master Compressor
        this.musicBus = this.ctx.createGain();
        this.musicBus.gain.value = this.getTargetMusicGain();
        this.musicDuckBus = this.ctx.createGain();
        this.musicDuckBus.gain.value = 1.0;

        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 256;
        this.analyserData = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));

        this.sfxBus.connect(this.masterCompressor);
        this.uiBus.connect(this.masterCompressor);
        this.ambienceBus.connect(this.masterCompressor);
        this.musicBus.connect(this.musicDuckBus);
        this.musicDuckBus.connect(this.masterCompressor);
        this.impactBus.connect(impactShaper);
        impactShaper.connect(this.masterCompressor);
        this.masterCompressor.connect(this.masterLimiter);
        this.masterLimiter.connect(this.masterGain);
        this.masterGain.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);

        this.currentBus = this.sfxBus;
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
        this.startDojoAmbience();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.getTargetMasterGain(), this.ctx.currentTime, 0.015);
    }
  }

  public setMasterVolume(volume01: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume01));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.getTargetMasterGain(), this.ctx.currentTime, 0.015);
    }
  }

  public setVolume(volume01: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, volume01));
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.sfxBus) {
      this.sfxBus.gain.setTargetAtTime(this.getTargetSfxGain(), t, 0.015);
    }
    if (this.impactBus) {
      this.impactBus.gain.setTargetAtTime(this.getTargetImpactGain(), t, 0.015);
    }
    if (this.uiBus) {
      this.uiBus.gain.setTargetAtTime(this.getTargetUiGain(), t, 0.015);
    }
  }

  private getTargetMusicGain(): number {
    if (this.muted || this.musicVolume <= 0.001) return 0;
    // True perceptual dB curve (-46 dB .. -11 dB) leaving crisp headroom for SFX & Impacts
    return sliderToGainDb(this.musicVolume, -11, -46);
  }

  public setMusicVolume(volume01: number): void {
    this.musicVolume = Math.max(0, Math.min(1, volume01));
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(this.getTargetMusicGain(), this.ctx.currentTime, 0.03);
    }
  }

  public updateMusicState(inCombat: boolean, intense: boolean): void {
    const nextIntensity: 'idle' | 'normal' | 'intense' = !inCombat
      ? 'idle'
      : intense
        ? 'intense'
        : 'normal';
    this.pendingMusicIntensity = nextIntensity;
    // Apply immediately when starting from idle or stopping; switch normal <-> intense cleanly on bar lines
    if (!inCombat || this.musicIntensity === 'idle') {
      this.musicIntensity = nextIntensity;
    }
    this.musicActive = inCombat;
    if (typeof window === 'undefined') return;

    if (inCombat && !this.muted) {
      if (this.musicTimerId === null) {
        // 132 BPM 16th-note procedural battle pulse (~113.6ms per step)
        this.musicTimerId = window.setInterval(() => this.tickAdaptiveMusic(), 114);
      }
    } else if (this.musicTimerId !== null) {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
  }

  private tickAdaptiveMusic(): void {
    if (!this.musicActive || this.muted || !this.ctx || !this.musicBus || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    const phraseStep = this.musicStep % 32;
    const step = phraseStep % 16;
    const isBar2 = phraseStep >= 16;
    // Bar-line horizontal transition between normal & intense combat layers
    if (step === 0 && this.pendingMusicIntensity !== this.musicIntensity) {
      this.musicIntensity = this.pendingMusicIntensity;
    }
    this.musicStep++;
    const intense = this.musicIntensity === 'intense';

    // 2-Bar evolving D Hirajoshi Japanese battle scale (Hz): D2=73.42, Eb2=77.78, G2=98.0, A2=110.0, Bb2=116.54
    const bassNotes = isBar2
      ? [73.42, 0, 98.0, 0, 110.0, 0, 116.54, 0, 110.0, 0, 98.0, 0, 77.78, 98.0, 73.42, 110.0]
      : [73.42, 0, 73.42, 0, 77.78, 0, 98.0, 0, 110.0, 0, 98.0, 0, 77.78, 0, 73.42, 110.0];
    const leadNotes = isBar2
      ? [440.0, 0, 466.16, 587.33, 622.25, 0, 587.33, 440.0, 392.0, 0, 440.0, 311.13, 293.66, 0, 440.0, 587.33]
      : [293.66, 0, 311.13, 392.0, 440.0, 0, 466.16, 440.0, 392.0, 0, 311.13, 293.66, 440.0, 0, 587.33, 0];

    // 1. Deep Taiko Kick on downbeats (0, 6, 8, 14)
    if (step === 0 || step === 6 || step === 8 || (intense && (step === 3 || step === 14))) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(step === 0 ? 108 : 92, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + 0.13);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(step === 0 ? 0.55 : 0.36, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.16);
      osc.connect(g);
      g.connect(this.musicBus);
      osc.onended = () => {
        try { osc.disconnect(); g.disconnect(); } catch { /* ignore */ }
      };
      osc.start(now);
      osc.stop(now + 0.17);
    }

    // 2. Shamisen-style plucked pentatonic bass pulse
    const bassFreq = bassNotes[step];
    if (bassFreq > 0) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(bassFreq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(intense ? 780 : 480, now);
      filter.frequency.exponentialRampToValueAtTime(160, now + 0.14);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(intense ? 0.24 : 0.17, now + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.15);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.musicBus);
      osc.onended = () => {
        try { osc.disconnect(); filter.disconnect(); g.disconnect(); } catch { /* ignore */ }
      };
      osc.start(now);
      osc.stop(now + 0.16);
    }

    // 3. High-Intensity Layer (HP < 30% or Awakened): Urgent koto/flute arpeggio + crisp percussion tick
    if (intense) {
      const leadFreq = leadNotes[step];
      if (leadFreq > 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(leadFreq, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.14, now + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.13);
        osc.connect(g);
        g.connect(this.musicBus);
        osc.onended = () => {
          try { osc.disconnect(); g.disconnect(); } catch { /* ignore */ }
        };
        osc.start(now);
        osc.stop(now + 0.14);
      }
      if (this.noiseBuffer && (step % 2 === 1)) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 6800;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.08, now + 0.003);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.045);
        src.connect(hp);
        hp.connect(g);
        g.connect(this.musicBus);
        src.onended = () => {
          try { src.disconnect(); hp.disconnect(); g.disconnect(); } catch { /* ignore */ }
        };
        src.start(now);
        src.stop(now + 0.05);
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public handleVisibilityChange(hidden: boolean): void {
    if (!this.ctx) return;
    if (hidden) {
      if (this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    } else if (!this.muted && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public getSignalPeak(): number {
    if (!this.analyser || !this.analyserData || this.muted) return 0;
    this.analyser.getFloatTimeDomainData(this.analyserData);
    let peak = 0;
    for (let i = 0; i < this.analyserData.length; i++) {
      const v = Math.abs(this.analyserData[i]);
      if (v > peak) peak = v;
    }
    return peak;
  }

  public getTelemetry() {
    return {
      state: this.ctx?.state ?? 'uninitialized',
      muted: this.muted,
      masterVolume: this.masterVolume,
      sfxVolume: this.sfxVolume,
      masterDb: linearSliderToDb(this.masterVolume, -1, -42),
      sfxDb: linearSliderToDb(this.sfxVolume, -0.7, -42),
      musicDb: linearSliderToDb(this.musicVolume, -11, -46),
      activeVoices: this.activeVoices,
      totalCuesPlayed: this.totalCuesPlayed,
      signalPeak: this.getSignalPeak(),
      musicVolume: this.musicVolume,
      musicIntensity: this.musicIntensity,
      pendingMusicIntensity: this.pendingMusicIntensity,
    };
  }

  private startDojoAmbience(): void {
    if (this.ambienceStarted || !this.ctx || !this.noiseBuffer || !this.ambienceBus) return;
    this.ambienceStarted = true;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 340;
      filter.Q.value = 1.6;

      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.16;
      lfoGain.gain.value = 110;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      src.connect(filter);
      filter.connect(this.ambienceBus);
      src.start();
      lfo.start();
    } catch {
      // Ambience is optional; never block combat SFX
    }
  }

  private getOutputBus(): AudioNode | null {
    return this.currentBus ?? this.sfxBus ?? this.masterGain;
  }

  private reserveVoice(): boolean {
    if (this.activeVoices >= this.maxVoices) return false;
    this.activeVoices++;
    return true;
  }

  private bindCleanup(source: AudioScheduledSourceNode, nodes: AudioNode[]): void {
    source.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      for (let i = 0; i < nodes.length; i++) {
        try {
          nodes[i].disconnect();
        } catch {
          // Ignore already disconnected nodes
        }
      }
    };
  }

  public play(event: SoundEvent): void {
    if (this.muted) return;
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;

    const isCritical = CRITICAL_CUES.has(event.type);
    const nowMs = performance.now();
    const minGapMs = isCritical ? 18 : 28;
    const lastMs = this.cueLastPlayedMs.get(event.type) ?? -999;
    if (nowMs - lastMs < minGapMs) return;
    this.cueLastPlayedMs.set(event.type, nowMs);

    if (LOW_PRIORITY_CUES.has(event.type) && this.activeVoices >= 16) return;
    if (!isCritical && this.activeVoices >= this.maxVoices - 3) return;
    if (this.activeVoices >= this.maxVoices) return;

    this.totalCuesPlayed++;

    // Route to named bus + smooth sidechain-style ducking on high impacts & critical stingers
    if (event.type === 'ui_select' || event.type === 'phone_ping') {
      this.currentBus = this.uiBus;
    } else if (HIGH_IMPACT_CUES.has(event.type) || isCritical) {
      this.currentBus = this.impactBus;
      const t = this.ctx.currentTime;
      const duckTarget = isCritical ? 0.56 : 0.7;
      const holdSec = isCritical ? 0.2 : 0.13;
      if (this.sfxBus) {
        const sfxBase = this.getTargetSfxGain();
        this.sfxBus.gain.cancelScheduledValues(t);
        this.sfxBus.gain.setTargetAtTime(sfxBase * duckTarget, t, 0.008);
        this.sfxBus.gain.setTargetAtTime(sfxBase, t + holdSec, 0.085);
      }
      if (this.ambienceBus) {
        this.ambienceBus.gain.cancelScheduledValues(t);
        this.ambienceBus.gain.setTargetAtTime(0.012, t, 0.01);
        this.ambienceBus.gain.setTargetAtTime(0.045, t + holdSec + 0.12, 0.18);
      }
      if (this.musicDuckBus) {
        this.musicDuckBus.gain.cancelScheduledValues(t);
        this.musicDuckBus.gain.setTargetAtTime(isCritical ? 0.24 : 0.46, t, 0.012);
        this.musicDuckBus.gain.setTargetAtTime(1.0, t + holdSec + 0.08, 0.24);
      }
    } else {
      this.currentBus = this.sfxBus;
    }

    const now = this.ctx.currentTime;
    const pitchJitter = 0.94 + Math.random() * 0.12;
    const gainJitter = 0.93 + Math.random() * 0.14;

    switch (event.type) {
      case 'ui_select':
        this.playTone(now, 'triangle', 420, 680, 0.09, 0.18);
        this.playMetallicRing(now, 1420, 0.1, 0.12);
        break;
      case 'swing_light':
        this.playWhoosh(now, 0.11, 2100 * pitchJitter, 440, 0.24 * gainJitter);
        this.playSteelHarmonics(now, 1850 * pitchJitter, 0.08, 0.08 * gainJitter);
        break;
      case 'swing_heavy':
        this.playWhoosh(now, 0.2, 1650 * pitchJitter, 210, 0.4 * gainJitter);
        this.playTone(now, 'sine', 165 * pitchJitter, 48, 0.15, 0.26 * gainJitter);
        this.playSteelHarmonics(now, 1340 * pitchJitter, 0.14, 0.14 * gainJitter);
        break;
      case 'hit_slash':
        this.playFoleyImpact(now, 'light', 'blade', pitchJitter, gainJitter);
        break;
      case 'hit_heavy':
        this.playFoleyImpact(now, 'heavy', 'blade', pitchJitter, gainJitter);
        break;
      case 'punch_light':
        this.playFoleyImpact(now, 'light', 'flesh', pitchJitter, gainJitter);
        break;
      case 'punch_heavy':
        this.playFoleyImpact(now, 'heavy', 'flesh', pitchJitter, gainJitter);
        break;
      case 'wind_blast':
        this.playWhoosh(now, 0.28, 3200 * pitchJitter, 420, 0.46);
        this.playTone(now, 'sine', 520, 140, 0.22, 0.32);
        this.playTone(now, 'triangle', 260, 88, 0.26, 0.24);
        break;
      case 'azure_leap_burst':
        // 3-layer martial sky-leap: sub-bass push + rising pressurized wind + cloth snap
        this.playTone(now, 'sine', 118 * pitchJitter, 44, 0.16, 0.42 * gainJitter);
        this.playWhoosh(now, 0.24, 420 * pitchJitter, 2900, 0.44 * gainJitter);
        this.playHighPassSnap(now, 0.04, 3400 * pitchJitter, 0.22 * gainJitter);
        break;
      case 'azure_dive_whoosh':
        // 3-layer air-rending meteor dive: falling wind jet + sub-bass drop + plasma crackle
        this.playWhoosh(now, 0.30, 3800 * pitchJitter, 340, 0.56 * gainJitter);
        this.playTone(now, 'sine', 250 * pitchJitter, 54, 0.24, 0.44 * gainJitter);
        this.playTone(now, 'sawtooth', 180 * pitchJitter, 42, 0.16, 0.18 * gainJitter);
        this.playHighPassSnap(now + 0.02, 0.045, 4200 * pitchJitter, 0.20 * gainJitter);
        break;
      case 'azure_ult_charge':
        this.playTone(now, 'sine', 96 * pitchJitter, 185, 0.55, 0.36 * gainJitter);
        this.playWhoosh(now, 0.52, 320 * pitchJitter, 1900, 0.34 * gainJitter);
        this.playMetallicRing(now + 0.08, 720 * pitchJitter, 0.42, 0.16 * gainJitter);
        break;
      case 'azure_ult_stomp_shatter':
        this.duckMusic(now, 0.85, 0.30);
        this.playTone(now, 'sine', 148 * pitchJitter, 20, 0.52, 0.78 * gainJitter);
        this.playTone(now, 'sawtooth', 92 * pitchJitter, 22, 0.38, 0.34 * gainJitter);
        this.playWhoosh(now, 0.40, 1400 * pitchJitter, 95, 0.62 * gainJitter);
        this.playHighPassSnap(now, 0.04, 2400 * pitchJitter, 0.30 * gainJitter);
        break;
      case 'azure_dragon_summon':
        this.duckMusic(now, 1.15, 0.28);
        this.playTone(now, 'sawtooth', 145 * pitchJitter, 62, 0.72, 0.42 * gainJitter);
        this.playTone(now, 'sine', 220 * pitchJitter, 78, 0.82, 0.58 * gainJitter);
        this.playWhoosh(now, 0.68, 2800 * pitchJitter, 340, 0.54 * gainJitter);
        this.playMetallicRing(now + 0.05, 1120 * pitchJitter, 0.65, 0.24 * gainJitter);
        break;
      case 'azure_dragon_punch_fire':
        this.playTone(now, 'sine', 180 * pitchJitter, 38, 0.36, 0.64 * gainJitter);
        this.playTone(now, 'sawtooth', 260 * pitchJitter, 72, 0.28, 0.30 * gainJitter);
        this.playWhoosh(now, 0.32, 3600 * pitchJitter, 420, 0.56 * gainJitter);
        this.playMetallicRing(now, 960 * pitchJitter, 0.32, 0.22 * gainJitter);
        break;
      case 'azure_ult_dive_rend':
        this.duckMusic(now, 0.75, 0.34);
        this.playWhoosh(now, 0.58, 4400 * pitchJitter, 240, 0.66 * gainJitter);
        this.playTone(now, 'sine', 340 * pitchJitter, 46, 0.46, 0.52 * gainJitter);
        this.playTone(now, 'sawtooth', 195 * pitchJitter, 38, 0.34, 0.28 * gainJitter);
        this.playHighPassSnap(now + 0.03, 0.06, 4800 * pitchJitter, 0.28 * gainJitter);
        break;
      case 'azure_ult_tornado_boom':
        this.duckMusic(now, 1.6, 0.22);
        this.playTone(now, 'sine', 135 * pitchJitter, 18, 0.92, 0.84 * gainJitter);
        this.playTone(now, 'sawtooth', 84 * pitchJitter, 20, 0.68, 0.38 * gainJitter);
        this.playWhoosh(now, 1.15, 2400 * pitchJitter, 160, 0.72 * gainJitter);
        this.playMetallicRing(now + 0.04, 840 * pitchJitter, 0.78, 0.30 * gainJitter);
        this.playHighPassSnap(now, 0.05, 3200 * pitchJitter, 0.32 * gainJitter);
        break;
      case 'azure_meteor_impact':
        // 3-layer heroic seismic stomp: crater sub-boom + fractured stone crunch + jade-qi ring
        this.duckMusic(now, 0.65, 0.36);
        this.playTone(now, 'sine', 162 * pitchJitter, 22, 0.42, 0.72 * gainJitter);
        this.playTone(now, 'sawtooth', 104 * pitchJitter, 24, 0.30, 0.32 * gainJitter);
        this.playWhoosh(now, 0.32, 1650 * pitchJitter, 110, 0.58 * gainJitter);
        this.playMetallicRing(now, 880 * pitchJitter, 0.34, 0.26 * gainJitter);
        this.playHighPassSnap(now, 0.035, 2800 * pitchJitter, 0.26 * gainJitter);
        break;
      case 'meteor_slam':
        this.playTone(now, 'sine', 165, 24, 0.36, 0.66);
        this.playTone(now, 'sawtooth', 120, 28, 0.28, 0.26);
        this.playWhoosh(now, 0.28, 1400, 120, 0.54);
        break;
      case 'energy_beam':
        this.playTone(now, 'sawtooth', 320, 140, 0.48, 0.34);
        this.playTone(now, 'sine', 160, 48, 0.52, 0.56);
        this.playWhoosh(now, 0.46, 3800, 620, 0.48);
        break;
      case 'teleport':
        this.playTone(now, 'sine', 780, 180, 0.14, 0.3);
        this.playWhoosh(now, 0.16, 4200, 620, 0.38);
        break;
      case 'vortex_pull':
        this.playTone(now, 'sine', 72, 165, 0.42, 0.42);
        this.playTone(now, 'sawtooth', 54, 110, 0.38, 0.2);
        this.playWhoosh(now, 0.36, 480, 1850, 0.34);
        break;
      case 'eclipse_boom':
        this.playTone(now, 'sine', 135, 22, 0.6, 0.72);
        this.playTone(now, 'sawtooth', 92, 24, 0.48, 0.32);
        this.playMetallicRing(now, 1120, 0.52, 0.44);
        this.playWhoosh(now, 0.38, 4200, 180, 0.56);
        break;
      case 'block_clang':
        this.playMetallicRing(now, 2240 * pitchJitter, 0.24, 0.4);
        this.playMetallicRing(now, 3420 * pitchJitter, 0.16, 0.26);
        this.playTone(now, 'triangle', 510, 175, 0.08, 0.24);
        break;
      case 'parry_clang':
        this.playFoleyImpact(now, 'heavy', 'parry', pitchJitter, gainJitter);
        this.playMusicalStinger(now, 'parry');
        break;
      case 'guard_break':
        this.playFoleyImpact(now, 'finisher', 'shatter', pitchJitter, gainJitter);
        this.playMusicalStinger(now, 'guard_break');
        break;
      case 'ko_boom':
        this.playFoleyImpact(now, 'finisher', 'blade', 0.92, 1.12);
        this.playTone(now, 'sine', 120, 18, 0.85, 0.78);
        this.playWhoosh(now, 0.52, 3400, 120, 0.56);
        this.playMusicalStinger(now, 'ko');
        break;
      case 'dash':
        this.playWhoosh(now, 0.15, 2100 * pitchJitter, 320, 0.32);
        this.playTone(now, 'sine', 140, 58, 0.09, 0.16);
        break;
      case 'jump':
        this.playTone(now, 'sine', 210 * pitchJitter, 450, 0.1, 0.16);
        this.playWhoosh(now, 0.08, 900, 360, 0.11);
        break;
      case 'land':
        this.playTone(now, 'sine', 114 * pitchJitter, 38, 0.095, 0.26 * gainJitter);
        this.playHighPassSnap(now, 0.025, 3200 * pitchJitter, 0.12 * gainJitter);
        break;
      case 'stone_slam':
        this.playTone(now, 'sine', 115, 26, 0.28, 0.56);
        this.playWhoosh(now, 0.22, 680 * pitchJitter, 140, 0.48);
        this.playTone(now, 'sawtooth', 78, 28, 0.18, 0.2);
        break;
      case 'slowmo_boom':
        this.playTone(now, 'sine', 105, 28, 0.36, 0.52);
        this.playWhoosh(now, 0.24, 520, 110, 0.24);
        break;
      case 'skill1':
        this.playWhoosh(now, 0.2, 4000, 480, 0.48);
        this.playMetallicRing(now, 2550, 0.28, 0.34);
        this.playTone(now, 'sawtooth', 280, 52, 0.21, 0.28);
        break;
      case 'skill2':
        this.playWhoosh(now, 0.24, 740, 2900, 0.42);
        this.playTone(now, 'triangle', 145, 520, 0.2, 0.32);
        this.playMetallicRing(now, 1780, 0.26, 0.28);
        break;
      case 'ult_activate':
        this.playTone(now, 'sine', 155, 26, 0.58, 0.68);
        this.playTone(now, 'sawtooth', 78, 24, 0.48, 0.28);
        this.playMetallicRing(now, 2900, 0.4, 0.38);
        break;
      case 'ult_slash':
        this.playWhoosh(now, 0.07, 3600 * pitchJitter, 1050, 0.3);
        this.playMetallicRing(now, 2020 * pitchJitter, 0.12, 0.24);
        break;
      case 'ult_finish':
        this.playTone(now, 'sine', 120, 24, 0.5, 0.7);
        this.playWhoosh(now, 0.32, 4400, 260, 0.54);
        this.playMetallicRing(now, 1540, 0.48, 0.42);
        this.playMetallicRing(now, 2980, 0.38, 0.3);
        break;
      case 'wall_exec_windup':
        // Steel draw tension + converging air pressure sweep
        this.playMetallicRing(now, 2120 * pitchJitter, 0.32, 0.24);
        this.playWhoosh(now, 0.42, 480, 2600, 0.22);
        this.playTone(now, 'triangle', 110, 240, 0.38, 0.16);
        break;
      case 'wall_exec_throw':
        // High-velocity javelin katana whip-crack + razor wind shear
        this.playWhoosh(now, 0.22, 4800 * pitchJitter, 620, 0.48);
        this.playMetallicRing(now, 2860 * pitchJitter, 0.18, 0.34);
        this.playTone(now, 'sine', 240, 68, 0.14, 0.34);
        break;
      case 'wall_exec_impale':
        // Visceral chest pierce + slow-mo sub-bass warp + wet crisp transient
        this.duckMusic(now, 0.9, 0.32);
        this.playTone(now, 'sine', 165, 32, 0.44, 0.62);
        this.playTone(now, 'sawtooth', 320, 74, 0.16, 0.24);
        this.playWhoosh(now, 0.14, 2400, 420, 0.38);
        this.playSteelHarmonics(now, 1480 * pitchJitter, 0.32, 0.34);
        break;
      case 'wall_exec_wall_slam':
        // Heavy concrete/stone wall impact + rubble scatter + vibrating katana ring
        this.duckMusic(now, 0.65, 0.38);
        this.playTone(now, 'sine', 115, 22, 0.48, 0.72);
        this.playWhoosh(now, 0.34, 920, 140, 0.56);
        this.playSteelHarmonics(now + 0.04, 1980 * pitchJitter, 0.58, 0.36);
        this.playMetallicRing(now + 0.08, 3120, 0.44, 0.22);
        break;
      case 'wall_exec_blink_grab':
        // Shadow blink reverse-whoosh + crisp leather/hilt grip clack
        this.playWhoosh(now, 0.16, 620, 2800, 0.32);
        this.playTone(now, 'sine', 190, 58, 0.14, 0.26);
        this.playMetallicRing(now + 0.18, 2450, 0.1, 0.28);
        break;
      case 'wall_exec_yank':
        // Slow-mo steel extraction scrape + pressurized arterial burst + bass drop
        this.duckMusic(now, 1.35, 0.26);
        this.playSteelHarmonics(now, 1840 * pitchJitter, 0.46, 0.38);
        this.playWhoosh(now + 0.03, 0.36, 3200, 380, 0.48);
        this.playTone(now + 0.02, 'sine', 148, 26, 0.52, 0.64);
        this.playTone(now + 0.06, 'sawtooth', 260, 58, 0.24, 0.22);
        break;
      case 'wall_exec_flame_ignite':
        // Roaring katana flame eruption + crackling ember shimmer
        this.duckMusic(now, 1.1, 0.42);
        this.playWhoosh(now, 0.55, 320, 1950, 0.48);
        this.playTone(now, 'sawtooth', 92, 165, 0.46, 0.22);
        this.playWhoosh(now + 0.18, 0.65, 1650, 520, 0.36);
        this.playMetallicRing(now + 0.05, 2680, 0.36, 0.24);
        break;
      case 'wall_exec_flame_cleave':
        // 220-deg blazing execution cleave + cinematic boom + scorching hiss
        this.duckMusic(now, 1.4, 0.22);
        this.playTone(now, 'sine', 135, 20, 0.68, 0.78);
        this.playTone(now, 'sawtooth', 195, 34, 0.42, 0.32);
        this.playWhoosh(now, 0.46, 4600, 220, 0.62);
        this.playSteelHarmonics(now, 1640 * pitchJitter, 0.54, 0.44);
        this.playMetallicRing(now + 0.04, 3240, 0.42, 0.3);
        break;
      case 'awaken_cutscene':
        this.playTone(now, 'sine', 95, 22, 0.75, 0.76);
        this.playTone(now, 'sawtooth', 140, 340, 0.55, 0.32);
        this.playMetallicRing(now, 1760, 0.65, 0.44);
        this.playMetallicRing(now, 2640, 0.52, 0.32);
        this.playWhoosh(now, 0.46, 520, 3800, 0.5);
        break;
      case 'spirit_blade':
        this.playWhoosh(now, 0.14, 4200 * pitchJitter, 680, 0.36);
        this.playMetallicRing(now, 2480 * pitchJitter, 0.2, 0.32);
        this.playTone(now, 'sine', 160, 42, 0.14, 0.38);
        break;
      case 'cutscene_riser':
        this.playTone(now, 'sine', 58, 190, 1.1, 0.52);
        this.playTone(now, 'sawtooth', 85, 290, 0.95, 0.22);
        this.playWhoosh(now, 0.95, 260, 2800, 0.38);
        break;
      case 'crimson_lightning':
        this.playWhoosh(now, 0.22, 5200 * pitchJitter, 340, 0.56);
        this.playTone(now, 'sawtooth', 420, 46, 0.28, 0.42);
        this.playTone(now, 'sine', 140, 24, 0.4, 0.64);
        this.playMetallicRing(now, 2240 * pitchJitter, 0.35, 0.36);
        break;
      case 'dragon_roar':
        this.playTone(now, 'sawtooth', 145, 58, 0.95, 0.46);
        this.playTone(now, 'triangle', 290, 96, 0.85, 0.38);
        this.playTone(now, 'sine', 96, 26, 0.9, 0.64);
        this.playWhoosh(now, 0.82, 1850, 240, 0.54);
        break;
      case 'eclipse_snap':
        this.playMetallicRing(now, 3850, 0.28, 0.58);
        this.playWhoosh(now, 0.14, 6200, 180, 0.58);
        this.playTone(now, 'sine', 110, 18, 0.72, 0.78);
        break;
      case 'glass_shatter':
        this.playMetallicRing(now, 3400 * pitchJitter, 0.38, 0.52);
        this.playMetallicRing(now, 4950 * pitchJitter, 0.3, 0.42);
        this.playWhoosh(now, 0.24, 5800, 820, 0.52);
        this.playTone(now, 'sine', 150, 32, 0.28, 0.58);
        break;
      case 'magma_erupt':
        this.playTone(now, 'sine', 135 * pitchJitter, 28, 0.34, 0.6);
        this.playTone(now, 'sawtooth', 92 * pitchJitter, 32, 0.28, 0.28);
        this.playWhoosh(now, 0.26, 460, 2200, 0.48);
        break;
      case 'dragon_fist_shot':
        this.playWhoosh(now, 0.08, 3400 * pitchJitter, 620, 0.26);
        this.playTone(now, 'triangle', 460 * pitchJitter, 140, 0.07, 0.24);
        break;
      case 'rift_open':
        this.playTone(now, 'sine', 64, 210, 0.34, 0.44);
        this.playWhoosh(now, 0.32, 320, 3100, 0.42);
        this.playMetallicRing(now, 1680, 0.3, 0.28);
        break;
      case 'shadow_spear':
        this.playWhoosh(now, 0.16, 4800 * pitchJitter, 420, 0.44);
        this.playTone(now, 'sawtooth', 320 * pitchJitter, 58, 0.16, 0.32);
        this.playMetallicRing(now, 2320 * pitchJitter, 0.2, 0.28);
        break;
      case 'virabot_launch':
        this.playTone(now, 'square', 680 * pitchJitter, 1420, 0.08, 0.2);
        this.playTone(now, 'sawtooth', 340 * pitchJitter, 190, 0.12, 0.24);
        this.playWhoosh(now, 0.14, 2800, 900, 0.28);
        break;
      case 'virabot_latch':
        this.playTone(now, 'square', 1120 * pitchJitter, 460, 0.06, 0.22);
        this.playMetallicRing(now, 2850 * pitchJitter, 0.09, 0.22);
        break;
      case 'virabot_detonate':
        this.playTone(now, 'sawtooth', 480 * pitchJitter, 42, 0.2, 0.42);
        this.playTone(now, 'square', 880 * pitchJitter, 120, 0.12, 0.26);
        this.playWhoosh(now, 0.18, 4600, 260, 0.48);
        break;
      case 'plasma_fireball':
        this.playWhoosh(now, 0.14, 2600 * pitchJitter, 420, 0.34);
        this.playTone(now, 'sawtooth', 260 * pitchJitter, 72, 0.14, 0.32);
        this.playTone(now, 'sine', 180 * pitchJitter, 48, 0.16, 0.38);
        break;
      case 'glitch_lightning':
        this.playTone(now, 'square', 1480 * pitchJitter, 160, 0.16, 0.32);
        this.playTone(now, 'sawtooth', 620 * pitchJitter, 54, 0.28, 0.42);
        this.playWhoosh(now, 0.22, 5800 * pitchJitter, 320, 0.52);
        break;
      case 'lens_crack':
        this.playMetallicRing(now, 4200, 0.42, 0.62);
        this.playMetallicRing(now, 5900, 0.34, 0.44);
        this.playWhoosh(now, 0.26, 6400, 480, 0.56);
        this.playTone(now, 'sine', 135, 22, 0.42, 0.72);
        break;
      case 'glitch_blink':
        this.playTone(now, 'square', 1240 * pitchJitter, 240, 0.09, 0.28);
        this.playWhoosh(now, 0.1, 5200 * pitchJitter, 780, 0.4);
        break;
      case 'vira_cataclysm':
        this.playTone(now, 'sawtooth', 240, 56, 0.92, 0.54);
        this.playTone(now, 'square', 120, 34, 0.88, 0.36);
        this.playTone(now, 'sine', 110, 24, 0.96, 0.76);
        this.playWhoosh(now, 0.88, 4800, 180, 0.62);
        break;
      case 'key_click':
        this.playTone(now, 'square', 2200 * pitchJitter, 980, 0.025, 0.16);
        this.playTone(now + 0.015, 'triangle', 1420 * pitchJitter, 620, 0.022, 0.12);
        break;
      case 'digital_impact':
        this.playTone(now, 'square', 1520 * pitchJitter, 240, 0.075, 0.24);
        this.playTone(now, 'sine', 195 * pitchJitter, 42, 0.15, 0.48);
        this.playWhoosh(now, 0.1, 3400 * pitchJitter, 540, 0.34);
        break;
      case 'spike_erupt':
        this.playTone(now, 'square', 840 * pitchJitter, 2100, 0.08, 0.22);
        this.playTone(now, 'sine', 160 * pitchJitter, 46, 0.16, 0.42);
        this.playWhoosh(now, 0.14, 920, 3400, 0.36);
        break;
      case 'lockout_grab':
        this.playTone(now, 'square', 1680, 380, 0.12, 0.32);
        this.playTone(now, 'sine', 180, 42, 0.22, 0.52);
        this.playMetallicRing(now, 2650, 0.24, 0.34);
        break;
      case 'lockout_row_snap': {
        const stepPitch = 1 + Math.min(3, Math.max(0, (event.intensity ?? 1) - 1)) * 0.12;
        this.playTone(now, 'square', 1480 * stepPitch, 320, 0.055, 0.28);
        this.playTone(now + 0.025, 'sawtooth', 520 * stepPitch, 140, 0.075, 0.3);
        this.playMetallicRing(now, 3100 * stepPitch, 0.11, 0.32);
        break;
      }
      case 'access_denied':
        this.playTone(now, 'sawtooth', 240, 82, 0.28, 0.48);
        this.playTone(now, 'square', 460, 118, 0.24, 0.38);
        this.playTone(now, 'sine', 120, 24, 0.42, 0.72);
        this.playMetallicRing(now, 3120, 0.3, 0.42);
        this.playWhoosh(now, 0.22, 5400, 320, 0.48);
        break;
      case 'rm_beam_charge':
        this.playTone(now, 'square', 320, 1480, 0.28, 0.24);
        this.playTone(now, 'sine', 140, 520, 0.28, 0.34);
        this.playWhoosh(now, 0.26, 620, 3600, 0.3);
        break;
      case 'rm_beam_fire':
        this.playTone(now, 'sawtooth', 380, 110, 0.62, 0.42);
        this.playTone(now, 'square', 740, 160, 0.56, 0.28);
        this.playTone(now, 'sine', 150, 34, 0.65, 0.64);
        this.playWhoosh(now, 0.58, 4600, 420, 0.52);
        break;
      case 'execute_slam':
        this.playTone(now, 'square', 920, 140, 0.18, 0.34);
        this.playTone(now, 'sine', 145, 22, 0.52, 0.78);
        this.playMetallicRing(now, 2180, 0.45, 0.46);
        this.playWhoosh(now, 0.34, 4200, 160, 0.58);
        break;
      case 'block_charge': {
        const tierMult = 1 + Math.min(3, Math.max(0, (event.intensity ?? 1) - 1)) * 0.14;
        this.playTone(now, 'triangle', 680 * tierMult, 1360 * tierMult, 0.11, 0.24);
        this.playMetallicRing(now + 0.03, 2100 * tierMult, 0.14, 0.22);
        break;
      }
      case 'firewall_counter':
        this.playMetallicRing(now, 2860, 0.34, 0.55);
        this.playTone(now, 'square', 1320, 440, 0.14, 0.32);
        this.playTone(now, 'sine', 190, 42, 0.26, 0.56);
        this.playWhoosh(now, 0.18, 3800, 320, 0.44);
        break;
      case 'gravity_hum':
        this.playTone(now, 'sine', 210, 460, 0.28, 0.3);
        this.playTone(now, 'triangle', 420, 840, 0.24, 0.18);
        this.playWhoosh(now, 0.22, 520, 2100, 0.26);
        break;
      case 'cursor_zip':
        this.playTone(now, 'square', 1620 * pitchJitter, 640, 0.09, 0.26);
        this.playWhoosh(now, 0.14, 4200 * pitchJitter, 900, 0.38);
        break;
      case 'popup_crush':
        this.playTone(now, 'sawtooth', 420, 96, 0.22, 0.4);
        this.playTone(now, 'sine', 165, 28, 0.32, 0.66);
        this.playMetallicRing(now, 3380, 0.28, 0.46);
        this.playWhoosh(now, 0.2, 5600, 380, 0.48);
        break;
      case 'rewind_snap':
        this.playTone(now, 'triangle', 320, 1840, 0.18, 0.3);
        this.playTone(now + 0.04, 'square', 960, 240, 0.14, 0.26);
        this.playWhoosh(now, 0.18, 600, 4800, 0.42);
        break;
      case 'kernel_panic':
        this.playTone(now, 'sawtooth', 320, 62, 0.78, 0.52);
        this.playTone(now, 'square', 1180, 180, 0.68, 0.34);
        this.playTone(now, 'sine', 135, 24, 0.85, 0.74);
        this.playMetallicRing(now, 2940, 0.42, 0.42);
        this.playWhoosh(now, 0.72, 5200, 240, 0.58);
        break;
      case 'bat_crack':
        this.playTone(now, 'triangle', 1240, 210, 0.08, 0.62);
        this.playTone(now, 'square', 680, 140, 0.06, 0.36);
        this.playWhoosh(now, 0.14, 3400, 720, 0.52);
        this.playTone(now + 0.02, 'sine', 190, 48, 0.18, 0.48);
        break;
      case 'shield_throw':
        this.playWhoosh(now, 0.24, 2400, 760, 0.36);
        this.playMetallicRing(now, 1480, 0.22, 0.24);
        break;
      case 'shield_clang':
        this.playMetallicRing(now, 1920, 0.32, 0.42);
        this.playTone(now, 'triangle', 920, 320, 0.14, 0.34);
        break;
      case 'suplex_slam':
        this.playTone(now, 'sine', 155, 28, 0.46, 0.82);
        this.playTone(now, 'sawtooth', 110, 34, 0.34, 0.44);
        this.playWhoosh(now, 0.38, 1200, 140, 0.58);
        break;
      case 'eagle_screech':
        this.playTone(now, 'sawtooth', 2480, 3150, 0.16, 0.22);
        this.playTone(now + 0.14, 'sawtooth', 3120, 1420, 0.52, 0.26);
        this.playTone(now + 0.18, 'triangle', 1950, 980, 0.48, 0.18);
        break;
      case 'firework_pop':
        this.playWhoosh(now, 0.24, 1800, 340, 0.26);
        this.playTone(now, 'sine', 260, 58, 0.16, 0.32);
        this.playTone(now + 0.08, 'triangle', 1680, 620, 0.12, 0.14);
        break;
      case 'crate_impact':
        this.playTone(now, 'sine', 130, 24, 0.58, 0.84);
        this.playMetallicRing(now, 740, 0.45, 0.38);
        this.playWhoosh(now, 0.46, 1500, 160, 0.6);
        break;
      case 'steam_hiss':
        this.playWhoosh(now, 0.55, 5200, 1600, 0.32);
        this.playTone(now, 'triangle', 420, 180, 0.2, 0.14);
        break;
      case 'minigun_spinup':
        this.playTone(now, 'sawtooth', 88, 390, 0.65, 0.26);
        this.playMetallicRing(now + 0.12, 620, 0.4, 0.16);
        break;
      case 'minigun_fire':
        this.playTone(now, 'sawtooth', 210, 74, 0.065, 0.34);
        this.playWhoosh(now, 0.075, 2900, 540, 0.38);
        this.playTone(now + 0.04, 'square', 195, 68, 0.06, 0.28);
        break;
      case 'casing_clink':
        this.playMetallicRing(now, 3650, 0.07, 0.11);
        break;
      case 'jet_flyby':
        this.playWhoosh(now, 0.65, 3400, 280, 0.48);
        this.playTone(now, 'sawtooth', 420, 115, 0.62, 0.24);
        break;
      case 'carpet_bomb':
        this.playTone(now, 'sine', 142, 32, 0.36, 0.58);
        this.playWhoosh(now, 0.32, 1600, 180, 0.46);
        break;
      case 'missile_whistle':
        this.playTone(now, 'sine', 1920, 380, 0.52, 0.28);
        this.playWhoosh(now, 0.48, 2800, 620, 0.3);
        break;
      case 'nuke_boom':
        this.playTone(now, 'sine', 118, 22, 1.05, 0.92);
        this.playTone(now, 'sawtooth', 165, 28, 0.82, 0.56);
        this.playWhoosh(now, 0.95, 3800, 120, 0.72);
        this.playMetallicRing(now + 0.06, 520, 0.55, 0.24);
        break;
      case 'bone_crack':
        this.playWhoosh(now, 0.09, 4400 * pitchJitter, 900, 0.56);
        this.playTone(now, 'square', 520 * pitchJitter, 110, 0.08, 0.34);
        this.playTone(now + 0.035, 'sawtooth', 880 * pitchJitter, 160, 0.09, 0.32);
        this.playTone(now, 'sine', 160, 38, 0.22, 0.62);
        break;
      case 'heavy_thud':
        this.playTone(now, 'sine', 135 * pitchJitter, 24, 0.34, 0.78);
        this.playTone(now, 'triangle', 190 * pitchJitter, 36, 0.22, 0.42);
        this.playWhoosh(now, 0.2, 1200, 140, 0.48);
        break;
      case 'sonic_punch':
        this.playTone(now, 'sine', 260 * pitchJitter, 32, 0.26, 0.72);
        this.playWhoosh(now, 0.22, 5200 * pitchJitter, 320, 0.58);
        this.playTone(now + 0.02, 'sawtooth', 340 * pitchJitter, 64, 0.14, 0.28);
        break;
      case 'heartbeat_thump':
        this.playTone(now, 'sine', 92, 34, 0.16, 0.72);
        this.playTone(now + 0.17, 'sine', 84, 30, 0.2, 0.84);
        break;
      case 'adrenaline_roar':
        this.playTone(now, 'sawtooth', 148, 220, 0.42, 0.34);
        this.playTone(now + 0.38, 'sawtooth', 220, 74, 0.85, 0.42);
        this.playTone(now, 'sine', 120, 28, 0.95, 0.72);
        this.playWhoosh(now, 1.05, 2400, 240, 0.54);
        break;
      case 'neck_crack':
        this.playWhoosh(now, 0.055, 3800 * pitchJitter, 1200, 0.42);
        this.playTone(now, 'square', 640 * pitchJitter, 190, 0.045, 0.26);
        this.playTone(now + 0.05, 'triangle', 480 * pitchJitter, 140, 0.05, 0.22);
        break;
      case 'ground_drag':
        this.playWhoosh(now, 0.24, 920 * pitchJitter, 280, 0.42);
        this.playTone(now, 'sawtooth', 98, 46, 0.22, 0.26);
        break;
      case 'ragdoll_slam':
        this.playTone(now, 'sine', 155 * pitchJitter, 24, 0.38, 0.82);
        this.playTone(now + 0.02, 'sawtooth', 280 * pitchJitter, 48, 0.18, 0.34);
        this.playWhoosh(now, 0.26, 2800 * pitchJitter, 180, 0.58);
        break;
      case 'air_tear':
        this.playWhoosh(now, 0.42, 6200, 920, 0.48);
        this.playMetallicRing(now, 1680 * pitchJitter, 0.36, 0.34);
        this.playTone(now, 'sawtooth', 420, 88, 0.34, 0.32);
        break;
      case 'apex_boom':
        this.playTone(now, 'sine', 125, 20, 1.05, 0.94);
        this.playTone(now, 'sawtooth', 180, 26, 0.78, 0.56);
        this.playWhoosh(now, 0.85, 4800, 120, 0.74);
        this.playMetallicRing(now + 0.03, 980, 0.45, 0.32);
        break;
      case 'comb_ting':
        this.playMetallicRing(now, 2860 * pitchJitter, 0.44, 0.38);
        this.playTone(now, 'sine', 1880 * pitchJitter, 2420 * pitchJitter, 0.14, 0.22);
        this.playTone(now + 0.04, 'triangle', 3620 * pitchJitter, 3180, 0.22, 0.16);
        break;
      case 'sandal_slap':
        this.playWhoosh(now, 0.12, 5400 * pitchJitter, 980, 0.68);
        this.playTone(now, 'triangle', 680 * pitchJitter, 140, 0.11, 0.56);
        this.playTone(now + 0.01, 'sine', 240, 56, 0.16, 0.52);
        break;
      case 'tea_sip':
        this.playWhoosh(now, 0.22, 1650 * pitchJitter, 2850, 0.22);
        this.playTone(now + 0.08, 'sine', 420, 660, 0.14, 0.12);
        break;
      case 'finger_catch':
        this.playMetallicRing(now, 2480 * pitchJitter, 0.24, 0.42);
        this.playTone(now, 'sine', 340, 90, 0.1, 0.44);
        break;
      case 'one_inch_boom':
        this.playTone(now, 'sine', 210, 24, 0.62, 0.88);
        this.playTone(now, 'sawtooth', 260, 36, 0.38, 0.42);
        this.playWhoosh(now, 0.46, 5600, 190, 0.72);
        this.playMetallicRing(now + 0.02, 1680, 0.34, 0.28);
        break;
      case 'table_crash':
        this.playTone(now, 'sine', 160, 32, 0.36, 0.72);
        this.playWhoosh(now, 0.32, 3900 * pitchJitter, 340, 0.64);
        this.playMetallicRing(now + 0.02, 2320 * pitchJitter, 0.32, 0.38);
        this.playMetallicRing(now + 0.09, 3180 * pitchJitter, 0.24, 0.28);
        break;
      case 'bro_flick':
        this.playTone(now, 'triangle', 1420, 480, 0.06, 0.52);
        this.playMetallicRing(now, 3360, 0.36, 0.42);
        this.playTone(now + 0.04, 'sine', 145, 20, 0.85, 0.92);
        this.playWhoosh(now + 0.04, 0.65, 5800, 140, 0.72);
        break;
      case 'chad_glint':
        this.playMetallicRing(now, 3240 * pitchJitter, 0.38, 0.32);
        this.playTone(now, 'sine', 1420, 2180, 0.18, 0.18);
        break;
      case 'sandal_whoosh':
        this.playWhoosh(now, 0.16, 2200 * pitchJitter, 620, 0.34);
        this.playTone(now, 'triangle', 340 * pitchJitter, 190, 0.12, 0.22);
        break;
      case 'plastic_shatter':
        this.playWhoosh(now, 0.22, 4600 * pitchJitter, 780, 0.52);
        this.playTone(now, 'square', 680 * pitchJitter, 140, 0.12, 0.28);
        this.playTone(now + 0.03, 'triangle', 920 * pitchJitter, 240, 0.14, 0.26);
        this.playTone(now, 'sine', 165, 42, 0.22, 0.52);
        break;
      case 'jaw_clang':
        this.playMetallicRing(now, 3680 * pitchJitter, 0.48, 0.58);
        this.playMetallicRing(now, 5120 * pitchJitter, 0.32, 0.34);
        this.playTone(now, 'sine', 210, 68, 0.16, 0.46);
        break;
      case 'cringe_wink':
        this.playMetallicRing(now, 2880 * pitchJitter, 0.3, 0.34);
        this.playTone(now, 'sine', 1120, 1780, 0.15, 0.24);
        this.playTone(now + 0.1, 'sawtooth', 320, 110, 0.32, 0.28);
        break;
      case 'towel_crack':
        this.playWhoosh(now, 0.12, 6400 * pitchJitter, 980, 0.64);
        this.playTone(now, 'triangle', 1840 * pitchJitter, 310, 0.07, 0.48);
        this.playTone(now, 'sine', 190, 38, 0.18, 0.54);
        break;
      case 'bass_flex':
        this.playTone(now, 'sine', 118 * pitchJitter, 24, 0.46, 0.84);
        this.playTone(now, 'sawtooth', 72 * pitchJitter, 28, 0.38, 0.36);
        this.playWhoosh(now, 0.28, 860, 120, 0.42);
        break;
      case 'nokia_bonk':
        this.playMetallicRing(now, 1680 * pitchJitter, 0.24, 0.48);
        this.playTone(now, 'square', 520 * pitchJitter, 180, 0.09, 0.36);
        this.playTone(now, 'sine', 240 * pitchJitter, 48, 0.2, 0.62);
        break;
      case 'camera_shutter':
        this.playWhoosh(now, 0.045, 5800 * pitchJitter, 1900, 0.42);
        this.playTone(now, 'square', 2200 * pitchJitter, 760, 0.028, 0.26);
        this.playMetallicRing(now + 0.015, 3900 * pitchJitter, 0.08, 0.2);
        break;
      case 'flash_glare':
        this.playMetallicRing(now, 3420 * pitchJitter, 0.42, 0.48);
        this.playTone(now, 'sine', 1680 * pitchJitter, 3120 * pitchJitter, 0.16, 0.3);
        this.playWhoosh(now, 0.26, 6200, 1400, 0.46);
        break;
      case 'lambo_rev':
        this.playTone(now, 'sawtooth', 95 * pitchJitter, 340 * pitchJitter, 0.38, 0.42);
        this.playTone(now + 0.06, 'sawtooth', 190 * pitchJitter, 520 * pitchJitter, 0.34, 0.28);
        this.playTone(now, 'sine', 78, 160, 0.42, 0.46);
        this.playWhoosh(now, 0.4, 900, 2600, 0.34);
        break;
      case 'lambo_drift':
        this.playWhoosh(now, 0.42, 3400 * pitchJitter, 1650, 0.44);
        this.playTone(now, 'sawtooth', 880 * pitchJitter, 460 * pitchJitter, 0.36, 0.22);
        this.playTone(now, 'sine', 120, 48, 0.32, 0.38);
        break;
      case 'phone_ping':
        this.playTone(now, 'sine', 1320 * pitchJitter, 1760 * pitchJitter, 0.08, 0.28);
        this.playTone(now + 0.07, 'triangle', 1760 * pitchJitter, 2340 * pitchJitter, 0.12, 0.24);
        break;
      case 'crowd_roar':
        this.playWhoosh(now, 0.72, 1650, 520, 0.48);
        this.playTone(now, 'sawtooth', 160 * pitchJitter, 98, 0.56, 0.22);
        this.playTone(now + 0.08, 'triangle', 320 * pitchJitter, 180, 0.52, 0.2);
        break;
      case 'aura_step':
        this.playTone(now, 'sine', 125 * pitchJitter, 28, 0.38, 0.78);
        this.playMetallicRing(now + 0.02, 1460 * pitchJitter, 0.26, 0.24);
        this.playWhoosh(now, 0.22, 1100, 180, 0.42);
        break;
      case 'sniper_lock':
        this.playTone(now, 'sine', 1920, 1920, 0.07, 0.26);
        this.playTone(now + 0.12, 'sine', 2480, 2480, 0.09, 0.32);
        this.playMetallicRing(now + 0.18, 3600, 0.22, 0.24);
        break;
      case 'sniper_boom':
        this.playWhoosh(now, 0.16, 6800, 320, 0.76);
        this.playTone(now, 'sawtooth', 420, 28, 0.48, 0.58);
        this.playTone(now, 'sine', 145, 20, 0.88, 0.94);
        this.playMetallicRing(now, 2900, 0.36, 0.44);
        break;
      case 'hoof_clop':
        // Low-end stone thump (90Hz -> 38Hz) + crisp metallic horseshoe clink (2400Hz bandpass ping)
        this.playTone(now, 'sine', 90 * pitchJitter, 38, 0.085, 0.44);
        this.playBandpassPing(now, 2400 * pitchJitter, 0.07, 0.34, 8.5);
        break;
      case 'hoof_slam':
        // Heavy stone crater thump (90Hz -> 38Hz) + ringing metallic horseshoe clink (2400Hz bandpass)
        this.playTone(now, 'sine', 92 * pitchJitter, 34, 0.28, 0.72);
        this.playTone(now, 'triangle', 140 * pitchJitter, 38, 0.22, 0.38);
        this.playBandpassPing(now, 2400 * pitchJitter, 0.14, 0.44, 7.0);
        this.playWhoosh(now, 0.16, 1900, 220, 0.44);
        break;
      case 'horse_neigh':
        // Expressive high-to-low equine pitch glide (920Hz -> 340Hz) modulated with rapid 18Hz vibrato
        this.playVibratoGlide(now, 920 * pitchJitter, 340 * pitchJitter, 0.54, 18, 46, 0.36);
        this.playVibratoGlide(now + 0.03, 620 * pitchJitter, 240 * pitchJitter, 0.48, 18, 28, 0.22);
        this.playWhoosh(now + 0.04, 0.42, 2400, 720, 0.24);
        break;
      case 'fart_strain':
        this.playSputterRumble(now, 74 * pitchJitter, 48, 0.24, 16, 0.28);
        break;
      case 'fart_blast':
        // Deep sub-bass rumble (55Hz -> 24Hz) with resonant low-pass sputter modulation
        this.playSputterRumble(now, 55 * pitchJitter, 24, 0.56, 22, 0.68);
        this.playWhoosh(now, 0.46, 860, 150, 0.54);
        break;
      case 'laxative_gulp':
        this.playTone(now, 'sine', 280, 560, 0.09, 0.28);
        this.playTone(now + 0.11, 'sine', 310, 620, 0.09, 0.28);
        this.playTone(now + 0.22, 'sine', 340, 680, 0.1, 0.3);
        break;
      case 'mud_splat':
        this.playWhoosh(now, 0.14, 1100 * pitchJitter, 240, 0.44);
        this.playTone(now, 'triangle', 190 * pitchJitter, 62, 0.11, 0.34);
        break;
      case 'nuke_fart':
        // Colossal sub-bass rumble (55Hz -> 24Hz) + heavy resonant low-pass sputter + blast wave
        this.playSputterRumble(now, 56, 24, 0.92, 19, 0.88);
        this.playTone(now, 'sine', 96, 22, 0.96, 0.86);
        this.playWhoosh(now, 0.68, 2600, 130, 0.74);
        break;
      case 'sunglasses_ting':
        this.playMetallicRing(now, 3280, 0.56, 0.54);
        this.playMetallicRing(now + 0.06, 4640, 0.42, 0.36);
        this.playTone(now, 'sine', 1760, 2637, 0.22, 0.24);
        break;
      case 'whip_crack':
        // Sharp 40ms high-pass filtered white-noise sonic snap (3200Hz+)
        this.playHighPassSnap(now, 0.04, 3400 * pitchJitter, 0.78);
        this.playTone(now, 'sawtooth', 1200 * pitchJitter, 210, 0.045, 0.3);
        break;
      case 'devolve_curse':
        this.playVibratoGlide(now, 840, 260, 0.52, 18, 42, 0.38);
        this.playTone(now, 'triangle', 480, 110, 0.54, 0.44);
        this.playWhoosh(now, 0.44, 2400, 320, 0.46);
        break;
      case 'physicist_snap': {
        this.playHighPassSnap(now, 0.045, 2800, 0.44);
        this.playTone(now, 'triangle', 1950, 620, 0.042, 0.24);
        this.playBandpassPing(now + 0.015, 2200, 0.06, 0.18, 6.0);
        break;
      }
      case 'gravity_pull': {
        this.playTone(now, 'sine', 52, 28, 0.55, 0.34);
        this.playTone(now, 'triangle', 104, 56, 0.5, 0.16);
        this.playWhoosh(now, 0.45, 360, 140, 0.18);
        break;
      }
      case 'black_hole_hum': {
        this.playTone(now, 'sine', 48, 24, 0.85, 0.38);
        this.playTone(now, 'sawtooth', 72, 34, 0.8, 0.12);
        this.playWhoosh(now, 0.75, 240, 110, 0.2);
        break;
      }
      case 'space_warp': {
        this.playTone(now, 'sine', 340, 110, 0.28, 0.28);
        this.playTone(now + 0.04, 'triangle', 680, 210, 0.24, 0.18);
        this.playWhoosh(now, 0.22, 1600, 480, 0.2);
        break;
      }
      case 'glass_shatter': {
        this.playHighPassSnap(now, 0.09, 4400, 0.32);
        this.playHighPassSnap(now + 0.045, 0.12, 5200, 0.28);
        this.playTone(now, 'sine', 3100, 1400, 0.08, 0.16);
        this.playTone(now + 0.03, 'triangle', 4200, 1900, 0.11, 0.14);
        break;
      }
      case 'supersonic_boom': {
        this.playTone(now + 0.06, 'sine', 85, 22, 0.42, 0.46);
        this.playWhoosh(now + 0.06, 0.36, 980, 180, 0.34);
        this.playHighPassSnap(now + 0.06, 0.07, 3600, 0.22);
        break;
      }
      case 'sphere_detonate': {
        this.playTone(now + 0.06, 'sine', 92, 20, 0.65, 0.52);
        this.playWhoosh(now + 0.06, 0.58, 1200, 160, 0.42);
        this.playBandpassPing(now + 0.08, 1400, 0.32, 0.24, 4.0);
        break;
      }
      case 'kamikaze_boom':
        this.playTone(now, 'sine', 155, 20, 0.88, 0.92);
        this.playSputterRumble(now, 64, 24, 0.64, 24, 0.58);
        this.playWhoosh(now, 0.54, 4800, 180, 0.76);
        this.playBandpassPing(now, 2400, 0.26, 0.4, 5.5);
        break;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 1.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private playTone(
    startTime: number,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    volume: number
  ): void {
    const out = this.getOutputBus();
    if (!this.ctx || !out || !this.reserveVoice()) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    osc.connect(gain);
    gain.connect(out);
    this.bindCleanup(osc, [osc, gain]);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private playWhoosh(
    startTime: number,
    duration: number,
    startFreq: number,
    endFreq: number,
    volume: number
  ): void {
    const out = this.getOutputBus();
    if (!this.ctx || !out || !this.noiseBuffer || !this.reserveVoice()) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;
    filter.frequency.setValueAtTime(Math.max(80, startFreq), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), startTime + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + Math.min(0.018, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    this.bindCleanup(src, [src, filter, gain]);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  private playMetallicRing(
    startTime: number,
    baseFreq: number,
    duration: number,
    volume: number
  ): void {
    const out = this.getOutputBus();
    if (!this.ctx || !out) return;
    const ratios = [1, 1.41, 2.09];
    for (let i = 0; i < ratios.length; i++) {
      if (!this.reserveVoice()) break;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(baseFreq * ratios[i], startTime);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * ratios[i] * 0.94, startTime + duration);

      const partialVol = volume / (i + 1);
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(partialVol, startTime + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

      osc.connect(gain);
      gain.connect(out);
      this.bindCleanup(osc, [osc, gain]);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.02);
    }
  }

  private playBandpassPing(
    startTime: number,
    centerFreq: number,
    duration: number,
    volume: number,
    q = 8.0
  ): void {
    const out = this.getOutputBus();
    if (!this.ctx || !out || !this.noiseBuffer || !this.reserveVoice()) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(centerFreq, startTime);
    filter.Q.setValueAtTime(q, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    this.bindCleanup(src, [src, filter, gain]);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);

    this.playTone(startTime, 'triangle', centerFreq, centerFreq * 0.94, duration * 0.85, volume * 0.45);
  }

  private playVibratoGlide(
    startTime: number,
    startFreq: number,
    endFreq: number,
    duration: number,
    vibratoRateHz: number,
    vibratoDepthHz: number,
    volume: number
  ): void {
    const out = this.getOutputBus();
    if (!this.ctx || !out || !this.reserveVoice()) return;
    const osc = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(Math.max(40, startFreq), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startTime + duration);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(vibratoRateHz, startTime);
    lfoGain.gain.setValueAtTime(vibratoDepthHz, startTime);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1250, startTime);
    filter.frequency.exponentialRampToValueAtTime(680, startTime + duration);
    filter.Q.setValueAtTime(2.4, startTime);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    this.bindCleanup(osc, [osc, lfo, lfoGain, filter, gain]);

    osc.start(startTime);
    lfo.start(startTime);
    osc.stop(startTime + duration + 0.03);
    lfo.stop(startTime + duration + 0.03);
  }

  private playSputterRumble(
    startTime: number,
    startFreq: number,
    endFreq: number,
    duration: number,
    sputterHz: number,
    volume: number
  ): void {
    const out = this.getOutputBus();
    if (!this.ctx || !out || !this.reserveVoice()) return;
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);

    sub.type = 'sine';
    sub.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
    sub.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, startTime);
    filter.Q.setValueAtTime(5.2, startTime);

    lfo.type = 'square';
    lfo.frequency.setValueAtTime(sputterHz, startTime);
    lfoGain.gain.setValueAtTime(190, startTime);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.016);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    this.bindCleanup(osc, [osc, sub, lfo, lfoGain, filter, gain]);

    osc.start(startTime);
    sub.start(startTime);
    lfo.start(startTime);
    osc.stop(startTime + duration + 0.03);
    sub.stop(startTime + duration + 0.03);
    lfo.stop(startTime + duration + 0.03);
  }

  private playHighPassSnap(
    startTime: number,
    duration: number,
    cutoffFreq: number,
    volume: number
  ): void {
    const out = this.getOutputBus();
    if (!this.ctx || !out || !this.noiseBuffer || !this.reserveVoice()) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(Math.max(3200, cutoffFreq), startTime);
    filter.Q.setValueAtTime(1.8, startTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    this.bindCleanup(src, [src, filter, gain]);
    src.start(startTime);
    src.stop(startTime + duration + 0.015);
  }

  /**
   * 3-partial inharmonic metallic resonance (steel modes 1.0x / 2.76x / 4.18x)
   * replaces sterile single-oscillator pings with authentic katana/parry steel ring.
   */
  private playSteelHarmonics(
    startTime: number,
    baseFreq: number,
    duration: number,
    volume: number
  ): void {
    const out = this.getOutputBus();
    if (!this.ctx || !out) return;
    const ratios = [1.0, 2.76, 4.18];
    const weights = [1.0, 0.48, 0.24];
    for (let i = 0; i < ratios.length; i++) {
      if (!this.reserveVoice()) break;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      const freq = Math.min(11500, baseFreq * ratios[i]);
      osc.frequency.setValueAtTime(freq, startTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.96, startTime + duration);

      const decay = duration * (1 - i * 0.22);
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(volume * weights[i], startTime + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0008, startTime + decay);

      osc.connect(gain);
      gain.connect(out);
      this.bindCleanup(osc, [osc, gain]);
      osc.start(startTime);
      osc.stop(startTime + decay + 0.02);
    }
  }

  /**
   * 3-Layer Foley Impact Synthesizer:
   * Layer 1: Sub-bass body thump (sine pitch drop)
   * Layer 2: Bandpass-swept air/crunch transient (3ms attack)
   * Layer 3: Material-specific shimmer (inharmonic steel ring or crystal shatter)
   */
  private playFoleyImpact(
    startTime: number,
    weight: 'light' | 'heavy' | 'finisher',
    material: 'blade' | 'flesh' | 'parry' | 'shatter',
    pitchJitter: number,
    gainJitter: number
  ): void {
    const bodyGain = weight === 'finisher' ? 0.68 : weight === 'heavy' ? 0.56 : 0.42;
    const bodyDur = weight === 'finisher' ? 0.34 : weight === 'heavy' ? 0.22 : 0.11;
    const subStart = material === 'flesh' ? 198 : 156;
    const subEnd = weight === 'finisher' ? 24 : weight === 'heavy' ? 32 : 46;

    // Layer 1: Sub-Bass Physical Body
    this.playTone(startTime, 'sine', subStart * pitchJitter, subEnd, bodyDur, bodyGain * gainJitter);

    // Layer 2: Crisp Transient Snap + Swept Air/Crunch
    const snapFreq = material === 'parry' ? 5200 : material === 'shatter' ? 4800 : 3800;
    this.playHighPassSnap(
      startTime,
      weight === 'light' ? 0.028 : 0.044,
      snapFreq * pitchJitter,
      (weight === 'light' ? 0.28 : 0.42) * gainJitter
    );
    this.playWhoosh(
      startTime,
      weight === 'finisher' ? 0.26 : weight === 'heavy' ? 0.16 : 0.09,
      (material === 'flesh' ? 2200 : 3400) * pitchJitter,
      material === 'flesh' ? 320 : 540,
      (weight === 'light' ? 0.34 : 0.48) * gainJitter
    );

    // Layer 3: Material Signature
    if (material === 'blade') {
      this.playSteelHarmonics(
        startTime,
        (weight === 'light' ? 1580 : 1240) * pitchJitter,
        weight === 'light' ? 0.14 : 0.28,
        (weight === 'light' ? 0.24 : 0.34) * gainJitter
      );
    } else if (material === 'parry') {
      this.playSteelHarmonics(startTime, 2480 * pitchJitter, 0.42, 0.46 * gainJitter);
    } else if (material === 'shatter') {
      this.playSteelHarmonics(startTime, 1920 * pitchJitter, 0.3, 0.36 * gainJitter);
      this.playSteelHarmonics(startTime + 0.035, 2940 * pitchJitter, 0.22, 0.26 * gainJitter);
      this.playTone(startTime, 'sawtooth', 240, 42, 0.28, 0.36 * gainJitter);
    } else {
      // Flesh/kinetic punch mid-punch thud
      this.playTone(startTime, 'triangle', 290 * pitchJitter, 64, 0.12, 0.3 * gainJitter);
    }
  }

  /**
   * Short musical stinger routed through musicBus to punctuate Parry, Guard Break, Ult, and KO.
   */
  private duckMusic(startTime: number, duration: number, duckLevel = 0.28): void {
    if (!this.ctx || !this.musicBus || this.muted || this.musicVolume <= 0.001) return;
    const baseGain = this.musicVolume * this.musicVolume;
    const targetGain = Math.max(0.001, baseGain * duckLevel);
    const g = this.musicBus.gain;
    g.cancelScheduledValues(startTime);
    g.setValueAtTime(Math.max(0.001, g.value), startTime);
    g.linearRampToValueAtTime(targetGain, startTime + 0.045);
    g.setValueAtTime(targetGain, startTime + Math.max(0.08, duration - 0.18));
    g.linearRampToValueAtTime(baseGain, startTime + duration);
  }

  private playMusicalStinger(
    startTime: number,
    kind: 'parry' | 'guard_break' | 'ult' | 'ko'
  ): void {
    if (!this.ctx || !this.musicBus || this.muted || this.musicVolume <= 0.001) return;
    const notes =
      kind === 'parry'
        ? [587.33, 880.0]
        : kind === 'guard_break'
          ? [311.13, 293.66, 220.0]
          : kind === 'ko'
            ? [440.0, 293.66, 146.83]
            : [293.66, 440.0, 587.33];
    for (let i = 0; i < notes.length; i++) {
      if (!this.reserveVoice()) break;
      const t = startTime + i * 0.045;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.28, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.26);
      osc.connect(g);
      g.connect(this.musicBus);
      this.bindCleanup(osc, [osc, g]);
      osc.start(t);
      osc.stop(t + 0.28);
    }
  }
}
