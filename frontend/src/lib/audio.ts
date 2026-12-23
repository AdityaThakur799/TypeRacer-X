import { UserSettings } from '../types';

export interface EngineProfileMeta {
  id: string;
  name: string;
  tagline: string;
  idleHz: number;
  maxHz: number;
  ratioB: number;
  ratioC: number;
  waveA: OscillatorType;
  waveB: OscillatorType;
  waveC: OscillatorType;
  filterBase: number;
  filterSpan: number;
  q: number;
  drive: number;        // soft exhaust saturation amount (0..6)
  lfoHz: number;        // chop/burble modulation rate (0 = smooth)
  lfoDepth: number;     // modulation depth (0..0.45)
  gainBoost: number;    // loudness balance across low/high engines
  crackleHz: number;    // exhaust backfire pop bandpass center Hz
  crackleRateMs: number;// avg gap between ra-ta-ta-ta bursts (ms)
  crackleCount: number; // number of pops (5..8)
}

export const ENGINE_SOUND_PROFILES: EngineProfileMeta[] = [
  {
    id: 'default',
    name: 'Default Sport GT',
    tagline: 'Clean balanced inline-6 purr',
    idleHz: 115,
    maxHz: 295,
    ratioB: 2.0,
    ratioC: 1.5,
    waveA: 'sawtooth',
    waveB: 'triangle',
    waveC: 'sine',
    filterBase: 520,
    filterSpan: 760,
    q: 2.0,
    drive: 1.8,
    lfoHz: 0,
    lfoDepth: 0,
    gainBoost: 1.0,
    crackleHz: 950,
    crackleRateMs: 78,
    crackleCount: 6,
  },
  {
    id: 'ferrari_v12',
    name: 'Ferrari V12 Scream',
    tagline: 'High-revving Italian octave wail',
    idleHz: 185,
    maxHz: 560,
    ratioB: 3.0,
    ratioC: 2.01,
    waveA: 'sawtooth',
    waveB: 'sawtooth',
    waveC: 'triangle',
    filterBase: 980,
    filterSpan: 1750,
    q: 3.4,
    drive: 2.6,
    lfoHz: 18,
    lfoDepth: 0.08,
    gainBoost: 0.92,
    crackleHz: 1350,
    crackleRateMs: 56,
    crackleCount: 7,
  },
  {
    id: 'jaguar_v8',
    name: 'Jaguar F-Type V8',
    tagline: 'Deep British growl with crackle burble',
    idleHz: 98,
    maxHz: 245,
    ratioB: 1.5,
    ratioC: 2.0,
    waveA: 'sawtooth',
    waveB: 'square',
    waveC: 'sawtooth',
    filterBase: 460,
    filterSpan: 680,
    q: 2.8,
    drive: 3.8,
    lfoHz: 9.5,
    lfoDepth: 0.24,
    gainBoost: 1.15,
    crackleHz: 820,
    crackleRateMs: 64,
    crackleCount: 8,
  },
  {
    id: 'lamborghini_v10',
    name: 'Lamborghini V10',
    tagline: 'Aggressive razor-sharp exotic howl',
    idleHz: 162,
    maxHz: 470,
    ratioB: 2.5,
    ratioC: 1.25,
    waveA: 'sawtooth',
    waveB: 'square',
    waveC: 'sawtooth',
    filterBase: 760,
    filterSpan: 1380,
    q: 3.1,
    drive: 3.4,
    lfoHz: 14,
    lfoDepth: 0.12,
    gainBoost: 0.98,
    crackleHz: 1220,
    crackleRateMs: 60,
    crackleCount: 7,
  },
  {
    id: 'porsche_flat6',
    name: 'Porsche Flat-6',
    tagline: 'Metallic boxer harmonic rasp',
    idleHz: 138,
    maxHz: 375,
    ratioB: 2.02,
    ratioC: 1.49,
    waveA: 'triangle',
    waveB: 'sawtooth',
    waveC: 'sawtooth',
    filterBase: 640,
    filterSpan: 1120,
    q: 3.2,
    drive: 2.5,
    lfoHz: 12,
    lfoDepth: 0.11,
    gainBoost: 1.05,
    crackleHz: 1080,
    crackleRateMs: 72,
    crackleCount: 5,
  },
  {
    id: 'muscle_v8',
    name: 'American Muscle V8',
    tagline: 'Choppy big-block crossplane rumble',
    idleHz: 84,
    maxHz: 205,
    ratioB: 1.33,
    ratioC: 2.0,
    waveA: 'square',
    waveB: 'sawtooth',
    waveC: 'triangle',
    filterBase: 390,
    filterSpan: 560,
    q: 2.3,
    drive: 4.4,
    lfoHz: 6.2,
    lfoDepth: 0.34,
    gainBoost: 1.25,
    crackleHz: 620,
    crackleRateMs: 92,
    crackleCount: 6,
  },
  {
    id: 'f1_hybrid',
    name: 'Formula 1 Hybrid',
    tagline: 'Ultra-high-pitched turbine scream',
    idleHz: 245,
    maxHz: 710,
    ratioB: 2.0,
    ratioC: 1.5,
    waveA: 'sawtooth',
    waveB: 'triangle',
    waveC: 'sine',
    filterBase: 1200,
    filterSpan: 2200,
    q: 4.0,
    drive: 2.2,
    lfoHz: 24,
    lfoDepth: 0.06,
    gainBoost: 0.85,
    crackleHz: 1550,
    crackleRateMs: 50,
    crackleCount: 8,
  },
];

const AUDIO_STORAGE_KEY = 'typeverse_audio_prefs_v1';

interface StoredAudioPrefs {
  mute_all: boolean;
  master_volume: number;
  engine_volume: number;
  effects_volume: number;
  music_volume: number;
  engine_sound_profile: string;
}

function loadStoredPrefs(): Partial<StoredAudioPrefs> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveStoredPrefs(prefs: StoredAudioPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(prefs));
  } catch {}
}

function getEngineMeta(id?: string): EngineProfileMeta {
  return ENGINE_SOUND_PROFILES.find((p) => p.id === id) || ENGINE_SOUND_PROFILES[0];
}

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 256;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  const k = Math.max(0.5, amount * 14);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

/**
 * High-clarity procedural Web Audio engine (100% synthesized in code — zero external files):
 * - Single shared AudioContext, unlocked on first click or keypress
 * - Master DynamicsCompressorNode prevents clipping
 * - Live AnalyserNode enables exact RMS/frequency diagnostics
 * - ONE persistent looping engine graph with WaveShaper exhaust saturation + LFO V8 chop/burble
 * - Distinct acoustic profiles for all 7 cars, clearly audible on laptop & desktop speakers
 * - Anti-stacking short effects (keystroke, correctWord, error, nitro, countdown, finish)
 * - Persists mute, engine, effects, music, and car profile in localStorage
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  private engineBus: GainNode | null = null;
  private effectsBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Persistent single looping engine synth
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineOscC: OscillatorNode | null = null;
  private engineShaper: WaveShaperNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineLfo: OscillatorNode | null = null;
  private engineLfoGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineRunning = false;
  private lastEngineNorm = 0;
  private previewEndAt = 0;

  // Subtle ambient chord bed
  private musicOscA: OscillatorNode | null = null;
  private musicOscB: OscillatorNode | null = null;
  private musicOscC: OscillatorNode | null = null;
  private musicGain: GainNode | null = null;
  private musicActive = false;

  // Anti-stacking one-shot voices
  private activeKeyOsc: OscillatorNode | null = null;
  private activeKeyNoise: AudioBufferSourceNode | null = null;
  private activeErrorOsc: OscillatorNode | null = null;
  private activeWordOsc: OscillatorNode | null = null;
  private activeNitroNoise: AudioBufferSourceNode | null = null;
  private activeCountdownOsc: OscillatorNode | null = null;
  private activeFinishOscs: OscillatorNode[] = [];
  private activeBackfireNodes: Array<AudioScheduledSourceNode> = [];
  private lastPlayAt: Record<string, number> = {};

  private settings: Partial<UserSettings> & { effects_volume?: number } = {
    master_volume: 0.85,
    music_volume: 0.35,
    engine_volume: 0.75,
    effects_volume: 0.8,
    typing_volume: 0.8,
    countdown_volume: 0.85,
    finish_volume: 0.85,
    error_volume: 0.65,
    engine_sound_profile: 'default',
    mute_all: false,
  };

  constructor() {
    if (typeof window !== 'undefined') {
      const saved = loadStoredPrefs();
      this.settings = {
        ...this.settings,
        ...saved,
        ...(saved.effects_volume !== undefined
          ? {
              typing_volume: saved.effects_volume,
              error_volume: Math.min(1, saved.effects_volume * 0.85),
              countdown_volume: saved.effects_volume,
              finish_volume: saved.effects_volume,
            }
          : {}),
      };
      const unlockOnce = () => this.unlock();
      window.addEventListener('pointerdown', unlockOnce, { passive: true });
      window.addEventListener('keydown', unlockOnce, { passive: true });
    }
  }

  public getStoredPrefs(): StoredAudioPrefs {
    return {
      mute_all: Boolean(this.settings.mute_all),
      master_volume: Number(this.settings.master_volume ?? 0.85),
      engine_volume: Number(this.settings.engine_volume ?? 0.75),
      effects_volume: Number(this.settings.effects_volume ?? this.settings.typing_volume ?? 0.8),
      music_volume: Number(this.settings.music_volume ?? 0.35),
      engine_sound_profile: this.settings.engine_sound_profile || 'default',
    };
  }

  public unlock(): boolean {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx.state === 'running';
  }

  public getStatus() {
    let rms = 0;
    let peak = 0;
    if (this.analyser) {
      const data = new Float32Array(this.analyser.fftSize);
      this.analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const v = Math.abs(data[i]);
        if (v > peak) peak = v;
        sum += v * v;
      }
      rms = Math.sqrt(sum / data.length);
    }
    return {
      contextState: this.ctx?.state || 'uninitialized',
      muted: Boolean(this.settings.mute_all),
      engineProfile: this.settings.engine_sound_profile || 'default',
      master: this.settings.master_volume ?? 0.85,
      engine: this.settings.engine_volume ?? 0.75,
      effects: this.settings.effects_volume ?? this.settings.typing_volume ?? 0.8,
      music: this.settings.music_volume ?? 0.35,
      engineActive: this.engineRunning,
      musicActive: this.musicActive,
      hasCompressor: Boolean(this.compressor),
      rms: Number(rms.toFixed(4)),
      peak: Number(peak.toFixed(4)),
    };
  }

  public setEffectsVolume(v: number) {
    const clamped = Math.max(0, Math.min(1, v));
    this.updateSettings({
      effects_volume: clamped,
      typing_volume: clamped,
      error_volume: Math.min(1, clamped * 0.85),
      countdown_volume: clamped,
      finish_volume: clamped,
    });
  }

  public updateSettings(s: Partial<UserSettings> & { effects_volume?: number }) {
    const prevProfile = this.settings.engine_sound_profile;
    this.settings = { ...this.settings, ...s };
    if (s.typing_volume !== undefined && s.effects_volume === undefined) {
      this.settings.effects_volume = s.typing_volume;
    }

    saveStoredPrefs(this.getStoredPrefs());

    const ctx = this.ctx;
    if (!ctx) return;

    const masterLevel = this.settings.mute_all ? 0 : Math.max(0, Math.min(1, this.settings.master_volume ?? 0.85));
    this.masterGain?.gain.setTargetAtTime(masterLevel, ctx.currentTime, 0.03);

    const engineLvl = Math.max(0, Math.min(1, this.settings.engine_volume ?? 0.75));
    const effectsLvl = Math.max(0, Math.min(1, this.settings.effects_volume ?? this.settings.typing_volume ?? 0.8));
    this.engineBus?.gain.setTargetAtTime(engineLvl, ctx.currentTime, 0.04);
    this.effectsBus?.gain.setTargetAtTime(effectsLvl, ctx.currentTime, 0.04);

    if (this.musicGain) {
      const mv = this.settings.mute_all ? 0 : Math.max(0, Math.min(1, this.settings.music_volume ?? 0.35));
      this.musicGain.gain.setTargetAtTime(mv * 0.14, ctx.currentTime, 0.05);
    }

    if (s.engine_sound_profile && s.engine_sound_profile !== prevProfile && this.engineOscA) {
      this.applyEngineTimbre(s.engine_sound_profile);
      if (this.engineRunning) {
        this.applyEngineParams(this.lastEngineNorm, false);
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      this.ctx = ctx;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 14;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.12;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;

      const masterGain = ctx.createGain();
      masterGain.gain.value = this.settings.mute_all ? 0 : Number(this.settings.master_volume ?? 0.85);

      const engineBus = ctx.createGain();
      engineBus.gain.value = Number(this.settings.engine_volume ?? 0.75);

      const effectsBus = ctx.createGain();
      effectsBus.gain.value = Number(this.settings.effects_volume ?? this.settings.typing_volume ?? 0.8);

      engineBus.connect(masterGain);
      effectsBus.connect(masterGain);
      masterGain.connect(compressor);
      compressor.connect(analyser);
      analyser.connect(ctx.destination);

      this.compressor = compressor;
      this.analyser = analyser;
      this.masterGain = masterGain;
      this.engineBus = engineBus;
      this.effectsBus = effectsBus;

      const len = Math.floor(ctx.sampleRate * 0.5);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private canFire(effect: string, cooldownMs: number): boolean {
    if (this.settings.mute_all) return false;
    const now = performance.now();
    const prev = this.lastPlayAt[effect] || 0;
    if (now - prev < cooldownMs) return false;
    this.lastPlayAt[effect] = now;
    return true;
  }

  private ensureEngineLoop(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.engineBus || this.engineOscA) return;
    const meta = getEngineMeta(this.settings.engine_sound_profile);

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const oscC = ctx.createOscillator();
    const shaper = ctx.createWaveShaper();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();

    oscA.type = meta.waveA;
    oscB.type = meta.waveB;
    oscC.type = meta.waveC;
    shaper.curve = makeDistortionCurve(meta.drive);
    shaper.oversample = '2x';
    filter.type = 'lowpass';
    filter.Q.value = meta.q;
    filter.frequency.value = meta.filterBase;
    gain.gain.value = 0;

    lfo.type = 'sine';
    lfo.frequency.value = Math.max(0.5, meta.lfoHz || 8);
    lfoGain.gain.value = meta.lfoDepth * 0.35;

    // Slight mixing weights so primary + harmonic + upper wail blend smoothly
    const gA = ctx.createGain(); gA.gain.value = 0.52;
    const gB = ctx.createGain(); gB.gain.value = 0.28;
    const gC = ctx.createGain(); gC.gain.value = 0.22;

    oscA.connect(gA); gA.connect(shaper);
    oscB.connect(gB); gB.connect(shaper);
    oscC.connect(gC); gC.connect(shaper);
    shaper.connect(filter);
    filter.connect(gain);

    // LFO chops/burbles engine volume subtly for V8 / Muscle realism
    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);

    gain.connect(this.engineBus);

    oscA.start();
    oscB.start();
    oscC.start();
    lfo.start();

    this.engineOscA = oscA;
    this.engineOscB = oscB;
    this.engineOscC = oscC;
    this.engineShaper = shaper;
    this.engineFilter = filter;
    this.engineLfo = lfo;
    this.engineLfoGain = lfoGain;
    this.engineGain = gain;
  }

  private applyEngineTimbre(profileId?: string): void {
    if (!this.ctx || !this.engineOscA || !this.engineOscB || !this.engineOscC || !this.engineShaper || !this.engineLfo || !this.engineLfoGain) {
      return;
    }
    const meta = getEngineMeta(profileId ?? this.settings.engine_sound_profile);
    this.engineOscA.type = meta.waveA;
    this.engineOscB.type = meta.waveB;
    this.engineOscC.type = meta.waveC;
    this.engineShaper.curve = makeDistortionCurve(meta.drive);
    this.engineLfo.frequency.setTargetAtTime(Math.max(0.5, meta.lfoHz || 8), this.ctx.currentTime, 0.05);
    this.engineLfoGain.gain.setTargetAtTime(meta.lfoHz > 0 ? meta.lfoDepth * 0.24 : 0, this.ctx.currentTime, 0.05);
  }

  private applyEngineParams(normalized: number, idleMode = false): void {
    if (!this.ctx || !this.engineOscA || !this.engineOscB || !this.engineOscC || !this.engineFilter || !this.engineGain) {
      return;
    }
    const meta = getEngineMeta(this.settings.engine_sound_profile);
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1.25, normalized));
    const hz = meta.idleHz + clamped * (meta.maxHz - meta.idleHz);

    this.engineOscA.frequency.setTargetAtTime(hz, now, 0.09);
    this.engineOscB.frequency.setTargetAtTime(hz * meta.ratioB, now, 0.09);
    this.engineOscC.frequency.setTargetAtTime(hz * meta.ratioC, now, 0.09);
    this.engineFilter.Q.setTargetAtTime(meta.q, now, 0.09);
    this.engineFilter.frequency.setTargetAtTime(meta.filterBase + clamped * meta.filterSpan, now, 0.1);

    // Clearly audible gain staging (protected by master DynamicsCompressorNode)
    const rawGain = idleMode ? 0.11 : 0.2 + Math.min(1.0, clamped) * 0.22;
    this.engineGain.gain.setTargetAtTime(rawGain * meta.gainBoost, now, idleMode ? 0.22 : 0.09);
  }

  /**
   * Drives the single looping engine smoothly from live WPM.
   * Respects active rev previews so they aren't cancelled mid-blip.
   */
  public setEngineFromWpm(wpm: number, isIdle: boolean): void {
    if (this.ctx && this.ctx.currentTime < this.previewEndAt) return;
    this.engineRunning = true;
    const norm = isIdle ? 0.06 : Math.min(1.2, Math.max(0.14, wpm / 85));
    this.lastEngineNorm = norm;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.ensureEngineLoop();
    this.applyEngineTimbre();
    this.applyEngineParams(norm, isIdle);
  }

  public setEngineRpm(normalizedSpeed: number) {
    this.lastEngineNorm = normalizedSpeed;
    if (normalizedSpeed <= 0.01) {
      this.engineRunning = false;
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.14);
      }
      return;
    }
    this.engineRunning = true;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.ensureEngineLoop();
    this.applyEngineTimbre();
    this.applyEngineParams(normalizedSpeed, false);
  }

  /**
   * Scheduled 1.6s authentic throttle blip + upshift rev preview on the Web Audio clock
   * (zero setTimeout drift, zero overlapping revs!)
   */
  public previewEngine(profileId?: string): void {
    const ctx = this.ensureContext();
    if (!ctx || this.settings.mute_all) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (profileId) {
      this.settings.engine_sound_profile = profileId;
      saveStoredPrefs(this.getStoredPrefs());
    }
    this.ensureEngineLoop();
    this.applyEngineTimbre(profileId);
    if (!this.engineOscA || !this.engineOscB || !this.engineOscC || !this.engineFilter || !this.engineGain) {
      return;
    }

    const meta = getEngineMeta(profileId ?? this.settings.engine_sound_profile);
    const now = ctx.currentTime;
    const endAt = now + 1.65;
    this.previewEndAt = endAt;
    this.engineRunning = true;

    const hzIdle = meta.idleHz;
    const hzPeak1 = meta.idleHz + (meta.maxHz - meta.idleHz) * 0.72;
    const hzShift = meta.idleHz + (meta.maxHz - meta.idleHz) * 0.45;
    const hzPeak2 = meta.maxHz;

    const schedulePitch = (param: AudioParam, mult: number) => {
      param.cancelScheduledValues(now);
      param.setValueAtTime(hzIdle * mult, now);
      param.linearRampToValueAtTime(hzPeak1 * mult, now + 0.55); // 1st gear pull
      param.linearRampToValueAtTime(hzShift * mult, now + 0.65); // quick upshift dip
      param.linearRampToValueAtTime(hzPeak2 * mult, now + 1.2);  // 2nd gear scream!
      param.linearRampToValueAtTime(hzIdle * mult, endAt);       // lift off back to idle
    };

    schedulePitch(this.engineOscA.frequency, 1.0);
    schedulePitch(this.engineOscB.frequency, meta.ratioB);
    schedulePitch(this.engineOscC.frequency, meta.ratioC);

    this.engineFilter.Q.cancelScheduledValues(now);
    this.engineFilter.Q.setValueAtTime(meta.q, now);
    this.engineFilter.frequency.cancelScheduledValues(now);
    this.engineFilter.frequency.setValueAtTime(meta.filterBase, now);
    this.engineFilter.frequency.linearRampToValueAtTime(meta.filterBase + meta.filterSpan, now + 1.2);
    this.engineFilter.frequency.linearRampToValueAtTime(meta.filterBase, endAt);

    const gPeak = 0.42 * meta.gainBoost;
    this.engineGain.gain.cancelScheduledValues(now);
    this.engineGain.gain.setValueAtTime(0.01, now);
    this.engineGain.gain.linearRampToValueAtTime(gPeak * 0.75, now + 0.14);
    this.engineGain.gain.linearRampToValueAtTime(gPeak, now + 1.15);
    this.engineGain.gain.linearRampToValueAtTime(0.0001, endAt);
  }

  public playKeystroke(isSpace = false) {
    if (!this.canFire('key', 38)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const now = ctx.currentTime;

    try { this.activeKeyOsc?.stop(); } catch {}
    try { this.activeKeyNoise?.stop(); } catch {}

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isSpace ? 185 : 340 + Math.random() * 65, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.032);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    osc.connect(g);
    g.connect(this.effectsBus);
    osc.start(now);
    osc.stop(now + 0.042);
    this.activeKeyOsc = osc;

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = isSpace ? 1050 : 2500 + Math.random() * 500;
      bp.Q.value = 1.8;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.18, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.024);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.effectsBus);
      noise.start(now, Math.random() * 0.25, 0.03);
      this.activeKeyNoise = noise;
    }
  }

  public playCorrectWord() {
    if (!this.canFire('word', 160)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const now = ctx.currentTime;

    try { this.activeWordOsc?.stop(); } catch {}
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.065);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(g);
    g.connect(this.effectsBus);
    osc.start(now);
    osc.stop(now + 0.11);
    this.activeWordOsc = osc;
  }

  public playError() {
    if (!this.canFire('error', 95)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const now = ctx.currentTime;

    try { this.activeErrorOsc?.stop(); } catch {}
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(112, now + 0.095);
    filter.type = 'lowpass';
    filter.frequency.value = 720;
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.105);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.effectsBus);
    osc.start(now);
    osc.stop(now + 0.115);
    this.activeErrorOsc = osc;
  }

  public playNitro() {
    if (!this.canFire('nitro', 1400)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    try { this.activeNitroNoise?.stop(); } catch {}
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2.4;
    bp.frequency.setValueAtTime(420, now);
    bp.frequency.exponentialRampToValueAtTime(2200, now + 0.24);
    bp.frequency.exponentialRampToValueAtTime(680, now + 0.42);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.3, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    noise.connect(bp);
    bp.connect(g);
    g.connect(this.effectsBus);
    noise.start(now, 0, 0.44);
    this.activeNitroNoise = noise;
  }

  public playCountdown(isGo = false) {
    if (!this.canFire('countdown', 250)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const now = ctx.currentTime;

    try { this.activeCountdownOsc?.stop(); } catch {}
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = isGo ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 520, now);
    if (isGo) osc.frequency.exponentialRampToValueAtTime(1174, now + 0.16);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.38 : 0.2));
    osc.connect(g);
    g.connect(this.effectsBus);
    osc.start(now);
    osc.stop(now + (isGo ? 0.4 : 0.22));
    this.activeCountdownOsc = osc;
  }

  public playFinish(isWin = false) {
    if (!this.canFire('finish', 800)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;

    this.activeFinishOscs.forEach((o) => { try { o.stop(); } catch {} });
    this.activeFinishOscs = [];

    const notes = isWin ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    notes.forEach((freq, idx) => {
      const t = ctx.currentTime + idx * 0.085;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g);
      g.connect(this.effectsBus!);
      osc.start(t);
      osc.stop(t + 0.44);
      this.activeFinishOscs.push(osc);
    });
  }

  public playClick() {
    if (!this.canFire('click', 60)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.036);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
    osc.connect(g);
    g.connect(this.effectsBus);
    osc.start(now);
    osc.stop(now + 0.048);
  }

  public startMusic(mapId: string) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    this.stopMusic();
    this.musicActive = true;

    const chords: Record<string, [number, number, number]> = {
      'neon-cyber-city': [130.81, 196.0, 246.94],
      'mountain-highway': [146.83, 220.0, 293.66],
      'desert-racing': [138.59, 207.65, 277.18],
      'forest-road': [164.81, 246.94, 329.63],
      'tokyo-night': [123.47, 185.0, 246.94],
      'space-station': [110.0, 164.81, 220.0],
      'racing-circuit': [155.56, 233.08, 311.13],
    };
    const [f1, f2, f3] = chords[mapId] || chords['neon-cyber-city'];

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;

    const musicGain = ctx.createGain();
    const mv = this.settings.mute_all ? 0 : Math.max(0, Math.min(1, this.settings.music_volume ?? 0.35));
    musicGain.gain.setValueAtTime(0, ctx.currentTime);
    musicGain.gain.linearRampToValueAtTime(mv * 0.14, ctx.currentTime + 0.8);

    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const oscC = ctx.createOscillator();
    oscA.type = 'triangle';
    oscB.type = 'sine';
    oscC.type = 'sine';
    oscA.frequency.value = f1;
    oscB.frequency.value = f2;
    oscC.frequency.value = f3;

    oscA.connect(filter);
    oscB.connect(filter);
    oscC.connect(filter);
    filter.connect(musicGain);
    musicGain.connect(this.masterGain);
    oscA.start();
    oscB.start();
    oscC.start();

    this.musicOscA = oscA;
    this.musicOscB = oscB;
    this.musicOscC = oscC;
    this.musicGain = musicGain;
  }

  public stopMusic() {
    this.musicActive = false;
    for (const key of ['musicOscA', 'musicOscB', 'musicOscC'] as const) {
      if (this[key]) {
        try { this[key]!.stop(); } catch {}
        this[key] = null;
      }
    }
    if (this.musicGain) {
      try { this.musicGain.disconnect(); } catch {}
      this.musicGain = null;
    }
  }

  /**
   * "ra-ta-ta-ta" exhaust crackle / overrun backfire burst!
   * - 5 to 8 short punchy noise pops + low exhaust thump
   * - Randomized timing and volume per pop so it sounds organic
   * - Car-specific pitch and burst cadence
   * - Minimum 2000ms cooldown so it never stacks or gets noisy
   * - Routed through effectsBus -> masterGain -> DynamicsCompressorNode
   */
  public playBackfire(profileOverride?: string) {
    if (!this.canFire('backfire', 2000)) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus || !this.noiseBuffer) return;

    // Stop any lingering nodes from a previous burst
    this.activeBackfireNodes.forEach((n) => { try { n.stop(); } catch {} });
    this.activeBackfireNodes = [];

    const meta = getEngineMeta(profileOverride ?? this.settings.engine_sound_profile);
    const count = Math.max(5, Math.min(8, meta.crackleCount + Math.floor(Math.random() * 2) - 1));
    let offsetSec = 0;

    for (let i = 0; i < count; i++) {
      const jitterGap = (meta.crackleRateMs * (0.72 + Math.random() * 0.62)) / 1000;
      const t = ctx.currentTime + offsetSec;
      const amp = (0.58 + Math.random() * 0.44) * (i === count - 1 ? 0.85 : 1.0);
      const popDur = 0.036 + Math.random() * 0.022;

      // Layer A: punchy bandpass crackle pop
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.85;
      bp.frequency.setValueAtTime(meta.crackleHz * (0.82 + Math.random() * 0.36), t);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, t);
      nGain.gain.linearRampToValueAtTime(0.36 * amp, t + 0.004);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + popDur);

      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.effectsBus);
      noise.start(t, Math.random() * 0.2, popDur + 0.01);
      this.activeBackfireNodes.push(noise);

      // Layer B: low exhaust thump underneath each pop
      const thump = ctx.createOscillator();
      const tGain = ctx.createGain();
      thump.type = 'triangle';
      const thumpStart = Math.max(95, meta.crackleHz * 0.14) * (0.9 + Math.random() * 0.2);
      thump.frequency.setValueAtTime(thumpStart, t);
      thump.frequency.exponentialRampToValueAtTime(42, t + 0.055);

      tGain.gain.setValueAtTime(0.001, t);
      tGain.gain.linearRampToValueAtTime(0.28 * amp, t + 0.004);
      tGain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);

      thump.connect(tGain);
      tGain.connect(this.effectsBus);
      thump.start(t);
      thump.stop(t + 0.065);
      this.activeBackfireNodes.push(thump);

      offsetSec += jitterGap;
    }
  }

  public testCategory(cat: 'engine' | 'typing' | 'word' | 'error' | 'nitro' | 'countdown' | 'backfire', profileOverride?: string) {
    this.unlock();
    if (cat === 'typing') this.playKeystroke(false);
    else if (cat === 'word') this.playCorrectWord();
    else if (cat === 'error') this.playError();
    else if (cat === 'nitro') this.playNitro();
    else if (cat === 'countdown') this.playCountdown(true);
    else if (cat === 'backfire') this.playBackfire(profileOverride);
    else if (cat === 'engine') this.previewEngine(profileOverride);
  }

  public stopRaceAudio() {
    this.previewEndAt = 0;
    this.setEngineRpm(0);
    this.stopMusic();
  }
}

export const soundEngine = new SoundEngine();

if (typeof window !== 'undefined') {
  (window as any).__typeverseAudio = soundEngine;
}
